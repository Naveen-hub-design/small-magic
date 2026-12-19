import { SAVE_BACKUP_KEY, SAVE_STORAGE_KEY, validateSaveData } from './SaveSchema.js';
import { migrateSaveData } from './SaveMigration.js';

/**
 * In-memory persistence adapter for unit tests & desktop-ready injection.
 */
export function createMemoryStorageAdapter(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    kind: 'memory',
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
      return { ok: true };
    },
    removeItem(key) {
      store.delete(key);
      return { ok: true };
    }
  };
}

/**
 * Safe browser localStorage adapter catching Privacy/SecurityError & QuotaExceededError cleanly.
 */
export function createBrowserStorageAdapter(storageObj = null) {
  let target = storageObj;
  if (!target) {
    try {
      target = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
    } catch {
      target = null;
    }
  }
  return {
    kind: target ? 'localStorage' : 'unavailable',
    getItem(key) {
      if (!target) return null;
      try {
        return target.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      if (!target) return { ok: false, reason: 'storage_unavailable' };
      try {
        target.setItem(key, String(value));
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: err?.name || 'storage_write_error' };
      }
    },
    removeItem(key) {
      if (!target) return { ok: false, reason: 'storage_unavailable' };
      try {
        target.removeItem(key);
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: err?.name || 'storage_remove_error' };
      }
    }
  };
}

/**
 * Persistence coordinator managing schema-validated atomic saves, backup fallback,
 * version migration, corrupted-save recovery, and desktop storage pluggability.
 */
export class SaveManager {
  /**
   * @param {{
   *   storageKey?: string,
   *   backupKey?: string,
   *   adapter?: ReturnType<typeof createMemoryStorageAdapter>
   * }} [options]
   */
  constructor(options = {}) {
    this.storageKey = options.storageKey ?? SAVE_STORAGE_KEY;
    this.backupKey = options.backupKey ?? SAVE_BACKUP_KEY;
    this.adapter = options.adapter ?? createBrowserStorageAdapter();
    this.lastStatus = { action: 'idle', ok: true, message: '' };
  }

  _tryReadAndParse(key) {
    const rawStr = this.adapter.getItem(key);
    if (!rawStr) return { present: false, ok: false, reason: 'empty', data: null };
    try {
      const parsed = JSON.parse(rawStr);
      const migrated = migrateSaveData(parsed);
      return {
        present: true,
        ...migrated
      };
    } catch {
      return { present: true, ok: false, reason: 'malformed_json', migratedFrom: null, data: null };
    }
  }

  hasValidSave() {
    return this._tryReadAndParse(this.storageKey).ok || this._tryReadAndParse(this.backupKey).ok;
  }

  /**
   * Validates save payload BEFORE writing and maintains a verified backup copy so failed
   * or corrupted save attempts never destroy previously valid user progression.
   */
  save(savePayload) {
    const check = validateSaveData(savePayload);
    if (!check.valid) {
      this.lastStatus = {
        action: 'save',
        ok: false,
        message: `Refused corrupted save: ${check.reasons.join('; ')}`
      };
      return { ok: false, reason: 'invalid_save_data', reasons: check.reasons };
    }

    let serialized;
    try {
      serialized = JSON.stringify(savePayload);
    } catch {
      this.lastStatus = { action: 'save', ok: false, message: 'Serialization error' };
      return { ok: false, reason: 'serialization_failed' };
    }

    // Preserve previous valid save in backup slot before overwriting primary
    const existingPrimary = this._tryReadAndParse(this.storageKey);
    if (existingPrimary.ok) {
      const prevRaw = this.adapter.getItem(this.storageKey);
      if (prevRaw) {
        this.adapter.setItem(this.backupKey, prevRaw);
      }
    }

    const writeRes = this.adapter.setItem(this.storageKey, serialized);
    if (!writeRes.ok) {
      this.lastStatus = { action: 'save', ok: false, message: `Storage error: ${writeRes.reason}` };
      return { ok: false, reason: writeRes.reason };
    }

    // Verify readback immediately
    const verify = this._tryReadAndParse(this.storageKey);
    if (!verify.ok) {
      this.lastStatus = { action: 'save', ok: false, message: 'Post-write verification failed' };
      return { ok: false, reason: 'write_verification_failed' };
    }

    this.lastStatus = { action: 'save', ok: true, message: 'Progress saved cleanly' };
    return {
      ok: true,
      storageKind: this.adapter.kind,
      savedAt: savePayload.savedAt
    };
  }

  /**
   * Loads save state safely, auto-migrating v1->v2 and recovering from backup if primary is corrupted.
   */
  load() {
    const primary = this._tryReadAndParse(this.storageKey);
    if (primary.ok) {
      this.lastStatus = {
        action: 'load',
        ok: true,
        message: primary.migratedFrom ? `Migrated v${primary.migratedFrom} save` : 'Loaded save'
      };
      return {
        ok: true,
        corrupted: false,
        recoveredFromBackup: false,
        migratedFrom: primary.migratedFrom,
        data: primary.data
      };
    }

    // Attempt backup recovery if primary was missing or corrupted
    const backup = this._tryReadAndParse(this.backupKey);
    if (backup.ok) {
      this.lastStatus = {
        action: 'load',
        ok: true,
        message: 'Primary save corrupted — recovered valid backup'
      };
      // Repair primary with verified backup
      try {
        this.adapter.setItem(this.storageKey, JSON.stringify(backup.data));
      } catch {
        // Ignore non-fatal repair failure
      }
      return {
        ok: true,
        corrupted: Boolean(primary.present),
        recoveredFromBackup: true,
        migratedFrom: backup.migratedFrom,
        data: backup.data
      };
    }

    const wasCorrupted = Boolean(primary.present || backup.present);
    this.lastStatus = {
      action: 'load',
      ok: false,
      message: wasCorrupted ? `Corrupted save ignored (${primary.reason})` : 'No save found'
    };
    return {
      ok: false,
      corrupted: wasCorrupted,
      recoveredFromBackup: false,
      reason: primary.present ? primary.reason : 'not_found',
      data: null
    };
  }

  clearSave() {
    this.adapter.removeItem(this.storageKey);
    this.adapter.removeItem(this.backupKey);
    this.lastStatus = { action: 'clear', ok: true, message: 'Save data cleared' };
    return { ok: true };
  }
}

import { SPELL_DEFINITIONS } from './SpellDefinition.js';

/**
 * Data-driven registry storing available spells, unlock status, and ordered HUD slot lookup.
 */
export class SpellRegistry {
  constructor(initialDefs = SPELL_DEFINITIONS) {
    /** @type {Map<string, any>} */
    this._defs = new Map();
    /** @type {Set<string>} */
    this.unlockedIds = new Set();

    for (const def of Object.values(initialDefs)) {
      this.register(def);
    }
  }

  register(def) {
    if (!def?.id) throw new Error('Spell definition requires a non-empty id.');
    this._defs.set(def.id, { ...def });
    if (def.unlockedByDefault) {
      this.unlockedIds.add(def.id);
    }
    return this._defs.get(def.id);
  }

  get(spellId) {
    return this._defs.get(spellId) ?? null;
  }

  getBySlot(slotNumber) {
    for (const def of this._defs.values()) {
      if (def.slotIndex === slotNumber) return def;
    }
    return null;
  }

  isUnlocked(spellId) {
    return this.unlockedIds.has(spellId);
  }

  unlock(spellId) {
    if (!this._defs.has(spellId)) return false;
    const isNew = !this.unlockedIds.has(spellId);
    this.unlockedIds.add(spellId);
    return isNew;
  }

  getAllOrdered() {
    return Array.from(this._defs.values()).sort((a, b) => (a.slotIndex ?? 99) - (b.slotIndex ?? 99));
  }

  getUnlockedOrdered() {
    return this.getAllOrdered().filter((s) => this.unlockedIds.has(s.id));
  }

  exportState() {
    return Array.from(this.unlockedIds);
  }

  importState(ids = []) {
    this.unlockedIds.clear();
    for (const def of this._defs.values()) {
      if (def.unlockedByDefault) this.unlockedIds.add(def.id);
    }
    if (Array.isArray(ids)) {
      for (const id of ids) {
        if (this._defs.has(id)) this.unlockedIds.add(id);
      }
    }
  }
}

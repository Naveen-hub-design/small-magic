/**
 * Event bus for spell lifecycle, mana, shield barriers, unlocks, upgrades, and status effects.
 */
export class SpellEvents {
  constructor() {
    /** @type {Map<string, Set<(payload: any) => void>>} */
    this._listeners = new Map();
    this.history = [];
  }

  on(eventType, callback) {
    if (!this._listeners.has(eventType)) {
      this._listeners.set(eventType, new Set());
    }
    this._listeners.get(eventType).add(callback);
    return () => this._listeners.get(eventType)?.delete(callback);
  }

  emit(eventType, payload = {}) {
    const entry = {
      type: eventType,
      at: performance.now(),
      ...payload
    };
    this.history.push(entry);
    if (this.history.length > 80) this.history.shift();

    const exact = this._listeners.get(eventType);
    if (exact) {
      for (const cb of exact) cb(entry);
    }
    const any = this._listeners.get('*');
    if (any) {
      for (const cb of any) cb(entry);
    }
    return entry;
  }

  clear() {
    this._listeners.clear();
    this.history = [];
  }
}

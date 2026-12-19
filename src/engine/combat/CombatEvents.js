/**
 * Scene-agnostic combat event dispatcher connecting attack initiation,
 * validated hit confirmations, damage, stagger, defeat, and targeting updates.
 */
export class CombatEvents {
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
    if (this.history.length > 64) this.history.shift();

    const set = this._listeners.get(eventType);
    if (set) {
      for (const cb of set) {
        cb(entry);
      }
    }
    const wild = this._listeners.get('*');
    if (wild) {
      for (const cb of wild) {
        cb(entry);
      }
    }
    return entry;
  }

  clear() {
    this._listeners.clear();
    this.history = [];
  }
}

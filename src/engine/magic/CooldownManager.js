/**
 * Fixed-timestep independent cooldown tracker per spell/ability ID.
 */
export class CooldownManager {
  constructor() {
    /** @type {Map<string, { remaining: number, total: number }>} */
    this._cooldowns = new Map();
  }

  startCooldown(id, durationSec) {
    const dur = Math.max(0, Number(durationSec) || 0);
    if (dur <= 0) {
      this._cooldowns.delete(id);
      return;
    }
    this._cooldowns.set(id, { remaining: dur, total: dur });
  }

  isReady(id) {
    const entry = this._cooldowns.get(id);
    return !entry || entry.remaining <= 0;
  }

  getRemaining(id) {
    return Math.max(0, this._cooldowns.get(id)?.remaining ?? 0);
  }

  getRatioRemaining(id) {
    const entry = this._cooldowns.get(id);
    if (!entry || entry.total <= 0) return 0;
    return Math.max(0, Math.min(1, entry.remaining / entry.total));
  }

  update(dtSeconds) {
    for (const [id, entry] of this._cooldowns.entries()) {
      entry.remaining -= dtSeconds;
      if (entry.remaining <= 0) {
        this._cooldowns.delete(id);
      }
    }
  }

  getSnapshot() {
    const out = {};
    for (const [id, entry] of this._cooldowns.entries()) {
      out[id] = {
        remaining: Number(entry.remaining.toFixed(2)),
        total: Number(entry.total.toFixed(2)),
        ratio: Number((entry.remaining / Math.max(0.01, entry.total)).toFixed(3))
      };
    }
    return out;
  }

  clear() {
    this._cooldowns.clear();
  }
}

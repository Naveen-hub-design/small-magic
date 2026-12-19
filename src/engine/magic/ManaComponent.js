/**
 * Deterministic mana resource pool with post-cast regen delay and event notifications.
 */
export class ManaComponent {
  /**
   * @param {{
   *   maxMana?: number,
   *   initialMana?: number,
   *   regenPerSec?: number,
   *   regenDelaySec?: number,
   *   onChange?: (state: { currentMana: number, maxMana: number, ratio: number }) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.maxMana = Math.max(1, options.maxMana ?? 100);
    this.currentMana = Math.max(0, Math.min(this.maxMana, options.initialMana ?? this.maxMana));
    this.regenPerSec = options.regenPerSec ?? 8.5;
    this.regenDelaySec = options.regenDelaySec ?? 0.75;
    this._regenDelayRemaining = 0;
    this.onChange = options.onChange ?? null;
  }

  getRatio() {
    return this.maxMana > 0 ? Math.max(0, Math.min(1, this.currentMana / this.maxMana)) : 0;
  }

  canAfford(cost) {
    return this.currentMana + 1e-6 >= Math.max(0, Number(cost) || 0);
  }

  consume(cost) {
    const c = Math.max(0, Number(cost) || 0);
    if (!this.canAfford(c)) {
      return { ok: false, reason: 'insufficient_mana', spent: 0, remaining: this.currentMana };
    }
    this.currentMana = Math.max(0, Number((this.currentMana - c).toFixed(3)));
    if (c > 0) {
      this._regenDelayRemaining = this.regenDelaySec;
      this.onChange?.({ currentMana: this.currentMana, maxMana: this.maxMana, ratio: this.getRatio() });
    }
    return { ok: true, spent: c, remaining: this.currentMana };
  }

  restore(amount) {
    const a = Math.max(0, Number(amount) || 0);
    const before = this.currentMana;
    this.currentMana = Math.min(this.maxMana, Number((this.currentMana + a).toFixed(3)));
    const gained = this.currentMana - before;
    if (gained > 0) {
      this.onChange?.({ currentMana: this.currentMana, maxMana: this.maxMana, ratio: this.getRatio() });
    }
    return gained;
  }

  update(dtSeconds) {
    if (this._regenDelayRemaining > 0) {
      this._regenDelayRemaining = Math.max(0, this._regenDelayRemaining - dtSeconds);
      return;
    }
    if (this.currentMana < this.maxMana) {
      this.restore(this.regenPerSec * dtSeconds);
    }
  }

  reset(ratio = 1.0) {
    this.currentMana = Math.max(0, Math.min(this.maxMana, Math.round(this.maxMana * ratio)));
    this._regenDelayRemaining = 0;
    this.onChange?.({ currentMana: this.currentMana, maxMana: this.maxMana, ratio: this.getRatio() });
  }

  exportState() {
    return {
      currentMana: Number(this.currentMana.toFixed(2)),
      maxMana: this.maxMana
    };
  }

  importState(saved = {}) {
    if (typeof saved.maxMana === 'number' && Number.isFinite(saved.maxMana) && saved.maxMana > 0) {
      this.maxMana = saved.maxMana;
    }
    if (typeof saved.currentMana === 'number' && Number.isFinite(saved.currentMana) && saved.currentMana >= 0) {
      this.currentMana = Math.min(this.maxMana, saved.currentMana);
    }
    this._regenDelayRemaining = 0;
    this.onChange?.({ currentMana: this.currentMana, maxMana: this.maxMana, ratio: this.getRatio() });
  }
}

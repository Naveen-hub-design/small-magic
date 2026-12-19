/**
 * Reusable health, stagger meter, and invulnerability component shared by Player and Enemies.
 */
export class HealthComponent {
  /**
   * @param {{
   *   maxHp?: number,
   *   staggerThreshold?: number,
   *   staggerDecayPerSec?: number,
   *   invulnerabilityCooldown?: number,
   *   onDamage?: (info: any) => void,
   *   onStagger?: (info: any) => void,
   *   onDeath?: (info: any) => void,
   *   onHeal?: (info: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.maxHp = Math.max(1, options.maxHp ?? 100);
    this.currentHp = this.maxHp;
    this.staggerThreshold = Math.max(1, options.staggerThreshold ?? 100);
    this.currentStagger = 0;
    this.staggerDecayPerSec = options.staggerDecayPerSec ?? 16;
    this.invulnerabilityCooldown = options.invulnerabilityCooldown ?? 0;

    this.alive = true;
    this._invulnRemaining = 0;
    this.externalInvulnerable = false;
    this._timeSinceDamage = 999;

    this.onDamage = options.onDamage ?? null;
    this.onStagger = options.onStagger ?? null;
    this.onDeath = options.onDeath ?? null;
    this.onHeal = options.onHeal ?? null;
  }

  setExternalInvulnerable(flag) {
    this.externalInvulnerable = Boolean(flag);
  }

  isInvulnerable() {
    return this.externalInvulnerable || this._invulnRemaining > 0;
  }

  getHealthRatio() {
    return this.maxHp > 0 ? Math.max(0, Math.min(1, this.currentHp / this.maxHp)) : 0;
  }

  getStaggerRatio() {
    return this.staggerThreshold > 0 ? Math.max(0, Math.min(1, this.currentStagger / this.staggerThreshold)) : 0;
  }

  update(dtSeconds) {
    if (!this.alive) return;
    if (this._invulnRemaining > 0) {
      this._invulnRemaining = Math.max(0, this._invulnRemaining - dtSeconds);
    }
    this._timeSinceDamage += dtSeconds;
    if (this.currentStagger > 0 && this._timeSinceDamage > 1.2) {
      this.currentStagger = Math.max(0, this.currentStagger - this.staggerDecayPerSec * dtSeconds);
    }
  }

  applyDamage(amount, opts = {}) {
    if (!this.alive) return { applied: false, reason: 'dead', damage: 0 };
    if (!opts.bypassInvulnerability && this.isInvulnerable()) {
      return { applied: false, reason: 'invulnerable', damage: 0 };
    }

    const dmg = Math.max(0, Number(amount) || 0);
    if (dmg <= 0) return { applied: false, reason: 'zero_damage', damage: 0 };

    this.currentHp = Math.max(0, this.currentHp - dmg);
    this._timeSinceDamage = 0;
    if (this.invulnerabilityCooldown > 0) {
      this._invulnRemaining = this.invulnerabilityCooldown;
    }

    let triggeredStagger = false;
    const stag = Math.max(0, Number(opts.staggerDamage) || 0);
    if (this.currentHp > 0 && stag > 0) {
      this.currentStagger += stag;
      if (this.currentStagger >= this.staggerThreshold) {
        this.currentStagger = 0;
        triggeredStagger = true;
      }
    }

    const died = this.currentHp <= 0;
    if (died) {
      this.alive = false;
      this.currentStagger = 0;
    }

    const info = {
      applied: true,
      damage: dmg,
      remainingHp: this.currentHp,
      maxHp: this.maxHp,
      triggeredStagger,
      died,
      attackerId: opts.attackerId ?? null,
      knockback: opts.knockback ?? null
    };

    this.onDamage?.(info);
    if (triggeredStagger) this.onStagger?.(info);
    if (died) this.onDeath?.(info);
    return info;
  }

  heal(amount) {
    if (!this.alive) return 0;
    const h = Math.max(0, Number(amount) || 0);
    const before = this.currentHp;
    this.currentHp = Math.min(this.maxHp, this.currentHp + h);
    const gained = this.currentHp - before;
    if (gained > 0) {
      this.onHeal?.({ healed: gained, currentHp: this.currentHp, maxHp: this.maxHp });
    }
    return gained;
  }

  reset(hpRatio = 1.0) {
    this.alive = true;
    this.currentHp = Math.max(1, Math.round(this.maxHp * hpRatio));
    this.currentStagger = 0;
    this._invulnRemaining = 0;
    this.externalInvulnerable = false;
    this._timeSinceDamage = 999;
  }
}

/**
 * Deterministic elemental status effect scheduler for enemies and targets.
 * Enforces non-infinite stacking rules, clean expiration recovery, and bounded AI impacts.
 */
export class StatusEffectManager {
  /**
   * @param {{
   *   onApply?: (entityId: string, effect: any) => void,
   *   onTick?: (entityId: string, effect: any) => void,
   *   onExpire?: (entityId: string, effect: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.onApply = options.onApply ?? null;
    this.onTick = options.onTick ?? null;
    this.onExpire = options.onExpire ?? null;

    /** @type {Map<string, Map<string, any>>} */
    this._active = new Map();
    /** @type {Map<string, Map<string, number>>} */
    this._immunities = new Map();
  }

  applyStatus(entityId, spec, sourceInfo = {}) {
    if (!entityId || !spec?.type) return { applied: false, reason: 'invalid_spec' };

    const immMap = this._immunities.get(entityId);
    if (immMap && (immMap.get(spec.type) ?? 0) > 0) {
      return { applied: false, reason: 'stun_immunity_active' };
    }

    if (!this._active.has(entityId)) {
      this._active.set(entityId, new Map());
    }
    const entityEffects = this._active.get(entityId);
    const existing = entityEffects.get(spec.type);

    const dur = Math.max(0.1, spec.duration ?? 2.0);
    if (existing) {
      // Refresh duration safely without stacking multiplicative slow or stun infinity
      existing.remaining = Math.max(existing.remaining, dur);
      existing.duration = Math.max(existing.duration, dur);
      return { applied: true, refreshed: true, effect: { ...existing } };
    }

    const entry = {
      type: spec.type,
      duration: dur,
      remaining: dur,
      tickInterval: spec.tickInterval ?? 0,
      tickElapsed: 0,
      tickDamage: spec.tickDamage ?? 0,
      speedMultiplier: spec.speedMultiplier ?? 1.0,
      animScaleMultiplier: spec.animScaleMultiplier ?? 1.0,
      damageBonusMultiplier: spec.damageBonusMultiplier ?? 1.0,
      cooldownImmunitySec: spec.cooldownImmunitySec ?? 0,
      attackerId: sourceInfo.attackerId ?? 'player_kaelen'
    };

    entityEffects.set(spec.type, entry);
    this.onApply?.(entityId, { ...entry });
    return { applied: true, refreshed: false, effect: { ...entry } };
  }

  hasStatus(entityId, type) {
    return Boolean(this._active.get(entityId)?.has(type));
  }

  getActiveEffects(entityId) {
    const m = this._active.get(entityId);
    if (!m) return [];
    return Array.from(m.values()).map((e) => ({ ...e }));
  }

  /**
   * Computes aggregate simulation modifiers cleanly for an entity AI/controller.
   */
  getModifiers(entityId) {
    const m = this._active.get(entityId);
    if (!m || m.size === 0) {
      return {
        moveSpeedMultiplier: 1.0,
        animSpeedMultiplier: 1.0,
        incomingDamageMultiplier: 1.0,
        stunned: false,
        burning: false,
        chilled: false,
        arcaneMarked: false
      };
    }

    let moveMult = 1.0;
    let animMult = 1.0;
    let dmgMult = 1.0;
    let stunned = false;
    let burning = false;
    let chilled = false;
    let arcaneMarked = false;

    for (const e of m.values()) {
      if (e.type === 'CHILL_SLOW') {
        chilled = true;
        moveMult = Math.min(moveMult, e.speedMultiplier);
        animMult = Math.min(animMult, e.animScaleMultiplier);
      } else if (e.type === 'SHOCK_STUN') {
        stunned = true;
      } else if (e.type === 'BURN') {
        burning = true;
      } else if (e.type === 'ARCANE_RESONANCE') {
        arcaneMarked = true;
        dmgMult = Math.max(dmgMult, e.damageBonusMultiplier);
      }
    }

    return {
      moveSpeedMultiplier: moveMult,
      animSpeedMultiplier: animMult,
      incomingDamageMultiplier: dmgMult,
      stunned,
      burning,
      chilled,
      arcaneMarked
    };
  }

  update(dtSeconds) {
    // Advance immunity cooldowns
    for (const [eid, imm] of this._immunities.entries()) {
      for (const [type, rem] of imm.entries()) {
        const next = rem - dtSeconds;
        if (next <= 0) imm.delete(type);
        else imm.set(type, next);
      }
      if (imm.size === 0) this._immunities.delete(eid);
    }

    // Advance active effects
    for (const [entityId, effects] of this._active.entries()) {
      for (const [type, eff] of effects.entries()) {
        if (eff.tickInterval > 0 && eff.tickDamage > 0) {
          eff.tickElapsed += dtSeconds;
          if (eff.tickElapsed >= eff.tickInterval) {
            eff.tickElapsed -= eff.tickInterval;
            this.onTick?.(entityId, { ...eff });
          }
        }

        eff.remaining -= dtSeconds;
        if (eff.remaining <= 0) {
          effects.delete(type);
          if (eff.cooldownImmunitySec > 0) {
            if (!this._immunities.has(entityId)) this._immunities.set(entityId, new Map());
            this._immunities.get(entityId).set(type, eff.cooldownImmunitySec);
          }
          this.onExpire?.(entityId, { ...eff });
        }
      }
      if (effects.size === 0) {
        this._active.delete(entityId);
      }
    }
  }

  clearEntity(entityId) {
    this._active.delete(entityId);
    this._immunities.delete(entityId);
  }

  clearAll() {
    this._active.clear();
    this._immunities.clear();
  }
}

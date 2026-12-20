/**
 * Connects physics collider / DamageSystem hits directly to an EnemyBase entity.
 * Validates alive state, applies single-pass EnemyHealth elemental/physical damage +
 * guard mitigation + stagger, notifies EnemyBase feedback & EnemyController AI reactions.
 */
export class EnemyDamageReceiver {
  /**
   * @param {{
   *   enemy: import('./EnemyBase.js').EnemyBase,
   *   onHit?: (info: any) => void
   * }} options
   */
  constructor(options) {
    this.enemy = options.enemy;
    this.onHit = options.onHit ?? null;
  }

  receiveDamage(payload) {
    if (!this.enemy || !this.enemy.health.alive) {
      return { applied: false, reason: 'already_dead', damage: 0 };
    }

    const element = payload.element || 'physical';
    const opts = {
      staggerDamage: payload.staggerDamage ?? 25,
      attackerId: payload.attackerId,
      knockback: payload.knockback,
      bypassGuard: Boolean(payload.bypassGuard)
    };

    const res =
      typeof this.enemy.health.applyElementalDamage === 'function'
        ? this.enemy.health.applyElementalDamage(payload.damage, element, opts)
        : {
            ...this.enemy.health.applyDamage(payload.damage, opts),
            element,
            multiplier: 1.0,
            relation: 'neutral',
            feedbackLabel: '',
            feedbackColor: '#eef6ff',
            guarded: false
          };

    if (res.applied) {
      this.enemy.lastDamageElement = res.element || element;
      this.enemy.flashHit(res.guarded ? 0.12 : 0.18);
      if (payload.knockback) {
        const kbMult = res.guarded ? 0.32 : 1.0;
        this.enemy.applyKnockback(payload.knockback.x * kbMult, payload.knockback.z * kbMult);
      }
      const hitInfo = {
        ...res,
        element: res.element || element,
        attackId: payload.attackId,
        hitPoint: payload.hitPoint ?? this.enemy.position.clone()
      };
      if (res.relation !== 'neutral' || res.guarded) {
        this.enemy.onElementalFeedback?.({
          enemy: this.enemy,
          element: hitInfo.element,
          relation: res.relation,
          multiplier: res.multiplier,
          label: res.guarded && !res.feedbackLabel ? 'GUARDED' : res.feedbackLabel,
          color: res.guarded ? '#a9c7e8' : res.feedbackColor,
          damage: res.damage,
          guarded: res.guarded
        });
      }
      this.onHit?.(hitInfo);
    }

    return res;
  }

  onElementalHit(info) {
    this.enemy?.onElementalHit?.(info);
  }
}

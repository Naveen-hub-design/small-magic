/**
 * Connects physics collider / DamageSystem hits directly to an EnemyBase entity.
 * Validates alive state, applies HealthComponent damage + stagger, notifies EnemyController
 * of knockback and AI state reactions (HIT_REACT, STAGGER, DEATH).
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

    const res = this.enemy.health.applyDamage(payload.damage, {
      staggerDamage: payload.staggerDamage ?? 25,
      attackerId: payload.attackerId,
      knockback: payload.knockback
    });

    if (res.applied) {
      this.enemy.lastDamageElement = payload.element || 'physical';
      this.enemy.flashHit(0.18);
      if (payload.knockback) {
        this.enemy.applyKnockback(payload.knockback.x, payload.knockback.z);
      }
      this.onHit?.({ ...res, element: payload.element || 'physical', attackId: payload.attackId });
    }

    return res;
  }

  onElementalHit(info) {
    this.enemy?.onElementalHit?.(info);
  }
}

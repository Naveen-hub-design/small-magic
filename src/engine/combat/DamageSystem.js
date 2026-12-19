import * as THREE from 'three';

/**
 * Resolves damage application, knockback vectors, stagger buildup,
 * destructible fractures, and event notifications cleanly.
 */
export class DamageSystem {
  /**
   * @param {{
   *   combatEvents: import('./CombatEvents.js').CombatEvents,
   *   destructionSystem?: import('../physics/DestructionSystem.js').DestructionSystem | null,
   *   onVisualHitEffect?: (position: THREE.Vector3, info: any) => void
   * }} options
   */
  constructor(options) {
    this.combatEvents = options.combatEvents;
    this.destructionSystem = options.destructionSystem ?? null;
    this.onVisualHitEffect = options.onVisualHitEffect ?? null;
    /** @type {Map<string, any>} */
    this.receivers = new Map();
    this._kbDirTmp = new THREE.Vector3();
  }

  registerReceiver(entityId, receiver) {
    if (entityId && receiver) {
      this.receivers.set(entityId, receiver);
    }
  }

  unregisterReceiver(entityId) {
    this.receivers.delete(entityId);
  }

  /**
   * Applies validated hit impact to an entity receiver or destructible prop.
   *
   * @param {{
   *   attackerId: string,
   *   attackerPos: THREE.Vector3,
   *   targetHit: { targetId: string, meta: any, point: THREE.Vector3 },
   *   attackDef: Record<string, any>
   * }} params
   */
  applyHit(params) {
    const { attackerId, attackerPos, targetHit, attackDef } = params;
    const meta = targetHit.meta || {};

    // Handle Rapier destructible crates & urns hit by melee/spell
    if (meta.tag === 'destructible' && meta.destructibleId && this.destructionSystem) {
      this._kbDirTmp
        .set(targetHit.point.x - attackerPos.x, 0.35, targetHit.point.z - attackerPos.z)
        .normalize();
      const broken = this.destructionSystem.fractureProp(
        meta.destructibleId,
        this._kbDirTmp,
        attackDef.knockbackSpeed ?? 7.0
      );
      if (broken) {
        this.combatEvents?.emit('destructible_broken', {
          attackerId,
          destructibleId: meta.destructibleId,
          attackId: attackDef.id,
          point: targetHit.point.clone()
        });
      }
      return { applied: broken, type: 'destructible' };
    }

    const receiver = meta.receiver || this.receivers.get(targetHit.targetId);
    if (!receiver || typeof receiver.receiveDamage !== 'function') {
      return { applied: false, reason: 'no_receiver' };
    }

    this._kbDirTmp.set(targetHit.point.x - attackerPos.x, 0, targetHit.point.z - attackerPos.z);
    if (this._kbDirTmp.lengthSq() > 1e-4) {
      this._kbDirTmp.normalize();
    } else {
      this._kbDirTmp.set(0, 0, 1);
    }

    const knockback = {
      x: this._kbDirTmp.x * (attackDef.knockbackSpeed ?? 4.0),
      z: this._kbDirTmp.z * (attackDef.knockbackSpeed ?? 4.0)
    };

    const result = receiver.receiveDamage({
      damage: attackDef.damage,
      staggerDamage: attackDef.staggerDamage ?? 25,
      attackerId,
      attackId: attackDef.id,
      element: attackDef.element ?? 'physical',
      knockback,
      hitPoint: targetHit.point
    });

    if (result?.applied) {
      this.onVisualHitEffect?.(targetHit.point, { attackDef, result });
      this.combatEvents?.emit('damage_applied', {
        attackerId,
        targetId: targetHit.targetId,
        attackId: attackDef.id,
        damage: result.damage,
        remainingHp: result.remainingHp,
        triggeredStagger: result.triggeredStagger,
        died: result.died,
        point: targetHit.point.clone()
      });
      if (result.triggeredStagger) {
        this.combatEvents?.emit('stagger_triggered', { targetId: targetHit.targetId });
      }
      if (result.died) {
        this.combatEvents?.emit('entity_defeated', { targetId: targetHit.targetId, attackerId });
      }
    }

    return result;
  }
}

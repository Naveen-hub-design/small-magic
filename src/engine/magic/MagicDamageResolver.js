import * as THREE from 'three';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

/**
 * Resolves elemental spell damage, charged scaling, upgrade bonuses, AoE blast overlap,
 * destructible impacts, and elemental status application while enforcing strict per-cast deduplication.
 */
export class MagicDamageResolver {
  /**
   * @param {{
   *   damageSystem: import('../combat/DamageSystem.js').DamageSystem,
   *   statusEffects: import('./StatusEffectManager.js').StatusEffectManager,
   *   upgrades: import('./SpellUpgradeManager.js').SpellUpgradeManager,
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   spellEvents?: import('./SpellEvents.js').SpellEvents | null
   * }} options
   */
  constructor(options) {
    this.damageSystem = options.damageSystem;
    this.statusEffects = options.statusEffects;
    this.upgrades = options.upgrades;
    this.physicsWorld = options.physicsWorld ?? null;
    this.spellEvents = options.spellEvents ?? null;
    this._dirTmp = new THREE.Vector3();
  }

  /**
   * Computes scalar damage and AoE radius incorporating upgrade rank, charge ratio, and damage multipliers.
   */
  computeSpellStats(spellDef, { chargeRatio = 0, damageMultiplier = 1.0 } = {}) {
    const rankMult = this.upgrades ? this.upgrades.getDamageMultiplier(spellDef.id) : 1.0;
    const aoeRankMult = this.upgrades ? this.upgrades.getAoeMultiplier(spellDef.id) : 1.0;
    const clampedCharge = Math.max(0, Math.min(1, chargeRatio));
    const chargeDmgMult =
      clampedCharge > 0
        ? 1 + ((spellDef.chargedDamageMultiplier ?? 1.5) - 1) * clampedCharge
        : 1.0;

    const baseAoe = spellDef.aoeRadius ?? 0;
    const chargedAoe = spellDef.chargedAoeRadius ?? baseAoe;
    const aoeRadius =
      (clampedCharge > 0 ? baseAoe + (chargedAoe - baseAoe) * clampedCharge : baseAoe) * aoeRankMult;

    const damage = Math.round(spellDef.damage * rankMult * chargeDmgMult * damageMultiplier);
    const staggerDamage = Math.round(
      (spellDef.staggerDamage ?? 30) * (1 + clampedCharge * 0.4) * Math.sqrt(rankMult)
    );
    const knockbackSpeed = (spellDef.knockbackSpeed ?? 4.5) * (1 + clampedCharge * 0.28);

    return {
      damage,
      staggerDamage,
      knockbackSpeed,
      aoeRadius,
      charged: clampedCharge >= 0.05,
      chargeRatio: clampedCharge,
      rank: this.upgrades?.getRank(spellDef.id) ?? 1
    };
  }

  /**
   * Applies direct damage + status effect to one validated target hit, deduplicated by hitTargetIds.
   */
  resolveTargetHit({
    attackerId = 'player_kaelen',
    attackerPos,
    targetHit,
    spellDef,
    chargeRatio = 0,
    damageMultiplier = 1.0,
    hitTargetIds = null
  }) {
    if (!targetHit?.targetId || !this.damageSystem) return null;
    if (hitTargetIds?.has(targetHit.targetId)) {
      return { applied: false, reason: 'deduplicated' };
    }
    hitTargetIds?.add(targetHit.targetId);

    const targetModifiers = this.statusEffects?.getModifiers(targetHit.targetId);
    const modMult = targetModifiers?.incomingDamageMultiplier ?? 1.0;
    const stats = this.computeSpellStats(spellDef, {
      chargeRatio,
      damageMultiplier: damageMultiplier * modMult
    });

    const attackDef = {
      id: `${spellDef.id}${stats.charged ? '_charged' : ''}`,
      spellId: spellDef.id,
      element: spellDef.element,
      damage: stats.damage,
      staggerDamage: stats.staggerDamage,
      knockbackSpeed: stats.knockbackSpeed,
      charged: stats.charged
    };

    const result = this.damageSystem.applyHit({
      attackerId,
      attackerPos,
      targetHit,
      attackDef
    });

    if (result?.applied && result.type !== 'destructible') {
      let statusResult = null;
      if (spellDef.statusEffect && this.statusEffects && !result.died) {
        statusResult = this.statusEffects.applyStatus(targetHit.targetId, spellDef.statusEffect, {
          attackerId
        });
      }

      const receiver = targetHit.meta?.receiver || this.damageSystem.receivers?.get(targetHit.targetId);
      if (receiver && typeof receiver.onElementalHit === 'function') {
        receiver.onElementalHit({
          element: spellDef.element,
          spellId: spellDef.id,
          damage: result.damage ?? stats.damage,
          charged: stats.charged,
          statusResult,
          point: targetHit.point?.clone ? targetHit.point.clone() : targetHit.point
        });
      }

      this.spellEvents?.emit('spell_hit', {
        attackerId,
        targetId: targetHit.targetId,
        spellId: spellDef.id,
        element: spellDef.element,
        damage: result.damage ?? stats.damage,
        charged: stats.charged,
        died: Boolean(result.died),
        statusApplied: statusResult?.applied ? spellDef.statusEffect.type : null,
        point: targetHit.point?.clone ? targetHit.point.clone() : targetHit.point
      });

      return { ...result, statusResult, element: spellDef.element };
    }

    return result;
  }

  /**
   * Executes AoE radial overlap around an impact center, hitting enemies and destructibles within radius
   * once per cast while checking solid wall obstruction.
   */
  resolveAoEImpact({
    attackerId = 'player_kaelen',
    impactPos,
    spellDef,
    chargeRatio = 0,
    damageMultiplier = 0.72,
    hitTargetIds = new Set(),
    excludeCollider = null
  }) {
    const pw = this.physicsWorld;
    if (!pw?.initialized || pw.disposed || !pw.RAPIER) return [];

    const stats = this.computeSpellStats(spellDef, { chargeRatio });
    if (stats.aoeRadius <= 0.1) return [];

    const shape = new pw.RAPIER.Ball(stats.aoeRadius);
    const overlaps = pw.overlapShape(
      shape,
      { x: impactPos.x, y: impactPos.y, z: impactPos.z },
      null,
      {
        filterGroups: COLLISION_GROUPS.PLAYER_ATTACK_FILTER,
        excludeCollider
      }
    );

    const results = [];
    for (const ov of overlaps) {
      const meta = ov.meta;
      if (!meta) continue;
      const targetId = meta.entityId || meta.destructibleId;
      if (!targetId || targetId === attackerId) continue;
      if (hitTargetIds.has(targetId)) continue;

      const tPos = ov.collider.translation();
      const dx = tPos.x - impactPos.x;
      const dy = tPos.y - impactPos.y;
      const dz = tPos.z - impactPos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > stats.aoeRadius + 0.65) continue;

      // Ensure solid architectural wall does not allow AoE clipping
      if (dist > 0.5) {
        const blockRay = pw.castRay(
          { x: impactPos.x, y: impactPos.y + 0.2, z: impactPos.z },
          { x: dx / dist, y: dy / dist, z: dz / dist },
          dist - 0.2,
          { filterGroups: COLLISION_GROUPS.CAMERA_RAY_FILTER, excludeCollider }
        );
        if (blockRay && blockRay.meta?.tag !== 'destructible') {
          continue;
        }
      }

      const falloff = Math.max(0.55, 1 - (dist / (stats.aoeRadius + 0.8)) * 0.35);
      const hitObj = {
        targetId,
        collider: ov.collider,
        meta,
        point: new THREE.Vector3(tPos.x, tPos.y, tPos.z),
        distance: dist
      };
      const res = this.resolveTargetHit({
        attackerId,
        attackerPos: impactPos,
        targetHit: hitObj,
        spellDef,
        chargeRatio,
        damageMultiplier: damageMultiplier * falloff,
        hitTargetIds
      });
      if (res?.applied) {
        results.push({ targetId, res, point: hitObj.point });
      }
    }
    return results;
  }
}

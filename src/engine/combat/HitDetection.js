import * as THREE from 'three';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

/**
 * Physics-backed attack hit detection using Rapier shape overlaps and swept ray/sphere casts.
 * Enforces facing cone validation, wall obstruction checks, collision layer filtering,
 * and per-swing deduplication so attacks cannot hit behind the caster or deal per-frame duplicates.
 */
export class HitDetection {
  /**
   * @param {{ physicsWorld: import('../physics/PhysicsWorld.js').PhysicsWorld }} options
   */
  constructor(options) {
    this.physicsWorld = options.physicsWorld;
    this._dirTmp = new THREE.Vector3();
    this._fwdTmp = new THREE.Vector3();
    this._originTmp = new THREE.Vector3();
  }

  /**
   * Performs a swept melee volume check along the attacker's strike arc during an active window.
   *
   * @param {{
   *   attackerId: string,
   *   attackerPos: THREE.Vector3,
   *   attackerYaw: number,
   *   attackDef: Record<string, any>,
   *   strikeOrigin?: THREE.Vector3 | null,
   *   filterGroups?: number,
   *   excludeCollider?: any,
   *   excludeRigidBody?: any,
   *   alreadyHitIds?: Set<string>
   * }} params
   */
  queryMeleeHits(params) {
    const pw = this.physicsWorld;
    if (!pw?.initialized || pw.disposed || !pw.RAPIER) return [];

    const def = params.attackDef;
    const yaw = params.attackerYaw;
    this._fwdTmp.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();

    const origin = params.strikeOrigin
      ? this._originTmp.copy(params.strikeOrigin)
      : this._originTmp.set(
          params.attackerPos.x,
          params.attackerPos.y + 1.05,
          params.attackerPos.z
        );

    const forwardOffset = Math.max(0.6, def.reach * 0.55);
    const probePos = {
      x: origin.x + this._fwdTmp.x * forwardOffset,
      y: origin.y,
      z: origin.z + this._fwdTmp.z * forwardOffset
    };

    const probeRadius = Math.max(def.radius ?? 0.85, def.reach * 0.45);
    const shape = new pw.RAPIER.Ball(probeRadius);
    const overlaps = pw.overlapShape(shape, probePos, null, {
      filterGroups: params.filterGroups ?? COLLISION_GROUPS.PLAYER_ATTACK_FILTER,
      excludeCollider: params.excludeCollider,
      excludeRigidBody: params.excludeRigidBody
    });

    const minDot = Math.cos(((def.arcDeg ?? 130) * 0.5 * Math.PI) / 180);
    const validHits = [];

    for (const ov of overlaps) {
      const meta = ov.meta;
      if (!meta) continue;
      const targetId = meta.entityId || meta.destructibleId;
      if (!targetId || targetId === params.attackerId) continue;
      if (params.alreadyHitIds?.has(targetId)) continue;

      const tPos = ov.collider.translation();
      const dx = tPos.x - params.attackerPos.x;
      const dz = tPos.z - params.attackerPos.z;
      const horizDist = Math.hypot(dx, dz);

      if (horizDist > def.reach + 0.55) continue;

      if (horizDist > 0.15) {
        this._dirTmp.set(dx / horizDist, 0, dz / horizDist);
        const dot = this._fwdTmp.dot(this._dirTmp);
        if (dot < minDot) {
          // Reject targets standing behind the attacker outside attack swing arc
          continue;
        }
      }

      // Check line-of-sight isn't completely blocked by solid stone pillar/wall
      if (horizDist > 0.45) {
        const blockRay = pw.castRay(
          { x: origin.x, y: origin.y, z: origin.z },
          { x: dx / horizDist, y: 0, z: dz / horizDist },
          horizDist - 0.15,
          {
            filterGroups: COLLISION_GROUPS.CAMERA_RAY_FILTER,
            excludeCollider: params.excludeCollider
          }
        );
        if (blockRay && blockRay.meta?.tag !== 'destructible') {
          continue;
        }
      }

      params.alreadyHitIds?.add(targetId);
      validHits.push({
        targetId,
        collider: ov.collider,
        meta,
        point: new THREE.Vector3(tPos.x, tPos.y, tPos.z),
        distance: horizDist
      });
    }

    return validHits;
  }

  /**
   * Sweeps an arcane spell sphere along aim direction respecting walls, enemies, and destructibles.
   */
  queryRangedSpellHit(params) {
    const pw = this.physicsWorld;
    if (!pw?.initialized || pw.disposed || !pw.RAPIER) return null;

    const def = params.attackDef;
    const yaw = params.attackerYaw;
    const dir = this._fwdTmp.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
    const origin = params.strikeOrigin
      ? { x: params.strikeOrigin.x, y: params.strikeOrigin.y, z: params.strikeOrigin.z }
      : { x: params.attackerPos.x + dir.x * 0.5, y: params.attackerPos.y + 1.15, z: params.attackerPos.z + dir.z * 0.5 };

    const shape = new pw.RAPIER.Ball(def.radius ?? 0.55);
    const castHit = pw.castShape(
      shape,
      origin,
      null,
      { x: dir.x, y: dir.y, z: dir.z },
      def.reach ?? 10.5,
      {
        filterGroups: params.filterGroups ?? COLLISION_GROUPS.PLAYER_ATTACK_FILTER,
        excludeCollider: params.excludeCollider,
        excludeRigidBody: params.excludeRigidBody
      }
    );

    if (!castHit || !castHit.meta) return null;
    const targetId = castHit.meta.entityId || castHit.meta.destructibleId;
    if (!targetId || targetId === params.attackerId) return null;
    if (params.alreadyHitIds?.has(targetId)) return null;

    params.alreadyHitIds?.add(targetId);
    const hitPoint = castHit.witness
      ? new THREE.Vector3(castHit.witness.x, castHit.witness.y, castHit.witness.z)
      : new THREE.Vector3(
          origin.x + dir.x * castHit.distance,
          origin.y + dir.y * castHit.distance,
          origin.z + dir.z * castHit.distance
        );

    return {
      targetId,
      collider: castHit.collider,
      meta: castHit.meta,
      point: hitPoint,
      distance: castHit.distance
    };
  }
}

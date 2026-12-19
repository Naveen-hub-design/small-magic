import * as THREE from 'three';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

/**
 * Resolves spell aim direction, soft-aim target assistance, spawn muzzle world coordinates,
 * and wall line-of-sight checks across locked and unlocked third-person camera aiming.
 */
export class SpellTargeting {
  /**
   * @param {{
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   targetingSystem?: import('../combat/TargetingSystem.js').TargetingSystem | null
   * }} [options]
   */
  constructor(options = {}) {
    this.physicsWorld = options.physicsWorld ?? null;
    this.targetingSystem = options.targetingSystem ?? null;
    this._dir = new THREE.Vector3();
    this._toTarget = new THREE.Vector3();
    this._flatFwd = new THREE.Vector3();
  }

  /**
   * Resolves the 3D aim unit vector and optional target entity from caster state + camera/lock-on.
   *
   * @param {{
   *   casterPos: THREE.Vector3,
   *   casterYaw: number,
   *   origin: THREE.Vector3,
   *   camera?: THREE.Camera | null,
   *   maxRange?: number,
   *   allowSoftAim?: boolean
   * }} params
   */
  resolveAim(params) {
    const {
      casterPos,
      casterYaw,
      origin,
      camera = null,
      maxRange = 26,
      allowSoftAim = true
    } = params;

    const ts = this.targetingSystem;
    if (ts?.lockedTarget && (typeof ts.lockedTarget.isAlive !== 'function' || ts.lockedTarget.isAlive())) {
      const tPos = ts.lockedTarget.getWorldPosition
        ? ts.lockedTarget.getWorldPosition()
        : ts.lockedTarget.position;
      if (tPos) {
        this._dir.set(tPos.x - origin.x, tPos.y + 1.05 - origin.y, tPos.z - origin.z);
        if (this._dir.lengthSq() > 1e-4) {
          return {
            direction: this._dir.normalize().clone(),
            target: ts.lockedTarget,
            targetPos: tPos.clone(),
            locked: true
          };
        }
      }
    }

    if (allowSoftAim && ts && typeof ts.findBestTarget === 'function') {
      const softTarget = ts.findBestTarget(casterPos, camera, Math.min(maxRange, 18));
      if (softTarget) {
        const sPos = softTarget.getWorldPosition
          ? softTarget.getWorldPosition()
          : softTarget.position;
        if (sPos) {
          const aimFwdX = Math.sin(casterYaw);
          const aimFwdZ = Math.cos(casterYaw);
          this._flatFwd.set(aimFwdX, 0, aimFwdZ).normalize();
          this._toTarget.set(sPos.x - casterPos.x, 0, sPos.z - casterPos.z);
          const dist = this._toTarget.length();
          if (dist > 0.2) {
            this._toTarget.divideScalar(dist);
            const dot = this._flatFwd.dot(this._toTarget);
            if (dot > 0.55) {
              this._dir.set(sPos.x - origin.x, sPos.y + 1.0 - origin.y, sPos.z - origin.z);
              if (this._dir.lengthSq() > 1e-4) {
                return {
                  direction: this._dir.normalize().clone(),
                  target: softTarget,
                  targetPos: sPos.clone(),
                  locked: false,
                  softAimed: true
                };
              }
            }
          }
        }
      }
    }

    // Fallback to camera flat aim yaw or caster facing yaw
    this._dir.set(Math.sin(casterYaw), 0, Math.cos(casterYaw));
    if (camera && camera.getWorldDirection) {
      camera.getWorldDirection(this._flatFwd);
      // Slight gentle downward/forward aim alignment if camera points ahead of caster
      const camYaw = Math.atan2(this._flatFwd.x, this._flatFwd.z);
      const facingFwdDot =
        Math.sin(casterYaw) * Math.sin(camYaw) + Math.cos(casterYaw) * Math.cos(camYaw);
      if (facingFwdDot > 0.72) {
        this._dir.set(this._flatFwd.x, Math.max(-0.28, Math.min(0.15, this._flatFwd.y * 0.45)), this._flatFwd.z);
      }
    }

    if (this._dir.lengthSq() < 1e-5) {
      this._dir.set(0, 0, 1);
    }
    return {
      direction: this._dir.normalize().clone(),
      target: null,
      targetPos: null,
      locked: false,
      softAimed: false
    };
  }

  hasLineOfSight(fromPos, toPos, excludeCollider = null) {
    const pw = this.physicsWorld;
    if (!pw?.initialized || pw.disposed) return true;
    const dx = toPos.x - fromPos.x;
    const dy = toPos.y - fromPos.y;
    const dz = toPos.z - fromPos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist <= 0.45) return true;
    const hit = pw.castRay(
      { x: fromPos.x, y: fromPos.y, z: fromPos.z },
      { x: dx / dist, y: dy / dist, z: dz / dist },
      dist - 0.25,
      {
        filterGroups: COLLISION_GROUPS.CAMERA_RAY_FILTER,
        excludeCollider
      }
    );
    return !hit || hit.meta?.tag === 'destructible';
  }
}

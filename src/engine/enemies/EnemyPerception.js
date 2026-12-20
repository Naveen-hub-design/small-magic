import * as THREE from 'three';
import { COLLISION_GROUPS } from '../physics/CollisionLayers.js';

/**
 * Modular enemy sensory perception, Rapier LOS validation, obstacle-aware steering,
 * patrol waypoint stepping, and AI update-frequency LOD scheduling.
 */
export class EnemyPerception {
  /**
   * @param {{
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   detectionRange?: number,
   *   fovDeg?: number,
   *   closeAggroRadius?: number,
   *   requireLineOfSight?: boolean
   * }} [options]
   */
  constructor(options = {}) {
    this.physicsWorld = options.physicsWorld ?? null;
    this.detectionRange = options.detectionRange ?? 14.0;
    this.fovDeg = options.fovDeg ?? 140;
    this.closeAggroRadius = options.closeAggroRadius ?? 3.6;
    this.requireLineOfSight = options.requireLineOfSight ?? true;

    this._originTmp = new THREE.Vector3();
    this._dirTmp = new THREE.Vector3();
    this._whiskerDir = new THREE.Vector3();
    this.alertMemoryRemaining = 0;
    this._aiLodCooldown = 0;
  }

  /**
   * Grants temporary awareness when struck from outside FOV or alerted by an ally.
   */
  triggerAlertMemory(durationSec = 4.0) {
    this.alertMemoryRemaining = Math.max(this.alertMemoryRemaining, durationSec);
  }

  stepTimers(dt) {
    if (this.alertMemoryRemaining > 0) {
      this.alertMemoryRemaining = Math.max(0, this.alertMemoryRemaining - dt);
    }
  }

  /**
   * Lightweight update scheduling: skips redundant raycasts/re-evaluations for idle distant entities
   * beyond 26m without altering active combat timers or gameplay fairness.
   */
  shouldEvaluateAI(distToPlayer, canonicalState, dt) {
    if (canonicalState !== 'Idle' && canonicalState !== 'Patrol') {
      this._aiLodCooldown = 0;
      return true;
    }
    if (!Number.isFinite(distToPlayer) || distToPlayer <= 26.0) {
      this._aiLodCooldown = 0;
      return true;
    }
    this._aiLodCooldown -= dt;
    if (this._aiLodCooldown <= 0) {
      this._aiLodCooldown = 0.20; // 5 Hz patrol perception outside 26m radius
      return true;
    }
    return false;
  }

  /**
   * Checks whether a solid architectural obstacle blocks direct sight between enemy and target.
   */
  hasLineOfSight(fromPos, toPos, excludeCollider = null, excludeRigidBody = null) {
    const pw = this.physicsWorld;
    if (!pw?.initialized || pw.disposed) return true;

    const ox = fromPos.x;
    const oy = fromPos.y + 1.25;
    const oz = fromPos.z;
    const dx = toPos.x - ox;
    const dy = toPos.y + 1.1 - oy;
    const dz = toPos.z - oz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.45) return true;

    const inv = 1 / dist;
    const hit = pw.castRay(
      { x: ox, y: oy, z: oz },
      { x: dx * inv, y: dy * inv, z: dz * inv },
      Math.max(0.1, dist - 0.35),
      {
        filterGroups: COLLISION_GROUPS.CAMERA_RAY_FILTER,
        excludeCollider,
        excludeRigidBody
      }
    );
    return !hit;
  }

  /**
   * Evaluates target visibility incorporating range, forward FOV cone, close-aggro earshot,
   * alert memory, and Rapier line-of-sight.
   */
  evaluateTarget(enemyPos, enemyYaw, targetPos, excludeCollider = null, excludeRigidBody = null) {
    if (!targetPos) {
      return {
        detected: false,
        inRange: false,
        inFov: false,
        hasLineOfSight: false,
        dist: Infinity,
        dx: 0,
        dz: 0
      };
    }

    const dx = targetPos.x - enemyPos.x;
    const dz = targetPos.z - enemyPos.z;
    const dist = Math.hypot(dx, dz);
    const inRange = dist <= this.detectionRange;

    if (!inRange && this.alertMemoryRemaining <= 0) {
      return {
        detected: false,
        inRange: false,
        inFov: false,
        hasLineOfSight: false,
        dist,
        dx,
        dz
      };
    }

    let inFov = dist <= this.closeAggroRadius || this.alertMemoryRemaining > 0;
    if (!inFov && dist > 0.05) {
      const fwdX = Math.sin(enemyYaw);
      const fwdZ = Math.cos(enemyYaw);
      const dot = Math.max(-1, Math.min(1, (dx * fwdX + dz * fwdZ) / dist));
      const minCos = Math.cos(((this.fovDeg * 0.5) * Math.PI) / 180);
      inFov = dot >= minCos;
    }

    const los =
      inFov && this.requireLineOfSight
        ? this.hasLineOfSight(enemyPos, targetPos, excludeCollider, excludeRigidBody)
        : inFov;

    return {
      detected: (inRange || this.alertMemoryRemaining > 0) && inFov && los,
      inRange,
      inFov,
      hasLineOfSight: los,
      dist,
      dx,
      dz
    };
  }

  /**
   * Computes an obstacle-aware steering direction using 3 short Rapier whiskers (center, +-36 deg)
   * so moving enemies smoothly skirt stone pillars and ruin walls instead of walking straight into them.
   */
  computeObstacleAwareDirection(enemyPos, desiredDirX, desiredDirZ, excludeCollider = null, excludeRigidBody = null) {
    const pw = this.physicsWorld;
    const len = Math.hypot(desiredDirX, desiredDirZ);
    if (len < 1e-4) return { x: 0, z: 0 };
    const nx = desiredDirX / len;
    const nz = desiredDirZ / len;

    if (!pw?.initialized || pw.disposed) {
      return { x: nx, z: nz };
    }

    const probeDist = 1.35;
    const origin = { x: enemyPos.x, y: enemyPos.y + 0.85, z: enemyPos.z };
    const centerHit = pw.castRay(origin, { x: nx, y: 0, z: nz }, probeDist, {
      filterGroups: COLLISION_GROUPS.CAMERA_RAY_FILTER,
      excludeCollider,
      excludeRigidBody
    });

    if (!centerHit) {
      return { x: nx, z: nz };
    }

    const angles = [0.68, -0.68, 1.18, -1.18, 1.54, -1.54];
    for (const ang of angles) {
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const wx = nx * cosA - nz * sinA;
      const wz = nx * sinA + nz * cosA;
      const hit = pw.castRay(origin, { x: wx, y: 0, z: wz }, probeDist, {
        filterGroups: COLLISION_GROUPS.CAMERA_RAY_FILTER,
        excludeCollider,
        excludeRigidBody
      });
      if (!hit) {
        return { x: wx, z: wz };
      }
    }

    return { x: nx, z: nz };
  }
}

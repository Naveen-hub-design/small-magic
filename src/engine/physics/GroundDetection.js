import { COLLISION_GROUPS } from './CollisionLayers.js';

const DOWN_VEC = { x: 0, y: -1, z: 0 };

/**
 * Evaluates physics ground support, exact contact elevation, surface normal,
 * and walkable slope angle around a character capsule base.
 */
export class GroundDetection {
  /**
   * @param {import('./PhysicsWorld.js').PhysicsWorld} physicsWorld
   * @param {{ maxWalkableSlopeDeg?: number }} [options]
   */
  constructor(physicsWorld, options = {}) {
    this.physicsWorld = physicsWorld;
    this.maxWalkableSlopeDeg = options.maxWalkableSlopeDeg ?? 50;
  }

  /**
   * Probes beneath the character foot capsule center + perimeter cardinal samples.
   *
   * @param {{
   *   footPosition: { x: number, y: number, z: number },
   *   capsuleRadius?: number,
   *   probeUp?: number,
   *   probeDistance?: number,
   *   excludeCollider?: any,
   *   filterGroups?: number
   * }} params
   */
  detectGround({
    footPosition,
    capsuleRadius = 0.32,
    probeUp = 0.45,
    probeDistance = 0.85,
    excludeCollider = null,
    filterGroups = COLLISION_GROUPS.GROUND_RAY_FILTER
  }) {
    const sampleRadius = Math.max(0.08, capsuleRadius * 0.58);
    const offsets = [
      [0, 0],
      [sampleRadius, 0],
      [-sampleRadius, 0],
      [0, sampleRadius],
      [0, -sampleRadius]
    ];

    let bestHit = null;
    for (const [ox, oz] of offsets) {
      const origin = {
        x: footPosition.x + ox,
        y: footPosition.y + probeUp,
        z: footPosition.z + oz
      };
      const hit = this.physicsWorld.castRay(origin, DOWN_VEC, probeDistance, {
        filterGroups,
        solid: true,
        excludeCollider
      });
      if (!hit) continue;
      // Ignore near-vertical side walls when checking floor support
      if (hit.normal.y < 0.35) continue;
      if (!bestHit || hit.point.y > bestHit.point.y) {
        bestHit = hit;
      }
    }

    if (!bestHit) {
      return {
        grounded: false,
        groundY: footPosition.y,
        groundNormal: { x: 0, y: 1, z: 0 },
        slopeAngleDeg: 0,
        walkable: false,
        hitDistance: Infinity,
        surfaceTag: 'air'
      };
    }

    const ny = Math.max(-1, Math.min(1, bestHit.normal.y));
    const slopeAngleDeg = (Math.acos(ny) * 180) / Math.PI;
    const hitDistance = bestHit.distance - probeUp;
    const walkable = slopeAngleDeg <= this.maxWalkableSlopeDeg;
    const grounded = walkable && hitDistance <= 0.14;

    return {
      grounded,
      groundY: bestHit.point.y,
      groundNormal: bestHit.normal,
      slopeAngleDeg: Number(slopeAngleDeg.toFixed(1)),
      walkable,
      hitDistance: Number(hitDistance.toFixed(4)),
      surfaceTag: bestHit.meta?.surface || bestHit.meta?.tag || 'ground'
    };
  }
}

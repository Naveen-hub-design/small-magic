import { COLLISION_GROUPS } from '../engine/physics/CollisionLayers.js';
import { BRIDGE_POS, COTTAGE_POS, sampleTerrainHeight } from './BenchmarkSanctumScene.js';

/**
 * Populates the Rapier 3D PhysicsWorld with static collision volumes aligned 1:1
 * to Arcane Meadow Sanctum landmarks, stepped plinths, bridge parapets, cottage,
 * pillars, obelisks, arches, rocks, ruins, and oak/pine tree trunks.
 *
 * @param {import('../engine/physics/PhysicsBodyFactory.js').PhysicsBodyFactory} physicsFactory
 * @returns {{ staticColliderCount: number, colliders: any[] }}
 */
export function buildSanctumPhysicsColliders(physicsFactory) {
  const colliders = [];
  const track = (bundle) => {
    colliders.push(bundle);
    return bundle;
  };

  // 1. Sculpted terrain heightfield (matches BenchmarkSanctumScene 148m x 148m terrain mesh)
  track(
    physicsFactory.createHeightfieldCollider({
      sizeX: 148,
      sizeZ: 148,
      segmentsX: 120,
      segmentsZ: 120,
      sampleHeightFn: sampleTerrainHeight,
      collisionGroups: COLLISION_GROUPS.WORLD_GROUND,
      friction: 0.9,
      meta: { tag: 'terrain', surface: 'meadow' }
    })
  );

  // 2. Central Arcane Sanctum stepped octagonal stone terraces (base y = 0.35)
  const sanctumSteps = [
    { radius: 7.45 * 0.94, topY: 0.79, height: 0.56 },
    { radius: 5.9 * 0.94, topY: 1.17, height: 0.44 },
    { radius: 4.2 * 0.94, topY: 1.53, height: 0.40 }
  ];
  for (const st of sanctumSteps) {
    track(
      physicsFactory.createStaticCylinder({
        center: [0, st.topY - st.height * 0.5, 0],
        halfHeight: st.height * 0.5,
        radius: st.radius,
        collisionGroups: COLLISION_GROUPS.WORLD_GROUND,
        friction: 0.85,
        meta: { tag: 'sanctum_step', surface: 'stone' }
      })
    );
  }

  // Central Altar Pedestal (blocks center crystal core)
  track(
    physicsFactory.createStaticCylinder({
      center: [0, 2.35, 0],
      halfHeight: 0.95,
      radius: 1.38,
      collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
      meta: { tag: 'sanctum_altar', surface: 'stone' }
    })
  );

  // 6 Fluted Sanctum Pillars around dais (radius 5.05)
  for (let i = 0; i < 6; i += 1) {
    const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const px = Math.cos(ang) * 5.05;
    const pz = Math.sin(ang) * 5.05;
    track(
      physicsFactory.createStaticCylinder({
        center: [px, 3.6, pz],
        halfHeight: 2.8,
        radius: 0.56,
        collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
        meta: { tag: 'sanctum_pillar', surface: 'stone' }
      })
    );
  }

  // 2 Fire Braziers at West-Southwest approach
  for (const [bx, by, bz] of [
    [-6.5, 0.38, 3.0],
    [-4.9, 0.38, 5.4]
  ]) {
    track(
      physicsFactory.createStaticCylinder({
        center: [bx, by + 0.72, bz],
        halfHeight: 0.72,
        radius: 0.52,
        collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
        meta: { tag: 'brazier', surface: 'stone' }
      })
    );
  }

  // 3. Arched Stone Bridge deck & stone parapets spanning the outflow brook (BRIDGE_POS)
  const segCount = 6;
  const spanHalf = 4.4;
  const segLen = (spanHalf * 2) / segCount;
  for (let i = 0; i < segCount; i += 1) {
    const x0 = -spanHalf + i * segLen;
    const x1 = x0 + segLen;
    const xMid = (x0 + x1) * 0.5;
    const y0 = 0.25 + Math.sin((1.0 - Math.abs(x0) / spanHalf) * Math.PI * 0.5) * 1.12;
    const y1 = 0.25 + Math.sin((1.0 - Math.abs(x1) / spanHalf) * Math.PI * 0.5) * 1.12;
    const slopeAngle = Math.atan2(y1 - y0, segLen);
    const segHypot = Math.hypot(segLen, y1 - y0);

    track(
      physicsFactory.createStaticBox({
        center: [BRIDGE_POS.x + xMid, (y0 + y1) * 0.5 - 0.14, BRIDGE_POS.z],
        halfExtents: [segHypot * 0.52, 0.16, 1.72],
        rotationEuler: [0, 0, slopeAngle],
        collisionGroups: COLLISION_GROUPS.WORLD_GROUND,
        friction: 0.85,
        meta: { tag: 'bridge_deck', surface: 'stone' }
      })
    );

    // Side parapet guard walls so player/camera don't fall/clip through bridge stone sides
    for (const side of [-1, 1]) {
      track(
        physicsFactory.createStaticBox({
          center: [BRIDGE_POS.x + xMid, (y0 + y1) * 0.5 + 0.34, BRIDGE_POS.z + side * 1.66],
          halfExtents: [segHypot * 0.52, 0.36, 0.14],
          rotationEuler: [0, 0, slopeAngle],
          collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
          meta: { tag: 'bridge_parapet', surface: 'stone' }
        })
      );
    }
  }

  // 4. Wizard's Hamlet Cottage (foundation, wall body, conical roof proxy, entrance stoop)
  const cx = COTTAGE_POS.x;
  const cz = COTTAGE_POS.z;
  const cy = sampleTerrainHeight(cx, cz);
  const cottageYaw = Math.atan2(-cx, -cz);
  track(
    physicsFactory.createStaticCylinder({
      center: [cx, cy + 2.4, cz],
      halfHeight: 2.6,
      radius: 3.65,
      collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
      meta: { tag: 'cottage', surface: 'stone' }
    })
  );
  // Porch stoop step in front of cottage doorway
  const fwdX = Math.sin(cottageYaw);
  const fwdZ = Math.cos(cottageYaw);
  track(
    physicsFactory.createStaticBox({
      center: [cx + fwdX * 3.85, cy + 0.42, cz + fwdZ * 3.85],
      halfExtents: [1.3, 0.45, 0.9],
      rotationY: cottageYaw,
      collisionGroups: COLLISION_GROUPS.WORLD_GROUND,
      meta: { tag: 'cottage_steps', surface: 'stone' }
    })
  );

  // 5. Flanking Sanctum Obelisks
  for (const [ox, oz] of [
    [-6.8, -4.4],
    [7.4, -4.0]
  ]) {
    const oy = sampleTerrainHeight(ox, oz);
    track(
      physicsFactory.createStaticBox({
        center: [ox, oy + 2.1, oz],
        halfExtents: [0.78, 2.2, 0.78],
        collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
        meta: { tag: 'obelisk', surface: 'stone' }
      })
    );
  }

  // 6. Arcane Waystone Arches (2 flanking stone columns per arch so player can pass under!)
  const archConfigs = [
    { x: 25.0, z: 4.5, rotY: Math.PI * 0.5, scale: 1.08 },
    { x: -3.5, z: -16.5, rotY: 0.15, scale: 1.05 }
  ];
  for (const a of archConfigs) {
    const ay = sampleTerrainHeight(a.x, a.z);
    const cosY = Math.cos(a.rotY);
    const sinY = Math.sin(a.rotY);
    const pillarOffset = 1.68 * a.scale;
    for (const side of [-1, 1]) {
      track(
        physicsFactory.createStaticCylinder({
          center: [a.x + cosY * side * pillarOffset, ay + 2.1, a.z - sinY * side * pillarOffset],
          halfHeight: 2.1,
          radius: 0.52 * a.scale,
          collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
          meta: { tag: 'waystone_pillar', surface: 'stone' }
        })
      );
    }
    // Arch lintel overhead
    track(
      physicsFactory.createStaticBox({
        center: [a.x, ay + 4.35 * a.scale, a.z],
        halfExtents: [pillarOffset + 0.5, 0.45, 0.55],
        rotationY: a.rotY,
        collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
        meta: { tag: 'waystone_arch_top', surface: 'stone' }
      })
    );
  }

  // 7. Ruin Columns, Outer Streaming Column, and Lantern Posts
  const ruinCols = [
    [-8.5, -15.8, 1.1],
    [-6.2, -19.2, 0.95],
    [0.2, -19.8, 1.08],
    [3.1, -17.0, 0.9],
    [33.5, -1.5, 1.0]
  ];
  for (const [rx, rz, sc] of ruinCols) {
    const ry = sampleTerrainHeight(rx, rz);
    track(
      physicsFactory.createStaticCylinder({
        center: [rx, ry + 1.65 * sc, rz],
        halfHeight: 1.75 * sc,
        radius: 0.54 * sc,
        collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
        meta: { tag: 'ruin_column', surface: 'stone' }
      })
    );
  }

  for (const [lx, lz] of [
    [11.0, 2.1],
    [20.6, 6.2],
    [-9.2, 8.6],
    [-7.8, 4.4]
  ]) {
    const ly = sampleTerrainHeight(lx, lz);
    track(
      physicsFactory.createStaticCylinder({
        center: [lx, ly + 1.45, lz],
        halfHeight: 1.45,
        radius: 0.24,
        collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
        meta: { tag: 'lantern_post', surface: 'wood' }
      })
    );
  }

  // 8. Meadow & Valley Boulders + Cliffs
  const boulders = [
    [-11.5, 4.0, 1.4],
    [14.2, 11.8, 1.65],
    [-7.2, -16.5, 1.35],
    [28.5, 1.5, 2.05],
    [-26.5, 8.2, 1.9],
    [1.8, 22.5, 1.5],
    [-17.8, -19.5, 1.85],
    [23.5, -26.0, 2.2]
  ];
  for (const [bx, bz, r] of boulders) {
    const by = sampleTerrainHeight(bx, bz);
    track(
      physicsFactory.createStaticCylinder({
        center: [bx, by + r * 0.42, bz],
        halfHeight: r * 0.58,
        radius: r * 0.92,
        collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
        meta: { tag: 'boulder', surface: 'stone' }
      })
    );
  }

  const cliffConfigs = [
    { x: -16, z: -42, w: 15, h: 9.5, d: 10, rotY: 0.35 },
    { x: 6, z: -44, w: 18, h: 11.2, d: 11, rotY: -0.2 },
    { x: 26, z: -38, w: 14, h: 8.8, d: 9, rotY: -0.75 },
    { x: -40, z: -12, w: 13, h: 9.0, d: 12, rotY: 1.2 },
    { x: -38, z: 16, w: 14, h: 8.2, d: 10, rotY: 0.85 },
    { x: 38, z: 22, w: 15, h: 8.6, d: 11, rotY: -0.9 }
  ];
  for (const c of cliffConfigs) {
    const cyCliff = sampleTerrainHeight(c.x, c.z) - 0.8;
    track(
      physicsFactory.createStaticBox({
        center: [c.x, cyCliff + c.h * 0.35, c.z],
        halfExtents: [c.w * 0.46, c.h * 0.45, c.d * 0.46],
        rotationY: c.rotY,
        collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
        meta: { tag: 'valley_cliff', surface: 'stone' }
      })
    );
  }

  // 9. Oak & Pine Tree Trunks
  const treeCoords = [
    [-16.5, -18.5, 1.18],
    [29.8, 12.2, 1.24],
    [-27.0, -2.0, 1.1],
    [11.2, 23.5, 1.18],
    [29.2, -20.5, 1.25],
    [-19.5, 23.0, 1.12],
    [-11.5, -25.5, 1.15],
    [31.8, -6.5, 1.18],
    [4.5, -27.5, 1.22]
  ];
  for (const [tx, tz, sc] of treeCoords) {
    const ty = sampleTerrainHeight(tx, tz);
    track(
      physicsFactory.createStaticCylinder({
        center: [tx, ty + 2.0 * sc, tz],
        halfHeight: 2.0 * sc,
        radius: 0.42 * sc,
        collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
        meta: { tag: 'tree_trunk', surface: 'wood' }
      })
    );
  }

  return { staticColliderCount: colliders.length, colliders };
}

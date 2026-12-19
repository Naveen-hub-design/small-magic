import { COLLISION_GROUPS } from './CollisionLayers.js';

function yawToQuat(yaw = 0) {
  const half = yaw * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

/**
 * Reusable factory constructing Rapier fixed/static colliders, terrain heightfields,
 * dynamic rigid bodies, and kinematic character capsules bound cleanly to PhysicsWorld metadata.
 */
export class PhysicsBodyFactory {
  /**
   * @param {import('./PhysicsWorld.js').PhysicsWorld} physicsWorld
   */
  constructor(physicsWorld) {
    this.physicsWorld = physicsWorld;
  }

  _requireReady() {
    if (!this.physicsWorld?.initialized || !this.physicsWorld.world || !this.physicsWorld.RAPIER) {
      throw new Error('PhysicsBodyFactory requires an initialized PhysicsWorld.');
    }
    return {
      RAPIER: this.physicsWorld.RAPIER,
      world: this.physicsWorld.world
    };
  }

  /**
   * Builds a Rapier column-major heightfield matching exact Three.js PlaneGeometry terrain coordinates.
   * Verified convention for @dimforge/rapier3d-compat:
   * `col` in [0..segmentsX] maps along +X and `row` in [0..segmentsZ] maps along +Z.
   */
  createHeightfieldCollider({
    sizeX,
    sizeZ,
    segmentsX,
    segmentsZ,
    sampleHeightFn,
    offsetPos = [0, 0, 0],
    collisionGroups = COLLISION_GROUPS.WORLD_GROUND,
    friction = 0.85,
    restitution = 0.02,
    meta = { tag: 'terrain', surface: 'meadow' }
  }) {
    const { RAPIER, world } = this._requireReady();
    const nrows = segmentsZ;
    const ncols = segmentsX;
    const heights = new Float32Array((nrows + 1) * (ncols + 1));

    for (let col = 0; col <= ncols; col += 1) {
      const x = (col / ncols - 0.5) * sizeX + offsetPos[0];
      for (let row = 0; row <= nrows; row += 1) {
        const z = (row / nrows - 0.5) * sizeZ + offsetPos[2];
        heights[col * (nrows + 1) + row] = sampleHeightFn(x, z);
      }
    }

    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(offsetPos[0], offsetPos[1], offsetPos[2]);
    const body = this.physicsWorld.registerRigidBody(world.createRigidBody(bodyDesc));

    const colDesc = RAPIER.ColliderDesc.heightfield(nrows, ncols, heights, { x: sizeX, y: 1.0, z: sizeZ })
      .setCollisionGroups(collisionGroups)
      .setFriction(friction)
      .setRestitution(restitution);

    const collider = this.physicsWorld.registerCollider(world.createCollider(colDesc, body), meta);
    return { body, collider };
  }

  createStaticBox({
    center,
    halfExtents,
    rotationY = 0,
    rotationEuler = null,
    collisionGroups = COLLISION_GROUPS.WORLD_SOLID,
    friction = 0.78,
    restitution = 0.05,
    sensor = false,
    meta = { tag: 'static_box' }
  }) {
    const { RAPIER, world } = this._requireReady();
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(center[0], center[1], center[2]);
    if (rotationEuler) {
      const cx = Math.cos(rotationEuler[0] * 0.5);
      const sx = Math.sin(rotationEuler[0] * 0.5);
      const cy = Math.cos(rotationEuler[1] * 0.5);
      const sy = Math.sin(rotationEuler[1] * 0.5);
      const cz = Math.cos(rotationEuler[2] * 0.5);
      const sz = Math.sin(rotationEuler[2] * 0.5);
      bodyDesc.setRotation({
        x: sx * cy * cz + cx * sy * sz,
        y: cx * sy * cz - sx * cy * sz,
        z: cx * cy * sz + sx * sy * cz,
        w: cx * cy * cz - sx * sy * sz
      });
    } else if (rotationY) {
      bodyDesc.setRotation(yawToQuat(rotationY));
    }

    const body = this.physicsWorld.registerRigidBody(world.createRigidBody(bodyDesc));
    const colDesc = RAPIER.ColliderDesc.cuboid(halfExtents[0], halfExtents[1], halfExtents[2])
      .setCollisionGroups(collisionGroups)
      .setFriction(friction)
      .setRestitution(restitution)
      .setSensor(sensor);

    const collider = this.physicsWorld.registerCollider(world.createCollider(colDesc, body), meta);
    return { body, collider };
  }

  createStaticCylinder({
    center,
    halfHeight,
    radius,
    collisionGroups = COLLISION_GROUPS.WORLD_SOLID,
    friction = 0.78,
    restitution = 0.05,
    sensor = false,
    meta = { tag: 'static_cylinder' }
  }) {
    const { RAPIER, world } = this._requireReady();
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(center[0], center[1], center[2]);
    const body = this.physicsWorld.registerRigidBody(world.createRigidBody(bodyDesc));
    const colDesc = RAPIER.ColliderDesc.cylinder(halfHeight, radius)
      .setCollisionGroups(collisionGroups)
      .setFriction(friction)
      .setRestitution(restitution)
      .setSensor(sensor);

    const collider = this.physicsWorld.registerCollider(world.createCollider(colDesc, body), meta);
    return { body, collider };
  }

  createStaticCapsule({
    center,
    halfHeight,
    radius,
    collisionGroups = COLLISION_GROUPS.WORLD_SOLID,
    friction = 0.75,
    meta = { tag: 'static_capsule' }
  }) {
    const { RAPIER, world } = this._requireReady();
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(center[0], center[1], center[2]);
    const body = this.physicsWorld.registerRigidBody(world.createRigidBody(bodyDesc));
    const colDesc = RAPIER.ColliderDesc.capsule(halfHeight, radius)
      .setCollisionGroups(collisionGroups)
      .setFriction(friction);

    const collider = this.physicsWorld.registerCollider(world.createCollider(colDesc, body), meta);
    return { body, collider };
  }

  createDynamicBox({
    center,
    halfExtents,
    mass = 15,
    collisionGroups = COLLISION_GROUPS.DESTRUCTIBLE_PROP,
    friction = 0.65,
    restitution = 0.15,
    linearDamping = 0.25,
    angularDamping = 0.45,
    syncTarget = null,
    meta = { tag: 'dynamic_box' }
  }) {
    const { RAPIER, world } = this._requireReady();
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(center[0], center[1], center[2])
      .setLinearDamping(linearDamping)
      .setAngularDamping(angularDamping);
    const body = this.physicsWorld.registerRigidBody(world.createRigidBody(bodyDesc));
    const colDesc = RAPIER.ColliderDesc.cuboid(halfExtents[0], halfExtents[1], halfExtents[2])
      .setCollisionGroups(collisionGroups)
      .setFriction(friction)
      .setRestitution(restitution)
      .setMass(mass);

    const collider = this.physicsWorld.registerCollider(world.createCollider(colDesc, body), meta);
    if (syncTarget) {
      this.physicsWorld.trackSyncedObject(body, syncTarget);
    }
    return { body, collider };
  }

  createDynamicSphere({
    center,
    radius = 0.35,
    mass = 8,
    collisionGroups = COLLISION_GROUPS.DEBRIS_BODY,
    friction = 0.6,
    restitution = 0.35,
    syncTarget = null,
    meta = { tag: 'dynamic_sphere' }
  }) {
    const { RAPIER, world } = this._requireReady();
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(center[0], center[1], center[2])
      .setLinearDamping(0.2)
      .setAngularDamping(0.4);
    const body = this.physicsWorld.registerRigidBody(world.createRigidBody(bodyDesc));
    const colDesc = RAPIER.ColliderDesc.ball(radius)
      .setCollisionGroups(collisionGroups)
      .setFriction(friction)
      .setRestitution(restitution)
      .setMass(mass);

    const collider = this.physicsWorld.registerCollider(world.createCollider(colDesc, body), meta);
    if (syncTarget) {
      this.physicsWorld.trackSyncedObject(body, syncTarget);
    }
    return { body, collider };
  }

  createKinematicCharacterCapsule({
    footPosition,
    halfHeight = 0.54,
    radius = 0.32,
    collisionGroups = COLLISION_GROUPS.PLAYER_BODY,
    meta = { tag: 'character' }
  }) {
    const { RAPIER, world } = this._requireReady();
    const footOffset = halfHeight + radius;
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      footPosition[0],
      footPosition[1] + footOffset,
      footPosition[2]
    );
    const body = this.physicsWorld.registerRigidBody(world.createRigidBody(bodyDesc));
    const colDesc = RAPIER.ColliderDesc.capsule(halfHeight, radius)
      .setCollisionGroups(collisionGroups)
      .setFriction(0.0)
      .setRestitution(0.0);

    const collider = this.physicsWorld.registerCollider(world.createCollider(colDesc, body), meta);
    return { body, collider, footOffset, halfHeight, radius };
  }
}

import * as THREE from 'three';
import { COLLISION_GROUPS } from './CollisionLayers.js';
import { GroundDetection } from './GroundDetection.js';

/**
 * Kinematic Rapier 3D capsule controller handling collision-resolved translation,
 * step climbing, slope sliding, ground snap, gravity integration, and fixed-step interpolation.
 * Shared identically by Kaelen (hero) and Enemy controllers.
 */
export class CharacterPhysicsController {
  /**
   * @param {{
   *   physicsWorld: import('./PhysicsWorld.js').PhysicsWorld,
   *   physicsFactory: import('./PhysicsBodyFactory.js').PhysicsBodyFactory,
   *   footPosition?: [number, number, number],
   *   height?: number,
   *   radius?: number,
   *   maxSlopeDeg?: number,
   *   stepHeight?: number,
   *   snapDistance?: number,
   *   collisionGroups?: number,
   *   moveFilterGroups?: number,
   *   groundFilterGroups?: number,
   *   meta?: Record<string, any>
   * }} options
   */
  constructor(options) {
    this.physicsWorld = options.physicsWorld;
    this.physicsFactory = options.physicsFactory;
    this.radius = options.radius ?? 0.32;
    this.height = options.height ?? 1.72;
    this.halfHeight = Math.max(0.16, (this.height - this.radius * 2) * 0.5);
    this.maxSlopeDeg = options.maxSlopeDeg ?? 50;
    this.moveFilterGroups = options.moveFilterGroups ?? COLLISION_GROUPS.CHARACTER_MOVE_FILTER;
    this.groundFilterGroups = options.groundFilterGroups ?? COLLISION_GROUPS.GROUND_RAY_FILTER;

    const startFoot = options.footPosition ?? [0, 0, 0];
    const capsuleBundle = this.physicsFactory.createKinematicCharacterCapsule({
      footPosition: startFoot,
      halfHeight: this.halfHeight,
      radius: this.radius,
      collisionGroups: options.collisionGroups ?? COLLISION_GROUPS.PLAYER_BODY,
      meta: options.meta ?? { tag: 'character' }
    });

    this.body = capsuleBundle.body;
    this.collider = capsuleBundle.collider;
    this.footOffset = capsuleBundle.footOffset;

    this.rapierController = this.physicsWorld.world.createCharacterController(0.025);
    this.physicsWorld.registerCharacterController(this.rapierController);
    this.rapierController.setUp({ x: 0, y: 1, z: 0 });
    this.rapierController.setSlideEnabled(true);
    this.rapierController.enableAutostep(options.stepHeight ?? 0.45, this.radius * 0.72, true);
    this.rapierController.enableSnapToGround(options.snapDistance ?? 0.34);
    this.rapierController.setMaxSlopeClimbAngle((this.maxSlopeDeg * Math.PI) / 180);
    this.rapierController.setMinSlopeSlideAngle(((this.maxSlopeDeg + 4) * Math.PI) / 180);
    this.rapierController.setApplyImpulsesToDynamicBodies(true);
    this.rapierController.setCharacterMass(options.mass ?? 65);

    this.groundDetector = new GroundDetection(this.physicsWorld, {
      maxWalkableSlopeDeg: this.maxSlopeDeg
    });

    this.prevFootPos = new THREE.Vector3(startFoot[0], startFoot[1], startFoot[2]);
    this.currFootPos = new THREE.Vector3(startFoot[0], startFoot[1], startFoot[2]);
    this.grounded = true;
    this.enabled = true;
    this.lastGroundInfo = {
      grounded: true,
      groundY: startFoot[1],
      groundNormal: { x: 0, y: 1, z: 0 },
      slopeAngleDeg: 0,
      walkable: true,
      surfaceTag: 'terrain'
    };
    this.lastCollisions = 0;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.physicsWorld.disposed) return;
    if (typeof this.collider?.setEnabled === 'function') {
      this.collider.setEnabled(this.enabled);
    }
    if (typeof this.body?.setEnabled === 'function') {
      this.body.setEnabled(this.enabled);
    }
  }

  /**
   * Moves character intentionally upon spawn, scene reset, or respawn cleanly without ghost drift.
   */
  setFootPosition(x, y, z) {
    this.prevFootPos.set(x, y, z);
    this.currFootPos.set(x, y, z);
    if (!this.physicsWorld.disposed && this.body) {
      this.body.setTranslation({ x, y: y + this.footOffset, z }, true);
      this.body.setNextKinematicTranslation({ x, y: y + this.footOffset, z });
    }
  }

  /**
   * Resolves swept capsule translation against static geometry, destructibles, slopes, and bodies.
   * Should be called inside the engine's fixed physics step (or deterministic test step).
   *
   * @param {number} desiredDx
   * @param {number} desiredDy
   * @param {number} desiredDz
   */
  move(desiredDx, desiredDy, desiredDz) {
    this.prevFootPos.copy(this.currFootPos);
    if (!this.enabled || this.physicsWorld.disposed || !this.collider || !this.body) {
      return {
        movedX: 0,
        movedY: 0,
        movedZ: 0,
        grounded: this.grounded,
        numCollisions: 0,
        groundInfo: this.lastGroundInfo
      };
    }

    // Snap-to-ground should only run when not thrusting upward (jumping)
    if (desiredDy > 0.01) {
      this.rapierController.disableSnapToGround();
    } else if (!this.rapierController.snapToGroundEnabled()) {
      this.rapierController.enableSnapToGround(0.34);
    }

    this.rapierController.computeColliderMovement(
      this.collider,
      { x: desiredDx, y: desiredDy, z: desiredDz },
      undefined,
      this.moveFilterGroups
    );

    const moved = this.rapierController.computedMovement();
    const curBodyPos = this.body.translation();
    const nextBodyX = curBodyPos.x + moved.x;
    const nextBodyY = curBodyPos.y + moved.y;
    const nextBodyZ = curBodyPos.z + moved.z;

    this.body.setNextKinematicTranslation({ x: nextBodyX, y: nextBodyY, z: nextBodyZ });
    this.currFootPos.set(nextBodyX, nextBodyY - this.footOffset, nextBodyZ);

    const controllerGrounded = this.rapierController.computedGrounded();
    this.lastCollisions = this.rapierController.numComputedCollisions();

    const probeInfo = this.groundDetector.detectGround({
      footPosition: this.currFootPos,
      capsuleRadius: this.radius,
      excludeCollider: this.collider,
      filterGroups: this.groundFilterGroups
    });

    this.grounded = (controllerGrounded || probeInfo.grounded) && probeInfo.walkable && desiredDy <= 0.02;
    this.lastGroundInfo = {
      ...probeInfo,
      grounded: this.grounded
    };

    return {
      movedX: moved.x,
      movedY: moved.y,
      movedZ: moved.z,
      grounded: this.grounded,
      numCollisions: this.lastCollisions,
      groundInfo: this.lastGroundInfo
    };
  }

  getInterpolatedFootPosition(alpha = this.physicsWorld.interpolationAlpha, outVec = new THREE.Vector3()) {
    const t = Math.max(0, Math.min(1, alpha));
    outVec.lerpVectors(this.prevFootPos, this.currFootPos, t);
    return outVec;
  }

  dispose() {
    if (this.rapierController) {
      this.physicsWorld?.unregisterCharacterController(this.rapierController);
      this.rapierController = null;
    }
    if (this.collider) {
      this.physicsWorld?.removeCollider(this.collider, false);
      this.collider = null;
    }
    if (this.body) {
      this.physicsWorld?.removeRigidBody(this.body);
      this.body = null;
    }
  }
}

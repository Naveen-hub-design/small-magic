import RAPIER from '@dimforge/rapier3d-compat';

let rapierInitPromise = null;

/**
 * Ensures the Rapier 3D WASM module initializes cleanly once per process/page.
 */
export async function ensureRapierInitialized() {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init();
  }
  await rapierInitPromise;
  return RAPIER;
}

/**
 * Authoritative Rapier 3D physics simulation manager running at a fixed timestep
 * inside the engine's main RAF loop with body/collider metadata tracking and clean disposal.
 */
export class PhysicsWorld {
  /**
   * @param {{
   *   gravity?: [number, number, number],
   *   fixedTimeStep?: number,
   *   maxSubSteps?: number
   * }} [options]
   */
  constructor(options = {}) {
    const g = options.gravity ?? [0, -18.5, 0];
    this.gravity = { x: g[0], y: g[1], z: g[2] };
    this.fixedTimeStep = options.fixedTimeStep ?? 1 / 60;
    this.maxSubSteps = options.maxSubSteps ?? 4;

    this.RAPIER = null;
    this.world = null;
    this.initialized = false;
    this.disposed = false;

    this._accumulator = 0;
    this.interpolationAlpha = 0;

    /** @type {Map<number, Record<string, any>>} */
    this._colliderMeta = new Map();
    /** @type {Set<import('@dimforge/rapier3d-compat').RigidBody>} */
    this._rigidBodies = new Set();
    /** @type {Set<import('@dimforge/rapier3d-compat').Collider>} */
    this._colliders = new Set();
    /** @type {Set<import('@dimforge/rapier3d-compat').KinematicCharacterController>} */
    this._characterControllers = new Set();

    /** @type {Array<{ body: any, target: any, prevPos: {x:number,y:number,z:number}, currPos: {x:number,y:number,z:number}, prevRot: {x:number,y:number,z:number,w:number}, currRot: {x:number,y:number,z:number,w:number} }>} */
    this._syncedDynamicBodies = [];

    this._stats = {
      lastStepTimeMs: 0,
      avgStepTimeMs: 0,
      substepsLastFrame: 0,
      totalFixedSteps: 0
    };
  }

  async init() {
    if (this.initialized) return this;
    this.RAPIER = await ensureRapierInitialized();
    this.world = new this.RAPIER.World(this.gravity);
    this.world.timestep = this.fixedTimeStep;
    this.initialized = true;
    this.disposed = false;
    return this;
  }

  /**
   * Registers metadata tied to a Rapier collider handle for raycast/hit detection lookups.
   *
   * @param {import('@dimforge/rapier3d-compat').Collider} collider
   * @param {Record<string, any>} meta
   */
  registerCollider(collider, meta = {}) {
    if (!collider) return collider;
    this._colliders.add(collider);
    this._colliderMeta.set(collider.handle, { ...meta, handle: collider.handle });
    return collider;
  }

  registerRigidBody(body) {
    if (body) this._rigidBodies.add(body);
    return body;
  }

  registerCharacterController(controller) {
    if (controller) this._characterControllers.add(controller);
    return controller;
  }

  unregisterCharacterController(controller) {
    if (!controller) return;
    this._characterControllers.delete(controller);
    if (!this.disposed && this.world) {
      this.world.removeCharacterController(controller);
    }
  }

  getColliderMeta(colliderOrHandle) {
    if (colliderOrHandle == null) return null;
    const handle = typeof colliderOrHandle === 'number' ? colliderOrHandle : colliderOrHandle.handle;
    return this._colliderMeta.get(handle) || null;
  }

  removeCollider(collider, wakeParent = true) {
    if (!collider || !this._colliders.has(collider)) return;
    this._colliderMeta.delete(collider.handle);
    this._colliders.delete(collider);
    if (!this.disposed && this.world) {
      const live = typeof this.world.colliders?.get === 'function' ? this.world.colliders.get(collider.handle) : collider;
      if (live) {
        this.world.removeCollider(live, wakeParent);
      }
    }
  }

  removeRigidBody(body) {
    if (!body || !this._rigidBodies.has(body)) return;
    this._rigidBodies.delete(body);
    this._syncedDynamicBodies = this._syncedDynamicBodies.filter((entry) => entry.body !== body);
    if (!this.disposed && this.world) {
      const live = typeof this.world.bodies?.get === 'function' ? this.world.bodies.get(body.handle) : body;
      if (live) {
        this.world.removeRigidBody(live);
      }
    }
  }

  /**
   * Binds a dynamic or kinematic Rapier body to a Three.js Object3D with fixed-step interpolation.
   *
   * @param {import('@dimforge/rapier3d-compat').RigidBody} body
   * @param {import('three').Object3D} targetObj
   */
  trackSyncedObject(body, targetObj) {
    const t = body.translation();
    const r = body.rotation();
    this._syncedDynamicBodies.push({
      body,
      target: targetObj,
      prevPos: { x: t.x, y: t.y, z: t.z },
      currPos: { x: t.x, y: t.y, z: t.z },
      prevRot: { x: r.x, y: r.y, z: r.z, w: r.w },
      currRot: { x: r.x, y: r.y, z: r.z, w: r.w }
    });
  }

  /**
   * Advances simulation using fixed timestep substeps inside the engine's unified update loop.
   * Never creates a competing timer/interval loop.
   *
   * @param {number} dtSeconds
   * @param {(fixedDt: number, stepIndex: number) => void} [onFixedStep]
   */
  step(dtSeconds, onFixedStep = null) {
    if (!this.initialized || this.disposed || !this.world) return;
    const t0 = performance.now();

    const clampedDt = Math.min(0.1, Math.max(0, dtSeconds));
    this._accumulator += clampedDt;

    let substeps = 0;
    while (this._accumulator >= this.fixedTimeStep && substeps < this.maxSubSteps) {
      for (const entry of this._syncedDynamicBodies) {
        entry.prevPos.x = entry.currPos.x;
        entry.prevPos.y = entry.currPos.y;
        entry.prevPos.z = entry.currPos.z;
        entry.prevRot.x = entry.currRot.x;
        entry.prevRot.y = entry.currRot.y;
        entry.prevRot.z = entry.currRot.z;
        entry.prevRot.w = entry.currRot.w;
      }

      if (onFixedStep) {
        onFixedStep(this.fixedTimeStep, substeps);
      }
      this.world.step();

      for (const entry of this._syncedDynamicBodies) {
        const t = entry.body.translation();
        const r = entry.body.rotation();
        entry.currPos.x = t.x;
        entry.currPos.y = t.y;
        entry.currPos.z = t.z;
        entry.currRot.x = r.x;
        entry.currRot.y = r.y;
        entry.currRot.z = r.z;
        entry.currRot.w = r.w;
      }

      this._accumulator -= this.fixedTimeStep;
      substeps += 1;
      this._stats.totalFixedSteps += 1;
    }

    if (substeps === this.maxSubSteps && this._accumulator > this.fixedTimeStep) {
      // Prevent accumulator runaway after tab stall
      this._accumulator = this.fixedTimeStep * 0.5;
    }

    this.interpolationAlpha = Math.max(0, Math.min(1, this._accumulator / this.fixedTimeStep));

    // Apply smooth transform interpolation on tracked dynamic visual objects
    for (const entry of this._syncedDynamicBodies) {
      if (!entry.target) continue;
      const a = this.interpolationAlpha;
      entry.target.position.set(
        entry.prevPos.x + (entry.currPos.x - entry.prevPos.x) * a,
        entry.prevPos.y + (entry.currPos.y - entry.prevPos.y) * a,
        entry.prevPos.z + (entry.currPos.z - entry.prevPos.z) * a
      );
      entry.target.quaternion.set(
        entry.prevRot.x + (entry.currRot.x - entry.prevRot.x) * a,
        entry.prevRot.y + (entry.currRot.y - entry.prevRot.y) * a,
        entry.prevRot.z + (entry.currRot.z - entry.prevRot.z) * a,
        entry.prevRot.w + (entry.currRot.w - entry.prevRot.w) * a
      ).normalize();
    }

    const elapsedMs = performance.now() - t0;
    this._stats.lastStepTimeMs = Number(elapsedMs.toFixed(3));
    this._stats.avgStepTimeMs = Number((this._stats.avgStepTimeMs * 0.9 + elapsedMs * 0.1).toFixed(3));
    this._stats.substepsLastFrame = substeps;
  }

  /**
   * Raycasts against active physics colliders and returns hit point, normal, distance, and metadata.
   *
   * @param {{ x: number, y: number, z: number }} origin
   * @param {{ x: number, y: number, z: number }} direction
   * @param {number} maxDistance
   * @param {{
   *   filterGroups?: number,
   *   solid?: boolean,
   *   excludeCollider?: any,
   *   excludeRigidBody?: any,
   *   predicate?: (collider: any, meta: any) => boolean
   * }} [options]
   */
  castRay(origin, direction, maxDistance, options = {}) {
    if (!this.initialized || this.disposed || !this.world) return null;
    const len = Math.hypot(direction.x, direction.y, direction.z) || 1;
    const dir = { x: direction.x / len, y: direction.y / len, z: direction.z / len };
    const ray = new this.RAPIER.Ray(origin, dir);
    const pred = options.predicate
      ? (col) => options.predicate(col, this.getColliderMeta(col))
      : undefined;

    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      options.solid !== false,
      undefined,
      options.filterGroups,
      options.excludeCollider,
      options.excludeRigidBody,
      pred
    );

    if (!hit) return null;
    const d = hit.timeOfImpact;
    return {
      collider: hit.collider,
      handle: hit.collider.handle,
      distance: d,
      point: {
        x: origin.x + dir.x * d,
        y: origin.y + dir.y * d,
        z: origin.z + dir.z * d
      },
      normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
      meta: this.getColliderMeta(hit.collider)
    };
  }

  /**
   * Sweeps a Rapier shape through the world (for melee swings & volumetric probes).
   */
  castShape(shape, originPos, originRot, directionVel, maxDistance, options = {}) {
    if (!this.initialized || this.disposed || !this.world) return null;
    const pred = options.predicate
      ? (col) => options.predicate(col, this.getColliderMeta(col))
      : undefined;

    const hit = this.world.castShape(
      originPos,
      originRot ?? { x: 0, y: 0, z: 0, w: 1 },
      directionVel,
      shape,
      options.targetDistance ?? 0.0,
      maxDistance,
      options.stopAtPenetration !== false,
      undefined,
      options.filterGroups,
      options.excludeCollider,
      options.excludeRigidBody,
      pred
    );
    if (!hit) return null;
    const toi = hit.time_of_impact ?? hit.timeOfImpact ?? 0;
    return {
      collider: hit.collider,
      handle: hit.collider.handle,
      distance: toi,
      witness: hit.witness2 ? { ...hit.witness2 } : null,
      normal: hit.normal2 ? { ...hit.normal2 } : null,
      meta: this.getColliderMeta(hit.collider)
    };
  }

  /**
   * Finds all overlapping colliders inside a Rapier volume shape.
   */
  overlapShape(shape, pos, rot, options = {}) {
    if (!this.initialized || this.disposed || !this.world) return [];
    const results = [];
    const seen = new Set();
    const pred = options.predicate
      ? (col) => options.predicate(col, this.getColliderMeta(col))
      : undefined;

    this.world.intersectionsWithShape(
      pos,
      rot ?? { x: 0, y: 0, z: 0, w: 1 },
      shape,
      (collider) => {
        if (!seen.has(collider.handle)) {
          seen.add(collider.handle);
          results.push({
            collider,
            handle: collider.handle,
            meta: this.getColliderMeta(collider)
          });
        }
        return true;
      },
      undefined,
      options.filterGroups,
      options.excludeCollider,
      options.excludeRigidBody,
      pred
    );
    return results;
  }

  getStats() {
    return {
      initialized: this.initialized,
      rapierIntegrated: this.initialized && !this.disposed,
      fixedTimeStep: this.fixedTimeStep,
      lastStepTimeMs: this._stats.lastStepTimeMs,
      avgStepTimeMs: this._stats.avgStepTimeMs,
      substepsLastFrame: this._stats.substepsLastFrame,
      totalFixedSteps: this._stats.totalFixedSteps,
      interpolationAlpha: Number(this.interpolationAlpha.toFixed(3)),
      bodyCount: this._rigidBodies.size,
      colliderCount: this._colliders.size
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const cc of this._characterControllers) {
      if (this.world) {
        this.world.removeCharacterController(cc);
      }
    }
    this._characterControllers.clear();
    this._colliderMeta.clear();
    this._colliders.clear();
    this._rigidBodies.clear();
    this._syncedDynamicBodies = [];
    if (this.world) {
      this.world.free();
      this.world = null;
    }
    this.initialized = false;
  }
}

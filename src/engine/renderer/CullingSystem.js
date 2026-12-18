import * as THREE from 'three';

/**
 * Explicit camera frustum culling, distance visibility cutoff,
 * and hysteresis-stabilized LOD management to prevent popping.
 */
export class CullingSystem {
  constructor() {
    this.frustum = new THREE.Frustum();
    this.projScreenMatrix = new THREE.Matrix4();
    this.trackedGroups = []; // { object: THREE.Object3D, sphere: THREE.Sphere, maxDistance: number, baseVisible: boolean }
    this.lodEntries = []; // { lod: THREE.LOD, baseDistances: number[], hysteresisMargin: number, lastLevel: number }
    this.lodScale = 1.0;

    this._lastStats = {
      trackedNodes: 0,
      visibleNodes: 0,
      culledNodes: 0,
      lodCount: 0,
      lodDistribution: { 0: 0, 1: 0, 2: 0 }
    };
  }

  /**
   * Registers an Object3D or InstancedMesh chunk with a world-space bounding sphere for frustum + distance culling.
   *
   * @param {THREE.Object3D} object
   * @param {{ center: THREE.Vector3 | [number, number, number], radius: number, maxDistance?: number }} bounds
   */
  registerCullable(object, bounds) {
    const center = Array.isArray(bounds.center)
      ? new THREE.Vector3(...bounds.center)
      : bounds.center.clone();
    const sphere = new THREE.Sphere(center, Math.max(0.5, bounds.radius));
    this.trackedGroups.push({
      object,
      sphere,
      maxDistance: bounds.maxDistance ?? Infinity
    });
  }

  /**
   * Registers a THREE.LOD for profile-scaled distance updates with hysteresis against boundary flicker.
   *
   * @param {THREE.LOD} lod
   * @param {number} [hysteresisMargin=2.0]
   */
  registerLOD(lod, hysteresisMargin = 2.0) {
    if (!lod || !Array.isArray(lod.levels)) return;
    const baseDistances = lod.levels.map((lvl) => lvl.distance);
    this.lodEntries.push({
      lod,
      baseDistances,
      hysteresisMargin,
      lastLevel: 0
    });
  }

  setLODDistanceScale(scale) {
    this.lodScale = Math.max(0.35, Math.min(2.0, scale || 1.0));
    for (const entry of this.lodEntries) {
      entry.lod.levels.forEach((lvl, i) => {
        lvl.distance = entry.baseDistances[i] * this.lodScale;
      });
    }
  }

  /**
   * Evaluates frustum visibility and LOD levels against the active camera.
   * @param {THREE.Camera} camera
   */
  update(camera) {
    if (!camera) return this._lastStats;

    camera.updateMatrixWorld();
    this.projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);

    let visibleNodes = 0;
    let culledNodes = 0;
    const camPos = camera.position;

    for (const item of this.trackedGroups) {
      const dist = item.sphere.center.distanceTo(camPos);
      const inRange = dist <= item.maxDistance + item.sphere.radius;
      const inFrustum = inRange && this.frustum.intersectsSphere(item.sphere);
      item.object.visible = inFrustum;
      if (inFrustum) visibleNodes += 1;
      else culledNodes += 1;
    }

    const lodDist = { 0: 0, 1: 0, 2: 0 };
    const worldPos = new THREE.Vector3();

    for (const entry of this.lodEntries) {
      const lod = entry.lod;
      if (!lod.visible) continue;
      lod.getWorldPosition(worldPos);
      const dist = worldPos.distanceTo(camPos);
      const levels = lod.levels;

      let chosen = 0;
      for (let i = 1; i < levels.length; i += 1) {
        const threshold = levels[i].distance;
        // Hysteresis: stepping down (farther) uses threshold, stepping up (closer) requires threshold - margin
        const effectiveThreshold =
          entry.lastLevel >= i ? Math.max(0, threshold - entry.hysteresisMargin) : threshold;
        if (dist >= effectiveThreshold) {
          chosen = i;
        }
      }

      entry.lastLevel = chosen;
      for (let i = 0; i < levels.length; i += 1) {
        levels[i].object.visible = i === chosen;
      }

      const bucket = Math.min(2, chosen);
      lodDist[bucket] = (lodDist[bucket] || 0) + 1;
    }

    this._lastStats = {
      trackedNodes: this.trackedGroups.length,
      visibleNodes,
      culledNodes,
      lodCount: this.lodEntries.length,
      lodDistribution: lodDist
    };
    return this._lastStats;
  }

  getStats() {
    return {
      ...this._lastStats,
      lodDistribution: { ...this._lastStats.lodDistribution }
    };
  }

  clear() {
    this.trackedGroups.length = 0;
    this.lodEntries.length = 0;
  }
}

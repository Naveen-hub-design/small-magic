import * as THREE from 'three';

/**
 * Controls selective real-time shadow casting, profile-driven shadow map
 * sizing, and shadow frustum texel snapping to eliminate shadow shimmer.
 */
export class ShadowManager {
  /**
   * @param {THREE.DirectionalLight} sunLight
   * @param {import('./RendererAbstraction.js').RendererAbstraction} rendererAdapter
   */
  constructor(sunLight, rendererAdapter) {
    this.sunLight = sunLight;
    this.rendererAdapter = rendererAdapter;
    this.frustumHalfExtent = 36;
    this.mapSize = 2048;
    this.enabled = true;
    this._sunOffset = new THREE.Vector3().copy(sunLight.position).normalize().multiplyScalar(55);
  }

  /**
   * Applies shadow profile budgets (resolution, biases, frustum extent, caster limit).
   * @param {THREE.Scene} scene
   * @param {ReturnType<import('../config/GraphicsProfiles.js').getGraphicsProfile>} profile
   */
  applyProfile(scene, profile) {
    const cfg = profile.shadows;
    this.enabled = cfg.enabled;
    this.frustumHalfExtent = cfg.frustumHalfExtent;
    this.mapSize = cfg.mapSize;

    this.rendererAdapter.setShadowConfig({
      enabled: cfg.enabled,
      type: THREE.PCFSoftShadowMap
    });

    this.sunLight.castShadow = cfg.enabled;
    this.sunLight.shadow.bias = cfg.bias;
    this.sunLight.shadow.normalBias = cfg.normalBias;

    const cam = this.sunLight.shadow.camera;
    cam.left = -cfg.frustumHalfExtent;
    cam.right = cfg.frustumHalfExtent;
    cam.top = cfg.frustumHalfExtent;
    cam.bottom = -cfg.frustumHalfExtent;
    cam.updateProjectionMatrix();

    if (this.sunLight.shadow.mapSize.width !== cfg.mapSize) {
      this.sunLight.shadow.mapSize.set(cfg.mapSize, cfg.mapSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    // Selective shadow casting: honor userData.shadowPriority and cap caster count
    const candidates = [];
    scene.traverse((obj) => {
      if (!obj.isMesh) return;
      if (obj.userData.neverCastShadow) {
        obj.castShadow = false;
        return;
      }
      if (obj.userData.eligibleShadowCaster) {
        candidates.push(obj);
      }
    });

    candidates.sort((a, b) => (b.userData.shadowPriority ?? 0) - (a.userData.shadowPriority ?? 0));
    candidates.forEach((mesh, idx) => {
      mesh.castShadow = cfg.enabled && idx < cfg.maxShadowCasters;
    });
  }

  /**
   * Updates directional sun offset when Time-of-Day presets shift sun elevation/azimuth.
   * @param {THREE.Vector3} sunPosition
   */
  setSunPosition(sunPosition) {
    if (!sunPosition) return;
    this._sunOffset.copy(sunPosition).normalize().multiplyScalar(55);
  }

  /**
   * Aligns shadow target and sun position to shadow map texel grid around focusPoint.
   * @param {THREE.Vector3} focusPoint
   */
  update(focusPoint) {
    if (!this.enabled || !this.sunLight) return;

    const worldUnitsPerTexel = (this.frustumHalfExtent * 2) / Math.max(1, this.mapSize);
    const snappedX = Math.round(focusPoint.x / worldUnitsPerTexel) * worldUnitsPerTexel;
    const snappedZ = Math.round(focusPoint.z / worldUnitsPerTexel) * worldUnitsPerTexel;

    this.sunLight.target.position.set(snappedX, 0, snappedZ);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position.set(
      snappedX + this._sunOffset.x,
      this._sunOffset.y,
      snappedZ + this._sunOffset.z
    );
  }
}

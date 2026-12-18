import * as THREE from 'three';

/**
 * Manages global direct lighting, sky/ground bounce hemisphere light,
 * PMREM indirect IBL reflections, and dynamic accent point lights.
 */
export class LightingManager {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./GPUResourceManager.js').GPUResourceManager} resourceManager
   */
  constructor(scene, resourceManager) {
    this.scene = scene;
    this.resourceManager = resourceManager;
    this.sunLight = null;
    this.hemiLight = null;
    this.accentLights = [];
    this.pmremTarget = null;
    this.environmentScene = null;
  }

  initializeDefaults() {
    // Primary directional sun light (golden late-afternoon fantasy key)
    this.sunLight = new THREE.DirectionalLight('#ffdcb0', 2.95);
    this.sunLight.position.set(28, 34, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 115;
    const ext = 36;
    this.sunLight.shadow.camera.left = -ext;
    this.sunLight.shadow.camera.right = ext;
    this.sunLight.shadow.camera.top = ext;
    this.sunLight.shadow.camera.bottom = -ext;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.018;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Hemisphere indirect bounce (azure zenith sky + emerald meadow bounce)
    this.hemiLight = new THREE.HemisphereLight('#88caff', '#3c563a', 0.92);
    this.scene.add(this.hemiLight);

    // Subtle cool rim fill from twilight opposite quadrant
    const rimFill = new THREE.DirectionalLight('#64a8ff', 0.52);
    rimFill.position.set(-24, 14, -26);
    rimFill.castShadow = false;
    this.scene.add(rimFill);

    return {
      sunLight: this.sunLight,
      hemiLight: this.hemiLight,
      rimFill
    };
  }

  /**
   * Registers a dynamic animated accent light (crystal glow, brazier, lantern).
   * @param {{
   *   name: string,
   *   color: string | number,
   *   intensity: number,
   *   distance: number,
   *   position: [number, number, number],
   *   pulseSpeed?: number,
   *   pulseAmount?: number
   * }} config
   */
  addAccentLight(config) {
    const light = new THREE.PointLight(
      config.color,
      config.intensity,
      config.distance,
      2
    );
    light.position.set(...config.position);
    light.castShadow = false;
    light.name = config.name;
    this.scene.add(light);

    const entry = {
      light,
      baseIntensity: config.intensity,
      pulseSpeed: config.pulseSpeed ?? 2.2,
      pulseAmount: config.pulseAmount ?? 0.18,
      phase: this.accentLights.length * 1.37
    };
    this.accentLights.push(entry);
    return light;
  }

  /**
   * Generates baked-style indirect IBL environment cubemap from a dedicated light-dome scene
   * so PBR metals, wet stones, and crystal faces reflect sky & horizon bounce accurately.
   *
   * @param {THREE.WebGLRenderer} renderer
   */
  bakeIndirectEnvironment(renderer) {
    if (!renderer || typeof THREE.PMREMGenerator !== 'function') return;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader?.();

    const iblScene = new THREE.Scene();
    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 ground = vec3(0.11, 0.17, 0.10);
          vec3 horizon = vec3(0.95, 0.68, 0.45);
          vec3 zenith = vec3(0.18, 0.44, 0.85);
          vec3 col = mix(ground, horizon, smoothstep(0.32, 0.53, h));
          col = mix(col, zenith, smoothstep(0.51, 0.92, h));
          vec3 sunDir = normalize(vec3(0.62, 0.72, 0.48));
          float sunGlow = pow(max(dot(normalize(vDir), sunDir), 0.0), 28.0);
          col += vec3(1.8, 1.35, 0.95) * sunGlow;
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const domeMesh = new THREE.Mesh(domeGeo, domeMat);
    iblScene.add(domeMesh);

    if (this.pmremTarget) {
      this.pmremTarget.dispose();
    }
    this.pmremTarget = pmrem.fromScene(iblScene, 0.04);
    this.scene.environment = this.pmremTarget.texture;
    this.scene.environmentIntensity = 0.78;

    this.resourceManager.registerTexture('ibl_pmrem_env', this.pmremTarget.texture, 'lighting');

    domeGeo.dispose();
    domeMat.dispose();
    pmrem.dispose();
  }

  update(elapsedTime) {
    for (const entry of this.accentLights) {
      const wave =
        Math.sin(elapsedTime * entry.pulseSpeed + entry.phase) * 0.65 +
        Math.sin(elapsedTime * entry.pulseSpeed * 2.37 + entry.phase) * 0.35;
      entry.light.intensity = entry.baseIntensity * (1.0 + wave * entry.pulseAmount);
    }
  }

  dispose() {
    if (this.pmremTarget) {
      this.pmremTarget.dispose();
      this.pmremTarget = null;
    }
    this.accentLights.length = 0;
  }
}

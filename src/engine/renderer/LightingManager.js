import * as THREE from 'three';

export const TIME_OF_DAY_PRESETS = Object.freeze({
  DAWN: Object.freeze({
    id: 'DAWN',
    label: 'Dawn Mist',
    sunPosition: [34, 15, 26],
    sunColor: '#ffb588',
    sunIntensity: 2.35,
    hemiSky: '#98b4e6',
    hemiGround: '#3d4c3b',
    hemiIntensity: 0.85,
    rimColor: '#6997ff',
    rimIntensity: 0.58,
    skyZenith: '#254a8c',
    skyMid: '#7c9ed4',
    skyHorizon: '#f2c5b0',
    skySunGlow: '#ffb478',
    fogColor: '#d9c4be',
    fogDensity: 0.0092,
    magicIntensityScale: 1.15
  }),
  GOLDEN_HOUR: Object.freeze({
    id: 'GOLDEN_HOUR',
    label: 'Golden Afternoon',
    sunPosition: [28, 34, 22],
    sunColor: '#ffdcb0',
    sunIntensity: 2.95,
    hemiSky: '#88caff',
    hemiGround: '#3c563a',
    hemiIntensity: 0.92,
    rimColor: '#64a8ff',
    rimIntensity: 0.52,
    skyZenith: '#1d56a8',
    skyMid: '#5a9fd4',
    skyHorizon: '#c7dfeb',
    skySunGlow: '#ffd394',
    fogColor: '#9fc9dc',
    fogDensity: 0.0076,
    magicIntensityScale: 1.0
  }),
  HIGH_NOON: Object.freeze({
    id: 'HIGH_NOON',
    label: 'Sunlit Noon',
    sunPosition: [14, 52, 16],
    sunColor: '#fff5e0',
    sunIntensity: 3.25,
    hemiSky: '#9ed7ff',
    hemiGround: '#4b6b42',
    hemiIntensity: 1.05,
    rimColor: '#7dc2ff',
    rimIntensity: 0.42,
    skyZenith: '#1762c4',
    skyMid: '#68b4eb',
    skyHorizon: '#d9ecf7',
    skySunGlow: '#ffebb8',
    fogColor: '#b7dced',
    fogDensity: 0.0062,
    magicIntensityScale: 0.85
  }),
  TWILIGHT_ARCANE: Object.freeze({
    id: 'TWILIGHT_ARCANE',
    label: 'Arcane Twilight',
    sunPosition: [-26, 14, -22],
    sunColor: '#8eb4ff',
    sunIntensity: 1.35,
    hemiSky: '#3b5fa8',
    hemiGround: '#1c2b2c',
    hemiIntensity: 0.72,
    rimColor: '#36d9ff',
    rimIntensity: 0.82,
    skyZenith: '#0a173b',
    skyMid: '#213f78',
    skyHorizon: '#5b6c94',
    skySunGlow: '#9ec4ff',
    fogColor: '#3e5378',
    fogDensity: 0.0098,
    magicIntensityScale: 1.55
  }),
  SYLVAN_MIST: Object.freeze({
    id: 'SYLVAN_MIST',
    label: 'Whispering Canopy',
    sunPosition: [18, 28, 24],
    sunColor: '#a8ffd6',
    sunIntensity: 2.05,
    hemiSky: '#5ca994',
    hemiGround: '#1a3829',
    hemiIntensity: 0.88,
    rimColor: '#4ff2b8',
    rimIntensity: 0.72,
    skyZenith: '#10323a',
    skyMid: '#245e5b',
    skyHorizon: '#78baa6',
    skySunGlow: '#a8ffd6',
    fogColor: '#4b8677',
    fogDensity: 0.0112,
    magicIntensityScale: 1.35
  }),
  EMBERFALL_DUSK: Object.freeze({
    id: 'EMBERFALL_DUSK',
    label: 'Emberfall Cinder',
    sunPosition: [-22, 24, 18],
    sunColor: '#ff9658',
    sunIntensity: 2.25,
    hemiSky: '#995240',
    hemiGround: '#3d1912',
    hemiIntensity: 0.82,
    rimColor: '#ff5d2e',
    rimIntensity: 0.92,
    skyZenith: '#230d12',
    skyMid: '#59231f',
    skyHorizon: '#cf643c',
    skySunGlow: '#ffb16b',
    fogColor: '#69342a',
    fogDensity: 0.0108,
    magicIntensityScale: 1.45
  }),
  ASTRAL_COSMOS: Object.freeze({
    id: 'ASTRAL_COSMOS',
    label: 'Astral Voidlight',
    sunPosition: [16, 36, -24],
    sunColor: '#c2e4ff',
    sunIntensity: 1.95,
    hemiSky: '#5764bd',
    hemiGround: '#1f1d45',
    hemiIntensity: 0.85,
    rimColor: '#62f2ff',
    rimIntensity: 0.96,
    skyZenith: '#080b29',
    skyMid: '#1f2863',
    skyHorizon: '#6371ba',
    skySunGlow: '#b8dcff',
    fogColor: '#2e3869',
    fogDensity: 0.0084,
    magicIntensityScale: 1.65
  })
});

/**
 * Manages global direct lighting, dynamic time-of-day transitions,
 * hemisphere bounce, PMREM indirect IBL reflections, and animated magical point lights.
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
    this.rimFill = null;
    this.accentLights = [];
    this.pmremTarget = null;

    this.currentPresetId = 'GOLDEN_HOUR';
    this._targetPresetId = 'GOLDEN_HOUR';
    this._blendAlpha = 1;
    this._fromState = null;
    this._toState = null;
    this._liveState = this._clonePreset(TIME_OF_DAY_PRESETS.GOLDEN_HOUR);
    this._weatherSunMultiplier = 1.0;
    this._weatherMagicMultiplier = 1.0;
  }

  _clonePreset(p) {
    return {
      sunPos: new THREE.Vector3(...p.sunPosition),
      sunColor: new THREE.Color(p.sunColor),
      sunIntensity: p.sunIntensity,
      hemiSky: new THREE.Color(p.hemiSky),
      hemiGround: new THREE.Color(p.hemiGround),
      hemiIntensity: p.hemiIntensity,
      rimColor: new THREE.Color(p.rimColor),
      rimIntensity: p.rimIntensity,
      skyZenith: new THREE.Color(p.skyZenith),
      skyMid: new THREE.Color(p.skyMid),
      skyHorizon: new THREE.Color(p.skyHorizon),
      skySunGlow: new THREE.Color(p.skySunGlow),
      fogColor: new THREE.Color(p.fogColor),
      fogDensity: p.fogDensity,
      magicIntensityScale: p.magicIntensityScale
    };
  }

  initializeDefaults() {
    const p = TIME_OF_DAY_PRESETS.GOLDEN_HOUR;
    this.sunLight = new THREE.DirectionalLight(p.sunColor, p.sunIntensity);
    this.sunLight.position.set(...p.sunPosition);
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

    this.hemiLight = new THREE.HemisphereLight(p.hemiSky, p.hemiGround, p.hemiIntensity);
    this.scene.add(this.hemiLight);

    this.rimFill = new THREE.DirectionalLight(p.rimColor, p.rimIntensity);
    this.rimFill.position.set(-24, 14, -26);
    this.rimFill.castShadow = false;
    this.scene.add(this.rimFill);

    return {
      sunLight: this.sunLight,
      hemiLight: this.hemiLight,
      rimFill: this.rimFill
    };
  }

  /**
   * Smoothly transitions lighting, fog, and sky parameters to a target Time-of-Day preset.
   */
  setTimeOfDay(presetId, immediate = false) {
    const key = String(presetId || 'GOLDEN_HOUR').toUpperCase();
    const target = TIME_OF_DAY_PRESETS[key];
    if (!target) return;

    this._targetPresetId = key;
    if (immediate) {
      this.currentPresetId = key;
      this._liveState = this._clonePreset(target);
      this._blendAlpha = 1;
      this._applyLiveLights();
      return;
    }

    this._fromState = {
      sunPos: this._liveState.sunPos.clone(),
      sunColor: this._liveState.sunColor.clone(),
      sunIntensity: this._liveState.sunIntensity,
      hemiSky: this._liveState.hemiSky.clone(),
      hemiGround: this._liveState.hemiGround.clone(),
      hemiIntensity: this._liveState.hemiIntensity,
      rimColor: this._liveState.rimColor.clone(),
      rimIntensity: this._liveState.rimIntensity,
      skyZenith: this._liveState.skyZenith.clone(),
      skyMid: this._liveState.skyMid.clone(),
      skyHorizon: this._liveState.skyHorizon.clone(),
      skySunGlow: this._liveState.skySunGlow.clone(),
      fogColor: this._liveState.fogColor.clone(),
      fogDensity: this._liveState.fogDensity,
      magicIntensityScale: this._liveState.magicIntensityScale
    };
    this._toState = this._clonePreset(target);
    this._blendAlpha = 0;
  }

  setWeatherModifiers({ sunMultiplier = 1.0, magicMultiplier = 1.0 } = {}) {
    this._weatherSunMultiplier = sunMultiplier;
    this._weatherMagicMultiplier = magicMultiplier;
  }

  getLiveLightingState() {
    return this._liveState;
  }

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

  _applyLiveLights() {
    if (this.sunLight) {
      this.sunLight.color.copy(this._liveState.sunColor);
      this.sunLight.intensity = this._liveState.sunIntensity * this._weatherSunMultiplier;
    }
    if (this.hemiLight) {
      this.hemiLight.color.copy(this._liveState.hemiSky);
      this.hemiLight.groundColor.copy(this._liveState.hemiGround);
      this.hemiLight.intensity = this._liveState.hemiIntensity;
    }
    if (this.rimFill) {
      this.rimFill.color.copy(this._liveState.rimColor);
      this.rimFill.intensity = this._liveState.rimIntensity;
    }
    this.scene.environmentIntensity = 0.45 + 0.35 * this._weatherSunMultiplier;
  }

  update(elapsedTime, deltaTime = 0.016) {
    if (this._blendAlpha < 1 && this._fromState && this._toState) {
      this._blendAlpha = Math.min(1, this._blendAlpha + deltaTime * 0.85);
      const t = this._blendAlpha * this._blendAlpha * (3 - 2 * this._blendAlpha);
      const s = this._liveState;
      const a = this._fromState;
      const b = this._toState;

      s.sunPos.lerpVectors(a.sunPos, b.sunPos, t);
      s.sunColor.lerpColors(a.sunColor, b.sunColor, t);
      s.sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
      s.hemiSky.lerpColors(a.hemiSky, b.hemiSky, t);
      s.hemiGround.lerpColors(a.hemiGround, b.hemiGround, t);
      s.hemiIntensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);
      s.rimColor.lerpColors(a.rimColor, b.rimColor, t);
      s.rimIntensity = THREE.MathUtils.lerp(a.rimIntensity, b.rimIntensity, t);
      s.skyZenith.lerpColors(a.skyZenith, b.skyZenith, t);
      s.skyMid.lerpColors(a.skyMid, b.skyMid, t);
      s.skyHorizon.lerpColors(a.skyHorizon, b.skyHorizon, t);
      s.skySunGlow.lerpColors(a.skySunGlow, b.skySunGlow, t);
      s.fogColor.lerpColors(a.fogColor, b.fogColor, t);
      s.fogDensity = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t);
      s.magicIntensityScale = THREE.MathUtils.lerp(a.magicIntensityScale, b.magicIntensityScale, t);

      if (this._blendAlpha >= 1) {
        this.currentPresetId = this._targetPresetId;
      }
    }

    this._applyLiveLights();

    const magicScale = this._liveState.magicIntensityScale * this._weatherMagicMultiplier;
    for (const entry of this.accentLights) {
      const wave =
        Math.sin(elapsedTime * entry.pulseSpeed + entry.phase) * 0.65 +
        Math.sin(elapsedTime * entry.pulseSpeed * 2.37 + entry.phase) * 0.35;
      entry.light.intensity =
        entry.baseIntensity * magicScale * (1.0 + wave * entry.pulseAmount);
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

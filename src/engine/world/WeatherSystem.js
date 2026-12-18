import * as THREE from 'three';

export const WEATHER_PRESETS = Object.freeze({
  CLEAR_MEADOW: Object.freeze({
    id: 'CLEAR_MEADOW',
    label: 'Clear Meadow',
    windSpeed: 1.0,
    windDirection: [0.85, 0.52],
    gustStrength: 0.35,
    rainIntensity: 0.0,
    fogDensityMultiplier: 1.0,
    overcast: 0.0,
    sunMultiplier: 1.0,
    magicMultiplier: 1.0,
    dustAlpha: 0.55
  }),
  MISTY_BREEZE: Object.freeze({
    id: 'MISTY_BREEZE',
    label: 'Light Fog & Breeze',
    windSpeed: 1.45,
    windDirection: [0.92, -0.38],
    gustStrength: 0.55,
    rainIntensity: 0.0,
    fogDensityMultiplier: 1.95,
    overcast: 0.32,
    sunMultiplier: 0.86,
    magicMultiplier: 1.18,
    dustAlpha: 0.72
  }),
  ARCANE_STORM: Object.freeze({
    id: 'ARCANE_STORM',
    label: 'Rain & Dense Fog',
    windSpeed: 2.35,
    windDirection: [0.75, 0.66],
    gustStrength: 0.95,
    rainIntensity: 1.0,
    fogDensityMultiplier: 2.9,
    overcast: 0.78,
    sunMultiplier: 0.56,
    magicMultiplier: 1.45,
    dustAlpha: 0.32
  }),
  TWILIGHT_BLOOM: Object.freeze({
    id: 'TWILIGHT_BLOOM',
    label: 'Arcane Pollen',
    windSpeed: 0.8,
    windDirection: [-0.6, 0.8],
    gustStrength: 0.25,
    rainIntensity: 0.0,
    fogDensityMultiplier: 1.25,
    overcast: 0.1,
    sunMultiplier: 0.94,
    magicMultiplier: 1.38,
    dustAlpha: 0.88
  })
});

/**
 * Reusable Wind Zone, Pooled Rain, Pond Splash Ripples, and Ambient Dust system.
 * Avoids per-frame allocations through fixed-capacity GPU particle & ring pools.
 */
export class WeatherSystem {
  /**
   * @param {{
   *   scene: THREE.Scene,
   *   environmentRenderer: import('../renderer/EnvironmentRenderer.js').EnvironmentRenderer,
   *   resourceManager: import('../renderer/GPUResourceManager.js').GPUResourceManager,
   *   pondCenter?: { x: number, z: number, radiusX: number, radiusZ: number, waterY: number }
   * }} options
   */
  constructor(options) {
    this.scene = options.scene;
    this.envRenderer = options.environmentRenderer;
    this.resourceManager = options.resourceManager;
    this.pondCenter = options.pondCenter ?? { x: 15.8, z: -13.2, radiusX: 11.4, radiusZ: 9.4, waterY: -0.38 };

    this.currentPresetId = 'CLEAR_MEADOW';
    this.targetPresetId = 'CLEAR_MEADOW';
    this.blendAlpha = 1;

    this.liveState = {
      windSpeed: 1.0,
      windDirection: new THREE.Vector2(0.85, 0.52).normalize(),
      gustStrength: 0.35,
      rainIntensity: 0.0,
      fogDensityMultiplier: 1.0,
      overcast: 0.0,
      sunMultiplier: 1.0,
      magicMultiplier: 1.0,
      dustAlpha: 0.55
    };
    this._fromState = null;
    this._toState = null;

    // Localized wind zones (meadow breeze + sanctum crystal swirl)
    this.windZones = [
      { id: 'sanctum_vortex', center: new THREE.Vector3(0, 3, 0), radius: 11, swirlStrength: 0.65 },
      { id: 'ridge_channel', center: new THREE.Vector3(-12, 2, 10), radius: 16, boost: 0.45 }
    ];

    this.rainCount = 1200;
    this.rainLineMesh = null;
    this.rainUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uWind: { value: new THREE.Vector2(0.85, 0.52) }
    };

    this.dustCount = 420;
    this.dustPoints = null;
    this.dustUniforms = {
      uTime: { value: 0 },
      uAlpha: { value: 0.55 },
      uWind: { value: new THREE.Vector2(0.85, 0.52) },
      uPixelRatio: { value: 1.0 }
    };

    // Pooled expanding rain-splash rings on water surface
    this.splashPoolSize = 32;
    this.splashMesh = null;
    this.splashPool = [];
    this._splashSpawnAccum = 0;
    this._dummy = new THREE.Object3D();
    this._rippleAccum = 0;
    this._rngState = 1337;
  }

  _nextRandom() {
    this._rngState = (this._rngState * 1664525 + 1013904223) >>> 0;
    return this._rngState / 4294967296;
  }

  build() {
    this._buildPooledRain();
    this._buildPooledAmbientDust();
    this._buildWaterSplashRingPool();
  }

  _buildPooledRain() {
    const count = this.rainCount;
    const positions = new Float32Array(count * 2 * 3);
    const phases = new Float32Array(count * 2);

    for (let i = 0; i < count; i += 1) {
      const rx = (this._nextRandom() - 0.5) * 64;
      const ry = this._nextRandom() * 24;
      const rz = (this._nextRandom() - 0.5) * 64;
      const p = this._nextRandom();

      // Top vertex of streak
      positions[i * 6] = rx;
      positions[i * 6 + 1] = ry;
      positions[i * 6 + 2] = rz;
      phases[i * 2] = p;

      // Bottom vertex of streak (0.85m long)
      positions[i * 6 + 3] = rx;
      positions[i * 6 + 4] = ry - 0.85;
      positions[i * 6 + 5] = rz;
      phases[i * 2 + 1] = p;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      name: 'PooledRainShader',
      transparent: true,
      depthWrite: false,
      uniforms: this.rainUniforms,
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime;
        uniform vec2 uWind;
        varying float vFade;

        void main() {
          vec3 pos = position;
          float fall = mod(uTime * 19.5 + aPhase * 24.0, 24.0);
          pos.y = 22.0 - fall + (mod(float(gl_VertexID), 2.0) * -0.85);
          float slant = (1.0 - mod(float(gl_VertexID), 2.0)) * 0.25;
          pos.x += uWind.x * (fall * 0.16 - slant);
          pos.z += uWind.y * (fall * 0.16 - slant);

          vFade = smoothstep(0.0, 2.5, pos.y) * smoothstep(23.0, 18.0, pos.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIntensity;
        varying float vFade;

        void main() {
          float alpha = uIntensity * vFade * 0.42;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(0.76, 0.87, 0.96, alpha);
        }
      `
    });

    this.rainLineMesh = new THREE.LineSegments(geo, mat);
    this.rainLineMesh.name = 'PooledWeatherRain';
    this.rainLineMesh.visible = false;
    this.rainLineMesh.frustumCulled = false;
    this.rainLineMesh.userData.excludeFromAO = true;
    this.rainLineMesh.userData.neverCastShadow = true;

    this.resourceManager.registerGeometry('weather_rain_geo', geo, 'environment');
    this.resourceManager.registerMaterial('weather_rain_mat', mat, 'environment');
    this.scene.add(this.rainLineMesh);
  }

  _buildPooledAmbientDust() {
    const count = this.dustCount;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (this._nextRandom() - 0.5) * 60;
      positions[i * 3 + 1] = 0.6 + this._nextRandom() * 7.5;
      positions[i * 3 + 2] = (this._nextRandom() - 0.5) * 60;
      phases[i] = this._nextRandom() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      name: 'PooledAmbientDustShader',
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.dustUniforms,
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime;
        uniform vec2 uWind;
        uniform float uPixelRatio;
        varying float vAlpha;

        void main() {
          vec3 pos = position;
          pos.x = mod(pos.x + uTime * uWind.x * 0.65 + 30.0, 60.0) - 30.0;
          pos.z = mod(pos.z + uTime * uWind.y * 0.65 + 30.0, 60.0) - 30.0;
          pos.y += sin(uTime * 0.8 + aPhase) * 0.45;
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (12.0 * uPixelRatio) / max(1.0, -mv.z);
          vAlpha = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.4 + aPhase * 2.0));
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        varying float vAlpha;

        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float soft = smoothstep(0.5, 0.08, d);
          gl_FragColor = vec4(1.0, 0.93, 0.72, soft * vAlpha * uAlpha);
        }
      `
    });

    this.dustPoints = new THREE.Points(geo, mat);
    this.dustPoints.name = 'PooledAmbientDust';
    this.dustPoints.userData.excludeFromAO = true;
    this.dustPoints.userData.neverCastShadow = true;

    this.resourceManager.registerGeometry('weather_dust_geo', geo, 'environment');
    this.resourceManager.registerMaterial('weather_dust_mat', mat, 'environment');
    this.scene.add(this.dustPoints);
  }

  _buildWaterSplashRingPool() {
    const ringGeo = new THREE.RingGeometry(0.14, 0.22, 16);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      name: 'WaterSplashRingMat',
      color: '#d8f6ff',
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    });

    this.splashMesh = new THREE.InstancedMesh(ringGeo, ringMat, this.splashPoolSize);
    this.splashMesh.name = 'PooledRainWaterSplashes';
    this.splashMesh.userData.excludeFromAO = true;
    this.splashMesh.userData.neverCastShadow = true;
    this.splashMesh.count = 0;

    for (let i = 0; i < this.splashPoolSize; i += 1) {
      this.splashPool.push({
        active: false,
        x: 0,
        z: 0,
        age: 0,
        maxAge: 0.75
      });
    }

    this.resourceManager.registerGeometry('weather_splash_geo', ringGeo, 'environment');
    this.resourceManager.registerMaterial('weather_splash_mat', ringMat, 'environment');
    this.scene.add(this.splashMesh);
  }

  setWeather(presetId, immediate = false) {
    const key = String(presetId || 'CLEAR_MEADOW').toUpperCase();
    const target = WEATHER_PRESETS[key];
    if (!target) return;

    this.targetPresetId = key;
    if (immediate) {
      this.currentPresetId = key;
      this.liveState = {
        windSpeed: target.windSpeed,
        windDirection: new THREE.Vector2(...target.windDirection).normalize(),
        gustStrength: target.gustStrength,
        rainIntensity: target.rainIntensity,
        fogDensityMultiplier: target.fogDensityMultiplier,
        overcast: target.overcast,
        sunMultiplier: target.sunMultiplier,
        magicMultiplier: target.magicMultiplier,
        dustAlpha: target.dustAlpha
      };
      this.blendAlpha = 1;
      return;
    }

    this._fromState = {
      ...this.liveState,
      windDirection: this.liveState.windDirection.clone()
    };
    this._toState = {
      ...target,
      windDirection: new THREE.Vector2(...target.windDirection).normalize()
    };
    this.blendAlpha = 0;
  }

  applyProfile(profile, pixelRatio = 1) {
    const env = profile.environment;
    const scaleRatio = env.particleCount / 480;
    if (this.rainLineMesh) {
      const activeRain = Math.min(this.rainCount, Math.max(240, Math.round(this.rainCount * Math.min(1, scaleRatio))));
      this.rainLineMesh.geometry.setDrawRange(0, activeRain * 2);
    }
    if (this.dustPoints) {
      const activeDust = Math.min(this.dustCount, Math.max(120, Math.round(this.dustCount * Math.min(1, scaleRatio))));
      this.dustPoints.geometry.setDrawRange(0, activeDust);
      this.dustUniforms.uPixelRatio.value = pixelRatio;
    }
  }

  getWeatherState() {
    return this.liveState;
  }

  /**
   * Evaluates combined wind velocity at a world position (incorporating localized wind zones).
   */
  sampleWindAt(x, z, outVec2 = new THREE.Vector2()) {
    outVec2.copy(this.liveState.windDirection).multiplyScalar(this.liveState.windSpeed);
    for (const zone of this.windZones) {
      const dx = x - zone.center.x;
      const dz = z - zone.center.z;
      const dist = Math.hypot(dx, dz);
      if (dist < zone.radius && dist > 0.01) {
        const w = 1 - dist / zone.radius;
        if (zone.swirlStrength) {
          outVec2.x += (-dz / dist) * zone.swirlStrength * w;
          outVec2.y += (dx / dist) * zone.swirlStrength * w;
        }
        if (zone.boost) {
          outVec2.multiplyScalar(1 + zone.boost * w);
        }
      }
    }
    return outVec2;
  }

  update(elapsedTime, deltaTime = 0.016, cameraPosition = null) {
    if (this.blendAlpha < 1 && this._fromState && this._toState) {
      this.blendAlpha = Math.min(1, this.blendAlpha + deltaTime * 0.9);
      const t = this.blendAlpha * this.blendAlpha * (3 - 2 * this.blendAlpha);
      const a = this._fromState;
      const b = this._toState;
      const s = this.liveState;

      s.windSpeed = THREE.MathUtils.lerp(a.windSpeed, b.windSpeed, t);
      s.windDirection.lerpVectors(a.windDirection, b.windDirection, t).normalize();
      s.gustStrength = THREE.MathUtils.lerp(a.gustStrength, b.gustStrength, t);
      s.rainIntensity = THREE.MathUtils.lerp(a.rainIntensity, b.rainIntensity, t);
      s.fogDensityMultiplier = THREE.MathUtils.lerp(a.fogDensityMultiplier, b.fogDensityMultiplier, t);
      s.overcast = THREE.MathUtils.lerp(a.overcast, b.overcast, t);
      s.sunMultiplier = THREE.MathUtils.lerp(a.sunMultiplier, b.sunMultiplier, t);
      s.magicMultiplier = THREE.MathUtils.lerp(a.magicMultiplier, b.magicMultiplier, t);
      s.dustAlpha = THREE.MathUtils.lerp(a.dustAlpha, b.dustAlpha, t);

      if (this.blendAlpha >= 1) {
        this.currentPresetId = this.targetPresetId;
      }
    }

    // Update GPU rain uniforms & follow camera XZ gently so rain surrounds viewer
    if (this.rainLineMesh) {
      this.rainLineMesh.visible = this.liveState.rainIntensity > 0.02;
      this.rainUniforms.uTime.value = elapsedTime;
      this.rainUniforms.uIntensity.value = this.liveState.rainIntensity;
      this.rainUniforms.uWind.value.copy(this.liveState.windDirection).multiplyScalar(this.liveState.windSpeed);
      if (cameraPosition) {
        this.rainLineMesh.position.set(cameraPosition.x, 0, cameraPosition.z);
      }
    }

    if (this.dustPoints) {
      this.dustUniforms.uTime.value = elapsedTime;
      this.dustUniforms.uAlpha.value = this.liveState.dustAlpha;
      this.dustUniforms.uWind.value.copy(this.liveState.windDirection).multiplyScalar(this.liveState.windSpeed);
    }

    // Rain interaction on Arcane Pond water: pooled splash rings + wave ripple triggers
    if (this.liveState.rainIntensity > 0.08) {
      this._splashSpawnAccum += deltaTime * 28 * this.liveState.rainIntensity;
      while (this._splashSpawnAccum >= 1) {
        this._splashSpawnAccum -= 1;
        const inactive = this.splashPool.find((item) => !item.active);
        if (inactive) {
          const r = Math.sqrt(this._nextRandom()) * 0.88;
          const ang = this._nextRandom() * Math.PI * 2;
          inactive.active = true;
          inactive.x = this.pondCenter.x + Math.cos(ang) * this.pondCenter.radiusX * r;
          inactive.z = this.pondCenter.z + Math.sin(ang) * this.pondCenter.radiusZ * r;
          inactive.age = 0;
        }
      }

      this._rippleAccum += deltaTime * this.liveState.rainIntensity;
      if (this._rippleAccum >= 0.42) {
        this._rippleAccum = 0;
        const r = Math.sqrt(this._nextRandom()) * 0.78;
        const ang = this._nextRandom() * Math.PI * 2;
        this.envRenderer.triggerWaterRipple(
          this.pondCenter.x + Math.cos(ang) * this.pondCenter.radiusX * r,
          this.pondCenter.z + Math.sin(ang) * this.pondCenter.radiusZ * r,
          0.65
        );
      }
    }

    if (this.splashMesh) {
      let activeCount = 0;
      for (let i = 0; i < this.splashPool.length; i += 1) {
        const p = this.splashPool[i];
        if (!p.active) continue;
        p.age += deltaTime;
        if (p.age >= p.maxAge) {
          p.active = false;
          continue;
        }
        const progress = p.age / p.maxAge;
        const scale = 0.5 + progress * 2.4;
        this._dummy.position.set(p.x, this.pondCenter.waterY + 0.03, p.z);
        this._dummy.scale.set(scale, 1, scale);
        this._dummy.updateMatrix();
        this.splashMesh.setMatrixAt(activeCount, this._dummy.matrix);
        activeCount += 1;
      }
      this.splashMesh.count = activeCount;
      this.splashMesh.visible = activeCount > 0;
      if (activeCount > 0) {
        this.splashMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}

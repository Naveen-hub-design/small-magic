import * as THREE from 'three';

const MAX_RIPPLES = 6;

/**
 * Renders sky dome, dynamic atmospheric exponential fog, distant mountains,
 * and profile-scaled stylized arcane pond & brook water with surface distortion,
 * dynamic interaction ripples, shoreline foam, and caustics.
 */
export class EnvironmentRenderer {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./GPUResourceManager.js').GPUResourceManager} resourceManager
   */
  constructor(scene, resourceManager) {
    this.scene = scene;
    this.resourceManager = resourceManager;
    this.skyMesh = null;
    this.horizonMesh = null;
    this.skyUniforms = null;
    this.waterMeshes = [];
    this.waterUniforms = null;
    this.waterQuality = 2;
    this.sunDirection = new THREE.Vector3(0.62, 0.56, 0.48).normalize();

    this._rippleWriteIndex = 0;
    this._ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0));
    this._currentTime = 0;
  }

  build() {
    this.scene.fog = new THREE.FogExp2('#9fc9dc', 0.0076);
    this.scene.background = new THREE.Color('#74b4dc');

    this._createSkyDome();
    this._createDistantHorizons();
  }

  _createSkyDome() {
    this.skyUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.sunDirection.clone() },
      uZenithColor: { value: new THREE.Color('#1d56a8') },
      uMidSkyColor: { value: new THREE.Color('#5a9fd4') },
      uHorizonColor: { value: new THREE.Color('#c7dfeb') },
      uSunGlowColor: { value: new THREE.Color('#ffd394') },
      uAuroraColor: { value: new THREE.Color('#4fe3c1') },
      uOvercast: { value: 0.0 },
      uWindOffset: { value: new THREE.Vector2(0, 0) }
    };

    const skyGeo = new THREE.SphereGeometry(260, 40, 24);
    const skyMat = new THREE.ShaderMaterial({
      name: 'FantasySkyShader',
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(worldPos.xyz);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunGlowColor;
        uniform vec3 uAuroraColor;
        uniform float uOvercast;
        uniform vec2 uWindOffset;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = clamp(dir.y, 0.0, 1.0);

          vec3 sky = mix(uHorizonColor, uMidSkyColor, pow(elev, 0.48));
          sky = mix(sky, uZenithColor, smoothstep(0.18, 0.85, elev));

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          sky += uSunGlowColor * pow(sunDot, 7.0) * 0.42 * (1.0 - uOvercast * 0.7);
          sky += vec3(1.8, 1.5, 1.1) * smoothstep(0.9965, 0.9994, sunDot) * (1.0 - uOvercast);

          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.15 + uWindOffset * 0.06;
            cloudUv += vec2(uTime * 0.012, uTime * 0.005);
            float c = fbm(cloudUv * 1.4);
            float thresh = mix(0.52, 0.30, uOvercast);
            float cloudMask = smoothstep(thresh, thresh + 0.30, c) * smoothstep(0.03, 0.24, dir.y);
            vec3 clearCloud = mix(vec3(0.96, 0.95, 0.98), uSunGlowColor * 1.25, pow(sunDot, 3.0) * 0.7);
            vec3 stormCloud = vec3(0.36, 0.42, 0.50);
            vec3 cloudCol = mix(clearCloud, stormCloud, uOvercast);
            sky = mix(sky, cloudCol, cloudMask * mix(0.62, 0.88, uOvercast));

            float ribbon = sin(cloudUv.x * 2.5 + c * 4.0 + uTime * 0.15) * 0.5 + 0.5;
            sky += uAuroraColor * ribbon * smoothstep(0.35, 0.85, dir.y) * 0.08 * (1.0 - uOvercast * 0.6);
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `
    });

    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.name = 'EnvironmentSkyDome';
    this.skyMesh.userData.excludeFromAO = true;
    this.skyMesh.userData.neverCastShadow = true;
    this.skyMesh.frustumCulled = false;

    this.resourceManager.registerGeometry('env_sky_geo', skyGeo, 'environment');
    this.resourceManager.registerMaterial('env_sky_mat', skyMat, 'environment');
    this.scene.add(this.skyMesh);
  }

  _createDistantHorizons() {
    const segs = 128;
    const radius = 148;
    const geo = new THREE.BufferGeometry();
    const positions = [];
    const colors = [];
    const indices = [];

    const baseColor = new THREE.Color('#476b86');
    const peakColor = new THREE.Color('#8bb6cf');

    for (let i = 0; i <= segs; i += 1) {
      const t = (i / segs) * Math.PI * 2;
      const ridge =
        Math.sin(t * 5.0 + 0.4) * 9.5 +
        Math.sin(t * 11.0 - 1.2) * 5.2 +
        Math.cos(t * 23.0 + 0.7) * 2.1 +
        14.0;
      const x = Math.cos(t) * radius;
      const z = Math.sin(t) * radius;

      positions.push(x, -6, z);
      positions.push(x, Math.max(2, ridge), z);

      colors.push(baseColor.r, baseColor.g, baseColor.b);
      colors.push(peakColor.r, peakColor.g, peakColor.b);

      if (i < segs) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }

    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      name: 'DistantMountains',
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
      side: THREE.DoubleSide
    });

    const mountains = new THREE.Mesh(geo, mat);
    mountains.name = 'DistantHorizonMountains';
    this.horizonMesh = mountains;
    mountains.userData.neverCastShadow = true;
    mountains.userData.excludeFromAO = true;
    this.resourceManager.registerGeometry('env_mountains_geo', geo, 'environment');
    this.resourceManager.registerMaterial('env_mountains_mat', mat, 'environment');
    this.scene.add(mountains);
  }

  _ensureWaterSharedUniforms() {
    if (!this.waterUniforms) {
      this.waterUniforms = {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDirection.clone() },
        uDeepColor: { value: new THREE.Color('#09425c') },
        uShallowColor: { value: new THREE.Color('#1da3a8') },
        uSkyColor: { value: new THREE.Color('#77b8e6') },
        uFoamColor: { value: new THREE.Color('#c8f6ff') },
        uRadius: { value: new THREE.Vector2(11.4, 9.4) },
        uWaterQuality: { value: 2.0 },
        uWindSpeed: { value: 1.0 },
        uRipples: { value: this._ripples }
      };
    }
    return this.waterUniforms;
  }

  _createWaterShaderMaterial(radiusX, radiusZ, isStream = false) {
    const shared = this._ensureWaterSharedUniforms();
    return new THREE.ShaderMaterial({
      name: isStream ? 'ArcaneStreamShader' : 'ArcaneWaterShader',
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...shared,
        uRadius: { value: new THREE.Vector2(radiusX, radiusZ) },
        uIsStream: { value: isStream ? 1.0 : 0.0 }
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uWindSpeed;
        varying vec3 vWorldPos;
        varying vec2 vLocalPos;

        void main() {
          vec3 pos = position;
          float amp = 0.018 * (0.8 + 0.4 * uWindSpeed);
          float ripple = sin(pos.x * 1.15 + uTime * 1.8) * amp + cos(pos.z * 1.35 - uTime * 1.45) * amp;
          pos.y += ripple;
          vLocalPos = pos.xz;
          vec4 world = modelMatrix * vec4(pos, 1.0);
          vWorldPos = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyColor;
        uniform vec3 uFoamColor;
        uniform vec2 uRadius;
        uniform float uWaterQuality;
        uniform float uWindSpeed;
        uniform float uIsStream;
        uniform vec4 uRipples[${MAX_RIPPLES}];

        varying vec3 vWorldPos;
        varying vec2 vLocalPos;

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float causticPattern(vec2 p, float t) {
          float n1 = vnoise(p * 1.45 + vec2(t * 0.16, -t * 0.12));
          float n2 = vnoise(p * 2.15 - vec2(t * 0.14, t * 0.18));
          float ridge = 1.0 - abs(n1 - n2) * 2.8;
          return pow(clamp(ridge, 0.0, 1.0), 4.0);
        }

        void main() {
          vec2 normDist = vLocalPos / max(uRadius, vec2(0.01));
          float radial = uIsStream > 0.5 ? abs(normDist.y) : length(normDist);

          float flowOffset = uIsStream > 0.5 ? uTime * 0.9 : 0.0;
          float waveScale = 0.8 + 0.35 * uWindSpeed;
          float nx = (vnoise(vWorldPos.xz * 0.9 + vec2(uTime * 0.35 + flowOffset, 0.0)) - 0.5) * 0.15 * waveScale;
          float nz = (vnoise(vWorldPos.xz * 1.1 - vec2(0.0, uTime * 0.31)) - 0.5) * 0.15 * waveScale;

          // Impact & rain surface ripple distortion on MEDIUM+ profiles
          float rippleGlow = 0.0;
          if (uWaterQuality >= 1.0) {
            for (int i = 0; i < ${MAX_RIPPLES}; i++) {
              vec4 rip = uRipples[i];
              float age = uTime - rip.z;
              if (age > 0.0 && age < 2.2 && rip.w > 0.0) {
                vec2 d = vWorldPos.xz - rip.xy;
                float dist = length(d);
                float ringRadius = age * 2.8;
                float ring = exp(-abs(dist - ringRadius) * 5.2) * (1.0 - age / 2.2) * rip.w;
                float waveVal = sin((dist - ringRadius) * 14.0) * ring;
                vec2 dir2 = d / max(0.05, dist);
                nx += dir2.x * waveVal * 0.25;
                nz += dir2.y * waveVal * 0.25;
                rippleGlow += ring * 0.45;
              }
            }
          }

          vec3 N = normalize(vec3(nx, 1.0, nz));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
          fresnel = clamp(0.16 + fresnel * (uWaterQuality >= 2.0 ? 0.8 : 0.62), 0.0, 0.94);

          float depthFactor = smoothstep(0.96, 0.22, radial);
          vec3 waterBody = mix(uShallowColor, uDeepColor, depthFactor);

          if (uWaterQuality >= 1.0) {
            float caustics = causticPattern(vWorldPos.xz * 0.85 + vec2(flowOffset * 0.5, 0.0), uTime);
            waterBody += vec3(0.28, 0.84, 0.92) * caustics * 0.34 * (0.35 + 0.65 * (1.0 - depthFactor));
          }

          // Subtle luminous arcane shimmer near deep center
          if (uWaterQuality >= 2.0) {
            float runePulse = sin(vWorldPos.x * 0.9 + uTime * 1.1) * cos(vWorldPos.z * 0.9 - uTime * 0.9);
            waterBody += vec3(0.08, 0.36, 0.44) * max(0.0, runePulse) * depthFactor;
          }

          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 160.0);
          vec3 specCol = vec3(1.5, 1.3, 0.95) * spec * (uWaterQuality >= 1.0 ? 1.0 : 0.55);

          float edgeNoise = vnoise(vWorldPos.xz * 1.4 + uTime * 0.25);
          float shoreWave = sin(radial * 20.0 - uTime * 1.9 + edgeNoise * 2.5) * 0.5 + 0.5;
          float foam = smoothstep(0.84, 0.96, radial) * smoothstep(1.0, 0.91, radial) * (0.35 + 0.65 * shoreWave);

          vec3 col = mix(waterBody, uSkyColor * 1.05, fresnel) + specCol + uFoamColor * (foam * 0.34 + rippleGlow * 0.6);
          float shoreFade = uIsStream > 0.5
            ? smoothstep(1.0, 0.55, abs(normDist.y)) * smoothstep(1.0, 0.68, abs(normDist.x))
            : smoothstep(1.0, 0.86, radial);
          float alpha = mix(0.45, 0.88, depthFactor) * shoreFade;
          gl_FragColor = vec4(col, clamp(alpha + foam * 0.16, 0.0, 0.92));
        }
      `
    });
  }

  createArcaneWater({ center = [0, -0.45, 0], radiusX = 16, radiusZ = 14 }) {
    const geo = new THREE.CircleGeometry(1, 64);
    geo.rotateX(-Math.PI / 2);
    geo.scale(radiusX, 1, radiusZ);

    const mat = this._createWaterShaderMaterial(radiusX, radiusZ, false);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'ArcanePondWater';
    mesh.position.set(...center);
    mesh.userData.neverCastShadow = true;
    mesh.userData.excludeFromAO = true;
    mesh.renderOrder = 2;

    this.waterMeshes.push(mesh);
    this.resourceManager.registerGeometry('env_water_geo', geo, 'environment');
    this.resourceManager.registerMaterial('env_water_mat', mat, 'environment');
    this.scene.add(mesh);
    return mesh;
  }

  /**
   * Adds the outflow brook segment beneath the arched stone bridge.
   */
  createArcaneStream({ center = [0, -0.42, 0], length = 18, width = 4.8, rotationY = 0 }) {
    const geo = new THREE.PlaneGeometry(length, width, 32, 10);
    geo.rotateX(-Math.PI / 2);

    const mat = this._createWaterShaderMaterial(length * 0.5, width * 0.5, true);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'ArcaneStreamWater';
    mesh.position.set(...center);
    mesh.rotation.y = rotationY;
    mesh.userData.neverCastShadow = true;
    mesh.userData.excludeFromAO = true;
    mesh.renderOrder = 2;

    this.waterMeshes.push(mesh);
    this.resourceManager.registerGeometry('env_stream_geo', geo, 'environment');
    this.resourceManager.registerMaterial('env_stream_mat', mat, 'environment');
    this.scene.add(mesh);
    return mesh;
  }

  setWaterQuality(qualityLevel) {
    this.waterQuality = qualityLevel;
    for (const mesh of this.waterMeshes) {
      if (mesh.material?.uniforms?.uWaterQuality) {
        mesh.material.uniforms.uWaterQuality.value = qualityLevel;
      }
    }
  }

  triggerWaterRipple(x, z, strength = 1.0) {
    const slot = this._ripples[this._rippleWriteIndex % MAX_RIPPLES];
    slot.set(x, z, this._currentTime, strength);
    this._rippleWriteIndex += 1;
  }

  syncLightingAndWeather(lightingState, weatherState) {
    if (!lightingState) return;
    const fogFactor = weatherState?.fogDensityMultiplier ?? 1.0;
    const overcast = weatherState?.overcast ?? 0.0;
    const windSpeed = weatherState?.windSpeed ?? 1.0;

    if (this.scene.fog) {
      this.scene.fog.color.copy(lightingState.fogColor);
      if (overcast > 0.01) {
        this.scene.fog.color.lerp(new THREE.Color('#70859c'), overcast * 0.48);
      }
      this.scene.fog.density = lightingState.fogDensity * fogFactor;
    }

    if (this.skyUniforms) {
      this.skyUniforms.uSunDir.value.copy(lightingState.sunPos).normalize();
      this.skyUniforms.uZenithColor.value.copy(lightingState.skyZenith);
      this.skyUniforms.uMidSkyColor.value.copy(lightingState.skyMid);
      this.skyUniforms.uHorizonColor.value.copy(lightingState.skyHorizon);
      this.skyUniforms.uSunGlowColor.value.copy(lightingState.skySunGlow);
      this.skyUniforms.uOvercast.value = overcast;
      if (weatherState?.windDirection) {
        this.skyUniforms.uWindOffset.value.addScaledVector(weatherState.windDirection, 0.016 * windSpeed);
      }
    }

    for (const mesh of this.waterMeshes) {
      const u = mesh.material?.uniforms;
      if (!u) continue;
      if (u.uSunDir) u.uSunDir.value.copy(lightingState.sunPos).normalize();
      if (u.uSkyColor) u.uSkyColor.value.copy(lightingState.skyMid);
      if (u.uWindSpeed) u.uWindSpeed.value = windSpeed;
    }
  }

  update(elapsedTime) {
    this._currentTime = elapsedTime;
    if (this.skyUniforms) {
      this.skyUniforms.uTime.value = elapsedTime;
    }
    for (const mesh of this.waterMeshes) {
      if (mesh.material?.uniforms?.uTime) {
        mesh.material.uniforms.uTime.value = elapsedTime;
      }
    }
  }
}

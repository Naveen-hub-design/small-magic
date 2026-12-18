import * as THREE from 'three';

/**
 * Renders sky dome, atmospheric exponential fog, horizon mountain silhouette ring,
 * and stylized reflective arcane water with GLSL wave normals and caustics.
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
    this.skyUniforms = null;
    this.waterMesh = null;
    this.waterUniforms = null;
    this.sunDirection = new THREE.Vector3(0.62, 0.56, 0.48).normalize();
  }

  build() {
    // Atmospheric fog tuned to match lower sky horizon haze
    this.scene.fog = new THREE.FogExp2('#9fc9dc', 0.0082);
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
      uAuroraColor: { value: new THREE.Color('#4fe3c1') }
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

          // Sun halo & crisp solar core
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          sky += uSunGlowColor * pow(sunDot, 7.0) * 0.42;
          sky += vec3(1.8, 1.5, 1.1) * smoothstep(0.9965, 0.9994, sunDot);

          // Painterly drifting high-altitude clouds
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.15;
            cloudUv += vec2(uTime * 0.012, uTime * 0.005);
            float c = fbm(cloudUv * 1.4);
            float cloudMask = smoothstep(0.52, 0.82, c) * smoothstep(0.03, 0.24, dir.y);
            vec3 cloudCol = mix(vec3(0.96, 0.95, 0.98), uSunGlowColor * 1.25, pow(sunDot, 3.0) * 0.7);
            sky = mix(sky, cloudCol, cloudMask * 0.62);

            // Subtle ethereal arcane ribbon near zenith
            float ribbon = sin(cloudUv.x * 2.5 + c * 4.0 + uTime * 0.15) * 0.5 + 0.5;
            sky += uAuroraColor * ribbon * smoothstep(0.35, 0.85, dir.y) * 0.08;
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
    // Sculpted layered mountain silhouettes framing the horizon (not flat cubes)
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
    mountains.userData.neverCastShadow = true;
    mountains.userData.excludeFromAO = true;
    this.resourceManager.registerGeometry('env_mountains_geo', geo, 'environment');
    this.resourceManager.registerMaterial('env_mountains_mat', mat, 'environment');
    this.scene.add(mountains);
  }

  /**
   * Creates stylized reflective arcane pond/stream surface with GLSL waves,
   * Fresnel reflection, Beer-Lambert depth tint, and luminous caustics.
   *
   * @param {{ center: [number, number, number], radiusX: number, radiusZ: number }} config
   */
  createArcaneWater({ center = [0, -0.45, 0], radiusX = 16, radiusZ = 14 }) {
    const geo = new THREE.CircleGeometry(1, 64);
    geo.rotateX(-Math.PI / 2);
    geo.scale(radiusX, 1, radiusZ);

    this.waterUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.sunDirection.clone() },
      uDeepColor: { value: new THREE.Color('#09425c') },
      uShallowColor: { value: new THREE.Color('#1da3a8') },
      uSkyColor: { value: new THREE.Color('#77b8e6') },
      uFoamColor: { value: new THREE.Color('#c8f6ff') },
      uRadius: { value: new THREE.Vector2(radiusX, radiusZ) }
    };

    const mat = new THREE.ShaderMaterial({
      name: 'ArcaneWaterShader',
      transparent: true,
      depthWrite: false,
      uniforms: this.waterUniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec2 vLocalPos;

        void main() {
          vec3 pos = position;
          float ripple = sin(pos.x * 1.15 + uTime * 1.8) * 0.025 + cos(pos.z * 1.35 - uTime * 1.45) * 0.022;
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
          float n3 = vnoise(p * 3.2 + vec2(-t * 0.1, t * 0.09));
          float ridge = 1.0 - abs(n1 - n2) * 2.8;
          return pow(clamp(ridge, 0.0, 1.0), 4.0) * (0.6 + 0.4 * n3);
        }

        void main() {
          vec2 normDist = vLocalPos / max(uRadius, vec2(0.01));
          float radial = length(normDist);

          // Layered organic wave normal perturbation
          float nx =
            (vnoise(vWorldPos.xz * 0.9 + vec2(uTime * 0.35, 0.0)) - 0.5) * 0.14 +
            cos(vWorldPos.x * 2.2 + uTime * 1.6) * 0.035;
          float nz =
            (vnoise(vWorldPos.xz * 1.1 - vec2(0.0, uTime * 0.31)) - 0.5) * 0.14 +
            sin(vWorldPos.z * 2.5 - uTime * 1.4) * 0.035;
          vec3 N = normalize(vec3(nx, 1.0, nz));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          // Fresnel sky reflection
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
          fresnel = clamp(0.16 + fresnel * 0.78, 0.0, 0.94);

          // Depth absorption + delicate shimmering caustics
          float depthFactor = smoothstep(0.96, 0.22, radial);
          vec3 waterBody = mix(uShallowColor, uDeepColor, depthFactor);
          float caustics = causticPattern(vWorldPos.xz * 0.85, uTime);
          waterBody += vec3(0.28, 0.84, 0.92) * caustics * 0.34 * (0.35 + 0.65 * (1.0 - depthFactor));

          // Crisp sunlit water sparkles
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 180.0);
          vec3 specCol = vec3(1.6, 1.35, 0.95) * spec;

          // Subtle animated shoreline foam & feathered edge fade
          float edgeNoise = vnoise(vWorldPos.xz * 1.4 + uTime * 0.25);
          float shoreWave = sin(radial * 20.0 - uTime * 1.9 + edgeNoise * 2.5) * 0.5 + 0.5;
          float foam = smoothstep(0.84, 0.96, radial) * smoothstep(1.0, 0.91, radial) * (0.35 + 0.65 * shoreWave);

          vec3 col = mix(waterBody, uSkyColor * 1.05, fresnel) + specCol + uFoamColor * foam * 0.35;
          float shoreFade = smoothstep(1.0, 0.86, radial);
          float alpha = mix(0.45, 0.88, depthFactor) * shoreFade;
          gl_FragColor = vec4(col, clamp(alpha + foam * 0.16, 0.0, 0.92));
        }
      `
    });

    this.waterMesh = new THREE.Mesh(geo, mat);
    this.waterMesh.name = 'ArcanePondWater';
    this.waterMesh.position.set(...center);
    this.waterMesh.userData.neverCastShadow = true;
    this.waterMesh.userData.excludeFromAO = true;
    this.waterMesh.renderOrder = 2;

    this.resourceManager.registerGeometry('env_water_geo', geo, 'environment');
    this.resourceManager.registerMaterial('env_water_mat', mat, 'environment');
    this.scene.add(this.waterMesh);
    return this.waterMesh;
  }

  update(elapsedTime) {
    if (this.skyUniforms) {
      this.skyUniforms.uTime.value = elapsedTime;
    }
    if (this.waterUniforms) {
      this.waterUniforms.uTime.value = elapsedTime;
    }
  }
}

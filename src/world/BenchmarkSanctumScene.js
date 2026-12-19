import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { VegetationSystem } from '../engine/world/VegetationSystem.js';

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz);
  const b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1);
  const d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i += 1) {
    val += smoothNoise(x * freq, z * freq) * amp;
    freq *= 2.05;
    amp *= 0.5;
  }
  return val;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Landmark coordinates (kept strictly separated so every structure sits solidly on terrain)
export const POND_CENTER = Object.freeze({ x: 15.8, z: -13.2, radiusX: 11.4, radiusZ: 9.4, waterY: -0.38 });
export const COTTAGE_POS = Object.freeze({ x: -14.8, z: 10.6 });
export const BRIDGE_POS = Object.freeze({ x: 15.8, z: 4.2 });

/**
 * Deterministic heightfield for the Milestone 2 Arcane Meadow Sanctum environment.
 * Carves the arcane pond basin and its southward outflow brook channel under the arched stone bridge,
 * while leveling plazas for the central Sanctum, Wizard Cottage, and Eastern Waystone Shrine.
 */
export function sampleTerrainHeight(x, z) {
  const distCenter = Math.hypot(x, z);
  const baseHills = (fbm(x * 0.032 + 4.1, z * 0.032 - 2.3) - 0.45) * 4.2;
  const microRoll = (fbm(x * 0.09, z * 0.09) - 0.5) * 0.55;

  // Outer valley rim rises smoothly beyond 32m
  const rim = smoothstep(32, 68, distCenter) * 10.5;
  let h = baseHills + microRoll + rim;

  // Flatten central Arcane Sanctum plaza at (0, 0)
  const sanctumBlend = 1.0 - smoothstep(8.2, 13.8, distCenter);
  h = h * (1.0 - sanctumBlend) + 0.35 * sanctumBlend;

  // Level terraced knoll for Wizard's Hamlet Cottage
  const cottageDist = Math.hypot(x - COTTAGE_POS.x, z - COTTAGE_POS.z);
  const cottageBlend = 1.0 - smoothstep(5.2, 10.2, cottageDist);
  h = h * (1.0 - cottageBlend) + 1.1 * cottageBlend;

  // Flatten bridge abutment approaches & Eastern Shrine terrace
  const bridgeAbutmentW = Math.hypot(x - 10.5, z - 4.2);
  const bridgeAbutmentE = Math.hypot(x - 21.8, z - 4.2);
  const abutBlend = Math.max(
    1.0 - smoothstep(2.4, 5.5, bridgeAbutmentW),
    1.0 - smoothstep(3.2, 7.2, bridgeAbutmentE)
  );
  h = h * (1.0 - abutBlend) + 0.25 * abutBlend;

  // Carve Arcane Pond basin
  const pondDist = Math.hypot(
    (x - POND_CENTER.x) / (POND_CENTER.radiusX + 1.2),
    (z - POND_CENTER.z) / (POND_CENTER.radiusZ + 1.2)
  );
  const pondCarve = 1.0 - smoothstep(0.45, 1.02, pondDist);
  h = h * (1.0 - pondCarve) + (-1.9) * pondCarve;

  // Carve southward outflow brook under the Stone Bridge (x ≈ 15.8, z ∈ [-5, 13.5])
  if (z >= -5.8 && z <= 14.2) {
    const channelHalfWidth = 2.45;
    const dx = Math.abs(x - BRIDGE_POS.x);
    const zFade =
      smoothstep(-5.8, -2.5, z) * (1.0 - smoothstep(10.5, 14.2, z));
    const channelBlend = (1.0 - smoothstep(0.95, channelHalfWidth + 1.4, dx)) * zFade;
    h = h * (1.0 - channelBlend) + (-1.28) * channelBlend;
  }

  return h;
}

/**
 * Computes exact walkable floor elevation including terrain, the stepped Arcane Sanctum
 * stone terraces, and the arched stone bridge deck so characters stay cleanly grounded.
 */
export function sampleWalkableHeight(x, z) {
  let y = sampleTerrainHeight(x, z);

  // Octagonal Sanctum Monument stepped stone terraces (base y = 0.35)
  const rSanctum = Math.hypot(x, z);
  const octScale = 0.94;
  if (rSanctum < 4.2 * octScale) {
    y = Math.max(y, 1.53);
  } else if (rSanctum < 5.9 * octScale) {
    y = Math.max(y, 1.17);
  } else if (rSanctum < 7.45 * octScale) {
    y = Math.max(y, 0.79);
  }

  // Arched Stone Bridge deck across brook (BRIDGE_POS)
  const bx = Math.abs(x - BRIDGE_POS.x);
  const bz = Math.abs(z - BRIDGE_POS.z);
  if (bx < 4.4 && bz < 1.7) {
    const tArch = 1.0 - bx / 4.4;
    const bridgeDeckY = 0.25 + Math.sin(tArch * Math.PI * 0.5) * 1.12;
    y = Math.max(y, bridgeDeckY);
  }

  return y;
}

function createSculptedBoulderGeometry(seed, detail = 2, radius = 1) {
  let geo = new THREE.IcosahedronGeometry(radius, detail);
  geo.deleteAttribute('normal');
  geo = mergeVertices(geo, 1e-4);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = fbm(x * 1.25 + seed, z * 1.25 - seed * 0.7);
    const n2 = fbm(y * 1.6 - seed * 0.3, x * 1.5 + z * 0.9);
    const scale = 0.78 + (n1 * 0.65 + n2 * 0.35) * 0.44;
    const yFlatten = y < 0 ? y * 0.62 : y * 0.88;
    pos.setXYZ(i, x * scale, yFlatten * scale, z * scale);
  }
  geo.computeVertexNormals();

  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const rockTone = new THREE.Color('#c8ccd0');
  const mossTone = new THREE.Color('#6a9b4c');
  const baseDark = new THREE.Color('#7d807e');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const ny = norm.getY(i);
    const py = pos.getY(i);
    const mossMix = smoothstep(0.45, 0.82, ny) * smoothstep(-0.1 * radius, 0.45 * radius, py);
    const aoMix = smoothstep(-0.4 * radius, 0.25 * radius, py);
    tmp.copy(baseDark).lerp(rockTone, aoMix).lerp(mossTone, mossMix * 0.72);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function createCliffOutcropGeometry(seed, width, height, depth) {
  let geo = new THREE.DodecahedronGeometry(1, 2);
  geo.deleteAttribute('normal');
  geo = mergeVertices(geo, 1e-4);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const strata = Math.sin(y * 7.5 + seed) * 0.08;
    const n = fbm(x * 1.4 + seed, z * 1.4 - seed);
    const s = 0.8 + n * 0.4 + strata;
    pos.setXYZ(i, x * width * s * 0.5, (y + 0.35) * height * 0.55 * s, z * depth * s * 0.5);
  }
  geo.computeVertexNormals();

  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const cliffBase = new THREE.Color('#6f747a');
  const cliffLedge = new THREE.Color('#9fa4a8');
  const mossCap = new THREE.Color('#5a8b42');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const ny = norm.getY(i);
    const py = pos.getY(i);
    tmp.copy(cliffBase).lerp(cliffLedge, smoothstep(-0.2 * height, 0.4 * height, py));
    tmp.lerp(mossCap, smoothstep(0.55, 0.88, ny) * 0.78);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Milestone 2 Benchmark Environment: "Arcane Meadow Sanctum"
 */
export class BenchmarkSanctumScene {
  /**
   * @param {{
   *   scene: THREE.Scene,
   *   materialLibrary: import('../engine/renderer/MaterialLibrary.js').MaterialLibrary,
   *   lightingManager: import('../engine/renderer/LightingManager.js').LightingManager,
   *   environmentRenderer: import('../engine/renderer/EnvironmentRenderer.js').EnvironmentRenderer,
   *   resourceManager: import('../engine/renderer/GPUResourceManager.js').GPUResourceManager,
   *   cullingSystem: import('../engine/renderer/CullingSystem.js').CullingSystem,
   *   assetStreamingManager: import('../engine/assets/AssetStreamingManager.js').AssetStreamingManager,
   *   destructionSystem: import('../engine/physics/DestructionSystem.js').DestructionSystem
   * }} deps
   */
  constructor(deps) {
    this.scene = deps.scene;
    this.materials = deps.materialLibrary;
    this.lighting = deps.lightingManager;
    this.envRenderer = deps.environmentRenderer;
    this.resourceManager = deps.resourceManager;
    this.culling = deps.cullingSystem;
    this.streaming = deps.assetStreamingManager;
    this.destruction = deps.destructionSystem;

    this.root = new THREE.Group();
    this.root.name = 'ArcaneMeadowSanctum';
    this.scene.add(this.root);

    this.vegetation = new VegetationSystem({
      parent: this.root,
      materialLibrary: this.materials,
      cullingSystem: this.culling,
      sampleHeight: sampleTerrainHeight,
      exclusions: (x, z) => this._isFoliageExcluded(x, z)
    });

    this.animatedAstrolabe = null;
    this.coreCrystal = null;
    this.orbitingWisps = [];
    this.floatingRunes = [];
    this.particleSystem = null;
    this._particleUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uWind: { value: new THREE.Vector2(0.85, 0.52) }
    };
    this._maxParticles = 720;
    this.shoreBoulders = [];

    // Sweeping unobstructed showcase loop framing Sanctum, Wizard Cottage, Arched Stone Bridge, Brook, and Ruins
    this.cinematicCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(24.0, 8.2, 18.5),
        new THREE.Vector3(31.5, 6.8, 3.0),
        new THREE.Vector3(26.5, 6.4, -17.5),
        new THREE.Vector3(4.5, 7.6, -24.5),
        new THREE.Vector3(-19.5, 6.4, -13.0),
        new THREE.Vector3(-23.5, 6.0, 17.5),
        new THREE.Vector3(-6.0, 5.4, 20.5),
        new THREE.Vector3(11.5, 6.5, 20.5)
      ],
      true
    );

    this.lookAtCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 3.0, 0),
        new THREE.Vector3(13.5, 1.5, 2.5),
        new THREE.Vector3(12.5, 1.2, -9.5),
        new THREE.Vector3(-1.5, 2.8, -6.5),
        new THREE.Vector3(-6.5, 2.6, 3.5),
        new THREE.Vector3(-12.5, 3.0, 8.6),
        new THREE.Vector3(-2.5, 2.9, 1.5),
        new THREE.Vector3(4.5, 2.4, 1.0)
      ],
      true
    );
  }

  _isFoliageExcluded(x, z) {
    if (Math.hypot(x, z) < 8.4) return true;
    if (Math.hypot(x - COTTAGE_POS.x, z - COTTAGE_POS.z) < 5.3) return true;
    if (
      Math.hypot(
        (x - POND_CENTER.x) / (POND_CENTER.radiusX + 0.8),
        (z - POND_CENTER.z) / (POND_CENTER.radiusZ + 0.8)
      ) < 1.04
    ) {
      return true;
    }
    // Exclude outflow brook & arched bridge corridor
    if (z >= -5.5 && z <= 13.5 && Math.abs(x - BRIDGE_POS.x) < 3.1) return true;
    if (Math.hypot(x - BRIDGE_POS.x, z - BRIDGE_POS.z) < 5.4) return true;
    // Exclude eastern shrine clearing
    if (Math.hypot(x - 25.2, z - 4.8) < 3.2) return true;
    return false;
  }

  async build() {
    this._buildTerrain();
    this._buildPondStreamAndStones();
    this._buildSteppedPathways();
    this._buildArcaneSanctum();
    this._buildWizardHamletCottage();
    this._buildCliffOutcropsAndBoulders();

    this.vegetation.buildTrees([
      { x: -16.5, z: -18.5, scale: 1.18, gold: false, type: 'oak' },
      { x: 29.8, z: 12.2, scale: 1.24, gold: true, type: 'oak' },
      { x: -27.0, z: -2.0, scale: 1.1, gold: false, type: 'pine' },
      { x: 11.2, z: 23.5, scale: 1.18, gold: false, type: 'oak' },
      { x: 29.2, z: -20.5, scale: 1.25, gold: true, type: 'oak' },
      { x: -19.5, z: 23.0, scale: 1.12, gold: false, type: 'pine' },
      { x: -11.5, z: -25.5, scale: 1.15, gold: true, type: 'pine' },
      { x: 31.8, z: -6.5, scale: 1.18, gold: false, type: 'oak' },
      { x: 4.5, z: -27.5, scale: 1.22, gold: false, type: 'pine' }
    ]);
    this.vegetation.buildMeadowFoliage();
    this.vegetation.buildShoreReeds(POND_CENTER, this.shoreBoulders);

    this._buildArcaneParticles();

    // Load compressed Meshopt + KTX2 GLB Hero, Standard, and Environment assets
    await this._populateCompressedAssets();

    this.resourceManager.trackObjectTree(this.root, 'environment');
  }

  async _populateCompressedAssets() {
    if (!this.streaming) return;

    await this.streaming.loadManifest();

    const placeLOD = async (assetId, x, z, rotY = 0, scale = 1, yOffset = 0) => {
      const lod = await this.streaming.instantiateLOD(assetId, {
        lodDistances: [0, 24, 48]
      });
      const y = sampleTerrainHeight(x, z) + yOffset;
      lod.position.set(x, y, z);
      lod.rotation.y = rotY;
      lod.scale.setScalar(scale);
      this.culling?.registerLOD(lod, 2.0);
      this.culling?.registerCullable(lod, { center: [x, y + 1.5, z], radius: 3.5 * scale, maxDistance: 120 });
      this.root.add(lod);
      return lod;
    };

    // 1. Environment: Arched Stone Bridge spanning the outflow brook
    const bridge = await this.streaming.instantiateLOD('stone_bridge_arch', { lodDistances: [0, 28, 56] });
    bridge.position.set(BRIDGE_POS.x, 0.08, BRIDGE_POS.z);
    this.culling?.registerLOD(bridge, 2.5);
    this.culling?.registerCullable(bridge, { center: [BRIDGE_POS.x, 0.6, BRIDGE_POS.z], radius: 5.5, maxDistance: 130 });
    this.root.add(bridge);

    // 2. Hero Assets: Sanctum Obelisks flanking the plaza & Arcane Waystone Arches
    await placeLOD('sanctum_obelisk', -6.8, -4.4, 0.55, 1.05, -0.05);
    await placeLOD('sanctum_obelisk', 7.4, -4.0, -0.45, 1.05, -0.05);

    this.lighting.addAccentLight({
      name: 'ObeliskRuneLight_W',
      color: '#34e8ff',
      intensity: 4.5,
      distance: 10,
      position: [-6.8, sampleTerrainHeight(-6.8, -4.4) + 2.8, -4.4],
      pulseSpeed: 2.7,
      pulseAmount: 0.25
    });
    this.lighting.addAccentLight({
      name: 'ObeliskRuneLight_E',
      color: '#34e8ff',
      intensity: 4.5,
      distance: 10,
      position: [7.4, sampleTerrainHeight(7.4, -4.0) + 2.8, -4.0],
      pulseSpeed: 2.4,
      pulseAmount: 0.25
    });

    await placeLOD('arcane_waystone_arch', 25.0, 4.5, Math.PI * 0.5, 1.08, -0.05);
    await placeLOD('arcane_waystone_arch', -3.5, -16.5, 0.15, 1.05, -0.05);

    // 3. Environment Ruins: Ancient broken fluted columns on the northern ridge
    const ruinCoords = [
      [-8.5, -15.8, 0.4, 1.1],
      [-6.2, -19.2, -0.8, 0.95],
      [0.2, -19.8, 1.1, 1.08],
      [3.1, -17.0, 2.1, 0.9]
    ];
    for (const [rx, rz, rYaw, rScale] of ruinCoords) {
      await placeLOD('ancient_ruin_column', rx, rz, rYaw, rScale, -0.06);
    }

    // Spatial streaming anchor for outer cliff ruin column (loads/unloads on camera approach)
    const farY = sampleTerrainHeight(33.5, -1.5);
    this.streaming.registerStreamingAnchor({
      id: 'ancient_ruin_column',
      position: [33.5, farY - 0.05, -1.5],
      loadRadius: 46,
      unloadRadius: 68,
      onAttach: (obj) => {
        obj.rotation.y = 0.7;
        this.root.add(obj);
      },
      onDetach: (obj) => {
        this.root.remove(obj);
      }
    });

    // 4. Standard Assets: Pathway & Bridge Lantern Posts with warm glowing amber crystal bulbs
    const lanternGlassMat = this.materials.getMaterial('lantern_amber_bulb', () => new THREE.MeshStandardMaterial({
      color: '#ffdf8c',
      emissive: '#ff9c2a',
      emissiveIntensity: 2.2,
      roughness: 0.2
    }), 'standard');
    const lanternGlassGeo = new THREE.OctahedronGeometry(0.14, 0);

    const lanternSpots = [
      [11.0, 2.1, Math.PI * 0.25],
      [20.6, 6.2, -Math.PI * 0.75],
      [-9.2, 8.6, -Math.PI * 0.2],
      [-7.8, 4.4, Math.PI * 0.35]
    ];
    for (let i = 0; i < lanternSpots.length; i += 1) {
      const [lx, lz, lYaw] = lanternSpots[i];
      await placeLOD('bridge_lantern_post', lx, lz, lYaw, 1.0, -0.05);
      const ly = sampleTerrainHeight(lx, lz);
      const bx = lx + Math.cos(lYaw) * 0.58;
      const by = ly + 2.66;
      const bz = lz - Math.sin(lYaw) * 0.58;
      const bulb = new THREE.Mesh(lanternGlassGeo, lanternGlassMat);
      bulb.position.set(bx, by, bz);
      this.root.add(bulb);

      this.lighting.addAccentLight({
        name: `PathLantern_${i}`,
        color: '#ffae4d',
        intensity: 4.2,
        distance: 11,
        position: [bx, by, bz],
        pulseSpeed: 3.6 + i * 0.5,
        pulseAmount: 0.14
      });
    }

    // 5. Standard Destructible Props (Wood Crates & Runic Stone Urns)
    const crateSpots = [
      { id: 'cottage_crate_1', x: -17.8, z: 7.4, rot: 0.35 },
      { id: 'cottage_crate_2', x: -16.9, z: 6.3, rot: -0.25 },
      { id: 'bridge_crate_3', x: 11.4, z: 6.3, rot: 0.5 }
    ];
    for (const c of crateSpots) {
      const obj = await placeLOD('destructible_crate', c.x, c.z, c.rot, 0.95, -0.02);
      this.destruction?.registerDestructible({
        id: c.id,
        kind: 'wood',
        object: obj,
        collider: { shape: 'box', halfExtents: [0.5, 0.5, 0.5], mass: 18, fractureThreshold: 10 }
      });
    }

    const urnSpots = [
      { id: 'ruin_urn_1', x: -5.4, z: -15.4, rot: 0.2 },
      { id: 'waystone_urn_2', x: 23.6, z: 2.9, rot: 0.8 },
      { id: 'waystone_urn_3', x: 23.4, z: 6.1, rot: -0.6 }
    ];
    for (const u of urnSpots) {
      const obj = await placeLOD('destructible_urn', u.x, u.z, u.rot, 1.0, -0.02);
      this.destruction?.registerDestructible({
        id: u.id,
        kind: 'stone',
        object: obj,
        collider: { shape: 'cylinder', halfExtents: [0.44, 0.7, 0.44], mass: 26, fractureThreshold: 14 }
      });
    }
  }

  _buildTerrain() {
    const size = 148;
    const segs = 160;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const meadowCol = new THREE.Color('#6ca84c');
    const lushCol = new THREE.Color('#47863d');
    const pathCol = new THREE.Color('#a49272');
    const sandCol = new THREE.Color('#c9b58a');
    const tmp = new THREE.Color();

    const distToSeg = (px, pz, ax, az, bx, bz) => {
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq)) : 0;
      return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
    };

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = sampleTerrainHeight(x, z);
      pos.setY(i, y);

      const n = fbm(x * 0.08 + 9.2, z * 0.08 - 4.7);
      tmp.copy(meadowCol).lerp(lushCol, smoothstep(0.32, 0.72, n));

      // Sandy pebble bank around Arcane Pond and outflow brook
      const pondDist = Math.hypot(
        (x - POND_CENTER.x) / (POND_CENTER.radiusX + 1.2),
        (z - POND_CENTER.z) / (POND_CENTER.radiusZ + 1.2)
      );
      let shoreWeight = 1.0 - smoothstep(0.76, 1.12, pondDist);
      if (z >= -5.8 && z <= 14.2) {
        const brookBank = 1.0 - smoothstep(1.8, 3.6, Math.abs(x - BRIDGE_POS.x));
        shoreWeight = Math.max(shoreWeight, brookBank * 0.85);
      }
      tmp.lerp(sandCol, shoreWeight * 0.92);

      // Worn dirt/cobble pathways: Cottage -> Sanctum -> Stone Bridge -> Eastern Waystone -> Northern Ruins
      const dPath = Math.min(
        distToSeg(x, z, COTTAGE_POS.x, COTTAGE_POS.z, 0, 0),
        distToSeg(x, z, 6.0, 1.5, 11.8, BRIDGE_POS.z),
        distToSeg(x, z, 19.8, BRIDGE_POS.z, 25.0, 4.5),
        distToSeg(x, z, 0, -6.5, -3.5, -16.5)
      );
      const pathWeight = 1.0 - smoothstep(1.15, 2.75, dPath);
      tmp.lerp(pathCol, pathWeight * 0.75);

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const groundSet = this.materials.getMeadowGroundSet(18, 18);
    const mat = this.materials.getMaterial('meadow_terrain_mat', () => new THREE.MeshStandardMaterial({
      name: 'MeadowTerrain',
      map: groundSet.map,
      normalMap: groundSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: groundSet.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      vertexColors: true
    }));

    const terrain = new THREE.Mesh(geo, mat);
    terrain.name = 'SculptedMeadowTerrain';
    terrain.receiveShadow = true;
    terrain.userData.neverCastShadow = true;
    this.root.add(terrain);
  }

  _buildPondStreamAndStones() {
    this.envRenderer.createArcaneWater({
      center: [POND_CENTER.x, POND_CENTER.waterY, POND_CENTER.z],
      radiusX: POND_CENTER.radiusX,
      radiusZ: POND_CENTER.radiusZ
    });

    // Outflow brook passing cleanly beneath the Arched Stone Bridge (feathered cleanly out of the pond)
    this.envRenderer.createArcaneStream({
      center: [BRIDGE_POS.x, POND_CENTER.waterY - 0.015, 5.2],
      length: 17.2,
      width: 4.4,
      rotationY: Math.PI / 2
    });

    const rockSet = this.materials.getNaturalRockSet(1, 1);
    const rockMat = this.materials.getMaterial('natural_river_rock_mat', () => new THREE.MeshStandardMaterial({
      name: 'NaturalRiverRock',
      map: rockSet.map,
      normalMap: rockSet.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: rockSet.roughnessMap,
      aoMap: rockSet.aoMap,
      roughness: 0.72,
      metalness: 0.03,
      vertexColors: true
    }));

    const stoneCount = 14;
    for (let i = 0; i < stoneCount; i += 1) {
      const angle = (i / stoneCount) * Math.PI * 2 + 0.22;
      const rx = POND_CENTER.radiusX * (0.9 + (hash(i, 3.1) - 0.5) * 0.2);
      const rz = POND_CENTER.radiusZ * (0.9 + (hash(i, 7.4) - 0.5) * 0.2);
      const x = POND_CENTER.x + Math.cos(angle) * rx;
      const z = POND_CENTER.z + Math.sin(angle) * rz;
      // Leave outflow mouth open for the brook
      if (z > -5.5 && Math.abs(x - BRIDGE_POS.x) < 2.8) continue;

      const y = sampleTerrainHeight(x, z) + 0.08;
      const r = 0.65 + hash(i, 1.9) * 0.52;
      this.shoreBoulders.push({ x, z, r: r * 1.35 + 0.45 });

      const rockGeo = createSculptedBoulderGeometry(i * 4.7, 2, r);
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(x, y, z);
      rock.scale.set(1.25, 0.66, 1.0);
      rock.rotation.y = hash(i, 9.2) * Math.PI * 2;
      rock.castShadow = true;
      rock.receiveShadow = true;
      rock.userData.eligibleShadowCaster = true;
      rock.userData.shadowPriority = 4;
      this.root.add(rock);
    }
  }

  _buildSteppedPathways() {
    const stoneSet = this.materials.getCarvedStoneSet(1, 1);
    const paverMat = this.materials.getMaterial('pathway_stone_mat', () => new THREE.MeshStandardMaterial({
      name: 'CobblePathStone',
      map: stoneSet.map,
      normalMap: stoneSet.normalMap,
      roughnessMap: stoneSet.roughnessMap,
      color: '#c9c4ba',
      roughness: 0.85
    }));

    const paverGeo = new THREE.CylinderGeometry(0.55, 0.62, 0.14, 7);
    const points = [];

    const addSeg = (ax, az, bx, bz, count) => {
      for (let i = 0; i <= count; i += 1) {
        const t = i / count;
        const px = ax + (bx - ax) * t + Math.sin(t * Math.PI * 3) * 0.35;
        const pz = az + (bz - az) * t + Math.cos(t * Math.PI * 2) * 0.25;
        points.push([px, pz, 0.85 + hash(i, px) * 0.45]);
      }
    };

    // Cottage stoop -> Sanctum Plaza
    addSeg(-11.0, 8.2, -7.2, 5.2, 6);
    // Sanctum Plaza -> Bridge West
    addSeg(7.5, 2.4, 11.4, 4.2, 6);
    // Bridge East -> Waystone Arch
    addSeg(20.0, 4.2, 23.6, 4.5, 5);
    // Sanctum North -> Ruins
    addSeg(-1.2, -7.8, -3.4, -14.8, 7);

    const mesh = new THREE.InstancedMesh(paverGeo, paverMat, points.length);
    mesh.name = 'InstancedSteppedFlagstones';
    mesh.receiveShadow = true;
    mesh.userData.neverCastShadow = true;

    const dummy = new THREE.Object3D();
    points.forEach(([px, pz, sc], idx) => {
      const py = sampleTerrainHeight(px, pz) + 0.02;
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, hash(idx, 5.3) * Math.PI, 0);
      dummy.scale.set(sc * 1.15, 1, sc * 0.9);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    this.root.add(mesh);
  }

  _buildArcaneSanctum() {
    const sanctum = new THREE.Group();
    sanctum.name = 'ArcaneSanctumMonument';
    sanctum.position.set(0, 0.35, 0);

    const stoneSet = this.materials.getCarvedStoneSet(2, 2);
    const stoneMat = this.materials.getMaterial('sanctum_stone_mat', () => new THREE.MeshStandardMaterial({
      name: 'SanctumCarvedStone',
      map: stoneSet.map,
      normalMap: stoneSet.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: stoneSet.roughnessMap,
      aoMap: stoneSet.aoMap,
      aoMapIntensity: 0.72,
      roughness: 0.82,
      metalness: 0.03
    }));

    const runicGoldMat = this.materials.getRunicGoldMaterial();
    runicGoldMat.emissiveIntensity = 1.45;

    const anchorSkirt = new THREE.Mesh(new THREE.CylinderGeometry(7.85, 8.35, 2.2, 8), stoneMat);
    anchorSkirt.position.y = -1.1;
    anchorSkirt.receiveShadow = true;
    sanctum.add(anchorSkirt);

    const tiers = [
      { rTop: 7.4, rBot: 7.85, h: 0.44, y: 0.22 },
      { rTop: 5.9, rBot: 6.25, h: 0.4, y: 0.62 },
      { rTop: 4.2, rBot: 4.5, h: 0.36, y: 1.0 }
    ];
    tiers.forEach((t, idx) => {
      const tierMesh = new THREE.Mesh(new THREE.CylinderGeometry(t.rTop, t.rBot, t.h, 8), stoneMat);
      tierMesh.position.y = t.y;
      tierMesh.receiveShadow = true;
      tierMesh.castShadow = true;
      tierMesh.userData.eligibleShadowCaster = true;
      tierMesh.userData.shadowPriority = 9 - idx;
      sanctum.add(tierMesh);
    });

    const inlayGeo = new THREE.TorusGeometry(3.45, 0.085, 10, 48);
    inlayGeo.rotateX(Math.PI / 2);
    const inlayRing = new THREE.Mesh(inlayGeo, runicGoldMat);
    inlayRing.position.y = 1.19;
    inlayRing.receiveShadow = true;
    sanctum.add(inlayRing);

    // 8 Carved Rune Pedestal Stanchions around the inner dais ring
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const sx = Math.cos(a) * 3.5;
      const sz = Math.sin(a) * 3.5;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.56, 6), stoneMat);
      post.position.set(sx, 1.44, sz);
      post.castShadow = true;
      sanctum.add(post);

      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), runicGoldMat);
      cap.position.set(sx, 1.82, sz);
      this.floatingRunes.push({ mesh: cap, baseY: 1.82, phase: i * 0.8 });
      sanctum.add(cap);
    }

    const altarBase = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.44, 0.96, 8), stoneMat);
    altarBase.position.y = 1.65;
    altarBase.castShadow = true;
    altarBase.receiveShadow = true;
    altarBase.userData.eligibleShadowCaster = true;
    altarBase.userData.shadowPriority = 10;
    sanctum.add(altarBase);

    const altarCollar = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.1, 12, 32), runicGoldMat);
    altarCollar.rotation.x = Math.PI / 2;
    altarCollar.position.y = 2.13;
    sanctum.add(altarCollar);

    const pillarCount = 6;
    const pillarRadius = 5.05;
    const pillarTopY = 0.82 + 5.27;
    const pillarPositions = [];

    const colHighGeo = new THREE.CylinderGeometry(0.42, 0.48, 4.4, 16, 1);
    const colMedGeo = new THREE.CylinderGeometry(0.42, 0.48, 4.4, 10, 1);
    const colLowGeo = new THREE.CylinderGeometry(0.42, 0.48, 4.4, 6, 1);
    const plinthGeo = new THREE.CylinderGeometry(0.64, 0.72, 0.48, 8);
    const capitalGeo = new THREE.CylinderGeometry(0.74, 0.44, 0.44, 8);
    const bandGeo = new THREE.TorusGeometry(0.46, 0.055, 8, 24);
    bandGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < pillarCount; i += 1) {
      const ang = (i / pillarCount) * Math.PI * 2 + Math.PI / 6;
      const px = Math.cos(ang) * pillarRadius;
      const pz = Math.sin(ang) * pillarRadius;
      pillarPositions.push(new THREE.Vector3(px, pillarTopY, pz));

      const lod = new THREE.LOD();
      lod.position.set(px, 0.82, pz);

      const makePillarLevel = (shaftGeo, includeOrnament) => {
        const g = new THREE.Group();
        const plinth = new THREE.Mesh(plinthGeo, stoneMat);
        plinth.position.y = 0.24;
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        g.add(plinth);

        const shaft = new THREE.Mesh(shaftGeo, stoneMat);
        shaft.position.y = 2.65;
        shaft.castShadow = true;
        shaft.receiveShadow = true;
        shaft.userData.eligibleShadowCaster = true;
        shaft.userData.shadowPriority = 10;
        g.add(shaft);

        const capital = new THREE.Mesh(capitalGeo, stoneMat);
        capital.position.y = 5.05;
        capital.castShadow = true;
        capital.receiveShadow = true;
        g.add(capital);

        const abacus = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 1.18), stoneMat);
        abacus.position.y = 5.38;
        abacus.castShadow = true;
        abacus.receiveShadow = true;
        g.add(abacus);

        if (includeOrnament) {
          const band = new THREE.Mesh(bandGeo, runicGoldMat);
          band.position.y = 4.65;
          g.add(band);
        }
        return g;
      };

      lod.addLevel(makePillarLevel(colHighGeo, true), 0);
      lod.addLevel(makePillarLevel(colMedGeo, true), 26);
      lod.addLevel(makePillarLevel(colLowGeo, false), 52);

      this.culling?.registerLOD(lod, 2.5);
      sanctum.add(lod);
    }

    for (const [idxA, idxB] of [[0, 1], [2, 3], [4, 5]]) {
      const pA = pillarPositions[idxA];
      const pB = pillarPositions[idxB];
      const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
      const span = pA.distanceTo(pB);
      const archRadius = span * 0.5;
      const yaw = Math.atan2(-(pB.z - pA.z), pB.x - pA.x);

      const archGroup = new THREE.Group();
      archGroup.position.set(mid.x, mid.y + 0.12, mid.z);
      archGroup.rotation.y = yaw;

      const archMesh = new THREE.Mesh(new THREE.TorusGeometry(archRadius, 0.34, 12, 32, Math.PI), stoneMat);
      archMesh.castShadow = true;
      archMesh.receiveShadow = true;
      archMesh.userData.eligibleShadowCaster = true;
      archMesh.userData.shadowPriority = 9;
      archGroup.add(archMesh);

      const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.88, 0.82), stoneMat);
      keystone.position.set(0, archRadius + 0.04, 0);
      keystone.castShadow = true;
      archGroup.add(keystone);

      const crestRing = new THREE.Mesh(new THREE.TorusGeometry(archRadius + 0.33, 0.045, 8, 32, Math.PI * 0.88), runicGoldMat);
      crestRing.rotation.z = Math.PI * 0.06;
      archGroup.add(crestRing);

      sanctum.add(archGroup);
    }

    const astrolabe = new THREE.Group();
    astrolabe.name = 'ArcaneAstrolabe';
    astrolabe.position.set(0, 3.85, 0);

    const crystalGeo = new THREE.OctahedronGeometry(0.68, 1);
    crystalGeo.scale(0.85, 1.55, 0.85);
    const crystalMat = this.materials.getMaterial('arcane_core_crystal', () => new THREE.MeshPhysicalMaterial({
      name: 'ArcaneCoreCrystal',
      color: new THREE.Color('#38d7f5'),
      emissive: new THREE.Color('#0fbbe6'),
      emissiveIntensity: 1.55,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      iridescence: 0.85
    }), 'hero');

    this.coreCrystal = new THREE.Mesh(crystalGeo, crystalMat);
    this.coreCrystal.castShadow = true;
    this.coreCrystal.userData.eligibleShadowCaster = true;
    this.coreCrystal.userData.shadowPriority = 10;
    astrolabe.add(this.coreCrystal);

    const ringSpecs = [
      { r: 1.15, tube: 0.055, rot: [0.4, 0.2, 0] },
      { r: 1.48, tube: 0.05, rot: [-0.6, 0.8, 0.3] },
      { r: 1.82, tube: 0.045, rot: [0.9, -0.3, 0.7] }
    ];
    ringSpecs.forEach((spec, idx) => {
      const rMesh = new THREE.Mesh(new THREE.TorusGeometry(spec.r, spec.tube, 12, 48), runicGoldMat);
      rMesh.rotation.set(...spec.rot);
      rMesh.userData.spinAxis = idx;
      astrolabe.add(rMesh);
    });

    const wispGeo = new THREE.OctahedronGeometry(0.13, 0);
    const wispMat = this.materials.getMaterial('mana_wisp_mat', () => new THREE.MeshStandardMaterial({
      color: '#a8f6ff',
      emissive: '#28d8f5',
      emissiveIntensity: 1.9,
      roughness: 0.25
    }), 'hero');

    for (let i = 0; i < 4; i += 1) {
      const wisp = new THREE.Mesh(wispGeo, wispMat);
      wisp.userData.phase = (i / 4) * Math.PI * 2;
      wisp.userData.radius = 2.1 + (i % 2) * 0.42;
      this.orbitingWisps.push(wisp);
      astrolabe.add(wisp);
    }

    this.animatedAstrolabe = astrolabe;
    sanctum.add(astrolabe);

    this.lighting.addAccentLight({
      name: 'SanctumCoreLight',
      color: '#2adfff',
      intensity: 10.5,
      distance: 18,
      position: [0, 4.2, 0],
      pulseSpeed: 2.1,
      pulseAmount: 0.2
    });

    const brazierPositions = [
      [-6.5, 0.38, 3.0],
      [-4.9, 0.38, 5.4]
    ];
    const emberMat = this.materials.getMaterial('brazier_ember_mat', () => new THREE.MeshStandardMaterial({
      color: '#ffae42',
      emissive: '#ff6412',
      emissiveIntensity: 2.1,
      roughness: 0.38
    }), 'hero');

    brazierPositions.forEach((bp, idx) => {
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 1.05, 8), stoneMat);
      pedestal.position.set(bp[0], bp[1] + 0.52, bp[2]);
      pedestal.castShadow = true;
      pedestal.receiveShadow = true;
      pedestal.userData.eligibleShadowCaster = true;
      pedestal.userData.shadowPriority = 7;
      sanctum.add(pedestal);

      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.34, 0.36, 8), runicGoldMat);
      bowl.position.set(bp[0], bp[1] + 1.15, bp[2]);
      sanctum.add(bowl);

      const flameCore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 1), emberMat);
      flameCore.scale.set(1, 1.4, 1);
      flameCore.position.set(bp[0], bp[1] + 1.4, bp[2]);
      sanctum.add(flameCore);

      this.lighting.addAccentLight({
        name: `BrazierLight_${idx}`,
        color: '#ff9638',
        intensity: 6.0,
        distance: 11,
        position: [bp[0], bp[1] + 2.0, bp[2]],
        pulseSpeed: 5.5 + idx * 1.1,
        pulseAmount: 0.22
      });
    });

    this.root.add(sanctum);
  }

  _buildWizardHamletCottage() {
    const cx = COTTAGE_POS.x;
    const cz = COTTAGE_POS.z;
    const cy = sampleTerrainHeight(cx, cz);

    const cottage = new THREE.Group();
    cottage.name = 'WizardHamletCottage';
    cottage.position.set(cx, cy, cz);
    cottage.rotation.y = Math.atan2(-cx, -cz);

    const stoneSet = this.materials.getCarvedStoneSet(2, 1);
    const plasterSet = this.materials.getPlasterWallSet(3, 1);
    const barkSet = this.materials.getBarkSet(1, 3);
    const shingleSet = this.materials.getRoofShingleSet(4, 4);

    const stoneMat = this.materials.getMaterial('cottage_stone_mat', () => new THREE.MeshStandardMaterial({
      map: stoneSet.map,
      normalMap: stoneSet.normalMap,
      roughnessMap: stoneSet.roughnessMap,
      roughness: 0.88,
      metalness: 0.02
    }));

    const plasterMat = this.materials.getMaterial('cottage_plaster_mat', () => new THREE.MeshStandardMaterial({
      map: plasterSet.map,
      normalMap: plasterSet.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: plasterSet.roughnessMap,
      color: new THREE.Color('#d2c5ae'),
      roughness: 0.94,
      metalness: 0.0
    }));

    const timberMat = this.materials.getMaterial('cottage_timber_mat', () => new THREE.MeshStandardMaterial({
      map: barkSet.map,
      normalMap: barkSet.normalMap,
      roughnessMap: barkSet.roughnessMap,
      color: new THREE.Color('#5a3b24'),
      roughness: 0.88
    }));

    const roofMat = this.materials.getMaterial('cottage_roof_mat', () => new THREE.MeshStandardMaterial({
      map: shingleSet.map,
      normalMap: shingleSet.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: shingleSet.roughnessMap,
      roughness: 0.86,
      metalness: 0.04
    }));

    const warmWindowMat = this.materials.getMaterial('cottage_window_mat', () => new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffcf7a'),
      emissive: new THREE.Color('#ff9d28'),
      emissiveIntensity: 1.55,
      roughness: 0.3
    }), 'hero');

    const wallRadius = 3.45;
    const faceApothem = wallRadius * Math.cos(Math.PI / 8);

    const foundation = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.9, 2.2, 8), stoneMat);
    foundation.position.y = 0.25;
    foundation.rotation.y = Math.PI / 8;
    foundation.castShadow = true;
    foundation.receiveShadow = true;
    foundation.userData.eligibleShadowCaster = true;
    foundation.userData.shadowPriority = 9;
    cottage.add(foundation);

    const wallBody = new THREE.Mesh(new THREE.CylinderGeometry(wallRadius, wallRadius, 2.6, 8), plasterMat);
    wallBody.position.y = 2.65;
    wallBody.rotation.y = Math.PI / 8;
    wallBody.castShadow = true;
    wallBody.receiveShadow = true;
    wallBody.userData.eligibleShadowCaster = true;
    wallBody.userData.shadowPriority = 9;
    cottage.add(wallBody);

    for (const ringY of [1.4, 3.92]) {
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(3.58, 3.58, 0.18, 8), timberMat);
      trim.position.y = ringY;
      trim.rotation.y = Math.PI / 8;
      cottage.add(trim);
    }

    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 2.7, 6), timberMat);
      post.position.set(Math.sin(a) * (wallRadius + 0.02), 2.65, Math.cos(a) * (wallRadius + 0.02));
      post.castShadow = true;
      cottage.add(post);
    }

    const roofLower = new THREE.Mesh(new THREE.ConeGeometry(4.65, 1.95, 8, 1, false), roofMat);
    roofLower.position.y = 4.65;
    roofLower.rotation.y = Math.PI / 8;
    roofLower.castShadow = true;
    roofLower.receiveShadow = true;
    roofLower.userData.eligibleShadowCaster = true;
    roofLower.userData.shadowPriority = 9;
    cottage.add(roofLower);

    const roofSpire = new THREE.Mesh(new THREE.ConeGeometry(3.15, 3.0, 8), roofMat);
    roofSpire.position.y = 6.1;
    roofSpire.rotation.y = Math.PI / 8;
    roofSpire.castShadow = true;
    roofSpire.receiveShadow = true;
    roofSpire.userData.eligibleShadowCaster = true;
    roofSpire.userData.shadowPriority = 9;
    cottage.add(roofSpire);

    // Dormer roof accent & brass spire finial
    const dormerRoof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.9, 4), roofMat);
    dormerRoof.position.set(0, 5.2, 2.25);
    dormerRoof.rotation.y = Math.PI / 4;
    dormerRoof.rotation.x = 0.25;
    cottage.add(dormerRoof);

    const spireTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), this.materials.getRunicGoldMaterial());
    spireTip.scale.set(0.7, 1.8, 0.7);
    spireTip.position.y = 7.75;
    cottage.add(spireTip);

    // Chimney + cap
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 2.6, 6), stoneMat);
    chimney.position.set(-1.65, 5.4, -1.25);
    chimney.castShadow = true;
    cottage.add(chimney);

    const chimneyCap = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.16, 6), stoneMat);
    chimneyCap.position.set(-1.65, 6.72, -1.25);
    cottage.add(chimneyCap);

    // Entrance door, timber porch canopy, and grounded stone stairs
    const doorZ = faceApothem + 0.08;
    const doorGroup = new THREE.Group();
    doorGroup.position.set(0, 1.35, doorZ);

    const doorPanel = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.16, 16), timberMat);
    doorPanel.rotation.x = Math.PI / 2;
    doorPanel.scale.set(1, 1, 1.45);
    doorPanel.position.y = 0.85;
    doorGroup.add(doorPanel);

    const doorBase = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.3, 0.16), timberMat);
    doorBase.position.y = 0.52;
    doorGroup.add(doorBase);

    const doorArch = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.13, 8, 18, Math.PI), stoneMat);
    doorArch.position.set(0, 1.15, 0.06);
    doorGroup.add(doorArch);

    // Pitched timber porch canopy above entrance
    const porchRoof = new THREE.Mesh(new THREE.ConeGeometry(1.38, 0.72, 4), roofMat);
    porchRoof.position.set(0, 2.52, 0.55);
    porchRoof.rotation.y = Math.PI / 4;
    porchRoof.castShadow = true;
    doorGroup.add(porchRoof);

    const bracketArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.75), timberMat);
    bracketArm.position.set(0.98, 2.05, 0.35);
    doorGroup.add(bracketArm);

    const lanternGlass = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), warmWindowMat);
    lanternGlass.position.set(0.98, 1.82, 0.68);
    doorGroup.add(lanternGlass);

    const stoop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.4, 1.15), stoneMat);
    stoop.position.set(0, -0.58, 0.52);
    stoop.receiveShadow = true;
    stoop.castShadow = true;
    doorGroup.add(stoop);

    const lowerStep = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.9, 1.65), stoneMat);
    lowerStep.position.set(0, -0.95, 0.72);
    lowerStep.receiveShadow = true;
    doorGroup.add(lowerStep);

    cottage.add(doorGroup);

    // Mullioned circular windows + wooden flower sill boxes
    const blossomMat = this.materials.getMaterial('cottage_flower_box_mat', () => new THREE.MeshStandardMaterial({
      color: '#e878a8',
      roughness: 0.75
    }));
    const foliageMat = this.materials.getMaterial('cottage_box_leaf_mat', () => new THREE.MeshStandardMaterial({
      color: '#3f8438',
      roughness: 0.82
    }));

    const windowFaceIndices = [1, 2, 6, 7];
    windowFaceIndices.forEach((faceIdx) => {
      const wa = faceIdx * (Math.PI / 4);
      const winGroup = new THREE.Group();
      const dist = faceApothem + 0.08;
      winGroup.position.set(Math.sin(wa) * dist, 2.65, Math.cos(wa) * dist);
      winGroup.rotation.y = wa;

      const pane = new THREE.Mesh(new THREE.CircleGeometry(0.46, 16), warmWindowMat);
      winGroup.add(pane);

      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.09, 8, 20), timberMat);
      frame.position.z = 0.02;
      winGroup.add(frame);

      const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.94, 0.06), timberMat);
      mullionV.position.z = 0.03;
      winGroup.add(mullionV);

      const mullionH = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.06, 0.06), timberMat);
      mullionH.position.z = 0.03;
      winGroup.add(mullionH);

      // Wooden flower box beneath sill
      const sillBox = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.22, 0.28), timberMat);
      sillBox.position.set(0, -0.62, 0.12);
      winGroup.add(sillBox);

      const boxLeaves = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), foliageMat);
      boxLeaves.scale.set(1.6, 0.65, 0.8);
      boxLeaves.position.set(0, -0.46, 0.14);
      winGroup.add(boxLeaves);

      for (const fx of [-0.24, 0, 0.24]) {
        const flower = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), blossomMat);
        flower.position.set(fx, -0.36, 0.18);
        winGroup.add(flower);
      }

      cottage.add(winGroup);
    });

    // Cottage porch bench & stacked firewood logs on face #7 side
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.48), timberMat);
    benchSeat.position.set(-2.2, 1.35, 3.0);
    benchSeat.rotation.y = -0.35;
    cottage.add(benchSeat);

    const logGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.72, 6);
    logGeo.rotateZ(Math.PI / 2);
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 3 - row; col += 1) {
        const log = new THREE.Mesh(logGeo, timberMat);
        log.position.set(2.35 + col * 0.23 + row * 0.11, 1.15 + row * 0.18, 2.75);
        log.rotation.y = 0.5;
        cottage.add(log);
      }
    }

    const forward = new THREE.Vector3(Math.sin(cottage.rotation.y), 0, Math.cos(cottage.rotation.y));
    this.lighting.addAccentLight({
      name: 'CottageLanternLight',
      color: '#ffab4c',
      intensity: 2.6,
      distance: 10,
      position: [cx + forward.x * 4.4, cy + 3.0, cz + forward.z * 4.4],
      pulseSpeed: 3.1,
      pulseAmount: 0.14
    });

    this.root.add(cottage);
  }

  _buildCliffOutcropsAndBoulders() {
    const rockSet = this.materials.getNaturalRockSet(1, 1);
    const boulderMat = this.materials.getMaterial('meadow_natural_boulder_mat', () => new THREE.MeshStandardMaterial({
      name: 'MeadowNaturalBoulder',
      map: rockSet.map,
      normalMap: rockSet.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: rockSet.roughnessMap,
      aoMap: rockSet.aoMap,
      roughness: 0.86,
      metalness: 0.02,
      vertexColors: true
    }));

    const contactMat = this.materials.getContactShadowMaterial();
    const contactGeo = new THREE.PlaneGeometry(3.2, 3.2);
    contactGeo.rotateX(-Math.PI / 2);

    const spots = [
      [-11.5, 4.0, 1.4],
      [14.2, 11.8, 1.65],
      [-7.2, -16.5, 1.35],
      [28.5, 1.5, 2.05],
      [-26.5, 8.2, 1.9],
      [1.8, 22.5, 1.5],
      [-17.8, -19.5, 1.85],
      [23.5, -26.0, 2.2]
    ];

    spots.forEach(([x, z, r], i) => {
      const y = sampleTerrainHeight(x, z) + r * 0.16;
      const lod = new THREE.LOD();
      lod.position.set(x, y, z);
      lod.rotation.y = i * 1.91;

      const highGroup = new THREE.Group();
      const high = new THREE.Mesh(createSculptedBoulderGeometry(i * 7.3, 2, r), boulderMat);
      high.castShadow = true;
      high.receiveShadow = true;
      high.userData.eligibleShadowCaster = true;
      high.userData.shadowPriority = 6;
      highGroup.add(high);

      const decal = new THREE.Mesh(contactGeo, contactMat);
      decal.scale.setScalar(r * 0.9);
      decal.position.y = -r * 0.14;
      decal.userData.neverCastShadow = true;
      decal.userData.excludeFromAO = true;
      highGroup.add(decal);

      const low = new THREE.Mesh(createSculptedBoulderGeometry(i * 7.3, 1, r), boulderMat);
      low.receiveShadow = true;

      lod.addLevel(highGroup, 0);
      lod.addLevel(low, 32);
      this.culling?.registerLOD(lod, 2.0);
      this.root.add(lod);
    });

    // Dramatic sculpted rocky cliff outcrops framing the northern and western valley horizon
    const cliffConfigs = [
      { x: -16, z: -42, w: 15, h: 9.5, d: 10, rotY: 0.35 },
      { x: 6, z: -44, w: 18, h: 11.2, d: 11, rotY: -0.2 },
      { x: 26, z: -38, w: 14, h: 8.8, d: 9, rotY: -0.75 },
      { x: -40, z: -12, w: 13, h: 9.0, d: 12, rotY: 1.2 },
      { x: -38, z: 16, w: 14, h: 8.2, d: 10, rotY: 0.85 },
      { x: 38, z: 22, w: 15, h: 8.6, d: 11, rotY: -0.9 }
    ];

    cliffConfigs.forEach((c, idx) => {
      const cy = sampleTerrainHeight(c.x, c.z) - 0.8;
      const cliffGeo = createCliffOutcropGeometry(idx * 11.7, c.w, c.h, c.d);
      const cliff = new THREE.Mesh(cliffGeo, boulderMat);
      cliff.name = `ValleyCliff_${idx}`;
      cliff.position.set(c.x, cy, c.z);
      cliff.rotation.y = c.rotY;
      cliff.castShadow = false;
      cliff.receiveShadow = true;
      cliff.userData.neverCastShadow = true;
      this.culling?.registerCullable(cliff, {
        center: [c.x, cy + c.h * 0.35, c.z],
        radius: Math.max(c.w, c.h, c.d) * 0.75,
        maxDistance: 150
      });
      this.root.add(cliff);
    });
  }

  _buildArcaneParticles() {
    const count = this._maxParticles;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const scales = new Float32Array(count);
    const colors = new Float32Array(count * 3);

    const cyan = new THREE.Color('#42f2ff');
    const gold = new THREE.Color('#ffd166');

    for (let i = 0; i < count; i += 1) {
      const isSanctumMote = i % 3 !== 0;
      const radius = isSanctumMote ? 1.2 + hash(i, 41.3) * 8.5 : 8.0 + hash(i, 47.9) * 26.0;
      const angle = hash(i, 53.1) * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const baseY = sampleTerrainHeight(x, z);

      positions[i * 3] = x;
      positions[i * 3 + 1] = baseY + 0.6 + hash(i, 59.7) * (isSanctumMote ? 6.5 : 3.2);
      positions[i * 3 + 2] = z;

      phases[i] = hash(i, 61.4) * Math.PI * 2;
      scales[i] = 0.6 + hash(i, 67.2) * 1.15;

      const c = isSanctumMote ? cyan : gold;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.ShaderMaterial({
      name: 'ArcaneMotesShader',
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this._particleUniforms,
      vertexShader: /* glsl */ `
        attribute float aPhase;
        attribute float aScale;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform vec2 uWind;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec3 pos = position;
          pos.y += mod(uTime * 0.35 + aPhase, 3.2) - 1.4;
          pos.x += sin(uTime * 0.85 + aPhase) * 0.45 + sin(uTime * 0.25 + aPhase) * uWind.x * 0.6;
          pos.z += cos(uTime * 0.72 + aPhase * 1.3) * 0.45 + cos(uTime * 0.25 + aPhase) * uWind.y * 0.6;

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = (20.0 * aScale * uPixelRatio) / max(1.0, -mvPosition.z);

          vColor = aColor;
          vAlpha = 0.4 + 0.5 * sin(uTime * 2.2 + aPhase * 3.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float dist = length(gl_PointCoord - vec2(0.5));
          float glow = smoothstep(0.5, 0.05, dist);
          gl_FragColor = vec4(vColor * 1.25, glow * clamp(vAlpha, 0.12, 0.85));
        }
      `
    });

    this.particleSystem = new THREE.Points(geo, mat);
    this.particleSystem.name = 'EnvironmentalArcaneMotes';
    this.particleSystem.userData.excludeFromAO = true;
    this.particleSystem.userData.neverCastShadow = true;
    this.root.add(this.particleSystem);
  }

  applyProfile(profile, gpuTier, pixelRatio = 1) {
    const env = profile.environment;
    this.vegetation.applyProfile(profile, gpuTier);
    this.envRenderer.setWaterQuality(env.waterQuality ?? 2);

    if (this.particleSystem) {
      const cap = Math.min(this._maxParticles, gpuTier?.maxParticles ?? env.particleCount, env.particleCount);
      this.particleSystem.geometry.setDrawRange(0, cap);
      this._particleUniforms.uPixelRatio.value = pixelRatio;
    }
  }

  update(elapsedTime, camera, weatherState) {
    this.vegetation.update(elapsedTime, weatherState);
    this._particleUniforms.uTime.value = elapsedTime;
    if (weatherState) {
      this._particleUniforms.uWind.value.copy(weatherState.windDirection).multiplyScalar(weatherState.windSpeed);
    }

    if (this.animatedAstrolabe) {
      this.animatedAstrolabe.position.y = 3.85 + Math.sin(elapsedTime * 1.4) * 0.22;
      for (const child of this.animatedAstrolabe.children) {
        if (child === this.coreCrystal) {
          child.rotation.y = elapsedTime * 0.55;
        } else if (child.userData.spinAxis === 0) {
          child.rotation.x += 0.008;
          child.rotation.y += 0.006;
        } else if (child.userData.spinAxis === 1) {
          child.rotation.y -= 0.009;
          child.rotation.z += 0.005;
        } else if (child.userData.spinAxis === 2) {
          child.rotation.x -= 0.005;
          child.rotation.z -= 0.008;
        }
      }

      for (const wisp of this.orbitingWisps) {
        const a = elapsedTime * 1.15 + wisp.userData.phase;
        const r = wisp.userData.radius;
        wisp.position.set(
          Math.cos(a) * r,
          Math.sin(elapsedTime * 2.2 + wisp.userData.phase) * 0.55,
          Math.sin(a) * r
        );
      }
    }

    for (const r of this.floatingRunes) {
      r.mesh.position.y = r.baseY + Math.sin(elapsedTime * 2.1 + r.phase) * 0.065;
      r.mesh.rotation.y = elapsedTime * 0.9 + r.phase;
    }

    this.culling?.update(camera);
  }

  sampleCinematicCamera(normalizedT, outPos, outTarget) {
    const t = ((normalizedT % 1) + 1) % 1;
    this.cinematicCurve.getPointAt(t, outPos);
    this.lookAtCurve.getPointAt(t, outTarget);
  }
}

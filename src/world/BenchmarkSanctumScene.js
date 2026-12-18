import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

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

// Landmark coordinates (kept strictly separated so nothing overhangs the pond)
const POND_CENTER = Object.freeze({ x: 15.8, z: -13.2, radiusX: 11.4, radiusZ: 9.4, waterY: -0.38 });
const COTTAGE_POS = Object.freeze({ x: -14.8, z: 10.6 });

/**
 * Deterministic heightfield for the Arcane Meadow Sanctum benchmark scene.
 */
export function sampleTerrainHeight(x, z) {
  const distCenter = Math.hypot(x, z);
  const baseHills = (fbm(x * 0.032 + 4.1, z * 0.032 - 2.3) - 0.45) * 4.2;
  const microRoll = (fbm(x * 0.09, z * 0.09) - 0.5) * 0.55;

  // Outer valley rim rises smoothly beyond 32m
  const rim = smoothstep(32, 68, distCenter) * 9.8;
  let h = baseHills + microRoll + rim;

  // Flatten central Arcane Sanctum plaza at (0, 0) with wide solid margin
  const sanctumBlend = 1.0 - smoothstep(8.2, 13.8, distCenter);
  h = h * (1.0 - sanctumBlend) + 0.35 * sanctumBlend;

  // Carve Arcane Pond basin safely clear of the sanctum foundation
  const pondDist = Math.hypot(
    (x - POND_CENTER.x) / (POND_CENTER.radiusX + 1.2),
    (z - POND_CENTER.z) / (POND_CENTER.radiusZ + 1.2)
  );
  const pondCarve = 1.0 - smoothstep(0.45, 1.02, pondDist);
  h = h * (1.0 - pondCarve) + (-1.9) * pondCarve;

  // Level terraced knoll for Wizard's Hamlet Cottage
  const cottageDist = Math.hypot(x - COTTAGE_POS.x, z - COTTAGE_POS.z);
  const cottageBlend = 1.0 - smoothstep(5.0, 10.0, cottageDist);
  h = h * (1.0 - cottageBlend) + 1.1 * cottageBlend;

  return h;
}

function createTaperedBranchGeometry(points, startRadius, endRadius, tubularSegments = 16, radialSegments = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const vertex = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i += 1) {
    const u = i / tubularSegments;
    const P = curve.getPointAt(u);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const radius = startRadius + (endRadius - startRadius) * u;

    for (let j = 0; j <= radialSegments; j += 1) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);

      normal.x = cos * N.x + sin * B.x;
      normal.y = cos * N.y + sin * B.y;
      normal.z = cos * N.z + sin * B.z;
      normal.normalize();

      const flare = u < 0.2 ? 1.0 + Math.sin(v * 5.0) * 0.22 * (1.0 - u / 0.2) : 1.0;
      const r = radius * flare;

      vertex.x = P.x + r * normal.x;
      vertex.y = P.y + r * normal.y;
      vertex.z = P.z + r * normal.z;

      positions.push(vertex.x, vertex.y, vertex.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(j / radialSegments, u * 3.0);
    }
  }

  for (let j = 1; j <= tubularSegments; j += 1) {
    for (let i = 1; i <= radialSegments; i += 1) {
      const a = (radialSegments + 1) * (j - 1) + (i - 1);
      const b = (radialSegments + 1) * j + (i - 1);
      const c = (radialSegments + 1) * j + i;
      const d = (radialSegments + 1) * (j - 1) + i;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Organic weathered boulder geometry with vertex-colored mossy top shading and smooth normals.
 */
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

/**
 * Organically lumpy leafy foliage cluster with smooth normals, canopy AO & sunlit tip gradient.
 */
function createLeafyCanopyCluster(radius, detail, seed, darkHex, midHex, tipHex) {
  let geo = new THREE.IcosahedronGeometry(radius, detail);
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo, 1e-4);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const lump = fbm(x * 1.1 + seed, z * 1.1 + y * 0.9 - seed);
    const ruffle = Math.sin(x * 3.8 + seed) * Math.cos(z * 3.5 - seed) * 0.055;
    const scale = 0.84 + lump * 0.34 + ruffle;
    pos.setXYZ(i, x * scale, y * scale * 0.86, z * scale);
  }
  geo.computeVertexNormals();

  const colors = new Float32Array(pos.count * 3);
  const darkCol = new THREE.Color(darkHex);
  const midCol = new THREE.Color(midHex);
  const tipCol = new THREE.Color(tipHex);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const yNorm = Math.max(0, Math.min(1, (pos.getY(i) / (radius * 0.9) + 1) * 0.5));
    const n = fbm(pos.getX(i) * 1.4 + seed, pos.getZ(i) * 1.4 - seed);
    if (yNorm < 0.5) {
      tmp.copy(darkCol).lerp(midCol, yNorm * 2.0);
    } else {
      tmp.copy(midCol).lerp(tipCol, (yNorm - 0.5) * 2.0);
    }
    tmp.multiplyScalar(0.84 + n * 0.28);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * 4-blade fanned curved grass tuft cluster with root-to-tip shading gradient.
 * Renders 4× denser lush meadow coverage per instanced draw call.
 */
function createGrassTuftGeometry() {
  const bladeConfigs = [
    { ox: -0.06, oz: -0.04, yaw: 0.2, height: 0.72, bend: 0.19, width: 0.052 },
    { ox: 0.08, oz: -0.02, yaw: 2.1, height: 0.58, bend: 0.16, width: 0.048 },
    { ox: -0.02, oz: 0.08, yaw: 3.9, height: 0.65, bend: 0.21, width: 0.05 },
    { ox: 0.04, oz: 0.06, yaw: 5.2, height: 0.48, bend: 0.14, width: 0.044 }
  ];

  const segments = 3;
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  const rootCol = new THREE.Color('#2a5923');
  const tipCol = new THREE.Color('#84c852');
  const tmp = new THREE.Color();

  let baseVert = 0;
  for (const b of bladeConfigs) {
    const cosY = Math.cos(b.yaw);
    const sinY = Math.sin(b.yaw);

    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const w = b.width * (1.0 - t * 0.94);
      const y = t * b.height;
      const zCurve = t * t * b.bend;

      const lx0 = -w;
      const lx1 = w;
      const wx0 = b.ox + lx0 * cosY - zCurve * sinY;
      const wz0 = b.oz + lx0 * sinY + zCurve * cosY;
      const wx1 = b.ox + lx1 * cosY - zCurve * sinY;
      const wz1 = b.oz + lx1 * sinY + zCurve * cosY;

      positions.push(wx0, y, wz0, wx1, y, wz1);
      const nx = -sinY * 0.85;
      const nz = cosY * 0.85;
      normals.push(nx, 0.52, nz, nx, 0.52, nz);
      uvs.push(0, t, 1, t);

      tmp.copy(rootCol).lerp(tipCol, Math.pow(t, 0.85));
      colors.push(tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b);

      if (i < segments) {
        const v0 = baseVert + i * 2;
        indices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
    baseVert += (segments + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Cupped 5-petal wildflower blossom geometry (no flat diamond squares).
 */
function createWildflowerHeadGeometry() {
  const positions = [];
  const normals = [];
  const indices = [];
  const petals = 5;
  const rInner = 0.032;
  const rOuter = 0.125;

  // Center disc apex
  positions.push(0, 0.02, 0);
  normals.push(0, 1, 0);

  let idx = 1;
  for (let i = 0; i < petals; i += 1) {
    const a = (i / petals) * Math.PI * 2;
    const aL = a - 0.36;
    const aR = a + 0.36;

    positions.push(Math.cos(aL) * rInner, 0.01, Math.sin(aL) * rInner);
    positions.push(Math.cos(a) * rOuter, 0.055, Math.sin(a) * rOuter);
    positions.push(Math.cos(aR) * rInner, 0.01, Math.sin(aR) * rInner);

    normals.push(0, 1, 0, 0, 0.9, 0.2, 0, 1, 0);
    indices.push(0, idx, idx + 1, 0, idx + 1, idx + 2);
    idx += 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Milestone 1 Benchmark Environment: "Arcane Meadow Sanctum"
 */
export class BenchmarkSanctumScene {
  /**
   * @param {{
   *   scene: THREE.Scene,
   *   materialLibrary: import('../engine/renderer/MaterialLibrary.js').MaterialLibrary,
   *   lightingManager: import('../engine/renderer/LightingManager.js').LightingManager,
   *   environmentRenderer: import('../engine/renderer/EnvironmentRenderer.js').EnvironmentRenderer,
   *   resourceManager: import('../engine/renderer/GPUResourceManager.js').GPUResourceManager
   * }} deps
   */
  constructor(deps) {
    this.scene = deps.scene;
    this.materials = deps.materialLibrary;
    this.lighting = deps.lightingManager;
    this.envRenderer = deps.environmentRenderer;
    this.resourceManager = deps.resourceManager;

    this.root = new THREE.Group();
    this.root.name = 'ArcaneMeadowSanctum';
    this.scene.add(this.root);

    this.lodObjects = [];
    this.animatedAstrolabe = null;
    this.coreCrystal = null;
    this.orbitingWisps = [];
    this.grassMesh = null;
    this.flowerMesh = null;
    this.particleSystem = null;

    this._grassShaderUniforms = { uTime: { value: 0 } };
    this._foliageShaderUniforms = { uTime: { value: 0 } };
    this._particleUniforms = { uTime: { value: 0 }, uPixelRatio: { value: 1 } };
    this._maxGrass = 10000;
    this._maxFlowers = 900;
    this._maxParticles = 720;

    // Sweeping unobstructed showcase loop framing sanctum, pond, and wizard cottage cleanly
    this.cinematicCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(21.5, 7.2, 16.5),
        new THREE.Vector3(25.0, 5.4, -2.5),
        new THREE.Vector3(20.5, 6.6, -21.5),
        new THREE.Vector3(-1.5, 7.6, -21.0),
        new THREE.Vector3(-19.0, 6.4, -8.5),
        new THREE.Vector3(-22.5, 5.8, 17.0),
        new THREE.Vector3(-5.5, 5.4, 19.5),
        new THREE.Vector3(10.5, 6.2, 20.5)
      ],
      true
    );

    this.lookAtCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 3.0, 0),
        new THREE.Vector3(6.5, 1.5, -6.5),
        new THREE.Vector3(7.0, 1.8, -5.0),
        new THREE.Vector3(0, 3.1, 0),
        new THREE.Vector3(-7.0, 2.7, 5.0),
        new THREE.Vector3(-11.5, 3.0, 8.2),
        new THREE.Vector3(-2.5, 3.0, 1.5),
        new THREE.Vector3(0, 3.0, 0)
      ],
      true
    );
  }

  build() {
    this._buildTerrain();
    this._buildPondAndSteppingStones();
    this._buildArcaneSanctum();
    this._buildWizardHamletCottage();
    this._buildAncientTrees();
    this._buildPerimeterBoulders();
    this._buildMeadowGrassAndFlowers();
    this._buildArcaneParticles();

    this.resourceManager.trackObjectTree(this.root, 'environment');
  }

  _buildTerrain() {
    const size = 148;
    const segs = 152;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const meadowCol = new THREE.Color('#6ca84c');
    const lushCol = new THREE.Color('#47863d');
    const pathCol = new THREE.Color('#a49272');
    const sandCol = new THREE.Color('#c9b58a');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = sampleTerrainHeight(x, z);
      pos.setY(i, y);

      const n = fbm(x * 0.08 + 9.2, z * 0.08 - 4.7);
      tmp.copy(meadowCol).lerp(lushCol, smoothstep(0.32, 0.72, n));

      // Sandy pebble bank around Arcane Pond
      const pondDist = Math.hypot(
        (x - POND_CENTER.x) / (POND_CENTER.radiusX + 1.2),
        (z - POND_CENTER.z) / (POND_CENTER.radiusZ + 1.2)
      );
      const shoreWeight = 1.0 - smoothstep(0.76, 1.12, pondDist);
      tmp.lerp(sandCol, shoreWeight * 0.92);

      // Curved worn dirt/stone path from cottage to sanctum plaza
      const dx = COTTAGE_POS.x;
      const dz = COTTAGE_POS.z;
      const pathT = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz)));
      const px = dx * pathT;
      const pz = dz * pathT;
      const distPath = Math.hypot(x - px, z - pz);
      const pathWeight = 1.0 - smoothstep(1.25, 3.0, distPath);
      tmp.lerp(pathCol, pathWeight * 0.74);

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

  _buildPondAndSteppingStones() {
    this.envRenderer.createArcaneWater({
      center: [POND_CENTER.x, POND_CENTER.waterY, POND_CENTER.z],
      radiusX: POND_CENTER.radiusX,
      radiusZ: POND_CENTER.radiusZ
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

    // Organic mossy shoreline boulders
    const shoreBoulders = [];
    const stoneCount = 14;
    for (let i = 0; i < stoneCount; i += 1) {
      const angle = (i / stoneCount) * Math.PI * 2 + 0.15;
      const rx = POND_CENTER.radiusX * (0.9 + (hash(i, 3.1) - 0.5) * 0.2);
      const rz = POND_CENTER.radiusZ * (0.9 + (hash(i, 7.4) - 0.5) * 0.2);
      const x = POND_CENTER.x + Math.cos(angle) * rx;
      const z = POND_CENTER.z + Math.sin(angle) * rz;
      const y = sampleTerrainHeight(x, z) + 0.08;
      const r = 0.65 + hash(i, 1.9) * 0.52;
      shoreBoulders.push({ x, z, r: r * 1.35 + 0.45 });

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

    // Instanced shoreline cattail reeds for rich water-edge framing (never overlapping rocks)
    const reedGeo = new THREE.CylinderGeometry(0.02, 0.036, 1.35, 5);
    reedGeo.translate(0, 0.675, 0);
    const reedMat = this.materials.getMaterial('shore_reed_mat', () => new THREE.MeshStandardMaterial({
      name: 'ShoreReeds',
      color: '#4e7e37',
      roughness: 0.88
    }));
    const reedCount = 180;
    const reeds = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
    reeds.name = 'PondShoreReeds';
    reeds.userData.neverCastShadow = true;
    reeds.userData.excludeFromAO = true;
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < reedCount * 2 && placed < reedCount; i += 1) {
      const a = hash(i, 12.7) * Math.PI * 2;
      const band = 0.92 + hash(i, 4.1) * 0.18;
      const x = POND_CENTER.x + Math.cos(a) * POND_CENTER.radiusX * band;
      const z = POND_CENTER.z + Math.sin(a) * POND_CENTER.radiusZ * band;
      const y = sampleTerrainHeight(x, z);
      if (y < POND_CENTER.waterY - 0.45 || y > POND_CENTER.waterY + 0.75) continue;
      if (shoreBoulders.some((b) => Math.hypot(x - b.x, z - b.z) < b.r)) continue;
      dummy.position.set(x, y - 0.08, z);
      dummy.rotation.set(
        (hash(i, 2.3) - 0.5) * 0.22,
        hash(i, 8.9) * Math.PI * 2,
        (hash(i, 5.1) - 0.5) * 0.22
      );
      const s = 0.72 + hash(i, 6.4) * 0.7;
      dummy.scale.set(1, s, 1);
      dummy.updateMatrix();
      reeds.setMatrixAt(placed, dummy.matrix);
      placed += 1;
    }
    reeds.count = placed;
    reeds.instanceMatrix.needsUpdate = true;
    this.root.add(reeds);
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

    // Deep retaining masonry skirt so dais is 100% anchored into the terrain from every angle
    const anchorSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(7.85, 8.35, 2.2, 8),
      stoneMat
    );
    anchorSkirt.position.y = -1.1;
    anchorSkirt.receiveShadow = true;
    sanctum.add(anchorSkirt);

    // 3 tiered octagonal stone dais platforms
    const tiers = [
      { rTop: 7.4, rBot: 7.85, h: 0.44, y: 0.22 },
      { rTop: 5.9, rBot: 6.25, h: 0.4, y: 0.62 },
      { rTop: 4.2, rBot: 4.5, h: 0.36, y: 1.0 }
    ];
    tiers.forEach((t, idx) => {
      const tierGeo = new THREE.CylinderGeometry(t.rTop, t.rBot, t.h, 8);
      const tierMesh = new THREE.Mesh(tierGeo, stoneMat);
      tierMesh.position.y = t.y;
      tierMesh.receiveShadow = true;
      tierMesh.castShadow = true;
      tierMesh.userData.eligibleShadowCaster = true;
      tierMesh.userData.shadowPriority = 9 - idx;
      sanctum.add(tierMesh);
    });

    // Inlaid runic brass ring on upper dais
    const inlayGeo = new THREE.TorusGeometry(3.45, 0.085, 10, 48);
    inlayGeo.rotateX(Math.PI / 2);
    const inlayRing = new THREE.Mesh(inlayGeo, runicGoldMat);
    inlayRing.position.y = 1.19;
    inlayRing.receiveShadow = true;
    sanctum.add(inlayRing);

    // Central carved altar pedestal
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

    // 6 Fluted Stone Pillars seated cleanly on tier-2 dais (y = 0.82)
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

      this.lodObjects.push(lod);
      sanctum.add(lod);
    }

    // Exact mathematically seated stone arches spanning pillar pairs (0-1, 2-3, 4-5)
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

      const archMesh = new THREE.Mesh(
        new THREE.TorusGeometry(archRadius, 0.34, 12, 32, Math.PI),
        stoneMat
      );
      archMesh.castShadow = true;
      archMesh.receiveShadow = true;
      archMesh.userData.eligibleShadowCaster = true;
      archMesh.userData.shadowPriority = 9;
      archGroup.add(archMesh);

      // Decorative keystone & seamless golden arch rib
      const keystone = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.88, 0.82),
        stoneMat
      );
      keystone.position.set(0, archRadius + 0.04, 0);
      keystone.castShadow = true;
      archGroup.add(keystone);

      const crestRing = new THREE.Mesh(
        new THREE.TorusGeometry(archRadius + 0.33, 0.045, 8, 32, Math.PI * 0.88),
        runicGoldMat
      );
      crestRing.rotation.z = Math.PI * 0.06;
      archGroup.add(crestRing);

      sanctum.add(archGroup);
    }

    // Levitating Arcane Astrolabe & Glowing Crystal Core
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
      const rGeo = new THREE.TorusGeometry(spec.r, spec.tube, 12, 48);
      const rMesh = new THREE.Mesh(rGeo, runicGoldMat);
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
      distance: 17,
      position: [0, 4.2, 0],
      pulseSpeed: 2.1,
      pulseAmount: 0.2
    });

    // Twin Carved Stone Fire Braziers flanking the cottage path approach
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
    // Orient flat octagonal face #0 (+Z) toward the Arcane Sanctum at (0,0)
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

    // Deep stone plinth so cottage sits solidly in the knoll
    const wallRadius = 3.45;
    const faceApothem = wallRadius * Math.cos(Math.PI / 8); // ~3.187m

    const foundation = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.9, 2.2, 8), stoneMat);
    foundation.position.y = 0.25;
    foundation.rotation.y = Math.PI / 8; // Align flat faces with multiples of π/4 (front = +Z)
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

    // Timber belt course & cornice trim rings
    for (const ringY of [1.4, 3.92]) {
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(3.58, 3.58, 0.18, 8), timberMat);
      trim.position.y = ringY;
      trim.rotation.y = Math.PI / 8;
      cottage.add(trim);
    }

    // 8 exposed timber corner posts seated cleanly on vertices
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 2.7, 6), timberMat);
      post.position.set(Math.sin(a) * (wallRadius + 0.02), 2.65, Math.cos(a) * (wallRadius + 0.02));
      post.castShadow = true;
      cottage.add(post);
    }

    // Curved overhanging wizard roof + spire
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

    const spireTip = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      this.materials.getRunicGoldMaterial()
    );
    spireTip.scale.set(0.7, 1.8, 0.7);
    spireTip.position.y = 7.75;
    cottage.add(spireTip);

    // Stone chimney
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 2.6, 6), stoneMat);
    chimney.position.set(-1.65, 5.4, -1.25);
    chimney.castShadow = true;
    cottage.add(chimney);

    // Arched oak entrance door seated OUTSIDE flat face #0 (+Z)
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

    // Hanging porch lantern bracket (well clear of wall plaster)
    const bracketArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.75), timberMat);
    bracketArm.position.set(0.98, 2.05, 0.35);
    doorGroup.add(bracketArm);

    const lanternGlass = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), warmWindowMat);
    lanternGlass.position.set(0.98, 1.82, 0.68);
    doorGroup.add(lanternGlass);

    // Solid stone foundation stoop stairs grounded into the cottage knoll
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

    // Mullioned glowing circular wizard windows mounted OUTSIDE flat wall faces #1, #2, #6, #7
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

      cottage.add(winGroup);
    });

    // Warm soft lantern accent light placed well in front of the stoop (no wall blowout!)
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

  _buildAncientTrees() {
    const barkSet = this.materials.getBarkSet(2, 4);
    const barkMat = this.materials.getMaterial('ancient_bark_mat', () => new THREE.MeshStandardMaterial({
      name: 'AncientOakBark',
      map: barkSet.map,
      normalMap: barkSet.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: barkSet.roughnessMap,
      roughness: 0.92
    }));

    const foliageMat = this.materials.getMaterial('sunlit_foliage_mat', () => {
      const mat = new THREE.MeshStandardMaterial({
        name: 'SunlitCanopyFoliage',
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.0
      });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = this._foliageShaderUniforms.uTime;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
             uniform float uTime;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             float sway = sin(uTime * 1.45 + position.x * 1.3 + position.z * 1.1) * 0.06;
             transformed.x += sway * max(0.0, position.y * 0.5 + 0.5);`
          );
      };
      return mat;
    });

    const treeLocations = [
      { x: -15.5, z: -16.5, scale: 1.18, gold: false },
      { x: 29.8, z: 10.5, scale: 1.22, gold: true },
      { x: -26.5, z: -2.0, scale: 1.1, gold: false },
      { x: 12.2, z: 24.5, scale: 1.18, gold: false },
      { x: 28.5, z: -19.5, scale: 1.25, gold: true },
      { x: -19.5, z: 23.0, scale: 1.12, gold: false },
      { x: -4.2, z: -26.5, scale: 1.15, gold: true },
      { x: 31.2, z: -6.5, scale: 1.18, gold: false }
    ];

    treeLocations.forEach((loc, idx) => {
      const y = sampleTerrainHeight(loc.x, loc.z) - 0.18;
      const lod = new THREE.LOD();
      lod.position.set(loc.x, y, loc.z);
      lod.rotation.y = idx * 1.17;
      lod.scale.setScalar(loc.scale);

      const darkHex = loc.gold ? '#425d22' : '#254a24';
      const midHex = loc.gold ? '#6b9436' : '#3d7d38';
      const tipHex = loc.gold ? '#b7c64d' : '#74b54a';

      const makeTree = (detailLevel) => {
        const treeGroup = new THREE.Group();
        const radialSeg = detailLevel === 0 ? 8 : detailLevel === 1 ? 6 : 5;
        const tubSeg = detailLevel === 0 ? 14 : 8;

        const trunkPoints = [
          new THREE.Vector3(0, -0.25, 0),
          new THREE.Vector3(0.18, 1.4, 0.12),
          new THREE.Vector3(-0.15, 2.9, -0.08),
          new THREE.Vector3(0.12, 4.3, 0.15)
        ];
        const trunkGeo = createTaperedBranchGeometry(trunkPoints, 0.48, 0.16, tubSeg, radialSeg);
        const trunk = new THREE.Mesh(trunkGeo, barkMat);
        trunk.castShadow = detailLevel < 2;
        trunk.receiveShadow = true;
        trunk.userData.eligibleShadowCaster = true;
        trunk.userData.shadowPriority = 8;
        treeGroup.add(trunk);

        if (detailLevel < 2) {
          const limb1 = new THREE.Mesh(
            createTaperedBranchGeometry(
              [new THREE.Vector3(0.05, 2.4, 0.05), new THREE.Vector3(1.1, 3.2, 0.65), new THREE.Vector3(1.65, 3.9, 0.85)],
              0.2,
              0.07,
              8,
              5
            ),
            barkMat
          );
          limb1.castShadow = detailLevel === 0;
          treeGroup.add(limb1);

          const limb2 = new THREE.Mesh(
            createTaperedBranchGeometry(
              [new THREE.Vector3(-0.08, 2.8, -0.04), new THREE.Vector3(-1.05, 3.5, -0.55), new THREE.Vector3(-1.55, 4.15, -0.8)],
              0.18,
              0.06,
              8,
              5
            ),
            barkMat
          );
          treeGroup.add(limb2);
        }

        const icoDetail = detailLevel === 0 ? 2 : detailLevel === 1 ? 1 : 0;
        const clusters = [
          { pos: [0.15, 4.75, 0.1], r: 1.88 },
          { pos: [1.55, 4.15, 0.8], r: 1.38 },
          { pos: [-1.45, 4.35, -0.75], r: 1.46 },
          { pos: [-0.25, 5.55, 0.52], r: 1.28 },
          { pos: [0.75, 5.2, -0.7], r: 1.15 }
        ];

        clusters.forEach((cl, cIdx) => {
          const cGeo = createLeafyCanopyCluster(cl.r, icoDetail, idx * 5.3 + cIdx * 3.1, darkHex, midHex, tipHex);
          const cMesh = new THREE.Mesh(cGeo, foliageMat);
          cMesh.position.set(...cl.pos);
          cMesh.castShadow = detailLevel === 0;
          cMesh.receiveShadow = true;
          cMesh.userData.eligibleShadowCaster = true;
          cMesh.userData.shadowPriority = 7;
          treeGroup.add(cMesh);
        });

        return treeGroup;
      };

      lod.addLevel(makeTree(0), 0);
      lod.addLevel(makeTree(1), 28);
      lod.addLevel(makeTree(2), 55);

      this.lodObjects.push(lod);
      this.root.add(lod);
    });
  }

  _buildPerimeterBoulders() {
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

      const high = new THREE.Mesh(createSculptedBoulderGeometry(i * 7.3, 2, r), boulderMat);
      high.castShadow = true;
      high.receiveShadow = true;
      high.userData.eligibleShadowCaster = true;
      high.userData.shadowPriority = 6;

      const low = new THREE.Mesh(createSculptedBoulderGeometry(i * 7.3, 1, r), boulderMat);
      low.receiveShadow = true;

      lod.addLevel(high, 0);
      lod.addLevel(low, 32);
      this.lodObjects.push(lod);
      this.root.add(lod);
    });
  }

  _buildMeadowGrassAndFlowers() {
    const tuftGeo = createGrassTuftGeometry();
    const grassMat = this.materials.getMaterial('meadow_grass_mat', () => {
      const mat = new THREE.MeshStandardMaterial({
        name: 'WindGrassMat',
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.0,
        side: THREE.DoubleSide
      });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = this._grassShaderUniforms.uTime;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
             uniform float uTime;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             vec4 instPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
             float tipWeight = uv.y * uv.y;
             float gust = sin(uTime * 2.1 + instPos.x * 0.22 + instPos.z * 0.17) * 0.17
                        + cos(uTime * 3.4 - instPos.z * 0.35) * 0.065;
             transformed.x += gust * tipWeight;
             transformed.z += gust * 0.45 * tipWeight;`
          );
      };
      return mat;
    });

    this.grassMesh = new THREE.InstancedMesh(tuftGeo, grassMat, this._maxGrass);
    this.grassMesh.name = 'InstancedMeadowGrass';
    this.grassMesh.receiveShadow = true;
    this.grassMesh.userData.neverCastShadow = true;
    this.grassMesh.userData.excludeFromAO = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0;
    let attempts = 0;

    while (placed < this._maxGrass && attempts < this._maxGrass * 5) {
      attempts += 1;
      const r = 8.0 + Math.sqrt(hash(attempts, 1.3)) * 31.0;
      const theta = hash(attempts, 5.7) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;

      if (Math.hypot(x - COTTAGE_POS.x, z - COTTAGE_POS.z) < 5.1) continue;
      if (
        Math.hypot(
          (x - POND_CENTER.x) / (POND_CENTER.radiusX + 0.6),
          (z - POND_CENTER.z) / (POND_CENTER.radiusZ + 0.6)
        ) < 1.02
      ) {
        continue;
      }

      const y = sampleTerrainHeight(x, z);
      dummy.position.set(x, y - 0.04, z);
      dummy.rotation.set(
        (hash(attempts, 2.1) - 0.5) * 0.18,
        hash(attempts, 8.4) * Math.PI * 2,
        (hash(attempts, 3.9) - 0.5) * 0.18
      );
      const s = 0.8 + hash(attempts, 6.2) * 0.9;
      dummy.scale.set(s, s * (0.8 + hash(attempts, 4.4) * 0.55), s);
      dummy.updateMatrix();
      this.grassMesh.setMatrixAt(placed, dummy.matrix);

      color.setHSL(
        0.25 + (hash(attempts, 9.1) - 0.5) * 0.04,
        0.48 + hash(attempts, 11.3) * 0.14,
        0.5 + hash(attempts, 13.7) * 0.14
      );
      this.grassMesh.setColorAt(placed, color);
      placed += 1;
    }

    this.grassMesh.count = placed;
    this.grassMesh.instanceMatrix.needsUpdate = true;
    if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;
    this.root.add(this.grassMesh);

    // Sculpted 5-petal cupped wildflower blossoms (matte, no white bloom dots)
    const flowerGeo = createWildflowerHeadGeometry();
    const flowerMat = this.materials.getMaterial('meadow_flower_mat', () => new THREE.MeshStandardMaterial({
      name: 'MeadowWildflowers',
      color: '#e8e8e8',
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide
    }));

    this.flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, this._maxFlowers);
    this.flowerMesh.name = 'InstancedWildflowers';
    this.flowerMesh.userData.neverCastShadow = true;
    this.flowerMesh.userData.excludeFromAO = true;

    const palette = [
      new THREE.Color('#f0c84b'),
      new THREE.Color('#64bce8'),
      new THREE.Color('#da8ce0'),
      new THREE.Color('#dcd8cf')
    ];

    let fPlaced = 0;
    for (let i = 0; i < this._maxFlowers * 3 && fPlaced < this._maxFlowers; i += 1) {
      const r = 8.4 + hash(i, 19.2) * 29.0;
      const theta = hash(i, 23.4) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      if (Math.hypot(x - COTTAGE_POS.x, z - COTTAGE_POS.z) < 5.2) continue;
      if (
        Math.hypot(
          (x - POND_CENTER.x) / (POND_CENTER.radiusX + 0.8),
          (z - POND_CENTER.z) / (POND_CENTER.radiusZ + 0.8)
        ) < 1.04
      ) {
        continue;
      }

      const y = sampleTerrainHeight(x, z) + 0.28 + hash(i, 29.1) * 0.14;
      dummy.position.set(x, y, z);
      dummy.rotation.set(
        (hash(i, 15.1) - 0.5) * 0.35,
        hash(i, 31.7) * Math.PI * 2,
        (hash(i, 17.8) - 0.5) * 0.35
      );
      dummy.scale.setScalar(0.95 + hash(i, 37.3) * 0.65);
      dummy.updateMatrix();
      this.flowerMesh.setMatrixAt(fPlaced, dummy.matrix);
      this.flowerMesh.setColorAt(fPlaced, palette[fPlaced % palette.length]);
      fPlaced += 1;
    }

    this.flowerMesh.count = fPlaced;
    this.flowerMesh.instanceMatrix.needsUpdate = true;
    if (this.flowerMesh.instanceColor) this.flowerMesh.instanceColor.needsUpdate = true;
    this.root.add(this.flowerMesh);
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
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec3 pos = position;
          pos.y += mod(uTime * 0.35 + aPhase, 3.2) - 1.4;
          pos.x += sin(uTime * 0.85 + aPhase) * 0.45;
          pos.z += cos(uTime * 0.72 + aPhase * 1.3) * 0.45;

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
    if (this.grassMesh) {
      this.grassMesh.count = Math.min(this._maxGrass, env.grassCount);
    }
    if (this.flowerMesh) {
      this.flowerMesh.count = Math.min(this._maxFlowers, env.flowerCount);
    }
    if (this.particleSystem) {
      const cap = Math.min(this._maxParticles, gpuTier?.maxParticles ?? env.particleCount, env.particleCount);
      this.particleSystem.geometry.setDrawRange(0, cap);
      this._particleUniforms.uPixelRatio.value = pixelRatio;
    }

    const lodScale = (env.lodDistanceScale ?? 1.0) * (gpuTier?.lodDistanceScale ?? 1.0);
    for (const lod of this.lodObjects) {
      if (!lod.userData.baseDistances) {
        lod.userData.baseDistances = lod.levels.map((lvl) => lvl.distance);
      }
      lod.levels.forEach((lvl, i) => {
        lvl.distance = lod.userData.baseDistances[i] * lodScale;
      });
    }
  }

  update(elapsedTime, camera) {
    this._grassShaderUniforms.uTime.value = elapsedTime;
    this._foliageShaderUniforms.uTime.value = elapsedTime;
    this._particleUniforms.uTime.value = elapsedTime;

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

    if (camera) {
      for (const lod of this.lodObjects) {
        lod.update(camera);
      }
    }
  }

  sampleCinematicCamera(normalizedT, outPos, outTarget) {
    const t = ((normalizedT % 1) + 1) % 1;
    this.cinematicCurve.getPointAt(t, outPos);
    this.lookAtCurve.getPointAt(t, outTarget);
  }
}

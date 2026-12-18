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

function createTaperedBranchGeometry(points, startRadius, endRadius, tubularSegments = 14, radialSegments = 8) {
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
    if (yNorm < 0.5) tmp.copy(darkCol).lerp(midCol, yNorm * 2.0);
    else tmp.copy(midCol).lerp(tipCol, (yNorm - 0.5) * 2.0);
    tmp.multiplyScalar(0.84 + n * 0.28);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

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

function createWildflowerHeadGeometry() {
  const positions = [0, 0.02, 0];
  const normals = [0, 1, 0];
  const indices = [];
  const petals = 5;
  const rInner = 0.032;
  const rOuter = 0.125;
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

function createFernRosetteGeometry() {
  const fronds = 6;
  const segs = 3;
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const baseCol = new THREE.Color('#1f4d20');
  const tipCol = new THREE.Color('#5da642');
  const tmp = new THREE.Color();

  let baseVert = 0;
  for (let f = 0; f < fronds; f += 1) {
    const yaw = (f / fronds) * Math.PI * 2 + (f % 2) * 0.22;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const len = 0.62 + (f % 2) * 0.14;

    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const rDist = t * len;
      const y = Math.sin(t * Math.PI * 0.72) * 0.42;
      const width = 0.13 * Math.sin(t * Math.PI * 0.92 + 0.15);

      const wx0 = rDist * cosY - width * sinY;
      const wz0 = rDist * sinY + width * cosY;
      const wx1 = rDist * cosY + width * sinY;
      const wz1 = rDist * sinY - width * cosY;

      positions.push(wx0, y, wz0, wx1, y, wz1);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, t, 1, t);

      tmp.copy(baseCol).lerp(tipCol, t);
      colors.push(tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b);

      if (i < segs) {
        const v0 = baseVert + i * 2;
        indices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
    baseVert += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

function createBushClusterGeometry() {
  const puffs = [
    { ox: 0, oy: 0.32, oz: 0, rx: 0.56, ry: 0.48, rz: 0.54, seed: 1.7 },
    { ox: 0.38, oy: 0.24, oz: 0.18, rx: 0.42, ry: 0.36, rz: 0.4, seed: 4.9 },
    { ox: -0.34, oy: 0.22, oz: -0.22, rx: 0.44, ry: 0.35, rz: 0.42, seed: 8.3 },
    { ox: 0.08, oy: 0.54, oz: -0.1, rx: 0.36, ry: 0.32, rz: 0.35, seed: 11.1 }
  ];

  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];

  const baseCol = new THREE.Color('#20481e');
  const midCol = new THREE.Color('#3b7832');
  const topCol = new THREE.Color('#74b64c');
  const tmp = new THREE.Color();

  let vertOffset = 0;
  for (const puff of puffs) {
    let g = new THREE.IcosahedronGeometry(1, 1);
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    g = mergeVertices(g, 1e-4);

    const pAttr = g.attributes.position;
    for (let i = 0; i < pAttr.count; i += 1) {
      const x = pAttr.getX(i);
      const y = pAttr.getY(i);
      const z = pAttr.getZ(i);
      const n = fbm(x * 1.9 + puff.seed, z * 1.9 - puff.seed);
      const s = 0.78 + n * 0.44;
      const wx = puff.ox + x * puff.rx * s;
      const wy = Math.max(0.02, puff.oy + y * puff.ry * s);
      const wz = puff.oz + z * puff.rz * s;
      pAttr.setXYZ(i, wx, wy, wz);
    }
    g.computeVertexNormals();

    const nAttr = g.attributes.normal;
    for (let i = 0; i < pAttr.count; i += 1) {
      const px = pAttr.getX(i);
      const py = pAttr.getY(i);
      const pz = pAttr.getZ(i);
      positions.push(px, py, pz);
      normals.push(nAttr.getX(i), nAttr.getY(i), nAttr.getZ(i));

      const h = Math.min(1, py / 0.85);
      if (h < 0.45) tmp.copy(baseCol).lerp(midCol, h / 0.45);
      else tmp.copy(midCol).lerp(topCol, (h - 0.45) / 0.55);
      colors.push(tmp.r, tmp.g, tmp.b);
    }

    const idxAttr = g.index;
    for (let i = 0; i < idxAttr.count; i += 1) {
      indices.push(idxAttr.getX(i) + vertOffset);
    }
    vertOffset += pAttr.count;
    g.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Reusable GPU-instanced Vegetation System supporting Trees (with LOD),
 * Bushes, Ferns, Spatial-Chunked Grass, Wildflowers, and Shoreline Reeds
 * driven by Wind Zone uniforms.
 */
export class VegetationSystem {
  /**
   * @param {{
   *   parent: THREE.Group,
   *   materialLibrary: import('../renderer/MaterialLibrary.js').MaterialLibrary,
   *   cullingSystem: import('../renderer/CullingSystem.js').CullingSystem,
   *   sampleHeight: (x: number, z: number) => number,
   *   exclusions?: (x: number, z: number) => boolean
   * }} options
   */
  constructor(options) {
    this.parent = options.parent;
    this.materials = options.materialLibrary;
    this.culling = options.cullingSystem;
    this.sampleHeight = options.sampleHeight;
    this.isExcluded = options.exclusions ?? (() => false);

    this.windUniforms = {
      uTime: { value: 0 },
      uWindDir: { value: new THREE.Vector2(0.85, 0.52) },
      uWindSpeed: { value: 1.0 },
      uGustStrength: { value: 0.35 }
    };

    this.treeLODs = [];
    this.grassChunks = []; // 4 spatial quadrants for frustum culling
    this.flowerMesh = null;
    this.fernMesh = null;
    this.bushMesh = null;
    this.reedMesh = null;

    this._maxGrassPerChunk = 2500;
    this._maxFlowers = 900;
    this._maxFerns = 320;
    this._maxBushes = 120;
  }

  _injectWindShader(mat, strengthScale = 1.0, useInstance = true) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.windUniforms.uTime;
      shader.uniforms.uWindDir = this.windUniforms.uWindDir;
      shader.uniforms.uWindSpeed = this.windUniforms.uWindSpeed;
      shader.uniforms.uGustStrength = this.windUniforms.uGustStrength;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform vec2 uWindDir;
           uniform float uWindSpeed;
           uniform float uGustStrength;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           ${
             useInstance
               ? 'vec4 wAnchor = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);'
               : 'vec4 wAnchor = modelMatrix * vec4(position, 1.0);'
           }
           float phase = wAnchor.x * 0.19 + wAnchor.z * 0.23;
           float primary = sin(uTime * (1.75 + 0.55 * uWindSpeed) + phase);
           float secondary = cos(uTime * 3.1 - wAnchor.z * 0.35 + wAnchor.x * 0.15) * 0.38;
           float wave = (primary + secondary) * (0.12 + 0.12 * uGustStrength) * uWindSpeed * ${strengthScale.toFixed(2)};
           float hWeight = ${useInstance ? 'clamp(position.y / 0.72, 0.0, 1.5)' : 'max(0.0, position.y * 0.35 + 0.25)'};
           transformed.x += (uWindDir.x * wave + 0.04 * uWindSpeed * uWindDir.x) * hWeight * hWeight;
           transformed.z += (uWindDir.y * wave + 0.04 * uWindSpeed * uWindDir.y) * hWeight * hWeight;`
        );
    };
    return mat;
  }

  buildTrees(treeSpecs) {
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
      return this._injectWindShader(mat, 0.45, false);
    });

    const contactMat = this.materials.getContactShadowMaterial();
    const contactGeo = new THREE.PlaneGeometry(3.8, 3.8);
    contactGeo.rotateX(-Math.PI / 2);

    treeSpecs.forEach((loc, idx) => {
      const y = this.sampleHeight(loc.x, loc.z) - 0.18;
      const lod = new THREE.LOD();
      lod.name = `AncientTree_${idx}`;
      lod.position.set(loc.x, y, loc.z);
      lod.rotation.y = idx * 1.17;
      lod.scale.setScalar(loc.scale);

      const isPine = loc.type === 'pine';
      const darkHex = loc.gold ? '#425d22' : isPine ? '#1a3b24' : '#254a24';
      const midHex = loc.gold ? '#6b9436' : isPine ? '#2b5e36' : '#3d7d38';
      const tipHex = loc.gold ? '#b7c64d' : isPine ? '#478649' : '#74b54a';

      const makeTree = (detailLevel) => {
        const treeGroup = new THREE.Group();
        const radialSeg = detailLevel === 0 ? 8 : detailLevel === 1 ? 6 : 5;
        const tubSeg = detailLevel === 0 ? 14 : 8;

        if (detailLevel === 0) {
          const contactShadow = new THREE.Mesh(contactGeo, contactMat);
          contactShadow.position.y = 0.22;
          contactShadow.userData.neverCastShadow = true;
          contactShadow.userData.excludeFromAO = true;
          treeGroup.add(contactShadow);
        }

        const trunkPoints = isPine
          ? [
              new THREE.Vector3(0, -0.25, 0),
              new THREE.Vector3(0.05, 1.8, 0.04),
              new THREE.Vector3(-0.04, 3.6, -0.03),
              new THREE.Vector3(0.02, 5.4, 0.02)
            ]
          : [
              new THREE.Vector3(0, -0.25, 0),
              new THREE.Vector3(0.18, 1.4, 0.12),
              new THREE.Vector3(-0.15, 2.9, -0.08),
              new THREE.Vector3(0.12, 4.3, 0.15)
            ];
        const trunkGeo = createTaperedBranchGeometry(trunkPoints, isPine ? 0.34 : 0.48, 0.12, tubSeg, radialSeg);
        const trunk = new THREE.Mesh(trunkGeo, barkMat);
        trunk.castShadow = detailLevel < 2;
        trunk.receiveShadow = true;
        trunk.userData.eligibleShadowCaster = detailLevel < 2;
        trunk.userData.shadowPriority = 8;
        treeGroup.add(trunk);

        if (!isPine && detailLevel < 2) {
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
        const clusters = isPine
          ? [
              { pos: [0, 3.2, 0], r: 1.75, sy: 0.78 },
              { pos: [0, 4.35, 0], r: 1.45, sy: 0.84 },
              { pos: [0, 5.4, 0], r: 1.12, sy: 0.95 },
              { pos: [0, 6.2, 0], r: 0.78, sy: 1.1 }
            ]
          : [
              { pos: [0.15, 4.75, 0.1], r: 1.88, sy: 1.0 },
              { pos: [1.55, 4.15, 0.8], r: 1.38, sy: 1.0 },
              { pos: [-1.45, 4.35, -0.75], r: 1.46, sy: 1.0 },
              { pos: [-0.25, 5.55, 0.52], r: 1.28, sy: 1.0 },
              { pos: [0.75, 5.2, -0.7], r: 1.15, sy: 1.0 }
            ];

        clusters.forEach((cl, cIdx) => {
          const cGeo = createLeafyCanopyCluster(cl.r, icoDetail, idx * 5.3 + cIdx * 3.1, darkHex, midHex, tipHex);
          const cMesh = new THREE.Mesh(cGeo, foliageMat);
          cMesh.position.set(...cl.pos);
          cMesh.scale.y = cl.sy;
          cMesh.castShadow = detailLevel === 0;
          cMesh.receiveShadow = true;
          cMesh.userData.eligibleShadowCaster = detailLevel === 0;
          cMesh.userData.shadowPriority = 7;
          treeGroup.add(cMesh);
        });

        return treeGroup;
      };

      lod.addLevel(makeTree(0), 0);
      lod.addLevel(makeTree(1), 28);
      lod.addLevel(makeTree(2), 54);

      this.treeLODs.push(lod);
      this.culling?.registerLOD(lod, 2.5);
      this.culling?.registerCullable(lod, {
        center: [loc.x, y + 3.5, loc.z],
        radius: 4.5 * loc.scale,
        maxDistance: 125
      });
      this.parent.add(lod);
    });
  }

  buildMeadowFoliage() {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // 1. Spatial-Chunked Instanced Grass (4 quadrants so Frustum Culling works per quadrant)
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
      return this._injectWindShader(mat, 1.0, true);
    });

    const quadrantDefs = [
      { id: 'NE', sx: 1, sz: 1, center: [18, 1, 18] },
      { id: 'NW', sx: -1, sz: 1, center: [-18, 1, 18] },
      { id: 'SE', sx: 1, sz: -1, center: [18, 1, -18] },
      { id: 'SW', sx: -1, sz: -1, center: [-18, 1, -18] }
    ];

    quadrantDefs.forEach((q, qIdx) => {
      const mesh = new THREE.InstancedMesh(tuftGeo, grassMat, this._maxGrassPerChunk);
      mesh.name = `InstancedGrass_${q.id}`;
      mesh.receiveShadow = true;
      mesh.userData.neverCastShadow = true;
      mesh.userData.excludeFromAO = true;

      let placed = 0;
      let attempts = 0;
      while (placed < this._maxGrassPerChunk && attempts < this._maxGrassPerChunk * 5) {
        attempts += 1;
        const seedOffset = qIdx * 10000 + attempts;
        const rx = (2.0 + Math.sqrt(hash(seedOffset, 1.3)) * 37.0) * q.sx;
        const rz = (2.0 + Math.sqrt(hash(seedOffset, 2.7)) * 37.0) * q.sz;
        if (Math.hypot(rx, rz) > 41 || this.isExcluded(rx, rz)) continue;

        const y = this.sampleHeight(rx, rz);
        dummy.position.set(rx, y - 0.04, rz);
        dummy.rotation.set(
          (hash(seedOffset, 2.1) - 0.5) * 0.18,
          hash(seedOffset, 8.4) * Math.PI * 2,
          (hash(seedOffset, 3.9) - 0.5) * 0.18
        );
        const s = 0.8 + hash(seedOffset, 6.2) * 0.9;
        dummy.scale.set(s, s * (0.82 + hash(seedOffset, 4.4) * 0.55), s);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed, dummy.matrix);

        color.setHSL(
          0.25 + (hash(seedOffset, 9.1) - 0.5) * 0.04,
          0.48 + hash(seedOffset, 11.3) * 0.14,
          0.5 + hash(seedOffset, 13.7) * 0.14
        );
        mesh.setColorAt(placed, color);
        placed += 1;
      }

      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.grassChunks.push({ mesh, maxPlaced: placed });
      this.culling?.registerCullable(mesh, { center: q.center, radius: 28, maxDistance: 95 });
      this.parent.add(mesh);
    });

    // 2. Instanced Wildflowers
    const flowerGeo = createWildflowerHeadGeometry();
    const flowerMat = this.materials.getMaterial('meadow_flower_mat', () => {
      const mat = new THREE.MeshStandardMaterial({
        name: 'MeadowWildflowers',
        color: '#e8e8e8',
        roughness: 0.82,
        metalness: 0.0,
        side: THREE.DoubleSide
      });
      return this._injectWindShader(mat, 0.85, true);
    });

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
    for (let i = 0; i < this._maxFlowers * 4 && fPlaced < this._maxFlowers; i += 1) {
      const r = 8.4 + hash(i, 19.2) * 30.0;
      const theta = hash(i, 23.4) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      if (this.isExcluded(x, z)) continue;

      const y = this.sampleHeight(x, z) + 0.28 + hash(i, 29.1) * 0.14;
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
    this.parent.add(this.flowerMesh);

    // 3. Instanced Forest Ferns
    const fernGeo = createFernRosetteGeometry();
    const fernMat = this.materials.getMaterial('meadow_fern_mat', () => {
      const mat = new THREE.MeshStandardMaterial({
        name: 'ForestFerns',
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.78,
        side: THREE.DoubleSide
      });
      return this._injectWindShader(mat, 0.7, true);
    });

    this.fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, this._maxFerns);
    this.fernMesh.name = 'InstancedFerns';
    this.fernMesh.receiveShadow = true;
    this.fernMesh.userData.neverCastShadow = true;
    this.fernMesh.userData.excludeFromAO = true;

    let fernPlaced = 0;
    for (let i = 0; i < this._maxFerns * 4 && fernPlaced < this._maxFerns; i += 1) {
      const r = 10.5 + hash(i, 41.7) * 28.0;
      const theta = hash(i, 43.9) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      if (this.isExcluded(x, z)) continue;

      const y = this.sampleHeight(x, z) - 0.02;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, hash(i, 49.1) * Math.PI * 2, 0);
      dummy.scale.setScalar(0.8 + hash(i, 51.3) * 0.65);
      dummy.updateMatrix();
      this.fernMesh.setMatrixAt(fernPlaced, dummy.matrix);
      fernPlaced += 1;
    }
    this.fernMesh.count = fernPlaced;
    this.fernMesh.instanceMatrix.needsUpdate = true;
    this.parent.add(this.fernMesh);

    // 4. Instanced Leafy Shrubs / Bushes
    const bushGeo = createBushClusterGeometry();
    const bushMat = this.materials.getMaterial('meadow_bush_mat', () => {
      const mat = new THREE.MeshStandardMaterial({
        name: 'MeadowBushes',
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.88
      });
      return this._injectWindShader(mat, 0.35, true);
    });

    this.bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, this._maxBushes);
    this.bushMesh.name = 'InstancedBushes';
    this.bushMesh.castShadow = true;
    this.bushMesh.receiveShadow = true;
    this.bushMesh.userData.eligibleShadowCaster = true;
    this.bushMesh.userData.shadowPriority = 3;

    let bushPlaced = 0;
    for (let i = 0; i < this._maxBushes * 5 && bushPlaced < this._maxBushes; i += 1) {
      const r = 13.5 + hash(i, 71.1) * 26.0;
      const theta = hash(i, 73.3) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      if (this.isExcluded(x, z)) continue;

      const y = this.sampleHeight(x, z) - 0.06;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, hash(i, 79.5) * Math.PI * 2, 0);
      const s = 0.75 + hash(i, 83.7) * 0.85;
      dummy.scale.set(s * 1.15, s * 0.85, s * 1.15);
      dummy.updateMatrix();
      this.bushMesh.setMatrixAt(bushPlaced, dummy.matrix);
      bushPlaced += 1;
    }
    this.bushMesh.count = bushPlaced;
    this.bushMesh.instanceMatrix.needsUpdate = true;
    this.parent.add(this.bushMesh);
  }

  buildShoreReeds(pondCenter, shoreBoulders) {
    const reedGeo = new THREE.CylinderGeometry(0.02, 0.036, 1.35, 5);
    reedGeo.translate(0, 0.675, 0);
    const reedMat = this.materials.getMaterial('shore_reed_mat', () => {
      const mat = new THREE.MeshStandardMaterial({
        name: 'ShoreReeds',
        color: '#4e7e37',
        roughness: 0.88
      });
      return this._injectWindShader(mat, 1.1, true);
    });

    const reedCount = 190;
    this.reedMesh = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
    this.reedMesh.name = 'PondShoreReeds';
    this.reedMesh.userData.neverCastShadow = true;
    this.reedMesh.userData.excludeFromAO = true;
    const dummy = new THREE.Object3D();
    let placed = 0;

    for (let i = 0; i < reedCount * 2 && placed < reedCount; i += 1) {
      const a = hash(i, 12.7) * Math.PI * 2;
      const band = 0.92 + hash(i, 4.1) * 0.18;
      const x = pondCenter.x + Math.cos(a) * pondCenter.radiusX * band;
      const z = pondCenter.z + Math.sin(a) * pondCenter.radiusZ * band;
      const y = this.sampleHeight(x, z);
      if (y < pondCenter.waterY - 0.45 || y > pondCenter.waterY + 0.75) continue;
      if (shoreBoulders.some((b) => Math.hypot(x - b.x, z - b.z) < b.r)) continue;
      dummy.position.set(x, y - 0.08, z);
      dummy.rotation.set(
        (hash(i, 2.3) - 0.5) * 0.22,
        hash(i, 8.9) * Math.PI * 2,
        (hash(i, 5.1) - 0.5) * 0.22
      );
      dummy.scale.set(1, 0.72 + hash(i, 6.4) * 0.7, 1);
      dummy.updateMatrix();
      this.reedMesh.setMatrixAt(placed, dummy.matrix);
      placed += 1;
    }

    this.reedMesh.count = placed;
    this.reedMesh.instanceMatrix.needsUpdate = true;
    this.parent.add(this.reedMesh);
  }

  applyProfile(profile, gpuTier) {
    const env = profile.environment;
    const totalGrassBudget = env.grassCount;
    const perChunkTarget = Math.floor(totalGrassBudget / Math.max(1, this.grassChunks.length));
    for (const chunk of this.grassChunks) {
      chunk.mesh.count = Math.min(chunk.maxPlaced, perChunkTarget);
    }

    if (this.flowerMesh) {
      this.flowerMesh.count = Math.min(this._maxFlowers, env.flowerCount);
    }

    const densityScale = totalGrassBudget / 6800;
    if (this.fernMesh) {
      this.fernMesh.count = Math.min(this._maxFerns, Math.max(80, Math.round(this._maxFerns * densityScale)));
    }
    if (this.bushMesh) {
      this.bushMesh.count = Math.min(this._maxBushes, Math.max(36, Math.round(this._maxBushes * densityScale)));
    }

    const lodScale = (env.lodDistanceScale ?? 1.0) * (gpuTier?.lodDistanceScale ?? 1.0);
    this.culling?.setLODDistanceScale(lodScale);
  }

  update(elapsedTime, weatherState) {
    this.windUniforms.uTime.value = elapsedTime;
    if (weatherState) {
      this.windUniforms.uWindDir.value.copy(weatherState.windDirection);
      this.windUniforms.uWindSpeed.value = weatherState.windSpeed;
      this.windUniforms.uGustStrength.value = weatherState.gustStrength;
    }
  }

  getStats() {
    let activeGrass = 0;
    for (const c of this.grassChunks) activeGrass += c.mesh.count;
    return {
      trees: this.treeLODs.length,
      grassTufts: activeGrass,
      wildflowers: this.flowerMesh?.count ?? 0,
      ferns: this.fernMesh?.count ?? 0,
      bushes: this.bushMesh?.count ?? 0,
      reeds: this.reedMesh?.count ?? 0
    };
  }
}

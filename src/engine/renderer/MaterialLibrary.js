import * as THREE from 'three';

/**
 * Deterministic 2D hash / value noise utilities for procedural PBR texture generation.
 */
function hash2D(ix, iy, seed) {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileableNoise2D(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;

  const n00 = hash2D(ix0, iy0, seed);
  const n10 = hash2D(ix1, iy0, seed);
  const n01 = hash2D(ix0, iy1, seed);
  const n11 = hash2D(ix1, iy1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function tileableFBM(u, v, basePeriod, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i += 1) {
    sum += tileableNoise2D(u, v, period, seed + i * 19.3) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

/**
 * Generates a tileable tangent-space normal DataTexture from a height buffer via Sobel filter.
 */
function buildNormalDataTexture(heightBuffer, size, strength, repeatX, repeatY) {
  const data = new Uint8Array(size * size * 4);
  const sample = (x, y) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightBuffer[wy * size + wx];
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildRGBADataTexture(data, size, colorSpace, repeatX, repeatY) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = colorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Manages procedural PBR material synthesis, caching, anisotropy scaling,
 * and resource registration by asset category (hero, standard, environment).
 */
export class MaterialLibrary {
  /**
   * @param {import('./GPUResourceManager.js').GPUResourceManager} resourceManager
   * @param {{ anisotropy?: number, textureResolutionScale?: number }} [options]
   */
  constructor(resourceManager, options = {}) {
    this.resourceManager = resourceManager;
    this.anisotropy = options.anisotropy ?? 8;
    this.resolutionScale = options.textureResolutionScale ?? 1.0;
    this.materials = new Map();
    this.textureSets = new Map();
  }

  setProfileOptions({ anisotropy, textureResolutionScale }) {
    if (anisotropy !== undefined) {
      this.anisotropy = anisotropy;
      for (const set of this.textureSets.values()) {
        for (const tex of Object.values(set)) {
          if (tex && 'anisotropy' in tex) {
            tex.anisotropy = anisotropy;
          }
        }
      }
    }
    if (textureResolutionScale !== undefined) {
      this.resolutionScale = textureResolutionScale;
    }
  }

  _texSize(baseSize) {
    const scaled = Math.round(baseSize * this.resolutionScale);
    return Math.max(128, Math.min(1024, Math.pow(2, Math.round(Math.log2(scaled)))));
  }

  _registerSet(key, set, category) {
    for (const [slot, tex] of Object.entries(set)) {
      if (!tex) continue;
      tex.anisotropy = this.anisotropy;
      this.resourceManager.registerTexture(`${key}:${slot}`, tex, category);
    }
    this.textureSets.set(key, set);
    return set;
  }

  /**
   * Generates weathered hand-crafted carved stone PBR texture set (albedo, normal, roughness, ao).
   */
  getCarvedStoneSet(repeatX = 2, repeatY = 2) {
    const key = `carved_stone_${repeatX}x${repeatY}`;
    if (this.textureSets.has(key)) return this.textureSets.get(key);

    const size = this._texSize(256);
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Uint8Array(size * size * 4);
    const ao = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const idx = y * size + x;
        const p = idx * 4;

        // Ashlar masonry blocks with staggered seams
        const row = Math.floor(v * 4);
        const offsetU = (u + (row % 2) * 0.5) % 1;
        const cellU = (offsetU * 2) % 1;
        const cellV = (v * 4) % 1;
        const edgeDist = Math.min(cellU, 1 - cellU, cellV, 1 - cellV);
        const seam = Math.min(1, edgeDist / 0.055);

        const macro = tileableFBM(u, v, 4, 4, 11.2);
        const grain = tileableFBM(u, v, 16, 3, 47.9);
        const mossMask = Math.max(0, (tileableFBM(u, v, 3, 4, 83.1) - 0.56) * 2.4) * (1.0 - seam * 0.45);

        const h = seam * (0.65 + macro * 0.25 + grain * 0.1);
        height[idx] = h;

        const baseTone = 122 + macro * 42 + grain * 22;
        const stoneR = baseTone * (0.94 - (1 - seam) * 0.35);
        const stoneG = baseTone * (0.96 - (1 - seam) * 0.32);
        const stoneB = baseTone * (1.01 - (1 - seam) * 0.28);

        // Blend mossy patina in crevices
        const m = Math.min(0.85, mossMask);
        albedo[p] = Math.round(stoneR * (1 - m) + 64 * m);
        albedo[p + 1] = Math.round(stoneG * (1 - m) + 108 * m);
        albedo[p + 2] = Math.round(stoneB * (1 - m) + 52 * m);
        albedo[p + 3] = 255;

        const rVal = Math.round((0.55 + (1 - seam) * 0.32 + (1 - grain) * 0.15) * 255);
        rough[p] = rough[p + 1] = rough[p + 2] = Math.min(255, rVal);
        rough[p + 3] = 255;

        const aoVal = Math.round((0.35 + seam * 0.65) * (0.82 + macro * 0.18) * 255);
        ao[p] = ao[p + 1] = ao[p + 2] = aoVal;
        ao[p + 3] = 255;
      }
    }

    const set = {
      map: buildRGBADataTexture(albedo, size, THREE.SRGBColorSpace, repeatX, repeatY),
      normalMap: buildNormalDataTexture(height, size, 2.2, repeatX, repeatY),
      roughnessMap: buildRGBADataTexture(rough, size, THREE.NoColorSpace, repeatX, repeatY),
      aoMap: buildRGBADataTexture(ao, size, THREE.NoColorSpace, repeatX, repeatY)
    };
    return this._registerSet(key, set, 'environment');
  }

  /**
   * Generates painterly meadow soil/grass ground texture set.
   */
  getMeadowGroundSet(repeatX = 18, repeatY = 18) {
    const key = `meadow_ground_${repeatX}x${repeatY}`;
    if (this.textureSets.has(key)) return this.textureSets.get(key);

    const size = this._texSize(256);
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const idx = y * size + x;
        const p = idx * 4;

        const macro = tileableFBM(u, v, 4, 4, 21.7);
        const tuft = tileableFBM(u, v, 16, 3, 91.4);
        const micro = tileableNoise2D(u, v, 32, 7.3);

        height[idx] = macro * 0.55 + tuft * 0.35 + micro * 0.1;

        // Warm sunlit painterly emerald-olive meadow base
        albedo[p] = Math.round(58 + macro * 42 + tuft * 24);
        albedo[p + 1] = Math.round(108 + macro * 54 + tuft * 28);
        albedo[p + 2] = Math.round(44 + macro * 22 + micro * 14);
        albedo[p + 3] = 255;

        const rVal = Math.round((0.78 + (1 - tuft) * 0.18) * 255);
        rough[p] = rough[p + 1] = rough[p + 2] = Math.min(255, rVal);
        rough[p + 3] = 255;
      }
    }

    const set = {
      map: buildRGBADataTexture(albedo, size, THREE.SRGBColorSpace, repeatX, repeatY),
      normalMap: buildNormalDataTexture(height, size, 1.5, repeatX, repeatY),
      roughnessMap: buildRGBADataTexture(rough, size, THREE.NoColorSpace, repeatX, repeatY)
    };
    return this._registerSet(key, set, 'environment');
  }

  /**
   * Generates fibrous weathered oak bark PBR texture set.
   */
  getBarkSet(repeatX = 2, repeatY = 4) {
    const key = `oak_bark_${repeatX}x${repeatY}`;
    if (this.textureSets.has(key)) return this.textureSets.get(key);

    const size = this._texSize(256);
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const idx = y * size + x;
        const p = idx * 4;

        // Vertically stretched bark ridges
        const ridge = tileableFBM(u, v * 0.25, 12, 4, 33.4);
        const detail = tileableFBM(u, v * 0.5, 24, 3, 61.1);
        const h = ridge * 0.72 + detail * 0.28;
        height[idx] = h;

        albedo[p] = Math.round(54 + h * 58);
        albedo[p + 1] = Math.round(42 + h * 44);
        albedo[p + 2] = Math.round(33 + h * 30);
        albedo[p + 3] = 255;

        const rVal = Math.round((0.84 - h * 0.14) * 255);
        rough[p] = rough[p + 1] = rough[p + 2] = rVal;
        rough[p + 3] = 255;
      }
    }

    const set = {
      map: buildRGBADataTexture(albedo, size, THREE.SRGBColorSpace, repeatX, repeatY),
      normalMap: buildNormalDataTexture(height, size, 2.8, repeatX, repeatY),
      roughnessMap: buildRGBADataTexture(rough, size, THREE.NoColorSpace, repeatX, repeatY)
    };
    return this._registerSet(key, set, 'environment');
  }

  /**
   * Generates scalloped slate/terracotta roof shingle PBR set.
   */
  getRoofShingleSet(repeatX = 4, repeatY = 4) {
    const key = `roof_shingle_${repeatX}x${repeatY}`;
    if (this.textureSets.has(key)) return this.textureSets.get(key);

    const size = this._texSize(256);
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const idx = y * size + x;
        const p = idx * 4;

        const row = Math.floor(v * 6);
        const su = (u * 6 + (row % 2) * 0.5) % 1;
        const sv = (v * 6) % 1;
        const curve = Math.max(0, 1 - Math.abs(su - 0.5) * 1.4);
        const overlap = sv < 0.12 ? sv / 0.12 : 1;
        const noise = tileableFBM(u, v, 8, 3, 19.7);

        const h = overlap * (0.45 + curve * 0.35 + noise * 0.2);
        height[idx] = h;

        // Warm dusty slate-indigo tiles with subtle moss highlights
        albedo[p] = Math.round(52 + noise * 36 + sv * 18);
        albedo[p + 1] = Math.round(64 + noise * 34 + sv * 16);
        albedo[p + 2] = Math.round(88 + noise * 38 + sv * 22);
        albedo[p + 3] = 255;

        const rVal = Math.round((0.76 + (1 - h) * 0.19) * 255);
        rough[p] = rough[p + 1] = rough[p + 2] = Math.min(255, rVal);
        rough[p + 3] = 255;
      }
    }

    const set = {
      map: buildRGBADataTexture(albedo, size, THREE.SRGBColorSpace, repeatX, repeatY),
      normalMap: buildNormalDataTexture(height, size, 2.4, repeatX, repeatY),
      roughnessMap: buildRGBADataTexture(rough, size, THREE.NoColorSpace, repeatX, repeatY)
    };
    return this._registerSet(key, set, 'environment');
  }

  /**
   * Generates organic weathered granite rock PBR set (no masonry brick seams) for natural boulders and stones.
   */
  getNaturalRockSet(repeatX = 1, repeatY = 1) {
    const key = `natural_rock_${repeatX}x${repeatY}`;
    if (this.textureSets.has(key)) return this.textureSets.get(key);

    const size = this._texSize(256);
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Uint8Array(size * size * 4);
    const ao = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const idx = y * size + x;
        const p = idx * 4;

        const strata = tileableFBM(u * 0.7, v * 1.4, 6, 4, 29.5);
        const crag = tileableFBM(u, v, 14, 3, 73.1);
        const lichen = Math.max(0, (tileableFBM(u, v, 5, 4, 111.7) - 0.62) * 2.7);
        const fissure = Math.abs(tileableFBM(u, v, 4, 3, 41.2) - 0.5);
        const crevice = Math.min(1, fissure / 0.08);

        const h = crevice * (0.55 * strata + 0.45 * crag);
        height[idx] = h;

        const tone = (92 + strata * 54 + crag * 28) * (0.68 + 0.32 * crevice);
        const m = Math.min(0.75, lichen * 0.85);
        albedo[p] = Math.round(tone * 0.96 * (1 - m) + 74 * m);
        albedo[p + 1] = Math.round(tone * 0.99 * (1 - m) + 110 * m);
        albedo[p + 2] = Math.round(tone * 0.98 * (1 - m) + 60 * m);
        albedo[p + 3] = 255;

        const rVal = Math.round((0.76 + (1 - h) * 0.2) * 255);
        rough[p] = rough[p + 1] = rough[p + 2] = Math.min(255, rVal);
        rough[p + 3] = 255;

        const aoVal = Math.round((0.55 + crevice * 0.45) * (0.85 + strata * 0.15) * 255);
        ao[p] = ao[p + 1] = ao[p + 2] = aoVal;
        ao[p + 3] = 255;
      }
    }

    const set = {
      map: buildRGBADataTexture(albedo, size, THREE.SRGBColorSpace, repeatX, repeatY),
      normalMap: buildNormalDataTexture(height, size, 2.3, repeatX, repeatY),
      roughnessMap: buildRGBADataTexture(rough, size, THREE.NoColorSpace, repeatX, repeatY),
      aoMap: buildRGBADataTexture(ao, size, THREE.NoColorSpace, repeatX, repeatY)
    };
    return this._registerSet(key, set, 'environment');
  }

  /**
   * Generates warm hand-troweled lime plaster PBR set for fantasy cottage walls.
   */
  getPlasterWallSet(repeatX = 2, repeatY = 1) {
    const key = `lime_plaster_${repeatX}x${repeatY}`;
    if (this.textureSets.has(key)) return this.textureSets.get(key);

    const size = this._texSize(256);
    const height = new Float32Array(size * size);
    const albedo = new Uint8Array(size * size * 4);
    const rough = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const idx = y * size + x;
        const p = idx * 4;

        const trowel = tileableFBM(u, v, 6, 4, 15.8);
        const grit = tileableNoise2D(u, v, 32, 62.3);
        const dampBase = Math.max(0, 1 - v * 2.8) * 0.25;
        height[idx] = trowel * 0.72 + grit * 0.28;

        albedo[p] = Math.round((196 + trowel * 24 + grit * 10) * (1 - dampBase * 0.35));
        albedo[p + 1] = Math.round((184 + trowel * 22 + grit * 9) * (1 - dampBase * 0.28));
        albedo[p + 2] = Math.round((158 + trowel * 18 + grit * 8) * (1 - dampBase * 0.38));
        albedo[p + 3] = 255;

        const rVal = Math.round((0.88 + (1 - trowel) * 0.1) * 255);
        rough[p] = rough[p + 1] = rough[p + 2] = Math.min(255, rVal);
        rough[p + 3] = 255;
      }
    }

    const set = {
      map: buildRGBADataTexture(albedo, size, THREE.SRGBColorSpace, repeatX, repeatY),
      normalMap: buildNormalDataTexture(height, size, 0.9, repeatX, repeatY),
      roughnessMap: buildRGBADataTexture(rough, size, THREE.NoColorSpace, repeatX, repeatY)
    };
    return this._registerSet(key, set, 'environment');
  }

  /**
   * Generates glowing etched arcane gold-bronze PBR + emissive rune mask.
   */
  getRunicGoldMaterial() {
    const key = 'hero_runic_gold';
    if (this.materials.has(key)) return this.materials.get(key);

    const size = this._texSize(256);
    const height = new Float32Array(size * size);
    const emissive = new Uint8Array(size * size * 4);

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const idx = y * size + x;
        const p = idx * 4;

        const brush = tileableFBM(u * 2.0, v * 0.2, 8, 3, 55.2);
        const band = Math.abs(v - 0.5) < 0.09 || Math.abs(Math.sin(u * Math.PI * 8)) < 0.08 ? 1.0 : 0.0;
        height[idx] = brush * 0.6 - band * 0.35;

        const glow = band * (0.6 + 0.4 * Math.sin(u * Math.PI * 16));
        emissive[p] = Math.round(45 * glow);
        emissive[p + 1] = Math.round(215 * glow);
        emissive[p + 2] = Math.round(255 * glow);
        emissive[p + 3] = 255;
      }
    }

    const normalMap = buildNormalDataTexture(height, size, 1.8, 2, 1);
    const emissiveMap = buildRGBADataTexture(emissive, size, THREE.SRGBColorSpace, 2, 1);
    this._registerSet('runic_gold_maps', { normalMap, emissiveMap }, 'hero');

    const mat = new THREE.MeshStandardMaterial({
      name: 'RunicGold',
      color: new THREE.Color('#d8a84f'),
      metalness: 0.88,
      roughness: 0.24,
      normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      emissive: new THREE.Color('#28e0ff'),
      emissiveMap,
      emissiveIntensity: 1.9
    });

    this.materials.set(key, mat);
    return this.resourceManager.registerMaterial(key, mat, 'hero');
  }

  getMaterial(key, factory, category = 'environment') {
    if (this.materials.has(key)) return this.materials.get(key);
    const mat = factory();
    this.materials.set(key, mat);
    return this.resourceManager.registerMaterial(key, mat, category);
  }

  /**
   * Generates soft radial ambient occlusion contact-shadow decal texture & material
   * for zero-cost grounded contact shading under props, boulders, and tree roots.
   */
  getContactShadowMaterial() {
    const key = 'contact_shadow_decal_mat';
    if (this.materials.has(key)) return this.materials.get(key);

    const size = 128;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      const ny = (y / (size - 1)) * 2 - 1;
      for (let x = 0; x < size; x += 1) {
        const nx = (x / (size - 1)) * 2 - 1;
        const r = Math.min(1, Math.hypot(nx, ny));
        const falloff = Math.pow(1 - r, 2.2);
        const p = (y * size + x) * 4;
        data[p] = 10;
        data[p + 1] = 18;
        data[p + 2] = 12;
        data[p + 3] = Math.round(falloff * 145);
      }
    }

    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.resourceManager.registerTexture('contact_shadow_tex', tex, 'environment');

    const mat = new THREE.MeshBasicMaterial({
      name: 'ContactShadowDecal',
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    this.materials.set(key, mat);
    return this.resourceManager.registerMaterial(key, mat, 'environment');
  }
}

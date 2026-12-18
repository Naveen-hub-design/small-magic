import fs from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { encode as encodePNG } from 'fast-png';
import { MeshoptSimplifier } from 'meshoptimizer';

await MeshoptSimplifier.ready;

const ROOT = process.cwd();
const SOURCE_DIR = path.join(ROOT, 'assets', 'source');

/* ---------------- Deterministic Procedural Texture Synthesis ---------------- */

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
  return (n00 + (n10 - n00) * sx) * (1 - sy) + (n01 + (n11 - n01) * sx) * sy;
}

function fbm(u, v, basePeriod, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i += 1) {
    sum += tileableNoise2D(u, v, p, seed + i * 17.3) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function buildNormalFromHeight(height, size, strength) {
  const rgba = new Uint8Array(size * size * 4);
  const sample = (x, y) => height[((y % size) + size) % size * size + ((x % size) + size) % size];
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
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const p = (y * size + x) * 4;
      rgba[p] = Math.round((nx * 0.5 + 0.5) * 255);
      rgba[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      rgba[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      rgba[p + 3] = 255;
    }
  }
  return rgba;
}

function encodeRgbaToPng(data, width, height) {
  return new Uint8Array(encodePNG({ width, height, data, depth: 8, channels: 4 }));
}

function synthesizeTextureTheme(theme, size = 256) {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4); // R: AO, G: Roughness, B: Metalness
  const emissive = new Uint8Array(size * size * 4);
  let hasEmissive = false;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const idx = y * size + x;
      const p = idx * 4;

      if (theme === 'runic_stone') {
        const macro = fbm(u, v, 4, 4, 12.1);
        const micro = fbm(u, v, 16, 3, 44.7);
        const borderBand = Math.abs(v - 0.5) < 0.032 || Math.abs(v - 0.22) < 0.016 || Math.abs(v - 0.78) < 0.016;
        const runeTick = Math.abs(Math.sin(u * Math.PI * 16)) > 0.65 && Math.abs(v - 0.5) < 0.065;
        const runeBand = borderBand || runeTick;
        const moss = Math.max(0, (fbm(u, v, 4, 4, 91.3) - 0.58) * 2.5);
        const h = macro * 0.65 + micro * 0.35 - (runeBand ? 0.28 : 0);
        height[idx] = h;

        const base = 110 + macro * 44 + micro * 20;
        const m = Math.min(0.65, moss);
        albedo[p] = Math.round(base * 0.92 * (1 - m) + 58 * m);
        albedo[p + 1] = Math.round(base * 0.96 * (1 - m) + 98 * m);
        albedo[p + 2] = Math.round(base * 1.04 * (1 - m) + 48 * m);
        albedo[p + 3] = 255;

        orm[p] = Math.round((runeBand ? 0.72 : 0.88 + macro * 0.12) * 255);
        orm[p + 1] = Math.round((runeBand ? 0.28 : 0.74 + (1 - micro) * 0.2) * 255);
        orm[p + 2] = runeBand ? 140 : 10;
        orm[p + 3] = 255;

        if (runeBand) {
          hasEmissive = true;
          emissive[p] = 32;
          emissive[p + 1] = 195;
          emissive[p + 2] = 240;
        }
        emissive[p + 3] = 255;
      } else if (theme === 'oak_iron') {
        const plank = Math.floor(v * 6);
        const plankV = (v * 6) % 1;
        const seam = Math.min(plankV, 1 - plankV) < 0.045;
        const grain = fbm(u * 0.35, v * 2.4 + plank * 0.37, 10, 4, 23.4);
        const ironBorder = u < 0.12 || u > 0.88 || v < 0.12 || v > 0.88;
        const h = ironBorder ? 0.88 + grain * 0.12 : seam ? 0.1 : 0.45 + grain * 0.42;
        height[idx] = h;

        if (ironBorder) {
          albedo[p] = Math.round(58 + grain * 22);
          albedo[p + 1] = Math.round(62 + grain * 24);
          albedo[p + 2] = Math.round(70 + grain * 26);
          orm[p] = 235;
          orm[p + 1] = Math.round((0.36 + grain * 0.18) * 255);
          orm[p + 2] = 225;
        } else {
          const woodTone = (seam ? 0.55 : 1.0) * (0.76 + grain * 0.42);
          albedo[p] = Math.min(255, Math.round(118 * woodTone));
          albedo[p + 1] = Math.min(255, Math.round(78 * woodTone));
          albedo[p + 2] = Math.min(255, Math.round(46 * woodTone));
          orm[p] = seam ? 150 : 240;
          orm[p + 1] = Math.round((0.74 + (1 - grain) * 0.18) * 255);
          orm[p + 2] = 0;
        }
        albedo[p + 3] = 255;
        orm[p + 3] = 255;
        emissive[p + 3] = 255;
      } else if (theme === 'terracotta_rune') {
        const clay = fbm(u, v, 8, 4, 67.2);
        const glazeBand = Math.abs(v - 0.56) < 0.085;
        const runeWave = glazeBand && Math.sin(u * Math.PI * 12) > 0.2;
        height[idx] = clay * 0.55 + (glazeBand ? 0.28 : 0);

        if (glazeBand) {
          albedo[p] = runeWave ? 70 : 48;
          albedo[p + 1] = runeWave ? 195 : 112;
          albedo[p + 2] = runeWave ? 225 : 138;
          orm[p] = 240;
          orm[p + 1] = 75;
          orm[p + 2] = 120;
          if (runeWave) {
            hasEmissive = true;
            emissive[p] = 45;
            emissive[p + 1] = 220;
            emissive[p + 2] = 255;
          }
        } else {
          albedo[p] = Math.round(145 + clay * 38);
          albedo[p + 1] = Math.round(98 + clay * 28);
          albedo[p + 2] = Math.round(74 + clay * 22);
          orm[p] = Math.round((0.82 + clay * 0.16) * 255);
          orm[p + 1] = Math.round((0.68 + (1 - clay) * 0.22) * 255);
          orm[p + 2] = 12;
        }
        albedo[p + 3] = 255;
        orm[p + 3] = 255;
        emissive[p + 3] = 255;
      } else {
        // weathered_masonry (bridge & ruins)
        const row = Math.floor(v * 5);
        const su = (u * 3 + (row % 2) * 0.5) % 1;
        const sv = (v * 5) % 1;
        const edge = Math.min(su, 1 - su, sv, 1 - sv);
        const seam = Math.min(1, edge / 0.06);
        const grain = fbm(u, v, 8, 4, 31.8);
        const moss = Math.max(0, (fbm(u, v, 4, 4, 79.4) - 0.56) * 2.3) * (1 - seam * 0.35);
        height[idx] = seam * (0.62 + grain * 0.38);

        const tone = (118 + grain * 42) * (0.7 + 0.3 * seam);
        const m = Math.min(0.75, moss);
        albedo[p] = Math.round(tone * 0.96 * (1 - m) + 64 * m);
        albedo[p + 1] = Math.round(tone * 0.97 * (1 - m) + 104 * m);
        albedo[p + 2] = Math.round(tone * 0.92 * (1 - m) + 52 * m);
        albedo[p + 3] = 255;

        orm[p] = Math.round((0.45 + 0.55 * seam) * 255);
        orm[p + 1] = Math.round((0.72 + (1 - seam) * 0.24) * 255);
        orm[p + 2] = 10;
        orm[p + 3] = 255;
        emissive[p + 3] = 255;
      }
    }
  }

  const normal = buildNormalFromHeight(height, size, 2.2);
  return {
    size,
    albedo: encodeRgbaToPng(albedo, size, size),
    normal: encodeRgbaToPng(normal, size, size),
    orm: encodeRgbaToPng(orm, size, size),
    emissive: hasEmissive ? encodeRgbaToPng(emissive, size, size) : null
  };
}

/* ---------------- Procedural Geometry Primitives (Indexed + UVs + Normals) ---------------- */

function mergeGeometryParts(parts) {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const p of parts) {
    totalVerts += p.positions.length / 3;
    totalIndices += p.indices.length;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (const p of parts) {
    positions.set(p.positions, vOffset * 3);
    normals.set(p.normals, vOffset * 3);
    uvs.set(p.uvs, vOffset * 2);
    for (let i = 0; i < p.indices.length; i += 1) {
      indices[iOffset + i] = p.indices[i] + vOffset;
    }
    vOffset += p.positions.length / 3;
    iOffset += p.indices.length;
  }
  return { positions, normals, uvs, indices };
}

function makeFrustumPart(rBot, rTop, height, segs, offsetY = 0, offsetX = 0, offsetZ = 0, taperTilt = 0) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  // Side surface (2 rings: bottom, top)
  for (let ring = 0; ring <= 2; ring += 1) {
    const t = ring / 2;
    const y = offsetY + t * height + (ring === 2 ? taperTilt : 0);
    const r = rBot + (rTop - rBot) * t;
    for (let i = 0; i <= segs; i += 1) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(offsetX + ca * r, y + (ring === 2 ? ca * taperTilt * 0.5 : 0), offsetZ + sa * r);
      const ny = (rBot - rTop) / Math.max(0.01, height);
      const len = Math.hypot(ca, ny, sa);
      normals.push(ca / len, ny / len, sa / len);
      uvs.push(i / segs, t);
    }
  }
  const stride = segs + 1;
  for (let r = 0; r < 2; r += 1) {
    for (let i = 0; i < segs; i += 1) {
      const a = r * stride + i;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, d, c, b);
    }
  }

  // Top and bottom caps
  const addCap = (yCenter, rad, flip) => {
    const centerIdx = positions.length / 3;
    positions.push(offsetX, yCenter, offsetZ);
    normals.push(0, flip ? -1 : 1, 0);
    uvs.push(0.5, 0.5);
    for (let i = 0; i <= segs; i += 1) {
      const a = (i / segs) * Math.PI * 2;
      positions.push(offsetX + Math.cos(a) * rad, yCenter, offsetZ + Math.sin(a) * rad);
      normals.push(0, flip ? -1 : 1, 0);
      uvs.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
    }
    for (let i = 0; i < segs; i += 1) {
      if (flip) indices.push(centerIdx, centerIdx + 1 + i, centerIdx + 2 + i);
      else indices.push(centerIdx, centerIdx + 2 + i, centerIdx + 1 + i);
    }
  };
  addCap(offsetY, rBot, true);
  addCap(offsetY + height, rTop, false);

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

function makeBoxPart(sx, sy, sz, ox = 0, oy = 0, oz = 0, subDiv = 1) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const faces = [
    { dir: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], w: sz / 2, hu: sx / 2, hv: sy / 2 },
    { dir: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], w: sz / 2, hu: sx / 2, hv: sy / 2 },
    { dir: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], w: sx / 2, hu: sz / 2, hv: sy / 2 },
    { dir: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], w: sx / 2, hu: sz / 2, hv: sy / 2 },
    { dir: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], w: sy / 2, hu: sx / 2, hv: sz / 2 },
    { dir: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], w: sy / 2, hu: sx / 2, hv: sz / 2 }
  ];

  for (const f of faces) {
    const start = positions.length / 3;
    for (let iy = 0; iy <= subDiv; iy += 1) {
      const ty = iy / subDiv;
      const py = (ty - 0.5) * 2 * f.hv;
      for (let ix = 0; ix <= subDiv; ix += 1) {
        const tx = ix / subDiv;
        const px = (tx - 0.5) * 2 * f.hu;
        positions.push(
          ox + f.dir[0] * f.w + f.u[0] * px + f.v[0] * py,
          oy + f.dir[1] * f.w + f.u[1] * px + f.v[1] * py,
          oz + f.dir[2] * f.w + f.u[2] * px + f.v[2] * py
        );
        normals.push(f.dir[0], f.dir[1], f.dir[2]);
        uvs.push(tx, ty);
      }
    }
    const stride = subDiv + 1;
    for (let iy = 0; iy < subDiv; iy += 1) {
      for (let ix = 0; ix < subDiv; ix += 1) {
        const a = start + iy * stride + ix;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

function makeLathePart(profilePoints, radialSegs = 20, offsetY = 0) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < profilePoints.length; i += 1) {
    const [r, y] = profilePoints[i];
    const prev = profilePoints[Math.max(0, i - 1)];
    const next = profilePoints[Math.min(profilePoints.length - 1, i + 1)];
    const dr = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const nx2 = dy;
    const ny2 = -dr;

    for (let j = 0; j <= radialSegs; j += 1) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(ca * r, offsetY + y, sa * r);
      const nx = ca * nx2;
      const nz = sa * nx2;
      const ny = ny2;
      const len = Math.max(1e-5, Math.hypot(nx, ny, nz));
      normals.push(nx / len, ny / len, nz / len);
      uvs.push(j / radialSegs, i / (profilePoints.length - 1));
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < profilePoints.length - 1; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, d, c, b);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

function makeArchPart(span, archHeight, thickness, depth, segs = 20, baseY = 0) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const halfSpan = span * 0.5;

  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const ang = t * Math.PI;
    const cx = -Math.cos(ang) * halfSpan;
    const cy = baseY + Math.sin(ang) * archHeight;
    const tx = Math.sin(ang) * halfSpan;
    const ty = Math.cos(ang) * archHeight;
    const nLen = Math.hypot(tx, ty);
    const rx = -ty / nLen;
    const ry = tx / nLen;

    const ringProfile = [
      [-thickness * 0.5, -depth * 0.5],
      [thickness * 0.5, -depth * 0.5],
      [thickness * 0.5, depth * 0.5],
      [-thickness * 0.5, depth * 0.5],
      [-thickness * 0.5, -depth * 0.5]
    ];

    for (let k = 0; k < ringProfile.length; k += 1) {
      const [uOff, zOff] = ringProfile[k];
      positions.push(cx + rx * uOff, cy + ry * uOff, zOff);
      const nOutX = rx * (uOff >= 0 ? 1 : -1);
      const nOutY = ry * (uOff >= 0 ? 1 : -1);
      const nOutZ = zOff >= 0 ? 0.45 : -0.45;
      const len = Math.hypot(nOutX, nOutY, nOutZ);
      normals.push(nOutX / len, nOutY / len, nOutZ / len);
      uvs.push(t * 2, k / 4);
    }
  }

  for (let i = 0; i < segs; i += 1) {
    for (let k = 0; k < 4; k += 1) {
      const a = i * 5 + k;
      const b = (i + 1) * 5 + k;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

function makeBridgeDeckPart(span, archHeight, width, segs = 24) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const x = (t - 0.5) * span;
    const archFactor = Math.sin(t * Math.PI);
    const topY = archFactor * archHeight;
    const botY = Math.max(-0.25, archFactor * (archHeight - 0.42) - 0.35);

    const ring = [
      [x, topY, -width * 0.5],
      [x, topY, width * 0.5],
      [x, botY, width * 0.5],
      [x, botY, -width * 0.5],
      [x, topY, -width * 0.5]
    ];
    const rNorms = [
      [0, 1, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, -1, 0],
      [0, 1, 0]
    ];

    for (let k = 0; k < ring.length; k += 1) {
      positions.push(...ring[k]);
      normals.push(...rNorms[k]);
      uvs.push(t * 4, k / 4);
    }
  }

  for (let i = 0; i < segs; i += 1) {
    for (let k = 0; k < 4; k += 1) {
      const a = i * 5 + k;
      const b = (i + 1) * 5 + k;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, d, c, b);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices)
  };
}

function buildAssetGeometry(id) {
  switch (id) {
    case 'sanctum_obelisk':
      return mergeGeometryParts([
        makeFrustumPart(0.95, 0.85, 0.32, 24, 0),
        makeFrustumPart(0.76, 0.65, 0.36, 24, 0.32),
        makeFrustumPart(0.52, 0.24, 2.15, 24, 0.68),
        makeFrustumPart(0.24, 0.02, 0.45, 24, 2.83),
        makeFrustumPart(0.62, 0.62, 0.09, 32, 1.55),
        makeLathePart([[0.01, 0], [0.22, 0.22], [0.01, 0.48]], 24, 3.45)
      ]);

    case 'arcane_waystone_arch':
      return mergeGeometryParts([
        makeBoxPart(0.65, 0.38, 0.65, -1.35, 0.19, 0, 3),
        makeBoxPart(0.65, 0.38, 0.65, 1.35, 0.19, 0, 3),
        makeFrustumPart(0.27, 0.23, 2.45, 20, 0.38, -1.35, 0),
        makeFrustumPart(0.27, 0.23, 2.45, 20, 0.38, 1.35, 0),
        makeArchPart(2.7, 1.35, 0.38, 0.44, 28, 2.8),
        makeBoxPart(0.46, 0.56, 0.54, 0, 4.18, 0, 3),
        makeLathePart([[0.01, 0], [0.18, 0.2], [0.01, 0.4]], 18, 3.15)
      ]);

    case 'destructible_crate':
      return mergeGeometryParts([
        makeBoxPart(0.96, 0.96, 0.96, 0, 0.48, 0, 4),
        makeBoxPart(1.04, 0.12, 1.04, 0, 0.08, 0, 2),
        makeBoxPart(1.04, 0.12, 1.04, 0, 0.88, 0, 2),
        makeBoxPart(0.14, 1.0, 1.04, -0.46, 0.48, 0, 2),
        makeBoxPart(0.14, 1.0, 1.04, 0.46, 0.48, 0, 2)
      ]);

    case 'destructible_urn':
      return mergeGeometryParts([
        makeFrustumPart(0.48, 0.42, 0.28, 24, 0),
        makeLathePart(
          [
            [0.01, 0.28],
            [0.24, 0.3],
            [0.36, 0.48],
            [0.44, 0.72],
            [0.41, 0.95],
            [0.22, 1.15],
            [0.18, 1.3],
            [0.25, 1.38],
            [0.16, 1.38],
            [0.14, 1.18]
          ],
          28,
          0
        )
      ]);

    case 'bridge_lantern_post':
      return mergeGeometryParts([
        makeFrustumPart(0.32, 0.24, 0.4, 20, 0),
        makeFrustumPart(0.12, 0.09, 2.75, 20, 0.4),
        makeBoxPart(0.68, 0.1, 0.1, 0.32, 3.05, 0, 3),
        makeFrustumPart(0.18, 0.14, 0.36, 16, 2.52, 0.58, 0),
        makeFrustumPart(0.22, 0.04, 0.18, 16, 2.88, 0.58, 0)
      ]);

    case 'ancient_ruin_column':
      return mergeGeometryParts([
        makeBoxPart(1.15, 0.28, 1.15, 0, 0.14, 0, 3),
        makeFrustumPart(0.48, 0.44, 0.25, 24, 0.28),
        makeFrustumPart(0.38, 0.34, 2.4, 28, 0.53, 0, 0, 0.22)
      ]);

    case 'stone_bridge_arch':
      return mergeGeometryParts([
        makeBridgeDeckPart(8.2, 1.15, 2.8, 32),
        makeBridgeDeckPart(8.2, 1.24, 0.26, 28).positions
          ? (() => {
              const p = makeBridgeDeckPart(8.2, 1.24, 0.28, 28);
              for (let i = 2; i < p.positions.length; i += 3) p.positions[i] -= 1.28;
              return p;
            })()
          : makeBridgeDeckPart(8.2, 1.24, 0.28, 28),
        (() => {
          const p = makeBridgeDeckPart(8.2, 1.24, 0.28, 28);
          for (let i = 2; i < p.positions.length; i += 3) p.positions[i] += 1.28;
          return p;
        })(),
        makeBoxPart(0.5, 0.9, 0.5, -3.9, 0.45, -1.25, 3),
        makeBoxPart(0.5, 0.9, 0.5, -3.9, 0.45, 1.25, 3),
        makeBoxPart(0.5, 0.9, 0.5, 3.9, 0.45, -1.25, 3),
        makeBoxPart(0.5, 0.9, 0.5, 3.9, 0.45, 1.25, 3)
      ]);

    default:
      throw new Error(`Unknown asset id ${id}`);
  }
}

/**
 * Remaps attributes and simplifies indexed geometry using MeshoptSimplifier for authentic LOD1/LOD2 meshes.
 */
function buildLODVariant(baseGeo, ratio) {
  if (ratio >= 0.999) {
    return baseGeo;
  }
  const targetIndices = Math.max(36, Math.floor((baseGeo.indices.length * ratio) / 3) * 3);
  let [simplified] = MeshoptSimplifier.simplify(
    baseGeo.indices,
    baseGeo.positions,
    3,
    targetIndices,
    0.16,
    ['Permissive']
  );
  if (simplified.length > targetIndices * 1.15) {
    const [sloppy] = MeshoptSimplifier.simplifySloppy(
      baseGeo.indices,
      baseGeo.positions,
      3,
      null,
      targetIndices,
      0.28
    );
    if (sloppy.length >= 18 && sloppy.length < simplified.length) {
      simplified = sloppy;
    }
  }

  const finalIndices = simplified.length >= 12 ? simplified : baseGeo.indices;

  // Compact only referenced vertices so LOD1/LOD2 vertex buffers shrink proportionally
  const used = new Map();
  const newPositions = [];
  const newNormals = [];
  const newUvs = [];
  const remapped = new Uint32Array(finalIndices.length);

  for (let i = 0; i < finalIndices.length; i += 1) {
    const oldIdx = finalIndices[i];
    let newIdx = used.get(oldIdx);
    if (newIdx === undefined) {
      newIdx = newPositions.length / 3;
      used.set(oldIdx, newIdx);
      newPositions.push(
        baseGeo.positions[oldIdx * 3],
        baseGeo.positions[oldIdx * 3 + 1],
        baseGeo.positions[oldIdx * 3 + 2]
      );
      newNormals.push(
        baseGeo.normals[oldIdx * 3],
        baseGeo.normals[oldIdx * 3 + 1],
        baseGeo.normals[oldIdx * 3 + 2]
      );
      newUvs.push(baseGeo.uvs[oldIdx * 2], baseGeo.uvs[oldIdx * 2 + 1]);
    }
    remapped[i] = newIdx;
  }

  return {
    positions: new Float32Array(newPositions),
    normals: new Float32Array(newNormals),
    uvs: new Float32Array(newUvs),
    indices: remapped
  };
}

const ASSET_DEFINITIONS = [
  { id: 'sanctum_obelisk', category: 'hero', theme: 'runic_stone', prefix: 'Obelisk', texSize: 512, roughness: 0.72, metalness: 0.18 },
  { id: 'arcane_waystone_arch', category: 'hero', theme: 'runic_stone', prefix: 'Waystone', texSize: 512, roughness: 0.76, metalness: 0.14 },
  { id: 'destructible_crate', category: 'standard', theme: 'oak_iron', prefix: 'Crate', texSize: 256, roughness: 0.74, metalness: 0.28 },
  { id: 'destructible_urn', category: 'standard', theme: 'terracotta_rune', prefix: 'Urn', texSize: 256, roughness: 0.56, metalness: 0.22 },
  { id: 'bridge_lantern_post', category: 'standard', theme: 'oak_iron', prefix: 'Lantern', texSize: 256, roughness: 0.62, metalness: 0.42 },
  { id: 'ancient_ruin_column', category: 'environment', theme: 'weathered_masonry', prefix: 'RuinColumn', texSize: 256, roughness: 0.86, metalness: 0.04 },
  { id: 'stone_bridge_arch', category: 'environment', theme: 'weathered_masonry', prefix: 'StoneBridge', texSize: 512, roughness: 0.84, metalness: 0.05 }
];

async function run() {
  const io = new NodeIO();
  const texOutDir = path.join(SOURCE_DIR, 'textures');
  await fs.mkdir(texOutDir, { recursive: true });

  const cachedThemes = new Map();

  for (const def of ASSET_DEFINITIONS) {
    const outDir = path.join(SOURCE_DIR, def.category);
    await fs.mkdir(outDir, { recursive: true });

    const themeKey = `${def.theme}_${def.texSize}`;
    if (!cachedThemes.has(themeKey)) {
      const texSet = synthesizeTextureTheme(def.theme, def.texSize);
      await fs.writeFile(path.join(texOutDir, `${themeKey}_albedo.png`), texSet.albedo);
      await fs.writeFile(path.join(texOutDir, `${themeKey}_normal.png`), texSet.normal);
      await fs.writeFile(path.join(texOutDir, `${themeKey}_orm.png`), texSet.orm);
      if (texSet.emissive) {
        await fs.writeFile(path.join(texOutDir, `${themeKey}_emissive.png`), texSet.emissive);
      }
      cachedThemes.set(themeKey, texSet);
    }
    const texSet = cachedThemes.get(themeKey);

    const doc = new Document();
    const buffer = doc.createBuffer('main');
    const scene = doc.createScene(def.id);

    const baseColorTex = doc
      .createTexture(`${themeKey}_albedo`)
      .setMimeType('image/png')
      .setImage(texSet.albedo);
    const normalTex = doc
      .createTexture(`${themeKey}_normal`)
      .setMimeType('image/png')
      .setImage(texSet.normal);
    const ormTex = doc
      .createTexture(`${themeKey}_orm`)
      .setMimeType('image/png')
      .setImage(texSet.orm);

    const mat = doc
      .createMaterial(`${def.prefix}PBRMaterial`)
      .setBaseColorTexture(baseColorTex)
      .setNormalTexture(normalTex)
      .setMetallicRoughnessTexture(ormTex)
      .setOcclusionTexture(ormTex)
      .setRoughnessFactor(def.roughness)
      .setMetallicFactor(def.metalness);

    if (texSet.emissive) {
      const emTex = doc
        .createTexture(`${themeKey}_emissive`)
        .setMimeType('image/png')
        .setImage(texSet.emissive);
      mat.setEmissiveTexture(emTex).setEmissiveFactor([0.85, 0.95, 1.0]);
    }

    const lod0 = buildAssetGeometry(def.id);
    const lodSpecs = [
      { level: 0, ratio: 1.0, geo: lod0 },
      { level: 1, ratio: 0.56, geo: buildLODVariant(lod0, 0.56) },
      { level: 2, ratio: 0.28, geo: buildLODVariant(lod0, 0.28) }
    ];

    for (const spec of lodSpecs) {
      const g = spec.geo;
      const prim = doc
        .createPrimitive()
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(g.positions).setBuffer(buffer))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(g.normals).setBuffer(buffer))
        .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(g.uvs).setBuffer(buffer))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(g.indices).setBuffer(buffer))
        .setMaterial(mat);

      const mesh = doc.createMesh(`${def.prefix}_LOD${spec.level}`).addPrimitive(prim);
      const node = doc.createNode(`${def.prefix}_LOD${spec.level}`).setMesh(mesh);
      scene.addChild(node);
    }

    const outPath = path.join(outDir, `${def.id}.glb`);
    await io.write(outPath, doc);
    console.log(
      `Generated source GLB: assets/source/${def.category}/${def.id}.glb (LOD0: ${lodSpecs[0].geo.indices.length / 3} tris -> LOD1: ${lodSpecs[1].geo.indices.length / 3} -> LOD2: ${lodSpecs[2].geo.indices.length / 3})`
    );
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

import * as THREE from 'three';
import { GPU_BUDGET_TIERS, evaluateBudgetCompliance } from '../config/GPUBudgets.js';

/**
 * Estimates byte size of a Three.js BufferGeometry in GPU memory.
 * @param {THREE.BufferGeometry} geometry
 */
export function estimateGeometryBytes(geometry) {
  if (!geometry) return 0;
  let bytes = 0;
  const attrs = geometry.attributes || {};
  for (const key of Object.keys(attrs)) {
    const attr = attrs[key];
    if (attr?.array?.byteLength) {
      bytes += attr.array.byteLength;
    }
  }
  if (geometry.index?.array?.byteLength) {
    bytes += geometry.index.array.byteLength;
  }
  return bytes;
}

/**
 * Estimates byte size of a Three.js Texture or CubeTexture in GPU memory (with mipmaps).
 * @param {THREE.Texture} texture
 */
export function estimateTextureBytes(texture) {
  if (!texture) return 0;

  let bpp = 4;
  if (texture.type === THREE.HalfFloatType) bpp = 8;
  else if (texture.type === THREE.FloatType) bpp = 16;

  const mipFactor = texture.generateMipmaps !== false ? 1.3334 : 1.0;

  if (texture.isCubeTexture && Array.isArray(texture.images) && texture.images.length > 0) {
    const face = texture.images[0];
    const w = face?.width || 256;
    const h = face?.height || 256;
    return Math.round(w * h * bpp * 6 * mipFactor);
  }

  const img = texture.image;
  const w = img?.width || img?.videoWidth || 256;
  const h = img?.height || img?.videoHeight || 256;
  return Math.round(w * h * bpp * mipFactor);
}

/**
 * Estimates byte size of a WebGLRenderTarget (including depth/stencil + MSAA samples).
 * @param {THREE.WebGLRenderTarget} target
 */
export function estimateRenderTargetBytes(target) {
  if (!target) return 0;
  const w = target.width || 1;
  const h = target.height || 1;
  const samples = Math.max(1, target.samples || 1);
  const texType = target.texture?.type;
  const colorBpp = texType === THREE.HalfFloatType ? 8 : texType === THREE.FloatType ? 16 : 4;
  const depthBpp = target.depthBuffer ? 4 : 0;
  return Math.round(w * h * (colorBpp + depthBpp) * samples);
}

/**
 * Centralized GPU resource tracker, budget monitor, and deterministic disposer.
 */
export class GPUResourceManager {
  /**
   * @param {typeof GPU_BUDGET_TIERS[keyof typeof GPU_BUDGET_TIERS]} [gpuTier]
   */
  constructor(gpuTier = GPU_BUDGET_TIERS.RTX_3050_4GB) {
    this.gpuTier = gpuTier;
    this.geometries = new Map();
    this.textures = new Map();
    this.materials = new Map();
    this.renderTargets = new Map();
  }

  setGPUTier(gpuTier) {
    if (gpuTier) this.gpuTier = gpuTier;
  }

  registerGeometry(id, geometry, category = 'default') {
    if (!geometry) return geometry;
    const key = id || geometry.uuid;
    const existing = this.geometries.get(key);
    if (existing) {
      existing.refCount += 1;
      return existing.resource;
    }
    this.geometries.set(key, {
      resource: geometry,
      bytes: estimateGeometryBytes(geometry),
      refCount: 1,
      category
    });
    return geometry;
  }

  registerTexture(id, texture, category = 'default') {
    if (!texture) return texture;
    const key = id || texture.uuid;
    const existing = this.textures.get(key);
    if (existing) {
      existing.refCount += 1;
      return existing.resource;
    }
    this.textures.set(key, {
      resource: texture,
      bytes: estimateTextureBytes(texture),
      refCount: 1,
      category
    });
    return texture;
  }

  registerMaterial(id, material, category = 'default') {
    if (!material) return material;
    const key = id || material.uuid;
    const existing = this.materials.get(key);
    if (existing) {
      existing.refCount += 1;
      return existing.resource;
    }
    this.materials.set(key, {
      resource: material,
      refCount: 1,
      category
    });
    return material;
  }

  registerRenderTarget(id, target, category = 'postprocess') {
    if (!target) return target;
    const key = id || target.uuid;
    this.renderTargets.set(key, {
      resource: target,
      bytes: estimateRenderTargetBytes(target),
      category
    });
    return target;
  }

  updateRenderTargetMetrics(id, target) {
    const entry = this.renderTargets.get(id);
    if (entry && target) {
      entry.resource = target;
      entry.bytes = estimateRenderTargetBytes(target);
    }
  }

  /**
   * Walks an Object3D subtree and tracks any unregistered geometries, materials, and maps.
   * @param {THREE.Object3D} root
   * @param {string} [category]
   */
  trackObjectTree(root, category = 'scene') {
    if (!root || typeof root.traverse !== 'function') return;
    root.traverse((obj) => {
      if (obj.geometry) {
        this.registerGeometry(obj.geometry.uuid, obj.geometry, category);
      }
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const mat of mats) {
        if (!mat) continue;
        this.registerMaterial(mat.uuid, mat, category);
        for (const prop of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
          if (mat[prop]) {
            this.registerTexture(mat[prop].uuid, mat[prop], category);
          }
        }
      }
    });
  }

  getMemoryReport() {
    let geometryBytes = 0;
    for (const entry of this.geometries.values()) geometryBytes += entry.bytes;

    let textureBytes = 0;
    for (const entry of this.textures.values()) textureBytes += entry.bytes;

    let renderTargetBytes = 0;
    for (const entry of this.renderTargets.values()) {
      entry.bytes = estimateRenderTargetBytes(entry.resource);
      renderTargetBytes += entry.bytes;
    }

    const totalBytes = geometryBytes + textureBytes + renderTargetBytes;
    const toMB = (b) => Number((b / (1024 * 1024)).toFixed(2));

    const summary = {
      geometryCount: this.geometries.size,
      textureCount: this.textures.size,
      materialCount: this.materials.size,
      renderTargetCount: this.renderTargets.size,
      geometryMemoryMB: toMB(geometryBytes),
      textureMemoryMB: toMB(textureBytes),
      renderTargetMemoryMB: toMB(renderTargetBytes),
      totalEstimatedMB: toMB(totalBytes)
    };

    return {
      ...summary,
      budget: evaluateBudgetCompliance(summary, this.gpuTier)
    };
  }

  disposeCategory(category) {
    for (const [key, entry] of this.geometries.entries()) {
      if (entry.category === category) {
        entry.resource.dispose?.();
        this.geometries.delete(key);
      }
    }
    for (const [key, entry] of this.textures.entries()) {
      if (entry.category === category) {
        entry.resource.dispose?.();
        this.textures.delete(key);
      }
    }
    for (const [key, entry] of this.materials.entries()) {
      if (entry.category === category) {
        entry.resource.dispose?.();
        this.materials.delete(key);
      }
    }
    for (const [key, entry] of this.renderTargets.entries()) {
      if (entry.category === category) {
        entry.resource.dispose?.();
        this.renderTargets.delete(key);
      }
    }
  }

  disposeAll() {
    for (const entry of this.geometries.values()) entry.resource.dispose?.();
    for (const entry of this.textures.values()) entry.resource.dispose?.();
    for (const entry of this.materials.values()) entry.resource.dispose?.();
    for (const entry of this.renderTargets.values()) entry.resource.dispose?.();
    this.geometries.clear();
    this.textures.clear();
    this.materials.clear();
    this.renderTargets.clear();
  }
}

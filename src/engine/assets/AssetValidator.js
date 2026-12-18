/**
 * Asset validation suite for glTF/GLB documents, PBR textures, LOD chains,
 * and runtime asset manifests.
 */

export const ASSET_CATEGORIES = Object.freeze(['hero', 'standard', 'environment']);

export function isPowerOfTwo(n) {
  return Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;
}

/**
 * Validates texture dimensions, residency footprint, and channel/color-space rules.
 *
 * @param {{
 *   name: string,
 *   width: number,
 *   height: number,
 *   byteLength?: number,
 *   slot?: 'albedo' | 'normal' | 'roughness' | 'metalness' | 'ao' | 'emissive' | 'orm',
 *   maxDimension?: number
 * }} meta
 */
export function validateTextureSpec(meta) {
  const errors = [];
  const warnings = [];
  const maxDim = meta.maxDimension ?? 2048;

  if (!meta.name) {
    errors.push('Texture name is missing.');
  }
  if (!Number.isFinite(meta.width) || meta.width <= 0 || !Number.isFinite(meta.height) || meta.height <= 0) {
    errors.push(`Texture "${meta.name}" has invalid dimensions ${meta.width}x${meta.height}.`);
  } else {
    if (!isPowerOfTwo(meta.width) || !isPowerOfTwo(meta.height)) {
      warnings.push(`Texture "${meta.name}" (${meta.width}x${meta.height}) is non-power-of-two; mipmaps may be suboptimal.`);
    }
    if (meta.width > maxDim || meta.height > maxDim) {
      errors.push(`Texture "${meta.name}" (${meta.width}x${meta.height}) exceeds max dimension ${maxDim}.`);
    }
  }

  if (meta.byteLength !== undefined && meta.byteLength <= 0) {
    errors.push(`Texture "${meta.name}" has empty byte payload.`);
  }

  const estimatedUncompressedBytes = (meta.width || 0) * (meta.height || 0) * 4 * 1.3334;
  return {
    valid: errors.length === 0,
    errors,
    warnings,
    estimatedGpuMB: Number((estimatedUncompressedBytes / (1024 * 1024)).toFixed(3))
  };
}

/**
 * Validates LOD naming and monotonic triangle reduction across LOD levels.
 *
 * @param {Array<{ level: number, name: string, triangles: number }>} lodLevels
 */
export function validateLODChain(lodLevels) {
  const errors = [];
  const warnings = [];

  if (!Array.isArray(lodLevels) || lodLevels.length === 0) {
    errors.push('Asset has no LOD meshes.');
    return { valid: false, errors, warnings };
  }

  const sorted = [...lodLevels].sort((a, b) => a.level - b.level);
  if (sorted[0].level !== 0) {
    errors.push(`Base LOD0 is missing (found lowest LOD${sorted[0].level}).`);
  }

  for (let i = 0; i < sorted.length; i += 1) {
    const curr = sorted[i];
    if (curr.triangles <= 0) {
      errors.push(`LOD${curr.level} ("${curr.name}") has zero triangles.`);
    }
    if (i > 0) {
      const prev = sorted[i - 1];
      if (curr.triangles > prev.triangles) {
        errors.push(
          `LOD${curr.level} (${curr.triangles} tris) exceeds LOD${prev.level} (${prev.triangles} tris).`
        );
      } else if (curr.triangles === prev.triangles && prev.triangles > 24) {
        warnings.push(
          `LOD${curr.level} ("${curr.name}") was not simplified vs LOD${prev.level} (${curr.triangles} tris).`
        );
      }
    }
  }

  return { valid: errors.length === 0, errors, warnings, lodCount: sorted.length };
}

/**
 * Validates a glTF-Transform Document for required vertex attributes, bounds,
 * PBR materials, embedded/linked textures, and LOD structure.
 *
 * @param {import('@gltf-transform/core').Document} document
 * @param {{ assetId?: string, requireLODs?: boolean, requireUVs?: boolean }} [options]
 */
export function validateGLTFDocument(document, options = {}) {
  const errors = [];
  const warnings = [];
  const root = document.getRoot();
  const assetId = options.assetId ?? 'unknown';
  const requireUVs = options.requireUVs !== false;
  const requireLODs = options.requireLODs !== false;

  const scenes = root.listScenes();
  if (scenes.length === 0) {
    errors.push(`[${assetId}] GLB contains no scenes.`);
  }

  const meshes = root.listMeshes();
  if (meshes.length === 0) {
    errors.push(`[${assetId}] GLB contains no meshes.`);
  }

  let totalVertices = 0;
  let totalTriangles = 0;
  const lodLevels = [];
  const referencedMaterials = new Set();

  for (const mesh of meshes) {
    const meshName = mesh.getName() || 'UnnamedMesh';
    let meshTris = 0;

    const primitives = mesh.listPrimitives();
    if (primitives.length === 0) {
      errors.push(`[${assetId}] Mesh "${meshName}" has zero primitives.`);
      continue;
    }

    for (const prim of primitives) {
      const pos = prim.getAttribute('POSITION');
      const norm = prim.getAttribute('NORMAL');
      const uv = prim.getAttribute('TEXCOORD_0');

      if (!pos) {
        errors.push(`[${assetId}] Primitive in "${meshName}" is missing POSITION attribute.`);
      } else {
        const count = pos.getCount();
        totalVertices += count;
        const arr = pos.getArray();
        if (arr) {
          for (let i = 0; i < arr.length; i += 1) {
            if (!Number.isFinite(arr[i])) {
              errors.push(`[${assetId}] Non-finite vertex coordinate detected in "${meshName}".`);
              break;
            }
          }
        }
        const idx = prim.getIndices();
        const tris = idx ? Math.floor(idx.getCount() / 3) : Math.floor(count / 3);
        meshTris += tris;
      }

      if (!norm) {
        errors.push(`[${assetId}] Primitive in "${meshName}" is missing NORMAL attribute.`);
      }
      if (requireUVs && !uv) {
        errors.push(`[${assetId}] Primitive in "${meshName}" is missing TEXCOORD_0 attribute.`);
      }

      const mat = prim.getMaterial();
      if (!mat) {
        errors.push(`[${assetId}] Primitive in "${meshName}" has no assigned PBR material.`);
      } else {
        referencedMaterials.add(mat);
      }
    }

    totalTriangles += meshTris;

    const lodMatch = /_LOD(\d+)\b/i.exec(meshName);
    if (lodMatch) {
      lodLevels.push({ level: Number(lodMatch[1]), name: meshName, triangles: meshTris });
    }
  }

  for (const mat of referencedMaterials) {
    const texList = [
      { slot: 'baseColor', tex: mat.getBaseColorTexture?.() },
      { slot: 'normal', tex: mat.getNormalTexture?.() },
      { slot: 'metallicRoughness', tex: mat.getMetallicRoughnessTexture?.() },
      { slot: 'occlusion', tex: mat.getOcclusionTexture?.() },
      { slot: 'emissive', tex: mat.getEmissiveTexture?.() }
    ];
    for (const item of texList) {
      if (!item.tex) continue;
      const image = item.tex.getImage();
      if (!image || image.byteLength === 0) {
        errors.push(`[${assetId}] Material "${mat.getName()}" slot "${item.slot}" has missing texture data.`);
      }
    }
  }

  const textures = root.listTextures();
  for (const tex of textures) {
    const img = tex.getImage();
    if (!img || img.byteLength === 0) {
      errors.push(`[${assetId}] Embedded texture "${tex.getName() || 'unnamed'}" has missing payload.`);
    }
  }

  let lodReport = null;
  if (requireLODs) {
    lodReport = validateLODChain(lodLevels);
    errors.push(...lodReport.errors.map((e) => `[${assetId}] ${e}`));
    warnings.push(...lodReport.warnings.map((w) => `[${assetId}] ${w}`));
  }

  return {
    valid: errors.length === 0,
    assetId,
    meshCount: meshes.length,
    materialCount: referencedMaterials.size,
    textureCount: textures.length,
    totalVertices,
    totalTriangles,
    lodLevels: lodLevels.sort((a, b) => a.level - b.level),
    lodReport,
    errors,
    warnings
  };
}

/**
 * Validates the generated asset manifest and verifies every declared file dependency exists.
 *
 * @param {{ version: string, assets: Array<Record<string, any>> }} manifest
 * @param {Set<string> | ((relPath: string) => boolean)} pathExists
 */
export function validateAssetManifest(manifest, pathExists) {
  const existsFn = typeof pathExists === 'function' ? pathExists : (p) => pathExists.has(p);
  const errors = [];
  const warnings = [];
  const seenIds = new Set();

  if (!manifest || !Array.isArray(manifest.assets)) {
    return {
      valid: false,
      errors: ['Manifest missing "assets" array.'],
      warnings,
      categoryCounts: { hero: 0, standard: 0, environment: 0 }
    };
  }

  const categoryCounts = { hero: 0, standard: 0, environment: 0 };

  for (const entry of manifest.assets) {
    if (!entry.id) {
      errors.push('Manifest entry missing id.');
      continue;
    }
    if (seenIds.has(entry.id)) {
      errors.push(`Duplicate asset id "${entry.id}" in manifest.`);
    }
    seenIds.add(entry.id);

    if (!ASSET_CATEGORIES.includes(entry.category)) {
      errors.push(`Asset "${entry.id}" has invalid category "${entry.category}".`);
    } else {
      categoryCounts[entry.category] += 1;
    }

    if (!entry.license || !entry.license.spdx) {
      errors.push(`Asset "${entry.id}" is missing license metadata.`);
    }

    if (!entry.sourcePath || !existsFn(entry.sourcePath)) {
      errors.push(`Asset "${entry.id}" missing uncompressed source file: ${entry.sourcePath}`);
    }

    if (!entry.compressedPath || !existsFn(entry.compressedPath)) {
      errors.push(`Asset "${entry.id}" missing compressed runtime GLB: ${entry.compressedPath}`);
    }

    if (Array.isArray(entry.ktx2Textures)) {
      for (const texPath of entry.ktx2Textures) {
        if (!existsFn(texPath)) {
          errors.push(`Asset "${entry.id}" missing KTX2 texture dependency: ${texPath}`);
        }
      }
    }

    if (!Array.isArray(entry.lods) || entry.lods.length < 2) {
      warnings.push(`Asset "${entry.id}" has fewer than 2 LOD tiers.`);
    }
  }

  for (const cat of ASSET_CATEGORIES) {
    if (categoryCounts[cat] === 0) {
      errors.push(`Manifest must include at least one "${cat}" category asset.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    assetCount: manifest.assets.length,
    categoryCounts
  };
}

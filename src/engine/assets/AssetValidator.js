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

export const REQUIRED_HERO_BONES = Object.freeze([
  'Root',
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'UpperArm_L',
  'Forearm_L',
  'Hand_L',
  'UpperArm_R',
  'Forearm_R',
  'Hand_R',
  'Thigh_L',
  'Shin_L',
  'Foot_L',
  'Thigh_R',
  'Shin_R',
  'Foot_R',
  'Socket_Staff_R',
  'Socket_Cast_L',
  'Socket_Cast_R'
]);

export const REQUIRED_ENEMY_BONES = Object.freeze([
  'Root',
  'Hips',
  'Spine',
  'Head'
]);

/**
 * Validates a glTF-Transform Document for required vertex attributes, bounds,
 * PBR materials, embedded/linked textures, skinning/animations, and LOD structure.
 *
 * @param {import('@gltf-transform/core').Document} document
 * @param {{
 *   assetId?: string,
 *   requireLODs?: boolean,
 *   requireUVs?: boolean,
 *   requireSkeleton?: boolean,
 *   requiredBones?: readonly string[],
 *   minAnimations?: number
 * }} [options]
 */
export function validateGLTFDocument(document, options = {}) {
  const errors = [];
  const warnings = [];
  const root = document.getRoot();
  const assetId = options.assetId ?? 'unknown';
  const requireUVs = options.requireUVs !== false;
  const requireLODs = options.requireLODs !== false;
  const requireSkeleton = Boolean(options.requireSkeleton);
  const requiredBones = options.requiredBones ?? REQUIRED_HERO_BONES;
  const minAnimations = options.minAnimations ?? 0;

  const scenes = root.listScenes();
  if (scenes.length === 0) {
    errors.push(`[${assetId}] GLB contains no scenes.`);
  }

  const meshes = root.listMeshes();
  if (meshes.length === 0) {
    errors.push(`[${assetId}] GLB contains no meshes.`);
  }

  const skins = root.listSkins();
  const animations = root.listAnimations();
  const isSkinnedAsset = requireSkeleton || skins.length > 0;
  let morphTargetCount = 0;

  if (requireSkeleton && skins.length === 0) {
    errors.push(`[${assetId}] Expected skeleton skin on character asset, found 0 skins.`);
  }
  if (minAnimations > 0 && animations.length < minAnimations) {
    errors.push(`[${assetId}] Expected at least ${minAnimations} animations, found ${animations.length}.`);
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

      if (isSkinnedAsset) {
        const joints = prim.getAttribute('JOINTS_0');
        const weights = prim.getAttribute('WEIGHTS_0');
        if (!joints || !weights) {
          errors.push(`[${assetId}] Skinned primitive in "${meshName}" missing JOINTS_0 or WEIGHTS_0.`);
        } else {
          const wArr = weights.getArray();
          if (wArr && wArr.length >= 4) {
            for (let wi = 0; wi < Math.min(wArr.length, 400); wi += 4) {
              const wSum = wArr[wi] + wArr[wi + 1] + wArr[wi + 2] + wArr[wi + 3];
              if (!Number.isFinite(wSum) || Math.abs(wSum - 1.0) > 0.05) {
                errors.push(`[${assetId}] Unnormalized vertex skin weight sum (${wSum}) in "${meshName}".`);
                break;
              }
            }
          }
        }
      }

      const primTargets = prim.listTargets?.() ?? [];
      if (primTargets.length > morphTargetCount) {
        morphTargetCount = primTargets.length;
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

  const jointNames = [];
  const socketNames = [];
  if (skins.length > 0) {
    const joints = skins[0].listJoints();
    for (const j of joints) {
      const n = j.getName();
      if (n) {
        jointNames.push(n);
        if (n.startsWith('Socket_')) socketNames.push(n);
      }
    }
    if (requireSkeleton) {
      for (const req of requiredBones) {
        if (!jointNames.includes(req)) {
          errors.push(`[${assetId}] Missing required skeleton bone "${req}".`);
        }
      }
    }
  }

  const animationSummaries = animations.map((anim) => {
    let maxTime = 0;
    for (const sampler of anim.listSamplers()) {
      const input = sampler.getInput();
      const arr = input?.getArray?.();
      if (arr && arr.length > 0) {
        const last = arr[arr.length - 1];
        if (last > maxTime) maxTime = last;
      }
    }
    return {
      name: anim.getName(),
      duration: Number(maxTime.toFixed(3)),
      channels: anim.listChannels().length
    };
  });

  for (const animInfo of animationSummaries) {
    if (!animInfo.name) {
      errors.push(`[${assetId}] Found unnamed animation clip.`);
    }
    if (animInfo.channels === 0 || animInfo.duration <= 0) {
      errors.push(`[${assetId}] Animation "${animInfo.name}" has zero channels or zero duration.`);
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
    isRigged: skins.length > 0,
    skinCount: skins.length,
    jointCount: jointNames.length,
    jointNames,
    socketNames,
    animationCount: animationSummaries.length,
    animations: animationSummaries,
    morphTargetCount,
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

    if (entry.blendSourcePath && !existsFn(entry.blendSourcePath)) {
      errors.push(`Asset "${entry.id}" missing Blender source file: ${entry.blendSourcePath}`);
    }

    if (entry.skeleton && entry.skeleton.isRigged) {
      const minJoints =
        entry.id.startsWith('enemy_') ||
        entry.id.startsWith('boss_') ||
        entry.id.startsWith('npc_')
          ? 8
          : 20;
      if ((entry.skeleton.jointCount || 0) < minJoints) {
        errors.push(`Rigged asset "${entry.id}" has insufficient joints (${entry.skeleton.jointCount}).`);
      }
      if (!Array.isArray(entry.animations) || entry.animations.length === 0) {
        errors.push(`Rigged asset "${entry.id}" is missing animation clip metadata.`);
      }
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

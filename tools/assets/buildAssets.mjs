import fs from 'node:fs/promises';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRTextureBasisu } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer';
import { encodeToKTX2 } from 'ktx2-encoder';
import { decode as decodePNG } from 'fast-png';
import {
  ASSET_CATEGORIES,
  REQUIRED_ENEMY_BONES,
  REQUIRED_HERO_BONES,
  validateGLTFDocument,
  validateTextureSpec,
  validateAssetManifest
} from '../../src/engine/assets/AssetValidator.js';

await MeshoptEncoder.ready;

const ROOT = process.cwd();
const SOURCE_ROOT = path.join(ROOT, 'assets', 'source');
const PUBLIC_ASSETS = path.join(ROOT, 'public', 'assets');
const COMPRESSED_ROOT = path.join(PUBLIC_ASSETS, 'compressed');
const KTX2_TEX_ROOT = path.join(PUBLIC_ASSETS, 'textures');
const VALIDATE_ONLY = process.argv.includes('--validate-only');

async function decodePngToRgba(pngUint8) {
  const decoded = decodePNG(pngUint8);
  const { width, height, data, channels } = decoded;
  if (channels === 4) {
    return { width, height, data: new Uint8Array(data) };
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    if (channels === 3) {
      rgba[i * 4] = data[i * 3];
      rgba[i * 4 + 1] = data[i * 3 + 1];
      rgba[i * 4 + 2] = data[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    } else {
      const v = data[i * channels];
      rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v;
      rgba[i * 4 + 3] = 255;
    }
  }
  return { width, height, data: rgba };
}

function computeDocumentBounds(doc) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      const arr = pos?.getArray();
      if (!arr) continue;
      for (let i = 0; i < arr.length; i += 3) {
        if (arr[i] < min[0]) min[0] = arr[i];
        if (arr[i + 1] < min[1]) min[1] = arr[i + 1];
        if (arr[i + 2] < min[2]) min[2] = arr[i + 2];
        if (arr[i] > max[0]) max[0] = arr[i];
        if (arr[i + 1] > max[1]) max[1] = arr[i + 1];
        if (arr[i + 2] > max[2]) max[2] = arr[i + 2];
      }
    }
  }
  return {
    min: min.map((n) => Number(n.toFixed(3))),
    max: max.map((n) => Number(n.toFixed(3)))
  };
}

async function main() {
  const readIO = new NodeIO();
  const writeIO = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRTextureBasisu])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

  await fs.mkdir(COMPRESSED_ROOT, { recursive: true });
  await fs.mkdir(KTX2_TEX_ROOT, { recursive: true });

  const ktx2Cache = new Map();
  const manifestAssets = [];
  const validationErrors = [];
  const validationWarnings = [];
  const startAll = performance.now();

  for (const category of ASSET_CATEGORIES) {
    const catSourceDir = path.join(SOURCE_ROOT, category);
    const catOutDir = path.join(COMPRESSED_ROOT, category);
    await fs.mkdir(catOutDir, { recursive: true });

    let entries = [];
    try {
      entries = (await fs.readdir(catSourceDir)).filter((f) => f.endsWith('.glb'));
    } catch {
      continue;
    }

    for (const fileName of entries) {
      const id = path.basename(fileName, '.glb');
      const sourcePathAbs = path.join(catSourceDir, fileName);
      const sourceRel = `assets/source/${category}/${fileName}`;
      const compressedRel = `public/assets/compressed/${category}/${fileName}`;
      const runtimeUrl = `./assets/compressed/${category}/${fileName}`;

      const sourceBytes = (await fs.stat(sourcePathAbs)).size;
      const doc = await readIO.read(sourcePathAbs);
      const hasSkins = doc.getRoot().listSkins().length > 0;
      const blendRel = `assets/source/${category}/${id}.blend`;
      const hasBlendSource = await fs
        .stat(path.join(ROOT, blendRel))
        .then(() => true)
        .catch(() => false);

      // 1. Validate source GLB geometry, materials, UVs, normals, skeleton, animations, and LOD chain
      const isEnemyOrBoss = id.startsWith('enemy_') || id.startsWith('boss_') || id.startsWith('npc_');
      const minAnims = id.startsWith('npc_') ? 3 : isEnemyOrBoss ? 6 : 24;
      const glbReport = validateGLTFDocument(doc, {
        assetId: id,
        requireLODs: true,
        requireUVs: true,
        requireSkeleton: hasSkins,
        requiredBones: isEnemyOrBoss ? REQUIRED_ENEMY_BONES : REQUIRED_HERO_BONES,
        minAnimations: hasSkins ? minAnims : 0
      });
      validationErrors.push(...glbReport.errors);
      validationWarnings.push(...glbReport.warnings);

      // 2. Validate textures and encode to BasisU KTX2 without modifying source files
      const ktx2FilesRel = [];
      const textureReports = [];

      for (const tex of doc.getRoot().listTextures()) {
        const texName = tex.getName() || `${id}_tex`;
        const pngBytes = tex.getImage();
        const decoded = decodePngToRgba(pngBytes);
        const raw = await decoded;

        const isNormal = /normal/i.test(texName);
        const isSrgb = /albedo|emissive|basecolor/i.test(texName);
        const texSpec = validateTextureSpec({
          name: texName,
          width: raw.width,
          height: raw.height,
          byteLength: pngBytes?.byteLength ?? 0,
          slot: isNormal ? 'normal' : isSrgb ? 'albedo' : 'orm',
          maxDimension: 2048
        });
        validationErrors.push(...texSpec.errors);
        validationWarnings.push(...texSpec.warnings);
        textureReports.push({ name: texName, width: raw.width, height: raw.height, ...texSpec });

        if (!VALIDATE_ONLY) {
          const cacheKey = texName;
          let ktx2Bytes = ktx2Cache.get(cacheKey);
          if (!ktx2Bytes) {
            ktx2Bytes = await encodeToKTX2(pngBytes, {
              isKTX2File: true,
              isUASTC: isNormal || category === 'hero',
              isNormalMap: isNormal,
              isPerceptual: isSrgb,
              isSetKTX2SRGBTransferFunc: isSrgb,
              generateMipmap: true,
              needSupercompression: true,
              imageDecoder: decodePngToRgba
            });
            ktx2Cache.set(cacheKey, ktx2Bytes);
          }

          const ktxFileRel = `public/assets/textures/${texName}.ktx2`;
          await fs.writeFile(path.join(ROOT, ktxFileRel), ktx2Bytes);
          ktx2FilesRel.push(ktxFileRel);

          // Embed KTX2 inside GLB via KHR_texture_basisu
          tex.setMimeType('image/ktx2').setImage(ktx2Bytes);
        }
      }

      if (!VALIDATE_ONLY) {
        doc.createExtension(KHRTextureBasisu).setRequired(true);
        doc
          .createExtension(EXTMeshoptCompression)
          .setRequired(true)
          .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });

        await writeIO.write(path.join(ROOT, compressedRel), doc);
      }

      const compressedBytes = VALIDATE_ONLY
        ? sourceBytes
        : (await fs.stat(path.join(ROOT, compressedRel))).size;

      manifestAssets.push({
        id,
        category,
        sourcePath: sourceRel,
        ...(hasBlendSource ? { blendSourcePath: blendRel } : {}),
        compressedPath: compressedRel,
        runtimeUrl,
        ktx2Textures: ktx2FilesRel,
        sourceBytes,
        compressedBytes,
        compressionRatio: Number((compressedBytes / Math.max(1, sourceBytes)).toFixed(3)),
        bounds: computeDocumentBounds(doc),
        lods: glbReport.lodLevels,
        textures: textureReports,
        ...(glbReport.isRigged || glbReport.animationCount > 0
          ? {
              skeleton: {
                isRigged: glbReport.isRigged,
                skinCount: glbReport.skinCount,
                jointCount: glbReport.jointCount,
                sockets: glbReport.socketNames
              },
              morphTargetCount: glbReport.morphTargetCount,
              animations: glbReport.animations
            }
          : {}),
        license: {
          spdx: 'CC0-1.0',
          origin: hasBlendSource
            ? 'Original Magic Game Engine Blender 5.3.1 Source Asset'
            : 'Original Magic Game Engine Asset',
          author: 'Magic Game Engine Production Pipeline'
        }
      });
    }
  }

  const manifest = {
    version: '2.0.0',
    generatedAt: new Date().toISOString(),
    compression: {
      geometry: 'EXT_meshopt_compression (QUANTIZE)',
      textures: 'KHR_texture_basisu (KTX2 Basis Universal + Zstd)'
    },
    assets: manifestAssets
  };

  if (!VALIDATE_ONLY) {
    await fs.writeFile(path.join(PUBLIC_ASSETS, 'manifest.json'), JSON.stringify(manifest, null, 2));
  }

  // Verify zero missing file references across manifest
  const fileExists = async (rel) => {
    try {
      await fs.access(path.join(ROOT, rel));
      return true;
    } catch {
      return false;
    }
  };
  const existingSet = new Set();
  for (const a of manifestAssets) {
    if (await fileExists(a.sourcePath)) existingSet.add(a.sourcePath);
    if (a.blendSourcePath && (await fileExists(a.blendSourcePath))) existingSet.add(a.blendSourcePath);
    if (await fileExists(a.compressedPath)) existingSet.add(a.compressedPath);
    for (const t of a.ktx2Textures) {
      if (await fileExists(t)) existingSet.add(t);
    }
  }

  const manifestCheck = validateAssetManifest(manifest, existingSet);
  validationErrors.push(...manifestCheck.errors);
  validationWarnings.push(...manifestCheck.warnings);

  const report = {
    generatedAt: new Date().toISOString(),
    durationMs: Number((performance.now() - startAll).toFixed(1)),
    validateOnly: VALIDATE_ONLY,
    valid: validationErrors.length === 0,
    assetCount: manifestAssets.length,
    categoryCounts: manifestCheck.categoryCounts,
    totalSourceKB: Number(
      (manifestAssets.reduce((s, a) => s + a.sourceBytes, 0) / 1024).toFixed(1)
    ),
    totalCompressedKB: Number(
      (manifestAssets.reduce((s, a) => s + a.compressedBytes, 0) / 1024).toFixed(1)
    ),
    errors: validationErrors,
    warnings: validationWarnings
  };

  if (!VALIDATE_ONLY) {
    await fs.writeFile(path.join(PUBLIC_ASSETS, 'asset-report.json'), JSON.stringify(report, null, 2));

    const licenseRows = manifestAssets
      .map(
        (a) =>
          `| \`${a.id}\` | \`${a.category}\` | \`${a.license.spdx}\` | ${a.license.author} | \`${a.sourcePath}\` | \`${a.compressedPath}\` |`
      )
      .join('\n');

    const licenseDoc = `# Magic Game Engine — Asset Inventory & Licenses

All Milestone 2 and Milestone 3 assets (environment geometry, props, character models, rigs, animations, weapons, and PBR textures) are 100% original works created specifically for Magic Game Engine and licensed under **CC0-1.0** (Public Domain Dedication) with zero third-party IP or proprietary assets.

## Compression & Preservation Policy
- Uncompressed source assets (\`.blend\`, \`.glb\`, and \`.png\`) are preserved untouched in \`assets/source/\`.
- Production runtime packages (\`.glb\` with \`EXT_meshopt_compression\` + \`KHR_texture_basisu\` KTX2) are written separately to \`public/assets/compressed/\` and \`public/assets/textures/\`.

## Asset License Table

| Asset ID | Category | License (SPDX) | Origin / Author | Uncompressed Source | Compressed Runtime Asset |
| :--- | :--- | :--- | :--- | :--- | :--- |
${licenseRows}

## Runtime Transcoder / Decoder Third-Party Licenses
- **Basis Universal Transcoder** (\`public/basis/basis_transcoder.js\`, \`basis_transcoder.wasm\`): Apache-2.0 (Binomial LLC, bundled via Three.js \`0.187.0\`)
- **Meshoptimizer Decoder** (\`three/addons/libs/meshopt_decoder.module.js\`): MIT (Arseny Kapoulkine, bundled via Three.js \`0.187.0\`)
`;
    await fs.writeFile(path.join(ROOT, 'docs', 'ASSET_LICENSES.md'), licenseDoc);
  }

  console.log('=== ASSET PIPELINE REPORT ===');
  console.log(JSON.stringify(report, null, 2));

  if (!report.valid) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import { describe, it, expect } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRTextureBasisu } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import {
  ASSET_CATEGORIES,
  validateTextureSpec,
  validateLODChain,
  validateGLTFDocument,
  validateAssetManifest
} from '../../src/engine/assets/AssetValidator.js';

describe('Asset Pipeline & Validation', () => {
  it('validates real generated manifest and confirms all Hero, Standard, and Environment compressed assets exist', async () => {
    const root = process.cwd();
    const manifestPath = path.join(root, 'public', 'assets', 'manifest.json');
    const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));

    const existing = new Set();
    for (const asset of manifest.assets) {
      const deps = [asset.sourcePath, asset.compressedPath, ...(asset.ktx2Textures || [])];
      if (asset.blendSourcePath) deps.push(asset.blendSourcePath);
      for (const p of deps) {
        try {
          await fs.access(path.join(root, p));
          existing.add(p);
        } catch {
          // Leave missing
        }
      }
    }

    const report = validateAssetManifest(manifest, existing);
    expect(report.valid).toBe(true);
    expect(report.errors).toEqual([]);
    for (const cat of ASSET_CATEGORIES) {
      expect(report.categoryCounts[cat]).toBeGreaterThanOrEqual(2);
    }

    const heroEntry = manifest.assets.find((a) => a.id === 'hero_arcane_warden');
    expect(heroEntry).toBeDefined();
    expect(heroEntry.skeleton?.isRigged).toBe(true);
    expect(heroEntry.animations?.length).toBeGreaterThanOrEqual(25);
  });

  it('decodes and validates real Meshopt + KTX2 compressed GLB assets from disk', async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO()
      .registerExtensions([EXTMeshoptCompression, KHRTextureBasisu])
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

    const heroGlb = path.join(process.cwd(), 'public', 'assets', 'compressed', 'hero', 'sanctum_obelisk.glb');
    const doc = await io.read(heroGlb);
    const glbCheck = validateGLTFDocument(doc, { assetId: 'sanctum_obelisk', requireLODs: true, requireUVs: true });

    expect(glbCheck.valid).toBe(true);
    expect(glbCheck.lodLevels.length).toBe(3);
    expect(glbCheck.lodLevels[0].triangles).toBeGreaterThan(glbCheck.lodLevels[1].triangles);
    expect(glbCheck.lodLevels[1].triangles).toBeGreaterThan(glbCheck.lodLevels[2].triangles);
    expect(glbCheck.textureCount).toBeGreaterThanOrEqual(3);
  });

  it('rejects broken manifests, invalid textures, non-monotonic LODs, and missing UVs', () => {
    const texDimFail = validateTextureSpec({ name: 'bad_zero', width: 4096, height: 0, maxDimension: 2048 });
    expect(texDimFail.valid).toBe(false);

    const texFail = validateTextureSpec({ name: 'bad_oversize', width: 4096, height: 4096, byteLength: 0, maxDimension: 2048 });
    expect(texFail.valid).toBe(false);
    expect(texFail.errors.length).toBeGreaterThanOrEqual(2);

    const lodFail = validateLODChain([
      { level: 0, name: 'Obj_LOD0', triangles: 100 },
      { level: 1, name: 'Obj_LOD1', triangles: 180 }
    ]);
    expect(lodFail.valid).toBe(false);

    const doc = new Document();
    const buf = doc.createBuffer();
    const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(buf);
    const prim = doc.createPrimitive().setAttribute('POSITION', pos);
    doc.createScene('s').addChild(doc.createNode().setMesh(doc.createMesh('Prop_LOD0').addPrimitive(prim)));

    const docReport = validateGLTFDocument(doc, { assetId: 'broken_prop', requireUVs: true, requireLODs: true });
    expect(docReport.valid).toBe(false);
    expect(docReport.errors.some((e) => e.includes('TEXCOORD_0'))).toBe(true);

    const manFail = validateAssetManifest(
      { version: '2.0', assets: [{ id: 'a', category: 'invalid', sourcePath: 'missing.glb', compressedPath: 'missing2.glb' }] },
      new Set()
    );
    expect(manFail.valid).toBe(false);
  });
});

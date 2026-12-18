import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { GPUResourceManager } from '../../src/engine/renderer/GPUResourceManager.js';
import { AssetStreamingManager } from '../../src/engine/assets/AssetStreamingManager.js';
import { GPU_BUDGET_TIERS } from '../../src/engine/config/GPUBudgets.js';

describe('AssetStreamingManager & Resource Disposal', () => {
  it('loads, instantiates LODs, streams by camera distance, and disposes cleanly', async () => {
    const resourceMgr = new GPUResourceManager(GPU_BUDGET_TIERS.RTX_3050_6GB);
    const mockGeo0 = new THREE.BoxGeometry(1, 1, 1);
    const mockGeo1 = new THREE.BoxGeometry(1, 1, 1);
    const spyDisposeGeo = vi.spyOn(mockGeo0, 'dispose');

    const mockMat = new THREE.MeshStandardMaterial();
    const spyDisposeMat = vi.spyOn(mockMat, 'dispose');

    const fakeScene = new THREE.Group();
    const m0 = new THREE.Mesh(mockGeo0, mockMat);
    m0.name = 'Crate_LOD0';
    const m1 = new THREE.Mesh(mockGeo1, mockMat);
    m1.name = 'Crate_LOD1';
    fakeScene.add(m0, m1);

    const streaming = new AssetStreamingManager({
      resourceManager: resourceMgr,
      gltfLoader: {
        loadAsync: vi.fn(async () => ({ scene: fakeScene }))
      }
    });

    streaming.setManifest({
      version: '2.0',
      assets: [
        {
          id: 'destructible_crate',
          category: 'standard',
          runtimeUrl: './assets/compressed/standard/destructible_crate.glb',
          sourceBytes: 20000,
          compressedBytes: 8000
        }
      ]
    });

    const parent = new THREE.Group();
    streaming.registerStreamingAnchor({
      id: 'destructible_crate',
      position: [40, 0, 0],
      loadRadius: 20,
      unloadRadius: 35,
      onAttach: (obj) => parent.add(obj),
      onDetach: (obj) => parent.remove(obj)
    });

    // Camera far -> nothing loaded yet
    await streaming.updateStreaming(new THREE.Vector3(0, 0, 0));
    expect(streaming.getStreamingStats().loadedTemplates).toBe(0);

    // Camera approaches -> streams in LOD instance
    await streaming.updateStreaming(new THREE.Vector3(28, 0, 0));
    expect(streaming.getStreamingStats().loadedTemplates).toBe(1);
    expect(streaming.getStreamingStats().activeInstances).toBe(1);
    expect(parent.children.length).toBe(1);

    // Camera leaves beyond unloadRadius -> detaches and evicts unused template
    await streaming.updateStreaming(new THREE.Vector3(-20, 0, 0));
    expect(parent.children.length).toBe(0);
    expect(streaming.evictUnusedAssets()).toBe(1);
    expect(spyDisposeGeo).toHaveBeenCalledTimes(1);
    expect(spyDisposeMat).toHaveBeenCalledTimes(1);

    streaming.dispose();
    resourceMgr.disposeAll();
  });
});

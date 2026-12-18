import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { GPUResourceManager } from '../../src/engine/renderer/GPUResourceManager.js';
import { MaterialLibrary } from '../../src/engine/renderer/MaterialLibrary.js';
import { CullingSystem } from '../../src/engine/renderer/CullingSystem.js';
import { VegetationSystem } from '../../src/engine/world/VegetationSystem.js';
import { getGraphicsProfile, PROFILE_ORDER } from '../../src/engine/config/GraphicsProfiles.js';
import { GPU_BUDGET_TIERS } from '../../src/engine/config/GPUBudgets.js';

describe('VegetationSystem Instancing & Profile Scaling', () => {
  it('builds instanced grass chunks, flowers, ferns, bushes, and LOD trees with progressive profile density', () => {
    const root = new THREE.Group();
    const resMgr = new GPUResourceManager(GPU_BUDGET_TIERS.RTX_3050_6GB);
    const matLib = new MaterialLibrary(resMgr);
    const culling = new CullingSystem();

    const veg = new VegetationSystem({
      parent: root,
      materialLibrary: matLib,
      cullingSystem: culling,
      sampleHeight: () => 0,
      exclusions: (x, z) => Math.hypot(x, z) < 5
    });

    veg.buildTrees([
      { x: -12, z: -10, scale: 1.1, gold: false, type: 'oak' },
      { x: 14, z: 12, scale: 1.2, gold: true, type: 'pine' }
    ]);
    veg.buildMeadowFoliage();
    veg.buildShoreReeds({ x: 15, z: -12, radiusX: 8, radiusZ: 7, waterY: -0.3 }, []);

    const countsByProfile = {};
    for (const id of PROFILE_ORDER) {
      veg.applyProfile(getGraphicsProfile(id), GPU_BUDGET_TIERS.RTX_3050_6GB);
      countsByProfile[id] = veg.getStats();
    }

    expect(countsByProfile.LOW.trees).toBe(2);
    expect(countsByProfile.LOW.grassTufts).toBeLessThan(countsByProfile.MEDIUM.grassTufts);
    expect(countsByProfile.MEDIUM.grassTufts).toBeLessThan(countsByProfile.HIGH.grassTufts);
    expect(countsByProfile.HIGH.grassTufts).toBeLessThan(countsByProfile.ULTRA.grassTufts);
    expect(countsByProfile.HIGH.ferns).toBeGreaterThan(0);
    expect(countsByProfile.HIGH.bushes).toBeGreaterThan(0);
    expect(countsByProfile.HIGH.wildflowers).toBeGreaterThan(0);

    // Wind update propagates smoothly into shader uniforms
    veg.update(3.5, { windSpeed: 2.1, windDirection: new THREE.Vector2(0.6, 0.8), gustStrength: 0.9 });
    expect(veg.windUniforms.uTime.value).toBe(3.5);
    expect(veg.windUniforms.uWindSpeed.value).toBe(2.1);

    resMgr.disposeAll();
  });
});

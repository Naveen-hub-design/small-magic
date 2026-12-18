import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { GPUResourceManager } from '../../src/engine/renderer/GPUResourceManager.js';
import { GPU_BUDGET_TIERS } from '../../src/engine/config/GPUBudgets.js';

describe('GPUResourceManager', () => {
  it('tracks geometry, texture, and render target memory and disposes by category', () => {
    const mgr = new GPUResourceManager(GPU_BUDGET_TIERS.RTX_2050_4GB);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const disposeGeo = vi.spyOn(geo, 'dispose');

    const data = new Uint8Array(256 * 256 * 4);
    const tex = new THREE.DataTexture(data, 256, 256, THREE.RGBAFormat);
    const disposeTex = vi.spyOn(tex, 'dispose');

    const rt = new THREE.WebGLRenderTarget(1920, 1080, { type: THREE.HalfFloatType });
    const disposeRt = vi.spyOn(rt, 'dispose');

    mgr.registerGeometry('test_geo', geo, 'environment');
    mgr.registerTexture('test_tex', tex, 'environment');
    mgr.registerRenderTarget('test_rt', rt, 'postprocess');

    const report = mgr.getMemoryReport();
    expect(report.geometryCount).toBe(1);
    expect(report.textureCount).toBe(1);
    expect(report.renderTargetCount).toBe(1);
    expect(report.renderTargetMemoryMB).toBeGreaterThan(20);
    expect(report.budget.withinAppBudget).toBe(true);

    mgr.disposeCategory('environment');
    expect(disposeGeo).toHaveBeenCalledTimes(1);
    expect(disposeTex).toHaveBeenCalledTimes(1);
    expect(disposeRt).not.toHaveBeenCalled();

    mgr.disposeAll();
    expect(disposeRt).toHaveBeenCalledTimes(1);
  });
});

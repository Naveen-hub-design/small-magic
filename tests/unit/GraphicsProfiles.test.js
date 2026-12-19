import { describe, it, expect } from 'vitest';
import {
  GPU_BUDGET_TIERS,
  classifyGPUTier,
  evaluateBudgetCompliance
} from '../../src/engine/config/GPUBudgets.js';
import {
  GRAPHICS_PROFILES,
  PROFILE_ORDER,
  getGraphicsProfile
} from '../../src/engine/config/GraphicsProfiles.js';

describe('GPUBudgets, GraphicsProfiles, and HardwareCompatibility', () => {
  it('defines all five graphics profiles in progressive order including VERY_LOW', () => {
    expect(PROFILE_ORDER).toEqual(['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA']);
    for (const id of PROFILE_ORDER) {
      const p = getGraphicsProfile(id);
      expect(p.id).toBe(id);
      expect(p.targetFps).toBe(60);
      expect(p.minScale).toBeLessThanOrEqual(p.maxScale);
    }
    expect(GRAPHICS_PROFILES.VERY_LOW.shadows.maxShadowCasters).toBeLessThanOrEqual(4);
    expect(GRAPHICS_PROFILES.VERY_LOW.shadows.mapSize).toBeLessThan(GRAPHICS_PROFILES.LOW.shadows.mapSize);
    expect(GRAPHICS_PROFILES.VERY_LOW.postProcessing.bloomEnabled).toBe(false);
    expect(GRAPHICS_PROFILES.VERY_LOW.postProcessing.gtaoEnabled).toBe(false);
    expect(GRAPHICS_PROFILES.VERY_LOW.environment.grassCount).toBeLessThan(GRAPHICS_PROFILES.LOW.environment.grassCount);
    expect(GRAPHICS_PROFILES.LOW.shadows.mapSize).toBeLessThan(GRAPHICS_PROFILES.ULTRA.shadows.mapSize);
    expect(GRAPHICS_PROFILES.LOW.environment.grassCount).toBeLessThan(GRAPHICS_PROFILES.HIGH.environment.grassCount);
    expect(GRAPHICS_PROFILES.LOW.environment.waterQuality).toBeLessThan(GRAPHICS_PROFILES.HIGH.environment.waterQuality);
    expect(GRAPHICS_PROFILES.VERY_LOW.textureResolutionScale).toBeLessThan(GRAPHICS_PROFILES.LOW.textureResolutionScale);
    expect(GRAPHICS_PROFILES.LOW.textureResolutionScale).toBeLessThanOrEqual(GRAPHICS_PROFILES.MEDIUM.textureResolutionScale);
    expect(GRAPHICS_PROFILES.MEDIUM.textureResolutionScale).toBeLessThanOrEqual(GRAPHICS_PROFILES.HIGH.textureResolutionScale);
  });

  it('never assumes ambiguous RTX 3050 strings have 6GB VRAM', () => {
    const ambiguous = classifyGPUTier('ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 Laptop GPU Direct3D11 vs_5_0 ps_5_0)');
    expect(ambiguous.id).toBe('RTX_3050_4GB');
    expect(ambiguous.vramMB).toBe(4096);

    const explicit6gb = classifyGPUTier('NVIDIA GeForce RTX 3050 6GB Laptop GPU', { vramMB: 6144 });
    expect(explicit6gb.id).toBe('RTX_3050_6GB');
    expect(explicit6gb.vramMB).toBe(6144);
  });

  it('classifies RTX 2050 and software renderers appropriately', () => {
    expect(classifyGPUTier('NVIDIA GeForce RTX 2050 Laptop GPU').id).toBe('RTX_2050_4GB');
    expect(classifyGPUTier('Google SwiftShader').id).toBe('INTEGRATED_FALLBACK');
    expect(classifyGPUTier('Intel(R) UHD Graphics').id).toBe('INTEGRATED_FALLBACK');
  });

  it('evaluates budget compliance accurately', () => {
    const ok = evaluateBudgetCompliance(
      { totalEstimatedMB: 520, textureMemoryMB: 180 },
      GPU_BUDGET_TIERS.RTX_2050_4GB
    );
    expect(ok.withinAppBudget).toBe(true);
    expect(ok.withinTextureBudget).toBe(true);

    const over = evaluateBudgetCompliance(
      { totalEstimatedMB: 3500, textureMemoryMB: 900 },
      GPU_BUDGET_TIERS.RTX_2050_4GB
    );
    expect(over.withinAppBudget).toBe(false);
    expect(over.withinTextureBudget).toBe(false);
  });
});

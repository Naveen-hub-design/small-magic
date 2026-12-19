import { classifyGPUTier, GPU_BUDGET_TIERS } from './GPUBudgets.js';
import { PROFILE_ORDER, getGraphicsProfile } from './GraphicsProfiles.js';

/**
 * Hardware-adaptive compatibility analyzer.
 * Evaluates GPU capabilities, WebGL/WebGPU feature flags, VRAM hints, CPU core count,
 * system memory, display resolution, and an optional startup performance benchmark
 * without ever altering gameplay speed, physics timestep, or combat damage rules.
 */
export class HardwareCompatibility {
  /**
   * Scores hardware capabilities holistically (never relying solely on GPU name)
   * and returns an initial safe visual profile plus hardware classification telemetry.
   *
   * @param {Record<string, any>} capabilities
   * @param {{ benchmarkFrameMs?: number | null, overrideProfile?: string | null }} [options]
   */
  static assessCapabilities(capabilities = {}, options = {}) {
    const gpuTier = capabilities.gpuTier || classifyGPUTier(capabilities.unmaskedRenderer || capabilities.renderer || '');
    const cpuCores = Number(capabilities.hardwareConcurrency ?? 4);
    const ramGB = capabilities.deviceMemoryGB != null ? Number(capabilities.deviceMemoryGB) : null;
    const maxTex = Number(capabilities.maxTextureSize ?? 8192);
    const maxSamples = Number(capabilities.maxSamples ?? 4);
    const webgpuAvail = Boolean(capabilities.webgpu?.available);
    const webgl2Avail = Boolean(capabilities.webgl2Supported);
    const benchMs = options.benchmarkFrameMs ?? null;

    let score = 50;

    // GPU tier weighting
    if (gpuTier.id === 'INTEGRATED_FALLBACK') score -= 28;
    else if (gpuTier.id === 'RTX_2050_4GB') score += 6;
    else if (gpuTier.id === 'RTX_3050_4GB') score += 14;
    else if (gpuTier.id === 'RTX_3050_6GB') score += 24;
    else if (gpuTier.id === 'HIGH_END_DISCRETE') score += 36;

    // Hardware limits (catch low-spec devices even if renderer string is ambiguous/masked)
    if (cpuCores <= 2) score -= 20;
    else if (cpuCores <= 4) score -= 8;
    else if (cpuCores >= 8) score += 8;

    if (ramGB !== null) {
      if (ramGB <= 2) score -= 22;
      else if (ramGB <= 4) score -= 12;
      else if (ramGB >= 16) score += 6;
    }

    if (maxTex > 0 && maxTex < 4096) score -= 18;
    else if (maxTex >= 16384) score += 4;

    if (maxSamples === 0 || !capabilities.halfFloatRenderTarget) score -= 14;
    if (webgpuAvail) score += 3;

    // Representative startup performance assessment adjustment
    if (benchMs !== null && Number.isFinite(benchMs)) {
      if (benchMs > 28) score -= 24;
      else if (benchMs > 20) score -= 12;
      else if (benchMs < 11) score += 6;
    }

    const clampedScore = Math.max(0, Math.min(100, Math.round(score)));

    let recommendedProfile = gpuTier.recommendedProfile || 'MEDIUM';
    if (clampedScore < 26) {
      recommendedProfile = 'VERY_LOW';
    } else if (clampedScore < 44) {
      recommendedProfile = 'LOW';
    } else if (clampedScore < 66) {
      recommendedProfile = 'MEDIUM';
    } else if (clampedScore < 85) {
      recommendedProfile = 'HIGH';
    } else {
      recommendedProfile = 'ULTRA';
    }

    // Never exceed GPU tier VRAM safety unless manually overridden
    const tierMaxIdx = PROFILE_ORDER.indexOf(
      gpuTier.id === 'INTEGRATED_FALLBACK'
        ? 'LOW'
        : gpuTier.id === 'RTX_2050_4GB' || gpuTier.id === 'RTX_3050_4GB'
          ? 'HIGH'
          : 'ULTRA'
    );
    const recIdx = PROFILE_ORDER.indexOf(recommendedProfile);
    if (tierMaxIdx >= 0 && recIdx > tierMaxIdx) {
      recommendedProfile = PROFILE_ORDER[tierMaxIdx];
    }

    const selectedProfile = options.overrideProfile
      ? getGraphicsProfile(options.overrideProfile).id
      : recommendedProfile;

    return {
      score: clampedScore,
      gpuTierId: gpuTier.id,
      recommendedProfile,
      selectedProfile,
      autoSelected: !options.overrideProfile,
      webgl2Supported: webgl2Avail,
      webgpuAvailable: webgpuAvail,
      cpuCores,
      ramGB,
      maxTextureSize: maxTex,
      benchmarkFrameMs: benchMs !== null ? Number(benchMs.toFixed(2)) : null,
      invariantSimulationGuarantee: true
    };
  }

  /**
   * Executes a brief, deterministic micro-benchmark timing a small warm-up render batch
   * so hardware assessment incorporates live GPU frame execution speed.
   *
   * @param {(dt: number) => void} renderWarmupFrame
   * @param {number} [sampleFrames=4]
   */
  static runStartupPerformanceProbe(renderWarmupFrame, sampleFrames = 4) {
    if (typeof renderWarmupFrame !== 'function') return { avgMs: null, samples: 0 };
    const times = [];
    for (let i = 0; i < sampleFrames; i += 1) {
      const t0 = performance.now();
      renderWarmupFrame(1 / 60);
      times.push(performance.now() - t0);
    }
    const sorted = [...times].sort((a, b) => a - b);
    // Drop the very first cold outlier if >= 3 samples exist
    const sliced = sorted.length >= 3 ? sorted.slice(0, -1) : sorted;
    const avgMs = sliced.reduce((a, b) => a + b, 0) / Math.max(1, sliced.length);
    return {
      avgMs: Number(avgMs.toFixed(2)),
      samples: times.length,
      rawMs: times.map((t) => Number(t.toFixed(2)))
    };
  }

  static getSupportedTiers() {
    return Object.keys(GPU_BUDGET_TIERS);
  }
}

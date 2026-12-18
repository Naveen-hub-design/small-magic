/**
 * GPU memory budgets and hardware tier classification.
 * Enforces explicit engineering limits per GPU family without assuming
 * all RTX 3050 laptops share identical VRAM or compute throughput.
 */

export const GPU_BUDGET_TIERS = Object.freeze({
  INTEGRATED_FALLBACK: Object.freeze({
    id: 'INTEGRATED_FALLBACK',
    label: 'Integrated / Low-VRAM Fallback',
    vramMB: 2048,
    targetAppMemoryMB: 1200,
    maxAppMemoryMB: 1600,
    targetTextureResidencyMB: 350,
    maxTextureResidencyMB: 512,
    recommendedProfile: 'LOW',
    maxShadowMapSize: 1024,
    minInternalScale: 0.55,
    maxInternalScale: 0.85,
    maxParticles: 900,
    lodDistanceScale: 0.65
  }),
  RTX_2050_4GB: Object.freeze({
    id: 'RTX_2050_4GB',
    label: 'RTX 2050 Laptop (4GB)',
    vramMB: 4096,
    targetAppMemoryMB: 2600,
    maxAppMemoryMB: 3072,
    targetTextureResidencyMB: 640,
    maxTextureResidencyMB: 819,
    recommendedProfile: 'MEDIUM',
    maxShadowMapSize: 1536,
    minInternalScale: 0.65,
    maxInternalScale: 0.95,
    maxParticles: 1800,
    lodDistanceScale: 0.82
  }),
  RTX_3050_4GB: Object.freeze({
    id: 'RTX_3050_4GB',
    label: 'RTX 3050 Laptop (4GB)',
    vramMB: 4096,
    targetAppMemoryMB: 2800,
    maxAppMemoryMB: 3072,
    targetTextureResidencyMB: 720,
    maxTextureResidencyMB: 850,
    recommendedProfile: 'MEDIUM',
    maxShadowMapSize: 2048,
    minInternalScale: 0.7,
    maxInternalScale: 1.0,
    maxParticles: 2600,
    lodDistanceScale: 0.95
  }),
  RTX_3050_6GB: Object.freeze({
    id: 'RTX_3050_6GB',
    label: 'RTX 3050 Laptop (6GB)',
    vramMB: 6144,
    targetAppMemoryMB: 4096,
    maxAppMemoryMB: 4608,
    targetTextureResidencyMB: 1280,
    maxTextureResidencyMB: 1536,
    recommendedProfile: 'HIGH',
    maxShadowMapSize: 2048,
    minInternalScale: 0.75,
    maxInternalScale: 1.0,
    maxParticles: 4200,
    lodDistanceScale: 1.0
  }),
  HIGH_END_DISCRETE: Object.freeze({
    id: 'HIGH_END_DISCRETE',
    label: 'Discrete GPU (8GB+)',
    vramMB: 8192,
    targetAppMemoryMB: 5500,
    maxAppMemoryMB: 6400,
    targetTextureResidencyMB: 2048,
    maxTextureResidencyMB: 2560,
    recommendedProfile: 'ULTRA',
    maxShadowMapSize: 3072,
    minInternalScale: 0.85,
    maxInternalScale: 1.0,
    maxParticles: 6500,
    lodDistanceScale: 1.2
  })
});

/**
 * Classifies a WebGL/WebGPU renderer string into a conservative GPU budget tier.
 * Because WebGL debug strings rarely expose exact laptop VRAM for RTX 3050 (4GB vs 6GB),
 * ambiguous RTX 3050 detections default conservatively to RTX_3050_4GB unless
 * explicit 6GB metadata or an explicit override is supplied.
 *
 * @param {string} rendererString
 * @param {{ vramMB?: number, overrideTierId?: string }} [hints]
 * @returns {Readonly<typeof GPU_BUDGET_TIERS[keyof typeof GPU_BUDGET_TIERS]>}
 */
export function classifyGPUTier(rendererString = '', hints = {}) {
  if (hints.overrideTierId && GPU_BUDGET_TIERS[hints.overrideTierId]) {
    return GPU_BUDGET_TIERS[hints.overrideTierId];
  }

  const normalized = String(rendererString).toLowerCase();

  if (!normalized || /swiftshader|llvmpipe|software|microsoft basic/i.test(normalized)) {
    return GPU_BUDGET_TIERS.INTEGRATED_FALLBACK;
  }

  if (/intel|uhd graphics|iris|radeon\(tm\) graphics|vega \d/i.test(normalized) && !/arc|rx [6789]/i.test(normalized)) {
    return GPU_BUDGET_TIERS.INTEGRATED_FALLBACK;
  }

  if (/rtx\s*2050/i.test(normalized)) {
    return GPU_BUDGET_TIERS.RTX_2050_4GB;
  }

  if (/rtx\s*3050/i.test(normalized)) {
    if (hints.vramMB >= 5800 || /\b6\s*gb\b/i.test(normalized)) {
      return GPU_BUDGET_TIERS.RTX_3050_6GB;
    }
    // Conservative default when browser does not expose 4GB vs 6GB distinction.
    return GPU_BUDGET_TIERS.RTX_3050_4GB;
  }

  if (/rtx\s*(3060|3070|3080|3090|4060|4070|4080|4090|50[6789]0)/i.test(normalized)) {
    return GPU_BUDGET_TIERS.HIGH_END_DISCRETE;
  }

  if (/gtx\s*1650|gtx\s*1660|rtx\s*2060|rx\s*6500|arc\s*a3/i.test(normalized)) {
    return GPU_BUDGET_TIERS.RTX_2050_4GB;
  }

  if (hints.vramMB && hints.vramMB >= 6000) {
    return GPU_BUDGET_TIERS.RTX_3050_6GB;
  }

  return GPU_BUDGET_TIERS.RTX_3050_4GB;
}

/**
 * Evaluates current estimated GPU resource usage against a budget tier.
 *
 * @param {{ totalEstimatedMB: number, textureMemoryMB: number }} stats
 * @param {typeof GPU_BUDGET_TIERS[keyof typeof GPU_BUDGET_TIERS]} tier
 */
export function evaluateBudgetCompliance(stats, tier) {
  const totalMB = stats?.totalEstimatedMB ?? 0;
  const texMB = stats?.textureMemoryMB ?? 0;
  return {
    tierId: tier.id,
    withinAppBudget: totalMB <= tier.maxAppMemoryMB,
    withinTextureBudget: texMB <= tier.maxTextureResidencyMB,
    appHeadroomMB: Number((tier.maxAppMemoryMB - totalMB).toFixed(2)),
    textureHeadroomMB: Number((tier.maxTextureResidencyMB - texMB).toFixed(2)),
    utilizationRatio: Number((totalMB / tier.maxAppMemoryMB).toFixed(4))
  };
}

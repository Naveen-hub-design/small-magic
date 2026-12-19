/**
 * Graphics quality profiles (LOW, MEDIUM, HIGH, ULTRA) tailored for
 * 1920x1080 target output across RTX 2050 4GB, RTX 3050 4GB, and RTX 3050 6GB.
 */

export const PROFILE_ORDER = Object.freeze(['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA']);

export const GRAPHICS_PROFILES = Object.freeze({
  VERY_LOW: Object.freeze({
    id: 'VERY_LOW',
    label: 'Very Low (Integrated / Low-Spec)',
    targetFps: 60,
    adaptiveResolution: true,
    initialScale: 0.58,
    minScale: 0.45,
    maxScale: 0.72,
    maxPixelRatio: 1.0,
    textureResolutionScale: 0.25,
    anisotropy: 1,
    shadows: Object.freeze({
      enabled: true,
      mapSize: 256,
      bias: -0.0006,
      normalBias: 0.035,
      frustumHalfExtent: 18,
      maxShadowCasters: 2
    }),
    postProcessing: Object.freeze({
      enabled: true,
      gtaoEnabled: false,
      gtaoScale: 0.5,
      gtaoSamples: 4,
      bloomEnabled: false,
      bloomStrength: 0.0,
      bloomRadius: 0.2,
      bloomThreshold: 1.4,
      colorGradingEnabled: false,
      fxaaEnabled: false
    }),
    environment: Object.freeze({
      grassCount: 650,
      flowerCount: 90,
      particleCount: 55,
      lodDistanceScale: 0.52,
      envMapSize: 64,
      waterQuality: 0
    })
  }),

  LOW: Object.freeze({
    id: 'LOW',
    label: 'Low (Conservative 4GB)',
    targetFps: 60,
    adaptiveResolution: true,
    initialScale: 0.78,
    minScale: 0.6,
    maxScale: 0.9,
    maxPixelRatio: 1.0,
    textureResolutionScale: 0.5,
    anisotropy: 2,
    shadows: Object.freeze({
      enabled: true,
      mapSize: 1024,
      bias: -0.0005,
      normalBias: 0.03,
      frustumHalfExtent: 26,
      maxShadowCasters: 16
    }),
    postProcessing: Object.freeze({
      enabled: true,
      gtaoEnabled: false,
      gtaoScale: 0.5,
      gtaoSamples: 6,
      bloomEnabled: true,
      bloomStrength: 0.2,
      bloomRadius: 0.35,
      bloomThreshold: 1.25,
      colorGradingEnabled: true,
      fxaaEnabled: false
    }),
    environment: Object.freeze({
      grassCount: 1800,
      flowerCount: 220,
      particleCount: 140,
      lodDistanceScale: 0.7,
      envMapSize: 128,
      waterQuality: 0
    })
  }),

  MEDIUM: Object.freeze({
    id: 'MEDIUM',
    label: 'Medium (Balanced 1080p)',
    targetFps: 60,
    adaptiveResolution: true,
    initialScale: 0.92,
    minScale: 0.7,
    maxScale: 1.0,
    maxPixelRatio: 1.25,
    textureResolutionScale: 0.75,
    anisotropy: 4,
    shadows: Object.freeze({
      enabled: true,
      mapSize: 1536,
      bias: -0.00035,
      normalBias: 0.024,
      frustumHalfExtent: 32,
      maxShadowCasters: 32
    }),
    postProcessing: Object.freeze({
      enabled: true,
      gtaoEnabled: false,
      gtaoScale: 0.5,
      gtaoSamples: 8,
      bloomEnabled: true,
      bloomStrength: 0.24,
      bloomRadius: 0.42,
      bloomThreshold: 1.18,
      colorGradingEnabled: true,
      fxaaEnabled: true
    }),
    environment: Object.freeze({
      grassCount: 3800,
      flowerCount: 420,
      particleCount: 280,
      lodDistanceScale: 0.9,
      envMapSize: 256,
      waterQuality: 1
    })
  }),

  HIGH: Object.freeze({
    id: 'HIGH',
    label: 'High (Production 1080p)',
    targetFps: 60,
    adaptiveResolution: true,
    initialScale: 1.0,
    minScale: 0.78,
    maxScale: 1.0,
    maxPixelRatio: 1.5,
    textureResolutionScale: 1.0,
    anisotropy: 8,
    shadows: Object.freeze({
      enabled: true,
      mapSize: 2048,
      bias: -0.00025,
      normalBias: 0.018,
      frustumHalfExtent: 38,
      maxShadowCasters: 64
    }),
    postProcessing: Object.freeze({
      enabled: true,
      gtaoEnabled: true,
      gtaoScale: 0.5,
      gtaoSamples: 8,
      bloomEnabled: true,
      bloomStrength: 0.28,
      bloomRadius: 0.48,
      bloomThreshold: 1.14,
      colorGradingEnabled: true,
      fxaaEnabled: true
    }),
    environment: Object.freeze({
      grassCount: 6800,
      flowerCount: 650,
      particleCount: 480,
      lodDistanceScale: 1.0,
      envMapSize: 256,
      waterQuality: 2
    })
  }),

  ULTRA: Object.freeze({
    id: 'ULTRA',
    label: 'Ultra (Max Visual Fidelity)',
    targetFps: 60,
    adaptiveResolution: true,
    initialScale: 1.0,
    minScale: 0.85,
    maxScale: 1.0,
    maxPixelRatio: 2.0,
    textureResolutionScale: 1.0,
    anisotropy: 16,
    shadows: Object.freeze({
      enabled: true,
      mapSize: 3072,
      bias: -0.0002,
      normalBias: 0.014,
      frustumHalfExtent: 44,
      maxShadowCasters: 128
    }),
    postProcessing: Object.freeze({
      enabled: true,
      gtaoEnabled: true,
      gtaoScale: 0.75,
      gtaoSamples: 12,
      bloomEnabled: true,
      bloomStrength: 0.32,
      bloomRadius: 0.54,
      bloomThreshold: 1.1,
      colorGradingEnabled: true,
      fxaaEnabled: true
    }),
    environment: Object.freeze({
      grassCount: 10000,
      flowerCount: 900,
      particleCount: 720,
      lodDistanceScale: 1.25,
      envMapSize: 512,
      waterQuality: 2
    })
  })
});

export function getGraphicsProfile(id) {
  const key = String(id || 'HIGH').toUpperCase();
  return GRAPHICS_PROFILES[key] ?? GRAPHICS_PROFILES.HIGH;
}

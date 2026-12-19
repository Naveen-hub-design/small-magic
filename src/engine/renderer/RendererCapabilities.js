import { classifyGPUTier } from '../config/GPUBudgets.js';

/**
 * Probes WebGL 2 and experimental WebGPU capabilities without mutating
 * the application canvas context prematurely.
 */
export class RendererCapabilities {
  /**
   * Synchronously probes WebGL 2 capabilities using an offscreen canvas
   * (or injected test factory) and immediately releases the probe context.
   *
   * @param {{
   *   createCanvas?: () => HTMLCanvasElement,
   *   gpuTierOverride?: string,
   *   navigatorRef?: Navigator
   * }} [options]
   */
  static probeSync(options = {}) {
    const createCanvas = options.createCanvas ?? (() => {
      if (typeof document !== 'undefined') {
        return document.createElement('canvas');
      }
      return null;
    });

    const nav = options.navigatorRef ?? (typeof navigator !== 'undefined' ? navigator : undefined);
    const canvas = createCanvas();

    const result = {
      webgl2Supported: false,
      webgpuApiPresent: Boolean(nav && 'gpu' in nav && nav.gpu),
      vendor: 'Unknown',
      renderer: 'Unknown',
      unmaskedVendor: '',
      unmaskedRenderer: '',
      maxTextureSize: 0,
      maxRenderbufferSize: 0,
      maxSamples: 0,
      maxAnisotropy: 1,
      halfFloatRenderTarget: false,
      floatRenderTarget: false,
      devicePixelRatio: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1,
      screenWidth: typeof window !== 'undefined' ? window.screen?.width || window.innerWidth || 1920 : 1920,
      screenHeight: typeof window !== 'undefined' ? window.screen?.height || window.innerHeight || 1080 : 1080,
      hardwareConcurrency: nav?.hardwareConcurrency ?? 4,
      deviceMemoryGB: nav?.deviceMemory ?? null,
      gpuTier: classifyGPUTier('', { overrideTierId: options.gpuTierOverride })
    };

    if (!canvas || typeof canvas.getContext !== 'function') {
      return result;
    }

    const gl = canvas.getContext('webgl2', {
      powerPreference: 'high-performance',
      antialias: false,
      failIfMajorPerformanceCaveat: false
    });

    if (!gl) {
      return result;
    }

    try {
      result.webgl2Supported = true;
      result.vendor = String(gl.getParameter(gl.VENDOR) ?? 'Unknown');
      result.renderer = String(gl.getParameter(gl.RENDERER) ?? 'Unknown');
      result.maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) ?? 0);
      result.maxRenderbufferSize = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) ?? 0);
      result.maxSamples = Number(gl.getParameter(gl.MAX_SAMPLES) ?? 0);

      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        result.unmaskedVendor = String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) ?? '');
        result.unmaskedRenderer = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '');
      }

      const anisoExt =
        gl.getExtension('EXT_texture_filter_anisotropic') ||
        gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      if (anisoExt) {
        result.maxAnisotropy = Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) ?? 1);
      }

      result.floatRenderTarget = Boolean(gl.getExtension('EXT_color_buffer_float'));
      result.halfFloatRenderTarget = Boolean(
        result.floatRenderTarget || gl.getExtension('EXT_color_buffer_half_float')
      );

      const gpuString = result.unmaskedRenderer || result.renderer;
      result.gpuTier = classifyGPUTier(gpuString, {
        overrideTierId: options.gpuTierOverride
      });
    } finally {
      const loseExt = gl.getExtension('WEBGL_lose_context');
      if (loseExt && typeof loseExt.loseContext === 'function') {
        loseExt.loseContext();
      }
    }

    return result;
  }

  /**
   * Performs full capability detection including async WebGPU adapter probing.
   *
   * @param {{
   *   createCanvas?: () => HTMLCanvasElement,
   *   gpuTierOverride?: string,
   *   navigatorRef?: Navigator
   * }} [options]
   */
  static async probeAll(options = {}) {
    const syncCaps = RendererCapabilities.probeSync(options);
    const nav = options.navigatorRef ?? (typeof navigator !== 'undefined' ? navigator : undefined);

    const webgpu = {
      available: false,
      adapterDescription: '',
      maxTextureDimension2D: 0,
      features: [],
      reason: 'navigator.gpu unavailable'
    };

    if (nav && nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
      try {
        const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (adapter) {
          webgpu.available = true;
          webgpu.maxTextureDimension2D = adapter.limits?.maxTextureDimension2D ?? 0;
          webgpu.features = adapter.features ? Array.from(adapter.features) : [];
          if (adapter.info) {
            webgpu.adapterDescription = [
              adapter.info.vendor,
              adapter.info.architecture,
              adapter.info.device,
              adapter.info.description
            ]
              .filter(Boolean)
              .join(' ');
          }
          webgpu.reason = 'WebGPU adapter active';
        } else {
          webgpu.reason = 'No WebGPU adapter returned';
        }
      } catch (error) {
        webgpu.reason = error instanceof Error ? error.message : String(error);
      }
    }

    return {
      ...syncCaps,
      webgpu
    };
  }
}

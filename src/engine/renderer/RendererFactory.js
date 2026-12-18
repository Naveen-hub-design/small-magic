import { WebGLRendererAdapter } from './WebGLRendererAdapter.js';
import { WebGPURendererAdapter } from './WebGPURendererAdapter.js';

/**
 * Factory creating and initializing the active renderer adapter.
 * WebGL 2 is the production baseline; experimental WebGPU is strictly opt-in
 * and safely falls back to WebGL 2 when unavailable unless fallback is disabled.
 */
export class RendererFactory {
  /**
   * @param {{
   *   canvas: HTMLCanvasElement,
   *   preference?: 'webgl2' | 'webgpu',
   *   allowFallback?: boolean,
   *   capabilities?: Record<string, any>,
   *   antialias?: boolean,
   *   powerPreference?: WebGLPowerPreference,
   *   webgpuOptions?: Record<string, any>,
   *   webglOptions?: Record<string, any>
   * }} options
   * @returns {Promise<{
   *   adapter: import('./RendererAbstraction.js').RendererAbstraction,
   *   requestedBackend: string,
   *   activeBackend: string,
   *   fallbackUsed: boolean,
   *   fallbackReason: string | null
   * }>}
   */
  static async create(options) {
    const preference = options.preference === 'webgpu' ? 'webgpu' : 'webgl2';
    const allowFallback = options.allowFallback !== false;

    if (preference === 'webgpu') {
      const webgpuAdapter = new WebGPURendererAdapter({
        canvas: options.canvas,
        antialias: options.antialias,
        powerPreference: options.powerPreference,
        ...(options.webgpuOptions ?? {})
      });

      try {
        await webgpuAdapter.initialize();
        return {
          adapter: webgpuAdapter,
          requestedBackend: 'webgpu',
          activeBackend: 'webgpu',
          fallbackUsed: false,
          fallbackReason: null
        };
      } catch (error) {
        webgpuAdapter.dispose();
        const reason = error instanceof Error ? error.message : String(error);
        if (!allowFallback) {
          throw error;
        }

        const fallbackAdapter = new WebGLRendererAdapter({
          canvas: options.canvas,
          antialias: options.antialias,
          powerPreference: options.powerPreference,
          capabilities: options.capabilities,
          ...(options.webglOptions ?? {})
        });
        await fallbackAdapter.initialize();

        return {
          adapter: fallbackAdapter,
          requestedBackend: 'webgpu',
          activeBackend: 'webgl2',
          fallbackUsed: true,
          fallbackReason: reason
        };
      }
    }

    const webglAdapter = new WebGLRendererAdapter({
      canvas: options.canvas,
      antialias: options.antialias,
      powerPreference: options.powerPreference,
      capabilities: options.capabilities,
      ...(options.webglOptions ?? {})
    });
    await webglAdapter.initialize();

    return {
      adapter: webglAdapter,
      requestedBackend: 'webgl2',
      activeBackend: 'webgl2',
      fallbackUsed: false,
      fallbackReason: null
    };
  }
}

import { describe, it, expect, vi } from 'vitest';
import { RendererCapabilities } from '../../src/engine/renderer/RendererCapabilities.js';

function createMockWebGL2Context(overrides = {}) {
  const loseContext = vi.fn();
  const gl = {
    VENDOR: 0x1f00,
    RENDERER: 0x1f01,
    MAX_TEXTURE_SIZE: 0x0d33,
    MAX_RENDERBUFFER_SIZE: 0x84e8,
    MAX_SAMPLES: 0x8d57,
    getParameter: (param) => {
      const table = {
        0x1f00: 'WebKit',
        0x1f01: 'WebKit WebGL',
        0x0d33: 16384,
        0x84e8: 16384,
        0x8d57: 8,
        0x9245: 'Google Inc. (NVIDIA)',
        0x9246: overrides.unmaskedRenderer ?? 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 6GB Laptop GPU)',
        0x84ff: 16
      };
      return table[param] ?? null;
    },
    getExtension: (name) => {
      if (name === 'WEBGL_debug_renderer_info') {
        return { UNMASKED_VENDOR_WEBGL: 0x9245, UNMASKED_RENDERER_WEBGL: 0x9246 };
      }
      if (name === 'EXT_texture_filter_anisotropic') {
        return { MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff };
      }
      if (name === 'EXT_color_buffer_float' || name === 'EXT_color_buffer_half_float') {
        return {};
      }
      if (name === 'WEBGL_lose_context') {
        return { loseContext };
      }
      return null;
    },
    _loseContextSpy: loseContext
  };
  return gl;
}

describe('RendererCapabilities', () => {
  it('probes WebGL 2 limits, classifies GPU tier, and disposes probe context', () => {
    const mockGl = createMockWebGL2Context();
    const caps = RendererCapabilities.probeSync({
      createCanvas: () => ({
        getContext: (type) => (type === 'webgl2' ? mockGl : null)
      })
    });

    expect(caps.webgl2Supported).toBe(true);
    expect(caps.maxTextureSize).toBe(16384);
    expect(caps.maxAnisotropy).toBe(16);
    expect(caps.floatRenderTarget).toBe(true);
    expect(caps.gpuTier.id).toBe('RTX_3050_6GB');
    expect(mockGl._loseContextSpy).toHaveBeenCalledTimes(1);
  });

  it('probes WebGPU adapter safely when navigator.gpu is exposed', async () => {
    const mockGl = createMockWebGL2Context();
    const caps = await RendererCapabilities.probeAll({
      createCanvas: () => ({
        getContext: (type) => (type === 'webgl2' ? mockGl : null)
      }),
      navigatorRef: {
        hardwareConcurrency: 12,
        gpu: {
          requestAdapter: async () => ({
            limits: { maxTextureDimension2D: 8192 },
            features: new Set(['timestamp-query']),
            info: { vendor: 'nvidia', description: 'RTX 3050' }
          })
        }
      }
    });

    expect(caps.webgpu.available).toBe(true);
    expect(caps.webgpu.maxTextureDimension2D).toBe(8192);
    expect(caps.webgpu.features).toContain('timestamp-query');
  });
});

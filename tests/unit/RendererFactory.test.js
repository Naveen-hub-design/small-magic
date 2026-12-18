import { describe, it, expect, vi } from 'vitest';
import { RendererFactory } from '../../src/engine/renderer/RendererFactory.js';

function createMockCanvas({ supportWebGL2 = true } = {}) {
  const gl = { getExtension: () => null };
  return {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getContext: (type) => (type === 'webgl2' && supportWebGL2 ? gl : null)
  };
}

function createMockNativeRenderer() {
  return {
    outputColorSpace: '',
    toneMapping: 0,
    toneMappingExposure: 1,
    shadowMap: { enabled: false, type: 0, autoUpdate: false, needsUpdate: false },
    info: {
      autoReset: true,
      reset: vi.fn(),
      render: { calls: 12, triangles: 4800 },
      programs: [{}, {}],
      memory: { geometries: 4, textures: 5 }
    },
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    render: vi.fn(),
    compileAsync: vi.fn(async () => {}),
    dispose: vi.fn()
  };
}

describe('RendererFactory', () => {
  it('initializes WebGL 2 as default production baseline', async () => {
    const native = createMockNativeRenderer();
    const res = await RendererFactory.create({
      canvas: createMockCanvas(),
      preference: 'webgl2',
      webglOptions: {
        rendererFactory: () => native
      }
    });

    expect(res.activeBackend).toBe('webgl2');
    expect(res.fallbackUsed).toBe(false);
    expect(res.adapter.isExperimental).toBe(false);
    res.adapter.dispose();
    expect(native.dispose).toHaveBeenCalledTimes(1);
  });

  it('independently initializes experimental WebGPU adapter when supported', async () => {
    const mockWebGPURenderer = {
      ...createMockNativeRenderer(),
      init: vi.fn(async () => {})
    };

    const res = await RendererFactory.create({
      canvas: createMockCanvas(),
      preference: 'webgpu',
      webgpuOptions: {
        navigatorRef: { gpu: {} },
        moduleLoader: async () => ({
          WebGPURenderer: function MockWebGPURenderer() {
            return mockWebGPURenderer;
          }
        })
      }
    });

    expect(res.activeBackend).toBe('webgpu');
    expect(res.fallbackUsed).toBe(false);
    expect(res.adapter.isExperimental).toBe(true);
    expect(mockWebGPURenderer.init).toHaveBeenCalledTimes(1);
    res.adapter.dispose();
  });

  it('falls back cleanly to WebGL 2 when WebGPU is unavailable', async () => {
    const native = createMockNativeRenderer();
    const res = await RendererFactory.create({
      canvas: createMockCanvas(),
      preference: 'webgpu',
      allowFallback: true,
      webgpuOptions: {
        navigatorRef: {}
      },
      webglOptions: {
        rendererFactory: () => native
      }
    });

    expect(res.requestedBackend).toBe('webgpu');
    expect(res.activeBackend).toBe('webgl2');
    expect(res.fallbackUsed).toBe(true);
    expect(res.fallbackReason).toContain('navigator.gpu');
    res.adapter.dispose();
  });
});

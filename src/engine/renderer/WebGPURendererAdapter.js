import * as THREE from 'three';
import { RendererAbstraction } from './RendererAbstraction.js';

export class WebGPUUnsupportedError extends Error {
  constructor(message = 'WebGPU is unavailable or failed to initialize on this device.') {
    super(message);
    this.name = 'WebGPUUnsupportedError';
  }
}

/**
 * Experimental WebGPU renderer adapter.
 * Dynamically loads `three/webgpu` only when explicitly selected or tested so the
 * production WebGL 2 bundle never pays WebGPU startup cost or fails on WebGL2-only browsers.
 */
export class WebGPURendererAdapter extends RendererAbstraction {
  /**
   * @param {{
   *   canvas: HTMLCanvasElement,
   *   antialias?: boolean,
   *   powerPreference?: string,
   *   navigatorRef?: Navigator,
   *   moduleLoader?: () => Promise<any>
   * }} options
   */
  constructor(options) {
    super({ backend: 'webgpu', isExperimental: true });
    this.canvas = options.canvas;
    this.antialias = options.antialias ?? true;
    this.powerPreference = options.powerPreference ?? 'high-performance';
    this.navigatorRef = options.navigatorRef ?? (typeof navigator !== 'undefined' ? navigator : undefined);
    this.moduleLoader = options.moduleLoader ?? (() => import('three/webgpu'));
    this.renderer = null;
    this._lastStats = {
      backend: 'webgpu',
      sceneDrawCalls: 0,
      sceneTriangles: 0,
      totalDrawCalls: 0,
      totalTriangles: 0,
      programs: 0,
      geometries: 0,
      textures: 0
    };
  }

  async initialize() {
    if (this.initialized) return;

    if (!this.navigatorRef?.gpu) {
      throw new WebGPUUnsupportedError('navigator.gpu is not exposed in this browser.');
    }

    let webgpuModule;
    try {
      webgpuModule = await this.moduleLoader();
    } catch (error) {
      throw new WebGPUUnsupportedError(
        `Failed to load three/webgpu module: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    const WebGPURendererCtor = webgpuModule?.WebGPURenderer;
    if (typeof WebGPURendererCtor !== 'function') {
      throw new WebGPUUnsupportedError('WebGPURenderer export missing from three/webgpu.');
    }

    this.renderer = new WebGPURendererCtor({
      canvas: this.canvas,
      antialias: this.antialias,
      powerPreference: this.powerPreference,
      forceWebGL: false
    });

    try {
      await this.renderer.init();
    } catch (error) {
      this.renderer.dispose?.();
      this.renderer = null;
      throw new WebGPUUnsupportedError(
        `WebGPURenderer.init() failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    if (this.renderer.shadowMap) {
      this.renderer.shadowMap.enabled = true;
    }

    this.initialized = true;
  }

  getNativeRenderer() {
    return this.renderer;
  }

  getDomElement() {
    return this.canvas;
  }

  resize(width, height, pixelRatio = 1) {
    if (!this.renderer) return;
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    this.renderer.setPixelRatio?.(pixelRatio);
    this.renderer.setSize?.(safeW, safeH, false);
  }

  setToneMapping(toneMapping, exposure = 1.05) {
    if (!this.renderer) return;
    this.renderer.toneMapping = toneMapping;
    this.renderer.toneMappingExposure = exposure;
  }

  setShadowConfig(shadowConfig) {
    if (!this.renderer?.shadowMap) return;
    if (typeof shadowConfig.enabled === 'boolean') {
      this.renderer.shadowMap.enabled = shadowConfig.enabled;
    }
  }

  render(scene, camera) {
    if (!this.renderer) return;
    this.renderer.render(scene, camera);

    const info = this.renderer.info;
    const calls = info?.render?.calls ?? info?.render?.drawCalls ?? 0;
    const tris = info?.render?.triangles ?? 0;

    this._lastStats = {
      backend: 'webgpu',
      sceneDrawCalls: calls,
      sceneTriangles: tris,
      totalDrawCalls: calls,
      totalTriangles: tris,
      programs: info?.programs?.length ?? 0,
      geometries: info?.memory?.geometries ?? 0,
      textures: info?.memory?.textures ?? 0
    };
  }

  async compile(scene, camera) {
    if (!this.renderer) return;
    if (typeof this.renderer.compileAsync === 'function') {
      await this.renderer.compileAsync(scene, camera);
    }
  }

  getRenderStats() {
    return { ...this._lastStats };
  }

  dispose() {
    if (this.disposed) return;
    if (this.renderer && typeof this.renderer.dispose === 'function') {
      this.renderer.dispose();
      this.renderer = null;
    }
    super.dispose();
  }
}

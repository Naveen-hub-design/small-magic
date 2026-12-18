import * as THREE from 'three';
import { RendererAbstraction } from './RendererAbstraction.js';

export class WebGL2UnsupportedError extends Error {
  constructor(message = 'WebGL 2 context could not be created on this device/browser.') {
    super(message);
    this.name = 'WebGL2UnsupportedError';
  }
}

/**
 * Production WebGL 2 renderer adapter.
 * Manages WebGL 2 context creation, ACES filmic tone mapping, soft shadows,
 * post-processing delegation, accurate draw/triangle counting, and context loss recovery.
 */
export class WebGLRendererAdapter extends RendererAbstraction {
  /**
   * @param {{
   *   canvas: HTMLCanvasElement,
   *   antialias?: boolean,
   *   powerPreference?: WebGLPowerPreference,
   *   capabilities?: Record<string, any>,
   *   rendererFactory?: (params: Record<string, any>) => THREE.WebGLRenderer
   * }} options
   */
  constructor(options) {
    super({ backend: 'webgl2', isExperimental: false });
    this.canvas = options.canvas;
    this.antialias = options.antialias ?? true;
    this.powerPreference = options.powerPreference ?? 'high-performance';
    this.capabilities = options.capabilities ?? {};
    this._rendererFactory = options.rendererFactory ?? null;
    this.renderer = null;
    this.postProcessing = null;
    this.contextLost = false;
    this._onContextLost = null;
    this._onContextRestored = null;
    this._lostListener = null;
    this._restoredListener = null;

    this._lastStats = {
      backend: 'webgl2',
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

    const context = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: this.antialias,
      depth: true,
      stencil: true,
      powerPreference: this.powerPreference,
      preserveDrawingBuffer: false
    });

    if (!context) {
      throw new WebGL2UnsupportedError();
    }

    const params = {
      canvas: this.canvas,
      context,
      antialias: this.antialias,
      powerPreference: this.powerPreference,
      stencil: true
    };

    this.renderer = this._rendererFactory
      ? this._rendererFactory(params)
      : new THREE.WebGLRenderer(params);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = true;

    // Disable automatic per-draw info reset so multi-pass post-processing
    // does not overwrite scene draw call & triangle telemetry.
    if (this.renderer.info) {
      this.renderer.info.autoReset = false;
    }

    this._lostListener = (event) => {
      event.preventDefault();
      this.contextLost = true;
      if (this._onContextLost) this._onContextLost(event);
    };
    this._restoredListener = (event) => {
      this.contextLost = false;
      if (this._onContextRestored) this._onContextRestored(event);
    };

    if (typeof this.canvas.addEventListener === 'function') {
      this.canvas.addEventListener('webglcontextlost', this._lostListener, false);
      this.canvas.addEventListener('webglcontextrestored', this._restoredListener, false);
    }

    this.initialized = true;
  }

  /**
   * Attaches the modular post-processing pipeline.
   * @param {import('./PostProcessingPipeline.js').PostProcessingPipeline | null} pipeline
   */
  setPostProcessingPipeline(pipeline) {
    this.postProcessing = pipeline;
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
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(safeW, safeH, false);
    if (this.postProcessing) {
      this.postProcessing.resize(safeW, safeH, pixelRatio);
    }
  }

  setToneMapping(toneMapping, exposure = 1.05) {
    if (!this.renderer) return;
    this.renderer.toneMapping = toneMapping;
    this.renderer.toneMappingExposure = exposure;
  }

  setShadowConfig(shadowConfig) {
    if (!this.renderer) return;
    if (typeof shadowConfig.enabled === 'boolean') {
      this.renderer.shadowMap.enabled = shadowConfig.enabled;
    }
    if (shadowConfig.type !== undefined) {
      this.renderer.shadowMap.type = shadowConfig.type;
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  render(scene, camera, deltaTime = 0.016) {
    if (!this.renderer || this.contextLost) return;

    const info = this.renderer.info;
    if (info && typeof info.reset === 'function') {
      info.reset();
    }

    let sceneCalls = 0;
    let sceneTris = 0;

    if (this.postProcessing && this.postProcessing.isEnabled()) {
      const passMetrics = this.postProcessing.render(deltaTime, () => {
        sceneCalls = info?.render?.calls ?? 0;
        sceneTris = info?.render?.triangles ?? 0;
      });
      if (passMetrics && passMetrics.sceneCalls !== undefined) {
        sceneCalls = passMetrics.sceneCalls;
        sceneTris = passMetrics.sceneTriangles;
      }
    } else {
      this.renderer.render(scene, camera);
      sceneCalls = info?.render?.calls ?? 0;
      sceneTris = info?.render?.triangles ?? 0;
    }

    this._lastStats = {
      backend: 'webgl2',
      sceneDrawCalls: sceneCalls,
      sceneTriangles: sceneTris,
      totalDrawCalls: info?.render?.calls ?? sceneCalls,
      totalTriangles: info?.render?.triangles ?? sceneTris,
      programs: info?.programs?.length ?? 0,
      geometries: info?.memory?.geometries ?? 0,
      textures: info?.memory?.textures ?? 0
    };
  }

  async compile(scene, camera) {
    if (!this.renderer) return;
    if (typeof this.renderer.compileAsync === 'function') {
      await this.renderer.compileAsync(scene, camera);
    } else if (typeof this.renderer.compile === 'function') {
      this.renderer.compile(scene, camera);
    }
  }

  getRenderStats() {
    return { ...this._lastStats };
  }

  onContextLost(cb) {
    this._onContextLost = cb;
  }

  onContextRestored(cb) {
    this._onContextRestored = cb;
  }

  dispose() {
    if (this.disposed) return;
    if (typeof this.canvas?.removeEventListener === 'function') {
      if (this._lostListener) {
        this.canvas.removeEventListener('webglcontextlost', this._lostListener);
      }
      if (this._restoredListener) {
        this.canvas.removeEventListener('webglcontextrestored', this._restoredListener);
      }
    }
    if (this.postProcessing) {
      this.postProcessing.dispose();
      this.postProcessing = null;
    }
    if (this.renderer && typeof this.renderer.dispose === 'function') {
      this.renderer.dispose();
      this.renderer = null;
    }
    super.dispose();
  }
}

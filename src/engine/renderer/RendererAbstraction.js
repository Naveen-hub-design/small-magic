/**
 * Engine-level abstract renderer interface.
 * Decouples world, lighting, VFX, and gameplay systems from raw
 * Three.js WebGLRenderer vs experimental WebGPURenderer APIs.
 */
export class RendererAbstraction {
  /**
   * @param {{ backend: 'webgl2' | 'webgpu', isExperimental?: boolean }} descriptor
   */
  constructor(descriptor) {
    if (new.target === RendererAbstraction) {
      throw new Error('RendererAbstraction cannot be instantiated directly.');
    }
    this.backend = descriptor.backend;
    this.isExperimental = Boolean(descriptor.isExperimental);
    this.initialized = false;
    this.disposed = false;
  }

  /** @returns {Promise<void>} */
  async initialize() {
    throw new Error('initialize() must be implemented by renderer adapter.');
  }

  /** @returns {any} */
  getNativeRenderer() {
    throw new Error('getNativeRenderer() must be implemented by renderer adapter.');
  }

  /** @returns {HTMLCanvasElement|null} */
  getDomElement() {
    throw new Error('getDomElement() must be implemented by renderer adapter.');
  }

  /**
   * @param {number} _width
   * @param {number} _height
   * @param {number} [_pixelRatio]
   */
  resize(_width, _height, _pixelRatio) {
    throw new Error('resize() must be implemented by renderer adapter.');
  }

  /**
   * @param {import('three').Scene} _scene
   * @param {import('three').Camera} _camera
   * @param {number} _deltaTime
   */
  render(_scene, _camera, _deltaTime) {
    throw new Error('render() must be implemented by renderer adapter.');
  }

  /**
   * @param {number} _toneMapping
   * @param {number} _exposure
   */
  setToneMapping(_toneMapping, _exposure) {
    throw new Error('setToneMapping() must be implemented by renderer adapter.');
  }

  /**
   * @param {{ enabled?: boolean, type?: number }} _shadowConfig
   */
  setShadowConfig(_shadowConfig) {
    throw new Error('setShadowConfig() must be implemented by renderer adapter.');
  }

  /**
   * @returns {{
   *   backend: string,
   *   sceneDrawCalls: number,
   *   sceneTriangles: number,
   *   totalDrawCalls: number,
   *   totalTriangles: number,
   *   programs: number,
   *   geometries: number,
   *   textures: number
   * }}
   */
  getRenderStats() {
    throw new Error('getRenderStats() must be implemented by renderer adapter.');
  }

  /** @param {import('three').Scene} _scene @param {import('three').Camera} _camera */
  async compile(_scene, _camera) {
    // Optional precompilation hook.
  }

  dispose() {
    this.disposed = true;
  }
}

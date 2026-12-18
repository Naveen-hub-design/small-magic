import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';

/**
 * Stylized fantasy color grading + subtle atmospheric vignette shader.
 * Operates in linear HDR space prior to OutputPass ACES Filmic tone mapping.
 */
const MagicColorGradingShader = {
  name: 'MagicColorGradingShader',
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.12 },
    uContrast: { value: 1.04 },
    uVignetteIntensity: { value: 0.24 },
    uWarmHighlights: { value: new THREE.Vector3(1.03, 1.005, 0.96) },
    uCoolShadows: { value: new THREE.Vector3(0.96, 0.99, 1.04) }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uVignetteIntensity;
    uniform vec3 uWarmHighlights;
    uniform vec3 uCoolShadows;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Split-tone subtle warm sun highlights + cool twilight shadows
      float highlightWeight = smoothstep(0.25, 1.2, luma);
      vec3 splitTint = mix(uCoolShadows, uWarmHighlights, highlightWeight);
      col *= splitTint;

      // Gentle S-curve contrast around mid-gray
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

      // Soft cinematic vignette
      vec2 centered = vUv - 0.5;
      float distSq = dot(centered, centered);
      float vignette = clamp(1.0 - distSq * uVignetteIntensity * 2.4, 0.55, 1.0);
      col *= vignette;

      gl_FragColor = vec4(col, texel.a);
    }
  `
};

/**
 * Modular WebGL 2 post-processing pipeline.
 * Orchestrates HalfFloat HDR rendering, selective GTAO, HDR bloom,
 * color grading, ACES Filmic output tone mapping, and FXAA.
 */
export class PostProcessingPipeline {
  /**
   * @param {{
   *   renderer: THREE.WebGLRenderer,
   *   scene: THREE.Scene,
   *   camera: THREE.Camera,
   *   resourceManager: import('./GPUResourceManager.js').GPUResourceManager,
   *   width: number,
   *   height: number,
   *   pixelRatio?: number
   * }} options
   */
  constructor(options) {
    this.renderer = options.renderer;
    this.scene = options.scene;
    this.camera = options.camera;
    this.resourceManager = options.resourceManager;
    this.width = Math.max(1, Math.floor(options.width));
    this.height = Math.max(1, Math.floor(options.height));
    this.pixelRatio = options.pixelRatio ?? 1;
    this.enabled = true;
    this._onAfterRenderPass = null;
    this._aoScale = 0.5;

    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(this.width * this.pixelRatio)),
      Math.max(1, Math.floor(this.height * this.pixelRatio)),
      {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter
      }
    );
    rt.texture.name = 'PostProcess.HDR.Buffer1';

    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);

    this.resourceManager.registerRenderTarget('pp_rt1', this.composer.renderTarget1, 'postprocess');
    this.resourceManager.registerRenderTarget('pp_rt2', this.composer.renderTarget2, 'postprocess');

    // 1. Primary HDR scene pass with callback for exact draw/triangle telemetry
    this.renderPass = new RenderPass(this.scene, this.camera);
    const originalRender = this.renderPass.render.bind(this.renderPass);
    this.renderPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
      originalRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      if (this._onAfterRenderPass) {
        this._onAfterRenderPass();
      }
    };
    this.composer.addPass(this.renderPass);

    // 2. Selective half-res GTAO pass (skips sky/water/particles marked excludeFromAO)
    const aoW = Math.max(1, Math.floor(this.width * this.pixelRatio * this._aoScale));
    const aoH = Math.max(1, Math.floor(this.height * this.pixelRatio * this._aoScale));
    this.gtaoPass = new GTAOPass(this.scene, this.camera, aoW, aoH);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.blendIntensity = 0.62;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.45,
      distanceExponent: 1.5,
      thickness: 1.2,
      scale: 1.0,
      samples: 8,
      distanceFallOff: 1.0
    });
    const originalGtaoRender = this.gtaoPass.render.bind(this.gtaoPass);
    this.gtaoPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
      const hidden = [];
      this.scene.traverse((obj) => {
        if (obj.userData?.excludeFromAO && obj.visible) {
          obj.visible = false;
          hidden.push(obj);
        }
      });
      try {
        originalGtaoRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      } finally {
        for (let i = 0; i < hidden.length; i += 1) {
          hidden[i].visible = true;
        }
      }
    };
    this.composer.addPass(this.gtaoPass);

    // 3. HDR UnrealBloomPass for emissive crystals, runes, and lanterns
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      0.46,
      0.55,
      0.92
    );
    this.composer.addPass(this.bloomPass);

    // 4. Stylized Color Grading + Vignette
    this.colorGradingPass = new ShaderPass(MagicColorGradingShader);
    this.composer.addPass(this.colorGradingPass);

    // 5. ACES Filmic Tone Mapping + sRGB OutputPass
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    // 6. Post-tonemap FXAA anti-aliasing
    this.fxaaPass = new FXAAPass();
    this.composer.addPass(this.fxaaPass);
    this._updateFxaaUniforms();
  }

  _updateFxaaUniforms() {
    const effW = Math.max(1, Math.floor(this.width * this.pixelRatio));
    const effH = Math.max(1, Math.floor(this.height * this.pixelRatio));
    if (this.fxaaPass?.material?.uniforms?.resolution) {
      this.fxaaPass.material.uniforms.resolution.value.set(1 / effW, 1 / effH);
    }
  }

  isEnabled() {
    return this.enabled;
  }

  /**
   * Configures pass toggles and quality from a GraphicsProfile.
   * @param {ReturnType<import('../config/GraphicsProfiles.js').getGraphicsProfile>} profile
   */
  applyProfile(profile) {
    const pp = profile.postProcessing;
    this.enabled = pp.enabled !== false;

    this._aoScale = pp.gtaoScale ?? 0.5;
    this.gtaoPass.enabled = Boolean(pp.gtaoEnabled);
    if (pp.gtaoSamples) {
      this.gtaoPass.updateGtaoMaterial({ samples: pp.gtaoSamples });
    }

    this.bloomPass.enabled = Boolean(pp.bloomEnabled);
    this.bloomPass.strength = pp.bloomStrength;
    this.bloomPass.radius = pp.bloomRadius;
    this.bloomPass.threshold = pp.bloomThreshold;

    this.colorGradingPass.enabled = Boolean(pp.colorGradingEnabled);
    this.fxaaPass.enabled = Boolean(pp.fxaaEnabled);

    this.resize(this.width, this.height, this.pixelRatio);
  }

  resize(width, height, pixelRatio = this.pixelRatio) {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.pixelRatio = pixelRatio;

    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);

    // Keep GTAO at configured fraction of effective render resolution
    const effW = Math.max(1, Math.floor(this.width * this.pixelRatio));
    const effH = Math.max(1, Math.floor(this.height * this.pixelRatio));
    this.gtaoPass.setSize(
      Math.max(1, Math.floor(effW * this._aoScale)),
      Math.max(1, Math.floor(effH * this._aoScale))
    );

    this._updateFxaaUniforms();
    this.resourceManager.updateRenderTargetMetrics('pp_rt1', this.composer.renderTarget1);
    this.resourceManager.updateRenderTargetMetrics('pp_rt2', this.composer.renderTarget2);
  }

  render(deltaTime, onAfterScenePass) {
    const info = this.renderer.info;
    let sceneCalls = 0;
    let sceneTriangles = 0;

    this._onAfterRenderPass = () => {
      sceneCalls = info?.render?.calls ?? 0;
      sceneTriangles = info?.render?.triangles ?? 0;
      if (onAfterScenePass) onAfterScenePass();
    };

    this.composer.render(deltaTime);
    this._onAfterRenderPass = null;

    return { sceneCalls, sceneTriangles };
  }

  dispose() {
    this.gtaoPass?.dispose?.();
    this.bloomPass?.dispose?.();
    this.colorGradingPass?.dispose?.();
    this.outputPass?.dispose?.();
    this.fxaaPass?.dispose?.();
    this.composer?.dispose?.();
  }
}

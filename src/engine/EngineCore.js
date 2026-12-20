import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GPU_BUDGET_TIERS, classifyGPUTier } from './config/GPUBudgets.js';
import { getGraphicsProfile } from './config/GraphicsProfiles.js';
import { RendererCapabilities } from './renderer/RendererCapabilities.js';
import { RendererFactory } from './renderer/RendererFactory.js';
import { GPUResourceManager } from './renderer/GPUResourceManager.js';
import { MaterialLibrary } from './renderer/MaterialLibrary.js';
import { LightingManager } from './renderer/LightingManager.js';
import { ShadowManager } from './renderer/ShadowManager.js';
import { PostProcessingPipeline } from './renderer/PostProcessingPipeline.js';
import { ResolutionScaler } from './renderer/ResolutionScaler.js';
import { PerformanceMonitor } from './renderer/PerformanceMonitor.js';
import { EnvironmentRenderer } from './renderer/EnvironmentRenderer.js';
import { CullingSystem } from './renderer/CullingSystem.js';
import { AssetStreamingManager } from './assets/AssetStreamingManager.js';
import { WeatherSystem } from './world/WeatherSystem.js';
import { DestructionSystem } from './physics/DestructionSystem.js';
import { applyWebGPUNodeMaterials } from './renderer/WebGPUNodeMaterials.js';
import { HeroAssetLoader } from './character/HeroAssetLoader.js';
import { CharacterController } from './character/CharacterController.js';
import { PhysicsWorld } from './physics/PhysicsWorld.js';
import { PhysicsBodyFactory } from './physics/PhysicsBodyFactory.js';
import { PhysicsDebugRenderer } from './physics/PhysicsDebugRenderer.js';
import { HardwareCompatibility } from './config/HardwareCompatibility.js';
import { AdaptiveQualityController } from './renderer/AdaptiveQualityController.js';
import { BenchmarkSanctumScene, POND_CENTER, sampleTerrainHeight, sampleWalkableHeight } from '../world/BenchmarkSanctumScene.js';
import { buildSanctumPhysicsColliders } from '../world/SanctumPhysicsColliders.js';
import { CharacterShowcaseScene } from '../world/CharacterShowcaseScene.js';
import { GameplayScene } from '../world/GameplayScene.js';
import { VFXManager } from './vfx/VFXManager.js';
import { MagicAudioManager } from './audio/MagicAudioManager.js';

/**
 * Core Engine orchestrator.
 * Owns renderer lifecycle, graphics profile & GPU budget management,
 * asset streaming, culling/LOD, weather, lighting, destruction scaffolding,
 * benchmark loop, and deterministic shutdown.
 */
export class EngineCore {
  /**
   * @param {{
   *   canvas: HTMLCanvasElement,
   *   rendererPreference?: 'webgl2' | 'webgpu',
   *   initialProfile?: string,
   *   gpuTierOverride?: string,
   *   onTelemetry?: (snapshot: any) => void,
   *   onContextEvent?: (type: 'lost' | 'restored') => void
   * }} options
   */
  constructor(options) {
    this.canvas = options.canvas;
    this.rendererPreference = options.rendererPreference ?? 'webgl2';
    this.initialProfileOverride = options.initialProfile ?? null;
    this.gpuTierOverride = options.gpuTierOverride ?? null;
    this.onTelemetry = options.onTelemetry ?? null;
    this.onContextEvent = options.onContextEvent ?? null;
    this.onPauseStateChange = options.onPauseStateChange ?? null;
    this.onInventoryToggleRequest = options.onInventoryToggleRequest ?? null;
    this.onMapToggleRequest = options.onMapToggleRequest ?? null;
    this.onJournalToggleRequest = options.onJournalToggleRequest ?? null;
    this.onProgressionChange = options.onProgressionChange ?? null;
    this.onMagicChange = options.onMagicChange ?? null;
    this.onWorldChange = options.onWorldChange ?? null;
    this.onDialogueChange = options.onDialogueChange ?? null;
    this.skipAutoLoad = Boolean(options.skipAutoLoad);

    this.capabilities = null;
    this.gpuTier = GPU_BUDGET_TIERS.RTX_3050_4GB;
    this.profile = getGraphicsProfile('HIGH');
    this.rendererSelection = null;
    this.rendererAdapter = null;
    this.postProcessing = null;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.25, 400);
    this.camera.position.set(20, 8.5, 21);

    this.controls = null;
    this.resourceManager = new GPUResourceManager(this.gpuTier);
    this.materialLibrary = new MaterialLibrary(this.resourceManager);
    this.lightingManager = new LightingManager(this.scene, this.resourceManager);
    this.shadowManager = null;
    this.environmentRenderer = new EnvironmentRenderer(this.scene, this.resourceManager);
    this.cullingSystem = new CullingSystem();
    this.assetStreaming = new AssetStreamingManager({
      resourceManager: this.resourceManager
    });
    this.weatherSystem = new WeatherSystem({
      scene: this.scene,
      environmentRenderer: this.environmentRenderer,
      resourceManager: this.resourceManager,
      pondCenter: POND_CENTER
    });
    this.destructionSystem = null;
    this.physicsWorld = new PhysicsWorld({
      gravity: [0, -18.5, 0],
      fixedTimeStep: 1 / 60,
      maxSubSteps: 4
    });
    this.physicsFactory = new PhysicsBodyFactory(this.physicsWorld);
    this.physicsDebugRenderer = null;
    this.vfxManager = null;
    this.audioManager = new MagicAudioManager();
    this.gameplay = null;
    this.skipPerfProbe = Boolean(options.skipPerfProbe);
    this.hardwareAssessment = null;
    this.adaptiveQuality = new AdaptiveQualityController({
      initialProfileId: options.initialProfile || 'HIGH',
      manualOverride: Boolean(options.initialProfile),
      onProfileStep: (nextId) => {
        this._applyVisualProfileInternal(nextId, false);
      }
    });

    this.resolutionScaler = new ResolutionScaler();
    this.performanceMonitor = new PerformanceMonitor({ windowSize: 300 });
    this.world = null;
    this.showcase = null;
    this.heroLoader = new HeroAssetLoader({
      assetStreamingManager: this.assetStreaming,
      resourceManager: this.resourceManager
    });
    this.heroController = null;
    this.sceneMode =
      options.initialMode === 'showcase'
        ? 'showcase'
        : options.initialMode === 'gameplay'
          ? 'gameplay'
          : 'sanctum';
    this.heroInput = {
      forward: 0,
      right: 0,
      sprint: false,
      walkOnly: false
    };
    this._heroTourAccum = 0;
    this._heroPatrolPhase = 0;
    this._userControlledUntilMs = 0;

    this.cameraMode = 'cinematic';
    this._cinematicTime = 0;
    this._elapsedTime = 0;
    this._lastFrameMs = 0;
    this._rafId = 0;
    this._running = false;
    this._logicalWidth = 1920;
    this._logicalHeight = 1080;
    this._devicePixelRatio = 1;
    this._camPosTmp = new THREE.Vector3();
    this._camLookTmp = new THREE.Vector3();
    this._shadowFocus = new THREE.Vector3(0, 0, 0);
    this._hudAccumulator = 0;
    this._streamingCheckAccum = 0;
    this._raycaster = new THREE.Raycaster();
    this._ndcTmp = new THREE.Vector2();
    this.bootTimings = {};
  }

  async initialize(viewportWidth = 1920, viewportHeight = 1080, devicePixelRatio = 1) {
    const bootStart = performance.now();
    this._logicalWidth = Math.max(1, viewportWidth);
    this._logicalHeight = Math.max(1, viewportHeight);
    this._devicePixelRatio = Math.max(1, devicePixelRatio);

    const tProbe0 = performance.now();
    this.capabilities = await RendererCapabilities.probeAll({
      gpuTierOverride: this.gpuTierOverride || undefined
    });
    this.bootTimings.probeMs = Number((performance.now() - tProbe0).toFixed(1));
    this.gpuTier = this.capabilities.gpuTier;
    this.resourceManager.setGPUTier(this.gpuTier);

    const profileId = this.initialProfileOverride || this.gpuTier.recommendedProfile;
    this.profile = getGraphicsProfile(profileId);
    this.materialLibrary.setProfileOptions({
      anisotropy: Math.min(this.profile.anisotropy, this.capabilities.maxAnisotropy || 8),
      textureResolutionScale: this.profile.textureResolutionScale
    });

    const tInit0 = performance.now();
    this.rendererSelection = await RendererFactory.create({
      canvas: this.canvas,
      preference: this.rendererPreference,
      allowFallback: true,
      capabilities: this.capabilities,
      antialias: this.rendererPreference === 'webgpu' || !this.profile.postProcessing.enabled
    });
    this.rendererAdapter = this.rendererSelection.adapter;
    this.bootTimings.rendererInitMs = Number((performance.now() - tInit0).toFixed(1));

    this.rendererAdapter.onContextLost?.(() => {
      if (this.onContextEvent) this.onContextEvent('lost');
    });
    this.rendererAdapter.onContextRestored?.(() => {
      if (this.onContextEvent) this.onContextEvent('restored');
    });

    const nativeRenderer = this.rendererAdapter.getNativeRenderer();
    this.assetStreaming.attachRenderer(nativeRenderer);

    const tEnv0 = performance.now();
    await this.physicsWorld.init();
    this.destructionSystem = new DestructionSystem({
      scene: this.scene,
      sampleHeight: sampleTerrainHeight,
      physicsWorld: this.physicsWorld,
      physicsFactory: this.physicsFactory,
      onImpact: (pos) => {
        const distPond = Math.hypot(pos.x - POND_CENTER.x, pos.z - POND_CENTER.z);
        if (distPond < POND_CENTER.radiusX + 4.5) {
          this.environmentRenderer.triggerWaterRipple(pos.x, pos.z, 1.0);
        }
      }
    });
    this.physicsDebugRenderer = new PhysicsDebugRenderer(this.scene, this.physicsWorld);

    const { sunLight } = this.lightingManager.initializeDefaults();
    this.shadowManager = new ShadowManager(sunLight, this.rendererAdapter);
    this.environmentRenderer.build();
    this.weatherSystem.build();
    this.destructionSystem.initialize();
    this.vfxManager = new VFXManager({
      scene: this.scene,
      backend: this.rendererAdapter.backend,
      profile: this.profile
    });

    if (this.rendererAdapter.backend === 'webgl2') {
      this.lightingManager.bakeIndirectEnvironment(nativeRenderer);

      this.postProcessing = new PostProcessingPipeline({
        renderer: nativeRenderer,
        scene: this.scene,
        camera: this.camera,
        resourceManager: this.resourceManager,
        width: this._logicalWidth,
        height: this._logicalHeight,
        pixelRatio: this._computeEffectivePixelRatio()
      });
      this.rendererAdapter.setPostProcessingPipeline(this.postProcessing);
    }
    this.bootTimings.iblAndPostProcessMs = Number((performance.now() - tEnv0).toFixed(1));

    const tWorld0 = performance.now();
    this.world = new BenchmarkSanctumScene({
      scene: this.scene,
      materialLibrary: this.materialLibrary,
      lightingManager: this.lightingManager,
      environmentRenderer: this.environmentRenderer,
      resourceManager: this.resourceManager,
      cullingSystem: this.cullingSystem,
      assetStreamingManager: this.assetStreaming,
      destructionSystem: this.destructionSystem
    });
    await this.world.build();
    this.sanctumColliderBundles = buildSanctumPhysicsColliders(this.physicsFactory).colliders;

    this.showcase = new CharacterShowcaseScene({
      scene: this.scene,
      materialLibrary: this.materialLibrary,
      resourceManager: this.resourceManager
    });
    this.showcase.build();

    const heroBundle = await this.heroLoader.loadHeroInstance({
      heroAssetId: 'hero_arcane_warden',
      staffAssetId: 'arcane_warden_staff',
      profileId: this.profile.id
    });
    this.heroController = new CharacterController({
      heroBundle,
      sampleGroundY: (x, z) =>
        this.sceneMode === 'showcase'
          ? 0
          : this.gameplay?.sampleActiveGroundHeight?.(x, z) ?? sampleWalkableHeight(x, z),
      boundsRadius: 36,
      initialPosition: [-1.4, sampleWalkableHeight(-1.4, 8.2), 8.2],
      initialYaw: 0.35,
      rootMotionMode: this.sceneMode === 'showcase' ? 'inPlace' : 'extractDelta'
    });
    this.scene.add(this.heroController.root);

    this.gameplay = new GameplayScene({
      scene: this.scene,
      camera: this.camera,
      canvas: this.canvas,
      physicsWorld: this.physicsWorld,
      physicsFactory: this.physicsFactory,
      heroController: this.heroController,
      heroLoader: this.heroLoader,
      assetStreamingManager: this.assetStreaming,
      lightingManager: this.lightingManager,
      weatherSystem: this.weatherSystem,
      sanctumWorld: this.world,
      sanctumColliderBundles: this.sanctumColliderBundles,
      profileId: this.profile.id,
      destructionSystem: this.destructionSystem,
      vfxManager: this.vfxManager,
      audioManager: this.audioManager,
      skipAutoLoad: this.skipAutoLoad,
      onPauseStateChange: (paused) => this.onPauseStateChange?.(paused),
      onInventoryToggleRequest: () => this.onInventoryToggleRequest?.(),
      onMapToggleRequest: () => this.onMapToggleRequest?.(),
      onJournalToggleRequest: () => this.onJournalToggleRequest?.(),
      onProgressionChange: () => this.onProgressionChange?.(),
      onMagicChange: () => this.onMagicChange?.(),
      onWorldChange: () => this.onWorldChange?.(),
      onDialogueChange: (snap) => this.onDialogueChange?.(snap)
    });
    await this.gameplay.ensureEnemyAssetsLoaded?.();

    if (this.rendererAdapter.backend === 'webgpu') {
      await applyWebGPUNodeMaterials(this.scene);
    }
    this.bootTimings.worldBuildMs = Number((performance.now() - tWorld0).toFixed(1));

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 0.45;
    this.controls.maxDistance = 68;
    this.controls.target.set(0, 2.5, 0);
    this.controls.enabled = this.cameraMode === 'orbit' && this.sceneMode !== 'gameplay';

    this.setSceneMode(this.sceneMode);
    this._applyVisualProfileInternal(this.profile.id, false);
    const tCompile0 = performance.now();
    await this.rendererAdapter.compile(this.scene, this.camera);
    this.bootTimings.shaderCompileMs = Number((performance.now() - tCompile0).toFixed(1));

    // Perform brief representative GPU warmup probe to assess real hardware speed alongside GPU tier
    let probeResult = { avgMs: null, samples: 0 };
    if (!this.skipPerfProbe && this.sceneMode === 'gameplay') {
      probeResult = HardwareCompatibility.runStartupPerformanceProbe(
        (dt) => this.rendererAdapter.render(this.scene, this.camera, dt),
        3
      );
    }
    this.hardwareAssessment = HardwareCompatibility.assessCapabilities(this.capabilities, {
      benchmarkFrameMs: probeResult.avgMs,
      overrideProfile: this.initialProfileOverride
    });
    if (!this.initialProfileOverride && this.hardwareAssessment.selectedProfile !== this.profile.id) {
      this._applyVisualProfileInternal(this.hardwareAssessment.selectedProfile, false);
    }
    this.adaptiveQuality.syncProfile(this.profile.id);

    const bootDuration = performance.now() - bootStart;
    this.bootTimings.totalMs = Number(bootDuration.toFixed(1));
    this.performanceMonitor.setLoadingTimeMs(bootDuration);
  }

  _computeEffectivePixelRatio() {
    const cappedDpr = Math.min(this._devicePixelRatio, this.profile.maxPixelRatio);
    return Number((cappedDpr * this.resolutionScaler.getActiveScale()).toFixed(3));
  }

  _applyRendererResolution() {
    if (!this.rendererAdapter) return;
    const effPixelRatio = this._computeEffectivePixelRatio();
    this.camera.aspect = this._logicalWidth / Math.max(1, this._logicalHeight);
    this.camera.updateProjectionMatrix();
    this.rendererAdapter.resize(this._logicalWidth, this._logicalHeight, effPixelRatio);
    this.world?.applyProfile(this.profile, this.gpuTier, effPixelRatio);
    this.weatherSystem?.applyProfile(this.profile, effPixelRatio);
  }

  resize(width, height, devicePixelRatio = this._devicePixelRatio) {
    this._logicalWidth = Math.max(1, width);
    this._logicalHeight = Math.max(1, height);
    this._devicePixelRatio = Math.max(1, devicePixelRatio);
    this._applyRendererResolution();
  }

  applyGraphicsProfile(profileId, isManual = true) {
    if (isManual) {
      this.adaptiveQuality?.setManualProfile(profileId);
    }
    this._applyVisualProfileInternal(profileId, isManual);
  }

  _applyVisualProfileInternal(profileId, _isManual = false) {
    this.profile = getGraphicsProfile(profileId);
    this.resolutionScaler.configureFromProfile(this.profile, this.gpuTier);
    this.materialLibrary.setProfileOptions({
      anisotropy: Math.min(this.profile.anisotropy, this.capabilities?.maxAnisotropy || 8)
    });
    this.heroController?.bundle?.applyProfileQuality(this.profile.id);
    this.gameplay?.setProfile?.(this.profile.id);
    this.vfxManager?.applyProfile(this.profile);
    this.shadowManager?.applyProfile(this.scene, this.profile);
    this.postProcessing?.applyProfile(this.profile);
    this._applyRendererResolution();
    this.performanceMonitor.resetRollingWindow();
  }

  setAutoQualityEnabled(enabled) {
    this.adaptiveQuality?.setAutoEnabled(enabled);
  }

  setPhysicsDebugEnabled(enabled) {
    this.physicsDebugRenderer?.setEnabled(enabled);
  }

  setGPUTierOverride(tierId) {
    const nextTier = classifyGPUTier(this.capabilities?.unmaskedRenderer || '', {
      overrideTierId: tierId || undefined
    });
    this.gpuTier = nextTier;
    this.resourceManager.setGPUTier(nextTier);
    this.resolutionScaler.configureFromProfile(this.profile, this.gpuTier);
    this._applyRendererResolution();
  }

  setAdaptiveResolutionEnabled(enabled) {
    this.resolutionScaler.enabled = Boolean(enabled);
    if (!enabled) {
      this.resolutionScaler.setManualScale(this.profile.initialScale);
    } else {
      this.resolutionScaler.setManualScale(null);
    }
    this._applyRendererResolution();
  }

  setCameraMode(mode) {
    this.cameraMode = mode === 'orbit' ? 'orbit' : 'cinematic';
    if (this.controls) {
      this.controls.enabled = this.cameraMode === 'orbit' && this.sceneMode !== 'gameplay';
      if (this.controls.enabled) {
        if (this.sceneMode === 'showcase') {
          this.controls.target.set(0, 1.0, 0);
        } else {
          this.controls.target.set(0, 2.5, 0);
        }
        this.controls.update();
      }
    }
  }

  setSceneMode(mode) {
    const next = mode === 'showcase' ? 'showcase' : mode === 'gameplay' ? 'gameplay' : 'sanctum';
    const prev = this.sceneMode;
    this.sceneMode = next;
    const isShowcase = next === 'showcase';
    const isGameplay = next === 'gameplay';

    if (prev === 'gameplay' && !isGameplay) {
      this.gameplay?.deactivate();
    }

    if (this.world?.root) this.world.root.visible = !isShowcase;
    this.showcase?.setActive(isShowcase);
    if (this.weatherSystem?.group) {
      this.weatherSystem.group.visible = !isShowcase;
    }

    if (this.scene.fog) {
      this.scene.fog.density = isShowcase ? 0.0012 : 0.0076;
    }

    if (this.controls) {
      this.controls.enabled = this.cameraMode === 'orbit' && !isGameplay;
    }

    if (this.heroController) {
      if (isShowcase) {
        this.heroController.setPhysicsEnabled(false);
        this.heroController.setRootMotionMode('inPlace');
        this.heroController.setPosition(0, 0, 0, 0.25);
        this.heroController.playAnimation('Idle_Breathing', { force: true });
        this.camera.position.set(0.82, 1.34, 2.75);
        this.camera.lookAt(0, 0.90, 0);
      } else if (isGameplay) {
        this.gameplay?.activate();
        this._shadowFocus.copy(this.heroController.position);
      } else {
        this.heroController.setPhysicsEnabled(false);
        this.heroController.setRootMotionMode('extractDelta');
        this.heroController.resetHealth(1.0);
        this.heroController.setPosition(-1.4, sampleWalkableHeight(-1.4, 8.2), 8.2, 0.35);
        this.heroController.playAnimation('Idle_Breathing', { force: true });
        this.camera.fov = 52;
        this.camera.updateProjectionMatrix();
        this._shadowFocus.set(0, 0, 0);
      }
    }

    if (this.controls && !isGameplay) {
      if (isShowcase) {
        this.controls.target.set(0, 1.0, 0);
      } else {
        this.controls.target.set(0, 2.5, 0);
      }
      this.controls.update();
    }
    this.performanceMonitor?.resetRollingWindow();
  }

  setShowcasePreset(presetId) {
    this.showcase?.setPreset(presetId);
    if (this.sceneMode !== 'showcase') {
      this.setSceneMode('showcase');
    }
  }

  setHeroInput(partialInput) {
    Object.assign(this.heroInput, partialInput);
    if (Math.hypot(this.heroInput.forward, this.heroInput.right) > 0.05) {
      this._userControlledUntilMs = performance.now() + 8000;
    }
  }

  playHeroAnimation(clipName) {
    if (!this.heroController) return false;
    this._userControlledUntilMs = performance.now() + 6000;
    if (this.showcase && this.sceneMode === 'showcase' && this.showcase.autoTourActive) {
      this.showcase.autoTourActive = false;
      this.showcase.activePreset = 'fullBody';
    }
    return this.heroController.playAnimation(clipName, { force: true });
  }

  setHeroExpression(expressionName) {
    if (!this.heroController) return;
    this.heroController.animation.setExpressionOverride(expressionName === 'Auto' ? null : expressionName);
  }

  triggerHeroAction(action) {
    if (!this.heroController) return false;
    this._userControlledUntilMs = performance.now() + 6000;
    if (action === 'jump') return this.heroController.triggerJump();
    if (action === 'dodge') return this.heroController.triggerDodge();
    if (action === 'attack') return this.heroController.triggerStaffAttack();
    if (action === 'melee') return this.heroController.triggerMeleeAttack();
    if (action === 'spell') return this.heroController.triggerSpellCast();
    if (action === 'charge') return this.heroController.triggerSpellPrepare();
    if (action === 'hit') return this.heroController.triggerHitReact();
    if (action === 'victory') return this.heroController.triggerVictory();
    return false;
  }

  setTimeOfDay(presetId, immediate = false) {
    this.lightingManager.setTimeOfDay(presetId, immediate);
  }

  setWeather(presetId, immediate = false) {
    this.weatherSystem.setWeather(presetId, immediate);
  }

  triggerDestruction() {
    return this.destructionSystem.triggerNextFracture();
  }

  resetDestructibles() {
    this.destructionSystem.resetAllProps();
  }

  triggerWaterRipple(x = POND_CENTER.x, z = POND_CENTER.z, strength = 1.0) {
    this.environmentRenderer.triggerWaterRipple(x, z, strength);
  }

  handlePointerClick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this._ndcTmp.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this._raycaster.setFromCamera(this._ndcTmp, this.camera);

    const targets = [];
    for (const p of this.destructionSystem.props) {
      if (p.intact) targets.push(p.object);
    }
    for (const w of this.environmentRenderer.waterMeshes) {
      targets.push(w);
    }
    const hits = this._raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return null;

    const hit = hits[0];
    let curr = hit.object;
    while (curr) {
      if (curr.userData?.destructibleId) {
        const dir = this._raycaster.ray.direction.clone();
        this.destructionSystem.fractureProp(curr.userData.destructibleId, dir, 7.5);
        return { type: 'destructible', id: curr.userData.destructibleId };
      }
      curr = curr.parent;
    }

    if (hit.object.name === 'ArcanePondWater' || hit.object.name === 'ArcaneStreamWater') {
      this.environmentRenderer.triggerWaterRipple(hit.point.x, hit.point.z, 1.15);
      return { type: 'water', x: hit.point.x, z: hit.point.z };
    }
    return null;
  }

  runBenchmark(durationSeconds = 5, opts = {}) {
    return new Promise((resolve) => {
      if (!opts.preserveCamera && this.sceneMode !== 'gameplay') {
        this.setCameraMode('cinematic');
        this._cinematicTime = 0;
      }
      this.performanceMonitor.startBenchmark(durationSeconds, (result) => {
        resolve({
          ...result,
          profile: this.profile.id,
          gpuTier: this.gpuTier.id,
          backend: this.rendererAdapter?.backend ?? 'unknown',
          fallbackUsed: this.rendererSelection?.fallbackUsed ?? false,
          culling: this.cullingSystem.getStats(),
          vegetation: this.world?.vegetation.getStats() ?? null,
          streaming: this.assetStreaming.getStreamingStats(),
          destruction: this.destructionSystem.getStats(),
          physicsStepMs: this.physicsWorld.getStats().avgStepTimeMs,
          weather: this.weatherSystem.targetPresetId,
          timeOfDay: this.lightingManager.currentPresetId
        });
      });
    });
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._lastFrameMs = performance.now();

    const tick = (now) => {
      if (!this._running) return;
      this._rafId = requestAnimationFrame(tick);
      this.stepFrame(now);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  stepFrame(nowMs) {
    const rawDeltaMs = Math.max(0.1, nowMs - this._lastFrameMs);
    this._lastFrameMs = nowMs;
    const dt = Math.min(0.1, rawDeltaMs / 1000);
    this._elapsedTime += dt;

    if (this.sceneMode === 'showcase') {
      this.showcase?.update(this._elapsedTime, dt, this.camera, this.heroController, this.cameraMode !== 'orbit');
      if (this.cameraMode === 'orbit' && this.controls) {
        this.controls.update();
      }
    } else if (this.sceneMode === 'gameplay') {
      // Gameplay camera is driven cleanly by GameplayScene -> ThirdPersonCamera
    } else if (this.cameraMode === 'cinematic' && this.world) {
      this._cinematicTime += dt / 24.0;
      this.world.sampleCinematicCamera(this._cinematicTime, this._camPosTmp, this._camLookTmp);
      this.camera.position.copy(this._camPosTmp);
      this.camera.lookAt(this._camLookTmp);
    } else if (this.controls) {
      this.controls.update();
    }

    this.weatherSystem.update(this._elapsedTime, dt, this.camera.position);
    const weatherState = this.weatherSystem.getWeatherState();

    this.lightingManager.setWeatherModifiers({
      sunMultiplier: weatherState.sunMultiplier,
      magicMultiplier: weatherState.magicMultiplier
    });
    this.lightingManager.update(this._elapsedTime, dt);
    const lightingState = this.lightingManager.getLiveLightingState();

    if (this.sceneMode === 'showcase') {
      // Clear crisp studio ambiance during Character Showcase
      this.scene.fog?.color.set('#141c2b');
      this.scene.background = new THREE.Color('#141c2b');
      if (this.environmentRenderer.skyMesh) this.environmentRenderer.skyMesh.visible = false;
      if (this.environmentRenderer.horizonMesh) this.environmentRenderer.horizonMesh.visible = false;
    } else {
      if (this.environmentRenderer.skyMesh) this.environmentRenderer.skyMesh.visible = true;
      if (this.environmentRenderer.horizonMesh) this.environmentRenderer.horizonMesh.visible = true;
      this.environmentRenderer.syncLightingAndWeather(lightingState, weatherState);
      this.environmentRenderer.update(this._elapsedTime);
    }

    if (this.sceneMode === 'gameplay' && this.gameplay) {
      if (!this.gameplay.paused) {
        this.physicsWorld.step(dt, (fixedDt) => {
          this.gameplay.stepFixed(fixedDt);
        });
        this.gameplay.update(dt);
      }
      this.heroController?.bundle?.lodGroup?.update(this.camera);
    } else if (this.heroController) {
      if (this.sceneMode === 'sanctum') {
        const now = performance.now();
        const camDirYaw = Math.atan2(this.camera.position.x - this.heroController.position.x, this.camera.position.z - this.heroController.position.z) + Math.PI;
        if (now > this._userControlledUntilMs) {
          // Ambient grounded Sanctum hero choreography: patrol plaza perimeter & cast arcane salute
          this._heroPatrolPhase = (this._heroPatrolPhase + dt) % 14.0;
          if (this._heroPatrolPhase < 4.5) {
            this.heroController.update(dt, { forward: 0, right: 0, cameraYaw: camDirYaw });
          } else if (this._heroPatrolPhase < 9.5) {
            // Walk gently around Sanctum courtyard approach without foot sliding
            const angle = (this._heroPatrolPhase - 4.5) * 0.45;
            const targetX = -1.4 + Math.sin(angle) * 2.2;
            const targetZ = 8.2 + (Math.cos(angle) - 1.0) * 1.1;
            const dx = targetX - this.heroController.position.x;
            const dz = targetZ - this.heroController.position.z;
            const dist = Math.hypot(dx, dz);
            if (dist > 0.15) {
              const worldMoveYaw = Math.atan2(dx, dz);
              this.heroController.update(dt, { forward: 1, right: 0, walkOnly: true, cameraYaw: worldMoveYaw });
            } else {
              this.heroController.update(dt, { forward: 0, right: 0 });
            }
          } else if (this._heroPatrolPhase < 10.1) {
            if (this.heroController.animation.getCurrentState() !== 'Spell_Prepare') {
              this.heroController.triggerSpellPrepare();
            }
            this.heroController.update(dt, { forward: 0, right: 0 });
          } else if (this._heroPatrolPhase < 12.2) {
            this.heroController.update(dt, { forward: 0, right: 0 });
          } else if (this._heroPatrolPhase < 12.6) {
            if (this.heroController.animation.getCurrentState() !== 'Spell_Cast') {
              this.heroController.triggerSpellCast();
            }
            this.heroController.update(dt, { forward: 0, right: 0 });
          } else {
            this.heroController.update(dt, { forward: 0, right: 0 });
          }
        } else {
          this.heroController.update(dt, { ...this.heroInput, cameraYaw: camDirYaw });
        }
      } else {
        // Showcase mode plays selected or tour clips in place without zero-velocity idle snapping
        this.heroController.update(dt, { forward: 0, right: 0, suppressLocomotion: true });
      }
      this.heroController.bundle.lodGroup.update(this.camera);
    }

    this.destructionSystem.update(dt);
    this.vfxManager?.update(dt);
    this.physicsDebugRenderer?.update();
    if (this.sceneMode === 'sanctum' || this.sceneMode === 'gameplay') {
      this.world?.update(this._elapsedTime, this.camera, weatherState);
    }

    if (this.sceneMode === 'showcase') {
      this._shadowFocus.copy(this.heroController?.position ?? new THREE.Vector3(0, 0, 0));
    } else if (this.sceneMode === 'gameplay' && this.heroController) {
      this._shadowFocus.copy(this.heroController.position);
    } else {
      this._shadowFocus.set(0, 0, 0);
    }
    this.shadowManager?.setSunPosition(lightingState.sunPos);
    this.shadowManager?.update(this._shadowFocus);

    this._streamingCheckAccum += dt;
    if (this._streamingCheckAccum >= 0.4) {
      this._streamingCheckAccum = 0;
      this.assetStreaming.updateStreaming(this.camera.position).catch(() => {});
    }

    const renderStart = performance.now();
    this.rendererAdapter.render(this.scene, this.camera, dt);
    const cpuRenderMs = performance.now() - renderStart;

    const scalerUpdate = this.resolutionScaler.update(rawDeltaMs);
    if (scalerUpdate.changed) {
      this._applyRendererResolution();
    }
    this.adaptiveQuality?.update(rawDeltaMs, this.resolutionScaler.getActiveScale(), this.resolutionScaler.minScale);

    const effDpr = this._computeEffectivePixelRatio();
    const renderStats = this.rendererAdapter.getRenderStats();
    const gpuReport = this.resourceManager.getMemoryReport();

    const snapshot = this.performanceMonitor.recordFrame(rawDeltaMs, renderStats, gpuReport, {
      internalScale: this.resolutionScaler.getActiveScale(),
      renderWidth: Math.round(this._logicalWidth * effDpr),
      renderHeight: Math.round(this._logicalHeight * effDpr)
    });

    snapshot.cpuRenderMs = Number(cpuRenderMs.toFixed(2));
    snapshot.profile = this.profile.id;
    snapshot.gpuTier = this.gpuTier.id;
    snapshot.gpuLabel = this.gpuTier.label;
    snapshot.backend = this.rendererAdapter.backend;
    snapshot.fallbackUsed = this.rendererSelection?.fallbackUsed ?? false;
    snapshot.fallbackReason = this.rendererSelection?.fallbackReason ?? null;
    snapshot.benchmarkRunning = this.performanceMonitor.isBenchmarkRunning();
    snapshot.benchmarkProgress = this.performanceMonitor.getBenchmarkProgress();
    snapshot.timeOfDay = this.lightingManager.currentPresetId;
    snapshot.weather = this.weatherSystem.targetPresetId;
    snapshot.culling = this.cullingSystem.getStats();
    snapshot.destruction = this.destructionSystem.getStats();
    snapshot.sceneMode = this.sceneMode;
    snapshot.hero = this.heroController?.getDiagnostics(this.camera) ?? null;
    snapshot.physics = this.physicsWorld.getStats();
    snapshot.physicsStepMs = snapshot.physics.avgStepTimeMs;
    snapshot.adaptiveQuality = this.adaptiveQuality.getState();
    snapshot.gameplay = this.sceneMode === 'gameplay' ? this.gameplay?.getDiagnostics() ?? null : null;
    snapshot.vfx = this.vfxManager?.getStats() ?? null;
    snapshot.audio = this.audioManager?.getStats() ?? null;

    this._hudAccumulator += rawDeltaMs;
    if (this.onTelemetry && this._hudAccumulator >= 120) {
      this._hudAccumulator = 0;
      this.onTelemetry(snapshot);
    }

    return snapshot;
  }

  getEngineDiagnostics() {
    return {
      capabilities: this.capabilities,
      rendererSelection: {
        requestedBackend: this.rendererSelection?.requestedBackend,
        activeBackend: this.rendererSelection?.activeBackend,
        fallbackUsed: this.rendererSelection?.fallbackUsed,
        fallbackReason: this.rendererSelection?.fallbackReason
      },
      profile: this.profile,
      gpuTier: this.gpuTier,
      snapshot: this.performanceMonitor.getSnapshot(),
      bootTimings: { ...this.bootTimings },
      gpuMemoryReport: this.resourceManager.getMemoryReport(),
      streaming: this.assetStreaming.getStreamingStats(),
      culling: this.cullingSystem.getStats(),
      vegetation: this.world?.vegetation.getStats() ?? null,
      destruction: this.destructionSystem.getStats(),
      weather: this.weatherSystem.targetPresetId,
      timeOfDay: this.lightingManager.currentPresetId,
      sceneMode: this.sceneMode,
      showcase: this.showcase?.getTourState() ?? null,
      hero: this.heroController?.getDiagnostics(this.camera) ?? null,
      physics: this.physicsWorld.getStats(),
      physicsDebugEnabled: Boolean(this.physicsDebugRenderer?.enabled),
      hardwareAssessment: this.hardwareAssessment,
      adaptiveQuality: this.adaptiveQuality.getState(),
      gameplay: this.gameplay?.getDiagnostics() ?? null,
      vfx: this.vfxManager?.getStats() ?? null,
      audio: this.audioManager?.getStats() ?? null,
      lastBenchmark: this.performanceMonitor.getLastBenchmarkResult()
    };
  }

  stop() {
    this._running = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
  }

  dispose() {
    this.stop();
    this.controls?.dispose();
    this.gameplay?.dispose();
    this.vfxManager?.dispose();
    this.audioManager?.dispose();
    this.physicsDebugRenderer?.dispose();
    this.heroController?.dispose();
    this.assetStreaming.dispose();
    this.destructionSystem?.dispose();
    this.physicsWorld?.dispose();
    this.lightingManager.dispose();
    this.resourceManager.disposeAll();
    this.rendererAdapter?.dispose();
  }
}

import { REGION_DEFINITIONS } from './RegionDefinition.js';

/**
 * Orchestrates validated transitions between regions:
 *  - Verifies lock rules against WorldStateManager (unless forced for recovery/debug)
 *  - Saves departure coordinates
 *  - Unloads old region & streams target region via RegionLoader
 *  - Switches LightingManager, WeatherSystem, audio ambience, encounters, and camera/hero spawn safely
 */
export class RegionTransitionManager {
  constructor(options = {}) {
    this.worldState = options.worldState;
    this.regionLoader = options.regionLoader;
    this.lightingManager = options.lightingManager ?? null;
    this.weatherSystem = options.weatherSystem ?? null;
    this.audioManager = options.audioManager ?? null;
    this.heroController = options.heroController ?? null;
    this.thirdPersonCamera = options.thirdPersonCamera ?? null;
    this.encounterManager = options.encounterManager ?? null;
    this.enemySpawnManager = options.enemySpawnManager ?? null;
    this.dialogueManager = options.dialogueManager ?? null;
    this.questManager = options.questManager ?? null;
    this.onSampleGroundFnChange = options.onSampleGroundFnChange ?? null;
    this.onRegionChanged = options.onRegionChanged ?? null;
    this.onNotify = options.onNotify ?? null;
    this._transitioning = false;
  }

  canTravelTo(targetRegionId, { force = false } = {}) {
    const def = REGION_DEFINITIONS[targetRegionId];
    if (!def) {
      return { allowed: false, reason: `Unknown region "${targetRegionId}"` };
    }
    if (!force && !this.worldState.isRegionUnlocked(targetRegionId)) {
      return {
        allowed: false,
        reason: def.unlockRequirementText || 'Region is currently sealed.'
      };
    }
    return { allowed: true, reason: '' };
  }

  async travelTo(targetRegionId, { force = false, customSpawn = null, silent = false } = {}) {
    if (this._transitioning) {
      return { ok: false, reason: 'transition_in_progress' };
    }
    const check = this.canTravelTo(targetRegionId, { force });
    if (!check.allowed) {
      if (!silent) {
        this.onNotify?.(`Sealed: ${check.reason}`, 3.5);
      }
      return { ok: false, reason: 'locked', message: check.reason };
    }

    const fromRegionId = this.worldState.currentRegionId;
    const def = REGION_DEFINITIONS[targetRegionId];
    this._transitioning = true;

    try {
      // Close active dialogue safely before switching worlds
      this.dialogueManager?.closeDialogue?.();

      // Record player departure point
      if (this.heroController && fromRegionId) {
        const p = this.heroController.position;
        this.worldState.saveExitPosition(fromRegionId, [p.x, p.y, p.z], this.heroController.yaw);
      }

      const ctx = await this.regionLoader.loadRegion(targetRegionId);
      const isNewDiscovery = this.worldState.discoverRegion(targetRegionId);
      this.worldState.setCurrentRegion(targetRegionId);

      // Update terrain height sampler across hero & enemies BEFORE hero positioning
      const groundFn = ctx?.sampleGroundY;
      if (groundFn) {
        if (this.heroController) {
          this.heroController.sampleGroundY = groundFn;
          this.heroController.boundsRadius = def.boundsRadius ?? 38;
        }
        if (this.thirdPersonCamera) {
          this.thirdPersonCamera.sampleGroundY = groundFn;
        }
        if (this.enemySpawnManager) {
          this.enemySpawnManager.sampleGroundY = groundFn;
        }
        this.onSampleGroundFnChange?.(groundFn);
      }

      // Apply region encounter table cleanly
      if (this.encounterManager) {
        this.encounterManager.setActiveRegionDefinitions?.(
          targetRegionId,
          ctx?.encounterDefinitions ?? null
        );
      }

      // Reposition Hero cleanly at portal arrival point
      const arrival =
        customSpawn ||
        def.returnSpawns?.[fromRegionId] ||
        def.defaultSpawn || { position: [0, 0.5, 10], yaw: 0 };
      const sx = arrival.position[0];
      const sz = arrival.position[2];
      const sy = groundFn ? groundFn(sx, sz) : arrival.position[1];

      if (this.heroController) {
        this.heroController.setPosition?.(sx, sy + 0.08, sz, arrival.yaw ?? 0);
        this.heroController.velocity?.set?.(0, 0, 0);
        this.heroController.verticalVelocity = 0;
        this.heroController.grounded = true;
      }

      // Align camera cleanly behind hero on region entry
      if (this.thirdPersonCamera && this.heroController) {
        this.thirdPersonCamera.resetAroundTarget?.(
          this.heroController.position,
          this.heroController.yaw ?? 0
        );
      }

      // Switch regional lighting preset, weather, and regional audio ambience
      if (def.timeOfDayPreset && this.lightingManager) {
        this.lightingManager.setTimeOfDay(def.timeOfDayPreset, true);
      }
      if (def.weatherPreset && this.weatherSystem) {
        this.weatherSystem.setWeather(def.weatherPreset);
      }
      this.audioManager?.playRegionTransitionCue?.(def.ambienceProfile);
      this.audioManager?.setRegionAmbience?.(def.ambienceProfile);

      this.questManager?.notifyCustomEvent?.('discover', `region_${targetRegionId}`, 1);

      if (!silent) {
        this.onNotify?.(
          isNewDiscovery
            ? `Region Discovered: ${def.name} — ${def.subtitle}`
            : `Entered ${def.name}`,
          3.4
        );
      }

      this.onRegionChanged?.({
        fromRegionId,
        toRegionId: targetRegionId,
        definition: def,
        isNewDiscovery
      });

      return {
        ok: true,
        fromRegionId,
        toRegionId: targetRegionId,
        isNewDiscovery,
        loadMs: this.regionLoader.lastLoadMs
      };
    } finally {
      this._transitioning = false;
    }
  }
}

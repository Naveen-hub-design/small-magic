import { defaultRegionRegistry } from './RegionRegistry.js';
import { REGION_IDS, STORY_CHAPTERS } from './RegionDefinition.js';
import { WorldStateManager } from './WorldStateManager.js';
import { WorldMapManager } from './WorldMapManager.js';
import { RegionLoader } from './RegionLoader.js';
import { RegionTransitionManager } from './RegionTransitionManager.js';

/**
 * Top-level M8 World Manager coordinating regions, streaming loader,
 * transitions, world map snapshot, NPCs, active region updaters, and world save state.
 */
export class WorldManager {
  constructor(options = {}) {
    this.registry = options.registry ?? defaultRegionRegistry;
    this.state = options.worldState ?? new WorldStateManager(options.initialWorldState);
    this.questManager = options.questManager ?? null;
    this.mapManager = new WorldMapManager({
      registry: this.registry,
      worldState: this.state,
      questManager: this.questManager
    });
    this.loader = new RegionLoader(options.systems ?? {});
    this.transitions = new RegionTransitionManager({
      worldState: this.state,
      regionLoader: this.loader,
      lightingManager: options.lightingManager ?? null,
      weatherSystem: options.weatherSystem ?? null,
      audioManager: options.audioManager ?? null,
      heroController: options.heroController ?? null,
      thirdPersonCamera: options.thirdPersonCamera ?? null,
      encounterManager: options.encounterManager ?? null,
      enemySpawnManager: options.enemySpawnManager ?? null,
      dialogueManager: options.dialogueManager ?? null,
      questManager: this.questManager,
      onSampleGroundFnChange: options.onSampleGroundFnChange ?? null,
      onRegionChanged: options.onRegionChanged ?? null,
      onNotify: options.onNotify ?? null
    });

    this._elapsed = 0;
  }

  getActiveRegionId() {
    return this.state.currentRegionId;
  }

  getActiveRegionDefinition() {
    return this.registry.get(this.state.currentRegionId);
  }

  getChapterInfo() {
    return STORY_CHAPTERS.find((c) => c.chapter === this.state.storyChapter) ?? STORY_CHAPTERS[0];
  }

  getMapSnapshot() {
    return this.mapManager.getMapSnapshot();
  }

  async travelTo(regionId, opts = {}) {
    return this.transitions.travelTo(regionId, opts);
  }

  update(dtSeconds) {
    this._elapsed += dtSeconds;
    const ctx = this.loader.activeRegionCtx;
    if (ctx?.npcs) {
      for (const npc of ctx.npcs) {
        const hintRegion = npc.definition?.questFlagHint;
        const showIndicator = hintRegion
          ? !this.state.isRegionUnlocked(hintRegion) && !this.state.hasFlag(hintRegion)
          : false;
        npc.visual?.setQuestIndicatorActive?.(showIndicator);
      }
    }
    if (ctx?.customUpdaters) {
      for (const fn of ctx.customUpdaters) {
        fn(dtSeconds, this._elapsed);
      }
    }
  }

  exportState() {
    return this.state.exportState();
  }

  async importState(savedWorldState, { syncRegion = true } = {}) {
    this.state.importState(savedWorldState);
    if (syncRegion && this.state.currentRegionId && this.loader.activeRegionId !== this.state.currentRegionId) {
      await this.transitions.travelTo(this.state.currentRegionId, {
        force: true,
        silent: true
      });
    }
  }

  reset({ reloadSanctum = false } = {}) {
    this.state.reset();
    if (reloadSanctum && this.loader.activeRegionId !== REGION_IDS.ARCANE_SANCTUM) {
      return this.transitions.travelTo(REGION_IDS.ARCANE_SANCTUM, { force: true, silent: true });
    }
    return Promise.resolve(true);
  }

  dispose() {
    this.loader.dispose();
  }
}

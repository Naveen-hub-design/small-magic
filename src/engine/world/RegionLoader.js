import { REGION_IDS } from './RegionDefinition.js';
import { disposeRegionContext } from '../../world/regions/RegionEnvironmentHelpers.js';
import { buildWhisperingForestRegion } from '../../world/regions/ForestRegionBuilder.js';
import { buildEmberfallHighlandsRegion } from '../../world/regions/EmberfallRegionBuilder.js';
import { buildAstralRuinsRegion } from '../../world/regions/AstralRuinsRegionBuilder.js';

/**
 * Single-region dynamic Region Loader:
 *  - Ensures Regions 2–4 (Forest, Emberfall, Astral Ruins) are NEVER loaded simultaneously
 *  - Disposes Three.js meshes, geometries, materials, Rapier bodies/colliders, and interactables on unload
 *  - Preserves and toggles Sanctum static assets/colliders cleanly without destructive rebuild
 */
export class RegionLoader {
  constructor(systems = {}) {
    this.systems = systems;
    this.activeRegionId = REGION_IDS.ARCANE_SANCTUM;
    this.activeRegionCtx = null;
    this.loadedRegionIds = new Set([REGION_IDS.ARCANE_SANCTUM]);
    this.loadCount = 0;
    this.unloadCount = 0;
    this.lastLoadMs = 0;
  }

  _setSanctumActive(enabled) {
    const s = this.systems;
    if (s.sanctumWorld?.root) {
      s.sanctumWorld.root.visible = Boolean(enabled);
    }
    if (Array.isArray(s.sanctumColliderBundles)) {
      for (const b of s.sanctumColliderBundles) {
        b?.collider?.setEnabled?.(Boolean(enabled));
      }
    }
    if (Array.isArray(s.sanctumInteractableIds) && s.interactionManager) {
      for (const id of s.sanctumInteractableIds) {
        const obj = s.interactionManager.registry?.get?.(id);
        if (obj) {
          obj.enabled = Boolean(enabled) && !(obj.oneShot && obj.interactedCount > 0);
        }
      }
    }
    if (s.destructionSystem) {
      s.destructionSystem.setVisibleAndEnabled?.(Boolean(enabled));
    }
    if (s.bossController) {
      s.bossController.setVisibleAndEnabled?.(Boolean(enabled), Boolean(enabled));
    }
    s.onSanctumToggle?.(Boolean(enabled));
  }

  async unloadRegion(regionId = this.activeRegionId) {
    if (!regionId) return false;

    const s = this.systems;
    s.puzzleManager?.clearRegionPuzzles?.(regionId);

    if (regionId === REGION_IDS.ARCANE_SANCTUM) {
      this._setSanctumActive(false);
      s.enemySpawnManager?.clearAll?.();
      this.loadedRegionIds.delete(REGION_IDS.ARCANE_SANCTUM);
      this.unloadCount += 1;
      return true;
    }

    if (this.activeRegionCtx && this.activeRegionCtx.regionId === regionId) {
      s.enemySpawnManager?.clearAll?.();
      disposeRegionContext(this.activeRegionCtx, {
        interactionManager: s.interactionManager,
        physicsWorld: s.physicsWorld,
        explorationManager: s.explorationManager
      });
      this.activeRegionCtx = null;
      this.loadedRegionIds.delete(regionId);
      this.unloadCount += 1;
      return true;
    }
    return false;
  }

  async loadRegion(regionId) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

    if (this.activeRegionCtx) {
      await this.unloadRegion(this.activeRegionCtx.regionId);
    }

    const s = this.systems;
    if (regionId === REGION_IDS.ARCANE_SANCTUM) {
      this._setSanctumActive(true);
      this.activeRegionCtx = s.sanctumContextBuilder?.() ?? null;
      this.activeRegionId = REGION_IDS.ARCANE_SANCTUM;
      this.loadedRegionIds = new Set([REGION_IDS.ARCANE_SANCTUM]);
      this.loadCount += 1;
      this.lastLoadMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(2));
      return this.activeRegionCtx;
    }

    this._setSanctumActive(false);
    this.loadedRegionIds.delete(REGION_IDS.ARCANE_SANCTUM);

    let ctx = null;
    if (regionId === REGION_IDS.WHISPERING_FOREST) {
      ctx = await buildWhisperingForestRegion(s);
    } else if (regionId === REGION_IDS.EMBERFALL_HIGHLANDS) {
      ctx = await buildEmberfallHighlandsRegion(s);
    } else if (regionId === REGION_IDS.ASTRAL_RUINS) {
      ctx = await buildAstralRuinsRegion(s);
    } else {
      throw new Error(`Unknown region "${regionId}"`);
    }

    this.activeRegionCtx = ctx;
    this.activeRegionId = regionId;
    this.loadedRegionIds = new Set([regionId]);
    this.loadCount += 1;
    this.lastLoadMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(2));
    return ctx;
  }

  getResidentRegionIds() {
    return [...this.loadedRegionIds];
  }

  dispose() {
    if (this.activeRegionCtx && this.activeRegionCtx.regionId !== REGION_IDS.ARCANE_SANCTUM) {
      disposeRegionContext(this.activeRegionCtx, {
        interactionManager: this.systems.interactionManager,
        physicsWorld: this.systems.physicsWorld,
        explorationManager: this.systems.explorationManager
      });
      this.activeRegionCtx = null;
    }
    this.loadedRegionIds.clear();
  }
}

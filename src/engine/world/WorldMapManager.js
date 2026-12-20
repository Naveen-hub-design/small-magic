import { defaultRegionRegistry } from './RegionRegistry.js';

/**
 * Generates live structured World Map state covering all 4 regions, discovery/lock
 * badges, unlock prerequisites, regional quest markers, and completion summary.
 */
export class WorldMapManager {
  /**
   * @param {{
   *   registry?: import('./RegionRegistry.js').RegionRegistry,
   *   worldState: import('./WorldStateManager.js').WorldStateManager,
   *   questManager?: import('../quests/QuestManager.js').QuestManager | null,
   *   explorationManager?: import('../exploration/ExplorationManager.js').ExplorationManager | null
   * }} options
   */
  constructor(options) {
    this.registry = options.registry ?? defaultRegionRegistry;
    this.worldState = options.worldState;
    this.questManager = options.questManager ?? null;
    this.exploration = options.explorationManager ?? null;
  }

  getMapSnapshot() {
    const regions = this.registry.listAll().map((def) => {
      const unlocked =
        def.unlockedByDefault || this.worldState.isRegionUnlocked(def.id);
      const discovered = this.worldState.isRegionDiscovered(def.id);
      const active = this.worldState.currentRegionId === def.id;

      // Summarize active quest destinations associated with this region
      const activeQuests = [];
      if (this.questManager?.quests) {
        for (const q of this.questManager.quests.values()) {
          if (q.status === 'active' && (q.regionId === def.id || q.id.includes(def.id.split('_')[1] || def.id))) {
            activeQuests.push({ id: q.id, title: q.title });
          }
        }
      }

      return {
        id: def.id,
        name: def.name,
        subtitle: def.subtitle,
        description: def.description,
        chapter: def.chapter,
        unlocked,
        discovered,
        active,
        unlockRequirementText: def.unlockRequirementText,
        mapCoords: def.mapCoords,
        themeColor: def.themeColor,
        connections: def.connections,
        activeQuests
      };
    });

    const edges = [];
    const seen = new Set();
    for (const r of regions) {
      for (const targetId of r.connections || []) {
        const key = [r.id, targetId].sort().join('--');
        if (seen.has(key)) continue;
        seen.add(key);
        const tgt = regions.find((x) => x.id === targetId);
        if (!tgt) continue;
        edges.push({
          fromId: r.id,
          toId: tgt.id,
          fromCoords: r.mapCoords,
          toCoords: tgt.mapCoords,
          passable: r.unlocked && tgt.unlocked
        });
      }
    }

    const chInfo = this.worldState.getCurrentChapterInfo();
    return {
      currentRegionId: this.worldState.currentRegionId,
      storyChapter: this.worldState.storyChapter,
      storyChapterTitle: chInfo.title,
      discoveredCount: regions.filter((r) => r.discovered).length,
      unlockedCount: regions.filter((r) => r.unlocked).length,
      totalRegions: regions.length,
      loreCount: this.worldState.loreFragments.size,
      explorationProgress: this.exploration?.getProgress?.() ?? null,
      regions,
      edges
    };
  }
}

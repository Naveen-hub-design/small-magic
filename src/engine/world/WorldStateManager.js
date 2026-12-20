import { REGION_IDS, STORY_CHAPTERS } from './RegionDefinition.js';

/**
 * Persistent M8 world progression container tracking:
 *   - Active & saved per-region player coordinates
 *   - Discovered and unlocked regions
 *   - World narrative & gate flags
 *   - Story Chapter progression (Chapters I–V)
 *   - Discovered lore fragments & environmental puzzle states
 *   - NPC dialogue completion/history
 */
export class WorldStateManager {
  constructor(options = {}) {
    this.onChange = options.onChange ?? null;
    this.reset();
  }

  reset() {
    this.currentRegionId = REGION_IDS.ARCANE_SANCTUM;
    this.discoveredRegions = new Set([REGION_IDS.ARCANE_SANCTUM]);
    this.unlockedRegions = new Set([REGION_IDS.ARCANE_SANCTUM]);
    this.storyChapter = 1;
    this.worldFlags = {};
    this.puzzleStates = {};
    this.loreFragments = new Set();
    this.npcDialogueState = {};
    this.dialogueHistory = [];
    this.regionExitPositions = {};
  }

  isRegionUnlocked(regionId) {
    return this.unlockedRegions.has(regionId);
  }

  isRegionDiscovered(regionId) {
    return this.discoveredRegions.has(regionId);
  }

  unlockRegion(regionId, reason = '') {
    if (!regionId) return false;
    const isNew = !this.unlockedRegions.has(regionId);
    this.unlockedRegions.add(regionId);
    if (isNew) {
      this.onChange?.({ type: 'region_unlocked', regionId, reason });
    }
    return isNew;
  }

  discoverRegion(regionId) {
    if (!regionId) return false;
    const isNew = !this.discoveredRegions.has(regionId);
    this.discoveredRegions.add(regionId);
    if (isNew) {
      this.onChange?.({ type: 'region_discovered', regionId });
    }
    return isNew;
  }

  setFlag(flagKey, value = true) {
    if (!flagKey) return;
    const prev = this.worldFlags[flagKey];
    this.worldFlags[flagKey] = Boolean(value);

    // Sync canonical unlock flags cleanly
    if (value) {
      if (flagKey === 'forest_gate_unsealed') this.unlockRegion(REGION_IDS.WHISPERING_FOREST, flagKey);
      if (flagKey === 'emberfall_pass_unlocked') this.unlockRegion(REGION_IDS.EMBERFALL_HIGHLANDS, flagKey);
      if (flagKey === 'astral_ruins_unlocked') this.unlockRegion(REGION_IDS.ASTRAL_RUINS, flagKey);
    }

    if (prev !== this.worldFlags[flagKey]) {
      this.onChange?.({ type: 'flag_changed', flagKey, value: this.worldFlags[flagKey] });
    }
  }

  hasFlag(flagKey) {
    return Boolean(this.worldFlags[flagKey]);
  }

  advanceStoryChapter(targetChapter) {
    const ch = Math.max(1, Math.min(5, Number(targetChapter) || 1));
    if (ch > this.storyChapter) {
      this.storyChapter = ch;
      const meta = STORY_CHAPTERS.find((c) => c.chapter === ch) || STORY_CHAPTERS[0];
      this.onChange?.({ type: 'chapter_advanced', chapter: ch, title: meta.title });
      return true;
    }
    return false;
  }

  getCurrentChapterInfo() {
    return STORY_CHAPTERS.find((c) => c.chapter === this.storyChapter) || STORY_CHAPTERS[0];
  }

  setCurrentRegion(regionId) {
    if (!regionId) return;
    this.currentRegionId = regionId;
    this.discoveredRegions.add(regionId);
    this.onChange?.({ type: 'region_entered', regionId });
  }

  setStoryChapter(chapter) {
    return this.advanceStoryChapter(chapter);
  }

  getPuzzleState(puzzleId) {
    return this.puzzleStates[puzzleId] ?? null;
  }

  setPuzzleState(puzzleId, state) {
    if (!puzzleId || !state) return;
    this.puzzleStates[puzzleId] = JSON.parse(JSON.stringify(state));
    this.onChange?.({ type: 'puzzle_updated', puzzleId, state: this.puzzleStates[puzzleId] });
  }

  getNPCDialogueState(npcId) {
    if (!this.npcDialogueState[npcId]) {
      this.npcDialogueState[npcId] = { visitedNodes: [], selectedChoices: [] };
    }
    return this.npcDialogueState[npcId];
  }

  recordNPCVisit(npcId, nodeId, choiceId = null) {
    const entry = this.getNPCDialogueState(npcId);
    if (nodeId && !entry.visitedNodes.includes(nodeId)) {
      entry.visitedNodes.push(nodeId);
    }
    if (choiceId && !entry.selectedChoices.includes(choiceId)) {
      entry.selectedChoices.push(choiceId);
    }
  }

  appendDialogueHistory(entry) {
    if (!entry) return;
    this.dialogueHistory.push({
      npcId: entry.npcId,
      speaker: entry.speaker,
      text: entry.text,
      choiceLabel: entry.choiceLabel ?? ''
    });
    if (this.dialogueHistory.length > 24) {
      this.dialogueHistory.shift();
    }
  }

  addLoreFragment(id, title = '', body = '') {
    if (!id || this.loreFragments.has(id)) return false;
    this.loreFragments.add(id);
    this.onChange?.({ type: 'lore_discovered', id, title, body });
    return true;
  }

  saveRegionPosition(regionId, posArray) {
    if (regionId && Array.isArray(posArray) && posArray.length === 3 && posArray.every(Number.isFinite)) {
      this.regionExitPositions[regionId] = [posArray[0], posArray[1], posArray[2]];
    }
  }

  saveExitPosition(regionId, posArray, yaw = 0) {
    if (regionId && Array.isArray(posArray) && posArray.length === 3 && posArray.every(Number.isFinite)) {
      this.regionExitPositions[regionId] = {
        position: [posArray[0], posArray[1], posArray[2]],
        yaw: Number.isFinite(yaw) ? yaw : 0
      };
    }
  }

  exportState() {
    return {
      currentRegionId: this.currentRegionId,
      discoveredRegions: Array.from(this.discoveredRegions),
      unlockedRegions: Array.from(this.unlockedRegions),
      storyChapter: this.storyChapter,
      worldFlags: { ...this.worldFlags },
      puzzleStates: JSON.parse(JSON.stringify(this.puzzleStates)),
      loreFragments: Array.from(this.loreFragments),
      npcDialogueState: JSON.parse(JSON.stringify(this.npcDialogueState)),
      dialogueHistory: this.dialogueHistory.slice(-24),
      regionExitPositions: JSON.parse(JSON.stringify(this.regionExitPositions))
    };
  }

  importState(data) {
    this.reset();
    if (!data || typeof data !== 'object') return;
    if (typeof data.currentRegionId === 'string') this.currentRegionId = data.currentRegionId;
    if (Array.isArray(data.discoveredRegions)) {
      for (const id of data.discoveredRegions) this.discoveredRegions.add(id);
    }
    if (Array.isArray(data.unlockedRegions)) {
      for (const id of data.unlockedRegions) this.unlockedRegions.add(id);
    }
    this.discoveredRegions.add(REGION_IDS.ARCANE_SANCTUM);
    this.unlockedRegions.add(REGION_IDS.ARCANE_SANCTUM);

    if (Number.isFinite(data.storyChapter)) {
      this.storyChapter = Math.max(1, Math.min(5, data.storyChapter));
    }
    const rawFlags = data.worldFlags ?? data.flags;
    if (rawFlags && typeof rawFlags === 'object') {
      for (const [k, v] of Object.entries(rawFlags)) {
        this.worldFlags[k] = Boolean(v);
      }
    }
    const rawPuzzles = data.puzzleStates ?? data.puzzles;
    if (rawPuzzles && typeof rawPuzzles === 'object') {
      this.puzzleStates = JSON.parse(JSON.stringify(rawPuzzles));
    }
    if (Array.isArray(data.loreFragments)) {
      for (const l of data.loreFragments) this.loreFragments.add(l);
    }
    const rawNpc = data.npcDialogueState ?? data.npcDialogue;
    if (rawNpc && typeof rawNpc === 'object') {
      this.npcDialogueState = JSON.parse(JSON.stringify(rawNpc));
    }
    if (Array.isArray(data.dialogueHistory)) {
      this.dialogueHistory = data.dialogueHistory.slice(-24);
    }
    const rawExits = data.regionExitPositions ?? data.exitPositions;
    if (rawExits && typeof rawExits === 'object') {
      this.regionExitPositions = JSON.parse(JSON.stringify(rawExits));
    }
  }
}

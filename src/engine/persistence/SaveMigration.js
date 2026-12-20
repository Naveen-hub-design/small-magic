import { CURRENT_SAVE_VERSION, createEmptySaveState, validateSaveData } from './SaveSchema.js';

/**
 * Migrates older save payload schemas (v1 -> v2) safely into CURRENT_SAVE_VERSION
 * and validates structural integrity before returning runtime state.
 */
export function migrateSaveData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'corrupted_payload', migratedFrom: null, data: null };
  }

  const version = Number(raw.version);
  if (!Number.isInteger(version) || version < 1) {
    return { ok: false, reason: 'invalid_version', migratedFrom: null, data: null };
  }
  if (version > CURRENT_SAVE_VERSION) {
    return { ok: false, reason: 'unsupported_future_version', migratedFrom: version, data: null };
  }

  let candidate = raw;
  let migratedFrom = null;

  if (version === 1) {
    // Legacy v1 schema migration -> v2 canonical format
    migratedFrom = 1;
    const base = createEmptySaveState();
    const pos = Array.isArray(raw.playerPos)
      ? raw.playerPos
      : Array.isArray(raw.player?.position)
        ? raw.player.position
        : base.player.position;
    const hp = Number.isFinite(raw.hp)
      ? raw.hp
      : Number.isFinite(raw.player?.hp)
        ? raw.player.hp
        : 100;
    const maxHp = Number.isFinite(raw.maxHp)
      ? raw.maxHp
      : Number.isFinite(raw.player?.maxHp)
        ? raw.player.maxHp
        : 100;

    const unlocked = Array.isArray(raw.unlockedCheckpoints)
      ? raw.unlockedCheckpoints.filter((cp) => cp && typeof cp.id === 'string' && Array.isArray(cp.position))
      : Array.isArray(raw.checkpoint?.unlockedCheckpoints)
        ? raw.checkpoint.unlockedCheckpoints
        : [];

    const slots = Array.isArray(raw.inventorySlots)
      ? raw.inventorySlots
      : Array.isArray(raw.inventory?.slots)
        ? raw.inventory.slots
        : [];

    const discoveredIds = Array.isArray(raw.discoveredLocations)
      ? raw.discoveredLocations
      : Array.isArray(raw.exploration?.discoveredIds)
        ? raw.exploration.discoveredIds
        : [];

    const collectedIds = Array.isArray(raw.collectedIds)
      ? raw.collectedIds
      : Array.isArray(raw.exploration?.collectedIds)
        ? raw.exploration.collectedIds
        : [];

    candidate = {
      version: CURRENT_SAVE_VERSION,
      savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : base.savedAt,
      sceneId: typeof raw.sceneId === 'string' ? raw.sceneId : base.sceneId,
      player: {
        position: pos,
        yaw: Number.isFinite(raw.playerYaw) ? raw.playerYaw : Number.isFinite(raw.player?.yaw) ? raw.player.yaw : 0,
        hp: Math.max(0, Math.min(maxHp, hp)),
        maxHp: Math.max(1, maxHp)
      },
      checkpoint: {
        activeCheckpointId: raw.activeCheckpoint ?? raw.checkpoint?.activeCheckpointId ?? unlocked[0]?.id ?? null,
        unlockedCheckpoints: unlocked
      },
      inventory: {
        capacity: Number.isFinite(raw.inventory?.capacity) ? raw.inventory.capacity : 12,
        slots
      },
      quests: {
        activeQuestId: raw.activeQuestId ?? raw.quests?.activeQuestId ?? 'sanctum_awakening',
        quests: raw.questProgress ?? raw.quests?.quests ?? {},
        grantedRewards: raw.grantedRewards ?? raw.quests?.grantedRewards ?? []
      },
      exploration: {
        discoveredIds,
        collectedIds
      },
      worldFlags: {
        interactables: raw.worldFlags?.interactables ?? raw.interactables ?? {},
        enemyDefeated: Boolean(raw.worldFlags?.enemyDefeated ?? raw.enemyDefeated)
      },
      magic: base.magic,
      encounters: base.encounters,
      bossRewards: base.bossRewards,
      world: base.world
    };
  } else if (version === 2) {
    // Preserve full M5 v2 state while adding default M6 magic, M7 encounters & M8 world cleanly
    migratedFrom = 2;
    const base = createEmptySaveState();
    candidate = {
      ...raw,
      version: CURRENT_SAVE_VERSION,
      magic:
        raw.magic && typeof raw.magic === 'object'
          ? {
              unlockedSpells: Array.isArray(raw.magic.unlockedSpells)
                ? raw.magic.unlockedSpells
                : ['arcane_nova'],
              selectedSpellId:
                typeof raw.magic.selectedSpellId === 'string'
                  ? raw.magic.selectedSpellId
                  : 'arcane_nova',
              upgrades:
                raw.magic.upgrades && typeof raw.magic.upgrades === 'object'
                  ? raw.magic.upgrades
                  : {},
              mana:
                raw.magic.mana && typeof raw.magic.mana === 'object'
                  ? raw.magic.mana
                  : base.magic.mana,
              shieldUnlocked:
                typeof raw.magic.shieldUnlocked === 'boolean' ? raw.magic.shieldUnlocked : true
            }
          : base.magic,
      encounters: base.encounters,
      bossRewards: base.bossRewards,
      world: base.world
    };
  } else if (version === 3) {
    // Preserve full M6 v3 state while adding default M7 encounters & bossRewards cleanly
    migratedFrom = 3;
    const base = createEmptySaveState();
    candidate = {
      ...raw,
      version: CURRENT_SAVE_VERSION,
      encounters:
        raw.encounters && typeof raw.encounters === 'object' && Array.isArray(raw.encounters.completedEncounters)
          ? raw.encounters
          : base.encounters,
      bossRewards:
        raw.bossRewards &&
        typeof raw.bossRewards === 'object' &&
        Array.isArray(raw.bossRewards.defeatedBossIds) &&
        Array.isArray(raw.bossRewards.claimedBossRewards)
          ? raw.bossRewards
          : base.bossRewards,
      world: base.world
    };
  } else if (version === 4) {
    // Preserve full M7 v4 state while adding default M8 world progression cleanly
    migratedFrom = 4;
    const base = createEmptySaveState();
    candidate = {
      ...raw,
      version: CURRENT_SAVE_VERSION,
      world:
        raw.world && typeof raw.world === 'object'
          ? {
              currentRegionId:
                typeof raw.world.currentRegionId === 'string'
                  ? raw.world.currentRegionId
                  : base.world.currentRegionId,
              discoveredRegions: Array.isArray(raw.world.discoveredRegions)
                ? raw.world.discoveredRegions
                : base.world.discoveredRegions,
              unlockedRegions: Array.isArray(raw.world.unlockedRegions)
                ? raw.world.unlockedRegions
                : base.world.unlockedRegions,
              storyChapter: Number.isFinite(raw.world.storyChapter)
                ? raw.world.storyChapter
                : base.world.storyChapter,
              worldFlags:
                raw.world.worldFlags && typeof raw.world.worldFlags === 'object'
                  ? raw.world.worldFlags
                  : raw.world.flags && typeof raw.world.flags === 'object'
                    ? raw.world.flags
                    : {},
              puzzleStates:
                raw.world.puzzleStates && typeof raw.world.puzzleStates === 'object'
                  ? raw.world.puzzleStates
                  : raw.world.puzzles && typeof raw.world.puzzles === 'object'
                    ? raw.world.puzzles
                    : {},
              loreFragments: Array.isArray(raw.world.loreFragments) ? raw.world.loreFragments : [],
              npcDialogueState:
                raw.world.npcDialogueState && typeof raw.world.npcDialogueState === 'object'
                  ? raw.world.npcDialogueState
                  : raw.world.npcDialogue && typeof raw.world.npcDialogue === 'object'
                    ? raw.world.npcDialogue
                    : {},
              dialogueHistory: Array.isArray(raw.world.dialogueHistory) ? raw.world.dialogueHistory : [],
              regionExitPositions:
                raw.world.regionExitPositions && typeof raw.world.regionExitPositions === 'object'
                  ? raw.world.regionExitPositions
                  : raw.world.exitPositions && typeof raw.world.exitPositions === 'object'
                    ? raw.world.exitPositions
                    : {}
            }
          : base.world
    };
  }

  const check = validateSaveData(candidate);
  if (!check.valid) {
    return {
      ok: false,
      reason: `validation_failed: ${check.reasons.join('; ')}`,
      migratedFrom,
      data: null
    };
  }

  return {
    ok: true,
    reason: migratedFrom ? `migrated_v${migratedFrom}_to_v${CURRENT_SAVE_VERSION}` : 'valid',
    migratedFrom,
    data: candidate
  };
}

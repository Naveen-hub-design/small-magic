/**
 * Versioned Save Schema & strict validation ensuring corrupted, NaN, or truncated saves
 * never corrupt runtime state or overwrite valid persistence slots.
 */

export const CURRENT_SAVE_VERSION = 5;
export const SAVE_STORAGE_KEY = 'magic_game_engine_save_v1';
export const SAVE_BACKUP_KEY = 'magic_game_engine_save_backup';

function isFinitePos3(arr) {
  return (
    Array.isArray(arr) &&
    arr.length === 3 &&
    arr.every((v) => typeof v === 'number' && Number.isFinite(v)) &&
    Math.abs(arr[0]) <= 120 &&
    arr[1] >= -15 &&
    arr[1] <= 45 &&
    Math.abs(arr[2]) <= 120
  );
}

export function createEmptySaveState(overrides = {}) {
  return {
    version: CURRENT_SAVE_VERSION,
    savedAt: new Date().toISOString(),
    sceneId: overrides.sceneId ?? 'arcane_meadow_sanctum',
    player: {
      position: overrides.position ?? [-1.8, 0.35, 10.2],
      yaw: Number.isFinite(overrides.yaw) ? overrides.yaw : 0,
      hp: overrides.hp ?? 100,
      maxHp: overrides.maxHp ?? 100
    },
    checkpoint: {
      activeCheckpointId: null,
      unlockedCheckpoints: []
    },
    inventory: {
      capacity: 12,
      slots: []
    },
    quests: {
      activeQuestId: 'sanctum_awakening',
      quests: {},
      grantedRewards: []
    },
    exploration: {
      discoveredIds: [],
      collectedIds: []
    },
    worldFlags: {
      interactables: {},
      enemyDefeated: false
    },
    magic: {
      unlockedSpells: overrides.unlockedSpells ?? ['arcane_nova'],
      selectedSpellId: overrides.selectedSpellId ?? 'arcane_nova',
      upgrades: overrides.upgrades ?? {},
      mana: overrides.mana ?? { current: 100, maxMana: 100 },
      shieldUnlocked: overrides.shieldUnlocked ?? true
    },
    encounters: {
      completedEncounters: overrides.completedEncounters ?? []
    },
    bossRewards: {
      defeatedBossIds: overrides.defeatedBossIds ?? [],
      claimedBossRewards: overrides.claimedBossRewards ?? []
    },
    world: {
      currentRegionId: overrides.currentRegionId ?? 'arcane_sanctum',
      discoveredRegions: overrides.discoveredRegions ?? ['arcane_sanctum'],
      unlockedRegions: overrides.unlockedRegions ?? ['arcane_sanctum'],
      storyChapter: overrides.storyChapter ?? 1,
      worldFlags: overrides.worldFlags ?? overrides.flags ?? {},
      puzzleStates: overrides.puzzleStates ?? overrides.puzzles ?? {},
      loreFragments: overrides.loreFragments ?? [],
      npcDialogueState: overrides.npcDialogueState ?? overrides.npcDialogue ?? {},
      dialogueHistory: overrides.dialogueHistory ?? [],
      regionExitPositions: overrides.regionExitPositions ?? overrides.exitPositions ?? {}
    }
  };
}

/**
 * Validates parsed save data strictly against CURRENT_SAVE_VERSION constraints.
 */
export function validateSaveData(raw) {
  const reasons = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, version: null, reasons: ['Save root must be a plain object'] };
  }

  const version = Number(raw.version);
  if (!Number.isInteger(version) || version < 1 || version > CURRENT_SAVE_VERSION) {
    reasons.push(`Unsupported save version: ${String(raw.version)}`);
  }

  if (version === CURRENT_SAVE_VERSION) {
    if (!raw.player || typeof raw.player !== 'object') {
      reasons.push('Missing player object');
    } else {
      if (!isFinitePos3(raw.player.position)) {
        reasons.push('Invalid or out-of-bounds player.position');
      }
      if (typeof raw.player.yaw !== 'number' || !Number.isFinite(raw.player.yaw)) {
        reasons.push('Invalid player.yaw');
      }
      if (typeof raw.player.maxHp !== 'number' || !Number.isFinite(raw.player.maxHp) || raw.player.maxHp <= 0) {
        reasons.push('Invalid player.maxHp');
      }
      if (typeof raw.player.hp !== 'number' || !Number.isFinite(raw.player.hp) || raw.player.hp < 0) {
        reasons.push('Invalid player.hp');
      }
    }

    if (!raw.checkpoint || typeof raw.checkpoint !== 'object' || !Array.isArray(raw.checkpoint.unlockedCheckpoints)) {
      reasons.push('Invalid checkpoint block');
    } else {
      for (const cp of raw.checkpoint.unlockedCheckpoints) {
        if (!cp || typeof cp.id !== 'string' || !isFinitePos3(cp.position)) {
          reasons.push('Invalid unlocked checkpoint entry');
          break;
        }
      }
    }

    if (!raw.inventory || typeof raw.inventory !== 'object' || !Array.isArray(raw.inventory.slots)) {
      reasons.push('Invalid inventory block');
    }

    if (!raw.quests || typeof raw.quests !== 'object' || typeof raw.quests.quests !== 'object') {
      reasons.push('Invalid quests block');
    }

    if (
      !raw.exploration ||
      typeof raw.exploration !== 'object' ||
      !Array.isArray(raw.exploration.discoveredIds) ||
      !Array.isArray(raw.exploration.collectedIds)
    ) {
      reasons.push('Invalid exploration block');
    }

    if (!raw.worldFlags || typeof raw.worldFlags !== 'object') {
      reasons.push('Invalid worldFlags block');
    }

    if (!raw.magic || typeof raw.magic !== 'object') {
      reasons.push('Invalid magic progression block');
    } else {
      if (!Array.isArray(raw.magic.unlockedSpells)) {
        reasons.push('Invalid magic.unlockedSpells');
      }
      if (typeof raw.magic.selectedSpellId !== 'string') {
        reasons.push('Invalid magic.selectedSpellId');
      }
      if (!raw.magic.upgrades || typeof raw.magic.upgrades !== 'object' || Array.isArray(raw.magic.upgrades)) {
        reasons.push('Invalid magic.upgrades');
      }
    }

    if (!raw.encounters || typeof raw.encounters !== 'object' || !Array.isArray(raw.encounters.completedEncounters)) {
      reasons.push('Invalid encounters block');
    }

    if (
      !raw.bossRewards ||
      typeof raw.bossRewards !== 'object' ||
      !Array.isArray(raw.bossRewards.defeatedBossIds) ||
      !Array.isArray(raw.bossRewards.claimedBossRewards)
    ) {
      reasons.push('Invalid bossRewards block');
    }

    if (
      !raw.world ||
      typeof raw.world !== 'object' ||
      typeof raw.world.currentRegionId !== 'string' ||
      !Array.isArray(raw.world.discoveredRegions) ||
      !Array.isArray(raw.world.unlockedRegions)
    ) {
      reasons.push('Invalid world progression block');
    }
  }

  return {
    valid: reasons.length === 0,
    version: Number.isInteger(version) ? version : null,
    reasons
  };
}

import { ENEMY_ARCHETYPE_IDS } from '../enemies/EnemyDefinition.js';

/**
 * Built-in Sanctum Encounters covering Regular, Mixed-Archetype, and Boss progression.
 * Coordinates keep full clearance from existing M2–M6 pillars, trees, cottage, pond, and chests.
 */
export const DEFAULT_ENCOUNTER_DEFINITIONS = Object.freeze({
  enc_meadow_stalkers: Object.freeze({
    id: 'enc_meadow_stalkers',
    name: 'Western Meadow Pack',
    kind: 'regular',
    center: [-13.5, 0, -3.5],
    triggerRadius: 5.8,
    spawns: Object.freeze([
      Object.freeze({
        id: 'enc_meadow_stalker_1',
        archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER,
        position: [-14.8, 0, -4.8],
        yaw: 0.4,
        patrolWaypoints: [
          [-15.6, 0, -5.6],
          [-12.2, 0, -3.0]
        ]
      }),
      Object.freeze({
        id: 'enc_meadow_stalker_2',
        archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER,
        position: [-12.4, 0, -2.0],
        yaw: -0.6
      })
    ])
  }),
  enc_ruins_mix: Object.freeze({
    id: 'enc_ruins_mix',
    name: 'High Ruins Vanguard',
    kind: 'mixed',
    center: [-2.2, 0, -11.5],
    triggerRadius: 5.8,
    spawns: Object.freeze([
      Object.freeze({
        id: 'enc_ruins_stalker_1',
        archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER,
        position: [-4.0, 0, -10.4],
        yaw: 0.2
      }),
      Object.freeze({
        id: 'enc_ruins_caster_1',
        archetypeId: ENEMY_ARCHETYPE_IDS.ELEMENTAL_CASTER,
        position: [-1.0, 0, -13.4],
        yaw: 0.1
      }),
      Object.freeze({
        id: 'enc_ruins_guardian_1',
        archetypeId: ENEMY_ARCHETYPE_IDS.ANCIENT_GUARDIAN,
        position: [0.5, 0, -9.8],
        yaw: -0.25
      })
    ])
  }),
  enc_astral_boss: Object.freeze({
    id: 'enc_astral_boss',
    name: 'Sanctum Apex: The Ancient Astral Warden',
    kind: 'boss',
    center: [-20.5, 0, -9.5],
    triggerRadius: 8.6,
    spawns: Object.freeze([])
  })
});

/**
 * Coordinates regional encounter activation, duplicate-spawn prevention, completion
 * notifications, QuestManager objective progression, reset handling, and save persistence.
 */
export class EncounterManager {
  /**
   * @param {{
   *   spawnManager: import('./EnemySpawnManager.js').EnemySpawnManager,
   *   bossController?: import('../boss/BossController.js').BossController | null,
   *   questManager?: import('../quests/QuestManager.js').QuestManager | null,
   *   combatEvents?: import('../combat/CombatEvents.js').CombatEvents | null,
   *   definitions?: Record<string, any>,
   *   onEncounterEvent?: (evt: any) => void
   * }} options
   */
  constructor(options) {
    this.spawnManager = options.spawnManager;
    this.bossController = options.bossController ?? null;
    this.questManager = options.questManager ?? null;
    this.combatEvents = options.combatEvents ?? null;
    this.baseDefinitions = options.definitions ?? DEFAULT_ENCOUNTER_DEFINITIONS;
    this.definitions = this.baseDefinitions;
    this.onEncounterEvent = options.onEncounterEvent ?? null;

    /** @type {Set<string>} */
    this.activeEncounters = new Set();
    /** @type {Set<string>} */
    this.completedEncounters = new Set();
    /** @type {Map<string, Set<string>>} */
    this._encounterRemainingIds = new Map();
  }

  setActiveRegionDefinitions(regionId, regionDefs = null) {
    // Despawn non-completed enemies from previous region while keeping completedEncounters ledger intact
    for (const encId of Array.from(this.activeEncounters)) {
      this.spawnManager.despawnEncounter(encId);
    }
    this.activeEncounters.clear();
    this._encounterRemainingIds.clear();
    this.definitions =
      regionId === 'arcane_sanctum' || !regionDefs
        ? this.baseDefinitions
        : regionDefs;
  }

  isActive(encounterId) {
    return this.activeEncounters.has(encounterId);
  }

  isCompleted(encounterId) {
    return this.completedEncounters.has(encounterId);
  }

  activateEncounter(encounterId) {
    const def = this.definitions[encounterId];
    if (!def) return { activated: false, reason: 'unknown_encounter' };
    if (this.completedEncounters.has(encounterId)) {
      return { activated: false, reason: 'already_completed' };
    }
    if (this.activeEncounters.has(encounterId)) {
      return { activated: false, reason: 'already_active' };
    }

    if (def.kind === 'boss') {
      if (!this.bossController || this.bossController.defeated) {
        return { activated: false, reason: 'boss_unavailable' };
      }
      this.activeEncounters.add(encounterId);
      this.bossController.activateEncounter();
      this.onEncounterEvent?.({ type: 'activated', encounterId, name: def.name, kind: def.kind });
      return { activated: true, encounterId, spawnedCount: 1 };
    }

    this.activeEncounters.add(encounterId);
    const spawnedIds = new Set();
    for (const sp of def.spawns || []) {
      const rec = this.spawnManager.spawnEnemy({
        ...sp,
        encounterId
      });
      if (rec) spawnedIds.add(rec.id);
    }

    this._encounterRemainingIds.set(encounterId, spawnedIds);
    this.onEncounterEvent?.({
      type: 'activated',
      encounterId,
      name: def.name,
      kind: def.kind,
      spawnedCount: spawnedIds.size
    });
    return { activated: true, encounterId, spawnedCount: spawnedIds.size };
  }

  notifyEnemyDefeated(enemyId) {
    if (!enemyId) return;

    if (this.bossController && enemyId === this.bossController.enemy.id) {
      if (this.activeEncounters.has('enc_astral_boss') || this.bossController.defeated) {
        this._completeEncounter('enc_astral_boss');
      }
      return;
    }

    for (const encId of Array.from(this.activeEncounters)) {
      const remSet = this._encounterRemainingIds.get(encId);
      if (!remSet || !remSet.has(enemyId)) continue;
      remSet.delete(enemyId);
      if (remSet.size === 0) {
        this._completeEncounter(encId);
      }
    }
  }

  _completeEncounter(encounterId) {
    if (this.completedEncounters.has(encounterId)) return;
    this.activeEncounters.delete(encounterId);
    this._encounterRemainingIds.delete(encounterId);
    this.completedEncounters.add(encounterId);

    const def = this.definitions[encounterId];
    this.questManager?.notifyEvent?.({ type: 'encounter_completed', encounterId });
    this.combatEvents?.emit?.('encounter_completed', {
      encounterId,
      name: def?.name || encounterId,
      kind: def?.kind || 'regular'
    });
    this.onEncounterEvent?.({
      type: 'completed',
      encounterId,
      name: def?.name || encounterId,
      kind: def?.kind || 'regular'
    });
  }

  /**
   * Proximity check activating nearby uncompleted encounters cleanly during gameplay.
   */
  update(playerPos) {
    if (!playerPos) return;
    for (const def of Object.values(this.definitions)) {
      if (this.completedEncounters.has(def.id) || this.activeEncounters.has(def.id)) continue;
      const dist = Math.hypot(playerPos.x - def.center[0], playerPos.z - def.center[2]);
      if (dist <= (def.triggerRadius ?? 5.5)) {
        this.activateEncounter(def.id);
      }
    }
  }

  resetEncounter(encounterId, { clearCompleted = true } = {}) {
    const def = this.definitions[encounterId];
    if (!def) return false;
    this.activeEncounters.delete(encounterId);
    this._encounterRemainingIds.delete(encounterId);
    if (clearCompleted) {
      this.completedEncounters.delete(encounterId);
    }

    if (def.kind === 'boss') {
      this.bossController?.reset({ fullReset: true });
    } else {
      this.spawnManager.despawnEncounter(encounterId);
    }
    return true;
  }

  resetAll({ preserveCompleted = false } = {}) {
    for (const id of Object.keys(this.definitions)) {
      if (preserveCompleted && this.completedEncounters.has(id)) continue;
      this.resetEncounter(id, { clearCompleted: !preserveCompleted });
    }
  }

  exportState() {
    return {
      completedEncounters: Array.from(this.completedEncounters)
    };
  }

  importState(data) {
    this.activeEncounters.clear();
    this._encounterRemainingIds.clear();
    this.completedEncounters = new Set(
      Array.isArray(data?.completedEncounters) ? data.completedEncounters : []
    );
    for (const encId of this.completedEncounters) {
      const def = this.definitions[encId];
      if (def?.kind === 'boss' && this.bossController) {
        this.bossController.defeated = true;
        this.bossController.victoryHandled = true;
        this.bossController.encounterActive = false;
        this.bossController.setVisibleAndEnabled(false, false);
      } else {
        this.spawnManager.despawnEncounter(encId);
      }
    }
  }

  getDiagnostics() {
    return {
      activeEncounters: Array.from(this.activeEncounters),
      completedEncounters: Array.from(this.completedEncounters),
      activeEnemyCount: this.spawnManager.getAliveCount()
    };
  }
}

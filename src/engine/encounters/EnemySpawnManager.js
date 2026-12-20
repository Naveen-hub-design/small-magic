import * as THREE from 'three';
import { EnemyBase } from '../enemies/EnemyBase.js';
import { EnemyController } from '../enemies/EnemyController.js';
import { defaultEnemyRegistry } from '../enemies/EnemyRegistry.js';

/**
 * Data-driven enemy spawn & lifecycle manager:
 *  - Preloads real Blender GLB enemy & boss templates via AssetStreamingManager
 *  - Enforces safe terrain-grounded placement and max active enemy limits
 *  - Prevents duplicate spawns per spawn ID
 *  - Cleans up defeated corpses & unregisters receivers after death animation finishes
 */
export class EnemySpawnManager {
  /**
   * @param {{
   *   scene?: THREE.Scene | null,
   *   assetStreamingManager?: import('../assets/AssetStreamingManager.js').AssetStreamingManager | null,
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   physicsFactory?: import('../physics/PhysicsBodyFactory.js').PhysicsBodyFactory | null,
   *   hitDetection?: import('../combat/HitDetection.js').HitDetection | null,
   *   damageSystem?: import('../combat/DamageSystem.js').DamageSystem | null,
   *   combatEvents?: import('../combat/CombatEvents.js').CombatEvents | null,
   *   combatController?: import('../enemies/EnemyCombatController.js').EnemyCombatController | null,
   *   targetingSystem?: import('../combat/TargetingSystem.js').TargetingSystem | null,
   *   statusEffects?: any,
   *   registry?: import('../enemies/EnemyRegistry.js').EnemyRegistry,
   *   sampleGroundY?: (x: number, z: number) => number,
   *   maxActiveEnemies?: number,
   *   corpseCleanupDelaySec?: number,
   *   profileId?: string,
   *   onElementalFeedback?: (info: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.scene = options.scene ?? null;
    this.assetStreaming = options.assetStreamingManager ?? null;
    this.physicsWorld = options.physicsWorld ?? null;
    this.physicsFactory = options.physicsFactory ?? null;
    this.hitDetection = options.hitDetection ?? null;
    this.damageSystem = options.damageSystem ?? null;
    this.combatEvents = options.combatEvents ?? null;
    this.combatController = options.combatController ?? null;
    this.targetingSystem = options.targetingSystem ?? null;
    this.statusEffects = options.statusEffects ?? null;
    this.registry = options.registry ?? defaultEnemyRegistry;
    this.sampleGroundY = options.sampleGroundY ?? (() => 0);
    this.maxActiveEnemies = options.maxActiveEnemies ?? 8;
    this.corpseCleanupDelaySec = options.corpseCleanupDelaySec ?? 3.2;
    this.profileId = options.profileId ?? 'HIGH';
    this.onElementalFeedback = options.onElementalFeedback ?? null;

    /** @type {Map<string, any>} */
    this.modelTemplates = new Map();
    /** @type {Map<string, { id: string, enemy: EnemyBase, controller: EnemyController, encounterId: string | null, deathTimer: number | null, cleanedUp: boolean }>} */
    this.activeSpawns = new Map();
    this._gameplayVisible = true;
  }

  /**
   * Preloads all enemy & boss GLBs from manifest via AssetStreamingManager.
   */
  async preloadEnemyAssets(assetIds = ['enemy_arcane_stalker', 'enemy_elemental_caster', 'enemy_ancient_guardian', 'boss_astral_warden']) {
    if (!this.assetStreaming) return;
    await Promise.all(
      assetIds.map(async (assetId) => {
        if (this.modelTemplates.has(assetId)) return;
        try {
          const loaded = await this.assetStreaming.loadAsset(assetId);
          const tplScene = loaded?.templateScene || loaded?.scene;
          if (tplScene) {
            this.modelTemplates.set(assetId, {
              scene: tplScene,
              animations: loaded.animations || []
            });
          }
        } catch (err) {
          console.warn(`[EnemySpawnManager] Failed to preload GLB asset "${assetId}":`, err);
        }
      })
    );
  }

  getModelTemplate(assetId) {
    return assetId ? this.modelTemplates.get(assetId) ?? null : null;
  }

  setProfile(profileId) {
    this.profileId = profileId;
    for (const entry of this.activeSpawns.values()) {
      entry.enemy.setLODProfile?.(profileId);
    }
  }

  setVisibilityAndPhysics(visible, physicsEnabled) {
    this._gameplayVisible = Boolean(visible);
    for (const entry of this.activeSpawns.values()) {
      if (entry.cleanedUp) continue;
      entry.enemy.root.visible = Boolean(visible);
      entry.enemy.physicsController?.setEnabled(
        Boolean(visible) && Boolean(physicsEnabled) && entry.enemy.health.alive
      );
    }
  }

  getAliveCount() {
    let count = 0;
    for (const entry of this.activeSpawns.values()) {
      if (!entry.cleanedUp && entry.enemy.health.alive) count += 1;
    }
    return count;
  }

  /**
   * Resolves a safe ground-snapped coordinate around requested spawn point.
   */
  resolveSafeSpawnPosition(pos) {
    const x = Number(pos?.[0] ?? 0);
    const z = Number(pos?.[2] ?? 0);
    const y = this.sampleGroundY(x, z);
    return [x, y, z];
  }

  /**
   * Spawns a single enemy entity strictly respecting duplicate & cap constraints.
   */
  spawnEnemy(spec) {
    const spawnId = spec?.id;
    if (!spawnId) return null;

    if (this.activeSpawns.has(spawnId)) {
      return null; // Duplicate spawn prevention
    }

    if (this.getAliveCount() >= this.maxActiveEnemies) {
      return null; // Maximum active enemy cap enforced
    }

    const def = this.registry.get(spec.archetypeId);
    if (!def) {
      throw new Error(`[EnemySpawnManager] Unknown enemy archetype "${spec.archetypeId}".`);
    }

    const safePos = this.resolveSafeSpawnPosition(spec.position);
    const template = this.getModelTemplate(def.assetId);

    const enemy = new EnemyBase({
      id: spawnId,
      name: spec.name ?? def.name,
      archetypeId: def.id,
      definition: def,
      modelTemplate: template,
      profileId: this.profileId,
      spawnPosition: safePos,
      initialYaw: spec.yaw ?? Math.PI,
      patrolWaypoints: (spec.patrolWaypoints || []).map((pt) => this.resolveSafeSpawnPosition(pt)),
      physicsWorld: this.physicsWorld,
      physicsFactory: this.physicsFactory,
      sampleGroundY: this.sampleGroundY,
      onElementalFeedback: this.onElementalFeedback
    });

    if (this.scene) {
      this.scene.add(enemy.root);
    }
    enemy.root.visible = this._gameplayVisible;
    enemy.physicsController?.setEnabled(this._gameplayVisible);

    const controller = new EnemyController({
      enemy,
      hitDetection: this.hitDetection,
      damageSystem: this.damageSystem,
      combatEvents: this.combatEvents,
      combatController: this.combatController,
      physicsWorld: this.physicsWorld,
      statusEffects: this.statusEffects,
      patrolWaypoints: enemy.patrolWaypoints
    });

    this.damageSystem?.registerReceiver(enemy.id, enemy.damageReceiver);
    this.targetingSystem?.registerTarget(enemy);

    const record = {
      id: spawnId,
      archetypeId: def.id,
      encounterId: spec.encounterId ?? null,
      enemy,
      controller,
      deathTimer: null,
      cleanedUp: false
    };
    this.activeSpawns.set(spawnId, record);
    return record;
  }

  despawnEnemy(spawnId) {
    const rec = this.activeSpawns.get(spawnId);
    if (!rec) return false;
    rec.cleanedUp = true;
    this.targetingSystem?.unregisterTarget(rec.enemy);
    this.damageSystem?.unregisterReceiver(rec.enemy.id);
    this.statusEffects?.clearEntity?.(rec.enemy.id);
    rec.enemy.dispose();
    this.activeSpawns.delete(spawnId);
    return true;
  }

  despawnEncounter(encounterId) {
    for (const [id, rec] of Array.from(this.activeSpawns.entries())) {
      if (rec.encounterId === encounterId) {
        this.despawnEnemy(id);
      }
    }
  }

  updateAI(dt, playerTarget) {
    for (const rec of this.activeSpawns.values()) {
      if (rec.cleanedUp) continue;
      rec.controller.updateAI(dt, playerTarget);
    }
  }

  stepPhysics(fixedDt) {
    for (const rec of this.activeSpawns.values()) {
      if (rec.cleanedUp || !rec.enemy.health.alive) continue;
      rec.controller.stepPhysics(fixedDt);
    }
  }

  updateVisuals(dt) {
    for (const [id, rec] of Array.from(this.activeSpawns.entries())) {
      if (rec.cleanedUp) continue;
      rec.controller.updateVisuals(dt);
      if (!rec.enemy.health.alive) {
        rec.deathTimer = (rec.deathTimer ?? 0) + dt;
        if (rec.deathTimer >= this.corpseCleanupDelaySec) {
          this.despawnEnemy(id);
        }
      }
    }
  }

  clearAll() {
    for (const id of Array.from(this.activeSpawns.keys())) {
      this.despawnEnemy(id);
    }
  }

  getActiveDiagnostics() {
    const out = [];
    for (const rec of this.activeSpawns.values()) {
      if (rec.cleanedUp) continue;
      out.push(rec.controller.getDiagnostics());
    }
    return out;
  }

  dispose() {
    this.clearAll();
    this.modelTemplates.clear();
  }
}

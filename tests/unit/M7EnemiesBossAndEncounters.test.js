import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRTextureBasisu } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

import {
  REQUIRED_ENEMY_BONES,
  validateAssetManifest,
  validateGLTFDocument
} from '../../src/engine/assets/AssetValidator.js';
import { PhysicsWorld } from '../../src/engine/physics/PhysicsWorld.js';
import { PhysicsBodyFactory } from '../../src/engine/physics/PhysicsBodyFactory.js';
import { COLLISION_GROUPS } from '../../src/engine/physics/CollisionLayers.js';
import { HitDetection } from '../../src/engine/combat/HitDetection.js';
import { DamageSystem } from '../../src/engine/combat/DamageSystem.js';
import { CombatEvents } from '../../src/engine/combat/CombatEvents.js';
import { HealthComponent } from '../../src/engine/combat/HealthComponent.js';
import { StatusEffectManager } from '../../src/engine/magic/StatusEffectManager.js';

import { ENEMY_ARCHETYPE_IDS, ENEMY_DEFINITIONS } from '../../src/engine/enemies/EnemyDefinition.js';
import { defaultEnemyRegistry } from '../../src/engine/enemies/EnemyRegistry.js';
import { EnemyResistanceSystem } from '../../src/engine/enemies/EnemyResistanceSystem.js';
import { EnemyHealth } from '../../src/engine/enemies/EnemyHealth.js';
import { CANONICAL_AI_STATES, EnemyStateMachine } from '../../src/engine/enemies/EnemyStateMachine.js';
import { EnemyPerception } from '../../src/engine/enemies/EnemyPerception.js';
import { EnemyCombatController } from '../../src/engine/enemies/EnemyCombatController.js';
import { EnemyBase } from '../../src/engine/enemies/EnemyBase.js';
import { EnemyController } from '../../src/engine/enemies/EnemyController.js';

import { ASTRAL_WARDEN_BOSS_DEF } from '../../src/engine/boss/BossDefinition.js';
import { BossPhaseManager } from '../../src/engine/boss/BossPhaseManager.js';
import { BossTelegraphSystem } from '../../src/engine/boss/BossTelegraphSystem.js';
import { BossArenaController } from '../../src/engine/boss/BossArenaController.js';
import { BossRewardHandler } from '../../src/engine/boss/BossRewardHandler.js';
import { BossController } from '../../src/engine/boss/BossController.js';

import { EnemySpawnManager } from '../../src/engine/encounters/EnemySpawnManager.js';
import { EncounterManager } from '../../src/engine/encounters/EncounterManager.js';

import { InventoryManager } from '../../src/engine/inventory/InventoryManager.js';
import { QuestManager } from '../../src/engine/quests/QuestManager.js';
import { CURRENT_SAVE_VERSION, createEmptySaveState, validateSaveData } from '../../src/engine/persistence/SaveSchema.js';
import { migrateSaveData } from '../../src/engine/persistence/SaveMigration.js';

function createDummyTarget(x = 0, y = 0, z = 0, damageSystem = null) {
  const health = new HealthComponent({ maxHp: 200, staggerThreshold: 100 });
  const target = {
    id: 'player_kaelen',
    position: new THREE.Vector3(x, y, z),
    isAlive: () => health.alive,
    getWorldPosition: () => target.position,
    health,
    damageReceiver: {
      receiveDamage: (payload) => {
        const res = health.applyDamage(payload.damage, { staggerDamage: payload.staggerDamage });
        return res;
      }
    }
  };
  damageSystem?.registerReceiver('player_kaelen', target.damageReceiver);
  return target;
}

describe('Milestone 7 — Enemies, AI, Elemental Resistance, Boss & Encounters', () => {
  it('validates all 4 Blender M7 compressed enemy & boss GLBs with monotonic LODs and required skeletons', async () => {
    await MeshoptDecoder.ready;
    const root = process.cwd();
    const io = new NodeIO()
      .registerExtensions([EXTMeshoptCompression, KHRTextureBasisu])
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

    const targets = [
      { id: 'enemy_arcane_stalker', rel: 'public/assets/compressed/standard/enemy_arcane_stalker.glb' },
      { id: 'enemy_elemental_caster', rel: 'public/assets/compressed/standard/enemy_elemental_caster.glb' },
      { id: 'enemy_ancient_guardian', rel: 'public/assets/compressed/standard/enemy_ancient_guardian.glb' },
      { id: 'boss_astral_warden', rel: 'public/assets/compressed/hero/boss_astral_warden.glb' }
    ];

    for (const t of targets) {
      const doc = await io.read(path.join(root, t.rel));
      const report = validateGLTFDocument(doc, {
        assetId: t.id,
        requireLODs: true,
        requireUVs: true,
        requireSkeleton: true,
        requiredBones: REQUIRED_ENEMY_BONES,
        minAnimations: 6
      });
      expect(report.valid, `${t.id} errors: ${report.errors.join('; ')}`).toBe(true);
      expect(report.lodLevels.length).toBe(3);
      expect(report.lodLevels[0].triangles).toBeGreaterThan(report.lodLevels[1].triangles);
      expect(report.lodLevels[1].triangles).toBeGreaterThan(report.lodLevels[2].triangles);
      expect(report.animationCount).toBeGreaterThanOrEqual(8);
    }

    const manifest = JSON.parse(await fs.readFile(path.join(root, 'public/assets/manifest.json'), 'utf8'));
    const existing = new Set();
    for (const a of manifest.assets) {
      for (const rel of [a.sourcePath, a.compressedPath, a.blendSourcePath, ...(a.ktx2Textures || [])]) {
        if (!rel) continue;
        try {
          await fs.access(path.join(root, rel));
          existing.add(rel);
        } catch {}
      }
    }
    const manReport = validateAssetManifest(manifest, existing);
    expect(manReport.valid).toBe(true);
  });

  it('supports all 14 canonical AI states, terminal Dead lock, and backward-compatible Sentinel states', () => {
    expect(CANONICAL_AI_STATES.length).toBe(14);
    expect(defaultEnemyRegistry.listAll().length).toBeGreaterThanOrEqual(4);

    const sm = new EnemyStateMachine({ initialState: 'Idle' });
    for (const stateName of CANONICAL_AI_STATES) {
      if (stateName === 'Dead') continue;
      expect(sm.transition(stateName, { force: true })).toBe(true);
      expect(sm.getCanonicalState()).toBe(stateName);
    }
    expect(sm.transition('Dead', { force: true })).toBe(true);
    expect(sm.locked).toBe(true);
    expect(sm.transition('Approach', { force: true })).toBe(false);
    expect(sm.getCanonicalState()).toBe('Dead');

    const legacy = new EnemyStateMachine({ initialState: 'IDLE' });
    legacy.transition('ATTACK_PREP');
    expect(legacy.getCanonicalState()).toBe('TelegraphAttack');
    legacy.transition('ATTACK_ACTIVE');
    expect(legacy.getCanonicalState()).toBe('Attack');
  });

  it('enforces Rapier solid-wall line-of-sight, FOV cone, close aggro, and obstacle-aware steering', async () => {
    const pw = new PhysicsWorld();
    await pw.init();
    const pf = new PhysicsBodyFactory(pw);

    pf.createStaticBox({
      center: [0, 1.5, 5],
      halfExtents: [6, 2.2, 0.5],
      collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
      meta: { tag: 'stone_wall' }
    });
    pw.step(1 / 60);

    const perc = new EnemyPerception({
      physicsWorld: pw,
      detectionRange: 16,
      fovDeg: 120,
      closeAggroRadius: 3.0,
      requireLineOfSight: true
    });

    // Wall at z=5 blocks player at (0, 0, 8) from enemy at (0, 0, 1) facing +Z (yaw = 0)
    const blocked = perc.evaluateTarget(new THREE.Vector3(0, 0, 1), 0, new THREE.Vector3(0, 0, 8));
    expect(blocked.hasLineOfSight).toBe(false);
    expect(blocked.detected).toBe(false);

    // Move player in front of wall at z=3 inside FOV cone -> detected
    const visible = perc.evaluateTarget(new THREE.Vector3(0, 0, 1), 0, new THREE.Vector3(0, 0, 3.5));
    expect(visible.hasLineOfSight).toBe(true);
    expect(visible.detected).toBe(true);

    // Player outside FOV cone behind enemy at (0,0,-5) beyond closeAggroRadius -> not detected
    const behind = perc.evaluateTarget(new THREE.Vector3(0, 0, 1), 0, new THREE.Vector3(0, 0, -5.5));
    expect(behind.inFov).toBe(false);
    expect(behind.detected).toBe(false);

    // Obstacle steering deflects away from direct wall collision ahead
    const steer = perc.computeObstacleAwareDirection(new THREE.Vector3(0, 0, 4.1), 0, 1);
    expect(Math.abs(steer.x)).toBeGreaterThan(0.1);

    pw.dispose();
  });

  it('applies single-pass elemental resistances, weaknesses, clamping, Guard mitigation, and prevents NaN corruption', () => {
    const clampedHigh = EnemyResistanceSystem.resolveDamage(20, 'fire', { fire: 9.0 });
    expect(clampedHigh.multiplier).toBe(2.0);
    expect(clampedHigh.finalDamage).toBe(40);

    const clampedLow = EnemyResistanceSystem.resolveDamage(20, 'arcane', { arcane: 0.01 });
    expect(clampedLow.multiplier).toBe(0.25);
    expect(clampedLow.finalDamage).toBe(5);

    const invalidInput = EnemyResistanceSystem.resolveDamage(NaN, 'fire', { fire: 1.5 });
    expect(invalidInput.finalDamage).toBe(0);

    // Arcane Stalker: weak to lightning (1.45x), resists arcane (0.60x)
    const stalkerHealth = new EnemyHealth({
      maxHp: 95,
      resistances: ENEMY_DEFINITIONS[ENEMY_ARCHETYPE_IDS.ARCANE_STALKER].resistances
    });
    const weakHit = stalkerHealth.applyElementalDamage(20, 'lightning');
    expect(weakHit.relation).toBe('weak');
    expect(weakHit.damage).toBe(29); // 20 * 1.45

    // Reset invulnerability timer cleanly to test resist hit immediately
    stalkerHealth._invulnRemaining = 0;
    const resistHit = stalkerHealth.applyElementalDamage(20, 'arcane');
    expect(resistHit.relation).toBe('resist');
    expect(resistHit.damage).toBe(12); // 20 * 0.60

    // Ancient Guardian Defend mitigation (58% reduction when defending)
    const guardDef = ENEMY_DEFINITIONS[ENEMY_ARCHETYPE_IDS.ANCIENT_GUARDIAN];
    const guardHealth = new EnemyHealth({
      maxHp: guardDef.maxHp,
      resistances: guardDef.resistances,
      defendMitigation: guardDef.defendMitigation
    });
    guardHealth.setDefending(true);
    const blocked = guardHealth.applyElementalDamage(30, 'arcane'); // 30 * 1.0 * (1 - 0.58) = 13
    expect(blocked.guarded).toBe(true);
    expect(blocked.damage).toBe(13);
  });

  it('drives Stalker, Caster, and Guardian behaviors with cooldowns, Retreat, Defend, Dodge, Status & Death', async () => {
    const pw = new PhysicsWorld();
    await pw.init();
    const pf = new PhysicsBodyFactory(pw);
    pf.createStaticBox({ center: [0, -0.5, 0], halfExtents: [40, 0.5, 40], collisionGroups: COLLISION_GROUPS.WORLD_GROUND });

    const combatEvents = new CombatEvents();
    const hitDetection = new HitDetection({ physicsWorld: pw });
    const damageSystem = new DamageSystem({ combatEvents });
    const statusEffects = new StatusEffectManager();
    const enemyCombat = new EnemyCombatController({ physicsWorld: pw, hitDetection, damageSystem, combatEvents });
    const target = createDummyTarget(0, 0, 1.5, damageSystem);

    // 1. Arcane Stalker approaches & attacks, dodges on hit, obeys cooldown
    const stalker = new EnemyBase({
      id: 'test_stalker',
      archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER,
      spawnPosition: [0, 0, 0],
      initialYaw: 0,
      physicsWorld: pw,
      physicsFactory: pf
    });
    const stalkerCtrl = new EnemyController({
      enemy: stalker,
      hitDetection,
      damageSystem,
      combatEvents,
      combatController: enemyCombat,
      physicsWorld: pw,
      statusEffects
    });
    damageSystem.registerReceiver(stalker.id, stalker.damageReceiver);

    // Step AI until Telegraph -> Attack -> Recover
    let sawTelegraph = false;
    let sawAttack = false;
    for (let i = 0; i < 65; i++) {
      stalkerCtrl.updateAI(0.05, target);
      stalkerCtrl.stepPhysics(1 / 60);
      pw.step(1 / 60);
      const st = stalkerCtrl.stateMachine.getCanonicalState();
      if (st === 'TelegraphAttack') sawTelegraph = true;
      if (st === 'Attack') sawAttack = true;
    }
    expect(sawTelegraph).toBe(true);
    expect(sawAttack).toBe(true);

    // Hit Stalker -> enters Dodge when off cooldown; after hit i-frame expires, lethal hit kills & freezes forever
    stalker.damageReceiver.receiveDamage({ damage: 15, staggerDamage: 10, element: 'lightning' });
    expect(stalkerCtrl.stateMachine.getCanonicalState()).toBe('Dodge');

    stalker.health.update(0.12);
    stalker.damageReceiver.receiveDamage({ damage: 250, staggerDamage: 10, element: 'lightning' });
    expect(stalkerCtrl.stateMachine.getCanonicalState()).toBe('Dead');
    const deathPos = stalker.position.clone();
    stalkerCtrl.updateAI(0.05, target);
    expect(stalkerCtrl._desiredVel.length()).toBe(0);
    expect(stalker.position.distanceTo(deathPos)).toBe(0);

    // 2. Elemental Caster retreats when player gets inside 4.4m and fires ranged projectile
    const caster = new EnemyBase({
      id: 'test_caster',
      archetypeId: ENEMY_ARCHETYPE_IDS.ELEMENTAL_CASTER,
      spawnPosition: [8, 0, 8],
      initialYaw: Math.PI
    });
    const casterCtrl = new EnemyController({
      enemy: caster,
      damageSystem,
      combatEvents,
      combatController: enemyCombat,
      statusEffects
    });
    target.position.set(8, 0, 10.2); // 2.2m away < 4.4m retreat threshold
    casterCtrl.updateAI(0.05, target); // DetectPlayer
    for (let i = 0; i < 12; i++) casterCtrl.updateAI(0.05, target);
    expect(casterCtrl.stateMachine.getCanonicalState()).toBe('Retreat');

    // Move target out to 9.5m -> Caster telegraphs & fires pooled projectile
    target.position.set(8, 0, 17.5);
    casterCtrl.retreatCooldownRemaining = 5;
    let projectileFired = false;
    for (let i = 0; i < 45; i++) {
      casterCtrl.updateAI(0.05, target);
      if (enemyCombat.getActiveProjectileCount() > 0) projectileFired = true;
    }
    expect(projectileFired).toBe(true);

    // 3. Ancient Guardian switches to Defend on hit
    const guardian = new EnemyBase({
      id: 'test_guardian',
      archetypeId: ENEMY_ARCHETYPE_IDS.ANCIENT_GUARDIAN,
      spawnPosition: [-8, 0, 0]
    });
    const guardianCtrl = new EnemyController({
      enemy: guardian,
      damageSystem,
      combatEvents,
      combatController: enemyCombat
    });
    guardian.damageReceiver.receiveDamage({ damage: 15, staggerDamage: 10, element: 'physical' });
    expect(guardianCtrl.stateMachine.getCanonicalState()).toBe('Defend');
    expect(guardian.defending).toBe(true);

    enemyCombat.dispose();
    pw.dispose();
  });

  it('transitions Boss Phases strictly by gameplay HP state, contains arena bounds, spawns telegraphed hazards, and deduplicates victory rewards', () => {
    const events = new CombatEvents();
    const damageSystem = new DamageSystem({ combatEvents: events });
    const inv = new InventoryManager({ capacity: 12 });
    const qm = new QuestManager({ inventory: inv });
    qm.activateQuest('sanctum_gauntlet', { silent: true });

    const rewards = new BossRewardHandler({ inventory: inv, questManager: qm });
    const boss = new BossController({
      arenaCenter: [-20.5, 0, -9.5],
      damageSystem,
      combatEvents: events,
      rewardHandler: rewards
    });

    const target = createDummyTarget(-20.5, 0, -6.5, damageSystem);
    expect(boss.activateEncounter()).toBe(true);
    expect(boss.phaseManager.phaseNumber).toBe(1);

    // Drop HP below 65% -> Phase 2 (Astral Power)
    boss.enemy.damageReceiver.receiveDamage({ damage: 145, staggerDamage: 10, element: 'fire' });
    expect(boss.phaseManager.phaseNumber).toBe(2);

    // Arena containment clamps positions outside 9.0m radius
    const clampCheck = boss.arenaController.clampPosition({ x: -35, z: -9.5 }, 0.8);
    expect(clampCheck.clamped).toBe(true);
    expect(Math.hypot(clampCheck.x - (-20.5), clampCheck.z - (-9.5))).toBeLessThanOrEqual(8.21);

    // Drop HP below 30% -> Phase 3 (Final Convergence)
    boss.enemy.health._invulnRemaining = 0;
    boss.enemy.damageReceiver.receiveDamage({ damage: 145, staggerDamage: 10, element: 'fire' });
    expect(boss.phaseManager.phaseNumber).toBe(3);

    // Area-denial hazard begins with telegraph grace before activating
    boss.arenaController.spawnHazardPool({ x: -20.5, y: 0, z: -6.5 });
    expect(boss.arenaController.getActiveHazardCount()).toBe(1);
    boss.arenaController.update(0.2, boss.phaseManager.currentPhase, target, boss.definition.id);
    expect(target.health.currentHp).toBe(200); // Not hit during 0.95s warning!
    boss.arenaController.update(0.85, boss.phaseManager.currentPhase, target, boss.definition.id);
    expect(target.health.currentHp).toBeLessThan(200); // Deals damage once activated

    // Defeating boss grants unique crown reward once and advances quest
    boss.enemy.health._invulnRemaining = 0;
    boss.enemy.damageReceiver.receiveDamage({ damage: 400, staggerDamage: 10, element: 'fire' });
    expect(boss.defeated).toBe(true);
    expect(inv.getItemCount('astral_sovereign_crown')).toBe(1);

    // Duplicate death / reward claim exploit attempt is blocked
    const replayClaim = rewards.grantBossVictoryRewards(ASTRAL_WARDEN_BOSS_DEF.id);
    expect(replayClaim.granted).toBe(false);
    expect(replayClaim.reason).toBe('already_claimed');
    expect(inv.getItemCount('astral_sovereign_crown')).toBe(1);

    boss.dispose();
  });

  it('manages encounter spawning limits, corpse cleanup, quest objectives, save v4 migration, and profile-invariant AI', () => {
    const events = new CombatEvents();
    const damageSystem = new DamageSystem({ combatEvents: events });
    const inv = new InventoryManager({ capacity: 12 });
    const qm = new QuestManager({ inventory: inv });
    qm.activateQuest('sanctum_gauntlet', { silent: true });

    const spawner = new EnemySpawnManager({
      damageSystem,
      combatEvents: events,
      maxActiveEnemies: 4,
      corpseCleanupDelaySec: 1.5
    });
    const encMgr = new EncounterManager({
      spawnManager: spawner,
      questManager: qm,
      combatEvents: events
    });

    // Activate regular encounter -> 2 Stalkers spawned
    const actReg = encMgr.activateEncounter('enc_meadow_stalkers');
    expect(actReg.activated).toBe(true);
    expect(actReg.spawnedCount).toBe(2);
    // Duplicate activation ignored
    expect(encMgr.activateEncounter('enc_meadow_stalkers').activated).toBe(false);

    // Cap enforcement: spawning 3rd..5th caps at 4 max active
    expect(spawner.spawnEnemy({ id: 'extra_1', archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER, position: [0, 0, 0] })).not.toBeNull();
    expect(spawner.spawnEnemy({ id: 'extra_2', archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER, position: [1, 0, 0] })).not.toBeNull();
    expect(spawner.spawnEnemy({ id: 'extra_over_cap', archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER, position: [2, 0, 0] })).toBeNull();

    spawner.despawnEnemy('extra_1');
    spawner.despawnEnemy('extra_2');

    // Kill both meadow stalkers -> encounter clears, objective completes, corpses clean up after delay
    for (const [id, rec] of Array.from(spawner.activeSpawns.entries())) {
      rec.enemy.damageReceiver.receiveDamage({ damage: 500, element: 'lightning' });
      encMgr.notifyEnemyDefeated(id);
    }
    expect(encMgr.isCompleted('enc_meadow_stalkers')).toBe(true);
    const qView = qm.getQuestView('sanctum_gauntlet');
    expect(qView.objectives.find((o) => o.id === 'obj_clear_meadow_pack')?.completed).toBe(true);

    // Step visuals past corpseCleanupDelaySec (1.5s) -> zero leaked active spawns
    spawner.updateVisuals(1.0);
    spawner.updateVisuals(0.7);
    expect(spawner.activeSpawns.size).toBe(0);

    // Save v3 (M6) safely migrates to CURRENT_SAVE_VERSION (v4) preserving magic + adding encounters & bossRewards
    const v3Save = {
      ...createEmptySaveState(),
      version: 3,
      magic: {
        unlockedSpells: ['arcane_nova', 'fire_pyre'],
        selectedSpellId: 'fire_pyre',
        upgrades: { fire_pyre: 2 },
        mana: { current: 80, maxMana: 100 },
        shieldUnlocked: true
      }
    };
    delete v3Save.encounters;
    delete v3Save.bossRewards;

    const mig = migrateSaveData(v3Save);
    expect(mig.ok).toBe(true);
    expect(mig.migratedFrom).toBe(3);
    expect(mig.data.version).toBe(CURRENT_SAVE_VERSION);
    expect(mig.data.magic.unlockedSpells).toContain('fire_pyre');
    expect(mig.data.encounters.completedEncounters).toEqual([]);
    expect(validateSaveData(mig.data).valid).toBe(true);

    // Hardware profile invariant check: AI moveSpeed & resistances are identical across VERY_LOW and ULTRA
    const lowEnemy = new EnemyBase({ archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER, profileId: 'VERY_LOW' });
    const ultraEnemy = new EnemyBase({ archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER, profileId: 'ULTRA' });
    expect(lowEnemy.health.resistances).toEqual(ultraEnemy.health.resistances);
    expect(lowEnemy.definition.moveSpeed).toBe(ultraEnemy.definition.moveSpeed);
    lowEnemy.dispose();
    ultraEnemy.dispose();
    spawner.dispose();
  });
});

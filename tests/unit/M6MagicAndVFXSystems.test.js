import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../../src/engine/physics/PhysicsWorld.js';
import { PhysicsBodyFactory } from '../../src/engine/physics/PhysicsBodyFactory.js';
import { COLLISION_GROUPS } from '../../src/engine/physics/CollisionLayers.js';
import { CombatEvents } from '../../src/engine/combat/CombatEvents.js';
import { DamageSystem } from '../../src/engine/combat/DamageSystem.js';
import { TargetingSystem } from '../../src/engine/combat/TargetingSystem.js';
import { EnemyBase } from '../../src/engine/enemies/EnemyBase.js';
import { EnemyController } from '../../src/engine/enemies/EnemyController.js';
import { InventoryManager } from '../../src/engine/inventory/InventoryManager.js';
import { MagicManager } from '../../src/engine/magic/MagicManager.js';
import { SHIELD_ABILITY_DEF, SPELL_DEFINITIONS } from '../../src/engine/magic/SpellDefinition.js';
import { VFXManager } from '../../src/engine/vfx/VFXManager.js';
import { VFXPool } from '../../src/engine/vfx/VFXPool.js';
import { getGraphicsProfile } from '../../src/engine/config/GraphicsProfiles.js';
import { CURRENT_SAVE_VERSION, validateSaveData } from '../../src/engine/persistence/SaveSchema.js';
import { migrateSaveData } from '../../src/engine/persistence/SaveMigration.js';

function makeMockCaster(pos = [0, 0, 0], yaw = 0) {
  return {
    entityId: 'player_kaelen',
    position: new THREE.Vector3(pos[0], pos[1], pos[2]),
    yaw,
    isAlive: () => true,
    isStaggeredOrHitLocked: () => false,
    isDodging: () => false,
    setCombatStance: () => {},
    playSpellAnimation: () => true,
    triggerDodge: () => true
  };
}

describe('Milestone 6 — Elemental Magic, Shield, Statuses, Upgrades, VFX Pools & Save v3', () => {
  it('enforces spell registry unlock rules, slot order, mana consumption/regen, and cooldown determinism', () => {
    const damageSystem = new DamageSystem({ combatEvents: new CombatEvents() });
    const caster = makeMockCaster([0, 0, 0], 0);
    const mgr = new MagicManager({ damageSystem, caster });

    // Only Arcane Surge (slot 4) unlocked at initial game start
    expect(mgr.registry.getAllOrdered().map((s) => s.id)).toEqual([
      'fire_pyre',
      'ice_lance',
      'lightning_arc',
      'arcane_nova'
    ]);
    expect(mgr.registry.isUnlocked('arcane_nova')).toBe(true);
    expect(mgr.registry.isUnlocked('fire_pyre')).toBe(false);

    // Locked spell cannot be selected or cast
    const lockSel = mgr.selectSlot(1);
    expect(lockSel.selected).toBe(false);
    expect(lockSel.reason).toBe('locked');

    // Unlock Fire -> auto selects Fire (18 mana, 1.05s cooldown)
    const unlocked = mgr.unlockSpell('fire_pyre', { autoSelect: true, notify: false });
    expect(unlocked.unlocked).toBe(true);
    expect(unlocked.isNew).toBe(true);
    expect(mgr.selectedSpellId).toBe('fire_pyre');

    const castRes = mgr.beginPrimaryCast({ holdCharge: false, immediate: true });
    expect(castRes.released).toBe(true);
    expect(mgr.mana.currentMana).toBe(100 - SPELL_DEFINITIONS.fire_pyre.manaCost);
    expect(mgr.cooldowns.isReady('fire_pyre')).toBe(false);

    // Mid-release animation lock rejects overlapping cast with 'busy'; after release window rejects with 'cooldown'
    const rejectBusy = mgr.beginPrimaryCast({ immediate: true });
    expect(rejectBusy.started).toBe(false);
    expect(rejectBusy.reason).toBe('busy');

    for (let i = 0; i < 6; i++) mgr.update(0.1);
    const rejectCd = mgr.beginPrimaryCast({ immediate: true });
    expect(rejectCd.started).toBe(false);
    expect(rejectCd.reason).toBe('cooldown');

    for (let i = 0; i < 8; i++) mgr.update(0.1);
    expect(mgr.cooldowns.isReady('fire_pyre')).toBe(true);
    expect(mgr.mana.currentMana).toBeGreaterThan(100 - SPELL_DEFINITIONS.fire_pyre.manaCost);

    // Drain mana and ensure insufficient_mana blocks casting
    mgr.mana.currentMana = 5;
    const noMana = mgr.beginPrimaryCast({ immediate: true });
    expect(noMana.started).toBe(false);
    expect(noMana.reason).toBe('insufficient_mana');

    mgr.dispose();
  });

  it('supports hold-to-charge scaling, clean cast interruption, and zero phantom projectiles', () => {
    const damageSystem = new DamageSystem({ combatEvents: new CombatEvents() });
    const caster = makeMockCaster([0, 0, 0], 0);
    const mgr = new MagicManager({ damageSystem, caster });
    mgr.unlockSpell('fire_pyre', { autoSelect: true, notify: false });

    const eventsSeen = [];
    mgr.events.on('*', (e) => eventsSeen.push(e.type));

    // Begin hold-charge, step until CHARGING (~0.8s), then interrupt mid-charge
    mgr.beginPrimaryCast({ holdCharge: true });
    for (let i = 0; i < 8; i++) mgr.update(0.1);
    expect(mgr.casting.castState).toBe('CHARGING');
    expect(mgr.casting.chargeRatio).toBeGreaterThan(0.5);

    const manaBeforeInterrupt = mgr.mana.currentMana;
    mgr.interruptCasting('hit_interrupt');
    expect(mgr.casting.castState).toBe('IDLE');
    expect(mgr.casting.activeProjectiles.length).toBe(0);
    expect(mgr.cooldowns.isReady('fire_pyre')).toBe(true);
    expect(mgr.mana.currentMana).toBe(manaBeforeInterrupt);
    expect(eventsSeen).toContain('cast_interrupted');

    // Now charge fully and release cleanly
    mgr.beginPrimaryCast({ holdCharge: true });
    for (let i = 0; i < 14; i++) mgr.update(0.1);
    expect(mgr.casting.chargeRatio).toBeCloseTo(1.0, 2);

    const rel = mgr.releasePrimaryCast();
    expect(rel.released).toBe(true);
    expect(rel.charged).toBe(true);
    expect(rel.manaCost).toBe(SPELL_DEFINITIONS.fire_pyre.chargeManaCost);
    expect(mgr.casting.activeProjectiles.length).toBe(1);

    // Expire projectile cleanly past maxLifetimeSec without crashes
    for (let i = 0; i < 25; i++) mgr.update(0.1);
    expect(mgr.casting.activeProjectiles.length).toBe(0);
    expect(eventsSeen).toContain('projectile_terminated');

    mgr.dispose();
  });

  it('validates Rapier projectile wall obstruction, enemy collision, damage deduplication, elemental statuses, and stun immunity', async () => {
    const pw = new PhysicsWorld();
    await pw.init();
    const factory = new PhysicsBodyFactory(pw);
    const combatEvents = new CombatEvents();
    const damageSystem = new DamageSystem({ combatEvents });

    const caster = makeMockCaster([0, 0, 0], 0);
    const mgr = new MagicManager({
      damageSystem,
      physicsWorld: pw,
      targetingSystem: new TargetingSystem(),
      caster
    });

    const enemy = new EnemyBase({
      id: 'sentinel_m6_test',
      spawnPosition: [0, 0, 6.0],
      maxHp: 200,
      staggerThreshold: 80,
      physicsWorld: pw,
      physicsFactory: factory
    });
    damageSystem.registerReceiver(enemy.id, enemy.damageReceiver);
    const enemyCtrl = new EnemyController({
      enemy,
      damageSystem,
      combatEvents,
      statusEffects: mgr.statusEffects,
      detectionRange: 14,
      moveSpeed: 2.4
    });

    pw.step(1 / 60);

    // 1. Cast Fire projectile into Sentinel -> hit + single damage application + BURN status tick
    mgr.unlockSpell('fire_pyre', { autoSelect: true, notify: false });
    mgr.beginPrimaryCast({ immediate: true });
    for (let i = 0; i < 20; i++) {
      pw.step(1 / 60);
      mgr.update(0.03);
      enemyCtrl.updateAI(0.03, caster);
      enemyCtrl.updateVisuals(0.03);
    }

    expect(enemy.health.currentHp).toBe(200 - SPELL_DEFINITIONS.fire_pyre.damage); // No AoE double-hit!
    expect(mgr.statusEffects.hasStatus(enemy.id, 'BURN')).toBe(true);
    expect(enemy.lastDamageElement).toBe('fire');

    // Step 1.3s to observe BURN ticks via manager event/status update
    let burnTicks = 0;
    mgr.onEntityStatusTick = () => {
      burnTicks += 1;
    };
    for (let i = 0; i < 14; i++) {
      mgr.update(0.1);
      enemyCtrl.updateVisuals(0.1);
    }
    expect(burnTicks).toBeGreaterThanOrEqual(2);

    // 2. Hit with Ice Lance -> applies CHILL_SLOW reducing enemy movement speed without perma-freeze
    mgr.unlockSpell('ice_lance', { autoSelect: true, notify: false });
    const iceCast = mgr.beginPrimaryCast({ immediate: true });
    expect(iceCast.released).toBe(true);
    for (let i = 0; i < 15; i++) {
      pw.step(1 / 60);
      mgr.update(0.03);
      enemyCtrl.updateAI(0.03, caster);
      enemyCtrl.updateVisuals(0.03);
    }
    const chillMods = mgr.statusEffects.getModifiers(enemy.id);
    expect(chillMods.chilled).toBe(true);
    expect(chillMods.moveSpeedMultiplier).toBeLessThan(0.6);
    expect(enemy.animSpeedScale).toBeLessThan(0.7);

    // 3. Cast Lightning Arc -> instant branching bolt hits, enters SHOCK_STUN, then enforces stun immunity
    mgr.unlockSpell('lightning_arc', { autoSelect: true, notify: false });
    mgr.beginPrimaryCast({ immediate: true });
    enemyCtrl.updateAI(0.03, caster);
    expect(mgr.statusEffects.hasStatus(enemy.id, 'SHOCK_STUN')).toBe(true);
    expect(enemyCtrl.stateMachine.currentState).toBe('STAGGER');

    // Advance past 0.90s stun & 1.15s stagger duration -> Sentinel recovers and gains 2.2s SHOCK_STUN immunity
    for (let i = 0; i < 26; i++) {
      mgr.update(0.05);
      enemyCtrl.updateAI(0.05, caster);
      enemyCtrl.updateVisuals(0.05);
    }
    expect(mgr.statusEffects.hasStatus(enemy.id, 'SHOCK_STUN')).toBe(false);
    expect(enemyCtrl.stateMachine.currentState).not.toBe('STAGGER');

    // Re-applying stun immediately during immunity window must be blocked
    const reStun = mgr.statusEffects.applyStatus(enemy.id, SPELL_DEFINITIONS.lightning_arc.statusEffect);
    expect(reStun.applied).toBe(false);
    expect(reStun.reason).toBe('stun_immunity_active');

    // 4. Solid stone wall between caster and Sentinel must block spell projectile
    factory.createStaticBox({
      center: [0, 1.2, 3.0],
      halfExtents: [3.0, 2.0, 0.3],
      collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
      meta: { tag: 'stone_wall' }
    });
    pw.step(1 / 60);
    const hpBeforeWallShot = enemy.health.currentHp;
    mgr.selectSpell('arcane_nova');
    mgr.beginPrimaryCast({ immediate: true });
    for (let i = 0; i < 16; i++) {
      pw.step(1 / 60);
      mgr.update(0.03);
      enemyCtrl.updateVisuals(0.03);
    }
    expect(enemy.health.currentHp).toBe(hpBeforeWallShot);

    enemy.dispose();
    mgr.dispose();
    pw.dispose();
  });

  it('validates Arcane Shield mitigation, shatter, expiry, spell upgrades, v2->v3 save migration, and VFX pooling parity', () => {
    const damageSystem = new DamageSystem({ combatEvents: new CombatEvents() });
    const caster = makeMockCaster([0, 0, 0], 0);
    const mgr = new MagicManager({ damageSystem, caster });
    const inv = new InventoryManager({ capacity: 12 });
    inv.addItem('astral_shard', 2);

    // Shield activation consumes 20 mana and mitigates 80% of incoming damage
    const sAct = mgr.activateShield();
    expect(sAct.activated).toBe(true);
    expect(mgr.mana.currentMana).toBe(100 - SHIELD_ABILITY_DEF.manaCost);

    const mit1 = mgr.processIncomingPlayerDamage(50);
    expect(mit1.shieldBlocked).toBe(true);
    expect(mit1.absorbed).toBe(40);
    expect(mit1.mitigatedDamage).toBe(10);
    expect(mit1.shieldBroken).toBe(false);

    // Exceeding remaining 25 HP absorb threshold shatters shield cleanly
    const mit2 = mgr.processIncomingPlayerDamage(50);
    expect(mit2.shieldBlocked).toBe(true);
    expect(mit2.shieldBroken).toBe(true);
    expect(mgr.casting.shieldActive).toBe(false);

    // Spell upgrade consumes astral_shard and scales damage cleanly
    const upg = mgr.upgradeSpell('arcane_nova', inv);
    expect(upg.upgraded).toBe(true);
    expect(upg.rank).toBe(2);
    expect(mgr.upgrades.getDamageMultiplier('arcane_nova')).toBeCloseTo(1.22, 2);
    expect(inv.getItemCount('astral_shard')).toBe(1);

    // M5 v2 save migrates cleanly into v3 without corrupting or losing M5 fields
    const legacyV2 = {
      version: 2,
      savedAt: '2026-12-19T12:00:00.000Z',
      sceneId: 'arcane_meadow_sanctum',
      player: { position: [1.5, 0.25, 6.2], yaw: 1.2, hp: 85, maxHp: 100 },
      checkpoint: { activeCheckpointId: 'shrine_checkpoint_sanctum', unlockedCheckpoints: [] },
      inventory: { capacity: 12, slots: [{ itemId: 'astral_shard', quantity: 1 }] },
      quests: { activeQuestId: 'sanctum_awakening', quests: {}, grantedRewards: [] },
      exploration: { discoveredIds: ['loc_first_shrine'], collectedIds: ['crystal_astral_plaza'] },
      worldFlags: { interactables: {}, enemyDefeated: false }
    };
    const migrated = migrateSaveData(legacyV2);
    expect(migrated.ok).toBe(true);
    expect(migrated.data.version).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.data.player.hp).toBe(85);
    expect(migrated.data.magic.unlockedSpells).toContain('arcane_nova');
    expect(validateSaveData(migrated.data).valid).toBe(true);

    // VFXPool reuse & profile scaling vs invariant simulation timing check
    const createdObjs = [];
    const pool = new VFXPool({
      initialSize: 2,
      maxSize: 4,
      factory: () => {
        const obj = { id: createdObjs.length };
        createdObjs.push(obj);
        return obj;
      }
    });
    const a = pool.acquire();
    const b = pool.acquire();
    pool.release(a);
    const c = pool.acquire();
    expect(c).toBe(a);
    expect(pool.getStats().reused).toBeGreaterThanOrEqual(1);
    pool.dispose();

    const dummyScene = new THREE.Scene();
    const vfx = new VFXManager({ scene: dummyScene, backend: 'webgl2', profile: getGraphicsProfile('VERY_LOW') });
    const vLowStats = vfx.getStats();
    vfx.applyProfile(getGraphicsProfile('ULTRA'));
    const ultraStats = vfx.getStats();
    expect(vLowStats.particleBudget).toBeLessThan(ultraStats.particleBudget);
    expect(vfx.shaderLibrary.allowComplexShaders).toBe(true);

    // Gameplay rules remain identical regardless of VFX graphics profile
    vfx.handleMagicEvent('projectile_spawn', {
      id: 'p_test',
      spellDef: SPELL_DEFINITIONS.fire_pyre,
      position: new THREE.Vector3(0, 1, 0),
      direction: new THREE.Vector3(0, 0, 1),
      chargeRatio: 0.5
    });
    vfx.update(0.05);
    vfx.dispose();
    expect(vfx.getStats().activeProjectiles).toBe(0);
    const exported = mgr.exportSaveState();
    mgr.resetEncounterState({ restoreMana: true, keepUnlocked: true });
    expect(mgr.mana.currentMana).toBe(100);
    mgr.importSaveState(exported);
    expect(mgr.upgrades.getRank('arcane_nova')).toBe(2);

    mgr.dispose();
  });
});

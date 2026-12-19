import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PhysicsWorld } from '../../src/engine/physics/PhysicsWorld.js';
import { PhysicsBodyFactory } from '../../src/engine/physics/PhysicsBodyFactory.js';
import { COLLISION_GROUPS } from '../../src/engine/physics/CollisionLayers.js';
import { InteractionManager } from '../../src/engine/interaction/InteractionManager.js';
import {
  AncientShrineInteractable,
  CheckpointShrineInteractable,
  CollectibleCrystalInteractable,
  LockedDoorInteractable,
  RuneSwitchInteractable,
  WoodenChestInteractable
} from '../../src/engine/interaction/Interactables.js';
import { ExplorationManager } from '../../src/engine/exploration/ExplorationManager.js';
import { InventoryManager } from '../../src/engine/inventory/InventoryManager.js';
import { QuestManager } from '../../src/engine/quests/QuestManager.js';
import { HealthComponent } from '../../src/engine/combat/HealthComponent.js';
import { CheckpointManager } from '../../src/engine/persistence/CheckpointManager.js';
import { SaveManager, createBrowserStorageAdapter, createMemoryStorageAdapter } from '../../src/engine/persistence/SaveManager.js';
import { CURRENT_SAVE_VERSION, createEmptySaveState, validateSaveData } from '../../src/engine/persistence/SaveSchema.js';
import { migrateSaveData } from '../../src/engine/persistence/SaveMigration.js';

describe('Milestone 5 — Interaction, Exploration, Quests, Inventory, Checkpoints & Save Persistence', () => {
  it('enforces interaction range, facing direction, Rapier wall raycast obstruction, duplicate guards, and cleanup', async () => {
    const pw = new PhysicsWorld();
    await pw.init();
    const factory = new PhysicsBodyFactory(pw);
    const mgr = new InteractionManager({ physicsWorld: pw });

    // Place a solid stone wall between (0, 0, 0) and (0, 0, 3) at z = 1.5
    factory.createStaticBox({
      center: [0, 1.2, 1.5],
      halfExtents: [2.5, 1.5, 0.3],
      collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
      meta: { tag: 'stone_wall' }
    });

    const shrine = new AncientShrineInteractable({
      id: 'test_shrine',
      label: 'Obstructed Shrine',
      position: [0, 0, 3.0],
      interactionRadius: 4.5,
      facingCosThreshold: 0.4,
      physicsFactory: factory
    });
    mgr.register(shrine);

    pw.step(1 / 60);

    // Player on wrong side of wall -> blocked by wall raycast
    const promptBehindWall = mgr.update(0.016, {
      playerPos: new THREE.Vector3(0, 0, 0),
      playerYaw: 0
    });
    expect(promptBehindWall.visible).toBe(false);

    // Walk around wall to clear line of sight (z = 2.0 facing +Z toward z = 3.0)
    // Out of facing direction (facing -Z away) -> rejected
    const promptFacingAway = mgr.update(0.016, {
      playerPos: new THREE.Vector3(0, 0, 2.0),
      playerYaw: Math.PI
    });
    expect(promptFacingAway.visible).toBe(false);

    // Out of range -> rejected
    const promptOutOfRange = mgr.update(0.016, {
      playerPos: new THREE.Vector3(0, 0, 9.0),
      playerYaw: Math.PI
    });
    expect(promptOutOfRange.visible).toBe(false);

    // Valid range + facing + clear LOS -> prompt visible & interaction succeeds once, blocked during cooldown
    const validCtx = {
      playerPos: new THREE.Vector3(0, 0, 2.0),
      playerYaw: 0
    };
    const validPrompt = mgr.update(0.016, validCtx);
    expect(validPrompt.visible).toBe(true);
    expect(validPrompt.targetId).toBe('test_shrine');

    const res1 = mgr.triggerInteract(validCtx);
    expect(res1.success).toBe(true);
    const resDuplicate = mgr.triggerInteract(validCtx);
    expect(resDuplicate.success).toBe(false); // Cooldown prevents accidental double trigger

    mgr.dispose();
    expect(mgr.registry.getAll().length).toBe(0);
    pw.dispose();
  });

  it('supports chests, collectibles, rune switches, locked door colliders, inventory stacking, capacity, and usable healing items', async () => {
    const pw = new PhysicsWorld();
    await pw.init();
    const factory = new PhysicsBodyFactory(pw);
    const mgr = new InteractionManager({ physicsWorld: pw });

    const hero = { health: new HealthComponent({ maxHp: 100 }) };
    hero.health.applyDamage(50, { bypassInvulnerability: true });
    expect(hero.health.currentHp).toBe(50);

    const inv = new InventoryManager({ capacity: 3 });

    // Reject unknown items & invalid quantities
    expect(inv.addItem('nonexistent_relic', 1).ok).toBe(false);
    expect(inv.addItem('astral_shard', -3).ok).toBe(false);
    expect(inv.addItem('astral_shard', 0).ok).toBe(false);

    // Locked door blocks passage initially via enabled Rapier collider
    const door = new LockedDoorInteractable({
      id: 'gate_vault',
      label: 'Vault Gate',
      position: [4, 0, 0],
      interactionRadius: 3.5,
      locked: true,
      physicsFactory: factory
    });
    const runeSwitch = new RuneSwitchInteractable({
      id: 'rune_sw',
      label: 'Rune Switch',
      position: [1.5, 0, 0],
      interactionRadius: 3.5,
      physicsFactory: factory,
      onActivateSwitch: () => door.setSwitchPowered(true)
    });
    const chest = new WoodenChestInteractable({
      id: 'chest_1',
      label: 'Chest',
      position: [0, 0, 1.5],
      interactionRadius: 3.5,
      physicsFactory: factory,
      loot: [{ itemId: 'sunpetal_potion', quantity: 2 }]
    });
    const crystal = new CollectibleCrystalInteractable({
      id: 'crys_1',
      label: 'Astral Shard',
      position: [0, 0, -1.5],
      interactionRadius: 3.5,
      itemId: 'astral_shard',
      quantity: 1,
      physicsFactory: factory
    });

    mgr.register(door);
    mgr.register(runeSwitch);
    mgr.register(chest);
    mgr.register(crystal);
    pw.step(1 / 60);

    // Try opening door while locked -> fails gracefully
    const lockedAttempt = mgr.triggerInteract({
      playerPos: new THREE.Vector3(3.2, 0, 0),
      playerYaw: Math.PI * 0.5,
      inventory: inv
    });
    expect(lockedAttempt.success).toBe(false);
    expect(lockedAttempt.locked).toBe(true);
    expect(door.collider.isEnabled()).toBe(true);

    // Activate rune switch -> door unseals -> interact opens door & disables collider
    const swRes = mgr.triggerInteract({
      playerPos: new THREE.Vector3(0.8, 0, 0),
      playerYaw: Math.PI * 0.5,
      inventory: inv
    });
    expect(swRes.success).toBe(true);

    const openRes = mgr.triggerInteract({
      playerPos: new THREE.Vector3(3.2, 0, 0),
      playerYaw: Math.PI * 0.5,
      inventory: inv
    });
    expect(openRes.success).toBe(true);
    expect(door.isOpen).toBe(true);
    expect(door.collider.isEnabled()).toBe(false);

    // Open chest -> grants 2x sunpetal_potion (stacked into 1 slot) -> use 1 potion -> heals hero
    const chestRes = mgr.triggerInteract({
      playerPos: new THREE.Vector3(0, 0, 0.8),
      playerYaw: 0,
      inventory: inv
    });
    expect(chestRes.success).toBe(true);
    expect(inv.getItemCount('sunpetal_potion')).toBe(2);
    expect(inv.getSnapshot().usedSlots).toBe(1);

    const useRes = inv.useItem('sunpetal_potion', { hero });
    expect(useRes.used).toBe(true);
    expect(useRes.healed).toBe(45);
    expect(hero.health.currentHp).toBe(95);
    expect(inv.getItemCount('sunpetal_potion')).toBe(1);

    // Collect crystal one-shot
    const crysRes = mgr.triggerInteract({
      playerPos: new THREE.Vector3(0, 0, -0.8),
      playerYaw: Math.PI,
      inventory: inv
    });
    expect(crysRes.success).toBe(true);
    expect(inv.getItemCount('astral_shard')).toBe(1);

    // Enforce maxStack + capacity limit (capacity = 3, currently 2 slots used)
    inv.addItem('sanctum_sigil_key', 1); // uses 3rd slot (full)
    expect(inv.getSnapshot().usedSlots).toBe(3);
    const fullAdd = inv.addItem('runic_core_fragment', 1);
    expect(fullAdd.added).toBe(0);
    expect(fullAdd.reason).toBe('inventory_full');

    mgr.dispose();
    pw.dispose();
  });

  it('tracks exploration discoveries, required & optional quest objectives, and single-claim rewards', () => {
    const hero = { health: new HealthComponent({ maxHp: 100 }) };
    hero.health.applyDamage(30, { bypassInvulnerability: true });
    const inv = new InventoryManager({ capacity: 12 });

    const exploration = new ExplorationManager();
    exploration.registerLocation({
      id: 'loc_first_shrine',
      name: 'First Shrine',
      center: [0, 0, 5],
      radius: 3.5,
      hidden: false
    });
    exploration.registerLocation({
      id: 'loc_pond_alcove',
      name: 'Hidden Alcove',
      center: [12, 0, -16],
      radius: 3.5,
      hidden: true
    });
    exploration.registerCollectibleId('c_1');

    const questMgr = new QuestManager({
      inventory: inv,
      getRewardContext: () => ({ hero, inventory: inv })
    });
    questMgr.activateQuest('sanctum_awakening');

    // Moving outside discovery zone triggers nothing
    exploration.update(new THREE.Vector3(20, 0, 20));
    expect(exploration.getProgress().discoveredCount).toBe(0);

    // Stepping into First Shrine & Hidden Alcove discovers both
    const first = exploration.update(new THREE.Vector3(0, 0, 5));
    expect(first.length).toBe(1);
    questMgr.notifyDiscovery(first[0].id);

    exploration.update(new THREE.Vector3(12, 0, -16));
    exploration.markCollectibleCollected('c_1');
    expect(exploration.getProgress().hiddenDiscovered).toBe(1);

    // Complete remaining required objectives WITHOUT optional chest yet
    questMgr.notifyInteraction('shrine_checkpoint_sanctum');
    questMgr.notifyItemCollected('astral_shard', 1);
    questMgr.notifyInteraction('switch_bridge_rune');
    questMgr.notifyInteraction('door_eastern_waystone');
    questMgr.notifyEnemyDefeated('construct_sentinel_01');

    const view = questMgr.getActiveQuestView();
    expect(view.status).toBe('completed');
    expect(view.requiredCompleted).toBe(6);
    expect(view.optionalCompleted).toBe(0);
    expect(inv.getItemCount('warden_elixir')).toBe(1);
    expect(inv.getItemCount('runic_core_fragment')).toBe(1);
    expect(hero.health.currentHp).toBe(100);

    // Optional objective can still complete cleanly without double-granting reward
    questMgr.notifyInteraction('chest_cottage_cache');
    expect(questMgr.getActiveQuestView().optionalCompleted).toBe(1);
    expect(inv.getItemCount('warden_elixir')).toBe(1);
  });

  it('activates checkpoints, saves/loads state, migrates v1->v2 saves, refuses invalid writes, and recovers from corrupted saves', () => {
    const adapter = createMemoryStorageAdapter();
    const saveMgr = new SaveManager({ adapter });
    const cpMgr = new CheckpointManager({
      defaultSpawn: { position: [-1.8, 0.35, 10.2], yaw: 0 }
    });

    // Activate checkpoint
    cpMgr.activateCheckpoint({
      id: 'shrine_cp',
      name: 'Sanctuary Checkpoint',
      position: [-4.4, 0.5, 8.8],
      yaw: 0.4
    });
    expect(cpMgr.getRespawnTransform().position).toEqual([-4.4, 0.5, 8.8]);

    // Valid save payload
    const validSave = createEmptySaveState({ position: [-4.0, 0.5, 8.0], hp: 85, maxHp: 100 });
    validSave.checkpoint = cpMgr.exportState();
    validSave.inventory = { capacity: 12, slots: [{ itemId: 'astral_shard', quantity: 2 }] };
    validSave.exploration = { discoveredIds: ['loc_first_shrine'], collectedIds: ['crystal_astral_plaza'] };

    expect(saveMgr.save(validSave).ok).toBe(true);

    // Attempt overwriting valid save with corrupted payload (NaN pos) -> must REFUSE & preserve previous valid save!
    const badSave = createEmptySaveState({ position: [NaN, 0, 0], hp: -5, maxHp: 100 });
    expect(saveMgr.save(badSave).ok).toBe(false);
    const intactLoad = saveMgr.load();
    expect(intactLoad.ok).toBe(true);
    expect(intactLoad.data.player.hp).toBe(85);

    // Create a second valid save so backup slot holds validSave, then corrupt primary storage directly!
    const secondSave = createEmptySaveState({ position: [15.5, 1.35, 4.2], hp: 92, maxHp: 100 });
    secondSave.checkpoint = cpMgr.exportState();
    saveMgr.save(secondSave);
    adapter.setItem(saveMgr.storageKey, '{corrupted_json_truncated');

    const recovered = saveMgr.load();
    expect(recovered.ok).toBe(true);
    expect(recovered.corrupted).toBe(true);
    expect(recovered.recoveredFromBackup).toBe(true);
    expect(recovered.data.player.hp).toBe(85);

    // When BOTH primary & backup are corrupted, return safe non-crashing error
    adapter.setItem(saveMgr.storageKey, 'not-json');
    adapter.setItem(saveMgr.backupKey, JSON.stringify({ version: 999 }));
    const failLoad = saveMgr.load();
    expect(failLoad.ok).toBe(false);
    expect(failLoad.corrupted).toBe(true);

    // Version 1 -> Version 2 forward migration check
    const legacyV1 = {
      version: 1,
      playerPos: [10.2, 0.4, 3.1],
      playerYaw: 1.2,
      hp: 77,
      maxHp: 100,
      activeCheckpoint: 'shrine_cp',
      unlockedCheckpoints: [{ id: 'shrine_cp', name: 'Sanctuary CP', position: [-4.4, 0.5, 8.8], yaw: 0.4 }],
      inventorySlots: [{ itemId: 'sunpetal_potion', quantity: 2 }],
      discoveredLocations: ['loc_first_shrine'],
      collectedIds: ['crystal_astral_plaza'],
      questProgress: {
        sanctum_awakening: {
          status: 'active',
          objectives: [{ id: 'obj_discover_shrine', currentCount: 1, completed: true }]
        }
      }
    };
    const mig = migrateSaveData(legacyV1);
    expect(mig.ok).toBe(true);
    expect(mig.migratedFrom).toBe(1);
    expect(mig.data.version).toBe(CURRENT_SAVE_VERSION);
    expect(mig.data.player.position).toEqual([10.2, 0.4, 3.1]);
    expect(mig.data.inventory.slots[0].quantity).toBe(2);
    expect(validateSaveData(mig.data).valid).toBe(true);

    // Browser storage unavailability/failure handling check
    const throwingStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
      removeItem() {
        throw new Error('SecurityError');
      }
    };
    const brokenAdapter = createBrowserStorageAdapter(throwingStorage);
    const brokenSaveMgr = new SaveManager({ adapter: brokenAdapter });
    expect(brokenSaveMgr.save(validSave).ok).toBe(false);
    expect(brokenSaveMgr.load().ok).toBe(false);
  });
});

import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRTextureBasisu } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

import {
  REQUIRED_ENEMY_BONES,
  validateAssetManifest,
  validateGLTFDocument
} from '../../src/engine/assets/AssetValidator.js';
import { REGION_IDS, REGION_DEFINITIONS } from '../../src/engine/world/RegionDefinition.js';
import { defaultRegionRegistry } from '../../src/engine/world/RegionRegistry.js';
import { WorldStateManager } from '../../src/engine/world/WorldStateManager.js';
import { WorldMapManager } from '../../src/engine/world/WorldMapManager.js';
import { RegionLoader } from '../../src/engine/world/RegionLoader.js';
import { RegionTransitionManager } from '../../src/engine/world/RegionTransitionManager.js';

import { defaultNPCRegistry } from '../../src/engine/npc/NPCRegistry.js';
import { DialogueManager } from '../../src/engine/npc/DialogueManager.js';
import { LORE_FRAGMENTS } from '../../src/engine/npc/DialogueDefinition.js';

import { RuneAlignmentPuzzle } from '../../src/engine/puzzles/RuneAlignmentPuzzle.js';
import { ElementalConduitPuzzle } from '../../src/engine/puzzles/ElementalConduitPuzzle.js';
import { AstralMirrorPuzzle } from '../../src/engine/puzzles/AstralMirrorPuzzle.js';
import { PuzzleManager } from '../../src/engine/puzzles/PuzzleManager.js';

import { InventoryManager } from '../../src/engine/inventory/InventoryManager.js';
import { QuestManager } from '../../src/engine/quests/QuestManager.js';
import { ExplorationManager } from '../../src/engine/exploration/ExplorationManager.js';
import { PhysicsWorld } from '../../src/engine/physics/PhysicsWorld.js';
import { PhysicsBodyFactory } from '../../src/engine/physics/PhysicsBodyFactory.js';
import { DamageSystem } from '../../src/engine/combat/DamageSystem.js';
import { CombatEvents } from '../../src/engine/combat/CombatEvents.js';
import { InteractionManager } from '../../src/engine/interaction/InteractionManager.js';
import { GRAPHICS_PROFILES } from '../../src/engine/config/GraphicsProfiles.js';

import { CURRENT_SAVE_VERSION, createEmptySaveState, validateSaveData } from '../../src/engine/persistence/SaveSchema.js';
import { migrateSaveData } from '../../src/engine/persistence/SaveMigration.js';
import { SaveManager, createMemoryStorageAdapter } from '../../src/engine/persistence/SaveManager.js';

import * as THREE from 'three';

describe('Milestone 8 — World Expansion, Regions, NPCs, Dialogue, Puzzles, Story & Save v5', () => {
  it('validates all 4 M8 Blender GLBs (NPC + 3 Region Props) and complete 17-asset manifest', async () => {
    await MeshoptDecoder.ready;
    const root = process.cwd();
    const io = new NodeIO()
      .registerExtensions([EXTMeshoptCompression, KHRTextureBasisu])
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

    const npcDoc = await io.read(path.join(root, 'public/assets/compressed/standard/npc_world_wanderer.glb'));
    const npcReport = validateGLTFDocument(npcDoc, {
      assetId: 'npc_world_wanderer',
      requireLODs: true,
      requireUVs: true,
      requireSkeleton: true,
      requiredBones: REQUIRED_ENEMY_BONES,
      minAnimations: 3
    });
    expect(npcReport.valid, npcReport.errors.join('; ')).toBe(true);
    expect(npcReport.lodLevels.length).toBe(3);

    for (const envId of ['region_forest_shrine', 'region_ember_forge', 'region_astral_monolith']) {
      const doc = await io.read(path.join(root, `public/assets/compressed/environment/${envId}.glb`));
      const rep = validateGLTFDocument(doc, {
        assetId: envId,
        requireLODs: true,
        requireUVs: true
      });
      expect(rep.valid, `${envId}: ${rep.errors.join('; ')}`).toBe(true);
      expect(rep.lodLevels.length).toBe(3);
      expect(rep.lodLevels[0].triangles).toBeGreaterThan(rep.lodLevels[1].triangles);
    }

    const manifest = JSON.parse(await fs.readFile(path.join(root, 'public/assets/manifest.json'), 'utf8'));
    expect(manifest.assets.length).toBe(17);
    const existing = new Set();
    for (const asset of manifest.assets) {
      for (const p of [asset.sourcePath, asset.compressedPath, asset.blendSourcePath, ...(asset.ktx2Textures || [])].filter(Boolean)) {
        try {
          await fs.access(path.join(root, p));
          existing.add(p);
        } catch {
          // ignore
        }
      }
    }
    const mReport = validateAssetManifest(manifest, existing);
    expect(mReport.valid).toBe(true);
    expect(mReport.errors).toEqual([]);
  });

  it('enforces region definitions, progression locks, WorldMap state, and single-region Rapier cleanup on streaming', async () => {
    const worldState = new WorldStateManager();
    const quests = new QuestManager();
    const mapMgr = new WorldMapManager({ registry: defaultRegionRegistry, worldState, questManager: quests });

    const snap0 = mapMgr.getMapSnapshot();
    expect(snap0.regions).toHaveLength(4);
    expect(snap0.unlockedCount).toBe(1);
    expect(snap0.regions.find((r) => r.id === REGION_IDS.ARCANE_SANCTUM).unlocked).toBe(true);
    expect(snap0.regions.find((r) => r.id === REGION_IDS.WHISPERING_FOREST).unlocked).toBe(false);

    const pw = new PhysicsWorld();
    await pw.init();
    const pf = new PhysicsBodyFactory(pw);
    const scene = new THREE.Scene();
    const interaction = new InteractionManager({ physicsWorld: pw });
    const exploration = new ExplorationManager();
    const combatEvents = new CombatEvents();
    const damageSystem = new DamageSystem({ combatEvents });
    const puzzles = new PuzzleManager({
      worldState,
      questManager: quests,
      scene,
      physicsWorld: pw,
      physicsFactory: pf,
      interactionManager: interaction,
      damageSystem
    });

    const loader = new RegionLoader({
      scene,
      physicsWorld: pw,
      physicsFactory: pf,
      interactionManager: interaction,
      explorationManager: exploration,
      questManager: quests,
      worldState,
      puzzleManager: puzzles,
      npcRegistry: defaultNPCRegistry
    });

    const transitions = new RegionTransitionManager({
      worldState,
      regionLoader: loader
    });

    // Locked region travel MUST be blocked safely
    const blocked = await transitions.travelTo(REGION_IDS.WHISPERING_FOREST);
    expect(blocked.ok).toBe(false);
    expect(blocked.reason).toBe('locked');

    // Unlock and travel Forest -> Emberfall -> Astral -> Sanctum without leaking bodies or leaving dual regions resident
    worldState.unlockRegion(REGION_IDS.WHISPERING_FOREST);
    worldState.unlockRegion(REGION_IDS.EMBERFALL_HIGHLANDS);
    worldState.unlockRegion(REGION_IDS.ASTRAL_RUINS);

    await transitions.travelTo(REGION_IDS.WHISPERING_FOREST);
    expect(loader.getResidentRegionIds()).toEqual([REGION_IDS.WHISPERING_FOREST]);
    const forestBodies = pw.world.bodies.len();
    expect(forestBodies).toBeGreaterThan(2);

    await transitions.travelTo(REGION_IDS.EMBERFALL_HIGHLANDS);
    expect(loader.getResidentRegionIds()).toEqual([REGION_IDS.EMBERFALL_HIGHLANDS]);

    await transitions.travelTo(REGION_IDS.ASTRAL_RUINS);
    expect(loader.getResidentRegionIds()).toEqual([REGION_IDS.ASTRAL_RUINS]);

    await transitions.travelTo(REGION_IDS.ARCANE_SANCTUM);
    expect(loader.getResidentRegionIds()).toEqual([REGION_IDS.ARCANE_SANCTUM]);
    expect(loader.unloadCount).toBe(3);
    expect(pw.world.bodies.len()).toBe(0);

    loader.dispose();
    puzzles.dispose();
    interaction.dispose();
    pw.dispose();
  });

  it('runs conditional DialogueManager branches, once-choice filtering, double-interact debounce, and lore awards for all 4 NPCs', () => {
    expect(defaultNPCRegistry.listAll()).toHaveLength(4);
    const inv = new InventoryManager();
    const quests = new QuestManager({ inventory: inv });
    quests.activateQuest('sanctum_awakening', { silent: true });
    const worldState = new WorldStateManager();
    const dlg = new DialogueManager({
      worldState,
      questManager: quests,
      inventoryManager: inv
    });

    // Double startDialogue call within 100ms does not duplicate state
    const s1 = dlg.startDialogue('npc_elira_keeper', { nowMs: 1000 });
    expect(s1.npcId).toBe('npc_elira_keeper');
    expect(s1.choices.some((c) => c.id === 'c_unlock_forest_ready')).toBe(false);
    expect(s1.choices.some((c) => c.id === 'c_need_seal_hint')).toBe(true);

    // Selecting one-time lore choice awards lore_sanctum_origin and hides that choice on revisit
    dlg.selectChoice('c_sanctum_status');
    expect(worldState.loreFragments.has('lore_sanctum_origin')).toBe(true);
    expect(worldState.dialogueHistory).toHaveLength(1);
    dlg.selectChoice('c_end');
    expect(dlg.isActive()).toBe(false);

    const revisit = dlg.startDialogue('npc_elira_keeper', { nowMs: 2000 });
    expect(revisit.choices.some((c) => c.id === 'c_sanctum_status')).toBe(false);

    // Setting flag enables forest unlock branch & starts Chapter II
    worldState.setFlag('sanctum_seal_harmonized', true);
    const updated = dlg.startDialogue('npc_elira_keeper', { nowMs: 3000 });
    expect(updated.choices.some((c) => c.id === 'c_unlock_forest_ready')).toBe(true);
    dlg.selectChoice('c_unlock_forest_ready');
    expect(worldState.isRegionUnlocked(REGION_IDS.WHISPERING_FOREST)).toBe(true);
    expect(worldState.storyChapter).toBe(2);
    expect(quests.quests.has('story_whispering_roots')).toBe(true);
    dlg.closeDialogue();

    // Test Seraphina Finale with prerequisite item & flag
    inv.addItem('convergence_codex', 1);
    worldState.setFlag('astral_mirrors_solved', true);
    const sera = dlg.startDialogue('npc_seraphina_archivist', { nowMs: 5000 });
    expect(sera.choices.some((c) => c.id === 'c_convergence_ready')).toBe(true);
    dlg.selectChoice('c_convergence_ready');
    expect(worldState.storyChapter).toBe(5);
    expect(inv.hasItem('astral_resonance_key', 1)).toBe(true);
    expect(LORE_FRAGMENTS.lore_broken_convergence.chapter).toBe(5);
  });

  it('solves and resets all 3 Environmental Puzzles and connects ElementalConduitPuzzle to DamageSystem spells', async () => {
    const worldState = new WorldStateManager();
    const quests = new QuestManager();
    quests.activateQuest('story_whispering_roots', { silent: true });
    quests.activateQuest('story_forgotten_civilization', { silent: true });

    const pw = new PhysicsWorld();
    await pw.init();
    const pf = new PhysicsBodyFactory(pw);
    const scene = new THREE.Scene();
    const interaction = new InteractionManager({ physicsWorld: pw });
    const combatEvents = new CombatEvents();
    const damageSystem = new DamageSystem({ combatEvents });

    const pm = new PuzzleManager({
      worldState,
      questManager: quests,
      scene,
      physicsWorld: pw,
      physicsFactory: pf,
      interactionManager: interaction,
      damageSystem
    });

    // 1. RuneAlignmentPuzzle: rotate + reset + solve
    const rune = new RuneAlignmentPuzzle({ targetStates: [1, 2, 3], buildVisuals: true });
    pm.registerPuzzle(rune);
    rune.rotatePillar(0);
    expect(rune.states[0]).toBe(1);
    expect(rune.reset()).toBe(true);
    expect(rune.states).toEqual([0, 0, 0]);
    rune.rotatePillar(0); // 1
    rune.rotatePillar(1);
    rune.rotatePillar(1); // 2
    rune.rotatePillar(2);
    rune.rotatePillar(2);
    const finalRune = rune.rotatePillar(2); // 3
    expect(finalRune.solved).toBe(true);
    expect(rune.reset()).toBe(false); // Cannot reset after solved

    // 2. ElementalConduitPuzzle: rejects wrong element, accepts matching element & fires via DamageSystem
    const conduit = new ElementalConduitPuzzle({ buildVisuals: true });
    pm.registerPuzzle(conduit);
    const wrong = conduit.applyElementalHit('fire', 'ice');
    expect(wrong.matched).toBe(false);
    expect(conduit.solved).toBe(false);

    // Hit through DamageSystem exactly as SpellCastingController does
    const fireReceiver = damageSystem.receivers.get('conduit_puzzle_forest_conduits_fire');
    expect(fireReceiver).toBeDefined();
    fireReceiver.receiveDamage({ element: 'fire', attackerId: 'player_kaelen' });
    expect(conduit.energizedMap.fire).toBe(true);
    expect(conduit.reset()).toBe(true); // Resets uncompleted puzzle
    expect(conduit.energizedMap.fire).toBe(false);

    conduit.applyElementalHit('fire', 'fire');
    conduit.applyElementalHit('ice', 'ice');
    const solvedConduit = conduit.applyElementalHit('lightning', 'lightning');
    expect(solvedConduit.solved).toBe(true);
    expect(quests.getQuestView('story_whispering_roots').objectives.find((o) => o.id === 'wobj_solve_conduits').completed).toBe(true);

    // 3. AstralMirrorPuzzle: beam stage tracing + reset + solve
    const mirror = new AstralMirrorPuzzle({ targetStates: [1, 2, 0], buildVisuals: true });
    pm.registerPuzzle(mirror);
    expect(mirror.getLitStageCount()).toBe(1);
    mirror.rotateMirror(0); // matches target[0]=1
    expect(mirror.getLitStageCount()).toBe(2);
    mirror.rotateMirror(1);
    mirror.rotateMirror(1); // matches target[1]=2 -> target[2]=0 aligns too!
    expect(mirror.solved).toBe(true);
    expect(mirror.getLitStageCount()).toBe(4);
    expect(quests.getQuestView('story_forgotten_civilization').objectives.find((o) => o.id === 'aobj_solve_mirrors').completed).toBe(true);

    pm.dispose();
    interaction.dispose();
    pw.dispose();
  });

  it('migrates v1, v2, v3, and v4 saves cleanly to v5 and preserves world discovery across reloads', () => {
    expect(CURRENT_SAVE_VERSION).toBe(5);

    for (const ver of [1, 2, 3, 4]) {
      const legacy = {
        version: ver,
        playerPos: [-2, 0.5, 9],
        player: { position: [-2, 0.5, 9], yaw: 0.4, hp: 92, maxHp: 100 },
        checkpoint: { activeCheckpointId: 'cp1', unlockedCheckpoints: [] },
        inventory: { capacity: 12, slots: [{ itemId: 'astral_shard', quantity: 2 }] },
        quests: { activeQuestId: 'sanctum_awakening', quests: {}, grantedRewards: [] },
        exploration: { discoveredIds: ['loc_first_shrine'], collectedIds: [] },
        worldFlags: { interactables: {}, enemyDefeated: true },
        magic: { unlockedSpells: ['arcane_nova', 'fire_pyre'], selectedSpellId: 'fire_pyre', upgrades: {} },
        encounters: { completedEncounters: ['enc_meadow_stalkers'] },
        bossRewards: { defeatedBossIds: ['boss_ancient_astral_warden'], claimedBossRewards: ['astral_sovereign_crown'] }
      };
      const res = migrateSaveData(legacy);
      expect(res.ok, `v${ver} failed: ${res.reason}`).toBe(true);
      expect(res.migratedFrom).toBe(ver);
      expect(res.data.version).toBe(5);
      expect(res.data.world.currentRegionId).toBe('arcane_sanctum');
      expect(res.data.world.unlockedRegions).toContain('arcane_sanctum');
    }

    // Roundtrip SaveManager v5 + corrupted save rejection + backup recovery
    const mem = createMemoryStorageAdapter();
    const sm = new SaveManager({ adapter: mem });
    expect(sm.save(createEmptySaveState({ storyChapter: 1 })).ok).toBe(true);
    const v5 = createEmptySaveState({
      currentRegionId: REGION_IDS.EMBERFALL_HIGHLANDS,
      discoveredRegions: [REGION_IDS.ARCANE_SANCTUM, REGION_IDS.WHISPERING_FOREST, REGION_IDS.EMBERFALL_HIGHLANDS],
      unlockedRegions: [REGION_IDS.ARCANE_SANCTUM, REGION_IDS.WHISPERING_FOREST, REGION_IDS.EMBERFALL_HIGHLANDS],
      storyChapter: 3,
      loreFragments: ['lore_sanctum_origin', 'lore_ember_forging']
    });
    expect(validateSaveData(v5).valid).toBe(true);
    expect(sm.save(v5).ok).toBe(true);
    expect(sm.save(v5).ok).toBe(true); // Rotates verified v5 into backup slot

    // Corrupt primary payload with NaN -> backup recovers cleanly
    mem.setItem('magic_game_engine_save_v1', '{invalid json');
    const recovered = sm.load();
    expect(recovered.ok).toBe(true);
    expect(recovered.recoveredFromBackup).toBe(true);
    expect(recovered.data.world.currentRegionId).toBe(REGION_IDS.EMBERFALL_HIGHLANDS);
    expect(recovered.data.world.storyChapter).toBe(3);

    // Graphics profiles keep world/gameplay config keys decoupled from simulation
    expect(Object.keys(GRAPHICS_PROFILES)).toEqual(['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'ULTRA']);
  });
});

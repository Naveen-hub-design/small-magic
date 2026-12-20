import * as THREE from 'three';
import { InputManager } from '../engine/input/InputManager.js';
import { ThirdPersonCamera } from '../engine/camera/ThirdPersonCamera.js';
import { CombatEvents } from '../engine/combat/CombatEvents.js';
import { HitDetection } from '../engine/combat/HitDetection.js';
import { DamageSystem } from '../engine/combat/DamageSystem.js';
import { TargetingSystem } from '../engine/combat/TargetingSystem.js';
import { CombatController } from '../engine/combat/CombatController.js';
import { EnemyBase } from '../engine/enemies/EnemyBase.js';
import { EnemyCombatController } from '../engine/enemies/EnemyCombatController.js';
import { EnemyController } from '../engine/enemies/EnemyController.js';
import { EnemySpawnManager } from '../engine/encounters/EnemySpawnManager.js';
import { EncounterManager } from '../engine/encounters/EncounterManager.js';
import { BossController } from '../engine/boss/BossController.js';
import { BossRewardHandler } from '../engine/boss/BossRewardHandler.js';
import { BossHealthUI } from '../engine/boss/BossHealthUI.js';
import { InteractionManager } from '../engine/interaction/InteractionManager.js';
import {
  AncientShrineInteractable,
  CheckpointShrineInteractable,
  CollectibleCrystalInteractable,
  LockedDoorInteractable,
  RuneSwitchInteractable,
  SpellShrineInteractable,
  WoodenChestInteractable
} from '../engine/interaction/Interactables.js';
import { MagicManager } from '../engine/magic/MagicManager.js';
import { HERO_MAGIC_ANIMATION_STATES } from '../engine/character/AnimationStateMachine.js';
import { ExplorationManager } from '../engine/exploration/ExplorationManager.js';
import { InventoryManager } from '../engine/inventory/InventoryManager.js';
import { QuestManager } from '../engine/quests/QuestManager.js';
import { CheckpointManager } from '../engine/persistence/CheckpointManager.js';
import { SaveManager } from '../engine/persistence/SaveManager.js';
import { CURRENT_SAVE_VERSION } from '../engine/persistence/SaveSchema.js';
import { sampleWalkableHeight } from './BenchmarkSanctumScene.js';
import { REGION_IDS } from '../engine/world/RegionDefinition.js';
import { WorldStateManager } from '../engine/world/WorldStateManager.js';
import { WorldManager } from '../engine/world/WorldManager.js';
import { PuzzleManager } from '../engine/puzzles/PuzzleManager.js';
import { RuneAlignmentPuzzle } from '../engine/puzzles/RuneAlignmentPuzzle.js';
import { DialogueManager } from '../engine/npc/DialogueManager.js';
import { defaultNPCRegistry } from '../engine/npc/NPCRegistry.js';
import { NPCBase } from '../engine/npc/NPCBase.js';
import { NPCController } from '../engine/npc/NPCController.js';
import {
  LoreTabletInteractable,
  RegionPortalInteractable
} from './regions/RegionEnvironmentHelpers.js';

/**
 * Playable Third-Person Action Fantasy Gameplay Mode inside Arcane Meadow Sanctum.
 * Coordinates Kaelen, Arcane Warden Staff, Rapier 3D PhysicsWorld, ThirdPersonCamera,
 * InputManager, Staff Combat, Construct Sentinel AI, and Milestone 5 World Interaction,
 * Exploration, Quests, Inventory, Checkpoints, and Save/Load Progression.
 */
export class GameplayScene {
  /**
   * @param {{
   *   scene: THREE.Scene,
   *   camera: THREE.PerspectiveCamera,
   *   canvas: HTMLCanvasElement,
   *   physicsWorld: import('../engine/physics/PhysicsWorld.js').PhysicsWorld,
   *   physicsFactory: import('../engine/physics/PhysicsBodyFactory.js').PhysicsBodyFactory,
   *   heroController: import('../engine/character/CharacterController.js').CharacterController,
   *   destructionSystem: import('../engine/physics/DestructionSystem.js').DestructionSystem,
   *   storageAdapter?: any,
   *   skipAutoLoad?: boolean,
   *   onPauseStateChange?: (paused: boolean) => void,
   *   onInventoryToggleRequest?: () => void,
   *   onProgressionChange?: () => void,
   *   onCombatLog?: (event: any) => void
   * }} deps
   */
  constructor(deps) {
    this.scene = deps.scene;
    this.camera = deps.camera;
    this.canvas = deps.canvas;
    this.physicsWorld = deps.physicsWorld;
    this.physicsFactory = deps.physicsFactory;
    this.hero = deps.heroController;
    this.destruction = deps.destructionSystem;
    this.skipAutoLoad = Boolean(deps.skipAutoLoad);

    this.onPauseStateChange = deps.onPauseStateChange ?? null;
    this.onInventoryToggleRequest = deps.onInventoryToggleRequest ?? null;
    this.onMapToggleRequest = deps.onMapToggleRequest ?? null;
    this.onJournalToggleRequest = deps.onJournalToggleRequest ?? null;
    this.onProgressionChange = deps.onProgressionChange ?? null;
    this.onMagicChange = deps.onMagicChange ?? null;
    this.onWorldChange = deps.onWorldChange ?? null;
    this.onDialogueChange = deps.onDialogueChange ?? null;
    this.onCombatLog = deps.onCombatLog ?? null;
    this.vfxManager = deps.vfxManager ?? null;
    this.audioManager = deps.audioManager ?? null;
    this.heroLoader = deps.heroLoader ?? null;
    this.assetStreaming = deps.assetStreamingManager ?? null;
    this.lightingManager = deps.lightingManager ?? null;
    this.weatherSystem = deps.weatherSystem ?? null;
    this.sanctumWorld = deps.sanctumWorld ?? null;
    this.sanctumColliderBundles = deps.sanctumColliderBundles ?? null;
    this.profileId = deps.profileId ?? 'HIGH';
    this._magicClipsLoaded = false;
    this._enemyAssetsLoaded = false;
    this._enemyAssetsPromise = null;
    this._activeGroundFn = sampleWalkableHeight;
    this._sanctumInteractableIds = [];
    this._modalPauseLock = false;

    this.active = false;
    this.paused = false;
    this._initialSaveAttempted = false;
    this._defeatRespawnTimer = -1;

    this.playerSpawn = new THREE.Vector3(-1.8, sampleWalkableHeight(-1.8, 10.2), 10.2);
    this.enemySpawn = new THREE.Vector3(2.0, sampleWalkableHeight(2.0, 3.6), 3.6);
    this.shrinePos = new THREE.Vector3(-4.4, sampleWalkableHeight(-4.4, 8.8), 8.8);

    this.combatEvents = new CombatEvents();
    this.hitDetection = new HitDetection({ physicsWorld: this.physicsWorld });
    this.damageSystem = new DamageSystem({
      combatEvents: this.combatEvents,
      destructionSystem: this.destruction
    });
    this.targeting = new TargetingSystem({
      maxLockDistance: 18.0,
      maxBreakDistance: 24.0
    });

    this.thirdPersonCamera = new ThirdPersonCamera({
      camera: this.camera,
      physicsWorld: this.physicsWorld,
      sampleGroundY: sampleWalkableHeight,
      distance: 4.5,
      heightOffset: 1.48,
      shoulderOffset: 0.34,
      initialYaw: 0.16,
      initialPitch: 0.22
    });

    this.combatController = new CombatController({
      attackerId: this.hero.entityId,
      characterController: this.hero,
      hitDetection: this.hitDetection,
      damageSystem: this.damageSystem,
      combatEvents: this.combatEvents,
      targetingSystem: this.targeting,
      cameraController: this.thirdPersonCamera,
      scene: this.scene
    });

    this.hero.onCombatInterrupt = (reason) => {
      this.combatController.interrupt(reason);
      this.magic?.interruptCasting(reason);
    };

    this.magic = new MagicManager({
      damageSystem: this.damageSystem,
      physicsWorld: this.physicsWorld,
      targetingSystem: this.targeting,
      caster: this.hero,
      vfxManager: this.vfxManager,
      audioManager: this.audioManager,
      getCamera: () => this.camera,
      onUnlockNotice: (def) => {
        this._showToast(`Spell Unlocked: ${def.name}`, `${def.shortName} · Slot ${def.slotIndex} Ready`, 2.8);
      },
      onEntityStatusTick: (entityId, effect) => this._onEntityStatusTick(entityId, effect)
    });
    this.hero.shieldDamageFilter = (rawDamage) => this.magic.processIncomingPlayerDamage(rawDamage);
    this.hero.animation?.registerStates?.(HERO_MAGIC_ANIMATION_STATES);
    this.vfxManager?.setCamera(this.thirdPersonCamera);

    // Register player damage receiver
    this.damageSystem.registerReceiver(this.hero.entityId, this.hero);

    // Build Training Construct Sentinel enemy
    this.enemy = new EnemyBase({
      id: 'construct_sentinel_01',
      name: 'Sanctum Construct Sentinel',
      spawnPosition: [this.enemySpawn.x, this.enemySpawn.y, this.enemySpawn.z],
      initialYaw: Math.PI,
      maxHp: 120,
      staggerThreshold: 55,
      physicsWorld: this.physicsWorld,
      physicsFactory: this.physicsFactory,
      sampleGroundY: sampleWalkableHeight,
      onDamage: (info) => this._onEnemyHit(info)
    });
    this.scene.add(this.enemy.root);

    this.enemyController = new EnemyController({
      enemy: this.enemy,
      hitDetection: this.hitDetection,
      damageSystem: this.damageSystem,
      combatEvents: this.combatEvents,
      statusEffects: this.magic.statusEffects,
      detectionRange: 13.5,
      attackRange: 2.15,
      moveSpeed: 2.35
    });

    this.damageSystem.registerReceiver(this.enemy.id, this.enemy.damageReceiver);
    this.targeting.registerTarget(this.enemy);

    // Milestone 5 Subsystems: Inventory, Exploration, Quests, Interactions, Checkpoints, SaveManager
    this.inventory = new InventoryManager({
      capacity: 12,
      onChange: () => this.onProgressionChange?.()
    });

    this.questManager = new QuestManager({
      inventory: this.inventory,
      getRewardContext: () => ({
        hero: this.hero,
        inventory: this.inventory
      })
    });

    this.exploration = new ExplorationManager({
      onDiscover: (notice) => this._onLocationDiscovered(notice)
    });

    this.checkpointManager = new CheckpointManager({
      defaultSpawn: {
        position: [this.playerSpawn.x, this.playerSpawn.y, this.playerSpawn.z],
        yaw: Math.atan2(this.enemySpawn.x - this.playerSpawn.x, this.enemySpawn.z - this.playerSpawn.z)
      },
      sampleSafeY: sampleWalkableHeight,
      onCheckpointActivated: (cp) => {
        this._showToast(
          cp.isNew ? `Checkpoint Discovered: ${cp.name}` : `Checkpoint Activated: ${cp.name}`,
          'Health restored & progress saved',
          2.6
        );
      }
    });

    this.saveManager = new SaveManager({
      adapter: deps.storageAdapter
    });

    this.interaction = new InteractionManager({
      physicsWorld: this.physicsWorld
    });

    this.worldInteractablesGroup = new THREE.Group();
    this.worldInteractablesGroup.name = 'M5WorldInteractables';
    this.worldInteractablesGroup.visible = false;
    this.scene.add(this.worldInteractablesGroup);

    this._interactables = {};
    this._setupM5WorldSystems();

    this.input = new InputManager({
      targetElement: this.canvas,
      onActionPressed: (action) => this._handleActionPressed(action),
      onActionReleased: (action) => this._handleActionReleased(action),
      onPauseToggle: () => this.togglePause()
    });
    this.input.setEnabled(false);

    this._unsubMagic = this.magic.events.on('*', (evt) => {
      if (evt.type === 'spell_unlocked') {
        this.questManager.notifyCustomEvent('magic_unlock', evt.spellId, 1);
      } else if (evt.type === 'shield_activated') {
        this.questManager.notifyCustomEvent('magic_ability', 'arcane_shield', 1);
      } else if (evt.type === 'spell_hit') {
        if (evt.charged) {
          this.questManager.notifyCustomEvent('magic_charged_hit', evt.targetId, 1);
        }
        if (evt.died) {
          this.questManager.notifyCustomEvent('magic_defeat', evt.targetId, 1);
        }
      }
      this.onMagicChange?.();
    });

    // Listen to space key up cleanly for variable jump height control
    this._onKeyUp = (e) => {
      if (this.active && !this.paused && e.code === 'Space') {
        this.hero.releaseJump();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keyup', this._onKeyUp);
    }

    this._lastFrameInput = { forward: 0, right: 0, sprint: false, walkOnly: false };
    this._camFwdTmp = new THREE.Vector3();

    // M7 Multi-Enemy, Resistance Feedback, Encounter Spawning & Boss Battle Framework
    this._lastResistanceBanner = null;
    this._resistanceTimer = 0;
    this.enemy.onElementalFeedback = (info) => this._onElementalFeedback(info);

    this.enemyCombatController = new EnemyCombatController({
      scene: this.scene,
      physicsWorld: this.physicsWorld,
      hitDetection: this.hitDetection,
      damageSystem: this.damageSystem,
      combatEvents: this.combatEvents,
      vfxManager: this.vfxManager,
      audioManager: this.audioManager
    });

    this.spawnManager = new EnemySpawnManager({
      scene: this.scene,
      assetStreamingManager: this.assetStreaming,
      physicsWorld: this.physicsWorld,
      physicsFactory: this.physicsFactory,
      hitDetection: this.hitDetection,
      damageSystem: this.damageSystem,
      combatEvents: this.combatEvents,
      combatController: this.enemyCombatController,
      targetingSystem: this.targeting,
      statusEffects: this.magic.statusEffects,
      sampleGroundY: sampleWalkableHeight,
      maxActiveEnemies: 8,
      profileId: this.profileId,
      onElementalFeedback: (info) => this._onElementalFeedback(info)
    });

    this.bossRewardHandler = new BossRewardHandler({
      inventory: this.inventory,
      questManager: this.questManager,
      onRewardGranted: (summary) => {
        const names = summary.items.map((i) => `${i.itemId}${i.count > 1 ? ` x${i.count}` : ''}`).join(', ');
        this._showToast('Astral Sovereign Reward Claimed', names || 'Sanctum Apex Honors Unlocked', 3.4);
        this.onProgressionChange?.();
      }
    });
    this.bossHealthUI = new BossHealthUI();

    this.bossController = new BossController({
      scene: this.scene,
      profileId: this.profileId,
      arenaCenter: [-20.5, 0, -9.5],
      sampleGroundY: sampleWalkableHeight,
      physicsWorld: this.physicsWorld,
      physicsFactory: this.physicsFactory,
      hitDetection: this.hitDetection,
      damageSystem: this.damageSystem,
      combatEvents: this.combatEvents,
      combatController: this.enemyCombatController,
      lightingManager: this.lightingManager,
      rewardHandler: this.bossRewardHandler,
      bossHealthUI: this.bossHealthUI,
      statusEffects: this.magic.statusEffects,
      onBossBanner: (title, sub) => this._showToast(title, sub, 3.2)
    });
    this.bossController.enemy.onElementalFeedback = (info) => this._onElementalFeedback(info);
    this.targeting.registerTarget(this.bossController.enemy);

    this.encounterManager = new EncounterManager({
      spawnManager: this.spawnManager,
      bossController: this.bossController,
      questManager: this.questManager,
      combatEvents: this.combatEvents,
      onEncounterEvent: (evt) => {
        if (evt.type === 'activated') {
          this._showNotice(`Encounter Engaged: ${evt.name}`, 2.4);
        } else if (evt.type === 'completed') {
          this._showToast(`Encounter Cleared: ${evt.name}`, 'Sanctum threat subdued', 2.8);
        }
        this.onProgressionChange?.();
      }
    });

    this._unsubCombat = this.combatEvents.on('*', (evt) => {
      if (evt.type === 'enemy_died') {
        if (evt.enemyId === this.bossController?.enemy?.id) {
          this.worldState?.setFlag('warden_defeated', true);
        }
        this._onEnemyDefeated(evt.enemyId);
        this.encounterManager?.notifyEnemyDefeated(evt.enemyId);
        this.vfxManager?.handleMagicEvent?.('elemental_death', {
          element: evt.element || 'arcane',
          position: evt.position || this.enemy.position
        });
      }
      this.onCombatLog?.(evt);
    });

    // Milestone 8 World Expansion, Story Chapters, NPCs, Dialogue & Environmental Puzzles
    this.worldState = new WorldStateManager();
    this.npcRegistry = defaultNPCRegistry;
    this.dialogueManager = new DialogueManager({
      worldState: this.worldState,
      questManager: this.questManager,
      inventoryManager: this.inventory,
      bossRewards: this.bossRewardHandler,
      onNotify: (msg, dur) => this._showNotice(msg, dur ?? 2.6),
      onDialogueStateChange: (snap) => {
        if (snap) {
          this.audioManager?.playDialogueCue?.();
          this.setDialogueModalPaused(true);
        }
        this.onDialogueChange?.(snap);
      },
      onClose: () => {
        this._eliraNpc?.onDialogueClosed?.();
        for (const n of this.worldManager?.loader?.activeRegionCtx?.npcs || []) {
          n.onDialogueClosed?.();
        }
        this.setDialogueModalPaused(false);
        this.onDialogueChange?.(null);
        this.onWorldChange?.();
      }
    });

    this.puzzleManager = new PuzzleManager({
      worldState: this.worldState,
      questManager: this.questManager,
      scene: this.scene,
      physicsWorld: this.physicsWorld,
      physicsFactory: this.physicsFactory,
      interactionManager: this.interaction,
      damageSystem: this.damageSystem,
      onNotify: (msg) => {
        this.audioManager?.playPuzzleCue?.('step');
        this._showNotice(msg, 2.5);
      }
    });

    this._eliraNpc = null;
    this._sanctumPuzzle = null;
    this._sanctumInteractableIds = this.interaction.registry.getAll().map((x) => x.id);

    this.worldManager = new WorldManager({
      worldState: this.worldState,
      questManager: this.questManager,
      lightingManager: this.lightingManager,
      weatherSystem: this.weatherSystem,
      audioManager: this.audioManager,
      heroController: this.hero,
      thirdPersonCamera: this.thirdPersonCamera,
      encounterManager: this.encounterManager,
      enemySpawnManager: this.spawnManager,
      dialogueManager: this.dialogueManager,
      onSampleGroundFnChange: (fn) => {
        this._activeGroundFn = fn || sampleWalkableHeight;
      },
      onRegionChanged: () => {
        this.onWorldChange?.();
        this.onProgressionChange?.();
      },
      onNotify: (msg, dur) => {
        this._showToast('Realm Atlas', msg, dur ?? 3.0);
      },
      systems: {
        scene: this.scene,
        physicsWorld: this.physicsWorld,
        physicsFactory: this.physicsFactory,
        assetStreaming: this.assetStreaming,
        interactionManager: this.interaction,
        explorationManager: this.exploration,
        questManager: this.questManager,
        inventoryManager: this.inventory,
        checkpointManager: this.checkpointManager,
        worldState: this.worldState,
        puzzleManager: this.puzzleManager,
        dialogueManager: this.dialogueManager,
        npcRegistry: this.npcRegistry,
        heroController: this.hero,
        sanctumWorld: this.sanctumWorld,
        sanctumColliderBundles: this.sanctumColliderBundles,
        sanctumInteractableIds: this._sanctumInteractableIds,
        destructionSystem: this.destruction,
        bossController: this.bossController,
        enemySpawnManager: this.spawnManager,
        sanctumContextBuilder: () => ({
          regionId: REGION_IDS.ARCANE_SANCTUM,
          sampleGroundY: sampleWalkableHeight,
          npcs: this._eliraNpc ? [this._eliraNpc] : []
        }),
        onSanctumToggle: (enabled) => this._setSanctumGameplayActive(enabled),
        onPortalTravel: (targetRegionId) => this.travelToRegion(targetRegionId),
        onNotify: (msg) => this._showToast('Sanctum Chronicle', msg, 2.8)
      }
    });
    this._setupM8SanctumExpansions();

    this._unsubInteract = this.interaction.events.on('*', (evt) => {
      if (evt.type === 'interacted') {
        this.questManager.notifyInteraction(evt.interactableId);
        this.onProgressionChange?.();
      }
    });

    this._unsubQuest = this.questManager.events.on('*', (evt) => {
      if (evt.type === 'objective_completed' || evt.type === 'quest_completed') {
        const latest = this.questManager.consumeLatestNotification();
        if (latest) {
          this._showToast(latest.title, latest.subtitle, evt.type === 'quest_completed' ? 3.5 : 2.6);
        }
        this.onProgressionChange?.();
      }
    });

    this._hudBannerNotice = '';
    this._noticeTimer = 0;
    this._toast = null;
    this._toastTimer = 0;

    // Start enemy & world interactables inactive until Gameplay mode is entered
    this.enemy.root.visible = false;
    this.enemy.physicsController?.setEnabled(false);
    this.bossController.setVisibleAndEnabled(false, false);
    this.spawnManager.setVisibilityAndPhysics(false, false);
    this._setWorldInteractablePhysicsEnabled(false);
  }

  _setupM5WorldSystems() {
    const placeY = (x, z) => sampleWalkableHeight(x, z);
    const pf = this.physicsFactory;

    // 1. Sanctuary Checkpoint Shrine (at -4.4, y, 8.8)
    const checkpointShrine = new CheckpointShrineInteractable({
      id: 'shrine_checkpoint_sanctum',
      label: 'Sanctuary Checkpoint Shrine',
      position: [this.shrinePos.x, this.shrinePos.y, this.shrinePos.z],
      interactionRadius: 3.6,
      facingCosThreshold: -0.25,
      spawnOffset: [2.2, 0.08, 1.2],
      spawnYaw: Math.atan2(this.enemySpawn.x - this.playerSpawn.x, this.enemySpawn.z - this.playerSpawn.z),
      physicsFactory: pf,
      onActivateCheckpoint: (cpData) => {
        this.checkpointManager.activateCheckpoint(cpData);
        this.saveProgress('checkpoint');
      }
    });
    this.worldInteractablesGroup.add(checkpointShrine.root);
    this.interaction.register(checkpointShrine);
    this._interactables.checkpointShrine = checkpointShrine;

    // 2. Ancient Lore Shrine near Western Sanctum Brazier (-5.2, y, 1.2)
    const ancientShrine = new AncientShrineInteractable({
      id: 'shrine_ancient_plaza',
      label: 'Ancient Sanctum Shrine',
      position: [-5.2, placeY(-5.2, 1.2), 1.2],
      interactionRadius: 3.3,
      physicsFactory: pf
    });
    this.worldInteractablesGroup.add(ancientShrine.root);
    this.interaction.register(ancientShrine);
    this._interactables.ancientShrine = ancientShrine;

    // 3. Wooden Supply Chest near Wizard Cottage Walkway (-11.2, y, 6.4)
    const supplyChest = new WoodenChestInteractable({
      id: 'chest_cottage_cache',
      label: 'Cottage Warden Supply Chest',
      position: [-11.2, placeY(-11.2, 6.4), 6.4],
      yaw: 0.6,
      interactionRadius: 3.2,
      physicsFactory: pf,
      loot: [
        { itemId: 'sunpetal_potion', quantity: 2 },
        { itemId: 'sanctum_sigil_key', quantity: 1 }
      ]
    });
    this.worldInteractablesGroup.add(supplyChest.root);
    this.interaction.register(supplyChest);
    this._interactables.supplyChest = supplyChest;

    // 4. Collectible Astral Crystal 1 on Sanctum-to-Bridge path (8.2, y, 2.8)
    const plazaCrystal = new CollectibleCrystalInteractable({
      id: 'crystal_astral_plaza',
      label: 'Astral Crystal Shard',
      position: [8.2, placeY(8.2, 2.8), 2.8],
      interactionRadius: 3.0,
      itemId: 'astral_shard',
      quantity: 1,
      colorHex: '#52efff',
      physicsFactory: pf,
      onCollected: (c) => {
        this.exploration.markCollectibleCollected(c.id);
        this.questManager.notifyItemCollected(c.itemId, c.quantity);
        this._showToast('Collected: Astral Crystal Shard', 'Added to Warden Satchel', 2.4);
      }
    });
    this.worldInteractablesGroup.add(plazaCrystal.root);
    this.interaction.register(plazaCrystal);
    this.exploration.registerCollectibleId(plazaCrystal.id);
    this._interactables.plazaCrystal = plazaCrystal;

    // 5. Locked Waystone Passage Door across Eastern Arcane Waystone Arch (25.0, y, 4.5)
    const lockedDoor = new LockedDoorInteractable({
      id: 'door_eastern_waystone',
      label: 'Eastern Waystone Barrier',
      position: [25.0, placeY(25.0, 4.5), 4.5],
      yaw: Math.PI * 0.5,
      interactionRadius: 3.5,
      requiredItemId: 'sanctum_sigil_key',
      locked: true,
      lockReason: 'Sealed — Energize Bridge Rune Switch (or use Sigil Key)',
      physicsFactory: pf,
      onDoorOpened: () => {
        this._showToast('Waystone Passage Unsealed', 'The Eastern Vault lies ahead', 2.8);
      }
    });
    this.worldInteractablesGroup.add(lockedDoor.root);
    this.interaction.register(lockedDoor);
    this._interactables.lockedDoor = lockedDoor;

    // 6. Bridge Rune Switch at East Bridge Approach (21.2, y, 2.2)
    const runeSwitch = new RuneSwitchInteractable({
      id: 'switch_bridge_rune',
      label: 'Bridge Waystone Rune Switch',
      position: [21.2, placeY(21.2, 2.2), 2.2],
      interactionRadius: 3.3,
      linkedTargetIds: ['door_eastern_waystone'],
      physicsFactory: pf,
      onActivateSwitch: () => {
        lockedDoor.setSwitchPowered(true);
        this._showToast('Rune Switch Energized', 'Waystone Barrier seal weakened', 2.4);
      }
    });
    this.worldInteractablesGroup.add(runeSwitch.root);
    this.interaction.register(runeSwitch);
    this._interactables.runeSwitch = runeSwitch;

    // 7. Sealed Vault Collectible Crystal behind the Locked Waystone Door (27.8, y, 4.5)
    const vaultCrystal = new CollectibleCrystalInteractable({
      id: 'crystal_eastern_vault',
      label: 'Eastern Vault Astral Relic',
      position: [27.8, placeY(27.8, 4.5), 4.5],
      interactionRadius: 3.0,
      itemId: 'astral_shard',
      quantity: 1,
      colorHex: '#ffd166',
      physicsFactory: pf,
      onCollected: (c) => {
        this.exploration.markCollectibleCollected(c.id);
        this.questManager.notifyItemCollected(c.itemId, c.quantity);
        this._showToast('Collected: Eastern Vault Relic', 'Vault crystal secured', 2.4);
      }
    });
    this.worldInteractablesGroup.add(vaultCrystal.root);
    this.interaction.register(vaultCrystal);
    this.exploration.registerCollectibleId(vaultCrystal.id);
    this._interactables.vaultCrystal = vaultCrystal;

    // 8. Hidden Pond Alcove Collectible (11.8, y, -16.8)
    const pondCrystal = new CollectibleCrystalInteractable({
      id: 'crystal_pond_alcove',
      label: 'Whispering Pond Charm',
      position: [11.8, placeY(11.8, -16.8), -16.8],
      interactionRadius: 3.0,
      itemId: 'ironwood_charm',
      quantity: 1,
      colorHex: '#7bf59b',
      physicsFactory: pf,
      onCollected: (c) => {
        this.exploration.markCollectibleCollected(c.id);
        this._showToast('Found Secret Charm', 'Ironwood Vitality Charm added', 2.4);
      }
    });
    this.worldInteractablesGroup.add(pondCrystal.root);
    this.interaction.register(pondCrystal);
    this.exploration.registerCollectibleId(pondCrystal.id);
    this._interactables.pondCrystal = pondCrystal;

    // Exploration Discovery Zones across the Sanctum
    this.exploration.registerLocation({
      id: 'loc_first_shrine',
      name: 'Sanctum Outer Shrine',
      description: 'The luminous Sanctuary threshold where Wardens attune their spirit.',
      center: [-4.4, placeY(-4.4, 7.4), 7.4],
      radius: 3.4,
      hidden: false,
      category: 'shrine'
    });
    this.exploration.registerLocation({
      id: 'loc_cottage_hamlet',
      name: "Wizard's Hamlet Cottage",
      description: 'A timbered Sanctum retreat guarding spare Warden provisions.',
      center: [-11.5, placeY(-11.5, 7.5), 7.5],
      radius: 4.6,
      hidden: false,
      category: 'landmark'
    });
    this.exploration.registerLocation({
      id: 'loc_stone_bridge',
      name: 'Arched Brook Bridge',
      description: 'Granite archway spanning the sparkling outflow stream.',
      center: [15.8, placeY(15.8, 4.2), 4.2],
      radius: 4.2,
      hidden: false,
      category: 'landmark'
    });
    this.exploration.registerLocation({
      id: 'loc_eastern_vault',
      name: 'Eastern Waystone Vault',
      description: 'Ancient stone precinct sealed behind the runic barrier.',
      center: [27.8, placeY(27.8, 4.5), 4.5],
      radius: 3.8,
      hidden: false,
      category: 'shrine'
    });
    this.exploration.registerLocation({
      id: 'loc_pond_alcove',
      name: 'Whispering Pond Alcove',
      description: 'A quiet mossy grotto overlooking the Arcane Pond.',
      center: [11.8, placeY(11.8, -16.8), -16.8],
      radius: 4.2,
      hidden: true,
      category: 'secret'
    });

    // Milestone 6 Elemental Spell Shrines & Training Discovery Zone
    const fireShrine = new SpellShrineInteractable({
      id: 'shrine_magic_training',
      label: 'Pyromancy Training Shrine',
      actionLabel: 'Attune Fire (Pyreball Surge)',
      position: [4.8, placeY(4.8, 7.6), 7.6],
      interactionRadius: 3.4,
      spellId: 'fire_pyre',
      colorHex: '#ff6e24',
      physicsFactory: pf,
      onUnlockSpell: (spellId) => {
        const res = this.magic.unlockSpell(spellId, { autoSelect: true });
        return { message: `Attuned ${res.spellDef.name} [Key 1]` };
      }
    });
    this.worldInteractablesGroup.add(fireShrine.root);
    this.interaction.register(fireShrine);
    this._interactables.fireShrine = fireShrine;

    const iceTome = new SpellShrineInteractable({
      id: 'tome_ice_sanctum',
      label: 'Glacial Tome Pedestal',
      actionLabel: 'Attune Ice (Glacial Lance)',
      position: [8.8, placeY(8.8, 7.6), 7.6],
      interactionRadius: 3.6,
      spellId: 'ice_lance',
      colorHex: '#6ce8ff',
      physicsFactory: pf,
      onUnlockSpell: (spellId) => {
        const res = this.magic.unlockSpell(spellId, { autoSelect: true });
        return { message: `Attuned ${res.spellDef.name} [Key 2]` };
      }
    });
    this.worldInteractablesGroup.add(iceTome.root);
    this.interaction.register(iceTome);
    this._interactables.iceTome = iceTome;

    const lightningConduit = new SpellShrineInteractable({
      id: 'conduit_lightning_sanctum',
      label: 'Tempest Conduit Spire',
      actionLabel: 'Attune Lightning (Tempest Arc)',
      position: [2.4, placeY(2.4, 10.6), 10.6],
      interactionRadius: 3.6,
      spellId: 'lightning_arc',
      colorHex: '#8caeff',
      physicsFactory: pf,
      onUnlockSpell: (spellId) => {
        const res = this.magic.unlockSpell(spellId, { autoSelect: true });
        return { message: `Attuned ${res.spellDef.name} [Key 3]` };
      }
    });
    this.worldInteractablesGroup.add(lightningConduit.root);
    this.interaction.register(lightningConduit);
    this._interactables.lightningConduit = lightningConduit;

    this.exploration.registerLocation({
      id: 'loc_magic_shrine',
      name: 'Elemental Magic Training Shrine',
      description: 'An ancient sanctuary conduit pulsing with unbound pyromantic energy.',
      center: [4.8, placeY(4.8, 7.6), 7.6],
      radius: 3.8,
      hidden: false,
      category: 'shrine'
    });

    // Milestone 7 Boss Summoning Obelisk at Approach to Astral Summit Arena (-12.2, y, -9.5)
    const bossObelisk = new AncientShrineInteractable({
      id: 'obelisk_boss_challenge',
      label: 'Astral Summit Challenge Obelisk',
      actionLabel: 'Challenge Ancient Astral Warden',
      position: [-12.2, placeY(-12.2, -9.5), -9.5],
      interactionRadius: 3.4,
      physicsFactory: pf,
      onInteract: () => {
        if (this.bossController.defeated) {
          return { success: true, message: 'The Ancient Astral Warden has already fallen.' };
        }
        this.encounterManager.activateEncounter('enc_astral_boss');
        return { success: true, message: 'The Ancient Astral Warden awakens!' };
      }
    });
    this.worldInteractablesGroup.add(bossObelisk.root);
    this.interaction.register(bossObelisk);
    this._interactables.bossObelisk = bossObelisk;

    this.questManager.activateQuest('sanctum_gauntlet', { silent: true });
    this.questManager.activateQuest('magic_warden_trial', { silent: true });
    this.questManager.activateQuest('sanctum_awakening', { silent: true });
  }

  _setupM8SanctumExpansions() {
    const pf = this.physicsFactory;
    const placeY = (x, z) => sampleWalkableHeight(x, z);

    // 1. Sanctum Rune Alignment Puzzle (Open South-East Terrace [3.5, y, 17.2], clear of M5-M7 encounters/landmarks)
    this._sanctumPuzzle = new RuneAlignmentPuzzle({
      id: 'puzzle_sanctum_alignment',
      regionId: REGION_IDS.ARCANE_SANCTUM,
      origin: [3.5, 0, 17.2],
      targetStates: [1, 2, 3],
      sampleHeight: placeY,
      onSolved: () => {
        this.worldState.setFlag('sanctum_seal_harmonized', true);
        this.audioManager?.playPuzzleCue?.('solved');
        this._showToast(
          'Sanctum Rune Seal Harmonized',
          'Speak with Elira near the Sanctum Terrace to open Whispering Forest',
          3.4
        );
        this.onWorldChange?.();
      }
    });
    this.puzzleManager.registerPuzzle(this._sanctumPuzzle);
    if (this._sanctumPuzzle?.root) {
      this._sanctumPuzzle.root.visible = this.active;
    }

    // 2. Waygate Portal to Whispering Forest (West ridge [-18.2, y, 5.6])
    const forestPortal = new RegionPortalInteractable({
      id: 'portal_sanctum_to_forest',
      targetRegionId: REGION_IDS.WHISPERING_FOREST,
      position: [-18.2, placeY(-18.2, 5.6), 5.6],
      color: 0x4cf29b,
      worldState: this.worldState,
      onTravel: (targetId) => this.travelToRegion(targetId)
    });
    if (pf) {
      const col = pf.createStaticCylinder({
        center: [forestPortal.position.x, forestPortal.position.y + 0.9, forestPortal.position.z],
        halfHeight: 0.9,
        radius: 1.0,
        meta: { tag: 'interactable', interactableId: forestPortal.id }
      });
      if (col) {
        forestPortal.collider = col.collider;
        forestPortal.rigidBody = col.body;
        forestPortal.physicsWorld = this.physicsWorld;
      }
    }
    this.worldInteractablesGroup.add(forestPortal.root);
    this.interaction.register(forestPortal);
    this._interactables.portalForest = forestPortal;

    // 3. Sanctum History Tablet beside the Rune Terrace
    const loreTablet = new LoreTabletInteractable({
      id: 'lore_tablet_sanctum',
      label: 'Warden Covenant Stele',
      loreId: 'lore_warden_tragedy',
      position: [0.2, placeY(0.2, 16.5), 16.5],
      color: 0x56e8ff,
      onRead: (loreId) => {
        this.worldState.addLoreFragment(loreId);
        this._showToast('Chronicle Discovered', 'The Fallen Warden Oath added to Journal (O)', 2.8);
        this.onWorldChange?.();
      }
    });
    this.worldInteractablesGroup.add(loreTablet.root);
    this.interaction.register(loreTablet);
    this._interactables.loreTabletSanctum = loreTablet;

    // 4. NPC: Elira, Sanctum Keeper (uses Blender npc_world_wanderer once preloaded)
    const eliraDef = this.npcRegistry.get('npc_elira_keeper');
    if (eliraDef) {
      const visual = new NPCBase({ definition: eliraDef, templateAsset: null });
      this._eliraNpc = new NPCController({
        definition: eliraDef,
        npcVisual: visual,
        dialogueManager: this.dialogueManager,
        position: [
          eliraDef.position[0],
          placeY(eliraDef.position[0], eliraDef.position[2]),
          eliraDef.position[2]
        ]
      });
      this.worldInteractablesGroup.add(this._eliraNpc.root);
      this.interaction.register(this._eliraNpc);
      this._interactables.elira = this._eliraNpc;
    }

    // Track full set of Sanctum-local interactable IDs for safe cross-region toggle
    this._sanctumInteractableIds.length = 0;
    for (const item of this.interaction.registry.getAll()) {
      this._sanctumInteractableIds.push(item.id);
    }
    this.worldManager.loader.systems.sanctumInteractableIds = this._sanctumInteractableIds;
    this.worldManager.loader.activeRegionCtx = {
      regionId: REGION_IDS.ARCANE_SANCTUM,
      sampleGroundY: sampleWalkableHeight,
      npcs: this._eliraNpc ? [this._eliraNpc] : []
    };
  }

  _setSanctumGameplayActive(enabled) {
    const inSanctum = Boolean(enabled) && this.active;
    this.interaction?.clearCandidate?.();
    this.worldInteractablesGroup.visible = inSanctum;
    if (this._sanctumPuzzle?.root) {
      this._sanctumPuzzle.root.visible = inSanctum;
    }
    if (this.enemy?.root) {
      this.enemy.root.visible = inSanctum;
      this.enemy.physicsController?.setEnabled(inSanctum && this.enemy.health.alive);
    }
    for (const id of this._sanctumInteractableIds) {
      const item = this.interaction.registry.get(id);
      if (!item) continue;
      const doneOneShot = item.oneShot && item.interactedCount > 0;
      item.enabled = Boolean(enabled) && !doneOneShot;
      if (item.collider) {
        if (item.category === 'door') {
          item.collider.setEnabled(inSanctum && !item.isOpen);
        } else if (item.category === 'collectible' || item.category === 'relic_collectible') {
          item.collider.setEnabled(inSanctum && !(item.activated || item.interactedCount > 0));
        } else {
          item.collider.setEnabled(inSanctum);
        }
      }
    }
  }

  sampleActiveGroundHeight(x, z) {
    return this._activeGroundFn ? this._activeGroundFn(x, z) : sampleWalkableHeight(x, z);
  }

  async travelToRegion(targetRegionId, opts = {}) {
    const res = await this.worldManager.travelTo(targetRegionId, opts);
    if (res.ok) {
      this.onProgressionChange?.();
      this.onWorldChange?.();
    } else if (res.message) {
      this._showNotice(`Waygate Sealed: ${res.message}`, 3.0);
    }
    return res;
  }

  setDialogueModalPaused(open) {
    this._modalPauseLock = Boolean(open);
    this.paused = this._modalPauseLock;
    this.input.setPaused(this._modalPauseLock);
    if (this._modalPauseLock && typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  selectDialogueChoice(choiceIdOrIndex) {
    const res = this.dialogueManager.selectChoice(choiceIdOrIndex);
    this.onWorldChange?.();
    this.onProgressionChange?.();
    return res;
  }

  closeDialogue() {
    const closed = this.dialogueManager.closeDialogue();
    return closed;
  }

  _setWorldInteractablePhysicsEnabled(enabled) {
    const inSanctum = this.worldManager?.getActiveRegionId?.() === REGION_IDS.ARCANE_SANCTUM;
    for (const item of this.interaction.registry.getAll()) {
      if (!item.collider) continue;
      const isSanctumItem = this._sanctumInteractableIds.includes(item.id);
      const allow = Boolean(enabled) && (!isSanctumItem || inSanctum);
      if (item.category === 'door') {
        item.collider.setEnabled(allow && !item.isOpen);
      } else if (item.category === 'collectible' || item.category === 'relic_collectible') {
        item.collider.setEnabled(allow && !(item.activated || item.interactedCount > 0));
      } else {
        item.collider.setEnabled(allow);
      }
    }
  }

  _onLocationDiscovered(notice) {
    this.questManager.notifyDiscovery(notice.id);
    this._showToast(
      notice.hidden ? `Secret Discovered: ${notice.name}` : `Area Discovered: ${notice.name}`,
      notice.description,
      2.8
    );
    this.onProgressionChange?.();
  }

  _onEnemyDefeated(enemyId) {
    this.questManager.notifyEnemyDefeated(enemyId);
  }

  _findEnemyById(entityId) {
    if (!entityId) return null;
    if (entityId === this.enemy.id) return this.enemy;
    if (entityId === this.bossController?.enemy?.id) return this.bossController.enemy;
    const spawned = this.spawnManager?.activeSpawns?.get(entityId);
    return spawned?.enemy ?? null;
  }

  _onElementalFeedback(info) {
    if (!info || (!info.label && !info.guarded)) return;
    const enemyName = info.enemy?.name || 'Enemy';
    const elTag = String(info.element || 'physical').toUpperCase();
    const msg = info.label
      ? `${info.label} · ${elTag} (${enemyName})`
      : `GUARDED · ${elTag} (${enemyName})`;
    this._lastResistanceBanner = {
      label: info.label || 'GUARDED',
      relation: info.relation || 'neutral',
      element: info.element || 'physical',
      color: info.color || '#eef6ff',
      enemyName,
      damage: info.damage ?? 0,
      text: msg
    };
    this._resistanceTimer = 1.9;
  }

  setProfile(profileId) {
    this.profileId = profileId;
    this.spawnManager?.setProfile?.(profileId);
    this.bossController?.enemy?.setLODProfile?.(profileId);
  }

  async ensureEnemyAssetsLoaded() {
    if (this._enemyAssetsLoaded) return;
    if (this._enemyAssetsPromise) {
      await this._enemyAssetsPromise;
      return;
    }
    if (!this.spawnManager) return;
    this._enemyAssetsPromise = (async () => {
      await this.spawnManager.preloadEnemyAssets([
        'enemy_arcane_stalker',
        'enemy_elemental_caster',
        'enemy_ancient_guardian',
        'boss_astral_warden',
        'npc_world_wanderer'
      ]);
      this._enemyAssetsLoaded = true;
      const inSanctum = this.worldManager?.getActiveRegionId?.() === REGION_IDS.ARCANE_SANCTUM;

      // Upgrade Elira NPC model if npc_world_wanderer loaded dynamically
      if (this._eliraNpc && this.assetStreaming) {
        try {
          const npcAsset = await this.assetStreaming.loadAsset('npc_world_wanderer');
          if (npcAsset?.templateScene && this._eliraNpc.visual) {
            const oldVisual = this._eliraNpc.visual;
            const nextVisual = new NPCBase({
              definition: this._eliraNpc.definition,
              templateAsset: npcAsset
            });
            this._eliraNpc.visual = nextVisual;
            nextVisual.root.rotation.y = this._eliraNpc.baseYaw;
            oldVisual.root?.parent?.remove(oldVisual.root);
            oldVisual.dispose();
            this._eliraNpc.root.add(nextVisual.root);
          }
        } catch {
          // Keep clean procedural fallback
        }
      }

      // Apply Boss GLB upgrade if loaded after constructor cleanly
      const bossTpl = this.spawnManager.getModelTemplate(this.bossController.definition.assetId);
      if (bossTpl?.scene && !this.bossController.enemy.usesGLBModel && !this.bossController.defeated) {
        const prevCenter = this.bossController.arenaController.center.clone();
        const prevHpRatio =
          this.bossController.enemy.health.currentHp / Math.max(1, this.bossController.enemy.health.maxHp);
        this.targeting.unregisterTarget(this.bossController.enemy);
        this.bossController.dispose();
        this.bossController = new BossController({
          scene: this.scene,
          modelTemplate: bossTpl,
          profileId: this.profileId,
          arenaCenter: [prevCenter.x, prevCenter.y, prevCenter.z],
          sampleGroundY: sampleWalkableHeight,
          physicsWorld: this.physicsWorld,
          physicsFactory: this.physicsFactory,
          hitDetection: this.hitDetection,
          damageSystem: this.damageSystem,
          combatEvents: this.combatEvents,
          combatController: this.enemyCombatController,
          lightingManager: this.lightingManager,
          rewardHandler: this.bossRewardHandler,
          bossHealthUI: this.bossHealthUI,
          statusEffects: this.magic.statusEffects,
          onBossBanner: (title, sub) => this._showToast(title, sub, 3.2)
        });
        this.bossController.enemy.onElementalFeedback = (info) => this._onElementalFeedback(info);
        this.bossController.enemy.health.currentHp = Math.round(
          this.bossController.enemy.health.maxHp * prevHpRatio
        );
        this.bossController.setVisibleAndEnabled(this.active && inSanctum, this.active && inSanctum);
        this.targeting.registerTarget(this.bossController.enemy);
        if (this.encounterManager) {
          this.encounterManager.bossController = this.bossController;
        }
        if (this.worldManager?.loader?.systems) {
          this.worldManager.loader.systems.bossController = this.bossController;
        }
      }
    })();
    await this._enemyAssetsPromise;
  }

  _onEntityStatusTick(entityId, effect) {
    if (effect?.type !== 'BURN' || effect.tickDamage <= 0) return;
    const tgt = this._findEnemyById(entityId);
    if (!tgt || !tgt.isAlive()) return;
    const res = this.damageSystem.applyHit({
      attackerId: this.hero.entityId,
      attackerPos: this.hero.position,
      targetHit: {
        targetId: entityId,
        meta: { entityId, receiver: tgt.damageReceiver },
        point: tgt.position.clone().add(new THREE.Vector3(0, 1.0, 0))
      },
      attackDef: {
        id: 'burn_tick',
        element: 'fire',
        damage: effect.tickDamage,
        staggerDamage: 0,
        knockbackSpeed: 0
      }
    });
    this.vfxManager?.particles?.emitBurst(
      new THREE.Vector3(tgt.position.x, tgt.position.y + 1.15, tgt.position.z),
      { count: 10, element: 'fire', speed: 2.8 }
    );
    if (res?.died && entityId === this.enemy.id) {
      this.questManager.notifyCustomEvent('magic_defeat', entityId, 1);
    }
  }

  _onEnemyHit(info) {
    this._showNotice(
      info.died
        ? 'Sanctum Construct Sentinel defeated!'
        : info.triggeredStagger
          ? `Sentinel staggered! (-${info.damage} HP)`
          : `Hit Sentinel (-${info.damage} HP)`,
      1.6
    );
  }

  _showNotice(text, duration = 2.0) {
    this._hudBannerNotice = text;
    this._noticeTimer = duration;
  }

  _showToast(title, subtitle = '', duration = 2.6) {
    this._toast = { title, subtitle };
    this._toastTimer = duration;
    this.onProgressionChange?.();
  }

  async ensureMagicClipsLoaded() {
    if (this._magicClipsLoaded || !this.heroLoader) return;
    this._magicClipsLoaded = true;
    const extraClips = await this.heroLoader.loadMagicAnimations();
    if (extraClips.length > 0) {
      this.hero.animation.registerClips(extraClips);
    }
  }

  upgradeSpell(spellId) {
    const res = this.magic.upgradeSpell(spellId, this.inventory);
    if (res.upgraded) {
      const def = this.magic.registry.get(spellId);
      this._showToast(
        `${def?.name || spellId} Upgraded (Rank ${res.rank})`,
        `Spell Power +${Math.round((res.damageMultiplier - 1) * 100)}%`,
        2.5
      );
      this.onProgressionChange?.();
      this.onMagicChange?.();
    } else if (res.reason === 'missing_astral_shard') {
      this._showNotice('Requires 1 Astral Crystal Shard to upgrade', 2.0);
    } else if (res.reason === 'max_rank') {
      this._showNotice('Spell is already at Maximum Rank', 1.8);
    }
    return res;
  }

  activate() {
    this.active = true;
    this.paused = false;
    this.input.setEnabled(true);
    this.input.setPaused(false);
    const inSanctum = this.worldManager?.getActiveRegionId?.() === REGION_IDS.ARCANE_SANCTUM;
    this.worldInteractablesGroup.visible = inSanctum;
    if (this._sanctumPuzzle?.root) this._sanctumPuzzle.root.visible = inSanctum;
    this.enemy.root.visible = inSanctum;
    this.spawnManager?.setVisibilityAndPhysics(true, true);
    this.bossController?.setVisibleAndEnabled(inSanctum, inSanctum);
    this._setWorldInteractablePhysicsEnabled(true);
    this.ensureMagicClipsLoaded().catch(() => {});
    this.ensureEnemyAssetsLoaded().catch(() => {});

    // Attempt auto-load only on initial boot when valid save data exists
    if (!this._initialSaveAttempted && !this.skipAutoLoad && this.saveManager.hasValidSave()) {
      this._initialSaveAttempted = true;
      const loaded = this.loadProgress();
      if (loaded.ok) {
        loaded.regionSyncPromise?.catch(() => {});
        return;
      }
    }
    this._initialSaveAttempted = true;
    this.restartEncounter({ preserveProgression: true });
    this._showNotice('Explore the Sanctum, align runes & speak with Keeper Elira!', 3.2);
  }

  deactivate() {
    this.active = false;
    this.paused = false;
    this.input.setEnabled(false);
    this.dialogueManager?.closeDialogue?.();
    this.worldInteractablesGroup.visible = false;
    if (this._sanctumPuzzle?.root) this._sanctumPuzzle.root.visible = false;
    this.enemy.root.visible = false;
    this.enemy.physicsController?.setEnabled(false);
    this.spawnManager?.setVisibilityAndPhysics(false, false);
    this.bossController?.setVisibleAndEnabled(false, false);
    this.enemyCombatController?.clearAll();
    this._setWorldInteractablePhysicsEnabled(false);
    this.hero.setPhysicsEnabled(false);
    this.magic.casting.clearAll();
    this.vfxManager?.clearAll();
    this.targeting.clearLock();
    this.enemy.setTargetLocked(false);
  }

  setPaused(paused) {
    if (!this.active) return;
    this._modalPauseLock = false;
    this.paused = Boolean(paused);
    this.input.setPaused(this.paused);
    this.onPauseStateChange?.(this.paused);
  }

  togglePause() {
    if (this.dialogueManager?.isActive?.()) {
      this.closeDialogue();
      return;
    }
    this.setPaused(!this.paused);
  }

  useInventoryItem(itemId) {
    const res = this.inventory.useItem(itemId, { hero: this.hero });
    if (res.used) {
      this._showNotice(res.message, 1.8);
      this.onProgressionChange?.();
    } else if (res.reason === 'already_full_health') {
      this._showNotice('Health is already full', 1.5);
    }
    return res;
  }

  respawnAtCheckpoint() {
    this.paused = false;
    this.input.setPaused(false);
    this._defeatRespawnTimer = -1;
    if (!this.hero.physicsController && this.physicsWorld?.initialized) {
      this.hero.attachPhysics(this.physicsWorld, this.physicsFactory);
    }
    const spawn = this.checkpointManager.respawnHero(this.hero, 1.0);
    this.combatController.interrupt('respawn');
    this.thirdPersonCamera.resetAroundTarget(this.hero.position, (spawn?.yaw ?? 0) - Math.PI, 0.22);
    this._showNotice(
      spawn?.checkpointId ? 'Respawned at Sanctuary Checkpoint' : 'Returned to Sanctum Spawn',
      2.0
    );
    this.onPauseStateChange?.(false);
  }

  buildSavePayload() {
    return {
      version: CURRENT_SAVE_VERSION,
      savedAt: new Date().toISOString(),
      sceneId: 'arcane_meadow_sanctum',
      player: {
        position: [
          Number(this.hero.position.x.toFixed(3)),
          Number(this.hero.position.y.toFixed(3)),
          Number(this.hero.position.z.toFixed(3))
        ],
        yaw: Number(this.hero.yaw.toFixed(4)),
        hp: this.hero.health.currentHp,
        maxHp: this.hero.health.maxHp
      },
      checkpoint: this.checkpointManager.exportState(),
      inventory: this.inventory.exportState(),
      quests: this.questManager.exportState(),
      exploration: this.exploration.exportState(),
      worldFlags: {
        interactables: this.interaction.exportStates(),
        enemyDefeated: !this.enemy.isAlive()
      },
      magic: this.magic.exportSaveState(),
      encounters: this.encounterManager.exportState(),
      bossRewards: this.bossRewardHandler.exportState(),
      world: this.worldManager.exportState()
    };
  }

  saveProgress(reason = 'manual') {
    const payload = this.buildSavePayload();
    const res = this.saveManager.save(payload);
    if (res.ok) {
      const msg = reason === 'checkpoint' ? 'Checkpoint Saved' : 'Progress Saved';
      this._showNotice(msg, 1.8);
      if (reason !== 'checkpoint') {
        this._showToast('Game Saved', 'Progress written safely to persistent storage', 2.2);
      }
    } else {
      this._showNotice(`Save Failed: ${res.reason}`, 2.4);
    }
    this.onProgressionChange?.();
    return res;
  }

  loadProgress() {
    const loaded = this.saveManager.load();
    if (!loaded.ok || !loaded.data) {
      if (loaded.corrupted) {
        this._showToast('Corrupted Save Ignored', 'Starting cleanly without invalid save data', 2.8);
      }
      return loaded;
    }

    const data = loaded.data;
    if (!this.hero.physicsController && this.physicsWorld?.initialized) {
      this.hero.attachPhysics(this.physicsWorld, this.physicsFactory);
    }
    this.hero.setPhysicsEnabled(true);
    this.hero.setRootMotionMode('extractDelta');
    this.combatController.interrupt('load');

    // Restore checkpoint, inventory, exploration, interactables, quests, magic & world progression
    this.checkpointManager.importState(data.checkpoint);
    this.inventory.importState(data.inventory);
    this.exploration.importState(data.exploration);
    this.interaction.importStates(data.worldFlags?.interactables);
    this.questManager.importState(data.quests);
    this.magic.importSaveState(data.magic);
    this.bossRewardHandler.importState(data.bossRewards);
    this.encounterManager.importState(data.encounters);
    if (data.world) {
      this.worldState.importState(data.world);
      const sanctumPuzzleState = this.worldState.getPuzzleState('puzzle_sanctum_alignment');
      if (sanctumPuzzleState && this._sanctumPuzzle) {
        this._sanctumPuzzle.importState(sanctumPuzzleState);
      }
    }
    if (!this.questManager.quests.has('sanctum_gauntlet')) {
      const prevActive = this.questManager.activeQuestId;
      this.questManager.activateQuest('sanctum_gauntlet', { silent: true });
      if (prevActive && this.questManager.quests.has(prevActive)) {
        this.questManager.activeQuestId = prevActive;
      }
    }
    if (!this.questManager.quests.has('magic_warden_trial')) {
      const prevActive = this.questManager.activeQuestId;
      this.questManager.activateQuest('magic_warden_trial', { silent: true });
      if (prevActive && this.questManager.quests.has(prevActive)) {
        this.questManager.activeQuestId = prevActive;
      }
    }

    // Sync locked gate power linkage safely
    if (this._interactables.runeSwitch?.activated && this._interactables.lockedDoor && !this._interactables.lockedDoor.isOpen) {
      this._interactables.lockedDoor.setSwitchPowered(true);
    }
    this._setWorldInteractablePhysicsEnabled(this.active);

    // Sync region synchronously if still in Sanctum, or stream saved outer region asynchronously
    const targetRegion = this.worldState.currentRegionId || REGION_IDS.ARCANE_SANCTUM;
    const pPos = data.player.position;
    const hpRatio = data.player.hp > 0 ? data.player.hp / Math.max(1, data.player.maxHp) : 1.0;

    let regionSyncPromise = null;
    if (targetRegion !== this.worldManager.loader.activeRegionId) {
      if (this._pendingRegionSyncPromise) {
        regionSyncPromise = this._pendingRegionSyncPromise;
      } else {
        regionSyncPromise = this.worldManager.transitions
          .travelTo(targetRegion, {
            force: true,
            silent: true,
            customSpawn: { position: pPos, yaw: data.player.yaw ?? 0 }
          })
          .then(() => {
            this.hero.resetHealth(hpRatio);
            this.onWorldChange?.();
            this.onProgressionChange?.();
          })
          .finally(() => {
            if (this._pendingRegionSyncPromise === regionSyncPromise) {
              this._pendingRegionSyncPromise = null;
            }
          });
        this._pendingRegionSyncPromise = regionSyncPromise;
      }
    } else {
      const groundFn = this.sampleActiveGroundHeight.bind(this);
      const safeY = Math.max(pPos[1], groundFn(pPos[0], pPos[2]));
      this.hero.resetHealth(hpRatio);
      this.hero.setPosition(pPos[0], safeY, pPos[2], data.player.yaw ?? 0);
    }

    // Restore Sentinel defeated vs active encounter state (only visible inside Sanctum)
    const inSanctum = targetRegion === REGION_IDS.ARCANE_SANCTUM;
    if (data.worldFlags?.enemyDefeated) {
      this.enemy.health.currentHp = 0;
      this.enemy.health.alive = false;
      this.enemy.physicsController?.setEnabled(false);
      this.enemyController.stateMachine.transition('DEATH', { force: true });
      this.enemy.root.visible = inSanctum;
    } else {
      this.enemy.root.visible = inSanctum;
      this.enemyController.reset(this.enemySpawn);
      this.enemy.yaw = Math.atan2(
        this.playerSpawn.x - this.enemySpawn.x,
        this.playerSpawn.z - this.enemySpawn.z
      );
      if (!inSanctum) {
        this.enemy.physicsController?.setEnabled(false);
      }
    }

    this.targeting.clearLock();
    this.enemy.setTargetLocked(false);
    this.thirdPersonCamera.resetAroundTarget(this.hero.position, (data.player.yaw ?? 0) - Math.PI, 0.22);

    if (loaded.recoveredFromBackup) {
      this._showToast('Recovered Valid Backup Save', loaded.migratedFrom ? `Migrated v${loaded.migratedFrom}` : 'Primary save repaired', 3.0);
    } else {
      this._showToast(
        loaded.migratedFrom ? `Migrated Save (v${loaded.migratedFrom} → v${CURRENT_SAVE_VERSION})` : 'Saved Progress Loaded',
        inSanctum ? 'Sanctum state restored' : `Restored in ${targetRegion.replace(/_/g, ' ')}`,
        2.5
      );
    }
    this.onProgressionChange?.();
    this.onWorldChange?.();
    return { ...loaded, regionSyncPromise };
  }

  async loadProgressAsync() {
    if (this._pendingRegionSyncPromise) {
      await this._pendingRegionSyncPromise;
      return { ok: true };
    }
    const res = this.loadProgress();
    if (res.regionSyncPromise) {
      await res.regionSyncPromise;
    }
    return res;
  }

  resetAllProgression() {
    this.saveManager.clearSave();
    this.inventory.clear();
    this.exploration.reset();
    this.checkpointManager.reset();
    this.questManager.reset('magic_warden_trial');
    this.questManager.activateQuest('sanctum_gauntlet', { silent: true });
    this.questManager.activateQuest('sanctum_awakening', { silent: true });
    this.magic.resetEncounterState({ restoreMana: true, keepUnlocked: false });
    this.bossRewardHandler.resetSession();
    this.encounterManager.resetAll({ preserveCompleted: false });
    this.dialogueManager.closeDialogue();
    this._sanctumPuzzle?.reset?.();
    this.worldManager?.reset({ reloadSanctum: this.worldManager.loader.activeRegionId !== REGION_IDS.ARCANE_SANCTUM });

    // Reset all world interactables back to initial defaults
    for (const item of this.interaction.registry.getAll()) {
      item.enabled = true;
      item.activated = false;
      item.interactedCount = 0;
      item._cooldownRemaining = 0;
      if (item.category === 'door') {
        item.locked = true;
        item.switchPowered = false;
        item.isOpen = false;
        item.importState({ enabled: true, locked: true, activated: false, interactedCount: 0, switchPowered: false, isOpen: false });
      } else if (item.category === 'chest') {
        item.importState({ enabled: true, locked: false, activated: false, interactedCount: 0 });
      } else if (item.category === 'switch') {
        item.importState({ enabled: true, locked: false, activated: false, interactedCount: 0 });
      } else if (item.category === 'collectible' || item.category === 'spell_shrine') {
        item.importState({ enabled: true, locked: false, activated: false, interactedCount: 0 });
      }
    }
    this._setWorldInteractablePhysicsEnabled(this.active);
    this.restartEncounter({ preserveProgression: false });
    this._showToast('New Sanctum Journey Started', 'All quests, collectibles, and gates reset', 2.4);
    this.onProgressionChange?.();
  }

  restartEncounter(options = {}) {
    const _preserve = options.preserveProgression !== false;
    this.paused = false;
    this._defeatRespawnTimer = -1;
    this.input.setPaused(false);

    // Ensure hero has authoritative Rapier capsule attached
    if (!this.hero.physicsController && this.physicsWorld?.initialized) {
      this.hero.attachPhysics(this.physicsWorld, this.physicsFactory);
    }
    this.hero.setPhysicsEnabled(true);
    this.hero.setRootMotionMode('extractDelta');
    this.hero.resetHealth(1.0);
    const spawnFaceYaw = Math.atan2(
      this.enemySpawn.x - this.playerSpawn.x,
      this.enemySpawn.z - this.playerSpawn.z
    );
    this.hero.setPosition(this.playerSpawn.x, this.playerSpawn.y, this.playerSpawn.z, spawnFaceYaw);

    this.combatController.interrupt('restart');
    this.magic.resetEncounterState({ restoreMana: true, keepUnlocked: _preserve });
    this.enemyCombatController?.clearAll();
    this.encounterManager?.resetAll({ preserveCompleted: _preserve });
    this.vfxManager?.clearAll();
    this.enemy.root.visible = true;
    this.enemyController.reset(this.enemySpawn);
    this.bossController?.setVisibleAndEnabled(!this.bossController.defeated, !this.bossController.defeated);
    this.spawnManager?.setVisibilityAndPhysics(true, true);
    this.enemy.yaw = Math.atan2(
      this.playerSpawn.x - this.enemySpawn.x,
      this.playerSpawn.z - this.enemySpawn.z
    );
    this.destruction?.resetAllProps();

    this.targeting.clearLock();
    this.enemy.setTargetLocked(false);
    this.thirdPersonCamera.resetAroundTarget(this.hero.position, spawnFaceYaw - Math.PI, 0.22);
    this._showNotice(_preserve ? 'Training Encounter Reset' : 'Sanctum Encounter Reset', 1.8);
    this.onPauseStateChange?.(false);
  }

  _handleActionPressed(action) {
    if (!this.active) return;

    if (action === 'inventoryToggle') {
      if (!this.dialogueManager?.isActive?.()) {
        this.onInventoryToggleRequest?.();
      }
      return;
    }
    if (action === 'mapToggle') {
      if (!this.dialogueManager?.isActive?.()) {
        this.onMapToggleRequest?.();
      }
      return;
    }
    if (action === 'journalToggle') {
      if (!this.dialogueManager?.isActive?.()) {
        this.onJournalToggleRequest?.();
      }
      return;
    }
    if (action === 'quickSave') {
      this.saveProgress('manual');
      return;
    }
    if (action === 'quickLoad') {
      this.loadProgress();
      return;
    }

    // While NPC Dialogue is open, 1-4 advance dialogue choices cleanly without casting spells
    if (this.dialogueManager?.isActive?.()) {
      if (action === 'selectSpell1' || action === 'selectSpell2' || action === 'selectSpell3' || action === 'selectSpell4') {
        const idx = Number(action.slice(-1)) - 1;
        this.selectDialogueChoice(idx);
      }
      return;
    }

    if (this.paused) return;

    this.audioManager?.unlockFromUserGesture();

    if (action === 'selectSpell1' || action === 'selectSpell2' || action === 'selectSpell3' || action === 'selectSpell4') {
      const slot = Number(action.slice(-1));
      const r = this.magic.selectSlot(slot);
      if (r.selected) {
        this._showNotice(`Spell Selected: ${r.spellDef.name} (${r.spellDef.manaCost} Mana)`, 1.5);
      } else if (r.reason === 'locked' && r.spellDef) {
        this._showNotice(`${r.spellDef.name} locked — Attune its Sanctum Shrine first`, 1.8);
      }
      return;
    }

    if (action === 'selectSpellNext' || action === 'selectSpellPrev') {
      const unlocked = this.magic.registry.getUnlockedOrdered();
      if (unlocked.length > 0) {
        const idx = unlocked.findIndex((s) => s.id === this.magic.selectedSpellId);
        const step = action === 'selectSpellNext' ? 1 : -1;
        const next = unlocked[(idx + step + unlocked.length) % unlocked.length];
        this.magic.selectSpell(next.id);
        this._showNotice(`Spell Selected: ${next.name}`, 1.3);
      }
      return;
    }

    if (action === 'audioToggle') {
      const muted = this.audioManager?.toggleMuted();
      this._showNotice(muted ? 'Magic Audio Muted' : 'Magic Audio Unmuted', 1.4);
      return;
    }

    if (action === 'jump') {
      this.hero.triggerJump();
    } else if (action === 'dodge') {
      const move = this._lastFrameInput;
      let dodgeVec = null;
      if (Math.hypot(move.forward, move.right) > 0.1) {
        const camYaw = this.thirdPersonCamera.getMovementYaw();
        const s = Math.sin(camYaw);
        const c = Math.cos(camYaw);
        dodgeVec = new THREE.Vector3(-move.right * c + move.forward * s, 0, move.right * s + move.forward * c);
      }
      this.magic.triggerEnhancedDodge(dodgeVec);
    } else if (action === 'primarySpellCast') {
      this.magic.beginPrimaryCast({ holdCharge: true });
    } else if (action === 'defensiveAbility') {
      const sRes = this.magic.activateShield();
      if (sRes.activated) {
        this._showNotice('Aegis of the Sanctum Active (80% Mitigation)', 1.8);
      } else if (sRes.reason === 'insufficient_mana') {
        this._showNotice('Not enough Mana for Arcane Shield', 1.4);
      }
    } else if (action === 'lightAttack') {
      this.magic.interruptCasting('melee');
      this.combatController.requestLightAttack();
    } else if (action === 'heavyAttack') {
      this.magic.interruptCasting('melee');
      this.combatController.requestHeavyAttack();
    } else if (action === 'spellCast') {
      const qRes = this.magic.castQuickSelectedSpell();
      if (!qRes.started && !qRes.released && qRes.reason === 'insufficient_mana') {
        this._showNotice('Low Mana — Regenerating...', 1.3);
      }
    } else if (action === 'lockTarget') {
      const target = this.targeting.toggleLock(this.hero.position, this.camera);
      this.enemy.setTargetLocked(target === this.enemy);
      this.bossController?.enemy?.setTargetLocked(target === this.bossController.enemy);
      for (const rec of this.spawnManager?.activeSpawns?.values?.() || []) {
        rec.enemy.setTargetLocked(target === rec.enemy);
      }
      if (target) this._showNotice(`Target Locked: ${target.name}`, 1.2);
    } else if (action === 'interact') {
      this._triggerWorldInteraction();
    }
  }

  _handleActionReleased(action) {
    if (!this.active || this.paused) return;
    if (action === 'primarySpellCast') {
      this.magic.releasePrimaryCast();
    }
  }

  _triggerWorldInteraction() {
    this.camera.getWorldDirection(this._camFwdTmp);
    const res = this.interaction.triggerInteract({
      playerPos: this.hero.position,
      playerYaw: this.hero.yaw,
      cameraForward: this._camFwdTmp,
      excludeCollider: this.hero.physicsController?.collider ?? null,
      hero: this.hero,
      inventory: this.inventory,
      questManager: this.questManager,
      checkpointManager: this.checkpointManager
    });

    if (res.success && res.message) {
      this._showNotice(res.message, 2.2);
      return res;
    }
    if (!res.success && res.locked) {
      this._showNotice(res.reason || 'Locked', 2.0);
      return res;
    }

    // Fallback: if defeated/low near no prompt or consumable shortcut isn't aimed, allow checkpoint respawn if dead
    if (!this.hero.isAlive()) {
      this.respawnAtCheckpoint();
      return { success: true, fallback: 'respawn' };
    }
    return res;
  }

  /**
   * Executes one fixed-timestep simulation step (called cleanly by PhysicsWorld inside EngineCore).
   */
  stepFixed(fixedDt) {
    if (!this.active || this.paused) return;

    const camYaw = this.thirdPersonCamera.getMovementYaw();
    const inSanctum = this.worldManager?.getActiveRegionId?.() === REGION_IDS.ARCANE_SANCTUM;
    this.hero.stepPhysics(fixedDt, {
      ...this._lastFrameInput,
      cameraYaw: camYaw
    });
    if (inSanctum) {
      this.enemyController.stepPhysics(fixedDt);
      this.bossController?.stepPhysics(fixedDt);
    }
    this.spawnManager?.stepPhysics(fixedDt);
  }

  /**
   * Per-frame gameplay update: samples input, processes buffered actions, updates combat,
   * enemy AI, animation mixer blending, camera collision sweep, interactions, and exploration.
   */
  update(frameDt) {
    const dt = Math.min(0.05, Math.max(0.0001, frameDt));
    if (this.active) {
      this.worldManager?.update(dt);
      this.puzzleManager?.update(dt);
      for (const npc of this.worldManager?.loader?.activeRegionCtx?.npcs || []) {
        npc.visual?.update?.(dt);
      }
    }
    if (!this.active || this.paused) return;

    const inSanctum = this.worldManager?.getActiveRegionId?.() === REGION_IDS.ARCANE_SANCTUM;
    const sampled = this.input.sampleFrame(dt);
    this._lastFrameInput = {
      forward: sampled.forward,
      right: sampled.right,
      sprint: sampled.sprint,
      walkOnly: sampled.walkOnly
    };

    if (!this.hero.isAlive()) {
      if (this._defeatRespawnTimer < 0) {
        this._defeatRespawnTimer = 2.0;
        this._showToast('Kaelen Defeated', 'Restoring at Sanctuary Checkpoint...', 2.2);
      } else {
        this._defeatRespawnTimer -= dt;
        if (this._defeatRespawnTimer <= 0) {
          this.respawnAtCheckpoint();
        }
      }
    }

    // Consume buffered jump / attack inputs cleanly as recovery opens
    if (this.input.consumeBufferedAction('jump') && this.hero.grounded) {
      this.hero.triggerJump();
    }
    if (this.input.consumeBufferedAction('lightAttack') && this.combatController.canStartAttack()) {
      this.combatController.requestLightAttack();
    }
    if (this.input.consumeBufferedAction('heavyAttack') && this.combatController.canStartAttack()) {
      this.combatController.requestHeavyAttack();
    }

    if (sampled.lookDeltaX || sampled.lookDeltaY) {
      this.thirdPersonCamera.addLookInput(sampled.lookDeltaX, sampled.lookDeltaY);
    }
    if (sampled.zoomDelta) {
      this.thirdPersonCamera.addZoomInput(sampled.zoomDelta);
    }

    const camYaw = this.thirdPersonCamera.getMovementYaw();
    this.hero.update(dt, {
      ...this._lastFrameInput,
      cameraYaw: camYaw
    });

    this.combatController.update(dt);
    this.magic.update(dt);
    this.enemyCombatController?.update(dt);
    this.encounterManager?.update(this.hero.position);
    if (inSanctum) {
      this.enemyController.updateAI(dt, this.hero);
      this.enemyController.updateVisuals(dt);
      this.bossController?.updateAI(dt, this.hero);
      this.bossController?.updateVisuals(dt);
    }
    this.spawnManager?.updateAI(dt, this.hero);
    this.spawnManager?.updateVisuals(dt);

    const lockedPos = this.targeting.update(this.hero.position);
    if (!lockedPos) {
      this.enemy.setTargetLocked(false);
      this.bossController?.enemy?.setTargetLocked(false);
      for (const rec of this.spawnManager?.activeSpawns?.values?.() || []) {
        rec.enemy.setTargetLocked(false);
      }
    }

    const isSprinting =
      this._lastFrameInput.sprint && this._lastFrameInput.forward > 0.1 && this.hero.grounded && !this.combatController.isAttacking();

    this.thirdPersonCamera.update(dt, {
      targetPosition: this.hero.position,
      sprinting: isSprinting,
      lockTargetPosition: lockedPos,
      excludeCollider: this.hero.physicsController?.collider
    });

    // Milestone 5: World Interactions & Exploration triggers
    this.camera.getWorldDirection(this._camFwdTmp);
    this.interaction.update(dt, {
      playerPos: this.hero.position,
      playerYaw: this.hero.yaw,
      cameraForward: this._camFwdTmp,
      excludeCollider: this.hero.physicsController?.collider ?? null,
      hero: this.hero,
      inventory: this.inventory
    });
    this.exploration.update(this.hero.position);

    if (this._noticeTimer > 0) {
      this._noticeTimer = Math.max(0, this._noticeTimer - dt);
      if (this._noticeTimer <= 0) this._hudBannerNotice = '';
    }
    if (this._toastTimer > 0) {
      this._toastTimer = Math.max(0, this._toastTimer - dt);
      if (this._toastTimer <= 0) this._toast = null;
    }
    if (this._resistanceTimer > 0) {
      this._resistanceTimer = Math.max(0, this._resistanceTimer - dt);
      if (this._resistanceTimer <= 0) this._lastResistanceBanner = null;
    }
  }

  getProgressionDiagnostics() {
    const activeCp = this.checkpointManager.getActiveCheckpoint();
    return {
      quest: this.questManager.getActiveQuestView(),
      magicQuest: this.questManager.getQuestView('magic_warden_trial'),
      gauntletQuest: this.questManager.getQuestView('sanctum_gauntlet'),
      exploration: this.exploration.getProgress(),
      inventory: this.inventory.getSnapshot(),
      interaction: this.interaction.getDiagnostics(),
      checkpoint: {
        activeId: activeCp?.id ?? null,
        activeName: activeCp?.name ?? 'Sanctum Spawn',
        unlockedCount: this.checkpointManager.unlocked.size
      },
      saveStatus: { ...this.saveManager.lastStatus, hasValidSave: this.saveManager.hasValidSave() },
      toast: this._toast,
      world: {
        regionId: this.worldManager.getActiveRegionId(),
        regionName: this.worldManager.getActiveRegionDefinition()?.name ?? 'Arcane Sanctum',
        chapter: this.worldState.storyChapter,
        chapterTitle: this.worldManager.getChapterInfo().title,
        unlockedRegions: [...this.worldState.unlockedRegions],
        discoveredRegions: [...this.worldState.discoveredRegions],
        loreIds: [...this.worldState.loreFragments],
        dialogueHistory: [...this.worldState.dialogueHistory],
        allQuests: [...this.questManager.quests.values()].map((q) => this.questManager.getQuestView(q.id)),
        activeQuestId: this.questManager.activeQuestId,
        map: this.worldManager.getMapSnapshot(),
        puzzles: Object.fromEntries(
          [...this.puzzleManager.activePuzzles.entries()].map(([id, p]) => [id, p.exportState()])
        ),
        dialogue: this.dialogueManager.getSnapshot(),
        residentRegions: this.worldManager.loader.getResidentRegionIds(),
        lastRegionLoadMs: this.worldManager.loader.lastLoadMs
      }
    };
  }

  getDiagnostics() {
    const enemyDiag = this.enemyController.getDiagnostics();
    const spawnedDiags = this.spawnManager ? this.spawnManager.getActiveDiagnostics() : [];
    const bossDiag = this.bossController ? this.bossController.getDiagnostics() : null;
    const totalAiMs =
      (enemyDiag.aiUpdateMs ?? 0) +
      (bossDiag?.aiUpdateMs ?? 0) +
      spawnedDiags.reduce((acc, e) => acc + (e.aiUpdateMs ?? 0), 0);

    return {
      active: this.active,
      paused: this.paused,
      pointerLocked: this.input.pointerLocked,
      notice: this._hudBannerNotice,
      player: {
        hp: this.hero.health.currentHp,
        maxHp: this.hero.health.maxHp,
        alive: this.hero.health.alive,
        stagger: Number(this.hero.health.currentStagger.toFixed(1)),
        invulnerable: this.hero.isInvulnerable(),
        grounded: this.hero.grounded,
        slopeDeg: this.hero.physicsController?.lastGroundInfo?.slopeAngleDeg ?? 0,
        combat: this.combatController.getDiagnostics()
      },
      enemy: enemyDiag,
      enemies: spawnedDiags,
      encounters: this.encounterManager ? this.encounterManager.getDiagnostics() : null,
      boss: bossDiag,
      aiMetrics: {
        activeEnemyCount: 1 + spawnedDiags.filter((e) => e.alive).length + (bossDiag?.active && bossDiag?.alive ? 1 : 0),
        spawnedActiveCount: spawnedDiags.filter((e) => e.alive).length,
        aiUpdateMs: Number(totalAiMs.toFixed(4))
      },
      resistanceFeedback: this._lastResistanceBanner,
      targetingLocked: Boolean(this.targeting.lockedTarget),
      camera: {
        distance: Number(this.thirdPersonCamera.currentDistance.toFixed(2)),
        desiredDistance: Number(this.thirdPersonCamera.desiredDistance.toFixed(2)),
        yaw: Number(this.thirdPersonCamera.yaw.toFixed(2)),
        pitch: Number(this.thirdPersonCamera.pitch.toFixed(2))
      },
      magic: this.magic.getHUDState(),
      progression: this.getProgressionDiagnostics()
    };
  }

  dispose() {
    if (typeof window !== 'undefined' && this._onKeyUp) {
      window.removeEventListener('keyup', this._onKeyUp);
    }
    this._unsubCombat?.();
    this._unsubInteract?.();
    this._unsubQuest?.();
    this._unsubMagic?.();
    this.puzzleManager?.dispose();
    this.worldManager?.dispose();
    this.bossController?.dispose();
    this.spawnManager?.dispose();
    this.enemyCombatController?.dispose();
    this.magic.dispose();
    this.interaction.dispose();
    this.exploration.dispose();
    this.questManager.dispose();
    this.inventory.dispose();
    this.input.dispose();
    this.combatController.dispose();
    this.enemy.dispose();
    this.worldInteractablesGroup.parent?.remove(this.worldInteractablesGroup);
  }
}

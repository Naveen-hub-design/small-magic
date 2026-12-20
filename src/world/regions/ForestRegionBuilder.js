import * as THREE from 'three';
import { COLLISION_GROUPS } from '../../engine/physics/CollisionLayers.js';
import { CheckpointShrineInteractable } from '../../engine/interaction/Interactables.js';
import { ElementalConduitPuzzle } from '../../engine/puzzles/ElementalConduitPuzzle.js';
import { NPCController } from '../../engine/npc/NPCController.js';
import { NPCBase } from '../../engine/npc/NPCBase.js';
import { ENEMY_ARCHETYPE_IDS } from '../../engine/enemies/EnemyDefinition.js';
import { REGION_IDS } from '../../engine/world/RegionDefinition.js';
import {
  LoreTabletInteractable,
  RegionPortalInteractable,
  RelicCollectibleInteractable,
  attachInteractableCylinder,
  buildInstancedCylinders,
  buildRegionTerrainMesh
} from './RegionEnvironmentHelpers.js';

export function sampleForestHeight(x, z) {
  const r = Math.hypot(x, z);
  const clearingMask = Math.max(0, Math.min(1, (r - 12.0) / 16.0));
  const streamTrough = Math.exp(-Math.pow((x + 5.2 - Math.sin(z * 0.12) * 2.4) / 2.6, 2)) * -0.58;
  const canopyRidge =
    (Math.sin(x * 0.11) * Math.cos(z * 0.13) * 1.4 + Math.sin(x * 0.24 - z * 0.19) * 0.48) *
    clearingMask;
  const rim = Math.max(0, (r - 35) * 0.26);
  const cavernBasin =
    Math.hypot(x + 20.5, z + 6.5) < 7.5
      ? -Math.max(0, 1 - Math.hypot(x + 20.5, z + 6.5) / 7.5) * 0.45
      : 0;
  return 0.4 + canopyRidge + streamTrough + rim + cavernBasin;
}

export function sampleForestWalkableHeight(x, z) {
  // Clamp bridge/stone bank smoothly over stream bed
  return Math.max(0.18, sampleForestHeight(x, z));
}

export async function buildWhisperingForestRegion(systems) {
  const {
    scene,
    physicsWorld,
    physicsFactory,
    assetStreaming,
    interactionManager,
    explorationManager,
    questManager,
    inventoryManager,
    checkpointManager,
    worldState,
    puzzleManager,
    dialogueManager,
    npcRegistry,
    onPortalTravel,
    onNotify
  } = systems;

  const root = new THREE.Group();
  root.name = 'Region_WhisperingForest';
  scene.add(root);

  const ctx = {
    regionId: REGION_IDS.WHISPERING_FOREST,
    root,
    colliders: [],
    interactableIds: [],
    explorationLocationIds: [],
    npcs: [],
    customUpdaters: [],
    sampleGroundY: sampleForestWalkableHeight,
    encounterDefinitions: {
      enc_forest_stalkers: {
        id: 'enc_forest_stalkers',
        name: 'Root-Shadow Prowlers',
        kind: 'regular',
        center: [-14.0, 0, -4.0],
        triggerRadius: 6.2,
        spawns: [
          {
            id: 'forest_stalker_1',
            archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER,
            position: [-15.2, 0, -4.8],
            yaw: 0.4
          },
          {
            id: 'forest_stalker_2',
            archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER,
            position: [-12.2, 0, -2.6],
            yaw: -0.35
          }
        ]
      }
    }
  };

  // 1. Sculpted terrain + Rapier heightfield collider
  const terrain = buildRegionTerrainMesh({
    size: 112,
    segments: 76,
    sampleHeight: sampleForestHeight,
    colorFn: (x, y, z, out) => {
      const n = Math.sin(x * 0.25 + z * 0.17) * 0.5 + 0.5;
      const distPath = Math.min(Math.abs(x), Math.abs(z - 4.0));
      const pathW = Math.max(0, 1 - distPath / 3.4);
      out.setRGB(0.14 + n * 0.08, 0.31 + n * 0.12, 0.19 + n * 0.05);
      if (pathW > 0) out.lerp(new THREE.Color(0x56644a), pathW * 0.55);
      if (y < 0.02) out.lerp(new THREE.Color(0x28564e), 0.7);
    },
    name: 'ForestTerrainMesh'
  });
  root.add(terrain);

  if (physicsWorld?.initialized && physicsFactory) {
    ctx.colliders.push(
      physicsFactory.createHeightfieldCollider({
        sizeX: 112,
        sizeZ: 112,
        segmentsX: 76,
        segmentsZ: 76,
        sampleHeightFn: sampleForestHeight,
        collisionGroups: COLLISION_GROUPS.WORLD_GROUND,
        friction: 0.88,
        meta: { tag: 'terrain', surface: 'forest_moss' }
      })
    );
  }

  // 2. Bioluminescent forest stream ribbon (WebGPU-safe MeshStandardMaterial)
  const streamMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.0, 96, 12, 32),
    new THREE.MeshStandardMaterial({
      color: 0x3bd8c9,
      emissive: 0x168077,
      emissiveIntensity: 0.65,
      roughness: 0.16,
      metalness: 0.45,
      transparent: true,
      opacity: 0.82
    })
  );
  streamMesh.rotation.x = -Math.PI * 0.5;
  streamMesh.position.set(-5.2, 0.05, 0);
  root.add(streamMesh);

  // Small mossy stepping arch crossing the forest stream
  const archSpan = new THREE.Mesh(
    new THREE.BoxGeometry(7.2, 0.36, 3.2),
    new THREE.MeshStandardMaterial({ color: 0x5c695e, roughness: 0.88 })
  );
  archSpan.position.set(-5.2, 0.32, 4.0);
  archSpan.receiveShadow = true;
  root.add(archSpan);
  if (physicsFactory) {
    ctx.colliders.push(
      physicsFactory.createStaticBox({
        center: [-5.2, 0.32, 4.0],
        halfExtents: [3.6, 0.18, 1.6],
        collisionGroups: COLLISION_GROUPS.WORLD_GROUND,
        meta: { tag: 'forest_footbridge' }
      })
    );
  }

  // 3. Blender 5.3.1 asset: region_forest_shrine centerpiece at north-east terrace
  const shrinePos = [8.2, sampleForestWalkableHeight(8.2, -11.5), -11.5];
  let shrineLoaded = false;
  if (assetStreaming) {
    try {
      const asset = await assetStreaming.loadAsset('region_forest_shrine');
      if (asset?.templateScene) {
        const clone = asset.templateScene.clone(true);
        clone.position.set(shrinePos[0], shrinePos[1], shrinePos[2]);
        clone.scale.setScalar(1.35);
        root.add(clone);
        shrineLoaded = true;
      }
    } catch {
      shrineLoaded = false;
    }
  }
  if (!shrineLoaded) {
    const fallbackShrine = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.8, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b5946, roughness: 0.78 })
    );
    fallbackShrine.position.set(shrinePos[0], shrinePos[1] + 1.1, shrinePos[2]);
    root.add(fallbackShrine);
  }

  // 4. Instanced Forest Trunks, Lantern Canopy & Glowing Flora
  const treePositions = [];
  const crownPositions = [];
  const glowBloomPositions = [];
  for (let i = 0; i < 36; i += 1) {
    const ang = (i / 36) * Math.PI * 2 + (i % 3) * 0.12;
    const rad = 16.5 + (i % 5) * 4.6;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    if (Math.hypot(tx - 0, tz - 16.5) < 5.0 || Math.hypot(tx - 14.5, tz + 2.5) < 5.0) continue;
    if (Math.hypot(tx - 8.2, tz + 14.0) < 6.5) continue;
    const ty = sampleForestHeight(tx, tz);
    const scaleH = 0.85 + (i % 4) * 0.25;
    treePositions.push({ x: tx, y: ty + 2.1 * scaleH, z: tz, sx: 1, sy: scaleH, sz: 1 });
    crownPositions.push({ x: tx, y: ty + 4.4 * scaleH, z: tz, sx: 1.2, sy: scaleH * 1.15, sz: 1.2 });
    if (i % 2 === 0) {
      glowBloomPositions.push({ x: tx * 0.86, y: sampleForestHeight(tx * 0.86, tz * 0.86) + 0.35, z: tz * 0.86, sx: 1, sy: 1, sz: 1 });
    }
    if (physicsFactory && i < 16) {
      ctx.colliders.push(
        physicsFactory.createStaticCylinder({
          center: [tx, ty + 2.0, tz],
          halfHeight: 2.0,
          radius: 0.48,
          collisionGroups: COLLISION_GROUPS.WORLD_SOLID,
          meta: { tag: 'forest_tree' }
        })
      );
    }
  }
  root.add(
    buildInstancedCylinders({
      count: treePositions.length,
      positions: treePositions,
      geo: new THREE.CylinderGeometry(0.28, 0.48, 4.2, 7),
      mat: new THREE.MeshStandardMaterial({ color: 0x453528, roughness: 0.9 }),
      name: 'ForestElderTrunks'
    })
  );
  root.add(
    buildInstancedCylinders({
      count: crownPositions.length,
      positions: crownPositions,
      geo: new THREE.ConeGeometry(2.1, 3.8, 7),
      mat: new THREE.MeshStandardMaterial({ color: 0x246b4b, roughness: 0.82 }),
      name: 'ForestElderCanopy'
    })
  );
  root.add(
    buildInstancedCylinders({
      count: glowBloomPositions.length,
      positions: glowBloomPositions,
      geo: new THREE.OctahedronGeometry(0.32, 0),
      mat: new THREE.MeshStandardMaterial({
        color: 0x62ffcb,
        emissive: 0x35e8a4,
        emissiveIntensity: 1.35,
        roughness: 0.28
      }),
      name: 'ForestGlowFlora',
      castShadow: false
    })
  );

  // Secret Western Cavern Rock Arch & Glowing Cache landmark
  const cavernPos = [-20.5, sampleForestWalkableHeight(-20.5, -6.5), -6.5];
  const cavernRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.6, 0.65, 8, 14, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x3f4c45, roughness: 0.9 })
  );
  cavernRing.position.set(cavernPos[0], cavernPos[1] + 0.3, cavernPos[2]);
  root.add(cavernRing);

  // 5. Interactables: Checkpoint, Elemental Conduit Puzzle, Sylvan Amber Relic, Spore Cluster, Lore Tablet, Portals, NPC
  const registerItem = (item, radius = 0.58) => {
    root.add(item.root);
    interactionManager?.register(item);
    ctx.interactableIds.push(item.id);
    if (physicsFactory) {
      attachInteractableCylinder(item, physicsWorld, physicsFactory, ctx.colliders, radius);
    }
    return item;
  };

  const cpForest = new CheckpointShrineInteractable({
    id: 'cp_whispering_forest',
    label: 'Whispering Canopy Checkpoint',
    position: [0.2, sampleForestWalkableHeight(0.2, 11.5), 11.5],
    respawnOffset: [0, 0.15, 2.2],
    onActivate: (cp) => {
      checkpointManager?.activateCheckpoint(cp.id, cp.respawnPosition, 0);
      questManager?.notifyCustomEvent('interact', cp.id, 1);
      onNotify?.('Checkpoint attuned: Whispering Forest Canopy');
    }
  });
  registerItem(cpForest);

  const sylvanRelicUnlocked = Boolean(worldState?.getPuzzleState?.('puzzle_forest_conduits')?.solved);
  const sylvanRelic = new RelicCollectibleInteractable({
    id: 'item_sylvan_amber_relic',
    label: 'Sylvan Amber Relic',
    itemId: 'sylvan_amber_relic',
    quantity: 1,
    position: [11.0, sampleForestWalkableHeight(11.0, -14.5), -14.5],
    color: 0xffd166,
    locked: !sylvanRelicUnlocked,
    lockReason: 'Energize all 3 Sylvan Elemental Conduits (Fire, Ice, Lightning) nearby',
    onCollect: (itemId, qty, id) => {
      inventoryManager?.addItem(itemId, qty);
      explorationManager?.markCollectibleCollected(id, itemId);
      questManager?.notifyEvent({ type: 'collect', targetId: itemId, amount: qty });
      worldState?.setFlag('forest_conduits_solved', true);
      onNotify?.('Collected Sylvan Amber Relic!');
    }
  });
  if (worldState?.hasFlag?.('collected_sylvan_amber_relic')) {
    sylvanRelic.enabled = false;
  }
  registerItem(sylvanRelic, 0.5);

  const sporeRelic = new RelicCollectibleInteractable({
    id: 'item_forest_moonpetal_spore',
    label: 'Moonpetal Spore Cluster',
    itemId: 'sunpetal_potion',
    quantity: 2,
    position: [cavernPos[0], cavernPos[1], cavernPos[2] - 0.8],
    color: 0x62ffcb,
    onCollect: (itemId, qty, id) => {
      inventoryManager?.addItem(itemId, qty);
      explorationManager?.markCollectibleCollected(id, itemId);
      questManager?.notifyEvent({ type: 'collect', targetId: id, amount: qty });
      onNotify?.('Hidden Cavern Cache: +2 Sunpetal Draught');
    }
  });
  registerItem(sporeRelic, 0.5);

  const forestLore = new LoreTabletInteractable({
    id: 'lore_tablet_forest',
    label: 'Ancient Sylvan Stele',
    loreId: 'lore_sylvan_roots',
    position: [4.8, sampleForestWalkableHeight(4.8, -5.0), -5.0],
    color: 0x62ffcb,
    onRead: (loreId) => {
      worldState?.addLoreFragment(loreId);
      onNotify?.('Chronicle unlocked: Roots of the Whispering Canopy');
    }
  });
  registerItem(forestLore);

  const portalBackSanctum = new RegionPortalInteractable({
    id: 'portal_forest_to_sanctum',
    targetRegionId: REGION_IDS.ARCANE_SANCTUM,
    position: [0, sampleForestWalkableHeight(0, 21.0), 21.0],
    color: 0x56e8ff,
    worldState,
    onTravel: onPortalTravel
  });
  registerItem(portalBackSanctum, 1.1);

  const portalToEmberfall = new RegionPortalInteractable({
    id: 'portal_forest_to_emberfall',
    targetRegionId: REGION_IDS.EMBERFALL_HIGHLANDS,
    position: [18.5, sampleForestWalkableHeight(18.5, -2.5), -2.5],
    color: 0xff7d40,
    worldState,
    onTravel: onPortalTravel
  });
  registerItem(portalToEmberfall, 1.1);

  // 6. Elemental Conduit Puzzle (Fire, Ice, Lightning conduits)
  const conduitPuzzle = new ElementalConduitPuzzle({
    id: 'puzzle_forest_conduits',
    regionId: REGION_IDS.WHISPERING_FOREST,
    origin: [8.0, 0, -14.0],
    sampleHeight: sampleForestWalkableHeight,
    onSolved: () => {
      worldState?.setFlag('forest_conduits_solved', true);
      sylvanRelic.setUnlocked(true);
      onNotify?.('Sylvan Elemental Conduits Harmonized! Sylvan Amber Relic unsealed.');
    }
  });
  puzzleManager?.registerPuzzle(conduitPuzzle);

  // 7. NPC: Kaelith, Forest Wanderer
  const kaelithDef = npcRegistry?.get('npc_kaelith_wanderer');
  if (kaelithDef) {
    let npcTemplate = null;
    if (assetStreaming) {
      try {
        npcTemplate = await assetStreaming.loadAsset(kaelithDef.assetId);
      } catch {
        npcTemplate = null;
      }
    }
    const visual = new NPCBase({ definition: kaelithDef, templateAsset: npcTemplate });
    const npcCtrl = new NPCController({
      definition: kaelithDef,
      npcVisual: visual,
      dialogueManager,
      position: [
        kaelithDef.position[0],
        sampleForestWalkableHeight(kaelithDef.position[0], kaelithDef.position[2]),
        kaelithDef.position[2]
      ]
    });
    registerItem(npcCtrl, 0.5);
    ctx.npcs.push(npcCtrl);
  }

  // 8. Discovery Triggers
  const forestLocations = [
    {
      id: 'loc_forest_clearing',
      name: 'Whispering Elder Grove',
      description: 'An enchanted glade illuminated by bioluminescent roots.',
      center: [0, 0, 2],
      radius: 10.5,
      hidden: false,
      category: 'region'
    },
    {
      id: 'loc_forest_conduit_shrine',
      name: 'Sylvan Conduit Shrine',
      description: 'Elemental altars channeling Fire, Frost, and Storm mana.',
      center: [8, 0, -14],
      radius: 7.5,
      hidden: false,
      category: 'puzzle'
    },
    {
      id: 'loc_forest_cavern',
      name: 'Secret Whispering Cavern',
      description: 'A hidden moss-shrouded hollow concealing ancient elixirs.',
      center: [-20.5, 0, -6.5],
      radius: 6.5,
      hidden: true,
      category: 'secret'
    }
  ];
  for (const loc of forestLocations) {
    explorationManager?.registerLocation(loc);
    ctx.explorationLocationIds.push(loc.id);
  }

  return ctx;
}

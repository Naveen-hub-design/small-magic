import * as THREE from 'three';
import { COLLISION_GROUPS } from '../../engine/physics/CollisionLayers.js';
import { CheckpointShrineInteractable } from '../../engine/interaction/Interactables.js';
import { AstralMirrorPuzzle } from '../../engine/puzzles/AstralMirrorPuzzle.js';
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

export function sampleAstralHeight(x, z) {
  const r = Math.hypot(x, z);
  const terraced = r < 15.5 ? 0.55 : r < 27.0 ? 0.92 : 1.35;
  const ripple = Math.sin(x * 0.14) * Math.cos(z * 0.14) * 0.16;
  const rim = Math.max(0, (r - 36) * 0.28);
  return terraced + ripple + rim;
}

export async function buildAstralRuinsRegion(systems) {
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
  root.name = 'Region_AstralRuins';
  scene.add(root);

  const ctx = {
    regionId: REGION_IDS.ASTRAL_RUINS,
    root,
    colliders: [],
    interactableIds: [],
    explorationLocationIds: [],
    npcs: [],
    customUpdaters: [],
    sampleGroundY: sampleAstralHeight,
    encounterDefinitions: {
      enc_astral_observatory: {
        id: 'enc_astral_observatory',
        name: 'Celestial Observatory Sentinels',
        kind: 'mixed',
        center: [-11.5, 0, 2.0],
        triggerRadius: 6.5,
        spawns: [
          {
            id: 'astral_caster_1',
            archetypeId: ENEMY_ARCHETYPE_IDS.ELEMENTAL_CASTER,
            position: [-12.5, 0, 0.5],
            yaw: 0.45
          },
          {
            id: 'astral_stalker_1',
            archetypeId: ENEMY_ARCHETYPE_IDS.ARCANE_STALKER,
            position: [-10.0, 0, 3.6],
            yaw: 0.3
          }
        ]
      }
    }
  };

  // 1. Starlit limestone & obsidian temple courtyard terrain + collider
  const terrain = buildRegionTerrainMesh({
    size: 114,
    segments: 76,
    sampleHeight: sampleAstralHeight,
    colorFn: (x, y, z, out) => {
      const r = Math.hypot(x, z);
      const tile = (Math.floor(x * 0.5) + Math.floor(z * 0.5)) % 2 === 0 ? 0.04 : 0;
      if (r < 16) {
        out.setRGB(0.21 + tile, 0.23 + tile, 0.36 + tile);
      } else {
        out.setRGB(0.14 + tile, 0.15 + tile, 0.28 + tile);
      }
    },
    roughness: 0.65,
    metalness: 0.22,
    name: 'AstralRuinsTerrainMesh'
  });
  root.add(terrain);

  if (physicsWorld?.initialized && physicsFactory) {
    ctx.colliders.push(
      physicsFactory.createHeightfieldCollider({
        sizeX: 114,
        sizeZ: 114,
        segmentsX: 76,
        segmentsZ: 76,
        sampleHeightFn: sampleAstralHeight,
        collisionGroups: COLLISION_GROUPS.WORLD_GROUND,
        friction: 0.85,
        meta: { tag: 'terrain', surface: 'astral_marble' }
      })
    );
  }

  // 2. Central Convergence Dais & Floating Orbital Monoliths (`region_astral_monolith` Blender GLB)
  const dais = new THREE.Mesh(
    new THREE.CylinderGeometry(5.8, 6.6, 0.45, 16),
    new THREE.MeshStandardMaterial({ color: 0x3b4166, roughness: 0.45, metalness: 0.35 })
  );
  dais.position.set(0, sampleAstralHeight(0, 0) + 0.15, 0);
  dais.receiveShadow = true;
  root.add(dais);

  let monolithTpl = null;
  if (assetStreaming) {
    try {
      const asset = await assetStreaming.loadAsset('region_astral_monolith');
      monolithTpl = asset?.templateScene ?? null;
    } catch {
      monolithTpl = null;
    }
  }

  const floaters = [];
  for (let i = 0; i < 6; i += 1) {
    const ang = (i / 6) * Math.PI * 2;
    const fx = Math.cos(ang) * 20.5;
    const fz = Math.sin(ang) * 20.5;
    const baseY = sampleAstralHeight(fx, fz) + 2.8 + (i % 2) * 1.4;
    let obj;
    if (monolithTpl) {
      obj = monolithTpl.clone(true);
      obj.scale.setScalar(1.25);
    } else {
      obj = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.1, 0),
        new THREE.MeshStandardMaterial({ color: 0x62f2ff, emissive: 0x3478ff, emissiveIntensity: 0.85 })
      );
    }
    obj.position.set(fx, baseY, fz);
    root.add(obj);
    floaters.push({ obj, baseY, phase: i * 1.1 });
  }
  ctx.customUpdaters.push((dt, elapsed) => {
    for (const f of floaters) {
      f.obj.position.y = f.baseY + Math.sin(elapsed * 1.3 + f.phase) * 0.48;
      f.obj.rotation.y += dt * 0.25;
    }
  });

  // Ruined temple colonnade pillars
  const pillarPos = [];
  for (let i = 0; i < 12; i += 1) {
    const ang = (i / 12) * Math.PI * 2 + 0.15;
    const rad = 14.5;
    const px = Math.cos(ang) * rad;
    const pz = Math.sin(ang) * rad;
    if (Math.hypot(px, pz - 17.5) < 4.5 || Math.hypot(px, pz + 16.5) < 5.5) continue;
    pillarPos.push({ x: px, y: sampleAstralHeight(px, pz) + 2.1, z: pz, sx: 1, sy: 1 + (i % 2) * 0.2, sz: 1 });
  }
  root.add(
    buildInstancedCylinders({
      count: pillarPos.length,
      positions: pillarPos,
      geo: new THREE.CylinderGeometry(0.42, 0.56, 4.2, 8),
      mat: new THREE.MeshStandardMaterial({ color: 0x454e78, roughness: 0.6, metalness: 0.25 }),
      name: 'AstralTempleColumns'
    })
  );

  // 3. Interactables: Checkpoint, Mirror Puzzle, Convergence Codex (Forgotten Chamber), Lore Tablet, Portals, Seraphina
  const registerItem = (item, radius = 0.58) => {
    root.add(item.root);
    interactionManager?.register(item);
    ctx.interactableIds.push(item.id);
    if (physicsFactory) {
      attachInteractableCylinder(item, physicsWorld, physicsFactory, ctx.colliders, radius);
    }
    return item;
  };

  registerItem(
    new CheckpointShrineInteractable({
      id: 'cp_astral_ruins',
      label: 'Astral Courtyard Checkpoint',
      position: [0.4, sampleAstralHeight(0.4, 11.8), 11.8],
      respawnOffset: [0, 0.15, 2.2],
      onActivate: (cp) => {
        checkpointManager?.activateCheckpoint(cp.id, cp.respawnPosition, 0);
        questManager?.notifyCustomEvent('interact', cp.id, 1);
        onNotify?.('Checkpoint attuned: Astral Observatory');
      }
    })
  );

  const mirrorsSolved = Boolean(worldState?.getPuzzleState?.('puzzle_astral_mirrors')?.solved);
  const codexRelic = new RelicCollectibleInteractable({
    id: 'item_convergence_codex',
    label: 'Convergence Codex',
    itemId: 'convergence_codex',
    quantity: 1,
    position: [13.5, sampleAstralHeight(13.5, -13.5), -13.5],
    color: 0x9cf0ff,
    locked: !mirrorsSolved,
    lockReason: 'Align the 3 Astral Light Reflection Mirrors in the northern sanctuary',
    onCollect: (itemId, qty, id) => {
      inventoryManager?.addItem(itemId, qty);
      explorationManager?.markCollectibleCollected(id, itemId);
      questManager?.notifyEvent({ type: 'collect', targetId: itemId, amount: qty });
      onNotify?.('Retrieved the Convergence Codex in the Forgotten Chamber!');
    }
  });
  registerItem(codexRelic, 0.52);

  registerItem(
    new RelicCollectibleInteractable({
      id: 'item_astral_shard_vault',
      label: 'Celestial Resonance Shard',
      itemId: 'astral_shard',
      quantity: 2,
      position: [-14.0, sampleAstralHeight(-14.0, -10.0), -10.0],
      color: 0x62f2ff,
      onCollect: (itemId, qty, id) => {
        inventoryManager?.addItem(itemId, qty);
        explorationManager?.markCollectibleCollected(id, itemId);
        onNotify?.('Collected +2 Astral Crystal Shards!');
      }
    }),
    0.5
  );

  registerItem(
    new LoreTabletInteractable({
      id: 'lore_tablet_astral',
      label: 'Archivist Library Stele',
      loreId: 'lore_astral_fall',
      position: [4.8, sampleAstralHeight(4.8, 4.2), 4.2],
      color: 0xb58aff,
      onRead: (loreId) => {
        worldState?.addLoreFragment(loreId);
        onNotify?.('Chronicle unlocked: Why the Sky City Fell');
      }
    })
  );

  registerItem(
    new RegionPortalInteractable({
      id: 'portal_astral_to_emberfall',
      targetRegionId: REGION_IDS.EMBERFALL_HIGHLANDS,
      position: [0, sampleAstralHeight(0, 21.5), 21.5],
      color: 0xff7d40,
      worldState,
      onTravel: onPortalTravel
    }),
    1.1
  );

  registerItem(
    new RegionPortalInteractable({
      id: 'portal_astral_to_sanctum',
      targetRegionId: REGION_IDS.ARCANE_SANCTUM,
      position: [19.5, sampleAstralHeight(19.5, 0), 0],
      color: 0x56e8ff,
      worldState,
      onTravel: onPortalTravel
    }),
    1.1
  );

  // 4. Astral Mirror Reflection Puzzle
  const mirrorPuzzle = new AstralMirrorPuzzle({
    id: 'puzzle_astral_mirrors',
    regionId: REGION_IDS.ASTRAL_RUINS,
    origin: [0, 0, -14.5],
    sampleHeight: sampleAstralHeight,
    onSolved: () => {
      worldState?.setFlag('astral_mirrors_solved', true);
      codexRelic.setUnlocked(true);
      onNotify?.('Astral Light Reflection Harmonized! Forgotten Chamber Codex unsealed.');
    }
  });
  puzzleManager?.registerPuzzle(mirrorPuzzle);

  // 5. NPC: Seraphina, Astral Archivist
  const seraphinaDef = npcRegistry?.get('npc_seraphina_archivist');
  if (seraphinaDef) {
    let npcTemplate = null;
    if (assetStreaming) {
      try {
        npcTemplate = await assetStreaming.loadAsset(seraphinaDef.assetId);
      } catch {
        npcTemplate = null;
      }
    }
    const visual = new NPCBase({ definition: seraphinaDef, templateAsset: npcTemplate });
    const npcCtrl = new NPCController({
      definition: seraphinaDef,
      npcVisual: visual,
      dialogueManager,
      position: [
        seraphinaDef.position[0],
        sampleAstralHeight(seraphinaDef.position[0], seraphinaDef.position[2]),
        seraphinaDef.position[2]
      ]
    });
    registerItem(npcCtrl, 0.5);
    ctx.npcs.push(npcCtrl);
  }

  // 6. Discovery triggers
  for (const loc of [
    {
      id: 'loc_astral_observatory',
      name: 'Sky Observatory Plaza',
      description: 'Suspended temple courtyard surrounded by drifting monoliths.',
      center: [0, 0, 2],
      radius: 9.5,
      hidden: false,
      category: 'region'
    },
    {
      id: 'loc_forgotten_chamber',
      name: 'Forgotten Archive Chamber',
      description: 'Secret alcove storing the Convergence Codex of the High Archivists.',
      center: [13.5, 0, -13.5],
      radius: 6.0,
      hidden: true,
      category: 'secret'
    }
  ]) {
    explorationManager?.registerLocation(loc);
    ctx.explorationLocationIds.push(loc.id);
  }

  return ctx;
}

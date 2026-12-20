import * as THREE from 'three';
import { COLLISION_GROUPS } from '../../engine/physics/CollisionLayers.js';
import { CheckpointShrineInteractable } from '../../engine/interaction/Interactables.js';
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

export function sampleEmberfallHeight(x, z) {
  // North-South plateau split by lava chasm at z in [-4.5 .. 1.5], bridged at center stepping stones
  const r = Math.hypot(x, z);
  const gapDist = Math.abs(z + 1.5);
  let chasmDip = 0;
  if (gapDist < 3.6) {
    // Cooled basalt stepping ridge down center (-2.4 .. 2.4) lets players traverse cleanly via run/jump
    const centerBridge = Math.abs(x) < 2.2 ? 0.15 : 1.0;
    chasmDip = -Math.max(0, 1 - gapDist / 3.6) * 2.1 * centerBridge;
  }
  const summitRise = z < -5.0 ? Math.min(2.2, (-5.0 - z) * 0.14) : 0;
  const ridge = Math.sin(x * 0.15) * Math.cos(z * 0.12) * 0.65;
  const wall = Math.max(0, (r - 36) * 0.3);
  return 0.5 + summitRise + ridge + chasmDip + wall;
}

export function sampleEmberfallWalkableHeight(x, z) {
  // Include cooled basalt bridge piers across magma fissure
  if (Math.abs(x) <= 2.3 && z >= -5.2 && z <= 2.2) {
    return 0.72;
  }
  return Math.max(-0.4, sampleEmberfallHeight(x, z));
}

export async function buildEmberfallHighlandsRegion(systems) {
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
    dialogueManager,
    npcRegistry,
    heroController,
    onPortalTravel,
    onNotify
  } = systems;

  const root = new THREE.Group();
  root.name = 'Region_EmberfallHighlands';
  scene.add(root);

  const ctx = {
    regionId: REGION_IDS.EMBERFALL_HIGHLANDS,
    root,
    colliders: [],
    interactableIds: [],
    explorationLocationIds: [],
    npcs: [],
    customUpdaters: [],
    sampleGroundY: sampleEmberfallWalkableHeight,
    encounterDefinitions: {
      enc_ember_summit: {
        id: 'enc_ember_summit',
        name: 'Summit Bastion Vanguard',
        kind: 'mixed',
        center: [0, 0, -13.0],
        triggerRadius: 7.5,
        spawns: [
          {
            id: 'ember_caster_1',
            archetypeId: ENEMY_ARCHETYPE_IDS.ELEMENTAL_CASTER,
            position: [-3.8, 0, -14.2],
            yaw: 0.25
          },
          {
            id: 'ember_guardian_1',
            archetypeId: ENEMY_ARCHETYPE_IDS.ANCIENT_GUARDIAN,
            position: [3.6, 0, -13.0],
            yaw: -0.2
          }
        ]
      }
    }
  };

  // 1. Sculpted volcanic basalt terrain + collider
  const terrain = buildRegionTerrainMesh({
    size: 112,
    segments: 76,
    sampleHeight: sampleEmberfallHeight,
    colorFn: (x, y, z, out) => {
      if (y < 0.05) {
        out.setRGB(0.95, 0.34, 0.08); // Molten glow edge
      } else if (z < -6) {
        out.setRGB(0.24, 0.16, 0.15);
      } else {
        const n = Math.sin(x * 0.22 - z * 0.18) * 0.5 + 0.5;
        out.setRGB(0.22 + n * 0.09, 0.15 + n * 0.05, 0.14 + n * 0.04);
      }
    },
    roughness: 0.88,
    metalness: 0.14,
    name: 'EmberfallTerrainMesh'
  });
  root.add(terrain);

  if (physicsWorld?.initialized && physicsFactory) {
    ctx.colliders.push(
      physicsFactory.createHeightfieldCollider({
        sizeX: 112,
        sizeZ: 112,
        segmentsX: 76,
        segmentsZ: 76,
        sampleHeightFn: sampleEmberfallHeight,
        collisionGroups: COLLISION_GROUPS.WORLD_GROUND,
        friction: 0.9,
        meta: { tag: 'terrain', surface: 'volcanic_basalt' }
      })
    );
  }

  // 2. Molten Lava Channel + Fractured Basalt Bridge Piers
  const lavaMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: 0xff4500,
    emissiveIntensity: 1.9,
    roughness: 0.25,
    metalness: 0.1
  });
  const lavaPlane = new THREE.Mesh(new THREE.PlaneGeometry(88, 7.6), lavaMat);
  lavaPlane.rotation.x = -Math.PI * 0.5;
  lavaPlane.position.set(0, -0.35, -1.5);
  root.add(lavaPlane);

  // Traversable broken stone bridge segments crossing z = [-5.2 .. 2.2] at x = 0
  const bridgePiers = [
    { pos: [0, 0.54, 1.2], size: [3.8, 0.36, 2.2] },
    { pos: [0, 0.54, -1.5], size: [3.6, 0.36, 2.1] },
    { pos: [0, 0.54, -4.1], size: [3.8, 0.36, 2.2] }
  ];
  const stoneBridgeMat = new THREE.MeshStandardMaterial({ color: 0x3b3536, roughness: 0.86, metalness: 0.15 });
  for (const pier of bridgePiers) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(pier.size[0], pier.size[1], pier.size[2]), stoneBridgeMat);
    mesh.position.set(...pier.pos);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    if (physicsFactory) {
      ctx.colliders.push(
        physicsFactory.createStaticBox({
          center: pier.pos,
          halfExtents: [pier.size[0] * 0.5, pier.size[1] * 0.5, pier.size[2] * 0.5],
          collisionGroups: COLLISION_GROUPS.WORLD_GROUND,
          meta: { tag: 'ember_bridge_pier' }
        })
      );
    }
  }

  // 3. Blender 5.3.1 asset: region_ember_forge atop Summit Bastion
  const forgePos = [0, sampleEmberfallWalkableHeight(0, -17.5), -17.5];
  let forgeLoaded = false;
  if (assetStreaming) {
    try {
      const asset = await assetStreaming.loadAsset('region_ember_forge');
      if (asset?.templateScene) {
        const clone = asset.templateScene.clone(true);
        clone.position.set(forgePos[0], forgePos[1], forgePos[2]);
        clone.scale.setScalar(1.35);
        root.add(clone);
        forgeLoaded = true;
      }
    } catch {
      forgeLoaded = false;
    }
  }
  if (!forgeLoaded) {
    const forgeFallback = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 2.1, 2.3, 8),
      new THREE.MeshStandardMaterial({ color: 0x3a2a28, roughness: 0.75 })
    );
    forgeFallback.position.set(forgePos[0], forgePos[1] + 1.15, forgePos[2]);
    root.add(forgeFallback);
  }

  // 4. Volcanic Basalt Spires around arena & perimeter
  const spirePositions = [];
  for (let i = 0; i < 24; i += 1) {
    const ang = (i / 24) * Math.PI * 2 + 0.18;
    const rad = 19.5 + (i % 4) * 3.8;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    if (Math.hypot(bx, bz - 17.5) < 5.5 || Math.hypot(bx, bz + 18.5) < 5.5) continue;
    const by = sampleEmberfallHeight(bx, bz);
    spirePositions.push({ x: bx, y: by + 1.6, z: bz, sx: 1 + (i % 3) * 0.2, sy: 1 + (i % 4) * 0.3, sz: 1 });
  }
  root.add(
    buildInstancedCylinders({
      count: spirePositions.length,
      positions: spirePositions,
      geo: new THREE.CylinderGeometry(0.45, 0.92, 3.6, 6),
      mat: new THREE.MeshStandardMaterial({ color: 0x2a2325, roughness: 0.88, metalness: 0.2 }),
      name: 'EmberfallBasaltSpires'
    })
  );

  // 5. Telegraphed Thermal Magma Vent Hazards (periodic pulses, fair cooldown)
  const hazardZones = [
    { pos: [-7.0, sampleEmberfallWalkableHeight(-7.0, -9.5), -9.5], radius: 2.1, cooldown: 0 },
    { pos: [7.0, sampleEmberfallWalkableHeight(7.0, -9.5), -9.5], radius: 2.1, cooldown: 0 }
  ];
  const hazardRings = hazardZones.map((hz) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff6229, transparent: true, opacity: 0.65 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, hz.radius, 24), mat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.set(hz.pos[0], hz.pos[1] + 0.08, hz.pos[2]);
    root.add(ring);
    return { hz, ring, mat };
  });

  ctx.customUpdaters.push((dt, elapsed) => {
    lavaMat.emissiveIntensity = 1.65 + Math.sin(elapsed * 2.6) * 0.35;
    for (const item of hazardRings) {
      item.hz.cooldown = Math.max(0, item.hz.cooldown - dt);
      item.mat.opacity = 0.45 + Math.sin(elapsed * 4.2) * 0.25;
      if (heroController && item.hz.cooldown <= 0 && !heroController.isInvulnerable?.()) {
        const dist = Math.hypot(heroController.position.x - item.hz.pos[0], heroController.position.z - item.hz.pos[2]);
        if (dist <= item.hz.radius) {
          item.hz.cooldown = 1.4;
          heroController.receiveDamage?.({
            damage: 8,
            staggerDamage: 8,
            attackerId: 'emberfall_magma_vent',
            element: 'fire'
          });
          onNotify?.('Scorched by Magma Vent! Dodge (Ctrl) to evade.');
        }
      }
    }
  });

  // 6. Interactables, Collectibles, Lore, Portals, and Torin NPC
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
      id: 'cp_emberfall_highlands',
      label: 'Emberfall Gate Checkpoint',
      position: [0.4, sampleEmberfallWalkableHeight(0.4, 12.2), 12.2],
      respawnOffset: [0, 0.15, 2.2],
      onActivate: (cp) => {
        checkpointManager?.activateCheckpoint(cp.id, cp.respawnPosition, 0);
        questManager?.notifyCustomEvent('interact', cp.id, 1);
        onNotify?.('Checkpoint attuned: Emberfall Ridge Gate');
      }
    })
  );

  registerItem(
    new RelicCollectibleInteractable({
      id: 'item_ember_core_gem',
      label: 'Ember Core Gem',
      itemId: 'ember_core_gem',
      quantity: 1,
      position: [0, sampleEmberfallWalkableHeight(0, -14.2), -14.2],
      color: 0xff6e38,
      onCollect: (itemId, qty, id) => {
        inventoryManager?.addItem(itemId, qty);
        explorationManager?.markCollectibleCollected(id, itemId);
        questManager?.notifyEvent({ type: 'collect', targetId: itemId, amount: qty });
        worldState?.setFlag('ember_core_claimed', true);
        onNotify?.('Acquired Ember Core Gem atop Summit Forge!');
      }
    }),
    0.52
  );

  registerItem(
    new RelicCollectibleInteractable({
      id: 'item_ember_elixir_cache',
      label: 'Highland Warden Cache',
      itemId: 'warden_elixir',
      quantity: 1,
      position: [-12.5, sampleEmberfallWalkableHeight(-12.5, 5.2), 5.2],
      color: 0xffcf6e,
      onCollect: (itemId, qty, id) => {
        inventoryManager?.addItem(itemId, qty);
        explorationManager?.markCollectibleCollected(id, itemId);
        onNotify?.('Collected Warden Starlight Elixir!');
      }
    }),
    0.5
  );

  registerItem(
    new LoreTabletInteractable({
      id: 'lore_tablet_emberfall',
      label: 'Volcanic Forge Stele',
      loreId: 'lore_ember_forging',
      position: [5.4, sampleEmberfallWalkableHeight(5.4, -10.5), -10.5],
      color: 0xff8b4d,
      onRead: (loreId) => {
        worldState?.addLoreFragment(loreId);
        onNotify?.('Chronicle unlocked: The Emberfall Pact');
      }
    })
  );

  registerItem(
    new RegionPortalInteractable({
      id: 'portal_emberfall_to_forest',
      targetRegionId: REGION_IDS.WHISPERING_FOREST,
      position: [0, sampleEmberfallWalkableHeight(0, 21.5), 21.5],
      color: 0x4cf29b,
      worldState,
      onTravel: onPortalTravel
    }),
    1.1
  );

  registerItem(
    new RegionPortalInteractable({
      id: 'portal_emberfall_to_astral',
      targetRegionId: REGION_IDS.ASTRAL_RUINS,
      position: [0, sampleEmberfallWalkableHeight(0, -21.5), -21.5],
      color: 0xb58aff,
      worldState,
      onTravel: onPortalTravel
    }),
    1.1
  );

  // NPC: Torin, Emberfall Guardian
  const torinDef = npcRegistry?.get('npc_torin_guardian');
  if (torinDef) {
    let npcTemplate = null;
    if (assetStreaming) {
      try {
        npcTemplate = await assetStreaming.loadAsset(torinDef.assetId);
      } catch {
        npcTemplate = null;
      }
    }
    const visual = new NPCBase({ definition: torinDef, templateAsset: npcTemplate });
    const npcCtrl = new NPCController({
      definition: torinDef,
      npcVisual: visual,
      dialogueManager,
      position: [
        torinDef.position[0],
        sampleEmberfallWalkableHeight(torinDef.position[0], torinDef.position[2]),
        torinDef.position[2]
      ]
    });
    registerItem(npcCtrl, 0.5);
    ctx.npcs.push(npcCtrl);
  }

  // Discoveries
  for (const loc of [
    {
      id: 'loc_emberfall_gate',
      name: 'Basalt Watchtower',
      description: 'Southern ridge bastion overlooking the shattered magma fissure.',
      center: [0, 0, 8],
      radius: 9.0,
      hidden: false,
      category: 'region'
    },
    {
      id: 'loc_emberfall_forge',
      name: 'Summit Caldera Forge',
      description: 'Ancient starlit-metal forge guarded on the northern plateau.',
      center: [0, 0, -16],
      radius: 8.5,
      hidden: false,
      category: 'landmark'
    }
  ]) {
    explorationManager?.registerLocation(loc);
    ctx.explorationLocationIds.push(loc.id);
  }

  return ctx;
}

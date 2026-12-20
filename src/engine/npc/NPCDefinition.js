import { REGION_IDS } from '../world/RegionDefinition.js';

/**
 * Immutable NPC definitions anchored to the four M8 fantasy regions.
 */
export const NPC_DEFINITIONS = Object.freeze({
  npc_elira_keeper: Object.freeze({
    id: 'npc_elira_keeper',
    name: 'Elira, Sanctum Keeper',
    role: 'keeper',
    regionId: REGION_IDS.ARCANE_SANCTUM,
    position: [-2.8, 0, 4.6],
    yaw: Math.PI * 0.15,
    cloakColor: 0x3b6cb7,
    trimColor: 0xf4c96d,
    crystalColor: 0x5beeff,
    assetId: 'npc_world_wanderer',
    questFlagHint: 'whispering_forest'
  }),
  npc_kaelith_wanderer: Object.freeze({
    id: 'npc_kaelith_wanderer',
    name: 'Kaelith, Forest Wanderer',
    role: 'wanderer',
    regionId: REGION_IDS.WHISPERING_FOREST,
    position: [-2.4, 0, 5.5],
    yaw: Math.PI * 0.25,
    cloakColor: 0x2c6e49,
    trimColor: 0xb7e48a,
    crystalColor: 0x6dffb8,
    assetId: 'npc_world_wanderer',
    questFlagHint: 'emberfall_highlands'
  }),
  npc_torin_guardian: Object.freeze({
    id: 'npc_torin_guardian',
    name: 'Torin, Emberfall Guardian',
    role: 'guardian',
    regionId: REGION_IDS.EMBERFALL_HIGHLANDS,
    position: [-3.2, 0, 6.4],
    yaw: Math.PI * 0.12,
    cloakColor: 0x8a3022,
    trimColor: 0xffb35c,
    crystalColor: 0xff7043,
    assetId: 'npc_world_wanderer',
    questFlagHint: 'astral_ruins'
  }),
  npc_seraphina_archivist: Object.freeze({
    id: 'npc_seraphina_archivist',
    name: 'Seraphina, Astral Archivist',
    role: 'archivist',
    regionId: REGION_IDS.ASTRAL_RUINS,
    position: [-2.6, 0, 6.2],
    yaw: Math.PI * 0.18,
    cloakColor: 0x5a3e8f,
    trimColor: 0xd5b3ff,
    crystalColor: 0x80f2ff,
    assetId: 'npc_world_wanderer',
    questFlagHint: 'broken_convergence_unveiled'
  })
});

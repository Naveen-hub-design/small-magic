/**
 * Canonical M8 Region specifications across four connected regions:
 *   1. Arcane Sanctum (Preserved & expanded starting valley)
 *   2. Whispering Forest (Enchanted mossy woodland & elemental conduits)
 *   3. Emberfall Highlands (Volcanic basalt ridges & magma chasms)
 *   4. Astral Ruins (Shattered celestial temple & mirror puzzle)
 */

export const REGION_IDS = Object.freeze({
  ARCANE_SANCTUM: 'arcane_sanctum',
  WHISPERING_FOREST: 'whispering_forest',
  EMBERFALL_HIGHLANDS: 'emberfall_highlands',
  ASTRAL_RUINS: 'astral_ruins'
});

export const STORY_CHAPTERS = Object.freeze([
  Object.freeze({ chapter: 1, id: 'chapter_1', title: 'Chapter I — The Awakening', regionId: 'arcane_sanctum' }),
  Object.freeze({ chapter: 2, id: 'chapter_2', title: 'Chapter II — The Whispering Forest', regionId: 'whispering_forest' }),
  Object.freeze({ chapter: 3, id: 'chapter_3', title: 'Chapter III — The Emberfall Oath', regionId: 'emberfall_highlands' }),
  Object.freeze({ chapter: 4, id: 'chapter_4', title: 'Chapter IV — The Forgotten Astral Civilization', regionId: 'astral_ruins' }),
  Object.freeze({ chapter: 5, id: 'chapter_5', title: 'Chapter V — The Broken Convergence', regionId: 'astral_ruins' })
]);

export const REGION_DEFINITIONS = Object.freeze({
  [REGION_IDS.ARCANE_SANCTUM]: Object.freeze({
    id: REGION_IDS.ARCANE_SANCTUM,
    name: 'Arcane Sanctum',
    subtitle: 'Heart of the Meadow Covenant',
    description:
      'Verdant sanctuary surrounding the central convergence dais, ancient ruins, cottage hamlet, and Summoning Arena.',
    chapter: 1,
    unlockedByDefault: true,
    unlockRequirementText: 'Starting Region',
    unlockFlag: null,
    boundsRadius: 36,
    mapCoords: Object.freeze({ x: 0.18, y: 0.64 }),
    themeColor: '#56e8ff',
    ambienceProfile: 'sanctum',
    timeOfDayPreset: 'GOLDEN_HOUR',
    weatherPreset: 'CLEAR_MEADOW',
    defaultSpawn: Object.freeze({ position: [-1.8, 0.35, 10.2], yaw: 0.35 }),
    returnSpawns: Object.freeze({
      whispering_forest: Object.freeze({ position: [-18.2, 0.5, 5.6], yaw: Math.PI * 0.5 })
    }),
    connections: Object.freeze(['whispering_forest']),
    assetIds: Object.freeze(['stone_bridge_arch', 'sanctum_obelisk', 'arcane_waystone_arch']),
    landmarkCount: 6,
    collectibleCount: 3
  }),

  [REGION_IDS.WHISPERING_FOREST]: Object.freeze({
    id: REGION_IDS.WHISPERING_FOREST,
    name: 'Whispering Forest',
    subtitle: 'Canopy of Living Leylines',
    description:
      'An overgrown silver-leaf woodland threaded by bioluminescent streams, elder roots, and dormant elemental conduits.',
    chapter: 2,
    unlockedByDefault: false,
    unlockRequirementText: 'Harmonize the Sanctum Runes (or fell the Astral Warden) & speak with Elira',
    unlockFlag: 'sanctum_seal_harmonized',
    boundsRadius: 42,
    mapCoords: Object.freeze({ x: 0.44, y: 0.34 }),
    themeColor: '#4cf29b',
    ambienceProfile: 'forest',
    timeOfDayPreset: 'SYLVAN_MIST',
    weatherPreset: 'MISTY_BREEZE',
    defaultSpawn: Object.freeze({ position: [0, 0.4, 16.5], yaw: Math.PI }),
    returnSpawns: Object.freeze({
      arcane_sanctum: Object.freeze({ position: [0, 0.4, 16.5], yaw: Math.PI }),
      emberfall_highlands: Object.freeze({ position: [14.5, 0.4, -2.5], yaw: -Math.PI * 0.5 })
    }),
    connections: Object.freeze(['arcane_sanctum', 'emberfall_highlands']),
    assetIds: Object.freeze(['region_forest_shrine']),
    landmarkCount: 3,
    collectibleCount: 2
  }),

  [REGION_IDS.EMBERFALL_HIGHLANDS]: Object.freeze({
    id: REGION_IDS.EMBERFALL_HIGHLANDS,
    name: 'Emberfall Highlands',
    subtitle: 'Crucible of the Fractured Ridge',
    description:
      'Basalt mountain battlements fractured by volcanic magma rivers and ancient dwarven-warden fortifications.',
    chapter: 3,
    unlockedByDefault: false,
    unlockRequirementText: 'Harmonize Forest Conduits, recover Sylvan Amber Relic & speak with Kaelith',
    unlockFlag: 'sylvan_oath_completed',
    boundsRadius: 42,
    mapCoords: Object.freeze({ x: 0.72, y: 0.62 }),
    themeColor: '#ff7d40',
    ambienceProfile: 'volcanic',
    timeOfDayPreset: 'EMBERFALL_DUSK',
    weatherPreset: 'ARCANE_STORM',
    defaultSpawn: Object.freeze({ position: [0, 0.5, 17.5], yaw: Math.PI }),
    returnSpawns: Object.freeze({
      whispering_forest: Object.freeze({ position: [0, 0.5, 17.5], yaw: Math.PI }),
      astral_ruins: Object.freeze({ position: [0, 0.5, -14.0], yaw: 0 })
    }),
    connections: Object.freeze(['whispering_forest', 'astral_ruins']),
    assetIds: Object.freeze(['region_ember_forge']),
    landmarkCount: 3,
    collectibleCount: 2
  }),

  [REGION_IDS.ASTRAL_RUINS]: Object.freeze({
    id: REGION_IDS.ASTRAL_RUINS,
    name: 'Astral Ruins',
    subtitle: 'Shattered Citadel of the Convergence',
    description:
      'Floating celestial monoliths and forgotten archive sanctuaries holding the truth of the Broken Convergence.',
    chapter: 4,
    unlockedByDefault: false,
    unlockRequirementText: 'Recover the Ember Core Gem at Emberfall Summit & speak with Torin',
    unlockFlag: 'emberfall_oath_forged',
    boundsRadius: 44,
    mapCoords: Object.freeze({ x: 0.76, y: 0.20 }),
    themeColor: '#b58aff',
    ambienceProfile: 'astral',
    timeOfDayPreset: 'ASTRAL_COSMOS',
    weatherPreset: 'TWILIGHT_BLOOM',
    defaultSpawn: Object.freeze({ position: [0, 0.5, 17.5], yaw: Math.PI }),
    returnSpawns: Object.freeze({
      emberfall_highlands: Object.freeze({ position: [0, 0.5, 17.5], yaw: Math.PI })
    }),
    connections: Object.freeze(['emberfall_highlands', 'arcane_sanctum']),
    assetIds: Object.freeze(['region_astral_monolith']),
    landmarkCount: 3,
    collectibleCount: 2
  })
});

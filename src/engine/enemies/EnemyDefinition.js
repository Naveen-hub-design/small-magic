/**
 * Data-driven archetype definitions for M4–M7 enemies and the M7 Boss.
 * All AI timings, perception cones, cooldowns, movement speeds, and elemental resistance
 * multipliers remain invariant across VERY_LOW .. ULTRA graphics profiles.
 */

export const ENEMY_ARCHETYPE_IDS = Object.freeze({
  CONSTRUCT_SENTINEL: 'sanctum_construct_sentinel',
  ARCANE_STALKER: 'arcane_stalker',
  ELEMENTAL_CASTER: 'elemental_caster',
  ANCIENT_GUARDIAN: 'ancient_guardian',
  ASTRAL_WARDEN_BOSS: 'ancient_astral_warden'
});

export const ENEMY_DEFINITIONS = Object.freeze({
  [ENEMY_ARCHETYPE_IDS.CONSTRUCT_SENTINEL]: Object.freeze({
    id: 'sanctum_construct_sentinel',
    name: 'Sanctum Construct Sentinel',
    role: 'Sanctum Guardian Construct',
    archetype: 'sentinel',
    assetId: null,
    maxHp: 120,
    staggerThreshold: 55,
    staggerDecayPerSec: 12,
    height: 1.85,
    radius: 0.44,
    mass: 95,
    moveSpeed: 2.35,
    patrolSpeed: 1.25,
    preferredDistance: 1.85,
    retreatDistance: 0,
    dodgeSpeed: 0,
    detectionRange: 13.5,
    fovDeg: 145,
    closeAggroRadius: 3.6,
    requireLineOfSight: false, // Preserves immediate Sanctum combat test sightlines
    attackRange: 2.15,
    defendMitigation: 0,
    resistances: Object.freeze({
      fire: 1.0,
      ice: 1.0,
      lightning: 1.0,
      arcane: 1.0,
      physical: 1.0
    }),
    primaryAttack: Object.freeze({
      id: 'CONSTRUCT_SLAM',
      label: 'Sentinel Strike',
      kind: 'melee',
      damage: 16,
      staggerDamage: 24,
      knockbackSpeed: 5.5,
      reach: 2.15,
      radius: 0.78,
      arcDeg: 120,
      prepareDuration: 0.55,
      activeDuration: 0.28,
      recoveryDuration: 0.72,
      cooldown: 1.35,
      element: 'physical'
    }),
    telegraphColor: '#ffaa00',
    accentColor: '#ff4224'
  }),

  [ENEMY_ARCHETYPE_IDS.ARCANE_STALKER]: Object.freeze({
    id: 'arcane_stalker',
    name: 'Arcane Stalker',
    role: 'Fast Melee Predator',
    archetype: 'stalker',
    assetId: 'enemy_arcane_stalker',
    maxHp: 95,
    staggerThreshold: 40,
    staggerDecayPerSec: 15,
    height: 1.65,
    radius: 0.38,
    mass: 62,
    moveSpeed: 4.55,
    patrolSpeed: 2.05,
    preferredDistance: 1.65,
    retreatDistance: 0,
    dodgeSpeed: 7.4,
    dodgeCooldown: 3.2,
    dodgeDuration: 0.34,
    detectionRange: 15.0,
    fovDeg: 135,
    closeAggroRadius: 3.8,
    requireLineOfSight: true,
    attackRange: 2.15,
    defendMitigation: 0,
    resistances: Object.freeze({
      fire: 1.0,
      ice: 1.05,
      lightning: 1.45, // Weak to Lightning
      arcane: 0.60,    // Resists Arcane
      physical: 1.0
    }),
    primaryAttack: Object.freeze({
      id: 'STALKER_REND',
      label: 'Umbral Twin Cleave',
      kind: 'melee',
      damage: 14,
      staggerDamage: 20,
      knockbackSpeed: 4.6,
      reach: 2.25,
      radius: 0.74,
      arcDeg: 135,
      lungeSpeed: 5.2,
      prepareDuration: 0.36,
      activeDuration: 0.22,
      recoveryDuration: 0.62,
      cooldown: 1.15,
      element: 'arcane'
    }),
    telegraphColor: '#d95eff',
    accentColor: '#b944ff'
  }),

  [ENEMY_ARCHETYPE_IDS.ELEMENTAL_CASTER]: Object.freeze({
    id: 'elemental_caster',
    name: 'Elemental Caster',
    role: 'Ranged Arcane Weaver',
    archetype: 'caster',
    assetId: 'enemy_elemental_caster',
    maxHp: 85,
    staggerThreshold: 34,
    staggerDecayPerSec: 14,
    height: 1.95,
    radius: 0.40,
    mass: 65,
    moveSpeed: 2.55,
    patrolSpeed: 1.4,
    preferredDistance: 9.2,
    retreatDistance: 4.4,
    retreatCooldown: 2.6,
    dodgeSpeed: 0,
    detectionRange: 17.5,
    fovDeg: 150,
    closeAggroRadius: 4.0,
    requireLineOfSight: true,
    attackRange: 15.5,
    defendMitigation: 0,
    resistances: Object.freeze({
      fire: 0.55,     // Resists Fire
      ice: 0.60,      // Resists Ice
      lightning: 1.10,
      arcane: 1.30,   // Weak to Arcane
      physical: 1.40  // Weak to Physical Melee
    }),
    primaryAttack: Object.freeze({
      id: 'CASTER_ORB',
      label: 'Pyro-Frost Bolt',
      kind: 'ranged_projectile',
      damage: 15,
      staggerDamage: 18,
      knockbackSpeed: 4.0,
      reach: 16.0,
      radius: 0.36,
      projectileSpeed: 13.5,
      maxLifetimeSec: 1.6,
      prepareDuration: 0.62,
      activeDuration: 0.25,
      recoveryDuration: 0.85,
      cooldown: 2.05,
      element: 'fire',
      statusApplyDuration: 1.6
    }),
    telegraphColor: '#ff7b36',
    accentColor: '#ff8e3c'
  }),

  [ENEMY_ARCHETYPE_IDS.ANCIENT_GUARDIAN]: Object.freeze({
    id: 'ancient_guardian',
    name: 'Ancient Guardian',
    role: 'Heavy Siege Colossus',
    archetype: 'guardian',
    assetId: 'enemy_ancient_guardian',
    maxHp: 195,
    staggerThreshold: 78,
    staggerDecayPerSec: 10,
    height: 2.35,
    radius: 0.58,
    mass: 165,
    moveSpeed: 1.85,
    patrolSpeed: 1.05,
    preferredDistance: 2.15,
    retreatDistance: 0,
    dodgeSpeed: 0,
    detectionRange: 14.0,
    fovDeg: 120,
    closeAggroRadius: 3.6,
    requireLineOfSight: true,
    attackRange: 2.55,
    defendMitigation: 0.58,
    defendDuration: 1.65,
    defendCooldown: 5.2,
    resistances: Object.freeze({
      fire: 1.45,     // Weak to Fire
      ice: 0.70,      // Resists Ice
      lightning: 1.35,// Weak to Lightning
      arcane: 1.0,
      physical: 0.55  // Resists Physical Strikes
    }),
    primaryAttack: Object.freeze({
      id: 'GUARDIAN_CLEAVE',
      label: 'Siege Warhammer Cleave',
      kind: 'melee',
      damage: 22,
      staggerDamage: 40,
      knockbackSpeed: 7.2,
      reach: 2.65,
      radius: 0.96,
      arcDeg: 135,
      prepareDuration: 0.68,
      activeDuration: 0.30,
      recoveryDuration: 0.98,
      cooldown: 1.95,
      element: 'physical'
    }),
    secondaryAttack: Object.freeze({
      id: 'GUARDIAN_GROUND_SLAM',
      label: 'Tectonic Ground Slam',
      kind: 'aoe_slam',
      damage: 26,
      staggerDamage: 52,
      knockbackSpeed: 8.5,
      reach: 3.55,
      aoeRadius: 3.55,
      prepareDuration: 0.85,
      activeDuration: 0.32,
      recoveryDuration: 1.35,
      cooldown: 3.4,
      element: 'physical'
    }),
    telegraphColor: '#ffcb4d',
    accentColor: '#ffbe3b'
  })
});

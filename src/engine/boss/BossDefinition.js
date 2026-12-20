/**
 * Data-driven Boss definition for The Ancient Astral Warden (boss_astral_warden).
 * All phase thresholds, cooldowns, attack damage, and recovery/counter windows remain
 * strictly invariant across VERY_LOW .. ULTRA graphics profiles.
 */

export const ASTRAL_WARDEN_PHASES = Object.freeze([
  Object.freeze({
    phase: 1,
    id: 'awakening',
    name: 'Phase I — Awakening',
    minHpRatioExclusive: 0.65,
    moveSpeedMultiplier: 1.0,
    cooldownMultiplier: 1.0,
    arenaHazardIntervalSec: 0,
    maxConcurrentHazards: 0,
    lightingColor: '#9fb8ff',
    lightingIntensity: 0.92,
    allowedAttacks: Object.freeze(['BOSS_HALBERD_SWEEP', 'BOSS_CELESTIAL_SLAM'])
  }),
  Object.freeze({
    phase: 2,
    id: 'astral_power',
    name: 'Phase II — Astral Power',
    minHpRatioExclusive: 0.30,
    moveSpeedMultiplier: 1.12,
    cooldownMultiplier: 0.88,
    arenaHazardIntervalSec: 6.2,
    maxConcurrentHazards: 2,
    lightingColor: '#76d6ff',
    lightingIntensity: 0.82,
    allowedAttacks: Object.freeze([
      'BOSS_HALBERD_SWEEP',
      'BOSS_ASTRAL_VOLLEY',
      'BOSS_CELESTIAL_SLAM'
    ])
  }),
  Object.freeze({
    phase: 3,
    id: 'final_convergence',
    name: 'Phase III — Final Convergence',
    minHpRatioExclusive: -1,
    moveSpeedMultiplier: 1.22,
    cooldownMultiplier: 0.78,
    arenaHazardIntervalSec: 4.8,
    maxConcurrentHazards: 3,
    lightingColor: '#c388ff',
    lightingIntensity: 0.76,
    allowedAttacks: Object.freeze([
      'BOSS_CONVERGENCE_COMBO',
      'BOSS_ASTRAL_VOLLEY',
      'BOSS_CELESTIAL_SLAM',
      'BOSS_HALBERD_SWEEP'
    ])
  })
]);

export const ASTRAL_WARDEN_ATTACKS = Object.freeze({
  BOSS_HALBERD_SWEEP: Object.freeze({
    id: 'BOSS_HALBERD_SWEEP',
    label: 'Starforged Halberd Cleave',
    kind: 'melee',
    damage: 20,
    staggerDamage: 32,
    knockbackSpeed: 6.8,
    reach: 3.15,
    radius: 1.05,
    arcDeg: 145,
    prepareDuration: 0.68,
    activeDuration: 0.28,
    recoveryDuration: 1.05,
    cooldown: 1.85,
    clipTelegraph: 'Telegraph_Sweep',
    clipAttack: 'Attack_Heavy',
    telegraphType: 'melee_cone',
    telegraphColor: '#66e2ff',
    element: 'physical'
  }),
  BOSS_CELESTIAL_SLAM: Object.freeze({
    id: 'BOSS_CELESTIAL_SLAM',
    label: 'Celestial Judgment Slam',
    kind: 'aoe_slam',
    damage: 26,
    staggerDamage: 48,
    knockbackSpeed: 9.2,
    reach: 3.9,
    aoeRadius: 4.1,
    prepareDuration: 0.92,
    activeDuration: 0.34,
    recoveryDuration: 1.35,
    cooldown: 3.2,
    clipTelegraph: 'Telegraph_Slam',
    clipAttack: 'Attack_Heavy',
    telegraphType: 'circle_aoe',
    telegraphColor: '#ffbf52',
    element: 'arcane'
  }),
  BOSS_ASTRAL_VOLLEY: Object.freeze({
    id: 'BOSS_ASTRAL_VOLLEY',
    label: 'Astral Convergence Volley',
    kind: 'ranged_volley',
    damage: 14,
    staggerDamage: 18,
    knockbackSpeed: 4.5,
    reach: 16.5,
    radius: 0.38,
    projectileSpeed: 13.5,
    projectileCount: 3,
    spreadRad: 0.24,
    maxLifetimeSec: 1.8,
    prepareDuration: 0.72,
    activeDuration: 0.28,
    recoveryDuration: 1.15,
    cooldown: 2.8,
    clipTelegraph: 'Cast_Astral',
    clipAttack: 'Cast_Astral',
    telegraphType: 'line_volley',
    telegraphColor: '#76e8ff',
    element: 'arcane'
  }),
  BOSS_CONVERGENCE_COMBO: Object.freeze({
    id: 'BOSS_CONVERGENCE_COMBO',
    label: 'Sovereign Convergence Storm',
    kind: 'combo_pulse',
    damage: 18,
    pulseDamage: 24,
    staggerDamage: 38,
    knockbackSpeed: 8.6,
    reach: 3.3,
    aoeRadius: 4.4,
    radius: 1.1,
    arcDeg: 160,
    prepareDuration: 0.85,
    activeDuration: 0.56,
    recoveryDuration: 1.55, // Fair high-value punish opening after final-phase storm!
    cooldown: 4.2,
    clipTelegraph: 'Telegraph_Sweep',
    clipAttack: 'Attack_Combo',
    telegraphType: 'circle_aoe',
    telegraphColor: '#d978ff',
    element: 'arcane'
  })
});

export const ASTRAL_WARDEN_BOSS_DEF = Object.freeze({
  id: 'ancient_astral_warden',
  name: 'The Ancient Astral Warden',
  title: 'Sovereign Sentinel of the High Ruins',
  role: 'Sanctum Apex Boss',
  archetype: 'boss',
  assetId: 'boss_astral_warden',
  maxHp: 380,
  staggerThreshold: 115,
  staggerDecayPerSec: 10,
  height: 3.1,
  radius: 0.72,
  mass: 240,
  moveSpeed: 3.15,
  detectionRange: 19.5,
  fovDeg: 360,
  closeAggroRadius: 12.0,
  requireLineOfSight: false,
  attackRange: 3.25,
  arenaRadius: 9.0,
  defendMitigation: 0,
  resistances: Object.freeze({
    fire: 1.30,      // Weak to Fire
    ice: 1.10,
    lightning: 1.0,
    arcane: 0.70,    // Resists Arcane
    physical: 0.95
  }),
  phases: ASTRAL_WARDEN_PHASES,
  attacks: ASTRAL_WARDEN_ATTACKS,
  primaryAttack: ASTRAL_WARDEN_ATTACKS.BOSS_HALBERD_SWEEP,
  secondaryAttack: ASTRAL_WARDEN_ATTACKS.BOSS_CELESTIAL_SLAM,
  rewards: Object.freeze({
    items: Object.freeze([
      Object.freeze({ itemId: 'astral_sovereign_crown', count: 1 }),
      Object.freeze({ itemId: 'astral_shard', count: 2 }),
      Object.freeze({ itemId: 'warden_elixir', count: 1 })
    ])
  }),
  telegraphColor: '#66e2ff',
  accentColor: '#52e4ff'
});

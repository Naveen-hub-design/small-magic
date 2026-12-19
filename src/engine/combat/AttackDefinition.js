/**
 * Canonical staff melee & arcane cast attack definitions.
 * Attack timing, hit windows, damage, stagger, and cooldown rules remain
 * invariant regardless of graphics profile or FPS.
 */

export const KAELEN_ATTACKS = Object.freeze({
  LIGHT_1: Object.freeze({
    id: 'LIGHT_1',
    label: 'Staff Sweep I',
    type: 'light',
    clip: 'Attack_Staff',
    damage: 24,
    staggerDamage: 28,
    knockbackSpeed: 4.2,
    reach: 2.35,
    radius: 0.80,
    arcDeg: 130,
    duration: 0.72,
    hitWindow: [0.24, 0.56],
    comboWindow: [0.38, 0.90],
    nextCombo: 'LIGHT_2',
    cooldown: 0.14,
    forwardLunge: 2.8,
    shake: [0.06, 0.14]
  }),
  LIGHT_2: Object.freeze({
    id: 'LIGHT_2',
    label: 'Arcane Palm & Shaft',
    type: 'light',
    clip: 'Attack_Melee',
    damage: 28,
    staggerDamage: 34,
    knockbackSpeed: 4.8,
    reach: 2.25,
    radius: 0.84,
    arcDeg: 135,
    duration: 0.68,
    hitWindow: [0.25, 0.56],
    comboWindow: [0.40, 0.92],
    nextCombo: 'LIGHT_3',
    cooldown: 0.14,
    forwardLunge: 3.1,
    shake: [0.08, 0.16]
  }),
  LIGHT_3: Object.freeze({
    id: 'LIGHT_3',
    label: 'Staff Finisher',
    type: 'light_finisher',
    clip: 'Attack_Staff',
    damage: 42,
    staggerDamage: 62,
    knockbackSpeed: 7.6,
    reach: 2.70,
    radius: 0.98,
    arcDeg: 165,
    duration: 0.84,
    hitWindow: [0.24, 0.60],
    comboWindow: null,
    nextCombo: null,
    cooldown: 0.34,
    forwardLunge: 4.0,
    shake: [0.16, 0.24]
  }),
  HEAVY_1: Object.freeze({
    id: 'HEAVY_1',
    label: 'Heavy Breaker Strike',
    type: 'heavy',
    clip: 'Attack_Staff',
    damage: 54,
    staggerDamage: 88,
    knockbackSpeed: 9.4,
    reach: 2.80,
    radius: 1.05,
    arcDeg: 170,
    duration: 0.96,
    hitWindow: [0.30, 0.62],
    comboWindow: null,
    nextCombo: null,
    cooldown: 0.65,
    forwardLunge: 3.6,
    shake: [0.22, 0.28]
  }),
  SPELL_CAST: Object.freeze({
    id: 'SPELL_CAST',
    label: 'Arcane Surge Bolt',
    type: 'spell',
    clip: 'Spell_Cast',
    damage: 38,
    staggerDamage: 52,
    knockbackSpeed: 6.4,
    reach: 10.5,
    radius: 0.62,
    arcDeg: 95,
    duration: 0.72,
    hitWindow: [0.28, 0.56],
    comboWindow: null,
    nextCombo: null,
    cooldown: 0.95,
    forwardLunge: 0.8,
    shake: [0.12, 0.20]
  })
});

export const ENEMY_ATTACKS = Object.freeze({
  CONSTRUCT_SLAM: Object.freeze({
    id: 'CONSTRUCT_SLAM',
    label: 'Sentinel Strike',
    type: 'enemy_melee',
    damage: 16,
    staggerDamage: 24,
    knockbackSpeed: 5.5,
    reach: 2.15,
    radius: 0.78,
    arcDeg: 120,
    prepareDuration: 0.55,
    activeDuration: 0.28,
    recoveryDuration: 0.72,
    cooldown: 1.35
  })
});

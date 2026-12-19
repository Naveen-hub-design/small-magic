/**
 * Data-driven elemental spell and defensive ability definitions.
 * Simulation timing, mana costs, cooldowns, projectile speeds, AoE radii, and status durations
 * remain invariant across ALL graphics profiles (VERY_LOW .. ULTRA).
 */

export const ELEMENTS = Object.freeze({
  FIRE: 'fire',
  ICE: 'ice',
  LIGHTNING: 'lightning',
  ARCANE: 'arcane'
});

export const SPELL_DEFINITIONS = Object.freeze({
  fire_pyre: Object.freeze({
    id: 'fire_pyre',
    slotIndex: 1,
    element: ELEMENTS.FIRE,
    name: 'Pyreball Surge',
    shortName: 'Fire',
    description:
      'Hurls a blazing pyromantic sphere that detonates in an explosive area wave and inflicts Burn.',
    delivery: 'projectile',
    castClip: 'Cast_Fire',
    fallbackClip: 'Spell_Cast',
    chargeClip: 'Spell_Charge',
    prepareClip: 'Spell_Prepare',
    releaseClip: 'Spell_Release',
    manaCost: 18,
    chargeManaCost: 28,
    cooldown: 1.05,
    castDuration: 0.62,
    releaseNorm: 0.34,
    chargeable: true,
    minChargeSec: 0.25,
    maxChargeSec: 1.15,
    damage: 34,
    chargedDamageMultiplier: 1.75,
    staggerDamage: 42,
    knockbackSpeed: 6.2,
    projectileSpeed: 15.5,
    projectileRadius: 0.42,
    maxLifetimeSec: 1.85,
    maxRange: 26,
    aoeRadius: 2.75,
    chargedAoeRadius: 4.2,
    homingStrength: 0.0,
    statusEffect: Object.freeze({
      type: 'BURN',
      duration: 2.4,
      tickInterval: 0.6,
      tickDamage: 5
    }),
    colorPrimary: '#ff6e24',
    colorSecondary: '#ffd166',
    unlockedByDefault: false
  }),

  ice_lance: Object.freeze({
    id: 'ice_lance',
    slotIndex: 2,
    element: ELEMENTS.ICE,
    name: 'Glacial Lance',
    shortName: 'Ice',
    description:
      'Fires a razor-sharp frost crystal spear that shatters on impact and chills enemies, halving movement speed.',
    delivery: 'projectile',
    castClip: 'Cast_Ice',
    fallbackClip: 'Spell_Cast',
    chargeClip: 'Spell_Charge',
    prepareClip: 'Spell_Prepare',
    releaseClip: 'Spell_Release',
    manaCost: 16,
    chargeManaCost: 26,
    cooldown: 0.90,
    castDuration: 0.56,
    releaseNorm: 0.30,
    chargeable: true,
    minChargeSec: 0.25,
    maxChargeSec: 1.05,
    damage: 28,
    chargedDamageMultiplier: 1.65,
    staggerDamage: 54,
    knockbackSpeed: 4.8,
    projectileSpeed: 23.0,
    projectileRadius: 0.34,
    maxLifetimeSec: 1.45,
    maxRange: 30,
    aoeRadius: 1.9,
    chargedAoeRadius: 3.1,
    homingStrength: 0.08,
    statusEffect: Object.freeze({
      type: 'CHILL_SLOW',
      duration: 3.2,
      speedMultiplier: 0.48,
      animScaleMultiplier: 0.55
    }),
    colorPrimary: '#6ce8ff',
    colorSecondary: '#d8f9ff',
    unlockedByDefault: false
  }),

  lightning_arc: Object.freeze({
    id: 'lightning_arc',
    slotIndex: 3,
    element: ELEMENTS.LIGHTNING,
    name: 'Tempest Arc',
    shortName: 'Lightning',
    description:
      'Calls an instantaneous branching voltage bolt from the staff spire, staggering targets and chaining nearby arcs.',
    delivery: 'instant_bolt',
    castClip: 'Cast_Lightning',
    fallbackClip: 'Spell_Cast',
    chargeClip: 'Spell_Charge',
    prepareClip: 'Spell_Prepare',
    releaseClip: 'Spell_Release',
    manaCost: 20,
    chargeManaCost: 30,
    cooldown: 1.25,
    castDuration: 0.50,
    releaseNorm: 0.28,
    chargeable: false,
    minChargeSec: 0.0,
    maxChargeSec: 0.0,
    damage: 32,
    chargedDamageMultiplier: 1.4,
    staggerDamage: 62,
    knockbackSpeed: 3.5,
    projectileSpeed: 64.0,
    projectileRadius: 0.52,
    maxLifetimeSec: 0.35,
    maxRange: 18.5,
    aoeRadius: 1.4,
    chainRadius: 4.5,
    statusEffect: Object.freeze({
      type: 'SHOCK_STUN',
      duration: 0.90,
      cooldownImmunitySec: 2.2
    }),
    colorPrimary: '#8caeff',
    colorSecondary: '#ffffff',
    unlockedByDefault: false
  }),

  arcane_nova: Object.freeze({
    id: 'arcane_nova',
    slotIndex: 4,
    element: ELEMENTS.ARCANE,
    name: 'Astral Surge',
    shortName: 'Arcane',
    description:
      'Projects a rune-ringed astral singularity orb with soft target tracking, strong kinetic knockback, and arcane stagger.',
    delivery: 'projectile',
    castClip: 'Cast_Arcane',
    fallbackClip: 'Spell_Cast',
    chargeClip: 'Spell_Charge',
    prepareClip: 'Spell_Prepare',
    releaseClip: 'Spell_Release',
    manaCost: 15,
    chargeManaCost: 27,
    cooldown: 0.85,
    castDuration: 0.64,
    releaseNorm: 0.36,
    chargeable: true,
    minChargeSec: 0.25,
    maxChargeSec: 1.10,
    damage: 32,
    chargedDamageMultiplier: 1.85,
    staggerDamage: 58,
    knockbackSpeed: 8.6,
    projectileSpeed: 16.5,
    projectileRadius: 0.44,
    maxLifetimeSec: 2.1,
    maxRange: 28,
    aoeRadius: 2.25,
    chargedAoeRadius: 3.8,
    homingStrength: 0.45,
    statusEffect: Object.freeze({
      type: 'ARCANE_RESONANCE',
      duration: 3.0,
      damageBonusMultiplier: 1.15
    }),
    colorPrimary: '#52efff',
    colorSecondary: '#d178ff',
    unlockedByDefault: true
  })
});

export const SHIELD_ABILITY_DEF = Object.freeze({
  id: 'arcane_shield',
  name: 'Aegis of the Sanctum',
  description:
    'Summons a rotating runic barrier around Kaelen that absorbs 80% of incoming damage for 3.5 seconds.',
  activateClip: 'Shield_Activate',
  reactClip: 'Shield_React',
  fallbackClip: 'Spell_Prepare',
  manaCost: 20,
  durationSec: 3.5,
  cooldownSec: 5.0,
  maxAbsorbHp: 65,
  mitigationRatio: 0.80,
  colorPrimary: '#4be8ff',
  colorSecondary: '#ffcf6e'
});

export const ENHANCED_DODGE_DEF = Object.freeze({
  id: 'astral_step_dodge',
  name: 'Astral Step',
  manaCost: 8,
  cooldownSec: 1.8,
  durationSec: 0.48,
  impulseSpeed: 9.8
});

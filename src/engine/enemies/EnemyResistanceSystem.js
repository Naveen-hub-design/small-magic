/**
 * Data-driven elemental & physical damage resistance evaluator.
 * Formula:
 *   clampedMult = clamp(profile[element] ?? 1.0, MIN_MULTIPLIER (0.25), MAX_MULTIPLIER (2.0))
 *   finalDamage = max(1, round(rawDamage * clampedMult))   (for positive rawDamage)
 * Applied in one canonical DamageReceiver evaluation pass so modifiers never double-stack.
 */

export const MIN_RESIST_MULTIPLIER = 0.25;
export const MAX_RESIST_MULTIPLIER = 2.0;

export const ELEMENT_TYPES = Object.freeze(['fire', 'ice', 'lightning', 'arcane', 'physical']);

export class EnemyResistanceSystem {
  static clampMultiplier(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return 1.0;
    return Math.max(MIN_RESIST_MULTIPLIER, Math.min(MAX_RESIST_MULTIPLIER, num));
  }

  /**
   * Computes scalar damage modifier and weakness/resistance classification.
   *
   * @param {Record<string, number> | null} resistanceProfile
   * @param {string} [element='physical']
   */
  static evaluateModifier(resistanceProfile, element = 'physical') {
    const el = ELEMENT_TYPES.includes(element) ? element : 'physical';
    const raw = resistanceProfile && el in resistanceProfile ? resistanceProfile[el] : 1.0;
    const multiplier = EnemyResistanceSystem.clampMultiplier(raw);

    let relation = 'neutral';
    if (multiplier >= 1.2) relation = 'weak';
    else if (multiplier <= 0.78) relation = 'resist';

    const pct = Math.round((multiplier - 1.0) * 100);
    const label =
      relation === 'weak'
        ? `WEAKNESS (+${pct}%)`
        : relation === 'resist'
          ? `RESIST (${pct}%)`
          : '';

    const color =
      relation === 'weak'
        ? '#ffd166'
        : relation === 'resist'
          ? '#8ca8c7'
          : '#eef6ff';

    return {
      element: el,
      multiplier,
      relation,
      label,
      color
    };
  }

  /**
   * Applies elemental resistance cleanly once, preventing zero/NaN/negative damage corruption.
   */
  static resolveDamage(rawDamage, element = 'physical', resistanceProfile = null) {
    const cleanRaw = Number(rawDamage);
    if (!Number.isFinite(cleanRaw) || cleanRaw <= 0) {
      return {
        finalDamage: 0,
        rawDamage: 0,
        multiplier: 1.0,
        relation: 'neutral',
        label: '',
        color: '#eef6ff',
        element
      };
    }

    const mod = EnemyResistanceSystem.evaluateModifier(resistanceProfile, element);
    const finalDamage = Math.max(1, Math.round(cleanRaw * mod.multiplier));
    return {
      finalDamage,
      rawDamage: cleanRaw,
      ...mod
    };
  }
}

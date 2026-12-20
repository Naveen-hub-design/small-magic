import { HealthComponent } from '../combat/HealthComponent.js';
import { EnemyResistanceSystem } from './EnemyResistanceSystem.js';

/**
 * Enemy health adapter built on core HealthComponent, enforcing single-pass
 * elemental/physical resistance evaluation and active defensive guard mitigation.
 */
export class EnemyHealth extends HealthComponent {
  /**
   * @param {{
   *   maxHp?: number,
   *   staggerThreshold?: number,
   *   staggerDecayPerSec?: number,
   *   invulnerabilityCooldown?: number,
   *   resistances?: Record<string, number> | null,
   *   defendMitigation?: number,
   *   onDamage?: (info: any) => void,
   *   onStagger?: (info: any) => void,
   *   onDeath?: (info: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    super(options);
    this.resistances = options.resistances ? { ...options.resistances } : {};
    this.defendMitigation = Math.max(0, Math.min(0.85, options.defendMitigation ?? 0));
    this.defending = false;
    this.lastDamageElement = 'physical';
    this.lastResistanceRelation = 'neutral';
    this.lastDamageMultiplier = 1.0;
  }

  setResistances(profile = {}) {
    this.resistances = { ...profile };
  }

  setDefending(flag) {
    this.defending = Boolean(flag);
  }

  /**
   * Applies incoming raw damage once through resistance + active guard mitigation.
   */
  applyElementalDamage(rawAmount, element = 'physical', opts = {}) {
    if (!this.alive) {
      return { applied: false, reason: 'dead', damage: 0 };
    }

    const resEval = EnemyResistanceSystem.resolveDamage(rawAmount, element, this.resistances);
    let effectiveDamage = resEval.finalDamage;
    let guarded = false;

    if (this.defending && effectiveDamage > 0 && opts.bypassGuard !== true) {
      effectiveDamage = Math.max(1, Math.round(effectiveDamage * (1 - this.defendMitigation)));
      guarded = true;
    }

    const effectiveStagger = guarded
      ? Math.round((opts.staggerDamage ?? 20) * 0.35)
      : Math.round((opts.staggerDamage ?? 20) * (resEval.relation === 'weak' ? 1.2 : 1.0));

    this.lastDamageElement = resEval.element;
    this.lastResistanceRelation = resEval.relation;
    this.lastDamageMultiplier = resEval.multiplier;

    const healthRes = this.applyDamage(effectiveDamage, {
      ...opts,
      staggerDamage: effectiveStagger
    });

    return {
      ...healthRes,
      element: resEval.element,
      multiplier: resEval.multiplier,
      relation: resEval.relation,
      feedbackLabel: resEval.label,
      feedbackColor: resEval.color,
      guarded
    };
  }
}

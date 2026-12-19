/**
 * Tracks elemental spell upgrades (Rank 1 -> Rank 3), scaling damage and AoE bonus
 * cleanly without altering base animation cadence or simulation cooldown laws.
 */
export class SpellUpgradeManager {
  /**
   * @param {{
   *   maxRank?: number,
   *   upgradeCostShard?: number,
   *   onUpgrade?: (payload: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.maxRank = options.maxRank ?? 3;
    this.upgradeCostShard = options.upgradeCostShard ?? 1;
    this.onUpgrade = options.onUpgrade ?? null;
    /** @type {Map<string, number>} */
    this.ranks = new Map();
  }

  getRank(spellId) {
    return this.ranks.get(spellId) ?? 1;
  }

  getDamageMultiplier(spellId) {
    const rank = this.getRank(spellId);
    return 1 + (rank - 1) * 0.22;
  }

  getAoeMultiplier(spellId) {
    const rank = this.getRank(spellId);
    return 1 + (rank - 1) * 0.14;
  }

  upgradeSpell(spellId, inventory = null) {
    const current = this.getRank(spellId);
    if (current >= this.maxRank) {
      return { upgraded: false, reason: 'max_rank', rank: current };
    }
    if (inventory) {
      if (!inventory.hasItem('astral_shard', this.upgradeCostShard)) {
        return { upgraded: false, reason: 'missing_astral_shard', rank: current };
      }
      inventory.removeItem('astral_shard', this.upgradeCostShard);
    }
    const nextRank = current + 1;
    this.ranks.set(spellId, nextRank);
    const info = { upgraded: true, spellId, rank: nextRank, damageMultiplier: this.getDamageMultiplier(spellId) };
    this.onUpgrade?.(info);
    return info;
  }

  exportState() {
    const out = {};
    for (const [id, r] of this.ranks.entries()) {
      out[id] = r;
    }
    return out;
  }

  importState(saved = {}) {
    this.ranks.clear();
    if (!saved || typeof saved !== 'object') return;
    for (const [id, r] of Object.entries(saved)) {
      const clean = Math.floor(Number(r));
      if (Number.isFinite(clean) && clean >= 1) {
        this.ranks.set(id, Math.min(this.maxRank, clean));
      }
    }
  }

  reset() {
    this.ranks.clear();
  }
}

/**
 * Distributes quest completion rewards cleanly into InventoryManager & player health without duplicate grants.
 */
export class QuestRewardSystem {
  /**
   * @param {{
   *   inventory?: import('../inventory/InventoryManager.js').InventoryManager | null,
   *   questEvents?: import('./QuestEvents.js').QuestEvents | null
   * }} [options]
   */
  constructor(options = {}) {
    this.inventory = options.inventory ?? null;
    this.questEvents = options.questEvents ?? null;
    /** @type {Set<string>} */
    this.grantedQuests = new Set();
  }

  grantRewards(questId, rewards, context = {}) {
    if (!questId || !rewards || this.grantedQuests.has(questId)) {
      return { granted: false, items: [], healed: 0, title: null };
    }

    const grantedItems = [];
    const inv = context.inventory ?? this.inventory;
    if (inv && Array.isArray(rewards.items)) {
      for (const spec of rewards.items) {
        const res = inv.addItem(spec.itemId, spec.quantity ?? 1);
        if (res.added > 0) {
          grantedItems.push({ itemId: spec.itemId, quantity: res.added });
        }
      }
    }

    let healed = 0;
    if (rewards.healRatio && context.hero?.health) {
      const hpDiff = Math.max(
        0,
        Math.round(context.hero.health.maxHp * rewards.healRatio) - context.hero.health.currentHp
      );
      if (hpDiff > 0) {
        healed = context.hero.health.heal(hpDiff);
      }
    }

    this.grantedQuests.add(questId);
    const payload = {
      granted: true,
      questId,
      items: grantedItems,
      healed,
      title: rewards.title ?? null
    };
    this.questEvents?.emit('reward_granted', payload);
    return payload;
  }

  exportState() {
    return Array.from(this.grantedQuests);
  }

  importState(grantedIds = []) {
    this.grantedQuests.clear();
    if (!Array.isArray(grantedIds)) return;
    for (const id of grantedIds) {
      if (typeof id === 'string') this.grantedQuests.add(id);
    }
  }
}

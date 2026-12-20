import { ASTRAL_WARDEN_BOSS_DEF } from './BossDefinition.js';

/**
 * Grants persistent victory rewards upon conquering a Boss while guaranteeing strict
 * deduplication across death replays, encounter resets, and browser save reloads.
 */
export class BossRewardHandler {
  /**
   * @param {{
   *   inventory?: import('../inventory/InventoryManager.js').InventoryManager | null,
   *   questManager?: import('../quests/QuestManager.js').QuestManager | null,
   *   questRewardSystem?: import('../quests/QuestRewardSystem.js').QuestRewardSystem | null,
   *   onRewardGranted?: (info: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.inventory = options.inventory ?? null;
    this.questManager = options.questManager ?? null;
    this.questRewardSystem = options.questRewardSystem ?? null;
    this.onRewardGranted = options.onRewardGranted ?? null;

    /** @type {Set<string>} */
    this.defeatedBossIds = new Set();
    /** @type {Set<string>} */
    this.claimedBossRewards = new Set();
  }

  hasDefeated(bossId) {
    return this.defeatedBossIds.has(bossId);
  }

  hasClaimedReward(bossId) {
    return this.claimedBossRewards.has(bossId);
  }

  /**
   * Marks the boss as defeated and grants unique rewards once and only once per profile save.
   */
  grantBossVictoryRewards(bossId = ASTRAL_WARDEN_BOSS_DEF.id, rewards = ASTRAL_WARDEN_BOSS_DEF.rewards) {
    if (!bossId) return { granted: false, reason: 'invalid_boss_id', items: [] };

    this.defeatedBossIds.add(bossId);

    // Notify quest manager so quest completion & UI objectives advance even on repeat victory checks
    this.questManager?.notifyEvent?.({ type: 'boss_defeated', bossId });

    if (this.claimedBossRewards.has(bossId)) {
      return { granted: false, reason: 'already_claimed', bossId, items: [] };
    }

    this.claimedBossRewards.add(bossId);
    const grantedItems = [];

    for (const itemSpec of rewards?.items || []) {
      if (!itemSpec?.itemId) continue;
      if (this.inventory) {
        const res = this.inventory.addItem(itemSpec.itemId, itemSpec.count ?? 1);
        if (res?.added > 0) {
          grantedItems.push({ itemId: itemSpec.itemId, count: res.added });
        }
      } else {
        grantedItems.push({ itemId: itemSpec.itemId, count: itemSpec.count ?? 1 });
      }
    }

    const summary = {
      granted: true,
      bossId,
      items: grantedItems
    };
    this.onRewardGranted?.(summary);
    return summary;
  }

  exportState() {
    return {
      defeatedBossIds: Array.from(this.defeatedBossIds),
      claimedBossRewards: Array.from(this.claimedBossRewards)
    };
  }

  importState(data) {
    this.defeatedBossIds = new Set(Array.isArray(data?.defeatedBossIds) ? data.defeatedBossIds : []);
    this.claimedBossRewards = new Set(
      Array.isArray(data?.claimedBossRewards) ? data.claimedBossRewards : []
    );
  }

  resetSession() {
    this.defeatedBossIds.clear();
    this.claimedBossRewards.clear();
  }
}

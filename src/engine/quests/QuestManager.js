import { QUEST_DEFINITIONS, cloneQuestDefinition } from './QuestDefinition.js';
import { ObjectiveTracker } from './ObjectiveTracker.js';
import { QuestEvents } from './QuestEvents.js';
import { QuestRewardSystem } from './QuestRewardSystem.js';

/**
 * Lightweight, persistent Quest & Objective coordinator supporting required & optional
 * objectives, reward distribution, UI notification banners, and save/load state restoration.
 */
export class QuestManager {
  /**
   * @param {{
   *   definitions?: Record<string, any>,
   *   inventory?: import('../inventory/InventoryManager.js').InventoryManager | null,
   *   events?: QuestEvents,
   *   rewardSystem?: QuestRewardSystem,
   *   getRewardContext?: () => Record<string, any>
   * }} [options]
   */
  constructor(options = {}) {
    this.definitions = options.definitions ?? QUEST_DEFINITIONS;
    this.events = options.events ?? new QuestEvents();
    this.rewardSystem =
      options.rewardSystem ??
      new QuestRewardSystem({
        inventory: options.inventory ?? null,
        questEvents: this.events
      });
    this.getRewardContext = options.getRewardContext ?? (() => ({}));

    /** @type {Map<string, any>} */
    this.quests = new Map();
    this.activeQuestId = null;
    this.notifications = [];
  }

  _pushNotification(title, subtitle = '', kind = 'quest') {
    const entry = { title, subtitle, kind, at: performance.now() };
    this.notifications.push(entry);
    if (this.notifications.length > 20) this.notifications.shift();
    return entry;
  }

  activateQuest(questId, { silent = false } = {}) {
    const existing = this.quests.get(questId);
    if (existing) {
      this.activeQuestId = questId;
      return existing;
    }

    const cloned =
      this.definitions === QUEST_DEFINITIONS
        ? cloneQuestDefinition(questId)
        : this.definitions[questId]
          ? JSON.parse(JSON.stringify(this.definitions[questId]))
          : null;
    if (!cloned) return null;

    const tracker = new ObjectiveTracker(cloned.objectives);
    const state = {
      id: cloned.id,
      title: cloned.title,
      description: cloned.description,
      rewards: cloned.rewards,
      tracker,
      status: 'active', // 'active' | 'completed'
      completedAt: null
    };
    this.quests.set(questId, state);
    this.activeQuestId = questId;

    if (!silent) {
      this._pushNotification(`Quest Started: ${state.title}`, state.description, 'started');
      this.events.emit('quest_activated', { questId, title: state.title });
    }
    return state;
  }

  _processEvent(type, targetId, amount = 1) {
    const touched = [];
    for (const q of this.quests.values()) {
      const updatedObjs = q.tracker.recordEvent(type, targetId, amount);
      if (updatedObjs.length === 0) continue;

      for (const obj of updatedObjs) {
        this.events.emit('objective_updated', { questId: q.id, objective: obj });
        if (obj.completed) {
          this._pushNotification(
            obj.optional ? 'Bonus Objective Complete' : 'Objective Complete',
            obj.title,
            'objective'
          );
          this.events.emit('objective_completed', { questId: q.id, objective: obj });
        }
      }

      if (q.status === 'active' && q.tracker.areRequiredCompleted()) {
        q.status = 'completed';
        q.completedAt = performance.now();
        const rewardRes = this.rewardSystem.grantRewards(q.id, q.rewards, this.getRewardContext());
        this._pushNotification(
          `Quest Completed: ${q.title}`,
          rewardRes.title ? `Earned Title: ${rewardRes.title}` : 'Rewards claimed',
          'completed'
        );
        this.events.emit('quest_completed', {
          questId: q.id,
          title: q.title,
          rewards: rewardRes
        });
      }

      touched.push(q.id);
    }
    return touched;
  }

  notifyDiscovery(locationId) {
    return this._processEvent('discover', locationId, 1);
  }

  notifyInteraction(interactableId) {
    return this._processEvent('interact', interactableId, 1);
  }

  notifyItemCollected(itemId, quantity = 1) {
    return this._processEvent('collect', itemId, quantity);
  }

  notifyEnemyDefeated(enemyId) {
    return this._processEvent('defeat', enemyId, 1);
  }

  notifyCustomEvent(type, targetId, amount = 1) {
    return this._processEvent(type, targetId, amount);
  }

  notifyEvent(evt) {
    if (!evt || typeof evt !== 'object') return [];
    if (evt.type === 'encounter_completed' && evt.encounterId) {
      return this._processEvent('encounter', evt.encounterId, 1);
    }
    if (evt.type === 'boss_defeated' && evt.bossId) {
      return this._processEvent('boss', evt.bossId, 1);
    }
    if (evt.targetId) {
      return this._processEvent(evt.type, evt.targetId, evt.amount ?? 1);
    }
    return [];
  }

  getQuestView(questId) {
    const q = this.quests.get(questId);
    if (!q) return null;
    const summary = q.tracker.getSummary();
    return {
      id: q.id,
      title: q.title,
      description: q.description,
      status: q.status,
      ...summary
    };
  }

  getActiveQuestView() {
    const q = this.quests.get(this.activeQuestId) ?? Array.from(this.quests.values())[0] ?? null;
    if (!q) return null;
    const summary = q.tracker.getSummary();
    return {
      id: q.id,
      title: q.title,
      description: q.description,
      status: q.status,
      ...summary
    };
  }

  consumeLatestNotification() {
    return this.notifications.shift() ?? null;
  }

  exportState() {
    const questStates = {};
    for (const [id, q] of this.quests.entries()) {
      questStates[id] = {
        status: q.status,
        objectives: q.tracker.exportState()
      };
    }
    return {
      activeQuestId: this.activeQuestId,
      quests: questStates,
      grantedRewards: this.rewardSystem.exportState()
    };
  }

  importState(saved = {}) {
    if (!saved || typeof saved !== 'object') return false;
    this.quests.clear();
    this.notifications = [];

    if (Array.isArray(saved.grantedRewards)) {
      this.rewardSystem.importState(saved.grantedRewards);
    }

    if (saved.quests && typeof saved.quests === 'object') {
      for (const [id, qState] of Object.entries(saved.quests)) {
        const q = this.activateQuest(id, { silent: true });
        if (!q || !qState) continue;
        q.tracker.importState(qState.objectives);
        q.status = qState.status === 'completed' || q.tracker.areRequiredCompleted() ? 'completed' : 'active';
      }
    }

    if (typeof saved.activeQuestId === 'string' && this.quests.has(saved.activeQuestId)) {
      this.activeQuestId = saved.activeQuestId;
    } else {
      this.activeQuestId = Array.from(this.quests.keys())[0] ?? null;
    }

    this.events.emit('state_restored', { activeQuestId: this.activeQuestId });
    return true;
  }

  reset(autoQuestId = 'sanctum_awakening') {
    this.quests.clear();
    this.rewardSystem.importState([]);
    this.notifications = [];
    this.activeQuestId = null;
    if (autoQuestId && this.definitions[autoQuestId]) {
      this.activateQuest(autoQuestId, { silent: true });
    }
  }

  dispose() {
    this.quests.clear();
    this.events.clear();
    this.notifications = [];
  }
}

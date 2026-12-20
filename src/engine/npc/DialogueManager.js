import { DIALOGUE_TREES, LORE_FRAGMENTS } from './DialogueDefinition.js';

/**
 * Stateful branching Dialogue Manager evaluating quest/region/flag/inventory conditions,
 * preventing duplicate one-time choices, recording dialogue history, and leaving input safe on close.
 */
export class DialogueManager {
  /**
   * @param {{
   *   worldState: import('../world/WorldStateManager.js').WorldStateManager,
   *   questManager?: import('../quests/QuestManager.js').QuestManager | null,
   *   inventoryManager?: import('../inventory/InventoryManager.js').InventoryManager | null,
   *   bossRewards?: any,
   *   onNotify?: (msg: string, duration?: number) => void,
   *   onDialogueStateChange?: (state: any) => void,
   *   onClose?: () => void
   * }} options
   */
  constructor(options) {
    this.worldState = options.worldState;
    this.questManager = options.questManager ?? null;
    this.inventoryManager = options.inventoryManager ?? null;
    this.bossRewards = options.bossRewards ?? null;
    this.onNotify = options.onNotify ?? null;
    this.onDialogueStateChange = options.onDialogueStateChange ?? null;
    this.onClose = options.onClose ?? null;

    this.activeSession = null;
    this._lastInteractAtMs = 0;
  }

  isActive() {
    return Boolean(this.activeSession);
  }

  startDialogue(npcId, { nowMs = Date.now(), speakerTitle = null } = {}) {
    // Guard against rapid double-trigger within 250ms from a single key press
    if (nowMs - this._lastInteractAtMs < 250 && this.activeSession?.npcId === npcId) {
      return this.getSnapshot();
    }
    this._lastInteractAtMs = nowMs;

    const tree = DIALOGUE_TREES[npcId];
    if (!tree) return null;

    const entryNode = tree.nodes[tree.entryNodeId];
    if (!entryNode) return null;

    this.activeSession = {
      npcId,
      speakerTitle: speakerTitle ?? entryNode.speaker,
      currentNodeId: entryNode.id,
      tree
    };

    const snap = this.getSnapshot();
    this.onDialogueStateChange?.(snap);
    return snap;
  }

  evaluateCondition(cond, npcId) {
    if (!cond || typeof cond !== 'object') return true;
    const npcState = this.worldState.getNPCDialogueState(npcId);

    if (cond.flag && !this.worldState.hasFlag(cond.flag)) {
      return false;
    }
    if (Array.isArray(cond.anyFlags)) {
      const anyMet = cond.anyFlags.some((f) => {
        if (this.worldState.hasFlag(f)) return true;
        if (f === 'warden_defeated' && this.bossRewards?.isDefeated?.('boss_ancient_astral_warden')) {
          return true;
        }
        return false;
      });
      if (!anyMet) return false;
    }
    if (Array.isArray(cond.notAllFlags)) {
      const allDone = cond.notAllFlags.every((f) => this.worldState.hasFlag(f));
      if (allDone) return false;
    }
    if (cond.regionUnlocked && !this.worldState.isRegionUnlocked(cond.regionUnlocked)) {
      return false;
    }
    if (cond.hasItem && !this.inventoryManager?.hasItem?.(cond.hasItem, 1)) {
      return false;
    }
    if (cond.questActive && this.questManager?.getQuestState?.(cond.questActive)?.status !== 'active') {
      return false;
    }
    if (cond.questCompleted && this.questManager?.getQuestState?.(cond.questCompleted)?.status !== 'completed') {
      return false;
    }
    if (Number.isFinite(cond.minChapter) && this.worldState.storyChapter < cond.minChapter) {
      return false;
    }
    if (cond.notVisitedChoiceId && npcState.selectedChoices.includes(cond.notVisitedChoiceId)) {
      return false;
    }
    return true;
  }

  getVisibleChoices(node, npcId) {
    if (!node || !Array.isArray(node.choices)) return [];
    const npcState = this.worldState.getNPCDialogueState(npcId);
    return node.choices.filter((choice) => {
      if (choice.once && npcState.selectedChoices.includes(choice.id)) {
        return false;
      }
      return this.evaluateCondition(choice.condition, npcId);
    });
  }

  applyEffects(effects = []) {
    if (!Array.isArray(effects)) return;
    for (const eff of effects) {
      if (!eff || !eff.type) continue;
      if (eff.type === 'setFlag') {
        this.worldState.setFlag(eff.flag, eff.value ?? true);
      } else if (eff.type === 'unlockRegion') {
        const added = this.worldState.unlockRegion(eff.regionId);
        if (added) {
          this.onNotify?.(`New Region Unlocked: ${eff.regionId.replace(/_/g, ' ').toUpperCase()}`);
        }
      } else if (eff.type === 'advanceChapter') {
        this.worldState.setStoryChapter(eff.chapter);
      } else if (eff.type === 'activateQuest') {
        this.questManager?.activateQuest?.(eff.questId);
      } else if (eff.type === 'notifyObjective') {
        this.questManager?.notifyCustomEvent?.(eff.eventType, eff.targetId, eff.amount ?? 1);
      } else if (eff.type === 'grantItem') {
        this.inventoryManager?.addItem?.(eff.itemId, eff.quantity ?? 1);
      } else if (eff.type === 'grantLore') {
        const added = this.worldState.addLoreFragment(eff.loreId);
        const lore = LORE_FRAGMENTS[eff.loreId];
        if (added && lore) {
          this.onNotify?.(`Lore Discovered: ${lore.title}`);
        }
      }
    }
  }

  selectChoice(choiceIdOrIndex) {
    if (!this.activeSession) return null;
    const { npcId, currentNodeId, tree } = this.activeSession;
    const node = tree.nodes[currentNodeId];
    if (!node) return null;

    const visible = this.getVisibleChoices(node, npcId);
    const choice =
      typeof choiceIdOrIndex === 'number'
        ? visible[choiceIdOrIndex]
        : visible.find((c) => c.id === choiceIdOrIndex);

    if (!choice) return null;

    this.worldState.recordNPCVisit(npcId, currentNodeId, choice.id);
    this.worldState.appendDialogueHistory({
      npcId,
      speaker: node.speaker,
      text: node.text,
      choiceLabel: choice.label
    });

    this.applyEffects(choice.effects);

    if (!choice.nextNodeId) {
      this.closeDialogue();
      return { closed: true, snapshot: null };
    }

    const nextNode = tree.nodes[choice.nextNodeId];
    if (!nextNode) {
      this.closeDialogue();
      return { closed: true, snapshot: null };
    }

    this.activeSession.currentNodeId = nextNode.id;
    const snap = this.getSnapshot();
    this.onDialogueStateChange?.(snap);
    return { closed: false, snapshot: snap };
  }

  closeDialogue() {
    if (!this.activeSession) return false;
    this.activeSession = null;
    this.onDialogueStateChange?.(null);
    this.onClose?.();
    return true;
  }

  getSnapshot() {
    if (!this.activeSession) return null;
    const { npcId, currentNodeId, tree } = this.activeSession;
    const node = tree.nodes[currentNodeId];
    if (!node) return null;
    const choices = this.getVisibleChoices(node, npcId);
    return {
      npcId,
      nodeId: node.id,
      speaker: node.speaker,
      text: node.text,
      choices: choices.map((c, idx) => ({
        index: idx,
        id: c.id,
        label: c.label
      }))
    };
  }
}

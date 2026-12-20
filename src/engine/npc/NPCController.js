import * as THREE from 'three';
import { InteractableBase } from '../interaction/InteractableBase.js';

/**
 * Interactive NPC Controller extending InteractableBase for seamless integration with
 * InteractionManager (range/facing/LOS checks, prompts) and DialogueManager.
 */
export class NPCController extends InteractableBase {
  constructor({ definition, npcVisual, dialogueManager, position, onOpenDialogue = null }) {
    super({
      id: definition.id,
      label: definition.name,
      actionLabel: `Talk to ${definition.name.split(',')[0]}`,
      category: 'npc',
      position: position ?? definition.position,
      focusOffsetY: 1.35,
      interactionRadius: 3.5,
      facingCosThreshold: -0.35,
      cooldownSec: 0.35,
      oneShot: false
    });
    this.definition = definition;
    this.visual = npcVisual;
    this.dialogueManager = dialogueManager;
    this.onOpenDialogue = onOpenDialogue;
    this.baseYaw = definition.yaw ?? 0;

    if (this.visual?.root) {
      this.visual.root.rotation.y = this.baseYaw;
      this.root.add(this.visual.root);
    }
  }

  onInteract(context = {}) {
    if (context.playerPosition && this.visual?.root) {
      const dx = context.playerPosition.x - this.position.x;
      const dz = context.playerPosition.z - this.position.z;
      if (dx * dx + dz * dz > 1e-3) {
        this.visual.root.rotation.y = Math.atan2(dx, dz);
      }
    }
    this.visual?.playAnimation?.('Talk', 0.2);
    const snap = this.dialogueManager?.startDialogue?.(this.id, {
      speakerTitle: this.definition.name
    });
    if (snap) {
      this.onOpenDialogue?.(snap);
      return { success: true, dialogueOpened: true, snapshot: snap };
    }
    return { success: false, reason: 'No dialogue available' };
  }

  onDialogueClosed() {
    this.visual?.playAnimation?.('Idle', 0.25);
  }

  update(dtSeconds) {
    super.update(dtSeconds);
    this.visual?.update?.(dtSeconds);
  }

  dispose() {
    this.visual?.dispose?.();
    super.dispose();
  }
}

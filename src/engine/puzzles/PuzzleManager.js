/**
 * Coordinates active regional environmental puzzles, syncing solved progress into
 * WorldStateManager, QuestManager, audio cues, and save persistence cleanly.
 */
export class PuzzleManager {
  constructor(options = {}) {
    this.worldState = options.worldState ?? null;
    this.questManager = options.questManager ?? null;
    this.scene = options.scene ?? null;
    this.physicsWorld = options.physicsWorld ?? null;
    this.physicsFactory = options.physicsFactory ?? null;
    this.interactionManager = options.interactionManager ?? null;
    this.damageSystem = options.damageSystem ?? null;
    this.onNotify = options.onNotify ?? null;
    /** @type {Map<string, any>} */
    this.activePuzzles = new Map();
  }

  registerPuzzle(puzzle) {
    if (!puzzle?.id) return null;
    if (this.activePuzzles.has(puzzle.id)) {
      this.unregisterPuzzle(puzzle.id);
    }
    const savedState = this.worldState?.getPuzzleState?.(puzzle.id);
    if (savedState) {
      puzzle.importState(savedState);
    }

    const origSolved = puzzle.onSolved;
    puzzle.onSolved = (p) => {
      this.worldState?.setPuzzleState?.(p.id, p.exportState());
      this.questManager?.notifyCustomEvent?.('puzzle', p.id, 1);
      origSolved?.(p);
    };

    if (typeof puzzle.onRotate === 'function' || 'onRotate' in puzzle) {
      const origRotate = puzzle.onRotate;
      puzzle.onRotate = (...args) => {
        this.worldState?.setPuzzleState?.(puzzle.id, puzzle.exportState());
        origRotate?.(...args);
      };
    }

    if (typeof puzzle.onElementHit === 'function' || 'onElementHit' in puzzle) {
      const origHit = puzzle.onElementHit;
      puzzle.onElementHit = (info) => {
        this.worldState?.setPuzzleState?.(puzzle.id, puzzle.exportState());
        if (info?.message) this.onNotify?.(info.message);
        origHit?.(info);
      };
    }

    puzzle.attachSystems({
      scene: this.scene,
      physicsWorld: this.physicsWorld,
      physicsFactory: this.physicsFactory,
      interactionManager: this.interactionManager,
      damageSystem: this.damageSystem
    });

    this.activePuzzles.set(puzzle.id, puzzle);
    return puzzle;
  }

  getPuzzle(id) {
    return this.activePuzzles.get(id) ?? null;
  }

  update(dtSeconds) {
    for (const puzzle of this.activePuzzles.values()) {
      puzzle.update?.(dtSeconds);
    }
  }

  unregisterPuzzle(id) {
    const puzzle = this.activePuzzles.get(id);
    if (!puzzle) return;
    this.worldState?.setPuzzleState?.(puzzle.id, puzzle.exportState());
    puzzle.dispose({
      interactionManager: this.interactionManager,
      physicsWorld: this.physicsWorld,
      damageSystem: this.damageSystem
    });
    this.activePuzzles.delete(id);
  }

  clearRegionPuzzles(regionId = null) {
    for (const [id, puzzle] of [...this.activePuzzles.entries()]) {
      if (!regionId || puzzle.regionId === regionId) {
        this.unregisterPuzzle(id);
      }
    }
  }

  dispose() {
    this.clearRegionPuzzles(null);
  }
}

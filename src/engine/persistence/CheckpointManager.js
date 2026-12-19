/**
 * Manages unlocked Sanctuary checkpoints and deterministic player respawn safely
 * without teleporting into invalid geometry or breaking physics capsules.
 */
export class CheckpointManager {
  /**
   * @param {{
   *   defaultSpawn?: { position: [number, number, number], yaw?: number },
   *   sampleSafeY?: (x: number, z: number) => number,
   *   onCheckpointActivated?: (cp: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.defaultSpawn = {
      position: options.defaultSpawn?.position ?? [-1.8, 0.35, 10.2],
      yaw: options.defaultSpawn?.yaw ?? 0
    };
    this.sampleSafeY = options.sampleSafeY ?? null;
    this.onCheckpointActivated = options.onCheckpointActivated ?? null;

    this.activeCheckpointId = null;
    /** @type {Map<string, { id: string, name: string, position: [number, number, number], yaw: number }>} */
    this.unlocked = new Map();
  }

  activateCheckpoint(checkpoint) {
    if (!checkpoint?.id || !Array.isArray(checkpoint.position) || checkpoint.position.length !== 3) {
      return null;
    }
    const cleanPos = [
      Number(checkpoint.position[0]),
      Number(checkpoint.position[1]),
      Number(checkpoint.position[2])
    ];
    if (!cleanPos.every((v) => Number.isFinite(v))) return null;

    const isNew = !this.unlocked.has(checkpoint.id);
    const entry = {
      id: checkpoint.id,
      name: checkpoint.name ?? checkpoint.id,
      position: cleanPos,
      yaw: Number.isFinite(checkpoint.yaw) ? checkpoint.yaw : 0
    };
    this.unlocked.set(entry.id, entry);
    this.activeCheckpointId = entry.id;
    this.onCheckpointActivated?.({ ...entry, isNew });
    return { ...entry, isNew };
  }

  isUnlocked(checkpointId) {
    return this.unlocked.has(checkpointId);
  }

  getActiveCheckpoint() {
    if (!this.activeCheckpointId) return null;
    return this.unlocked.get(this.activeCheckpointId) ?? null;
  }

  getRespawnTransform() {
    const active = this.getActiveCheckpoint();
    const rawPos = active ? active.position : this.defaultSpawn.position;
    const x = rawPos[0];
    const z = rawPos[2];
    const floorY = this.sampleSafeY ? this.sampleSafeY(x, z) : rawPos[1];
    const y = Math.max(rawPos[1], floorY);
    const yaw = active ? active.yaw : this.defaultSpawn.yaw;
    return {
      checkpointId: active?.id ?? null,
      position: [x, y, z],
      yaw
    };
  }

  respawnHero(heroController, hpRatio = 1.0) {
    if (!heroController) return null;
    const spawn = this.getRespawnTransform();
    heroController.resetHealth(hpRatio);
    heroController.setPhysicsEnabled?.(true);
    heroController.setPosition(spawn.position[0], spawn.position[1], spawn.position[2], spawn.yaw);
    return spawn;
  }

  exportState() {
    return {
      activeCheckpointId: this.activeCheckpointId,
      unlockedCheckpoints: Array.from(this.unlocked.values()).map((c) => ({
        id: c.id,
        name: c.name,
        position: [...c.position],
        yaw: c.yaw
      }))
    };
  }

  importState(saved = {}) {
    this.unlocked.clear();
    this.activeCheckpointId = null;
    if (!saved || typeof saved !== 'object') return false;

    if (Array.isArray(saved.unlockedCheckpoints)) {
      for (const cp of saved.unlockedCheckpoints) {
        if (!cp || typeof cp.id !== 'string' || !Array.isArray(cp.position) || cp.position.length !== 3) continue;
        this.unlocked.set(cp.id, {
          id: cp.id,
          name: cp.name ?? cp.id,
          position: [...cp.position],
          yaw: Number.isFinite(cp.yaw) ? cp.yaw : 0
        });
      }
    }

    if (typeof saved.activeCheckpointId === 'string' && this.unlocked.has(saved.activeCheckpointId)) {
      this.activeCheckpointId = saved.activeCheckpointId;
    } else {
      const first = this.unlocked.values().next().value;
      this.activeCheckpointId = first ? first.id : null;
    }
    return true;
  }

  reset() {
    this.unlocked.clear();
    this.activeCheckpointId = null;
  }
}

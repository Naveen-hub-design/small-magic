/**
 * Tracks individual required & optional objective progress counters for an active quest.
 */
export class ObjectiveTracker {
  constructor(objectives = []) {
    this.entries = objectives.map((def) => ({
      id: def.id,
      title: def.title,
      type: def.type,
      targetId: def.targetId,
      targetCount: Math.max(1, def.targetCount ?? 1),
      currentCount: 0,
      optional: Boolean(def.optional),
      completed: false
    }));
  }

  recordEvent(type, targetId, amount = 1) {
    const updated = [];
    for (const obj of this.entries) {
      if (obj.completed) continue;
      if (obj.type !== type || obj.targetId !== targetId) continue;

      const before = obj.currentCount;
      obj.currentCount = Math.min(obj.targetCount, obj.currentCount + Math.max(1, amount));
      if (obj.currentCount !== before || obj.currentCount >= obj.targetCount) {
        if (obj.currentCount >= obj.targetCount) {
          obj.completed = true;
        }
        updated.push({ ...obj });
      }
    }
    return updated;
  }

  areRequiredCompleted() {
    const required = this.entries.filter((o) => !o.optional);
    return required.length > 0 && required.every((o) => o.completed);
  }

  getSummary() {
    const required = this.entries.filter((o) => !o.optional);
    const optional = this.entries.filter((o) => o.optional);
    return {
      requiredCompleted: required.filter((o) => o.completed).length,
      requiredTotal: required.length,
      optionalCompleted: optional.filter((o) => o.completed).length,
      optionalTotal: optional.length,
      objectives: this.entries.map((o) => ({ ...o }))
    };
  }

  exportState() {
    return this.entries.map((o) => ({
      id: o.id,
      currentCount: o.currentCount,
      completed: o.completed
    }));
  }

  importState(savedEntries = []) {
    if (!Array.isArray(savedEntries)) return;
    const byId = new Map();
    for (const item of savedEntries) {
      if (item && typeof item.id === 'string') byId.set(item.id, item);
    }
    for (const obj of this.entries) {
      const saved = byId.get(obj.id);
      if (!saved) continue;
      const count = Number.isFinite(saved.currentCount) ? Math.max(0, Math.floor(saved.currentCount)) : 0;
      obj.currentCount = Math.min(obj.targetCount, count);
      obj.completed = Boolean(saved.completed) || obj.currentCount >= obj.targetCount;
    }
  }
}

/**
 * Tracks discoverable Sanctuary landmarks, hidden alcoves, collectible totals,
 * discovery notifications, and deterministic state persistence.
 */
export class ExplorationManager {
  /**
   * @param {{
   *   onDiscover?: (entry: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.onDiscover = options.onDiscover ?? null;
    /** @type {Map<string, any>} */
    this.locations = new Map();
    /** @type {Set<string>} */
    this.registeredCollectibles = new Set();
    /** @type {Set<string>} */
    this.collectedIds = new Set();
    this.notifications = [];
  }

  registerLocation(loc) {
    if (!loc?.id) throw new Error('Discoverable location requires an id.');
    this.locations.set(loc.id, {
      id: loc.id,
      name: loc.name ?? loc.id,
      description: loc.description ?? '',
      center: loc.center ?? [0, 0, 0],
      radius: loc.radius ?? 4.5,
      hidden: Boolean(loc.hidden),
      category: loc.category ?? 'landmark',
      discovered: Boolean(loc.discovered)
    });
    return this.locations.get(loc.id);
  }

  registerCollectibleId(id) {
    if (id) this.registeredCollectibles.add(id);
  }

  markCollectibleCollected(id) {
    if (!id) return false;
    this.registeredCollectibles.add(id);
    if (this.collectedIds.has(id)) return false;
    this.collectedIds.add(id);
    return true;
  }

  markDiscovered(locationId) {
    const loc = this.locations.get(locationId);
    if (!loc || loc.discovered) return null;
    loc.discovered = true;
    const notice = {
      id: loc.id,
      name: loc.name,
      description: loc.description,
      hidden: loc.hidden,
      category: loc.category,
      at: performance.now()
    };
    this.notifications.push(notice);
    if (this.notifications.length > 16) this.notifications.shift();
    this.onDiscover?.(notice);
    return notice;
  }

  /**
   * Evaluates player world XZ proximity against registered discovery triggers without heap churn.
   */
  update(playerPos) {
    if (!playerPos) return [];
    const triggered = [];
    for (const loc of this.locations.values()) {
      if (loc.discovered) continue;
      const dx = playerPos.x - loc.center[0];
      const dz = playerPos.z - loc.center[2];
      const dy = Math.abs(playerPos.y - (loc.center[1] ?? playerPos.y));
      if (dx * dx + dz * dz <= loc.radius * loc.radius && dy <= 4.5) {
        const notice = this.markDiscovered(loc.id);
        if (notice) triggered.push(notice);
      }
    }
    return triggered;
  }

  getProgress() {
    const locs = Array.from(this.locations.values());
    const discoveredLocations = locs.filter((l) => l.discovered).map((l) => l.id);
    const totalLocations = locs.length;
    const hiddenDiscovered = locs.filter((l) => l.hidden && l.discovered).length;
    const totalHidden = locs.filter((l) => l.hidden).length;
    const collectiblesFound = this.collectedIds.size;
    const totalCollectibles = Math.max(this.registeredCollectibles.size, collectiblesFound);

    const totalItems = totalLocations + totalCollectibles;
    const doneItems = discoveredLocations.length + collectiblesFound;
    const completionPct = totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0;

    return {
      discoveredCount: discoveredLocations.length,
      totalLocations,
      discoveredIds: discoveredLocations,
      hiddenDiscovered,
      totalHidden,
      collectiblesFound,
      totalCollectibles,
      collectedIds: Array.from(this.collectedIds),
      completionPct
    };
  }

  exportState() {
    const prog = this.getProgress();
    return {
      discoveredIds: prog.discoveredIds,
      collectedIds: prog.collectedIds
    };
  }

  importState(saved = {}) {
    const discSet = new Set(Array.isArray(saved.discoveredIds) ? saved.discoveredIds : []);
    for (const loc of this.locations.values()) {
      loc.discovered = discSet.has(loc.id);
    }
    this.collectedIds.clear();
    if (Array.isArray(saved.collectedIds)) {
      for (const cid of saved.collectedIds) {
        if (typeof cid === 'string') {
          this.registeredCollectibles.add(cid);
          this.collectedIds.add(cid);
        }
      }
    }
  }

  reset() {
    for (const loc of this.locations.values()) {
      loc.discovered = false;
    }
    this.collectedIds.clear();
    this.notifications = [];
  }

  dispose() {
    this.locations.clear();
    this.registeredCollectibles.clear();
    this.collectedIds.clear();
    this.notifications = [];
  }
}

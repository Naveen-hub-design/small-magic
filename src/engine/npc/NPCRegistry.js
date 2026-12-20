import { NPC_DEFINITIONS } from './NPCDefinition.js';

/**
 * Registry storing all original NPC definitions indexed by ID and region.
 */
export class NPCRegistry {
  constructor(initialDefs = NPC_DEFINITIONS) {
    this._defs = new Map();
    for (const def of Object.values(initialDefs)) {
      this.register(def);
    }
  }

  register(def) {
    if (!def?.id) return null;
    this._defs.set(def.id, def);
    return def;
  }

  get(id) {
    return this._defs.get(id) ?? null;
  }

  listAll() {
    return [...this._defs.values()];
  }

  listByRegion(regionId) {
    return this.listAll().filter((d) => d.regionId === regionId);
  }
}

export const defaultNPCRegistry = new NPCRegistry();

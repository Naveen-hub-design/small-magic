import { REGION_DEFINITIONS } from './RegionDefinition.js';

/**
 * Central registry of connected world regions & adjacency graph validation.
 */
export class RegionRegistry {
  constructor(initialDefs = REGION_DEFINITIONS) {
    /** @type {Map<string, any>} */
    this._regions = new Map();
    for (const def of Object.values(initialDefs)) {
      this.register(def);
    }
  }

  register(def) {
    if (!def?.id) throw new Error('RegionDefinition requires id');
    this._regions.set(def.id, def);
    return def;
  }

  has(regionId) {
    return this._regions.has(regionId);
  }

  get(regionId) {
    return this._regions.get(regionId) || null;
  }

  listAll() {
    return Array.from(this._regions.values());
  }

  listConnections(regionId) {
    const def = this.get(regionId);
    return def ? [...(def.connections || [])] : [];
  }
}

export const defaultRegionRegistry = new RegionRegistry();

import { ENEMY_DEFINITIONS } from './EnemyDefinition.js';

/**
 * Central catalog resolving archetype definitions cleanly across regular encounters & bosses.
 */
export class EnemyRegistry {
  constructor(initialDefs = ENEMY_DEFINITIONS) {
    /** @type {Map<string, any>} */
    this._defs = new Map();
    for (const def of Object.values(initialDefs)) {
      this.register(def);
    }
  }

  register(def) {
    if (!def?.id) {
      throw new Error('Enemy definition requires an id.');
    }
    this._defs.set(def.id, { ...def });
    return this._defs.get(def.id);
  }

  has(id) {
    return typeof id === 'string' && this._defs.has(id);
  }

  get(id) {
    return this._defs.get(id) ?? null;
  }

  listAll() {
    return Array.from(this._defs.values());
  }

  listStandardArchetypes() {
    return this.listAll().filter((d) => !d.isBoss);
  }
}

export const defaultEnemyRegistry = new EnemyRegistry();

/**
 * Registry indexing interactive objects cleanly by ID and category.
 */
export class InteractionRegistry {
  constructor() {
    /** @type {Map<string, import('./InteractableBase.js').InteractableBase>} */
    this._items = new Map();
  }

  register(interactable) {
    if (!interactable?.id) {
      throw new Error('Interactable must expose a non-empty string id.');
    }
    if (this._items.has(interactable.id)) {
      const prev = this._items.get(interactable.id);
      if (prev && prev !== interactable) {
        prev.dispose?.();
      }
    }
    this._items.set(interactable.id, interactable);
    return interactable;
  }

  unregister(id) {
    const item = this._items.get(id);
    if (!item) return false;
    this._items.delete(id);
    return true;
  }

  get(id) {
    return this._items.get(id) ?? null;
  }

  getAll() {
    return Array.from(this._items.values());
  }

  getByCategory(category) {
    return this.getAll().filter((item) => item.category === category);
  }

  exportStates() {
    const out = {};
    for (const item of this._items.values()) {
      out[item.id] = item.exportState();
    }
    return out;
  }

  importStates(stateMap = {}) {
    if (!stateMap || typeof stateMap !== 'object') return;
    for (const [id, state] of Object.entries(stateMap)) {
      const item = this._items.get(id);
      if (item) {
        item.importState(state);
      }
    }
  }

  clear({ dispose = true } = {}) {
    if (dispose) {
      for (const item of this._items.values()) {
        item.dispose?.();
      }
    }
    this._items.clear();
  }
}

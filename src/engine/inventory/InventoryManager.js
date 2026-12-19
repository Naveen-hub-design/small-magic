import { ItemRegistry } from './ItemRegistry.js';

/**
 * Validated, capacity-enforced, stackable Inventory manager supporting usable items,
 * duplicate/invalid entry prevention, listeners, and JSON save/load sanitization.
 */
export class InventoryManager {
  /**
   * @param {{
   *   capacity?: number,
   *   registry?: ItemRegistry,
   *   onChange?: (summary: any) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.capacity = Math.max(1, Math.floor(options.capacity ?? 12));
    this.registry = options.registry ?? new ItemRegistry();
    this.onChange = options.onChange ?? null;
    /** @type {Array<{ itemId: string, quantity: number }>} */
    this.slots = [];
    this._listeners = new Set();
  }

  onUpdate(callback) {
    this._listeners.add(callback);
    return () => this._listeners.delete(callback);
  }

  _notify() {
    const snap = this.getSnapshot();
    this.onChange?.(snap);
    for (const cb of this._listeners) {
      cb(snap);
    }
  }

  addItem(itemId, quantity = 1) {
    const def = this.registry.get(itemId);
    if (!def) {
      return { ok: false, reason: 'invalid_item', added: 0, overflow: Number(quantity) || 0 };
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) {
      return { ok: false, reason: 'invalid_quantity', added: 0, overflow: 0 };
    }

    let remaining = qty;
    let added = 0;

    // 1. Fill existing compatible stacks first
    if (def.stackable) {
      for (const slot of this.slots) {
        if (slot.itemId !== def.id || slot.quantity >= def.maxStack) continue;
        const room = def.maxStack - slot.quantity;
        const take = Math.min(room, remaining);
        slot.quantity += take;
        added += take;
        remaining -= take;
        if (remaining <= 0) break;
      }
    }

    // 2. Allocate new slots within capacity limit
    while (remaining > 0 && this.slots.length < this.capacity) {
      const capPerSlot = def.stackable ? def.maxStack : 1;
      const take = Math.min(capPerSlot, remaining);
      this.slots.push({ itemId: def.id, quantity: take });
      added += take;
      remaining -= take;
    }

    if (added > 0) {
      this._notify();
    }

    return {
      ok: added > 0 && remaining === 0,
      partial: added > 0 && remaining > 0,
      reason: remaining > 0 ? (added === 0 ? 'inventory_full' : 'partial_capacity') : '',
      added,
      overflow: remaining
    };
  }

  removeItem(itemId, quantity = 1) {
    if (!this.registry.has(itemId)) {
      return { ok: false, removed: 0, reason: 'invalid_item' };
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) {
      return { ok: false, removed: 0, reason: 'invalid_quantity' };
    }
    if (this.getItemCount(itemId) < qty) {
      return { ok: false, removed: 0, reason: 'insufficient_items' };
    }

    let remaining = qty;
    for (let i = this.slots.length - 1; i >= 0 && remaining > 0; i -= 1) {
      const slot = this.slots[i];
      if (slot.itemId !== itemId) continue;
      const take = Math.min(slot.quantity, remaining);
      slot.quantity -= take;
      remaining -= take;
      if (slot.quantity <= 0) {
        this.slots.splice(i, 1);
      }
    }

    this._notify();
    return { ok: true, removed: qty, reason: '' };
  }

  getItemCount(itemId) {
    let total = 0;
    for (const slot of this.slots) {
      if (slot.itemId === itemId) total += slot.quantity;
    }
    return total;
  }

  hasItem(itemId, minQty = 1) {
    return this.getItemCount(itemId) >= Math.max(1, minQty);
  }

  useItem(itemId, context = {}) {
    const def = this.registry.get(itemId);
    if (!def) return { used: false, reason: 'invalid_item' };
    if (!def.usable) return { used: false, reason: 'not_usable' };
    if (!this.hasItem(itemId, 1)) return { used: false, reason: 'missing_item' };

    if (def.effect?.type === 'heal') {
      const heroHealth = context.hero?.health;
      if (!heroHealth || !heroHealth.alive) {
        return { used: false, reason: 'no_valid_target' };
      }
      if (heroHealth.currentHp >= heroHealth.maxHp) {
        return { used: false, reason: 'already_full_health' };
      }
      const healed = heroHealth.heal(def.effect.amount);
      if (healed <= 0) return { used: false, reason: 'no_effect' };
      this.removeItem(itemId, 1);
      return { used: true, itemId, effect: 'heal', healed, message: `Used ${def.name} (+${healed} HP)` };
    }

    return { used: false, reason: 'unsupported_effect' };
  }

  getSnapshot() {
    const detailedSlots = this.slots.map((slot, index) => {
      const def = this.registry.get(slot.itemId);
      return {
        slotIndex: index,
        itemId: slot.itemId,
        quantity: slot.quantity,
        name: def?.name ?? slot.itemId,
        description: def?.description ?? '',
        category: def?.category ?? 'material',
        usable: Boolean(def?.usable),
        stackable: Boolean(def?.stackable),
        maxStack: def?.maxStack ?? 1,
        badgeColor: def?.badgeColor ?? '#4be4ff'
      };
    });

    return {
      capacity: this.capacity,
      usedSlots: this.slots.length,
      totalItems: this.slots.reduce((acc, s) => acc + s.quantity, 0),
      slots: detailedSlots
    };
  }

  exportState() {
    return {
      capacity: this.capacity,
      slots: this.slots.map((s) => ({ itemId: s.itemId, quantity: s.quantity }))
    };
  }

  /**
   * Restores inventory cleanly, ignoring corrupt, negative, unregistered, or over-capacity entries.
   */
  importState(saved = {}) {
    this.slots = [];
    if (!saved || !Array.isArray(saved.slots)) {
      this._notify();
      return false;
    }

    for (const raw of saved.slots) {
      if (!raw || typeof raw.itemId !== 'string') continue;
      if (!this.registry.has(raw.itemId)) continue;
      const qty = Math.floor(Number(raw.quantity));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      // Add through validated path so stacking and slot bounds are always enforced
      this.addItem(raw.itemId, qty);
    }
    this._notify();
    return true;
  }

  clear() {
    this.slots = [];
    this._notify();
  }

  dispose() {
    this.slots = [];
    this._listeners.clear();
  }
}

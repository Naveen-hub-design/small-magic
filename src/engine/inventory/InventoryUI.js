/**
 * Modular Inventory Modal UI component showing slot capacity, item badges, descriptions,
 * stack counts, Use actions, and clean event listener cleanup.
 */
export class InventoryUI {
  /**
   * @param {HTMLElement} mountNode
   * @param {{
   *   onUseItem?: (itemId: string) => void,
   *   onClose?: () => void
   * }} [callbacks]
   */
  constructor(mountNode, callbacks = {}) {
    this.mountNode = mountNode;
    this.callbacks = callbacks;
    this.open = false;
    this.root = null;
    this._listeners = [];
    this._build();
  }

  _bind(el, evt, fn) {
    el.addEventListener(evt, fn);
    this._listeners.push({ el, evt, fn });
  }

  _build() {
    const overlay = document.createElement('div');
    overlay.id = 'gp-inventory-modal';
    overlay.className = 'gp-pause-modal';
    overlay.style.display = 'none';
    overlay.innerHTML = `
      <div class="gp-inventory-card">
        <div class="gp-inv-header">
          <div>
            <div class="hud-badge">WARDEN SATCHEL &amp; RELICS</div>
            <h2 style="margin:3px 0 0;font-size:17px">Inventory</h2>
          </div>
          <div style="display:flex;align-items:center;gap:10px">
            <span data-inv="capacity" style="font-size:11px;color:var(--hud-muted)">0 / 12 Slots</span>
            <button id="btn-inv-close" class="hud-btn">Close (I)</button>
          </div>
        </div>
        <div id="gp-inventory-grid" class="gp-inv-grid"></div>
      </div>
    `;
    this.mountNode.appendChild(overlay);
    this.root = overlay;

    const closeBtn = overlay.querySelector('#btn-inv-close');
    if (closeBtn) {
      this._bind(closeBtn, 'click', () => this.callbacks.onClose?.());
    }

    const grid = overlay.querySelector('#gp-inventory-grid');
    if (grid) {
      this._bind(grid, 'click', (e) => {
        const target = e.target?.closest?.('[data-use-item]');
        if (!target) return;
        const itemId = target.getAttribute('data-use-item');
        if (itemId) this.callbacks.onUseItem?.(itemId);
      });
    }

    this._bind(overlay, 'click', (e) => {
      if (e.target === overlay) this.callbacks.onClose?.();
    });
  }

  setOpen(open) {
    this.open = Boolean(open);
    if (this.root) {
      this.root.style.display = this.open ? 'flex' : 'none';
    }
  }

  render(snapshot) {
    if (!this.root || !snapshot) return;
    const capEl = this.root.querySelector('[data-inv="capacity"]');
    if (capEl) {
      capEl.textContent = `${snapshot.usedSlots} / ${snapshot.capacity} Slots · ${snapshot.totalItems} Items`;
    }

    const grid = this.root.querySelector('#gp-inventory-grid');
    if (!grid) return;

    if (!snapshot.slots || snapshot.slots.length === 0) {
      grid.innerHTML = `<div class="gp-inv-empty">Satchel is empty. Explore the Sanctum to collect Astral Shards, potions, and relics.</div>`;
      return;
    }

    grid.innerHTML = '';
    for (const slot of snapshot.slots) {
      const card = document.createElement('div');
      card.className = 'gp-inv-slot';
      card.innerHTML = `
        <div class="gp-inv-slot-top">
          <span class="gp-inv-dot" style="background:${slot.badgeColor};box-shadow:0 0 8px ${slot.badgeColor}"></span>
          <span class="gp-inv-name">${slot.name}</span>
          <span class="gp-inv-qty">x${slot.quantity}</span>
        </div>
        <div class="gp-inv-cat">${slot.category.toUpperCase()}</div>
        <div class="gp-inv-desc">${slot.description}</div>
      `;
      if (slot.usable) {
        const useBtn = document.createElement('button');
        useBtn.className = 'hud-btn hud-btn-accent';
        useBtn.style.marginTop = '6px';
        useBtn.style.width = '100%';
        useBtn.setAttribute('data-use-item', slot.itemId);
        useBtn.textContent = 'Use Item';
        card.appendChild(useBtn);
      }
      grid.appendChild(card);
    }
  }

  dispose() {
    for (const { el, evt, fn } of this._listeners) {
      el.removeEventListener(evt, fn);
    }
    this._listeners = [];
    this.root?.remove();
    this.root = null;
  }
}

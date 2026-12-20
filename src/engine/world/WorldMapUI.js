/**
 * Interactive Fantasy World Map UI overlay displaying all 4 connected regions,
 * path connectivity, discovery/lock states, unlock prerequisites, quest markers,
 * and click-to-fast-travel support for unlocked regions.
 */
export class WorldMapUI {
  constructor(options = {}) {
    this.element = options.element ?? null;
    this.onTravelTo = options.onTravelTo ?? null;
    this.onClose = options.onClose ?? null;
    this.isOpen = false;
    this._snapshot = null;
    this._selectedRegionId = null;
  }

  attach(el) {
    this.element = el;
    if (this.element && !this.element.innerHTML.trim()) {
      this.element.innerHTML = `
        <div class="m8-modal-header">
          <div>
            <div class="m8-modal-title">REALM ATLAS · WORLD MAP</div>
            <div class="m8-modal-sub" id="worldmap-chapter-line">Chapter I</div>
          </div>
          <div class="m8-map-stats" id="worldmap-stats"></div>
          <button type="button" class="m8-close-btn" id="worldmap-close-btn">U / Esc · Close</button>
        </div>
        <div class="worldmap-body">
          <div class="worldmap-canvas" id="worldmap-canvas"></div>
          <div class="worldmap-inspector" id="worldmap-inspector"></div>
        </div>
      `;
    }
    this.element?.querySelector('#worldmap-close-btn')?.addEventListener('click', () => {
      this.close();
    });
    this.setVisible(false);
  }

  open(snapshot) {
    this._snapshot = snapshot;
    if (!this._selectedRegionId && snapshot?.currentRegionId) {
      this._selectedRegionId = snapshot.currentRegionId;
    }
    this.setVisible(true);
    this.render(snapshot);
  }

  close() {
    if (!this.isOpen) return false;
    this.setVisible(false);
    this.onClose?.();
    return true;
  }

  setVisible(visible) {
    this.isOpen = Boolean(visible);
    if (!this.element) return;
    this.element.style.display = this.isOpen ? 'flex' : 'none';
    this.element.setAttribute('aria-hidden', this.isOpen ? 'false' : 'true');
  }

  render(snapshot) {
    this._snapshot = snapshot;
    if (!this.element || !snapshot || !this.isOpen) return;

    const chLine = this.element.querySelector('#worldmap-chapter-line');
    const statsEl = this.element.querySelector('#worldmap-stats');
    const canvasEl = this.element.querySelector('#worldmap-canvas');
    const inspEl = this.element.querySelector('#worldmap-inspector');

    if (chLine) chLine.textContent = snapshot.storyChapterTitle || `Chapter ${snapshot.storyChapter}`;
    if (statsEl) {
      statsEl.textContent = `Regions Unlocked: ${snapshot.unlockedCount}/${snapshot.totalRegions} · Discovered: ${snapshot.discoveredCount}/${snapshot.totalRegions} · Lore: ${snapshot.loreCount}`;
    }

    if (canvasEl) {
      const svgLines = (snapshot.edges || [])
        .map((e) => {
          const stroke = e.passable ? '#62f2ff' : 'rgba(180,190,220,0.28)';
          const dash = e.passable ? '' : 'stroke-dasharray="6 5"';
          return `<line x1="${(e.fromCoords.x * 100).toFixed(1)}%" y1="${(e.fromCoords.y * 100).toFixed(1)}%" x2="${(e.toCoords.x * 100).toFixed(1)}%" y2="${(e.toCoords.y * 100).toFixed(1)}%" stroke="${stroke}" stroke-width="2.5" ${dash} />`;
        })
        .join('');

      canvasEl.innerHTML = `<svg class="worldmap-edges-svg" viewBox="0 0 100 100" preserveAspectRatio="none">${svgLines.replace(/%/g, '')}</svg>`;

      for (const r of snapshot.regions || []) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `worldmap-node ${r.active ? 'is-active' : ''} ${r.unlocked ? 'is-unlocked' : 'is-locked'}`;
        btn.dataset.regionId = r.id;
        btn.style.left = `${(r.mapCoords.x * 100).toFixed(1)}%`;
        btn.style.top = `${(r.mapCoords.y * 100).toFixed(1)}%`;
        btn.style.borderColor = r.unlocked ? r.themeColor : 'rgba(160,170,190,0.35)';

        const badge = r.active ? 'CURRENT' : r.unlocked ? (r.discovered ? 'OPEN' : 'NEW PATH') : 'SEALED';
        const qCount = r.activeQuests?.length || 0;
        btn.innerHTML = `
          <span class="wm-node-name">${r.name}</span>
          <span class="wm-node-badge">${badge}${qCount > 0 ? ` · ${qCount}Q` : ''}</span>
        `;
        btn.addEventListener('click', () => {
          this._selectedRegionId = r.id;
          this.render(this._snapshot);
        });
        canvasEl.appendChild(btn);
      }
    }

    if (inspEl) {
      const sel =
        snapshot.regions.find((r) => r.id === this._selectedRegionId) ||
        snapshot.regions.find((r) => r.active) ||
        snapshot.regions[0];
      if (!sel) {
        inspEl.innerHTML = '';
        return;
      }

      const questHtml =
        sel.activeQuests && sel.activeQuests.length > 0
          ? `<div class="wm-insp-quests"><strong>Active Quests:</strong><ul>${sel.activeQuests.map((q) => `<li>${q.title}</li>`).join('')}</ul></div>`
          : '';

      inspEl.innerHTML = `
        <div class="wm-insp-title" style="color:${sel.themeColor}">${sel.name}</div>
        <div class="wm-insp-sub">Ch. ${sel.chapter} · ${sel.subtitle}</div>
        <p class="wm-insp-desc">${sel.description}</p>
        <div class="wm-insp-req">${sel.unlocked ? 'Passage Unsealed' : `Unlock Requirement: ${sel.unlockRequirementText}`}</div>
        ${questHtml}
        <div class="wm-insp-actions">
          <button type="button" class="btn-primary wm-travel-btn" id="worldmap-travel-btn" ${!sel.unlocked || sel.active ? 'disabled' : ''}>
            ${sel.active ? 'Currently Here' : sel.unlocked ? `Travel to ${sel.name}` : 'Waygate Sealed'}
          </button>
        </div>
      `;

      inspEl.querySelector('#worldmap-travel-btn')?.addEventListener('click', () => {
        if (sel.unlocked && !sel.active) {
          this.onTravelTo?.(sel.id);
        }
      });
    }
  }
}

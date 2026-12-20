/**
 * Updates the dedicated Boss Health Bar HUD overlay (boss name, title, smooth HP fill,
 * Phase I/II/III badge & threshold dividers, phase transition banner, and resistance pills).
 */
export class BossHealthUI {
  /**
   * @param {{
   *   rootEl?: HTMLElement | null,
   *   nameEl?: HTMLElement | null,
   *   phaseEl?: HTMLElement | null,
   *   fillEl?: HTMLElement | null,
   *   hpTextEl?: HTMLElement | null,
   *   bannerEl?: HTMLElement | null
   * }} [elements]
   */
  constructor(elements = {}) {
    this.rootEl = elements.rootEl ?? null;
    this.nameEl = elements.nameEl ?? null;
    this.phaseEl = elements.phaseEl ?? null;
    this.fillEl = elements.fillEl ?? null;
    this.hpTextEl = elements.hpTextEl ?? null;
    this.bannerEl = elements.bannerEl ?? null;
    this._lastSig = '';
    this.visible = false;
  }

  bindElements(elements = {}) {
    this.rootEl = elements.rootEl ?? this.rootEl;
    this.nameEl = elements.nameEl ?? this.nameEl;
    this.phaseEl = elements.phaseEl ?? this.phaseEl;
    this.fillEl = elements.fillEl ?? this.fillEl;
    this.hpTextEl = elements.hpTextEl ?? this.hpTextEl;
    this.bannerEl = elements.bannerEl ?? this.bannerEl;
    this._lastSig = '';
  }

  update(diag) {
    if (!this.rootEl) return;
    const shouldShow = Boolean(diag && (diag.active || diag.bannerText));
    const sig = shouldShow
      ? `${diag.hp}|${diag.maxHp}|${diag.phase}|${diag.defeated}|${diag.bannerText}`
      : 'hidden';
    if (sig === this._lastSig) return;
    this._lastSig = sig;
    this.visible = shouldShow;

    if (!shouldShow) {
      this.rootEl.style.display = 'none';
      return;
    }

    this.rootEl.style.display = 'flex';
    const pct = Math.max(0, Math.min(100, (diag.hp / Math.max(1, diag.maxHp)) * 100));
    if (this.nameEl) this.nameEl.textContent = diag.name || 'Ancient Astral Warden';
    if (this.phaseEl) this.phaseEl.textContent = diag.phaseName || `Phase ${diag.phase}`;
    if (this.hpTextEl) this.hpTextEl.textContent = `${Math.round(diag.hp)} / ${diag.maxHp}`;
    if (this.fillEl) {
      this.fillEl.style.width = `${pct.toFixed(1)}%`;
      this.fillEl.dataset.phase = String(diag.phase || 1);
    }
    if (this.bannerEl) {
      this.bannerEl.textContent = diag.bannerText || '';
      this.bannerEl.style.display = diag.bannerText ? 'block' : 'none';
    }
  }
}

import { LORE_FRAGMENTS } from '../npc/DialogueDefinition.js';
import { STORY_CHAPTERS } from '../world/RegionDefinition.js';

/**
 * Multi-tabbed Quest Journal, Story Chronicle, Lore Archive, and Dialogue Log UI.
 */
export class QuestJournalUI {
  constructor(options = {}) {
    this.element = options.element ?? null;
    this.onSelectQuest = options.onSelectQuest ?? null;
    this.onClose = options.onClose ?? null;
    this.isOpen = false;
    this.activeTab = 'quests';
    this._state = null;
  }

  attach(el) {
    this.element = el;
    if (this.element && !this.element.innerHTML.trim()) {
      this.element.innerHTML = `
        <div class="m8-modal-header">
          <div>
            <div class="m8-modal-title">WARDEN JOURNAL & CHRONICLES</div>
            <div class="m8-modal-sub" id="journal-chapter-banner">Story Progress</div>
          </div>
          <div class="journal-tabs">
            <button type="button" class="jtab-btn is-active" data-jtab="quests">Quests</button>
            <button type="button" class="jtab-btn" data-jtab="lore">Lore Chronicles</button>
            <button type="button" class="jtab-btn" data-jtab="dialogue">Dialogue Log</button>
          </div>
          <button type="button" class="m8-close-btn" id="journal-close-btn">O / Esc · Close</button>
        </div>
        <div class="journal-content" id="journal-content"></div>
      `;
    }
    this.element?.querySelector('#journal-close-btn')?.addEventListener('click', () => {
      this.close();
    });
    this.element?.querySelectorAll('.jtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.jtab || 'quests';
        this.element.querySelectorAll('.jtab-btn').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
        });
        this.render(this._state);
      });
    });
    this.setVisible(false);
  }

  open(state) {
    this._state = state;
    this.setVisible(true);
    this.render(state);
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

  render(state) {
    this._state = state;
    if (!this.element || !state || !this.isOpen) return;

    const bannerEl = this.element.querySelector('#journal-chapter-banner');
    const contentEl = this.element.querySelector('#journal-content');
    const chInfo = STORY_CHAPTERS.find((c) => c.chapter === state.storyChapter) ?? STORY_CHAPTERS[0];
    if (bannerEl) {
      bannerEl.textContent = `${chInfo.title} · Active Quests: ${state.quests.filter((q) => q.status === 'active').length} · Completed: ${state.quests.filter((q) => q.status === 'completed').length}`;
    }
    if (!contentEl) return;

    if (this.activeTab === 'lore') {
      const loreList = (state.loreIds || []).map((id) => LORE_FRAGMENTS[id]).filter(Boolean);
      if (loreList.length === 0) {
        contentEl.innerHTML = `<div class="journal-empty">No ancient chronicles uncovered yet. Speak with keepers and inspect stone steles across regions.</div>`;
        return;
      }
      contentEl.innerHTML = loreList
        .map(
          (l) => `
          <div class="journal-card">
            <div class="jc-title">${l.title} <span class="jc-tag">Ch. ${l.chapter}</span></div>
            <div class="jc-body">${l.summary}</div>
          </div>
        `
        )
        .join('');
      return;
    }

    if (this.activeTab === 'dialogue') {
      const history = [...(state.dialogueHistory || [])].reverse();
      if (history.length === 0) {
        contentEl.innerHTML = `<div class="journal-empty">No recorded conversations yet.</div>`;
        return;
      }
      contentEl.innerHTML = history
        .map(
          (h) => `
          <div class="journal-card">
            <div class="jc-title">${h.speaker}</div>
            <div class="jc-body">"${h.text}"</div>
            <div class="jc-reply">Kaelen: "${h.choiceLabel}"</div>
          </div>
        `
        )
        .join('');
      return;
    }

    // Quests tab
    if (!state.quests || state.quests.length === 0) {
      contentEl.innerHTML = `<div class="journal-empty">No quests recorded yet.</div>`;
      return;
    }

    contentEl.innerHTML = '';
    for (const q of state.quests) {
      const card = document.createElement('div');
      card.className = `journal-card ${q.id === state.activeQuestId ? 'is-tracked' : ''}`;
      const objs = (q.objectives || [])
        .map(
          (o) =>
            `<li class="${o.completed ? 'obj-done' : ''}">${o.completed ? '[x]' : '[ ]'} ${o.title} (${o.currentCount}/${o.targetCount})</li>`
        )
        .join('');
      card.innerHTML = `
        <div class="jc-title">${q.title} <span class="jc-tag">${q.status === 'completed' ? 'COMPLETED' : q.id === state.activeQuestId ? 'TRACKED' : 'ACTIVE'}</span></div>
        <div class="jc-body">${q.description}</div>
        <ul class="jc-objs">${objs}</ul>
      `;
      if (q.status === 'active' && q.id !== state.activeQuestId) {
        const trackBtn = document.createElement('button');
        trackBtn.type = 'button';
        trackBtn.className = 'btn-secondary';
        trackBtn.textContent = 'Track Quest';
        trackBtn.addEventListener('click', () => {
          this.onSelectQuest?.(q.id);
        });
        card.appendChild(trackBtn);
      }
      contentEl.appendChild(card);
    }
  }
}

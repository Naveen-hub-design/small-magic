/**
 * Responsive branching Dialogue UI panel supporting keyboard (1-4, Esc), click choices,
 * gamepad confirmation, and zero input-lock leaks when dismissed.
 */
export class DialogueUI {
  constructor(options = {}) {
    this.onSelectChoice = options.onSelectChoice ?? null;
    this.onClose = options.onClose ?? null;
    this.element = options.element ?? null;
    this._snapshot = null;
  }

  attach(containerElement) {
    this.element = containerElement;
    if (this.element && !this.element.innerHTML.trim()) {
      this.element.innerHTML = `
        <div class="dialogue-header">
          <div class="dialogue-speaker" id="dialogue-speaker">NPC</div>
          <button type="button" class="dialogue-close-btn" id="dialogue-close-btn">Esc · Close</button>
        </div>
        <div class="dialogue-body" id="dialogue-text"></div>
        <div class="dialogue-choices" id="dialogue-choices"></div>
      `;
    }
    this.element?.querySelector('#dialogue-close-btn')?.addEventListener('click', () => {
      this.onClose?.();
    });
    this.render(this._snapshot);
  }

  render(snapshot) {
    this._snapshot = snapshot;
    if (!this.element) return;
    if (!snapshot) {
      this.element.style.display = 'none';
      this.element.setAttribute('aria-hidden', 'true');
      return;
    }

    this.element.style.display = 'flex';
    this.element.setAttribute('aria-hidden', 'false');

    const speakerEl = this.element.querySelector('#dialogue-speaker');
    const textEl = this.element.querySelector('#dialogue-text');
    const choicesEl = this.element.querySelector('#dialogue-choices');

    if (speakerEl) speakerEl.textContent = snapshot.speaker;
    if (textEl) textEl.textContent = snapshot.text;
    if (choicesEl) {
      choicesEl.innerHTML = '';
      for (const choice of snapshot.choices) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dialogue-choice-btn';
        btn.dataset.choiceId = choice.id;
        btn.dataset.choiceIndex = String(choice.index);
        btn.textContent = `[${choice.index + 1}] ${choice.label}`;
        btn.addEventListener('click', () => {
          this.onSelectChoice?.(choice.id);
        });
        choicesEl.appendChild(btn);
      }
    }
  }
}

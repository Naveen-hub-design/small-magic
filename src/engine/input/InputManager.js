/**
 * Scene-agnostic gameplay input abstraction supporting Keyboard, Mouse (Pointer Lock + Drag fallback),
 * Gamepad polling, customizable action bindings, input buffering, pause/resume isolation, and clean disposal.
 */

export const DEFAULT_INPUT_BINDINGS = Object.freeze({
  moveForward: ['KeyW', 'ArrowUp'],
  moveBackward: ['KeyS', 'ArrowDown'],
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  walk: ['AltLeft'],
  jump: ['Space'],
  dodge: ['ControlLeft', 'ControlRight', 'KeyR'],
  primarySpellCast: ['MouseLeft', 'KeyF'],
  defensiveAbility: ['MouseRight', 'KeyV'],
  lightAttack: ['KeyJ'],
  heavyAttack: ['KeyK'],
  spellCast: ['KeyQ'],
  selectSpell1: ['Digit1'],
  selectSpell2: ['Digit2'],
  selectSpell3: ['Digit3'],
  selectSpell4: ['Digit4'],
  audioToggle: ['KeyM'],
  interact: ['KeyE'],
  inventoryToggle: ['KeyI', 'KeyB'],
  mapToggle: ['KeyU', 'KeyN'],
  journalToggle: ['KeyO', 'KeyL'],
  quickSave: ['F5'],
  quickLoad: ['F9'],
  lockTarget: ['Tab', 'MouseMiddle'],
  pause: ['Escape']
});

export class InputManager {
  /**
   * @param {{
   *   targetElement?: HTMLElement | null,
   *   bindings?: Record<string, string[]>,
   *   bufferWindowMs?: number,
   *   onActionPressed?: (action: string) => void,
   *   onActionReleased?: (action: string) => void,
   *   onPauseToggle?: () => void,
   *   onPointerLockChange?: (locked: boolean) => void
   * }} [options]
   */
  constructor(options = {}) {
    this.targetElement = options.targetElement ?? null;
    this.bindings = {};
    const srcBindings = options.bindings ?? DEFAULT_INPUT_BINDINGS;
    for (const [action, codes] of Object.entries(srcBindings)) {
      this.bindings[action] = [...codes];
    }

    this.bufferWindowMs = options.bufferWindowMs ?? 190;
    this.onActionPressed = options.onActionPressed ?? null;
    this.onActionReleased = options.onActionReleased ?? null;
    this.onPauseToggle = options.onPauseToggle ?? null;
    this.onPointerLockChange = options.onPointerLockChange ?? null;

    this.enabled = false;
    this.paused = false;
    this.pointerLocked = false;
    this.mouseDraggingLook = false;

    /** @type {Set<string>} */
    this.pressedCodes = new Set();
    /** @type {Map<string, number>} */
    this._bufferedActions = new Map();

    this._lookDeltaX = 0;
    this._lookDeltaY = 0;
    this._zoomDelta = 0;
    this._prevGamepadButtons = new Set();

    this._listeners = [];
    if (this.targetElement) {
      this.attachDOM(this.targetElement);
    }
  }

  rebindAction(action, codes) {
    if (!Array.isArray(codes) || codes.length === 0) return false;
    this.bindings[action] = [...codes];
    return true;
  }

  getBindings() {
    const copy = {};
    for (const [k, v] of Object.entries(this.bindings)) {
      copy[k] = [...v];
    }
    return copy;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.clearHeldInputs();
      this.exitPointerLock();
    }
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) {
      this.clearHeldInputs();
      this.exitPointerLock();
    }
  }

  clearHeldInputs() {
    this.pressedCodes.clear();
    this._bufferedActions.clear();
    this._lookDeltaX = 0;
    this._lookDeltaY = 0;
    this._zoomDelta = 0;
    this.mouseDraggingLook = false;
  }

  requestPointerLock() {
    if (!this.targetElement || typeof this.targetElement.requestPointerLock !== 'function') return;
    if (typeof document !== 'undefined' && document.pointerLockElement === this.targetElement) return;
    try {
      const maybePromise = this.targetElement.requestPointerLock();
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      // Headless or browser sandbox may decline pointer lock; drag fallback remains active
    }
  }

  exitPointerLock() {
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
    this.pointerLocked = false;
  }

  _matchCode(code) {
    const matched = [];
    for (const [action, codes] of Object.entries(this.bindings)) {
      if (codes.includes(code)) {
        matched.push(action);
      }
    }
    return matched;
  }

  isActionHeld(action) {
    if (!this.enabled || this.paused) return false;
    const codes = this.bindings[action];
    if (!codes) return false;
    return codes.some((c) => this.pressedCodes.has(c));
  }

  queueAction(action, nowMs = performance.now()) {
    this._bufferedActions.set(action, nowMs + this.bufferWindowMs);
  }

  hasBufferedAction(action, nowMs = performance.now()) {
    const exp = this._bufferedActions.get(action);
    if (exp === undefined) return false;
    if (nowMs > exp) {
      this._bufferedActions.delete(action);
      return false;
    }
    return true;
  }

  consumeBufferedAction(action, nowMs = performance.now()) {
    if (!this.hasBufferedAction(action, nowMs)) return false;
    this._bufferedActions.delete(action);
    return true;
  }

  triggerSyntheticCodeDown(code, nowMs = performance.now()) {
    const wasDown = this.pressedCodes.has(code);
    this.pressedCodes.add(code);
    if (wasDown) return;

    const actions = this._matchCode(code);
    for (const action of actions) {
      if (
        action === 'pause' ||
        action === 'inventoryToggle' ||
        action === 'mapToggle' ||
        action === 'journalToggle' ||
        action === 'quickSave' ||
        action === 'quickLoad'
      ) {
        if (action === 'pause') {
          this.onPauseToggle?.();
        } else if (this.enabled) {
          this.onActionPressed?.(action);
        }
        continue;
      }
      if (
        this.paused &&
        this.enabled &&
        (action === 'selectSpell1' ||
          action === 'selectSpell2' ||
          action === 'selectSpell3' ||
          action === 'selectSpell4')
      ) {
        this.onActionPressed?.(action);
        continue;
      }
      if (this.paused || !this.enabled) continue;
      this.queueAction(action, nowMs);
      this.onActionPressed?.(action);
    }
  }

  triggerSyntheticCodeUp(code) {
    const wasDown = this.pressedCodes.delete(code);
    if (!wasDown || !this.enabled || this.paused) return;
    const actions = this._matchCode(code);
    for (const action of actions) {
      this.onActionReleased?.(action);
    }
  }

  addLookDelta(dx, dy) {
    if (!this.enabled || this.paused) return;
    this._lookDeltaX += dx;
    this._lookDeltaY += dy;
  }

  attachDOM(element) {
    this.detachDOM();
    this.targetElement = element;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const bind = (target, evt, fn, opts) => {
      target.addEventListener(evt, fn, opts);
      this._listeners.push({ target, evt, fn });
    };

    bind(window, 'keydown', (e) => {
      if (!this.enabled) return;
      if ((e.code === 'Tab' || e.code === 'F5' || e.code === 'F9') && this.enabled) {
        e.preventDefault();
      }
      if (e.repeat) return;
      this.triggerSyntheticCodeDown(e.code);
    });

    bind(window, 'keyup', (e) => {
      this.triggerSyntheticCodeUp(e.code);
    });

    bind(window, 'blur', () => {
      this.clearHeldInputs();
    });

    bind(element, 'mousedown', (e) => {
      if (!this.enabled || this.paused) return;
      if (e.button === 0) {
        this.triggerSyntheticCodeDown('MouseLeft');
        this.mouseDraggingLook = true;
      } else if (e.button === 2) {
        this.triggerSyntheticCodeDown('MouseRight');
      } else if (e.button === 1) {
        e.preventDefault();
        this.triggerSyntheticCodeDown('MouseMiddle');
      }
    });

    bind(window, 'mouseup', (e) => {
      if (e.button === 0) {
        this.triggerSyntheticCodeUp('MouseLeft');
        this.mouseDraggingLook = false;
      } else if (e.button === 2) {
        this.triggerSyntheticCodeUp('MouseRight');
      } else if (e.button === 1) {
        this.triggerSyntheticCodeUp('MouseMiddle');
      }
    });

    bind(element, 'contextmenu', (e) => {
      if (this.enabled) e.preventDefault();
    });

    bind(window, 'mousemove', (e) => {
      if (!this.enabled || this.paused) return;
      if (this.pointerLocked || this.mouseDraggingLook) {
        this._lookDeltaX += e.movementX || 0;
        this._lookDeltaY += e.movementY || 0;
      }
    });

    bind(element, 'wheel', (e) => {
      if (!this.enabled || this.paused) return;
      this._zoomDelta += Math.sign(e.deltaY) * 0.45;
    }, { passive: true });

    bind(document, 'pointerlockchange', () => {
      const locked = document.pointerLockElement === element;
      this.pointerLocked = locked;
      this.onPointerLockChange?.(locked);
    });
  }

  /**
   * Reads standard Gamepad axes & face/bumper buttons safely if connected.
   */
  _pollGamepad(dtSeconds, nowMs) {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return { gpX: 0, gpY: 0, gpSprint: false };
    }
    const pads = navigator.getGamepads();
    const pad = pads ? Array.from(pads).find((p) => p && p.connected) : null;
    if (!pad) return { gpX: 0, gpY: 0, gpSprint: false };

    const deadzone = 0.16;
    const rawLX = Math.abs(pad.axes[0] || 0) > deadzone ? pad.axes[0] : 0;
    const rawLY = Math.abs(pad.axes[1] || 0) > deadzone ? -(pad.axes[1] || 0) : 0;
    const rawRX = Math.abs(pad.axes[2] || 0) > deadzone ? pad.axes[2] : 0;
    const rawRY = Math.abs(pad.axes[3] || 0) > deadzone ? pad.axes[3] : 0;

    this._lookDeltaX += rawRX * dtSeconds * 680;
    this._lookDeltaY += rawRY * dtSeconds * 460;

    const buttonActionMap = [
      [0, 'jump'],             // A / Cross
      [1, 'dodge'],            // B / Circle
      [2, 'lightAttack'],      // X / Square
      [3, 'heavyAttack'],      // Y / Triangle
      [4, 'lockTarget'],       // LB
      [5, 'primarySpellCast'], // RB (supports press + hold charge)
      [6, 'defensiveAbility'], // LT (Arcane Shield)
      [8, 'inventoryToggle'],  // Select / View
      [9, 'pause'],            // Start
      [12, 'interact'],        // D-Pad Up
      [14, 'selectSpellPrev'],  // D-Pad Left
      [15, 'selectSpellNext']   // D-Pad Right
    ];
    for (const [btnIdx, action] of buttonActionMap) {
      const isDown = Boolean(pad.buttons[btnIdx]?.pressed);
      const key = `gp_${btnIdx}`;
      if (isDown && !this._prevGamepadButtons.has(key)) {
        if (action === 'pause') {
          this.onPauseToggle?.();
        } else if (!this.paused && this.enabled) {
          this.queueAction(action, nowMs);
          this.onActionPressed?.(action);
        }
      } else if (!isDown && this._prevGamepadButtons.has(key)) {
        if (!this.paused && this.enabled) {
          this.onActionReleased?.(action);
        }
      }
      if (isDown) this._prevGamepadButtons.add(key);
      else this._prevGamepadButtons.delete(key);
    }

    const gpSprint = Boolean(pad.buttons[10]?.pressed || (pad.buttons[7]?.value ?? 0) > 0.5);
    return { gpX: rawLX, gpY: rawLY, gpSprint };
  }

  /**
   * Samples normalized movement vector, look deltas, zoom delta, and action states for this frame.
   * Diagonal input is normalized cleanly to magnitude <= 1.0.
   *
   * @param {number} [dtSeconds=0.016]
   */
  sampleFrame(dtSeconds = 0.016) {
    const nowMs = performance.now();
    if (!this.enabled || this.paused) {
      this._lookDeltaX = 0;
      this._lookDeltaY = 0;
      this._zoomDelta = 0;
      return {
        forward: 0,
        right: 0,
        sprint: false,
        walkOnly: false,
        hasMovementInput: false,
        lookDeltaX: 0,
        lookDeltaY: 0,
        zoomDelta: 0
      };
    }

    const kbFwd = (this.isActionHeld('moveForward') ? 1 : 0) - (this.isActionHeld('moveBackward') ? 1 : 0);
    const kbRight = (this.isActionHeld('moveRight') ? 1 : 0) - (this.isActionHeld('moveLeft') ? 1 : 0);
    const { gpX, gpY, gpSprint } = this._pollGamepad(dtSeconds, nowMs);

    let forward = kbFwd + gpY;
    let right = kbRight + gpX;
    const mag = Math.hypot(forward, right);
    if (mag > 1) {
      forward /= mag;
      right /= mag;
    }

    const lookDeltaX = this._lookDeltaX;
    const lookDeltaY = this._lookDeltaY;
    const zoomDelta = this._zoomDelta;
    this._lookDeltaX = 0;
    this._lookDeltaY = 0;
    this._zoomDelta = 0;

    return {
      forward,
      right,
      sprint: this.isActionHeld('sprint') || gpSprint,
      walkOnly: this.isActionHeld('walk'),
      hasMovementInput: mag > 0.05,
      lookDeltaX,
      lookDeltaY,
      zoomDelta
    };
  }

  detachDOM() {
    for (const { target, evt, fn } of this._listeners) {
      target.removeEventListener(evt, fn);
    }
    this._listeners = [];
  }

  dispose() {
    this.setEnabled(false);
    this.detachDOM();
  }
}

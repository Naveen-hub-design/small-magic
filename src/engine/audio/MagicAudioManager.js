/**
 * Procedural Web Audio synthesizer for Milestone 6 elemental spells, shield defense,
 * dash bursts, unlocks, and enemy elemental hits.
 * Respects browser user-gesture autoplay restrictions, enforces a strict voice cap (<= 10)
 * and per-cue rate limiter, and degrades silently if Web Audio is unavailable.
 */
export class MagicAudioManager {
  constructor(options = {}) {
    this.volume = Math.max(0, Math.min(1, options.volume ?? 0.55));
    this.muted = Boolean(options.muted ?? false);
    this.maxVoices = options.maxVoices ?? 10;
    this.minCueIntervalMs = options.minCueIntervalMs ?? 45;

    const AudioCtx =
      typeof globalThis !== 'undefined'
        ? globalThis.AudioContext || globalThis.webkitAudioContext
        : null;
    this.supported = Boolean(AudioCtx);
    this._AudioCtx = AudioCtx;
    this.ctx = null;
    this.masterGain = null;
    this._noiseBuffer = null;
    this._unlocked = false;
    this._activeVoices = 0;
    this._lastCueAt = new Map();
    this._playedCuesCount = 0;
  }

  unlockFromUserGesture() {
    if (!this.supported) return false;
    try {
      if (!this.ctx) {
        this.ctx = new this._AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
        this._noiseBuffer = this._createNoiseBuffer(0.6);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this._unlocked = this.ctx.state === 'running' || !this.ctx.state;
      return true;
    } catch {
      this.supported = false;
      return false;
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  toggleMuted() {
    return this.setMuted(!this.muted);
  }

  _canPlayCue(cueKey) {
    if (!this.supported || this.muted || !this.ctx || !this.masterGain) return false;
    if (this.ctx.state === 'suspended') return false;
    if (this._activeVoices >= this.maxVoices) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this._lastCueAt.get(cueKey) ?? -Infinity;
    if (now - prev < this.minCueIntervalMs) return false;
    this._lastCueAt.set(cueKey, now);
    return true;
  }

  _createNoiseBuffer(durationSec) {
    const sampleRate = this.ctx.sampleRate || 44100;
    const length = Math.floor(sampleRate * durationSec);
    const buf = this.ctx.createBuffer(1, length, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  _playTone({
    freqStart = 440,
    freqEnd = 220,
    type = 'sine',
    duration = 0.25,
    gainPeak = 0.2,
    delay = 0
  }) {
    if (!this.ctx || !this.masterGain || this._activeVoices >= this.maxVoices) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), t0 + duration);

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.02, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(g);
    g.connect(this.masterGain);
    this._activeVoices += 1;
    osc.onended = () => {
      this._activeVoices = Math.max(0, this._activeVoices - 1);
      g.disconnect();
      osc.disconnect();
    };
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  _playFilteredNoise({
    filterType = 'bandpass',
    freqStart = 900,
    freqEnd = 260,
    q = 2.0,
    duration = 0.28,
    gainPeak = 0.22,
    delay = 0
  }) {
    if (!this.ctx || !this.masterGain || !this._noiseBuffer || this._activeVoices >= this.maxVoices) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    this._activeVoices += 1;
    src.onended = () => {
      this._activeVoices = Math.max(0, this._activeVoices - 1);
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    };
    src.start(t0);
    src.stop(t0 + Math.min(duration, 0.58));
  }

  handleMagicEvent(type, payload = {}) {
    const el = payload.element || 'arcane';
    if (!this._canPlayCue(`${type}_${el}`)) return;
    this._playedCuesCount += 1;

    switch (type) {
      case 'charge_start': {
        this._playTone({ freqStart: 220, freqEnd: 480, type: 'triangle', duration: 0.32, gainPeak: 0.1 });
        break;
      }
      case 'spell_release': {
        if (el === 'fire') {
          this._playFilteredNoise({ filterType: 'lowpass', freqStart: 1200, freqEnd: 240, duration: 0.32, gainPeak: 0.24 });
          this._playTone({ freqStart: 210, freqEnd: 85, type: 'sawtooth', duration: 0.24, gainPeak: 0.12 });
        } else if (el === 'ice') {
          this._playTone({ freqStart: 1450, freqEnd: 780, type: 'sine', duration: 0.22, gainPeak: 0.14 });
          this._playFilteredNoise({ filterType: 'highpass', freqStart: 2800, freqEnd: 1100, duration: 0.18, gainPeak: 0.1 });
        } else if (el === 'lightning') {
          this._playFilteredNoise({ filterType: 'bandpass', freqStart: 3400, freqEnd: 620, q: 4.0, duration: 0.22, gainPeak: 0.28 });
          this._playTone({ freqStart: 980, freqEnd: 140, type: 'square', duration: 0.14, gainPeak: 0.11 });
        } else {
          this._playTone({ freqStart: 540, freqEnd: 820, type: 'sine', duration: 0.22, gainPeak: 0.14 });
          this._playTone({ freqStart: 405, freqEnd: 615, type: 'triangle', duration: 0.24, gainPeak: 0.1 });
        }
        break;
      }
      case 'spell_impact': {
        if (el === 'fire') {
          this._playTone({ freqStart: 145, freqEnd: 44, type: 'sine', duration: 0.32, gainPeak: 0.26 });
          this._playFilteredNoise({ filterType: 'lowpass', freqStart: 950, freqEnd: 160, duration: 0.34, gainPeak: 0.22 });
        } else if (el === 'ice') {
          this._playTone({ freqStart: 1960, freqEnd: 1120, type: 'triangle', duration: 0.16, gainPeak: 0.14 });
          this._playTone({ freqStart: 2420, freqEnd: 1380, type: 'sine', duration: 0.18, gainPeak: 0.12, delay: 0.04 });
        } else if (el === 'lightning') {
          this._playFilteredNoise({ filterType: 'bandpass', freqStart: 2800, freqEnd: 420, q: 3.0, duration: 0.26, gainPeak: 0.3 });
          this._playTone({ freqStart: 180, freqEnd: 55, type: 'sawtooth', duration: 0.22, gainPeak: 0.18 });
        } else {
          this._playTone({ freqStart: 460, freqEnd: 160, type: 'sine', duration: 0.28, gainPeak: 0.2 });
        }
        break;
      }
      case 'shield_activate': {
        this._playTone({ freqStart: 392, freqEnd: 587, type: 'sine', duration: 0.24, gainPeak: 0.14 });
        this._playTone({ freqStart: 587, freqEnd: 880, type: 'triangle', duration: 0.26, gainPeak: 0.12, delay: 0.05 });
        break;
      }
      case 'shield_hit': {
        this._playTone({ freqStart: payload.broken ? 320 : 740, freqEnd: payload.broken ? 140 : 520, type: 'triangle', duration: 0.22, gainPeak: 0.2 });
        break;
      }
      case 'enhanced_dodge': {
        this._playFilteredNoise({ filterType: 'bandpass', freqStart: 1600, freqEnd: 550, q: 2.2, duration: 0.18, gainPeak: 0.14 });
        break;
      }
      case 'spell_unlock': {
        this._playTone({ freqStart: 440, freqEnd: 659, type: 'sine', duration: 0.24, gainPeak: 0.14 });
        this._playTone({ freqStart: 659, freqEnd: 880, type: 'sine', duration: 0.28, gainPeak: 0.14, delay: 0.08 });
        break;
      }
      default:
        break;
    }
  }

  setRegionAmbience(profile) {
    this.regionAmbience = profile || 'sanctum';
  }

  playRegionTransitionCue(profile = 'sanctum') {
    if (!this._canPlayCue(`region_${profile}`)) return;
    this._playedCuesCount += 1;
    if (profile === 'forest') {
      this._playTone({ freqStart: 392, freqEnd: 587, type: 'sine', duration: 0.35, gainPeak: 0.1 });
    } else if (profile === 'volcanic') {
      this._playFilteredNoise({ filterType: 'lowpass', freqStart: 780, freqEnd: 180, duration: 0.38, gainPeak: 0.14 });
    } else if (profile === 'astral') {
      this._playTone({ freqStart: 587, freqEnd: 880, type: 'triangle', duration: 0.4, gainPeak: 0.11 });
    } else {
      this._playTone({ freqStart: 440, freqEnd: 659, type: 'sine', duration: 0.32, gainPeak: 0.1 });
    }
  }

  playPuzzleCue(kind = 'step') {
    if (!this._canPlayCue(`puzzle_${kind}`)) return;
    this._playedCuesCount += 1;
    if (kind === 'solved') {
      this._playTone({ freqStart: 523, freqEnd: 784, type: 'sine', duration: 0.25, gainPeak: 0.14 });
      this._playTone({ freqStart: 784, freqEnd: 1046, type: 'sine', duration: 0.35, gainPeak: 0.14, delay: 0.08 });
    } else {
      this._playTone({ freqStart: 440, freqEnd: 554, type: 'triangle', duration: 0.16, gainPeak: 0.1 });
    }
  }

  playDialogueCue() {
    if (!this._canPlayCue('dialogue_open')) return;
    this._playedCuesCount += 1;
    this._playTone({ freqStart: 330, freqEnd: 440, type: 'sine', duration: 0.14, gainPeak: 0.08 });
  }

  getStats() {
    return {
      supported: this.supported,
      unlocked: this._unlocked,
      muted: this.muted,
      volume: this.volume,
      activeVoices: this._activeVoices,
      playedCuesCount: this._playedCuesCount
    };
  }

  dispose() {
    if (this.ctx && typeof this.ctx.close === 'function') {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.masterGain = null;
    this._noiseBuffer = null;
  }
}

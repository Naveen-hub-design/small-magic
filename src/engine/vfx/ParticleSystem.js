import * as THREE from 'three';

/**
 * High-performance pooled GPU particle system (1 draw call via pre-allocated Points geometry).
 * Scales particle capacity smoothly across graphics profiles with zero per-frame allocations.
 */
export class ParticleSystem {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.maxParticles = options.maxParticles ?? 420;
    this.activeBudget = this.maxParticles;

    this._positions = new Float32Array(this.maxParticles * 3);
    this._colors = new Float32Array(this.maxParticles * 3);
    this._velocities = new Float32Array(this.maxParticles * 3);
    this._life = new Float32Array(this.maxParticles);
    this._maxLife = new Float32Array(this.maxParticles);
    this._gravity = new Float32Array(this.maxParticles);
    this._drag = new Float32Array(this.maxParticles);
    this._baseColors = new Float32Array(this.maxParticles * 3);

    // Park unused slots far below arena ground cleanly without NaN
    for (let i = 0; i < this.maxParticles; i++) {
      this._positions[i * 3 + 1] = -9999;
      this._life[i] = 0;
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this._positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this._colors, 3);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);

    this.material = new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'MagicEngine_ParticleSystem';
    this.points.frustumCulled = false;
    this.scene?.add(this.points);

    this._cursor = 0;
    this._activeCount = 0;
    this._cTmp = new THREE.Color();
  }

  setProfileBudget(budgetCount, particleSize = 0.22) {
    this.activeBudget = Math.max(24, Math.min(this.maxParticles, Math.floor(budgetCount)));
    this.material.size = particleSize;
  }

  spawnParticle({
    x,
    y,
    z,
    vx = 0,
    vy = 0,
    vz = 0,
    colorHex = '#52efff',
    life = 0.55,
    gravity = 0,
    drag = 2.0
  }) {
    const cap = this.activeBudget;
    let slot = -1;
    for (let step = 0; step < cap; step++) {
      const idx = (this._cursor + step) % cap;
      if (this._life[idx] <= 0) {
        slot = idx;
        this._cursor = (idx + 1) % cap;
        break;
      }
    }
    if (slot === -1) {
      slot = this._cursor % cap;
      this._cursor = (slot + 1) % cap;
    }

    const i3 = slot * 3;
    this._positions[i3] = x;
    this._positions[i3 + 1] = y;
    this._positions[i3 + 2] = z;

    this._velocities[i3] = vx;
    this._velocities[i3 + 1] = vy;
    this._velocities[i3 + 2] = vz;

    this._cTmp.set(colorHex);
    this._baseColors[i3] = this._cTmp.r;
    this._baseColors[i3 + 1] = this._cTmp.g;
    this._baseColors[i3 + 2] = this._cTmp.b;
    this._colors[i3] = this._cTmp.r;
    this._colors[i3 + 1] = this._cTmp.g;
    this._colors[i3 + 2] = this._cTmp.b;

    this._life[slot] = life;
    this._maxLife[slot] = Math.max(0.05, life);
    this._gravity[slot] = gravity;
    this._drag[slot] = drag;
  }

  emitBurst(origin, { count = 24, element = 'arcane', speed = 4.5, spread = 1.0 } = {}) {
    const palette = {
      fire: ['#ff4b12', '#ff8e2b', '#ffe066'],
      ice: ['#45d4ff', '#9bf0ff', '#ffffff'],
      lightning: ['#73a1ff', '#b6ceff', '#ffffff'],
      arcane: ['#49f0ff', '#bf6eff', '#ffffff'],
      shield: ['#50e9ff', '#ffda78', '#ffffff']
    }[element] || ['#49f0ff', '#bf6eff'];

    const scaledCount = Math.max(4, Math.round((count * this.activeBudget) / this.maxParticles));
    for (let i = 0; i < scaledCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.35) * Math.PI * spread;
      const spd = speed * (0.45 + Math.random() * 0.75);
      const cosP = Math.cos(phi);
      const vx = Math.cos(theta) * cosP * spd;
      const vy = (Math.sin(phi) + (element === 'fire' ? 0.4 : 0.15)) * spd;
      const vz = Math.sin(theta) * cosP * spd;

      this.spawnParticle({
        x: origin.x + (Math.random() - 0.5) * 0.25,
        y: origin.y + (Math.random() - 0.5) * 0.25,
        z: origin.z + (Math.random() - 0.5) * 0.25,
        vx,
        vy,
        vz,
        colorHex: palette[i % palette.length],
        life: 0.28 + Math.random() * 0.45,
        gravity: element === 'fire' ? -1.8 : element === 'ice' ? 5.2 : 1.4,
        drag: element === 'lightning' ? 5.5 : 2.6
      });
    }
  }

  emitDirectionalWake(origin, dir, element = 'arcane', count = 2) {
    const colors = {
      fire: ['#ff6822', '#ffd257'],
      ice: ['#62e5ff', '#e4fcff'],
      lightning: ['#8ab3ff', '#ffffff'],
      arcane: ['#55f0ff', '#d57cff']
    }[element] || ['#55f0ff'];

    for (let i = 0; i < count; i++) {
      const jitter = 0.65;
      this.spawnParticle({
        x: origin.x + (Math.random() - 0.5) * 0.18,
        y: origin.y + (Math.random() - 0.5) * 0.18,
        z: origin.z + (Math.random() - 0.5) * 0.18,
        vx: -dir.x * 1.4 + (Math.random() - 0.5) * jitter,
        vy: -dir.y * 1.4 + (Math.random() - 0.5) * jitter + (element === 'fire' ? 0.8 : 0),
        vz: -dir.z * 1.4 + (Math.random() - 0.5) * jitter,
        colorHex: colors[i % colors.length],
        life: 0.18 + Math.random() * 0.2,
        gravity: element === 'fire' ? -1.2 : 0.8,
        drag: 3.0
      });
    }
  }

  update(dt) {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    if (safeDt <= 0) return;

    let active = 0;
    const cap = this.activeBudget;
    for (let i = 0; i < cap; i++) {
      const rem = this._life[i];
      if (rem <= 0) continue;

      const nextRem = rem - safeDt;
      const i3 = i * 3;
      if (nextRem <= 0) {
        this._life[i] = 0;
        this._positions[i3 + 1] = -9999;
        this._colors[i3] = 0;
        this._colors[i3 + 1] = 0;
        this._colors[i3 + 2] = 0;
        continue;
      }

      active += 1;
      this._life[i] = nextRem;
      const dragFactor = Math.max(0.2, 1 - this._drag[i] * safeDt);
      this._velocities[i3] *= dragFactor;
      this._velocities[i3 + 1] = (this._velocities[i3 + 1] - this._gravity[i] * safeDt) * dragFactor;
      this._velocities[i3 + 2] *= dragFactor;

      this._positions[i3] += this._velocities[i3] * safeDt;
      this._positions[i3 + 1] += this._velocities[i3 + 1] * safeDt;
      this._positions[i3 + 2] += this._velocities[i3 + 2] * safeDt;

      const alphaFade = Math.max(0, Math.min(1, nextRem / this._maxLife[i]));
      this._colors[i3] = this._baseColors[i3] * alphaFade;
      this._colors[i3 + 1] = this._baseColors[i3 + 1] * alphaFade;
      this._colors[i3 + 2] = this._baseColors[i3 + 2] * alphaFade;
    }

    this._activeCount = active;
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  getActiveCount() {
    return this._activeCount;
  }

  clearAll() {
    for (let i = 0; i < this.maxParticles; i++) {
      this._life[i] = 0;
      this._positions[i * 3 + 1] = -9999;
      this._colors[i * 3] = 0;
      this._colors[i * 3 + 1] = 0;
      this._colors[i * 3 + 2] = 0;
    }
    this._activeCount = 0;
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  dispose() {
    this.scene?.remove(this.points);
    this.geometry.dispose();
    this.material.dispose();
  }
}

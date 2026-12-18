import { describe, it, expect } from 'vitest';
import { ResolutionScaler } from '../../src/engine/renderer/ResolutionScaler.js';

describe('ResolutionScaler', () => {
  it('scales down under sustained over-budget frame times and recovers with headroom', () => {
    const scaler = new ResolutionScaler({
      targetFps: 60,
      minScale: 0.65,
      maxScale: 1.0,
      initialScale: 1.0
    });

    // Simulate sustained 25 ms frames (~40 FPS)
    let downChanged = false;
    for (let i = 0; i < 40; i += 1) {
      const res = scaler.update(25.0);
      if (res.changed) downChanged = true;
    }

    expect(downChanged).toBe(true);
    expect(scaler.getActiveScale()).toBeLessThan(1.0);
    const reducedScale = scaler.getActiveScale();

    // Simulate sustained 8 ms frames (~125 FPS) beyond cooldown
    let upChanged = false;
    for (let i = 0; i < 160; i += 1) {
      const res = scaler.update(8.0);
      if (res.changed) upChanged = true;
    }

    expect(upChanged).toBe(true);
    expect(scaler.getActiveScale()).toBeGreaterThan(reducedScale);
  });

  it('honors manual scale override within clamped bounds', () => {
    const scaler = new ResolutionScaler({ minScale: 0.6, maxScale: 1.0, initialScale: 1.0 });
    scaler.setManualScale(0.4);
    expect(scaler.getActiveScale()).toBe(0.6);
    scaler.update(35);
    expect(scaler.getActiveScale()).toBe(0.6);
  });
});

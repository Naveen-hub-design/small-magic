import { describe, it, expect, vi } from 'vitest';
import { PerformanceMonitor } from '../../src/engine/renderer/PerformanceMonitor.js';

describe('PerformanceMonitor', () => {
  it('computes average FPS, average frame time, and 1% low FPS accurately', () => {
    // 99 frames at 16.0 ms, 1 spike frame at 40.0 ms
    const samples = Array(99).fill(16.0);
    samples.push(40.0);

    const metrics = PerformanceMonitor.computeFrameMetrics(samples);
    expect(metrics.sampleCount).toBe(100);
    expect(metrics.avgFrameTimeMs).toBeCloseTo(16.24, 2);
    expect(metrics.fps).toBeCloseTo(61.6, 1);
    expect(metrics.onePercentLowFps).toBe(25);
  });

  it('runs a timed benchmark capture and invokes completion callback', () => {
    const monitor = new PerformanceMonitor();
    const onDone = vi.fn();
    monitor.startBenchmark(0.1, onDone);

    for (let i = 0; i < 8; i += 1) {
      monitor.recordFrame(
        16.6,
        { sceneDrawCalls: 42, sceneTriangles: 120000, totalDrawCalls: 48, totalTriangles: 120010 },
        { totalEstimatedMB: 210, textureMemoryMB: 45, budget: { withinAppBudget: true } },
        { internalScale: 1.0, renderWidth: 1920, renderHeight: 1080 }
      );
    }

    expect(onDone).toHaveBeenCalledTimes(1);
    const result = monitor.getLastBenchmarkResult();
    expect(result.avgSceneDrawCalls).toBe(42);
    expect(result.avgSceneTriangles).toBe(120000);
    expect(result.fps).toBeGreaterThan(55);
  });
});

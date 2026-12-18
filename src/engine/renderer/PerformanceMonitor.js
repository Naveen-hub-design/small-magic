/**
 * Collects frame timings, 1% low FPS, draw calls, triangles,
 * JS heap residency, GPU memory estimates, and timed benchmark runs.
 */
export class PerformanceMonitor {
  /**
   * @param {{ windowSize?: number }} [options]
   */
  constructor(options = {}) {
    this.windowSize = options.windowSize ?? 300;
    this.frameTimes = [];
    this.loadingTimeMs = 0;

    this._benchmarkActive = false;
    this._benchmarkSamples = [];
    this._benchmarkRemainingMs = 0;
    this._benchmarkDurationMs = 0;
    this._lastBenchmarkResult = null;
    this._onBenchmarkComplete = null;

    this._latestSnapshot = {
      fps: 0,
      avgFrameTimeMs: 0,
      onePercentLowFps: 0,
      minFrameTimeMs: 0,
      maxFrameTimeMs: 0,
      sampleCount: 0,
      sceneDrawCalls: 0,
      sceneTriangles: 0,
      totalDrawCalls: 0,
      totalTriangles: 0,
      programs: 0,
      geometries: 0,
      textures: 0,
      jsHeapMB: null,
      jsHeapLimitMB: null,
      gpuMemoryMB: 0,
      textureMemoryMB: 0,
      internalScale: 1,
      renderWidth: 0,
      renderHeight: 0,
      loadingTimeMs: 0
    };
  }

  setLoadingTimeMs(ms) {
    this.loadingTimeMs = Number(ms.toFixed(2));
    this._latestSnapshot.loadingTimeMs = this.loadingTimeMs;
  }

  resetRollingWindow() {
    this.frameTimes.length = 0;
  }

  /**
   * Starts a deterministic timed benchmark capture.
   * @param {number} durationSeconds
   * @param {(result: any) => void} [onComplete]
   */
  startBenchmark(durationSeconds = 5, onComplete = null) {
    this._benchmarkActive = true;
    this._benchmarkSamples = [];
    this._benchmarkDurationMs = durationSeconds * 1000;
    this._benchmarkRemainingMs = this._benchmarkDurationMs;
    this._onBenchmarkComplete = onComplete;
  }

  isBenchmarkRunning() {
    return this._benchmarkActive;
  }

  getBenchmarkProgress() {
    if (!this._benchmarkActive || this._benchmarkDurationMs <= 0) return 0;
    return Math.min(1, 1 - this._benchmarkRemainingMs / this._benchmarkDurationMs);
  }

  getLastBenchmarkResult() {
    return this._lastBenchmarkResult;
  }

  /**
   * Records a rendered frame and updates rolling + benchmark metrics.
   *
   * @param {number} frameTimeMs
   * @param {Record<string, any>} renderStats
   * @param {Record<string, any>} gpuReport
   * @param {{ internalScale: number, renderWidth: number, renderHeight: number }} viewportInfo
   */
  recordFrame(frameTimeMs, renderStats, gpuReport, viewportInfo) {
    const safeMs = Math.max(0.1, Math.min(500, frameTimeMs));
    this.frameTimes.push(safeMs);
    if (this.frameTimes.length > this.windowSize) {
      this.frameTimes.shift();
    }

    const metrics = PerformanceMonitor.computeFrameMetrics(this.frameTimes);

    let jsHeapMB = null;
    let jsHeapLimitMB = null;
    if (typeof performance !== 'undefined' && performance.memory) {
      jsHeapMB = Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(2));
      jsHeapLimitMB = Number((performance.memory.jsHeapSizeLimit / (1024 * 1024)).toFixed(2));
    }

    this._latestSnapshot = {
      ...metrics,
      sceneDrawCalls: renderStats?.sceneDrawCalls ?? 0,
      sceneTriangles: renderStats?.sceneTriangles ?? 0,
      totalDrawCalls: renderStats?.totalDrawCalls ?? 0,
      totalTriangles: renderStats?.totalTriangles ?? 0,
      programs: renderStats?.programs ?? 0,
      geometries: renderStats?.geometries ?? 0,
      textures: renderStats?.textures ?? 0,
      jsHeapMB,
      jsHeapLimitMB,
      gpuMemoryMB: gpuReport?.totalEstimatedMB ?? 0,
      textureMemoryMB: gpuReport?.textureMemoryMB ?? 0,
      budgetCompliance: gpuReport?.budget ?? null,
      internalScale: viewportInfo?.internalScale ?? 1,
      renderWidth: viewportInfo?.renderWidth ?? 0,
      renderHeight: viewportInfo?.renderHeight ?? 0,
      loadingTimeMs: this.loadingTimeMs
    };

    if (this._benchmarkActive) {
      this._benchmarkSamples.push({
        frameTimeMs: safeMs,
        sceneDrawCalls: this._latestSnapshot.sceneDrawCalls,
        sceneTriangles: this._latestSnapshot.sceneTriangles,
        totalDrawCalls: this._latestSnapshot.totalDrawCalls,
        totalTriangles: this._latestSnapshot.totalTriangles,
        internalScale: this._latestSnapshot.internalScale
      });
      this._benchmarkRemainingMs -= safeMs;
      if (this._benchmarkRemainingMs <= 0) {
        this._finishBenchmark();
      }
    }

    return this._latestSnapshot;
  }

  _finishBenchmark() {
    this._benchmarkActive = false;
    const rawTimes = this._benchmarkSamples.map((s) => s.frameTimeMs);
    const frameMetrics = PerformanceMonitor.computeFrameMetrics(rawTimes);
    const avgDraws = Math.round(
      this._benchmarkSamples.reduce((a, b) => a + b.sceneDrawCalls, 0) /
        Math.max(1, this._benchmarkSamples.length)
    );
    const avgTris = Math.round(
      this._benchmarkSamples.reduce((a, b) => a + b.sceneTriangles, 0) /
        Math.max(1, this._benchmarkSamples.length)
    );

    this._lastBenchmarkResult = {
      completedAt: new Date().toISOString(),
      durationMs: this._benchmarkDurationMs,
      ...frameMetrics,
      avgSceneDrawCalls: avgDraws,
      avgSceneTriangles: avgTris,
      totalDrawCalls: this._latestSnapshot.totalDrawCalls,
      gpuMemoryMB: this._latestSnapshot.gpuMemoryMB,
      textureMemoryMB: this._latestSnapshot.textureMemoryMB,
      jsHeapMB: this._latestSnapshot.jsHeapMB,
      renderWidth: this._latestSnapshot.renderWidth,
      renderHeight: this._latestSnapshot.renderHeight,
      internalScale: this._latestSnapshot.internalScale,
      loadingTimeMs: this.loadingTimeMs
    };

    if (this._onBenchmarkComplete) {
      this._onBenchmarkComplete(this._lastBenchmarkResult);
      this._onBenchmarkComplete = null;
    }
  }

  getSnapshot() {
    return { ...this._latestSnapshot };
  }

  /**
   * Computes average FPS, average frame time, and 1% low FPS from frame durations (ms).
   * @param {number[]} samplesMs
   */
  static computeFrameMetrics(samplesMs) {
    if (!samplesMs || samplesMs.length === 0) {
      return {
        fps: 0,
        avgFrameTimeMs: 0,
        onePercentLowFps: 0,
        minFrameTimeMs: 0,
        maxFrameTimeMs: 0,
        sampleCount: 0
      };
    }

    let sum = 0;
    let min = Infinity;
    let max = 0;
    for (let i = 0; i < samplesMs.length; i += 1) {
      const val = samplesMs[i];
      sum += val;
      if (val < min) min = val;
      if (val > max) max = val;
    }

    const avgMs = sum / samplesMs.length;
    const sortedDesc = [...samplesMs].sort((a, b) => b - a);
    const tailCount = Math.max(1, Math.ceil(sortedDesc.length * 0.01));
    let tailSum = 0;
    for (let i = 0; i < tailCount; i += 1) {
      tailSum += sortedDesc[i];
    }
    const onePercentWorstMs = tailSum / tailCount;

    return {
      fps: Number((1000 / avgMs).toFixed(1)),
      avgFrameTimeMs: Number(avgMs.toFixed(2)),
      onePercentLowFps: Number((1000 / onePercentWorstMs).toFixed(1)),
      minFrameTimeMs: Number(min.toFixed(2)),
      maxFrameTimeMs: Number(max.toFixed(2)),
      sampleCount: samplesMs.length
    };
  }
}

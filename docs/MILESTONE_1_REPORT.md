# Magic Game Engine — Milestone 1 Report

**Status:** Complete (Implemented, Built, Unit-Tested, and Verified in Google Chrome at 1920×1080)  
**Date:** 2026-12-19  
**Git Baseline Tag:** `baseline-pre-m1` (`backups/baseline-pre-m1.bundle`)

---

## 1. Workspace & Environment Inspection Report

| Item | Observed Value |
| :--- | :--- |
| **Workspace** | `d:\New magic game` (0 pre-existing files prior to M1) |
| **Operating System** | Microsoft Windows 11 Home Single Language (Build 26300, 64-bit) |
| **Machine / CPU** | Acer Nitro NL16-71G · 13th Gen Intel Core i5-13420H (8 cores / 12 logical processors) |
| **System Memory** | 15.71 GB RAM |
| **GPUs Detected** | NVIDIA GeForce RTX 3050 6GB Laptop GPU (`6144 MiB`, Driver `621.47`) + Intel UHD Graphics (Driver `32.0.101.5972`) |
| **Node.js / npm** | `v24.14.0` / `11.9.0` |
| **Git / Python** | `git version 2.55.0.windows.1` / `Python 3.14.3` |
| **Blender** | Not installed (`where.exe blender` returned not found) |
| **Browsers Installed** | Google Chrome `159.0.8154.59`, Microsoft Edge `159.0.4402.55` |
| **Disk Free Space** | `C:\` `11.64 GB` free · `D:\` `75.97 GB` free (post-install) |
| **Installed Pinned Packages** | `three@0.187.0`, `vite@7.3.8`, `vitest@4.1.12`, `playwright@1.66.1`, `@playwright/test@1.66.1`, `jsdom@29.0.2`, `overrides: { esbuild: 0.28.2, rollup: npm:@rollup/wasm-node@4.71.1 }` |
| **Security Audit** | `npm audit`: 0 vulnerabilities |

### Environment / Tooling Issues Encountered & Resolved
1. **Windows Application Control blocking native `.node` addons**: Both `@rolldown/binding-win32-x64-msvc` (Vite 8) and `@rollup/rollup-win32-x64-msvc` (Vite 7) were blocked by local Windows Application Control policy (`ERR_DLOPEN_FAILED`). Resolved cleanly by pinning `vite@7.3.8`, `vitest@4.1.12`, and overriding `rollup` to the official pure-WASM `@rollup/wasm-node@4.71.1` package (leaving `esbuild.exe` `0.28.2` intact, which passes policy).
2. **Switchable Laptop Graphics (Optimus)**: Default Chrome headless/windowed launch selected Intel UHD Graphics (`~12–18 FPS` on High). Passing `--force_high_performance_gpu` in Playwright (and instructing users/Electron in future milestones) routes Chrome to the NVIDIA GeForce RTX 3050 6GB Laptop GPU (`60 FPS` across all profiles).
3. **WebGPU `ShaderMaterial` Compatibility**: Testing `?renderer=webgpu` flagged `THREE.NodeBuilder: Material "ShaderMaterial" is not compatible` on the 3 custom GLSL materials (sky, water, particles). Added lazy-loaded TSL `NodeMaterial` equivalents in `src/engine/renderer/WebGPUNodeMaterials.js` so both WebGL 2 and experimental WebGPU render cleanly with zero console errors.

---

## 2. Backup Created

- `backups/pre-milestone-1-snapshot.json` — Hardware and workspace pre-M1 inventory.
- Git repository initialized on branch `main`, committed and tagged `baseline-pre-m1`, exported to `backups/baseline-pre-m1.bundle`.

---

## 3. Milestone 1 Architecture Implemented

### Core Config & Budgets
- `src/engine/config/GPUBudgets.js`: Defines explicit engineering limits for `INTEGRATED_FALLBACK`, `RTX_2050_4GB` (2.5–3 GB app / 640–819 MB texture), `RTX_3050_4GB`, `RTX_3050_6GB` (4.0–4.5 GB app / 1.25–1.5 GB texture), and `HIGH_END_DISCRETE`. Ambiguous `RTX 3050` strings conservatively default to `RTX_3050_4GB` unless 6 GB metadata or an explicit override is provided.
- `src/engine/config/GraphicsProfiles.js`: Implements `LOW`, `MEDIUM`, `HIGH`, and `ULTRA` profiles controlling adaptive internal resolution bounds, shadow map sizes (`1024`–`3072`), max shadow casters (`16`–`128`), anisotropic filtering (`2x`–`16x`), GTAO, HDR bloom, color grading, FXAA, LOD distance scaling, and foliage/particle densities.

### Modular Rendering Subsystem (`src/engine/renderer/`)
- `RendererCapabilities.js`: Non-destructive synchronous WebGL 2 + async WebGPU capability probing (`MAX_TEXTURE_SIZE`, `MAX_SAMPLES`, anisotropy, float/half-float render targets, GPU classification, WebGPU adapter limits/features).
- `RendererAbstraction.js`: Engine-agnostic interface decoupling scene/world logic from backend APIs.
- `WebGLRendererAdapter.js`: Production WebGL 2 baseline with ACES Filmic tone mapping, `PCFSoftShadowMap`, accurate scene-vs-total draw/triangle accounting (`info.autoReset = false`), shader precompilation, and `webglcontextlost`/`webglcontextrestored` handling.
- `WebGPURendererAdapter.js`: Experimental WebGPU adapter dynamically loading `three/webgpu` (`?renderer=webgpu`), independently testable without impacting WebGL 2 startup or bundle size.
- `WebGPUNodeMaterials.js`: Lazy-loaded TSL `NodeMaterial` shaders for Sky, Water, and Arcane Motes when running on WebGPU.
- `RendererFactory.js`: Selects requested backend (`webgl2` default, `webgpu` opt-in) with deterministic fallback to WebGL 2.
- `MaterialLibrary.js`: Deterministic procedural PBR texture synthesis (tileable albedo, Sobel tangent-space normal maps, roughness, AO, and emissive rune masks) for carved masonry, meadow turf, oak bark, slate roof shingles, weathered granite, hand-troweled lime plaster, and runic bronze-gold.
- `LightingManager.js`: Directional sun key light, sky/ground hemisphere bounce, cool twilight rim fill, PMREM indirect IBL dome baking, and animated dynamic point lights.
- `ShadowManager.js`: Selective shadow caster prioritization (`userData.shadowPriority`) with caster limits and shadow frustum texel snapping.
- `PostProcessingPipeline.js`: `HalfFloatType` HDR `EffectComposer` running `RenderPass` → half-resolution selective `GTAOPass` → `UnrealBloomPass` → custom `MagicColorGradingShader` + vignette → ACES `OutputPass` → `FXAAPass`.
- `ResolutionScaler.js`: EMA frame-time adaptive scaler targeting 60 FPS with hysteresis cooldowns.
- `GPUResourceManager.js`: Tracks geometry, texture, material, and render-target residency against GPU tier budgets with category-based disposal.
- `PerformanceMonitor.js`: Rolling window FPS, average frame time, 1% low FPS, draw calls, triangles, JS heap, GPU residency estimates, and timed benchmark runner.
- `EnvironmentRenderer.js`: GLSL sky dome with drifting FBM clouds & aurora ribbon, exponential atmospheric fog, distant mountain horizon silhouette, and custom GLSL arcane pond water with Fresnel reflections, caustics, and shoreline foam.

### Benchmark Environment & Platform Wrapper
- `src/world/BenchmarkSanctumScene.js`: **Arcane Meadow Sanctum** — sculpted heightfield terrain, tiered octagonal runic stone dais & fluted 3-tier LOD pillars with seated arches, levitating arcane crystal & orbiting astrolabe, twin fire braziers, wizard's hamlet cottage with grounded stone stairs and glowing mullioned windows, gnarled oak trees with 3-tier LODs & vertex-swaying smooth canopies, mossy boulders, pond cattail reeds, 4-blade wind-animated instanced grass tufts, 5-petal wildflowers, and drifting additive arcane motes.
- `src/engine/EngineCore.js`: Orchestrates renderer lifecycle, profile switching, adaptive resolution, cinematic/orbit camera modes, and per-phase boot profiling.
- `src/platform/browser/BrowserPlatform.js` & `BenchmarkHUD.js`: Responsive 1920×1080 browser host with live telemetry HUD, profile/GPU-tier/backend selectors, fullscreen toggle, and `window.__MAGIC_ENGINE__` QA bridge.

---

## 4. Verification & Benchmark Measurements

### Automated Unit Tests (`npm test`)
- **6 test files, 14 tests passed (`309 ms`)**:
  - `tests/unit/GraphicsProfiles.test.js` (4 tests)
  - `tests/unit/RendererCapabilities.test.js` (2 tests)
  - `tests/unit/RendererFactory.test.js` (3 tests)
  - `tests/unit/GPUResourceManager.test.js` (1 test)
  - `tests/unit/ResolutionScaler.test.js` (2 tests)
  - `tests/unit/PerformanceMonitor.test.js` (2 tests)

### Production Build (`npm run build`)
- `vite build` (`v7.3.8`) succeeded in `1.96 s`:
  - `dist/index.html` (`6.17 kB`)
  - `dist/assets/index-*.js` (`105.07 kB`, gzip `31.07 kB`)
  - `dist/assets/three-core-*.js` (`824.16 kB`, gzip `208.94 kB`)
  - `dist/assets/three-webgpu-*.js` (`755.96 kB`, gzip `209.97 kB`, lazy-loaded only on `?renderer=webgpu`)

### Chrome Verification & Benchmark Telemetry (`npm run test:e2e`)
- **Browser**: Chrome `159.0.8154.59` at `1920×1080`
- **Active GPU**: `ANGLE (NVIDIA, NVIDIA GeForce RTX 3050 6GB Laptop GPU (0x000025AC) Direct3D11 vs_5_0 ps_5_0, D3D11)`
- **WebGL 2 Boot Time**: `1910.3 ms` (`probe: 753.1 ms`, `rendererInit: 101.1 ms`, `iblAndPostProcess: 179.9 ms`, `worldBuild: 553.4 ms`, `shaderCompile: 319.9 ms`)
- **Experimental WebGPU Test (`?renderer=webgpu`)**: Active backend `webgpu` (`nvidia ampere`, `maxTextureDimension2D: 16384`, 22 features), `0` console errors, `0` page errors.

| Profile | Backend | Internal Res | Avg FPS | 1% Low FPS | Avg Frame Time | Scene Draws (Total) | Scene Triangles | Est. GPU Res | JS Heap |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **LOW** | WebGL 2 | 1498×842 (78%) | **60.0** | 59.5 | 16.67 ms | 178 (195) | 114,767 | 53.12 MB | 29.33 MB |
| **MEDIUM** | WebGL 2 | 1766×994 (92%) | **60.0** | 57.5 | 16.67 ms | 195 (216) | 168,462 | 64.41 MB | 29.86 MB |
| **HIGH** | WebGL 2 | 1920×1080 (100%) | **60.0** | 57.6 | 16.67 ms | 211 (443) | 244,965 | 71.70 MB | 20.66 MB |
| **ULTRA** | WebGL 2 | 1920×1080 (100%) | **60.0** | 58.3 | 16.67 ms | 234 (489) | 327,812 | 71.70 MB | 22.17 MB |

*(Note: Frame rate is cleanly vsync-paced at the display's 60 Hz refresh rate; WebGPU also verified running live at ~59.5 FPS at 1920×1080.)*

---

## 5. Next Milestone

**Milestone 2 — Premium Graphics Benchmark Environment & Asset Pipeline Foundation**:
- Expand the benchmark scene with detailed interactive/destructible structures, higher-detail hero prop crafting, enhanced atmospheric weather/wind zones, instanced asset streaming & culling validation, and install/integrate geometry/texture compression (`meshopt`/KTX2) and asset validation tooling.

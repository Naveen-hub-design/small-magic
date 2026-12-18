# Magic Game Engine — Milestone 2 Report

**Status:** Complete (Implemented, Built, Asset-Validated, Unit-Tested, and Verified in Google Chrome at 1920×1080)  
**Date:** 2026-12-19  
**Git Milestone 1 Commit:** `7edf498` (Tag: `milestone-1-verified`)  
**Git Milestone 2 Implementation Commit:** `e424d7e` (`e424d7e492f66991ca5696dd7d90a90852c6a9e1`)  
**Pre-Milestone-2 Backup:** `backups/pre-milestone-2.bundle` + `backups/pre-milestone-2-snapshot.json`

---

## 1. Executive Summary

Milestone 2 transforms **Arcane Meadow Sanctum** from a foundational Milestone 1 rendering testbed into a multi-landmark, asset-streamed, weather-reactive 3D fantasy environment backed by an automated **Meshopt + BasisU KTX2** asset pipeline, explicit frustum culling with hysteresis LODs, dynamic time-of-day transitions, interactive pond/brook water, reusable GPU-instanced vegetation, and pooled destruction scaffolding (without pretending Rapier runtime physics is integrated yet).

All **12 unit test suites (24 tests)**, asset validation (`0 errors`, `0 warnings`), Vite production build (`2.34 s`), and Chrome 1920×1080 Playwright verification (`0` console errors, `0` page errors) passed on the target RTX 3050 6GB Laptop GPU.

---

## 2. Implemented Features

### 2.1 Environment Architecture & Hero Assets
- **Wizard's Hamlet Cottage**: Upgraded with timber porch canopy, chimney cap, wooden window sill flower boxes, porch bench, stacked firewood, grounded stone stairs, and contact shadow decals.
- **Arcane Sanctum Monument**: Retained and enhanced with 8 carved rune pedestal stanchions featuring levitating golden octahedron crystals surrounding the central astrolabe dais.
- **Arched Stone Bridge & Outflow Brook**: Carved southward brook channel from the Arcane Pond spanned by a multi-LOD compressed `stone_bridge_arch` GLB asset with raised side parapet railings.
- **Hero Architecture (Compressed GLB + KTX2)**: Twin `sanctum_obelisk` rune obelisks flanking the plaza, two `arcane_waystone_arch` gateways (Eastern Shrine & Northern Ruins), four weathered `ancient_ruin_column` pillars on the ridge, and four `bridge_lantern_post` lamps with glowing amber bulbs and warm dynamic point lights.
- **Sculpted Cliffs & Stepped Pathways**: Stratified cliff outcrops framing the valley horizon plus instanced stone flagstone pathways linking the cottage, sanctum, bridge, eastern shrine, and northern ruins.

### 2.2 Reusable Vegetation System (`src/engine/world/VegetationSystem.js`)
- Supports **Oak & Pine Trees** (3-tier LODs + contact shadows), **4-quadrant spatial-chunked Grass Tufts**, **5-petal Wildflowers**, **Forest Ferns**, **multi-lobe Shrubs/Bushes**, and **Shoreline Cattail Reeds**.
- Driven by shared wind shader uniforms (`uTime`, `uWindDir`, `uWindSpeed`, `uGustStrength`) with per-instance spatial phase variation so foliage never sways identically.
- Profile-scaled density budgets across `LOW`, `MEDIUM`, `HIGH`, and `ULTRA`.

### 2.3 Cinematic Lighting & Time-of-Day (`src/engine/renderer/LightingManager.js`)
- Added smooth cross-faded presets: `DAWN`, `GOLDEN_HOUR`, `HIGH_NOON`, and `TWILIGHT_ARCANE`.
- Dynamically updates directional sun position/color/intensity (with shadow frustum texel snapping via `ShadowManager.setSunPosition()`), hemisphere sky/ground bounce, twilight rim fill, sky dome gradients, exponential fog, and weather-modulated magical point light intensities.
- Added radial soft ambient-occlusion contact shadow decals (`MaterialLibrary.getContactShadowMaterial()`).

### 2.4 Weather & Atmosphere (`src/engine/world/WeatherSystem.js`)
- Presets: `CLEAR_MEADOW`, `MISTY_BREEZE`, `ARCANE_STORM`, and `TWILIGHT_BLOOM`.
- Localized wind zones (`sanctum_vortex` swirl + `ridge_channel` boost) queryable via `sampleWindAt(x, z)`.
- Fixed-pool GPU rain streaks (camera-following), ambient dust motes, and pooled expanding rain-splash rings on the pond water surface.
- Rain dynamically triggers expanding wave ripples on the pond water shader.

### 2.5 Upgraded Water System (`src/engine/renderer/EnvironmentRenderer.js`)
- Unified GLSL shader powering both **Arcane Pond** and **Outflow Brook** (`createArcaneStream()`).
- Hardware-profile-scaled `uWaterQuality` (`0` = LOW simplified reflection/no caustics, `1` = MEDIUM caustics + ripple rings, `2` = HIGH/ULTRA full shimmer + ripples) without requiring expensive planar reflections.
- Supports up to 6 concurrent dynamic ripples triggered by rain or pointer clicks.

### 2.6 Automated Asset Pipeline (`tools/assets/` & `src/engine/assets/`)
- **`generateSourceAssets.mjs`**: Synthesizes 7 original multi-LOD (`LOD0`–`LOD2`) assets across `hero`, `standard`, and `environment` categories using `MeshoptSimplifier`, preserving uncompressed `.glb` and `.png` sources under `assets/source/`.
- **`buildAssets.mjs`**: Validates geometry attributes (`POSITION`, `NORMAL`, `TEXCOORD_0`), finite bounds, PBR materials, textures, and monotonic LOD reduction via `AssetValidator.js`; compresses textures to BasisU KTX2 (`UASTC` for hero/normal maps, `ETC1S` for standard/env albedo & ORM) with Zstd supercompression and geometry to `EXT_meshopt_compression` (`QUANTIZE`).
- Emits `public/assets/manifest.json`, `public/assets/asset-report.json`, and `docs/ASSET_LICENSES.md`.
- **`AssetStreamingManager.js`**: Loads compressed GLBs via `GLTFLoader` + `KTX2Loader` + `MeshoptDecoder`, builds shared `THREE.LOD` hierarchies, registers memory with `GPUResourceManager`, performs spatial distance-based streaming (attach/detach anchors), and deduplicates GPU disposal on unload/eviction.

### 2.7 Frustum Culling & Hysteresis LOD (`src/engine/renderer/CullingSystem.js`)
- World-space bounding-sphere frustum culling + max-distance cutoff for vegetation chunks, trees, cliffs, and placed GLB props.
- Hysteresis margin (`2.0–2.5 m`) prevents boundary LOD popping when orbiting near transition thresholds.

### 2.8 Destruction Scaffolding (`src/engine/physics/DestructionSystem.js`)
- **Honest Implementation Status**: **Rapier 3D runtime physics is NOT yet integrated** (`collider.isRapierBacked === false`, scheduled for Milestone 5).
- Provides reusable destructible prop registration (3 breakable wooden crates, 3 runic terracotta/stone urns), Rapier-ready collider descriptors (`shape`, `halfExtents`, `mass`, `friction`, `restitution`, `fractureThreshold`), fixed-capacity pooled instanced wood/stone debris (`96` each), pooled impact spark particles (`180`), click-to-fracture raycasting, and deterministic reset lifecycle.

---

## 3. Architecture & File Inventory

### New Files Added
- `src/engine/assets/AssetValidator.js`
- `src/engine/assets/AssetStreamingManager.js`
- `src/engine/renderer/CullingSystem.js`
- `src/engine/world/VegetationSystem.js`
- `src/engine/world/WeatherSystem.js`
- `src/engine/physics/DestructionSystem.js`
- `tools/assets/generateSourceAssets.mjs`
- `tools/assets/buildAssets.mjs`
- `docs/ASSET_LICENSES.md`
- `docs/screenshots/m2/*.png` (8 verified 1920×1080 screenshots)
- `assets/source/` (7 uncompressed `.glb` + 16 `.png` source textures)
- `public/assets/` (7 Meshopt+KTX2 `.glb` + 16 `.ktx2` textures + `manifest.json` + `asset-report.json`)
- `public/basis/` (`basis_transcoder.js`, `basis_transcoder.wasm`)
- `backups/pre-milestone-2-snapshot.json`
- New unit test suites:
  - `tests/unit/AssetPipeline.test.js`
  - `tests/unit/AssetStreaming.test.js`
  - `tests/unit/CullingAndLOD.test.js`
  - `tests/unit/DestructionSystem.test.js`
  - `tests/unit/VegetationSystem.test.js`
  - `tests/unit/WeatherAndLighting.test.js`

### Modified Files
- `package.json`, `package-lock.json` (pinned devDeps: `@gltf-transform/core@4.5.1`, `@gltf-transform/extensions@4.5.1`, `meshoptimizer@1.3.0`, `ktx2-encoder@0.6.0`, `fast-png@8.0.0`, plus `assets:generate`, `assets:build`, `assets:validate` scripts)
- `index.html` (title & HUD select-grid styling)
- `src/engine/EngineCore.js` (integrated streaming, culling, weather, time-of-day, destruction, click raycasting)
- `src/engine/renderer/MaterialLibrary.js` (added contact shadow decal material)
- `src/engine/renderer/LightingManager.js` (added Time-of-Day transitions & weather modifiers)
- `src/engine/renderer/ShadowManager.js` (added `setSunPosition()`)
- `src/engine/renderer/EnvironmentRenderer.js` (added brook stream, ripple distortion, weather/lighting sync)
- `src/engine/renderer/WebGPUNodeMaterials.js` (added TSL material support for stream, dust, and rain)
- `src/world/BenchmarkSanctumScene.js` (upgraded architecture, pathways, cliffs, vegetation, compressed GLB placement)
- `src/platform/browser/BenchmarkHUD.js` & `BrowserPlatform.js` (added Time-of-Day, Weather, Break/Reset Prop controls & QA bridge)
- `tests/unit/GraphicsProfiles.test.js` (expanded profile consistency assertions)
- `tests/e2e/benchmark-chrome.spec.js` (expanded M2 verification & screenshot capture)

---

## 4. Asset Inventory & Compression Results

All 7 assets are original works created by the Magic Game Engine procedural pipeline and licensed under **CC0-1.0**.

| Asset ID | Category | License | LOD0 → LOD1 → LOD2 Tris | Source KB | Compressed KB | Ratio |
| :--- | :--- | :--- | :--- | ---: | ---: | ---: |
| `sanctum_obelisk` | `hero` | `CC0-1.0` | `864 → 469 → 239` | 796.8 | 701.9 | 0.881 |
| `arcane_waystone_arch` | `hero` | `CC0-1.0` | `860 → 480 → 240` | 793.3 | 696.7 | 0.878 |
| `destructible_crate` | `standard` | `CC0-1.0` | `384 → 214 → 106` | 178.0 | 95.9 | 0.539 |
| `destructible_urn` | `standard` | `CC0-1.0` | `648 → 362 → 180` | 244.2 | 108.2 | 0.443 |
| `bridge_lantern_post` | `standard` | `CC0-1.0` | `540 → 302 → 151` | 188.8 | 105.5 | 0.559 |
| `ancient_ruin_column` | `environment` | `CC0-1.0` | `420 → 234 → 117` | 220.9 | 102.7 | 0.465 |
| `stone_bridge_arch` | `environment` | `CC0-1.0` | `1136 → 636 → 318` | 555.9 | 309.3 | 0.556 |
| **Total** | **3 categories** | **CC0-1.0** | **20 active instances** | **2978.0 KB** | **2120.2 KB** | **0.712** |

Full license attribution (including Basis Universal Apache-2.0 and Meshoptimizer MIT runtime decoders) is maintained in `docs/ASSET_LICENSES.md`.

---

## 5. Visual Screenshots (1920×1080 Chrome)

Archived in `docs/screenshots/m2/`:
- `m2-high-hud.png` — Golden Afternoon High profile with telemetry HUD (culling, LODs, props, weather/ToD controls).
- `m2-high-clean-sanctum.png` — Clean unobstructed showcase view framing the bridge, brook, obelisks, sanctum, cottage, and ruins.
- `m2-high-clean-bridge.png` — Arched stone bridge, pond-to-brook transition, shoreline reeds, and eastern ruins.
- `m2-high-clean-cottage.png` — Wizard cottage entrance, grounded stairs, flower boxes, porch canopy, and stepping stones.
- `m2-storm-rain-clean.png` — `ARCANE_STORM` weather (rain streaks, dense fog, overcast sky, expanding pond ripples, fractured debris).
- `m2-twilight-clean.png` — `TWILIGHT_ARCANE` lighting preset highlighting glowing runes, lanterns, and crystal core.
- `m2-low-hud.png` — `LOW` profile (1498×842, reduced vegetation/water quality, consistent art direction).
- `m2-ultra-hud.png` — `ULTRA` profile (1920×1080, max vegetation density, shadows, and post-processing).

---

## 6. Test & Build Verification

- **`npm run assets:validate`**: **PASS** (`valid: true`, `7` assets across `hero: 2, standard: 3, environment: 2`, `0` errors, `0` warnings, `118.5 ms`).
- **`npm test` (Vitest 4.1.12)**: **PASS** — **12 test files / 24 tests passed** (`593 ms` total, `195 ms` test execution).
- **`npm run build` (Vite 7.3.8)**: **PASS** (`2.34 s`):
  - `dist/assets/index-*.js` (`160.60 kB`, gzip `46.84 kB`)
  - `dist/assets/three-core-*.js` (`957.19 kB`, gzip `253.80 kB`)
  - `dist/assets/three-webgpu-*.js` (`755.96 kB`, gzip `209.97 kB`, lazy-loaded)
  - `dist/assets/basis_transcoder.wasm` (`527.33 kB`, gzip `247.62 kB`)
- **`npx playwright test` (Chrome 159.0.8154.59)**: **PASS** (`36.1 s`, `0` console errors, `0` page errors).
  - Verified live WebGL 2 + experimental `?renderer=webgpu` (`webgpu` active backend, zero fallback needed on RTX 3050).
  - Verified destruction fracture/debris/particle pools (`2` props fractured → `28` active debris, `48` active particles, clean reset).

---

## 7. Performance Measurements & Comparison vs. Milestone 1

**Test Hardware:** Acer Nitro NL16-71G · Intel Core i5-13420H · 15.71 GB RAM · **NVIDIA GeForce RTX 3050 6GB Laptop GPU** (Driver `621.47`)  
**Output:** `1920×1080` in Google Chrome (`--force_high_performance_gpu`)  
*(Note: RTX 2050 4GB and RTX 3050 4GB laptop hardware were **not** physically tested; their budget tiers remain conservative until real hardware verification is available.)*

| Profile | Milestone | Internal Res | Avg FPS | 1% Low FPS | Avg Frame Time | Scene Draws (Total) | Scene Tris | Est. GPU Res (Tex) | JS Heap |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **LOW** | M1 | 1498×842 (78%) | 60.0 | 59.5 | 16.67 ms | 178 (195) | 114,767 | 53.12 MB (22.0 MB) | 29.33 MB |
| **LOW** | **M2** | 1498×842 (78%) | **61.8** | 57.5 | 16.18 ms | 273 (286) | 144,268 | 93.05 MB (60.96 MB) | 38.03 MB |
| **MEDIUM** | M1 | 1766×994 (92%) | 60.0 | 57.5 | 16.67 ms | 195 (216) | 168,462 | 64.41 MB (22.0 MB) | 29.86 MB |
| **MEDIUM** | **M2** | 1766×994 (92%) | **60.1** | 59.3 | 16.63 ms | 284 (298) | 213,630 | 104.35 MB (60.96 MB) | 34.45 MB |
| **HIGH** | M1 | 1920×1080 (100%) | 60.0 | 57.6 | 16.67 ms | 211 (443) | 244,965 | 71.70 MB (22.0 MB) | 20.66 MB |
| **HIGH** | **M2** | 1920×1080 (100%) | **60.9** | 59.5 | 16.42 ms | 298 (605) | 312,584 | 111.64 MB (60.96 MB) | 42.94 MB |
| **ULTRA** | M1 | 1920×1080 (100%) | 60.0 | 58.3 | 16.67 ms | 234 (489) | 327,812 | 71.70 MB (22.0 MB) | 22.17 MB |
| **ULTRA** | **M2** | 1920×1080 (100%) | **61.7** | 58.0 | 16.20 ms | 326 (654) | 400,573 | 111.64 MB (60.96 MB) | 40.17 MB |

- **Boot Time**: M1 `1910.3 ms` → M2 `2513.7 ms` (`+603 ms` to fetch manifest, decode 7 Meshopt+KTX2 GLBs, build extra flora, and compile shaders).
- **Culling Active**: `34/38` tracked nodes visible (`4` culled) at showcase angle; `42` managed LOD objects distributed smoothly across LOD0 (`11`–`17`), LOD1 (`15`–`24`), and LOD2 (`0`–`17`).
- **GPU Memory Observations & Limitations**: Estimated GPU residency rose from `71.7 MB` to `111.64 MB` (`60.96 MB` textures) — well inside the `RTX_2050_4GB` (`2.5–3 GB` app / `640–819 MB` texture) and `RTX_3050_6GB` (`4.0–4.5 GB` app / `1.28–1.54 GB` texture) budgets. Browser WebGL 2 does **not** expose exact hardware VRAM telemetry, so these figures are tracked resource estimates from `GPUResourceManager` (plus Chrome JS heap).

---

## 8. Remaining Issues & Limitations

1. **Display Vsync Cap**: All four profiles are vsync-paced at the display's 60 Hz refresh rate in Chrome; true uncapped GPU frame-time headroom on the RTX 3050 6GB is not yet isolated.
2. **Physical RTX 2050 / RTX 3050 4GB Testing**: Not yet performed; profiles remain conservatively bounded.
3. **Destruction Physics**: `DestructionSystem` uses pooled ballistic debris simulation for Milestone 2; real **Rapier 3D** rigid-body dynamics are deferred to Milestone 5.
4. **External Hero Authoring (Blender)**: Blender is still not installed locally. Installing Blender before Milestone 3 is recommended if custom rigged character `.glb` assets will be authored locally.

---

## 9. Next Milestone

**Waiting for explicit approval before starting Milestone 3 — Hero Character Asset & Animation Pipeline.**

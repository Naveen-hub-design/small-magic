# Magic Game Engine — Milestone 3 Report

**Status:** Complete (Modeled & Animated in Blender 5.3.1, Asset-Validated, Built, Unit-Tested, and Verified in Google Chrome at 1920×1080)  
**Date:** 2026-12-19  
**Git Milestone 1 Commit:** `7edf498` (Tag: `milestone-1-verified`)  
**Git Milestone 2 Commit:** `e424d7e` / Docs `59be235` (Tag: `milestone-2-verified`)  
**Git Milestone 3 Asset & Blender Commit:** `c22d908`  
**Git Milestone 3 Runtime & Verification Commit:** `9f85aeb`  
**Pre-Milestone-3 Backup:** `backups/pre-milestone-3.bundle` + `backups/pre-milestone-3-snapshot.json`  
**Authoring Software:** Blender `5.3.1` (commit `6dba84d904e6`, Windows Release)

---

## 1. Executive Summary

Milestone 3 delivers the first original playable fantasy protagonist for **Magic Game Engine** — **Kaelen, Astral Sanctum Warden** — equipped with the **Arcane Warden Staff**, **67 named rig/socket nodes**, **5 facial expression shape keys**, **3 skinned LOD tiers**, and **25 distinct grounded animation clips** authored and exported directly from **Blender 5.3.1**.

The Three.js runtime integration (`src/engine/character/`) is completely decoupled from any single scene so future enemies, allies, and bosses will reuse identical asset loading, animation state transitions, crossfade blending, timeline event dispatching, socket attachment, LOD switching, and GPU resource disposal. Both the dedicated **Hero Character Showcase (`?mode=showcase`)** and **Arcane Meadow Sanctum** integration were verified end-to-end in Chrome (`1920×1080`) on **WebGL 2** and experimental **WebGPU**.

---

## 2. Implemented Features

### 2.1 Original Hero Character & Staff Authoring (`tools/blender/`)
- **`hero_proportions.py`**: Canonical `1.72 m` humanoid proportions (`Z = 0` ground soles) and `67`-joint rig layout mapping Blender `+Z up / -Y forward / +X left` cleanly to glTF `+Y up / +Z forward / +X left`.
- **`generate_hero_textures.py`**: Synthesizes `14` uncompressed PNG PBR texture maps across 4 material slots (`Mat_Hero_FaceAndHair`, `Mat_Hero_RobesAndCloth`, `Mat_Hero_LeatherAndMetal`, `Mat_Arcane_Staff`), keeping source textures cleanly isolated under `assets/source/hero/textures/`.
- **`create_hero_character.py`**: Models original stylized character anatomy, sculpted eyes, eyebrows, hair blades, quilted gambeson tunic, cloak robe panels, crimson waist sash, hip satchel, leather boots/gloves, arcane staff, 3 geometry LODs (`LOD0`–`LOD2`), and `5` resting-neutral (`0.0`) facial morph targets (`Blink`, `Smile`, `CastFocus`, `Effort`, `HitWince`).
- **`rig_and_animate_hero.py`**: Builds `ArcaneWarden_Rig`, enforces `<= 4` normalized vertex bone influences (`sum = 1.0`), applies analytical 2-bone leg & arm IK with shortest-arc `SWING_Y` orientation + quaternion continuity checks, and exports `25` grounded animation clips (`30 FPS`) to `assets/source/hero/hero_arcane_warden.glb`.

### 2.2 Reusable Three.js Character & Animation Pipeline (`src/engine/character/`)
- **`HeroAssetLoader.js`**: Clones rigged assets via `SkeletonUtils`, collects nested `Hero_*_LOD{0,1,2}` nodes into a single `THREE.LOD` bound to one shared `ArcaneWarden_Rig` skeleton, equips `arcane_warden_staff` on `Socket_Staff_R`, applies profile-specific LOD distances (`HERO_PROFILE_LOD_CONFIG`), and resets morph influences.
- **`CharacterAttachmentManager.js`**: Exposes uniform socket attachment (`attach`, `detach`, `moveAttachment`, `getSocketWorldPosition`) across `7` named sockets (`Socket_Staff_R`, `Socket_Cast_R`, `Socket_Cast_L`, `Socket_Cast_Center`, `Socket_Back_Stow`, `Socket_Head_Crown`, `Socket_Chest_Core`).
- **`AnimationStateMachine.js`**: Data-driven `25`-state priority graph supporting crossfade timings, terminal `Death` locking, automatic one-shot chaining (`Jump_Start → Jump_Loop`, `Spell_Prepare → Spell_Charge`, `Spell_Cast → Spell_Release`), and locomotion velocity thresholds.
- **`AnimationController.js`**: Wraps `THREE.AnimationMixer` with smooth `crossFadeFrom`, `extractDelta` / `inPlace` root-motion modes, speed scaling, automated eye blinking, and interpolated facial morph target weights.
- **`AnimationEvents.js`**: Wrap-safe normalized timeline event evaluator dispatching footsteps (`footstep_l`/`r`), jump impulse (`jump_launch`), dodging (`dodge_dash_*`), strike windows (`attack_hit_window`/`melee_hit_window`), and spell casting cues (`spell_sigil_open`, `spell_charge_pulse`, `spell_release`).
- **`CharacterController.js`**: Scene-agnostic hero controller with `WASD`/Sprint movement, camera-relative orientation, terrain + Sanctum stone stair/bridge height grounding (`sampleWalkableHeight`), anti-foot-slide velocity-to-playback timeScale scaling, and casting orb glow mounted to `Socket_Cast_L`.

### 2.3 Showcase Stage, Sanctum Grounding & Pipeline Extensions
- **`CharacterShowcaseScene.js`**: Dedicated studio dais with engraved geometric rings, rim lighting, ambient dust particles, 6 camera presets (`fullBody`, `faceCloseup`, `materials`, `staffDetail`, `combatOverview`, `autoTour`), interactive clip/expression switching, and clean toggle against `EnvironmentRenderer.horizonMesh`.
- **`BenchmarkSanctumScene.js`**: Exports `sampleWalkableHeight(x, z)` so Kaelen steps cleanly onto Sanctum stepped stone plinths (`0.79 m`, `1.17 m`, `1.53 m`) and the arched stone bridge without terrain clipping.
- **Asset Pipeline (`tools/assets/buildAssets.mjs` & `AssetValidator.js`)**: Validates `JOINTS_0`/`WEIGHTS_0` normalization, required humanoid bones, `animations`, `.blend` manifest references (`blendSourcePath`), and packages hero assets with `EXT_meshopt_compression` + BasisU `KTX2`.

---

## 3. Asset Inventory & Documentation Index

Additional detailed guides produced in this milestone:
- [docs/character/CHARACTER_PIPELINE.md](file:///d:/New%20magic%20game/docs/character/CHARACTER_PIPELINE.md) — Modeling, UV atlases, 67-bone skeleton, weights, compression, and enemy/boss extension guide.
- [docs/character/ANIMATION_LIBRARY.md](file:///d:/New%20magic%20game/docs/character/ANIMATION_LIBRARY.md) — Full `25`-clip frame/duration table, blend matrix, root-motion policy, and timeline events.
- [docs/ASSET_LICENSES.md](file:///d:/New%20magic%20game/docs/ASSET_LICENSES.md) — Updated 9-asset CC0-1.0 manifest + Basis/Meshopt decoder notices.

### Milestone 3 Hero Source & Runtime Asset Sizes

All Milestone 3 character assets are `100%` original creations licensed under **CC0-1.0**:

| Asset / Source Artifact | Category | Triangle Tiers (`LOD0 → LOD1 → LOD2`) | Uncompressed Source | Compressed Runtime | Ratio |
| :--- | :--- | :--- | ---: | ---: | ---: |
| `hero_arcane_warden.blend` | `hero` (source) | Rigged + 5 shape keys + 25 clips | 1,433,078 B (1,399.5 KB) | — | — |
| `hero_arcane_warden.glb` | `hero` | `10,872 → 6,087 → 3,043` | 7,477,396 B (7,302.1 KB) | 6,810,676 B (6,651.1 KB) | 0.911 |
| `arcane_warden_staff.blend` | `hero` (source) | Original faceted crystal staff | 138,798 B (135.5 KB) | — | — |
| `arcane_warden_staff.glb` | `hero` | `1,316 → 722 → 367` | 681,244 B (665.3 KB) | 609,472 B (595.2 KB) | 0.895 |
| `hero_*` + `staff_*` PNG textures (`14` files) | `hero` (source) | `3× 1024²` + `1× 512²` PBR sets | 6,294,459 B (6,146.9 KB) | Embedded/KTX2 (`UASTC` + Zstd) | — |
| **Full Project Bundle (`9` GLBs)** | `hero(4), std(3), env(2)` | `22` active runtime instances | **10,945.4 KB** | **9,366.4 KB** | **0.856** |

---

## 4. Architecture & File Changes

### New Files Added
- `tools/blender/hero_proportions.py`
- `tools/blender/generate_hero_textures.py`
- `tools/blender/create_hero_character.py`
- `tools/blender/rig_and_animate_hero.py`
- `assets/source/hero/hero_arcane_warden.blend`, `hero_arcane_warden.glb`
- `assets/source/hero/arcane_warden_staff.blend`, `arcane_warden_staff.glb`
- `assets/source/hero/textures/*.png` (`14` uncompressed source textures)
- `public/assets/compressed/hero/hero_arcane_warden.glb`, `arcane_warden_staff.glb`
- `public/assets/textures/hero_*.ktx2`, `staff_*.ktx2` (`14` BasisU KTX2 textures)
- `src/engine/character/AnimationEvents.js`
- `src/engine/character/AnimationStateMachine.js`
- `src/engine/character/AnimationController.js`
- `src/engine/character/CharacterAttachmentManager.js`
- `src/engine/character/HeroAssetLoader.js`
- `src/engine/character/CharacterController.js`
- `src/world/CharacterShowcaseScene.js`
- `tests/unit/HeroCharacterSystem.test.js`
- `tests/e2e/hero-character.spec.js`
- `docs/character/CHARACTER_PIPELINE.md`, `docs/character/ANIMATION_LIBRARY.md`, `docs/screenshots/m3/*.png`
- `backups/pre-milestone-3-snapshot.json`

### Modified Files
- `tools/assets/buildAssets.mjs`, `src/engine/assets/AssetValidator.js`, `src/engine/assets/AssetStreamingManager.js`
- `src/engine/renderer/EnvironmentRenderer.js`, `src/engine/EngineCore.js`
- `src/world/BenchmarkSanctumScene.js`, `src/platform/browser/BenchmarkHUD.js`, `src/platform/browser/BrowserPlatform.js`
- `index.html`, `.gitignore`, `docs/ASSET_LICENSES.md`, `public/assets/manifest.json`, `public/assets/asset-report.json`
- `tests/unit/AssetPipeline.test.js`, `tests/e2e/benchmark-chrome.spec.js`

---

## 5. Visual Screenshots (1920×1080 Google Chrome)

Archived in [docs/screenshots/m3/](file:///d:/New%20magic%20game/docs/screenshots/m3/):
- `m3-showcase-fullbody.png` — Showcase `fullBody` preset showing Kaelen (`LOD0`, `10,872` tris), `Arcane Warden Staff`, illuminated `Socket_Chest_Core`, quilted gambeson, and coat tails on the runic dais.
- `m3-showcase-face.png` — Showcase `faceCloseup` preset showing sculpted face, neutral gaze + `Smile` morph expression, eyebrows, hair strand blades, and clean shoulder collar seam.
- `m3-showcase-materials.png` — Showcase `materials` preset highlighting cloth quilt pattern, leather glove cuffs, brass belt buckle, and embroidered hem border.
- `m3-showcase-staff.png` — Showcase `staffDetail` preset inspecting wood grain, golden crystal cradle filigree, glowing cyan core crystal, and right-hand grip alignment.
- `m3-showcase-attack.png` — Showcase `Attack_Staff` combat sweep verifying shoulder/elbow/wrist deformation and staff arc grip.
- `m3-showcase-spellcast.png` — Showcase `Spell_Cast` two-hand channeling pose with glowing focus orb mounted cleanly on `Socket_Cast_L`.
- `m3-webgpu-showcase.png` — Live experimental `?mode=showcase&renderer=webgpu` render achieving `60.4 FPS` with zero backend fallback (`activeBackend: "webgpu"`).
- `m3-sanctum-hero.png` — Kaelen standing in **Arcane Meadow Sanctum** near the Sanctum staircase (`LOD1`, `6,087` tris at overview distance).
- `m3-sanctum-hero-closeup.png` — Close-up hero view in Sanctum after stepping/casting (`LOD0`, `10,872` tris), boots cleanly grounded on grass next to stepped Sanctum plinths with casting orb active.

*(Note: While headless Playwright runs PNG encoding (`page.screenshot()`), the UI's transient instant FPS counter briefly dips inside the screenshot frame due to main-thread PNG serialization pause; uninterrupted steady-state frame rate is measured separately by `runBenchmark()` below.)*

---

## 6. Automated Test & Build Verification (Run on Commit `9f85aeb`)

- **`npm run assets:validate`**: **PASS** (`valid: true`, `9` assets across `hero: 4, standard: 3, environment: 2`, `0` errors, `0` warnings, `693 ms`).
- **`npm test` (Vitest 4.1.12)**: **PASS** — **13 test files / 30 tests passed** (`858 ms` total, `0` skipped, `0` failed), including 6 new unit tests in `HeroCharacterSystem.test.js` covering hero GLB loading, skeleton & socket integrity, all 25 clip availability, state machine priority/transitions, `extractDelta` root motion, smooth crossfading, attachment swapping, LOD switching, and clean disposal.
- **`npm run build` (Vite 7.3.8)**: **PASS** (`4.47 s`, `dist/` production bundle clean: `index-*.js` `201.97 kB`, `three-core-*.js` `957.19 kB`, `three-webgpu-*.js` `755.96 kB`, `basis_transcoder.wasm` `527.33 kB`).
- **`npx playwright test --reporter=list` (Google Chrome 1920×1080)**: **PASS** — **2 / 2 E2E suites passed** (`1.3 m`, `0` console errors, `0` page errors):
  - `tests/e2e/benchmark-chrome.spec.js`: Verified upgraded Sanctum + `9/9` asset templates + WebGL 2 benchmarks + WebGPU adapter.
  - `tests/e2e/hero-character.spec.js`: Verified all Showcase camera presets, cycling/playing all `25` clips, facial expression morph weights, `LOW` (`6,087` tris) vs `HIGH` (`10,872` tris) hero LOD switching, Showcase `runBenchmark()`, live WebGPU Showcase (`activeBackend: "webgpu"`, `fallbackUsed: false`), Sanctum WASD movement + Jump + Attack + SpellCast grounding, and `LOW`–`ULTRA` Sanctum Hero benchmarks.

---

## 7. Performance Measurements & Comparison vs. Milestone 2

**Test Hardware:** Acer Nitro NL16-71G · Intel Core i5-13420H · NVIDIA GeForce RTX 3050 6GB Laptop GPU (`D3D11 ANGLE`)  
**Display Output:** `1920×1080` in Google Chrome (`--force_high_performance_gpu`)  
*(Note: RTX 2050 4GB and RTX 3050 4GB laptop SKUs were **not** physically tested; their budgets remain conservatively bounded.)*

### Showcase Mode Benchmark (`HIGH` Profile, WebGL 2)
- **Hero Triangle Switching:** `6,087` tris (`LOW` `forceMinLOD: 1`) ↔ `10,872` tris (`HIGH` close `LOD0`)
- **Showcase Avg FPS:** **`60.0 FPS`** (vsync-capped 1920×1080)

### Sanctum World: Milestone 2 vs. Milestone 3 (with Hero + Staff Loaded & Animated)

| Profile | Milestone | Internal Res | Avg FPS | 1% Low FPS | Avg Frame Time | Scene Draws (Total) | Scene Tris | Est. GPU Res (Tex) | JS Heap |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **LOW** | M2 | 1498×842 (78%) | 61.8 | 57.5 | 16.18 ms | 273 (286) | 144,268 | 93.05 MB (60.96 MB) | 38.03 MB |
| **LOW** | **M3** | 1498×842 (78%) | **60.0** | **58.1** | **16.67 ms** | **277 (290)** | **148,052** | **165.70 MB (132.29 MB)** | **62.92 MB** |
| **MEDIUM** | M2 | 1766×994 (92%) | 60.1 | 59.3 | 16.63 ms | 284 (298) | 213,630 | 104.35 MB (60.96 MB) | 34.45 MB |
| **MEDIUM** | **M3** | 1766×994 (92%) | **60.0** | **58.7** | **16.67 ms** | **284 (298)** | **215,060** | **176.99 MB (132.29 MB)** | **62.01 MB** |
| **HIGH** | M2 | 1920×1080 (100%) | 60.9 | 59.5 | 16.42 ms | 298 (605) | 312,584 | 111.64 MB (60.96 MB) | 42.94 MB |
| **HIGH** | **M3** | 1920×1080 (100%) | **60.3** | **57.6** | **16.59 ms** | **303 (613)** | **325,938** | **184.28 MB (132.29 MB)** | **64.68 MB** |
| **ULTRA** | M2 | 1920×1080 (100%) | 61.7 | 58.0 | 16.20 ms | 326 (654) | 400,573 | 111.64 MB (60.96 MB) | 40.17 MB |
| **ULTRA** | **M3** | 1920×1080 (100%) | **60.0** | **59.0** | **16.67 ms** | **329 (658)** | **412,222** | **184.28 MB (132.29 MB)** | **56.28 MB** |

### Memory, Loading & Performance Analysis
- **Draw Calls:** Adding Kaelen + Arcane Staff + focus orb increased scene draws by only **`+3` to `+5` calls** (e.g., `298 → 303` on `HIGH`, well within mobile/laptop budgets).
- **Boot & Asset Load Time:** Full Sanctum load recorded `3386.1 ms` in the M3 hero suite (with `hero_arcane_warden` taking `188.5 ms` and `arcane_warden_staff` taking `21.6 ms`), compared to `2513.7 ms` in M2 (`+872.4 ms` for 6.8 MB rigged multi-LOD + 25-clip GLB decoding & KTX2 texture upload).
- **GPU Residency Delta:** Tracked texture memory grew by **`+71.33 MB`** (`60.96 → 132.29 MB`) and total estimated GPU residency reached **`184.28 MB`** on `HIGH`/`ULTRA`, comfortably under both `RTX_2050_4GB` and `RTX_3050_6GB` limits. *(Note: Chrome WebGL 2 does not expose raw physical VRAM allocation directly; `gpuMemoryMB` reflects tracked `GPUResourceManager` allocations alongside Chrome JS heap).*

---

## 8. Known Issues & Honest Limitations

1. **Display Vsync Refresh Cap:** Chrome frame pacing on this laptop display runs vsync-locked at `60 Hz`, capping reported averages near `60.0–60.3 FPS`; uncapped GPU frame-time headroom is not isolated inside standard browser runs.
2. **Untested Target GPUs:** Physical RTX 2050 4GB and RTX 3050 4GB hardware remains untested; their memory tiers stay conservatively bounded.
3. **Articulation & Secondary Physics Deferred to Milestone 4/5:** Foot IK terrain adaptation beyond analytical animation locking, hand IK staff two-handed sliding grips, real-time cloth spring simulation, and full **Rapier 3D** character/combat capsules remain scoped for **Milestone 4 (Advanced Animation & Movement)** and **Milestone 5 (Physics & Interaction)** rather than Milestone 3.
4. **Asset Validator Advisory Note:** `npm run assets:validate` logs two benign console notices (`Missing optional extension, "KHR_materials_emissive_strength"`) for optional emissive strength extension support inside `@gltf-transform`; validation finishes with `0` errors and `0` warnings.

---

## 9. Next Milestone Scope

Milestone 3 is complete and tagged **`milestone-3-verified`**.  
Per production schedule, execution **stops here** pending explicit user approval to begin **Milestone 4 — Advanced Animation & Movement** (Foot/Hand IK, slope stride adaptation, turn-in-place responsiveness, and secondary cloth motion).

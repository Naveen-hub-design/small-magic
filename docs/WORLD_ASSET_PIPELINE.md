# Milestone 8 Blender 5.3.1 & Asset Compression Pipeline

Four original Milestone 8 assets were authored in **Blender 5.3.1** via [`tools/blender/create_m8_world_assets.py`](../tools/blender/create_m8_world_assets.py), paired with `512×512` procedural PBR atlases (Albedo, Normal, ORM, Emissive), compressed with **Meshopt (`EXT_meshopt_compression`)** + **BasisU KTX2 (`KHR_texture_basisu`)**, and validated automatically (`npm run assets:validate`) alongside all 13 prior M1–M7 assets (`17` total assets, `0` errors, `0` warnings).

## Pipeline Adjustments (`buildAssets.mjs` & `AssetValidator.js`)
- Extended `isEnemyOrBoss` and `validateAssetManifest` bone-threshold matching to recognize `npc_` rigged characters (`minAnimations: 3`, `requiredBones: REQUIRED_ENEMY_BONES`, `minJoints: 8`).
- Preserved uncompressed `.blend`, `.glb`, and `.png` sources untouched under `assets/source/`.

## M8 Original Asset Inventory

| Asset ID | Category | License | Rig / Clips | Source GLB | Compressed GLB | Compression Savings | LOD Triangles (`LOD0 / LOD1 / LOD2`) |
|---|---|---|---|---|---|---|---|
| `npc_world_wanderer` | `standard` | `CC0-1.0` | `10` bones / `4` clips (`Idle`, `Talk`, `Wave`, `Bow`) | `643.0 KB` | `384.4 KB` | `-40.2%` | `964 / 520 / 268` |
| `region_forest_shrine` | `environment` | `CC0-1.0` | Static multi-arch stone & crystal shrine | `520.8 KB` | `333.1 KB` | `-36.0%` | `676 / 364 / 182` |
| `region_ember_forge` | `environment` | `CC0-1.0` | Static volcanic anvil hearth & twin chimneys | `480.2 KB` | `318.6 KB` | `-33.7%` | `576 / 310 / 154` |
| `region_astral_monolith` | `environment` | `CC0-1.0` | Static floating obelisk & concentric gyroscope rings | `530.2 KB` | `334.7 KB` | `-36.9%` | `712 / 384 / 192` |

*(Exact values verified directly from `public/assets/manifest.json` and `tests/unit/M8WorldStoryAndPuzzles.test.js`.)*

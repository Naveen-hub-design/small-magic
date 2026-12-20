# Magic Game Engine — Asset Inventory & Licenses

All Milestone 2 and Milestone 3 assets (environment geometry, props, character models, rigs, animations, weapons, and PBR textures) are 100% original works created specifically for Magic Game Engine and licensed under **CC0-1.0** (Public Domain Dedication) with zero third-party IP or proprietary assets.

## Compression & Preservation Policy
- Uncompressed source assets (`.blend`, `.glb`, and `.png`) are preserved untouched in `assets/source/`.
- Production runtime packages (`.glb` with `EXT_meshopt_compression` + `KHR_texture_basisu` KTX2) are written separately to `public/assets/compressed/` and `public/assets/textures/`.

## Asset License Table

| Asset ID | Category | License (SPDX) | Origin / Author | Uncompressed Source | Compressed Runtime Asset |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `arcane_warden_staff` | `hero` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/hero/arcane_warden_staff.glb` | `public/assets/compressed/hero/arcane_warden_staff.glb` |
| `arcane_waystone_arch` | `hero` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/hero/arcane_waystone_arch.glb` | `public/assets/compressed/hero/arcane_waystone_arch.glb` |
| `boss_astral_warden` | `hero` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/hero/boss_astral_warden.glb` | `public/assets/compressed/hero/boss_astral_warden.glb` |
| `hero_arcane_warden` | `hero` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/hero/hero_arcane_warden.glb` | `public/assets/compressed/hero/hero_arcane_warden.glb` |
| `sanctum_obelisk` | `hero` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/hero/sanctum_obelisk.glb` | `public/assets/compressed/hero/sanctum_obelisk.glb` |
| `bridge_lantern_post` | `standard` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/standard/bridge_lantern_post.glb` | `public/assets/compressed/standard/bridge_lantern_post.glb` |
| `destructible_crate` | `standard` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/standard/destructible_crate.glb` | `public/assets/compressed/standard/destructible_crate.glb` |
| `destructible_urn` | `standard` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/standard/destructible_urn.glb` | `public/assets/compressed/standard/destructible_urn.glb` |
| `enemy_ancient_guardian` | `standard` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/standard/enemy_ancient_guardian.glb` | `public/assets/compressed/standard/enemy_ancient_guardian.glb` |
| `enemy_arcane_stalker` | `standard` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/standard/enemy_arcane_stalker.glb` | `public/assets/compressed/standard/enemy_arcane_stalker.glb` |
| `enemy_elemental_caster` | `standard` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/standard/enemy_elemental_caster.glb` | `public/assets/compressed/standard/enemy_elemental_caster.glb` |
| `npc_world_wanderer` | `standard` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/standard/npc_world_wanderer.glb` | `public/assets/compressed/standard/npc_world_wanderer.glb` |
| `ancient_ruin_column` | `environment` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/environment/ancient_ruin_column.glb` | `public/assets/compressed/environment/ancient_ruin_column.glb` |
| `region_astral_monolith` | `environment` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/environment/region_astral_monolith.glb` | `public/assets/compressed/environment/region_astral_monolith.glb` |
| `region_ember_forge` | `environment` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/environment/region_ember_forge.glb` | `public/assets/compressed/environment/region_ember_forge.glb` |
| `region_forest_shrine` | `environment` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/environment/region_forest_shrine.glb` | `public/assets/compressed/environment/region_forest_shrine.glb` |
| `stone_bridge_arch` | `environment` | `CC0-1.0` | Magic Game Engine Production Pipeline | `assets/source/environment/stone_bridge_arch.glb` | `public/assets/compressed/environment/stone_bridge_arch.glb` |

## Runtime Transcoder / Decoder Third-Party Licenses
- **Basis Universal Transcoder** (`public/basis/basis_transcoder.js`, `basis_transcoder.wasm`): Apache-2.0 (Binomial LLC, bundled via Three.js `0.187.0`)
- **Meshoptimizer Decoder** (`three/addons/libs/meshopt_decoder.module.js`): MIT (Arseny Kapoulkine, bundled via Three.js `0.187.0`)

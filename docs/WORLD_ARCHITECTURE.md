# Magic Game Engine — World Architecture (`src/engine/world/` & `src/world/regions/`)

## Overview
Milestone 8 connects the original Arcane Sanctum to three streamed fantasy regions—**Whispering Forest**, **Emberfall Highlands**, and **Astral Ruins**—managed through a unified world-state and single-region residency pipeline. The architecture separates persistent narrative/world state (`WorldStateManager`) from 3D mesh/physics instantiation (`RegionLoader`) so the GPU and Rapier physics world never hold more than one outer region active in memory at once.

```mermaid
flowchart LR
  GameplayScene --> WorldManager
  WorldManager --> WorldStateManager
  WorldManager --> WorldMapManager
  WorldManager --> RegionTransitionManager
  RegionTransitionManager --> RegionLoader
  RegionLoader -->|"Toggle Active / Hidden"| SanctumWorld["Arcane Sanctum (Preserved M1-M7)"]
  RegionLoader -->|"Build & Dispose"| ForestBuilder["ForestRegionBuilder"]
  RegionLoader -->|"Build & Dispose"| EmberBuilder["EmberfallRegionBuilder"]
  RegionLoader -->|"Build & Dispose"| AstralBuilder["AstralRuinsRegionBuilder"]
```

---

## Core Modules

| Module | Responsibility |
|---|---|
| [`RegionDefinition.js`](../src/engine/world/RegionDefinition.js) | Frozen definitions for all 4 regions (`REGION_IDS`, `REGION_DEFINITIONS`) and the 5-chapter storyline (`STORY_CHAPTERS`). Includes bounds, map coordinates, unlock criteria, spawn positions, lighting/weather presets, and regional assets. |
| [`RegionRegistry.js`](../src/engine/world/RegionRegistry.js) | Canonical registry (`defaultRegionRegistry`) indexed by region ID. |
| [`WorldStateManager.js`](../src/engine/world/WorldStateManager.js) | Holds mutable progression state: `currentRegionId`, `discoveredRegions`, `unlockedRegions`, `storyChapter`, `worldFlags`, `puzzleStates`, `loreFragments`, `npcDialogueState`, `dialogueHistory`, and `regionExitPositions`. |
| [`WorldMapManager.js`](../src/engine/world/WorldMapManager.js) | Computes live World Map node/edge snapshots pairing `RegionRegistry`, unlock states, quest markers, lore counts, and exploration metrics. |
| [`RegionLoader.js`](../src/engine/world/RegionLoader.js) | Streams one active region at a time. Leaves Sanctum geometry and `sanctumColliderBundles` hidden/disabled when traveling away, and fully disposes Three.js geometries, materials, instanced meshes, interactables, exploration triggers, puzzles, and Rapier colliders/bodies when unloading Regions 2–4. |
| [`RegionTransitionManager.js`](../src/engine/world/RegionTransitionManager.js) | Validates lock conditions against `WorldStateManager`, closes open dialogue cleanly, records departure positions, swaps terrain `sampleGroundY` on Hero/Camera/Spawners, applies regional encounters, lighting preset, weather preset, and audio ambience, and aligns the camera behind Kaelen. |
| [`WorldManager.js`](../src/engine/world/WorldManager.js) | Top-level runtime coordinator ticking regional NPC indicators and custom environmental hazards (`customUpdaters`). |

---

## Single-Region Streaming & Cleanup Policy
1. Entering `whispering_forest`, `emberfall_highlands`, or `astral_ruins` runs `RegionLoader.unloadRegion()` on any previously mounted outer region (calling `disposeRegionContext()` and `PhysicsWorld.removeCollider` / `removeRigidBody` for every heightfield, obstacle, hazard, and interactable).
2. `RegionLoader.getResidentRegionIds()` enforces strict `length === 1` residency so high-detail region terrain, instanced vegetation, and physics bodies never accumulate simultaneously across regions.
3. All regional terrain/portal/prop materials stick strictly to `MeshStandardMaterial` and `MeshBasicMaterial` (no custom `ShaderMaterial`) for native WebGPU and WebGL 2 parity.

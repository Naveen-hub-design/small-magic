# Magic Game Engine — Rapier 3D Physics Architecture

**Package:** `@dimforge/rapier3d-compat@0.21.0` (pinned WASM build, compatible across Browser, Node/Vitest, and Electron)  
**Modules (`src/engine/physics/` & `src/world/`):**
- `PhysicsWorld.js` · `PhysicsBodyFactory.js` · `CollisionLayers.js` · `GroundDetection.js` · `CharacterPhysicsController.js` · `PhysicsDebugRenderer.js` · `DestructionSystem.js` · `SanctumPhysicsColliders.js`

---

## 1. Unified Simulation Loop & Interpolation

`PhysicsWorld` never spawns competing `setInterval` or independent `requestAnimationFrame` loops. It executes inside `EngineCore.stepFrame(nowMs)`:
- Accumulates frame delta clamped to `<= 0.1 s` to prevent spiral-of-death stalls.
- Runs fixed `1 / 60 s` substeps (`maxSubSteps = 4`), executing fixed kinematic character/enemy sweeps (`stepFixed(fixedDt)`) before `world.step()`.
- Computes `interpolationAlpha = accumulator / fixedTimeStep` so rendered character visuals interpolate smoothly between previous and current fixed physics poses.

## 2. Bitwise Collision Layers (`CollisionLayers.js`)

| Bit | Layer Name | Purpose |
| :--- | :--- | :--- |
| `0x0001` | `WORLD_STATIC` | Terrain heightfield, bridge decks, Sanctum terraces, cottages, pillars, rocks, trees |
| `0x0002` | `PLAYER` | Kaelen kinematic capsule (`radius: 0.32 m`, `height: 1.72 m`) |
| `0x0004` | `ENEMY` | Enemy kinematic capsules (`radius: 0.44 m`, `height: 1.85 m`) |
| `0x0008` | `DESTRUCTIBLE` | Rapier colliders for intact crates & urns (`disabled` cleanly upon fracture) |
| `0x0010` | `CAMERA_BLOCKER` | Obstacles blocking `ThirdPersonCamera` sightline rays |
| `0x0020` | `HITBOX` | Swept combat strike volumes & ray queries |
| `0x0040` | `SENSOR` | Trigger zones / encounters |
| `0x0080` | `DEBRIS` | Dynamic/debris collision layer |

## 3. Sanctum World Colliders (`SanctumPhysicsColliders.js`)

1. **Terrain Heightfield (`ColliderDesc.heightfield`):** `148 m × 148 m` at `120 × 120` segments using Rapier's verified column-major layout (`heights[col * (nrows + 1) + row]`).
2. **Sanctum Monument:** 3 stepped octagonal terrace cylinders (`y = 0.79 / 1.17 / 1.53 m`), central altar cylinder, 6 pillars, and 2 braziers.
3. **Arched Stone Bridge:** 6 sloped bridge ramp segments following the arch curve plus raised stone side parapets.
4. **Cottage, Ruins, Obelisks, Waystones, Cliffs, Boulders & Trees:** `81` active static/character colliders verified in Chrome (`avgStepTimeMs ~ 0.39–1.35 ms`).
5. **Rapier Destructibles:** Intact wooden crates and runic urns register real fixed Rapier boxes/cylinders inside `DestructionSystem` (`rapierIntegrated: true`), disabling colliders cleanly when shattered by clicks or melee combat and restoring them on reset.

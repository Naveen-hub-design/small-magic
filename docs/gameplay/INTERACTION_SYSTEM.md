# Interaction & Exploration Systems (Milestone 5)

**Modules:**
- [InteractionManager.js](file:///d:/New%20magic%20game/src/engine/interaction/InteractionManager.js)
- [InteractableBase.js](file:///d:/New%20magic%20game/src/engine/interaction/InteractableBase.js)
- [Interactables.js](file:///d:/New%20magic%20game/src/engine/interaction/Interactables.js)
- [InteractionRegistry.js](file:///d:/New%20magic%20game/src/engine/interaction/InteractionRegistry.js)
- [InteractionPrompt.js](file:///d:/New%20magic%20game/src/engine/interaction/InteractionPrompt.js)
- [InteractionEvents.js](file:///d:/New%20magic%20game/src/engine/interaction/InteractionEvents.js)
- [ExplorationManager.js](file:///d:/New%20magic%20game/src/engine/exploration/ExplorationManager.js)

---

## 1. Interaction Detection & Rapier Obstruction Pipeline

1. **Range & Elevation Filter:** Each registered interactable defines `interactionRadius` (`3.0–3.6 m`) and vertical tolerance (`dy <= 2.8 m`).
2. **Facing Alignment Score:** Candidate priority combines distance proximity and the stronger dot product of player forward (`playerYaw`) and active third-person camera forward (`cameraForward`) against `facingCosThreshold`.
3. **Rapier Line-of-Sight Obstruction Check (`hasLineOfSight`):**
   - Fires a Rapier ray (`CollisionLayers.INTERACT_RAY_FILTER`) from hero chest height `(x, y + 1.05, z)` to `interactable.getFocusPoint()` excluding the player capsule.
   - If any solid static collider sits strictly in front of the target (`hit.distance < dist - 0.32` and not belonging to the target interactable itself), interaction is blocked—preventing players from activating switches, chests, or crystals through walls.
4. **Anti-Duplicate & Cooldown Protection:** `_inFlight` re-entrancy locks and per-object `_cooldownRemaining` prevent accidental double-triggers or spam, while `oneShot` objects disable themselves after successful completion.

---

## 2. Implemented Original Interactables

| Class | Category | Key Behavior |
|---|---|---|
| `AncientShrineInteractable` | `shrine` | Imparts Sanctum lore and restores `+25` HP |
| `CheckpointShrineInteractable` | `checkpoint` | Full HP heal, activates respawn anchor, auto-saves progress |
| `WoodenChestInteractable` | `chest` | Animates hinged lid and grants stackable loot into `InventoryManager` |
| `RuneSwitchInteractable` | `switch` | Toggles emissive runic conduit powering linked gates (`setSwitchPowered`) |
| `LockedDoorInteractable` | `door` | Solid Rapier `WORLD_SOLID` barrier blocking passageway until powered or key-unlocked; disables collider on open |
| `CollectibleCrystalInteractable` | `collectible` | Single-collect floating shard with Rapier sensor collider |

---

## 3. Exploration System (`ExplorationManager`)

- Tracks named Sanctum landmarks and hidden environmental areas (`DiscoverableLocation` circles) plus total world collectibles.
- Sanctum zones: **Sanctum Outer Shrine** (`loc_first_shrine`), **Wizard's Hamlet Cottage** (`loc_cottage_hamlet`), **Arched Brook Bridge** (`loc_stone_bridge`), **Eastern Waystone Vault** (`loc_eastern_vault`), and hidden **Whispering Pond Alcove** (`loc_pond_alcove`).
- Emits banner notifications via `GameplayScene` and serializes `discoveredIds` & `collectedIds` cleanly to `SaveManager`.

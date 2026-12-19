# Save, Load, Migration & Checkpoint Systems (Milestone 5)

**Modules:**
- [CheckpointManager.js](file:///d:/New%20magic%20game/src/engine/persistence/CheckpointManager.js)
- [SaveManager.js](file:///d:/New%20magic%20game/src/engine/persistence/SaveManager.js)
- [SaveSchema.js](file:///d:/New%20magic%20game/src/engine/persistence/SaveSchema.js)
- [SaveMigration.js](file:///d:/New%20magic%20game/src/engine/persistence/SaveMigration.js)

---

## 1. Checkpoint & Safe Respawn Lifecycle

- `CheckpointManager` maintains unlocked Sanctum checkpoints, active respawn coordinates `[x, y, z]`, facing `yaw`, and `sampleSafeY` terrain elevation clamping.
- On Kaelen's defeat (`hp === 0`) or manual Pause -> Respawn, `respawnHero()` resets HP cleanly, re-enables the Rapier kinematic capsule, clears residual velocity, and repositions at the active checkpoint anchor (or Sanctum Spawn fallback).

---

## 2. Versioned Schema & Migration (`v1 → v2`)

- `CURRENT_SAVE_VERSION = 2`.
- Stores strictly non-PII game state: player coordinates/yaw/HP, active & unlocked checkpoints, inventory slots, active & completed quests + rewards claimed, exploration discoveries/collectibles, and interactable/enemy world flags.
- `validateSaveData()` rejects non-plain objects, out-of-range coordinates, `NaN`/`Infinity`, negative HP/maxHp, unsupported future versions, or malformed nested blocks.
- `migrateSaveData()` upgrades legacy `v1` fields (`playerPos`, `hp`, `inventorySlots`, `discoveredLocations`, `questProgress`) cleanly to `v2` before validation.

---

## 3. Atomic-Safe Persistence & Corrupted Save Recovery

- **Pre-Write Validation Guard:** `SaveManager.save()` validates payloads before serializing and refuses invalid saves so existing progression is never overwritten with corrupt data.
- **Backup Fallback Slot:** Valid primary saves are mirrored to `magic_game_engine_save_backup` prior to writing `magic_game_engine_save_v1`, with readback verification immediately after write. If primary storage is corrupted or truncated, `SaveManager.load()` automatically repairs and restores from the backup copy (or fails gracefully without crashing if both are unreadable).
- **Platform Abstraction:** Uses injected storage adapters (`createBrowserStorageAdapter` catching `QuotaExceededError` / `SecurityError`, `createMemoryStorageAdapter` for headless unit tests) cleanly preparing for future Electron desktop filesystem persistence in Milestone 9.

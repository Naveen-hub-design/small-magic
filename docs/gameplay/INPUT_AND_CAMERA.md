# Magic Game Engine — Input Abstraction & Third-Person Camera

**Modules:**
- [src/engine/input/InputManager.js](file:///d:/New%20magic%20game/src/engine/input/InputManager.js)
- [src/engine/camera/ThirdPersonCamera.js](file:///d:/New%20magic%20game/src/engine/camera/ThirdPersonCamera.js)

---

## 1. Input Abstraction & Controls (`InputManager.js`)

| Input (Keyboard / Mouse) | Gamepad Mapping | Action | Behavior Notes |
| :--- | :--- | :--- | :--- |
| `W` / `A` / `S` / `D` or Arrows | Left Stick | Movement | Diagonally normalized (`|dir| <= 1.0`) |
| `Shift` | Left Stick Click / RT | Sprint | Boosts speed to `6.8 m/s` + dynamic FOV |
| `Alt` | — | Slow Walk | Precision `1.7 m/s` walk gait |
| `Space` | A / Cross | Jump | Tap for short hop (`>= 4.8 m/s`), hold for full jump (`6.9 m/s`) |
| `Ctrl` / `R` | B / Circle | Dodge | Directional dash with `0.44 s` invulnerability frames |
| Left Mouse / `J` | X / Square | Light Attack (1–2–3) | Buffers combo inside `comboWindow` |
| Right Mouse / `K` | Y / Triangle | Heavy Attack | High-stagger breaker strike |
| `Q` | RB | Arcane Spell Cast | Swept `10.5 m` ranged projectile cast |
| `Tab` / Middle Mouse | LB | Target Lock | Toggles lock-on to aligned Sentinel in `18 m` range |
| `E` | — | Interact / Restart | Restarts Training Encounter near Shrine / Victory or heals away from Shrine |
| Mouse / Drag Fallback | Right Stick | Camera Orbit Look | Pointer lock on click + seamless drag fallback |
| Scroll Wheel | — | Camera Zoom | Adjusts follow distance between `1.9 m` and `8.8 m` |
| `Esc` | Start | Pause / Resume | Clears held inputs and opens Pause Modal |

### Input Buffering & Pause Hygiene
- Action presses stay queued in a `190 ms` buffer (`bufferWindowMs`) so jumping or chaining attacks slightly before landing/recovery executes immediately on the first valid frame.
- `blur`, `setPaused(true)`, and mode deactivation clear `pressedCodes` and exit pointer lock cleanly so keys never stick.

## 2. Third-Person Follow Camera (`ThirdPersonCamera.js`)

- **Smooth Tracking & Shoulder Framing:** Exponentially follows player foot pivot (`heightOffset = 1.48 m`, `shoulderOffset = 0.34 m`) with pitch clamped safely (`-0.35` to `+1.15 rad`).
- **Rapier Wall & Terrain Collision Avoidance:** Casts a sightline ray against `CAMERA_RAY_FILTER` (`WORLD_STATIC | CAMERA_BLOCKER`) every frame. Obstacles (pillars, cottage, bridge parapets, rocks) pull camera distance rapidly inward (`min 0.65 m`), then smoothly relax back outward once clear. Extra terrain clamp guarantees camera eye never clips beneath `sampleWalkableHeight(x, z) + 0.35 m`.
- **Dynamic Feel:** Smoothly widens FOV (`52° -> 59°`) when sprinting, frames yaw toward locked enemies during target lock, and applies trauma-decayed impact shake on melee/spell hits.

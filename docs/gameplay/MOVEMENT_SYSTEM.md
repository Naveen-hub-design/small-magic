# Magic Game Engine — Third-Person Movement System

**Primary Modules:**
- [src/engine/character/CharacterController.js](file:///d:/New%20magic%20game/src/engine/character/CharacterController.js)
- [src/engine/character/AnimationStateMachine.js](file:///d:/New%20magic%20game/src/engine/character/AnimationStateMachine.js)
- [src/engine/physics/CharacterPhysicsController.js](file:///d:/New%20magic%20game/src/engine/physics/CharacterPhysicsController.js)

---

## 1. Architecture & Gameplay Invariance Guarantee

Player and enemy locomotion runs inside `PhysicsWorld.step()` at a **fixed `1/60 s` timestep** (`60 Hz` deterministic physics). Graphics profiles (`VERY_LOW` through `ULTRA`) never scale movement speeds, gravity, jump height, turn rates, slope limits, or animation state durations.

## 2. Movement States & Parameters

| State / Action | Horizontal Target Speed | Acceleration / Decel | Animation Clip |
| :--- | ---: | :--- | :--- |
| **Idle / Alert** | `0.0 m/s` | Decel `15.0` grounded / `3.2` air | `Idle_Breathing` / `Idle_Alert` |
| **Walk** (`Alt` / low stick) | `1.70 m/s` | Accel `18.0` grounded | `Walk` (`baseSpeed: 1.70`) |
| **Run (Default)** | `4.40 m/s` | Accel `18.0` grounded | `Run` (`baseSpeed: 4.40`) |
| **Sprint (`Shift`)** | `6.80 m/s` | Accel `18.0` grounded | `Sprint` (`baseSpeed: 6.80`) |
| **Jump (`Space`)** | Air control (`7.5` accel) | Launch `vy = 6.9 m/s`, min tap release clamp `4.8 m/s`, gravity `-18.5 m/s²` | `Jump_Start` → `Jump_Loop` → `Land` |
| **Dodge (`Ctrl` / `R`)** | `7.6 m/s` directional impulse | `0.44 s` active window with invulnerability frames | `Dodge` |

## 3. Anti-Foot-Slide Synchronization & Camera-Relative Math

- **True Screen-Relative Direction:** For camera view yaw `camYaw`, screen-right is computed accurately as `forward × up = (-cos(camYaw), 0, sin(camYaw))`, ensuring `W`/`A`/`S`/`D` and diagonal normalized inputs (`|v| <= 1.0`) align smoothly with `ThirdPersonCamera`.
- **Physics-Resolved Animation Speed:** `CharacterController` reads actual horizontal displacement covered per fixed step from Rapier (`_resolvedHorizSpeed`) and scales gait `AnimationAction.timeScale` (`0.72`–`1.35`) to match ground distance traveled. Pushing into walls or steep pillars stalls resolved displacement cleanly so feet do not slide in place.
- **Ground & Slope Handling:** `CharacterPhysicsController` enables Rapier `autostep(0.45 m)`, `snapToGround(0.35 m)`, and `50°` walkable slope clamping, allowing smooth ascent up Arcane Sanctum marble terraces and the arched stone bridge.

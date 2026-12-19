# Magic Game Engine — Hero Animation Library & State Machine

**Character:** `hero_arcane_warden` (Kaelen, Astral Sanctum Warden)  
**Armature:** `ArcaneWarden_Rig` (`67` bones / sockets)  
**Authoring Rate:** `30 FPS` (`rig_and_animate_hero.py`)  
**Total Exported Clips:** `25` distinct actions embedded in `hero_arcane_warden.glb`

---

## 1. Authoring Quality & Anti-Foot-Slide Solver

All 25 clips are solved analytically in Blender 5.3.1 rather than procedurally jittered at runtime:
- **Exact World-Space 2-Bone IK (`Leg` & `Arm`):** Grounded feet are placed explicitly with `Z_sole >= 0` (`ANKLE_HEIGHT` clearance) before solving knee pole alignment and ankle horizontal lock (`Foot_{L,R}`, `Toe_{L,R}`).
- **Shortest-Arc `SWING_Y` Orientation:** Bone orientations use rest-axis shortest-arc swing rotations to avoid spurious roll twisting around bone axes.
- **Quaternion Continuity (`q.dot(prev) < 0` check):** Adjacent keyframes negate antipodal quaternions during export so Three.js `QuaternionKeyframeTrack` slerp never flips 360° mid-clip.
- **Cyclic Closure (`t = 1.0 -> 0.0`):** Looping clips (`Idle_Breathing`, `Idle_Alert`, `Walk`, `Run`, `Sprint`, `Jump_Loop`, `Fall`, `Spell_Charge`) sample `t = 0.0` on their final frame with Blender `CYCLES` F-curve modifiers for zero-pop looping.
- **Runtime Speed-Matching (`CharacterController.js`):** During grounded `Walk`, `Run`, and `Sprint`, `AnimationController` scales `action.timeScale` proportionally to horizontal velocity vs. each state's calibrated `baseSpeed` (`1.70`, `4.40`, `6.80 m/s`), eliminating foot sliding on uneven Sanctum slopes and steps.

---

## 2. Complete 25-Clip Inventory

`Loop`: `LoopRepeat` (`loop: true`) vs. `LoopOnce` (`loop: false`, `clampWhenFinished: true`).  
`Fade`: default crossfade blend window in seconds (`HERO_ANIMATION_STATES` in `src/engine/character/AnimationStateMachine.js`).

| # | Clip Name | Frames (`30 FPS`) | Duration | Loop | Priority | Fade (s) | Auto Next State | Speed (`m/s`) / Facial Expression |
| ---: | :--- | ---: | ---: | :---: | ---: | ---: | :--- | :--- |
| 1 | `Idle_Breathing` | 90 | 3.00 s | Yes | 0 | 0.28 | — | `Smile` (`0.14`) + auto blink |
| 2 | `Idle_Alert` | 60 | 2.00 s | Yes | 1 | 0.24 | — | `CastFocus` (`0.22`) |
| 3 | `Walk` | 30 | 1.00 s | Yes | 2 | 0.22 | — | `1.70 m/s` locomotion base |
| 4 | `Run` | 20 | 0.67 s | Yes | 2 | 0.18 | — | `4.40 m/s` locomotion base |
| 5 | `Sprint` | 16 | 0.53 s | Yes | 2 | 0.16 | — | `6.80 m/s` · `Effort` (`0.35`) |
| 6 | `Move_Start` | 16 | 0.53 s | No | 3 | 0.12 | `Walk` | Acceleration launch leaning forward |
| 7 | `Move_Stop` | 18 | 0.60 s | No | 3 | 0.16 | `Idle_Breathing` | Deceleration brace plant |
| 8 | `Jump_Start` | 12 | 0.40 s | No | 5 | 0.08 | `Jump_Loop` | Crouch-to-launch · `Effort` (`0.55`) |
| 9 | `Jump_Loop` | 24 | 0.80 s | Yes | 5 | 0.14 | — | Airborne tuck · `Effort` (`0.30`) |
| 10 | `Land` | 16 | 0.53 s | No | 5 | 0.10 | `Idle_Alert` | Knee absorb settle · `Effort` (`0.35`) |
| 11 | `Fall` | 20 | 0.67 s | Yes | 5 | 0.16 | — | Extended descent balance · `CastFocus` (`0.45`) |
| 12 | `Turn_Left` | 18 | 0.60 s | No | 3 | 0.14 | `Idle_Alert` | Counter-clockwise pivot step |
| 13 | `Turn_Right` | 18 | 0.60 s | No | 3 | 0.14 | `Idle_Alert` | Clockwise pivot step |
| 14 | `Dodge` | 20 | 0.67 s | No | 7 | 0.09 | `Idle_Alert` | Low evasive sidestep/dash · `Effort` (`0.70`) |
| 15 | `Attack_Staff` | 28 | 0.93 s | No | 6 | 0.10 | `Idle_Alert` | Two-handed arc sweep · `Effort` (`0.65`) |
| 16 | `Attack_Melee` | 26 | 0.87 s | No | 6 | 0.10 | `Idle_Alert` | Quick close-quarters strike · `Effort` (`0.65`) |
| 17 | `Spell_Prepare` | 20 | 0.67 s | No | 6 | 0.14 | `Spell_Charge` | Left focus hand raised · `CastFocus` (`0.75`) |
| 18 | `Spell_Charge` | 36 | 1.20 s | Yes | 6 | 0.18 | — | Looping channel hover · `CastFocus` (`0.85`) |
| 19 | `Spell_Cast` | 22 | 0.73 s | No | 7 | 0.08 | `Spell_Release` | Forward spell thrust · `Effort` (`0.80`) |
| 20 | `Spell_Release` | 20 | 0.67 s | No | 6 | 0.16 | `Idle_Alert` | Recoil follow-through · `CastFocus` (`0.40`) |
| 21 | `Hit_React` | 18 | 0.60 s | No | 8 | 0.07 | `Idle_Alert` | Chest flinch recoil · `HitWince` (`0.90`) |
| 22 | `Stagger` | 32 | 1.07 s | No | 8 | 0.10 | `Idle_Alert` | Heavy knockback step-back · `HitWince` (`0.95`) |
| 23 | `Knockdown` | 38 | 1.27 s | No | 9 | 0.12 | `Idle_Alert` | Ground impact fall · `HitWince` (`1.00`) |
| 24 | `Death` | 44 | 1.47 s | No (Terminal) | 10 | 0.18 | — | Terminal collapse (`locked: true`) · `HitWince` (`0.85`) |
| 25 | `Victory` | 48 | 1.60 s | No | 7 | 0.22 | `Idle_Breathing` | Triumph staff raise · `Smile` (`0.85`) |

---

## 3. State Machine Priority & Blending Rules

Managed by `AnimationStateMachine.js` and `AnimationController.js`:
- **Smooth Crossfades Only:** Every state change executes `action.crossFadeFrom(prev, fadeSec, true)` (no abrupt switching). `CharacterController` supports overriding locomotion while manually previewing clips in the Showcase via `suppressLocomotion: true`.
- **Priority Interrupts:** Higher-priority states (`Hit_React` 8, `Knockdown` 9, `Death` 10, `Dodge`/`Spell_Cast` 7) cleanly preempt lower-priority locomotion/idle/windup states.
- **Terminal Lock:** `Death` marks the state machine `locked = true` (`terminal: true`), preventing accidental wake-up unless transitioned with `{ force: true }` (e.g., reset/respawn or Showcase clip picker).
- **Root Motion Modes:** `AnimationController` supports `'apply'`, `'inPlace'`, and `'extractDelta'` (extracting local `Root` bone horizontal frame delta while zeroing XY drift on the bone transform so world physics/capsule controllers remain authoritative).

---

## 4. Normalized Timeline Animation Events (`AnimationEvents.js`)

Events fire accurately across variable frame times and loop boundaries (`currNorm < prevNorm` wrap check):

| Clip Name | `timeNorm` | Event Name | Payload / Purpose |
| :--- | ---: | :--- | :--- |
| `Walk` / `Run` / `Sprint` | `0.03–0.05`, `0.53–0.55` | `footstep_l`, `footstep_r` | `{ foot: 'L' \| 'R', weight: 0.65 \| 0.90 \| 1.0 }` |
| `Jump_Start` | `0.48` | `jump_launch` | `{ impulseY: 6.2 }` |
| `Land` | `0.08` | `land_impact` | `{ heavy: true }` |
| `Dodge` | `0.10` / `0.72` | `dodge_dash_start` / `dodge_dash_end` | `{ speedMult: 1.9 }` |
| `Attack_Staff` | `0.30` / `0.48` / `0.72` | `attack_swing_start` / `attack_hit_window` / `attack_swing_end` | `Socket_Staff_R` active strike window |
| `Attack_Melee` | `0.32` / `0.50` | `melee_strike_start` / `melee_hit_window` | `Socket_Cast_L` active strike window |
| `Spell_Prepare` | `0.25` | `spell_sigil_open` | Opens casting glow on `Socket_Cast_L` |
| `Spell_Charge` | `0.50` | `spell_charge_pulse` | Periodic pulse while channeling |
| `Spell_Cast` | `0.36` / `0.75` | `spell_release` / `spell_followthrough` | Releases orb from `Socket_Cast_Center` |
| `Death` | `0.78` | `death_collapse` | Body ground contact cue |

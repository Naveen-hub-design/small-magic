# Magic Game Engine — Character Authoring & Runtime Pipeline

**Blender Version:** `5.3.1` (hash `6dba84d904e6`, Windows Release)  
**Primary Hero Asset:** **Kaelen, Astral Sanctum Warden** (`hero_arcane_warden`)  
**Primary Weapon Asset:** **Arcane Warden Staff** (`arcane_warden_staff`)  
**License:** `CC0-1.0` (100% original geometry, textures, skeleton, and animations)

---

## 1. Design Goals & Architectural Separation

The character pipeline is built as a scene-agnostic, reusable production framework under `src/engine/character/` so future NPCs, enemies, and bosses share identical validation, asset loading, blending, socket attachment, LOD switching, and GPU disposal paths.

```
tools/blender/
  hero_proportions.py          Canonical 1.72m rig & coordinate specification
  generate_hero_textures.py    Uncompressed 14x PNG PBR atlas synthesis
  create_hero_character.py     Mesh modeling, UVs, shape keys, LOD0/1/2 + Staff GLB
  rig_and_animate_hero.py      67-bone armature, weight cleanup, 2-bone IK, 25 clips
        │
        ▼  (uncompressed .blend / .glb / .png preserved under assets/source/hero/)
tools/assets/buildAssets.mjs   AssetValidator + Meshopt QUANTIZE + BasisU KTX2 (UASTC/ETC1S)
        │
        ▼  (compressed runtime assets emitted under public/assets/)
src/engine/character/
  HeroAssetLoader.js           Shared single-skeleton THREE.LOD builder + weapon binding
  CharacterAttachmentManager.js Socket lookup & dynamic weapon/VFX mounting
  AnimationEvents.js           Normalized [0, 1] wrap-safe timeline triggers
  AnimationStateMachine.js     Data-driven 25-state priority & transition graph
  AnimationController.js       AnimationMixer crossfading, blinks, expressions, root delta
  CharacterController.js       Scene-agnostic locomotion, grounding & anti-foot-slide scaling
```

---

## 2. Coordinate Conventions & Scale

Defined in `tools/blender/hero_proportions.py`:

- **Hero Stature:** `1.72 m` (`HERO_HEIGHT_M = 1.72`), standing cleanly with soles at `Z = 0` (`Y = 0` in glTF/Three.js).
- **Blender Authoring Frame → glTF Export (`export_yup=True`):**
  - Blender `+Z` (Up) → glTF/Three.js `+Y`
  - Blender `-Y` (Character Forward) → glTF/Three.js `+Z`
  - Blender `+X` (Character Left `_L`) → glTF/Three.js `+X`
  - Blender `-X` (Character Right `_R`) → glTF/Three.js `-X`
- **A-Pose Rest Angle:** Shoulders/arms rest in a natural `28°` A-pose (`Clavicle` -> `UpperArm` -> `Forearm` -> `Hand`) for clean shoulder deformation and natural cloth drape without underarm pinching.

---

## 3. Modeling, Materials, & Texture Atlases

Source textures are generated uncompressed via `tools/blender/generate_hero_textures.py` (14 PNG files in `assets/source/hero/textures/`) and packed across **3 Hero PBR materials** + **1 Staff PBR material** so draw calls remain minimal:

| Material Slot | Resolution | Maps Synthesized | Primary Surface Details |
| :--- | :--- | :--- | :--- |
| `Mat_Hero_FaceAndHair` | `1024×1024` | Albedo, Normal, ORM | Stylized skin shading, sclera/iris/pupil UV region, eyebrow curves, subtle lip tone, vertical indigo-violet hair strand normal grooves |
| `Mat_Hero_RobesAndCloth` | `1024×1024` | Albedo, Normal, ORM, Emissive | Diamond-quilted slate-blue gambeson weave, sapphire cloak fabric, crimson waist sash, gold/cyan geometric rune hem embroidery (emissive glow) |
| `Mat_Hero_LeatherAndMetal` | `1024×1024` | Albedo, Normal, ORM | Brushed espresso boot/glove leather, shoulder/hip brass-gold trim, belt buckle, hip satchel flap & stitching |
| `Mat_Arcane_Staff` | `512×512` | Albedo, Normal, ORM, Emissive | Twisted dark-ash wood grain, antique gold filigree bands & crystal cradle claws, glowing faceted azure-cyan ether core crystal |

### Facial Morph Targets (Shape Keys)
`Hero_ArcaneWarden_LOD0` carries **5 facial shape keys** initialized cleanly to `0.0` weight at export (`Basis` = resting neutral gaze):
1. `Blink` — Upper eyelid blink closure (driven automatically by `AnimationController` every `~2.4–5.0 s`).
2. `Smile` — Cheerful brow lift and mouth corner rise (used during `Idle_Breathing` and `Victory`).
3. `CastFocus` — Focused narrowed gaze and brow concentration (used during `Idle_Alert`, `Fall`, `Spell_Prepare`, `Spell_Charge`, `Spell_Release`).
4. `Effort` — Tightened jaw and intense brow press (used during `Sprint`, `Jump_Start`, `Land`, `Dodge`, `Attack_Staff`, `Attack_Melee`, `Spell_Cast`).
5. `HitWince` — Recoil squint and grimace (used during `Hit_React`, `Stagger`, `Knockdown`, `Death`).

---

## 4. Skeleton Hierarchy, Sockets & Skinning

Armature `ArcaneWarden_Rig` contains **67 named nodes** (`JOINTS` in `hero_proportions.py`), exported with `export_def_bones=False` so non-deforming socket bones remain addressable inside the glTF scene graph:

- **Core Spine & Head (10):** `Root` → `Hips` → `Spine` → `Spine1` → `Spine2` → `Neck` → `Head` → (`Jaw`, `Eye_L`, `Eye_R`).
- **Left & Right Arms + Hands (30):** `Clavicle_{L,R}` → `UpperArm_{L,R}` → `Forearm_{L,R}` → `Hand_{L,R}` plus 5 proximal/distal finger pairs (`Thumb`, `Index`, `Middle`, `Ring`, `Pinky`, each `01`/`02`) per hand for natural staff grip and spellcasting finger splay.
- **Legs & Feet (8):** `Thigh_{L,R}` → `Shin_{L,R}` → `Foot_{L,R}` → `Toe_{L,R}`.
- **Secondary Cloth & Cloak Bones (6):** `RobeFront_L`, `RobeFront_R`, `RobeBack_01` → `RobeBack_02`, `Mantle_L`, `Mantle_R`.
- **Attachment & VFX Sockets (7):**
  - `Socket_Staff_R` (parent: `Hand_R`) — Active main-hand staff grip transform.
  - `Socket_Cast_R` (parent: `Hand_R`) — Right-hand spell focus emission point.
  - `Socket_Cast_L` (parent: `Hand_L`) — Left-hand spell focus orb & sigil emitter (`CharacterController` mounts `Hero_CastFocusOrb_L` here).
  - `Socket_Cast_Center` (parent: `Spine2`) — Two-hand chest-forward projectile origin.
  - `Socket_Back_Stow` (parent: `Spine2`) — Back holster/stow slot for unequipped staves.
  - `Socket_Head_Crown` (parent: `Head`) — Crown/halo/status icon anchor above head.
  - `Socket_Chest_Core` (parent: `Spine2`) — Chest arcane amulet/mantle anchor.

### Skin Weight Cleanup
Before glTF export, `rig_and_animate_hero.py` filters vertex weights to at most **4 bone influences per vertex** and re-normalizes every vertex weight sum to `1.0` so GPU hardware skinning (`JOINTS_0` / `WEIGHTS_0`) matches Blender viewport deformation without overflowing `VEC4` attributes.

---

## 5. Multi-LOD Authoring & Compression Pipeline

Three mesh tiers are stored inside the character GLB under a **single shared `ArcaneWarden_Rig` skeleton** so switching LOD distances never duplicates animation evaluation or breaks pose synchronization:

| Tier | Node Name | Hero Triangles | Staff (`arcane_warden_staff`) Tris | Purpose |
| :--- | :--- | ---: | ---: | :--- |
| `LOD0` | `Hero_ArcaneWarden_LOD0` | 10,872 | 1,316 | Close-up / Showcase / MEDIUM–ULTRA close camera |
| `LOD1` | `Hero_ArcaneWarden_LOD1` | 6,087 | 722 | Medium range / default `LOW` profile `forceMinLOD: 1` |
| `LOD2` | `Hero_ArcaneWarden_LOD2` | 3,043 | 367 | Far courtyard / crowd distance |

### Asset Validation & Compression (`tools/assets/buildAssets.mjs`)
1. `AssetValidator.js` checks geometry attributes (`POSITION`, `NORMAL`, `TEXCOORD_0`), validates `JOINTS_0` and normalized `WEIGHTS_0` sums on skinned primitives, checks `REQUIRED_HERO_BONES`, verifies all `animations`, validates monotonic LOD triangle counts (`LOD0 >= LOD1 >= LOD2`), and verifies `blendSourcePath` existence when declared.
2. **Textures:** Hero albedo/normal/emissive maps encode with **BasisU UASTC + Zstd** (`--uastc`) for high surface fidelity; ORM maps encode cleanly alongside per-asset manifest tracking (`KHR_texture_basisu`).
3. **Geometry:** Quantized and compressed using `EXT_meshopt_compression` (`QUANTIZE`).
4. **Source Preservation:** `.blend`, uncompressed `.glb`, and `.png` sources remain untouched under `assets/source/hero/`.

---

## 6. Three.js Integration & Profile Scaling

- **`HeroAssetLoader.js`**: Recursively discovers `Hero_.*_LOD(\d+)` nodes even when exported as children of `ArcaneWarden_Rig`, moves them into a `THREE.LOD` bound to the single skeleton, attaches `arcane_warden_staff` via `CharacterAttachmentManager.attach('Socket_Staff_R', ...)`, and resets morph influences cleanly.
- **Graphics Profile Distances (`HERO_PROFILE_LOD_CONFIG`)**:
  - `LOW`: distances `[0, 7, 16]`, `forceMinLOD: 1` (locks Hero to `LOD1` `6,087` tris or lower), shadow casting up to `LOD1`.
  - `MEDIUM`: distances `[0, 12, 26]`, `forceMinLOD: 0`, shadow casting up to `LOD1`.
  - `HIGH`: distances `[0, 20, 42]`, `forceMinLOD: 0`, shadow casting up to `LOD1`.
  - `ULTRA`: distances `[0, 28, 56]`, `forceMinLOD: 0`, shadow casting up to `LOD2`.
- **`dispose()` Cleanup:** `CharacterController.dispose()` and `HeroAssetLoader.disposeBundle()` detach attachments, dispose instantiated orb geometry/materials, stop `AnimationMixer` actions, and clear socket maps cleanly without double-disposing shared template buffers managed by `AssetStreamingManager`.

---

## 7. Extending for Future Enemies & Bosses (Milestone 7+)

Any future character or creature can reuse the entire runtime stack immediately by:
1. Exporting its multi-LOD rigged GLB (`<Name>_LOD0/1/2` + `Socket_*` nodes + named clips) through `npm run assets:build`.
2. Defining an enemy/boss state table (matching or extending `HERO_ANIMATION_STATES`) and timeline events (`DEFAULT_HERO_ANIMATION_EVENTS`).
3. Loading via `HeroAssetLoader.loadHeroInstance({ heroAssetId, staffAssetId, profileId })` and driving it through `CharacterController` / `AnimationController`.

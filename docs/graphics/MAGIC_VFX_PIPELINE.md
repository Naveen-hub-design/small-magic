# Magic VFX & Procedural Audio Pipeline

## 1. Pooled VFX Architecture (`src/engine/vfx/`)
Designed for zero per-frame object/geometry allocation churn and strict RTX 2050 4GB / RTX 3050 4GB/6GB memory discipline:

- `VFXPool.js`: Bounded free-list/active-set object pool with oldest-active eviction and hit/reuse instrumentation (`getStats()`).
- `MagicShaderLibrary.js`: Procedural GLSL shaders for WebGL 2 plus automatic WebGPU / `VERY_LOW`-safe translucent `MeshBasicMaterial` fallbacks (`setProfileMode`):
  - **Elemental Core Shader**: Vertex normal wobble + multi-frequency plasma banding (`uTime`, `uColorInner`, `uColorOuter`, `uIntensity`).
  - **Rune Circle Shader**: Concentric sacred geometry sigil rings, rotational glyph ticks (`uSpokes`), and soft feather falloff (`AdditiveBlending`).
  - **Arcane Shield Fresnel Dome Shader**: View-angle Fresnel rim glow (`pow(1.0 - abs(dot(N, V)), 2.15)`), vertical harmonic energy bands, hex lattice spokes, and hit-flash reactive blend (`uHitFlash`).
- `ParticleSystem.js`: Single-draw-call `THREE.Points` GPU buffer pool (`760` max slots) updating positions, colors, drag, and gravity in place inside typed arrays (`Float32Array`) with zero GC allocations.
- `ProjectileTrail.js`: Element-distinct pooled 3D projectile silhouettes (Fire orb + ring, Ice faceted spear crystal, Arcane dual-ringed singularity core) paired with pooled motion-wake spheres and directional particle wakes.
- `ArcaneRuneEffect.js`: Pooled ground casting circles and impact rune decals (disabled automatically under `VERY_LOW`).
- `ImpactEffect.js`: Pooled radial shockwave rings, pre-allocated 14-vertex branching 3D lightning zig-zag `THREE.Line` bolts, charge hand orb, Arcane Shield dome + halo assembly, and strictly capped **`2` pooled `PointLight` flashes** max.
- `ScreenEffectManager.js`: Subtle camera shake and FOV dash pulse hooked to `ThirdPersonCamera` without extra render targets.
- `VFXManager.js`: Central coordinator subscribing to `SpellCastingController` and `GameplayScene` VFX events.

## 2. Graphics Profile Visual Scaling (Invariant Simulation)

| Profile | Particle Budget | Particle Size | Trail Density | Complex GLSL Shaders | Flash Lights (`<= 2`) | Ground Decals |
|---|---|---|---|---|---|---|
| `VERY_LOW` | `96` | `0.18` | `0.30` | Off (basic translucent) | Off | Off |
| `LOW` | `180` | `0.20` | `0.55` | On (WebGL 2) | Off | On |
| `MEDIUM` | `340` | `0.22` | `0.78` | On (WebGL 2) | On | On |
| `HIGH` | `540` | `0.24` | `1.00` | On (WebGL 2) | On | On |
| `ULTRA` | `760` | `0.26` | `1.00` | On (WebGL 2) | On | On |

Under `?renderer=webgpu`, `MagicShaderLibrary` routes cleanly to WebGPU-compatible translucent materials so `THREE.WebGPURenderer` renders projectiles, trails, and shields cleanly without `ShaderMaterial` incompatibility errors.

## 3. Procedural Web Audio Synthesizer (`src/engine/audio/MagicAudioManager.js`)
- Synthesizes original elemental sound effects in real time (fire roar + sub thump, crystalline ice chime shatter, bandpass lightning crackle + thunder snap, arcane harmonic release, shield dome activation/deflection, enhanced dash whoosh, and shrine unlock chords).
- Respects browser autoplay rules (`AudioContext` initializes lazily via `unlockFromUserGesture`), caps active concurrent voices (`maxVoices = 10`) and per-cue interval (`45 ms`), provides mute (`M` key / HUD pill) + volume controls, and degrades silently if Web Audio is unavailable.

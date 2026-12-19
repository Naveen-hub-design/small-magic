import * as THREE from 'three';
import { MagicShaderLibrary } from './MagicShaderLibrary.js';
import { ParticleSystem } from './ParticleSystem.js';
import { ProjectileTrail } from './ProjectileTrail.js';
import { ArcaneRuneEffect } from './ArcaneRuneEffect.js';
import { ImpactEffect } from './ImpactEffect.js';
import { ScreenEffectManager } from './ScreenEffectManager.js';

/**
 * Top-level pooled VFX orchestrator scaling solely visual complexity across VERY_LOW..ULTRA
 * and supporting both WebGL2 procedural GLSL shaders and WebGPU-safe material fallbacks.
 */
export class VFXManager {
  /**
   * @param {{
   *   scene: THREE.Scene,
   *   backend?: 'webgl2' | 'webgpu',
   *   thirdPersonCamera?: any,
   *   profile?: any
   * }} options
   */
  constructor(options) {
    this.scene = options.scene;
    this.backend = options.backend === 'webgpu' ? 'webgpu' : 'webgl2';
    this.elapsed = 0;

    this.shaderLibrary = new MagicShaderLibrary({
      backend: this.backend,
      allowComplexShaders: options.profile?.id !== 'VERY_LOW'
    });
    this.particles = new ParticleSystem(this.scene, { maxParticles: 760 });
    this.runes = new ArcaneRuneEffect(this.scene, this.shaderLibrary);
    this.trails = new ProjectileTrail(this.scene, this.shaderLibrary, this.particles);
    this.impacts = new ImpactEffect(this.scene, this.shaderLibrary);
    this.screenEffects = new ScreenEffectManager({ thirdPersonCamera: options.thirdPersonCamera ?? null });

    this.profileId = 'HIGH';
    this.allowDecals = true;
    this.activeQualityScale = 1.0;

    if (options.profile) {
      this.applyProfile(options.profile);
    }
  }

  setCamera(thirdPersonCamera) {
    this.screenEffects.setCamera(thirdPersonCamera);
  }

  applyProfile(profile) {
    if (!profile) return;
    const id = profile.id || 'HIGH';
    this.profileId = id;

    const presets = {
      VERY_LOW: {
        particleBudget: 96,
        particleSize: 0.18,
        trailDensity: 0.3,
        allowComplexShaders: false,
        allowFlashLights: false,
        allowDecals: false,
        screenIntensity: 0.45,
        qualityScale: 0.35
      },
      LOW: {
        particleBudget: 180,
        particleSize: 0.2,
        trailDensity: 0.55,
        allowComplexShaders: true,
        allowFlashLights: false,
        allowDecals: true,
        screenIntensity: 0.65,
        qualityScale: 0.55
      },
      MEDIUM: {
        particleBudget: 340,
        particleSize: 0.22,
        trailDensity: 0.78,
        allowComplexShaders: true,
        allowFlashLights: true,
        allowDecals: true,
        screenIntensity: 0.85,
        qualityScale: 0.8
      },
      HIGH: {
        particleBudget: 540,
        particleSize: 0.24,
        trailDensity: 1.0,
        allowComplexShaders: true,
        allowFlashLights: true,
        allowDecals: true,
        screenIntensity: 1.0,
        qualityScale: 1.0
      },
      ULTRA: {
        particleBudget: 760,
        particleSize: 0.26,
        trailDensity: 1.0,
        allowComplexShaders: true,
        allowFlashLights: true,
        allowDecals: true,
        screenIntensity: 1.15,
        qualityScale: 1.2
      }
    };

    const cfg = presets[id] || presets.HIGH;
    this.activeQualityScale = cfg.qualityScale;
    this.allowDecals = cfg.allowDecals;

    this.shaderLibrary.setProfileMode({
      backend: this.backend,
      allowComplexShaders: cfg.allowComplexShaders
    });
    this.particles.setProfileBudget(cfg.particleBudget, cfg.particleSize);
    this.trails.setProfileQuality({ trailDensity: cfg.trailDensity });
    this.impacts.setProfileQuality({ allowFlashLights: cfg.allowFlashLights });
    this.screenEffects.setProfileQuality({
      enabled: id !== 'VERY_LOW',
      intensityScale: cfg.screenIntensity
    });
  }

  handleMagicEvent(type, payload = {}) {
    switch (type) {
      case 'charge_start': {
        const def = payload.spellDef;
        if (payload.origin) {
          this.impacts.showChargeOrb(payload.origin, def?.element ?? 'arcane', 0.05);
        }
        if (this.allowDecals && payload.caster?.position) {
          this.runes.spawnGroundRune(payload.caster.position, {
            element: def?.element ?? 'arcane',
            startScale: 1.35,
            endScale: 2.0,
            duration: 0.65,
            spin: 2.4
          });
        }
        break;
      }
      case 'charge_tick': {
        if (payload.origin) {
          this.impacts.showChargeOrb(
            payload.origin,
            payload.spellDef?.element ?? 'arcane',
            payload.chargeRatio ?? 0
          );
          if (Math.random() < 0.45 * this.activeQualityScale) {
            this.particles.emitBurst(payload.origin, {
              count: 3,
              element: payload.spellDef?.element ?? 'arcane',
              speed: 1.6,
              spread: 0.8
            });
          }
        }
        break;
      }
      case 'charge_end': {
        this.impacts.hideChargeOrb();
        break;
      }
      case 'projectile_spawn': {
        this.trails.spawn(payload.id, {
          element: payload.spellDef?.element ?? 'arcane',
          position: payload.position,
          direction: payload.direction,
          chargeRatio: payload.chargeRatio ?? 0
        });
        this.particles.emitBurst(payload.position, {
          count: 14,
          element: payload.spellDef?.element ?? 'arcane',
          speed: 3.4
        });
        this.impacts.spawnFlashLight(
          payload.position,
          payload.spellDef?.colorPrimary ?? '#52efff',
          2.6,
          0.14
        );
        break;
      }
      case 'projectile_update': {
        this.trails.updateProjectile(payload.id, payload);
        break;
      }
      case 'projectile_despawn': {
        this.trails.despawn(payload.id);
        break;
      }
      case 'projectile_impact': {
        this.trails.despawn(payload.id);
        const element = payload.spellDef?.element ?? 'arcane';
        const charged = (payload.chargeRatio ?? 0) > 0.05;
        const pos = payload.position;
        if (!pos) break;

        this.particles.emitBurst(pos, {
          count: charged ? 44 : 26,
          element,
          speed: charged ? 6.8 : 4.8,
          spread: 1.15
        });
        this.impacts.spawnShockwave(pos, {
          element,
          startScale: 0.5,
          endScale: (payload.spellDef?.aoeRadius ?? 2.4) * (charged ? 1.55 : 1.25),
          duration: charged ? 0.44 : 0.34
        });
        if (this.allowDecals) {
          this.runes.spawnGroundRune(
            new THREE.Vector3(pos.x, Math.max(0.02, pos.y - 0.65), pos.z),
            {
              element,
              startScale: 1.1,
              endScale: (payload.spellDef?.aoeRadius ?? 2.4) * (charged ? 1.45 : 1.15),
              duration: 0.8,
              spin: element === 'fire' ? 1.4 : -2.1
            }
          );
        }
        this.impacts.spawnFlashLight(
          pos,
          payload.spellDef?.colorPrimary ?? '#52efff',
          charged ? 6.2 : 4.2,
          0.24
        );
        this.screenEffects.triggerImpactShake(element, charged);
        break;
      }
      case 'lightning_bolt': {
        this.impacts.spawnLightningBolt(payload.start, payload.end, payload.chainPoints || []);
        this.particles.emitBurst(payload.end, {
          count: 32,
          element: 'lightning',
          speed: 7.4,
          spread: 1.2
        });
        if (Array.isArray(payload.chainPoints)) {
          for (const pt of payload.chainPoints) {
            this.particles.emitBurst(pt, { count: 16, element: 'lightning', speed: 5.2 });
          }
        }
        if (this.allowDecals && payload.end) {
          this.runes.spawnGroundRune(
            new THREE.Vector3(payload.end.x, Math.max(0.02, payload.end.y - 0.65), payload.end.z),
            { element: 'lightning', startScale: 1.2, endScale: 2.6, duration: 0.55, spin: 3.4 }
          );
        }
        this.screenEffects.triggerImpactShake('lightning', true);
        break;
      }
      case 'shield_activate': {
        this.impacts.activateShieldDome(payload.caster);
        if (payload.caster?.position) {
          this.particles.emitBurst(
            new THREE.Vector3(payload.caster.position.x, payload.caster.position.y + 1.0, payload.caster.position.z),
            { count: 22, element: 'shield', speed: 3.8 }
          );
          if (this.allowDecals) {
            this.runes.spawnGroundRune(payload.caster.position, {
              element: 'arcane',
              startScale: 1.4,
              endScale: 2.35,
              duration: 0.9,
              spin: 1.9
            });
          }
        }
        break;
      }
      case 'shield_hit': {
        this.impacts.triggerShieldHitFlash();
        if (payload.caster?.position) {
          this.particles.emitBurst(
            new THREE.Vector3(payload.caster.position.x, payload.caster.position.y + 1.1, payload.caster.position.z),
            { count: 18, element: 'shield', speed: 4.9 }
          );
        }
        this.screenEffects.triggerShieldBlockPulse(Boolean(payload.broken));
        break;
      }
      case 'shield_expire': {
        this.impacts.deactivateShieldDome();
        break;
      }
      case 'enhanced_dodge': {
        if (payload.position) {
          this.particles.emitBurst(
            new THREE.Vector3(payload.position.x, payload.position.y + 0.6, payload.position.z),
            { count: 18, element: payload.element || 'arcane', speed: 4.2 }
          );
          this.impacts.spawnShockwave(payload.position, {
            element: payload.element || 'arcane',
            startScale: 0.4,
            endScale: 1.9,
            duration: 0.28
          });
        }
        this.screenEffects.triggerDashPulse();
        break;
      }
      case 'elemental_death': {
        if (payload.position) {
          const el = payload.element || 'arcane';
          this.particles.emitBurst(payload.position, { count: 48, element: el, speed: 6.4, spread: 1.3 });
          this.impacts.spawnShockwave(payload.position, { element: el, startScale: 0.7, endScale: 4.1, duration: 0.5 });
          this.impacts.spawnFlashLight(payload.position, '#7ae6ff', 5.0, 0.3);
        }
        break;
      }
      default:
        break;
    }
  }

  update(dt) {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    this.elapsed += safeDt;
    this.shaderLibrary.updateUniformTime(this.elapsed);
    this.particles.update(safeDt);
    this.trails.update(safeDt);
    this.runes.update(safeDt);
    this.impacts.update(safeDt);
    this.screenEffects.update(safeDt);
  }

  getStats() {
    return {
      profileId: this.profileId,
      backend: this.backend,
      activeParticles: this.particles.getActiveCount(),
      particleBudget: this.particles.activeBudget,
      activeProjectiles: this.trails.activeProjectiles.size,
      activeShockwaves: this.impacts.activeRings.length,
      activeBolts: this.impacts.activeBolts.length,
      activeLights: this.impacts.activeLights.length,
      pools: {
        projectiles: this.trails.projPool.getStats(),
        wakes: this.trails.wakePool.getStats(),
        shockwaves: this.impacts.ringPool.getStats(),
        bolts: this.impacts.boltPool.getStats(),
        runes: this.runes.pool.getStats(),
        lights: this.impacts.lightPool.getStats()
      }
    };
  }

  clearAll() {
    this.particles.clearAll();
    this.trails.clearAll();
    this.runes.clearAll();
    this.impacts.clearAll();
  }

  dispose() {
    this.clearAll();
    this.particles.dispose();
    this.trails.dispose();
    this.runes.dispose();
    this.impacts.dispose();
    this.shaderLibrary.dispose();
    this.screenEffects.dispose();
  }
}

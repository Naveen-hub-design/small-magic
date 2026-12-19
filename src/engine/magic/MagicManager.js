import { SpellEvents } from './SpellEvents.js';
import { ManaComponent } from './ManaComponent.js';
import { CooldownManager } from './CooldownManager.js';
import { SpellRegistry } from './SpellRegistry.js';
import { SpellUpgradeManager } from './SpellUpgradeManager.js';
import { StatusEffectManager } from './StatusEffectManager.js';
import { SpellTargeting } from './SpellTargeting.js';
import { MagicDamageResolver } from './MagicDamageResolver.js';
import { SpellCastingController } from './SpellCastingController.js';
import { ENHANCED_DODGE_DEF, SHIELD_ABILITY_DEF, SPELL_DEFINITIONS } from './SpellDefinition.js';

/**
 * Top-level modular orchestrator connecting SpellRegistry, Mana, Cooldowns, Casting,
 * Shield defense, Enhanced Dodge, Upgrades, Status Effects, VFX, Audio, and Save persistence.
 */
export class MagicManager {
  /**
   * @param {{
   *   damageSystem: import('../combat/DamageSystem.js').DamageSystem,
   *   physicsWorld?: import('../physics/PhysicsWorld.js').PhysicsWorld | null,
   *   targetingSystem?: import('../combat/TargetingSystem.js').TargetingSystem | null,
   *   caster?: any,
   *   vfxManager?: any,
   *   audioManager?: any,
   *   getCamera?: () => any,
   *   onUnlockNotice?: (spellDef: any) => void,
   *   onEntityStatusTick?: (entityId: string, effect: any) => void
   * }} options
   */
  constructor(options) {
    this.events = new SpellEvents();
    this.registry = new SpellRegistry(SPELL_DEFINITIONS);
    this.mana = new ManaComponent({ maxMana: 100, regenPerSec: 8.5, regenDelaySec: 0.75 });
    this.cooldowns = new CooldownManager();
    this.upgrades = new SpellUpgradeManager({
      onUpgrade: (info) => {
        this.events.emit('spell_upgraded', info);
      }
    });

    this.onEntityStatusTick = options.onEntityStatusTick ?? null;
    this.onUnlockNotice = options.onUnlockNotice ?? null;
    this.vfxManager = options.vfxManager ?? null;
    this.audioManager = options.audioManager ?? null;
    this.caster = options.caster ?? null;

    this.statusEffects = new StatusEffectManager({
      onApply: (entityId, effect) => {
        this.events.emit('status_applied', { entityId, effect });
      },
      onTick: (entityId, effect) => {
        this.onEntityStatusTick?.(entityId, effect);
        this.events.emit('status_tick', { entityId, effect });
      },
      onExpire: (entityId, effect) => {
        this.events.emit('status_expired', { entityId, effect });
      }
    });

    this.targeting = new SpellTargeting({
      physicsWorld: options.physicsWorld ?? null,
      targetingSystem: options.targetingSystem ?? null
    });

    this.damageResolver = new MagicDamageResolver({
      damageSystem: options.damageSystem,
      statusEffects: this.statusEffects,
      upgrades: this.upgrades,
      physicsWorld: options.physicsWorld ?? null,
      spellEvents: this.events
    });

    this.casting = new SpellCastingController({
      registry: this.registry,
      mana: this.mana,
      cooldowns: this.cooldowns,
      damageResolver: this.damageResolver,
      targeting: this.targeting,
      spellEvents: this.events,
      physicsWorld: options.physicsWorld ?? null,
      caster: this.caster,
      getCamera: options.getCamera,
      onVfxEvent: (type, payload) => this.vfxManager?.handleMagicEvent?.(type, payload),
      onAudioEvent: (type, payload) => this.audioManager?.handleMagicEvent?.(type, payload)
    });

    this.selectedSpellId = 'arcane_nova';
    this.shieldUnlocked = true;
    this.enhancedDodgeUnlocked = true;
  }

  attachVfxManager(vfxManager) {
    this.vfxManager = vfxManager;
  }

  attachAudioManager(audioManager) {
    this.audioManager = audioManager;
  }

  attachCaster(caster) {
    this.caster = caster;
    this.casting.caster = caster;
  }

  getSelectedSpell() {
    return this.registry.get(this.selectedSpellId);
  }

  selectSpell(spellId) {
    const def = this.registry.get(spellId);
    if (!def) return { selected: false, reason: 'unknown_spell' };
    if (!this.registry.isUnlocked(def.id)) {
      this.events.emit('spell_locked', { spellId: def.id, spellDef: def });
      return { selected: false, reason: 'locked', spellDef: def };
    }
    this.selectedSpellId = def.id;
    this.events.emit('spell_selected', { spellId: def.id, spellDef: def });
    return { selected: true, spellId: def.id, spellDef: def };
  }

  selectSlot(slotNumber) {
    const def = this.registry.getBySlot(slotNumber);
    if (!def) return { selected: false, reason: 'empty_slot' };
    return this.selectSpell(def.id);
  }

  unlockSpell(spellId, { autoSelect = true, notify = true } = {}) {
    const def = this.registry.get(spellId);
    if (!def) return { unlocked: false, reason: 'unknown_spell' };
    const isNew = this.registry.unlock(spellId);
    if (autoSelect) {
      this.selectedSpellId = spellId;
    }
    if (isNew) {
      this.events.emit('spell_unlocked', { spellId, spellDef: def });
      this.audioManager?.handleMagicEvent?.('spell_unlock', { spellDef: def });
      if (notify) {
        this.onUnlockNotice?.(def);
      }
    }
    return { unlocked: true, isNew, spellDef: def };
  }

  upgradeSpell(spellId, inventory = null) {
    if (!this.registry.isUnlocked(spellId)) {
      return { upgraded: false, reason: 'spell_locked' };
    }
    const res = this.upgrades.upgradeSpell(spellId, inventory);
    if (res.upgraded) {
      this.audioManager?.handleMagicEvent?.('spell_unlock', { spellId });
    }
    return res;
  }

  beginPrimaryCast({ holdCharge = false, immediate = false } = {}) {
    return this.casting.beginCast(this.selectedSpellId, { holdCharge, immediate });
  }

  releasePrimaryCast() {
    return this.casting.releaseCast();
  }

  /**
   * Quick instant cast (bound to Q / quick cast button) using currently selected elemental spell.
   */
  castQuickSelectedSpell(overrideSpellId = null) {
    const id = overrideSpellId && this.registry.isUnlocked(overrideSpellId) ? overrideSpellId : this.selectedSpellId;
    return this.casting.beginCast(id, { holdCharge: false, immediate: true });
  }

  activateShield() {
    if (!this.shieldUnlocked) return { activated: false, reason: 'locked' };
    return this.casting.activateShield();
  }

  /**
   * Attempts an enhanced magic dodge if cooldown & mana allow, falling back gracefully
   * to standard dodge rules via CharacterController when enhanced surge is unavailable.
   */
  triggerEnhancedDodge(moveDir = null) {
    if (!this.caster) return { executed: false, reason: 'no_caster' };
    this.casting.interrupt('dodge');

    const canEnhance =
      this.enhancedDodgeUnlocked &&
      this.cooldowns.isReady(ENHANCED_DODGE_DEF.id) &&
      this.mana.canAfford(ENHANCED_DODGE_DEF.manaCost);

    if (canEnhance) {
      const ok = this.caster.triggerDodge?.(moveDir, {
        enhanced: true,
        impulseSpeed: ENHANCED_DODGE_DEF.impulseSpeed,
        durationSec: ENHANCED_DODGE_DEF.durationSec
      });
      if (!ok) return { executed: false, reason: 'dodge_unavailable' };
      this.mana.consume(ENHANCED_DODGE_DEF.manaCost);
      this.cooldowns.startCooldown(ENHANCED_DODGE_DEF.id, ENHANCED_DODGE_DEF.cooldownSec);
      this.vfxManager?.handleMagicEvent?.('enhanced_dodge', {
        position: this.caster.position?.clone(),
        yaw: this.caster.yaw ?? 0,
        element: this.getSelectedSpell()?.element ?? 'arcane'
      });
      this.audioManager?.handleMagicEvent?.('enhanced_dodge', {});
      this.events.emit('enhanced_dodge_used', { manaCost: ENHANCED_DODGE_DEF.manaCost });
      return { executed: true, enhanced: true };
    }

    const stdOk = this.caster.triggerDodge?.(moveDir, { enhanced: false });
    return { executed: Boolean(stdOk), enhanced: false };
  }

  /**
   * Routes incoming damage to Arcane Shield mitigation before applying health damage.
   */
  processIncomingPlayerDamage(rawDamage) {
    return this.casting.mitigateIncomingDamage(rawDamage);
  }

  interruptCasting(reason = 'external') {
    return this.casting.interrupt(reason);
  }

  update(dt) {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    this.mana.update(safeDt);
    this.cooldowns.update(safeDt);
    this.statusEffects.update(safeDt);
    this.casting.update(safeDt);
  }

  getHUDState() {
    const spells = this.registry.getAllOrdered().map((def) => {
      const unlocked = this.registry.isUnlocked(def.id);
      const cdRem = this.cooldowns.getRemaining(def.id);
      const cdRatio = this.cooldowns.getRatioRemaining(def.id);
      const rank = this.upgrades.getRank(def.id);
      return {
        id: def.id,
        slotIndex: def.slotIndex,
        element: def.element,
        name: def.name,
        shortName: def.shortName,
        description: def.description,
        manaCost: def.manaCost,
        chargeManaCost: def.chargeManaCost,
        unlocked,
        selected: def.id === this.selectedSpellId,
        cooldownRemaining: cdRem,
        cooldownRatio: cdRatio,
        affordable: this.mana.canAfford(def.manaCost),
        rank,
        maxRank: this.upgrades.maxRank,
        colorPrimary: def.colorPrimary,
        colorSecondary: def.colorSecondary
      };
    });

    return {
      mana: Math.round(this.mana.currentMana),
      maxMana: this.mana.maxMana,
      manaRatio: this.mana.getRatio(),
      selectedSpellId: this.selectedSpellId,
      castState: this.casting.castState,
      chargeRatio: this.casting.chargeRatio,
      shieldActive: this.casting.shieldActive,
      shieldRemainingSec: Number(this.casting.shieldRemainingSec.toFixed(2)),
      shieldAbsorbRemaining: Math.round(this.casting.shieldAbsorbRemaining),
      shieldCooldownRemaining: this.cooldowns.getRemaining(SHIELD_ABILITY_DEF.id),
      shieldCooldownRatio: this.cooldowns.getRatioRemaining(SHIELD_ABILITY_DEF.id),
      enhancedDodgeCooldownRemaining: this.cooldowns.getRemaining(ENHANCED_DODGE_DEF.id),
      recentEvents: this.events.history.slice(-8).map((e) => ({ type: e.type, spellId: e.spellId, reason: e.reason })),
      spells
    };
  }

  exportSaveState() {
    return {
      unlockedSpells: this.registry.exportState(),
      selectedSpellId: this.selectedSpellId,
      upgrades: this.upgrades.exportState(),
      mana: this.mana.exportState(),
      shieldUnlocked: this.shieldUnlocked
    };
  }

  importSaveState(saved = null) {
    if (!saved || typeof saved !== 'object') return;
    this.registry.importState(saved.unlockedSpells);
    if (saved.upgrades) {
      this.upgrades.importState(saved.upgrades);
    }
    if (saved.mana) {
      this.mana.importState(saved.mana);
    }
    if (typeof saved.shieldUnlocked === 'boolean') {
      this.shieldUnlocked = saved.shieldUnlocked;
    }
    if (saved.selectedSpellId && this.registry.isUnlocked(saved.selectedSpellId)) {
      this.selectedSpellId = saved.selectedSpellId;
    } else {
      const unlocked = this.registry.getUnlockedOrdered();
      this.selectedSpellId = unlocked[0]?.id ?? 'arcane_nova';
    }
    this.cooldowns.clear();
    this.casting.clearAll();
  }

  resetEncounterState({ restoreMana = true, keepUnlocked = true } = {}) {
    this.casting.clearAll();
    this.cooldowns.clear();
    this.statusEffects.clearAll();
    if (restoreMana) {
      this.mana.reset(1.0);
    }
    if (!keepUnlocked) {
      this.registry.importState([]);
      this.upgrades.reset();
      this.selectedSpellId = 'arcane_nova';
    }
  }

  dispose() {
    this.casting.clearAll();
    this.statusEffects.clearAll();
    this.events.clear();
  }
}

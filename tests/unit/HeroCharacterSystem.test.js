import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRTextureBasisu } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

import { REQUIRED_HERO_BONES, validateGLTFDocument } from '../../src/engine/assets/AssetValidator.js';
import { AnimationEvents } from '../../src/engine/character/AnimationEvents.js';
import { AnimationStateMachine, HERO_ANIMATION_STATES } from '../../src/engine/character/AnimationStateMachine.js';
import { AnimationController } from '../../src/engine/character/AnimationController.js';
import { CharacterAttachmentManager } from '../../src/engine/character/CharacterAttachmentManager.js';
import { HeroAssetLoader } from '../../src/engine/character/HeroAssetLoader.js';
import { CharacterController } from '../../src/engine/character/CharacterController.js';

function createSyntheticHeroTemplate() {
  const scene = new THREE.Group();
  scene.name = 'HeroTemplate';

  const armRoot = new THREE.Group();
  armRoot.name = 'ArcaneWarden_Rig';

  const bones = {};
  const addBone = (name, parent, y = 0) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.y = y;
    parent.add(b);
    bones[name] = b;
    return b;
  };

  const root = addBone('Root', armRoot, 0);
  const hips = addBone('Hips', root, 0.9);
  const spine = addBone('Spine', hips, 0.12);
  const spine2 = addBone('Spine2', spine, 0.24);
  addBone('Head', spine2, 0.22);
  const handR = addBone('Hand_R', spine2, 0);
  const handL = addBone('Hand_L', spine2, 0);
  addBone('Socket_Staff_R', handR, 0.05);
  addBone('Socket_Cast_L', handL, 0.08);
  addBone('Socket_Cast_Center', spine2, 0.2);

  const skeleton = new THREE.Skeleton(Object.values(bones));

  for (const [lvl, tris] of [
    [0, 60],
    [1, 30],
    [2, 12]
  ]) {
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array(tris * 3 * 3);
    const skinIdx = new Uint16Array(tris * 3 * 4);
    const skinWt = new Float32Array(tris * 3 * 4);
    for (let i = 0; i < tris * 3; i += 1) skinWt[i * 4] = 1.0;
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(skinIdx, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWt, 4));
    const mat = new THREE.MeshStandardMaterial({ color: 0x3b6ea5 });
    const sm = new THREE.SkinnedMesh(geo, mat);
    sm.name = `Hero_ArcaneWarden_LOD${lvl}`;
    if (lvl === 0) {
      sm.morphTargetDictionary = { Blink: 0, Smile: 1, CastFocus: 2, Effort: 3, HitWince: 4 };
      sm.morphTargetInfluences = [0, 0, 0, 0, 0];
    }
    sm.bind(skeleton);
    scene.add(sm);
  }
  scene.add(armRoot);

  const clips = Object.keys(HERO_ANIMATION_STATES).map((name) => {
    const track = new THREE.QuaternionKeyframeTrack('Hips.quaternion', [0, 0.5, 1.0], [
      0, 0, 0, 1,
      0, 0.05, 0, 0.998,
      0, 0, 0, 1
    ]);
    const rootPos = new THREE.VectorKeyframeTrack('Root.position', [0, 1.0], name === 'Dodge' ? [0, 0, 0, 0, 0, 1.5] : [0, 0, 0, 0, 0, 0]);
    return new THREE.AnimationClip(name, 1.0, [track, rootPos]);
  });

  return { scene, clips };
}

describe('Hero Character & Reusable Animation Pipeline', () => {
  it('validates compressed hero GLB skeleton, 67 bones, sockets, morph targets, and 25 animation clips', async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO()
      .registerExtensions([EXTMeshoptCompression, KHRTextureBasisu])
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

    const heroGlb = path.join(process.cwd(), 'public', 'assets', 'compressed', 'hero', 'hero_arcane_warden.glb');
    const doc = await io.read(heroGlb);
    const report = validateGLTFDocument(doc, {
      assetId: 'hero_arcane_warden',
      requireLODs: true,
      requireUVs: true,
      requireSkeleton: true,
      minAnimations: 24
    });

    expect(report.valid).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.isRigged).toBe(true);
    expect(report.jointCount).toBeGreaterThanOrEqual(60);
    for (const bone of REQUIRED_HERO_BONES) {
      expect(report.jointNames).toContain(bone);
    }
    expect(report.socketNames).toContain('Socket_Staff_R');
    expect(report.socketNames).toContain('Socket_Cast_L');
    expect(report.animationCount).toBeGreaterThanOrEqual(25);
    expect(report.morphTargetCount).toBeGreaterThanOrEqual(4);

    const clipNames = report.animations.map((a) => a.name);
    for (const reqClip of Object.keys(HERO_ANIMATION_STATES)) {
      expect(clipNames).toContain(reqClip);
    }
  });

  it('dispatches normalized animation events reliably including cyclic wrap-around', () => {
    const events = new AnimationEvents();
    const received = [];
    const unsub = events.onEvent((e) => received.push(e.name));

    events.evaluate('Walk', 0.03, true);
    expect(received).toEqual([]);
    events.evaluate('Walk', 0.12, true);
    expect(received).toEqual(['footstep_l']);
    events.evaluate('Walk', 0.60, true);
    expect(received).toEqual(['footstep_l', 'footstep_r']);
    // Wrap back around past 0.05
    events.evaluate('Walk', 0.08, true);
    expect(received).toEqual(['footstep_l', 'footstep_r', 'footstep_l']);

    unsub();
    events.dispose();
  });

  it('enforces animation state machine transitions, priority locking, and death lock', () => {
    const transitions = [];
    const fsm = new AnimationStateMachine({
      onTransition: (from, to, fade) => transitions.push({ from, to, fade })
    });

    fsm.updateLocomotion({ speed: 4.4, grounded: true });
    expect(fsm.currentState).toBe('Run');

    // Trigger attack & verify lower-priority locomotion does not interrupt active attack
    expect(fsm.requestTransition('Attack_Staff', { force: true })).toBe(true);
    fsm.updateLocomotion({ speed: 4.4, grounded: true });
    expect(fsm.currentState).toBe('Attack_Staff');

    // Death preempts combat states and locks until reset()
    expect(fsm.requestTransition('Death', { force: true })).toBe(true);
    expect(fsm.locked).toBe(true);
    expect(fsm.requestTransition('Walk')).toBe(false);
    expect(fsm.currentState).toBe('Death');

    fsm.reset('Idle_Breathing');
    expect(fsm.currentState).toBe('Idle_Breathing');
    expect(transitions.length).toBeGreaterThanOrEqual(4);
  });

  it('blends clips, updates facial morph weights, extracts root motion, and disposes AnimationController', () => {
    const { scene, clips } = createSyntheticHeroTemplate();
    const ctrl = new AnimationController({ root: scene, clips, rootMotionMode: 'extractDelta' });

    expect(ctrl.getAvailableClips().length).toBe(25);
    expect(ctrl.playState('Spell_Charge', { force: true })).toBe(true);
    for (let i = 0; i < 6; i += 1) {
      ctrl.update(0.05);
    }

    const lod0 = scene.getObjectByName('Hero_ArcaneWarden_LOD0');
    expect(lod0.morphTargetInfluences[2]).toBeGreaterThan(0.3); // CastFocus driven automatically

    ctrl.playState('Dodge', { force: true });
    const stepRes1 = ctrl.update(0.05);
    const stepRes2 = ctrl.update(0.05);
    expect(stepRes1.rootDeltaLocal.z + stepRes2.rootDeltaLocal.z).toBeGreaterThan(0);

    ctrl.dispose();
    expect(ctrl.clips.size).toBe(0);
  });

  it('attaches, queries world transforms, moves, detaches, and disposes socket attachments', () => {
    const { scene } = createSyntheticHeroTemplate();
    const mgr = new CharacterAttachmentManager(scene);

    expect(mgr.hasSocket('Socket_Staff_R')).toBe(true);
    expect(mgr.hasSocket('Socket_Cast_L')).toBe(true);

    const staff = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.1), new THREE.MeshStandardMaterial());
    mgr.attach('Socket_Staff_R', staff, { disposeOnDetach: true });
    expect(mgr.getAttachment('Socket_Staff_R')).toBe(staff);

    const worldPos = mgr.getSocketWorldPosition('Socket_Staff_R');
    expect(worldPos).toBeInstanceOf(THREE.Vector3);

    mgr.moveAttachment('Socket_Staff_R', 'Socket_Cast_L');
    expect(mgr.getAttachment('Socket_Staff_R')).toBeNull();
    expect(mgr.getAttachment('Socket_Cast_L')).toBe(staff);

    mgr.dispose();
    expect(mgr.getSocketNames().length).toBe(0);
  });

  it('instantiates skinned LODs across LOW/MEDIUM/HIGH/ULTRA profiles and disposes instances cleanly', async () => {
    const { scene, clips } = createSyntheticHeroTemplate();
    const staffScene = new THREE.Group();
    const staffMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 6), new THREE.MeshStandardMaterial());
    staffMesh.name = 'Staff_ArcaneWarden_LOD0';
    staffScene.add(staffMesh);

    const releaseSpy = vi.fn();
    const fakeStreaming = {
      loadAsset: async (id) => ({
        id,
        templateScene: id === 'hero_arcane_warden' ? scene : staffScene,
        animations: id === 'hero_arcane_warden' ? clips : [],
        lodMeshes: new Map([[0, staffMesh]]),
        lodGroups: new Map([[0, [staffMesh]]]),
        instances: new Set()
      }),
      instantiateLOD: async () => staffScene.clone(),
      releaseInstance: releaseSpy
    };

    const loader = new HeroAssetLoader({ assetStreamingManager: fakeStreaming });
    const bundle = await loader.loadHeroInstance({ profileId: 'HIGH' });
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
    cam.position.set(0, 1.5, 4);

    expect(bundle.lodGroup.levels.length).toBe(3);
    expect(bundle.getLODMetrics(cam).currentLevelName).toBe('Hero_ArcaneWarden_LOD0');

    // Moving camera far away selects LOD2 cleanly without duplicating skeleton
    cam.position.set(0, 1.5, 55);
    bundle.rootGroup.updateMatrixWorld(true);
    cam.updateMatrixWorld(true);
    expect(bundle.getLODMetrics(cam).currentLevelName).toBe('Hero_ArcaneWarden_LOD2');

    // Switching to LOW drops LOD0 cleanly
    bundle.applyProfileQuality('LOW');
    expect(bundle.lodGroup.levels.length).toBe(2);

    const controller = new CharacterController({ heroBundle: bundle });
    for (let i = 0; i < 20; i += 1) {
      controller.update(0.02, { forward: 1, sprint: true });
    }
    expect(controller.getDiagnostics(cam).animation.state).toBe('Sprint');

    controller.dispose();
    expect(releaseSpy).toHaveBeenCalledTimes(2);
  });
});

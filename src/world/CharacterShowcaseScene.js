import * as THREE from 'three';

export const SHOWCASE_CAMERA_PRESETS = Object.freeze({
  fullBody: { label: 'Full Body', offset: [0.82, 1.34, 2.75], targetBone: null, targetOffset: [0, 0.88, 0], fov: 44 },
  faceCloseup: { label: 'Face Close-Up', offset: [0.16, 0.03, 0.56], targetBone: 'Head', targetOffset: [0, 0.05, 0], fov: 36 },
  materials: { label: 'Cloth & Leather', offset: [-0.96, 1.08, 1.24], targetBone: null, targetOffset: [0, 0.82, 0], fov: 42 },
  staffDetail: { label: 'Arcane Staff', offset: [-0.36, 0.28, 1.42], targetBone: 'Socket_Staff_R', targetOffset: [0.06, 0.56, 0], fov: 42 },
  combatOverview: { label: 'Combat / Spell', offset: [1.45, 1.52, 2.65], targetBone: null, targetOffset: [0.05, 0.88, 0], fov: 46 },
  autoTour: { label: 'Showcase Tour', offset: [0.95, 1.35, 2.75], targetBone: null, targetOffset: [0, 0.90, 0], fov: 44 }
});

const TOUR_SEQUENCE = [
  { duration: 3.4, preset: 'fullBody', anim: 'Idle_Breathing', yaw: 0.25 },
  { duration: 2.6, preset: 'faceCloseup', anim: 'Idle_Breathing', yaw: 0.08, expression: 'Smile' },
  { duration: 2.8, preset: 'materials', anim: 'Idle_Alert', yaw: -0.35 },
  { duration: 2.6, preset: 'staffDetail', anim: 'Idle_Alert', yaw: 0.15 },
  { duration: 2.8, preset: 'combatOverview', anim: 'Walk', yaw: 0.35 },
  { duration: 2.4, preset: 'combatOverview', anim: 'Run', yaw: 0.35 },
  { duration: 2.0, preset: 'combatOverview', anim: 'Jump_Start', yaw: 0.25 },
  { duration: 2.2, preset: 'combatOverview', anim: 'Attack_Staff', yaw: 0.28 },
  { duration: 2.4, preset: 'combatOverview', anim: 'Spell_Prepare', yaw: 0.22 },
  { duration: 2.2, preset: 'combatOverview', anim: 'Spell_Cast', yaw: 0.22 },
  { duration: 2.6, preset: 'fullBody', anim: 'Victory', yaw: 0.18 }
];

/**
 * Dedicated Hero Character Showcase stage featuring an engraved basalt & bronze runic dais,
 * flanking studio rim lights, bone-tracking close-up camera presets, and automated choreography
 * demonstrating locomotion, jump, melee, spell casting, materials, and facial expressions.
 */
export class CharacterShowcaseScene {
  /**
   * @param {{
   *   scene: THREE.Scene,
   *   materialLibrary: import('../engine/renderer/MaterialLibrary.js').MaterialLibrary,
   *   resourceManager: import('../engine/renderer/GPUResourceManager.js').GPUResourceManager
   * }} deps
   */
  constructor(deps) {
    this.scene = deps.scene;
    this.materials = deps.materialLibrary;
    this.resourceManager = deps.resourceManager;

    this.root = new THREE.Group();
    this.root.name = 'CharacterShowcaseStage';
    this.root.visible = false;
    this.scene.add(this.root);

    this.activePreset = 'fullBody';
    this.autoTourActive = true;
    this._tourElapsed = 0;
    this._tourStepIdx = -1;

    this._runeRing = null;
    this._runeMat = null;
    this._ambientDust = null;
    this._dustPos = null;
    this._lights = [];

    this._tmpTarget = new THREE.Vector3();
    this._tmpDesiredPos = new THREE.Vector3();
    this._tmpLook = new THREE.Vector3();
    this._boneVec = new THREE.Vector3();
  }

  build() {
    // 1. Dark Slate Stage Floor Disc (top face at y = -0.18)
    const stoneSet = this.materials.getCarvedStoneSet(4, 4);
    const floorGeo = new THREE.CylinderGeometry(16, 16, 0.25, 48);
    const floorMat = this.materials.getMaterial(
      'showcase_floor_mat',
      () =>
        new THREE.MeshStandardMaterial({
          name: 'ShowcaseSlateFloor',
          color: '#1b2638',
          roughness: 0.62,
          metalness: 0.12,
          normalMap: stoneSet.normalMap,
          normalScale: new THREE.Vector2(0.35, 0.35)
        }),
      'environment'
    );
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.305;
    floor.receiveShadow = true;
    this.root.add(floor);

    // 2. Sculpted Two-Tier Octagonal Arcane Dais (top surface strictly at Y = 0.000 so Hero feet ground flush!)
    const daisBaseGeo = new THREE.CylinderGeometry(2.65, 2.90, 0.10, 8);
    const daisTopGeo = new THREE.CylinderGeometry(2.12, 2.26, 0.08, 8);
    const daisMat = this.materials.getMaterial(
      'showcase_dais_stone',
      () =>
        new THREE.MeshStandardMaterial({
          name: 'ShowcaseDaisBasalt',
          map: stoneSet.map,
          normalMap: stoneSet.normalMap,
          color: '#5a6c85',
          roughness: 0.72,
          metalness: 0.1
        }),
      'environment'
    );
    const daisBase = new THREE.Mesh(daisBaseGeo, daisMat);
    daisBase.position.y = -0.13;
    daisBase.receiveShadow = true;
    const daisTop = new THREE.Mesh(daisTopGeo, daisMat);
    daisTop.position.y = -0.04;
    daisTop.receiveShadow = true;
    daisTop.castShadow = true;
    this.root.add(daisBase, daisTop);

    // Gilded Bronze Dais Bevel Trim Ring
    const trimGeo = new THREE.TorusGeometry(2.13, 0.042, 10, 8);
    trimGeo.rotateX(Math.PI / 2);
    trimGeo.rotateY(Math.PI / 8);
    const brassMat = this.materials.getMaterial(
      'showcase_brass_trim',
      () =>
        new THREE.MeshStandardMaterial({
          name: 'ShowcaseBrassTrim',
          color: '#c99b49',
          roughness: 0.30,
          metalness: 0.86
        }),
      'standard'
    );
    const trim = new THREE.Mesh(trimGeo, brassMat);
    trim.position.y = -0.005;
    this.root.add(trim);

    // Glowing Recessed Summoning / Arcane Focus Rune Ring flush at Y = 0.003
    const runeGeo = new THREE.RingGeometry(1.52, 1.63, 48);
    runeGeo.rotateX(-Math.PI / 2);
    this._runeMat = new THREE.MeshStandardMaterial({
      name: 'ShowcaseRuneRing',
      color: '#46f0ff',
      emissive: '#22d8ff',
      emissiveIntensity: 1.6,
      roughness: 0.25,
      transparent: true,
      opacity: 0.88
    });
    this._runeRing = new THREE.Mesh(runeGeo, this._runeMat);
    this._runeRing.position.y = 0.003;
    this.root.add(this._runeRing);

    // Inner filigree geometric hairline ring
    const innerRingGeo = new THREE.RingGeometry(0.95, 0.99, 32);
    innerRingGeo.rotateX(-Math.PI / 2);
    const innerRing = new THREE.Mesh(innerRingGeo, this._runeMat);
    innerRing.position.y = 0.0025;
    this.root.add(innerRing);

    // 3. Dedicated Studio Rim & Key Lights scoped inside Showcase Stage
    const keySpot = new THREE.DirectionalLight('#fff2df', 2.4);
    keySpot.position.set(2.8, 4.2, 3.6);
    const fillLight = new THREE.DirectionalLight('#7db6ff', 1.15);
    fillLight.position.set(-3.4, 2.2, 2.2);
    const arcaneRim = new THREE.PointLight('#3ae6ff', 5.5, 9.5, 1.8);
    arcaneRim.position.set(-1.8, 2.35, -1.9);
    const warmBounce = new THREE.PointLight('#ffba6b', 2.8, 7.5, 1.8);
    warmBounce.position.set(2.1, 1.1, 1.5);

    this.root.add(keySpot, fillLight, arcaneRim, warmBounce);
    this._lights.push(keySpot, fillLight, arcaneRim, warmBounce);

    // 4. Subtle Ambient Floating Arcane Particles
    const count = 90;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const r = 1.2 + ((i * 19) % 100) * 0.025;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 0.25 + ((i * 37) % 100) * 0.022;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    this._dustPos = pos;
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pMat = new THREE.PointsMaterial({
      color: '#63efff',
      size: 0.04,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    this._ambientDust = new THREE.Points(pGeo, pMat);
    this.root.add(this._ambientDust);

    this.resourceManager?.registerGeometry('showcase_floor_geo', floorGeo, 'environment');
    this.resourceManager?.registerGeometry('showcase_dais_base_geo', daisBaseGeo, 'environment');
    this.resourceManager?.registerGeometry('showcase_dais_top_geo', daisTopGeo, 'environment');
  }

  setActive(active) {
    this.root.visible = Boolean(active);
    if (active) {
      this._tourElapsed = 0;
      this._tourStepIdx = -1;
    }
  }

  setPreset(presetId) {
    if (SHOWCASE_CAMERA_PRESETS[presetId]) {
      this.activePreset = presetId;
      this.autoTourActive = presetId === 'autoTour';
    }
  }

  /**
   * Advances showcase lights, runic dais, automated showcase sequence (when `autoTour` is active),
   * and smoothly moves the active camera toward the selected close-up / full-body target.
   *
   * @param {number} elapsedTime
   * @param {number} dt
   * @param {THREE.PerspectiveCamera} camera
   * @param {import('../engine/character/CharacterController.js').CharacterController | null} heroController
   * @param {boolean} [controlCamera]
   */
  update(elapsedTime, dt, camera, heroController, controlCamera = true) {
    if (!this.root.visible) return;

    if (this._runeRing) {
      this._runeRing.rotation.y = elapsedTime * 0.14;
      this._runeMat.emissiveIntensity = 1.45 + Math.sin(elapsedTime * 2.4) * 0.35;
    }
    if (this._ambientDust) {
      this._ambientDust.rotation.y = elapsedTime * 0.08;
    }

    let effPresetId = this.activePreset;

    // Run Showcase Tour choreography cleanly across Hero animations + angles when autoTour is selected
    if (this.autoTourActive && heroController) {
      this._tourElapsed += dt;
      const totalCycle = TOUR_SEQUENCE.reduce((acc, s) => acc + s.duration, 0);
      let cursor = this._tourElapsed % totalCycle;
      let stepIdx = 0;
      while (stepIdx < TOUR_SEQUENCE.length - 1 && cursor >= TOUR_SEQUENCE[stepIdx].duration) {
        cursor -= TOUR_SEQUENCE[stepIdx].duration;
        stepIdx += 1;
      }
      const step = TOUR_SEQUENCE[stepIdx];
      effPresetId = step.preset;

      if (stepIdx !== this._tourStepIdx) {
        this._tourStepIdx = stepIdx;
        heroController.animation.setExpressionOverride(step.expression ?? null);
        if (step.anim === 'Jump_Start') {
          heroController.playAnimation('Jump_Start', { force: true });
        } else {
          heroController.playAnimation(step.anim, { force: true });
        }
      }

      // Gently turn hero on dais toward the camera showcase angle
      let diff = step.yaw - heroController.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      heroController.yaw += diff * Math.min(1, dt * 3.5);
    }

    const preset = SHOWCASE_CAMERA_PRESETS[effPresetId] ?? SHOWCASE_CAMERA_PRESETS.fullBody;

    if (controlCamera && camera) {
      // Track animated bone position smoothly for face & staff detail close-ups
      if (preset.targetBone && heroController?.bundle.attachments.hasSocket(preset.targetBone)) {
        heroController.bundle.attachments.getSocketWorldPosition(preset.targetBone, this._boneVec);
        this._tmpTarget.copy(this._boneVec).add(new THREE.Vector3(...preset.targetOffset));
      } else {
        const heroPos = heroController?.position;
        this._tmpTarget.set(
          (heroPos?.x ?? 0) + preset.targetOffset[0],
          (heroPos?.y ?? 0) + preset.targetOffset[1],
          (heroPos?.z ?? 0) + preset.targetOffset[2]
        );
      }

      if (preset.targetBone) {
        this._tmpDesiredPos.copy(this._tmpTarget).add(new THREE.Vector3(...preset.offset));
      } else {
        this._tmpDesiredPos.set(...preset.offset);
      }

      const camSmooth = Math.min(1, dt * 4.5);
      camera.position.lerp(this._tmpDesiredPos, camSmooth);
      if (Math.abs(camera.fov - preset.fov) > 0.1) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, preset.fov, camSmooth);
        camera.updateProjectionMatrix();
      }
      camera.lookAt(this._tmpTarget);
    }
  }

  getTourState() {
    const step = TOUR_SEQUENCE[Math.max(0, this._tourStepIdx)] ?? TOUR_SEQUENCE[0];
    return {
      activePreset: this.activePreset,
      autoTourActive: this.autoTourActive,
      currentStepAnim: step.anim,
      currentStepPreset: step.preset
    };
  }
}

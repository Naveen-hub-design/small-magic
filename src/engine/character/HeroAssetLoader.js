import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CharacterAttachmentManager } from './CharacterAttachmentManager.js';

export const HERO_PROFILE_LOD_CONFIG = Object.freeze({
  VERY_LOW: { distances: [0, 4, 11], forceMinLOD: 1, castShadowLODMax: -1 },
  LOW: { distances: [0, 7, 16], forceMinLOD: 1, castShadowLODMax: 1 },
  MEDIUM: { distances: [0, 12, 26], forceMinLOD: 0, castShadowLODMax: 1 },
  HIGH: { distances: [0, 20, 42], forceMinLOD: 0, castShadowLODMax: 1 },
  ULTRA: { distances: [0, 28, 56], forceMinLOD: 0, castShadowLODMax: 2 }
});

/**
 * Loads, clones, and binds rigged character assets and modular weapons via AssetStreamingManager.
 * Builds a single shared skeleton driving all skinned LOD meshes inside a THREE.LOD hierarchy
 * so LOD switching never breaks skeleton synchronization or duplicates animation evaluation.
 */
export class HeroAssetLoader {
  /**
   * @param {{
   *   assetStreamingManager: import('../assets/AssetStreamingManager.js').AssetStreamingManager,
   *   resourceManager?: import('../renderer/GPUResourceManager.js').GPUResourceManager
   * }} options
   */
  constructor(options) {
    this.assetStreaming = options.assetStreamingManager;
    this.resourceManager = options.resourceManager ?? null;
  }

  /**
   * Loads the Hero rig + 25 animation clips and optional Arcane Warden Staff weapon,
   * returning a modular character instance bundle with attachments & LOD controls.
   *
   * @param {{
   *   heroAssetId?: string,
   *   staffAssetId?: string | null,
   *   profileId?: 'LOW' | 'MEDIUM' | 'HIGH' | 'ULTRA',
   *   lodDistances?: number[]
   * }} [options]
   */
  async loadHeroInstance(options = {}) {
    const heroId = options.heroAssetId ?? 'hero_arcane_warden';
    const staffId = options.staffAssetId === undefined ? 'arcane_warden_staff' : options.staffAssetId;
    const profileCfg = HERO_PROFILE_LOD_CONFIG[options.profileId ?? 'HIGH'] ?? HERO_PROFILE_LOD_CONFIG.HIGH;

    const heroRecord = await this.assetStreaming.loadAsset(heroId);
    const clonedScene = SkeletonUtils.clone(heroRecord.templateScene);

    const rootGroup = new THREE.Group();
    rootGroup.name = `${heroId}_Instance`;

    const lodGroup = new THREE.LOD();
    lodGroup.name = `${heroId}_SkinnedLOD`;
    lodGroup.autoUpdate = true;

    const lodContainers = new Map(); // level -> Object3D (Mesh or Group of SkinnedMeshes)
    const morphMeshes = [];

    // Collect top-level LOD nodes even when parented inside Armature/Rig in glTF!
    const lodNodesFound = [];
    clonedScene.traverse((node) => {
      const m = /^Hero_.*_LOD(\d+)$/i.exec(node.name || '');
      if (m) {
        lodNodesFound.push({ level: Number(m[1]), node });
      }
    });

    for (const { level, node } of lodNodesFound) {
      node.parent?.remove(node);
      if (!lodContainers.has(level)) {
        lodContainers.set(level, node);
      }
    }

    // Move remaining rig/armature hierarchy into instance rootGroup
    for (const child of [...clonedScene.children]) {
      rootGroup.add(child);
    }

    // Ensure every skinned mesh updates cleanly during wide melee/spell animations
    const configureMesh = (node, level) => {
      if (!node.isMesh) return;
      node.castShadow = level <= profileCfg.castShadowLODMax;
      node.receiveShadow = true;
      node.userData.eligibleShadowCaster = node.castShadow;
      node.userData.shadowPriority = 10;
      if (node.isSkinnedMesh) {
        node.frustumCulled = false; // Expanded rig bounds avoid false culling when leaping/sweeping arms
      }
      if (node.morphTargetDictionary && Object.keys(node.morphTargetDictionary).length > 0) {
        if (!node.morphTargetInfluences) {
          node.morphTargetInfluences = new Array(Object.keys(node.morphTargetDictionary).length).fill(0);
        } else {
          node.morphTargetInfluences.fill(0);
        }
        morphMeshes.push(node);
      }
    };

    const sortedLevels = Array.from(lodContainers.keys()).sort((a, b) => a - b);
    const distances = options.lodDistances ?? profileCfg.distances;

    sortedLevels.forEach((level, idx) => {
      const lodNode = lodContainers.get(level);
      lodNode.traverse((n) => configureMesh(n, level));
      // Honor LOW profile minimum LOD option via distance clamp
      const dist = level < profileCfg.forceMinLOD ? -1 : distances[idx] ?? idx * 20;
      if (dist >= 0) {
        lodGroup.addLevel(lodNode, dist);
      } else {
        // Still retain LOD0 in userData cleanly for inspection/upgrade when profile switches to HIGH/ULTRA
        lodNode.visible = false;
        rootGroup.add(lodNode);
      }
    });

    rootGroup.add(lodGroup);
    heroRecord.instances.add(rootGroup);

    // Build reusable attachment socket manager
    const attachments = new CharacterAttachmentManager(rootGroup);

    // Attach Arcane Warden Staff weapon cleanly into Socket_Staff_R when requested
    let staffLOD = null;
    if (staffId) {
      staffLOD = await this.assetStreaming.instantiateLOD(staffId, {
        lodDistances: [0, 18, 38],
        castShadow: true,
        receiveShadow: true,
        shadowPriority: 9
      });
      if (attachments.hasSocket('Socket_Staff_R')) {
        attachments.attach('Socket_Staff_R', staffLOD);
      } else {
        rootGroup.add(staffLOD);
      }
    }

    const applyProfileQuality = (profileId) => {
      const cfg = HERO_PROFILE_LOD_CONFIG[profileId] ?? HERO_PROFILE_LOD_CONFIG.HIGH;
      while (lodGroup.levels.length > 0) {
        const removed = lodGroup.levels.pop();
        if (removed?.object && removed.object.parent === lodGroup) {
          lodGroup.remove(removed.object);
        }
      }
      sortedLevels.forEach((level, idx) => {
        const lodNode = lodContainers.get(level);
        lodNode.traverse((n) => {
          if (n.isMesh) {
            n.castShadow = level <= cfg.castShadowLODMax;
            n.userData.eligibleShadowCaster = n.castShadow;
          }
        });
        if (level < cfg.forceMinLOD) {
          lodNode.visible = false;
          rootGroup.add(lodNode);
        } else {
          const d = cfg.distances[idx] ?? idx * 20;
          const levelIndex = Math.max(0, lodGroup.levels.length);
          const adjustedDist = levelIndex === 0 ? 0 : d;
          lodGroup.addLevel(lodNode, adjustedDist);
        }
      });
    };

    const getLODMetrics = (camera) => {
      if (camera) {
        lodGroup.update(camera);
      }
      const activeLevelObj = lodGroup.levels.find((lvl) => lvl.object.visible) ?? lodGroup.levels[0];
      let activeTriangles = 0;
      if (activeLevelObj) {
        activeLevelObj.object.traverse((n) => {
          if (n.isMesh && n.geometry) {
            const idxCount = n.geometry.index?.count ?? n.geometry.attributes.position?.count ?? 0;
            activeTriangles += Math.floor(idxCount / 3);
          }
        });
      }
      return {
        currentLevelName: activeLevelObj?.object?.name || 'unknown',
        currentLevelIndex: lodGroup.getCurrentLevel?.() ?? 0,
        activeTriangles,
        availableLevels: sortedLevels,
        morphMeshCount: morphMeshes.length
      };
    };

    const dispose = () => {
      attachments.dispose();
      if (staffId && staffLOD) {
        this.assetStreaming.releaseInstance(staffId, staffLOD);
      }
      this.assetStreaming.releaseInstance(heroId, rootGroup);
      // Do not dispose shared cached template geometries/textures here — AssetStreamingManager owns cache eviction
      for (const levelNode of lodContainers.values()) {
        levelNode.parent?.remove(levelNode);
      }
      rootGroup.parent?.remove(rootGroup);
    };

    return {
      heroId,
      staffId,
      rootGroup,
      lodGroup,
      lodContainers,
      morphMeshes,
      clips: heroRecord.animations || [],
      attachments,
      staffLOD,
      applyProfileQuality,
      getLODMetrics,
      dispose
    };
  }

  /**
   * Loads supplemental M6 Blender-authored elemental spell & shield animation clips
   * without disturbing M3 showcase's 25 base clips.
   *
   * @param {string} [url]
   * @returns {Promise<THREE.AnimationClip[]>}
   */
  async loadMagicAnimations(url = './assets/hero_magic_animations.glb') {
    const loader = this.assetStreaming?.gltfLoader;
    if (!loader || typeof loader.loadAsync !== 'function') {
      return [];
    }
    try {
      const gltf = await loader.loadAsync(url);
      return Array.isArray(gltf?.animations) ? gltf.animations : [];
    } catch {
      return [];
    }
  }
}

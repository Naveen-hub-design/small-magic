import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * Streams compressed Meshopt + BasisU KTX2 glTF assets from manifest.json,
 * builds LOD hierarchies, enforces texture residency budgets, and performs
 * deterministic reference-counted unloading & GPU disposal.
 */
export class AssetStreamingManager {
  /**
   * @param {{
   *   resourceManager: import('../renderer/GPUResourceManager.js').GPUResourceManager,
   *   renderer?: any,
   *   manifestUrl?: string,
   *   transcoderPath?: string,
   *   gltfLoader?: GLTFLoader,
   *   fetchFn?: typeof fetch
   * }} options
   */
  constructor(options) {
    this.resourceManager = options.resourceManager;
    this.manifestUrl = options.manifestUrl ?? './assets/manifest.json';
    this.transcoderPath = options.transcoderPath ?? './basis/';
    this.fetchFn = options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

    this.manifest = null;
    this.manifestMap = new Map();
    this.loadedAssets = new Map(); // id -> { entry, templateScene, lodMeshes, instances: Set, loadTimeMs, lastUsedMs }
    this.loadReport = [];
    this.streamingEntries = []; // { id, position: THREE.Vector3, loadRadius, unloadRadius, onInstantiate, activeInstance }

    this.ktx2Loader = null;
    this.gltfLoader = options.gltfLoader ?? null;
    if (!this.gltfLoader && options.renderer) {
      this._initLoaders(options.renderer);
    }
  }

  _initLoaders(renderer) {
    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath(this.transcoderPath);
    if (renderer) {
      this.ktx2Loader.detectSupport(renderer);
    }
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  }

  attachRenderer(renderer) {
    if (!this.gltfLoader) {
      this._initLoaders(renderer);
    }
  }

  async loadManifest() {
    if (this.manifest) return this.manifest;
    if (!this.fetchFn) {
      throw new Error('AssetStreamingManager requires fetch to load manifest.');
    }
    const res = await this.fetchFn(this.manifestUrl);
    if (!res.ok) {
      throw new Error(`Failed to fetch asset manifest (${res.status}): ${this.manifestUrl}`);
    }
    const data = await res.json();
    this.setManifest(data);
    return data;
  }

  setManifest(manifest) {
    this.manifest = manifest;
    this.manifestMap.clear();
    for (const entry of manifest?.assets || []) {
      this.manifestMap.set(entry.id, entry);
    }
  }

  getManifestEntry(assetId) {
    return this.manifestMap.get(assetId) || null;
  }

  /**
   * Loads an asset template into GPU memory (with budget check) and caches it.
   *
   * @param {string} assetId
   * @returns {Promise<any>}
   */
  async loadAsset(assetId) {
    if (!this.manifest) {
      await this.loadManifest();
    }
    const existing = this.loadedAssets.get(assetId);
    if (existing) {
      existing.lastUsedMs = performance.now();
      return existing;
    }

    const entry = this.manifestMap.get(assetId);
    if (!entry) {
      throw new Error(`Asset "${assetId}" not found in manifest.`);
    }

    const t0 = performance.now();
    const budgetBefore = this.resourceManager.getMemoryReport();
    if (!budgetBefore.budget.withinTextureBudget) {
      this.evictUnusedAssets();
    }

    if (!this.gltfLoader) {
      throw new Error('GLTFLoader not initialized in AssetStreamingManager.');
    }

    await MeshoptDecoder.ready;
    const gltf = await this.gltfLoader.loadAsync(entry.runtimeUrl);
    const loadTimeMs = Number((performance.now() - t0).toFixed(2));

    const lodMeshes = new Map();
    const lodGroups = new Map();
    gltf.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      const match = /_LOD(\d+)\b/i.exec(obj.name || '') || /_LOD(\d+)\b/i.exec(obj.parent?.name || '');
      const level = match ? Number(match[1]) : 0;
      if (!lodMeshes.has(level)) {
        lodMeshes.set(level, obj);
      }
      if (!lodGroups.has(level)) {
        lodGroups.set(level, []);
      }
      lodGroups.get(level).push(obj);
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.userData.eligibleShadowCaster = true;
      obj.userData.shadowPriority = entry.category === 'hero' ? 10 : entry.category === 'standard' ? 6 : 7;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      if (this.resourceManager) {
        this.resourceManager.registerGeometry(`${assetId}_lod${level}_${obj.uuid.slice(0, 6)}_geo`, obj.geometry, entry.category);
        for (const mat of mats) {
          if (!mat) continue;
          this.resourceManager.registerMaterial(`${assetId}_mat_${mat.name || mat.uuid.slice(0, 6)}`, mat, entry.category);
          for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
            if (mat[slot]) {
              this.resourceManager.registerTexture(`${assetId}_${slot}_${mat[slot].uuid}`, mat[slot], entry.category);
            }
          }
        }
      }
    });

    const record = {
      id: assetId,
      entry,
      templateScene: gltf.scene,
      animations: gltf.animations || [],
      lodMeshes,
      lodGroups,
      instances: new Set(),
      loadTimeMs,
      lastUsedMs: performance.now()
    };
    this.loadedAssets.set(assetId, record);

    this.loadReport.push({
      id: assetId,
      category: entry.category,
      loadTimeMs,
      compressedBytes: entry.compressedBytes,
      sourceBytes: entry.sourceBytes,
      lodCount: lodMeshes.size,
      loadedAt: new Date().toISOString()
    });

    return record;
  }

  /**
   * Instantiates a THREE.LOD (or mesh clone) sharing underlying geometry, material, and KTX2 textures.
   *
   * @param {string} assetId
   * @param {{ lodDistances?: number[], castShadow?: boolean, receiveShadow?: boolean, shadowPriority?: number }} [opts]
   */
  async instantiateLOD(assetId, opts = {}) {
    const record = await this.loadAsset(assetId);
    const distances = opts.lodDistances ?? [0, 22, 46];

    const lod = new THREE.LOD();
    lod.name = `${assetId}_LODInstance`;
    lod.userData.assetId = assetId;
    lod.userData.assetCategory = record.entry.category;

    const sortedLevels = Array.from(record.lodMeshes.keys()).sort((a, b) => a - b);
    sortedLevels.forEach((lvl, idx) => {
      const levelGroup = record.lodGroups?.get(lvl);
      const meshesForLevel = levelGroup && levelGroup.length > 0 ? levelGroup : [record.lodMeshes.get(lvl)];

      if (meshesForLevel.length === 1) {
        const srcMesh = meshesForLevel[0];
        const clone = new THREE.Mesh(srcMesh.geometry, srcMesh.material);
        clone.name = `${assetId}_LOD${lvl}`;
        clone.castShadow = opts.castShadow ?? lvl < 2;
        clone.receiveShadow = opts.receiveShadow ?? true;
        clone.userData.eligibleShadowCaster = clone.castShadow;
        clone.userData.shadowPriority = opts.shadowPriority ?? srcMesh.userData.shadowPriority ?? 6;
        lod.addLevel(clone, distances[idx] ?? idx * 24);
      } else {
        const grp = new THREE.Group();
        grp.name = `${assetId}_LOD${lvl}`;
        for (const srcMesh of meshesForLevel) {
          const clone = new THREE.Mesh(srcMesh.geometry, srcMesh.material);
          clone.name = srcMesh.name || `${assetId}_LOD${lvl}_part`;
          clone.castShadow = opts.castShadow ?? lvl < 2;
          clone.receiveShadow = opts.receiveShadow ?? true;
          clone.userData.eligibleShadowCaster = clone.castShadow;
          clone.userData.shadowPriority = opts.shadowPriority ?? srcMesh.userData.shadowPriority ?? 6;
          grp.add(clone);
        }
        lod.addLevel(grp, distances[idx] ?? idx * 24);
      }
    });

    record.instances.add(lod);
    record.lastUsedMs = performance.now();
    return lod;
  }

  /**
   * Registers a spatial streaming anchor so distant optional assets load on approach
   * and unload cleanly when beyond unloadRadius.
   */
  registerStreamingAnchor(config) {
    const anchor = {
      id: config.id,
      position: new THREE.Vector3(...config.position),
      loadRadius: config.loadRadius ?? 55,
      unloadRadius: config.unloadRadius ?? 78,
      loading: false,
      activeObject: null,
      onAttach: config.onAttach,
      onDetach: config.onDetach
    };
    this.streamingEntries.push(anchor);
    return anchor;
  }

  async updateStreaming(cameraPosition) {
    for (const anchor of this.streamingEntries) {
      const dist = anchor.position.distanceTo(cameraPosition);
      if (!anchor.activeObject && !anchor.loading && dist <= anchor.loadRadius) {
        anchor.loading = true;
        try {
          const obj = await this.instantiateLOD(anchor.id);
          obj.position.copy(anchor.position);
          anchor.activeObject = obj;
          anchor.onAttach?.(obj);
        } finally {
          anchor.loading = false;
        }
      } else if (anchor.activeObject && dist > anchor.unloadRadius) {
        anchor.onDetach?.(anchor.activeObject);
        this.releaseInstance(anchor.id, anchor.activeObject);
        anchor.activeObject = null;
      }
    }
  }

  releaseInstance(assetId, instance) {
    const record = this.loadedAssets.get(assetId);
    if (!record) return;
    record.instances.delete(instance);
    if (instance?.parent) {
      instance.parent.remove(instance);
    }
  }

  /**
   * Unloads an asset template and disposes its geometries/materials/textures when no instances remain.
   */
  unloadAsset(assetId, force = false) {
    const record = this.loadedAssets.get(assetId);
    if (!record) return false;
    if (!force && record.instances.size > 0) return false;

    for (const inst of record.instances) {
      inst.parent?.remove(inst);
    }
    record.instances.clear();

    const disposedMats = new Set();
    const disposedTexs = new Set();
    record.templateScene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose?.();
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        if (!m || disposedMats.has(m)) continue;
        disposedMats.add(m);
        for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
          const tex = m[slot];
          if (tex && !disposedTexs.has(tex)) {
            disposedTexs.add(tex);
            tex.dispose?.();
          }
        }
        m.dispose?.();
      }
    });

    this.loadedAssets.delete(assetId);
    return true;
  }

  evictUnusedAssets() {
    let evicted = 0;
    for (const [id, record] of this.loadedAssets.entries()) {
      if (record.instances.size === 0) {
        if (this.unloadAsset(id, true)) evicted += 1;
      }
    }
    return evicted;
  }

  getStreamingStats() {
    let activeInstances = 0;
    let totalCompressedKB = 0;
    let totalSourceKB = 0;
    for (const rec of this.loadedAssets.values()) {
      activeInstances += rec.instances.size;
      totalCompressedKB += rec.entry.compressedBytes / 1024;
      totalSourceKB += rec.entry.sourceBytes / 1024;
    }

    return {
      manifestCount: this.manifestMap.size,
      loadedTemplates: this.loadedAssets.size,
      activeInstances,
      totalCompressedKB: Number(totalCompressedKB.toFixed(1)),
      totalSourceKB: Number(totalSourceKB.toFixed(1)),
      loadHistory: [...this.loadReport]
    };
  }

  dispose() {
    for (const id of Array.from(this.loadedAssets.keys())) {
      this.unloadAsset(id, true);
    }
    this.ktx2Loader?.dispose?.();
    this.streamingEntries.length = 0;
  }
}

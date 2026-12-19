import * as THREE from 'three';

/**
 * Procedural GLSL shader library for elemental spells, shockwaves, rotating rune circles,
 * and Fresnel Arcane Shield barriers, with automatic lightweight fallback for VERY_LOW and WebGPU.
 */
export class MagicShaderLibrary {
  constructor(options = {}) {
    this.backend = options.backend === 'webgpu' ? 'webgpu' : 'webgl2';
    this.allowComplexShaders = options.allowComplexShaders !== false && this.backend !== 'webgpu';
    this._trackedUniformMaterials = new Set();
  }

  setProfileMode({ backend = this.backend, allowComplexShaders = true } = {}) {
    this.backend = backend === 'webgpu' ? 'webgpu' : 'webgl2';
    this.allowComplexShaders = Boolean(allowComplexShaders) && this.backend !== 'webgpu';
  }

  /**
   * Builds a procedural plasma / crystal / arcane orb material.
   */
  createElementalCoreMaterial(element = 'arcane') {
    const palette = {
      fire: { c1: '#ff4800', c2: '#ffd056', speed: 4.4 },
      ice: { c1: '#35c9ff', c2: '#eefcff', speed: 2.1 },
      lightning: { c1: '#6e96ff', c2: '#ffffff', speed: 7.5 },
      arcane: { c1: '#44e9ff', c2: '#cf68ff', speed: 3.1 }
    }[element] || { c1: '#44e9ff', c2: '#cf68ff', speed: 3.1 };

    if (!this.allowComplexShaders) {
      return new THREE.MeshBasicMaterial({
        color: new THREE.Color(palette.c2),
        transparent: true,
        opacity: 0.92,
        depthWrite: false
      });
    }

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColorInner: { value: new THREE.Color(palette.c2) },
        uColorOuter: { value: new THREE.Color(palette.c1) },
        uSpeed: { value: palette.speed },
        uIntensity: { value: 1.55 }
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        uniform float uTime;
        uniform float uSpeed;
        void main() {
          vLocalPos = position;
          float wobble = sin(position.y * 9.0 + uTime * uSpeed) * 0.035;
          vec3 displaced = position + normal * wobble;
          vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        uniform float uTime;
        uniform float uSpeed;
        uniform float uIntensity;
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        void main() {
          float ndv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
          float swirl = sin(vLocalPos.x * 11.0 + uTime * uSpeed)
                      * cos(vLocalPos.y * 10.0 - uTime * uSpeed * 0.8)
                      * sin(vLocalPos.z * 9.0 + uTime * 2.1);
          float bands = smoothstep(-0.35, 0.75, swirl + ndv * 0.55);
          vec3 col = mix(uColorOuter, uColorInner, bands) * uIntensity;
          float alpha = clamp(0.65 + (1.0 - ndv) * 0.45 + bands * 0.25, 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this._trackedUniformMaterials.add(mat);
    return mat;
  }

  /**
   * Builds a rotating concentric arcane sigil / frost mandala / pyro blast ring material.
   */
  createRuneCircleMaterial(element = 'arcane') {
    const colors = {
      fire: { c1: '#ff641f', c2: '#ffdf78', spokes: 6.0 },
      ice: { c1: '#5ad8ff', c2: '#e9fbff', spokes: 6.0 },
      lightning: { c1: '#7ea6ff', c2: '#ffffff', spokes: 8.0 },
      arcane: { c1: '#49efff', c2: '#c578ff', spokes: 6.0 }
    }[element] || { c1: '#49efff', c2: '#c578ff', spokes: 6.0 };

    if (!this.allowComplexShaders) {
      return new THREE.MeshBasicMaterial({
        color: new THREE.Color(colors.c1),
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false
      });
    }

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.9 },
        uSpokes: { value: colors.spokes },
        uColorA: { value: new THREE.Color(colors.c1) },
        uColorB: { value: new THREE.Color(colors.c2) }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uOpacity;
        uniform float uSpokes;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        void main() {
          float r = length(vUv);
          if (r > 1.0) discard;
          float angle = atan(vUv.y, vUv.x);
          float outerRing = smoothstep(0.032, 0.004, abs(r - 0.86));
          float innerRing = smoothstep(0.025, 0.004, abs(r - 0.56));
          float glyphs = smoothstep(0.55, 0.95, cos((angle + uTime * 0.9) * uSpokes))
                       * smoothstep(0.18, 0.01, abs(r - 0.71));
          float spokeRays = smoothstep(0.92, 0.99, cos((angle - uTime * 0.55) * uSpokes))
                          * smoothstep(0.15, 0.28, r) * (1.0 - smoothstep(0.84, 0.92, r));
          float glow = smoothstep(0.45, 0.0, r) * 0.28;
          float pattern = clamp(outerRing + innerRing + glyphs + spokeRays * 0.7 + glow, 0.0, 1.0);
          vec3 col = mix(uColorA, uColorB, outerRing + spokeRays * 0.5) * 1.45;
          gl_FragColor = vec4(col, pattern * uOpacity * (1.0 - smoothstep(0.92, 1.0, r)));
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this._trackedUniformMaterials.add(mat);
    return mat;
  }

  /**
   * Builds Arcane Shield translucent Fresnel + hexagonal lattice dome material.
   */
  createShieldDomeMaterial() {
    if (!this.allowComplexShaders) {
      return new THREE.MeshBasicMaterial({
        color: new THREE.Color('#5ceeff'),
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false
      });
    }

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHitFlash: { value: 0 },
        uOpacity: { value: 0.88 },
        uColorEdge: { value: new THREE.Color('#4de8ff') },
        uColorHit: { value: new THREE.Color('#ffe08a') }
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        uniform float uTime;
        uniform float uHitFlash;
        uniform float uOpacity;
        uniform vec3 uColorEdge;
        uniform vec3 uColorHit;
        void main() {
          float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewDir))), 2.15);
          float bands = sin(vLocalPos.y * 14.0 - uTime * 3.8) * 0.5 + 0.5;
          float angle = atan(vLocalPos.z, vLocalPos.x);
          float lattice = smoothstep(0.68, 0.96, abs(sin(angle * 6.0 + uTime * 1.4))) * 0.35;
          float alpha = clamp((fresnel * 0.72 + lattice * 0.32 + bands * 0.08 + uHitFlash * 0.45) * uOpacity, 0.0, 0.92);
          vec3 col = mix(uColorEdge, uColorHit, clamp(uHitFlash + lattice * 0.35, 0.0, 1.0)) * (1.2 + uHitFlash * 1.1);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this._trackedUniformMaterials.add(mat);
    return mat;
  }

  updateUniformTime(elapsedSec) {
    for (const mat of this._trackedUniformMaterials) {
      if (mat.uniforms?.uTime) {
        mat.uniforms.uTime.value = elapsedSec;
      }
    }
  }

  dispose() {
    for (const mat of this._trackedUniformMaterials) {
      mat.dispose();
    }
    this._trackedUniformMaterials.clear();
  }
}

import * as THREE from 'three';

/**
 * Dynamically builds TSL NodeMaterials when running under the experimental WebGPU adapter.
 * Kept isolated in its own async module so the production WebGL 2 build never loads `three/webgpu`
 * or `three/tsl` unless `?renderer=webgpu` is explicitly requested.
 */
export async function applyWebGPUNodeMaterials(scene) {
  const [webgpu, tsl] = await Promise.all([import('three/webgpu'), import('three/tsl')]);
  const { MeshBasicNodeMaterial, MeshStandardNodeMaterial, PointsNodeMaterial } = webgpu;
  const {
    attribute,
    cameraPosition,
    clamp,
    color,
    cos,
    dot,
    float,
    length,
    max,
    mix,
    mod,
    mx_noise_float,
    normalize,
    positionLocal,
    positionWorld,
    pow,
    sin,
    smoothstep,
    time,
    vec2,
    vec3
  } = tsl;

  scene.traverse((obj) => {
    if (!obj.material) return;

    if (obj.name === 'EnvironmentSkyDome') {
      const dir = normalize(positionWorld);
      const elev = clamp(dir.y, 0.0, 1.0);
      const horizon = color('#c7dfeb');
      const midSky = color('#5a9fd4');
      const zenith = color('#1d56a8');
      const sunCol = color('#ffd394');
      const sunDir = normalize(vec3(0.62, 0.56, 0.48));

      const baseSky = mix(horizon, midSky, pow(elev, 0.48));
      const fullSky = mix(baseSky, zenith, smoothstep(0.18, 0.85, elev));
      const sunDot = max(dot(dir, sunDir), 0.0);
      const cloudCoord = dir.xz.div(dir.y.add(0.24)).mul(1.8).add(vec2(time.mul(0.015), time.mul(0.006)));
      const cloud = smoothstep(0.42, 0.78, mx_noise_float(cloudCoord));
      const skyWithGlow = fullSky.add(sunCol.mul(pow(sunDot, 7.0).mul(0.42)));
      const finalSky = mix(skyWithGlow, color('#f5f3f7'), cloud.mul(smoothstep(0.04, 0.25, dir.y)).mul(0.48));

      const mat = new MeshBasicNodeMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false
      });
      mat.colorNode = finalSky;
      obj.material.dispose?.();
      obj.material = mat;
    } else if (obj.name === 'ArcanePondWater' || obj.name === 'ArcaneStreamWater') {
      const isStream = obj.name === 'ArcaneStreamWater';
      const wave = sin(positionLocal.x.mul(1.1).add(time.mul(1.6)))
        .mul(0.025)
        .add(cos(positionLocal.z.mul(1.3).sub(time.mul(1.4))).mul(0.02));
      const displaced = vec3(positionLocal.x, positionLocal.y.add(wave), positionLocal.z);

      const radial = isStream
        ? clamp(length(positionLocal.xz.div(vec2(9.2, 2.3))), 0.0, 1.0)
        : clamp(length(positionLocal.xz.div(vec2(11.4, 9.4))), 0.0, 1.0);
      const depthFactor = smoothstep(0.96, 0.22, radial);
      const viewDir = normalize(cameraPosition.sub(positionWorld));
      const fresnel = clamp(pow(float(1.0).sub(max(viewDir.y, 0.0)), 3.6).mul(0.75).add(0.18), 0.0, 0.94);

      const causticN = mx_noise_float(positionWorld.xz.mul(1.1).add(vec2(time.mul(0.18), time.mul(-0.14))));
      const waterBody = mix(color('#1da3a8'), color('#09425c'), depthFactor)
        .add(vec3(0.24, 0.78, 0.88).mul(pow(clamp(causticN, 0.0, 1.0), 3.0).mul(0.32)));
      const finalWater = mix(waterBody, color('#7ebee8'), fresnel);

      const mat = new MeshStandardNodeMaterial({
        transparent: true,
        depthWrite: false,
        roughness: 0.14,
        metalness: 0.05
      });
      mat.positionNode = displaced;
      mat.colorNode = finalWater;
      mat.opacityNode = mix(0.48, 0.88, depthFactor).mul(smoothstep(1.0, 0.86, radial));
      obj.material.dispose?.();
      obj.material = mat;
    } else if (obj.name === 'EnvironmentalArcaneMotes' || obj.name === 'PooledAmbientDust') {
      const aPhase = attribute('aPhase', 'float');
      const aColor = obj.name === 'PooledAmbientDust' ? color('#ffedb8') : attribute('aColor', 'vec3');
      const dy = mod(time.mul(0.35).add(aPhase), 3.2).sub(1.4);
      const dx = sin(time.mul(0.85).add(aPhase)).mul(0.45);
      const dz = cos(time.mul(0.72).add(aPhase.mul(1.3))).mul(0.45);

      const mat = new PointsNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });
      mat.positionNode = positionLocal.add(vec3(dx, dy, dz));
      mat.colorNode = aColor.mul(1.25);
      mat.opacityNode = clamp(sin(time.mul(2.2).add(aPhase.mul(3.0))).mul(0.4).add(0.45), 0.12, 0.8);
      obj.material.dispose?.();
      obj.material = mat;
    } else if (obj.name === 'PooledWeatherRain') {
      const mat = new webgpu.LineBasicNodeMaterial({
        transparent: true,
        depthWrite: false
      });
      mat.colorNode = color('#b8d8f5');
      mat.opacityNode = float(0.35);
      obj.material.dispose?.();
      obj.material = mat;
    }
  });
}

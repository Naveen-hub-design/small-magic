import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { GPUResourceManager } from '../../src/engine/renderer/GPUResourceManager.js';
import { LightingManager, TIME_OF_DAY_PRESETS } from '../../src/engine/renderer/LightingManager.js';
import { EnvironmentRenderer } from '../../src/engine/renderer/EnvironmentRenderer.js';
import { WeatherSystem, WEATHER_PRESETS } from '../../src/engine/world/WeatherSystem.js';

describe('WeatherSystem, Wind Zones & Lighting Transitions', () => {
  it('transitions weather presets, spawns pooled pond ripples during rain, and computes localized wind', () => {
    const scene = new THREE.Scene();
    const resMgr = new GPUResourceManager();
    const env = new EnvironmentRenderer(scene, resMgr);
    env.build();
    env.createArcaneWater({ center: [15.8, -0.38, -13.2], radiusX: 11.4, radiusZ: 9.4 });
    const rippleSpy = vi.spyOn(env, 'triggerWaterRipple');

    const weather = new WeatherSystem({
      scene,
      environmentRenderer: env,
      resourceManager: resMgr
    });
    weather.build();

    expect(WEATHER_PRESETS.CLEAR_MEADOW.rainIntensity).toBe(0);
    weather.setWeather('ARCANE_STORM', false);

    for (let i = 0; i < 40; i += 1) {
      weather.update(i * 0.05, 0.05, new THREE.Vector3(0, 5, 10));
    }

    const state = weather.getWeatherState();
    expect(state.rainIntensity).toBeGreaterThan(0.8);
    expect(state.windSpeed).toBeGreaterThan(1.8);
    expect(weather.rainLineMesh.visible).toBe(true);
    expect(rippleSpy).toHaveBeenCalled();

    // Localized sanctum vortex wind zone adds swirl velocity compared to far field
    const sanctumWind = weather.sampleWindAt(2, 2);
    const farWind = weather.sampleWindAt(50, 50);
    expect(sanctumWind.equals(farWind)).toBe(false);

    resMgr.disposeAll();
  });

  it('transitions Time-of-Day presets smoothly and updates scene fog & lights', () => {
    const scene = new THREE.Scene();
    const resMgr = new GPUResourceManager();
    const env = new EnvironmentRenderer(scene, resMgr);
    env.build();
    const lighting = new LightingManager(scene, resMgr);
    lighting.initializeDefaults();

    lighting.setTimeOfDay('TWILIGHT_ARCANE', false);
    for (let i = 0; i < 30; i += 1) {
      lighting.update(i * 0.05, 0.05);
    }

    const live = lighting.getLiveLightingState();
    expect(lighting.currentPresetId).toBe('TWILIGHT_ARCANE');
    expect(live.sunIntensity).toBeCloseTo(TIME_OF_DAY_PRESETS.TWILIGHT_ARCANE.sunIntensity, 1);

    env.syncLightingAndWeather(live, { fogDensityMultiplier: 2.0, overcast: 0.5, windSpeed: 1.5 });
    expect(scene.fog.density).toBeCloseTo(TIME_OF_DAY_PRESETS.TWILIGHT_ARCANE.fogDensity * 2.0, 4);

    lighting.dispose();
    resMgr.disposeAll();
  });
});

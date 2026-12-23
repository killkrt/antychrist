import * as THREE from 'three';
import { SEASONS, TICKS_PER_DAY } from '../../sim/clock.ts';
import type { GameState } from '../../sim/game.ts';
import { TIME } from '../../sim/tuning.ts';
import { NOISE } from './groundPaint.ts';
import { isFloodTime, isRaining, isScorching } from '../../sim/weather.ts';

/** Days in which one season turns into the next, half before the change and half after. */
const TURNING = 3;
/** Share of the way to a new weather made in a second. */
const PACE = { sky: 1.1, water: 0.5, snow: 0.45 };

/** Colours laid over what grows, by season. More than 1 is brighter than it was painted. */
const FOLIAGE = {
  grass: [[1, 1.06, 0.9], [1.45, 1.12, 0.85], [2.1, 1.12, 0.8]],
  sorrel: [[1, 1, 1], [1.02, 0.95, 0.85], [1.5, 0.95, 0.55]],
  fern: [[1, 1, 1], [1.05, 0.98, 0.85], [2.5, 1.05, 0.5]],
} as const;
export type Foliage = keyof typeof FOLIAGE;
const colourOf = ([r, g, b]: readonly [number, number, number]) => new THREE.Color(r, g, b);

/** Season and weather as the eye sees them: every value slides, whatever the simulation does. */
export function createClimate() {
  const tints = Object.fromEntries(Object.entries(FOLIAGE).map(([name, bySeason]) => [name, bySeason.map(colourOf)])) as unknown as Record<Foliage, [THREE.Color, THREE.Color, THREE.Color]>;
  const climate = {
    /** 0 clear, 1 covered by clouds. */
    overcast: { value: 0 },
    rain: { value: 0 },
    /** How wet the ground is: it dries slowly. */
    wet: { value: 0 },
    heat: { value: 0 },
    flood: { value: 0 },
    snow: { value: 0 },
    /** 0 in spring, 1 in full summer, and how far autumn has come. */
    dryness: { value: 0 },
    autumn: { value: 0 },
    /** Flowers are for spring. */
    bloom: { value: 1 },
    /** Seconds, for what moves by itself. */
    time: { value: 0 },
    foliage: Object.fromEntries(Object.keys(FOLIAGE).map((name) => [name, new THREE.Color(1, 1, 1)])) as Record<Foliage, THREE.Color>,
    /** `jump` is for a game just opened: it is shown as it is, not as it becomes. */
    update(state: GameState, seconds: number, jump = false): void {
      const share = (pace: number) => (jump ? 1 : 1 - Math.exp(-seconds * pace));
      const ease = (value: { value: number }, wanted: number, pace: number) => (value.value += (wanted - value.value) * share(pace));
      const raining = isRaining(state);
      climate.time.value += seconds;
      ease(climate.overcast, Number(raining), PACE.sky);
      ease(climate.rain, Number(raining), PACE.sky);
      ease(climate.wet, raining ? 1 : isFloodTime(state) ? 0.7 : 0, raining ? PACE.water : PACE.water * 0.3);
      ease(climate.heat, Number(isScorching(state)), PACE.sky);
      ease(climate.flood, Number(isFloodTime(state)), PACE.water);
      const winter = state.outcome !== null && state.outcome.kind !== 'extinct';
      ease(climate.snow, Number(winter), PACE.snow);
      if (winter) climate.overcast.value = Math.max(climate.overcast.value, climate.snow.value * 0.75);

      const day = state.tick / TICKS_PER_DAY;
      const turned = (into: number) => THREE.MathUtils.smoothstep(day, into * TIME.daysPerSeason - TURNING / 2, into * TIME.daysPerSeason + TURNING / 2);
      const [summer, autumn] = SEASONS.slice(1).map((_, i) => turned(i + 1));
      climate.dryness.value = summer;
      // Leaves go on falling through the whole season.
      climate.autumn.value = autumn * (0.45 + 0.55 * THREE.MathUtils.smoothstep(day, 2 * TIME.daysPerSeason, 2.8 * TIME.daysPerSeason));
      climate.bloom.value = 1 - summer;
      for (const name of Object.keys(FOLIAGE) as Foliage[]) {
        const [spring, hot, late] = tints[name];
        climate.foliage[name]
          .copy(spring)
          .lerp(hot, summer)
          .lerp(late, climate.autumn.value);
      }
    },
  };
  return climate;
}

export type Climate = ReturnType<typeof createClimate>;

/** Lets snow settle on whatever looks up in a group: stones, roots, leaves, grass. Water is left alone. */
export function snowOn(group: THREE.Object3D, climate: Climate): void {
  group.traverse((each) => {
    const { material } = each as THREE.Mesh;
    if (!(material instanceof THREE.MeshStandardMaterial) || material instanceof THREE.MeshPhysicalMaterial || material.userData.takesSnow) return;
    // Some materials are shared by every game.
    material.userData.takesSnow = true;
    const before = material.onBeforeCompile;
    const key = `${material.customProgramCacheKey()} snow`;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.snow = climate.snow;
      shader.fragmentShader = `uniform float snow;\n${NOISE}\n${shader.fragmentShader}`.replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        if (snow > .01) {
          vec3 spot = cameraPosition - vViewPosition * mat3(viewMatrix);
          float up = inverseTransformDirection(normal, viewMatrix).y;
          // Patchy at the rims, so that what lies underneath can still be told.
          float lying = smoothstep(.3, .75, up + .35 * (noise(spot.xz * 3.1) - .5)) * smoothstep(.15, .8, snow * 1.25 - .45 * noise(spot.xz * 1.3));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .86, .95), lying * .88);
        }`,
      );
    };
  });
}

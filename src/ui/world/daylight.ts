import * as THREE from 'three';
import { momentAt, phaseSpan, TICKS_PER_DAY } from '../../sim/clock.ts';
import type { Climate } from './climate.ts';

/** The light at one moment of the day. Between two moments every value slides from one to the other. */
interface Moment {
  tick: number;
  /** Degrees above the horizon, and around it: 0 is the far side of the map, negative is left. */
  height: number;
  side: number;
  lamp: number;
  power: number;
  sky: number;
  bounce: number;
  skyPower: number;
  exposure: number;
  /** Colour laid over the finished picture. */
  tint: number;
  /** 0 by day, 1 at night: how much trails, food and ants have to shine by themselves. */
  night: number;
}

const NIGHT = { sky: 0x5f7fc0, bounce: 0x232c40, skyPower: 2.1, exposure: 1.25, tint: 0xbfd2ff, night: 1 };

/**
 * The hours of a day of spring: dawn is ticks 0–60, day to 360, dusk to 420, then night (see TIME in tuning.ts).
 * In the other seasons each phase is stretched or shortened to its own length.
 * Sun and moon are the same lamp: it goes out, moves, and lights up again.
 */
const MOMENTS: Moment[] = [
  { tick: 0, height: 12, side: -80, lamp: 0xff8a5c, power: 0, sky: 0x8f8fc8, bounce: 0x3a3038, skyPower: 1.7, exposure: 1.2, tint: 0xd9d4ff, night: 0.8 },
  { tick: 22, height: 15, side: -76, lamp: 0xffb6a0, power: 2.7, sky: 0xb4b4dc, bounce: 0x44424c, skyPower: 1.7, exposure: 1.1, tint: 0xf0ecff, night: 0.3 },
  { tick: 60, height: 25, side: -68, lamp: 0xffc48c, power: 4.4, sky: 0xc9cfd8, bounce: 0x564530, skyPower: 1.05, exposure: 1.02, tint: 0xfff4e6, night: 0 },
  { tick: 210, height: 60, side: -18, lamp: 0xffecd0, power: 4.7, sky: 0xd4e4ec, bounce: 0x5f5034, skyPower: 1.05, exposure: 0.98, tint: 0xffffff, night: 0 },
  { tick: 350, height: 27, side: 58, lamp: 0xffcf96, power: 4.4, sky: 0xd0cfd4, bounce: 0x5c4630, skyPower: 1.05, exposure: 1, tint: 0xfff2e0, night: 0 },
  { tick: 390, height: 14, side: 72, lamp: 0xff8a48, power: 3.7, sky: 0xc79aa8, bounce: 0x543a3a, skyPower: 1.3, exposure: 1.08, tint: 0xffe6d2, night: 0.3 },
  { tick: 422, height: 10, side: 78, lamp: 0xff5a3c, power: 0, sky: 0x7f7fc4, bounce: 0x332c40, skyPower: 1.7, exposure: 1.2, tint: 0xd6ccff, night: 0.8 },
  { tick: 423, height: 50, side: 40, lamp: 0xa9c4ff, power: 0, sky: 0x7f7fc4, bounce: 0x332c40, skyPower: 1.7, exposure: 1.2, tint: 0xd6ccff, night: 0.8 },
  { tick: 455, height: 52, side: 34, lamp: 0xa9c4ff, power: 2.7, ...NIGHT },
  { tick: 565, height: 54, side: -10, lamp: 0xa9c4ff, power: 2.7, ...NIGHT },
  { tick: 598, height: 54, side: -18, lamp: 0xa9c4ff, power: 0, sky: 0x8f8fc8, bounce: 0x3a3038, skyPower: 1.7, exposure: 1.2, tint: 0xd9d4ff, night: 0.8 },
];

/** What clouds, a merciless sun and snow do to the light. */
const CLOUDS = { lamp: 0.2, sky: new THREE.Color(0xa9b8c4), skyPower: 1.35, tint: new THREE.Color(0xdfeaf5) };
const GLARE = { lamp: 1.22, exposure: 1.13, tint: new THREE.Color(1.07, 1, 0.86) };
const FROST = { sky: new THREE.Color(0xdce8f6), tint: new THREE.Color(0xe4eefc) };
/** Autumn light is lower and more golden, summer light higher and whiter. */
const SEASON_LIGHT = { summer: { height: 1.12, tint: new THREE.Color(1.02, 1, 0.95) }, autumn: { height: 0.74, tint: new THREE.Color(1.06, 0.98, 0.88) } };

/** The hour of the day of spring that has the same light. */
function hourOfSpring(tick: number): number {
  const { phase, phaseProgress, season } = momentAt(Math.floor(tick));
  const own = phaseSpan(season, phase);
  const { from, until } = phaseSpan('spring', phase);
  return from + (until - from) * (phaseProgress + (tick % 1) / (own.until - own.from));
}

/** Shadows are drawn again when the lamp has moved this much, in degrees. */
const SHADOW_STEP = 0.5;

export type Daylight = ReturnType<typeof createDaylight>;

export function createDaylight(renderer: THREE.WebGLRenderer, scene: THREE.Scene, climate: Climate) {
  let mapSize = 0;
  const lamp = new THREE.DirectionalLight();
  const sky = new THREE.HemisphereLight();
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(4096, 4096);
  lamp.shadow.radius = 2.5;
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.05;
  lamp.shadow.autoUpdate = false;
  scene.add(lamp, lamp.target, sky);
  const surroundings = [reflections(renderer, 0x9fb8b0, 0x2c2416, 0xffe6bd, 9), reflections(renderer, 0x2a3d68, 0x0a0d14, 0xaecbff, 3)];

  const light = {
    exposure: 1,
    tint: new THREE.Color(),
    /** What is seen beyond the edges of the map. */
    backdrop: new THREE.Color(),
    night: { value: 0 },
    antEdge: { value: new THREE.Color() },
    antSilhouette: { value: new THREE.Color() },
    /** Where shadows fall, as long as the shadow of something half a cell high. */
    shadowAway: { value: new THREE.Vector2() },
    shadowStrength: { value: 0 },
    update,
    /** Another map: the lamp has to light all of it. */
    fit(size: number): void {
      mapSize = size;
      const reach = size * 0.72;
      Object.assign(lamp.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: size * 2.4 });
      lamp.shadow.camera.updateProjectionMatrix();
      Object.assign(shadowsDrawnAt, { height: 999, side: 999 });
    },
    /** Something that casts a shadow has changed. */
    refreshShadows: () => (lamp.shadow.needsUpdate = true),
  };
  const shadowsDrawnAt = { height: 999, side: 999 };
  const colour = new THREE.Color();
  const HAZE = new THREE.Color(0x4a5140);
  const DAY_EDGE = new THREE.Color(0xffc890).multiplyScalar(0.42);
  const NIGHT_EDGE = new THREE.Color(0x9fc4ff).multiplyScalar(1.05);
  const DAY_SHAPE = new THREE.Color(0x140805);
  const NIGHT_SHAPE = new THREE.Color(0x7ea4e0);

  function update(tick: number): void {
    const now = hourOfSpring(tick);
    const next = MOMENTS.findIndex((moment) => moment.tick > now);
    const to = MOMENTS[next === -1 ? 0 : next];
    const from = MOMENTS[next === -1 ? MOMENTS.length - 1 : next - 1];
    const span = (to.tick - from.tick + TICKS_PER_DAY) % TICKS_PER_DAY;
    const share = (now - from.tick) / span;
    const mix = (key: 'height' | 'side' | 'power' | 'skyPower' | 'exposure' | 'night') => THREE.MathUtils.lerp(from[key], to[key], share);
    const mixColour = (target: THREE.Color, key: 'lamp' | 'sky' | 'bounce' | 'tint') => target.set(from[key]).lerp(colour.set(to[key]), share);

    const { dryness, autumn, overcast, heat, snow } = climate;
    const height = mix('height') * THREE.MathUtils.lerp(THREE.MathUtils.lerp(1, SEASON_LIGHT.summer.height, dryness.value), SEASON_LIGHT.autumn.height, autumn.value);
    const side = mix('side');
    const up = THREE.MathUtils.degToRad(height);
    const around = THREE.MathUtils.degToRad(side);
    const flat = Math.cos(up);
    lamp.position.set(Math.sin(around) * flat, Math.sin(up), -Math.cos(around) * flat).multiplyScalar(mapSize * 1.2);
    lamp.intensity = mix('power') * THREE.MathUtils.lerp(1, CLOUDS.lamp, overcast.value) * THREE.MathUtils.lerp(1, GLARE.lamp, heat.value);
    mixColour(lamp.color, 'lamp');
    mixColour(sky.color, 'sky');
    mixColour(sky.groundColor, 'bounce');
    sky.intensity = mix('skyPower') * THREE.MathUtils.lerp(1, CLOUDS.skyPower, overcast.value);
    const dark = mix('night');
    sky.color.lerp(colour.copy(CLOUDS.sky).multiplyScalar(1 - dark * 0.5), overcast.value * (0.75 - 0.35 * dark)).lerp(FROST.sky, snow.value * 0.6);
    light.backdrop.copy(sky.color).multiply(HAZE);
    light.exposure = mix('exposure') * THREE.MathUtils.lerp(1, GLARE.exposure, heat.value);
    mixColour(light.tint, 'tint');
    for (const [cast, share] of [[SEASON_LIGHT.summer.tint, dryness.value * (1 - autumn.value)], [SEASON_LIGHT.autumn.tint, autumn.value], [CLOUDS.tint, overcast.value], [GLARE.tint, heat.value], [FROST.tint, snow.value]] as const) {
      light.tint.multiply(colour.setRGB(1, 1, 1).lerp(cast, share));
    }
    const night = (light.night.value = dark);
    light.antEdge.value.lerpColors(DAY_EDGE, NIGHT_EDGE, night);
    light.antSilhouette.value.lerpColors(DAY_SHAPE, NIGHT_SHAPE, night);
    const length = Math.min(1.5, 0.5 / Math.tan(up));
    light.shadowAway.value.set(-Math.sin(around), Math.cos(around)).multiplyScalar(length);
    light.shadowStrength.value = 0.42 + 0.2 * Math.min(1, lamp.intensity / 4);
    // The reflections change over while the lamp is out, when nobody can see it happen.
    scene.environment = surroundings[night > 0.79 ? 1 : 0].texture;
    scene.environmentIntensity = night > 0.79 ? 1 : 1 - night * 0.8;

    if (Math.abs(height - shadowsDrawnAt.height) + Math.abs(side - shadowsDrawnAt.side) < SHADOW_STEP) return;
    Object.assign(shadowsDrawnAt, { height, side });
    lamp.shadow.needsUpdate = true;
  }
  return light;
}

/** What shiny things reflect: a dome with a lamp in it. */
function reflections(renderer: THREE.WebGLRenderer, top: number, low: number, lamp: number, power: number): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { top: { value: new THREE.Color(top) }, low: { value: new THREE.Color(low) } },
      vertexShader: 'varying vec3 at; void main() { at = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec3 at; uniform vec3 top, low; void main() { gl_FragColor = vec4(mix(low, top, smoothstep(-.2, .5, at.y)), 1.); }',
    }),
  );
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(lamp).multiplyScalar(power) }));
  bulb.position.set(-22, 30, -14);
  scene.add(dome, bulb);
  const generator = new THREE.PMREMGenerator(renderer);
  const result = generator.fromScene(scene, 0.03);
  generator.dispose();
  return result;
}

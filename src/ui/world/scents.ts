import * as THREE from 'three';
import type { GameState } from '../../sim/game.ts';
import { gap } from '../../sim/map.ts';
import { strengthOf } from '../../sim/player.ts';
import type { Pheromone } from '../../sim/player.ts';
import { ESSENCE, PHEROMONE, PHEROMONE_TICKS } from '../../sim/tuning.ts';
import type { Ground } from './ground.ts';
import { NOISE } from './groundPaint.ts';

/** The scents' own colours, in docs/ART_DIRECTION.md. */
export const SCENT_COLOURS: Record<Pheromone, number> = { recall: 0x3fae7a, repulsion: 0x4a86d8, alarm: 0xef5a3c };
/** As many Alarms as a full reserve can pay for. */
const MOST_ALARMS = Math.floor(ESSENCE.max / PHEROMONE.alarmCost) + 1;

/**
 * The player's scents on the ground. Each has its own shape as well as its own colour:
 * Recall runs away from the nest in waves, Repulsion is a hatched fence, Alarm spreads in rings.
 */
export function createScentsView(state: GameState, ground: Ground, night: THREE.IUniform<number>, snow: THREE.IUniform<number>) {
  const { size } = state.map;
  const pixels = new Uint8Array(size * size * 4);
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  const way = wayTexture(state);
  const alarms = Array.from({ length: MOST_ALARMS }, () => new THREE.Vector3(0, 0, -1));
  const time = { value: 0 };
  const colour = (pheromone: Pheromone) => ({ value: new THREE.Color(SCENT_COLOURS[pheromone]) });
  const mesh = new THREE.Mesh(
    ground.geometry,
    new THREE.ShaderMaterial({
      uniforms: {
        scents: { value: texture },
        way: { value: way },
        alarms: { value: alarms },
        recall: colour('recall'),
        repulsion: colour('repulsion'),
        alarm: colour('alarm'),
        size: { value: size },
        time,
        night,
        snow,
      },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      vertexShader:
        'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0., .05, 0.), 1.); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D scents, way; uniform vec3 alarms[${MOST_ALARMS}];
        uniform vec3 recall, repulsion, alarm; uniform float size, time, night, snow;
        ${NOISE}
        /** Lays one see-through colour over another. */
        vec4 over(vec4 below, vec3 c, float a) { return vec4(mix(below.rgb, c, a / max(a + below.a * (1. - a), 1e-3)), a + below.a * (1. - a)); }
        void main() {
          vec2 p = vUv * size;
          vec4 s = texture2D(scents, vUv);
          vec4 o = vec4(0.);
          float grain = fbm(p * 2.2);
          // s: strength of Recall and of Repulsion, then where each of the two is.
          if (s.b > .01) {
            // As it weakens it breaks up into islands before it goes.
            float there = smoothstep(.12, .42, s.b * (.75 + .5 * grain)) * smoothstep(.0, .3, s.r / s.b + .35 - grain);
            float wave = .5 + .5 * sin(texture2D(way, vUv).r * 2.6 - time * 2.2 + grain * 1.4);
            wave *= wave;
            o = over(o, recall * mix(.8, 2.1, wave), there * (.52 + .4 * wave) * (.3 + .7 * s.r / s.b));
          }
          if (s.a > .01) {
            float there = smoothstep(.22, .4, s.a * (.9 + .2 * grain));
            float edge = smoothstep(.62, .42, s.a);
            float bars = smoothstep(.42, .56, abs(fract((p.x + p.y) * .95) * 2. - 1.)) * smoothstep(.0, .3, s.g / s.a + .35 - grain);
            float line = max(bars, edge);
            o = over(o, repulsion * mix(.6, 1.9, line), there * (.36 + .54 * line) * (.35 + .65 * s.g / s.a));
          }
          for (int i = 0; i < ${MOST_ALARMS}; i++) {
            float left = alarms[i].z;
            if (left <= 0.) continue;
            float away = distance(p, alarms[i].xy) + (grain - .5) * .5;
            float inside = smoothstep(${(PHEROMONE.alarmRadius + 0.7).toFixed(1)}, ${(PHEROMONE.alarmRadius + 0.2).toFixed(1)}, away);
            float ring = pow(.5 + .5 * sin(away * 3.6 - time * 9.), 3.);
            float rim = smoothstep(.55, .0, abs(away - ${(PHEROMONE.alarmRadius + 0.15).toFixed(2)}));
            o = over(o, alarm * mix(.9, 2.3, max(ring, rim)), max(inside * (.3 + .5 * ring), rim * .9) * sqrt(left));
          }
          gl_FragColor = vec4(o.rgb * mix(1., .72, night), o.a * .92 * (1. - snow));
        }`,
    }),
  );
  mesh.renderOrder = 1.6;

  return {
    mesh,
    update(now: GameState): void {
      let any = false;
      const { recall, repulsion } = now.playerScents;
      for (let cell = 0; cell < recall.length; cell++) {
        const calling = recall[cell] > now.tick ? strengthOf(now, 'recall', cell) : 0;
        const barring = repulsion[cell] > now.tick ? strengthOf(now, 'repulsion', cell) : 0;
        pixels[cell * 4] = 255 * calling;
        pixels[cell * 4 + 1] = 255 * barring;
        pixels[cell * 4 + 2] = calling > 0 ? 255 : 0;
        pixels[cell * 4 + 3] = barring > 0 ? 255 : 0;
        if (calling > 0 || barring > 0) any = true;
      }
      texture.needsUpdate = true;
      for (const each of alarms) each.z = -1;
      let next = 0;
      for (let i = now.actions.length - 1; i >= 0 && next < alarms.length; i--) {
        const action = now.actions[i];
        if (action.tick + PHEROMONE_TICKS.alarm <= now.tick) break;
        // An erased Alarm is no longer on the ground, whatever the record says.
        if (action.type !== 'alarm' || !stillHeard(now, action.cell)) continue;
        alarms[next++].set((action.cell % size) + 0.5, Math.floor(action.cell / size) + 0.5, 1 - (now.tick - action.tick) / PHEROMONE_TICKS.alarm);
        any = true;
      }
      mesh.visible = any;
    },
    move(seconds: number): void {
      time.value += seconds;
    },
    dispose(): void {
      texture.dispose();
      way.dispose();
    },
  };
}

function stillHeard(state: GameState, centre: number): boolean {
  const { alarm } = state.playerScents;
  if (alarm[centre] > state.tick) return true;
  // The centre can be a stone, which holds no scent.
  return alarm.some((until, cell) => until > state.tick && gap(state.map, cell, centre) <= PHEROMONE.alarmRadius);
}

/** Steps from the nest, for the waves of Recall to run along. */
function wayTexture({ map, scents }: GameState): THREE.DataTexture {
  const values = Float32Array.from(scents.home, (cost, cell) => (cost < 0 ? gap(map, cell, map.nest) : cost / 10));
  const halves = Uint16Array.from(values, (value) => THREE.DataUtils.toHalfFloat(value));
  const texture = new THREE.DataTexture(halves, map.size, map.size, THREE.RedFormat, THREE.HalfFloatType);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

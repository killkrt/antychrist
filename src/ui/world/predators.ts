import * as THREE from 'three';
import { momentAt } from '../../sim/clock.ts';
import type { GameState } from '../../sim/game.ts';
import { bird as birdRules } from '../../sim/predators/bird.ts';
import { keenest } from '../../sim/predators/index.ts';
import type { Visit } from '../../sim/predators/predator.ts';
import { whereabouts } from '../../sim/predators/rival.ts';
import { PREDATORS } from '../../sim/tuning.ts';
import { shadowMaterial } from './ants.ts';
import type { Daylight } from './daylight.ts';
import type { Ground } from './ground.ts';
import { birdShadowTexture, buildBird, buildFly, buildSpider, webPoint, webShape } from './predatorModels.ts';
import { release } from './release.ts';
import { createRivalsView } from './rivals.ts';
import { scatter } from './scatter.ts';
import { onWeb, WEB, webTurn } from './web.ts';

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** Ticks of the last dive, and of the flight away after eating. */
const DIVE = 7;
const AWAY = 12;
/** The circling shadow is there from this much attention on. */
const CIRCLING = 0.35;
const SHADOW = { size: 20, detail: 28 };
const MOST_PREY = 24;
/** Ticks a cocoon takes to be wound to its full size. */
const WINDING = 40;

/** Where an ant is drawn; undefined when it is not outside. */
type AntAt = (id: number) => { x: number; z: number } | undefined;

/** Birds, webs, spiders and flies, with the signals they give before they act. */
export function createPredatorsView(ground: Ground, light: Daylight, antAt: AntAt, footing: (x: number, z: number) => number) {
  const group = new THREE.Group();
  const rivals = createRivalsView(ground, footing, light);
  const birds = createBirdView(ground);
  const rings = createRings(ground);
  const webs = new Map<number, ReturnType<typeof createWeb>>();
  const flies = createFlyView(ground, light);
  group.add(birds.group, rings.group, flies.group, rivals.group);

  return {
    group,
    /** Rings the player looks for: one flash on a place, from the chronicle or from "Why?". */
    ping: rings.ping,
    update(state: GameState, fraction: number, seconds: number): void {
      const now = state.tick + fraction;
      birds.update(state, now, seconds);
      flies.update(state, now);
      rivals.update(state, now, seconds);
      rings.update(state, now, seconds);
      const { visits } = state.predators.spider;
      for (const visit of visits) {
        let web = webs.get(visit.id);
        if (!web) {
          webs.set(visit.id, (web = createWeb(ground, light, antAt, visit)));
          group.add(web.group);
        }
        web.update(visit, now, seconds);
      }
      for (const [id, web] of webs) {
        if (visits.some((visit) => visit.id === id) || web.fade(seconds)) continue;
        group.remove(web.group);
        release(web.group);
        webs.delete(id);
      }
    },
    dispose: birds.dispose,
  };
}

function createBirdView(ground: Ground) {
  const group = new THREE.Group();
  const model = buildBird();
  model.group.visible = false;
  model.group.traverse((part) => (part.renderOrder = 5));
  const texture = birdShadowTexture();
  const strength = { value: 0 };
  const blur = { value: 3 };
  const grid = new THREE.PlaneGeometry(1, 1, SHADOW.detail, SHADOW.detail).rotateX(-Math.PI / 2);
  const flat = grid.getAttribute('position').clone();
  const shadow = new THREE.Mesh(
    grid,
    new THREE.ShaderMaterial({
      uniforms: { mask: { value: texture }, strength, blur },
      transparent: true,
      // A shadow falls on leaves and ants as well as on the ground, so nothing hides it.
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader:
        'uniform sampler2D mask; uniform float strength, blur; varying vec2 vUv; void main() { gl_FragColor = vec4(.012, .014, .03, texture2D(mask, vUv, blur).r * strength); }',
    }),
  );
  shadow.renderOrder = 4.5;
  shadow.frustumCulled = false;
  group.add(shadow, model.group);

  /** Where the shadow is now; it glides from one place to the next instead of jumping. */
  const at = new THREE.Vector3();
  let facing = 0;
  let shown = false;
  /** The visit just over: the bird is still flying away. */
  let leaving: { visit: Visit; from: number } | null = null;
  let current: Visit | null = null;
  let drawnAt = 0;

  /** Every bird comes from its own side. */
  const courseOf = (visit: Visit) => scatter(visit.id, 21) * Math.PI * 2;

  function layShadow(x: number, z: number, heading: number, size: number): void {
    const position = grid.getAttribute('position');
    const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
    for (let i = 0; i < position.count; i++) {
      const [along, side] = [flat.getX(i) * size, flat.getZ(i) * size];
      const px = x + along * cos + side * sin;
      const pz = z - along * sin + side * cos;
      position.setXYZ(i, px, ground.heightAt(px, pz) + 0.1, pz);
    }
    position.needsUpdate = true;
  }

  /** The bird itself at a height, `back` cells behind the place where it stands to eat. */
  function placeBird(visit: Visit, height: number, back: number, spread: number, beat: number, peck: number): void {
    const course = courseOf(visit);
    const target = ground.place(visit.cell);
    const away = model.beakReach + back;
    const x = target.x - Math.cos(course) * away;
    const z = target.z + Math.sin(course) * away;
    model.group.visible = true;
    model.group.position.set(x, ground.heightAt(x, z) + height, z);
    model.group.rotation.set(0, course, spread * clamp(-height * 0.02, -0.35, 0), 'YXZ');
    model.pose(spread, beat, peck);
  }

  return {
    group,
    update(state: GameState, now: number, seconds: number): void {
      const { visits } = state.predators.bird;
      const visit = visits[0] ?? null;
      // After a jump in time there is nothing left to see of it.
      if (current && !visit && now - drawnAt < AWAY) leaving = { visit: current, from: now };
      current = visit;
      drawnAt = now;
      model.group.visible = false;
      let wantedStrength = 0;
      let wantedBlur = 4;

      if (visit) {
        leaving = null;
        const target = ground.place(visit.cell);
        const course = courseOf(visit);
        const { signalTicks, stayTicks } = PREDATORS.bird;
        const done = (now - visit.tick) / signalTicks;
        if (done < 1) {
          // It closes in along a curve, and grows sharper and darker as the bird comes lower.
          const far = (1 - smoothstep(done, 0, 1)) * 10;
          const angle = course + far * 0.12;
          const wanted = new THREE.Vector3(target.x - Math.cos(angle) * far, 0, target.z + Math.sin(angle) * far);
          at.lerp(wanted, shown ? Math.min(1, seconds * 6 + done) : 1);
          facing = angle;
          wantedStrength = lerp(0.68, 0.8, done);
          wantedBlur = lerp(3.2, 0.6, done);
          const dive = (now - visit.tick - (signalTicks - DIVE)) / DIVE;
          if (dive > 0) placeBird(visit, 24 * (1 - dive) ** 1.4, 15 * (1 - dive), 1, now * 2.2, 0);
          shown = true;
        } else {
          const stood = now - visit.tick - signalTicks;
          const folding = clamp(stood / 2.5, 0, 1);
          const pecking = Math.max(0, Math.sin(clamp((stood - 0.6) / (stayTicks - 2), 0, 1) * Math.PI * 4 - 0.4));
          placeBird(visit, 0, 0, 1 - smoothstep(folding, 0, 1), now * 2.2, stood < 1 ? 1 - folding : pecking);
          wantedStrength = 0;
          at.copy(target);
        }
      } else if (leaving) {
        const gone = (now - leaving.from) / AWAY;
        if (gone >= 1 || gone < 0) leaving = null;
        else placeBird(leaving.visit, 30 * gone ** 1.5, -26 * gone, smoothstep(gone, 0, 0.18), now * 2.6, 0);
      } else if (momentAt(state.tick).phase === 'day') {
        const best = keenest(state, 'bird');
        if (best && best.attention > CIRCLING) {
          // It circles high over the zone that has caught its eye.
          const middle = ground.place(birdRules.cellOf(state.map, best.place));
          const angle = now * 0.085;
          const wanted = new THREE.Vector3(middle.x + Math.cos(angle) * 8, 0, middle.z - Math.sin(angle) * 8);
          if (!shown || strength.value < 0.02) at.copy(wanted);
          else at.lerp(wanted, Math.min(1, seconds * 4));
          facing = angle + Math.PI / 2;
          wantedStrength = 0.36 * smoothstep(best.attention, CIRCLING, 1);
          shown = true;
        }
      }
      const pace = Math.min(1, seconds * 6);
      strength.value += (wantedStrength - strength.value) * pace;
      blur.value += (wantedBlur - blur.value) * pace;
      shadow.visible = strength.value > 0.01;
      if (!shadow.visible) shown = false;
      if (shadow.visible) layShadow(at.x, at.z, facing, lerp(SHADOW.size * 0.62, SHADOW.size * 0.9, clamp(blur.value / 4, 0, 1)));
    },
    dispose: () => texture.dispose(),
  };
}

const RING_POINTS = 96;
const TEETH = 16;

/** Toothed rings on the ground: the place where a predator is about to act. They close in as time runs out. */
function createRings(ground: Ground) {
  const group = new THREE.Group();
  const made: ReturnType<typeof createRing>[] = [];
  const flash = createRing(ground, false);
  group.add(flash.mesh);
  let flashLeft = 0;
  const placeAlong = (road: readonly number[], along: number) => {
    const i = Math.floor(along);
    const at = ground.place(road[i]);
    return i < road.length - 1 ? at.lerp(ground.place(road[i + 1]), along - i) : at;
  };
  let flashCell = 0;
  return {
    group,
    ping(cell: number): void {
      flashCell = cell;
      flashLeft = 1;
    },
    update(state: GameState, now: number, seconds: number): void {
      let next = 0;
      for (const kind of ['bird', 'spider', 'fly'] as const) {
        const { signalTicks } = PREDATORS[kind];
        // Around a web it is the stretch of trail to cover, not the web, that matters.
        const radius = kind === 'spider' ? PREDATORS.spider.feels : PREDATORS[kind].radius;
        for (const visit of state.predators[kind].visits) {
          // A web and a bird can be seen by themselves; the reach of a fly cannot.
          if (visit.stage === 'action' && kind !== 'fly') continue;
          const done = clamp((now - visit.tick) / signalTicks, 0, 1);
          if (next === made.length) {
            made.push(createRing(ground, true));
            group.add(made[next].mesh);
          }
          const beat = 0.5 + 0.5 * Math.sin(now * lerp(0.5, 1.4, done));
          made[next++].show(ground.place(visit.cell), (radius + 0.5) * lerp(2.1, 1, smoothstep(done, 0, 1)), visit.stage === 'action' ? 0.55 : lerp(0.75, 1, beat));
        }
      }
      const [visit] = state.predators.rival.visits;
      const danger = visit && dangerOf(visit, now, state.map.nest);
      if (danger) {
        if (next === made.length) {
          made.push(createRing(ground, true));
          group.add(made[next].mesh);
        }
        made[next++].show(placeAlong(danger.road, danger.along), danger.radius, 0.75 + 0.25 * Math.sin(now * 0.9));
      }
      for (let i = next; i < made.length; i++) made[i].mesh.visible = false;
      if (flashLeft > 0) {
        flashLeft -= seconds / 1.6;
        flash.show(ground.place(flashCell), lerp(3, 7, 1 - flashLeft), Math.max(0, flashLeft));
      } else flash.mesh.visible = false;
    },
  };
}

/** With rivals about, the ring follows the scout, then marks the nest they are coming for. */
function dangerOf({ raid }: Visit, now: number, nest: number): { road: readonly number[]; along: number; radius: number } | null {
  if (!raid || raid.leg === 'lost' || raid.leg === 'rest' || raid.leg === 'leaving') return null;
  if (raid.leg === 'marching') return { road: [nest], along: 0, radius: 4 };
  return { road: raid.road, along: whereabouts(raid, now), radius: 2.4 };
}

function createRing(ground: Ground, toothed: boolean) {
  const position = new THREE.BufferAttribute(new Float32Array((RING_POINTS + 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new Float32Array((RING_POINTS + 1) * 4);
  const index: number[] = [];
  for (let i = 0; i <= RING_POINTS; i++) {
    uv.set([i / RING_POINTS, 0, i / RING_POINTS, 1], i * 4);
    if (i < RING_POINTS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const strength = { value: 0 };
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { strength },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      // Dark under the bright line, so that it stands out on pale ground too.
      fragmentShader: /* glsl */ `
        uniform float strength; varying vec2 vUv;
        void main() {
          float line = step(.74, vUv.y) * step(vUv.y, .92);
          float tooth = ${toothed ? `step(abs(fract(vUv.x * ${TEETH}.) - .5) * 2., (vUv.y - .1) * .95) * step(vUv.y, .8)` : '0.'};
          float bright = max(line, tooth);
          gl_FragColor = vec4(mix(vec3(.02), vec3(2.2, 1.95, 1.35), bright), strength * mix(.28 * smoothstep(0., .5, vUv.y), .96, bright));
        }`,
    }),
  );
  mesh.renderOrder = 5.5;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    show({ x, z }: THREE.Vector3, radius: number, power: number): void {
      mesh.visible = power > 0.01;
      strength.value = power;
      for (let i = 0; i <= RING_POINTS; i++) {
        const angle = (i / RING_POINTS) * Math.PI * 2;
        for (const side of [0, 1]) {
          const away = radius - (1 - side) * 0.85;
          const px = x + Math.cos(angle) * away;
          const pz = z + Math.sin(angle) * away;
          position.setXYZ(i * 2 + side, px, ground.heightAt(px, pz) + 0.09, pz);
        }
      }
      position.needsUpdate = true;
    },
  };
}

function createWeb(ground: Ground, light: Daylight, antAt: AntAt, { id, cell }: Visit) {
  const seed = id % 97;
  const group = new THREE.Group();
  const sheet = new THREE.Group();
  const at = ground.place(cell);
  group.position.copy(at);
  sheet.position.y = WEB.height;
  sheet.rotation.set(WEB.lean, webTurn(id), 0, 'YXZ');
  group.add(sheet);
  const built = { value: 0 };
  const opacity = { value: 1 };
  const threads = new THREE.Mesh(
    webShape(seed),
    new THREE.ShaderMaterial({
      uniforms: { built, opacity, night: light.night },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: 'attribute float order, across; varying float vOrder, vAcross; varying vec2 at; void main() { vOrder = order; vAcross = across; at = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `
        uniform float built, opacity, night; varying float vOrder, vAcross; varying vec2 at;
        void main() {
          if (vOrder > built) discard;
          // Light runs along the threads in patches, as it does on silk.
          float gleam = .62 + .38 * sin(at.x * 5. + at.y * 3.) * sin(at.y * 6. - at.x * 2.);
          vec3 silk = mix(vec3(1.75, 1.7, 1.55), vec3(.85, 1.05, 1.5), night);
          gl_FragColor = vec4(silk * (.75 + .5 * gleam), opacity * (.62 + .38 * gleam) * (1. - .35 * abs(vAcross)));
        }`,
    }),
  );
  threads.scale.setScalar(WEB.radius);
  threads.renderOrder = 3.5;
  sheet.add(threads);

  const spider = buildSpider();
  spider.group.scale.setScalar(1.2);
  sheet.add(spider.group);
  const cocoons = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 9, 7).scale(0.34, 0.15, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xe6e0cf, roughness: 0.8, emissive: 0x3c3a34 }),
    MOST_PREY,
  );
  cocoons.count = 0;
  cocoons.frustumCulled = false;
  sheet.add(cocoons);
  const pose = new THREE.Object3D();
  /** Where each ant was caught; those of a game that is opened again are found somewhere on the web. */
  const caughtAt = new Map<number, { x: number; z: number }>();
  const spotOf = (i: number) => {
    const caught = caughtAt.get(i);
    if (caught) return caught;
    const { x, z } = webPoint(0.12 + scatter(id * 31 + (i % MOST_PREY), 33) * 0.6, seed);
    return { x: x * WEB.radius, z: z * WEB.radius };
  };
  let shownPrey = 0;
  /** A game that is opened again finds the web as it was, with nothing being caught. */
  let first = true;
  let struggling: { x: number; z: number } | null = null;
  let stride = 0;

  function hang(i: number, wound = 1): void {
    const { x, z } = spotOf(i);
    pose.position.set(x, 0.05, z);
    pose.rotation.set(0, scatter(i, 34) * Math.PI, 0);
    pose.scale.setScalar(lerp(0.55, 1, wound));
    pose.updateMatrix();
    cocoons.setMatrixAt(i % MOST_PREY, pose.matrix);
    cocoons.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    update(visit: Visit, now: number, seconds: number): void {
      const done = visit.stage === 'action' ? 1 : clamp((now - visit.tick) / PREDATORS.spider.signalTicks, 0, 1);
      built.value = done < 1 ? done : 2;
      if (first) shownPrey = visit.prey;
      while (first && cocoons.count < Math.min(visit.prey, MOST_PREY)) hang(cocoons.count++);
      first = false;
      if (visit.prey > shownPrey) {
        // The cocoon is wound right where the ant was struggling.
        if (struggling) caughtAt.set(visit.prey - 1, struggling);
        for (let i = shownPrey; i < visit.prey; i++) hang(i);
        shownPrey = visit.prey;
        cocoons.count = Math.min(visit.prey, MOST_PREY);
      }
      const caught = visit.held.find((hold) => hold.caught);
      const ant = caught && antAt(caught.ant);
      struggling = null;
      if (ant) {
        const { x, z } = onWeb(id, ant.x - at.x, ant.z - at.z);
        const inside = Math.min(1, (WEB.radius * 0.92) / Math.hypot(x, z));
        struggling = { x: x * inside, z: z * inside };
      }
      // It stays on its prey for as long as it takes nothing else.
      const wrapping = !struggling && visit.prey > 0 && now < visit.readyTick;
      if (wrapping) hang(visit.prey - 1, clamp((now - visit.readyTick + PREDATORS.spider.wrapTicks - PREDATORS.spider.seizeTicks) / WINDING, 0, 1));
      const weaving = clamp((done - 0.24) / 0.76, 0, 1);
      const goal = done < 1 ? webPoint(weaving, seed) : null;
      const target = goal ? { x: goal.x * WEB.radius, z: goal.z * WEB.radius } : { ...(struggling ?? (wrapping ? spotOf(visit.prey - 1) : { x: 0, z: 0 })) };
      if (wrapping) {
        // Round and round the prey, winding the silk.
        target.x += Math.cos(now * 0.45) * 0.2;
        target.z += Math.sin(now * 0.45) * 0.2;
      }
      const { position, rotation } = spider.group;
      const before = position.clone();
      // Slow enough towards its prey to let the struggle be seen.
      const haste = struggling ? 2.2 : 5;
      position.x += (target.x - position.x) * Math.min(1, seconds * haste);
      position.z += (target.z - position.z) * Math.min(1, seconds * haste);
      const moved = Math.hypot(position.x - before.x, position.z - before.z);
      if (moved > 0.004) {
        const wanted = Math.atan2(-(position.z - before.z), position.x - before.x);
        rotation.y += Math.atan2(Math.sin(wanted - rotation.y), Math.cos(wanted - rotation.y)) * Math.min(1, seconds * 8);
      }
      stride += moved * 7;
      spider.walk(stride);
    },
    /** An abandoned web wears away; false once it is gone. */
    fade(seconds: number): boolean {
      opacity.value -= seconds * 0.5;
      spider.group.visible = cocoons.visible = opacity.value > 0.75;
      return opacity.value > 0;
    },
  };
}

function createFlyView(ground: Ground, light: Daylight) {
  const SIZE = 1.5;
  const group = new THREE.Group();
  const fly = buildFly();
  fly.group.scale.setScalar(SIZE);
  const patch = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMaterial(light), 1);
  patch.frustumCulled = false;
  patch.renderOrder = 2;
  group.add(fly.group, patch);
  group.visible = false;
  const pose = new THREE.Object3D();
  const at = new THREE.Vector3();
  let current: Visit | null = null;
  let leaving: number | null = null;

  return {
    group,
    update(state: GameState, now: number): void {
      const visit = state.predators.fly.visits[0] ?? null;
      if (visit) {
        current = visit;
        leaving = null;
      } else if (current) {
        leaving ??= now;
        if (now - leaving > 14 || now < leaving) current = null;
      }
      group.visible = current !== null;
      if (!current) return;
      const centre = ground.place(current.cell);
      const time = now * 0.1;
      const { signalTicks, layTicks, radius } = PREDATORS.fly;
      const done = clamp((now - current.tick) / signalTicks, 0, 1);
      // It weaves from side to side in the air, lower and lower, then goes from ant to ant.
      const hop = current.actedTick === null ? 0 : Math.floor((now - current.actedTick) / layTicks);
      const between = current.actedTick === null ? 0 : ((now - current.actedTick) / layTicks) % 1;
      const spot = (i: number) => {
        const angle = scatter(current!.id * 13 + i, 41) * Math.PI * 2;
        const away = scatter(current!.id * 13 + i, 42) * (radius - 0.5);
        return { x: Math.cos(angle) * away, z: Math.sin(angle) * away };
      };
      const wide = lerp(2.6, 0.5, smoothstep(done, 0.4, 1));
      let height = lerp(4.2, 1.6, smoothstep(done, 0.2, 1)) + 0.25 * Math.sin(time * 9);
      let x = Math.sin(time * 7.3) * wide;
      let z = Math.sin(time * 5.1 + 1) * wide * 0.7;
      if (current.stage === 'action') {
        const [from, to] = [spot(hop), spot(hop + 1)];
        const jump = smoothstep(between, 0.8, 1);
        x = lerp(from.x, to.x, jump);
        z = lerp(from.z, to.z, jump);
        height = lerp(lerp(1.6, 0.5, smoothstep(now - current.actedTick!, 0, 5)), 1.5, Math.sin(jump * Math.PI));
      }
      if (leaving !== null) {
        const gone = (now - leaving) / 14;
        height += gone * gone * 16;
        x += gone * 7;
      }
      const wanted = Math.atan2(-(centre.z + z - at.z), centre.x + x - at.x);
      if (Math.hypot(centre.x + x - at.x, centre.z + z - at.z) > 0.01) {
        const { rotation } = fly.group;
        rotation.y += Math.atan2(Math.sin(wanted - rotation.y), Math.cos(wanted - rotation.y)) * 0.2;
      }
      at.set(centre.x + x, 0, centre.z + z);
      const floor = ground.heightAt(at.x, at.z);
      fly.group.position.set(at.x, floor + height, at.z);
      fly.beat(performance.now() / 1000);
      pose.position.set(at.x, floor, at.z);
      pose.updateMatrix();
      patch.setMatrixAt(0, pose.matrix);
      patch.instanceMatrix.needsUpdate = true;
    },
  };
}

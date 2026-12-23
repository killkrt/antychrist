import * as THREE from 'three';
import { Terrain } from '../../sim/map.ts';
import type { Assets } from './assets.ts';
import { blurred, fieldTexture } from './fields.ts';
import { POND } from './ground.ts';
import type { Ground } from './ground.ts';

const PIXELS = 4096;

/** Value noise and its sum over octaves, for every shader that needs irregular edges. Two changes to one material may both bring it. */
export const NOISE = /* glsl */ `
#ifndef NOISE
#define NOISE
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0., share = .5;
  for (int i = 0; i < 5; i++) { sum += share * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; share *= .5; }
  return sum;
}
#endif`;

const PAINT = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D kinds, traits, earth, litter, moss, needles, earthRelief, litterRelief, mossRelief;
uniform vec2 nest;
uniform float size;
${NOISE}
vec2 bent(vec2 p, float scale, float reach) { return p + reach * (vec2(fbm(p * scale), fbm(p * scale + 40.)) - .5) * 2.; }
/** Shares of earth, litter, grass and root, with ragged borders instead of square ones. */
vec4 sharesAt(vec2 p) {
  vec4 s = texture2D(kinds, bent(p, .55, 1.3) / size);
  s = pow(clamp(s + (fbm(p * 1.7) - .5) * .55 * step(.02, s), 0., 1.), vec4(3.));
  return s / max(dot(s, vec4(1.)), 1e-3);
}
/** A photograph laid twice at different angles, so that it never visibly repeats. */
vec3 spread(sampler2D photo, vec2 p, float cells) {
  vec2 u = p / cells;
  return mix(texture2D(photo, u).rgb, texture2D(photo, mat2(.8, .6, -.6, .8) * u + .37).rgb, smoothstep(.35, .65, noise(p * .13)));
}
/** How far the ground has drunk from a pond: 0 is dry, 1 is at the edge of the water. */
float soakedAt(vec2 p) { return smoothstep(.04, .44, texture2D(traits, bent(p, .7, .7) / size).x); }
/** Depth under the water, as shaped in ground.ts; negative on the banks. */
float depthAt(vec2 p) { return smoothstep(.3, .85, texture2D(traits, p / size).x) * ${POND.depth.toFixed(2)} - ${POND.shore.toFixed(2)}; }
vec3 colourAt(vec2 p) {
  vec4 s = sharesAt(p);
  float covered = texture2D(traits, bent(p, .4, 1.) / size).y;
  vec3 bare = spread(earth, p, 26.) * vec3(2.5, 2.12, 1.7);
  vec3 dead = mix(spread(litter, p, 19.), spread(needles, p, 23.), .6);
  // Litter is held back in colour, so that food and trails keep the bright ones for themselves.
  dead = mix(vec3(dot(dead, vec3(.3, .6, .1))), dead, .72) * vec3(1.5, 1.27, 1.02);
  vec3 green = spread(moss, p, 21.) * vec3(1.12, 1.25, .74);
  vec3 c = bare * s.x + dead * (s.y + s.w) + green * s.z;
  c = mix(c, spread(moss, p, 15.) * vec3(.85, 1., .55), smoothstep(.54, .74, fbm(p * .35 + 9.)) * .5 * (1. - s.x));
  c = mix(c, spread(earth, p, 9.) * vec3(3., 2.35, 1.65), smoothstep(5., 2., distance(p, nest) + fbm(p * 2.) * 2. - 1.));
  // Wet earth is darker and warmer; under the water lie sand and small stones, with mud where it is deep.
  c *= mix(vec3(1.), vec3(.5, .45, .39), soakedAt(p));
  float depth = depthAt(p);
  vec3 bottom = mix(spread(earth, p, 11.) * vec3(1.75, 1.5, 1.08), spread(litter, p, 14.) * vec3(.8, .78, .5), smoothstep(.45, .75, fbm(p * .9 + 21.)) * .7);
  c = mix(c, bottom, smoothstep(-.05, .2, depth) * .85);
  return c * mix(1.12, .8, smoothstep(.2, .8, covered)) * (.86 + .28 * fbm(p * .12));
}
float reliefAt(vec2 p) {
  vec4 s = sharesAt(p);
  float photo = spread(earthRelief, p, 26.).r * s.x * .7 + spread(litterRelief, p, 19.).r * (s.y + s.w) * 1.3 + spread(mossRelief, p, 21.).r * s.z;
  return .5 * photo + .05 * fbm(p * 5.);
}`;

/**
 * The ground is painted once per map, at high resolution; drawing it afterwards costs next to nothing.
 * The fourth channel of the colour says how dry the ground is.
 */
export function paintGround(renderer: THREE.WebGLRenderer, ground: Ground, assets: Assets) {
  const { map } = ground;
  const { earth, litter, moss, needles, earthRelief, litterRelief, mossRelief } = assets.ground;
  const kinds = fieldTexture([Terrain.earth, Terrain.litter, Terrain.grass, Terrain.root].map(ground.share), map.size);
  // Stone counts as litter underneath: the rocks standing there hide it.
  const traits = fieldTexture([ground.share(Terrain.water), blurred(map.cover, map.size, 1)], map.size);
  const inputs = { kinds, traits, earth, litter, moss, needles, earthRelief, litterRelief, mossRelief };
  const uniforms: Record<string, THREE.IUniform> = {
    size: { value: map.size },
    nest: { value: new THREE.Vector2(ground.nest.x, ground.nest.z).addScalar(map.size / 2) },
  };
  for (const [name, value] of Object.entries(inputs)) uniforms[name] = { value };

  const colour = paint(renderer, uniforms, 'gl_FragColor = vec4(clamp(colourAt(p), 0., 1.), 1. - soakedAt(p));', THREE.SRGBColorSpace);
  const relief = paint(
    renderer,
    uniforms,
    `float e = .03, h = reliefAt(p);
     vec3 n = normalize(vec3(h - reliefAt(p + vec2(e, 0.)), h - reliefAt(p + vec2(0., e)), e));
     gl_FragColor = vec4(n * .5 + .5, 1.);`,
    THREE.NoColorSpace,
  );
  kinds.dispose();
  traits.dispose();
  return {
    colour: colour.texture,
    relief: relief.texture,
    dispose(): void {
      colour.dispose();
      relief.dispose();
    },
  };
}

function paint(
  renderer: THREE.WebGLRenderer,
  uniforms: Record<string, THREE.IUniform>,
  body: string,
  colorSpace: THREE.ColorSpace,
): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(PIXELS, PIXELS, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    colorSpace,
    depthBuffer: false,
  });
  target.texture.anisotropy = 8;
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `${PAINT}\nvoid main() { vec2 p = vUv * size; ${body} }`,
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  sheet.frustumCulled = false;
  renderer.setRenderTarget(target);
  renderer.render(sheet, new THREE.Camera());
  renderer.setRenderTarget(null);
  sheet.geometry.dispose();
  material.dispose();
  return target;
}

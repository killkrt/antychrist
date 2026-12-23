import * as THREE from 'three';
import type { Daylight } from './daylight.ts';

/** The blurred copy is this many times smaller than the picture: soft edges and glow need no detail. */
const SHRINK = 4;

/** Takes the picture: light into colour, soft focus at the top and bottom, a little glow, darker corners. */
export function createLens(renderer: THREE.WebGLRenderer, light: Daylight) {
  // Bright colours in half the memory of the usual format: at this size, memory is what takes time.
  const film = { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type };
  const sharp = new THREE.WebGLRenderTarget(1, 1, { ...film, samples: 4, stencilBuffer: true });
  const small = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { ...film, depthBuffer: false }));
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  sheet.frustumCulled = false;
  const viewer = new THREE.Camera();
  const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const step = new THREE.Vector2();
  const blur = new THREE.ShaderMaterial({
    uniforms: { picture: { value: null }, pixel: { value: step } },
    vertexShader,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D picture; uniform vec2 pixel;
      void main() {
        vec3 sum = texture2D(picture, vUv).rgb * .1964;
        sum += (texture2D(picture, vUv + pixel * 1.41).rgb + texture2D(picture, vUv - pixel * 1.41).rgb) * .2969;
        sum += (texture2D(picture, vUv + pixel * 3.29).rgb + texture2D(picture, vUv - pixel * 3.29).rgb) * .0945;
        sum += (texture2D(picture, vUv + pixel * 5.18).rgb + texture2D(picture, vUv - pixel * 5.18).rgb) * .0104;
        gl_FragColor = vec4(min(sum, vec3(12.)), 1.);
      }`,
  });
  const softness = { value: 1 };
  const develop = new THREE.ShaderMaterial({
    uniforms: { sharp: { value: sharp.texture }, soft: { value: small[0].texture }, tint: { value: light.tint }, softness },
    vertexShader,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D sharp, soft; uniform vec3 tint; uniform float softness;
      void main() {
        vec3 c = texture2D(sharp, vUv).rgb, s = texture2D(soft, vUv).rgb;
        c = mix(c, s, smoothstep(.3, .52, abs(vUv.y - .48)) * .85 * softness);
        c += max(s - .9, 0.) * .16;
        c *= tint;
        c *= 1. - .34 * smoothstep(.3, .9, length((vUv - .5) * vec2(1.1, 1.)) * 1.15);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const pass = (material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) => {
    sheet.material = material;
    renderer.setRenderTarget(target);
    renderer.render(sheet, viewer);
  };
  return {
    /** Whether the top and bottom of the picture go out of focus. */
    setSoftness(on: boolean): void {
      softness.value = on ? 1 : 0;
    },
    resize(width: number, height: number): void {
      sharp.setSize(width, height);
      for (const target of small) target.setSize(Math.ceil(width / SHRINK), Math.ceil(height / SHRINK));
    },
    take(scene: THREE.Scene, camera: THREE.Camera): void {
      renderer.setRenderTarget(sharp);
      renderer.render(scene, camera);
      blur.uniforms.picture.value = sharp.texture;
      step.set(1 / small[1].width, 0);
      pass(blur, small[1]);
      blur.uniforms.picture.value = small[1].texture;
      step.set(0, 1 / small[0].height);
      pass(blur, small[0]);
      renderer.toneMappingExposure = light.exposure;
      pass(develop, null);
    },
  };
}

import * as THREE from 'three';

/** Values per cell, blurred so that they can be read anywhere. */
export function blurred(values: ArrayLike<number>, size: number, reach: number, passes = 1): Float32Array {
  let current = Float32Array.from(values);
  for (let pass = 0; pass < passes; pass++) {
    for (const stride of [1, size]) {
      const next = new Float32Array(current.length);
      for (let i = 0; i < current.length; i++) {
        const at = stride === 1 ? i % size : Math.floor(i / size);
        let sum = 0;
        for (let d = -reach; d <= reach; d++) sum += current[i + (Math.min(size - 1, Math.max(0, at + d)) - at) * stride];
        next[i] = sum / (reach * 2 + 1);
      }
      current = next;
    }
  }
  return current;
}

/** Value between the cells; `column` and `line` are in cells from the corner of the map. */
export function readField(field: ArrayLike<number>, size: number, column: number, line: number): number {
  const x = THREE.MathUtils.clamp(column - 0.5, 0, size - 1.001);
  const y = THREE.MathUtils.clamp(line - 0.5, 0, size - 1.001);
  const left = Math.floor(x);
  const top = Math.floor(y);
  const u = x - left;
  const v = y - top;
  const i = top * size + left;
  return (
    (field[i] * (1 - u) + field[i + 1] * u) * (1 - v) + (field[i + size] * (1 - u) + field[i + size + 1] * u) * v
  );
}

/** Up to four fields in [0, 1] as one texture that covers the map. */
export function fieldTexture(fields: ArrayLike<number>[], size: number): THREE.DataTexture {
  const pixels = new Uint8Array(size * size * 4);
  fields.forEach((field, channel) => {
    for (let i = 0; i < size * size; i++) pixels[i * 4 + channel] = 255 * THREE.MathUtils.clamp(field[i], 0, 1);
  });
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

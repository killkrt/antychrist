import * as THREE from 'three';

/** Frees what a branch of the scene holds on the graphics card. Shared models are simply sent again when next used. */
export function release(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (part instanceof THREE.InstancedMesh) part.dispose();
    if (!(part instanceof THREE.Mesh)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat() as THREE.Material[]) material.dispose();
    part.customDepthMaterial?.dispose();
  });
}

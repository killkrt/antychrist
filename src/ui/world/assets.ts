import * as THREE from 'three';
import type { TreeKind } from '../../sim/map.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** One plant or stone, ready to be repeated. */
export interface Model {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

export interface Assets {
  ferns: Model[];
  sorrels: Model[];
  celandines: Model[];
  rocks: Model[];
  trees: Record<TreeKind, { bark: THREE.Texture; relief: THREE.Texture }>;
  ground: Record<'earth' | 'litter' | 'moss' | 'needles' | 'bark' | 'earthRelief' | 'litterRelief' | 'mossRelief', THREE.Texture>;
}

const FOLDER = `${import.meta.env.BASE_URL}assets/`;

/** Everything made by others (see public/assets/CREDITS.md). Loaded once, shared by every game. */
export async function loadAssets(): Promise<Assets> {
  const trunks = Promise.all([loadBark('pine'), loadBark('cherry'), loadBark('oak')]);
  const [ferns, sorrels, celandines, rocks, earth, litter, moss, needles, bark, earthRelief, litterRelief, mossRelief] =
    await Promise.all([
      loadModels('fern_02'),
      loadModels('shrub_sorrel_01'),
      loadModels('celandine_01'),
      loadModels('rock_moss_set_02'),
      loadTexture('ground/earth', true),
      loadTexture('ground/litter', true),
      loadTexture('ground/moss', true),
      loadTexture('ground/needles', true),
      loadTexture('ground/bark', true),
      loadTexture('ground/earth-relief', false),
      loadTexture('ground/litter-relief', false),
      loadTexture('ground/moss-relief', false),
    ]);
  for (const { material } of [...ferns, ...sorrels, ...celandines]) {
    // Cut-out leaves instead of see-through ones: they need no sorting and cast true shadows.
    Object.assign(material, { transparent: false, alphaTest: 0.45, depthWrite: true, side: THREE.DoubleSide });
  }
  rocks.forEach(seatRock);
  const [pine, cherry, oak] = await trunks;
  return {
    ferns,
    sorrels,
    celandines,
    rocks,
    trees: { pine, cherry, oak },
    ground: { earth, litter, moss, needles, bark, earthRelief, litterRelief, mossRelief },
  };
}

async function loadModels(name: string): Promise<Model[]> {
  const { scene } = await new GLTFLoader().loadAsync(`${FOLDER}models/${name}.glb`);
  const models: Model[] = [];
  scene.traverse((part) => {
    if (part instanceof THREE.Mesh) models.push({ geometry: part.geometry, material: part.material });
  });
  return models;
}

async function loadBark(kind: TreeKind) {
  const [bark, relief] = await Promise.all([loadTexture(`trees/${kind}`, true), loadTexture(`trees/${kind}-relief`, false)]);
  return { bark, relief };
}

async function loadTexture(name: string, colour: boolean): Promise<THREE.Texture> {
  const texture = await new THREE.TextureLoader().loadAsync(`${FOLDER}${name}.jpg`);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Brings a rock to a radius of 1, sunk a little into the ground. */
function seatRock({ geometry, material }: Model): void {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const size = max.clone().sub(min);
  geometry
    .translate(-(min.x + max.x) / 2, -min.y - size.y * 0.22, -(min.z + max.z) / 2)
    .scale(2 / size.x, 1.35 / size.y, 2 / size.z);
  geometry.computeBoundingSphere();
  material.color.setRGB(2.5, 2.35, 2.1);
}

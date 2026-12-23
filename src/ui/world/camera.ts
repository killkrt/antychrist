import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';

/** Default look: tilted, close enough to tell single ants apart. */
const START = { distance: 60, tilt: 47 };
/** Behind a menu the view turns slowly by itself, in radians per second. */
const IDLE_TURN = 0.02;
/** Share of the way to a place made in a second. */
const GLIDE = 7;
/** The furthest view takes in the whole map: `furthest` is for each cell of its side. */
const LIMITS = { nearest: 14, furthest: 1.72, tilt: [12, 70] };
/** Per second, for the keys: share of the distance, radians, and zoom factor. */
const KEY_PACE = { pan: 0.7, turn: 1.6, zoom: 2.2 };
const MOVES: Record<string, 'left' | 'right' | 'up' | 'down' | 'turnLeft' | 'turnRight' | 'in' | 'out'> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  KeyA: 'left',
  KeyD: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyQ: 'turnLeft',
  KeyE: 'turnRight',
  Equal: 'in',
  BracketRight: 'in',
  NumpadAdd: 'in',
  Minus: 'out',
  Slash: 'out',
  NumpadSubtract: 'out',
};
const UP = new THREE.Vector3(0, 1, 0);

/** Drag to move, right-drag to turn and tilt, wheel to zoom; the same with the keys. */
export function createCamera(canvas: HTMLCanvasElement) {
  let mapSize = 0;
  const home = new THREE.Vector3();
  let idle = false;
  let dragging = false;
  /** Where the view is on its way to; null when it stays put. */
  let going: THREE.Vector3 | null = null;
  const camera = new THREE.PerspectiveCamera(35, 1, 1, 700);
  const controls = new MapControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.zoomToCursor = true;
  controls.minDistance = LIMITS.nearest;
  [controls.minPolarAngle, controls.maxPolarAngle] = LIMITS.tilt.map(THREE.MathUtils.degToRad);

  controls.addEventListener('start', () => {
    dragging = true;
    going = null;
  });
  canvas.addEventListener('wheel', () => (going = null), { passive: true });
  controls.addEventListener('end', () => (dragging = false));

  const held = new Set<string>();
  addEventListener('keydown', (event) => {
    if (idle || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === 'KeyC') recentre();
    if (event.code in MOVES) {
      held.add(event.code);
      event.preventDefault();
    }
  });
  addEventListener('keyup', (event) => held.delete(event.code));
  // macOS sends no keyup while Cmd is down, and none at all to a page that lost the focus.
  addEventListener('blur', () => held.clear());

  function recentre(): void {
    going = null;
    const tilt = THREE.MathUtils.degToRad(START.tilt);
    controls.target.copy(home);
    camera.position.copy(home).add(new THREE.Vector3(0, Math.cos(tilt), Math.sin(tilt)).multiplyScalar(START.distance));
    controls.update();
  }

  function shift(by: THREE.Vector3): void {
    controls.target.add(by);
    camera.position.add(by);
  }

  function turn(angle: number): void {
    camera.position.sub(controls.target).applyAxisAngle(UP, angle).add(controls.target);
  }

  function followKeys(seconds: number): void {
    going = null;
    const move = { left: 0, right: 0, up: 0, down: 0, turnLeft: 0, turnRight: 0, in: 0, out: 0 };
    for (const code of held) move[MOVES[code]] = 1;
    const offset = camera.position.clone().sub(controls.target);
    const step = offset.length() * KEY_PACE.pan * seconds;
    const forward = new THREE.Vector3(-offset.x, 0, -offset.z).normalize();
    const right = forward.clone().cross(UP);
    shift(
      forward
        .multiplyScalar((move.up - move.down) * step)
        .add(right.multiplyScalar((move.right - move.left) * step)),
    );
    offset
      .applyAxisAngle(UP, (move.turnRight - move.turnLeft) * KEY_PACE.turn * seconds)
      .multiplyScalar(KEY_PACE.zoom ** ((move.out - move.in) * seconds));
    camera.position.copy(controls.target).add(offset);
  }

  return {
    camera,
    recentre,
    /** Glides over a place, without turning or changing distance. */
    goTo(place: THREE.Vector3): void {
      going = place.clone();
    },
    /** The hand is moving the view, not pointing at something. */
    get dragging(): boolean {
      return dragging;
    },
    /** Width of a cell on the page, in the middle of the view. */
    pixelsPerCell: () =>
      canvas.clientHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(controls.target)),
    /** Another map, another nest. */
    goHome(nest: THREE.Vector3, size: number): void {
      mapSize = size;
      controls.maxDistance = size * LIMITS.furthest;
      home.copy(nest);
      recentre();
    },
    /** While a menu is open the player's hands are elsewhere. */
    setIdle(on: boolean): void {
      idle = on;
      controls.enabled = !on;
      held.clear();
    },
    /** With a brush in hand the left button paints, and the middle one moves the view. */
    setPainting(on: boolean): void {
      controls.mouseButtons = { LEFT: on ? null : THREE.MOUSE.PAN, MIDDLE: on ? THREE.MOUSE.PAN : THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    },
    update(seconds: number): void {
      if (idle) turn(IDLE_TURN * seconds);
      if (held.size > 0) followKeys(seconds);
      if (going) {
        const way = going.clone().sub(controls.target);
        if (way.length() < 0.1) going = null;
        else shift(way.multiplyScalar(Math.min(1, seconds * GLIDE)));
      }
      controls.update();
      // The point looked at never leaves the map, so the map cannot be lost.
      const edge = mapSize / 2;
      const { x, z } = controls.target;
      shift(new THREE.Vector3(THREE.MathUtils.clamp(x, -edge, edge) - x, 0, THREE.MathUtils.clamp(z, -edge, edge) - z));
    },
  };
}

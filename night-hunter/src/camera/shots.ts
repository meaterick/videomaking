import { perfAt } from "../character/performance";
import { clamp, easeInOut, easeOut, invLerp, lerp, lerp3, noise1, smoothstep, V3 } from "../lib/anim";
import { EV, shotAt, ShotId } from "../timeline";
import { HERO_WINDOW } from "../world/Exterior";
import { CAM_HIDDEN, HINGE, NOTE_LOCAL } from "../world/layout";

export type Cam = { shot: ShotId; pos: V3; target: V3; up: V3; fov: number };


/** Tripod / shoulder sway: slow, small rotations expressed as a target offset (metres at the target). */
const sway = (t: number, seed: number, amp: number): V3 => [noise1(t * 0.37, seed) * amp, noise1(t * 0.31, seed + 7) * amp * 0.6, noise1(t * 0.29, seed + 13) * amp * 0.5];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Average of the head position over a window (a camera operator frames the average, not every wobble). */
const headAvg = (t0: number, t1: number): V3 => {
  const n = 12;
  const s: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const h = perfAt(lerp(t0, t1, i / (n - 1))).head;
    s[0] += h[0] / n;
    s[1] += h[1] / n;
    s[2] += h[2] / n;
  }
  return s;
};
const memo = <T>(f: () => T) => {
  let v: T | undefined;
  return () => (v ??= f());
};
const SCREAM_HEAD = memo(() => headAvg(24.5, 26.5));
const NOTE_HEAD = memo(() => headAvg(35.8, 37.4));
const EAT_HEAD = memo(() => headAvg(60.6, 63.3));
const CAUGHT_HEAD = memo(() => headAvg(66.2, 68.8));
/** Head position low-passed over +-w seconds (an operator panning smoothly after him). */
const headSmooth = (t: number, w: number): V3 => headAvg(t - w, t + w);

const NOTE_W: V3 = [HINGE[0] + NOTE_LOCAL.x, NOTE_LOCAL.y, HINGE[2] + 0.0135];

export function cameraAt(t: number): Cam {
  const shot = shotAt(t).id;
  const up: V3 = [0, 1, 0];
  let pos: V3;
  let target: V3;
  let fov: number;
  switch (shot) {
    case "exterior": {
      // establishing shot over the complex, then a slow push towards one dark window
      const w = HERO_WINDOW;
      const k = easeInOut(invLerp(2.4, 9.1, t));
      pos = lerp3([14, 9, 70], [w[0] + 1.5, w[1] + 1.2, w[2] + 15], k);
      target = lerp3([-1, 19, 0], w, easeInOut(invLerp(1.0, 8.6, t)));
      target = add(target, sway(t, 1, 0.25));
      fov = lerp(44, 34, k);
      break;
    }
    case "irDoor":
      // infrared trail camera on a low tripod, aimed at the bedroom door
      pos = [-2.05, 0.92, -0.35];
      target = add([-3.55, 1.06, -2.5], sway(t, 2, 0.01));
      fov = 50;
      break;
    case "noteInsert": {
      const k = easeOut(invLerp(15.2, 17.9, t));
      pos = lerp3([2.8, 1.46, -1.36], [2.86, 1.48, -1.5], k);
      target = add(NOTE_W, sway(t, 3, 0.004));
      fov = lerp(26, 22, k);
      break;
    }
    case "sneakSide": {
      // long-lens tracking shot alongside the creeping hunter
      const x = lerp(-2.9, -0.55, invLerp(17.9, 23.5, t));
      pos = [x + 0.2, 1.02, 1.02];
      target = add([x + 0.42, 0.95, -1.6], sway(t, 4, 0.02));
      fov = 50;
      break;
    }
    case "legoInsert": {
      const k = invLerp(23.5, 24.5, t);
      pos = lerp3([0.44, 0.075, -1.17], [0.38, 0.07, -1.21], k);
      target = [0.0, 0.035, -1.49];
      fov = 30;
      break;
    }
    case "screamFace": {
      const h = SCREAM_HEAD();
      const k = easeInOut(invLerp(26.6, 28.6, t));
      pos = lerp3([h[0] + 1.15, h[1] + 0.1, h[2] - 0.5], [h[0] + 0.98, h[1] + 0.08, h[2] - 0.42], k);
      target = add([h[0], h[1] - 0.05, h[2]], sway(t, 5, 0.006));
      fov = 37;
      break;
    }
    case "bedroomDoor": {
      // the herd, still asleep
      const k = invLerp(28.6, 30.2, t);
      pos = lerp3([-3.66, 1.22, -1.45], [-3.67, 1.2, -1.62], k);
      target = add([-3.7, 0.68, -4.9], sway(t, 6, 0.01));
      fov = 46;
      break;
    }
    case "reliefSide": {
      const k = smoothstep(31.0, 32.7, t);
      pos = [1.5, 1.32, -0.42];
      target = add([lerp(0.0, 1.05, k), 1.2, -1.6], sway(t, 7, 0.015));
      fov = 42;
      break;
    }
    case "kitchenWide": {
      const k = smoothstep(32.6, 35.6, t);
      pos = [-0.15, 1.6, 1.35];
      target = add([lerp(2.05, 2.75, k), 1.0, -1.75], sway(t, 8, 0.02));
      fov = 50;
      break;
    }
    case "noteFlip": {
      const h = NOTE_HEAD();
      // profile two-shot: his face and the note he is about to turn over
      pos = [3.92, 1.56, -1.42];
      target = add(lerp3(h, NOTE_W, 0.5), sway(t, 9, 0.006));
      fov = 36;
      break;
    }
    case "fridgePov":
      // camera on a shelf inside the fridge, looking out
      // low on the shelf behind the chicken: the prey's point of view
      pos = [3.22, 1.3, -2.62];
      target = add([3.1, 1.4, -1.8], sway(t, 10, 0.004));
      fov = 58;
      break;
    case "fridgeSide": {
      // wide from the dining area: his silhouette in the fridge glow, slowly pushing in
      const k = easeInOut(invLerp(43.9, 50.0, t));
      pos = lerp3([1.7, 1.32, -0.3], [1.92, 1.36, -0.62], k);
      target = add([3.15, 1.22, -1.95], sway(t, 11, 0.012));
      fov = 42;
      break;
    }
    case "fridgePov2":
      pos = [3.34, 1.27, -2.62];
      target = add([3.06, 1.42, -1.8], sway(t, 12, 0.004));
      fov = 56;
      break;
    case "ponder": {
      // the door is shut; close on his face from the hinge side while he thinks it over
      const h = headSmooth(t, 0.35);
      const f = perfAt(t).headFwd;
      pos = [3.55, 1.55, -1.82];
      target = add([h[0] + f[0] * 0.08, h[1] - 0.07, h[2] + f[2] * 0.08], sway(t, 19, 0.006));
      fov = 50;
      break;
    }
    case "grabInsert":
      // down among the food: the salad is shoved towards the lens, a drumstick disappears
      pos = [3.12, 1.16, -2.62];
      target = add([3.06, 1.3, -1.95], sway(t, 18, 0.003));
      fov = 56;
      break;
    case "eatSide": {
      const h = EAT_HEAD();
      pos = [2.62, 1.48, -0.15];
      target = add([h[0], h[1] - 0.06, h[2]], sway(t, 13, 0.01));
      fov = 36;
      break;
    }
    case "hiddenCam": {
      // telephoto from behind the plant; a crash zoom when he spots the lens
      const h = CAUGHT_HEAD();
      const zoom = smoothstep(EV.zoom, EV.zoom + 0.35, t);
      const settle = Math.sin(clamp((t - EV.zoom - 0.35) / 0.5) * Math.PI) * 0.06 * (t > EV.zoom + 0.35 ? 1 : 0);
      const back = easeInOut(invLerp(EV.offer, EV.offer + 1.6, t));
      pos = CAM_HIDDEN;
      const wide: V3 = [h[0] + 0.05, h[1] - 0.3, h[2]];
      const tight: V3 = [h[0], h[1] - 0.02, h[2]];
      const offerFrame: V3 = [h[0] - 0.12, h[1] - 0.12, h[2] + 0.2];
      target = lerp3(lerp3(wide, tight, zoom), offerFrame, back);
      const shake = 0.012 * smoothstep(EV.zoom, EV.zoom + 0.1, t) * Math.exp(-Math.max(0, t - EV.zoom) * 1.6) + 0.004;
      target = add(target, [noise1(t * 3.1, 14) * shake, noise1(t * 2.7, 15) * shake, 0]);
      target = add(target, sway(t, 16, 0.02));
      fov = lerp(lerp(15.5, 6.4, zoom) * (1 + settle), 9.5, back);
      break;
    }
    case "noteEnd": {
      const k = easeInOut(invLerp(74.4, 79.3, t));
      pos = lerp3([2.88, 1.53, -1.38], [2.92, 1.54, -1.48], k);
      target = add([NOTE_W[0], NOTE_W[1] + 0.035, NOTE_W[2]], sway(t, 17, 0.003));
      fov = 26;
      break;
    }
    default:
      pos = [0, 1.5, 2];
      target = [0, 1.2, 0];
      fov = 40;
  }
  return { shot, pos, target, up, fov };
}

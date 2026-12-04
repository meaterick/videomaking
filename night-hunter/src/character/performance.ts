import * as THREE from "three";
import { clamp, lerp, noise1, rng, smoothstep, V3 } from "../lib/anim";
import { bake, DynParams } from "../lib/dynamics";
import { DURATION_FRAMES, EV, FPS } from "../timeline";
import { BEDROOM_DOOR, CAM_HIDDEN as CAM, DOOR_W, HINGE, LEGO, NOTE_LOCAL } from "../world/layout";
import type { EyeStyle, Face, MouthShape } from "./face";
import type { Extras } from "./Guy";
import { aL, aR, armIK, at, Hand, legIK, lookAngles, Pose, pose, RIG, torsoFrames } from "./rig";

// =============================================================================
// Props driven by the story (also read by the set and the soundtrack)
// =============================================================================
const PI = Math.PI;
const ease = (x: number) => x * x * (3 - 2 * x);
const easeOut = (x: number) => 1 - (1 - x) * (1 - x) * (1 - x);
const u01 = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

/** Bedroom door: creaks open in small jerks. Radians (opens toward +z). */
export const bedDoorAngle = (t: number) => {
  const u = u01(t, EV.bedDoorOpen, EV.bedDoorOpen + 1.7);
  const p = ease(u) - 0.035 * Math.sin(u * PI * 6) * Math.sin(u * PI);
  return 1.15 * clamp(p, 0, 1);
};

export const OPEN = 1.75;
/** Fridge door angle: swings open with a little overshoot, slams shut with a tiny bounce. */
export const fridgeDoorAngle = (t: number) => {
  const swing = (a: number, dur: number) => {
    const u = u01(t, a, a + dur);
    return OPEN * (easeOut(u) + 0.05 * Math.sin(PI * clamp((u - 0.55) / 0.45)));
  };
  if (t < EV.open1) return 0;
  if (t < EV.close1) return swing(EV.open1, 0.85);
  if (t < EV.close1 + 0.5) {
    const u = u01(t, EV.close1, EV.close1 + 0.45);
    return OPEN * (1 - u * u);
  }
  if (t < EV.open2) {
    const k = t - (EV.close1 + 0.45);
    return Math.max(0, 0.05 * Math.sin(k * 18) * Math.exp(-k * 9));
  }
  if (t < 74.2) return swing(EV.open2, 0.65);
  return 0; // closed again by the epilogue
};

/** Fridge interior light 0..1 (switch closes a few degrees before the door does). */
export const fridgeLight = (t: number) => smoothstep(0.02, 0.09, fridgeDoorAngle(t));

/** World position of a point on the fridge door: dx along the door from the hinge (negative), y, dz out of the door. */
export const onDoor = (t: number, dx: number, y: number, dz = 0.05): THREE.Vector3 => {
  const a = fridgeDoorAngle(t);
  return new THREE.Vector3(HINGE[0] + dx * Math.cos(a) + dz * Math.sin(a), y, HINGE[2] - dx * Math.sin(a) + dz * Math.cos(a));
};
export const handlePos = (t: number) => onDoor(t, -DOOR_W + 0.06, 1.25, 0.06);

/** Sticky note flip about its top edge: 0 = text showing, PI = flipped up (blank back). */
export const noteFlip = (t: number) => {
  if (t < EV.noteFlip) return 0;
  if (t < EV.noteFall) return PI * ease(u01(t, EV.noteFlip, EV.noteFlip + 0.5));
  const u = u01(t, EV.noteFall, EV.noteFall + 0.6);
  const k = Math.max(0, t - (EV.noteFall + 0.6));
  return PI * (1 - u * u) + 0.25 * Math.sin(k * 11) * Math.exp(-k * 4) * (u >= 1 ? 1 : 0);
};
/** Bottom-centre of the note in world space (where his fingertip pushes it). */
export const noteEdge = (t: number) => {
  const a = noteFlip(t);
  const h = 0.085;
  const local = new THREE.Vector3(NOTE_LOCAL.x, NOTE_LOCAL.y + h / 2 - h * Math.cos(a), 0.012 + h * Math.sin(a));
  return onDoor(t, local.x, local.y, local.z);
};

export const SALAD_HOME = new THREE.Vector3(2.98, 1.13, -2.08);
/** The salad gets pushed back into the fridge, out of the way. */
export const saladPos = (t: number) => {
  const k = ease(u01(t, EV.salad + 0.4, EV.salad + 1.0));
  return SALAD_HOME.clone().add(new THREE.Vector3(-0.04 * k, 0, -0.2 * k));
};
export const CHICKEN_BOX = new THREE.Vector3(3.24, 1.1, -2.2);
export const drumstickInHand = (t: number) => t >= EV.grab + 0.5;

// =============================================================================
// Gait: explicit footsteps; the body is carried by the feet.
// =============================================================================
type XZ = [number, number];
type Swing = { t0: number; t1: number; to: XZ; lift: number; hover?: boolean; y?: number };
type Side = "L" | "R";

const START: Record<Side, XZ> = { L: [-3.52, -3.02], R: [-3.74, -3.02] };
const SW: Record<Side, Swing[]> = { L: [], R: [] };
const step = (side: Side, t0: number, dur: number, to: XZ, lift = 0.09, extra: Partial<Swing> = {}) =>
  SW[side].push({ t0, t1: t0 + dur, to, lift, ...extra });

// leaving the bedroom (IR shot), turning right towards the kitchen
step("R", EV.exit, 0.5, [-3.58, -2.62], 0.12);
step("L", EV.exit + 0.65, 0.5, [-3.4, -2.22], 0.12);
step("R", EV.exit + 1.3, 0.5, [-3.42, -1.84], 0.12);
step("L", EV.exit + 1.95, 0.5, [-3.12, -1.71], 0.12);
step("R", EV.exit + 2.6, 0.5, [-3.12, -1.49], 0.1);

// tiptoeing across the living room; the 8th step lands on the Lego
{
  let x = -3.12;
  for (let k = 0; k < 8; k++) {
    const side: Side = k % 2 === 0 ? "L" : "R";
    x += 0.39;
    step(side, EV.sneak + k * 0.8, 0.5, [x, side === "L" ? -1.71 : -1.49], 0.15, k === 7 ? { y: 0.03 } : {});
  }
}
// ...yanks the foot up and holds it there, then sets it down beside the brick
step("R", EV.lego + 0.06, EV.footDown + 0.55 - (EV.lego + 0.06), [-0.12, -1.47], 0.3, { hover: true });
// onwards to the fridge, turning to face it
step("L", EV.onward, 0.42, [0.3, -1.71], 0.13);
step("R", EV.onward + 0.58, 0.42, [0.74, -1.49], 0.13);
step("L", EV.onward + 1.16, 0.42, [1.18, -1.71], 0.13);
step("R", EV.onward + 1.74, 0.42, [1.62, -1.49], 0.13);
step("L", EV.onward + 2.32, 0.42, [2.03, -1.66], 0.12);
step("R", EV.onward + 2.9, 0.42, [2.4, -1.42], 0.11);
step("L", EV.onward + 3.48, 0.4, [2.613, -1.247], 0.08);
step("R", EV.onward + 4.0, 0.38, [2.83, -1.19], 0.06);
// steps in front of the open fridge
step("R", EV.stepIn1, 0.4, [3.17, -1.53], 0.06);
step("L", EV.stepIn1 + 0.45, 0.4, [2.94, -1.49], 0.06);
// steps back while closing the door, and in again after re-opening
step("L", EV.close1 - 0.05, 0.36, [2.62, -1.26], 0.05);
step("R", EV.close1 + 0.3, 0.36, [2.83, -1.2], 0.05);
step("R", EV.open2 + 0.55, 0.38, [3.17, -1.53], 0.06);
step("L", EV.open2 + 0.95, 0.38, [2.94, -1.49], 0.06);
// turns round with the drumstick to face the living room
step("L", EV.turn + 0.05, 0.36, [3.06, -1.36], 0.06);
step("R", EV.turn + 0.4, 0.36, [2.89, -1.5], 0.06);
step("L", EV.turn + 0.75, 0.36, [3.11, -1.49], 0.06);

const lerpXZ = (a: XZ, b: XZ, u: number): XZ => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];

type FootState = { x: number; y: number; z: number; air: number; swing: number; hold: number };

function footAt(side: Side, t: number): FootState {
  let pos: XZ = START[side];
  let y = 0;
  for (const s of SW[side]) {
    if (t >= s.t1) {
      pos = s.to;
      y = s.y ?? 0;
      continue;
    }
    if (t < s.t0) break;
    const u = (t - s.t0) / (s.t1 - s.t0);
    if (s.hover) {
      const dur = s.t1 - s.t0;
      const up = ease(clamp((t - s.t0) / 0.16));
      const down = ease(clamp((s.t1 - t) / 0.55));
      const h = s.lift * Math.min(up, down);
      const p = lerpXZ(pos, s.to, ease(clamp((t - (s.t1 - 0.55)) / 0.55)));
      const tremble = 0.012 * noise1(t * 14, 3) * Math.min(up, down);
      return { x: p[0] - 0.1 * Math.min(up, down), y: lerp(y, s.y ?? 0, 1 - down) + h, z: p[1] + tremble, air: Math.min(up, down), swing: dur, hold: Math.min(up, down) };
    }
    const k = ease(u);
    const p = lerpXZ(pos, s.to, k);
    const h = s.lift * Math.pow(Math.sin(PI * u), 0.85) + lerp(y, s.y ?? 0, k);
    return { x: p[0], y: h, z: p[1], air: Math.sin(PI * u), swing: s.t1 - s.t0, hold: 0 };
  }
  return { x: pos[0], y, z: pos[1], air: 0, swing: 0, hold: 0 };
}

/** Heading targets (yaw, radians; 0 faces +z). Smoothed by dynamics below. */
const HEADING: [number, number][] = [
  [0, 0],
  [EV.exit + 1.0, 0],
  [EV.exit + 2.4, PI / 2],
  [EV.onward + 1.9, PI / 2],
  [EV.onward + 3.6, PI - 0.25],
  [EV.stepIn1, PI - 0.25],
  [EV.stepIn1 + 0.7, PI],
  [EV.close1 - 0.1, PI],
  [EV.close1 + 0.6, PI - 0.25],
  [EV.open2 + 0.5, PI - 0.25],
  [EV.open2 + 1.2, PI],
  [EV.turn, PI],
  [EV.turn + 1.1, 2 * PI - 0.05],
];

const headingRaw = (t: number) => {
  let i = 0;
  while (i + 1 < HEADING.length && HEADING[i + 1][0] <= t) i++;
  if (i + 1 >= HEADING.length) return HEADING[i][1];
  const [t0, h0] = HEADING[i];
  const [t1, h1] = HEADING[i + 1];
  return lerp(h0, h1, ease(clamp((t - t0) / (t1 - t0))));
};

/** Planted-toe angle: tiptoe while sneaking, flat otherwise. */
const tiptoe = (t: number) =>
  smoothstep(EV.exit - 0.3, EV.exit + 0.2, t) * (1 - smoothstep(EV.lego + 0.05, EV.lego + 0.4, t)) +
  smoothstep(EV.onward - 0.3, EV.onward + 0.2, t) * (1 - smoothstep(EV.arrive + 1.6, EV.arrive + 2.6, t));

/** Knees bent while creeping. */
const crouch = (t: number) =>
  0.06 * (smoothstep(EV.exit - 0.5, EV.exit + 0.5, t) * (1 - smoothstep(EV.lego, EV.lego + 0.2, t)) + smoothstep(EV.onward - 0.4, EV.onward + 0.3, t) * (1 - smoothstep(EV.arrive + 1.5, EV.arrive + 2.6, t))) +
  0.05 * smoothstep(EV.peek - 0.4, EV.peek + 0.4, t) * (1 - smoothstep(EV.exit - 0.3, EV.exit, t));

// =============================================================================
// Key poses (torso + arms). Legs are always solved by IK from the footsteps.
// =============================================================================
const RELAX = pose({ lean: [0.02, 0, 0], spine: [0.03, 0, 0], armL: aL(0.05, 0.13), elbowL: 0.28, armR: aR(0.05, 0.13), elbowR: 0.28 });
const PEEK = pose({
  lean: [0.24, 0, -0.1],
  spine: [0.1, 0, -0.06],
  chest: [0.06, 0, 0],
  neck: [-0.18, 0, 0.12],
  armL: aL(0.9, 0.35, 0.2),
  elbowL: 1.3,
  armR: aR(0.45, 0.25),
  elbowR: 1.2,
  handL: "grip",
  handR: "paw",
});
const SNEAK = pose({
  lean: [0.2, 0, 0],
  spine: [0.1, 0, 0],
  chest: [0.1, 0, 0],
  neck: [-0.34, 0, 0],
  armL: aL(1.0, 0.42, 0.35),
  elbowL: 2.0,
  wristL: [0.95, 0, 0],
  armR: aR(1.0, 0.42, 0.35),
  elbowR: 2.0,
  wristR: [0.95, 0, 0],
  handL: "paw",
  handR: "paw",
});
const SCREAM = pose({
  lean: [-0.07, 0, 0.04],
  spine: [-0.2, 0, 0],
  chest: [-0.12, 0, 0],
  neck: [-0.2, 0, 0],
  armL: aL(0.55, 1.2),
  elbowL: 0.35,
  wristL: [-0.35, 0, 0],
  armR: aR(0.55, 1.2),
  elbowR: 0.35,
  wristR: [-0.35, 0, 0],
  handL: "open",
  handR: "open",
});
const HURT_LISTEN = pose({
  lean: [0.05, 0, 0.05],
  spine: [0.06, 0, 0],
  chest: [0.04, 0, 0],
  neck: [0.0, 0, 0],
  armL: aL(0.35, 0.85),
  elbowL: 0.55,
  armR: aR(0.35, 0.85),
  elbowR: 0.55,
  handL: "open",
  handR: "open",
});
const RELIEF = pose({
  lean: [0.1, 0, 0],
  spine: [0.14, 0, 0],
  chest: [0.14, 0, 0],
  neck: [0.3, 0, 0],
  armL: aL(0.05, 0.08),
  elbowL: 0.2,
  armR: aR(0.05, 0.08),
  elbowR: 0.2,
});
const AT_FRIDGE = pose({ lean: [0.05, 0, 0], spine: [0.05, 0, 0], chest: [0.02, 0, 0], neck: [0.1, 0, 0], armL: aL(0.08, 0.14), elbowL: 0.35, armR: aR(0.08, 0.14), elbowR: 0.35 });
const NOTE_LOOK = pose({ lean: [0.1, 0, 0], spine: [0.06, 0, 0], neck: [0.05, 0, 0.18], armL: aL(0.1, 0.12), elbowL: 0.4, armR: aR(0.2, 0.15), elbowR: 0.6, handR: "pinch" });
const REACH = pose({ lean: [0.14, 0, 0], spine: [0.08, 0, 0], chest: [0.04, 0, 0], neck: [0.05, 0, 0], armL: aL(0.1, 0.14), elbowL: 0.35, handR: "grip" });
const STARE = pose({ lean: [0.1, 0, 0], spine: [0.08, 0, 0], chest: [0.06, 0, 0], neck: [0.12, 0, 0], armL: aL(0.04, 0.1), elbowL: 0.22, handR: "grip" });
const FLINCH = pose({
  lean: [-0.08, 0, 0],
  spine: [-0.06, 0, 0],
  chest: [-0.1, 0, 0],
  neck: [-0.12, 0, 0],
  armL: aL(0.45, 0.5),
  elbowL: 1.1,
  armR: aR(0.45, 0.5),
  elbowR: 1.1,
  handL: "open",
  handR: "open",
});
const PONDER = pose({ lean: [0.02, 0, 0], spine: [0.0, 0, 0.03], chest: [0, 0, 0.03], neck: [-0.05, 0, 0.2], armR: aR(0.25, 0.2), elbowR: 1.2, handL: "fist" });
const LEAN_IN = pose({ lean: [0.13, 0, 0], spine: [0.09, 0, 0], chest: [0.05, 0, 0], neck: [0.0, 0, 0], armL: aL(0.15, 0.15), elbowL: 0.5, armR: aR(0.15, 0.15), elbowR: 0.5, handL: "open", handR: "grip" });
const EAT = pose({ lean: [0.0, 0, 0], spine: [0.02, 0, 0], chest: [0.0, 0, 0], neck: [0.06, 0, 0], armL: aL(0.12, 0.2), elbowL: 0.45, handR: "grip" });
const OFFER = pose({ lean: [0.07, 0, 0], spine: [0.05, 0, 0], chest: [0.02, 0, 0], neck: [0.02, 0, 0.12], armL: aL(0.15, 0.2), elbowL: 0.6, handR: "grip" });

type PoseKey = { t: number; p: Pose; fade: number };
const BODY: PoseKey[] = [
  { t: 0, p: RELAX, fade: 0 },
  { t: EV.peek - 0.3, p: PEEK, fade: 0.8 },
  { t: EV.exit - 0.2, p: SNEAK, fade: 0.7 },
  { t: EV.lego + 0.05, p: SCREAM, fade: 0.12 },
  { t: 26.7, p: HURT_LISTEN, fade: 1.2 },
  { t: EV.footDown - 0.1, p: SNEAK, fade: 0.6 },
  { t: EV.relief + 0.05, p: RELIEF, fade: 0.35 },
  { t: EV.onward - 0.1, p: SNEAK, fade: 0.5 },
  { t: EV.arrive + 2.2, p: AT_FRIDGE, fade: 0.8 },
  { t: EV.noteLook, p: NOTE_LOOK, fade: 0.6 },
  { t: EV.handle - 0.2, p: REACH, fade: 0.35 },
  { t: EV.stepIn1 + 0.1, p: AT_FRIDGE, fade: 0.5 },
  { t: EV.stepIn1 + 0.6, p: STARE, fade: 1.4 },
  { t: EV.flinch, p: FLINCH, fade: 0.1 },
  { t: EV.flinch + 0.45, p: AT_FRIDGE, fade: 0.45 },
  { t: EV.close1 + 0.9, p: PONDER, fade: 0.6 },
  { t: EV.open2 - 0.3, p: REACH, fade: 0.3 },
  { t: EV.leanIn, p: LEAN_IN, fade: 0.9 },
  { t: EV.turn - 0.1, p: AT_FRIDGE, fade: 0.5 },
  { t: EV.bite - 0.2, p: EAT, fade: 0.3 },
  { t: EV.offer - 0.1, p: OFFER, fade: 0.9 },
];

const VEC_FIELDS = ["lean", "pelvis", "spine", "chest", "neck", "armL", "wristL", "armR", "wristR"] as const;
const NUM_FIELDS = ["elbowL", "elbowR"] as const;

function poseToVec(p: Pose): number[] {
  const v: number[] = [];
  for (const k of VEC_FIELDS) v.push(...p[k]);
  for (const k of NUM_FIELDS) v.push(p[k]);
  return v;
}
function vecToPose(v: ArrayLike<number>, hands: [Hand, Hand]): Pose {
  const p = pose({});
  let i = 0;
  for (const k of VEC_FIELDS) {
    p[k] = [v[i], v[i + 1], v[i + 2]];
    i += 3;
  }
  for (const k of NUM_FIELDS) p[k] = v[i++];
  p.handL = hands[0];
  p.handR = hands[1];
  return p;
}

const keyBlend = <T>(keys: { t: number; fade: number }[], t: number, get: (i: number) => T, mix: (a: T, b: T, w: number) => T): T => {
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].t <= t) i++;
  const cur = get(i);
  if (i === 0 || keys[i].fade <= 0) return cur;
  const w = ease(clamp((t - keys[i].t) / keys[i].fade));
  return w >= 1 ? cur : mix(get(i - 1), cur, w);
};
const mixVec = (a: number[], b: number[], w: number) => a.map((x, i) => lerp(x, b[i], w));
const BODY_VECS = BODY.map((k) => poseToVec(k.p));
const bodyTarget = (t: number) => keyBlend(BODY, t, (i) => BODY_VECS[i], mixVec);
const handsAt = (t: number): [Hand, Hand] => {
  let i = 0;
  while (i + 1 < BODY.length && BODY[i + 1].t <= t) i++;
  return [BODY[i].p.handL, BODY[i].p.handR];
};

// Per-channel dynamics: the trunk is heavy and steady, the head and hands lag
// and overshoot a touch (follow-through).
const dyn = (f: number, zeta: number, r = 0): DynParams => ({ f, zeta, r });
const BODY_DYN: DynParams[] = [
  ...Array(3).fill(dyn(1.7, 0.95)), // lean
  ...Array(3).fill(dyn(1.9, 0.9)), // pelvis
  ...Array(3).fill(dyn(2.0, 0.8)), // spine
  ...Array(3).fill(dyn(2.2, 0.75)), // chest
  ...Array(3).fill(dyn(2.5, 0.7)), // neck
  ...Array(3).fill(dyn(2.3, 0.68)), // armL
  ...Array(3).fill(dyn(3.2, 0.55)), // wristL
  ...Array(3).fill(dyn(2.3, 0.68)), // armR
  ...Array(3).fill(dyn(3.2, 0.55)), // wristR
  dyn(2.7, 0.62), // elbowL
  dyn(2.7, 0.62), // elbowR
];

// =============================================================================
// Face
// =============================================================================
type FaceKey = { t: number; fade: number; f: Partial<Face> };
const F = (t: number, f: Partial<Face>, fade = 0.25): FaceKey => ({ t, f, fade });
const FACE_KEYS: FaceKey[] = [
  F(0, { eyeL: 0.7, eyeR: 0.7, mouth: "flat" }),
  F(EV.peek, { eyeL: 0.55, eyeR: 0.55, brow: -0.45, mouth: "smirk" }, 0.4),
  F(EV.lookR, { eyeL: 0.6, eyeR: 0.6, brow: -0.35, mouth: "flat" }),
  F(EV.exit, { eyeL: 0.62, eyeR: 0.62, brow: -0.3, mouth: "smirk" }),
  F(EV.lego + 0.08, { eyeStyle: "squeeze", mouth: "scream", open: 1, browTilt: 0.9, brow: -0.2, sweat: 1, blush: 0.4 }, 0.06),
  F(26.7, { eyeL: 1.3, eyeR: 1.3, pupil: 0.62, mouth: "wavy", open: 0.32, browTilt: 1, brow: 0.3, sweat: 1, blush: 0.2 }, 0.3),
  F(EV.snoreResume + 0.35, { eyeL: 0.45, eyeR: 0.45, mouth: "o", open: 0.42, browTilt: 0.45, brow: 0.1, sweat: 0.6 }, 0.5),
  F(EV.onward, { eyeL: 0.66, eyeR: 0.66, brow: -0.25, mouth: "smirk", sweat: 0.25 }, 0.5),
  F(EV.arrive + 1.6, { eyeL: 1.0, eyeR: 1.0, brow: 0.25, mouth: "smile" }, 0.5),
  F(EV.noteLook + 0.2, { eyeL: 0.9, eyeR: 0.9, browTilt: 0.55, mouth: "wavy", open: 0.08 }, 0.4),
  F(EV.noteFlip, { eyeL: 0.8, eyeR: 0.8, brow: -0.3, mouth: "smirk" }, 0.3),
  F(EV.open1 + 0.35, { eyeL: 1.3, eyeR: 1.3, pupil: 1.25, sparkle: 1, mouth: "o", open: 0.25, brow: 0.6, blush: 0.3 }, 0.35),
  F(EV.stepIn1 + 1.0, { eyeL: 1.12, eyeR: 1.12, pupil: 1.2, sparkle: 1, mouth: "o", open: 0.38, brow: 0.35, blush: 0.25 }, 1.2),
  F(EV.flinch, { eyeL: 1.45, eyeR: 1.45, pupil: 0.6, brow: 1, mouth: "o", open: 0.55 }, 0.06),
  F(EV.flinch + 0.5, { eyeL: 1.0, eyeR: 1.0, mouth: "flat" }, 0.4),
  F(EV.close1 + 1.0, { eyeL: 0.85, eyeR: 0.85, browTilt: 0.35, brow: 0.1, mouth: "wavy", open: 0.05 }, 0.5),
  F(EV.open2 + 0.3, { eyeL: 1.25, eyeR: 1.25, pupil: 1.2, sparkle: 1, mouth: "o", open: 0.2, brow: 0.5 }, 0.3),
  F(EV.leanIn + 0.6, { eyeL: 1.1, eyeR: 1.1, sparkle: 0.8, brow: 0.2, mouth: "flat" }, 0.5),
  F(EV.salad, { eyeL: 0.75, eyeR: 0.75, brow: -0.35, browTilt: -0.2, mouth: "wavy" }, 0.3),
  F(EV.grab, { eyeL: 1.35, eyeR: 1.35, pupil: 1.3, sparkle: 1, mouth: "grin", open: 0.25, brow: 0.8, blush: 0.5 }, 0.25),
  F(EV.bite + 0.1, { eyeStyle: "happy", mouth: "flat", open: 0.2, blush: 0.65 }, 0.1),
  F(EV.freeze, { eyeL: 1.32, eyeR: 1.32, pupil: 0.55, mouth: "o", open: 0.22, brow: 0.9, blush: 0 }, 0.08),
  F(EV.offer - 0.1, { eyeL: 1.0, eyeR: 1.0, pupil: 0.8, browTilt: 0.75, brow: 0.2, mouth: "smile", open: 0, blush: 0.55, sweat: 0.6 }, 0.6),
];
const FACE_NUM = ["eyeL", "eyeR", "pupil", "brow", "browTilt", "open", "blush", "sweat", "sparkle"] as const;
const FACE_BASE: Face = { eyeL: 1, eyeR: 1, eyeStyle: "normal", pupil: 1, look: [0, 0], brow: 0, browTilt: 0, mouth: "flat", open: 0, blush: 0, sweat: 0, glow: 0, sparkle: 0 };
const faceFull = FACE_KEYS.map((k) => ({ ...FACE_BASE, ...k.f }));
const faceVecs = faceFull.map((f) => FACE_NUM.map((k) => f[k] as number));
const faceTarget = (t: number) => keyBlend(FACE_KEYS, t, (i) => faceVecs[i], mixVec);
const faceDiscrete = (t: number): { eyeStyle: EyeStyle; mouth: MouthShape } => {
  let i = 0;
  while (i + 1 < FACE_KEYS.length && FACE_KEYS[i + 1].t <= t) i++;
  return { eyeStyle: faceFull[i].eyeStyle, mouth: faceFull[i].mouth };
};

/** Natural blinking: irregular intervals, the odd double blink, slow blinks on cue. */
const BLINKS: { t: number; dur: number }[] = (() => {
  const r = rng(77);
  const out: { t: number; dur: number }[] = [];
  let t = 0.6;
  while (t < 90) {
    out.push({ t, dur: 0.17 });
    if (r() < 0.18) out.push({ t: t + 0.32, dur: 0.15 });
    t += 2.2 + r() * 3.4;
  }
  out.push({ t: EV.slowBlink, dur: 0.75 }, { t: EV.freeze + 0.9, dur: 0.2 }, { t: 68.6, dur: 0.18 });
  return out
    .filter((b) => !(b.t > EV.freeze - 0.3 && b.t < EV.freeze + 0.85)) // eyes locked open when caught
    .filter((b) => !(b.t > EV.zoom - 0.4 && b.t < EV.zoom + 1.0))
    .sort((a, b) => a.t - b.t);
})();
const blinkAt = (t: number) => {
  let m = 1;
  for (const b of BLINKS) {
    if (t < b.t) break;
    if (t < b.t + b.dur) {
      const u = (t - b.t) / b.dur;
      m = Math.min(m, u < 0.35 ? 1 - u / 0.35 : u < 0.5 ? 0 : (u - 0.5) / 0.5);
    }
  }
  return m;
};

// =============================================================================
// Gaze: the eyes jump to a new target, the head follows more slowly.
// =============================================================================
const V = (x: number, y: number, z: number) => [x, y, z] as V3;
type GazeKey = { t: number; fade: number; p: V3 | ((t: number) => V3) };
const CAM_HIDDEN = V(...CAM);
const G = (t: number, p: GazeKey["p"], fade = 0.25): GazeKey => ({ t, p, fade });
const v3 = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];

const GAZE: GazeKey[] = [
  G(0, V(-3.6, 1.5, 0)),
  G(EV.peek, V(-2.2, 1.0, 0.4), 0.4),
  G(EV.lookR, V(-4.6, 1.2, -1.0), 0.15),
  G(EV.lookL + 1.2, V(1.5, 1.2, -1.6), 0.15),
  G(EV.exit + 0.6, V(-2.0, 0.6, -1.2), 0.5),
  G(EV.sneak, V(1.0, 0.7, -1.6), 0.5),
  G(20.6, V(-3.7, 1.3, -2.7), 0.18), // nervous glance back at the bedroom
  G(21.5, V(1.2, 0.6, -1.6), 0.25),
  G(26.6, V(-3.7, 1.3, -2.7), 0.35), // listening towards the bedroom
  G(EV.relief + 0.3, V(LEGO[0], 0.05, LEGO[2]), 0.4), // glares at the brick
  G(EV.onward + 0.2, V(3.25, 1.2, -1.95), 0.4),
  G(EV.noteLook, (t) => v3(noteEdge(t).add(new THREE.Vector3(0, 0.05, 0))), 0.3),
  G(EV.handle, (t) => v3(handlePos(t)), 0.25),
  G(EV.stepIn1, V(3.25, 1.25, -2.35), 0.5),
  G(EV.flinch, V(3.3, 1.9, -1.95), 0.08),
  G(EV.flinch + 0.5, V(3.2, 1.35, -1.93), 0.3),
  G(EV.close1 + 1.0, V(3.0, 1.85, -1.9), 0.6), // pondering: eyes up at the door
  G(EV.open2, V(3.25, 1.3, -2.35), 0.3),
  G(EV.salad - 0.2, (t) => v3(saladPos(t)), 0.3),
  G(EV.grab - 0.3, V(CHICKEN_BOX.x, CHICKEN_BOX.y, CHICKEN_BOX.z), 0.3),
  G(EV.grab + 0.8, (t) => {
    const h = headingRaw(t);
    return [3.03 + 0.38 * Math.sin(h), 1.3, -1.5 + 0.38 * Math.cos(h)];
  }, 0.3),
  G(EV.bite + 0.3, V(1.8, 1.5, 2.0), 0.6),
  G(EV.headToCam, CAM_HIDDEN, 1.0),
];
const EYE_GAZE: GazeKey[] = [...GAZE.filter((g) => g.t < EV.eyesToCam), G(EV.eyesToCam, CAM_HIDDEN, 0.12)];

const gazePoint = (keys: GazeKey[], t: number): V3 => {
  const val = (i: number) => {
    const p = keys[i].p;
    return typeof p === "function" ? p(t) : p;
  };
  return keyBlend(keys, t, val, (a, b, w) => [lerp(a[0], b[0], w), lerp(a[1], b[1], w), lerp(a[2], b[2], w)] as V3);
};

/** Small eye saccades while scanning the fridge shelves / idling. */
const saccade = (t: number): V3 => {
  const scanning = smoothstep(EV.stepIn1 + 0.8, EV.stepIn1 + 1.4, t) * (1 - smoothstep(EV.beep - 0.4, EV.beep, t)) + smoothstep(EV.leanIn, EV.leanIn + 0.4, t) * (1 - smoothstep(EV.salad - 0.6, EV.salad - 0.2, t));
  const k = Math.floor(t / 0.55);
  const r = rng(1000 + k);
  return [(r() - 0.5) * 0.5 * scanning, (r() - 0.5) * 0.35 * scanning, 0];
};

// =============================================================================
// Hands: IK reaches (world targets), blended over the key poses.
// =============================================================================
type Reach = { side: 1 | -1; t0: number; t1: number; fin: number; fout: number; target: (t: number, fr: { mouth: THREE.Vector3; chest: THREE.Matrix4; head: THREE.Matrix4 }) => THREE.Vector3 };
const doorEdge = (t: number) => {
  const a = bedDoorAngle(t);
  return new THREE.Vector3(BEDROOM_DOOR.x0 + 0.86 * Math.cos(a), 1.12, -2.7 + 0.86 * Math.sin(a) + 0.02);
};
const toward = (from: THREE.Vector3, to: THREE.Vector3, d: number) => from.clone().add(to.clone().sub(from).normalize().multiplyScalar(d));

const REACHES: Reach[] = [
  // fingers curled round the bedroom door edge while peeking
  { side: 1, t0: EV.peek - 0.35, t1: EV.exit + 0.1, fin: 0.45, fout: 0.4, target: (t) => doorEdge(t).add(new THREE.Vector3(-0.05, 0, -0.03)) },
  // wipes the sweat off his forehead
  {
    side: 1,
    t0: EV.relief + 0.35,
    t1: EV.relief + 1.15,
    fin: 0.25,
    fout: 0.3,
    target: (t, fr) => new THREE.Vector3(0.12 - 0.26 * ease(u01(t, EV.relief + 0.5, EV.relief + 0.95)), 0.17, 0.2).applyMatrix4(fr.head),
  },
  // flips the sticky note up with a fingertip
  { side: -1, t0: EV.noteFlip - 0.35, t1: EV.noteFlip + 0.8, fin: 0.3, fout: 0.35, target: (t) => noteEdge(t).add(new THREE.Vector3(0.0, -0.06, 0.05)) },
  // pulls the fridge door open by the handle, lets it swing
  { side: -1, t0: EV.handle - 0.15, t1: EV.open1 + 0.5, fin: 0.3, fout: 0.3, target: (t) => handlePos(t).add(new THREE.Vector3(0, -0.04, 0.05)) },
  // rests a hand on the open door, then pushes it shut
  { side: -1, t0: EV.stepIn1 + 0.6, t1: EV.close1 + 0.5, fin: 0.6, fout: 0.12, target: (t) => onDoor(t, -0.5, 1.2, -0.05) },
  // hand to chin, pondering
  { side: 1, t0: EV.close1 + 1.1, t1: EV.open2 - 0.35, fin: 0.4, fout: 0.3, target: (t, fr) => new THREE.Vector3(0.02, -0.24, 0.24).applyMatrix4(fr.head) },
  // opens it again
  { side: -1, t0: EV.open2 - 0.35, t1: EV.open2 + 0.35, fin: 0.3, fout: 0.3, target: (t) => handlePos(t).add(new THREE.Vector3(0, -0.04, 0.05)) },
  // pushes the salad aside
  { side: 1, t0: EV.salad, t1: EV.salad + 1.35, fin: 0.4, fout: 0.4, target: (t) => saladPos(t).add(new THREE.Vector3(0.03, 0.05, 0.11)) },
  // takes a drumstick and keeps it
  {
    side: -1,
    t0: EV.grab - 0.15,
    t1: 99,
    fin: 0.45,
    fout: 0.3,
    target: (t, fr) => {
      const box = CHICKEN_BOX.clone().add(new THREE.Vector3(0, 0.05, 0.12));
      const held = new THREE.Vector3(-0.14, 0.02, 0.34).applyMatrix4(fr.chest);
      const mouth = fr.mouth.clone().add(new THREE.Vector3(0, -0.13, 0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(fr.head)));
      const biteW =
        smoothstep(EV.bite - 0.35, EV.bite - 0.05, t) * (1 - smoothstep(EV.bite + 0.25, EV.bite + 0.6, t)) +
        // later bites while chewing
        [61.9, 62.9].reduce((s, b) => s + smoothstep(b - 0.3, b - 0.05, t) * (1 - smoothstep(b + 0.2, b + 0.5, t)), 0) +
        smoothstep(EV.freeze - 0.4, EV.freeze - 0.1, t) * (1 - smoothstep(EV.offer, EV.offer + 0.6, t));
      const near = toward(held, mouth, held.distanceTo(mouth) - 0.1);
      let p = box.clone().lerp(held, ease(u01(t, EV.grab + 0.5, EV.grab + 1.0)));
      p = p.lerp(near, clamp(biteW));
      // offering it to the camera
      const off = ease(u01(t, EV.offer, EV.offer + 1.6));
      if (off > 0) {
        const sh = new THREE.Vector3(-0.27, 0.13, 0).applyMatrix4(fr.chest);
        const reach = toward(sh, new THREE.Vector3(...CAM_HIDDEN), 0.47).add(new THREE.Vector3(0, -0.05, 0));
        p = p.lerp(reach, off);
      }
      return p;
    },
  },
];

const reachWeight = (r: Reach, t: number) => smoothstep(r.t0, r.t0 + r.fin, t) * (1 - smoothstep(r.t1 - r.fout, r.t1, t));

// =============================================================================
// Bake
// =============================================================================
export type PerfFrame = {
  pos: V3;
  quat: THREE.Quaternion;
  pose: Pose;
  face: Face;
  extras: Extras;
  head: V3;
  /** Unit vector the face points along (world). */
  headFwd: V3;
  mouth: V3;
  handR: V3;
  feet: { L: FootState; R: FootState };
};

const breath = (t: number) => {
  // rate (Hz) and depth change with the mood
  const panic = smoothstep(EV.lego, EV.lego + 0.4, t) * (1 - smoothstep(EV.snoreResume, EV.relief + 0.6, t));
  const held = smoothstep(EV.freeze - 0.1, EV.freeze + 0.1, t) * (1 - smoothstep(66.4, 67.5, t));
  const deep = smoothstep(EV.relief, EV.relief + 0.2, t) * (1 - smoothstep(EV.relief + 1.2, EV.relief + 1.6, t));
  const calm = Math.sin(t * 2 * PI * 0.27);
  const fast = Math.sin(t * 2 * PI * 0.87);
  const sigh = Math.sin(clamp((t - EV.relief) / 1.4) * 2 * PI - PI / 2) * 0.5 + 0.5;
  return (calm * (1 - panic) + fast * panic * 1.5) * (1 - held) * (1 - deep) + deep * (2.2 * sigh - 0.6);
};

const tremble = (t: number) => (smoothstep(EV.lego, EV.lego + 0.1, t) * (1 - smoothstep(26.4, EV.footDown, t)) * 1.0 + smoothstep(EV.flinch, EV.flinch + 0.05, t) * (1 - smoothstep(EV.flinch + 0.1, EV.flinch + 0.5, t)) * 0.5);

const chewing = (t: number) => smoothstep(EV.bite + 0.05, EV.bite + 0.2, t) * (1 - smoothstep(EV.freeze - 0.05, EV.freeze, t));

function build(): PerfFrame[] {
  const frames = DURATION_FRAMES + 1;
  const body = bake(frames, FPS, bodyTarget, BODY_DYN);
  const faceB = bake(frames, FPS, faceTarget, FACE_NUM.map(() => dyn(5, 0.9)));
  const headingB = bake(frames, FPS, (t) => [headingRaw(t)], [dyn(1.4, 1.0)]);
  const headLook = bake(frames, FPS, (t) => gazePoint(GAZE, t), Array(3).fill(dyn(1.5, 0.85)));
  const eyeLook = bake(frames, FPS, (t) => {
    const g = gazePoint(EYE_GAZE, t);
    const s = saccade(t);
    return [g[0] + s[0], g[1] + s[1], g[2] + s[2]];
  }, Array(3).fill(dyn(9, 0.95)));

  const out: PerfFrame[] = [];
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  for (let f = 0; f < frames; f++) {
    const t = f / FPS;
    const fl = footAt("L", t);
    const fr = footAt("R", t);
    const heading = headingB[f][0];
    quat.setFromAxisAngle(up, heading);

    // --- root: carried by the feet, weight shifts onto the stance foot
    let cx = (fl.x + fr.x) / 2;
    let cz = (fl.z + fr.z) / 2;
    // right foot in the air -> weight over the left (fully over it when standing on one leg)
    const wl = clamp(fr.air) * lerp(0.3, 0.62, fr.hold);
    const wr = clamp(fl.air) * lerp(0.3, 0.62, fl.hold);
    cx += (fl.x - cx) * wl + (fr.x - cx) * wr;
    cz += (fl.z - cz) * wl + (fr.z - cz) * wr;
    const toe = 0.38 * tiptoe(t);
    const bob = 0.022 * Math.max(fl.air, fr.air) * (0.4 + tiptoe(t));
    let rootY = 0.955 + 0.045 * tiptoe(t) + bob - crouch(t);

    // --- torso pose (+ breathing, idle sway, tremble)
    const p = vecToPose(body[f], handsAt(t));
    const b = breath(t);
    p.chest = [p.chest[0] - 0.022 * b, p.chest[1], p.chest[2]];
    p.spine = [p.spine[0] - 0.008 * b, p.spine[1], p.spine[2]];
    p.armL = [p.armL[0], p.armL[1], p.armL[2] + 0.015 * b];
    p.armR = [p.armR[0], p.armR[1], p.armR[2] - 0.015 * b];
    const still = smoothstep(EV.freeze - 0.1, EV.freeze + 0.05, t) * (1 - smoothstep(EV.offer - 0.2, EV.offer + 0.4, t));
    const sway = 1 - still;
    p.lean = [p.lean[0] + 0.012 * noise1(t * 0.35, 1) * sway, p.lean[1], p.lean[2] + 0.014 * noise1(t * 0.3, 2) * sway];
    const tr = tremble(t);
    if (tr > 0) {
      const n = (s: number) => noise1(t * 22, s) * 0.035 * tr;
      p.lean = [p.lean[0] + n(5), p.lean[1], p.lean[2] + n(6)];
      p.chest = [p.chest[0] + n(7), p.chest[1] + n(8), p.chest[2]];
      p.neck = [p.neck[0] + n(9), p.neck[1] + n(10), p.neck[2] + n(11)];
      p.armL = [p.armL[0] + n(12) * 2, p.armL[1], p.armL[2] + n(13) * 2];
      p.armR = [p.armR[0] + n(14) * 2, p.armR[1], p.armR[2] + n(15) * 2];
    }
    // happy little shoulder wiggle while chewing
    const chew = chewing(t);
    if (chew > 0) {
      p.chest = [p.chest[0], p.chest[1] + 0.07 * Math.sin(t * 2 * PI * 1.25) * chew, p.chest[2] + 0.05 * Math.sin(t * 2 * PI * 1.25 + 1) * chew];
      p.neck = [p.neck[0] + 0.03 * Math.sin(t * 2 * PI * 2.6) * chew, p.neck[1], p.neck[2] - 0.06 * Math.sin(t * 2 * PI * 1.25) * chew];
    }
    // sneaking arms bob with the steps
    const sneakW = tiptoe(t);
    if (sneakW > 0) {
      const ph = Math.max(fl.air, fr.air);
      p.armL = [p.armL[0] - 0.08 * fl.air * sneakW, p.armL[1], p.armL[2]];
      p.armR = [p.armR[0] - 0.08 * fr.air * sneakW, p.armR[1], p.armR[2]];
      p.chest = [p.chest[0] + 0.03 * ph * sneakW, p.chest[1] + 0.06 * (fl.air - fr.air) * sneakW, p.chest[2]];
    }

    // --- solve the legs; lower the body if a planted foot would be out of reach
    const ballL = new THREE.Vector3(fl.x, fl.y, fl.z);
    const ballR = new THREE.Vector3(fr.x, fr.y, fr.z);
    const toeL = fl.air > 0.02 ? lerp(toe, 0.75, fl.air) : toe;
    const toeR = fr.air > 0.02 ? lerp(toe, 0.75, fr.air) : toe;
    let frames3 = torsoFrames([cx, rootY, cz], quat, p);
    for (let it = 0; it < 6; it++) {
      let worst = 0;
      for (const [side, ball, tq] of [
        [1, ballL, toeL],
        [-1, ballR, toeR],
      ] as const) {
        const hip = at(frames3.pelvis, side === 1 ? RIG.hipL : RIG.hipR);
        const off = new THREE.Vector3(0, -0.08, 0.13).applyEuler(new THREE.Euler(tq, heading, 0, "YXZ"));
        const ankle = ball.clone().sub(off);
        worst = Math.max(worst, hip.distanceTo(ankle) - 0.965 * (RIG.thigh + RIG.shin));
      }
      if (worst <= 0) break;
      rootY -= worst + 0.002;
      frames3 = torsoFrames([cx, rootY, cz], quat, p);
    }
    legIK(p, frames3, 1, ballL, toeL, heading);
    legIK(p, frames3, -1, ballR, toeR, heading);

    // --- head & eyes
    const headT = new THREE.Vector3(...(Array.from(headLook[f]) as V3));
    const eyeT = new THREE.Vector3(...(Array.from(eyeLook[f]) as V3));
    const lookW = 1 - smoothstep(EV.lego, EV.lego + 0.1, t) * (1 - smoothstep(26.4, 27.0, t));
    const la = lookAngles(frames3, headT);
    const yaw = clamp(la.yaw, -1.2, 1.2);
    const pitch = clamp(la.pitch, -0.55, 0.75);
    p.neck = [lerp(p.neck[0], pitch + p.neck[0] * 0.3, lookW), lerp(p.neck[1], yaw, lookW), p.neck[2]];
    frames3 = torsoFrames([cx, rootY, cz], quat, p);

    // --- hands
    const mouth = at(frames3.head, [0, -0.12, 0.26]);
    const ctx = { mouth, chest: frames3.chest, head: frames3.head };
    for (const side of [1, -1] as const) {
      let w = 0;
      let target: THREE.Vector3 | null = null;
      for (const r of REACHES) {
        if (r.side !== side) continue;
        const rw = reachWeight(r, t);
        if (rw > 0.001) {
          target = r.target(t, ctx);
          w = rw;
        }
      }
      if (target && w > 0) {
        const ik = { ...p };
        armIK(ik, frames3, side, target);
        if (side === 1) {
          p.armL = [lerp(p.armL[0], ik.armL[0], w), lerp(p.armL[1], ik.armL[1], w), lerp(p.armL[2], ik.armL[2], w)];
          p.elbowL = lerp(p.elbowL, ik.elbowL, w);
          p.wristL = [lerp(p.wristL[0], 0.15, w), p.wristL[1], p.wristL[2]];
        } else {
          p.armR = [lerp(p.armR[0], ik.armR[0], w), lerp(p.armR[1], ik.armR[1], w), lerp(p.armR[2], ik.armR[2], w)];
          p.elbowR = lerp(p.elbowR, ik.elbowR, w);
          p.wristR = [lerp(p.wristR[0], 0.15, w), p.wristR[1], p.wristR[2]];
        }
      }
    }

    // --- face
    const fv = faceB[f];
    const disc = faceDiscrete(t);
    const fc: Face = { ...FACE_BASE, eyeStyle: disc.eyeStyle, mouth: disc.mouth };
    FACE_NUM.forEach((k, i) => {
      fc[k] = fv[i];
    });
    const bl = blinkAt(t);
    fc.eyeL *= bl;
    fc.eyeR *= bl;
    if (chew > 0) fc.open = lerp(fc.open, 0.22 + 0.2 * Math.sin(t * 2 * PI * 2.6), chew);
    // eyes: point at the eye target relative to where the head now faces
    const headInv = frames3.head.clone().invert();
    const e = eyeT.clone().applyMatrix4(headInv).normalize();
    fc.look = [clamp(Math.atan2(e.x, e.z) / 0.5, -1, 1), clamp(Math.atan2(e.y, Math.hypot(e.x, e.z)) / 0.4, -1, 1)];

    const headW = at(frames3.head);
    const fwd = new THREE.Vector3(0, 0, 1).transformDirection(frames3.head);
    const handR = at(frames3.chest, RIG.shoulderR); // placeholder, refined below
    // forward-kinematics hand position for gaze/camera use
    const arm = frames3.chest.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...RIG.shoulderR), new THREE.Quaternion().setFromEuler(new THREE.Euler(p.armR[0], p.armR[1], p.armR[2], "XZY")), new THREE.Vector3(1, 1, 1)));
    const elbow = arm.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, -RIG.upperArm, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(-p.elbowR, 0, 0)), new THREE.Vector3(1, 1, 1)));
    handR.copy(at(elbow, [0, -RIG.forearm - 0.06, 0]));

    out.push({
      pos: [cx, rootY, cz],
      quat: quat.clone(),
      pose: p,
      face: fc,
      extras: { drumstick: drumstickInHand(t), bitten: t > EV.bite + 0.1 ? 1 : 0 },
      head: [headW.x, headW.y, headW.z],
      headFwd: [fwd.x, fwd.y, fwd.z],
      mouth: [mouth.x, mouth.y, mouth.z],
      handR: [handR.x, handR.y, handR.z],
      feet: { L: fl, R: fr },
    });
  }
  return out;
}

let CACHE: PerfFrame[] | null = null;
export const perfAt = (t: number): PerfFrame => {
  if (!CACHE) CACHE = build();
  return CACHE[clamp(Math.round(t * FPS), 0, CACHE.length - 1)];
};

/** For tests and the soundtrack: the footstep schedule (landing times). */
export const footsteps = () => ({ L: SW.L, R: SW.R });

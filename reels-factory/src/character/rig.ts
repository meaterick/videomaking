import * as THREE from "three";
import { clamp, V3 } from "../lib/anim";

// ---------------------------------------------------------------------------
// Rig dimensions (shared by every <Toon/>; same skeleton as the earlier films).
// Character space: faces +z, up is +y, origin (pivot) is the belly centre.
// His left side is +x.
// ---------------------------------------------------------------------------
export const RIG = {
  standHeight: 0.98, // belly centre above the soles when standing straight
  pelvis: [0, -0.12, 0] as V3,
  hipL: [0.11, -0.05, 0] as V3,
  hipR: [-0.11, -0.05, 0] as V3,
  thigh: 0.38,
  shin: 0.36,
  spine: [0, -0.06, 0] as V3, // from pelvis
  chest: [0, 0.3, 0] as V3, // from spine
  neck: [0, 0.3, 0] as V3, // from chest
  head: [0, 0.25, 0.02] as V3, // from neck (head centre)
  headR: 0.27,
  shoulderL: [0.27, 0.13, 0] as V3, // from chest
  shoulderR: [-0.27, 0.13, 0] as V3,
  upperArm: 0.27,
  forearm: 0.24,
};

/** Foot geometry in the ankle frame: sole height and the ball of the foot. */
export const FOOT = { soleY: -0.08, ballZ: 0.13 };

/** Limbs rotate twist-first (about their own axis), then sideways, then forward. */
export const LIMB_ORDER: THREE.EulerOrder = "XZY";

export type Hand = "relaxed" | "fist" | "grip" | "open" | "pinch" | "paw" | "point" | "peace" | "thumb";

export type Pose = {
  lean: V3; // whole-body rotation about the pivot (x fwd, y yaw, z roll)
  pelvis: V3;
  spine: V3;
  chest: V3;
  neck: V3;
  armL: V3;
  elbowL: number;
  wristL: V3;
  armR: V3;
  elbowR: number;
  wristR: V3;
  legL: V3;
  kneeL: number;
  footL: V3; // ankle rotation (XYZ), solved so the sole follows the heading
  legR: V3;
  kneeR: number;
  footR: V3;
  handL: Hand;
  handR: Hand;
};

/** Left shoulder: fwd = raise forward, out = raise sideways, twist = about arm axis. */
export const aL = (fwd: number, out: number, twist = 0): V3 => [-fwd, twist, out];
export const aR = (fwd: number, out: number, twist = 0): V3 => [-fwd, -twist, -out];
/** Hips: fwd = swing the thigh forward, out = spread sideways. */
export const lL = (fwd: number, out = 0): V3 => [-fwd, 0, out];
export const lR = (fwd: number, out = 0): V3 => [-fwd, 0, -out];

const Z: V3 = [0, 0, 0];

export const STAND: Pose = {
  lean: Z,
  pelvis: Z,
  spine: [0.02, 0, 0],
  chest: Z,
  neck: Z,
  armL: aL(0.05, 0.16),
  elbowL: 0.18,
  wristL: Z,
  armR: aR(0.05, 0.16),
  elbowR: 0.18,
  wristR: Z,
  legL: Z,
  kneeL: 0.05,
  footL: Z,
  legR: Z,
  kneeR: 0.05,
  footR: Z,
  handL: "relaxed",
  handR: "relaxed",
};

export const pose = (over: Partial<Pose>): Pose => ({ ...STAND, ...over });

// ---------------------------------------------------------------------------
// Frames of the torso chain (world space), mirroring the <Guy/> hierarchy.
// ---------------------------------------------------------------------------
const tmpE = new THREE.Euler();
const tmpQ = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);

export const node = (pos: V3, rot: V3, order: THREE.EulerOrder = "XYZ") => {
  tmpE.set(rot[0], rot[1], rot[2], order);
  tmpQ.setFromEuler(tmpE);
  return new THREE.Matrix4().compose(new THREE.Vector3(...pos), tmpQ, ONE);
};

export type Frames = {
  root: THREE.Matrix4;
  pelvis: THREE.Matrix4;
  chest: THREE.Matrix4;
  neck: THREE.Matrix4; // parent frame of the neck joint (= chest + neck offset, before neck rotation)
  head: THREE.Matrix4;
};

export function torsoFrames(rootPos: V3, rootQuat: THREE.Quaternion, p: Pose): Frames {
  const root = new THREE.Matrix4().compose(new THREE.Vector3(...rootPos), rootQuat, ONE);
  const lean = root.clone().multiply(node([0, 0, 0], p.lean));
  const pelvis = lean.clone().multiply(node(RIG.pelvis, p.pelvis));
  const spine = pelvis.clone().multiply(node(RIG.spine, p.spine));
  const chest = spine.clone().multiply(node(RIG.chest, p.chest));
  const neck = chest.clone().multiply(node(RIG.neck, [0, 0, 0]));
  const head = chest.clone().multiply(node(RIG.neck, p.neck)).multiply(node(RIG.head, [0, 0, 0]));
  return { root, pelvis, chest, neck, head };
}

// ---------------------------------------------------------------------------
// Analytic two-bone IK.
// The limb hangs along -Y in its parent frame; rotation R = Rx(x)·Rz(z) (order
// XZY, no twist) and a hinge about the limb's local X. With the hinge angle k:
//   end = (M sin z, -M cos z cos x + N sin x, -M cos z sin x - N cos x)
// where M = L1 + L2 cos k and N = L2 sin k. Knees bend with k > 0 (shin swings
// back), elbows with k < 0 (forearm swings forward).
// ---------------------------------------------------------------------------
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function solveLimb(d: THREE.Vector3, L1: number, L2: number, bend: 1 | -1) {
  const len = d.length();
  const dist = clamp(len, Math.abs(L1 - L2) + 1e-4, L1 + L2 - 1e-4);
  const s = dist / Math.max(len, 1e-6);
  const dx = d.x * s;
  const dy = d.y * s;
  const dz = d.z * s;
  const k = bend * Math.acos(clamp((dist * dist - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1));
  const M = L1 + L2 * Math.cos(k);
  const N = L2 * Math.sin(k);
  const z = Math.asin(clamp(dx / M, -1, 1));
  const Q = M * Math.cos(z);
  const x = wrap(Math.atan2(dz, dy) - Math.atan2(-N, -Q));
  return { x, z, k, reach: len / (L1 + L2) };
}

const inv = new THREE.Matrix4();
const v = new THREE.Vector3();
const tp = new THREE.Vector3();
const ts = new THREE.Vector3();
const pq = new THREE.Quaternion();

/** Place a foot: the ball of the foot at `ball` (world) with the sole pitched `toe` rad (toes down). */
export function legIK(p: Pose, f: Frames, side: 1 | -1, ball: THREE.Vector3, toe: number, heading: number): void {
  // ankle = ball - Ry(heading)·Rx(toe)·(0, soleY, ballZ)
  const off = new THREE.Vector3(0, FOOT.soleY, FOOT.ballZ).applyEuler(new THREE.Euler(toe, heading, 0, "YXZ"));
  const ankle = ball.clone().sub(off);
  inv.copy(f.pelvis).invert();
  v.copy(ankle).applyMatrix4(inv).sub(new THREE.Vector3(...(side === 1 ? RIG.hipL : RIG.hipR)));
  const r = solveLimb(v, RIG.thigh, RIG.shin, 1);
  // ankle rotation relative to the shin so that the sole ends up exactly at
  // Ry(heading)·Rx(toe) in world space (flat, pointing where the body faces)
  f.pelvis.decompose(tp, pq, ts);
  const shin = pq
    .clone()
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(r.x, 0, r.z, LIMB_ORDER)))
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(r.k, 0, 0)));
  const want = new THREE.Quaternion().setFromEuler(new THREE.Euler(toe, heading, 0, "YXZ"));
  const e = new THREE.Euler().setFromQuaternion(shin.invert().multiply(want), "XYZ");
  const foot: V3 = [e.x, e.y, e.z];
  if (side === 1) {
    p.legL = [r.x, 0, r.z];
    p.kneeL = r.k;
    p.footL = foot;
  } else {
    p.legR = [r.x, 0, r.z];
    p.kneeR = r.k;
    p.footR = foot;
  }
}

/** Reach the wrist to `wrist` (world). Returns how far the arm is stretched (1 = fully). */
export function armIK(p: Pose, f: Frames, side: 1 | -1, wrist: THREE.Vector3): number {
  inv.copy(f.chest).invert();
  v.copy(wrist).applyMatrix4(inv).sub(new THREE.Vector3(...(side === 1 ? RIG.shoulderL : RIG.shoulderR)));
  const r = solveLimb(v, RIG.upperArm, RIG.forearm, -1);
  if (side === 1) {
    p.armL = [r.x, 0, r.z];
    p.elbowL = -r.k;
  } else {
    p.armR = [r.x, 0, r.z];
    p.elbowR = -r.k;
  }
  return r.reach;
}

/** Neck yaw/pitch that points the face at `target` (world). */
export function lookAngles(f: Frames, target: THREE.Vector3): { yaw: number; pitch: number } {
  inv.copy(f.neck).invert();
  v.copy(target).applyMatrix4(inv).sub(new THREE.Vector3(...RIG.head)).normalize();
  const yaw = Math.asin(clamp(v.x, -1, 1));
  const pitch = Math.asin(clamp(-v.y / Math.max(Math.cos(yaw), 1e-3), -1, 1));
  return { yaw, pitch };
}

/** World position of a point given in a frame. */
export const at = (m: THREE.Matrix4, off: V3 = [0, 0, 0]) => new THREE.Vector3(...off).applyMatrix4(m);

const ONE3 = new THREE.Vector3(1, 1, 1);
const eul = new THREE.Euler();
const q1 = new THREE.Quaternion();
/** Forward kinematics: the grip frame of a hand (palm centre; -y runs along the fingers, +z out of the palm). */
export function fkHand(f: Frames, p: Pose, side: 1 | -1): THREE.Matrix4 {
  const arm = side === 1 ? p.armL : p.armR;
  const elbow = side === 1 ? p.elbowL : p.elbowR;
  const wrist = side === 1 ? p.wristL : p.wristR;
  const m = f.chest.clone();
  m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...(side === 1 ? RIG.shoulderL : RIG.shoulderR)), q1.setFromEuler(eul.set(arm[0], arm[1], arm[2], LIMB_ORDER)), ONE3));
  m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, -RIG.upperArm, 0), q1.setFromEuler(eul.set(-elbow, 0, 0)), ONE3));
  m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, -RIG.forearm, 0), q1.setFromEuler(eul.set(wrist[0], wrist[1], wrist[2])), ONE3));
  m.multiply(new THREE.Matrix4().makeTranslation(0, -0.06, 0.005));
  return m;
}

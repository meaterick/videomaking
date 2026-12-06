import * as THREE from "three";
import { EXPRESSIONS } from "../character/expressions";
import { EyeStyle, Face, FACE_NUM, MouthShape, NEUTRAL } from "../character/face";
import { IkTarget, POSES } from "../character/poses";
import { armIK, at, FOOT, fkHand, Hand, legIK, lookAngles, Pose, pose, RIG, torsoFrames } from "../character/rig";
import { clamp, lerp, noise1, rng, smoothstep, V3 } from "../lib/anim";
import { bake, DynParams } from "../lib/dynamics";
import { approxHead, approxPart, headingAt, jumpAt, SEAT_FWD, SEAT_UP, sitAt, STAND_Y, visibleAt } from "./approx";
import { cameraAt, Provider } from "./camera";
import { feetFor, footAt } from "./gait";
import { approxHands, propFocus, propPoint } from "./props";
import type { ActorTrack, Timeline, TTarget } from "./types";
import { ease, fwdOf, leftOf, outTime } from "./util";

// =============================================================================
// Performance bake: turns each actor's track (footsteps, pose/face keys, gaze,
// reaches, gestures, speech) into a pose + face per sample, with the same
// "natural motion" layers as the documentary: second-order dynamics on every
// joint, IK legs carried by footsteps, IK hands, breathing, sway, blinks,
// saccades and lip flap. Sampled in scene time at RATE Hz (smooth in slow-mo).
// =============================================================================

export const RATE = 60;
const PI = Math.PI;

export type ActorFrame = {
  pos: V3;
  heading: number;
  pose: Pose;
  face: Face;
  visible: boolean;
  head: V3;
  gaze: V3;
  palmL: number[];
  palmR: number[];
  chest: number[];
};
export type Baked = { n: number; actors: Record<string, ActorFrame[]> };

// ---------------------------------------------------------------------------
const VEC_FIELDS = ["lean", "pelvis", "spine", "chest", "neck", "armL", "wristL", "armR", "wristR"] as const;
const NUM_FIELDS = ["elbowL", "elbowR"] as const;
const poseToVec = (p: Pose) => {
  const v: number[] = [];
  for (const k of VEC_FIELDS) v.push(...p[k]);
  for (const k of NUM_FIELDS) v.push(p[k]);
  return v;
};
const vecToPose = (v: ArrayLike<number>, hands: [Hand, Hand]): Pose => {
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
};
const dyn = (f: number, zeta: number, r = 0): DynParams => ({ f, zeta, r });
const BODY_DYN: DynParams[] = [
  ...Array(3).fill(dyn(1.8, 0.95)), // lean
  ...Array(3).fill(dyn(2.0, 0.9)), // pelvis
  ...Array(3).fill(dyn(2.1, 0.8)), // spine
  ...Array(3).fill(dyn(2.3, 0.75)), // chest
  ...Array(3).fill(dyn(2.6, 0.7)), // neck
  ...Array(3).fill(dyn(2.5, 0.66)), // armL
  ...Array(3).fill(dyn(3.3, 0.55)), // wristL
  ...Array(3).fill(dyn(2.5, 0.66)), // armR
  ...Array(3).fill(dyn(3.3, 0.55)), // wristR
  dyn(2.9, 0.62),
  dyn(2.9, 0.62),
];
const mixVec = (a: number[], b: number[], w: number) => a.map((x, i) => lerp(x, b[i], w));

/** Index of the last key at or before t. */
function keyIndex<K extends { t: number }>(keys: K[], t: number): number {
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1].t <= t) i++;
  return i;
}
function keyBlend<T>(keys: { t: number; fade: number }[], t: number, get: (i: number) => T, mix: (a: T, b: T, w: number) => T): T {
  const i = keyIndex(keys, t);
  const cur = get(i);
  if (i === 0 || keys[i].fade <= 0 || t < keys[i].t) return cur;
  const w = ease(clamp((t - keys[i].t) / keys[i].fade));
  return w >= 1 ? cur : mix(get(i - 1), cur, w);
}
const windowW = (wins: { t0: number; t1: number }[], s: number, fin = 0.3, fout = 0.35) => {
  let w = 0;
  for (const x of wins) w = Math.max(w, smoothstep(x.t0 - fin * 0.3, x.t0 + fin, s) * (1 - smoothstep(x.t1 - fout * 0.5, x.t1 + fout, s)));
  return w;
};

/** Poses that keep their own head attitude rather than turning it to the gaze target. */
const GAZE_W: Record<string, number> = { facepalm: 0.25, slump: 0.35, bow: 0.15, scream: 0.4, stretch: 0.3, "sit-slouch": 0.6, sob: 0.3 };

// ---------------------------------------------------------------------------
export function bakeAll(tl: Timeline): Baked {
  const n = Math.ceil((tl.sceneDuration + 0.6) * RATE) + 1;
  const hands = approxHands(tl);
  const approxProv: Provider = {
    head: (id, s) => approxHead(tl.actors[id], s),
    heading: (id, s) => headingAt(tl.actors[id], s),
    gaze: (id, s) => {
      const h = approxHead(tl.actors[id], s);
      const f = fwdOf(headingAt(tl.actors[id], s));
      return [h[0] + f[0] * 2, h[1] - 0.1, h[2] + f[1] * 2];
    },
    prop: (id, s) => propFocus(tl, id, s, hands),
    isActor: (id) => !!tl.actors[id],
  };
  const camCache = new Map<number, V3>();
  const camPos = (s: number): V3 => {
    const k = Math.round(s * 10);
    let c = camCache.get(k);
    if (!c) {
      c = cameraAt(tl, approxProv, outTime(tl.timemap, k / 10), 0, tl.beats.some((b) => b.shots.length > 1) ? 1.125 : 0.5625).pos;
      camCache.set(k, c);
    }
    return c;
  };
  const targetPos = (tg: TTarget, s: number): V3 => {
    switch (tg.kind) {
      case "point":
        return tg.p;
      case "actor":
        return approxPart(tl.actors[tg.id], s, tg.part);
      case "prop": {
        const v = propPoint(tl, tg.id, s, hands);
        return [v.x, v.y, v.z];
      }
      case "camera":
        return camPos(s);
    }
  };
  const actors: Record<string, ActorFrame[]> = {};
  Object.values(tl.actors).forEach((tr, idx) => {
    actors[tr.id] = bakeActor(tl, tr, idx, n, targetPos);
  });
  return { n, actors };
}

function bakeActor(tl: Timeline, tr: ActorTrack, idx: number, n: number, targetPos: (tg: TTarget, s: number) => V3): ActorFrame[] {
  const f0 = feetFor(tr.start.pos, tr.start.heading);
  const poseKeys = tr.poses.length ? tr.poses : [{ t: 0, name: "idle", fade: 0 }];
  const poseVecs = poseKeys.map((k) => poseToVec((POSES[k.name] ?? POSES.idle).p));
  const runVec = poseToVec(POSES.run.p);
  const sneakVec = poseToVec(POSES.sneak.p);
  const runs = tr.moves.filter((m) => m.kind === "run");
  const sneaks = tr.moves.filter((m) => m.kind === "sneak");
  const walks = tr.moves;
  const bodyTarget = (s: number) => {
    let v = keyBlend(poseKeys, s, (i) => poseVecs[i], mixVec).slice();
    const rw = windowW(runs, s, 0.25, 0.4);
    if (rw > 0) v = mixVec(v, runVec, rw * 0.85);
    const sw = windowW(sneaks, s, 0.35, 0.4);
    if (sw > 0) v = mixVec(v, sneakVec, sw * 0.9);
    // standing up / sitting down: lean forward over the knees
    const st = sitAt(tr, s);
    if (st.w > 0.001 && st.w < 0.999) v[0] += 0.42 * Math.sin(PI * st.w);
    return v;
  };
  const handsAt = (s: number): [Hand, Hand] => {
    const k = poseKeys[keyIndex(poseKeys, s)];
    const p = (POSES[k.name] ?? POSES.idle).p;
    return [p.handL, p.handR];
  };
  const gazeWAt = (s: number) => keyBlend(poseKeys, s, (i) => GAZE_W[poseKeys[i].name] ?? 1, (a, b, w) => lerp(a, b, w));

  // ---- face keys
  const faceKeys = tr.faces.length ? tr.faces : [{ t: 0, name: "neutral", fade: 0 }];
  const faceFull = faceKeys.map((k) => ({ ...NEUTRAL, ...(EXPRESSIONS[k.name]?.f ?? {}) }) as Face);
  const faceVecs = faceFull.map((f) => FACE_NUM.map((k) => f[k] as number));
  const faceTarget = (s: number) => keyBlend(faceKeys, s, (i) => faceVecs[i], mixVec);
  const faceDiscrete = (s: number): { eyeStyle: EyeStyle; mouth: MouthShape } => {
    let i = 0;
    while (i + 1 < faceKeys.length && faceKeys[i + 1].t + faceKeys[i + 1].fade * 0.5 <= s) i++;
    return { eyeStyle: faceFull[i].eyeStyle, mouth: faceFull[i].mouth };
  };

  // ---- gaze
  const forwardPoint = (s: number): V3 => {
    const h = approxHead(tr, s);
    const f = fwdOf(headingAt(tr, s));
    return [h[0] + f[0] * 3, h[1] - 0.12, h[2] + f[1] * 3];
  };
  const headKeys = tr.looks.filter((k) => !k.eyesOnly);
  const eyeKeys = tr.looks;
  const gazeOf = (keys: typeof tr.looks, s: number): V3 => {
    if (!keys.length) return forwardPoint(s);
    const val = (i: number): V3 => (i < 0 ? forwardPoint(s) : keys[i].target ? targetPos(keys[i].target!, s) : forwardPoint(s));
    const i = keyIndex(keys, s);
    if (s < keys[0].t) return forwardPoint(s);
    const cur = val(i);
    const w = ease(clamp((s - keys[i].t) / Math.max(0.01, keys[i].fade)));
    if (w >= 1) return cur;
    const prev = val(i - 1);
    return [lerp(prev[0], cur[0], w), lerp(prev[1], cur[1], w), lerp(prev[2], cur[2], w)];
  };
  const saccade = (s: number): V3 => {
    const k = Math.floor(s / 0.7 + idx * 0.37);
    const r = rng(1000 + k * 7 + idx * 131);
    return [(r() - 0.5) * 0.12, (r() - 0.5) * 0.07, 0];
  };

  // ---- dynamics
  const body = bake(n, RATE, bodyTarget, BODY_DYN, 2);
  const faceB = bake(n, RATE, faceTarget, FACE_NUM.map(() => dyn(5.5, 0.85)), 2);
  const headingB = bake(n, RATE, (s) => [headingAt(tr, s)], [dyn(2.3, 1.0)], 2);
  const headLook = bake(n, RATE, (s) => gazeOf(headKeys, s), Array(3).fill(dyn(1.7, 0.85)), 2);
  const eyeLook = bake(
    n,
    RATE,
    (s) => {
      const g = gazeOf(eyeKeys, s);
      const sc = saccade(s);
      return [g[0] + sc[0], g[1] + sc[1], g[2] + sc[2]];
    },
    Array(3).fill(dyn(9, 0.95)),
    2,
  );

  // ---- blinks
  const blinks: { t: number; dur: number }[] = [];
  {
    const r = rng(77 + idx * 1013);
    let t = 0.4 + r() * 1.5;
    while (t < n / RATE) {
      blinks.push({ t, dur: 0.16 });
      if (r() < 0.16) blinks.push({ t: t + 0.3, dur: 0.14 });
      t += 2.0 + r() * 3.4;
    }
    // a blink right after big gaze shifts reads as natural
    for (const k of headKeys) if (k.t > 0.3) blinks.push({ t: k.t + 0.05, dur: 0.15 });
    blinks.sort((a, b) => a.t - b.t);
  }
  const blinkAt = (s: number) => {
    let m = 1;
    for (const b of blinks) {
      if (s < b.t) break;
      if (s < b.t + b.dur) {
        const u = (s - b.t) / b.dur;
        m = Math.min(m, u < 0.35 ? 1 - u / 0.35 : u < 0.5 ? 0 : (u - 0.5) / 0.5);
      }
    }
    return m;
  };
  const talkAt = (s: number) => {
    for (const k of tr.talks) {
      if (s < k.s0 - 0.05 || s > k.s1 + 0.05) continue;
      let pulse = 0;
      for (const c of k.syl) {
        const d = (s - c) / 0.06;
        if (Math.abs(d) < 3) pulse = Math.max(pulse, Math.exp(-d * d));
      }
      return 0.06 + 0.46 * pulse;
    }
    return 0;
  };
  const afterRun = (s: number) => {
    let w = 0;
    for (const r of runs) w = Math.max(w, smoothstep(r.t0 + 0.5, r.t1, s) * (1 - smoothstep(r.t1 + 1.5, r.t1 + 4, s)));
    return w;
  };

  const out: ActorFrame[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const s = i / RATE;
    const heading = headingB[i][0];
    const quat = new THREE.Quaternion().setFromAxisAngle(up, heading);
    const fl = footAt(tr.steps, "L", f0.L, s);
    const fr = footAt(tr.steps, "R", f0.R, s);
    const jy = jumpAt(tr, s);
    if (jy > 0) {
      fl.y += jy;
      fr.y += jy;
    }
    const sit = sitAt(tr, s);
    const sneakW = windowW(sneaks, s, 0.35, 0.4);
    const runW = windowW(runs, s, 0.2, 0.3);
    const walkW = windowW(walks, s, 0.15, 0.25);

    // ---- root: carried by the feet; on the seat when seated
    let cx = (fl.x + fr.x) / 2;
    let cz = (fl.z + fr.z) / 2;
    const wl = clamp(fr.air) * 0.32;
    const wr = clamp(fl.air) * 0.32;
    cx += (fl.x - cx) * wl + (fr.x - cx) * wr;
    cz += (fl.z - cz) * wl + (fr.z - cz) * wr;
    const toe = 0.38 * sneakW;
    const air = Math.max(fl.air, fr.air);
    const flight = runW * Math.min(fl.air, fr.air);
    let rootY = STAND_Y + 0.045 * sneakW + (0.02 + 0.03 * runW) * air + 0.05 * flight - 0.07 * sneakW - 0.04 * runW * (1 - air);
    if (sit.seat && sit.w > 0) {
      const f = fwdOf(sit.seat.facing);
      const sx = sit.seat.pos[0] + f[0] * SEAT_FWD;
      const sz = sit.seat.pos[2] + f[1] * SEAT_FWD;
      // weight goes back over the seat first, then down
      const wxz = ease(clamp(sit.w * 1.25));
      const wy = ease(clamp(sit.w * 1.1 - 0.1));
      cx = lerp(cx, sx, wxz);
      cz = lerp(cz, sz, wxz);
      rootY = lerp(rootY, sit.seat.h + SEAT_UP, wy);
    }
    rootY += Math.min(0, jy) + Math.max(0, jy);

    // ---- torso pose (+ breathing, sway, arm swing)
    const p = vecToPose(body[i], handsAt(s));
    const ar = afterRun(s);
    const b = Math.sin(s * 2 * PI * lerp(0.27, 0.8, ar)) * lerp(1, 1.8, ar);
    p.chest = [p.chest[0] - 0.022 * b, p.chest[1], p.chest[2]];
    p.spine = [p.spine[0] - 0.008 * b, p.spine[1], p.spine[2]];
    p.armL = [p.armL[0], p.armL[1], p.armL[2] + 0.014 * b];
    p.armR = [p.armR[0], p.armR[1], p.armR[2] - 0.014 * b];
    p.lean = [p.lean[0] + 0.012 * noise1(s * 0.35, 1 + idx) * (1 - sit.w), p.lean[1], p.lean[2] + 0.014 * noise1(s * 0.3, 2 + idx) * (1 - sit.w)];
    if (walkW > 0) {
      const k = (0.28 + 0.3 * runW) * walkW * (1 - sneakW * 0.7);
      p.armL = [p.armL[0] - k * (fr.air - fl.air), p.armL[1], p.armL[2]];
      p.armR = [p.armR[0] - k * (fl.air - fr.air), p.armR[1], p.armR[2]];
      p.chest = [p.chest[0], p.chest[1] + 0.06 * (fl.air - fr.air) * walkW, p.chest[2]];
      p.pelvis = [p.pelvis[0], p.pelvis[1] - 0.05 * (fl.air - fr.air) * walkW, p.pelvis[2]];
    }
    // landing a jump: arms fly up a little
    if (jy > 0.02) {
      p.armL = [p.armL[0] - 0.3 * jy * 3, p.armL[1], p.armL[2] + 0.4 * jy * 3];
      p.armR = [p.armR[0] - 0.3 * jy * 3, p.armR[1], p.armR[2] - 0.4 * jy * 3];
    }

    // ---- gestures (layered on the pose)
    let yawAdd = 0;
    let faceOpen = 0;
    let clapW = 0;
    let clapOpen = 0;
    let rootDip = 0;
    for (const g of tr.gestures) {
      if (s < g.t0 - 0.05 || s > g.t1 + 0.05) continue;
      const env = smoothstep(g.t0, g.t0 + 0.12, s) * (1 - smoothstep(g.t1 - 0.15, g.t1, s));
      const ph = s - g.t0;
      const T = Math.max(0.1, g.t1 - g.t0);
      const u = clamp(ph / T);
      const nz = (k: number, f = 22, a = 0.035) => noise1(s * f, k + idx * 7) * a * env;
      switch (g.name) {
        case "nod":
          p.neck = [p.neck[0] + 0.2 * Math.max(0, Math.sin(ph * 2 * PI * 2.2)) * env, p.neck[1], p.neck[2]];
          break;
        case "shake":
          yawAdd += 0.32 * Math.sin(ph * 2 * PI * 2.6) * env;
          break;
        case "tremble":
        case "strain":
        case "shiver": {
          const a = g.name === "shiver" ? 0.022 : g.name === "strain" ? 0.028 : 0.035;
          const f = g.name === "shiver" ? 30 : 22;
          p.lean = [p.lean[0] + nz(5, f, a) - (g.name === "strain" ? 0.06 * env : 0), p.lean[1], p.lean[2] + nz(6, f, a)];
          p.chest = [p.chest[0] + nz(7, f, a), p.chest[1] + nz(8, f, a), p.chest[2]];
          p.neck = [p.neck[0] + nz(9, f, a), p.neck[1] + nz(10, f, a), p.neck[2] + nz(11, f, a)];
          p.armL = [p.armL[0] + nz(12, f, a * 2), p.armL[1], p.armL[2] + nz(13, f, a * 2)];
          p.armR = [p.armR[0] + nz(14, f, a * 2), p.armR[1], p.armR[2] + nz(15, f, a * 2)];
          if (g.name === "shiver") {
            p.armL = [p.armL[0] - 0.25 * env, p.armL[1], p.armL[2] - 0.08 * env];
            p.armR = [p.armR[0] - 0.25 * env, p.armR[1], p.armR[2] + 0.08 * env];
            p.elbowL += 1.0 * env;
            p.elbowR += 1.0 * env;
          }
          break;
        }
        case "laugh": {
          const k = Math.sin(ph * 2 * PI * 4.4);
          p.chest = [p.chest[0] - 0.08 * env + 0.05 * k * env, p.chest[1], p.chest[2]];
          p.neck = [p.neck[0] - 0.14 * env, p.neck[1], p.neck[2] + 0.05 * env];
          faceOpen = Math.max(faceOpen, (0.35 + 0.3 * Math.abs(k)) * env);
          break;
        }
        case "sob": {
          const k = Math.sin(ph * 2 * PI * 2.3);
          p.chest = [p.chest[0] + 0.1 * env + 0.05 * k * env, p.chest[1], p.chest[2]];
          p.neck = [p.neck[0] + 0.22 * env, p.neck[1], p.neck[2]];
          p.armL = [p.armL[0], p.armL[1], p.armL[2] + 0.05 * k * env];
          p.armR = [p.armR[0], p.armR[1], p.armR[2] - 0.05 * k * env];
          break;
        }
        case "wave": {
          const k = Math.sin(ph * 2 * PI * 2.4);
          p.armR = [p.armR[0], p.armR[1], p.armR[2] - 0.22 * k * env];
          p.elbowR += 0.18 * k * env;
          break;
        }
        case "type":
          p.elbowL += 0.07 * Math.sin(ph * 2 * PI * 6.2) * env;
          p.elbowR += 0.07 * Math.sin(ph * 2 * PI * 5.6 + 1.3) * env;
          p.wristL = [p.wristL[0] + 0.12 * Math.max(0, Math.sin(ph * 2 * PI * 6.2)) * env, p.wristL[1], p.wristL[2]];
          p.wristR = [p.wristR[0] + 0.12 * Math.max(0, Math.sin(ph * 2 * PI * 5.6 + 1.3)) * env, p.wristR[1], p.wristR[2]];
          break;
        case "scroll":
          p.wristR = [p.wristR[0] + 0.1 * Math.max(0, Math.sin(ph * 2 * PI * 1.3)) * env, p.wristR[1], p.wristR[2]];
          break;
        case "clap":
          clapW = Math.max(clapW, env);
          clapOpen = 0.5 + 0.5 * Math.cos(ph * 2 * PI * 3.4);
          break;
        case "chew":
          faceOpen = Math.max(faceOpen, (0.1 + 0.15 * (0.5 + 0.5 * Math.sin(ph * 2 * PI * 2.6))) * env);
          p.neck = [p.neck[0] + 0.03 * Math.sin(ph * 2 * PI * 2.6) * env, p.neck[1], p.neck[2]];
          break;
        case "bounce": {
          const k = Math.sin(ph * 2 * PI * 2.2);
          rootDip += 0.045 * (0.5 + 0.5 * k) * env;
          p.chest = [p.chest[0], p.chest[1] + 0.14 * Math.sin(ph * 2 * PI * 1.1) * env, p.chest[2] + 0.06 * Math.sin(ph * 2 * PI * 1.1) * env];
          p.neck = [p.neck[0], p.neck[1], p.neck[2] - 0.1 * Math.sin(ph * 2 * PI * 1.1) * env];
          p.armL = [p.armL[0] - 0.3 * env, p.armL[1], p.armL[2] + (0.3 + 0.15 * k) * env];
          p.armR = [p.armR[0] - 0.3 * env, p.armR[1], p.armR[2] - (0.3 - 0.15 * k) * env];
          p.elbowL += 0.9 * env;
          p.elbowR += 0.9 * env;
          break;
        }
        case "panic":
          p.armL = [p.armL[0] - 0.9 * env + noise1(s * 4, 31 + idx) * 0.9 * env, p.armL[1], p.armL[2] + (0.8 + noise1(s * 4.5, 32) * 0.7) * env];
          p.armR = [p.armR[0] - 0.9 * env + noise1(s * 4.2, 33 + idx) * 0.9 * env, p.armR[1], p.armR[2] - (0.8 + noise1(s * 4.4, 34) * 0.7) * env];
          p.elbowL += 0.6 * env;
          p.elbowR += 0.6 * env;
          yawAdd += 0.45 * Math.sin(ph * 2 * PI * 1.7) * env;
          p.lean = [p.lean[0] + nz(35, 6, 0.05), p.lean[1], p.lean[2] + nz(36, 6, 0.06)];
          break;
        case "look-around":
          yawAdd += 0.75 * Math.sin(ph * 2 * PI * 0.62) * env;
          break;
        case "sigh": {
          const up = u < 0.4 ? Math.sin((PI * u) / 0.4) : 0;
          const down = smoothstep(0.4, 0.75, u);
          p.chest = [p.chest[0] - 0.1 * up * env + 0.14 * down * env, p.chest[1], p.chest[2]];
          p.neck = [p.neck[0] - 0.08 * up * env + 0.2 * down * env, p.neck[1], p.neck[2]];
          p.armL = [p.armL[0], p.armL[1], p.armL[2] + 0.06 * up * env];
          p.armR = [p.armR[0], p.armR[1], p.armR[2] - 0.06 * up * env];
          faceOpen = Math.max(faceOpen, 0.25 * down * env * (1 - u));
          break;
        }
        case "head-tilt":
          p.neck = [p.neck[0], p.neck[1], p.neck[2] + 0.28 * env];
          break;
        case "double-take": {
          const k = ph < 0.16 ? ease(ph / 0.16) : ph < 0.38 ? 1 : Math.max(0, 1 - (ph - 0.38) / 0.1);
          yawAdd += 0.6 * k * env;
          break;
        }
        case "twist":
          p.wristR = [p.wristR[0], p.wristR[1] + 0.8 * Math.sin(ph * 2 * PI * 3) * env, p.wristR[2]];
          p.wristL = [p.wristL[0], p.wristL[1] - 0.3 * Math.sin(ph * 2 * PI * 3) * env, p.wristL[2]];
          break;
        case "throw": {
          const k = u < 0.3 ? -0.9 * ease(u / 0.3) : u < 0.48 ? lerp(-0.9, 1.6, ease((u - 0.3) / 0.18)) : 1.6 * (1 - ease((u - 0.48) / 0.4));
          p.armR = [p.armR[0] - k * env, p.armR[1], p.armR[2] - 0.25 * env];
          p.elbowR += (u < 0.3 ? 1.3 * ease(u / 0.3) : 1.3 * (1 - ease((u - 0.3) / 0.2))) * env;
          p.chest = [p.chest[0], p.chest[1] - 0.25 * Math.sin(PI * u) * env, p.chest[2]];
          break;
        }
        case "stomp":
          p.elbowL += 0.4 * env;
          p.elbowR += 0.4 * env;
          p.chest = [p.chest[0] + 0.04 * Math.abs(Math.sin(ph * 2 * PI * 2)) * env, p.chest[1], p.chest[2]];
          break;
        case "shrug": {
          const k = Math.sin(PI * u);
          p.chest = [p.chest[0] - 0.05 * k, p.chest[1], p.chest[2]];
          p.armL = [p.armL[0] - 0.15 * k, p.armL[1], p.armL[2] + 0.3 * k];
          p.armR = [p.armR[0] - 0.15 * k, p.armR[1], p.armR[2] - 0.3 * k];
          p.elbowL += 0.8 * k;
          p.elbowR += 0.8 * k;
          p.neck = [p.neck[0], p.neck[1], p.neck[2] + 0.12 * k];
          break;
        }
        case "breathe":
          p.chest = [p.chest[0] - 0.07 * Math.sin(ph * 2 * PI * 1.5) * env, p.chest[1], p.chest[2]];
          p.lean = [p.lean[0] + 0.06 * env, p.lean[1], p.lean[2]];
          faceOpen = Math.max(faceOpen, (0.2 + 0.12 * Math.sin(ph * 2 * PI * 1.5)) * env);
          break;
      }
    }
    rootY -= rootDip;

    // ---- legs; lower the body if a planted foot would be out of reach
    const ballL = new THREE.Vector3(fl.x, fl.y, fl.z);
    const ballR = new THREE.Vector3(fr.x, fr.y, fr.z);
    const toeL = fl.air > 0.02 ? lerp(toe, 0.75, fl.air) : toe;
    const toeR = fr.air > 0.02 ? lerp(toe, 0.75, fr.air) : toe;
    const footH = sit.seat && sit.w > 0.5 ? sit.seat.facing : heading;
    let frames = torsoFrames([cx, rootY, cz], quat, p);
    for (let it = 0; it < 6; it++) {
      let worst = 0;
      for (const [side, ball, tq] of [
        [1, ballL, toeL],
        [-1, ballR, toeR],
      ] as const) {
        const hip = at(frames.pelvis, side === 1 ? RIG.hipL : RIG.hipR);
        const off = new THREE.Vector3(0, FOOT.soleY, FOOT.ballZ).applyEuler(new THREE.Euler(tq, footH, 0, "YXZ"));
        const ankle = ball.clone().sub(off);
        worst = Math.max(worst, hip.distanceTo(ankle) - 0.965 * (RIG.thigh + RIG.shin));
      }
      if (worst <= 0) break;
      rootY -= worst + 0.002;
      frames = torsoFrames([cx, rootY, cz], quat, p);
    }
    legIK(p, frames, 1, ballL, toeL, footH);
    legIK(p, frames, -1, ballR, toeR, footH);

    // ---- head & eyes
    const headT = new THREE.Vector3(headLook[i][0], headLook[i][1], headLook[i][2]);
    const eyeT = new THREE.Vector3(eyeLook[i][0], eyeLook[i][1], eyeLook[i][2]);
    const gw = gazeWAt(s);
    const la = lookAngles(frames, headT);
    const yaw = clamp(la.yaw, -1.25, 1.25);
    const pitch = clamp(la.pitch, -0.6, 0.8);
    p.neck = [lerp(p.neck[0], pitch + p.neck[0] * 0.3, gw), lerp(p.neck[1], yaw, gw) + yawAdd, p.neck[2]];
    // big head turns are shared with the chest
    const share = clamp(Math.abs(p.neck[1]) - 0.7, 0, 0.6) * Math.sign(p.neck[1]);
    if (share) {
      p.chest = [p.chest[0], p.chest[1] + share * 0.6, p.chest[2]];
      p.neck = [p.neck[0], p.neck[1] - share * 0.6, p.neck[2]];
    }
    frames = torsoFrames([cx, rootY, cz], quat, p);

    // ---- hands: pose IK targets, explicit reaches, clapping
    const shapes: [Hand, Hand] = [p.handL, p.handR];
    for (const side of [1, -1] as const) {
      const S = side === 1 ? "L" : "R";
      // pose IK (blended between keys, each in its own frame)
      const k = keyIndex(poseKeys, s);
      const ikOf = (j: number): IkTarget | null => (j < 0 ? null : (POSES[poseKeys[j].name]?.ik?.[S] ?? null));
      const world = (ik: IkTarget) => new THREE.Vector3(...ik.p).applyMatrix4(ik.frame === "head" ? frames.head : frames.chest);
      const cur = ikOf(k);
      const prev = ikOf(k - 1);
      const wk = k === 0 || poseKeys[k].fade <= 0 || s < poseKeys[k].t ? 1 : ease(clamp((s - poseKeys[k].t) / poseKeys[k].fade));
      let w = 0;
      let target: THREE.Vector3 | null = null;
      if (cur && prev) {
        target = world(prev).lerp(world(cur), wk);
        w = 1;
      } else if (cur) {
        target = world(cur);
        w = wk;
      } else if (prev && wk < 1) {
        target = world(prev);
        w = 1 - wk;
      }
      // explicit reaches win
      for (const r of tr.reaches) {
        if (r.hand !== S) continue;
        const rw = smoothstep(r.t0, r.t0 + r.fin, s) * (1 - smoothstep(r.t1 - r.fout, r.t1, s));
        if (rw <= 0.001) continue;
        const tp = targetPos(r.target, s);
        const v = new THREE.Vector3(...tp);
        if (r.off) {
          const l = leftOf(heading);
          const f = fwdOf(heading);
          v.add(new THREE.Vector3(l[0] * r.off[0] + f[0] * r.off[2], r.off[1], l[1] * r.off[0] + f[1] * r.off[2]));
        }
        // the wrist stops a hand's length short of the target
        const sh = at(frames.chest, side === 1 ? RIG.shoulderL : RIG.shoulderR);
        const d = v.clone().sub(sh);
        const L = d.length();
        if (L > 0.12) v.sub(d.multiplyScalar(0.07 / L));
        target = target ? target.clone().lerp(v, rw) : v;
        w = w + (1 - w) * rw;
        if (rw > 0.5) shapes[side === 1 ? 0 : 1] = r.target.kind === "prop" ? "grip" : "open";
      }
      if (clapW > 0) {
        const c = new THREE.Vector3(side * (0.035 + 0.1 * clapOpen), -0.02, 0.38).applyMatrix4(frames.chest);
        target = target ? target.clone().lerp(c, clapW) : c;
        w = w + (1 - w) * clapW;
        shapes[side === 1 ? 0 : 1] = "open";
      }
      if (target && w > 0.001) {
        const ik = { ...p };
        armIK(ik, frames, side, target);
        if (side === 1) {
          p.armL = [lerp(p.armL[0], ik.armL[0], w), lerp(p.armL[1], ik.armL[1], w), lerp(p.armL[2], ik.armL[2], w)];
          p.elbowL = lerp(p.elbowL, ik.elbowL, w);
        } else {
          p.armR = [lerp(p.armR[0], ik.armR[0], w), lerp(p.armR[1], ik.armR[1], w), lerp(p.armR[2], ik.armR[2], w)];
          p.elbowR = lerp(p.elbowR, ik.elbowR, w);
        }
      }
    }
    for (const h of tr.holds) {
      if (s < h.t0 || s >= h.t1) continue;
      if (h.hand === "L") shapes[0] = "grip";
      if (h.hand === "R") shapes[1] = "grip";
    }
    for (const g of tr.gestures) {
      if (s < g.t0 || s > g.t1) continue;
      if (g.name === "wave" || g.name === "shrug" || g.name === "panic") {
        shapes[0] = g.name === "wave" ? shapes[0] : "open";
        shapes[1] = "open";
      }
      if (g.name === "stomp") {
        shapes[0] = "fist";
        shapes[1] = "fist";
      }
    }
    p.handL = shapes[0];
    p.handR = shapes[1];

    // ---- face
    const fv = faceB[i];
    const disc = faceDiscrete(s);
    const fc: Face = { ...NEUTRAL, eyeStyle: disc.eyeStyle, mouth: disc.mouth };
    FACE_NUM.forEach((k, j) => {
      fc[k] = fv[j];
    });
    if (fc.eyeStyle === "normal") {
      const bl = blinkAt(s);
      fc.eyeL *= bl;
      fc.eyeR *= bl;
    }
    const talk = talkAt(s);
    if (talk > 0) fc.open = Math.max(fc.open * 0.5, talk + fc.open * 0.3);
    if (faceOpen > 0) fc.open = Math.max(fc.open, faceOpen);
    const headInv = frames.head.clone().invert();
    const e = eyeT.clone().applyMatrix4(headInv).normalize();
    fc.look = [clamp(Math.atan2(e.x, e.z) / 0.5, -1, 1), clamp(Math.atan2(e.y, Math.hypot(e.x, e.z)) / 0.4, -1, 1)];

    const headW = at(frames.head);
    out.push({
      pos: [cx, rootY, cz],
      heading,
      pose: p,
      face: fc,
      visible: visibleAt(tr, s),
      head: [headW.x, headW.y, headW.z],
      gaze: [headT.x, headT.y, headT.z],
      palmL: fkHand(frames, p, 1).elements.slice(),
      palmR: fkHand(frames, p, -1).elements.slice(),
      chest: frames.chest.elements.slice(),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sampling (linear between baked samples; discrete fields from the nearest)
// ---------------------------------------------------------------------------
const l3 = (a: V3, b: V3, u: number): V3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
const lArr = (a: number[], b: number[], u: number) => a.map((x, i) => lerp(x, b[i], u));

export function sampleActor(frames: ActorFrame[], s: number): ActorFrame {
  const x = clamp(s * RATE, 0, frames.length - 1);
  const i = Math.floor(x);
  const u = x - i;
  const a = frames[i];
  const b = frames[Math.min(frames.length - 1, i + 1)];
  if (u < 1e-4 || a === b) return a;
  const near = u < 0.5 ? a : b;
  const pa = a.pose;
  const pb = b.pose;
  const pose: Pose = {
    lean: l3(pa.lean, pb.lean, u),
    pelvis: l3(pa.pelvis, pb.pelvis, u),
    spine: l3(pa.spine, pb.spine, u),
    chest: l3(pa.chest, pb.chest, u),
    neck: l3(pa.neck, pb.neck, u),
    armL: l3(pa.armL, pb.armL, u),
    elbowL: lerp(pa.elbowL, pb.elbowL, u),
    wristL: l3(pa.wristL, pb.wristL, u),
    armR: l3(pa.armR, pb.armR, u),
    elbowR: lerp(pa.elbowR, pb.elbowR, u),
    wristR: l3(pa.wristR, pb.wristR, u),
    legL: l3(pa.legL, pb.legL, u),
    kneeL: lerp(pa.kneeL, pb.kneeL, u),
    footL: l3(pa.footL, pb.footL, u),
    legR: l3(pa.legR, pb.legR, u),
    kneeR: lerp(pa.kneeR, pb.kneeR, u),
    footR: l3(pa.footR, pb.footR, u),
    handL: near.pose.handL,
    handR: near.pose.handR,
  };
  const face: Face = { ...near.face };
  for (const k of FACE_NUM) face[k] = lerp(a.face[k] as number, b.face[k] as number, u);
  face.look = [lerp(a.face.look[0], b.face.look[0], u), lerp(a.face.look[1], b.face.look[1], u)];
  return {
    pos: l3(a.pos, b.pos, u),
    heading: lerp(a.heading, b.heading, u),
    pose,
    face,
    visible: near.visible,
    head: l3(a.head, b.head, u),
    gaze: l3(a.gaze, b.gaze, u),
    palmL: lArr(a.palmL, b.palmL, u),
    palmR: lArr(a.palmR, b.palmR, u),
    chest: lArr(a.chest, b.chest, u),
  };
}

const bakeCache = new Map<string, Baked>();
/** Bake once per timeline (per browser tab). */
export function getBaked(tl: Timeline): Baked {
  const key = `${tl.id}:${tl.frames}:${tl.sceneDuration}:${JSON.stringify(tl.timemap).length}:${tl.lines.length}`;
  let b = bakeCache.get(key);
  if (!b) {
    b = bakeAll(tl);
    bakeCache.clear();
    bakeCache.set(key, b);
  }
  return b;
}

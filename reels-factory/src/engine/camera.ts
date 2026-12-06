import * as THREE from "three";
import { clamp, lerp, noise1, V3 } from "../lib/anim";
import type { ShotObj } from "../spec/schema";
import { PROP_TYPES } from "../world/propTypes";
import { SETS } from "../world/sets";
import { RIG } from "../character/rig";
import { approxHead, headingAt, visibleAt } from "./approx";
import { approxHands, doorAngle, propAt, propFocus } from "./props";
import type { TBeat, Timeline } from "./types";
import { D2R, ease, fwdOf, leftOf, sceneTime } from "./util";

// =============================================================================
// Shot presets → camera. Framing is computed from where the subjects actually
// are (their heads), so a shot keeps working when the blocking changes. Each
// camera setup is planned once: a steady reference heading (so the camera does
// not swing round when the subject turns), and an angle that keeps furniture
// out of the line of sight. The camera never leaves the room it looks into.
// =============================================================================

export type Cam = { pos: V3; target: V3; fov: number; roll: number; near: number };

/** What the camera needs to know about the scene (baked for rendering, approximate for planning). */
export type Provider = {
  head(id: string, s: number): V3;
  heading(id: string, s: number): number;
  gaze(id: string, s: number): V3;
  prop(id: string, s: number): { focus: V3; dist: number; yaw: number; w?: number; held?: string };
  isActor(id: string): boolean;
};

export function beatAt(tl: Timeline, t: number): TBeat {
  const bs = tl.beats;
  for (let i = bs.length - 1; i >= 0; i--) if (t >= bs[i].t0 - 1e-6) return bs[i];
  return bs[0];
}

/** End of the camera setup a beat belongs to (consecutive beats without a new shot share it). */
export function shotEnd(tl: Timeline, b: TBeat): number {
  let end = b.t1;
  for (const x of tl.beats) if (x.t0 >= b.t0 && x.shotT0 === b.shotT0) end = Math.max(end, x.t1);
  return end;
}

// The cast are cartoon people with big heads (~0.6 m incl. hair), so shots are framed looser than for real actors.
const FRAME: Record<string, { H: number; a: number; camY: number; angle: number }> = {
  // H = vertical extent shown (m), a = where the head centre sits from the top (fraction), camY = camera height rel. to the head
  xclose: { H: 0.64, a: 0.45, camY: 0.0, angle: 6 },
  close: { H: 1.06, a: 0.4, camY: -0.04, angle: 14 },
  medium: { H: 1.56, a: 0.33, camY: -0.12, angle: 16 },
  full: { H: 2.6, a: 0.25, camY: -0.3, angle: 10 },
  wide: { H: 3.8, a: 0.22, camY: 0.0, angle: 0 },
  low: { H: 1.9, a: 0.25, camY: -1.15, angle: 12 },
};

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

function avgHead(p: Provider, id: string, s: number): V3 {
  const a = p.head(id, s - 0.3);
  const b = p.head(id, s);
  const c = p.head(id, s + 0.3);
  return [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4, (a[2] + 2 * b[2] + c[2]) / 4];
}

function wideFor(tl: Timeline, on: string | undefined, p: Provider, s: number): { pos: V3; target: V3; fov: number } {
  let set = tl.sets[0];
  if (on) {
    const bySet = tl.sets.find((x) => x.id === on);
    if (bySet) set = bySet;
    else if (p.isActor(on)) {
      const h = p.head(on, s);
      let bd = 1e9;
      for (const x of tl.sets) {
        const d = Math.hypot(h[0] - x.at[0], h[2] - x.at[1]);
        if (d < bd) {
          bd = d;
          set = x;
        }
      }
    }
  }
  const w = SETS[set.preset].wide;
  return { pos: [w.pos[0] + set.at[0], w.pos[1], w.pos[2] + set.at[1]], target: [w.target[0] + set.at[0], w.target[1], w.target[2] + set.at[1]], fov: w.fov };
}

/** Per-setup decisions: extra yaw (deg) to dodge occluders, steady headings, and the two-shot axis. */
export type ShotPlan = {
  extra: number;
  heading: Record<string, number>;
  axis?: [number, number];
  /** a subject that travels: the camera stays put here and pans (lens chosen for the preset framing mid-way) */
  anchor?: V3;
  panFov?: number;
  /** split screen: added to the preset's head height in frame (the top pane sits under the title and label) */
  aBias?: number;
};
const NO_PLAN: ShotPlan = { extra: 0, heading: {} };

/** Raw camera for a shot at scene time s; u = progress through the shot (0..1), tau = seconds into it. */
export function shotCam(tl: Timeline, shot: ShotObj, p: Provider, s: number, u: number, tau: number, aspect: number, plan: ShotPlan = NO_PLAN): Cam {
  const names = shot.on ? shot.on.split(",").map((x) => x.trim()) : [];
  let pos: V3;
  let target: V3;
  let fov = shot.fov ?? 40;
  const mv = shot.move ?? "none";
  let distK = shot.dist ?? 1;
  let hOff = shot.height ?? 0;
  if (mv === "push") distK *= lerp(1.14, 0.86, ease(u));
  if (mv === "pull") distK *= lerp(0.88, 1.16, ease(u));
  if (mv === "rise") hOff += lerp(-0.35, 0.3, ease(u));
  const orbit = (mv === "orbit" ? lerp(-14, 14, ease(u)) : 0) + plan.extra;
  const drift = mv === "drift" ? lerp(-0.5, 0.5, ease(u)) : 0;
  const narrow = aspect < 1;
  const angle = shot.angle;

  const single = (id: string, type: keyof typeof FRAME) => {
    const F0 = FRAME[type];
    const F = { ...F0, a: F0.a + (plan.aBias ?? 0) };
    const head = avgHead(p, id, s);
    const h = plan.heading[id] ?? p.heading(id, s);
    const H = F.H * (narrow ? 1 : 0.82);
    // look room: shift the frame a little towards where the face points (a share of the frame width)
    const g = p.gaze(id, s);
    const gv: [number, number] = [g[0] - head[0], g[2] - head[2]];
    const gl = Math.hypot(gv[0], gv[1]);
    // close-ups aim at the face itself (on the side of the head it points to), wider shots leave look room
    const room = gl > 0.05 ? (type === "close" || type === "xclose" ? 0.16 : 0.12 * H * Math.min(1, aspect)) : 0;
    const fx = gl > 0.05 ? (gv[0] / gl) * room : 0;
    const fz = gl > 0.05 ? (gv[1] / gl) * room : 0;
    if (plan.anchor) {
      // panning from a fixed spot: aim at the subject, the lens set for the preset framing at mid-shot
      fov = (plan.panFov ?? fov) / distK;
      pos = [plan.anchor[0], plan.anchor[1] + hOff, plan.anchor[2]];
      const dist = Math.hypot(head[0] - pos[0], head[1] - pos[1], head[2] - pos[2]);
      const Hc = 2 * dist * Math.tan((fov * D2R) / 2);
      target = [head[0] + fx * 0.6, head[1] - (0.5 - F.a) * Hc, head[2] + fz * 0.6];
      return;
    }
    const d = (H / (2 * Math.tan((fov * D2R) / 2))) * distK;
    const ang = (angle ?? F.angle) + orbit;
    const dir = fwdOf(h + ang * D2R);
    const l = leftOf(h + ang * D2R);
    target = [head[0] + fx, head[1] - (0.5 - F.a) * H, head[2] + fz];
    pos = [head[0] + dir[0] * d + l[0] * drift * d * 0.3 + fx, head[1] + F.camY + hOff, head[2] + dir[1] * d + l[1] * drift * d * 0.3 + fz];
    target = [target[0] + l[0] * drift * d * 0.15, target[1], target[2] + l[1] * drift * d * 0.15];
  };

  switch (shot.type) {
    case "xclose":
    case "close":
    case "medium":
    case "full":
    case "low":
      single(names[0], shot.type);
      break;
    case "wide": {
      if (names[0] && p.isActor(names[0]) && !tl.sets.some((x) => x.id === names[0])) {
        single(names[0], "wide");
        break;
      }
      const w = wideFor(tl, names[0], p, s);
      fov = shot.fov ?? w.fov;
      const off = sub(w.pos, w.target);
      const a = ((angle ?? 0) + orbit) * D2R;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rx = off[0] * ca + off[2] * sa;
      const rz = -off[0] * sa + off[2] * ca;
      pos = [w.target[0] + rx * distK, w.target[1] + off[1] * distK + hOff, w.target[2] + rz * distK];
      target = [...w.target];
      if (drift) {
        const l = leftOf(Math.atan2(rx, rz));
        pos = [pos[0] + l[0] * drift * 0.6, pos[1], pos[2] + l[1] * drift * 0.6];
        target = [target[0] + l[0] * drift * 0.3, target[1], target[2] + l[1] * drift * 0.3];
      }
      if (!narrow) fov *= 0.8;
      break;
    }
    case "two": {
      const A = avgHead(p, names[0], s);
      const B = avgHead(p, names[1] ?? names[0], s);
      const mid: V3 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
      // look across the line between them, from the side the room's default camera is on
      const ab: [number, number] = plan.axis ?? [B[0] - A[0], B[2] - A[2]];
      const L = Math.hypot(ab[0], ab[1]) || 1;
      let n: [number, number] = [-ab[1] / L, ab[0] / L];
      const w = wideFor(tl, names[0], p, s);
      if (n[0] * (w.pos[0] - mid[0]) + n[1] * (w.pos[2] - mid[2]) < 0) n = [-n[0], -n[1]];
      const base = Math.atan2(n[0], n[1]);
      // portrait frames are narrow: look more along the line so the pair overlaps in depth
      const ang = base + ((angle ?? (narrow ? 48 : 22)) + orbit) * D2R;
      const dir = fwdOf(ang);
      const right = leftOf(ang);
      const gap = Math.hypot(B[0] - A[0], B[2] - A[2]);
      const spread = Math.abs(((B[0] - A[0]) * right[0] + (B[2] - A[2]) * right[1]) / (gap || 1)) * gap;
      fov = shot.fov ?? 42;
      const H = Math.max(narrow ? 2.1 : 1.4, (spread + 1.1) / aspect);
      const d = (H / (2 * Math.tan((fov * D2R) / 2))) * distK;
      target = [mid[0], mid[1] - 0.2 * H, mid[2]];
      pos = [mid[0] + dir[0] * d, mid[1] - 0.15 + hOff, mid[2] + dir[1] * d];
      break;
    }
    case "ots": {
      const A = avgHead(p, names[0], s);
      const B = avgHead(p, names[1] ?? names[0], s);
      const ab: [number, number] = [B[0] - A[0], B[2] - A[2]];
      const L = Math.hypot(ab[0], ab[1]) || 1;
      const dir: [number, number] = [ab[0] / L, ab[1] / L];
      const side = (angle ?? 1) >= 0 ? 1 : -1;
      const l: [number, number] = [dir[1] * side, -dir[0] * side];
      fov = shot.fov ?? 38;
      pos = [A[0] - dir[0] * 0.75 * distK + l[0] * 0.4, A[1] + 0.08 + hOff, A[2] - dir[1] * 0.75 * distK + l[1] * 0.4];
      target = [B[0], B[1] - 0.16, B[2]];
      break;
    }
    case "insert": {
      const id = names[0];
      if (p.isActor(id)) {
        single(id, "xclose");
        break;
      }
      const f = p.prop(id, s);
      fov = shot.fov ?? 38;
      // portrait frames are narrow: back off until the prop fits the width
      const fit = (f.w ?? 0.3) / (0.8 * 2 * Math.tan((fov * D2R) / 2) * Math.min(1, aspect));
      const d = Math.max(f.dist, fit) * distK;
      if (f.held) {
        // over the holder's shoulder, onto what's in the hand
        const hd = avgHead(p, f.held, s);
        const v = sub(hd, f.focus);
        const k = d / Math.max(0.05, len(v));
        pos = [f.focus[0] + v[0] * k * 0.9, f.focus[1] + v[1] * k * 0.9 + 0.04 + hOff, f.focus[2] + v[2] * k * 0.9];
      } else {
        const ang = f.yaw + ((angle ?? 0) + orbit) * D2R;
        const dir = fwdOf(ang);
        pos = [f.focus[0] + dir[0] * d, f.focus[1] + 0.12 * d + hOff, f.focus[2] + dir[1] * d];
      }
      target = [...f.focus];
      break;
    }
    case "top": {
      const head = avgHead(p, names[0], s);
      const h = plan.heading[names[0]] ?? p.heading(names[0], s);
      const dir = fwdOf(h + ((angle ?? 0) + orbit) * D2R);
      fov = shot.fov ?? 50;
      pos = [head[0] + dir[0] * 0.9 * distK, head[1] + 2.1 * distK + hOff, head[2] + dir[1] * 0.9 * distK];
      target = [head[0], head[1] - 0.8, head[2]];
      break;
    }
    case "pov": {
      const head = p.head(names[0], s);
      const g = p.gaze(names[0], s);
      const v = sub(g, head);
      // just in front of the face: closer in, the lens would sit inside the big toon head
      const k = (RIG.headR + 0.1) / Math.max(0.01, len(v));
      fov = shot.fov ?? 50;
      pos = [head[0] + v[0] * k, head[1] + 0.03 + hOff, head[2] + v[2] * k];
      target = g;
      break;
    }
    case "fixed":
    default:
      pos = shot.pos ?? [0, 1.5, 4];
      target = shot.target ?? [0, 1, 0];
      break;
  }

  if (mv === "crash") {
    // snap in towards the face; close-ups have little room left in a portrait frame
    const k = ease(clamp(tau / 0.22));
    const z = ({ xclose: 0.9, close: 0.8, medium: 0.68 } as Record<string, number>)[shot.type] ?? 0.62;
    fov *= lerp(1, z, k);
  }
  let roll = (shot.dutch ?? 0) * D2R;
  // handheld: a breath of movement; more when asked to shake
  const d = len(sub(pos!, target!));
  const amp = mv === "shake" ? 0.035 : mv === "crash" ? 0.012 * Math.exp(-Math.max(0, tau - 0.22) * 4) : 0.0035;
  const jt = tau * (mv === "shake" ? 9 : 0.6);
  target = [target![0] + noise1(jt, 11) * amp * d, target![1] + noise1(jt, 12) * amp * d, target![2] + noise1(jt, 13) * amp * d];
  roll += noise1(jt, 14) * (mv === "shake" ? 0.02 : 0.002);
  return { pos: pos!, target, fov, roll, near: clamp(d * 0.03, 0.015, 0.12) };
}

// ---------------------------------------------------------------------------
// Staying inside the room, and seeing past the furniture
// ---------------------------------------------------------------------------
/** If the target is inside a room and the camera is not, slide the camera in along its ray (widening the lens to keep the framing). */
export function keepInside(tl: Timeline, c: Cam): Cam {
  for (const st of tl.sets) {
    const room = SETS[st.preset].room;
    if (!room) continue;
    const m = 0.18;
    const x0 = st.at[0] - room.w / 2 + m;
    const x1 = st.at[0] + room.w / 2 - m;
    const z0 = st.at[1] - room.d / 2 + m;
    const z1 = st.at[1] + room.d / 2 - m;
    const y1 = room.h - 0.12;
    // only rooms the subject is in (standing in a doorway counts)
    if (c.target[0] < x0 - 0.9 || c.target[0] > x1 + 0.9 || c.target[2] < z0 - 0.9 || c.target[2] > z1 + 0.9) continue;
    // a target in a doorway is framed from inside: move the aim (and the camera with it) into the room
    const tgt: V3 = [clamp(c.target[0], x0, x1), c.target[1], clamp(c.target[2], z0, z1)];
    const pos0: V3 = [c.pos[0] + tgt[0] - c.target[0], c.pos[1], c.pos[2] + tgt[2] - c.target[2]];
    const [tx, ty, tz] = tgt;
    const v = sub(pos0, tgt);
    let k = 1;
    if (pos0[0] > x1) k = Math.min(k, (x1 - tx) / v[0]);
    if (pos0[0] < x0) k = Math.min(k, (x0 - tx) / v[0]);
    if (pos0[2] > z1) k = Math.min(k, (z1 - tz) / v[2]);
    if (pos0[2] < z0) k = Math.min(k, (z0 - tz) / v[2]);
    if (pos0[1] > y1 && v[1] > 0) k = Math.min(k, (y1 - ty) / v[1]);
    if (k >= 1 && tgt[0] === c.target[0] && tgt[2] === c.target[2]) return c;
    k = clamp(k, 0.12, 1);
    // widen the lens a little to keep some of the framing, then let the subject come closer
    const fov = k < 1 ? Math.min(Math.min(78, c.fov * 1.45), (2 * Math.atan(Math.tan((c.fov * D2R) / 2) / k)) / D2R) : c.fov;
    return { ...c, pos: [tx + v[0] * k, ty + v[1] * k, tz + v[2] * k], target: tgt, fov };
  }
  return c;
}

type OBox = { id: string; inv: THREE.Matrix4; lo: V3; hi: V3; actor?: boolean };
const OCCLUDER_SKIP = new Set(["rug", "floor-lamp", "keyboard", "papers", "mug", "tiny-item", "phone", "passport", "clipboard", "jar", "plates", "clothes"]);
const ONE = new THREE.Vector3(1, 1, 1);
const baseM = (pos: V3, rot: number, scale: number) => new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot * D2R), ONE.clone().multiplyScalar(scale));

/** Furniture that can block a sight line at scene time s, as oriented boxes (doors swing). */
function occluders(tl: Timeline, s: number, hands: ReturnType<typeof approxHands>): OBox[] {
  const out: OBox[] = [];
  for (const P of Object.values(tl.props)) {
    if (P.hidden || P.heldBy || OCCLUDER_SKIP.has(P.type)) continue;
    const ty = PROP_TYPES[P.type];
    if (!ty || ty.wallY !== undefined) continue;
    if (P.events.some((e) => e.kind === "grab" || e.kind === "place" || e.kind === "move")) continue;
    const [w, h, d] = ty.size;
    if (P.type === "door") {
      const st = propAt(tl, P.id, s, hands);
      if (!st.visible) continue;
      const m = baseM(P.base.pos, P.base.rot, P.scale)
        .multiply(new THREE.Matrix4().makeTranslation(-w / 2, 0, 0))
        .multiply(new THREE.Matrix4().makeRotationY(-doorAngle(Number(st.state.open ?? 0))));
      out.push({ id: P.id, inv: m.invert(), lo: [0.04, 0.05, -0.04], hi: [w - 0.04, 2.0, 0.04] });
      continue;
    }
    if (h * P.scale < 0.4) continue;
    // counters carry wall cabinets above: treat them as full height
    const top = P.type === "counter" ? 2.2 : h * 0.95;
    out.push({ id: P.id, inv: baseM(P.base.pos, P.base.rot, P.scale).invert(), lo: [-w * 0.45, 0.05, -d * 0.45], hi: [w * 0.45, top, d * 0.45] });
  }
  // other people block the view too
  for (const A of Object.values(tl.actors)) {
    if (!visibleAt(A, s)) continue;
    const h = approxHead(A, s);
    // wide enough for the big toon head (radius RIG.headR)
    const r = RIG.headR + 0.03;
    out.push({ id: A.id, inv: new THREE.Matrix4().makeTranslation(-h[0], 0, -h[2]), lo: [-r, 0.1, -r], hi: [r, h[1] + 0.1, r], actor: true });
  }
  return out;
}

/** Does the segment a→b pass through any of the boxes? */
function blocked(boxes: OBox[], a: V3, b: V3, ignore: Set<string>): boolean {
  for (const o of boxes) {
    if (ignore.has(o.id)) continue;
    const A = new THREE.Vector3(...a).applyMatrix4(o.inv).toArray() as V3;
    const B = new THREE.Vector3(...b).applyMatrix4(o.inv).toArray() as V3;
    const { lo, hi } = o;
    // furniture the subject is sitting in or standing at is not in the way (a person standing next to them still is)
    const m = 0.35;
    if (!o.actor && B[0] > lo[0] - m && B[0] < hi[0] + m && B[2] > lo[2] - m && B[2] < hi[2] + m && B[1] < hi[1] + 0.6) continue;
    let t0 = 0.02;
    let t1 = 0.94; // ignore the last bit next to the subject
    let hit = true;
    for (let k = 0; k < 3 && hit; k++) {
      const dv = B[k] - A[k];
      if (Math.abs(dv) < 1e-9) {
        if (A[k] < lo[k] || A[k] > hi[k]) hit = false;
        continue;
      }
      let ta = (lo[k] - A[k]) / dv;
      let tb = (hi[k] - A[k]) / dv;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) hit = false;
    }
    if (hit) return true;
  }
  return false;
}

/** Which way a face points (body heading turned towards what the head is looking at). */
function faceHeading(tl: Timeline, id: string, s: number): number {
  const tr = tl.actors[id];
  const h = headingAt(tr, s);
  let lk: (typeof tr.looks)[number] | null = null;
  for (const l of tr.looks) {
    if (l.t <= s) lk = l;
    else break;
  }
  if (!lk || !lk.target || lk.eyesOnly) return h;
  let tp: V3 | null = null;
  if (lk.target.kind === "actor" && tl.actors[lk.target.id]) tp = approxHead(tl.actors[lk.target.id], s);
  else if (lk.target.kind === "point") tp = lk.target.p;
  if (!tp) return h;
  const hd = approxHead(tr, s);
  if (Math.hypot(tp[0] - hd[0], tp[2] - hd[2]) < 0.2) return h;
  const want = Math.atan2(tp[0] - hd[0], tp[2] - hd[2]);
  const d = Math.atan2(Math.sin(want - h), Math.cos(want - h));
  return h + clamp(d, -1.25, 1.25);
}

function approxProvider(tl: Timeline): Provider {
  const hands = approxHands(tl);
  return {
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
}

const plans = new WeakMap<Timeline, Map<string, ShotPlan>>();
/** Plan a camera setup once (deterministic: uses the closed-form blocking, not the render). */
export function planShot(tl: Timeline, b: TBeat, pane: number, aspect: number, debug?: string[]): ShotPlan {
  let cache = plans.get(tl);
  if (!cache) {
    cache = new Map();
    plans.set(tl, cache);
  }
  const key = `${b.shotT0}|${pane}|${aspect.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit && !debug) return hit;
  const shot = b.shots[Math.min(pane, b.shots.length - 1)];
  const t1 = shotEnd(tl, b);
  const ap = approxProvider(tl);
  const times = [0.04, 0.25, 0.5, 0.75, 0.96].map((k) => b.shotT0 + (t1 - b.shotT0) * k);
  const ss = times.map((t) => sceneTime(tl.timemap, t));
  const hands = approxHands(tl);
  const boxes = ss.map((s) => occluders(tl, s, hands));
  const names = (shot.on ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const plan: ShotPlan = { extra: 0, heading: {}, aBias: b.shots.length > 1 && pane === 0 ? 0.2 : 0 };
  for (const id of names) {
    if (!tl.actors[id]) continue;
    let sx = 0;
    let cx = 0;
    for (const s of ss) {
      const h = faceHeading(tl, id, s);
      sx += Math.sin(h);
      cx += Math.cos(h);
    }
    plan.heading[id] = Math.atan2(sx, cx);
  }
  if (shot.type === "two" && names.length > 1 && tl.actors[names[0]] && tl.actors[names[1]]) {
    let ax = 0;
    let az = 0;
    for (const s of ss) {
      const A = ap.head(names[0], s);
      const B = ap.head(names[1], s);
      ax += B[0] - A[0];
      az += B[2] - A[2];
    }
    if (Math.hypot(ax, az) > 1e-3) plan.axis = [ax, az];
  }
  // a subject that travels far within one setup: pick a spot to pan from instead of dollying into walls
  const SINGLE = ["xclose", "close", "medium", "full", "low"];
  if (SINGLE.includes(shot.type) && names[0] && tl.actors[names[0]] && shot.angle === undefined) {
    const id = names[0];
    const hs = ss.map((s) => ap.head(id, s));
    let travel = 0;
    for (const a of hs) for (const c of hs) travel = Math.max(travel, Math.hypot(a[0] - c[0], a[2] - c[2]));
    if (travel > 1.2) {
      const F = FRAME[shot.type];
      const narrow = aspect < 1;
      const H = F.H * (narrow ? 1 : 0.82);
      const fov0 = shot.fov ?? 40;
      const dFrame = H / (2 * Math.tan((fov0 * D2R) / 2));
      const C: V3 = [hs.reduce((q, h) => q + h[0], 0) / hs.length, hs.reduce((q, h) => q + h[1], 0) / hs.length, hs.reduce((q, h) => q + h[2], 0) / hs.length];
      const first = hs[0];
      const last = hs[hs.length - 1];
      const th = Math.atan2(last[0] - first[0], last[2] - first[2]);
      let best: { P: V3; cost: number } | null = null;
      for (const side of [1, -1])
        for (const beta of [0, 30, -30, 55, -55]) {
          const ph = th + (side * 90 + beta) * D2R;
          const f = fwdOf(ph);
          const D = Math.max(dFrame * 1.1, 1.6);
          const raw: Cam = { pos: [C[0] + f[0] * D, C[1] + F.camY, C[2] + f[1] * D], target: C, fov: fov0, roll: 0, near: 0.05 };
          const P = keepInside(tl, raw).pos;
          let cost = 0;
          let dmin = 1e9;
          let dmax = 0;
          ss.forEach((sv, i) => {
            const h = hs[i];
            const dd = Math.hypot(P[0] - h[0], P[2] - h[2]);
            dmin = Math.min(dmin, dd);
            dmax = Math.max(dmax, dd);
            if (blocked(boxes[i], P, h, new Set([id]))) cost += 1;
            if (blocked(boxes[i], P, [h[0], h[1] - 0.45, h[2]], new Set([id]))) cost += 1;
            const view = Math.atan2(P[0] - h[0], P[2] - h[2]);
            const fh = faceHeading(tl, id, sv);
            const off = Math.abs(Math.atan2(Math.sin(view - fh), Math.cos(view - fh)));
            cost += 1.3 * Math.max(0, (off - Math.PI / 2) / (Math.PI / 2));
          });
          if (dmin < 1.1) cost += 3 * (1.1 - dmin);
          cost += 0.3 * (dmax / Math.max(0.3, dmin) - 1) + Math.abs(beta) * 0.003;
          debug?.push(`pan side ${side} beta ${beta}: cost ${cost.toFixed(2)} dmin ${dmin.toFixed(2)} dmax ${dmax.toFixed(2)}`);
          if (!best || cost < best.cost) best = { P, cost };
        }
      if (best) {
        plan.anchor = best.P;
        const dC = Math.max(0.6, Math.hypot(best.P[0] - C[0], best.P[1] - C[1], best.P[2] - C[2]));
        plan.panFov = clamp((2 * Math.atan(H / (2 * dC))) / D2R, 22, 70);
      }
    }
  }
  // look for a clear line of sight (unless the spec pinned the angle, or the camera pans from a chosen spot)
  const dodge = !plan.anchor && ["xclose", "close", "medium", "full", "low", "two", "insert"].includes(shot.type) && shot.angle === undefined && names.length > 0;
  if (dodge) {
    const ignore = new Set(names);
    const subjects = (s: number): V3[] =>
      names.flatMap((id): V3[] => {
        if (tl.actors[id]) {
          const h = ap.head(id, s);
          return [h, [h[0], h[1] - 0.45, h[2]]];
        }
        if (tl.props[id]) return [ap.prop(id, s).focus];
        return [];
      });
    // cost = blocked sight lines + how far the camera had to be pulled in off a wall + a little for turning away from the brief
    const score = (extra: number) => {
      let n = 0;
      const parts = [0, 0, 0];
      ss.forEach((s, i) => {
        const u = (times[i] - b.shotT0) / Math.max(0.1, t1 - b.shotT0);
        const raw = shotCam(tl, shot, ap, s, u, times[i] - b.shotT0, aspect, { ...plan, extra });
        const c = keepInside(tl, raw);
        const moved = len(sub(c.pos, raw.pos)) / Math.max(0.3, len(sub(raw.pos, raw.target)));
        // a camera eased in off a wall is fine; one squeezed onto the subject is not
        const wallCost = Math.min(1.2, Math.max(0, moved - 0.25) * 1.6);
        n += wallCost;
        parts[0] += wallCost;
        for (const q of subjects(s))
          if (blocked(boxes[i], c.pos, q, ignore)) {
            n++;
            parts[1]++;
          }
        // someone else's head half across a face: test the sides of each face too (against people only)
        const people = boxes[i].filter((o) => o.actor);
        for (const id of names) {
          if (!tl.actors[id] || !people.length) continue;
          const h = ap.head(id, s);
          const v = sub(h, c.pos);
          const L = Math.hypot(v[0], v[2]) || 1;
          for (const k of [-0.2, 0.2]) {
            const q: V3 = [h[0] - (v[2] / L) * k, h[1], h[2] + (v[0] / L) * k];
            if (blocked(people, c.pos, q, ignore)) {
              n += 0.4;
              parts[1] += 0.4;
            }
          }
        }
        // faces sell the joke: seeing someone from behind costs a little
        for (const id of names) {
          if (!tl.actors[id]) continue;
          const h = ap.head(id, s);
          const view = Math.atan2(c.pos[0] - h[0], c.pos[2] - h[2]);
          const fh = faceHeading(tl, id, s);
          const off = Math.abs(Math.atan2(Math.sin(view - fh), Math.cos(view - fh)));
          const backCost = (1.3 * Math.max(0, (off - Math.PI / 2) / (Math.PI / 2))) / names.length;
          n += backCost;
          parts[2] += backCost;
        }
      });
      debug?.push(`extra ${extra}: wall ${parts[0].toFixed(2)} blocked ${parts[1]} back ${parts[2].toFixed(2)}`);
      return n + Math.abs(extra) * 0.004;
    };
    let best = { extra: 0, n: score(0) };
    if (best.n > 0.05) {
      for (const e of [20, -20, 40, -40, 65, -65, 90, -90, 120, -120, 150, -150]) {
        const n = score(e);
        if (n < best.n) best = { extra: e, n };
      }
    }
    plan.extra = best.extra;
  }
  cache.set(key, plan);
  return plan;
}

export function cameraAt(tl: Timeline, p: Provider, t: number, pane: number, aspect: number): Cam {
  const b = beatAt(tl, t);
  const shot = b.shots[Math.min(pane, b.shots.length - 1)];
  const t1 = shotEnd(tl, b);
  const u = clamp((t - b.shotT0) / Math.max(0.1, t1 - b.shotT0));
  const s = sceneTime(tl.timemap, t);
  const plan = planShot(tl, b, pane, aspect);
  const cam = keepInside(tl, shotCam(tl, shot, p, s, u, t - b.shotT0, aspect, plan));
  if (b.fx.includes("shake")) {
    const k = Math.exp(-Math.max(0, t - b.t0) * 3);
    const d = len(sub(cam.pos, cam.target));
    cam.target = [cam.target[0] + noise1(t * 14, 21) * 0.03 * d * k, cam.target[1] + noise1(t * 14, 22) * 0.03 * d * k, cam.target[2]];
    cam.roll += noise1(t * 12, 23) * 0.03 * k;
  }
  return cam;
}

/** For tests: is there a clear view from a camera to a point? */
export const lineOfSight = (tl: Timeline, from: V3, to: V3, s = 0) => !blocked(occluders(tl, s, approxHands(tl)), from, to, new Set());

import { clamp, lerp } from "../lib/anim";
import type { Footstep, GaitKind, V2 } from "./types";
import { add2, dist2, ease, headingTo, leftOf, mul2, nearAngle, sub2, wrapAngle } from "./util";

// =============================================================================
// Footstep planning. Characters walk on explicit footsteps; the body is carried
// by the feet (see bake.ts). A "step" position is the ball of the foot.
// =============================================================================
export const GAIT: Record<GaitKind, { d: number; interval: number; swing: number; lift: number }> = {
  walk: { d: 0.4, interval: 0.48, swing: 0.44, lift: 0.085 },
  run: { d: 0.72, interval: 0.29, swing: 0.36, lift: 0.16 },
  sneak: { d: 0.34, interval: 0.78, swing: 0.52, lift: 0.14 },
  shuffle: { d: 0.2, interval: 0.3, swing: 0.28, lift: 0.045 },
};
/** Lateral offset of each foot from the body's centre line. */
export const HALF_STANCE = 0.11;

export type Feet = { L: V2; R: V2 };
export const feetFor = (pos: V2, h: number): Feet => ({ L: add2(pos, mul2(leftOf(h), HALF_STANCE)), R: add2(pos, mul2(leftOf(h), -HALF_STANCE)) });
export const midFeet = (f: Feet): V2 => [(f.L[0] + f.R[0]) / 2, (f.L[1] + f.R[1]) / 2];

export type Plan = {
  steps: Footstep[];
  headings: { t: number; h: number; dur: number }[];
  end: number;
  pos: V2;
  heading: number;
  feet: Feet;
};

/** Turn on the spot: small shuffle steps realign the feet with the new heading. */
export function planTurn(feet: Feet, heading: number, target: number, t0: number): Plan {
  const to = nearAngle(heading, target);
  const delta = Math.abs(to - heading);
  const pos = midFeet(feet);
  const out: Plan = { steps: [], headings: [], end: t0, pos, heading: to, feet };
  if (delta < 0.02) return out;
  const dur = 0.25 + 0.32 * delta;
  out.headings.push({ t: t0, h: to, dur });
  if (delta < 0.4) {
    out.end = t0 + dur;
    out.feet = feetFor(pos, to);
    return out;
  }
  // lead with the foot on the side we turn towards
  const first: "L" | "R" = wrapAngle(to - heading) > 0 ? "L" : "R";
  const n = delta > 2.1 ? 2 : 1;
  let f = { ...feet };
  let t = t0 + 0.04;
  for (let k = 1; k <= n; k++) {
    const h = lerp(heading, to, k / n);
    const want = feetFor(pos, h);
    for (const side of [first, first === "L" ? "R" : "L"] as const) {
      out.steps.push({ side, t0: t, t1: t + GAIT.shuffle.swing, to: want[side], lift: GAIT.shuffle.lift, kind: "shuffle" });
      f = { ...f, [side]: want[side] };
      t += dur / (2 * n);
    }
  }
  out.end = Math.max(t0 + dur, out.steps[out.steps.length - 1].t1);
  out.feet = f;
  return out;
}

/**
 * Walk (run, sneak) along a polyline from where the feet are now. The feet land
 * alternately on either side of the path; the body turns into each segment.
 * `finalHeading` turns the closing step (and, if needed, one more) to face it.
 */
export function planWalk(feet: Feet, heading: number, path: V2[], kind: GaitKind, t0: number, finalHeading?: number): Plan {
  const g = GAIT[kind];
  const start = midFeet(feet);
  const pts: V2[] = [start];
  for (const p of path) if (dist2(p, pts[pts.length - 1]) > 0.04) pts.push(p);
  if (pts.length < 2) return finalHeading === undefined ? { steps: [], headings: [], end: t0, pos: start, heading, feet } : planTurn(feet, heading, finalHeading, t0);

  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist2(pts[i - 1], pts[i]));
  const L = cum[cum.length - 1];
  const segDir = (i: number) => headingTo(pts[i], pts[i + 1]);
  const at = (s: number): { p: V2; seg: number } => {
    let i = 0;
    while (i < pts.length - 2 && s > cum[i + 1]) i++;
    const u = clamp((s - cum[i]) / Math.max(1e-6, cum[i + 1] - cum[i]));
    return { p: [lerp(pts[i][0], pts[i + 1][0], u), lerp(pts[i][1], pts[i + 1][1], u)], seg: i };
  };

  const n = Math.max(1, Math.ceil(L / g.d - 0.15));
  const d = L / n;
  let h = nearAngle(heading, segDir(0));
  const turn0 = Math.abs(h - heading);
  const out: Plan = { steps: [], headings: [{ t: t0, h, dur: 0.22 + 0.3 * turn0 }], end: t0, pos: pts[pts.length - 1], heading: h, feet };
  // lead with the foot that is further back along the way we go (it's free to swing)
  const dir: V2 = [Math.sin(h), Math.cos(h)];
  const proj = (p: V2) => p[0] * dir[0] + p[1] * dir[1];
  let side: "L" | "R" = proj(feet.L) < proj(feet.R) - 0.02 ? "L" : "R";
  // a sharp initial turn costs a moment before the first step
  let t = t0 + 0.06 + 0.12 * clamp(turn0 / 1.6);
  let lastSeg = 0;
  const f: Feet = { ...feet };
  const lift = (k: number) => g.lift * (k === 1 ? 0.8 : 1);
  for (let k = 1; k <= n + 1; k++) {
    const s = Math.min(L, k * d);
    const { p, seg } = at(s);
    if (seg !== lastSeg) {
      h = nearAngle(h, segDir(seg));
      out.headings.push({ t: t - 0.1, h, dur: 0.38 });
      lastSeg = seg;
    }
    const closing = k === n + 1;
    const hd = closing && finalHeading !== undefined ? nearAngle(h, finalHeading) : nearAngle(h, segDir(seg));
    const sign = side === "L" ? 1 : -1;
    const to = add2(p, mul2(leftOf(hd), sign * HALF_STANCE));
    const kk: GaitKind = closing ? (kind === "run" ? "walk" : kind) : kind;
    const swing = closing ? Math.min(GAIT[kk].swing, 0.4) : g.swing;
    out.steps.push({ side, t0: t, t1: t + swing, to, lift: closing ? Math.min(lift(k), 0.07) : lift(k), kind: kk });
    f[side] = to;
    side = side === "L" ? "R" : "L";
    // a run decelerates over its last two steps
    t += kind === "run" && k >= n - 1 ? g.interval * 1.45 : g.interval;
  }
  out.end = out.steps[out.steps.length - 1].t1;
  out.feet = f;
  out.heading = h;
  if (finalHeading !== undefined) {
    const to = nearAngle(h, finalHeading);
    if (Math.abs(to - h) > 0.05) {
      out.headings.push({ t: out.end - 0.35, h: to, dur: 0.3 + 0.3 * Math.abs(to - h) });
      out.heading = to;
      // the foot that is still turned the old way follows
      if (Math.abs(to - h) > 0.5) {
        const want = feetFor(out.pos, to);
        out.steps.push({ side, t0: out.end - 0.05, t1: out.end + 0.25, to: want[side], lift: GAIT.shuffle.lift, kind: "shuffle" });
        f[side] = want[side];
        out.end += 0.25;
      }
    }
  }
  return out;
}

/** Stomp in place (frustration / impatience): quick alternating lifts. */
export function planStomp(feet: Feet, t0: number, dur: number): Footstep[] {
  const out: Footstep[] = [];
  let side: "L" | "R" = "R";
  for (let t = t0; t + 0.22 <= t0 + dur; t += 0.25) {
    out.push({ side, t0: t, t1: t + 0.22, to: feet[side], lift: 0.12, kind: "shuffle" });
    side = side === "L" ? "R" : "L";
  }
  return out;
}

export type FootState = { x: number; y: number; z: number; air: number };

/** Where a foot is at scene time t (ball of the foot), and how far into its swing. */
export function footAt(steps: Footstep[], side: "L" | "R", start: V2, t: number): FootState {
  let pos = start;
  for (const s of steps) {
    if (s.side !== side) continue;
    if (t >= s.t1) {
      pos = s.to;
      continue;
    }
    if (t < s.t0) break;
    const u = (t - s.t0) / (s.t1 - s.t0);
    const k = ease(u);
    return { x: lerp(pos[0], s.to[0], k), y: s.lift * Math.pow(Math.sin(Math.PI * u), 0.85), z: lerp(pos[1], s.to[1], k), air: Math.sin(Math.PI * u) };
  }
  return { x: pos[0], y: 0, z: pos[1], air: 0 };
}

/** Shortest distance from a point to a polyline (for "will I bump into it" checks). */
export const pathLength = (from: V2, path: V2[]) => {
  let L = 0;
  let p = from;
  for (const q of path) {
    L += dist2(p, q);
    p = q;
  }
  return L;
};
export { sub2 };

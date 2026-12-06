import { clamp, lerp, V3 } from "../lib/anim";
import { feetFor, footAt } from "./gait";
import type { ActorTrack, SeatRef } from "./types";
import { ease, fwdOf } from "./util";

// Cheap, closed-form estimates of where an actor is (no dynamics, no IK).
// Used for gaze/reach targets between actors and for camera framing guesses,
// which would otherwise depend on each other in circles.

export const STAND_Y = 0.955; // belly centre when standing
export const HEAD_UP = 0.67; // belly centre → head centre
export const SEAT_UP = 0.26; // seat surface → belly centre
export const SEAT_FWD = 0.06; // seat point → belly centre (forward)

export function headingAt(tr: ActorTrack, s: number): number {
  let h = tr.start.heading;
  for (const k of tr.headings) {
    if (s < k.t) break;
    const u = ease(clamp((s - k.t) / Math.max(1e-3, k.dur)));
    h = lerp(h, k.h, u);
  }
  return h;
}

/** 0 = standing, 1 = seated (with the seat it refers to). */
export function sitAt(tr: ActorTrack, s: number): { w: number; seat?: SeatRef } {
  let w = tr.start.seat ? 1 : 0;
  let seat = tr.start.seat;
  for (const m of tr.modes) {
    if (s < m.t) break;
    const u = ease(clamp((s - m.t) / Math.max(1e-3, m.dur)));
    if (m.mode === "sit") {
      seat = m.seat;
      w = u;
    } else w = 1 - u;
  }
  return { w, seat };
}

export function jumpAt(tr: ActorTrack, s: number): number {
  let y = 0;
  for (const j of tr.jumps) {
    if (s < j.t - 0.2 || s > j.t + j.dur + 0.25) continue;
    const u = (s - j.t) / j.dur;
    if (u < 0) y -= 0.07 * Math.sin(Math.PI * clamp((s - (j.t - 0.2)) / 0.2) * 0.5); // crouch to take off
    else if (u <= 1) y += j.h * 4 * u * (1 - u);
    else y -= 0.06 * Math.sin(Math.PI * clamp((s - j.t - j.dur) / 0.25)); // landing squash
  }
  return y;
}

export const visibleAt = (tr: ActorTrack, s: number) => {
  let v = !tr.start.hidden;
  for (const k of tr.vis) {
    if (s < k.t) break;
    v = k.show;
  }
  return v;
};

/** Belly centre (the rig's root) — feet-carried when standing, on the seat when seated. */
export function approxRoot(tr: ActorTrack, s: number): V3 {
  const f0 = feetFor(tr.start.pos, tr.start.heading);
  const fl = footAt(tr.steps, "L", f0.L, s);
  const fr = footAt(tr.steps, "R", f0.R, s);
  const stand: V3 = [(fl.x + fr.x) / 2, STAND_Y, (fl.z + fr.z) / 2];
  const { w, seat } = sitAt(tr, s);
  let p = stand;
  if (seat && w > 0) {
    const f = fwdOf(seat.facing);
    const sit: V3 = [seat.pos[0] + f[0] * SEAT_FWD, seat.h + SEAT_UP, seat.pos[2] + f[1] * SEAT_FWD];
    p = [lerp(stand[0], sit[0], w), lerp(stand[1], sit[1], w), lerp(stand[2], sit[2], w)];
  }
  p[1] += jumpAt(tr, s);
  return p;
}

export function approxHead(tr: ActorTrack, s: number): V3 {
  const r = approxRoot(tr, s);
  const f = fwdOf(headingAt(tr, s));
  return [r[0] + f[0] * 0.03, r[1] + HEAD_UP, r[2] + f[1] * 0.03];
}

export function approxPart(tr: ActorTrack, s: number, part: "head" | "chest" | "handL" | "handR" | "feet"): V3 {
  const r = approxRoot(tr, s);
  const h = headingAt(tr, s);
  const f = fwdOf(h);
  const l: [number, number] = [Math.cos(h), -Math.sin(h)];
  switch (part) {
    case "head":
      return approxHead(tr, s);
    case "chest":
      return [r[0] + f[0] * 0.12, r[1] + 0.3, r[2] + f[1] * 0.12];
    case "feet":
      return [r[0], 0.05, r[2]];
    case "handL":
    case "handR": {
      const k = part === "handL" ? 1 : -1;
      return [r[0] + f[0] * 0.25 + l[0] * 0.2 * k, r[1] + 0.05, r[2] + f[1] * 0.25 + l[1] * 0.2 * k];
    }
  }
}

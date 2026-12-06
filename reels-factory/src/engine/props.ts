import * as THREE from "three";
import { clamp, lerp, V3 } from "../lib/anim";
import { PROP_TYPES, StateVal } from "../world/propTypes";
import { approxPart, headingAt } from "./approx";
import type { PropTrack, Timeline } from "./types";
import { D2R, ease } from "./util";

// Where every prop is and what state it is in, at any scene time.

export type HandFn = (actor: string, hand: "L" | "R" | "C", s: number) => THREE.Matrix4;
export type PropPose = {
  m: THREE.Matrix4;
  visible: boolean;
  state: Record<string, StateVal>;
  /** scene time each state key last changed (clocks run from there) */
  since: Record<string, number>;
  held: boolean;
};

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

/** Door leaf swing (rad) for open 0..1 — opens into the room. */
export const doorAngle = (open: number) => 1.62 * open;
/** Fridge door swing (rad). */
export const fridgeAngle = (open: number) => 1.75 * open;
export const lidLift = (lid: number) => lid;

export const baseMatrix = (pos: V3, rotDeg: number, scale: number) =>
  new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromAxisAngle(UP, rotDeg * D2R), new THREE.Vector3(scale, scale, scale));

/** Approximate hand frames from the closed-form actor estimate (for targets before the bake). */
export const approxHands =
  (tl: Timeline): HandFn =>
  (actor, hand, s) => {
    const tr = tl.actors[actor];
    const h = headingAt(tr, s);
    const p = hand === "C" ? approxPart(tr, s, "chest") : approxPart(tr, s, hand === "L" ? "handL" : "handR");
    return new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromAxisAngle(UP, h), ONE);
  };

function gripMatrix(type: string, hand: "L" | "R" | "C"): THREE.Matrix4 {
  const g = PROP_TYPES[type]?.grip;
  const pos: V3 = g?.pos ?? (hand === "C" ? [0, -0.1, 0.42] : [0, -0.04, 0.03]);
  const rot: V3 = g?.rot ?? [0, 0, 0];
  return new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), ONE);
}

function stateAt(P: PropTrack, s: number): { state: Record<string, StateVal>; since: Record<string, number> } {
  const state: Record<string, StateVal> = { ...P.state0 };
  const since: Record<string, number> = {};
  for (const k of Object.keys(state)) since[k] = 0;
  for (const e of P.events) {
    if (e.t > s) break;
    if (e.kind !== "set") continue;
    const prev = state[e.key];
    since[e.key] = e.t;
    if (typeof e.value === "number" && typeof prev === "number" && e.dur > 0) {
      const u = clamp((s - e.t) / e.dur);
      // doors swing out with a little overshoot, and bounce when they slam
      let k = ease(u);
      if (e.key === "open") k = e.value > prev ? 1 - Math.pow(1 - u, 3) + 0.06 * Math.sin(Math.PI * clamp((u - 0.5) / 0.5)) : u * u;
      state[e.key] = lerp(prev, e.value, k);
      if (e.key === "open" && e.value < prev && u >= 1) {
        const k2 = s - (e.t + e.dur);
        state[e.key] = Math.max(0, e.value + 0.03 * Math.sin(k2 * 22) * Math.exp(-k2 * 9));
      }
    } else state[e.key] = e.value;
  }
  return { state, since };
}

export function propAt(tl: Timeline, id: string, s: number, hands: HandFn): PropPose {
  const P = tl.props[id];
  const { state, since } = stateAt(P, s);
  let visible = !P.hidden;
  let pos: V3 = [...P.base.pos];
  let rot = P.base.rot;
  let held: { actor: string; hand: "L" | "R" | "C" } | undefined = P.heldBy;
  let flight: { from: THREE.Matrix4; to: V3; rot: number; t: number; dur: number; arc: number } | null = null;
  let slide: { from: V3; to: V3; t: number; dur: number } | null = null;
  const heldMatrix = (h: { actor: string; hand: "L" | "R" | "C" }, at: number) => hands(h.actor, h.hand, at).clone().multiply(gripMatrix(P.type, h.hand)).scale(new THREE.Vector3(P.scale, P.scale, P.scale));
  for (const e of P.events) {
    if (e.t > s) break;
    if (e.kind === "vis") visible = e.show;
    else if (e.kind === "grab") {
      held = { actor: e.actor, hand: e.hand };
      flight = null;
      slide = null;
    } else if (e.kind === "place") {
      const from: THREE.Matrix4 | null = held ? heldMatrix(held, e.t) : flight || slide ? null : baseMatrix(pos, rot, P.scale);
      held = undefined;
      flight = { from: from ?? baseMatrix(pos, rot, P.scale), to: e.pos, rot: e.rot, t: e.t, dur: e.dur, arc: e.arc };
      pos = e.pos;
      rot = e.rot;
      slide = null;
    } else if (e.kind === "move") {
      slide = { from: [...pos], to: e.pos, t: e.t, dur: e.dur };
      pos = e.pos;
      flight = null;
    }
  }
  let m: THREE.Matrix4;
  if (held) m = heldMatrix(held, s);
  else if (flight && s < flight.t + flight.dur) {
    const u = clamp((s - flight.t) / flight.dur);
    const p0 = new THREE.Vector3();
    const q0 = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    flight.from.decompose(p0, q0, sc);
    const k = flight.arc > 0 ? u : u * u; // dropped things accelerate; thrown things fly
    const p = new THREE.Vector3(lerp(p0.x, flight.to[0], k), lerp(p0.y, flight.to[1], k) + flight.arc * 4 * u * (1 - u), lerp(p0.z, flight.to[2], k));
    const q1 = new THREE.Quaternion().setFromAxisAngle(UP, flight.rot * D2R);
    const q = q0.clone().slerp(q1, ease(u));
    if (flight.arc > 0) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0.3).normalize(), u * Math.PI * 2 * Math.min(1, flight.arc)));
    m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(P.scale, P.scale, P.scale));
  } else if (slide && s < slide.t + slide.dur) {
    const u = ease(clamp((s - slide.t) / slide.dur));
    m = baseMatrix([lerp(slide.from[0], slide.to[0], u), lerp(slide.from[1], slide.to[1], u), lerp(slide.from[2], slide.to[2], u)], rot, P.scale);
  } else m = baseMatrix(pos, rot, P.scale);
  return { m, visible, state, since, held: !!held };
}

/** A point given in the prop's local frame, in world space (follows hinged parts). */
export function propPoint(tl: Timeline, id: string, s: number, hands: HandFn, local?: V3): THREE.Vector3 {
  const P = tl.props[id];
  const ty = PROP_TYPES[P.type];
  const pp = propAt(tl, id, s, hands);
  let lp = new THREE.Vector3(...(local ?? ty.handle ?? ty.focus?.p ?? [0, ty.size[1] / 2, 0]));
  if (!local && ty.handle) {
    if (P.type === "door") {
      const hinge = new THREE.Vector3(-ty.size[0] / 2, 0, 0);
      lp = lp.sub(hinge).applyAxisAngle(UP, -doorAngle(Number(pp.state.open ?? 0))).add(hinge);
    } else if (P.type === "fridge") {
      const hinge = new THREE.Vector3(ty.size[0] / 2, 0, ty.size[2] / 2);
      lp = lp.sub(hinge).applyAxisAngle(UP, fridgeAngle(Number(pp.state.open ?? 0))).add(hinge);
    }
  }
  return lp.applyMatrix4(pp.m);
}

/** Close-up framing for an insert shot: focus point, distance and the yaw the prop faces. */
export function propFocus(tl: Timeline, id: string, s: number, hands: HandFn): { focus: V3; dist: number; yaw: number; w: number; held?: string } {
  const P = tl.props[id];
  const ty = PROP_TYPES[P.type];
  const pp = propAt(tl, id, s, hands);
  const f = new THREE.Vector3(...(ty.focus?.p ?? [0, ty.size[1] / 2, 0])).applyMatrix4(pp.m);
  const q = new THREE.Quaternion();
  pp.m.decompose(new THREE.Vector3(), q, new THREE.Vector3());
  const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  let held: string | undefined;
  if (pp.held) {
    for (const e of P.events) if (e.t <= s && e.kind === "grab") held = e.actor;
    if (!held) held = P.heldBy?.actor;
  }
  return { focus: [f.x, f.y, f.z], dist: (ty.focus?.d ?? Math.max(0.5, ty.size[1] * 1.8)) * P.scale, yaw: Math.atan2(fw.x, fw.z), w: Math.max(ty.size[0], ty.size[1] * 0.6) * P.scale, held };
}

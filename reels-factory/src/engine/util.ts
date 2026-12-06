import type { Timeline, V2 } from "./types";

export const D2R = Math.PI / 180;
/** Unit vector a character with this heading faces (heading 0 faces +z, the default camera). */
export const fwdOf = (h: number): V2 => [Math.sin(h), Math.cos(h)];
/** Unit vector to the character's left. */
export const leftOf = (h: number): V2 => [Math.cos(h), -Math.sin(h)];
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** `to` expressed as the angle closest to `from` (so turns take the short way round). */
export const nearAngle = (from: number, to: number) => from + wrapAngle(to - from);
export const headingTo = (from: V2, to: V2) => Math.atan2(to[0] - from[0], to[1] - from[1]);
export const add2 = (a: V2, b: V2): V2 => [a[0] + b[0], a[1] + b[1]];
export const sub2 = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]];
export const mul2 = (a: V2, k: number): V2 => [a[0] * k, a[1] * k];
export const len2 = (a: V2) => Math.hypot(a[0], a[1]);
export const dist2 = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mix2 = (a: V2, b: V2, u: number): V2 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
export const ease = (x: number) => x * x * (3 - 2 * x);

type Seg = Timeline["timemap"][number];

/** Scene time shown at output time t (scene time stops in freeze frames and slows in slow motion). */
export function sceneTime(map: Seg[], t: number): number {
  if (!map.length) return t;
  for (const g of map) if (t < g.t1) return g.s0 + Math.max(0, t - g.t0) * g.speed;
  const g = map[map.length - 1];
  return g.s0 + (g.t1 - g.t0) * g.speed + (t - g.t1);
}

/** First output time at which scene time reaches s (for sounds of scene events). */
export function outTime(map: Seg[], s: number): number {
  for (const g of map) {
    const s1 = g.s0 + (g.t1 - g.t0) * g.speed;
    if (g.speed > 0 && s >= g.s0 - 1e-6 && s < s1 - 1e-6) return g.t0 + (s - g.s0) / g.speed;
    if (g.speed === 0 && Math.abs(s - g.s0) < 1e-6) return g.t0;
  }
  const g = map[map.length - 1];
  return g ? g.t1 + (s - (g.s0 + (g.t1 - g.t0) * g.speed)) : s;
}

/** Korean syllables count as 1, everything else as roughly half a syllable. */
export function syllables(text: string): number {
  let n = 0;
  for (const ch of text) {
    if (/[가-힣]/.test(ch)) n += 1;
    else if (/[A-Za-z0-9]/.test(ch)) n += 0.55;
    else if (/[?!~]/.test(ch)) n += 0.4;
  }
  return n;
}

/** Spoken length estimate before the voice exists (Supertonic speaks ~6.5 syllables/s at speed 1). */
export const estimateDur = (text: string, speed = 1) => 0.28 + (0.152 * syllables(text)) / speed + 0.18 * (text.match(/[,.…]/g)?.length ?? 0);

/** FNV-1a, 2×32 bit → 12 hex chars. Stable line ids (the voice cache key). */
export function hashId(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
    h2 ^= h2 >>> 13;
  }
  return (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).slice(0, 12);
}

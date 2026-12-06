import type { Look } from "../character/looks";
import type { ShotObj } from "../spec/schema";
import type { V3 } from "../lib/anim";
import type { StateVal } from "../world/propTypes";

// =============================================================================
// timeline.json — the compiled, absolute-time plan for one reel.
// Written by `factory plan`, read by the Remotion composition and by the
// Python mixer. Times: t = output (video) seconds, s = scene seconds (they
// differ inside slow-motion / freeze-frame beats).
// =============================================================================

export type V2 = [number, number];

export type TTarget =
  | { kind: "point"; p: V3 }
  | { kind: "actor"; id: string; part: "head" | "chest" | "handL" | "handR" | "feet" }
  | { kind: "prop"; id: string }
  | { kind: "camera" };

export type GaitKind = "walk" | "run" | "sneak" | "shuffle";
export type Footstep = { side: "L" | "R"; t0: number; t1: number; to: V2; lift: number; kind: GaitKind };
export type SeatRef = { prop: string; pos: V3; facing: number; approach: V2; h: number };

export type ActorTrack = {
  id: string;
  look: Look;
  name: string;
  color: string;
  voice?: string;
  start: { pos: V2; heading: number; seat?: SeatRef; hidden: boolean };
  steps: Footstep[];
  headings: { t: number; h: number; dur: number }[];
  modes: { t: number; mode: "stand" | "sit"; seat?: SeatRef; dur: number }[];
  poses: { t: number; name: string; fade: number }[];
  faces: { t: number; name: string; fade: number }[];
  /** gaze keys (null = look where the body faces) */
  looks: { t: number; target: TTarget | null; fade: number; eyesOnly: boolean }[];
  /** IK reaches; `off` nudges the target in the actor's own frame (x = his left, y up, z forward) */
  reaches: { t0: number; t1: number; hand: "L" | "R"; target: TTarget; fin: number; fout: number; off?: V3 }[];
  gestures: { t0: number; t1: number; name: string }[];
  jumps: { t: number; h: number; dur: number }[];
  /** speech: scene-time window and the syllable beats the lips follow */
  talks: { s0: number; s1: number; line: string; t0: number; t1: number; syl: number[] }[];
  vis: { t: number; show: boolean }[];
  /** locomotion windows (upper-body run/sneak blend, arm swing) */
  moves: { t0: number; t1: number; kind: GaitKind }[];
  /** what each hand holds when ("C" = both hands, in front of the chest) */
  holds: { t0: number; t1: number; hand: "L" | "R" | "C"; prop: string }[];
};

export type PropEvent =
  | { t: number; kind: "set"; key: string; value: StateVal; dur: number }
  | { t: number; kind: "grab"; actor: string; hand: "L" | "R" | "C" }
  | { t: number; kind: "place"; pos: V3; rot: number; dur: number; arc: number }
  | { t: number; kind: "move"; pos: V3; dur: number }
  | { t: number; kind: "vis"; show: boolean };

export type PropTrack = {
  id: string;
  type: string;
  base: { pos: V3; rot: number };
  scale: number;
  color?: string;
  text?: string;
  state0: Record<string, StateVal>;
  hidden: boolean;
  /** world-space room this prop belongs to (for lights / bounds) */
  set: string;
  /** held at the start by */
  heldBy?: { actor: string; hand: "L" | "R" | "C" };
  events: PropEvent[];
};

export type SetInstance = {
  id: string;
  preset: string;
  at: V2;
  time: "day" | "evening" | "night";
  wall?: string;
  floor?: string;
};

export type Word = { text: string; t0: number; t1: number };
export type TLine = {
  id: string;
  who: string;
  speaker: string;
  voice: string;
  speed: number;
  text: string;
  show: string;
  caption: boolean;
  color: string;
  t0: number;
  t1: number;
  file: string;
  words: Word[];
  estimated: boolean;
};

export type TBeat = {
  i: number;
  id: string;
  t0: number;
  t1: number;
  s0: number;
  speed: number;
  shots: ShotObj[];
  /** output time the current camera setup started (a beat without `shot` continues the previous one) */
  shotT0: number;
  cut: "cut" | "whip" | "flash" | "fade" | "zoom";
  fx: string[];
  card?: { text: string; sub?: string; style: "time" | "title" | "black"; t0: number; t1: number };
};

export type Overlay = {
  kind: "label" | "sticker" | "thought" | "big" | "banner" | "notify" | "chat";
  t0: number;
  t1: number;
  text?: string;
  sub?: string;
  icon?: string;
  on?: string;
  from?: string;
  side?: "left" | "right";
  color?: string;
  pane?: "top" | "bottom";
  /** big text: scale and vertical position (share of the safe area) */
  size?: number;
  y?: number;
};

export type SfxCue = { t: number; name: string; gain: number; auto: boolean };

export type Timeline = {
  version: 1;
  id: string;
  title: string;
  fps: number;
  width: number;
  height: number;
  duration: number;
  frames: number;
  sceneDuration: number;
  timemap: { t0: number; t1: number; s0: number; speed: number }[];
  beats: TBeat[];
  lines: TLine[];
  actors: Record<string, ActorTrack>;
  props: Record<string, PropTrack>;
  sets: SetInstance[];
  overlays: Overlay[];
  sfx: SfxCue[];
  music: { style: string; bpm: number; gain: number; seed: number; cues: { t: number; kind: string }[] } | null;
  hook: { text: string; sub?: string; t1: number } | null;
  captions: { style: "karaoke" | "box" | "plain"; y: number };
  split: { labels?: [string, string]; colors?: [string, string] } | null;
  cover: { t: number; title: string; place?: "top" | "middle" | "bottom" };
  end: "hold" | "loop" | "black";
  post: { caption: string; hashtags: string[] } | null;
  warnings: string[];
  /** mixed soundtrack (public-relative), added by the audio step */
  audio?: string;
};

/** What voice.py reports back for each line. */
export type VoiceInfo = Record<string, { file: string; dur: number; words: Word[] }>;
export type LineRequest = { id: string; who: string; voice: string; speed: number; text: string; show?: string };

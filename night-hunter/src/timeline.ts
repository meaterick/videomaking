import narration from "../scripts/narration.json";
import voice from "./data/voice.json";

// 16:9 Full HD, 30 fps. Narration-led nature-documentary parody, ~83 s.
export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const DURATION_SEC = 83;
export const DURATION_FRAMES = DURATION_SEC * FPS;

export type ShotId =
  | "exterior"
  | "irDoor"
  | "noteInsert"
  | "sneakSide"
  | "legoInsert"
  | "screamFace"
  | "bedroomDoor"
  | "reliefSide"
  | "kitchenWide"
  | "noteFlip"
  | "fridgePov"
  | "fridgeSide"
  | "ponder"
  | "fridgePov2"
  | "grabInsert"
  | "eatSide"
  | "hiddenCam"
  | "black"
  | "noteEnd"
  | "endCard";

export const SHOTS: { id: ShotId; start: number; end: number }[] = [
  { id: "exterior", start: 0, end: 9.1 },
  { id: "irDoor", start: 9.1, end: 15.2 },
  { id: "noteInsert", start: 15.2, end: 17.9 },
  { id: "sneakSide", start: 17.9, end: 23.5 },
  { id: "legoInsert", start: 23.5, end: 24.5 },
  { id: "screamFace", start: 24.5, end: 28.6 },
  { id: "bedroomDoor", start: 28.6, end: 30.2 },
  { id: "reliefSide", start: 30.2, end: 32.6 },
  { id: "kitchenWide", start: 32.6, end: 35.6 },
  { id: "noteFlip", start: 35.6, end: 37.6 },
  { id: "fridgePov", start: 37.6, end: 43.9 },
  { id: "fridgeSide", start: 43.9, end: 50.0 },
  { id: "ponder", start: 50.0, end: 51.8 },
  { id: "fridgePov2", start: 51.8, end: 56.6 },
  { id: "grabInsert", start: 56.6, end: 59.7 },
  { id: "eatSide", start: 59.7, end: 63.4 },
  { id: "hiddenCam", start: 63.4, end: 74.2 },
  { id: "black", start: 74.2, end: 74.4 },
  { id: "noteEnd", start: 74.4, end: 79.3 },
  { id: "endCard", start: 79.3, end: DURATION_SEC },
];
export const shotAt = (t: number) => SHOTS.find((s) => t >= s.start && t < s.end) ?? SHOTS[SHOTS.length - 1];

/** Story events (seconds). */
export const EV = {
  titleIn: 0.8,
  titleOut: 5.4,
  extFade: 8.7,
  irOn: 9.1,
  bedDoorOpen: 9.5, // -> 11.2, creaks
  peek: 10.25,
  lookL: 11.5,
  lookR: 12.2,
  exit: 12.9, // walk out of the bedroom
  sneak: 18.0, // first tiptoe step in the side shot
  lego: 24.1, // right foot lands on the Lego
  snoreStop: 24.7,
  footDown: 29.8,
  snoreResume: 29.9,
  relief: 30.2,
  onward: 31.0,
  arrive: 32.6, // kitchen: last steps to the fridge
  noteLook: 35.6,
  noteFlip: 36.6, // -> 37.1
  handle: 37.4,
  open1: 37.8, // door swings open -> 38.6
  stepIn1: 38.5,
  slowBlink: 46.6,
  beep: 48.8, // door-open alarm -> 49.6
  flinch: 49.0,
  close1: 49.5, // -> 50.0
  open2: 51.9, // -> 52.5
  leanIn: 52.6,
  salad: 56.9, // left hand pushes the salad aside -> 57.9
  grab: 58.7, // right hand takes a drumstick -> 59.5
  turn: 59.7, // turns round with it -> 60.5
  bite: 60.7,
  freeze: 64.4,
  eyesToCam: 64.6,
  headToCam: 64.9, // -> 66.1
  zoom: 66.3, // documentary snap zoom -> 66.8
  offer: 69.0, // -> 70.6
  fadeOut: 73.4,
  noteFall: 76.2, // -> 76.8
  endFade: 78.5,
  card: 79.5,
};

// Narration ------------------------------------------------------------------
export type Word = { text: string; startMs: number; endMs: number };
export type Line = { id: string; start: number; text: string; duration: number; words: Word[] };

const V = voice as unknown as { lines: Record<string, { duration: number; words: Word[] }> };

export const LINES: Line[] = narration.lines.map((l) => ({
  id: l.id,
  start: l.start,
  text: l.text,
  duration: V.lines[l.id].duration,
  words: V.lines[l.id].words,
}));

/** 0..1 while the narrator is speaking (with short ramps), for music ducking. */
export const narrating = (t: number) => {
  let d = 0;
  for (const l of LINES) {
    const a = l.start - 0.2;
    const b = l.start + l.duration + 0.25;
    if (t > a - 0.3 && t < b + 0.4) {
      const up = Math.min(1, (t - (a - 0.3)) / 0.3);
      const down = Math.min(1, (b + 0.4 - t) / 0.4);
      d = Math.max(d, Math.max(0, Math.min(up, down)));
    }
  }
  return d;
};

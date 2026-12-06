export type EyeStyle = "normal" | "happy" | "squeeze" | "closed" | "x" | "heart";
export type MouthShape = "smile" | "grin" | "o" | "flat" | "scream" | "wavy" | "smirk" | "frown" | "teeth";

export type Face = {
  eyeL: number; // openness, 1 = normal, >1 = wide, 0 = closed (blink)
  eyeR: number;
  eyeStyle: EyeStyle;
  pupil: number; // pupil scale
  look: [number, number]; // pupil offset (-1..1), + = his left / up
  brow: number; // -1 frown .. 0 neutral .. 1 raised
  browTilt: number; // + = worried (inner ends up), - = angry
  mouth: MouthShape;
  open: number; // jaw open 0..1
  blush: number;
  sweat: number;
  tears: number; // streams of tears 0..1
  sparkle: number; // extra catchlights 0..1
  pale: number; // blood drains from the face (shock) 0..1
};

export const NEUTRAL: Face = {
  eyeL: 1,
  eyeR: 1,
  eyeStyle: "normal",
  pupil: 1,
  look: [0, 0],
  brow: 0,
  browTilt: 0,
  mouth: "flat",
  open: 0,
  blush: 0,
  sweat: 0,
  tears: 0,
  sparkle: 0,
  pale: 0,
};

export const face = (over: Partial<Face>): Face => ({ ...NEUTRAL, ...over });

/** Numeric channels that are blended and smoothed (the rest switch discretely). */
export const FACE_NUM = ["eyeL", "eyeR", "pupil", "brow", "browTilt", "open", "blush", "sweat", "tears", "sparkle", "pale"] as const;

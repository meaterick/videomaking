export type EyeStyle = "normal" | "happy" | "squeeze";
export type MouthShape = "smile" | "grin" | "o" | "flat" | "scream" | "wavy" | "smirk";

export type Face = {
  eyeL: number; // openness, 1 = normal, >1 = wide, 0 = closed (blink)
  eyeR: number;
  eyeStyle: EyeStyle;
  pupil: number; // pupil scale
  look: [number, number]; // pupil offset (-1..1), + = his left / up
  brow: number; // -1 frown .. 0 neutral .. 1 raised
  browTilt: number; // + = worried (inner ends up)
  mouth: MouthShape;
  open: number; // jaw open 0..1
  blush: number;
  sweat: number;
  glow: number; // night-vision eye shine 0..1
  sparkle: number; // extra catchlights (fridge light) 0..1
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
  glow: 0,
  sparkle: 0,
};

export const face = (over: Partial<Face>): Face => ({ ...NEUTRAL, ...over });

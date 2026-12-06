import type { Face } from "./face";

/**
 * Named facial expressions. A reel spec says `"face": "shock"`; the engine
 * blends between them with a little overshoot, adds blinks, gaze and lip flap.
 * `desc` is what CATALOG.md shows to whoever writes the spec.
 */
export const EXPRESSIONS: Record<string, { desc: string; f: Partial<Face> }> = {
  neutral: { desc: "무표정", f: {} },
  happy: { desc: "기분 좋은 미소", f: { eyeL: 0.95, eyeR: 0.95, mouth: "smile", brow: 0.2, blush: 0.2 } },
  joy: { desc: "눈웃음 + 활짝 (기쁨)", f: { eyeStyle: "happy", mouth: "grin", open: 0.35, brow: 0.4, blush: 0.4 } },
  laugh: { desc: "박장대소", f: { eyeStyle: "happy", mouth: "grin", open: 0.75, brow: 0.5, blush: 0.5 } },
  grin: { desc: "능글맞은 이빨 웃음", f: { eyeL: 0.85, eyeR: 0.85, mouth: "grin", open: 0.12, brow: 0.25, blush: 0.15 } },
  smug: { desc: "의기양양, 썩소", f: { eyeL: 0.6, eyeR: 0.6, mouth: "smirk", brow: -0.15, browTilt: -0.2, blush: 0.1 } },
  excited: { desc: "초롱초롱 신남", f: { eyeL: 1.3, eyeR: 1.3, pupil: 1.25, sparkle: 1, mouth: "grin", open: 0.45, brow: 0.8, blush: 0.4 } },
  dreamy: { desc: "황홀, 기대감 (반짝이는 눈)", f: { eyeL: 1.1, eyeR: 1.1, pupil: 1.2, sparkle: 1, mouth: "o", open: 0.2, brow: 0.45, blush: 0.45 } },
  love: { desc: "하트 눈", f: { eyeStyle: "heart", mouth: "smile", blush: 0.8, brow: 0.4 } },
  proud: { desc: "뿌듯", f: { eyeStyle: "happy", mouth: "smile", brow: 0.5, blush: 0.25 } },
  relief: { desc: "안도 (눈 감고 미소)", f: { eyeStyle: "closed", mouth: "smile", brow: 0.1, browTilt: 0.4 } },
  shock: { desc: "충격 (눈 왕방울, 입 O)", f: { eyeL: 1.4, eyeR: 1.4, pupil: 0.55, mouth: "o", open: 0.55, brow: 1, pale: 0.3 } },
  scared: { desc: "겁먹음", f: { eyeL: 1.25, eyeR: 1.25, pupil: 0.6, mouth: "wavy", open: 0.3, brow: 0.4, browTilt: 0.9, sweat: 0.8, pale: 0.4 } },
  panic: { desc: "패닉 (비명)", f: { eyeL: 1.35, eyeR: 1.35, pupil: 0.5, mouth: "scream", open: 0.85, brow: 0.5, browTilt: 1, sweat: 1, pale: 0.2 } },
  nervous: { desc: "초조, 식은땀", f: { eyeL: 1.0, eyeR: 1.0, pupil: 0.8, mouth: "wavy", open: 0.08, browTilt: 0.75, brow: 0.15, sweat: 1 } },
  sad: { desc: "시무룩", f: { eyeL: 0.75, eyeR: 0.75, mouth: "frown", brow: 0.05, browTilt: 0.9 } },
  cry: { desc: "오열 (눈물 줄줄)", f: { eyeStyle: "squeeze", mouth: "wavy", open: 0.45, browTilt: 1, tears: 1, blush: 0.3 } },
  angry: { desc: "버럭", f: { eyeL: 0.85, eyeR: 0.85, pupil: 0.8, mouth: "teeth", open: 0.25, brow: -0.6, browTilt: -0.9, blush: 0.45 } },
  annoyed: { desc: "짜증, 못마땅", f: { eyeL: 0.55, eyeR: 0.55, mouth: "flat", brow: -0.4, browTilt: -0.35 } },
  tired: { desc: "피곤, 영혼 없음", f: { eyeL: 0.42, eyeR: 0.42, pupil: 0.85, mouth: "flat", open: 0.05, brow: -0.1, browTilt: 0.35 } },
  sleepy: { desc: "꾸벅꾸벅 졸림", f: { eyeStyle: "closed", mouth: "o", open: 0.12, browTilt: 0.2 } },
  bored: { desc: "심심, 무관심", f: { eyeL: 0.55, eyeR: 0.55, mouth: "flat", brow: 0, browTilt: 0.1 } },
  confused: { desc: "갸우뚱", f: { eyeL: 1.08, eyeR: 0.82, mouth: "wavy", open: 0.05, brow: 0.3, browTilt: 0.45 } },
  suspicious: { desc: "의심 (실눈)", f: { eyeL: 0.45, eyeR: 0.62, mouth: "flat", brow: -0.4, browTilt: -0.2 } },
  focused: { desc: "집중", f: { eyeL: 0.75, eyeR: 0.75, mouth: "flat", brow: -0.35, browTilt: -0.2 } },
  determined: { desc: "결연 (불타는 눈빛)", f: { eyeL: 0.9, eyeR: 0.9, sparkle: 0.7, mouth: "teeth", open: 0.1, brow: -0.5, browTilt: -0.45 } },
  embarrassed: { desc: "민망, 부끄", f: { eyeL: 0.8, eyeR: 0.8, mouth: "wavy", open: 0.05, browTilt: 0.5, blush: 0.9, sweat: 0.6 } },
  dead: { desc: "멘탈 붕괴 (X 눈)", f: { eyeStyle: "x", mouth: "wavy", open: 0.3, pale: 0.6 } },
  disgust: { desc: "질색", f: { eyeL: 0.6, eyeR: 0.5, mouth: "wavy", open: 0.15, brow: -0.3, browTilt: -0.35 } },
};

export type ExpressionName = keyof typeof EXPRESSIONS;

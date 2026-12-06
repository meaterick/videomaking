import type { V3 } from "../lib/anim";

/**
 * Prop catalogue (pure data, shared by the compiler and the renderer).
 * Local frame: origin on the floor (or the wall/surface it hangs on), front = +z,
 * so `rot: 0` faces the default camera.
 */
export type StateVal = number | string | boolean;
export type PropType = {
  desc: string;
  /** bounding box w, h, d (metres) — used for inserts and stacking */
  size: V3;
  /** top surface height for `on` placement */
  surface?: number;
  /** seats: height and local seat centres (x offsets) */
  seat?: { h: number; xs: number[]; depth: number };
  /** where it sits in a hand (palm frame: -y along the fingers, +z out of the palm) or, for "both", in front of the chest */
  grip?: { hand: "R" | "L" | "both"; pos: V3; rot: V3 };
  /** local point a hand reaches for (handle, lid...) */
  handle?: V3;
  /** hangs on a wall: y of its centre */
  wallY?: number;
  /** default state */
  state?: Record<string, StateVal>;
  /** sound to play when a state key changes (up / down) */
  sfx?: Record<string, [string, string?]>;
  /** close-up framing: local point and distance */
  focus?: { p: V3; d: number };
};

export const PROP_TYPES: Record<string, PropType> = {
  // ---------------------------------------------------------------- office
  desk: { desc: "사무용 책상 (서랍 포함)", size: [1.4, 0.75, 0.7], surface: 0.75, focus: { p: [0, 0.8, 0], d: 1.6 } },
  "office-chair": { desc: "바퀴 달린 사무용 의자 (앉기 가능)", size: [0.6, 1.05, 0.6], seat: { h: 0.5, xs: [0], depth: 0.05 } },
  monitor: {
    desc: "모니터 (state.screen: work|off|game|text, text: 화면 문구)",
    size: [0.62, 0.48, 0.2],
    state: { screen: "work", glow: 1 },
    focus: { p: [0, 0.3, 0.05], d: 0.75 },
  },
  keyboard: { desc: "키보드", size: [0.45, 0.03, 0.15] },
  mug: { desc: "머그컵 (잡기 가능)", size: [0.1, 0.11, 0.1], grip: { hand: "R", pos: [0.0, -0.03, 0.06], rot: [0, 0, 0] }, handle: [0, 0.06, 0] },
  "wall-clock": {
    desc: "벽시계 (state.time: \"17:59:30\", run: true, rate: 시간 배속) — 벽에 걸림",
    size: [0.42, 0.42, 0.06],
    wallY: 2.0,
    state: { time: "10:10:00", run: true, rate: 1 },
    focus: { p: [0, 0, 0.03], d: 0.75 },
  },
  "digital-clock": { desc: "탁상 디지털 시계 (state.time)", size: [0.22, 0.1, 0.08], state: { time: "07:00", run: true, rate: 1 }, focus: { p: [0, 0.05, 0.04], d: 0.45 } },
  bag: { desc: "백팩 (잡기 가능: 한 손)", size: [0.36, 0.48, 0.2], grip: { hand: "R", pos: [0, -0.27, -0.02], rot: [0, 0, 0] }, handle: [0, 0.46, 0] },
  papers: { desc: "서류 더미", size: [0.32, 0.12, 0.24] },
  plant: { desc: "화분", size: [0.45, 1.1, 0.45] },
  partition: { desc: "사무실 칸막이", size: [1.5, 1.25, 0.05] },
  whiteboard: { desc: "화이트보드 (text: 적힌 글씨) — 벽에 걸림", size: [1.4, 0.9, 0.04], wallY: 1.5, focus: { p: [0, 0, 0.02], d: 1.6 } },
  // ---------------------------------------------------------------- doors & room
  door: {
    desc: "여닫이 문 (state.open: 0~1) — 세트에 기본 포함",
    size: [0.95, 2.05, 0.08],
    state: { open: 0 },
    handle: [0.38, 1.0, 0.06],
    sfx: { open: ["door-open", "door-close"] },
    focus: { p: [0, 1.4, 0], d: 1.8 },
  },
  // ---------------------------------------------------------------- living
  sofa: { desc: "3인용 소파 (앉기 가능: 왼/가운데/오른쪽 자리)", size: [2.0, 0.85, 0.88], seat: { h: 0.45, xs: [-0.62, 0, 0.62], depth: 0.05 } },
  "coffee-table": { desc: "거실 테이블", size: [1.1, 0.42, 0.6], surface: 0.42 },
  tv: { desc: "TV (state.screen: off|show|game|news)", size: [1.3, 1.25, 0.4], state: { screen: "show", glow: 1 }, focus: { p: [0, 0.95, 0.1], d: 1.4 } },
  rug: { desc: "러그", size: [2.4, 0.01, 1.6] },
  "floor-lamp": { desc: "스탠드 조명", size: [0.4, 1.6, 0.4] },
  shelf: { desc: "책장", size: [1.0, 1.8, 0.35] },
  frame: { desc: "액자 (text: 그림 대신 글씨, color) — 벽에 걸림", size: [0.6, 0.45, 0.04], wallY: 1.6 },
  bed: { desc: "침대 (가장자리에 앉기 가능)", size: [1.5, 0.55, 2.1], seat: { h: 0.5, xs: [-0.35, 0.35], depth: 0.75 }, surface: 0.55 },
  nightstand: { desc: "협탁", size: [0.45, 0.55, 0.4], surface: 0.55 },
  // ---------------------------------------------------------------- kitchen
  counter: { desc: "주방 조리대 (싱크대 + 상부장, 길이 3.2m)", size: [3.2, 0.92, 0.62], surface: 0.92 },
  fridge: { desc: "냉장고 (state.open: 0~1)", size: [0.8, 1.85, 0.72], state: { open: 0 }, handle: [-0.32, 1.1, 0.4], sfx: { open: ["seal-pop", "door-thump"] } },
  "dining-table": { desc: "식탁", size: [1.2, 0.76, 0.8], surface: 0.76 },
  chair: { desc: "식탁 의자 (앉기 가능)", size: [0.45, 0.9, 0.45], seat: { h: 0.47, xs: [0], depth: 0.02 } },
  jar: {
    desc: "잼 병 (state.lid: 0 닫힘 ~ 1 뚜껑 열림, 잡기 가능)",
    size: [0.1, 0.15, 0.1],
    state: { lid: 0 },
    grip: { hand: "R", pos: [0, -0.02, 0.08], rot: [Math.PI / 2, 0, 0] },
    handle: [0, 0.12, 0],
    sfx: { lid: ["jar-pop"] },
    focus: { p: [0, 0.08, 0], d: 0.45 },
  },
  plates: { desc: "설거지할 그릇 더미", size: [0.4, 0.22, 0.3] },
  // ---------------------------------------------------------------- handheld & misc
  phone: {
    desc: "휴대폰 (state.screen: off|home|feed|notify|chat|video|call, text: 화면 문구) — 잡기 가능",
    size: [0.075, 0.15, 0.01],
    state: { screen: "feed" },
    grip: { hand: "R", pos: [0.0, -0.03, 0.025], rot: [0, 0, 0] },
    focus: { p: [0, 0.075, 0.005], d: 0.3 },
  },
  box: {
    desc: "택배 상자 (state.open: 0~1, text: 송장 문구, scale로 크기) — 두 손으로 들기",
    size: [0.55, 0.42, 0.45],
    state: { open: 0 },
    grip: { hand: "both", pos: [0, -0.1, 0.46], rot: [0, 0, 0] },
    sfx: { open: ["box-open"] },
    focus: { p: [0, 0.3, 0], d: 1.0 },
  },
  "tiny-item": { desc: "아주 작은 물건 (기대 vs 현실용 손톱만 한 상자)", size: [0.05, 0.04, 0.05], grip: { hand: "R", pos: [0, -0.05, 0.03], rot: [0, 0, 0] }, focus: { p: [0, 0.02, 0], d: 0.25 } },
  suitcase: {
    desc: "여행 캐리어 (state.open: 0~1 펼침, full: 0~1 짐 양)",
    size: [0.48, 0.68, 0.28],
    state: { open: 0, full: 1 },
    grip: { hand: "R", pos: [0, -0.7, -0.05], rot: [0, 0, 0] },
    sfx: { open: ["zip"] },
    focus: { p: [0, 0.3, 0], d: 1.2 },
  },
  clothes: { desc: "옷 더미 (throw로 던지기 가능)", size: [0.45, 0.16, 0.35], grip: { hand: "R", pos: [0, -0.08, 0.06], rot: [0, 0, 0] } },
  clipboard: { desc: "체크리스트 클립보드 (text: 목록, 잡기 가능)", size: [0.24, 0.32, 0.02], grip: { hand: "L", pos: [0, -0.1, 0.03], rot: [0, 0, 0] }, focus: { p: [0, 0.16, 0.01], d: 0.5 } },
  passport: { desc: "여권", size: [0.09, 0.13, 0.01], grip: { hand: "R", pos: [0, -0.05, 0.02], rot: [0, 0, 0] } },
  sign: { desc: "팻말 (text: 문구, 잡기 가능)", size: [0.6, 0.4, 0.02], grip: { hand: "both", pos: [0, 0.25, 0.4], rot: [0, 0, 0] } },
};

export const PROP_TYPE_NAMES = Object.keys(PROP_TYPES);

import type { V3 } from "../lib/anim";
import type { StateVal } from "./propTypes";

/**
 * Set presets (pure data). Local frame: room interior x ∈ [-w/2, w/2],
 * z ∈ [-d/2, d/2], floor at y = 0; the default camera looks from +z.
 * Walls face inwards and are invisible from outside, so a camera may stand
 * behind any wall and see in (a "cutaway" set).
 */
export type Opening = { wall: "left" | "right" | "back" | "front"; c: number; w: number; h: number; y: number };
export type Furniture = { type: string; at: V3 | [number, number]; rot?: number; on?: string; state?: Record<string, StateVal>; text?: string; color?: string; scale?: number };
export type Mark = { at: [number, number]; facing: number; desc?: string };
export type SetPreset = {
  desc: string;
  room: { w: number; d: number; h: number } | null;
  wall: string;
  floor: string;
  floorKind: "wood" | "tile" | "carpet" | "studio";
  windows: Opening[];
  /** doors become props with the given id ("door"); leaf: false = open passage */
  doors: { id: string; wall: "left" | "right" | "back"; c: number; w: number; leaf: boolean; beyond: string }[];
  furniture: Record<string, Furniture>;
  marks: Record<string, Mark>;
  wide: { pos: V3; target: V3; fov: number };
  lamps: [number, number][];
  /** what you see through the windows */
  view: "city" | "garden" | "none";
};

export const SETS: Record<string, SetPreset> = {
  office: {
    desc: "사무실: 주인공 책상(모니터·키보드·머그·서류) + 바퀴 의자, 왼쪽 벽 시계, 오른쪽 출입문, 뒤쪽 창문과 동료 책상",
    room: { w: 7, d: 6, h: 2.8 },
    wall: "#ebe6dc",
    floor: "#7f8a9a",
    floorKind: "carpet",
    windows: [
      { wall: "back", c: -1.7, w: 1.9, h: 1.35, y: 0.95 },
      { wall: "back", c: 1.7, w: 1.9, h: 1.35, y: 0.95 },
    ],
    doors: [{ id: "door", wall: "right", c: 1.2, w: 0.95, leaf: true, beyond: "#c9c2b6" }],
    furniture: {
      desk: { type: "desk", at: [-0.3, -0.55] },
      chair: { type: "office-chair", at: [-0.3, -1.42] },
      monitor: { type: "monitor", at: [-0.3, -0.36], rot: 180, on: "desk" },
      keyboard: { type: "keyboard", at: [-0.3, -0.74], rot: 180, on: "desk" },
      mug: { type: "mug", at: [0.2, -0.72], on: "desk" },
      papers: { type: "papers", at: [-0.82, -0.62], on: "desk" },
      bag: { type: "bag", at: [0.5, -1.5], rot: -20 },
      clock: { type: "wall-clock", at: [-3.47, 2.0, -0.9], rot: 90, state: { time: "17:59:40" } },
      whiteboard: { type: "whiteboard", at: [3.47, 1.5, -1.3], rot: -90, text: "이번 주 마감!!\n· 보고서\n· 회의" },
      desk2: { type: "desk", at: [-1.9, -2.15], rot: 180 },
      monitor2: { type: "monitor", at: [-1.9, -2.35], rot: 0, on: "desk2" },
      desk3: { type: "desk", at: [1.6, -2.15], rot: 180 },
      monitor3: { type: "monitor", at: [1.6, -2.35], rot: 0, on: "desk3" },
      partition: { type: "partition", at: [-0.1, -1.95] },
      plant: { type: "plant", at: [-3.0, -2.55] },
      plant2: { type: "plant", at: [3.05, 2.4], scale: 0.9 },
    },
    marks: {
      center: { at: [1.0, 0.3], facing: 0, desc: "사무실 가운데" },
      "desk-front": { at: [-0.3, 0.25], facing: 180, desc: "책상 앞 (앉은 사람과 마주 봄)" },
      aisle: { at: [1.3, -0.9], facing: -90, desc: "책상 옆 통로" },
      door: { at: [2.95, 1.2], facing: -90, desc: "문 안쪽 (방 안을 봄)" },
      "door-out": { at: [4.3, 1.2], facing: -90, desc: "문 밖 (복도)" },
    },
    wide: { pos: [1.7, 1.75, 2.75], target: [-0.3, 1.0, -0.9], fov: 54 },
    lamps: [
      [-1.6, -0.6],
      [1.6, -0.6],
      [0, 1.6],
    ],
    view: "city",
  },
  living: {
    desc: "거실: 뒤쪽 벽 3인용 소파(정면을 봄) + 테이블 + 러그, 앞쪽(카메라 뒤) TV, 오른쪽 현관문, 왼쪽 창문",
    room: { w: 6, d: 5.5, h: 2.6 },
    wall: "#f1e6d6",
    floor: "#b98a5e",
    floorKind: "wood",
    windows: [
      { wall: "left", c: -0.6, w: 1.6, h: 1.4, y: 0.8 },
      { wall: "back", c: -1.75, w: 1.2, h: 1.3, y: 0.9 },
    ],
    doors: [{ id: "door", wall: "right", c: 0.0, w: 0.95, leaf: true, beyond: "#8d8478" }],
    furniture: {
      sofa: { type: "sofa", at: [0.3, -2.25], color: "#6f8fb8" },
      table: { type: "coffee-table", at: [0.3, -1.05] },
      rug: { type: "rug", at: [0.3, -1.15], color: "#d9c3a5" },
      tv: { type: "tv", at: [0.3, 2.45], rot: 180 },
      lamp: { type: "floor-lamp", at: [-1.15, -2.4] },
      plant: { type: "plant", at: [2.35, -2.25] },
      shelf: { type: "shelf", at: [-2.78, 1.2], rot: 90 },
      frame: { type: "frame", at: [0.3, 1.68, -2.73], color: "#7fb0d8" },
      frame2: { type: "frame", at: [1.25, 1.55, -2.73], color: "#e8a87c", scale: 0.7 },
    },
    marks: {
      center: { at: [0.4, 0.3], facing: 0, desc: "거실 가운데" },
      front: { at: [0.3, 1.2], facing: 180, desc: "TV 쪽에서 소파를 봄" },
      door: { at: [2.45, 0.0], facing: -90, desc: "현관문 안쪽" },
      "door-out": { at: [3.7, 0.0], facing: -90, desc: "현관문 밖" },
      window: { at: [-2.35, -0.6], facing: -90, desc: "창가" },
    },
    wide: { pos: [0.7, 1.55, 2.4], target: [0.2, 0.9, -1.4], fov: 56 },
    lamps: [[0.3, -0.4]],
    view: "garden",
  },
  kitchen: {
    desc: "주방: 뒤쪽 벽 조리대(싱크대·상부장) + 창문, 오른쪽 냉장고, 가운데 식탁과 의자 2개, 왼쪽 벽 통로(거실로 이어짐)",
    room: { w: 5.5, d: 5, h: 2.6 },
    wall: "#e6eee8",
    floor: "#d8d0c2",
    floorKind: "tile",
    windows: [{ wall: "back", c: -0.6, w: 1.2, h: 0.9, y: 1.3 }],
    doors: [{ id: "doorway", wall: "left", c: 0.8, w: 1.0, leaf: false, beyond: "#a8977f" }],
    furniture: {
      counter: { type: "counter", at: [-0.6, -2.19] },
      fridge: { type: "fridge", at: [1.75, -2.12] },
      table: { type: "dining-table", at: [0.15, 0.35] },
      chair: { type: "chair", at: [-0.55, 0.35], rot: 90 },
      chair2: { type: "chair", at: [0.85, 0.35], rot: -90 },
      jar: { type: "jar", at: [0.3, -2.12], on: "counter" },
      plates: { type: "plates", at: [-0.6, -2.18], on: "counter" },
    },
    marks: {
      center: { at: [0.3, -0.7], facing: 0, desc: "주방 가운데" },
      counter: { at: [0.1, -1.5], facing: 180, desc: "조리대 앞 (조리대를 봄)" },
      sink: { at: [-0.6, -1.5], facing: 180, desc: "싱크대 앞" },
      "fridge-front": { at: [1.75, -1.35], facing: 180, desc: "냉장고 앞" },
      doorway: { at: [-2.2, 0.8], facing: 90, desc: "통로 안쪽" },
      "doorway-out": { at: [-3.4, 0.8], facing: 90, desc: "통로 밖 (거실 쪽)" },
    },
    wide: { pos: [0.6, 1.65, 2.2], target: [-0.2, 1.0, -1.2], fov: 56 },
    lamps: [[0.1, -0.3]],
    view: "garden",
  },
  bedroom: {
    desc: "침실: 침대(가장자리에 앉기 가능) + 협탁, 뒤쪽 창문, 오른쪽 문",
    room: { w: 5, d: 5, h: 2.6 },
    wall: "#dfe7f2",
    floor: "#c49a6c",
    floorKind: "wood",
    windows: [{ wall: "back", c: 1.3, w: 1.3, h: 1.3, y: 0.9 }],
    doors: [{ id: "door", wall: "right", c: 1.1, w: 0.95, leaf: true, beyond: "#a59a8c" }],
    furniture: {
      bed: { type: "bed", at: [-0.7, -1.4] },
      nightstand: { type: "nightstand", at: [0.45, -2.2] },
      clock: { type: "digital-clock", at: [0.45, -2.2], on: "nightstand" },
      rug: { type: "rug", at: [0.2, 0.3], color: "#b7c7e0", scale: 0.8 },
      plant: { type: "plant", at: [2.0, -2.1], scale: 0.85 },
    },
    marks: {
      center: { at: [0.5, 0.2], facing: 0 },
      door: { at: [1.95, 1.1], facing: -90 },
      "door-out": { at: [3.2, 1.1], facing: -90 },
    },
    wide: { pos: [0.6, 1.6, 2.2], target: [-0.3, 0.8, -1.2], fov: 56 },
    lamps: [[0, -0.2]],
    view: "garden",
  },
  studio: {
    desc: "스튜디오: 벽 없는 단색 배경 (유형별 비교, 설명형 릴스용)",
    room: null,
    wall: "#ffd76b",
    floor: "#ffe7a3",
    floorKind: "studio",
    windows: [],
    doors: [],
    furniture: {},
    marks: {
      center: { at: [0, 0], facing: 0 },
      left: { at: [-0.8, 0], facing: 20 },
      right: { at: [0.8, 0], facing: -20 },
      back: { at: [0, -1.2], facing: 0 },
    },
    wide: { pos: [0, 1.4, 4.6], target: [0, 1.0, 0], fov: 38 },
    lamps: [],
    view: "none",
  },
};

export const SET_NAMES = Object.keys(SETS);

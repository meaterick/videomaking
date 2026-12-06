// Character "looks": the same rig dressed as different people. A reel spec
// picks a named look (`"look": "boss"`) or spells one out field by field.

export type HairStyle = "combover" | "bald" | "short" | "messy" | "neat" | "bun" | "long" | "bob";
export type TopKind = "pajama" | "shirt" | "tee" | "hoodie" | "suit" | "cardigan" | "polo";
export type Pattern = "plain" | "stripes" | "check" | "dots";
export type BottomKind = "pants" | "shorts" | "skirt";
export type Feet = "bare" | "socks" | "shoes" | "slippers";
export type Build = "round" | "regular" | "slim";

export type Look = {
  skin: string;
  build: Build;
  hair: { style: HairStyle; color: string };
  top: { kind: TopKind; color: string; color2: string; pattern: Pattern; longSleeves: boolean };
  bottom: { kind: BottomKind; color: string };
  feet: Feet;
  feetColor: string;
  glasses?: string; // frame colour
  mustache?: boolean;
  tie?: string;
  apron?: string;
  badge?: boolean;
  lashes?: boolean;
  lips?: string;
};

const base: Look = {
  skin: "#f0bf98",
  build: "round",
  hair: { style: "short", color: "#2b211c" },
  top: { kind: "tee", color: "#7fb3e0", color2: "#ffffff", pattern: "plain", longSleeves: false },
  bottom: { kind: "pants", color: "#3d4a63" },
  feet: "socks",
  feetColor: "#f2f2f2",
};

const look = (over: Partial<Look> & { hair?: Partial<Look["hair"]>; top?: Partial<Look["top"]>; bottom?: Partial<Look["bottom"]> }): Look => ({
  ...base,
  ...over,
  hair: { ...base.hair, ...(over.hair ?? {}) },
  top: { ...base.top, ...(over.top ?? {}) },
  bottom: { ...base.bottom, ...(over.bottom ?? {}) },
});

export const LOOKS: Record<string, { desc: string; look: Look }> = {
  dad: {
    desc: "잠옷 아저씨 (대머리 바코드 머리, 콧수염, 파란 줄무늬 잠옷, 맨발) — 이전 작품의 주인공",
    look: look({
      hair: { style: "combover", color: "#2b211c" },
      mustache: true,
      top: { kind: "pajama", color: "#8fc3ef", color2: "#f4f9ff", pattern: "stripes", longSleeves: true },
      bottom: { kind: "pants", color: "#8fc3ef" },
      feet: "bare",
    }),
  },
  worker: {
    desc: "평범한 직장인 (단정한 머리, 흰 셔츠, 남색 넥타이, 사원증, 구두)",
    look: look({
      build: "regular",
      hair: { style: "neat", color: "#1f1a17" },
      top: { kind: "shirt", color: "#f6f7fb", color2: "#dfe4ee", pattern: "plain", longSleeves: true },
      bottom: { kind: "pants", color: "#373c48" },
      tie: "#2c4a8a",
      badge: true,
      feet: "shoes",
      feetColor: "#2a211c",
    }),
  },
  boss: {
    desc: "부장님 (대머리 + 옆머리, 안경, 콧수염, 정장, 빨간 넥타이)",
    look: look({
      hair: { style: "bald", color: "#5b524c" },
      glasses: "#2a2a2a",
      mustache: true,
      top: { kind: "suit", color: "#4a4f5c", color2: "#f4f4f0", pattern: "plain", longSleeves: true },
      bottom: { kind: "pants", color: "#40444f" },
      tie: "#b8262b",
      feet: "shoes",
      feetColor: "#1d1714",
    }),
  },
  mom: {
    desc: "엄마 (올림머리, 분홍 카디건, 앞치마, 슬리퍼)",
    look: look({
      build: "regular",
      skin: "#f3c6a2",
      hair: { style: "bun", color: "#3a2a22" },
      lashes: true,
      lips: "#c8505a",
      top: { kind: "cardigan", color: "#f0a0b0", color2: "#fff7f0", pattern: "plain", longSleeves: true },
      bottom: { kind: "pants", color: "#6b5d73" },
      apron: "#ffe08a",
      feet: "slippers",
      feetColor: "#f28c8c",
    }),
  },
  son: {
    desc: "20대 아들 (부스스한 머리, 초록 후드티, 반바지, 양말)",
    look: look({
      build: "slim",
      hair: { style: "messy", color: "#231c18" },
      top: { kind: "hoodie", color: "#7cc68d", color2: "#5aa36d", pattern: "plain", longSleeves: true },
      bottom: { kind: "shorts", color: "#3f4f6e" },
      feet: "socks",
      feetColor: "#ffffff",
    }),
  },
  planner: {
    desc: "계획형 J (가르마 머리, 안경, 하늘색 체크 셔츠, 면바지)",
    look: look({
      build: "regular",
      hair: { style: "neat", color: "#2b211c" },
      glasses: "#3a3f52",
      top: { kind: "shirt", color: "#9cc4f0", color2: "#ffffff", pattern: "check", longSleeves: true },
      bottom: { kind: "pants", color: "#cbb791" },
      feet: "socks",
      feetColor: "#3d4a63",
    }),
  },
  freestyle: {
    desc: "즉흥형 P (까치집 머리, 주황 반팔티, 반바지, 맨발)",
    look: look({
      build: "regular",
      hair: { style: "messy", color: "#4a3324" },
      top: { kind: "tee", color: "#ffad5c", color2: "#ffffff", pattern: "plain", longSleeves: false },
      bottom: { kind: "shorts", color: "#5d6b8a" },
      feet: "bare",
    }),
  },
  daughter: {
    desc: "20대 딸 (단발, 노란 맨투맨, 청바지)",
    look: look({
      build: "slim",
      skin: "#f5cba8",
      hair: { style: "bob", color: "#2e211b" },
      lashes: true,
      lips: "#d0606a",
      top: { kind: "tee", color: "#ffd66b", color2: "#ffffff", pattern: "plain", longSleeves: true },
      bottom: { kind: "pants", color: "#4f6fa8" },
      feet: "socks",
      feetColor: "#ffffff",
    }),
  },
  grandma: {
    desc: "할머니 (뽀글 파마 흰머리, 꽃무늬 조끼 느낌, 몸빼 바지)",
    look: look({
      skin: "#eebf9a",
      hair: { style: "bob", color: "#d9d4cf" },
      glasses: "#8a6a4a",
      top: { kind: "cardigan", color: "#b96bb0", color2: "#f6e3f2", pattern: "dots", longSleeves: true },
      bottom: { kind: "pants", color: "#7a5a9a" },
      feet: "slippers",
      feetColor: "#8fb8de",
    }),
  },
};

export type LookSpec = string | (Partial<Look> & { base?: string });

export function resolveLook(spec: LookSpec): Look {
  if (typeof spec === "string") {
    const l = LOOKS[spec];
    if (!l) throw new Error(`Unknown look "${spec}". Known: ${Object.keys(LOOKS).join(", ")}`);
    return l.look;
  }
  const from = spec.base ? resolveLook(spec.base) : base;
  const { base: _b, ...rest } = spec;
  return {
    ...from,
    ...rest,
    hair: { ...from.hair, ...(rest.hair ?? {}) },
    top: { ...from.top, ...(rest.top ?? {}) },
    bottom: { ...from.bottom, ...(rest.bottom ?? {}) },
  };
}

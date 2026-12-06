import type { V3 } from "../lib/anim";
import { aL, aR, Hand, Pose, pose } from "./rig";

/**
 * Named upper-body poses. Legs are never posed here: they are solved by IK
 * from the footsteps (standing/walking) or from the seat (sitting).
 *
 * Hands that must touch the body use IK targets instead of joint angles:
 *   frame "chest": x = his left, y = up, z = forward, origin at the chest joint
 *   frame "head":  same axes, origin at the centre of the head (follows the neck)
 */
export type IkTarget = { frame: "chest" | "head"; p: V3 };
export type PoseDef = { desc: string; p: Pose; ik?: { L?: IkTarget; R?: IkTarget } };

const chest = (x: number, y: number, z: number): IkTarget => ({ frame: "chest", p: [x, y, z] });
const head = (x: number, y: number, z: number): IkTarget => ({ frame: "head", p: [x, y, z] });
const hands = (l: Hand, r: Hand = l) => ({ handL: l, handR: r });

export const POSES: Record<string, PoseDef> = {
  idle: {
    desc: "편하게 서 있기 (기본)",
    p: pose({ lean: [0.02, 0, 0], spine: [0.03, 0, 0], armL: aL(0.05, 0.13), elbowL: 0.28, armR: aR(0.05, 0.13), elbowR: 0.28 }),
  },
  straight: { desc: "차렷, 꼿꼿이", p: pose({ chest: [-0.05, 0, 0], neck: [-0.04, 0, 0], armL: aL(0.0, 0.1), elbowL: 0.1, armR: aR(0.0, 0.1), elbowR: 0.1 }) },
  proud: {
    desc: "허리에 손 (당당)",
    p: pose({ lean: [-0.03, 0, 0], chest: [-0.08, 0, 0], neck: [-0.1, 0, 0], ...hands("fist") }),
    ik: { L: chest(0.34, -0.28, 0.04), R: chest(-0.34, -0.28, 0.04) },
  },
  "arms-crossed": {
    desc: "팔짱",
    p: pose({ lean: [-0.04, 0, 0], chest: [-0.03, 0, 0], neck: [0.02, 0, 0] }),
    ik: { L: chest(-0.12, -0.05, 0.36), R: chest(0.12, -0.01, 0.37) },
  },
  shrug: {
    desc: "어깨 으쓱 (몰라~)",
    p: pose({ chest: [-0.05, 0, 0], neck: [0, 0, 0.18], armL: aL(0.3, 0.55), elbowL: 1.45, wristL: [0, 0, -0.7], armR: aR(0.3, 0.55), elbowR: 1.45, wristR: [0, 0, 0.7], ...hands("open") }),
  },
  facepalm: {
    desc: "이마 짚기 (하...)",
    p: pose({ lean: [0.05, 0, 0], spine: [0.08, 0, 0], neck: [0.38, 0, 0], handR: "open" }),
    ik: { R: head(-0.02, 0.05, 0.36) },
  },
  think: {
    desc: "턱 괴고 고민",
    p: pose({ neck: [-0.12, 0.15, 0.1], handR: "fist" }),
    ik: { R: head(0.0, -0.22, 0.3), L: chest(-0.06, -0.18, 0.34) },
  },
  point: { desc: "앞을 가리키기", p: pose({ chest: [0, -0.1, 0], armR: aR(1.45, 0.05), elbowR: 0.12, handR: "point" }) },
  "point-up": { desc: "위를 가리키기 (아이디어!)", p: pose({ armR: aR(2.7, 0.25), elbowR: 0.25, handR: "point", neck: [-0.15, 0, 0] }) },
  "point-self": { desc: "나? (자기 가리키기)", p: pose({ neck: [0.1, 0, 0.1], handR: "point" }), ik: { R: chest(-0.03, 0.1, 0.3) } },
  wave: { desc: "손 흔들기 (gesture wave와 함께)", p: pose({ armR: aR(0.45, 2.3), elbowR: 0.9, handR: "open" }) },
  cheer: { desc: "만세", p: pose({ chest: [-0.12, 0, 0], neck: [-0.2, 0, 0], armL: aL(0.3, 2.65), elbowL: 0.35, armR: aR(0.3, 2.65), elbowR: 0.35, ...hands("fist") }) },
  "fist-pump": { desc: "주먹 불끈 (아싸!)", p: pose({ chest: [-0.05, 0, 0], armR: aR(0.35, 1.2), elbowR: 2.2, handR: "fist", armL: aL(0.1, 0.2), elbowL: 0.6, handL: "fist" }) },
  flex: { desc: "알통 자랑", p: pose({ chest: [-0.08, 0, 0], armL: aL(0.15, 1.45), elbowL: 2.1, armR: aR(0.15, 1.45), elbowR: 2.1, ...hands("fist") }) },
  stop: { desc: "잠깐! (손바닥 앞으로)", p: pose({ lean: [-0.05, 0, 0], armL: aL(1.35, 0.2), elbowL: 0.2, wristL: [-1.2, 0, 0], armR: aR(1.35, 0.2), elbowR: 0.2, wristR: [-1.2, 0, 0], ...hands("open") }) },
  "hands-cheeks": { desc: "양손으로 볼 감싸기 (나홀로 집에 충격)", p: pose({ chest: [-0.05, 0, 0], ...hands("open") }), ik: { L: head(0.2, -0.1, 0.16), R: head(-0.2, -0.1, 0.16) } },
  scream: {
    desc: "비명 (팔 벌리고 몸 젖힘)",
    p: pose({ lean: [-0.07, 0, 0.04], spine: [-0.2, 0, 0], chest: [-0.12, 0, 0], neck: [-0.2, 0, 0], armL: aL(0.55, 1.2), elbowL: 0.35, wristL: [-0.35, 0, 0], armR: aR(0.55, 1.2), elbowR: 0.35, wristR: [-0.35, 0, 0], ...hands("open") }),
  },
  "cover-mouth": { desc: "입 막기 (헉)", p: pose({ neck: [0.05, 0, 0], handR: "open" }), ik: { R: head(0.0, -0.18, 0.34) } },
  plead: { desc: "두 손 모아 애원", p: pose({ neck: [0.05, 0, 0.12], ...hands("grip") }), ik: { L: chest(0.03, 0.06, 0.38), R: chest(-0.03, 0.06, 0.38) } },
  "hold-phone": { desc: "휴대폰 보기 (오른손, grab phone과 함께)", p: pose({ neck: [0.25, 0, 0], handR: "grip" }), ik: { R: chest(-0.05, 0.06, 0.38) } },
  "phone-ear": { desc: "전화 받기 (오른손을 귀에)", p: pose({ neck: [0, 0, -0.12], handR: "grip" }), ik: { R: head(-0.26, -0.04, 0.06) } },
  carry: { desc: "두 손으로 상자 들기", p: pose({ lean: [-0.06, 0, 0], ...hands("open") }), ik: { L: chest(0.2, -0.12, 0.42), R: chest(-0.2, -0.12, 0.42) } },
  sneak: {
    desc: "살금살금 (몸 웅크리고 손 앞으로)",
    p: pose({ lean: [0.2, 0, 0], spine: [0.1, 0, 0], chest: [0.1, 0, 0], neck: [-0.34, 0, 0], armL: aL(1.0, 0.42, 0.35), elbowL: 2.0, wristL: [0.95, 0, 0], armR: aR(1.0, 0.42, 0.35), elbowR: 2.0, wristR: [0.95, 0, 0], ...hands("paw") }),
  },
  run: { desc: "달리기 상체 (walk speed run과 함께 자동 적용됨)", p: pose({ lean: [0.28, 0, 0], spine: [0.08, 0, 0], neck: [-0.25, 0, 0], armL: aL(0.2, 0.2), elbowL: 1.6, armR: aR(0.2, 0.2), elbowR: 1.6, ...hands("fist") }) },
  slump: { desc: "축 처짐 (좌절)", p: pose({ lean: [0.12, 0, 0], spine: [0.2, 0, 0], chest: [0.15, 0, 0], neck: [0.45, 0, 0], armL: aL(0.12, 0.05), elbowL: 0.15, armR: aR(0.12, 0.05), elbowR: 0.15 }) },
  flinch: {
    desc: "움찔 (뒤로 젖힘)",
    p: pose({ lean: [-0.08, 0, 0], spine: [-0.06, 0, 0], chest: [-0.1, 0, 0], neck: [-0.12, 0, 0], armL: aL(0.45, 0.5), elbowL: 1.1, armR: aR(0.45, 0.5), elbowR: 1.1, ...hands("open") }),
  },
  peek: {
    desc: "빼꼼 (몸 기울여 엿보기)",
    p: pose({ lean: [0.24, 0, -0.1], spine: [0.1, 0, -0.06], chest: [0.06, 0, 0], neck: [-0.18, 0, 0.12], armL: aL(0.9, 0.35, 0.2), elbowL: 1.3, armR: aR(0.45, 0.25), elbowR: 1.2, handL: "grip", handR: "paw" }),
  },
  bow: { desc: "꾸벅 인사", p: pose({ lean: [0.45, 0, 0], spine: [0.2, 0, 0], neck: [0.2, 0, 0], armL: aL(0.25, 0.02), elbowL: 0.1, armR: aR(0.25, 0.02), elbowR: 0.1 }) },
  reach: { desc: "두 손 뻗기", p: pose({ lean: [0.08, 0, 0], armL: aL(1.25, 0.12), elbowL: 0.25, armR: aR(1.25, 0.12), elbowR: 0.25, ...hands("open") }) },
  offer: { desc: "한 손으로 내밀기 (grab한 물건 건네기)", p: pose({ lean: [0.06, 0, 0], armR: aR(1.05, 0.12), elbowR: 0.55, handR: "grip" }) },
  "hand-raise": { desc: "손 들기 (저요!)", p: pose({ armR: aR(0.35, 2.75), elbowR: 0.2, handR: "open" }) },
  shh: { desc: "쉿! (검지를 입에)", p: pose({ neck: [0.05, 0, 0], handR: "point" }), ik: { R: head(0.0, -0.18, 0.36) } },
  "head-scratch": { desc: "머리 긁적 (민망)", p: pose({ neck: [0.05, 0, 0.15], handR: "open" }), ik: { R: head(-0.16, 0.2, 0.08) } },
  "hands-up": { desc: "두 손 들기 (항복 / 패닉)", p: pose({ armL: aL(0.45, 2.35), elbowL: 0.55, armR: aR(0.45, 2.35), elbowR: 0.55, ...hands("open") }) },
  stretch: { desc: "기지개", p: pose({ lean: [-0.1, 0, 0], chest: [-0.15, 0, 0], neck: [-0.25, 0, 0], armL: aL(0.25, 2.95), elbowL: 0.35, armR: aR(0.25, 2.95), elbowR: 0.35, ...hands("fist") }) },
  "thumbs-up": { desc: "엄지 척", p: pose({ armR: aR(0.9, 0.12), elbowR: 1.4, wristR: [0, -1.3, 0], handR: "thumb" }) },
  peace: { desc: "브이 (V)", p: pose({ neck: [0, 0, 0.15], armR: aR(0.85, 0.35), elbowR: 2.0, handR: "peace" }) },
  type: { desc: "타자 치기 (책상 앞, gesture type과 함께)", p: pose({ lean: [0.06, 0, 0], neck: [0.12, 0, 0] }), ik: { L: chest(0.13, -0.2, 0.48), R: chest(-0.13, -0.2, 0.48) } },
  "sit-relaxed": { desc: "앉아서 손은 허벅지 위", p: pose({ lean: [-0.03, 0, 0] }), ik: { L: chest(0.14, -0.38, 0.38), R: chest(-0.14, -0.38, 0.38) } },
  "sit-slouch": { desc: "앉아서 늘어짐", p: pose({ lean: [-0.22, 0, 0], spine: [-0.08, 0, 0], neck: [0.25, 0, 0] }), ik: { L: chest(0.2, -0.32, 0.3), R: chest(-0.2, -0.32, 0.3) } },
  "sit-phone": { desc: "앉아서 휴대폰 보기", p: pose({ lean: [-0.12, 0, 0], neck: [0.32, 0, 0], handR: "grip" }), ik: { R: chest(-0.05, 0.02, 0.36), L: chest(0.16, -0.34, 0.34) } },
};

export type PoseName = keyof typeof POSES;

import type { z } from "zod";
import { EXPRESSIONS } from "../character/expressions";
import { LOOKS, resolveLook } from "../character/looks";
import { POSES } from "../character/poses";
import { clamp, V3 } from "../lib/anim";
import { ActionSpecT, BeatSpecT, LineSpecT, PlaceT, ReelSpec, ReelSpecT, ShotObj, TargetT, TextSpecT } from "../spec/schema";
import { PROP_TYPES, StateVal } from "../world/propTypes";
import { SetPreset, SETS } from "../world/sets";
import { approxHead, visibleAt } from "./approx";
import { GESTURES, MOVES, MUSIC, SFX, SHOTS, STICKERS, VOICES } from "./catalog";
import { Feet, feetFor, planStomp, planTurn, planWalk, Plan } from "./gait";
import type * as T from "./types";
import { D2R, dist2, estimateDur, fwdOf, hashId, headingTo, leftOf, outTime, syllables, wrapAngle } from "./util";

// =============================================================================
// reel.json → timeline.json
// Resolves every name (marks, props, actors, poses...), lays the beats out in
// time (lines decide how long a beat lasts unless it says `dur`), simulates the
// actors (footsteps, sitting, holding things) and derives the sounds the scene
// makes (footsteps, doors, pops) plus the music plan.
// =============================================================================

export type Issue = { level: "error" | "warning" | "info"; path: string; msg: string };
export type CompileResult = { timeline: T.Timeline | null; issues: Issue[]; requests: T.LineRequest[] };

type V2 = T.V2;
type Hand3 = "L" | "R" | "C";
type LookEv = { t: number; target: T.TTarget | null; auto: boolean; eyesOnly: boolean; fade: number };
type Sim = {
  id: string;
  idx: number;
  tr: T.ActorTrack;
  pos: V2;
  heading: number;
  feet: Feet;
  seat?: T.SeatRef;
  busy: number;
  hold: Partial<Record<Hand3, string>>;
  pose: string;
  looks: LookEv[];
};
type PropCur = { pos: V3; rot: number; on?: string; heldBy?: { actor: string; hand: Hand3 }; state: Record<string, StateVal> };
type Box = { id: string; c: V2; rot: number; hx: number; hz: number };

const PALETTE = ["#FFE14D", "#7FE3FF", "#FF9BD2", "#B8F27A", "#FFB86B", "#C9A8FF"];
const NARRATOR = "narrator";
const OBSTACLE_SKIP = new Set(["rug", "door", "keyboard", "papers", "mug", "phone", "tiny-item", "passport", "clothes", "clipboard", "sign", "jar", "plates", "frame", "whiteboard", "wall-clock", "digital-clock", "monitor"]);

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** " — 혹시 \"x\"?" when there is a close match. */
export function suggest(name: string, known: string[]): string {
  let best = "";
  let bd = 1e9;
  for (const k of known) {
    const d = lev(name.toLowerCase(), k.toLowerCase());
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  return best && bd <= Math.max(2, Math.floor(name.length / 3)) ? ` — 혹시 "${best}"?` : "";
}
const fmtPath = (p: (string | number)[]) => p.reduce<string>((s, k) => (typeof k === "number" ? `${s}[${k}]` : s ? `${s}.${k}` : k), "");
const isCoord = (v: unknown): v is V2 | V3 => Array.isArray(v) && v.length >= 2 && typeof v[0] === "number";
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const SUPPORTED = /^[가-힣ㄱ-ㆎ -~·‘’“”…—–×→←↑↓★☆♡♥♪♫○●　-〿 \n]*$/;

/** Schema errors in words a spec author can act on (zod's defaults are terse and English). */
function zodMsg(e: z.ZodIssue, raw: unknown): string {
  const at = e.path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string | number, unknown>)[k] : undefined), raw);
  if (at === undefined && e.code !== "unrecognized_keys") return "필수 항목이 없습니다 (docs/SPEC.md)";
  switch (e.code) {
    case "unrecognized_keys":
      return `모르는 항목: ${e.keys.join(", ")} — 철자나 위치를 확인하세요 (docs/SPEC.md)`;
    case "invalid_enum_value":
      return `"${String(e.received)}"는 쓸 수 없습니다 — 가능: ${e.options.join(", ")}`;
    case "invalid_type":
      return `${e.expected} 형식이어야 합니다 (지금: ${e.received})`;
    case "too_small":
      return e.type === "array" ? `최소 ${e.minimum}개가 필요합니다` : e.type === "string" ? "비어 있으면 안 됩니다" : `값이 너무 작습니다 (최소 ${e.minimum})`;
    case "too_big":
      return e.type === "array" ? `최대 ${e.maximum}개까지입니다` : `값이 너무 큽니다 (최대 ${e.maximum})`;
    case "invalid_string":
      return e.path.at(-1) === "id" ? `영문 소문자·숫자·하이픈만 쓸 수 있습니다 (예: office-exit)` : e.message;
    case "invalid_union":
      return `형식이 맞지 않습니다 (지금: ${JSON.stringify(at)?.slice(0, 60)}) — docs/SPEC.md의 예를 참고하세요`;
    default:
      return e.message;
  }
}

// ---------------------------------------------------------------------------
export function compileReel(raw: unknown, voice: T.VoiceInfo | null = null, opts: { fps?: number } = {}): CompileResult {
  const parsed = ReelSpec.safeParse(raw);
  if (!parsed.success) {
    return {
      timeline: null,
      requests: [],
      issues: parsed.error.issues.map((e) => ({ level: "error" as const, path: fmtPath(e.path), msg: zodMsg(e, raw) })),
    };
  }
  return new Compiler(parsed.data, voice, opts.fps ?? 30).run();
}

class Compiler {
  issues: Issue[] = [];
  sets: T.SetInstance[] = [];
  presets = new Map<string, SetPreset>();
  marks = new Map<string, { pos: V2; facing: number; set: string }>();
  props: Record<string, T.PropTrack> = {};
  pcur = new Map<string, PropCur>();
  actors: Record<string, Sim> = {};
  lines: T.TLine[] = [];
  beats: T.TBeat[] = [];
  overlays: T.Overlay[] = [];
  sfx: T.SfxCue[] = [];
  music: { t: number; kind: string }[] = [];
  timemap: T.Timeline["timemap"] = [];
  seatsTaken = new Map<string, string>();
  multi: boolean;
  /** scene time → output time is only known once a beat's length is; scene-time sounds wait here */
  sceneSfx: { s: number; name: string; gain: number }[] = [];

  constructor(
    public spec: ReelSpecT,
    public voice: T.VoiceInfo | null,
    public fps: number,
  ) {
    this.multi = Array.isArray(spec.set) && spec.set.length > 1;
  }

  err(path: string, msg: string) {
    this.issues.push({ level: "error", path, msg });
  }
  warn(path: string, msg: string) {
    this.issues.push({ level: "warning", path, msg });
  }
  info(path: string, msg: string) {
    this.issues.push({ level: "info", path, msg });
  }

  // =========================================================================
  run(): CompileResult {
    const spec = this.spec;
    this.setupSets();
    // props first (a cast member may sit on a moved chair), except those held by or placed at a cast member
    this.setupProps("place");
    this.setupCast();
    this.setupProps("cast");
    if (this.issues.some((i) => i.level === "error")) return { timeline: null, issues: this.issues, requests: [] };

    let t = 0;
    let s = 0;
    let shots: ShotObj[] = [{ type: "wide" }];
    let shotT0 = 0;
    spec.beats.forEach((b, i) => {
      const r = this.beat(b, i, t, s, shots, shotT0);
      t = r.t1;
      s = r.s1;
      shots = r.shots;
      shotT0 = r.shotT0;
    });
    const duration = t;

    this.autoGaze();
    this.autoSounds();
    this.finishProps();
    for (const a of Object.values(this.actors)) {
      const tr = a.tr;
      tr.steps.sort((x, y) => x.t0 - y.t0);
      tr.headings.sort((x, y) => x.t - y.t);
      tr.poses.sort((x, y) => x.t - y.t);
      tr.faces.sort((x, y) => x.t - y.t);
      tr.modes.sort((x, y) => x.t - y.t);
      tr.vis.sort((x, y) => x.t - y.t);
      for (const h of tr.holds) if (h.t1 > 1e8) h.t1 = duration + 10;
    }

    // ---- music plan
    let music: T.Timeline["music"] = null;
    if (spec.music) {
      const m = MUSIC[spec.music.style];
      if (!m) this.err("music.style", `알 수 없는 음악 스타일 "${spec.music.style}"${suggest(spec.music.style, Object.keys(MUSIC))}`);
      else {
        // freeze frames stop the music (a record-scratch beat) unless the beat says otherwise
        const cues = [...this.music];
        this.beats.forEach((b, i) => {
          const own = spec.beats[i].music;
          if (b.speed === 0 && !own && !cues.some((c) => Math.abs(c.t - b.t0) < 0.01)) cues.push({ t: b.t0, kind: "stop" });
          const prev = this.beats[i - 1];
          if (prev && prev.speed === 0 && b.speed > 0 && !own && !cues.some((c) => Math.abs(c.t - b.t0) < 0.01)) cues.push({ t: b.t0, kind: "resume" });
        });
        cues.push({ t: Math.max(0, duration - 0.7), kind: "end" });
        cues.sort((a, b) => a.t - b.t);
        music = { style: spec.music.style, bpm: spec.music.bpm ?? m.bpm, gain: spec.music.gain ?? 1, seed: spec.music.seed ?? 7, cues };
      }
    }

    // ---- cover frame
    let coverT = Math.min(0.6, duration / 2);
    let coverBeat: T.TBeat | undefined;
    if (spec.cover?.beat !== undefined) {
      const k = typeof spec.cover.beat === "number" ? spec.cover.beat : spec.beats.findIndex((b) => b.id === spec.cover!.beat);
      const b = this.beats[k];
      if (!b) this.err("cover.beat", `커버 비트 "${spec.cover.beat}"를 찾을 수 없습니다 (비트 id 또는 0부터 세는 번호)`);
      else coverT = Math.min(b.t1 - 0.05, b.t0 + (spec.cover.at ?? 0.5));
    }
    coverBeat = this.beats.find((b) => coverT >= b.t0 && coverT < b.t1) ?? this.beats[0];

    // ---- checks
    if (!spec.hook) this.warn("hook", "훅 문구가 없습니다 — 릴스는 첫 1~2초에 시선을 잡아야 합니다");
    if (duration > 45) this.warn("beats", `총 길이 ${duration.toFixed(1)}초 — 릴스는 15~35초가 가장 잘 봅니다`);
    if (duration < 7) this.warn("beats", `총 길이 ${duration.toFixed(1)}초 — 너무 짧습니다`);
    if (spec.hook && spec.hook.dur > duration) this.warn("hook.dur", "훅이 영상보다 깁니다");
    if (spec.hook) {
      const h1 = Math.min(spec.hook.dur, duration);
      const early = this.lines.find((l) => l.t0 < h1 + 0.1 && this.beats.find((b) => l.t0 >= b.t0 && l.t0 < b.t1)?.shots.length === 2);
      if (early) this.warn("hook", `분할 화면에서는 훅 제목이 가운데(자막 자리)에 떠서, 훅이 끝나기 전에 시작하는 대사 "${early.show}"의 자막이 ${h1}초 뒤에야 나옵니다 — 첫 대사 at을 훅 길이 뒤로 미루거나 hook.dur를 줄이세요`);
    }
    // a close/medium shot on someone crossing the room: the camera can only pan after them
    this.beats.forEach((b, i) => {
      if (b.speed <= 0) return;
      for (const sh of b.shots) {
        if (!["xclose", "close", "medium"].includes(sh.type) || !sh.on) continue;
        const A = this.actors[sh.on.split(",")[0]];
        if (!A) continue;
        const s1 = b.s0 + (b.t1 - b.t0) * b.speed;
        let travel = 0;
        const hs = [0, 0.25, 0.5, 0.75, 1].map((k) => approxHead(A.tr, b.s0 + (s1 - b.s0) * k));
        for (const a of hs) for (const c of hs) travel = Math.max(travel, Math.hypot(a[0] - c[0], a[2] - c[2]));
        if (travel > 2.0) this.warn(`beats[${i}].shot`, `${sh.type} 샷 동안 ${sh.on}이(가) ${travel.toFixed(1)}m 이동합니다 — full/wide로 바꾸거나 이동을 다른 비트로 나누면 화면이 안정됩니다`);
      }
      if (b.t1 - b.t0 > 6.5 && b.shots.length === 1 && b.speed > 0) this.warn(`beats[${i}]`, `한 컷이 ${(b.t1 - b.t0).toFixed(1)}초입니다 — 릴스는 2~4초마다 컷을 바꾸는 편이 좋습니다`);
    });
    for (const l of this.lines) {
      const txt = l.show.replace(/\n/g, "");
      if (txt.length > 34) this.warn(`line "${l.text.slice(0, 12)}…"`, `자막이 ${txt.length}자로 깁니다 — 두 대사로 나누면 읽기 쉽습니다`);
    }
    const texts: [string, string][] = [
      ...this.lines.map((l) => [`line "${l.text.slice(0, 10)}"`, l.show] as [string, string]),
      ...this.overlays.flatMap((o) => [o.text, o.sub].filter(Boolean).map((x) => [`text "${x!.slice(0, 10)}"`, x!] as [string, string])),
      ...(spec.hook ? [["hook", spec.hook.text + (spec.hook.sub ?? "")] as [string, string]] : []),
    ];
    for (const [p, x] of texts) {
      if (!SUPPORTED.test(x)) {
        const bad = [...x].filter((ch) => !SUPPORTED.test(ch));
        this.warn(p, `폰트에 없는 글자가 있습니다: ${[...new Set(bad)].join(" ")} — 이모지 대신 sticker(icon)를 쓰세요`);
      }
    }

    if (this.issues.some((i) => i.level === "error")) return { timeline: null, issues: this.issues, requests: [] };

    const firstSet = this.sets[0];
    void firstSet;
    const tl: T.Timeline = {
      version: 1,
      id: spec.id,
      title: spec.title,
      fps: this.fps,
      width: 1080,
      height: 1920,
      duration: r3(duration),
      frames: Math.max(1, Math.round(duration * this.fps)),
      sceneDuration: r3(s),
      timemap: this.timemap,
      beats: this.beats,
      lines: this.lines,
      actors: Object.fromEntries(Object.values(this.actors).map((a) => [a.id, a.tr])),
      props: this.props,
      sets: this.sets,
      overlays: this.overlays.sort((a, b) => a.t0 - b.t0),
      sfx: this.sfx.sort((a, b) => a.t - b.t),
      music,
      hook: spec.hook ? { text: spec.hook.text, sub: spec.hook.sub, t1: Math.min(spec.hook.dur, duration) } : null,
      captions: { style: spec.captions.style, y: spec.captions.y ?? 1290 },
      split: spec.split ? { labels: spec.split.labels, colors: spec.split.colors } : this.beats.some((b) => b.shots.length > 1) ? {} : null,
      // a split cover keeps its title on the seam, like the hook
      cover: { t: r3(coverT), title: spec.cover?.title ?? spec.hook?.text ?? spec.title, place: spec.cover?.place ?? (coverBeat && coverBeat.shots.length > 1 ? "middle" : "top") },
      end: spec.end,
      post: spec.post ? { caption: spec.post.caption, hashtags: spec.post.hashtags } : null,
      warnings: this.issues.filter((i) => i.level === "warning").map((i) => `${i.path}: ${i.msg}`),
    };
    const seen = new Set<string>();
    const requests: T.LineRequest[] = [];
    for (const l of this.lines) {
      if (seen.has(l.id)) continue;
      seen.add(l.id);
      requests.push({ id: l.id, who: l.who, voice: l.voice, speed: l.speed, text: l.text, ...(l.show !== l.text ? { show: l.show.replace(/\n/g, " ") } : {}) });
    }
    return { timeline: tl, issues: this.issues, requests };
  }

  // =========================================================================
  // World
  // =========================================================================
  setupSets() {
    const list = Array.isArray(this.spec.set) ? this.spec.set : [this.spec.set];
    list.forEach((ss, i) => {
      const preset = SETS[ss.preset];
      const path = Array.isArray(this.spec.set) ? `set[${i}]` : "set";
      if (!preset) {
        this.err(`${path}.preset`, `알 수 없는 세트 "${ss.preset}"${suggest(ss.preset, Object.keys(SETS))} (가능: ${Object.keys(SETS).join(", ")})`);
        return;
      }
      const id = ss.id ?? (this.multi ? `s${i + 1}` : ss.preset);
      const at: V2 = ss.at ?? (this.multi ? [i * 14, 0] : [0, 0]);
      this.sets.push({ id, preset: ss.preset, at, time: ss.time, wall: ss.wall, floor: ss.floor });
      this.presets.set(id, preset);
      const pre = this.multi ? `${id}.` : "";
      for (const [m, mk] of Object.entries(preset.marks)) this.marks.set(pre + m, { pos: [mk.at[0] + at[0], mk.at[1] + at[1]], facing: mk.facing * D2R, set: id });
      const without = new Set(ss.without ?? []);
      for (const w of without) if (!preset.furniture[w] && !preset.doors.some((d) => d.id === w)) this.warn(`${path}.without`, `"${w}"는 이 세트에 없습니다${suggest(w, Object.keys(preset.furniture))}`);
      // furniture in dependency order (things that stand "on" others come after them)
      const order = Object.keys(preset.furniture).sort((a, b) => (preset.furniture[a].on ? 1 : 0) - (preset.furniture[b].on ? 1 : 0));
      for (const fid of order) {
        if (without.has(fid)) continue;
        const f = preset.furniture[fid];
        if (f.on && without.has(f.on)) continue;
        const ty = PROP_TYPES[f.type];
        const scale = f.scale ?? 1;
        let pos: V3;
        if (f.at.length === 3) pos = [f.at[0] + at[0], f.at[1], f.at[2] + at[1]];
        else {
          let y = ty?.wallY ?? 0;
          if (f.on) {
            const sup = this.props[pre + f.on];
            y = sup ? sup.base.pos[1] + (PROP_TYPES[sup.type].surface ?? 0) * sup.scale : 0;
          }
          pos = [f.at[0] + at[0], y, f.at[1] + at[1]];
        }
        this.addProp(pre + fid, f.type, pos, f.rot ?? 0, scale, { ...(f.state ?? {}) }, id, { text: f.text, color: f.color, on: f.on ? pre + f.on : undefined });
      }
      if (preset.room) {
        const { w, d } = preset.room;
        for (const dr of preset.doors) {
          if (!dr.leaf || without.has(dr.id)) continue;
          const pos: V3 = dr.wall === "right" ? [w / 2 + at[0], 0, dr.c + at[1]] : dr.wall === "left" ? [-w / 2 + at[0], 0, dr.c + at[1]] : [dr.c + at[0], 0, -d / 2 + at[1]];
          const rot = dr.wall === "right" ? -90 : dr.wall === "left" ? 90 : 0;
          this.addProp(pre + dr.id, "door", pos, rot, dr.w / 0.95, {}, id, {});
        }
      }
    });
  }

  addProp(id: string, type: string, pos: V3, rotDeg: number, scale: number, state: Record<string, StateVal>, set: string, extra: { text?: string; color?: string; on?: string; hidden?: boolean }) {
    const ty = PROP_TYPES[type];
    const state0 = { ...(ty?.state ?? {}), ...state };
    this.props[id] = { id, type, base: { pos, rot: rotDeg }, scale, color: extra.color, text: extra.text, state0, hidden: !!extra.hidden, set, events: [] };
    this.pcur.set(id, { pos: [...pos] as V3, rot: rotDeg, on: extra.on, state: { ...state0 } });
  }

  setAt(p: V2): string {
    let best = this.sets[0]?.id ?? "";
    let bd = 1e9;
    for (const s of this.sets) {
      const pr = this.presets.get(s.id)!;
      const dx = Math.abs(p[0] - s.at[0]) - (pr.room ? pr.room.w / 2 + 1.5 : 3);
      const dz = Math.abs(p[1] - s.at[1]) - (pr.room ? pr.room.d / 2 + 1.5 : 3);
      const d = Math.max(dx, dz);
      if (d < bd) {
        bd = d;
        best = s.id;
      }
    }
    return best;
  }

  setupCast() {
    const ids = Object.keys(this.spec.cast);
    if (!ids.length) this.err("cast", "출연자가 한 명 이상 필요합니다");
    ids.forEach((id, idx) => {
      const a = this.spec.cast[id];
      const path = `cast.${id}`;
      if (id === NARRATOR || id === "camera") this.err(path, `"${id}"는 예약된 이름입니다`);
      let look;
      try {
        look = resolveLook(a.look as never);
      } catch {
        const name = typeof a.look === "string" ? a.look : String((a.look as { base?: string }).base);
        this.err(`${path}.look`, `알 수 없는 룩 "${name}"${suggest(name, Object.keys(LOOKS))} (가능: ${Object.keys(LOOKS).join(", ")})`);
        return;
      }
      if (a.voice && !VOICES[a.voice]) this.err(`${path}.voice`, `알 수 없는 목소리 "${a.voice}" (가능: ${Object.keys(VOICES).join(", ")})`);
      const tr: T.ActorTrack = {
        id,
        look,
        name: a.name ?? id,
        color: a.color ?? PALETTE[idx % PALETTE.length],
        voice: a.voice,
        start: { pos: [0, 0], heading: 0, hidden: !!a.hidden },
        steps: [],
        headings: [],
        modes: [],
        poses: [],
        faces: [],
        looks: [],
        reaches: [],
        gestures: [],
        jumps: [],
        talks: [],
        vis: [],
        moves: [],
        holds: [],
      };
      const sim: Sim = { id, idx, tr, pos: [0, 0], heading: 0, feet: feetFor([0, 0], 0), busy: 0, hold: {}, pose: "idle", looks: [] };
      this.actors[id] = sim;
    });
    // positions after everyone exists (an actor may be placed relative to another)
    for (const id of Object.keys(this.actors)) {
      const a = this.spec.cast[id];
      const sim = this.actors[id];
      const path = `cast.${id}`;
      let heading = 0;
      let pos: V2 = [0, 0];
      if (typeof a.at === "string" && this.marks.has(a.at)) {
        const m = this.marks.get(a.at)!;
        pos = m.pos;
        heading = m.facing;
      } else {
        const r = this.placePoint(a.at, `${path}.at`);
        if (r) pos = r;
      }
      if (a.facing !== undefined) heading = this.faceAngle(a.facing, pos, `${path}.facing`) ?? heading;
      sim.pos = pos;
      sim.heading = heading;
      if (a.sit) {
        const seat = this.seatFor(a.sit, sim, `${path}.sit`);
        if (seat) {
          sim.pos = seat.approach;
          sim.heading = seat.facing;
          sim.seat = seat;
          sim.tr.start.seat = seat;
        }
      }
      sim.feet = feetFor(sim.pos, sim.heading);
      sim.tr.start.pos = sim.pos;
      sim.tr.start.heading = sim.heading;
      const pose = a.pose ?? (a.sit ? "sit-relaxed" : "idle");
      if (!POSES[pose]) this.err(`${path}.pose`, `알 수 없는 포즈 "${pose}"${suggest(pose, Object.keys(POSES))}`);
      sim.tr.poses.push({ t: 0, name: pose, fade: 0 });
      sim.pose = pose;
      const face = a.face ?? "neutral";
      if (!EXPRESSIONS[face]) this.err(`${path}.face`, `알 수 없는 표정 "${face}"${suggest(face, Object.keys(EXPRESSIONS))}`);
      sim.tr.faces.push({ t: 0, name: face, fade: 0 });
    }
  }

  setupProps(phase: "place" | "cast") {
    for (const [id, p] of Object.entries(this.spec.props)) {
      const path = `props.${id}`;
      const needsCast = !!p.held || (typeof p.at === "string" && p.at in this.spec.cast);
      if (needsCast !== (phase === "cast")) continue;
      const ty = PROP_TYPES[p.type];
      if (!ty) {
        this.err(`${path}.type`, `알 수 없는 소품 "${p.type}"${suggest(p.type, Object.keys(PROP_TYPES))}`);
        continue;
      }
      if (this.props[id] && !p.at && !p.on && !p.held) {
        // overriding a preset prop's look/state only
        const P = this.props[id];
        if (P.type !== p.type) this.warn(path, `세트의 "${id}"(${P.type})를 ${p.type}로 바꿉니다`);
        P.type = p.type;
        Object.assign(P.state0, p.state ?? {});
        Object.assign(this.pcur.get(id)!.state, p.state ?? {});
        if (p.text !== undefined) P.text = p.text;
        if (p.color !== undefined) P.color = p.color;
        if (p.scale !== undefined) P.scale = p.scale;
        if (p.rot !== undefined) P.base.rot = p.rot;
        if (p.hidden !== undefined) P.hidden = p.hidden;
        continue;
      }
      const scale = p.scale ?? 1;
      let pos: V3 = [0, ty.wallY ?? 0, 0];
      let rot = p.rot ?? 0;
      if (p.on) {
        const sup = this.props[p.on];
        if (!sup) this.err(`${path}.on`, `"${p.on}" 소품이 없습니다${suggest(p.on, Object.keys(this.props))}`);
        else {
          const sty = PROP_TYPES[sup.type];
          if (sty.surface === undefined) this.warn(`${path}.on`, `${sup.type}에는 물건을 올리기 어렵습니다`);
          pos = [sup.base.pos[0], sup.base.pos[1] + (sty.surface ?? sty.size[1]) * sup.scale, sup.base.pos[2]];
          if (p.rot === undefined) rot = sup.base.rot;
        }
      }
      if (p.at !== undefined) {
        if (isCoord(p.at)) pos = p.at.length === 3 ? [p.at[0], p.at[1], p.at[2]] : [p.at[0], pos[1], p.at[1]];
        else {
          const q = this.placePoint(p.at, `${path}.at`);
          if (q) pos = [q[0], pos[1], q[1]];
          const m = this.marks.get(p.at);
          if (m && p.rot === undefined) rot = m.facing / D2R;
        }
      }
      if (p.offset) pos = [pos[0] + p.offset[0], pos[1] + p.offset[1], pos[2] + p.offset[2]];
      this.addProp(id, p.type, pos, rot, scale, { ...(p.state ?? {}) }, this.setAt([pos[0], pos[2]]), { text: p.text, color: p.color, on: p.on, hidden: p.hidden });
      if (p.held) {
        const [who, hs] = p.held.split(".");
        const A = this.actors[who];
        if (!A) this.err(`${path}.held`, `"${who}" 출연자가 없습니다${suggest(who, Object.keys(this.actors))}`);
        else {
          const hand: Hand3 = hs === "L" ? "L" : hs === "C" || ty.grip?.hand === "both" ? "C" : "R";
          this.props[id].heldBy = { actor: who, hand };
          this.pcur.get(id)!.heldBy = { actor: who, hand };
          A.hold[hand] = id;
          A.tr.holds.push({ t0: -1, t1: 1e9, hand, prop: id });
          if (hand === "C" && A.pose === "idle") {
            A.tr.poses[0] = { t: 0, name: "carry", fade: 0 };
            A.pose = "carry";
          }
        }
      }
    }
  }

  // =========================================================================
  // Names → places / targets
  // =========================================================================
  propXZ(id: string): V2 {
    const c = this.pcur.get(id)!;
    if (c.heldBy) return this.actors[c.heldBy.actor].pos;
    return [c.pos[0], c.pos[2]];
  }

  /** A plain floor point for a name (no approach logic). */
  placePoint(p: PlaceT, path: string): V2 | null {
    if (isCoord(p)) return p.length === 3 ? [p[0], p[2]] : [p[0], p[1]];
    const m = this.marks.get(p);
    if (m) return m.pos;
    if (this.actors[p]) return this.actors[p].pos;
    if (this.props[p]) return this.propXZ(p);
    this.err(path, `알 수 없는 위치 "${p}"${suggest(p, [...this.marks.keys(), ...Object.keys(this.props), ...Object.keys(this.actors)])}`);
    return null;
  }

  /** Where to stand to use a prop, and which way to face. */
  approach(id: string, me: Sim): { pos: V2; face: number } {
    const P = this.props[id];
    const c = this.pcur.get(id)!;
    const ty = PROP_TYPES[P.type];
    if (c.heldBy) {
      const o = this.actors[c.heldBy.actor];
      return this.nearActor(o, me);
    }
    // stand at the front of what it stands on (a jar on the counter → in front of the counter)
    let ref = id;
    if (c.on && this.props[c.on] && PROP_TYPES[this.props[c.on].type].surface !== undefined) ref = c.on;
    const R = this.props[ref];
    const rc = this.pcur.get(ref)!;
    const rty = PROP_TYPES[R.type];
    const rot = rc.rot * D2R;
    const f = fwdOf(rot);
    const l = leftOf(rot);
    const dx = c.pos[0] - rc.pos[0];
    const dz = c.pos[2] - rc.pos[2];
    const lx = clamp(dx * l[0] + dz * l[1], -(rty.size[0] * R.scale) / 2 + 0.1, (rty.size[0] * R.scale) / 2 - 0.1);
    let depth = (rty.size[2] * R.scale) / 2 + 0.42;
    if (R.type === "door") {
      const side = (me.pos[0] - rc.pos[0]) * f[0] + (me.pos[1] - rc.pos[2]) * f[1] >= 0 ? 1 : -1;
      depth = 0.62 * side;
      const pos: V2 = [rc.pos[0] + f[0] * depth - l[0] * 0.05, rc.pos[2] + f[1] * depth - l[1] * 0.05];
      return { pos, face: side > 0 ? rot + Math.PI : rot };
    }
    if (rty.wallY !== undefined) depth = 0.85;
    if (ty.seat && ref === id) depth = (rty.size[2] * R.scale) / 2 + 0.5;
    const pos: V2 = [rc.pos[0] + f[0] * depth + l[0] * lx, rc.pos[2] + f[1] * depth + l[1] * lx];
    return { pos, face: rot + Math.PI };
  }

  nearActor(o: Sim, me: Sim): { pos: V2; face: number } {
    let dx = me.pos[0] - o.pos[0];
    let dz = me.pos[1] - o.pos[1];
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) [dx, dz] = fwdOf(o.heading);
    else {
      dx /= d;
      dz /= d;
    }
    const pos: V2 = [o.pos[0] + dx * 0.85, o.pos[1] + dz * 0.85];
    return { pos, face: headingTo(pos, o.pos) };
  }

  /** A walk destination: marks are exact; props and actors mean "go up to it". */
  resolvePlace(p: PlaceT, me: Sim, path: string): { pos: V2; face?: number; exclude: string[] } | null {
    if (isCoord(p)) return { pos: p.length === 3 ? [p[0], p[2]] : [p[0], p[1]], exclude: [] };
    if (this.marks.has(p)) return { pos: this.marks.get(p)!.pos, exclude: [] };
    if (this.actors[p]) {
      if (p === me.id) return { pos: me.pos, exclude: [] };
      return { ...this.nearActor(this.actors[p], me), exclude: [] };
    }
    if (this.props[p]) {
      const a = this.approach(p, me);
      const c = this.pcur.get(p)!;
      return { ...a, exclude: [p, ...(c.on ? [c.on] : [])] };
    }
    this.err(path, `알 수 없는 위치 "${p}"${suggest(p, [...this.marks.keys(), ...Object.keys(this.props), ...Object.keys(this.actors)])}`);
    return null;
  }

  resolveTarget(v: TargetT, path: string): T.TTarget | null {
    if (isCoord(v)) return { kind: "point", p: [v[0], v[1], v[2]] };
    if (v === "camera") return { kind: "camera" };
    const parts = ["head", "chest", "handL", "handR", "feet"] as const;
    const dot = v.lastIndexOf(".");
    if (dot > 0) {
      const a = v.slice(0, dot);
      const part = v.slice(dot + 1) as (typeof parts)[number];
      if (this.actors[a] && parts.includes(part)) return { kind: "actor", id: a, part };
    }
    if (this.actors[v]) return { kind: "actor", id: v, part: "head" };
    if (this.props[v]) return { kind: "prop", id: v };
    const m = this.marks.get(v);
    if (m) return { kind: "point", p: [m.pos[0], 1.45, m.pos[1]] };
    this.err(path, `알 수 없는 대상 "${v}"${suggest(v, ["camera", ...Object.keys(this.actors), ...Object.keys(this.props), ...this.marks.keys()])} — camera, 출연자(.head/.chest/.handR), 소품, 마크, [x,y,z]`);
    return null;
  }

  targetXZ(v: TargetT, path: string): V2 | null {
    if (isCoord(v)) return [v[0], v[2]];
    if (v === "camera") {
      const set = this.sets[0];
      const w = this.presets.get(set.id)!.wide.pos;
      return [w[0] + set.at[0], w[2] + set.at[1]];
    }
    const base = v.includes(".") && this.actors[v.split(".")[0]] ? v.split(".")[0] : v;
    if (this.actors[base]) return this.actors[base].pos;
    if (this.props[base]) return this.propXZ(base);
    const m = this.marks.get(v);
    if (m) return m.pos;
    this.err(path, `알 수 없는 대상 "${v}"${suggest(v, ["camera", ...Object.keys(this.actors), ...Object.keys(this.props), ...this.marks.keys()])}`);
    return null;
  }

  /** face_to / facing: degrees (0 = toward the default camera) or something to face. */
  faceAngle(v: number | TargetT, from: V2, path: string): number | undefined {
    if (typeof v === "number") return v * D2R;
    const q = this.targetXZ(v, path);
    if (!q) return undefined;
    if (dist2(q, from) < 0.05) return undefined;
    return headingTo(from, q);
  }

  seatFor(name: string, me: Sim, path: string): T.SeatRef | null {
    const [id, idxS] = name.split("#");
    const P = this.props[id];
    if (!P) {
      this.err(path, `앉을 곳 "${id}"가 없습니다${suggest(id, Object.keys(this.props))}`);
      return null;
    }
    const ty = PROP_TYPES[P.type];
    if (!ty.seat) {
      const seats = Object.values(this.props).filter((p) => PROP_TYPES[p.type].seat).map((p) => p.id);
      this.err(path, `${P.type}에는 앉을 수 없습니다 (앉을 수 있는 소품: ${seats.join(", ") || "없음"})`);
      return null;
    }
    const c = this.pcur.get(id)!;
    const rot = c.rot * D2R;
    const f = fwdOf(rot);
    const l = leftOf(rot);
    const mk = (i: number): T.SeatRef => {
      const xs = ty.seat!.xs[i] * P.scale;
      const pos: V3 = [c.pos[0] - l[0] * xs + f[0] * ty.seat!.depth, c.pos[1] + ty.seat!.h * P.scale, c.pos[2] - l[1] * xs + f[1] * ty.seat!.depth];
      const knee = P.type === "office-chair" ? 0.4 : 0.44;
      return { prop: id, pos, facing: rot, approach: [pos[0] + f[0] * knee, pos[2] + f[1] * knee], h: pos[1] };
    };
    let i = -1;
    if (idxS !== undefined) {
      i = Number(idxS) - 1;
      if (!(i >= 0 && i < ty.seat.xs.length)) {
        this.err(path, `${id}의 자리는 #1~#${ty.seat.xs.length}입니다`);
        return null;
      }
    } else {
      let bd = 1e9;
      ty.seat.xs.forEach((_, k) => {
        const taken = this.seatsTaken.get(`${id}#${k}`);
        if (taken && taken !== me.id) return;
        const s = mk(k);
        const d = dist2(s.approach, me.pos) + (taken === me.id ? -10 : 0);
        if (d < bd) {
          bd = d;
          i = k;
        }
      });
      if (i < 0) {
        this.err(path, `${id}에 빈 자리가 없습니다`);
        return null;
      }
    }
    const s = mk(i);
    this.seatsTaken.set(`${id}#${i}`, me.id);
    return s;
  }

  // =========================================================================
  // Paths around furniture
  // =========================================================================
  obstacles(exclude: Set<string>): Box[] {
    const out: Box[] = [];
    for (const P of Object.values(this.props)) {
      const c = this.pcur.get(P.id)!;
      if (exclude.has(P.id) || c.heldBy || c.pos[1] > 0.05 || OBSTACLE_SKIP.has(P.type)) continue;
      const ty = PROP_TYPES[P.type];
      if (!ty || ty.wallY !== undefined || ty.size[1] < 0.1) continue;
      out.push({ id: P.id, c: [c.pos[0], c.pos[2]], rot: c.rot * D2R, hx: (ty.size[0] * P.scale) / 2, hz: (ty.size[2] * P.scale) / 2 });
    }
    return out;
  }

  /** Waypoints (excluding `a`, including `b`) that walk around furniture. */
  route(a: V2, b: V2, exclude: string[]): V2[] {
    const PAD = 0.3;
    const toLocal = (o: Box, p: V2): V2 => {
      const l = leftOf(o.rot);
      const f = fwdOf(o.rot);
      const dx = p[0] - o.c[0];
      const dz = p[1] - o.c[1];
      return [dx * l[0] + dz * l[1], dx * f[0] + dz * f[1]];
    };
    const toWorld = (o: Box, q: V2): V2 => {
      const l = leftOf(o.rot);
      const f = fwdOf(o.rot);
      return [o.c[0] + l[0] * q[0] + f[0] * q[1], o.c[1] + l[1] * q[0] + f[1] * q[1]];
    };
    const inside = (o: Box, p: V2, pad: number) => {
      const q = toLocal(o, p);
      return Math.abs(q[0]) < o.hx + pad && Math.abs(q[1]) < o.hz + pad;
    };
    const hits = (o: Box, p: V2, q: V2) => {
      // Liang–Barsky against the padded box, in the box's frame
      const A = toLocal(o, p);
      const B = toLocal(o, q);
      let t0 = 0;
      let t1 = 1;
      const d = [B[0] - A[0], B[1] - A[1]];
      const lim = [o.hx + PAD - 0.02, o.hz + PAD - 0.02];
      for (let k = 0; k < 2; k++) {
        for (const [pp, qq] of [
          [-d[k], A[k] + lim[k]],
          [d[k], lim[k] - A[k]],
        ]) {
          if (Math.abs(pp) < 1e-9) {
            if (qq < 0) return false;
          } else {
            const r = qq / pp;
            if (pp < 0) t0 = Math.max(t0, r);
            else t1 = Math.min(t1, r);
            if (t0 > t1) return false;
          }
        }
      }
      return t1 - t0 > 0.02;
    };
    const ex = new Set(exclude);
    const obs = this.obstacles(ex).filter((o) => !inside(o, a, PAD * 0.6) && !inside(o, b, PAD * 0.6));
    const clear = (p: V2, q: V2) => !obs.some((o) => hits(o, p, q));
    if (clear(a, b)) return [b];
    // try going round one corner, then two (of the first box in the way)
    let best: V2[] | null = null;
    let bestL = 1e9;
    const first = obs.filter((o) => hits(o, a, b));
    for (const o of first) {
      const cs: V2[] = [
        [o.hx + PAD + 0.05, o.hz + PAD + 0.05],
        [-(o.hx + PAD + 0.05), o.hz + PAD + 0.05],
        [-(o.hx + PAD + 0.05), -(o.hz + PAD + 0.05)],
        [o.hx + PAD + 0.05, -(o.hz + PAD + 0.05)],
      ].map((q) => toWorld(o, q as V2));
      for (let i = 0; i < 4; i++) {
        const c = cs[i];
        if (clear(a, c) && clear(c, b)) {
          const L = dist2(a, c) + dist2(c, b);
          if (L < bestL) {
            bestL = L;
            best = [c, b];
          }
        }
        for (const j of [(i + 1) % 4, (i + 3) % 4]) {
          const c2 = cs[j];
          if (clear(a, c) && clear(c, c2) && clear(c2, b)) {
            const L = dist2(a, c) + dist2(c, c2) + dist2(c2, b);
            if (L < bestL) {
              bestL = L;
              best = [c, c2, b];
            }
          }
        }
      }
    }
    return best ?? [b];
  }

  // =========================================================================
  // Beats
  // =========================================================================
  parseShot(v: string | ShotObj, path: string): ShotObj | null {
    let o: ShotObj;
    if (typeof v === "string") {
      const m = v.match(/^([a-z]+)(?::([^@+]+))?(?:@(-?\d+(?:\.\d+)?))?(?:\+([a-z]+))?$/);
      if (!m) {
        this.err(path, `샷 "${v}"를 읽을 수 없습니다 — 예: "close:boss", "two:me,boss+push", "medium:me@30"`);
        return null;
      }
      o = { type: m[1] as ShotObj["type"], on: m[2], angle: m[3] !== undefined ? Number(m[3]) : undefined, move: m[4] as ShotObj["move"] };
    } else o = { ...v };
    if (!SHOTS[o.type]) {
      this.err(path, `알 수 없는 샷 "${o.type}"${suggest(o.type, Object.keys(SHOTS))}`);
      return null;
    }
    if (o.move && !MOVES[o.move]) this.err(path, `알 수 없는 카메라 무브 "${o.move}"${suggest(o.move, Object.keys(MOVES))}`);
    const names = o.on ? o.on.split(",").map((x) => x.trim()) : [];
    for (const n of names) {
      if (!this.actors[n] && !this.props[n] && !this.sets.some((s) => s.id === n)) this.err(path, `샷 대상 "${n}"가 없습니다${suggest(n, [...Object.keys(this.actors), ...Object.keys(this.props)])}`);
    }
    if ((o.type === "two" || o.type === "ots") && names.length !== 2) this.err(path, `${o.type} 샷은 두 대상이 필요합니다 (예: "${o.type}:me,boss")`);
    if (["full", "medium", "close", "xclose", "low", "top", "pov"].includes(o.type) && names.length === 0) {
      const first = Object.keys(this.actors)[0];
      o.on = first;
      if (Object.keys(this.actors).length > 1) this.warn(path, `${o.type} 샷에 대상(on)이 없어 "${first}"를 찍습니다`);
    }
    if (o.type === "insert" && names.length === 0) this.err(path, `insert 샷은 소품이 필요합니다 (예: "insert:clock")`);
    if (o.type === "fixed" && (!o.pos || !o.target)) this.err(path, "fixed 샷은 pos와 target이 필요합니다");
    return o;
  }

  beat(b: BeatSpecT, i: number, t0: number, s0: number, prevShots: ShotObj[], prevShotT0: number) {
    const path = `beats[${i}]`;
    const speed = b.speed ?? 1;
    const sAt = (at: number) => s0 + at * speed;

    // ---- camera
    let shots = prevShots;
    let shotT0 = prevShotT0;
    if (b.shot !== undefined) {
      const list: (string | ShotObj)[] = Array.isArray(b.shot) ? b.shot : [b.shot];
      const parsed = list.map((x, k) => this.parseShot(x, list.length > 1 ? `${path}.shot[${k}]` : `${path}.shot`));
      if (parsed.every(Boolean)) shots = parsed as ShotObj[];
      shotT0 = t0;
    } else if (i === 0) shots = [{ type: "wide" }];

    // ---- lines (output time)
    const says: LineSpecT[] = b.say ? (Array.isArray(b.say) ? b.say : [b.say]) : [];
    const myLines: T.TLine[] = [];
    let cursor = t0 + 0.15;
    let linesEnd = t0;
    says.forEach((L, k) => {
      const lp = says.length > 1 ? `${path}.say[${k}]` : `${path}.say`;
      const isN = L.who === NARRATOR;
      const A = this.actors[L.who];
      if (!isN && !A) {
        this.err(`${lp}.who`, `"${L.who}"는 출연자가 아닙니다${suggest(L.who, [NARRATOR, ...Object.keys(this.actors)])}`);
        return;
      }
      if (isN && !this.spec.narrator) {
        this.err(`${lp}.who`, `내레이션을 쓰려면 "narrator": {"voice": "M2"}를 추가하세요`);
        return;
      }
      const voice = isN ? this.spec.narrator!.voice : this.spec.cast[L.who].voice;
      if (!voice) {
        this.err(`cast.${L.who}.voice`, `"${L.who}"가 말을 하려면 voice가 필요합니다 (예: "M1", "F4")`);
        return;
      }
      if (!VOICES[voice]) this.err(isN ? "narrator.voice" : `cast.${L.who}.voice`, `알 수 없는 목소리 "${voice}"`);
      const sp = L.speed ?? (isN ? this.spec.narrator!.speed : this.spec.cast[L.who].speed) ?? (isN ? 1.0 : 1.05);
      const id = `l_${hashId(`${voice}|${sp.toFixed(2)}|${L.text}`)}`;
      const v = this.voice?.[id];
      const dur = v ? v.dur : estimateDur(L.text, sp);
      const start = L.at !== undefined ? t0 + L.at : cursor;
      const end = start + dur;
      cursor = end + 0.12;
      linesEnd = Math.max(linesEnd, end);
      const show = L.show ?? L.text;
      myLines.push({
        id,
        who: L.who,
        speaker: isN ? this.spec.narrator!.name ?? "내레이션" : A.tr.name,
        voice,
        speed: sp,
        text: L.text,
        show,
        caption: L.caption ?? true,
        color: isN ? "#FFFFFF" : A.tr.color,
        t0: r3(start),
        t1: r3(end),
        file: `voice/${id}.wav`,
        words: [],
        estimated: !v,
      });
      if (myLines.length > 1) {
        const prev = myLines[myLines.length - 2];
        if (prev.t1 > start + 0.05) this.warn(lp, `앞 대사와 ${(prev.t1 - start).toFixed(2)}초 겹칩니다`);
      }
    });

    // ---- actions (scene time)
    const acts = (b.do ?? []).map((a, k) => ({ a, k })).sort((x, y) => x.a.at - y.a.at || x.k - y.k);
    let actEnd = s0;
    for (const { a, k } of acts) actEnd = Math.max(actEnd, this.action(a, sAt(a.at), `${path}.do[${k}]`));

    // ---- length
    const texts = b.text ?? [];
    let textEnd = t0;
    for (const x of texts) if (x.dur) textEnd = Math.max(textEnd, t0 + x.at + x.dur);
    const cardDur = b.card ? b.card.dur ?? (b.card.style === "black" ? 1.5 : 1.25) : 0;
    let dur = b.dur;
    if (dur === undefined) {
      const need = [myLines.length ? linesEnd - t0 + 0.35 : 0, speed > 0 && actEnd > s0 ? (actEnd - s0) / speed + 0.25 : 0, textEnd - t0, cardDur];
      dur = Math.max(...need);
      dur = dur <= 0 ? 1.6 : Math.max(1.0, dur);
      dur = Math.min(15, dur);
    } else if (myLines.length && linesEnd > t0 + dur + 0.02) this.warn(`${path}.dur`, `대사가 비트(${dur}s)보다 ${(linesEnd - t0 - dur).toFixed(2)}초 깁니다 — 다음 비트와 겹쳐 들립니다`);
    const t1 = t0 + dur;
    const s1 = s0 + dur * speed;
    this.timemap.push({ t0: r3(t0), t1: r3(t1), s0: r3(s0), speed });

    // ---- words, lip sync
    for (const l of myLines) {
      const v = this.voice?.[l.id];
      let words: T.Word[];
      const tokens = l.show.split(/\s+/).filter(Boolean);
      const spread = (a: number, z: number) => {
        const w = tokens.map((x) => Math.max(0.5, syllables(x)));
        const tot = w.reduce((p, q) => p + q, 0);
        let c = a;
        return tokens.map((x, k) => {
          const d = ((z - a) * w[k]) / tot;
          const o = { text: x, t0: r3(c), t1: r3(c + d) };
          c += d;
          return o;
        });
      };
      if (v && v.words.length && l.show === l.text) words = v.words.map((w) => ({ text: w.text, t0: r3(l.t0 + w.t0), t1: r3(l.t0 + w.t1) }));
      else if (v && v.words.length) words = spread(l.t0 + v.words[0].t0, l.t0 + v.words[v.words.length - 1].t1);
      else words = spread(l.t0 + 0.05, l.t1 - 0.08);
      l.words = words;
      this.lines.push(l);
      if (l.who !== NARRATOR) {
        const A = this.actors[l.who];
        const toS = (t: number) => s0 + (t - t0) * speed;
        const syl: number[] = [];
        const src = v && v.words.length ? v.words.map((w) => ({ text: w.text, t0: l.t0 + w.t0, t1: l.t0 + w.t1 })) : words;
        for (const w of src) {
          const n = Math.max(1, Math.round(syllables(w.text)));
          for (let j = 0; j < n; j++) syl.push(r3(toS(w.t0 + ((j + 0.5) * (w.t1 - w.t0)) / n)));
        }
        if (speed > 0) A.tr.talks.push({ s0: r3(toS(l.t0)), s1: r3(toS(l.t1)), line: l.id, t0: l.t0, t1: l.t1, syl });
      }
    }

    // ---- overlays
    texts.forEach((x, k) => this.overlay(x, t0, t1, `${path}.text[${k}]`));

    // ---- sounds
    (b.sfx ?? []).forEach((x, k) => {
      const sp = `${path}.sfx[${k}]`;
      let name: string;
      let at = 0;
      let gain = 1;
      if (typeof x === "string") {
        const [n, a] = x.split("@");
        name = n;
        if (a !== undefined) {
          at = Number(a);
          if (!Number.isFinite(at)) this.err(sp, `"${x}" — 시간은 "이름@0.5"처럼 씁니다`);
        }
      } else {
        name = x.name;
        at = x.at;
        gain = x.gain ?? 1;
      }
      if (!SFX[name]) this.err(sp, `알 수 없는 효과음 "${name}"${suggest(name, Object.keys(SFX))}`);
      else this.sfx.push({ t: r3(t0 + at), name, gain, auto: false });
    });
    if (b.music) this.music.push({ t: t0, kind: b.music });

    // ---- the beat
    let card: T.TBeat["card"];
    if (b.card) card = { text: b.card.text, sub: b.card.sub, style: b.card.style, t0: r3(t0), t1: r3(Math.min(t1, t0 + cardDur)) };
    const cut = b.cut ?? (b.card?.style === "black" ? "fade" : "cut");
    this.beats.push({ i, id: b.id ?? `b${i}`, t0: r3(t0), t1: r3(t1), s0: r3(s0), speed, shots, shotT0: r3(shotT0), cut, fx: b.fx ?? [], card });
    if (cut === "whip") this.sfx.push({ t: Math.max(0, r3(t0 - 0.12)), name: "whoosh", gain: 0.8, auto: true });
    if (card && card.style !== "black") this.sfx.push({ t: r3(t0 + 0.02), name: "swoosh", gain: 0.6, auto: true });
    return { t1, s1, shots, shotT0 };
  }

  overlay(x: TextSpecT, bt0: number, bt1: number, path: string) {
    const t0 = bt0 + x.at;
    const t1 = x.dur ? t0 + x.dur : bt1;
    if (t1 <= t0) this.warn(path, "비트가 끝난 뒤에 시작합니다 (at을 확인하세요)");
    if (x.on && !this.actors[x.on] && !this.props[x.on]) this.err(`${path}.on`, `"${x.on}"가 없습니다${suggest(x.on, [...Object.keys(this.actors), ...Object.keys(this.props)])}`);
    if (x.kind === "sticker") {
      if (!x.icon) this.err(path, `sticker에는 icon이 필요합니다 (${Object.keys(STICKERS).join(" ")})`);
      else if (!STICKERS[x.icon]) this.err(`${path}.icon`, `알 수 없는 스티커 "${x.icon}"${suggest(x.icon, Object.keys(STICKERS))}`);
      if (!x.on) this.warn(path, "sticker는 on(누구 옆에)이 있으면 더 자연스럽습니다");
    }
    if ((x.kind === "label" || x.kind === "thought") && !x.on) this.warn(path, `${x.kind}에는 on(출연자/소품)이 필요합니다`);
    if (["big", "banner", "notify", "chat", "label", "thought"].includes(x.kind) && !x.text) this.err(path, `${x.kind}에는 text가 필요합니다`);
    if ((x.size !== undefined || x.y !== undefined) && x.kind !== "big") this.warn(path, "size와 y는 big에만 적용됩니다");
    if (x.kind === "big" && x.text && !x.pane) {
      // the slam settles at 150 px × size per line; keep it inside the safe area (230–1480 px) and 1000 px wide
      const lines = x.text.split("\n");
      const em = 150 * (x.size ?? 1);
      const cy = 230 + 1250 * (x.y ?? 0.42);
      const half = (lines.length * em * 1.05) / 2 + (x.sub ? 85 : 0) / 2;
      if (cy - half < 210 || cy + half > 1500) this.warn(path, `big 텍스트가 세이프존 밖으로 나갑니다 (y=${x.y ?? 0.42}, size=${x.size ?? 1}) — y나 size를 줄이세요`);
      const widest = Math.max(...lines.map((l) => [...l].length));
      if (widest * em * 0.95 > 1000) this.warn(path, `big 텍스트 한 줄이 화면보다 넓습니다 (${widest}자 × size ${x.size ?? 1}) — 줄을 나누거나 size를 줄이세요`);
    }
    this.overlays.push({ kind: x.kind, t0: r3(t0), t1: r3(Math.max(t0 + 0.2, t1)), text: x.text, sub: x.sub, icon: x.icon, on: x.on, from: x.from, side: x.side, color: x.color, pane: x.pane, size: x.size, y: x.y });
    const pop: Record<string, [string, number]> = { sticker: ["pop", 0.55], thought: ["pop-soft", 0.5], notify: ["notify", 0.8], chat: ["msg", 0.7], big: ["hit", 0.7], banner: ["swoosh", 0.5] };
    if (pop[x.kind]) this.sfx.push({ t: r3(t0), name: pop[x.kind][0], gain: pop[x.kind][1], auto: true });
  }

  // =========================================================================
  // Actions
  // =========================================================================
  action(a: ActionSpecT, s: number, path: string): number {
    let end = s;
    if (a.who === undefined) {
      const actorish = ["pose", "face", "look", "eyes", "walk", "run", "sneak", "face_to", "sit", "stand", "jump", "reach", "grab", "drop", "put", "throw", "give", "gesture"] as const;
      const used = actorish.filter((k) => a[k] !== undefined);
      if (used.length) this.err(path, `${used.join(", ")}에는 who(누가)가 필요합니다`);
      if (a.prop) end = this.propAction(a, s, path, null);
      else if (!used.length && a.show === undefined) this.warn(path, "아무것도 하지 않는 동작입니다");
      return end;
    }
    const A = this.actors[a.who];
    if (!A) {
      this.err(`${path}.who`, `"${a.who}"는 출연자가 아닙니다${suggest(a.who, Object.keys(this.actors))}`);
      return s;
    }
    if (a.show !== undefined && !a.prop) A.tr.vis.push({ t: s, show: a.show });
    if (a.pose) this.setPose(A, s, a.pose, a.fade, `${path}.pose`);
    if (a.face) this.setFace(A, s, a.face, a.fade, `${path}.face`);
    if (a.look !== undefined) this.look(A, s, a.look, false, a.fade, `${path}.look`);
    if (a.eyes !== undefined) this.look(A, s, a.eyes, true, a.fade, `${path}.eyes`);

    const loco = (["walk", "run", "sneak"] as const).filter((k) => a[k] !== undefined);
    if (loco.length > 1) this.err(path, "walk / run / sneak 중 하나만 쓰세요");
    if ((a.sit !== undefined && a.stand) || (a.sit !== undefined && loco.length && false)) this.err(path, "sit과 stand를 같이 쓸 수 없습니다");
    if (loco.length || a.sit !== undefined || a.stand || a.face_to !== undefined) {
      let q = Math.max(s, A.busy);
      if ((loco.length || a.stand || a.sit !== undefined) && A.seat) {
        if (a.sit !== undefined && a.sit.split("#")[0] === A.seat.prop) {
          // already sitting there
        } else q = this.standUp(A, q);
      }
      if (loco.length) q = this.walk(A, loco[0], a[loco[0]]!, q, a.face_to, path);
      else if (a.face_to !== undefined && a.sit === undefined) q = this.turn(A, a.face_to, q, `${path}.face_to`);
      if (a.sit !== undefined && !(A.seat && a.sit.split("#")[0] === A.seat.prop)) q = this.sit(A, a.sit, q, `${path}.sit`);
      A.busy = q;
      end = Math.max(end, q);
    }
    const hq = () => Math.max(s, A.busy);
    const take = (q: number) => {
      A.busy = q;
      end = Math.max(end, q);
    };
    if (a.grab) take(this.grab(A, a.grab, a.hand, hq(), `${path}.grab`));
    if (a.drop) take(this.drop(A, a.drop, hq(), `${path}.drop`));
    if (a.put) take(this.put(A, a.put.prop, a.put.on, hq(), `${path}.put`));
    if (a.throw) take(this.throwIt(A, a.throw.prop, a.throw.to, hq(), `${path}.throw`));
    if (a.give) take(this.give(A, a.give.prop, a.give.to, hq(), `${path}.give`));
    if (a.reach) {
      const tg = this.resolveTarget(a.reach.to, `${path}.reach.to`);
      if (tg) {
        const q = hq();
        const d = a.reach.dur;
        for (const h of a.reach.hand === "both" ? (["L", "R"] as const) : [a.reach.hand]) {
          A.tr.reaches.push({ t0: q, t1: q + d, hand: h, target: tg, fin: Math.min(0.35, d / 3), fout: Math.min(0.3, d / 3), off: a.reach.hand === "both" ? [h === "L" ? 0.12 : -0.12, 0, 0] : undefined });
        }
        end = Math.max(end, q + d);
      }
    }
    if (a.gesture) {
      const g = GESTURES[a.gesture];
      if (!g) this.err(`${path}.gesture`, `알 수 없는 제스처 "${a.gesture}"${suggest(a.gesture, Object.keys(GESTURES))}`);
      else {
        const d = a.dur ?? g.dur;
        A.tr.gestures.push({ t0: s, t1: s + d, name: a.gesture });
        if (a.gesture === "stomp") {
          const st = planStomp(A.feet, s, d);
          A.tr.steps.push(...st);
          for (const x of st) this.sceneSfx.push({ s: x.t1, name: "thud", gain: 0.35 });
        }
        end = Math.max(end, s + d);
      }
    }
    if (a.jump) {
      const d = 0.28 + 0.75 * Math.sqrt(a.jump);
      A.tr.jumps.push({ t: s + 0.15, h: a.jump, dur: d });
      this.sceneSfx.push({ s: s + 0.15 + d, name: "land", gain: 0.7 });
      end = Math.max(end, s + 0.15 + d + 0.25);
    }
    if (a.prop) end = Math.max(end, this.propAction(a, hq(), path, A));
    return end;
  }

  setPose(A: Sim, t: number, name: string, fade: number | undefined, path: string) {
    if (!POSES[name]) {
      this.err(path, `알 수 없는 포즈 "${name}"${suggest(name, Object.keys(POSES))}`);
      return;
    }
    let n = name;
    if (A.seat && n === "idle") n = "sit-relaxed";
    A.tr.poses.push({ t, name: n, fade: fade ?? 0.35 });
    A.pose = n;
  }

  setFace(A: Sim, t: number, name: string, fade: number | undefined, path: string) {
    if (!EXPRESSIONS[name]) {
      this.err(path, `알 수 없는 표정 "${name}"${suggest(name, Object.keys(EXPRESSIONS))}`);
      return;
    }
    A.tr.faces.push({ t, name, fade: fade ?? 0.18 });
  }

  look(A: Sim, t: number, v: TargetT | "auto", eyesOnly: boolean, fade: number | undefined, path: string) {
    if (v === "auto") {
      A.looks.push({ t, target: null, auto: true, eyesOnly, fade: fade ?? 0.3 });
      return;
    }
    const tg = this.resolveTarget(v, path);
    if (tg) A.looks.push({ t, target: tg, auto: false, eyesOnly, fade: fade ?? (eyesOnly ? 0.12 : 0.25) });
  }

  applyPlan(A: Sim, p: Plan, kind: T.GaitKind) {
    A.tr.steps.push(...p.steps);
    A.tr.headings.push(...p.headings);
    A.feet = p.feet;
    A.pos = p.pos;
    A.heading = p.heading;
    if (p.steps.length && kind !== "shuffle") A.tr.moves.push({ t0: p.steps[0].t0, t1: p.end, kind });
  }

  walk(A: Sim, kind: "walk" | "run" | "sneak", place: PlaceT | PlaceT[], t: number, faceTo: number | TargetT | undefined, path: string): number {
    const list: PlaceT[] = isCoord(place) ? [place as PlaceT] : Array.isArray(place) ? (place as PlaceT[]) : [place];
    const pts: V2[] = [];
    let from = A.pos;
    let face: number | undefined;
    for (const p of list) {
      const r = this.resolvePlace(p, A, `${path}.${kind}`);
      if (!r) return t;
      pts.push(...this.route(from, r.pos, r.exclude));
      from = r.pos;
      face = r.face;
    }
    // personal space: never walk into someone who is standing at the destination
    if (pts.length) {
      const dest = pts[pts.length - 1];
      for (const B of Object.values(this.actors)) {
        if (B === A || !visibleAt(B.tr, t + 1)) continue;
        const q: V2 = [dest[0] - B.pos[0], dest[1] - B.pos[1]];
        const dq = Math.hypot(q[0], q[1]);
        if (dq >= 0.78) continue;
        const prev = pts.length > 1 ? pts[pts.length - 2] : A.pos;
        let dir: V2 = [dest[0] - prev[0], dest[1] - prev[1]];
        let L = Math.hypot(dir[0], dir[1]);
        if (L < 1e-3) {
          dir = dq > 1e-3 ? [q[0], q[1]] : [1, 0];
          L = Math.hypot(dir[0], dir[1]);
        }
        dir = [dir[0] / L, dir[1] / L];
        const qd = q[0] * dir[0] + q[1] * dir[1];
        const k = qd + Math.sqrt(Math.max(0, qd * qd - dq * dq + 0.88 * 0.88));
        pts[pts.length - 1] = [dest[0] - dir[0] * k, dest[1] - dir[1] * k];
        from = pts[pts.length - 1];
        if (faceTo === undefined) face = headingTo(from, B.pos);
        this.info(`${path}.${kind}`, `${B.id}와 겹치지 않게 ${k.toFixed(2)}m 앞에서 멈춥니다`);
      }
    }
    if (faceTo !== undefined) face = this.faceAngle(faceTo, from, `${path}.face_to`) ?? face;
    const plan = planWalk(A.feet, A.heading, pts, kind, t, face);
    this.applyPlan(A, plan, kind);
    // running into a room: auto gaze looks ahead (handled in autoGaze via moves)
    return plan.end;
  }

  turn(A: Sim, v: number | TargetT, t: number, path: string): number {
    const h = this.faceAngle(v, A.pos, path);
    if (h === undefined) return t;
    const plan = planTurn(A.feet, A.heading, h, t);
    this.applyPlan(A, plan, "shuffle");
    return plan.end;
  }

  standUp(A: Sim, t: number): number {
    const seat = A.seat!;
    A.tr.modes.push({ t, mode: "stand", seat, dur: 0.7 });
    for (const [k, v] of this.seatsTaken) if (v === A.id && k.startsWith(seat.prop + "#")) this.seatsTaken.delete(k);
    A.seat = undefined;
    if (A.pose.startsWith("sit-")) {
      A.tr.poses.push({ t: t + 0.05, name: "idle", fade: 0.5 });
      A.pose = "idle";
    }
    this.sceneSfx.push({ s: t + 0.1, name: "cloth", gain: 0.45 });
    if (this.props[seat.prop]?.type === "office-chair") this.sceneSfx.push({ s: t + 0.2, name: "chair-squeak", gain: 0.5 });
    return t + 0.75;
  }

  sit(A: Sim, name: string, t: number, path: string): number {
    const seat = this.seatFor(name, A, path);
    if (!seat) return t;
    if (dist2(A.pos, seat.approach) > 0.05 || Math.abs(wrapAngle(A.heading - seat.facing)) > 0.25) {
      const pts = this.route(A.pos, seat.approach, [seat.prop]);
      const plan = planWalk(A.feet, A.heading, pts, "walk", t, seat.facing);
      this.applyPlan(A, plan, "walk");
      t = plan.end;
    }
    A.tr.modes.push({ t: t + 0.02, mode: "sit", seat, dur: 0.85 });
    A.seat = seat;
    if (A.pose === "idle") {
      A.tr.poses.push({ t: t + 0.05, name: "sit-relaxed", fade: 0.6 });
      A.pose = "sit-relaxed";
    }
    this.sceneSfx.push({ s: t + 0.55, name: "cloth", gain: 0.45 });
    if (this.props[seat.prop]?.type === "office-chair") this.sceneSfx.push({ s: t + 0.8, name: "chair-squeak", gain: 0.55 });
    return t + 0.9;
  }

  heldHand(A: Sim, id: string): Hand3 | undefined {
    return (Object.keys(A.hold) as Hand3[]).find((h) => A.hold[h] === id);
  }

  release(A: Sim, id: string, t: number) {
    const h = this.heldHand(A, id);
    if (!h) return;
    delete A.hold[h];
    for (const x of A.tr.holds) if (x.prop === id && x.t1 > 1e8) x.t1 = t;
    const c = this.pcur.get(id)!;
    c.heldBy = undefined;
    if (h === "C" && A.pose === "carry") {
      A.tr.poses.push({ t: t + 0.12, name: "idle", fade: 0.45 });
      A.pose = "idle";
    }
  }

  facePoint(A: Sim, p: V2, t: number): number {
    const want = headingTo(A.pos, p);
    if (dist2(A.pos, p) > 0.15 && Math.abs(wrapAngle(want - A.heading)) > 0.6) {
      const plan = planTurn(A.feet, A.heading, want, t);
      this.applyPlan(A, plan, "shuffle");
      return plan.end - 0.1;
    }
    return t;
  }

  grab(A: Sim, id: string, hand: "L" | "R" | "both" | undefined, t: number, path: string): number {
    const P = this.props[id];
    if (!P) {
      this.err(path, `"${id}" 소품이 없습니다${suggest(id, Object.keys(this.props))}`);
      return t;
    }
    const ty = PROP_TYPES[P.type];
    if (!ty.grip) this.warn(path, `${P.type}은(는) 손에 드는 물건이 아닙니다 (그래도 집습니다)`);
    const c = this.pcur.get(id)!;
    if (c.heldBy) {
      if (c.heldBy.actor === A.id) return t;
      this.err(path, `"${id}"는 ${c.heldBy.actor}가 들고 있습니다 — give를 쓰세요`);
      return t;
    }
    const h: Hand3 = hand === "both" ? "C" : hand ?? (ty.grip?.hand === "both" ? "C" : ty.grip?.hand ?? "R");
    if (A.hold[h]) this.warn(path, `${A.id}의 ${h} 손에 이미 ${A.hold[h]}가 있습니다`);
    const pp = this.propXZ(id);
    if (dist2(A.pos, pp) > 0.85) t = this.walk(A, "walk", id, t, undefined, path);
    else t = this.facePoint(A, pp, t);
    const tg: T.TTarget = { kind: "prop", id };
    for (const hh of h === "C" ? (["L", "R"] as const) : [h]) {
      A.tr.reaches.push({ t0: t, t1: t + 0.66, hand: hh, target: tg, fin: 0.3, fout: 0.3, off: h === "C" ? [hh === "L" ? 0.22 : -0.22, 0, -0.05] : undefined });
    }
    const tg0 = t + 0.32;
    P.events.push({ t: tg0, kind: "grab", actor: A.id, hand: h });
    A.tr.holds.push({ t0: tg0, t1: 1e9, hand: h, prop: id });
    A.hold[h] = id;
    c.heldBy = { actor: A.id, hand: h };
    if (h === "C") {
      A.tr.poses.push({ t: t + 0.28, name: "carry", fade: 0.35 });
      A.pose = "carry";
    }
    this.sceneSfx.push({ s: tg0, name: "grab", gain: 0.45 });
    return t + 0.68;
  }

  needHeld(A: Sim, id: string, path: string): Hand3 | undefined {
    if (!this.props[id]) {
      this.err(path, `"${id}" 소품이 없습니다${suggest(id, Object.keys(this.props))}`);
      return undefined;
    }
    const h = this.heldHand(A, id);
    if (!h) this.err(path, `${A.id}는 "${id}"를 들고 있지 않습니다 — 먼저 grab 하세요`);
    return h;
  }

  drop(A: Sim, id: string, t: number, path: string): number {
    if (!this.needHeld(A, id, path)) return t;
    this.release(A, id, t);
    const f = fwdOf(A.heading);
    const pos: V3 = [A.pos[0] + f[0] * 0.45, 0, A.pos[1] + f[1] * 0.45];
    this.props[id].events.push({ t, kind: "place", pos, rot: A.heading / D2R, dur: 0.36, arc: 0 });
    Object.assign(this.pcur.get(id)!, { pos, rot: A.heading / D2R, on: undefined });
    this.sceneSfx.push({ s: t + 0.36, name: "thud", gain: 0.7 });
    return t + 0.4;
  }

  /** A point on a surface prop (nearest to `near`) or on the floor. */
  landing(on: PlaceT, near: V2, path: string): { pos: V3; on?: string } | null {
    if (typeof on === "string" && this.props[on] && PROP_TYPES[this.props[on].type].surface !== undefined && !this.marks.has(on)) {
      const S = this.props[on];
      const c = this.pcur.get(on)!;
      const ty = PROP_TYPES[S.type];
      const rot = c.rot * D2R;
      const l = leftOf(rot);
      const f = fwdOf(rot);
      const dx = near[0] - c.pos[0];
      const dz = near[1] - c.pos[2];
      const lx = clamp(dx * l[0] + dz * l[1], -(ty.size[0] * S.scale) / 2 + 0.15, (ty.size[0] * S.scale) / 2 - 0.15);
      const lz = clamp(dx * f[0] + dz * f[1], -(ty.size[2] * S.scale) / 2 + 0.12, (ty.size[2] * S.scale) / 2 - 0.12);
      return { pos: [c.pos[0] + l[0] * lx + f[0] * lz, c.pos[1] + ty.surface! * S.scale, c.pos[2] + l[1] * lx + f[1] * lz], on };
    }
    const q = this.placePoint(on, path);
    if (!q) return null;
    return { pos: [q[0], 0, q[1]] };
  }

  put(A: Sim, id: string, on: PlaceT, t: number, path: string): number {
    const h = this.needHeld(A, id, path);
    if (!h) return t;
    let dest = this.landing(on, A.pos, `${path}.on`);
    if (!dest) return t;
    if (dist2(A.pos, [dest.pos[0], dest.pos[2]]) > 0.8) {
      if (typeof on === "string" && this.props[on]) t = this.walk(A, "walk", on, t, undefined, path);
      else t = this.walk(A, "walk", [dest.pos[0], dest.pos[2]], t, undefined, path);
      dest = this.landing(on, A.pos, `${path}.on`)!;
    }
    t = this.facePoint(A, [dest.pos[0], dest.pos[2]], t);
    const tg: T.TTarget = { kind: "point", p: [dest.pos[0], dest.pos[1] + 0.1, dest.pos[2]] };
    for (const hh of h === "C" ? (["L", "R"] as const) : [h]) A.tr.reaches.push({ t0: t, t1: t + 0.75, hand: hh, target: tg, fin: 0.35, fout: 0.3, off: h === "C" ? [hh === "L" ? 0.22 : -0.22, 0.1, 0] : undefined });
    const tr = t + 0.38;
    this.release(A, id, tr);
    this.props[id].events.push({ t: tr, kind: "place", pos: dest.pos, rot: A.heading / D2R + 180, dur: 0.14, arc: 0 });
    Object.assign(this.pcur.get(id)!, { pos: dest.pos, rot: A.heading / D2R + 180, on: dest.on });
    this.sceneSfx.push({ s: tr + 0.12, name: "grab", gain: 0.4 });
    return t + 0.78;
  }

  throwIt(A: Sim, id: string, to: PlaceT, t: number, path: string): number {
    if (!this.needHeld(A, id, path)) return t;
    let dest: { pos: V3; on?: string } | null;
    if (typeof to === "string" && this.actors[to]) {
      const o = this.actors[to];
      dest = { pos: [o.pos[0], 0, o.pos[1]] };
    } else dest = this.landing(to, A.pos, `${path}.to`);
    if (!dest) return t;
    t = this.facePoint(A, [dest.pos[0], dest.pos[2]], t);
    A.tr.gestures.push({ t0: t, t1: t + 0.6, name: "throw" });
    const tr = t + 0.27;
    this.release(A, id, tr);
    const d = dist2(A.pos, [dest.pos[0], dest.pos[2]]);
    const fly = 0.3 + 0.1 * d;
    this.props[id].events.push({ t: tr, kind: "place", pos: dest.pos, rot: (A.heading / D2R + 137) % 360, dur: fly, arc: 0.25 + 0.15 * d });
    Object.assign(this.pcur.get(id)!, { pos: dest.pos, on: dest.on });
    this.sceneSfx.push({ s: tr, name: "whoosh", gain: 0.55 }, { s: tr + fly, name: "thud", gain: 0.6 });
    return t + 0.62;
  }

  give(A: Sim, id: string, to: string, t: number, path: string): number {
    const h = this.needHeld(A, id, path);
    if (!h) return t;
    const B = this.actors[to];
    if (!B) {
      this.err(`${path}.to`, `"${to}"는 출연자가 아닙니다${suggest(to, Object.keys(this.actors))}`);
      return t;
    }
    if (dist2(A.pos, B.pos) > 1.25) t = this.walk(A, "walk", to, t, undefined, path);
    t = this.facePoint(A, B.pos, t);
    const tb = this.facePoint(B, A.pos, Math.max(t, B.busy));
    const m: V3 = [(A.pos[0] + B.pos[0]) / 2, 1.02, (A.pos[1] + B.pos[1]) / 2];
    const tg: T.TTarget = { kind: "point", p: m };
    const ty = PROP_TYPES[this.props[id].type];
    const hb: Hand3 = h === "C" || ty.grip?.hand === "both" ? "C" : "R";
    for (const hh of h === "C" ? (["L", "R"] as const) : [h]) A.tr.reaches.push({ t0: t, t1: t + 1.0, hand: hh, target: tg, fin: 0.35, fout: 0.35, off: h === "C" ? [hh === "L" ? 0.22 : -0.22, 0, 0] : undefined });
    for (const hh of hb === "C" ? (["L", "R"] as const) : ["R" as const])
      B.tr.reaches.push({ t0: Math.max(t + 0.2, tb), t1: Math.max(t + 0.2, tb) + 0.85, hand: hh, target: tg, fin: 0.3, fout: 0.35, off: hb === "C" ? [hh === "L" ? 0.22 : -0.22, 0, 0] : undefined });
    const th = Math.max(t + 0.55, tb + 0.35);
    this.release(A, id, th);
    this.props[id].events.push({ t: th, kind: "grab", actor: B.id, hand: hb });
    B.tr.holds.push({ t0: th, t1: 1e9, hand: hb, prop: id });
    B.hold[hb] = id;
    this.pcur.get(id)!.heldBy = { actor: B.id, hand: hb };
    if (hb === "C") {
      B.tr.poses.push({ t: th - 0.05, name: "carry", fade: 0.35 });
      B.pose = "carry";
    }
    B.busy = Math.max(B.busy, th + 0.4);
    return t + 1.0;
  }

  propAction(a: ActionSpecT, t: number, path: string, A: Sim | null): number {
    const id = a.prop!;
    const P = this.props[id];
    if (!P) {
      this.err(`${path}.prop`, `"${id}" 소품이 없습니다${suggest(id, Object.keys(this.props))}`);
      return t;
    }
    const ty = PROP_TYPES[P.type];
    const c = this.pcur.get(id)!;
    let tt = t;
    let end = t;
    if (A && (a.set || a.move !== undefined) && !c.heldBy) {
      if (dist2(A.pos, this.propXZ(id)) > 1.3) tt = this.walk(A, "walk", id, tt, undefined, path);
      if (a.set && ty.handle) {
        A.tr.reaches.push({ t0: tt, t1: tt + 0.8, hand: "R", target: { kind: "prop", id }, fin: 0.25, fout: 0.3 });
        tt += 0.24;
      }
      A.busy = Math.max(A.busy, tt + 0.4);
    }
    if (a.set) {
      for (const [k, v] of Object.entries(a.set)) {
        if (ty.state && !(k in ty.state)) this.warn(`${path}.set.${k}`, `${P.type}에는 "${k}" 상태가 없습니다 (있는 것: ${Object.keys(ty.state).join(", ") || "없음"})`);
        const prev = c.state[k];
        const dflt = typeof v === "number" ? (k === "open" ? (typeof prev === "number" && v < prev ? 0.45 : 0.7) : 0.4) : 0;
        const dur = a.dur ?? dflt;
        P.events.push({ t: tt, kind: "set", key: k, value: v, dur });
        c.state[k] = v;
        end = Math.max(end, tt + dur);
        const snd = ty.sfx?.[k];
        if (snd && typeof v === "number" && typeof prev === "number") {
          if (v > prev) this.sceneSfx.push({ s: tt + 0.03, name: snd[0], gain: 0.8 });
          else if (v < prev && snd[1]) this.sceneSfx.push({ s: tt + dur * 0.92, name: snd[1], gain: 0.85 });
        }
        if (P.type === "phone" && k === "screen" && (v === "notify" || v === "chat")) this.sceneSfx.push({ s: tt, name: "notify", gain: 0.75 });
        if (P.type === "phone" && k === "screen" && v === "call") this.sceneSfx.push({ s: tt, name: "vibrate", gain: 0.75 });
      }
    }
    if (a.move !== undefined) {
      if (c.heldBy) this.err(`${path}.move`, `"${id}"는 누군가 들고 있습니다 — put/drop을 쓰세요`);
      else {
        const dest = this.landing(a.move, [c.pos[0], c.pos[2]], `${path}.move`);
        if (dest) {
          const dur = a.dur ?? 0.6;
          P.events.push({ t: tt, kind: "move", pos: dest.pos, dur });
          Object.assign(c, { pos: dest.pos, on: dest.on });
          end = Math.max(end, tt + dur);
        }
      }
    }
    if (a.show !== undefined) P.events.push({ t: tt, kind: "vis", show: a.show });
    return end;
  }

  // =========================================================================
  // Post passes
  // =========================================================================
  /** Listeners look at whoever speaks, walkers look where they go, unless told otherwise. */
  autoGaze() {
    const actors = Object.values(this.actors);
    const talksByActor = actors.map((a) => a.tr.talks.map((x) => ({ ...x, who: a.id })));
    const allTalks = talksByActor.flat().sort((a, b) => a.s0 - b.s0);
    for (const A of actors) {
      const tr = A.tr;
      type Ev = { t: number; target: T.TTarget | null; fade: number };
      const auto: Ev[] = [];
      // speakers (in my room)
      for (const k of allTalks) {
        if (k.who === A.id) {
          // talking: look at the nearest other person in the room (if any), else keep
          const me = approxHead(tr, k.s0);
          let best: string | null = null;
          let bd = 4.5;
          for (const o of actors) {
            if (o.id === A.id || !visibleAt(o.tr, k.s0)) continue;
            const h = approxHead(o.tr, k.s0);
            const d = Math.hypot(h[0] - me[0], h[2] - me[2]);
            if (d < bd) {
              bd = d;
              best = o.id;
            }
          }
          if (best) auto.push({ t: k.s0 - 0.15, target: { kind: "actor", id: best, part: "head" }, fade: 0.3 });
          continue;
        }
        const me = approxHead(tr, k.s0);
        const o = approxHead(this.actors[k.who].tr, k.s0);
        if (Math.hypot(o[0] - me[0], o[2] - me[2]) > 5 || !visibleAt(this.actors[k.who].tr, k.s0)) continue;
        auto.push({ t: k.s0 - 0.25 + 0.1 * Math.sin(A.idx * 3.1), target: { kind: "actor", id: k.who, part: "head" }, fade: 0.3 });
      }
      // walking: look ahead; afterwards forward
      for (const m of tr.moves) {
        // eyes on the way ahead (the body's heading follows the path)
        auto.push({ t: m.t0, target: null, fade: 0.25 });
      }
      auto.sort((a, b) => a.t - b.t);
      const exp = A.looks.slice().sort((a, b) => a.t - b.t);
      // merge
      const out: T.ActorTrack["looks"] = [];
      let mode: "auto" | "explicit" = "auto";
      let curAuto: T.TTarget | null = null;
      let i = 0;
      let j = 0;
      while (i < auto.length || j < exp.length) {
        const takeAuto = j >= exp.length || (i < auto.length && auto[i].t < exp[j].t);
        if (takeAuto) {
          const e = auto[i++];
          curAuto = e.target;
          if (mode === "auto") out.push({ t: Math.max(0, e.t), target: e.target, fade: e.fade, eyesOnly: false });
        } else {
          const e = exp[j++];
          if (e.auto) {
            mode = "auto";
            out.push({ t: e.t, target: curAuto, fade: e.fade, eyesOnly: false });
          } else {
            if (!e.eyesOnly) mode = "explicit";
            out.push({ t: e.t, target: e.target, fade: e.fade, eyesOnly: e.eyesOnly });
          }
        }
      }
      tr.looks = out;
    }
  }

  floorKindAt(p: V2): string {
    const id = this.setAt(p);
    return this.presets.get(id)?.floorKind ?? "wood";
  }

  autoSounds() {
    const map = this.timemap;
    const hasNear = (name: string, t: number) => this.sfx.some((x) => !x.auto && x.name === name && Math.abs(x.t - t) < 0.2);
    const frozen = (s: number) => {
      // a sound at scene time s only plays if the scene actually passes through s at speed > 0
      return !map.some((g) => g.speed > 0 && s >= g.s0 - 1e-6 && s < g.s0 + (g.t1 - g.t0) * g.speed + 1e-6);
    };
    for (const A of Object.values(this.actors)) {
      for (const st of A.tr.steps) {
        if (!visibleAt(A.tr, st.t1) || frozen(st.t1)) continue;
        const kind = this.floorKindAt(st.to);
        const g = { walk: 0.5, run: 0.78, sneak: 0.16, shuffle: 0.22 }[st.kind];
        this.sfx.push({ t: r3(outTime(map, st.t1 - 0.015)), name: `step-${kind}`, gain: g, auto: true });
      }
    }
    for (const x of this.sceneSfx) {
      if (frozen(x.s)) continue;
      const t = outTime(map, x.s);
      if (!hasNear(x.name, t)) this.sfx.push({ t: r3(t), name: x.name, gain: x.gain, auto: true });
    }
    const end = map.length ? map[map.length - 1].t1 : 0;
    this.sfx = this.sfx.filter((x) => x.t < end - 0.05);
    // auto cues that duplicate an explicit one close by
    this.sfx = this.sfx.filter((x) => !x.auto || !this.sfx.some((y) => !y.auto && y.name === x.name && Math.abs(y.t - x.t) < 0.2));
  }

  finishProps() {
    for (const P of Object.values(this.props)) P.events.sort((a, b) => a.t - b.t);
  }
}

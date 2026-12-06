/**
 * 릴스 공장 CLI — one reel.json in, a finished Reels upload out.
 *
 *   npm run factory -- <command> [reel] [options]
 *
 *   new <id> [--set office]   start reels/<id>/reel.json from a template
 *   check <id|file> [--hook]  validate the spec (errors, warnings, hints)
 *   voice <id>                synthesize the lines (Supertonic) + Whisper timings, then plan
 *   plan <id>                 compile → public/reels/<id>/timeline.json
 *   audio <id>                music + effects + voices → mix.wav (-14 LUFS)
 *   preview <id> [--at 1,2.5] stills + contact sheet → out/<id>/preview.jpg
 *   render <id> [--scale 0.5] video → out/<id>/<id>.mp4
 *   cover <id>                thumbnail → out/<id>/cover.png
 *   qa <id>                   format / loudness / speech / sync checks
 *   publish <id>              renders/<id>/ (mp4, cover.jpg, srt, post.txt)
 *   build <id>                all of the above in order
 *   batch [ids...]            build several (default: every reel in reels/)
 *   catalog                   regenerate docs/CATALOG.md
 *   list                      reels and how far each has got
 *   doctor                    check the toolchain
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { EXPRESSIONS } from "../src/character/expressions";
import { LOOKS } from "../src/character/looks";
import { POSES } from "../src/character/poses";
import { GESTURES, MOVES, MUSIC, SFX, SHOTS, STICKERS, VOICES } from "../src/engine/catalog";
import { compileReel, type Issue } from "../src/engine/compile";
import type { Timeline, VoiceInfo } from "../src/engine/types";
import { PROP_TYPES } from "../src/world/propTypes";
import { SETS } from "../src/world/sets";
import { closeBrowser, renderCover, renderStills, renderVideo, ROOT } from "./lib/remotion";

const REPO = path.resolve(ROOT, "..");
const PY =
  process.env.REELS_PYTHON ??
  [path.join(ROOT, ".venv/bin/python"), path.join(ROOT, ".venv/Scripts/python.exe")].find((p) => fs.existsSync(p)) ??
  "python3";

const C = {
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
};

class Fail extends Error {}
const die = (msg: string): never => {
  throw new Fail(msg);
};

// ---------------------------------------------------------------- paths
const specFile = (id: string) => path.join(ROOT, "reels", id, "reel.json");
const pub = (id: string, ...p: string[]) => path.join(ROOT, "public", "reels", id, ...p);
const out = (id: string, ...p: string[]) => path.join(ROOT, "out", id, ...p);
const rel = (p: string) => path.relative(process.cwd(), p) || ".";

function resolveSpec(arg: string | undefined): { id: string; file: string } {
  if (!arg) die("릴스 id가 필요합니다 (예: npm run factory -- build office-exit)");
  const a = arg!;
  if (a.endsWith(".json")) {
    const file = path.resolve(a);
    return { id: path.basename(path.dirname(file)), file };
  }
  return { id: a, file: specFile(a) };
}

function readSpec(file: string): unknown {
  if (!fs.existsSync(file)) die(`${rel(file)} 이 없습니다 — npm run factory -- new <id> 로 시작하세요`);
  const text = fs.readFileSync(file, "utf8");
  try {
    return JSON.parse(text);
  } catch (e) {
    const m = /position (\d+)/.exec(String(e));
    if (m) {
      const pos = Number(m[1]);
      const line = text.slice(0, pos).split("\n").length;
      die(`JSON 문법 오류 (${rel(file)}:${line}): ${(e as Error).message}`);
    }
    return die(`JSON 문법 오류: ${(e as Error).message}`);
  }
}

function readJson<T>(file: string): T | null {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as T) : null;
}

function printIssues(issues: Issue[], verbose = true) {
  const order = { error: 0, warning: 1, info: 2 } as const;
  for (const i of [...issues].sort((a, b) => order[a.level] - order[b.level])) {
    if (i.level === "info" && !verbose) continue;
    const tag = i.level === "error" ? C.red("✗ 오류") : i.level === "warning" ? C.yellow("△ 경고") : C.dim("· 참고");
    console.log(`  ${tag} ${C.dim(i.path)} ${i.msg}`);
  }
}

// ---------------------------------------------------------------- steps
function compile(id: string, file: string, { write = false, quiet = false } = {}) {
  const raw = readSpec(file);
  const specId = (raw as { id?: string }).id;
  const voice = readJson<VoiceInfo>(pub(id, "voice.json"));
  const r = compileReel(raw, voice);
  const issues = [...r.issues];
  if (specId && specId !== id) issues.push({ level: "warning", path: "id", msg: `id "${specId}"가 폴더 이름 "${id}"와 다릅니다` });
  if (!quiet) printIssues(issues);
  if (!r.timeline) die(`${issues.filter((i) => i.level === "error").length}개 오류 — reel.json을 고친 뒤 다시 실행하세요`);
  const tl = r.timeline!;
  if (write) {
    fs.mkdirSync(pub(id), { recursive: true });
    fs.writeFileSync(pub(id, "timeline.json"), JSON.stringify(tl));
    fs.writeFileSync(pub(id, "requests.json"), JSON.stringify(r.requests, null, 1));
  }
  return { tl, requests: r.requests, issues };
}

function py(script: string, ...args: string[]) {
  const r = spawnSync(PY, [path.join(ROOT, "scripts/py", script), ...args], { stdio: "inherit", cwd: ROOT });
  if (r.error) die(`파이썬 실행 실패 (${PY}): ${r.error.message} — npm run factory -- doctor`);
  if (r.status !== 0) die(`${script} 실패 (종료 코드 ${r.status})`);
}

function step(title: string) {
  console.log(C.bold(`\n▶ ${title}`));
}

async function cmdCheck(arg: string | undefined, hook: boolean) {
  const { id, file } = resolveSpec(arg);
  if (hook) {
    // Claude Code hook: stay quiet when fine, print problems to stderr and exit 2 on errors
    try {
      const raw = readSpec(file);
      const r = compileReel(raw, readJson<VoiceInfo>(pub(id, "voice.json")));
      const errs = r.issues.filter((i) => i.level === "error");
      const warns = r.issues.filter((i) => i.level === "warning");
      if (errs.length) {
        process.stderr.write(`reel.json 검증 실패 (${id}): ${errs.length}개 오류\n` + [...errs, ...warns].map((i) => `- [${i.level}] ${i.path}: ${i.msg}`).join("\n") + "\n");
        process.exit(2);
      }
      if (warns.length) process.stdout.write(`reel.json OK (${id}), 경고 ${warns.length}개:\n` + warns.map((i) => `- ${i.path}: ${i.msg}`).join("\n") + "\n");
    } catch (e) {
      process.stderr.write(`reel.json 검증 실패 (${id}): ${(e as Error).message}\n`);
      process.exit(2);
    }
    return;
  }
  step(`검증: ${id}`);
  const { tl, issues } = compile(id, file);
  const w = issues.filter((i) => i.level === "warning").length;
  console.log(
    C.green(`  ✓ 통과`) +
      ` — ${tl.duration.toFixed(1)}초, 비트 ${tl.beats.length}개, 대사 ${tl.lines.length}줄, 효과음 ${tl.sfx.length}개` +
      (w ? C.yellow(`, 경고 ${w}개`) : "") +
      (tl.lines.some((l) => l.estimated) ? C.dim(" (대사 길이는 추정치: voice 단계 후 확정)") : ""),
  );
}

async function cmdVoice(arg: string | undefined, takes?: string) {
  const { id, file } = resolveSpec(arg);
  step(`음성: ${id}`);
  compile(id, file, { write: true, quiet: true });
  py("voice.py", id, ...(takes ? ["--takes", takes] : []));
  await cmdPlan(arg);
}

async function cmdPlan(arg: string | undefined) {
  const { id, file } = resolveSpec(arg);
  step(`타임라인: ${id}`);
  const old = readJson<Timeline>(pub(id, "timeline.json"));
  const { tl } = compile(id, file, { write: true });
  // keep the mix only if it still matches this timeline (same length and cues)
  if (old?.audio && fs.existsSync(pub(id, "mix.wav")) && sameSound(old, tl)) {
    tl.audio = old.audio;
    fs.writeFileSync(pub(id, "timeline.json"), JSON.stringify(tl));
  }
  console.log(`  ${rel(pub(id, "timeline.json"))} — ${tl.duration.toFixed(2)}초 (${tl.frames}프레임)` + (tl.audio ? "" : C.dim(" · 오디오 없음: audio 단계 필요")));
  return tl;
}

function sameSound(a: Timeline, b: Timeline) {
  const key = (t: Timeline) => JSON.stringify([t.duration, t.lines.map((l) => [l.id, l.t0]), t.sfx, t.music, t.end]);
  return key(a) === key(b);
}

async function cmdAudio(arg: string | undefined) {
  const { id } = resolveSpec(arg);
  step(`사운드: ${id}`);
  if (!fs.existsSync(pub(id, "timeline.json"))) die("timeline.json이 없습니다 — 먼저 plan");
  py("audio.py", id);
  const tl = readJson<Timeline>(pub(id, "timeline.json"))!;
  tl.audio = `reels/${id}/mix.wav`;
  fs.writeFileSync(pub(id, "timeline.json"), JSON.stringify(tl));
}

function ffmpeg(args: string[]) {
  const r = spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });
  if (r.status !== 0) die("ffmpeg 실패");
}

async function cmdPreview(arg: string | undefined, at?: string) {
  const { id } = resolveSpec(arg);
  const tl = readJson<Timeline>(pub(id, "timeline.json")) ?? die("timeline.json이 없습니다 — 먼저 plan");
  step(`미리보기: ${id}`);
  let times: number[];
  if (at) times = at.split(",").map(Number);
  else {
    // one frame per beat (later in the beat for action), plus the hook
    times = [Math.min(0.9, tl.duration / 3)];
    for (const b of tl.beats) times.push(b.t0 + Math.min(b.t1 - b.t0 - 0.1, Math.max(0.5, (b.t1 - b.t0) * 0.62)));
    times = [...new Set(times.map((t) => Math.round(t * 30) / 30))].sort((a, b) => a - b);
  }
  const dir = out(id, "preview");
  fs.rmSync(dir, { recursive: true, force: true });
  const t0 = Date.now();
  await renderStills(id, times, dir, 0.5);
  await closeBrowser();
  const cols = Math.min(6, times.length);
  ffmpeg(["-pattern_type", "glob", "-i", path.join(dir, "f*.jpg"), "-filter_complex", `scale=360:-1,tile=${cols}x${Math.ceil(times.length / cols)}:padding=6:color=white`, "-frames:v", "1", out(id, "preview.jpg")]);
  console.log(`  ${times.length}장 (${((Date.now() - t0) / 1000).toFixed(0)}초): ${times.map((t) => t.toFixed(2)).join(", ")}초`);
  console.log(`  → ${rel(out(id, "preview.jpg"))}`);
}

async function cmdRender(arg: string | undefined, scale?: string, concurrency?: string) {
  const { id } = resolveSpec(arg);
  const tl = readJson<Timeline>(pub(id, "timeline.json")) ?? die("timeline.json이 없습니다 — 먼저 plan");
  if (!tl.audio) console.log(C.yellow("  △ 오디오가 없습니다 (audio 단계를 먼저 실행하면 소리가 들어갑니다)"));
  step(`렌더: ${id} (${tl.frames}프레임)`);
  fs.mkdirSync(out(id), { recursive: true });
  const t0 = Date.now();
  await renderVideo(id, out(id, `${id}.mp4`), { scale: scale ? Number(scale) : 1, concurrency: concurrency ? Number(concurrency) : undefined });
  await closeBrowser();
  console.log(`  → ${rel(out(id, `${id}.mp4`))} (${((Date.now() - t0) / 1000).toFixed(0)}초)`);
}

async function cmdCover(arg: string | undefined) {
  const { id } = resolveSpec(arg);
  step(`커버: ${id}`);
  fs.mkdirSync(out(id), { recursive: true });
  await renderCover(id, out(id, "cover.png"));
  await closeBrowser();
  console.log(`  → ${rel(out(id, "cover.png"))}`);
}

async function cmdQa(arg: string | undefined) {
  const { id } = resolveSpec(arg);
  step(`QA: ${id}`);
  const video = out(id, `${id}.mp4`);
  if (!fs.existsSync(video)) die(`${rel(video)}이 없습니다 — 먼저 render`);
  py("qa.py", id, video);
}

const srtTime = (t: number) => {
  const ms = Math.round(t * 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

async function cmdPublish(arg: string | undefined) {
  const { id } = resolveSpec(arg);
  const tl = readJson<Timeline>(pub(id, "timeline.json")) ?? die("timeline.json이 없습니다");
  step(`게시 파일: ${id}`);
  const dst = path.join(ROOT, "renders", id);
  fs.mkdirSync(dst, { recursive: true });
  const video = out(id, `${id}.mp4`);
  if (!fs.existsSync(video)) die("영상이 없습니다 — 먼저 render");
  fs.copyFileSync(video, path.join(dst, `${id}.mp4`));
  if (fs.existsSync(out(id, "cover.png"))) ffmpeg(["-i", out(id, "cover.png"), "-q:v", "3", path.join(dst, "cover.jpg")]);
  const subs = tl.lines.filter((l) => l.caption).sort((a, b) => a.t0 - b.t0);
  fs.writeFileSync(path.join(dst, `${id}.srt`), subs.map((l, i) => `${i + 1}\n${srtTime(l.t0)} --> ${srtTime(l.t1)}\n${l.show}\n`).join("\n"));
  const tags = (tl.post?.hashtags ?? []).map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ");
  const caption = tl.post?.caption ?? tl.hook?.text.replace(/\n/g, " ") ?? "";
  fs.writeFileSync(path.join(dst, "post.txt"), [tl.title, caption, tags].filter(Boolean).join("\n\n") + "\n");
  for (const f of fs.readdirSync(dst)) console.log(`  ${rel(path.join(dst, f))} (${(fs.statSync(path.join(dst, f)).size / 1024).toFixed(0)} KB)`);
}

async function cmdBuild(arg: string | undefined, opts: Record<string, string>) {
  const t0 = Date.now();
  await cmdCheck(arg, false);
  if (!opts["no-voice"]) await cmdVoice(arg, opts.takes);
  else await cmdPlan(arg);
  await cmdAudio(arg);
  if (opts.preview) await cmdPreview(arg);
  await cmdRender(arg, opts.scale, opts.concurrency);
  await cmdCover(arg);
  await cmdQa(arg);
  await cmdPublish(arg);
  console.log(C.green(`\n✓ ${resolveSpec(arg).id} 완성 (${((Date.now() - t0) / 60000).toFixed(1)}분)`));
}

async function cmdBatch(ids: string[], opts: Record<string, string>) {
  const all = ids.length ? ids : listReels();
  const results: [string, string][] = [];
  for (const id of all) {
    try {
      await cmdBuild(id, opts);
      results.push([id, C.green("완성")]);
    } catch (e) {
      results.push([id, C.red(`실패: ${(e as Error).message}`)]);
    }
  }
  console.log(C.bold("\n배치 결과"));
  for (const [id, r] of results) console.log(`  ${id}: ${r}`);
}

function listReels() {
  const dir = path.join(ROOT, "reels");
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, "reel.json"))).sort() : [];
}

async function cmdList() {
  const ids = listReels();
  if (!ids.length) return console.log("  reels/ 가 비어 있습니다 — npm run factory -- new <id>");
  for (const id of ids) {
    const has = (p: string) => fs.existsSync(p);
    const marks = [
      ["voice", has(pub(id, "voice.json"))],
      ["plan", has(pub(id, "timeline.json"))],
      ["audio", has(pub(id, "mix.wav"))],
      ["render", has(out(id, `${id}.mp4`))],
      ["publish", has(path.join(ROOT, "renders", id, `${id}.mp4`))],
    ] as const;
    let title = "";
    try {
      title = (JSON.parse(fs.readFileSync(specFile(id), "utf8")) as { title?: string }).title ?? "";
    } catch {
      title = C.red("(JSON 오류)");
    }
    console.log(`  ${C.bold(id.padEnd(18))} ${marks.map(([k, v]) => (v ? C.green(k) : C.dim(k))).join(" ")}  ${title}`);
  }
}

const TEMPLATE = (id: string, set: string) => ({
  id,
  title: "새 릴스",
  hook: { text: "첫 1초에\n시선을 잡는 문구" },
  set: { preset: set, time: "day" },
  narrator: { voice: "M2" },
  music: { style: "comedy-pizz" },
  cast: { me: { look: "worker", voice: "M1", name: "나", at: Object.keys(SETS[set]?.marks ?? {})[0] ?? [0, 0] } },
  beats: [
    { shot: "wide", say: { who: "narrator", text: "상황을 한 줄로 소개합니다." } },
    { shot: "medium:me", do: [{ who: "me", face: "shock" }], say: { who: "me", text: "대사는 짧고 굵게!" }, text: [{ kind: "sticker", on: "me", icon: "!" }] },
    { shot: "close:me+crash", speed: 0, sfx: ["record-scratch"], fx: ["freeze"], say: { who: "narrator", text: "반전 한 줄로 마무리." }, text: [{ kind: "big", text: "펀치라인", at: 0.3 }] },
  ],
  post: { caption: "게시물 캡션", hashtags: ["릴스", "공감"] },
});

async function cmdNew(arg: string | undefined, set = "living") {
  if (!arg || !/^[a-z0-9][a-z0-9-]*$/.test(arg)) die("id는 영문 소문자·숫자·하이픈만 (예: mom-calls)");
  if (!SETS[set]) die(`세트 "${set}"가 없습니다 (가능: ${Object.keys(SETS).join(", ")})`);
  const file = specFile(arg!);
  if (fs.existsSync(file)) die(`${rel(file)} 이 이미 있습니다`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(TEMPLATE(arg!, set), null, 2) + "\n");
  console.log(`  → ${rel(file)} (docs/SPEC.md, docs/CATALOG.md 참고)`);
}

// ---------------------------------------------------------------- catalog
function table(rows: [string, string][], head: [string, string]) {
  return [`| ${head[0]} | ${head[1]} |`, "|---|---|", ...rows.map(([a, b]) => `| \`${a}\` | ${b.replace(/\|/g, "\\|")} |`)].join("\n");
}

async function cmdCatalog() {
  const sets = Object.entries(SETS)
    .map(([k, s]) => {
      const marks = Object.entries(s.marks).map(([m, v]) => `\`${m}\`${v.desc ? ` ${v.desc}` : ""}`).join(" · ");
      const furn = Object.entries(s.furniture).map(([f, v]) => `\`${f}\`(${v.type})`).join(", ") || "없음";
      const leaves = s.doors.filter((d) => d.leaf);
      const doors = leaves.map((d) => `\`${d.id}\``).join(", ");
      const passages = s.doors.filter((d) => !d.leaf).map((d) => `\`${d.id}\``).join(", ");
      return (
        `### \`${k}\` — ${s.desc}\n- 바닥: ${s.floorKind} · 창밖: ${s.view}\n- 자리(mark): ${marks}\n- 가구(prop id): ${furn}` +
        (doors ? `\n- 문(prop id): ${doors} — 열기 \`{"prop": "${leaves[0].id}", "set": {"open": 1}}\`` : "") +
        (passages ? `\n- 문 없는 통로: ${passages} (mark \`${s.doors.find((d) => !d.leaf)!.id}\`·\`${s.doors.find((d) => !d.leaf)!.id}-out\`로 드나듦)` : "")
      );
    })
    .join("\n\n");
  const props = Object.entries(PROP_TYPES).map(([k, p]) => {
    const st = p.state ? Object.entries(p.state).map(([a, b]) => `${a}=${JSON.stringify(b)}`).join(", ") : "";
    const flags = [p.seat ? "앉기" : "", p.grip ? "들기" : "", p.surface ? "위에 놓기" : "", p.wallY ? "벽걸이" : ""].filter(Boolean).join("·");
    return [k, `${p.desc}${st ? ` — 상태: ${st}` : ""}${flags ? ` (${flags})` : ""}`] as [string, string];
  });
  const md = `# 카탈로그 (자동 생성)

\`npm run factory -- catalog\`가 코드에서 만듭니다 — 직접 고치지 마세요.
reel.json에 쓸 수 있는 이름 전체 목록입니다. 작성법은 [SPEC.md](SPEC.md).

## 세트 (set.preset)

${sets}

## 소품 종류 (props.<id>.type)

${table(props, ["type", "설명"])}

## 캐릭터 룩 (cast.<id>.look)

${table(Object.entries(LOOKS).map(([k, v]) => [k, v.desc]), ["look", "설명"])}

룩은 \`{"base": "worker", "top": "hoodie", "topColor": "#4a7"}\`처럼 일부만 바꿀 수 있습니다.

## 목소리 (voice)

${table(Object.entries(VOICES), ["voice", "설명"])}

## 포즈 (pose)

${table(Object.entries(POSES).map(([k, v]) => [k, v.desc]), ["pose", "설명"])}

## 표정 (face)

${table(Object.entries(EXPRESSIONS).map(([k, v]) => [k, v.desc]), ["face", "설명"])}

## 제스처 (gesture)

${table(Object.entries(GESTURES).map(([k, v]) => [k, `${v.desc} · 기본 ${v.dur}초`]), ["gesture", "설명"])}

## 카메라 샷 (shot)

${table(Object.entries(SHOTS), ["type", "설명"])}

## 카메라 무브 (shot의 +move)

${table(Object.entries(MOVES), ["move", "설명"])}

## 스티커 (text.kind = sticker, icon)

${table(Object.entries(STICKERS), ["icon", "설명"])}

## 효과음 (sfx)

${table(Object.entries(SFX), ["sfx", "설명"])}

발소리(\`step-wood\`·\`step-tile\`·\`step-carpet\`), 문·냉장고·상자 소리, 앉기/일어서기, 집기, 스티커·말풍선 팝은 자동으로 들어갑니다.

## 음악 (music.style)

${table(Object.entries(MUSIC).map(([k, v]) => [k, `${v.desc} · ${v.bpm} bpm`]), ["style", "설명"])}

비트별 음악 큐 (\`beats[].music\`): \`stop\` 뚝 끊기 · \`resume\` 다시 시작 · \`hit\` 강조 한 방 · \`drop\` 리듬 빠지고 잔잔하게 · \`tense\` 긴장 모드. 정지 화면(speed 0)에서는 자동으로 멈췄다가 다음 비트에서 다시 시작합니다.
`;
  const file = path.join(ROOT, "docs", "CATALOG.md");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, md);
  // both sides must agree on effect names
  const pyNames = spawnSync(PY, ["-c", "import sys; sys.path.insert(0, 'scripts/py'); import sfx; print('\\n'.join(sfx.all_names()))"], { cwd: ROOT, encoding: "utf8" });
  if (pyNames.status === 0) {
    const have = new Set(pyNames.stdout.trim().split("\n"));
    const missing = Object.keys(SFX).filter((k) => !have.has(k));
    if (missing.length) console.log(C.red(`  ✗ scripts/py/sfx.py에 없는 효과음: ${missing.join(", ")}`));
    const musicNames = spawnSync(PY, ["-c", "import sys; sys.path.insert(0, 'scripts/py'); import music; print('\\n'.join(music.STYLES))"], { cwd: ROOT, encoding: "utf8" });
    const mhave = new Set(musicNames.stdout.trim().split("\n"));
    const mmissing = Object.keys(MUSIC).filter((k) => !mhave.has(k));
    if (mmissing.length) console.log(C.red(`  ✗ scripts/py/music.py에 없는 음악: ${mmissing.join(", ")}`));
  }
  console.log(`  → ${rel(file)}`);
}

async function cmdDoctor() {
  const ok = (b: boolean, what: string, fix = "") => console.log(`  ${b ? C.green("✓") : C.red("✗")} ${what}${!b && fix ? C.dim(`  → ${fix}`) : ""}`);
  const has = (cmd: string, args: string[]) => spawnSync(cmd, args, { encoding: "utf8" }).status === 0;
  step("도구 점검");
  ok(has("ffmpeg", ["-version"]), "ffmpeg", "apt install ffmpeg / brew install ffmpeg");
  ok(has("ffprobe", ["-version"]), "ffprobe");
  ok(has(PY, ["--version"]), `파이썬 (${PY})`, "python3 -m venv .venv && .venv/bin/pip install -r scripts/py/requirements.txt");
  for (const mod of ["numpy", "scipy", "soundfile", "pyloudnorm", "supertonic", "faster_whisper"])
    ok(has(PY, ["-c", `import ${mod}`]), `python: ${mod}`, ".venv/bin/pip install -r scripts/py/requirements.txt");
  ok(fs.existsSync(path.join(ROOT, "node_modules/remotion")), "node_modules", "npm install");
  ok(listReels().length > 0, `reels/ (${listReels().length}개)`);
}

// ---------------------------------------------------------------- main
async function main() {
  const argv = process.argv.slice(2);
  const opts: Record<string, string> = {};
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=");
      if (v !== undefined) opts[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith("--")) opts[k] = argv[++i];
      else opts[k] = "1";
    } else pos.push(a);
  }
  const [cmd, arg, ...rest] = pos;
  switch (cmd) {
    case "new":
      return cmdNew(arg, opts.set);
    case "check":
      return cmdCheck(arg, !!opts.hook);
    case "voice":
      return cmdVoice(arg, opts.takes);
    case "plan":
      return void (await cmdPlan(arg));
    case "audio":
      return cmdAudio(arg);
    case "preview":
      return cmdPreview(arg, opts.at);
    case "render":
      return cmdRender(arg, opts.scale, opts.concurrency);
    case "cover":
      return cmdCover(arg);
    case "qa":
      return cmdQa(arg);
    case "publish":
      return cmdPublish(arg);
    case "build":
      return cmdBuild(arg, opts);
    case "batch":
      return cmdBatch([arg, ...rest].filter(Boolean), opts);
    case "catalog":
      return cmdCatalog();
    case "list":
      return cmdList();
    case "doctor":
      return cmdDoctor();
    default:
      console.log(fs.readFileSync(__filename, "utf8").split("*/")[0].replace(/^\/\*\*\n?/, "").replace(/^ \* ?/gm, ""));
      if (cmd) process.exitCode = 1;
  }
}

main().catch(async (e) => {
  await closeBrowser().catch(() => {});
  if (e instanceof Fail) console.error(C.red(`✗ ${e.message}`));
  else console.error(e);
  process.exit(1);
});

void REPO;

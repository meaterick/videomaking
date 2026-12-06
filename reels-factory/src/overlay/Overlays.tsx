import { AbsoluteFill } from "remotion";
import { Cam } from "../engine/camera";
import type { Overlay, TBeat, TLine, Timeline, Word } from "../engine/types";
import { FONT_BODY, FONT_CARD, FONT_TITLE } from "../fonts";
import { clamp, easeOutBack, easeOut, rng, V3 } from "../lib/anim";
import type { Frame } from "../Scene";
import { ClockIcon, Sticker } from "./Icons";
import { project, pxPerMetre } from "./project";

// =============================================================================
// 2D layer: captions, hook, cards, labels, stickers, thought bubbles, chat,
// notifications, split-screen chrome and screen effects. Everything sits
// inside the Reels safe area (top ~220px and bottom ~420px belong to the app,
// right-hand icons start at x ≈ 940).
// =============================================================================

export type Pane = { x: number; y: number; w: number; h: number; cam: Cam };
const W = 1080;
const SAFE = { top: 230, bottom: 1480, left: 70, right: 940 };
const STROKE = (px: number, c = "#111111"): React.CSSProperties => ({ WebkitTextStroke: `${px}px ${c}`, paintOrder: "stroke fill" });
const inOut = (t: number, t0: number, t1: number, fin = 0.18, fout = 0.15) => clamp((t - t0) / fin) * clamp((t1 - t) / fout);
const popScale = (t: number, t0: number, dur = 0.28, from = 0.4) => from + (1 - from) * easeOutBack(clamp((t - t0) / dur));
const lum = (c: string) => {
  const m = c.replace("#", "");
  const n = parseInt(m.length === 3 ? m.replace(/(.)/g, "$1$1") : m.slice(0, 6), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

// ---------------------------------------------------------------- anchors
/** Where an overlay's `on` target is on screen: pane-local projection → page pixels. */
function anchor(tl: Timeline, fr: Frame, panes: Pane[], on: string | undefined, lift: number, prefer?: "top" | "bottom"): { x: number; y: number; ppm: number; pane: number } | null {
  if (!on) return null;
  let p: V3 | null = null;
  if (tl.actors[on]) {
    const a = fr.actors[on];
    if (!a.visible) return null;
    p = [a.head[0], a.head[1] + lift, a.head[2]];
  } else if (tl.props[on]) {
    const f = fr.prov.prop(on, fr.s);
    p = [f.focus[0], f.focus[1] + lift * 0.4, f.focus[2]];
  }
  if (!p) return null;
  let best: { x: number; y: number; ppm: number; pane: number; score: number } | null = null;
  panes.forEach((pn, i) => {
    if (prefer && panes.length > 1 && (prefer === "top" ? 0 : 1) !== i) return;
    const pr = project(pn.cam, pn.w, pn.h, p!);
    const score = (pr.visible ? 0 : 10) + Math.hypot(pr.x / pn.w - 0.5, pr.y / pn.h - 0.5);
    if (!best || score < best.score) best = { x: pn.x + pr.x, y: pn.y + pr.y, ppm: pxPerMetre(pn.cam, pn.h, pr.depth), pane: i, score: pr.visible ? score : 99 };
  });
  const b = best as { x: number; y: number; ppm: number; pane: number; score: number } | null;
  if (!b || b.score >= 99) return null;
  return { x: b.x, y: b.y, ppm: b.ppm, pane: b.pane };
}
const paneCenterY = (panes: Pane[], pane: "top" | "bottom" | undefined, frac: number) => {
  if (panes.length < 2 || !pane) return SAFE.top + (SAFE.bottom - SAFE.top) * frac;
  const p = panes[pane === "top" ? 0 : 1];
  return p.y + p.h * (0.2 + 0.6 * frac);
};

// ---------------------------------------------------------------- captions
type Page = { words: Word[]; rows: Word[][] };
const clen = (s: string) => [...s.replace(/\s/g, "")].length;
const rowLen = (r: Word[]) => r.reduce((a, w) => a + clen(w.text), 0) + 0.5 * Math.max(0, r.length - 1);
// Korean words that lean on the next word (adverbs, determiners) or on the one before (bound nouns, counters):
// a break between them reads badly ("몇 / 시", "27개 / 중", "꿈쩍 안 / 하던")
const LEANS_NEXT = new Set("안 못 좀 잘 꼭 더 또 다 왜 이 그 저 한 두 세 네 몇 첫 새 온 딴 제 내 너 내가 제가 이런 그런 저런 무슨 어떤 아주 너무 진짜 정말 막 딱 곧 늘".split(" "));
const LEANS_BACK = new Set("시 중 개 번 분 초 것 수 때 데 뿐 만 쯤 등 명 살 년 월 일 층 원 잔 권 장 대 채 곳 만에 동안 정도 때문에 뒤에 후에 전에 전 후 뒤 앞 같이 같은 처럼 거".split(" "));
const SENT_END = /[.?!…~]['"’”]?$/;
const PUNCT_END = /[,，.?!…~]['"’”]?$/;
// particles and clause endings close a phrase: a natural place to break
const PHRASE_END = /(은|는|이|가|을|를|에|에서|로|으로|도|고|서|면|지만|는데|니까|며|게|께|한테|부터|까지|처럼|보다|요)$/;
const bare = (w: string) => w.replace(/[,，.?!…~'"‘’“”]/g, "");
const breakCost = (a: string, b: string) => (PUNCT_END.test(a) ? -1.5 : PHRASE_END.test(bare(a)) ? -1 : 0) + (LEANS_NEXT.has(bare(a)) ? 2 : 0) + (LEANS_BACK.has(bare(b)) ? 2 : 0);

/** One page of at most two rows: an even split at the most natural break. */
function layoutPage(ws: Word[], maxRow: number): { cost: number; rows: Word[][] } | null {
  if (rowLen(ws) <= maxRow) return { cost: 0, rows: [ws] };
  let best: { cost: number; rows: Word[][] } | null = null;
  for (let i = 1; i < ws.length; i++) {
    const a = ws.slice(0, i);
    const b = ws.slice(i);
    const la = rowLen(a);
    const lb = rowLen(b);
    if (la > maxRow || lb > maxRow) continue;
    // a slightly longer bottom row reads better; a lone short word on a row does not
    const cost = (la > lb ? 0.3 : 0) + Math.abs(la - lb) * 0.2 + breakCost(a[a.length - 1].text, b[0].text) + (Math.min(la, lb) <= 3 ? 2.5 : 0);
    if (!best || cost < best.cost) best = { cost, rows: [a, b] };
  }
  return best;
}

/**
 * Split a spoken line into caption pages of at most two rows: as few pages as reads well, each new sentence
 * on a fresh page (no reading ahead of the voice), no fragment left alone, and breaks between phrases.
 */
export function paginate(words: Word[], maxRow = 11): Page[] {
  const n = words.length;
  const memo = new Map<number, { cost: number; pages: Page[] }>();
  const solve = (i: number): { cost: number; pages: Page[] } => {
    if (i === n) return { cost: 0, pages: [] };
    const hit = memo.get(i);
    if (hit) return hit;
    let best: { cost: number; pages: Page[] } = { cost: Infinity, pages: [] };
    for (let j = i + 1; j <= n; j++) {
      const ws = words.slice(i, j);
      const L = rowLen(ws);
      if (j > i + 1 && L > 2 * maxRow + 2) break;
      // a single word too long for a row still gets its own page
      const lay = layoutPage(ws, maxRow) ?? (ws.length === 1 ? { cost: 5, rows: [ws] } : null);
      if (!lay) continue;
      let c = 6 + lay.cost;
      const last = ws[ws.length - 1].text;
      const fromSentence = i === 0 || SENT_END.test(words[i - 1].text);
      if (L <= 3 && n > 1 && !(fromSentence && SENT_END.test(last))) c += 8;
      if (j < n) {
        if (SENT_END.test(last) && L > 5) c -= 7;
        else if (PUNCT_END.test(last)) c -= 3;
        else if (PHRASE_END.test(bare(last))) c -= 1;
        if (LEANS_NEXT.has(bare(last))) c += 3;
        if (LEANS_BACK.has(bare(words[j].text))) c += 3;
      }
      const rest = solve(j);
      if (c + rest.cost < best.cost) best = { cost: c + rest.cost, pages: [{ words: ws, rows: lay.rows }, ...rest.pages] };
    }
    memo.set(i, best);
    return best;
  };
  return solve(0).pages;
}

const Captions: React.FC<{ tl: Timeline; t: number; split: boolean }> = ({ tl, t, split }) => {
  // split screen: the hook title owns the seam until it clears
  if (split && tl.hook && t < tl.hook.t1 + 0.15) return null;
  const lines = tl.lines.filter((l) => l.caption && l.words.length);
  let cur: TLine | undefined;
  for (const l of lines) if (l.t0 - 0.06 <= t && t <= l.t1 + 0.4) cur = !cur || l.t0 > cur.t0 ? l : cur;
  if (!cur) return null;
  const pages = paginate(cur.words, split ? 10 : 11);
  let pi = 0;
  pages.forEach((p, i) => {
    if (p.words[0].t0 - 0.04 <= t) pi = i;
  });
  const page = pages[pi];
  const pageT0 = Math.max(cur.t0, page.words[0].t0 - 0.04);
  const speakers = new Set(tl.lines.filter((l) => l.who !== "narrator").map((l) => l.who));
  const showName = cur.who !== "narrator" && speakers.size >= 2;
  // on a split screen the captions sit on the seam between the panes: a box keeps them off both pictures
  const box = tl.captions.style === "box" || split;
  const karaoke = tl.captions.style === "karaoke";
  const s = popScale(t, pageT0, 0.16, 0.82);
  const narr = cur.who === "narrator";
  return (
    <div style={{ position: "absolute", left: 110, width: 820, top: split ? 960 : tl.captions.y, transform: `translateY(-50%) scale(${s})`, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      {showName && (
        <div style={{ fontFamily: FONT_CARD, fontSize: 40, padding: "4px 22px", borderRadius: 30, background: cur.color, color: lum(cur.color) > 0.6 ? "#151515" : "#ffffff", border: "4px solid #111", marginBottom: 4 }}>{cur.speaker}</div>
      )}
      <div
        style={{
          textAlign: "center",
          fontFamily: FONT_BODY,
          fontSize: 76,
          lineHeight: 1.18,
          wordBreak: "keep-all",
          padding: box ? "10px 26px" : 0,
          background: box ? "rgba(0,0,0,0.62)" : "none",
          borderRadius: 24,
          filter: box ? "none" : "drop-shadow(0 6px 0 rgba(0,0,0,0.4))",
        }}
      >
        {page.rows.map((row, ri) => (
          <div key={ri}>
            {row.map((w, wi) => {
              const active = karaoke && w.t0 <= t && t < w.t1 + 0.02;
              const color = active ? "#FFE14D" : narr && !box ? "#ffffff" : "#ffffff";
              return (
                <span key={wi} style={{ display: "inline-block", marginRight: wi < row.length - 1 ? 18 : 0, color, transform: `scale(${active ? 1.07 : 1})`, ...(box ? {} : STROKE(13)) }}>
                  {w.text}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- hook
const Hook: React.FC<{ tl: Timeline; t: number; hideHeader: boolean; split: boolean }> = ({ tl, t, hideHeader, split }) => {
  const h = tl.hook;
  if (!h) return null;
  const big = t < h.t1 + 0.2;
  const k = popScale(t, 0, 0.34, 0.3);
  const out = clamp((t - (h.t1 - 0.15)) / 0.3);
  const lines = h.text.split("\n");
  const head = clamp((t - h.t1) / 0.3);
  return (
    <>
      {big && (
        <div style={{ position: "absolute", top: split ? 960 : 250, left: 60, width: 960, display: "flex", flexDirection: "column", alignItems: "center", opacity: 1 - out, transform: `${split ? "translateY(-50%) " : ""}scale(${k * (1 - 0.15 * out)}) translateY(${-60 * out}px) rotate(${-2 * (1 - clamp(t / 0.34))}deg)`, transformOrigin: split ? "50% 50%" : "50% 0%" }}>
          {lines.map((l, i) => (
            <div key={i} style={{ fontFamily: FONT_TITLE, fontSize: lines.length > 2 ? 88 : 104, lineHeight: 1.12, color: i === lines.length - 1 && lines.length > 1 ? "#FFE14D" : "#ffffff", textAlign: "center", ...STROKE(20) }}>
              {l}
            </div>
          ))}
          {h.sub && <div style={{ marginTop: 18, fontFamily: FONT_CARD, fontSize: 46, color: "#fff", background: "rgba(0,0,0,0.65)", padding: "8px 26px", borderRadius: 18 }}>{h.sub}</div>}
        </div>
      )}
      {head > 0 && !hideHeader && (
        <div style={{ position: "absolute", top: 238, left: 0, width: W, display: "flex", justifyContent: "center", opacity: head }}>
          <div style={{ fontFamily: FONT_CARD, fontSize: 46, color: "#fff", background: "rgba(10,10,14,0.6)", padding: "8px 28px", borderRadius: 40, maxWidth: 860, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", transform: `translateY(${(1 - head) * -20}px)` }}>
            {h.text.replace(/\n/g, " ")}
          </div>
        </div>
      )}
    </>
  );
};

// ---------------------------------------------------------------- cards
const Card: React.FC<{ b: TBeat; t: number }> = ({ b, t }) => {
  const c = b.card!;
  if (t < c.t0 || t > c.t1) return null;
  const a = inOut(t, c.t0, c.t1, 0.22, 0.2);
  if (c.style === "black")
    return (
      <AbsoluteFill style={{ background: "#000", justifyContent: "center", alignItems: "center", flexDirection: "column" }}>
        <div style={{ opacity: a, transform: `translateY(${(1 - a) * 14}px)`, fontFamily: FONT_CARD, fontSize: 92, color: "#fff", textAlign: "center", whiteSpace: "pre-line", lineHeight: 1.2 }}>{c.text}</div>
        {c.sub && <div style={{ opacity: a * 0.85, marginTop: 24, fontFamily: FONT_CARD, fontSize: 48, color: "#b9b9c4", textAlign: "center" }}>{c.sub}</div>}
      </AbsoluteFill>
    );
  if (c.style === "title")
    return (
      <AbsoluteFill style={{ background: "linear-gradient(160deg, #ff6b6b 0%, #ffb84d 55%, #ffe14d 100%)", justifyContent: "center", alignItems: "center", flexDirection: "column", opacity: clamp((t - c.t0) / 0.12) * clamp((c.t1 - t) / 0.12) }}>
        <div style={{ transform: `scale(${popScale(t, c.t0, 0.3, 0.5)})`, fontFamily: FONT_TITLE, fontSize: 128, color: "#fff", textAlign: "center", whiteSpace: "pre-line", lineHeight: 1.12, ...STROKE(22) }}>{c.text}</div>
        {c.sub && <div style={{ marginTop: 28, fontFamily: FONT_CARD, fontSize: 54, color: "#111", background: "#fff", padding: "8px 30px", borderRadius: 20 }}>{c.sub}</div>}
      </AbsoluteFill>
    );
  // time stamp over the scene
  const k = easeOut(clamp((t - c.t0) / 0.3));
  return (
    <div style={{ position: "absolute", top: 400, left: 0, width: W, display: "flex", flexDirection: "column", alignItems: "center", opacity: a, transform: `translateY(${(1 - k) * -40}px)` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18, background: "#ffffff", borderRadius: 60, padding: "14px 40px 14px 24px", border: "6px solid #111", boxShadow: "0 10px 0 rgba(0,0,0,0.35)" }}>
        <ClockIcon size={76} />
        <span style={{ fontFamily: FONT_CARD, fontSize: 80, color: "#111" }}>{c.text}</span>
      </div>
      {c.sub && <div style={{ marginTop: 14, fontFamily: FONT_BODY, fontSize: 54, color: "#fff", ...STROKE(12) }}>{c.sub}</div>}
    </div>
  );
};

// ---------------------------------------------------------------- overlay kinds
const Label: React.FC<{ o: Overlay; t: number; at: { x: number; y: number } }> = ({ o, t, at }) => {
  const x = clamp(at.x, SAFE.left + 160, SAFE.right - 160);
  const y = clamp(at.y, SAFE.top + 90, SAFE.bottom - 200);
  const s = popScale(t, o.t0, 0.3, 0.3) * (1 - 0.3 * (1 - clamp((o.t1 - t) / 0.15)));
  const c = o.color ?? "#FFE14D";
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translate(-50%, -100%) scale(${s})`, transformOrigin: "50% 100%", display: "flex", flexDirection: "column", alignItems: "center", opacity: clamp((o.t1 - t) / 0.15) }}>
      <div style={{ background: c, border: "5px solid #111", borderRadius: 22, padding: "8px 24px", fontFamily: FONT_CARD, fontSize: 48, color: lum(c) > 0.6 ? "#111" : "#fff", whiteSpace: "nowrap", boxShadow: "0 7px 0 rgba(0,0,0,0.3)" }}>
        {o.text}
        {o.sub && <span style={{ fontSize: 36, opacity: 0.75, marginLeft: 12 }}>{o.sub}</span>}
      </div>
      <svg width="40" height="26" viewBox="0 0 40 26" style={{ marginTop: -5 }}>
        <path d="M2 2 L20 24 L38 2" fill={c} stroke="#111" strokeWidth="5" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

const StickerO: React.FC<{ o: Overlay; t: number; at: { x: number; y: number; ppm: number } | null; panes: Pane[] }> = ({ o, t, at, panes }) => {
  const size = at ? clamp(0.3 * at.ppm, 120, 230) : 190;
  const x = at ? clamp(at.x + 0.26 * at.ppm, SAFE.left + size / 2, SAFE.right - size / 2) : 760;
  const y = at ? clamp(at.y - 0.12 * at.ppm, SAFE.top + 80 + size / 2, SAFE.bottom - size) : paneCenterY(panes, o.pane, 0.25);
  const s = popScale(t, o.t0, 0.3, 0.2) * clamp((o.t1 - t) / 0.12);
  const bob = Math.sin((t - o.t0) * 5) * 6;
  return (
    <div style={{ position: "absolute", left: x - size / 2, top: y - size / 2 + bob, transform: `scale(${s}) rotate(${Math.sin((t - o.t0) * 3) * 5}deg)` }}>
      <Sticker icon={o.icon ?? "!"} t={t - o.t0} size={size} />
    </div>
  );
};

const Thought: React.FC<{ o: Overlay; t: number; at: { x: number; y: number; ppm: number } | null; panes: Pane[] }> = ({ o, t, at, panes }) => {
  const text = o.text ?? "";
  const longest = Math.max(...text.split("\n").map(clen));
  const w = clamp(longest * 52 + 120, 320, 760);
  const nl = text.split("\n").length;
  const h = 70 * nl + 110;
  const hx = at ? at.x : 540;
  const hy = at ? at.y : paneCenterY(panes, o.pane, 0.3);
  const cx = clamp(hx + (hx < 540 ? 160 : -160), SAFE.left + w / 2, SAFE.right - w / 2);
  const cy = clamp(hy - 0.32 * (at?.ppm ?? 600) - h / 2, SAFE.top + 95 + h / 2, SAFE.bottom - 250);
  const s = popScale(t, o.t0, 0.32, 0.3) * clamp((o.t1 - t) / 0.15);
  const r = rng(Math.round(w + h));
  const bumps = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    return { x: w / 2 + Math.cos(a) * (w / 2 - 34), y: h / 2 + Math.sin(a) * (h / 2 - 30), r: 46 + r() * 22 };
  });
  const trail = at ? [0.25, 0.5, 0.72].map((k) => ({ x: cx + (hx - cx) * k, y: cy + h / 2 + (hy - 40 - (cy + h / 2)) * k, r: 22 - k * 12 })) : [];
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: W, height: 1920, transform: `scale(${s})`, transformOrigin: `${cx}px ${cy + h / 2}px`, pointerEvents: "none" }}>
      <svg width={W} height={1920} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <g transform={`translate(${cx - w / 2} ${cy - h / 2})`} filter="drop-shadow(0 8px 0 rgba(0,0,0,0.25))">
          {bumps.map((b, i) => (
            <circle key={i} cx={b.x} cy={b.y} r={b.r} fill="#fff" stroke="#111" strokeWidth="9" />
          ))}
          <ellipse cx={w / 2} cy={h / 2} rx={w / 2 - 20} ry={h / 2 - 16} fill="#fff" />
          {bumps.map((b, i) => (
            <circle key={`f${i}`} cx={b.x} cy={b.y} r={b.r - 4.5} fill="#fff" />
          ))}
        </g>
        {trail.map((c, i) => (
          <circle key={i} cx={c.x} cy={c.y} r={c.r} fill="#fff" stroke="#111" strokeWidth="7" />
        ))}
      </svg>
      <div style={{ position: "absolute", left: cx - w / 2, top: cy - h / 2, width: w, height: h, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontFamily: FONT_BODY, fontSize: 58, lineHeight: 1.15, color: "#1d1d1f", whiteSpace: "pre-line" }}>{text}</div>
    </div>
  );
};

const Big: React.FC<{ o: Overlay; t: number; panes: Pane[] }> = ({ o, t, panes }) => {
  const k = clamp((t - o.t0) / 0.2);
  const s = 1.9 - 0.9 * easeOutBack(k);
  const shake = t - o.t0 < 0.35 ? Math.sin(t * 90) * 8 * (1 - (t - o.t0) / 0.35) : 0;
  const y = paneCenterY(panes, o.pane, o.y ?? 0.42);
  const c = o.color ?? "#FFE14D";
  const k1 = o.size ?? 1;
  return (
    <div style={{ position: "absolute", left: 40, width: 1000, top: y, transform: `translate(${shake}px, -50%) scale(${s}) rotate(-3deg)`, opacity: clamp(k * 3) * clamp((o.t1 - t) / 0.15), display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ fontFamily: FONT_TITLE, fontSize: 150 * k1, lineHeight: 1.05, color: c, textAlign: "center", whiteSpace: "pre-line", ...STROKE(Math.round(24 * Math.sqrt(k1))) }}>{o.text}</div>
      {o.sub && <div style={{ fontFamily: FONT_BODY, fontSize: 60, color: "#fff", marginTop: 10, ...STROKE(12) }}>{o.sub}</div>}
    </div>
  );
};

const Banner: React.FC<{ o: Overlay; t: number; panes: Pane[] }> = ({ o, t, panes }) => {
  const kin = easeOut(clamp((t - o.t0) / 0.25));
  const kout = clamp((t - (o.t1 - 0.2)) / 0.2);
  const y = paneCenterY(panes, o.pane, 0.28);
  const c = o.color ?? "#ff3b5c";
  return (
    <div style={{ position: "absolute", left: -40, width: W + 80, top: y, transform: `translateX(${(1 - kin) * -1200 + kout * 1200}px) rotate(-3deg)`, background: c, borderTop: "6px solid #111", borderBottom: "6px solid #111", padding: "14px 0", display: "flex", justifyContent: "center", boxShadow: "0 10px 0 rgba(0,0,0,0.3)" }}>
      <span style={{ fontFamily: FONT_CARD, fontSize: 70, color: lum(c) > 0.6 ? "#111" : "#fff" }}>{o.text}</span>
      {o.sub && <span style={{ fontFamily: FONT_CARD, fontSize: 44, color: lum(c) > 0.6 ? "#333" : "#ffe", marginLeft: 20, alignSelf: "center" }}>{o.sub}</span>}
    </div>
  );
};

const Notify: React.FC<{ o: Overlay; t: number; panes: Pane[] }> = ({ o, t, panes }) => {
  const kin = easeOutBack(clamp((t - o.t0) / 0.35));
  const kout = clamp((t - (o.t1 - 0.25)) / 0.25);
  const c = o.color ?? "#ff8a3d";
  const top = panes.length > 1 && o.pane === "bottom" ? 1000 : 330;
  return (
    <div style={{ position: "absolute", left: 70, width: 870, top, transform: `translateY(${(1 - kin) * -420 - kout * 420}px)`, background: "rgba(250,250,252,0.96)", borderRadius: 38, padding: "22px 26px", display: "flex", gap: 22, alignItems: "center", boxShadow: "0 18px 40px rgba(0,0,0,0.35)" }}>
      <div style={{ width: 96, height: 96, borderRadius: 24, background: c, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_TITLE, fontSize: 52, color: "#fff" }}>{(o.from ?? "알")[0]}</div>
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
        <div style={{ display: "flex", gap: 14, alignItems: "baseline" }}>
          <span style={{ fontFamily: FONT_CARD, fontSize: 42, color: "#111" }}>{o.from ?? "알림"}</span>
          <span style={{ fontFamily: FONT_CARD, fontSize: 32, color: "#8a8a92" }}>지금</span>
        </div>
        <div style={{ fontFamily: FONT_CARD, fontSize: 46, color: "#222", lineHeight: 1.2, whiteSpace: "pre-line", wordBreak: "keep-all" }}>{o.text}</div>
      </div>
    </div>
  );
};

const Chats: React.FC<{ list: Overlay[]; t: number; split: boolean }> = ({ list, t, split }) => {
  const shown = list.slice(-4);
  return (
    <div style={{ position: "absolute", left: 90, width: 860, top: split ? 960 : 560, transform: split ? "translateY(-50%)" : undefined, display: "flex", flexDirection: "column", gap: 22 }}>
      {shown.map((o, i) => {
        const right = o.side === "right";
        const s = popScale(t, o.t0, 0.25, 0.5) * clamp((o.t1 - t) / 0.15);
        const bg = o.color ?? (right ? "#FFE14D" : "#ffffff");
        return (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: right ? "flex-end" : "flex-start", transform: `scale(${s})`, transformOrigin: right ? "100% 50%" : "0% 50%" }}>
            {o.from && !right && <div style={{ fontFamily: FONT_CARD, fontSize: 36, color: "#fff", marginLeft: 12, marginBottom: 4, ...STROKE(8) }}>{o.from}</div>}
            <div style={{ maxWidth: 660, background: bg, border: "5px solid #111", borderRadius: right ? "36px 36px 8px 36px" : "36px 36px 36px 8px", padding: "16px 28px", fontFamily: FONT_BODY, fontSize: 54, color: "#151515", lineHeight: 1.2, whiteSpace: "pre-line", boxShadow: "0 8px 0 rgba(0,0,0,0.3)" }}>{o.text}</div>
          </div>
        );
      })}
    </div>
  );
};

// ---------------------------------------------------------------- split chrome
const SplitChrome: React.FC<{ tl: Timeline }> = ({ tl }) => {
  const labels = tl.split?.labels;
  const colors = tl.split?.colors ?? ["#4aa3ff", "#ff6b6b"];
  return (
    <>
      <div style={{ position: "absolute", left: 0, top: 955, width: W, height: 10, background: "#fff", boxShadow: "0 0 18px rgba(0,0,0,0.6)" }} />
      {labels?.map((l, i) => (
        <div key={i} style={{ position: "absolute", left: 40, top: i === 0 ? 300 : 1100, fontFamily: FONT_TITLE, fontSize: 56, color: "#fff", background: colors[i], border: "6px solid #111", borderRadius: 24, padding: "4px 22px", boxShadow: "0 8px 0 rgba(0,0,0,0.35)" }}>
          {l}
        </div>
      ))}
    </>
  );
};

// ---------------------------------------------------------------- screen fx
/** CSS for a 3D pane's wrapper: transitions and colour effects. */
export function paneStyle(tl: Timeline, b: TBeat, t: number): React.CSSProperties {
  const u = t - b.t0;
  let scale = 1;
  let tx = 0;
  let blur = 0;
  const filters: string[] = [];
  if (b.fx.includes("zoom-punch") && u < 0.3) scale *= 1 + 0.14 * (1 - easeOut(u / 0.3));
  if (b.cut === "zoom" && u < 0.3) {
    scale *= 1 + 0.3 * (1 - easeOut(u / 0.3));
    blur = Math.max(blur, 10 * (1 - u / 0.3));
  }
  if (b.cut === "whip" && u < 0.2) {
    tx = -260 * (1 - easeOut(u / 0.2));
    blur = Math.max(blur, 22 * (1 - u / 0.2));
  }
  const next = tl.beats[b.i + 1];
  if (next && next.cut === "whip" && next.t0 - t < 0.12) {
    const k = 1 - (next.t0 - t) / 0.12;
    tx = 260 * k * k;
    blur = Math.max(blur, 20 * k);
  }
  if (b.fx.includes("gray")) filters.push("grayscale(1) contrast(1.08)");
  if (b.fx.includes("freeze") || b.speed === 0) filters.push("saturate(0.45) contrast(1.06) brightness(1.02)");
  if (blur > 0.2) filters.push(`blur(${blur.toFixed(1)}px)`);
  return { position: "absolute", inset: 0, transform: `translateX(${tx}px) scale(${scale})`, filter: filters.join(" ") || undefined };
}

const Speedlines: React.FC<{ t: number; y0: number; h: number }> = ({ t, y0, h }) => {
  const r = rng(Math.floor(t * 15) + 7);
  const cx = W / 2;
  const cy = y0 + h / 2;
  const R = Math.hypot(W, h) / 2 + 40;
  const lines = Array.from({ length: 70 }, () => {
    const a = r() * Math.PI * 2;
    const inner = R * (0.5 + r() * 0.3);
    const wdt = 0.006 + r() * 0.014;
    return `M${cx + Math.cos(a - wdt) * R} ${cy + Math.sin(a - wdt) * R} L${cx + Math.cos(a) * inner} ${cy + Math.sin(a) * inner} L${cx + Math.cos(a + wdt) * R} ${cy + Math.sin(a + wdt) * R} Z`;
  });
  return (
    <svg width={W} height={1920} style={{ position: "absolute", left: 0, top: 0 }}>
      <defs>
        <clipPath id={`sl${y0}`}>
          <rect x="0" y={y0} width={W} height={h} />
        </clipPath>
      </defs>
      <g clipPath={`url(#sl${y0})`} fill="rgba(255,255,255,0.85)">
        {lines.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
};

const ScreenFx: React.FC<{ tl: Timeline; b: TBeat; t: number; panes: Pane[]; fr: Frame }> = ({ tl, b, t, panes, fr }) => {
  const u = t - b.t0;
  const els: React.ReactNode[] = [];
  if (b.fx.includes("vignette")) els.push(<AbsoluteFill key="vig" style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 52%, rgba(0,0,0,0.6) 100%)" }} />);
  if (b.fx.includes("speedlines")) panes.forEach((p, i) => els.push(<Speedlines key={`sp${i}`} t={t} y0={p.y} h={p.h} />));
  if (b.fx.includes("spotlight")) {
    const on = b.shots[0]?.on?.split(",")[0];
    const a = anchor(tl, fr, panes, on, 0);
    const k = clamp(u / 0.3);
    if (a) els.push(<AbsoluteFill key="spot" style={{ background: `radial-gradient(circle at ${a.x}px ${a.y + 0.25 * a.ppm}px, rgba(0,0,0,0) ${0.55 * a.ppm}px, rgba(0,0,0,${0.82 * k}) ${0.85 * a.ppm}px)` }} />);
  }
  if (b.fx.includes("freeze") || b.speed === 0) {
    els.push(
      <AbsoluteFill key="frz" style={{ border: "14px solid rgba(255,255,255,0.9)", boxSizing: "border-box", opacity: clamp(u / 0.12) }}>
        <div style={{ position: "absolute", right: 150, top: 300, display: "flex", gap: 12 }}>
          {[0, 1].map((i) => (
            <div key={i} style={{ width: 22, height: 74, background: "#fff", borderRadius: 6, boxShadow: "0 4px 0 rgba(0,0,0,0.4)" }} />
          ))}
        </div>
      </AbsoluteFill>,
    );
  }
  // white flashes and black dips
  let white = 0;
  if ((b.fx.includes("flash") || b.cut === "flash") && u < 0.25) white = 1 - easeOut(u / 0.25);
  if ((b.fx.includes("freeze") || b.speed === 0) && u < 0.18) white = Math.max(white, 0.85 * (1 - u / 0.18));
  let black = 0;
  if (b.cut === "fade" && u < 0.3) black = 1 - u / 0.3;
  const next = tl.beats[b.i + 1];
  if (next && next.cut === "fade" && next.t0 - t < 0.25) black = Math.max(black, 1 - (next.t0 - t) / 0.25);
  if (tl.end === "black" && t > tl.duration - 0.7) black = Math.max(black, (t - (tl.duration - 0.7)) / 0.6);
  if (white > 0) els.push(<AbsoluteFill key="white" style={{ background: "#fff", opacity: clamp(white) }} />);
  if (black > 0) els.push(<AbsoluteFill key="black" style={{ background: "#000", opacity: clamp(black) }} />);
  return <>{els}</>;
};

// ---------------------------------------------------------------- root
export const Overlays: React.FC<{ tl: Timeline; t: number; fr: Frame; panes: Pane[]; b: TBeat; cover?: boolean }> = ({ tl, t, fr, panes, b, cover }) => {
  // the cover keeps only stickers: name tags, banners and cards would fight the big title
  const live = tl.overlays.filter((o) => t >= o.t0 && t <= o.t1 && (!cover || o.kind === "sticker"));
  const card = !cover && b.card && t >= b.card.t0 && t <= b.card.t1 ? b.card : undefined;
  const fullCard = card && card.style !== "time";
  const chats = live.filter((o) => o.kind === "chat");
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {panes.length > 1 && <SplitChrome tl={tl} />}
      <ScreenFx tl={tl} b={b} t={t} panes={panes} fr={fr} />
      {live.map((o, i) => {
        switch (o.kind) {
          case "label": {
            const a = anchor(tl, fr, panes, o.on, 0.4, o.pane);
            return a ? <Label key={i} o={o} t={t} at={a} /> : null;
          }
          case "sticker":
            return <StickerO key={i} o={o} t={t} at={anchor(tl, fr, panes, o.on, 0.18, o.pane)} panes={panes} />;
          case "thought":
            return <Thought key={i} o={o} t={t} at={anchor(tl, fr, panes, o.on, 0.15, o.pane)} panes={panes} />;
          case "big":
            return <Big key={i} o={o} t={t} panes={panes} />;
          case "banner":
            return <Banner key={i} o={o} t={t} panes={panes} />;
          case "notify":
            return <Notify key={i} o={o} t={t} panes={panes} />;
          default:
            return null;
        }
      })}
      {chats.length > 0 && <Chats list={chats} t={t} split={panes.length > 1} />}
      {b.card && !cover && <Card b={b} t={t} />}
      {!cover && <Hook tl={tl} t={t} hideHeader={!!fullCard || t > tl.duration - 0.4} split={panes.length > 1} />}
      {!cover && !fullCard && <Captions tl={tl} t={t} split={panes.length > 1} />}
    </AbsoluteFill>
  );
};

import { Caption } from "@remotion/captions";
import { LINES } from "./timeline";

// Broadcast-style subtitles: one phrase at a time (split at commas, full stops
// and ellipses, as a Korean documentary would), timed from the Whisper-aligned
// word timings in src/data/voice.json. Trailing full stops and commas are dropped.
export type Cue = { text: string; start: number; end: number; line: string };

const BREAK = /[,.…?!]$/;
const visibleLen = (s: string) => s.replace(/[\s,.…?!]/g, "").length;
const tidy = (s: string) => s.replace(/[.,]+$/, "").trim();

function phrases(): Cue[] {
  const out: Cue[] = [];
  for (const line of LINES) {
    let cur: typeof line.words = [];
    const groups: (typeof line.words)[] = [];
    line.words.forEach((w, i) => {
      cur.push(w);
      const last = i === line.words.length - 1;
      if (last || BREAK.test(w.text)) {
        groups.push(cur);
        cur = [];
      }
    });
    // a phrase of one or two syllables reads better joined to the next
    for (let i = 0; i < groups.length - 1; i++) {
      if (visibleLen(groups[i].map((w) => w.text).join("")) < 4) {
        groups[i + 1] = [...groups[i], ...groups[i + 1]];
        groups.splice(i, 1);
        i--;
      }
    }
    for (const g of groups) {
      out.push({
        text: tidy(g.map((w) => w.text).join(" ")),
        start: line.start + g[0].startMs / 1000 - 0.1,
        end: line.start + g[g.length - 1].endMs / 1000 + 0.3,
        line: line.id,
      });
    }
  }
  // no overlaps; a cue stays up at least ~0.9 s when there is room
  for (let i = 0; i < out.length; i++) {
    const next = out[i + 1];
    if (next) {
      out[i].end = Math.min(Math.max(out[i].end, out[i].start + 0.9), next.start - 0.04);
    }
  }
  return out;
}

export const CUES: Cue[] = phrases();

export const cueAt = (t: number) => CUES.find((c) => t >= c.start && t < c.end) ?? null;

/** For the .srt export. */
export const SRT_LINES: Caption[][] = CUES.map((c) => [
  { text: c.text, startMs: Math.round(c.start * 1000), endMs: Math.round(c.end * 1000), timestampMs: null, confidence: 1 },
]);

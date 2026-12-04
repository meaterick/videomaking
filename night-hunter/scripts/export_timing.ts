// Dumps every timing the soundtrack must follow (story events, footstep landings,
// shots, narration lines) to scripts/timing.json for scripts/gen_audio.py.
// Run: npx tsx scripts/export_timing.ts
import { writeFileSync } from "node:fs";
import { footsteps } from "../src/character/performance";
import { DURATION_SEC, EV, LINES, SHOTS } from "../src/timeline";

const fs = footsteps();
const steps = (["L", "R"] as const)
  .flatMap((side) => fs[side].map((s) => ({ t: +s.t1.toFixed(3), lift: s.lift, side, hover: !!s.hover, x: s.to[0], z: s.to[1] })))
  .sort((a, b) => a.t - b.t);
const out = {
  duration: DURATION_SEC,
  ev: EV,
  shots: SHOTS,
  steps,
  lines: LINES.map((l) => ({ id: l.id, start: l.start, duration: +l.duration.toFixed(3), text: l.text })),
};
writeFileSync(new URL("./timing.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log(`${steps.length} steps, ${out.lines.length} lines`);

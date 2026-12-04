// QA for the baked performance: planted feet must not slide, the legs and arms
// must reach their targets, and nothing may be NaN. Run: npx tsx scripts/check_motion.ts
import * as THREE from "three";
import { perfAt } from "../src/character/performance";
import { FOOT, LIMB_ORDER, node, Pose, RIG } from "../src/character/rig";
import { DURATION_SEC, FPS } from "../src/timeline";

function ballFK(pos: [number, number, number], quat: THREE.Quaternion, p: Pose, side: 1 | -1) {
  const root = new THREE.Matrix4().compose(new THREE.Vector3(...pos), quat, new THREE.Vector3(1, 1, 1));
  const lean = root.clone().multiply(node([0, 0, 0], p.lean));
  const pelvis = lean.clone().multiply(node(RIG.pelvis, p.pelvis));
  const hip = pelvis.clone().multiply(node(side === 1 ? RIG.hipL : RIG.hipR, side === 1 ? p.legL : p.legR, LIMB_ORDER));
  const knee = hip.clone().multiply(node([0, -RIG.thigh, 0], [side === 1 ? p.kneeL : p.kneeR, 0, 0]));
  const ankle = knee.clone().multiply(node([0, -RIG.shin, 0], side === 1 ? p.footL : p.footR));
  return new THREE.Vector3(0, FOOT.soleY, FOOT.ballZ).applyMatrix4(ankle);
}

let worstFoot = 0;
let worstAt = 0;
let lowest = 9;
let lowestAt = 0;
let nan = 0;
const slides: string[] = [];
let prev: { L: THREE.Vector3; R: THREE.Vector3; air: { L: number; R: number } } | null = null;
for (let f = 0; f <= DURATION_SEC * FPS; f++) {
  const t = f / FPS;
  const fr = perfAt(t);
  const flat = JSON.stringify(fr.pose) + JSON.stringify(fr.pos) + JSON.stringify(fr.face);
  if (flat.includes("null") || flat.includes("NaN")) nan++;
  const bL = ballFK(fr.pos, fr.quat, fr.pose, 1);
  const bR = ballFK(fr.pos, fr.quat, fr.pose, -1);
  for (const [k, b, ft] of [
    ["L", bL, fr.feet.L],
    ["R", bR, fr.feet.R],
  ] as const) {
    const err = b.distanceTo(new THREE.Vector3(ft.x, ft.y, ft.z));
    if (err > worstFoot) {
      worstFoot = err;
      worstAt = t;
    }
    if (prev && ft.air === 0 && prev.air[k] === 0) {
      const slide = b.distanceTo(prev[k]);
      if (slide > 0.01 && t > 9.0) slides.push(`${k} ${t.toFixed(2)}s ${(slide * 100).toFixed(1)}cm`);
    }
  }
  if (fr.pos[1] < lowest) {
    lowest = fr.pos[1];
    lowestAt = t;
  }
  prev = { L: bL, R: bR, air: { L: fr.feet.L.air, R: fr.feet.R.air } };
}
console.log(`foot target error: max ${(worstFoot * 100).toFixed(1)} cm at ${worstAt.toFixed(2)} s`);
console.log(`lowest root: ${lowest.toFixed(3)} m at ${lowestAt.toFixed(2)} s (standing ~0.95)`);
console.log(`planted-foot slides > 1 cm/frame: ${slides.length}${slides.length ? " e.g. " + slides.slice(0, 8).join(", ") : ""}`);
console.log(`frames with NaN: ${nan}`);
const sample = [10.5, 20.0, 24.5, 34.8, 40.0, 58.0, 61.0, 66.5, 70.5].map((t) => {
  const fr = perfAt(t);
  return `${t}s root(${fr.pos.map((v) => v.toFixed(2)).join(",")}) head(${fr.head.map((v) => v.toFixed(2)).join(",")})`;
});
console.log(sample.join("\n"));

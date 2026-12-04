import * as THREE from "three";
import { perfAt } from "../../src/character/performance";
import { FOOT, LIMB_ORDER, node, Pose, RIG } from "../../src/character/rig";

function ballFK(pos: [number, number, number], quat: THREE.Quaternion, p: Pose, side: 1 | -1) {
  const root = new THREE.Matrix4().compose(new THREE.Vector3(...pos), quat, new THREE.Vector3(1, 1, 1));
  const lean = root.clone().multiply(node([0, 0, 0], p.lean));
  const pelvis = lean.clone().multiply(node(RIG.pelvis, p.pelvis));
  const hip = pelvis.clone().multiply(node(side === 1 ? RIG.hipL : RIG.hipR, side === 1 ? p.legL : p.legR, LIMB_ORDER));
  const knee = hip.clone().multiply(node([0, -RIG.thigh, 0], [side === 1 ? p.kneeL : p.kneeR, 0, 0]));
  const ankle = knee.clone().multiply(node([0, -RIG.shin, 0], side === 1 ? p.footL : p.footR));
  return new THREE.Vector3(0, FOOT.soleY, FOOT.ballZ).applyMatrix4(ankle);
}
const ranges = process.argv.slice(2).map(Number);
for (let i = 0; i < ranges.length; i += 2) {
  for (let t = ranges[i]; t <= ranges[i + 1] + 1e-6; t += 1 / 30) {
    const fr = perfAt(t);
    const out: string[] = [];
    for (const [k, s] of [["L", 1], ["R", -1]] as const) {
      const ft = fr.feet[k];
      const b = ballFK(fr.pos, fr.quat, fr.pose, s);
      const e = b.distanceTo(new THREE.Vector3(ft.x, ft.y, ft.z));
      out.push(`${k} tgt(${ft.x.toFixed(2)},${ft.y.toFixed(2)},${ft.z.toFixed(2)}) air ${ft.air.toFixed(2)} err ${(e * 100).toFixed(1)} knee ${(s === 1 ? fr.pose.kneeL : fr.pose.kneeR).toFixed(2)}`);
    }
    console.log(`${t.toFixed(2)} rootY ${fr.pos[1].toFixed(3)} root(${fr.pos[0].toFixed(2)},${fr.pos[2].toFixed(2)}) lean ${fr.pose.lean.map((v) => v.toFixed(2)).join(",")} | ${out.join(" | ")}`);
  }
}

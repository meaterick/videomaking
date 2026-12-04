import * as THREE from "three";
import { perfAt } from "../../src/character/performance";
for (const a of process.argv.slice(2).map(Number)) {
  const f = perfAt(a);
  const e = new THREE.Euler().setFromQuaternion(f.quat, "YXZ");
  console.log(`${a}s pos(${f.pos.map((v) => v.toFixed(2))}) heading ${e.y.toFixed(2)} head(${f.head.map((v) => v.toFixed(2))}) fwd(${f.headFwd.map((v) => v.toFixed(2))}) handR(${f.handR.map((v) => v.toFixed(2))})`);
}

import * as THREE from "three";
import type { Cam } from "../engine/camera";
import type { V3 } from "../lib/anim";

/** World point → pixel position inside a pane (w × h), using the same camera the 3D pane renders with. */
export function project(cam: Cam, w: number, h: number, p: V3): { x: number; y: number; visible: boolean; depth: number } {
  const c = new THREE.PerspectiveCamera(cam.fov, w / h, cam.near, 80);
  c.position.set(...cam.pos);
  c.up.set(0, 1, 0);
  c.lookAt(...cam.target);
  if (cam.roll) c.rotateZ(cam.roll);
  c.updateMatrixWorld();
  c.updateProjectionMatrix();
  const v = new THREE.Vector3(...p);
  const depth = v.clone().applyMatrix4(c.matrixWorldInverse).z;
  v.project(c);
  return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: depth < -0.05 && Math.abs(v.x) < 1.25 && Math.abs(v.y) < 1.25, depth: -depth };
}

/** Screen-space size (px) of a world length at a given depth. */
export const pxPerMetre = (cam: Cam, h: number, depth: number) => h / (2 * Math.max(0.05, depth) * Math.tan((cam.fov * Math.PI) / 360));

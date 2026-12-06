import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { Toon } from "./character/Toon";
import { ActorFrame, getBaked, sampleActor } from "./engine/bake";
import { Cam, Provider } from "./engine/camera";
import { HandFn, propAt, propFocus } from "./engine/props";
import type { Timeline } from "./engine/types";
import { sceneTime } from "./engine/util";
import { Room } from "./world/Room";
import { PropView } from "./world/Props";

const UP = new THREE.Vector3(0, 1, 0);

/** Everything the renderer needs at one output time, shared by the 3D panes and the 2D overlays. */
export type Frame = {
  t: number;
  s: number;
  actors: Record<string, ActorFrame>;
  hands: HandFn;
  prov: Provider;
};

export function useFrameState(tl: Timeline, t: number): Frame {
  const baked = useMemo(() => getBaked(tl), [tl]);
  const s = sceneTime(tl.timemap, t);
  const memo = new Map<string, ActorFrame>();
  const at = (id: string, ss: number) => {
    const k = `${id}@${ss.toFixed(4)}`;
    let f = memo.get(k);
    if (!f) {
      f = sampleActor(baked.actors[id], ss);
      memo.set(k, f);
    }
    return f;
  };
  const hands: HandFn = (a, h, ss) => new THREE.Matrix4().fromArray(h === "L" ? at(a, ss).palmL : h === "R" ? at(a, ss).palmR : at(a, ss).chest);
  const prov: Provider = {
    head: (id, ss) => at(id, ss).head,
    heading: (id, ss) => at(id, ss).heading,
    gaze: (id, ss) => at(id, ss).gaze,
    prop: (id, ss) => propFocus(tl, id, ss, hands),
    isActor: (id) => !!tl.actors[id],
  };
  const actors: Record<string, ActorFrame> = {};
  for (const id of Object.keys(tl.actors)) actors[id] = at(id, s);
  return { t, s, actors, hands, prov };
}

const CameraRig: React.FC<{ cam: Cam }> = ({ cam }) => {
  const camera = useThree((st) => st.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    camera.position.set(...cam.pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(...cam.target);
    if (cam.roll) camera.rotateZ(cam.roll);
    camera.fov = cam.fov;
    camera.near = cam.near;
    camera.far = 80;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  });
  return null;
};

/** A soft light riding beside the camera so faces never go muddy (constant at the subject). */
const CameraFill: React.FC<{ cam: Cam; k: number }> = ({ cam, k }) => {
  const p = new THREE.Vector3(...cam.pos);
  const f = new THREE.Vector3(...cam.target).sub(p);
  const d = Math.max(0.3, f.length());
  f.normalize();
  const left = UP.clone().cross(f).normalize();
  const at = p.clone().addScaledVector(left, 0.3 * d).add(new THREE.Vector3(0, 0.22 * d, 0));
  return <pointLight position={at.toArray()} color="#fff4e6" intensity={k * d * d} distance={0} decay={2} />;
};

export const Scene: React.FC<{ tl: Timeline; fr: Frame; cam: Cam; ready: boolean }> = ({ tl, fr, cam, ready }) => {
  // the room the camera looks into is the one that is lit (split screens use two rooms far apart)
  let lit = tl.sets[0];
  let best = Infinity;
  for (const st of tl.sets) {
    const d = Math.hypot(cam.target[0] - st.at[0], cam.target[2] - st.at[1]);
    if (d < best) {
      best = d;
      lit = st;
    }
  }
  const fill = lit.time === "night" ? 0.5 : lit.time === "evening" ? 0.42 : 0.34;
  return (
    <>
      <CameraRig cam={cam} />
      <CameraFill cam={cam} k={fill} />
      <color attach="background" args={["#0d0f14"]} />
      {tl.sets.map((st) => (
        <Room key={st.id} set={st} lit={st.id === lit.id} />
      ))}
      {Object.values(tl.props).map((P) => (
        <PropView key={P.id} P={P} pp={propAt(tl, P.id, fr.s, fr.hands)} s={fr.s} ready={ready} />
      ))}
      {Object.values(tl.actors).map((A) => {
        const f = fr.actors[A.id];
        if (!f.visible) return null;
        return <Toon key={A.id} look={A.look} position={f.pos} quaternion={new THREE.Quaternion().setFromAxisAngle(UP, f.heading)} pose={f.pose} face={f.face} t={fr.s} />;
      })}
    </>
  );
};

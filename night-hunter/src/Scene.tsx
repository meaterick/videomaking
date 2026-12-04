import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { ShotId } from "./timeline";
import { Cam } from "./camera/shots";
import { Guy } from "./character/Guy";
import { perfAt } from "./character/performance";
import { clamp } from "./lib/anim";
import { Apartment } from "./world/Apartment";
import { Exterior } from "./world/Exterior";
import { Fridge } from "./world/Fridge";

const CameraRig: React.FC<{ cam: Cam }> = ({ cam }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    camera.position.set(...cam.pos);
    camera.up.set(...cam.up).normalize();
    camera.lookAt(...cam.target);
    camera.fov = cam.fov;
    const dist = Math.hypot(cam.pos[0] - cam.target[0], cam.pos[1] - cam.target[1], cam.pos[2] - cam.target[2]);
    camera.near = cam.shot === "exterior" ? 0.5 : clamp(dist * 0.02, 0.01, 0.1);
    camera.far = cam.shot === "exterior" ? 400 : 60;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  });
  return null;
};

// Moonlight through the balcony window (travels into the room: towards -z, slightly +x).
const MOON_DIR = new THREE.Vector3(0.32, -0.42, -0.85).normalize();

const Moonlight: React.FC<{ intensity: number }> = ({ intensity }) => {
  const light = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const l = light.current;
    if (!l) return;
    target.position.set(0, 0.8, -0.5);
    target.updateMatrixWorld();
    l.target = target;
    l.position.copy(target.position).addScaledVector(MOON_DIR, -14);
    const sc = l.shadow.camera as THREE.OrthographicCamera;
    sc.left = -5.5;
    sc.right = 5.5;
    sc.top = 4.5;
    sc.bottom = -4.5;
    sc.near = 4;
    sc.far = 28;
    sc.updateProjectionMatrix();
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.02;
  });
  return (
    <>
      <directionalLight ref={light} castShadow intensity={intensity} color="#8fa7e0" shadow-mapSize={[2048, 2048]} />
      <primitive object={target} />
    </>
  );
};

/**
 * Soft on-camera fill (like a documentary crew's dim LED): placed up and to the
 * left of the lens, scaled with the subject distance so faces never go black.
 */
/** Extra fill for shots where his face is turned away from the moon. */
const FILL: Partial<Record<ShotId, number>> = { noteFlip: 0.95, ponder: 1.15 };

const CameraFill: React.FC<{ cam: Cam; k: number }> = ({ cam, k }) => {
  const p = new THREE.Vector3(...cam.pos);
  const f = new THREE.Vector3(...cam.target).sub(p);
  const d = f.length();
  f.normalize();
  const left = new THREE.Vector3(0, 1, 0).cross(f).normalize();
  const at = p.clone().addScaledVector(left, 0.35 * d).add(new THREE.Vector3(0, 0.25 * d, 0));
  return <pointLight position={at.toArray()} color="#b9c7ea" intensity={k * d * d} distance={0} decay={2} />;
};

export const Scene: React.FC<{ t: number; cam: Cam; ready: boolean }> = ({ t, cam, ready }) => {
  const shot = cam.shot;
  if (shot === "black" || shot === "endCard") return <CameraRig cam={cam} />;
  if (shot === "exterior") {
    return (
      <>
        <CameraRig cam={cam} />
        <fogExp2 attach="fog" args={["#0a0f1f", 0.0075]} />
        <Exterior t={t} ready={ready} />
      </>
    );
  }
  const g = perfAt(t);
  const ir = shot === "irDoor";
  // infrared: the camera's own IR flood lights the scene; animals' (and his) eyes shine back
  const face = ir ? { ...g.face, glow: 1 } : g.face;
  return (
    <>
      <CameraRig cam={cam} />
      <Moonlight intensity={ir ? 0.12 : 1.35} />
      <hemisphereLight args={["#3a4a78", "#0c0b10", ir ? 0.05 : 0.5]} />
      {!ir && <CameraFill cam={cam} k={FILL[shot] ?? 0.3} />}
      {/* a little light on the brick for its close-up */}
      {shot === "legoInsert" && <pointLight position={[0.28, 0.32, -1.2]} color="#b4c4ec" intensity={0.35} distance={1.4} decay={2} />}
      {/* sodium street-light glow from below the balcony, warming the ceiling and curtains */}
      <pointLight position={[-1.6, 0.4, 3.8]} color="#ff9a4a" intensity={ir ? 0 : 2.2} distance={9} decay={2} />
      {ir && <pointLight position={[cam.pos[0], cam.pos[1] + 0.05, cam.pos[2]]} color="#ffffff" intensity={4} distance={0} decay={2} />}
      <Apartment t={t} ready={ready} />
      <Fridge t={t} ready={ready} />
      {shot !== "noteEnd" && <Guy position={g.pos} quaternion={g.quat} pose={g.pose} face={face} t={t} extras={g.extras} />}
    </>
  );
};

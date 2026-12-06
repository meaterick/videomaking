import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { SetInstance } from "../engine/types";
import { SETS } from "./sets";
import { floorTex, viewTex, wallTex } from "./tex";

// A cutaway room: floor, four inward-facing walls (invisible from outside, so
// a camera can stand behind any wall), window and door openings, lights.

const std = (color: string, roughness = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });

type Rect = [number, number, number, number]; // x0, x1, y0, y1
function wallPieces(len: number, h: number, holes: { c: number; w: number; y0: number; y1: number }[]): Rect[] {
  const out: Rect[] = [];
  const hs = holes.slice().sort((a, b) => a.c - b.c);
  let x = -len / 2;
  for (const o of hs) {
    const a = o.c - o.w / 2;
    const b = o.c + o.w / 2;
    if (a > x) out.push([x, a, 0, h]);
    if (o.y0 > 0) out.push([a, b, 0, o.y0]);
    if (o.y1 < h) out.push([a, b, o.y1, h]);
    x = b;
  }
  if (x < len / 2) out.push([x, len / 2, 0, h]);
  return out;
}

const TIME_LIGHT = {
  day: { sky: "#eef4ff", ground: "#a08d72", hemi: 1.15, sun: "#fff2df", sunI: 2.3, lamp: "#fff1d6", lampI: 0, amb: 0.25 },
  evening: { sky: "#ffd7b5", ground: "#6d5a48", hemi: 0.8, sun: "#ffb070", sunI: 1.9, lamp: "#ffd08f", lampI: 4.5, amb: 0.2 },
  night: { sky: "#8492c9", ground: "#2a2430", hemi: 0.42, sun: "#a9bbff", sunI: 0.55, lamp: "#ffd49c", lampI: 9, amb: 0.12 },
} as const;

const Sun: React.FC<{ center: THREE.Vector3; color: string; intensity: number; half: number }> = ({ center, color, intensity, half }) => {
  const ref = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const l = ref.current;
    if (!l) return;
    target.position.copy(center);
    target.updateMatrixWorld();
    l.target = target;
    l.position.copy(center).add(new THREE.Vector3(2.6, 7.5, 5.2));
    const sc = l.shadow.camera as THREE.OrthographicCamera;
    sc.left = -half;
    sc.right = half;
    sc.top = half;
    sc.bottom = -half;
    sc.near = 1;
    sc.far = 25;
    sc.updateProjectionMatrix();
    l.shadow.bias = -0.0005;
    l.shadow.normalBias = 0.025;
    l.shadow.radius = 3;
  });
  return (
    <>
      <directionalLight ref={ref} castShadow intensity={intensity} color={color} shadow-mapSize={[2048, 2048]} />
      <primitive object={target} />
    </>
  );
};

export const Room: React.FC<{ set: SetInstance; lit?: boolean }> = ({ set, lit = true }) => {
  const pr = SETS[set.preset];
  const L = TIME_LIGHT[set.time];
  const wallColor = set.wall ?? pr.wall;
  const floorColor = set.floor ?? pr.floor;
  const [ox, oz] = set.at;
  const mats = useMemo(() => {
    const room = pr.room ?? { w: 14, d: 14, h: 4 };
    return {
      floor: std("#ffffff", pr.floorKind === "tile" ? 0.45 : pr.floorKind === "carpet" ? 0.95 : 0.62, { map: floorTex(pr.floorKind, floorColor, room.w, room.d) }),
      wall: std("#ffffff", 0.92, { map: wallTex(wallColor) }),
      trim: std("#f7f3ec", 0.6),
      frame: std("#f3efe8", 0.5),
      dark: std("#3b3631", 0.7),
      view: new THREE.MeshBasicMaterial({ map: viewTex(pr.view, set.time), toneMapped: false }),
      beyond: (c: string) => std(c, 0.9),
      studio: std(wallColor, 0.95),
    };
  }, [pr, floorColor, wallColor, set.time]);

  const half = pr.room ? Math.max(pr.room.w, pr.room.d) / 2 + 1 : 7;
  const center = new THREE.Vector3(ox, 0.8, oz);

  if (!pr.room) {
    // studio: a seamless coloured sweep
    return (
      <group position={[ox, 0, oz]}>
        {lit && <hemisphereLight args={["#ffffff", "#c9b88f", 1.2]} />}
        {lit && <Sun center={center} color="#fff6ea" intensity={2.2} half={half} />}
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={mats.studio}>
          <planeGeometry args={[30, 30]} />
        </mesh>
        <mesh position={[0, 6, -4.5]} receiveShadow material={mats.studio}>
          <planeGeometry args={[30, 12]} />
        </mesh>
        <mesh position={[0, 0, -4.5]} rotation={[0, 0, 0]} receiveShadow material={mats.studio}>
          <cylinderGeometry args={[1.2, 1.2, 30, 24, 1, true, Math.PI, Math.PI / 2]} />
        </mesh>
      </group>
    );
  }

  const { w, d, h } = pr.room;
  type Hole = { c: number; w: number; y0: number; y1: number; kind: "window" | "door"; beyond?: string };
  const holes: Record<"back" | "front" | "left" | "right", Hole[]> = { back: [], front: [], left: [], right: [] };
  for (const o of pr.windows) holes[o.wall].push({ c: o.c, w: o.w, y0: o.y, y1: o.y + o.h, kind: "window" });
  for (const o of pr.doors) holes[o.wall].push({ c: o.c, w: o.w, y0: 0, y1: 2.08, kind: "door", beyond: o.beyond });

  // wall frames: position + rotation; `lx` maps the opening centre to wall-local x
  const walls = [
    { side: "back" as const, pos: [0, 0, -d / 2] as const, rot: 0, len: w, lx: (c: number) => c },
    { side: "front" as const, pos: [0, 0, d / 2] as const, rot: Math.PI, len: w, lx: (c: number) => -c },
    { side: "left" as const, pos: [-w / 2, 0, 0] as const, rot: Math.PI / 2, len: d, lx: (c: number) => -c },
    { side: "right" as const, pos: [w / 2, 0, 0] as const, rot: -Math.PI / 2, len: d, lx: (c: number) => c },
  ];
  const lampY = h - 0.12;
  return (
    <group position={[ox, 0, oz]}>
      {lit && <hemisphereLight args={[L.sky, L.ground, L.hemi]} />}
      {lit && <ambientLight intensity={L.amb} />}
      {lit && <Sun center={center} color={L.sun} intensity={L.sunI} half={half} />}
      {pr.lamps.map(([x, z], i) => (
        <group key={i} position={[x, lampY, z]}>
          {lit && L.lampI > 0 && <pointLight color={L.lamp} intensity={L.lampI} distance={7} decay={1.6} position={[0, -0.25, 0]} />}
          {set.preset === "office" ? (
            <mesh material={std("#ffffff", 0.3, { emissive: "#f4f7ff", emissiveIntensity: 1.2 })}>
              <boxGeometry args={[1.2, 0.04, 0.3]} />
            </mesh>
          ) : (
            <>
              <mesh position={[0, -0.18, 0]} material={std(L.lamp, 0.4, { emissive: L.lamp, emissiveIntensity: L.lampI > 0 ? 1.6 : 0.2 })}>
                <sphereGeometry args={[0.09, 16, 12]} />
              </mesh>
              <mesh position={[0, -0.12, 0]} material={mats.frame}>
                <coneGeometry args={[0.22, 0.16, 20, 1, true]} />
              </mesh>
            </>
          )}
        </group>
      ))}
      {/* floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={mats.floor}>
        <planeGeometry args={[w, d]} />
      </mesh>
      {walls.map((wl) => {
        const hs = holes[wl.side].map((o) => ({ ...o, c: wl.lx(o.c) }));
        return (
          <group key={wl.side} position={[wl.pos[0], 0, wl.pos[2]]} rotation={[0, wl.rot, 0]}>
            {wallPieces(wl.len, h, hs).map(([x0, x1, y0, y1], i) => (
              <mesh key={i} position={[(x0 + x1) / 2, (y0 + y1) / 2, 0]} receiveShadow castShadow material={mats.wall}>
                <planeGeometry args={[x1 - x0, y1 - y0]} />
              </mesh>
            ))}
            {/* skirting board (front faces into the room only) */}
            {wallPieces(wl.len, 0.09, hs.filter((o) => o.kind === "door").map((o) => ({ ...o, y0: 0, y1: 0.09 }))).map(([x0, x1], i) => (
              <mesh key={`b${i}`} position={[(x0 + x1) / 2, 0.045, 0.012]} material={mats.trim} receiveShadow>
                <boxGeometry args={[x1 - x0, 0.09, 0.024]} />
              </mesh>
            ))}
            {hs.map((o, i) =>
              o.kind === "window" ? (
                <group key={`o${i}`} position={[o.c, (o.y0 + o.y1) / 2, 0]}>
                  {/* frame + mullions */}
                  {[
                    [0, (o.y1 - o.y0) / 2, o.w + 0.1, 0.06],
                    [0, -(o.y1 - o.y0) / 2, o.w + 0.16, 0.08],
                    [0, 0, o.w, 0.04],
                  ].map(([x, y, sw, sh], k) => (
                    <mesh key={k} position={[x, y, 0.02]} material={mats.frame}>
                      <boxGeometry args={[sw, sh, 0.07]} />
                    </mesh>
                  ))}
                  {[-o.w / 2, 0, o.w / 2].map((x, k) => (
                    <mesh key={`v${k}`} position={[x, 0, 0.02]} material={mats.frame}>
                      <boxGeometry args={[k === 1 ? 0.04 : 0.06, o.y1 - o.y0 + 0.06, 0.07]} />
                    </mesh>
                  ))}
                  <mesh position={[0, 0, -0.9]} material={mats.view}>
                    <planeGeometry args={[o.w * 2.2, (o.y1 - o.y0) * 2.0]} />
                  </mesh>
                </group>
              ) : (
                <group key={`o${i}`} position={[o.c, 0, 0]}>
                  {[
                    [-o.w / 2 - 0.04, 1.04, 0.08, 2.08],
                    [o.w / 2 + 0.04, 1.04, 0.08, 2.08],
                    [0, 2.12, o.w + 0.16, 0.08],
                  ].map(([x, y, sw, sh], k) => (
                    <mesh key={k} position={[x, y, 0.015]} material={mats.frame} castShadow>
                      <boxGeometry args={[sw, sh, 0.1]} />
                    </mesh>
                  ))}
                  {/* what lies beyond: a corridor wall and floor */}
                  <mesh position={[0, 1.2, -1.6]} material={mats.beyond(o.beyond ?? "#9a9184")}>
                    <planeGeometry args={[o.w + 2.2, 2.6]} />
                  </mesh>
                  <mesh position={[0, 0.001, -0.8]} rotation={[-Math.PI / 2, 0, 0]} material={mats.beyond("#8d8273")} receiveShadow>
                    <planeGeometry args={[o.w + 2.2, 1.6]} />
                  </mesh>
                  {[-1, 1].map((sd) => (
                    <mesh key={sd} position={[sd * (o.w / 2 + 1.1), 1.2, -0.8]} rotation={[0, (-sd * Math.PI) / 2, 0]} material={mats.beyond(o.beyond ?? "#9a9184")}>
                      <planeGeometry args={[1.6, 2.6]} />
                    </mesh>
                  ))}
                </group>
              ),
            )}
          </group>
        );
      })}
    </group>
  );
};

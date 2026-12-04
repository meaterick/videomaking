import { useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { bedDoorAngle } from "../character/performance";
import { rng, smoothstep, V3 } from "../lib/anim";
import { EV } from "../timeline";
import { BACK, BEDROOM_DOOR, COFFEE, COUNTER, LEGO, PLANT, ROOM, RUG, SOFA, TV_UNIT } from "./layout";
import { clockFace, fabric, familyPhoto, labelTexture, rugTexture, skylineTexture, tiles, wallpaper, woodFloor } from "./textures";

// =============================================================================
// Materials & geometry (module level: created once)
// =============================================================================
const std = (color: string, roughness = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });

export const AM = {
  floor: new THREE.MeshStandardMaterial({ map: woodFloor, roughness: 0.5 }),
  wall: new THREE.MeshStandardMaterial({ map: wallpaper, roughness: 0.95 }),
  ceiling: std("#e6e2da", 1, { emissive: new THREE.Color("#0b0f1a") }),
  trim: std("#f1eee7", 0.55),
  door: std("#dcd2c0", 0.6),
  darkWood: std("#5a4231", 0.55),
  walnut: std("#7a5638", 0.5),
  tv: std("#0d0e11", 0.3, { metalness: 0.4 }),
  screen: std("#050608", 0.06, { metalness: 0.7 }),
  sofa: new THREE.MeshStandardMaterial({ map: fabric, roughness: 0.95 }),
  rug: new THREE.MeshStandardMaterial({ map: rugTexture, roughness: 1 }),
  counter: std("#e8e5df", 0.3),
  cabinet: std("#f2f0eb", 0.5),
  gap: std("#9d9a94", 0.8),
  steel: std("#b7bcc2", 0.28, { metalness: 0.85 }),
  black: std("#121316", 0.35),
  glass: new THREE.MeshStandardMaterial({ color: "#a9bcdc", roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.08, depthWrite: false }),
  frame: std("#dedcd6", 0.45),
  curtain: std("#cfc5b4", 0.95, { side: THREE.DoubleSide }),
  pot: std("#b8714b", 0.75),
  soil: std("#33261b", 1),
  leaf: std("#2c6337", 0.6, { side: THREE.DoubleSide }),
  stem: std("#4d7a3a", 0.7),
  red: new THREE.MeshBasicMaterial({ color: "#ff2b2b" }),
  lego: std("#d52a1e", 0.32),
  legoBlue: std("#1d58c9", 0.32),
  legoYellow: std("#efbe1a", 0.32),
  toyCar: std("#2fa65a", 0.4),
  duvet: std("#c7d1e4", 0.95),
  sheet: std("#eeece6", 0.9),
  hair: std("#211915", 0.8),
  skin: std("#f0c09a", 0.6),
  lamp: new THREE.MeshBasicMaterial({ color: "#ffd38a" }),
  skyline: new THREE.MeshBasicMaterial({ map: skylineTexture, fog: false }),
  balcony: std("#8d8b88", 0.9),
  tile: new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.4 }),
  photo: new THREE.MeshStandardMaterial({ map: familyPhoto, roughness: 0.4 }),
  clock: new THREE.MeshStandardMaterial({ map: clockFace, roughness: 0.5 }),
  hand: std("#222222", 0.5),
  plastic: std("#f4f4f2", 0.4),
  ac: std("#f6f6f4", 0.45),
  book: std("#e05a47", 0.7),
};

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 28);
const SPH = new THREE.SphereGeometry(1, 28, 18);
const rounded = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 3, r);

type BP = { p: V3; s: V3; m: THREE.Material; r?: V3; cast?: boolean; recv?: boolean; g?: THREE.BufferGeometry };
/** Box (or any unit geometry) from centre + size. */
export const B: React.FC<BP> = ({ p, s, m, r = [0, 0, 0], cast = true, recv = true, g = BOX }) => (
  <mesh geometry={g} position={p} rotation={r} scale={s} material={m} castShadow={cast} receiveShadow={recv} />
);
/** Box from min/max corners. */
const BB: React.FC<{ a: V3; b: V3; m: THREE.Material; cast?: boolean; recv?: boolean }> = ({ a, b, m, cast, recv }) => (
  <B p={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]} s={[Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])]} m={m} cast={cast} recv={recv} />
);

/** A drape with soft folds. */
const curtainGeo = (() => {
  const g = new THREE.PlaneGeometry(0.5, 2.28, 40, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.04 * Math.sin((pos.getX(i) / 0.5) * Math.PI * 7));
  g.computeVertexNormals();
  return g;
})();

/** Monstera-ish leaf, base at the origin, pointing up +y, slightly cupped. */
const leafGeo = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.16, 0.04, 0.2, 0.3, 0.0, 0.42);
  s.bezierCurveTo(-0.2, 0.3, -0.16, 0.04, 0, 0);
  const g = new THREE.ShapeGeometry(s, 10);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, 0.35 * x * x - 0.12 * y * y);
  }
  g.computeVertexNormals();
  return g;
})();

const legoGeo = (() => {
  // a 2x4 brick (enlarged a little so it reads on screen): body + 8 studs
  const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(0.084, 0.026, 0.042).translate(0, 0.013, 0)];
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 2; j++) parts.push(new THREE.CylinderGeometry(0.0062, 0.0062, 0.006, 16).translate(-0.0315 + i * 0.021, 0.029, -0.0105 + j * 0.021));
  return mergeGeos(parts);
})();

function mergeGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // tiny merge (positions + normals + uvs, all non-indexed)
  const flat = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const count = flat.reduce((n, g) => n + g.attributes.position.count, 0);
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let o = 0;
  for (const g of flat) {
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    uv.set(g.attributes.uv.array as Float32Array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return out;
}

const POT = new THREE.CylinderGeometry(1, 0.8, 1, 28);
const KETTLE = new THREE.CylinderGeometry(0.8, 1, 1, 24);
const BOWL = new THREE.CylinderGeometry(1, 0.6, 1, 24);
const PUFF = rounded(1, 1, 1, 0.3);
const AC_BODY = rounded(0.36, 1.75, 0.3, 0.06);
const SOFA_SEAT = rounded(0.98, 0.15, 0.72, 0.05);
const SOFA_BACK = rounded(0.98, 0.42, 0.16, 0.06);
const DUVET = rounded(1.72, 0.14, 1.6, 0.06);
const PILLOW = rounded(0.55, 0.12, 0.32, 0.05);

const W = { x0: ROOM.x0, x1: ROOM.x1, z0: ROOM.z0, z1: ROOM.z1, h: ROOM.h, t: 0.12 };
const WINDOW = { x0: -4.2, x1: 0.9, y0: 0.3, y1: 2.15 };

// =============================================================================
// Pieces
// =============================================================================
const Shell: React.FC = () => {
  const floorGeo = useMemo(() => new THREE.PlaneGeometry(W.x1 - W.x0, W.z1 - W.z0), []);
  const wallM = AM.wall;
  const { x0: dx0, x1: dx1, h: dh } = BEDROOM_DOOR;
  return (
    <group>
      {/* floor & ceiling */}
      <mesh geometry={floorGeo} material={AM.floor} rotation={[-Math.PI / 2, 0, 0]} position={[(W.x0 + W.x1) / 2, 0, (W.z0 + W.z1) / 2]} receiveShadow />
      <mesh geometry={floorGeo} material={AM.ceiling} rotation={[Math.PI / 2, 0, 0]} position={[(W.x0 + W.x1) / 2, W.h, (W.z0 + W.z1) / 2]} />
      {/* back wall with the bedroom doorway */}
      <BB a={[W.x0, 0, BACK - W.t]} b={[dx0, W.h, BACK]} m={wallM} />
      <BB a={[dx0, dh, BACK - W.t]} b={[dx1, W.h, BACK]} m={wallM} />
      <BB a={[dx1, 0, BACK - W.t]} b={[W.x1, W.h, BACK]} m={wallM} />
      {/* door casing */}
      <BB a={[dx0 - 0.07, 0, BACK - 0.005]} b={[dx0, dh + 0.07, BACK + 0.015]} m={AM.trim} />
      <BB a={[dx1, 0, BACK - 0.005]} b={[dx1 + 0.07, dh + 0.07, BACK + 0.015]} m={AM.trim} />
      <BB a={[dx0 - 0.07, dh, BACK - 0.005]} b={[dx1 + 0.07, dh + 0.07, BACK + 0.015]} m={AM.trim} />
      {/* side walls */}
      <BB a={[W.x0 - W.t, 0, W.z0]} b={[W.x0, W.h, W.z1]} m={wallM} />
      <BB a={[W.x1, 0, W.z0]} b={[W.x1 + W.t, W.h, W.z1]} m={wallM} />
      {/* front wall around the balcony window (lets the moonlight through) */}
      <BB a={[W.x0, 0, W.z1]} b={[WINDOW.x0, W.h, W.z1 + W.t]} m={wallM} cast={false} />
      <BB a={[WINDOW.x1, 0, W.z1]} b={[W.x1, W.h, W.z1 + W.t]} m={wallM} cast={false} />
      <BB a={[WINDOW.x0, 0, W.z1]} b={[WINDOW.x1, WINDOW.y0, W.z1 + W.t]} m={wallM} cast={false} />
      <BB a={[WINDOW.x0, WINDOW.y1, W.z1]} b={[WINDOW.x1, W.h, W.z1 + W.t]} m={wallM} cast={false} />
      {/* skirting boards */}
      <BB a={[dx1 + 0.07, 0, BACK]} b={[W.x1, 0.07, BACK + 0.012]} m={AM.trim} cast={false} />
      <BB a={[W.x0, 0, BACK]} b={[dx0 - 0.07, 0.07, BACK + 0.012]} m={AM.trim} cast={false} />
      <BB a={[W.x0, 0, W.z0]} b={[W.x0 + 0.012, 0.07, W.z1]} m={AM.trim} cast={false} />
      <BB a={[W.x1 - 0.012, 0, W.z0]} b={[W.x1, 0.07, W.z1]} m={AM.trim} cast={false} />
      {/* light switch by the bedroom door */}
      <B p={[dx1 + 0.22, 1.22, BACK + 0.01]} s={[0.08, 0.12, 0.015]} m={AM.plastic} cast={false} />
    </group>
  );
};

const BalconyWindow: React.FC = () => {
  const mullX = [0, 1, 2, 3, 4].map((i) => WINDOW.x0 + ((WINDOW.x1 - WINDOW.x0) * i) / 4);
  const zc = W.z1 + 0.03;
  return (
    <group>
      {mullX.map((x, i) => (
        <B key={i} p={[x, (WINDOW.y0 + WINDOW.y1) / 2, zc]} s={[0.055, WINDOW.y1 - WINDOW.y0, 0.08]} m={AM.frame} />
      ))}
      <B p={[(WINDOW.x0 + WINDOW.x1) / 2, WINDOW.y1, zc]} s={[WINDOW.x1 - WINDOW.x0, 0.06, 0.08]} m={AM.frame} />
      <B p={[(WINDOW.x0 + WINDOW.x1) / 2, WINDOW.y0, zc]} s={[WINDOW.x1 - WINDOW.x0, 0.06, 0.1]} m={AM.frame} />
      <mesh position={[(WINDOW.x0 + WINDOW.x1) / 2, (WINDOW.y0 + WINDOW.y1) / 2, zc]} scale={[WINDOW.x1 - WINDOW.x0, WINDOW.y1 - WINDOW.y0, 1]} material={AM.glass}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      {/* drapes, pulled to the sides */}
      {[WINDOW.x0 + 0.25, WINDOW.x0 + 0.62, WINDOW.x1 - 0.25].map((x, i) => (
        <mesh key={i} geometry={curtainGeo} material={AM.curtain} position={[x, 1.2, W.z1 - 0.14]} castShadow receiveShadow />
      ))}
      <B p={[(WINDOW.x0 + WINDOW.x1) / 2, 2.33, W.z1 - 0.14]} s={[WINDOW.x1 - WINDOW.x0 + 0.3, 0.05, 0.12]} m={AM.trim} cast={false} />
      {/* balcony: tiled floor, parapet with a rail, a laundry rack, the city beyond */}
      <BB a={[WINDOW.x0 - 0.4, -0.06, W.z1 + W.t]} b={[WINDOW.x1 + 0.4, -0.01, W.z1 + 1.45]} m={AM.balcony} />
      <BB a={[WINDOW.x0 - 0.4, -0.01, W.z1 + 1.4]} b={[WINDOW.x1 + 0.4, 0.95, W.z1 + 1.5]} m={AM.balcony} />
      <BB a={[WINDOW.x0 - 0.4, 1.05, W.z1 + 1.42]} b={[WINDOW.x1 + 0.4, 1.09, W.z1 + 1.48]} m={AM.steel} />
      {[-3.6, -3.0, -2.4].map((x, i) => (
        <B key={i} p={[x, 0.75, W.z1 + 0.75]} s={[0.02, 1.5, 0.02]} m={AM.steel} />
      ))}
      <B p={[-3.0, 1.48, W.z1 + 0.75]} s={[1.3, 0.02, 0.5]} m={AM.steel} />
      <B p={[-3.3, 1.2, W.z1 + 0.7]} s={[0.36, 0.5, 0.01]} m={AM.sheet} />
      <B p={[-2.75, 1.25, W.z1 + 0.8]} s={[0.3, 0.42, 0.01]} m={AM.duvet} />
      <mesh position={[-1.6, 1.0, 18]} scale={[52, 26, 1]} rotation={[0, Math.PI, 0]} material={AM.skyline}>
        <planeGeometry args={[1, 1]} />
      </mesh>
    </group>
  );
};

const LivingRoom: React.FC<{ t: number }> = ({ t }) => {
  const tvz = BACK + 0.08;
  const tvx = (TV_UNIT.x0 + TV_UNIT.x1) / 2;
  // wall clock: 2:07 and a ticking second hand
  const sec = (Math.floor(t) % 60) / 60;
  const minute = (7 + t / 60) / 60;
  const hour = (2 + minute) / 12;
  const sofaZ0 = SOFA.z - 0.4;
  const plant = useMemo(() => {
    const r = rng(42);
    // keep the leaves out of the hidden camera's line of sight (it looks along azimuth ~2.5 rad)
    const az = [0.0, 0.7, 1.35, 3.35, 3.95, 4.6, 5.2, 5.85, 1.75, 3.0];
    return az.map((a, i) => ({ a, h: 0.7 + r() * (i > 7 ? 0.25 : 0.85), rad: 0.08 + r() * 0.2, tilt: 0.55 + r() * 0.75, spin: (r() - 0.5) * 0.6 }));
  }, []);
  return (
    <group>
      {/* rug, sofa, coffee table */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(RUG.x0 + RUG.x1) / 2, 0.006, (RUG.z0 + RUG.z1) / 2]} scale={[RUG.x1 - RUG.x0, RUG.z1 - RUG.z0, 1]} material={AM.rug} receiveShadow>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <group>
        <BB a={[SOFA.x0, 0.08, sofaZ0]} b={[SOFA.x1, 0.42, SOFA.z + 0.4]} m={AM.sofa} />
        <BB a={[SOFA.x0, 0.42, SOFA.z + 0.2]} b={[SOFA.x1, 0.88, SOFA.z + 0.42]} m={AM.sofa} />
        <BB a={[SOFA.x0 - 0.02, 0.08, sofaZ0 - 0.02]} b={[SOFA.x0 + 0.18, 0.62, SOFA.z + 0.42]} m={AM.sofa} />
        <BB a={[SOFA.x1 - 0.18, 0.08, sofaZ0 - 0.02]} b={[SOFA.x1 + 0.02, 0.62, SOFA.z + 0.42]} m={AM.sofa} />
        {[-1, 1].map((k) => (
          <group key={k}>
            <mesh geometry={SOFA_SEAT} material={AM.sofa} position={[(SOFA.x0 + SOFA.x1) / 2 + k * 0.5, 0.49, SOFA.z - 0.05]} castShadow receiveShadow />
            <mesh geometry={SOFA_BACK} material={AM.sofa} position={[(SOFA.x0 + SOFA.x1) / 2 + k * 0.5, 0.74, SOFA.z + 0.13]} rotation={[-0.15, 0, 0]} castShadow receiveShadow />
          </group>
        ))}
        <B p={[SOFA.x0 + 0.42, 0.68, SOFA.z + 0.02]} s={[0.36, 0.32, 0.12]} r={[-0.3, 0.25, 0.1]} m={AM.book} g={PUFF} />
        {[SOFA.x0 + 0.08, SOFA.x1 - 0.08].flatMap((x) => [sofaZ0 + 0.05, SOFA.z + 0.35].map((z) => <B key={`${x}${z}`} p={[x, 0.04, z]} s={[0.03, 0.08, 0.03]} m={AM.darkWood} g={CYL} />))}
      </group>
      <group>
        <BB a={[COFFEE.x0, 0.34, COFFEE.z0]} b={[COFFEE.x1, 0.38, COFFEE.z1]} m={AM.walnut} />
        {[COFFEE.x0 + 0.06, COFFEE.x1 - 0.06].flatMap((x) => [COFFEE.z0 + 0.06, COFFEE.z1 - 0.06].map((z) => <B key={`${x}${z}`} p={[x, 0.17, z]} s={[0.025, 0.34, 0.025]} m={AM.walnut} g={CYL} />))}
        <B p={[COFFEE.x0 + 0.3, 0.39, COFFEE.z0 + 0.25]} s={[0.05, 0.016, 0.17]} r={[0, 0.4, 0]} m={AM.black} />
        <B p={[COFFEE.x1 - 0.32, 0.395, COFFEE.z0 + 0.3]} s={[0.24, 0.025, 0.3]} r={[0, -0.2, 0]} m={AM.book} />
      </group>
      {/* TV wall */}
      <BB a={[TV_UNIT.x0, 0.06, BACK]} b={[TV_UNIT.x1, TV_UNIT.h, BACK + TV_UNIT.d]} m={AM.walnut} />
      <BB a={[TV_UNIT.x0 + 0.02, 0.0, BACK]} b={[TV_UNIT.x1 - 0.02, 0.06, BACK + TV_UNIT.d - 0.04]} m={AM.black} />
      {[-0.5, 0.5].map((k) => (
        <B key={k} p={[tvx + k * 1.0, 0.24, BACK + TV_UNIT.d + 0.002]} s={[0.004, 0.3, 0.004]} m={AM.gap} cast={false} />
      ))}
      <B p={[tvx, 0.47, tvz]} s={[0.4, 0.04, 0.16]} m={AM.tv} />
      <B p={[tvx, 0.88, tvz]} s={[1.46, 0.84, 0.045]} m={AM.tv} />
      <B p={[tvx, 0.885, tvz + 0.024]} s={[1.42, 0.8, 0.002]} m={AM.screen} cast={false} />
      <B p={[tvx + 0.62, 0.475, tvz + 0.03]} s={[0.008, 0.008, 0.004]} m={AM.red} cast={false} />
      {/* wall clock above the TV */}
      <group position={[tvx, 1.85, BACK + 0.02]}>
        <B p={[0, 0, 0]} s={[0.19, 0.03, 0.19]} r={[Math.PI / 2, 0, 0]} m={AM.walnut} g={CYL} />
        <mesh position={[0, 0, 0.016]} material={AM.clock}>
          <circleGeometry args={[0.17, 48]} />
        </mesh>
        <group position={[0, 0, 0.02]}>
          <B p={[0, 0, 0]} s={[0.012, 0.012, 0.01]} m={AM.hand} cast={false} />
          <group rotation={[0, 0, -hour * Math.PI * 2]}>
            <B p={[0, 0.045, 0]} s={[0.012, 0.09, 0.004]} m={AM.hand} cast={false} />
          </group>
          <group rotation={[0, 0, -minute * Math.PI * 2]}>
            <B p={[0, 0.065, 0.002]} s={[0.008, 0.13, 0.004]} m={AM.hand} cast={false} />
          </group>
          <group rotation={[0, 0, -sec * Math.PI * 2]}>
            <B p={[0, 0.05, 0.005]} s={[0.003, 0.15, 0.002]} m={AM.red} cast={false} />
          </group>
        </group>
      </group>
      {/* family photos */}
      <group position={[-0.05, 1.55, BACK + 0.02]}>
        <B p={[0, 0, 0]} s={[0.5, 0.39, 0.025]} m={AM.walnut} />
        <mesh position={[0, 0, 0.014]} material={AM.photo}>
          <planeGeometry args={[0.44, 0.33]} />
        </mesh>
      </group>
      <group position={[0.42, 1.36, BACK + 0.02]} rotation={[0, 0, 0.02]}>
        <B p={[0, 0, 0]} s={[0.22, 0.28, 0.02]} m={AM.frame} />
        <mesh position={[0, 0, 0.011]} material={AM.photo}>
          <planeGeometry args={[0.18, 0.24]} />
        </mesh>
      </group>
      {/* stand air conditioner in the corner */}
      <group position={[-4.32, 0, 2.48]}>
        <mesh geometry={AC_BODY} material={AM.ac} position={[0, 0.875, 0]} castShadow receiveShadow />
        <B p={[0.0, 1.35, 0.152]} s={[0.26, 0.3, 0.01]} m={AM.black} cast={false} />
        <B p={[0.0, 0.5, 0.152]} s={[0.26, 0.5, 0.01]} m={AM.gap} cast={false} />
      </group>
      {/* the plant (and the documentary crew's hiding place) */}
      <group position={PLANT}>
        <B p={[0, 0.19, 0]} s={[0.2, 0.38, 0.2]} m={AM.pot} g={POT} />
        <B p={[0, 0.37, 0]} s={[0.185, 0.02, 0.185]} m={AM.soil} g={CYL} />
        {plant.map((l, i) => {
          const base: V3 = [Math.sin(l.a) * l.rad, l.h, Math.cos(l.a) * l.rad];
          const len = Math.hypot(base[0], base[1] - 0.36, base[2]);
          const pitch = Math.acos((base[1] - 0.36) / len);
          return (
            <group key={i}>
              <group position={[base[0] / 2, (base[1] + 0.36) / 2, base[2] / 2]} rotation={[pitch, l.a, 0, "YXZ"]}>
                <B p={[0, 0, 0]} s={[0.008, len, 0.008]} m={AM.stem} g={CYL} />
              </group>
              <group position={base} rotation={[l.tilt, l.a, l.spin, "YXZ"]}>
                <mesh geometry={leafGeo} material={AM.leaf} castShadow receiveShadow />
              </group>
            </group>
          );
        })}
      </group>
      {/* the kid's toys: one of them is about to make history */}
      <mesh geometry={legoGeo} material={AM.lego} position={[LEGO[0], 0, LEGO[2]]} rotation={[0, 0.35, 0]} castShadow receiveShadow />
      <mesh geometry={legoGeo} material={AM.legoBlue} position={[-0.62, 0, -1.08]} rotation={[0, -0.9, 0]} castShadow receiveShadow />
      <mesh geometry={legoGeo} material={AM.legoYellow} position={[0.52, 0, -0.86]} rotation={[0, 1.2, 0]} castShadow receiveShadow />
      <mesh geometry={legoGeo} material={AM.lego} position={[-0.75, 0.026, -1.02]} rotation={[0, 0.5, 0]} castShadow receiveShadow />
      <group position={[-1.05, 0, -0.55]} rotation={[0, 0.8, 0]}>
        <B p={[0, 0.045, 0]} s={[0.16, 0.05, 0.08]} m={AM.toyCar} />
        <B p={[-0.01, 0.08, 0]} s={[0.08, 0.04, 0.07]} m={AM.toyCar} />
        {[-0.05, 0.05].flatMap((x) => [-0.042, 0.042].map((z) => <B key={`${x}${z}`} p={[x, 0.02, z]} s={[0.02, 0.008, 0.02]} r={[Math.PI / 2, 0, 0]} m={AM.black} g={CYL} />))}
      </group>
      <B p={[-0.25, 0.008, -0.75]} s={[0.22, 0.016, 0.28]} r={[0, 0.3, 0]} m={AM.book} />
    </group>
  );
};

const Kitchen: React.FC<{ ready: boolean }> = ({ ready }) => {
  const { x0, x1, d, h } = COUNTER;
  const front = BACK + d;
  const doorsX = [x0, x0 + 0.49, x0 + 0.98, x0 + 1.47, x1];
  const clockTex = useMemo(
    () =>
      labelTexture(ready, 128, 48, (g) => {
        g.fillStyle = "#04140a";
        g.fillRect(0, 0, 128, 48);
        g.fillStyle = "#57ff98";
        g.font = "bold 34px monospace";
        g.textAlign = "center";
        g.fillText("02:07", 64, 36);
      }),
    [ready],
  );
  const clockMat = useMemo(() => new THREE.MeshBasicMaterial({ map: clockTex, toneMapped: false }), [clockTex]);
  return (
    <group>
      {/* base cabinets + worktop */}
      <BB a={[x0, 0, BACK]} b={[x1, 0.1, front - 0.05]} m={AM.black} />
      <BB a={[x0, 0.1, BACK]} b={[x1, h - 0.04, front]} m={AM.cabinet} />
      <BB a={[x0 - 0.02, h - 0.04, BACK]} b={[x1 + 0.03, h, front + 0.03]} m={AM.counter} />
      {doorsX.slice(1, -1).map((x, i) => (
        <B key={i} p={[x, (0.1 + h - 0.04) / 2, front + 0.002]} s={[0.006, h - 0.14, 0.004]} m={AM.gap} cast={false} />
      ))}
      <B p={[(x0 + x1) / 2, h - 0.2, front + 0.002]} s={[x1 - x0, 0.006, 0.004]} m={AM.gap} cast={false} />
      {doorsX.slice(0, -1).map((x, i) => (
        <B key={i} p={[x + 0.245, h - 0.12, front + 0.012]} s={[0.14, 0.012, 0.012]} m={AM.steel} cast={false} />
      ))}
      {/* splashback & wall cabinets */}
      <BB a={[x0, h, BACK]} b={[x1, 1.5, BACK + 0.006]} m={AM.tile} cast={false} />
      <BB a={[x0, 1.5, BACK]} b={[x1, 2.3, BACK + 0.35]} m={AM.cabinet} />
      {doorsX.slice(1, -1).map((x, i) => (
        <B key={i} p={[x, 1.9, BACK + 0.352]} s={[0.006, 0.78, 0.004]} m={AM.gap} cast={false} />
      ))}
      {doorsX.slice(0, -1).map((x, i) => (
        <B key={i} p={[x + (i % 2 ? 0.05 : 0.44), 1.56, BACK + 0.36]} s={[0.012, 0.1, 0.012]} m={AM.steel} cast={false} />
      ))}
      {/* sink & tap */}
      <BB a={[1.05, h, BACK + 0.08]} b={[1.6, h + 0.004, front - 0.06]} m={AM.steel} cast={false} />
      <BB a={[1.09, h + 0.004, BACK + 0.12]} b={[1.56, h + 0.006, front - 0.1]} m={AM.black} cast={false} />
      <B p={[1.32, h + 0.16, BACK + 0.07]} s={[0.018, 0.32, 0.018]} m={AM.steel} g={CYL} />
      <B p={[1.32, h + 0.31, BACK + 0.15]} s={[0.016, 0.16, 0.016]} r={[Math.PI / 2, 0, 0]} m={AM.steel} g={CYL} />
      {/* hob */}
      <BB a={[1.78, h, BACK + 0.06]} b={[2.26, h + 0.006, front - 0.06]} m={AM.black} cast={false} />
      {/* kettle */}
      <group position={[0.92, h, BACK + 0.28]}>
        <B p={[0, 0.1, 0]} s={[0.075, 0.2, 0.075]} m={AM.steel} g={KETTLE} />
        <B p={[0, 0.215, 0]} s={[0.03, 0.03, 0.03]} m={AM.black} g={SPH} />
        <B p={[0.075, 0.12, 0]} s={[0.012, 0.09, 0.012]} r={[0, 0, -0.9]} m={AM.steel} g={CYL} />
      </group>
      {/* microwave with its green clock (02:07) */}
      <group position={[2.5, h, BACK + 0.2]}>
        <B p={[0, 0.13, 0]} s={[0.42, 0.26, 0.32]} m={AM.cabinet} />
        <B p={[-0.05, 0.13, 0.161]} s={[0.28, 0.19, 0.004]} m={AM.black} cast={false} />
        <mesh position={[0.15, 0.2, 0.163]} material={clockMat}>
          <planeGeometry args={[0.075, 0.028]} />
        </mesh>
      </group>
      {/* tall pantry right of the fridge */}
      <BB a={[3.74, 0, BACK]} b={[W.x1, 2.3, BACK + 0.6]} m={AM.cabinet} />
      <B p={[3.97, 1.15, BACK + 0.602]} s={[0.006, 2.2, 0.004]} m={AM.gap} cast={false} />
      <B p={[3.8, 1.2, BACK + 0.612]} s={[0.012, 0.22, 0.012]} m={AM.steel} cast={false} />
      {/* dining table & two chairs */}
      <group>
        <BB a={[1.15, 0.71, 0.35]} b={[2.35, 0.75, 1.15]} m={AM.walnut} />
        {[1.21, 2.29].flatMap((x) => [0.41, 1.09].map((z) => <B key={`${x}${z}`} p={[x, 0.355, z]} s={[0.025, 0.71, 0.025]} m={AM.walnut} g={CYL} />))}
        {[
          [1.5, 0.12, 0],
          [2.0, 1.38, Math.PI],
        ].map(([x, z, r], i) => (
          <group key={i} position={[x, 0, z]} rotation={[0, r, 0]}>
            <BB a={[-0.21, 0.43, -0.2]} b={[0.21, 0.47, 0.2]} m={AM.walnut} />
            <BB a={[-0.21, 0.47, -0.22]} b={[0.21, 0.92, -0.19]} m={AM.walnut} />
            {[-0.18, 0.18].flatMap((xx) => [-0.17, 0.17].map((zz) => <B key={`${xx}${zz}`} p={[xx, 0.215, zz]} s={[0.018, 0.43, 0.018]} m={AM.walnut} g={CYL} />))}
          </group>
        ))}
        <B p={[1.78, 0.79, 0.72]} s={[0.14, 0.05, 0.14]} m={AM.plastic} g={BOWL} />
      </group>
    </group>
  );
};

/** The bedroom beyond the door: the herd asleep, a night-light. */
const Bedroom: React.FC<{ t: number }> = ({ t }) => {
  const x0 = -5.6;
  const x1 = -2.0;
  const z0 = -6.2;
  const z1 = BACK - W.t;
  const floorGeo = useMemo(() => new THREE.PlaneGeometry(x1 - x0, z1 - z0), []);
  // slow sleep breathing; the snore pauses while the hunter stands on the brick
  const snoring = 1 - smoothstep(EV.snoreStop - 0.2, EV.snoreStop + 0.2, t) * (1 - smoothstep(EV.snoreResume - 0.2, EV.snoreResume + 0.3, t));
  const br = (ph: number, rate: number) => 1 + 0.045 * Math.sin(t * Math.PI * 2 * rate + ph) * (0.5 + 0.5 * snoring);
  // the kid rolls over when the snoring starts again
  const roll = smoothstep(EV.snoreResume + 0.1, EV.snoreResume + 0.9, t);
  return (
    <group>
      <mesh geometry={floorGeo} material={AM.floor} rotation={[-Math.PI / 2, 0, 0]} position={[(x0 + x1) / 2, 0, (z0 + z1) / 2]} receiveShadow />
      <mesh geometry={floorGeo} material={AM.ceiling} rotation={[Math.PI / 2, 0, 0]} position={[(x0 + x1) / 2, W.h, (z0 + z1) / 2]} />
      <BB a={[x0 - 0.1, 0, z0]} b={[x0, W.h, z1]} m={AM.wall} />
      <BB a={[x1, 0, z0]} b={[x1 + 0.1, W.h, z1]} m={AM.wall} />
      <BB a={[x0, 0, z0 - 0.1]} b={[x1, W.h, z0]} m={AM.wall} />
      {/* bed */}
      <group position={[-3.8, 0, -5.15]}>
        <BB a={[-0.9, 0.0, -1.05]} b={[0.9, 0.3, 1.05]} m={AM.walnut} />
        <BB a={[-0.9, 0.0, -1.05]} b={[0.9, 1.0, -0.97]} m={AM.walnut} />
        <BB a={[-0.86, 0.3, -0.97]} b={[0.86, 0.5, 1.0]} m={AM.sheet} />
        <mesh geometry={PILLOW} material={AM.sheet} position={[-0.4, 0.56, -0.72]} castShadow receiveShadow />
        <mesh geometry={PILLOW} material={AM.sheet} position={[0.4, 0.56, -0.72]} castShadow receiveShadow />
        <mesh geometry={DUVET} material={AM.duvet} position={[0, 0.55, 0.2]} castShadow receiveShadow />
        {/* mum (left) and the kid (right), heads on the pillows */}
        <group position={[-0.4, 0.58, 0.05]} scale={[1, br(0, 0.21), 1]}>
          <mesh geometry={SPH} material={AM.duvet} scale={[0.3, 0.16, 0.62]} castShadow receiveShadow />
        </group>
        <B p={[-0.42, 0.68, -0.66]} s={[0.12, 0.11, 0.12]} m={AM.hair} g={SPH} />
        <group position={[0.38, 0.57, 0.0 - 0.05 * roll]} rotation={[0, 0.25 * roll, 0]} scale={[1, br(1.3, 0.27), 1]}>
          <mesh geometry={SPH} material={AM.duvet} scale={[0.21, 0.12, 0.42]} castShadow receiveShadow />
        </group>
        <group position={[0.36 + 0.06 * roll, 0.66, -0.62]} rotation={[0, 0.5 * roll, 0]}>
          <B p={[0, 0, 0]} s={[0.1, 0.095, 0.1]} m={AM.skin} g={SPH} />
          <B p={[0, 0.02, -0.02]} s={[0.104, 0.09, 0.1]} m={AM.hair} g={SPH} />
        </group>
      </group>
      {/* night-light on the bedside table */}
      <group position={[-2.45, 0, -5.85]}>
        <BB a={[-0.22, 0, -0.18]} b={[0.22, 0.5, 0.18]} m={AM.walnut} />
        <B p={[0, 0.58, 0]} s={[0.07, 0.07, 0.07]} m={AM.lamp} g={SPH} cast={false} />
        <pointLight position={[-0.05, 0.64, 0.12]} color="#ffb260" intensity={0.9} distance={5} decay={2} />
      </group>
    </group>
  );
};

const BedroomDoor: React.FC<{ t: number }> = ({ t }) => {
  const a = bedDoorAngle(t);
  const w = BEDROOM_DOOR.x1 - BEDROOM_DOOR.x0 - 0.02;
  return (
    <group position={[BEDROOM_DOOR.x0, 0, BACK - 0.02]} rotation={[0, -a, 0]}>
      <BB a={[0.01, 0.01, -0.045]} b={[w, BEDROOM_DOOR.h - 0.01, 0]} m={AM.door} />
      {/* lever handles on both sides */}
      {[0.012, -0.057].map((z, i) => (
        <group key={i} position={[w - 0.08, 1.0, z]}>
          <B p={[0, 0, 0]} s={[0.025, 0.025, 0.012]} r={[Math.PI / 2, 0, 0]} m={AM.steel} g={CYL} />
          <B p={[-0.05, 0, i ? -0.02 : 0.02]} s={[0.11, 0.018, 0.018]} m={AM.steel} />
        </group>
      ))}
    </group>
  );
};

// =============================================================================
export const Apartment: React.FC<{ t: number; ready: boolean }> = ({ t, ready }) => (
  <group>
    <Shell />
    <BalconyWindow />
    <LivingRoom t={t} />
    <Kitchen ready={ready} />
    <Bedroom t={t} />
    <BedroomDoor t={t} />
  </group>
);

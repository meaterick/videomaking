import * as THREE from "three";
import { clamp, easeOutBack, lerp, rng, V3 } from "../lib/anim";
import { doorAngle, fridgeAngle, PropPose } from "../engine/props";
import type { PropTrack } from "../engine/types";
import { FONT_CARD, FONT_HAND, FONT_TITLE } from "../fonts";
import { PROP_TYPES, StateVal } from "./propTypes";
import { canvasTex, clockFaceTex, digitalTex, screenTex, textTex } from "./tex";

// =============================================================================
// Prop renderers. Every prop is drawn in its local frame (origin on the floor
// or surface — or at the centre for wall-hung things — front = +z) inside a
// group carrying the world matrix the engine computed (held, flying, sliding).
// =============================================================================

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 28),
  cylLo: new THREE.CylinderGeometry(1, 1, 1, 12),
  sph: new THREE.SphereGeometry(1, 22, 14),
  disc: new THREE.CircleGeometry(1, 48),
  plane: new THREE.PlaneGeometry(1, 1),
  torus: new THREE.TorusGeometry(1, 0.12, 10, 32),
  handle: new THREE.TorusGeometry(0.03, 0.008, 8, 18, Math.PI),
  pot: new THREE.CylinderGeometry(0.17, 0.13, 0.32, 24),
  shade: new THREE.CylinderGeometry(0.11, 0.2, 0.28, 24, 1, true),
  leaf: new THREE.SphereGeometry(1, 10, 8),
};

const MC = new Map<string, THREE.Material>();
export function mat(color: string, rough = 0.7, metal = 0, emissive = "#000000", ei = 0, opacity = 1): THREE.Material {
  const k = `${color}|${rough}|${metal}|${emissive}|${ei}|${opacity}`;
  let m = MC.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
    MC.set(k, m);
  }
  return m;
}
function texMat(tex: THREE.Texture, glow = 1, basic = true, rough = 0.6): THREE.Material {
  const k = `tex|${tex.uuid}|${glow.toFixed(2)}|${basic}|${rough}`;
  let m = MC.get(k);
  if (!m) {
    const c = new THREE.Color(1, 1, 1).multiplyScalar(lerp(0.08, 0.95, clamp(glow)));
    m = basic ? new THREE.MeshBasicMaterial({ map: tex, color: c, toneMapped: false }) : new THREE.MeshStandardMaterial({ map: tex, roughness: rough });
    MC.set(k, m);
  }
  return m;
}

type MP = { p?: V3; r?: V3; m: THREE.Material; cs?: boolean };
/** box of size s centred at p */
const B: React.FC<MP & { s: V3 }> = ({ s, p = [0, 0, 0], r = [0, 0, 0], m, cs = true }) => (
  <mesh geometry={GEO.box} material={m} position={p} rotation={r} scale={s} castShadow={cs} receiveShadow />
);
/** cylinder radius rad, height h centred at p (axis = local y) */
const C: React.FC<MP & { rad: number; h: number; lo?: boolean }> = ({ rad, h, p = [0, 0, 0], r = [0, 0, 0], m, cs = true, lo }) => (
  <mesh geometry={lo ? GEO.cylLo : GEO.cyl} material={m} position={p} rotation={r} scale={[rad, h, rad]} castShadow={cs} receiveShadow />
);
/** ellipsoid with radii s centred at p */
const S: React.FC<MP & { s: V3 | number }> = ({ s, p = [0, 0, 0], r = [0, 0, 0], m, cs = true }) => (
  <mesh geometry={GEO.sph} material={m} position={p} rotation={r} scale={typeof s === "number" ? [s, s, s] : s} castShadow={cs} receiveShadow />
);
/** textured plane (w × h) facing +z at p */
const Q: React.FC<{ w: number; h: number; p?: V3; r?: V3; m: THREE.Material }> = ({ w, h, p = [0, 0, 0], r = [0, 0, 0], m }) => (
  <mesh geometry={GEO.plane} material={m} position={p} rotation={r} scale={[w, h, 1]} receiveShadow />
);

export type PV = { P: PropTrack; pp: PropPose; s: number; ready: boolean };
const num = (v: StateVal | undefined, d = 0) => (typeof v === "number" ? v : typeof v === "boolean" ? Number(v) : v === undefined ? d : Number(v) || d);
const shade = (c: string, k: number) => "#" + new THREE.Color(c).multiplyScalar(k).getHexString();

// ---------------------------------------------------------------- clocks
const parseTime = (v: StateVal | undefined) => {
  const p = String(v ?? "10:10:00")
    .split(":")
    .map((x) => Number(x) || 0);
  return (p[0] ?? 0) * 3600 + (p[1] ?? 0) * 60 + (p[2] ?? 0);
};
/** Clock reading (seconds since midnight) at scene time s. */
export function clockSeconds(pp: PropPose, s: number): number {
  const base = parseTime(pp.state.time);
  const rate = num(pp.state.rate, 1);
  const t0 = pp.since.time ?? 0;
  const tr = pp.since.run ?? 0;
  const run = pp.state.run !== false;
  // running: counts from when it was set (or restarted); stopped: frozen where it stopped
  const el = run ? s - Math.max(t0, tr) : tr > t0 ? tr - t0 : 0;
  return base + Math.max(0, el) * rate;
}
const hhmm = (sec: number) => {
  const m = Math.floor(sec / 60);
  return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

const WallClock: React.FC<PV> = ({ pp, s }) => {
  const sec = clockSeconds(pp, s);
  const rate = num(pp.state.rate, 1);
  // the second hand ticks (a quick jump with a little overshoot), unless the clock is fast-forwarding
  const fl = Math.floor(sec);
  const fr = sec - fl;
  const secShown = rate > 3 ? sec : fl - 1 + (fr < 0.14 ? easeOutBack(fr / 0.14) : 1);
  const aS = -(secShown / 60) * Math.PI * 2;
  const aM = -((sec / 3600) % 1) * Math.PI * 2;
  const aH = -((sec / 43200) % 1) * Math.PI * 2;
  const hand = (a: number, len: number, w: number, z: number, color: string) => (
    <group rotation={[0, 0, a]} position={[0, 0, z]}>
      <B s={[w, len, 0.006]} p={[0, len / 2 - 0.02, 0]} m={mat(color, 0.4)} cs={false} />
    </group>
  );
  return (
    <group>
      <C rad={0.2} h={0.035} p={[0, 0, 0.0175]} r={[Math.PI / 2, 0, 0]} m={mat("#2b2b2e", 0.4)} />
      <mesh geometry={GEO.torus} material={mat("#3a3a3e", 0.35, 0.2)} position={[0, 0, 0.036]} scale={[0.2, 0.2, 0.15]} castShadow />
      <mesh geometry={GEO.disc} material={texMat(clockFaceTex(), 1, false, 0.5)} position={[0, 0, 0.037]} scale={[0.185, 0.185, 1]} />
      {hand(aH, 0.11, 0.016, 0.04, "#1b1b1b")}
      {hand(aM, 0.16, 0.011, 0.044, "#1b1b1b")}
      {hand(aS, 0.17, 0.004, 0.048, "#d62828")}
      <C rad={0.012} h={0.01} p={[0, 0, 0.05]} r={[Math.PI / 2, 0, 0]} m={mat("#d62828", 0.4)} cs={false} />
    </group>
  );
};

const DigitalClock: React.FC<PV> = ({ pp, s, ready }) => (
  <group>
    <B s={[0.22, 0.1, 0.08]} p={[0, 0.05, 0]} m={mat("#1e1f22", 0.5)} />
    <Q w={0.19} h={0.075} p={[0, 0.05, 0.0405]} m={texMat(digitalTex(hhmm(clockSeconds(pp, s)), ready))} />
  </group>
);

// ---------------------------------------------------------------- office
const Desk: React.FC<PV> = ({ P }) => {
  const top = mat(P.color ?? "#d8c2a0", 0.55);
  const body = mat("#e8e5de", 0.7);
  return (
    <group>
      <B s={[1.4, 0.04, 0.7]} p={[0, 0.73, 0]} m={top} />
      <B s={[0.42, 0.71, 0.64]} p={[-0.47, 0.355, 0]} m={body} />
      {[0.58, 0.36, 0.14].map((y, i) => (
        <group key={i}>
          <B s={[0.38, 0.2, 0.012]} p={[-0.47, y, -0.325]} m={mat("#f2f0ea", 0.6)} cs={false} />
          <B s={[0.12, 0.018, 0.02]} p={[-0.47, y + 0.06, -0.335]} m={mat("#9aa0a8", 0.3, 0.5)} cs={false} />
        </group>
      ))}
      <B s={[0.04, 0.71, 0.64]} p={[0.68, 0.355, 0]} m={body} />
      <B s={[0.92, 0.42, 0.02]} p={[0.2, 0.46, 0.3]} m={body} />
    </group>
  );
};

const OfficeChair: React.FC<PV> = ({ P }) => {
  const dark = mat(P.color ?? "#2f343b", 0.65);
  const metal = mat("#8d939b", 0.3, 0.6);
  return (
    <group>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        return (
          <group key={i} rotation={[0, a, 0]}>
            <B s={[0.04, 0.03, 0.3]} p={[0, 0.07, 0.15]} m={metal} />
            <S s={0.028} p={[0, 0.03, 0.29]} m={dark} />
          </group>
        );
      })}
      <C rad={0.025} h={0.36} p={[0, 0.25, 0]} m={metal} />
      <B s={[0.52, 0.08, 0.5]} p={[0, 0.46, 0.01]} m={dark} />
      <B s={[0.05, 0.42, 0.03]} p={[0, 0.62, -0.25]} m={metal} />
      <B s={[0.48, 0.52, 0.07]} p={[0, 0.83, -0.27]} r={[-0.12, 0, 0]} m={dark} />
      {[-1, 1].map((sd) => (
        <group key={sd}>
          <B s={[0.03, 0.18, 0.03]} p={[sd * 0.27, 0.57, -0.02]} m={metal} />
          <B s={[0.06, 0.03, 0.28]} p={[sd * 0.27, 0.665, 0.0]} m={dark} />
        </group>
      ))}
    </group>
  );
};

const Screen: React.FC<{ pp: PropPose; P: PropTrack; ready: boolean; w: number; h: number; z: number; y: number; tw?: number; th?: number }> = ({ pp, P, ready, w, h, z, y, tw = 512, th = 320 }) => {
  const kind = String(pp.state.screen ?? "work");
  const glow = kind === "off" ? 1 : num(pp.state.glow, 1);
  return <Q w={w} h={h} p={[0, y, z]} m={texMat(screenTex(kind, (pp.state.text as string | undefined) ?? P.text, ready, tw, th), glow)} />;
};

const Monitor: React.FC<PV> = (pv) => (
  <group>
    <B s={[0.22, 0.015, 0.16]} p={[0, 0.0075, -0.02]} m={mat("#2a2d31", 0.4)} />
    <B s={[0.045, 0.16, 0.03]} p={[0, 0.09, -0.04]} m={mat("#2a2d31", 0.4)} />
    <B s={[0.62, 0.38, 0.03]} p={[0, 0.3, 0]} m={mat("#1c1e22", 0.45)} />
    <Screen {...pv} w={0.585} h={0.345} y={0.3} z={0.0158} />
  </group>
);

const Keyboard: React.FC<PV> = () => (
  <group>
    <B s={[0.45, 0.022, 0.15]} p={[0, 0.011, 0]} m={mat("#33363b", 0.6)} />
    <B s={[0.42, 0.006, 0.12]} p={[0, 0.024, 0]} m={mat("#d9dce1", 0.7)} cs={false} />
  </group>
);

const Mug: React.FC<PV> = ({ P }) => {
  const m = mat(P.color ?? "#f2efe8", 0.4);
  return (
    <group>
      <C rad={0.045} h={0.1} p={[0, 0.05, 0]} m={m} />
      <C rad={0.04} h={0.004} p={[0, 0.092, 0]} m={mat("#4a2c1a", 0.3)} cs={false} />
      <mesh geometry={GEO.handle} material={m} position={[0.045, 0.055, 0]} rotation={[0, 0, -Math.PI / 2]} castShadow />
    </group>
  );
};

const Bag: React.FC<PV> = ({ P }) => {
  const m = mat(P.color ?? "#3f5d7a", 0.8);
  const d = mat(shade(P.color ?? "#3f5d7a", 0.75), 0.8);
  return (
    <group>
      <B s={[0.34, 0.38, 0.18]} p={[0, 0.21, 0]} m={m} />
      <S s={[0.17, 0.08, 0.09]} p={[0, 0.4, 0]} m={m} />
      <B s={[0.26, 0.18, 0.05]} p={[0, 0.14, 0.105]} m={d} />
      <B s={[0.2, 0.012, 0.012]} p={[0, 0.22, 0.13]} m={mat("#cfd3d8", 0.3, 0.5)} cs={false} />
      <mesh geometry={GEO.handle} material={d} position={[0, 0.465, 0]} scale={[1.5, 1.5, 1.5]} />
      {[-1, 1].map((sd) => (
        <B key={sd} s={[0.045, 0.36, 0.02]} p={[sd * 0.09, 0.24, -0.1]} m={d} />
      ))}
    </group>
  );
};

const Papers: React.FC<PV> = ({ P }) => {
  const r = rng(P.id.length * 7 + 3);
  return (
    <group>
      {Array.from({ length: 6 }, (_, i) => (
        <B key={i} s={[0.3, 0.018, 0.22]} p={[(r() - 0.5) * 0.02, 0.009 + i * 0.019, (r() - 0.5) * 0.02]} r={[0, (r() - 0.5) * 0.25, 0]} m={mat(i % 3 === 2 ? "#e9dfc7" : "#f7f6f2", 0.9)} />
      ))}
      <B s={[0.31, 0.01, 0.23]} p={[0.01, 0.12, 0]} r={[0, 0.08, 0]} m={mat("#e8a33d", 0.7)} />
    </group>
  );
};

const Plant: React.FC<PV> = ({ P }) => {
  const r = rng(P.id.length * 13 + 5);
  const leaves = Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * Math.PI * 2 + r() * 0.4;
    const tilt = 0.35 + r() * 0.55;
    const y = 0.42 + r() * 0.35;
    return { a, tilt, y, len: 0.2 + r() * 0.14, c: ["#3f8f4a", "#4fa35a", "#2f7a3c"][i % 3] };
  });
  return (
    <group>
      <mesh geometry={GEO.pot} material={mat("#c8714c", 0.8)} position={[0, 0.16, 0]} castShadow receiveShadow />
      <C rad={0.155} h={0.01} p={[0, 0.315, 0]} m={mat("#4a3423", 0.95)} cs={false} />
      <C rad={0.012} h={0.5} p={[0, 0.55, 0]} m={mat("#55703a", 0.8)} />
      {leaves.map((l, i) => (
        <group key={i} position={[0, l.y, 0]} rotation={[0, l.a, 0]}>
          <group rotation={[l.tilt, 0, 0]}>
            <S s={[0.06, l.len, 0.018]} p={[0, l.len, 0]} m={mat(l.c, 0.7)} />
          </group>
        </group>
      ))}
    </group>
  );
};

const Partition: React.FC<PV> = ({ P }) => (
  <group>
    <B s={[1.5, 1.2, 0.05]} p={[0, 0.62, 0]} m={mat(P.color ?? "#91a5bb", 0.95)} />
    <B s={[1.52, 0.035, 0.06]} p={[0, 1.235, 0]} m={mat("#c9ced6", 0.4, 0.3)} />
    {[-0.74, 0.74].map((x) => (
      <B key={x} s={[0.035, 1.25, 0.06]} p={[x, 0.625, 0]} m={mat("#c9ced6", 0.4, 0.3)} />
    ))}
    {[-0.6, 0.6].map((x) => (
      <B key={x} s={[0.06, 0.03, 0.4]} p={[x, 0.015, 0]} m={mat("#9ba2ab", 0.4, 0.3)} />
    ))}
  </group>
);

const Whiteboard: React.FC<PV> = ({ P, ready }) => (
  <group>
    <B s={[1.4, 0.9, 0.025]} p={[0, 0, 0.0125]} m={mat("#f9f9f7", 0.3)} />
    <Q w={1.36} h={0.86} p={[0, 0, 0.0256]} m={texMat(textTex(`wb:${P.id}`, P.text ?? "", { w: 700, h: 442, bg: "#fbfbf9", fg: "#1f3b8c", font: FONT_HAND, size: 64, ready }), 1, false, 0.35)} />
    {[
      [0, 0.46, 1.44, 0.03],
      [0, -0.46, 1.44, 0.03],
    ].map(([x, y, w, h], i) => (
      <B key={i} s={[w, h, 0.035]} p={[x, y, 0.017]} m={mat("#b8bec6", 0.3, 0.6)} />
    ))}
    {[-0.71, 0.71].map((x) => (
      <B key={x} s={[0.03, 0.95, 0.035]} p={[x, 0, 0.017]} m={mat("#b8bec6", 0.3, 0.6)} />
    ))}
    <B s={[0.6, 0.02, 0.06]} p={[0.3, -0.485, 0.04]} m={mat("#b8bec6", 0.3, 0.6)} />
    {["#d62828", "#1f3b8c", "#2a9d43"].map((c, i) => (
      <C key={c} rad={0.009} h={0.12} p={[0.12 + i * 0.07, -0.465, 0.045]} r={[0, 0, Math.PI / 2]} m={mat(c, 0.5)} cs={false} />
    ))}
  </group>
);

// ---------------------------------------------------------------- doors
const Door: React.FC<PV> = ({ P, pp }) => {
  const ty = PROP_TYPES.door;
  const w = ty.size[0];
  const a = doorAngle(num(pp.state.open));
  const leaf = mat(P.color ?? "#a9805a", 0.6);
  const metal = mat("#d9dde2", 0.25, 0.8);
  return (
    <group position={[-w / 2, 0, 0]} rotation={[0, -a, 0]}>
      <B s={[w - 0.01, 2.04, 0.045]} p={[w / 2, 1.02, 0]} m={leaf} />
      {[0.55, 1.45].map((y) => (
        <B key={y} s={[w - 0.25, y < 1 ? 0.62 : 0.8, 0.008]} p={[w / 2, y, 0.026]} m={mat(shade(P.color ?? "#a9805a", 0.88), 0.6)} cs={false} />
      ))}
      {[1, -1].map((sd) => (
        <group key={sd} position={[w / 2 + 0.38, 1.0, sd * 0.03]}>
          <C rad={0.03} h={0.012} r={[Math.PI / 2, 0, 0]} p={[0, 0, sd * 0.004]} m={metal} cs={false} />
          <B s={[0.12, 0.022, 0.022]} p={[-0.05, 0, sd * 0.022]} m={metal} cs={false} />
        </group>
      ))}
    </group>
  );
};

// ---------------------------------------------------------------- living
const Sofa: React.FC<PV> = ({ P }) => {
  const c = P.color ?? "#6f8fb8";
  const m = mat(c, 0.9);
  const d = mat(shade(c, 0.82), 0.9);
  return (
    <group>
      {[-0.92, 0.92].map((x) => [-0.34, 0.34].map((z) => <B key={`${x}${z}`} s={[0.05, 0.06, 0.05]} p={[x, 0.03, z]} m={mat("#4a3426", 0.6)} cs={false} />))}
      <B s={[2.0, 0.26, 0.84]} p={[0, 0.19, 0]} m={d} />
      {[-0.62, 0, 0.62].map((x) => (
        <group key={x}>
          <B s={[0.6, 0.13, 0.62]} p={[x, 0.385, 0.08]} m={m} />
          <B s={[0.6, 0.42, 0.17]} p={[x, 0.62, -0.27]} r={[-0.12, 0, 0]} m={m} />
        </group>
      ))}
      <B s={[2.0, 0.56, 0.16]} p={[0, 0.58, -0.36]} m={d} />
      {[-0.92, 0.92].map((x) => (
        <B key={x} s={[0.17, 0.58, 0.86]} p={[x, 0.33, 0.0]} m={d} />
      ))}
      <B s={[0.36, 0.3, 0.12]} p={[-0.6, 0.58, -0.13]} r={[-0.2, 0.3, 0.1]} m={mat("#f2c14e", 0.95)} />
    </group>
  );
};

const CoffeeTable: React.FC<PV> = ({ P }) => {
  const m = mat(P.color ?? "#a87b54", 0.55);
  return (
    <group>
      <B s={[1.1, 0.05, 0.6]} p={[0, 0.395, 0]} m={m} />
      <B s={[1.0, 0.025, 0.5]} p={[0, 0.12, 0]} m={m} />
      {[-0.5, 0.5].map((x) => [-0.25, 0.25].map((z) => <B key={`${x}${z}`} s={[0.045, 0.37, 0.045]} p={[x, 0.185, z]} m={m} />))}
    </group>
  );
};

const Tv: React.FC<PV> = (pv) => (
  <group>
    <B s={[1.3, 0.42, 0.4]} p={[0, 0.21, 0]} m={mat("#5b4a3c", 0.6)} />
    {[-0.33, 0.33].map((x) => (
      <B key={x} s={[0.6, 0.34, 0.01]} p={[x, 0.21, 0.2]} m={mat("#6d5a49", 0.6)} cs={false} />
    ))}
    <B s={[0.32, 0.02, 0.2]} p={[0, 0.43, 0]} m={mat("#222", 0.4)} />
    <B s={[0.06, 0.1, 0.04]} p={[0, 0.49, -0.02]} m={mat("#222", 0.4)} />
    <B s={[1.18, 0.69, 0.05]} p={[0, 0.88, 0]} m={mat("#141518", 0.35)} />
    <Screen {...pv} w={1.13} h={0.635} y={0.88} z={0.026} tw={640} th={360} />
  </group>
);

const Rug: React.FC<PV> = ({ P }) => {
  const c = P.color ?? "#d9c3a5";
  const tex = canvasTex(`rug:${c}`, 256, 170, (g, w, h) => {
    g.fillStyle = c;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = shade(c, 0.78);
    g.lineWidth = 10;
    g.strokeRect(14, 14, w - 28, h - 28);
    g.lineWidth = 3;
    g.strokeRect(30, 30, w - 60, h - 60);
  });
  return <B s={[2.4, 0.012, 1.6]} p={[0, 0.006, 0]} m={texMat(tex, 1, false, 0.95)} cs={false} />;
};

const FloorLamp: React.FC<PV> = () => (
  <group>
    <C rad={0.15} h={0.03} p={[0, 0.015, 0]} m={mat("#2b2b2b", 0.4)} />
    <C rad={0.012} h={1.42} p={[0, 0.72, 0]} m={mat("#2b2b2b", 0.4, 0.3)} />
    <mesh geometry={GEO.shade} material={mat("#f4e6c8", 0.8, 0, "#ffd9a0", 0.55)} position={[0, 1.48, 0]} castShadow />
  </group>
);

const Shelf: React.FC<PV> = ({ P }) => {
  const m = mat(P.color ?? "#c9a27a", 0.6);
  const r = rng(P.id.length * 17 + 1);
  const books: { x: number; y: number; w: number; h: number; c: string }[] = [];
  for (const y of [0.05, 0.47, 0.89, 1.31]) {
    let x = -0.44;
    while (x < 0.4) {
      const w = 0.03 + r() * 0.04;
      const h = 0.22 + r() * 0.12;
      if (r() < 0.12) {
        x += 0.08;
        continue;
      }
      books.push({ x: x + w / 2, y, w, h, c: ["#c0392b", "#2c6e9e", "#e1a23a", "#3f8f4a", "#7b4fa0", "#ecebe6"][Math.floor(r() * 6)] });
      x += w + 0.004;
    }
  }
  return (
    <group>
      <B s={[1.0, 1.8, 0.02]} p={[0, 0.9, -0.165]} m={m} />
      {[-0.49, 0.49].map((x) => (
        <B key={x} s={[0.025, 1.8, 0.35]} p={[x, 0.9, 0]} m={m} />
      ))}
      {[0.02, 0.44, 0.86, 1.28, 1.7, 1.79].map((y) => (
        <B key={y} s={[0.96, 0.025, 0.33]} p={[0, y + 0.0125, 0]} m={m} />
      ))}
      {books.map((b, i) => (
        <B key={i} s={[b.w, b.h, 0.24]} p={[b.x, b.y + b.h / 2 + 0.01, 0.0]} m={mat(b.c, 0.8)} />
      ))}
    </group>
  );
};

const Frame: React.FC<PV> = ({ P, ready }) => {
  const c = P.color ?? "#7fb0d8";
  const tex = P.text
    ? textTex(`frame:${P.id}`, P.text, { w: 320, h: 240, bg: "#fbf8f1", fg: "#333", font: FONT_HAND, size: 54, align: "center", ready })
    : canvasTex(`art:${c}`, 256, 192, (g, w, h) => {
        g.fillStyle = shade(c, 1.15);
        g.fillRect(0, 0, w, h);
        g.fillStyle = shade(c, 0.8);
        g.beginPath();
        g.arc(w * 0.3, h * 0.42, h * 0.24, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = shade(c, 0.6);
        g.beginPath();
        g.moveTo(0, h);
        g.lineTo(w * 0.45, h * 0.45);
        g.lineTo(w * 0.75, h * 0.7);
        g.lineTo(w, h * 0.5);
        g.lineTo(w, h);
        g.fill();
      });
  return (
    <group>
      <B s={[0.6, 0.45, 0.03]} p={[0, 0, 0.015]} m={mat("#3b2f27", 0.5)} />
      <Q w={0.52} h={0.37} p={[0, 0, 0.0305]} m={texMat(tex, 1, false, 0.7)} />
    </group>
  );
};

const Bed: React.FC<PV> = ({ P }) => {
  const wood = mat("#b98a5e", 0.6);
  const blanket = mat(P.color ?? "#7fa6d6", 0.95);
  return (
    <group>
      <B s={[1.5, 0.28, 2.1]} p={[0, 0.17, 0]} m={wood} />
      <B s={[1.42, 0.2, 2.0]} p={[0, 0.41, 0.02]} m={mat("#f6f4ef", 0.9)} />
      <B s={[1.48, 0.07, 1.32]} p={[0, 0.53, 0.37]} m={blanket} />
      <B s={[1.48, 0.075, 0.22]} p={[0, 0.535, -0.22]} r={[0.25, 0, 0]} m={mat(shade(P.color ?? "#7fa6d6", 1.12), 0.95)} />
      {[-0.36, 0.36].map((x) => (
        <S key={x} s={[0.3, 0.07, 0.17]} p={[x, 0.57, -0.78]} m={mat("#ffffff", 0.9)} />
      ))}
      <B s={[1.56, 1.0, 0.08]} p={[0, 0.5, -1.06]} m={wood} />
    </group>
  );
};

const Nightstand: React.FC<PV> = () => (
  <group>
    <B s={[0.45, 0.55, 0.4]} p={[0, 0.275, 0]} m={mat("#b98a5e", 0.6)} />
    <B s={[0.39, 0.2, 0.01]} p={[0, 0.39, 0.2]} m={mat("#c99b6e", 0.6)} cs={false} />
    <S s={0.018} p={[0, 0.39, 0.21]} m={mat("#e0c38c", 0.3, 0.6)} cs={false} />
  </group>
);

// ---------------------------------------------------------------- kitchen
const Counter: React.FC<PV> = ({ P }) => {
  const body = mat(P.color ?? "#f3f1ec", 0.6);
  const top = mat("#4b4f55", 0.35);
  const steel = mat("#c7ccd2", 0.25, 0.8);
  const fronts = [-1.2, -0.4, 0.4, 1.2];
  return (
    <group>
      <B s={[3.2, 0.08, 0.58]} p={[0, 0.04, 0.0]} m={mat("#2c2c2c", 0.8)} />
      <B s={[3.2, 0.8, 0.6]} p={[0, 0.48, -0.01]} m={body} />
      {fronts.map((x) => (
        <group key={x}>
          <B s={[0.77, 0.74, 0.012]} p={[x, 0.48, 0.296]} m={mat("#f8f7f3", 0.5)} cs={false} />
          <B s={[0.16, 0.016, 0.02]} p={[x, 0.8, 0.31]} m={steel} cs={false} />
        </group>
      ))}
      <B s={[3.24, 0.04, 0.64]} p={[0, 0.9, 0]} m={top} />
      {/* sink + tap */}
      <B s={[0.6, 0.012, 0.42]} p={[0, 0.921, 0.02]} m={steel} cs={false} />
      <B s={[0.52, 0.004, 0.34]} p={[0, 0.928, 0.02]} m={mat("#7d848c", 0.3, 0.7)} cs={false} />
      <C rad={0.02} h={0.3} p={[0, 1.07, -0.24]} m={steel} />
      <C rad={0.014} h={0.18} p={[0, 1.2, -0.16]} r={[Math.PI / 2, 0, 0]} m={steel} />
      {/* hob */}
      <B s={[0.6, 0.01, 0.48]} p={[1.0, 0.925, 0]} m={mat("#111214", 0.2)} cs={false} />
      {[
        [0.86, -0.1],
        [1.14, 0.12],
      ].map(([x, z]) => (
        <mesh key={x} geometry={GEO.torus} material={mat("#555", 0.4)} position={[x, 0.932, z]} rotation={[Math.PI / 2, 0, 0]} scale={[0.09, 0.09, 0.1]} />
      ))}
      {/* upper cabinets either side of the window */}
      {[-1.18, 1.18].map((x) => (
        <group key={x}>
          <B s={[0.84, 0.7, 0.34]} p={[x, 1.85, -0.14]} m={body} />
          <B s={[0.8, 0.66, 0.012]} p={[x, 1.85, 0.032]} m={mat("#f8f7f3", 0.5)} cs={false} />
          <B s={[0.016, 0.14, 0.02]} p={[x + (x < 0 ? 0.33 : -0.33), 1.6, 0.045]} m={steel} cs={false} />
        </group>
      ))}
    </group>
  );
};

const Fridge: React.FC<PV> = ({ P, pp }) => {
  const [w, h, d] = PROP_TYPES.fridge.size;
  const a = fridgeAngle(num(pp.state.open));
  const body = mat(P.color ?? "#e9ecef", 0.35, 0.1);
  const steel = mat("#b9bfc6", 0.25, 0.7);
  return (
    <group>
      <B s={[w, h, d - 0.06]} p={[0, h / 2, -0.03]} m={body} />
      {/* interior (visible when open) */}
      <B s={[w - 0.08, h - 0.12, 0.01]} p={[0, h / 2, d / 2 - 0.065]} m={mat("#ffffff", 0.5, 0, "#ffffff", a > 0.05 ? 0.6 : 0)} cs={false} />
      {[0.45, 0.85, 1.2, 1.5].map((y) => (
        <B key={y} s={[w - 0.1, 0.012, 0.5]} p={[0, y, d / 2 - 0.32]} m={mat("#dfe8ee", 0.2, 0, "#ffffff", 0.2, 0.7)} cs={false} />
      ))}
      {a > 0.05 &&
        [
          [-0.2, 0.5, "#f2c14e"],
          [0.12, 0.52, "#e85d4a"],
          [-0.05, 0.9, "#7cc36b"],
          [0.2, 1.26, "#f7f7f2"],
        ].map(([x, y, c]) => <B key={`${x}`} s={[0.12, 0.13, 0.12]} p={[x as number, (y as number) + 0.07, d / 2 - 0.3]} m={mat(c as string, 0.6)} />)}
      {/* door, hinged on its right edge */}
      <group position={[w / 2, 0, d / 2 - 0.03]} rotation={[0, a, 0]}>
        <B s={[w, h - 0.02, 0.06]} p={[-w / 2, h / 2, 0.03]} m={body} />
        <B s={[w - 0.02, 0.012, 0.004]} p={[-w / 2, 1.3, 0.062]} m={mat("#c4c9cf", 0.4)} cs={false} />
        <B s={[0.03, 0.42, 0.04]} p={[-w + 0.08, 1.1, 0.08]} m={steel} />
        <B s={[0.03, 0.22, 0.04]} p={[-w + 0.08, 1.55, 0.08]} m={steel} />
      </group>
    </group>
  );
};

const DiningTable: React.FC<PV> = ({ P }) => {
  const m = mat(P.color ?? "#c49a6c", 0.55);
  return (
    <group>
      <B s={[1.2, 0.05, 0.8]} p={[0, 0.735, 0]} m={m} />
      {[-0.54, 0.54].map((x) => [-0.34, 0.34].map((z) => <B key={`${x}${z}`} s={[0.05, 0.71, 0.05]} p={[x, 0.355, z]} m={m} />))}
    </group>
  );
};

const Chair: React.FC<PV> = ({ P }) => {
  const m = mat(P.color ?? "#b48a60", 0.6);
  return (
    <group>
      <B s={[0.44, 0.04, 0.42]} p={[0, 0.45, 0]} m={m} />
      {[-0.19, 0.19].map((x) => [-0.18, 0.18].map((z) => <B key={`${x}${z}`} s={[0.035, 0.45, 0.035]} p={[x, 0.225, z]} m={m} />))}
      {[-0.19, 0.19].map((x) => (
        <B key={x} s={[0.035, 0.46, 0.035]} p={[x, 0.68, -0.19]} m={m} />
      ))}
      <B s={[0.42, 0.16, 0.025]} p={[0, 0.82, -0.19]} m={m} />
    </group>
  );
};

const Jar: React.FC<PV> = ({ P, pp }) => {
  const lid = clamp(num(pp.state.lid));
  return (
    <group>
      <C rad={0.046} h={0.12} p={[0, 0.06, 0]} m={mat("#e8f1f4", 0.1, 0, "#000", 0, 0.45)} cs={false} />
      <C rad={0.041} h={0.095} p={[0, 0.05, 0]} m={mat(P.color ?? "#b3203d", 0.35)} />
      <C rad={0.0465} h={0.05} p={[0, 0.06, 0]} m={mat("#f6ecd2", 0.8)} cs={false} />
      <group position={[lid * 0.07, 0.132 + lid * 0.1, 0]} rotation={[0, 0, -lid * 0.9]}>
        <C rad={0.049} h={0.026} m={mat("#d63a3a", 0.45)} />
      </group>
    </group>
  );
};

const Plates: React.FC<PV> = () => (
  <group>
    {Array.from({ length: 7 }, (_, i) => (
      <C key={i} rad={0.12} h={0.012} p={[(i % 2) * 0.008, 0.01 + i * 0.016, (i % 3) * 0.006]} m={mat(i % 2 ? "#f4f4ef" : "#e9eef4", 0.3)} />
    ))}
    <S s={[0.08, 0.05, 0.08]} p={[0.15, 0.04, 0.06]} m={mat("#f4f4ef", 0.3)} />
    <C rad={0.035} h={0.09} p={[-0.14, 0.045, 0.08]} m={mat("#7fb0d8", 0.3)} />
    <B s={[0.07, 0.04, 0.05]} p={[0.0, 0.16, 0.02]} r={[0.2, 0.3, 0.1]} m={mat("#f2d15c", 0.9)} />
  </group>
);

// ---------------------------------------------------------------- handheld
/** small things lie flat when nobody holds them */
const Flat: React.FC<{ pp: PropPose; t: number; children: React.ReactNode }> = ({ pp, t, children }) =>
  pp.held ? <>{children}</> : <group rotation={[-Math.PI / 2, 0, 0]} position={[0, t / 2, 0]}>{children}</group>;

const Phone: React.FC<PV> = ({ P, pp, ready }) => (
  <Flat pp={pp} t={0.009}>
    <B s={[0.075, 0.15, 0.009]} p={[0, 0.075, 0]} m={mat(P.color ?? "#1d1f24", 0.35)} />
    <Screen pp={pp} P={P} ready={ready} w={0.068} h={0.14} y={0.075} z={0.0047} tw={240} th={480} />
  </Flat>
);

const BoxProp: React.FC<PV> = ({ P, pp, ready }) => {
  const [w, h, d] = PROP_TYPES.box.size;
  const open = clamp(num(pp.state.open));
  const card = mat(P.color ?? "#c99b5f", 0.85);
  const inner = mat("#8a6236", 0.9);
  const tape = mat("#d9b27a", 0.5);
  const fa = open * Math.PI * 0.78;
  const label = textTex(`box:${P.id}`, P.text ?? "", { w: 256, h: 160, bg: "#ffffff", fg: "#222", font: FONT_CARD, size: 44, align: "center", ready });
  const th = 0.008;
  return (
    <group>
      {open < 0.02 ? (
        <>
          <B s={[w, h, d]} p={[0, h / 2, 0]} m={card} />
          <B s={[0.07, 0.004, d + 0.004]} p={[0, h + 0.002, 0]} m={tape} cs={false} />
        </>
      ) : (
        <>
          <B s={[w, th, d]} p={[0, th / 2, 0]} m={inner} />
          <B s={[w, h, th]} p={[0, h / 2, d / 2 - th / 2]} m={card} />
          <B s={[w, h, th]} p={[0, h / 2, -d / 2 + th / 2]} m={card} />
          <B s={[th, h, d]} p={[w / 2 - th / 2, h / 2, 0]} m={card} />
          <B s={[th, h, d]} p={[-w / 2 + th / 2, h / 2, 0]} m={card} />
          <B s={[w - 0.02, 0.004, d - 0.02]} p={[0, 0.012, 0]} m={inner} cs={false} />
          <group position={[0, h, d / 2]} rotation={[fa, 0, 0]}>
            <B s={[w, th, d / 2]} p={[0, 0, -d / 4]} m={card} />
          </group>
          <group position={[0, h, -d / 2]} rotation={[-fa, 0, 0]}>
            <B s={[w, th, d / 2]} p={[0, 0, d / 4]} m={card} />
          </group>
          <group position={[-w / 2, h, 0]} rotation={[0, 0, fa * 0.95]}>
            <B s={[w / 2, th, d]} p={[w / 4, 0, 0]} m={card} />
          </group>
          <group position={[w / 2, h, 0]} rotation={[0, 0, -fa * 0.95]}>
            <B s={[w / 2, th, d]} p={[-w / 4, 0, 0]} m={card} />
          </group>
        </>
      )}
      {P.text && <Q w={0.24} h={0.15} p={[0.08, h * 0.55, d / 2 + 0.002]} m={texMat(label, 1, false, 0.8)} />}
    </group>
  );
};

const TinyItem: React.FC<PV> = ({ P }) => (
  <group>
    <B s={[0.05, 0.04, 0.05]} p={[0, 0.02, 0]} m={mat(P.color ?? "#c99b5f", 0.85)} />
    <B s={[0.03, 0.02, 0.001]} p={[0, 0.022, 0.0255]} m={mat("#ffffff", 0.8)} cs={false} />
  </group>
);

const Suitcase: React.FC<PV> = ({ P, pp }) => {
  const c = P.color ?? "#e2574c";
  const shell = mat(c, 0.45);
  const rib = mat(shade(c, 0.85), 0.45);
  const open = clamp(num(pp.state.open));
  const full = Math.max(0, num(pp.state.full, 1));
  const r = rng(P.id.length * 3 + 11);
  const colors = ["#f2c14e", "#7fb0d8", "#ffffff", "#7cc36b", "#e88aa0", "#3a4a6b"];
  if (open < 0.01) {
    return (
      <group>
        {[-0.18, 0.18].map((x) => [-0.1, 0.1].map((z) => <C key={`${x}${z}`} rad={0.025} h={0.02} p={[x, 0.025, z]} r={[0, 0, Math.PI / 2]} m={mat("#222", 0.6)} />))}
        <B s={[0.48, 0.62, 0.28]} p={[0, 0.36, 0]} m={shell} />
        {[-0.12, 0, 0.12].map((x) => (
          <B key={x} s={[0.03, 0.6, 0.29]} p={[x, 0.36, 0]} m={rib} cs={false} />
        ))}
        <B s={[0.16, 0.025, 0.04]} p={[0, 0.68, -0.05]} m={mat("#2b2b2b", 0.5)} />
        {pp.held && (
          <>
            {[-0.07, 0.07].map((x) => (
              <B key={x} s={[0.015, 0.36, 0.015]} p={[x, 0.85, -0.05]} m={mat("#9aa0a8", 0.3, 0.6)} />
            ))}
            <B s={[0.17, 0.03, 0.03]} p={[0, 1.04, -0.05]} m={mat("#2b2b2b", 0.5)} />
          </>
        )}
      </group>
    );
  }
  // lying open on the floor, lid hinged at the back
  const items = Math.round(clamp(full, 0, 1) * 6);
  return (
    <group>
      <B s={[0.48, 0.12, 0.68]} p={[0, 0.07, 0]} m={shell} />
      <B s={[0.44, 0.01, 0.64]} p={[0, 0.125, 0]} m={mat("#3b3f52", 0.9)} cs={false} />
      {Array.from({ length: items }, (_, i) => (
        <B key={i} s={[0.19, 0.05 + (i % 2) * 0.015, 0.19]} p={[(i % 2 ? 0.105 : -0.105), 0.15 + (i % 2) * 0.008, -0.21 + Math.floor(i / 2) * 0.21]} m={mat(colors[i % colors.length], 0.9)} />
      ))}
      {full > 1 &&
        Array.from({ length: Math.round((full - 1) * 8) }, (_, i) => (
          <B key={`x${i}`} s={[0.22, 0.045, 0.18]} p={[(r() - 0.5) * 0.3, 0.2 + i * 0.035, (r() - 0.5) * 0.4]} r={[(r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5]} m={mat(colors[(i + 2) % colors.length], 0.9)} />
        ))}
      <group position={[0, 0.13, -0.34]} rotation={[-open * 1.8, 0, 0]}>
        <B s={[0.48, 0.1, 0.68]} p={[0, 0.05, 0.34]} m={shell} />
        <B s={[0.44, 0.008, 0.64]} p={[0, -0.002, 0.34]} m={mat("#3b3f52", 0.9)} cs={false} />
      </group>
    </group>
  );
};

const Clothes: React.FC<PV> = ({ P }) => {
  const r = rng(P.id.length * 29 + 7);
  const colors = [P.color ?? "#e88aa0", "#7fb0d8", "#f2c14e", "#ffffff", "#7cc36b", "#3a4a6b"];
  return (
    <group>
      {Array.from({ length: 6 }, (_, i) => (
        <B key={i} s={[0.26 + r() * 0.12, 0.035, 0.2 + r() * 0.1]} p={[(r() - 0.5) * 0.18, 0.02 + i * 0.026, (r() - 0.5) * 0.14]} r={[(r() - 0.5) * 0.3, r() * 3, (r() - 0.5) * 0.3]} m={mat(colors[i % colors.length], 0.95)} />
      ))}
      <S s={[0.1, 0.025, 0.04]} p={[0.16, 0.05, 0.12]} r={[0, 0.6, 0]} m={mat(colors[1], 0.95)} />
    </group>
  );
};

const Clipboard: React.FC<PV> = ({ P, pp, ready }) => (
  <Flat pp={pp} t={0.012}>
    <B s={[0.24, 0.32, 0.008]} p={[0, 0.16, 0]} m={mat("#a8774a", 0.6)} />
    <Q w={0.215} h={0.27} p={[0, 0.15, 0.0045]} m={texMat(textTex(`clip:${P.id}`, P.text ?? "", { w: 300, h: 376, bg: "#fdfdf8", fg: "#1f2f6b", font: FONT_HAND, size: 40, lines: true, ready }), 1, false, 0.8)} />
    <B s={[0.09, 0.03, 0.012]} p={[0, 0.305, 0.006]} m={mat("#c7ccd2", 0.25, 0.8)} />
  </Flat>
);

const Passport: React.FC<PV> = ({ pp }) => (
  <Flat pp={pp} t={0.01}>
    <B s={[0.09, 0.13, 0.01]} p={[0, 0.065, 0]} m={mat("#7a1f2b", 0.6)} />
    <C rad={0.018} h={0.002} p={[0, 0.075, 0.0055]} r={[Math.PI / 2, 0, 0]} m={mat("#e0c070", 0.3, 0.7)} cs={false} />
  </Flat>
);

const Sign: React.FC<PV> = ({ P, ready }) => (
  <group>
    <B s={[0.03, 0.45, 0.02]} p={[0, -0.22, -0.012]} m={mat("#b48a60", 0.7)} />
    <B s={[0.6, 0.4, 0.015]} p={[0, 0.2, 0]} m={mat("#ffffff", 0.7)} />
    <Q w={0.57} h={0.37} p={[0, 0.2, 0.0078]} m={texMat(textTex(`sign:${P.id}`, P.text ?? "", { w: 420, h: 272, bg: P.color ?? "#fffdf5", fg: "#222", font: FONT_TITLE, size: 76, align: "center", ready }), 1, false, 0.8)} />
  </group>
);

const RENDER: Record<string, React.FC<PV>> = {
  desk: Desk,
  "office-chair": OfficeChair,
  monitor: Monitor,
  keyboard: Keyboard,
  mug: Mug,
  "wall-clock": WallClock,
  "digital-clock": DigitalClock,
  bag: Bag,
  papers: Papers,
  plant: Plant,
  partition: Partition,
  whiteboard: Whiteboard,
  door: Door,
  sofa: Sofa,
  "coffee-table": CoffeeTable,
  tv: Tv,
  rug: Rug,
  "floor-lamp": FloorLamp,
  shelf: Shelf,
  frame: Frame,
  bed: Bed,
  nightstand: Nightstand,
  counter: Counter,
  fridge: Fridge,
  "dining-table": DiningTable,
  chair: Chair,
  jar: Jar,
  plates: Plates,
  phone: Phone,
  box: BoxProp,
  "tiny-item": TinyItem,
  suitcase: Suitcase,
  clothes: Clothes,
  clipboard: Clipboard,
  passport: Passport,
  sign: Sign,
};
export const RENDERED_TYPES = Object.keys(RENDER);

export const PropView: React.FC<PV> = (pv) => {
  const R = RENDER[pv.P.type];
  if (!R || !pv.pp.visible) return null;
  return (
    <group matrix={pv.pp.m} matrixAutoUpdate={false}>
      <R {...pv} />
    </group>
  );
};

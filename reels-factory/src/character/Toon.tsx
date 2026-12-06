import { useMemo } from "react";
import * as THREE from "three";
import { lerp, V3 } from "../lib/anim";
import { Face } from "./face";
import { Build, Look } from "./looks";
import { Hand, LIMB_ORDER, Pose, RIG } from "./rig";

// =============================================================================
// Shared geometry
// =============================================================================
const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, Math.max(0.001, len), 6, 14);
export const G = {
  sphere: new THREE.SphereGeometry(1, 28, 18),
  sphereLo: new THREE.SphereGeometry(1, 14, 10),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 20),
  box: new THREE.BoxGeometry(1, 1, 1),
  cone: new THREE.ConeGeometry(1, 1, 10),
  thigh: capsule(0.098, RIG.thigh - 0.06),
  thighShort: capsule(0.104, 0.12),
  shin: capsule(0.086, RIG.shin - 0.05),
  upperArm: capsule(0.082, RIG.upperArm - 0.06),
  forearm: capsule(0.072, RIG.forearm - 0.05),
  sleeveShort: new THREE.CylinderGeometry(0.098, 0.105, 0.15, 18),
  arc: new THREE.TorusGeometry(0.042, 0.011, 6, 18, Math.PI),
  strand: new THREE.TorusGeometry(0.276, 0.009, 5, 24, 1.9),
  finger: capsule(0.017, 0.035),
  ring: new THREE.TorusGeometry(0.068, 0.009, 8, 28),
  hood: new THREE.TorusGeometry(0.15, 0.065, 10, 24, Math.PI * 1.25),
  skirt: new THREE.CylinderGeometry(0.2, 0.33, 0.36, 24, 1, true),
  cap: (theta: number) => new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, theta),
};
const CAPS = { short: G.cap(1.3), neat: G.cap(1.25), bun: G.cap(1.35), long: G.cap(1.42), bob: G.cap(1.48) };

type MeshP = { g: THREE.BufferGeometry; m: THREE.Material; p?: V3; r?: V3; s?: V3 | number; shadow?: boolean };
export const Mesh: React.FC<MeshP> = ({ g, m, p = [0, 0, 0], r = [0, 0, 0], s = 1, shadow = true }) => (
  <mesh geometry={g} material={m} position={p} rotation={r} scale={typeof s === "number" ? [s, s, s] : s} castShadow={shadow} receiveShadow={shadow} />
);

export const OnHead: React.FC<{ yaw: number; pitch: number; r?: number; children: React.ReactNode }> = ({ yaw, pitch, r = RIG.headR, children }) => (
  <group rotation={[-pitch, yaw, 0, "YXZ"]}>
    <group position={[0, 0, r]}>{children}</group>
  </group>
);

// =============================================================================
// Materials per look
// =============================================================================
const mat = (color: string, roughness = 0.6, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });

function patternTexture(pattern: string, c1: string, c2: string): THREE.Texture | null {
  if (pattern === "plain") return null;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = c1;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = c2;
  if (pattern === "stripes") {
    for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 11, 128);
    g.globalAlpha = 0.35;
    g.fillStyle = "#000";
    for (let x = 14; x < 128; x += 32) g.fillRect(x, 0, 3, 128);
  } else if (pattern === "check") {
    g.globalAlpha = 0.55;
    for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 10, 128);
    for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 10);
  } else if (pattern === "dots") {
    for (let y = 8; y < 128; y += 32)
      for (let x = 8; x < 128; x += 32) {
        g.beginPath();
        g.arc(x + ((y / 32) % 2) * 16, y, 5, 0, Math.PI * 2);
        g.fill();
      }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, pattern === "stripes" ? 1 : 3);
  return tex;
}

const shade = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
};

function makeMaterials(look: Look) {
  const tex = patternTexture(look.top.pattern, look.top.color, look.top.color2);
  const top = tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }) : mat(look.top.color, 0.85);
  const pajamaBottom = look.top.kind === "pajama";
  const bottom = pajamaBottom && tex ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }) : mat(look.bottom.color, 0.8);
  const lightHair = new THREE.Color(look.hair.color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.55;
  return {
    skin: mat(look.skin, 0.55),
    skinShine: mat(shade(look.skin, 1.08), 0.25),
    nose: mat(shade(look.skin, 0.93), 0.5),
    top,
    cuff: mat(look.top.kind === "pajama" ? shade(look.top.color, 0.62) : look.top.kind === "suit" ? look.top.color2 : shade(look.top.color, 0.9), 0.8),
    trim: mat(look.top.color2, 0.7),
    jacket: mat(look.top.color, 0.75),
    bottom,
    hem: mat(shade(look.bottom.color, 0.75), 0.8),
    hair: mat(look.hair.color, 0.8),
    brow: mat(lightHair ? "#8a8079" : shade(look.hair.color, 0.9), 0.8),
    fringe: mat(look.hair.style === "combover" ? "#7d716a" : look.hair.color, 0.95),
    pupil: mat("#151515", 0.2),
    shine: new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    dark: mat("#1c1414", 0.6),
    mouth: mat("#5a1717", 0.6),
    lips: mat(look.lips ?? "#5a1717", 0.5),
    tongue: mat("#e0606d", 0.5),
    teeth: mat("#ffffff", 0.35),
    heart: mat("#ff3b6b", 0.35, { emissive: new THREE.Color("#ff1f4f"), emissiveIntensity: 0.35 }),
    blush: new THREE.MeshBasicMaterial({ color: "#ff6b6b", transparent: true, opacity: 0, depthWrite: false }),
    sweat: mat("#8fd3ff", 0.1, { transparent: true, opacity: 0.85 }),
    tear: mat("#7cc8ff", 0.1, { transparent: true, opacity: 0.8 }),
    feet: mat(look.feet === "bare" ? look.skin : look.feetColor, look.feet === "shoes" ? 0.35 : 0.8),
    sole: mat(look.feet === "shoes" ? "#111" : shade(look.feetColor, 0.7), 0.8),
    tie: mat(look.tie ?? "#333", 0.55),
    apron: mat(look.apron ?? "#fff", 0.85),
    badge: mat("#ffffff", 0.5),
    strap: mat("#2f6fd6", 0.6),
    glasses: mat(look.glasses ?? "#222", 0.4),
  };
}
type Mats = ReturnType<typeof makeMaterials>;

const BUILD: Record<Build, { belly: V3; chest: V3; pelvis: V3 }> = {
  round: { belly: [0.3, 0.29, 0.28], chest: [0.3, 0.23, 0.24], pelvis: [0.26, 0.17, 0.22] },
  regular: { belly: [0.265, 0.27, 0.225], chest: [0.29, 0.22, 0.215], pelvis: [0.245, 0.16, 0.195] },
  slim: { belly: [0.235, 0.26, 0.195], chest: [0.27, 0.21, 0.195], pelvis: [0.225, 0.15, 0.18] },
};

// =============================================================================
// Hands
// =============================================================================
const HandMesh: React.FC<{ shape: Hand; side: 1 | -1; m: Mats }> = ({ shape, side, m }) => {
  const palm: V3 = shape === "open" ? [0.072, 0.085, 0.04] : [0.068, 0.078, 0.062];
  const thumb = <Mesh g={G.sphereLo} m={m.skin} p={[-0.045 * side, 0.005, 0.035]} s={[0.026, 0.038, 0.026]} r={[0, 0, 0.6 * side]} />;
  return (
    <group>
      <Mesh g={G.sphere} m={m.skin} s={palm} />
      {shape === "paw" ? (
        [-0.03, 0, 0.03].map((x, i) => <Mesh key={i} g={G.finger} m={m.skin} p={[x, -0.055, 0.035]} r={[1.2, 0, 0]} />)
      ) : shape === "pinch" ? (
        <>
          <Mesh g={G.finger} m={m.skin} p={[0.01 * side, -0.07, 0.03]} r={[0.5, 0, 0]} />
          <Mesh g={G.finger} m={m.skin} p={[-0.04 * side, -0.05, 0.04]} r={[0.9, 0, 0.6 * side]} />
        </>
      ) : shape === "open" ? (
        <>
          {[-0.035, -0.012, 0.012, 0.035].map((x, i) => (
            <Mesh key={i} g={G.finger} m={m.skin} p={[x, -0.1, 0]} />
          ))}
          <Mesh g={G.finger} m={m.skin} p={[-0.055 * side, -0.02, 0.01]} r={[0, 0, 0.9 * side]} />
        </>
      ) : shape === "point" ? (
        <>
          <Mesh g={G.finger} m={m.skin} p={[0.012 * side, -0.1, 0.012]} s={[1, 1.25, 1]} />
          {thumb}
        </>
      ) : shape === "peace" ? (
        <>
          <Mesh g={G.finger} m={m.skin} p={[0.02 * side, -0.1, 0.01]} r={[0, 0, -0.25 * side]} s={[1, 1.2, 1]} />
          <Mesh g={G.finger} m={m.skin} p={[-0.01 * side, -0.1, 0.01]} r={[0, 0, 0.2 * side]} s={[1, 1.2, 1]} />
          {thumb}
        </>
      ) : shape === "thumb" ? (
        <Mesh g={G.finger} m={m.skin} p={[-0.05 * side, 0.04, 0.03]} r={[0, 0, 0.2 * side]} s={[1.2, 1.3, 1.2]} />
      ) : (
        thumb
      )}
    </group>
  );
};

// =============================================================================
// Head
// =============================================================================
const FRINGE = [1.72, 2.0, 2.28].flatMap((yaw, i) =>
  [1, -1].map((side) => ({ yaw: yaw * side, pitch: 0.14 - i * 0.05, s: 1 - i * 0.12, roll: side * (0.5 + i * 0.4) })),
);

const Cap: React.FC<{ g: THREE.BufferGeometry; m: Mats; tilt?: number; s?: V3 }> = ({ g, m, tilt = -0.5, s = [1.05, 1.045, 1.02] }) => (
  <mesh geometry={g} material={m.hair} rotation={[tilt, 0, 0]} scale={[RIG.headR * s[0], RIG.headR * s[1], RIG.headR * s[2]]} castShadow receiveShadow />
);

const Bangs: React.FC<{ m: Mats; n?: number; pitch?: number; spread?: number; size?: number }> = ({ m, n = 3, pitch = 0.62, spread = 0.5, size = 1 }) => (
  <>
    {Array.from({ length: n }, (_, i) => {
      const u = n === 1 ? 0 : i / (n - 1) - 0.5;
      return (
        <OnHead key={i} yaw={u * spread * 2} pitch={pitch - Math.abs(u) * 0.12} r={RIG.headR + 0.004}>
          <Mesh g={G.sphereLo} m={m.hair} r={[0.3, 0, u * 0.6]} s={[0.075 * size, 0.05 * size, 0.035]} shadow={false} />
        </OnHead>
      );
    })}
  </>
);

const Hair: React.FC<{ look: Look; m: Mats }> = ({ look, m }) => {
  const st = look.hair.style;
  const sideburns = (
    <>
      {[1, -1].map((side) => (
        <OnHead key={side} yaw={1.38 * side} pitch={0.12} r={RIG.headR - 0.005}>
          <Mesh g={G.box} m={m.hair} s={[0.04, 0.09, 0.03]} shadow={false} />
        </OnHead>
      ))}
    </>
  );
  switch (st) {
    case "combover":
      return (
        <>
          {FRINGE.map((h, i) => (
            <OnHead key={i} yaw={h.yaw} pitch={h.pitch} r={RIG.headR - 0.008}>
              <Mesh g={G.sphereLo} m={m.fringe} r={[0, 0, h.roll]} s={[0.052 * h.s, 0.04 * h.s, 0.03]} shadow={false} />
            </OnHead>
          ))}
          {[0.25, 0.05, -0.15].map((rx, i) => (
            <group key={i} rotation={[rx, 0, 0]}>
              <Mesh g={G.strand} m={m.hair} r={[0, 0, Math.PI / 2 - 0.95]} />
            </group>
          ))}
          <Mesh g={G.cone} m={m.hair} p={[0.06, 0.29, -0.1]} r={[-0.5, 0, -0.5]} s={[0.025, 0.12, 0.025]} />
          <Mesh g={G.cone} m={m.hair} p={[-0.05, 0.28, -0.14]} r={[-0.8, 0, 0.4]} s={[0.022, 0.1, 0.022]} />
        </>
      );
    case "bald":
      return (
        <>
          {FRINGE.map((h, i) => (
            <OnHead key={i} yaw={h.yaw} pitch={h.pitch + 0.04} r={RIG.headR - 0.004}>
              <Mesh g={G.sphereLo} m={m.hair} r={[0, 0, h.roll]} s={[0.07 * h.s, 0.055 * h.s, 0.035]} shadow={false} />
            </OnHead>
          ))}
          <OnHead yaw={Math.PI} pitch={0.15} r={RIG.headR - 0.004}>
            <Mesh g={G.sphereLo} m={m.hair} s={[0.16, 0.06, 0.035]} shadow={false} />
          </OnHead>
        </>
      );
    case "short":
      return (
        <>
          <Cap g={CAPS.short} m={m} />
          <Bangs m={m} />
          {sideburns}
        </>
      );
    case "messy":
      return (
        <>
          <Cap g={CAPS.short} m={m} />
          <Bangs m={m} n={4} pitch={0.6} spread={0.55} size={1.1} />
          {sideburns}
          {[
            [0.0, 0.3, 0.02, -0.2, 0.3],
            [0.1, 0.27, -0.08, -0.6, -0.5],
            [-0.12, 0.26, -0.06, -0.5, 0.6],
            [0.04, 0.22, -0.2, -1.2, -0.2],
            [-0.08, 0.18, -0.23, -1.5, 0.4],
            [0.15, 0.2, 0.06, 0.1, -0.9],
            [-0.15, 0.21, 0.07, 0.2, 0.9],
          ].map(([x, y, z, rx, rz], i) => (
            <Mesh key={i} g={G.cone} m={m.hair} p={[x, y, z]} r={[rx, 0, rz]} s={[0.04, 0.12, 0.04]} />
          ))}
        </>
      );
    case "neat":
      return (
        <>
          <Cap g={CAPS.neat} m={m} tilt={-0.45} />
          {/* side-parted swoop over the forehead */}
          <OnHead yaw={0.18} pitch={0.72} r={RIG.headR + 0.012}>
            <Mesh g={G.sphere} m={m.hair} r={[0.2, 0, -0.35]} s={[0.15, 0.06, 0.05]} shadow={false} />
          </OnHead>
          <OnHead yaw={-0.3} pitch={0.8} r={RIG.headR + 0.006}>
            <Mesh g={G.sphereLo} m={m.hair} r={[0.2, 0, 0.2]} s={[0.09, 0.045, 0.04]} shadow={false} />
          </OnHead>
          {sideburns}
        </>
      );
    case "bun":
      return (
        <>
          <Cap g={CAPS.bun} m={m} tilt={-0.42} />
          <Bangs m={m} n={2} pitch={0.66} spread={0.35} />
          <Mesh g={G.sphere} m={m.hair} p={[0, 0.27, -0.13]} s={[0.115, 0.1, 0.11]} />
          <Mesh g={G.cyl} m={m.strap} p={[0, 0.215, -0.1]} r={[-0.6, 0, 0]} s={[0.07, 0.03, 0.07]} shadow={false} />
        </>
      );
    case "long":
      return (
        <>
          <Cap g={CAPS.long} m={m} tilt={-0.38} />
          <Bangs m={m} n={4} pitch={0.62} spread={0.55} />
          <Mesh g={G.sphere} m={m.hair} p={[0, -0.12, -0.12]} s={[0.27, 0.36, 0.14]} />
          {[1, -1].map((side) => (
            <Mesh key={side} g={G.sphere} m={m.hair} p={[0.24 * side, -0.14, -0.02]} r={[0, 0, 0.1 * side]} s={[0.07, 0.26, 0.1]} />
          ))}
        </>
      );
    case "bob":
      return (
        <>
          <Cap g={CAPS.bob} m={m} tilt={-0.32} s={[1.08, 1.06, 1.05]} />
          <Bangs m={m} n={5} pitch={0.55} spread={0.6} size={1.05} />
          {[1, -1].map((side) => (
            <Mesh key={side} g={G.sphere} m={m.hair} p={[0.235 * side, -0.07, -0.03]} r={[0, 0, 0.12 * side]} s={[0.085, 0.17, 0.2]} />
          ))}
          <Mesh g={G.sphere} m={m.hair} p={[0, -0.08, -0.16]} s={[0.25, 0.17, 0.12]} />
        </>
      );
    default:
      return null;
  }
};

const Eye: React.FC<{ side: 1 | -1; f: Face; eyeMat: THREE.Material; m: Mats; lashes: boolean }> = ({ side, f, eyeMat, m, lashes }) => {
  const open = side === 1 ? f.eyeL : f.eyeR;
  const yaw = 0.36 * side;
  const wide = Math.max(1, open);
  switch (f.eyeStyle) {
    case "happy":
    case "closed":
      return (
        <OnHead yaw={yaw} pitch={0.1} r={RIG.headR + 0.002}>
          <Mesh g={G.arc} m={m.dark} p={[0, f.eyeStyle === "closed" ? 0.012 : -0.01, 0.006]} r={[0, 0, f.eyeStyle === "closed" ? Math.PI : 0]} s={[1.05, 0.9, 1]} shadow={false} />
        </OnHead>
      );
    case "squeeze":
      return (
        <OnHead yaw={yaw} pitch={0.1} r={RIG.headR + 0.004}>
          <Mesh g={G.box} m={m.dark} p={[0.012 * -side, 0.016, 0]} r={[0, 0, -0.5 * side]} s={[0.075, 0.016, 0.012]} shadow={false} />
          <Mesh g={G.box} m={m.dark} p={[0.012 * -side, -0.016, 0]} r={[0, 0, 0.5 * side]} s={[0.075, 0.016, 0.012]} shadow={false} />
        </OnHead>
      );
    case "x":
      return (
        <OnHead yaw={yaw} pitch={0.1} r={RIG.headR + 0.004}>
          <Mesh g={G.box} m={m.dark} r={[0, 0, 0.78]} s={[0.09, 0.017, 0.012]} shadow={false} />
          <Mesh g={G.box} m={m.dark} r={[0, 0, -0.78]} s={[0.09, 0.017, 0.012]} shadow={false} />
        </OnHead>
      );
    case "heart":
      return (
        <OnHead yaw={yaw} pitch={0.1} r={RIG.headR + 0.006}>
          <group scale={1 + 0.06 * Math.sin(open * 9)}>
            <Mesh g={G.sphereLo} m={m.heart} p={[-0.022, 0.012, 0]} s={[0.03, 0.03, 0.014]} shadow={false} />
            <Mesh g={G.sphereLo} m={m.heart} p={[0.022, 0.012, 0]} s={[0.03, 0.03, 0.014]} shadow={false} />
            <Mesh g={G.box} m={m.heart} p={[0, -0.012, 0]} r={[0, 0, Math.PI / 4]} s={[0.046, 0.046, 0.014]} shadow={false} />
          </group>
        </OnHead>
      );
    default: {
      const ps = f.pupil / Math.max(1, wide * 0.85);
      return (
        <OnHead yaw={yaw} pitch={0.1} r={RIG.headR - 0.02}>
          <group scale={[wide, Math.max(0.05, open), 1]}>
            <mesh geometry={G.sphere} material={eyeMat} scale={[0.072, 0.088, 0.045]} />
            <group position={[f.look[0] * 0.022, f.look[1] * 0.025, 0.036]} scale={[ps, ps, 1]}>
              <Mesh g={G.sphere} m={m.pupil} s={[0.036, 0.042, 0.018]} shadow={false} />
              <Mesh g={G.sphereLo} m={m.shine} p={[0.012, 0.015, 0.014]} s={0.011} shadow={false} />
              {f.sparkle > 0.02 && (
                <>
                  <Mesh g={G.sphereLo} m={m.shine} p={[-0.012, 0.012, 0.015]} s={0.009 * f.sparkle} shadow={false} />
                  <Mesh g={G.sphereLo} m={m.shine} p={[0.008, -0.014, 0.015]} s={0.006 * f.sparkle} shadow={false} />
                </>
              )}
            </group>
            {lashes &&
              [0, 1].map((k) => (
                <Mesh key={k} g={G.box} m={m.dark} p={[(0.05 + k * 0.012) * side, 0.07 - k * 0.018, 0.02]} r={[0, 0, (0.5 + k * 0.4) * -side]} s={[0.03, 0.008, 0.008]} shadow={false} />
              ))}
          </group>
        </OnHead>
      );
    }
  }
};

const Brow: React.FC<{ side: 1 | -1; f: Face; m: Mats }> = ({ side, f, m }) => (
  <OnHead yaw={0.33 * side} pitch={0.36 + f.brow * 0.09} r={RIG.headR + 0.004}>
    <Mesh g={G.box} m={m.brow} r={[0, 0, side * (-f.browTilt * 0.35 + f.brow * 0.06)]} s={[0.1, 0.026, 0.026]} shadow={false} />
  </OnHead>
);

const Mouth: React.FC<{ f: Face; t: number; m: Mats }> = ({ f, t, m }) => {
  const o = Math.max(0, Math.min(1.2, f.open));
  let w = 0.065;
  let h = 0.012 + o * 0.075;
  let teeth = false;
  let tongue = false;
  switch (f.mouth) {
    case "grin":
      w = 0.11;
      h = 0.035 + o * 0.05;
      teeth = true;
      break;
    case "o":
      w = 0.045;
      h = 0.05 + o * 0.03;
      break;
    case "scream":
      w = 0.085;
      h = 0.1 + o * 0.03 + 0.006 * Math.sin(t * 40);
      tongue = true;
      break;
    case "wavy":
      w = 0.06;
      h = 0.012 + o * 0.05;
      break;
    case "teeth":
      return (
        <OnHead yaw={0} pitch={-0.5} r={RIG.headR - 0.008}>
          <Mesh g={G.box} m={m.mouth} s={[0.11, 0.04 + o * 0.05, 0.02]} shadow={false} />
          <Mesh g={G.box} m={m.teeth} p={[0, 0, 0.006]} s={[0.1, 0.032 + o * 0.03, 0.02]} shadow={false} />
          <Mesh g={G.box} m={m.dark} p={[0, 0, 0.012]} s={[0.1, 0.005, 0.02]} shadow={false} />
        </OnHead>
      );
    default:
      break;
  }
  const arc = (f.mouth === "smile" || f.mouth === "smirk" || f.mouth === "frown") && o < 0.15;
  const closedMat = m.lips;
  return (
    <OnHead yaw={f.mouth === "smirk" ? 0.1 : 0} pitch={-0.5} r={RIG.headR - 0.012}>
      {arc ? (
        <Mesh
          g={G.arc}
          m={closedMat}
          r={[0, 0, f.mouth === "frown" ? 0 : Math.PI + (f.mouth === "smirk" ? 0.35 : 0)]}
          p={[0, f.mouth === "frown" ? -0.012 : 0.012, 0.012]}
          s={[f.mouth === "smirk" ? 0.8 : 1.0, 0.75, 1]}
          shadow={false}
        />
      ) : (
        <group>
          <Mesh g={G.sphere} m={o < 0.05 ? closedMat : m.mouth} s={[w, h, 0.02]} shadow={false} />
          {teeth && <Mesh g={G.box} m={m.teeth} p={[0, h * 0.45, 0.012]} s={[w * 1.4, Math.min(0.025, h * 0.5), 0.01]} shadow={false} />}
          {tongue && <Mesh g={G.sphere} m={m.tongue} p={[0, -h * 0.5, 0.01]} s={[w * 0.6, h * 0.35, 0.012]} shadow={false} />}
        </group>
      )}
    </OnHead>
  );
};

const Glasses: React.FC<{ m: Mats }> = ({ m }) => (
  <>
    {[1, -1].map((side) => (
      <OnHead key={side} yaw={0.36 * side} pitch={0.1} r={RIG.headR + 0.028}>
        <Mesh g={G.ring} m={m.glasses} s={[1.05, 0.9, 1]} shadow={false} />
      </OnHead>
    ))}
    <OnHead yaw={0} pitch={0.12} r={RIG.headR + 0.035}>
      <Mesh g={G.box} m={m.glasses} s={[0.07, 0.014, 0.012]} shadow={false} />
    </OnHead>
    {[1, -1].map((side) => (
      <OnHead key={side} yaw={1.0 * side} pitch={0.12} r={RIG.headR + 0.01}>
        <Mesh g={G.box} m={m.glasses} r={[0, 0.0, 0]} s={[0.012, 0.012, 0.2]} p={[0, 0, -0.05]} shadow={false} />
      </OnHead>
    ))}
  </>
);

const Head: React.FC<{ f: Face; t: number; look: Look; m: Mats }> = ({ f, t, look, m }) => {
  const blushMat = useMemo(() => m.blush.clone(), [m]);
  blushMat.opacity = 0.55 * Math.min(1, f.blush + (look.lips ? 0.12 : 0));
  const eyeMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.3 }), []);
  const showSweat = f.sweat > 0.01;
  return (
    <group>
      <Mesh g={G.sphere} m={m.skin} s={[RIG.headR, RIG.headR * 0.98, RIG.headR * 0.95]} />
      <Mesh g={G.sphere} m={m.skin} p={[0.262, -0.01, -0.01]} s={[0.035, 0.065, 0.05]} />
      <Mesh g={G.sphere} m={m.skin} p={[-0.262, -0.01, -0.01]} s={[0.035, 0.065, 0.05]} />
      <Hair look={look} m={m} />
      {(look.hair.style === "combover" || look.hair.style === "bald") && (
        <OnHead yaw={-0.15} pitch={1.0} r={RIG.headR - 0.006}>
          <Mesh g={G.sphere} m={m.skinShine} s={[0.05, 0.03, 0.01]} shadow={false} />
        </OnHead>
      )}
      <Eye side={1} f={f} eyeMat={eyeMat} m={m} lashes={!!look.lashes} />
      <Eye side={-1} f={f} eyeMat={eyeMat} m={m} lashes={!!look.lashes} />
      <Brow side={1} f={f} m={m} />
      <Brow side={-1} f={f} m={m} />
      <OnHead yaw={0} pitch={-0.12} r={RIG.headR + 0.015}>
        <Mesh g={G.sphere} m={m.nose} s={[0.052, 0.045, 0.045]} />
      </OnHead>
      {look.mustache &&
        [1, -1].map((side) => (
          <OnHead key={side} yaw={0.13 * side} pitch={-0.3} r={RIG.headR + 0.006}>
            <Mesh g={G.sphere} m={m.hair} r={[0, 0, -0.25 * side]} s={[0.075, 0.03, 0.028]} shadow={false} />
          </OnHead>
        ))}
      <Mouth f={f} t={t} m={m} />
      {look.glasses && <Glasses m={m} />}
      {[1, -1].map((side) => (
        <OnHead key={side} yaw={0.62 * side} pitch={-0.16} r={RIG.headR + 0.002}>
          <mesh geometry={G.sphereLo} material={blushMat} scale={[0.055, 0.035, 0.01]} />
        </OnHead>
      ))}
      {showSweat && (
        <OnHead yaw={0.95} pitch={0.35 - ((t * 0.5) % 1) * 0.45} r={RIG.headR + 0.01}>
          <Mesh g={G.sphere} m={m.sweat} s={[0.022 * f.sweat, 0.034 * f.sweat, 0.015]} shadow={false} />
        </OnHead>
      )}
      {f.tears > 0.02 &&
        [1, -1].map((side) => (
          <group key={side}>
            <OnHead yaw={0.36 * side} pitch={-0.12} r={RIG.headR + 0.004}>
              <Mesh g={G.box} m={m.tear} p={[0.0, -0.05 * f.tears, 0]} s={[0.03, 0.12 * f.tears, 0.012]} shadow={false} />
            </OnHead>
            <OnHead yaw={0.38 * side} pitch={-0.05 - ((t * 1.7 + (side > 0 ? 0 : 0.5)) % 1) * 0.5} r={RIG.headR + 0.012}>
              <Mesh g={G.sphereLo} m={m.tear} s={[0.02 * f.tears, 0.028 * f.tears, 0.014]} shadow={false} />
            </OnHead>
          </group>
        ))}
    </group>
  );
};

// =============================================================================
// Body
// =============================================================================
export type ToonProps = {
  look: Look;
  position: V3;
  quaternion: THREE.Quaternion;
  pose: Pose;
  face: Face;
  t: number;
  /** Things held in each hand, in the palm frame (-y along the fingers, +z out of the palm). */
  held?: { L?: React.ReactNode; R?: React.ReactNode };
};

const Arm: React.FC<{ side: 1 | -1; p: Pose; look: Look; m: Mats; held?: React.ReactNode }> = ({ side, p, look, m, held }) => {
  const rot = side === 1 ? p.armL : p.armR;
  const long = look.top.longSleeves;
  return (
    <group position={side === 1 ? RIG.shoulderL : RIG.shoulderR} rotation={[rot[0], rot[1], rot[2], LIMB_ORDER]}>
      <Mesh g={G.sphere} m={look.top.kind === "suit" ? m.jacket : m.top} s={0.098} />
      {long ? (
        <Mesh g={G.upperArm} m={look.top.kind === "suit" ? m.jacket : m.top} p={[0, -RIG.upperArm / 2, 0]} />
      ) : (
        <>
          <Mesh g={G.upperArm} m={m.skin} p={[0, -RIG.upperArm / 2, 0]} />
          <Mesh g={G.sleeveShort} m={m.top} p={[0, -0.07, 0]} />
        </>
      )}
      <group position={[0, -RIG.upperArm, 0]} rotation={[-(side === 1 ? p.elbowL : p.elbowR), 0, 0]}>
        <Mesh g={G.sphereLo} m={long ? (look.top.kind === "suit" ? m.jacket : m.top) : m.skin} s={0.08} />
        <Mesh g={G.forearm} m={long ? (look.top.kind === "suit" ? m.jacket : m.top) : m.skin} p={[0, -RIG.forearm / 2 + 0.01, 0]} />
        {long && <Mesh g={G.cyl} m={m.cuff} p={[0, -RIG.forearm + 0.03, 0]} s={[0.078, 0.04, 0.078]} />}
        <group position={[0, -RIG.forearm, 0]} rotation={side === 1 ? p.wristL : p.wristR}>
          <group position={[0, -0.06, 0.005]}>
            <HandMesh shape={side === 1 ? p.handL : p.handR} side={side} m={m} />
            {held}
          </group>
        </group>
      </group>
    </group>
  );
};

const Foot: React.FC<{ look: Look; m: Mats }> = ({ look, m }) => {
  switch (look.feet) {
    case "shoes":
      return (
        <>
          <Mesh g={G.sphere} m={m.feet} p={[0, -0.025, 0.065]} s={[0.085, 0.065, 0.16]} />
          <Mesh g={G.box} m={m.sole} p={[0, -0.075, 0.07]} s={[0.15, 0.025, 0.3]} />
        </>
      );
    case "socks":
      return (
        <>
          <Mesh g={G.sphere} m={m.feet} p={[0, -0.03, 0.06]} s={[0.078, 0.057, 0.145]} />
          <Mesh g={G.cyl} m={m.feet} p={[0, 0.03, 0]} s={[0.08, 0.08, 0.08]} />
        </>
      );
    case "slippers":
      return (
        <>
          <Mesh g={G.sphere} m={m.skin} p={[0, -0.03, 0.06]} s={[0.072, 0.05, 0.14]} />
          {[-0.04, -0.013, 0.013, 0.04].map((x, i) => (
            <Mesh key={i} g={G.sphereLo} m={m.skin} p={[x, -0.038, 0.19]} s={0.02} />
          ))}
          <Mesh g={G.box} m={m.sole} p={[0, -0.075, 0.07]} s={[0.15, 0.022, 0.3]} />
          <Mesh g={G.cyl} m={m.feet} p={[0, -0.02, 0.09]} r={[0, 0, Math.PI / 2]} s={[0.06, 0.16, 0.07]} />
        </>
      );
    default:
      return (
        <>
          <Mesh g={G.sphere} m={m.skin} p={[0, -0.03, 0.06]} s={[0.075, 0.055, 0.14]} />
          {[-0.04, -0.013, 0.013, 0.04].map((x, i) => (
            <Mesh key={i} g={G.sphereLo} m={m.skin} p={[x, -0.035, 0.19]} s={0.022} />
          ))}
        </>
      );
  }
};

const Leg: React.FC<{ side: 1 | -1; p: Pose; look: Look; m: Mats }> = ({ side, p, look, m }) => {
  const rot = side === 1 ? p.legL : p.legR;
  const kind = look.bottom.kind;
  const thighMat = kind === "skirt" ? m.skin : m.bottom;
  return (
    <group position={side === 1 ? RIG.hipL : RIG.hipR} rotation={[rot[0], rot[1], rot[2], LIMB_ORDER]}>
      {kind === "shorts" ? (
        <>
          <Mesh g={G.thighShort} m={m.bottom} p={[0, -0.08, 0]} />
          <Mesh g={G.thigh} m={m.skin} p={[0, -RIG.thigh / 2 - 0.02, 0]} s={[0.92, 1, 0.92]} />
        </>
      ) : (
        <Mesh g={G.thigh} m={thighMat} p={[0, -RIG.thigh / 2, 0]} />
      )}
      <group position={[0, -RIG.thigh, 0]} rotation={[side === 1 ? p.kneeL : p.kneeR, 0, 0]}>
        <Mesh g={G.sphereLo} m={kind === "pants" ? m.bottom : m.skin} s={0.09} />
        <Mesh g={G.shin} m={kind === "pants" ? m.bottom : m.skin} p={[0, -RIG.shin / 2, 0]} />
        {kind === "pants" && <Mesh g={G.cyl} m={m.hem} p={[0, -RIG.shin + 0.04, 0]} s={[0.092, 0.04, 0.092]} />}
        <group position={[0, -RIG.shin, 0]} rotation={side === 1 ? p.footL : p.footR}>
          <Foot look={look} m={m} />
        </group>
      </group>
    </group>
  );
};

/** Clothing details that sit on the torso (collars, ties, aprons...). Belly frame = spine group. */
const TorsoDetails: React.FC<{ look: Look; m: Mats; b: (typeof BUILD)[Build] }> = ({ look, m, b }) => {
  const front = b.belly[2] + 0.035;
  const k = look.top.kind;
  return (
    <>
      {(k === "pajama" || k === "shirt" || k === "cardigan") &&
        [0.24, 0.12, 0.0].map((y, i) => <Mesh key={i} g={G.sphereLo} m={k === "cardigan" ? m.trim : m.badge} p={[0, y, front - 0.012 - Math.abs(y - 0.12) * 0.1]} s={[0.018, 0.018, 0.01]} shadow={false} />)}
      {k === "hoodie" && <Mesh g={G.box} m={m.cuff} p={[0, 0.04, front - 0.03]} r={[-0.15, 0, 0]} s={[0.26, 0.12, 0.04]} shadow={false} />}
      {k === "cardigan" && <Mesh g={G.box} m={m.trim} p={[0, 0.22, front - 0.04]} r={[-0.35, 0, 0]} s={[0.09, 0.16, 0.02]} shadow={false} />}
      {look.apron && (
        <>
          <Mesh g={G.box} m={m.apron} p={[0, 0.02, front - 0.01]} r={[-0.08, 0, 0]} s={[0.36, 0.46, 0.02]} />
          <Mesh g={G.box} m={m.apron} p={[0, 0.3, front - 0.07]} r={[-0.5, 0, 0]} s={[0.24, 0.14, 0.02]} />
        </>
      )}
      {look.tie && (
        <>
          <Mesh g={G.box} m={m.tie} p={[0, 0.2, front - 0.005]} r={[-0.12, 0, 0]} s={[0.07, 0.2, 0.02]} />
          <Mesh g={G.cone} m={m.tie} p={[0, 0.05, front - 0.02]} r={[Math.PI - 0.25, 0, 0]} s={[0.05, 0.1, 0.02]} />
        </>
      )}
      {look.badge && (
        <>
          <Mesh g={G.box} m={m.strap} p={[0.07, 0.26, front - 0.03]} r={[-0.3, 0, -0.35]} s={[0.018, 0.2, 0.01]} shadow={false} />
          <Mesh g={G.box} m={m.strap} p={[-0.07, 0.26, front - 0.03]} r={[-0.3, 0, 0.35]} s={[0.018, 0.2, 0.01]} shadow={false} />
          <Mesh g={G.box} m={m.badge} p={[0, 0.13, front + 0.004]} r={[-0.15, 0, 0]} s={[0.085, 0.11, 0.012]} />
          <Mesh g={G.box} m={m.strap} p={[0, 0.16, front + 0.012]} r={[-0.15, 0, 0]} s={[0.06, 0.02, 0.006]} shadow={false} />
        </>
      )}
    </>
  );
};

const ChestDetails: React.FC<{ look: Look; m: Mats; b: (typeof BUILD)[Build] }> = ({ look, m, b }) => {
  const k = look.top.kind;
  const z = b.chest[2];
  return (
    <>
      {/* neckline / collar */}
      {k === "pajama" && <Mesh g={G.cyl} m={m.cuff} p={[0, 0.25, 0.0]} s={[0.12, 0.05, 0.11]} />}
      {(k === "tee" || k === "hoodie") && <Mesh g={G.cyl} m={m.cuff} p={[0, 0.24, 0.0]} s={[0.115, 0.05, 0.105]} />}
      {(k === "shirt" || k === "suit" || k === "polo") && (
        <>
          <Mesh g={G.cyl} m={k === "suit" ? m.trim : m.top} p={[0, 0.25, 0.0]} s={[0.115, 0.06, 0.105]} />
          {[1, -1].map((side) => (
            <Mesh key={side} g={G.box} m={k === "suit" ? m.trim : m.top} p={[0.05 * side, 0.255, z * 0.42]} r={[-0.5, 0.5 * side, 0.6 * side]} s={[0.08, 0.05, 0.015]} shadow={false} />
          ))}
        </>
      )}
      {k === "suit" && (
        <>
          <Mesh g={G.box} m={m.trim} p={[0, 0.12, z - 0.02]} r={[-0.25, 0, 0]} s={[0.13, 0.2, 0.03]} shadow={false} />
          {[1, -1].map((side) => (
            <Mesh key={side} g={G.box} m={m.cuff === m.trim ? m.jacket : m.jacket} p={[0.075 * side, 0.1, z - 0.005]} r={[-0.25, 0, 0.35 * side]} s={[0.05, 0.24, 0.025]} shadow={false} />
          ))}
        </>
      )}
      {k === "cardigan" && <Mesh g={G.box} m={m.trim} p={[0, 0.17, z - 0.03]} r={[-0.3, 0, 0]} s={[0.1, 0.12, 0.02]} shadow={false} />}
      {k === "hoodie" && (
        <>
          <Mesh g={G.hood} m={m.top} p={[0, 0.24, -0.1]} r={[Math.PI / 2 + 0.35, 0, Math.PI * 0.125 + Math.PI]} />
          {[1, -1].map((side) => (
            <Mesh key={side} g={G.cyl} m={m.badge} p={[0.04 * side, 0.12, z + 0.005]} s={[0.007, 0.12, 0.007]} shadow={false} />
          ))}
        </>
      )}
      {k === "shirt" && <Mesh g={G.box} m={m.cuff} p={[0.1, 0.1, z - 0.012]} r={[-0.2, 0, 0]} s={[0.07, 0.06, 0.01]} shadow={false} />}
    </>
  );
};

/** A cartoon person: the rig dressed in a look, posed, with a live face. */
export const Toon: React.FC<ToonProps> = ({ look, position, quaternion, pose: p, face: f, t, held }) => {
  const m = useMemo(() => makeMaterials(look), [look]);
  const b = BUILD[look.build];
  // the blood drains from the face when shocked
  const pale = f.pale;
  m.skin.color.set(look.skin).lerp(new THREE.Color("#c9d6e6"), lerp(0, 0.55, Math.min(1, pale)));
  const torsoMat = look.top.kind === "suit" ? m.jacket : m.top;
  return (
    <group position={position} quaternion={quaternion}>
      <group rotation={p.lean}>
        <group position={RIG.pelvis} rotation={p.pelvis}>
          <Mesh g={G.sphere} m={m.bottom} p={[0, 0.02, 0]} s={b.pelvis} />
          {look.bottom.kind === "skirt" && <Mesh g={G.skirt} m={m.bottom} p={[0, -0.14, 0]} s={[b.pelvis[0] / 0.24, 1, b.pelvis[2] / 0.24]} />}
          <Leg side={1} p={p} look={look} m={m} />
          <Leg side={-1} p={p} look={look} m={m} />
          <group position={RIG.spine} rotation={p.spine}>
            <Mesh g={G.sphere} m={torsoMat} p={[0, 0.16, 0.035]} s={b.belly} />
            <TorsoDetails look={look} m={m} b={b} />
            <group position={RIG.chest} rotation={p.chest}>
              <Mesh g={G.sphere} m={torsoMat} p={[0, 0.05, 0]} s={b.chest} />
              <ChestDetails look={look} m={m} b={b} />
              <group position={RIG.neck} rotation={p.neck}>
                <Mesh g={G.cyl} m={m.skin} s={[0.09, 0.14, 0.09]} />
                <group position={RIG.head}>
                  <Head f={f} t={t} look={look} m={m} />
                </group>
              </group>
              <Arm side={1} p={p} look={look} m={m} held={held?.L} />
              <Arm side={-1} p={p} look={look} m={m} held={held?.R} />
            </group>
          </group>
        </group>
      </group>
    </group>
  );
};

import { useMemo } from "react";
import * as THREE from "three";
import { V3 } from "../lib/anim";
import { Face } from "./face";
import { Hand, LIMB_ORDER, Pose, RIG } from "./rig";

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------
const mat = (color: string, roughness = 0.6, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });

const stripeTexture = (() => {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#8fc3ef";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#f4f9ff";
  for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 11, 128);
  g.fillStyle = "#5e93c8";
  for (let x = 14; x < 128; x += 32) g.fillRect(x, 0, 3, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  return tex;
})();

/** Fried-chicken crust: lumpy golden noise. */
const crustTexture = (() => {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#b8681f";
  g.fillRect(0, 0, 128, 128);
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 420; i++) {
    const x = r() * 128;
    const y = r() * 128;
    const rad = 2 + r() * 6;
    g.fillStyle = r() < 0.5 ? "#d99234" : r() < 0.6 ? "#8a4512" : "#e8ad52";
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
})();

export const GM = {
  skin: mat("#f0bf98", 0.55),
  skinShine: mat("#f6d2b0", 0.25),
  nose: mat("#eda07f", 0.5),
  pj: new THREE.MeshStandardMaterial({ map: stripeTexture, roughness: 0.85 }),
  pjDark: mat("#4f80b5", 0.85),
  shirt: mat("#f7f7f2", 0.6),
  hair: mat("#2b211c", 0.8),
  fringe: mat("#7d716a", 0.95),
  pupil: mat("#151515", 0.2),
  shine: new THREE.MeshBasicMaterial({ color: "#ffffff" }),
  dark: mat("#1c1414", 0.6),
  mouth: mat("#5a1717", 0.6),
  tongue: mat("#e0606d", 0.5),
  teeth: mat("#ffffff", 0.35),
  blush: new THREE.MeshBasicMaterial({ color: "#ff6b6b", transparent: true, opacity: 0, depthWrite: false }),
  sweat: mat("#8fd3ff", 0.1, { transparent: true, opacity: 0.85 }),
  crust: new THREE.MeshStandardMaterial({ map: crustTexture, roughness: 0.55 }),
  bone: mat("#efe6d2", 0.5),
};

const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, Math.max(0.001, len), 6, 14);
export const G = {
  sphere: new THREE.SphereGeometry(1, 28, 18),
  sphereLo: new THREE.SphereGeometry(1, 14, 10),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 20),
  box: new THREE.BoxGeometry(1, 1, 1),
  cone: new THREE.ConeGeometry(1, 1, 10),
  thigh: capsule(0.098, RIG.thigh - 0.06),
  shin: capsule(0.086, RIG.shin - 0.05),
  upperArm: capsule(0.082, RIG.upperArm - 0.06),
  forearm: capsule(0.072, RIG.forearm - 0.05),
  arc: new THREE.TorusGeometry(0.042, 0.011, 6, 18, Math.PI),
  strand: new THREE.TorusGeometry(0.276, 0.009, 5, 24, 1.9),
  finger: capsule(0.017, 0.035),
};

// ---------------------------------------------------------------------------
type MeshP = { g: THREE.BufferGeometry; m: THREE.Material; p?: V3; r?: V3; s?: V3 | number; shadow?: boolean };
export const Mesh: React.FC<MeshP> = ({ g, m, p = [0, 0, 0], r = [0, 0, 0], s = 1, shadow = true }) => (
  <mesh geometry={g} material={m} position={p} rotation={r} scale={typeof s === "number" ? [s, s, s] : s} castShadow={shadow} receiveShadow={shadow} />
);

/** What is left of his hair: small greying tufts just behind each ear. */
const FRINGE = [1.72, 2.0, 2.28].flatMap((yaw, i) =>
  [1, -1].map((side) => ({ yaw: yaw * side, pitch: 0.14 - i * 0.05, s: 1 - i * 0.12, roll: side * (0.5 + i * 0.4) })),
);

const OnHead: React.FC<{ yaw: number; pitch: number; r?: number; children: React.ReactNode }> = ({ yaw, pitch, r = RIG.headR, children }) => (
  <group rotation={[-pitch, yaw, 0, "YXZ"]}>
    <group position={[0, 0, r]}>{children}</group>
  </group>
);

/** A crispy drumstick, held at the bone; the meat points along -y of the hand. */
export const Drumstick: React.FC<{ bitten?: number }> = ({ bitten = 0 }) => (
  <group>
    <Mesh g={G.cyl} m={GM.bone} p={[0, 0.02, 0]} s={[0.014, 0.09, 0.014]} />
    <Mesh g={G.sphereLo} m={GM.bone} p={[0.012, 0.07, 0]} s={0.019} />
    <Mesh g={G.sphereLo} m={GM.bone} p={[-0.012, 0.07, 0]} s={0.019} />
    <Mesh g={G.sphere} m={GM.crust} p={[0, -0.085, 0]} s={[0.058, 0.1, 0.055]} />
    <Mesh g={G.sphereLo} m={GM.crust} p={[0.03, -0.06, 0.03]} s={0.03} />
    <Mesh g={G.sphereLo} m={GM.crust} p={[-0.032, -0.1, -0.02]} s={0.032} />
    {bitten > 0 && <Mesh g={G.sphere} m={GM.bone} p={[0, -0.15, 0.03]} s={[0.035, 0.03 * bitten, 0.02]} />}
  </group>
);

const HandMesh: React.FC<{ shape: Hand; side: 1 | -1 }> = ({ shape, side }) => {
  const palm: V3 = shape === "open" ? [0.072, 0.085, 0.04] : [0.068, 0.078, 0.062];
  return (
    <group position={[0, -0.06, 0.005]}>
      <Mesh g={G.sphere} m={GM.skin} s={palm} />
      {shape === "paw" ? (
        // fingers curled down and forward: cartoon "sneaking" paws
        [-0.03, 0, 0.03].map((x, i) => <Mesh key={i} g={G.finger} m={GM.skin} p={[x, -0.055, 0.035]} r={[1.2, 0, 0]} />)
      ) : shape === "pinch" ? (
        <>
          <Mesh g={G.finger} m={GM.skin} p={[0.01 * side, -0.07, 0.03]} r={[0.5, 0, 0]} />
          <Mesh g={G.finger} m={GM.skin} p={[-0.04 * side, -0.05, 0.04]} r={[0.9, 0, 0.6 * side]} />
        </>
      ) : shape === "open" ? (
        [-0.035, -0.012, 0.012, 0.035].map((x, i) => <Mesh key={i} g={G.finger} m={GM.skin} p={[x, -0.1, 0]} />)
      ) : (
        <Mesh g={G.sphereLo} m={GM.skin} p={[-0.045 * side, 0.005, 0.035]} s={[0.026, 0.038, 0.026]} r={[0, 0, 0.6 * side]} />
      )}
    </group>
  );
};

// ---------------------------------------------------------------------------
// Face
// ---------------------------------------------------------------------------
const Eye: React.FC<{ side: 1 | -1; f: Face; eyeMat: THREE.Material }> = ({ side, f, eyeMat }) => {
  const open = side === 1 ? f.eyeL : f.eyeR;
  const yaw = 0.36 * side;
  const wide = Math.max(1, open);
  if (f.eyeStyle === "happy") {
    return (
      <OnHead yaw={yaw} pitch={0.1} r={RIG.headR + 0.002}>
        <Mesh g={G.arc} m={GM.dark} p={[0, -0.01, 0.006]} s={[1.05, 0.9, 1]} shadow={false} />
      </OnHead>
    );
  }
  if (f.eyeStyle === "squeeze") {
    return (
      <OnHead yaw={yaw} pitch={0.1} r={RIG.headR + 0.004}>
        <Mesh g={G.box} m={GM.dark} p={[0.012 * -side, 0.016, 0]} r={[0, 0, -0.5 * side]} s={[0.075, 0.016, 0.012]} shadow={false} />
        <Mesh g={G.box} m={GM.dark} p={[0.012 * -side, -0.016, 0]} r={[0, 0, 0.5 * side]} s={[0.075, 0.016, 0.012]} shadow={false} />
      </OnHead>
    );
  }
  const pupilVis = 1 - f.glow;
  return (
    <OnHead yaw={yaw} pitch={0.1} r={RIG.headR - 0.02}>
      <group scale={[wide, Math.max(0.05, open), 1]}>
        <mesh geometry={G.sphere} material={eyeMat} scale={[0.072, 0.088, 0.045]} />
        {pupilVis > 0.05 && (
          <group position={[f.look[0] * 0.022, f.look[1] * 0.025, 0.036]} scale={[(f.pupil / Math.max(1, wide * 0.85)) * pupilVis, (f.pupil / Math.max(1, wide * 0.85)) * pupilVis, 1]}>
            <Mesh g={G.sphere} m={GM.pupil} s={[0.036, 0.042, 0.018]} shadow={false} />
            <Mesh g={G.sphereLo} m={GM.shine} p={[0.012, 0.015, 0.014]} s={0.011} shadow={false} />
            {f.sparkle > 0.02 && (
              <>
                <Mesh g={G.sphereLo} m={GM.shine} p={[-0.012, 0.012, 0.015]} s={0.009 * f.sparkle} shadow={false} />
                <Mesh g={G.sphereLo} m={GM.shine} p={[0.008, -0.014, 0.015]} s={0.006 * f.sparkle} shadow={false} />
              </>
            )}
          </group>
        )}
      </group>
    </OnHead>
  );
};

const Brow: React.FC<{ side: 1 | -1; f: Face }> = ({ side, f }) => (
  <OnHead yaw={0.33 * side} pitch={0.36 + f.brow * 0.09} r={RIG.headR + 0.004}>
    <Mesh g={G.box} m={GM.hair} r={[0, 0, side * (-f.browTilt * 0.35 + f.brow * 0.06)]} s={[0.1, 0.026, 0.026]} shadow={false} />
  </OnHead>
);

const Mouth: React.FC<{ f: Face; t: number }> = ({ f, t }) => {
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
    default:
      break;
  }
  const arc = (f.mouth === "smile" || f.mouth === "smirk") && o < 0.15;
  return (
    <OnHead yaw={f.mouth === "smirk" ? 0.1 : 0} pitch={-0.5} r={RIG.headR - 0.012}>
      {arc ? (
        <Mesh g={G.arc} m={GM.mouth} r={[0, 0, Math.PI + (f.mouth === "smirk" ? 0.35 : 0)]} p={[0, 0.012, 0.012]} s={[f.mouth === "smirk" ? 0.8 : 1.0, 0.75, 1]} shadow={false} />
      ) : (
        <group>
          <Mesh g={G.sphere} m={GM.mouth} s={[w, h, 0.02]} shadow={false} />
          {teeth && <Mesh g={G.box} m={GM.teeth} p={[0, h * 0.45, 0.012]} s={[w * 1.4, Math.min(0.025, h * 0.5), 0.01]} shadow={false} />}
          {tongue && <Mesh g={G.sphere} m={GM.tongue} p={[0, -h * 0.5, 0.01]} s={[w * 0.6, h * 0.35, 0.012]} shadow={false} />}
        </group>
      )}
    </OnHead>
  );
};

const Head: React.FC<{ f: Face; t: number }> = ({ f, t }) => {
  const blushMat = useMemo(() => GM.blush.clone(), []);
  blushMat.opacity = 0.55 * f.blush;
  const eyeMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.3, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0 }), []);
  eyeMat.emissiveIntensity = 2.2 * f.glow;
  return (
    <group>
      <Mesh g={G.sphere} m={GM.skin} s={[RIG.headR, RIG.headR * 0.98, RIG.headR * 0.95]} />
      <Mesh g={G.sphere} m={GM.skin} p={[0.262, -0.01, -0.01]} s={[0.035, 0.065, 0.05]} />
      <Mesh g={G.sphere} m={GM.skin} p={[-0.262, -0.01, -0.01]} s={[0.035, 0.065, 0.05]} />
      {FRINGE.map((h, i) => (
        <OnHead key={i} yaw={h.yaw} pitch={h.pitch} r={RIG.headR - 0.008}>
          <Mesh g={G.sphereLo} m={GM.fringe} r={[0, 0, h.roll]} s={[0.052 * h.s, 0.04 * h.s, 0.03]} shadow={false} />
        </OnHead>
      ))}
      {/* comb-over strands + bed-head tufts */}
      {[0.25, 0.05, -0.15].map((rx, i) => (
        <group key={i} rotation={[rx, 0, 0]}>
          <Mesh g={G.strand} m={GM.hair} r={[0, 0, Math.PI / 2 - 0.95]} />
        </group>
      ))}
      <Mesh g={G.cone} m={GM.hair} p={[0.06, 0.29, -0.1]} r={[-0.5, 0, -0.5]} s={[0.025, 0.12, 0.025]} />
      <Mesh g={G.cone} m={GM.hair} p={[-0.05, 0.28, -0.14]} r={[-0.8, 0, 0.4]} s={[0.022, 0.1, 0.022]} />
      <OnHead yaw={-0.15} pitch={1.0} r={RIG.headR - 0.004}>
        <Mesh g={G.sphere} m={GM.skinShine} s={[0.05, 0.03, 0.01]} shadow={false} />
      </OnHead>
      <Eye side={1} f={f} eyeMat={eyeMat} />
      <Eye side={-1} f={f} eyeMat={eyeMat} />
      <Brow side={1} f={f} />
      <Brow side={-1} f={f} />
      <OnHead yaw={0} pitch={-0.12} r={RIG.headR + 0.015}>
        <Mesh g={G.sphere} m={GM.nose} s={[0.052, 0.045, 0.045]} />
      </OnHead>
      <OnHead yaw={0.13} pitch={-0.3} r={RIG.headR + 0.006}>
        <Mesh g={G.sphere} m={GM.hair} r={[0, 0, -0.25]} s={[0.075, 0.03, 0.028]} shadow={false} />
      </OnHead>
      <OnHead yaw={-0.13} pitch={-0.3} r={RIG.headR + 0.006}>
        <Mesh g={G.sphere} m={GM.hair} r={[0, 0, 0.25]} s={[0.075, 0.03, 0.028]} shadow={false} />
      </OnHead>
      <Mouth f={f} t={t} />
      <OnHead yaw={0.62} pitch={-0.16} r={RIG.headR + 0.002}>
        <mesh geometry={G.sphereLo} material={blushMat} scale={[0.055, 0.035, 0.01]} />
      </OnHead>
      <OnHead yaw={-0.62} pitch={-0.16} r={RIG.headR + 0.002}>
        <mesh geometry={G.sphereLo} material={blushMat} scale={[0.055, 0.035, 0.01]} />
      </OnHead>
      {f.sweat > 0.01 && (
        <OnHead yaw={0.95} pitch={0.35 - ((t * 0.5) % 1) * 0.45} r={RIG.headR + 0.01}>
          <Mesh g={G.sphere} m={GM.sweat} s={[0.022 * f.sweat, 0.034 * f.sweat, 0.015]} shadow={false} />
        </OnHead>
      )}
    </group>
  );
};

// ---------------------------------------------------------------------------
// Body
// ---------------------------------------------------------------------------
export type Extras = {
  drumstick?: boolean; // held in the right hand
  bitten?: number;
};

export type GuyProps = { position: V3; quaternion: THREE.Quaternion; pose: Pose; face: Face; t: number; extras?: Extras };

const Arm: React.FC<{ side: 1 | -1; p: Pose; ex: Extras }> = ({ side, p, ex }) => {
  const rot = side === 1 ? p.armL : p.armR;
  return (
    <group position={side === 1 ? RIG.shoulderL : RIG.shoulderR} rotation={[rot[0], rot[1], rot[2], LIMB_ORDER]}>
      <Mesh g={G.sphere} m={GM.pj} s={0.098} />
      <Mesh g={G.upperArm} m={GM.pj} p={[0, -RIG.upperArm / 2, 0]} />
      <group position={[0, -RIG.upperArm, 0]} rotation={[-(side === 1 ? p.elbowL : p.elbowR), 0, 0]}>
        <Mesh g={G.sphereLo} m={GM.pj} s={0.08} />
        <Mesh g={G.forearm} m={GM.pj} p={[0, -RIG.forearm / 2 + 0.01, 0]} />
        <Mesh g={G.cyl} m={GM.pjDark} p={[0, -RIG.forearm + 0.03, 0]} s={[0.078, 0.04, 0.078]} />
        <group position={[0, -RIG.forearm, 0]} rotation={side === 1 ? p.wristL : p.wristR}>
          <HandMesh shape={side === 1 ? p.handL : p.handR} side={side} />
          {side === -1 && ex.drumstick && (
            <group position={[0, -0.075, 0.045]} rotation={[-1.25, 0, 0]}>
              <Drumstick bitten={ex.bitten} />
            </group>
          )}
        </group>
      </group>
    </group>
  );
};

const Leg: React.FC<{ side: 1 | -1; p: Pose }> = ({ side, p }) => {
  const rot = side === 1 ? p.legL : p.legR;
  return (
    <group position={side === 1 ? RIG.hipL : RIG.hipR} rotation={[rot[0], rot[1], rot[2], LIMB_ORDER]}>
      <Mesh g={G.thigh} m={GM.pj} p={[0, -RIG.thigh / 2, 0]} />
      <group position={[0, -RIG.thigh, 0]} rotation={[side === 1 ? p.kneeL : p.kneeR, 0, 0]}>
        <Mesh g={G.sphereLo} m={GM.pj} s={0.09} />
        <Mesh g={G.shin} m={GM.pj} p={[0, -RIG.shin / 2, 0]} />
        <Mesh g={G.cyl} m={GM.pjDark} p={[0, -RIG.shin + 0.04, 0]} s={[0.092, 0.04, 0.092]} />
        <group position={[0, -RIG.shin, 0]} rotation={side === 1 ? p.footL : p.footR}>
          {/* bare feet */}
          <Mesh g={G.sphere} m={GM.skin} p={[0, -0.03, 0.06]} s={[0.075, 0.055, 0.14]} />
          {[-0.04, -0.013, 0.013, 0.04].map((x, i) => (
            <Mesh key={i} g={G.sphereLo} m={GM.skin} p={[x, -0.035, 0.19]} s={0.022} />
          ))}
        </group>
      </group>
    </group>
  );
};

export const Guy: React.FC<GuyProps> = ({ position, quaternion, pose: p, face: f, t, extras = {} }) => (
  <group position={position} quaternion={quaternion}>
    <group rotation={p.lean}>
      <group position={RIG.pelvis} rotation={p.pelvis}>
        <Mesh g={G.sphere} m={GM.pj} p={[0, 0.02, 0]} s={[0.26, 0.17, 0.22]} />
        <Leg side={1} p={p} />
        <Leg side={-1} p={p} />
        <group position={RIG.spine} rotation={p.spine}>
          <Mesh g={G.sphere} m={GM.pj} p={[0, 0.16, 0.035]} s={[0.3, 0.29, 0.28]} />
          {[0.24, 0.12, 0.0].map((y, i) => (
            <Mesh key={i} g={G.sphereLo} m={GM.shirt} p={[0, y, 0.31]} s={[0.018, 0.018, 0.01]} shadow={false} />
          ))}
          <group position={RIG.chest} rotation={p.chest}>
            <Mesh g={G.sphere} m={GM.pj} p={[0, 0.05, 0]} s={[0.3, 0.23, 0.24]} />
            <Mesh g={G.cyl} m={GM.pjDark} p={[0, 0.25, 0.0]} s={[0.12, 0.05, 0.11]} />
            <group position={RIG.neck} rotation={p.neck}>
              <Mesh g={G.cyl} m={GM.skin} s={[0.09, 0.14, 0.09]} />
              <group position={RIG.head}>
                <Head f={f} t={t} />
              </group>
            </group>
            <Arm side={1} p={p} ex={extras} />
            <Arm side={-1} p={p} ex={extras} />
          </group>
        </group>
      </group>
    </group>
  </group>
);

import { useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { CHICKEN_BOX, drumstickInHand, fridgeDoorAngle, fridgeLight, noteFlip, saladPos } from "../character/performance";
import { Drumstick } from "../character/Guy";
import { V3 } from "../lib/anim";
import { FONT_SUB } from "../fonts";
import { B } from "./Apartment";
import { DOOR_W, FRIDGE, HALF_SHELF_Z, HINGE, NOTE_LOCAL, SHELVES } from "./layout";
import { labelTexture, noteTexture } from "./textures";

const std = (color: string, roughness = 0.6, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });

const FM = {
  shell: std("#c9ccd0", 0.32, { metalness: 0.55 }), // brushed-silver finish
  gasket: std("#2a2c30", 0.7),
  handle: std("#e4e6e9", 0.2, { metalness: 0.9 }),
  liner: std("#f4f7fb", 0.4, { emissive: new THREE.Color("#dbe8ff"), emissiveIntensity: 0 }),
  shelf: new THREE.MeshStandardMaterial({ color: "#e6f2ff", roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false }),
  trim: std("#cfd6df", 0.3),
  binPlastic: new THREE.MeshStandardMaterial({ color: "#eaf4ff", roughness: 0.15, transparent: true, opacity: 0.45, depthWrite: false }),
  egg: std("#f1e3cc", 0.7),
  milk: std("#f7f7f2", 0.5),
  milkBlue: std("#3f7fd0", 0.5),
  bottle: new THREE.MeshStandardMaterial({ color: "#bfe3ff", roughness: 0.05, transparent: true, opacity: 0.55 }),
  cap: std("#2c6cc4", 0.4),
  sauce: std("#b8321f", 0.4),
  kimchi: new THREE.MeshStandardMaterial({ color: "#d8452c", roughness: 0.6, transparent: true, opacity: 0.85 }),
  lid: new THREE.MeshStandardMaterial({ color: "#f3f8ff", roughness: 0.15, transparent: true, opacity: 0.35, depthWrite: false }),
  lettuce: std("#6fbf4a", 0.7),
  lettuceDark: std("#3f8f34", 0.7),
  tomato: std("#e0392b", 0.4),
  box: std("#f6f1e7", 0.8),
  boxRed: std("#d7261e", 0.7),
  paper: std("#efe2c4", 0.9),
  cream: std("#fbf6ee", 0.6),
  sponge: std("#f0cf8a", 0.8),
  berry: std("#e3263b", 0.35),
  can: std("#d9dde2", 0.25, { metalness: 0.8 }),
  canBand: std("#1f5fb4", 0.4),
  magnet: std("#ff5a5a", 0.4),
  yogurt: std("#fbe9a6", 0.5),
  jar: new THREE.MeshStandardMaterial({ color: "#c98a2c", roughness: 0.2, transparent: true, opacity: 0.8 }),
};

const CYL = new THREE.CylinderGeometry(1, 1, 1, 24);
const SPH = new THREE.SphereGeometry(1, 20, 14);
const DOOR_PANEL = new RoundedBoxGeometry(DOOR_W, 1.06, 0.047, 3, 0.012);
const DRAWER = new RoundedBoxGeometry(FRIDGE.x1 - FRIDGE.x0 - 0.02, 0.74, 0.06, 3, 0.012);
const CAKE = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(0.11, -0.035);
  s.lineTo(0.11, 0.035);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }).rotateX(-Math.PI / 2);
})();

const FRONT = FRIDGE.z0 + FRIDGE.d; // -1.95
const IN = { x0: FRIDGE.x0 + 0.04, x1: FRIDGE.x1 - 0.04, y0: FRIDGE.doorY0 + 0.02, y1: FRIDGE.h - 0.04, z0: FRIDGE.z0 + 0.04, z1: FRONT };

const Shelves: React.FC = () => (
  <group>
    {SHELVES.map((y, i) => {
      const z1 = i === 0 ? IN.z1 - 0.03 : HALF_SHELF_Z;
      return (
        <group key={i}>
          <B p={[(IN.x0 + IN.x1) / 2, y, (IN.z0 + z1) / 2]} s={[IN.x1 - IN.x0 - 0.01, 0.008, z1 - IN.z0]} m={FM.shelf} cast={false} />
          <B p={[(IN.x0 + IN.x1) / 2, y + 0.002, z1]} s={[IN.x1 - IN.x0 - 0.01, 0.018, 0.012]} m={FM.trim} cast={false} />
        </group>
      );
    })}
    {/* crisper drawer */}
    <B p={[(IN.x0 + IN.x1) / 2, IN.y0 + 0.09, (IN.z0 + IN.z1) / 2 + 0.02]} s={[IN.x1 - IN.x0 - 0.02, 0.17, IN.z1 - IN.z0 - 0.08]} m={FM.binPlastic} cast={false} />
    {[2.98, 3.12, 3.33, 3.5].map((x, i) => (
      <B key={i} p={[x, IN.y0 + 0.06, -2.3 + (i % 2) * 0.12]} s={[0.06, 0.05, 0.06]} m={i % 2 ? FM.tomato : FM.lettuceDark} g={SPH} cast={false} />
    ))}
  </group>
);

/** Food: what the hunter will (not) choose. */
const Food: React.FC<{ t: number; ready: boolean }> = ({ t, ready }) => {
  const chickenLabel = useMemo(
    () =>
      labelTexture(ready, 256, 96, (g) => {
        g.fillStyle = "#d7261e";
        g.fillRect(0, 0, 256, 96);
        g.fillStyle = "#fff8e8";
        g.font = `700 58px "${FONT_SUB}"`;
        g.textAlign = "center";
        g.fillText("치킨", 128, 70);
      }),
    [ready],
  );
  const saladLabel = useMemo(
    () =>
      labelTexture(ready, 256, 64, (g) => {
        g.fillStyle = "#e9f6de";
        g.fillRect(0, 0, 256, 64);
        g.fillStyle = "#3c7a2a";
        g.font = `700 40px "${FONT_SUB}"`;
        g.textAlign = "center";
        g.fillText("샐러드", 128, 47);
      }),
    [ready],
  );
  const chickenMat = useMemo(() => new THREE.MeshStandardMaterial({ map: chickenLabel, roughness: 0.7 }), [chickenLabel]);
  const saladMat = useMemo(() => new THREE.MeshStandardMaterial({ map: saladLabel, roughness: 0.5 }), [saladLabel]);
  const taken = drumstickInHand(t);
  const sp = saladPos(t);
  const salad: V3 = [sp.x, SHELVES[0] + 0.004, sp.z];
  const box: V3 = [CHICKEN_BOX.x, SHELVES[0] + 0.004, CHICKEN_BOX.z];
  return (
    <group>
      {/* salad bowl with a clear lid, front-left on the lower shelf */}
      <group position={salad}>
        <B p={[0, 0.04, 0]} s={[0.1, 0.08, 0.1]} m={FM.lid} g={CYL} cast={false} />
        {[
          [0.03, 0.05, 0.02, FM.lettuce],
          [-0.035, 0.045, -0.01, FM.lettuceDark],
          [0.0, 0.055, -0.04, FM.lettuce],
          [-0.02, 0.05, 0.045, FM.lettuce],
          [0.045, 0.045, -0.035, FM.tomato],
        ].map(([x, y, z, m], i) => (
          <B key={i} p={[x as number, y as number, z as number]} s={[0.04, 0.03, 0.04]} m={m as THREE.Material} g={SPH} cast={false} />
        ))}
        <mesh position={[0, 0.045, 0.101]} material={saladMat}>
          <planeGeometry args={[0.1, 0.025]} />
        </mesh>
      </group>
      {/* the fried-chicken box (lid flipped open), drumsticks inside */}
      <group position={box}>
        <B p={[0, 0.045, 0]} s={[0.22, 0.09, 0.2]} m={FM.box} />
        <mesh position={[0, 0.045, 0.101]} material={chickenMat}>
          <planeGeometry args={[0.16, 0.06]} />
        </mesh>
        <B p={[0, 0.088, 0]} s={[0.2, 0.004, 0.18]} m={FM.paper} cast={false} />
        {[
          [-0.05, -0.03, 0.4],
          [0.05, -0.04, -0.5],
          [-0.02, 0.04, 2.6],
        ].map(([x, z, yaw], i) => (
          <group key={i} position={[x, 0.11, z]} rotation={[Math.PI / 2, yaw, 0, "YXZ"]}>
            <Drumstick />
          </group>
        ))}
        {/* the one he takes (front) */}
        {!taken && (
          <group position={[0.0, 0.115, 0.06]} rotation={[Math.PI / 2 - 0.25, 0.1, 0, "YXZ"]}>
            <Drumstick />
          </group>
        )}
      </group>
      {/* milk, yogurt, kimchi, cake, cans, a jar */}
      <group position={[3.57, SHELVES[0] + 0.004, -2.08]}>
        <B p={[0, 0.1, 0]} s={[0.075, 0.2, 0.075]} m={FM.milk} />
        <B p={[0, 0.12, 0.038]} s={[0.07, 0.07, 0.002]} m={FM.milkBlue} cast={false} />
        <B p={[0, 0.215, 0]} s={[0.075, 0.03, 0.04]} r={[0, 0, Math.PI / 4]} m={FM.milk} />
      </group>
      {[0, 1, 2].map((i) => (
        <B key={i} p={[3.52 + (i - 1) * 0.06, SHELVES[0] + 0.035, -2.56]} s={[0.026, 0.06, 0.026]} m={FM.yogurt} g={CYL} />
      ))}
      <group position={[2.98, SHELVES[1] + 0.004, -2.5]}>
        <B p={[0, 0.06, 0]} s={[0.2, 0.12, 0.15]} m={FM.kimchi} />
        <B p={[0, 0.125, 0]} s={[0.205, 0.012, 0.155]} m={FM.cap} />
      </group>
      <group position={[3.36, SHELVES[1] + 0.004, -2.5]} rotation={[0, 2.4, 0]}>
        <mesh geometry={CAKE} material={FM.sponge} castShadow />
        <B p={[0.075, 0.068, 0]} s={[0.018, 0.018, 0.018]} m={FM.berry} g={SPH} />
        <B p={[0.055, 0.062, 0]} s={[0.11, 0.004, 0.07]} m={FM.cream} cast={false} />
      </group>
      {[0, 1].map((i) => (
        <group key={i} position={[3.53 + i * 0.075, SHELVES[1] + 0.004, -2.5]}>
          <B p={[0, 0.06, 0]} s={[0.033, 0.12, 0.033]} m={FM.can} g={CYL} />
          <B p={[0, 0.06, 0]} s={[0.034, 0.05, 0.034]} m={FM.canBand} g={CYL} />
        </group>
      ))}
      <group position={[3.16, SHELVES[1] + 0.004, -2.55]}>
        <B p={[0, 0.06, 0]} s={[0.05, 0.12, 0.05]} m={FM.jar} g={CYL} />
        <B p={[0, 0.125, 0]} s={[0.052, 0.015, 0.052]} m={FM.cap} g={CYL} />
      </group>
    </group>
  );
};

/** Inside of the main door: bins with eggs, water and sauces. */
const DoorBins: React.FC = () => (
  <group>
    {[0.98, 1.3, 1.6].map((y, i) => (
      <group key={i}>
        <B p={[-DOOR_W / 2, y, -0.085]} s={[DOOR_W - 0.12, 0.08, 0.09]} m={FM.binPlastic} cast={false} />
        {i === 0 && [0, 1, 2, 3, 4, 5].map((k) => <B key={k} p={[-0.2 - k * 0.075, y + 0.03, -0.085]} s={[0.022, 0.03, 0.022]} m={FM.egg} g={SPH} cast={false} />)}
        {i === 1 &&
          [0, 1, 2].map((k) => (
            <group key={k} position={[-0.22 - k * 0.2, y, -0.085]}>
              <B p={[0, 0.1, 0]} s={[0.035, 0.24, 0.035]} m={k === 2 ? FM.sauce : FM.bottle} g={CYL} cast={false} />
              <B p={[0, 0.23, 0]} s={[0.018, 0.03, 0.018]} m={FM.cap} g={CYL} cast={false} />
            </group>
          ))}
        {i === 2 && <B p={[-0.5, y + 0.05, -0.085]} s={[0.05, 0.1, 0.05]} m={FM.jar} g={CYL} cast={false} />}
      </group>
    ))}
  </group>
);

const StickyNote: React.FC<{ t: number; ready: boolean }> = ({ t, ready }) => {
  const front = useMemo(() => new THREE.MeshStandardMaterial({ map: noteTexture(ready, false), roughness: 0.85 }), [ready]);
  const back = useMemo(() => new THREE.MeshStandardMaterial({ map: noteTexture(ready, true), roughness: 0.85 }), [ready]);
  const h = 0.085;
  const a = noteFlip(t);
  return (
    <group position={[NOTE_LOCAL.x, NOTE_LOCAL.y + h / 2, 0.0135]}>
      <group rotation={[-a, 0, 0]}>
        <mesh position={[0, -h / 2, 0]} material={front} castShadow>
          <planeGeometry args={[h, h]} />
        </mesh>
        <mesh position={[0, -h / 2, -0.0005]} rotation={[0, Math.PI, 0]} material={back}>
          <planeGeometry args={[h, h]} />
        </mesh>
      </group>
      {/* the magnet it hangs from */}
      <B p={[0, 0.002, 0.006]} s={[0.016, 0.008, 0.016]} r={[Math.PI / 2, 0, 0]} m={FM.magnet} g={CYL} />
    </group>
  );
};

export const Fridge: React.FC<{ t: number; ready: boolean }> = ({ t, ready }) => {
  const light = fridgeLight(t);
  FM.liner.emissiveIntensity = 0.42 * light;
  const a = fridgeDoorAngle(t);
  const spotTarget = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(3.05, 0.75, -0.6);
    return o;
  }, []);
  const { x0, x1, z0, h, doorY0 } = FRIDGE;
  return (
    <group>
      {/* cabinet: sides, top, back, freezer, divider */}
      <B p={[x0 + 0.02, h / 2, (z0 + FRONT) / 2]} s={[0.04, h, FRONT - z0]} m={FM.shell} />
      <B p={[x1 - 0.02, h / 2, (z0 + FRONT) / 2]} s={[0.04, h, FRONT - z0]} m={FM.shell} />
      <B p={[(x0 + x1) / 2, h - 0.02, (z0 + FRONT) / 2]} s={[x1 - x0, 0.04, FRONT - z0]} m={FM.shell} />
      <B p={[(x0 + x1) / 2, h / 2, z0 + 0.02]} s={[x1 - x0, h, 0.04]} m={FM.shell} />
      <B p={[(x0 + x1) / 2, doorY0 / 2, (z0 + FRONT) / 2]} s={[x1 - x0 - 0.02, doorY0, FRONT - z0]} m={FM.shell} />
      {/* liner (glows when the light is on) */}
      <B p={[IN.x0 + 0.002, (IN.y0 + IN.y1) / 2, (IN.z0 + IN.z1) / 2]} s={[0.004, IN.y1 - IN.y0, IN.z1 - IN.z0]} m={FM.liner} cast={false} />
      <B p={[IN.x1 - 0.002, (IN.y0 + IN.y1) / 2, (IN.z0 + IN.z1) / 2]} s={[0.004, IN.y1 - IN.y0, IN.z1 - IN.z0]} m={FM.liner} cast={false} />
      <B p={[(IN.x0 + IN.x1) / 2, IN.y1 - 0.002, (IN.z0 + IN.z1) / 2]} s={[IN.x1 - IN.x0, 0.004, IN.z1 - IN.z0]} m={FM.liner} cast={false} />
      <B p={[(IN.x0 + IN.x1) / 2, IN.y0 - 0.002, (IN.z0 + IN.z1) / 2]} s={[IN.x1 - IN.x0, 0.004, IN.z1 - IN.z0]} m={FM.liner} cast={false} />
      <B p={[(IN.x0 + IN.x1) / 2, (IN.y0 + IN.y1) / 2, IN.z0 + 0.002]} s={[IN.x1 - IN.x0, IN.y1 - IN.y0, 0.004]} m={FM.liner} cast={false} />
      <B p={[(IN.x0 + IN.x1) / 2, IN.y1 - 0.03, IN.z0 + 0.25]} s={[0.16, 0.02, 0.05]} m={FM.liner} cast={false} />
      <Shelves />
      <Food t={t} ready={ready} />
      {/* freezer drawer */}
      <mesh geometry={DRAWER} material={FM.shell} position={[(x0 + x1) / 2, doorY0 / 2 + 0.005, FRONT + 0.03]} castShadow receiveShadow />
      <B p={[(x0 + x1) / 2, doorY0 - 0.08, FRONT + 0.085]} s={[0.5, 0.02, 0.02]} m={FM.handle} />
      {/* main door, hinged on the right */}
      <group position={[HINGE[0], 0, HINGE[2]]} rotation={[0, a, 0]}>
        <mesh geometry={DOOR_PANEL} material={FM.shell} position={[-DOOR_W / 2, (doorY0 + h) / 2 + 0.005, -0.0115]} castShadow receiveShadow />
        <B p={[-DOOR_W / 2, (doorY0 + h) / 2 + 0.005, -0.037]} s={[DOOR_W - 0.03, h - doorY0 - 0.04, 0.006]} m={FM.liner} cast={false} />
        <B p={[-DOOR_W / 2, (doorY0 + h) / 2 + 0.005, -0.034]} s={[DOOR_W - 0.01, h - doorY0 - 0.01, 0.004]} m={FM.gasket} cast={false} />
        {/* vertical bar handle on the free edge */}
        <B p={[-DOOR_W + 0.06, 1.25, 0.06]} s={[0.022, 0.4, 0.022]} m={FM.handle} />
        <B p={[-DOOR_W + 0.06, 1.07, 0.035]} s={[0.018, 0.018, 0.05]} m={FM.handle} />
        <B p={[-DOOR_W + 0.06, 1.43, 0.035]} s={[0.018, 0.018, 0.05]} m={FM.handle} />
        <DoorBins />
        <StickyNote t={t} ready={ready} />
        {/* a couple of fridge magnets */}
        <B p={[-0.3, 1.66, 0.016]} s={[0.035, 0.022, 0.008]} m={FM.canBand} />
        <B p={[-0.22, 1.12, 0.016]} s={[0.025, 0.025, 0.008]} m={FM.yogurt} g={SPH} />
      </group>
      {/* the light inside: a soft spill out into the room + interior fill */}
      {light > 0.001 && (
        <>
          <spotLight
            position={[3.25, 1.76, -2.02]}
            target={spotTarget}
            color="#e3efff"
            intensity={20 * light}
            angle={1.05}
            penumbra={0.75}
            decay={2}
            distance={0}
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.0004}
            shadow-normalBias={0.02}
            shadow-camera-near={0.05}
            shadow-camera-far={8}
          />
          <primitive object={spotTarget} />
          <pointLight position={[3.25, 1.7, -2.35]} color="#eef5ff" intensity={1.6 * light} distance={1.4} decay={2} />
        </>
      )}
    </group>
  );
};

import { useMemo } from "react";
import * as THREE from "three";
import { rng, V3 } from "../lib/anim";
import { FONT_SUB } from "../fonts";
import { facadeTextures, glowTexture, labelTexture, nightSky, skylineTexture } from "./textures";

// Exterior establishing shot: a Korean apartment complex at 2 a.m.
// The hero's flat is building 103, floor 8 (index 7), unit 3 (index 2).
export const SLAB = { floors: 15, units: 6, unitW: 3.2, floorH: 2.8, depth: 12 };
export const HERO_UNIT: [number, number] = [7, 2];
const slabW = SLAB.units * SLAB.unitW;
const slabH = SLAB.floors * SLAB.floorH;

/** World position of the hero's balcony window (building 103 stands at the origin, facing +z). */
export const HERO_WINDOW: V3 = [-slabW / 2 + (HERO_UNIT[1] + 0.5) * SLAB.unitW, (HERO_UNIT[0] + 0.552) * SLAB.floorH, SLAB.depth / 2];

const concrete = new THREE.MeshStandardMaterial({ color: "#a9a7a2", roughness: 0.95 });
const roofM = new THREE.MeshStandardMaterial({ color: "#6f6e6b", roughness: 1 });
const groundM = new THREE.MeshStandardMaterial({ color: "#15171c", roughness: 1 });
const roadM = new THREE.MeshStandardMaterial({ color: "#1e2026", roughness: 0.85 });
const treeM = new THREE.MeshStandardMaterial({ color: "#0f2418", roughness: 1 });
const trunkM = new THREE.MeshStandardMaterial({ color: "#2a1d14", roughness: 1 });
const poleM = new THREE.MeshStandardMaterial({ color: "#3b3f46", roughness: 0.6, metalness: 0.4 });
const lampM = new THREE.MeshBasicMaterial({ color: "#ffcf8a" });
const moonM = new THREE.MeshBasicMaterial({ color: "#f3f0df", fog: false });
const skyM = new THREE.MeshBasicMaterial({ map: nightSky, side: THREE.BackSide, fog: false, depthWrite: false });
const cityM = new THREE.MeshBasicMaterial({ map: skylineTexture, side: THREE.BackSide, transparent: true, fog: false, depthWrite: false });
const halo = (color: string, opacity: number) =>
  new THREE.SpriteMaterial({ map: glowTexture, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const moonHalo = halo("#cfd8ff", 0.55);
const lampHalo = halo("#ffb35c", 0.8);
const redHalo = halo("#ff3030", 0.9);
const carColors = ["#2b2f38", "#d9d9db", "#3c1c1c", "#1d2a3d", "#55585e"].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.5 }));

const SPH = new THREE.SphereGeometry(1, 20, 14);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 12);

const Stars: React.FC = () => {
  const geo = useMemo(() => {
    const r = rng(314);
    const n = 900;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const az = r() * Math.PI * 2;
      const el = 0.12 + Math.pow(r(), 0.7) * 1.4;
      pos.set([Math.cos(el) * Math.sin(az) * 140, Math.sin(el) * 140, Math.cos(el) * Math.cos(az) * 140], i * 3);
      const b = 0.35 + r() * 0.65;
      col.set([b, b, b * (0.9 + r() * 0.2)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);
  const mat = useMemo(() => new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, opacity: 0.9, depthWrite: false }), []);
  return <points geometry={geo} material={mat} />;
};

const Slab: React.FC<{ seed: number; pos: V3; rotY: number; hero?: boolean; label: string; ready: boolean; t: number }> = ({ seed, pos, rotY, hero, label, ready, t }) => {
  const mats = useMemo(() => {
    const f = facadeTextures(seed, SLAB.floors, SLAB.units, hero ? HERO_UNIT : undefined);
    const facade = new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 1.25, roughness: 0.9 });
    const sideTex = labelTexture(ready, 256, 512, (g) => {
      g.fillStyle = "#a9a7a2";
      g.fillRect(0, 0, 256, 512);
      g.fillStyle = "#5b6b8a";
      g.font = `700 92px "${FONT_SUB}"`;
      g.textAlign = "center";
      g.fillText(label, 128, 120);
    });
    const side = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.95 });
    return [side, concrete, roofM, roofM, facade, concrete];
  }, [seed, hero, label, ready]);
  const blink = Math.sin(t * Math.PI * 2 * 0.5) > 0.2 ? 1 : 0.15;
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <mesh geometry={BOX} material={mats} position={[0, slabH / 2, 0]} scale={[slabW, slabH, SLAB.depth]} />
      {/* rooftop machine room + aircraft warning light */}
      <mesh geometry={BOX} material={concrete} position={[slabW * 0.25, slabH + 1.6, -1]} scale={[4, 3.2, 5]} />
      <mesh geometry={SPH} material={lampM} position={[slabW * 0.25, slabH + 3.4, -1]} scale={0.25} />
      <sprite material={redHalo} position={[slabW * 0.25, slabH + 3.4, -1]} scale={[3.2 * blink, 3.2 * blink, 1]} />
    </group>
  );
};

const StreetLight: React.FC<{ pos: V3 }> = ({ pos }) => (
  <group position={pos}>
    <mesh geometry={CYL} material={poleM} position={[0, 3, 0]} scale={[0.08, 6, 0.08]} />
    <mesh geometry={BOX} material={poleM} position={[0.6, 6.0, 0]} scale={[1.3, 0.12, 0.25]} />
    <mesh geometry={SPH} material={lampM} position={[1.1, 5.9, 0]} scale={[0.28, 0.1, 0.2]} />
    <sprite material={lampHalo} position={[1.1, 5.85, 0]} scale={[4, 4, 1]} />
    <pointLight position={[1.1, 5.6, 0]} color="#ffb766" intensity={60} distance={26} decay={2} />
  </group>
);

const Tree: React.FC<{ pos: V3; s: number }> = ({ pos, s }) => (
  <group position={pos} scale={s}>
    <mesh geometry={CYL} material={trunkM} position={[0, 1.2, 0]} scale={[0.15, 2.4, 0.15]} />
    <mesh geometry={SPH} material={treeM} position={[0, 3.2, 0]} scale={[1.6, 1.9, 1.6]} />
    <mesh geometry={SPH} material={treeM} position={[0.8, 2.7, 0.3]} scale={[1.1, 1.2, 1.1]} />
    <mesh geometry={SPH} material={treeM} position={[-0.7, 2.6, -0.2]} scale={[1.0, 1.1, 1.0]} />
  </group>
);

export const Exterior: React.FC<{ t: number; ready: boolean }> = ({ t, ready }) => {
  const trees = useMemo(() => {
    const r = rng(8);
    return Array.from({ length: 16 }, (_, i) => ({ pos: [-34 + i * 4.6 + r() * 1.5, 0, 12 + r() * 4] as V3, s: 0.8 + r() * 0.5 }));
  }, []);
  const cars = useMemo(() => {
    const r = rng(9);
    return Array.from({ length: 9 }, (_, i) => ({ x: -26 + i * 5.6 + r() * 1.2, m: carColors[Math.floor(r() * carColors.length)] }));
  }, []);
  return (
    <group>
      <mesh geometry={SPH} material={skyM} scale={150} />
      <mesh position={[0, -8, 0]} material={cityM} scale={[1, 1, 1]}>
        <cylinderGeometry args={[125, 125, 40, 48, 1, true]} />
      </mesh>
      <Stars />
      <mesh geometry={SPH} material={moonM} position={[-58, 62, -105]} scale={4.2} />
      <sprite material={moonHalo} position={[-58, 62, -105]} scale={[46, 46, 1]} />
      {/* ground, road, parking */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={groundM} position={[0, 0, 20]} scale={[220, 160, 1]} receiveShadow>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={roadM} position={[0, 0.02, 20.5]} scale={[200, 7, 1]} receiveShadow>
        <planeGeometry args={[1, 1]} />
      </mesh>
      {/* the complex: 103 in front, its neighbours staggered behind */}
      <Slab seed={103} pos={[0, 0, 0]} rotY={0} hero label="103" ready={ready} t={t} />
      <Slab seed={101} pos={[-27, 0, -16]} rotY={0.18} label="101" ready={ready} t={t + 0.7} />
      <Slab seed={102} pos={[26, 0, -12]} rotY={-0.22} label="102" ready={ready} t={t + 1.3} />
      <Slab seed={104} pos={[-6, 0, -48]} rotY={0.05} label="105" ready={ready} t={t + 0.3} />
      <Slab seed={105} pos={[40, 0, -55]} rotY={-0.1} label="106" ready={ready} t={t + 1.9} />
      {trees.map((tr, i) => (
        <Tree key={i} pos={tr.pos} s={tr.s} />
      ))}
      {cars.map((c, i) => (
        <group key={i} position={[c.x, 0, 9.2]}>
          <mesh geometry={BOX} material={c.m} position={[0, 0.45, 0]} scale={[1.8, 0.6, 4.3]} />
          <mesh geometry={BOX} material={c.m} position={[0, 0.95, -0.2]} scale={[1.6, 0.5, 2.2]} />
        </group>
      ))}
      {[-24, -8, 8, 24].map((x, i) => (
        <StreetLight key={i} pos={[x, 0, 16.5]} />
      ))}
      <hemisphereLight args={["#2a3768", "#08090d", 0.55]} />
      <directionalLight position={[-40, 60, 50]} color="#9fb3e6" intensity={0.55} />
    </group>
  );
};

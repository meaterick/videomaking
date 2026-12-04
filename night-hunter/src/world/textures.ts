import * as THREE from "three";
import { FONT_HAND } from "../fonts";
import { rng } from "../lib/anim";

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d")! };
};

const tex = (c: HTMLCanvasElement, repeat: [number, number] = [1, 1], srgb = true) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  return t;
};

/** Honey-oak floor planks (texture covers 2 m x 2 m). */
export const woodFloor = (() => {
  const { c, g } = canvas(1024, 1024);
  const r = rng(11);
  const plankW = 1024 / 11;
  for (let i = 0; i < 11; i++) {
    let y = -r() * 600;
    while (y < 1024) {
      const len = 380 + r() * 500;
      const base = [178 + r() * 26, 132 + r() * 22, 86 + r() * 18];
      g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
      g.fillRect(i * plankW, y, plankW, len);
      // grain
      for (let k = 0; k < 14; k++) {
        g.strokeStyle = `rgba(90,55,25,${0.05 + r() * 0.08})`;
        g.lineWidth = 1 + r() * 2;
        const x0 = i * plankW + r() * plankW;
        g.beginPath();
        g.moveTo(x0, y);
        g.bezierCurveTo(x0 + (r() - 0.5) * 18, y + len * 0.33, x0 + (r() - 0.5) * 18, y + len * 0.66, x0 + (r() - 0.5) * 10, y + len);
        g.stroke();
      }
      g.fillStyle = "rgba(60,35,15,0.55)";
      g.fillRect(i * plankW, y + len - 2, plankW, 3);
      y += len;
    }
    g.fillStyle = "rgba(55,32,14,0.6)";
    g.fillRect(i * plankW, 0, 2, 1024);
  }
  return tex(c, [4.4, 2.8]);
})();

/** Off-white wallpaper with a faint linen weave. */
export const wallpaper = (() => {
  const { c, g } = canvas(256, 256);
  g.fillStyle = "#e9e3d8";
  g.fillRect(0, 0, 256, 256);
  const r = rng(5);
  for (let i = 0; i < 3000; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.18)" : "rgba(150,135,115,0.12)";
    g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1);
  }
  return tex(c, [6, 2]);
})();

/** Woven rug with a simple border. */
export const rugTexture = (() => {
  const { c, g } = canvas(512, 384);
  g.fillStyle = "#cbbca4";
  g.fillRect(0, 0, 512, 384);
  g.strokeStyle = "#8f7a5f";
  g.lineWidth = 14;
  g.strokeRect(22, 22, 468, 340);
  g.lineWidth = 4;
  g.strokeRect(46, 46, 420, 292);
  const r = rng(9);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(255,250,240,0.12)" : "rgba(80,60,40,0.1)";
    g.fillRect(r() * 512, r() * 384, 2, 2);
  }
  return tex(c);
})();

/** Fabric noise for the sofa. */
export const fabric = (() => {
  const { c, g } = canvas(128, 128);
  g.fillStyle = "#7d8790";
  g.fillRect(0, 0, 128, 128);
  const r = rng(3);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.1)";
    g.fillRect(r() * 128, r() * 128, 1, 1);
  }
  return tex(c, [3, 3]);
})();

/** Night skyline seen through the balcony windows. */
export const skylineTexture = (() => {
  const { c, g } = canvas(2048, 768);
  const sky = g.createLinearGradient(0, 0, 0, 768);
  sky.addColorStop(0, "#0a1230");
  sky.addColorStop(0.6, "#1b2650");
  sky.addColorStop(1, "#3a3a5e");
  g.fillStyle = sky;
  g.fillRect(0, 0, 2048, 768);
  const r = rng(21);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.6})`;
    g.fillRect(r() * 2048, r() * 330, 1.5, 1.5);
  }
  // distant apartment slabs
  let x = -40;
  while (x < 2048) {
    const w = 120 + r() * 220;
    const h = 260 + r() * 300;
    g.fillStyle = `rgb(${18 + r() * 10},${22 + r() * 10},${40 + r() * 14})`;
    g.fillRect(x, 768 - h, w, h);
    for (let wy = 768 - h + 14; wy < 760; wy += 18) {
      for (let wx = x + 8; wx < x + w - 10; wx += 16) {
        if (r() < 0.06) {
          g.fillStyle = r() < 0.7 ? "rgba(255,196,120,0.9)" : "rgba(190,220,255,0.75)";
          g.fillRect(wx, wy, 9, 9);
        }
      }
    }
    x += w + 20 + r() * 60;
  }
  return tex(c);
})();

/** Facade of a Korean apartment slab: rows of balconies, a few lit windows. */
export function facadeTextures(seed: number, floors: number, units: number, heroUnit?: [number, number]) {
  const W = 128 * units;
  const H = 96 * floors;
  const { c, g } = canvas(W, H);
  const em = canvas(W, H);
  const r = rng(seed);
  g.fillStyle = "#c9c6bf";
  g.fillRect(0, 0, W, H);
  em.g.fillStyle = "#000";
  em.g.fillRect(0, 0, W, H);
  for (let f = 0; f < floors; f++) {
    for (let u = 0; u < units; u++) {
      const x = u * 128;
      const y = H - (f + 1) * 96;
      const lit = r() < 0.05;
      const hero = heroUnit && heroUnit[0] === f && heroUnit[1] === u;
      // balcony glass
      g.fillStyle = lit ? "#e7b878" : `rgb(${40 + r() * 15},${52 + r() * 15},${78 + r() * 20})`;
      g.fillRect(x + 10, y + 16, 108, 54);
      g.fillStyle = "rgba(255,255,255,0.18)";
      g.fillRect(x + 10, y + 16, 108, 4);
      g.fillStyle = "#8d8a84";
      g.fillRect(x + 62, y + 16, 3, 54);
      // balcony rail
      g.fillStyle = "#b5b2ab";
      g.fillRect(x + 6, y + 66, 116, 14);
      if (lit) {
        em.g.fillStyle = "#f0b46a";
        em.g.fillRect(x + 10, y + 16, 108, 54);
      }
      if (hero) {
        // the hero's flat: dark, with a faint glow behind the curtain
        g.fillStyle = "#2a3150";
        g.fillRect(x + 10, y + 16, 108, 54);
        em.g.fillStyle = "#16120c";
        em.g.fillRect(x + 10, y + 16, 108, 54);
      }
    }
  }
  return { map: tex(c), emissive: tex(em.c) };
}

/** The sticky note on the fridge (front: handwriting, back: blank). */
export function noteTexture(ready: boolean, back = false) {
  const { c, g } = canvas(256, 256);
  g.fillStyle = back ? "#f6dd6e" : "#ffe57a";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "rgba(0,0,0,0.06)";
  g.fillRect(0, 0, 256, 30);
  if (!back && ready) {
    g.fillStyle = "#1d3fb8";
    g.textAlign = "center";
    g.font = `72px "${FONT_HAND}"`;
    g.fillText("다이어트", 128, 110);
    g.font = `78px "${FONT_HAND}"`;
    g.fillStyle = "#d62b2b";
    g.fillText("1일차!", 120, 190);
    // a heart
    g.beginPath();
    const hx = 205;
    const hy = 170;
    g.moveTo(hx, hy + 14);
    g.bezierCurveTo(hx - 26, hy - 6, hx - 10, hy - 26, hx, hy - 10);
    g.bezierCurveTo(hx + 10, hy - 26, hx + 26, hy - 6, hx, hy + 14);
    g.fill();
    g.strokeStyle = "#1d3fb8";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(60, 212);
    g.quadraticCurveTo(128, 226, 196, 210);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Text on a box (chicken box label, salad label, microwave clock...). */
export function labelTexture(ready: boolean, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const { c, g } = canvas(w, h);
  if (ready) draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Family photo for the living-room wall: dad (round, pyjamas), mum and the kid, smiling. */
export const familyPhoto = (() => {
  const { c, g } = canvas(256, 192);
  const sky = g.createLinearGradient(0, 0, 0, 192);
  sky.addColorStop(0, "#9cc9f0");
  sky.addColorStop(1, "#dcefff");
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 192);
  g.fillStyle = "#7cc46a";
  g.fillRect(0, 140, 256, 52);
  const person = (x: number, y: number, r: number, body: string, hair: string) => {
    g.fillStyle = body;
    g.beginPath();
    g.ellipse(x, y + r * 2.1, r * 1.15, r * 1.35, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#f2c39d";
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = hair;
    g.beginPath();
    g.arc(x, y - r * 0.25, r * 1.02, Math.PI * 1.05, Math.PI * 1.95);
    g.fill();
    g.strokeStyle = "#3a2a20";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x - r * 0.35, y + r * 0.05, r * 0.12, Math.PI * 1.1, Math.PI * 1.9);
    g.arc(x + r * 0.35, y + r * 0.05, r * 0.12, Math.PI * 1.1, Math.PI * 1.9);
    g.stroke();
    g.beginPath();
    g.arc(x, y + r * 0.3, r * 0.38, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
  };
  person(80, 78, 30, "#8fc3ef", "#2b211c");
  person(165, 84, 25, "#e88fa8", "#3b2418");
  person(122, 112, 18, "#f2c21b", "#2b211c");
  return tex(c);
})();

/** Analogue wall clock face (numerals as ticks). */
export const clockFace = (() => {
  const { c, g } = canvas(256, 256);
  g.fillStyle = "#f7f5ef";
  g.beginPath();
  g.arc(128, 128, 126, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#2a2a2a";
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const big = i % 5 === 0;
    g.lineWidth = big ? 7 : 2;
    const r0 = big ? 96 : 106;
    g.beginPath();
    g.moveTo(128 + Math.sin(a) * r0, 128 - Math.cos(a) * r0);
    g.lineTo(128 + Math.sin(a) * 116, 128 - Math.cos(a) * 116);
    g.stroke();
  }
  return tex(c);
})();

/** Subway tiles for the kitchen splashback. */
export const tiles = (() => {
  const { c, g } = canvas(256, 128);
  g.fillStyle = "#d7d9d6";
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#f4f5f2";
  for (let row = 0; row < 4; row++) {
    const off = row % 2 ? 32 : 0;
    for (let x = -64; x < 256; x += 64) g.fillRect(x + off + 2, row * 32 + 2, 60, 28);
  }
  return tex(c, [4, 1.2]);
})();

/** Night sky for the exterior (maps onto a sphere: top = zenith, middle = horizon). */
export const nightSky = (() => {
  const { c, g } = canvas(64, 512);
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, "#020309");
  sky.addColorStop(0.3, "#060b1f");
  sky.addColorStop(0.42, "#121d42");
  sky.addColorStop(0.48, "#2d3462");
  sky.addColorStop(0.5, "#4b4266");
  sky.addColorStop(0.53, "#1d1c2c");
  sky.addColorStop(1, "#050507");
  g.fillStyle = sky;
  g.fillRect(0, 0, 64, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

/** Soft round glow (sprites: eye shine, lamps, the moon's halo). */
export const glowTexture = (() => {
  const { c, g } = canvas(128, 128);
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.25, "rgba(255,255,255,0.55)");
  r.addColorStop(0.6, "rgba(255,255,255,0.12)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

import * as THREE from "three";
import { FONT_BODY, FONT_CARD, FONT_HAND, FONT_TITLE } from "../fonts";
import { rng } from "../lib/anim";

// Procedural canvas textures (deterministic: seeded, no image files needed).

const cache = new Map<string, THREE.Texture>();
export function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]): THREE.Texture {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  cache.set(key, t);
  return t;
}

const shade = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * k)));
  return `#${c.getHexString()}`;
};

/** Floors: one texture tile covers 2 m × 2 m. */
export function floorTex(kind: string, color: string, w: number, d: number): THREE.Texture {
  return canvasTex(
    `floor:${kind}:${color}:${w}:${d}`,
    512,
    512,
    (g) => {
      const r = rng(11);
      g.fillStyle = color;
      g.fillRect(0, 0, 512, 512);
      if (kind === "wood") {
        const pw = 512 / 6;
        for (let i = 0; i < 6; i++) {
          let y = -r() * 300;
          while (y < 512) {
            const len = 180 + r() * 260;
            g.fillStyle = shade(color, 0.9 + r() * 0.2);
            g.fillRect(i * pw, y, pw, len);
            for (let k = 0; k < 8; k++) {
              g.strokeStyle = `rgba(70,40,15,${0.05 + r() * 0.07})`;
              g.lineWidth = 1 + r() * 1.5;
              const x0 = i * pw + r() * pw;
              g.beginPath();
              g.moveTo(x0, y);
              g.bezierCurveTo(x0 + (r() - 0.5) * 10, y + len / 3, x0 + (r() - 0.5) * 10, y + (2 * len) / 3, x0, y + len);
              g.stroke();
            }
            g.fillStyle = "rgba(50,28,10,0.5)";
            g.fillRect(i * pw, y + len - 1, pw, 2);
            y += len;
          }
          g.fillStyle = "rgba(50,28,10,0.55)";
          g.fillRect(i * pw, 0, 2, 512);
        }
      } else if (kind === "tile") {
        const n = 4;
        const s = 512 / n;
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++) {
            g.fillStyle = shade(color, 0.96 + r() * 0.08);
            g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
          }
        g.fillStyle = shade(color, 0.72);
        for (let i = 0; i <= n; i++) {
          g.fillRect(i * s - 2, 0, 4, 512);
          g.fillRect(0, i * s - 2, 512, 4);
        }
      } else if (kind === "carpet") {
        for (let i = 0; i < 9000; i++) {
          g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},${0.03 + r() * 0.05})`;
          g.fillRect(r() * 512, r() * 512, 2, 2);
        }
        // carpet tiles
        g.strokeStyle = "rgba(0,0,0,0.12)";
        g.lineWidth = 2;
        for (let i = 0; i <= 4; i++) {
          g.beginPath();
          g.moveTo(i * 128, 0);
          g.lineTo(i * 128, 512);
          g.moveTo(0, i * 128);
          g.lineTo(512, i * 128);
          g.stroke();
        }
      }
    },
    [w / 2, d / 2],
  );
}

export function wallTex(color: string): THREE.Texture {
  return canvasTex(
    `wall:${color}`,
    256,
    256,
    (g) => {
      g.fillStyle = color;
      g.fillRect(0, 0, 256, 256);
      const r = rng(5);
      for (let i = 0; i < 2500; i++) {
        g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "60,50,40"},${0.025 + r() * 0.03})`;
        g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
      }
    },
    [3, 2],
  );
}

const SKY: Record<string, [string, string, string]> = {
  day: ["#7fb6ea", "#cfe6f7", "#f2f6f2"],
  evening: ["#30406e", "#e8875a", "#ffc58a"],
  night: ["#070b1d", "#16224a", "#2b2f55"],
};

/** What you see through a window. */
export function viewTex(view: string, time: string): THREE.Texture {
  return canvasTex(`view:${view}:${time}`, 512, 384, (g, w, h) => {
    const [a, b, c] = SKY[time] ?? SKY.day;
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, a);
    grd.addColorStop(0.65, b);
    grd.addColorStop(1, c);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    const r = rng(view === "city" ? 21 : 33);
    if (time === "night") {
      for (let i = 0; i < 70; i++) {
        g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.6})`;
        g.fillRect(r() * w, r() * h * 0.5, 1.5, 1.5);
      }
    }
    if (time === "evening") {
      g.fillStyle = "rgba(255,210,140,0.9)";
      g.beginPath();
      g.arc(w * 0.72, h * 0.66, 26, 0, Math.PI * 2);
      g.fill();
    }
    if (view === "city") {
      for (let layer = 0; layer < 2; layer++) {
        let x = -10;
        while (x < w) {
          const bw = 30 + r() * 60;
          const bh = (layer ? 120 : 70) + r() * (layer ? 160 : 120);
          g.fillStyle = time === "night" ? (layer ? "#141a33" : "#0f1329") : time === "evening" ? (layer ? "#5b4a63" : "#76627a") : layer ? "#8aa0b8" : "#a8bccf";
          g.fillRect(x, h - bh, bw, bh);
          // windows
          for (let yy = h - bh + 8; yy < h - 6; yy += 14)
            for (let xx = x + 5; xx < x + bw - 6; xx += 11) {
              const lit = time === "day" ? r() < 0.15 : r() < (time === "night" ? 0.45 : 0.3);
              g.fillStyle = lit ? (time === "day" ? "rgba(220,235,250,0.7)" : "rgba(255,214,140,0.9)") : "rgba(0,0,0,0.12)";
              g.fillRect(xx, yy, 6, 8);
            }
          x += bw + 2 + r() * 6;
        }
      }
    } else if (view === "garden") {
      g.fillStyle = time === "night" ? "#0d1a14" : time === "evening" ? "#3b4a2e" : "#6fa55a";
      g.fillRect(0, h * 0.72, w, h * 0.28);
      for (let i = 0; i < 9; i++) {
        const x = r() * w;
        const s = 40 + r() * 60;
        g.fillStyle = time === "night" ? "#10241a" : time === "evening" ? "#2f4a2a" : i % 2 ? "#4f8f48" : "#5fa456";
        g.beginPath();
        g.arc(x, h * 0.7 - s * 0.4, s, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
}

// ---------------------------------------------------------------- text on things
function wrapLines(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const test = line ? `${line} ${word}` : word;
      if (g.measureText(test).width > maxW && line) {
        out.push(line);
        line = word;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

/** Text panel: whiteboard, sign, box label, clipboard, picture frame. */
export function textTex(key: string, text: string, opts: { w: number; h: number; bg: string; fg: string; font?: string; size?: number; align?: CanvasTextAlign; lines?: boolean; ready: boolean }): THREE.Texture {
  return canvasTex(`text:${key}:${text}:${opts.ready}`, opts.w, opts.h, (g, w, h) => {
    g.fillStyle = opts.bg;
    g.fillRect(0, 0, w, h);
    if (opts.lines) {
      g.strokeStyle = "rgba(80,110,170,0.25)";
      g.lineWidth = 2;
      for (let y = 70; y < h; y += 46) {
        g.beginPath();
        g.moveTo(20, y);
        g.lineTo(w - 20, y);
        g.stroke();
      }
    }
    if (!opts.ready) return;
    const size = opts.size ?? 56;
    g.font = `${size}px "${opts.font ?? FONT_HAND}"`;
    g.fillStyle = opts.fg;
    g.textAlign = opts.align ?? "left";
    g.textBaseline = "top";
    const lines = wrapLines(g, text, w - 60);
    const lh = size * 1.12;
    let y = opts.align === "center" ? (h - lines.length * lh) / 2 : 30;
    for (const l of lines) {
      g.fillText(l, opts.align === "center" ? w / 2 : 30, y);
      y += lh;
    }
  });
}

// ---------------------------------------------------------------- screens
export function screenTex(kind: string, text: string | undefined, ready: boolean, w = 512, h = 320): THREE.Texture {
  return canvasTex(`screen:${kind}:${text ?? ""}:${w}x${h}:${ready}`, w, h, (g) => {
    const r = rng(kind.length * 31 + (text?.length ?? 0));
    const F = (size: number, font = FONT_CARD) => `${size}px "${font}"`;
    const center = (s: string, y: number, size: number, color: string, font = FONT_CARD) => {
      if (!ready) return;
      g.font = F(size, font);
      g.fillStyle = color;
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (const [i, l] of s.split("\n").entries()) g.fillText(l, w / 2, y + i * size * 1.15);
    };
    switch (kind) {
      case "off":
        g.fillStyle = "#0a0c10";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "rgba(255,255,255,0.05)";
        g.fillRect(0, 0, w * 0.6, h * 0.25);
        break;
      case "work": {
        g.fillStyle = "#f4f6f8";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#217346";
        g.fillRect(0, 0, w, h * 0.09);
        for (let y = h * 0.14; y < h; y += h * 0.06) {
          g.fillStyle = "rgba(0,0,0,0.08)";
          g.fillRect(0, y, w, 1);
          for (let x = 0; x < w; x += w / 7) {
            g.fillStyle = "rgba(0,0,0,0.08)";
            g.fillRect(x, h * 0.12, 1, h);
            if (r() < 0.6) {
              g.fillStyle = "rgba(40,50,70,0.55)";
              g.fillRect(x + 6, y + 4, (w / 7) * (0.3 + r() * 0.5), h * 0.025);
            }
          }
        }
        if (text) {
          g.fillStyle = "rgba(255,255,255,0.92)";
          g.fillRect(w * 0.12, h * 0.3, w * 0.76, h * 0.4);
          g.strokeStyle = "#d33";
          g.lineWidth = 4;
          g.strokeRect(w * 0.12, h * 0.3, w * 0.76, h * 0.4);
          center(text, h * 0.5, h * 0.11, "#c22");
        }
        break;
      }
      case "game": {
        const grd = g.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, "#3a1c71");
        grd.addColorStop(1, "#d76d77");
        g.fillStyle = grd;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 14; i++) {
          g.fillStyle = ["#ffd166", "#06d6a0", "#ef476f", "#118ab2"][i % 4];
          g.fillRect(r() * w, r() * h, 18 + r() * 30, 18 + r() * 30);
        }
        center(text ?? "LEVEL UP!", h * 0.5, h * 0.16, "#fff", FONT_TITLE);
        break;
      }
      case "show":
      case "news":
      case "video": {
        const grd = g.createLinearGradient(0, 0, w, h);
        grd.addColorStop(0, kind === "news" ? "#0b3d91" : "#2a9d8f");
        grd.addColorStop(1, kind === "news" ? "#1d1d1d" : "#e9c46a");
        g.fillStyle = grd;
        g.fillRect(0, 0, w, h);
        g.fillStyle = "rgba(255,255,255,0.85)";
        g.beginPath();
        g.arc(w * 0.38, h * 0.55, h * 0.18, 0, Math.PI * 2);
        g.fill();
        g.fillRect(w * 0.55, h * 0.4, w * 0.25, h * 0.35);
        if (kind === "news") {
          g.fillStyle = "#c1121f";
          g.fillRect(0, h * 0.8, w, h * 0.12);
          center(text ?? "속보", h * 0.86, h * 0.08, "#fff");
        } else if (text) center(text, h * 0.18, h * 0.1, "#fff");
        break;
      }
      case "text":
        g.fillStyle = "#10141c";
        g.fillRect(0, 0, w, h);
        center(text ?? "", h * 0.45, h * 0.13, "#fff", FONT_TITLE);
        break;
      // ---------------------------------------------------------- phone (portrait)
      case "home": {
        const grd = g.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, "#5f6fd8");
        grd.addColorStop(1, "#e889b6");
        g.fillStyle = grd;
        g.fillRect(0, 0, w, h);
        const cols = ["#ffbe0b", "#fb5607", "#ff006e", "#8338ec", "#3a86ff", "#06d6a0"];
        for (let i = 0; i < 16; i++) {
          g.fillStyle = cols[i % cols.length];
          const x = (i % 4) * (w / 4) + w * 0.05;
          const y = Math.floor(i / 4) * (w / 4) + h * 0.12;
          g.beginPath();
          g.roundRect(x, y, w * 0.15, w * 0.15, w * 0.04);
          g.fill();
        }
        center("9:41", h * 0.05, w * 0.07, "#fff");
        break;
      }
      case "feed": {
        g.fillStyle = "#fafafa";
        g.fillRect(0, 0, w, h);
        for (let k = 0; k < 3; k++) {
          const y = k * h * 0.36 + h * 0.03;
          g.fillStyle = ["#f4a261", "#2a9d8f", "#e76f51"][k];
          g.fillRect(w * 0.04, y + h * 0.05, w * 0.92, h * 0.25);
          g.fillStyle = "#222";
          g.beginPath();
          g.arc(w * 0.1, y + h * 0.02, w * 0.04, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = "#e63946";
          g.beginPath();
          g.arc(w * 0.1, y + h * 0.33, w * 0.03, 0, Math.PI * 2);
          g.fill();
        }
        break;
      }
      case "notify":
      case "chat":
      case "call": {
        const grd = g.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, kind === "call" ? "#1b4332" : "#22223b");
        grd.addColorStop(1, kind === "call" ? "#2d6a4f" : "#4a4e69");
        g.fillStyle = grd;
        g.fillRect(0, 0, w, h);
        if (kind === "notify") {
          center("18:00", h * 0.16, w * 0.2, "#fff", FONT_TITLE);
          g.fillStyle = "rgba(255,255,255,0.88)";
          g.beginPath();
          g.roundRect(w * 0.06, h * 0.32, w * 0.88, h * 0.16, w * 0.05);
          g.fill();
          if (ready) {
            g.font = F(w * 0.065);
            g.fillStyle = "#111";
            g.textAlign = "left";
            g.textBaseline = "middle";
            g.fillText(text ?? "새 알림", w * 0.12, h * 0.4);
          }
        } else if (kind === "chat") {
          const lines = (text ?? "...").split("\n");
          lines.forEach((l, i) => {
            const mine = i % 2 === 1;
            g.fillStyle = mine ? "#ffe14d" : "#fff";
            g.beginPath();
            g.roundRect(mine ? w * 0.3 : w * 0.06, h * 0.12 + i * h * 0.13, w * 0.64, h * 0.1, w * 0.04);
            g.fill();
            if (ready) {
              g.font = F(w * 0.06);
              g.fillStyle = "#111";
              g.textAlign = "left";
              g.textBaseline = "middle";
              g.fillText(l, (mine ? w * 0.3 : w * 0.06) + w * 0.04, h * 0.17 + i * h * 0.13);
            }
          });
        } else {
          center(text ?? "엄마", h * 0.25, w * 0.11, "#fff");
          center("수신 전화", h * 0.33, w * 0.06, "rgba(255,255,255,0.7)");
          g.fillStyle = "#e63946";
          g.beginPath();
          g.arc(w * 0.28, h * 0.82, w * 0.09, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = "#2ecc71";
          g.beginPath();
          g.arc(w * 0.72, h * 0.82, w * 0.09, 0, Math.PI * 2);
          g.fill();
        }
        break;
      }
      default:
        g.fillStyle = "#1d3557";
        g.fillRect(0, 0, w, h);
        center(text ?? "", h * 0.5, h * 0.12, "#fff");
    }
  });
}

export function clockFaceTex(): THREE.Texture {
  return canvasTex("clockface", 256, 256, (g) => {
    g.fillStyle = "#fbfaf6";
    g.beginPath();
    g.arc(128, 128, 124, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#222";
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const big = i % 5 === 0;
      g.lineWidth = big ? 6 : 2;
      g.beginPath();
      g.moveTo(128 + Math.sin(a) * (big ? 98 : 108), 128 - Math.cos(a) * (big ? 98 : 108));
      g.lineTo(128 + Math.sin(a) * 116, 128 - Math.cos(a) * 116);
      g.stroke();
    }
    g.fillStyle = "#222";
    g.font = `bold 30px sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.fillText(String(i), 128 + Math.sin(a) * 78, 128 - Math.cos(a) * 78);
    }
  });
}

/** Digital clock readout (seven-segment-ish). */
export function digitalTex(text: string, ready: boolean): THREE.Texture {
  return canvasTex(`digital:${text}:${ready}`, 256, 112, (g, w, h) => {
    g.fillStyle = "#0b0f0c";
    g.fillRect(0, 0, w, h);
    if (!ready) return;
    g.font = `86px "${FONT_CARD}"`;
    g.fillStyle = "#ff4b3e";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, w / 2, h / 2 + 4);
  });
}

export const FONTS = { FONT_TITLE, FONT_BODY, FONT_CARD, FONT_HAND };

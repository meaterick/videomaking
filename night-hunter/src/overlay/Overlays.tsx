import { AbsoluteFill, interpolate } from "remotion";
import { Cam } from "../camera/shots";
import { cueAt } from "../captions";
import { FONT_SUB, FONT_TITLE } from "../fonts";
import { clamp, noise1, smoothstep } from "../lib/anim";
import { EV, FPS } from "../timeline";

const fade = (t: number, a: number, b: number, c: number, d: number) =>
  interpolate(t, [a, b, c, d], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

// ---------------------------------------------------------------------------
const Title: React.FC<{ t: number }> = ({ t }) => {
  const o = fade(t, EV.titleIn, EV.titleIn + 1.3, EV.titleOut - 0.9, EV.titleOut);
  if (o <= 0) return null;
  const blur = interpolate(t, [EV.titleIn, EV.titleIn + 1.3], [10, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const s = 1 + 0.035 * clamp((t - EV.titleIn) / (EV.titleOut - EV.titleIn));
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: o, filter: `blur(${blur}px)` }}>
      <div style={{ transform: `scale(${s})`, textAlign: "center", color: "#f3eee2", textShadow: "0 0 40px rgba(0,0,0,0.75)" }}>
        <div style={{ fontFamily: FONT_SUB, fontWeight: 500, fontSize: 30, letterSpacing: "0.55em", opacity: 0.82, marginBottom: 26, paddingLeft: "0.55em" }}>
          야생 인간 관찰 다큐멘터리
        </div>
        <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 132, letterSpacing: "0.16em", paddingLeft: "0.16em", lineHeight: 1.1 }}>한밤의 사냥꾼</div>
        <div style={{ width: 120, height: 2, background: "rgba(243,238,226,0.7)", margin: "34px auto 0" }} />
      </div>
    </AbsoluteFill>
  );
};

const Location: React.FC<{ t: number }> = ({ t }) => {
  const o = fade(t, 5.7, 6.3, 8.2, 8.7);
  if (o <= 0) return null;
  return (
    <div style={{ position: "absolute", left: 110, top: 92, opacity: o, color: "#f2f2f0", borderLeft: "3px solid rgba(255,255,255,0.85)", paddingLeft: 22, textShadow: "0 2px 12px rgba(0,0,0,0.8)" }}>
      <div style={{ fontFamily: FONT_SUB, fontWeight: 700, fontSize: 34, letterSpacing: "0.04em" }}>서울, 어느 아파트 단지</div>
      <div style={{ fontFamily: FONT_SUB, fontWeight: 500, fontSize: 26, marginTop: 6, opacity: 0.85, letterSpacing: "0.08em" }}>새벽 2시 07분</div>
    </div>
  );
};

// ---------------------------------------------------------------------------
const OUTLINE = [
  [2, 0],
  [-2, 0],
  [0, 2],
  [0, -2],
  [1.6, 1.6],
  [-1.6, 1.6],
  [1.6, -1.6],
  [-1.6, -1.6],
]
  .map(([x, y]) => `${x}px ${y}px 0 rgba(0,0,0,0.85)`)
  .concat("0 4px 14px rgba(0,0,0,0.55)")
  .join(",");

export const Subtitle: React.FC<{ t: number }> = ({ t }) => {
  const c = cueAt(t);
  if (!c) return null;
  const o = Math.min(1, (t - c.start) / 0.12, (c.end - t) / 0.12);
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: 82 }}>
      <div style={{ fontFamily: FONT_SUB, fontWeight: 500, fontSize: 48, color: "#ffffff", textShadow: OUTLINE, letterSpacing: "0.01em", opacity: clamp(o), maxWidth: 1500, textAlign: "center", lineHeight: 1.35 }}>
        {c.text}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
/** Infrared trail-camera HUD: REC, camera id, timecode, grain, scanlines. */
const IRHud: React.FC<{ t: number }> = ({ t }) => {
  const frame = Math.round(t * FPS);
  const secs = 31 + Math.floor(t - EV.irOn);
  const ff = String(frame % FPS).padStart(2, "0");
  const tc = `02:07:${String(secs).padStart(2, "0")}:${ff}`;
  const rec = Math.floor(t * 1.2) % 2 === 0;
  const hud: React.CSSProperties = { position: "absolute", fontFamily: "monospace", fontSize: 34, color: "rgba(225,255,225,0.92)", letterSpacing: "0.08em", textShadow: "0 0 6px rgba(120,255,140,0.6)" };
  const corner = (s: React.CSSProperties): React.CSSProperties => ({ position: "absolute", width: 70, height: 70, borderColor: "rgba(225,255,225,0.85)", borderStyle: "solid", borderWidth: 0, ...s });
  return (
    <AbsoluteFill>
      <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, mixBlendMode: "overlay", opacity: 0.5 }}>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={frame % 89} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
      <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 1px, transparent 1px, transparent 4px)" }} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,0.65) 100%)" }} />
      <div style={corner({ left: 60, top: 60, borderLeftWidth: 4, borderTopWidth: 4 })} />
      <div style={corner({ right: 60, top: 60, borderRightWidth: 4, borderTopWidth: 4 })} />
      <div style={corner({ left: 60, bottom: 60, borderLeftWidth: 4, borderBottomWidth: 4 })} />
      <div style={corner({ right: 60, bottom: 60, borderRightWidth: 4, borderBottomWidth: 4 })} />
      <div style={{ ...hud, left: 100, top: 92 }}>
        <span style={{ color: "#ff3b3b", opacity: rec ? 1 : 0.15, textShadow: "0 0 8px rgba(255,60,60,0.8)" }}>●</span> REC
      </div>
      <div style={{ ...hud, right: 100, top: 92 }}>IR · CAM 02</div>
      <div style={{ ...hud, right: 100, bottom: 92 }}>{tc}</div>
      <div style={{ ...hud, left: 100, bottom: 92, fontSize: 28 }}>▮▮▮▯ 1080p</div>
    </AbsoluteFill>
  );
};

/** Out-of-focus leaves in front of the hidden camera. */
const Leaves: React.FC<{ t: number }> = ({ t }) => {
  const zoom = smoothstep(EV.zoom, EV.zoom + 0.35, t);
  const s = 1 + 0.9 * zoom;
  const swayX = noise1(t * 0.4, 3) * 14;
  const swayY = noise1(t * 0.35, 4) * 8;
  const leaf = (cx: number, cy: number, rx: number, ry: number, rot: number, c: string) => (
    <ellipse cx={cx} cy={cy} rx={rx} ry={ry} transform={`rotate(${rot} ${cx} ${cy})`} fill={c} />
  );
  return (
    <AbsoluteFill style={{ transform: `translate(${swayX}px, ${swayY}px) scale(${s})`, transformOrigin: "50% 50%", opacity: 1 - 0.35 * zoom }}>
      <svg width="1920" height="1080" viewBox="0 0 1920 1080">
        <filter id="dof" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="26" />
        </filter>
        <g filter="url(#dof)">
          {leaf(70, 330, 230, 120, 60, "#0b2212")}
          {leaf(-10, 760, 260, 140, -30, "#123019")}
          {leaf(170, 1080, 260, 120, 10, "#0e2715")}
          {leaf(1890, 980, 270, 120, -35, "#0c2414")}
          {leaf(1960, 120, 220, 110, 40, "#10291a")}
          {leaf(900, 1170, 300, 90, 0, "#0b1f12")}
        </g>
      </svg>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
const Black: React.FC<{ o: number }> = ({ o }) => (o > 0 ? <AbsoluteFill style={{ backgroundColor: "#000", opacity: clamp(o) }} /> : null);

const EndCard: React.FC<{ t: number }> = ({ t }) => {
  const o = fade(t, EV.card, EV.card + 0.9, 82.2, 82.95);
  return (
    <AbsoluteFill style={{ backgroundColor: "#000", justifyContent: "center", alignItems: "center" }}>
      <div style={{ opacity: o, textAlign: "center", fontFamily: FONT_SUB, fontWeight: 500, fontSize: 46, color: "#e9e9e6", lineHeight: 1.75, letterSpacing: "0.02em" }}>
        ※ 이 다큐멘터리를 촬영하는 동안
        <br />
        치킨 한 조각이 희생되었습니다
      </div>
    </AbsoluteFill>
  );
};

export const Overlays: React.FC<{ t: number; cam: Cam }> = ({ t, cam }) => {
  const shot = cam.shot;
  // dips to black between the acts
  const ramp = (a: number, b: number) => clamp((t - a) / (b - a));
  let black = 0;
  if (t < 9.1) black = ramp(EV.extFade, 9.1); // exterior -> IR camera
  else if (t < 9.3) black = 1 - ramp(9.1, 9.3);
  else if (t < 74.2) black = ramp(EV.fadeOut, 74.2); // caught -> black
  else if (t < 74.4) black = 1;
  else if (t < 75.0) black = 1 - ramp(74.4, 75.0); // epilogue
  else if (t < 79.3) black = ramp(EV.endFade, 79.3);
  return (
    <AbsoluteFill>
      {shot === "irDoor" && <IRHud t={t} />}
      {shot === "hiddenCam" && <Leaves t={t} />}
      <Black o={black} />
      {shot === "endCard" && <EndCard t={t} />}
      <Title t={t} />
      <Location t={t} />
      <Subtitle t={t} />
    </AbsoluteFill>
  );
};

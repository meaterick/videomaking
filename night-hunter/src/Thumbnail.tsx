import { AbsoluteFill } from "remotion";
import { FONT_SUB, FONT_TITLE } from "./fonts";
import { ThreeView, useFontsReady } from "./NightHunter";

/** Thumbnail: the fridge-light close-up with the title. */
export const Thumbnail: React.FC<{ t?: number; pos?: [number, number, number]; target?: [number, number, number]; fov?: number }> = ({
  t = 41.2,
  pos = [3.2, 1.26, -2.62],
  target = [3.3, 1.39, -1.85],
  fov = 54,
}) => {
  const ready = useFontsReady();
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {/* the fridge-cam from just behind the chicken: the prey in front, his face on the right, clear of the title */}
      <ThreeView t={t} ready={ready} camOverride={{ shot: "fridgePov", pos, target, up: [0, 1, 0], fov }} />
      <AbsoluteFill style={{ background: "linear-gradient(90deg, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.35) 45%, transparent 70%)" }} />
      <div style={{ position: "absolute", left: 110, top: 300, color: "#f6f1e6", textShadow: "0 4px 30px rgba(0,0,0,0.8)" }}>
        <div style={{ fontFamily: FONT_SUB, fontWeight: 700, fontSize: 40, letterSpacing: "0.4em", opacity: 0.9 }}>야생 인간 관찰 다큐</div>
        <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 150, lineHeight: 1.15, marginTop: 18 }}>
          한밤의
          <br />
          사냥꾼
        </div>
        <div style={{ fontFamily: FONT_SUB, fontWeight: 700, fontSize: 46, marginTop: 30, color: "#ffd36b" }}>새벽 2시, 냉장고 앞에서 벌어진 일</div>
      </div>
    </AbsoluteFill>
  );
};

import { AbsoluteFill } from "remotion";
import { FONT_SUB, FONT_TITLE } from "./fonts";
import { ThreeView, useFontsReady } from "./NightHunter";

/** Thumbnail: the fridge-light close-up with the title. */
export const Thumbnail: React.FC = () => {
  const ready = useFontsReady();
  const t = 41.2;
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <ThreeView t={t} ready={ready} />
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

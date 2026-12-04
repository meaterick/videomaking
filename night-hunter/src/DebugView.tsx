import { AbsoluteFill } from "remotion";
import { cameraAt } from "./camera/shots";
import { V3 } from "./lib/anim";
import { ThreeView, useFontsReady } from "./NightHunter";

/** Development only: look at any moment from any camera (remotion still Debug --props=...). */
export const DebugView: React.FC<{ t: number; pos: V3; target: V3; fov: number }> = ({ t, pos, target, fov }) => {
  const ready = useFontsReady();
  const shot = cameraAt(t).shot;
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <ThreeView t={t} ready={ready} camOverride={{ shot, pos, target, up: [0, 1, 0], fov }} />
    </AbsoluteFill>
  );
};

import { ThreeCanvas } from "@remotion/three";
import { useEffect, useState } from "react";
import { AbsoluteFill, useCurrentFrame, useDelayRender, useVideoConfig } from "remotion";
import * as THREE from "three";
import { Cam, cameraAt } from "./camera/shots";
import { fontsReady } from "./fonts";
import { clamp } from "./lib/anim";
import { Overlays } from "./overlay/Overlays";
import { Scene } from "./Scene";
import { Soundtrack } from "./Soundtrack";
import { EV } from "./timeline";

export const useFontsReady = () => {
  const [ready, setReady] = useState(false);
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("Loading Korean fonts for subtitles & textures"));
  useEffect(() => {
    fontsReady
      .then(() => {
        setReady(true);
        continueRender(handle);
      })
      .catch((e) => cancelRender(e));
  }, [continueRender, cancelRender, handle]);
  return ready;
};

/** Camera "look": night-vision for the IR trail cam, a focus pull on the crash zoom. */
export const lensFilter = (t: number, cam: Cam) => {
  if (cam.shot === "irDoor") {
    const on = 1 + 1.6 * Math.exp(-Math.max(0, t - EV.irOn) * 9);
    return `grayscale(1) sepia(1) hue-rotate(68deg) saturate(2.4) brightness(${(1.05 * on).toFixed(3)}) contrast(1.35)`;
  }
  if (cam.shot === "hiddenCam") {
    const b = Math.sin(clamp((t - EV.zoom) / 0.65) * Math.PI) * 5;
    return b > 0.05 ? `blur(${b.toFixed(2)}px)` : "none";
  }
  return "none";
};

export const ThreeView: React.FC<{ t: number; ready: boolean; camOverride?: Cam }> = ({ t, ready, camOverride }) => {
  const { width, height } = useVideoConfig();
  const cam = camOverride ?? cameraAt(t);
  return (
    <AbsoluteFill style={{ filter: lensFilter(t, cam) }}>
      <ThreeCanvas
        width={width}
        height={height}
        shadows
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
        camera={{ fov: 40, near: 0.05, far: 60, position: [0, 3, 3] }}
      >
        <Scene t={t} cam={cam} ready={ready} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};

export const NightHunter: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const ready = useFontsReady();
  const cam = cameraAt(t);
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <ThreeView t={t} ready={ready} />
      <Overlays t={t} cam={cam} />
      <Soundtrack />
    </AbsoluteFill>
  );
};

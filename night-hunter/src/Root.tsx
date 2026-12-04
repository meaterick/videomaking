import { Composition, Still } from "remotion";
import { DebugView } from "./DebugView";
import { NightHunter } from "./NightHunter";
import { Thumbnail } from "./Thumbnail";
import { DURATION_FRAMES, FPS, HEIGHT, WIDTH } from "./timeline";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition id="NightHunter" component={NightHunter} durationInFrames={DURATION_FRAMES} fps={FPS} width={WIDTH} height={HEIGHT} />
      <Still id="Thumbnail" component={Thumbnail} width={WIDTH} height={HEIGHT} />
      <Still id="Debug" component={DebugView} width={WIDTH} height={HEIGHT} defaultProps={{ t: 20, pos: [-1.5, 1.6, -0.6], target: [-2.2, 1.5, -1.6], fov: 30 }} />
    </>
  );
};

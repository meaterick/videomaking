import { Composition, getStaticFiles, Still } from "remotion";
import { calculateReelMetadata, Cover, Reel } from "./Reel";

/** Every compiled reel under public/reels/<id>/timeline.json. */
const reelIds = () =>
  getStaticFiles()
    .map((f) => /^reels\/([^/]+)\/timeline\.json$/.exec(f.name)?.[1])
    .filter((x): x is string => !!x)
    .sort();

export const RemotionRoot: React.FC = () => {
  const ids = reelIds();
  const first = ids[0] ?? "example";
  const common = { width: 1080, height: 1920, fps: 30, calculateMetadata: calculateReelMetadata };
  return (
    <>
      {/* The factory renders these two with --props '{"id": "<reel>"}' */}
      <Composition id="Reel" component={Reel} durationInFrames={300} defaultProps={{ id: first, timeline: null }} {...common} />
      <Still id="Cover" component={Cover} defaultProps={{ id: first, timeline: null }} {...common} />
      {/* One entry per reel for browsing in the Studio */}
      {ids.map((id) => (
        <Composition key={id} id={`r-${id}`} component={Reel} durationInFrames={300} defaultProps={{ id, timeline: null }} {...common} />
      ))}
    </>
  );
};

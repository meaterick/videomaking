import { Audio } from "@remotion/media";
import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, CalculateMetadataFunction, staticFile, useCurrentFrame } from "remotion";
import * as THREE from "three";
import { beatAt, cameraAt } from "./engine/camera";
import type { Timeline } from "./engine/types";
import { FONT_TITLE, useFontsReady } from "./fonts";
import { Overlays, Pane, paneStyle } from "./overlay/Overlays";
import { Scene, useFrameState } from "./Scene";

export type ReelProps = { id: string; timeline?: Timeline | null };

/** Loads public/reels/<id>/timeline.json (written by `npm run factory -- plan <id>`). */
export const calculateReelMetadata: CalculateMetadataFunction<ReelProps> = async ({ props }) => {
  const tl: Timeline = props.timeline ?? (await (await fetch(staticFile(`reels/${props.id}/timeline.json`))).json());
  return { durationInFrames: tl.frames, fps: tl.fps, width: tl.width, height: tl.height, props: { ...props, timeline: tl } };
};

const GL = { antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 };

/** One output frame: the 3D pane(s) plus the 2D layer. */
export const ReelFrame: React.FC<{ tl: Timeline; t: number; ready: boolean; cover?: boolean }> = ({ tl, t, ready, cover }) => {
  const fr = useFrameState(tl, t);
  const b = beatAt(tl, t);
  const split = b.shots.length > 1;
  const boxes = split
    ? [
        { x: 0, y: 0, w: tl.width, h: tl.height / 2 },
        { x: 0, y: tl.height / 2, w: tl.width, h: tl.height / 2 },
      ]
    : [{ x: 0, y: 0, w: tl.width, h: tl.height }];
  const panes: Pane[] = boxes.map((p, i) => ({ ...p, cam: cameraAt(tl, fr.prov, t, i, p.w / p.h) }));
  const style = paneStyle(tl, b, t);
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {panes.map((p, i) => (
        <div key={`${split ? "s" : "f"}${i}`} style={{ position: "absolute", left: p.x, top: p.y, width: p.w, height: p.h, overflow: "hidden" }}>
          <div style={style}>
            <ThreeCanvas width={p.w} height={p.h} shadows gl={GL} camera={{ fov: 40, near: 0.05, far: 80, position: [0, 2, 4] }}>
              <Scene tl={tl} fr={fr} cam={p.cam} ready={ready} />
            </ThreeCanvas>
          </div>
        </div>
      ))}
      <Overlays tl={tl} t={t} fr={fr} panes={panes} b={b} cover={cover} />
    </AbsoluteFill>
  );
};

export const Reel: React.FC<ReelProps> = ({ timeline }) => {
  const frame = useCurrentFrame();
  const ready = useFontsReady();
  if (!timeline) return <AbsoluteFill style={{ background: "#111" }} />;
  return (
    <>
      <ReelFrame tl={timeline} t={frame / timeline.fps} ready={ready} />
      {timeline.audio && <Audio src={staticFile(timeline.audio)} />}
    </>
  );
};

/** Thumbnail: the cover frame with a big title (kept inside the 4:5 grid crop). */
export const Cover: React.FC<ReelProps> = ({ timeline }) => {
  const ready = useFontsReady();
  if (!timeline) return <AbsoluteFill style={{ background: "#111" }} />;
  const lines = timeline.cover.title.split("\n");
  return (
    <AbsoluteFill>
      <ReelFrame tl={timeline} t={timeline.cover.t} ready={ready} cover />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 38%, rgba(0,0,0,0) 70%, rgba(0,0,0,0.35) 100%)" }} />
      <div style={{ position: "absolute", top: 380, left: 50, width: 980, display: "flex", flexDirection: "column", alignItems: "center" }}>
        {lines.map((l, i) => (
          <div
            key={i}
            style={{
              fontFamily: FONT_TITLE,
              fontSize: lines.length > 2 ? 112 : 132,
              lineHeight: 1.1,
              textAlign: "center",
              color: i === lines.length - 1 && lines.length > 1 ? "#FFE14D" : "#ffffff",
              WebkitTextStroke: "24px #111",
              paintOrder: "stroke fill",
              transform: `rotate(${i % 2 ? 1.5 : -1.5}deg)`,
            }}
          >
            {l}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

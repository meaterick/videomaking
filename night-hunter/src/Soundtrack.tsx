import { Audio } from "@remotion/media";
import { Sequence, staticFile, useVideoConfig } from "remotion";
import { LINES } from "./timeline";

// Placeholder until the score and effects are generated: narration only.
export const Soundtrack: React.FC = () => {
  const { fps } = useVideoConfig();
  return (
    <>
      {LINES.map((l) => (
        <Sequence key={l.id} from={Math.round(l.start * fps)} layout="none">
          <Audio src={staticFile(`audio/voice/${l.id}.wav`)} />
        </Sequence>
      ))}
    </>
  );
};

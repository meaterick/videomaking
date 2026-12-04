import { Audio } from "@remotion/media";
import { staticFile } from "remotion";

// The whole soundtrack — narration, score, ambience and Foley — is mixed and
// mastered offline by scripts/gen_audio.py (timed from scripts/timing.json),
// so the video just plays one file from frame 0.
export const Soundtrack: React.FC = () => <Audio src={staticFile("audio/soundtrack.mp3")} />;

import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

// Open-source Korean fonts (SIL OFL, from Google Fonts), bundled in public/fonts.
export const FONT_SUB = "Noto Sans KR"; // broadcast-style subtitles
export const FONT_TITLE = "Nanum Myeongjo"; // documentary title cards
export const FONT_HAND = "Nanum Pen Script"; // handwriting on the sticky note

export const fontsReady = Promise.all([
  loadFont({ family: FONT_SUB, url: staticFile("fonts/NotoSansKR-Medium.ttf"), weight: "500" }),
  loadFont({ family: FONT_SUB, url: staticFile("fonts/NotoSansKR-Bold.ttf"), weight: "700" }),
  loadFont({ family: FONT_TITLE, url: staticFile("fonts/NanumMyeongjo-ExtraBold.ttf"), weight: "800" }),
  loadFont({ family: FONT_HAND, url: staticFile("fonts/NanumPenScript.ttf") }),
]).then(() =>
  Promise.all([
    document.fonts.load(`500 48px "${FONT_SUB}"`, "새벽 두 시"),
    document.fonts.load(`700 48px "${FONT_SUB}"`, "야간"),
    document.fonts.load(`800 64px "${FONT_TITLE}"`, "한밤의 사냥꾼"),
    document.fonts.load(`64px "${FONT_HAND}"`, "다이어트 1일차"),
  ]),
);

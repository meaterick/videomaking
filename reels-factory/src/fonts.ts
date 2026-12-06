import { loadFont } from "@remotion/fonts";
import { useEffect, useState } from "react";
import { staticFile, useDelayRender } from "remotion";

// Open-source Korean fonts (SIL OFL, Google Fonts), bundled in public/fonts.
export const FONT_TITLE = "Black Han Sans"; // hooks, big text
export const FONT_BODY = "Jua"; // captions, stickers, bubbles
export const FONT_CARD = "Do Hyeon"; // cards, banners, UI
export const FONT_HAND = "Nanum Pen Script"; // whiteboards, notes, checklists

let promise: Promise<unknown> | null = null;
export const fontsReady = () => {
  if (!promise) {
    promise = Promise.all([
      loadFont({ family: FONT_TITLE, url: staticFile("fonts/BlackHanSans.ttf") }),
      loadFont({ family: FONT_BODY, url: staticFile("fonts/Jua.ttf") }),
      loadFont({ family: FONT_CARD, url: staticFile("fonts/DoHyeon.ttf") }),
      loadFont({ family: FONT_HAND, url: staticFile("fonts/NanumPenScript.ttf") }),
    ]).then(() =>
      Promise.all([FONT_TITLE, FONT_BODY, FONT_CARD, FONT_HAND].map((f) => document.fonts.load(`64px "${f}"`, "가나다 ABC 123"))),
    );
  }
  return promise;
};

/** Blocks rendering until the fonts are in (canvas textures need them too). */
export const useFontsReady = () => {
  const [ready, setReady] = useState(false);
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("Loading Korean fonts"));
  useEffect(() => {
    fontsReady()
      .then(() => {
        setReady(true);
        continueRender(handle);
      })
      .catch((e) => cancelRender(e));
  }, [continueRender, cancelRender, handle]);
  return ready;
};

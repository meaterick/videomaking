import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";

// Remotion's Node APIs ignore remotion.config.ts, so the same choices are made here:
// SwiftShader WebGL on GPU-less Linux, the pre-installed headless shell when present,
// JPEG frames at quality 92, BT.709 colour for phones.

export const ROOT = path.resolve(__dirname, "../..");
const PREINSTALLED = "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell";
const browserExecutable = fs.existsSync(PREINSTALLED) ? PREINSTALLED : null;
const chromiumOptions = { gl: (process.platform === "linux" ? "swangle" : "angle") as "swangle" | "angle" };

let served: Promise<string> | null = null;
/** Bundle the Remotion project once per process. */
export function serveUrl(): Promise<string> {
  if (!served) {
    let last = -10;
    served = bundle({
      entryPoint: path.join(ROOT, "src/index.ts"),
      publicDir: path.join(ROOT, "public"),
      rspack: false,
      onProgress: (p) => {
        if (p - last >= 25 || p === 100) {
          process.stdout.write(`  번들링 ${p}%\n`);
          last = p;
        }
      },
    });
  }
  return served;
}

let browser: ReturnType<typeof openBrowser> | null = null;
const getBrowser = () => {
  if (!browser) browser = openBrowser("chrome", { browserExecutable, chromiumOptions });
  return browser;
};
export async function closeBrowser() {
  if (browser) await (await browser).close({ silent: true });
  browser = null;
}

async function comp(id: string, compId: "Reel" | "Cover") {
  const url = await serveUrl();
  const inputProps = { id, timeline: null };
  const composition = await selectComposition({ serveUrl: url, id: compId, inputProps, browserExecutable, chromiumOptions, puppeteerInstance: await getBrowser() });
  return { url, composition, inputProps };
}

/** Render single frames (seconds) to images; returns the file paths. */
export async function renderStills(id: string, times: number[], outDir: string, scale = 0.5): Promise<string[]> {
  const { url, composition, inputProps } = await comp(id, "Reel");
  fs.mkdirSync(outDir, { recursive: true });
  const out: string[] = [];
  for (const t of times) {
    const frame = Math.min(composition.durationInFrames - 1, Math.max(0, Math.round(t * composition.fps)));
    const file = path.join(outDir, `f${String(frame).padStart(4, "0")}.jpg`);
    await renderStill({ serveUrl: url, composition, frame, output: file, inputProps, imageFormat: "jpeg", jpegQuality: 88, scale, browserExecutable, chromiumOptions, puppeteerInstance: await getBrowser(), overwrite: true, logLevel: "error" });
    out.push(file);
  }
  return out;
}

export async function renderCover(id: string, file: string) {
  const { url, composition, inputProps } = await comp(id, "Cover");
  await renderStill({ serveUrl: url, composition, frame: 0, output: file, inputProps, imageFormat: "png", browserExecutable, chromiumOptions, puppeteerInstance: await getBrowser(), overwrite: true, logLevel: "error" });
}

export async function renderVideo(id: string, file: string, opts: { scale?: number; crf?: number; concurrency?: number } = {}) {
  const { url, composition, inputProps } = await comp(id, "Reel");
  let lastPct = -10;
  const t0 = Date.now();
  await renderMedia({
    serveUrl: url,
    composition,
    inputProps,
    codec: "h264",
    outputLocation: file,
    imageFormat: "jpeg",
    jpegQuality: 92,
    colorSpace: "bt709",
    crf: opts.crf ?? 18,
    audioBitrate: "192k",
    scale: opts.scale ?? 1,
    concurrency: opts.concurrency ?? null,
    browserExecutable,
    chromiumOptions,
    puppeteerInstance: await getBrowser(),
    overwrite: true,
    logLevel: "error",
    onProgress: ({ progress, renderedFrames }) => {
      const pct = Math.floor(progress * 100);
      if (pct - lastPct >= 10) {
        lastPct = pct;
        const el = (Date.now() - t0) / 1000;
        process.stdout.write(`  렌더 ${pct}% (${renderedFrames}/${composition.durationInFrames}프레임, ${el.toFixed(0)}초)\n`);
      }
    },
  });
}

// Quick review stills: bundle once, render many frames at reduced scale.
//   node scripts/dev/stills.mjs <scale> <frame> [frame...]
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";

const [scaleArg, ...frameArgs] = process.argv.slice(2);
const scale = Number(scaleArg || 0.5);
const frames = frameArgs.map(Number);
const browserExecutable = "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell";
const chromiumOptions = { gl: "swangle" };
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts"), rspack: true, publicDir: path.resolve("public") });
const browser = await openBrowser("chrome", { browserExecutable, chromiumOptions });
// DEBUG='[{"t":20,"pos":[..],"target":[..],"fov":30}, ...]' renders the Debug still for each entry instead
const debug = process.env.DEBUG ? JSON.parse(process.env.DEBUG) : null;
const id = debug ? "Debug" : process.env.COMP || "NightHunter";
const composition = await selectComposition({ serveUrl, id, puppeteerInstance: browser, chromiumOptions, browserExecutable, inputProps: debug ? debug[0] : {} });
fs.mkdirSync("out/stills", { recursive: true });
if (debug) {
  for (let i = 0; i < debug.length; i++) {
    const output = `out/stills/debug${i}.png`;
    await renderStill({ composition: { ...composition, props: debug[i] }, serveUrl, output, inputProps: debug[i], scale, puppeteerInstance: browser, chromiumOptions, browserExecutable, imageFormat: "png" });
    console.log(output);
  }
}
for (const frame of frames) {
  const t0 = Date.now();
  const output = `out/stills/f${String(frame).padStart(4, "0")}.png`;
  await renderStill({ composition, serveUrl, output, frame, scale, puppeteerInstance: browser, chromiumOptions, browserExecutable, imageFormat: "png", timeoutInMilliseconds: 120000 });
  console.log(`${output}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
await browser.close({ silent: true });

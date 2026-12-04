// One chunk of a film, drawn over its frame range of the WHOLE composition (as render-film.ts's chunked render draws it).
//   node render-chunk.mjs <bundle-dir> <out.mp4> <from> <to> <scale> <crf> <concurrency>      frames [from, to)
// Runs in a Modal container (tools/cloud/modal_render.py) or here for the offline test.
import { openBrowser, renderMedia, selectComposition } from "@remotion/renderer";

const [serveUrl, out, from, to, scale, crf, conc] = process.argv.slice(2);
const s = Number(scale);
// the device scale as renderMedia sets it for its own browser (without it a scaled chunk draws other pixels)
const browser = await openBrowser("chrome", { forceDeviceScaleFactor: s });
try {
  const composition = await selectComposition({ serveUrl, id: "Film", puppeteerInstance: browser, timeoutInMilliseconds: 180000 });
  await renderMedia({ composition, serveUrl, codec: "h264", colorSpace: "bt709", outputLocation: out, crf: Number(crf), muted: true, timeoutInMilliseconds: 180000, concurrency: Number(conc), scale: s, puppeteerInstance: browser, frameRange: [Number(from), Number(to) - 1] });
} finally { await browser.close({ silent: true }).catch(() => {}); }

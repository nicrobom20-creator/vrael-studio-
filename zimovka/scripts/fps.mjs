import { chromium } from "playwright-core";
const url = process.argv[2] || "http://localhost:3457/";
const [W, H] = (process.argv[3] || "1280x720").split("x").map(Number);
const gpu = process.argv[4] === "gpu";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: gpu ? ["--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = [];
page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
page.on("pageerror", (e) => errs.push(e.message));
await page.goto(url);
await page.waitForTimeout(15000);
const gl = await page.evaluate(() => { const c = document.querySelector("canvas"); const g = c.getContext("webgl2"); const e = g.getExtension("WEBGL_debug_renderer_info"); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?"; });
const out = [];
for (const p of [0.03, 0.2, 0.43, 0.72]) {
  await page.evaluate((p) => window.scrollTo(0, p * (document.documentElement.scrollHeight - innerHeight)), p);
  await page.waitForTimeout(4000);
  const f = await page.evaluate(() => window.__zim.fps());
  out.push(p + ":" + f.toFixed(1));
}
console.log(JSON.stringify({ gl, W, H, fps: out, errs: [...new Set(errs)] }));
await browser.close();

import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const base = process.argv[2] || "http://127.0.0.1:3456";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  const errors = [], models = new Set();
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => {
    if (r.status() >= 400) errors.push(r.url());
    if (r.url().includes("/specimens/")) models.add(r.url().split("/").pop());
  });
  for (const [path, lang] of [["/atlas/", "ru"], ["/atlas/en/", "en"]]) {
    await page.goto(base + path);
    assert.equal(await page.locator("main").getAttribute("lang"), lang);
    assert.equal(await page.locator("article").count(), 6);
    assert.equal(await page.locator(".citation").count(), 8);
    for (const width of [320, 393, 820, 1366]) {
      await page.setViewportSize({ width, height: 800 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.SHOTS) await page.screenshot({path: process.env.SHOTS + lang + width + ".png"});
    }
    await page.locator(".experiment button").last().click();
    assert.match(await page.locator(".experiment [aria-live]").innerText(), /4[.,]1/);
    console.log(path, "OK");
  }
  await page.setViewportSize({width: 640, height: 540});
  await page.goto(base + "/?tier=low&reduced=1#7");
  await page.waitForSelector(".tools");
  await page.waitForSelector(".loader", { state: "detached", timeout: 90000 });
  await page.waitForSelector(".cap-vitals.on");
  assert.deepEqual(await page.locator(".num span").allTextContents(), ["7", "14", "13"]);
  assert.equal(await page.locator(".tools a").getAttribute("href"), "/atlas/#vitals");
  for (const id of [14, 18, 22]) {
    await page.keyboard.press(id === 22 ? "End" : id === 18 ? "5" : "4");
    await page.waitForSelector('[data-s="'+id+'"].on');
    if (process.env.SHOTS) await page.screenshot({path: process.env.SHOTS + id + ".png"});
  }
  await page.keyboard.press("ArrowRight");
  await page.waitForSelector(".ans.fin");
  assert.deepEqual([...models].sort(), ["acorn.glb","great-tit.glb","specimens.png"]);
  assert.deepEqual(errors, []);
  console.log("WebGL, models, vitals and final answer OK");
} finally {
  await browser.close();
}

// The Julia puzzle (julia.mjs): a Julia set's blobs, its arms turned whole round its junctions.
// (On the shelf for now; Mike wants it secret again later, as the Mandelbrot puzzle.)
import { test, expect } from "@playwright/test";
import { open, info, noErrors } from "./helpers.mjs";

const ready = (page) => page.waitForFunction(() => window.cutwist.info().id === "julia" && window.cutwist.info().idle, null, { timeout: 30_000 });

test("it's on the shelf, by the other fractals", async ({ page }) => {
  const errors = await open(page);
  await page.click(".nx-pick");
  const ids = await page.$$eval(".nx-card", (cs) => cs.map((c) => c.dataset.id));
  expect(ids.indexOf("julia")).toBeGreaterThan(ids.indexOf("sierpinski"));
  await page.click('.nx-card[data-id="julia"]');
  await ready(page);
  expect(await info(page)).toMatchObject({ julia: true, arms: 3, levels: 2, pieces: 9, junctions: 4, solved: true });
  await noErrors(errors);
});

test("turning the middle junction carries every arm, children and all; a tap turns a side junction's two", async ({ page }) => {
  const errors = await open(page, "?puzzle=julia");
  await ready(page);
  const rings = await page.evaluate(() => window.cutwist.juliaRings()), g = rings.find((r) => r.axis === 0);
  await page.mouse.move(g.x + g.r, g.y);
  await page.mouse.down();
  for (let k = 1; k <= 24; k++) { const a = (k / 24) * ((2 * Math.PI) / 3); await page.mouse.move(g.x + g.r * Math.cos(a), g.y - g.r * Math.sin(a)); }
  await page.mouse.up();
  await ready(page);
  expect((await info(page)).moves).toBe(1);
  let s = await page.evaluate(() => window.cutwist.state);
  expect(s.filter((v, i) => v !== i).length).toBe(9); // (all nine: the three arms, three nodes each)
  await page.click("#undo");
  await ready(page);
  const side = rings.find((r) => r.axis === 1);
  await page.mouse.click(side.x, side.y);
  await ready(page);
  s = await page.evaluate(() => window.cutwist.state);
  expect(s.filter((v, i) => v !== i).length).toBe(2);
  await noErrors(errors);
});

test("scrolling zooms about the pointer, a drag off the rings moves the view, a double-click fits it", async ({ page }) => {
  const errors = await open(page, "?puzzle=julia");
  await ready(page);
  const at = await page.evaluate(() => { const r = document.getElementById("plane").getBoundingClientRect(); return { x: r.left + r.width * 0.3, y: r.top + r.height * 0.3 }; });
  await page.mouse.move(at.x, at.y);
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, -200);
  await page.waitForTimeout(300);
  const zoomed = await page.evaluate(() => window.cutwist.juliaView());
  expect(zoomed.zoom).toBeGreaterThan(3);
  await page.mouse.move(at.x, at.y + 200);
  await page.mouse.down();
  await page.mouse.move(at.x - 120, at.y + 200, { steps: 4 });
  await page.mouse.up();
  expect((await page.evaluate(() => window.cutwist.juliaView())).center.x).toBeGreaterThan(zoomed.center.x);
  expect((await info(page)).moves).toBe(0);
  await page.mouse.dblclick(at.x, at.y + 200);
  expect(await page.evaluate(() => window.cutwist.juliaView())).toEqual({ zoom: 1, center: null });
  await noErrors(errors);
});

test("every bulb loads, scrambles and resets", async ({ page }) => {
  test.setTimeout(90_000);
  for (const [arms, pieces] of [[4, 16], [5, 25]]) {
    const errors = await open(page, `?puzzle=julia&arms=${arms}&levels=2`);
    await ready(page);
    expect(await info(page)).toMatchObject({ arms, pieces });
    await page.click("#scramble");
    await page.waitForFunction(() => window.cutwist.info().idle && window.cutwist.info().scrambled, null, { timeout: 30_000 });
    expect((await info(page)).solved).toBe(false);
    await page.click("#reset");
    await ready(page);
    expect((await info(page)).solved).toBe(true);
    await noErrors(errors);
  }
});

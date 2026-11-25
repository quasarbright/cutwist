// The Mandelbrot puzzle (mandel.mjs): secret (only a link opens it), a sliding torus drawn around the
// set, a band dragged around it slides a row and a sector dragged in or out slides a column.
import { test, expect } from "@playwright/test";
import { open, info, noErrors } from "./helpers.mjs";

const shelfIds = (page) => page.$$eval(".nx-card", (cs) => cs.map((c) => c.dataset.id));

test("it's secret: not on the shelf, until a link opens it, then next to the Sierpinski puzzle", async ({ page }) => {
  await open(page);
  await page.click(".nx-pick");
  expect(await shelfIds(page)).not.toContain("mandelbrot");
  await page.keyboard.press("Escape");
  const errors = await open(page, "?puzzle=mandelbrot");
  await page.waitForFunction(() => window.cutwist.info().id === "mandelbrot");
  const s = await info(page);
  expect(s).toMatchObject({ mandel: true, width: 8, height: 4, pieces: 32, solved: true });
  await page.click(".nx-pick");
  const ids = await shelfIds(page);
  expect(ids[ids.indexOf("sierpinski") + 1]).toBe("mandelbrot");
  await noErrors(errors);
});

// the cells a drag changed, as {x, y}
async function dragFrom(page, from, dx, dy) {
  const before = await page.evaluate(() => window.cutwist.state);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(from.x + (dx * k) / 12, from.y + (dy * k) / 12);
  await page.mouse.up();
  await page.waitForFunction(() => window.cutwist.info().idle);
  const after = await page.evaluate(() => window.cutwist.state);
  return after.flatMap((v, i) => (v !== before[i] ? [{ x: i % 8, y: Math.floor(i / 8) }] : []));
}

test("a drag along a band slides it around the set, a drag across bands slides the sector in",async ({ page }) => {
  const errors = await open(page, "?puzzle=mandelbrot");
  await page.waitForFunction(() => window.cutwist.info().id === "mandelbrot");
  // (sector 2, a quarter to three eighths of the way round: straight above the set's middle, near enough)
  const at = await page.evaluate(() => window.cutwist.cellCenter(2, 1));
  expect(await page.evaluate(({ x, y }) => window.cutwist.mandelCell(x, y), at)).toEqual({ x: 2, y: 1 });
  // (to the next sector's copy of the same row; then to the next band in, the same sector)
  const around = await page.evaluate(() => window.cutwist.cellCenter(3, 1)), inward = await page.evaluate(() => window.cutwist.cellCenter(2, 2));
  const row = await dragFrom(page, at, around.x - at.x, around.y - at.y);
  expect(row.length).toBe(8);
  expect(row.every((c) => c.y === 1)).toBe(true);
  await page.click("#undo");
  await page.waitForFunction(() => window.cutwist.info().idle);
  const col = await dragFrom(page, at, inward.x - at.x, inward.y - at.y);
  expect(col.length).toBe(4);
  expect(col.every((c) => c.x === 2)).toBe(true);
  await page.click("#undo");
  await page.waitForFunction(() => window.cutwist.info().idle);
  expect((await info(page)).solved).toBe(true);
  await noErrors(errors);
});

test("the set itself isn't a cell, and it scrambles, and resets to solved", async ({ page }) => {
  const errors = await open(page, "?puzzle=mandelbrot");
  await page.waitForFunction(() => window.cutwist.info().id === "mandelbrot");
  const mid = await page.evaluate(() => { const r = document.getElementById("plane").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  // (the frame's middle is −3/4, in the set's main cardioid... at its edge: a little right is inside)
  expect(await page.evaluate(({ x, y }) => window.cutwist.mandelCell(x + 40, y), mid)).toBeNull();
  await page.click("#scramble");
  await page.waitForFunction(() => window.cutwist.info().idle && window.cutwist.info().scrambled, null, { timeout: 20_000 });
  expect((await info(page)).solved).toBe(false);
  await page.click("#reset");
  await page.waitForFunction(() => window.cutwist.info().idle);
  expect((await info(page)).solved).toBe(true);
  await noErrors(errors);
});

test("scrolling zooms in about the pointer, right-drag moves the view, a double-click fits the set again", async ({ page }) => {
  const errors = await open(page, "?puzzle=mandelbrot");
  await page.waitForFunction(() => window.cutwist.info().id === "mandelbrot");
  const at = await page.evaluate(() => window.cutwist.cellCenter(2, 1));
  const before = await page.evaluate(({ x, y }) => window.cutwist.mandelCell(x, y), at);
  await page.mouse.move(at.x, at.y);
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, -200);
  await page.waitForTimeout(400); // (a frame or two: the view worked out again)
  // (the point under the pointer stays put: still the same cell)
  expect(await page.evaluate(({ x, y }) => window.cutwist.mandelCell(x, y), at)).toEqual(before);
  const zoomed = await page.evaluate(() => window.cutwist.mandelView());
  expect(zoomed.zoom).toBeGreaterThan(3);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(at.x - 100, at.y, { steps: 4 });
  await page.mouse.up({ button: "right" });
  const panned = await page.evaluate(() => window.cutwist.mandelView());
  expect(panned.center.x).toBeGreaterThan(zoomed.center.x);
  expect((await info(page)).moves).toBe(0); // (moving the view isn't a move)
  await page.mouse.dblclick(at.x, at.y);
  expect(await page.evaluate(() => window.cutwist.mandelView())).toEqual({ zoom: 1, center: null });
  await noErrors(errors);
});

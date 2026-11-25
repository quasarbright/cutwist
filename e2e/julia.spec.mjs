// The Julia puzzle (julia.mjs): secret (only a link opens it), the blobs of a Julia set turned round
// its junctions.
import { test, expect } from "@playwright/test";
import { open, info, noErrors } from "./helpers.mjs";

const shelfIds = (page) => page.$$eval(".nx-card", (cs) => cs.map((c) => c.dataset.id));
const ready = (page) => page.waitForFunction(() => window.cutwist.info().id === "julia" && window.cutwist.info().idle, null, { timeout: 30_000 });

test("it's secret, then on the shelf by the other fractals once a link opens it", async ({ page }) => {
  await open(page);
  await page.click(".nx-pick");
  expect(await shelfIds(page)).not.toContain("julia");
  await page.keyboard.press("Escape");
  const errors = await open(page, "?puzzle=julia");
  await ready(page);
  expect(await info(page)).toMatchObject({ julia: true, arms: 3, levels: 2, pieces: 9, junctions: 4, solved: true });
  await page.click(".nx-pick");
  const ids = await shelfIds(page);
  expect(ids.indexOf("julia")).toBeGreaterThan(ids.indexOf("sierpinski"));
  await noErrors(errors);
});

test("a tap on a ring turns its junction a step; a drag round it, as far as it goes", async ({ page }) => {
  const errors = await open(page, "?puzzle=julia");
  await ready(page);
  const rings = await page.evaluate(() => window.cutwist.juliaRings());
  // (a tap: the three blobs there trade places)
  await page.mouse.click(rings[1].x, rings[1].y);
  await ready(page);
  let s = await page.evaluate(() => window.cutwist.state);
  expect(s.filter((v, i) => v !== i).length).toBe(3);
  await page.click("#undo");
  await ready(page);
  // (a drag a third of the way round the main junction, counterclockwise)
  const g = rings[0];
  await page.mouse.move(g.x + g.r, g.y);
  await page.mouse.down();
  for (let k = 1; k <= 24; k++) { const a = (k / 24) * ((2 * Math.PI) / 3); await page.mouse.move(g.x + g.r * Math.cos(a), g.y - g.r * Math.sin(a)); }
  await page.mouse.up();
  await ready(page);
  expect((await info(page)).moves).toBe(1);
  s = await page.evaluate(() => window.cutwist.state);
  expect(s.filter((v, i) => v !== i).length).toBe(3);
  await noErrors(errors);
});

test("every bulb loads, scrambles and resets, with its blobs where they're drawn", async ({ page }) => {
  test.setTimeout(90_000);
  for (const arms of [2, 4, 5]) {
    const errors = await open(page, `?puzzle=julia&arms=${arms}&levels=2`);
    await ready(page);
    const s = await info(page);
    expect(s.arms).toBe(arms);
    expect(s.junctions).toBe(4);
    // (each ring sits where its blobs meet: the blobs drawn just round it are its own)
    const rings = await page.evaluate(() => window.cutwist.juliaRings());
    const seen = await page.evaluate(({ x, y, r }) => new Set(Array.from({ length: 24 }, (_, i) => window.cutwist.juliaPositionAt(x + 0.6 * r * Math.cos((i * Math.PI) / 12), y + 0.6 * r * Math.sin((i * Math.PI) / 12)))).size, rings[0]);
    expect(seen).toBeGreaterThanOrEqual(arms);
    await page.click("#scramble");
    await page.waitForFunction(() => window.cutwist.info().idle && window.cutwist.info().scrambled, null, { timeout: 30_000 });
    expect((await info(page)).solved).toBe(false);
    await page.click("#reset");
    await ready(page);
    expect((await info(page)).solved).toBe(true);
    await noErrors(errors);
  }
});

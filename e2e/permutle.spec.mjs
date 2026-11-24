// Permutle (permutle.mjs): the sliding torus of letters, through the shelf, its buttons, its link
// and a real drag.
import { test, expect } from "@playwright/test";
import { open, info, turn, finish, noErrors, pick } from "./helpers.mjs";

let errors;
test.beforeEach(async ({ page }) => { errors = await open(page); });
test.afterEach(async () => { await noErrors(errors); });

// a start: CRANE SLIDE EVERY ROUND SOLVE with EVERY slid one right, then the first column two down
const DEALT = "RRANESLIDECEVERSOUNDYOLVE";
async function openGrid(page, letters) {
  await page.goto(`/index.html?puzzle=permutle&letters=${letters}`);
  await page.waitForFunction(() => !!window.cutwist);
}

const sizeRow = (page) => page.locator("#paramControls .control").filter({ has: page.locator(".name", { hasText: /^size$/ }) });

test("it opens from the shelf already dealt, 4×4: no row a word, flat (3D off), no solved card", async ({ page }) => {
  await pick(page, "permutle");
  const s = await info(page);
  expect(s).toMatchObject({ permutle: true, title: "4×4 Permutle", width: 4, height: 4, pieces: 16, solved: false, scrambled: true, moves: 0, surface3D: true, views: { flat: true, surface: false }, flips: "" });
  expect(s.letters).toMatch(/^[A-Z]{16}$/);
  expect(s.rows.join("")).toBe(s.letters);
  expect(s.wordRows).toEqual([false, false, false, false]);
  await expect(page.locator("#plane")).toBeVisible();
  await expect(page.locator("#reference")).toBeHidden();
  await expect(page.locator(".nx-viewbtn")).toBeVisible(); // (its flat and 3D surface toggles)
  await expect(page.locator("#paramControls .control")).toHaveCount(1); // (just its size)
  await expect(page.locator("#scramble")).toHaveText("new puzzle");
  await expect(page.locator("#shareWords")).toBeVisible(); // (from the start)
  await expect(page.locator(".nx-empty")).toHaveText("make every row a word · drag a row or column"); // (the empty tape)
  expect(new URL(page.url()).searchParams.get("letters")).toBe(s.letters);
  // (no share on the other puzzles)
  await pick(page, "sliding-torus");
  await expect(page.locator("#shareWords")).toBeHidden();
});

test("a link's letters are the start; rows go green; solved, share gives the colors and that start", async ({ page }) => {
  await openGrid(page, DEALT);
  expect(await info(page)).toMatchObject({ rows: ["RRANE", "SLIDE", "CEVER", "SOUND", "YOLVE"], wordRows: [false, true, false, true, false], solved: false });
  // (before it's solved, the gray rows too)
  expect(await page.evaluate(() => window.cutwist.wordsResult())).toMatch(/^Permutle 5×5\n⬛{5}\n🟩{5}\n⬛{5}\n🟩{5}\n⬛{5}\n0 moves/u);
  await turn(page, [1, 0, -2]);
  expect((await info(page)).wordRows).toEqual([true, true, false, true, true]);
  await turn(page, [0, 2, -1]);
  const s = await info(page);
  expect(s.rows).toEqual(["CRANE", "SLIDE", "EVERY", "ROUND", "SOLVE"]);
  expect(s.solved).toBe(true);
  await expect(page.locator("#tapeStatus")).toHaveText("solved · 2 moves");
  await expect(page.locator("#shareWords")).toBeVisible();
  const result = await page.evaluate(() => window.cutwist.wordsResult());
  expect(result).toMatch(new RegExp(`^Permutle 5×5\\n(🟩{5}\\n){5}2 moves · [\\d.:]+\\nhttp\\S+/index\\.html\\?puzzle=permutle&letters=${DEALT}$`, "u"));
  // (reset goes back to the start, never anywhere else)
  await page.click("#reset");
  expect((await info(page)).rows.join("")).toBe(DEALT);
  await page.click("#reset");
  expect((await info(page)).rows.join("")).toBe(DEALT);
});

test("new puzzle: new letters, dealt, in the link; the link opens the same start", async ({ page }) => {
  await pick(page, "permutle");
  const before = await info(page);
  await page.click("#scramble");
  const after = await info(page);
  expect(after.letters).not.toBe(before.letters);
  expect(after.solved).toBe(false);
  const url = new URL(page.url());
  expect(url.searchParams.get("letters")).toBe(after.letters);
  await page.goto(`/index.html${url.search}`);
  await page.waitForFunction(() => !!window.cutwist);
  expect((await info(page)).rows.join("")).toBe(after.letters);
  // (not a grid of letters: a new puzzle instead)
  await openGrid(page, "CRANE");
  expect((await info(page)).letters).toMatch(/^[A-Z]{16}$/); // (4×4, the default)
});

test("the size stepper: 3 to 5, new letters for each; a link's letters set the size", async ({ page }) => {
  await pick(page, "permutle");
  const up = sizeRow(page).getByRole("button", { name: "+" }), down = sizeRow(page).getByRole("button", { name: "−" });
  // (4×4 to start)
  await up.click();
  let s = await info(page);
  expect(s).toMatchObject({ title: "5×5 Permutle", width: 5, pieces: 25, solved: false });
  expect(s.letters).toMatch(/^[A-Z]{25}$/);
  await expect(up).toBeDisabled(); // (5 is the most)
  await down.click(); await down.click();
  s = await info(page);
  expect(s).toMatchObject({ title: "3×3 Permutle", width: 3, pieces: 9 });
  expect(s.letters).toMatch(/^[A-Z]{9}$/);
  await expect(down).toBeDisabled(); // (3 the fewest)
  // (a 16-letter link is 4×4, whatever its n says)
  await openGrid(page, "WORDSLIDTEAMCODE&n=3");
  s = await info(page);
  expect(s).toMatchObject({ width: 4, letters: "WORDSLIDTEAMCODE" });
  await expect(sizeRow(page).locator("input")).toHaveValue("4");
});

test("on a phone: the view button (flat, 3D), the share button under the grid", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openGrid(page, DEALT);
  await expect(page.locator("#view")).toBeVisible();
  const grid = await page.locator("#plane").boundingBox(), share = await page.locator("#shareWords").boundingBox();
  const cell = await page.evaluate(() => [window.cutwist.cellCenter(0, 4), window.cutwist.cellCenter(4, 4)]);
  expect(share.y).toBeGreaterThan(cell[0].y);
  expect(share.y + share.height).toBeLessThanOrEqual(grid.y + grid.height);
  expect(Math.abs(share.x + share.width / 2 - (cell[0].x + cell[1].x) / 2)).toBeLessThan(2); // (centered)
});

// LAME JOLT WHAT EXIT, all upright
const MIRRORS = "LAMEJOLTWHATEXIT";

test("the Klein bottle: a column through the twisted seam mirrors its tiles; A stays A, L turns J, E turns red", async ({ page }) => {
  await page.goto(`/index.html?puzzle=permutle-klein&letters=${MIRRORS}`);
  await page.waitForFunction(() => !!window.cutwist);
  expect(await info(page)).toMatchObject({ title: "4×4 Permutle (klein bottle)", topology: "klein", rows: ["LAME", "JOLT", "WHAT", "EXIT"], flips: "" });
  // (column 0 up: L leaves the top into column 3's bottom, mirrored; column 3's E into column 0's)
  await turn(page, [1, 0, -1]);
  let s = await info(page);
  expect(s.rows).toEqual(["JAMT", "WOLT", "EHAT", "?XIJ"]);
  // (back down: unmirrored again, the words back)
  await turn(page, [1, 0, 1]);
  expect((await info(page)).rows).toEqual(["LAME", "JOLT", "WHAT", "EXIT"]);
  // (a row never crosses a twisted seam on the Klein bottle: nothing mirrors)
  await turn(page, [0, 0, 1]);
  expect((await info(page)).rows[0]).toBe("ELAM");
});

test("the projective plane: a row through the twisted side turns its tiles upside down (E stays E, T turns red, M and W swap)", async ({ page }) => {
  await page.goto(`/index.html?puzzle=permutle-rp2&letters=${MIRRORS}`);
  await page.waitForFunction(() => !!window.cutwist);
  await turn(page, [0, 0, 1]); // (row 0 right: E leaves into row 3, upside down; row 3's T into row 0)
  expect((await info(page)).rows).toEqual(["?LAM", "JOLT", "WHAT", "EEXI"]);
  await turn(page, [0, 0, 1]); // (and M, upside down, is W)
  expect((await info(page)).rows[3]).toBe("WEEX");
});

test("a new twisted Permutle deals mirrored tiles, in its link, and the link opens the same start; share names the surface", async ({ page }) => {
  await pick(page, "permutle-klein");
  const s = await info(page);
  expect(s).toMatchObject({ title: "4×4 Permutle (klein bottle)", topology: "klein", solved: false });
  const url = new URL(page.url());
  expect(url.searchParams.get("puzzle")).toBe("permutle-klein");
  expect(url.searchParams.get("letters")).toBe(s.letters);
  expect(url.searchParams.get("flips") ?? "").toBe(s.flips);
  await page.goto(`/index.html${url.search}`);
  await page.waitForFunction(() => !!window.cutwist);
  expect(await info(page)).toMatchObject({ letters: s.letters, flips: s.flips, rows: s.rows });
  const result = await page.evaluate(() => window.cutwist.wordsResult());
  expect(result.split("\n")[0]).toBe("Permutle 4×4 (klein bottle)");
  expect(result).toContain(`?puzzle=permutle-klein&letters=${s.letters}`);
  if (s.flips) expect(result).toContain(`&flips=${s.flips}`);
});

test("the 3D surface: off to start, on from the view menu, and in the link", async ({ page }) => {
  await page.goto(`/index.html?puzzle=permutle-klein&letters=${MIRRORS}`);
  await page.waitForFunction(() => !!window.cutwist);
  await expect(page.locator("#c")).toBeHidden();
  await page.click(".nx-viewbtn");
  await page.click("#view3D");
  await expect(page.locator("#c")).toBeVisible();
  expect((await info(page)).views).toEqual({ flat: true, surface: true });
  expect(new URL(page.url()).searchParams.get("3d")).toBe("on");
  // (the surface alone: the share button under it, clear of the front and back labels)
  await page.click("#viewFlat");
  await expect(page.locator("#plane")).toBeHidden();
  await expect(page.locator("#shareWords")).toBeVisible();
});

test("the letters' glyphs are as symmetric as what they read as says", async ({ page }) => {
  // every capital, mirrored each way, drawn beside the glyph of what readLetter says it reads as
  // (or every capital, when it's nothing): the same picture, or none alike
  const bad = await page.evaluate(async () => {
    const { glyph } = await import("/planar-view.mjs"), { readLetter } = await import("/permutle.mjs");
    const S = 64, cv = Object.assign(document.createElement("canvas"), { width: S, height: S }), ctx = cv.getContext("2d", { willReadFrequently: true });
    const draw = (ch, o) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, S, S);
      ctx.translate(S / 2, S / 2); ctx.scale(o & 1 ? -1 : 1, o & 2 ? -1 : 1); ctx.translate(-S * 0.3, -S * 0.35);
      ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#fff";
      glyph(ctx, ch, S * 0.6, S * 0.7);
      return ctx.getImageData(0, 0, S, S).data;
    };
    const diff = (a, b) => { let d = 0; for (let i = 3; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) > 128; return d; };
    const AZ = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"], up = Object.fromEntries(AZ.map((c) => [c, draw(c, 0)])), out = [];
    for (const c of AZ) for (const o of [1, 2, 3]) {
      const m = draw(c, o), r = readLetter(c, o);
      if (r) { if (diff(m, up[r]) > 12) out.push(`${c}${o} should look like ${r}`); }
      else for (const d of AZ) if (diff(m, up[d]) <= 12) out.push(`${c}${o} looks like ${d}`);
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test("dragging a cell slides its column", async ({ page }) => {
  await openGrid(page, DEALT);
  const before = (await info(page)).rows;
  const a = await page.evaluate(() => window.cutwist.cellCenter(2, 1));
  const b = await page.evaluate(() => window.cutwist.cellCenter(2, 2));
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x + 3, b.y + 2, { steps: 10 });
  await page.mouse.up();
  await finish(page);
  const after = await info(page);
  expect(after.moves).toBe(1);
  expect(after.rows.map((r) => r[2])).toEqual([4, 0, 1, 2, 3].map((y) => before[y][2]));
});

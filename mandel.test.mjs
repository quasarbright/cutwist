import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldAt, cellOf, MANDEL_PRESETS } from "./mandel.mjs";

test("the angle is the external angle: right is 0, up a quarter, left a half, down three quarters", () => {
  for (const [c, t] of [[[3, 0], 0], [[-0.75, 3], 0.25], [[-2.5, 0], 0.5], [[-0.75, -3], 0.75], [[0.3, 0.01], 0.0]]) {
    const f = fieldAt(...c);
    let d = f.u - t; d -= Math.round(d);
    assert.ok(Math.abs(d) < 0.02, `${c}: ${f.u}`);
  }
  // (the two rays landing at the period-2 bulb's root, −3/4, are 1/3 and 2/3: just above it and just below)
  assert.ok(Math.abs(fieldAt(-0.75, 0.02).u - 1 / 3) < 0.02);
  assert.ok(Math.abs(fieldAt(-0.75, -0.02).u - 2 / 3) < 0.02);
});

test("the band coordinate is the potential's: it climbs going in, by one each time the potential halves", () => {
  const a = fieldAt(2, 2), b = fieldAt(1, 1), c = fieldAt(0.4, 0.4);
  assert.ok(a.v < b.v && b.v < c.v);
  // far out the potential is log|c|, so v = −log₂ log|c|
  const far = fieldAt(1e3, 0);
  assert.ok(Math.abs(far.v + Math.log2(Math.log(1e3))) < 1e-3, far.v);
  // inside the set: nothing
  for (const c of [[0, 0], [-1, 0], [-0.12, 0.75], [0.25, 0.4]]) assert.equal(fieldAt(...c), null, String(c));
});

test("a band is a row on a modulus: bands H apart are the same row", () => {
  const P = { W: 8, H: 4 };
  assert.deepEqual(cellOf(P, 0.3, 1.5), { x: 2, y: 1, band: 1 });
  assert.equal(cellOf(P, 0.3, 5.5).y, 1);
  assert.equal(cellOf(P, 0.3, -2.5).y, 1);
  assert.equal(cellOf(P, 0.999999, 0).x, 7);
  assert.equal(MANDEL_PRESETS[0].id, "mandelbrot"); // (on the shelf for now; secret again later)
});

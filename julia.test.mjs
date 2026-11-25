import { test } from "node:test";
import assert from "node:assert/strict";
import { buildJulia, blobOf, levelOf, positionOf, applyJuliaMove, isJuliaSolved, solvedJuliaState, inverseJuliaMove, juliaScrambleMoves } from "./julia.mjs";

test("a 1/q bulb's Julia set: q blobs at α, then q − 1 more per junction, doubling each level", () => {
  for (const q of [2, 3, 4, 5]) for (const L of [1, 2, 3]) {
    const P = buildJulia({ arms: q, levels: L }), l = P.L;
    assert.equal(P.n, q + (q - 1) * (2 ** l - 1), `${q} ${l}`);
    assert.equal(P.junctions.length, 2 ** l, `${q} ${l}: every junction found its blobs`);
    for (const J of P.junctions) assert.equal(new Set(J.blobs.map((b) => b.pos)).size, q);
  }
  // (four and five arms stop at two levels)
  assert.equal(buildJulia({ arms: 5, levels: 3 }).L, 2);
});

test("a point's blob is the one whose center the dynamics takes it along with", () => {
  const P = buildJulia({ arms: 3, levels: 2 });
  // the rabbit's level-0 blobs: the one round 0, round c, round c² + c
  for (const [i, [x, y]] of P.cycle.entries()) {
    const b = blobOf(P, x + 0.01, y - 0.01);
    assert.ok(b, `${i}`);
    assert.deepEqual(positionOf(P, b.center), { pos: i, direct: true });
  }
  // the level-1 blobs are −c and −(c² + c), around −α
  const b = blobOf(P, -P.cycle[1][0], -P.cycle[1][1] + 0.01);
  assert.equal(levelOf(P, b.center), 1);
  assert.equal(blobOf(P, 2, 2), null); // (outside)
});

test("a turn cycles the blobs at a junction; q turns, or a turn and its inverse, undo it", () => {
  const P = buildJulia({ arms: 3, levels: 2 }), s = solvedJuliaState(P);
  const at = P.junctions[0].blobs.map((b) => b.pos);
  applyJuliaMove(P, s, { axis: 0, layer: 0, q: 1 });
  assert.equal(s[at[1]], at[0]); // (the piece from the first blob is at the second)
  assert.ok(!isJuliaSolved(P, s));
  applyJuliaMove(P, s, inverseJuliaMove(P, { axis: 0, layer: 0, q: 1 }));
  assert.ok(isJuliaSolved(P, s));
  for (let i = 0; i < 3; i++) applyJuliaMove(P, s, { axis: 1, layer: 0, q: 1 });
  assert.ok(isJuliaSolved(P, s));
  const moves = juliaScrambleMoves(P);
  for (const m of moves) applyJuliaMove(P, s, m);
  for (const m of moves.slice().reverse()) applyJuliaMove(P, s, inverseJuliaMove(P, m));
  assert.ok(isJuliaSolved(P, s));
});

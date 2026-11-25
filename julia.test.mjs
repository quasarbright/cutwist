import { test } from "node:test";
import assert from "node:assert/strict";
import { buildJulia, nodeAt, blobOf, applyJuliaMove, isJuliaSolved, solvedJuliaState, inverseJuliaMove, juliaScrambleMoves } from "./julia.mjs";

const P3 = buildJulia({ arms: 3, levels: 2 });

test("the tree: q arms at α, each blob's q − 1 children at its biggest junction, every arm alike", () => {
  for (const [q, L, n] of [[3, 2, 9], [3, 3, 21], [4, 2, 16], [5, 2, 25]]) {
    const P = buildJulia({ arms: q, levels: L });
    assert.equal(P.n, n, `${q} ${L}`);
    assert.equal(P.junctions[0].order, q);
    for (const J of P.junctions.slice(1)) assert.equal(J.order, q - 1);
    // (every arm of a junction the same shape: as many nodes, at the same paths)
    for (const J of P.junctions) {
      const shapes = J.byPath.map((m) => [...m.keys()].sort().join());
      assert.ok(shapes.every((s) => s === shapes[0]), `${q} ${L}`);
    }
  }
  assert.equal(buildJulia({ arms: 5, levels: 3 }).L, 2); // (four and five arms stop at two levels)
});

test("a point shows the node of the blob it's in, or of the blob in the tree that blob hangs off", () => {
  const P = P3;
  // each of the blobs at α is an arm's first node
  for (const [i, [x, y]] of P.cycle.entries()) {
    const node = nodeAt(P, x + 0.01, y - 0.01);
    assert.ok(P.junctions[0].branches.includes(node), `${i}: ${node}`);
  }
  // a little blob round the edge of the big one round 0 is decoration: it shows that blob's node
  const body = nodeAt(P, 0.01, 0.01);
  let decorations = 0;
  for (let i = 0; i < 400; i++) {
    const a = (i / 400) * 2 * Math.PI, x = 0.42 * Math.cos(a), y = 0.42 * Math.sin(a), b = blobOf(P, x, y);
    if (b && Math.hypot(...b.center) > 1e-9 && nodeAt(P, x, y) === body) decorations++;
  }
  assert.ok(decorations > 0);
  assert.equal(nodeAt(P, 2, 2), -1); // (outside)
});

test("a turn at α carries each arm onto the next, children and all", () => {
  const P = P3, s = solvedJuliaState(P), J = P.junctions[0];
  applyJuliaMove(P, s, { axis: 0, layer: 0, q: 1 });
  // every node moved, each to the same place in the next arm
  for (let id = 0; id < P.n; id++) assert.notEqual(s[id], id);
  const [a, b] = J.branches;
  assert.equal(s[b], a);
  assert.equal(s[P.nodes[b].kids[0]], P.nodes[a].kids[0]);
  applyJuliaMove(P, s, inverseJuliaMove(P, { axis: 0, layer: 0, q: 1 }));
  assert.ok(isJuliaSolved(P, s));
});

test("a turn at another junction moves only the arms hanging off it; scrambles undo", () => {
  const P = P3, s = solvedJuliaState(P);
  applyJuliaMove(P, s, { axis: 1, layer: 0, q: 1 });
  assert.equal(s.filter((v, i) => v !== i).length, 2);
  applyJuliaMove(P, s, { axis: 1, layer: 0, q: 1 });
  assert.ok(isJuliaSolved(P, s));
  const moves = juliaScrambleMoves(P);
  for (const m of moves) applyJuliaMove(P, s, m);
  for (const m of moves.slice().reverse()) applyJuliaMove(P, s, inverseJuliaMove(P, m));
  assert.ok(isJuliaSolved(P, s));
});

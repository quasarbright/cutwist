// The Julia puzzle: the filled Julia set of z² + c for c at the center of the Mandelbrot set's 1/q
// bulb, cut into its blobs. Take the 1/3 bulb's (the rabbit): three blobs meet at the fixed point α,
// and every point that z² + c carries onto α (a junction) is where three blobs meet too. The blobs
// and junctions make a tree. The 1/q bulb's set has q at every junction.
//
// The puzzle's tree: the q blobs at α are its arms. Each blob hangs its children off one junction:
// its biggest one (the one carried onto α soonest), the q − 1 other blobs there, and so on down,
// `levels` deep. Every arm of a junction is then the same shape, so a turn carries each arm onto the
// next, children and all: at α all q arms go round, and at any other junction the q − 1 arms
// hanging off it (the arm back toward α stays put). Every other blob (the little ones round the
// edge, and the tree past its last level) is decoration: it shows the piece of the blob in the tree
// it hangs off, and moves with it.
//
// A blob is named by its center: the point in it that's carried onto 0 (0 goes round the q centers
// of the blobs at α). blobOf finds a point's blob: follow the point till it's close to one of those,
// then walk that center back along the point's own path (each step back, of the two square roots,
// the one the point took). Blobs are catalogued M levels deep (the steps a center takes to reach one
// at α), each with a code the shader works out too (see julia-view.mjs): which center at α it
// reaches, and for each step on the way, which side of a line through 0 it's on. A blob past M
// levels is drawn as the set's edge (too small to place: it shows from about ×10 zoomed in).
//
// State: Int32Array, node of the tree → the piece there. Solved: each piece home. Moves { axis: a
// junction, layer: 0, q: steps counterclockwise }, as every puzzle's. No drawing here.

const mod = (a, n) => ((a % n) + n) % n;
// the 1/q bulbs' centers (c with 0 periodic, period q)
export const JULIA_BULBS = {
  3: [-0.12256116687665361, 0.7448617666197442],
  4: [0.2822713907669139, 0.5300606175785253],
  5: [0.3795135880159237, 0.33493230559749754],
};
const NAMES = { 3: "Rabbit", 4: "Four-armed Julia", 5: "Five-armed Julia" };
export const JULIA_M = 14; // (levels of blobs catalogued)
export const JULIA_PRESETS = [{
  // (on the shelf for now: Mike wants it secret again, spec.secret, before he's done with it)
  id: "julia", name: "Julia", rule: "julia", size: 2, fixed: true, noCustom: true, arms: 3, levels: 2,
  params: [
    { key: "arms", label: "arms", min: 3, max: 5, title: "how many blobs meet at each junction: the Julia set of the 1/3, 1/4 or 1/5 bulb's center" },
    { key: "levels", label: "levels", min: 2, max: 3, title: "how deep the tree of pieces goes (four and five arms: two)" },
  ],
  title: (_, s) => `${s.levels}-level ${NAMES[s.arms]}`,
}];

// complex numbers as [x, y]
const csqrt = ([x, y]) => { const r = Math.hypot(x, y), a = Math.sqrt((r + x) / 2), b = Math.sqrt(Math.max(0, (r - x) / 2)); return [a, y < 0 ? -b : b]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const step = ([x, y], c) => [x * x - y * y + c[0], 2 * x * y + c[1]];

const MAXK = 4000, CLOSE = 1e-4, ESC = 1e3;
const ox = new Float64Array(MAXK), oy = new Float64Array(MAXK);
// The blob a point's in: { center, depth (steps till it was close to a center at α: for shading) },
// or null outside the filled Julia set (or too slow to tell).
export function blobOf(P, x, y) {
  const [cx, cy] = P.c, C = P.cycle;
  let k = 0, hit = -1;
  for (; k < MAXK; k++) {
    ox[k] = x; oy[k] = y;
    for (let i = 0; i < C.length; i++) if (Math.abs(x - C[i][0]) + Math.abs(y - C[i][1]) < CLOSE) { hit = i; break; }
    if (hit >= 0) break;
    if (x * x + y * y > ESC) return null;
    const t = x * x - y * y + cx; y = 2 * x * y + cy; x = t;
  }
  if (hit < 0) return null;
  let wx = C[hit][0], wy = C[hit][1];
  for (let j = k - 1; j >= 0; j--) {
    const [ax, ay] = csqrt([wx - cx, wy - cy]);
    if ((ax - ox[j]) ** 2 + (ay - oy[j]) ** 2 <= (ax + ox[j]) ** 2 + (ay + oy[j]) ** 2) { wx = ax; wy = ay; } else { wx = -ax; wy = -ay; }
    // (going round the centers at α passes through 0, where a square root turns a rounding error
    // of 1e-16 into 1e-8, then 1e-4: put it back on the center it is)
    for (const cc of C) if (Math.abs(wx - cc[0]) + Math.abs(wy - cc[1]) < 1e-3) { wx = cc[0]; wy = cc[1]; break; }
  }
  return { center: [wx, wy], depth: k };
}

// a center's level (steps to one of the centers at α) and which one it reaches
function levelOf(P, w) {
  for (let m = 0; m < 64; m++) {
    for (let i = 0; i < P.q; i++) if (Math.abs(w[0] - P.cycle[i][0]) + Math.abs(w[1] - P.cycle[i][1]) < 1e-7) return { m, cyc: i };
    w = step(w, P.c);
  }
  return null;
}
// a blob's code (the shader's index into the catalog): its center at α, its level (at most M) and a
// bit a step, the last M steps before it gets there
export function codeIndex(P, cyc, m, bits) { return cyc * (1 << (JULIA_M + 1)) + (1 << m) + bits; }
export function codeOf(P, w) {
  const l = levelOf(P, w);
  if (!l || l.m > JULIA_M) return -1; // (past the catalog)
  const orbit = [w];
  for (let j = 1; j < l.m; j++) orbit.push(step(orbit[j - 1], P.c));
  const from = Math.max(0, l.m - JULIA_M);
  let bits = 0;
  for (let j = l.m - 1; j >= from; j--) bits = bits * 2 + (orbit[j][0] * P.v[0] + orbit[j][1] * P.v[1] > 0 ? 1 : 0);
  return codeIndex(P, l.cyc, Math.min(l.m, JULIA_M), bits);
}
// the tree node a point shows (−1 outside)
export function nodeAt(P, x, y) {
  const b = blobOf(P, x, y);
  if (!b) return -1;
  const code = codeOf(P, b.center);
  return code < 0 ? -1 : P.nodeOfCode[code] - 1;
}

export function buildJulia(spec) {
  const q = Math.max(3, Math.min(5, spec.arms | 0 || 3)), D = Math.max(2, Math.min(q >= 4 ? 2 : 3, spec.levels | 0 || 2));
  const c = JULIA_BULBS[q];
  const cycle = [[0, 0]];
  for (let i = 1; i < q; i++) cycle.push(step(cycle[i - 1], c));
  const s = csqrt([1 - 4 * c[0], -4 * c[1]]), alpha = [(1 - s[0]) / 2, -s[1] / 2];
  const P = { kind: "julia", spec: { ...spec, arms: q, levels: D }, q, L: D, c, cycle, alpha };

  // every blob M levels deep, by its center (a level's centers: the last level's square roots)
  const blobs = [], grid = new Map(), G = 2e3, key = (gx, gy) => gx * 1e7 + gy;
  const find = (w) => {
    const gx = Math.round(w[0] * G), gy = Math.round(w[1] * G);
    let best = -1, bd = 1e-6;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of grid.get(key(gx + dx, gy + dy)) || []) { const d = dist(blobs[i].center, w); if (d < bd) { bd = d; best = i; } }
    return best;
  };
  const add = (b) => {
    const k = key(Math.round(b.center[0] * G), Math.round(b.center[1] * G));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(blobs.length);
    blobs.push(b);
  };
  cycle.forEach((center) => add({ center, level: 0 }));
  let last = blobs.slice();
  for (let m = 1; m <= JULIA_M; m++) {
    const next = [];
    for (const b of last) {
      const r = csqrt(sub(b.center, c));
      for (const w of [r, [-r[0], -r[1]]]) {
        // (a step back from a center at α: another one, or, from c, 0 twice)
        if (cycle.some((cc) => dist(cc, w) < 1e-6)) continue;
        const nb = { center: w, level: m };
        add(nb); next.push(nb);
      }
    }
    last = next;
  }
  // the line the codes' bits are about: through 0, as far from every center as it can be
  let bestA = 0, bestMin = -1;
  for (let a = 0; a < Math.PI; a += Math.PI / 720) {
    const v = [Math.cos(a), Math.sin(a)];
    let mn = Infinity;
    for (const b of blobs) { const h = Math.hypot(...b.center); if (h > 1e-9) mn = Math.min(mn, Math.abs(b.center[0] * v[0] + b.center[1] * v[1]) / h); }
    if (mn > bestMin) { bestMin = mn; bestA = a; }
  }
  P.v = [Math.cos(bestA), Math.sin(bestA)];
  P.blobs = blobs;

  // every junction M levels deep (α, then square roots), and the q blobs meeting at each,
  // counterclockwise: at α by looking round it; at the rest, the blobs one step carries onto the
  // ones at the junction it's carried onto (each the one of its two square roots on this side),
  // in the same order (a step's conformal there)
  const junctions = [{ p: alpha, level: 0, scale: 1, up: -1 }];
  junctions[0].around = aroundJunction(P, junctions[0], find);
  let jl = [0];
  for (let m = 1; m <= JULIA_M; m++) {
    const next = [];
    for (const ji of jl) {
      const j = junctions[ji], r = csqrt(sub(j.p, c));
      for (const p of [r, [-r[0], -r[1]]]) {
        if (dist(p, alpha) < 1e-9) continue; // (α is its own square root's)
        const around = j.around.map((a) => {
          if (a.blob < 0) return { blob: -1 };
          const w = csqrt(sub(blobs[a.blob].center, c)), near = dist(w, p) <= dist([-w[0], -w[1]], p) ? w : [-w[0], -w[1]];
          return { blob: find(near) };
        });
        next.push(junctions.length);
        junctions.push({ p, level: m, scale: j.scale / (2 * Math.hypot(...p)), up: ji, around });
      }
    }
    jl = next;
  }
  const blobJunctions = blobs.map(() => []);
  for (const [ji, j] of junctions.entries()) for (const a of j.around) if (a.blob >= 0) blobJunctions[a.blob].push(ji);
  P.junctionsAll = junctions;

  // the puzzle's tree: α's arms, then each blob's children at its biggest junction
  const nodes = [], nodeOfBlob = new Map();
  const addNode = (blob, entry, depth, parent, path) => {
    const n = { blob, entry, depth, parent, path, kids: [], slot: -1 };
    const id = nodes.length;
    nodes.push(n); nodeOfBlob.set(blob, id);
    if (depth < D - 1) {
      const js = blobJunctions[blob].filter((ji) => ji !== entry && junctions[ji].around.length === q);
      if (js.length) {
        const slot = js.reduce((a, b) => (junctions[b].level < junctions[a].level ? b : a));
        n.slot = slot;
        n.kids = afterIn(junctions[slot].around, blob).filter((a) => a.blob >= 0).map((a, k) => addNode(a.blob, slot, depth + 1, id, [...path, k]));
      }
    }
    return id;
  };
  const roots = junctions[0].around.map((a, k) => addNode(a.blob, 0, 0, -1, [k]));
  P.nodes = nodes; P.n = nodes.length; P.N = nodes.length;
  // the moves: α (all q arms), then each node's junction with children (its q − 1 arms)
  const axisOf = (j, branches) => {
    const J = junctions[j], seen = aroundJunction(P, J, find); // (the way each arm leaves it, for the pinwheel)
    return { kind: "junction", order: branches.length, layers: 1, p: J.p, scale: J.scale, branches,
             angles: branches.map((nid) => (seen.find((a) => a.blob === nodes[nid].blob) || { angle: 0 }).angle) };
  };
  P.junctions = [axisOf(0, roots), ...nodes.filter((n) => n.kids.length).map((n) => axisOf(n.slot, n.kids))];
  P.axes = P.junctions;
  // each arm's nodes by their path within it (to carry an arm onto another)
  for (const J of P.junctions) {
    J.inArm = new Int16Array(P.n).fill(-1);
    J.byPath = J.branches.map(() => new Map());
    J.branches.forEach((root, k) => {
      const walk = (id, rel) => { J.inArm[id] = k; J.byPath[k].set(rel, id); nodes[id].kids.forEach((kid, i) => walk(kid, rel + "." + i)); };
      walk(root, "");
    });
    J.rel = new Array(P.n).fill(null);
    J.byPath.forEach((m) => m.forEach((id, rel) => { J.rel[id] = rel; }));
  }

  // every catalogued blob's node: the tree node it is, or the one it hangs off (up the tree of blobs:
  // a blob's way toward α is its lowest junction, and the blob there of lowest level)
  const nodeOf = new Int16Array(blobs.length).fill(-1);
  const up = (b) => {
    if (nodeOf[b] >= 0 || nodeOfBlob.has(b)) return nodeOf[b] >= 0 ? nodeOf[b] : (nodeOf[b] = nodeOfBlob.get(b));
    const js = blobJunctions[b];
    if (!js.length) return -1;
    const pj = js.reduce((a, x) => (junctions[x].level < junctions[a].level ? x : a));
    const parent = junctions[pj].around.filter((a) => a.blob >= 0 && a.blob !== b).reduce((a, x) => (a.blob < 0 || blobs[x.blob].level < blobs[a.blob].level ? x : a), { blob: -1 });
    if (parent.blob < 0 || blobs[parent.blob].level >= blobs[b].level) return -1;
    return (nodeOf[b] = up(parent.blob));
  };
  blobs.forEach((_, b) => up(b));
  P.nodeOfCode = new Uint8Array(q * (1 << (JULIA_M + 1)));
  blobs.forEach((b, i) => { if (nodeOf[i] >= 0) { const code = codeOf(P, b.center); if (code >= 0) P.nodeOfCode[code] = nodeOf[i] + 1; } });

  P.home = Int32Array.from({ length: P.n }, (_, i) => i);
  P.box = extentOf(P);
  return P;
}

// the blobs meeting at junction j, counterclockwise: [{ blob, angle }]
function aroundJunction(P, j, find) {
  for (const f of [0.02, 0.01, 0.04, 0.005]) {
    const r = f * j.scale, seen = new Map(), N = 180;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 2 * Math.PI, b = blobOf(P, j.p[0] + r * Math.cos(a), j.p[1] + r * Math.sin(a));
      if (!b) continue;
      const blob = find(b.center);
      if (blob < 0) continue;
      const e = seen.get(blob) || { n: 0, sx: 0, sy: 0 };
      e.n++; e.sx += Math.cos(a); e.sy += Math.sin(a);
      seen.set(blob, e);
    }
    const found = [...seen].filter(([, e]) => e.n >= 2).map(([blob, e]) => ({ blob, angle: Math.atan2(e.sy, e.sx), n: e.n }));
    if (found.length === P.q) return found.sort((a, b) => mod(a.angle, 2 * Math.PI) - mod(b.angle, 2 * Math.PI));
  }
  return [];
}
// the blobs at a junction after `blob`, counterclockwise
function afterIn(around, blob) {
  const k = around.findIndex((a) => a.blob === blob);
  return around.slice(k + 1).concat(around.slice(0, k));
}

function extentOf(P) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const n = 220;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let x = -2 + (4 * (i + 0.5)) / n, y = -2 + (4 * (j + 0.5)) / n;
    const px = x, py = y;
    let k = 0;
    for (; k < 300 && x * x + y * y < 16; k++) { const t = x * x - y * y + P.c[0]; y = 2 * x * y + P.c[1]; x = t; }
    if (k < 300) continue;
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  const m = 0.08 * Math.max(x1 - x0, y1 - y0);
  return { x0: x0 - m, x1: x1 + m, y0: y0 - m, y1: y1 + m };
}

export const solvedJuliaState = (P) => P.home.slice();
export const isJuliaSolved = (P, s) => s.every((v, i) => v === i);
export const inverseJuliaMove = (P, m) => ({ ...m, q: -m.q });
// the node that `id` (in one of junction J's arms) is carried onto turning it r steps
export function carried(J, id, r) {
  const k = J.inArm[id];
  return k < 0 ? id : J.byPath[mod(k + r, J.branches.length)].get(J.rel[id]);
}
// a junction turned q steps counterclockwise: each of its arms, whole, onto the one q further round
export function applyJuliaMove(P, s, { axis, q }) {
  const J = P.junctions[axis], old = s.slice();
  for (let id = 0; id < P.n; id++) if (J.inArm[id] >= 0) s[carried(J, id, q)] = old[id];
  return s;
}
export function juliaScrambleMoves(P, count = 10 + 3 * P.n, rand = Math.random) {
  const out = [];
  let last = -1;
  while (out.length < count) {
    const axis = Math.floor(rand() * P.junctions.length), n = P.junctions[axis].order;
    if (axis === last && P.junctions.length > 1) continue;
    const k = 1 + Math.floor(rand() * (n - 1));
    out.push({ axis, layer: 0, q: rand() < 0.5 ? k : k - n });
    last = axis;
  }
  return out;
}

// The Julia puzzle: the filled Julia set of z² + c for c at the center of a Mandelbrot bulb, cut
// into its blobs. Take the 1/3 bulb's (the rabbit): three blobs meet at the fixed point α, one
// step of z² + c carries each onto the next, and every other blob is carried, sooner or later,
// onto one of those three. A blob's level is how many steps that takes. At every point that's
// carried onto α (a junction) the same thing happens: three blobs meet, one toward α and two
// further out. So the blobs make a tree, as the Sierpinski puzzle's triangles do: level 0 the
// three at α, level 1 the two at −α, then four, eight. The 1/q bulb's Julia set has q at
// every junction instead of three.
//
// The pieces are the blobs down to the last level; a move turns a junction: its q blobs trade
// places around it, a 1/q of a turn (counterclockwise for q > 0). Blobs past the last level show
// the piece that the dynamics carries them onto (the blob there, that many steps on), so each
// piece shows up in many places, the way the Sierpinski puzzle's do.
//
// A blob is named by its center: the point in it that's carried onto 0 (the bulb's center makes
// 0 periodic, so it's carried round the q centers of the level-0 blobs, then on). blobOf finds a
// point's blob: follow the point till it's close to one of those, then walk that center back
// along the point's own path (each step back, of the two square roots, the one the point took).
//
// State: Int32Array, position (a blob, by its index in P.blobs) → the piece there. Solved: each
// piece home. Moves { axis: a junction, layer: 0, q }, as every puzzle's. No drawing here.

const mod = (a, n) => ((a % n) + n) % n;
// the 1/q bulbs' centers (the Julia sets: the basilica, the rabbit, then four and five arms)
export const JULIA_BULBS = {
  2: [-1, 0],
  3: [-0.12256116687665361, 0.7448617666197442],
  4: [0.2822713907669139, 0.5300606175785253],
  5: [0.3795135880159237, 0.33493230559749754],
};
const NAMES = { 2: "Basilica", 3: "Rabbit", 4: "Four-armed Julia", 5: "Five-armed Julia" };
export const JULIA_LEVELS = { min: 1, max: 3 };
export const JULIA_PRESETS = [{
  id: "julia", name: "Julia", rule: "julia", secret: true, size: 2, fixed: true, noCustom: true, arms: 3, levels: 2,
  params: [
    { key: "arms", label: "arms", min: 2, max: 5, title: "how many blobs meet at each junction: which bulb of the Mandelbrot set the Julia set's c is the center of (1/2, 1/3, 1/4, 1/5)" },
    { key: "levels", label: "levels", min: JULIA_LEVELS.min, max: JULIA_LEVELS.max, title: "how many levels of blobs are pieces (the rest show the pieces they're carried onto)" },
  ],
  title: (_, s) => `${s.levels}-level ${NAMES[s.arms]}`,
}];

// complex numbers as [x, y]
const csqrt = ([x, y]) => { const r = Math.hypot(x, y), a = Math.sqrt((r + x) / 2), b = Math.sqrt(Math.max(0, (r - x) / 2)); return [a, y < 0 ? -b : b]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const MAXK = 4000, CLOSE = 1e-4, ESC = 1e3;
const ox = new Float64Array(MAXK), oy = new Float64Array(MAXK);
// The blob a point's in: { center, k (steps it took to reach a level-0 center), cycle (which), depth
// (steps till it was close: for shading) }, or null outside the filled Julia set (or too slow to tell).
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
  // back along the point's path from that center: the square root on the point's side
  let wx = C[hit][0], wy = C[hit][1];
  for (let j = k - 1; j >= 0; j--) {
    const [ax, ay] = csqrt([wx - cx, wy - cy]);
    if ((ax - ox[j]) ** 2 + (ay - oy[j]) ** 2 <= (ax + ox[j]) ** 2 + (ay + oy[j]) ** 2) { wx = ax; wy = ay; } else { wx = -ax; wy = -ay; }
    // (going round the level-0 centers passes through 0, where a square root turns a rounding
    // error of 1e-16 into 1e-8, then 1e-4: put it back on the center it is)
    for (const cc of C) if (Math.abs(wx - cc[0]) + Math.abs(wy - cc[1]) < 1e-3) { wx = cc[0]; wy = cc[1]; break; }
  }
  return { center: [wx, wy], k, depth: k };
}

// a blob's level: the steps from its center to one of the level-0 centers
export function levelOf(P, w) {
  let [x, y] = w;
  for (let m = 0; m < 64; m++) {
    for (const c of P.cycle) if (Math.abs(x - c[0]) + Math.abs(y - c[1]) < 1e-7) return m;
    const t = x * x - y * y + P.c[0]; y = 2 * x * y + P.c[1]; x = t;
  }
  return Infinity;
}
// the blob a center's carried onto in n steps
export function stepCenter(P, w, n) {
  let [x, y] = w;
  for (let i = 0; i < n; i++) { const t = x * x - y * y + P.c[0]; y = 2 * x * y + P.c[1]; x = t; }
  return [x, y];
}
// which position (index into P.blobs) a blob center shows: itself, if it's a piece, else the blob
// at the last level it's carried onto; and whether it's that blob itself (direct)
export function positionOf(P, w) {
  const m = levelOf(P, w);
  if (m === Infinity) return { pos: -1, direct: false };
  const v = m > P.L ? stepCenter(P, w, m - P.L) : w, lev = Math.min(m, P.L);
  let best = -1, bd = Infinity;
  for (const i of P.byLevel[lev]) { const d = dist(P.blobs[i].center, v); if (d < bd) { bd = d; best = i; } }
  return { pos: best, direct: m <= P.L };
}

export function buildJulia(spec) {
  // (four and five arms: two levels at most, 13 and 17 pieces; a third would be 25 and 33)
  const q = Math.max(2, Math.min(5, spec.arms | 0 || 3)), L = Math.max(JULIA_LEVELS.min, Math.min(q >= 4 ? 2 : JULIA_LEVELS.max, spec.levels | 0 || 2));
  const c = JULIA_BULBS[q];
  // the level-0 centers: 0, carried round
  const cycle = [[0, 0]];
  for (let i = 1; i < q; i++) { const [x, y] = cycle[i - 1]; cycle.push([x * x - y * y + c[0], 2 * x * y + c[1]]); }
  const s = csqrt([1 - 4 * c[0], -4 * c[1]]), alpha = [(1 - s[0]) / 2, -s[1] / 2];
  const P = { kind: "julia", spec: { ...spec, arms: q, levels: L }, q, L, c, cycle, alpha };
  // the blobs down to level L: the level-0 centers, then each level's square roots
  const blobs = cycle.map((center) => ({ center, level: 0 }));
  let last = blobs.slice();
  for (let m = 1; m <= L; m++) {
    const next = [];
    for (const b of last) {
      const r = csqrt(sub(b.center, c));
      for (const w of [r, [-r[0], -r[1]]]) {
        // (one step back from a level-0 center: another level-0 center, or a new one; from c, 0
        // twice, give or take the square root of a rounding error)
        if (blobs.some((o) => dist(o.center, w) < 1e-6) || next.some((o) => dist(o.center, w) < 1e-6)) continue;
        next.push({ center: w, level: m });
      }
    }
    blobs.push(...next);
    last = next;
  }
  P.blobs = blobs;
  P.byLevel = Array.from({ length: L + 1 }, (_, m) => blobs.flatMap((b, i) => (b.level === m ? [i] : [])));
  P.n = blobs.length; P.N = blobs.length;
  // the junctions down to level L: α, then square roots (−α the other of α's)
  const junctions = [{ p: alpha, level: 0, scale: 1 }];
  let jl = junctions.slice();
  for (let m = 1; m <= L; m++) {
    const next = [];
    for (const j of jl) {
      const r = csqrt(sub(j.p, c));
      for (const p of [r, [-r[0], -r[1]]]) {
        if (junctions.some((o) => dist(o.p, p) < 1e-6) || next.some((o) => dist(o.p, p) < 1e-6)) continue;
        next.push({ p, level: m, scale: j.scale / (2 * Math.hypot(...p)) }); // (how much smaller it is: the step's stretch)
      }
    }
    junctions.push(...next);
    jl = next;
  }
  // the blobs meeting at each: look round it, a little way out, and see whose they are
  for (const j of junctions) j.blobs = blobsAround(P, j);
  P.junctions = junctions.filter((j) => j.blobs.length === q);
  P.axes = P.junctions.map((j, i) => ({ kind: "junction", order: q, layers: 1, p: j.p, h: i }));
  P.home = Int32Array.from({ length: P.n }, (_, i) => i);
  // the set's extent, for framing
  P.box = extentOf(P);
  return P;
}

// the q blobs at junction j, counterclockwise from the right: [{ pos, angle }]
function blobsAround(P, j) {
  for (const f of [0.02, 0.01, 0.04, 0.005]) {
    const r = f * j.scale, seen = new Map(), N = 360;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 2 * Math.PI, b = blobOf(P, j.p[0] + r * Math.cos(a), j.p[1] + r * Math.sin(a));
      if (!b) continue;
      const { pos, direct } = positionOf(P, b.center);
      if (pos < 0 || !direct) continue;
      const e = seen.get(pos) || { n: 0, sx: 0, sy: 0 };
      e.n++; e.sx += Math.cos(a); e.sy += Math.sin(a);
      seen.set(pos, e);
    }
    const found = [...seen].filter(([, e]) => e.n >= 3).map(([pos, e]) => ({ pos, angle: Math.atan2(e.sy, e.sx), n: e.n }));
    if (found.length === P.q) return found.sort((a, b) => mod(a.angle, 2 * Math.PI) - mod(b.angle, 2 * Math.PI));
  }
  return [];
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
// a junction turned q steps counterclockwise: the piece at its k-th blob goes to its (k + q)-th
export function applyJuliaMove(P, s, { axis, q }) {
  const at = P.junctions[axis].blobs.map((b) => b.pos), n = at.length, old = at.map((p) => s[p]);
  for (let k = 0; k < n; k++) s[at[mod(k + q, n)]] = old[k];
  return s;
}
export function juliaScrambleMoves(P, count = 10 + 4 * P.n, rand = Math.random) {
  const out = [];
  let last = -1;
  while (out.length < count) {
    const axis = Math.floor(rand() * P.junctions.length);
    if (axis === last && P.junctions.length > 1) continue;
    const k = 1 + Math.floor(rand() * (P.q - 1));
    out.push({ axis, layer: 0, q: rand() < 0.5 ? k : k - P.q });
    last = axis;
  }
  return out;
}

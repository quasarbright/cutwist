// The Mandelbrot puzzle: a sliding torus drawn around the Mandelbrot set. Outside the set, the
// escape bands (where an orbit escapes after n steps, with a big escape radius) are rings around
// it, and the external rays cross them square on. Cut the outside up by W rays, evenly spaced in
// angle, and by the band edges, and it's a grid: a row is a band, all the way around; a column is
// a sector between two rays. The rows repeat on a modulus: band k is row k mod H, so the grid goes
// on inward forever, each row showing up again every H bands, smaller each time (as the Sierpinski
// puzzle's pieces show up in many places). So it's the sliding torus (planar.mjs), W×H, and slides
// are its slides: a row goes around the set, a column slides inward (and every copy with it).
//
// The grid comes from the real potential and external angle: the Böttcher coordinate
// φ(c) = c·∏(1 + c/z_{k−1}²)^(1/2^k), z₀ = c, z_k = z_{k−1}² + c. Its log modulus is the potential
// G = log|z_n|/2^n, and its argument the external angle. Band coordinate v = log₂(1/G) (whole
// numbers: the escape bands' edges), angle coordinate u = W·angle/2π. No drawing here.

export const MANDEL_PRESETS = [{
  // (on the shelf for now: Mike wants it secret again, secret: true, before he's done with it)
  id: "mandelbrot", name: "Mandelbrot", rule: "planar", mandel: true, topology: "torus",
  size: 2, fixed: true, noCustom: true, width: 8, height: 4,
  params: [
    { key: "width", label: "sectors", min: 2, max: 32, title: "how many sectors around the set" },
    { key: "height", label: "bands", min: 1, max: 12, title: "how many bands before they repeat, going inward" },
  ],
  title: (_, s) => `${s.width}×${s.height} Mandelbrot`,
}];

// The part of the plane the puzzle is framed on (the set, with room around it).
export const FRAME = { x0: -2.25, x1: 0.75, y0: -1.3, y1: 1.3 };

const TAU = 2 * Math.PI, ESCAPE = 1e10, MAX_ITER = 600;

// One point c: { u (0 to 1, the external angle in turns), v (band coordinate), g (|∇G|/G ln 2:
// how fast v changes, per unit of the plane) }, or null inside the set (or too close to tell).
export function fieldAt(cx, cy, maxIter = MAX_ITER) {
  // (the main cardioid and the period-2 bulb: inside, no need to iterate)
  const q = (cx - 0.25) ** 2 + cy * cy;
  if (q * (q + (cx - 0.25)) <= 0.25 * cy * cy || (cx + 1) ** 2 + cy * cy <= 0.0625) return null;
  let zx = cx, zy = cy, dx = 1, dy = 0, ang = Math.atan2(cy, cx), w = 0.5;
  for (let n = 0; n < maxIter; n++) {
    const r2 = zx * zx + zy * zy;
    if (r2 > ESCAPE * ESCAPE) {
      const lr = Math.log(r2) / 2, G = lr / 2 ** n;
      const grad = Math.sqrt(dx * dx + dy * dy) / Math.sqrt(r2) / 2 ** n; // |∇G|
      const t = ang / TAU;
      return { u: t - Math.floor(t), v: -Math.log2(G), g: grad / (G * Math.LN2) };
    }
    // dz ← 2·z·dz + 1
    const ndx = 2 * (zx * dx - zy * dy) + 1, ndy = 2 * (zx * dy + zy * dx);
    dx = ndx; dy = ndy;
    const sx = zx * zx - zy * zy, sy = 2 * zx * zy, d = sx * sx + sy * sy;
    if (w > 1e-12) {
      const ux = (cx * sx + cy * sy) / d, uy = (cy * sx - cx * sy) / d; // c/z²
      ang += w * (ux * ux + uy * uy < 1e-4 ? uy * (1 - ux) : Math.atan2(uy, 1 + ux));
      w /= 2;
    }
    zx = sx + cx; zy = sy + cy;
  }
  return null;
}

// The field over a w×h pixel box showing the plane from (x0, y1) at its top-left, `px` plane
// units per pixel: Float32Arrays U (angle, turns), V (band coordinate) and Gr (how many bands a
// pixel spans), NaN inside the set.
// maxIter: how long an orbit may take to escape before the point counts as in the set (more,
// zoomed in, where the points near the set take longer). Rows j0 to j1 only, into `into` (a field
// the same size, filled a few rows at a time so a big one needn't stall a frame).
export function mandelField(w, h, x0, y1, px, maxIter = MAX_ITER, j0 = 0, j1 = h, into = null) {
  const f = into || { w, h, x0, y1, px, U: new Float32Array(w * h), V: new Float32Array(w * h), Gr: new Float32Array(w * h) };
  const { U, V, Gr } = f;
  for (let j = j0; j < j1; j++) {
    const cy = y1 - (j + 0.5) * px;
    for (let i = 0; i < w; i++) {
      const k = j * w + i, p = fieldAt(x0 + (i + 0.5) * px, cy, maxIter);
      if (p) { U[k] = p.u; V[k] = p.v; Gr[k] = p.g * px; }
      else U[k] = V[k] = Gr[k] = NaN;
    }
  }
  return f;
}
// how many steps to allow at a zoom (1: the whole set in view)
export const itersFor = (zoom) => Math.round(MAX_ITER + 250 * Math.max(0, Math.log2(zoom)));

// The cell at a point of the field: { x (sector), y (row), band (the band, not wrapped) }
export function cellOf(P, u, v) {
  const x = Math.min(P.W - 1, Math.floor(u * P.W)), band = Math.floor(v);
  return { x, y: ((band % P.H) + P.H) % P.H, band };
}

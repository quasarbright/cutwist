// Drawing and hit-testing for the Mandelbrot puzzle (mandel.mjs) on a 2D canvas, pixel by pixel:
// every pixel outside the set knows its angle and band (the field, worked out once per layout),
// so which cell it's in, and so which piece is there. The same field answers what's under the
// pointer, so a press always lands on the cell that's drawn there. Same shape as PlanarView
// (layout, cellAt, draw, drawSolvedCard) so the page treats it as a planar view.
import { FRAME, mandelField, cellOf } from "./mandel.mjs";
import { cellColor } from "./planar-view.mjs";

// A piece's color: the sliding torus's (a band's twisty-puzzle color, darker sector by sector
// going around counterclockwise from the right).
const BG = [10, 11, 14], GLOW = [44, 50, 84];
export function pieceColor(P, piece) {
  const hex = cellColor(piece % P.W, Math.floor(piece / P.W), P.W, P.H);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
const pack = ([r, g, b]) => (255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r);

export class MandelView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.P = null;
    this.origin = { x: 0, y: 0 };
    this.showArrows = false; // (none: the page asks)
    this.field = null; this.fieldKey = "";
    this.base = null; this.baseKey = ""; this.lines = new Map();
  }
  band() { return 0; }
  inner() { return 0; }
  arrows() { return []; }
  arrowAt() { return null; }
  // the height the picture wants at width w
  heightFor(P, w) { return (w * (FRAME.y1 - FRAME.y0)) / (FRAME.x1 - FRAME.x0); }

  // Frame the set inside `safe`. The canvas covers the page's flat region; the whole canvas is
  // drawn, the frame just sets the zoom and middle.
  layout(P, safe) {
    if (this.P !== P) { this.P = P; this.baseKey = ""; this.lines.clear(); }
    const w = Math.max(40, safe.right - safe.left), h = Math.max(40, safe.bottom - safe.top);
    const unit = Math.max((FRAME.x1 - FRAME.x0) / w, (FRAME.y1 - FRAME.y0) / h); // plane units per CSS px
    const cx = (FRAME.x0 + FRAME.x1) / 2, cy = (FRAME.y0 + FRAME.y1) / 2, mx = (safe.left + safe.right) / 2, my = (safe.top + safe.bottom) / 2;
    this.unit = unit; this.mid = { cx, cy, mx, my };
    this.ensureField();
  }
  // the field for the canvas as it is now (device pixels)
  ensureField() {
    const { canvas } = this, o = this.origin, dpr = canvas.clientWidth ? canvas.width / canvas.clientWidth : 1;
    const key = [canvas.width, canvas.height, o.x, o.y, this.unit, this.mid.mx, this.mid.my, dpr].join();
    if (key === this.fieldKey && this.cellsFor === this.P) return;
    if (key !== this.fieldKey) {
      this.fieldKey = key; this.dpr = dpr;
      const px = this.unit / dpr, x0 = this.mid.cx + (o.x - this.mid.mx) * this.unit, y1 = this.mid.cy - (o.y - this.mid.my) * this.unit;
      this.field = mandelField(canvas.width, canvas.height, x0, y1, px);
    }
    this.cellsFor = this.P; // (the cells: the field's, cut up for this puzzle's sectors and bands)
    this.baseKey = ""; this.lines.clear();
    // (each pixel's cell, unwrapped band and all: −1 inside the set)
    const { U, V, Gr } = this.field, n = U.length, cells = new Int32Array(n), GU = (this.GU = new Float32Array(n));
    for (let k = 0; k < n; k++) {
      if (U[k] !== U[k]) { cells[k] = -1; continue; }
      // (how many sectors a pixel spans: the angle climbs as fast as the potential's log does,
      // the two coordinates being conformal)
      GU[k] = (this.P.W * Gr[k] * Math.exp(-V[k] * Math.LN2) * Math.LN2) / (2 * Math.PI);
      const c = cellOf(this.P, U[k], V[k]);
      cells[k] = c.y * this.P.W + c.x;
    }
    this.cells = cells;
  }

  // ---- hit testing (page CSS px) ----
  // the field at a point: { u, v, k } or null (off the canvas, or in the set)
  at(px, py) {
    if (!this.field) return null;
    const i = Math.floor((px - this.origin.x) * this.dpr), j = Math.floor((py - this.origin.y) * this.dpr), f = this.field;
    if (i < 0 || j < 0 || i >= f.w || j >= f.h) return null;
    const k = j * f.w + i;
    return f.U[k] === f.U[k] ? { u: f.U[k], v: f.V[k], k } : null;
  }
  cellAt(px, py) {
    const a = this.at(px, py);
    if (!a) return null;
    const c = cellOf(this.P, a.u, a.v);
    return { x: c.x, y: c.y };
  }
  // Which way a drag from (px, py) by (dx, dy) goes: 0 around (along the band, a row), 1 in or out
  // (along the sector, a column). The two directions cross square, so compare the drag with the
  // way the band coordinate climbs there.
  dragAxis(px, py, dx, dy) {
    const a = this.at(px, py), s = 3;
    const b = this.at(px + s, py), c = this.at(px, py + s);
    if (!a || !b || !c) return Math.abs(dx) >= Math.abs(dy) ? 0 : 1;
    const gx = b.v - a.v, gy = c.v - a.v, g = Math.hypot(gx, gy) || 1;
    const along = Math.abs((dx * gx + dy * gy) / g), across = Math.hypot(dx, dy) ** 2 - along ** 2;
    return along * along >= across ? 1 : 0;
  }
  // How far, in cells, a drag has moved its line: around, the change in angle; in or out, in
  // band. It follows the pointer; `d` keeps the last reading so it can unwrap the angle.
  dragAmount(d, px, py) {
    const a = this.at(px, py);
    if (!a) return d.amount ?? 0;
    if (d.last === undefined) { d.last = d.axis === 0 ? a.u * this.P.W : a.v; d.amount = 0; return 0; }
    let now = d.axis === 0 ? a.u * this.P.W : a.v, step = now - d.last;
    if (d.axis === 0) step -= this.P.W * Math.round(step / this.P.W); // (across the seam at angle 0)
    d.last = now; d.amount += step;
    return d.amount;
  }
  // a point well inside cell (x, y): its first copy going inward from the outermost band shown,
  // at the middle of its sector (for the page's tests)
  cellCenter(x, y) {
    const { U, V, w } = this.field, P = this.P;
    let best = null, bd = Infinity, vmin = Infinity;
    for (let k = 0; k < V.length; k++) if (V[k] === V[k] && V[k] < vmin) vmin = V[k];
    let band = Math.ceil(vmin) + 1; // (a whole band on the screen)
    while (((band % P.H) + P.H) % P.H !== y) band++;
    const tu = (x + 0.5) / P.W, tv = band + 0.5;
    for (let k = 0; k < V.length; k++) {
      if (V[k] !== V[k]) continue;
      let du = U[k] - tu; du -= Math.round(du);
      const d = (du * P.W) ** 2 + (V[k] - tv) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    return { x: this.origin.x + ((best % w) + 0.5) / this.dpr, y: this.origin.y + (Math.floor(best / w) + 0.5) / this.dpr };
  }

  // ---- drawing ----
  // one pixel's color: piece colors by cell (`cellColor`: index → packed), at field point k, its
  // angle uu (in sectors) and band v possibly shifted by a slide
  // (packed, lit: how far toward white)
  shade(k, uu, v, color, lit = 0) {
    const f = this.field, gv = f.Gr[k], gu = this.GU[k];
    const fu = uu - Math.floor(uu), fv = v - Math.floor(v);
    const eu = (fu < 0.5 ? fu : 1 - fu) / gu, ev = (fv < 0.5 ? fv : 1 - fv) / gv, edge = eu < ev ? eu : ev; // (pixels to the cell's edge)
    let s = edge < 0.6 ? 0.45 : edge < 1.4 ? 0.45 + (0.55 * (edge - 0.6)) / 0.8 : 1;
    const t = gv <= 0.3 ? 0 : gv >= 1 ? 1 : (gv - 0.3) / 0.7; // (bands thinner than a pixel: fade to a glow)
    s *= 1 - t;
    let r = color[0] * s + GLOW[0] * t, g = color[1] * s + GLOW[1] * t, b = color[2] * s + GLOW[2] * t;
    if (lit) { r += (255 - r) * lit; g += (255 - g) * lit; b += (255 - b) * lit; }
    return (255 << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0);
  }
  // the picture for a state, no slide (cached)
  render(state, lit) {
    const P = this.P, f = this.field, key = this.fieldKey + "|" + P.W + "×" + P.H + "|" + state.join(",") + "|" + (lit ? [...lit].join(".") : "");
    if (key === this.baseKey) return this.base;
    this.baseKey = key;
    const n = f.U.length, out = new Uint32Array(n), bg = pack(BG), colors = (this.colors = []);
    for (let p = 0; p < P.n; p++) colors.push(pieceColor(P, p));
    const litOn = lit ? new Uint8Array(P.n).fill(0) : null;
    if (lit) for (const i of lit) litOn[i] = 1;
    for (let k = 0; k < n; k++) {
      const c = this.cells[k];
      if (c < 0) { out[k] = bg; continue; }
      out[k] = this.shade(k, f.U[k] * P.W, f.V[k], colors[state[c] >> 2], litOn && litOn[c] ? 0.34 : 0);
    }
    return (this.base = out);
  }
  // the pixels of a line (a row: axis 0, a sector: axis 1)
  linePixels(axis, layer) {
    const key = axis * 1000 + layer;
    if (this.lines.has(key)) return this.lines.get(key);
    const P = this.P, out = [];
    for (let k = 0; k < this.cells.length; k++) {
      const c = this.cells[k];
      if (c >= 0 && (axis === 0 ? Math.floor(c / P.W) === layer : c % P.W === layer)) out.push(k);
    }
    const a = Int32Array.from(out);
    this.lines.set(key, a);
    return a;
  }
  // state: the planar state. slide: { axis, layer, p } or null. look: { lit }
  draw(state, slide, look = {}) {
    const { ctx, canvas, P, field: f } = this;
    this.ensureField();
    const base = this.render(state, look.lit);
    if (!this.img || this.img.width !== canvas.width || this.img.height !== canvas.height) this.img = ctx.createImageData(canvas.width, canvas.height);
    const out = new Uint32Array(this.img.data.buffer);
    out.set(base);
    if (slide && slide.p) {
      const { axis, layer, p } = slide, W = P.W, H = P.H, colors = this.colors;
      for (const k of this.linePixels(axis, layer)) {
        let uu = f.U[k] * W, v = f.V[k];
        if (axis === 0) uu = (((uu - p) % W) + W) % W; else v -= p;
        const x = Math.min(W - 1, Math.floor(uu)), y = ((Math.floor(v) % H) + H) % H;
        out[k] = this.shade(k, uu, v, colors[state[y * W + x] >> 2]);
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.putImageData(this.img, 0, 0);
  }
  // the solved picture, filling this (small) canvas: the corner card and the gallery's picture
  drawSolvedCard(P, look = {}, pad = 0) {
    const { canvas } = this, dpr = canvas.clientWidth ? canvas.width / canvas.clientWidth : 1;
    const w = canvas.width / dpr, h = canvas.height / dpr;
    this.origin = { x: 0, y: 0 };
    this.layout(P, { left: pad, top: pad, right: w - pad, bottom: h - pad });
    this.draw(Int32Array.from({ length: P.n }, (_, i) => i * 4), null, {});
  }
}

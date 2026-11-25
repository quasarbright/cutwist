// Drawing and hit-testing for the Mandelbrot puzzle (mandel.mjs) on a 2D canvas, pixel by pixel:
// every pixel outside the set knows its angle and band (the field), so which cell it's in, and so
// which piece is there. The same field answers what's under the pointer, so a press always lands
// on the cell that's drawn there. Same shape as PlanarView (layout, cellAt, draw, drawSolvedCard)
// so the page treats it as a planar view.
//
// The view zooms and pans (zoomAt, panBy). Working out the field takes a while at full
// resolution, so when the view changes it's worked out coarsely at once (a pixel in four each
// way) and, once the view's been still a moment, finely, a few rows a frame.
import { FRAME, mandelField, cellOf, itersFor } from "./mandel.mjs";
import { cellColor } from "./planar-view.mjs";

// A piece's color: the sliding torus's (a band's twisty-puzzle color, darker sector by sector
// going around counterclockwise from the right).
const BG = [10, 11, 14], GLOW = [44, 50, 84];
export function pieceColor(P, piece) {
  const hex = cellColor(piece % P.W, Math.floor(piece / P.W), P.W, P.H);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
const pack = ([r, g, b]) => (255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r);
const COARSE = 4, STILL_MS = 160, ROWS_MS = 10; // (a coarse field's pixel, in device pixels; how long the view's still before the fine one; its budget a frame)
export const ZOOM = { min: 0.5, max: 1e12 };

export class MandelView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.P = null;
    this.origin = { x: 0, y: 0 };
    this.showArrows = false; // (none: the page asks)
    this.zoom = 1; this.center = null; this.changedAt = -Infinity; // (the view: center null is the frame's middle)
    this.sync = false; // (work the field out fully at once: a picture off the page)
    this.field = null; this.viewKey = ""; this.fine = null;
    this.base = null; this.baseKey = ""; this.lines = new Map(); this.drawn = "";
  }
  band() { return 0; }
  inner() { return 0; }
  arrows() { return []; }
  arrowAt() { return null; }
  // the height the picture wants at width w
  heightFor(P, w) { return (w * (FRAME.y1 - FRAME.y0)) / (FRAME.x1 - FRAME.x0); }

  // Fit the frame (the set, with room) inside `safe`, then the view's zoom and pan. The canvas
  // covers the page's flat region and is drawn edge to edge.
  layout(P, safe) {
    if (this.P !== P) { this.P = P; this.cellsFor = null; }
    const w = Math.max(40, safe.right - safe.left), h = Math.max(40, safe.bottom - safe.top);
    const fit = Math.max((FRAME.x1 - FRAME.x0) / w, (FRAME.y1 - FRAME.y0) / h); // plane units per CSS px
    const c = this.center || { x: (FRAME.x0 + FRAME.x1) / 2, y: (FRAME.y0 + FRAME.y1) / 2 };
    this.unit = fit / this.zoom;
    this.mid = { cx: c.x, cy: c.y, mx: (safe.left + safe.right) / 2, my: (safe.top + safe.bottom) / 2 };
    this.ensureField();
  }
  // a page point in the plane, and back
  toPlane(px, py) { const m = this.mid; return { x: m.cx + (px - m.mx) * this.unit, y: m.cy - (py - m.my) * this.unit }; }
  // the part of the plane the canvas shows: { x0, x1, y0, y1 }
  region() {
    const o = this.origin, a = this.toPlane(o.x, o.y), b = this.toPlane(o.x + this.canvas.clientWidth, o.y + this.canvas.clientHeight);
    return { x0: a.x, x1: b.x, y0: b.y, y1: a.y };
  }
  // zoom by f about a page point (it stays put)
  zoomAt(px, py, f) {
    const z = Math.min(ZOOM.max, Math.max(ZOOM.min, this.zoom * f));
    f = z / this.zoom;
    if (f === 1) return;
    const p = this.toPlane(px, py), m = this.mid;
    this.zoom = z;
    this.center = { x: p.x + (m.cx - p.x) / f, y: p.y + (m.cy - p.y) / f };
    this.mid = { ...m, cx: this.center.x, cy: this.center.y };
    this.unit /= f;
    this.changedAt = performance.now();
  }
  // move the view with the pointer, by (dx, dy) page px
  panBy(dx, dy) {
    const m = this.mid;
    this.center = { x: m.cx - dx * this.unit, y: m.cy + dy * this.unit };
    this.mid = { ...m, cx: this.center.x, cy: this.center.y };
    this.changedAt = performance.now();
  }
  resetView() { this.zoom = 1; this.center = null; this.changedAt = -Infinity; }
  get zoomed() { return this.zoom !== 1 || !!this.center; }

  // The field for the view as it is now: coarse at once when it changes, fine once it's been
  // still a moment (a few rows a frame, the coarse one shown till it's done).
  ensureField() {
    const { canvas } = this, o = this.origin, dpr = canvas.clientWidth ? canvas.width / canvas.clientWidth : 1;
    const key = [canvas.width, canvas.height, o.x, o.y, this.unit, this.mid.cx, this.mid.cy, this.mid.mx, this.mid.my, dpr].join();
    const make = (res) => {
      const w = Math.ceil(canvas.width / res), h = Math.ceil(canvas.height / res), px = (this.unit / dpr) * res;
      const x0 = this.mid.cx + (o.x - this.mid.mx) * this.unit, y1 = this.mid.cy - (o.y - this.mid.my) * this.unit;
      return { w, h, x0, y1, px, res, iters: itersFor(this.zoom), j: 0 };
    };
    if (key !== this.viewKey) {
      this.viewKey = key; this.dpr = dpr;
      const s = make(this.sync ? 1 : COARSE);
      this.setField(mandelField(s.w, s.h, s.x0, s.y1, s.px, s.iters, 0, s.h, { ...s, U: new Float32Array(s.w * s.h), V: new Float32Array(s.w * s.h), Gr: new Float32Array(s.w * s.h) }));
      this.fine = null;
    }
    if (this.field.res > 1 && performance.now() - this.changedAt > STILL_MS) {
      if (!this.fine) { const s = make(1); this.fine = { ...s, U: new Float32Array(s.w * s.h), V: new Float32Array(s.w * s.h), Gr: new Float32Array(s.w * s.h) }; }
      const f = this.fine, t = performance.now();
      while (f.j < f.h && performance.now() - t < ROWS_MS) { const j1 = Math.min(f.h, f.j + 8); mandelField(f.w, f.h, f.x0, f.y1, f.px, f.iters, f.j, j1, f); f.j = j1; }
      if (f.j >= f.h) { this.fine = null; this.setField(f); }
    }
    if (this.cellsFor !== this.P) this.cut();
  }
  setField(f) { this.field = f; this.cut(); }
  // each field pixel's cell (−1 in the set), and how many sectors it spans
  cut() {
    const { U, V, Gr } = this.field, n = U.length, P = this.P, cells = new Int32Array(n), GU = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      if (U[k] !== U[k]) { cells[k] = -1; continue; }
      // (the angle climbs as fast as the potential's log does, the two coordinates being conformal)
      GU[k] = (P.W * Gr[k] * Math.exp(-V[k] * Math.LN2) * Math.LN2) / (2 * Math.PI);
      const c = cellOf(P, U[k], V[k]);
      cells[k] = c.y * P.W + c.x;
    }
    this.cells = cells; this.GU = GU; this.cellsFor = P;
    this.baseKey = ""; this.lines.clear(); this.drawn = "";
  }

  // ---- hit testing (page CSS px) ----
  // the field at a point: { u, v, k } or null (off the canvas, or in the set)
  at(px, py) {
    const f = this.field;
    if (!f) return null;
    const i = Math.floor(((px - this.origin.x) * this.dpr) / f.res), j = Math.floor(((py - this.origin.y) * this.dpr) / f.res);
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
    const s = Math.max(3, this.field.res / this.dpr), a = this.at(px, py), b = this.at(px + s, py), c = this.at(px, py + s);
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
    const { U, V, w, res } = this.field, P = this.P;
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
    return { x: this.origin.x + (((best % w) + 0.5) * res) / this.dpr, y: this.origin.y + ((Math.floor(best / w) + 0.5) * res) / this.dpr };
  }

  // ---- drawing ----
  // one pixel's color, packed: field point k, its angle uu (in sectors) and band v (possibly
  // shifted by a slide), the piece's color, lit: how far toward white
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
    const P = this.P, f = this.field, key = state.join(",") + "|" + (lit ? [...lit].join(".") : "");
    if (key === this.baseKey) return this.base;
    this.baseKey = key;
    const n = f.U.length, out = new Uint32Array(n), bg = pack(BG), colors = (this.colors = []);
    for (let p = 0; p < P.n; p++) colors.push(pieceColor(P, p));
    const litOn = lit ? new Uint8Array(P.n) : null;
    if (lit) for (const i of lit) litOn[i] = 1;
    for (let k = 0; k < n; k++) {
      const c = this.cells[k];
      out[k] = c < 0 ? bg : this.shade(k, f.U[k] * P.W, f.V[k], colors[state[c] >> 2], litOn && litOn[c] ? 0.34 : 0);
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
    const { ctx, canvas, P } = this;
    this.ensureField();
    const f = this.field, base = this.render(state, look.lit);
    // (nothing new since the last frame: leave it)
    const key = this.baseKey + "|" + (slide && slide.p ? `${slide.axis},${slide.layer},${slide.p}` : "") + "|" + canvas.width + "×" + canvas.height;
    if (key === this.drawn && this.drawnField === f) return;
    this.drawn = key; this.drawnField = f;
    if (!this.img || this.img.width !== f.w || this.img.height !== f.h) this.img = new ImageData(f.w, f.h);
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
    if (f.res === 1) { ctx.putImageData(this.img, 0, 0); return; }
    // (coarse: drawn small, then stretched over the canvas)
    this.small ??= document.createElement("canvas");
    if (this.small.width !== f.w || this.small.height !== f.h) { this.small.width = f.w; this.small.height = f.h; }
    this.small.getContext("2d").putImageData(this.img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.small, 0, 0, f.w * f.res, f.h * f.res);
  }
  // The solved picture, filling this (small) canvas: the corner card, showing all of `region`
  // (the main view's part of the plane), or the gallery's picture (the frame)
  drawSolvedCard(P, look = {}, pad = 0, region = FRAME) {
    const { canvas } = this, dpr = canvas.clientWidth ? canvas.width / canvas.clientWidth : 1;
    const w = canvas.width / dpr, h = canvas.height / dpr;
    this.origin = { x: 0, y: 0 };
    // (the card's own view: all of the region, centered)
    const fit = Math.max((FRAME.x1 - FRAME.x0) / (w - 2 * pad), (FRAME.y1 - FRAME.y0) / (h - 2 * pad));
    const want = Math.max((region.x1 - region.x0) / (w - 2 * pad), (region.y1 - region.y0) / (h - 2 * pad));
    this.zoom = fit / want;
    this.center = { x: (region.x0 + region.x1) / 2, y: (region.y0 + region.y1) / 2 };
    this.layout(P, { left: pad, top: pad, right: w - pad, bottom: h - pad });
    this.draw(Int32Array.from({ length: P.n }, (_, i) => i * 4), null, {});
  }
}

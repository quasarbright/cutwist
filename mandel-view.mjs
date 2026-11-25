// Drawing and hit-testing for the Mandelbrot puzzle (mandel.mjs). Every pixel outside the set has an
// angle and a band (mandel.mjs's field), so a cell, so a piece. A WebGL fragment shader works that
// out for every pixel, every frame it's needed (a zoom, a pan, a slide), at full resolution; the
// picture is then copied onto the page's 2D canvas. What's under the pointer is the same sum done
// on the CPU (fieldAt, in double precision), for just that point. Same shape as PlanarView (layout,
// cellAt, draw, drawSolvedCard) so the page treats it as a planar view.
import { FRAME, fieldAt, cellOf, itersFor } from "./mandel.mjs";
import { cellColor } from "./planar-view.mjs";

// A piece's color: the sliding torus's (a band's twisty-puzzle color, darker sector by sector
// going around counterclockwise from the right).
export function pieceColor(P, piece) {
  const hex = cellColor(piece % P.W, Math.floor(piece / P.W), P.W, P.H);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
// (float32 runs out of digits past this: pixels a few ulps apart)
export const ZOOM = { min: 0.5, max: 2e4 };

// The shader: the field as mandel.mjs's fieldAt has it (the external angle by the Böttcher
// product, the band coordinate from the potential), then the cell, shifted by a sliding line,
// then that cell's piece's color from a W×H texture, its edges darkened and bands thinner than a
// pixel faded to a glow.
const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `
precision highp float;
uniform vec2 uTopLeft;   // the plane point at the viewport's top-left corner
uniform float uPx;       // plane units per device pixel
uniform float uHeight;   // the viewport's height, device pixels
uniform float uW, uH;    // sectors, bands
uniform sampler2D uCells;// W×H: the color of the piece in each cell (a: lit)
uniform vec3 uSlide;     // axis (−1: none), line, offset in cells
uniform int uIters;
const float TAU = 6.283185307179586;
const vec3 BG = vec3(10.0, 11.0, 14.0) / 255.0, GLOW = vec3(44.0, 50.0, 84.0) / 255.0;
void main() {
  vec2 c = uTopLeft + vec2(gl_FragCoord.x, uHeight - gl_FragCoord.y) * vec2(uPx, -uPx);
  float q = (c.x - 0.25) * (c.x - 0.25) + c.y * c.y;
  if (q * (q + (c.x - 0.25)) <= 0.25 * c.y * c.y || (c.x + 1.0) * (c.x + 1.0) + c.y * c.y <= 0.0625) { gl_FragColor = vec4(BG, 1.0); return; }
  vec2 z = c;
  float ang = atan(c.y, c.x), w = 0.5, u = -1.0, v = 0.0;
  for (int n = 0; n < 20000; n++) {
    if (n >= uIters) break;
    float r2 = dot(z, z);
    // (escaped past 1e7: the step after squares it, and |z|² of 1e14 squared is past what a float holds)
    if (r2 > 1e14) { v = float(n) - log2(0.5 * log(r2)); u = fract(ang / TAU); break; }
    vec2 s = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y);
    if (w > 1e-9) {
      float d = dot(s, s);
      vec2 t = vec2(c.x * s.x + c.y * s.y, c.y * s.x - c.x * s.y) / d; // c/z²
      ang += w * atan(t.y, 1.0 + t.x);
      w *= 0.5;
    }
    z = s + c;
  }
  if (u < 0.0) { gl_FragColor = vec4(BG, 1.0); return; }
  float uu = u * uW;
  // (how many bands, and sectors, a pixel spans: across the seam at angle 0, the angle unwrapped)
  float gv = fwidth(v), gu = min(fwidth(uu), fwidth(fract(u + 0.5) * uW));
  float row = mod(floor(v), uH);
  if (uSlide.x == 0.0 && row == uSlide.y) uu = mod(uu - uSlide.z, uW);
  else if (uSlide.x == 1.0 && floor(uu) == uSlide.y) v -= uSlide.z;
  float x = min(uW - 1.0, floor(uu)), y = mod(floor(v), uH);
  vec4 cell = texture2D(uCells, vec2((x + 0.5) / uW, (y + 0.5) / uH));
  float fu = fract(uu), fv = fract(v);
  float edge = min(min(fu, 1.0 - fu) / max(gu, 1e-6), min(fv, 1.0 - fv) / max(gv, 1e-6)); // (pixels to the cell's edge)
  float s = mix(0.45, 1.0, smoothstep(0.6, 1.4, edge));
  float t = smoothstep(0.3, 1.0, gv);
  vec3 col = cell.rgb * s * (1.0 - t) + GLOW * t;
  col += (1.0 - col) * cell.a * 0.34;
  gl_FragColor = vec4(col, 1.0);
}`;

// One WebGL canvas for every Mandelbrot view (the page, its card, the gallery's picture), drawn into
// and copied out of at whatever size the view is.
let GL = null;
function gl() {
  if (GL) return GL;
  const canvas = document.createElement("canvas"), g = canvas.getContext("webgl", { antialias: false, alpha: false, premultipliedAlpha: false });
  if (!g) return null;
  g.getExtension("OES_standard_derivatives");
  const sh = (type, src) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); return s; };
  const prog = g.createProgram();
  g.attachShader(prog, sh(g.VERTEX_SHADER, VERT));
  g.attachShader(prog, sh(g.FRAGMENT_SHADER, "#extension GL_OES_standard_derivatives : enable\n" + FRAG));
  g.linkProgram(prog);
  g.useProgram(prog);
  const buf = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, buf);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(prog, "p");
  g.enableVertexAttribArray(loc);
  g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  const tex = g.createTexture();
  g.bindTexture(g.TEXTURE_2D, tex);
  for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.NEAREST], [g.TEXTURE_MAG_FILTER, g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
  const u = {};
  for (const name of ["uTopLeft", "uPx", "uHeight", "uW", "uH", "uCells", "uSlide", "uIters"]) u[name] = g.getUniformLocation(prog, name);
  return (GL = { canvas, g, u });
}

export class MandelView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.P = null;
    this.origin = { x: 0, y: 0 };
    this.showArrows = false; // (none: the page asks)
    this.zoom = 1; this.center = null; // (the view: center null is the frame's middle)
    this.drawn = "";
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
    this.P = P;
    const w = Math.max(40, safe.right - safe.left), h = Math.max(40, safe.bottom - safe.top);
    const fit = Math.max((FRAME.x1 - FRAME.x0) / w, (FRAME.y1 - FRAME.y0) / h); // plane units per CSS px
    const c = this.center || { x: (FRAME.x0 + FRAME.x1) / 2, y: (FRAME.y0 + FRAME.y1) / 2 };
    this.unit = fit / this.zoom;
    this.mid = { cx: c.x, cy: c.y, mx: (safe.left + safe.right) / 2, my: (safe.top + safe.bottom) / 2 };
  }
  get dpr() { return this.canvas.clientWidth ? this.canvas.width / this.canvas.clientWidth : 1; }
  // a page point in the plane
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
  }
  // move the view with the pointer, by (dx, dy) page px
  panBy(dx, dy) {
    const m = this.mid;
    this.center = { x: m.cx - dx * this.unit, y: m.cy + dy * this.unit };
    this.mid = { ...m, cx: this.center.x, cy: this.center.y };
  }
  resetView() { this.zoom = 1; this.center = null; }

  // ---- hit testing (page CSS px) ----
  // the field at a point: { u, v } or null (in the set)
  at(px, py) {
    const p = this.toPlane(px, py), f = fieldAt(p.x, p.y, itersFor(this.zoom));
    return f && { u: f.u, v: f.v };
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
    const s = 2, a = this.at(px, py), b = this.at(px + s, py), c = this.at(px, py + s);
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
  // at the middle of its sector (for the page's tests; a coarse search of the canvas)
  cellCenter(x, y) {
    const P = this.P, o = this.origin, w = this.canvas.clientWidth, h = this.canvas.clientHeight, n = 160, pts = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const px = o.x + ((i + 0.5) * w) / n, py = o.y + ((j + 0.5) * h) / n, a = this.at(px, py);
      if (a) pts.push({ px, py, ...a });
    }
    const vmin = Math.min(...pts.map((p) => p.v));
    let band = Math.ceil(vmin) + 1; // (a whole band on the screen)
    while (((band % P.H) + P.H) % P.H !== y) band++;
    const tu = (x + 0.5) / P.W, tv = band + 0.5;
    let best = null, bd = Infinity;
    for (const p of pts) {
      let du = p.u - tu; du -= Math.round(du);
      const d = (du * P.W) ** 2 + (p.v - tv) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return { x: best.px, y: best.py };
  }

  // ---- drawing ----
  // state: the planar state. slide: { axis, layer, p } or null. look: { lit }
  draw(state, slide, look = {}) {
    const { canvas, P } = this, o = this.origin, W = canvas.width, H = canvas.height, dpr = this.dpr;
    const key = [W, H, o.x, o.y, this.unit, this.mid.cx, this.mid.cy, this.mid.mx, this.mid.my, P.W, P.H, state.join(","),
      slide && slide.p ? `${slide.axis},${slide.layer},${slide.p}` : "", look.lit ? [...look.lit].join(".") : ""].join("|");
    if (key === this.drawn) return; // (nothing new since the last frame: the canvas still shows it)
    const G = gl();
    if (!G) return;
    this.drawn = key;
    const { g, u } = G;
    if (G.canvas.width < W || G.canvas.height < H) { G.canvas.width = Math.max(G.canvas.width, W); G.canvas.height = Math.max(G.canvas.height, H); }
    g.viewport(0, 0, W, H);
    // the cells' colors: the piece in each, lit or not
    const cells = new Uint8Array(P.n * 4), lit = look.lit;
    for (let i = 0; i < P.n; i++) { const c = pieceColor(P, state[i] >> 2); cells.set([c[0], c[1], c[2], lit && lit.has(i) ? 255 : 0], i * 4); }
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, P.W, P.H, 0, g.RGBA, g.UNSIGNED_BYTE, cells);
    const px = this.unit / dpr, tl = this.toPlane(o.x, o.y);
    g.uniform2f(u.uTopLeft, tl.x, tl.y);
    g.uniform1f(u.uPx, px);
    g.uniform1f(u.uHeight, H);
    g.uniform1f(u.uW, P.W); g.uniform1f(u.uH, P.H);
    g.uniform1i(u.uCells, 0);
    g.uniform3f(u.uSlide, slide && slide.p ? slide.axis : -1, slide ? slide.layer : 0, slide ? slide.p : 0);
    g.uniform1i(u.uIters, itersFor(this.zoom));
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    // (the viewport sits at the GL canvas's bottom left)
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(G.canvas, 0, G.canvas.height - H, W, H, 0, 0, W, H);
  }
  // The solved picture, filling this (small) canvas: the corner card, showing all of `region`
  // (the main view's part of the plane), or the gallery's picture (the frame)
  drawSolvedCard(P, look = {}, pad = 0, region = FRAME) {
    const { canvas } = this, dpr = this.dpr;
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

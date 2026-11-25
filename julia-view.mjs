// Drawing and hit-testing for the Julia puzzle (julia.mjs) on a 2D canvas, pixel by pixel. Every
// pixel's blob is worked out once per layout (blobOf: which position it is, or the position it shows
// past the last level), then each frame paints the pieces' colors into it. A turn animates as a
// pinwheel: round the junction, the pieces' colors sweep from blob to blob. The junctions are rings
// on top, to drag round.
import { blobOf, positionOf } from "./julia.mjs";
import { PUZZLE_COLORS, vividHex } from "./planar-view.mjs";

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// a piece's color: the twisty-puzzle colors, then more hues past them
export function juliaColor(P, piece) {
  return piece < PUZZLE_COLORS.length ? PUZZLE_COLORS[piece] : vividHex(((piece - PUZZLE_COLORS.length) * 137.5 + 50) % 360);
}
const SHADE = [1, 0.86, 0.74, 0.9]; // (rings inside a blob, by how long its points take to settle)
const OUT = [[17, 18, 23], [22, 23, 29]]; // (outside the set: the escape bands, faint)
const TAU = 2 * Math.PI, mod = (a, n) => ((a % n) + n) % n;

export class JuliaView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.P = null;
    this.origin = { x: 0, y: 0 };
    this.fieldKey = ""; this.drawn = "";
  }
  heightFor(P, w) { return (w * (P.box.y1 - P.box.y0)) / (P.box.x1 - P.box.x0); }
  get dpr() { return this.canvas.clientWidth ? this.canvas.width / this.canvas.clientWidth : 1; }
  // fit the set inside `safe` (page CSS px); the canvas is drawn edge to edge
  layout(P, safe) {
    if (this.P !== P) { this.P = P; this.fieldKey = ""; }
    const b = P.box, w = Math.max(40, safe.right - safe.left), h = Math.max(40, safe.bottom - safe.top);
    this.unit = Math.max((b.x1 - b.x0) / w, (b.y1 - b.y0) / h); // plane units per CSS px
    this.mid = { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, mx: (safe.left + safe.right) / 2, my: (safe.top + safe.bottom) / 2 };
    this.ensureField();
  }
  toPlane(px, py) { const m = this.mid; return [m.cx + (px - m.mx) * this.unit, m.cy - (py - m.my) * this.unit]; }
  toScreen([x, y]) { const m = this.mid; return { x: m.mx + (x - m.cx) / this.unit, y: m.my - (y - m.cy) / this.unit }; }

  // every pixel's position (−1 outside the set), whether it's that blob itself or a blob past the
  // last level showing it, and its shade
  ensureField() {
    const { canvas, P } = this, o = this.origin, dpr = this.dpr, W = canvas.width, H = canvas.height;
    const key = [W, H, o.x, o.y, this.unit, this.mid.mx, this.mid.my, P.q, P.L].join();
    if (key === this.fieldKey) return;
    this.fieldKey = key; this.drawn = "";
    const n = W * H, pos = new Int16Array(n), direct = new Uint8Array(n), shade = new Uint8Array(n);
    const cache = new Map(); // (blob center → position: many pixels share a blob)
    for (let j = 0; j < H; j++) {
      const py = o.y + (j + 0.5) / dpr;
      for (let i = 0; i < W; i++) {
        const k = j * W + i, [x, y] = this.toPlane(o.x + (i + 0.5) / dpr, py), b = blobOf(P, x, y);
        if (!b) { pos[k] = -1; shade[k] = escapeParity(P, x, y); continue; }
        const ck = b.center[0].toFixed(9) + "," + b.center[1].toFixed(9);
        let r = cache.get(ck);
        if (!r) { r = positionOf(P, b.center); cache.set(ck, r); }
        pos[k] = r.pos; direct[k] = r.direct ? 1 : 0; shade[k] = r.pos < 0 ? 0 : b.depth % 4; // (a blob too deep to place: as the outside)
      }
    }
    Object.assign(this, { pos, direct, shade, W, H, lists: new Map() });
  }
  // the pixels of the blobs at junction a (themselves, not their copies), each with its angle round it
  junctionPixels(a) {
    if (this.lists.has(a)) return this.lists.get(a);
    const J = this.P.junctions[a], at = new Map(J.blobs.map((b, k) => [b.pos, k])), dpr = this.dpr, c = this.toScreen(J.p), ks = [], angs = [], deep = [], deepK = [];
    for (let k = 0; k < this.pos.length; k++) {
      const p = this.pos[k];
      if (p < 0 || !at.has(p)) continue;
      if (!this.direct[k]) { deep.push(k); deepK.push(at.get(p)); continue; }
      const x = this.origin.x + ((k % this.W) + 0.5) / dpr, y = this.origin.y + (Math.floor(k / this.W) + 0.5) / dpr;
      ks.push(k); angs.push(Math.atan2(-(y - c.y), x - c.x));
    }
    const L = { ks: Int32Array.from(ks), angs: Float32Array.from(angs), deep: Int32Array.from(deep), deepK: Int8Array.from(deepK) };
    this.lists.set(a, L);
    return L;
  }

  // ---- hit testing ----
  // a junction's ring on screen: { axis, x, y, r }
  rings() {
    return this.P.junctions.map((J, axis) => { const s = this.toScreen(J.p); return { axis, x: s.x, y: s.y, r: Math.max(11, Math.min(26, (0.09 * J.scale) / this.unit)) }; });
  }
  junctionAt(px, py) {
    let best = null, bd = Infinity;
    for (const g of this.rings()) { const d = Math.hypot(px - g.x, py - g.y); if (d <= g.r + 10 && d / (g.r + 10) < bd) { bd = d / (g.r + 10); best = g; } }
    return best;
  }
  // the piece position drawn at a point (or −1)
  positionAt(px, py) {
    const i = Math.floor((px - this.origin.x) * this.dpr), j = Math.floor((py - this.origin.y) * this.dpr);
    return i < 0 || j < 0 || i >= this.W || j >= this.H ? -1 : this.pos[j * this.W + i];
  }

  // ---- drawing ----
  // state: position → piece. turn: { axis, theta (radians, counterclockwise) } or null.
  // look: { hover (an axis), lit (a Set of positions), litAlpha, rings (false: none) }
  draw(state, turn, look = {}) {
    const { ctx, canvas, P } = this;
    this.ensureField();
    const key = [this.fieldKey, state.join(","), turn ? `${turn.axis},${turn.theta.toFixed(4)}` : "", look.hover ?? "", look.lit ? [...look.lit].join(".") + (look.litAlpha ?? 0).toFixed(2) : "", look.rings !== false].join("|");
    if (key === this.drawn) return;
    this.drawn = key;
    const colors = Array.from({ length: P.n }, (_, i) => hexRgb(juliaColor(P, i)));
    if (!this.img || this.img.width !== this.W || this.img.height !== this.H) this.img = new ImageData(this.W, this.H);
    const out = new Uint32Array(this.img.data.buffer), pack = (c, s, lit) => {
      let r = c[0] * s, g = c[1] * s, b = c[2] * s;
      if (lit) { r += (255 - r) * lit; g += (255 - g) * lit; b += (255 - b) * lit; }
      return (255 << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0);
    };
    const litA = look.lit ? look.litAlpha ?? 0.34 : 0, lit = look.lit;
    for (let k = 0; k < out.length; k++) {
      const p = this.pos[k];
      if (p < 0) { const c = OUT[this.shade[k]]; out[k] = (255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]; continue; }
      out[k] = pack(colors[state[p]], SHADE[this.shade[k]] * (this.direct[k] ? 1 : 0.92), lit && this.direct[k] && lit.has(p) ? litA : 0);
    }
    if (turn && turn.theta) {
      // the pinwheel: a pixel at angle φ round the junction shows what was at φ − θ
      const J = P.junctions[turn.axis], L = this.junctionPixels(turn.axis), q = P.q, dirs = J.blobs.map((b) => b.angle);
      const sectorOf = (a) => { let best = 0, bd = Infinity; for (let i = 0; i < q; i++) { const d = Math.abs(mod(a - dirs[i] + Math.PI, TAU) - Math.PI); if (d < bd) { bd = d; best = i; } } return best; };
      for (let i = 0; i < L.ks.length; i++) {
        const k = L.ks[i], s = sectorOf(L.angs[i] - turn.theta);
        out[k] = pack(colors[state[J.blobs[s].pos]], SHADE[this.shade[k]], 0);
      }
      // (the copies past the last level: from one piece to the next, faded)
      const steps = turn.theta / (TAU / q), s0 = Math.floor(steps), f = steps - s0;
      for (let i = 0; i < L.deep.length; i++) {
        const k = L.deep[i];
        const a = colors[state[J.blobs[mod(L.deepK[i] - s0, q)].pos]], b = colors[state[J.blobs[mod(L.deepK[i] - s0 - 1, q)].pos]];
        out[k] = pack([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], SHADE[this.shade[k]] * 0.92, 0);
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.putImageData(this.img, 0, 0);
    if (look.rings === false) return;
    // the junctions' rings, the one under the pointer (or turning) lit
    const dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, -this.origin.x * dpr, -this.origin.y * dpr);
    for (const g of this.rings()) {
      const on = look.hover === g.axis || (turn && turn.axis === g.axis);
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, TAU);
      ctx.lineWidth = on ? 5 : 4; ctx.strokeStyle = "rgba(10, 11, 14, 0.7)"; ctx.stroke();
      ctx.lineWidth = on ? 2.5 : 1.75; ctx.strokeStyle = on ? "#f5c518" : "rgba(255, 255, 255, 0.85)"; ctx.stroke();
    }
  }
  // the solved puzzle filling this (small) canvas: the corner card, the gallery's picture
  drawSolvedCard(P, look = {}, pad = 0) {
    const { canvas } = this, dpr = this.dpr;
    this.origin = { x: 0, y: 0 };
    this.layout(P, { left: pad, top: pad, right: canvas.width / dpr - pad, bottom: canvas.height / dpr - pad });
    this.draw(P.home, null, { rings: false });
  }
}

// outside the set: which escape band (0 or 1)
function escapeParity(P, x, y) {
  let n = 0;
  for (; n < 200 && x * x + y * y < 16; n++) { const t = x * x - y * y + P.c[0]; y = 2 * x * y + P.c[1]; x = t; }
  return n % 2;
}

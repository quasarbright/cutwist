// Drawing and hit-testing for the Julia puzzle (julia.mjs). A WebGL2 fragment shader works out every
// pixel's blob each frame (follow the point till it's close to a center at α, then walk that center
// back along the point's path, as julia.mjs's blobOf does), its code, and from the catalog the tree
// node it shows; then that node's piece's color. A turn animates as a pinwheel: round the junction,
// each arm's colors sweep onto the next arm, node for node. The view zooms and pans as the
// Mandelbrot puzzle's does. The junctions are rings drawn on top, to drag round.
import { JULIA_M, carried } from "./julia.mjs";
import { PUZZLE_COLORS, vividHex } from "./planar-view.mjs";

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// a piece's color: the twisty-puzzle colors, then more hues past them
export function juliaColor(P, piece) {
  return piece < PUZZLE_COLORS.length ? PUZZLE_COLORS[piece] : vividHex(((piece - PUZZLE_COLORS.length) * 137.5 + 50) % 360);
}
export const ZOOM = { min: 0.5, max: 2e4 };
const TAU = 2 * Math.PI;
const CODES_W = 1024;

const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform vec2 uTopLeft;   // the plane point at the viewport's top-left corner
uniform float uPx;       // plane units per device pixel
uniform float uHeight;   // the viewport's height, device pixels
uniform vec2 uC, uV;     // c; the line the codes' bits are about
uniform vec2 uCycle[5];  // the centers at α
uniform int uQ, uIters;
uniform usampler2D uCodes;   // code → node + 1 (0: none)
uniform sampler2D uNodes;    // node → its piece's color (a: lit)
uniform int uTurn;           // the turning junction's arm count (0: none)
uniform vec2 uTurnP; uniform float uTurnTheta; uniform float uTurnAng[5];
uniform usampler2D uTurnMap; // node → row 0: its arm + 1 (0: not turning); row r: the node it's carried onto, r steps
out vec4 o;
const int M = ${JULIA_M};
const int MAXK = 640;
const vec3 BG0 = vec3(17.0, 18.0, 23.0) / 255.0, BG1 = vec3(22.0, 23.0, 29.0) / 255.0, EDGE = vec3(34.0, 37.0, 52.0) / 255.0;
vec2 orbit[MAXK];
vec2 csq(vec2 z) { float r = length(z); float a = sqrt(max(0.0, (r + z.x) * 0.5)), b = sqrt(max(0.0, (r - z.x) * 0.5)); return vec2(a, z.y < 0.0 ? -b : b); }
int cycleAt(vec2 w, float tol) { for (int i = 0; i < 5; i++) { if (i >= uQ) break; vec2 d = abs(w - uCycle[i]); if (d.x + d.y < tol) return i; } return -1; }
void main() {
  vec2 c0 = uTopLeft + vec2(gl_FragCoord.x, uHeight - gl_FragCoord.y) * vec2(uPx, -uPx), z = c0;
  int k = 0, hit = -1;
  bool esc = false;
  for (; k < MAXK; k++) {
    if (k >= uIters) break;
    orbit[k] = z;
    hit = cycleAt(z, 1e-3);
    if (hit >= 0) break;
    if (dot(z, z) > 1e4) { esc = true; break; }
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + uC;
  }
  if (esc) { o = vec4(k % 2 == 0 ? BG0 : BG1, 1.0); return; }
  if (hit < 0) { o = vec4(EDGE, 1.0); return; } // (too close to the set's edge to tell)
  // walk the center back along the point's path; the last M steps before it reaches a center at α
  // are the code's bits
  vec2 w = uCycle[hit];
  int cyc = hit, len = 0, cnt = 0, bits = 0;
  bool inCyc = true;
  for (int j = MAXK - 1; j >= 0; j--) {
    if (j >= k) continue;
    vec2 r = csq(w - uC), zj = orbit[j];
    w = dot(r - zj, r - zj) <= dot(r + zj, r + zj) ? r : -r;
    int sn = cycleAt(w, 1e-3);
    if (inCyc) {
      if (sn >= 0) { w = uCycle[sn]; cyc = sn; continue; }
      inCyc = false;
      if (j + 1 > M) { o = vec4(EDGE, 1.0); return; } // (past the catalog: too small to place)
      len = j + 1;
    }
    bits = bits * 2 + (dot(w, uV) > 0.0 ? 1 : 0);
    if (++cnt >= len) break;
  }
  int level = inCyc ? 0 : len;
  int code = cyc * (1 << (M + 1)) + (1 << level) + bits;
  uint nd = texelFetch(uCodes, ivec2(code % ${CODES_W}, code / ${CODES_W}), 0).r;
  if (nd == 0u) { o = vec4(EDGE, 1.0); return; }
  int node = int(nd) - 1;
  if (uTurn > 0) {
    // the pinwheel: a point at angle φ round the junction shows the arm that was at φ − θ, node for node
    uint arm = texelFetch(uTurnMap, ivec2(node, 0), 0).r;
    if (arm > 0u) {
      vec2 d = c0 - uTurnP;
      float a = atan(d.y, d.x) - uTurnTheta, bd = 1e9;
      int s = 0;
      for (int i = 0; i < 5; i++) { if (i >= uTurn) break; float e = abs(mod(a - uTurnAng[i] + 3.14159265, 6.2831853) - 3.14159265); if (e < bd) { bd = e; s = i; } }
      int r = (s - (int(arm) - 1) + uTurn) % uTurn;
      if (r > 0) node = int(texelFetch(uTurnMap, ivec2(node, r), 0).r);
    }
  }
  vec4 col = texelFetch(uNodes, ivec2(node, 0), 0);
  float sh = k % 4 == 0 ? 1.0 : k % 4 == 1 ? 0.86 : k % 4 == 2 ? 0.74 : 0.9; // (rings inside a blob, by how long its points take to settle)
  vec3 rgb = col.rgb * sh;
  rgb += (1.0 - rgb) * col.a * 0.34;
  o = vec4(rgb, 1.0);
}`;

let GL = null;
function gl() {
  if (GL) return GL;
  const canvas = document.createElement("canvas"), g = canvas.getContext("webgl2", { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (!g) return null;
  const sh = (type, src) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); return s; };
  const prog = g.createProgram();
  g.attachShader(prog, sh(g.VERTEX_SHADER, VERT));
  g.attachShader(prog, sh(g.FRAGMENT_SHADER, FRAG));
  g.linkProgram(prog);
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(prog));
  g.useProgram(prog);
  const buf = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, buf);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(prog, "p");
  g.enableVertexAttribArray(loc);
  g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  const tex = (unit) => {
    const t = g.createTexture();
    g.activeTexture(g.TEXTURE0 + unit);
    g.bindTexture(g.TEXTURE_2D, t);
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.NEAREST], [g.TEXTURE_MAG_FILTER, g.NEAREST], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
    return t;
  };
  const u = {};
  for (const name of ["uTopLeft", "uPx", "uHeight", "uC", "uV", "uCycle", "uQ", "uIters", "uCodes", "uNodes", "uTurn", "uTurnP", "uTurnTheta", "uTurnAng", "uTurnMap"]) u[name] = g.getUniformLocation(prog, name);
  g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
  GL = { canvas, g, u, codes: tex(0), nodes: tex(1), turn: tex(2), codesFor: null, turnFor: "" };
  g.uniform1i(u.uCodes, 0); g.uniform1i(u.uNodes, 1); g.uniform1i(u.uTurnMap, 2);
  return GL;
}

export class JuliaView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.P = null;
    this.origin = { x: 0, y: 0 };
    this.zoom = 1; this.center = null;
    this.drawn = "";
  }
  heightFor(P, w) { return (w * (P.box.y1 - P.box.y0)) / (P.box.x1 - P.box.x0); }
  get dpr() { return this.canvas.clientWidth ? this.canvas.width / this.canvas.clientWidth : 1; }
  // fit the set inside `safe` (page CSS px), then the view's zoom and pan
  layout(P, safe) {
    this.P = P;
    const b = P.box, w = Math.max(40, safe.right - safe.left), h = Math.max(40, safe.bottom - safe.top);
    const fit = Math.max((b.x1 - b.x0) / w, (b.y1 - b.y0) / h), c = this.center || { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
    this.unit = fit / this.zoom;
    this.mid = { cx: c.x, cy: c.y, mx: (safe.left + safe.right) / 2, my: (safe.top + safe.bottom) / 2 };
  }
  toPlane(px, py) { const m = this.mid; return [m.cx + (px - m.mx) * this.unit, m.cy - (py - m.my) * this.unit]; }
  toScreen([x, y]) { const m = this.mid; return { x: m.mx + (x - m.cx) / this.unit, y: m.my - (y - m.cy) / this.unit }; }
  zoomAt(px, py, f) {
    const z = Math.min(ZOOM.max, Math.max(ZOOM.min, this.zoom * f));
    f = z / this.zoom;
    if (f === 1) return;
    const [x, y] = this.toPlane(px, py), m = this.mid;
    this.zoom = z;
    this.center = { x: x + (m.cx - x) / f, y: y + (m.cy - y) / f };
    this.mid = { ...m, cx: this.center.x, cy: this.center.y };
    this.unit /= f;
  }
  panBy(dx, dy) {
    const m = this.mid;
    this.center = { x: m.cx - dx * this.unit, y: m.cy + dy * this.unit };
    this.mid = { ...m, cx: this.center.x, cy: this.center.y };
  }
  resetView() { this.zoom = 1; this.center = null; }

  // ---- hit testing ----
  // each junction's ring on screen: { axis, x, y, r } (those on the canvas)
  rings() {
    const o = this.origin, w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    return this.P.junctions.map((J, axis) => { const s = this.toScreen(J.p); return { axis, x: s.x, y: s.y, r: Math.max(11, Math.min(26, (0.09 * J.scale) / this.unit)) }; })
      .filter((g) => g.x > o.x - g.r && g.y > o.y - g.r && g.x < o.x + w + g.r && g.y < o.y + h + g.r);
  }
  junctionAt(px, py) {
    let best = null, bd = Infinity;
    for (const g of this.rings()) { const d = Math.hypot(px - g.x, py - g.y); if (d <= g.r + 10 && d / (g.r + 10) < bd) { bd = d / (g.r + 10); best = g; } }
    return best;
  }

  // ---- drawing ----
  // state: node → piece. turn: { axis, theta (radians, counterclockwise) } or null.
  // look: { hover (an axis), lit (a Set of nodes), litAlpha, rings (false: none) }
  draw(state, turn, look = {}) {
    const { canvas, P } = this, o = this.origin, W = canvas.width, H = canvas.height, dpr = this.dpr;
    const key = [W, H, o.x, o.y, this.unit, this.mid.cx, this.mid.cy, this.mid.mx, this.mid.my, P.q, P.L, state.join(","), turn && turn.theta ? `${turn.axis},${turn.theta.toFixed(4)}` : "",
      look.hover ?? "", look.lit ? [...look.lit].join(".") + (look.litAlpha ?? 0).toFixed(2) : "", look.rings !== false].join("|");
    if (key === this.drawn) return;
    const G = gl();
    if (!G) return;
    this.drawn = key;
    const { g, u } = G;
    if (G.canvas.width < W || G.canvas.height < H) { G.canvas.width = Math.max(G.canvas.width, W); G.canvas.height = Math.max(G.canvas.height, H); }
    g.viewport(0, 0, W, H);
    if (G.codesFor !== P) {
      // the catalog: a blob's code → its node + 1
      const n = P.nodeOfCode.length, rows = Math.ceil(n / CODES_W), data = new Uint8Array(rows * CODES_W);
      data.set(P.nodeOfCode);
      g.activeTexture(g.TEXTURE0);
      g.texImage2D(g.TEXTURE_2D, 0, g.R8UI, CODES_W, rows, 0, g.RED_INTEGER, g.UNSIGNED_BYTE, data);
      G.codesFor = P; G.turnFor = "";
      g.uniform2f(u.uC, P.c[0], P.c[1]);
      g.uniform2f(u.uV, P.v[0], P.v[1]);
      g.uniform2fv(u.uCycle, new Float32Array([...P.cycle.flat(), ...new Array(10 - 2 * P.q).fill(0)]));
      g.uniform1i(u.uQ, P.q);
    }
    // the nodes' colors: the piece at each, lit or not
    const cells = new Uint8Array(P.n * 4), lit = look.lit;
    for (let i = 0; i < P.n; i++) { const c = hexRgb(juliaColor(P, state[i])); cells.set([c[0], c[1], c[2], lit && lit.has(i) ? Math.round(255 * (look.litAlpha ?? 0.34) / 0.34) : 0], i * 4); }
    g.activeTexture(g.TEXTURE1);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, P.n, 1, 0, g.RGBA, g.UNSIGNED_BYTE, cells);
    if (turn && turn.theta) {
      const J = P.junctions[turn.axis], n = J.order;
      if (G.turnFor !== `${P.q},${P.L},${turn.axis}`) {
        const map = new Uint8Array(P.n * n);
        for (let id = 0; id < P.n; id++) {
          map[id] = J.inArm[id] + 1;
          for (let r = 1; r < n; r++) map[r * P.n + id] = J.inArm[id] >= 0 ? carried(J, id, r) : id;
        }
        g.activeTexture(g.TEXTURE2);
        g.texImage2D(g.TEXTURE_2D, 0, g.R8UI, P.n, n, 0, g.RED_INTEGER, g.UNSIGNED_BYTE, map);
        G.turnFor = `${P.q},${P.L},${turn.axis}`;
      }
      g.uniform1i(u.uTurn, n);
      g.uniform2f(u.uTurnP, J.p[0], J.p[1]);
      g.uniform1f(u.uTurnTheta, turn.theta);
      g.uniform1fv(u.uTurnAng, new Float32Array([...J.angles, ...new Array(5 - n).fill(0)]));
    } else g.uniform1i(u.uTurn, 0);
    const tl = this.toPlane(o.x, o.y);
    g.uniform2f(u.uTopLeft, tl[0], tl[1]);
    g.uniform1f(u.uPx, this.unit / dpr);
    g.uniform1f(u.uHeight, H);
    g.uniform1i(u.uIters, Math.round(Math.min(640, 160 + 60 * Math.max(0, Math.log2(this.zoom)))));
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(G.canvas, 0, G.canvas.height - H, W, H, 0, 0, W, H);
    if (look.rings === false) return;
    // the junctions' rings, the one under the pointer (or turning) lit
    ctx.setTransform(dpr, 0, 0, dpr, -o.x * dpr, -o.y * dpr);
    for (const r of this.rings()) {
      const on = look.hover === r.axis || (turn && turn.axis === r.axis);
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, TAU);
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

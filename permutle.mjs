// Permutle: a sliding grid (planar.mjs) whose cells are letters, n×n for n from 3 to 5, on a torus,
// a Klein bottle or a projective plane. A new puzzle is n everyday n-letter words, one per row, slid
// apart; it's solved when every row spells a word: any common word (plurals too), not just the ones
// it started as. The moves, history and drawing are the grid's; this adds the letters and the words.
//
// On the Klein bottle and the projective plane a tile comes back over a twisted seam mirrored
// (planar.mjs's MX, MY, or both: turned upside down). A mirrored letter reads as the letter it looks
// like: A mirrored left to right is still A, and L and J are each other's mirror images. One that
// looks like no letter (a backward E) reads as nothing, so its row isn't a word.
//
// So a puzzle is just its letters as dealt, and that's what its link carries: `letters`, the n²
// row by row (their count says the size), and on the twisted surfaces `flips`, each dealt tile's
// mirroring (a digit, 0 to 3, per letter; none: all upright). The grid starts there (each cell's
// home is where it was dealt), so reset goes back to the deal, and a shared link is the sharer's
// own start.
import { buildPlanar, planarScrambleMoves, applyPlanarMove, pieceOf, orientOf, MX, MY } from "./planar.mjs";
// (by length: the everyday words it starts from; and other common words, which count as words too)
import { WORDS, ALSO } from "./permutle-words.mjs";

export const PERMUTLE_SIZES = { min: 3, max: 5 };
const split = (s, n) => Array.from({ length: s.length / n }, (_, i) => s.slice(i * n, (i + 1) * n));
const lists = new Map(); // n → { start, known }
function words(n) {
  if (!lists.has(n)) { const start = split(WORDS[n], n); lists.set(n, { start, known: new Set([...start, ...split(ALSO[n], n)]) }); }
  return lists.get(n);
}
export const isWord = (w) => !!WORDS[w.length] && words(w.length).known.has(w.toLowerCase());

// One per surface: the torus (its letters never turn over), the Klein bottle and the projective plane
const PERMUTLE_SURFACES = [
  { id: "permutle", topology: "torus", variant: "" },
  { id: "permutle-klein", topology: "klein", variant: "klein bottle" },
  { id: "permutle-rp2", topology: "rp2", variant: "projective plane" },
];
export const PERMUTLE_PRESETS = PERMUTLE_SURFACES.map(({ id, topology, variant }) => ({
  id, name: variant ? `Permutle (${variant})` : "Permutle", variant, rule: "planar", permutle: true, size: 2, fixed: true, noCustom: true,
  n: 4, topology,
  params: [{ key: "n", label: "size", min: PERMUTLE_SIZES.min, max: PERMUTLE_SIZES.max, title: "letters per word, and words: 3×3 is the easiest" }],
  title: (_, s) => `${s.n}×${s.n} Permutle${variant ? ` (${variant})` : ""}`,
}));

// What a letter reads as, mirrored by orientation o (MX: left to right, MY: top to bottom, both: a
// half turn): a letter, or null (it looks like none). The capitals that look the same each way,
// and the pairs that are each other's mirror images.
const SAME = { [MX]: "AHIMOTUVWXY", [MY]: "BCDEHIKOX", [MX | MY]: "HINOSXZ" };
const PAIRS = { [MX]: ["LJ"], [MY]: ["MW"], [MX | MY]: ["MW"] };
export function readLetter(letter, o) {
  if (!o) return letter;
  if (SAME[o].includes(letter)) return letter;
  for (const [a, b] of PAIRS[o]) { if (letter === a) return b; if (letter === b) return a; }
  return null;
}
// the dealt mirroring, as a link carries it: a digit per letter, or "" when there's none
export const flipsText = (flips) => (flips.some(Boolean) ? flips.join("") : "");
export const isFlips = (text, n) => typeof text === "string" && text.length === n * n && /^[0-3]+$/.test(text);

// the size a link's letters are a grid of (9, 16 or 25 letters), or null
export function gridSize(letters) {
  if (typeof letters !== "string" || !/^[a-zA-Z]+$/.test(letters)) return null;
  const n = Math.round(Math.sqrt(letters.length));
  return n * n === letters.length && n >= PERMUTLE_SIZES.min && n <= PERMUTLE_SIZES.max ? n : null;
}
export const isGrid = (letters, n) => gridSize(letters) === n;

// the grid on spec.topology (the torus if none), its cells' letters dealt as `spec.letters` (row by
// row), spec.n on a side, mirrored as `spec.flips` says (on the twisted surfaces)
export function buildPermutle(spec) {
  const n = gridSize(spec.letters) ?? spec.n ?? PERMUTLE_SIZES.min, topology = spec.topology || "torus";
  const P = buildPlanar({ ...spec, width: n, height: n, topology });
  P.letters = (gridSize(spec.letters) ? spec.letters : "A".repeat(n * n)).toUpperCase().split(""); // (the page always gives it a grid)
  P.flips = topology !== "torus" && isFlips(spec.flips, n) ? [...spec.flips].map(Number) : new Array(n * n).fill(0);
  return P;
}
// a cell of state s: its tile's letter, and how it's mirrored now (as dealt, then by the moves since)
export const tileAt = (P, s, i) => { const p = pieceOf(s[i]); return { letter: P.letters[p], o: P.flips[p] ^ orientOf(s[i]) }; };
// what row y spells in state s ("?" for a tile that reads as no letter)
export const rowText = (P, s, y) => Array.from({ length: P.W }, (_, x) => { const t = tileAt(P, s, y * P.W + x); return readLetter(t.letter, t.o) ?? "?"; }).join("");
// for each row, whether it's a word
export const wordRows = (P, s) => Array.from({ length: P.H }, (_, y) => isWord(rowText(P, s, y)));
export const isPermutleSolved = (P, s) => wordRows(P, s).every(Boolean);

// A new n×n puzzle on `topology`: n different words, slid apart by a scramble of that surface's
// moves until no row is a word (tried again till it does): { letters, flips }, each tile's letter
// and mirroring where it landed (so the words can always be got back). rand: random; picked: the
// words to use (the tests').
export function newPermutleDeal(n = PERMUTLE_SIZES.min, topology = "torus", rand = Math.random, picked = null) {
  if (!picked) {
    const pool = words(n).start.slice();
    picked = Array.from({ length: n }, () => pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  }
  const P = buildPermutle({ letters: picked.join("").toUpperCase(), topology });
  for (let tries = 0; ; tries++) {
    const s = Int32Array.from({ length: P.n }, (_, i) => i * 4);
    for (const m of planarScrambleMoves(P, undefined, rand)) applyPlanarMove(P, s, m);
    if (!wordRows(P, s).some(Boolean) || tries > 50) {
      const tiles = Array.from({ length: P.n }, (_, i) => tileAt(P, s, i));
      return { letters: tiles.map((t) => t.letter).join(""), flips: flipsText(tiles.map((t) => t.o)) };
    }
  }
}
// (the torus's: just its letters)
export const newPermutleGrid = (n, rand, picked) => newPermutleDeal(n, "torus", rand, picked).letters;

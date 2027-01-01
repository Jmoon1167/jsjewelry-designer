// Every measurement a jeweler may want to change is here, in mm.

// How thick the metal is.
export const THICKNESS = { plain: 1.4, stones: 1.8 };

// Round stones: a name carries one size throughout, the largest its strokes can
// hold up to `largest`, never under `smallest`. `edge` is the metal left outside
// a stone and `gap` the space to the next.
export const STONE = { smallest: 0.8, largest: 2.5, edge: 0.2, gap: 0.15 };

// A round stone is about 60% as deep as it is wide. The metal is never thinner
// than the deepest stone plus this much solid metal under its point.
export const STONE_DEPTH = 0.6;
export const UNDER_STONE = 0.5;

// The thinnest a stroke of a letter may be. With diamonds it grows with the
// letters (`share` of the letter size) up to `stonesMost`.
export const STROKE = { plain: 0.95, stones: 1.25, stonesMost: 2, share: 0.095 };

// Widths on offer, in inches across the letters, and the tallest a name may be.
export const SIZES = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const TALLEST = 36;

// Set to true to offer letters on a bar again.
export const OFFER_BAR = false;

// Letterings on offer. `hairline` is the thinnest stroke as a share of the
// letter size. `overlap` is how far neighbouring letters run into each other.
// `minSize` is the smallest letter size that still reads clearly, plain and
// with stones. `lift` draws small letters a little larger, so they stay open.
export const LETTERINGS = [
  { id: "flowing", name: "Flowing script", file: "GreatVibes-Regular", hairline: 0.018, overlap: 0.5, minSize: [12, 15.5], flowing: true, lift: 1.12 },
  { id: "brush", name: "Brush script", file: "Pacifico-Regular", hairline: 0.08, overlap: 0.5, minSize: [7, 9] },
  { id: "bold", name: "Bold script", file: "Lobster-Regular", hairline: 0.045, overlap: 0.5, minSize: [7, 9.5] },
  { id: "old-english", name: "Old English", file: "ManufacturingConsent-Regular", hairline: 0.025, overlap: 0.35, minSize: [13, 16] },
  { id: "block", name: "Block", file: "Anton-Regular", hairline: 0.12, overlap: 0.35, minSize: [9, 10], upper: true, standApart: true, barApart: true },
  { id: "serif", name: "Serif", file: "NoticiaText-Bold", hairline: 0.05, overlap: 0.35, minSize: [8, 11] },
  { id: "lao", name: "Lao", file: "Phetsarath-Bold", hairline: 0.052, overlap: 0.35, minSize: [12, 15], barApart: true, standApart: true, lao: true },
];

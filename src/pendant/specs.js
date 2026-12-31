// Thickness of the pendant, in mm.
export const THICKNESS = 1.8;

// Letterings on offer. `hairline` is the thinnest stroke as a share of the
// letter size and sets how much a font is thickened to stay castable.
// `overlap` is how far neighbouring letters run into each other, in mm.
// `minSize` is the smallest letter size, in mm, that still reads clearly.
export const LETTERINGS = [
  { id: "flowing", name: "Flowing script", file: "GreatVibes-Regular", hairline: 0.018, overlap: 0.5, minSize: 13, base: "joined" },
  { id: "brush", name: "Brush script", file: "Pacifico-Regular", hairline: 0.08, overlap: 0.5, minSize: 9, base: "joined" },
  { id: "bold", name: "Bold script", file: "Lobster-Regular", hairline: 0.045, overlap: 0.5, minSize: 10, base: "joined" },
  { id: "old-english", name: "Old English", file: "ManufacturingConsent-Regular", hairline: 0.025, overlap: 0.35, minSize: 12, base: "joined" },
  { id: "block", name: "Block", file: "Anton-Regular", hairline: 0.12, overlap: 0.35, minSize: 9, base: "bar", upper: true },
  { id: "serif", name: "Serif", file: "NoticiaText-Bold", hairline: 0.05, overlap: 0.35, minSize: 9, base: "joined" },
  { id: "lao", name: "Lao", file: "Phetsarath-Bold", hairline: 0.052, overlap: 0.35, minSize: 12, base: "bar", lao: true },
];

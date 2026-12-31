// Shapes the name off the main thread, so typing and spinning stay smooth.
import opentype from "three/addons/libs/opentype.module.js";
import { LETTERINGS, SIZES, STONE_DEPTH, THICKNESS, UNDER_STONE } from "./specs.js";
import { thicken } from "./mesh.js";
import {
  area,
  buildName,
  intersect,
  missingLetters,
  offset,
  setLift,
  widthRange,
} from "./outline.js";
import { insideTest, setBeads, setStones } from "./stones.js";

const fonts = new Map();

// The sizes a name can be made in: too narrow and the strokes run together or
// can't hold a stone, too wide and it hangs too tall.
function sizesFor(font, spec, d) {
  const range = widthRange(font, d.name, spec, d);
  if (!range) return { ok: [] };
  const [low, high] = range.map((mm) => mm / 25.4);
  const ok = SIZES.filter((s) => s >= low - 0.01 && s <= high);
  // One narrow letter is tall at any width: offer the smallest size and stop at
  // the tallest height, which leaves it narrower still.
  if (!ok.length && high < SIZES[0]) ok.push(SIZES[0]);
  return { ok, low, high };
}
function build(d) {
  const spec = LETTERINGS.find((l) => l.id === d.lettering),
    font = fonts.get(d.lettering);
  const sizes = sizesFor(font, spec, d);
  if (!sizes.ok.length) return { sizes };
  // The size picked, or the nearest one this name can be made in.
  const size = sizes.ok.reduce((a, b) =>
    Math.abs(b - d.size) < Math.abs(a - d.size) ? b : a,
  );
  const outline = buildName(font, d.name, spec, {
    ...d,
    width: Math.min(size, sizes.high) * 25.4,
  });
  const { stones, carats } =
    d.diamonds === "none"
      ? { stones: [], carats: 0 }
      : setStones(intersect(outline.regions.flat(), outline.body), outline.rows);
  const deepest = Math.max(0, ...stones.map((s) => s.r * 2)) * STONE_DEPTH;
  const thickness =
    d.diamonds === "none"
      ? THICKNESS.plain
      : Math.max(THICKNESS.stones, Math.ceil((deepest + UNDER_STONE) * 20) / 20);
  const beads = setBeads(stones, insideTest(offset(outline.body, -0.12)));
  const { bar, loops, height, body } = outline;
  return {
    sizes,
    size,
    thickness,
    outline: { bar, loops, height, width: outline.width },
    metal: thicken(body, thickness),
    stones,
    beads,
    carats,
    area: area(body),
  };
}
self.onmessage = ({ data }) => {
  if (data.font) {
    const font = opentype.parse(data.font);
    setLift(font, LETTERINGS.find((l) => l.id === data.id).lift ?? 1);
    fonts.set(data.id, font);
    self.postMessage({ loaded: data.id });
    return;
  }
  const missing = {};
  const fits = {};
  for (const [id, font] of fonts) {
    missing[id] = missingLetters(font, data.design.name);
    if (missing[id].length) continue;
    const spec = LETTERINGS.find((l) => l.id === id);
    fits[id] = {};
    for (const diamonds of ["none", "all"])
      fits[id][diamonds] =
        sizesFor(font, spec, { ...data.design, diamonds }).ok.length > 0;
  }
  try {
    const { lettering } = data.design;
    self.postMessage({
      job: data.job,
      missing,
      fits,
      diamonds: data.design.diamonds,
      ...(missing[lettering]?.length ? {} : build(data.design)),
    });
  } catch (error) {
    self.postMessage({ job: data.job, missing, fits, error: String(error) });
  }
};

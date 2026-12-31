// Shapes the name off the main thread, so typing and spinning stay smooth.
import opentype from "three/addons/libs/opentype.module.js";
import { LETTERINGS, THICKNESS } from "./specs.js";
import { thicken } from "./mesh.js";
import {
  area,
  buildName,
  intersect,
  missingLetters,
  offset,
  subtract,
  widthRange,
} from "./outline.js";
import { insideTest, setBeads, setStones } from "./stones.js";

const fonts = new Map();

function build(d) {
  const spec = LETTERINGS.find((l) => l.id === d.lettering),
    font = fonts.get(d.lettering);
  const range = widthRange(font, d.name, spec, d);
  const width = Math.min(range[1], Math.max(range[0], d.width));
  const outline = buildName(font, d.name, spec, { ...d, width });
  if (!outline) return { range };
  let region = [];
  if (d.diamonds !== "none") {
    const [first, ...rest] = outline.regions;
    region =
      d.diamonds === "first"
        ? subtract(first, rest.flat())
        : outline.regions.flat();
    region = intersect(region, outline.body);
  }
  const { stones, carats } = setStones(region);
  const beads = setBeads(stones, insideTest(offset(outline.body, -0.12)));
  const { bar, loops, height, body } = outline;
  return {
    range,
    outline: { bar, loops, height, width: outline.width },
    metal: thicken(body, THICKNESS),
    stones,
    beads,
    carats,
    width,
    area: area(body),
  };
}
self.onmessage = ({ data }) => {
  if (data.font) {
    fonts.set(data.id, opentype.parse(data.font));
    self.postMessage({ loaded: data.id });
    return;
  }
  const missing = {};
  for (const [id, font] of fonts) missing[id] = missingLetters(font, data.design.name);
  try {
    const { lettering } = data.design;
    self.postMessage({
      job: data.job,
      missing,
      ...(missing[lettering]?.length ? {} : build(data.design)),
    });
  } catch (error) {
    self.postMessage({ job: data.job, missing, error: String(error) });
  }
};

// The design itself: what a customer can choose, the link that reopens it, and
// the request that goes to the consultation form.
import { PRICING } from "../jsj-pricing.js";
import { LETTERINGS } from "./specs.js";
import { CHAINS, LENGTHS } from "./chain.js";

export const LIVE = "https://design.jsjewelry.online/pendant";
export const MAX_LETTERS = 16;
export const STONES = ["lab-diamond", "natural-diamond", "moissanite"];

export const start = () => ({
  name: "Linda",
  lettering: "flowing",
  base: "joined",
  width: 42,
  metal: "yellow-gold-14k",
  diamonds: "first",
  stone: "lab-diamond",
  chain: "cable",
  length: 18,
  hang: "ends",
});

export function designLink(d) {
  const p = new URLSearchParams({ v: "1", ...d });
  return LIVE + "#" + p;
}
export function readDesign(hash, lib) {
  const p = new URLSearchParams(hash.slice(1));
  if (p.get("v") !== "1" || !p.has("name")) return null;
  const d = start();
  const pick = (key, options) => {
    if (options.includes(p.get(key))) d[key] = p.get(key);
  };
  d.name = [...p.get("name").normalize("NFC")].slice(0, MAX_LETTERS).join("");
  pick("lettering", LETTERINGS.map((l) => l.id));
  pick("base", ["joined", "bar"]);
  pick("metal", lib.metals.map((m) => m.id));
  pick("diamonds", ["none", "first", "all"]);
  pick("stone", STONES);
  pick("chain", CHAINS.map((c) => c.id));
  pick("hang", ["ends", "center"]);
  const width = Number(p.get("width")),
    length = Number(p.get("length"));
  if (width >= 10 && width <= 75) d.width = Math.round(width);
  if (LENGTHS.includes(length)) d.length = length;
  return d;
}

export const inches = (mm) => (mm / 25.4).toFixed(2).replace(/0$/, "") + " in";

export function describe(d, lib, made) {
  const name = (list, id) => list.find((x) => x.id === id).name;
  const stones = made?.stones.length ?? 0;
  return {
    lettering:
      name(LETTERINGS, d.lettering) + (made?.outline?.bar ? ", on a bar" : ""),
    size: made?.outline
      ? `${made.outline.width.toFixed(0)} × ${made.outline.height.toFixed(0)} mm (${inches(made.outline.width)} wide)`
      : `${d.width} mm wide`,
    metal: name(lib.metals, d.metal),
    weight: made?.grams ? `about ${made.grams.toFixed(1)} g` : "",
    diamonds:
      d.diamonds === "none"
        ? "None"
        : `${name(lib.gems, d.stone)}, ${d.diamonds === "first" ? "first letter" : "all letters"}` +
          (stones ? `, ${stones} stones, about ${made.carats.toFixed(2)} ctw` : ""),
    chain:
      d.chain === "none"
        ? "No chain"
        : `${name(CHAINS, d.chain)}, ${d.length} in`,
  };
}
export function requestLink(d, lib, made, unread = []) {
  const t = describe(d, lib, made);
  const url = new URL(PRICING.quoteUrl);
  url.searchParams.set("interest", "custom");
  url.searchParams.set(
    "piece",
    [
      `name pendant "${d.name.trim()}"`,
      t.lettering,
      t.metal,
      t.size,
      "metal only " + t.weight,
      "diamonds: " + t.diamonds.toLowerCase(),
      "chain: " + t.chain.toLowerCase(),
      d.hang === "ends" ? "loop on each end" : "one loop at the top",
      unread.length ? "letters to draw by hand: " + unread.join(" ") : "",
    ]
      .filter((x) => x && x !== "metal only ")
      .join("; "),
  );
  url.searchParams.set("design", designLink(d));
  url.hash = "consult";
  return url.href;
}

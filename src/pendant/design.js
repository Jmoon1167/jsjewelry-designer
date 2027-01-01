// The design itself: what a customer can choose, the link that reopens it, and
// the request that goes to the consultation form.
import { PRICING } from "../jsj-pricing.js";
import { LETTERINGS, OFFER_BAR, SIZES } from "./specs.js";
import { CHAINS, LENGTHS } from "./chain.js";

// Every stone in a name is one size, though a fine accent may carry smaller ones.
const sizeText = (across) => {
  const text = (d) => String(+d.toFixed(2)),
    low = text(Math.min(...across)),
    high = text(Math.max(...across));
  return low === high ? `${high} mm each` : `${low} and ${high} mm`;
};
export const LIVE = "https://design.jsjewelry.online/pendant";
export const MAX_LETTERS = 16;
export const STONES = ["lab-diamond", "natural-diamond", "moissanite"];

export const start = () => ({
  name: "Linda",
  lettering: "flowing",
  base: "joined",
  size: 1.5,
  metal: "yellow-gold-14k",
  diamonds: "all",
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
  pick("base", OFFER_BAR ? ["joined", "bar"] : ["joined"]);
  pick("metal", lib.metals.map((m) => m.id));
  pick("diamonds", ["none", "all"]);
  pick("stone", STONES);
  pick("chain", CHAINS.map((c) => c.id));
  pick("hang", ["ends", "center"]);
  const size = Number(p.get("size")),
    length = Number(p.get("length"));
  if (SIZES.includes(size)) d.size = size;
  if (LENGTHS.includes(length)) d.length = length;
  return d;
}

// 1.75 reads as "1 3/4".
export const inches = (n) => {
  const part = { 0.25: "1/4", 0.5: "1/2", 0.75: "3/4" }[n % 1];
  return [Math.floor(n) || "", part ?? ""].filter(Boolean).join(" ");
};

export function describe(d, lib, made) {
  // Right after the diamond switch, the old pendant's figures don't apply.
  if (made?.diamonds !== d.diamonds) made = null;
  const name = (list, id) => list.find((x) => x.id === id).name;
  const stones = made?.stones ?? [],
    across = stones.map((s) => s.r * 2);
  return {
    lettering:
      name(LETTERINGS, d.lettering) + (made?.outline?.bar ? ", on a bar" : ""),
    size: made?.outline
      ? `${made.sizes.high < d.size ? "" : inches(d.size) + " in, "}${made.outline.width.toFixed(0)} mm wide, ${made.outline.height.toFixed(0)} mm tall`
      : "",
    thickness: made ? `${+made.thickness.toFixed(2)} mm` : "",
    metal: name(lib.metals, d.metal),
    weight: made?.grams ? `about ${made.grams.toFixed(1)} g` : "",
    diamonds:
      d.diamonds === "none"
        ? "None"
        : name(lib.gems, d.stone) +
          (stones.length
            ? `, ${stones.length} stones, ${sizeText(across)}, about ${made.carats.toFixed(2)} ctw`
            : ""),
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
      t.size || "size to be agreed",
      t.thickness && t.thickness + " thick",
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

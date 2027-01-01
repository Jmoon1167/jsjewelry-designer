/* JS Jewelry customer price estimate.
   Edit these numbers to change what customers see. Push to GitHub and the
   live designer updates on its own.

   Range = metal x metalMarkup + stones x stoneMarkup + labor (+ per side stone)
   Stone prices come from public retail indices (see prices.js), so their
   markup stays close to 1. Metal comes from the live gold/platinum spot price. */
export const PRICING = {
  metalMarkup: [1.6, 2.0], // casting loss, alloy, finishing
  stoneMarkup: [1.0, 1.2],
  labor: [350, 550], // CAD, casting, setting, polish
  perAccentStone: [6, 10], // setting each side / pave stone
  minimum: 600,
  roundTo: 50,
  quoteUrl: "https://jsjewelry.online/about/",
  // Everyday starting prices for custom rings with a lab diamond center, in 14K
  // gold, all lab diamonds: [carats, price]. Sizes in between are prorated.
  // The same five prices are on jsjewelry.online (jsjewelry-site, src/build.py).
  starting: {
    prices: [[1, 1200], [2, 1500], [3, 1800], [4, 2100], [5, 2400]],
    stone: "lab-diamond",
    // 10K is listed so it never shows a higher price than 14K.
    metals: [
      "yellow-gold-14k", "white-gold-14k", "rose-gold-14k",
      "yellow-gold-10k", "white-gold-10k", "rose-gold-10k",
    ],
    grade: "D color, VVS clarity",
  },
  // No special is running. To run one, set `special` to an object with
  // price, label, note, carats, stone and metals.
  special: null,
};

// True when the center and every side stone are `stone` and the metal is listed.
function fits(studio, rule) {
  const s = studio.state;
  if (s.center !== rule.stone || !rule.metals.includes(s.metal)) return false;
  for (const mesh of studio.stones ?? []) {
    if (mesh.userData.role === "center") continue;
    if ((studio.accentOverrides.get(mesh.name) ?? s.accent) !== rule.stone) return false;
  }
  return true;
}

// True when the design matches the running special.
export function onSpecial(studio) {
  const sp = PRICING.special;
  if (!sp || !studio) return false;
  return Math.abs(studio.state.carats - sp.carats) <= 0.001 && fits(studio, sp);
}

// The everyday starting price for this design, or null when none applies.
// Under the smallest listed size it is the estimate, never above that first price.
export function startingPrice(studio, range) {
  const st = PRICING.starting;
  if (!st || !studio || !fits(studio, st)) return null;
  const ct = studio.state.carats, p = st.prices;
  if (ct < p[0][0]) return range ? Math.min(range[0], p[0][1]) : null;
  for (let i = 1; i < p.length; i++)
    if (ct <= p[i][0]) {
      const [c0, v0] = p[i - 1], [c1, v1] = p[i];
      return Math.round(v0 + ((ct - c0) / (c1 - c0)) * (v1 - v0));
    }
  return null;
}

export function priceRange(e) {
  if (!e || e.total == null) return null;
  const p = PRICING;
  const at = (i) =>
    e.metalCost * p.metalMarkup[i] +
    (e.center + e.accents) * p.stoneMarkup[i] +
    p.labor[i] +
    e.count * p.perAccentStone[i];
  const low = Math.max(p.minimum, Math.floor(at(0) / p.roundTo) * p.roundTo);
  const high = Math.max(low, Math.ceil(at(1) / p.roundTo) * p.roundTo);
  return [low, high];
}

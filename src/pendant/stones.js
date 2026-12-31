// Places round melee inside the letters. The letters are painted onto a fine
// grid, each cell learns how far it is from the edge and how wide the stroke
// is there, and stones are then set in even rows that follow the stroke.
import { bounds } from "./outline.js";

const H = 0.07; // grid step, mm
const EDGE = 0.16; // metal left outside a stone
const GAP = 0.1; // metal between stones
const SIZE = 1.3,
  SMALLEST = 0.9,
  LARGEST = 1.5,
  FILL = 0.8;
const caratsOf = (d) => 0.00797 * (d / 1.3) ** 3;

function paint(paths, b, w, h) {
  const inside = new Uint8Array(w * h);
  const cross = Array.from({ length: h }, () => []);
  for (const p of paths)
    for (let i = 0; i < p.length; i++) {
      const a = p[i],
        c = p[(i + 1) % p.length];
      if (a.Y === c.Y) continue;
      const up = c.Y > a.Y ? 1 : -1,
        lo = up > 0 ? a : c,
        hi = up > 0 ? c : a;
      const r0 = Math.max(0, Math.ceil((lo.Y / 1000 - b.y0) / H - 0.5)),
        r1 = Math.min(h - 1, Math.ceil((hi.Y / 1000 - b.y0) / H - 0.5) - 1);
      for (let r = r0; r <= r1; r++) {
        const y = (b.y0 + (r + 0.5) * H) * 1000;
        cross[r].push([
          lo.X + ((hi.X - lo.X) * (y - lo.Y)) / (hi.Y - lo.Y),
          up,
        ]);
      }
    }
  cross.forEach((row, r) => {
    row.sort((a, c) => a[0] - c[0]);
    let wind = 0;
    for (let i = 0; i + 1 < row.length; i++) {
      wind += row[i][1];
      if (!wind) continue;
      const c0 = Math.max(0, Math.ceil((row[i][0] / 1000 - b.x0) / H - 0.5)),
        c1 = Math.min(w - 1, Math.floor((row[i + 1][0] / 1000 - b.x0) / H - 0.5));
      for (let c = c0; c <= c1; c++) inside[r * w + c] = 1;
    }
  });
  return inside;
}
// Exact distance to the nearest empty cell (Felzenszwalb and Huttenlocher).
function distances(inside, w, h) {
  const BIG = 1e12,
    f = new Float64Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = inside[i] ? BIG : 0;
  const n = Math.max(w, h),
    v = new Int32Array(n),
    z = new Float64Array(n + 1),
    line = new Float64Array(n);
  const pass = (start, step, len) => {
    for (let q = 0; q < len; q++) line[q] = f[start + q * step];
    let k = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < len; q++) {
      let s;
      do {
        const p = v[k];
        s = (line[q] + q * q - line[p] - p * p) / (2 * q - 2 * p);
      } while (s <= z[k] && --k >= 0);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      f[start + q * step] = (q - v[k]) ** 2 + line[v[k]];
    }
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++)
    d[i] = Math.max(0, Math.sqrt(f[i]) - 0.5) * H;
  return d;
}

export function setStones(region) {
  if (!region.length) return { stones: [], carats: 0 };
  const b = bounds(region);
  b.x0 -= 0.3;
  b.y0 -= 0.3;
  const w = Math.ceil((b.x1 + 0.3 - b.x0) / H),
    h = Math.ceil((b.y1 + 0.3 - b.y0) / H);
  const depth = distances(paint(region, b, w, h), w, h);

  // Half the stroke width around every cell.
  const half = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x,
        d = depth[i];
      if (d < SMALLEST / 2) continue;
      const gx = depth[i + 1] - depth[i - 1],
        gy = depth[i + w] - depth[i - w];
      if (Math.hypot(gx, gy) > 1.72 * H) continue; // on a slope, not a ridge
      const r = Math.ceil(d / H),
        rr = (d / H) ** 2;
      for (let v = Math.max(0, y - r); v <= Math.min(h - 1, y + r); v++) {
        const span = Math.floor(Math.sqrt(Math.max(0, rr - (v - y) ** 2)));
        const from = v * w + Math.max(0, x - span),
          to = v * w + Math.min(w - 1, x + span);
        for (let j = from; j <= to; j++) if (half[j] < d) half[j] = d;
      }
    }

  const spots = [];
  for (let i = 0; i < depth.length; i++) {
    const m = half[i],
      d = depth[i];
    if (!m || d < SMALLEST / 2 + 0.05) continue;
    const usable = 2 * m - 2 * EDGE + GAP;
    let rows = Math.max(1, Math.floor(usable / (SIZE + GAP)));
    const size = Math.min(LARGEST, Math.floor((usable / rows - GAP) / 0.05) * 0.05);
    if (size < SMALLEST) continue;
    const pitch = rows > 1 ? (2 * m - 2 * EDGE - size) / (rows - 1) : 0;
    let off = Infinity;
    for (let k = 0; k < Math.ceil(rows / 2); k++)
      off = Math.min(off, Math.abs(d - (rows === 1 ? m : EDGE + size / 2 + k * pitch)));
    if (off > H * 0.8) continue;
    spots.push({
      x: b.x0 + ((i % w) + 0.5) * H,
      y: b.y0 + (Math.floor(i / w) + 0.5) * H,
      r: size / 2,
      d,
      open: true,
    });
  }
  const stones = [];
  const place = (s, others) => {
    stones.push({ x: s.x, y: s.y, r: s.r });
    for (const o of others)
      if (o.open && Math.hypot(o.x - s.x, o.y - s.y) < o.r + s.r + GAP)
        o.open = false;
  };
  let last = null;
  for (;;) {
    let best = null,
      cost = Infinity;
    for (const s of spots) {
      if (!s.open) continue;
      const c = last
        ? Math.hypot(s.x - last.x, s.y - last.y) - s.r + Math.abs(s.d - last.d) * 0.8
        : s.x + s.y * 0.2;
      if (c < cost) {
        cost = c;
        best = s;
      }
    }
    if (!best) break;
    place(best, spots);
    last = best;
  }
  // Smaller stones fill the pockets the rows leave.
  const pockets = [];
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      const d = depth[y * w + x];
      if (d < FILL / 2 + EDGE - 0.04) continue;
      const s = { x: b.x0 + (x + 0.5) * H, y: b.y0 + (y + 0.5) * H, r: FILL / 2, open: true };
      s.open = stones.every(
        (o) => Math.hypot(o.x - s.x, o.y - s.y) >= o.r + s.r + GAP * 0.6,
      );
      if (s.open) pockets.push(s);
    }
  for (const s of pockets) if (s.open) place(s, pockets);

  return {
    stones,
    carats: stones.reduce((sum, s) => sum + caratsOf(s.r * 2), 0),
  };
}

// Small beads of metal that hold the stones, set between neighbours.
export function setBeads(stones, inside) {
  const beads = [],
    r = 0.17;
  for (const s of stones)
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + 0.26,
        x = s.x + Math.cos(a) * (s.r + 0.07),
        y = s.y + Math.sin(a) * (s.r + 0.07);
      if (!inside(x, y)) continue;
      if (stones.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + 0.02)) continue;
      if (beads.some((o) => Math.hypot(o.x - x, o.y - y) < s.r * 1.05)) continue;
      beads.push({ x, y, r });
    }
  return beads;
}
// True inside the letters, holes left out.
export function insideTest(paths) {
  return (x, y) => {
    let hit = false;
    for (const p of paths)
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const a = p[i],
          c = p[j];
        if (
          a.Y > y * 1000 !== c.Y > y * 1000 &&
          x * 1000 < ((c.X - a.X) * (y * 1000 - a.Y)) / (c.Y - a.Y) + a.X
        )
          hit = !hit;
      }
    return hit;
  };
}

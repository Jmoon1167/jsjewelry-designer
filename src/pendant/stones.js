// Places round melee inside the letters. The letters are painted onto a fine
// grid, each cell learns how far it is from the edge and how wide the stroke
// is there, and stones are then set in even rows that follow the stroke.
import { area, bounds, offset, parts } from "./outline.js";
import { STONE } from "./specs.js";

const H = 0.07; // grid step, mm
const BIG = 2.1; // two rows only where each stone can be at least this big
const LEAST = 0.7; // a stone much smaller than the stroke could hold is left out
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

// Zhang-Suen thinning: peels the shape down to its centre lines.
function centreLines(inside, w, h) {
  const on = inside.slice();
  let live = [];
  for (let i = 0; i < on.length; i++) if (on[i]) live.push(i);
  const N = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  for (let changed = true; changed; ) {
    changed = false;
    for (const odd of [0, 1]) {
      const drop = [];
      for (const i of live) {
        let count = 0,
          turns = 0;
        for (let k = 0; k < 8; k++) {
          const a = on[i + N[k]];
          count += a;
          if (!a && on[i + N[(k + 1) % 8]]) turns++;
        }
        if (count < 2 || count > 6 || turns !== 1) continue;
        const [n, e, s, o] = [on[i - w], on[i + 1], on[i + w], on[i - 1]];
        if (odd ? n * e * o || n * s * o : n * e * s || e * s * o) continue;
        drop.push(i);
      }
      if (drop.length) {
        changed = true;
        for (const i of drop) on[i] = 0;
        live = live.filter((i) => on[i]);
      }
    }
  }
  // Drop corner cells that would read as false forks.
  for (const i of live) {
    const [n, e, s, o] = [on[i - w], on[i + 1], on[i + w], on[i - 1]];
    if ((n && e && !on[i + w - 1]) || (e && s && !on[i - w - 1]) ||
        (s && o && !on[i - w + 1]) || (o && n && !on[i + w + 1])) on[i] = 0;
  }
  return { on, live: live.filter((i) => on[i]), N };
}
// The centre lines as separate runs between ends and forks.
function runsOf({ on, live, N }, depth) {
  const around = (i) => N.map((n) => i + n).filter((j) => on[j]);
  const trace = () => {
    const node = new Set(live.filter((i) => on[i] && around(i).length !== 2));
    const used = new Set(),
      runs = [];
    const follow = (from, next) => {
      const run = [from];
      let prev = from,
        at = next;
      for (;;) {
        run.push(at);
        if (node.has(at) || at === from) break;
        used.add(at);
        const go = around(at).filter((j) => j !== prev && (node.has(j) || !used.has(j)));
        if (!go.length) break;
        prev = at;
        at = go.find((j) => node.has(j) && j !== from) ?? go[0];
      }
      return run;
    };
    for (const i of node)
      for (const j of around(i)) if (!used.has(j) && !(node.has(j) && j < i)) runs.push(follow(i, j));
    for (const i of live)
      if (on[i] && !node.has(i) && !used.has(i)) {
        used.add(i);
        runs.push(follow(i, around(i)[0]));
      }
    return { runs, node, around };
  };
  // Side twigs that only reach into a corner are noise.
  let t = trace();
  for (let pass = 0; pass < 3; pass++) {
    let cut = false;
    for (const run of t.runs) {
      const a = run[0],
        b = run.at(-1),
        ea = t.around(a).length === 1,
        eb = t.around(b).length === 1;
      if (ea === eb) continue;
      const fork = ea ? b : a,
        tip = ea ? a : b;
      // In a wide stroke a twig that keeps thinning runs into a square corner.
      const corner = depth[fork] > 1.4 && depth[tip] < depth[fork] * 0.6;
      if (!corner && run.length * H * 1.15 > depth[fork] + 0.35 && depth[tip] > 0.3) continue;
      if (run.length * H * 1.15 > depth[fork] * 1.8 + 0.6) continue;
      for (const i of run) if (i !== fork) on[i] = 0;
      cut = true;
    }
    if (!cut) break;
    t = trace();
  }
  return t.runs;
}

export function setStones(region) {
  if (!region.length) return { stones: [], carats: 0 };
  const b = bounds(region);
  b.x0 -= 0.3;
  b.y0 -= 0.3;
  const w = Math.ceil((b.x1 + 0.3 - b.x0) / H),
    h = Math.ceil((b.y1 + 0.3 - b.y0) / H);
  const inside = paint(region, b, w, h),
    depth = distances(inside, w, h);
  const X = (i) => b.x0 + ((i % w) + 0.5) * H,
    Y = (i) => b.y0 + (Math.floor(i / w) + 0.5) * H;
  // The largest stone that fits with its centre on this cell.
  const fits = (i) => Math.min(STONE.largest, 2 * (depth[i] + H * 0.4 - STONE.edge));
  const stones = [];
  const clear = (x, y, r) =>
    stones.every((s) => Math.hypot(s.x - x, s.y - y) >= s.r + r + STONE.gap - 0.01);
  const put = (p, d) => stones.push({ x: p.x, y: p.y, r: Math.floor(d * 20 + 0.01) / 40 });

  // Strokes wide enough for two rows of big stones get them along both sides.
  const { edge, gap, largest } = STONE;
  const pair = (half) => Math.min(largest, half - edge - gap / 2);
  for (const part of parts(offset(offset(region, -(BIG + edge + gap / 2)), BIG + edge + gap / 2))) {
    const wide = [part.outer, ...part.holes];
    if (area(wide) < 60) continue; // only a thick joint, not a whole stroke
    let half = BIG;
    while (offset(wide, -half - 0.1).length) half += 0.1;
    const d = pair(half);
    if (d < BIG) continue;
    for (const ring of offset(wide, -(edge + d / 2))) {
      const line = [];
      let at = 0;
      ring.forEach((a, i) => {
        const c = ring[(i + 1) % ring.length],
          long = Math.hypot(c.X - a.X, c.Y - a.Y) / 1000,
          n = Math.max(1, Math.round(long / H));
        for (let k = 0; k < n; k++) {
          const x = (a.X + ((c.X - a.X) * k) / n) / 1000,
            y = (a.Y + ((c.Y - a.Y) * k) / n) / 1000,
            cell = Math.floor((y - b.y0) / H) * w + Math.floor((x - b.x0) / H);
          line.push({ x, y, d: Math.min(d, fits(cell)), s: at + (long * k) / n });
        }
        at += long;
      });
      if (line.length > 8) fillRun(line);
    }
  }

  // One row down the middle of every stroke, each stone as large as the stroke
  // takes, spaced evenly from one end to the other.
  const runs = runsOf(centreLines(inside, w, h), depth).map((cells) => {
    let at = 0;
    const raw = cells.map((i) => ({ x: X(i), y: Y(i), d: fits(i) }));
    const run = raw.map((p, k) => {
      let x = 0, y = 0, d = 0, n = 0;
      const reach = Math.min(4, k, raw.length - 1 - k);
      for (let q = k - reach; q <= k + reach; q++) {
        x += raw[q].x; y += raw[q].y; d += raw[q].d; n++;
      }
      return { x: x / n, y: y / n, d: Math.min(p.d, d / n + 0.05) };
    });
    run.forEach((p, k) => {
      if (k) at += Math.hypot(p.x - run[k - 1].x, p.y - run[k - 1].y);
      p.s = at;
    });
    return run;
  });
  const weight = (run) => run.at(-1).s * run.reduce((m, p) => m + p.d, 0) / run.length;
  runs.sort((p, q) => weight(q) - weight(p));
  for (const run of runs) fillRun(run);

  function fillRun(run) {
    const small = STONE.smallest;
    // Stretches of the run still free for a stone.
    let from = -1;
    const free = run.map((p) => p.d >= small && clear(p.x, p.y, small / 2));
    for (let k = 0; k <= run.length; k++) {
      if (free[k] && from < 0) from = k;
      if (!free[k] && from >= 0) {
        fillStretch(run.slice(from, k));
        from = -1;
      }
    }
  }
  // Tries the stones at full size, then a touch smaller, and keeps whichever
  // leaves the tightest, most even row.
  function fillStretch(line) {
    let best = null;
    const most = Math.max(...line.map((p) => p.d));
    for (let k = 1; k > 0.8; k -= 0.02) {
      const size = (p) => Math.max(STONE.smallest, Math.min(p.d, most) * k);
      const ok = (p) => p.d >= STONE.smallest && clear(p.x, p.y, size(p) / 2);
      const first = line.findIndex(ok);
      if (first < 0) continue;
      const row = [line[first]];
      for (let q = first + 1; q < line.length; q++) {
        const p = line[q],
          l = row.at(-1);
        if (Math.hypot(p.x - l.x, p.y - l.y) < (size(p) + size(l)) / 2 + STONE.gap || !ok(p)) continue;
        if (row.every((o) => Math.hypot(p.x - o.x, p.y - o.y) >= (size(p) + size(o)) / 2 + STONE.gap - 0.01))
          row.push(p);
      }
      let end = line.length - 1;
      while (!ok(line[end])) end--;
      const slack = line[end].s - row.at(-1).s,
        each = slack / Math.max(1, row.length - 1);
      const cost = (row.length > 1 ? each : slack * 0.5) + (1 - k) * 1.2;
      if (!best || cost < best.cost - 1e-6) best = { cost, k, row, each, size };
    }
    if (!best) return;
    const { row, each, size } = best;
    const alone = row.length === 1;
    row.forEach((p, n) => {
      const want = alone ? (line[0].s + line.at(-1).s) / 2 : p.s + each * n;
      let q = p;
      for (const o of line) if (Math.abs(o.s - want) < Math.abs(q.s - want)) q = o;
      if (alone) {
        // A single stone goes wherever the biggest one fits.
        let top = 0;
        for (const o of line)
          for (let d = o.d; d >= Math.max(STONE.smallest, o.d * LEAST, top + 0.05); d -= 0.05)
            if (clear(o.x, o.y, d / 2)) { top = d; q = o; }
        if (top) put(q, top);
        return;
      }
      for (let d = size(q); d >= Math.max(STONE.smallest, size(q) * LEAST) - 1e-6; d -= 0.05)
        if (clear(q.x, q.y, d / 2)) return put(q, d);
    });
  }

  // Fill what is still bare, largest first. Small corners stay plain metal.
  const near = (i) => {
    let d = 0;
    for (const s of stones)
      if (Math.hypot(s.x - X(i), s.y - Y(i)) < s.r + 0.9) d = Math.max(d, s.r * 2);
    return d;
  };
  const open = [];
  for (let i = 0; i < depth.length; i++) {
    const d = fits(i);
    // Next to big stones a tiny one is not worth setting.
    if (d >= STONE.smallest) open.push({ x: X(i), y: Y(i), d, least: Math.max(STONE.smallest, near(i) * 0.75) });
  }
  const room = (p) => {
    let d = p.d;
    for (const s of stones) {
      d = Math.min(d, 2 * (Math.hypot(s.x - p.x, s.y - p.y) - s.r - STONE.gap));
      if (d < STONE.smallest) break;
    }
    return d;
  };
  for (const p of open) p.d = room(p);
  for (;;) {
    let best = null;
    for (const p of open) if (p.d >= p.least && (!best || p.d > best.d)) best = p;
    if (!best) break;
    put(best, best.d);
    const s = stones.at(-1);
    for (const p of open)
      if (p.d >= STONE.smallest)
        p.d = Math.min(p.d, 2 * (Math.hypot(s.x - p.x, s.y - p.y) - s.r - STONE.gap));
  }
  return {
    stones,
    carats: stones.reduce((sum, s) => sum + caratsOf(s.r * 2), 0),
  };
}

// Small beads of metal that hold the stones, set between neighbours.
export function setBeads(stones, inside) {
  const beads = [];
  for (const s of stones) {
    const r = Math.min(0.24, 0.12 + s.r * 0.1);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + 0.26,
        x = s.x + Math.cos(a) * (s.r + 0.07),
        y = s.y + Math.sin(a) * (s.r + 0.07);
      if (!inside(x, y)) continue;
      if (stones.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + 0.02)) continue;
      if (beads.some((o) => Math.hypot(o.x - x, o.y - y) < s.r * 1.05)) continue;
      beads.push({ x, y, r });
    }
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

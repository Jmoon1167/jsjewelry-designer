// Places round melee inside the letters. The letters are painted onto a fine
// grid, each cell learns how far it is from the edge and how wide the stroke
// is there, and stones are then set in even rows that follow the stroke.
import { bounds } from "./outline.js";
import { STONE } from "./specs.js";

let H = 0.07; // grid step, mm; a little coarser for big names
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
function runsOf({ on, live, N }, depth, pitch) {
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
  // A side twig too short for a stone of its own only reaches into a corner.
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
        tip = ea ? a : b,
        long = run.length * H * 1.15;
      // A stroke keeps its width to the end, a corner thins away to nothing.
      const corner = depth[tip] < depth[fork] * 0.35;
      if (long > Math.max(pitch * 0.9, depth[fork] * (corner ? 1.5 : 1.4) + 0.2)) continue;
      for (const i of run) if (i !== fork) on[i] = 0;
      cut = true;
    }
    if (!cut) break;
    t = trace();
  }
  for (const i of live) if (on[i] && !t.around(i).length) t.runs.push([i]);
  return t.runs;
}

// Joins runs that carry straight on through a fork, so a row of stones flows
// along a stroke instead of stopping at every crossing.
function strokesOf(runs, X, Y) {
  const lead = (run, atEnd) => {
    const from = atEnd ? run.length - 1 : 0,
      to = atEnd ? Math.max(0, from - 12) : Math.min(run.length - 1, 12),
      dx = X(run[from]) - X(run[to]),
      dy = Y(run[from]) - Y(run[to]),
      long = Math.hypot(dx, dy) || 1;
    return [dx / long, dy / long];
  };
  const list = runs.map((r) => r.slice());
  for (;;) {
    let best = null;
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        if (list[i].length < 2 || list[j].length < 2) continue;
        for (const ei of [false, true])
          for (const ej of [false, true]) {
            const p = list[i].at(ei ? -1 : 0),
              q = list[j].at(ej ? -1 : 0);
            if (Math.hypot(X(p) - X(q), Y(p) - Y(q)) > H * 1.6) continue;
            const a = lead(list[i], ei),
              b = lead(list[j], ej),
              turn = a[0] * b[0] + a[1] * b[1]; // -1 is dead straight
            if (turn < -0.5 && (!best || turn < best.turn)) best = { i, j, ei, ej, turn };
          }
      }
    if (!best) return list;
    const { i, j, ei, ej } = best,
      a = ei ? list[i] : list[i].reverse(),
      b = ej ? list[j].reverse() : list[j];
    list.splice(j, 1);
    list[i] = a.concat(b.slice(1));
  }
}

// One stone size for the whole name. Script and serif letters carry evenly
// spaced rows down the middle of each stroke. Letters of one height (`rows`
// gives their foot and top) are set in level rows across the whole name.
export function setStones(region, rows) {
  if (!region.length) return { stones: [], carats: 0 };
  const b = bounds(region);
  b.x0 -= 0.3;
  b.y0 -= 0.3;
  H = Math.max(0.07, Math.sqrt(((b.x1 - b.x0) * (b.y1 - b.y0)) / 160000));
  const w = Math.ceil((b.x1 + 0.3 - b.x0) / H),
    h = Math.ceil((b.y1 + 0.3 - b.y0) / H);
  const inside = paint(region, b, w, h),
    depth = distances(inside, w, h);
  const X = (i) => b.x0 + ((i % w) + 0.5) * H,
    Y = (i) => b.y0 + (Math.floor(i / w) + 0.5) * H;
  // The largest stone that fits with its centre on this cell.
  const fits = (i) => 2 * (depth[i] + H * 0.4 - STONE.edge);

  // Centre lines of the area where a stone of size `d` can sit.
  const linesFor = (d) => {
    const room = new Uint8Array(w * h);
    const holds = (i) => fits(i) >= d - 0.04;
    for (let i = 0; i < room.length; i++) if (depth[i] && holds(i)) room[i] = 1;
    const cellAt = (x, y) => Math.floor((y - b.y0) / H) * w + Math.floor((x - b.x0) / H);
    const runs = runsOf(centreLines(room, w, h), distances(room, w, h), d + STONE.gap);
    return strokesOf(runs, X, Y).map((cells) => {
      const raw = cells.map((i) => ({ x: X(i), y: Y(i) }));
      let line = raw.map((p, k) => {
        let x = 0, y = 0, n = 0;
        const reach = Math.min(6, k, raw.length - 1 - k);
        for (let q = k - reach; q <= k + reach; q++) { x += raw[q].x; y += raw[q].y; n++; }
        return { x: x / n, y: y / n };
      });
      // Thinning stops short of the ends, so carry each line on to the last
      // spot that still holds a stone.
      const grow = (l) => {
        if (l.length < 6) return l;
        const p = l.at(-1), q = l[Math.max(0, l.length - 16)],
          long = Math.hypot(p.x - q.x, p.y - q.y);
        if (long < 0.2) return l;
        const ux = ((p.x - q.x) / long) * H, uy = ((p.y - q.y) / long) * H;
        for (let k = 1; k * H < d * 1.5 && holds(cellAt(p.x + ux * k, p.y + uy * k)); k++)
          l.push({ x: p.x + ux * k, y: p.y + uy * k });
        return l;
      };
      const closed = line.length > 20 && Math.hypot(line[0].x - line.at(-1).x, line[0].y - line.at(-1).y) < H * 2;
      if (!closed) line = grow(grow(line).reverse());
      let at = 0;
      line.forEach((p, k) => {
        if (k) at += Math.hypot(p.x - line[k - 1].x, p.y - line[k - 1].y);
        p.s = at;
        p.ok = holds(cellAt(p.x, p.y));
      });
      line.closed = closed;
      return line;
    }).sort((p, q) => q.at(-1).s - p.at(-1).s);
  };

  // Adds stones of size `d` where one still fits `apart` from every other,
  // deepest spot first.
  const topUp = (stones, d, apart, where) => {
    const open = new Uint8Array(w * h);
    let cells = [];
    for (let i = 0; i < open.length; i++)
      if (depth[i] && fits(i) >= d - 0.04 && where(i)) { open[i] = 1; cells.push(i); }
    const close = (p) => {
      const reach = Math.max(apart, (d + (p.d ?? d)) / 2 + STONE.gap);
      const c0 = Math.max(0, Math.floor((p.x - reach - b.x0) / H)), c1 = Math.min(w - 1, Math.ceil((p.x + reach - b.x0) / H)),
        r0 = Math.max(0, Math.floor((p.y - reach - b.y0) / H)), r1 = Math.min(h - 1, Math.ceil((p.y + reach - b.y0) / H));
      for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++) {
          const i = r * w + c;
          if (open[i] && Math.hypot(X(i) - p.x, Y(i) - p.y) < reach) open[i] = 0;
        }
    };
    stones.forEach(close);
    cells = cells.filter((i) => open[i]).sort((i, j) => depth[j] - depth[i]);
    for (const i of cells) if (open[i]) {
      const p = { x: X(i), y: Y(i), d };
      stones.push(p);
      close(p);
    }
  };
  // Level rows: every letter has its stones at the same heights.
  const layLevels = (d, places) => {
    const pitch = d + STONE.gap,
      foot = rows[0] + STONE.edge + d / 2 + 0.04,
      tall = rows[1] - STONE.edge - d / 2 - 0.04 - foot,
      count = Math.max(1, Math.floor(tall / pitch + 0.02) + 1),
      step = tall / Math.max(1, count - 1),
      stones = [];
    let slack = 0, spans = 0;
    const holds = (c, r) => Math.max(fits(r * w + c), fits((r - 1) * w + c), fits((r + 1) * w + c)) >= d - 0.04;
    for (let k = 0; k < count; k++) {
      const y = foot + step * k,
        r = Math.floor((y - b.y0) / H);
      const row = [];
      for (let c = 0; c < w; c++) {
        if (!holds(c, r)) continue;
        const from = c;
        while (c + 1 < w && holds(c + 1, r)) c++;
        const long = (c - from) * H,
          x = b.x0 + (from + 0.5) * H,
          n = Math.floor(long / pitch + 0.02) + 1;
        slack += long / pitch - n + 1;
        spans++;
        for (let q = 0; q < n; q++)
          row.push({ x: n > 1 ? x + (long * q) / (n - 1) : x + long / 2, y, lo: x, hi: x + long });
      }
      // Two strokes about to meet: ease their stones apart, or leave the spot
      // for one stone in the middle.
      for (let q = 1; q < row.length; q++) {
        const p = row[q - 1], o = row[q],
          need = pitch - (o.x - p.x);
        if (need <= 0) continue;
        const left = Math.min(p.x - Math.max(p.lo, q > 1 ? row[q - 2].x + pitch : -1e9), need / 2);
        p.x -= Math.max(0, left);
        const right = Math.min(o.hi - o.x, need - Math.max(0, left));
        o.x += Math.max(0, right);
        if (o.x - p.x < pitch - 0.03) row.splice(q-- - 1, 2);
        if (q < 0) q = 0;
      }
      stones.push(...row);
    }
    // Bars and tails that fall between the rows.
    const over = (y) => y > rows[1] + 0.3;
    topUp(stones, d, pitch * 1.12, (i) => !over(Y(i)));
    // Accents are finer than the letters, so they carry one size of their own.
    const thin = spine.filter((i) => over(Y(i))).map(fits).sort((p, q) => p - q);
    if (thin.length) {
      const small = Math.max(STONE.smallest, Math.min(d, Math.floor(thin[Math.floor(thin.length * 0.45)] * 20) / 20));
      const lines = linesFor(small).map((l) => Object.assign(l.filter((p) => over(p.y)), { closed: false })).filter((l) => l.length);
      const main = stones.slice();
      for (const p of layRows(lines, [], small).stones)
        if (main.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= (d + small) / 2 + STONE.gap)) stones.push({ ...p, d: small });
    }
    return { stones, loose: step / pitch - 1 + (slack / Math.max(1, spans)) * 0.7, bare: bareShare(stones, places, pitch) };
  };

  // The size most of the lettering can hold, then nearby sizes are tried and
  // the one that gives the fullest, most even rows is kept.
  const spine = runsOf(centreLines(inside, w, h), depth, STONE.smallest).flat();
  const held = spine.map(fits).sort((p, q) => p - q);
  if (!held.length) return { stones: [], carats: 0 };
  const top = Math.max(STONE.smallest, Math.min(STONE.largest, held[Math.floor(held.length * 0.12)]));
  // Spots a stone near that size could cover, to see what a layout leaves bare.
  const places = [];
  for (let i = 0; i < depth.length; i += 7)
    if (depth[i] && fits(i) >= Math.max(STONE.smallest, top * 0.7)) places.push({ x: X(i), y: Y(i) });
  let best = null;
  const start = Math.floor(top * 20 + 0.01),
    drop = Math.max(1, Math.round(top * 0.8));
  for (let k = start; k / 20 >= Math.max(STONE.smallest, top * 0.75) - 1e-6; k -= drop) {
    const d = k / 20;
    let got;
    if (rows) got = layLevels(d, places);
    else {
      got = layRows(linesFor(d), places, d);
      // The dot of an i, or any other spot cut off from every row.
      const seen = new Uint8Array(w * h),
        next = got.stones.map((p) => Math.floor((p.y - b.y0) / H) * w + Math.floor((p.x - b.x0) / H));
      while (next.length) {
        const i = next.pop();
        if (seen[i] || !depth[i] || fits(i) < d - 0.04) continue;
        seen[i] = 1;
        next.push(i - 1, i + 1, i - w, i + w);
      }
      topUp(got.stones, d, d * 1.5, (i) => !seen[i]);
    }
    const cost = got.loose + got.bare * (rows ? 70 : 10) + (1 - d / top) * 0.6;
    if (!best || cost < best.cost - 1e-6) best = { ...got, cost, d };
  }
  const stones = best.stones.map((p) => ({ x: p.x, y: p.y, r: (p.d && rows ? p.d : best.d) / 2 }));
  return { stones, carats: stones.reduce((sum, p) => sum + caratsOf(p.r * 2), 0) };
}

// Lays stones of size `d` along every stroke. `loose` says how uneven the
// spacing came out and `bare` how much of the lettering is left without.
function layRows(strokes, places, d) {
  const pitch = d + STONE.gap,
    stones = [];
  let extra = 0, count = 0;
  const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const clear = (p) => stones.every((q) => near(p, q) >= pitch - 0.01);
  const lay = (line, round, tail) => {
    // Even spacing: as many stones as fit, spread from one end to the other.
    const from = line[0].s,
      long = line.at(-1).s - from;
    const at = (s) => {
      let lo = 0, hi = line.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (line[m].s < s) lo = m + 1; else hi = m; }
      return line[lo];
    };
    for (let n = Math.floor(long / pitch + 0.02) + (round ? 0 : 1); n >= 1; n--) {
      const row = [],
        step = long / (round ? n : n - 1);
      for (let k = 0; k < n; k++) row.push(at(n > 1 ? from + step * k : from + long / 2));
      if (row.some((p, i) => row.some((q, j) => j > i && near(p, q) < pitch - 0.05))) continue;
      // The stub of a line past the row it crosses gets no stone of its own.
      if (tail && n === 1 && long < pitch * 0.7) return;
      stones.push(...row);
      if (n > 1) { extra += (step / pitch - 1) * n; }
      count += n;
      return;
    }
  };
  const run = (line) => {
    let part = [];
    const flush = () => {
      const whole = part.length > line.length - 3,
        tail = !whole && (part[0] === line[0] || part.at(-1) === line.at(-1));
      if (part.length) lay(part, line.closed && whole, tail);
      part = [];
    };
    for (let k = 0; k < line.length; k++) {
      const p = line[k];
      if (!p.ok || !clear(p)) { flush(); continue; }
      // Where a stroke crosses itself, the first pass is laid before the second.
      if (!(line.closed && line.at(-1).s - p.s < pitch) && part.some((q) => p.s - q.s > pitch * 2.5 && near(p, q) < pitch)) {
        flush();
        if (!clear(p)) continue;
      }
      part.push(p);
    }
    flush();
  };
  for (const line of strokes) run(line);
  return { stones, loose: extra / Math.max(1, count), bare: bareShare(stones, places, pitch) };
}
const bareShare = (stones, places, pitch) =>
  places.filter((p) => stones.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > pitch * 1.1)).length /
  Math.max(1, places.length);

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

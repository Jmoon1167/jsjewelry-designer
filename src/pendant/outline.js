// Turns a typed name into one connected flat shape, in millimetres.
// Letters are laid out from the font, thickened to a castable stroke, joined
// (overlap, bar or small ties), and every dot or accent gets a short post, so
// the result is always a single piece of metal with its chain loops.
import ClipperLib from "clipper-lib";

const U = 1000; // Clipper works in integers: 1 unit = 0.001 mm
const { Clipper, ClipperOffset, PolyTree, ClipType, PolyType, PolyFillType } =
  ClipperLib;
const NZ = PolyFillType.pftNonZero;

export const MIN_STROKE = 0.95;
export const DIAMOND_STROKE = 1.3;
export const LOOP = { outer: 1.9, inner: 1.05 };
const BAR = 2.1;

/* ---------- polygon helpers ---------- */
function boolean(type, a, b = []) {
  const c = new Clipper(),
    out = [];
  if (a.length) c.AddPaths(a, PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, PolyType.ptClip, true);
  c.Execute(type, out, NZ, NZ);
  return out;
}
export const union = (...sets) => boolean(ClipType.ctUnion, sets.flat());
export const subtract = (a, b) => boolean(ClipType.ctDifference, a, b);
export const intersect = (a, b) => boolean(ClipType.ctIntersection, a, b);
export function offset(paths, mm, tolerance = 0.008) {
  if (!paths.length || !mm) return paths;
  const c = new ClipperOffset(2, tolerance * U),
    out = [];
  c.AddPaths(
    paths,
    ClipperLib.JoinType.jtRound,
    ClipperLib.EndType.etClosedPolygon,
  );
  c.Execute(out, mm * U);
  return out;
}
export const area = (paths) =>
  paths.reduce((s, p) => s + Clipper.Area(p), 0) / U / U;
const move = (paths, x, y) =>
  paths.map((p) =>
    p.map((v) => ({ X: Math.round(v.X + x * U), Y: Math.round(v.Y + y * U) })),
  );
export function bounds(paths) {
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const p of paths)
    for (const v of p) {
      if (v.X < b.x0) b.x0 = v.X;
      if (v.X > b.x1) b.x1 = v.X;
      if (v.Y < b.y0) b.y0 = v.Y;
      if (v.Y > b.y1) b.y1 = v.Y;
    }
  for (const k in b) b[k] /= U;
  return b;
}
// Outlines with their holes, as separate solid parts.
export function parts(paths) {
  const c = new Clipper(),
    tree = new PolyTree();
  if (paths.length) c.AddPaths(paths, PolyType.ptSubject, true);
  c.Execute(ClipType.ctUnion, tree, NZ, NZ);
  return ClipperLib.JS.PolyTreeToExPolygons(tree);
}
const flat = (part) => [part.outer, ...part.holes];
function disk(x, y, r) {
  const p = [];
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    p.push({
      X: Math.round((x + r * Math.cos(a)) * U),
      Y: Math.round((y + r * Math.sin(a)) * U),
    });
  }
  return p;
}
function rect(x0, y0, x1, y1) {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ].map(([x, y]) => ({ X: Math.round(x * U), Y: Math.round(y * U) }));
}
// A straight post from a to b that runs `into` mm inside each end.
function post(a, b, width, into) {
  let dx = b.x - a.x,
    dy = b.y - a.y;
  const l = Math.hypot(dx, dy) || 1;
  dx /= l;
  dy /= l;
  const w = width / 2,
    at = (p, along, side) => ({
      X: Math.round((p.x + dx * along - dy * side) * U),
      Y: Math.round((p.y + dy * along + dx * side) * U),
    });
  return [at(a, -into, -w), at(b, into, -w), at(b, into, w), at(a, -into, w)];
}
function nearest(from, to) {
  let best = { d: Infinity };
  const test = (p, a, b, flip) => {
    const ex = b.X - a.X,
      ey = b.Y - a.Y,
      t = Math.max(
        0,
        Math.min(
          1,
          ((p.X - a.X) * ex + (p.Y - a.Y) * ey) / (ex * ex + ey * ey || 1),
        ),
      );
    const q = { X: a.X + ex * t, Y: a.Y + ey * t },
      d = Math.hypot(p.X - q.X, p.Y - q.Y);
    if (d < best.d)
      best = flip ? { d, from: q, to: p } : { d, from: p, to: q };
  };
  for (const [A, B, flip] of [
    [from, to, false],
    [to, from, true],
  ])
    for (const pa of A)
      for (let i = 0; i < pa.length; i += 2)
        for (const pb of B)
          for (let j = 0; j < pb.length; j++)
            test(pa[i], pb[j], pb[(j + 1) % pb.length], flip);
  const mm = (p) => ({ x: p.X / U, y: p.Y / U });
  return { d: best.d / U, from: mm(best.from), to: mm(best.to) };
}

/* ---------- reading the font ---------- */
const LAO_ABOVE = /[\u0eb1\u0eb4-\u0eb7\u0ebb\u0ecd]/,
  LAO_TONE = /[\u0ec8-\u0ecc]/,
  LAO_BELOW = /[\u0eb8\u0eb9\u0ebc]/;
const isMark = (c) => LAO_ABOVE.test(c) || LAO_TONE.test(c) || LAO_BELOW.test(c);

export function cleanName(text) {
  return text.normalize("NFC").replace(/\s+/g, " ").replace(/['`´]/g, "\u2019");
}
export function missingLetters(font, text) {
  return [
    ...new Set(
      [...cleanName(text)].filter(
        (c) => c !== " " && !font.charToGlyphIndex(c) && !swap(font, c),
      ),
    ),
  ];
}
// Phetsarath has the plain apostrophe only.
const swap = (font, c) =>
  c === "\u2019" && font.charToGlyphIndex("'") ? "'" : null;

const glyphCache = new WeakMap();
function glyphShape(font, char) {
  let cache = glyphCache.get(font);
  if (!cache) glyphCache.set(font, (cache = new Map()));
  if (cache.has(char)) return cache.get(char);
  const glyph = font.charToGlyph(swap(font, char) ?? char);
  const em = font.unitsPerEm,
    K = 100000 / em; // keep curves fine before scaling to mm
  const path = glyph.getPath(0, 0, em).commands,
    rings = [];
  let ring = [],
    x = 0,
    y = 0;
  const add = (px, py) =>
    ring.push({ X: Math.round(px * K), Y: Math.round(-py * K) });
  for (const c of path) {
    if (c.type === "M") {
      if (ring.length > 2) rings.push(ring);
      ring = [];
      add(c.x, c.y);
    } else if (c.type === "L") add(c.x, c.y);
    else if (c.type === "Q" || c.type === "C") {
      const n = 10;
      for (let i = 1; i <= n; i++) {
        const t = i / n,
          s = 1 - t;
        if (c.type === "Q")
          add(
            s * s * x + 2 * s * t * c.x1 + t * t * c.x,
            s * s * y + 2 * s * t * c.y1 + t * t * c.y,
          );
        else
          add(
            s ** 3 * x +
              3 * s * s * t * c.x1 +
              3 * s * t * t * c.x2 +
              t ** 3 * c.x,
            s ** 3 * y +
              3 * s * s * t * c.y1 +
              3 * s * t * t * c.y2 +
              t ** 3 * c.y,
          );
      }
    }
    if (c.type !== "Z") {
      x = c.x;
      y = c.y;
    }
  }
  if (ring.length > 2) rings.push(ring);
  const shape = {
    glyph,
    advance: glyph.advanceWidth / em,
    rings: Clipper.CleanPolygons(Clipper.SimplifyPolygons(rings, NZ), 60),
  };
  cache.set(char, shape);
  return shape;
}
const scaled = (rings, size) =>
  rings.map((r) =>
    r.map((v) => ({
      X: Math.round((v.X * size * U) / 100000),
      Y: Math.round((v.Y * size * U) / 100000),
    })),
  );
function kern(font, a, b) {
  try {
    return font.getKerningValue(a, b) / font.unitsPerEm;
  } catch {
    return 0;
  }
}

/* ---------- laying the letters out ---------- */
const ROW = 0.1;
// Leftmost and rightmost metal on each 0.1 mm row.
function profile(paths) {
  const rows = new Map();
  const put = (r, x) => {
    const v = rows.get(r);
    if (!v) rows.set(r, [x, x]);
    else {
      if (x < v[0]) v[0] = x;
      if (x > v[1]) v[1] = x;
    }
  };
  for (const p of paths)
    for (let i = 0; i < p.length; i++) {
      const a = p[i],
        b = p[(i + 1) % p.length];
      const y0 = Math.min(a.Y, b.Y) / U / ROW,
        y1 = Math.max(a.Y, b.Y) / U / ROW;
      for (let r = Math.ceil(y0); r <= y1; r++) {
        const t = a.Y === b.Y ? 0 : (r * ROW * U - a.Y) / (b.Y - a.Y);
        put(r, (a.X + (b.X - a.X) * t) / U);
      }
    }
  return rows;
}
function layout(font, text, size, spec, grow, apart) {
  const letters = [],
    ties = [];
  let pen = 0,
    last = null,
    edge = null, // rightmost metal so far, per row
    spaced = false;
  for (const char of text) {
    if (char === " ") {
      pen += Math.max(0.2, font.charToGlyph(" ").advanceWidth / font.unitsPerEm) * size;
      last = null;
      spaced = true;
      continue;
    }
    const g = glyphShape(font, char);
    let rings = scaled(g.rings, size);
    if (!rings.length) continue;
    rings = Clipper.CleanPolygons(offset(rings, grow), 0.006 * U);
    if (isMark(char) && letters.length) {
      const base = letters[letters.length - 1],
        bb = bounds(base.main),
        mb = bounds(rings);
      const x = bb.x1 - Math.min(bb.x1 - bb.x0, mb.x1 - mb.x0) / 2 - (mb.x0 + mb.x1) / 2;
      let y = 0;
      if (LAO_BELOW.test(char)) y = bb.y0 - 0.4 - mb.y1;
      else {
        const top = Math.max(
          bb.y1,
          ...base.small.filter((s) => s.above).map((s) => bounds(s.paths).y1),
        );
        y = top + 0.4 - mb.y0;
      }
      base.small.push({
        paths: move(rings, x, y),
        above: !LAO_BELOW.test(char),
      });
      continue;
    }
    // The biggest piece is the letter; dots and accents are the rest.
    const list = parts(rings)
      .map(flat)
      .sort((a, b) => area(b) - area(a));
    let main = list[0];
    if (last) pen += kern(font, last, g.glyph) * size + 2 * grow;
    let x = pen;
    const rows = profile(main);
    if (edge) {
      let gap = Infinity,
        touching = [];
      for (const [r, [left]] of rows)
        if (edge.has(r)) gap = Math.min(gap, left + x - edge.get(r));
      if (Number.isFinite(gap)) {
        const want = spaced
          ? Math.max(gap, 0.3 * size)
          : apart
            ? Math.max(gap, 0.75)
            : Math.min(gap, -spec.overlap);
        for (const [r, [left]] of rows)
          if (edge.has(r) && left + x - edge.get(r) - gap < 0.12) touching.push(r);
        const straight =
          !apart && !spaced && gap > -spec.overlap && touching.length * ROW > size * 0.3;
        if (straight) {
          // Two upright sides would fuse into a slab. Keep a slim gap and tie them.
          x += 0.75 - gap;
          touching.sort((a, b) => a - b);
          for (const f of [0.16, 0.84]) {
            const r = touching[Math.round((touching.length - 1) * f)],
              y = r * ROW;
            ties.push(
              rect(edge.get(r) - 0.6, y - 0.5, rows.get(r)[0] + x + 0.6, y + 0.5),
            );
          }
        } else x += want - gap;
      }
    }
    main = move(main, x, 0);
    const next = edge ?? new Map();
    for (const [r, [, right]] of rows)
      next.set(r, Math.max(next.get(r) ?? -Infinity, right + x));
    edge = next;
    letters.push({
      char,
      main,
      small: list.slice(1).map((p) => ({
        paths: move(p, x, 0),
        above: bounds(p).y0 > 0,
      })),
    });
    pen = x + g.advance * size;
    last = g.glyph;
    spaced = false;
  }
  return { letters, ties };
}

// Holds a dot or accent to its own letter, `letter`, with a short post.
function attach(letter, piece, travel) {
  if (intersect(piece, letter).length) return { piece, post: [] };
  let near = nearest(piece, letter);
  // Bring a far dot closer first.
  const pull = Math.max(0, near.d - travel);
  if (pull) {
    const k = pull / near.d;
    piece = move(
      piece,
      (near.to.x - near.from.x) * k,
      (near.to.y - near.from.y) * k,
    );
    near = nearest(piece, letter);
  }
  const b = bounds(piece),
    across = Math.min(b.x1 - b.x0, b.y1 - b.y0);
  const width = Math.max(0.75, Math.min(1.1, across * 0.7));
  return { piece, post: [post(near.from, near.to, width, 0.45)] };
}

// Anything still loose is tied to its nearest neighbour; crumbs are dropped.
function connect(body) {
  const bySize = (paths) =>
    parts(paths)
      .map(flat)
      .filter((p) => area(p) > 0.08)
      .sort((a, b) => area(b) - area(a));
  let list = bySize(body);
  while (list.length > 1) {
    const near = nearest(list[1], list[0]);
    const next = bySize(
      union(...list, [post(near.from, near.to, 1.1, 0.5)]),
    );
    if (next.length >= list.length) break;
    list = next;
  }
  return list.flat();
}

function centroid(paths) {
  let a = 0,
    x = 0,
    y = 0;
  for (const p of paths)
    for (let i = 0; i < p.length; i++) {
      const u = p[i],
        v = p[(i + 1) % p.length],
        c = (u.X * v.Y - v.X * u.Y) / U / U;
      a += c;
      x += ((u.X + v.X) / U) * c;
      y += ((u.Y + v.Y) / U) * c;
    }
  return { x: x / (3 * a), y: y / (3 * a) };
}

// A chain loop that sits outside the letters with its hole clear.
function addLoop(body, start, dir) {
  let c = {
    x: start.x + dir.x * (LOOP.outer - 0.45),
    y: start.y + dir.y * (LOOP.outer - 0.45),
  };
  for (
    let i = 0;
    i < 90 && intersect(body, [disk(c.x, c.y, LOOP.inner + 0.1)]).length;
    i++
  )
    c = { x: c.x + dir.x * 0.25, y: c.y + dir.y * 0.25 };
  const reach = Math.hypot(c.x - start.x, c.y - start.y);
  const add = [[disk(c.x, c.y, LOOP.outer)]];
  if (reach > LOOP.outer - 0.3) add.push([post(c, start, 1.5, 0.4)]);
  return {
    center: c,
    body: subtract(union(body, ...add), [disk(c.x, c.y, LOOP.inner)]),
  };
}

function arrange(font, text, size, spec, options) {
  const bar = options.base === "bar" || text.includes(" ");
  const stroke = options.diamonds === "none" ? MIN_STROKE : DIAMOND_STROKE;
  const grow = Math.max(0, (stroke - spec.hairline * size) / 2);
  return { bar, ...layout(font, text, size, spec, grow, bar && spec.base === "bar") };
}
function assemble({ letters, ties, bar }) {
  let body = union(...letters.map((l) => l.main), ties);
  let plate = [];
  if (bar) {
    const b = bounds(body);
    plate = [rect(b.x0, -BAR + 0.35, b.x1, 0.35)];
    body = union(body, plate);
  }
  for (const l of letters) {
    // With a bar, marks under a letter hang below the bar instead.
    let own = l.main;
    for (const m of l.small) {
      if (bar && !m.above) m.paths = move(m.paths, 0, -BAR + 0.2);
      m.d = nearest(m.paths, own).d;
    }
    l.region = l.main;
    for (const m of l.small.sort((a, b) => a.d - b.d)) {
      const under = bar && !m.above;
      const held = attach(under ? body : own, m.paths, 0.65);
      own = union(own, held.piece);
      l.region = union(l.region, held.piece);
      body = union(body, held.piece, held.post);
    }
  }
  // Accents are often drawn finer than the letters; bring them up to strength.
  const fine = subtract(body, offset(offset(body, -0.4), 0.43));
  for (const p of parts(fine).map(flat))
    if (area(p) > 0.12) body = union(body, offset(p, 0.17));
  // Soften inside corners into small fillets, the way a casting looks.
  body = offset(offset(body, 0.16), -0.16);
  body = offset(offset(body, -0.1), 0.1);
  body = connect(body);
  // Pinholes would fill with metal in casting.
  body = union(
    ...parts(body).map((p) => [
      p.outer,
      ...p.holes.filter((h) => Math.abs(Clipper.Area(h)) / U / U > 0.12),
    ]),
  );
  return { body, regions: letters.map((l) => subtract(l.region, plate)), bar };
}

const every = (plan) =>
  plan.letters.flatMap((l) => [...l.main, ...l.small.flatMap((m) => m.paths)]);

// Finds the letter size that gives the wanted width, and lays the name out.
function solve(font, input, spec, options) {
  let text = cleanName(input).trim();
  if (spec.upper) text = text.toLocaleUpperCase("en-US");
  if (![...text].some((c) => c !== " " && !isMark(c))) return null;
  let size = options.width / Math.max(1, [...text].length * 0.5),
    plan;
  for (let i = 0; i < 8; i++) {
    plan = arrange(font, text, size, spec, options);
    const b = bounds(every(plan)),
      w = b.x1 - b.x0;
    if (Math.abs(w - options.width) < 0.1) break;
    size *= options.width / w;
  }
  return { ...plan, text, size };
}

export function buildName(font, input, spec, options) {
  const plan = solve(font, input, spec, options);
  if (!plan) return null;
  const { text, size } = plan;
  const made = assemble(plan);
  let { body, regions, bar } = made;
  const name = bounds(body),
    mid = centroid(body),
    loops = [];
  if (options.hang === "ends") {
    for (const side of [-1, 1]) {
      let best = null;
      for (const p of body)
        for (const v of p) {
          const x = v.X / U,
            y = v.Y / U;
          if (y < mid.y) continue;
          const score = side * x + 0.75 * y;
          if (!best || score > best.score) best = { x, y, score };
        }
      const r = addLoop(body, best, { x: side * 0.94, y: 0.34 });
      body = r.body;
      loops.push(r.center);
    }
  } else {
    let top = -Infinity;
    for (const [r, x] of topAt(body, mid.x)) if (x) top = Math.max(top, r);
    const r = addLoop(body, { x: mid.x, y: top }, { x: 0, y: 1 });
    body = r.body;
    loops.push(r.center);
  }
  body = Clipper.CleanPolygons(connect(offset(offset(body, 0.15), -0.15)), 0.014 * U);
  const b = bounds(body),
    cx = (b.x0 + b.x1) / 2,
    cy = (name.y0 + name.y1) / 2;
  const shift = (paths) => move(paths, -cx, -cy);
  const keep = loops.map((l) => disk(l.x, l.y, LOOP.outer + 0.15));
  return {
    text,
    size,
    bar,
    body: shift(body),
    regions: regions.map((r) => shift(subtract(r, keep))),
    loops: loops.map((l) => ({ x: l.x - cx, y: l.y - cy })),
    width: name.x1 - name.x0,
    height: name.y1 - name.y0,
    pieces: parts(body).length,
  };
}
// Rows of metal crossing the vertical line at x.
function topAt(paths, x) {
  const hits = [];
  for (const p of paths)
    for (let i = 0; i < p.length; i++) {
      const a = p[i],
        b = p[(i + 1) % p.length],
        X = x * U;
      if (a.X <= X !== b.X <= X)
        hits.push([(a.Y + ((b.Y - a.Y) * (X - a.X)) / (b.X - a.X)) / U, true]);
    }
  return hits;
}

// Widths that keep the letters castable and the pendant wearable.
export function widthRange(font, input, spec, options) {
  const probe = solve(font, input, spec, { ...options, width: 40 });
  if (!probe) return [20, 60];
  const b0 = bounds(every(probe));
  const perMm = probe.size / 40,
    tall = (b0.y1 - b0.y0) / 40;
  const low = Math.max(10, spec.minSize / perMm),
    high = Math.min(75, 34 / tall);
  const a = Math.ceil(Math.min(low, 69)),
    b = Math.floor(Math.max(high, a + 6));
  return [a, b];
}

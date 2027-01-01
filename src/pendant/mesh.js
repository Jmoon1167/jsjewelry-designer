// Gives the flat shape its thickness: straight sides, a polished rounded edge
// front and back, and a face that swells very slightly, as hand polishing
// leaves it. Each step is the outline shrunk a little further, so thin strokes
// and sharp corners stay clean.
import { ShapeUtils, Vector2 } from "three";
import { offset, parts, subtract } from "./outline.js";

const ROUND = 0.32;
const SWELL = 0.16; // radians the face still leans where the rounded edge ends
// How far in from the edge, how far below the top, and how much the surface
// leans outward there: 0 is flat, a quarter turn is the straight side.
const PROFILE = [];
for (const k of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
  const lean = Math.PI / 2 - k * (Math.PI / 2 - SWELL);
  PROFILE.push({ inset: ROUND * (1 - Math.sin(lean)) / (1 - Math.sin(SWELL)), drop: ROUND * (1 - Math.cos(lean)), lean });
}
for (const k of [0.34, 0.67, 1])
  PROFILE.push({
    inset: ROUND + 0.8 * k,
    drop: 0,
    lean: SWELL * (1 - k),
    rise: SWELL * 0.8 * (k - (k * k) / 2),
  });
const key = (v) => v.X * 4194304 + v.Y;

function normalsOf(paths) {
  const map = new Map();
  for (const p of paths) {
    const n = p.length;
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n],
        v = p[i],
        c = p[(i + 1) % n];
      let x = 0,
        y = 0;
      for (const [s, e] of [
        [a, v],
        [v, c],
      ]) {
        const dx = e.X - s.X,
          dy = e.Y - s.Y,
          l = Math.hypot(dx, dy) || 1;
        x += dy / l;
        y -= dx / l;
      }
      const l = Math.hypot(x, y) || 1;
      map.set(key(v), [x / l, y / l]);
    }
  }
  return map;
}
function triangles(part) {
  const v2 = (r) => r.map((p) => new Vector2(p.X / 1000, p.Y / 1000));
  const outer = part.outer,
    holes = part.holes;
  const faces = ShapeUtils.triangulateShape(v2(outer), holes.map(v2));
  return { points: [outer, ...holes].flat(), faces };
}

export function thicken(body, thickness) {
  const position = [],
    normal = [];
  const half = thickness / 2;
  const levels = [];
  for (const { inset, drop, lean, rise = 0 } of PROFILE) {
    const paths = inset ? offset(body, -inset, 0.02) : body;
    if (!paths.length) break;
    levels.push({ paths, normals: normalsOf(paths), lean, z: half - drop + rise });
  }
  const put = (v, l, side) => {
    const n = l.normals.get(key(v)) ?? [0, 0];
    const c = Math.sin(l.lean),
      s = Math.cos(l.lean);
    position.push(v.X / 1000, v.Y / 1000, l.z * side);
    normal.push(n[0] * c, n[1] * c, s * side);
  };
  const face = (a, b, c, side) => (side > 0 ? [a, b, c] : [a, c, b]);
  // Rounded edge, one ring at a time.
  for (let i = 0; i + 1 < levels.length; i++) {
    const lo = levels[i],
      hi = levels[i + 1];
    for (const part of parts(subtract(lo.paths, hi.paths))) {
      const { points, faces } = triangles(part);
      const level = points.map((p) => (hi.normals.has(key(p)) ? hi : lo));
      for (const f of faces)
        for (const side of [1, -1])
          for (const k of face(...f, side)) put(points[k], level[k], side);
    }
  }
  // The middle of the face, front and back.
  const top = levels.at(-1);
  for (const part of parts(top.paths)) {
    const { points, faces } = triangles(part);
    for (const f of faces)
      for (const side of [1, -1])
        for (const k of face(...f, side)) put(points[k], top, side);
  }
  // Sides.
  const base = levels[0];
  for (const p of base.paths)
    for (let i = 0; i < p.length; i++) {
      const a = p[i],
        b = p[(i + 1) % p.length];
      put(a, base, 1);
      put(a, base, -1);
      put(b, base, 1);
      put(b, base, 1);
      put(a, base, -1);
      put(b, base, -1);
    }
  return { position: new Float32Array(position), normal: new Float32Array(normal) };
}

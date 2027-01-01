import * as T from "three";

// A round brilliant cut from its facet planes: one unit is the stone's radius.
export function brilliant(planes) {
  const position = [],
    normal = [];
  for (const [a, b, c, d] of planes) {
    const n = new T.Vector3(a, b, c).normalize();
    const u = new T.Vector3(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0)
      .cross(n)
      .normalize();
    const v = n.clone().cross(u);
    let poly = [
      [-9, -9],
      [9, -9],
      [9, 9],
      [-9, 9],
    ].map(([p, q]) =>
      n.clone().multiplyScalar(d).addScaledVector(u, p).addScaledVector(v, q),
    );
    for (const [e, f, g, h] of planes) {
      if (e === a && f === b && g === c) continue;
      const out = [],
        at = (p) => e * p.x + f * p.y + g * p.z - h;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i],
          q = poly[(i + 1) % poly.length],
          dp = at(p),
          dq = at(q);
        if (dp <= 0) out.push(p);
        if (dp < 0 !== dq < 0 && dp !== dq) out.push(p.clone().lerp(q, dp / (dp - dq)));
      }
      poly = out;
      if (poly.length < 3) break;
    }
    for (let i = 1; i + 1 < poly.length; i++)
      for (const p of [poly[0], poly[i], poly[i + 1]]) {
        position.push(p.x, p.y, p.z);
        normal.push(n.x, n.y, n.z);
      }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  return g;
}

// Chain links along a path, drawn as copies of one small link.
import * as T from "three";

export const CHAINS = [
  { id: "cable", name: "Cable" },
  { id: "curb", name: "Curb" },
  { id: "rope", name: "Rope" },
  { id: "none", name: "No chain" },
];
export const LENGTHS = [16, 18, 20, 22, 24];

class Oval extends T.Curve {
  constructor(long, wide) {
    super();
    this.long = long;
    this.wide = wide;
  }
  getPoint(t, p = new T.Vector3()) {
    // A straight-sided oval: half circles joined by straight runs.
    const r = this.wide / 2,
      s = Math.max(0, this.long / 2 - r),
      total = 4 * s + 2 * Math.PI * r;
    let d = (t % 1) * total;
    if (d < 2 * s) return p.set(-s + d, -r, 0);
    d -= 2 * s;
    if (d < Math.PI * r) {
      const a = -Math.PI / 2 + d / r;
      return p.set(s + r * Math.cos(a), r * Math.sin(a), 0);
    }
    d -= Math.PI * r;
    if (d < 2 * s) return p.set(s - d, r, 0);
    const a = Math.PI / 2 + (d - 2 * s) / r;
    return p.set(-s + r * Math.cos(a), r * Math.sin(a), 0);
  }
}
const link = (long, wide, wire) =>
  new T.TubeGeometry(new Oval(long - wire, wide - wire), 40, wire / 2, 10, true);

const STYLES = {
  cable: { shape: [2.7, 1.9, 0.42], pitch: 1.86, roll: (i) => (i % 2 ? 0.8 : -0.8), lean: 0 },
  curb: { shape: [2.7, 2.2, 0.62], pitch: 1.42, roll: () => 0.55, lean: 0.12 },
  rope: { shape: [1.9, 1.7, 0.42], pitch: 0.42, roll: (i) => i * 0.95, lean: 0.8 },
};
let shapes = {};

// Strands leave each loop upward and outward and run off the top of the view.
export function hang(loops, style, material, reach) {
  const group = new T.Group();
  if (style === "none") return group;
  const s = STYLES[style];
  const geometry = (shapes[style] ??= link(...s.shape));
  const ring = (shapes.ring ??= new T.TorusGeometry(1.35, 0.3, 14, 48));
  const strands =
    loops.length > 1
      ? loops.map((l) => [l, Math.sign(l.x) * 0.4])
      : [
          [loops[0], -0.42],
          [loops[0], 0.42],
        ];
  const links = [];
  const m = new T.Matrix4(),
    q = new T.Quaternion(),
    one = new T.Vector3(1, 1, 1);
  strands.forEach(([loop, slope], n) => {
    const angle = Math.PI / 2 - slope;
    const single = loops.length === 1;
    const u = single
      ? new T.Vector3(0, 1, 0)
      : new T.Vector3(Math.cos(angle), Math.sin(angle), 0);
    const from = new T.Vector3(loop.x, loop.y, 0);
    if (!single || !n) {
      const jump = new T.Mesh(ring, material);
      jump.position.copy(from).addScaledVector(u, 1.475);
      jump.quaternion.setFromRotationMatrix(
        m.makeBasis(u, new T.Vector3(0, 0, 1), u.clone().cross(new T.Vector3(0, 0, 1))),
      );
      group.add(jump);
    }
    const start = from.addScaledVector(u, 2.75 + (style === "rope" ? 0.4 : s.shape[0] / 2 - 0.75));
    const bend = Math.sign(slope) * 0.0035;
    let p = start.clone(),
      a = angle;
    if (single) p.x += Math.sign(slope) * 0.35;
    for (let i = 0; i * s.pitch < reach; i++) {
      const t = new T.Vector3(Math.cos(a), Math.sin(a), 0);
      q.setFromAxisAngle(new T.Vector3(0, 0, 1), a);
      q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), s.roll(i)));
      if (s.lean)
        q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), s.lean));
      links.push(new T.Matrix4().compose(p, q, one));
      p = p.clone().addScaledVector(t, s.pitch);
      a += bend * s.pitch;
    }
  });
  const mesh = new T.InstancedMesh(geometry, material, links.length);
  links.forEach((x, i) => mesh.setMatrixAt(i, x));
  mesh.frustumCulled = false;
  group.add(mesh);
  group.traverse((o) => (o.castShadow = o.isMesh));
  return group;
}
export function disposeChain(group) {
  group.traverse((o) => o.isInstancedMesh && o.dispose());
}

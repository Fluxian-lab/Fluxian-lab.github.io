// Model coordinates in mm. Smooth only the circumferential direction so machined edges remain sharp.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (v, d, t) => [v[0] + t * d[0], v[1] + t * d[1], v[2] + t * d[2]];
const unit = (a) => {
  const n = Math.hypot(...a) || 1;
  return a.map((x) => x / n);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tau = Math.PI * 2;
export class Solid {
  batches = new Map();
  min = [Infinity, Infinity, Infinity];
  max = [-Infinity, -Infinity, -Infinity];
  part(name, color, metal = 0.35) {
    const key = name + color + metal;
    if (!this.batches.has(key)) this.batches.set(key, { name, color, metal, position: [], normal: [] });
    this.active = this.batches.get(key);
    return this;
  }
  tri(a, b, c, na, nb, nc) {
    const flat = na || unit(cross(sub(b, a), sub(c, a)));
    if (!flat[0] && !flat[1] && !flat[2]) return;
    for (const v of [a, b, c]) {
      for (let i = 0; i < 3; i++) {
        this.min[i] = Math.min(this.min[i], v[i]);
        this.max[i] = Math.max(this.max[i], v[i]);
      }
      this.active.position.push(v[0], v[1], v[2]);
    }
    this.active.normal.push(...flat, ...(nb || flat), ...(nc || flat));
  }
  quad(a, b, c, d, na, nb, nc, nd) {
    this.tri(a, b, c, na, nb, nc);
    this.tri(a, c, d, na, nc, nd);
  }
  box(center, size) {
    const pts = Array.from({ length: 8 }, (_, v) => center.map((x, i) => x + ((v >> i) & 1 ? 0.5 : -0.5) * size[i]));
    for (const [a, b, c, d] of [
      [0, 1, 3, 2],
      [4, 6, 7, 5],
      [0, 4, 5, 1],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 5, 7, 3],
    ]) {
      this.quad(pts[a], pts[b], pts[c], pts[d]);
    }
  }
  cylinder(a, b, r, n = 32, hole = 0) {
    const axis = unit(sub(b, a));
    const u = unit(cross(axis, Math.abs(axis[1]) < 0.95 ? [0, 1, 0] : [0, 0, 1]));
    const v = cross(axis, u);
    const direction = (t) =>
      add(
        u.map((x) => x * Math.cos(t)),
        v,
        Math.sin(t),
      );
    let w = u;
    for (let i = 1; i <= n; i++) {
      const next = direction((tau * i) / n);
      const p = add(a, w, r),
        q = add(b, w, r),
        s = add(b, next, r),
        t = add(a, next, r);
      const smooth = n > 8 ? [w, w, next, next] : [];
      this.quad(p, q, s, t, ...smooth);
      if (hole > 0) {
        const p0 = add(a, w, hole),
          q0 = add(b, w, hole),
          s0 = add(b, next, hole),
          t0 = add(a, next, hole);
        this.quad(p0, q0, s0, t0, ...smooth);
        this.quad(p, p0, t0, t);
        this.quad(q, q0, s0, s);
      } else {
        this.tri(a, p, t);
        this.tri(b, q, s);
      }
      w = next;
    }
  }
  lathe(profile, n = 48, start = 0, end = tau, cy = 0, cz = 0) {
    const point = ([x, r], a) => [x, cy + r * Math.cos(a), cz + r * Math.sin(a)];
    for (let j = 1; j < profile.length; j++) {
      const p = profile[j - 1],
        q = profile[j];
      const dx = q[0] - p[0],
        dr = q[1] - p[1];
      const normal = (a) => unit([-dr, dx * Math.cos(a), dx * Math.sin(a)]);
      if (!dx && !dr) continue;
      for (let i = 0; i < n; i++) {
        const a = start + (i * (end - start)) / n,
          b = start + ((i + 1) * (end - start)) / n;
        const m = normal(a),
          k = normal(b);
        this.quad(point(p, a), point(q, a), point(q, b), point(p, b), m, m, k, k);
      }
    }
  }
}

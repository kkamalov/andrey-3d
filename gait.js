// Walking and running for the figure. Joint curves follow published gait studies; each foot is then
// pinned to the ground for as long as it carries weight, so it never slides.
const D = Math.PI / 180, TAU = Math.PI * 2;
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(...a), norm: a => V.mul(a, 1 / (V.len(a) || 1)),
};
const qAxis = (x, y, z, t) => { const s = Math.sin(t / 2); return [x * s, y * s, z * s, Math.cos(t / 2)]; };
const rx = t => qAxis(1, 0, 0, t), ry = t => qAxis(0, 1, 0, t), rz = t => qAxis(0, 0, 1, t);
export const qMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const q = (...l) => l.reduce(qMul);
export const rot = (p, v) => { const u = [p[0], p[1], p[2]], t = V.mul(V.cross(u, v), 2); return V.add(V.add(v, V.mul(t, p[3])), V.cross(u, t)); };
const slerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1; const r = a.map((x, i) => x * (1 - t) + b[i] * s * t), n = Math.hypot(...r); return r.map(x => x / n); };
// rotation that carries the frame (down the bone, side axis) from rest to pose
function frameQ(d0, s0, d1, s1) {
  const f = (d, s) => { const y = V.mul(V.norm(d), -1), x = V.norm(V.sub(s, V.mul(y, V.dot(s, y)))); return [x, y, V.cross(x, y)]; }, A = f(d0, s0), B = f(d1, s1), m = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m.push(B[0][i] * A[0][j] + B[1][i] * A[1][j] + B[2][i] * A[2][j]);
  const t = m[0] + m[4] + m[8]; let r;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; r = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]; }
  else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; r = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s]; }
  else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; r = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s]; }
  else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; r = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s]; }
  return r;
}
// periodic smooth curve through [percent, value] keys
export function curve(k) {
  const n = k.length, X = i => k[((i % n) + n) % n][0] + Math.floor(i / n) * 100, Y = i => k[((i % n) + n) % n][1], h = i => X(i + 1) - X(i), d = i => (Y(i + 1) - Y(i)) / h(i);
  const m = i => { const a = d(i - 1), b = d(i); if (a * b <= 0) return 0; const w = 2 * h(i) + h(i - 1), v = h(i) + 2 * h(i - 1); return (w + v) / (w / a + v / b); };
  return p => { p = ((p % 1) + 1) % 1 * 100; let i = 0; while (i < n - 1 && X(i + 1) <= p) i++; if (p < X(0)) i = -1; const H = h(i), t = (p - X(i)) / H, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * Y(i) + (t3 - 2 * t2 + t) * H * m(i) + (3 * t2 - 2 * t3) * Y(i + 1) + (t3 - t2) * H * m(i + 1); };
}
export const GAITS = {
  walk: { leave: .6, time: 1.06, stance: .62, drop: .026, bob: .019, low: .03, lean: 2, tilt: 2, yaw: 5, list: 3, sway: .018, chest: 5, arm: 21, armMid: 1, elbow: 20, elbowSwing: 11, inward: 6, width: .62,
    hip: curve([[0, 27], [10, 23], [20, 14], [30, 4], [40, -5], [50, -11], [60, -1], [70, 19], [79, 30], [90, 32]]), knee: curve([[0, 4], [6, 13], [14, 18], [25, 13], [40, 5], [50, 12], [60, 36], [72, 61], [82, 48], [92, 14], [97, 3]]),
    pitch: curve([[0, 19], [8, 0], [20, 0], [36, 0], [46, -9], [54, -26], [62, -50], [70, -52], [80, -20], [90, 12], [96, 21]]) },
  // Distance running at 4.6 m/s. Leg angles while the foot is down are solved from the men's world championship marathon (Hanley, Bissas & Merlino 2020:
  // knee 149 / 131 / 163 deg at landing / mid-stance / toe-off, ankle folded at most 28 deg beyond standing), then the heel lifts as soon as the ankle is folded.
  run: { time: .64, stance: .32, low: .14, drop: 0.0505, spring: 0.529, lean: 15, tilt: 3, yaw: 8, list: 3.5, sway: .006, chest: 9, inward: 26, width: .30, wide: .85, toe: 32, push: 22.79, leave: .6, fist: 1,
    hip: curve([[0, 27.2], [3.2, 28.6], [6.4, 26.3], [9.6, 21.5], [12.8, 15.4], [16, 8.8], [19.2, 1], [24, -10.8], [28.8, -21], [32, -24.2], [36, -24], [42, -15], [50, 4], [58, 25], [66, 41], [74, 49], [82, 48], [90, 41], [96, 34]]), knee: curve([[0, 20], [3.2, 33.7], [6.4, 41.3], [9.6, 44.6], [12.8, 44.9], [16, 43.8], [19.2, 39.6], [24, 30.6], [28.8, 21.2], [32, 18.4], [36, 36], [42, 70], [50, 104], [58, 120], [66, 114], [74, 90], [82, 56], [90, 28], [96, 18]]),
    pitch: curve([[0, 5], [2.9, 1.5], [6.4, 0], [9.6, 0], [12.8, -1.6], [16, -6.4], [19.2, -12.6], [24, -27.5], [28.8, -47.1], [32, -65.2], [36, -74], [42, -92], [50, -106], [58, -103], [66, -80], [74, -42], [82, -4], [90, 14], [96, 12]]),
    shoulder: curve([[0, -47], [13, -27], [31, 18], [43, 26], [52, 21], [71, -8], [90, -44]]), elbowAt: curve([[0, 106], [13, 104], [31, 113], [44, 118], [60, 112], [80, 102]]) },
};
export class Body {
  constructor(bones) {
    this.J = Object.fromEntries(bones.map(b => [b.n, b.j])); this.P = Object.fromEntries(bones.map(b => [b.n, b.p])); this.names = bones.map(b => b.n);
    const J = this.J; this.La = V.len(V.sub(J.shank_l, J.thigh_l)); this.Lb = V.len(V.sub(J.foot_l, J.shank_l)); this.heel = [-.042, -J.foot_l[1]]; this.ball = [J.toe_l[2] - J.foot_l[2], -J.foot_l[1]];
    for (const g of Object.values(GAITS)) this.plan(g);
  }
  hipY(g, p) {
    if (g.spring) {   // the body falls freely between steps and lands on a spring: half-sine push from the ground, gravity all the time
      const T = g.time / 2, C = g.stance * g.time, F = T - C, t = (((p % .5) + .5) % .5) * g.time, G = 9.81, k = G * T / 2, y = t < C ? -G * F / 2 * t + k * (t - C / Math.PI * Math.sin(Math.PI * t / C)) - G * t * t / 2 : G * F / 2 * (t - C) - G * (t - C) ** 2 / 2;
      return this.J.thigh_l[1] - g.drop + g.spring * y;
    }
    return this.J.thigh_l[1] - g.drop - g.bob * Math.cos(2 * TAU * (p - g.low));
  }
  // where the ankle is if the foot stands on the ground: rolls over the heel, then the ball
  planted(g, p) {
    if (g.toe && g.pitch(p) < 0) { const J = this.J, t = g.pitch(p) * D, u = .09 * Math.log1p(Math.exp((-t - g.toe * D) / .09)) * Math.min(1, -t / .2), h = J.toe_l[1], c = [this.ball[0], h - J.foot_l[1]], s = Math.sin(t), k = Math.cos(t), T = .062;   // heel lifts about the toe joint; past the toe bend the shoe rolls up on its tip
      return [c[0] - (c[0] * k - c[1] * s) + T * (1 - Math.cos(u)) + h * Math.sin(u), T * Math.sin(u) + h * Math.cos(u) - (c[0] * s + c[1] * k)]; }
    const t = g.pitch(p) * D, c = t > 0 ? this.heel : this.ball, s = Math.sin(t), k = Math.cos(t); return [c[0] - (c[0] * k - c[1] * s), -(c[0] * s + c[1] * k)]; }
  plan(g) {
    const N = 200, hw = (this.J.thigh_l[0] - this.J.thigh_r[0]) / 2, fk = p => { const h = g.hip(p) * D, k = h - g.knee(p) * D; return [(g.spring ? hw * Math.sin(g.yaw * D * Math.cos(TAU * p)) : 0) + this.La * Math.sin(h) + this.Lb * Math.sin(k), this.hipY(g, p) - this.La * Math.cos(h) - this.Lb * Math.cos(k)]; };
    let sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0; for (let i = 0; i <= N; i++) { const p = i / N * g.stance, y = fk(p)[0] - this.planted(g, p)[0]; sx += p; sy += y; sxx += p * p; sxy += p * y; n++; }
    let b = (n * sxy - sx * sy) / (n * sxx - sx * sx), a = (sy - b * sx) / n;
    if (g.push) {   // land where the leg curve puts the foot, leave the ground with the knee bent by "push" degrees: that fixes the speed
      const e = g.stance, L = Math.sqrt(this.La ** 2 + this.Lb ** 2 + 2 * this.La * this.Lb * Math.cos(g.push * D)), pl = this.planted(g, e), z = -Math.sqrt(L * L - (this.hipY(g, e) - pl[1]) ** 2) + hw * Math.sin(g.yaw * D * Math.cos(TAU * e)); a = fk(0)[0] - this.planted(g, 0)[0]; b = (z - pl[0] - a) / e;
    }
    g.speed = -b / g.time;
    const on = p => { const q_ = this.planted(g, p); return [a + b * p + q_[0], q_[1]]; }, off = p => V.sub([...on(p), 0], [...fk(p), 0]), o1 = off(g.stance), o0 = off(0), e = 1e-3, v1 = V.mul(V.sub(o1, off(g.stance - e)), (g.leave || .2) / e), v0 = V.sub(off(e), o0).map((x, i) => x * [.2, .08][i] / e), W = 1 - g.stance;
    g.path = Array.from({ length: N }, (_, i) => { const p = i / N; if (p <= g.stance) return on(p); const t = (p - g.stance) / W, t2 = t * t, t3 = t2 * t, f = fk(p), r = [0, 1].map(c => f[c] + (2 * t3 - 3 * t2 + 1) * o1[c] + (t3 - 2 * t2 + t) * W * v1[c] + (3 * t2 - 2 * t3) * o0[c] + (t3 - t2) * W * v0[c]);
      const low = (q_, p) => { const th = g.pitch(p) * D, s = Math.sin(th), k = Math.cos(th); return q_[1] + Math.min(this.heel[0] * s + this.heel[1] * k, this.ball[0] * s + this.ball[1] * k, .152 * s + this.ball[1] * k); };
      const sole = low(r, p), from = low(on(g.stance), g.stance), u = Math.min(1, t / .3), need = Math.min(from, .014) + (.014 - Math.min(from, .014)) * u * u * (3 - 2 * u), fall = Math.min(1, (1 - t) * 6); if (sole < need * fall) r[1] += need * fall - sole; return r; });
    g.at = p => { const x = ((p % 1) + 1) % 1 * N, i = Math.floor(x), t = x - i, A = g.path[(i + N - 1) % N], B = g.path[i % N], C = g.path[(i + 1) % N], E = g.path[(i + 2) % N]; return [0, 1].map(c => B[c] + .5 * t * (C[c] - A[c] + t * (2 * A[c] - 5 * B[c] + 4 * C[c] - E[c] + t * (3 * (B[c] - C[c]) + E[c] - A[c])))); };
  }
  // world rotation of every bone, plus the pelvis position
  stride(name, p) {
    const g = GAITS[name], J = this.J, c = Math.cos(TAU * p), s = Math.sin(TAU * p), Q = {}, mid = J.pelvis[0];
    Q.pelvis = q(ry(g.yaw * D * c), rz(-g.list * D * Math.sin(TAU * (p + .04))), rx(g.tilt * D)); const twist = -g.chest * c;
    Q.spine = slerp(Q.pelvis, q(ry(twist * D), rx(g.lean * D)), .4); Q.chest = q(ry(twist * D), rz(.8 * D * s), rx(g.lean * D)); Q.neck = q(ry(twist * .4 * D), rx(g.lean * .7 * D)); Q.head = q(ry(twist * .06 * D), rx((g.lean * .25 + 1.2 * Math.cos(2 * TAU * (p - g.low))) * D));
    const hipMid = V.mul(V.add(J.thigh_l, J.thigh_r), .5), want = [mid - g.sway * s, this.hipY(g, p), hipMid[2]], pos = V.sub(want, rot(Q.pelvis, V.sub(hipMid, J.pelvis)));
    for (const [k, sg, ph] of [['r', -1, p], ['l', 1, p + .5]]) {
      const H = V.add(pos, rot(Q.pelvis, V.sub(J['thigh_' + k], J.pelvis))), a = g.at(ph), u = (((ph % 1) + 1) % 1 - g.stance) / (1 - g.stance), wd = g.wide && u > 0 ? g.width + (g.wide - g.width) * Math.sin(Math.PI * u) ** 2 : g.width, x = mid + (J['foot_' + k][0] - mid) * wd; this.leg(Q, k, sg, H, [x, a[1], hipMid[2] + a[0]], g.pitch(ph), 5, g.toe && Math.min(g.toe, Math.max(0, -g.pitch(ph))) * (u < 0 ? 1 : Math.max(0, 1 - u / .12) ** 2));
      const swing = g.shoulder ? g.shoulder(ph) : g.armMid + g.arm * c * sg, flex = g.elbowAt ? g.elbowAt(ph) : g.elbow + g.elbowSwing * c * sg;   // each arm goes with the opposite leg
      const inward = g.shoulder ? g.inward * (.62 + .38 * Math.max(-1, Math.min(1, (swing + 10) / 34))) : g.inward;
      Q['clav_' + k] = q(Q.chest, ry(-sg * swing * .08 * D * sg)); Q['uparm_' + k] = q(Q.chest, rx(-swing * D), rz(-sg * (name === 'run' ? -5 : 4) * D), ry(-sg * inward * .5 * D)); Q['forearm_' + k] = q(Q['uparm_' + k], ry(-sg * inward * .7 * D), rx(-flex * D)); Q['hand_' + k] = q(Q['forearm_' + k], rx(-6 * D));
    }
    return { Q: this.fingers(Q, g.fist || .12), pos };
  }
  // relaxed fist: 0 is the open hand of the scan
  fingers(Q, f) { for (const [k, sg] of [['l', 1], ['r', -1]]) { Q['fin1_' + k] = q(Q['hand_' + k], rz(-sg * 38 * f * D)); Q['fin2_' + k] = q(Q['fin1_' + k], rz(-sg * 72 * f * D)); Q['fin3_' + k] = q(Q['fin2_' + k], rz(-sg * 48 * f * D)); Q['thumb_' + k] = q(Q['hand_' + k], rx(12 * f * D), rz(sg * 16 * f * D)); } return Q; }
  leg(Q, k, sg, H, A, pitch, out, bend) {
    const J = this.J, d = V.sub(A, H), max = (this.La + this.Lb) * .9985, L = Math.min(V.len(d), max), n = V.norm(d); if (V.len(d) > max) this.over = Math.max(this.over || 0, V.len(d) - max);
    const f = [Math.sin(sg * out * D), 0, Math.cos(sg * out * D)], pole = V.norm(V.sub(f, V.mul(n, V.dot(f, n)))), ca = (this.La ** 2 + L * L - this.Lb ** 2) / (2 * this.La * L), h = Math.sqrt(Math.max(0, 1 - ca * ca)), K = V.add(H, V.add(V.mul(n, this.La * ca), V.mul(pole, this.La * h))), side = V.norm(V.cross(pole, n)), sd = V.dot(side, [1, 0, 0]) < 0 ? V.mul(side, -1) : side;
    Q['thigh_' + k] = frameQ(V.sub(J['shank_' + k], J['thigh_' + k]), [1, 0, 0], V.sub(K, H), sd); Q['shank_' + k] = frameQ(V.sub(J['foot_' + k], J['shank_' + k]), [1, 0, 0], V.sub(V.add(H, V.mul(n, L)), K), sd);
    const F = q(ry(sg * out * .6 * D), rx(-pitch * D)); Q['foot_' + k] = F; Q['toe_' + k] = bend !== undefined ? q(F, rx(-bend * D)) : pitch < 0 ? q(F, rx(-Math.min(38, -pitch * .75 * (this.bend ?? 1)) * D)) : F;
  }
  stand(t) {
    const J = this.J, Q = {}, b = Math.sin(t * 1.5), w = Math.sin(t * .42), hipMid = V.mul(V.add(J.thigh_l, J.thigh_r), .5), id = [0, 0, 0, 1];
    Q.pelvis = rz(w * .7 * D); Q.spine = rz(-w * .4 * D); Q.chest = q(rz(-w * .5 * D), rx(-.5 * b * D)); Q.neck = q(ry(w * 1.5 * D), rx(.3 * b * D)); Q.head = q(ry(Math.sin(t * .31) * 4 * D), rx(.8 * Math.sin(t * .5) * D));
    const pos = V.sub([hipMid[0] + w * .008, J.thigh_l[1] - .004, hipMid[2]], rot(Q.pelvis, V.sub(hipMid, J.pelvis)));
    for (const [k, sg] of [['l', 1], ['r', -1]]) { this.leg(Q, k, sg, V.add(pos, rot(Q.pelvis, V.sub(J['thigh_' + k], J.pelvis))), J['foot_' + k], 0, 0); Q['foot_' + k] = Q['toe_' + k] = id; Q['clav_' + k] = q(Q.chest, rz(sg * .5 * b * D)); Q['uparm_' + k] = q(Q.chest, rz(-sg * (3.5 - .4 * b) * D), rx(-2 * D)); Q['forearm_' + k] = q(Q['uparm_' + k], rx(-7 * D)); Q['hand_' + k] = Q['forearm_' + k]; }
    return { Q: this.fingers(Q, 0), pos };
  }
  blend(a, b, t) { if (t <= 0) return a; if (t >= 1) return b; const Q = {}; for (const n of this.names) Q[n] = slerp(a.Q[n], b.Q[n], t); return { Q, pos: V.add(V.mul(a.pos, 1 - t), V.mul(b.pos, t)) }; }
  // joint positions, then one 4x4 matrix a bone, written into out
  solve(pose, out) {
    const X = { pelvis: pose.pos }, J = this.J; for (const n of this.names) { const p = this.P[n]; if (p) X[n] = V.add(X[p], rot(pose.Q[p], V.sub(J[n], J[p]))); }
    this.names.forEach((n, i) => { const Q = pose.Q[n], x = rot(Q, [1, 0, 0]), y = rot(Q, [0, 1, 0]), z = rot(Q, [0, 0, 1]), t = V.sub(X[n], rot(Q, J[n])), m = out[i]; m.set([...x, 0, ...y, 0, ...z, 0, ...t, 1]); }); return X;
  }
}

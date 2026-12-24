// Rigid-body solver written for this game: capsules + boxes, ball joints with soft motors and limits,
// soft contacts, sub-stepped sequential impulses. No rendering code in here, so it runs headless in Node.
import { V, Q, qrot, qinv, qmul, qlog, clamp } from './math.js';

let nextId = 1;

export class Body {
  constructor({ mass = 1, inertia = null, pos = V(), quat = Q(), gravity = 1, linDamp = 0.05, angDamp = 0.15, restitution = 0, friction = 0.7 } = {}) {
    this.id = nextId++;
    this.mass = mass;
    this.im = mass > 0 ? 1 / mass : 0;
    const I = inertia || V(1, 1, 1);
    this.ii = mass > 0 ? V(1 / I.x, 1 / I.y, 1 / I.z) : V(0, 0, 0);
    this.p = V(pos.x, pos.y, pos.z); this.q = Q(quat.x, quat.y, quat.z, quat.w);
    this.pp = V(pos.x, pos.y, pos.z); this.pq = Q(quat.x, quat.y, quat.z, quat.w); // previous, for interpolation
    this.v = V(); this.w = V();
    this.a00 = this.a01 = this.a02 = this.a11 = this.a12 = this.a22 = 0; // world inverse inertia
    this.gravity = gravity; this.linDamp = linDamp; this.angDamp = angDamp;
    this.restitution = restitution; this.friction = friction;
    this.colliders = []; this.radius = 0;
    this.owner = null; this.part = ''; this.kind = '';
    this.heldBy = null;
    this.ground = 0;      // seconds since last touching static scenery (0 = touching now)
    this.groundY = 0;
    this.active = true; this.canSleep = false; this.asleep = false; this.sleepT = 0;
    // declared up front so every body has the same shape (keeps the solver's property access fast)
    this.home = null; this.type = ''; this.mat = ''; this.hard = 1; this.weapon = null; this.grip = null; this.flip = false; this.breaks = 0; this.broken = false;
    this.spawn = null; this.len = 0; this.freeT = -9; this.lastHolder = null; this.thrownBy = null; this.thrownT = -9; this.view = null;
    this.updateInertia();
  }
  capsule(a, b, r, tag) { this.colliders.push({ t: 0, a, b, r, wa: V(), wb: V(), tag }); this._r(Math.max(Math.hypot(a.x, a.y, a.z), Math.hypot(b.x, b.y, b.z)) + r); return this; }
  sphere(c, r, tag) { return this.capsule(c, c, r, tag); }
  box(h, tag) { this.colliders.push({ t: 1, h, tag }); this._r(Math.hypot(h.x, h.y, h.z)); return this; }
  _r(r) { this.radius = Math.max(this.radius, r); }
  updateInertia() {
    const { x, y, z, w } = this.q, i = this.ii;
    const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w);
    const m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w);
    const m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y);
    this.a00 = m00 * m00 * i.x + m01 * m01 * i.y + m02 * m02 * i.z;
    this.a01 = m00 * m10 * i.x + m01 * m11 * i.y + m02 * m12 * i.z;
    this.a02 = m00 * m20 * i.x + m01 * m21 * i.y + m02 * m22 * i.z;
    this.a11 = m10 * m10 * i.x + m11 * m11 * i.y + m12 * m12 * i.z;
    this.a12 = m10 * m20 * i.x + m11 * m21 * i.y + m12 * m22 * i.z;
    this.a22 = m20 * m20 * i.x + m21 * m21 * i.y + m22 * m22 * i.z;
  }
  world(l) { const r = qrot(this.q, l); return V(r.x + this.p.x, r.y + this.p.y, r.z + this.p.z); }
  local(p) { return qrot(qinv(this.q), V(p.x - this.p.x, p.y - this.p.y, p.z - this.p.z)); }
  velAt(p) {
    const rx = p.x - this.p.x, ry = p.y - this.p.y, rz = p.z - this.p.z, w = this.w, v = this.v;
    return V(v.x + w.y * rz - w.z * ry, v.y + w.z * rx - w.x * rz, v.z + w.x * ry - w.y * rx);
  }
  wake() { this.asleep = false; this.sleepT = 0; }
  impulse(J, p) { // p in world space
    this.wake();
    this.v.x += J.x * this.im; this.v.y += J.y * this.im; this.v.z += J.z * this.im;
    if (p) { const rx = p.x - this.p.x, ry = p.y - this.p.y, rz = p.z - this.p.z; this.angImpulse(ry * J.z - rz * J.y, rz * J.x - rx * J.z, rx * J.y - ry * J.x); }
  }
  angImpulse(x, y, z) {
    this.w.x += this.a00 * x + this.a01 * y + this.a02 * z;
    this.w.y += this.a01 * x + this.a11 * y + this.a12 * z;
    this.w.z += this.a02 * x + this.a12 * y + this.a22 * z;
  }
  teleport(p, q) { Object.assign(this.p, p); Object.assign(this.pp, p); if (q) { Object.assign(this.q, q); Object.assign(this.pq, q); } this.v = V(); this.w = V(); this.wake(); this.updateInertia(); }
}

// Inverse of a symmetric 3x3, written into o.k00.. fields.
function invSym(o, a, b, c, d, e, f) {
  const c00 = d * f - e * e, c01 = c * e - b * f, c02 = b * e - c * d;
  const det = a * c00 + b * c01 + c * c02, s = det ? 1 / det : 0;
  o.k00 = c00 * s; o.k01 = c01 * s; o.k02 = c02 * s;
  o.k11 = (a * f - c * c) * s; o.k12 = (b * c - a * e) * s; o.k22 = (a * d - b * b) * s;
}

const sym = () => ({ k00: 0, k01: 0, k02: 0, k11: 0, k12: 0, k22: 0 });
const HZ = 60, ZETA = 3;

export class Joint {
  // la / lb: anchors in body space. motor: {k,d,max,target:Q}; limits: {rest:Q, lo:V, hi:V, k, d}
  constructor(a, b, la, lb, o = {}) {
    this.a = a; this.b = b; this.la = la; this.lb = lb;
    this.maxForce = o.maxForce || Infinity;
    this.k = o.k || 0; this.d = o.d || 0; this.max = o.max ?? Infinity; this.target = o.target || Q();
    this.scale = 1;           // muscle tone: scales stiffness and torque ceiling
    this.passive = o.passive ?? 0.3; // damping left when limp
    this.lim = o.limits || null;
    this.point = o.point !== false;
    this.jx = this.jy = this.jz = 0; this.tx = this.ty = this.tz = 0;
    this.l = [0, 0, 0];
    this.M = sym(); this.K = sym(); this.lk = [0, 0, 0]; this.lb_ = [0, 0, 0]; this.ls = [0, 0, 0]; this.lax = [V(), V(), V()];
    this.force = 0; this.enabled = true;
  }
  prepare(h) {
    const { a, b, la, lb } = this;
    if (this.point) {
      const ra = this.ra = qrot(a.q, la), rb = this.rb = qrot(b.q, lb), m = a.im + b.im;
      // K = m*I + skew(ra) Ia^-1 skew(ra)^T + ...
      let k00 = m, k01 = 0, k02 = 0, k11 = m, k12 = 0, k22 = m;
      for (let n = 0; n < 2; n++) {
        const B = n ? b : a, r = n ? rb : ra; if (!B.im) continue;
        const { a00, a01, a02, a11, a12, a22 } = B, { x, y, z } = r;
        const p00 = a01 * z - a02 * y, p01 = a02 * x - a00 * z, p02 = a00 * y - a01 * x;
        const p10 = a11 * z - a12 * y, p11 = a12 * x - a01 * z, p12 = a01 * y - a11 * x;
        const p20 = a12 * z - a22 * y, p21 = a22 * x - a02 * z, p22 = a02 * y - a12 * x;
        k00 += z * p10 - y * p20; k01 += z * p11 - y * p21; k02 += z * p12 - y * p22;
        k11 += x * p21 - z * p01; k12 += x * p22 - z * p02; k22 += y * p02 - x * p12;
      }
      invSym(this.K, k00, k01, k02, k11, k12, k22);
      const o = 2 * Math.PI * HZ, a1 = 2 * ZETA + h * o, a2 = h * o * a1, a3 = 1 / (1 + a2), br = o / a1;
      this.ms = a2 * a3; this.is = a3;
      this.cx = (b.p.x + rb.x - a.p.x - ra.x) * br; this.cy = (b.p.y + rb.y - a.p.y - ra.y) * br; this.cz = (b.p.z + rb.z - a.p.z - ra.z) * br;
    }
    const s = this.scale, k = this.k * s, d = Math.max(this.d * s, this.passive);
    const m00 = a.a00 + b.a00, m01 = a.a01 + b.a01, m02 = a.a02 + b.a02, m11 = a.a11 + b.a11, m12 = a.a12 + b.a12, m22 = a.a22 + b.a22;
    if (d > 0 || k > 0) {
      const g = 1 / (h * (d + h * k)), beta = k / (d + h * k); this.g = g;
      invSym(this.M, m00 + g, m01, m02, m11 + g, m12, m22 + g);
      if (k > 0) {
        const e = qlog(qmul(qmul(a.q, this.target), qinv(b.q))); // rotation still needed on b, world space
        this.ex = -e.x * beta; this.ey = -e.y * beta; this.ez = -e.z * beta;
      } else this.ex = this.ey = this.ez = 0;
      this.tmax = Math.max(this.max * s, this.passive * 25) * h;
    } else this.g = 0;
    const L = this.lim;
    if (L) {
      const r = qlog(qmul(qmul(qinv(a.q), b.q), qinv(L.rest)));
      const bg = 1 / (h * (L.d + h * L.k)), bb = L.k / (L.d + h * L.k); this.lg = bg;
      for (let i = 0; i < 3; i++) {
        const x = i === 0 ? r.x : i === 1 ? r.y : r.z, lo = i === 0 ? L.lo.x : i === 1 ? L.lo.y : L.lo.z, hi = i === 0 ? L.hi.x : i === 1 ? L.hi.y : L.hi.z;
        const c = x < lo ? x - lo : x > hi ? x - hi : 0;
        this.ls[i] = c < 0 ? -1 : c > 0 ? 1 : 0;
        if (!c) { this.l[i] = 0; continue; }
        const n = qrot(a.q, V(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0)); this.lax[i] = n;
        const K = n.x * (m00 * n.x + m01 * n.y + m02 * n.z) + n.y * (m01 * n.x + m11 * n.y + m12 * n.z) + n.z * (m02 * n.x + m12 * n.y + m22 * n.z);
        this.lk[i] = 1 / (K + bg); this.lb_[i] = clamp(c * bb, -12, 12);
      }
    }
  }
  _ang(x, y, z) { // equal and opposite angular impulse
    const { a, b } = this;
    b.angImpulse(x, y, z); a.angImpulse(-x, -y, -z);
  }
  _lin(x, y, z) {
    const { a, b, ra, rb } = this;
    a.v.x -= x * a.im; a.v.y -= y * a.im; a.v.z -= z * a.im;
    a.angImpulse(-(ra.y * z - ra.z * y), -(ra.z * x - ra.x * z), -(ra.x * y - ra.y * x));
    b.v.x += x * b.im; b.v.y += y * b.im; b.v.z += z * b.im;
    b.angImpulse(rb.y * z - rb.z * y, rb.z * x - rb.x * z, rb.x * y - rb.y * x);
  }
  warm() {
    if (this.g) this._ang(this.tx, this.ty, this.tz);
    if (this.lim) for (let i = 0; i < 3; i++) if (this.l[i]) { const n = this.lax[i], l = this.l[i]; this._ang(n.x * l, n.y * l, n.z * l); }
    if (this.point) this._lin(this.jx, this.jy, this.jz);
  }
  solve(relax) {
    const { a, b } = this;
    if (this.g && !relax) {
      const cx = b.w.x - a.w.x + this.ex + this.g * this.tx, cy = b.w.y - a.w.y + this.ey + this.g * this.ty, cz = b.w.z - a.w.z + this.ez + this.g * this.tz;
      const M = this.M, ox = this.tx, oy = this.ty, oz = this.tz;
      let x = ox - (M.k00 * cx + M.k01 * cy + M.k02 * cz), y = oy - (M.k01 * cx + M.k11 * cy + M.k12 * cz), z = oz - (M.k02 * cx + M.k12 * cy + M.k22 * cz);
      const l = Math.sqrt(x * x + y * y + z * z);
      if (l > this.tmax) { const s = this.tmax / l; x *= s; y *= s; z *= s; }
      this.tx = x; this.ty = y; this.tz = z; this._ang(x - ox, y - oy, z - oz);
    }
    if (this.lim) for (let i = 0; i < 3; i++) if (this.ls[i]) {
      const n = this.lax[i], c = n.x * (b.w.x - a.w.x) + n.y * (b.w.y - a.w.y) + n.z * (b.w.z - a.w.z), o = this.l[i];
      let l = o - this.lk[i] * (c + (relax ? 0 : this.lb_[i]) + this.lg * o);
      l = this.ls[i] < 0 ? Math.max(l, 0) : Math.min(l, 0);
      this.l[i] = l; const dl = l - o; this._ang(n.x * dl, n.y * dl, n.z * dl);
    }
    if (this.point) {
      const { ra, rb, K } = this;
      let cx = b.v.x + b.w.y * rb.z - b.w.z * rb.y - a.v.x - a.w.y * ra.z + a.w.z * ra.y;
      let cy = b.v.y + b.w.z * rb.x - b.w.x * rb.z - a.v.y - a.w.z * ra.x + a.w.x * ra.z;
      let cz = b.v.z + b.w.x * rb.y - b.w.y * rb.x - a.v.z - a.w.x * ra.y + a.w.y * ra.x;
      let ms = 1, is = 0; if (!relax) { cx += this.cx; cy += this.cy; cz += this.cz; ms = this.ms; is = this.is; }
      const ox = this.jx, oy = this.jy, oz = this.jz;
      let x = ox - ms * (K.k00 * cx + K.k01 * cy + K.k02 * cz) - is * ox, y = oy - ms * (K.k01 * cx + K.k11 * cy + K.k12 * cz) - is * oy, z = oz - ms * (K.k02 * cx + K.k12 * cy + K.k22 * cz) - is * oz;
      const mf = this.maxForce * this.h, l = Math.sqrt(x * x + y * y + z * z);
      if (l > mf) { const s = mf / l; x *= s; y *= s; z *= s; }
      this.jx = x; this.jy = y; this.jz = z; this._lin(x - ox, y - oy, z - oz);
    }
  }
  reset() { this.jx = this.jy = this.jz = this.tx = this.ty = this.tz = 0; this.l[0] = this.l[1] = this.l[2] = 0; }
}

// Pulls a body's centre of mass towards a world target (the "puppet string" / IK assist).
export class LinDrive {
  constructor(b, o = {}) {
    this.b = b; this.t = V(); this.tv = V(); this.k = V(); this.d = V(); this.max = V(); this.minY = -Infinity;
    this.j = V(); this.enabled = false; this.react = null; Object.assign(this, o);
  }
  prepare(h) {
    this.h = h; const b = this.b;
    for (const c of ['x', 'y', 'z']) {
      const k = this.k[c], d = this.d[c], den = h * (d + h * k); const o = this['_' + c] || (this['_' + c] = {});
      if (den <= 0) { o.g = 0; this.j[c] = 0; continue; }
      o.g = 1 / den; o.b = (b.p[c] - this.t[c]) * k / (d + h * k); o.m = 1 / (b.im + o.g); o.x = this.max[c] * h;
    }
  }
  warm() { for (const c of ['x', 'y', 'z']) this._ap(c, this.j[c]); }
  _ap(c, l) {
    this.b.v[c] += l * this.b.im;
    if (this.react) this.react.v[c] -= l * this.react.im * this.reactScale;
  }
  solve(relax) {
    if (relax) return; const b = this.b;
    for (const c of ['x', 'y', 'z']) {
      const o = this['_' + c]; if (!o.g) continue;
      const old = this.j[c]; let l = old - o.m * (b.v[c] - this.tv[c] + o.b + o.g * old);
      l = clamp(l, c === 'y' ? Math.max(-o.x, this.minY * this.h) : -o.x, o.x);
      this.j[c] = l; this._ap(c, l - old);
    }
  }
  reset() { this.j = V(); }
}

// Pulls a body's orientation towards a world orientation, with a torque ceiling.
export class AngDrive {
  constructor(b, k, d, max) { this.b = b; this.k = k; this.d = d; this.max = max; this.t = Q(); this.scale = 1; this.tx = this.ty = this.tz = 0; this.M = sym(); this.enabled = true; }
  prepare(h) {
    const b = this.b, s = this.scale, k = this.k * s, d = this.d * s;
    if (d <= 0) { this.g = 0; this.tx = this.ty = this.tz = 0; return; }
    const g = this.g = 1 / (h * (d + h * k)), be = k / (d + h * k), e = qlog(qmul(this.t, qinv(b.q)));
    this.ex = -e.x * be; this.ey = -e.y * be; this.ez = -e.z * be; this.tm = this.max * s * h;
    invSym(this.M, b.a00 + g, b.a01, b.a02, b.a11 + g, b.a12, b.a22 + g);
  }
  warm() { if (this.g) this.b.angImpulse(this.tx, this.ty, this.tz); }
  solve(relax) {
    if (relax || !this.g) return; const b = this.b, M = this.M, ox = this.tx, oy = this.ty, oz = this.tz;
    const cx = b.w.x + this.ex + this.g * ox, cy = b.w.y + this.ey + this.g * oy, cz = b.w.z + this.ez + this.g * oz;
    let x = ox - (M.k00 * cx + M.k01 * cy + M.k02 * cz), y = oy - (M.k01 * cx + M.k11 * cy + M.k12 * cz), z = oz - (M.k02 * cx + M.k12 * cy + M.k22 * cz);
    const l = Math.sqrt(x * x + y * y + z * z); if (l > this.tm) { const s = this.tm / l; x *= s; y *= s; z *= s; }
    this.tx = x; this.ty = y; this.tz = z; b.angImpulse(x - ox, y - oy, z - oz);
  }
  reset() { this.tx = this.ty = this.tz = 0; }
}

class Contact {
  set(a, b, nx, ny, nz, px, py, pz, sep, key) {
    this.a = a; this.b = b; this.n = V(nx, ny, nz); this.key = key;
    this.ra = V(px - a.p.x, py - a.p.y, pz - a.p.z); this.rb = V(px - b.p.x, py - b.p.y, pz - b.p.z);
    this.pt = V(px, py, pz);
    this.base = sep; this.sep = sep; this.jn = 0; this.jt = 0; this.ju = 0; this.maxJ = 0;
    this.mu = Math.sqrt(a.friction * b.friction); this.e = Math.max(a.restitution, b.restitution);
    // tangents
    const t = Math.abs(nx) > 0.7 ? V(ny, -nx, 0) : V(0, nz, -ny), l = Math.hypot(t.x, t.y, t.z);
    this.t = V(t.x / l, t.y / l, t.z / l);
    this.u = V(ny * this.t.z - nz * this.t.y, nz * this.t.x - nx * this.t.z, nx * this.t.y - ny * this.t.x);
    this.mn = this._em(this.n); this.mt = this._em(this.t); this.mu2 = this._em(this.u);
    this.vn0 = this._rel(this.n);
    this.apx = a.p.x; this.apy = a.p.y; this.apz = a.p.z; this.bpx = b.p.x; this.bpy = b.p.y; this.bpz = b.p.z;
    return this;
  }
  _em(n) { return 1 / (this.a.im + this.b.im + this._ea(this.a, this.ra, n) + this._ea(this.b, this.rb, n)); }
  _ea(B, r, n) {
    if (!B.im) return 0;
    const x = r.y * n.z - r.z * n.y, y = r.z * n.x - r.x * n.z, z = r.x * n.y - r.y * n.x;
    return x * (B.a00 * x + B.a01 * y + B.a02 * z) + y * (B.a01 * x + B.a11 * y + B.a12 * z) + z * (B.a02 * x + B.a12 * y + B.a22 * z);
  }
  _rel(n) {
    const { a, b, ra, rb } = this;
    return n.x * (b.v.x + b.w.y * rb.z - b.w.z * rb.y - a.v.x - a.w.y * ra.z + a.w.z * ra.y)
      + n.y * (b.v.y + b.w.z * rb.x - b.w.x * rb.z - a.v.y - a.w.z * ra.x + a.w.x * ra.z)
      + n.z * (b.v.z + b.w.x * rb.y - b.w.y * rb.x - a.v.z - a.w.x * ra.y + a.w.y * ra.x);
  }
  _ap(n, l) {
    const { a, b, ra, rb } = this, x = n.x * l, y = n.y * l, z = n.z * l;
    if (a.im) { a.v.x -= x * a.im; a.v.y -= y * a.im; a.v.z -= z * a.im; a.angImpulse(-(ra.y * z - ra.z * y), -(ra.z * x - ra.x * z), -(ra.x * y - ra.y * x)); }
    if (b.im) { b.v.x += x * b.im; b.v.y += y * b.im; b.v.z += z * b.im; b.angImpulse(rb.y * z - rb.z * y, rb.z * x - rb.x * z, rb.x * y - rb.y * x); }
  }
  prepare() {
    const { a, b, n } = this;
    this.sep = this.base + n.x * ((b.p.x - this.bpx) - (a.p.x - this.apx)) + n.y * ((b.p.y - this.bpy) - (a.p.y - this.apy)) + n.z * ((b.p.z - this.bpz) - (a.p.z - this.apz));
  }
  warm() { this._ap(this.n, this.jn); this._ap(this.t, this.jt); this._ap(this.u, this.ju); }
  solve(relax, h) {
    const s = this.sep; let bias = 0, ms = 1, is = 0;
    if (s > 0) bias = s / h;
    else if (!relax) { bias = Math.max(CBR * (s + 0.002 > 0 ? 0 : s + 0.002), -3); ms = CMS; is = CIS; }
    const o = this.jn, l = Math.max(0, o - this.mn * ms * (this._rel(this.n) + bias) - is * o);
    this.jn = l; if (l > this.maxJ) this.maxJ = l; if (l !== o) this._ap(this.n, l - o);
    const m = this.mu * this.jn;
    let ot = this.jt, lt = clamp(ot - this.mt * this._rel(this.t), -m, m); this.jt = lt; if (lt !== ot) this._ap(this.t, lt - ot);
    ot = this.ju; lt = clamp(ot - this.mu2 * this._rel(this.u), -m, m); this.ju = lt; if (lt !== ot) this._ap(this.u, lt - ot);
  }
}
let CBR = 0, CMS = 1, CIS = 0;

export class World {
  constructor() {
    this.bodies = []; this.statics = []; this.joints = []; this.drives = []; this.contacts = []; this.nc = 0;
    this.g = -9.81; this.groundBody = new Body({ mass: 0, friction: 0.9 }); this.groundBody.kind = 'ground';
    this.old = new Map(); this.sub = 4; this.filter = null; this.onContact = null;
  }
  addBody(b) { (b.im ? this.bodies : this.statics).push(b); if (!b.im) this._sync(b); return b; }
  addJoint(j) { this.joints.push(j); return j; }
  addDrive(d) { this.drives.push(d); return d; }
  remove(list, x) { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); }
  _sync(b) {
    for (const c of b.colliders) if (c.t === 0) { c.wa = b.world(c.a); c.wb = c.a === c.b ? c.wa : b.world(c.b); }
  }
  _add(a, b, nx, ny, nz, px, py, pz, sep, f) {
    const key = (a.id * 2048 + b.id) * 32 + f;
    const c = (this.contacts[this.nc] || (this.contacts[this.nc] = new Contact())).set(a, b, nx, ny, nz, px, py, pz, sep, key);
    const o = this.old.get(key); if (o) { c.jn = o[0]; c.jt = o[1]; c.ju = o[2]; }
    c.fresh = !o; this.nc++;
    return c;
  }
  // sphere (p, r) of body b against box collider of body a
  _sphereBox(a, h, b, p, r, m, f) {
    const l = a.local(p); const cx = clamp(l.x, -h.x, h.x), cy = clamp(l.y, -h.y, h.y), cz = clamp(l.z, -h.z, h.z);
    let nx = l.x - cx, ny = l.y - cy, nz = l.z - cz, d = Math.sqrt(nx * nx + ny * ny + nz * nz), sep;
    if (d > 1e-6) { sep = d - r; if (sep > m) return; nx /= d; ny /= d; nz /= d; } else {
      const ex = h.x - Math.abs(l.x), ey = h.y - Math.abs(l.y), ez = h.z - Math.abs(l.z); nx = ny = nz = 0;
      if (ex < ey && ex < ez) nx = Math.sign(l.x) || 1; else if (ey < ez) ny = Math.sign(l.y) || 1; else nz = Math.sign(l.z) || 1;
      sep = -Math.min(ex, ey, ez) - r;
    }
    const n = qrot(a.q, V(nx, ny, nz)), s = r + sep / 2;
    this._add(a, b, n.x, n.y, n.z, p.x - n.x * s, p.y - n.y * s, p.z - n.z * s, sep, f);
  }
  _capBox(a, h, b, c, m, f) {
    this._sphereBox(a, h, b, c.wa, c.r, m, f);
    if (c.wa === c.wb) return;
    this._sphereBox(a, h, b, c.wb, c.r, m, f + 1);
    // closest interior point by alternating projection
    const A = a.local(c.wa), B = a.local(c.wb), dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, L = dx * dx + dy * dy + dz * dz; let t = 0.5;
    for (let i = 0; i < 6; i++) {
      const x = clamp(A.x + dx * t, -h.x, h.x), y = clamp(A.y + dy * t, -h.y, h.y), z = clamp(A.z + dz * t, -h.z, h.z);
      t = clamp(((x - A.x) * dx + (y - A.y) * dy + (z - A.z) * dz) / L, 0, 1);
    }
    if (t > 0.08 && t < 0.92) this._sphereBox(a, h, b, V(c.wa.x + (c.wb.x - c.wa.x) * t, c.wa.y + (c.wb.y - c.wa.y) * t, c.wa.z + (c.wb.z - c.wa.z) * t), c.r, m, f + 2);
  }
  _capCap(a, ca, b, cb, m, f) {
    const p1 = ca.wa, q1 = ca.wb, p2 = cb.wa, q2 = cb.wb;
    const ux = q1.x - p1.x, uy = q1.y - p1.y, uz = q1.z - p1.z, vx = q2.x - p2.x, vy = q2.y - p2.y, vz = q2.z - p2.z, rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z;
    const A = ux * ux + uy * uy + uz * uz, E = vx * vx + vy * vy + vz * vz, F = vx * rx + vy * ry + vz * rz; let s = 0, t = 0;
    if (A < 1e-9 && E < 1e-9) { /* two spheres */ } else if (A < 1e-9) t = clamp(F / E, 0, 1);
    else {
      const C = ux * rx + uy * ry + uz * rz;
      if (E < 1e-9) s = clamp(-C / A, 0, 1);
      else {
        const B = ux * vx + uy * vy + uz * vz, D = A * E - B * B; s = D > 1e-9 ? clamp((B * F - C * E) / D, 0, 1) : 0.5; t = (B * s + F) / E;
        if (t < 0) { t = 0; s = clamp(-C / A, 0, 1); } else if (t > 1) { t = 1; s = clamp((B - C) / A, 0, 1); }
      }
    }
    const ax = p1.x + ux * s, ay = p1.y + uy * s, az = p1.z + uz * s; let nx = p2.x + vx * t - ax, ny = p2.y + vy * t - ay, nz = p2.z + vz * t - az;
    let d = Math.sqrt(nx * nx + ny * ny + nz * nz); const sep = d - ca.r - cb.r; if (sep > m) return;
    if (d < 1e-6) { nx = 0; ny = 1; nz = 0; d = 1; } nx /= d; ny /= d; nz /= d; const k = ca.r + sep / 2;
    this._add(a, b, nx, ny, nz, ax + nx * k, ay + ny * k, az + nz * k, sep, f);
  }
  _pair(a, b, m) { // a, b any bodies with colliders
    let f = 0;
    for (const ca of a.colliders) for (const cb of b.colliders) {
      if (ca.t === 0 && cb.t === 0) this._capCap(a, ca, b, cb, m, f);
      else if (ca.t === 1 && cb.t === 0) this._capBox(a, ca.h, b, cb, m, f);
      else if (ca.t === 0 && cb.t === 1) this._capBox(b, cb.h, a, ca, m, f);
      else { this._boxBox(a, ca.h, b, cb.h, m, f); this._boxBox(b, cb.h, a, ca.h, m, f + 8); f += 13; }
      f = (f + 3) % 28;
    }
  }
  _boxBox(a, ha, b, hb, m, f) { // corners of b against a
    for (let i = 0; i < 8; i++) this._sphereBox(a, ha, b, b.world(V(i & 1 ? hb.x : -hb.x, i & 2 ? hb.y : -hb.y, i & 4 ? hb.z : -hb.z)), 0.001, m, f + i);
  }
  collide(dt) {
    const old = this.old; old.clear();
    for (let i = 0; i < this.nc; i++) { const c = this.contacts[i]; if (c.jn > 0) old.set(c.key, [c.jn, c.jt, c.ju]); }
    this.nc = 0; const G = this.groundBody, B = this.bodies, n = B.length;
    for (let i = 0; i < n; i++) {
      const b = B[i]; if (!b.active) continue; if (b.asleep) continue; this._sync(b); b.ground += dt;
      const sp = Math.hypot(b.v.x, b.v.y, b.v.z), m = 0.015 + sp * dt, start = this.nc;
      if (b.p.y - b.radius < m) {
        let f = 0;
        for (const c of b.colliders) {
          if (c.t === 0) {
            for (const p of c.wa === c.wb ? [c.wa] : [c.wa, c.wb]) { const s = p.y - c.r; if (s < m) this._add(G, b, 0, 1, 0, p.x, 0, p.z, s, f); f++; }
          } else for (let k = 0; k < 8; k++) { const h = c.h, p = b.world(V(k & 1 ? h.x : -h.x, k & 2 ? h.y : -h.y, k & 4 ? h.z : -h.z)); if (p.y < m) this._add(G, b, 0, 1, 0, p.x, 0, p.z, p.y, f); f++; }
        }
      }
      for (const s of this.statics) {
        const dx = s.p.x - b.p.x, dy = s.p.y - b.p.y, dz = s.p.z - b.p.z, r = s.radius + b.radius + m;
        if (dx * dx + dy * dy + dz * dz < r * r) this._pair(s, b, m);
      }
      for (let k = start; k < this.nc; k++) { const c = this.contacts[k]; if (c.sep < 0.02 && Math.abs(c.n.y) > 0.6) { b.ground = 0; b.groundY = c.pt.y; } }
    }
    for (let i = 0; i < n; i++) {
      const a = B[i]; if (!a.active) continue;
      for (let j = i + 1; j < n; j++) {
        const b = B[j]; if (!b.active || (a.asleep && b.asleep)) continue;
        const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, dz = b.p.z - a.p.z, r = a.radius + b.radius + 0.1;
        if (dx * dx + dy * dy + dz * dz > r * r) continue;
        if (this.filter && !this.filter(a, b)) continue;
        const m = 0.01 + Math.hypot(a.v.x - b.v.x, a.v.y - b.v.y, a.v.z - b.v.z) * dt, was = this.nc; this._pair(a, b, m); if (this.nc > was) { if (a.asleep && !b.canSleep || b.asleep && !a.canSleep || (b.asleep || a.asleep) && m > 0.012) { a.wake(); b.wake(); } }
      }
    }
    if (this.onContact) for (let i = 0; i < this.nc; i++) { const c = this.contacts[i]; if (c.sep + c.vn0 * dt < 0.004) this.onContact(c); }
  }
  step(dt) {
    for (const b of this.bodies) { const p = b.p, q = b.q; b.pp.x = p.x; b.pp.y = p.y; b.pp.z = p.z; b.pq.x = q.x; b.pq.y = q.y; b.pq.z = q.z; b.pq.w = q.w; }
    this.collide(dt);
    const h = dt / this.sub, B = this.bodies, C = this.contacts, nc = this.nc;
    const o = 2 * Math.PI * 40, a1 = 20 + h * o, a2 = h * o * a1, a3 = 1 / (1 + a2); CBR = o / a1; CMS = a2 * a3; CIS = a3;
    const J = this.joints.filter((j) => j.enabled), D = this.drives.filter((d) => d.enabled);
    for (const j of J) j.h = h;
    for (let s = 0; s < this.sub; s++) {
      for (const b of B) {
        if (!b.active || b.asleep) continue;
        const l = 1 / (1 + h * b.linDamp), a = 1 / (1 + h * b.angDamp);
        b.v.y += this.g * b.gravity * h; b.v.x *= l; b.v.y *= l; b.v.z *= l; b.w.x *= a; b.w.y *= a; b.w.z *= a;
      }
      for (const d of D) { d.prepare(h); d.warm(); }
      for (const j of J) { j.prepare(h); j.warm(); }
      for (let i = 0; i < nc; i++) { C[i].prepare(); C[i].warm(); }
      for (const d of D) d.solve(false);
      for (const j of J) j.solve(false);
      for (let i = 0; i < nc; i++) C[i].solve(false, h);
      for (const b of B) {
        if (!b.active || b.asleep) continue; const { p, q, v, w } = b;
        const wl = Math.sqrt(w.x * w.x + w.y * w.y + w.z * w.z); if (wl > 45) { const k = 45 / wl; w.x *= k; w.y *= k; w.z *= k; }
        const vl = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z); if (vl > 30) { const k = 30 / vl; v.x *= k; v.y *= k; v.z *= k; }
        p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
        const k = h / 2, { x, y, z, w: qw } = q;
        q.x += k * (w.x * qw + w.y * z - w.z * y); q.y += k * (w.y * qw + w.z * x - w.x * z); q.z += k * (w.z * qw + w.x * y - w.y * x); q.w -= k * (w.x * x + w.y * y + w.z * z);
        const il = 1 / Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w); q.x *= il; q.y *= il; q.z *= il; q.w *= il;
        b.updateInertia();
      }
      for (const j of J) j.solve(true);
      for (let i = 0; i < nc; i++) { C[i].prepare(); C[i].solve(true, h); }
    }
    for (let i = 0; i < nc; i++) {
      const c = C[i]; if (c.e <= 0 || c.vn0 > -0.6 || c.maxJ <= 0) continue;
      const jn = c.jn, l = Math.max(0, jn - c.mn * (c._rel(c.n) + c.e * c.vn0)); c.jn = l; c._ap(c.n, l - jn);
    }
    for (const b of B) if (b.canSleep) {
      if (b.heldBy || Math.abs(b.v.x) + Math.abs(b.v.y) + Math.abs(b.v.z) + 0.2 * (Math.abs(b.w.x) + Math.abs(b.w.y) + Math.abs(b.w.z)) > 0.12) { b.sleepT = 0; b.asleep = false; }
      else if (!b.asleep && (b.sleepT += dt) > 0.6) { b.asleep = true; b.v = V(); b.w = V(); }
    }
    for (const j of J) if (j.point) j.force = Math.sqrt(j.jx * j.jx + j.jy * j.jy + j.jz * j.jz) / h;
  }
}
export { qrot };

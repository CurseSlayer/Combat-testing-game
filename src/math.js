// Small allocation-tolerant vector / quaternion helpers. Vectors are {x,y,z}, quaternions {x,y,z,w}.
export const V = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const add = (a, b) => V(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul = (a, s) => V(a.x * s, a.y * s, a.z * s);
export const mad = (a, b, s) => V(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len = (a) => Math.hypot(a.x, a.y, a.z);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const distXZ = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const norm = (a) => { const l = len(a) || 1; return V(a.x / l, a.y / l, a.z / l); };
export const lerpV = (a, b, t) => V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
export const approach = (a, b, d) => (a < b ? Math.min(a + d, b) : Math.max(a - d, b));

export const Q = (x = 0, y = 0, z = 0, w = 1) => ({ x, y, z, w });
export const qmul = (a, b) => Q(
  a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z);
export const qinv = (q) => Q(-q.x, -q.y, -q.z, q.w);
export const qrot = (q, v) => {
  const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
  return V(v.x + q.w * tx + q.y * tz - q.z * ty, v.y + q.w * ty + q.z * tx - q.x * tz, v.z + q.w * tz + q.x * ty - q.y * tx);
};
export const qaxis = (x, y, z, a) => { const s = Math.sin(a / 2); return Q(x * s, y * s, z * s, Math.cos(a / 2)); };
export const qx = (a) => qaxis(1, 0, 0, a), qy = (a) => qaxis(0, 1, 0, a), qz = (a) => qaxis(0, 0, 1, a);
export const qnorm = (q) => { const l = Math.hypot(q.x, q.y, q.z, q.w) || 1; return Q(q.x / l, q.y / l, q.z / l, q.w / l); };
// Rotation vector (axis * angle) of a quaternion, shortest way round.
export const qlog = (q) => {
  const s = q.w < 0 ? -1 : 1, l = Math.hypot(q.x, q.y, q.z);
  if (l < 1e-7) return V(2 * s * q.x, 2 * s * q.y, 2 * s * q.z);
  const k = s * 2 * Math.atan2(l, Math.abs(q.w)) / l;
  return V(q.x * k, q.y * k, q.z * k);
};
export const nlerpQ = (a, b, t) => {
  const s = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  return qnorm(Q(a.x + (b.x * s - a.x) * t, a.y + (b.y * s - a.y) * t, a.z + (b.z * s - a.z) * t, a.w + (b.w * s - a.w) * t));
};
// Quaternion from an orthonormal basis (columns X, Y, Z).
export const qbasis = (X, Y, Z) => {
  const t = X.x + Y.y + Z.z;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return Q((Y.z - Z.y) / s, (Z.x - X.z) / s, (X.y - Y.x) / s, s / 4); }
  if (X.x > Y.y && X.x > Z.z) { const s = Math.sqrt(1 + X.x - Y.y - Z.z) * 2; return Q(s / 4, (Y.x + X.y) / s, (Z.x + X.z) / s, (Y.z - Z.y) / s); }
  if (Y.y > Z.z) { const s = Math.sqrt(1 + Y.y - X.x - Z.z) * 2; return Q((Y.x + X.y) / s, s / 4, (Z.y + Y.z) / s, (Z.x - X.z) / s); }
  const s = Math.sqrt(1 + Z.z - X.x - Y.y) * 2; return Q((Z.x + X.z) / s, (Z.y + Y.z) / s, s / 4, (X.y - Y.x) / s);
};
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));

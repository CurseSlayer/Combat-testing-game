// What a fighter looks like. One low-poly mesh per rigid body, plus face parts that react to damage.
import { THREE, Geo, fleshMaterial, wound, washWounds } from './geo.js';
import { V, qrot, qinv, clamp, lerp, rand } from './math.js';

const LOOKS = [
  { skin: 0xc98f6b, hair: 0x2b1d14, hairStyle: 'side', top: 'shirt', a: 0xe9e6dc, b: 0x24406b, trousers: 0x4b4f57, shoe: 0x201a18, belt: 0x2a1c14 },
  { skin: 0xd8a583, hair: 0x5b4632, hairStyle: 'buzz', top: 'track', a: 0x8c1f2f, b: 0xf0ece2, trousers: 0x8c1f2f, shoe: 0xdedad0, belt: 0x6d1623, beard: 0x7a5c42 },
  { skin: 0xa86f4c, hair: 0x15110f, hairStyle: 'slick', top: 'suit', a: 0x2c3a35, b: 0xb9c7cc, trousers: 0x2c3a35, shoe: 0x17120f, belt: 0x17120f, beard: 0x1d1512 },
  { skin: 0x7a4c34, hair: 0x14100e, hairStyle: 'bald', top: 'tank', a: 0xd2b23c, b: 0xd2b23c, trousers: 0x2d4468, shoe: 0x9b6a3b, belt: 0x3a2618, tache: 0x14100e },
];
const dk = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex(), basic = (c, o) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.6, ...o });

function partGeo(name, L) {
  const g = new Geo(), s = name.slice(-1) === 'L' ? 1 : -1, bare = L.top === 'tank', sk = L.skin, base = name.replace(/[LR]$/, '');
  switch (/^(pelvis|abdomen|chest|head|jaw)$/.test(name) ? name : base) {
    case 'pelvis': g.loft([[-0.12, 0.135, 0.1], [-0.02, 0.158, 0.114], [0.075, 0.148, 0.106]], L.trousers); g.loft([[0.06, 0.152, 0.11], [0.095, 0.15, 0.108]], L.belt); g.box([0, 0.078, 0.11], [0.022, 0.015, 0.006], 0xb9a45c); break;
    case 'abdomen': g.loft([[-0.1, 0.146, 0.104], [0, 0.144, 0.103], [0.11, 0.157, 0.108]], L.a, { shade: L.top === 'suit' ? (r, i) => (i === 1 || i === 2 ? L.b : L.a) : undefined }); if (L.top === 'track') g.box([0, 0, 0.106], [0.004, 0.1, 0.003], L.b); if (L.top === 'shirt') for (const x of [-0.075, 0.075]) g.box([x, 0, 0.1], [0.011, 0.105, 0.004], 0x5a2f22); break;
    case 'chest': {
      const lap = (r, i) => (L.top === 'suit' && (i === 1 || i === 2) ? L.b : L.top === 'tank' && r >= 3 ? sk : L.a);
      g.loft([[-0.15, 0.155, 0.108], [-0.05, 0.172, 0.118], [0.05, 0.186, 0.12, 0, 0.002], [0.105, 0.176, 0.11, 0, -0.004], [0.15, 0.115, 0.088, 0, -0.012], [0.178, 0.062, 0.064, 0, -0.018]], L.a, { shade: lap });
      if (L.top === 'suit') for (const x of [-1, 1]) g.box([x * 0.052, 0.02, 0.116], [0.018, 0.1, 0.007], dk(L.a, 0.7), { rz: x * -0.28, ry: x * 0.15 });
      if (L.top === 'shirt') { for (const x of [-1, 1]) { g.box([x * 0.078, -0.02, 0.108], [0.011, 0.13, 0.006], 0x5a2f22, { ry: x * 0.2 }); g.box([x * 0.03, 0.166, 0.045], [0.026, 0.014, 0.018], 0xf5f2ea, { rz: x * 0.45 }); } g.box([0, 0.148, 0.075], [0.016, 0.014, 0.012], L.b); }
      if (L.top === 'track') { g.box([0, -0.01, 0.119], [0.004, 0.14, 0.003], L.b); g.loft([[0.15, 0.085, 0.08, 0, -0.012], [0.2, 0.066, 0.07, 0, -0.014]], L.a); }
      if (bare) for (const x of [-1, 1]) g.box([x * 0.1, 0.115, 0.03], [0.022, 0.035, 0.09], L.a, { rz: x * -0.35 }); break;
    }
    case 'uarm': g.loft([[0.172, 0.03, 0.034, -s * 0.012], [0.15, 0.06, 0.062, -s * 0.006], [0.07, 0.062, 0.064], [-0.02, 0.052, 0.054], [-0.16, 0.045, 0.047]], bare ? sk : L.a); if (L.top === 'track') g.box([s * 0.061, 0, 0], [0.003, 0.14, 0.012], L.b); if (L.top === 'shirt') g.loft([[-0.165, 0.052, 0.054], [-0.115, 0.053, 0.055]], dk(L.a, 0.93)); break;
    case 'farm': { const cl = L.top === 'suit' || L.top === 'track'; g.loft([[0.14, 0.043, 0.045], [0.06, 0.048, 0.048], [-0.05, 0.039, 0.041], [-0.125, 0.03, 0.035]], cl ? L.a : sk); if (cl) g.loft([[-0.12, 0.036, 0.04], [-0.09, 0.037, 0.041]], L.b); if (L.top === 'track') g.box([s * 0.045, 0.02, 0], [0.003, 0.1, 0.01], L.b); if (L.look === 0) g.loft([[-0.1, 0.034, 0.038], [-0.08, 0.035, 0.039]], 0x999999); break; }
    case 'hand': g.loft([[0.05, 0.026, 0.032], [0.025, 0.029, 0.041], [-0.03, 0.028, 0.045]], sk); g.box([-s * 0.022, -0.005, 0.047], [0.012, 0.03, 0.012], dk(sk, 0.95), { rx: 0.35, rz: -s * 0.3 }); break;
    case 'thigh': g.loft([[0.225, 0.07, 0.08], [0.17, 0.086, 0.095], [0, 0.079, 0.085], [-0.15, 0.063, 0.068], [-0.225, 0.058, 0.063]], L.trousers); if (L.top === 'track') g.box([s * 0.078, -0.02, 0], [0.003, 0.18, 0.012], L.b); break;
    case 'shin': g.loft([[0.22, 0.056, 0.061], [0.1, 0.059, 0.065, 0, -0.008], [-0.1, 0.05, 0.056], [-0.215, 0.053, 0.062]], L.trousers); if (L.top === 'track') g.box([s * 0.056, 0, -0.005], [0.003, 0.2, 0.012], L.b); break;
    case 'foot': g.loft([[-0.105, 0.03, 0.028, 0, 0.002], [-0.085, 0.04, 0.042, 0, 0.004], [0.0, 0.043, 0.042, 0, 0.004], [0.06, 0.047, 0.03, 0, -0.008], [0.115, 0.042, 0.022, 0, -0.016], [0.135, 0.022, 0.014, 0, -0.022]], L.shoe, { axis: 'z' }); g.box([0, -0.039, 0.012], [0.046, 0.006, 0.122], dk(L.shoe, 0.55)); break;
    case 'head': {
      g.loft([[-0.17, 0.056, 0.06, 0, -0.022], [-0.06, 0.05, 0.054, 0, -0.024], [-0.03, 0.05, 0.05, 0, -0.02]], sk, { cap: false });
      g.loft([[-0.056, 0.056, 0.074, 0, 0.004], [-0.02, 0.068, 0.085, 0, 0.003], [0.02, 0.073, 0.09, 0, 0], [0.06, 0.077, 0.095, 0, -0.004], [0.1, 0.068, 0.085, 0, -0.008], [0.128, 0.042, 0.052, 0, -0.012]], sk, { n: 12 });
      g.box([0, -0.0575, 0.01], [0.037, 0.003, 0.054], 0x3b0d10); // roof of the mouth
      g.loft([[-0.022, 0.018, 0.016, 0, 0.094], [-0.012, 0.017, 0.022, 0, 0.096], [0.036, 0.008, 0.008, 0, 0.09]], dk(sk, 0.96), { n: 6 }); // nose
      g.box([0, -0.0515, 0.0775], [0.027, 0.0055, 0.006], dk(sk, 0.72)); // upper lip
      for (const x of [-1, 1]) { g.box([x * 0.077, 0.008, -0.005], [0.007, 0.024, 0.014], dk(sk, 0.92), { ry: x * 0.35 }); g.box([x * 0.031, 0.045, 0.088], [0.018, 0.0045, 0.006], L.hairStyle === 'bald' ? L.tache : L.hair, { rz: x * 0.1 }); }
      const H = L.hair, hs = L.hairStyle;
      if (hs === 'side' || hs === 'slick') g.loft([[0.03, 0.079, 0.06, 0, -0.045], [0.072, 0.083, 0.094, 0, -0.012], [0.115, 0.077, 0.094, 0.004, -0.006], [0.15, hs === 'side' ? 0.05 : 0.042, 0.066, hs === 'side' ? 0.014 : 0, -0.012]], H, { n: 12 });
      if (hs === 'slick') g.loft([[-0.05, 0.05, 0.03, 0, -0.075], [0.04, 0.072, 0.045, 0, -0.06]], H);
      if (hs === 'buzz') g.loft([[0.045, 0.079, 0.06, 0, -0.042], [0.075, 0.079, 0.094, 0, -0.009], [0.11, 0.067, 0.083, 0, -0.01], [0.136, 0.04, 0.05, 0, -0.013]], H, { n: 12 });
      if (L.tache) g.box([0, -0.036, 0.09], [0.032, 0.0065, 0.008], L.tache); break;
    }
    case 'jaw': {
      const c = L.beard || sk; g.loft([[-0.036, 0.026, 0.022, 0, 0.004], [-0.022, 0.04, 0.036, 0, 0], [0.0, 0.052, 0.05, 0, -0.01], [0.0215, 0.055, 0.056, 0, -0.016]], c, { n: 12 });
      for (const x of [-1, 1]) g.box([x * 0.056, 0.022, -0.04], [0.009, 0.026, 0.024], sk);
      g.box([0, 0.022, -0.014], [0.037, 0.002, 0.04], 0x4a1014); g.box([0, 0.0235, -0.006], [0.022, 0.005, 0.026], 0xa0484c); g.box([0, 0.0185, 0.0405], [0.025, 0.006, 0.006], dk(sk, 0.72)); break;
    }
  }
  return g.build();
}

export class FighterView {
  constructor(f, scene) {
    this.f = f; const L = this.L = { ...LOOKS[f.look], look: f.look }; this.group = new THREE.Group(); scene.add(this.group); this.parts = {}; this.blink = rand(3);
    for (const b of f.bodies) { const m = new THREE.Mesh(partGeo(b.part, L), fleshMaterial()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); this.parts[b.part] = m; b.view = this; }
    const H = this.parts.head, J = this.parts.jaw, white = basic(0xe8e2d6, { roughness: 0.25 }), iris = basic([0x3a5a6b, 0x4b6a4a, 0x2a1b10, 0x1c1410][f.look], { roughness: 0.15 }), tooth = basic(0xe6dfc6, { roughness: 0.3 }); this.white = white;
    const add = (p, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); p.add(m); return m; };
    const ball = new THREE.SphereGeometry(0.0145, 10, 8), pup = new THREE.SphereGeometry(0.0068, 8, 6), lid = new THREE.SphereGeometry(0.0162, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), lump = new THREE.IcosahedronGeometry(0.022, 1), tg = new THREE.BoxGeometry(0.0068, 0.009, 0.004);
    this.eyes = [1, -1].map((s) => { const e = add(H, ball, white, s * 0.03, 0.022, 0.0765), i = add(e, pup, iris, 0, 0, 0.0095); const l = add(H, lid, basic(dk(L.skin, 0.85)), s * 0.03, 0.022, 0.077), k = add(H, lump, basic(0x6a3040, { roughness: 0.5 }), s * 0.031, 0.026, 0.078); k.visible = false; return { e, i, l, k, s, close: 0 }; });
    this.up = []; this.lo = []; for (let i = 0; i < 8; i++) { const x = (i - 3.5) * 0.0073, z = 0.0755 - x * x * 14; this.up.push(add(H, tg, tooth, x, -0.0625, z)); this.lo.push(add(J, tg, tooth, x, 0.0235, z - 0.0385)); }
    // two-segment finger blocks that curl into a fist or open to grab
    this.fingers = ['L', 'R'].map((s) => {
      const k = s === 'L' ? 1 : -1, P = this.parts['hand' + s], mat = fleshMaterial(), mk = (len) => { const g = new Geo(); for (let i = 0; i < 4; i++) g.box([0, -len / 2, (i - 1.5) * 0.0215], [0.0105, len / 2, 0.0098], dk(L.skin, i % 2 ? 0.93 : 1)); return g.build(); };
      const a = new THREE.Mesh(mk(0.042), mat), b = new THREE.Mesh(mk(0.04), mat); a.position.set(k * 0.012, -0.03, 0); b.position.set(0, -0.042, 0); a.add(b); P.add(a); a.castShadow = true; return { a, b, k, mat, curl: 1 };
    });
    if (L.top === 'shirt') { const g = this.tieG = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(10 * 3), 3)); const ix = []; for (let i = 0; i < 4; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(ix); const m = new THREE.Mesh(g, basic(L.b, { side: THREE.DoubleSide, flatShading: false })); m.frustumCulled = false; m.castShadow = true; this.group.add(m); this.tie = Array.from({ length: 5 }, () => ({ p: V(), o: V() })); this.tieInit = true; }
    this.mats = [...Object.values(this.parts).map((m) => m.material), ...this.fingers.map((x) => x.mat)];
  }
  dispose() { this.group.parent?.remove(this.group); this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); }
  clean() { this.mats.forEach(washWounds); }
  hurt(part, local, r, blood, bruise) {
    const m = this.parts[part]; if (!m) return; const at = V(local.x, local.y, local.z); wound(m.material, at, r, blood, bruise);
    if (part === 'head' && at.y < -0.02) wound(this.parts.jaw.material, V(at.x, 0.01, 0.03), r * 0.7, blood * 0.8, bruise * 0.4);
  }
  bloodyHand(side, a) { const s = side > 0 ? 'L' : 'R', k = side > 0 ? 1 : -1; wound(this.parts['hand' + s].material, V(k * 0.02, -0.03, 0), 0.03, a, 0); wound(this.fingers[side > 0 ? 0 : 1].mat, V(k * 0.01, -0.02, rand(-0.02, 0.02)), 0.026, a, 0); }
  update(al, dt, eyeTarget) {
    const f = this.f, H = f.health;
    for (const b of f.bodies) {
      const m = this.parts[b.part], p = b.p, o = b.pp, q = b.q, r = b.pq; m.position.set(lerp(o.x, p.x, al), lerp(o.y, p.y, al), lerp(o.z, p.z, al)); m.quaternion.set(r.x, r.y, r.z, r.w).slerp(tq.set(q.x, q.y, q.z, q.w), al);
      const d = qrot(qinv(q), V(0, -1, 0)); m.material.userData.u.uDown.value.lerp(tv.set(d.x, d.y, d.z), Math.min(1, dt * 0.8)).normalize();
    }
    // eyes: blink, look at the enemy, swell, close on a knockout, wander when concussed
    this.blink -= dt; if (this.blink < -0.12) this.blink = rand(1.2, 5); const hd = this.parts.head;
    let lx = 0, ly = 0; if (eyeTarget && f.conscious) { tv.set(eyeTarget.x, eyeTarget.y, eyeTarget.z); hd.worldToLocal(tv); if (tv.z > 0) { lx = clamp(tv.x / tv.z, -0.6, 0.6); ly = clamp(tv.y / tv.z, -0.4, 0.4); } }
    for (const e of this.eyes) {
      const dm = H.dmg[e.s > 0 ? 'eyeL' : 'eyeR'], sw = clamp((dm - 12) / 75, 0, 1); let c = H.ko ? 0.82 : Math.max(sw * 0.95, H.stun * 0.5, H.pain * 0.45); if (this.blink < 0) c = 1; e.close = lerp(e.close, c, Math.min(1, dt * 22));
      e.l.rotation.x = -0.95 + e.close * 2.15; const w = H.stun > 0.4 ? Math.sin(f.wob * 5 + e.s) * 0.4 * H.stun : 0, roll = H.ko ? -0.9 : 0; e.e.rotation.set(-(ly * 0.8) + roll, lx * 0.8 + w, 0);
      e.k.visible = sw > 0.03; e.k.scale.set(0.95 + sw * 0.35, 0.35 + sw * 0.6, 0.25 + sw * 0.5); e.k.position.y = 0.036 - sw * 0.008; e.k.material.color.setRGB(lerp(0.45, 0.2, sw), lerp(0.22, 0.05, sw), lerp(0.2, 0.12, sw));
    }
    const n = Math.floor((28 - H.teeth) * 0.75); for (let i = 0; i < 16; i++) { const o = [3, 12, 4, 11, 5, 2, 13, 10, 6, 1, 14, 9, 0, 7, 8, 15][i], t = o < 8 ? this.up[o] : this.lo[o - 8]; t.visible = i >= n; }
    hd.scale.x = 1; if (H.noseBroken) hd.material.userData.crook = 1;
    this.fingers.forEach((x, i) => { const h = f.hands[i], t = H.ko ? 0.45 : 1 - h.open * 0.85; x.curl = lerp(x.curl, t, Math.min(1, dt * 16)); x.a.rotation.z = -x.k * x.curl * 1.55; x.b.rotation.z = -x.k * x.curl * 1.7; });
    if (this.tie) this.tieSim(dt);
  }
  tieSim(dt) {
    const c = this.parts.chest, A = (x, y, z) => tv.set(x, y, z).applyQuaternion(c.quaternion).add(c.position), T = this.tie, seg = 0.066, h = Math.min(dt, 0.03);
    if (T[0].p.y && Math.hypot(T[0].p.x - c.position.x, T[0].p.z - c.position.z) > 0.6) this.tieInit = true;
    if (this.tieInit) { T.forEach((t, i) => { const q = A(0, 0.135 - i * seg, 0.13); t.p = V(q.x, q.y, q.z); t.o = V(q.x, q.y, q.z); }); this.tieInit = false; }
    for (let i = 1; i < 5; i++) { const { p, o } = T[i]; for (const k of ['x', 'y', 'z']) { const v = clamp((p[k] - o[k]) * 0.97, -0.12, 0.12); o[k] = p[k]; p[k] += v; } p.y -= 9.8 * h * h; }
    const q = A(0, 0.135, 0.1); Object.assign(T[0].p, { x: q.x, y: q.y, z: q.z }); tq.copy(c.quaternion).invert();
    for (let it = 0; it < 4; it++) for (let i = 1; i < 5; i++) {
      const a = T[i - 1].p, b = T[i].p; let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const l = Math.hypot(dx, dy, dz) || 1, k = (l - seg) / l, m = i === 1 ? 1 : 0.5; b.x -= dx * k * m; b.y -= dy * k * m; b.z -= dz * k * m; if (i > 1) { a.x += dx * k * m; a.y += dy * k * m; a.z += dz * k * m; }
      tv.set(b.x, b.y, b.z).sub(c.position).applyQuaternion(tq); const fz = 0.127 - Math.max(0, Math.abs(tv.x) - 0.08) * 0.5; if (Math.abs(tv.x) < 0.17 && tv.z < fz && tv.z > -0.02) { tv.z = fz; tv.applyQuaternion(c.quaternion).add(c.position); b.x = tv.x; b.y = tv.y; b.z = tv.z; } if (b.y < 0.01) b.y = 0.01;
    }
    const P = this.tieG.attributes.position; tw.set(1, 0, 0).applyQuaternion(c.quaternion); const W = [0.012, 0.02, 0.026, 0.03, 0.012]; T.forEach(({ p }, i) => { P.setXYZ(i * 2, p.x - tw.x * W[i], p.y - tw.y * W[i], p.z - tw.z * W[i]); P.setXYZ(i * 2 + 1, p.x + tw.x * W[i], p.y + tw.y * W[i], p.z + tw.z * W[i]); }); P.needsUpdate = true; this.tieG.computeVertexNormals();
  }
}
const tq = new THREE.Quaternion(), tv = new THREE.Vector3(), tw = new THREE.Vector3();

// Active ragdoll. 18 rigid bodies held together by ball joints; IK decides where hands and feet want to be,
// joint motors and capped drives try to get them there, and the solver has the last word.
import { Body, Joint, LinDrive, AngDrive } from './physics.js';
import { Health } from './health.js';
import { V, Q, add, sub, mul, mad, dot, cross, len, dist, distXZ, norm, lerpV, clamp, lerp, smooth, wrapPi, approach, qmul, qinv, qrot, qx, qy, qz, qlog, qbasis, nlerpQ, rand } from './math.js';

const PI = Math.PI;
// name, mass, centre, size (for inertia), colliders [ax,ay,az, bx,by,bz, r] in body space
const SPEC = [
  ['pelvis', 11, [0, 0.97, 0], [0.32, 0.18, 0.2], [[-0.075, 0, 0, 0.075, 0, 0, 0.105]]],
  ['abdomen', 9, [0, 1.13, 0.005], [0.3, 0.18, 0.2], [[-0.065, 0, 0, 0.065, 0, 0, 0.1]]],
  ['chest', 19, [0, 1.35, 0], [0.38, 0.3, 0.23], [[-0.095, 0.05, 0, 0.095, 0.05, 0, 0.115], [-0.06, -0.06, 0, 0.06, -0.06, 0, 0.11]]],
  ['head', 5, [0, 1.665, 0.015], [0.17, 0.25, 0.21], [[0, 0.03, -0.015, 0, 0.03, 0.012, 0.094], [0, -0.05, -0.01, 0, -0.13, -0.02, 0.055]]],
  ['jaw', 0.6, [0, 1.585, 0.062], [0.12, 0.08, 0.1], [[-0.026, -0.005, 0.0, 0.026, -0.005, 0.0, 0.034]]],
];
for (const [s, k] of [['L', 1], ['R', -1]]) SPEC.push(
  ['uarm' + s, 2.4, [k * 0.2, 1.305, 0], [0.1, 0.29, 0.1], [[0, 0.1, 0, 0, -0.1, 0, 0.048]]],
  ['farm' + s, 1.6, [k * 0.2, 1.03, 0], [0.09, 0.26, 0.09], [[0, 0.09, 0, 0, -0.09, 0, 0.04]]],
  ['hand' + s, 0.8, [k * 0.2, 0.845, 0], [0.09, 0.11, 0.09], [[0, 0.012, 0.004, 0, -0.012, 0.004, 0.047]]],
  ['thigh' + s, 8, [k * 0.095, 0.71, 0], [0.16, 0.42, 0.16], [[0, 0.13, 0, 0, -0.14, 0, 0.072]]],
  ['shin' + s, 4, [k * 0.095, 0.295, 0], [0.11, 0.41, 0.11], [[0, 0.15, 0, 0, -0.15, 0, 0.05]]],
  ['foot' + s, 1.4, [k * 0.095, 0.045, 0.05], [0.1, 0.09, 0.27], [[-0.022, -0.017, -0.085, -0.022, -0.017, 0.1, 0.028], [0.022, -0.017, -0.085, 0.022, -0.017, 0.1, 0.028]]],
);
const lim = (lo, hi, rest = Q(), k = 260, d = 6) => ({ rest, lo: V(...lo), hi: V(...hi), k, d });
// a, b, anchor(world, rest pose), stiffness, damping, max torque, limits
const JOINTS = [
  ['waist', 'pelvis', 'abdomen', [0, 1.05, 0], 420, 26, 200, lim([-0.3, -0.4, -0.35], [0.6, 0.4, 0.35])],
  ['spine', 'abdomen', 'chest', [0, 1.21, 0], 420, 26, 200, lim([-0.3, -0.45, -0.35], [0.6, 0.45, 0.35])],
  ['neck', 'chest', 'head', [0, 1.52, -0.005], 65, 3.6, 42, lim([-0.75, -1.15, -0.65], [0.7, 1.15, 0.65], Q(), 220, 4)],
  ['jaw', 'head', 'jaw', [0, 1.62, 0.012], 7, 0.12, 5, lim([-0.02, -0.03, -0.03], [0.42, 0.03, 0.03], Q(), 30, 0.2)],
];
for (const [s, k] of [['L', 1], ['R', -1]]) JOINTS.push(
  ['shoulder' + s, 'chest', 'uarm' + s, [k * 0.19, 1.45, 0], 230, 11, 115, lim([-1.95, -1.5, -1.35], [1.75, 1.5, 1.35], qmul(qx(-1.15), qz(k * 0.35)))],
  ['elbow' + s, 'uarm' + s, 'farm' + s, [k * 0.2, 1.16, 0], 150, 6, 85, lim([-2.55, -0.3, -0.05], [0, 0.3, 0.05])],
  ['wrist' + s, 'farm' + s, 'hand' + s, [k * 0.2, 0.9, 0], 45, 1.4, 26, lim([-0.6, -0.4, -0.5], [0.6, 0.4, 0.5], Q(), 80, 1)],
  ['hip' + s, 'pelvis', 'thigh' + s, [k * 0.095, 0.92, 0], 420, 24, 230, lim([-1.35, -0.6, -0.7], [1.25, 0.6, 0.7], qx(-0.75))],
  ['knee' + s, 'thigh' + s, 'shin' + s, [k * 0.095, 0.5, 0], 320, 15, 200, lim([0, -0.06, -0.05], [2.45, 0.06, 0.05])],
  ['ankle' + s, 'shin' + s, 'foot' + s, [k * 0.095, 0.09, 0], 110, 5, 75, lim([-0.6, -0.35, -0.35], [0.8, 0.35, 0.35])],
);
export const PART_NAMES = SPEC.map((s) => s[0]);
const L1 = 0.29, L2 = 0.315, T1 = 0.42, T2 = 0.41;

export class Fighter {
  constructor(world, o = {}) {
    this.world = world; this.name = o.name || 'Fighter'; this.look = o.look || 0; this.team = o.team ?? 0;
    this.strength = o.strength || 1; this.speed = o.speed || 1;
    this.health = new Health({ chin: o.chin }); this.b = {}; this.j = {}; this.bodies = [];
    const at = o.pos || V(), yaw = o.yaw || 0, R = qy(yaw); this.yaw = yaw;
    for (const [name, m, c, s, cols] of SPEC) {
      const f = m / 12 * 1.4, min = m < 1 ? 0.0022 : 0.004;
      const b = new Body({ mass: m, inertia: V(Math.max(min, f * (s[1] ** 2 + s[2] ** 2)), Math.max(min, f * (s[0] ** 2 + s[2] ** 2)), Math.max(min, f * (s[1] ** 2 + s[0] ** 2))), friction: /foot/.test(name) ? 1.1 : 0.55, angDamp: 0.4 });
      for (const k of cols) b.capsule(V(k[0], k[1], k[2]), V(k[3], k[4], k[5]), k[6]);
      b.home = V(...c); b.owner = this; b.part = name; b.kind = 'body'; world.addBody(b); this.b[name] = b; this.bodies.push(b);
    }
    for (const [n, a, b, w, k, d, max, limits] of JOINTS) {
      const A = this.b[a], B = this.b[b], W = V(...w);
      this.j[n] = world.addJoint(new Joint(A, B, sub(W, A.home), sub(W, B.home), { k, d, max, limits: { ...limits }, passive: /hip|knee|waist|spine|shoulder/.test(n) ? 1.6 : n === 'jaw' ? 0.03 : 0.5 }));
    }
    this.jawLim = this.j.jaw.lim;
    this.dHip = world.addDrive(new LinDrive(this.b.pelvis)); this.dChest = world.addDrive(new LinDrive(this.b.chest));
    this.uHip = world.addDrive(new AngDrive(this.b.pelvis, 1500, 120, 300)); this.uChest = world.addDrive(new AngDrive(this.b.chest, 1100, 95, 240));
    this.hands = [1, -1].map((side) => ({
      side, s: side > 0 ? 'L' : 'R', body: this.b['hand' + (side > 0 ? 'L' : 'R')], drive: world.addDrive(new LinDrive(this.b['hand' + (side > 0 ? 'L' : 'R')], { react: this.b.chest, reactScale: 0.45 })),
      state: 'idle', t: 0, charge: 0, type: 'straight', held: null, prev: false, gprev: false, target: V(), start: V(), end: V(), hot: 0, open: 0, fx: 0, fy: 0,
    }));
    this.legs = [1, -1].map((side) => ({
      side, s: side > 0 ? 'L' : 'R', body: this.b['foot' + (side > 0 ? 'L' : 'R')], drive: world.addDrive(new LinDrive(this.b['foot' + (side > 0 ? 'L' : 'R')])),
      state: 'plant', t: 0, dur: 0.24, from: V(), to: V(), plant: V(), hot: 0,
    }));
    this.input = blankInput(); this.game = o.game || null; this.enemy = null;
    this.mode = 'stand'; this.modeT = 0; this.bal = 1; this.twist = 0; this.lean = 0; this.side = 0; this.crouch = 0; this.support = 1; this.coyote = 0; this.stagger = 0; this.neckLoose = 0;
    this.clutch = null; this.kickPrev = false; this.throwT = 0; this.jumpT = 0; this.stepSound = 0; this.jawOpen = 0; this.fence = 0; this.wob = rand(100); this.dummy = !!o.dummy; this.lastHitBy = null; this.combo = 0;
    this.place(at, yaw);
  }
  place(at, yaw) {
    const R = qy(yaw); this.yaw = yaw; this.input.yaw = yaw;
    for (const b of this.bodies) b.teleport(add(at, qrot(R, b.home)), R);
    for (const j of Object.values(this.j)) j.reset();
    for (const d of [this.dHip, this.dChest, this.uHip, this.uChest, ...this.hands.map((h) => h.drive), ...this.legs.map((l) => l.drive)]) d.reset();
    for (const h of this.hands) { this.release(h); h.state = 'idle'; h.target = V(h.body.p.x, h.body.p.y, h.body.p.z); }
    for (const l of this.legs) { l.state = 'plant'; l.plant = V(l.body.p.x, 0.045, l.body.p.z); }
    this.mode = 'stand'; this.modeT = 0; this.bal = 1; this.stagger = 0; this.clutch = null; this.fence = 0;
  }
  destroy() {
    for (const h of this.hands) this.release(h);
    for (const b of this.bodies) this.world.remove(this.world.bodies, b);
    for (const j of Object.values(this.j)) this.world.remove(this.world.joints, j);
    for (const d of [this.dHip, this.dChest, this.uHip, this.uChest, ...this.hands.map((h) => h.drive), ...this.legs.map((l) => l.drive)]) this.world.remove(this.world.drives, d);
  }
  get pos() { return this.b.pelvis.p; }
  get fwd() { return V(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  get up() { return this.mode === 'stand'; }
  get conscious() { return !this.health.ko; }
  emit(type, data) { this.game?.event?.(type, this, data); }

  // ---------- per tick ----------
  update(dt) {
    const H = this.health, I = this.input; this.dt = dt; this.wob += dt;
    for (const e of H.update(dt)) this.onInjury(e);
    this.modeT += dt; this.stagger = Math.max(0, this.stagger - dt * 1.6); this.neckLoose = Math.max(0, this.neckLoose - dt * 3); this.fence = Math.max(0, this.fence - dt);
    const ctl = H.control;
    // turn to face where we look
    const active = this.mode === 'stand' && H.stun < 0.95;
    if (active) this.yaw = wrapPi(this.yaw + clamp(wrapPi(I.yaw - this.yaw), -dt * 11 * ctl, dt * 11 * ctl));
    this.locomote(dt, ctl);
    this.legsUpdate(dt, ctl);
    this.armsUpdate(dt, ctl);
    this.headUpdate(dt, ctl);
    this.tone(ctl);
  }
  tone(ctl) {
    const J = this.j, H = this.health, ko = H.ko, down = this.mode === 'down';
    const base = ko ? 0.0 : down ? 0.22 * ctl : ctl;
    const set = (n, s) => { J[n].scale = s; };
    set('waist', ko ? 0.02 : base); set('spine', ko ? 0.02 : base);
    set('neck', ko ? 0 : Math.max(0.08, base * (1 - this.neckLoose * 0.85)));
    set('jaw', ko ? 0 : H.jawBroken ? 0.02 : H.jawOut ? 0.12 : 1);
    for (const s of ['L', 'R']) {
      const a = H.broken['arm' + s] ? 0.3 : 1, l = H.broken['leg' + s] ? 0.25 : 1 - H.dmg['leg' + s] * 0.003;
      const f = this.fence > 0 ? 0.35 : 0; // fencing response: arms lock out for a moment after a knockout
      set('shoulder' + s, Math.max(f, base * a * this.strength)); set('elbow' + s, Math.max(f, base * a * this.strength)); set('wrist' + s, Math.max(f, base * (H.broken['hand' + s] ? 0.3 : 1)));
      const w = this.mode === 'stand' ? 1 - clamp((H.stun - 0.45) * 0.9, 0, 0.5) : 1;
      set('hip' + s, base * l * w); set('knee' + s, base * l * w); set('ankle' + s, base * l);
    }
    if (this.fence > 0) for (const h of this.hands) { J['shoulder' + h.s].target = qmul(qx(-1.5), qz(h.side * 0.15)); J['elbow' + h.s].target = qx(h.side > 0 ? -0.2 : -1.6); }
  }
  fall(why = '', t = 0) {
    if (this.mode === 'down') return;
    this.mode = 'down'; this.modeT = -t; this.bal = 0; this.emit('fall', { why });
    for (const h of this.hands) if (h.state !== 'idle') h.state = 'idle';
    for (const l of this.legs) l.state = 'plant';
  }
  onInjury(e) {
    const H = this.health;
    if (e.type === 'ko') { this.fall('ko'); this.fence = Math.random() < 0.6 ? rand(1.2, 2.6) : 0; for (const h of this.hands) this.release(h); }
    if (e.type === 'collapse') { this.fall('liver', 1.6); this.clutch = { part: 'abdomen', local: V(-0.07, 0, 0.11), t: 4 }; }
    if (e.type === 'jawout' || e.type === 'jawbreak') {
      const b = e.type === 'jawbreak', s = Math.random() < 0.5 ? 1 : -1;
      this.j.jaw.lim = lim([-0.02, b ? -0.3 : -0.08, b ? -0.28 : -0.1], [b ? 0.75 : 0.5, b ? 0.3 : 0.08, b ? 0.28 : 0.1], qmul(qz(s * (b ? 0.16 : 0.1)), qy(s * 0.12)), 14, 0.12);
      this.j.jaw.la = add(sub(V(0, 1.62, 0.012), this.b.head.home), V(s * (b ? 0.014 : 0.01), b ? -0.012 : -0.005, 0));
    }
    this.emit('injury', e);
  }
  healJaw() { const h = this.b.head.home; this.j.jaw.lim = this.jawLim; this.j.jaw.la = sub(V(0, 1.62, 0.012), h); }

  // ---------- pelvis, balance, knockdowns ----------
  locomote(dt, ctl) {
    const H = this.health, I = this.input, P = this.b.pelvis, C = this.b.chest, dH = this.dHip, dC = this.dChest;
    const f = this.fwd, r = V(-f.z, 0, f.x), M = 80;
    let gy = 0, n = 0; this.support = 0;
    for (const l of this.legs) if (l.body.ground < 0.06 && distXZ(l.body.p, P.p) < 0.72) { this.support += 1; gy += l.body.groundY; n++; }
    gy = n ? gy / n : this.gy || 0; this.gy = lerp(this.gy ?? gy, gy, clamp(dt * 12, 0, 1));
    this.coyote = this.support ? 0.16 : this.coyote - dt; const held = this.support > 0 || this.coyote > 0;
    const tilt = Math.acos(clamp(qrot(C.q, V(0, 1, 0)).y, -1, 1));

    if (this.mode === 'stand') {
      this.crouch = approach(this.crouch, Math.max(I.crouch ? 1 : 0, this.reachLow || 0), dt * 6);
      const sprint = I.sprint && I.mz > 0.2 && H.stamina > 0.08 && !this.busy;
      let sp = (sprint ? 4.6 : I.guard ? 1.5 : 2.5) * this.speed * (0.45 + 0.55 * ctl) * (1 - this.crouch * 0.45);
      const legHurt = Math.max(H.dmg.legL, H.dmg.legR); sp *= 1 - legHurt * 0.004;
      if (sprint) H.stamina -= dt * 0.17;
      let vx = r.x * I.mx + f.x * I.mz, vz = r.z * I.mx + f.z * I.mz; const l = Math.hypot(vx, vz); if (l > 1) { vx /= l; vz /= l; }
      // concussed legs wander
      const w = clamp((H.stun - 0.3) * 1.6, 0, 1); vx = vx * sp + Math.sin(this.wob * 2.7) * w * 0.9; vz = vz * sp + Math.cos(this.wob * 2.1 + 1) * w * 0.9;
      if (this.lunge > 0) { vx += f.x * this.lunge; vz += f.z * this.lunge; this.lunge = Math.max(0, this.lunge - dt * 9); }
      if (this.step2 && !I.mx && !I.mz) { vx += this.step2.x; vz += this.step2.z; }
      this.vel = V(vx, 0, vz);
      const g = held ? 1 : 0, grip = (1 - this.stagger * 0.85);
      const bob = Math.sin(this.wob * 5) * 0.006 + (w ? Math.sin(this.wob * 6.3) * 0.035 * w - 0.05 * w : 0);
      dH.enabled = true; dH.t = V(P.p.x, this.gy + 0.945 - this.crouch * 0.33 + bob, P.p.z); dH.tv = this.vel;
      dH.k = V(0, 15000, 0); dH.d = V(1500, 1500, 1500); const hf = 620 * grip * g * (0.4 + ctl * 0.6);
      dH.max = V(hf, (this.jumpT > 0 ? 0 : 2300) * g * (0.35 + 0.65 * ctl), hf); dH.minY = this.jumpT > 0 ? 0 : -260 * g;
      // chest is carried above the feet
      dC.enabled = true; dC.t = V(P.p.x + f.x * this.lean * 0.32, 0, P.p.z + f.z * this.lean * 0.32); dC.tv = this.vel; dC.k = V(1600 * g, 0, 1600 * g); dC.d = V(240 * g, 0, 240 * g); const cf = 330 * grip * g * ctl; dC.max = V(cf, 0, cf);
      const lead = V(vx, 0, vz), lf = (lead.x * f.x + lead.z * f.z), ls = (lead.x * r.x + lead.z * r.z);
      this.lean = lerp(this.lean, clamp(lf * 0.045 + this.crouch * 0.42 + (this.punchLean || 0) + H.pain * 0.16 + (H.liver > 0 ? 0.25 : 0), -0.2, 0.75), clamp(dt * 10, 0, 1));
      this.side = lerp(this.side, clamp(ls * 0.035 + I.lean * 0.32, -0.4, 0.4), clamp(dt * 10, 0, 1));
      const Y = qy(this.yaw), up = held ? 1 : 0.25; this.uHip.t = qmul(Y, qmul(qy(this.twist * 0.35), qmul(qx(this.lean * 0.4), qz(this.side * 0.5)))); this.uChest.t = this.chestT = qmul(Y, qmul(qy(this.twist), qmul(qx(this.lean), qz(this.side))));
      this.uHip.scale = up * (0.3 + 0.7 * ctl) * (1 - this.stagger * 0.5); this.uChest.scale = up * (0.25 + 0.75 * ctl) * (1 - this.stagger * 0.7);
      this.j.waist.target = qmul(qy(this.twist * 0.32), qx(this.lean * 0.3)); this.j.spine.target = qmul(qy(this.twist * 0.33), qx(this.lean * 0.3));
      // jump
      if (this.jumpT > 0) this.jumpT -= dt;
      else if (I.jump && this.support && H.stamina > 0.12 && !this.jumpPrev) { H.stamina -= 0.1; this.jumpT = 0.35; for (const b of this.bodies) b.v.y += 3.1; this.coyote = 0; }
      this.jumpPrev = I.jump;
      // balance
      let foot = 0, cx = 0, cz = 0; for (const L of this.legs) if (L.state !== 'kick') { cx += L.body.p.x; cz += L.body.p.z; foot++; }
      if (foot) { cx /= foot; cz /= foot; }
      const off = foot ? Math.hypot(P.p.x - cx, P.p.z - cz) : 0;
      let drain = 0; const over = tilt - Math.max(0, this.lean); if (over > 0.6) drain += (over - 0.6) * 5; if (off > 0.42) drain += (off - 0.42) * 5; if (P.p.y < this.gy + 0.5 && this.crouch < 0.1) drain += 3;
      if (!held && this.jumpT <= 0) drain += P.p.y < this.gy + 0.85 ? 2.5 : 0.4; if (H.stun > 0.6) drain += (H.stun - 0.6) * 0.9;
      this.bal = clamp(this.bal + dt * (drain > 0 ? -drain : 0.7 * ctl), 0, 1);
      if (this.bal <= 0) this.fall('balance');
    } else if (this.mode === 'down') {
      dH.enabled = dC.enabled = false; this.uHip.scale = this.uChest.scale = 0; this.crouch = 0.5; this.reachLow = 0;
      this.j.waist.target = qx(0.25); this.j.spine.target = qx(0.25);
      if (H.liver <= 0 && !H.ko && !this.noRise && this.modeT > 0.9 + H.stun * 2.2 + H.pain * 0.9 && H.stun < 0.7) { this.mode = 'getup'; this.modeT = 0; const cf = qrot(P.q, V(0, 1, 0)); if (Math.hypot(cf.x, cf.z) > 0.4 && this.dummy) this.yaw = Math.atan2(cf.x, cf.z); this.emit('getup'); }
    } else { // getup
      const T = 1.25 + H.pain * 0.5 + H.stun * 0.6, t = clamp(this.modeT / T, 0, 1), s = smooth(t);
      dH.enabled = true; dH.t = V(P.p.x, lerp(0.3, 0.93, smooth((t - 0.25) / 0.75)) + (this.gy || 0), P.p.z); dH.tv = V(); dH.k = V(0, 7000, 0); dH.d = V(260, 900, 260); dH.max = V(260, 1500, 260); dH.minY = 0;
      dC.enabled = true; dC.t = V(P.p.x + f.x * 0.12 * (1 - s), 0, P.p.z + f.z * 0.12 * (1 - s)); dC.tv = V(); dC.k = V(900 * s, 0, 900 * s); dC.d = V(120, 0, 120); dC.max = V(260, 0, 260);
      this.lean = 0.9 * (1 - s) + 0.1; const Y = qy(this.yaw); this.uHip.t = qmul(Y, qx(this.lean * 0.6)); this.uChest.t = this.chestT = qmul(Y, qx(this.lean)); this.uHip.scale = 0.25 + 0.6 * s; this.uChest.scale = 0.25 + 0.6 * s;
      this.crouch = 1 - s; this.vel = V();
      if (t >= 1) { if (P.p.y > this.gy + 0.68 && tilt < 0.7) { this.mode = 'stand'; this.modeT = 0; this.bal = 0.7; this.coyote = 0.3; } else if (this.modeT > T + 1.2) { this.fall('slip'); } }
    }
  }

  // ---------- legs: step planner + two-bone IK ----------
  legsUpdate(dt, ctl) {
    const P = this.b.pelvis, f = this.fwd, lft = V(f.z, 0, -f.x), v = P.v, I = this.input, H = this.health;
    if (this.mode === 'down') {
      for (const l of this.legs) { l.drive.enabled = false; if (!H.ko) { const k = 0.5 + 0.4 * Math.sin(this.wob * 1.7 + l.side); this.j['hip' + l.s].target = qx(-0.5 - k * 0.5); this.j['knee' + l.s].target = qx(0.7 + k * 0.6); this.j['ankle' + l.s].target = Q(); } }
      return;
    }
    const sp = Math.hypot(v.x, v.z), fast = sp > 3;
    const home = (l, lead) => { const st = clamp(1 - sp * 0.35, 0, 1), w = 0.115 + st * 0.035 + this.crouch * 0.05; return V(P.p.x + lft.x * l.side * w + f.x * l.side * 0.11 * st + v.x * lead, this.gy || 0, P.p.z + lft.z * l.side * w + f.z * l.side * 0.11 * st + v.z * lead); };
    // kick
    if (I.kick && !this.kickPrev && this.mode === 'stand' && this.support && H.stamina > 0.12 && !this.legs.some((l) => l.state === 'kick') && !(this.kickCd > 0)) {
      const l = this.legs[1]; l.state = 'kick'; l.t = 0; l.type = 'kick'; H.stamina -= 0.12; this.kickCd = 0.75; this.emit('swing', { kick: true });
      const o = this.legs[0]; if (o.state === 'swing') { o.state = 'plant'; o.plant = V(o.body.p.x, o.body.p.y, o.body.p.z); }
    }
    this.kickPrev = I.kick; this.kickCd = (this.kickCd || 0) - dt;
    // decide on a step
    const planted = this.legs.filter((l) => l.state === 'plant'), swinging = this.legs.find((l) => l.state === 'swing');
    if (!this.legs.some((l) => l.state === 'kick') && this.jumpT <= 0) {
      const ready = !swinging || (fast && swinging.t / swinging.dur > 0.6);
      if (ready && planted.length) {
        let best = null, e = 0;
        for (const l of planted) { const d = distXZ(l.body.p, home(l, 0.06)); const x = d + (l !== this.lastStep ? 0.05 : 0); if (x > e) { e = x; best = l; } }
        const th = sp > 0.5 || this.stagger > 0.1 ? 0.17 : 0.2;
        if (best && e > th) { best.state = 'swing'; best.t = 0; best.dur = clamp(0.27 - sp * 0.025, 0.16, 0.27) / (0.55 + 0.45 * ctl); best.from = V(best.body.p.x, best.body.p.y, best.body.p.z); this.lastStep = best; }
      }
    }
    for (const l of this.legs) {
      const F = l.body, D = l.drive; let t; l.hot = Math.max(0, l.hot - dt); l.t += dt;
      if (l.state === 'swing') {
        const u = clamp(l.t / l.dur, 0, 1), to = home(l, Math.max(0, l.dur - l.t) + 0.1 + (fast ? 0.05 : 0.02)); l.to = to;
        t = lerpV(l.from, to, smooth(u)); t.y = (this.gy || 0) + 0.045 + Math.sin(u * PI) * (0.09 + sp * 0.03); D.enabled = true; D.k = V(2600, 2600, 2600); D.d = V(85, 85, 85); D.max = V(420, 420, 420); D.tv = V();
        if (u >= 1) { l.state = 'plant'; l.plant = V(F.p.x, 0, F.p.z); this.emit('step', { p: F.p, sp }); }
      } else if (l.state === 'kick') {
        const aim = this.aimPoint(1.05, true), hip = this.b['thigh' + l.s].world(V(0, 0.21, 0)); const dir = norm(sub(aim, hip));
        if (l.t < 0.17) { t = add(hip, add(mul(dir, 0.2), V(-f.x * 0.25, -0.45, -f.z * 0.25))); } else if (l.t < 0.42) { t = mad(hip, dir, Math.min(0.92, dist(aim, hip) + 0.2)); l.hot = 0.05; } else { t = home(l, 0.05); t.y += 0.15; }
        D.enabled = true; D.k = V(4200, 4200, 4200); D.d = V(80, 80, 80); const m = 820 * this.strength * ctl; D.max = V(m, m, m); D.tv = V();
        this.punchLean = l.t < 0.45 ? -0.16 : 0;
        if (l.t > 0.55) { l.state = 'swing'; l.t = 0; l.dur = 0.2; l.from = V(F.p.x, F.p.y, F.p.z); this.punchLean = 0; }
      } else {
        t = V(l.plant.x, (this.gy || 0) + 0.045, l.plant.z); if (distXZ(F.p, l.plant) > 0.2) { l.plant = V(F.p.x, 0, F.p.z); }
        if (this.mode === 'getup') t = home(l, 0); if (this.mode === 'getup') t.y += 0.045;
        D.enabled = this.jumpT <= 0; D.k = V(1500, 900, 1500); D.d = V(60, 40, 60); const m = this.mode === 'getup' ? 260 : 190; D.max = V(m, 60, m); D.tv = V();
      }
      D.t = t; this.ikLeg(l, t);
    }
  }
  ikLeg(l, foot) {
    const P = this.b.pelvis, S = P.world(this.j['hip' + l.s].la), f = this.fwd, Y = qy(this.yaw), ank = add(foot, qrot(Y, V(0, 0.045, -0.05)));
    const pole = add(f, V(f.z * l.side * 0.25, 0, -f.x * l.side * 0.25)), k = ik2(S, ank, pole, T1, T2);
    const X = norm(cross(k.u, k.v)), qu = basisDown(k.u, X), qv = basisDown(k.v, X);
    this.j['hip' + l.s].target = qmul(qinv(P.q), qu); this.j['knee' + l.s].target = qmul(qinv(qu), qv);
    const pt = l.state === 'swing' ? Math.sin(clamp(l.t / l.dur, 0, 1) * PI) * 0.35 : 0;
    this.j['ankle' + l.s].target = qmul(qinv(this.b['shin' + l.s].q), l.state === 'kick' ? qmul(qv, qx(-0.1)) : qmul(Y, qx(pt)));
  }

  // ---------- aiming ----------
  get eye() { const p = this.b.pelvis.p; return V(p.x, (this.gy || 0) + 1.62 - this.crouch * 0.42, p.z); }
  get aimDir() { const { pitch } = this.input, c = Math.cos(pitch), y = this.input.yaw; return V(Math.sin(y) * c, Math.sin(pitch), Math.cos(y) * c); }
  // Where a strike goes: along the view ray, nudged onto whichever body part of the enemy is closest to it.
  aimPoint(reach, kick) {
    const e = this.eye, d = this.aimDir, E = this.enemy; let best = null, bs = 0.62;
    if (kick) { e.y -= 0.35; }
    if (E) for (const n of kick ? ['head', 'chest', 'abdomen', 'pelvis', 'thighL', 'thighR', 'shinL', 'shinR'] : ['head', 'jaw', 'chest', 'abdomen', 'pelvis']) {
      const p = E.b[n].p, v = sub(p, e), l = len(v); if (l > 2.1) continue;
      let a = Math.acos(clamp(dot(v, d) / l, -1, 1)); if (n === 'jaw') a -= 0.05; if (a < bs) { bs = a; best = p; this.aimPart = n; }
    }
    if (!best) { this.aimPart = null; return mad(e, d, reach); }
    const l = dist(best, e); return lerpV(mad(e, d, l), best, 0.8);
  }

  // ---------- arms: guard, punches, grabs, throws ----------
  armsUpdate(dt, ctl) {
    const I = this.input, H = this.health, C = this.b.chest, f = this.fwd, lft = V(f.z, 0, -f.x), stand = this.mode === 'stand';
    let twist = 0, lean = 0; this.busy = false; this.reachLow = 0; this.step2 = null;
    const near = this.enemy && this.enemy.conscious && dist(this.enemy.pos, this.pos) < 4, head = this.b.head.p;
    const two = this.hands[0].held && this.hands[0].held.item === this.hands[1].held?.item ? this.hands[0].held.item : null;
    const ball = this.hands.find((h) => h.held?.item.kind === 'ball')?.held.item;
    // throw: hold to load, let go to release
    const any = this.hands.some((h) => h.held);
    if (stand && I.throw && any) { this.throwT = Math.min(0.8, this.throwT + dt); this.loading = true; }
    else if (this.loading) { this.loading = false; if (stand) this.throwHeld(this.throwT / 0.8); this.throwT = 0; }
    if (this.clutch && (this.clutch.t -= dt) <= 0) this.clutch = null;

    for (const h of this.hands) {
      const side = h.side, S = C.world(this.j['shoulder' + h.s].la), press = side > 0 ? I.left : I.right, grab = side > 0 ? I.grabL : I.grabR, D = h.drive;
      const loc = (x, y, z) => add(S, V(lft.x * x * side + f.x * z, y, lft.z * x * side + f.z * z)); // out, up, forward from the shoulder
      let t, k = 1100, d = 55, max = 260, pole = V(lft.x * side * 0.55 - f.x * 0.2, -1, lft.z * side * 0.55 - f.z * 0.2), tv = V();
      h.hot = Math.max(0, h.hot - dt); h.t += dt; const armed = h.held && h.held.item.weapon;
      if (!stand) {
        h.state = 'idle'; h.prev = press; h.gprev = grab;
        if (this.mode === 'down' || H.ko) {
          D.enabled = false;
          if (this.clutch && !H.ko) { t = this.b[this.clutch.part].world(this.clutch.local); D.enabled = true; D.t = t; D.k = V(500, 500, 500); D.d = V(30, 30, 30); D.max = V(90, 90, 90); D.tv = V(); this.ikArm(h, S, t, pole); }
          else { this.j['shoulder' + h.s].target = qmul(qx(-0.8), qz(side * 0.6)); this.j['elbow' + h.s].target = qx(-1.1); this.j['wrist' + h.s].target = Q(); }
          continue;
        }
        t = this.modeT < 0.55 ? V(S.x + f.x * 0.28 + lft.x * side * 0.12, 0.06 + (this.gy || 0), S.z + f.z * 0.28 + lft.z * side * 0.12) : loc(0.02, -0.12, 0.3); max = 320;
      } else {
        // --- grabbing ---
        if (grab && !h.gprev) { if (h.held) { this.release(h); h.state = 'recover'; h.t = 0; } else { h.state = 'reach'; h.t = 0; h.want = this.findGrab(h); } }
        // --- punching ---
        if (press && !h.prev && (h.state === 'idle' || h.state === 'recover') && H.stamina > 0.04 && !(ball && h.held)) { h.state = 'wind'; h.t = 0; h.fx = h.fy = 0; }
        if (h.state === 'wind') {
          h.fx = h.fx * (1 - dt * 2.5) + I.dx; h.fy = h.fy * (1 - dt * 2.5) + I.dy; this.busy = true;
          if (!press && h.t > 0.07 || h.t > 1.4) {
            h.charge = clamp((h.t - 0.09) / 0.45, 0, 1); h.state = 'punch'; const ax = Math.abs(h.fx), ay = Math.abs(h.fy);
            h.type = I.type || (Math.max(ax, ay) < 0.085 ? 'straight' : ax > ay ? 'hook' : h.fy > 0 ? 'upper' : 'over'); h.t = 0; h.start = sub(h.body.p, S); h.hitDone = false; h.hot = 0.3;
            H.stamina -= (armed ? 0.1 : 0.055) + h.charge * 0.05; this.lunge = 0.5 + h.charge * 0.9; this.emit('swing', { charge: h.charge, hand: h });
          }
        }
        h.prev = press; h.gprev = grab;
        const guard = I.guard;
        if (h.state === 'wind') {
          const c = clamp(h.t / 0.4, 0, 1); t = armed ? loc(0.16, 0.18 + c * 0.1, -0.05 - c * 0.12) : loc(0.09 + c * 0.06, -0.12 + c * 0.04, 0.12 - c * 0.2); twist -= side * -(0.25 + c * 0.4); max = 420; k = 1700;
          if (armed) pole = V(lft.x * side, -0.2, lft.z * side);
        } else if (h.state === 'punch') {
          this.busy = true; const dur = (armed ? 0.2 : 0.13) + (h.type === 'straight' ? 0 : 0.035), u = clamp(h.t / dur, 0, 1), e = u * u * (2.2 - 1.2 * u);
          const aim = this.aimPoint(0.95), ad = norm(sub(aim, S)); let end = mad(aim, ad, 0.16); const el = dist(end, S), cap = 0.74; if (el > cap) end = mad(S, ad, cap);
          const st = add(S, h.start); t = lerpV(st, end, e); const arc = Math.sin(Math.min(1, u) * PI);
          if (h.type === 'hook' || (armed && h.type === 'straight')) { t = add(t, V(lft.x * side * 0.34 * arc, 0.03 * arc, lft.z * side * 0.34 * arc)); pole = V(lft.x * side, 0.05, lft.z * side); if (u > 0.6) t = add(t, mul(lft, -side * 0.35 * (u - 0.6) / 0.4)); }
          else if (h.type === 'upper') { t.y -= 0.3 * arc; if (u > 0.55) t.y += 0.3 * (u - 0.55) / 0.45; }
          else if (h.type === 'over') { t.y += 0.3 * arc; pole = V(lft.x * side, 0.4, lft.z * side); }
          k = 5200; d = 62; max = (620 + h.charge * 560) * this.strength; twist -= side * (0.5 + h.charge * 0.18) * smooth(u * 1.6); lean += 0.16 + h.charge * 0.08; h.hot = 0.06;
          if (h.t > dur + 0.07) { h.state = 'recover'; h.t = 0; }
        } else if (h.state === 'reach') {
          const w = h.want; let p = null;
          if (w && !(w.item.heldBy && w.item.heldBy !== this && w.item.kind !== 'body')) p = w.item.world(w.local);
          if (p && dist(p, S) < 2.1) { const gx = p.x - this.pos.x, gz = p.z - this.pos.z, gd = Math.hypot(gx, gz), gs = clamp((gd - 0.36) * 5, 0, 1) * 2.1 / (gd || 1); this.step2 = V(gx * gs, 0, gz * gs); if (p.y < (this.gy || 0) + 0.75) this.reachLow = clamp((1.0 - p.y) / 0.62, 0, 1.3); lean += this.reachLow * 0.35; twist -= side * 0.35; } else p = this.aimPoint(0.7);
          const v = sub(p, S), l = len(v); t = l > 0.7 ? mad(S, v, 0.7 / l) : p; k = 2200; max = 420;
          if (h.t > 0.06) this.tryAttach(h); if (h.t > 1.3 && h.state === 'reach') { h.state = 'recover'; h.t = 0; }
        } else {
          if (h.state === 'recover' && h.t > 0.16) { h.state = 'idle'; h.t = 0; }
          if (guard && !armed) { t = V(head.x + f.x * 0.17 + lft.x * side * 0.07, head.y - 0.03 - (side < 0 ? 0.02 : 0), head.z + f.z * 0.17 + lft.z * side * 0.07); k = 2400; max = 420; pole = V(lft.x * side * 0.25, -1, lft.z * side * 0.25); }
          else if (h.held && !armed && h.held.item.kind !== 'ball') { t = loc(-0.02, -0.12, h.held.item.kind === 'body' ? 0.36 : 0.32); max = 480; k = 1600; }
          else if (armed) t = loc(0.06, -0.14, 0.3);
          else if (near || I.guard) t = side > 0 ? loc(-0.03, -0.02, 0.36) : loc(-0.05, -0.05, 0.25);
          else { const sw = Math.sin(this.wob * 6) * clamp(Math.hypot(this.vel?.x || 0, this.vel?.z || 0) * 0.05, 0, 0.16) * side; t = loc(0.07, -0.42, 0.12 + sw); max = 160; k = 600; }
          // breathing + concussed sway
          t.y += Math.sin(this.wob * 3.1 + side) * 0.006 * (1.5 - H.stamina); if (H.stun > 0.3) { t.y -= (H.stun - 0.3) * 0.35; }
          const other = this.hands[side > 0 ? 1 : 0];
          if (ball && (h.held?.item === ball || (!h.held && other.held?.item === ball))) { // two hands on the ball
            const L = this.throwT > 0 ? smooth(this.throwT / 0.4) : 0, c = add(C.p, V(f.x * lerp(0.36, 0.1, L), lerp(0.02, 0.5, L), f.z * lerp(0.36, 0.1, L)));
            t = mad(c, lft, side * 0.14); k = 2200; max = 420; if (!h.held) { t = mad(ball.p, lft, side * 0.13); if (dist(h.body.p, ball.p) < 0.22) this.attach(h, ball, mad(ball.p, lft, side * 0.118)); }
          } else if (h.held && this.throwT > 0) { t = loc(0.12, 0.28, -0.15); max = 420; k = 1700; }
          if (this.clutch && !h.held && !guard && this.clutch.t > 0 && (this.clutch.hand === undefined || this.clutch.hand === side)) { t = this.b[this.clutch.part].world(this.clutch.local); max = 260; }
        }
      }
      h.target = t; h.open = approach(h.open, h.state === 'reach' || (h.held && h.held.item.kind === 'ball') ? 1 : h.held ? 0.4 : this.busy || near || I.guard ? 0 : 0.5, dt * 9);
      const s = ctl * this.strength * (H.broken['arm' + h.s] ? 0.3 : 1) * (0.55 + 0.45 * clamp(H.stamina * 3, 0, 1)); D.enabled = true; D.t = t; D.tv = tv; D.k = V(k, k, k); D.d = V(d, d, d); const m = max * s; D.max = V(m, m, m);
      this.ikArm(h, S, t, pole); this.checkHold(h);
    }
    if (stand) { this.twist = lerp(this.twist, clamp(twist, -0.75, 0.75), clamp(dt * 22, 0, 1)); if (!this.legs.some((l) => l.state === 'kick')) this.punchLean = lerp(this.punchLean || 0, lean, clamp(dt * 14, 0, 1)); }
  }
  ikArm(h, S, t, pole) {
    const k = ik2(S, t, pole, L1, L2), X = norm(cross(k.v, k.u)), qu = basisDown(k.u, X), qv = basisDown(k.v, X);
    this.j['shoulder' + h.s].target = qmul(qinv(this.b.chest.q), qu); this.j['elbow' + h.s].target = qmul(qinv(qu), qv);
    this.j['wrist' + h.s].target = h.held?.item.weapon ? qx(-0.1) : Q();
  }
  headUpdate(dt, ctl) {
    const I = this.input, H = this.health, C = this.b.chest;
    if (this.mode === 'down') { this.j.neck.target = qx(H.ko ? 0 : 0.35); } else {
      const droop = H.stun * 0.45 + H.pain * 0.15, sway = H.stun > 0.35 ? Math.sin(this.wob * 3.3) * 0.25 * H.stun : 0;
      const L = qmul(qy(this.yaw + clamp(wrapPi(I.yaw - this.yaw), -0.8, 0.8)), qmul(qx(clamp(-I.pitch * 0.7 + droop + (I.guard ? 0.18 : 0.05), -0.7, 0.8)), qz(sway)));
      this.j.neck.target = qmul(qinv(C.q), L);
    }
    const eff = this.hands.some((h) => h.state === 'punch') ? 0.1 : 0, breath = H.stamina < 0.45 ? (0.45 - H.stamina) * (0.35 + 0.2 * Math.sin(this.wob * 9)) : 0;
    this.jawOpen = lerp(this.jawOpen, clamp(eff + breath + H.pain * 0.22 + this.stagger * 0.15, 0, 0.4), clamp(dt * 14, 0, 1)); this.j.jaw.target = qx(H.ko ? 0.3 : this.jawOpen);
  }

  // ---------- holding things ----------
  findGrab(h) {
    const S = this.eye, d = this.aimDir, f = this.fwd; let best = null, bs = 1e9;
    for (const b of this.world.bodies) {
      if (b.owner === this || !b.active || (b.heldBy && b.kind !== 'body')) continue;
      const g = b.grip ? b.world(b.grip) : b.p, v = sub(g, S), flat = V(v.x, 0, v.z), l = len(flat); if (l > 1.6 || Math.abs(v.y) > 1.8) continue;
      const a = l < 0.35 ? 0 : Math.acos(clamp(dot(flat, f) / (l || 1), -1, 1)); if (a > 1.1) continue;
      if (b.kind === 'body') { if (!/chest|head|arm|abdomen|foot|shin/.test(b.part)) continue; const c = Math.acos(clamp(dot(v, d) / (len(v) || 1), -1, 1)); if (c > 0.6 || l > 1) continue; }
      const sc = a + l * 0.8 + (b.kind === 'body' ? 0.5 + Math.acos(clamp(dot(v, d) / (len(v) || 1), -1, 1)) : 0); if (sc < bs) { bs = sc; best = b; }
    }
    return best && { item: best, local: best.grip || V() };
  }
  tryAttach(h) {
    const w = h.want, p = h.body.p;
    if (w && w.item.grip && !w.item.heldBy) { if (dist(p, w.item.world(w.item.grip)) < 0.24) this.attach(h, w.item, w.item.world(w.item.grip)); return; }
    let best = null, bd = 0.085; const thing = w && w.item.kind !== 'body';
    for (const b of this.world.bodies) {
      if ((thing && b.kind === 'body') || b.owner === this || !b.active || (b.heldBy && b.kind !== 'body')) continue; if (dist(b.p, p) > b.radius + 0.25) continue;
      for (const c of b.colliders) {
        let q; if (c.t === 0) { const ab = sub(c.wb, c.wa), L = dot(ab, ab), u = L < 1e-9 ? 0 : clamp(dot(sub(p, c.wa), ab) / L, 0, 1), m = mad(c.wa, ab, u), v = sub(p, m); q = mad(m, norm(v), c.r); if (len(v) < c.r) { q = p; } }
        else { const l = b.local(p); q = b.world(V(clamp(l.x, -c.h.x, c.h.x), clamp(l.y, -c.h.y, c.h.y), clamp(l.z, -c.h.z, c.h.z))); }
        const d = dist(p, q) - 0.045; if (d < bd) { bd = d; best = { b, q }; }
      }
    }
    if (best) this.attach(h, best.b, best.q);
  }
  attach(h, item, point) {
    if (h.held) return; item.wake(); const wp = item.weapon, person = item.kind === 'body', o = { maxForce: person ? 900 : 2600 };
    if (wp) Object.assign(o, { k: 90, d: 3.5, max: 70, target: qx(1.95) }); else if (item.kind !== 'ball') Object.assign(o, { d: 1.5, k: 0 });
    const la = item.kind === 'ball' ? V(-h.side * 0.03, -0.01, 0) : V(0, -0.01, 0.005), j = this.world.addJoint(new Joint(h.body, item, la, item.local(point), o)); j.passive = 0.2;
    h.held = { item, j, t: 0 }; if (!person) { item.heldBy = this; } item.lastHolder = this; h.state = 'idle'; h.t = 0; this.emit('grab', { item, hand: h });
  }
  checkHold(h) {
    const g = h.held; if (!g) return; g.t += this.dt; const a = h.body.world(g.j.la), b = g.item.world(g.j.lb), slip = dist(a, b);
    if (g.t > 0.35 && slip > (g.item.kind === 'body' ? 0.16 : 0.22) || g.t > 0.3 && this.health.stun > 0.9 || (g.item.kind === 'body' && g.t > 4.5)) this.release(h);
  }
  release(h) {
    const g = h.held; if (!g) return; h.held = null; this.world.remove(this.world.joints, g.j);
    if (g.item.heldBy === this && !this.hands.some((o) => o.held?.item === g.item)) g.item.heldBy = null; g.item.freeT = this.game?.time || 0;
  }
  dropAll() { for (const h of this.hands) this.release(h); }
  throwHeld(c) {
    const items = new Set(this.hands.filter((h) => h.held).map((h) => h.held.item)), d = this.aimDir;
    for (const it of items) {
      for (const h of this.hands) if (h.held?.item === it) { this.release(h); h.state = 'recover'; h.t = 0; }
      if (it.kind === 'body') { it.impulse(mul(d, 40 + 60 * c), it.p); this.emit('throw', { item: it, c }); continue; }
      let v = this.game?.shotAssist?.(this, it, c); if (!v) { const s = (6 + 9 * c) / Math.max(1, Math.sqrt(it.mass / 1.4)) * this.strength; v = mad(V(0, 0.9 + c, 0), d, s); }
      it.v = v; it.w = it.weapon ? mul(cross(V(0, 1, 0), d), 9) : mul(cross(V(0, 1, 0), d), -7); it.thrownBy = this; it.thrownT = this.game?.time || 0; this.emit('throw', { item: it, c });
    }
  }
  // Knock-on effects of being hit, after Health has scored it.
  react(res, dir, part, by) {
    const p = res.power; if (p <= 0) return; this.lastHitBy = by || this.lastHitBy;
    if (part === 'head' || part === 'jaw') this.neckLoose = Math.min(1, this.neckLoose + p * 1.3);
    this.stagger = Math.min(1, this.stagger + p * (part === 'head' || part === 'jaw' ? 0.55 : 0.4)); this.bal -= p * (/thigh|shin|foot/.test(part) ? 0.42 : 0.3);
    if (p > 0.25) for (const h of this.hands) if (h.state === 'wind' || h.state === 'reach') { h.state = 'recover'; h.t = 0; }
    if (p > 0.85 && Math.random() < p * 0.5) { const h = this.hands[Math.random() < 0.5 ? 0 : 1]; if (h.held && h.held.item.kind !== 'body') this.release(h); }
    const spots = { nose: ['head', V(0, -0.02, 0.13)], eyeL: ['head', V(0.04, 0.02, 0.12)], eyeR: ['head', V(-0.04, 0.02, 0.12)], jaw: ['jaw', V(0, -0.01, 0.06)], gut: ['abdomen', V(-0.06, 0, 0.12)], chest: ['chest', V(0, -0.05, 0.14)] };
    if (p * 0.5 + this.health.pain > 0.62 && spots[res.zone] && Math.random() < 0.6) { const s = spots[res.zone]; this.clutch = { part: s[0], local: s[1], t: 0.9 + p, hand: Math.random() < 0.5 ? 1 : -1 }; }
    for (const e of res.ev) this.onInjury(e);
  }
}

export const blankInput = () => ({ mx: 0, mz: 0, yaw: 0, pitch: 0, dx: 0, dy: 0, left: false, right: false, grabL: false, grabR: false, guard: false, crouch: false, sprint: false, jump: false, kick: false, throw: false, lean: 0, type: null });

// Two-bone IK: returns unit directions of the upper (u) and lower (v) segment.
export function ik2(S, T, pole, a, b) {
  let d = sub(T, S), l = len(d); if (l < 1e-4) { d = V(0, -1, 0); l = 1e-4; } const n = mul(d, 1 / l); l = clamp(l, Math.abs(a - b) + 0.03, (a + b) * 0.995);
  const p = norm(sub(pole, mul(n, dot(pole, n)))), ca = clamp((a * a + l * l - b * b) / (2 * a * l), -1, 1), sa = Math.sqrt(1 - ca * ca), u = add(mul(n, ca), mul(p, sa));
  const E = mul(u, a); return { u, v: norm(sub(mul(n, l), E)) };
}
// Orientation whose local -Y runs along dir with hinge axis X.
function basisDown(dir, X) { const Y = mul(dir, -1), x = norm(sub(X, mul(Y, dot(X, Y)))); return qbasis(x, Y, cross(x, Y)); }

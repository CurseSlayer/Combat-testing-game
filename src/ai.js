// Opponents drive exactly the same input struct a player does: they get no scripted hits.
import { V, sub, dist, distXZ, len, dot, clamp, wrapPi, rand, lerp } from './math.js';
import { HOOP, PILLARS, CARS, ROOM } from './arena.js';

const COMBOS = [
  [['left', 'straight', 'head']], [['left', 'straight', 'head'], ['right', 'straight', 'jaw']], [['left', 'straight', 'head'], ['left', 'hook', 'jaw']],
  [['left', 'straight', 'head'], ['right', 'straight', 'head'], ['left', 'hook', 'jaw']], [['right', 'over', 'jaw']], [['left', 'hook', 'abdomen'], ['right', 'upper', 'jaw']], [['left', 'hook', 'abdomen'], ['left', 'hook', 'jaw']],
  [['right', 'straight', 'chest'], ['left', 'hook', 'jaw'], ['right', 'hook', 'jaw']], [['right', 'upper', 'jaw']], [['kick']], [['left', 'straight', 'head'], ['kick']],
];
const LV = [{ react: 0.36, block: 0.25, gap: [0.8, 1.7], hold: 0.03, noise: 0.13, turn: 5 }, { react: 0.24, block: 0.5, gap: [0.3, 0.95], hold: 0.12, noise: 0.075, turn: 7 }, { react: 0.15, block: 0.72, gap: [0.12, 0.55], hold: 0.2, noise: 0.04, turn: 9 }];

export class Brain {
  constructor(f, game, level) { this.f = f; this.g = game; this.passive = level < 0; this.L = LV[Math.max(0, level)]; this.reset(); }
  reset() { this.q = null; this.next = rand(0.6, 1.4); this.def = 0; this.think = 0; this.orbit = Math.random() < 0.5 ? 1 : -1; this.fetch = null; this.shot = 0; this.nx = this.ny = 0; this.duck = 0; this.back = 0; this.leanV = 0; this.grabCd = 2; }
  look(p, dt, k = 1) {
    const I = this.f.input, e = this.f.eye, v = sub(p, e), y = Math.atan2(v.x, v.z), pt = Math.atan2(v.y, Math.hypot(v.x, v.z)), t = this.L.turn * k * dt;
    I.yaw = wrapPi(I.yaw + clamp(wrapPi(y + this.nx - I.yaw), -t, t)); I.pitch += clamp(pt + this.ny - I.pitch, -t, t);
  }
  go(p, sp = 1) { // world point -> local stick, steering round obstacles
    const f = this.f, P = f.pos; let x = p.x - P.x, z = p.z - P.z; const l = Math.hypot(x, z) || 1; x /= l; z /= l; const s = Math.min(1, l * 2) * sp;
    const push = (ox, oz, r) => { const dx = P.x - ox, dz = P.z - oz, d = Math.hypot(dx, dz); if (d < r && d > 0.01) { const k = (r - d) / r * 1.8; x += dx / d * k + -dz / d * k * 0.5 * this.orbit; z += dz / d * k + dx / d * k * 0.5 * this.orbit; } };
    for (const [a, b] of PILLARS) push(a, b, 1.05); for (const c of CARS) for (const o of [-1.4, 0, 1.4]) push(c.x, c.z + o, 1.6); push(-7.6, 0.4, 1);
    if (Math.abs(P.x) > ROOM.x - 0.9) x -= Math.sign(P.x) * 1.2; if (Math.abs(P.z) > ROOM.z - 0.9) z -= Math.sign(P.z) * 1.2;
    const F = f.fwd, m = Math.hypot(x, z) || 1; x = x / m * s; z = z / m * s; f.input.mz = x * F.x + z * F.z; f.input.mx = x * -F.z + z * F.x;
  }
  update(dt) {
    const f = this.f, I = f.input, g = this.g, L = this.L, H = f.health; I.left = I.right = I.kick = I.guard = I.crouch = I.sprint = I.throw = I.jump = false; I.grabL = I.grabR = false; I.mx = I.mz = 0; I.lean = 0; I.type = null;
    if (this.passive || !f.up) { this.q = null; if (this.passive && f.enemy) this.look(f.enemy.b.head.p, dt, 0.4); return; }
    this.think -= dt; if (this.think <= 0) { this.think = L.react; const n = L.noise * (1 + H.stun * 2.5); this.nx = rand(-n, n); this.ny = rand(-n, n); if (Math.random() < 0.12) this.orbit *= -1; }
    this.next -= dt; this.def -= dt; this.duck -= dt; this.back -= dt; this.grabCd -= dt; I.guard = this.def > 0; I.crouch = this.duck > 0; I.lean = this.def > 0 || this.duck > 0 ? this.leanV : 0;
    if (g.phase === 'end') { const c = f.enemy; if (c) this.look(c.b.head.p, dt, 0.5); return; }
    const E = f.enemy, ball = g.ball, hasBall = f.hands.some((h) => h.held?.item === ball), armed = f.hands.find((h) => h.held?.item.weapon);

    if (hasBall) return this.playBall(dt, E);
    if (g.mode === 'ball' && !ball.heldBy && !(g.ballReset > 0) && (!E || dist(E.pos, f.pos) > 1.5 || !E.up || Math.sin(g.time * 0.9 + f.team * 2) > 0)) return this.pick(ball, dt);
    if (this.fetch) { if (!this.fetch.active || this.fetch.heldBy || this.fetchT-- < 0) this.fetch = null; else return this.pick(this.fetch, dt); }
    if (!E) return;
    const d = distXZ(E.pos, f.pos), down = E.mode === 'down' || E.health.ko;
    // someone winding up at me? cover, slip or step out
    const threat = E.hands.some((h) => h.state === 'wind' || (h.state === 'punch' && h.t < 0.08)) && d < 1.35;
    if (threat && !this.saw) { this.saw = true; if (Math.random() < L.block * (1 - H.stun * 0.6)) { const r = Math.random(); this.delay = L.react * rand(0.3, 0.9); this.pending = r < 0.6 ? 'guard' : r < 0.78 ? 'duck' : r < 0.9 ? 'slip' : 'back'; } } if (!threat) this.saw = false;
    if (this.pending && (this.delay -= dt) <= 0) { if (this.pending === 'guard') this.def = rand(0.3, 0.7); else if (this.pending === 'duck') this.duck = 0.4; else if (this.pending === 'slip') { this.def = 0.35; this.leanV = Math.random() < 0.5 ? 1 : -1; } else this.back = 0.4; this.pending = null; }
    if (H.stun > 0.55 || H.stamina < 0.2) { this.def = Math.max(this.def, 0.2); this.back = Math.max(this.back, 0.15); }

    if (down) { this.look(E.b.head.p, dt, 0.5); this.q = null; if (d < 2.1) this.go(V(f.pos.x * 2 - E.pos.x, 0, f.pos.z * 2 - E.pos.z), 0.5); if (!armed && this.g.mode !== 'ball') this.seekWeapon(1.0); this.next = rand(0.3, 0.9); return; }
    // attack script
    if (this.q) {
      const s = this.q[0], T = s[0] === 'kick' ? 'pelvis' : s[2]; this.look(E.b[T].p, dt, 1.6); this.qt += dt;
      if (d > 0.82) this.go(E.pos, d > 1.15 ? 1 : 0.45);
      if (s[0] === 'kick') { if (this.qt < 0.1 && d < 1.35) I.kick = true; if (this.qt > 0.6) this.adv(); }
      else { const hd = 0.09 + L.hold * this.pw; I.type = s[1]; if (this.qt < hd) I[s[0]] = true; else if (this.qt > hd + 0.15) this.adv(); }
      if (H.stun > 0.7) this.q = null; return;
    }
    this.look(E.b[E.crouch > 0.5 ? 'head' : 'chest'].p, dt); if (this.leanV && this.def <= 0) this.leanV = 0;
    if (this.back > 0) this.go(V(f.pos.x * 2 - E.pos.x, 0, f.pos.z * 2 - E.pos.z), 1);
    else if (d > 3.2) { this.go(E.pos); I.sprint = d > 4.5; if (!armed) this.seekWeapon(0.25); }
    else {
      const want = H.stamina < 0.35 ? 1.9 : 1.35, a = Math.atan2(f.pos.x - E.pos.x, f.pos.z - E.pos.z) + this.orbit * 0.45; this.go(V(E.pos.x + Math.sin(a) * want, 0, E.pos.z + Math.cos(a) * want), 0.62);
      if (this.next <= 0 && H.stamina > 0.25 && this.def <= 0) {
        this.next = rand(...L.gap); this.pw = Math.random() < 0.4 ? rand(1, 2) : rand(0, 0.6); this.qt = 0; const side = armed ? (armed.side > 0 ? 'left' : 'right') : null;
        this.q = armed ? [[side, Math.random() < 0.5 ? 'over' : 'hook', Math.random() < 0.7 ? 'head' : 'chest']] : COMBOS[Math.random() * COMBOS.length | 0].slice(); if (armed) this.pw = rand(1, 2.4);
        if (f.hands[0].held && !armed) this.q = null;
      } else if (d < 0.8 && this.grabCd < 0 && !armed && Math.random() < 0.01) { I.grabL = true; this.grabCd = rand(4, 9); }
    }
    if (this.grabCd < 0 && f.hands[0].held?.item.kind === 'body' && f.hands[0].held.t > 1.4) { I.grabL = true; this.grabCd = rand(4, 9); }
  }
  adv() { this.q.shift(); this.qt = 0; if (!this.q.length) this.q = null; }
  seekWeapon(ch) { if (this.L === LV[0] || this.fetch || Math.random() > ch * 0.02) return; let b = null, bd = 3; for (const i of this.g.items) if (i.weapon && i.active && !i.heldBy) { const d = distXZ(i.p, this.f.pos); if (d < bd) { bd = d; b = i; } } if (b) { this.fetch = b; this.fetchT = 700; } }
  pick(b, dt) {
    const f = this.f, I = f.input, p = b.grip ? b.world(b.grip) : b.p, d = distXZ(p, f.pos); this.look(V(p.x, Math.max(p.y, 0.4), p.z), dt, 1.5); if (d > 0.42) this.go(p, clamp(d, 0.45, 1)); I.sprint = d > 2.5; this.gt = (this.gt || 0) + dt; const h = f.hands[1];
    if (d < 0.75 && !h.held && h.state !== 'reach' && this.gt > 0.5) { I.grabR = true; this.gt = 0; } if (h.held && h.held.item !== b && this.gt > 0.5) { I.grabR = true; this.gt = 0; } if (h.held?.item === b) this.fetch = null;
  }
  playBall(dt, E) {
    const f = this.f, I = f.input, H = V(HOOP.x, HOOP.y + 0.3, HOOP.z), d = distXZ(H, f.pos), press = E && E.up && dist(E.pos, f.pos) < 1.2; this.look(H, dt, 1.3);
    if (this.g.mode !== 'ball') { this.shot += dt; I.throw = this.shot > 0.3 && this.shot < 0.75; if (this.shot > 0.8) this.shot = 0; return; }
    if (d > (press ? 4.6 : 3.1) && !(this.shot > 0)) { const s = V(HOOP.x + clamp(f.pos.x, -1.5, 1.5), 0, HOOP.z + 2.7); this.go(s); I.sprint = d > 4.5; return; }
    this.shot += dt; const t = 0.55 + this.L.noise * this.ny * 6; if (this.shot < t) I.throw = true; if (this.shot > t + 0.25) this.shot = 0;
  }
}

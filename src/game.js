// Rules, hit resolution and match flow. Rendering, sound and HUD listen to events from here.
import { World } from './physics.js';
import { Fighter, blankInput } from './fighter.js';
import { Brain } from './ai.js';
import { buildArena, spawnItem, spawnBag, LOADOUT, HOOP, ROOM } from './arena.js';
import { V, sub, dist, distXZ, len, norm, mul, mad, dot, qinv, qrot, clamp, rand } from './math.js';

const ARM = /farm|hand/, LEG = /shin|foot/;
// How much of the body is behind a hit, as bare-fist equivalents: S = v * sqrt(mEff / 3) * hardness
const STRIKER = { hand: [3, 1], farm: [2.7, 0.85], uarm: [2.5, 0.6], foot: [4.6, 1], shin: [5, 1.05], thigh: [6, 0.75], head: [4, 1], jaw: [2, 0.4], chest: [5, 0.35], abdomen: [4, 0.25], pelvis: [5, 0.35] };
export const CAST = [
  { name: 'You', look: 0 }, { name: 'Dmitri', look: 1 }, { name: 'Vince', look: 2 }, { name: 'Marlowe', look: 3 },
];
export const TICK = 1 / 120;

export class Game {
  constructor() {
    this.world = new World(); this.world.filter = (a, b) => this.canTouch(a, b); this.world.onContact = (c) => this.contact(c);
    buildArena(this.world); this.fighters = []; this.brains = []; this.items = []; this.listeners = []; this.time = 0; this.hitsQ = []; this.cool = new Map(); this.last = new Map();
    this.bag = spawnBag(this.world, -7.6, 0.4); for (const [t, p, q] of LOADOUT) this.items.push(spawnItem(this.world, t, p, q)); this.ball = this.items[0];
    this.mode = 'demo'; this.phase = 'idle'; this.phaseT = 0; this.score = []; this.round = 1; this.count = 0; this.level = 1; this.paused = false;
  }
  on(f) { this.listeners.push(f); }
  event(type, src, data) { for (const f of this.listeners) f(type, src, data); }

  start(mode, level = 1) {
    for (const f of this.fighters) f.destroy(); this.fighters = []; this.brains = []; this.mode = mode; this.level = level; this.round = 1; this.cool.clear();
    const n = mode === 'brawl' ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const c = CAST[i], ai = mode === 'demo' || i > 0;
      const f = new Fighter(this.world, { ...c, name: mode === 'demo' && !i ? 'Ray' : c.name, game: this, team: i, chin: ai && mode !== 'demo' ? [0.85, 1, 1.2][level] : 1.05, strength: ai ? [0.85, 1, 1.12][level] : 1.05, speed: ai ? [0.9, 1, 1.08][level] : 1, dummy: ai });
      this.fighters.push(f); this.brains.push(ai ? new Brain(f, this, mode === 'yard' ? -1 : mode === 'demo' ? 1 : level) : null);
    }
    this.player = mode === 'demo' ? null : this.fighters[0]; this.score = this.fighters.map(() => 0); this.resetItems(); this.setup(); this.event('start', null, { mode });
  }
  setup() {
    const spots = this.mode === 'brawl' ? [[0, 2.6, Math.PI], [0, -2.6, 0], [-2.9, 0, Math.PI / 2], [2.9, 0, -Math.PI / 2]] : [[0, 1.7, Math.PI], [0, -1.1, 0]];
    this.fighters.forEach((f, i) => { const [x, z, y] = spots[i]; f.place(V(x, 0, z), y); f.input = { ...blankInput(), yaw: y }; this.brains[i]?.reset(); });
    this.count = 0; this.phase = this.mode === 'yard' || this.mode === 'demo' ? 'fight' : 'intro'; this.phaseT = 0; this.winner = null;
    if (this.phase === 'intro') this.event('intro', null, { round: this.round, mode: this.mode });
  }
  resetItems() { for (const b of this.items) { b.active = true; b.heldBy = null; b.broken = false; b.teleport(b.spawn.pos, b.spawn.quat); } if (this.mode === 'ball') this.ball.teleport(V(0, 1.2, 0.3)); }
  spawn(type, p) { const b = spawnItem(this.world, type, p); this.items.push(b); this.event('spawn', b); return b; }

  canTouch(a, b) {
    const A = a.owner, B = b.owner;
    if (A && A === B) {
      const x = ARM.test(a.part) ? a : ARM.test(b.part) ? b : null;
      if (!x) return LEG.test(a.part) && LEG.test(b.part) && a.part.slice(-1) !== b.part.slice(-1);
      const y = x === a ? b : a; return /chest|head|abdomen/.test(y.part) || (ARM.test(y.part) && y.part.slice(-1) !== x.part.slice(-1));
    }
    if (A && (b.heldBy === A || (b.lastHolder === A && this.time - (b.freeT ?? -9) < 0.3))) return false;
    if (B && (a.heldBy === B || (a.lastHolder === B && this.time - (a.freeT ?? -9) < 0.3))) return false;
    if (a.kind === 'chain' || b.kind === 'chain') return false;
    return !(a.heldBy && a.heldBy === b.heldBy);
  }

  // ---------- turning solver contacts into hits ----------
  contact(c) { if (c.vn0 < -1.1) this.hitsQ.push({ a: c.a, b: c.b, v: -c.vn0, p: c.pt, n: c.n }); }
  resolveHits() {
    const best = new Map();
    for (const h of this.hitsQ) {
      for (const [vic, str, sg] of [[h.a, h.b, -1], [h.b, h.a, 1]]) {
        if (vic.kind === 'body') this.consider(best, vic, str, h, sg);
        else if (vic.kind !== 'static' && vic.kind !== 'ground') {
          const k = 'i' + vic.id; if (h.v > 1.3 && this.time - (this.cool.get(k) || -1) > 0.09) { this.cool.set(k, this.time); this.event('thud', vic, { v: h.v, p: h.p, other: str }); if (vic.breaks && h.v > vic.breaks) this.shatter(vic, h.p); }
        }
      }
    }
    this.hitsQ.length = 0;
    for (const h of best.values()) this.applyHit(h);
  }
  consider(best, vic, str, h, sg) {
    const F = vic.owner; if (str.owner === F || str.heldBy === F) return;
    let S, m = 1, type, by = null, sharp = 0; const limb = /arm|hand|foot|shin|thigh/.test(vic.part);
    if (str.kind === 'ground' || str.kind === 'static') { type = 'fall'; const head = vic.part === 'head' || vic.part === 'jaw'; S = h.v * (head ? 1.25 : 0.62); if (/foot|shin|hand|farm/.test(vic.part) || (F.mode === 'stand' && !head)) return; by = F.lastHitBy; }
    else if (str.kind === 'body') {
      by = str.owner; const base = str.part.replace(/[LR]$/, ''), [mE, hard] = STRIKER[base]; type = /foot|shin|thigh/.test(base) ? 'kick' : base === 'head' ? 'butt' : 'fist'; S = h.v * Math.sqrt(mE / 3) * hard;
      const limbS = by.hands.find((x) => x.body === str) || by.legs.find((x) => x.body === str || by.b['shin' + x.s] === str); const hot = limbS ? limbS.hot > 0 : false; if (!hot) { S *= 0.55; if (S < 3) return; } else S *= by.strength > 1 ? 1.03 : 1;
    } else { type = str.weapon ? 'weapon' : 'object'; by = str.heldBy || (str.thrownBy && this.time - str.thrownT < 2 ? str.thrownBy : null) || F.lastHitBy; S = h.v * Math.sqrt(Math.min(str.mass, 6) / 3) * (str.hard || 1); if (by === F) by = null; if (str.kind === 'bag') S *= 0.5; }
    if (S < 2.3) return;
    const key = F.team + ':' + (str.kind === 'ground' || str.kind === 'static' ? 'g' + vic.part : str.id) + (limb ? 'l' : 'b'); const pref = S * (vic.part === 'jaw' ? 1.15 : limb ? 0.6 : 1), o = best.get(key);
    if (this.time - (this.cool.get(key) ?? -9) < (type === 'fall' ? 0.5 : 0.2)) return; if (o && o.pref >= pref) return;
    best.set(key, { key, pref, F, vic, str, S, type, by, p: h.p, n: mul(h.n, sg), limb });
  }
  applyHit({ key, F, vic, str, S, type, by, p, n, limb }) {
    this.cool.set(key, this.time); if (this.phase === 'intro') return;
    const local = vic.local(p), dir = qrot(qinv(vic.q), n); let scale = type === 'fall' && !/head|jaw/.test(vic.part) ? 0.5 : 1; if (limb && type !== 'weapon') scale *= 0.6;
    if (this.mode === 'yard' && F === this.player && this.god) scale = 0;
    if (F.input.guard && F.mode === 'stand' && !limb && type !== 'fall') scale *= 0.85;
    const res = F.health.hit({ part: vic.part, S, local, dir, scale }); if (res.power <= 0) return;
    res.S = S; res.type = type; F.react(res, n, vic.part, by);
    // extra snap: a punch that lands clean gets some of the follow-through the capped hand drive can't show
    if (type !== 'fall') vic.impulse(mul(n, Math.min(16, S * (/head|jaw/.test(vic.part) ? 0.55 : 1.5) * Math.sqrt(res.power) * (limb ? 0.4 : 1))), p);
    // bones in the hand don't like skulls
    if (type === 'fist' && by && vic.part === 'head' && res.power > 0.8 && /hand/.test(str.part)) { const k = 'hand' + str.part.slice(-1); by.health.dmg[k] = Math.min(100, by.health.dmg[k] + res.power * 9); if (by.health.dmg[k] >= 100 && !by.health.broken[k]) { by.health.broken[k] = 1; by.health.pain = Math.min(1, by.health.pain + 0.3); by.onInjury({ type: 'break', text: 'Broke a hand on that skull', level: 2 }); } }
    if (by && by !== F) by.landed = (by.landed || 0) + 1;
    this.event('hit', F, { ...res, p, n, part: vic.part, body: vic, local, by, str, blocked: limb && F.input.guard });
    if (str.breaks && S > str.breaks) this.shatter(str, p);
  }
  shatter(b, p) { if (b.broken) return; b.broken = true; if (b.heldBy) for (const h of b.heldBy.hands) if (h.held?.item === b) b.heldBy.release(h); this.event('shatter', b, { p, v: b.v }); b.active = false; b.teleport(V(0, -20, 0)); }

  // ---------- basketball ----------
  shotAssist(f, it, c) {
    if (it.kind !== 'ball') return null; const to = V(HOOP.x - it.p.x, 0, HOOP.z - it.p.z), d = len(to), a = f.aimDir, al = Math.hypot(a.x, a.z) || 1, cos = (to.x * a.x + to.z * a.z) / (d * al);
    if (cos < 0.9 || a.y < -0.12 || d < 0.4) return null;
    const top = Math.min(ROOM.h - 0.2, Math.max(HOOP.y + 0.6, HOOP.y + d * 0.26, it.p.y + 0.3)), g = 9.81, vy = Math.sqrt(2 * g * (top - it.p.y)), t = vy / g + Math.sqrt(2 * (top - HOOP.y) / g), s = (d + 0.11) / t * (1 + 0.03 * t);
    const miss = Math.max(0, 0.85 - c) * 0.2 + f.health.stun * 0.12 + Math.max(0, d - 3.5) * 0.008 + (f.stagger > 0.1 ? 0.08 : 0), k = s * (1 + rand(-miss, miss) - Math.max(0, 0.7 - c) * 0.15), sd = rand(-miss, miss) * 0.6, n = norm(to);
    return V((n.x + n.z * sd) * k, vy * (1 + rand(-miss, miss) * 0.3), (n.z - n.x * sd) * k);
  }
  ballLogic() {
    const b = this.ball, y = b.p.y; if (this.bally > HOOP.y && y <= HOOP.y && Math.hypot(b.p.x - HOOP.x, b.p.z - HOOP.z) < HOOP.r * 0.85 && b.v.y < 0) {
      const f = b.lastHolder; this.event('basket', f, { p: b.p }); if (this.mode === 'ball' && this.phase === 'fight' && f) { this.addScore(f, 2, 'Basket'); this.ballReset = 1.6; }
    }
    this.bally = y; if (this.ballReset > 0 && (this.ballReset -= TICK) <= 0) { for (const f of this.fighters) for (const h of f.hands) if (h.held?.item === b) f.release(h); b.teleport(V(0, 2.4, 0.6)); b.heldBy = null; }
    for (const it of this.items) if (it.active && (it.p.y < -2 || Math.abs(it.p.x) > ROOM.x + 0.6 || Math.abs(it.p.z) > ROOM.z + 0.6)) { it.teleport(it.kind === 'ball' ? V(0, 2, 0) : it.spawn.pos, it.spawn.quat); }
  }
  addScore(f, n, why) { const i = this.fighters.indexOf(f); if (i < 0) return; this.score[i] += n; this.event('score', f, { n, why, score: this.score }); if (this.score[i] >= 7) this.finish(f, true); }

  // ---------- match flow ----------
  finish(w, match) { if (this.phase === 'end') return; this.winner = w; this.phase = 'end'; this.phaseT = 0; this.match = match; this.event('end', w, { match, score: this.score, round: this.round }); }
  flow(dt) {
    this.phaseT += dt; const F = this.fighters;
    if (this.phase === 'intro' && this.phaseT > 2) { this.phase = 'fight'; this.phaseT = 0; this.event('bell', null, { n: 1 }); }
    if (this.phase === 'fight') {
      if (this.mode === 'fight' || this.mode === 'demo') {
        const d = F.filter((f) => f.mode === 'down' && (f.health.ko || f.modeT > 1.2));
        if (d.length) { this.downT = (this.downT || 0) + dt; const n = Math.floor((this.downT - 0.8) / 0.85); if (n > this.count && n > 0) { this.count = n; this.event('count', d[0], { n }); if (n >= 10) { for (const f of d) f.health.koTime = 99; if (d.length > 1) this.finish(null, false); else { const w = F.find((f) => f !== d[0]); this.score[F.indexOf(w)]++; this.finish(w, this.score[F.indexOf(w)] >= 2 && this.mode === 'fight'); } } } }
        else { if (this.count) this.event('count', null, { n: 0 }); this.downT = 0; this.count = 0; }
      } else if (this.mode === 'brawl') {
        for (const f of F) if (f.health.ko && !f.health.out) { f.health.out = true; f.health.koTime = 999; this.event('out', f, {}); }
        const a = F.filter((f) => !f.health.out); if (a.length <= 1) this.finish(a[0] || null, true);
      } else if (this.mode === 'ball') { for (const f of F) { if (f.health.ko && !f.koScored) { f.koScored = true; f.health.koTime = Math.min(f.health.koTime, 6); const o = F.find((x) => x !== f); this.addScore(o, 1, 'Knockout'); } if (!f.health.ko) f.koScored = false; } }
      else if (this.mode === 'yard') { for (const f of F) if (f.health.ko) f.health.koTime = Math.min(f.health.koTime, 5); }
    }
    if (this.phase === 'end' && !this.match && this.phaseT > 4.2) { this.round++; for (const f of F) f.health.rest(); this.downT = 0; this.resetItems(); if (this.mode === 'demo') { for (const f of F) { f.health.reset(); f.healJaw(); } this.event('clean'); } this.setup(); }
  }
  revive(f) { f.health.reset(); f.healJaw(); f.place(V(f.pos.x, 0, f.pos.z), f.yaw); this.event('clean', f); }

  tick() {
    const dt = TICK; this.time += dt; if (this.time % 5 < dt) this.cool.clear();
    this.flow(dt);
    this.fighters.forEach((f, i) => {
      let e = null, d = 1e9; for (const o of this.fighters) if (o !== f && !o.health.out) { const x = dist(o.pos, f.pos) + (o.health.ko ? 3 : 0); if (x < d) { d = x; e = o; } } f.enemy = e;
      const b = this.brains[i]; if (b) { if (this.phase === 'fight' || this.phase === 'end') b.update(dt); else { f.input.left = f.input.right = false; f.input.mx = f.input.mz = 0; } }
      f.update(dt);
    });
    this.world.step(dt); this.resolveHits(); this.ballLogic();
  }
}

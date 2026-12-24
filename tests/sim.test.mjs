// Headless checks: the whole simulation runs without a browser.
import test from 'node:test'; import assert from 'node:assert/strict';
import { Game } from '../src/game.js'; import { Brain } from '../src/ai.js'; import { V, qrot, qinv, qmul, qlog, len } from '../src/math.js';

const yard = () => { const g = new Game(); g.start('yard', 1); g.fighters[1].place(V(7, 0, 1), 0); return g; };
const run = (g, s, f) => { for (let i = 0; i < s * 120; i++) { f?.(i); g.tick(); } };
const strike = (g, F, by, part, l, S) => { const b = F.b[part], f = F.fwd; g.applyHit({ key: Math.random(), F, vic: b, str: by.b.handR, S, type: 'fist', by, p: b.world(l), n: V(-f.x, 0, -f.z), limb: false }); };

test('stands on its own feet without drifting', () => { const g = yard(), P = g.player, z = P.pos.z; run(g, 5); assert.equal(P.mode, 'stand'); assert.ok(P.b.head.p.y > 1.5); assert.ok(Math.abs(P.pos.z - z) < 0.1); });
test('walks forward by stepping', () => { const g = yard(), P = g.player, z = P.pos.z; let steps = 0; g.on((t, f) => { if (t === 'step' && f === P) steps++; }); P.input.mz = 1; run(g, 1.5); assert.ok(z - P.pos.z > 2, 'moved ' + (z - P.pos.z)); assert.ok(steps >= 3); assert.equal(P.mode, 'stand'); });
test('each hand punches on its own', () => {
  for (const [key, i] of [['left', 0], ['right', 1]]) { const g = yard(), P = g.player; const top = [0, 0]; run(g, 0.5); P.input[key] = true; run(g, 0.12); P.input[key] = false; run(g, 0.2, () => P.hands.forEach((h, k) => { top[k] = Math.max(top[k], len(h.body.v)); })); assert.ok(top[i] > 6, `${key} hand reached ${top[i]}`); assert.ok(top[1 - i] < top[i] * 0.6, 'other hand stayed back'); }
});
test('a heavy clean jaw shot knocks out, and the fighter gets back up', () => { const g = yard(), P = g.player, D = g.fighters[1]; strike(g, D, P, 'jaw', V(0.03, 0, 0.02), 16); assert.ok(D.health.ko); assert.equal(D.mode, 'down'); run(g, 1.5); assert.ok(D.b.head.p.y < 0.5); run(g, 14); assert.ok(!D.health.ko); assert.equal(D.mode, 'stand'); });
test('a broken jaw really hangs loose', () => {
  const g = yard(), P = g.player, D = g.fighters[1]; run(g, 0.5); const open = () => qlog(qmul(qinv(D.b.head.q), D.b.jaw.q)).x, before = open(); for (let i = 0; i < 4; i++) { D.health.stun = 0; strike(g, D, P, 'jaw', V(0.03, 0, 0.02), 9); } assert.ok(D.health.jawBroken); assert.ok(D.health.teeth <= 28); let most = 0; run(g, 0.6, () => { most = Math.max(most, open()); }); assert.ok(most > before + 0.15, `jaw opened ${most} from ${before}`);
});
test('liver shot folds with a delay', () => { const g = yard(), P = g.player, D = g.fighters[1]; strike(g, D, P, 'abdomen', V(-0.08, 0, 0.09), 10); assert.equal(D.mode, 'stand'); run(g, 1); assert.equal(D.mode, 'down'); assert.ok(!D.health.ko); });
test('picks the ball up in both hands and can score', () => {
  const g = yard(), P = g.player; let made = 0; g.on((t) => { if (t === 'basket') made++; });
  P.place(V(0, 0, -2.4), Math.PI); P.input.pitch = -0.9; g.ball.teleport(V(0, 0.13, -3)); run(g, 0.2); P.input.grabR = true; run(g, 1); P.input.grabR = false; run(g, 0.6); assert.ok(P.hands.every((h) => h.held?.item === g.ball), 'both hands on it');
  for (let k = 0; k < 8 && !made; k++) { if (k) { g.ball.teleport(P.b.handR.p); P.attach(P.hands[1], g.ball, P.b.handR.p); run(g, 0.5); } P.input.pitch = 0.3; P.input.throw = true; run(g, 0.9); P.input.throw = false; run(g, 2); } assert.ok(made > 0);
});
test('weapons are picked up by the grip and hit harder than fists', () => {
  const g = yard(), P = g.player, D = g.fighters[1], bat = g.items.find((i) => i.type === 'bat'); P.place(V(0, 0, 1), Math.PI); bat.teleport(V(0.1, 0.05, 0.45)); P.input.pitch = -1; P.input.grabR = true; run(g, 1); P.input.grabR = false; run(g, 0.4); assert.equal(P.hands[1].held?.item, bat);
  let best = 0; g.on((t, f, d) => { if (t === 'hit' && d.type === 'weapon') best = Math.max(best, d.S); }); for (let i = 0; i < 6; i++) { D.place(V(0, 0, P.pos.z - 1.1), 0); P.input.pitch = 0; P.input.yaw = Math.PI; run(g, 0.3); P.input.right = true; run(g, 0.45); P.input.right = false; run(g, 0.7); } assert.ok(best > 7, 'best swing ' + best);
});
for (const mode of ['fight', 'brawl', 'ball']) test(`${mode}: 45 s of AI play stays stable`, () => {
  const g = new Game(); let hits = 0; g.on((t) => { if (t === 'hit') hits++; }); g.start(mode, 1); g.brains[0] = new Brain(g.fighters[0], g, 1);
  run(g, 45, () => { for (const f of g.fighters) for (const b of f.bodies) assert.ok(Number.isFinite(b.p.x + b.p.y + b.p.z + b.q.w) && b.p.y > -0.3 && b.p.y < 4.5 && Math.abs(b.p.x) < 10 && Math.abs(b.p.z) < 8, `${f.name} ${b.part} escaped to ${JSON.stringify(b.p)}`); }); assert.ok(hits > 10);
});

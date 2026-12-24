import { THREE, goreUniform, wound } from './geo.js';
import { Game, TICK } from './game.js';
import { Stage } from './stage.js';
import { FighterView } from './character.js';
import { Gore } from './blood.js';
import { Sound } from './audio.js';
import { Hud } from './hud.js';
import { Input, KEYS } from './input.js';
import { ROOM, HOOP } from './arena.js';
import { V, add, mad, qrot, clamp, lerp, rand, dist, wrapPi } from './math.js';
import { Brain } from './ai.js';

const $ = (i) => document.getElementById(i), canvas = $('view');
const opt = { gore: 1, cam: 'third', sens: 1, vol: 0.8, res: 1, level: 1 }; try { Object.assign(opt, JSON.parse(localStorage.getItem('glassjaw') || '{}')); } catch { /* private mode */ }
const save = () => { try { localStorage.setItem('glassjaw', JSON.stringify(opt)); } catch { /* fine without it */ } };

let R; try { R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { $('load').textContent = 'This game needs WebGL, and this browser has it turned off.'; throw new Error('no webgl'); }
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.12;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(66, 1, 0.04, 60);
const game = new Game(), snd = new Sound(), hud = new Hud(), inp = new Input(canvas); let views = [], state = 'menu', slow = 0, slowK = 1, shake = 0, hurtFx = 0, acc = 0, last = 0, heart = 0, clock = 0, hintT = 0, punches = 0;
await Promise.race([document.fonts?.load?.('800 40px "Barlow Condensed"') ?? 0, new Promise((r) => setTimeout(r, 1200))]).catch(() => {});
const stage = new Stage(scene, game), gore = new Gore(scene); gore.onBit = (p, v) => { if (v > 0.5) snd.play('tick', p); };
const PITCH = [118, 92, 104, 128];

function resize() { const w = innerWidth, h = innerHeight; R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75) * opt.res); R.setSize(w, h, false); canvas.style.imageRendering = opt.res < 0.5 ? 'pixelated' : ''; cam.aspect = w / h; cam.updateProjectionMatrix(); }
addEventListener('resize', resize);
function apply() { goreUniform.value = opt.gore ? 1 : 0; if (!opt.gore) gore.clear(); inp.sens = opt.sens; snd.setVol(opt.vol); resize(); }
apply();

// ---------- game events -> pictures and sound ----------
const mouth = (f) => f.b.jaw.world(V(0, 0.015, 0.045)), nose = (f) => f.b.head.world(V(0, -0.02, 0.115));
const face = (f) => qrot(f.b.head.q, V(0, 0, 1));
game.on((type, f, d) => {
  const P = game.player;
  switch (type) {
    case 'start': for (const v of views) v.dispose(); views = game.fighters.map((x) => new FighterView(x, scene)); gore.clear(); for (const m of stage.meshes.values()) m.material.userData.u?.uW.value.forEach((w) => { w.w = 0; }); hud.clear(); break;
    case 'clean': for (const v of views) if (!f || v.f === f) v.clean(); break;
    case 'spawn': stage.addItem(f); break;
    case 'step': snd.play('step', d.p, d.sp); break;
    case 'swing': snd.play('whoosh', f.b.handL.p, d.charge || 0.6); if (Math.random() < 0.55) snd.voice(f.b.head.p, 'effort', PITCH[f.look], d.charge || 0.4, f.health.jawBroken); if (f === P) punches++; break;
    case 'grab': snd.play('block', d.hand.body.p); break;
    case 'throw': snd.play('whoosh', d.item.p, 0.8); break;
    case 'fall': snd.play('fall', f.pos); break;
    case 'thud': thud(f, d); break;
    case 'shatter': snd.play('glass', d.p); for (let i = 0; i < 22; i++) gore.bit(d.p, V(d.v.x * 0.3 + rand(-2.4, 2.4), rand(0.4, 3), d.v.z * 0.3 + rand(-2.4, 2.4)), 0.022, 0x3f8f52); break;
    case 'basket': snd.play('net', d.p); stage.kick = 1; if (game.mode !== 'demo') hud.feed('Bucket', 2); break;
    case 'hit': onHit(f, d); break;
    case 'injury': onInjury(f, d); break;
    case 'intro': hud.big(game.mode === 'brawl' ? 'Last one up' : game.mode === 'ball' ? 'First to seven' : 'Round ' + d.round, game.mode === 'ball' ? 'Basket scores 2, knockout scores 1' : '', 1.7); break;
    case 'bell': snd.play('bell'); if (state === 'play') hud.big('Fight', '', 0.7); break;
    case 'count': if (state === 'play' && d.n) { snd.play('count'); hud.big(String(d.n), f === P ? 'Get up' : '', 0.8); } break;
    case 'out': if (state === 'play') hud.feed(f === P ? 'You are out' : f.name + ' is out', 3); break;
    case 'score': if (state === 'play') hud.big(d.score.join(' – '), d.why + (f === P ? ', you' : ', ' + f.name), 1.4); break;
    case 'end': snd.play('bell'); if (state !== 'play') break; { const me = f === P; hud.big(!f ? 'Double knockout' : me ? (d.match ? 'You win' : 'Knockout') : d.match ? 'You lose' : 'You got knocked out', d.match ? '' : 'Next round coming', d.match ? 3 : 3); if (d.match) setTimeout(() => { if (state === 'play' && game.phase === 'end') openPause(me ? 'You win' : 'You lose', true); }, 3400); } break;
  }
});
function thud(b, { v, p, other }) {
  const o = other?.mat; if (b.kind === 'ball') { snd.play(o === 'rim' ? 'rim' : o === 'board' ? 'board' : 'bounce', p, v); if (o === 'rim') stage.kick = Math.max(stage.kick, 0.35); }
  else if (b.kind === 'bag') { snd.play('bag', p, v); if (v > 3 && other?.kind === 'body') shake = Math.max(shake, 0.12); } else if (b.mat === 'metal') snd.play('metal', p, v); else if (b.mat === 'glass') { if (v > 1.8) snd.play('tick', p); } else snd.play('wood', p, v * (b.mat === 'rubber' ? 0.4 : 1));
}
function onHit(f, d) {
  const v = views.find((x) => x.f === f), w = d.power, H = f.health, head = d.part === 'head' || d.part === 'jaw', P = game.player, skin = head || (f.look === 3 && /arm|chest/.test(d.part)) || /hand|farm/.test(d.part);
  snd.play(d.blocked ? 'block' : head ? 'punch' : 'body', d.p, clamp(w, 0.15, 1.3)); if (d.str?.mat === 'wood') snd.play('wood', d.p, 5); if (d.str?.mat === 'metal') snd.play('metal', d.p, 5);
  if (w > 0.22 && Math.random() < 0.8) snd.voice(f.b.head.p, d.part === 'abdomen' ? 'wind' : 'hurt', PITCH[f.look], w, H.jawBroken);
  const sharp = d.type === 'weapon' ? 1.35 : 1; let bl = 0;
  if (head) bl = clamp((w - 0.3) * 0.9 * sharp + (H.noseBroken && d.zone === 'nose' ? 0.5 : 0) + (H.dmg[d.zone] > 55 ? 0.3 : 0), 0, 1); else if (skin) bl = clamp((w - 0.9) * 0.6 * sharp, 0, 0.8);
  v.hurt(d.part, d.local, 0.02 + Math.min(0.035, w * 0.022), bl, skin ? clamp(w * 0.75, 0, 1) : 0);
  if (head && w > 0.15) gore.spray(d.p, d.n, 4 + (w * 8 | 0), 1.7 + w, 0.0035, 0.5, 1);
  if (bl > 0.05) { gore.spray(d.p, d.n, 5 + (bl * 20 | 0), 1.6 + w * 2.6, 0.0046, 0.42); snd.play('wet', d.p, bl); if (d.by && d.type === 'fist') { const bv = views.find((x) => x.f === d.by); bv?.bloodyHand(/L$/.test(d.str.part) ? 1 : -1, bl * 0.8); } else if (d.str && stage.meshes.get(d.str)) { const l = d.str.local(d.p); wound(stage.meshes.get(d.str).material, l, 0.05, bl, 0); } const c = f.b.chest; if (Math.random() < 0.6) v.hurt('chest', V(rand(-0.08, 0.08), rand(0.02, 0.13), 0.115), rand(0.012, 0.03), bl * 0.9, 0); }
  const near = P && (f === P || d.by === P); if (near || state === 'menu') shake = Math.max(shake, w * (f === P ? 0.55 : 0.22)); if (f === P) hurtFx = Math.max(hurtFx, w * 0.9);
  if (near && w > 0.62) { slow = Math.max(slow, 0.05 + w * 0.03); slowK = 0.08; }
}
function onInjury(f, d) {
  const P = game.player, me = f === P;
  if (d.type === 'teeth') { const p = mouth(f), g = f.lastHitBy ? f.lastHitBy.fwd : face(f); for (let i = 0; i < d.level; i++) gore.bit(p, V(g.x * rand(1, 3.4) + rand(-1, 1), rand(0.8, 2.6), g.z * rand(1, 3.4) + rand(-1, 1)), 0.0105, 0xe9e2c8); gore.spray(p, g, 14, 2.4, 0.0046, 0.45); snd.play('teeth', p); }
  if (/jawbreak|jawout|nose|rib|break/.test(d.type)) snd.play('crack', f.b.head.p); if (d.type === 'jawbreak') { gore.spray(mouth(f), face(f), 22, 2.2, 0.0055, 0.6); }
  if (d.type === 'liver' || d.type === 'low') snd.voice(f.b.head.p, 'groan', PITCH[f.look], 1, f.health.jawBroken);
  if (d.type === 'ko') { slow = 1.15; slowK = 0.22; if (state === 'play') hud.big('Knockout', d.text, 1.5); }
  if (d.type === 'wake') snd.voice(f.b.head.p, 'groan', PITCH[f.look], 0.7, f.health.jawBroken);
  if (state === 'play' && d.text && d.type !== 'ko') hud.feed((me ? 'You: ' : f.name + ': ') + d.text.charAt(0).toLowerCase() + d.text.slice(1), Math.min(3, d.type === 'teeth' ? 1 : d.level || 2));
}
// slow bleeding: drips off the face, pools under anyone lying still
function bleed(dt) {
  for (const v of views) {
    const f = v.f, H = f.health; if (H.bleed < 0.4) continue; f.dripT = (f.dripT || 0) - dt * Math.min(9, 0.5 + H.bleed * 0.55);
    if (f.dripT < 0) {
      f.dripT = rand(0.7, 1.3); const src = H.noseBroken && Math.random() < 0.5 ? nose(f) : H.dmg.eyeL > 40 && Math.random() < 0.3 ? f.b.head.world(V(0.04, 0, 0.1)) : H.dmg.eyeR > 40 && Math.random() < 0.3 ? f.b.head.world(V(-0.04, 0, 0.1)) : mouth(f);
      if (f.b.head.p.y < 0.28) gore.pool(V(src.x, 0, src.z), Math.min(0.03, H.bleed * 0.0022)); else { const w = f.b.head.v; gore.drop(src, V(w.x * 0.8 + rand(-0.15, 0.15), w.y * 0.5, w.z * 0.8 + rand(-0.15, 0.15)), rand(0.004, 0.0085)); if (Math.random() < 0.12) v.hurt('chest', V(rand(-0.05, 0.05), rand(0.05, 0.14), 0.118), 0.014, 0.8, 0); }
      if (H.noseBroken && Math.random() < 0.2) v.hurt('head', V(rand(-0.008, 0.008), -0.03, 0.098), 0.011, 0.6, 0); if (H.jawBroken && Math.random() < 0.2) v.hurt('jaw', V(rand(-0.02, 0.02), 0.01, 0.042), 0.014, 0.6, 0);
    }
  }
}

// ---------- camera ----------
const cp = new THREE.Vector3(0, 2, 5), ct = new THREE.Vector3(), tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), focus = new THREE.Vector3(0, 1.2, 0); let fov = 66, orbit = 0.6;
function clear(a, b) { // pull the camera in front of anything solid between a and b
  let t = 1; const d = b.clone().sub(a), l = d.length(); for (let s = 0.15; s <= 1.001; s += 0.05) { const x = a.x + d.x * s, y = a.y + d.y * s, z = a.z + d.z * s; if (Math.abs(x) > ROOM.x - 0.12 || Math.abs(z) > ROOM.z - 0.12 || y < 0.1 || y > ROOM.h - 0.12) { t = s - 0.06; break; } let hit = false; for (const o of game.world.statics) { if (o.colliders[0]?.t !== 1 || Math.hypot(o.p.x - x, o.p.y - y, o.p.z - z) > o.radius + 0.1) continue; const q = o.local(V(x, y, z)), h = o.colliders[0].h; if (Math.abs(q.x) < h.x + 0.09 && Math.abs(q.y) < h.y + 0.09 && Math.abs(q.z) < h.z + 0.09) { hit = true; break; } } if (hit) { t = s - 0.06; break; } } return a.clone().addScaledVector(d, Math.max(0.05, t));
}
function camera(dt) {
  const P = game.player; shake = Math.max(0, shake - dt * 1.9); let want = 66;
  if (!P || state === 'menu') {
    orbit += dt * 0.13; const a = game.fighters[0], b = game.fighters[1], mx = (a.pos.x + b.pos.x) / 2, mz = (a.pos.z + b.pos.z) / 2, y = Math.max(0.7, (a.b.head.p.y + b.b.head.p.y) / 2 - 0.12), wide = innerWidth > 760; focus.lerp(ct.set(mx, y, mz), 1 - Math.exp(-dt * 2.4)); const r = 2.75; const to = ct.set(focus.x + Math.sin(orbit) * r, 1.45, focus.z + Math.cos(orbit) * r); cp.lerp(clear(focus, to.clone()), 1 - Math.exp(-dt * 3)); cam.position.copy(cp); cam.lookAt(focus); if (wide) cam.setViewOffset(innerWidth, innerHeight, -Math.min(230, innerWidth * 0.17), 0, innerWidth, innerHeight); else cam.clearViewOffset(); want = 46;
  } else {
    cam.clearViewOffset(); const I = P.input, v = views[0], hd = v.parts.head, down = P.mode === 'down', c = Math.cos(I.pitch), dx = Math.sin(I.yaw) * c, dy = Math.sin(I.pitch), dz = Math.cos(I.yaw) * c, first = opt.cam === 'first';
    v.parts.head.visible = v.parts.jaw.visible = !first;
    if (first) {
      ct.set(0, 0.04, 0.05).applyQuaternion(hd.quaternion).add(hd.position); cp.copy(ct); cam.position.copy(cp); cam.lookAt(cp.x + dx, cp.y + dy, cp.z + dz); tq.copy(hd.quaternion).multiply(tq2.setFromAxisAngle(Yv, Math.PI)); cam.quaternion.slerp(tq, down ? 0.92 : 0.2 + P.health.stun * 0.3); want = 78;
    } else {
      const rx = -Math.cos(I.yaw), rz = Math.sin(I.yaw), hp = hd.position; focus.x = lerp(focus.x, lerp(P.pos.x, hp.x, 0.45), 1 - Math.exp(-dt * 16)); focus.z = lerp(focus.z, lerp(P.pos.z, hp.z, 0.45), 1 - Math.exp(-dt * 16)); focus.y = lerp(focus.y, Math.max(0.55, hp.y + 0.02), 1 - Math.exp(-dt * 9));
      const back = down ? 2.2 : 1.5, side = down ? 0.1 : 0.47, up = down ? 0.7 : 0.16; const to = ct.set(focus.x + rx * side - dx * back, focus.y + up - dy * back * 0.8, focus.z + rz * side - dz * back); cp.copy(clear(focus, to.clone())); cam.position.copy(cp); const L = down ? 0.01 : 2.3; cam.lookAt(focus.x + dx * L, focus.y + dy * L - (down ? 0.1 : 0.04), focus.z + dz * L);
      const w = P.health.stun; if (w > 0.25) { cam.rotateZ(Math.sin(clock * 1.9) * 0.09 * w); cam.rotateY(Math.sin(clock * 1.3) * 0.04 * w); }
    }
    if (P.input.sprint && P.input.mz > 0) want += 6;
  }
  if (slow > 0.2) want -= 9; fov = lerp(fov, want, 1 - Math.exp(-dt * 6)); if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = fov; } if (cam.aspect < 0.8) cam.fov = fov + 14; cam.updateProjectionMatrix();
  if (shake > 0) { const k = shake * shake * 0.16; cam.rotateX(rand(-k, k)); cam.rotateY(rand(-k, k)); cam.rotateZ(rand(-k, k)); }
  const f = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion); snd.ear = { x: cam.position.x, z: cam.position.z, rx: f.x, rz: f.z };
}
const Yv = new THREE.Vector3(0, 1, 0);

// ---------- loop ----------
function frame(ms) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (ms - last) / 1000 || 0); last = ms; const run = state !== 'pause'; let ts = 1; if (slow > 0) { slow -= dt; ts = slowK; }
  if (run) {
    clock += dt; if (state === 'play' && game.player) inp.read(game.player.input, dt); acc += dt * ts; let n = 0; while (acc >= TICK && n < 8) { game.tick(); acc -= TICK; n++; if (game.player) game.player.input.dx = game.player.input.dy = 0; } if (n === 8) acc = 0;
    const al = acc / TICK; for (const v of views) v.update(al, dt * ts, v.f.enemy?.b.head.p); stage.update(al, dt * ts, clock); gore.update(dt * ts); bleed(dt * ts);
  }
  camera(run ? dt : 0); ui(dt); R.render(scene, cam);
}
function ui(dt) {
  const P = game.player; if (state !== 'play' || !P) { $('fx').style.opacity = 0; canvas.style.filter = ''; snd.stun(0); return; }
  const H = P.health, foe = P.enemy; hud.card('me', P); hud.card('foe', foe); hurtFx = Math.max(0, hurtFx - dt * 1.7); const s = H.ko ? 1 : clamp(H.stun, 0, 1); $('fx').style.opacity = clamp(hurtFx + H.pain * 0.22 + (H.ko ? 0.5 : 0), 0, 0.95).toFixed(2);
  canvas.style.filter = s > 0.3 ? `blur(${((s - 0.3) * 6).toFixed(1)}px) saturate(${(1 - s * 0.55).toFixed(2)}) brightness(${H.ko ? 0.45 : 1})` : ''; snd.stun(s); heart -= dt * (0.9 + H.pain + s); if (heart < 0) { heart = 1; if (H.pain > 0.45 || s > 0.45) snd.play('heart', null, clamp(H.pain + s, 0.3, 1)); }
  const m = game.mode, jaw = (h) => (h.jawBroken ? 'Jaw broken' : h.jawOut ? 'Jaw dislocated' : h.noseBroken ? 'Nose broken' : h.teeth < 28 ? h.teeth + ' teeth left' : ''), k = [P.name, foe?.name, m, game.round, game.score.join(), jaw(H), foe && jaw(foe.health), game.fighters.filter((f) => !f.health.out).length].join('|');
  if (k !== ui.k) { ui.k = k; hud.names([P.name, jaw(H)], foe ? [foe.name, jaw(foe.health)] : null, m === 'fight' || m === 'ball' ? game.score.join(' – ') : m === 'brawl' ? game.fighters.filter((f) => !f.health.out).length + ' standing' : 'Practice', m === 'fight' ? 'Round ' + game.round + ', first to two' : m === 'ball' ? 'First to seven' : ''); }
  hintT += dt; const held = P.hands.some((h) => h.held); let t = ''; if (!inp.touch) { if (held) t = P.hands.some((h) => h.held?.item.weapon) ? 'Same button swings it. R throws, Q or E drops.' : P.hands.some((h) => h.held?.item.kind === 'ball') ? 'Look at the hoop, hold R until your arms are up, let go.' : 'Punch with your free hand, or hold R and let go to shove.'; else if (H.ko) t = 'Out cold'; else if (punches < 4) t = 'Hold a mouse button to load that hand, let go to punch. Flick while holding for hooks and uppercuts.'; else if (hintT < 40) t = 'Q and E grab with each hand. F guards, C ducks, V kicks.'; } if (t !== ui.t) { ui.t = t; hud.hint(t); }
}

// ---------- menus ----------
const show = (id) => { for (const s of ['home', 'controls', 'settings', 'pause']) $(s).hidden = s !== id; $('menu').hidden = !id; }; let backTo = 'home';
const MODES = [['fight', 'Fight', 'One on one. Beat the ten-count twice.'], ['brawl', 'Brawl', 'Four in, no teams, last one standing.'], ['ball', 'Bloodball', 'Baskets score 2, knockouts score 1.'], ['yard', 'Practice', 'A patient dummy, weapons, a bag and a ball.']];
$('modes').innerHTML = MODES.map(([k, n, d]) => `<button data-m="${k}"><b>${n}</b><span>${d}</span></button>`).join(''); $('level').innerHTML = ['Soft', 'Solid', 'Nasty'].map((n, i) => `<button role="radio" data-l="${i}">${n}</button>`).join(''); $('keys').innerHTML = KEYS.map(([k, d]) => `<b>${k}</b><span>${d}</span>`).join('');
const lv = () => document.querySelectorAll('#level button').forEach((b) => b.setAttribute('aria-checked', String(+b.dataset.l === opt.level))); lv();
$('level').onclick = (e) => { const b = e.target.closest('button'); if (b) { opt.level = +b.dataset.l; lv(); save(); } };
$('modes').onclick = (e) => { const b = e.target.closest('button'); if (b) play(b.dataset.m); };
$('open-controls').onclick = () => { backTo = 'home'; show('controls'); }; $('open-settings').onclick = () => { backTo = 'home'; show('settings'); }; document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => show(backTo); });
for (const k of ['gore', 'cam', 'sens', 'vol', 'res']) { $(k).value = String(opt[k]); $(k).oninput = (e) => { opt[k] = k === 'cam' ? e.target.value : +e.target.value; apply(); save(); }; }
function play(m) { snd.init(); snd.play('click'); punches = 0; hintT = 0; game.god = false; game.start(m, opt.level); focus.set(game.player.pos.x, 1.5, game.player.pos.z); resume(); }
function resume() { state = 'play'; show(null); $('hud').hidden = false; $('touch').hidden = !inp.touch; inp.clear(); inp.on = true; inp.lock(); document.activeElement?.blur(); }
function toMenu() { state = 'menu'; inp.on = false; $('hud').hidden = true; if (views[0]) views[0].parts.head.visible = true; canvas.style.filter = ''; document.exitPointerLock?.(); game.start('demo', 1); show('home'); }
function openPause(title = 'Paused', over = false) {
  if (state !== 'play') return; state = 'pause'; inp.on = false; inp.clear(); document.exitPointerLock?.(); $('ptitle').textContent = title; const B = []; if (!over) B.push(['Keep fighting', resume]); B.push([over ? 'Rematch' : 'Start over', () => play(game.mode)], ['Controls', () => { backTo = 'pause'; show('controls'); }], ['Settings', () => { backTo = 'pause'; show('settings'); }], ['Leave', toMenu]);
  $('pbtns').replaceChildren(...B.map(([t, f]) => { const b = document.createElement('button'), s = document.createElement('b'); s.textContent = t; b.append(s); b.onclick = f; return b; })); $('yard').hidden = game.mode !== 'yard'; if (game.mode === 'yard') yard(); show('pause');
}
function yard() {
  const at = () => { const P = game.player, f = P.fwd; return V(clamp(P.pos.x + f.x * 1.2, -8.8, 8.8), 1.2, clamp(P.pos.z + f.z * 1.2, -6.6, 6.6)); }, dm = game.fighters[1], br = game.brains[1]; const L = [['Fresh dummy', () => game.revive(dm)], ['Heal me', () => game.revive(game.player)], [br.passive ? 'Dummy fights back' : 'Dummy stands still', () => { game.brains[1] = new Brain(dm, game, br.passive ? opt.level : -1); }], [game.god ? 'I can be hurt' : 'I can’t be hurt', () => { game.god = !game.god; }], ...['ball', 'bat', 'pipe', 'bottle', 'chair', 'crate'].map((t) => ['Add ' + t, () => { if (game.items.length < 40) game.spawn(t, at()); }])];
  $('yard').replaceChildren(...L.map(([t, f]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { f(); resume(); }; return b; }));
}
inp.onUnlock = () => openPause(); inp.onKey = (c) => { if (c === 'Escape' && state === 'play') openPause(); else if (c === 'KeyP' && state === 'play') { opt.cam = opt.cam === 'first' ? 'third' : 'first'; $('cam').value = opt.cam; save(); } }; $('tpause').onclick = () => openPause(); document.addEventListener('visibilitychange', () => { if (document.hidden) openPause(); });
globalThis.glassJaw = { game, scene, THREE, cam, R, opt, play, get views() { return views; }, get state() { return state; }, gore };
game.start('demo', 1); show('home'); $('load').remove(); requestAnimationFrame(frame);

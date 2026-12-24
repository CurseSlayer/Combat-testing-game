// Injury model. Impacts arrive as S = "equivalent bare-fist speed" in m/s, so a bat, a kick,
// the floor and a fist all go through the same maths.
import { clamp } from './math.js';

const DEAD_BLOOD = 2900;

export class Health {
  constructor(o = {}) {
    this.chin = o.chin || 1;            // resistance to concussion
    this.reset();
  }
  reset() {
    this.dmg = { head: 0, jaw: 0, nose: 0, eyeL: 0, eyeR: 0, ribs: 0, gut: 0, armL: 0, armR: 0, handL: 0, handR: 0, legL: 0, legR: 0 };
    this.stun = 0; this.pain = 0; this.stamina = 1; this.blood = 5000; this.bleed = 0;
    this.teeth = 28; this.jawBroken = false; this.jawOut = false; this.noseBroken = false; this.ribBroken = 0;
    this.broken = {}; this.liver = 0; this.ko = false; this.koTime = 0; this.kos = 0; this.trauma = 0;
    this.out = false; this.hits = 0;
  }
  // Between rounds: the corner patches up what it can. Breaks stay broken.
  rest() { this.stun = 0; this.pain *= 0.4; this.stamina = 1; this.bleed *= 0.25; this.ko = false; this.out = false; this.koTime = 0; this.liver = 0; this.trauma *= 0.6; this.blood = Math.min(5000, this.blood + 500); }
  get painFloor() {
    const d = this.dmg; let s = (this.jawBroken ? 0.2 : 0) + (this.noseBroken ? 0.08 : 0) + this.ribBroken * 0.12 + Object.keys(this.broken).length * 0.15;
    s += (d.ribs + d.gut + d.legL + d.legR) / 1600; return Math.min(0.6, s);
  }
  // 0..1 overall muscle control
  get control() { return this.ko ? 0 : clamp(1 - this.stun * 0.45 - this.pain * 0.22 - clamp((3900 - this.blood) / 1600, 0, 0.5), 0.15, 1); }
  update(dt) {
    this.stun = Math.max(0, this.stun - dt * (this.ko ? 0.12 : this.stun > 0.5 ? 0.13 : 0.085));
    this.trauma = Math.max(0, this.trauma - dt * 0.012);
    const f = this.painFloor; this.pain += (f - this.pain) * dt * (this.pain > f ? 0.28 : 0.5);
    this.blood -= this.bleed * dt; this.bleed *= Math.exp(-dt * 0.035);
    this.stamina = clamp(this.stamina + dt * (0.13 - this.ribBroken * 0.03) * (1 - this.pain * 0.4), 0, 1);
    const ev = [];
    if (this.liver > 0) { this.liver -= dt; if (this.liver <= 0) ev.push({ type: 'collapse', text: 'Folded by the liver shot' }); }
    if (this.blood < DEAD_BLOOD && !this.ko) { this.knock(ev, 'Passed out from blood loss', 30); }
    if (this.ko) { this.koTime -= dt; if (this.koTime <= 0 && this.blood > DEAD_BLOOD) { this.ko = false; this.stun = 0.35; ev.push({ type: 'wake' }); } }
    return ev;
  }
  knock(ev, text, t) { if (this.ko) return; this.ko = true; this.kos++; this.koTime = t; ev.push({ type: 'ko', text }); }
  // hit: { part, S, local:{x,y,z}, dir:{x,y,z} (local impact direction), sharp, scale }
  hit({ part, S, local, dir, scale = 1 }) {
    const ev = []; const x = Math.max(0, (S - 2.6) / 8); if (x <= 0) return { power: 0, ev };
    const power = Math.min(2.6, Math.pow(x, 1.5)) * scale, d = this.dmg, was = this.ko; let zone = part, shock = 0, hurt = 0; this.hits++;
    const say = (type, text, level = 1) => ev.push({ type, text, level });
    if (part === 'jaw' || part === 'head') {
      if (part === 'head') {
        const { x: lx, y, z } = local;
        if (y < -0.045 && z > -0.02) zone = 'jaw';
        else if (z > 0.06 && Math.abs(lx) < 0.036 && y < 0.035) zone = 'nose';
        else if (z > 0.045 && y > -0.03 && y < 0.07) zone = lx > 0 ? 'eyeL' : 'eyeR';
        else if (y > 0.085) zone = 'crown'; else if (z < -0.05) zone = 'back'; else zone = 'temple';
      }
      const lateral = Math.abs(dir.x) + Math.max(0, dir.y) * 0.7;
      shock = { jaw: 1.05 + lateral * 0.45, nose: 0.72, eyeL: 0.8, eyeR: 0.8, crown: 0.55, back: 1.15, temple: 1.05 }[zone];
      d.head = Math.min(100, d.head + power * 14); hurt = 0.32;
      if (zone === 'jaw') {
        d.jaw = Math.min(100, d.jaw + power * 30); hurt = 0.42;
        if (power > 0.42 && this.teeth > 6 && Math.random() < power * 0.75) { const n = 1 + (Math.random() * power * 2 | 0); this.teeth -= n; this.bleed += 1.2 * n; say('teeth', n > 1 ? n + ' teeth gone' : 'Lost a tooth', n); }
        if (!this.jawBroken && (d.jaw > 78 || power > 1.35)) { this.jawBroken = true; this.jawOut = true; this.bleed += 5; hurt = 0.95; say('jawbreak', 'Jaw broken', 3); }
        else if (!this.jawOut && (d.jaw > 48 || (power > 0.95 && lateral > 0.6))) { this.jawOut = true; hurt = 0.75; say('jawout', 'Jaw dislocated', 2); }
      } else if (zone === 'nose') {
        d.nose = Math.min(100, d.nose + power * 55); this.bleed += power * 4; hurt = 0.45;
        if (!this.noseBroken && d.nose > 45) { this.noseBroken = true; this.bleed += 7; hurt = 0.7; say('nose', 'Nose broken', 2); }
      } else if (zone === 'eyeL' || zone === 'eyeR') {
        const o = d[zone]; d[zone] = Math.min(100, o + power * 38);
        if (o < 40 && d[zone] >= 40) { this.bleed += 5; say('cut', 'Cut over the ' + (zone === 'eyeL' ? 'left' : 'right') + ' eye', 2); }
        if (o < 80 && d[zone] >= 80) say('shut', (zone === 'eyeL' ? 'Left' : 'Right') + ' eye swollen shut', 2);
      } else if (power > 0.9) { this.bleed += 4; say('cut', 'Scalp split', 1); }
    } else if (part === 'chest') {
      const o = d.ribs; d.ribs = Math.min(100, o + power * 20); hurt = 0.22; this.stamina -= power * 0.12;
      if ((o < 60 && d.ribs >= 60) || (o < 95 && d.ribs >= 95)) { this.ribBroken++; hurt = 0.7; say('rib', 'Rib cracked', 2); }
    } else if (part === 'abdomen' || part === 'pelvis') {
      zone = 'gut'; d.gut = Math.min(100, d.gut + power * 18); hurt = 0.34; this.stamina -= power * 0.2;
      if (local.x < 0.01 && local.z > -0.03 && power > 0.5 && this.liver <= 0 && !was) { this.liver = 0.75; hurt = 0.85; say('liver', 'Liver shot', 3); }
      else if (part === 'pelvis' && local.y < 0 && dir.y > 0.2 && power > 0.4) { hurt = 0.95; this.liver = 0.4; say('low', 'Low blow', 2); }
    } else {
      const s = part.slice(-1), leg = /thigh|shin|foot/.test(part), key = leg ? 'leg' + s : /hand/.test(part) ? 'hand' + s : 'arm' + s; zone = key;
      const o = d[key]; d[key] = Math.min(100, o + power * (leg ? 16 : /hand/.test(part) ? 14 : 13)); hurt = 0.2;
      if (o < 95 && (d[key] >= 95 || power > 2.1)) { d[key] = 100; if (!this.broken[key]) { this.broken[key] = 1; hurt = 0.9; say('break', { leg: 'Leg', arm: 'Forearm', hand: 'Hand' }[key.slice(0, -1)] + ' broken', 3); } }
    }
    this.pain = Math.min(1, this.pain + hurt * power);
    if (shock && !was) {
      this.trauma = Math.min(0.5, this.trauma + power * shock * 0.05);
      this.stun = Math.min(1.5, this.stun + power * shock * (0.4 + this.trauma) / this.chin);
      if (this.stun >= 1) this.knock(ev, zone === 'jaw' ? 'Out cold. Clean on the jaw' : 'Out cold', 5 + (this.stun - 1) * 12 + this.kos * 3.5 + this.trauma * 6);
      else if (this.stun > 0.72 && power > 0.35) say('rocked', 'Rocked', 2);
    } else if (shock) { this.koTime += power * 2; }
    return { power, zone, ev, shock };
  }
}

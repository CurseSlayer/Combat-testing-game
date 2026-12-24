// Everything you hear is synthesised here; there are no sample files.
import { rand, clamp } from './math.js';
export class Sound {
  constructor() { this.vol = 0.8; this.ctx = null; }
  init() {
    if (this.ctx) { this.ctx.resume?.(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.ctx = new C();
    this.out = c.createGain(); this.out.gain.value = this.vol; const cp = c.createDynamicsCompressor(); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 18000; this.bus = c.createGain(); this.bus.connect(this.lp); this.lp.connect(cp); cp.connect(this.out); this.out.connect(c.destination);
    const n = c.sampleRate * 2, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const len = c.sampleRate * 1.3, ir = c.createBuffer(2, len, c.sampleRate); for (let k = 0; k < 2; k++) { const x = ir.getChannelData(k); for (let i = 0; i < len; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4); } const rv = c.createConvolver(); rv.buffer = ir; this.rev = c.createGain(); this.rev.gain.value = 0.17; this.bus.connect(this.rev); this.rev.connect(rv); rv.connect(this.lp);
    const h = c.createOscillator(), hg = c.createGain(), hf = c.createBiquadFilter(); h.type = 'sawtooth'; h.frequency.value = 100; hf.type = 'bandpass'; hf.frequency.value = 400; hg.gain.value = 0.012; h.connect(hf); hf.connect(hg); hg.connect(this.out); h.start();
    this.ring = c.createOscillator(); this.ring.frequency.value = 4700; this.rg = c.createGain(); this.rg.gain.value = 0; this.ring.connect(this.rg); this.rg.connect(this.out); this.ring.start();
  }
  setVol(v) { this.vol = v; if (this.ctx) this.out.gain.value = v; }
  // position-aware output node
  at(p, g) { const c = this.ctx, a = c.createGain(); let pan = 0, k = 1; if (p && this.ear) { const dx = p.x - this.ear.x, dz = p.z - this.ear.z, d = Math.hypot(dx, dz); k = 1 / (1 + d * 0.16); pan = clamp((dx * this.ear.rx + dz * this.ear.rz) / (d + 1), -0.8, 0.8); } a.gain.value = g * k; if (c.createStereoPanner) { const s = c.createStereoPanner(); s.pan.value = pan; a.connect(s); s.connect(this.bus); } else a.connect(this.bus); return a; }
  nz(o, f, q, g, d, t0 = 0, type = 'bandpass', f2) { const c = this.ctx, t = c.currentTime + t0, s = c.createBufferSource(); s.buffer = this.noise; const b = c.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + d); const a = c.createGain(); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0008, t + d); s.connect(b); b.connect(a); a.connect(o); s.start(t, rand(1.5)); s.stop(t + d + 0.02); }
  tone(o, f, f2, g, d, t0 = 0, type = 'sine') { const c = this.ctx, t = c.currentTime + t0, s = c.createOscillator(); s.type = type; s.frequency.setValueAtTime(f, t); s.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d); const a = c.createGain(); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0008, t + d); s.connect(a); a.connect(o); s.start(t); s.stop(t + d + 0.02); }
  play(n, p, x = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return; const S = this;
    switch (n) {
      case 'punch': { const o = S.at(p, 0.5 + x * 0.5); S.tone(o, 150 + rand(30), 42, 0.8, 0.13 + x * 0.05); S.nz(o, 900, 0.7, 0.7, 0.05 + x * 0.03, 0, 'lowpass', 200); S.nz(o, 2300, 1.2, 0.28 * x, 0.03); break; }
      case 'body': { const o = S.at(p, 0.5 + x * 0.5); S.tone(o, 100, 34, 0.95, 0.2); S.nz(o, 420, 0.7, 0.6, 0.09, 0, 'lowpass', 120); break; }
      case 'block': { const o = S.at(p, 0.5); S.nz(o, 700, 0.9, 0.6, 0.06, 0, 'lowpass', 250); S.tone(o, 130, 70, 0.4, 0.07); break; }
      case 'crack': { const o = S.at(p, 0.9); for (let i = 0; i < 4; i++) S.nz(o, rand(1300, 3600), 3.5, 0.9, 0.016, i * rand(0.008, 0.017)); S.tone(o, 420, 130, 0.4, 0.05); break; }
      case 'teeth': { const o = S.at(p, 0.35); for (let i = 0; i < 4; i++) S.tone(o, rand(2600, 4300), 2300, 0.35, 0.025, 0.12 + i * rand(0.05, 0.1)); break; }
      case 'tick': { const o = S.at(p, 0.14); S.tone(o, rand(2900, 4200), 2500, 0.4, 0.02); break; }
      case 'wet': { const o = S.at(p, 0.3 * x); S.nz(o, 1700, 1.4, 0.7, 0.09, 0.01, 'bandpass', 500); break; }
      case 'whoosh': { const o = S.at(p, 0.13 + x * 0.12); S.nz(o, 420, 1.1, 0.9, 0.2, 0, 'bandpass', 1500); break; }
      case 'step': { const o = S.at(p, 0.09 + x * 0.05); S.nz(o, rand(300, 480), 0.8, 0.9, 0.055, 0, 'lowpass', 140); S.nz(o, 2600, 1, 0.12, 0.05); break; }
      case 'fall': { const o = S.at(p, 0.9); S.tone(o, 85, 30, 0.9, 0.24); S.nz(o, 360, 0.6, 0.7, 0.16, 0, 'lowpass', 90); break; }
      case 'bounce': { const o = S.at(p, clamp(x * 0.14, 0.05, 0.7)); S.tone(o, 165, 84, 0.9, 0.12); S.nz(o, 900, 0.8, 0.3, 0.035); break; }
      case 'rim': { const o = S.at(p, clamp(x * 0.09, 0.05, 0.35)); for (const f of [410, 633, 1130, 1790]) S.tone(o, f, f * 0.98, 0.25, 0.4); break; }
      case 'board': { const o = S.at(p, 0.4); S.tone(o, 210, 120, 0.8, 0.13); S.nz(o, 700, 1, 0.4, 0.05); break; }
      case 'metal': { const o = S.at(p, clamp(x * 0.07, 0.04, 0.45)); for (const f of [523, 1187, 2093, 3301]) S.tone(o, f * rand(0.96, 1.04), f * 0.97, 0.22, 0.22); S.nz(o, 3000, 1, 0.3, 0.03); break; }
      case 'wood': { const o = S.at(p, clamp(x * 0.09, 0.04, 0.6)); S.tone(o, 380, 240, 0.7, 0.06); S.nz(o, 1200, 1.4, 0.4, 0.03); break; }
      case 'bag': { const o = S.at(p, clamp(x * 0.09, 0.1, 0.8)); S.tone(o, 95, 46, 0.9, 0.16); S.nz(o, 600, 0.8, 0.6, 0.06, 0, 'lowpass', 200); break; }
      case 'glass': { const o = S.at(p, 0.6); S.nz(o, 5200, 0.7, 0.8, 0.13, 0, 'highpass'); for (let i = 0; i < 9; i++) S.tone(o, rand(2400, 6800), rand(2200, 5200), 0.16, 0.12, rand(0.28)); break; }
      case 'net': { const o = S.at(p, 0.5); S.nz(o, 2800, 0.8, 0.5, 0.2, 0, 'bandpass', 1100); break; }
      case 'bell': { const o = S.at(null, 0.4); for (const [f, g] of [[784, 0.5], [1568, 0.25], [2094, 0.2], [3140, 0.1]]) S.tone(o, f, f * 0.998, g, 1.3); break; }
      case 'count': { const o = S.at(null, 0.35); S.tone(o, 190, 90, 0.9, 0.16); S.nz(o, 1300, 1, 0.3, 0.05); break; }
      case 'heart': { const o = S.at(null, 0.55 * x); S.tone(o, 62, 38, 0.9, 0.12); S.tone(o, 54, 34, 0.7, 0.13, 0.19); break; }
      case 'click': { const o = S.at(null, 0.2); S.tone(o, 520, 340, 0.5, 0.04); break; }
    }
  }
  // Formant-ish voice: a grunt, an exhale or a groan. A broken jaw can't close the vowel.
  voice(p, kind, pitch, x = 1, jaw = false) {
    if (!this.ctx || this.ctx.state !== 'running') return; const c = this.ctx, t = c.currentTime, d = { effort: 0.13, hurt: 0.26, groan: 0.95, wind: 0.34 }[kind] * rand(0.85, 1.2), o = this.at(p, { effort: 0.16, hurt: 0.5, groan: 0.42, wind: 0.42 }[kind] * (0.5 + x * 0.6));
    const s = c.createOscillator(); s.type = 'sawtooth'; const f = pitch * rand(0.92, 1.1) * (kind === 'hurt' ? 1.3 + x * 0.3 : 1); s.frequency.setValueAtTime(f * 1.1, t); s.frequency.linearRampToValueAtTime(f * (kind === 'groan' ? 0.72 : 0.62), t + d); const a = c.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(kind === 'wind' ? 0.12 : 0.55, t + 0.025); a.gain.exponentialRampToValueAtTime(0.0008, t + d);
    for (const [q, g, w] of jaw ? [[420, 1, 5], [900, 0.4, 6]] : [[620, 1, 6], [1080, 0.7, 8], [2450, 0.2, 8]]) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.setValueAtTime(q * rand(0.9, 1.1), t); b.frequency.linearRampToValueAtTime(q * 0.75, t + d); b.Q.value = w; const k = c.createGain(); k.gain.value = g; s.connect(b); b.connect(k); k.connect(a); } a.connect(o); s.start(t); s.stop(t + d + 0.05); this.nz(o, 1200, 0.8, kind === 'wind' ? 0.8 : 0.22, d * 0.9, 0, 'bandpass', 600);
  }
  stun(s) { if (!this.ctx) return; const t = this.ctx.currentTime; this.rg.gain.setTargetAtTime(clamp((s - 0.35) * 0.045, 0, 0.035), t, 0.15); this.lp.frequency.setTargetAtTime(18000 * Math.pow(0.05, clamp((s - 0.25) * 1.2, 0, 1)), t, 0.1); }
}

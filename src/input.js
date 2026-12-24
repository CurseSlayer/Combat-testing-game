// Keyboard + mouse, gamepad and touch, all written into one struct that a Fighter reads each tick.
import { clamp, wrapPi } from './math.js';
export const KEYS = [
  ['Mouse', 'Look and aim'], ['W A S D', 'Move. Hold Shift to run'],
  ['Left button', 'Left hand. Hold to load up, let go to throw the punch'], ['Right button', 'Right hand, same again'],
  ['Flick while loading', 'Sideways for a hook, up for an uppercut, down for an overhand'],
  ['Q / E', 'Grab or drop with the left / right hand: ball, weapons, people'], ['R', 'Hold, then let go to throw what you hold'],
  ['F', 'Guard'], ['C', 'Duck'], ['V', 'Kick, aimed where you look'], ['Space', 'Jump'], ['Z / X', 'Lean left / right'], ['P', 'First person or over the shoulder'], ['Esc', 'Pause'],
];
const MAP = { KeyW: 'w', KeyS: 's', KeyA: 'a', KeyD: 'd', ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyQ: 'grabL', KeyE: 'grabR', KeyR: 'throw', KeyF: 'guard', KeyC: 'crouch', KeyV: 'kick', Space: 'jump', KeyZ: 'leanL', KeyX: 'leanR' };
export class Input {
  constructor(canvas) {
    this.c = canvas; this.k = {}; this.dx = this.dy = 0; this.sens = 1; this.on = false; this.locked = false; this.edge = 0; this.touch = matchMedia('(pointer: coarse)').matches; this.onKey = null; this.stick = { x: 0, y: 0 };
    addEventListener('keydown', (e) => { if (e.target.closest?.('input,select')) return; if (this.on && (MAP[e.code] || e.code === 'Tab')) e.preventDefault(); if (this.on && MAP[e.code]) this.k[MAP[e.code]] = true; if (!e.repeat) this.onKey?.(e.code); });
    addEventListener('keyup', (e) => { if (MAP[e.code]) this.k[MAP[e.code]] = false; }); addEventListener('blur', () => this.clear()); addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => { if (!this.on || this.touch) return; e.preventDefault(); if (!this.locked) this.lock(); if (e.button === 0) this.k.left = true; if (e.button === 2) this.k.right = true; if (e.button === 1) this.k.guard = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.k.left = false; if (e.button === 2) this.k.right = false; if (e.button === 1) this.k.guard = false; });
    addEventListener('mousemove', (e) => { if (!this.on || this.touch || performance.now() < (this.quiet || 0)) return; this.dx += clamp(e.movementX || 0, -300, 300); this.dy += clamp(e.movementY || 0, -300, 300); const u = e.clientX / innerWidth; this.edge = this.locked ? 0 : u < 0.06 ? -1 : u > 0.94 ? 1 : 0; });
    document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === canvas; if (this.locked && !l && this.on) this.onUnlock?.(); this.locked = l; this.quiet = performance.now() + 120; }); this.touchUI();
  }
  lock() { if (this.touch) return; try { const p = this.c.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* not allowed here: unlocked mouse still works */ } }
  clear() { this.k = {}; this.dx = this.dy = 0; this.stick = { x: 0, y: 0 }; }
  touchUI() {
    const st = document.getElementById('stick'), kn = st.firstElementChild; let id = null; const mv = (e) => { const r = st.getBoundingClientRect(); let x = (e.clientX - r.left - 64) / 50, y = (e.clientY - r.top - 64) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.stick = { x, y: -y }; this.k.sprint = y < -0.96; kn.style.transform = `translate(${x * 44}px,${y * 44}px)`; };
    st.addEventListener('pointerdown', (e) => { id = e.pointerId; st.setPointerCapture(id); mv(e); }); st.addEventListener('pointermove', (e) => { if (e.pointerId === id) mv(e); }); const up = (e) => { if (e.pointerId === id) { id = null; this.stick = { x: 0, y: 0 }; this.k.sprint = false; kn.style.transform = ''; } }; st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
    for (const b of document.querySelectorAll('#pads button')) { const k = b.dataset.k; b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.k[k] = true; }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => { this.k[k] = false; }); }
    let look = null, lx, ly; this.c.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; look = e.pointerId; lx = e.clientX; ly = e.clientY; }); this.c.addEventListener('pointermove', (e) => { if (e.pointerId !== look) return; this.dx += (e.clientX - lx) * 2.2; this.dy += (e.clientY - ly) * 2.2; lx = e.clientX; ly = e.clientY; }); const end = (e) => { if (e.pointerId === look) look = null; }; this.c.addEventListener('pointerup', end); this.c.addEventListener('pointercancel', end);
  }
  // Called once per rendered frame; deltas are summed until a physics tick consumes them.
  read(I, dt) {
    const k = this.k, g = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected), b = (i) => !!g?.buttons[i]?.pressed, ax = (i) => { const v = g?.axes[i] || 0; return Math.abs(v) > 0.14 ? v : 0; };
    let yaw = -(this.dx + this.edge * 900 * dt) * 0.0021 * this.sens, pit = -this.dy * 0.0021 * this.sens; this.dx = this.dy = 0; yaw -= ax(2) * dt * 3.4; pit -= ax(3) * dt * 2.4;
    I.yaw = wrapPi(I.yaw + yaw); I.pitch = clamp(I.pitch + pit, -1.25, 1.15); I.dx -= yaw; I.dy += pit;
    I.mx = clamp((k.d ? 1 : 0) - (k.a ? 1 : 0) + ax(0) + this.stick.x, -1, 1); I.mz = clamp((k.w ? 1 : 0) - (k.s ? 1 : 0) - ax(1) + this.stick.y, -1, 1);
    I.left = !!k.left || b(6); I.right = !!k.right || b(7); I.grabL = !!k.grabL || b(4); I.grabR = !!k.grabR || (!!k.grabL && this.touch) || b(5); I.throw = !!k.throw || b(3); I.guard = !!k.guard || b(11); I.crouch = !!k.crouch || b(1); I.kick = !!k.kick || b(2); I.jump = !!k.jump || b(0); I.sprint = !!k.sprint || b(10); I.lean = (k.leanR ? 1 : 0) - (k.leanL ? 1 : 0);
  }
}

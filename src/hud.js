// Body chart, bars, commentary feed and big announcements.
import { clamp, lerp } from './math.js';
const $ = (i) => document.getElementById(i);
const DOLL = [['head', 'M27 6q10-7 20 0l1 14q-11 9-22 0z'], ['jaw', 'M27 22q10 8 20 0l-3 10q-7 6-14 0z'], ['ribs', 'M20 39h34l3 10-4 24H21l-4-24z'], ['gut', 'M22 75h30l2 18H20z'], ['armR', 'M15 40l-8 6-5 34 7 2 9-32z'], ['handR', 'M1 82h9l-1 13H2z'], ['armL', 'M59 40l8 6 5 34-7 2-9-32z'], ['handL', 'M64 82h9l-1 13h-7z'], ['legR', 'M20 95h16l-2 49H24z'], ['legL', 'M38 95h16l-4 49H40z']];
export class Hud {
  constructor() { this.t = 0; for (const [id, full] of [['me', 1], ['foe', 0]]) $(id).innerHTML = `<svg viewBox="0 0 74 148" role="img" aria-label="${full ? 'Your' : 'Opponent'} injuries">${DOLL.map(([k, d]) => `<path data-k="${k}" d="${d}" fill="#f1ecdd"/>`).join('')}</svg><div class="bars">${(full ? ['Awake', 'Wind', 'Pain'] : ['Awake', 'Pain']).map((n) => `<label>${n}<i><u data-b="${n}"></u></i></label>`).join('')}</div>`; this.p = {}; for (const id of ['me', 'foe']) this.p[id] = { paths: [...$(id).querySelectorAll('path')], bars: [...$(id).querySelectorAll('u')] }; }
  card(id, f) {
    if (!f) { $(id).hidden = true; return; } $(id).hidden = false; const H = f.health, d = H.dmg, { paths, bars } = this.p[id];
    for (const p of paths) { const k = p.dataset.k; let v = k === 'head' ? Math.max(d.head, d.nose, d.eyeL, d.eyeR) : d[k]; if (k === 'jaw' && H.jawBroken) v = 100; if (H.broken[k]) v = 100; v = clamp(v / 100, 0, 1); p.setAttribute('fill', v > 0.99 ? '#8e0f0a' : `rgb(${lerp(241, 222, v) | 0},${lerp(236, 52, v) | 0},${lerp(221, 34, v) | 0})`); if (k === 'jaw') p.setAttribute('transform', H.jawBroken ? 'translate(6 5) rotate(16 37 26)' : H.jawOut ? 'translate(3 2) rotate(7 37 26)' : ''); }
    for (const u of bars) { const n = u.dataset.b, v = n === 'Awake' ? (H.ko ? 0 : 1 - H.stun) : n === 'Wind' ? H.stamina : H.pain; u.style.transform = `scaleX(${clamp(v, 0, 1).toFixed(3)})`; if (n === 'Pain' || (n === 'Awake' && v < 0.4)) u.style.background = '#e4472c'; else u.style.background = ''; }
  }
  feed(text, level = 1) { const p = document.createElement('p'); p.className = 'l' + level; p.textContent = text; $('feed').append(p); while ($('feed').children.length > 5) $('feed').firstChild.remove(); setTimeout(() => p.remove(), 2600 + level * 700); }
  big(text, sub = '', secs = 1.6) { const b = $('big'); b.textContent = text; if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); } b.classList.add('on'); clearTimeout(this.bt); this.bt = setTimeout(() => b.classList.remove('on'), secs * 1000); }
  names(a, b, mid, sub) { const put = (id, x) => { const e = $(id); e.textContent = x?.[0] || ''; if (x?.[1]) { const s = document.createElement('small'); s.textContent = x[1]; e.append(s); } }; put('nameA', a); put('nameB', b); put('mid', [mid, sub]); }
  hint(t) { $('hint').textContent = t; $('hint').style.opacity = t ? 1 : 0; }
  clear() { $('feed').textContent = ''; $('big').classList.remove('on'); }
}

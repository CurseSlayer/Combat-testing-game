// The car park: textures painted at load, lights, parked cars, hoop, and meshes for every loose object.
import { THREE, Geo, fleshMaterial } from './geo.js';
import { ROOM, HOOP, PILLARS, CARS } from './arena.js';
import { V, rand, lerp } from './math.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, rx = 1, ry = 1) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
function grime(x, w, h, n, a = 0.05) { for (let i = 0; i < n; i++) { const r = rand(2, 90), g = x.createRadialGradient(0, 0, 0, 0, 0, r); const k = Math.random() < 0.6 ? '20,22,20' : '235,230,215'; g.addColorStop(0, `rgba(${k},${rand(a)})`); g.addColorStop(1, `rgba(${k},0)`); x.save(); x.translate(rand(w), rand(h)); x.scale(rand(0.5, 2), 1); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); x.restore(); } }
function speckle(x, w, h, k = 14) { const d = x.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * k; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } x.putImageData(d, 0, 0); }

function floorTex() {
  const S = 108, W = Math.round(ROOM.x * 2 * S), H = Math.round(ROOM.z * 2 * S), [c, x] = canvas(W, H); x.fillStyle = '#6c6e67'; x.fillRect(0, 0, W, H); grime(x, W, H, 420, 0.1);
  const X = (v) => (v + ROOM.x) * S, Z = (v) => (v + ROOM.z) * S;
  // expansion joints
  x.strokeStyle = 'rgba(40,42,38,.55)'; x.lineWidth = 3; for (let i = -7.5; i <= 7.5; i += 3.75) { x.beginPath(); x.moveTo(X(i), 0); x.lineTo(X(i), H); x.stroke(); } for (const i of [-3.6, 0, 3.6]) { x.beginPath(); x.moveTo(0, Z(i)); x.lineTo(W, Z(i)); x.stroke(); }
  // hand-taped half court
  x.strokeStyle = 'rgba(236,228,205,.85)'; x.lineWidth = 9; x.beginPath(); x.rect(X(-1.8), Z(-7.2), 3.6 * S, 4.7 * S); x.stroke(); x.beginPath(); x.arc(X(0), Z(-2.5), 1.8 * S, 0, Math.PI); x.stroke(); x.beginPath(); x.arc(X(0), Z(-6.18), 5.2 * S, 0.08, Math.PI - 0.08); x.stroke();
  // bays
  x.fillStyle = 'rgba(240,236,222,.72)'; for (const s of [-1, 1]) for (const z of [-7.2, -2.3, 2.3, 7.05]) x.fillRect(X(s > 0 ? 6.3 : -9.5), Z(z), 3.2 * S, 11); x.save(); x.translate(X(0), Z(5)); x.fillStyle = 'rgba(240,236,222,.5)'; x.beginPath(); x.moveTo(-160, -16); x.lineTo(60, -16); x.lineTo(60, -52); x.lineTo(170, 0); x.lineTo(60, 52); x.lineTo(60, 16); x.lineTo(-160, 16); x.fill(); x.restore();
  // oil, tyre marks, cracks
  for (let i = 0; i < 9; i++) { const g = x.createRadialGradient(0, 0, 4, 0, 0, 70); g.addColorStop(0, 'rgba(18,17,15,.75)'); g.addColorStop(0.6, 'rgba(18,17,15,.35)'); g.addColorStop(1, 'rgba(18,17,15,0)'); x.save(); x.translate(i < 5 ? X(rand(6.8, 8.8) * (i % 2 ? 1 : -1)) : rand(W), rand(H)); x.scale(rand(0.4, 1.3), rand(0.4, 1)); x.fillStyle = g; x.fillRect(-70, -70, 140, 140); x.restore(); }
  x.lineWidth = 20; for (const o of [0, 150]) { x.strokeStyle = 'rgba(28,28,27,.16)'; x.beginPath(); x.moveTo(X(-7), Z(6) + o); x.bezierCurveTo(X(-2), Z(5) + o, X(2), Z(2) + o, X(9), Z(3) + o); x.stroke(); }
  x.strokeStyle = 'rgba(30,31,28,.6)'; x.lineWidth = 1.6; for (let i = 0; i < 16; i++) { let a = rand(W), b = rand(H), d = rand(6.28); x.beginPath(); x.moveTo(a, b); for (let k = 0; k < 14; k++) { d += rand(-0.6, 0.6); a += Math.cos(d) * 22; b += Math.sin(d) * 22; x.lineTo(a, b); } x.stroke(); }
  speckle(x, W, H, 20); return tex(c);
}
function wallTex(len, sign) {
  const S = 100, W = Math.round(len * S), H = Math.round(ROOM.h * S), [c, x] = canvas(W, H); x.fillStyle = '#b7b3a4'; x.fillRect(0, 0, W, H); const band = H - 1.35 * S; x.fillStyle = '#1b5f59'; x.fillRect(0, band, W, H); x.fillStyle = '#e8e2d0'; x.fillRect(0, band - 9, W, 9);
  x.strokeStyle = 'rgba(30,34,30,.16)'; x.lineWidth = 2; for (let r = 0; r * 20 < H; r++) { x.beginPath(); x.moveTo(0, r * 20); x.lineTo(W, r * 20); x.stroke(); for (let i = r % 2 * 20; i < W; i += 40) { x.beginPath(); x.moveTo(i, r * 20); x.lineTo(i, r * 20 + 20); x.stroke(); } }
  if (sign) { x.fillStyle = 'rgba(238,232,214,.92)'; x.font = '800 210px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; x.textBaseline = 'middle'; for (const [t, p] of sign) x.fillText(t, p * W, H * 0.4); }
  grime(x, W, H, 200, 0.12); for (let i = 0; i < 40; i++) { const a = rand(W), g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `rgba(30,28,22,${rand(0.25)})`); g.addColorStop(rand(0.3, 0.9), 'rgba(30,28,22,0)'); x.fillStyle = g; x.fillRect(a, 0, rand(3, 26), H); } x.fillStyle = 'rgba(15,16,14,.35)'; x.fillRect(0, H - 14, W, 14); speckle(x, W, H, 14); return tex(c);
}
function pillarTex(n) { const [c, x] = canvas(216, 410); x.fillStyle = '#aeaa9c'; x.fillRect(0, 0, 216, 410); x.save(); x.beginPath(); x.rect(0, 300, 216, 110); x.clip(); x.fillStyle = '#d9b62f'; x.fillRect(0, 300, 216, 110); x.fillStyle = '#1c1b18'; for (let i = -3; i < 8; i++) { x.beginPath(); x.moveTo(i * 54, 410); x.lineTo(i * 54 + 27, 410); x.lineTo(i * 54 + 137, 300); x.lineTo(i * 54 + 110, 300); x.fill(); } x.restore(); x.fillStyle = '#1b5f59'; x.fillRect(0, 150, 216, 92); x.fillStyle = '#eee8d6'; x.font = '800 84px "Barlow Condensed","Arial Narrow",Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 108, 199); grime(x, 216, 410, 40, 0.2); speckle(x, 216, 410, 16); return tex(c); }

export function itemGeo(b) {
  const g = new Geo(); switch (b.type || b.kind) {
    case 'ball': { const o = 0xc05f22; g.ball([0, 0, 0], 0.121, o, 40, 28); const n = g.c.length / 9; for (let i = 0; i < n; i++) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { x += g.p[i * 9 + k * 3]; y += g.p[i * 9 + k * 3 + 1]; z += g.p[i * 9 + k * 3 + 2]; } if (Math.abs(x) < 0.013 || Math.abs(y) < 0.013 || Math.abs(Math.abs(x) - 0.215 - y * y * 0.6) < 0.014) for (let k = 0; k < 9; k++) g.c[i * 9 + k] *= 0.16; } return g; }
    case 'bat': return g.loft([[-0.42, 0.024, 0.024], [-0.4, 0.018, 0.018], [-0.12, 0.016, 0.016], [0.1, 0.027, 0.027], [0.3, 0.036, 0.036], [0.42, 0.034, 0.034], [0.435, 0.02, 0.02]], 0xb98a4e, { box: 1, n: 9, shade: (r) => (r < 2 ? 0x26211d : 0xb98a4e) });
    case 'pipe': return g.tube([0, -0.38, 0], [0, 0.36, 0], 0.021, 0x7d8183).tube([-0.075, 0.36, 0], [0.075, 0.36, 0], 0.03, 0x6b5648);
    case 'bottle': return g.loft([[-0.107, 0.034, 0.034], [0.04, 0.037, 0.037], [0.075, 0.016, 0.016], [0.16, 0.0135, 0.0135]], 0x2f6b3c, { box: 1 }).loft([[-0.05, 0.0385, 0.0385], [0.02, 0.0385, 0.0385]], 0xe6dcc0, { box: 1, cap: false });
    case 'cone': return g.box([0, -0.25, 0], [0.17, 0.018, 0.17], 0x2a2826).loft([[-0.235, 0.125, 0.125], [-0.06, 0.09, 0.09], [0.1, 0.06, 0.06], [0.29, 0.024, 0.024]], 0xe2551f, { box: 1, n: 12, shade: (r) => (r === 1 ? 0xeee8dc : 0xe2551f) });
    case 'crate': { const h = [0.21, 0.16, 0.21]; g.box([0, 0, 0], [0.2, 0.15, 0.2], 0x7d5a35); for (const s of [-1, 1]) { for (const y of [-0.115, 0, 0.115]) { g.box([0, y, s * 0.205], [0.21, 0.044, 0.007], 0xa57c4c); g.box([s * 0.205, y, 0], [0.007, 0.044, 0.21], 0x9a7244); } for (const t of [-1, 1]) g.box([s * 0.19, 0, t * 0.214], [0.022, 0.16, 0.005], 0x6d4d2c); } return g; }
    case 'chair': { const m = 0x3d4a4c; for (const c of b.colliders) g.tube([c.a.x, c.a.y, c.a.z], [c.b.x, c.b.y, c.b.z], 0.012, m, 6); g.box([0, 0.03, -0.01], [0.21, 0.012, 0.19], 0x8c2f2a); return g.box([0, 0.33, -0.195], [0.2, 0.09, 0.01], 0x8c2f2a); }
    case 'bag': return g.loft([[-0.56, 0.12, 0.12], [-0.52, 0.17, 0.17], [-0.2, 0.182, 0.182], [0.2, 0.172, 0.172], [0.5, 0.165, 0.165], [0.55, 0.11, 0.11]], 0x6e2a20, { box: 1, n: 14, shade: (r) => (r === 2 ? 0x7d3226 : r === 4 ? 0x2a2421 : 0x6e2a20) });
    case 'chain': { for (let y = -b.len / 2; y < b.len / 2; y += 0.06) g.box([0, y + 0.03, 0], [0.013, 0.034, 0.006], 0x8b8e8f, { ry: (y * 100 | 0) % 2 ? 0 : 1.57 }); return g; }
  } return g.box([0, 0, 0], [0.1, 0.1, 0.1], 0xff00ff);
}

export class Stage {
  constructor(scene, game) {
    this.scene = scene; scene.background = new THREE.Color(0x15201e); scene.fog = new THREE.Fog(0x15201e, 11, 30); const { x, z, h } = ROOM, std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
    const plane = (w, d, mat, p, r) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.position.set(...p); m.rotation.set(...r); m.receiveShadow = true; scene.add(m); return m; };
    plane(2 * x, 2 * z, std({ map: floorTex(), roughness: 0.72 }), [0, 0, 0], [-Math.PI / 2, 0, 0]);
    plane(2 * x, 2 * z, std({ color: 0x6d6f68 }), [0, h, 0], [Math.PI / 2, 0, 0]);
    plane(2 * x, h, std({ map: wallTex(2 * x, [['Level −2', 0.115], ['Bay 40–62', 0.68]]) }), [0, h / 2, -z], [0, 0, 0]); plane(2 * x, h, std({ map: wallTex(2 * x, [['Pay before exit', 0.36]]) }), [0, h / 2, z], [0, Math.PI, 0]);
    plane(2 * z, h, std({ map: wallTex(2 * z) }), [-x, h / 2, 0], [0, Math.PI / 2, 0]); plane(2 * z, h, std({ map: wallTex(2 * z) }), [x, h / 2, 0], [0, -Math.PI / 2, 0]);
    const box = (w, H, d, mat, p, sh = true) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), mat); m.position.set(...p); m.castShadow = sh; m.receiveShadow = true; scene.add(m); return m; };
    PILLARS.forEach(([a, b], i) => box(0.54, h, 0.54, std({ map: pillarTex(['D4', 'D5', 'E4', 'E5'][i]) }), [a, h / 2, b]));
    const beam = std({ color: 0x7c7d75 }); for (const b of [-3.1, 3.4]) box(2 * x, 0.34, 0.4, beam, [0, h - 0.17, b], false); for (const a of [-5, 5]) box(0.4, 0.26, 2 * z, beam, [a, h - 0.13, 0], false);
    const fix = new Geo(); for (const [r, zz, c] of [[0.06, -5.2, 0xa33a2a], [0.045, -5.0, 0x7f8787], [0.08, 5.9, 0x7f8787]]) fix.tube([-x, h - 0.45, zz], [x, h - 0.45, zz], r, c, 8); for (let i = -9; i < 9; i += 3) fix.box([i, h - 0.42, -5.1], [0.02, 0.12, 0.2], 0x4c4f4c);
    fix.box([-4.9, 1.6, -z + 0.09], [0.28, 0.4, 0.09], 0x9aa19c).box([-4.9, 1.6, -z + 0.19], [0.24, 0.36, 0.01], 0xaab1ab).box([4.0, 1.04, z - 0.03], [0.48, 1.04, 0.04], 0x3e4b49).box([4.35, 1.0, z - 0.09], [0.05, 0.015, 0.03], 0xb9bdb9);
    fix.box([-2.2, 0.55, z - 0.25], [0.3, 0.55, 0.22], 0xc7b23a).box([-2.2, 0.8, z - 0.48], [0.16, 0.12, 0.01], 0x1b2a2a); // pay machine
    // hoop
    const B = HOOP; fix.tube([-0.3, B.y + 0.42, B.z - 0.38], [-0.3, B.y + 0.42, -z], 0.03, 0x2d3533).tube([0.3, B.y + 0.42, B.z - 0.38], [0.3, B.y + 0.42, -z], 0.03, 0x2d3533).box([0, B.y, B.z - 0.29], [0.07, 0.03, 0.06], 0xd8481f);
    const fm = new THREE.Mesh(fix.build(), std({ vertexColors: true, flatShading: true, roughness: 0.6 })); fm.castShadow = fm.receiveShadow = true; scene.add(fm);
    const [bc, bx] = canvas(372, 252); bx.fillStyle = '#ece7da'; bx.fillRect(0, 0, 372, 252); bx.strokeStyle = '#c8412a'; bx.lineWidth = 14; bx.strokeRect(8, 8, 356, 236); bx.lineWidth = 9; bx.strokeRect(126, 92, 120, 92); grime(bx, 372, 252, 40, 0.25); box(1.24, 0.84, 0.04, std({ map: tex(bc) }), [B.x, B.y + 0.42, B.z - 0.36]);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(B.r, 0.011, 8, 28), std({ color: 0xd8481f, roughness: 0.4 })); rim.rotation.x = Math.PI / 2; rim.position.set(B.x, B.y, B.z); rim.castShadow = true; scene.add(rim);
    this.netG = new THREE.BufferGeometry(); this.netG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12 * 5 * 2 * 2 * 3), 3)); const net = new THREE.LineSegments(this.netG, new THREE.LineBasicMaterial({ color: 0xe9e4d6 })); net.frustumCulled = false; scene.add(net); this.kick = 0; this.netT = 0;
    this.cars(scene); this.lights(scene, box); this.meshes = new Map(); for (const b of [...game.items, game.bag.bag, ...game.bag.links]) this.addItem(b);
  }
  addItem(b) { const m = new THREE.Mesh(itemGeo(b).build(), fleshMaterial({ roughness: { metal: 0.4, glass: 0.12 }[b.mat] ?? 0.75, metalness: b.mat === 'metal' ? 0.35 : 0 })); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); this.meshes.set(b, m); }
  cars(scene) {
    for (const c of CARS) {
      const g = new Geo(), dark = 0x1b2224, tr = 0xb8b8ae; g.loft([[-2.13, 0.78, 0.2, 0, 0.56], [-2.06, 0.85, 0.28, 0, 0.58], [-1.3, 0.87, 0.32, 0, 0.6], [1.2, 0.87, 0.33, 0, 0.6], [2.04, 0.84, 0.28, 0, 0.56], [2.13, 0.78, 0.2, 0, 0.54]], c.color, { axis: 'z', n: 12, box: 0.35 });
      const roof = [[-1.25, 0.72, 0.02, 0, 0.94], [-0.75, 0.64, 0.23, 0, 1.14], [0.35, 0.64, 0.24, 0, 1.14], [1.0, 0.72, 0.02, 0, 0.94]]; g.loft(roof, dark, { axis: 'z', n: 12, box: 0.35, cap: false }); g.box([0, 1.37, -0.2], [0.58, 0.018, 0.56], c.color); for (const s of [-1, 1]) { g.box([s * 0.645, 1.15, -0.22], [0.012, 0.24, 0.035], c.color); g.box([s * 0.875, 0.5, 0], [0.012, 0.03, 1.9], tr); g.box([s * 0.93, 0.98, 0.72], [0.07, 0.05, 0.03], dark); for (const z of [-1.32, 1.32]) { g.tube([s * 0.7, 0.31, z], [s * 0.88, 0.31, z], 0.31, 0x161616, 14); g.tube([s * 0.84, 0.31, z], [s * 0.892, 0.31, z], 0.17, tr, 10); } g.box([s * 0.6, 0.62, 2.12], [0.16, 0.075, 0.02], 0xf3eed2); g.box([s * 0.62, 0.62, -2.12], [0.17, 0.065, 0.02], 0xa3231d); }
      for (const z of [-2.16, 2.16]) g.box([0, 0.4, z], [0.84, 0.05, 0.045], tr); g.box([0, 0.62, 2.12], [0.38, 0.07, 0.015], 0x23282a); g.box([0, 0.52, -2.145], [0.24, 0.055, 0.01], 0xe4dfc8);
      const m = new THREE.Mesh(g.build(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.38, metalness: 0.15 })); m.position.set(c.x, 0, c.z); m.rotation.y = c.yaw; m.castShadow = m.receiveShadow = true; scene.add(m);
    }
  }
  lights(scene, box) {
    scene.add(new THREE.HemisphereLight(0xe2ebe4, 0x7c7265, 1.75)); const key = this.key = new THREE.SpotLight(0xfff0d2, 62, 17, 1.15, 0.6, 1.6); key.position.set(1.6, ROOM.h - 0.12, 1.2); key.target.position.set(-0.2, 0, -0.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.035; key.shadow.camera.near = 0.3; key.shadow.camera.far = 14; key.shadow.radius = 4; scene.add(key, key.target);
    this.tubes = []; const cas = new THREE.MeshStandardMaterial({ color: 0x9ea39c, roughness: 0.6 });
    for (const [x, z, on] of [[1.6, 1.2, 1], [-3.2, 1.2, 1], [0, -4.6, 1], [-7.4, -2.2, 0.8], [7.4, -2.2, 1], [7.4, 4.4, 0.7], [-7.4, 4.4, 1]]) { const mat = new THREE.MeshBasicMaterial({ color: 0xeafff2 }), y = ROOM.h - 0.1; box(1.5, 0.05, 0.22, cas, [x, ROOM.h - 0.03, z], false); const t = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.4, 8), mat); t.rotation.z = Math.PI / 2; t.position.set(x, y, z); scene.add(t); let l = null; if (!(x === 1.6)) { l = new THREE.PointLight(0xdcf5e6, 13 * on, 9, 1.6); l.position.set(x, y - 0.25, z); scene.add(l); } this.tubes.push({ mat, l, i: l?.intensity || 0, flick: x === -7.4 && z < 0 }); }
    const e = new THREE.PointLight(0xff5a3a, 5, 5, 1.8); e.position.set(4, 2.4, ROOM.z - 0.4); scene.add(e); const [c, x] = canvas(256, 96); x.fillStyle = '#d43a22'; x.fillRect(0, 0, 256, 96); x.fillStyle = '#fff4e4'; x.font = '800 74px "Barlow Condensed","Arial Narrow",Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Exit', 128, 52); const s = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.225), new THREE.MeshBasicMaterial({ map: tex(c) })); s.position.set(4, 2.32, ROOM.z - 0.02); s.rotation.y = Math.PI; scene.add(s);
  }
  update(al, dt, t) {
    for (const [b, m] of this.meshes) { m.visible = b.active; if (!b.active) continue; const p = b.p, o = b.pp, q = b.q, r = b.pq; m.position.set(lerp(o.x, p.x, al), lerp(o.y, p.y, al), lerp(o.z, p.z, al)); m.quaternion.set(r.x, r.y, r.z, r.w).slerp(tq.set(q.x, q.y, q.z, q.w), al); }
    for (const T of this.tubes) if (T.flick) { const k = Math.sin(t * 31) * Math.sin(t * 7.3) > 0.55 || Math.sin(t * 0.7) > 0.93 ? 0.2 : 1; T.mat.color.setHex(k < 1 ? 0x4a5a52 : 0xeafff2); if (T.l) T.l.intensity = T.i * k; }
    this.kick *= Math.exp(-dt * 3.2); this.netT += dt; const P = this.netG.attributes.position; let i = 0; const pt = (a, r) => { const u = r / 5, w = Math.sin(this.netT * 14 - r) * this.kick * u, R = HOOP.r * (1 - 0.42 * u) * (1 + this.kick * 0.45 * Math.sin(u * 3.1)), th = (a + (r % 2) * 0.5) / 12 * Math.PI * 2; return [HOOP.x + Math.cos(th) * R + w * 0.05, HOOP.y - u * 0.4 + this.kick * 0.13 * u * Math.sin(this.netT * 14), HOOP.z + Math.sin(th) * R + w * 0.08]; };
    if (this.kick > 0.004 || !this.netInit) { this.netInit = true; for (let r = 0; r < 5; r++) for (let a = 0; a < 12; a++) { const A = pt(a, r); for (const k of [0, r % 2 ? 1 : -1]) { const B = pt((a + k + 12) % 12, r + 1); P.setXYZ(i++, ...A); P.setXYZ(i++, ...B); } } P.needsUpdate = true; }
  }
}
const tq = new THREE.Quaternion();

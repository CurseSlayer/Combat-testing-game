// Droplets, spatter decals, growing pools, teeth and glass. Droplets are ballistic and leave a mark where they land.
import { THREE, goreUniform } from './geo.js';
import { ROOM, PILLARS } from './arena.js';
import { V, rand, clamp } from './math.js';

const ND = 700, NS = 1500, NB = 90;
function atlas() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  for (let k = 0; k < 4; k++) {
    const ox = (k & 1) * 256 + 128, oy = (k >> 1) * 256 + 128; x.save(); x.beginPath(); x.rect(ox - 126, oy - 126, 252, 252); x.clip(); x.fillStyle = '#fff'; const blob = (a, b, r) => { x.beginPath(); x.arc(ox + a, oy + b, r, 0, 7); x.fill(); };
    if (k === 0) { x.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, r = 92 + Math.sin(a * 3 + 1) * 10 + Math.sin(a * 7) * 6; x.lineTo(ox + Math.cos(a) * r, oy + Math.sin(a) * r); } x.fill(); } // pool
    if (k === 1) { blob(0, 0, 46); for (let i = 0; i < 26; i++) { const a = rand(6.28), d = rand(40, 112); blob(Math.cos(a) * d, Math.sin(a) * d, rand(2, 11) * (1.3 - d / 130)); x.lineWidth = rand(2, 7); x.strokeStyle = '#fff'; if (i % 3 === 0) { x.beginPath(); x.moveTo(ox, oy); x.lineTo(ox + Math.cos(a) * d * 0.8, oy + Math.sin(a) * d * 0.8); x.stroke(); } } }
    if (k === 2) { for (let i = 0; i < 9; i++) blob(rand(-14, 14), i * 11 - 60, 24 - i * 2); for (let i = 0; i < 12; i++) blob(rand(-24, 24), rand(30, 115), rand(2, 8)); } // directional
    if (k === 3) for (let i = 0; i < 46; i++) { const a = rand(6.28), d = rand(0, 1) ** 0.7 * 112; blob(Math.cos(a) * d, Math.sin(a) * d, rand(2, 9)); }
    x.restore();
  }
  const t = new THREE.CanvasTexture(c); return t;
}
export class Gore {
  constructor(scene) {
    this.drops = Array.from({ length: ND }, () => ({ on: 0, p: V(), v: V(), r: 0.01, sweat: 0 })); this.di = 0;
    this.dm = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.2, color: 0xffffff }), ND); this.dm.frustumCulled = false; this.dm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.dm);
    const g = new THREE.PlaneGeometry(1, 1), uv = this.uv = new THREE.InstancedBufferAttribute(new Float32Array(NS * 2), 2); g.setAttribute('aCell', uv);
    const m = new THREE.MeshStandardMaterial({ alphaMap: null, map: atlas(), color: 0x5a0506, roughness: 0.16, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = uv * .5 + aCell;'); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'float aa = texture2D(map, vMapUv).a; diffuseColor.a *= smoothstep(.35, .62, aa) * .93; if (diffuseColor.a < .02) discard; diffuseColor.rgb *= mix(1.5, .8, smoothstep(.5, 1., aa));'); };
    this.sm = new THREE.InstancedMesh(g, m, NS); this.sm.frustumCulled = false; this.sm.receiveShadow = true; this.sm.renderOrder = 1; scene.add(this.sm); this.si = 0; this.decals = Array.from({ length: NS }, () => null);
    this.bits = Array.from({ length: NB }, () => ({ on: 0, p: V(), v: V(), a: V(), w: V(), s: V() })); this.bi = 0; this.bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.3, flatShading: true }), NB); this.bm.frustumCulled = false; this.bm.castShadow = true; scene.add(this.bm); this.clear();
  }
  clear() { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < NS; i++) { this.sm.setMatrixAt(i, z); this.decals[i] = null; } for (let i = 0; i < ND; i++) { this.dm.setMatrixAt(i, z); this.dm.setColorAt(i, new THREE.Color(0x6a0608)); this.drops[i].on = 0; } for (let i = 0; i < NB; i++) { this.bm.setMatrixAt(i, z); this.bm.setColorAt(i, new THREE.Color(1, 1, 1)); this.bits[i].on = 0; } this.sm.instanceMatrix.needsUpdate = this.dm.instanceMatrix.needsUpdate = this.bm.instanceMatrix.needsUpdate = true; }
  drop(p, v, r, sweat = 0) { if (!sweat && !goreUniform.value) return; const i = this.di, d = this.drops[i]; this.di = (i + 1) % ND; d.on = 1; d.t = 0; d.p = V(p.x, p.y, p.z); d.v = v; d.r = r; d.sweat = sweat; this.dm.setColorAt(i, sweat ? C1 : C2); this.dm.instanceColor.needsUpdate = true; }
  spray(p, dir, n, sp, r = 0.007, spread = 0.55, sweat = 0) { for (let i = 0; i < n; i++) { const s = sp * rand(0.25, 1.15); this.drop(p, V(dir.x * s + rand(-1, 1) * sp * spread, dir.y * s + rand(-0.3, 1) * sp * spread, dir.z * s + rand(-1, 1) * sp * spread), r * rand(0.4, 1.5), sweat); } }
  decal(p, n, size, cell, dir) {
    if (!goreUniform.value) return; const i = this.si; this.si = (i + 1) % NS; const N = tn.set(n.x, n.y, n.z), up = Math.abs(n.y) > 0.9; const a = dir && Math.hypot(dir.x, dir.y, dir.z) > 0.5 ? null : rand(6.28);
    q0.setFromUnitVectors(Z, N); if (a === null) { t0.set(0, -1, 0).applyQuaternion(q0); t1.set(dir.x, dir.y, dir.z).projectOnPlane(N).normalize(); q1.setFromUnitVectors(t0, t1); q0.premultiply(q1); } else { q1.setFromAxisAngle(N, a); q0.premultiply(q1); }
    const d = this.decals[i] = { p: new THREE.Vector3(p.x, p.y, p.z).addScaledVector(N, 0.0015 + (i % 40) * 0.00006), q: q0.clone(), s: size, sy: a === null ? size * 1.5 : size, up, cell, grow: 0, max: size }; this.uv.setXY(i, (cell & 1) * 0.5, cell < 2 ? 0.5 : 0); this.uv.needsUpdate = true; this.setD(i, d); return d;
  }
  setD(i, d) { m0.compose(d.p, d.q, t0.set(d.s, d.sy, 1)); this.sm.setMatrixAt(i, m0); this.sm.instanceMatrix.needsUpdate = true; }
  pool(p, rate) { // feed the nearest pool, or start one
    if (!goreUniform.value) return; for (let i = 0; i < NS; i++) { const d = this.decals[i]; if (d && d.cell === 0 && Math.hypot(d.p.x - p.x, d.p.z - p.z) < d.s * 0.4 + 0.1) { if (d.s < 1.1) { d.s += rate / (0.6 + d.s * 5); d.sy = d.s; this.setD(i, d); } return; } } this.decal(V(p.x, 0, p.z), V(0, 1, 0), 0.05, 0);
  }
  bit(p, v, size, color) { const i = this.bi, b = this.bits[i]; this.bi = (i + 1) % NB; Object.assign(b, { on: 1, t: 0, p: V(p.x, p.y, p.z), v, a: V(rand(6), rand(6), rand(6)), w: V(rand(-20, 20), rand(-20, 20), rand(-20, 20)), s: V(size * rand(0.7, 1.2), size * rand(0.7, 1.4), size * rand(0.5, 1)) }); this.bm.setColorAt(i, new THREE.Color(color)); this.bm.instanceColor.needsUpdate = true; }
  update(dt) {
    let any = false; const RX = ROOM.x, RZ = ROOM.z;
    for (let i = 0; i < ND; i++) {
      const d = this.drops[i]; if (!d.on) continue; any = true; d.t += dt; d.v.y -= 9.81 * dt; const k = 1 - dt * 0.6; d.v.x *= k; d.v.z *= k; const p = d.p, v = d.v; p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt; let n = null;
      if (p.y < 0) { n = V(0, 1, 0); p.y = 0; } else if (Math.abs(p.x) > RX) { n = V(-Math.sign(p.x), 0, 0); p.x = Math.sign(p.x) * RX; } else if (Math.abs(p.z) > RZ) { n = V(0, 0, -Math.sign(p.z)); p.z = Math.sign(p.z) * RZ; } else for (const [a, b] of PILLARS) if (Math.abs(p.x - a) < 0.27 && Math.abs(p.z - b) < 0.27) { const dx = p.x - a, dz = p.z - b; if (Math.abs(dx) > Math.abs(dz)) { n = V(Math.sign(dx), 0, 0); p.x = a + n.x * 0.27; } else { n = V(0, 0, Math.sign(dz)); p.z = b + n.z * 0.27; } break; }
      if (n || d.t > 4) { if (n && !d.sweat) { const f = Math.hypot(v.x, v.z), fast = n.y ? f > 2.2 : true; this.decal(p, n, d.r * (n.y ? rand(9, 21) : rand(9, 20)), fast ? 2 : Math.random() < 0.5 ? 1 : 3, fast ? (n.y ? V(v.x, 0, v.z) : V(0, -1, 0)) : null); } d.on = 0; m0.makeScale(0, 0, 0); this.dm.setMatrixAt(i, m0); continue; }
      const s = Math.hypot(v.x, v.y, v.z); q0.setFromUnitVectors(Y, t1.set(v.x / s, v.y / s, v.z / s)); m0.compose(t0.set(p.x, p.y, p.z), q0, t1.set(d.r * 0.7, d.r * (1 + s * 0.35), d.r * 0.7)); this.dm.setMatrixAt(i, m0);
    }
    if (any || this.was) this.dm.instanceMatrix.needsUpdate = true; this.was = any; let ab = false;
    for (let i = 0; i < NB; i++) { const b = this.bits[i]; if (!b.on) continue; ab = true; const { p, v, a, w, s } = b; v.y -= 9.81 * dt; p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt; a.x += w.x * dt; a.y += w.y * dt; a.z += w.z * dt; if (p.y < s.y / 2) { p.y = s.y / 2; if (v.y < -0.4) { v.y *= -0.38; this.onBit?.(p, -v.y); } else v.y = 0; for (const o of [v, w]) { o.x *= 0.6; o.z *= 0.6; } w.y *= 0.6; if (Math.abs(v.x) + Math.abs(v.z) + Math.abs(v.y) < 0.05) b.on = 0; } if (Math.abs(p.x) > RX) { p.x = Math.sign(p.x) * RX; v.x *= -0.4; } if (Math.abs(p.z) > RZ) { p.z = Math.sign(p.z) * RZ; v.z *= -0.4; } q0.setFromEuler(e0.set(a.x, a.y, a.z)); m0.compose(t0.set(p.x, p.y, p.z), q0, t1.set(s.x, s.y, s.z)); this.bm.setMatrixAt(i, m0); }
    if (ab) this.bm.instanceMatrix.needsUpdate = true;
  }
}
const Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0), tn = new THREE.Vector3(), t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), m0 = new THREE.Matrix4(), e0 = new THREE.Euler(), C1 = new THREE.Color(0x9fa4a0), C2 = new THREE.Color(0x6a0608);

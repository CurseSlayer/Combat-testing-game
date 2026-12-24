// Tiny low-poly modelling kit: lofted tubes, boxes and blobs merged into one flat-shaded, vertex-coloured mesh.
import * as THREE from '../vendor/three.module.min.js';
export { THREE };

export class Geo {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, col) { this.p.push(...a, ...b, ...c); const k = new THREE.Color(col); for (let i = 0; i < 3; i++) this.c.push(k.r, k.g, k.b); return this; }
  quad(a, b, c, d, col) { return this.tri(a, b, c, col).tri(a, c, d, col); }
  // rings: [along, rx, rz, offX, offZ]; axis 'y' (default) or 'z' (then rx = width, rz = height)
  loft(rings, col, { n = 10, box = 0.72, axis = 'y', cap = true, shade } = {}) {
    if (rings[0][0] > rings[rings.length - 1][0]) { const m = rings.length - 2, sh = shade; rings = [...rings].reverse(); if (sh) shade = (r, i, k) => sh(m - r, i, k); } // keep faces outward
    const pts = rings.map(([y, rx, rz, ox = 0, oz = 0]) => Array.from({ length: n }, (_, i) => {
      const a = (i + 0.5) / n * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), u = Math.sign(c) * Math.abs(c) ** box * rx + ox, v = Math.sign(s) * Math.abs(s) ** box * rz + oz;
      return axis === 'y' ? [u, y, v] : [-u, v, y];
    }));
    for (let r = 0; r + 1 < pts.length; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, k = shade ? shade(r, i, n) ?? col : col; this.quad(pts[r][i], pts[r + 1][i], pts[r + 1][j], pts[r][j], k); }
    if (cap) for (const [r, f] of [[0, 0], [pts.length - 1, 1]]) { const m = pts[r].reduce((s, p) => s.map((x, i) => x + p[i] / n), [0, 0, 0]); for (let i = 0; i < n; i++) { const j = (i + 1) % n; f ? this.tri(pts[r][i], m, pts[r][j], shade ? shade(r - 1, i, n) ?? col : col) : this.tri(pts[r][j], m, pts[r][i], shade ? shade(0, i, n) ?? col : col); } }
    return this;
  }
  box(c, h, col, { rx = 0, ry = 0, rz = 0, taper = 1 } = {}) {
    const e = new THREE.Euler(rx, ry, rz), v = [];
    for (let i = 0; i < 8; i++) { const t = i & 2 ? taper : 1; const q = new THREE.Vector3((i & 1 ? 1 : -1) * h[0] * t, (i & 2 ? 1 : -1) * h[1], (i & 4 ? 1 : -1) * h[2] * t).applyEuler(e); v.push([q.x + c[0], q.y + c[1], q.z + c[2]]); }
    for (const [a, b, d, f] of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 4, 6, 2], [1, 3, 7, 5], [2, 6, 7, 3], [0, 1, 5, 4]]) this.quad(v[a], v[b], v[d], v[f], col);
    return this;
  }
  ball(c, r, col, n = 8, m = 6) { const [a, b, d] = Array.isArray(r) ? r : [r, r, r]; const R = []; for (let i = 0; i <= m; i++) { const t = -Math.cos(i / m * Math.PI), s = Math.sqrt(Math.max(0, 1 - t * t)); R.push([c[1] + t * b, s * a + 1e-4, s * d + 1e-4, c[0], c[2]]); } return this.loft(R, col, { n, box: 1, cap: false }); }
  tube(a, b, r, col, n = 7) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    const g = new Geo().loft([[0, r, r], [l, r, r]], col, { n, box: 1 }); for (let i = 0; i < g.p.length; i += 3) { const v = new THREE.Vector3(g.p[i], g.p[i + 1], g.p[i + 2]).applyQuaternion(q).add(A); this.p.push(v.x, v.y, v.z); } this.c.push(...g.c); return this;
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals(); return g; }
}

// Vertex-coloured material that can be bled on and bruised at any point of its surface.
const NW = 8;
export function fleshMaterial(o = {}) {
  const u = { uW: { value: Array.from({ length: NW }, () => new THREE.Vector4(0, 0, 0, 0)) }, uK: { value: Array.from({ length: NW }, () => new THREE.Vector2(0, 0)) }, uDown: { value: new THREE.Vector3(0, -1, 0) }, uGore: goreUniform };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82, metalness: 0, ...o }); m.userData.u = u; m.userData.next = 0;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLP; uniform vec4 uW[${NW}]; uniform vec2 uK[${NW}]; uniform vec3 uDown; uniform float uGore; float gBlood;
      float h3(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { gBlood = 0.; float br = 0.; float n = n3(vLP * 95.) * .65 + n3(vLP * 240.) * .35;
        for (int i = 0; i < ${NW}; i++) { float r = uW[i].w; if (r <= 0.) continue; vec3 d = vLP - uW[i].xyz; float l = length(d), a = uK[i].x;
          gBlood = max(gBlood, a * smoothstep(1., .55, l / r + (n - .5) * 1.1));
          float dn = dot(d, uDown); vec3 lt = d - uDown * dn; float sp = n3(lt * 130. + uW[i].xyz * 40.), run = r * (.6 + a * 3.2) * smoothstep(.45, .8, sp);
          if (dn > 0. && dn < run) gBlood = max(gBlood, a * smoothstep(r * .85, r * .5, length(lt)) * smoothstep(run, run * .8, dn));
          br = max(br, uK[i].y * smoothstep(1.7, .2, l / max(r, .03) + (n - .5) * .5)); }
        gBlood *= uGore; vec3 bc = mix(vec3(.27,.13,.24), vec3(.42,.30,.12), smoothstep(.5, .1, br)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .35 + bc * .5, br * .75);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.30,.008,.008), vec3(.11,.0,.003), n), clamp(gBlood * 1.15, 0., .96)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .22, clamp(gBlood, 0., 1.));');
  };
  m.customProgramCacheKey = () => 'flesh'; return m;
}
export const goreUniform = { value: 1 };
export function wound(mat, p, r, blood, bruise) {
  const { uW, uK } = mat.userData.u; let k = -1;
  for (let i = 0; i < NW; i++) { const w = uW.value[i]; if (w.w > 0 && Math.hypot(w.x - p.x, w.y - p.y, w.z - p.z) < Math.max(w.w, r) * 0.7) { k = i; break; } }
  if (k < 0) { k = mat.userData.next; mat.userData.next = (k + 1) % NW; uW.value[k].set(p.x, p.y, p.z, r); uK.value[k].set(Math.min(1, blood), Math.min(1, bruise)); return; }
  uW.value[k].w = Math.min(0.13, Math.max(uW.value[k].w, r) + r * 0.12); uK.value[k].x = Math.min(1, uK.value[k].x + blood * 0.7); uK.value[k].y = Math.min(1, uK.value[k].y + bruise * 0.6);
}
export function washWounds(mat) { for (const w of mat.userData.u.uW.value) w.w = 0; mat.userData.next = 0; }

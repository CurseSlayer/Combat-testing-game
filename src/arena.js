// Level data shared by the physics (collision) and the renderer (what it looks like).
import { Body, Joint } from './physics.js';
import { V, Q, qx, qy, qz, qmul, rand } from './math.js';

export const ROOM = { x: 9.5, z: 7.2, h: 4.1 };
export const HOOP = { x: 0, y: 2.7, z: -6.18, r: 0.225 };
export const PILLARS = [[-5, -3.1], [5, -3.1], [-5, 3.4], [5, 3.4]];
export const CARS = [{ x: -7.6, z: -4.85, yaw: 0.03, color: 0x7d2f2a }, { x: 7.7, z: -4.8, yaw: Math.PI - 0.05, color: 0x2f5d62 }, { x: 7.75, z: 4.6, yaw: 0.02, color: 0xc9b98f }];

export function buildArena(world) {
  const st = (x, y, z, hx, hy, hz, yaw = 0, o = {}) => { const b = new Body({ mass: 0, pos: V(x, y, z), quat: qy(yaw), friction: 0.7, ...o }); b.box(V(hx, hy, hz)); b.kind = 'static'; b.mat = o.mat || 'concrete'; world.addBody(b); return b; };
  const { x, z, h } = ROOM;
  st(-x - 0.5, h / 2, 0, 0.5, h, z + 1); st(x + 0.5, h / 2, 0, 0.5, h, z + 1); st(0, h / 2, -z - 0.5, x + 1, h, 0.5); st(0, h / 2, z + 0.5, x + 1, h, 0.5); st(0, h + 0.5, 0, x + 1, 0.5, z + 1);
  for (const [px, pz] of PILLARS) st(px, h / 2, pz, 0.27, h / 2, 0.27);
  for (const c of CARS) { st(c.x, 0.58, c.z, 0.86, 0.34, 2.12, c.yaw, { mat: 'metal', restitution: 0.1 }); const o = Math.cos(c.yaw) * -0.15; st(c.x, 1.12, c.z + o, 0.7, 0.24, 1.05, c.yaw, { mat: 'metal', restitution: 0.1 }); }
  st(HOOP.x, HOOP.y + 0.42, HOOP.z - 0.36, 0.62, 0.42, 0.02, 0, { restitution: 0.6, mat: 'board' });
  const rim = new Body({ mass: 0, pos: V(HOOP.x, HOOP.y, HOOP.z), restitution: 0.55, friction: 0.5 }); rim.kind = 'static'; rim.mat = 'rim';
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, b = (i + 1) / 12 * Math.PI * 2, r = HOOP.r; rim.capsule(V(Math.cos(a) * r, 0, Math.sin(a) * r), V(Math.cos(b) * r, 0, Math.sin(b) * r), 0.011); }
  rim.capsule(V(0, 0, -HOOP.r), V(0, 0, -0.34), 0.03); world.addBody(rim);
}

const rod = (m, l, r) => V(m * l * l / 12 * 1.3, Math.max(0.002, m * r * r), m * l * l / 12 * 1.3);
export const ITEM_TYPES = {
  ball: () => { const b = new Body({ mass: 0.62, inertia: V(0.006, 0.006, 0.006), restitution: 0.78, friction: 0.8, linDamp: 0.06, angDamp: 0.4 }); b.sphere(V(), 0.121); b.kind = 'ball'; b.hard = 0.72; b.mat = 'rubber'; return b; },
  bat: () => { const b = new Body({ mass: 1.0, inertia: rod(1.0, 0.8, 0.04), restitution: 0.25, friction: 0.5, angDamp: 0.6 }); b.capsule(V(0, -0.36, 0), V(0, 0.0, 0), 0.018); b.capsule(V(0, 0.08, 0), V(0, 0.4, 0), 0.034); b.grip = V(0, -0.28, 0); b.weapon = 'bat'; b.hard = 1.25; b.mat = 'wood'; return b; },
  pipe: () => { const b = new Body({ mass: 1.5, inertia: rod(1.5, 0.75, 0.03), restitution: 0.2, friction: 0.5, angDamp: 0.6 }); b.capsule(V(0, -0.36, 0), V(0, 0.36, 0), 0.022); b.capsule(V(-0.05, 0.36, 0), V(0.05, 0.36, 0), 0.03); b.grip = V(0, -0.27, 0); b.weapon = 'pipe'; b.hard = 1.4; b.mat = 'metal'; return b; },
  bottle: () => { const b = new Body({ mass: 0.6, inertia: rod(0.8, 0.3, 0.04), restitution: 0.25, friction: 0.5, angDamp: 0.6 }); b.capsule(V(0, -0.07, 0), V(0, 0.05, 0), 0.037); b.capsule(V(0, 0.08, 0), V(0, 0.15, 0), 0.015); b.grip = V(0, 0.1, 0); b.flip = true; b.weapon = 'bottle'; b.hard = 1.35; b.mat = 'glass'; b.breaks = 5.5; return b; },
  cone: () => { const b = new Body({ mass: 1.3, inertia: V(0.05, 0.04, 0.05), restitution: 0.3, friction: 0.8, angDamp: 0.8 }); b.capsule(V(0, -0.12, 0), V(0, 0.28, 0), 0.055); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.sphere(V(x * 0.13, -0.24, z * 0.13), 0.02); b.sphere(V(0, -0.17, 0), 0.09); b.grip = V(0, 0.26, 0); b.weapon = 'cone'; b.hard = 0.6; b.mat = 'rubber'; return b; },
  crate: () => { const b = new Body({ mass: 9, inertia: V(0.32, 0.32, 0.32), restitution: 0.05, friction: 0.7, angDamp: 0.5 }); b.box(V(0.21, 0.16, 0.21)); b.kind = 'crate'; b.hard = 1; b.mat = 'wood'; return b; },
  chair: () => {
    const b = new Body({ mass: 3.2, inertia: V(0.2, 0.16, 0.2), restitution: 0.15, friction: 0.6, angDamp: 0.6 }); const s = 0.2;
    for (const x of [-s, s]) { b.capsule(V(x, -0.42, 0.17), V(x, 0.02, 0.17), 0.013); b.capsule(V(x, -0.42, -0.19), V(x, 0.42, -0.19), 0.013); b.capsule(V(x, 0.02, 0.17), V(x, 0.02, -0.19), 0.016); }
    b.capsule(V(-s, 0.02, 0), V(s, 0.02, 0), 0.016); b.capsule(V(-s, 0.4, -0.19), V(s, 0.4, -0.19), 0.02); b.capsule(V(-s, 0.27, -0.19), V(s, 0.27, -0.19), 0.02);
    b.grip = V(0, 0.4, -0.19); b.weapon = 'chair'; b.hard = 1.1; b.mat = 'metal'; return b;
  },
};
export function spawnItem(world, type, pos, quat = Q()) {
  const b = ITEM_TYPES[type](); b.type = type; if (!b.kind) b.kind = 'item'; b.canSleep = true; b.teleport(pos, quat); b.spawn = { pos: V(pos.x, pos.y, pos.z), quat }; return world.addBody(b);
}
// Punch bag on a chain, bolted to the ceiling.
export function spawnBag(world, x, z) {
  const top = new Body({ mass: 0, pos: V(x, ROOM.h, z) }); top.kind = 'static'; world.addBody(top); let prev = top, pl = V();
  const links = []; const L = (ROOM.h - 1.95) / 3;
  for (let i = 0; i < 3; i++) { const b = new Body({ mass: 1.4, inertia: V(0.05, 0.05, 0.05), pos: V(x, ROOM.h - L * (i + 0.5), z), angDamp: 1.5 }); b.capsule(V(0, L / 2, 0), V(0, -L / 2, 0), 0.015); b.kind = 'chain'; b.len = L; world.addBody(b); world.addJoint(new Joint(prev, b, pl, V(0, L / 2, 0), { passive: 0.2 })); prev = b; pl = V(0, -L / 2, 0); links.push(b); }
  const b = new Body({ mass: 32, inertia: V(2.4, 0.5, 2.4), pos: V(x, 1.38, z), angDamp: 0.9, friction: 0.7, restitution: 0.05 }); b.capsule(V(0, 0.38, 0), V(0, -0.38, 0), 0.17); b.kind = 'bag'; b.mat = 'leather'; b.hard = 0.5; world.addBody(b);
  world.addJoint(new Joint(prev, b, pl, V(0, 0.57, 0), { passive: 0.8 })); return { bag: b, links };
}
export const LOADOUT = [
  ['ball', V(0, 0.4, -1.5), Q()], ['bat', V(-3.6, 0.05, 1.2), qmul(qy(0.6), qz(Math.PI / 2))], ['pipe', V(3.7, 0.05, -1.4), qmul(qy(2.1), qz(Math.PI / 2))],
  ['bottle', V(-1.9, 0.12, 4.6), Q()], ['bottle', V(-1.65, 0.12, 4.75), Q()], ['bottle', V(3.1, 0.12, 5.3), Q()],
  ['cone', V(-4.2, 0.27, -4.4), Q()], ['cone', V(4.2, 0.27, -4.4), Q()], ['cone', V(4.1, 0.27, 2.3), Q()],
  ['crate', V(-8, 0.17, 3.1), qy(0.2)], ['crate', V(-8.05, 0.5, 3.1), qy(-0.15)], ['crate', V(-7.4, 0.17, 3.6), qy(0.7)], ['chair', V(-2.6, 0.44, 5.6), qy(2.7)],
];

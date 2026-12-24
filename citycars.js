// The night city's traffic, drawn in code: plain cars, taxis, vans, buses and trams. Each is two shapes: its body in vertex colours, and
// what shines (lamps, lit windows, the light on a roof). Their middle is at the origin, half their height up; they look along -z.
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import { tint, box } from './landfar.js';
const S = [-1, 1];
// a side view (z, y) pushed out to a width, its edges rounded off
const pressed = (pts, w, c, holes = [], bev = 0.05) => { const s = new THREE.Shape(); pts.forEach(([z, y], i) => i ? s.lineTo(z, y) : s.moveTo(z, y)); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * bev, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev * 0.7, bevelOffset: -bev * 0.7, bevelSegments: 2, curveSegments: 8, steps: 1 }).translate(0, 0, -w / 2 + bev).rotateY(-Math.PI / 2); return tint(g, c); }; // (shape x -> z)
// the bottom line of a body from back to front with a round gap over each wheel
const arches = (zs, r, y, z1, z0) => { const p = [[z1, y]]; for (const z of [...zs].sort((a, b) => b - a)) for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8; p.push([z + Math.cos(a) * r, y + Math.sin(a) * r * 0.95]); } p.push([z0, y]); return p; };
const wheel = (x, y, z, r, w = 0.2) => [tint(new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2).translate(x, y, z), 0x15161a), tint(new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.03, 10).rotateZ(Math.PI / 2).translate(x, y, z), 0x9aa2aa)];
const drop = (list, h) => mergeGeometries(list.flat()).translate(0, -h / 2, 0);
const WARM = 0xfff0cc, RED = 0xff2414, AMB = 0xffa024;
const kinds = {
  car(c) { const w = 1.76, h = 1.4, zs = [-1.3, 1.25], r = 0.33;
    return [drop([pressed([[-2.06, 0.3], [-2.1, 0.56], [-1.98, 0.72], [-1.0, 0.87], [0.0, 0.92], [1.5, 0.93], [2.02, 0.88], [2.1, 0.6], [2.06, 0.3], ...arches(zs, 0.4, 0.3, 2.0, -2.0).slice(1, -1)], w, c), pressed([[-1.06, 0.86], [-0.42, 1.34], [0.72, 1.38], [1.5, 0.92]], w - 0.26, 0x14181e, [], 0.08), pressed([[-0.5, 1.31], [-0.36, 1.39], [0.68, 1.41], [0.86, 1.31]], w - 0.32, c, [], 0.05), ...S.map(s => box(0.05, 0.42, 0.07, s * (w / 2 - 0.15), 1.12, 0.22, c)), box(1.5, 0.12, 0.08, 0, 0.42, -2.08, 0x1a1c20), box(1.4, 0.12, 0.08, 0, 0.42, 2.08, 0x1a1c20), ...S.map(s => box(0.16, 0.1, 0.12, s * (w / 2 + 0.04), 0.96, -0.72, c)), ...S.flatMap(s => zs.map(z => wheel(s * (w / 2 - 0.1), r, z, r))).flat()], h),
      drop([...S.flatMap(s => [box(0.36, 0.13, 0.08, s * 0.62, 0.66, -2.06, WARM), box(0.38, 0.12, 0.08, s * 0.62, 0.74, 2.06, RED)])], h)]; },
  taxi() { const [a, b] = kinds.car(0xf2b21a), h = 1.4; const chk = []; for (let i = 0; i < 10; i++) for (const s of S) chk.push(box(0.012, 0.1, 0.18, s * 0.885, 0.62 - h / 2 + (i % 2) * 0.1, -0.85 + i * 0.18, 0x15161a)); return [mergeGeometries([a, ...chk]), mergeGeometries([b, box(0.62, 0.17, 0.2, 0, 1.50 - h / 2, 0.15, 0xffe27a)])]; },
  van(c) { const w = 1.96, h = 2.1, zs = [-1.6, 1.5], r = 0.36;
    return [drop([pressed([[-2.46, 0.34], [-2.5, 0.8], [-2.36, 1.02], [-1.72, 1.24], [-1.12, 2.0], [-0.9, 2.08], [2.42, 2.1], [2.5, 1.9], [2.5, 0.34], ...arches(zs, 0.44, 0.34, 2.4, -2.4).slice(1, -1)], w, c, [], 0.07), pressed([[-1.72, 1.28], [-1.2, 1.94], [-0.32, 1.94], [-0.32, 1.28]], w + 0.012, 0x14181e, [], 0.02), box(w - 0.3, 0.62, 0.03, 0, 1.6, -1.47, 0x14181e, 0.68), box(1.7, 0.16, 0.08, 0, 0.44, -2.5, 0x1a1c20), box(1.7, 0.16, 0.08, 0, 0.44, 2.5, 0x1a1c20), ...S.flatMap(s => zs.map(z => wheel(s * (w / 2 - 0.1), r, z, r))).flat()], h),
      drop([...S.flatMap(s => [box(0.32, 0.2, 0.08, s * 0.72, 0.86, -2.46, WARM), box(0.16, 0.42, 0.06, s * 0.86, 1.1, 2.5, RED)])], h)]; },
  bus() { const w = 2.5, h = 3.1, zs = [-3.4, 3.1], r = 0.46, C = 0xc8323a, g = [], l = [];
    g.push(pressed([[-5.12, 0.4], [-5.2, 1.1], [-5.06, 2.95], [-4.9, 3.06], [5.0, 3.06], [5.18, 2.9], [5.2, 0.4], ...arches(zs, 0.58, 0.4, 5.0, -5.0).slice(1, -1)], w, C, [], 0.1), box(w + 0.02, 0.1, 10.1, 0, 1.12, 0, 0xf2ead8), box(w - 0.5, 0.18, 3.0, 0, 3.08, 1.4, 0xd8d4c8), box(2.2, 0.2, 0.1, 0, 0.55, -5.18, 0x1a1c20), box(2.2, 0.2, 0.1, 0, 0.55, 5.2, 0x1a1c20), ...S.flatMap(s => zs.map(z => wheel(s * (w / 2 - 0.14), r, z, r, 0.28))).flat());
    for (const s of S) for (let i = 0; i < 7; i++) l.push(box(0.03, 0.98, 1.16, s * (w / 2 + 0.005), 1.92, -4.2 + i * 1.36, 0xf4c98a)); l.push(box(2.1, 0.95, 0.03, 0, 1.95, 5.19, 0xf4c98a), box(2.1, 0.30, 0.04, 0, 2.78, -5.10, 0xffb43c), box(1.5, 0.26, 0.04, 0, 2.72, 5.16, 0xffb43c), ...S.flatMap(s => [box(0.36, 0.2, 0.08, s * 0.88, 0.86, -5.2, WARM), box(0.22, 0.5, 0.06, s * 1.0, 0.95, 5.2, RED), box(0.14, 0.14, 0.06, s * 1.0, 1.32, 5.2, AMB)])); g.push(box(2.16, 1.15, 0.04, 0, 1.9, -5.15, 0x1a222c, -0.05));
    return [drop(g, h), drop(l, h)]; },
  tram() { const w = 2.4, h = 3.2, C = 0x1f6b58, g = [], l = [];
    g.push(pressed([[-5.7, 0.3], [-6.0, 0.9], [-5.9, 2.0], [-5.5, 2.95], [5.5, 2.95], [5.9, 2.0], [6.0, 0.9], [5.7, 0.3]], w, C, [], 0.12), box(w + 0.02, 0.5, 11.2, 0, 1.0, 0, 0xf0e6cc), box(w - 0.3, 0.14, 10.6, 0, 3.0, 0, 0xd0c8b4), box(w - 0.4, 0.3, 10.4, 0, 0.2, 0, 0x1a1c20), box(0.06, 0.06, 1.5, 0, 3.5, 0.5, 0x33383e, 0.5), box(0.06, 0.06, 1.5, 0, 3.5, 1.2, 0x33383e, -0.5), box(1.5, 0.05, 0.12, 0, 3.86, 0.2, 0x33383e));
    for (const s of S) for (let i = 0; i < 8; i++) l.push(box(0.03, 1.0, 1.1, s * (w / 2 + 0.005), 2.0, -4.55 + i * 1.3, 0xffcf8a)); for (const s of S) l.push(box(1.7, 0.9, 0.05, 0, 2.05, s * 5.86, 0xffdca0), box(0.3, 0.3, 0.08, 0, 1.15, s * 6.0, s < 0 ? WARM : RED));
    return [drop(g, h), drop(l, h)]; },
};
const COLS = { car: [0xb8bec8, 0x2c5f9e, 0x8a1f2a, 0x24282e, 0xd8d2c0, 0x2f7a5a], van: [0xe0dccf, 0x3f7f9a, 0xd87a2a] }, cache = {};
// [body, lights] of a vehicle; n picks its colour
export function vehicle(look, n = 0) { const cs = COLS[look], c = cs ? cs[n % cs.length] : 0, k = look + c; return cache[k] || (cache[k] = kinds[look](c)); }
export const plainCar = () => kinds.car(0xffffff);

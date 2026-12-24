// Cars built from parts in code: a tube frame that is always there, and pieces that appear as the car is upgraded.
// Car space: front −z, up +y, left −x, origin on the ground under the middle of the wheelbase.
// buildCar(type, swap) also gives the physics shape (hull, wheels, mass) and the list of parts that can break off.
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries, mergeVertices } from './vendor/addons/utils/BufferGeometryUtils.js';
import { boostsOf } from './phys.js';
import { tierOf as tierOfLevel, wheelKOf, suspFor } from './progress.js';
import { tierMat } from './materials.js';

const V3 = THREE.Vector3, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const box3 = (m, l, w, h) => ({ x: m / 12 * (h * h + l * l), y: m / 12 * (w * w + l * l), z: m / 12 * (w * w + h * h) });
const suspOf = (m, rest, travel, stiffness) => ({ rest, travel, stiffness, compression: 4.8, relaxation: 3.2, maxForce: Math.round(90000 * m / 1100) });

export const PRIMER = 0x80858c;
export const CAR_TYPES = {
  buggy: { len: 3.7, width: 1.9, mass: 650, com: { x: 0, y: 0.45, z: 0 }, inertia: box3(650, 3.7, 1.9, 1.4), susp: suspOf(650, 0.3, 0.3, 28),
    wheels: [[-0.8, -1.25], [0.8, -1.25], [-0.8, 1.25], [0.8, 1.25]].map(([x, z]) => ({ x, y: 0.42, z, r: 0.42 })), tireW: 0.34, paint: 0xff7a1a },
  pickup: { len: 5.3, width: 2.0, mass: 1500, com: { x: 0, y: 0.6, z: 0 }, inertia: box3(1500, 5.3, 2.0, 1.4), susp: suspOf(1500, 0.25, 0.22, 40),
    wheels: [[-0.84, -1.6], [0.84, -1.6], [-0.84, 1.6], [0.84, 1.6]].map(([x, z]) => ({ x, y: 0.44, z, r: 0.44 })), tireW: 0.32, paint: 0xc62b2b },
  fourby: { len: 4.3, width: 2.0, mass: 850, com: { x: 0, y: 0.5, z: 0 }, inertia: box3(850, 4.3, 2.0, 1.6), susp: suspOf(850, 0.3, 0.3, 28),
    wheels: [[-0.82, -1.3], [0.82, -1.3], [-0.82, 1.3], [0.82, 1.3]].map(([x, z]) => ({ x, y: 0.48, z, r: 0.48 })), tireW: 0.36, paint: 0x0d7273, chains: 0.6, steady: 0.35 }, // steady: how much more its rear wheels hold than its front ones (it does not spin round at speed); chains: the share of the hold lost on snow (SURF's snowy grounds) that four driven wheels in chains win back; (its colour is the cage's: KIT.teal)
  rally: { len: 4.0, width: 1.9, mass: 740, com: { x: 0, y: 0.45, z: 0 }, inertia: box3(740, 4.0, 1.9, 1.4), susp: suspOf(740, 0.3, 0.3, 28),
    wheels: [[-0.8, -1.25], [0.8, -1.25], [-0.8, 1.25], [0.8, 1.25]].map(([x, z]) => ({ x, y: 0.42, z, r: 0.42 })), tireW: 0.3, paint: 0x1f6fb2, steady: 0.2 }, // the volcano island's: low and quick, its tail comes out a little before it holds
  sports: { len: 4.1, width: 1.95, mass: 700, com: { x: 0, y: 0.42, z: 0 }, inertia: box3(700, 4.1, 1.95, 1.3), susp: suspOf(700, 0.28, 0.28, 30),
    wheels: [[-0.82, -1.3], [0.82, -1.3], [-0.82, 1.3], [0.82, 1.3]].map(([x, z]) => ({ x, y: 0.40, z, r: 0.40 })), tireW: 0.32, paint: 0x7d2f72, steady: 0.25 }, // the night city's: the lowest of them, on small wide wheels
  rover: { len: 3.9, width: 2.0, mass: 620, com: { x: 0, y: 0.45, z: 0 }, inertia: box3(620, 3.9, 2.0, 1.4), susp: suspOf(620, 0.32, 0.34, 26),
    wheels: [[-0.86, -1.3], [0.86, -1.3], [-0.86, 1.3], [0.86, 1.3]].map(([x, z]) => ({ x, y: 0.46, z, r: 0.46 })), tireW: 0.34, paint: 0xf4ebd8, steady: 0.25 }, // the sky's and the moon's: the lightest of them, on the longest springs and wheels of wire
};

/* ---- shapes ---- */
// a box with rounded edges, its vertices shared so a dent pulls the surface as one piece
function roundBox(w, h, l, r, sx, sy, sz) {
  const g = new THREE.BoxGeometry(w, h, l, sx, sy, sz); g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const p = g.attributes.position, hx = Math.max(0, w / 2 - r), hy = Math.max(0, h / 2 - r), hz = Math.max(0, l / 2 - r), v = new V3(), c = new V3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(clamp(v.x, -hx, hx), clamp(v.y, -hy, hy), clamp(v.z, -hz, hz));
    const L = v.distanceTo(c); if (L > 1e-6) v.sub(c).multiplyScalar(r / L).add(c); p.setXYZ(i, v.x, v.y, v.z);
  }
  const m = mergeVertices(g); m.computeVertexNormals(); return m;
}
// move every vertex by fn(v) (v in the geometry's own space), then fix the normals
function bend(g, fn) { const p = g.attributes.position, v = new V3(); for (let i = 0; i < p.count; i++) { fn(v.fromBufferAttribute(p, i)); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; }
// a thin plate on a grid. map(u, v) → [x, y, z] is the outer face, n its outward normal, t the thickness.
// arches: circles {u, v, r} cut out of it (wheel arches), the cut edge snapped round.
function plate(u0, u1, v0, v1, step, map, n, t, arches = []) {
  const nu = Math.max(2, Math.round((u1 - u0) / step)), nv = Math.max(2, Math.round((v1 - v0) / step)), W = nu + 1;
  const front = [], back = [], ins = [], N = new V3(...n);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    let u = u0 + (u1 - u0) * i / nu, v = v0 + (v1 - v0) * j / nv, inside = false;
    for (const a of arches) { const du = u - a.u, dv = v - a.v, d = Math.hypot(du, dv); if (d < a.r) { inside = true; const k = d > 1e-6 ? a.r / d : 0; u = d > 1e-6 ? a.u + du * k : u; v = d > 1e-6 ? a.v + dv * k : a.v + a.r; } }
    const p = new V3(...map(u, v)); front.push(p); back.push(p.clone().addScaledVector(N, -t)); ins.push(inside);
  }
  const cell = (i, j) => i >= 0 && j >= 0 && i < nu && j < nv && !(ins[j * W + i] && ins[j * W + i + 1] && ins[(j + 1) * W + i] && ins[(j + 1) * W + i + 1]);
  const pos = [], idx = [], vert = p => { pos.push(p.x, p.y, p.z); return pos.length / 3 - 1; };
  const F = front.map(vert), B = back.map(vert);
  const a0 = front[0], flip = new V3().subVectors(front[1], a0).cross(new V3().subVectors(front[W], a0)).dot(N) < 0;
  const quad = (a, b, c, d, f) => f ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (!cell(i, j)) continue;
    const k = [j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i];
    quad(F[k[0]], F[k[1]], F[k[2]], F[k[3]], flip); quad(B[k[0]], B[k[1]], B[k[2]], B[k[3]], !flip);
    // the rim, where the plate ends
    const sides = [[0, 1, 0, -1], [1, 2, 1, 0], [2, 3, 0, 1], [3, 0, -1, 0]];
    const cen = new V3().add(front[k[0]]).add(front[k[1]]).add(front[k[2]]).add(front[k[3]]).multiplyScalar(0.25);
    for (const [s0, s1, di, dj] of sides) {
      if (cell(i + di, j + dj)) continue;
      const a = k[s0], b = k[s1], e0 = vert(front[a]), e1 = vert(front[b]), e2 = vert(back[b]), e3 = vert(back[a]);
      const out = new V3().addVectors(front[a], front[b]).multiplyScalar(0.5).sub(cen);
      const nn = new V3().subVectors(front[b], front[a]).cross(new V3().subVectors(back[a], front[a]));
      quad(e0, e1, e2, e3, nn.dot(out) < 0);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function tubeBetween(a, b, r, seg = 8) {
  const A = new V3(...a), d = new V3(...b).sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1, true); g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); g.translate(A.x, A.y, A.z); return g;
}
// a bent tube through the points, each corner rounded with a short bend
function cageTube(pts, r, fillet = 0.14, seg = 8) {
  const P = pts.map(p => new V3(...p)), path = new THREE.CurvePath(); let prev = P[0].clone();
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1], b = P[i], c = P[i + 1], f = Math.min(fillet, a.distanceTo(b) / 2, b.distanceTo(c) / 2);
    const p1 = b.clone().addScaledVector(a.clone().sub(b).normalize(), f), p2 = b.clone().addScaledVector(c.clone().sub(b).normalize(), f);
    path.add(new THREE.LineCurve3(prev, p1)); path.add(new THREE.QuadraticBezierCurve3(p1, b.clone(), p2)); prev = p2;
  }
  path.add(new THREE.LineCurve3(prev, P[P.length - 1]));
  return new THREE.TubeGeometry(path, P.length * 10, r, seg, false);
}
const mirrorX = pts => pts.map(([x, y, z]) => [-x, y, z]);
// texture coordinates projected from the box side each vertex faces, so tier textures (planks, rivets...) lie on every piece
function boxUV(g, s = 1.4) {
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, N = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i)), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const [u, v] = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y];
    uv[i * 2] = u * s; uv[i * 2 + 1] = v * s;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
const at = (g, x, y, z) => g.translate(x, y, z);
const along = (g, axis) => axis === 'x' ? g.rotateZ(-Math.PI / 2) : axis === 'z' ? g.rotateX(Math.PI / 2) : g;

/* ---- materials (new for every car: paint and glass change with the level and with damage) ---- */
function materials(T) {
  return {
    frame: new THREE.MeshStandardMaterial({ color: 0x8a9099, metalness: 0.75, roughness: 0.38 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x24272c, metalness: 0.4, roughness: 0.6 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x1d1f23, roughness: 0.85 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xd62f2f, roughness: 0.5, metalness: 0.2 }),
    spring: new THREE.MeshStandardMaterial({ color: 0xf2c230, metalness: 0.5, roughness: 0.35 }),
    engine: new THREE.MeshStandardMaterial({ color: 0x5c626a, metalness: 0.8, roughness: 0.35 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe4e8ee, metalness: 1, roughness: 0.18 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.92 }),
    rim: new THREE.MeshStandardMaterial({ color: T.rimColor ?? 0xb8bec6, metalness: 0.9, roughness: 0.28 }),
    nitro: new THREE.MeshStandardMaterial({ color: 0x2f7bff, metalness: 0.55, roughness: 0.28, emissive: 0x0a2a66, emissiveIntensity: 0.6 }),
    paint: new THREE.MeshPhysicalMaterial({ color: PRIMER, roughness: 0.78, metalness: 0.05, clearcoat: 0 }),
    bumper: new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.7, roughness: 0.4 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x9fb8c8, metalness: 0.1, roughness: 0.06, transparent: true, opacity: 0.38, side: THREE.DoubleSide }),
    light: new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xfff1c8, emissiveIntensity: 1.6, roughness: 0.2 }),
    tail: new THREE.MeshStandardMaterial({ color: 0xff3030, emissive: 0xc01010, emissiveIntensity: 1.2, roughness: 0.3 }),
    flame: new THREE.MeshBasicMaterial({ color: 0x6fb6ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
}

/* ---- pieces shared by both cars ---- */
function wheelGeo(T, M, knobs) {
  const r = T.wheels[0].r, w = T.tireW, ri = r * 0.62, s = 0.05;
  const prof = [[ri, -w / 2], [r - s, -w / 2], [r - s * 0.3, -w / 2 + s * 0.3], [r, -w / 2 + s], [r, w / 2 - s], [r - s * 0.3, w / 2 - s * 0.3], [r - s, w / 2], [ri, w / 2]].map(([a, b]) => new THREE.Vector2(a, b));
  const parts = [new THREE.LatheGeometry(prof, 36)];
  for (let i = 0; i < knobs; i++) for (const side of [-1, 1]) {
    const a = (i + (side > 0 ? 0.5 : 0)) / knobs * Math.PI * 2, k = new THREE.BoxGeometry(0.07, w * 0.36, 0.05);
    k.translate(0, side * w * 0.2, 0); k.translate(0, 0, r + 0.012); k.rotateY(a); parts.push(k);
  }
  const tire = along(mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g).map(g => { g.deleteAttribute('uv'); return g; })), 'x');
  const rimG = [new THREE.CylinderGeometry(ri, ri, w * 0.78, 24, 1, true), at(new THREE.CylinderGeometry(ri * 0.95, ri * 0.95, 0.02, 24), 0, -w * 0.3, 0),
    at(new THREE.CylinderGeometry(0.07, 0.08, 0.06, 12), 0, -w * 0.34, 0)];
  for (let i = 0; i < 6; i++) rimG.push(at(new THREE.BoxGeometry(0.035, 0.025, ri * 0.9), 0, -w * 0.33, ri * 0.45).rotateY(i * Math.PI / 3));
  const rim = along(mergeGeometries(rimG.map(g => g.index ? g.toNonIndexed() : g).map(g => { g.deleteAttribute('uv'); return g; })), 'x');
  return { tire, rim };
}
function makeWheel(T, M, i, geo, swap) {
  const w = T.wheels[i], o = new THREE.Group(); o.position.set(w.x, w.y, w.z); o.name = 'wheel' + ['FL', 'FR', 'RL', 'RR'][i];
  if (swap) { const s = i ? swap.clone() : swap; if (w.x > 0) s.scale.x *= -1; o.add(s); return o; }
  const t = new THREE.Mesh(geo.tire, M.rubber), rm = new THREE.Mesh(geo.rim, M.rim);
  if (w.x > 0) { t.scale.x = -1; rm.scale.x = -1; } // the rim face looks outwards on both sides
  o.add(t, rm); if (geo.chain) { const c = mesh(geo.chain, M.chain, o, 'chain'); c.scale.x = t.scale.x; }
  if (geo.spokes) mesh(geo.spokes, M.spokes, o, 'spokes').scale.x = t.scale.x; // (the rally car's, in their own colour at every tire level)
  return o;
}
function mesh(g, m, parent, name) { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; if (name) o.name = name; if (parent) parent.add(o); return o; }
const merged = list => mergeGeometries(list.map(g => { g = g.index ? g : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; }));

// the suspension's moving pieces (arms, shocks, hub stubs, an axle) as one mesh under the frame: each vertex keeps how far
// it follows the wheel hub (0 where it bolts to the frame, 1 at the hub; f(x, y, z), or 1 for a piece without one), so
// setLevel can hang the hubs lower when the tire level's longer springs let the wheels hang lower
function legsMesh(pieces, mat, name) {
  const geos = [], follow = [];
  for (const { g, f } of pieces) {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const n = g.index ? g.toNonIndexed() : g, pa = n.attributes.position;
    for (let i = 0; i < pa.count; i++) follow.push(f ? clamp(f(pa.getX(i), pa.getY(i), pa.getZ(i)), 0, 1) : 1);
    geos.push(n);
  }
  const m = mesh(mergeGeometries(geos), mat, null, name);
  m.userData.follow = new Float32Array(follow); m.userData.base = m.geometry.attributes.position.array.slice();
  return m;
}
// how far along x from the frame end (x0) to the hub end (x1) a vertex is, either side
const outX = (x0, x1) => x => (Math.abs(x) - x0) / (x1 - x0);

/* ---- the buggy: an open tube frame, engine at the back ---- */
function buggyPieces(T, M) {
  const P = {};
  // frame: floor rails, nose, roll hoop and roof bars, rear braces, suspension arms and shocks, hub stubs
  const fr = [], legs = [], R = 0.035;
  for (const s of [-1, 1]) {
    fr.push(cageTube([[s * 0.25, 0.44, -1.82], [s * 0.42, 0.32, -1.3], [s * 0.42, 0.32, 1.45], [s * 0.42, 0.62, 1.62]], R));
    fr.push(cageTube([[s * 0.25, 0.44, -1.82], [s * 0.26, 0.74, -1.66], [s * 0.48, 0.84, -0.86], [s * 0.4, 1.38, -0.32], [s * 0.38, 1.46, 0.16]], R));
    fr.push(cageTube([[s * 0.38, 1.46, 0.16], [s * 0.42, 0.98, 1.0], [s * 0.42, 0.62, 1.62]], R));
    fr.push(tubeBetween([s * 0.48, 0.84, -0.86], [s * 0.42, 0.32, -0.86], R));
    for (const z of [-1.25, 1.25]) { // A-arms, coil-over shock and the stub the wheel bolts to
      const hx = s * (Math.abs(T.wheels[0].x) - 0.12), lo = outX(0.42, Math.abs(hx)), up = outX(0.44, Math.abs(hx));
      legs.push({ g: tubeBetween([s * 0.42, 0.33, z - 0.2], [hx, 0.4, z], 0.022), f: lo }, { g: tubeBetween([s * 0.42, 0.33, z + 0.2], [hx, 0.4, z], 0.022), f: lo });
      legs.push({ g: tubeBetween([s * 0.44, 0.62, z], [hx, 0.48, z], 0.022), f: up });
      legs.push({ g: along(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 12), 'x').translate(hx, 0.42, z) });
    }
  }
  fr.push(cageTube([[-0.5, 0.32, 0.25], [-0.5, 1.22, 0.22], [-0.38, 1.46, 0.16], [0.38, 1.46, 0.16], [0.5, 1.22, 0.22], [0.5, 0.32, 0.25]], R));
  for (const z of [-1.3, -0.86, 0.25, 0.8, 1.45]) fr.push(tubeBetween([-0.43, 0.32, z], [0.43, 0.32, z], R));
  fr.push(tubeBetween([-0.25, 0.44, -1.82], [0.25, 0.44, -1.82], R), tubeBetween([-0.48, 0.84, -0.86], [0.48, 0.84, -0.86], R), tubeBetween([-0.42, 0.62, 1.62], [0.42, 0.62, 1.62], R));
  P.frame = mesh(merged(fr), M.frame, null, 'frame');
  P.frame.add(legsMesh(legs, M.frame, 'legs'));
  const shocks = []; for (const s of [-1, 1]) for (const z of [-1.25, 1.25]) shocks.push({ g: tubeBetween([s * 0.46, 0.92, z * 0.9], [s * 0.62, 0.46, z], 0.045, 10), f: outX(0.46, 0.62) });
  P.frame.add(legsMesh(shocks, M.spring, 'shocks'));
  // seat and steering column
  P.seat = new THREE.Group(); P.seat.name = 'seat';
  mesh(roundBox(0.5, 0.1, 0.48, 0.04, 3, 1, 3), M.seat, P.seat).position.set(0, 0.44, 0.0);
  const back = mesh(roundBox(0.5, 0.68, 0.1, 0.04, 3, 3, 1), M.seat, P.seat); back.position.set(0, 0.78, 0.2); back.rotation.x = -0.18;
  mesh(roundBox(0.12, 0.62, 0.104, 0.03, 1, 3, 1), M.accent, P.seat).position.set(0, 0.8, 0.205); P.seat.children[2].rotation.x = -0.18;
  P.driverAt = [0, 0.5, 0.06];
  P.column = mesh(tubeBetween([0, 0.6, -0.86], [0, 0.9, -0.44], 0.022), M.dark, null, 'column');
  P.steer = mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 24), M.dark, null, 'steer'); P.steer.position.set(0, 0.92, -0.42); P.steer.rotation.x = -0.75;
  // engine at the back, a supercharger on top, two pipes out the back
  P.engine = new THREE.Group(); P.engine.name = 'engine';
  mesh(roundBox(0.56, 0.36, 0.56, 0.05, 2, 2, 2), M.engine, P.engine).position.set(0, 0.58, 1.12);
  for (const s of [-1, 1]) { const c = mesh(roundBox(0.18, 0.08, 0.5, 0.03, 1, 1, 2), M.accent, P.engine); c.position.set(s * 0.14, 0.8, 1.12); c.rotation.z = s * 0.35; }
  mesh(along(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 18), 'z'), M.chrome, P.engine).position.set(0, 0.5, 1.42);
  P.blower = new THREE.Group(); P.blower.name = 'blower'; P.blower.position.set(0, 0.88, 1.08);
  mesh(roundBox(0.3, 0.16, 0.38, 0.03, 2, 1, 2), M.chrome, P.blower);
  mesh(roundBox(0.24, 0.16, 0.2, 0.04, 1, 1, 1), M.dark, P.blower).position.set(0, 0.15, -0.04);
  for (let i = 0; i < 5; i++) mesh(new THREE.BoxGeometry(0.32, 0.012, 0.03), M.dark, P.blower).position.set(0, 0.03 * i - 0.06, 0.2);
  P.exhaust = new THREE.Group(); P.exhaust.name = 'exhaust';
  for (const s of [-1, 1]) { mesh(cageTube([[s * 0.2, 0.5, 1.3], [s * 0.22, 0.6, 1.6], [s * 0.22, 0.62, 1.94]], 0.045, 0.1, 12), M.chrome, P.exhaust); mesh(along(new THREE.CircleGeometry(0.04, 12), 'z').rotateX(Math.PI), M.dark, P.exhaust).position.set(s * 0.22, 0.62, 1.945); }
  // nitro bottles standing behind the seat
  P.bottles = [-0.25, 0, 0.25].map((x, i) => { const g = new THREE.Group(); g.name = 'bottle' + i; g.position.set(x, 0.36, 0.52);
    mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.46, 16).translate(0, 0.23, 0), M.nitro, g); mesh(new THREE.SphereGeometry(0.075, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.46, 0), M.nitro, g);
    mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.08, 8).translate(0, 0.56, 0), M.chrome, g); return g; });
  // rear wing on two struts
  P.wing = new THREE.Group(); P.wing.name = 'wing'; P.wing.position.set(0, 1.0, 1.58);
  for (const s of [-1, 1]) { mesh(tubeBetween([s * 0.38, -0.36, -0.04], [s * 0.34, 0.3, 0.04], 0.022), M.dark, P.wing); mesh(roundBox(0.02, 0.2, 0.42, 0.01, 1, 1, 2), M.dark, P.wing).position.set(s * 0.74, 0.35, 0.06); }
  const foil = mesh(bend(roundBox(1.46, 0.05, 0.4, 0.02, 6, 1, 3), v => { v.y += 0.03 * (1 - (2 * v.z / 0.4) ** 2); }), M.dark, P.wing); foil.position.set(0, 0.33, 0.06); foil.rotation.x = 0.12;
  // panels: a nose cone, two side pods, a roof sheet on the cage
  const hood = mesh(bend(roundBox(1.2, 0.46, 1.16, 0.12, 8, 4, 10), v => { const f = (0.58 - v.z) / 1.16; v.x *= 1 - 0.42 * f; v.y -= (v.y > 0 ? 0.2 : 0.05) * f * f * (v.y + 0.23) / 0.46; }), M.paint, null, 'hood');
  hood.position.set(0, 0.6, -1.36);
  const sides = [-1, 1].map(s => { const m = mesh(bend(roundBox(0.36, 0.46, 1.42, 0.1, 3, 4, 10), v => { v.x += s * (v.y > 0 ? -0.04 : 0) * (v.y / 0.23); }), M.paint, null, s < 0 ? 'sideL' : 'sideR'); m.position.set(s * 0.68, 0.55, 0.02); return m; });
  const roof = mesh(bend(roundBox(0.86, 0.04, 0.66, 0.02, 10, 1, 10), v => { v.y += 0.03 * (1 - (2 * v.x / 0.86) ** 2); }), M.paint, null, 'roof'); roof.position.set(0, 1.5, -0.08);
  P.panels = [['hood', 0.8, hood], ['sideL', 0.85, sides[0]], ['sideR', 0.85, sides[1]], ['roof', 0.9, roof]];
  // lights: two round lamps on the nose, a bar of four on the roof (they show with the paint)
  P.lights = [];
  for (const s of [-1, 1]) { const l = mesh(along(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 16), 'z'), M.light, hood); l.position.set(s * 0.2, 0.02, -0.6); P.lights.push(l); }
  for (let i = 0; i < 4; i++) { const l = mesh(roundBox(0.14, 0.08, 0.06, 0.02, 1, 1, 1), M.light, roof); l.position.set(-0.27 + 0.18 * i, 0.08, -0.3); P.lights.push(l); }
  // glass: a small windscreen in the front of the cage
  const gl = mesh(roundBox(0.82, 0.62, 0.02, 0.008, 4, 4, 1), M.glass, null, 'glassF'); gl.position.set(0, 1.1, -0.6); gl.rotation.x = -0.62; gl.castShadow = false;
  P.glass = [['glassF', gl]];
  // bumpers: tube nudge bars
  P.bumperF = mesh(merged([cageTube([[-0.6, 0.38, -1.7], [-0.52, 0.42, -1.98], [0.52, 0.42, -1.98], [0.6, 0.38, -1.7]], 0.04), tubeBetween([-0.3, 0.42, -1.98], [-0.3, 0.72, -1.9], 0.03), tubeBetween([0.3, 0.42, -1.98], [0.3, 0.72, -1.9], 0.03), tubeBetween([-0.3, 0.72, -1.9], [0.3, 0.72, -1.9], 0.03)]), M.bumper, null, 'bumperF');
  P.bumperR = mesh(merged([cageTube([[-0.62, 0.42, 1.55], [-0.56, 0.44, 1.86], [0.56, 0.44, 1.86], [0.62, 0.42, 1.55]], 0.04)]), M.bumper, null, 'bumperR');
  P.flameAt = [[-0.22, 0.62, 1.96], [0.22, 0.62, 1.96]]; P.rearZ = 1.95;
  return P;
}

/* ---- the buggy's parts modelled in 3D Builds (assets/buggy.json): the same pieces as buggyPieces, in finer shapes ---- */
let CAD = null;
// welded 16-bit points back into triangles, with smooth normals except over edges sharper than 35 degrees
export function setBuggyModel(data) {
  const bytes = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new Uint16Array(a.buffer); }, C = Math.cos(35 * Math.PI / 180); CAD = {};
  for (const [k, q] of Object.entries(data)) {
    const p = bytes(q.p), ix = bytes(q.i), nT = ix.length / 3, fn = new Float32Array(ix.length), at = Array.from({ length: p.length / 3 }, () => []), P3 = i => [q.o[0] + p[i * 3] * q.s, q.o[1] + p[i * 3 + 1] * q.s, q.o[2] + p[i * 3 + 2] * q.s];
    for (let t = 0; t < nT; t++) { const [a, b, c] = [P3(ix[t * 3]), P3(ix[t * 3 + 1]), P3(ix[t * 3 + 2])], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      fn.set([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], t * 3); for (let j = 0; j < 3; j++) at[ix[t * 3 + j]].push(t); }
    const len = t => Math.hypot(fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2]) || 1e-9, pos = new Float32Array(nT * 9), nor = new Float32Array(nT * 9);
    for (let t = 0; t < nT; t++) for (let j = 0; j < 3; j++) { const i = ix[t * 3 + j], o = (t * 3 + j) * 3, l = len(t); let x = 0, y = 0, z = 0;
      for (const f of at[i]) if ((fn[f * 3] * fn[t * 3] + fn[f * 3 + 1] * fn[t * 3 + 1] + fn[f * 3 + 2] * fn[t * 3 + 2]) >= C * l * len(f)) { x += fn[f * 3]; y += fn[f * 3 + 1]; z += fn[f * 3 + 2]; } // (weighted by each face's size)
      const m = Math.hypot(x, y, z) || 1; pos.set(P3(i), o); nor.set([x / m, y / m, z / m], o); }
    const g = CAD[k] = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  }
}
export const dropBuggyModel = () => { const c = CAD; CAD = null; return () => { CAD = c; }; }; // for a picture of the old one beside it
function cadBuggyPieces(T, M, old) { // old: the code-built pieces, whose places (and names, and what hangs on what) stay
  const P = { ...old }, geo = (k, at) => { const g = CAD[k].clone(); if (at) g.translate(-at.x, -at.y, -at.z); return g; }, put = (k, m, o) => { mesh(geo(k, o.position), m, o); return o; };
  const grp = o => { const g = new THREE.Group(); g.name = o.name; g.position.copy(o.position); return g; };
  M.seat = new THREE.MeshStandardMaterial({ color: 0x7a4526, roughness: 0.75 });
  P.frame = mesh(geo('frame'), M.frame, null, 'frame'); const ends = ['fl', 'fr', 'rl', 'rr'];
  P.frame.add(legsMesh(ends.map(e => ({ g: geo('suspension_' + e), f: outX(0.47, 0.72) })), M.frame, 'legs'), legsMesh(ends.map(e => ({ g: geo('shock_' + e), f: outX(0.44, 0.56) })), M.spring, 'shocks'));
  P.seat = grp(old.seat); put('seat', M.seat, P.seat); P.column = mesh(geo('steering_column'), M.dark, null, 'column');
  P.steer = mesh(geo('steering_wheel', old.steer.position).rotateX(-old.steer.rotation.x), M.dark, null, 'steer'); P.steer.position.copy(old.steer.position); P.steer.rotation.copy(old.steer.rotation);
  P.engine = put('engine', M.engine, grp(old.engine)); P.blower = put('blower', M.chrome, grp(old.blower)); P.exhaust = put('exhaust', M.chrome, grp(old.exhaust));
  P.bottles = old.bottles.map((b, i) => put('nitro_' + 'abc'[i], M.nitro, grp(b))); P.wing = put('wing', M.dark, grp(old.wing));
  const panel = (k, name) => { const o = old.panels.find(p => p[0] === name), m = mesh(geo(k, o[2].position), M.paint, null, name); m.position.copy(o[2].position); return [name, o[1], m]; };
  P.panels = [panel('hood', 'hood'), panel('side_l', 'sideL'), panel('side_r', 'sideR'), panel('roof', 'roof')]; P.lights = [];
  for (const [k, on] of [['lamp_big', 0], ['lamp_small', 0], ...'abcd'.split('').map(c => ['lamp_roof_' + c, 3])]) { const on_ = P.panels[on][2]; P.lights.push(mesh(geo(k, on_.position), M.light, on_)); }
  const gl = mesh(geo('windscreen', old.glass[0][1].position), M.glass, null, 'glassF'); gl.position.copy(old.glass[0][1].position); gl.castShadow = false; P.glass = [['glassF', gl]];
  P.bumperF = mesh(geo('bumper_front'), M.bumper, null, 'bumperF'); P.bumperR = mesh(geo('bumper_rear'), M.bumper, null, 'bumperR');
  P.wheelGeo = { tire: geo('tire_fl', T.wheels[0]), rim: geo('rim_fl', T.wheels[0]) }; P.flameAt = [[-0.219, 0.62, 1.98], [0.219, 0.62, 1.98]];
  return P;
}

/* ---- the pickup: a ladder frame, a cab cage and a bed, engine in front ---- */
function pickupPieces(T, M) {
  const P = {}, fr = [], legs = [], R = 0.04, wx = Math.abs(T.wheels[0].x);
  for (const s of [-1, 1]) {
    fr.push(cageTube([[s * 0.5, 0.6, -2.62], [s * 0.5, 0.52, -2.2], [s * 0.5, 0.52, 2.6]], 0.05, 0.2, 10)); // ladder rails
    fr.push(cageTube([[s * 0.9, 0.56, -0.9], [s * 0.9, 1.08, -0.94], [s * 0.8, 1.6, -0.4], [s * 0.76, 1.72, -0.24], [s * 0.76, 1.72, 0.58]], R)); // A-pillar and roof rail
    fr.push(tubeBetween([s * 0.9, 0.56, -0.9], [s * 0.9, 0.56, 0.62], R));
    fr.push(cageTube([[s * 0.9, 0.62, 0.7], [s * 0.9, 1.18, 0.7], [s * 0.9, 1.18, 2.6], [s * 0.9, 0.62, 2.6]], 0.03)); // bed rails
    fr.push(cageTube([[s * 0.5, 0.56, -2.0], [s * 0.72, 1.12, -1.98], [s * 0.72, 1.12, -0.96]], 0.03)); // fender frame
    for (const z of [-1.6]) { const hx = s * (wx - 0.12), f = outX(0.5, wx - 0.12); legs.push({ g: tubeBetween([s * 0.5, 0.52, z - 0.22], [hx, 0.44, z], 0.028), f }, { g: tubeBetween([s * 0.5, 0.52, z + 0.22], [hx, 0.44, z], 0.028), f }, { g: tubeBetween([s * 0.5, 0.82, z], [hx, 0.56, z], 0.028), f }); legs.push({ g: along(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 12), 'x').translate(hx, 0.44, z) }); }
    legs.push({ g: roundBox(0.08, 0.05, 1.3, 0.02, 1, 1, 4).translate(s * 0.5, 0.42, 1.6), f: (x, y, z) => 1 - Math.abs(z - 1.6) / 0.65 }); // leaf spring: on the axle in the middle, on the frame at its ends
  }
  fr.push(cageTube([[-0.9, 0.56, 0.62], [-0.9, 1.56, 0.6], [-0.76, 1.72, 0.58], [0.76, 1.72, 0.58], [0.9, 1.56, 0.6], [0.9, 0.56, 0.62]], R)); // cab hoop
  for (const z of [-2.4, -1.6, -0.9, 0.62, 1.6, 2.55]) fr.push(tubeBetween([-0.52, 0.52, z], [0.52, 0.52, z], 0.04));
  for (const z of [-0.9, 0.62]) fr.push(tubeBetween([-0.9, 0.56, z], [0.9, 0.56, z], R));
  fr.push(tubeBetween([-0.9, 1.08, -0.94], [0.9, 1.08, -0.94], R), tubeBetween([-0.76, 1.72, -0.24], [0.76, 1.72, -0.24], R));
  legs.push({ g: along(new THREE.CylinderGeometry(0.06, 0.06, 2 * (wx - 0.08), 12), 'x').translate(0, 0.44, 1.6) }, { g: new THREE.SphereGeometry(0.16, 16, 10).scale(1, 0.85, 0.9).translate(0, 0.44, 1.6) }); // live axle
  for (const s of [-1, 1]) legs.push({ g: along(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 12), 'x').translate(s * (wx - 0.12), 0.44, 1.6) });
  P.frame = mesh(merged(fr), M.frame, null, 'frame');
  P.frame.add(legsMesh(legs, M.frame, 'legs'));
  P.frame.add(mesh(roundBox(1.74, 0.04, 1.9, 0.015, 4, 1, 4).translate(0, 0.6, 1.66), M.dark, null, 'bedFloor'));
  const shocks = []; for (const s of [-1, 1]) for (const z of [-1.6, 1.6]) shocks.push({ g: tubeBetween([s * 0.55, 1.0, z - Math.sign(z) * 0.1], [s * (wx - 0.18), 0.5, z], 0.05, 10), f: outX(0.55, wx - 0.18) });
  P.frame.add(legsMesh(shocks, M.spring, 'shocks'));
  P.seat = new THREE.Group(); P.seat.name = 'seat';
  mesh(roundBox(1.36, 0.14, 0.5, 0.05, 4, 1, 3), M.seat, P.seat).position.set(0, 0.7, 0.18);
  const back = mesh(roundBox(1.36, 0.6, 0.12, 0.05, 4, 3, 1), M.seat, P.seat); back.position.set(0, 1.04, 0.44); back.rotation.x = -0.12;
  P.driverAt = [-0.38, 0.78, 0.14];
  P.column = mesh(tubeBetween([-0.38, 0.86, -0.82], [-0.38, 1.08, -0.46], 0.025), M.dark, null, 'column');
  P.steer = mesh(new THREE.TorusGeometry(0.18, 0.024, 8, 24), M.dark, null, 'steer'); P.steer.position.set(-0.38, 1.1, -0.43); P.steer.rotation.x = -0.9;
  P.engine = new THREE.Group(); P.engine.name = 'engine';
  mesh(roundBox(0.66, 0.44, 0.8, 0.06, 2, 2, 2), M.engine, P.engine).position.set(0, 0.84, -1.72);
  for (const s of [-1, 1]) { const c = mesh(roundBox(0.2, 0.09, 0.72, 0.03, 1, 1, 2), M.accent, P.engine); c.position.set(s * 0.18, 1.1, -1.72); c.rotation.z = s * 0.4; }
  mesh(roundBox(1.2, 0.5, 0.08, 0.02, 3, 2, 1), M.dark, P.engine).position.set(0, 0.86, -2.42); // radiator
  P.blower = new THREE.Group(); P.blower.name = 'blower'; P.blower.position.set(0, 1.2, -1.7);
  mesh(roundBox(0.38, 0.22, 0.52, 0.04, 2, 1, 2), M.chrome, P.blower);
  mesh(roundBox(0.3, 0.2, 0.26, 0.05, 1, 1, 1), M.dark, P.blower).position.set(0, 0.2, -0.06);
  for (let i = 0; i < 6; i++) mesh(new THREE.BoxGeometry(0.4, 0.014, 0.035), M.dark, P.blower).position.set(0, 0.035 * i - 0.08, 0.27);
  P.exhaust = new THREE.Group(); P.exhaust.name = 'exhaust';
  for (const s of [-1, 1]) { mesh(cageTube([[s * 0.5, 0.56, 0.4], [s * 0.82, 0.62, 0.72], [s * 0.82, 2.02, 0.72]], 0.055, 0.12, 12), M.chrome, P.exhaust); }
  P.bottles = [-0.45, 0, 0.45].map((x, i) => { const g = new THREE.Group(); g.name = 'bottle' + i; g.position.set(x, 0.62, 1.05);
    mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.56, 16).translate(0, 0.28, 0), M.nitro, g); mesh(new THREE.SphereGeometry(0.09, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.56, 0), M.nitro, g);
    mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.09, 8).translate(0, 0.68, 0), M.chrome, g); return g; });
  P.wing = new THREE.Group(); P.wing.name = 'wing'; P.wing.position.set(0, 1.2, 2.42);
  for (const s of [-1, 1]) { mesh(tubeBetween([s * 0.62, 0, -0.02], [s * 0.56, 0.46, 0.04], 0.026), M.dark, P.wing); mesh(roundBox(0.02, 0.24, 0.48, 0.01, 1, 1, 2), M.dark, P.wing).position.set(s * 0.86, 0.5, 0.06); }
  const foil = mesh(bend(roundBox(1.68, 0.06, 0.44, 0.025, 6, 1, 3), v => { v.y += 0.035 * (1 - (2 * v.z / 0.44) ** 2); }), M.dark, P.wing); foil.position.set(0, 0.49, 0.06); foil.rotation.x = 0.12;
  // panels
  const crown = (x, hw) => 0.05 * (1 - (x / hw) ** 2);
  const hood = mesh(plate(-0.96, 0.96, -2.62, -0.94, 0.09, (x, z) => [x, 1.2 + crown(x, 0.96) - 0.06 * ((-0.94 - z) / 1.68) ** 2, z], [0, 1, 0], 0.05), M.paint, null, 'hood');
  const arch = z => [{ u: z, v: 0.44, r: 0.56 }];
  const side = (s, z0, z1, y0, y1, name, arches) => mesh(plate(z0, z1, y0, y1, 0.08, (z, y) => [s * (1.0 - 0.04 * ((y - y0) / (y1 - y0)) ** 2), y, z], [s, 0, 0], 0.05, arches), M.paint, null, name);
  const fenders = [-1, 1].map(s => side(s, -2.62, -0.94, 0.62, 1.2, s < 0 ? 'fenderL' : 'fenderR', arch(-1.6)));
  const doors = [-1, 1].map(s => side(s, -0.92, 0.64, 0.56, 1.24, s < 0 ? 'doorL' : 'doorR', []));
  const beds = [-1, 1].map(s => side(s, 0.7, 2.62, 0.62, 1.24, s < 0 ? 'bedL' : 'bedR', arch(1.6)));
  const roof = mesh(plate(-0.82, 0.82, -0.3, 0.62, 0.09, (x, z) => [x, 1.82 + crown(x, 0.82) * 0.6, z], [0, 1, 0], 0.04), M.paint, null, 'roof');
  const gate = mesh(plate(-0.96, 0.96, 0.62, 1.24, 0.08, (x, y) => [x, y, 2.66], [0, 0, 1], 0.05), M.paint, null, 'tailgate');
  const grille = mesh(plate(-0.96, 0.96, 0.62, 1.22, 0.08, (x, y) => [x, y, -2.66], [0, 0, -1], 0.04), M.paint, null, 'grille');
  P.panels = [['hood', 0.8, hood], ['grille', 0.8, grille], ['fenderL', 0.85, fenders[0]], ['fenderR', 0.85, fenders[1]], ['doorL', 0.85, doors[0]], ['doorR', 0.85, doors[1]],
    ['roof', 0.9, roof], ['bedL', 0.85, beds[0]], ['bedR', 0.85, beds[1]], ['tailgate', 0.85, gate]];
  P.lights = [];
  for (const s of [-1, 1]) { const l = mesh(roundBox(0.3, 0.14, 0.05, 0.02, 1, 1, 1), M.light, grille); l.position.set(s * 0.66, 1.06, -2.68); P.lights.push(l); }
  for (const s of [-1, 1]) { const l = mesh(roundBox(0.12, 0.24, 0.05, 0.02, 1, 1, 1), M.tail, gate); l.position.set(s * 0.84, 1.08, 2.69); P.lights.push(l); }
  for (let i = 0; i < 9; i++) mesh(new THREE.BoxGeometry(0.9, 0.02, 0.02), M.dark, grille).position.set(0, 0.74 + i * 0.045, -2.675);
  // glass
  const wsh = mesh(plate(-0.8, 0.8, 0, 1, 0.2, (x, t) => [x * (1 - 0.06 * t), 1.24 + 0.46 * t, -0.9 + 0.56 * t], [0, 0.77, -0.64], 0.015), M.glass, null, 'glassF');
  const glassSide = s => mesh(plate(-0.8, 0.56, 1.26, 1.68, 0.2, (z, y) => [s * (0.97 - 0.12 * (y - 1.26) / 0.42), y, z + (z < -0.6 ? (y - 1.26) * 0.9 * (-0.6 - z) / 0.2 * 0 : 0)], [s, 0.25, 0], 0.015), M.glass, null, s < 0 ? 'glassL' : 'glassR');
  const rear = mesh(plate(-0.72, 0.72, 1.26, 1.68, 0.2, (x, y) => [x, y, 0.64], [0, 0, 1], 0.015), M.glass, null, 'glassB');
  P.glass = [['glassF', wsh], ['glassL', glassSide(-1)], ['glassR', glassSide(1)], ['glassB', rear]];
  for (const [, g] of P.glass) g.castShadow = false;
  P.bumperF = new THREE.Group(); P.bumperF.name = 'bumperF';
  mesh(roundBox(2.0, 0.22, 0.2, 0.05, 6, 1, 1), M.bumper, P.bumperF).position.set(0, 0.62, -2.74);
  mesh(merged([cageTube([[-0.5, 0.72, -2.76], [-0.42, 1.28, -2.74], [0.42, 1.28, -2.74], [0.5, 0.72, -2.76]], 0.04), tubeBetween([-0.45, 1.0, -2.75], [0.45, 1.0, -2.75], 0.035)]), M.bumper, P.bumperF);
  P.bumperR = mesh(roundBox(1.96, 0.18, 0.2, 0.05, 6, 1, 1), M.bumper, null, 'bumperR'); P.bumperR.position.set(0, 0.58, 2.74);
  P.flameAt = [[-0.4, 0.5, 2.7], [0.4, 0.5, 2.7]]; P.rearZ = 2.84;
  return P;
}

/* ---- shapes for the 4x4: bevelled edges and turned profiles with few triangles ---- */
const geoOf = (pos, nor, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); if (!nor) g.computeVertexNormals(); return g; };
// a box with its edges cut (c), shaded from its six faces so the cut edges read as rounded: 44 triangles
function cbox(w, h, l, c = 0.012) {
  const H = [w / 2, h / 2, l / 2], pos = [], nor = [], idx = [], at = {}, S = [-1, 1], q = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]; c = Math.min(c, H[0] * 0.9, H[1] * 0.9, H[2] * 0.9);
  for (let a = 0; a < 3; a++) for (const x of S) for (const y of S) for (const z of S) { const s = [x, y, z], n = [0, 0, 0]; n[a] = s[a]; at[`${a}${s}`] = pos.length / 3; pos.push(...s.map((k, i) => k * (H[i] - (i === a ? 0 : c)))); nor.push(...n); }
  const tri = (i, j, k) => { const A = q(i), B = q(j), C = q(k), u = B.map((v, m) => v - A[m]), w = C.map((v, m) => v - A[m]), d = (u[1] * w[2] - u[2] * w[1]) * (A[0] + B[0] + C[0]) + (u[2] * w[0] - u[0] * w[2]) * (A[1] + B[1] + C[1]) + (u[0] * w[1] - u[1] * w[0]) * (A[2] + B[2] + C[2]); idx.push(i, ...(d > 0 ? [j, k] : [k, j])); };
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); }, v = (a, o) => at[`${a}${[0, 1, 2].map(i => o[i])}`];
  for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, d = (a + 2) % 3; for (const s of S) quad(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, r]) => v(a, { [a]: s, [b]: p, [d]: r })));
    for (const s of S) for (const p of S) quad(v(a, { [a]: s, [b]: p, [d]: -1 }), v(a, { [a]: s, [b]: p, [d]: 1 }), v(b, { [a]: s, [b]: p, [d]: 1 }), v(b, { [a]: s, [b]: p, [d]: -1 })); }
  for (const x of S) for (const y of S) for (const z of S) tri(v(0, [x, y, z]), v(1, [x, y, z]), v(2, [x, y, z]));
  return geoOf(pos, nor, idx);
}
const box = (w, h, l, x, y, z, c) => at(cbox(w, h, l, c), x, y, z), slab = (w, h, l, x, y, z) => at(new THREE.BoxGeometry(w, h, l), x, y, z); // (slab: plain, for the smallest pieces)
// a turned part: profile [[radius, height]...] from the bottom up with the outside to the right, round y (then laid along an
// axis); each step of the profile has its own flat shading (smooth: runs over them)
function turn(prof, seg = 16, axis = 'y', smooth = false) {
  const pos = [], nor = [], idx = [], N = prof.slice(1).map(([r, y], i) => { const a = y - prof[i][1], b = prof[i][0] - r, l = Math.hypot(a, b) || 1; return [a / l, b / l]; });
  const ring = ([r, y], [a, b]) => { const o = pos.length / 3; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); pos.push(r * c, y, -r * s); nor.push(a * c, b, -a * s); } return o; };
  const mix = i => { const p = N[Math.max(0, i - 1)], q = N[Math.min(N.length - 1, i)], l = Math.hypot(p[0] + q[0], p[1] + q[1]) || 1; return [(p[0] + q[0]) / l, (p[1] + q[1]) / l]; };
  let R = smooth ? prof.map((p, i) => ring(p, mix(i))) : null;
  for (let j = 0; j < N.length; j++) { const lo = smooth ? R[j] : ring(prof[j], N[j]), hi = smooth ? R[j + 1] : ring(prof[j + 1], N[j]);
    for (let i = 0; i < seg; i++) { if (prof[j][0] > 0) idx.push(lo + i, lo + i + 1, hi + i + 1); if (prof[j + 1][0] > 0) idx.push(lo + i, hi + i + 1, hi + i); } }
  return along(geoOf(pos, nor, idx), axis);
}
// a round bar with cut ends, its middle at 0
const rod = (r, L, seg = 12, axis = 'y', c = Math.min(r, L) * 0.18) => turn([[0, -L / 2], [r - c, -L / 2], [r, -L / 2 + c], [r, L / 2 - c], [r - c, L / 2], [0, L / 2]], seg, axis);
const bolt = (r, h, x, y, z, axis = 'y', side = 1) => at(turn(side > 0 ? [[r, 0], [r * 0.75, h], [0, h]] : [[0, -h], [r * 0.75, -h], [r, 0]], 5, axis), x, y, z);
// a bent tube through the points: rings only where it bends, so a long straight costs nothing. loop: joined end to end
function pipe(pts, r, fillet = 0.1, seg = 8, loop = false, arc = 3) {
  const P = pts.map(p => new V3(...p)), L = [], n = P.length, T = [], pos = [], nor = [], idx = [], t = new V3();
  for (let i = 0; i < n; i++) {
    if (!loop && (i === 0 || i === n - 1)) { L.push(P[i]); continue; }
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], f = Math.min(fillet, a.distanceTo(b) * 0.48, b.distanceTo(c) * 0.48), p1 = b.clone().addScaledVector(t.subVectors(a, b).normalize(), f), p2 = b.clone().addScaledVector(t.subVectors(c, b).normalize(), f);
    for (let k = 0; k <= arc; k++) { const u = arc ? k / arc : 0; L.push(new V3().addScaledVector(p1, (1 - u) ** 2).addScaledVector(b, 2 * u * (1 - u)).addScaledVector(p2, u * u)); }
  }
  const m = L.length, seg1 = i => new V3().subVectors(L[(i + 1) % m], L[i]).normalize();
  for (let i = 0; i < m; i++) T.push(loop ? seg1((i + m - 1) % m).add(seg1(i)).normalize() : i === 0 ? seg1(0) : i === m - 1 ? seg1(m - 2) : seg1(i - 1).add(seg1(i)).normalize());
  let N = null; for (let i = 1; i < m && !N; i++) { t.crossVectors(T[0], T[i]); if (t.length() > 0.02) N = t.clone().normalize(); } // (the plane the tube bends in)
  if (!N) N = new V3().crossVectors(T[0], Math.abs(T[0].y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0)).normalize();
  const B = new V3(), d = new V3(), cap = (c, o, s) => { const k = pos.length / 3; pos.push(c.x, c.y, c.z); nor.push(...t.copy(T[o ? m - 1 : 0]).multiplyScalar(s).toArray()); for (let i = 0; i <= seg; i++) { const q = (o * (seg + 1) + i) * 3; pos.push(pos[q], pos[q + 1], pos[q + 2]); nor.push(t.x, t.y, t.z); } for (let i = 0; i < seg; i++) idx.push(k, ...(s > 0 ? [k + 1 + i, k + 2 + i] : [k + 2 + i, k + 1 + i])); };
  for (let i = 0; i < m; i++) { N.addScaledVector(T[i], -N.dot(T[i])).normalize(); B.crossVectors(T[i], N); for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2; d.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); nor.push(d.x, d.y, d.z); pos.push(L[i].x + d.x * r, L[i].y + d.y * r, L[i].z + d.z * r); } }
  for (let i = 0; i < (loop ? m : m - 1); i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = ((i + 1) % m) * (seg + 1) + j; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  if (!loop) { cap(L[0], 0, -1); cap(L[m - 1], m - 1, 1); }
  return geoOf(pos, nor, idx);
}
// a coil spring standing on y
function coil(R, r, y0, y1, turns, x, z) { const n = Math.round(turns * 8), P = []; for (let i = 0; i <= n; i++) { const a = i / n * turns * Math.PI * 2; P.push([x + Math.cos(a) * R, y0 + (y1 - y0) * i / n, z + Math.sin(a) * R]); } return pipe(P, r, 0, 4, false, 0); }
// the corners of a drawn outline rounded: [[u, v, radius?]...]; open: a line, not a loop
function rounded(pts, r = 0.04, open = false, seg = 3) {
  const out = [], n = pts.length;
  pts.forEach((b, i) => { const R = b[2] ?? r; if (R <= 0 || open && (i === 0 || i === n - 1)) { out.push([b[0], b[1]]); return; }
    const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), f = Math.min(R, la * 0.48, lc * 0.48), p = [b[0] + (a[0] - b[0]) / la * f, b[1] + (a[1] - b[1]) / la * f], q = [b[0] + (c[0] - b[0]) / lc * f, b[1] + (c[1] - b[1]) / lc * f];
    for (let k = 0; k <= seg; k++) { const u = k / seg, e = (1 - u) ** 2, g = 2 * u * (1 - u), h = u * u; out.push([p[0] * e + b[0] * g + q[0] * h, p[1] * e + b[1] * g + q[1] * h]); } });
  return out;
}
// a pressed sheet cut to an outline, with openings: map(u, v) -> [x, y, z] is its outer face, n its outward normal, t its
// thickness, b the rounded edge. Points inside it every `step` m let it dent; v (or u) lines in `at` keep a crease sharp
function sheet(outline, holes, map, n, t = 0.03, b = 0.01, step = 0.16) {
  const area = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const cut = r => r.flatMap((p, i) => { const q = r[(i + 1) % r.length], k = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / (step * 1.7))); return Array.from({ length: k }, (_, j) => [p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k]); });
  const rings = [outline, ...holes].map((r, i) => { r = cut(r); return (area(r) > 0) === (i === 0) ? r : r.reverse(); }); // the outline one way round, the openings the other: inwards is on the left
  const inner = rings.map(r => r.map((p, i) => { const a = r[(i + r.length - 1) % r.length], c = r[(i + 1) % r.length], u = [p[0] - a[0], p[1] - a[1]], w = [c[0] - p[0], c[1] - p[1]], lu = Math.hypot(...u) || 1, lw = Math.hypot(...w) || 1, m = [-u[1] / lu - w[1] / lw, u[0] / lu + w[0] / lw], k = Math.max(0.3, (m[0] * m[0] + m[1] * m[1]) / 2); return [p[0] + m[0] * b / k, p[1] + m[1] * b / k]; }));
  const segD = (p, a, c) => { const dx = c[0] - a[0], dy = c[1] - a[1], k = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k); };
  const inside = p => { let c = false; for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], q = r[(i + 1) % r.length]; if ((a[1] > p[1]) !== (q[1] > p[1]) && p[0] < (q[0] - a[0]) * (p[1] - a[1]) / (q[1] - a[1]) + a[0]) c = !c; if (segD(p, a, q) < step * 0.42) return false; } return c; };
  const us = outline.map(p => p[0]), vs = outline.map(p => p[1]), u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs), nu = Math.max(1, Math.round((u1 - u0) / step)), nv = Math.max(1, Math.round((v1 - v0) / step)), free = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = [u0 + (u1 - u0) * (i + (j % 2 ? 0.25 : -0.25)) / nu, v0 + (v1 - v0) * j / nv]; if (inside(p)) free.push(p); }
  const Q = [...inner.flat(), ...free], V2 = p => new THREE.Vector2(p[0], p[1]), tris = THREE.ShapeUtils.triangulateShape(inner[0].map(V2), [...inner.slice(1).map(r => r.map(V2)), ...free.map(p => [V2(p)])]);
  // turn the shared edge of two thin triangles until they are as even as they can be (so a dent folds in even facets)
  const cross = (a, c, d) => (Q[c][0] - Q[a][0]) * (Q[d][1] - Q[a][1]) - (Q[c][1] - Q[a][1]) * (Q[d][0] - Q[a][0]);
  for (const f of tris) if (cross(f[0], f[1], f[2]) < 0) f.reverse();
  for (let pass = 0, again = true; again && pass < 40; pass++) { again = false; const E = new Map();
    tris.forEach((f, i) => { for (let k = 0; k < 3; k++) E.set(f[k] * 1e5 + f[(k + 1) % 3], i); }); const done = new Set();
    for (const [key, i] of E) { const a = Math.floor(key / 1e5), c = key % 1e5, j = E.get(c * 1e5 + a); if (j === undefined || i >= j || done.has(i) || done.has(j)) continue;
      const p = tris[i].find(k => k !== a && k !== c), q = tris[j].find(k => k !== a && k !== c), ax = Q[a][0] - Q[q][0], ay = Q[a][1] - Q[q][1], bx = Q[c][0] - Q[q][0], by = Q[c][1] - Q[q][1], cx = Q[p][0] - Q[q][0], cy = Q[p][1] - Q[q][1];
      const det = (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
      if (det > 1e-10 && cross(p, a, q) > 1e-7 && cross(q, c, p) > 1e-7) { tris[i] = [p, a, q]; tris[j] = [q, c, p]; done.add(i); done.add(j); again = true; } } }
  const N = new V3(...n).normalize(), pos = [], idx = [], put = (p, d) => { const q = map(p[0], p[1]); pos.push(q[0] - N.x * d, q[1] - N.y * d, q[2] - N.z * d); return pos.length / 3 - 1; };
  const nr = inner.flat().length, top = Q.map(p => put(p, 0)), mid = rings.flat().map(p => put(p, b)), low = rings.flat().map(p => put(p, t)), bot = free.map(p => put(p, t)), under = i => i < nr ? low[i] : bot[i - nr];
  const A = map(u0, v0), U = map(u0 + 0.01, v0), W = map(u0, v0 + 0.01), hand = new V3(U[0] - A[0], U[1] - A[1], U[2] - A[2]).cross(new V3(W[0] - A[0], W[1] - A[1], W[2] - A[2])).dot(N) > 0;
  const tri = (a, c, d) => hand ? idx.push(a, c, d) : idx.push(a, d, c);
  for (const [a, c, d] of tris) { tri(top[a], top[c], top[d]); tri(under(a), under(d), under(c)); }
  let o = 0; for (const r of rings) { for (let i = 0; i < r.length; i++) { const p = o + i, q = o + (i + 1) % r.length; tri(top[p], mid[p], mid[q]); tri(top[p], mid[q], top[q]); tri(mid[p], low[p], low[q]); tri(mid[p], low[q], mid[q]); } o += r.length; }
  return geoOf(pos, null, idx);
}
// a bent sheet from rows of points (its outer face), t thick, closed all round; out: the way it is thick, for one that runs to a point
function loft(rows, t, flip = false, out = null) {
  const nv = rows.length, nu = rows[0].length, V = rows.map(r => r.map(p => new V3(...p))), pos = [], idx = [], a = new V3(), b = new V3(), F = [], B = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { a.subVectors(V[j][Math.min(nu - 1, i + 1)], V[j][Math.max(0, i - 1)]); b.subVectors(V[Math.min(nv - 1, j + 1)][i], V[Math.max(0, j - 1)][i]); a.cross(b).normalize(); if (flip) a.negate(); if (out) a.set(...out); const p = V[j][i]; F.push(pos.length / 3); pos.push(p.x, p.y, p.z); B.push(pos.length / 3); pos.push(p.x - a.x * t, p.y - a.y * t, p.z - a.z * t); }
  const quad = (a, b, c, d) => flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d), at = (j, i) => j * nu + i;
  for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) { const p = at(j, i), q = at(j, i + 1), r = at(j + 1, i + 1), s = at(j + 1, i); quad(F[p], F[q], F[r], F[s]); quad(B[p], B[s], B[r], B[q]); }
  const own = i => { pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); return pos.length / 3 - 1; }, rim = (p, q) => quad(own(F[q]), own(F[p]), own(B[p]), own(B[q]));
  for (let i = 0; i < nu - 1; i++) { rim(at(0, i), at(0, i + 1)); rim(at(nv - 1, i + 1), at(nv - 1, i)); }
  for (let j = 0; j < nv - 1; j++) { rim(at(j + 1, 0), at(j, 0)); rim(at(j, nu - 1), at(j + 1, nu - 1)); }
  return geoOf(pos, null, idx);
}
// [material or colour, shapes...] lists into one mesh a material (colours share M.kit); lead: the material of the piece itself
function gather(name, M, list, lead) {
  const by = new Map(); for (const [m, ...gs] of list) { const k = typeof m === 'number' ? M.kit : m; if (!by.has(k)) by.set(k, []); for (const g of gs.flat()) by.get(k).push(typeof m === 'number' ? [g, m] : g); }
  const make = (m, p, nm) => mesh(m === M.kit ? painted(by.get(m)) : merged(by.get(m)), m, p, nm), root = lead ? make(lead, null, name) : new THREE.Group(); root.name = name; by.delete(lead);
  for (const m of by.keys()) make(m, root); return root;
}

// small round and flat pieces: a disc facing along z, a band round an axis, a piece turned to its other side, an outline with cut
// corners, a pane of glass and its outline grown a little into the frame round it
const disc = (r, x, y, z, side = 1, seg = 16) => { const g = turn([[r, 0], [0, 0]], seg, 'z'); return at(side < 0 ? g.rotateY(Math.PI) : g, x, y, z); };
const band = (r, w, axis, x, y, z, seg = 16) => at(turn([[r, -w / 2], [r, w / 2]], seg, axis), x, y, z), facing = (g, s) => s < 0 ? g.rotateY(Math.PI) : g, cut = (pts, c) => rounded(pts, c, false, 1);
const pane = (pts, map, n) => sheet(pts, [], map, n, 0.012, 0.003, 0.3), grow = r => { const c = [0, 1].map(k => r.reduce((s, p) => s + p[k], 0) / r.length); return r.map(p => p.map((v, k) => v + Math.sign(v - c[k]) * 0.006)); };
// the materials of a car whose small pieces are painted by vertex: the kit's, the frame's, the seats' cloth, the bumpers before their tier
function kitMats(M, seat, bumper) {
  M.kit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.08 }); M.frame = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.25 });
  M.seat = new THREE.MeshStandardMaterial({ color: seat, roughness: 0.75 }); M.bumper.color.setHex(bumper);
}

/* ---- the 4x4 (snow country): a boxed ladder frame on coil-sprung live axles inside a roll cage, a flat-sided body with
   square arches, and what the inventor straps to it: old skis for a wing, a can, a blanket, a spare on the tailgate ---- */
const KIT = { teal: 0x0d7273, dark: 0x47505a, iron: 0x626b75, black: 0x24282d, rubber: 0x1b1c1e, steel: 0xb9c0c8, hide: 0x7a4526, wood: 0x9a6b3c, olive: 0x5d6238, red: 0xa8321f, cream: 0xe9dfc6, ochre: 0xd39a2c };
function fourbyPieces(T, M) {
  const P = {}, S = [-1, 1], K = KIT, ZA = T.wheels[2].z, WY = T.wheels[0].y, CY = 1.885, BELT = 1.24; // CY: the cage's roof bars; BELT: the body leans in above it
  kitMats(M, K.hide, 0x59616b); M.chain = new THREE.MeshStandardMaterial({ color: 0xaeb6bf, metalness: 0.9, roughness: 0.35 });
  const flatly = g => { g = g.toNonIndexed(); g.computeVertexNormals(); return g; }; // the body's own hand: corners cut (cut), not rounded

  /* the frame: rails and cross members, floor, bulkhead and dash; the cage outside the body; the springs' hoops */
  const fr = [], F = (c, ...g) => { for (const q of g.flat()) fr.push([q, c]); };
  for (const s of S) {
    F(K.dark, box(0.075, 0.12, 3.84, s * 0.36, 0.62, -0.02, 0.014));
    F(K.teal, pipe([[s * 0.80, 0.62, -0.60], [s * 0.80, 1.20, -0.62], [s * 0.757, CY, -0.44], [s * 0.757, CY, 1.76], [s * 0.80, 1.20, 1.83], [s * 0.76, 1.02, 1.84], [s * 0.36, 0.66, 1.84]], 0.03, 0.1)); // one bent tube: front post, roof rail, rear post, back to the frame
    F(K.teal, pipe([[s * 0.757, CY, 0.53], [s * 0.80, 1.20, 0.535], [s * 0.80, 0.62, 0.535]], 0.03, 0.06), pipe([[s * 0.757, CY - 0.005, 0.95], [s * 0.80, 1.20, 1.815]], 0.022)); // the middle post and the brace behind it
    F(K.teal, pipe([[s * 0.74, 0.60, -0.60], [s * 0.86, 0.57, -0.50], [s * 0.86, 0.57, 0.44], [s * 0.74, 0.60, 0.535]], 0.034, 0.08)); // the step along the sill
    F(K.teal, pipe([[s * 0.50, 1.04, -0.76], [s * 0.49, 1.04, -1.78], [s * 0.37, 0.70, -1.86]], 0.022, 0.12)); // what the front of the body bolts to
    for (const e of S) { const z = e * ZA; // a hoop over each spring, with the spring's cup
      F(K.teal, pipe([[s * 0.38, 0.66, z - 0.17], [s * 0.46, 1.0, z - 0.05], [s * 0.46, 1.0, z + 0.05], [s * 0.38, 0.66, z + 0.17]], 0.024, 0.08, 6, false, 2)); F(K.dark, at(turn([[0, -0.03], [0.085, -0.03], [0.085, 0.01], [0.05, 0.03], [0, 0.03]], 12), s * 0.46, 0.90, z), box(0.05, 0.12, 0.05, s * 0.46, 0.965, z)); }
    for (const x of [0.14, 0.36, 0.58]) F(K.iron, slab(0.03, 0.012, 1.02, s * x, 0.702, -0.04)); // ribs pressed into the floor
    F(K.dark, box(0.36, 0.03, 0.05, s * 0.265, 0.72, -0.05), box(0.36, 0.03, 0.05, s * 0.265, 0.72, 0.24)); // the seats' rails
  }
  for (const [x, y, z] of [[0.757, CY, -0.44], [0.757, CY, 0.53], [0.757, CY, 1.12], [0.757, CY, 1.70], [0.80, 1.045, 0.535], [0.78, 1.045, 1.835], [0.80, 0.615, -0.60], [0.80, 0.615, 0.535]]) F(K.teal, pipe([[-x, y, z], [x, y, z]], 0.026));
  for (const z of [-1.88, -0.92, 1.84]) F(K.dark, box(0.70, 0.10, 0.09, 0, 0.62, z));
  const flat = (w, a, b, map, n) => sheet(rounded([[-w, a], [w, a], [w, b], [-w, b]], 0.03), [], map, n, 0.02, 0.006, 0.9);
  F(K.dark, flat(0.75, -0.78, 0.56, (x, z) => [x, 0.70, z], [0, 1, 0]), flat(0.735, 0.70, 1.21, (x, y) => [x, y, -0.765], [0, 0, 1]), box(1.47, 0.02, 0.19, 0, 1.205, -0.69)); // the floor, the bulkhead before the feet, the shelf over them
  F(K.iron, box(1.44, 0.13, 0.14, 0, 1.145, -0.54, 0.03)); for (const [x, r] of [[-0.33, 0.042], [-0.15, 0.042], [0.06, 0.03], [0.15, 0.03]]) F(K.cream, disc(r, x, 1.15, -0.466, 1, 14)), F(K.dark, at(turn([[r + 0.012, 0], [r + 0.012, 0.012], [r, 0.016], [r, 0]], 14, 'z'), x, 1.15, -0.472)); // the dash and its dials
  F(K.dark, pipe([[-0.69, 1.23, -0.60], [-0.665, 1.80, -0.47], [0.665, 1.80, -0.47], [0.69, 1.23, -0.60]], 0.014, 0.05, 6)); // the windscreen's hoop
  F(K.iron, box(0.30, 0.18, 0.34, 0.04, 0.60, -0.10, 0.03), at(rod(0.05, 0.10, 12, 'z'), 0, 0.60, -0.31), at(rod(0.05, 0.10, 12, 'z'), 0, 0.60, 0.11)); // the transfer box
  F(K.ochre, at(rod(0.115, 0.62, 18, 'x', 0.02), 0, 0.80, 1.70)); for (const x of [-0.17, 0.17]) F(K.dark, band(0.121, 0.036, 'x', x, 0.80, 1.70, 18)); F(K.iron, at(rod(0.03, 0.05, 10), 0.24, 0.925, 1.70)); // a small drum for a fuel tank
  P.frame = mesh(painted(fr), M.frame, null, 'frame');

  /* the axles and what holds them: they follow the wheels down on the longer springs of the better tires */
  const legs = [], coils = [], leg = (g, f) => legs.push({ g, f }), alongZ = (z0, z1) => (x, y, z) => (z - z0) / (z1 - z0);
  for (const e of S) {
    const z = e * ZA;
    leg(at(turn([[0, -0.66], [0.045, -0.66], [0.045, -0.16], [0.075, -0.12], [0.075, 0.12], [0.045, 0.16], [0.045, 0.66], [0, 0.66]], 12, 'x'), 0, WY, z)); leg(at(turn([[0, -0.125], [0.09, -0.12], [0.135, -0.07], [0.145, 0], [0.135, 0.07], [0.09, 0.12], [0, 0.125]], 16, 'z', true), 0, WY, z)); // the axle, the differential
    leg(pipe([[0, 0.60, e * 0.10 - 0.06], [0, WY + 0.01, z - e * 0.12]], 0.03), alongZ(e * 0.10 - 0.06, z - e * 0.22)); // the drive shaft
    leg(pipe([[-0.38, 0.63, z - e * 0.15], [-0.30, WY + 0.13, z - e * 0.15], [0.42, WY + 0.03, z - e * 0.15]], 0.016, 0.05, 6), x => (x + 0.38) / 0.8);
    if (e < 0) leg(pipe([[-0.62, WY - 0.04, z - 0.17], [0.62, WY - 0.04, z - 0.17]], 0.016, 0, 6)); // the track rod
    for (const s of S) {
      leg(facing(turn([[0, -0.02], [0.15, -0.02], [0.15, 0], [0.07, 0.005], [0.07, 0.10], [0.055, 0.115], [0, 0.115]], 14, 'x'), s).translate(s * 0.665, WY, z)); for (let k = 0; k < 5; k++) { const a = k * Math.PI * 0.4; leg(bolt(0.012, 0.035, s * 0.665, WY + Math.cos(a) * 0.105, z + Math.sin(a) * 0.105, 'x', s)); } // brake, hub, studs
      leg(pipe([[s * 0.42, 0.60, e * 0.66], [s * 0.47, WY - 0.03, z]], 0.026), alongZ(e * 0.66, z)); leg(box(0.07, 0.09, 0.11, s * 0.47, WY, z)); leg(at(turn([[0, 0], [0.08, 0], [0.08, 0.015], [0.045, 0.03], [0, 0.03]], 12), s * 0.46, WY + 0.045, z)); // the arm, the spring's seat
      leg(pipe([[s * 0.53, WY + 0.02, z + e * 0.12], [s * 0.515, 0.76, z + e * 0.10]], 0.03, 0, 10)); leg(pipe([[s * 0.515, 0.74, z + e * 0.10], [s * 0.50, 1.0, z + e * 0.06]], 0.014), (x, y) => (0.98 - y) / 0.24); // the shock and its rod
      coils.push({ g: coil(0.058, 0.012, WY + 0.07, 0.875, 5, s * 0.46, z), f: (x, y) => (0.875 - y) / (0.805 - WY) });
    }
  }
  P.frame.add(legsMesh(legs, M.bumper, 'legs'), legsMesh(coils, M.spring, 'shocks'));

  /* two seats, the wheel and its column */
  const lean = (g, x) => g.rotateX(0.16).translate(x, 0.85, 0.335), seat = []; // (what belongs to a seat's back, from its foot)
  for (const x of [-0.24, 0.29]) {
    seat.push([M.seat, box(0.42, 0.12, 0.44, x, 0.815, 0.095, 0.035), lean(box(0.40, 0.56, 0.09, 0, 0.27, 0, 0.035), x), lean(box(0.24, 0.15, 0.08, 0, 0.66, 0, 0.03), x), ...S.flatMap(k => [box(0.06, 0.15, 0.42, x + k * 0.20, 0.835, 0.095, 0.025), lean(box(0.06, 0.42, 0.14, k * 0.20, 0.25, -0.03, 0.025), x)])],
      [K.dark, box(0.36, 0.05, 0.36, x, 0.745, 0.095), lean(box(0.34, 0.50, 0.03, 0, 0.27, 0.05, 0.01), x)], [K.iron, ...S.map(k => lean(at(rod(0.01, 0.12, 6), k * 0.07, 0.57, 0), x))], [K.ochre, lean(box(0.41, 0.03, 0.10, 0, 0.44, 0, 0.012), x)]);
  }
  P.seat = gather('seat', M, seat, M.seat); P.driverAt = [-0.24, 0.89, 0.12];
  P.column = mesh(pipe([[-0.24, 1.08, -0.56], [-0.24, 1.29, -0.385]], 0.022), M.dark, null, 'column');
  P.steer = mesh(merged([new THREE.TorusGeometry(0.16, 0.017, 6, 24), rod(0.045, 0.03, 12, 'z'), ...[0.5, 2.64, 4.71].map(a => pipe([[Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0], [Math.cos(a) * 0.155, Math.sin(a) * 0.155, 0]], 0.011, 0, 6))]), M.dark, null, 'steer'); P.steer.position.set(-0.24, 1.30, -0.375); P.steer.rotation.x = -0.75;

  /* the engine: a straight four behind its radiator, the air filter on top */
  const en = [[M.engine, box(0.30, 0.34, 0.62, 0, 0.83, -1.24, 0.03), box(0.24, 0.10, 0.50, 0, 0.62, -1.24, 0.03), box(0.26, 0.24, 0.20, 0, 0.74, -0.86, 0.05), box(0.22, 0.07, 0.62, 0, 1.03, -1.24, 0.02)], [M.accent, box(0.17, 0.06, 0.58, 0, 1.09, -1.24, 0.025)],
    [M.chrome, at(turn([[0, 0], [0.115, 0], [0.12, 0.01], [0.12, 0.07], [0.09, 0.085], [0, 0.085]], 18), -0.24, 1.03, -1.12), at(rod(0.075, 0.03, 16, 'z'), 0, 0.72, -1.57), at(rod(0.05, 0.03, 14, 'z'), -0.15, 0.93, -1.57), at(rod(0.04, 0.03, 12, 'z'), 0, 1.0, -1.57), at(rod(0.018, 0.03, 8), 0, 1.13, -1.42)],
    [K.black, box(0.86, 0.38, 0.06, 0, 0.87, -1.76, 0.015), box(0.94, 0.04, 0.08, 0, 1.07, -1.76), box(0.94, 0.04, 0.08, 0, 0.67, -1.76), pipe([[0.10, 1.03, -1.52], [0.18, 1.08, -1.64], [0.22, 1.07, -1.74]], 0.024, 0.05), box(0.17, 0.17, 0.22, 0.36, 0.87, -0.98, 0.015), pipe([[-0.24, 1.03, -1.12], [-0.20, 0.90, -1.14]], 0.05), at(rod(0.03, 0.10, 10), -0.18, 0.86, -1.40), pipe([[0.065, 0.72, -1.585], [0.045, 1.0, -1.585], [-0.18, 0.95, -1.585], [-0.07, 0.67, -1.585]], 0.008, 0.05, 5, true, 3)]];
  for (let i = 0; i < 4; i++) en.push([K.black, at(rod(0.014, 0.05, 6), 0.05, 1.125, -1.03 - i * 0.14)], [M.engine, box(0.05, 0.05, 0.08, 0.17, 0.95, -1.03 - i * 0.14)]);
  for (let i = 0; i < 9; i++) en.push([M.engine, slab(0.82, 0.008, 0.012, 0, 0.73 + i * 0.035, -1.795)]);
  P.engine = gather('engine', M, en);
  // the snorkel: from the filter out through the scuttle and up in front of the right-hand post, its head over the roof
  const clip = (x, y, z) => at(turn([[0.043, -0.012], [0.05, -0.006], [0.05, 0.006], [0.043, 0.012]], 12), x, y, z);
  P.blower = gather('blower', M, [[M.chrome, pipe([[0, -0.01, 0], [0, 0.09, 0], [-0.02, 0.66, 0.13]], 0.04, 0.08, 12), box(0.12, 0.14, 0.17, -0.022, 0.72, 0.13, 0.035), clip(-0.008, 0.28, 0.043), clip(-0.016, 0.54, 0.102)],
    [K.black, pipe([[-0.93, -0.16, -0.455], [-0.21, -0.17, -0.18], [-0.04, -0.17, -0.015], [0, 0, 0]], 0.038, 0.06, 8), at(turn([[0.07, 0], [0.07, 0.012], [0.045, 0.03]], 14), 0, 0, 0), box(0.095, 0.11, 0.02, -0.022, 0.72, 0.048, 0.005)], [M.chrome, ...[0, 1, 2].map(i => slab(0.10, 0.01, 0.02, -0.022, 0.692 + i * 0.028, 0.038))]], M.chrome);
  P.blower.position.set(0.71, 1.24, -0.665);
  // the exhaust: from the block under the floor either side of the drive shaft, over the axle and out under the tail
  P.exhaust = gather('exhaust', M, [[M.chrome, ...S.flatMap(s => [pipe([[s * 0.15, 0.86, -1.20], [s * 0.235, 0.80, -1.16], [s * 0.235, 0.565, -0.86], [s * 0.235, 0.565, 0.95], [s * 0.235, 0.60, 1.22], [s * 0.25, 0.60, 1.42], [s * 0.27, 0.49, 1.72], [s * 0.27, 0.485, 2.02]], 0.03, 0.09, 8, false, 2), at(turn([[0.03, -0.26], [0.065, -0.22], [0.068, 0], [0.065, 0.22], [0.03, 0.26]], 14, 'z', true), s * 0.235, 0.55, 0.42),
    at(turn([[0.03, -0.07], [0.047, -0.055], [0.047, 0.085], [0.038, 0.09], [0.038, 0.0]], 14, 'z'), s * 0.27, 0.485, 2.03)])], [K.black, ...S.map(s => disc(0.04, s * 0.27, 0.485, 2.07, 1, 14))]], M.chrome);

  /* nitro: three bottles lying on the cage over the back, necks to the rear */
  P.bottles = [0, -0.19, 0.19].map((x, i) => { const g = gather('bottle' + i, M, [[M.nitro, turn([[0, -0.36], [0.05, -0.355], [0.076, -0.32], [0.078, -0.28], [0.078, 0.22], [0.07, 0.27], [0.045, 0.31], [0.022, 0.325]], 16, 'z', true)],
    [M.chrome, at(turn([[0.024, 0], [0.024, 0.04], [0.014, 0.045], [0.014, 0.075], [0, 0.075]], 10, 'z'), 0, 0, 0.32), at(rod(0.034, 0.014, 8, 'z'), 0, 0, 0.385), band(0.081, 0.028, 'z', 0, 0, -0.165), band(0.081, 0.028, 'z', 0, 0, 0.10)]], M.nitro); g.position.set(x, CY + 0.026 + 0.081, 1.02); return g; });

  /* the wing: a pair of old skis across two struts, a turned-up tip at either end */
  const tilt = g => g.rotateX(0.16).translate(0, 0.30, 0.10), ski = (z, s) => loft([-0.86, -0.848, -0.5, 0, 0.4, 0.56, 0.68, 0.77, 0.84, 0.885, 0.91].map((x, i) => { const up = Math.max(0, x - 0.5), w = 0.052 * (i < 1 ? 0.8 : x > 0.8 ? Math.sqrt(Math.max(0.02, 1 - ((x - 0.8) / 0.115) ** 2)) : 1), y = 1.35 * up * up + 0.012 * (1 - (x / 0.86) ** 2);
    return [-1, -0.8, 0, 0.8, 1].map(k => [s * (x - 0.02), y - (Math.abs(k) === 1 ? 0.004 : 0), k * w + z]); }), 0.02, s < 0);
  P.wing = gather('wing', M, [[M.dark, tilt(ski(-0.075, 1)), tilt(ski(0.075, -1))], [K.teal, ...S.flatMap(s => [pipe([[s * 0.60, -0.01, -0.02], [s * 0.60, 0.10, 0.0], [s * 0.52, 0.275, 0.05]], 0.02, 0.06), pipe([[s * 0.60, -0.01, 0.12], [s * 0.60, 0.05, 0.13], [s * 0.52, 0.255, 0.17]], 0.016, 0.04, 6)])],
    [K.dark, ...S.flatMap(s => [tilt(box(0.05, 0.025, 0.30, s * 0.52, -0.02, 0, 0.008)), box(0.08, 0.03, 0.22, s * 0.60, -0.005, 0.05, 0.01)])], [K.hide, ...S.flatMap(s => S.map(k => tilt(box(0.045, 0.034, 0.125, s * 0.52, 0.006, k * 0.075, 0.006))))], [K.iron, ...S.map(k => tilt(box(0.16, 0.03, 0.07, k * 0.05, 0.022, k * 0.075, 0.01)))]], M.dark);
  P.wing.position.set(0, CY + 0.03, 1.62);

  /* the body */
  const bodyX = y => y <= BELT ? 0.76 : 0.76 - 0.045 * (y - BELT) / 0.56, crown = (x, hw, h) => h * (1 - (x / hw) ** 2);
  const line = rounded([[-1.985, 0.84], [-1.875, 1.06], [-1.80, 1.115], [-0.80, 1.115], [-0.70, 1.06], [-0.59, 0.66]], 0.05, true); // the square arch over a front wheel, front to back; the rear one is its mirror
  const out = line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
  const shelf = (s, e, x0) => loft([[x0, 0], [x0 + 0.012, 0], [0.955, 0], [0.985, 0.004], [1.0, 0.016], [1.0, 0.03], [1.0, 0.07]].map(([x, d]) => line.map((p, i) => [s * x, p[1] - out[i][1] * d, -e * (p[0] - out[i][0] * d)])), 0.022, s * e > 0); // over the wheel, its edge turned down
  // hood: one sheet folded down at both sides, a raised middle with slots, catches and hinges
  const sec = rounded([[-0.55, 1.105], [-0.55, 1.215], [-0.28, 1.215, 0], [0, 1.215, 0], [0.28, 1.215, 0], [0.55, 1.215], [0.55, 1.105]], 0.045, true), hoodPt = ([x, y], z) => { const k = (z + 1.93) / 1.285; return [x * (0.965 + 0.035 * k), y > 1.2 ? y - 0.035 * (1 - k) ** 2 + crown(x, 0.6, 0.012) : y, z]; };
  const hood = gather('hood', M, [[M.paint, loft([-1.93, -1.915, -1.70, -1.45, -1.2, -0.95, -0.66, -0.645].map(z => sec.map(p => hoodPt(p, z))), 0.022, true), box(0.56, 0.05, 0.86, 0, 1.218, -1.22, 0.02), ...S.map(s => box(0.05, 0.03, 0.08, s * 0.44, 1.232, -0.68, 0.01))],
    [K.black, ...[-1, 0, 1].flatMap(i => S.map(s => slab(0.15, 0.006, 0.022, s * 0.12, 1.2445, -1.05 + i * 0.05))), ...S.map(s => box(0.03, 0.03, 0.10, s * 0.541, 1.16, -1.74, 0.008))], [K.steel, ...S.map(s => pipe([[s * 0.555, 1.12, -1.74], [s * 0.565, 1.135, -1.74], [s * 0.565, 1.185, -1.74], [s * 0.545, 1.20, -1.74]], 0.007, 0.01, 5, false, 2))]], M.paint);
  // grille: a frame round four chevron bars, a lamp at either side
  const GZ = -1.915, bar = i => S.map(s => cbox(0.302, 0.026, 0.03, 0.008).rotateZ(s * 0.29).translate(s * 0.1425, 1.085 - i * 0.068, GZ + 0.012));
  const grille = gather('grille', M, [[M.paint, sheet(cut([[-0.545, 0.80, 0.06], [0.545, 0.80, 0.06], [0.545, 1.16, 0.02], [-0.545, 1.16, 0.02]], 0.05), [cut([[-0.29, 0.84], [0.29, 0.84], [0.29, 1.115], [-0.29, 1.115]], 0.04)], (x, y) => [x, y, GZ], [0, 0, -1], 0.03, 0.01, 0.13), ...[0, 1, 2, 3].flatMap(bar), ...S.map(s => at(flatly(turn([[0.114, -0.01], [0.114, 0.03], [0.104, 0.042], [0.09, 0.042], [0.09, 0.01]], 8, 'z').rotateZ(Math.PI / 8).rotateY(Math.PI)), s * 0.415, 0.98, GZ))],
    [K.black, slab(0.60, 0.29, 0.012, 0, 0.978, GZ + 0.045), ...S.map(s => at(turn([[0.092, 0], [0, 0]], 8, 'z').rotateZ(Math.PI / 8).rotateY(Math.PI), s * 0.415, 0.98, GZ - 0.004)), ...S.flatMap(s => [-0.032, 0.032].map(d => slab(0.20, 0.009, 0.009, s * 0.415, 0.98 + d, GZ - 0.047)))]], M.paint);
  // front wings: the shelf over the wheel, the side of the engine bay under it, the scuttle beside the windscreen
  const fenders = S.map(s => gather(s < 0 ? 'fenderL' : 'fenderR', M, [[M.paint, shelf(s, -1, 0.555), sheet(rounded([[-1.89, 0.80], [-0.79, 0.74], [-0.79, 1.10], [-1.89, 1.10]], 0.03), [], (z, y) => [s * 0.553, y, z], [s, 0, 0], 0.015, 0.005, 0.3), box(0.205, 0.36, 0.23, s * 0.6575, 1.06, -0.68, 0.022), box(0.205, 0.26, 0.125, s * 0.6575, 0.785, -0.6275, 0.022)],
    [K.black, slab(0.012, 0.10, 0.09, s * 0.759, 0.98, -0.645), box(0.05, 0.035, 0.09, s * 0.93, 1.13, -1.62, 0.012)], [M.paint, ...[0, 1, 2].map(i => slab(0.016, 0.014, 0.09, s * 0.761, 0.952 + i * 0.028, -0.645))]], M.paint));
  // doors: one pressing with the window cut out of it, a raised panel, hinges, a handle, a mirror
  const skin = (s, outline, hole) => sheet(outline, [hole], (z, y) => [s * bodyX(y), y, z], [s, 0, 0], 0.03, 0.009, 0.15);
  const doorOut = rounded([[-0.555, 0.645], [0.515, 0.645], [0.515, BELT, 0], [0.515, 1.795], [-0.41, 1.795], [-0.555, BELT, 0.02]], 0.04), doorWin = cut([[-0.475, 1.31], [0.435, 1.31], [0.435, 1.715], [-0.37, 1.715]], 0.06);
  const doors = S.map(s => gather(s < 0 ? 'doorL' : 'doorR', M, [[M.paint, skin(s, doorOut, doorWin), sheet(cut([[-0.45, 0.73], [0.41, 0.73], [0.41, 1.06], [-0.45, 1.06]], 0.07), [], (z, y) => [s * 0.77, y, z], [s, 0, 0], 0.014, 0.009, 0.3), box(0.12, 0.17, 0.035, s * 0.92, 1.38, -0.48, 0.014)], [K.steel, slab(0.10, 0.145, 0.006, s * 0.92, 1.38, -0.461)],
    [K.black, ...[0.80, 1.14].map(y => box(0.022, 0.05, 0.13, s * 0.768, y, -0.51, 0.008)), box(0.03, 0.035, 0.14, s * 0.775, 1.15, 0.40, 0.01), box(0.012, 0.055, 0.17, s * 0.764, 1.15, 0.40, 0.006), pipe([[s * 0.765, 1.27, -0.47], [s * 0.84, 1.29, -0.475], [s * 0.92, 1.35, -0.48]], 0.009, 0.04, 6)]], M.paint));
  // rear sides: the skin round the arch and the side window, the shelf, half the load floor and its front, the corner posts
  const back = line.map(([z, y]) => [-z, y]).reverse(), sideOut = [[0.548, 0.645], ...back.filter(([z, y]) => z < 1.89).map(([z, y]) => [z, Math.max(y, 0.645)]), [1.897, 1.01], [1.897, BELT], [1.875, 1.785], [1.865, 1.795], [0.555, 1.795], [0.548, 1.785], [0.548, BELT]], rearWin = cut([[0.66, 1.31], [1.46, 1.31], [1.0, 1.715], [0.66, 1.715]], 0.06);
  const beds = S.map(s => gather(s < 0 ? 'bedL' : 'bedR', M, [[M.paint, skin(s, sideOut, rearWin), shelf(s, 1, 0.74), box(0.15, 0.44, 0.045, s * 0.668, 1.018, 1.879, 0.014), box(0.075, 0.55, 0.035, s * 0.688, 1.515, 1.868, 0.012)],
    [K.dark, sheet([[Math.min(s * 0.004, s * 0.73), 0.56], [Math.max(s * 0.004, s * 0.73), 0.56], [Math.max(s * 0.004, s * 0.73), 1.86], [Math.min(s * 0.004, s * 0.73), 1.86]], [], (x, z) => [x, 1.095, z], [0, 1, 0], 0.02, 0.005, 0.6), slab(0.73, 0.37, 0.016, s * 0.367, 0.90, 0.575)], [K.black, box(0.115, 0.24, 0.012, s * 0.668, 1.02, 1.901, 0.005)]], M.paint));
  // tailgate: hung at the side, with a carrier and the spare wheel on it
  const wg = P.wheelGeo = fourbyWheel(T), SY = 1.105, spare = g => g.clone().scale(0.8, 0.86, 0.86).rotateY(Math.PI / 2).translate(0, SY, 2.075);
  const gate = gather('tailgate', M, [[M.paint, sheet(cut([[-0.585, 0.71], [0.585, 0.71], [0.585, 1.245, 0.03], [-0.585, 1.245, 0.03]], 0.07), [], (x, y) => [x, y, 1.90], [0, 0, 1], 0.03, 0.009, 0.14), box(1.10, 0.03, 0.022, 0, 1.20, 1.905, 0.009), box(1.10, 0.03, 0.022, 0, 0.755, 1.905, 0.009)],
    [K.black, ...[0.86, 1.10].map(y => box(0.16, 0.05, 0.022, 0.52, y, 1.912, 0.008)), box(0.14, 0.035, 0.03, -0.49, 0.98, 1.92, 0.01), ...S.map(s => pipe([[s * 0.30, 0.86, 1.90], [s * 0.14, SY - 0.10, 1.97], [-s * 0.14, SY + 0.10, 1.97], [-s * 0.30, 1.22, 1.90]], 0.018, 0.05)), at(rod(0.05, 0.12, 12, 'z'), 0, SY, 1.99)], [K.rubber, spare(wg.tire)], [M.rim, spare(wg.rim)]], M.paint);
  // roof: open over the seats, the canvas rolled back behind the hole; over the back a rack with what the inventor takes along
  const RY = 1.985, load = CY + 0.042, bx = 0.48, by = load + 0.092, bz = 1.16;
  const roof = gather('roof', M, [[M.paint, sheet(rounded([[-0.72, -0.48], [0.72, -0.48], [0.72, 1.885], [-0.72, 1.885]], 0.05), [rounded([[-0.665, -0.375], [0.665, -0.375], [0.665, 0.245], [-0.665, 0.245]], 0.03)], (x, z) => [x, 1.828 + crown(x, 0.72, 0.014), z], [0, 1, 0], 0.03, 0.01, 0.17)],
    [K.black, pipe([[-0.67, 1.836, -0.38], [0.67, 1.836, -0.38], [0.67, 1.836, 0.25], [-0.67, 1.836, 0.25]], 0.013, 0.03, 6, true), pipe([[-0.68, RY, 0.50], [0.68, RY, 0.50], [0.68, RY, 1.73], [-0.68, RY, 1.73]], 0.014, 0.08, 6, true), ...S.flatMap(s => [0.56, 1.12, 1.67].map(z => pipe([[s * 0.68, CY, z], [s * 0.68, RY, z]], 0.012, 0, 6))),
      pipe([[-0.60, 1.965, -0.50], [0.60, 1.965, -0.50]], 0.018), ...S.map(s => pipe([[s * 0.45, CY, -0.44], [s * 0.45, 1.965, -0.50]], 0.014, 0, 6)), ...[-2, -1, 0, 1, 2].map(i => at(facing(turn([[0, -0.055], [0.056, -0.022], [0.066, 0.035], [0.057, 0.035], [0.05, 0.01], [0, 0.01]], 12, 'z'), -1), i * 0.235, 2.04, -0.515))],
    [K.wood, ...[-0.56, -0.40, 0.40, 0.56].map(x => box(0.11, 0.016, 1.22, x, CY + 0.034, 1.115, 0.005))],
    [K.olive, at(rod(0.055, 1.16, 12, 'x', 0.012), 0, 1.90, 0.325), box(0.30, 0.15, 0.42, -0.48, load + 0.075, 1.32, 0.035), ...S.map(k => box(0.04, 0.022, 0.40, 0, 0, 0, 0.008).rotateY(k * 0.6).translate(-0.48, load + 0.148, 1.32))], [K.dark, box(0.05, 0.03, 0.12, -0.48, load + 0.085, 1.085, 0.01), at(rod(0.026, 0.035, 10, 'z'), -0.57, load + 0.085, 1.10)], // the rolled canvas; the can
    [K.red, at(rod(0.092, 0.60, 16, 'z', 0.016), bx, by, bz)], [K.cream, ...S.map(k => band(0.0935, 0.04, 'z', bx, by, bz + k * 0.23)), ...S.map(k => disc(0.035, bx, by, bz + k * 0.3005, k, 12))], [K.hide, ...S.map(k => band(0.096, 0.026, 'z', bx, by, bz + k * 0.12)), ...[-0.4, 0, 0.4].map(x => band(0.058, 0.028, 'x', x, 1.90, 0.325, 12)), box(0.31, 0.162, 0.028, -0.48, load + 0.077, 1.20, 0.02)]], M.paint); // the blanket, its stripes and straps
  P.panels = [['hood', 0.8, hood], ['grille', 0.8, grille], ['fenderL', 0.85, fenders[0]], ['fenderR', 0.85, fenders[1]], ['doorL', 0.85, doors[0]], ['doorR', 0.85, doors[1]], ['roof', 0.9, roof], ['bedL', 0.85, beds[0]], ['bedR', 0.85, beds[1]], ['tailgate', 0.85, gate]];
  const lens = (r, x, y, z) => at(facing(turn([[r, 0], [r * 0.6, 0.013], [0, 0.018]], 16, 'z', true), -1), x, y, z);
  P.lights = [mesh(merged(S.map(s => at(turn([[0.092, 0], [0.08, 0.01], [0, 0.014]], 8, 'z').rotateZ(Math.PI / 8).rotateY(Math.PI), s * 0.415, 0.98, GZ - 0.022))), M.light, grille), mesh(merged([-2, -1, 0, 1, 2].map(i => lens(0.058, i * 0.235, 2.04, -0.54))), M.light, roof), ...S.map((s, i) => mesh(merged([box(0.095, 0.10, 0.024, s * 0.668, 1.075, 1.912, 0.008), box(0.095, 0.06, 0.024, s * 0.668, 0.98, 1.912, 0.008)]), M.tail, beds[i]))];

  /* glass: upright panes set in their openings */
  const sides = S.map(s => mesh(merged([doorWin, rearWin].map(w => pane(grow(w), (z, y) => [s * (bodyX(y) - 0.012), y, z], [s, 0, 0]))), M.glass, null, s < 0 ? 'glassL' : 'glassR'));
  const front = mesh(pane(rounded([[-0.675, 0.015], [0.675, 0.015], [0.65, 0.985], [-0.65, 0.985]], 0.04), (x, t) => [x, 1.232 + 0.565 * t, -0.602 + 0.131 * t], [0, 0.226, -0.974]), M.glass, null, 'glassF'), rear = mesh(pane(rounded([[-0.648, 1.262], [0.648, 1.262], [0.635, 1.785], [-0.635, 1.785]], 0.04), (x, y) => [x, y, 1.885 - 0.02 * (y - 1.26)], [0, 0, 1]), M.glass, null, 'glassB');
  P.glass = [['glassF', front], ['glassL', sides[0]], ['glassR', sides[1]], ['glassB', rear]]; for (const [, g] of P.glass) g.castShadow = false;

  /* bumpers: a steel beam with a winch, a small snow plough under it; behind, a beam with hooks and a ball */
  const hook = (x, z, k) => pipe([[x, 0.03, z], [x, 0.03, z + k * 0.055], [x, -0.035, z + k * 0.065], [x, -0.035, z + k * 0.02]], 0.013, 0.03, 5, false, 2);
  const blade = s => { const R = rounded([[0, 0.70], [0.045, 0.64], [0.05, 0.54], [0.015, 0.46], [-0.05, 0.40]], 0.05, true); return loft([0, 0.012, 0.3, 0.6, 0.875, 0.89].map(x => R.map(([d, y]) => [s * x, y, -2.25 + d + 0.21 * x])), 0.018, s > 0); };
  P.bumperF = gather('bumperF', M, [[M.bumper, box(1.62, 0.13, 0.10, 0, 0.775, -2.065, 0.022), ...S.map(blade), ...S.flatMap(s => [box(0.09, 0.10, 0.12, s * 0.36, 0.70, -1.97, 0.015), box(0.035, 0.26, 0.03, s * 0.42, 0.59, -2.09, 0.008), pipe([[s * 0.42, 0.52, -2.085], [s * 0.38, 0.62, -1.92]], 0.022), box(0.05, 0.12, 0.13, s * 0.155, 0.90, -2.03, 0.015)]), pipe([[-0.27, 0.83, -2.04], [-0.24, 1.02, -2.02], [0.24, 1.02, -2.02], [0.27, 0.83, -2.04]], 0.022, 0.07)],
    [K.cream, at(rod(0.042, 0.26, 12, 'x'), 0, 0.905, -2.03)], [K.red, ...S.map(s => at(hook(s * 0.60, -2.11, -1), 0, 0.775, 0)), pipe([[0, 0.862, -2.03], [0, 0.85, -2.12], [0, 0.78, -2.13]], 0.007, 0.03, 5)]], M.bumper);
  P.bumperR = gather('bumperR', M, [[M.bumper, box(1.62, 0.12, 0.10, 0, 0.615, 2.02, 0.022), ...S.flatMap(s => [box(0.09, 0.09, 0.14, s * 0.36, 0.62, 1.93, 0.012), box(0.24, 0.018, 0.10, s * 0.66, 0.683, 2.02, 0.006)]), box(0.10, 0.03, 0.14, 0, 0.545, 2.06, 0.008), at(rod(0.014, 0.05, 8), 0, 0.575, 2.10)], [K.steel, at(new THREE.SphereGeometry(0.03, 8, 6), 0, 0.615, 2.10)], [K.red, ...S.map(s => at(hook(s * 0.46, 2.065, 1), 0, 0.62, 0))]], M.bumper);
  P.flameAt = [[-0.27, 0.485, 2.12], [0.27, 0.485, 2.12]]; P.rearZ = 2.2;
  return P;
}
// its wheel, turned about x with its face to -x: a tall tire with blocks across the tread and up its shoulders, a steel rim
// of six spokes behind a bolted ring, and a ladder of chain round it for the snow (setLevel: from the third tire level)
function fourbyWheel(T) {
  const R = T.wheels[0].r, h = T.tireW / 2, N = 15, rb = R - 0.024, faces = (g, a, b) => { g.setIndex(Array.from(g.index.array).filter((_, i) => i < a || i >= b)); return g; };
  const half = [[rb, 0.66], [0.435, 0.92], [0.385, 1], [0.32, 0.99], [0.272, 0.86]], tire = [turn([...half.map(([r, k]) => [r, -k * h]).reverse(), ...half.map(([r, k]) => [r, k * h])], 30, 'y', true)];
  const block = (lr, ly, lt, r, y, a, yaw = 0) => faces(new THREE.BoxGeometry(lr, ly, lt), 6, 12).rotateX(yaw).translate(r, y, 0).rotateY(a); // a tread block without the side that sits in the tire
  for (let i = 0; i < N; i++) for (const s of [-1, 1]) { const da = Math.PI / N, a = i * 2 * da + (s > 0 ? da : 0);
    tire.push(block(0.05, h * 0.50, 0.095, R - 0.023, s * h * 0.70, a, s * 0.1), block(0.07, 0.03, 0.055, 0.405, s * h * 0.95, a), block(0.04, h * 0.44, 0.08, R - 0.02, s * h * 0.23, a - s * 0.1, -s * 0.45)); }
  const rim = [turn([[0.275, 0.86], [0.245, 0.82], [0.245, -0.84], [0.252, -0.98], [0.285, -1.02], [0.29, -0.93]].map(([r, k]) => [r, k * h]), 26), turn([[0, -0.62], [0.07, -0.62], [0.09, -0.52], [0.09, -0.36]].map(([r, k]) => [r, k * h]), 14), turn([[0, -0.86], [0.03, -0.86], [0.038, -0.80], [0.038, -0.6]].map(([r, k]) => [r, k * h]), 12)];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; rim.push(box(0.185, 0.02, 0.085, 0.165, -h * 0.46, 0, 0.008).rotateY(a), bolt(0.011, 0.014, 0.062, -h * 0.62, 0, 'y', -1).rotateY(a + 0.5)); }
  for (let i = 0; i < 8; i++) rim.push(bolt(0.011, 0.009, 0.268, -h, 0, 'y', -1).rotateY(i * Math.PI / 4));
  // the chain: six ladders of links over the tread between a ring of links on either side
  const cr = 0.40, path = [[cr, -h - 0.012], [rb - 0.012, -h * 0.98 - 0.012], [R + 0.012, -h * 0.80], [R + 0.012, h * 0.80], [rb - 0.012, h * 0.98 + 0.012], [cr, h + 0.012]].map(([r, y]) => new V3(r, y, 0)), chain = [], X = new V3(1, 0, 0), d = new V3(), Q = new THREE.Quaternion();
  const link = (a, b, k) => faces(new THREE.BoxGeometry(a.distanceTo(b) * 1.12, 0.026, 0.017), 0, 12).rotateX(k % 2 ? 1.35 : 0.2).applyQuaternion(Q.setFromUnitVectors(X, d.subVectors(b, a).normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  for (let i = 0; i < 6; i++) path.slice(1).forEach((b, j) => { const a = path[j], n = Math.max(1, Math.round(a.distanceTo(b) / 0.06)), on = k => a.clone().lerp(b, k / n); for (let k = 0; k < n; k++) chain.push(link(on(k), on(k + 1), k + j).rotateY(i * Math.PI / 3)); });
  for (const s of [-1, 1]) for (let k = 0; k < 24; k++) { const on = i => new V3(Math.cos(i / 24 * Math.PI * 2) * cr, s * (h + 0.012), Math.sin(i / 24 * Math.PI * 2) * cr); chain.push(link(on(k), on(k + 1), k)); }
  return { tire: along(merged(tire), 'x'), rim: along(merged(rim), 'x'), chain: along(merged(chain), 'x') };
}

/* ---- the rally car (the volcano island): low and wide, its wheels under boxed arches, a blue cage whose roof bars run down
   either side of a raked window to the tail, lamps in a row on the nose; and what the inventor found on the beach: a surfboard
   for a wing, a fishing float for a fuel tank, driftwood for the dash and the deck, deck-chair cloth on the seats ---- */
const RALLY = { ...KIT, blue: 0x2379d2, rope: 0xcbb083, shell: 0x5b3a22, drift: 0xb48a58, coral: 0xd2512f };
function rallyPieces(T, M) {
  const P = {}, S = [-1, 1], K = RALLY, ZA = T.wheels[2].z, WY = T.wheels[0].y, CY = 1.405, BELT = 1.0, DECK = 1.055, DX = 0.25; // CY: the cage's roof bars; DECK: the lid behind the window; DX: a seat's middle
  kitMats(M, K.ochre, 0x4b525c); M.spokes = new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.45, metalness: 0.1 }); M.glass.color.setHex(0x3f5868); M.glass.opacity = 0.5;

  /* the frame: rails, floor, bulkhead and dash; the cage, one tube a side from the sill over the roof down to the tail */
  const fr = [], F = (c, ...g) => { for (const q of g.flat()) fr.push([q, c]); };
  for (const s of S) {
    F(K.dark, box(0.07, 0.10, 3.70, s * 0.31, 0.345, 0, 0.014));
    F(K.blue, pipe([[s * 0.75, 0.335, -0.585], [s * 0.757, 0.97, -0.605], [s * 0.705, CY, -0.225], [s * 0.705, CY, 0.71], [s * 0.588, 1.10, 1.30], [s * 0.584, 1.095, 1.86], [s * 0.52, 0.94, 1.874], [s * 0.31, 0.40, 1.83]], 0.032, 0.10));
    F(K.blue, pipe([[s * 0.705, CY, 0.70], [s * 0.757, 0.97, 0.655], [s * 0.75, 0.335, 0.60]], 0.032, 0.06), pipe([[s * 0.690, 1.375, 0.712], [-s * 0.735, 0.42, 0.622]], 0.02, 0, 7)); // the hoop behind the seats and its cross
    F(K.blue, pipe([[s * 0.66, 0.345, -0.585], [s * 0.80, 0.325, -0.46], [s * 0.80, 0.325, 0.47], [s * 0.66, 0.345, 0.60]], 0.034, 0.08)); // the step along the sill
    F(K.blue, pipe([[s * 0.735, 0.78, -0.595], [s * 0.735, 0.80, 0.64]], 0.02, 0, 7), pipe([[s * 0.73, 0.38, -0.585], [s * 0.735, 0.77, 0.635]], 0.018, 0, 7)); // the bars across a door
    F(K.blue, pipe([[s * 0.04, CY - 0.024, 0.70], [s * 0.574, 1.07, 1.29]], 0.017, 0, 7)); // the braces under the window
    F(K.blue, pipe([[s * 0.62, 0.95, -0.60], [s * 0.47, 0.90, -0.84], [s * 0.44, 0.81, -1.76], [s * 0.31, 0.42, -1.83]], 0.024, 0.10)); // what the front of the body bolts to
    for (const e of S) { const z = e * ZA; // a hoop over each spring, with the spring's cup
      F(K.blue, pipe([[s * 0.33, 0.39, z - 0.17], [s * 0.45, 0.80, z - 0.05], [s * 0.45, 0.80, z + 0.05], [s * 0.33, 0.39, z + 0.17]], 0.022, 0.08, 6, false, 2)); F(K.dark, at(turn([[0, -0.03], [0.078, -0.03], [0.078, 0.01], [0.045, 0.03], [0, 0.03]], 12), s * 0.45, 0.745, z)); }
    for (const x of [0.13, 0.36, 0.58]) F(K.iron, slab(0.03, 0.012, 1.04, s * x, 0.306, -0.02)); // ribs pressed into the floor
    F(K.dark, box(0.34, 0.03, 0.05, s * DX, 0.32, 0.10), box(0.34, 0.03, 0.05, s * DX, 0.32, 0.38)); // the seats' rails
  }
  for (const [x, y, z, r] of [[0.705, CY, -0.225, 0.028], [0.705, CY, 0.70, 0.028], [0.757, 0.93, -0.60, 0.024], [0.757, 0.80, 0.637, 0.022], [0.584, 1.095, 1.86, 0.028], [0.75, 0.335, -0.585, 0.026], [0.75, 0.335, 0.60, 0.026]]) F(K.blue, pipe([[-x, y, z], [x, y, z]], r));
  for (const z of [1.42, 1.72]) F(K.blue, pipe([[-0.578, 1.07, z], [-0.54, 1.008, z], [0.54, 1.008, z], [0.578, 1.07, z]], 0.022, 0.03)); // the cradle behind the window
  for (const z of [-1.83, -0.92, 1.83]) F(K.dark, box(0.60, 0.08, 0.08, 0, 0.345, z));
  const flat = (w, a, b, map, n) => sheet(rounded([[-w, a], [w, a], [w, b], [-w, b]], 0.03), [], map, n, 0.02, 0.006, 0.9);
  F(K.dark, flat(0.72, -0.645, 0.64, (x, z) => [x, 0.305, z], [0, 1, 0]), flat(0.70, 0.305, 0.98, (x, y) => [x, y, -0.625], [0, 0, 1]), box(1.43, 0.02, 0.17, 0, 0.985, -0.545), box(0.09, 0.13, 0.80, 0, 0.365, 0.24, 0.03)); // the floor, the bulkhead before the feet, the shelf over them, the tunnel
  for (let i = 0; i < 4; i++) F(i % 2 ? K.wood : K.drift, box(1.38, 0.046, 0.12, 0, 0.785 + i * 0.05, -0.445 - i * 0.006, 0.01)); // the dash: four driftwood boards
  for (const [x, r] of [[-0.36, 0.042], [-0.25, 0.05], [-0.14, 0.042], [0.05, 0.034], [0.15, 0.034]]) F(K.cream, disc(r, x, 0.838, -0.362, 1, 12)), F(K.shell, at(turn([[r + 0.018, -0.03], [r + 0.016, 0.008], [r + 0.004, 0.016], [r, 0]], 12, 'z'), x, 0.838, -0.368)), F(K.coral, slab(0.006, r * 0.8, 0.004, 0, r * 0.3, 0).rotateZ(x * 5).translate(x, 0.838, -0.36)); // its dials in halves of coconut shells
  F(K.iron, pipe([[0, 0.40, 0.62], [0, WY - 0.02, 0.70]], 0.03, 0)); // the drive shaft's end
  const ball = (a, b, r, n = 4) => Array.from({ length: n + 1 }, (_, i) => { const t = a + (b - a) * i / n; return [r * Math.sin(t), -r * Math.cos(t)]; }); // an arc of a ball's outline
  for (const [c, a, b] of [[K.coral, 0, 1.17], [K.cream, 1.17, 1.97], [K.coral, 1.97, Math.PI]]) F(c, at(turn(ball(a, b, 0.17, 3), 14, 'x', true).scale(1.35, 1, 1), 0, 0.645, 1.58));
  for (const x of [-0.12, 0.12]) F(K.rope, at(turn([[0.150, -0.012], [0.170, -0.006], [0.170, 0.006], [0.150, 0.012]], 16, 'x'), x, 0.645, 1.58)); F(K.dark, at(rod(0.03, 0.06, 8, 'x'), 0.245, 0.645, 1.58), box(0.62, 0.03, 0.06, 0, 0.475, 1.58)); // the float
  P.frame = mesh(painted(fr), M.frame, null, 'frame');

  /* arms, hubs and the rear axle: they follow the wheels down on the longer springs of the better tires */
  const legs = [], coils = [], leg = (g, f) => legs.push({ g, f }), arm = outX(0.31, 0.60);
  for (const e of S) {
    const z = e * ZA;
    if (e > 0) { leg(at(turn([[0, -0.64], [0.042, -0.64], [0.042, -0.15], [0.07, -0.11], [0.07, 0.11], [0.042, 0.15], [0.042, 0.64], [0, 0.64]], 12, 'x'), 0, WY, z)); leg(at(turn([[0, -0.115], [0.08, -0.11], [0.12, -0.065], [0.13, 0], [0.12, 0.065], [0.08, 0.11], [0, 0.115]], 14, 'z', true), 0, WY, z)); leg(pipe([[0, 0.40, 0.64], [0, WY, z - 0.11]], 0.026), (x, y, q) => (q - 0.64) / 0.5); } // the axle, the differential, the shaft
    else leg(pipe([[-0.58, WY - 0.03, z + 0.15], [0.58, WY - 0.03, z + 0.15]], 0.014, 0, 6)); // the track rod
    for (const s of S) {
      leg(facing(turn([[0, -0.02], [0.145, -0.02], [0.145, 0], [0.07, 0.005], [0.07, 0.10], [0.055, 0.115], [0, 0.115]], 12, 'x'), s).translate(s * 0.655, WY, z)); for (let k = 0; k < 4; k++) { const a = k * Math.PI * 0.5 + 0.785; leg(bolt(0.012, 0.035, s * 0.655, WY + Math.cos(a) * 0.10, z + Math.sin(a) * 0.10, 'x', s)); } // brake, hub, studs
      if (e < 0) { leg(pipe([[s * 0.31, 0.345, z - 0.20], [s * 0.60, WY - 0.08, z], [s * 0.31, 0.345, z + 0.20]], 0.02, 0.04, 7), arm); leg(pipe([[s * 0.385, 0.60, z - 0.11], [s * 0.60, WY + 0.12, z], [s * 0.385, 0.60, z + 0.11]], 0.016, 0.03, 6), outX(0.385, 0.60)); leg(box(0.05, 0.25, 0.08, s * 0.612, WY + 0.02, z)); } // two arms and the upright
      else { leg(pipe([[s * 0.36, 0.37, 0.66], [s * 0.45, WY - 0.03, z]], 0.024), (x, y, q) => (q - 0.66) / (z - 0.66)); leg(box(0.07, 0.085, 0.10, s * 0.45, WY, z)); }
      const y0 = e < 0 ? 0.375 : WY + 0.05, k = e < 0 ? 0.52 : 1; leg(at(turn([[0, 0], [0.072, 0], [0.072, 0.014], [0.04, 0.028], [0, 0.028]], 12), s * 0.45, y0, z), () => k); // the spring's seat
      leg(pipe([[s * 0.45, y0, z], [s * 0.45, y0 + 0.17, z]], 0.026, 0, 8), () => k); coils.push({ g: coil(0.052, 0.013, y0 + 0.03, 0.72, 4, s * 0.45, z), f: (x, y) => k * (0.72 - y) / (0.69 - y0) }); leg(pipe([[s * 0.45, y0 + 0.15, z], [s * 0.45, 0.74, z]], 0.012, 0, 6), (x, y) => k * (0.74 - y) / (0.59 - y0));
    }
  }
  P.frame.add(legsMesh(legs, M.bumper, 'legs'), legsMesh(coils, M.spring, 'shocks'));

  /* two bucket seats in deck-chair cloth, the wheel and its column */
  const seat = [], lean = (g, x) => g.rotateX(0.13).translate(x, 0.44, 0.468);
  for (const x of [-DX, DX]) {
    seat.push([M.seat, box(0.36, 0.11, 0.42, x, 0.422, 0.235, 0.035), lean(box(0.36, 0.54, 0.08, 0, 0.26, 0, 0.035), x), lean(box(0.22, 0.14, 0.07, 0, 0.645, 0, 0.03), x)],
      [K.cream, ...[-0.075, 0.075].flatMap(k => [box(0.052, 0.116, 0.35, x + k, 0.422, 0.235, 0.003), lean(box(0.052, 0.47, 0.086, k, 0.26, 0, 0.003), x)])],
      [K.dark, box(0.33, 0.04, 0.38, x, 0.352, 0.235), ...S.flatMap(k => [box(0.045, 0.13, 0.40, x + k * 0.178, 0.43, 0.235, 0.02), lean(box(0.045, 0.40, 0.12, k * 0.178, 0.24, -0.025, 0.02), x), lean(at(rod(0.01, 0.12, 6), k * 0.06, 0.55, 0), x)])]);
  }
  P.seat = gather('seat', M, seat, M.seat); P.driverAt = [-DX, 0.49, 0.26];
  P.column = mesh(pipe([[-DX, 0.76, -0.42], [-DX, 0.885, -0.245]], 0.022), M.dark, null, 'column');
  P.steer = mesh(merged([new THREE.TorusGeometry(0.16, 0.018, 6, 24), rod(0.042, 0.03, 12, 'z'), ...[0, Math.PI, 4.71].map(a => pipe([[Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0], [Math.cos(a) * 0.155, Math.sin(a) * 0.155, 0]], 0.012, 0, 6))]), M.dark, null, 'steer'); P.steer.position.set(-DX, 0.90, -0.235); P.steer.rotation.x = -0.75;

  /* the engine: a small straight four with a row of intake trumpets, its radiator in front */
  const en = [[M.engine, box(0.27, 0.30, 0.56, 0, 0.57, -1.20, 0.03), box(0.21, 0.09, 0.46, 0, 0.385, -1.20, 0.03), box(0.24, 0.24, 0.22, 0, 0.53, -0.80, 0.05), box(0.20, 0.06, 0.56, 0, 0.745, -1.20, 0.02)], [K.coral, box(0.15, 0.055, 0.52, 0, 0.80, -1.20, 0.022)],
    [M.chrome, at(rod(0.07, 0.03, 16, 'z'), 0, 0.46, -1.50), at(rod(0.05, 0.03, 14, 'z'), -0.12, 0.66, -1.50), at(rod(0.04, 0.03, 12, 'z'), 0, 0.74, -1.50), at(rod(0.018, 0.03, 8), 0, 0.84, -1.36)],
    [K.black, box(0.78, 0.34, 0.06, 0, 0.60, -1.77, 0.015), box(0.84, 0.04, 0.08, 0, 0.785, -1.77), box(0.84, 0.04, 0.08, 0, 0.42, -1.77), pipe([[0.09, 0.75, -1.45], [0.16, 0.79, -1.62], [0.20, 0.78, -1.75]], 0.024, 0.05), box(0.16, 0.15, 0.20, 0.27, 0.52, -0.80, 0.015), pipe([[0.06, 0.46, -1.515], [0.04, 0.74, -1.515], [-0.15, 0.69, -1.515], [-0.06, 0.41, -1.515]], 0.008, 0.05, 5, true, 3)]];
  for (let i = 0; i < 4; i++) { const z = -1.03 - i * 0.115; en.push([K.black, at(rod(0.013, 0.05, 6), 0.045, 0.835, z)], [M.engine, box(0.05, 0.05, 0.07, 0.15, 0.68, z)], [M.chrome, at(turn([[0.026, 0], [0.026, 0.10], [0.034, 0.135], [0.048, 0.15], [0.026, 0.12]], 10, 'x').rotateY(Math.PI), -0.13, 0.70, z)]); }
  for (let i = 0; i < 8; i++) en.push([M.engine, slab(0.74, 0.008, 0.012, 0, 0.475 + i * 0.036, -1.805)]);
  P.engine = gather('engine', M, en);
  // the blower, up through the hood: a ribbed case on its duct and a hat with its mouth to the wind
  const hoodY = z => 1.03 - 0.085 * Math.max(0, (-0.62 - z) / 1.29) ** 1.35, BZ = -1.13;
  P.blower = gather('blower', M, [[M.chrome, box(0.26, 0.12, 0.34, 0, 0.09, 0, 0.03), ...[-2, -1, 0, 1, 2].map(i => box(0.275, 0.09, 0.022, 0, 0.09, i * 0.06, 0.006)), bend(cbox(0.34, 0.12, 0.34, 0.028), v => { if (v.z > 0) { v.y = -0.06 + (v.y + 0.06) * 0.55; v.x *= 0.8; } }).translate(0, 0.215, -0.02)],
    [K.black, box(0.17, 0.21, 0.26, 0, -0.08, 0, 0.02), box(0.34, 0.036, 0.42, 0, 0.022, 0, 0.012), box(0.29, 0.08, 0.012, 0, 0.215, -0.187, 0.004), at(rod(0.045, 0.05, 12, 'z'), 0, 0.09, 0.185)], [K.coral, ...[-0.09, 0, 0.09].map(x => at(turn([[0.034, 0], [0, 0.006]], 12, 'z').rotateY(Math.PI), x, 0.215, -0.194))]], M.chrome);
  P.blower.position.set(0, hoodY(BZ) + 0.02, BZ);
  // the exhaust: down behind the engine, flat under the floor, over the axle to a box under the float and out in the middle of the tail
  P.exhaust = gather('exhaust', M, [[M.chrome, ...S.map(s => pipe([[s * 0.13, 0.62, -1.18], [s * 0.21, 0.54, -1.12], [s * 0.19, 0.262, -0.86], [s * 0.19, 0.262, 0.70], [s * 0.21, 0.535, 1.08], [s * 0.21, 0.535, 1.36], [s * 0.16, 0.365, 1.58]], 0.024, 0.09, 8, false, 2)), at(turn([[0, -0.30], [0.06, -0.30], [0.075, -0.285], [0.075, 0.285], [0.06, 0.30], [0, 0.30]], 14, 'x').scale(1, 0.8, 1.2), 0, 0.355, 1.66),
    ...S.map(s => at(turn([[0.034, -0.16], [0.034, 0.10], [0.05, 0.115], [0.05, 0.24], [0.042, 0.245], [0.042, 0.10]], 14, 'z'), s * 0.10, 0.36, 1.82))], [K.black, ...S.map(s => disc(0.043, s * 0.10, 0.36, 2.0, 1, 14))]], M.chrome);

  /* nitro: three short bottles side by side on the deck, necks to the rear */
  const BY = DECK + 0.018 + 0.074;
  P.bottles = [-0.33, -0.165, -0.495].map((x, i) => { const g = gather('bottle' + i, M, [[M.nitro, turn([[0, -0.27], [0.05, -0.265], [0.07, -0.235], [0.074, -0.20], [0.074, 0.15], [0.066, 0.20], [0.042, 0.235], [0.022, 0.245]], 16, 'z', true)],
    [M.chrome, at(turn([[0.024, 0], [0.024, 0.035], [0.014, 0.04], [0.014, 0.065], [0, 0.065]], 10, 'z'), 0, 0, 0.24), at(rod(0.032, 0.014, 8, 'z'), 0, 0, 0.295), band(0.077, 0.026, 'z', 0, 0, -0.13), band(0.077, 0.026, 'z', 0, 0, 0.08)], [K.wood, ...[-0.13, 0.08].map(z => box(0.15, 0.075, 0.04, 0, -0.082, z, 0.008))]], M.nitro); g.position.set(x, BY, 1.58); return g; });

  /* the wing: a surfboard, fins up, held out over the raked window from the hoop's top bar */
  const tilt = g => g.rotateX(0.11).translate(0, 0.17, 0.36);
  const plan = [[-0.80, 0.10], [-0.79, 0.125], [-0.74, 0.15], [-0.60, 0.172], [-0.35, 0.188], [0, 0.195], [0.30, 0.182], [0.52, 0.150], [0.68, 0.105], [0.78, 0.058], [0.825, 0.020], [0.832, 0.006]], rise = x => 0.10 * Math.max(0, x - 0.15) ** 2 + 0.03 * Math.max(0, -x - 0.3) ** 2;
  const board = (x0, x1, dy, t, k = 1) => { const at = x => { const i = Math.max(1, plan.findIndex(p => p[0] >= x)), a = plan[i - 1], b = plan[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }; const xs = [x0, ...plan.map(p => p[0]).filter(x => x > x0 + 0.004 && x < x1 - 0.004), x1];
    return loft(xs.map(x => [-1, -0.9, -0.5, 0, 0.5, 0.9, 1].map(c => [x, rise(x) + 0.022 + dy - 0.012 * c * c - (Math.abs(c) === 1 ? 0.008 : 0), c * at(x) * k])), t, false, [0, 1, 0]); };
  P.wing = gather('wing', M, [[M.dark, tilt(board(-0.80, 0.832, 0, 0.036))], [K.coral, tilt(board(0.445, 0.545, 0.003, 0.042, 1.006)), ...[[-0.60, 0, 0.13], [-0.52, -0.10, 0.10], [-0.52, 0.10, 0.10]].map(([x, z, h]) => tilt(bend(cbox(h * 1.0, h, 0.014, 0.005), v => { const k = v.y / h + 0.5; v.x = v.x * (1 - 0.62 * k) - 0.05 * k * k; }).translate(x, 0.015 + h / 2, z)))], [K.cream, tilt(board(0.57, 0.60, 0.003, 0.042, 1.006)), tilt(board(0.39, 0.42, 0.003, 0.042, 1.006))],
    [K.blue, ...S.flatMap(s => [pipe([[s * 0.40, 0, 0], [s * 0.40, 0.125, 0.10], [s * 0.36, 0.158, 0.26]], 0.02, 0.06), pipe([[s * 0.40, 0, 0.01], [s * 0.36, 0.135, 0.44]], 0.015, 0, 6)])], [K.dark, ...S.flatMap(s => [tilt(box(0.05, 0.022, 0.30, s * 0.36, -0.024, 0, 0.007)), at(turn([[0.029, -0.03], [0.04, -0.03], [0.04, 0.03], [0.029, 0.03]], 12, 'x'), s * 0.40, 0, 0)])],
    [K.rope, ...S.map(s => tilt(loft([-0.02, 0.02].map(d => [[-0.195, -0.032], [-0.195, 0.018], [0, 0.034], [0.195, 0.018], [0.195, -0.032], [0, -0.040], [-0.195, -0.032]].map(([z, y]) => [s * 0.36 + d, y + rise(s * 0.36), z])), 0.008, true)))]], M.dark);
  P.wing.position.set(0, CY, 0.70);

  /* the body */
  const bodyX = y => y <= BELT ? 0.765 : 0.765 - 0.06 * (y - BELT) / 0.405;
  // a boxed arch: the box's own line over a front wheel, front to back, and the opening in its flat side; the rear one is its mirror
  const boxed = S.map(e => rounded([[-1.93, 0.50], [-1.93, 0.93], [-1.80, e < 0 ? 1.075 : 1.114], [-0.79, e < 0 ? 1.144 : 1.114], [-0.645, 0.96], [-0.605, 0.36]], 0.05, true, 2)), mouth = boxed[0].map((_, i) => { const n = 13, a = 0.235 + (Math.PI - 0.235) * i / n, r = 0.602 + 0.036 * Math.sin(2 * a) ** 2; return [-1.25 - Math.cos(a) * r, 0.36 + Math.sin(a) * r]; }); // (a little square at its shoulders)
  const arch = (s, e, x0) => loft([[x0, 0], [0.80, 0], [0.955, 0], [0.988, 0.03], [1.006, 0.10], [1.010, 0.20], [1.010, 0.86], [1.018, 0.92], [1.018, 1.0], [1.0, 1.03]].map(([x, k]) => boxed[e < 0 ? 0 : 1].map((p, i) => [s * x, p[1] + (mouth[i][1] - p[1]) * k, -e * (p[0] + (mouth[i][0] - p[0]) * k)])), 0.018, s * e > 0);
  const ribbon = (rows, flip) => { const n = rows[0].length, idx = []; for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = b + n, d = a + n; idx.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])); } return geoOf(rows.flat(2), null, idx); };
  const stripe = (s, e, x0, x1) => ribbon([x0, x1].map(x => boxed[e < 0 ? 0 : 1].slice(3, 12).map(([z, y], i, l) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], k = 0.003 / Math.hypot(b[0] - a[0], b[1] - a[1]); return [s * x, y + (b[0] - a[0]) * k, -e * (z - (b[1] - a[1]) * k)]; })), s * e > 0);
  const livery = (s, e) => [[K.coral, stripe(s, e, 0.852, 0.905)], [K.cream, stripe(s, e, 0.822, 0.840), stripe(s, e, 0.917, 0.935)]];
  const rivets = (s, e) => [[-1.895, 0.80], [-1.72, 1.01], [-1.41, 1.02], [-1.10, 1.02], [-0.80, 1.01], [-0.645, 0.76]].map(([z, y]) => bolt(0.011, 0.008, s * 1.004, y, -e * z, 'x', s));
  const flap = (s, z) => { const f = box(0.31, 0.27, 0.014, 0, -0.135, 0, 0.005).rotateX(-0.07).translate(s * 0.815, 0.53, z); return f; };
  // hood: a sheet with its sides folded down and a raised middle, louvres, leather straps over its front edge
  const sec = rounded([[-0.552, -0.10], [-0.552, 0], [-0.28, 0.006, 0], [0, 0.012, 0], [0.28, 0.006, 0], [0.552, 0], [0.552, -0.10]], 0.04, true), hz = [-1.915, -1.90, -1.70, -1.45, -1.2, -0.95, -0.63, -0.602];
  const hood = gather('hood', M, [[M.paint, loft(hz.map(z => sec.map(([x, y]) => [x, hoodY(z) + y, z])), 0.022, true), loft([-1.74, -1.70, -1.45, -1.2, -0.95, -0.80, -0.76].map((z, i) => [[-0.30, 0], [-0.265, 0.034], [0, 0.042], [0.265, 0.034], [0.30, 0]].map(([x, y]) => [x * (0.86 - 0.12 * (z + 0.76)) , hoodY(z) + (i % 6 ? y : 0), z])), 0.03, true)],
    [K.black, ...S.flatMap(s => [0, 1, 2, 3].map(i => box(0.13, 0.014, 0.022, s * 0.42, hoodY(-0.86 - i * 0.055) + 0.008, -0.86 - i * 0.055, 0.004))), box(1.40, 0.022, 0.045, 0, 1.032, -0.592, 0.006)], [K.hide, ...S.map(s => loft([-0.018, 0.018].map(d => [[-1.66, 0.014], [-1.80, 0.016], [-1.90, 0.013], [-1.936, -0.012], [-1.94, -0.12]].map(([z, y]) => [s * 0.43 + d, hoodY(z) + y, z])), 0.01, true))], [K.steel, ...S.map(s => box(0.05, 0.012, 0.04, s * 0.43, hoodY(-1.76) + 0.02, -1.76, 0.004))]], M.paint);
  // grille: a frame round slats, and before it a bar with four big round lamps
  const GZ = -1.912, LX = [-0.405, -0.135, 0.135, 0.405], LY = 0.825, bowl = (r, d) => facing(turn([[0, -d], [r * 0.45, -d], [r * 0.85, -d * 0.45], [r, 0], [r, 0.02], [r * 0.9, 0.028], [r * 0.9, 0.006]], 14, 'z'), -1), glassOf = r => facing(turn([[r, 0], [r * 0.6, 0.014], [0, 0.02]], 16, 'z', true), -1), dim = r => facing(turn([[r, 0], [0, 0]], 16, 'z'), -1);
  const grille = gather('grille', M, [[M.paint, sheet(cut([[-0.55, 0.50, 0.05], [0.55, 0.50, 0.05], [0.55, 0.925, 0.02], [-0.55, 0.925, 0.02]], 0.05), [cut([[-0.46, 0.565], [0.46, 0.565], [0.46, 0.85], [-0.46, 0.85]], 0.05)], (x, y) => [x, y, GZ], [0, 0, -1], 0.03, 0.01, 0.13), ...[0, 1, 2, 3, 4].map(i => box(0.94, 0.018, 0.03, 0, 0.605 + i * 0.052, GZ + 0.02, 0.006))],
    [K.black, slab(0.96, 0.32, 0.012, 0, 0.705, GZ + 0.05), pipe([[-0.52, 0.705, -1.90], [-0.50, 0.705, -1.985], [0.50, 0.705, -1.985], [0.52, 0.705, -1.90]], 0.016, 0.04, 6), ...LX.flatMap(x => [box(0.03, 0.06, 0.03, x, 0.725, -1.985, 0.006), at(dim(0.10), x, LY, -2.012)])], [K.cream, ...LX.map(x => at(bowl(0.115, 0.085), x, LY, -1.998))]], M.paint);
  // front wings: the boxed arch, the wall between it and the hood, the scuttle beside the windscreen, a lamp taped up against stones in the arch's front, a mud flap
  const HL = [0.785, 0.765], tape = (s, k) => box(0.028, 0.176, 0.006, 0, 0, 0, 0.002).rotateZ(k * 0.785).translate(s * HL[0], HL[1], -1.957 - k * 0.0015), fenders = S.map(s => gather(s < 0 ? 'fenderL' : 'fenderR', M, [[M.paint, arch(s, -1, 0.555), sheet(rounded([[-1.90, 0.86], [-1.60, 0.90], [-0.66, 0.92], [-0.66, 1.0], [-0.79, 1.13], [-1.80, 1.06], [-1.92, 0.94]], 0.02), [], (z, y) => [s * 0.553, y, z], [-s, 0, 0], 0.015, 0.005, 0.3), box(0.215, 0.15, 0.08, s * 0.6575, 0.963, -0.622, 0.02), ...rivets(s, -1), at(facing(turn([[0.112, -0.01], [0.112, 0.022], [0.10, 0.034], [0.088, 0.034], [0.088, 0.006]], 16, 'z'), -1), s * HL[0], HL[1], -1.93)],
    [K.ochre, at(glassOf(0.089), s * HL[0], HL[1], -1.938)], [K.black, tape(s, 1), tape(s, -1)], [K.coral, flap(s, -0.618)], ...livery(s, -1), [K.black, ...[0, 1, 2, 3].map(i => slab(0.15, 0.008, 0.024, s * 0.70, 1.1395 - i * 0.0036, -0.86 - i * 0.052))]], M.paint));
  // doors: one pressing with the window cut out, a cream disc on it, hinges, a handle, a round mirror
  const skin = (s, outline, hole) => sheet(outline, [hole], (z, y) => [s * bodyX(y), y, z], [s, 0, 0], 0.03, 0.009, 0.15);
  const doorOut = rounded([[-0.553, 0.365], [0.566, 0.365], [0.622, BELT, 0], [0.668, 1.372], [-0.215, 1.372], [-0.553, BELT, 0.02]], 0.035), doorWin = cut([[-0.465, 1.045], [0.578, 1.045], [0.608, 1.32], [-0.215, 1.32]], 0.045);
  const doors = S.map(s => gather(s < 0 ? 'doorL' : 'doorR', M, [[M.paint, skin(s, doorOut, doorWin), box(0.03, 0.05, 1.08, s * 0.772, 0.945, 0.015, 0.012), box(0.026, 0.07, 1.06, s * 0.77, 0.42, 0.005, 0.01), at(turn([[0, -0.035], [0.045, -0.028], [0.07, -0.006], [0.074, 0.012], [0.066, 0.014]], 14, 'z', true), s * 0.90, 1.125, -0.40)], [K.steel, at(disc(0.066, 0, 0, 0, 1, 14), s * 0.90, 1.125, -0.387)],
    [K.cream, facing(turn([[0.185, 0], [0.18, 0.006], [0, 0.006]], 24, 'x'), s).translate(s * 0.766, 0.665, 0.02)], [K.coral, box(0.004, 0.05, 1.04, s * 0.767, 0.885, 0.018, 0.001), facing(turn([[0.155, 0.008], [0.135, 0.008]], 24, 'x'), s).translate(s * 0.766, 0.665, 0.02)],
    [K.black, ...[0.55, 0.82].map(y => box(0.02, 0.05, 0.10, s * 0.772, y, -0.505, 0.008)), box(0.028, 0.03, 0.13, s * 0.778, 0.86, 0.475, 0.01), pipe([[s * 0.755, 1.025, -0.44], [s * 0.83, 1.05, -0.43], [s * 0.90, 1.10, -0.41]], 0.009, 0.04, 6)]], M.paint));
  // rear sides: the boxed arch, the broad pillar beside the raked window with its louvres, the floor behind the seats, tail lamps, a mud flap
  const TL = [0.705, 0.888], stay = y => (1.405 - y) / 0.305, zt = y => 0.71 + 0.59 * stay(y); // (how far down the cage's bar beside the window a height is, and where the bar is there)
  const beds = S.map(s => gather(s < 0 ? 'bedL' : 'bedR', M, [[M.paint, arch(s, 1, 0.607), sheet(rounded([[0.692, 0.985], [0.79, 1.102, 0], [zt(1.102) + 0.008, 1.102, 0], [zt(1.372) + 0.008, 1.372, 0], [0.735, 1.372]], 0.01), [], (z, y) => [s * bodyX(y), y, z], [s, 0, 0], 0.03, 0.009, 0.13),
      loft([1.372, 1.28, 1.19, 1.102].map(y => [[bodyX(y) - 0.001, 0, 0.008], [bodyX(y) - 0.012, 0.007, 0.012], [0.705 - 0.117 * stay(y), 0.011, 0.006]].map(([x, u, d]) => [s * x, y + u, zt(y) + d])), 0.02, s < 0), ...rivets(s, 1),
      ...TL.map(x => at(turn([[0.092, -0.01], [0.092, 0.022], [0.083, 0.032], [0.074, 0.032], [0.074, 0.006]], 16, 'z'), s * x, 0.79, 1.93))],
    [K.dark, slab(0.585, 0.016, 0.62, s * 0.2925, 1.04, 1.0), slab(0.585, 0.70, 0.016, s * 0.2925, 0.69, 0.70)], [K.black, ...TL.map(x => disc(0.076, s * x, 0.79, 1.938, 1, 16)), ...[0, 1, 2].map(i => box(0.012, 0.024, 0.30 - i * 0.075, 0, 0, 0, 0.004).rotateZ(s * 0.147).translate(s * (bodyX(1.14 + i * 0.055) + 0.001), 1.14 + i * 0.055, 0.945 - i * 0.035))], [K.coral, flap(s, 1.905)], ...livery(s, 1), [K.black, ...[0, 1, 2, 3].map(i => slab(0.13, 0.008, 0.024, s * 0.72, 1.1155, 1.47 + i * 0.052))]], M.paint));
  // tailgate: the raked window's frame, the lid and the flat tail in one, a shovel across the tail; on the lid the spare wheel, propped up on a block, under a rope
  const rake = (x, t) => [x, 1.402 - 0.29 * t, 0.762 + 0.565 * t], RN = [0, 0.565, 0.29], wg = P.wheelGeo = rallyWheel(T), lay = 0.36, SX = 0.262, SY = 1.247, SZ = 1.575, spare = g => g.clone().scale(0.63, 0.68, 0.68).rotateZ(-Math.PI / 2).rotateX(lay).translate(SX, SY, SZ), onIt = (x, u, w) => [SX + x, SY + u * Math.cos(lay) - w * Math.sin(lay), SZ + u * Math.sin(lay) + w * Math.cos(lay)]; // (a point by the spare: across, out of its face, back along it)
  const rearWin = cut([[-0.60, 0.10], [0.60, 0.10], [0.505, 0.90], [-0.505, 0.90]], 0.06);
  const gate = gather('tailgate', M, [[M.paint, sheet(cut([[-0.604, 0.50], [0.604, 0.50], [0.604, 1.05, 0.03], [-0.604, 1.05, 0.03]], 0.05), [], (x, y) => [x, y, 1.925], [0, 0, 1], 0.03, 0.009, 0.14), sheet([[-0.56, 1.30], [0.56, 1.30], [0.56, 1.92], [-0.56, 1.92]], [], (x, z) => [x, DECK, z], [0, 1, 0], 0.02, 0.006, 0.16), sheet([[-0.675, 0], [0.675, 0], [0.562, 1], [-0.562, 1]], [rearWin], rake, RN, 0.018, 0.006, 0.16), box(1.10, 0.03, 0.03, 0, 1.03, 1.93, 0.01)],
    [K.black, sheet(cut([[-0.53, 0.60], [0.53, 0.60], [0.53, 0.94], [-0.53, 0.94]], 0.05), [], (x, y) => [x, y, 1.932], [0, 0, 1], 0.012, 0.004, 0.6), ...S.map(s => box(0.05, 0.05, 0.05, s * 0.28 + 0.06, 0.785, 1.945, 0.01))], [K.wood, at(rod(0.019, 0.68, 8, 'x'), 0.10, 0.785, 1.968), at(rod(0.019, 0.15, 8), 0.45, 0.785, 1.968)], [0x8b949d, bend(cbox(0.30, 0.26, 0.016, 0.006), v => { v.z -= v.y * v.y * 1.6; if (v.x < 0) v.y *= 0.70; }).translate(-0.355, 0.785, 1.986), at(rod(0.023, 0.13, 8, 'x'), -0.19, 0.785, 1.972)],
    [K.rubber, spare(wg.tire)], [K.cream, spare(wg.spokes)], [K.iron, spare(wg.rim)], [K.drift, box(0.36, 0.17, 0.06, SX, DECK + 0.075, 1.375, 0.012)], [K.rope, ...S.map(k => pipe([onIt(k * 0.15, -0.215, -0.258), onIt(k * 0.15, 0.108, -0.258), onIt(-k * 0.15, 0.108, 0.258), onIt(-k * 0.15, -0.08, 0.258)], 0.011, 0.03, 6, false, 2)), ...S.map(s => at(turn([[0.020, -0.02], [0.030, -0.01], [0.030, 0.01], [0.020, 0.02]], 8, 'x'), s * 0.28 + 0.06, 0.785, 1.968))]], M.paint);
  // roof: open over the seats, a scoop behind the opening, over the passenger's seat
  const RY = 1.385, AX = 0.27, ry = x => RY + 0.012 * (1 - (x / 0.70) ** 2), roof = gather('roof', M, [[M.paint, sheet(rounded([[-0.70, -0.245], [0.70, -0.245], [0.70, 0.76], [-0.70, 0.76]], 0.03), [rounded([[-0.665, -0.17], [0.665, -0.17], [0.665, 0.41], [-0.665, 0.41]], 0.03)], (x, z) => [x, ry(x), z], [0, 1, 0], 0.024, 0.008, 0.17),
      loft([[-0.27, 0], [-0.262, 0.6], [-0.235, 0.97], [0, 1.08], [0.235, 0.97], [0.262, 0.6], [0.27, 0]].map(([x, k]) => [0.425, 0.44, 0.52, 0.60, 0.67].map((z, i) => [AX + 0.82 * x * (1 - 0.10 * i / 4), ry(AX) - 0.004 + k * [0.115, 0.115, 0.095, 0.06, 0.028][i], z])), 0.014, false)],
    [K.black, pipe([[-0.668, RY + 0.008, -0.173], [0.668, RY + 0.008, -0.173], [0.668, RY + 0.008, 0.413], [-0.668, RY + 0.008, 0.413]], 0.012, 0.03, 6, true), box(0.41, 0.10, 0.012, AX, RY + 0.055, 0.47, 0.004)], [K.rope, ...S.flatMap(s => [-0.05, 0.56].map(z => at(turn([[0.033, -0.035], [0.042, -0.022], [0.042, 0.022], [0.033, 0.035]], 10, 'z'), s * 0.705, CY, z)))]], M.paint);
  for (const o of [...fenders, ...beds]) o.children.find(m => m.material === M.kit).userData.soft = 0.33; // the mud flaps below this height: no part of the car's hard outline (hullOf)
  P.panels = [['hood', 0.8, hood], ['grille', 0.8, grille], ['fenderL', 0.85, fenders[0]], ['fenderR', 0.85, fenders[1]], ['doorL', 0.85, doors[0]], ['doorR', 0.85, doors[1]], ['roof', 0.9, roof], ['bedL', 0.85, beds[0]], ['bedR', 0.85, beds[1]], ['tailgate', 0.85, gate]];
  P.lights = [mesh(merged(LX.map(x => at(glassOf(0.104), x, LY, -2.018))), M.light, grille), ...S.map((s, i) => mesh(merged(TL.map(x => at(turn([[0.075, 0], [0.05, 0.014], [0, 0.02]], 16, 'z', true), s * x, 0.79, 1.945))), M.tail, beds[i]))];

  /* glass: the windscreen and the raked window between the cage's bars, panes in the sides */
  const sides = S.map(s => mesh(pane(grow(doorWin), (z, y) => [s * (bodyX(y) - 0.012), y, z], [s, 0, 0]), M.glass, null, s < 0 ? 'glassL' : 'glassR'));
  const front = mesh(pane(rounded([[-0.722, 0], [0.722, 0], [0.678, 1], [-0.678, 1]], 0.03), (x, t) => [x, 1.03 + 0.358 * t, -0.563 + 0.313 * t], [0, 0.313, -0.358]), M.glass, null, 'glassF');
  const rear = mesh(pane(grow(rearWin), (x, t) => { const p = rake(x, t); return [x, p[1] - 0.005, p[2] - 0.003]; }, RN), M.glass, null, 'glassB');
  P.glass = [['glassF', front], ['glassL', sides[0]], ['glassR', sides[1]], ['glassB', rear]]; for (const [, g] of P.glass) g.castShadow = false;

  /* bumpers: in front a beam over a skid plate with slots, behind a beam with an eye for a rope either side of the pipes */
  P.bumperF = gather('bumperF', M, [[M.bumper, box(1.84, 0.10, 0.09, 0, 0.475, -1.985, 0.02), ...S.flatMap(s => [box(0.08, 0.08, 0.14, s * 0.31, 0.42, -1.90, 0.012), pipe([[s * 0.52, 0.51, -1.99], [s * 0.50, 0.60, -2.06], [s * 0.30, 0.635, -2.075]], 0.018, 0.06, 7)]), pipe([[-0.31, 0.635, -2.075], [0.31, 0.635, -2.075]], 0.018), loft([[0.44, -2.03], [0.40, -2.02], [0.30, -1.90], [0.268, -1.76], [0.265, -1.68]].map(([y, z], i) => [-0.50, -0.25, 0, 0.25, 0.50].map(x => [x * (1 - 0.09 * i), y, z])), 0.014, false)],
    [K.black, ...[-2, -1, 0, 1, 2].map(i => slab(0.05, 0.10, 0.006, 0, 0, 0).rotateX(-0.876 + 0.0).translate(i * 0.15, 0.345, -1.963))], [K.red, ...S.map(s => at(new THREE.TorusGeometry(0.034, 0.011, 4, 10), s * 0.70, 0.455, -2.03))]], M.bumper);
  P.bumperR = gather('bumperR', M, [[M.bumper, ...S.map(s => box(0.76, 0.10, 0.09, s * 0.56, 0.56, 1.985, 0.02)), box(0.42, 0.06, 0.07, 0, 0.575, 1.985, 0.015), ...S.map(s => box(0.08, 0.12, 0.13, s * 0.31, 0.47, 1.91, 0.012))], [K.red, ...S.map(s => at(new THREE.TorusGeometry(0.036, 0.011, 4, 10), s * 0.40, 0.535, 2.04))]], M.bumper);
  P.flameAt = [[-0.10, 0.36, 2.07], [0.10, 0.36, 2.07]]; P.rearZ = 2.1;
  return P;
}
// its wheel, turned about x with its face to -x: a chunky gravel tire, and ten open cream spokes in a rim (the tire and the
// rim take the tire level's material, the spokes stay cream)
function rallyWheel(T) {
  const R = T.wheels[0].r, h = T.tireW / 2, N = 15, rb = R - 0.02, faces = (g, a, b) => { g.setIndex(Array.from(g.index.array).filter((_, i) => i < a || i >= b)); return g; };
  const half = [[rb, 0.70], [0.385, 0.95], [0.345, 1], [0.295, 0.97], [0.262, 0.84]], tire = [turn([...half.map(([r, k]) => [r, -k * h]).reverse(), ...half.map(([r, k]) => [r, k * h])], 30, 'y', true)];
  const block = (lr, ly, lt, r, y, a, yaw = 0) => faces(new THREE.BoxGeometry(lr, ly, lt), 6, 12).rotateX(yaw).translate(r, y, 0).rotateY(a); // a tread block without the side that sits in the tire
  for (let i = 0; i < N; i++) for (const s of [-1, 1]) { const da = Math.PI / N, a = i * 2 * da + (s > 0 ? da : 0);
    tire.push(block(0.042, h * 0.46, 0.085, R - 0.018, s * h * 0.72, a, s * 0.12), ...(s < 0 ? [block(0.05, 0.022, 0.05, 0.362, s * h * 0.97, a)] : []), block(0.038, h * 0.42, 0.055, R - 0.019, s * h * 0.22, a - s * 0.1, -s * 0.5)); }
  const rim = [turn([[0.264, 0.84], [0.238, 0.80], [0.238, -0.80], [0.246, -0.95], [0.272, -0.985], [0.276, -0.90]].map(([r, k]) => [r, k * h]), 24), turn([[0, -0.76], [0.034, -0.76], [0.042, -0.70], [0.042, -0.5]].map(([r, k]) => [r, k * h]), 12)];
  for (let i = 0; i < 5; i++) rim.push(bolt(0.010, 0.014, 0.062, -h * 0.60, 0, 'y', -1).rotateY(i * Math.PI * 0.4 + 0.3));
  const spokes = [turn([[0, -0.60], [0.078, -0.60], [0.09, -0.52], [0.09, -0.30], [0, -0.30]].map(([r, k]) => [r, k * h]), 16), turn([[0.239, -0.50], [0.216, -0.50], [0.216, -0.70], [0.222, -0.78], [0.239, -0.78], [0.239, -0.50]].map(([r, k]) => [r, k * h]), 24)];
  for (let i = 0; i < 10; i++) spokes.push(bend(faces(new THREE.BoxGeometry(0.155, 0.032, 0.046), 0, 12), v => { const k = v.x / 0.155 + 0.5; v.z *= 1 - 0.35 * k; v.y -= 0.018 * k; }).translate(0.148, -h * 0.44, 0).rotateY(i * Math.PI / 5));
  return { tire: along(merged(tire), 'x'), rim: along(merged(rim), 'x'), spokes: along(merged(spokes), 'x') };
}

/* ---- the sports car (the night city): a wedge with its nose near the road, the engine behind the seats, round arches standing up
   over the wheels; a space frame of thin plum tubes in yellow clamps; and what the inventor found in the streets: traffic lights
   for pop-up lamps, a shop's shutter over the engine, a vending machine for a tail, road signs for a wing, a beer keg for a tank ---- */
const SPORTS = { ...KIT, plum: 0x7d2f72, sun: 0xf2b11c, hot: 0xd9266f, ice: 0x22aec8, sign: 0x1d5cb0, white: 0xeef0f4, amber: 0xf0861c, green: 0x3f9b57, teal: 0x1c7f86 };
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
function sportsPieces(T, M) {
  const P = {}, S = [-1, 1], K = SPORTS, ZA = T.wheels[2].z, WY = T.wheels[0].y, CY = 1.327, DX = 0.20, DECK = 1.012, EZ = 1.16; // CY: the cage's roof bars; DX: a seat's middle; DECK: the lid at the tail; EZ: the engine's middle
  kitMats(M, K.teal, 0x4b525c); M.spokes = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.15 }); M.glass.color.setHex(0x2f4a63); M.glass.opacity = 0.5;
  M.neon = new THREE.MeshBasicMaterial({ vertexColors: true }); M.neon.color.setScalar(1.7); // (brighter than the light that falls on it: it glows by night)
  const V = p => new V3(...p), shell = (rows, t, n) => { const j = (rows.length - 1) >> 1, i = (rows[0].length - 1) >> 1, a = V(rows[j][i]); return loft(rows, t, V(rows[j][i + 1]).sub(a).cross(V(rows[j + 1][i]).sub(a)).dot(V(n)) < 0); }; // a bent sheet whose outer face looks towards n
  const neon = (parent, ...list) => { const m = mesh(painted(list), M.neon, parent, 'neon'); m.castShadow = false; return m; };

  /* the frame: rails, floor and bulkhead; one tube a side from the sill over the roof down to the tail; the braced sides beside the seats */
  const fr = [], F = (c, ...g) => { for (const q of g.flat()) fr.push([q, c]); }, clip = (x, y, z, r = 0.024) => at(turn([[r, -0.028], [r + 0.007, -0.022], [r + 0.007, 0.022], [r, 0.028]], 8, 'z'), x, y, z);
  const gusset = (p, u, v) => { const n = V(u).cross(V(v)).normalize(); return sheet([[0, 0], [0.13, 0], [0.13, 0.025], [0.025, 0.13], [0, 0.13]], [], (a, b) => p.map((k, i) => k + u[i] * a + v[i] * b + n.getComponent(i) * 0.005), n.toArray(), 0.01, 0.002, 1); }; // a plate in a corner of the tubes
  for (const s of S) {
    F(K.dark, box(0.07, 0.09, 3.62, s * 0.31, 0.27, 0.10, 0.014));
    F(K.plum, pipe([[s * 0.76, 0.285, -0.55], [s * 0.775, 0.86, -0.645], [s * 0.665, CY, -0.09], [s * 0.665, CY, 0.76], [s * 0.585, 1.012, 1.52], [s * 0.575, 0.99, 1.97], [s * 0.50, 0.84, 1.99], [s * 0.31, 0.32, 1.88]], 0.024, 0.08));
    F(K.plum, pipe([[s * 0.665, CY, 0.75], [s * 0.775, 0.86, 0.70], [s * 0.76, 0.285, 0.66]], 0.024, 0.06), pipe([[s * 0.655, 1.30, 0.755], [-s * 0.765, 0.38, 0.672]], 0.017, 0, 7)); // the hoop behind the seats and its cross
    F(K.plum, pipe([[s * 0.66, 0.285, -0.55], [s * 0.865, 0.275, -0.42], [s * 0.865, 0.275, 0.52], [s * 0.66, 0.285, 0.66]], 0.026, 0.08), pipe([[s * 0.775, 0.66, -0.615], [s * 0.872, 0.63, -0.42], [s * 0.872, 0.63, 0.06], [s * 0.775, 0.65, 0.685]], 0.022, 0.08, 7), pipe([[s * 0.868, 0.275, -0.40], [s * 0.871, 0.63, -0.10], [s * 0.862, 0.275, 0.16], [s * 0.822, 0.64, 0.38]], 0.015, 0.02, 6, false, 1)); // the sill, the bar over it and the braces between
    F(K.plum, pipe([[s * 0.62, 0.81, -0.64], [s * 0.50, 0.77, -0.86], [s * 0.40, 0.70, -1.10], [s * 0.39, 0.60, -1.66], [s * 0.37, 0.46, -1.91], [s * 0.34, 0.36, -1.89], [s * 0.31, 0.28, -1.68]], 0.022, 0.10, 7)); // what the nose bolts to
    for (const e of S) { const z = e * ZA, y = e < 0 ? 0.655 : 0.78; // a hoop over each spring, with the spring's cup
      F(K.plum, pipe([[s * 0.31, 0.31, z - 0.17], [s * 0.41, y, z - 0.05], [s * 0.41, y, z + 0.05], [s * 0.31, 0.31, z + 0.17]], 0.02, 0.08, 6, false, 2)); F(K.sun, at(turn([[0, -0.02], [0.07, -0.02], [0.07, 0.01], [0.04, 0.025], [0, 0.025]], 12), s * 0.41, y - 0.045, z)); }
    for (const x of [0.13, 0.36, 0.58]) F(K.iron, slab(0.03, 0.012, 1.14, s * x, 0.241, 0.06)); // ribs pressed into the floor
    F(K.dark, box(0.34, 0.03, 0.05, s * DX, 0.255, 0.18), box(0.34, 0.03, 0.05, s * DX, 0.255, 0.46)); // the seats' rails
    F(K.sun, clip(s * 0.665, CY, -0.02), clip(s * 0.665, CY, 0.66), clip(s * 0.579, 1.0, 1.62), clip(s * 0.865, 0.275, -0.30), clip(s * 0.865, 0.275, 0.40), clip(s * 0.872, 0.63, -0.30, 0.021), clip(s * 0.872, 0.63, 0.02, 0.021), clip(s * 0.395, 0.65, -1.38, 0.022),
      gusset([s * 0.65, CY - 0.008, 0.755], [-s, 0, 0], [0, -1, -0.1]), gusset([s * 0.64, CY, -0.075], [-s, 0, 0], [0, 0, 1]), gusset([s * 0.765, 0.845, -0.635], [-s, 0, 0], [0, -1, 0.16]));
  }
  for (const [x, y, z, r] of [[0.665, CY, -0.09, 0.024], [0.665, CY, 0.76, 0.024], [0.775, 0.855, -0.645, 0.02], [0.775, 0.86, 0.70, 0.02], [0.575, 0.99, 1.97, 0.022], [0.76, 0.285, -0.55, 0.024], [0.76, 0.285, 0.66, 0.024], [0.39, 0.60, -1.66, 0.018]]) F(K.plum, pipe([[-x, y, z], [x, y, z]], r));
  F(K.plum, pipe([[-0.578, 0.99, 1.53], [-0.54, 0.955, 1.53], [0.54, 0.955, 1.53], [0.578, 0.99, 1.53]], 0.018, 0.03));
  for (const z of [-1.66, -0.70, 1.86]) F(K.dark, box(0.60, 0.07, 0.08, 0, 0.27, z));
  const flat = (w, a, b, map, n) => sheet(rounded([[-w, a], [w, a], [w, b], [-w, b]], 0.03), [], map, n, 0.02, 0.006, 0.9);
  F(K.dark, flat(0.72, -0.575, 0.72, (x, z) => [x, 0.24, z], [0, 1, 0]), flat(0.72, 0.24, 0.86, (x, y) => [x, y, -0.555 - 0.13 * (y - 0.24)], [0, 0, 1]), box(1.46, 0.02, 0.17, 0, 0.868, -0.545), box(0.09, 0.10, 0.80, 0, 0.29, 0.30, 0.03)); // the floor, the bulkhead before the feet, the shelf over them, the tunnel
  // the dash: the button board of a vending machine, and three dials
  F(K.iron, box(1.38, 0.15, 0.05, 0, 0.782, -0.445, 0.018)); F(K.black, slab(0.54, 0.10, 0.006, 0.30, 0.785, -0.418));
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) F([K.hot, K.sun, K.white, K.ice, K.green, K.amber][(i * 2 + j * 3) % 6], box(0.055, 0.026, 0.016, 0.09 + i * 0.084, 0.763 + j * 0.044, -0.412, 0.005));
  for (const [x, r] of [[-0.35, 0.044], [-0.22, 0.054], [-0.09, 0.044]]) F(K.white, disc(r, x, 0.79, -0.408, 1, 14)), F(K.black, at(turn([[r + 0.014, -0.03], [r + 0.012, 0.008], [r, 0.012], [r, 0]], 14, 'z'), x, 0.79, -0.414)), F(K.hot, slab(0.006, r * 0.8, 0.004, 0, r * 0.3, 0).rotateZ(x * 6 + 0.4).translate(x, 0.79, -0.406));
  // a beer keg for a fuel tank, across the frame in the nose, in two straps
  F(0xb9c0c8, at(turn([[0, -0.255], [0.118, -0.255], [0.128, -0.265], [0.136, -0.25], [0.136, -0.20], [0.150, -0.15], [0.150, 0.15], [0.136, 0.20], [0.136, 0.25], [0.128, 0.265], [0.118, 0.255], [0, 0.255]], 16, 'x'), 0, 0.485, -0.93));
  F(K.sun, ...[-0.10, 0.10].map(x => band(0.152, 0.034, 'x', x, 0.485, -0.93, 16))); F(K.dark, ...[-0.10, 0.10].map(x => box(0.05, 0.06, 0.22, x, 0.325, -0.93, 0.01)), at(rod(0.03, 0.05, 8), 0, 0.645, -0.93));
  P.frame = mesh(painted(fr), M.frame, null, 'frame');

  /* two arms and a spring at every wheel, shafts to the rear ones: they follow the wheels down on the longer springs of the better tires */
  const legs = [], coils = [], leg = (g, f) => legs.push({ g, f }), arm = outX(0.31, 0.615), k = (0.41 - 0.31) / 0.305; // k: how far a spring's foot goes with its wheel
  for (const e of S) {
    const z = e * ZA, top = e < 0 ? 0.62 : 0.745;
    if (e < 0) leg(pipe([[-0.60, WY - 0.03, z + 0.15], [0.60, WY - 0.03, z + 0.15]], 0.014, 0, 6)); // the track rod
    for (const s of S) {
      leg(facing(turn([[0, -0.02], [0.145, -0.02], [0.145, 0], [0.07, 0.005], [0.07, 0.10], [0.055, 0.115], [0, 0.115]], 12, 'x'), s).translate(s * 0.675, WY, z)); for (let i = 0; i < 4; i++) { const a = i * Math.PI * 0.5 + 0.785; leg(bolt(0.012, 0.035, s * 0.675, WY + Math.cos(a) * 0.10, z + Math.sin(a) * 0.10, 'x', s)); } // brake, hub, studs
      leg(pipe([[s * 0.31, 0.285, z - 0.20], [s * 0.615, WY - 0.08, z], [s * 0.31, 0.285, z + 0.20]], 0.02, 0.04, 7), arm); leg(pipe([[s * 0.36, 0.52, z - 0.11], [s * 0.615, WY + 0.12, z], [s * 0.36, 0.52, z + 0.11]], 0.016, 0.03, 6), outX(0.36, 0.615)); leg(box(0.05, 0.25, 0.08, s * 0.632, WY + 0.02, z));
      if (e > 0) { leg(pipe([[s * 0.10, WY + 0.01, z], [s * 0.65, WY, z]], 0.02, 0, 8), outX(0.10, 0.65)); for (const [x, r] of [[0.17, 0.05], [0.575, 0.05]]) leg(at(turn([[0.024, -0.05], [r, -0.04], [r * 0.75, -0.02], [r, 0], [r * 0.75, 0.02], [r, 0.04], [0.024, 0.05]], 8, 'x'), s * x, WY + 0.005, z), outX(0.10, 0.65)); } // a shaft and its rubber boots
      leg(at(turn([[0, 0], [0.066, 0], [0.066, 0.014], [0.036, 0.028], [0, 0.028]], 12), s * 0.41, 0.315, z), () => k); leg(pipe([[s * 0.41, 0.315, z], [s * 0.41, 0.465, z]], 0.025, 0, 8), () => k);
      leg(pipe([[s * 0.41, 0.45, z], [s * 0.41, top, z]], 0.012, 0, 6), (x, y) => k * (top - y) / (top - 0.45)); coils.push({ g: coil(0.048, 0.012, 0.345, top - 0.02, 3.5, s * 0.41, z), f: (x, y) => k * (top - 0.02 - y) / (top - 0.365) });
    }
  }
  P.frame.add(legsMesh(legs, M.bumper, 'legs'), legsMesh(coils, M.spring, 'shocks'));

  /* two low seats out of a bus, the wheel and its column */
  const seat = [], lean = (g, x) => g.rotateX(0.13).translate(x, 0.372, 0.548);
  for (const x of [-DX, DX]) {
    seat.push([M.seat, box(0.36, 0.10, 0.42, x, 0.352, 0.315, 0.035), lean(box(0.35, 0.72, 0.075, 0, 0.35, 0, 0.034), x)],
      [K.sun, lean(box(0.354, 0.05, 0.08, 0, 0.545, 0, 0.004), x), box(0.364, 0.104, 0.05, x, 0.352, 0.16, 0.034)], [K.hot, ...[-0.07, 0.07].map(q => lean(box(0.035, 0.44, 0.081, q, 0.26, 0, 0.003), x))],
      [K.dark, box(0.33, 0.04, 0.38, x, 0.29, 0.315), ...S.flatMap(q => [box(0.042, 0.12, 0.40, x + q * 0.176, 0.36, 0.315, 0.02), lean(box(0.042, 0.42, 0.13, q * 0.176, 0.25, -0.03, 0.02), x)])]);
  }
  P.seat = gather('seat', M, seat, M.seat); P.driverAt = [-DX, 0.420, 0.34];
  P.column = mesh(pipe([[-DX, 0.70, -0.42], [-DX, 0.815, -0.17]], 0.022), M.dark, null, 'column');
  P.steer = mesh(merged([new THREE.TorusGeometry(0.16, 0.018, 6, 24), rod(0.04, 0.03, 12, 'z'), ...[0.35, 2.79, 4.71].map(a => pipe([[Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0], [Math.cos(a) * 0.155, Math.sin(a) * 0.155, 0]], 0.013, 0, 6))]), M.dark, null, 'steer'); P.steer.position.set(-DX, 0.830, -0.155); P.steer.rotation.x = -0.75;

  /* the engine: a small V six behind the seats, its gearbox to the rear, its radiator in the nose */
  const bank = (g, s, d, z = 0) => g.translate(0, d, z).rotateZ(-s * 0.6).translate(s * 0.075, 0.53, EZ), en = [[M.engine, box(0.28, 0.24, 0.52, 0, 0.46, EZ, 0.03), box(0.22, 0.08, 0.44, 0, 0.325, EZ, 0.03), at(turn([[0, -0.20], [0.15, -0.20], [0.155, -0.12], [0.115, 0.0], [0.105, 0.15], [0.06, 0.20], [0, 0.20]], 14, 'z'), 0, 0.42, 1.60), ...S.map(s => bank(cbox(0.17, 0.20, 0.48, 0.025), s, 0.12)), box(0.15, 0.10, 0.42, 0, 0.72, EZ, 0.02)],
    [K.hot, ...S.map(s => bank(cbox(0.145, 0.05, 0.45, 0.02), s, 0.24))], [M.chrome, at(rod(0.07, 0.03, 16, 'z'), 0, 0.40, 0.885), at(rod(0.05, 0.03, 14, 'z'), -0.12, 0.56, 0.885), at(rod(0.04, 0.03, 12, 'z'), 0.11, 0.58, 0.885), ...S.flatMap(s => [-0.15, 0, 0.15].map(z => bank(rod(0.018, 0.03, 8), s, 0.275, z)))],
    [K.black, pipe([[0.06, 0.36, 0.875], [0.14, 0.60, 0.875], [-0.15, 0.59, 0.875], [-0.06, 0.36, 0.875]], 0.008, 0.05, 5, true, 3), box(0.68, 0.17, 0.05, 0, 0.445, -1.78, 0.012), box(0.72, 0.03, 0.07, 0, 0.54, -1.78), box(0.72, 0.03, 0.07, 0, 0.35, -1.78), ...S.map(s => pipe([[s * 0.24, 0.52, -1.76], [s * 0.24, 0.42, -1.60], [s * 0.225, 0.345, -1.40], [s * 0.225, 0.345, -0.70]], 0.02, 0.06, 6))]];
  for (let i = 0; i < 5; i++) en.push([M.engine, slab(0.64, 0.008, 0.012, 0, 0.385 + i * 0.03, -1.81)]);
  P.engine = gather('engine', M, en);
  // the blower, up through the shutter: a ribbed case on the engine, a neck, and a wide hat with its mouth to the wind
  const slope = z => 1.318 - 0.306 * (z - 0.79) / 0.73, BZ = 1.29, BY = slope(BZ);
  P.blower = gather('blower', M, [[M.chrome, box(0.25, 0.13, 0.36, 0, 0.845 - BY, 0, 0.03), ...[-2, -1, 0, 1, 2].map(i => box(0.265, 0.10, 0.022, 0, 0.845 - BY, i * 0.064, 0.006)), bend(cbox(0.38, 0.115, 0.36, 0.026), v => { if (v.z > 0) { v.y = -0.057 + (v.y + 0.057) * 0.5; v.x *= 0.78; } }).translate(0, 0.142, -0.01)],
    [K.black, box(0.18, 0.34, 0.23, 0, -0.07, 0.02, 0.02), box(0.33, 0.076, 0.012, 0, 0.142, -0.187, 0.004)], [K.sun, ...[-0.105, 0, 0.105].map(x => at(turn([[0.034, 0], [0, 0.006]], 12, 'z').rotateY(Math.PI), x, 0.142, -0.194))]], M.chrome);
  P.blower.position.set(0, BY, BZ);
  // the exhaust: from under either bank back to a box across the tail and out through two wide pipes in the middle
  P.exhaust = mesh(merged([...S.flatMap(s => [pipe([[s * 0.24, 0.60, EZ - 0.12], [s * 0.33, 0.50, EZ - 0.06], [s * 0.31, 0.37, 1.40], [s * 0.21, 0.37, 1.66], [s * 0.18, 0.455, 1.84]], 0.024, 0.08, 7, false, 2), pipe([[s * 0.24, 0.60, EZ + 0.12], [s * 0.32, 0.50, EZ + 0.13], [s * 0.305, 0.40, 1.44]], 0.022, 0.06, 6, false, 2)]), at(turn([[0, -0.27], [0.06, -0.27], [0.075, -0.255], [0.075, 0.255], [0.06, 0.27], [0, 0.27]], 14, 'x').scale(1, 0.85, 1.1), 0, 0.46, 1.86),
    ...S.map(s => at(turn([[0.036, -0.14], [0.036, 0.10], [0.056, 0.115], [0.056, 0.27], [0.047, 0.275], [0.047, 0.12], [0, 0.12]], 14, 'z'), s * 0.085, 0.465, 1.90))]), M.chrome, null, 'exhaust');

  /* nitro: three short bottles side by side on the tail's lid, necks to the rear */
  P.bottles = [0, -0.185, 0.185].map((x, i) => { const g = gather('bottle' + i, M, [[M.nitro, turn([[0, -0.25], [0.05, -0.245], [0.07, -0.215], [0.074, -0.18], [0.074, 0.13], [0.066, 0.18], [0.042, 0.215], [0.022, 0.225]], 14, 'z', true)],
    [M.chrome, at(turn([[0.024, 0], [0.024, 0.035], [0.014, 0.04], [0.014, 0.065], [0, 0.065]], 10, 'z'), 0, 0, 0.22), at(rod(0.032, 0.014, 8, 'z'), 0, 0, 0.275), ...[-0.12, 0.08].flatMap(z => [band(0.077, 0.026, 'z', 0, 0, z), box(0.13, 0.05, 0.03, 0, -0.068, z, 0.006)])]], M.nitro); g.position.set(x, DECK + 0.088, 1.74); return g; });

  /* the wing: a long road sign face up on two posts, a round sign standing at either end */
  const tilt = g => g.rotateX(0.10).translate(0, 0.35, -0.02), onSign = (pts, h = 0.003) => tilt(sheet(pts, [], (x, z) => [x, h, z], [0, 1, 0], h, 0.001, 0.6)), endOn = (g, s) => tilt(at(facing(g, s), s * 0.812, -0.02, 0)), chev = (x, s) => [[x, -0.115], [x + 0.07, -0.115], [x + 0.17, 0], [x + 0.07, 0.115], [x, 0.115], [x + 0.10, 0]].map(([a, b]) => [s * a, b]);
  P.wing = gather('wing', M, [[M.dark, tilt(sheet(rounded([[-0.80, -0.16], [0.80, -0.16], [0.80, 0.16], [-0.80, 0.16]], 0.035), [], (x, z) => [x, 0, z], [0, 1, 0], 0.022, 0.005, 0.4)), ...S.map(s => endOn(turn([[0, -0.018], [0.128, -0.018], [0.132, 0], [0, 0.004]], 20, 'x'), s))],
    [K.hot, ...S.flatMap(s => [0.16, 0.34, 0.52].map(x => onSign(chev(x, s)))), ...S.flatMap(s => [endOn(turn([[0.122, 0.004], [0.122, 0.009], [0.088, 0.009]], 20, 'x'), s), endOn(slab(0.004, 0.030, 0.19, 0.008, 0, 0).rotateX(0.785), s)])],
    [K.white, ...S.map(k => tilt(slab(1.50, 0.004, 0.014, 0, 0.001, k * 0.137))), ...S.map(s => endOn(turn([[0.09, 0.006], [0, 0.006]], 20, 'x'), s))],
    [K.iron, ...S.flatMap(s => [pipe([[s * 0.42, 0, 0.02], [s * 0.42, 0.18, 0.02], [s * 0.42, 0.325, -0.015]], 0.02, 0.06), tilt(slab(0.05, 0.02, 0.26, s * 0.42, -0.03, 0))])], [K.sun, ...S.flatMap(s => [box(0.10, 0.022, 0.12, s * 0.42, 0.006, 0.02, 0.006), at(turn([[0.02, -0.02], [0.03, -0.015], [0.03, 0.015], [0.02, 0.02]], 10), s * 0.42, 0.10, 0.02), ...S.map(k => tilt(bolt(0.012, 0.008, s * 0.42, 0.001, k * 0.09)))])]], M.dark);
  P.wing.position.set(0, DECK, 1.93);

  /* the body. An arch: stations along its line from front to back ([z, y]) and as many round the wheel's opening; at each one the
     sheet runs from its inner edge up over the wheel, out and down to the opening */
  const hoodY = z => 0.875 - 0.36 * Math.max(0, (-0.62 - z) / 1.5) ** 1.5, hoodW = z => 0.432 + 0.168 * ease((z + 1.05) / 0.43), roofX = y => 0.775 - 0.110 * (y - 0.86) / 0.471; // the bonnet between the arches: narrow enough for the wheels to turn
  const LINE = [[[-2.085, 0.40], [-2.15, 0.47], [-2.145, 0.55], [-2.06, 0.665], [-1.93, 0.79], [-1.77, 0.905], [-1.60, 0.99], [-1.45, 1.037], [-1.30, 1.052], [-1.15, 1.036], [-1.01, 0.98], [-0.88, 0.905], [-0.75, 0.835], [-0.645, 0.80], [-0.60, 0.765], [-0.595, 0.64], [-0.595, 0.46], [-0.595, 0.27]],
    [[0.68, 0.27], [0.68, 0.46], [0.68, 0.64], [0.69, 0.765], [0.745, 0.80], [0.83, 0.855], [0.93, 0.93], [1.04, 0.998], [1.17, 1.042], [1.30, 1.056], [1.46, 1.058], [1.62, 1.048], [1.80, 1.034], [1.96, 1.030], [2.07, 1.046], [2.115, 1.042], [2.112, 0.97], [2.10, 0.80], [2.085, 0.62], [2.04, 0.42]]];
  const MOUTH = LINE.map((l, e) => l.map((_, i) => { const a = (e ? -0.14 : 0.09) + (Math.PI + 0.05) * i / (l.length - 1), r = 0.55 + 0.02 * Math.sin(2 * a) ** 2 + 0.045 * Math.cos(a) ** 8; return [(e ? ZA : -ZA) - Math.cos(a) * r, 0.35 + Math.sin(a) * r]; }));
  const flank = [z => 1.035 - 0.085 * ease((z + 0.78) / 0.18) - 0.15 * ease((-1.92 - z) / 0.24), z => 1.045 - 0.095 * ease((0.83 - z) / 0.15) - 0.07 * ease((z - 1.90) / 0.20)], hipX = z => 0.612 + 0.125 * ease((1.30 - z) / 0.60); // how far out the side is; the hip's inner edge
  const inner = [(i, z, y) => i < 2 ? [0.436, y] : i < 14 ? [hoodW(z) + 0.004, hoodY(z)] : [0.62, y], (i, z, y) => i < 4 ? [0.62, y] : i < 14 ? [hipX(z), y - 0.014] : [0.578, i < 16 ? y - 0.014 : y]];
  const station = (e, i, n = 0) => { const [z, y] = LINE[e][i], m = MOUTH[e][i], X = flank[e](z), [xi, yi] = inner[e](i, z, y), xc = Math.max(e ? 0.71 : 0.655, xi + 0.05), down = (d, k) => { const q = z + (m[0] - z) * k; return [flank[e](q) + d, y + (m[1] - y) * k, q]; };
    return [...[[0, 0], [0.30, 0.36], [0.62, 0.84], [0.86, 0.99], [1, 1]].map(([a, b]) => [xi + (xc - xi) * a, yi + (y - yi) * b, z]), [(xc + X) / 2, y + 0.006, z], [X - 0.05, y + 0.001, z], down(-0.013, 0.015), down(0, 0.08), down(0, 0.5), down(0, 0.88), down(0.010, 0.93), down(0.010, 1), down(-0.010, 1.02)]; };
  const arch = (s, e) => { const st = LINE[e].map((_, i) => station(e, i)); return shell(st[0].map((_, j) => st.map(q => [s * q[j][0], q[j][1], q[j][2]])), 0.014, [s * 0.6, 0.8, 0]); };
  const lineY = (e, z) => { const l = LINE[e], a = e ? 4 : 2, i = clamp(l.findIndex((p, i) => i > a && p[0] >= z), a + 1, e ? 14 : 13); return l[i - 1][1] + (l[i][1] - l[i - 1][1]) * (z - l[i - 1][0]) / (l[i][0] - l[i - 1][0]); };
  const onArch = (s, e, pts) => sheet(pts.map(([x, z]) => [s * x, z]), [], (x, z) => [x, lineY(e, z) + 0.011, z], [0, 1, 0], 0.006, 0.001, 0.12), chevrons = (s, e, z, c) => c.map((col, i) => [col, onArch(s, e, [[0.74, z + 0.10], [0.85, z], [0.96, z + 0.10], [0.96, z + 0.16], [0.85, z + 0.06], [0.74, z + 0.16]].map(([x, q]) => [x, q + i * 0.115]))]);
  const rivets = (s, e, list) => list.map(i => { const q = station(e, i); return bolt(0.010, 0.007, s * (q[10][0] - 0.001), q[10][1] * 0.75 + q[9][1] * 0.25, q[10][2] * 0.75 + q[9][2] * 0.25, 'x', s); });

  // bonnet: a sheet with its edges folded down, a road's arrow painted along it, slots, and two traffic lights standing up for lamps
  const onHood = (x, z) => hoodY(z) + 0.012 * (1 - (x / hoodW(z)) ** 2), LZ = -1.62, LX = 0.30, LY = hoodY(LZ) + 0.085, hz = [-2.125, -2.11, -1.95, -1.78, -1.60, -1.42, -1.24, -1.06, -0.90, -0.76, -0.635, -0.62];
  const hood = gather('hood', M, [[M.paint, shell(hz.map(z => { const w = hoodW(z); return [[-w, -0.026], [-w, -0.006], [-w + 0.012, 0], [-w * 0.55, 0.008], [0, 0.012], [w * 0.55, 0.008], [w - 0.012, 0], [w, -0.006], [w, -0.026]].map(([x, d]) => [x, hoodY(z) + d, z]); }), 0.02, [0, 1, 0]), ...S.map(s => box(0.235, 0.022, 0.20, s * LX, LY + 0.082, LZ + 0.005, 0.008))],
    [K.white, sheet([[-0.045, -0.80], [0.045, -0.80], [0.062, -1.52], [0.155, -1.52], [0, -1.90], [-0.155, -1.52], [-0.062, -1.52]], [], (x, z) => [x, onHood(x, z) + 0.004, z], [0, 1, 0], 0.006, 0.001, 0.15)],
    [K.black, ...S.flatMap(s => [0, 1, 2, 3].map(i => box(0.15, 0.016, 0.026, s * 0.29, onHood(0.29, -1.02 - i * 0.06) + 0.002, -1.02 - i * 0.06, 0.004))), box(1.42, 0.02, 0.05, 0, 0.874, -0.60, 0.006), ...S.flatMap(s => [box(0.21, 0.155, 0.16, s * LX, LY, LZ, 0.02), at(turn([[0.078, -0.055], [0.078, 0], [0.070, 0], [0.070, -0.055]], 16, 'z'), s * LX, LY, LZ - 0.08), at(turn([[0.066, 0], [0, 0]], 16, 'z').rotateY(Math.PI), s * LX, LY, LZ - 0.083)])],
    [K.sun, ...S.map(s => at(turn([[0.066, -0.004], [0.090, -0.004], [0.090, 0.004]], 16, 'z').rotateY(Math.PI), s * LX, LY, LZ - 0.081)), ...S.map(s => box(0.05, 0.012, 0.06, s * 0.46, 0.872, -0.72, 0.004))]], M.paint);
  // the nose's face: a slot with two slats of shutter in it
  const noseZ = y => -2.10 - 0.05 * Math.sin(Math.PI * clamp((y - 0.36) / 0.17, 0, 1)), grille = gather('grille', M, [[M.paint, sheet(cut([[-0.452, 0.385], [0.452, 0.385], [0.452, 0.512, 0.01], [-0.452, 0.512, 0.01]], 0.02), [cut([[-0.38, 0.412], [0.38, 0.412], [0.34, 0.488], [-0.34, 0.488]], 0.02)], (x, y) => [x, y, noseZ(y)], [0, 0, -1], 0.03, 0.006, 0.1), box(0.74, 0.014, 0.03, 0, 0.45, -2.125, 0.005)], [K.black, slab(0.78, 0.10, 0.012, 0, 0.45, -2.09)], [K.sun, ...S.map(s => box(0.02, 0.09, 0.012, s * 0.42, 0.45, -2.148, 0.004))]], M.paint);
  // front wings: the arch, an amber slit where the nose turns, chevrons over the wheel
  const fenders = S.map(s => gather(s < 0 ? 'fenderL' : 'fenderR', M, [[M.paint, arch(s, 0), ...rivets(s, 0, [4, 6, 8, 10, 12])], ...chevrons(s, 0, -1.52, [K.hot, K.white, K.hot]), [K.amber, box(0.20, 0.022, 0.02, s * 0.70, 0.50, -2.152, 0.006)]], M.paint));
  // doors: one pressing, hollowed towards the intake behind it, a round sign, a street corner's mirror
  const SIDE = [[0.80, 0.275, 0], [0.862, 0.262, 0], [0.912, 0.296, 0], [0.936, 0.36, 0.2], [0.946, 0.45, 0.9], [0.950, 0.58, 1], [0.948, 0.70, 0.9], [0.940, 0.745, 0.12], [0.926, 0.785, 0], [0.886, 0.835, 0], [0.822, 0.868, 0], [0.792, 0.872, 0], [0.786, 0.83, 0]], DZ = [-0.583, -0.45, -0.28, -0.10, 0.08, 0.24, 0.38, 0.50, 0.60, 0.664];
  const doorAt = (j, z, o = 0) => { const [x, y, c] = SIDE[j]; return [x - 0.10 * c * ease((z - 0.06) / 0.54) + o, y, z]; };
  const doors = S.map(s => { const m = ([x, y, z]) => [s * x, y, z], sign = (g, d = 0) => facing(g, s).translate(s * (0.949 + d), 0.565, -0.16); return gather(s < 0 ? 'doorL' : 'doorR', M, [[M.paint, shell(SIDE.map((_, j) => DZ.map(z => m(doorAt(j, z)))), 0.02, [s, 0, 0]), at(turn([[0, -0.035], [0.045, -0.028], [0.07, -0.006], [0.074, 0.012], [0.066, 0.014]], 14, 'z', true), s * 0.90, 1.03, -0.40)],
    [K.hot, shell([8, 9].map(j => DZ.map(z => { const p = doorAt(j, z); return [s * (p[0] + 0.004), p[1] + 0.003, z]; })), 0.003, [s, 0.6, 0])], [K.steel, at(disc(0.060, 0, 0, 0, 1, 14), s * 0.90, 1.03, -0.386)], [K.amber, at(turn([[0.060, 0.012], [0.075, 0.018], [0.075, 0.008]], 14, 'z'), s * 0.90, 1.03, -0.40)],
    [K.white, sign(turn([[0.165, -0.004], [0.165, 0.004], [0, 0.004]], 26, 'x')), sheet([[-0.105, 0], [-0.005, 0.10], [-0.005, 0.04], [0.095, 0.04], [0.095, -0.04], [-0.005, -0.04], [-0.005, -0.10]], [], (z, y) => [s * 0.960, 0.565 + y, z - 0.16], [s, 0, 0], 0.003, 0.0005, 1)], [K.sign, sign(turn([[0.150, 0.006], [0, 0.006]], 26, 'x'))],
    [K.black, shell([1, 2, 3].map(j => DZ.map(z => m(doorAt(j, z, 0.004)))), 0.003, [s, 0, 0]), box(0.03, 0.026, 0.12, s * 0.925, 0.80, 0.50, 0.01), pipe([[s * 0.80, 0.875, -0.47], [s * 0.86, 0.93, -0.44], [s * 0.90, 1.0, -0.41]], 0.009, 0.04, 6)]], M.paint); });

  // rear sides: the arch, the sail beside the engine from the hoop down to the tail, the wall behind the seats, the intake, a lamp
  const stay = z => { const t = clamp((z - 0.76) / 0.76, 0, 1); return [0.665 - 0.08 * t, CY - 0.319 * t, z]; }, sailZ = [[0.70, 0.765], [0.80, 0.86], [0.93, 0.97], [1.06, 1.09], [1.20, 1.21], [1.33, 1.33], [1.45, 1.45]];
  const beds = S.map(s => { const sail = (k, o = 0) => sailZ.map(([a, b]) => { const p = stay(b), q = [hipX(a), lineY(1, a) - 0.016, a]; return [s * (q[0] + (p[0] + 0.022 - q[0]) * k + o), q[1] + (p[1] - q[1]) * k, a + (b - a) * k]; }); return gather(s < 0 ? 'bedL' : 'bedR', M, [[M.paint, arch(s, 1), ...rivets(s, 1, [7, 9, 11, 13, 15]), shell([0, 0.5, 1].map(k => sail(k)), 0.018, [s, 0.2, 0])],
    ...chevrons(s, 1, 1.24, [K.hot, K.white, K.hot]), [K.dark, slab(0.60, 0.62, 0.016, s * 0.30, 0.55, 0.745)],
    [K.black, slab(0.10, 0.26, 0.008, s * 0.895, 0.575, 0.677), box(0.33, 0.17, 0.014, s * 0.785, 0.80, 2.103, 0.005), ...[0.25, 0.42, 0.59].map(k => shell([k, k + 0.07].map(q => sail(q, 0.003).slice(1, k > 0.5 ? 4 : 5)), 0.004, [s, 0.2, 0]))], [K.steel, ...[0, 1, 2, 3].map(i => box(0.09, 0.012, 0.02, s * 0.895, 0.485 + i * 0.06, 0.672, 0.004))]], M.paint); });
  // tailgate: the raked window's frame and, below it, the shutter over the engine; the lid; the tail: the window of a vending machine, cans and buttons
  const rake = (x, t, d = 0) => [x, 1.318 - 0.306 * t + d * 0.922, 0.79 + 0.73 * t + d * 0.387], RN = [0, 0.73, 0.306], rw = t => 0.636 - 0.08 * t, rearWin = cut([[-0.575, 0.07], [0.575, 0.07], [0.548, 0.37], [-0.548, 0.37]], 0.05), slats = [];
  for (let i = 0; i < 9; i++) { const t0 = 0.452 + i * 0.06, prof = [[0, 0], [0.006, 0.009], [0.024, 0.014], [0.042, 0.009], [0.048, 0]], lay = (a, b) => shell(prof.map(([t, d]) => [0, 0.5, 1].map(u => rake(a(t0) + (b(t0) - a(t0)) * u, t0 + t, d))), 0.004, RN), w = t => rw(t) - 0.03; slats.push(...(i < 8 ? [lay(t => -w(t), () => -0.15), lay(() => 0.15, w)] : [lay(t => -w(t), w)])); }
  const tailZ = y => 2.112 - 0.012 * ease((0.97 - y) / 0.17) - 0.03 * ease((0.80 - y) / 0.30), lidZ = [[1.525, 0], [1.68, 0], [1.84, 0], [1.96, 0.004], [2.07, 0.022], [2.108, 0.020], [2.114, 0.008]];
  const gate = gather('tailgate', M, [[M.paint, sheet([[-0.636, 0], [0.636, 0], [0.556, 1], [-0.556, 1]], [rearWin, [[-0.14, 0.45], [0.14, 0.45], [0.14, 0.92], [-0.14, 0.92]]], rake, RN, 0.018, 0.006, 0.18), ...slats, shell(lidZ.map(([z, d]) => [-0.572, -0.38, -0.19, 0, 0.19, 0.38, 0.572].map(x => [x, DECK + d, z])), 0.02, [0, 1, 0]),
      sheet(cut([[-0.572, 0.555, 0.04], [0.572, 0.555, 0.04], [0.572, 1.015, 0.01], [-0.572, 1.015, 0.01]], 0.02), [rounded([[-0.45, 0.665], [0.45, 0.665], [0.45, 0.925], [-0.45, 0.925]], 0.03)], (x, y) => [x, y, tailZ(y)], [0, 0, 1], 0.03, 0.008, 0.13)],
    [K.black, sheet([[-0.612, 0.41], [0.612, 0.41], [0.568, 0.99], [-0.568, 0.99]], [[[-0.14, 0.45], [0.14, 0.45], [0.14, 0.92], [-0.14, 0.92]]], (x, t) => rake(x, t, 0.003), RN, 0.003, 0.001, 0.8), slab(0.94, 0.29, 0.012, 0, 0.795, 2.03), slab(0.88, 0.012, 0.05, 0, 0.722, 2.06)], [K.iron, at(rod(0.030, 1.12, 10, 'x'), 0, rake(0, 0.415, 0.016)[1], rake(0, 0.415, 0.016)[2])],
    ...[K.red, K.ice, K.sun, K.green, K.hot, K.amber, K.sign].map((c, i) => [c, band(0.034, 0.10, 'y', -0.36 + i * 0.12, 0.787, 2.062, 9)]), [K.steel, ...[0, 1, 2, 3, 4, 5, 6].map(i => at(turn([[0.027, -0.060], [0.034, -0.050]], 9), -0.36 + i * 0.12, 0.787, 2.062)), ...[0, 1, 2, 3, 4, 5, 6].map(i => at(turn([[0.034, 0.050], [0.027, 0.060], [0, 0.058]], 9), -0.36 + i * 0.12, 0.787, 2.062))], ...[0, 1, 2, 3, 4, 5, 6].map(i => [i % 3 ? K.white : K.sun, box(0.05, 0.020, 0.014, -0.36 + i * 0.12, 0.628, 2.094, 0.005)])], M.paint);
  // roof: open over the seats
  const ry = x => 1.318 + 0.010 * (1 - (x / 0.655) ** 2), roof = gather('roof', M, [[M.paint, sheet(rounded([[-0.652, -0.11], [0.652, -0.11], [0.652, 0.785], [-0.652, 0.785]], 0.03), [rounded([[-0.637, -0.03], [0.637, -0.03], [0.637, 0.50], [-0.637, 0.50]], 0.02)], (x, z) => [x, ry(x), z], [0, 1, 0], 0.02, 0.006, 0.17)],
    [K.black, pipe([[-0.632, 1.325, -0.034], [0.632, 1.325, -0.034], [0.632, 1.325, 0.504], [-0.632, 1.325, 0.504]], 0.010, 0.03, 6, true)]], M.paint);
  P.panels = [['hood', 0.8, hood], ['grille', 0.8, grille], ['fenderL', 0.85, fenders[0]], ['fenderR', 0.85, fenders[1]], ['doorL', 0.85, doors[0]], ['doorR', 0.85, doors[1]], ['roof', 0.9, roof], ['bedL', 0.85, beds[0]], ['bedR', 0.85, beds[1]], ['tailgate', 0.85, gate]];
  // lights; the neon comes with them: along under the sills, round the lamps at the tail, and the light in the vending machine
  const loop = (x, y, z, w, h) => pipe([[x - w, y - h, z], [x + w, y - h, z], [x + w, y + h, z], [x - w, y + h, z]], 0.009, 0.04, 6, true, 2);
  P.lights = [mesh(merged(S.map(s => at(facing(turn([[0.066, 0], [0.042, 0.014], [0, 0.02]], 16, 'z', true), -1), s * LX, LY, LZ - 0.085))), M.light, hood), ...S.map((s, i) => mesh(box(0.25, 0.085, 0.03, s * 0.785, 0.80, 2.112, 0.012), M.tail, beds[i])), ...S.map((s, i) => neon(beds[i], [loop(s * 0.785, 0.80, 2.122, 0.15, 0.07), K.ice])),
    neon(P.frame, ...S.map(s => [pipe([[s * 0.80, 0.247, -0.56], [s * 0.895, 0.243, -0.50], [s * 0.895, 0.243, 0.58], [s * 0.80, 0.247, 0.64]], 0.011, 0.04, 6), K.hot])), neon(gate, [slab(0.90, 0.26, 0.004, 0, 0.795, 2.039), 0x8fa8a4])];

  /* glass: the windscreen, one pane a side up to the cage, the raked window behind the seats */
  const sides = S.map(s => mesh(pane([[-0.59, 0.88], [0.685, 0.88], [0.738, 1.30], [-0.095, 1.30]], (z, y) => [s * (roofX(y) - 0.004), y, z], [s, 0, 0]), M.glass, null, s < 0 ? 'glassL' : 'glassR'));
  const front = mesh(pane(rounded([[-0.742, 0], [0.742, 0], [0.640, 1], [-0.640, 1]], 0.03), (x, t) => [x, 0.876 + 0.442 * t, -0.628 + 0.522 * t], [0, 0.522, -0.442]), M.glass, null, 'glassF'), rear = mesh(pane(grow(rearWin), (x, t) => rake(x, t, -0.005), RN), M.glass, null, 'glassB');
  P.glass = [['glassF', front], ['glassL', sides[0]], ['glassR', sides[1]], ['glassB', rear]]; for (const [, g] of P.glass) g.castShadow = false;

  /* bumpers: in front a lip round the whole nose with a fin at either end, behind a beam in two halves over a finned tray */
  const lip = [[-0.985, -1.955], [-0.96, -2.06], [-0.86, -2.13], [-0.45, -2.165], [0, -2.175], [0.45, -2.165], [0.86, -2.13], [0.96, -2.06], [0.985, -1.955]], slant = (x, y, z, h, k) => sheet([[-0.022 - k * h * 0.4, -h / 2], [0.022 - k * h * 0.4, -h / 2], [0.022 + k * h * 0.4, h / 2], [-0.022 + k * h * 0.4, h / 2]], [], (a, c) => [x + a, y + c, z], [0, 0, Math.sign(z)], 0.003, 0.0005, 1);
  P.bumperF = gather('bumperF', M, [[M.bumper, shell([[0.412, 0.05, 0.98], [0.408, 0.008, 0.99], [0.396, 0, 1], [0.360, 0, 1], [0.350, 0.012, 1], [0.348, 0.06, 0.99]].map(([y, d, w]) => lip.map(([x, z]) => [x * w, y, z + d])), 0.014, [0, 0, -1]), shell([[0.350, -2.13], [0.300, -1.93], [0.232, -1.72], [0.228, -1.62]].map(([y, z], i) => [-0.44, -0.22, 0, 0.22, 0.44].map(x => [x * (1 - 0.07 * i), y, z])), 0.014, [0, -1, 0]), ...S.map(s => box(0.07, 0.05, 0.22, s * 0.33, 0.375, -2.02, 0.012))],
    [K.black, shell([0.393, 0.363].map(y => lip.slice(2, 7).map(([x, z]) => [x * 0.95, y, z - 0.003])), 0.004, [0, 0, -1])], [K.sun, ...S.flatMap(s => [0.07, 0.21, 0.35].map(x => slant(s * x, 0.378, -2.181 + x * 0.018, 0.028, s)))], [K.red, at(new THREE.TorusGeometry(0.030, 0.010, 4, 10), 0.60, 0.345, -2.155)]], M.bumper);
  P.bumperR = gather('bumperR', M, [[M.bumper, ...S.flatMap(s => [box(0.72, 0.085, 0.08, s * 0.575, 0.50, 2.125, 0.02), box(0.08, 0.16, 0.16, s * 0.31, 0.40, 2.0, 0.012)]), shell([[1.72, 0.262], [1.90, 0.285], [2.04, 0.33], [2.13, 0.385]].map(([z, y]) => [-0.46, -0.23, 0, 0.23, 0.46].map(x => [x, y, z])), 0.014, [0, -1, 0]), ...[-0.46, -0.23, 0, 0.23, 0.46].map(x => bend(cbox(0.014, 0.09, 0.36, 0.004), v => { v.y += (v.z + 0.18) * 0.26; }).translate(x, 0.285, 1.94))],
    [K.black, ...S.map(s => box(0.66, 0.062, 0.006, s * 0.575, 0.50, 2.165, 0.002))], [K.sun, ...S.flatMap(s => [0.30, 0.41, 0.52, 0.63, 0.74, 0.85].map(x => slant(s * x, 0.50, 2.171, 0.060, -s)))], [K.red, at(new THREE.TorusGeometry(0.032, 0.010, 4, 10), 0.30, 0.445, 2.16)]], M.bumper);
  P.wheelGeo = sportsWheel(T); P.flameAt = [[-0.085, 0.465, 2.20], [0.085, 0.465, 2.20]]; P.rearZ = 2.2;
  return P;
}
// its wheel, turned about x with its face to -x: a thin tire on a wide rim, and five curved blades like a fan's (the tire and the rim take
// the tire level's material, the blades keep their colours)
function sportsWheel(T) {
  const R = T.wheels[0].r, h = T.tireW / 2, N = 18, rb = R - 0.008, faces = (g, a, b) => { g.setIndex(Array.from(g.index.array).filter((_, i) => i < a || i >= b)); return g; };
  const half = [[rb, 0.78], [R - 0.020, 0.94], [R - 0.05, 1], [0.325, 0.99], [0.304, 0.86]], tire = [turn([...half.map(([r, k]) => [r, -k * h]).reverse(), ...half.map(([r, k]) => [r, k * h])], 30, 'y', true)];
  const block = (lr, ly, lt, r, y, a, yaw) => faces(new THREE.BoxGeometry(lr, ly, lt), 6, 12).rotateX(yaw).translate(r, y, 0).rotateY(a); // a tread block without the side that sits in the tire
  for (let i = 0; i < N; i++) for (const s of [-1, 1]) { const da = Math.PI / N, a = i * 2 * da + (s > 0 ? da : 0); tire.push(block(0.014, h * 0.72, 0.050, R - 0.0075, s * h * 0.44, a, s * 0.42)); }
  const rim = [turn([[0.306, 0.84], [0.282, 0.80], [0.282, -0.80], [0.290, -0.96], [0.312, -1.0], [0.316, -0.90]].map(([r, k]) => [r, k * h]), 26), turn([[0, -0.98], [0.030, -0.98], [0.042, -0.90], [0.042, -0.6]].map(([r, k]) => [r, k * h]), 6)];
  const lid = [[turn([[0, -0.74], [0.060, -0.74], [0.078, -0.64], [0.078, -0.30], [0, -0.30]].map(([r, k]) => [r, k * h]), 16), 0xeef0f4], [turn([[0.283, -0.62], [0.258, -0.62], [0.258, -0.80], [0.266, -0.90], [0.283, -0.90]].map(([r, k]) => [r, k * h]), 26), 0xd9266f]];
  // a blade: narrow at the hub, wide at the rim, swept back and twisted
  const blade = loft([0.06, 0.12, 0.19, 0.262].map((r, i) => [-1, -0.4, 0.4, 1].map(c => { const w = [0.20, 0.24, 0.27, 0.30][i], a = c * w + 0.9 * (r - 0.06); return [Math.cos(a) * r, -h * (0.62 + 0.10 * i / 3) - c * 0.018 - 0.010 * (1 - c * c), Math.sin(a) * r]; })), 0.014, false, [0, -1, 0]);
  for (let i = 0; i < 5; i++) lid.push([blade.clone().rotateY(i * Math.PI * 0.4), 0xeef0f4]);
  return { tire: along(merged(tire), 'x'), rim: along(merged(rim), 'x'), spokes: along(painted(lid), 'x') };
}

/* ---- the moon rover (sky, moon, space): an open cradle of bent tent poles between four wheels of wire, nothing in the way of the view; and what
   the inventor still had for a journey upwards: two garden chairs, a travelling case for a nose with a colander and a biscuit tin for lamps, an
   umbrella for an aerial, a dish off somebody's roof, sweet wrappers round the engine and the tank, a washing machine for a tail (salad grows in it) ---- */
const ROVER = { ...KIT, white: 0xf4ebd8, alu: 0xaab2ba, orange: 0xe8682a, cell: 0x16398c, line: 0xa9bde8, leaf: 0x57b53c, lettuce: 0xa9dc5a, tin: 0x2f9aa8, tan: 0x9a5f30, ball: 0xc9d93a };
function roverPieces(T, M) {
  const P = {}, S = [-1, 1], K = ROVER, ZA = T.wheels[2].z, WY = T.wheels[0].y, DX = 0.22, FL = 0.30, DECK = 0.945, EZ = 1.08; // DX: a seat's middle; FL: the floor's top; DECK: the lid at the tail; EZ: the engine's middle
  kitMats(M, K.orange, 0x59626c); M.spokes = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 }); M.glass.color.setHex(0x9fc4d6); M.glass.opacity = 0.34; M.spring.color.setHex(K.orange);
  M.foil = new THREE.MeshStandardMaterial({ color: 0xffb32e, metalness: 0.72, roughness: 0.3, emissive: 0x3a2200 }); // (it shines a little of itself: gold in the shade of a black sky too)
  const V = p => new V3(...p), shell = (rows, t, n) => { const j = (rows.length - 1) >> 1, i = (rows[0].length - 1) >> 1, a = V(rows[j][i]); return loft(rows, t, V(rows[j][i + 1]).sub(a).cross(V(rows[j + 1][i]).sub(a)).dot(V(n)) < 0); }; // a bent sheet whose outer face looks towards n
  const curve = (pts, n) => new THREE.CatmullRomCurve3(pts.map(V), false, 'centripetal').getPoints(n).map(p => p.toArray()), bow = (pts, r, n = 14, seg = 6) => pipe(curve(pts, n), r, 0, seg, false, 0); // a pole bent through the points
  // sweet wrappers pressed round a shape: every corner pushed a little its own way, every facet flat
  const foil = (g, k = 0.013) => { for (const q of Object.keys(g.attributes)) if (q !== 'position') g.deleteAttribute(q); g = mergeVertices(g, 1e-3); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], h = q => { const v = Math.sin(x * 91.7 * q + y * 57.3 + z * 133.1 / q) * 4375.5; return (v - Math.floor(v) - 0.5) * 2 * k; }; p.setXYZ(i, x + h(1), y + h(1.7), z + h(2.3)); } g = g.toNonIndexed(); g.computeVertexNormals(); return g; };

  /* the frame: rails, floor, toe board; a pole a side bent from the sill over the seats down to the rack at the tail, hoops across; the nose's rack */
  const fr = [], F = (c, ...g) => { for (const q of g.flat()) fr.push([q, c]); }, clip = (x, y, z, r = 0.021, axis = 'z', l = 0.03) => at(turn([[r, -l], [r + 0.008, -l + 0.006], [r + 0.008, l - 0.006], [r, l]], 8, axis), x, y, z);
  const POLE = [[0.74, 0.32, -0.60], [0.758, 0.60, -0.642], [0.755, 0.88, -0.665], [0.735, 1.13, -0.575], [0.705, 1.32, -0.31], [0.69, 1.415, 0.05], [0.69, 1.415, 0.40], [0.69, 1.33, 0.74], [0.635, 1.15, 1.02], [0.585, 1.0, 1.28], [0.56, 0.925, 1.50], [0.55, 0.905, 1.70], [0.50, 0.80, 1.84], [0.36, 0.40, 1.80]];
  const line = curve(POLE, 120), over = z => line.reduce((a, p) => p[1] > 0.9 && Math.abs(p[2] - z) < Math.abs(a[2] - z) ? p : a, [0, 9, 99]); // where the pole is above z
  for (const s of S) {
    const m = pts => s < 0 ? mirrorX(pts) : pts;
    F(K.alu, box(0.06, 0.085, 3.60, s * 0.31, 0.345, 0, 0.014));
    F(K.white, bow(m(POLE), 0.02, 26), bow(m([[0.755, 0.33, 0.60], [0.765, 0.70, 0.64], [0.75, 1.08, 0.665], [0.68, 1.36, 0.67], [0.40, 1.475, 0.67], [0, 1.495, 0.67]]), 0.02, 14)); // the long pole, half the hoop behind the seats
    F(K.white, pipe(m([[0.66, 0.325, -0.60], [0.80, 0.315, -0.50], [0.80, 0.315, 0.50], [0.66, 0.325, 0.60]]), 0.024, 0.08), pipe(m([[0.765, 0.62, -0.635], [0.80, 0.60, -0.50], [0.80, 0.60, 0.50], [0.765, 0.62, 0.635]]), 0.018, 0.08, 6)); // the sill, the rail over it
    F(K.white, pipe(m([[0.735, 0.80, -0.66], [0.40, 0.67, -0.84], [0.335, 0.645, -0.98], [0.345, 0.645, -1.70], [0.32, 0.57, -1.84], [0.31, 0.36, -1.78]]), 0.018, 0.09, 7), pipe(m([[0.31, 0.36, -1.02], [0.345, 0.635, -1.05]]), 0.014, 0, 6), pipe(m([[0.33, 0.38, 0.92], [0.60, 1.06, 1.17]]), 0.015, 0, 6), pipe(m([[0.33, 0.38, 1.68], [0.555, 0.90, 1.66]]), 0.015, 0, 6)); // the rack in the nose, the stays of the poles
    for (const e of S) { const z = e * ZA, y = e < 0 ? 0.645 : 0.80; // a hoop over each spring
      F(K.white, pipe([[s * 0.31, 0.37, z - 0.17], [s * 0.41, y, z - 0.05], [s * 0.41, y, z + 0.05], [s * 0.31, 0.37, z + 0.17]], 0.018, 0.08, 6, false, 2)); F(K.orange, at(turn([[0, -0.02], [0.066, -0.02], [0.066, 0.008], [0, 0.02]], 10), s * 0.41, y - 0.04, z)); }
    F(K.orange, ...[-0.62, -0.31, 0.05, 0.40, 0.76, 1.28, 1.62].map(z => { const p = over(z), i = line.indexOf(p), a = V(line[i - 1]), t = V(line[i + 1]).sub(a).normalize().multiplyScalar(0.036); return pipe(m([[...V(p).sub(t)], [...V(p).add(t)]]), 0.027, 0, 7); }), clip(s * 0.80, 0.315, -0.34, 0.023), clip(s * 0.80, 0.315, 0.34, 0.023), clip(s * 0.345, 0.645, -1.62, 0.017)); // the sleeves where the poles are pushed together
    F(K.black, ...[-0.34, 0.34].map(z => at(rod(0.035, 0.04, 8), s * 0.56, 0.268, z)));
    for (const x of [0.12, 0.30, 0.48, 0.66]) F(0x8d959d, slab(0.05, 0.008, 1.10, s * x, FL + 0.001, 0.02)); // ribs of the corrugated floor
  }
  for (const z of [-1.70, -0.70, 1.76]) F(K.alu, box(0.60, 0.06, 0.07, 0, 0.345, z));
  const across = (x, y, z, r = 0.016, up = 0.045) => bow([[-x, y, z], [-x * 0.5, y + up * 0.8, z], [0, y + up, z], [x * 0.5, y + up * 0.8, z], [x, y, z]], r, 8);
  F(K.white, across(0.735, 1.13, -0.575), across(0.69, 1.40, -0.06, 0.016, 0.035), pipe([[-0.758, 0.86, -0.665], [0.758, 0.86, -0.665]], 0.018, 0), ...[[0.55, 0.905, 1.70], [0.575, 0.96, 1.36]].map(([x, y, z]) => pipe([[-x, y, z], [x, y, z]], 0.016, 0, 7)), pipe([[-0.345, 0.645, -1.55], [0.345, 0.645, -1.55]], 0.014, 0, 6));
  const flat = (w, a, b, map, n) => sheet(rounded([[-w, a], [w, a], [w, b], [-w, b]], 0.04), [], map, n, 0.018, 0.006, 0.9);
  F(K.alu, flat(0.745, -0.60, 0.64, (x, z) => [x, FL, z], [0, 1, 0]), flat(0.70, 0.30, 0.72, (x, y) => [x, y, -0.575 - 0.09 * (y - 0.30)], [0, 0, 1])); // the floor, the toe board
  // on a post between the seats, everything there is to read: a kitchen clock, two dials, a row of buttons; an egg timer on top
  const desk = g => g.rotateX(-0.62).translate(0.10, 0.80, -0.44);
  F(K.white, desk(cbox(0.40, 0.21, 0.09, 0.02)), pipe([[0.10, 0.31, -0.50], [0.10, 0.74, -0.46]], 0.026, 0, 8)); F(K.dark, desk(slab(0.36, 0.17, 0.006, 0, 0, 0.045)));
  for (const [x, y, r] of [[-0.09, 0.012, 0.066], [0.045, 0.04, 0.036], [0.13, 0.04, 0.036]]) F(K.cream, desk(disc(r, x, y, 0.051, 1, 14))), F(K.orange, desk(band(r + 0.006, 0.014, 'z', x, y, 0.048, 14))), F(K.red, desk(slab(0.007, r * 0.8, 0.004, 0, r * 0.32, 0).rotateZ(x * 7).translate(x, y, 0.053)));
  for (let i = 0; i < 4; i++) F([K.red, K.ochre, K.tin, K.leaf][i], desk(box(0.026, 0.026, 0.02, 0.025 + i * 0.043, -0.045, 0.05, 0.006)));
  F(K.red, at(turn([[0, 0], [0.034, 0.002], [0.040, 0.024], [0.028, 0.05], [0, 0.056]], 10, 'y', true), 0.22, 0.875, -0.50));
  P.frame = mesh(painted(fr), M.frame, null, 'frame');
  // the tank, across the frame in the nose, in sweet wrappers
  mesh(merged([foil(new THREE.CylinderGeometry(0.135, 0.135, 0.50, 11, 6).rotateZ(Math.PI / 2).translate(0, 0.505, -0.90), 0.012)]), M.foil, P.frame);

  /* two arms and a spring at every wheel, a motor in every hub: they follow the wheels down on the longer springs of the better tires */
  const legs = [], coils = [], leg = (g, f) => legs.push({ g, f }), arm = outX(0.31, 0.615), k = (0.41 - 0.31) / 0.305; // k: how far a spring's foot goes with its wheel
  for (const e of S) {
    const z = e * ZA, top = e < 0 ? 0.61 : 0.765;
    if (e < 0) leg(pipe([[-0.60, WY - 0.02, z + 0.15], [0.60, WY - 0.02, z + 0.15]], 0.013, 0, 6)); // the track rod
    for (const s of S) {
      leg(facing(turn([[0, -0.05], [0.09, -0.05], [0.105, -0.035], [0.105, 0.03], [0.05, 0.045], [0.05, 0.10], [0, 0.10]], 10, 'x'), s).translate(s * 0.665, WY, z)); // the hub's motor
      leg(pipe([[s * 0.31, 0.34, z - 0.20], [s * 0.615, WY - 0.08, z], [s * 0.31, 0.34, z + 0.20]], 0.019, 0.04, 7), arm); leg(pipe([[s * 0.33, 0.545, z - 0.10], [s * 0.615, WY + 0.09, z], [s * 0.33, 0.545, z + 0.10]], 0.015, 0.03, 6), outX(0.33, 0.615));
      leg(at(turn([[0, 0], [0.062, 0], [0.062, 0.014], [0, 0.028]], 10), s * 0.41, 0.37, z), () => k); leg(pipe([[s * 0.41, 0.37, z], [s * 0.41, 0.50, z]], 0.024, 0, 8), () => k);
      leg(pipe([[s * 0.41, 0.49, z], [s * 0.41, top, z]], 0.012, 0, 6), (x, y) => k * (top - y) / (top - 0.49)); coils.push({ g: coil(0.046, 0.011, 0.40, top - 0.01, 3, s * 0.41, z), f: (x, y) => k * (top - 0.01 - y) / (top - 0.41) });
    }
  }
  P.frame.add(legsMesh(legs, M.bumper, 'legs'), legsMesh(coils, M.spring, 'shocks'));

  /* two garden chairs, woven of bands; the wheel and its column; on the column's foot a mast with an umbrella, open towards home */
  const seat = [], lean = (g, x) => g.rotateX(0.13).translate(x, 0.455, 0.545);
  for (const x of [-DX, DX]) {
    const lie = (g, y = 0) => at(g, x, 0.462 + y, 0);
    seat.push([M.seat, ...[-0.12, -0.04, 0.04, 0.12].flatMap(q => [lean(slab(0.055, 0.60, 0.006, q, 0.33, 0), x), lie(slab(0.055, 0.006, 0.44, q, 0, 0.32))])],
      [K.white, ...[0, 1, 2, 3, 4, 5].map(i => lean(slab(0.35, 0.055, 0.006, 0, 0.09 + i * 0.095, i % 2 ? 0.004 : -0.004), x)), ...[0, 1, 2, 3].map(i => lie(slab(0.35, 0.006, 0.055, 0, i % 2 ? 0.004 : -0.004, 0.15 + i * 0.11)))],
      [K.steel, lean(pipe([[-0.18, -0.02, 0], [-0.18, 0.66, 0], [0.18, 0.66, 0], [0.18, -0.02, 0]], 0.014, 0.07, 6), x), lie(pipe([[-0.18, 0, 0.54], [-0.18, 0, 0.09], [0.18, 0, 0.09], [0.18, 0, 0.54]], 0.014, 0.05, 6)), ...S.map(q => pipe([[x + q * 0.18, 0.455, 0.14], [x + q * 0.18, FL + 0.01, 0.20], [x + q * 0.18, FL + 0.01, 0.50], [x + q * 0.18, 0.455, 0.50]], 0.013, 0.05, 6, false, 2))]);
  }
  P.seat = gather('seat', M, seat, M.seat); P.driverAt = [-DX, 0.488, 0.34];
  // the umbrella: eight cloths between its ribs, the stick with its crook on the hollow side like the horn of a dish
  const UR = 0.36, rib = (a, u) => [Math.cos(a) * UR * u, Math.sin(a) * UR * u, 0.15 * u * u], hold = g => g.rotateX(-0.85).rotateY(-0.20).translate(-0.60, 1.60, -0.86), cloth = [[], []], bones = [];
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = Math.PI / 8;
    cloth[i % 2].push(hold(shell([0.06, 0.4, 0.72, 1].map(u => [0, 1, 2].map(j => { const p = rib(a + j * d, u); return j === 1 ? [p[0] * (0.955 - 0.03 * u), p[1] * (0.955 - 0.03 * u), p[2] - 0.012 * u] : p; })), 0.006, [0, 0, -1])));
    bones.push(hold(pipe([0.05, 0.5, 1.02].map(u => { const p = rib(a, u); p[2] += 0.008; return p; }), 0.007, 0, 3, false, 0))); }
  P.column = gather('column', M, [[M.dark, pipe([[-DX, 0.765, -0.42], [-DX, 0.885, -0.17]], 0.02)],
    [K.orange, cloth[0]], [K.white, cloth[1], pipe([[-0.56, 0.80, -0.70], [-0.60, 1.10, -0.84], [-0.60, 1.585, -0.875]], 0.017, 0.10, 7)], [K.steel, bones, hold(rod(0.009, 0.42, 6, 'z').translate(0, 0, 0.16))],
    [K.tan, hold(pipe([[0, 0, 0.34], [0, 0, 0.43], [0, -0.075, 0.43], [0, -0.075, 0.37]], 0.015, 0.035, 6))]], M.dark); P.column.children[0].name = 'umbrella';
  P.steer = mesh(merged([new THREE.TorusGeometry(0.16, 0.017, 6, 24), rod(0.035, 0.03, 12, 'z'), ...[0.35, 2.79, 4.71].map(a => pipe([[Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0], [Math.cos(a) * 0.155, Math.sin(a) * 0.155, 0]], 0.012, 0, 6))]), M.dark, null, 'steer'); P.steer.position.set(-DX, 0.900, -0.155); P.steer.rotation.x = -0.75;

  /* the engine: a pressure cooker of a boiler behind the seats, blanketed in sweet wrappers and tied up with string */
  P.engine = gather('engine', M, [[M.engine, box(0.46, 0.10, 0.62, 0, 0.43, EZ, 0.02), at(turn([[0, -0.30], [0.15, -0.30], [0.185, -0.27], [0.185, 0.27], [0.15, 0.30], [0, 0.30]], 14, 'z'), 0, 0.63, EZ), ...[-0.21, -0.07, 0.07, 0.21].map(z => at(turn([[0.185, -0.014], [0.215, -0.014], [0.215, 0.014], [0.185, 0.014]], 12, 'z'), 0, 0.63, EZ + z))],
    [M.foil, foil(roundBox(0.50, 0.24, 0.56, 0.07, 5, 3, 6).translate(0, 0.77, EZ - 0.01), 0.017)],
    [M.chrome, at(rod(0.10, 0.03, 14, 'z'), 0, 0.63, EZ + 0.315), ...S.map(s => pipe([[s * 0.13, 0.72, EZ - 0.31], [s * 0.13, 0.72, EZ - 0.36], [s * 0.28, 0.60, EZ - 0.33], [s * 0.28, 0.46, EZ - 0.10]], 0.018, 0.05, 6, false, 2)), at(turn([[0.03, 0], [0.03, 0.05], [0.045, 0.06], [0.045, 0.085], [0, 0.09]], 10), 0, 0.885, EZ - 0.16)],
    [K.red, box(0.012, 0.012, 0.60, 0, 0.898, EZ - 0.01, 0.003), box(0.54, 0.012, 0.012, 0, 0.898, EZ + 0.06, 0.003), ...S.map(s => box(0.012, 0.22, 0.012, s * 0.262, 0.79, EZ + 0.06, 0.003)), box(0.012, 0.20, 0.012, 0, 0.79, EZ + 0.282, 0.003)]]);
  // the dish off a roof, on a mast from the frame: it catches the sun for the boiler
  const look = g => g.rotateX(-0.72).rotateY(0.16).translate(0, 0.485, 0.02), BX = 0.41, BZ = 1.22;
  P.blower = gather('blower', M, [[M.chrome, look(turn([[0, -0.012], [0.12, 0.002], [0.22, 0.036], [0.29, 0.078], [0.345, 0.128], [0.350, 0.122], [0.295, 0.066], [0.22, 0.022], [0.12, -0.012], [0, -0.028]].reverse(), 24, 'z', true))],
    [K.orange, look(at(new THREE.TorusGeometry(0.349, 0.012, 4, 24), 0, 0, 0.126)), look(at(turn([[0, -0.03], [0.034, -0.03], [0.040, 0.03], [0.026, 0.045], [0, 0.045]], 10, 'z'), 0, 0, 0.30))],
    [K.white, ...[0.5, 2.6, 4.71].map(a => look(pipe([[Math.cos(a) * 0.30, Math.sin(a) * 0.30, 0.09], [Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0.30]], 0.008, 0, 4))), pipe([[-0.03, -0.42, 0], [0, -0.05, 0], [0, 0.375, 0], [0, 0.465, 0]], 0.02, 0.06, 7)], [K.dark, look(box(0.09, 0.11, 0.07, 0, -0.01, -0.05, 0.01)), at(rod(0.034, 0.05, 8), 0, 0.10, 0)]], M.chrome);
  P.blower.position.set(BX, 0.90, BZ);
  // the exhaust: two pipes back under the tail and out through a pair of kitchen funnels
  P.exhaust = mesh(merged(S.flatMap(s => [pipe([[s * 0.20, 0.55, EZ + 0.20], [s * 0.27, 0.44, EZ + 0.34], [s * 0.18, 0.415, 1.62], [s * 0.18, 0.42, 1.90]], 0.026, 0.08, 6, false, 2), at(turn([[0.034, -0.02], [0.036, 0.03], [0.055, 0.05], [0.112, 0.175], [0.122, 0.18], [0.122, 0.20], [0.104, 0.195], [0.045, 0.06], [0, 0.06]], 14, 'z'), s * 0.18, 0.42, 1.90)])), M.chrome, null, 'exhaust');

  /* nitro: three lemonade bottles side by side on the tail's lid, necks to the rear */
  P.bottles = [0, -0.18, 0.18].map((x, i) => { const g = gather('bottle' + i, M, [[M.nitro, turn([[0, -0.25], [0.045, -0.262], [0.070, -0.235], [0.075, -0.20], [0.072, -0.06], [0.075, 0.07], [0.066, 0.13], [0.040, 0.19], [0.024, 0.215], [0.024, 0.235]], 14, 'z', true)],
    [K.white, band(0.077, 0.13, 'z', 0, 0, -0.10, 14)], [[K.orange, K.tin, K.leaf][i], at(rod(0.030, 0.035, 10, 'z'), 0, 0, 0.245), band(0.0785, 0.035, 'z', 0, 0, -0.10, 14)], [K.dark, ...[-0.19, 0.04].map(z => box(0.13, 0.05, 0.03, 0, -0.066, z, 0.006))]], M.nitro); g.position.set(x, DECK + 0.088, 1.56); return g; });

  /* the wing: two panels of solar cells on a pole, their faces to the sun behind the car */
  const tilt = g => g.rotateX(0.30).translate(0, 0.31, 0), sun = s => (g => tilt(at(g, s * 0.60, 0, 0)));
  P.wing = gather('wing', M, [[M.dark, ...S.flatMap(s => [sun(s)(sheet(rounded([[-0.30, -0.23], [0.30, -0.23], [0.30, 0.23], [-0.30, 0.23]], 0.03), [], (x, z) => [x, 0, z], [0, 1, 0], 0.024, 0.005, 0.3))]), tilt(pipe([[-0.88, -0.036, 0], [0.88, -0.036, 0]], 0.018, 0, 8))],
    [K.cell, ...S.flatMap(s => [-1, 0, 1].flatMap(i => [-1, 1].map(j => sun(s)(slab(0.174, 0.010, 0.197, i * 0.186, 0.004, j * 0.104)))))], [K.line, ...S.flatMap(s => [-1, 0, 1].flatMap(i => [-0.035, 0.035].map(q => sun(s)(slab(0.007, 0.002, 0.40, i * 0.186 + q, 0.0098, 0)))))],
    [K.white, ...S.flatMap(s => [pipe([[s * 0.36, -0.03, -0.04], [s * 0.30, 0.14, -0.02], [s * 0.26, 0.275, -0.01]], 0.017, 0.06, 7)])], [K.orange, ...S.flatMap(s => [clip(s * 0.36, -0.03, -0.04, 0.018, 'y'), tilt(clip(s * 0.26, -0.036, 0, 0.020, 'x', 0.026)), tilt(clip(s * 0.88, -0.036, 0, 0.012, 'x', 0.02))])]], M.dark);
  P.wing.position.set(0, DECK, 1.86);

  /* the body. A guard: a strip that comes up from the sill between the cabin and the wheel and bends over the wheel, narrower towards its tip,
     so that most of a wire wheel stays in sight; [how far from the axle, how high] along it, and its edges */
  const GUARD = [[0.690, 0.30], [0.690, 0.42], [0.680, 0.54], [0.652, 0.66], [0.618, 0.78], [0.566, 0.90], [0.488, 1.01], [0.386, 1.105], [0.262, 1.178], [0.120, 1.222], [-0.03, 1.236], [-0.18, 1.212], [-0.32, 1.150], [-0.43, 1.065]], gn = GUARD.length - 1;
  const strip = (s, e, d = 0, j0 = 0, j1 = gn, x0 = 0, x1 = 1, cs = [0, 0.06, 0.28, 0.5, 0.72, 0.94, 1]) => GUARD.slice(j0, j1 + 1).map(([a, y], i) => { const j = i + j0, u = j / gn, p = GUARD[Math.max(0, j - 1)], q = GUARD[Math.min(gn, j + 1)], tz = q[0] - p[0], ty = q[1] - p[1], l = Math.hypot(tz, ty), nz = ty / l, ny = -tz / l, w = 0.195 - 0.060 * ease((u - 0.35) / 0.65) - (j === gn ? 0.03 : 0), m = 0.832 + 0.028 * u;
    return cs.map(c => { c = x0 + (x1 - x0) * c; const h = 0.034 * (1 - (2 * c - 1) ** 4) + d; return [s * (m + (2 * c - 1) * w), y + ny * h, e * (ZA - a) - e * nz * h]; }); });
  const guard = (s, e) => shell(strip(s, e), 0.012, [0, 0.5, -e]), onGuard = (s, e, ...a) => shell(strip(s, e, 0.004, ...a), 0.004, [0, 0.5, -e]);

  // bonnet: a travelling case across the nose, belted, with stickers of where it means to go; the colander and the biscuit tin before it
  const CY = 0.785, CZ = -1.27, CT = CY + 0.115, LX = 0.265, LY = 0.80, LZ = -1.90, sticker = (r, x, z) => at(turn([[r, 0], [r, 0.003], [0, 0.003]], 18), x, CT, z);
  const lamp = (g, s) => at(g.rotateY(Math.PI), s * LX, LY, LZ), bore = [0.35, 0.75, 1.12].flatMap((t, j) => Array.from({ length: [5, 9, 12][j] }, (_, i, a = (i + j * 0.5) / [5, 9, 12][j] * Math.PI * 2) => disc(0.0095, 0, 0, 0, -1, 5).rotateX(-t).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * Math.sin(t) * 0.139, Math.sin(a) * Math.sin(t) * 0.139, 0.02 - Math.cos(t) * 0.133)));
  const hood = gather('hood', M, [[M.paint, roundBox(0.76, 0.23, 0.94, 0.05, 6, 3, 8).translate(0, CY, CZ)],
    [K.steel, lamp(turn([[0, -0.115], [0.055, -0.108], [0.103, -0.066], [0.130, -0.01], [0.136, 0.026], [0.150, 0.028], [0.150, 0.036], [0.126, 0.036], [0.118, 0]], 18, 'z', true), -1), ...S.map(q => at(new THREE.TorusGeometry(0.034, 0.007, 4, 8, Math.PI).rotateZ(-q * Math.PI / 2), -LX + q * 0.148, LY, LZ - 0.032))], [K.black, ...bore.map(g => lamp(g, -1))],
    [K.tin, lamp(turn([[0, -0.10], [0.128, -0.10], [0.132, -0.095], [0.132, 0.03], [0.126, 0.036], [0.118, 0.03], [0.118, 0]], 18, 'z'), 1), at(turn([[0, -0.008], [0.134, -0.008], [0.138, 0], [0.138, 0.020], [0.130, 0.020], [0.128, 0], [0, 0]], 16, 'z').rotateX(1.0), LX, LY + 0.215, LZ + 0.055)], [K.cream, lamp(band(0.1335, 0.05, 'z', 0, 0, -0.035, 18), 1), at(disc(0.09, 0, 0, 0, 1, 16).rotateX(1.0), LX, LY + 0.2145, LZ + 0.056)],
    [K.tan, ...S.flatMap(s => S.map(e => at(cbox(0.15, 0.242, 0.15, 0.04), s * 0.311, CY, CZ + e * 0.401))), ...S.flatMap(s => [box(0.05, 0.006, 0.90, s * 0.17, CT + 0.002, CZ, 0.002), box(0.05, 0.20, 0.006, s * 0.17, CY, CZ + 0.472, 0.002)]), pipe([[-0.09, CY + 0.02, CZ + 0.47], [-0.08, CY + 0.02, CZ + 0.51], [0.08, CY + 0.02, CZ + 0.51], [0.09, CY + 0.02, CZ + 0.47]], 0.013, 0.03, 6)],
    [K.ochre, ...S.map(s => box(0.07, 0.012, 0.05, s * 0.17, CT + 0.004, CZ + 0.30, 0.004)), sticker(0.075, 0, CZ + 0.16)], [K.tin, sticker(0.085, -0.005, CZ - 0.24)], [K.white, at(turn([[0.120, 0], [0.120, 0.002], [0.098, 0.002], [0.098, 0]], 20).scale(1, 1, 0.42).rotateY(0.5), -0.005, CT + 0.004, CZ - 0.24), sticker(0.045, 0.02, CZ + 0.02), ...S.map(s => pipe([[s * 0.30, 0.655, -1.70], [s * LX, 0.68, LZ + 0.09], [s * LX, LY - 0.07, LZ + 0.07]], 0.014, 0.04, 6))],
    [K.red, sheet([[0, -0.052], [0.014, -0.016], [0.052, -0.012], [0.022, 0.012], [0.032, 0.05], [0, 0.028], [-0.032, 0.05], [-0.022, 0.012], [-0.052, -0.012], [-0.014, -0.016]].reverse(), [], (x, z) => [x, CT + 0.005, z + CZ + 0.16], [0, 1, 0], 0.002, 0.0005, 1)]], M.paint);
  // the nose's face: the guard of an electric fan in a plate, the fan behind it
  const GY = 0.535, GZ = -1.925, grille = gather('grille', M, [[M.paint, sheet(rounded([[-0.30, 0.40], [0.30, 0.40], [0.335, 0.66], [-0.335, 0.66]], 0.07), [Array.from({ length: 20 }, (_, i) => [Math.cos(i * Math.PI / 10) * 0.128, GY + Math.sin(i * Math.PI / 10) * 0.128])], (x, y) => [x, y, -1.895 + 0.10 * x * x], [0, 0, -1], 0.018, 0.006, 0.10)],
    [K.steel, ...[[0.132, 0], [0.098, 0.018], [0.062, 0.028]].map(([r, d]) => at(new THREE.TorusGeometry(r, 0.0055, 3, 18), 0, GY, GZ + 0.018 - d)), ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const c = Math.cos(i * Math.PI / 4), n = Math.sin(i * Math.PI / 4); return pipe([[c * 0.02, GY + n * 0.02, GZ - 0.014], [c * 0.08, GY + n * 0.08, GZ - 0.008], [c * 0.133, GY + n * 0.133, GZ + 0.018]], 0.0045, 0, 3, false, 0); })],
    [K.orange, at(rod(0.030, 0.03, 10, 'z'), 0, GY, GZ - 0.012), ...[0, 1, 2].map(i => at(box(0.075, 0.095, 0.008, 0.012, 0.068, 0, 0.003).rotateY(0.45).rotateZ(i * Math.PI * 2 / 3), 0, GY, GZ + 0.045))], [K.black, at(disc(0.150, 0, 0, 0, -1, 18), 0, GY, -1.86)]], M.paint);
  // front guards, an orange edge at the tip; behind, the rear ones and what is strapped on beside the engine: a cool box a side
  const fenders = S.map(s => gather(s < 0 ? 'fenderL' : 'fenderR', M, [[M.paint, guard(s, -1)], [K.orange, onGuard(s, -1, 11, 13, 0.04, 0.96)], [K.white, onGuard(s, -1, 1, 10, 0.44, 0.56, [0, 0.5, 1])]], M.paint));
  // doors: the fronts of washing machines, low enough to climb over: a porthole in a ring, a handle, a drawer
  const PY = 0.555, doorX = (z, y) => 0.905 + 0.022 * Math.cos((y - 0.56) / 0.27 * 1.3) * Math.cos(z / 0.62 * 1.2), hole = (r, z, y, n = 22) => Array.from({ length: n }, (_, i) => [z + Math.cos(i * 2 * Math.PI / n) * r, y + Math.sin(i * 2 * Math.PI / n) * r]);
  const doors = S.map(s => { const on = g => at(facing(g, s), s * 0.925, PY, 0); return gather(s < 0 ? 'doorL' : 'doorR', M, [[M.paint, sheet(rounded([[-0.585, 0.30], [0.585, 0.30], [0.60, 0.80], [-0.60, 0.80]], 0.09), [hole(0.168, 0, PY)], (z, y) => [s * doorX(z, y), y, z], [s, 0, 0], 0.022, 0.008, 0.14)],
    [K.steel, on(turn([[0.158, -0.03], [0.158, 0.012], [0.176, 0.024], [0.200, 0.018], [0.208, 0]], 20, 'x', true))], [K.orange, box(0.02, 0.10, 0.028, s * 0.945, PY, 0.225, 0.008), sheet(rounded([[-0.55, 0.735], [0.55, 0.735], [0.55, 0.765], [-0.55, 0.765]], 0.012), [], (z, y) => [s * (doorX(z, y) + 0.004), y, z], [s, 0, 0], 0.004, 0.001, 0.2)],
    [K.tin, box(0.008, 0.05, 0.17, s * 0.915, 0.665, -0.42, 0.003)], [K.dark, ...[0, 1, 2].map(i => at(facing(turn([[0.020, 0], [0.018, 0.014], [0, 0.014]], 10, 'x'), s), s * 0.913, 0.665, 0.33 + i * 0.065)), ...[-0.32, 0.32].map(z => box(0.10, 0.03, 0.05, s * 0.85, 0.33, z, 0.006))]], M.paint); });
  const beds = S.map(s => gather(s < 0 ? 'bedL' : 'bedR', M, [[M.paint, guard(s, 1), roundBox(0.25, 0.36, 0.80, 0.04, 2, 3, 6).translate(s * 0.475, 0.70, 1.36)], [K.orange, onGuard(s, 1, 11, 13, 0.04, 0.96)],
    [K.white, onGuard(s, 1, 1, 10, 0.44, 0.56, [0, 0.5, 1]), box(0.264, 0.05, 0.814, s * 0.475, 0.865, 1.36, 0.014)], [K.tan, ...[1.16, 1.56].map(z => box(0.27, 0.37, 0.035, s * 0.475, 0.705, z, 0.006))]], M.paint));
  // tailgate: the washing machine's lid and its front: the porthole, the knob, the buttons; behind the glass a salad in its trough
  const TZ = 1.93, TY = 0.70, tailZ = y => TZ - 0.05 * ease((y - 0.80) / 0.15), leaf = (a, u, l) => { const p = (x, y, z) => [Math.sin(a) * y * l + Math.cos(a) * x, TY - 0.075 + Math.cos(a) * y * l * 0.9 + u - Math.sin(a) * x * 0.9, TZ - 0.07 + z]; return shell([[0.012, 0, 0], [0.045, 0.45, 0.030], [0.050, 0.78, 0.052], [0.016, 1, 0.050]].map(([w, y, z]) => [p(-w, y, z - 0.014), p(0, y, z), p(w, y, z - 0.014)]), 0.003, [0, 0, 1]); };
  const gate = gather('tailgate', M, [[M.paint, sheet(rounded([[-0.60, 0.50, 0.06], [0.60, 0.50, 0.06], [0.60, 0.935, 0.03], [-0.60, 0.935, 0.03]], 0.05), [hole(0.158, 0, TY, 24)], (x, y) => [x, y, tailZ(y)], [0, 0, 1], 0.022, 0.008, 0.13), sheet(rounded([[-0.60, 1.38], [0.60, 1.38], [0.60, 1.885], [-0.60, 1.885]], 0.05), [], (x, z) => [x, DECK, z], [0, 1, 0], 0.022, 0.008, 0.15)],
    [K.steel, ...S.map(s => at(turn([[0.082, -0.004], [0.082, 0.012], [0.070, 0.020]], 14, 'z', true), s * 0.40, TY - 0.02, TZ + 0.002)), at(turn([[0.148, -0.04], [0.148, 0.012], [0.166, 0.024], [0.190, 0.018], [0.198, 0]], 22, 'z', true), 0, TY, TZ + 0.002)], [K.dark, at(turn([[0.158, 0], [0.158, -0.13], [0, -0.13]].reverse(), 18, 'z'), 0, TY, TZ - 0.015), slab(0.26, 0.055, 0.006, 0.36, 0.875, 1.915)], [K.tan, box(0.20, 0.07, 0.09, 0, TY - 0.115, TZ - 0.055, 0.01)],
    [K.leaf, ...[-1.35, -0.7, 0, 0.7, 1.35].map(a => leaf(a, 0, 0.165))], [K.lettuce, ...[-1.0, -0.35, 0.35, 1.0].map(a => leaf(a, 0.004, 0.115))], [K.cream, at(rod(0.036, 0.03, 14, 'z'), -0.44, 0.875, 1.915)], [K.orange, box(0.012, 0.05, 0.01, -0.44, 0.88, 1.935, 0.003), box(0.028, 0.09, 0.02, 0.225, TY, TZ + 0.012, 0.008), ...[0, 1].map(i => box(0.03, 0.03, 0.02, -0.34 + i * 0.06, 0.875, 1.912, 0.006))], [K.tin, ...[0, 1].map(i => box(0.03, 0.03, 0.02, -0.22 + i * 0.06, 0.875, 1.912, 0.006))]], M.paint);
  // roof: a sunshade before the seats, laced to the poles, in stripes: open from there back
  const shade = (z, x) => { const p = over(z); return [x * (p[0] + 0.012), p[1] + 0.022 + 0.045 * (1 - x * x), p[2]]; }, RZ = [-0.60, -0.53, -0.45, -0.35, -0.25, -0.15, -0.07], cover = (a, b, n, d, t) => shell(RZ.map(z => Array.from({ length: n + 1 }, (_, i) => { const p = shade(z, a + (b - a) * i / n); return [p[0], p[1] + d, p[2] - d]; })), t, [0, 1, -0.3]);
  const roof = gather('roof', M, [[M.paint, cover(-1, 1, 10, 0, 0.014)], [K.orange, ...[[-0.80, -0.48], [-0.16, 0.16], [0.48, 0.80]].map(([a, b]) => cover(a, b, 2, 0.004, 0.004))]], M.paint);
  P.panels = [['hood', 0.8, hood], ['grille', 0.8, grille], ['fenderL', 0.85, fenders[0]], ['fenderR', 0.85, fenders[1]], ['doorL', 0.85, doors[0]], ['doorR', 0.85, doors[1]], ['roof', 0.9, roof], ['bedL', 0.85, beds[0]], ['bedR', 0.85, beds[1]], ['tailgate', 0.85, gate]];
  // lights: one in the colander, one in the tin; two red tumblers at the tail
  P.lights = [mesh(merged(S.map(s => at(facing(turn([[0.119, 0], [0.080, 0.024], [0, 0.036]], 18, 'z', true), -1), s * LX, LY, LZ - 0.012))), M.light, hood), mesh(merged(S.map(s => at(turn([[0.070, -0.01], [0.070, 0.022], [0.055, 0.038], [0, 0.042]], 14, 'z'), s * 0.40, TY - 0.02, TZ + 0.004))), M.tail, gate)];

  /* glass: a pane bowed out under the sunshade, the portholes' bowls */
  const bowl = (r, seg = 20) => turn([[r, 0], [r * 0.86, 0.030], [r * 0.55, 0.052], [0, 0.060]], seg, 'z', true), sides = S.map(s => mesh(at(bowl(0.16).rotateY(s * Math.PI / 2), s * 0.925, PY, 0), M.glass, null, s < 0 ? 'glassL' : 'glassR'));
  const front = mesh(pane(rounded([[-0.725, 0], [0.725, 0], [0.70, 1], [-0.70, 1]], 0.05), (x, t) => [x, 0.875 + 0.265 * t, -0.675 + 0.085 * t * t - 0.05 * (1 - (x / 0.73) ** 2)], [0, 0.25, -1]), M.glass, null, 'glassF'), rear = mesh(at(bowl(0.15), 0, TY, TZ + 0.006), M.glass, null, 'glassB');
  P.glass = [['glassF', front], ['glassL', sides[0]], ['glassR', sides[1]], ['glassB', rear]]; for (const [, g] of P.glass) g.castShadow = false;

  /* bumpers: a bent tube each; in front a pair of frying pans, like the feet of a lander, behind the tennis balls a garden chair stands on */
  P.bumperF = gather('bumperF', M, [[M.bumper, pipe([[-0.86, 0.42, -1.985], [-0.66, 0.42, -2.03], [0.66, 0.42, -2.03], [0.86, 0.42, -1.985]], 0.028, 0.10, 8), ...S.flatMap(s => [at(turn([[0, -0.016], [0.116, -0.016], [0.135, 0.010], [0.131, 0.012], [0.111, 0], [0, 0]], 18, 'z').rotateY(Math.PI), s * 0.58, 0.42, -2.075), pipe([[s * 0.31, 0.345, -1.76], [s * 0.31, 0.38, -1.92], [s * 0.31, 0.42, -2.03]], 0.020, 0.05, 7)])],
    [K.orange, ...S.map(s => clip(s * 0.86, 0.42, -1.985, 0.029, 'x', 0.03)), ...S.map(s => disc(0.050, s * 0.58, 0.42, -2.0765, -1, 14))], [K.red, at(new THREE.TorusGeometry(0.032, 0.010, 4, 10), 0.12, 0.385, -2.055)]], M.bumper);
  P.bumperR = gather('bumperR', M, [[M.bumper, pipe([[-0.86, 0.45, 1.985], [-0.66, 0.45, 2.02], [0.66, 0.45, 2.02], [0.86, 0.45, 1.985]], 0.026, 0.10, 8), ...S.map(s => pipe([[s * 0.31, 0.345, 1.74], [s * 0.38, 0.40, 1.90], [s * 0.38, 0.45, 2.02]], 0.019, 0.05, 7))],
    [K.ball, ...S.map(s => new THREE.SphereGeometry(0.062, 10, 6).translate(s * 0.87, 0.45, 1.982))], [K.orange, ...S.map(s => clip(s * 0.62, 0.45, 2.02, 0.027, 'x', 0.05))]], M.bumper);
  P.wheelGeo = roverWheel(T); P.flameAt = [[-0.18, 0.42, 2.10], [0.18, 0.42, 2.10]]; P.rearZ = 2.15;
  return P;
}
// its wheel, turned about x with its face to -x: a hoop of woven wire with treads across it that one sees through, on gilded spokes round the lid
// of a pan (the wire and the hoops take the tire level's material, the lid and the spokes keep their colours)
function roverWheel(T) {
  const S = [-1, 1], R = T.wheels[0].r, h = T.tireW / 2, PROF = [[0.335, -0.78], [0.396, -1], [0.438, -0.80], [0.450, 0], [0.438, 0.80], [0.396, 1], [0.335, 0.78]], N = 20, NT = 18, wire = [], hoop = (r, y, t, n, seg = 24) => new THREE.TorusGeometry(r, t, n, seg).rotateX(Math.PI / 2).translate(0, y * h, 0);
  for (let i = 0; i < N; i++) for (const s of S) wire.push(pipe(PROF.map(([r, y], j) => { const a = (i + s * (j - 3) * 0.5) / N * Math.PI * 2; return [Math.cos(a) * r, y * h, Math.sin(a) * r]; }), 0.0058, 0, 3, false, 0));
  for (const s of S) wire.push(hoop(0.436, s * 0.80, 0.009, 3)); // (they keep it round at the shoulders)
  for (let i = 0; i < NT; i++) for (const s of S) wire.push(slab(0.012, h * 0.98, 0.054, 0, 0, 0).rotateX(s * 0.40).rotateZ(s * 0.07).translate(R - 0.012, s * h * 0.46, 0).rotateY((i + 0.12) / NT * Math.PI * 2)); // a tread: two plates in an arrow
  const rim = S.map(s => hoop(0.332, s * 0.78, 0.015, 3)), lid = [[turn([[0, -0.72], [0.036, -0.72], [0.042, -0.62], [0.080, -0.60], [0.125, -0.42], [0.125, -0.30]].map(([r, y]) => [r, y * h]), 18), 0xf4ebd8], [turn([[0.125, -0.30 * h], [0, -0.30 * h]], 18), 0x47505a], [turn([[0, -0.90], [0.022, -0.90], [0.032, -0.82], [0.032, -0.70]].map(([r, y]) => [r, y * h]), 8), 0xe8682a]];
  for (let i = 0; i < 9; i++) for (const s of S) { const a = i / 9 * Math.PI * 2, b = a + s * 0.24; lid.push([pipe([[Math.cos(a + s * 0.10) * 0.10, -0.42 * h, Math.sin(a + s * 0.10) * 0.10], [Math.cos(b) * 0.332, -0.78 * h, Math.sin(b) * 0.332]], 0.011, 0, 3), 0xe9a92c]); }
  return { tire: along(merged(wire), 'x'), rim: along(merged(rim), 'x'), spokes: along(painted(lid), 'x') };
}


/* ---- assembling a car ---- */
// convex hull of all points of the given meshes, in car space (extreme points along 560 directions over the sphere)
function hullOf(objs, root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), v = new V3(), cells = new Map();
  for (const o of objs) if (!o.parent) o.updateMatrixWorld(true); // (pieces that stand in for the drawn ones)
  for (const o of objs) o.traverse(x => {
    if (!x.isMesh) return; const soft = x.userData.soft ?? -Infinity, pa = x.geometry.attributes.position; m.multiplyMatrices(inv, x.matrixWorld); // (soft: below this height it is rubber that gives way)
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(m); if (v.y < soft) continue; const k = `${Math.round(v.x * 25)},${Math.round(v.y * 25)},${Math.round(v.z * 25)}`; if (!cells.has(k)) cells.set(k, [v.x, v.y, v.z]); }
  });
  const Pts = [...cells.values()], keep = new Set(), ND = 560, ga = Math.PI * (3 - Math.sqrt(5));
  for (let j = 0; j < ND; j++) {
    const y = 1 - 2 * (j + 0.5) / ND, rr = Math.sqrt(1 - y * y), dx = Math.cos(ga * j) * rr, dz = Math.sin(ga * j) * rr;
    let best = 0, bv = -Infinity; for (let i = 0; i < Pts.length; i++) { const q = Pts[i], d = q[0] * dx + q[1] * y + q[2] * dz; if (d > bv) { bv = d; best = i; } }
    keep.add(best);
  }
  const hull = new Float32Array(keep.size * 3); let n = 0, maxX = 0, maxZ = 0;
  for (const i of keep) { const q = Pts[i]; hull.set(q, n * 3); n++; maxX = Math.max(maxX, Math.abs(q[0])); maxZ = Math.max(maxZ, Math.abs(q[2])); }
  return { hull, halfW: maxX, halfL: maxZ };
}
function minY(obj, root) {
  root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), v = new V3(); let lo = Infinity;
  obj.traverse(x => { if (!x.isMesh) return; const pa = x.geometry.attributes.position; m.multiplyMatrices(inv, x.matrixWorld); for (let i = 0; i < pa.count; i++) lo = Math.min(lo, v.fromBufferAttribute(pa, i).applyMatrix4(m).y); });
  return lo;
}

/* ---- the inventor at the wheel ---- */
// Seated on the car's seat (at: the hips, car space), hands on the steering wheel (wheel: its centre). One mesh in vertex
// colours for the body (work clothes, a leather flying cap, brass goggles pushed up, a red scarf) and one per arm, each
// turning at the shoulder: cheer(t) raises both arms over the head and waves them (t: seconds since the goal, 0 at rest).
const DRIVER_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05 });
function tint(g, hex) { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
const painted = list => mergeGeometries(list.map(([g, hex]) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return tint(g, hex); }));
function buildDriver(at, wheel) {
  const C = { jacket: 0x7a4a2a, trousers: 0x3b4150, skin: 0xd9a77e, cap: 0x4a2f1c, brass: 0xc9a248, lens: 0x2f5560, scarf: 0xc8322a, boot: 0x2a1d14 };
  const group = new THREE.Group(); group.name = 'driver'; group.position.set(at[0], at[1], at[2]);
  const limb = (a, b, r) => tubeBetween(a, b, r, 10);
  const parts = [];
  for (const s of [-1, 1]) { // legs: thighs forward along the seat, shins down to the floor, boots
    parts.push([limb([s * 0.1, 0.05, 0], [s * 0.11, 0.1, -0.36], 0.075), C.trousers], [new THREE.SphereGeometry(0.075, 10, 8).translate(s * 0.11, 0.1, -0.36), C.trousers]);
    parts.push([limb([s * 0.11, 0.1, -0.36], [s * 0.12, -0.24, -0.46], 0.06), C.trousers], [roundBox(0.1, 0.09, 0.2, 0.03, 1, 1, 1).translate(s * 0.12, -0.28, -0.5), C.boot]);
  }
  parts.push([roundBox(0.34, 0.16, 0.24, 0.06, 2, 1, 2).translate(0, 0.06, 0.02), C.trousers]); // hips
  parts.push([roundBox(0.36, 0.44, 0.22, 0.08, 2, 3, 2).rotateX(-0.12).translate(0, 0.3, 0.05), C.jacket]); // the jacket
  for (const s of [-1, 1]) parts.push([new THREE.SphereGeometry(0.075, 10, 8).translate(s * 0.19, 0.45, 0.03), C.jacket]); // shoulders
  parts.push([new THREE.CylinderGeometry(0.05, 0.055, 0.08, 10).translate(0, 0.53, 0.02), C.skin]); // neck
  parts.push([new THREE.TorusGeometry(0.07, 0.035, 8, 16).rotateX(Math.PI / 2).translate(0, 0.52, 0.02), C.scarf]); // the scarf
  parts.push([roundBox(0.09, 0.025, 0.3, 0.01, 1, 1, 2).rotateX(0.5).rotateZ(0.25).translate(0.07, 0.44, 0.17), C.scarf]); // its loose end
  parts.push([new THREE.SphereGeometry(0.115, 14, 10).translate(0, 0.65, 0), C.skin]); // head
  parts.push([new THREE.SphereGeometry(0.124, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52).translate(0, 0.655, 0.005), C.cap]); // leather flying cap
  for (const s of [-1, 1]) parts.push([roundBox(0.03, 0.1, 0.07, 0.012, 1, 1, 1).translate(s * 0.115, 0.6, 0.01), C.cap]); // ear flaps
  parts.push([new THREE.TorusGeometry(0.126, 0.012, 6, 24).rotateX(Math.PI / 2).rotateX(-0.25).translate(0, 0.7, 0.005), C.lens]); // goggle strap
  for (const s of [-1, 1]) { // goggles pushed up on the cap: brass rims, dark lenses
    parts.push([new THREE.CylinderGeometry(0.042, 0.042, 0.045, 14).rotateX(Math.PI / 2 - 0.5).translate(s * 0.047, 0.725, -0.095), C.brass]);
    parts.push([new THREE.CylinderGeometry(0.032, 0.032, 0.01, 14).rotateX(Math.PI / 2 - 0.5).translate(s * 0.047, 0.716, -0.116), C.lens]);
  }
  parts.push([new THREE.BoxGeometry(0.03, 0.012, 0.03).translate(0, 0.725, -0.1), C.brass]); // the goggles' bridge
  const body = new THREE.Mesh(painted(parts), DRIVER_MAT); body.name = 'driverBody'; body.castShadow = true; group.add(body);
  const head = new THREE.Object3D(); head.position.set(0, 0.65, 0); group.add(head);
  // arms: from the shoulder to the steering wheel's rim, straight; the hand at the end
  const arms = [], hands = [], Y = new V3(0, 1, 0), rest = [], up = [];
  for (const s of [-1, 1]) {
    const sh = new V3(s * 0.19, 0.45, 0.03), hand = new V3(wheel[0] - at[0] + s * 0.14, wheel[1] - at[1], wheel[2] - at[2] + 0.02);
    const L = clamp(hand.distanceTo(sh), 0.36, 0.62), g = new THREE.Group(); g.position.copy(sh); group.add(g);
    const geo = painted([[limb([0, 0, 0], [0, L - 0.05, 0], 0.048), C.jacket], [new THREE.CylinderGeometry(0.05, 0.05, 0.05, 10).translate(0, L - 0.07, 0), C.jacket], [new THREE.SphereGeometry(0.045, 10, 8).translate(0, L - 0.01, 0), C.skin]]);
    const m = new THREE.Mesh(geo, DRIVER_MAT); m.name = 'driverArm'; m.castShadow = true; g.add(m);
    const tip = new THREE.Object3D(); tip.position.set(0, L, 0); g.add(tip);
    rest.push(new THREE.Quaternion().setFromUnitVectors(Y, hand.clone().sub(sh).normalize()));
    up.push(new THREE.Quaternion().setFromUnitVectors(Y, new V3(s * 0.38, 1, -0.08).normalize()));
    g.quaternion.copy(rest[rest.length - 1]); arms.push(g); hands.push(tip);
  }
  const q = new THREE.Quaternion(), wave = new THREE.Quaternion(), Z = new V3(0, 0, 1);
  function cheer(t) {
    const k = t > 0 ? clamp(t / 0.35, 0, 1) : 0, e = k * k * (3 - 2 * k);
    arms.forEach((g, i) => {
      q.copy(rest[i]).slerp(up[i], e);
      if (e > 0) { wave.setFromAxisAngle(Z, Math.sin(t * 11 + i * Math.PI) * 0.35 * e); q.premultiply(wave); }
      g.quaternion.copy(q);
    });
  }
  return { group, head, hands, arms, cheer };
}

/* ---- the inventor as a person: MakeHuman's free body, dressed and seated (assets/driver/), with bones ---- */
// setDriverModel(data, tex): the packed figure (one skinned mesh, a group for each material) and its cloth photographs.
// Hands on the wheel's rim (they turn with it), on the knees while there is no wheel; tick() leans the body into a bend and
// lets the scarf's end fly; cheer(t) throws both arms up. If the file cannot be read, buildDriver's plain figure sits there.
let HUMAN = null;
export function setDriverModel(data, tex = {}) {
  const raw = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }, u16 = s => new Uint16Array(raw(s).buffer);
  const P = u16(data.p), U = u16(data.u), C = raw(data.c), n = P.length / 3, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) { pos[i] = data.o[i % 3] + P[i] * data.s; col[i] = (C[i] / 255) ** 2; } for (let i = 0; i < n * 2; i++) uv[i] = data.uo[i % 2] + U[i] * data.us;
  const g = new THREE.BufferGeometry(), at = (k, a, s, norm) => g.setAttribute(k, new THREE.BufferAttribute(a, s, norm));
  at('position', pos, 3); at('normal', new Int8Array(raw(data.n).buffer), 3, true); at('color', col, 3); at('uv', uv, 2); at('skinIndex', raw(data.bi), 4); at('skinWeight', raw(data.bw), 4, true);
  const names = Object.keys(data.i), ix = names.map(k => u16(data.i[k])), all = new Uint16Array(ix.reduce((s, a) => s + a.length, 0)); let o = 0;
  ix.forEach((a, k) => { all.set(a, o); g.addGroup(o, a.length, k); o += a.length; }); g.setIndex(new THREE.BufferAttribute(all, 1));
  const m = o => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), photo = (k, o) => m({ map: tex[k + '_diff'] || null, normalMap: tex[k + '_nor'] || null, ...o });
  const mats = { leather: photo('leather', { roughness: 0.55 }), denim: photo('denim', { roughness: 0.9 }), skin: m({ roughness: 0.62 }), cloth: m({ roughness: 0.95 }), brass: m({ roughness: 0.3, metalness: 0.9 }), glass: m({ roughness: 0.08, metalness: 0.5 }) };
  if (!tex.leather_diff) mats.leather.color.set(0xa9743f); if (!tex.denim_diff) mats.denim.color.set(0x5d7fa6);
  HUMAN = { g, mats: names.map(k => mats[k]), bones: data.bones };
}
export const dropDriverModel = () => { const h = HUMAN; HUMAN = null; return () => { HUMAN = h; }; }; // for a test of the plain one
const WHEEL0 = { y: 0.42, z: -0.48, tilt: -0.75, r: 0.16 }; // the wheel the figure was seated at, from the hips
function buildHuman(at, wheel, tilt) {
  const group = new THREE.Group(); group.name = 'driver'; group.position.set(at[0], at[1], at[2]);
  const B = {}, list = HUMAN.bones.map(b => { const o = new THREE.Bone(); o.name = b.n; B[b.n] = { o, p: b.p, at: new V3(...b.at), q: new THREE.Quaternion(), w: new V3() }; return o; });
  for (const b of Object.values(B)) { const p = b.p && B[b.p]; b.o.position.copy(b.at); if (p) { b.o.position.sub(p.at); p.o.add(b.o); } }
  const mesh = new THREE.SkinnedMesh(HUMAN.g, HUMAN.mats); mesh.name = 'driverBody'; mesh.castShadow = true; mesh.frustumCulled = false;
  mesh.add(B.hips.o); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(list)); group.add(mesh);
  const Q = () => new THREE.Quaternion(), X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1), head = new THREE.Object3D(); head.position.set(0, 0.1, 0); B.head.o.add(head);
  // world (in the figure's own space) place and turn of a bone from those above it
  const chain = b => { const p = b.p && B[b.p]; if (!p) { b.q.copy(b.o.quaternion); b.w.copy(b.at); return; } b.q.copy(p.q).multiply(b.o.quaternion); b.w.copy(b.at).sub(p.at).applyQuaternion(p.q).add(p.w); };
  const setQ = (b, q) => { b.o.quaternion.copy(B[b.p].q).invert().multiply(q); b.q.copy(q); }; // turn it to q as seen from outside
  const wc = new V3(wheel[0] - at[0], wheel[1] - at[1], wheel[2] - at[2]), ax = new V3(0, Math.sin(-tilt), Math.cos(tilt)), q0 = Q().setFromAxisAngle(X, tilt - WHEEL0.tilt), c0 = new V3(0, WHEEL0.y, WHEEL0.z);
  const arms = ['L', 'R'].map((s, i) => { const k = i ? 1 : -1, a = B['arm' + s], f = B['fore' + s], h = B['hand' + s], knee = B['shin' + s].at;
    return { k, a, f, h, u0: f.at.clone().sub(a.at), f0: h.at.clone().sub(f.at), grip: h.at.clone().sub(c0).applyQuaternion(q0), // the wrist from the wheel's middle
      knee: new V3(knee.x + k * 0.005, knee.y + 0.105, knee.z + 0.07), kneeQ: Q().setFromAxisAngle(Z, k * 1.35).premultiply(Q().setFromAxisAngle(X, -0.25)), upQ: Q().setFromAxisAngle(X, 1.25) }; });
  const l1 = arms[0].u0.length(), l2 = arms[0].f0.length(), t = new V3(), d = new V3(), pole = new V3(), el = new V3(), qa = Q(), qb = Q(), hq = Q(), tq = Q(), tmp = new V3();
  let hold = true, turn = 0, leanR = 0, leanP = 0, cheerK = 0, cheerT = 0, wind = 0, clock = 0;
  function reach(m) { // two bones to the wrist's place t, the elbow out and down (up at a cheer); the hand turned to hq
    chain(m.a); d.copy(t).sub(m.a.w); const L = Math.min(d.length(), (l1 + l2) * 0.997); d.normalize(); const c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1);
    pole.set(m.k * (0.55 + 0.6 * cheerK), -1 + 0.9 * cheerK, 0.1); pole.addScaledVector(d, -pole.dot(d)).normalize(); el.copy(d).multiplyScalar(l1 * c).addScaledVector(pole, l1 * Math.sqrt(1 - c * c));
    qa.setFromUnitVectors(tmp.copy(m.u0).normalize(), pole.copy(el).normalize()); setQ(m.a, qa); chain(m.f);
    tmp.copy(m.f0).applyQuaternion(qa).normalize(); pole.copy(d).multiplyScalar(L).sub(el).normalize(); qb.setFromUnitVectors(tmp, pole).multiply(qa); setQ(m.f, qb); setQ(m.h, hq);
  }
  function pose() {
    B.spine.o.quaternion.setFromAxisAngle(Z, -leanR * 0.10).multiply(qa.setFromAxisAngle(X, -leanP * 0.08)); B.chest.o.quaternion.copy(B.spine.o.quaternion).multiply(qa.setFromAxisAngle(Y, -leanR * 0.10));
    B.head.o.quaternion.setFromAxisAngle(Y, -leanR * 0.28).multiply(qa.setFromAxisAngle(Z, leanR * 0.10)).multiply(qb.setFromAxisAngle(X, leanP * 0.10 + 0.22 * cheerK));
    for (const s of ['L', 'R']) B['clav' + s].o.quaternion.setFromAxisAngle(Z, (s === 'L' ? -1 : 1) * 0.45 * cheerK);
    for (const b of Object.values(B)) chain(b);
    arms.forEach((m, i) => {
      if (hold) { qa.setFromAxisAngle(ax, -turn); t.copy(m.grip).applyQuaternion(qa).add(wc); hq.copy(qa).multiply(q0); } else { t.copy(m.knee); hq.copy(m.kneeQ); }
      if (cheerK > 0) { const w = Math.sin(cheerT * 11 + i * Math.PI) * 0.10; tmp.set(m.k * (0.30 + w), 1.06 - Math.abs(w) * 0.3, -0.06); tmp.lerpVectors(t, tmp, cheerK); tmp.z -= 0.18 * Math.sin(Math.PI * cheerK); t.copy(tmp); hq.slerp(tq.setFromAxisAngle(Z, -w * 2).multiply(m.upQ), cheerK); }
      reach(m); });
  }
  // the scarf's loose end: over the seat's back, hanging when the car stands, flying straight out behind at speed
  const N = 9, sg = new THREE.PlaneGeometry(1, 1, 2, N - 1), sp = sg.attributes.position, scarf = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0xa8201a, roughness: 0.95, side: THREE.DoubleSide })); scarf.name = 'driverScarf'; scarf.castShadow = true; scarf.frustumCulled = false; group.add(scarf);
  function fly() {
    const fl = clamp(wind / 9, 0, 1); let y = 0.60, z = 0.105, x = 0.055, a = 0.35;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), w = 0.043 * (1 + 0.25 * u), wave = fl * u * 0.05 * Math.sin(clock * (9 + wind * 0.5) - i * 0.95), roll = fl * 0.6 * Math.sin(clock * 7 - i * 0.7) * u;
      for (let j = 0; j < 3; j++) { const e = j - 1; sp.setXYZ(i * 3 + j, x + e * w * Math.cos(roll) + wave * 0.6, y + wave + e * w * Math.sin(roll) + (e ? 0 : 0.006), z + 0.004 * e); }
      a = i < 3 ? 0.35 - 0.12 * i : lerp1(-1.35, 0.05 + 0.12 * Math.sin(clock * 3), fl); y += Math.sin(a) * 0.066; z += Math.cos(a) * 0.066; if (z < 0.33) y = Math.max(y, 0.628);
    }
    sp.needsUpdate = true; sg.computeVertexNormals();
  }
  const lerp1 = (a, b, k) => a + (b - a) * k;
  function cheer(s) { cheerT = s; const k = s > 0 ? clamp(s / 0.35, 0, 1) : 0, e = k * k * (3 - 2 * k); if (e === 0 && cheerK === 0) return; cheerK = e; pose(); }
  // v: speed; steer -1..1 (right +); air: { pitch } while the finger tips the nose. Returns how far the wheel is turned
  function tick(dt, v = 0, steer = 0, air = null) {
    clock += dt; wind += (v - wind) * (1 - Math.exp(-4 * dt)); const e = 1 - Math.exp(-9 * dt), r = steer, p = air ? air.pitch : 0;
    turn += ((hold ? steer * 0.8 : 0) - turn) * e; leanR += (clamp(r, -1, 1) - leanR) * e; leanP += (p - leanP) * e; pose(); fly(); return turn;
  }
  const setHold = on => { hold = on; pose(); };
  pose(); fly();
  return { group, head, hands: arms.map(m => { const o = new THREE.Object3D(); o.position.set(0, 0, -0.08); m.h.o.add(o); return o; }), arms: arms.map(m => m.a.o), cheer, tick, setHold, body: mesh, human: true, dispose: () => mesh.skeleton.dispose() };
}

// swap[piece]: an Object3D to use instead of the code-built piece (frame, seat, engine, blower, exhaust, wheel, wing, bottle, panels, glass, bumperF, bumperR)
export function buildCar(type, swap = {}) {
  const T = CAR_TYPES[type]; if (!T) throw new Error('no car type ' + type);
  const M = materials(T), P0 = ({ buggy: buggyPieces, fourby: fourbyPieces, rally: rallyPieces, sports: sportsPieces, rover: roverPieces }[type] || pickupPieces)(T, M), cad = CAD && type === 'buggy', P = cad ? cadBuggyPieces(T, M, P0) : P0, group = new THREE.Group(); group.name = 'car-' + type;
  const use = (name, built) => { if (!swap[name]) return built; const o = swap[name]; if (built && built.position) o.position.add(built.position); return o; };
  const frame = use('frame', P.frame), seat = use('seat', P.seat), engine = use('engine', P.engine), blower = use('blower', P.blower), exhaust = use('exhaust', P.exhaust);
  const wing = use('wing', P.wing), bumperF = use('bumperF', P.bumperF), bumperR = use('bumperR', P.bumperR);
  const bottles = swap.bottle ? P.bottles.map((b, i) => { const o = i ? swap.bottle.clone() : swap.bottle; o.position.copy(b.position); o.name = b.name; return o; }) : P.bottles;
  group.add(frame, seat, P.column, P.steer, engine, blower, exhaust, wing, bumperF, bumperR, ...bottles);
  let panels = P.panels, glass = P.glass;
  if (swap.panels) panels = [['panels', 0.85, swap.panels]];
  if (swap.glass) glass = [['glass', swap.glass]];
  for (const [, , o] of panels) group.add(o);
  for (const [, o] of glass) group.add(o);
  const wgeo = swap.wheel ? null : P.wheelGeo || wheelGeo(T, M, type === 'buggy' ? 22 : 16);
  const wheels = T.wheels.map((w, i) => { const o = makeWheel(T, M, i, wgeo, swap.wheel); group.add(o); return { o, pos0: o.position.clone() }; });
  const wheelAt = [P.steer.position.x, P.steer.position.y, P.steer.position.z], driver = HUMAN ? buildHuman(P.driverAt, wheelAt, P.steer.rotation.x) : buildDriver(P.driverAt, wheelAt); group.add(driver.group);
  const flames = P.flameAt.map(([x, y, z]) => { const f = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.5, 12).translate(0, 0.25, 0).rotateX(Math.PI / 2), M.flame); f.position.set(x, y, z); f.visible = false; group.add(f); return f; });
  // the physics shape: the whole car's outline (frame, seat, engine, every panel, glass and bumper), the same at every level
  // (the 3D Builds buggy drives on the code-built one's outline: a new look, the same car)
  const { hull, halfW, halfL } = cad ? hullOf([P0.frame, P0.seat, P0.engine, P0.bumperF, P0.bumperR, ...P0.panels.map(p => p[2]), ...P0.glass.map(g => g[1])], group) : hullOf([frame, seat, engine, bumperF, bumperR, ...panels.map(p => p[2]), ...glass.map(g => g[1])], group);
  const shape = { hull, wheels: T.wheels.map(w => ({ ...w })), halfW, halfL, bodyMinY: minY(cad ? P0.frame : frame, group), mass: T.mass, com: { ...T.com }, inertia: { ...T.inertia }, susp: { ...T.susp }, chains: T.chains || 0, steady: T.steady || 0 };
  // parts that can break off, with the level they appear at: the body grows over its first five levels (1 hood, 2 sides,
  // 3 roof, 4 glass and lights, 5 bumpers), the engine over four (1 block, 2 exhaust, 4 blower), the handle over three (1 wheel, 3 wing)
  const body = n => lv => lv.body >= n;
  const BODY_FIT = { hood: 1, grille: 1, panels: 1, sideL: 2, sideR: 2, fenderL: 2, fenderR: 2, doorL: 2, doorR: 2, bedL: 2, bedR: 2, tailgate: 2, roof: 3 };
  const parts = [
    ...wheels.map((w, i) => ({ id: 'wheel' + ['FL', 'FR', 'RL', 'RR'][i], hp: 3.2, kind: 'part', objs: [w.o], fit: lv => lv.tire >= 1 })),
    { id: 'wing', hp: 1.6, kind: 'part', objs: [wing], fit: lv => lv.handle >= 3 },
    ...bottles.map((b, i) => ({ id: 'bottle' + i, hp: 2.0, kind: 'part', objs: [b], fit: lv => i < Math.min(3, boostsOf(lv)) })),
    { id: 'exhaust', hp: 0.5, kind: 'part', objs: [exhaust], fit: lv => lv.engine >= 2 },
    { id: 'blower', hp: 1.1, kind: 'part', objs: [blower], fit: lv => lv.engine >= 4 },
    { id: 'bumperF', hp: 0.6, kind: 'part', objs: [bumperF], fit: body(5) }, { id: 'bumperR', hp: 0.6, kind: 'part', objs: [bumperR], fit: body(5) },
    ...glass.map(([id, o]) => ({ id, hp: 0.5, kind: 'glass', objs: [o], fit: body(4) })),
    ...panels.map(([id, hp, o]) => ({ id, hp, kind: 'part', objs: [o], fit: body(BODY_FIT[id] ?? 1) })),
  ];
  // the meshes that take their part's tier material: the code-built pieces in the car's own materials (swapped pieces,
  // glass, lights, the frame, the seat and the dark trim keep theirs); the handle's steering wheel and wing are all its own
  const tiered = [], uvDone = new Set();
  const tag = (objs, part, role, mats) => { for (const o of objs) o.traverse(m => {
    if (!m.isMesh || !mats.includes(m.material)) return;
    if (!uvDone.has(m.geometry)) { boxUV(m.geometry); uvDone.add(m.geometry); }
    tiered.push({ m, part, role, mat0: m.material });
  }); };
  tag([...panels.map(p => p[2]), bumperF, bumperR], 'body', 'body', [M.paint, M.bumper]);
  tag(wheels.map(w => w.o), 'tire', 'wheel', [M.rubber, M.rim]);
  tag([engine, blower, exhaust], 'engine', 'engine', [M.engine, M.chrome, M.accent]);
  tag([P.steer, wing], 'handle', 'handle', [M.dark]);
  tag(bottles, 'nitro', 'nitro', [M.nitro]);
  const dentables = []; for (const [, , o] of panels) o.traverse(x => { if (x.isMesh && x.geometry.attributes.position.count >= 200) dentables.push(x); });
  const shownLv = { engine: 0, tire: 0, handle: 0, nitro: 0, body: 0 };
  // what is bought shows, in each part's own tier material (the material replaces the type's paint colour)
  // the tire level's wheels: bigger (wheelKOf), and on longer, softer springs they hang lower under the frame at rest
  // (by `hang`, the physics' rest spring length over the bare car's); the arms and shocks reach down to the hubs
  const legMeshes = []; frame.traverse(o => { if (o.isMesh && o.userData.follow) legMeshes.push(o); });
  const restOf = s => s.rest - 2.2 / s.stiffness, model = { hang: 0 };
  function setLevel(lv) {
    for (const k in shownLv) shownLv[k] = lv[k] || 0;
    const tires = (lv.tire || 0) > 0, k = tires ? wheelKOf(lv) : 1;
    model.hang = tires ? restOf(suspFor(T.susp, lv)) - restOf(T.susp) : 0;
    for (const w of wheels) { w.o.scale.setScalar(k); for (const c of w.o.children) if (c.name === 'chain') c.visible = lv.tire >= 3; } // (snow chains: the 4x4's)
    for (const m of legMeshes) {
      const pa = m.geometry.attributes.position, a = pa.array, b = m.userData.base, f = m.userData.follow;
      for (let i = 0; i < f.length; i++) a[i * 3 + 1] = b[i * 3 + 1] - model.hang * f[i];
      pa.needsUpdate = true; m.geometry.computeBoundingSphere();
    }
    for (const p of parts) { const on = p.fit(lv); for (const o of p.objs) o.visible = on; }
    engine.visible = lv.engine >= 1; P.steer.visible = lv.handle >= 1; if (driver.setHold) driver.setHold(lv.handle >= 1);
    blower.scale.setScalar(lv.engine >= 10 ? 1.3 : 1); wing.scale.setScalar(lv.handle >= 8 ? 1.3 : 1);
    for (const l of P.lights) l.visible = lv.body >= 4;
    for (const t of tiered) { const k = tierOfLevel(shownLv[t.part]); t.m.material = k >= 0 ? tierMat(k, t.role) : t.mat0; }
  }
  // the tier a part is shown in: -1 not fitted, 0 paper ... 7 dark matter
  const tierOf = id => tierOfLevel(shownLv[id] || 0);
  setLevel({ engine: 0, tire: 0, handle: 0, nitro: 0, body: 0 });
  return Object.assign(model, { steer: P.steer, type, group, shape, wheels, parts, dentables, flames, driver, rearZ: P.rearZ, setLevel, tierOf, materials: M });
}

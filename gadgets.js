// The skill tree's gadgets as they are seen: bolted onto the car, folded while they rest, at work when the physics says so.
// The game says how far each one is at work (st, all 0..1); the tree screen plays the same acts on the standing car.
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';

export const GADGETS = ['jet', 'wing', 'spring', 'blade', 'spare', 'wave', 'magnet', 'chest', 'kit'];
// where they sit on each car (m): roof: the top of the cage, nose: the top of the bonnet, tail: how far back the last thing is;
// jet, mag, kit: a jet's and the magnet's place along it, the tool box's across it, where another thing stands in the usual one
const MOUNT = { buggy: { roof: 1.6, nose: 0.95, tail: 2.02 }, fourby: { roof: 2.2, nose: 1.28, tail: 2.3 }, rally: { roof: 1.6, nose: 1.12, tail: 2.1 }, sports: { roof: 1.5, nose: 0.98, tail: 2.2, mag: -0.24 }, rover: { roof: 1.68, nose: 0.94, tail: 2.12, jet: 0.36, kit: 0.05 } };
const pi = Math.PI, lerp = (a, b, k) => a + (b - a) * k;
const M4 = new THREE.Matrix4(), QE = new THREE.Quaternion(), EU = new THREE.Euler(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3();
const at = (geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => { const g = geo.index ? geo.toNonIndexed() : geo; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g.applyMatrix4(M4.compose(P3.set(...p), QE.setFromEuler(EU.set(...r)), S3.set(...s))); };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 14, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open), ball = r => new THREE.SphereGeometry(r, 14, 9), ring = (r, t, arc = pi * 2) => new THREE.TorusGeometry(r, t, 8, 20, arc);
class Coil extends THREE.Curve { constructor(r, h, n) { super(); this.r = r; this.h = h; this.n = n; } getPoint(t, o = new THREE.Vector3()) { const a = t * pi * 2 * this.n; return o.set(this.r * Math.cos(a), -this.h * t, this.r * Math.sin(a)); } }

export function createGadgets(type, shape) {
  const group = new THREE.Group(), hw = shape.halfW, hl = shape.halfL, m = MOUNT[type] || MOUNT.buggy, G = {}, mats = {}, own = [];
  const mat = (id, color, o = {}) => { const q = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o }); q.userData = { e: q.emissive.clone() }; (mats[id] = mats[id] || []).push(q); own.push(q); return q; };
  const mesh = (parent, q, ...geos) => { const g = geos.length > 1 ? mergeGeometries(geos) : geos[0]; own.push(g); const o = new THREE.Mesh(g, q); o.castShadow = true; parent.add(o); return o; };
  const sub = (parent, x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };
  for (const id of GADGETS) { G[id] = sub(group); G[id].visible = false; }
  const flameM = new THREE.MeshBasicMaterial({ color: 0xffa02a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }), coreM = new THREE.MeshBasicMaterial({ color: 0xfff2b8, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }); own.push(flameM, coreM);

  // jet: old copper boilers with a flared nozzle, one more with each level
  const jets = [], flames = [];
  { const cop = mat('jet', 0xc9793a, { metalness: 0.75, roughness: 0.32 }), dark = mat('jet', 0x2b2f36, { metalness: 0.5 }), z = m.jet ?? 0.6;
    for (let i = 0; i < 3; i++) { const j = sub(G.jet, 0, m.roof + 0.24, z); jets.push(j);
      mesh(j, cop, at(cyl(0.21, 0.21, 0.8, 18), [0, 0, 0], [pi / 2, 0, 0]), at(ball(0.21), [0, 0, -0.4]));
      mesh(j, dark, at(ring(0.22, 0.03), [0, 0, -0.24]), at(ring(0.22, 0.03), [0, 0, 0.24]), at(cyl(0.15, 0.26, 0.28, 18), [0, 0, 0.52], [-pi / 2, 0, 0]), at(box(0.1, 0.24, 0.5), [0, -0.24, 0]));
      const f = mesh(j, flameM, at(new THREE.ConeGeometry(0.21, 1.5, 12, 1, true), [0, 0, 0.75], [pi / 2, 0, 0])), c = mesh(j, coreM, at(new THREE.ConeGeometry(0.12, 0.8, 10, 1, true), [0, 0, 0.4], [pi / 2, 0, 0])); for (const o of [f, c]) { o.position.z = 0.64; o.castShadow = false; o.visible = false; flames.push(o); } } }
  // wings: cloth on wooden ribs; they stand folded over the roof and open in the air
  const wings = [];
  { const cloth = mat('wing', 0xf3e3bd, { side: THREE.DoubleSide, roughness: 0.9 }), wood = mat('wing', 0x9a6232, { roughness: 0.8 }), patch = mat('wing', 0x3f86c9, { roughness: 0.9 });
    const sh = new THREE.Shape(); sh.moveTo(0, -0.62); sh.lineTo(2.5, -0.30); sh.quadraticCurveTo(2.85, 0.05, 2.5, 0.42); sh.lineTo(1.9, 0.52); sh.lineTo(1.3, 0.62); sh.lineTo(0, 0.72); const cg = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false });
    for (const s of [-1, 1]) { const w = sub(G.wing, s * 0.42, m.roof - 0.02, 0.1); w.userData.s = s; wings.push(w);
      mesh(w, cloth, at(cg.clone(), [0, 0, 0], [pi / 2, 0, 0])); mesh(w, wood, at(box(0.05, 0.07, 1.3), [0.5, 0.02, 0.03]), at(box(0.05, 0.07, 1.1), [1.2, 0.02, 0.08]), at(box(0.05, 0.07, 0.86), [1.9, 0.02, 0.1]), at(cyl(0.045, 0.035, 2.6, 8), [1.27, 0.03, -0.46], [0, -0.125, pi / 2]), at(cyl(0.05, 0.05, 1.3, 8), [0, -0.02, 0.05], [pi / 2, 0, 0])); mesh(w, patch, at(box(0.42, 0.02, 0.34), [1.55, 0.03, 0.12], [0, 0.3, 0])); } }
  // springs under the floor: pressed flat until they throw the car up
  const coils = [];
  { const blue = mat('spring', 0x3fb4e0, { metalness: 0.35, roughness: 0.35 }), steel = mat('spring', 0xb9c2cc, { metalness: 0.8, roughness: 0.3 }); for (const z of [-hl * 0.5, hl * 0.5]) { const c = sub(G.spring, 0, 0.34, z); coils.push(c); c.userData.coil = mesh(c, blue, at(new THREE.TubeGeometry(new Coil(0.25, 1, 5), 90, 0.05, 7))); c.userData.foot = mesh(c, steel, at(cyl(0.34, 0.34, 0.07, 18))); } }
  // blade: a bent plate before the nose, hollow to the front, striped along its top, a steel lip at its foot
  { const yel = mat('blade', 0xf7b81e, { roughness: 0.5, metalness: 0.25 }), steel = mat('blade', 0xcfd6de, { metalness: 0.8, roughness: 0.28 }), dark = mat('blade', 0x23262d, { roughness: 0.6 }), w = 2 * hw + 0.4, b = sub(G.blade, 0, 0, -hl - 0.12); G.blade.userData.b = b;
    const f = new THREE.Shape(); f.moveTo(0.42, 0.12); f.quadraticCurveTo(0.1, 0.5, 0.34, 0.98); f.lineTo(0.26, 1.0); f.quadraticCurveTo(0, 0.5, 0.34, 0.1); f.closePath(); // (x: ahead, y: up)
    const plate = (d, x) => at(new THREE.ExtrudeGeometry(f, { depth: d, bevelEnabled: false, curveSegments: 10 }), [x, 0, 0], [0, pi / 2, 0]), n = 9; mesh(b, yel, plate(w, -w / 2), ...Array.from({ length: n }, (_, i) => i % 2 ? null : at(box(w / n, 0.15, 0.09), [-w / 2 + w / n * (i + 0.5), 1.05, -0.3])).filter(Boolean));
    mesh(b, dark, ...Array.from({ length: n }, (_, i) => i % 2 ? at(box(w / n, 0.15, 0.092), [-w / 2 + w / n * (i + 0.5), 1.05, -0.3]) : null).filter(Boolean), ...[-1, 1].map(s => at(box(0.1, 0.13, 0.5), [s * hw * 0.6, 0.5, 0.02]))); mesh(b, steel, at(box(w + 0.04, 0.12, 0.14), [0, 0.13, -0.42]), ...[-1, 1].map(s => at(box(0.05, 0.9, 0.34), [s * w / 2, 0.55, -0.26]))); }
  // spare wheels: one at the back, one on each side
  const spares = [];
  { const rub = mat('spare', 0x23262c, { roughness: 0.9 }), rim = mat('spare', 0xd8a13a, { metalness: 0.6, roughness: 0.35 }); const at3 = [[0, m.roof * 0.62, m.tail + 0.2, 0], [-(hw + 0.16), m.roof * 0.66, 0.35, pi / 2], [hw + 0.16, m.roof * 0.66, 0.35, pi / 2]]; if (type === 'fourby') at3.push(at3.shift()); // (it has one of its own at the back)
    for (const [x, y, z, ry] of at3) { const o = sub(G.spare, x, y, z); o.rotation.y = ry; spares.push(o); mesh(o, rub, at(ring(0.27, 0.12))); mesh(o, rim, at(cyl(0.2, 0.2, 0.14, 16), [0, 0, 0], [pi / 2, 0, 0]), at(box(0.44, 0.07, 0.17)), at(box(0.07, 0.44, 0.17))); } }
  // rams on both sides: they slam down when the car lands and send the wave out
  const rams = [];
  { const org = mat('wave', 0xff6a2d, { roughness: 0.45, metalness: 0.25 }), steel = mat('wave', 0xc4ccd6, { metalness: 0.85, roughness: 0.22 }), dark = mat('wave', 0x2b2f36, { metalness: 0.5 }); for (const s of [-1, 1]) { const r = sub(G.wave, s * (hw + 0.1), 0.62, -0.15); mesh(r, org, at(cyl(0.15, 0.15, 0.62, 16), [0, 0.24, 0])); mesh(r, dark, at(cyl(0.17, 0.17, 0.07, 16), [0, -0.06, 0]), at(cyl(0.17, 0.17, 0.07, 16), [0, 0.54, 0]), at(box(0.3, 0.1, 0.16), [-s * 0.2, 0.3, 0])); const f = sub(r); mesh(f, steel, at(cyl(0.08, 0.08, 0.7, 12), [0, 0.2, 0])); mesh(f, dark, at(cyl(0.27, 0.3, 0.1, 18), [0, -0.17, 0])); rams.push(f); } }
  // magnet on a post over the bonnet
  const mag = sub(G.magnet, 0, m.roof + 0.42, m.mag ?? -0.5); // (over the front bar of the roof)
  { const red = mat('magnet', 0xd9352b), tip = mat('magnet', 0xe9edf2, { metalness: 0.7, roughness: 0.25 }), dark = mat('magnet', 0x2b2f36, { metalness: 0.5 }), h = sub(mag); G.magnet.userData.h = h; h.rotation.x = pi * 0.42; mesh(h, red, at(ring(0.3, 0.1, pi)), ...[-1, 1].map(s => at(cyl(0.1, 0.1, 0.24, 12), [s * 0.3, -0.12, 0]))); mesh(h, tip, ...[-1, 1].map(s => at(cyl(0.102, 0.102, 0.16, 12), [s * 0.3, -0.31, 0]))); mesh(mag, dark, at(cyl(0.04, 0.05, 0.75, 8), [0, -0.32, 0.18])); }
  // mast that calls the chests in: a dish and a gold flag for every level
  const flags = [];
  { const wood = mat('chest', 0x8a5a33, { roughness: 0.8 }), gold = mat('chest', 0xffc02a, { metalness: 0.4, roughness: 0.4, side: THREE.DoubleSide, emissive: 0x3a2400 }), p = sub(G.chest, -hw * 0.72, m.roof * 0.6, hl * 0.72); mesh(p, wood, at(cyl(0.035, 0.045, 1.9, 8), [0, 0.95, 0]), at(ball(0.07), [0, 1.93, 0])); const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(0.62, 0.14); f.lineTo(0, 0.3); for (let i = 0; i < 3; i++) { const o = sub(p, 0.03, 1.55 - 0.36 * i, 0); mesh(o, gold, at(new THREE.ShapeGeometry(f), [0, 0, 0], [0, 0, 0])); flags.push(o); } }
  // the red tool box on the bonnet
  { const red = mat('kit', 0xd9352b, { roughness: 0.45 }), steel = mat('kit', 0xdfe5ec, { metalness: 0.7, roughness: 0.3 }), b = sub(G.kit, m.kit ?? 0.42, m.nose + 0.03, -hl * 0.52); mesh(b, red, at(box(0.62, 0.26, 0.34), [0, 0.13, 0])); const lid = sub(b, 0, 0.26, 0.17); G.kit.userData.lid = lid; mesh(lid, red, at(box(0.64, 0.1, 0.36), [0, 0.05, -0.17])); mesh(lid, steel, at(ring(0.11, 0.022, pi), [0, 0.1, -0.17]), at(box(0.1, 0.12, 0.03), [0, 0.0, -0.36])); mesh(b, steel, at(box(0.64, 0.05, 0.35), [0, 0.13, 0])); }

  let lv = {}, ghostId = null;
  const SIZE = { wing: [0.78, 0.92, 1.08], magnet: [0.85, 1.1, 1.4], blade: [0.8, 1, 1.18], wave: [0.85, 1.05, 1.3], kit: [0.9, 1.1, 1.35] };
  // levels: { id: 0..3 }; ghost: the gadget looked at that is not bought yet: seen through, as it would be
  function show(levels, ghost = null) {
    lv = levels; ghostId = ghost && !(lv[ghost] > 0) ? ghost : null;
    for (const id of GADGETS) { const g = id === ghostId, l = g ? 1 : Math.min(3, lv[id] || 0); G[id].visible = l > 0; for (const q of mats[id]) { q.transparent = g; q.opacity = g ? 0.5 : 1; q.depthWrite = !g; if (g) q.emissive.setHex(0x1d5f9a); else q.emissive.copy(q.userData.e); q.needsUpdate = true; } if (!l) continue; const k = (SIZE[id] || [1, 1, 1])[l - 1];
      if (id === 'jet') { jets.forEach((j, i) => { j.visible = i < l; j.position.x = (i - (l - 1) / 2) * 0.5; }); } if (id === 'wing') for (const w of wings) w.userData.k = k; if (id === 'magnet') mag.scale.setScalar(k); if (id === 'blade') G.blade.userData.b.scale.set(1, k, k); if (id === 'spare') spares.forEach((o, i) => { o.visible = i < l; }); if (id === 'chest') flags.forEach((o, i) => { o.visible = i < l; }); if (id === 'wave') for (const f of rams) f.parent.scale.set(k, 1, k); if (id === 'kit') G.kit.children[0].scale.setScalar(k); }
  }
  // st: jet (burning), wing (open), spring (stretched), wave (rams down), blade (shoved), magnet (pulling), kit (open), spare (left)
  function tick(t, st) {
    const j = st.jet || 0; for (const f of flames) { f.visible = j > 0; if (j > 0) f.scale.set(0.8 + 0.3 * j, 0.8 + 0.3 * j, j * (0.85 + 0.35 * Math.sin(t * 71 + f.id))); }
    const o = st.wing || 0; for (const w of wings) { const s = w.userData.s, k = w.userData.k || 1; w.rotation.z = s * lerp(1.42, 0.14 + 0.03 * Math.sin(t * 9), o); w.scale.set(s * k * lerp(0.42, 1, o), 1, k * lerp(0.8, 1, o)); }
    const h = lerp(0.1, 1.05, st.spring || 0); for (const c of coils) { c.userData.coil.scale.y = h; c.userData.foot.position.y = -h; }
    for (const f of rams) f.position.y = -0.42 * (st.wave || 0); G.blade.userData.b.rotation.x = -0.22 * (st.blade || 0);
    G.magnet.userData.h.scale.setScalar(1 + 0.18 * (st.magnet || 0) * Math.abs(Math.sin(t * 16))); G.kit.userData.lid.rotation.x = 1.9 * (st.kit || 0);
    if (lv.spare && !ghostId && st.spare !== undefined) spares.forEach((q, i) => { q.visible = i < st.spare; });
    flags.forEach((f, i) => { f.rotation.y = 0.25 * Math.sin(t * 6 + i) - 1.2 * (st.wind || 0); });
  }
  tick(0, {});
  return { group, parts: G, show, tick, levels: () => lv, dispose() { for (const q of own) q.dispose(); } };
}

// a chest on a parachute: drops by drop (1: high up, 0: on the ground), open: its lid
export function createChest() {
  const group = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: 0x9a6232, roughness: 0.75 }), gold = new THREE.MeshStandardMaterial({ color: 0xffc02a, metalness: 0.55, roughness: 0.32, emissive: 0x4a3000 }), cloth = new THREE.MeshStandardMaterial({ color: 0xff5a3c, roughness: 0.85, side: THREE.DoubleSide }), white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }), rope = new THREE.MeshBasicMaterial({ color: 0x5b4a3a });
  const add = (p, q, ...g) => { const o = new THREE.Mesh(g.length > 1 ? mergeGeometries(g) : g[0], q); o.castShadow = true; p.add(o); return o; };
  add(group, wood, at(box(1.1, 0.6, 0.75), [0, 0.3, 0])); add(group, gold, ...[-0.42, 0.42].map(x => at(box(0.12, 0.64, 0.79), [x, 0.31, 0])), at(box(1.14, 0.09, 0.79), [0, 0.58, 0])); const lid = new THREE.Group(); lid.position.set(0, 0.62, -0.37); group.add(lid); add(lid, wood, at(new THREE.CylinderGeometry(0.375, 0.375, 1.1, 14, 1, false, 0, pi), [0, 0, 0.37], [0, 0, pi / 2])); add(lid, gold, ...[-0.42, 0.42].map(x => at(new THREE.CylinderGeometry(0.395, 0.395, 0.12, 14, 1, false, 0, pi), [x, 0, 0.37], [0, 0, pi / 2])), at(box(0.2, 0.26, 0.08), [0, -0.02, 0.76]));
  const chute = new THREE.Group(); chute.position.y = 0.7; group.add(chute); for (let i = 0; i < 8; i++) add(chute, i % 2 ? white : cloth, at(new THREE.SphereGeometry(1.35, 4, 6, i * pi / 4, pi / 4, 0, pi * 0.45), [0, 1.7, 0])); add(chute, rope, ...[0, 1, 2, 3].map(i => { const a = i * pi / 2 + pi / 4, l = 2.15; return at(cyl(0.015, 0.015, l, 4), [Math.cos(a) * 0.68, l * 0.45, Math.sin(a) * 0.68], [Math.sin(a) * 0.62, 0, -Math.cos(a) * 0.62]); }));
  return { group, set(open, chuteK) { lid.rotation.x = -2 * open; chute.visible = chuteK > 0.02; chute.scale.setScalar(Math.max(0.02, chuteK)); } };
}
// the ring that runs over the ground when the car lands (r: how far it is, k: how much of it is left)
export function createShock() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), o = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48).rotateX(-pi / 2), mat), wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.94, 0.5, 48, 1, true).translate(0, 0.25, 0), mat); o.add(wall); o.visible = false; o.frustumCulled = false; return { group: o, set(r, k) { o.visible = k > 0; o.scale.set(r, 1, r); mat.opacity = 0.75 * k; } };
}

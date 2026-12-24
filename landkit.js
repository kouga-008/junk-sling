// What the drawing of every connected land shares (landview.js the wasteland, snowview.js the snow country): the land's own frame,
// solid pieces gathered by material and merged, the ground made in pieces as it comes near, things drawn by the hundred, the goal
// lines, what is broken off and falls. One kit per land; nothing here knows which land it is.
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import { D_MIN, mulberry32 } from './places.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const V3 = THREE.Vector3, UP = new V3(0, 1, 0), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), S3 = new V3(), P3 = new V3(), E = new THREE.Euler();
// L: the land's data (land.js, snow.js); P: its pack. edge(d, x): the ground's third road number;
// gone(z): is there no ground where the third road number is z (the sky's: nothing is drawn there)
// see: how far each named kind of thing is drawn; pick: the list a breakable thing's id letter stands for
let checks = null; // the goals' black and white, one picture for every land (three's shadow pass holds on to the last picture it saw, so one made for each land would never be freed)
export function makeKit({ scene, phGeo, aniso, pmrem }, L, { P, edge, see: SEE, pick, gone = null }) {
  const R = L.master(), H = L.heightAt; let yaw = 0;
  const root = new THREE.Group(); root.name = 'land'; scene.add(root);
  const at = (d, x, y) => R.point(d, x, y, new V3()), on = (d, x, up = 0) => at(d, x, H(d, x) + up), dMax = R.len - 2;
  const own = []; // the pictures drawn for this land alone
  const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; own.push(t); return t; };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  const uTime = { value: 0 };
  /* ---- static pieces are gathered by material and 60 m stretch, then merged ---- */
  const bins = {};
  const add = (geo, mat, m) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); P3.setFromMatrixPosition(m); const key = mat.uuid + ':' + Math.floor(-P3.z / 60); (bins[key] = bins[key] || { mat, list: [] }).list.push(g); };
  const mtx = (p, ry = 0, rx = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(E.set(rx, ry, rz, 'YXZ')), typeof s === 'number' ? new V3(s, s, s) : s);
  const boxG = (w, h, l, t = 1.6) => { const g = new THREE.BoxGeometry(w, h, l), p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)) > 0.5, ay = Math.abs(n.getY(i)) > 0.5; u.setXY(i, (ax ? p.getZ(i) : p.getX(i)) / t, (ay ? p.getZ(i) : p.getY(i)) / t); } return g; };
  // a building's frame: local x right of the road, y up, z back toward the start
  const frame = (d, x, yaw = 0, y) => { const o = mtx(at(d, x, y ?? H(d, x)), R.TH(d) + yaw); const f = (geo, mat, px, py, pz, ry = 0, rx = 0, rz = 0) => add(geo, mat, o.clone().multiply(mtx(new V3(px, py, pz), ry, rx, rz))); f.at = (x, y, z) => new V3(x, y, z).applyMatrix4(o); return f; };
  const stick = (a, b, r, mat, seg = 7) => { const l = a.distanceTo(b); add(new THREE.CylinderGeometry(r, r, l, seg), mat, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()), new V3(1, 1, 1))); };
  // ---- the ground ----
  let ground = null; const setGround = m => { ground = m; };
  const grid = (rows, cols, f) => { // f(r, c) -> [V3, mix[4], road[3]]
    const n = rows * cols, pos = new Float32Array(n * 3), mix = new Float32Array(n * 4), rd = new Float32Array(n * 3), idx = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const k = r * cols + c, [p, m, q] = f(r, c); pos.set([p.x, p.y, p.z], k * 3); mix.set(m, k * 4); rd.set(q, k * 3); }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = r * cols + c, b = a + cols; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aMix', new THREE.BufferAttribute(mix, 4)); g.setAttribute('aRoad', new THREE.BufferAttribute(rd, 3)); g.setIndex(idx); return g; };
  const EX = L.REACH + 3.5, cols = [-EX]; for (const x of L.makeLand(1, 0).cols) cols.push(x); cols.push(EX); // (EX: the outermost column, tucked under)
  // in pieces of 40 m, made when a stage first needs them (ensure) or a piece at a time while the player aims (pump); far off, a coarser net over the same points
  const chunks = [], seen = []; for (let d0 = D_MIN; d0 < dMax; d0 += 40) chunks.push({ d0, m: null });
  const colsLow = cols.map((x, i) => i).filter(i => { const x = Math.abs(cols[i]); return x > EX - 1 || x === 0 || x === 4 || x === 7 || x === 10 || x === 13 || x === 16 || (x > 17 && x % 6 === 0); });
  function buildChunk(C) {
    const { d0 } = C, n = Math.min(40, dMax - d0), g = grid(n + 1, cols.length, (r, c) => { const d = d0 + r, x = cols[c], e = c === 0 || c === cols.length - 1, y = e ? H(d, x * 0.98) - 2.6 : H(d, x);
      return [at(d, x, y), L.groundMix(d, x), [x, d, edge(d, x)]]; });
    // normals from the height function, so the chunks meet without a seam
    const nor = new Float32Array((n + 1) * cols.length * 3), e = 0.4; for (let r = 0; r <= n; r++) for (let c = 0; c < cols.length; c++) { const d = d0 + r, x = clamp(cols[c], 1.5 - EX, EX - 1.5), hx = (H(d, x + e) - H(d, x - e)) / (2 * e), hd = (H(d + e, x) - H(d - e, x)) / (2 * e), t = R.TH(d);
      P3.set(-hx, 1, hd).normalize().applyAxisAngle(UP, t); nor.set([P3.x, P3.y, P3.z], (r * cols.length + c) * 3); }
    const here = list => { if (!gone) return list; const z = g.attributes.aRoad, out = []; for (let i = 0; i < list.length; i += 3) if (!(gone(z.getZ(list[i])) && gone(z.getZ(list[i + 1])) && gone(z.getZ(list[i + 2])))) out.push(list[i], list[i + 1], list[i + 2]); return out; }; if (gone) g.setIndex(here(Array.from(g.index.array)));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); const m = new THREE.Mesh(g, ground); m.receiveShadow = true; m.name = 'ground'; root.add(m); g.computeBoundingSphere();
    const rows = []; for (let q = 0; q < n; q += 4) rows.push(q); rows.push(n); const idx = []; for (let q = 0; q < rows.length - 1; q++) for (let c = 0; c < colsLow.length - 1; c++) { const a = rows[q] * cols.length + colsLow[c], b = rows[q] * cols.length + colsLow[c + 1], e = rows[q + 1] * cols.length + colsLow[c], f = rows[q + 1] * cols.length + colsLow[c + 1]; idx.push(a, b, e, b, f, e); }
    const low = new THREE.BufferGeometry(); for (const k in g.attributes) low.setAttribute(k, g.attributes[k]); low.setIndex(here(idx)); low.boundingSphere = g.boundingSphere; C.m = m; C.hi = g; C.low = low;
  }
  const ensure = d1 => { for (const C of chunks) if (!C.m && C.d0 < d1) buildChunk(C); }, pump = () => { const C = chunks.find(q => !q.m); if (C) buildChunk(C); return !!C; };
  // what is too far off to see is not drawn: [mesh, how far]
  const far = (m, r) => { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); m.updateMatrix(); seen.push({ m, r, s: m.isInstancedMesh ? m.boundingSphere : m.geometry.boundingSphere.clone().applyMatrix4(m.matrix) }); return m; }; // (where it stands, not where its shape was made)
  // set(q): the thing's matrix (read at once, so one shared matrix will do)
  const byChunk = (list, len, geo, mat, set, o = {}) => { const ch = {}; for (const q of list) (ch[Math.floor((q.d + 60) / len)] = ch[Math.floor((q.d + 60) / len)] || []).push(q);
    for (const a of Object.values(ch)) { const m = new THREE.InstancedMesh(geo, mat, a.length); a.forEach((q, i) => { m.setMatrixAt(i, set(q)); if (q.col) m.setColorAt(i, q.col); q.at = { m, i }; }); m.castShadow = !!o.cast; m.receiveShadow = o.recv !== false; m.name = o.name || ''; m.computeBoundingSphere(); root.add(m); if (SEE[o.name]) far(m, SEE[o.name]); } };
  const model = (id, size, base, pk = P) => [phGeo(pk, id, size, base), pk.models[id].mat];
  const natural = (id, h, pk = P) => { const m = pk.models[id], bb = m.geo.boundingBox, sz = bb.getSize(new V3()), k = h / sz.y; return model(id, [sz.x * k, h, sz.z * k], true, pk); };
  /* ---- the goal lines: a chequered band across the way, a chequered cloth over it, small flags on to both sides ---- */
  const goalTex = checks || (checks = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = (i + j) % 2 ? '#1b1a1c' : '#f6f1e6'; g.fillRect(i * 32, j * 32, 32, 32); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; })());
  const lineM = new THREE.MeshStandardMaterial({ map: goalTex, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), clothM = new THREE.MeshStandardMaterial({ map: goalTex, roughness: 0.8, side: THREE.DoubleSide }), GX = 8.4, GN = 28;
  let goals = []; const makeGoals = poleM => { goals = L.AT.slice(1).map(d => {
    const G = new THREE.Group(), inv = new THREE.Matrix4(); G.position.copy(at(d, 0, R.H(d))); G.rotation.y = R.TH(d); G.updateMatrix(); inv.copy(G.matrix).invert(); root.add(G); G.name = 'goal'; const loc = v => v.applyMatrix4(inv);
    { const pos = [], uv = [], idx = [], xs = [], ds = [-1.05, -0.35, 0.35, 1.05]; for (let x = -GX; x <= GX + 1e-6; x += 0.7) xs.push(x); ds.forEach((q, j) => xs.forEach((x, i) => { const p = loc(on(d + q, x, 0.05)); pos.push(p.x, p.y, p.z); uv.push(i / 2, j / 2); if (i && j) { const a = (j - 1) * xs.length + i - 1, b = a + xs.length; idx.push(a, a + 1, b, a + 1, b + 1, b); } }));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, lineM); m.receiveShadow = true; G.add(m); }
    const poles = [], pole = (x, r, h) => { const p = loc(on(d, x, -0.3)); poles.push(new THREE.CylinderGeometry(r * 0.8, r, h + 0.3, 8).translate(p.x, p.y + (h + 0.3) / 2, p.z)); return p.y + 0.3; }, foot = [-1, 1].map(s => pole(s * GX, 0.15, 6.3)), flags = [];
    for (const s of [-1, 1]) for (let i = 1; i <= 5; i++) { const x = s * (GX + 5.2 * i); if (L.solidAt && !L.solidAt(d, x)) continue; const y = pole(x, 0.035, 2.2), p = loc(on(d, x)), f = new THREE.PlaneGeometry(1.05, 0.7).translate(0.53, 0, 0); f.attributes.uv.array.forEach((v, k, a) => { a[k] = v * (k % 2 ? 1 : 1.5); }); flags.push(f.translate(p.x, y + 1.82, p.z)); }
    const pm = new THREE.Mesh(mergeGeometries(poles), poleM); pm.castShadow = true; G.add(pm); G.add(new THREE.Mesh(mergeGeometries(flags), clothM));
    const cg = new THREE.PlaneGeometry(GX * 2, 1.4, GN, 2), cloth = new THREE.Mesh(cg, clothM); cg.attributes.uv.array.forEach((v, k, a) => { a[k] = v * (k % 2 ? 1 : 12); }); cloth.castShadow = true; cloth.frustumCulled = false; G.add(cloth); G.visible = false; return { G, cloth, foot };
  }); };
  // which goal shows: this stage's own; the one just reached (now the new start) sinks away as the camp goes up
  let goalOn = 0; const showGoal = (k, old = 0) => { goalOn = k; goals.forEach((g, i) => { const s = i === k ? 1 : i === k - 1 ? old : 0; g.G.visible = s > 0.01; g.G.scale.y = Math.max(0.01, s); }); };
  const waveGoal = t => { const { cloth, foot } = goals[goalOn], a = cloth.geometry.attributes.position; for (let j = 0, n = 0; j <= 2; j++) for (let i = 0; i <= GN; i++, n++) { const u = i / GN, e = 4 * u * (1 - u), x = lerp(-GX, GX, u); a.setXYZ(n, x, lerp(foot[0], foot[1], u) + 6.1 - 0.5 * e - 0.7 * j, e * (0.2 + 0.12 * j) * Math.sin(x * 1.1 - t * 4.2 + j * 0.5)); } a.needsUpdate = true; cloth.geometry.computeVertexNormals(); };
  /* ---- merge what was gathered: call it once everything stands ---- */
  function mergeBins() {
    for (const { mat, list } of Object.values(bins)) { const g = mergeGeometries(list); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; m.name = 'built'; root.add(m); far(m, 620); for (const q of list) q.dispose(); }
  }
  const lights = []; const envOf = (img, rot, lo, hi) => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), sh = rot / (Math.PI * 2) * 512, gr = g.createLinearGradient(0, 128, 0, 256); gr.addColorStop(0, lo); gr.addColorStop(1, hi); g.fillStyle = gr; g.fillRect(0, 128, 512, 128); for (const k of [-2, -1, 0, 1, 2]) g.drawImage(img, (sh % 512) + k * 512, 0, 512, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; const rt = pmrem.fromEquirectangular(t); t.dispose(); lights.push(rt); return rt.texture; };
  // the land given back: only one land is kept in the graphics memory at a time (its photos belong to the packs and stay)
  const dispose = () => { const mats = new Set(); root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); for (const m of [].concat(o.material || [])) mats.add(m); }); for (const C of chunks) { if (C.hi) C.hi.dispose(); if (C.low) C.low.dispose(); } for (const m of mats) { for (const u of [m, ...Object.values(m.uniforms || {}).map(q => ({ v: q && q.value }))]) for (const k in u) if (u[k] && u[k].isTexture) u[k].dispose(); m.dispose(); } /* (also the pictures a shader holds: the puffs' and the halos'. One still wanted elsewhere comes back by itself) */ for (const l of lights) l.dispose(); for (const t of own) t.dispose(); scene.remove(root); };
  // a post or a tree broken off at its foot falls the way the car went
  const falling = [], fv = new V3(), fq = new THREE.Quaternion();
  function snap(id, fx, fz, v, side = 0) { const q = pick(id[0])[+id.slice(1)]; if (!q || !q.at) return; fv.set(fx, 0, fz).applyAxisAngle(UP, yaw); const base = new THREE.Matrix4(); q.at.m.getMatrixAt(q.at.i, base);
    if (id[0] === 'r') { const o = (side >= 0 ? 1 : -1) * (2.5 + 2 * Math.min(1, Math.abs(side))), k = v * (0.95 - 0.2 * q.s); falling.push({ q, base, rock: true, ax: new V3(fv.z, 0, -fv.x), a: 0, t: 0, y: 0, x: 0, z: 0, vx: fv.x * k - fv.z * o, vz: fv.z * k + fv.x * o, vy: 2.6 + 0.06 * v }); return; }
    falling.push({ q, base, ax: new V3(fv.z, 0, -fv.x), a: 0, v: Math.min(5, 1.5 + v * 0.12) }); if (q.mate && q.mate.at) { const m = new THREE.Matrix4(); q.mate.at.m.getMatrixAt(q.mate.at.i, m); falling.push({ q: q.mate, base: m, ax: new V3(fv.z, 0, -fv.x), a: 0, v: Math.min(5, 1.5 + v * 0.12) }); } } // (what hangs on it goes too)
  // a struck boulder hops and rolls on until the ground has taken its speed
  const rs = new V3(), rq = new THREE.Quaternion(), rp = new V3();
  function roll(f, dt) { f.t += dt; const { d, x } = f.q, sp = Math.hypot(f.vx, f.vz), h = f.q.s * 0.55; if (sp < 0.3 && f.y <= 0) return; f.x += f.vx * dt; f.z += f.vz * dt; f.vy -= (L.gravAt ? L.gravAt(d) : 9.8) * dt; f.y += f.vy * dt;
    const t = R.TH(d), u = -(f.x * Math.sin(t) + f.z * Math.cos(t)), w = f.x * Math.cos(t) - f.z * Math.sin(t), g = H(d + u, x + w) - H(d, x); if (f.y < g) { f.y = g; f.vy = Math.abs(f.vy) > 1.2 ? Math.abs(f.vy) * 0.35 : 0; const k = Math.exp(-dt * 2.2); f.vx *= k; f.vz *= k; }
    f.a += sp / Math.max(0.4, f.q.s) * dt; f.base.decompose(rp, rq, rs); fq.setFromAxisAngle(f.ax, f.a); M4.compose(rp.set(rp.x + f.x, rp.y + f.y, rp.z + f.z), fq.multiply(rq), rs); f.q.at.m.setMatrixAt(f.q.at.i, M4); f.q.at.m.instanceMatrix.needsUpdate = true; }
  function tip(f) { if (f.rock) { f.q.at.m.setMatrixAt(f.q.at.i, f.base); f.q.at.m.instanceMatrix.needsUpdate = true; return; } const p = P3.setFromMatrixPosition(f.base).clone(); fq.setFromAxisAngle(f.ax, f.a); M4.makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(fq)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)).multiply(f.base); f.q.at.m.setMatrixAt(f.q.at.i, M4); f.q.at.m.instanceMatrix.needsUpdate = true; }
  function resetFalls() { for (const f of falling) { f.a = 0; tip(f); } falling.length = 0; }
  function runFalls(dt) { for (const f of falling) if (f.rock) roll(f, dt); else if (f.a < 1.5) { f.v += dt * 7; f.a = Math.min(1.5, f.a + f.v * dt); tip(f); } }
  // the land's group so that the stage's camp is at the origin, its road going off down -z; all the ground to its goal and past it is made
  function place(a) { const f = L.frameOf(a); yaw = f.yaw; root.rotation.y = -yaw; root.position.set(f.x, f.y, f.z).applyAxisAngle(UP, -yaw).negate(); root.updateMatrixWorld(true); ensure(Math.max(a + 430, (L.AT.find(q => q > a + 1) ?? a) + 130)); }
  // what is too far from `eye` (in the land's frame) is not drawn, and the ground far from the car is drawn coarser
  function cull(eye, carD) { for (const q of seen) q.m.visible = q.s.center.distanceTo(eye) - q.s.radius < q.r;
    for (const C of chunks) if (C.m) { const u = C.d0 + 20 - carD, near_ = u > -90 && u < 190; if (C.m.geometry !== (near_ ? C.hi : C.low)) C.m.geometry = near_ ? C.hi : C.low; } }
  return { root, at, on, dMax, canvas, std, uTime, add, mtx, boxG, frame, stick, grid, setGround, ensure, pump, far, byChunk, model, natural, makeGoals, showGoal, waveGoal, mergeBins, envOf, dispose, snap, resetFalls, runFalls, place, cull, yawOf: () => yaw };
}
/* ---- soft puffs that always face the eye: smoke, steam, spray. dim: how much of the day's light they get; add() them every frame, then flush() ---- */
export function makePuffs(root, dim, N = 340, fog = true) { const g = new THREE.InstancedBufferGeometry(), b = new THREE.PlaneGeometry(1, 1); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('uv', b.attributes.uv); const pos = new Float32Array(N * 4), col = new Float32Array(N * 4); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
  const c = document.createElement('canvas'); c.width = c.height = 128; { const q = c.getContext('2d'), r = mulberry32(31); for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = 40 * Math.sqrt(r()), x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, s = 12 + 16 * r(), v = 255 - 60 * clamp((y - 40) / 60, 0, 1) * r() | 0, l = q.createRadialGradient(x, y - s * 0.2, 0, x, y, s); l.addColorStop(0, `rgba(${v},${v},${v},0.5)`); l.addColorStop(1, `rgba(${v},${v},${v},0)`); q.fillStyle = l; q.fillRect(x - s, y - s, 2 * s, 2 * s); } } const t = new THREE.CanvasTexture(c);
  const m = new THREE.ShaderMaterial({ uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: t }, dim }, fog, transparent: true, depthWrite: false,
    vertexShader: '#include <fog_pars_vertex>\nattribute vec4 iPos, iCol; varying vec2 vU; varying vec4 vC; void main() { float a = fract(iPos.w * 7.13 + iPos.x) * 6.28; vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * uv + 0.0; vU = uv; vC = iCol; vec4 mvPosition = modelViewMatrix * vec4(iPos.xyz, 1.); mvPosition.xy += position.xy * iPos.w; gl_Position = projectionMatrix * mvPosition; vC.a *= smoothstep(0.8, 3.5, -mvPosition.z);\n#include <fog_vertex>\n}',
    fragmentShader: '#include <common>\n#include <fog_pars_fragment>\nuniform sampler2D map; uniform vec3 dim; varying vec2 vU; varying vec4 vC; void main() { vec4 t = texture2D(map, vU); gl_FragColor = vec4(vC.rgb * dim * (0.72 + 0.28 * t.r / max(t.a, 0.05)), t.a * vC.a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}' });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 4; o.name = 'puffs'; root.add(o); let list = [];
  return { add(x, y, z, s, r, gg, b, a) { if (a > 0.01 && list.length < N) list.push([x, y, z, s, r, gg, b, a, 0]); }, flush(eye) { for (const q of list) q[8] = (q[0] - eye.x) ** 2 + (q[1] - eye.y) ** 2 + (q[2] - eye.z) ** 2; list.sort((a, b) => b[8] - a[8]); list.forEach((q, i) => { pos.set(q.slice(0, 4), i * 4); col.set(q.slice(4, 8), i * 4); }); g.instanceCount = list.length; g.attributes.iPos.needsUpdate = g.attributes.iCol.needsUpdate = true; o.visible = list.length > 0; list = []; } }; }
/* ---- snow, ash, sparks in the air round the camera wherever it goes. amount: a uniform, 0 to 1 ---- */
export function makeMotes(root, uTime, uSnow, { n: N = 1100, drift = '2.2 + k, -3.4 - 1.6 * k, 1.4', size = '26. + 26. * k', cap = '7.', additive = false } = {}) { const a = new Float32Array(N * 3); for (let i = 0; i < a.length; i++) a[i] = Math.random(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const m = new THREE.ShaderMaterial({ uniforms: { uTime, uSnow, uC: { value: new V3() }, uCol: { value: new THREE.Color(1, 1, 1) } }, transparent: true, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `uniform float uTime, uSnow; uniform vec3 uC; varying float a; void main() { vec3 B = vec3(46., 24., 46.); float k = fract(position.x * 17.3); vec3 q = position * B + uTime * vec3(${drift}) + 0.5 * sin(uTime * 1.3 + position.zxy * 40.); q = mod(q - uC + B * 0.5, B) - B * 0.5 + uC; vec4 v = modelViewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * v; gl_PointSize = clamp((${size}) / -v.z, 1.5, ${cap}) * step(fract(position.y * 31.7), uSnow); a = min(1., uSnow * 1.4) * smoothstep(0.6, 3., -v.z); }`,
    fragmentShader: 'uniform vec3 uCol; varying float a; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(uCol, a * 0.85 * (1.0 - smoothstep(0.15, 0.5, r))); }' });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.name = 'flakes'; p.renderOrder = 5; root.add(p); return p; }
/* ---- sky ---- */
// the sky: two photos blended (each turned so that its sun is where the light comes from), clouds, haze, and a night with stars and a moon;
// fns, glow: what else shines in that night (GLSL: helpers, and a sum added to the colour in direction d)
export function makeDome(root, P, uNight, uTime, fns = '', glow = '') {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({ uniforms: { a: { value: P.sky }, b: { value: P.sky }, ra: { value: 0 }, rb: { value: 0 }, k: { value: 0 }, uNight, uTime, cl: { value: 0 }, tint: { value: new THREE.Color(1, 1, 1) }, haze: { value: new THREE.Color() }, hz: { value: 0 }, moon: { value: new V3(0, 1, 0) } },
    vertexShader: 'varying vec3 v; void main() { v = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform sampler2D a, b; uniform float ra, rb, k, uNight, uTime, hz, cl; uniform vec3 tint, haze, moon; varying vec3 v;
      vec3 s(sampler2D t, float r, vec3 d) { float u = fract((atan(d.z, d.x) - r) / 6.2831853 + 0.5); return textureGrad(t, vec2(u, clamp(asin(clamp(d.y, -1.0, 1.0)) / 1.5707963, 0.002, 1.0)), vec2(0.0), vec2(0.0)).rgb; }
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
      ${fns}
      vec3 night(vec3 d) { float e = max(d.y, 0.); vec3 c = mix(vec3(0.055, 0.13, 0.25), vec3(0.008, 0.022, 0.075), pow(e, 0.45));
        vec3 q = d * 150.; vec2 g = abs(d.y) > 0.75 ? q.xz : vec2(atan(d.z, d.x) * 150., q.y * 1.2); vec2 i = floor(g), f = fract(g) - 0.5; float r = h(i); c += step(0.986, r) * (1.0 - smoothstep(0.02, 0.32, length(f - 0.5 * (vec2(h(i + 3.), h(i + 7.)) - 0.5)))) * (0.5 + 0.9 * h(i + 11.)) * smoothstep(0.02, 0.2, d.y);
        float m = dot(d, moon); c += smoothstep(0.99955, 0.99965, m) * vec3(1.0, 0.97, 0.88) * 1.3 + vec3(0.25, 0.33, 0.45) * pow(max(m, 0.), 220.) * 0.6 + vec3(0.10, 0.15, 0.25) * pow(max(m, 0.), 14.) * 0.5; return c${glow}; }
      void main() { vec3 d = normalize(v); vec3 c = mix(s(a, ra, d), s(b, rb, d), k) * tint; if (cl > 0.001) { vec2 p = d.xz / (0.12 + max(d.y, 0.)); p = vec2(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6); p.x += uTime * 0.004; float q = 0., am = 0.5; vec2 f = p * vec2(0.55, 1.7); for (int i = 0; i < 5; i++) { q += am * n(f); f = f * 2.05 + 3.1; am *= 0.5; } c = mix(c, vec3(1.0), cl * smoothstep(0.46, 0.80, q) * smoothstep(0.0, 0.16, d.y)); } if (uNight > 0.001) c = mix(c, night(d), uNight); c = mix(c, haze, hz * (1. - smoothstep(0.0, 0.55, d.y))); gl_FragColor = vec4(c, 1.0); #include <colorspace_fragment>
    }`.replace(' #include', '\n#include'), side: THREE.BackSide, depthWrite: false, fog: false }));
  dome.renderOrder = -1; dome.frustumCulled = false; root.add(dome); return dome;
}
// how far a sky photo is turned so that the sun in it stands at q.az (in the land's frame)
export const turned = q => q.az - (q.sky.sun.u - 0.5) * Math.PI * 2;
// the times of day T, one after another: where the sun (or the moon) stands, its light, the haze, the sky. The function made sets the light for
// time t and gives back what mixes any other number of T the same way. envs: the light all round at each. moon: which of T is the night
export function makeTimes(T, envs, { scene, dome, uNight, yawOf, moon = 2 }) {
  const D = THREE.MathUtils.degToRad, cA = new THREE.Color(), cB = new THREE.Color(), ss = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, last = T.length - 1;
  return (t, sunLight, sunDir, fog, hemi) => {
    const i = Math.min(last - 1, Math.floor(t)), A = T[i], B = T[i + 1], w = ss(t - i), late = w > 0.5, C = late ? B : A, u = dome.material.uniforms, mix = k => lerp(A[k], B[k], w);
    u.a.value = A.sky.sky; u.b.value = B.sky.sky; u.ra.value = turned(A); u.rb.value = turned(B); u.k.value = w; u.tint.value.copy(cA.set(A.tint)).lerp(cB.set(B.tint), w); u.hz.value = mix('hz'); u.cl.value = mix('cl'); uNight.value = mix('night');
    const el = D(C.el), M = T[moon]; sunDir.set(Math.cos(el) * Math.cos(C.az), Math.sin(el), Math.cos(el) * Math.sin(C.az)); u.moon.value.set(Math.cos(D(M.el)) * Math.cos(M.az), Math.sin(D(M.el)), Math.cos(D(M.el)) * Math.sin(M.az)); sunDir.applyAxisAngle(UP, -yawOf());
    sunLight.color.copy(cA.set(A.sun)).lerp(cB.set(B.sun), w); sunLight.intensity = C.si * (0.3 + 0.7 * Math.min(1, Math.abs(w - 0.5) * 3)); // (it dims while it changes sides)
    fog.color.copy(cA.set(A.fog)).lerp(cB.set(B.fog), w); fog.near = mix('near'); fog.far = mix('far'); u.haze.value.copy(fog.color); hemi.intensity = mix('hemi'); scene.environment = envs[late ? i + 1 : i]; scene.environmentIntensity = mix('ei');
    return mix; };
}

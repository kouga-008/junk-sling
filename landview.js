// Draws the connected land of land.js, once, in the land's own frame, and turns the whole group so the stage's camp is at
// the origin. Going from one stage to the next only moves the group: it is one world.
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import * as L from './land.js';
import { mulberry32, D_MIN } from './places.js';
import { makeKit } from './landkit.js';
import { drawBeyond, cartGeo, boatGeo } from './landfar.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, { ss, n2 } = L;
const V3 = THREE.Vector3, UP = new V3(0, 1, 0), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), S3 = new V3(), P3 = new V3(), E = new THREE.Euler();
const rrect = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }; // (older phones have no roundRect)
// a picture pack that did not load (or only partly): plain stand-ins for what is missing, so the land is there all the same
const PLAIN = { aerial_grass_rock: [128, 122, 84], gravelly_sand: [150, 128, 98], dry_riverbed_rock: [134, 112, 92], asphalt_02: [92, 90, 88], mud_cracked_dry_riverbed_002: [158, 138, 112], weathered_brown_planks: [134, 104, 76], rusty_corrugated_iron: [136, 88, 62] };
function wholePack(pk, sky) {
  if (pk.ready) return pk;
  const flat = (r, g, b, srgb) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
  const nor = flat(128, 128, 255), arm = flat(255, 220, 0), made = {}, some = (o, mk) => new Proxy(o, { get: (t, id) => t[id] || made[id] || (typeof id === 'string' ? (made[id] = mk(id)) : undefined) });
  const shape = id => { const m = (geo, c) => { geo.computeBoundingBox(); return { geo, mat: new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }) }; }, at = (g, x, y, z) => g.translate(x, y, z);
    if (/tree_02/.test(id)) return m(mergeGeometries([at(new THREE.CylinderGeometry(0.22, 0.4, 3, 7), 0, 1.5, 0), at(new THREE.SphereGeometry(1.3, 9, 6).scale(1, 0.62, 1), 0, 3.6, 0)]), 0x7f8558);
    if (/bush/.test(id)) return m(at(new THREE.SphereGeometry(1, 8, 5).scale(1, 0.7, 1), 0, 0.6, 0), 0x76824e);
    if (/trunk/.test(id)) return m(at(new THREE.CylinderGeometry(0.28, 0.4, 5, 8).rotateZ(Math.PI / 2), 0, 0.4, 0), 0x8a7258);
    return m(at(new THREE.DodecahedronGeometry(1, /cliff/.test(id) ? 0 : 1), 0, 1, 0), 0xa8825f); };
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, sky[0]); gr.addColorStop(1, sky[1]); g.fillStyle = gr; g.fillRect(0, 0, 64, 128);
  const st = new THREE.CanvasTexture(c); st.colorSpace = THREE.SRGBColorSpace; st.generateMipmaps = false; st.minFilter = THREE.LinearFilter;
  return { ...pk, tex: some(pk.tex, id => ({ map: flat(...(PLAIN[id] || [140, 120, 96]), true), nor, arm })), models: some(pk.models, shape), sky: pk.sky || st, env: pk.env || c, sun: pk.sun || { u: 0.6 } };
}
export function createLand(ctx) {
  const { scene, phGeo, phMat, campGeo, cars, archGeo, aniso, pmrem } = ctx, P = wholePack(ctx.P, ['#4f86c0', '#dfe6e2']), PL = wholePack(ctx.PL, ['#5f7fa8', '#f0cfa0']), R = L.master(), I = L.items(), H = L.heightAt, rr = mulberry32(77);
  const spin = [], M = {}, K = makeKit(ctx, L, { P, pick: c => c === 't' ? I.trees : c === 'r' ? I.rocks : I.poles,
    edge: (d, x) => Math.abs(d - L.creekD(x)) < 5.4 && Math.abs(x) < 5 || L.ravineMask(d, x) > 0.02 ? 1.6 : L.driftAt(d, x) * 0.9,
    see: { grass: 105, bushes: 230, boulders: 420, trees: 520, 'far trees': 700, poles: 420, wrecks: 420, walls: 620 } });
  const { root, at, on, dMax, canvas, std, uTime, add, mtx, boxG, frame, stick, grid, pump, far, byChunk, model, natural, showGoal, waveGoal } = K;
  Object.assign(M, {
    plank: phMat(PL, 'weathered_brown_planks'), grey: phMat(PL, 'weathered_brown_planks', { color: 0xcfc6b8 }), white: phMat(PL, 'weathered_brown_planks', { color: 0xfff6ea }), red: phMat(PL, 'weathered_brown_planks', { color: 0xc4503c }),
    rock: phMat(P, 'dry_riverbed_rock', { color: 0xf0cfae }), slab: phMat(P, 'dry_riverbed_rock', { color: 0xffdcb8 }), iron: phMat(P, 'rusty_corrugated_iron', { side: THREE.DoubleSide, metalness: 0.2 }), mesa: phMat(P, 'dry_riverbed_rock', { color: 0xe8a878 }),
    steel: std(0x8b8f92, { metalness: 0.65, roughness: 0.45 }), dark: std(0x2a2c2e, { roughness: 0.7 }), rust: std(0x8a4a2a, { roughness: 0.9, metalness: 0.2 }), cream: std(0xefe3c8), teal: std(0x3f8f8c, { roughness: 0.6 }), coral: std(0xd8553a, { roughness: 0.6 }), concrete: std(0xb7ada0), glass: std(0x24343c, { roughness: 0.12, metalness: 0.4 }), tyre: std(0x1b1b1c, { roughness: 0.95 }),
  });

  /* ---- the ground: one skin over road, grass, sand, rock and cracked mud ---- */
  const T = (pk, id, k) => pk.tex[id][k];
  const ground = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  ground.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tG: { value: T(P, 'aerial_grass_rock', 'map') }, tS: { value: T(P, 'gravelly_sand', 'map') }, tR: { value: T(P, 'dry_riverbed_rock', 'map') }, tM: { value: T(PL, 'mud_cracked_dry_riverbed_002', 'map') }, tA: { value: T(P, 'asphalt_02', 'map') }, nS: { value: T(P, 'gravelly_sand', 'nor') }, nR: { value: T(P, 'dry_riverbed_rock', 'nor') } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMix; attribute vec3 aRoad; varying vec4 vMix; varying vec3 vRoad, vLp, vTx, vTz, vNo; varying float vUpN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMix = aMix; vRoad = aRoad; vLp = position; vUpN = normal.y; vNo = normal; vTx = normalMatrix * vec3(1.,0.,0.); vTz = normalMatrix * vec3(0.,0.,1.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vMix; varying vec3 vRoad, vLp, vTx, vTz, vNo; varying float vUpN; uniform sampler2D tG, tS, tR, tM, tA, nS, nR; float gRoad, gRock, gWall;`)
      .replace('#include <map_fragment>', `{
        vec2 p = vLp.xz; float n1 = texture2D(tS, p * 0.021).g, n2 = texture2D(tG, p * 0.0075).g, n3 = texture2D(tS, p * 0.17).g;
        vec4 m = vMix; m.z = max(m.z, (1.0 - smoothstep(0.66, 0.86, vUpN))); m = pow(max(m * (vec4(0.7) + 1.1 * vec4(n3, 0.75 - n3, n3, 0.5)), 0.0), vec4(2.2)); m /= max(m.x + m.y + m.z + m.w, 1e-4);
        vec3 g = mix(texture2D(tG, p / 7.0).rgb, texture2D(tG, p / 2.3).rgb, 0.45); float gl = dot(g, vec3(0.33)); g = mix(vec3(gl), g, 0.55) * vec3(1.32, 1.36, 0.92);
        vec3 s = mix(texture2D(tS, p / 3.1).rgb, texture2D(tS, p / 11.0).rgb, 0.4) * vec3(1.55, 1.45, 1.3);
        vec3 r = mix(texture2D(tR, p / 5.0).rgb, texture2D(tR, p / 1.7).rgb, 0.3) * vec3(1.75, 1.45, 1.2);
        vec3 c = g * m.x + s * m.y + r * m.z + texture2D(tM, p / 4.0).rgb * vec3(1.3, 1.22, 1.12) * m.w;
        c *= 0.72 + 0.9 * n2 * 0.6 + 0.35 * n1;
        gWall = (1.0 - smoothstep(0.60, 0.80, vUpN)); vec2 wp = abs(vNo.x) > abs(vNo.z) ? vLp.zy : vLp.xy; // steep ground is a rock face: its layers lie level, as on the flat-topped hills
        c = mix(c, mix(texture2D(tR, wp / 8.0).rgb, texture2D(tR, wp / 2.9).rgb, 0.4) * vec3(1.5, 0.86, 0.54) * (0.82 + 0.26 * sin(vLp.y * 1.9 + n1 * 4.0) * n3 + 0.3 * n1), gWall);
        float ax = abs(vRoad.x), e = 3.5 + (n3 - 0.4) * 1.1 + (n1 - 0.4) * 1.2; gRoad = (1.0 - smoothstep(e - 0.1, e + 0.12, ax)) * (1.0 - smoothstep(0.35, 0.62, vRoad.z * (0.55 + n3 * 1.1))) * (1.0 - gWall);
        vec3 a = mix(texture2D(tA, vec2(vRoad.x, vRoad.y) / 4.0).rgb, vec3(0.30, 0.29, 0.28), 0.25) * 1.25; float wear = smoothstep(0.28, 0.5, n3 + n1 * 0.35);
        float ln = (1.0 - smoothstep(0.1, 0.13, abs(vRoad.x))) * step(fract(vRoad.y / 7.0), 0.52); a = mix(a, vec3(0.92, 0.88, 0.78), ln * (0.55 + 0.4 * wear));
        float ed = 1.0 - smoothstep(0.08, 0.11, abs(ax - 3.0)); a = mix(a, vec3(0.92, 0.88, 0.78), ed * (0.5 + 0.4 * wear));
        c = mix(c, a, gRoad); gRock = m.z * (1.0 - gRoad); diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.97, 0.82, gRoad);')
      .replace('#include <normal_fragment_maps>', `{ vec2 p = vLp.xz; vec3 a = texture2D(nS, p / 3.1).xyz * 2.0 - 1.0, b = texture2D(nR, p / 5.0).xyz * 2.0 - 1.0; vec2 q = mix(a.xy * 0.9, b.xy * 1.3, gRock) * (1.0 - 0.6 * gRoad) * (1.0 - gWall); if (gWall > 0.01) { vec2 wn = texture2D(nR, (abs(vNo.x) > abs(vNo.z) ? vLp.zy : vLp.xy) / 8.0).xy * 2.0 - 1.0; q += wn * 1.1 * gWall; } normal = normalize(normal + q.x * normalize(vTx) + q.y * normalize(vTz)); }`);
  };
  K.setGround(ground);
  /* ---- the country beyond: rising to low hills, then flat to the haze ---- */
  const near = []; for (let d = D_MIN; d < dMax; d += 4) { const p = at(d, 0, 0); near.push([d, p.x, p.z]); }
  const roadOf = (X, Z) => { let b = null, bd = 1e18; for (const q of near) { const s = (q[1] - X) ** 2 + (q[2] - Z) ** 2; if (s < bd) { bd = s; b = q; } } const t = R.TH(b[0]); return [b[0], (X - b[1]) * Math.cos(t) - (Z - b[2]) * Math.sin(t), Math.sqrt(bd)]; };
  const MID = -930, FAR = -21, LOW = L.levelAt(-2240) - 1, farAt = Z => Math.min(FAR, L.levelAt(Z) + 2);
  const outer = (X, Z) => { const [d, x, dist] = roadOf(X, Z), sd = Math.sign(x) || 1, over = Math.max(0, dist - 62); if (dist < 56) return [R.H(d) - 15, over];
    const edge = H(d, sd * 62), roll = ss(over / 90) * (4 + 17 * n2(X / 85, Z / 85, 21)) + (n2(X / 24, Z / 24, 22) - 0.5) * 3 * ss(over / 20); return [lerp(edge - 0.5 + roll, farAt(Z), ss((over - 170) / 230)), over]; };
  { const X0 = -691, X1 = 466, Z0 = -2570, Z1 = 420, st = 13, nc = Math.floor((X1 - X0) / st) + 1, nr = Math.floor((Z1 - Z0) / st) + 1;
    const g = grid(nr, nc, (r, c) => { const X = X0 + c * st, Z = Z0 + r * st, [y] = outer(X, Z), s = ss((n2(X / 40, Z / 40, 5) - 0.42) / 0.2), k = 0.55 * ss((n2(X / 60, Z / 60, 7) - 0.6) / 0.15); return [new V3(X, y, Z), [(1 - s) * (1 - k), s * (1 - k), k, 0], [999, 0, 0]]; });
    g.index.array.reverse(); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }
    const m = new THREE.Mesh(g, ground); m.name = 'hills'; root.add(m);
    const pl = new THREE.Mesh(new THREE.RingGeometry(300, 3600, 48, 6).rotateX(-Math.PI / 2), std(0xc09a68, { roughness: 1 })); pl.position.set(-60, LOW - 0.6, MID); pl.name = 'plain'; root.add(pl); }

  const rangeM = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }); // (coloured by setTime)
  { // the last of the country: a far range all round, blue in the haze
    const N = 180, pos = [], idx = []; for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), y = 26 + 120 * n2(c * 5 + 20, s * 5 + 20, 51) ** 1.6 + 26 * n2(c * 22 + 40, s * 22 + 40, 52); pos.push(-60 + c * 2070, LOW - 20, MID + s * 2070, -60 + c * 2120, LOW + 20 + y, MID + s * 2120); if (i) { const k = i * 2 - 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, rangeM); m.name = 'range'; root.add(m); }

  /* ---- the creek ---- */
  { const y = L.creekW(), xs = []; for (let x = -59; x <= 59; x += 2) xs.push(x); const pos = [], uv = [], idx = [];
    xs.forEach((x, i) => { for (const s of [-1, 1]) { const p = at(L.creekD(x) + s * 4.6, x, y); pos.push(p.x, p.y, p.z); uv.push(x / 7, s * 0.6); } if (i) { const a = i * 2 - 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const nm = P.tex.gravelly_sand.nor.clone(); nm.needsUpdate = true; const wm = std(0x35564c, { roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.88, normalMap: nm, normalScale: new THREE.Vector2(0.55, 0.55), side: THREE.DoubleSide }); wm.userData.flow = nm; M.water = wm;
    const m = new THREE.Mesh(g, wm); m.receiveShadow = true; m.name = 'water'; root.add(m); }

  /* ---- grass that moves in the wind ---- */
  const blades = (g, w, h, col) => { const r = mulberry32(5); g.lineCap = 'round'; for (let i = 0; i < 40; i++) { const x = 34 + r() * (w - 68), l = h * (0.35 + 0.6 * r()), b = (r() - 0.5) * 80, c = r(), a = r(); g.strokeStyle = col ? (c < 0.6 ? `rgb(${200 + a * 40 | 0},${172 + a * 34 | 0},${104 + a * 30 | 0})` : `rgb(${150 + a * 36 | 0},${150 + a * 30 | 0},${78 + a * 24 | 0})`) : '#fff'; g.lineWidth = (col ? 5 : 2.6) + r() * 3; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + b * 0.2, h - l * 0.6, x + b, h - l); g.stroke(); } };
  const bladeTex = canvas(256, 256, (g, w, h) => { g.fillStyle = '#c4aa6a'; g.fillRect(0, 0, w, h); blades(g, w, h, true); }), bladeCut = canvas(256, 256, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); blades(g, w, h, false); });
  const tuft = (() => { const gs = []; for (let i = 0; i < 3; i++) gs.push(new THREE.PlaneGeometry(1.15, 0.62).translate(0, 0.29, 0).rotateY(i * Math.PI / 3)); const g = mergeGeometries(gs), n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return g; })();
  const grassM = new THREE.MeshStandardMaterial({ map: bladeTex, alphaMap: bladeCut, color: 0x86a07c, alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1 });
  grassM.onBeforeCompile = sh => { sh.uniforms.uT = uTime; sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); // lit from above whichever side is seen
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 o = instanceMatrix[3].xyz; float w = sin(uT * 2.1 + o.x * 0.35 + o.z * 0.22) * 0.09 + sin(uT * 5.3 + o.x * 1.7) * 0.03; transformed.x += w * uv.y; transformed.y *= (1.0 - smoothstep(55.0, 95.0, -(modelViewMatrix * vec4(o, 1.0)).z)); }')
    .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * vec3(0.0, 1.0, 0.0);'); };
  { const list = []; for (let t = 0; t < 25500 && list.length < 8800; t++) { const d = -30 + rr() * 510, x = (rr() - 0.5) * 2 * (4.4 + 50 * Math.pow(rr(), 0.75)); if (Math.abs(x) < 6.2) continue; const w = L.groundMix(d, x); if (rr() > w[0] * 1.2 - 0.12 || Math.abs(d - L.creekD(x)) < 3.6 || Math.abs(d - L.railD(x)) < 1.7 || L.calmAt(d, x) < 0.35) continue;
      if (I.ramps.some(q => Math.abs(x - q.x) < q.w / 2 + 0.6 && d > q.d - 0.5 && d < q.d + q.len + 0.6)) continue; const k = 0.7 + rr() * 0.75; list.push({ d, x, k, ry: rr() * 6, col: new THREE.Color().setHSL(0.2 + rr() * 0.05, 0.3, 0.6 + rr() * 0.14) }); }
    byChunk(list, 30, tuft, grassM, q => M4.compose(on(q.d, q.x, -0.04), Q.setFromAxisAngle(UP, q.ry), S3.set(q.k, q.k * (0.8 + 0.5 * (q.ry % 1)), q.k)), { name: 'grass' }); }
  /* ---- trees, bushes, boulders, cliffs ---- */
  { const [g, m] = natural('quiver_tree_02', 4.6); byChunk(I.trees, 90, g, m, q => M4.compose(on(q.d, q.x, -0.15), Q.setFromAxisAngle(UP, q.ry), S3.setScalar(q.sc)), { cast: true, name: 'trees' });
    const far = []; for (let i = 0; i < 2500 && far.length < 290; i++) { const Z = 90 - rr() * 2130, X = Z * 0.11 - 230 + rr() * 460, [y, over] = outer(X, Z); if (over < 6 || over > 130) continue; far.push({ d: -Z, X, Z, y, ry: rr() * 6, sc: 0.8 + rr() * 0.9 }); }
    const leaf = []; for (let i = 0; i < 16; i++) { const a = i * 2.4, up = 0.2 + 0.75 * ((i * 7) % 16) / 16, l = 1.15, v = [[0, 3.3, 0], [Math.cos(a) * l * 0.55 - Math.sin(a) * 0.16, 3.4 + up * 0.75, Math.sin(a) * l * 0.55 + Math.cos(a) * 0.16], [Math.cos(a) * l, 3.35 + up * 0.6, Math.sin(a) * l], [Math.cos(a) * l * 0.55 + Math.sin(a) * 0.16, 3.3 + up * 0.7, Math.sin(a) * l * 0.55 - Math.cos(a) * 0.16]]; leaf.push(...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3]); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(leaf, 3)); lg.computeVertexNormals(); const tg = new THREE.CylinderGeometry(0.14, 0.3, 3.4, 5).translate(0, 1.7, 0).toNonIndexed(); tg.deleteAttribute('uv');
    for (const [q, c] of [[lg, 0x6f7f4a], [tg, 0xa08a6c]]) { const n = q.attributes.position.count, col = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) col.set([k.r, k.g, k.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    byChunk(far, 160, mergeGeometries([lg, tg]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), q => M4.compose(P3.set(q.X, q.y - 0.4, q.Z), Q.setFromAxisAngle(UP, q.ry), S3.setScalar(q.sc)), { name: 'far trees' }); }
  { const [g, m] = natural('wild_rooibos_bush', 0.75), list = []; for (let t = 0; t < 8600 && list.length < 350; t++) { const d = -20 + rr() * (L.AT[5] + 8), x = (rr() < 0.5 ? -1 : 1) * (6.5 + 52 * rr()); if (L.calmAt(d, x) < 0.8 || Math.abs(d - L.creekD(x)) < 4 || Math.abs(d - L.railD(x)) < 3 || L.ravineMask(d, x) > 0 || L.washMask(d, x) > 0 || L.damAt(d, x) > 0 || (L.slotAt(d) > 0.05 && Math.abs(x) < 14) || (L.inLake(d) > 0.5 && rr() < 0.7) || (d > L.AT[4] + 22 && Math.abs(x - L.laneAt(d)) < 4.5) || I.ramps.some(q => Math.abs(x - q.x) < q.w / 2 + 1.5 && d > q.d - 3 && d < q.d + q.len + 2) || I.crates.some(q => Math.hypot(q.d - d, q.x - x) < 1.8)) continue; list.push({ d, x, k: 0.6 + rr() * 0.8, ry: rr() * 6 }); }
    byChunk(list, 60, g, m, q => M4.compose(on(q.d, q.x, -0.05), Q.setFromAxisAngle(UP, q.ry), S3.setScalar(q.k)), { name: 'bushes' }); }
  for (const id of ['namaqualand_boulder_02', 'namaqualand_boulder_03']) { const [g, m] = model(id, [2, 1.75, 2], false); // as the physics has them: a ball of 0.85 s, its middle 0.55 s up
    byChunk(I.rocks.filter(q => (q.k < 0.5) === (id === 'namaqualand_boulder_02')), 90, g, m, q => M4.compose(on(q.d, q.x, q.s * 0.55), Q.setFromAxisAngle(UP, q.ry), S3.setScalar(q.s * 0.96)), { cast: true, name: 'boulders' }); }
  { for (const one of [false, true]) { const [g, m] = natural(one ? 'namaqualand_cliff_01' : 'namaqualand_cliff_02', 1, PL); byChunk(I.cliffs.filter(q => q.one === one), 200, g, m, q => M4.compose(on(q.d, q.x, -1.2), Q.setFromAxisAngle(UP, R.TH(q.d) + q.yaw), S3.setScalar(q.k)), { cast: true, name: 'cliffs' }); } }
  /* ---- the horizon: flat-topped hills and the rock arch the road is making for ---- */
  const mesa = (r, h, seed) => { const prof = [[1.55, 0], [1.28, 0.2], [1.08, 0.36], [1.0, 0.42], [0.97, 0.62], [0.91, 0.66], [0.89, 0.93], [0.82, 1.0], [0, 1.02]], N = 34, pos = [], uv = [], idx = [];
    prof.forEach(([k, y], j) => { for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, w = (0.78 + 0.5 * n2(Math.cos(a) * 1.7 + 9, Math.sin(a) * 1.7 + 9, seed)) * (1 + 0.1 * (n2(Math.cos(a) * 7 + 20, Math.sin(a) * 7 + 20, seed + 1) - 0.5) * (j > 2 && j < 8 ? 2.2 : 0.8)); pos.push(Math.cos(a) * r * k * w, h * y * (j > 5 ? 0.94 + 0.1 * n2(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + 5, seed + 2) : 1), Math.sin(a) * r * k * w); uv.push(i / N * r / 9, h * y / 26); } });
    for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
  [[-290, -540, 95, 88, 1], [-470, -780, 140, 120, 2], [250, -650, 100, 96, 3], [470, -930, 170, 150, 4], [170, -1130, 95, 120, 5], [-360, -180, 80, 60, 6], [380, -240, 70, 52, 7], [330, -1790, 160, 150, 8], [-760, -1180, 220, 180, 9], [330, 330, 120, 80, 10], [-300, 380, 150, 95, 11], [-430, -1130, 90, 105, 12], [-800, -2210, 190, 170, 13], [15, -2180, 130, 120, 14], [140, -1470, 80, 84, 15], [-560, -1560, 120, 128, 16]].forEach(([x, z, r, h, s]) => { const m = new THREE.Mesh(mesa(r, h, s), M.mesa); m.position.set(x, farAt(z) - 4, z); m.name = 'mesa'; root.add(m); });
  { const am = M.mesa.clone(); am.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n#ifdef USE_FOG\nvFogDepth *= 0.8;\n#endif'); }; // (it stands out of the haze a little longer than all else: the way's end, seen from its beginning)
    const m = new THREE.Mesh(archGeo(), am), d = L.AT[5]; m.position.copy(on(d, 0)); m.scale.set(46, 94, 40); m.rotation.y = R.TH(d); m.name = 'arch'; m.castShadow = true; root.add(m); } // the real one, 120 m high, at the end of the way: seen from the first camp on, driven through at last

  /* ---- power line, railway ---- */
  { const pts = [], poles = I.poles.map(q => ({ ...q, b: on(q.d, q.x), t: R.TH(q.d) })), arm = (q, s) => q.b.clone().add(new V3(Math.cos(q.t) * s, 8.1, -Math.sin(q.t) * s));
    { const g = mergeGeometries([new THREE.CylinderGeometry(0.13, 0.13, 8.9, 7).translate(0, 4.15, 0), new THREE.CylinderGeometry(0.06, 0.06, 1.8, 7).rotateZ(Math.PI / 2).translate(0, 8.1, 0)]); poles.forEach((q, i) => { I.poles[i].at = null; });
      byChunk(I.poles, 200, g, M.plank, q => M4.compose(on(q.d, q.x), Q.setFromAxisAngle(UP, R.TH(q.d)), S3.setScalar(1)), { cast: true, name: 'poles' }); }
    for (let i = 1; i < poles.length; i++) for (const s of [-0.8, 0.8]) { const a = arm(poles[i - 1], s), b = arm(poles[i], s); if (a.distanceTo(b) > 80) continue; for (let k = 0; k < 10; k++) for (const u of [k / 10, (k + 1) / 10]) { const p = a.clone().lerp(b, u); p.y -= 4 * 1.3 * u * (1 - u) - 0.12; pts.push(p); } }
    const w = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2b2622 })); w.name = 'wires'; root.add(w); }
  for (let x = -62; x < 62; x += 0.72) { const a = Math.atan(0.22), p = on(L.railD(x), x, 0.02); if (Math.abs(x) > 3.4 || Math.round(x * 3) % 2) add(boxG(0.24, 0.12, 2.3), M.plank, mtx(p, R.TH(L.railD(x)) + Math.atan(0.22))); }
  for (const s of [-0.75, 0.75]) for (let x = -62; x < 62; x += 3) stick(on(L.railD(x) + s, x, 0.13), on(L.railD(x + 3) + s, x + 3, 0.13), 0.045, M.rust, 5);
  const arrowM = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide, map: canvas(256, 128, (g, w, h) => { g.fillStyle = '#d8452e'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff3d6'; for (const x of [40, 118, 196]) { g.beginPath(); g.moveTo(x - 24, 14); g.lineTo(x + 6, 14); g.lineTo(x + 40, 64); g.lineTo(x + 6, 114); g.lineTo(x - 24, 114); g.lineTo(x + 10, 64); g.fill(); } }) });
  const topple = I.signs.map(({ d, x, turn }) => { const g = new THREE.Group(), put = (geo, m, y, z, rz) => { const o = new THREE.Mesh(geo, m); o.position.set(0, y, z); o.rotation.z = rz; o.castShadow = true; g.add(o); }; put(new THREE.CylinderGeometry(0.06, 0.06, 3, 8), M.steel, 1.5, 0, 0); if (turn) { const o = new THREE.PlaneGeometry(2.4, 1.2), u = o.attributes.uv; if (turn < 0) for (let i = 0; i < u.count; i++) u.setX(i, 1 - u.getX(i)); put(o, arrowM, 1.9, 0.08, 0); } else for (const s of [-1, 1]) put(boxG(1.7, 0.22, 0.05), M.cream, 2.75, 0.06 + 0.02 * s, s * 0.78); g.position.copy(on(d, x, 0)); g.rotation.order = 'YXZ'; g.rotation.y = R.TH(d); g.name = 'crossing sign'; root.add(g); return { g, d, x, a: 0, v: 0, down: false }; });

  /* ---- ramps, as solid as the physics' wedges ---- */
  const posterTex = canvas(512, 256, (g, w, h) => { const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#f2a24a'); s.addColorStop(0.55, '#f6cf8a'); s.addColorStop(1, '#e9b56b'); g.fillStyle = s; g.fillRect(0, 0, w, h); g.fillStyle = '#fbe8bd'; g.beginPath(); g.arc(150, 120, 62, 0, 7); g.fill();
    g.fillStyle = '#b5573a'; g.beginPath(); g.moveTo(0, 190); g.lineTo(60, 190); g.lineTo(80, 120); g.lineTo(150, 118); g.lineTo(172, 188); g.lineTo(300, 192); g.lineTo(330, 140); g.lineTo(420, 138); g.lineTo(440, 196); g.lineTo(w, 196); g.lineTo(w, h); g.lineTo(0, h); g.fill(); g.fillStyle = '#6e3527'; g.fillRect(0, 214, w, 50);
    g.save(); g.translate(330, 92); g.rotate(-0.22); g.fillStyle = '#e2463a'; rrect(g, -70, -8, 140, 30, 10); g.fill(); g.fillStyle = '#fff4dc'; rrect(g, -34, -32, 66, 28, 9); g.fill(); g.fillStyle = '#2a2320'; for (const x of [-42, 44]) { g.beginPath(); g.arc(x, 24, 17, 0, 7); g.fill(); } g.fillStyle = '#e8d2a8'; for (const x of [-42, 44]) { g.beginPath(); g.arc(x, 24, 7, 0, 7); g.fill(); } g.restore();
    const r = mulberry32(3); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${120 + r() * 100 | 0},${90 + r() * 70 | 0},60,${0.05 + r() * 0.16})`; g.fillRect(r() * w, r() * h, 2 + r() * 14, 1 + r() * 4); } for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(120,78,48,0.5)'; g.fillRect(r() * w, 0, 1 + r() * 2, h * r()); } });
  const posterM = new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.75, side: THREE.DoubleSide }); M.poster = posterM;
  const chevM = new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, map: canvas(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#fff3d6'; g.lineWidth = 34; g.lineJoin = 'miter'; for (const y of [70, 150, 230]) { g.beginPath(); g.moveTo(46, y); g.lineTo(128, y - 52); g.lineTo(210, y); g.stroke(); } g.globalCompositeOperation = 'destination-out'; const r = mulberry32(6); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${0.2 + 0.5 * r()})`; g.fillRect(r() * w, r() * h, 2 + r() * 12, 1 + r() * 4); } }) });
  for (const q of I.ramps) {
    const a = q.x - q.w / 2, b = q.x + q.w / 2, d1 = q.d + q.len, top = Math.max(H(d1, a), H(d1, b)) + q.h, lo = (d, x) => H(d, x) - 0.15, r = mulberry32(q.d * 31 | 0);
    const yAt = (u, x) => lerp(lerp(lo(q.d, a), lo(q.d, b), (x - a) / q.w), top, u); // the wedge's top, u along it
    const quad = (pts, mat, uvs) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(p => [p.x, p.y, p.z]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2)); const o = []; for (let i = 1; i < pts.length - 1; i++) o.push(0, i, i + 1); g.setIndex(o); const n = g.toNonIndexed(); n.computeVertexNormals(); const k = new THREE.Matrix4(); add(n, mat, k); };
    const p = (u, x, up = 0) => at(q.d + u * q.len, x, yAt(u, x) + up);
    if (q.kind !== 'billboard') { const m = Math.min(q.w * 0.42, 2.1), g = 0.07; for (let i = 0; i < 6; i++) { const u0 = 0.1 + 0.8 * i / 6, u1 = 0.1 + 0.8 * (i + 1) / 6, v0 = i / 6, v1 = (i + 1) / 6; quad([p(u0, q.x - m, g), p(u0, q.x + m, g), p(u1, q.x + m, g), p(u1, q.x - m, g)], chevM, [[0, v0], [1, v0], [1, v1], [0, v1]]); } }
    if (q.kind === 'slab') { // a tilted plate of rock with a broken edge
      const g = [], N = 7; for (let i = 0; i < N; i++) { const u0 = i / N, u1 = (i + 1) / N; quad([p(u0, a), p(u0, b), p(u1, b), p(u1, a)], M.slab, [[0, u0 * 1.6], [q.w / 4, u0 * 1.6], [q.w / 4, u1 * 1.6], [0, u1 * 1.6]]); }
      for (const [x, s] of [[a, -1], [b, 1]]) { const n = 8, out = i => 0.25 + 0.7 * r(), foot = []; for (let i = 0; i <= n; i++) { const u = i / n; foot.push(at(q.d + u * q.len + 0.1, x + s * out(i), H(q.d + u * q.len, x + s * 0.5) - 0.2)); } for (let i = 0; i < n; i++) { const u0 = i / n, u1 = (i + 1) / n, f = [p(u0, x), p(u1, x), foot[i + 1], foot[i]], t = [[u0 * 2, 1], [u1 * 2, 1], [u1 * 2, 0], [u0 * 2, 0]]; quad(s < 0 ? f : f.reverse(), M.rock, s < 0 ? t : t.reverse()); } }
      { const n = 6; for (let i = 0; i < n; i++) { const x0 = lerp(a, b, i / n), x1 = lerp(a, b, (i + 1) / n), j = 0.3 * r(); quad([p(1, x1), p(1, x0), at(d1 + 0.1 + j, x0, H(d1, x0) - 0.3), at(d1 + 0.1 + j, x1, H(d1, x1) - 0.3)], M.rock, [[i / n, 1], [i / n + 0.16, 1], [i / n + 0.16, 0], [i / n, 0]].map(([u, v]) => [u * 1.4, v * 0.5])); } }
    } else if (q.kind === 'billboard') {
      quad([p(0, a), p(0, b), p(1, b), p(1, a)], posterM, [[0, 0], [1, 0], [1, 1], [0, 1]]);
      for (const x of [a + 0.3, q.x, b - 0.3]) stick(p(0.05, x, -0.12), p(1, x, -0.12), 0.07, M.rust); for (const u of [0.35, 0.95]) stick(p(u, a, -0.1), p(u, b, -0.1), 0.06, M.rust);
      for (const x of [a + 0.4, b - 0.4]) { stick(p(0.95, x, -0.1), at(d1 + 0.6, x, H(d1 + 0.6, x) - 0.3), 0.1, M.plank); stick(at(d1 + 3.4, x * 1.1, H(d1 + 3.4, x * 1.1) + 0.12), at(d1 + 0.8, x, H(d1 + 0.8, x) + 0.2), 0.11, M.plank); }
    } else { // boards: the broken bridge's deck, or planks up a bale
      const br = q.kind === 'bridge', n = br ? 17 : 3;
      if (br) { for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, w = q.len / n * 0.9, j = (r() - 0.5) * 0.25, tilt = Math.atan2(top - lo(q.d, q.x), q.len), g = boxG(q.w + 0.2 + r() * 0.4, 0.1, w, 2.2); add(g, M.plank, mtx(p(u, q.x + j, -0.05), R.TH(q.d) + (r() - 0.5) * 0.02, tilt)); }
        for (const x of [a + 0.35, b - 0.35]) { stick(p(0, x, -0.22), p(1.03, x, -0.22), 0.14, M.plank); for (const u of [0.3, 0.65, 0.98]) stick(p(u, x, 0.05), at(q.d + u * q.len, x, H(q.d + u * q.len, x) - 1), 0.13, M.plank); }
        for (const s of [-1, 1]) { const x = s < 0 ? a - 0.05 : b + 0.05; for (const u of [0.12, 0.45, 0.8]) stick(p(u, x, -0.2), p(u + 0.01, x + s * 0.06, 1.0), 0.06, M.plank); stick(p(0.1, x, 0.85), p(s < 0 ? 0.83 : 0.5, x, 0.9), 0.05, M.plank); } }
      else { for (let i = 0; i < n; i++) { const x = lerp(a, b, (i + 0.5) / n), tilt = Math.atan2(top - lo(q.d, x), q.len); add(boxG(q.w / n * 0.94, 0.08, Math.hypot(q.len, top - lo(q.d, x)) + 0.15 * r(), 2.2), M.plank, mtx(p(0.5, x, -0.04), R.TH(q.d), tilt)); }
        add(new THREE.CylinderGeometry(0.6, 0.6, q.w - 0.3, 18).rotateZ(Math.PI / 2), hay().side, mtx(at(d1 - 0.75, q.x, H(d1 - 0.75, q.x) + 0.45), R.TH(d1))); }
    }
  }
  { // what is left of the bridge on the far bank, and stumps in the water beside the way
    for (let i = 0; i < 4; i++) add(boxG(6.2 - i * 0.3, 0.1, 0.4, 2.2), M.plank, mtx(on(81.6 + i * 0.46, 0.1 * i, 0.03), R.TH(82) + 0.03 * (i - 1)));
    for (const [d, x, h] of [[74.2, -2.7, 0.7], [74.4, 2.8, 1.0], [77.4, -2.6, 0.9], [77.2, 2.7, 0.5]]) stick(at(d, x, L.creekW() - 1), at(d + 0.1, x + 0.08, L.creekW() + h), 0.14, M.plank); }

  /* ---- loose things' looks (posed by the physics) ---- */
  function hay() { if (M.hay) return M.hay; const side = canvas(256, 256, (g, w, h) => { g.fillStyle = '#c79a4a'; g.fillRect(0, 0, w, h); const r = mulberry32(8); for (let i = 0; i < 2600; i++) { g.strokeStyle = `rgba(${150 + r() * 95 | 0},${112 + r() * 80 | 0},${42 + r() * 50 | 0},0.75)`; g.lineWidth = 0.8 + r(); const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 8 + r() * 22, y + (r() - 0.5) * 5); g.stroke(); } }),
    end = canvas(256, 256, (g, w, h) => { g.fillStyle = '#b98c40'; g.fillRect(0, 0, w, h); const r = mulberry32(9); for (let i = 0; i < 1500; i++) { const a = r() * 6.28, q = r() * 126; g.strokeStyle = `rgba(${140 + r() * 100 | 0},${104 + r() * 80 | 0},${40 + r() * 46 | 0},0.8)`; g.lineWidth = 1.2; g.beginPath(); g.arc(w / 2, h / 2, q, a, a + 0.25 + 6 / (q + 6)); g.stroke(); } g.strokeStyle = 'rgba(70,48,22,0.75)'; g.lineWidth = 4; g.beginPath(); for (let a = 0; a < 6.28 * 6; a += 0.1) { const q = 4 + a * 3.1; g.lineTo(w / 2 + q * Math.cos(a), h / 2 + q * Math.sin(a)); } g.stroke(); });
    return M.hay = { side: new THREE.MeshStandardMaterial({ map: side, roughness: 1, color: 0xb3a58c }), end: new THREE.MeshStandardMaterial({ map: end, roughness: 1, color: 0xb3a58c }) }; }
  const plankPanel = (w, h, rail) => { const gs = []; if (rail) { for (const x of [-w / 2 + 0.09, w / 2 - 0.09]) gs.push(boxG(0.14, h, 0.13, 1.4).translate(x, 0, 0)); for (const y of [-0.28, 0.08, 0.44]) gs.push(boxG(w, 0.15, 0.05, 1.4).translate(0, y, 0.05)); } else { const n = 9, r = mulberry32(12); for (let i = 0; i < n; i++) { const k = 0.06 + r() * 0.16; gs.push(boxG(w / n * 0.92, h - k, 0.035, 1.4).translate(-w / 2 + (i + 0.5) * w / n, -k / 2, 0.02)); } for (const y of [-0.3, 0.3]) gs.push(boxG(w, 0.1, 0.05, 1.4).translate(0, y, -0.025)); } return mergeGeometries(gs); };
  const drum = new THREE.LatheGeometry([[0, -0.5], [0.43, -0.5], [0.45, -0.47], [0.43, -0.44], [0.43, -0.19], [0.455, -0.165], [0.43, -0.14], [0.43, 0.14], [0.455, 0.165], [0.43, 0.19], [0.43, 0.44], [0.45, 0.47], [0.43, 0.5], [0.4, 0.46], [0, 0.46]].map(([x, y]) => new THREE.Vector2(x, y)), 16); drum.computeVertexNormals();
  const drumM = new THREE.MeshStandardMaterial({ map: P.tex.gravelly_sand.map, roughness: 0.6, metalness: 0.35, color: 0xffffff });
  function propMeshes(count) {
    const mk = (geo, mat, n) => new THREE.InstancedMesh(geo, mat, Math.max(1, n)); const bale = new THREE.CylinderGeometry(0.7, 0.7, 1.2, 22).rotateX(Math.PI / 2), [tg, tm] = (() => { const g = campGeo(P, 'old_tyre', { w: 0.74, lie: true }); g.geo.computeBoundingBox(); const s = g.geo.boundingBox; g.geo.translate(0, -(s.min.y + s.max.y) / 2, 0); return [g.geo, g.mat]; })();
    return { fence: mk(plankPanel(2.4, 1.2, false), M.grey, count.fence), cart: mk(cartGeo(), M.vert, count.cart), boat: mk(boatGeo(), M.vert, count.boat), stone: mk(phGeo(P, 'namaqualand_boulder_02', [1.45, 1.08, 1.35], false), P.models.namaqualand_boulder_02.mat, count.stone), rail: mk(plankPanel(2.6, 1.2, true), M.white, count.rail), wreck: mk(wreckGeo.clone().translate(0, -0.72, 0), wreckM, count.wreck), bale: mk(bale, [hay().side, hay().end, hay().end], count.bale), tyre: mk(tg, tm, count.tyre), barrel: mk(drum.clone(), drumM, count.barrel) };
  }
  const DRUMS = [0xd8553a, 0x3f8f8c, 0xe0b04a, 0xb8b0a2, 0xa5432e, 0x5a8a9a]; const drumCol = i => new THREE.Color(DRUMS[(i * 5 + 1) % DRUMS.length]);

  // fewer triangles: vertices snapped to a grid, what falls flat or doubles is dropped
  function cluster(g, c) { const a = g.attributes.position.array, out = [], seen = new Set(), k = i => [Math.round(a[i] / c), Math.round(a[i + 1] / c), Math.round(a[i + 2] / c)];
    for (let i = 0; i < a.length; i += 9) { const q = [k(i), k(i + 3), k(i + 6)], s = q.map(v => v.join()); if (s[0] === s[1] || s[1] === s[2] || s[0] === s[2]) continue; const id = [...s].sort().join('|'); if (seen.has(id)) continue; seen.add(id); for (const v of q) out.push(v[0] * c, v[1] * c, v[2] * c); }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return o; }
  /* ---- the junkyard ---- */
  const wreckGeo = (() => { const C = cars.buildCar('pickup'); C.setLevel({ engine: 0, tire: 0, handle: 0, nitro: 0, body: 3 }); C.group.updateMatrixWorld(true); const gs = [], keep = new Set(['hood', 'grille', 'fenderL', 'fenderR', 'doorL', 'doorR', 'roof', 'bedL', 'bedR', 'tailgate']);
    for (const p of C.parts) if (keep.has(p.id)) for (const o of p.objs) o.traverse(m => { if (!m.isMesh) return; const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrixWorld); for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k); gs.push(g); });
    gs.push(new THREE.BoxGeometry(1.7, 0.12, 4.6).toNonIndexed().translate(0, 0.42, 0)); for (const g of gs) for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    const g = cluster(mergeGeometries(gs), 0.075); g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); uv[i * 2] = (ax > ay && ax > az ? p.getZ(i) : p.getX(i)) / 2.2; uv[i * 2 + 1] = (ay > ax && ay > az ? p.getZ(i) : p.getY(i)) / 2.2; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y - 0.12, 0); return g; })();
  const rustTex = canvas(512, 512, (g, w, h) => { const r = mulberry32(4); g.fillStyle = '#d9cdb8'; g.fillRect(0, 0, w, h); for (let i = 0; i < 520; i++) { const x = r() * w, y = r() * h, q = 3 + r() * r() * r() * 90, c = r(); const a = g.createRadialGradient(x, y, 0, x, y, q); const k = c < 0.5 ? '122,62,34' : c < 0.8 ? '154,86,46' : '82,46,32'; a.addColorStop(0, `rgba(${k},0.5)`); a.addColorStop(0.6, `rgba(${k},0.3)`); a.addColorStop(1, `rgba(${k},0)`); g.fillStyle = a; g.fillRect(x - q, y - q, 2 * q, 2 * q); } });
  const wreckM = new THREE.MeshStandardMaterial({ map: rustTex, roughness: 0.8, metalness: 0.25, side: THREE.DoubleSide }), WCOL = [0x9fc0b8, 0xe0a070, 0xd8c890, 0xc87058, 0xa8b8c8, 0xe8e0d0], wreckCol = i => new THREE.Color(WCOL[i % WCOL.length]);
  { const wm = wreckM, COL = [0x9fc0b8, 0xe0a070, 0xd8c890, 0xc87058, 0xa8b8c8, 0xe8e0d0];
    const list = I.wrecks.map((q, i) => ({ ...q, col: new THREE.Color(COL[i % COL.length]) })); // heaps of them at the back and sides of the yard
    for (const [d, x, up, yaw, roll] of [[17.2, -13.2, 1.42, 0.7, 0.05], [20.3, 14.2, 1.42, -0.7, -0.06], [-6, -19, 0, 0.3, 0], [-6, -18.8, 1.42, 0.2, 0.08], [-5.6, -19.2, 2.84, 0.5, -0.05], [-10, 17, 0, 0.1, 0], [-10.2, 17, 1.42, -0.1, 0.05], [2, 24, 0, 1.5, 0], [2, 24.2, 1.42, 1.4, 0], [1.6, 24, 2.84, 1.6, 0.07], [12, 25, 0, 1.2, 0], [-1, -26, 0, 1.4, 0], [-1, -26, 1.42, 1.6, 0.04], [9, -27, 0, 0.8, 0], [23, -24, 0, 2.2, 0]]) list.push({ d, x, up, yaw, roll, col: new THREE.Color(COL[(list.length * 5 + 2) % COL.length]) });
    byChunk(list, 60, wreckGeo, wm, q => M4.compose(on(q.d, q.x, -0.1 + (q.up || 0)), Q.setFromEuler(E.set(q.up ? q.roll : 0.02, R.TH(q.d) + q.yaw, q.roll || 0.03, 'YXZ')), S3.setScalar(1)), { cast: true, name: 'wrecks' }); }
  for (const [d, x, w, yaw] of [[-14, -14, 5, 0], [-14, -7, 5, 0.04], [-14, 0, 5, 0], [-14, 7, 5, -0.05], [-14, 14, 5, 0], [28, -31, 6, 1.4], [16, -31, 6, 1.5], [4, -32, 6, 1.6], [26, 31, 6, 1.7], [14, 31, 6, 1.6], [2, 32, 6, 1.5]]) { const f = frame(d, x, yaw); f(boxG(w * 1.02, 2.5, 0.05, 2.1), M.iron, 0, 1.1, 0); f(boxG(0.14, 3, 0.14), M.plank, -w / 2, 1.2, 0.1); }
  { // the gate: two posts, a beam of scrap with a tyre hung from it
    const y = H(L.GATE, 0) + 10.6, g = (x, u) => at(L.GATE, x, y + u); for (const x of [-11.3, 11.3]) stick(on(L.GATE, x, -0.4), g(x, 0.4), 0.17, M.plank); stick(g(-12, 0), g(12, 0.15), 0.15, M.plank); stick(g(-12, -0.9), g(12, -0.8), 0.09, M.plank); for (const x of [-7.6, -3.8, 3.8, 7.6]) stick(g(x - 0.9, -0.85), g(x + 0.9, 0.05), 0.06, M.plank);
    const f = frame(L.GATE, 0, 0, y); f(boxG(5.6, 1.3, 0.06, 2.1), M.iron, 0, 0.75, 0); f(new THREE.TorusGeometry(0.46, 0.16, 10, 22), M.tyre, 0, 0.75, 0.1); for (const [x, u] of [[-6.4, -1.75], [5.2, -1.6], [8.9, -2.0]]) { f(new THREE.TorusGeometry(0.42, 0.15, 10, 22), M.tyre, x, u, 0, 0.4); stick(g(x, -0.9), g(x, u + 0.5), 0.02, M.dark); } }
  { const f = frame(...L.SHED); f(boxG(4, 2.6, 0.08, 2.1), M.iron, 0, 1.3, 2.4); f(boxG(4, 2.6, 0.08, 2.1), M.iron, 0, 1.3, -2.4); f(boxG(0.08, 2.6, 4.8, 2.1), M.iron, -2, 1.3, 0); f(boxG(0.08, 2.6, 4.8, 2.1), M.plank, 2, 1.3, 0); f(boxG(0.1, 2, 1.1), M.dark, 2.0, 1.0, 0.4); f(boxG(4.7, 0.08, 5.6, 2.1), M.iron, 0, 2.75, 0, 0, 0, 0.1); }
  { // the standing billboard, the same picture as the fallen one
    const f = frame(99, -12.5, 0.5); f(new THREE.PlaneGeometry(7.2, 3.4), posterM, 0, 4.1, 0.12); f(boxG(7.3, 0.12, 0.12), M.plank, 0, 2.35, 0); f(boxG(7.3, 0.12, 0.12), M.plank, 0, 5.85, 0); for (const x of [-3.2, 3.2]) stick(on(99 + x * 0.06, -12.5 + x, -0.3), on(99 + x * 0.06, -12.5 + x, 5), 0.13, M.plank); }

  /* ---- the gas station ---- */
  const wall = canvas(512, 256, (g, w, h) => { const r = mulberry32(6); g.fillStyle = '#efe3c6'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8553a'; g.fillRect(0, h * 0.62, w, 26); g.fillStyle = '#3f8f8c'; g.fillRect(0, h * 0.62 + 30, w, 9); g.fillStyle = '#22333a'; for (const x of [40, 200]) g.fillRect(x, 58, 130, 82); g.fillStyle = 'rgba(190,220,225,0.35)'; for (const x of [40, 200]) { g.beginPath(); g.moveTo(x + 14, 140); g.lineTo(x + 58, 58); g.lineTo(x + 84, 58); g.lineTo(x + 40, 140); g.fill(); } g.strokeStyle = '#fff6df'; g.lineWidth = 7; for (const x of [40, 200]) g.strokeRect(x, 58, 130, 82); g.fillStyle = '#3f8f8c'; g.fillRect(378, 58, 74, 198); g.fillStyle = '#22333a'; g.fillRect(390, 72, 50, 74); for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${130 + r() * 70 | 0},${100 + r() * 50 | 0},60,${0.04 + r() * 0.12})`; g.fillRect(r() * w, r() * h, 1 + r() * 9, 1 + r() * 16); } });
  const wallM = new THREE.MeshStandardMaterial({ map: wall, roughness: 0.9 });
  { const f = frame(129, 10.5); f(boxG(10.4, 0.16, 12.5), M.concrete, 0, 0.0, 0); // canopy on four posts, two pumps on their island
    for (const x of [-3, 3]) for (const z of [-4.2, 4.2]) f(new THREE.CylinderGeometry(0.13, 0.13, 4.6, 10), M.cream, x, 2.3, z); f(boxG(8.6, 0.5, 11.4), M.cream, 0, 4.75, 0); f(boxG(8.7, 0.2, 11.5), M.coral, 0, 4.8, 0); f(boxG(8.5, 0.05, 11.3), M.concrete, 0, 4.49, 0);
    f(boxG(1.1, 0.22, 7), M.concrete, 0, 0.12, 0); for (const z of [2.4, -2.4]) { f(boxG(0.78, 1.35, 0.55), M.coral, 0, 0.85, z); f(boxG(0.7, 0.3, 0.5), M.cream, 0, 1.68, z); f(boxG(0.05, 0.34, 0.36), M.glass, -0.4, 1.12, z); f(new THREE.SphereGeometry(0.24, 14, 10), M.lampGlobe = M.lampGlobe || std(0xfff4d8, { emissive: 0xffd890, emissiveIntensity: 0.5 }), 0, 2.02, z); f(new THREE.TorusGeometry(0.28, 0.025, 6, 14, 3.4), M.dark, -0.42, 0.75, z + 0.1, Math.PI / 2); } }
  { const f = frame(130, 20.5); f(boxG(7.2, 3.6, 10), M.cream, 0, 1.8, 0); f(new THREE.PlaneGeometry(10, 3.6), wallM, -3.63, 1.8, 0, -Math.PI / 2); f(new THREE.PlaneGeometry(7.2, 3.6), wallM, 0, 1.8, 5.03); f(boxG(7.8, 0.3, 10.6), M.teal, 0, 3.7, 0); f(boxG(1.9, 0.08, 9.4, 2.1), M.iron, -4.4, 2.95, 0, 0, 0, 0.14); f(boxG(1.2, 0.7, 1.4), M.steel, 1, 4.2, 2); }
  const signG = new THREE.Group(), signM = std(0xfff2d2, { emissive: 0xffc060, emissiveIntensity: 0.0, roughness: 0.5 }); // the tall sign: a fuel drop in a ring, turning once the place is reached
  { const f = frame(116.5, 7.2); f(new THREE.CylinderGeometry(0.13, 0.17, 8.2, 10), M.steel, 0, 4.1, 0); f(boxG(0.9, 0.4, 0.9), M.concrete, 0, 0.1, 0); signG.position.copy(on(116.5, 7.2, 9.1)); signG.rotation.y = R.TH(116) ; root.add(signG);
    const drop = new THREE.Shape(); drop.moveTo(0, 0.85); drop.bezierCurveTo(0.2, 0.4, 0.52, 0.12, 0.52, -0.22); drop.bezierCurveTo(0.52, -0.62, 0.25, -0.75, 0, -0.75); drop.bezierCurveTo(-0.25, -0.75, -0.52, -0.62, -0.52, -0.22); drop.bezierCurveTo(-0.52, 0.12, -0.2, 0.4, 0, 0.85);
    const parts = [[new THREE.CylinderGeometry(1.35, 1.35, 0.28, 32).rotateX(Math.PI / 2), M.coral], [new THREE.CylinderGeometry(1.14, 1.14, 0.32, 32).rotateX(Math.PI / 2), signM], [new THREE.ExtrudeGeometry(drop, { depth: 0.38, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.19), M.teal]]; for (const [g, m] of parts) { const o = new THREE.Mesh(g, m); o.castShadow = true; signG.add(o); } }
  const tower = (d, x, hgt, half) => { for (const a of [-1, 1]) for (const b of [-1, 1]) stick(on(d + a * half, x + b * half, -0.3), at(d + a * half * 0.62, x + b * half * 0.62, H(d, x) + hgt), 0.08, M.rust); for (const k of [0.3, 0.62]) { const c = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => { const s = half * lerp(1, 0.62, k); return at(d + a * s, x + b * s, H(d, x) + hgt * k); }); c.forEach((p, i) => { stick(p, c[(i + 1) % 4], 0.045, M.rust); const e = [[-1, -1], [-1, 1], [1, 1], [1, -1]][(i + 1) % 4], s = half * lerp(1, 0.62, Math.max(0, k - 0.3)); stick(p, at(d + e[0] * s, x + e[1] * s, H(d, x) + hgt * Math.max(0, k - 0.3)), 0.03, M.rust); }); } };
  tower(139, -14, 6.4, 1.5); { const f = frame(139, -14); f(new THREE.CylinderGeometry(2.0, 2.0, 2.9, 22), M.iron, 0, 7.8, 0); f(new THREE.ConeGeometry(2.2, 1.0, 22), M.iron, 0, 9.7, 0); }

  /* ---- the ranch ---- */
  { const f = frame(436, -17, 0.12); f(boxG(11, 4.2, 13, 2), M.red, 0, 2.1, 0); const sh = new THREE.Shape(); sh.moveTo(-5.5, 0); sh.lineTo(-4.0, 2.3); sh.lineTo(0, 3.7); sh.lineTo(4.0, 2.3); sh.lineTo(5.5, 0); sh.lineTo(-5.5, 0); const g = new THREE.ExtrudeGeometry(sh, { depth: 13, bevelEnabled: false }); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 2, u.getY(i) / 2); f(g, M.red, 0, 4.2, -6.5);
    for (const s of [-1, 1]) { f(boxG(2.95, 0.12, 13.9, 2.1), M.iron, s * 4.85, 5.35, 0, 0, 0, -s * 0.993); f(boxG(4.45, 0.12, 13.9, 2.1), M.iron, s * 2.05, 7.28, 0, 0, 0, -s * 0.337); }
    f(boxG(4.2, 3.6, 0.1, 2), M.grey, 0, 1.8, 6.56); for (const r of [0.71, -0.71]) f(boxG(5.3, 0.22, 0.06, 2), M.white, 0, 1.8, 6.64, 0, 0, r); for (const x of [-2.2, 2.2]) f(boxG(0.24, 3.8, 0.1, 2), M.white, x, 1.9, 6.62); f(boxG(4.6, 0.24, 0.1, 2), M.white, 0, 3.75, 6.62); f(boxG(1.5, 1.4, 0.1, 2), M.dark, 0, 5.8, 6.52); for (const s of [-1, 1]) f(boxG(0.24, 4.2, 0.12, 2), M.white, s * 5.45, 2.1, 6.5); }
  tower(426, 10.5, 8.6, 1.3); { const f = frame(420.5, 12); f(new THREE.CylinderGeometry(1.7, 1.7, 0.9, 24, 1, true), M.iron, 0, 0.35, 0); f(new THREE.CylinderGeometry(1.6, 1.6, 0.02, 24), M.glass, 0, 0.62, 0); }
  const rotor = new THREE.Group(), head = new THREE.Group(); { head.position.copy(on(426, 10.5, 9.0)); head.rotation.y = R.TH(426) + 0.5; root.add(head); head.add(rotor); rotor.position.z = 0.55; const gs = []; for (let i = 0; i < 16; i++) { const g = boxG(0.42, 1.25, 0.03).translate(0, 1.25, 0); g.rotateY(0.42); g.rotateZ(i * Math.PI / 8); gs.push(g); } gs.push(new THREE.TorusGeometry(1.15, 0.025, 6, 30), new THREE.TorusGeometry(1.8, 0.025, 6, 30), new THREE.CylinderGeometry(0.16, 0.16, 0.4, 12).rotateX(Math.PI / 2));
    const mk = (g, m, p) => { const o = new THREE.Mesh(g, m); o.castShadow = true; p.add(o); return o; }; mk(mergeGeometries(gs), M.white, rotor); mk(boxG(0.05, 0.95, 1.5).translate(0, 0, -2.1), M.coral, head); mk(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).rotateX(Math.PI / 2).translate(0, 0, -0.8), M.rust, head); spin.push(rotor); }

  const beyond = drawBeyond({ M, R, I, at, on, add, frame, stick, boxG, mtx, byChunk, natural, model, H, std, spin, root, P, PL, M4 });


  K.makeGoals(M.plank); K.mergeBins();

  /* ---- the train: along the far side of the valley, all day ---- */
  const train = new THREE.Group(); root.add(train); const TX = -168, TY = (() => { let m = -99; for (let z = 260; z > -500; z -= 26) m = Math.max(m, outer(TX + 18 * Math.sin(z / 170), z)[0]); return Math.min(m, 6) - 1; })(), trackX = z => TX + 18 * Math.sin(z / 170) - 150 * Math.max(0, (-370 - z) / 190) ** 2;
  { const pos = [], idx = [], uv = []; let i = 0; for (let z = 300; z > -560; z -= 14, i++) { const x = trackX(z); for (const [dx, y] of [[-9, TY - 7], [-2.2, TY - 0.3], [2.2, TY - 0.3], [9, TY - 7]]) { pos.push(x + dx, y, z); uv.push(dx / 5, z / 5); } if (i) for (let k = 0; k < 3; k++) { const a = (i - 1) * 4 + k, b = a + 4; idx.push(a, a + 1, b, a + 1, b + 1, b); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, phMat(P, 'gravelly_sand', { side: THREE.DoubleSide, color: 0xffe2c0 })); m.name = 'embankment'; root.add(m);
    const cars_ = [], put = (w, h, l, c, y) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), std(c, { roughness: 0.7 })); o.position.y = y; return o; }; const COLS = [0x9a4a32, 0x7a6a52, 0x3f6f78, 0xa8743c, 0x8a3c30, 0x6a7a5a];
    for (let k = 0; k < 13; k++) { const w = new THREE.Group(); if (k === 0) { w.add(put(3, 2.6, 13, 0xd8653a, 2.3), put(3.05, 0.5, 13.1, 0xf0e0c0, 1.6), put(3, 1.1, 4, 0xd8653a, 4.0)); } else w.add(put(3, k % 4 === 2 ? 1.9 : 3.2, 12.4, COLS[k % COLS.length], k % 4 === 2 ? 1.9 : 2.6)); w.add(put(2.4, 0.7, 11, 0x2a2624, 0.6)); train.add(w); cars_.push(w); } train.userData.cars = cars_; }
  /* ---- birds: flocks on the ground that rise as the car comes, and three high up ---- */
  const wingG = s => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.12, 0, 0, 0.16, s * 0.42, 0, 0.02, s * 0.42, 0, 0.02, 0, 0, 0.16, s * 0.36, 0, 0.16], 3)); g.computeVertexNormals(); return g; };
  const birdM = new THREE.MeshStandardMaterial({ color: 0x3a322c, roughness: 1, side: THREE.DoubleSide }), flock = [];
  I.birds.forEach(b => { for (let i = 0; i < b.n; i++) { const d = b.d + (rr() - 0.5) * 7, x = b.x + (rr() - 0.5) * 7; flock.push({ d: b.d, home: on(d, x, 0.12), t: -1, wait: rr() * 0.35, v: new V3((b.x > 0 ? 1 : -1) * (3 + rr() * 5), 5 + rr() * 3.5, -(5 + rr() * 6)), ph: rr() * 6, k: 0.9 + rr() * 0.5, p: new V3(), ry: rr() * 6 }); } });
  for (let i = 0; i < 14; i++) flock.push({ soar: true, c: new V3((i < 4 ? -30 + 34 * i : -60 - 12 * i + 60 * (i % 2)), (i < 4 ? 34 : L.levelAt(-110 - 115 * i) + 38) + 5 * (i % 4), -110 - (i < 4 ? 95 : 115) * i), r: 16 + 5 * i, w: 0.22 + 0.05 * i, ph: i * 2, k: 3.2, p: new V3() });
  const bird = [-1, 1].map(s => { const m = new THREE.InstancedMesh(wingG(s), birdM, flock.length); m.frustumCulled = false; root.add(m); return m; }), bodyM = new THREE.InstancedMesh(new THREE.ConeGeometry(0.075, 0.42, 6).rotateX(-Math.PI / 2), birdM, flock.length); bodyM.frustumCulled = false; root.add(bodyM);
  /* ---- tumbleweeds ---- */
  const weedG = (() => { const gs = [], r = mulberry32(2); for (let i = 0; i < 26; i++) gs.push(new THREE.TorusGeometry(0.34 + r() * 0.14, 0.009, 3, 12, 2 + r() * 4).rotateX(r() * 6).rotateY(r() * 6).rotateZ(r() * 6)); return mergeGeometries(gs); })();
  const weeds = [40, 92, 168, 206, 258, 376, 304, 884, 948, 1012, 1110, 1212, 1308].map((d, i) => ({ d, x0: -46 - (i % 6) * 7, sp: 3.4 + (i % 3), t: i * 5.3 })), weedM = new THREE.InstancedMesh(weedG, std(0x9a7a4c, { roughness: 1 }), weeds.length); weedM.name = 'tumbleweeds'; weedM.castShadow = true; weedM.frustumCulled = false; root.add(weedM);

  /* ---- sky and light: morning at the junkyard, evening by the ranch ---- */
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({ uniforms: { a: { value: P.sky }, b: { value: PL.sky }, ra: { value: 0 }, rb: { value: 0 }, k: { value: 0 }, tint: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: 'varying vec3 v; void main() { v = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform sampler2D a, b; uniform float ra, rb, k; uniform vec3 tint; varying vec3 v; vec3 s(sampler2D t, float r, vec3 d) { float u = fract((atan(d.z, d.x) - r) / 6.2831853 + 0.5); return textureGrad(t, vec2(u, clamp(asin(clamp(d.y, -1.0, 1.0)) / 1.5707963, 0.002, 1.0)), vec2(0.0), vec2(0.0)).rgb; }
      void main() { vec3 d = normalize(v); vec3 c = mix(s(a, ra, d), s(b, rb, d) * tint, k); gl_FragColor = vec4(c, 1.0); #include <colorspace_fragment>
    }`.replace(' #include', '\n#include'), side: THREE.BackSide, depthWrite: false, fog: false }));
  dome.renderOrder = -1; dome.frustumCulled = false; root.add(dome);
  const AZ = [Math.atan2(0.78, 0.62), Math.atan2(-0.62, -0.78)], EL = [44, 17].map(THREE.MathUtils.degToRad); // where the sun is in the land's frame: behind on the left, then ahead on the left
  dome.material.uniforms.ra.value = AZ[0] - (P.sun.u - 0.5) * Math.PI * 2; dome.material.uniforms.rb.value = AZ[1] - (PL.sun.u - 0.5) * Math.PI * 2; dome.material.uniforms.tint.value.setRGB(1.16, 1.02, 0.88);
  const envOf = K.envOf, env = [envOf(P.env, dome.material.uniforms.ra.value, '#a8916e', '#5a4a38'), envOf(PL.env, dome.material.uniforms.rb.value, '#b08a62', '#5c4634')];
  const cA = new THREE.Color(), cB = new THREE.Color();
  let tod = 0;
  function setTime(t, sunLight, sunDir, fog, hemi) {
    tod = t; const k = ss((t - 0.3) / 0.4), w = ss(t); dome.material.uniforms.k.value = k;
    const az = AZ[k < 0.5 ? 0 : 1], el = k < 0.5 ? lerp(EL[0], EL[0] * 0.8, k * 2) : lerp(EL[1] * 1.3, EL[1], k * 2 - 1);
    sunDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).applyAxisAngle(UP, -K.yawOf());
    sunLight.color.copy(cA.set(0xfff0dc)).lerp(cB.set(0xffc182), w); sunLight.intensity = lerp(3.5, 3.9, w) * (0.35 + 0.65 * Math.min(1, Math.abs(k - 0.5) * 3));
    const red = clamp((t - 1) / 0.3, 0, 1); dome.material.uniforms.tint.value.setRGB(1.16 + 0.14 * red, 1.02 - 0.16 * red, 0.88 - 0.24 * red); if (red) sunLight.color.lerp(cB.set(0xff9450), red * 0.7);
    fog.color.copy(cA.set(0xb4c6d4)).lerp(cB.set(0xe6c3a2), w); if (red) fog.color.lerp(cB.set(0xe8a47e), red * 0.7); rangeM.color.copy(fog.color).lerp(cB.set(w > 0.5 ? 0x8a6f86 : 0x7f9bb8), 0.5); fog.near = lerp(140, 100, w); fog.far = lerp(1900, 1250, w); scene.environment = env[k < 0.5 ? 0 : 1]; scene.environmentIntensity = lerp(1.4, 2.3, w); hemi.intensity = lerp(0.45, 0.8, w);
  }
  function resetRun() { K.resetFalls(); for (const b of flock) b.t = -1; for (const s of topple) { s.a = s.v = 0; s.down = false; s.g.rotation.x = 0; } }
  function update(dt, camPos, carD, flying, arrived, carX = 0) {
    K.runFalls(dt);
    for (const s of topple) { if (!s.down && flying && Math.abs(carD - s.d) < 2.6 && Math.abs(carX - s.x) < 1.3) { s.down = true; s.v = 9; } if (s.down && s.a < 1.5) { s.v += dt * 12; s.a = Math.min(1.5, s.a + s.v * dt); s.g.rotation.x = -s.a; } }
    uTime.value += dt; const t = uTime.value; dome.position.copy(camPos); root.worldToLocal(dome.position);
    K.cull(dome.position, carD);
    M.water.userData.flow.offset.x = (M.water.userData.flow.offset.x + dt * 0.05) % 1;
    beyond(t); waveGoal(t); for (const s of spin) s.rotation.z -= dt * 1.5; if (arrived) { signG.rotation.y += dt * 2.4; signM.emissiveIntensity = Math.min(1.6, signM.emissiveIntensity + dt * 3); } else { signG.rotation.y += (R.TH(116) - signG.rotation.y) * Math.min(1, dt * 3); signM.emissiveIntensity = Math.max(0.05, signM.emissiveIntensity - dt); }
    const L0 = 830, head_ = ((t * 15 + 330) % L0); train.userData.cars.forEach((w, k) => { const z = 290 - ((head_ - k * 13.4 + L0) % L0), x = trackX(z), dx = trackX(z - 1) - x; w.position.set(x, TY - 0.2, z); w.rotation.y = Math.atan2(-dx, 1); });
    flock.forEach((b, i) => { let flap = 0;
      if (b.soar) { const a = b.ph + t * b.w; b.p.set(b.c.x + Math.cos(a) * b.r, b.c.y + Math.sin(t * 0.4 + b.ph), b.c.z + Math.sin(a) * b.r); flap = 0.12 + 0.1 * Math.sin(t * 0.9 + b.ph); E.set(0, -a, 0.25); }
      else { if (b.t < 0 && flying && carD > b.d - 34 && carD < b.d + 10) b.t = 0; if (b.t >= 0) { b.t += dt; const u = Math.max(0, b.t - b.wait), e = Math.min(u, 0.5); b.p.copy(b.home).addScaledVector(b.v, u * (0.35 + 0.65 * Math.min(1, u * 1.2))); if (u > 9) b.p.y = -500; flap = u > 0 ? Math.sin(t * 24 + b.ph) * 0.95 : 0; E.set(-0.25 * Math.min(1, e * 2), Math.atan2(-b.v.x, -b.v.z), 0); } else { b.p.copy(b.home); if (Math.sin(t * 2.3 + b.ph * 5) > 0.75) b.p.y -= 0.05; flap = -1.25; E.set(Math.sin(t * 2.3 + b.ph * 5) > 0.75 ? 0.5 : 0, b.ry, 0); } }
      S3.setScalar(b.k); Q.setFromEuler(E); M4.compose(b.p, Q, S3); bodyM.setMatrixAt(i, M4); for (const [j, s] of [[0, -1], [1, 1]]) { const q = new THREE.Quaternion().setFromAxisAngle(P3.set(0, 0, 1), s * flap); M4.compose(b.p, Q.clone().multiply(q), S3); bird[j].setMatrixAt(i, M4); } });
    bodyM.instanceMatrix.needsUpdate = true; for (const m of bird) m.instanceMatrix.needsUpdate = true;
    weeds.forEach((w, i) => { w.t += dt; const x = w.x0 + (w.t * w.sp) % 108, y = Math.abs(Math.sin(w.t * w.sp * 0.62)) * 0.55; M4.compose(on(w.d + 4 * Math.sin(x / 9), clamp(x, -62, 62), 0.45 + y), Q.setFromEuler(E.set(0, 0, -x * 2.1)), S3.setScalar(1.15)); weedM.setMatrixAt(i, M4); }); weedM.instanceMatrix.needsUpdate = true;
  }
  const BCOL = [0xffffff, 0xffb09a, 0xf2e0b0, 0xc8d8ff], boatCol = i => new THREE.Color(BCOL[i % 4]);
  return { showGoal, boatCol, root, dispose: K.dispose, place: K.place, pump, setTime, update, resetRun, snap: K.snap, propMeshes, drumCol, wreckCol, get tod() { return tod; }, M };
}

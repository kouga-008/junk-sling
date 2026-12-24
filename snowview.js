// Draws the snow country of snow.js, once, in the land's own frame (landview.js draws the wasteland; landkit.js holds what they share):
// the ground, the forest, the mountains round it, the sky from morning through a snowy dusk, a night with northern lights and a
// pink dawn to bright day, and falling snow. What stands on it and what moves is in snowthings.js.
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import * as L from './snow.js';
import { mulberry32, D_MIN } from './places.js';
import { makeKit, makeMotes, makeDome, makeTimes, turned } from './landkit.js';
import { drawThings } from './snowthings.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, { ss, n2 } = L;
const V3 = THREE.Vector3, UP = new V3(0, 1, 0), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), S3 = new V3(), P3 = new V3();
export const TOD = [[0, 0.12], [0.85, 1.05], [1.95, 2.08], [2.9, 3.12], [3.95, 4]]; // the time of day each stage begins and ends at (setTime)
// a pack that did not load (or only partly): plain stand-ins, so the land is there all the same
const PLAIN = { snow: [226, 234, 246], rock: [96, 99, 108], ice: [70, 124, 150], bark: [110, 84, 62], weathered_brown_planks: [134, 104, 76] };
function wholePack(pk) {
  if (pk.ready) return pk;
  const flat = (r, g, b, srgb) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
  const nor = flat(128, 128, 255), tex = {}; for (const k of Object.keys(PLAIN)) tex[k] = pk.tex[k] || { map: flat(...PLAIN[k], true), nor, arm: null };
  const sky = (a, b, u) => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, 64, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return { sky: t, env: c, sun: { u } }; };
  const day = sky('#4a6fae', '#cfe0f2', 0.8), skies = { dusk: sky('#5a7088', '#c8b8a0', 0.55), dawn: sky('#4a68b8', '#f0c8b0', 0.59) };
  return { ...pk, ...day, ...(pk.sky && pk.env && pk.sun ? { sky: pk.sky, env: pk.env, sun: pk.sun } : {}), tex, img: pk.img || {}, models: pk.models || {}, skies: { ...skies, ...Object.fromEntries(Object.entries(pk.skies || {}).filter(([, q]) => q.sky && q.env && q.sun)) } };
}
export function createSnow(ctx) {
  const { scene, phMat, aniso } = ctx, P = wholePack(ctx.P), R = L.master(), I = L.items(), H = L.heightAt, rr = mulberry32(177);
  // what steep ground is made of (the ground's third road number): 0 walls of packed snow, 1 ice, 2 rock
  const wallOf = (d, x) => L.inRun(d) > 0.3 && Math.abs(x) < 18 || L.onGlacier(d) > 0.3 || L.lakeMask(d, x) > 0.3 ? 1 : L.onSlope(d) > 0.3 && Math.abs(x) > 11 ? 2 : 0;
  const K = makeKit(ctx, L, { P, edge: wallOf, pick: c => ({ t: I.trees, r: I.rocks, l: I.lamps, s: I.signs })[c] || I.poles, see: { trees: 420, boulders: 420, blocks: 560, signs: 240, reeds: 130 } });
  const { root, at, on, dMax, std, uTime, grid, byChunk } = K, uNight = { value: 0 }, uSnow = { value: 0 }, M = {};
  Object.assign(M, {
    plank: phMat(P, 'weathered_brown_planks'), grey: phMat(P, 'weathered_brown_planks', { color: 0xb9b6b4 }), red: phMat(P, 'weathered_brown_planks', { color: 0xd8493a }), yellow: phMat(P, 'weathered_brown_planks', { color: 0xffc24a }), blue: phMat(P, 'weathered_brown_planks', { color: 0x5f9be0 }), white: phMat(P, 'weathered_brown_planks', { color: 0xfff8f0 }),
    bark: phMat(P, 'bark'), snow: phMat(P, 'snow', { roughness: 0.95 }), rock: phMat(P, 'rock'), dark: std(0x23262b, { roughness: 0.7 }), steel: std(0x8b9299, { metalness: 0.65, roughness: 0.4 }),
    ice: phMat(P, 'ice', { roughness: 0.14, color: 0xd9f3ff, emissive: 0x0b2e40 }), vert: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), lit: std(0xffd48a, { emissive: 0xffa63d, emissiveIntensity: 0.4 }), rope: std(0x3b3f45, { roughness: 0.9 }),
  });
  /* ---- the ground: soft snow, packed snow, clear ice with its cracks, rock; steep ground is walls of snow, of ice or of rock ---- */
  const ground = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  ground.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tS: { value: P.tex.snow.map }, tR: { value: P.tex.rock.map }, tI: { value: P.tex.ice.map }, nS: { value: P.tex.snow.nor }, nR: { value: P.tex.rock.nor }, nI: { value: P.tex.ice.nor }, uNight });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMix; attribute vec3 aRoad; varying vec4 vMix; varying vec3 vRoad, vLp, vTx, vTz, vNo; varying float vUpN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMix = aMix; vRoad = aRoad; vLp = position; vUpN = normal.y; vNo = normal; vTx = normalMatrix * vec3(1.,0.,0.); vTz = normalMatrix * vec3(0.,0.,1.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vMix; varying vec3 vRoad, vLp, vTx, vTz, vNo; varying float vUpN; uniform sampler2D tS, tR, tI, nS, nR, nI; uniform float uNight; float gIce, gRock, gWall, gWIce, gPack; vec2 gWp;
      float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <map_fragment>', `{
        vec2 p = vLp.xz; float n1 = texture2D(tR, p * 0.009).g, n3 = texture2D(tR, p * 0.09).g, far = -vViewPosition.z;
        vec4 m = vMix; m = pow(max(m * (vec4(0.75) + 0.9 * vec4(n3, 0.7 - n3, n3, 0.4)), 0.0), vec4(2.6)); m /= max(m.x + m.y + m.z + m.w, 1e-4);
        vec3 s = mix(texture2D(tS, p / 5.0).rgb, texture2D(tS, p / 17.0).rgb, 0.5); s *= 0.90 + 0.22 * n1;
        vec3 k = s * vec3(0.80, 0.865, 0.95); float w = vRoad.x * 19.0, rib = sin(w) * (1.0 - smoothstep(0.4, 1.4, fwidth(w))); k *= 1.0 + 0.05 * rib - 0.10 * (1.0 - smoothstep(0.2, 0.42, n3));
        vec3 i = mix(texture2D(tI, p / 11.0).rgb, texture2D(tI, p.yx / 29.0 + 0.37).rgb, 0.35); i = i * vec3(0.86, 1.0, 1.08) + 0.10 * smoothstep(0.35, 0.6, n1);
        vec3 r = mix(texture2D(tR, p / 6.0).rgb, texture2D(tR, p / 2.1).rgb, 0.35) * vec3(0.92, 0.95, 1.05);
        vec3 c = s * m.x + k * m.y + i * m.z + r * m.w;
        gWall = (1.0 - smoothstep(0.58, 0.80, vUpN)); gWp = abs(vNo.x) > abs(vNo.z) ? vLp.zy : vLp.xy; gWIce = gWall * clamp(1.0 - abs(vRoad.z - 1.0), 0.0, 1.0); float wr = gWall * clamp(vRoad.z - 1.0, 0.0, 1.0);
        vec3 ws = s * vec3(0.78, 0.86, 0.97) * (0.94 + 0.07 * sin(vLp.y * 5.2 + n1 * 9.0) + 0.05 * sin(vLp.y * 13.0 + n3 * 5.0));
        vec3 wi = mix(texture2D(tI, gWp / vec2(6.0, 13.0)).rgb, texture2D(tI, gWp / 21.0).rgb, 0.4) * vec3(0.72, 1.12, 1.30) * (0.8 + 0.5 * texture2D(tR, gWp * vec2(0.22, 0.02)).g + 0.25 * smoothstep(0.0, 1.0, vUpN));
        vec3 wk = mix(texture2D(tR, gWp / 7.0).rgb, texture2D(tR, gWp / 2.6).rgb, 0.4) * vec3(0.95, 0.97, 1.06); wk = mix(wk, s, smoothstep(0.50, 0.66, vUpN + 0.35 * (n3 - 0.35)));
        c = mix(c, vRoad.z < 1.0 ? mix(ws, wi, vRoad.z) : mix(wi, wk, vRoad.z - 1.0), gWall);
        gIce = m.z * (1.0 - gWall); gRock = m.w * (1.0 - gWall) + wr; gPack = m.y * (1.0 - gWall);
        c += step(0.9975, hs(floor(p * 38.0))) * (1.0 - smoothstep(8.0, 34.0, -far)) * (m.x + 0.4 * m.y) * (1.0 - gWall) * 1.4 * (1.0 - 0.6 * uNight);
        diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.96, 0.8, gPack), 0.13, max(gIce, gWIce * 0.8));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gWIce * diffuseColor.rgb * mix(vec3(0.05, 0.12, 0.16), vec3(0.10, 0.62, 0.95), uNight);')
      .replace('#include <normal_fragment_maps>', `{ vec2 p = vLp.xz; vec3 a = texture2D(nS, p / 5.0).xyz * 2.0 - 1.0, b = texture2D(nR, p / 6.0).xyz * 2.0 - 1.0, i = texture2D(nI, p / 11.0).xyz * 2.0 - 1.0; vec2 q = mix(mix(a.xy * 0.75 * (1.0 - 0.5 * gPack), b.xy * 1.2, gRock), i.xy * 0.5, gIce) * (1.0 - gWall);
        if (gWall > 0.01) { vec2 wn = mix(texture2D(nR, gWp / 7.0).xy, texture2D(nI, gWp / vec2(6.0, 13.0)).xy, step(0.5, gWIce)) * 2.0 - 1.0; q += wn * 0.9 * gWall; } normal = normalize(normal + q.x * normalize(vTx) + q.y * normalize(vTz)); }`);
  };
  K.setGround(ground);

  /* ---- the country beyond: slopes that climb out of the valley, then a ring of high peaks ---- */
  const near = []; for (let d = D_MIN; d < dMax; d += 4) { const p = at(d, 0, 0); near.push([d, p.x, p.z]); }
  const lo = i => Math.min(...near.map(q => q[i])), hi = i => Math.max(...near.map(q => q[i])), BX = [lo(1), hi(1)], BZ = [lo(2), hi(2)], CX = (BX[0] + BX[1]) / 2, CZ = (BZ[0] + BZ[1]) / 2;
  const roadOf = (X, Z) => { let b = null, bd = 1e18; for (const q of near) { const s = (q[1] - X) ** 2 + (q[2] - Z) ** 2; if (s < bd) { bd = s; b = q; } } const t = R.TH(b[0]); return [b[0], (X - b[1]) * Math.cos(t) - (Z - b[2]) * Math.sin(t), Math.sqrt(bd)]; };
  const outer = (X, Z) => { const [d, x, dist] = roadOf(X, Z), sd = Math.sign(x) || 1, over = Math.max(0, dist - 62); if (dist < 56) return [R.H(d) - 24, over];
    const steep = d < L.AT[1] - 15 ? 0.35 : 1, up = ss(over / 260) * (24 + 92 * steep * n2(X / 150 + 3, Z / 150 + 9, 121)) + ss(over / 60) * (n2(X / 46, Z / 46, 122) - 0.35) * 16; return [lerp(H(d, sd * 62) - 0.4, L.levelAt(Z) + 4, ss(over / 200)) + up, over]; };
  { const st = 14, X0 = BX[0] - 420, Z0 = BZ[0] - 330, nc = Math.floor((BX[1] + 420 - X0) / st) + 1, nr = Math.floor((330 - Z0) / st) + 1;
    const g = grid(nr, nc, (r, c) => { const X = X0 + c * st, Z = Z0 + r * st, [y, over] = outer(X, Z), k = 0.8 * ss((n2(X / 34, Z / 34, 123) - 0.62) / 0.12) * ss(over / 90); return [new V3(X, y, Z), [1 - k, 0, 0, k], [999, 0, 2]]; });
    g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }
    const m = new THREE.Mesh(g, ground); m.name = 'hills'; m.receiveShadow = true; root.add(m); }
  { // the peaks: ridges that branch down from sharp crests, snow where it can lie and rock where it is too steep; the haze takes less of them than of the land
    const N = 400, J = 20, RR = Math.max(1150, (BZ[1] - BZ[0]) / 2 + 360), pos = [], col = [], idx = [], LOW = L.levelAt(BZ[0]) - 60, rg = (x, z, f, s) => 1 - Math.abs(2 * n2(x * f + 40, z * f + 40, s) - 1);
    const hAt = (a, u) => { const r = RR + 850 * u, x = Math.cos(a) * r, z = Math.sin(a) * r, e = Math.sin(Math.PI * Math.min(1, u * 0.62)) ** 1.2, b = rg(x, z, 1 / 760, 131) ** 1.2, m = rg(x, z, 1 / 230, 132), f = rg(x, z, 1 / 95, 133), t = rg(x, z, 1 / 42, 134); return LOW + e * (150 + 400 * b * (0.55 + 0.45 * m) + 120 * m * m * b + 62 * f * (0.3 + b) + 24 * t) * (0.8 + 0.2 * Math.sin(a * 2 + 1)); };
    for (let j = 0; j < J; j++) for (let i = 0; i <= N; i++) { const a = (i % N) / N * Math.PI * 2, u = j / (J - 1), r = RR + 850 * u; pos.push(CX + Math.cos(a) * r, hAt(a, u), CZ + Math.sin(a) * r); if (i && j) { const b = j * (N + 1) + i, e = b - N - 1; idx.push(e - 1, e, b - 1, e, b, b - 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const nr = g.attributes.normal; if (nr.getY(N * 3) < 0) { g.setIndex(idx.map((v, k) => idx[k % 3 === 1 ? k + 1 : k % 3 === 2 ? k - 1 : k])); g.computeVertexNormals(); }
    for (let i = 0; i < pos.length / 3; i++) { const q = g.attributes.normal, rock = ss((0.70 - Math.abs(q.getY(i)) + 0.22 * (n2(pos[i * 3] / 37 + 40, pos[i * 3 + 2] / 37 + 40, 135) - 0.5)) / 0.16); col.push(lerp(0.95, 0.27, rock), lerp(0.96, 0.31, rock), lerp(1, 0.38, rock)); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const mt = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }); mt.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvFogDepth *= 0.62;'); };
    const m = new THREE.Mesh(g, mt); m.name = 'range'; m.frustumCulled = false; root.add(m); }

  /* ---- firs: skirts of drooping boughs with ragged edges, snow lying on what faces up ---- */
  const firGeo = (layers, seg) => { const gs = [], r = mulberry32(layers * 7), put = (g, f) => { const n = g.attributes.position.count, c = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { const [k, q] = f(i); c.set(k, i * 3); s[i] = q; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aSnow', new THREE.BufferAttribute(s, 1)); gs.push(g.index ? g.toNonIndexed() : g); };
    const tr = new THREE.CylinderGeometry(0.1, 0.24, 3.4, 6, 1, true).translate(0, 1.4, 0); tr.attributes.uv.array.forEach((v, i, a) => { if (i % 2) a[i] = 0.93 + 0.05 * v; }); put(tr, () => [[2.4, 1.6, 1.15], 0]);
    for (let l = 0; l < layers; l++) { const t = l / (layers - 1), R0 = lerp(2.05, 0.5, t ** 0.9), h = lerp(2.3, 1.5, t), y0 = lerp(0.75, 5.7, t), g = new THREE.CylinderGeometry(0.02, R0, h, seg, 2, true), p = g.attributes.position, uv = g.attributes.uv, off = r();
      for (let i = 0; i < p.count; i++) { const v = uv.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), q = Math.hypot(p.getX(i), p.getZ(i)), w = 1 + (1 - v) * 0.16 * Math.sin(a * 3 + l * 2.1), k = v > 0.4 && v < 0.6 ? 0.86 : 1; p.setXYZ(i, Math.cos(a) * q * w * k, p.getY(i) + y0 + h / 2 - (1 - v) ** 2 * 0.22 * (1 + Math.sin(a * 5 + l)), Math.sin(a) * q * w * k); uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(lerp(3, 1, t))) + off, v); }
      g.computeVertexNormals(); put(g, i => { const v = uv.getY(i), d = lerp(0.75, 1.35, t) * (0.7 + 0.5 * (1 - v)); return [[d, d, d], 0.45 + 0.55 * v]; }); }
    for (const g of gs) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'aSnow'].includes(k)) g.deleteAttribute(k); return mergeGeometries(gs); };
  const firM = M.fir = new THREE.MeshStandardMaterial({ map: P.img.fir || null, color: P.img.fir ? 0xffffff : 0x35523c, vertexColors: true, alphaTest: P.img.fir ? 0.42 : 0, alphaToCoverage: !!P.img.fir, side: THREE.DoubleSide, roughness: 0.95 });
  firM.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSnow; varying float vSn, vSeed; varying vec2 vU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSn = aSnow; vU = uv;\n#ifdef USE_INSTANCING\nvSeed = fract(instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.71) * 40.0;\n#else\nvSeed = 0.0;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vSn, vSeed; varying vec2 vU; float hf(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hf(i), hf(i + vec2(1., 0.)), f.x), mix(hf(i + vec2(0., 1.)), hf(i + vec2(1., 1.)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ float q = vSn * 0.62 + 0.42 * vn(vU * vec2(11., 6.) + vSeed) + 0.16 * vn(vU * vec2(37., 19.) + vSeed); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.86, 0.95), smoothstep(0.66, 0.86, q) * step(0.001, vSn)); }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal * 0.8 + (viewMatrix * vec4(0., 0.6, 0., 0.)).xyz);'); };
  const fir = M.firGeo = firGeo(6, 9), tint = q => new THREE.Color().setHSL(0.36 + 0.05 * q, 0.12, 0.82 + 0.16 * ((q * 7) % 1));
  byChunk(I.trees.map(q => (q.col = tint(q.k), q)), 60, fir, firM, q => M4.compose(on(q.d, q.x, -0.2), Q.setFromAxisAngle(UP, q.ry), S3.set(q.sc, q.sc * (0.95 + 0.35 * q.k), q.sc)), { cast: true, name: 'trees' });
  { // the forest on the slopes, plain cones: thick by the bob run, thinning out where the ice and the high snow begin
    const cone = (r, h, y, c0, c1) => { const g = new THREE.CylinderGeometry(0, r, h, 6, 1, true).translate(0, y + h / 2, 0), n = g.attributes.position.count, c = new Float32Array(n * 3), a = new THREE.Color(c0), b = new THREE.Color(c1), k = new THREE.Color(); for (let i = 0; i < n; i++) { k.copy(a).lerp(b, g.attributes.uv.getY(i) > 0.5 ? 1 : 0.12); c.set([k.r, k.g, k.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; };
    const g = mergeGeometries([cone(2.0, 3.2, 0.7, 0x24392c, 0xb4c2cc), cone(1.5, 2.8, 2.6, 0x27402f, 0xc4d0da), cone(0.95, 2.6, 4.5, 0x2a4433, 0xdfe8f0)]), list = [];
    for (let i = 0; i < 14000 && list.length < 2200; i++) { const X = lerp(BX[0] - 230, BX[1] + 230, rr()), Z = lerp(BZ[0] - 60, 170, rr()), [d] = roadOf(X, Z), thick = d < L.AT[1] - 20 ? 0.5 : d < L.AT[2] + 10 ? 1 : d < L.AT[3] ? 0.05 : d < L.AT[4] ? 0.42 : 0.28; if (rr() > thick * (0.3 + 1.3 * ss((n2(X / 50, Z / 50, 141) - 0.35) / 0.3))) continue; const [y, over] = outer(X, Z); if (over < 3 || over > 210) continue; list.push({ d: -Z, X, Z, y, ry: rr() * 6, sc: 0.8 + rr() * 0.75 }); }
    byChunk(list, 200, g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), q => M4.compose(P3.set(q.X, q.y - 0.5, q.Z), Q.setFromAxisAngle(UP, q.ry), S3.setScalar(q.sc)), { name: 'far trees' }); }
  /* ---- boulders of the slope, capped with snow ---- */
  { const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, cap = g.clone(); for (let i = 0; i < p.count; i++) { P3.fromBufferAttribute(p, i); const k = 0.86 + 0.26 * n2(P3.x * 1.9 + 7, P3.z * 1.9 + P3.y * 1.3 + 7, 151); p.setXYZ(i, P3.x * k, P3.y * k * 0.88, P3.z * k); const c = P3.y > 0.12 ? 1.045 : 0.8; cap.attributes.position.setXYZ(i, P3.x * k * c, P3.y * k * 0.88 * c + (P3.y > 0.12 ? 0.05 : 0), P3.z * k * c); }
    for (const q of [g, cap]) { q.computeVertexNormals(); const a = q.attributes.position, u = q.attributes.uv; for (let i = 0; i < a.count; i++) u.setXY(i, (a.getX(i) + a.getY(i) * 0.4) * 0.6, (a.getZ(i) + a.getY(i) * 0.6) * 0.6); }
    byChunk(I.rocks, 90, mergeGeometries([g, cap], true), [M.rock, M.snow], q => M4.compose(on(q.d, q.x, q.s * 0.5), Q.setFromAxisAngle(UP, q.ry), S3.setScalar(q.s * 0.96)), { cast: true, name: 'boulders' }); }

  const things = drawThings({ ...ctx, P, K, M, I, rr, uNight, firM, fir }); // everything that stands or moves (snowthings.js)
  K.makeGoals(M.plank); K.mergeBins();

  /* ---- falling snow, round the camera wherever it goes ---- */
  const flakes = makeMotes(root, uTime, uSnow);

  /* ---- sky ---- */
  const dome = makeDome(root, P, uNight, uTime, `vec3 veil(vec3 d, float e0, float sd, float w) { float az = atan(d.z, d.x), e = asin(clamp(d.y, -1., 1.)), c = e0 + 0.10 * sin(az * 2. + sd + uTime * 0.05) + 0.05 * sin(az * 5. - sd * 2. - uTime * 0.11), q = e - c;
        float ray = 0.45 + 0.55 * n(vec2(az * 34. + 4. * n(vec2(az * 6., uTime * 0.2)), uTime * 0.35 + sd)), f = smoothstep(-0.035, 0.015, q) * exp(-max(q, 0.) * w) * ray * (0.6 + 0.4 * smoothstep(-0.5, 0.6, sin(az * 1.5 + sd * 3.)));
        return f * mix(vec3(0.10, 0.95, 0.50), vec3(0.45, 0.22, 0.85), smoothstep(0.02, 0.38, q)); }`, ' + 0.95 * veil(d, 0.22, 0.6, 4.2) + 0.7 * veil(d, 0.42, 2.7, 3.6)');
  const nightImg = document.createElement('canvas'); nightImg.width = 512; nightImg.height = 128; { const g = nightImg.getContext('2d'), v = g.createLinearGradient(0, 0, 0, 128); v.addColorStop(0, '#16284a'); v.addColorStop(0.55, '#2b5a78'); v.addColorStop(0.75, '#3f9a86'); v.addColorStop(1, '#33506e'); g.fillStyle = v; g.fillRect(0, 0, 512, 128); }
  const ST = P.skies;
  // the times of day, a stage each: where the sun (or the moon) stands in the land's frame, its light, the haze, the sky, how hard it snows
  const T = [
    { az: 0.95, el: 27, sun: 0xfff0dc, si: 3.1, fog: 0xc9dcee, near: 150, far: 2900, hemi: 0.35, ei: 0.95, sky: P, night: 0, snow: 0.05, hz: 0, cl: 0.85, tint: 0xffffff },
    { az: -2.1, el: 14, sun: 0xffc898, si: 1.9, fog: 0xb4bccb, near: 25, far: 560, hemi: 0.6, ei: 1.25, sky: ST.dusk, night: 0, snow: 1, hz: 0.85, cl: 0, tint: 0xfff4ec },
    { az: -2.0, el: 37, sun: 0xb4d0ff, si: 2.1, fog: 0x1c3554, near: 70, far: 1500, hemi: 1.0, ei: 2.0, sky: ST.dusk, night: 1, snow: 0.08, hz: 0, cl: 0, tint: 0xffffff },
    { az: -1.9, el: 9, sun: 0xffa888, si: 3.0, fog: 0xecc3c6, near: 90, far: 1900, hemi: 0.5, ei: 1.15, sky: ST.dawn, night: 0, snow: 0.16, hz: 0.25, cl: 0.35, tint: 0xffe6e8 },
    { az: 0.75, el: 40, sun: 0xfff7ea, si: 3.3, fog: 0xbfd8f0, near: 160, far: 3000, hemi: 0.35, ei: 0.95, sky: P, night: 0, snow: 0.03, hz: 0, cl: 0.8, tint: 0xffffff }];
  const envs = T.map(q => K.envOf(q.night ? nightImg : q.sky.env, turned(q), q.night ? '#2c4a66' : '#e6eef6', q.night ? '#16283c' : '#b6c6d8')), cA = new THREE.Color(), cB = new THREE.Color();
  const blend = makeTimes(T, envs, { scene, dome, uNight, yawOf: K.yawOf }); let tod = 0;
  function setTime(t, sunLight, sunDir, fog, hemi) {
    tod = clamp(t, 0, 4); const mix = blend(tod, sunLight, sunDir, fog, hemi); uSnow.value = mix('snow'); if (ctx.tintFx) ctx.tintFx(1 - 0.45 * uNight.value, 1 - 0.25 * uNight.value, 1);
    flakes.material.uniforms.uCol.value.setScalar(lerp(1, 0.8, uNight.value)); M.lit.emissiveIntensity = 0.5 + 2.6 * Math.max(uNight.value, uSnow.value * 0.8); things.light(uNight.value, uSnow.value);
  }
  function update(dt, camPos, carD, flying, arrived, carX = 0, Wd = null) {
    K.runFalls(dt); uTime.value += dt; dome.position.copy(camPos); root.worldToLocal(dome.position); flakes.material.uniforms.uC.value.copy(dome.position); flakes.visible = uSnow.value > 0.01;
    K.cull(dome.position, carD); K.waveGoal(uTime.value); things.update(dt, { t: uTime.value, eye: dome.position, carD, carX, flying, arrived, Wd });
  }
  function resetRun() { K.resetFalls(); things.reset(); }
  const DRUMS = [0x3f7fc0, 0xd8553a, 0xe0b04a, 0xc8d4dc], drumCol = i => new THREE.Color(DRUMS[(i * 5 + 1) % DRUMS.length]);
  return { TOD, root, place: K.place, pump: K.pump, showGoal: K.showGoal, snap: K.snap, dispose: K.dispose, setTime, update, resetRun, propMeshes: things.propMeshes, moverMesh: things.moverMesh, event: things.event, drumCol, get tod() { return tod; }, M };
}

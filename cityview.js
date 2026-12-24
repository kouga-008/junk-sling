// Draws the night city of city.js, once, in the land's own frame (landkit.js holds what it shares with the other lands): the streets and
// the highway with the lamps' light lying on them, the houses with rooms behind their windows, the city to the horizon, the canals, the
// rain, and the sky from blue dusk through the night to the first light. What stands in the streets and what moves is in citythings.js.
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import * as L from './city.js';
import { mulberry32, D_MIN } from './places.js';
import { makeKit, makeDome, makeTimes, makePuffs, turned } from './landkit.js';
import { drawThings } from './citythings.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, { ss, n2 } = L;
const V3 = THREE.Vector3, UP = new V3(0, 1, 0), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), S3 = new V3(), P3 = new V3();
export const TOD = [[0, 0.12], [0.94, 1.04], [1.95, 2.05], [2.95, 3.05], [3.94, 4]]; // the time of night each stage begins and ends at (setTime)
// a pack that did not load (or only partly): plain stand-ins, so the city is there all the same
const PLAIN = { asphalt: [92, 94, 98], paving: [132, 132, 128], cobble: [128, 124, 120], concrete: [150, 146, 140], plaster: [198, 198, 198], brick: [118, 96, 86], roof: [140, 84, 62], shutter: [150, 156, 162] };
function wholePack(pk) {
  if (pk.ready) return pk;
  const flat = (r, g, b, srgb) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
  const nor = flat(128, 128, 255), tex = {}; for (const k of Object.keys(PLAIN)) tex[k] = pk.tex[k] || { map: flat(...PLAIN[k], true), nor, arm: null };
  const sky = (a, b, u) => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, 64, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return { sky: t, env: c, sun: { u } }; };
  const day = sky('#5a78b0', '#f0b890', 0.59), skies = { rain: sky('#8a90a0', '#a8a8b0', 0.61), dawn: sky('#6a86b8', '#f0c8a8', 0.6) };
  return { ...pk, ...day, ...(pk.sky && pk.env && pk.sun ? { sky: pk.sky, env: pk.env, sun: pk.sun } : {}), tex, img: pk.img || {}, models: pk.models || {}, skies: { ...skies, ...Object.fromEntries(Object.entries(pk.skies || {}).filter(([, q]) => q.sky && q.env && q.sun)) } };
}
// the colour of the street lamps where one is: white-gold on the highway, cooler downtown, amber in the arcade and the old town, gold on the avenue
const LAMP = [[1, 0.80, 0.56], [0.92, 0.94, 1], [1, 0.74, 0.46], [1, 0.70, 0.38], [1, 0.84, 0.60]];
export const lampAt = d => { const w = [L.onHigh(d), L.inDowntown(d), L.inArcade(d), L.inOld(d), L.onAvenue(d)], c = [0, 0, 0]; let s = 1e-4; w.forEach((k, i) => { s += k; for (let j = 0; j < 3; j++) c[j] += k * LAMP[i][j]; }); return c.map(v => v / s); };
const LAMP_GLSL = `vec3 lampCol(float d) { vec3 a = vec3(${LAMP[0]}); a = mix(a, vec3(${LAMP[1]}), smoothstep(716., 740., d)); a = mix(a, vec3(${LAMP[2]}), smoothstep(1384., 1404., d)); a = mix(a, vec3(${LAMP[3]}), smoothstep(2106., 2122., d)); return mix(a, vec3(${LAMP[4]}), smoothstep(2866., 2884., d)); }`.replace(/vec3\(([^)]+)\)/g, (m, q) => `vec3(${q.split(',').map(v => Number(v).toFixed(3)).join(', ')})`);

export function createCity(ctx) {
  const { scene, phMat } = ctx, P = wholePack(ctx.P), R = L.master(), I = L.items(), H = L.heightAt, rr = mulberry32(431);
  /* how much lamplight lies on the ground at a place, or, under 0, how far down the highway's side it is */
  const REACH_ = { high: 9.5, street: 7.5, lantern: 5.5, old: 6.5, grand: 8 }, row = {}; I.lamps.forEach(q => { for (const k of [-1, 0, 1]) { const b = Math.floor(q.d / 20) + k; (row[b] = row[b] || []).push(q); } });
  const lightAt = (d, x) => {
    if (d < 720) { const dep = R.H(d) - H(d, x); if (dep > 0.6) return -clamp(dep / L.DROP, 0, 1); }
    let l = 0; for (const q of row[Math.floor(d / 20)] || []) { const r = REACH_[q.kind], u = ((q.d - d) ** 2 + (q.x * 0.86 - x) ** 2) / (r * r); l += 1.15 / (1 + 3.2 * u + 2.4 * u * u); }
    const f = L.front(d), ax = Math.abs(x); if (d > 1396 && d < 2870) l += (d < 2106 ? 0.75 : 0.35) * Math.exp(-Math.max(0, f - ax) / 2.6); if (d > L.STORE[0] && d < L.STORE[1]) l += 0.95; if (d > L.HALL[0] && d < L.HALL[1]) l += 0.55; if (d > L.CUT[0] && d < L.CUT[1]) l += 0.75 * ss(L.cutAt(d) / 2); if (d > L.ESC[0] - 10 && d < L.EDGE + 30) l += 0.45; if (d > L.BRIDGE[0] - 6 && d < L.BRIDGE[1] + 90) l += 0.55 * Math.exp(-((ax / 14) ** 2)); if (d > L.FLOOD[0] && d < L.FLOOD[1]) l = l * 0.6 + 0.5 * L.walkMask(d, x);
    return Math.min(l, 1.9); };
  // the city's ground as the kit makes it: what is under water in the old town (a puddle) is missing from the shares, so that the shader knows it
  const LX = { ...L, groundMix: (d, x) => { const w = L.groundMix(d, x), m = L.inOld(d) > 0 ? L.puddleAt(d, x) : 0; return m > 0 ? w.map(v => v * (1 - m)) : w; } };
  const K = makeKit(ctx, LX, { P, edge: lightAt, pick: c => ({ l: I.lamps, h: I.hydrants, t: I.trees })[c] || [], see: { trees: 300, lamps: 420, hydrants: 160 } });
  const { root, at, on, dMax, std, uTime, grid, far, canvas } = K, uNight = { value: 0 }, uLit = { value: 1 }, uWet = { value: 0 }, uRain = { value: 0 }, uCar = { value: new THREE.Vector4(0, -99, 0, 0) }, M = {};
  Object.assign(M, {
    concrete: phMat(P, 'concrete'), pale: phMat(P, 'plaster', { color: 0xe8e2d6 }), stone: phMat(P, 'plaster', { color: 0xcfc4b0 }), brick: phMat(P, 'brick'), roof: phMat(P, 'roof'), shutter: phMat(P, 'shutter'), dark: std(0x24272d, { roughness: 0.6 }), steel: std(0x8b939c, { metalness: 0.7, roughness: 0.38 }), iron: std(0x3b4048, { metalness: 0.6, roughness: 0.5 }), rust: std(0xb4562c, { metalness: 0.3, roughness: 0.6 }), yellow: std(0xf0b01e, { roughness: 0.5, metalness: 0.2 }),
    vert: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide }), glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }), glass: new THREE.MeshStandardMaterial({ color: 0xbfd8e4, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
  });
  /* ---- the ground ---- */
  const ground = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  ground.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tA: { value: P.tex.asphalt.map }, tP: { value: P.tex.paving.map }, tC: { value: P.tex.cobble.map }, tK: { value: P.tex.concrete.map }, tB: { value: P.tex.brick.map }, nA: { value: P.tex.asphalt.nor }, nC: { value: P.tex.cobble.nor }, uNight, uTime, uLit, uWet, uRain, uCar });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMix; attribute vec3 aRoad; varying vec4 vMix; varying vec3 vRoad, vLp, vTx, vTz, vNo; varying float vUpN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMix = aMix; vRoad = aRoad; vLp = position; vUpN = normal.y; vNo = normal; vTx = normalMatrix * vec3(1.,0.,0.); vTz = normalMatrix * vec3(0.,0.,1.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vMix; varying vec3 vRoad, vLp, vTx, vTz, vNo; varying float vUpN; uniform sampler2D tA, tP, tC, tK, tB, nA, nC; uniform float uNight, uTime, uLit, uWet, uRain; uniform vec4 uCar; float gWall, gPud, gWetK; vec4 gM; vec3 gGlow; vec2 gUv;
      ${LAMP_GLSL}
      float bell(float x) { return exp(-x * x); } // (not pow: a negative number to a power is undefined in GLSL)
      float bar(float v, float c, float w) { float e = fwidth(v) + 0.012; return 1.0 - smoothstep(w - e, w + e, abs(v - c)); }
      float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <map_fragment>', `{
        float x = vRoad.x, d = vRoad.y, ax = abs(x), dep = clamp(-vRoad.z, 0.0, 1.0) * 14.0, lamp = max(vRoad.z, 0.0); vec2 p = vLp.xz, q = vec2(x, d); gUv = q;
        float n1 = texture2D(tA, p * 0.011).g * 2.4, n3 = texture2D(tA, p.yx * 0.071).g * 2.4; vec4 m = max(vMix, 0.0); gPud = clamp(1.0 - (m.x + m.y + m.z + m.w), 0.0, 1.0); m /= max(m.x + m.y + m.z + m.w, 1e-3); gM = m;
        float high = 1.0 - smoothstep(718.0, 724.0, d), town = 1.0 - high, arc = smoothstep(1390.0, 1406.0, d) * (1.0 - smoothstep(2096.0, 2108.0, d)), ave = smoothstep(2870.0, 2882.0, d), old = smoothstep(2108.0, 2120.0, d) * (1.0 - ave), store = step(1800.0, d) * step(d, 1876.0), hall = step(1632.0, d) * step(d, 1758.0);
        float edgeW = 10.0 + 14.0 * max(1.0 - smoothstep(56.0, 84.0, d), smoothstep(664.0, 690.0, d));
        vec3 a = mix(texture2D(tA, q / 5.0).rgb, texture2D(tA, p.yx / 17.0).rgb, 0.45) * (0.62 + 0.42 * n1) * mix(0.92, 0.72, town);
        a *= 1.0 - 0.16 * bell((ax - 1.9) / 0.5) ; // where the wheels run
        vec3 g2 = mix(texture2D(tP, q / 3.2).rgb, texture2D(tP, q.yx / 11.0).rgb, 0.3) * (0.70 + 0.36 * n1); vec3 tl = texture2D(tP, q / 2.4).rgb;
        { vec2 c = floor(q / 1.2), f = abs(fract(q / 1.2) - 0.5); float j = smoothstep(0.485, 0.497, max(f.x, f.y)); vec3 warm = mix(vec3(0.60, 0.47, 0.37), vec3(0.70, 0.60, 0.47), step(0.5, fract((c.x + c.y) * 0.5))) * (0.90 + 0.18 * hs(c)); warm = mix(warm, vec3(0.42, 0.27, 0.21), step(5.5, mod(c.y, 7.0)) * 0.85); warm = mix(warm, vec3(0.34, 0.38, 0.38), step(4.0, abs(c.x + 0.5)) * step(abs(c.x + 0.5), 5.0) * 0.8); vec3 t = tl * warm * 1.75 * (1.0 - 0.55 * j); vec3 pol = mix(vec3(0.88, 0.86, 0.80), vec3(0.20, 0.21, 0.23), step(0.5, fract((floor(q.x / 2.4) + floor(q.y / 2.4)) * 0.5))) * (0.8 + 0.3 * n3); g2 = mix(g2, mix(t, pol, store), arc);
          // the bowling hall: long boards of maple, a dark line between the lanes, small arrows
          { vec2 b = vec2(floor(x / 0.3), floor(d / 5.0 + 0.37 * floor(x / 0.3))); float jn = smoothstep(0.44, 0.49, abs(fract(x / 0.3) - 0.5)); vec3 wd = mix(vec3(0.80, 0.53, 0.29), vec3(0.94, 0.70, 0.42), hs(b)) * (0.78 + 0.34 * texture2D(tK, vec2(x * 0.9, d * 0.06)).g) * (1.0 - 0.35 * jn); float lane = abs(fract(x / 4.8) - 0.5) * 4.8; wd = mix(wd, vec3(0.05, 0.04, 0.07), 1.0 - smoothstep(0.20, 0.24, lane)); float ar = abs(fract(x / 0.8) - 0.5) * 0.8 - 0.22 * fract(d / 21.0) * 21.0; wd = mix(wd, vec3(0.45, 0.12, 0.10), step(fract(d / 21.0) * 21.0, 1.2) * step(ar, 0.0) * step(abs(fract(x / 0.8) - 0.5) * 0.8, 0.26 - 0.2 * fract(d / 21.0) * 21.0)); g2 = mix(g2, wd * 0.72, hall); } }
        vec3 cb = mix(texture2D(tC, q / 3.4).rgb, texture2D(tC, q.yx / 9.0).rgb, 0.18) * (0.66 + 0.40 * n1); vec3 k = mix(texture2D(tK, p / 4.0).rgb, texture2D(tK, p.yx / 13.0).rgb, 0.4) * (0.62 + 0.40 * n1);
        // paint: the highway's lanes, crossings, the avenue's middle, the kerbs
        float on = m.x * smoothstep(0.55, 0.9, m.x), worn = 0.72 + 0.4 * smoothstep(0.25, 0.75, n3), dash = step(0.42, fract(d / 9.0)); float w = 0.0, y = 0.0;
        w += high * (bar(ax, 3.5, 0.09) * dash + bar(ax, min(edgeW - 1.6, 8.4), 0.11));
        float dt = (1.0 - high) * (1.0 - arc) * (1.0 - old); float cr = min(min(abs(d - 865.0), abs(d - 978.0)), abs(d - 1351.0)), zeb = step(7.0, cr) * step(cr, 9.6); float mid = (1.0 - ave) * step(10.4, cr) * dt; y += mid * (bar(x, 0.12, 0.06) + bar(x, -0.12, 0.06)); w += dt * (1.0 - ave) * (zeb * step(ax, 7.0) * step(0.5, fract(x / 1.3)) + bar(cr, 10.6, 0.16) * step(ax, 7.0)) + mid * bar(ax, 6.9, 0.05);
        w += ave * (bar(ax, 4.9, 0.08) * dash + bar(ax, 9.5, 0.08)); y += ave * (bar(ax, 0.16, 0.06));
        a = mix(a, vec3(0.86, 0.86, 0.84) * worn, clamp(w, 0.0, 1.0) * on * 0.86); a = mix(a, vec3(0.95, 0.66, 0.12) * worn, clamp(y, 0.0, 1.0) * on * 0.86);
        float kb = d < 1390.0 ? 7.55 : d < 2106.0 ? 99.0 : d < 2874.0 ? 6.35 : 9.95; float kerb = town * bar(ax, kb, 0.17) * step(10.0, cr + 99.0 * (1.0 - dt)); 
        vec3 c = a * m.x + g2 * m.y + cb * m.z + k * m.w; c = mix(c, vec3(0.66, 0.65, 0.62) * (0.8 + 0.3 * n3), kerb * (1.0 - m.w));
        c = mix(c, vec3(0.10, 0.11, 0.13), gPud * 0.9);
        gWall = 1.0 - smoothstep(0.55, 0.80, vUpN); gGlow = vec3(0.0);
        // the highway from the side: a deck, dark arches between its piers, the streets far below with cars going by
        if (high > 0.0 && dep > 0.0) { float u = abs(vNo.x * cos(0.0)) > 0.0 ? d : x; float side = step(edgeW - 0.2, ax); u = mix(x + 7.0, d, side); float pier = step(fract(u / mix(8.0, 19.0, side)), mix(0.30, 0.16, side)); vec3 wl = k * mix(0.10, 0.62, max(pier, 1.0 - smoothstep(1.7, 1.9, dep))); wl *= 1.0 - 0.35 * smoothstep(1.0, 1.7, dep) * (1.0 - smoothstep(1.9, 2.4, dep));
          vec2 s = vec2(ax - 41.0, d); float fl = smoothstep(12.6, 13.6, dep) * (1.0 - gWall); vec3 st = a * 0.55; float av = 1.0 - smoothstep(5.0, 5.6, abs(s.x)), cs = 1.0 - smoothstep(4.0, 4.6, abs(mod(d + 23.0, 92.0) - 46.0)); st = mix(g2 * 0.5, st, max(av, cs)); c = mix(wl, st, fl);
          float go = sign(s.x + 0.01), car = fract((d + go * uTime * 11.0) / 37.0 + 0.31 * go), spot = bell((car - 0.5) * 37.0 / 0.55) * (bar(abs(s.x), 2.0, 0.22) + bar(abs(s.x), 3.2, 0.22)); gGlow += fl * uLit * (av * spot * mix(vec3(1.0, 0.10, 0.05), vec3(1.0, 0.92, 0.75), step(0.0, go)) * 2.2 + (0.05 + 0.10 * n3) * vec3(1.0, 0.66, 0.36) * max(av, cs)); }
        else if (gWall > 0.01) { vec2 wp = abs(vNo.x) > abs(vNo.z) ? vLp.zy : vLp.xy; c = mix(c, texture2D(tB, wp / 2.6).rgb * vec3(0.9, 0.95, 1.0) * 0.85, gWall * town); }
        // the lamps' light, neon spilling from the fronts, the car's own headlights, all as if they lit the ground
        vec3 lc = lampCol(d) * lamp * uLit; float nz = (0.5 + 0.5 * sin(d * 0.13 + 2.2 * sign(x) + 1.7 * sin(d * 0.041))); vec3 neon = mix(vec3(1.0, 0.16, 0.55), vec3(0.10, 0.72, 1.0), nz) * (town * (1.0 - arc) * (1.0 - old) * (1.0 - ave) * 0.55 * smoothstep(3.0, 11.0, ax) + 0.25 * arc * smoothstep(3.0, 9.0, ax) * (1.0 - store)) * uLit;
        float fd = d - uCar.y - 1.6, fx = (x - uCar.x) - uCar.w * fd, beam = uCar.z * smoothstep(0.0, 4.0, fd) * exp(-fd / 15.0) * bell(fx / (1.5 + 0.17 * max(fd, 0.0))); 
        gGlow += c * (lc * 1.05 + neon + vec3(1.0, 0.95, 0.84) * beam * 0.95 * uLit); 
        gWetK = uWet * (1.0 - gWall) * step(dep, 0.5) * mix(0.35 + 0.65 * smoothstep(0.35, 0.62, 0.55 * n1 + 0.35 * n3), 1.0, arc * 0.5) ; c *= 1.0 - 0.34 * gWetK * (1.0 - store);
        diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(mix(0.92, 0.80, gM.y), 0.17, max(gWetK * 0.86, gPud)); if (gUv.y > 1800.0 && gUv.y < 1876.0 || gUv.y > 1632.0 && gUv.y < 1758.0) roughnessFactor = 0.20;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow;')
      .replace('#include <normal_fragment_maps>', `{ vec2 u = (texture2D(nA, gUv / 5.0).xy * 2.0 - 1.0) * 0.8 * gM.x + (texture2D(nC, gUv / 3.4).xy * 2.0 - 1.0) * 1.0 * gM.z; u *= (1.0 - gPud) * (1.0 - 0.45 * gWetK) * (1.0 - smoothstep(30.0, 120.0, length(vViewPosition)));
        if (uRain > 0.01 && gUv.y > 2106.0) for (int i = 0; i < 2; i++) { vec2 g = gUv * (1.4 + 0.5 * float(i)) + 3.7 * float(i), c = floor(g), f = fract(g) - 0.5; float t = fract(uTime * 1.3 + hs(c)); vec2 o = f - 0.45 * (vec2(hs(c + 3.0 + floor(uTime * 1.3 + hs(c))), hs(c + 7.0)) - 0.5); float r = length(o); u += uRain * (0.35 + 0.65 * gPud) * normalize(o + 1e-4) * sin((r - t * 0.45) * 46.0) * exp(-abs(r - t * 0.45) * 26.0) * (1.0 - t) * (1.0 - smoothstep(14.0, 34.0, length(vViewPosition))); }
        normal = normalize(normal + u.x * normalize(vTx) + u.y * normalize(vTz)); }`);
  };
  K.setGround(ground);

  /* ---- the houses: plain boxes whose walls are drawn by the shader, each window with its own room behind it ---- */
  const houseM = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  houseM.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tW: { value: P.tex.plaster.map }, tB: { value: P.tex.brick.map }, tK: { value: P.tex.concrete.map }, tS: { value: P.tex.shutter.map }, uNight, uTime, uLit });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCell, aHouse; attribute vec2 aWall; varying vec4 vCell, vHouse; varying vec2 vWall; varying vec3 vWT, vWU; varying float vLit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = aCell; vHouse = aHouse; vWall = aWall; vWT = normalMatrix * cross(vec3(0., 1., 0.), normal); vWU = normalMatrix * vec3(0., 1., 0.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vCell, vHouse; varying vec2 vWall; varying vec3 vWT, vWU; uniform sampler2D tW, tB, tK, tS; uniform float uNight, uTime, uLit; vec3 gGlow; float gRough, gDist;
      ${LAMP_GLSL}
      float h1(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float inside(vec2 f, vec4 r, vec2 e) { vec2 a = smoothstep(r.xy - e, r.xy + e, f) * (1.0 - smoothstep(r.zw - e, r.zw + e, f)); return a.x * a.y; }
      // a room behind a window: where the look lands in a box of size s, and what is there
      vec3 room(vec3 p, vec3 rd, vec3 s, vec4 h, float shop) { vec3 fr = vec3(rd.x > 0.0 ? s.x : 0.0, rd.y > 0.0 ? s.y : 0.0, s.z), t = (fr - p) / (rd + vec3(1e-4) * sign(rd + 1e-6)); float tm = min(t.x, min(t.y, t.z)); vec3 q = p + rd * tm;
        vec3 wall = mix(vec3(0.95, 0.80, 0.58), mix(vec3(0.72, 0.84, 0.95), vec3(0.95, 0.62, 0.55), step(0.5, h.y)), step(0.62, h.x)), c;
        if (tm == t.y) c = rd.y > 0.0 ? wall * 1.05 : wall * vec3(0.42, 0.34, 0.28); else if (tm == t.x) { c = wall * 0.70; if (shop > 0.5) { float gx = 0.30 + 0.16 * h.z; vec2 gc = vec2(floor(q.z / gx), floor(q.y / 0.55)), gf = vec2(fract(q.z / gx) - 0.5, fract(q.y / 0.55)); float gh1 = h1(vec3(gc, h.z * 50.0)), gk = h1(vec3(gc.yx + 7.0, h.z * 31.0)); vec3 gcol = gk < 0.34 ? vec3(0.86, 0.80, 0.66) : gk < 0.55 ? vec3(0.62, 0.30, 0.20) : gk < 0.72 ? vec3(0.24, 0.40, 0.42) : gk < 0.86 ? vec3(0.85, 0.58, 0.22) : 0.45 + 0.35 * cos(6.28 * (h.x + vec3(0.0, 0.33, 0.67))); float gt = 0.24 + 0.62 * gh1, gw = mix(0.34, 0.46, gk); float git = step(0.10, gf.y) * step(gf.y, gt) * step(abs(gf.x), gw) * step(0.14, fract(gh1 * 7.0)); vec3 shelf = mix(vec3(0.30, 0.20, 0.13), vec3(0.16, 0.11, 0.08), step(0.08, gf.y)); vec3 gg = mix(shelf, gcol * (0.75 + 0.35 * gf.y / gt), git); gg = mix(gg, vec3(0.44, 0.33, 0.23), smoothstep(22.0, 60.0, gDist)); c = mix(c, gg * 0.9, step(q.y, 2.2) * step(0.35, h.w)); } }
        else { c = wall * 0.9; vec2 b = q.xy / s.xy; if (shop > 0.5) { float gx = 0.30 + 0.16 * h.z; vec2 gc = vec2(floor(q.x / gx), floor(q.y / 0.55)), gf = vec2(fract(q.x / gx) - 0.5, fract(q.y / 0.55)); float gh1 = h1(vec3(gc, h.w * 50.0)), gk = h1(vec3(gc.yx + 7.0, h.w * 31.0)); vec3 gcol = gk < 0.34 ? vec3(0.86, 0.80, 0.66) : gk < 0.55 ? vec3(0.62, 0.30, 0.20) : gk < 0.72 ? vec3(0.24, 0.40, 0.42) : gk < 0.86 ? vec3(0.85, 0.58, 0.22) : 0.45 + 0.35 * cos(6.28 * (h.x + vec3(0.0, 0.33, 0.67))); float gt = 0.24 + 0.62 * gh1, gw = mix(0.34, 0.46, gk); float git = step(0.10, gf.y) * step(gf.y, gt) * step(abs(gf.x), gw) * step(0.14, fract(gh1 * 7.0)); vec3 shelf = mix(vec3(0.30, 0.20, 0.13), vec3(0.16, 0.11, 0.08), step(0.08, gf.y)); vec3 gg = mix(shelf, gcol * (0.75 + 0.35 * gf.y / gt), git); gg = mix(gg, vec3(0.44, 0.33, 0.23), smoothstep(22.0, 60.0, gDist)); c = mix(c, gg, step(b.y, 0.68) * step(0.30, h.y + 0.2 * h.w)); c = mix(c, vec3(0.34, 0.20, 0.12), step(b.y, 0.26) * step(abs(b.x - h.x), 0.24)); } else { c = mix(c, vec3(0.20, 0.13, 0.09), step(abs(b.x - h.z), 0.20) * step(b.y, 0.34 + 0.3 * step(0.6, h.w))); c = mix(c, vec3(0.30, 0.45, 0.50), step(abs(b.x - fract(h.z + 0.5)), 0.13) * step(abs(b.y - 0.62), 0.12)); } }
        vec3 l = q - vec3(s.x * 0.5, s.y * 0.92, s.z * 0.45); return c * (0.35 + 1.25 / (1.0 + 0.55 * dot(l, l))); }`)
      .replace('#include <map_fragment>', `{
        float seed = vHouse.x, sty = vHouse.y, W = vHouse.z, Ht = vHouse.w, d = vCell.w, gh = vCell.z; vec2 uv = vWall; vec3 rv = -normalize(vViewPosition), rd = normalize(vec3(dot(rv, normalize(vWT)), dot(rv, normalize(vWU)), max(0.04, -dot(rv, normalize(vNormal))))); vec2 e0 = fwidth(uv) * 0.75; float dist = length(vViewPosition); gDist = dist;
        bool shopf = uv.y < gh && uv.y > -0.2; float hs = h1(vec3(seed * 91.0, 3.0, 7.0)), hc = h1(vec3(seed * 57.0, 11.0, 2.0));
        // what the wall is made of, and its colour
        vec3 pl = texture2D(tW, uv / 3.5).rgb, br = texture2D(tB, uv / 2.4).rgb, cc = texture2D(tK, uv / 5.0).rgb, col; float stain = 0.82 + 0.22 * texture2D(tK, uv / 17.0 + seed).g;
        if (sty < 0.5) { vec3 t0 = hc < 0.4 ? cc * vec3(0.74, 0.78, 0.86) : hc < 0.7 ? br * 1.25 : pl * vec3(0.70, 0.62, 0.55); col = t0; }
        else if (sty < 1.5) { vec3 hue = mix(vec3(0.66), 0.62 + 0.30 * cos(6.28 * (hc + vec3(0.02, 0.36, 0.62))), 0.62); col = hs < 0.42 ? br * 1.35 : pl * hue; }
        else if (sty < 2.5) { vec3 a = hc < 0.25 ? vec3(0.98, 0.74, 0.44) : hc < 0.45 ? vec3(0.93, 0.58, 0.48) : hc < 0.65 ? vec3(0.96, 0.88, 0.70) : hc < 0.82 ? vec3(0.64, 0.80, 0.76) : vec3(0.80, 0.64, 0.74); col = pl * a; col = mix(col, br * 1.2, smoothstep(0.74, 0.80, texture2D(tK, uv / 9.0 + seed * 3.0).g + 0.22 * exp(-uv.y * 0.6))); }
        else if (sty < 3.5) col = pl * mix(vec3(0.94, 0.88, 0.76), vec3(0.80, 0.80, 0.82), step(0.6, hc)) * (uv.y < gh + 3.2 ? 1.0 - 0.30 * smoothstep(0.43, 0.48, abs(fract(uv.y / 0.62) - 0.5)) : 1.0);
        else col = pl * vec3(0.95, 0.95, 0.92);
        col *= stain * mix(1.0, mix(0.30, 1.0, exp(-max(uv.y - 3.0, 0.0) / 9.0)), uLit * uLit * step(sty, 3.4)); gRough = 0.9; // (at night a wall goes dark above the lamps)
        gGlow = vec3(0.0);
        vec2 cell = shopf ? vec2(W / max(1.0, floor(W / 3.9 + 0.5)), gh) : vCell.xy; vec2 c = vec2(uv.x, shopf ? max(uv.y, 0.0) : uv.y - gh) / cell, id = floor(c), f = fract(c), e = e0 / cell; vec4 h = vec4(h1(vec3(id, seed * 311.0)), h1(vec3(id + 17.0, seed * 71.0)), h1(vec3(id + 41.0, seed * 133.0)), h1(vec3(id + 5.0, seed * 197.0)));
        vec4 r = shopf ? vec4(0.06, 0.03, 0.94, 0.80) : sty < 0.5 ? (hc < 0.4 ? vec4(0.03, 0.10, 0.97, 0.90) : vec4(0.16, 0.18, 0.84, 0.86)) : sty < 1.5 ? vec4(0.18, 0.24, 0.82, 0.84) : sty < 2.5 ? vec4(0.32, 0.20, 0.68, 0.78) : vec4(0.27, 0.12, 0.73, 0.84);
        bool top = !shopf && uv.y + cell.y * (1.0 - f.y) > Ht - 0.4; float win = top ? 0.0 : inside(f, r, e), shut = shopf ? step(h.x, sty < 0.5 ? 0.16 : 0.26) * step(sty, 3.4) : 0.0;
        // round the window: a frame, a sill, painted leaves on the old houses
        if (!top) { float fr = inside(f, r + vec4(-0.035, -0.03, 0.035, 0.03), e) - win; col = mix(col, sty > 1.5 && sty < 3.5 ? vec3(0.86, 0.82, 0.74) : vec3(0.17, 0.18, 0.20), clamp(fr, 0.0, 1.0) * 0.9); if (sty > 1.5 && sty < 2.5 && !shopf) { float lv = inside(vec2(abs(f.x - 0.5), f.y), vec4(0.205, 0.20, 0.36, 0.78), e); vec3 lc = hs < 0.35 ? vec3(0.10, 0.30, 0.24) : hs < 0.7 ? vec3(0.13, 0.25, 0.42) : vec3(0.38, 0.17, 0.11); col = mix(col, lc * (0.75 + 0.5 * step(0.35, fract(uv.y / 0.12))), lv); } }
        vec3 spill = lampCol(d) * uLit; float dn = exp(-max(uv.y, 0.0) / 5.5);
        if (win > 0.001) { vec2 g = (f - 0.0) * cell; float litS = shopf ? 0.96 : sty < 0.5 ? 0.42 : 0.55, lit = step(h.y, litS); vec3 tone = shopf ? mix(vec3(1.0, 0.84, 0.62), vec3(0.86, 0.95, 1.0), step(0.72, h.z)) : h.w < 0.62 ? vec3(1.0, 0.76, 0.46) : h.w < 0.86 ? vec3(0.98, 0.90, 0.76) : vec3(0.55, 0.75, 1.0);
          vec3 in_ = dist < 170.0 ? room(vec3(g, 0.0), rd, vec3(cell, shopf ? 4.2 : 3.4), h, shopf ? 1.0 : 0.0) : vec3(0.72, 0.62, 0.50); float cur = shopf ? 0.0 : step(0.55, h.z) * (step(f.x, mix(r.x, r.z, 0.28 + 0.5 * h.x * step(0.8, h.w))) + step(mix(r.x, r.z, 0.76), f.x)); in_ = mix(in_, vec3(0.80, 0.52, 0.42) * (0.7 + 0.25 * sin(g.x * 34.0)), clamp(cur, 0.0, 1.0) * 0.85);
          vec2 ba = (f - r.xy) / (r.zw - r.xy); float bars = 0.0; vec2 bn = shopf ? vec2(2.0, 1.0) : sty < 0.5 ? vec2(2.0, 1.0) : vec2(2.0, 3.0); vec2 bf = abs(fract(ba * bn) - 0.5), be = e / (r.zw - r.xy) * bn; vec2 bw = 0.030 * bn / 2.0; bars = max(smoothstep(0.5 - bw.x - be.x, 0.5 - bw.x + be.x, bf.x), smoothstep(0.5 - bw.y - be.y, 0.5 - bw.y + be.y, bf.y)); 
          float flick = h.w > 0.93 && !shopf ? 0.75 + 0.25 * sin(uTime * 9.0 + 5.0 * sin(uTime * 3.1 + h.x * 20.0)) : 1.0; vec3 gl = in_ * tone * (lit * (shopf ? 1.25 : 1.75) * flick + 0.03) * (0.55 + 0.45 * uLit); vec3 dk = vec3(0.045, 0.055, 0.075);
          vec3 sw = texture2D(tS, uv / 2.0).rgb * (0.40 + 0.5 * cos(6.28 * (h.z + vec3(0.0, 0.2, 0.45)))) + 0.05; float gls = win * (1.0 - bars) * (1.0 - shut);
          col = mix(col, mix(vec3(0.16, 0.17, 0.19), sw, shut), win); col = mix(col, dk, gls); gGlow += gl * gls; gRough = mix(gRough, 0.09, gls); }
        // over a shop: a lit board without a word on it, colours running along
        if (shopf && uv.y > gh * 0.82 && uv.y < gh * 0.97 && sty < 3.5) { vec3 nc = 0.5 + 0.5 * cos(6.28 * (h.w + vec3(0.0, 0.33, 0.67))); float st = inside(f, vec4(0.05, 0.83, 0.95, 0.96), e); col = mix(col, nc * 0.4, st); gGlow += st * (sty > 1.5 ? 0.20 : 0.85) * nc * uLit * (0.75 + 0.25 * sin(uTime * (1.0 + 2.0 * h.z) + f.x * 6.0)); }
        gGlow += col * spill * (0.62 * dn + 0.10) * (1.0 - win * 0.7);
        diffuseColor.rgb = col; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow;');
  };
  M.house = houseM;
  const STYLE = { tower: 0, shop: 1, old: 2, grand: 3, store: 4 }, CELL = { tower: [3.0, 3.4], shop: [2.6, 3.1], old: [2.5, 3.0], grand: [2.8, 3.7], store: [4, 4] }, GH = { tower: 4.6, shop: 3.7, old: 3.4, grand: 4.8, store: 0 };
  { const ch = {}, V = new V3(), N = new V3(), nm = new THREE.Matrix3(); for (const q of I.solids) if (q.house) {
      const st = q.store ? 'store' : q.house, h = q.top ?? q.up + q.hy, y0 = H(q.d, q.x), o = K.mtx(at(q.d, q.x, y0), R.TH(q.d) + (q.yaw || 0)), B = ch[Math.floor((q.d + 60) / 120)] = ch[Math.floor((q.d + 60) / 120)] || { pos: [], nor: [], cell: [], house: [], wall: [] }; nm.getNormalMatrix(o); const lowY = q.d < 720 ? 0 : -4;
      const wall = (nx, nz, w, out) => { const cw = CELL[st][0], n = Math.max(1, Math.round(w / cw)), tx = nz, tz = -nx; N.set(nx, 0, nz).applyMatrix3(nm).normalize(); for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { V.set(nx * out + tx * (u - 0.5) * w, lerp(lowY, h, v), nz * out + tz * (u - 0.5) * w).applyMatrix4(o); B.pos.push(V.x, V.y, V.z); B.nor.push(N.x, N.y, N.z); B.cell.push(w / n, CELL[st][1], GH[st], q.d); B.house.push(q.seed, STYLE[st], w, h); B.wall.push(u * w, lerp(lowY, h, v)); } };
      const s = Math.sign(q.x) || 1; if (q.d < 720 || Math.abs(q.x) > 45) { wall(-1, 0, q.hz * 2, q.hx); wall(1, 0, q.hz * 2, q.hx); } else wall(-s, 0, q.hz * 2, q.hx); wall(0, 1, q.hx * 2, q.hz); wall(0, -1, q.hx * 2, q.hz); }
    for (const [k, B] of Object.entries(ch)) { const g = new THREE.BufferGeometry(); for (const [n, a, z] of [['position', B.pos, 3], ['normal', B.nor, 3], ['aCell', B.cell, 4], ['aHouse', B.house, 4], ['aWall', B.wall, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, z)); const m = new THREE.Mesh(g, houseM); m.name = 'houses'; m.castShadow = false; m.receiveShadow = true; root.add(m); far(m, 640); } }

  /* ---- the city to the horizon: a dark plain with lit streets, and boxes with lit windows, higher toward the tower ---- */
  const near = []; for (let d = D_MIN; d < dMax; d += 6) { const p = at(d, 0, 0); near.push([d, p.x, p.z]); }
  const lo = i => Math.min(...near.map(q => q[i])), hi = i => Math.max(...near.map(q => q[i])), BX = [lo(1), hi(1)], BZ = [lo(2), hi(2)], TW = at(I.tower.d, 0, 0);
  const roadOf = (X, Z) => { let b = null, bd = 1e18; for (const q of near) { const s = (q[1] - X) ** 2 + (q[2] - Z) ** 2; if (s < bd) { bd = s; b = q; } } const t = R.TH(b[0]); return [b[0], (X - b[1]) * Math.cos(t) - (Z - b[2]) * Math.sin(t), Math.sqrt(bd)]; };
  const outer = (X, Z) => { const [d, x, dist] = roadOf(X, Z); return [R.H(clamp(d, D_MIN, dMax - 2)) - L.DROP * L.onHigh(d) - 0.7 - 10 * ss((dist - 90) / 260) - 16 * L.inRiver(d), dist, d, Math.sign(x) || 1]; };
  { const st = 30, X0 = BX[0] - 640, Z0 = BZ[0] - 640, nc = Math.floor((BX[1] + 640 - X0) / st) + 1, nr = Math.floor((520 - Z0) / st) + 1, pos = [], idx = []; for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) { const X = X0 + c * st, Z = Z0 + r * st, [y, dist] = outer(X, Z); pos.push(X, y - (dist < 66 ? 16 : 0), Z); if (r && c) { const a = (r - 1) * nc + c - 1, b = a + nc; idx.push(a, b, a + 1, a + 1, b, b + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const m = new THREE.ShaderMaterial({ fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime, uLit, uDusk: M.uDusk = { value: new THREE.Color() } }, vertexShader: '#include <fog_pars_vertex>\nvarying vec3 v; void main() { v = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
      fragmentShader: '#include <common>\n#include <fog_pars_fragment>\nuniform float uTime, uLit; uniform vec3 uDusk; varying vec3 v; void main() { vec2 q = v.xz / 74.; vec2 f = abs(fract(q) - .5) * 74.; float w = 1. / (1. + .0009 * dot(fwidth(v.xz), fwidth(v.xz))); vec2 s = exp(-f * f / 9.); vec2 g = smoothstep(.55, .95, sin(v.zx * .42 + uTime * vec2(1.6, -1.9)) * .5 + .5); vec3 c = uDusk + uLit * w * (vec3(1., .62, .30) * .30 * (s.x + s.y) + vec3(1., .85, .6) * .5 * (s.x * g.x + s.y * g.y)); gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}' });
    const o = new THREE.Mesh(g, m); o.name = 'plain'; o.frustumCulled = false; root.add(o); }
  { const list = []; for (let i = 0; i < 9000 && list.length < 1500; i++) { const X = lerp(BX[0] - 560, BX[1] + 560, rr()), Z = lerp(BZ[0] - 560, 380, rr()), [y, dist, d] = outer(X, Z); if (L.inRiver(d) > 0 || dist < 78 + 8 * rr() || dist > 130 && rr() < 0.35 || Math.hypot(X - TW.x, Z - TW.z) < 60) continue; const k = 1 - ss((Math.hypot(X - TW.x, Z - TW.z) - 80) / 900), old = L.inOld(d) * (1 - ss((dist - 130) / 60)); const w = 13 + 15 * rr(), h = lerp(16 + 34 * rr() ** 2 + 60 * k * rr() ** 3 + 26 * ss((dist - 150) / 200) * rr(), 9 + 6 * rr(), old); list.push([X, y, Z, w, h, 13 + 15 * rr(), Math.round(rr() * 3) * 0.2 - 0.3]); }
    const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), m = new THREE.ShaderMaterial({ fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uLit, uTime, uDusk: M.uFar = { value: new THREE.Color() } },
      vertexShader: '#include <fog_pars_vertex>\nvarying vec2 vU; varying float vS, vH, vF; void main() { vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)), p = position * sc; vU = vec2(abs(normal.x) > .5 ? p.z : p.x, p.y); vS = fract(instanceMatrix[3].x * .37 + instanceMatrix[3].z * .11 + .3 * abs(normal.x)); vH = sc.y; vF = normal.y > .5 ? 0. : .75 + .25 * abs(normal.x); vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
      fragmentShader: '#include <common>\n#include <fog_pars_fragment>\nuniform float uLit, uTime; uniform vec3 uDusk; varying vec2 vU; varying float vS, vH, vF; float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + vS * 91.) * 43758.5453); } void main() { vec2 c = vU / vec2(3.1, 3.6), i = floor(c), f = abs(fract(c) - .5); float r = h(i), row = h(vec2(3., i.y)), aa = clamp(fwidth(c.x) * 1.4, 0., 1.), w = mix(step(f.x, .34) * step(f.y, .28), .42, aa) * step(r, .26 + .30 * vS + .25 * step(.9, row)) * step(1.5, vU.y); vec3 t = r < .20 ? vec3(1., .70, .38) : r < .34 ? vec3(1., .88, .66) : vec3(.62, .80, 1.); vec3 col = uDusk * vF * (.8 + .5 * vS) + t * w * uLit * 1.15; float e = step(vH - 1.1, vU.y) * step(.80, vS); col += e * uLit * (vS > .9 ? vec3(1., .2, .55) : vec3(.15, .75, 1.)) * 1.3; gl_FragColor = vec4(col, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}' });
    const o = new THREE.InstancedMesh(g, m, list.length); list.forEach(([X, y, Z, w, h, l, a], i) => o.setMatrixAt(i, M4.compose(P3.set(X, y - 3, Z), Q.setFromAxisAngle(UP, a), S3.set(w, h + 3, l)))); o.name = 'skyline'; o.frustumCulled = false; root.add(o); }

  /* ---- the canals ---- */
  const waterM = new THREE.MeshStandardMaterial({ color: 0x0c1a20, roughness: 0.10, metalness: 0.25, normalMap: P.tex.cobble.nor, normalScale: new THREE.Vector2(0.10, 0.10) }); M.water = waterM; waterM.onBeforeCompile = sh => { sh.uniforms.uTime = uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_NORMALMAP\nvNormalMapUv += vec2(uTime * .035, uTime * .02);\n#endif'); };
  L.CANALS.forEach(([c, w], i) => { const pos = [], uv = [], idx = [], N = 26, y = L.waterY(i); for (let j = 0; j <= N; j++) { const x = lerp(-150, 150, j / N); for (const s of [-1, 1]) { const p = at(c + s * (w / 2 + 0.6), x, y); pos.push(p.x, p.y, p.z); uv.push(x / 9, s * w / 18); } if (j) { const a = 2 * j - 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.index.array.reverse(); g.computeVertexNormals(); } const m = new THREE.Mesh(g, waterM); m.name = 'canal'; root.add(m); far(m, 400); });

  /* ---- rain: long drops round the camera ---- */
  const rain = (() => { const N = 900, a = new Float32Array(N * 6), e = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const q = [Math.random(), Math.random(), Math.random()]; a.set([...q, ...q], i * 6); e.set([0, 1], i * 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(e, 1));
    const m = new THREE.ShaderMaterial({ uniforms: { uTime, uRain, uC: { value: new V3() }, uCol: { value: new THREE.Color(0.75, 0.85, 1) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute float aEnd; uniform float uTime, uRain; uniform vec3 uC; varying float a; void main() { vec3 B = vec3(34., 20., 34.), v = vec3(1.6, -24., .8); vec3 q = position * B + uTime * v; q = mod(q - uC + B * .5, B) - B * .5 + uC - normalize(v) * .75 * aEnd; vec4 p = modelViewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * p; a = (1. - aEnd) * .36 * step(fract(position.x * 31.7), uRain) * smoothstep(.8, 4., -p.z); }', fragmentShader: 'uniform vec3 uCol; varying float a; void main() { gl_FragColor = vec4(uCol, a); }' });
    const o = new THREE.LineSegments(g, m); o.frustumCulled = false; o.name = 'rain'; o.renderOrder = 5; root.add(o); return o; })();

  const dim = { value: new THREE.Color(1, 1, 1) }, things = drawThings({ ...ctx, P, K, M, I, rr, uNight, uLit, uWet, uRain, dim, outer, tower: TW, lampAt });
  K.makeGoals(M.steel); K.mergeBins();
  { const chain = root.children.filter(o => o.name === 'goal'); for (const g of chain) g.traverse(o => { if (o.isMesh && o.material.map) { o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = 0.55; } }); } // (the goal shows in the dark)

  /* ---- sky ---- */
  const glow = (() => { const p = near.reduce((b, q) => q[0] <= 1400 ? q : b), t = at(I.tower.d, 0, R.H(I.tower.d) + 60).sub(at(p[0], 0, R.H(p[0]))).normalize(); return t; })();
  const dome = makeDome(root, P, uNight, uTime, '', ` + (vec3(0.34, 0.15, 0.20) * exp(-max(d.y, 0.) * 7.) + vec3(0.14, 0.09, 0.05) * exp(-max(d.y, 0.) * 22.)) + vec3(0.10, 0.05, 0.03) * pow(max(dot(normalize(d * vec3(1., .6, 1.)), normalize(vec3(${glow.x.toFixed(3)}, ${(glow.y * 0.6).toFixed(3)}, ${glow.z.toFixed(3)}))), 0.), 9.)`);
  Object.assign(dome.material.uniforms, { uTop: { value: new THREE.Color(1, 1, 1) }, uSet: { value: new THREE.Color(0, 0, 0) } }); { const m = dome.material, a = 'gl_FragColor = vec4(c, 1.0);'; m.fragmentShader = 'uniform vec3 uTop, uSet;\n' + m.fragmentShader.replace(a, `{ float e = max(d.y, 0.); float ahead = 0.45 + 0.55 * dot(normalize(d.xz + 1e-5), normalize(vec2(${glow.x.toFixed(3)}, ${glow.z.toFixed(3)}))); c *= mix(vec3(1.), uTop, smoothstep(0.02, 0.62, e)); c += uSet * (0.35 + 0.65 * ahead * ahead) * exp(-e * 5.5) + uSet * vec3(1.0, 0.72, 0.42) * ahead * ahead * ahead * exp(-e * 15.); } ` + a); m.needsUpdate = true; } // (the last or the first light over the horizon, deeper blue above)
  // what the wet streets, the car's paint and the glass mirror at night: a dark sky over a ring of lit windows and signs
  const mirror = (seed, top, low, cols) => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'), v = g.createLinearGradient(0, 0, 0, 128), r = mulberry32(seed); v.addColorStop(0, top); v.addColorStop(1, low); g.fillStyle = v; g.fillRect(0, 0, 512, 128); for (let i = 0; i < 150; i++) { const y = 128 - 62 * r() ** 1.6; g.fillStyle = cols[Math.floor(r() * cols.length)]; g.globalAlpha = 0.5 + 0.5 * r(); g.fillRect(r() * 512, y, 2 + 7 * r(), 2 + 9 * r()); } g.globalAlpha = 1; return c; };
  const E = { night: mirror(3, '#1a2340', '#5a4668', ['#ffd9a0', '#ffb060', '#ff4f9a', '#40c8ff', '#ffffff', '#ffe8c8']), warm: mirror(5, '#4a3a34', '#8a5a40', ['#ffe0b0', '#ffc070', '#ff9a50', '#ffffff', '#ff7058']), rain: mirror(9, '#39424f', '#5c5a60', ['#ffc880', '#ffb060', '#ffe0b8', '#9ab8d0']), gold: mirror(12, '#26304e', '#8a6a70', ['#ffe0a8', '#ffcf80', '#fff4e0', '#ff9ac0', '#a0d8ff']) };
  const ST = P.skies, T = [
    { az: 2.3, el: 16, sun: 0xffb48c, si: 2.6, top: 0x5a68b8, set: 0xb04a24, fog: 0x9a7488, near: 140, far: 1900, hemi: 0.75, ei: 1.35, sky: P, night: 0.12, hz: 0.12, cl: 0, tint: 0xb8b4d8, lit: 0.62, wet: 0.12, rain: 0, dusk: 0x2c3048, wall: 0x565a78 },
    { az: -0.7, el: 52, sun: 0xbcc8ff, si: 1.7, top: 0xc0c8ff, set: 0x3c1c44, fog: 0x34284e, near: 90, far: 1500, hemi: 1.15, ei: 2.0, sky: { ...ST.rain, env: E.night, sun: { u: 0.5 } }, night: 1, hz: 0.10, cl: 0, tint: 0x8088a8, lit: 1, wet: 0.62, rain: 0, dusk: 0x0c0e18, wall: 0x23253a },
    { az: 0.5, el: 70, sun: 0xffd8b0, si: 1.7, top: 0xc0c8ff, set: 0x4a2018, fog: 0x43303c, near: 90, far: 1500, hemi: 1.1, ei: 1.8, sky: { ...ST.rain, env: E.warm, sun: { u: 0.5 } }, night: 1, hz: 0.10, cl: 0, tint: 0x8088a8, lit: 1, wet: 0.35, rain: 0, dusk: 0x0c0e18, wall: 0x23253a },
    { az: -0.4, el: 58, sun: 0xc8d4ec, si: 1.7, top: 0x8088a8, set: 0x2a1c14, fog: 0x3e4658, near: 45, far: 900, hemi: 1.25, ei: 1.9, sky: { ...ST.rain, env: E.rain, sun: ST.rain.sun }, night: 0.25, hz: 0.45, cl: 0, tint: 0x666c80, lit: 1, wet: 1, rain: 1, dusk: 0x12151e, wall: 0x2c303e },
    { az: 2.5, el: 34, sun: 0xffe0c8, si: 1.7, top: 0x5058a8, set: 0x9a4038, fog: 0x6a4c6c, near: 140, far: 2300, hemi: 1.05, ei: 1.8, sky: { ...ST.dawn, env: E.gold, sun: ST.dawn.sun }, night: 0.55, hz: 0.10, cl: 0, tint: 0xa898c8, lit: 1, wet: 0.45, rain: 0, dusk: 0x16182a, wall: 0x34365a }];
  const envs = T.map((q, i) => K.envOf(q.sky.env, turned(q), i ? '#5a4a5c' : '#b0a0a8', i ? '#26222c' : '#5a5660')), blend = makeTimes(T, envs, { scene, dome, uNight, yawOf: K.yawOf, moon: 1 }), c1 = new THREE.Color(), c2 = new THREE.Color(); let tod = 0;
  const two = (k, out) => { const i = Math.min(3, Math.floor(tod)); return out.copy(c1.set(T[i][k])).lerp(c2.set(T[i + 1][k]), ss(tod - i)); };
  function setTime(t, sunLight, sunDir, fog, hemi) {
    tod = clamp(t, 0, 4); const mix = blend(tod, sunLight, sunDir, fog, hemi); uLit.value = mix('lit'); uWet.value = mix('wet'); uRain.value = mix('rain'); two('dusk', M.uDusk.value); two('wall', M.uFar.value); two('top', dome.material.uniforms.uTop.value); two('set', dome.material.uniforms.uSet.value); if (ctx.tintFx) ctx.tintFx(0.72, 0.70, 0.74);
    dim.value.setRGB(0.62, 0.60, 0.66); things.light(uLit.value, tod);
  }
  let side = 0, lastX = 0, lastD = 0;
  function update(dt, camPos, carD, flying, arrived, carX = 0, Wd = null) {
    K.runFalls(dt); uTime.value += dt; dome.position.copy(camPos); root.worldToLocal(dome.position); rain.material.uniforms.uC.value.copy(dome.position); rain.visible = uRain.value > 0.02 && !(carD > 1380 && carD < 2102);
    if (flying && carD - lastD > 0.2) { side = lerp(side, clamp((carX - lastX) / (carD - lastD), -0.5, 0.5), 0.12); lastX = carX; lastD = carD; } else if (!flying) { side = 0; lastX = carX; lastD = carD; } uCar.value.set(carX, carD, 1, side);
    K.cull(dome.position, carD); K.waveGoal(uTime.value); things.update(dt, { t: uTime.value, eye: dome.position, carD, carX, flying, arrived, Wd, lit: uLit.value, tod });
  }
  function resetRun() { K.resetFalls(); things.reset(); }
  let start = 0; const place = a => { K.place(a); start = a; things.place(a); };
  const DRUMS = [0xe08a2a, 0x3a8fc0, 0xd8d4c8, 0xc8483a], CASKS = [0xb07a48, 0x9a6a40, 0xc08a54], drumCol = i => new THREE.Color(start === L.AT[2] ? 0xffffff : start >= L.AT[3] && start < L.AT[4] ? CASKS[i % 3] : DRUMS[(i * 5 + 1) % DRUMS.length]);
  return { TOD, root, place, pump: K.pump, showGoal: K.showGoal, snap: (id, ...a) => { things.snapped(id); K.snap(id, ...a); }, dispose: K.dispose, setTime, update, resetRun, propMeshes: things.propMeshes, moverMesh: things.moverMesh, event: things.event, wreckCol: things.wreckCol, drumCol, get tod() { return tod; }, get start() { return start; }, M };
}

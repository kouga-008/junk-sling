// Draws the sky, the moon and beyond of space.js, once, in the land's own frame (landkit.js holds what it shares with the other lands):
// the planked road and the islands with nothing under them, the sea of cloud below, the rainbow and the road of stars, the moon curving
// away on all sides, the belt of rocks, and a sky that goes from sunrise to black with the Earth in it. What stands there and what moves
// is in spacethings.js.
import * as THREE from './vendor/three.module.min.js';
import * as L from './space.js';
import { mulberry32, D_MIN } from './places.js';
import { makeKit, makeDome, makeTimes, makePuffs, turned } from './landkit.js';
import { drawThings } from './spacethings.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, { ss, n2 } = L;
const V3 = THREE.Vector3, UP = new V3(0, 1, 0);
export const TOD = [[0, 0.9], [1, 2.9], [3, 3.3], [3.6, 4.1], [4.5, 5]]; // sunrise, morning, the edge of the sky, the moon, the rille, the belt (setTime)
// a pack that did not load (or only partly): plain stand-ins, so the land is there all the same
const PLAIN = { planks: [150, 128, 104], grass: [96, 124, 58], dust: [128, 126, 122], regolith: [128, 126, 122], rock: [132, 128, 122], steel: [128, 128, 132] };
function wholePack(pk) {
  if (pk.ready) return pk;
  const flat = (r, g, b, srgb) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
  const nor = flat(128, 128, 255), tex = {}; for (const k of Object.keys(PLAIN)) tex[k] = pk.tex[k] || { map: flat(...PLAIN[k], true), nor, arm: null };
  const sky = (a, b, u) => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, 64, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return { sky: t, env: c, sun: { u } }; };
  return { ...pk, ...sky('#4a88a8', '#f4dca0', 0.6), ...(pk.sky && pk.env && pk.sun ? { sky: pk.sky, env: pk.env, sun: pk.sun } : {}), tex, img: pk.img || {}, models: pk.models || {}, skies: { day: sky('#3a62b8', '#c8dcf0', 0.6), ...Object.fromEntries(Object.entries(pk.skies || {}).filter(([, q]) => q.sky && q.env && q.sun)) } };
}
// noise in three dimensions, for the stars and what hangs among them
const N3 = `float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;

export function createSpace(ctx) {
  const { scene, phMat, pmrem } = ctx, P = wholePack(ctx.P), R = L.master(), I = L.items(), H = L.topAt, rr = mulberry32(3125);
  const K = makeKit(ctx, { ...L, heightAt: L.topAt }, { P, edge: L.rimAt, gone: z => z < -0.05, pick: c => ({ t: I.trees, m: I.masts, r: I.rocks })[c] || [], see: { trees: 330, masts: 420, rocks: 260 } });
  const { root, at, on, dMax, std, uTime, grid, far } = K, uNight = { value: 0 }, uSpace = { value: 0 }, uRide = { value: 0 }, uMoonOn = { value: 0 }, M = {};
  Object.assign(M, {
    plank: phMat(P, 'planks'), rock: phMat(P, 'rock', { color: 0xf2e8da }), stone: phMat(P, 'rock', { color: 0xe6e4e6 }), dust: phMat(P, 'dust'), steel: phMat(P, 'steel', { metalness: 0.5, roughness: 0.5 }), rope: std(0xc9a878), old: phMat(P, 'planks', { color: 0xa88a70 }), dark: std(0x24272d, { roughness: 0.6 }), white: std(0xf0eee8, { roughness: 0.5 }), red: std(0xd8432e, { roughness: 0.55 }), gold: std(0xe8b23a, { metalness: 0.85, roughness: 0.28 }), copper: std(0xd07a3c, { metalness: 0.8, roughness: 0.32 }),
    vert: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.08, side: THREE.DoubleSide }), glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  });
  /* ---- the ground: planks, meadow, the bands of light, moon dust, steel plates ---- */
  const ground = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide }), G = v => Number(v).toFixed(2), spans = L.DUST.map(([a, b]) => `vec2(${G(a)}, ${G(b)})`);
  ground.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tP: { value: P.tex.planks.map }, tG: { value: P.tex.grass.map }, tD: { value: P.tex.dust.map }, tR: { value: P.tex.rock.map }, tS: { value: P.tex.steel.map }, nD: { value: P.tex.dust.nor }, nM: { value: P.tex.regolith.nor }, nR: { value: P.tex.rock.nor }, nS: { value: P.tex.steel.nor }, uTime, uRide, uMoonOn });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMix; attribute vec3 aRoad; varying vec4 vMix; varying vec3 vRoad, vLp, vTx, vTz; varying float vUpN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMix = aMix; vRoad = aRoad; vLp = position; vUpN = normal.y; vTx = normalMatrix * vec3(1.,0.,0.); vTz = normalMatrix * vec3(0.,0.,1.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vMix; varying vec3 vRoad, vLp, vTx, vTz; varying float vUpN; uniform sampler2D tP, tG, tD, tR, tS, nD, nM, nR, nS; uniform float uTime, uRide, uMoonOn; vec4 gM; vec3 gGlow; vec2 gUv, gSv; float gWall, gRough, gStar, gBow, gDeep, gStep;
      float bell(float x) { return exp(-x * x); }
      float bar(float v, float c, float w) { float e = fwidth(v) + 0.012; return 1.0 - smoothstep(w - e, w + e, abs(v - c)); }
      float hs(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float sp(float d, vec2 s) { return smoothstep(s.x, s.x + 5.0, d) * (1.0 - smoothstep(s.y - 5.0, s.y, d)); }`)
      .replace('#include <map_fragment>', `{
        float x = vRoad.x, d = vRoad.y, ax = abs(x), rim = vRoad.z; vec2 p = vLp.xz, q = vec2(x, d); gUv = q; vec4 m = max(vMix, 0.0); m /= max(m.x + m.y + m.z + m.w, 1e-3); vec3 gn = cross(dFdx(vLp), dFdy(vLp)); float upN = min(vUpN, smoothstep(0.0, 0.8, abs(gn.y) / max(length(gn), 1e-9))); /* (a wall one strip high: its corners' normals are those of the flat ground above it) */ { float k = smoothstep(0.78, 0.55, upN); m = mix(m, vec4(0.0, 0.0, 0.0, 1.0), k); } gM = m; gGlow = vec3(0.0); gRough = 0.92; gDeep = 0.0;
        float n1 = texture2D(tD, p * 0.013).g * 1.9, n2_ = texture2D(tR, p.yx * 0.021).g * 1.9, n3_ = texture2D(tD, p.yx * 0.09).g * 1.9;
        gBow = step(${G(L.BOW[0] - L.BOW[1] / 2)}, d) * step(d, ${G(L.BOW[0] + L.BOW[1] / 2)}); gStar = smoothstep(1188.0, 1196.0, d) * (1.0 - smoothstep(${G(L.RIM - 8)}, ${G(L.RIM)}, d)); float isle = step(590.0, d) * step(d, 1196.0), belt = step(${G(L.EDGE - 6)}, d);
        if (rim < (gBow + gStar > 0.5 ? 0.0 : (isle + belt) * 0.35 * (n3_ - 0.6))) discard;
        if (d > 1343.0 && d < 4000.0 && uMoonOn < 1.0 && hs(floor(gl_FragCoord.xy)) >= uMoonOn) discard; // (from the islands the moon is still a disc in the sky)
        // planks laid across, each its own shade, nailed at both ends
        float row = d / 0.44, k = floor(row), h = hs(vec2(k, 3.0)); vec3 pl = texture2D(tP, vec2(x / 2.6 + h * 7.0, (fract(row) * 0.17 + floor(h * 6.0) / 6.0))).rgb * (0.72 + 0.5 * h); pl *= 1.0 - 0.75 * smoothstep(0.43, 0.49, abs(fract(row) - 0.5)); pl = mix(pl, pl * vec3(1.25, 1.12, 0.92), bell((ax - 1.4) / 0.7) * 0.5); pl *= 1.0 - 0.6 * bar(ax, 3.1, 0.05) * step(abs(fract(row) - 0.5), 0.12);
        // the meadow, a worn track along it
        vec3 gr = mix(texture2D(tG, p / 3.4).rgb, texture2D(tG, p.yx / 11.0).rgb, 0.42) * (0.60 + 0.52 * n1) * mix(vec3(1.0), vec3(1.18, 1.10, 0.70), smoothstep(0.35, 0.75, n2_)); vec3 fl = hs(floor(p * 3.1)) > 0.985 ? vec3(0.95, 0.90, 0.75) : vec3(0.0); gr += fl * 0.4 * step(3.6, ax) * smoothstep(0.18, 0.05, length(fract(p * 3.1) - 0.5));
        vec3 track = texture2D(tD, p / 2.6).rgb * vec3(1.42, 1.12, 0.78) * (0.8 + 0.3 * n1); float tr = isle * (1.0 - smoothstep(2.3, 3.4, ax + 0.9 * (n3_ - 0.95))); gr = mix(gr, track, tr * 0.88); gM.z = max(gM.z, tr * gM.x);
        // moon dust: pale crests, darker hollows, and the deep soft drifts one sinks into
        vec3 du = mix(texture2D(tD, p / 3.0).rgb, texture2D(tD, p.yx / 13.0).rgb, 0.5) * (0.66 + 0.38 * n1); { vec2 S[${spans.length}]; ${spans.map((s, i) => `S[${i}] = ${s};`).join(' ')} for (int i = 0; i < ${spans.length}; i++) gDeep = max(gDeep, sp(d, S[i])); gDeep *= m.z * (1.0 - smoothstep(12.0, 15.0, ax + 3.0 * (n3_ - 0.95))); }
        gStep = bar(ax, 0.86, 0.20) * m.z * (1.0 - belt) * smoothstep(1386.0, 1400.0, d) * (1.0 - 0.0); du = mix(du, du * vec3(1.16, 1.10, 0.98), gDeep * 0.8); du *= 1.0 - 0.20 * gStep * (0.6 + 0.4 * step(0.5, fract(d / 0.30)));
        du = mix(vec3(dot(du, vec3(0.30, 0.55, 0.15))), du, 0.16) * vec3(1.26, 1.25, 1.28); du *= mix(vec3(1.0), vec3(1.06, 0.95, 1.06), belt);
        vec2 sv = upN < 0.72 ? vec2(abs(dFdx(p.x)) + abs(dFdy(p.x)) > abs(dFdx(p.y)) + abs(dFdy(p.y)) ? p.x : p.y, vLp.y) : p; float ns = upN < 0.72 ? 0.6 + 0.7 * texture2D(tR, sv * 0.034 + 0.37).g * 1.9 : n1; gSv = sv; gWall = step(upN, 0.72); // (a wall is papered from the side: from above the grain runs down it in streaks)
        vec3 rk = mix(texture2D(tR, sv / 7.0).rgb, texture2D(tR, sv.yx / 19.0).rgb, 0.35) * (0.70 + 0.34 * ns); rk = mix(mix(vec3(dot(rk, vec3(0.30, 0.55, 0.15))), rk, 0.22) * vec3(0.98, 0.97, 1.0), rk * vec3(1.15, 1.02, 0.88), isle);
        vec3 st = texture2D(tS, q / 1.6).rgb; st = mix(vec3(dot(st, vec3(0.30, 0.55, 0.15))), st, 0.2) * vec3(1.10, 1.16, 1.28); { vec2 f = abs(fract(q / 2.4) - 0.5); st *= 1.0 - 0.6 * smoothstep(0.482, 0.494, max(f.x, f.y)); st = mix(st, vec3(0.95, 0.62, 0.10), bar(ax, 4.35, 0.16) * step(0.5, fract((d + x) / 1.2)) * 0.8); }
        // a road of light: dark glass full of stars between two bright edges, light running along it
        vec3 nightGlass = vec3(0.035, 0.05, 0.15); if (gStar > 0.0) { vec2 c = floor(q * 1.7), f = fract(q * 1.7) - 0.5; float s = hs(c), tw = 0.55 + 0.45 * sin(uTime * (1.5 + 4.0 * hs(c + 5.0)) + s * 40.0); gGlow += gStar * step(0.80, s) * smoothstep(0.17, 0.02, length(f - 0.5 * (vec2(hs(c + 2.0), hs(c + 9.0)) - 0.5))) * tw * mix(vec3(0.6, 0.85, 1.5), vec3(1.5, 1.2, 0.6), step(0.92, s)) * 1.6;
          gGlow += gStar * (vec3(1.5, 1.05, 0.40) * bar(ax, 4.9, 0.13) + vec3(0.25, 0.35, 0.95) * 0.5 * exp(-(5.2 - ax) * 0.9) + vec3(0.35, 0.75, 1.3) * 0.6 * bell((fract((d + uTime * 9.0) / 24.0) - 0.5) * 9.0) * (bar(ax, 2.3, 0.07))); }
        // the rainbow: seven soft bands, a shimmer that runs the way one is carried
        vec3 bow = vec3(0.0); if (gBow > 0.0) { float u = clamp((x + 3.6) / 7.2, 0.0, 1.0) * 5.0; vec3 c0 = vec3(0.98, 0.22, 0.24), c1 = vec3(1.0, 0.55, 0.14), c2 = vec3(1.0, 0.86, 0.22), c3 = vec3(0.32, 0.80, 0.36), c4 = vec3(0.20, 0.55, 0.98), c5 = vec3(0.55, 0.32, 0.92); bow = mix(c0, c1, smoothstep(0.6, 1.4, u)); bow = mix(bow, c2, smoothstep(1.4, 2.3, u)); bow = mix(bow, c3, smoothstep(2.3, 3.1, u)); bow = mix(bow, c4, smoothstep(3.1, 4.0, u)); bow = mix(bow, c5, smoothstep(4.0, 4.7, u));
          float run = bell((fract((d - uTime * 16.0) / 11.0) - 0.5) * 7.0); gGlow += bow * (0.30 + 0.38 * run) + 0.18 * run; bow *= 0.72; }
        { float tb = sp(d, vec2(${G(L.TUBE[0] - 6)}, ${G(L.TUBE[1] + 6)})) * m.z; if (tb > 0.0) { float a = 0.5 + 0.5 * sin(p.x * 0.45 + 2.0 * sin(p.y * 0.23)), b = 0.5 + 0.5 * sin(p.y * 0.38 + 1.7 * sin(p.x * 0.31) + uTime * 0.6); gGlow += tb * 0.16 * du * 4.0 * mix(vec3(0.10, 0.62, 0.86), vec3(0.62, 0.20, 0.85), b) * (0.35 + 0.65 * a); } } // the crystals' light on the floor under the roof
        vec3 made = mix(pl, st, belt); made = mix(made, nightGlass, gStar); made = mix(made, bow, gBow);
        vec3 c = gr * m.x + made * m.y + du * m.z + rk * m.w; c = mix(c, bow, gBow); c *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.5, rim)) * (1.0 - gBow) * (1.0 - gStar) * step(rim, 3.9);
        gRough = mix(mix(0.93, 0.62, m.y * belt), 0.25, max(gStar, gBow)); diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow;')
      .replace('#include <normal_fragment_maps>', `{ float fade = 1.0 - smoothstep(35.0, 130.0, length(vViewPosition)); vec2 pq = vLp.xz; vec2 u = ((texture2D(nD, pq / 3.0).xy * 2.0 - 1.0) * 1.0 * fade + (texture2D(nM, pq / 17.0).xy * 2.0 - 1.0) * 1.5) * gM.z * (1.0 - gWall) + (texture2D(nR, gSv / 7.0).xy * 2.0 - 1.0) * 0.8 * gM.w * fade + (texture2D(nS, gUv / 1.6).xy * 2.0 - 1.0) * 0.5 * gM.y * step(3000.0, gUv.y) * fade;
        u.y += gDeep * 0.30 * sin(gUv.y * 3.6 + 1.4 * sin(gUv.x * 0.7)) * fade; normal = normalize(normal + u.x * normalize(vTx) + u.y * normalize(vTz)); }`);
  };
  K.setGround(ground);

  /* ---- what hangs under the islands, the pier and the pieces of road: rock tapering down, beams ---- */
  { const cuts = [...L.GAPS.filter(q => q[0] < L.RIM).map(([d, w]) => [d - w / 2, d + w / 2]), [L.RIM - 2, L.EDGE + 2], ...L.GAPS.filter(q => q[0] > L.EDGE).map(([d, w]) => [d - w / 2, d + w / 2])], parts = []; let a = D_MIN; for (const [b, c] of cuts) { parts.push([a, b]); a = c; } parts.push([a, dMax]);
    const split = []; for (const [p, q] of parts) for (const [u, v, kind] of [[D_MIN, 584, 'pier'], [584, 1192, 'isle'], [1192, L.RIM, null], [L.EDGE, 9e3, 'belt']]) { const s = Math.max(p, u), e = Math.min(q, v); if (kind && e - s > 1) split.push([s, e, kind, s === p, e === q]); }
    const C = 13; for (const [s, e, kind, openA, openB] of split) { const n = Math.max(2, Math.ceil((e - s) / 1.6)), T = kind === 'pier' ? 0.7 : Math.min(kind === 'belt' ? 9 : 15, 2.5 + 0.30 * (e - s)), pos = [], uv = [], idx = [];
      for (let i = 0; i <= n; i++) { const d = lerp(s, e, i / n), w = L.edge(d) + (kind === 'pier' ? 0.02 : 0.15), u = Math.min(openA ? d - s : 9, openB ? e - d : 9), lip = kind === 'pier' ? 1 : clamp(0.25 + 0.75 * Math.sqrt(clamp(u / 9, 0, 1)), 0, 1);
        for (let j = 0; j <= C; j++) { const v = j / C * 2 - 1, av = Math.abs(v), nn = kind === 'pier' ? 0.5 : n2(d / 5 + 40, v * w / 5 + 40, 90), dep = kind === 'pier' ? 0.12 + T * Math.min(1, (1 - av) * 14) : 0.5 + T * lip * Math.pow(1 - av * av, 0.75) * (0.55 + 0.95 * nn), x = v * w * (kind === 'pier' ? 1 : 1 + 0.02 * nn), p = at(d, x, H(d, clamp(x, -w + 0.3, w - 0.3)) - (av > 0.999 ? 0.02 : dep)); pos.push(p.x, p.y, p.z); uv.push(kind === 'pier' ? x / 2.6 : (d + v * 3) / 6, kind === 'pier' ? d / 2.6 : (dep + v * w) / 6);
          if (i && j) { const b = i * (C + 1) + j, q = b - C - 1; idx.push(q - 1, b - 1, q, q, b - 1, b); } } }
      // its two ends
      for (const [open, i] of [[openA, 0], [openB, n]]) if (open) { const d = i ? e : s, base = pos.length / 3; for (let j = 0; j <= C; j++) { const k = (i * (C + 1) + j) * 3, v = j / C * 2 - 1, w = L.edge(d), t = at(d, v * w, H(i ? d - 0.05 : d + 0.05, clamp(v * w, -w + 0.3, w - 0.3)) - 0.02); pos.push(pos[k], pos[k + 1], pos[k + 2], t.x, t.y, t.z); { const tall = Math.max(0.3, t.y - pos[k + 1]), q = kind === 'pier' ? 2.6 : 6; uv.push(v * w / q, tall / q, v * w / q, 0); } if (j) { const b = base + j * 2, q = b - 2; if (i) idx.push(q, q + 1, b, b, q + 1, b + 1); else idx.push(q, b, q + 1, b, b + 1, q + 1); } } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const mat = (kind === 'pier' ? M.old : kind === 'belt' ? M.stone : M.rock).clone(); mat.side = THREE.DoubleSide; const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'under'; root.add(m); far(m, 620); } }

  /* ---- the moon out to its horizon, and the rock floor of its far side; it curves away on all sides ---- */
  const near = []; for (let d = D_MIN; d < dMax; d += 5) { const p = at(d, 0, 0); near.push([d, p.x, p.z]); }
  const roadOf = (X, Z) => { let b = null, bd = 1e18; for (const q of near) { const s = (q[1] - X) ** 2 + (q[2] - Z) ** 2; if (s < bd) { bd = s; b = q; } } const t = R.TH(b[0]), along = -(X - b[1]) * Math.sin(t) - (Z - b[2]) * Math.cos(t); return [b[0] + along, (X - b[1]) * Math.cos(t) - (Z - b[2]) * Math.sin(t), Math.sqrt(bd)]; };
  { const moon = near.filter(q => q[0] > L.RIM - 30 && q[0] < L.EDGE + 30), lo = i => Math.min(...moon.map(q => q[i])), hi = i => Math.max(...moon.map(q => q[i])), st = 13, X0 = lo(1) - 380, X1 = hi(1) + 380, Z0 = lo(2) - 60, Z1 = hi(2) + 60, nc = Math.floor((X1 - X0) / st) + 1, nr = Math.floor((Z1 - Z0) / st) + 1, r = mulberry32(88), holes = []; for (let i = 0; i < 190; i++) holes.push([lerp(X0, X1, r()), lerp(Z0, Z1, r()), 9 + 46 * r() ** 3]);
    const outer = (X, Z) => { const [d, x, dist] = roadOf(X, Z), e = Math.max(0, L.RIM + 6 - d, d - (L.EDGE - 8)); let y = R.H(clamp(d, L.RIM, L.EDGE)) + 1.5; for (const [cx, cz, rad] of holes) { const u = Math.hypot(X - cx, Z - cz) / rad; if (u < 1.8) y += u < 1 ? lerp(-0.13 * rad, 0.06 * rad, ss(u) ** 1.4) : 0.06 * rad * Math.exp(-(((u - 1) / 0.36) ** 2)); }
      y += 22 * ss((dist - 60) / 130) * (n2(X / 95, Z / 95, 92) - 0.36) + 6 * (n2(X / 31, Z / 31, 93) - 0.5) * ss((dist - 48) / 40); y -= Math.max(0, dist - 90) ** 2 / 900 + e * e / 11; return [y - (dist < 47 && e < 20 ? 14 : 0), dist, d]; };
    const g = grid(nr, nc, (i, j) => { const X = X0 + j * st, Z = Z1 - i * st, [y, , d] = outer(X, Z), k = ss((n2(X / 24, Z / 24, 94) - 0.6) / 0.1); return [new V3(X, y, Z), [0, 0, 1 - 0.8 * k, 0.8 * k], [99, clamp(d, 1420, 1470), 4]]; }); g.computeVertexNormals(); const m = new THREE.Mesh(g, ground); m.name = 'moon'; m.receiveShadow = false; root.add(m); m.frustumCulled = false; M.moonMesh = m; M.outer = outer; }

  /* ---- the sea of cloud under it all ---- */
  const uSea = { value: 0 }, seaM = new THREE.ShaderMaterial({ fog: true, transparent: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime, uSpace, uC: { value: new V3() }, uSun: { value: new V3(0, 1, 0) }, uLit: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uDrop: uSea },
    vertexShader: `#include <fog_pars_vertex>
      uniform float uTime, uDrop; uniform vec3 uC; varying vec3 v; varying float vH; ${N3}
      float cloud(vec2 p) { float a = n3(vec3(p / 150.0, uTime * 0.010)), b = n3(vec3(p / 52.0 + 9.0, uTime * 0.02)), c = n3(vec3(p / 19.0 + 21.0, uTime * 0.03)); return 30.0 * a * a + 13.0 * b * (0.4 + a) + 4.5 * c; }
      void main() { vec3 p = position; p.xz += uC.xz; vH = cloud(p.xz); p.y = uC.y + vH; float r = length(position.xz); p.y -= r * r / 9000.0; v = p; vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <fog_pars_fragment>
      uniform float uTime, uSpace, uDrop; uniform vec3 uSun, uLit, uShade; varying vec3 v; varying float vH; ${N3}
      float puff(vec2 p) { return 9.0 * n3(vec3(p / 23.0, uTime * 0.03)) + 5.0 * n3(vec3(p / 9.0 + 4.0, uTime * 0.05)) + 2.6 * n3(vec3(p / 3.9, uTime * 0.07)); }
      void main() { vec3 n0 = normalize(cross(dFdx(v), dFdy(v))); if (n0.y < 0.0) n0 = -n0; float e = 1.4, a = puff(v.xz); vec3 n = normalize(n0 + vec3(a - puff(v.xz + vec2(e, 0.0)), 0.0, a - puff(v.xz + vec2(0.0, e))) * 0.42 / e);
        float l = clamp(dot(n, uSun) * 0.62 + 0.42, 0.0, 1.0), hgt = smoothstep(4.0, 38.0, vH + a * 0.5); vec3 c = mix(uShade, uLit, l * (0.35 + 0.65 * hgt)); c += uLit * 0.12 * hgt; gl_FragColor = vec4(c, 1.0 - uDrop);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
      }` });
  { const g = new THREE.BufferGeometry(), pos = [], idx = [], NA = 84, NR = 46; for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) { const r = 4 + 1500 * (j / NR) ** 2.1, a = i / NA * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); if (i && j) { const b = j * (NA + 1) + i, q = b - NA - 1; idx.push(q - 1, q, b - 1, q, b, b - 1); } } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, seaM); m.name = 'cloudsea'; m.frustumCulled = false; m.renderOrder = -0.5; root.add(m); M.seaMesh = m; }

  /* ---- clouds beside the road and the ones to bounce on: soft sprites in clumps, bright on top. Drawn from the far end of the road to the near ---- */
  const clouds = []; { const r = mulberry32(61); const lump = (d, x, y, s, n, flat, k = -1) => { const c = at(d, x, 0); for (let i = 0; i < n; i++) { const a = r() * 6.28, q = Math.sqrt(r()), up = r(); clouds.push({ d, k, x: c.x + Math.cos(a) * q * s * (1.1 - 0.4 * up), y: R.H(clamp(d, D_MIN, 1300)) + y + up * s * flat, z: c.z + Math.sin(a) * q * s * (1.1 - 0.4 * up), s: s * (0.62 + 0.5 * r()) * (1.1 - 0.35 * up), l: clamp(0.35 + 0.7 * up + 0.1 * r(), 0, 1), cx: c.x, cz: c.z, seed: r() }); } };
    for (let d = -50; d < 1330; d += 17) for (const s of [-1, 1]) { if (r() < 0.38) continue; const w = L.edge(d), y = r() < 0.72 ? -17 + 8 * r() : 1 + 13 * r(), x = s * (w + (y > -4 ? 26 : 11) + 46 * r()); lump(d + 12 * r(), x, y, 6 + 8 * r(), 9, 0.55); }
    for (const [i, q] of I.puffs.entries()) lump(q.d, q.x, q.y - 2.5, q.r * 0.9, 13, 0.52, i);
    clouds.sort((a, b) => b.d - a.d); }
  const uPuff = { value: I.puffs.map(() => 0) }, cloudM = new THREE.ShaderMaterial({ fog: true, transparent: true, depthWrite: false, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime, uLit: seaM.uniforms.uLit, uShade: seaM.uniforms.uShade, map: { value: null }, uPuff },
    vertexShader: `#include <fog_pars_vertex>
      attribute vec4 iPos, iMore; uniform float uTime, uPuff[${I.puffs.length}]; varying vec2 vU; varying float vL, vA;
      void main() { vec3 c = iPos.xyz; float s = iPos.w; int k = int(iMore.y + 0.5) - 1; if (k >= 0) { float q = uPuff[k]; vec3 m = vec3(iMore.z, c.y, iMore.w); c.xz = mix(c.xz, m.xz, -0.35 * q); c.y -= 1.6 * q; s *= 1.0 + 0.12 * q; } c.y += 0.25 * sin(uTime * 0.7 + iPos.x);
        float a = fract(iPos.x * 7.13 + iPos.z) * 6.28; vec4 mvPosition = modelViewMatrix * vec4(c, 1.0); mvPosition.xy += position.xy * s * 2.0; vU = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy + 0.5; vL = iMore.x + 0.22 * position.y; vA = smoothstep(4.0, 16.0, -mvPosition.z); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <fog_pars_fragment>
      uniform sampler2D map; uniform vec3 uLit, uShade; varying vec2 vU; varying float vL, vA; void main() { vec4 t = texture2D(map, vU); float a = t.a * vA; if (a < 0.012) discard; gl_FragColor = vec4(mix(uShade, uLit * 1.08, clamp(vL * (0.72 + 0.5 * t.r), 0.0, 1.0)), a * 0.86);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
      }` });
  { const c = document.createElement('canvas'); c.width = c.height = 128; const q = c.getContext('2d'), r = mulberry32(37); for (let i = 0; i < 70; i++) { const a = r() * 6.28, d = 36 * Math.sqrt(r()), x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, s = 9 + 17 * r(), v = 255 - 90 * clamp((y - 34) / 70, 0, 1) - 30 * r() | 0, g = q.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, `rgba(${v},${v},${v},.42)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); q.fillStyle = g; q.fillRect(0, 0, 128, 128); }
    const t = new THREE.CanvasTexture(c); cloudM.uniforms.map.value = t; const b = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), A = new Float32Array(clouds.length * 4), B = new Float32Array(clouds.length * 4); g.index = b.index; g.setAttribute('position', b.attributes.position); clouds.forEach((o, i) => { A.set([o.x, o.y, o.z, o.s], i * 4); B.set([o.l, o.k + 1, o.cx, o.cz], i * 4); }); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iMore', new THREE.InstancedBufferAttribute(B, 4)); const m = new THREE.Mesh(g, cloudM); m.name = 'clouds'; m.frustumCulled = false; m.renderOrder = 3; root.add(m); M.cloudMesh = m; }

  const dim = { value: new THREE.Color(1, 1, 1) }, puffs = makePuffs(root, dim), things = drawThings({ ...ctx, P, K, M, I, rr, uNight, uSpace, uRide, dim, puffs, uPuff, N3, roadOf });
  K.makeGoals(M.steel); K.mergeBins();
  for (const g of root.children.filter(o => o.name === 'goal')) g.traverse(o => { if (o.isMesh && o.material.map) { o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = 0.35; } }); // (the goal shows against the black)

  /* ---- the sky: two photos by day; above it black, thick with stars, the Milky Way, the Earth, a sun without a sky round it; the moon grows ahead by day ---- */
  const dir = (az, el) => new V3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize(); // az: to the right of straight ahead at the start
  const uE = { value: dir(-0.42, 0.30) }, uER = { value: 0.13 }, uMn = { value: dir(0.2, 0.4) }, uMR = { value: 0.05 }, uS = { value: dir(-1, 0.5) }, uNeb = { value: 0 }, dome = makeDome(root, P, uNight, uTime); dome.renderOrder = 9; // (after the solid things: what they cover of this costly sky is never worked out)
  Object.assign(dome.material.uniforms, { uSpace, uE, uER, uMn, uMR, uS, uNeb, uTop: { value: new THREE.Color(1, 1, 1) } });
  { const m = dome.material, a = 'gl_FragColor = vec4(c, 1.0);'; m.fragmentShader = `uniform float uSpace, uER, uMR, uNeb; uniform vec3 uE, uMn, uS, uTop; ${N3}
      float f3(vec3 p) { return 0.5 * n3(p) + 0.27 * n3(p * 2.03 + 3.1) + 0.15 * n3(p * 4.1 + 7.7) + 0.08 * n3(p * 8.3 + 1.7); }
      vec3 deep(vec3 d) { vec3 q = d * 95.0, i = floor(q), f = fract(q) - 0.5; float r = h3(i), s = step(0.976, r) * smoothstep(0.30, 0.0, length(f)) * (0.30 + 1.7 * pow(h3(i + 7.0), 3.0)); vec3 tint = mix(vec3(0.75, 0.86, 1.25), vec3(1.25, 1.02, 0.76), h3(i + 3.0)); q = d * 210.0 + 40.0; i = floor(q); f = fract(q) - 0.5; float s2 = step(0.965, h3(i)) * smoothstep(0.45, 0.0, length(f)) * 0.32;
        vec3 ax = normalize(vec3(0.55, 0.62, 0.56)); float b = dot(d, ax), cl = f3(d * 3.4 + 11.0), dk = f3(d * 6.8 + 31.0), band = exp(-b * b * 11.0), core = exp(-b * b * 46.0); vec3 mw = mix(vec3(0.10, 0.13, 0.30), vec3(0.46, 0.33, 0.34), core) * band * smoothstep(0.30, 0.72, cl) * (1.0 - 0.80 * core * smoothstep(0.44, 0.60, dk));
        vec3 nb = uNeb < 0.001 ? vec3(0.0) : uNeb * (vec3(0.62, 0.16, 0.42) * smoothstep(0.46, 0.80, f3(d * 1.9 + 5.0)) + vec3(0.10, 0.30, 0.62) * smoothstep(0.48, 0.82, f3(d * 2.3 + 17.0)) + vec3(0.85, 0.48, 0.16) * pow(smoothstep(0.52, 0.86, f3(d * 2.9 + 43.0)), 2.0)) * 0.62;
        return vec3(0.004, 0.006, 0.014) + tint * s * 1.5 + vec3(0.9, 0.95, 1.1) * s2 * (1.0 + 1.6 * band) + mw * 0.95 + nb; }
      // a ball far off in the sky: n: the way its surface faces, a: how much of the pixel it covers
      bool globe(vec3 d, vec3 c, float r, out vec3 n, out float a) { float cs = dot(d, c); a = 0.0; n = c; if (cs < 0.0) return false; vec3 r1 = normalize(cross(c, vec3(0.0, 1.0, 0.0))), u1 = cross(r1, c); vec2 p = vec2(dot(d, r1), dot(d, u1)) / sin(r); float l = length(p), w = fwidth(l); a = 1.0 - smoothstep(1.0 - w, 1.0 + w, l); float z = sqrt(max(0.0, 1.0 - min(l, 1.0) * min(l, 1.0))); n = normalize(p.x * r1 + p.y * u1 - z * c); return a > 0.0; }
      ` + m.fragmentShader.replace(a, `{ c *= mix(vec3(1.0), uTop, smoothstep(0.02, 0.6, d.y)); vec3 n; float al; if (uSpace > 0.001) c = mix(c, deep(d), uSpace);
        if (uMR > 0.002 && globe(d, uMn, uMR, n, al)) { float hh = f3(n * 2.4 + 4.0), cr = 0.0; for (int i = 0; i < 2; i++) { vec3 q = n * (4.5 + 5.0 * float(i)), g = floor(q), f = fract(q) - 0.5; float r = 0.16 + 0.2 * h3(g + 2.0), l = length(f + 0.22 * (h3(g) - 0.5)); cr += step(0.42, h3(g + 9.0)) * (0.55 * exp(-(l - r) * (l - r) * 400.0) - 0.35 * smoothstep(r, r - 0.08, l)); }
          vec3 sf = vec3(0.86, 0.85, 0.82) * (0.62 + 0.30 * smoothstep(0.42, 0.60, hh) + 0.14 * cr) + 0.05; float li = clamp(dot(n, uS) * 1.15 + 0.35, 0.10, 1.05); vec3 day = mix(c, sf, 0.30 + 0.70 * li) + 0.02; c = mix(c, mix(day, sf * li * 1.1, uSpace), al); }
        if (uSpace > 0.001) { float cs = dot(d, uE), sn = sin(uER), gl = max(0.0, 1.0 - max(0.0, sqrt(max(0.0, 1.0 - cs * cs)) - sn) / (sn * 0.42)) * step(0.0, cs); vec3 day = vec3(0.0);
          if (globe(d, uE, uER, n, al)) { float li = smoothstep(-0.12, 0.45, dot(n, uS)); vec3 w = n + vec3(0.0); float ln = f3(w * 2.1 + 8.0), hi = f3(w * 5.0 + 2.0); vec3 sf = mix(vec3(0.015, 0.09, 0.30), vec3(0.03, 0.22, 0.46), smoothstep(0.40, 0.52, ln)); vec3 land = mix(vec3(0.12, 0.26, 0.09), vec3(0.48, 0.38, 0.21), smoothstep(0.42, 0.60, hi)); sf = mix(sf, land, smoothstep(0.515, 0.545, ln)); sf = mix(sf, vec3(0.88, 0.92, 0.96), smoothstep(0.80, 0.92, abs(n.y)));
            float cw = f3(vec3(w.x * 2.6, w.y * 5.2, w.z * 2.6) + 0.8 * f3(w * 3.0) + uTime * 0.004); sf = mix(sf, vec3(0.95), smoothstep(0.48, 0.66, cw) * 0.9); float rm = pow(1.0 - max(0.0, -dot(n, uE)), 2.6); sf = sf * (li * 1.25 + 0.015) + vec3(0.25, 0.55, 1.1) * rm * (0.15 + 0.85 * li); c = mix(c, sf, al * uSpace); } else c += uSpace * vec3(0.16, 0.38, 0.85) * pow(gl, 3.0) * 0.55 * smoothstep(-0.6, 0.5, dot(normalize(d - uE * cs + 1e-5), uS));
          float s = max(dot(d, uS), 0.0); c += uSpace * (vec3(1.0, 0.95, 0.85) * (smoothstep(0.99955, 0.99985, s) * 6.0 + pow(s, 900.0) * 1.2 + pow(s, 60.0) * 0.10)); }
        ${a} }`); }
  // what the car's paint mirrors out there: black, a hard sun, the Earth's blue, pale ground
  const mirror = (cols, lowC) => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'), v = g.createLinearGradient(0, 0, 0, 128); cols.forEach((q, i) => v.addColorStop(i / (cols.length - 1), q)); g.fillStyle = v; g.fillRect(0, 0, 512, 128); for (const [x, y, r, q] of [[150, 52, 20, '#ffffff'], [330, 70, 26, '#6aa8ff']]) { const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, q); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.fillRect(x - r, y - r, 2 * r, 2 * r); } void lowC; return c; };
  const DS = { sky: P.skies.day.sky, sun: { u: 0.5 } }, EA = mirror(['#0a0d1a', '#1c2030', '#4a4a50']), EB = mirror(['#0c0a18', '#2a1c36', '#5a3e52']), T = [
    { az: -1.15, el: 14, sun: 0xffc890, si: 3.0, top: 0xc8d0f0, fog: 0xe8cdb0, near: 160, far: 2100, hemi: 0.85, ei: 1.0, sky: P, night: 0, hz: 0.10, cl: 0, tint: 0xffffff, space: 0, lit: 0xffeeda, shade: 0x8a86a8, neb: 0 },
    { az: -0.85, el: 34, sun: 0xfff0d8, si: 3.2, top: 0xffffff, fog: 0xc4d8ee, near: 180, far: 2300, hemi: 0.9, ei: 1.0, sky: P.skies.day, night: 0, hz: 0.08, cl: 0, tint: 0xffffff, space: 0, lit: 0xffffff, shade: 0x8ba6cc, neb: 0 },
    { az: -0.7, el: 40, sun: 0xfff6e8, si: 3.3, top: 0x4a58a0, fog: 0x6888c0, near: 200, far: 2600, hemi: 0.8, ei: 1.0, sky: P.skies.day, night: 0, hz: 0.05, cl: 0, tint: 0x8896c8, space: 0.55, lit: 0xdce8ff, shade: 0x40588c, neb: 0 },
    { az: -0.55, el: 27, sun: 0xfffaf0, si: 3.9, top: 0xffffff, fog: 0x08090e, near: 900, far: 5200, hemi: 0.62, ei: 1.15, sky: { ...DS, env: EA }, night: 0, hz: 0, cl: 0, tint: 0x000000, space: 1, lit: 0x9ab8e8, shade: 0x1c2c58, neb: 0 },
    { az: -2.3, el: 40, sun: 0xfff2e0, si: 3.6, top: 0xffffff, fog: 0x0a0a12, near: 900, far: 5200, hemi: 0.95, ei: 1.45, sky: { ...DS, env: EA }, night: 0, hz: 0, cl: 0, tint: 0x000000, space: 1, lit: 0x9ab8e8, shade: 0x1c2c58, neb: 0.25 },
    { az: -0.9, el: 34, sun: 0xffe6cc, si: 3.7, top: 0xffffff, fog: 0x100a18, near: 900, far: 5200, hemi: 1.25, ei: 1.9, sky: { ...DS, env: EB }, night: 0, hz: 0, cl: 0, tint: 0x000000, space: 1, lit: 0x9ab8e8, shade: 0x1c2c58, neb: 1 }];
  const envs = T.map((q, i) => K.envOf(q.sky.env, turned(q), i > 2 ? '#4a4a50' : i ? '#c8d4e6' : '#e6d0c0', i > 2 ? '#3a3a40' : i ? '#7c96b8' : '#9a90a4')), blend = makeTimes(T, envs, { scene, dome, uNight, yawOf: K.yawOf, moon: 0 }), c1 = new THREE.Color(), c2 = new THREE.Color(), sunL = new V3(), last = T.length - 1; let tod = 0;
  const two = (k, out) => { const i = Math.min(last - 1, Math.floor(tod)); return out.copy(c1.set(T[i][k])).lerp(c2.set(T[i + 1][k]), ss(tod - i)); };
  function setTime(t, sunLight, sunDir, fog, hemi) {
    tod = clamp(t, 0, last); const mix = blend(tod, sunLight, sunDir, fog, hemi); uSpace.value = mix('space'); uNeb.value = mix('neb'); two('top', dome.material.uniforms.uTop.value); two('lit', seaM.uniforms.uLit.value); two('shade', seaM.uniforms.uShade.value); uS.value.copy(sunDir).applyAxisAngle(UP, K.yawOf()); seaM.uniforms.uSun.value.copy(uS.value); sunL.copy(uS.value);
    const k = uSpace.value; dim.value.setRGB(lerp(1, 0.62, k), lerp(1, 0.62, k), lerp(1, 0.66, k)); if (ctx.tintFx) ctx.tintFx(lerp(1, 0.72, k), lerp(1, 0.71, k), lerp(1, 0.70, k)); things.light(k, tod);
  }
  function update(dt, camPos, carD, flying, arrived, carX = 0, Wd = null) {
    K.runFalls(dt); uTime.value += dt; dome.position.copy(camPos); root.worldToLocal(dome.position); const e = dome.position, sky = carD < L.RIM + 40;
    M.seaMesh.visible = M.cloudMesh.visible = sky; uMoonOn.value = ss((carD - 1050) / 90); M.moonMesh.visible = uMoonOn.value > 0 && carD < L.EDGE + 330; uSea.value = ss((carD - 1240) / 110); seaM.uniforms.uC.value.set(e.x, R.H(clamp(carD, D_MIN, 1190)) - 62 - 260 * ss((carD - 1180) / 190), e.z);
    // the moon ahead: small over the harbour, bigger and bigger, until its ground comes up from below; the Earth over the moon
    const g = clamp(carD / 1330, 0, 1), th = R.TH(clamp(carD + 60, 0, dMax)); uMR.value = carD > L.RIM - 10 ? 0 : 0.045 + 0.42 * g ** 3.2; uMn.value.copy(dir(0.30 * (1 - g) - th, lerp(0.40, 0.42, g) - 0.95 * ss((g - 0.80) / 0.2))); uE.value.copy(dir(-th * 0.6 + (carD < L.AT[4] ? -0.34 : 0.42), carD < L.AT[4] ? 0.36 : 0.30)); uER.value = carD < L.AT[4] ? 0.13 : 0.05;
    K.cull(e, carD); K.waveGoal(uTime.value); things.update(dt, { t: uTime.value, eye: e, carD, carX, flying, arrived, Wd, tod, space: uSpace.value }); puffs.flush(e);
  }
  function resetRun() { K.resetFalls(); things.reset(); }
  let start = 0; const place = a => { K.place(a); start = a; things.place(a); };
  const TANKS = [0xe8e4da, 0xd8a03a, 0x4a90b8, 0xc8503a], CASKS = [0xb07a48, 0x9a6a40, 0xc08a54], drumCol = i => new THREE.Color(start < L.AT[1] ? CASKS[i % 3] : TANKS[(i * 5 + 1) % 4]);
  return { TOD, finale: k => k === 4 ? things.rocketG.position : null, rocket: things.rocketG, lift: things.lift, root, place, pump: K.pump, showGoal: K.showGoal, snap: K.snap, dispose: K.dispose, setTime, update, resetRun, propMeshes: things.propMeshes, moverMesh: things.moverMesh, event: things.event, wreckCol: () => new THREE.Color(0xffffff), drumCol, get tod() { return tod; }, get start() { return start; }, M };
}

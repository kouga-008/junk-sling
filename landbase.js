// What every connected land is made with (land.js the wasteland, snow.js the snow country): smooth noise, a window onto the
// land's own road, and the stage record the rest of the game reads. Pure data and maths, no drawing.
import { Road, D_MIN } from './places.js';
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
export const ss = t => (t = clamp(t, 0, 1), t * t * (3 - 2 * t));
export const bump = (v, c, w) => { const u = Math.abs(v - c) / w; return u >= 1 ? 0 : (1 - u * u) ** 2; };
const hash = (i, j, s) => { let n = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(s | 0, 144665) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
export function n2(x, z, s = 0) { // smooth value noise over the land, 0..1
  const i = Math.floor(x), j = Math.floor(z), u = ss(x - i), v = ss(z - j);
  return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), u), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v);
}
export const span = (d, a, wa, b, wb) => ss((d - a) / wa) * (1 - ss((d - b) / wb)); // 1 between a and b, with soft ends
// the road's height by how far down the country one is (world Z): what stands beyond the road goes down with it, and where a bend
// folds the land's sides over each other they agree
export function levelOf(master, end) { let LV = null;
  return Z => { const R = master(); if (!LV) { LV = []; let d = D_MIN; for (let z = 60; z > end; z -= 4) { while (d < R.len + D_MIN - 2 && R.at(R.pz, d) > z) d += 0.5; LV.push(R.HS(d)); } }
    const u = clamp((60 - Z) / 4, 0, LV.length - 1.001), i = Math.floor(u); return lerp(LV[i], LV[i + 1], u - i); }; }
// the land's road seen from the camp at a: moved and turned so it starts at the origin heading down -z, at height 0
export function sliceRoad(L, heightAt, a, len) {
  const R = new Road(len), t0 = L.TH(a), x0 = L.at(L.px, a), z0 = L.at(L.pz, a), h0 = heightAt(a, 0), c = Math.cos(t0), s = Math.sin(t0);
  for (let i = 0; i < R.N; i++) { const d = a + D_MIN + i, X = L.at(L.px, d) - x0, Z = L.at(L.pz, d) - z0;
    R.px[i] = X * c - Z * s; R.pz[i] = X * s + Z * c; R.th[i] = L.TH(d) - t0; R.h[i] = L.H(d) - h0; R.hs[i] = L.HS(d) - h0; R.k[i] = L.at(L.k, d); R.ks[i] = L.at(L.ks, d); }
  R.hMin = Math.min(...R.h); return R;
}
// the stage's frame in the land: rotate by -yaw about y, after moving the camp to the origin (the drawing places its group so)
export const frameAt = (L, heightAt, a) => ({ x: L.at(L.px, a), y: heightAt(a, 0), z: L.at(L.pz, a), yaw: L.TH(a) });
// a stage as the game knows it: stretch k of a land. own: what this land and stretch add or change
export function landStage({ AT, REACH, HALF, items, heightAt, surfaceAt, master }, n, k, own) {
  const a = AT[k], goal = AT[k + 1] - a, len = goal + 132, I = items(), R = sliceRoad(master(), heightAt, a, len), h0 = heightAt(a, 0);
  const cols = []; for (let x = 0; x <= 17; x++) cols.push(x); for (let x = 18; x <= REACH + 2; x += 2) cols.push(x); for (const x of cols.slice(1)) cols.unshift(-x);
  const within = (o, m = 6) => o.d - a > -40 && o.d - a < len - m, move = o => ({ ...o, d: o.d - a });
  const S = { n, land: true, stretch: k, lap: 0, goal, wall: REACH, reach: REACH + 1, face: 6.6, harsh: false, half: 7, landW: 0, cols, road: R, roadHalf: HALF,
    mounds: [], ramps: I.ramps.filter(o => within(o, 12)).map(move), rocks: I.rocks.filter(o => within(o)).map(move), crates: I.crates.filter(o => within(o)).map(move), cones: I.cones.filter(o => within(o)).map(move), solids: I.solids.filter(o => within(o)).map(move),
    coins: I.coins[k].map(o => { const over = o.over !== undefined ? o.over - a : o.d - a; return { d: o.d - a, x: o.x, y: heightAt((o.over ?? o.d), o.x) - h0 + o.up }; }),
    pads: [], gaps: [], movers: I.movers.filter(o => o.d > a && o.d < a + goal).map(o => ({ ...o, d: o.d - a, trigger: o.trigger - a })), cars: [], logs: [], curbs: [], muds: [], cracks: [], holes: [], lanes: [-3, 0, 3], shows: [], ravines: [], creeks: null,
    groundAt: (d, x) => heightAt(d + a, x) - h0, surfAt: (d, x) => surfaceAt(d + a, x), open: () => true, tumble: false, fallen: () => false, ...own(a, h0, R) };
  // the camp at the start (buildCamp in game.js draws it): the workshop's posts and bench, the lamp; the first camp's junk and mill
  { const post = (d, x, r = 0.1, h = 3) => S.solids.push({ d, x, r, h, kind: 'camp' }), box = (d, x, hx, hy, hz) => S.solids.push({ d, x, yaw: 0, hx, hy, hz, up: hy, kind: 'camp' }), f = 6.6;
    for (const d of [3, 10]) for (const q of [1, 3.8]) post(d, -(f + q)); box(6.6, -(f + 2.9), 0.45, 0.46, 1.3); if (!S.noLamp) post(16, -(f + 0.9), 0.1, 5.2);
    if (S.yard) { post(1.5, f + 1.3, 0.36, 0.9); post(4.6, f + 2.7, 0.36, 0.7); post(15.2, f + 1.4, 0.36, 0.45); box(9.5, f + 2.35, 0.45, 0.6, 0.95); box(17.2, f + 3, 0.42, 0.42, 0.42); post(11.6, f + 1.2, 0.3, 0.9); post(12.4, f + 1.7, 0.3, 0.9); post(30, f + 8, 0.14, 8.5); } }
  S.cps = []; for (let d = 100; d < goal; d += 100) S.cps.push({ d });
  const pt = { set(x, y, z) { return { x, y, z }; } };
  // a coin lies on what the car drives on: the ground, or the bridge, the boards, the stones or the blocks over it (an arc in the air may be higher)
  for (const q of S.coins) { let top = S.groundAt(q.d, q.x);
    for (const k of S.solids) if (k.kind === 'bridge' && Math.abs(k.d - q.d) < k.hz + 0.6 && Math.abs(k.x - q.x) < k.hx) top = Math.max(top, S.groundAt(k.d, k.x) + k.up + k.hy);
    for (const f of S.floats || []) if (Math.abs(f.d - q.d) < f.hz + 0.6 && Math.abs(f.x - q.x) < f.hx) top = Math.max(top, f.y ?? R.H(f.d));
    q.y = Math.max(q.y, top + 1.0); }
  for (const q of S.coins) q.wp = R.point(q.d, q.x, q.y, pt);
  for (const q of [...S.cones, ...S.rocks]) { q.base = S.groundAt(q.d, q.x); q.wp = R.point(q.d, q.x, q.base, pt); }
  return S;
}

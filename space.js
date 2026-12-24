// Up and away: stages 21 to 25, ONE connected land like land.js, snow.js, volcano.js and city.js, and the last:
//   the balloon harbour over a sea of cloud (0) --a planked road hung from balloons, gaps with clouds to bounce on, a rainbow--> the islands in the
//   sky (AT[1]) --bends, bridges, streams of wind, warm air; then the star road, lighter and lighter--> the moon (AT[2]) --craters, an old base-->
//   the rille (AT[3]) --a canyon, a tube of crystals, magnet rails, coils, the great leap--> the moon's edge (AT[4]) --pieces of road among flying
//   rocks, small planets to drive round--> the rocket on its stand (AT[5])
// Everything is in the land's own road coordinates (d along the way, x to its right). Pure data and maths, as land.js.
import { makeRoad, mulberry32 } from './places.js';
import { clamp, lerp, ss, bump, n2, span, levelOf, sliceRoad as slice, frameAt, landStage } from './landbase.js';
export { ss, n2 };
export const AT = [0, 620, 1400, 2800, 3660, 4680]; // each stage's camp, and the last stage's goal
export const REACH = 46, HALF = 3.6, VOID = 30; // VOID: how far down the ground lies where there is none (nobody sees it)
export const EARTH = 9.8, MOON = 3.3, BELT = 6; // m/s2
let M = null;
export function master() {
  if (M) return M;
  const s = (len, turn, grade) => ({ len, turn, grade });
  return M = makeRoad([s(86, 0, 0), s(94, 0, -0.05), s(60, 0.22, -0.05), s(120, -0.3, -0.05), s(30, 0, -0.03), s(140, 0, -0.02), s(120, 0.3, -0.05), s(60, 0, 0), // -60..650: the harbour
    s(90, 0.35, -0.05), s(60, 0, -0.03), s(60, -0.34, -0.04), s(50, 0, -0.04), s(60, 0.38, -0.04), s(60, 0, -0.02), s(60, -0.34, -0.04), s(100, 0, -0.02), // 650..1190: the islands
    s(90, 0.2, 0.035), s(80, -0.2, 0.045), s(80, 0, 0), // 1190..1440: the star road, the moon's rim
    s(120, 0.2, -0.02), s(140, -0.35, -0.03), s(140, 0.3, -0.02), s(140, -0.25, -0.03), s(180, 0.2, -0.02), s(180, -0.3, -0.02), s(220, 0.3, -0.03), s(200, -0.15, -0.02), s(80, 0, 0), // 1440..2840: the craters
    s(90, 0, -0.09), s(80, 0.32, -0.05), s(80, -0.32, -0.04), s(130, 0.3, -0.02), s(160, -0.2, 0.07), s(120, 0, 0.03), s(120, 0.2, 0), s(80, 0, 0), // 2840..3700: the rille
    s(100, 0.2, -0.04), s(200, -0.26, -0.04), s(200, 0.32, -0.02), s(200, -0.26, -0.03), s(200, 0.12, -0.02), s(300, 0, 0)], []); // 3700..: the belt of rocks, the rocket's stand
}
const PT = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
export const worldAt = (d, x) => master().point(d, x, 0, PT); // (shared object: read it at once)
export const levelAt = levelOf(master, -4300);

/* ---- where one is: 0..1 ---- */
export const RIM = 1360, EDGE = 3746; // where the star road reaches the moon, where the moon ends
export const onMoon = d => ss((d - RIM + 8) / 16) * (1 - ss((d - EDGE + 12) / 24)), onStar = d => span(d, 1190, 8, RIM - 4, 8), onIsles = d => span(d, 598, 12, 1190, 8), inBelt = d => ss((d - EDGE + 12) / 24), onHarbour = d => 1 - ss((d - 598) / 12);
export const gravAt = d => lerp(EARTH, MOON, ss((d - 1190) / 170)); // up the star road the car gets lighter

/* ---- where the way breaks off: [d, width, how one gets over] ---- */
export const GAPS = [[96, 16, 'leap'], [178, 22, 'leap'], [254, 28, 'leap'], [391, 110, 'rainbow'], [530, 36, 'leap'], [772, 27, 'leap'], [992, 29, 'leap'], [1112, 25, 'leap'], [1292, 16, 'leap'], [2350, 40, 'leap'], [2584, 50, 'leap'], [3497, 72, 'leap'],
  [3788, 40, 'leap'], [3922, 23, 'planet'], [4064, 48, 'leap'], [4192, 26, 'planet'], [4324, 50, 'leap'], [4452, 23, 'planet'], [4556, 34, 'leap']];
export const BOW = GAPS[3], BOW_W = 3.6, BOW_H = 8; // the rainbow: half its width, its height
export const bowY = (d, x) => { const u = (d - BOW[0]) / BOW[1] + 0.5; return u <= 0 || u >= 1 ? 0 : BOW_H * 0.5 * (1 - Math.cos(2 * Math.PI * u)) + 0.35 * (x / BOW_W) ** 4 * Math.min(1, u * 8, (1 - u) * 8); };
export const gapMask = (d, x) => { let m = 0; for (const [g, w, how] of GAPS) if (Math.abs(d - g) < w / 2 + 1) m = Math.max(m, ss((w / 2 + 0.4 - Math.abs(d - g)) / 0.8) * (how === 'rainbow' ? ss((Math.abs(x) - BOW_W) / 0.5) : 1)); return m; };

/* ---- how far to the edge ---- */
export const ISLES = [[588, 759, 19], [785, 868, 17], [900, 978, 14], [1006, 1040, 13], [1064, 1100, 12], [1124, 1200, 17]]; // [from, to, half width]
const isleW = d => { let w = 6.2; for (const [a, b, h] of ISLES) { const u = Math.abs(d - (a + b) / 2) / ((b - a) / 2 + 7); if (u < 1) w = Math.max(w, h * Math.pow(1 - u ** 4, 0.5) * (0.92 + 0.16 * n2(d / 9, h, 81))); } return w; };
export const edge = d => {
  const harbour = 8.4 + 16 * (1 - ss((d - 108) / 44)), belt = 8.6 + 1.6 * n2(d / 13, 4, 82) + 9 * ss((d - 4640) / 26);
  let e = lerp(harbour, isleW(d), ss((d - 578) / 14)); e = lerp(e, 6.2, onStar(d)); e = lerp(e, 60, ss((d - RIM + 8) / 16)); return lerp(e, belt, ss((d - EDGE + 12) / 24)); };

/* ---- the moon ---- */
export const CRATERS = [[1490, 0, 16, 1.5, 0.9], [1592, -3, 20, 2.1, 1.05], [1704, 4, 18, 1.8, 1], [1836, 0, 24, 2.5, 1.15], [1966, -4, 18, 1.8, 1], [2070, 3, 22, 2.3, 1.1], [2182, -3, 20, 2.2, 1.05], [2288, 3, 22, 2.5, 1.15], [2438, -2, 18, 1.9, 1], [2520, 2, 20, 2.2, 1.1], [2676, 0, 20, 2, 1.05]]; // [d, x, radius, how deep, its rim]
const SIDE = (() => { const r = mulberry32(911), l = []; for (let d = 1420; d < 3720; d += 17) for (const s of [-1, 1]) { const rad = 4 + 9 * r() * r(), x = s * (15 + rad + 26 * r()); if (d > 2850 && d < 3550) continue; l.push([d + 10 * r(), x, rad, 0.1 * rad, 0.05 * rad]); } return l; })();
const dimple = (c, d, x) => { const [cd, cx, r, dep, rim] = c; if (Math.abs(d - cd) > 2 * r) return 0; const u = Math.hypot(d - cd, x - cx) / r; return u >= 1 ? rim * Math.exp(-(((u - 1) / 0.36) ** 2)) : lerp(-dep, rim, ss(u) ** 1.4); };
export const craterY = (d, x) => { let y = 0; for (const c of CRATERS) y += dimple(c, d, x); for (const c of SIDE) y += dimple(c, d, x); return y; };
const camp = d => { let c = 0; for (const a of AT) c = Math.max(c, span(d, a - 26, 12, a + 44, 26)); return c; };
export const DUST = [[1524, 1564], [1622, 1676], [1738, 1786], [1880, 1932], [1996, 2036], [2100, 2148], [2208, 2256], [2388, 2412], [2464, 2494], [2618, 2648], [2704, 2752]]; // deep dust, from .. to
export const dustAt = (d, x) => { let m = 0; for (const [a, b] of DUST) m = Math.max(m, span(d, a, 5, b - 5, 5)); return m * (1 - ss((Math.abs(x) - 13 - 4 * n2(d / 11, x > 0 ? 2 : 6, 83)) / 3)); };
/* the rille: a canyon with rounded sides, a tube of crystals in the middle of it, then the climb and the great leap */
export const inRille = d => span(d, 2862, 44, 3406, 44), TUBE = [3102, 3206], FLOOR = 6.6, CLIMB = [3224, 3390], TUBE_H = 11;
export const rilleY = u => u <= 0 ? 0 : u < 11 ? 0.052 * u * u : u < 19 ? 6.3 + 1.7 * (u - 11) : 19.9 + 0.12 * (u - 19); // over the floor, u m past its edge

// the top of what there is, as it is drawn: where it breaks off it stops (rimAt), it does not go down. heightAt is what the car feels: 30 m down there
export function topAt(d, x) {
  const R = master(), ax = Math.abs(x), H = R.H(d), zm = onMoon(d); let y = H;
  if (zm > 0) {
    const p = worldAt(d, x), X = p.x, Z = p.z, zr = inRille(d), calm = 1 - camp(d), off = ss((ax - 9) / 22);
    let q = H + craterY(d, x) * calm + off * ((n2(X / 38, Z / 38, 84) - 0.42) * 7 + (n2(X / 13, Z / 13, 85) - 0.5) * 1.4) + calm * 0.12 * (n2(X / 2.6, Z / 2.6, 86) - 0.5);
    if (zr > 0) q = lerp(q, H + rilleY(ax - FLOOR) * (0.94 + 0.12 * n2(X / 12, Z / 12, 87)) + ss((ax - 17) / 8) * 2.4 * (n2(X / 9, Z / 9, 88) - 0.5), zr);
    y = lerp(y, q, zm);
  }
  if (onIsles(d) > 0) y += onIsles(d) * 0.16 * (n2(d / 5, x / 5, 89) - 0.5) * ss((ax - 2.4) / 2) * (1 - camp(d));
  if (Math.abs(d - BOW[0]) < BOW[1] / 2) y += bowY(d, x) * (1 - ss((ax - BOW_W) / 0.5));
  if (zm > 0.5) { const m = gapMask(d, x); if (m > 0) y -= VOID * m; } // (the moon's canyon has walls and a floor)
  return y;
}
export function heightAt(d, x) { const y = topAt(d, x); if (onMoon(d) > 0.5) return y; const hole = Math.max(ss((Math.abs(x) - edge(d) - 0.8) / 1.0), gapMask(d, x)); /* (the ground is felt in strips a metre or two wide: it must hold as far as it is drawn) */ return hole > 0 ? y - VOID * hole : y; }
// how far inside the edge of what there is one stands, in m (under 0: out over nothing), up to 4
export function rimAt(d, x) { if (onMoon(d) > 0.5) return 4; const ax = Math.abs(x); let r = edge(d) - ax; for (const [g, w, how] of GAPS) { const u = Math.abs(d - g) - w / 2; if (u < 4) r = Math.min(r, how === 'rainbow' ? Math.max(u, BOW_W - ax) : u); } return clamp(r, -4, 4); }
export const solidAt = (d, x) => rimAt(d, x) > 0.3;
// how much of each ground shows (they add to 1): grass, what is built (planks, the star road, steel: by where one is), moon dust, rock
export function groundMix(d, x) {
  const ax = Math.abs(x), e = edge(d), zi = onIsles(d), zm = onMoon(d), zb = inBelt(d), zs = onStar(d), zh = onHarbour(d), rim = ss((ax - e + 1.6) / 1.2), p = worldAt(d, x), n = n2(p.x / 9, p.z / 9, 90), deep = ss(gapMask(d, x) * 3);
  let made = Math.max(zh, zs), rock = 0, dust = 0;
  if (zi > 0) rock = zi * Math.max(rim * (0.5 + n), ss((n - 0.72) / 0.08) * ss((ax - 4) / 2), isleW(d) < 5.2 ? 0.75 : 0);
  if (zm > 0) { const wall = inRille(d) * ss((ax - FLOOR - 4.5) / 3); dust = zm; rock = Math.max(rock * (1 - zm), zm * Math.max(wall, 0.9 * ss((n - 0.70) / 0.08) * ss((ax - 8) / 4), CLIMB[0] < d && d < CLIMB[1] ? 0.72 : 0)); }
  if (zb > 0) { const plate = steelAt(d) * (1 - ss((ax - 4.6) / 0.5)); made = Math.max(made * (1 - zb), zb * plate); rock = Math.max(rock * (1 - zb), zb * ss((n - 0.45) / 0.1)); dust = Math.min(1, dust + zb); }
  rock = Math.max(clamp(rock, 0, 1), deep * (1 - zs)) * (1 - made); dust = clamp(dust, 0, 1) * (1 - rock - made);
  return [Math.max(0, 1 - made - rock - dust), made, dust, rock];
}
// the belt's rocks carry a road of steel plates here and there; all the way to the rocket at the end
export const steelAt = d => Math.max(...[[3796, 3816], [3896, 3944], [4032, 4044], [4166, 4218], [4288, 4304], [4428, 4476], [4526, 4400]].map(([a, b]) => span(d, a, 3, b - 3, 3)));
const bendy = d => Math.abs(master().TH(d + 6) - master().TH(d - 6)) > 0.05;
export function surfaceAt(d, x) {
  const ax = Math.abs(x); if (d < 598) return 'deck'; if (onStar(d) > 0.5) return 'starway'; if (d < 1200) return bendy(d) ? 'turf' : 'sod';
  if (d > EDGE) return steelAt(d) > 0.5 && ax < 4.8 ? 'plate' : 'regolith'; if (d > CLIMB[0] && d < CLIMB[1] && ax < FLOOR + 5) return 'talus';
  const w = groundMix(d, x); return w[3] > 0.6 ? 'rock' : dustAt(d, x) > 0.5 ? 'dust' : 'regolith'; }

/* ---- the things of the sky, the moon and beyond ---- */
let ITEMS = null;
export function items() {
  if (ITEMS) return ITEMS;
  const r = mulberry32(20261228), R = master(), I = { ramps: [], crates: [], cones: [], rocks: [], trees: [], solids: [], coins: [[], [], [], [], []], movers: [], signs: [], pads: [], puffs: [], tows: [], zips: [], vents: [], domes: [], rings: [], loops: [], jets: [], floats: [], mills: [], huts: [], crystals: [], balloons: [], panels: [], masts: [], birds: [] };
  const ramp = (d, x, w, len, h, kind) => I.ramps.push({ d, x, w, len, h, kind }), c = (kind, d, x, o = {}) => I.crates.push({ kind, d, x, n: 1, ...o }), stone = (d, x, s) => I.rocks.push({ d, x, s, k: r(), ry: r() * 6.28 });
  const box = (d, x, hx, hy, hz, kind = 'building', yaw = 0, up = hy, more = {}) => I.solids.push({ d, x, yaw, hx, hy, hz, up, kind, ...more }), post = (d, x, rad, h, kind = 'building', more = {}) => I.solids.push({ d, x, r: rad, h, kind, ...more });
  for (const [g, w, how] of GAPS) if (how === 'leap') ramp(g - w / 2 - 7.7, 0, g > 3700 ? 13 : g > 2000 ? 8 : g > 620 ? (g < 1200 ? 11 : 9) : 7, 7, g < 600 ? 0.9 + 0.1 * (g > 200) + 0.2 * (g > 400) : g < 1200 ? 1.1 : g < 2000 ? 0.7 : g < 3600 ? 1.4 : 1.25, g < 1200 ? 'plank' : 'steel');
  for (const s of [-1, 1]) ramp(80.3, s * 13, 7, 7, 0.9, 'plank'); // (the first gap is as wide as the pier: a launch at any angle finds a ramp)
  /* 21: the harbour. Clouds to bounce on in every gap, the rainbow, baskets and barrels to steer round */
  const puff = (d, x, rad = 4.3, y = -3.2, up = 10.6) => I.puffs.push({ d, x, y, r: rad, up, go: 15 });
  for (const [d, x] of [[97, -5], [97, 3.4], [96, -14], [97, 13], [96, -21.5], [96, 21.5], [178, -4.6], [181, 4.6], [174, 0.4], [250, -4.4], [251, 4.6], [262, 0.2], [520, -4.6], [521, 4.4], [533, 0], [543, -5], [544, 4.8], [773, -4.4], [774, 4.4], [764, 0], [768, -11.4], [768, 11.4], [779, -15.5], [779, 15.5], [1113, 0.4], [1109, -5.4], [1110, 6]]) puff(d, x);
  I.tows.push({ d0: BOW[0] - BOW[1] / 2 + 3, d1: BOW[0] + BOW[1] / 2 - 5, x: 0, w: 2 * BOW_W, v: 25, look: 'rainbow' });
  for (const [d, x, n] of [[40, 5.4, 2], [41.2, 6.8, 1], [70, -4.6, 2], [71.2, -3.2, 1], [116, 3.2, 1], [117.2, 4.6, 2], [136, -3.4, 1], [150, 3.6, 1], [151.2, 5, 1], [204, -3.2, 2], [205.2, -4.8, 1], [222, 3.4, 1], [286, 3.2, 1], [287.2, 4.8, 2], [308, -3.6, 1], [462, 3.4, 1], [463.2, 5, 1], [484, -3.2, 2], [485.2, -4.8, 1], [560, 3.4, 1], [574, -4, 1]]) c('barrel', d, x, { n, look: 'cask' });
  for (const [d, x] of [[52, -5.6], [124, -5.4], [142, 6], [212, 6], [296, -5.8], [318, 5.6], [474, -6], [496, 6], [564, 6]]) c('box', d, x, { n: 2 }); for (const [d, x] of [[60, 7.2], [128, 6.4], [230, -6], [302, 6.2], [470, 6.2], [580, 6]]) c('cart', d, x, { yaw: 0.2 });
  { const holes = GAPS.map(([g, w]) => [g - w / 2 - 3, g + w / 2 + 3]); for (const s of [-1, 1]) for (let d = -34; d < 584; d += 5.2) { const m = d + 2.6; if (holes.some(([a, b]) => m + 2.6 > a && m - 2.6 < b)) continue; const sl = (edge(m + 1) - edge(m - 1)) / 2; box(m, s * (edge(m) - 0.35), 0.07, 0.42, 2.5 / Math.cos(Math.atan(sl)), 'parapet', Math.atan(-s * sl)); } } // the harbour's rails
  // a fence of the same kind on the narrow necks between the islands and round the outside of their bends
  { const R = master(), k = d => (R.TH(d + 5) - R.TH(d - 5)) / 10; for (const s of [-1, 1]) for (let d = 792; d < 1186; d += 5.2) { const m = d + 2.6, e = edge(m); if (GAPS.some(([g, w]) => Math.abs(m - g) < w / 2 + 5.4) || !(e < 9 || k(m) * s > 0.002)) continue; const sl = (edge(m + 1) - edge(m - 1)) / 2; if (Math.abs(sl) > 1) continue; box(m, s * (e - 0.4), 0.07, 0.42, 2.5 / Math.cos(Math.atan(sl)), 'parapet', Math.atan(-s * sl)); } }
  /* 22: the islands. Trees, stones, windmills; streams of wind, warm air, a ship's anchor on its chain; then the star road */
  I.zips = [{ d0: 736, x0: 6.2, d1: 806, x1: 1.6, v: 28, r: 3, rise: 7, look: 'wind' }, { d0: 1074, x0: -5.6, d1: 1142, x1: -1.4, v: 28, r: 3, rise: 6.5, look: 'wind' }];
  I.vents = [[983, -3.8], [983, 3.8], [993, 0], [1002, -3.8], [1002, 3.8], [986, -10.6], [986, 10.6], [998, -10.6], [998, 10.6]].map(([d, x]) => ({ d, x, r: 4.8, top: 7.5 }));
  for (const [d, s] of [[884, 1], [1052, -1]]) I.movers.push({ kind: 'swing', d, x: 0, r: 0.7, trigger: d - 40, path: { swing: true, s, t: 5.4, arm: 11, out: 0.8, hl: 0.6 } });
  I.mills = [[688, -13.6, 1], [836, 10.6, 0.8], [948, -10.4, 0.8], [1168, 13.4, 1]].map(([d, x, s]) => ({ d, x, s })); for (const q of I.mills) post(q.d, q.x, 1.5 * q.s, 7 * q.s);
  for (const [d, x] of [[684, 4.2], [706, -3.6], [828, -3.4], [846, 4.4], [922, 4.2], [940, -3.6], [958, 4.4], [1022, -4], [1088, 4.2], [1144, 4.2], [1160, -3.8]]) stone(d, x, 0.42 + 0.2 * r());
  for (const [d, x, yaw] of [[664, 5, 0.2], [700, 7.4, 1.4], [812, 6.6, 0.4], [930, -6.4, 0.2], [1156, 7, 1.2]]) c('log', d, x, { yaw }); for (const [d, x] of [[676, -4.8], [714, 3.4], [820, 2.8], [854, -2.6], [908, 3.4], [966, -4.4], [1030, 4], [1082, -3], [1150, -7]]) c('bale', d, x, { yaw: 1.2 });
  for (const [d, x] of [[1216, 2.4], [1228, -2.2], [1244, 2.6], [1262, -2.4], [1322, 2.2], [1336, -2.4], [1362, 2.6], [1378, -2.6]]) c('board', d, x, { look: 'star' });
  for (const [a, b, h] of ISLES) for (let d = Math.max(a + 6, 640); d < b - 5; d += 6.5) for (const s of [-1, 1]) { const D = d + 4 * r(), e = edge(D), x = s * (e - 1.6 - 2.6 * r()); if (Math.abs(x) < 7.2 || I.mills.some(q => Math.hypot(q.d - D, q.x - x) < 4.4) || I.zips.some(z => Math.hypot(z.d0 - D, z.x0 - x) < 5) || I.crates.some(q => Math.hypot(q.d - D, q.x - x) < 3)) continue; I.trees.push({ d: D, x, sc: 0.7 + 0.5 * r(), ry: r() * 6.28, k: r() }); }
  I.trees.forEach((q, i) => I.solids.push({ d: q.d, x: q.x, r: 0.2, h: 3, kind: 'tree', snap: 't' + i }));
  /* 23: the craters and the old base */
  const hut = (d, x, rad = 2.6, v = 5.4) => I.domes.push({ d, x, r: rad, v, go: 22 });
  for (const [d, x] of [[1556, 4.4], [1650, -4.6], [1752, 0], [1764, -6.4], [1766, 6.2], [1782, 1.4], [1908, 4.6], [1920, -4.4], [2116, -4.2], [2126, 3.6], [2140, -0.4], [2224, 5], [2236, -4.6], [2244, 0.6], [2398, 0], [2476, -4.4], [2480, 4.4], [2630, 0], [2634, -6.6], [2634, 6.6], [2718, 0.4], [2734, 6], [2736, -6]]) hut(d, x);
  for (const [d, x] of [[1468, 3], [1534, -2.6], [1626, 2.4], [1668, 3], [1736, -3.4], [1872, 2.6], [1890, -3], [2004, 2.8], [2022, -2.6], [2096, -3], [2164, 2.6], [2206, -2.4], [2262, 2.8], [2310, -2.8], [2420, 2.6], [2456, -3], [2502, 2.4], [2544, -2.8], [2656, 2.8], [2696, -3], [2756, 2.6]]) c('rocket', d, x, { look: 'drum' });
  for (const [d, x, yaw] of [[1744, 5, 0.2], [1744.6, 7.5, 0.2], [1796, -4.8, -0.2], [1796.6, -7.3, -0.2], [1802, 5.4, 0], [1802, 7.9, 0], [1884, 6.6, 0.1], [1884, 9.1, 0.1], [2010, -6.4, 0], [2010, -8.9, 0], [2160, -5.2, 0.1], [2160, -7.7, 0.1], [2270, 5.6, 0], [2270, 8.1, 0], [2426, -5.4, 0], [2426, -7.9, 0], [2550, 5.8, -0.1], [2550, 8.3, -0.1]]) c('glass', d, x, { yaw });
  for (const [d, x, n] of [[1456, -5, 2], [1457.2, -6.2, 1], [1520, 5.4, 1], [1612, 5.6, 2], [1684, -5, 1], [1772, -10, 2], [1790, 10, 2], [1860, -5.4, 1], [1930, 7.6, 2], [1990, 5.4, 1], [2040, -6, 2], [2108, 6.4, 2], [2196, -6, 1], [2252, -7, 2], [2316, 6.4, 1], [2412, 5.8, 2], [2490, -6, 1], [2540, 6, 2], [2640, 9.4, 2], [2710, -7, 1], [2770, -5, 2]]) c('box', d, x, { n }); for (const [d, x, yaw] of [[1480, 8.6, 0.6], [1660, 8.4, 0.2], [1868, 8.8, 1], [2046, 8.4, 0.4], [2190, 8.6, 0.8], [2448, 8.4, 0.2], [2660, -8.6, 0.6]]) c('pipe', d, x, { yaw });
  for (const [d, x] of [[1500, -9.6], [1572, 9], [1640, -10], [1720, 10], [1812, -11], [1896, -9.4], [1950, 10], [2030, 11], [2090, -10], [2150, 10], [2280, -11], [2316, 11], [2430, -10], [2530, 11], [2690, -10], [2750, 10.6]]) I.masts.push({ d, x, h: 4.2 }); I.masts.forEach((q, i) => I.solids.push({ d: q.d, x: q.x, r: 0.12, h: q.h, kind: 'mast', snap: 'm' + i }));
  I.houses = [[1745, 27, 1.1], [1772, 33, 0.9], [1758, 40, 0.8], [1700, -30, 0.9], [1722, -36, 1.1], [1815, -34, 1], [1906, 30, 0.8], [2170, -28, 1], [2196, -35, 0.8], [2300, 31, 1.1], [2470, -30, 0.9], [2490, 32, 1]]; I.tunnels = [[0, 1], [0, 2], [3, 4], [7, 8]]; I.cells = [];
  for (const [d, x, s] of I.houses) post(d, x, 4.2 * s, 3.4 * s); for (const [i, j] of I.tunnels) { const [a, b] = [I.houses[i], I.houses[j]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.7); for (let q = 1; q < n; q++) post(lerp(a[0], b[0], q / n), lerp(a[1], b[1], q / n), 1, 1.9); }
  for (const [d0, x0, nx, nd] of [[1860, 24, 3, 5], [1540, -26, 3, 4], [1990, -28, 3, 5], [2230, 25, 3, 4], [2530, -26, 3, 5]]) for (let i = 0; i < nx; i++) for (let j = 0; j < nd; j++) { const q = { d: d0 + j * 4.6, x: x0 + Math.sign(x0) * i * 4.6 }; I.cells.push(q); box(q.d, q.x, 1.8, 0.9, 1.0); } // the base beside the way: houses, tunnels, fields of panels
  I.lander = { d: 1840, x: -19 }; post(1840, -19, 2.6, 4); I.dish = { d: 1776, x: 20 }; post(1776, 20, 1.2, 5);
  /* 24: the rille */
  I.movers.push(...[[2900, 13, 1.2, 8], [2962, -13, 1.3, 8], [3030, 13, 1.3, 9], [3076, -13, 1.4, 9], [3272, 13, 1.3, 6], [3342, -13, 1.4, 6]].map(([d, x, rad, dd]) => ({ kind: 'boulder', d, x, r: rad, trigger: Math.max(AT[3] + 4, d - 112), path: { dd, dx: -2 * x, t: 3 } }) /* (set off far enough ahead that it has crossed before a fast car is there: it rolls over the way in sight, not into the car) */));
  I.tows.push({ d0: 3234, d1: 3292, x: -4.2, w: 3, v: 24, look: 'rail' }, { d0: 3314, d1: 3374, x: 4.2, w: 3, v: 24, look: 'rail' });
  for (const [d, x] of [[3402, 0], [3416, 0], [3430, 0], [3444, 0]]) { I.rings.push({ d, x, up: 1.2, r: 8, dv: 5, look: 'coil' }); for (const s of [-1, 1]) post(d, s * 8.6, 0.4, 4); } // (as wide as the floor)
  for (const [d, x] of [[3110, 12.6], [3120, -12.9], [3131, 13], [3143, -12.6], [3156, 12.8], [3167, -13], [3180, 12.6], [3192, -12.9]]) { I.crystals.push({ d, x, h: 2.6 + 1.6 * r(), k: r() }); post(d, x, 0.7, 2.6, 'cliff'); }
  { const q = mulberry32(2407); I.clusters = []; const put = (d, x, h) => { I.clusters.push({ d, x, h }); post(d, x, 0.4, h * 0.8, 'cliff'); }; for (let i = 0; i < 40; i++) { const d = lerp(TUBE[0] + 1, TUBE[1] - 1, q()), s = q() < 0.5 ? -1 : 1; put(d, s * (14 + 5 * q()), 1.2 + 1.8 * q()); } for (let i = 0; i < 26; i++) { const d = lerp(2875, 3080, q()), s = q() < 0.5 ? -1 : 1; put(d, s * (13.5 + 5.5 * q()), 0.9 + 1.4 * q()); } } // more of them up the walls
  for (const [d, x] of [[2826, 2.6], [2846, -2.8], [2884, 3], [2918, -3], [2940, 3.4], [2984, -2.8], [3004, 3], [3052, -3.2], [3126, 1.8], [3149, -2], [3174, 2.2], [3198, -1.8], [3250, 2.4], [3306, -2.6], [3356, -2.4]]) c('cinder', d, x, { look: 'moon' }); for (const [d, x] of [[2892, -4.6], [2996, 4.8], [3094, 0.6], [3216, 3.4], [3300, 3.8], [3386, -4]]) c('rocket', d, x, { look: 'drum' });
  for (const [d, x, n] of [[2872, 5.2, 2], [2930, 5.4, 1], [3040, 4.4, 1], [3390, 5, 2], [3537, 3.6, 1], [3550, -4.4, 2], [3572, 4, 1], [3600, -3, 2], [3624, 4.6, 1]]) c('box', d, x, { n }); for (const [d, x] of [[3560, 2.6], [3586, -5], [3612, 1.6]]) c('barrel', d, x, { look: 'tank' });
  /* 25: the belt. Meteors, satellites, small planets, one wall of ore (the region's gate) */
  const A = AT[4]; for (const [g, , how] of GAPS) if (how === 'planet') { const big = g > 4100 && g < 4300; I.loops.push({ d: g, x: 0, x1: 0, r: big ? 10.5 : 9, v: 24, out: true, top: 1.3, look: big ? 'ringed' : g < 4100 ? 'blue' : 'red' }); }
  const RAD = [1.5, 1.9, 1.3, 1.7]; [[160, 3], [178, -3.2], [198, 3.2], [226, -3], [296, 3], [318, -3.2], [344, 3], [364, -3], [444, 3.2], [468, -3], [494, 3], [564, -3.2], [588, 3], [612, -3], [708, 3.2], [724, -3], [826, 3], [850, -3.2]].forEach(([k, x], i) => { const rad = RAD[i % 4]; I.movers.push({ kind: 'bomb', d: A + k, x: x * 1.2 + Math.sign(x) * (rad - 1.2), r: rad, trigger: A + k - 52, path: { drop: 40, t: 1.5, dd: 22, dx: Math.sign(x) * 15 } }); });
  for (const [k, s] of [[212, 1], [332, -1], [480, 1], [600, -1], [864, 1]]) for (const x of [15, 27]) I.movers.push({ kind: 'auto', look: 'sat', d: A + k + (x > 20 ? 3 : 0), x: -s * x, trigger: A + k - 58, float: 0.5, path: { ...SIZE.sat, dd: 0, dx: s * 46, t: 6 } });
  { const g = A + 752, e = edge(g); for (let x = -e + 0.7; x < e; x += 1.13) { c('basalt', g, x, { gate: true }); c('basalt', g + 0.05, x, { gate: true, up: 1.05 }); } }
  for (const [k, x] of [[152, -2], [206, 1], [306, -5], [352, 5], [456, -5.2], [506, -2], [574, 5], [624, 2.6], [700, -5], [736, 3], [816, -5], [838, 5], [936, 3.4], [958, -3.4], [982, 3]]) c('box', A + k, x, { n: k % 4 ? 1 : 2 }); for (const [k, x] of [[190, 5], [286, 4.6], [370, 0], [436, 0.6], [556, 1], [690, 1.6], [926, -2.6], [970, 1]]) c('rocket', A + k, x, { look: 'drum' });
  I.rocket = { d: AT[5] + 66, x: -12.6 }; I.gantry = { d: AT[5] + 66, x: -17 }; post(I.rocket.d, I.rocket.x, 1.8, 20, 'castle'); post(I.gantry.d, I.gantry.x, 0.9, 20, 'castle'); // (beside the way: nobody drives into it)
  c('box', A + 50, -4.8, { n: 2 }); c('barrel', A + 63, 4.4, { look: 'tank' });
  for (let d = 1430; d < 3710; d += 4.5) for (const s of [-1, 1]) { if (r() < 0.45 || camp(d) > 0.3 && r() < 0.6) continue; const D = d + 4 * r(), sz = 0.28 + 0.9 * r() ** 3, x = s * (inRille(D) > 0.3 ? 12.6 + 3 * r() : 8.5 + 26 * r() ** 1.5); if (gapMask(D, x) > 0 || Math.abs(D - 3497) < 40 || D > TUBE[0] - 4 && D < TUBE[1] + 4 || I.crates.some(q => Math.hypot(q.d - D, q.x - x) < sz + 1.6) || I.domes.some(q => Math.hypot(q.d - D, q.x - x) < q.r + sz + 1.2) || I.solids.some(q => q.r && Math.hypot(q.d - D, q.x - x) < q.r + sz + 0.8)) continue; stone(D, x, sz); }
  I.rocks.forEach((q, i) => { if (q.s < 0.95) q.snap = 'r' + i; });
  /* coins */
  const line = (k, d0, x0, d1, x1, n) => { for (let i = 0; i < n; i++) { const u = n > 1 ? i / (n - 1) : 0; I.coins[k].push({ d: lerp(d0, d1, u), x: lerp(x0, x1, u), up: 1.0 }); } }, weave = (k, d0, d1, n, a, l, p = 0) => { for (let i = 0; i < n; i++) { const d = lerp(d0, d1, i / (n - 1)); I.coins[k].push({ d, x: a * Math.sin((d - d0) / l + p), up: 1.0 }); } };
  const arc = (k, d0, d1, x, h, n, up = 1.4) => { for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; I.coins[k].push({ d: lerp(d0, d1, u), x, up: up + h * Math.sin(Math.PI * u), over: d0 - 0.5 }); } };
  for (const k of [0, 1, 2, 3, 4]) for (const s of [-1, 1]) line(k, AT[k] + 21, s * 5.6, AT[k] + 44, s * 11.6, 5); // the lines of a launch at an angle
  const over = (k, d, h, n) => { const [g, w] = GAPS.find(q => q[0] === d); arc(k, g - w / 2 + 0.2, g + w / 2 + 5, 0, h, n); };
  over(0, 96, 1.6, 5); over(0, 178, 2, 6); over(0, 254, 2.2, 7); over(0, 530, 3, 8); line(0, 26, 0, 76, 0, 6); weave(0, 110, 160, 7, 1.8, 9); weave(0, 194, 234, 6, 1.8, 8, 1); weave(0, 274, 326, 7, 1.6, 9); line(0, 340, 0, 442, 0, 14); weave(0, 454, 504, 7, 2, 9); line(0, 554, 0, 606, 0, 6);
  over(1, 772, 2.4, 6); over(1, 992, 4, 7); over(1, 1112, 2, 5); over(1, 1292, 1.8, 4); weave(1, 646, 730, 11, 3, 13); weave(1, 800, 864, 8, 2.6, 11); weave(1, 904, 970, 8, 2.6, 11, 1); line(1, 1014, 0, 1060, 0, 5); line(1, 1068, 0, 1092, 0, 3); weave(1, 1132, 1184, 6, 2.4, 11); weave(1, 1200, 1276, 9, 2, 12); weave(1, 1306, 1390, 9, 2, 12);
  for (const [d, x, rad] of CRATERS) { arc(2, d - rad, d + rad, x * 0.5, 2.2, 6, 1.2); arc(2, d + rad, d + rad + 34, x * 0.3, 3, 6, 1.4); } weave(2, 1430, 1470, 5, 2, 10); weave(2, 1738, 1800, 8, 3, 12); weave(2, 1876, 1940, 8, 3, 12); weave(2, 2096, 2150, 6, 3, 12); weave(2, 2208, 2262, 6, 3, 12); over(2, 2350, 5, 8); weave(2, 2386, 2416, 4, 2.6, 12); weave(2, 2462, 2496, 4, 2.6, 12); over(2, 2584, 5.4, 9); weave(2, 2616, 2652, 5, 3, 12); weave(2, 2708, 2786, 9, 3, 12);
  weave(3, 2840, 2930, 10, 3.4, 13); weave(3, 2944, 3090, 15, 3.6, 13, 1); weave(3, 3106, 3204, 11, 2.6, 13); line(3, 3236, -4.2, 3290, -4.2, 6); line(3, 3316, 4.2, 3372, 4.2, 6); line(3, 3404, 0, 3446, 0, 5); over(3, 3497, 6, 12); weave(3, 3540, 3644, 11, 3, 13);
  weave(4, A + 44, A + 98, 6, 2.6, 11); for (const [g, h, n] of [[3788, 4, 7], [4064, 4.6, 8], [4324, 4.8, 8], [4556, 3.4, 6]]) over(4, g, h, n); weave(4, A + 152, A + 244, 10, 3, 12); weave(4, A + 278, A + 372, 10, 3, 12, 1); weave(4, A + 432, A + 514, 9, 3, 12); weave(4, A + 552, A + 632, 9, 3, 12, 1); weave(4, A + 694, A + 742, 5, 2.4, 10); weave(4, A + 758, A + 776, 3, 1, 9); weave(4, A + 808, A + 870, 7, 3, 12); line(4, A + 918, 0, AT[5] - 8, 0, 9);
  for (const l of I.coins) for (let i = l.length - 1; i >= 0; i--) { const q = l[i]; if (q.over === undefined && (I.crates.some(o => !o.gate && Math.hypot(o.d - q.d, o.x - q.x) < 1.2) || I.rocks.some(o => Math.hypot(o.d - q.d, o.x - q.x) < o.s + 0.9) || I.solids.some(o => o.r && Math.hypot(o.d - q.d, o.x - q.x) < o.r + 0.9))) l.splice(i, 1); } // (none inside a thing)
  return ITEMS = I;
}
export const SIZE = { sat: { hl: 1.1, hw: 1.1, h: 1.5 } }; // a satellite's body

/* ---- a stage as the game knows it ---- */
export const sliceRoad = (a, len) => slice(master(), heightAt, a, len), frameOf = a => frameAt(master(), heightAt, a);
const KEYS = ['nitro', 'handle', 'tire', 'engine', 'body'], PLACE = ['skybridge', 'skyisles', 'craters', 'rille', 'meteorrun'];
const WEAR = [0.5, 0.4, 0.4, 0.5, 1], HEAVY = [0.03, -0.035, 1.25, 0.88, 0.75];
export function makeLand(n, k) { // k: 0 to 4, which stretch
  return landStage({ AT, REACH, HALF, items, heightAt, surfaceAt, master }, n, k, (a, h0, R) => { const I = items(), G = AT[k + 1], FAR = ['d', 'd0', 'd1', 'trigger'], mine = l => l.filter(o => (o.d ?? o.d0) > a - 20 && (o.d ?? o.d0) < G).map(o => { const q = { ...o }; for (const f of FAR) if (q[f] !== undefined) q[f] -= a; return q; });
    return { place: PLACE[k], car: 'rover', key: KEYS[k], wear: WEAR[k], heavy: HEAVY[k], gateAt: 10, yard: false, noLamp: true, evenEdges: true, look: 0.9, lanes: k === 2 ? [-7, -4.6, -2.2, 0, 2.2, 4.6, 7] : k > 2 ? [-5, -3, -1, 1, 3, 5] : [-3, -1.5, 0, 1.5, 3],
      ...(k === 0 ? {} : k === 1 ? { gravAt: d => gravAt(d + a) } : k < 4 ? { grav: MOON, air: 0.3 } : { grav: BELT, air: 0.9 }), space: k > 1,
      ravines: GAPS.filter(([g]) => g > a && g < G).map(([g, w, how]) => ({ d0: g - w / 2 - a, d1: g + w / 2 - a, how })), creeks: null, water: -99,
      puffs: mine(I.puffs), tows: mine(I.tows), zips: mine(I.zips), vents: mine(I.vents), domes: mine(I.domes), rings: mine(I.rings).map(q => ({ ...q, y: R.H(q.d) + q.up })), loops: mine(I.loops),
      // what one has fallen into: nothing at all (foot: where its wheels would stand)
      fallen: (d, x, y, foot = y - 0.7) => { const D = d + a; return foot < R.H(d) - 7 && (D < RIM + 8 || D > EDGE - 14 || gapMask(D, x) > 0.5) ? 'sky' : null; } }; });
}

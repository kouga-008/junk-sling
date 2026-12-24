// The night city: stages 16 to 20, ONE connected land like land.js, snow.js and volcano.js, and the first that people built:
//   the end of the unfinished highway, high over the roofs (0) --gaps to leap, a loop, lanes that are missing, a leap down to the lower deck, slabs swinging
//   from cranes--> the hill (AT[1]) --round the blocks of downtown, traffic crossing, a boulevard the wrong way, down under the station--> the arcade (AT[2])
//   --fireworks, a bowling hall, glass, right through a department store, moving stairs and off the gallery--> the old town (AT[3]) --rain, cobbles, canals, trams,
//   a bridge that opens, a street of steps, a square under water--> the great avenue (AT[4]) --uphill behind buses, through rings of light, down to the river and
//   over its bridge, fountains--> the radio tower (AT[5])
// Everything is in the land's own road coordinates (d along the way, x to its right). Pure data and maths, as land.js.
import { makeRoad, mulberry32 } from './places.js';
import { clamp, lerp, ss, bump, n2, span, levelOf, sliceRoad as slice, frameAt, landStage } from './landbase.js';
export { ss, n2 };
export const AT = [0, 700, 1400, 2120, 2880, 3780]; // each stage's camp, and the last stage's goal
export const REACH = 62, HALF = 3.6, DROP = 14; // DROP: how high the highway stands over the streets
export const EDGE = 2010; // where the arcade's gallery ends in the air, a storey over the floor beyond
let M = null;
export function master() {
  if (M) return M;
  return M = makeRoad([{ len: 86, turn: 0, grade: 0 }, { len: 86, turn: 0, grade: -0.055 }, { len: 38, turn: 0.26, grade: -0.06 }, { len: 46, turn: 0, grade: -0.055 }, { len: 44, turn: -0.42, grade: -0.05 }, { len: 88, turn: 0, grade: -0.05 }, { len: 38, turn: 0.26, grade: -0.055 }, // -60..366: the highway
    { len: 150, turn: 0, grade: -0.055 }, { len: 16, turn: 0, grade: 0 }, { len: 34, turn: 0, grade: -0.22 }, { len: 40, turn: 0, grade: -0.05 }, { len: 60, turn: 0, grade: -0.055 }, { len: 60, turn: 0, grade: -0.01 }, // 366..726: lanes that are missing, the leap down to the lower deck, the highway's end
    { len: 54, turn: 0, grade: -0.1 }, { len: 60, turn: 0.42, grade: -0.07 }, { len: 52, turn: 0, grade: -0.065 }, { len: 62, turn: -0.44, grade: -0.075 }, { len: 52, turn: 0, grade: -0.065 }, { len: 60, turn: -0.4, grade: -0.075 }, // 726..1066: downtown
    { len: 65, turn: 0.32, grade: -0.075 }, { len: 65, turn: -0.32, grade: -0.075 }, { len: 10, turn: 0, grade: -0.075 }, { len: 36, turn: 0, grade: -0.14 }, { len: 44, turn: 0, grade: 0 }, { len: 40, turn: 0, grade: 0.11 }, { len: 54, turn: 0, grade: -0.035 }, // 1066..1380: the boulevard the wrong way, down under the station and up again
    { len: 60, turn: 0, grade: -0.02 }, { len: 60, turn: 0.22, grade: -0.055 }, { len: 60, turn: 0, grade: -0.055 }, { len: 60, turn: 0.24, grade: -0.055 }, { len: 150, turn: 0, grade: -0.045 }, { len: 140, turn: 0, grade: -0.045 }, // 1380..1910: the arcade, its bowling hall, the store
    { len: 14, turn: 0, grade: -0.02 }, { len: 50, turn: 0, grade: 0.125 }, { len: 36, turn: 0, grade: 0.015 }, { len: 40, turn: 0, grade: -0.11 }, { len: 50, turn: 0.35, grade: -0.04 }, // 1910..2100: moving stairs up to the gallery, over its edge
    { len: 54, turn: 0, grade: -0.01 }, { len: 36, turn: 0.04, grade: -0.05 }, { len: 40, turn: 0, grade: 0 }, { len: 34, turn: 0, grade: -0.15 }, { len: 52, turn: -0.32, grade: -0.04 }, { len: 48, turn: 0, grade: -0.01 }, { len: 46, turn: 0, grade: 0 }, { len: 52, turn: 0.4, grade: -0.05 }, // 2100..2462: the old town
    { len: 10, turn: 0, grade: -0.01 }, { len: 32, turn: 0, grade: -0.2 }, { len: 16, turn: 0, grade: -0.01 }, { len: 32, turn: 0, grade: -0.2 }, { len: 14, turn: 0, grade: -0.01 }, { len: 32, turn: 0, grade: -0.2 }, { len: 14, turn: 0, grade: -0.01 }, { len: 34, turn: 0, grade: -0.15 }, // 2462..2646: the hundred steps
    { len: 130, turn: 0, grade: 0 }, { len: 44, turn: 0, grade: 0 }, { len: 46, turn: -0.2, grade: -0.02 }, // 2646..2866: the lower town under water
    { len: 50, turn: 0, grade: 0 }, { len: 90, turn: 0.16, grade: 0.07 }, { len: 90, turn: -0.26, grade: 0.1 }, { len: 100, turn: 0.26, grade: 0.1 }, // 2866..3196: the avenue
    { len: 24, turn: 0, grade: 0.01 }, { len: 84, turn: 0, grade: -0.115 }, { len: 90, turn: 0, grade: 0.012 }, { len: 60, turn: 0, grade: -0.012 }, { len: 82, turn: 0, grade: 0 }, // 3196..3536: down to the river, over the bridge, the square of fountains
    { len: 90, turn: -0.2, grade: 0.14 }, { len: 90, turn: 0.06, grade: 0.13 }, { len: 210, turn: 0, grade: 0 }], [{ d: EDGE, drop: 4.4 }]); // 3536..: on up the avenue, and the square under the tower
}
const PT = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
export const worldAt = (d, x) => master().point(d, x, 0, PT); // (shared object: read it at once)
export const levelAt = levelOf(master, -3500);

/* ---- where one is: 0..1 ---- */
const JOIN = 726; // where the highway comes to the hill
export const onHigh = d => 1 - ss((d - JOIN + 6) / 6), inDowntown = d => span(d, JOIN, 10, 1384, 20), inArcade = d => span(d, 1384, 20, 2106, 16), inOld = d => span(d, 2106, 16, 2866, 18), onAvenue = d => ss((d - 2866) / 18);
export const ROOFED = [1486, 2086], STORE = [1800, 1876], STAIRS = [[2231, 2263], [2473, 2503], [2521, 2551], [2567, 2597], [2613, 2645]]; // the arcade's glass roof; the department store; flights of broad steps
export const HALL = [1632, 1758], ESC = [1922, 1976], PINS = [[1660, -4.2], [1688, 6.6], [1722, -4.8], [1744, 2.4]]; // the bowling hall and its pins; the moving stairs

/* ---- the highway: how far to the edge, where the road ends in the air ---- */
export const edge = d => 10 + 14 * Math.max(1 - ss((d - 56) / 28), ss((d - 664) / 26)); // (broad at the camps: room for a launch at an angle)
export const GAPS = [[90, 12], [172, 15], [303, 18], [549, 34], [638, 22]]; // [d, width] (the wide one goes down to the lower deck)
export const STRIP = [-7.4, 1.7]; // what is left of the way down beside the wide one: its middle, half its width
export const HOLES = [[392, 414, -12, 0.8], [452, 474, -0.8, 12]]; // lanes that are missing: [from, to, x from, x to]
const holeMask = (d, x) => { let m = 0; for (const [a, b, x0, x1] of HOLES) if (d > a - 1 && d < b + 1) m = Math.max(m, Math.min(ss((d - a + 0.4) / 0.8), ss((b + 0.4 - d) / 0.8), ss((x - x0 + 0.4) / 0.8), ss((x1 + 0.4 - x) / 0.8))); return m; };
export const gapMask = (d, x) => { if (d > JOIN - 20) return 0; let m = 0; GAPS.forEach(([g, w], i) => { m = Math.max(m, ss((w / 2 + 0.4 - Math.abs(d - g)) / 0.8) * (i === 3 ? ss((Math.abs(x - STRIP[0]) - STRIP[1]) / 0.6) : 1)); }); return Math.max(m, holeMask(d, x)); };

/* ---- the streets: how far from the middle the houses stand; squares at the camps ---- */
// the way under the station: how far the road lies under the street there, and the walls beside it
export const CUT = [1198, 1328], CUTX = 9.35, STATION = [1240, 1290];
export const cutAt = d => d <= CUT[0] || d >= CUT[1] ? 0 : Math.max(0, lerp(master().H(CUT[0]), master().H(CUT[1]), (d - CUT[0]) / (CUT[1] - CUT[0])) - master().H(d));
// the lower town, where the water stands in the street: a way of planks winds over it
export const FLOOD = [2654, 2770], walkX = d => d < FLOOD[0] || d > FLOOD[1] ? 0 : 3 * Math.sin(2 * Math.PI * (d - FLOOD[0]) / (FLOOD[1] - FLOOD[0]));
export const inFlood = d => span(d, FLOOD[0], 3, FLOOD[1] - 3, 3), walkMask = (d, x) => inFlood(d) * ss((3.2 - Math.abs(x - walkX(d))) / 0.5);
// the river and the bridge the avenue goes over it on (its deck's half width)
export const BRIDGE = [3334, 3454], DECK = 11.2; export const inRiver = d => span(d, BRIDGE[0], 3, BRIDGE[1] - 3, 3), riverY = () => master().H(3394) - 9;
export const FOUNTAINS = [[3468, 0], [3474, -6], [3474, 6], [3522, 0], [3527, -6], [3527, 6]]; // the dancing fountains [d, x]
const SQUARES = [[700, 26], [1400, 25], [2120, 25], [2880, 27], [3780, 40]]; export const PIAZZA = [2340, 19];
export const front = d => { const base = lerp(lerp(lerp(12.6, 9, ss((d - 1440) / 30)), 9.8, ss((d - 2100) / 20)), 17, ss((d - 2920) / 30)); let f = base; f = Math.max(f, lerp(base, 13.4, span(d, HALL[0] - 8, 12, HALL[1] - 4, 12)), lerp(base, 15, span(d, FLOOD[0] - 10, 14, FLOOD[1] - 6, 12)), lerp(base, 24, span(d, 3462, 18, 3520, 20))); for (const [c, w] of SQUARES) f = Math.max(f, lerp(w, base, Math.max(ss((d - c - 54) / 30), ss((c - 10 - d) / 28)))); return Math.max(f, lerp(base, PIAZZA[1], span(d, PIAZZA[0] - 30, 16, PIAZZA[0] + 12, 16))); };
const kerbAt = d => lerp(lerp(7.4, 99, Math.max(inArcade(d), ss((cutAt(d) - 0.05) / 0.2))), lerp(6.2, 9.8, onAvenue(d)), Math.max(inOld(d), onAvenue(d))); // where the pavement begins (none in the arcade)
export const CROSS = [865, 978, 1351]; // the crossings of downtown
export const crossMask = (d, half = 6.4) => { let m = 0; for (const c of CROSS) m = Math.max(m, ss((half + 0.8 - Math.abs(d - c)) / 1.2)); return m; };

/* ---- the canals of the old town: [d, width]. Stone bridges over the first and the last, the middle one's opens ---- */
export const CANALS = [[2208, 9], [2387, 14], [2832, 9]], SPAN = 5.6; // half a bridge's width
export const canalMask = (d, x) => { let m = 0; CANALS.forEach(([c, w], i) => { const u = Math.abs(d - c); if (u < w / 2 + 1) m = Math.max(m, ss((w / 2 + 0.4 - u) / 0.8) * (i === 1 ? 1 : ss((Math.abs(x) - SPAN) / 0.6))); }); return m; };
export const waterY = i => master().H(CANALS[i][0]) - 1.7;
export const humpAt = d => { let h = 0; for (const i of [0, 2]) { const [c, w] = CANALS[i], u = Math.abs(d - c) / (w / 2 + 8); if (u < 1) h = Math.max(h, 1.5 * (0.5 + 0.5 * Math.cos(Math.PI * u))); } return h; };
export const PUDDLES = [[2156, 2.6, 2.2], [2178, -3, 2.6], [2190, 3.4, 2], [2276, -5.6, 2.6], [2292, 3.4, 2.4], [2312, -6.2, 2.6], [2336, 0.4, 2.6], [2356, -5, 3], [2412, 2.8, 2.4], [2434, -2.4, 2.8], [2454, 3.6, 2.6], [2628, -1.8, 2.4], [2854, 2.4, 2.6], [2866, -3.4, 2.4]].filter(q => q[0] < 2462 || q[0] > 2800); // [d, x, r]
export const puddleAt = (d, x) => { let m = inFlood(d) * (1 - walkMask(d, x)); for (const [c, q, r] of PUDDLES) if (Math.abs(d - c) < r + 1) { const u = Math.hypot((d - c) * 0.8, x - q) + 0.9 * (n2(d / 1.7, x / 1.7, 71) - 0.5); m = Math.max(m, ss((r - u) / 0.5)); } return m; };

export function heightAt(d, x) {
  const R = master(), ax = Math.abs(x), H = R.H(d), zh = onHigh(d);
  let y = H;
  if (zh < 1) { // the streets: pavements a kerb up, steps, a bridge's back, worn cobbles
    let q = H; const k = kerbAt(d), f = front(d); if (k < 90) q += 0.14 * ss((ax - k) / 0.5) * (1 - crossMask(d)) * (1 - ss((ax - f - 3) / 3));
    const old = inOld(d); if (old > 0) { q += old * 0.07 * (n2(d / 1.3, x / 1.3, 72) - 0.5) * (humpAt(d) > 0 ? 0 : 1 - walkMask(d, x)); q += humpAt(d) * (1 - ss((ax - SPAN + 0.1) / 0.8)); q -= 0.05 * puddleAt(d, x); q += 0.24 * walkMask(d, x); }
    const m = canalMask(d, x); if (m > 0) q -= 4.6 * m;
    if (d > CUT[0] && d < CUT[1]) q += cutAt(d) * ss((ax - CUTX) / 0.7); if (ax > DECK) q -= 13 * inRiver(d) * ss((ax - DECK) / 0.8);
    y = lerp(q, y, zh);
  }
  if (zh > 0) y -= zh * DROP * Math.max(ss((ax - edge(d)) / 1.1), gapMask(d, x));
  return y;
}
// how much of each ground shows (they add to 1): asphalt, paving stones, cobbles, bare concrete; the view mixes its photographs by the same shares
export function groundMix(d, x) {
  const ax = Math.abs(x), zh = onHigh(d), old = inOld(d), arc = inArcade(d), k = kerbAt(d), pave = Math.max(ss((ax - k) / 0.3) * (1 - crossMask(d)), arc, ss((cutAt(d) - 0.05) / 0.2) * ss((ax - CUTX - 0.6) / 0.3));
  let conc = zh * Math.max(ss((ax - edge(d) + 0.9) / 0.4), ss(gapMask(d, x) * 3)); if (old > 0) conc = Math.max(conc, ss(canalMask(d, x) * 3) * old);
  const rest = 1 - conc, cob = rest * old, p = (rest - cob) * pave * (1 - zh);
  return [Math.max(0, rest - cob - p), p, cob, conc];
}
const bendy = d => inDowntown(d) > 0.6 && d < 1066 &&  Math.abs(master().TH(d + 6) - master().TH(d - 6)) > 0.04;
export function surfaceAt(d, x) {
  if (d > STORE[0] && d < STORE[1]) return 'polish'; if (inOld(d) > 0.5) return walkMask(d, x) > 0.5 ? 'deck' : puddleAt(d, x) > 0.5 ? 'puddle' : 'cobble'; if (d > HALL[0] && d < HALL[1]) return 'deck'; if (inArcade(d) > 0.5) return 'tiles';
  if (onAvenue(d) > 0.5) return Math.abs(x) > kerbAt(d) ? 'paving' : 'avenue'; if (bendy(d) && Math.abs(x) < front(d) - 0.4) return 'street';
  const w = groundMix(d, x), i = w.indexOf(Math.max(...w)); return i === 1 ? 'paving' : 'asphalt'; }

/* ---- the things of the city ---- */
let ITEMS = null;
export function items() {
  if (ITEMS) return ITEMS;
  const r = mulberry32(20261226), R = master(), I = { ramps: [], tows: [], jets: [], crates: [], cones: [], rocks: [], trees: [], solids: [], coins: [[], [], [], [], []], movers: [], signs: [], pads: [], floats: [], loops: [], rings: [], leaves: [], lamps: [], hydrants: [], cranes: [], girders: [], rails: [], tables: [], birds: [] };
  const ramp = (d, x, w, len, h, kind) => I.ramps.push({ d, x, w, len, h, kind }), c = (kind, d, x, o = {}) => I.crates.push({ kind, d, x, n: 1, ...o }), cone = (d, x) => I.cones.push({ d, x });
  const box = (d, x, hx, hy, hz, kind = 'building', yaw = 0, up = hy, more = {}) => I.solids.push({ d, x, yaw, hx, hy, hz, up, kind, ...more }), post = (d, x, rad, h, kind = 'building', more = {}) => I.solids.push({ d, x, r: rad, h, kind, ...more });
  const auto = (look, d, x, lead, path, more = {}) => I.movers.push({ kind: 'auto', look, d, x, trigger: d - lead, path: { ...SIZE[look], ...path }, ...more });
  /* 16: the highway. A ramp at every gap; beside it a girder, or slabs that swing from a crane; one loop */
  const lay = (i, x) => { const [g, w] = GAPS[i], a = g - w / 2 - 1.3, b = g + w / 2 + 1.3, n = Math.ceil((b - a) / 2.2); I.girders.push({ d0: a, d1: b, x, hw: 1.3 }); for (let j = 0; j < n; j++) { const d = a + (j + 0.5) * (b - a) / n, top = lerp(R.H(a), R.H(b), (d - a) / (b - a)) + 0.05; box(d, x, 1.3, 0.3, (b - a) / n / 2 + 0.05, 'bridge', 0, top - 0.3 - heightAt(d, x)); } };
  const hang = (i, x, n, sway) => { const [g, w] = GAPS[i]; for (let j = 0; j < n; j++) I.floats.push({ d: g - w / 2 + (j + 0.5) * w / n, x, hx: 2.4, hz: w / n / 2 - 0.35, gap: i, wait: 1e9, v: 0, sway: { dx: j % 2 ? -sway : sway, s: 4.4, trigger: g - 70 } }); I.cranes.push({ d: g, x: Math.sign(x) * 25, reach: x }); };
  GAPS.forEach(([g, w], i) => ramp(g - w / 2 - 7.7, i === 3 ? 0.6 : 0, 7, 7, [0.8, 0.92, 1.04, 1.1, 1.16][i], i % 2 ? 'carrier' : 'steel'));
  ramp(HOLES[0][0] - 7.7, -4.4, 5, 7, 1.1, 'steel'); ramp(HOLES[1][0] - 7.7, 4.4, 5, 7, 1.1, 'steel'); // (over a lane that is missing, for who does not turn aside)
  lay(0, -6.6); lay(0, 6.6); lay(1, -6.6); hang(1, 6.4, 1, 1.8); lay(2, 6.2); hang(2, -6.4, 2, 2); lay(4, -6.6); hang(4, 6.4, 2, 2.2);
  I.loops.push({ d: 262, x: 2.2, x1: 6.2, r: 6.2, v: 21 });
  for (const [d, x, n] of [[38, -4.4, 1], [39.2, -5.6, 2], [60, 3.2, 1], [61.2, 4.4, 1], [112, 2.4, 1], [113, 3.6, 2], [134, -2.8, 1], [135.2, -4, 1], [150, 2.6, 1], [196, -3, 1], [197.2, -4.4, 2], [214, 3.2, 1], [236, -1.8, 1], [237, -3.2, 1], [326, 3, 1], [327.2, 4.4, 1], [344, -3.4, 2], [358, 1.6, 1], [374, -2.6, 1], [375, -4, 1], [430, 4.6, 1], [431.2, 5.8, 2], [488, -3, 1], [489.2, -4.4, 1], [506, 3.4, 1], [592, 2.8, 1], [593.2, 4.2, 2], [612, -3.4, 1], [664, -4, 1], [665, -5.4, 1], [678, 4, 2]]) c('barrel', d, x, { n });
  for (const [d, x] of [[122, -4.6], [206, 5], [352, 5.4], [500, 6], [600, -5.6], [670, 1.6]]) c('pipe', d, x, { yaw: 0.3 }); for (const [d, x] of [[46, 6], [120, 6.4], [228, 6], [336, -6.4]]) c('box', d, x, { n: 2 });
  for (const [d0, x0, dx] of [[52, -1.2, 0.5], [140, 5.4, -0.4], [204, -0.6, -0.5], [380, 0.2, 0.5], [441, -0.4, -0.5], [574, 6.4, 0.2], [656, 2.4, 0.5]]) for (let j = 0; j < 5; j++) cone(d0 + 2.4 * j, x0 + dx * j);
  { const open = [[116, 132, 1], [204, 218, -1], [330, 344, 1]]; for (const s of [-1, 1]) for (let d = -34; d < 718; d += 6.2) { const m = d + 3; if (GAPS.some(([g, w]) => Math.abs(m - g) < w / 2 + 4.4) || HOLES.some(([a, b, x0]) => m > a - 4.4 && m < b + 4.4 && (x0 < -5 ? s < 0 : s > 0)) || open.some(([a, b, q]) => q === s && m > a && m < b)) continue; const sl = (edge(m + 1) - edge(m - 1)) / 2; box(m, s * (edge(m) - 0.3), 0.16, 0.45, 3 / Math.cos(Math.atan(sl)), 'parapet', Math.atan(-s * sl)); } }
  for (const [d, x, hx, hz, h] of [[-26, 34, 7, 7, 30], [18, -36, 7, 8, 38], [64, 32, 6, 7, 34], [104, -24, 6, 7, 28], [128, 24, 6, 6, 40], [160, -26, 7, 7, 36], [196, 26, 6, 7, 30], [232, -23, 6, 6, 42], [270, 25, 7, 7, 33], [290, -27, 6, 8, 37], [338, 25, 6, 6, 44], [352, -24, 6, 7, 31], [382, 27, 7, 7, 36], [404, -26, 7, 7, 34], [430, 25, 6, 7, 41], [450, -25, 6, 6, 29], [474, 27, 7, 7, 33], [498, -24, 6, 7, 40], [520, 25, 6, 6, 32], [576, 26, 6, 7, 38], [592, -26, 6, 7, 30], [612, 25, 7, 6, 34], [624, -25, 6, 6, 39], [668, 38, 7, 7, 36], [684, -38, 7, 7, 42], [654, -33, 5, 5, 30]]) box(d, x, hx, h / 2, hz, 'building', 0, h / 2, { house: 'tower', seed: r() });
  /* the houses: a closed front down both sides, open at the crossings and the canals; the further into a bend, the more they fan */
  const cuts = [...CROSS.map(q => [q - 9.6, q + 9.6]), ...CANALS.map(([q, w]) => [q - w / 2 - 4.6, q + w / 2 + 4.6]), [BRIDGE[0] - 14, BRIDGE[1] + 14]].sort((a, b) => a[0] - b[0]), style = d => d < 1392 ? 'tower' : d < 2112 ? 'shop' : d < 2872 ? 'old' : 'grand';
  const TALL = { tower: [20, 26], shop: [9, 5], old: [8.5, 5], grand: [19, 9] };
  { let from = 734; for (const [a, b] of [...cuts, [3762, 3762]]) { for (const s of [-1, 1]) { for (let at = from, w; at < a - 0.01; at += w) { w = Math.min(a - at, Math.abs(front(at + 9) - front(at)) > 2 ? 5 : 8.5 + 4 * r()); if (a - at - w < 4) w = a - at; const d = at + w / 2, f = front(d), sl = (front(d + 2) - front(d - 2)) / 4, yaw = Math.atan(-s * sl), k = R.at(R.k, d), fan = 1 + k * s * f, st = style(d), [h0, h1] = TALL[st], h = h0 + h1 * r(), hx = 5.5; // (k: how fast the way turns; its outer side is longer)
    const hz = w / 2 * Math.max(0.35, fan) / Math.cos(yaw) + 0.25; let sag = fan > 1 ? 0 : Math.abs(k) * hz * hz / 2; for (let u = -1; u <= 1; u += 0.25) sag = Math.max(sag, front(d + u * w / 2) - f - sl * u * w / 2); // (never over the pavement)
      box(d + s * hx * Math.sin(yaw), s * (f + sag + 0.1 + hx * Math.cos(yaw)), hx, h / 2 + 2, hz, 'building', yaw, h / 2 - 2, { house: st, seed: r(), top: h, store: d > STORE[0] - 4 && d < STORE[1] + 4 }); } } from = b; } }
  for (const q of CROSS) for (const s of [-1, 1]) box(q, s * 52, 5, 14, 13, 'building', 0, 14, { house: 'tower', seed: r(), top: 28 }); // the far ends of the side streets
  /* 17: downtown. Traffic both ways over the crossings, two cars each way with room between; taxis on ahead; hydrants on the pavements */
  for (const [d, x, dd, t, lead, pull] of [[1112, 2.8, -46, 3.5, 92, 3.2], [1117, 6.1, -46, 3.6, 92, 0.7], [1152, -2.8, -40, 3.1, 92, -3.2], [1157, -6.1, -40, 3.2, 92, -0.7], [1192, 2.8, -38, 3, 92, 3.2], [1197, 6.1, -38, 3.1, 92, 0.7]]) auto(d % 4 ? 'taxi' : 'car', d, x, lead, { dd, dx: 0, t, pull }, { lights: true }); // the boulevard, the wrong way: always one side of it is free
  for (const [d, x, dd, t] of [[1236, -5.7, 46, 3.8], [1262, 5.7, 46, 3.8]]) auto('taxi', d, x, 44, { dd, dx: 0, t }); // under the station
  for (let d = 1246; d < 1288; d += 9) post(d, 0, 0.42, 9, 'pillar'); // the row of pillars down its middle
  for (let d = CUT[0] + 4.1; d < CUT[1] - 2; d += 4.2) for (const s of [-1, 1]) box(d, s * 9.1, 0.16, Math.min(0.9, (cutAt(d) + 1.3) / 2), 2.12, 'quay'); // its walls, no higher than they are drawn with the railing on them: a car slides along them
  const LOOKS = ['car', 'taxi', 'van', 'car', 'taxi', 'car']; let nth = 0; const way = () => LOOKS[nth++ % LOOKS.length];
  CROSS.forEach((q, i) => { for (const s of [-1, 1]) for (const x of i ? [21, 35.5] : [21]) auto(way(), q + 3.1 * s, -s * x, 56, { dd: 0, dx: s * 64, t: 6.8 - 0.3 * i }); });
  for (const [d, x, dd, t] of [[800, 3, 44, 4.2], [944, -3.4, 48, 4.4], [1022, 3, 48, 4.2]]) auto('taxi', d, x, 48, { dd, dx: 0, t });
  for (const [d, x] of [[735, -2.6], [736.2, -4], [772, -3.2], [836, 3.6], [888, -3.6], [944, 3.4], [1002, -3.4], [1062, 3.6], [1078, -5.2], [1130, 5.6], [1168, 5.4], [1222, 5], [1300, -6.8], [1301.2, -7.6]]) c('barrel', d, x); c('box', 1372, -3.6); for (const [d, x, yaw] of [[788, 6, 0.05], [846, -6.1, 0], [902, 6.2, 0], [954, -6.2, 0], [1016, -6.2, 0.05], [1052, 6.2, 0], [1366, 6.2, 0]]) c('wreck', d, x, { yaw }); // (parked cars)
  for (const [d, x] of [[764, 8.8], [796, -8.8], [828, 8.8], [844, 8.8], [886, 8.8], [896, -8.8], [926, 8.8], [958, 8.8], [998, -8.8], [1012, 8.8], [1040, -8.8], [1084, 8.8], [1120, -8.8], [1156, 8.8], [1184, -8.8], [1366, 8.8], [1376, -8.8]]) I.hydrants.push({ d, x });
  for (const [d, x] of [[760, -9.4], [814, 9.6], [818, 9.8], [852, -9.4], [884, -9.4], [916, 9.6], [938, -9.6], [964, -9.4], [1004, 9.6], [1028, 9.6], [1056, -9.6], [1338, 9.4]]) c('bin', d, x); for (const [d0, x0] of [[758, 1.4], [966, 1.2], [1336, -1.4]]) for (let j = 0; j < 4; j++) cone(d0 + 2.6 * j, x0 + 0.5 * j);
  ramp(776, -0.6, 5, 6, 1.1, 'steel'); ramp(932, 0, 5, 6, 1.1, 'steel'); ramp(1046, -1, 5, 6, 1.2, 'carrier');
  /* 18: the arcade. Stalls and signs to steer round, crates of fireworks, the department store with its glass front, a shutter behind it */
  for (const [d, x] of [[1462, -3], [1496, 3.4], [1530, -2.6], [1531.6, -4], [1574, 2.8], [1604, -3.2], [1770, -3], [1784, 3], [1896, -2.6], [1936, -8.4], [2060, 2.8], [2061.6, 4.2]]) c('rocket', d, x);
  for (const [d, x, yaw] of [[1450, 5.6, 0.1], [1478, -5.6, 0], [1508, 5.8, -0.1], [1544, 5.6, 0], [1562, -5.6, 0.1], [1592, 5.8, 0], [1764, -5.8, 0], [1908, 5.6, 0], [2078, -5.6, 0.1]]) c('cart', d, x, { yaw });
  for (const [d, x] of [[1444, 2], [1470, 1.6], [1486, -2], [1516, 0.8], [1522, 3.6], [1552, -1], [1568, 0.6], [1584, -2.6], [1598, 1.4], [1614, 3.4], [1630, -5.8], [1637, 5.8], [1778, -1.4], [1890, 5.8], [1902, 0.6], [2070, -1.6], [2090, 2]]) c('board', d, x); for (const [d, x] of [[1456, -6.6], [1502, -6.8], [1538, 7], [1558, 7], [1580, -7], [1610, 7], [1792, -7], [2054, -7], [2084, 7]]) c('vend', d, x, { yaw: x > 0 ? Math.PI / 2 : -Math.PI / 2 });
  // the bowling hall: ten pins stand at the end of each lane (there is always one free beside them), and the balls come rolling back
  for (const [d, x] of PINS) for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) c('barrel', d + i * 1.05, x + (j - i / 2) * 1.2, { look: 'pin' });
  for (const [d, x, dx] of [[1700, 4.2, -0.6], [1716, -4.4, 0.8], [1742, -2.4, 0.9], [1756, 5.6, -0.6]]) auto('ball', d, x, 74, { dd: -46, dx, t: 3.9 });
  // the moving stairs: whoever the shutter has slowed is carried up them
  for (const x of [-3.7, 3.7]) I.tows.push({ d0: ESC[0], d1: ESC[1], x, w: 5.4, v: 33 });
  for (const [d, x, yaw] of [[1986, 6.2, 0], [2002, -6.4, 0.1]]) c('cart', d, x, { yaw }); for (const [d, x] of [[1990, -2.6], [1998, 2.8], [2046, 3], [2052, -2]]) c('board', d, x);
  for (const x of [-7.4, -4.9, -2.4, 6.6]) c('glass', STORE[0], x); for (const [d, x, yaw] of [[1818, -2.4, 0], [1818, -4.9, 0], [1836, 2.2, 0], [1836, 4.7, 0], [1854, -3, 0]]) c('glass', d, x, { yaw }); // the front beside the open door, and show cases inside
  for (const d of [1810, 1826, 1842, 1858]) for (const s of [-1, 1]) post(d, s * 6.6, 0.32, 5, 'pillar'); for (const [d, x] of [[1822, 3.8], [1830, -3.6], [1848, 4.4], [1862, -3]]) c('box', d, x, { n: 2 });
  for (let i = -4; i <= 4; i++) c('shutter', STORE[1], i * 1.9, { gate: true }); for (let i = -4; i < 5; i++) c('shutter', STORE[1] + 0.1, i * 1.9, { gate: true, up: 1.25 }); // the one thing there is no way round
  ramp(1508, -2, 5, 6, 1.1, 'plank'); ramp(2074, 0.6, 5, 6, 1.1, 'plank');
  /* 19: the old town. Stone bridges, broad steps, a tram each way, the bridge that opens */
  for (const i of [0, 2]) { const [q, w] = CANALS[i]; for (const s of [-1, 1]) for (let j = -2; j <= 2; j++) { const d = q + j * (w + 8) / 5; box(d, s * (SPAN + 0.12), 0.18, 0.5, (w + 8) / 10 + 0.05, 'parapet', 0, 0.45 + R.H(d) + humpAt(d) - heightAt(d, s * (SPAN + 0.12))); } }
  // walls that open toward who comes: a car a little beside the way is led onto the bridge, not stopped by the end of its parapet (they reach to the houses: no end of theirs to run into either)
  for (const i of [0, 1, 2]) { const [q, w] = CANALS[i], e = i === 1 ? q - w / 2 - 0.6 : q - (w + 8) / 2, x0 = i === 1 ? 6.4 : SPAN + 0.12, lean = i === 2 ? 3.4 : 2.3; const f = front(e - 9) + 0.2, l = (f - x0) * lean, d = e - l / 2; for (const s of [-1, 1]) box(d, s * (x0 + f) / 2, 0.18, 0.5, Math.hypot(l, f - x0) / 2 + 0.1, 'parapet', s * Math.atan(1 / lean), 0.45); }
  { const [q, w] = CANALS[1]; I.leaves.push({ d0: q - w / 2 - 0.4, d1: q + w / 2 + 0.4, x: 0, w: 12.4, a: 0.34, t: 6, trigger: q - 78 }); }
  auto('tram', 2362, 3.3, 84, { dd: -63, dx: 0, t: 7.7 }); auto('tram', 2403, 3.3, 52, { dd: 46, dx: 0, t: 4.8 }); I.rails = [[2268, 2376], [2396, 2458]];
  post(2338, 8.6, 2.6, 1.1, 'fountain'); I.fountain = { d: 2338, x: 8.6 };
  for (const [d, x] of [[2247, 2.8], [2248.2, -1.6], [2296, -1.8], [2297.4, -3.2], [2308, 5.8], [2326, 5.4], [2350, -7], [2351, -8.4], [2428, -1.6], [2429, -3], [2448, -2.8], [2464, 3], [2465.2, 4.4], [2512, -3], [2513, -4.4], [2560, 3.2], [2606, -2.8], [2616, 1.4], [2650, 2.6], [2676, -3.4], [2699, 4.8], [2700, 6.2], [2718, -5.6], [2741, 2.4], [2742.4, 3.6], [2780, -3], [2796, 3.4], [2816, 2.6], [2848, -2.2], [2849.2, -3.6], [2864, 1.4]]) c('barrel', d, x, { look: 'cask' });
  for (const [d, x] of [[2170, 5.2], [2184, -8.8], [2298, -6.8], [2320, 9], [2324, -10], [2346, -12], [2422, -7], [2444, 7], [2510, 6.4], [2558, -6.6], [2604, 6.6], [2668, 9], [2692, -9.4], [2714, 9.4], [2736, -8.6], [2756, 9], [2788, 6.2], [2810, -5.6], [2858, 6.2]]) c('table', d, x); for (const [d, x] of [[2162, -3], [2163.2, -4.4], [2174, 0.6], [2185, 2.4], [2226, -2.6], [2304, -6.4], [2356, -2.6], [2440, 0], [2516, 2.4], [2562, -1.6], [2662, -4], [2728, 4.4], [2764, -3.4], [2804, 0.4], [2856, -0.4]]) c('box', d, x);
  ramp(2284, -2.2, 5, 6, 1, 'plank'); ramp(2436, -3.8, 4.4, 6, 1, 'plank'); ramp(2506, 0, 5, 6, 0.9, 'plank'); ramp(2602, 0.8, 5, 6, 0.9, 'plank');
  /* 20: the avenue. Buses to hang on behind, rings of light, a second loop, the tower's feet */
  const A = AT[4]; for (const [d, x, dd, t] of [[62, 5.4, 134, 5.7], [206, 5.4, 81, 3.5], [470, 5.4, 92, 3.8], [654, 5.4, 112, 4.7], [742, -5.4, 84, 3.5]]) auto('bus', A + d, x, 40, { dd, dx: 0, t, pull: Math.sign(x) * 2.2 }, { draft: true });
  for (const [d, x, up] of [[44, 0, 1.6], [96, -4.6, 1.6], [140, 0, 3], [196, 4.8, 1.6], [250, 0, 1.6], [352, 0, 2.2], [366, 0, 2.9], [380, 0, 2.6], [462, -2.6, 1.6], [500, 2.6, 1.6], [538, -2.6, 1.6], [568, 1.6, 1.6], ...FOUNTAINS.map(([d, x]) => [d - A + 25, x, 4.6]), [666, -3.6, 1.6], [702, 0, 3]]) I.rings.push({ d: A + d, x, up, r: 2.5, dv: up > 4 ? 3 : 3.8 }); for (const [d, x] of FOUNTAINS) I.jets.push({ d, x, r: 1.7, v: 9.8 });
  I.loops.push({ d: A + 276, x: -3, x1: -7, r: 6.6, v: 22 }); ramp(A + 122, -1, 5.4, 6.4, 1.4, 'steel'); ramp(A + 336, 0, 6, 6.4, 1.2, 'steel'); ramp(A + 684, -1, 5.4, 6.4, 1.4, 'steel'); // (clear of the buses' lane)
  for (const [d, x] of [[74, -2.8], [75.2, -4.2], [112, -6.6], [168, 2.2], [182, 2.4], [214, -1.2], [232, -4.4], [233.4, -5.8], [306, 6.4], [328, 4.6], [329, 6], [410, -5], [428, 4.4], [429.2, 5.8], [482, -6.4], [524, -7], [556, -6.6], [646, 3.4], [722, -5.6], [750, 1.8], [784, 1.6], [785.4, 3], [826, 4.6], [862, -4.4], [863, -5.8]]) c('barrel', A + d, x);
  for (const [d, x] of [[88, -8], [238, -8], [318, -8], [302, 8], [400, -8], [712, -8], [778, 8], [840, -8]]) c('wreck', A + d, x); for (const [d0, x0] of [[200, 0], [312, -5], [728, -1.2]]) for (let j = 0; j < 4; j++) cone(A + d0 + 2.6 * j, x0 + 0.4 * j);
  for (let d = BRIDGE[0] + 4; d < BRIDGE[1] - 2; d += 8) for (const s of [-1, 1]) box(d, s * (DECK - 0.25), 0.2, 0.6, 4.02, 'parapet'); // the railings of the great bridge
  for (const d of [BRIDGE[0] - 14, BRIDGE[1] + 14]) for (const s of [-1, 1]) box(d, s * (DECK + 1.1), 0.6, 0.8, 1.3, 'anchor'); // the blocks its cables are made fast to
  I.tower = { d: AT[5] + 13, x: 0, leg: 13 }; for (const u of [0, 26]) for (const s of [-1, 1]) post(AT[5] + u, s * 13, 1.5, 9, 'castle'); // the goal is between its front feet
  // strips of light that push a car on: always beside the straightest way, never in front of a thing
  for (const [d, x] of [[284, 5.4], [420, 3], [506, -1.6], [584, 0.6], [752, 2.4], [830, 1], [896, -2.6], [1000, 2.6], [1076, -3.4], [960, 3], [1140, 3], [1210, 3], [1210, -3], [1291, 3], [1291, -3], [1470, -3.2], [1650, 1.2], [1764, 0.6], [1884, -3.4], [1884, 3.4], [1982, 0], [2264, 0], [2466, 0], [2644, -1.6], [2776, 0]]) I.pads.push({ d, x, w: 2.6, len: 6, dv: d === 1884 ? 10 : d > 710 && d < 1384 ? 9 : 7 });
  // two masts hold each loop, out beside the way: nothing stands in its lanes or in the one that goes past it
  for (const q of I.loops) { const s = q.x1 > q.x ? 1 : -1; for (const e of [-2.2, 2.2]) post(q.d + e, q.x1 + s * 3.4, 0.22, 2 * q.r + 1.4, 'pylon'); }
  // the store's stands along its walls, end to end
  for (let d = STORE[0] + 6; d < STORE[1] - 4; d += 5.5) for (const s of [-1, 1]) box(d, s * (front(d) - 0.55), 0.5, 0.45, 2.75, 'stand');
  /* lamps, trees, hydrants: what gives way when struck */
  const roomy = (d, x, m) => I.ramps.every(q => Math.abs(x - q.x) > q.w / 2 + m || d < q.d - 3 || d > q.d + q.len + 3) && I.crates.every(q => Math.hypot(q.d - d, q.x - x) > m + 1) && I.solids.every(q => q.house || q.kind === 'parapet' || Math.hypot(q.d - d, q.x - x) > (q.r || Math.max(q.hx, q.hz)) + m) && CROSS.every(q => Math.abs(d - q) > 9) && canalMask(d, x) === 0 && gapMask(d, x) === 0 && I.hydrants.every(q => Math.hypot(q.d - d, q.x - x) > m + 0.6);
  for (let d = 22; d < 3766; d += 24) for (const s of [-1, 1]) { const e = d + (s > 0 ? 12 : 0), hi = e < 710; if (hi && s < 0 && e < 60 || e > STORE[0] - 6 && e < STORE[1] + 6 || e > 710 && e < 736) continue; const x = s * (hi ? edge(e) - 1.2 : e < 1384 ? 8.2 : e < 2112 ? front(e) - 1.1 : e < 2872 ? Math.min(7.2, front(e) - 1.4) : 10.6); if (roomy(e, x, 0.8) && CANALS.every(([q, w]) => e < q - w / 2 - 11.5 || e > q + w / 2 + 2) && cutAt(e) < 0.05 && inFlood(e) === 0 && !(e > HALL[0] - 4 && e < HALL[1] + 4) && !(e > ESC[0] - 6 && e < EDGE + 16) && !(e > BRIDGE[0] - 4 && e < BRIDGE[1] + 90) && !STAIRS.some(([a, b]) => e > a - 1 && e < b + 1)) I.lamps.push({ d: e, x, kind: hi ? 'high' : e < 1384 ? 'street' : e < 2112 ? 'lantern' : e < 2872 ? 'old' : 'grand' }); }
  I.lamps.forEach((q, i) => I.solids.push({ d: q.d, x: q.x, r: 0.12, h: 4.4, kind: 'tree', snap: 'l' + i })); I.hydrants.forEach((q, i) => I.solids.push({ d: q.d, x: q.x, r: 0.24, h: 0.95, kind: 'hydrant', snap: 'h' + i }));
  for (let d = 738; d < 3760; d += 12) for (const s of [-1, 1]) { const inn = d > 1390 && d < 2110 || d > 2130 && d < 2866; if (inn && Math.abs(d - PIAZZA[0]) > 22) continue; const x = s * (d > 2870 ? 13.2 : inn ? 15.5 : front(d) - 2.2); if (Math.abs(x) < 9.6 || !roomy(d + 5, x, 1.4) || I.lamps.some(q => Math.hypot(q.d - d - 5, q.x - x) < 2) || d + 5 < 756 || d + 5 > BRIDGE[0] - 16 && d + 5 < BRIDGE[1] + 84 || cutAt(d + 5) > 0.05) continue; I.trees.push({ d: d + 5, x, sc: 0.8 + r() * 0.3, ry: r() * 6.28, k: r() }); }
  I.trees.forEach((q, i) => I.solids.push({ d: q.d, x: q.x, r: 0.18, h: 3.4, kind: 'tree', snap: 't' + i }));
  /* coins */
  const line = (k, d0, x0, d1, x1, n) => { for (let i = 0; i < n; i++) { const u = n > 1 ? i / (n - 1) : 0; I.coins[k].push({ d: lerp(d0, d1, u), x: lerp(x0, x1, u), up: 1.0 }); } }, weave = (k, d0, d1, n, a, l, p = 0) => { for (let i = 0; i < n; i++) { const d = lerp(d0, d1, i / (n - 1)); I.coins[k].push({ d, x: a * Math.sin((d - d0) / l + p), up: 1.0 }); } };
  const arc = (k, d0, d1, x, h, n, up = 1.4) => { for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; I.coins[k].push({ d: lerp(d0, d1, u), x, up: up + h * Math.sin(Math.PI * u), over: d0 - 0.5 }); } };
  for (const k of [0, 1, 2, 3, 4]) for (const s of [-1, 1]) line(k, AT[k] + 21, s * 5.6, AT[k] + 44, s * 11.6, 5); // the lines of a launch at an angle
  GAPS.forEach(([g, w], i) => { arc(0, g - w / 2 + 0.2, g + w / 2 + 6, i === 3 ? 0.6 : 0, i === 3 ? 0.6 : 1.9, i === 3 ? 9 : 7); const side = [[-6.6, 6.6], [-6.6], [6.2], [], [-6.6]][i]; for (const x of side) arc(0, g - w / 2, g + w / 2, x, 0.01, 4, 1.0); }); line(0, 26, 0, 70, 0, 6); weave(0, 104, 154, 7, 1.4, 8); weave(0, 186, 246, 8, 1.6, 9, 1); line(0, 316, 0, 356, 0, 5); line(0, 656, 0, 690, 0, 5); line(0, 250, 2.2, 257, 2.2, 2);
  line(0, 372, 0, 388, 5, 4); line(0, 393, 5.6, 415, 5.6, 5); line(0, 422, 4, 446, -4.6, 5); line(0, 453, -5.6, 475, -5.6, 5); line(0, 482, -4, 518, 0.6, 5); weave(0, 584, 616, 5, 2.4, 9);
  line(1, 724, 0, 754, 0, 5); weave(1, 792, 856, 9, 3, 11); weave(1, 874, 924, 7, 3, 10, 2); weave(1, 942, 970, 5, 2.6, 9); weave(1, 986, 1038, 8, 3, 10, 1); line(1, 1364, 0, 1392, 0, 4); arc(1, 783, 796, -0.6, 1.7, 4); arc(1, 939, 952, 0, 1.7, 4); arc(1, 1053, 1066, -1, 1.8, 4);
  line(1, 1072, -1, 1106, -3.4, 5); line(1, 1114, -2, 1146, 3.4, 5); line(1, 1154, 2, 1188, -3.4, 5); weave(1, 1204, 1236, 5, 3.4, 9); for (const s of [-1, 1]) line(1, 1246, s * 3.2, 1284, s * 3.2, 5); line(1, 1294, 2, 1326, 0, 4); arc(1, 1330, 1362, 0, 1.2, 6, 1.8);
  weave(2, 1430, 1500, 9, 3, 12); weave(2, 1520, 1620, 10, 3, 11, 1); line(2, 1642, 0, 1658, 2.6, 3); line(2, 1664, 2.4, 1682, -2.4, 4); line(2, 1694, -1.8, 1712, 2.8, 4); line(2, 1720, 2.8, 1736, -3.2, 4); weave(2, 1766, 1794, 4, 3, 11); line(2, 1804, 3.4, 1870, 0, 9); weave(2, 1886, 1908, 3, 2.6, 10);
  for (const s of [-1, 1]) line(2, 1928, s * 4, 1972, s * 4, 6); weave(2, 1982, 2006, 4, 2, 9); arc(2, EDGE + 1, EDGE + 32, 0, 0.8, 6, 1.2); weave(2, 2050, 2072, 3, 2.6, 10); arc(2, 1515, 1528, -2, 1.7, 4); arc(2, 2081, 2094, 0.6, 1.7, 4); line(2, 2098, 0, 2112, 0, 3);
  weave(3, 2150, 2196, 6, 2.2, 10); arc(3, 2202, 2224, 0, 1.4, 6, 1.6); line(3, 2232, 0, 2264, 0, 5); line(3, 2270, 0, 2281, -2.2, 3); arc(3, 2291, 2306, -2.2, 1.6, 4); line(3, 2312, -1.6, 2332, -2.6, 4); line(3, 2342, 0, 2376, 0, 5); arc(3, 2380, 2408, 0, 3.2, 8, 1.8); weave(3, 2416, 2462, 6, 2.4, 11);
  line(3, 2474, 0, 2502, 0, 4); arc(3, 2513, 2534, 0, 1.6, 5, 1.6); weave(3, 2540, 2596, 6, 2, 10); arc(3, 2609, 2630, 0.8, 1.6, 5, 1.6); line(3, 2634, 0, 2648, 0, 3); for (let d = 2658; d < 2770; d += 8) I.coins[3].push({ d, x: walkX(d), up: 1.0 }); line(3, 2780, 0, 2812, 0, 5); arc(3, 2820, 2844, 0, 1.4, 6, 1.6); line(3, 2852, 0, 2872, 0, 3);
  weave(4, A + 50, A + 118, 9, 3.4, 13); arc(4, A + 129, A + 146, -1, 1.9, 5); weave(4, A + 156, A + 262, 12, 3.6, 13, 1); weave(4, A + 290, A + 330, 6, 3, 12); arc(4, A + 344, A + 392, 0, 1.6, 7, 1.8); line(4, A + 400, 0, A + 450, -2.6, 6); weave(4, A + 462, A + 572, 12, 2.4, 24.2, -Math.PI / 2);
  for (const [d, x] of FOUNTAINS) arc(4, d + 3, d + 40, x, 3.6, 6, 1); weave(4, A + 656, A + 680, 4, 3, 12); arc(4, A + 691, A + 708, -1, 1.9, 5); weave(4, A + 716, A + 810, 11, 3.6, 13); line(4, A + 820, 0, AT[5] - 8, 0, 8);
  for (const l of I.coins) for (let i = l.length - 1; i >= 0; i--) { const q = l[i]; if (q.over === undefined && (I.crates.some(o => !o.gate && Math.hypot(o.d - q.d, o.x - q.x) < 1.2) || I.solids.some(o => o.r && Math.hypot(o.d - q.d, o.x - q.x) < o.r + 0.9))) l.splice(i, 1); } // (none inside a thing)
  return ITEMS = I;
}
// what drives in the streets: half its length and width, its height
export const SIZE = { ball: { hl: 0.95, hw: 0.95, h: 1.9 }, car: { hl: 2.1, hw: 0.88, h: 1.4 }, taxi: { hl: 2.1, hw: 0.88, h: 1.45 }, van: { hl: 2.5, hw: 0.98, h: 2.1 }, bus: { hl: 5.2, hw: 1.25, h: 3.1 }, tram: { hl: 6, hw: 1.2, h: 3.2 } };

/* ---- a stage as the game knows it ---- */
export const sliceRoad = (a, len) => slice(master(), heightAt, a, len), frameOf = a => frameAt(master(), heightAt, a);
const KEYS = ['nitro', 'handle', 'body', 'tire', 'engine'], PLACE = ['overpass', 'downtown', 'arcade', 'oldtown', 'avenue'];
const WEAR = [0.55, 0.3, 1, 0.3, 0.55], HEAVY = [0, 0.02, 0.18, 0.18, 0.4]; // (as volcano.js; downtown it is the bends that cost, places.js street)
export function makeLand(n, k) { // k: 0 to 4, which stretch
  return landStage({ AT, REACH, HALF, items, heightAt, surfaceAt, master }, n, k, (a, h0, R) => { const I = items(), G = AT[k + 1], mine = l => l.filter(o => (o.d ?? o.d0) > a - 20 && (o.d ?? o.d0) < G).map(o => { const q = { ...o }; for (const f of ['d', 'd0', 'd1', 'trigger']) if (q[f] !== undefined) q[f] -= a; if (q.sway) q.sway = { ...q.sway, trigger: q.sway.trigger - a }; return q; });
    const lip = i => { const [g, w] = GAPS[i]; return [g - w / 2 - 1, g + w / 2 + 1]; }, deck = (i, d) => { const [p, q] = lip(i); return lerp(master().H(p), master().H(q), clamp((d - p) / (q - p), 0, 1)); };
    return { place: PLACE[k], car: 'sports', key: KEYS[k], wear: WEAR[k], heavy: HEAVY[k], gateAt: 9, yard: false, noLamp: true, evenEdges: true, look: 0.9, lanes: k === 0 ? [-5.4, -3, -1.5, 0, 1.5, 3, 5.4] : k === 4 ? [-7, -4.6, -2.2, 0, 2.2, 4.6, 7] : k === 1 || k === 2 ? [-5, -3, -1, 1, 3, 5] : [-3, -1.5, 0, 1.5, 3],
      ravines: k === 0 ? GAPS.map(([g, w]) => ({ d0: g - w / 2 - a, d1: g + w / 2 - a })) : [], pools: k === 0 ? HOLES.map(([p, q, x0, x1]) => ({ d: (p + q) / 2, l: (q - p) / 2, x: x0 < -5 ? -5.6 : 5.6, w: 6 })) : [], track: k === 3 ? d => walkX(d + a) : undefined, tows: mine(I.tows), jets: mine(I.jets), pads: mine(I.pads), creeks: null, water: -99, rain: k === 3,
      loops: mine(I.loops), rings: mine(I.rings).map(q => ({ ...q, y: R.H(q.d) + q.up })), leaves: mine(I.leaves), hydrants: mine(I.hydrants),
      floats: mine(I.floats.map(f => ({ ...f, y: deck(f.gap, f.d) - 0.04 - h0, tilt: Math.atan((deck(f.gap, f.d + 1) - deck(f.gap, f.d - 1)) / 2) }))),
      // what one has fallen into: 'sea' a canal, 'street' off the highway, or nothing (foot: where its wheels would stand)
      fallen: (d, x, y, foot = y - 0.7) => { const D = d + a; if (D < JOIN && foot < R.H(d) - 4) return 'street'; for (let i = 0; i < CANALS.length; i++) { const [c, w] = CANALS[i]; if (Math.abs(D - c) < w / 2 && foot < waterY(i) - h0 && canalMask(D, x) > 0.5) return 'sea'; } if (D > BRIDGE[0] && D < BRIDGE[1] && Math.abs(x) > DECK && foot < riverY() - h0) return 'sea'; return null; } }; });
}

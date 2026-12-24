// The snow country: stages 6 to 10, ONE connected land like the wasteland (land.js), but no place plays like one there:
//   fishing village (0) --over a frozen lake, open water in the ice--> the forest's edge (AT[1]) --a bob run carved through the firs-->
//   igloos on the glacier (AT[2]) --crevasses, geysers, a cave of ice, by night--> the lift station (AT[3]) --deep snow, drag lifts, a road
//   between walls of snow--> the pass (AT[4]) --an avalanche behind the car--> the ice castle (AT[5])
// Everything is in the land's own road coordinates (d along the way, x to its right). Pure data and maths, as land.js.
import { makeRoad, mulberry32 } from './places.js';
import { clamp, lerp, ss, bump, n2, span, levelOf, sliceRoad as slice, frameAt, landStage } from './landbase.js';
export { ss, n2 };
export const AT = [0, 420, 940, 1596, 2256, 3056]; // each stage's camp, and the last stage's goal
export const REACH = 62, HALF = 3.6;
let M = null;
export function master() {
  if (M) return M;
  return M = makeRoad([{ len: 72, turn: 0, grade: 0 }, { len: 32, turn: 0, grade: -0.12 }, // -60..12 the village, 12..44 down its shore
    { len: 50, turn: 0.03, grade: 0 }, { len: 60, turn: -0.06, grade: 0 }, { len: 100, turn: -0.05, grade: 0 }, { len: 90, turn: 0.05, grade: 0 }, { len: 54, turn: 0.03, grade: 0 }, { len: 10, turn: 0, grade: 0.05 }, // 44..208 the ice, 398..218 the far shore
    { len: 32, turn: 0, grade: 0 }, // 408..250: the forest's edge
    { len: 26, turn: 0, grade: -0.15 }, { len: 48, turn: 1.05, grade: -0.15 }, { len: 20, turn: 0, grade: -0.14 }, { len: 56, turn: -1.3, grade: -0.15 }, { len: 24, turn: 0, grade: -0.135 }, { len: 52, turn: 1.2, grade: -0.15 }, { len: 20, turn: 0, grade: -0.135 },
    { len: 40, turn: -0.9, grade: -0.16 }, { len: 30, turn: 0, grade: -0.22 }, { len: 10, turn: 0, grade: -0.04 }, { len: 60, turn: 0, grade: -0.31 }, { len: 14, turn: 0, grade: -0.06 }, { len: 36, turn: 0.9, grade: -0.18 }, // 686..876: the ski jump: in-run, table, landing hill
    { len: 46, turn: -0.95, grade: -0.18 }, // 440..542: the bob run
    { len: 42, turn: 0, grade: -0.005 }, // 922..584: the igloos
    { len: 40, turn: 0, grade: -0.06 }, { len: 60, turn: 0.18, grade: -0.035 }, { len: 60, turn: -0.12, grade: -0.025 }, { len: 90, turn: 0.1, grade: -0.02 }, { len: 166, turn: 0, grade: -0.02 }, { len: 70, turn: 0, grade: -0.015 }, { len: 60, turn: -0.2, grade: -0.01 }, { len: 20, turn: 0, grade: -0.015 }, { len: 48, turn: 0.04, grade: -0.01 }, // 964..942: the glacier
    { len: 40, turn: 0, grade: 0 }, // 1578..982: the lift station
    { len: 56, turn: 0, grade: -0.1 }, { len: 44, turn: 0, grade: 0.23 }, { len: 74, turn: -0.07, grade: -0.15 }, { len: 44, turn: 0.03, grade: 0.27 },
    { len: 84, turn: 0.26, grade: -0.21 }, { len: 20, turn: 0, grade: 0 }, { len: 44, turn: -0.08, grade: 0.28 }, { len: 48, turn: -0.16, grade: -0.01 }, { len: 24, turn: 0, grade: -0.05 }, // 1836..2000: the ski run, the third lift, the ridge
    { len: 96, turn: 0.09, grade: -0.15 }, { len: 40, turn: -0.03, grade: 0.3 }, { len: 46, turn: -0.03, grade: -0.12 }, // 1618..1382: the pass road
    { len: 40, turn: 0, grade: 0 }, // 2238..1422: the pass
    { len: 70, turn: 0.18, grade: -0.18 }, { len: 80, turn: -0.3, grade: -0.2 }, { len: 80, turn: 0.26, grade: -0.18 }, { len: 90, turn: -0.2, grade: -0.18 },
    { len: 90, turn: 0.22, grade: -0.18 }, { len: 40, turn: -0.22, grade: -0.16 }, { len: 54, turn: 0, grade: -0.42 }, { len: 56, turn: 0, grade: -0.17 }, // 2598..2782: the buried village, the frozen fall
    { len: 90, turn: 0.18, grade: -0.2 }, { len: 88, turn: -0.12, grade: -0.19 }, // 2278..1920: the avalanche's slope
    { len: 80, turn: 0, grade: -0.01 }, { len: 124, turn: 0, grade: 0 }], []); // 3016..: the castle's forecourt
}
const PT = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
export const worldAt = (d, x) => master().point(d, x, 0, PT); // (shared object: read it at once)
export const levelAt = levelOf(master, -3100);
const PADS = [[0, 24, 26], [420, 18, 28], [940, 22, 34], [1596, 22, 30], [2256, 20, 34], [3056, 34, 30]]; // flat ground at the places
export const calmAt = (d, x) => { let c = 1; for (const [pd, l, w] of PADS) c = Math.min(c, ss(Math.max((Math.abs(d - pd) - l * 0.62) / (l * 0.5), (Math.abs(x) - w * 0.7) / (w * 0.45)))); return c; };

/* ---- the lake: flat ice from shore to shore, ridges where the ice has pushed up, open water ---- */
export const LAKE_D = 124;
export const iceY = () => master().H(LAKE_D), waterY = () => iceY() - 0.3;
export const lakeMask = (d, x) => ss((d - 35 - 5 * n2(x / 13, 3, 60)) / 7) * (1 - ss((d - 392 - 5 * n2(x / 13, 7, 61)) / 8));
export const RIDGES = [[95, 0.16], [131, 0.2], [238, 0.2], [359, 0.24]]; // [d, height]: right across, never in the same line
export const ridgeD = (i, x) => RIDGES[i][0] + 7 * (n2(x / 9, i * 5, 62) - 0.5);
// the channel an ice-breaker has cut right across, up to where the ship lies: [d, half width, the x of her bow]; jumped from the floes she has pushed up
export const CUTTER = [322, 3.4, 21], chanD = x => CUTTER[0] + 1.6 * (n2(x / 9, 4, 78) - n2(0, 4, 78));
export const chanMask = (d, x) => Math.abs(d - CUTTER[0]) > 9 ? 0 : ss((CUTTER[1] + 0.5 - Math.abs(d - chanD(x))) / 0.9) * (1 - ss((x - CUTTER[2]) / 1.5));
// open water right across the middle of the lake: the way goes round it on either side, and then has to come back in to the gap between two more holes; a car on ice answers late
export const POND = [124, 6.2, 15], WAY = 10.5, GAP = 383; // [d, half width, half length]; how far out the way goes round it; where the gap is
export const HOLES = [[POND[0], 0, POND[2], POND[1]], [208, -5.2, 7.5, 5.2], [272, 5.2, 7.5, 5.2], [GAP, 11, 5.5, 5], [GAP - 2, -11, 5.5, 5], // [d, x, half length, half width]
  [232, 27, 6, 5], [250, -28, 5, 6], [94, -29, 5, 5], [116, 31, 6, 5], [152, -30, 5.5, 6], [362, 28, 5, 6]];
const LANE = [[165, 2.6], [208, 2.6], [272, -2.6], [312, 0], [400, 0]]; // past the pond: right of one hole, left of the next, over the channel, to the gap
export const lakeLane = (d, side = 1) => { if (d < POND[0]) return side * WAY * ss((d - 56) / (POND[0] - 60)); let a = [POND[0], side * WAY]; for (const b of LANE) { if (d < b[0]) return lerp(a[1], b[1], ss((d - a[0]) / (b[0] - a[0]))); a = b; } return 0; };
export const holeAt = (d, x) => { let m = 0; for (const [hd, hx, a, b] of HOLES) { if (Math.abs(d - hd) > a + 2 || Math.abs(x - hx) > b + 2) continue; const t = Math.atan2((x - hx) / b, (d - hd) / a), q = Math.hypot((d - hd) / a, (x - hx) / b) / (0.92 + 0.16 * n2(Math.cos(t) * 2 + 9, Math.sin(t) * 2 + 9, hd)); m = Math.max(m, ss((1.12 - q) / 0.24)); } return Math.max(m, chanMask(d, x)); };

/* ---- the bob run: a floor of packed snow between two walls that curl up, higher on the outside of a bend ---- */
export const RUN = [452, 916], SWINGS = [582, 668]; // where it begins and ends; where the logs swing (it is wider there)
export const inRun = d => span(d, RUN[0] - 8, 18, RUN[1] - 8, 16);
const CR = 7, CU = 6.75; // the walls: a curve of this radius, up to CU m out from the floor's edge
export const JUMP = [756, 766, 826]; // the ski jump: its table, and where the hill below it runs out
export const runW = d => 4.4 + 3.4 * Math.max(bump(d, SWINGS[0], 30), bump(d, SWINGS[1], 30)) + 3.6 * span(d, 726, 24, 826, 26);
export const outerAt = (d, s) => clamp(master().KS(d) * s * 45, 0, 1); // 1 on the outside of a bend
function runY(d, x) { // over the floor
  const s = Math.sign(x), u = Math.abs(x) - runW(d), k = 1 + 0.4 * outerAt(d, s); if (u <= 0) return 0;
  if (u < CU) return k * (CR - Math.sqrt(CR * CR - u * u)); const top = k * (CR - Math.sqrt(CR * CR - CU * CU)); return u < CU + 1.1 ? top + 0.25 * ss((u - CU) / 1.1) : lerp(top + 0.25, 1.5, ss((u - CU - 1.1) / 3.4)); }

/* ---- the glacier: crevasses right across, and a cave through a wall of ice ---- */
export const CREVS = [[1014, 22.5, 24], [1092, 18, null], [1240, 26, -23], [1548, 24, 23]]; // [d, width, the x of its snow bridge or null]
export const crevD = (i, x) => CREVS[i][0] + (3.4 * (n2(x / 7, i * 3, 63) - n2(0, i * 3, 63)) + 0.14 * x * (i % 2 ? 1 : -1)) * ss(Math.abs(x) / 8);
export const crevLip = (i, x) => crevD(i, x) - CREVS[i][1] / 2 - 0.7;
// the chasm with a bridge of ice blocks over it: they fall behind the car. [from, to], half the bridge's width, and the pieces that are missing
export const CHASM = [1366, 1438], BRIDGE_X = 5.8, SPANS = [[1366, 1386], [1393.5, 1414], [1422, 1438]];
export const chasmMask = d => ss((d - CHASM[0] + 0.7) / 1.4) * (1 - ss((d - CHASM[1] - 0.7 + 1.4) / 1.4));
export const crevMask = (d, x) => { let m = chasmMask(d + 1.5 * (n2(x / 5, 2, 79) - 0.5) * ss((Math.abs(x) - 5) / 3)); for (let i = 0; i < CREVS.length; i++) { const [rd, w, by] = CREVS[i]; if (Math.abs(d - rd) > w / 2 + 13) continue; m = Math.max(m, ss((w / 2 + 0.7 - Math.abs(d - crevD(i, x))) / 1.4) * (by === null ? 1 : 1 - Math.min(1, 1.35 * bump(x, by, 9)))); } return m; };
export const CAVE = [1132, 1212], caveW = d => 9.4 + 1.5 * n2(d / 9, 3, 64), CAVE_H = 14;
export const inCave = d => ss((d - CAVE[0] + 2) / 3) * (1 - ss((d - CAVE[1] - 1) / 3));

/* ---- the pass road: a rolled track that winds through deep snow, then between walls of snow ---- */
export const pisteAt = d => 1.9 * Math.sin((d - 1618) / 34) * ss((d - 1686) / 60) * (1 - ss((d - 2222) / 16)) * (1 - 0.75 * inCut(d));
export const CUT = [2068, 2152], inCut = d => span(d, CUT[0], 10, CUT[1] - 10, 10), CUT_H = 9, cutW = d => 7.4 + 0.7 * n2(d / 6, 5, 65) + 15 * (1 - ss((d - CUT[0]) / 40)); // (its mouth is a funnel)
export const RIDGE = [1986, 2040], inRidge = d => span(d, RIDGE[0], 18, RIDGE[1], 18); // the way along a ridge: the land falls away on both sides
export const rollers = d => 0.3 * span(d, 1856, 8, 1906, 8) * (1 - Math.cos((d - 1856) / 15 * Math.PI * 2)) / 2 * 2; // long waves in the ski run
export const TOWS = [[1668, 1720, -4.8], [1788, 1836, 4.8], [1942, 1984, -4.8], [2148, 2192, 4.6]]; // the drag lifts: [from, to, x]

// the track is ploughed: banks of snow along it turn a straying car back; open where a drag lift is got on and off
export const bankAt = (d, x) => { let o = 0; for (const [a, b, tx] of TOWS) if (x * tx > 0) o = Math.max(o, span(d, a - 20, 9, b + 1, 8)); return lerp(1.15, 0.3, o); };

/* ---- the avalanche's slope ---- */
export const VILLAGE = AT[4] + 344, FALL = AT[4] + 472; // the houses an earlier avalanche has buried; the lip of the frozen fall
export const NECK = AT[4] + 236, laneAt = d => 4.4 * Math.sin((d - AT[4]) / 33) + 0.8 * Math.sin((d - AT[4]) / 12 + 1);
// before the chasm the snow lies in a trough that leads a car in to the bridge
export const troughAt = d => span(d, 1296, 18, 1362, 6);
export const onGlacier = d => span(d, 958, 22, 1572, 20), onPass = d => span(d, 1612, 18, 2230, 18), onSlope = d => span(d, AT[4] + 22, 30, AT[5] - 46, 26);
// how far the ground at d lies on the inside of a tight bend (s: the side), 0..1: there the ground of the road before the bend and after it
// is the same piece of land, so nothing in its height may go by the distance from the road (two sheets at different heights wedge a car between them)
let INS = null; const insideAt = (d, s) => { if (!INS) { const R = master(), a = RUN[0] - 80, n = RUN[1] - RUN[0] + 160; INS = [-1, 1].map(k => Array.from({ length: n }, (_, i) => { let t = 0; for (let q = a + i - 66; q < a + i + 66; q += 2) t += Math.max(0, -k * (R.TH(q + 2) - R.TH(q))); return ss((t - 0.15) / 0.25); })); }
  return INS[s < 0 ? 0 : 1][Math.round(d - RUN[0] + 80)] || 0; };
const cliff = t => ss(clamp(t, 0, 1)), HI = (X, Z) => levelAt(Z) + 13.5 + 3 * n2(X / 27, Z / 27, 66);

export function heightAt(d, x) {
  const R = master(), ax = Math.abs(x), p = worldAt(d, x), X = p.x, Z = p.z, calm = calmAt(d, x), H = R.H(d), lk = lakeMask(d, x), zr = inRun(d), zs = onSlope(d), zp = onPass(d);
  let y = H; const off = ss((ax - HALF - 1.5) / 9) * calm;
  if (off > 0) y += off * (1 - 0.8 * zr) * ((n2(X / 29, Z / 29, 67) - 0.45) * 3.2 * (1 - 0.35 * zs) + (n2(X / 9, Z / 9, 68) - 0.5) * (0.5 + 0.5 * zs));
  const ins = insideAt(d, x); { const e = Math.max(0, ax - 45); y += 0.013 * e * e * (1 - ins); } // the valley's sides
  if (zr > 0) { const far = ss((ax - 19) / 16), base = lerp(H, levelAt(Z), far); y = lerp(y, base + (far > 0 ? 1.5 + far * ((n2(X / 23, Z / 23, 69) - 0.4) * 5 + 0.012 * Math.max(0, ax - 30) ** 2 * (1 - ins)) + (1 - far) * (runY(d, x) - 1.5) : runY(d, x)), zr); }
  if (lk > 0) { let q = iceY(); for (let i = 0; i < RIDGES.length; i++) { const u = d - ridgeD(i, x); if (Math.abs(u) < 1.4) q += RIDGES[i][1] * (0.75 + 0.5 * n2(x / 3, i, 70)) * bump(u, 0, 1.4); }
    const h = holeAt(d, x); if (h > 0) q -= 2.6 * h; y = lerp(y, q, lk); }
  { const t = troughAt(d); if (t > 0) y += t * 0.34 * clamp(ax - 4, 0, 16); }
  const m = crevMask(d, x); if (m > 0) y -= 15 * m;
  const cv = inCave(d); if (cv > 0) y = lerp(y, HI(X, Z), cv * cliff((ax - caveW(d)) / 3.4));
  if (zp > 0) { const u = Math.abs(x - pisteAt(d)); y += zp * calm * (0.11 * clamp(u - 5.6, 0, 17) + bankAt(d, x) * ss((u - 3.5) / 2.6) + 0.1 * (n2(X / 3.4, Z / 3.4, 71) - 0.5) * ss((u - 5) / 1.5)); // the snow lies waist-deep beside the ploughed track
    y += zp * rollers(d) * (1 - ss((ax - 14) / 8)); { const g = inRidge(d); if (g > 0) y -= g * 17 * ss((ax - 9.5) / 13) * (1 - ss((ax - 42) / 16)); }
    const c = inCut(d); if (c > 0) y = lerp(y, H + CUT_H + 1.2 * n2(d / 8, x / 8, 72), c * cliff((ax - cutW(d)) / 1.5)); }
  if (zs > 0) { const q = Math.max(0, ax - 18); y += zs * Math.min(0.36 * q, 9.5 + 0.1 * q); y += bump(d, NECK, 17) * 11 * ss((ax - 12.5) / 4.5) + bump(d, FALL + 24, 44) * 10 * ss((ax - 14) / 5); }
  return y;
}
// how much of each ground shows (they add to 1): soft snow, packed snow, bare ice, rock; the same shares decide how the car rolls
export function groundMix(d, x) {
  const p = worldAt(d, x), X = p.x, Z = p.z, ax = Math.abs(x), lk = lakeMask(d, x), zr = inRun(d), zp = onPass(d), zs = onSlope(d), zg = onGlacier(d), n = n2(X / 14, Z / 14, 73), q = n2(X / 5, Z / 5, 74);
  let pack = 1 - ss((ax - HALF) / 1.4), ice = 0, rock = 0;
  if (zr > 0) { const u = ax - runW(d); pack = lerp(pack, 1 - ss((u - 6.6) / 1.2), zr); ice = zr * ss((u - 0.8) / 1.4) * (1 - ss((u - 6) / 0.8)) * (0.45 + 0.4 * q); }
  if (zp > 0) { const u = Math.abs(x - pisteAt(d)); pack = lerp(pack, 1 - ss((u - 3.6) / 0.9), zp * calmAt(d, x)); pack = Math.max(pack, inCut(d) * (1 - ss((ax - cutW(d) + 0.6) / 0.8))); }
  if (zg > 0) { ice = Math.max(ice, zg * ss((n - 0.52) / 0.12) * 0.85 * (1 - ss(2 * troughAt(d))), inCave(d) * (0.35 + 0.5 * q), ss(crevMask(d, x) * 3), zg * bump(d, 1040, 20) * 0); pack = Math.max(pack, zg * (1 - ss((ax - 7) / 3)) * 0.9, 0.95 * troughAt(d) * (1 - ss((ax - 14) / 4))); }
  if (zs > 0) { pack = Math.max(pack * (1 - zs), zs * (1 - ss((Math.abs(x - laneAt(d)) - 4.5) / 2.5)) * 0.8); rock = zs * ss((n2(X / 11, Z / 11, 75) - 0.6) / 0.1) * ss((ax - 14) / 6); }
  if (lk > 0) { const drift = Math.max(ss((n2(X / 17, Z / 12, 76) - 0.62) / 0.12) * ss((ax - 10) / 4), ss((ax - 12.5 - 3 * n2(d / 13, x > 0 ? 3 : 8, 77) - 6.5 * bump(d, POND[0], 62) - 6.5 * bump(d, 238, 84)) / 2.2)); ice = lerp(ice, 1 - drift, lk); pack *= 1 - lk; }
  rock = clamp(rock, 0, 1); ice = clamp(ice, 0, 1) * (1 - rock); pack = clamp(pack, 0, 1) * (1 - ice) * (1 - rock);
  return [Math.max(0, 1 - pack - ice - rock), pack, ice, rock];
}
export function surfaceAt(d, x) { const w = groundMix(d, x), i = w.indexOf(Math.max(...w)); return i === 0 ? (onPass(d) > 0.5 ? 'powder' : 'snow') : i === 1 && onPass(d) > 0.5 ? 'piste' : inRun(d) > 0.5 && i < 3 && Math.abs(x) < runW(d) + CU + 1 ? (Math.abs(x) < runW(d) + 0.6 ? 'pack' : 'glaze') : // (the run's glazed walls hold a car as its floor does)
    ['', 'pack', 'ice', 'rock'][i]; }

/* ---- the things on the land ---- */
let ITEMS = null;
export function items() {
  if (ITEMS) return ITEMS;
  const r = mulberry32(20261223), I = { ramps: [], crates: [], cones: [], rocks: [], trees: [], solids: [], coins: [[], [], [], [], []], movers: [], gates: [], poles: [], signs: [], jets: [], tows: [], pads: [], penguins: [], deer: [], fish: [], huts: [], igloos: [], blocks: [], lamps: [], boats: [], floats: [], buried: [], falls: [], stands: [] };
  const ramp = (d, x, w, len, h, kind) => I.ramps.push({ d, x, w, len, h, kind }), c = (kind, d, x, o = {}) => I.crates.push({ kind, d, x, n: 1, ...o });
  const box = (d, x, hx, hy, hz, kind = 'building', yaw = 0) => I.solids.push({ d, x, yaw, hx, hy, hz, up: hy, kind }), post = (d, x, rad, h, kind = 'building') => I.solids.push({ d, x, r: rad, h, kind }), stone = (d, x, s) => I.rocks.push({ d, x, s, k: r(), ry: r() * 6.28 }); box(AT[3] - 4, -11.5, 1.3, 0.6, 0.12, 'building', 0.2); // (the stand of skis)
  const hut = (d, x, hx, hz, yaw, look) => { I.huts.push({ d, x, hx, hz, yaw, look }); box(d, x, hx, look === 'fish' ? 1.1 : 1.7, hz, 'building', yaw); };
  /* 6: the village and the lake */
  for (const [d, x, hx, hz, yaw, look] of [[-6, -17, 3, 3.6, 0.2, 'red'], [13, -20, 2.7, 3.2, -0.3, 'yellow'], [-9, 18, 3.2, 3.8, -0.15, 'blue'], [10, 19.5, 2.8, 3.4, 0.35, 'red'], [27, -24, 2.6, 3.2, 0.1, 'white'], [26, 25, 2.8, 3.4, -0.25, 'yellow'], [-22, 6, 4.2, 3, 0.05, 'red']]) hut(d, x, hx, hz, yaw, look);
  for (const [d, x, yaw] of [[62, -19, 0.4], [97, 25, -0.5], [131, 26, 0.2], [138, -25.5, 0.9], [354, 22, -0.2], [364, -22.5, 0.3]]) hut(d, x, 1.15, 1.15, yaw, 'fish');
  for (const [d, x] of [[56, 5], [57.4, 6.4], [58.6, 4.2], [60.2, 7.2], [61, 5.5], [62.8, 6.6], [150, 2.6], [151.4, 1.3], [152.6, 3.4], [358, -3.4], [359.6, -2]]) c('curl', d, x);
  for (const [d, x] of [[35, 4.8], [36, -4.8], [69, 0.4], [96, -2.6], [97.6, -0.8], [99, 1.2], [121, 15.6], [350.5, 6.4], [352.2, 7.8], [353.8, 6.2], [351, -5.2], [352.6, -6.8], [393, -4.4], [394.6, -6]]) c('snowman', d, x);
  for (const [d, x, yaw] of [[52, -4.6, 0.3], [102, 13.8, 1.2], [140, -14.4, 0.6], [396, 5.6, 0.2]]) c('sled', d, x, { yaw });
  for (const [d, x, n] of [[98, 8.4, 2], [99.2, 9.2, 1], [362, 7.6, 1], [48, 6.6, 2], [49.2, 7.5, 1]]) c('barrel', d, x, { n });
  ramp(371.2, 10.5, 4.8, 5.5, 1.1, 'floe'); ramp(369.2, -10.5, 4.8, 5.5, 1.1, 'floe'); // over the last holes, for a car that slid wide
  // the way across the rest of the lake: a curling rink, two more holes to pass on either hand, the ice-breaker's channel
  for (const [d, x] of [[173, -2.6], [174.6, -4], [174.8, -1.6], [176.4, -3], [176.2, -5.2], [178, -4.2], [178.2, -1.8]]) c('curl', d, x);
  for (const [d, x] of [[190, 7.4], [191.6, 6.2], [223, -3.6], [224.4, -2.2], [240, 4.6], [241.6, 5.8], [289, 3.4], [290.4, 4.8], [340, 4.4], [341.6, 5.8]]) c('snowman', d, x);
  for (const [d, x, yaw] of [[232, 6.2, 0.4], [252, -7, 1.0], [300, -5.2, 0.3], [346, -4.6, 0.7]]) c('sled', d, x, { yaw }); for (const [d, x, n] of [[214, 8, 2], [283, -8.4, 2], [284.2, -9.2, 1], [332, -5.4, 2]]) c('barrel', d, x, { n });
  for (const [d, x, yaw] of [[190, 23, 0.4], [214, -23.5, 0.2], [256, 24, -0.4], [286, -22, 0.7], [343, -24, 0.1]]) hut(d, x, 1.15, 1.15, yaw, 'fish');
  for (const x of [-11, 0, 11]) ramp(chanD(x) - CUTTER[1] - 6.3, x, x ? 5.4 : 7.4, 5.5, 0.95, 'floe');
  box(CUTTER[0], CUTTER[2] + 20.4, 19, 3.2, 4.3, 'building'); // the ship herself, her bow at the channel's end
  { // the ridges' plates of ice: low ones the car bumps over where it goes, tall ones far out, and those are solid
    const q = mulberry32(77); I.plates = []; for (let i = 0; i < RIDGES.length; i++) for (let x = -56; x < 56; x += 0.9 + q() * 1.5) { const far = Math.abs(x) > 26; if (!far && q() < 0.35) continue; I.plates.push({ d: ridgeD(i, x) + (q() - 0.5) * 0.7, x, s: far ? 0.5 + q() * 0.9 : 0.26 + 0.14 * q(), ry: q() * 6, rx: 0.5 + q() * 0.6 }); }
    for (const p of I.plates) if (p.s > 0.45) post(p.d, p.x, p.s * 0.75, p.s * 1.05, 'cliff'); }
  I.strings = [{ d: 21, w: 12.8 }, { d: 426, w: 9.5 }, { d: 1362, w: 7.6 }, { d: 1443, w: 7.6 }, { d: 1608, w: 10 }, { d: 2264, w: 10.5 }]; for (const p of I.strings) for (const s of [-1, 1]) post(p.d, s * p.w, 0.12, 5.6); // the lamp strings' posts
  I.penguins = [{ d: 184, x: 11.5, n: 8 }, { d: 238, x: -13, n: 9 }, { d: 262, x: -11.5, n: 6 }, { d: 304, x: 13, n: 9 }, { d: 344, x: 12.5, n: 7 }, { d: 68, x: -9.5, n: 7 }, { d: 108, x: 15.5, n: 8 }, { d: 100, x: -15, n: 7 }, { d: 348, x: -12, n: 9 }, { d: 363, x: 13, n: 8 }, { d: 393, x: 10.5, n: 6 }]; I.fish = [{ d: 208, x: -5, at: 172 }, { d: 272, x: 5, at: 238 }, { d: 117, x: -2, at: 86 }, { d: GAP, x: 11, at: 350 }, { d: 131, x: 2.5, at: 98 }];
  I.boats = [{ d: 41, x: -24, yaw: 0.9 }, { d: 44, x: 24.5, yaw: -0.5 }, { d: 395, x: -18, yaw: 0.4 }]; for (const q of I.boats) box(q.d, q.x, 0.8, 0.5, 1.9, 'building', q.yaw); // rowing boats frozen in
  for (let d = 48; d < 396; d += 13) for (const s of [-1, 1]) { const D = d + (s > 0 ? 4 : 0), q = { d: D, x: D < POND[0] + 6 ? s * (lakeLane(D) + 5.4 + (d % 3) * 0.4) : lakeLane(D) + s * (5.4 + (d % 3) * 0.4) }; if (Math.abs(D - CUTTER[0]) > 9 && HOLES.every(([hd, hx, a, b]) => Math.abs(q.d - hd) > a + 2 || Math.abs(q.x - hx) > b + 1.6)) I.signs.push(q); } // the way over the ice, marked with little firs
  /* 7: the bob run */
  // the ski jump: the table, the crowd in its stands, the board's posts
  ramp(JUMP[0], 0, 15, 8, 1.15, 'jump'); for (const s of [-1, 1]) { post(JUMP[0] - 3, s * 14.2, 0.3, 9); for (const d of [782, 796, 810]) { I.stands.push({ d, x: s * 26.6 }); box(d, s * 28.2, 2.4, 2.6, 4.8); } }
  for (const [d, x] of [[732, 4.4], [733.4, 5.6], [838, -4.2], [839.4, -5.4]]) c('snowman', d, x); for (const [d, x, yaw] of [[742, -6, 0.2], [832, 5, 0.6]]) c('sled', d, x, { yaw }); for (const [d, x, n] of [[830, -6.8, 2], [831.2, -7.6, 1]]) c('barrel', d, x, { n });
  hut(414, -17, 3.4, 3.8, 0.1, 'red'); hut(430, 18, 2.8, 3.2, -0.2, 'yellow'); for (const [d, x, up] of [[404, 13, 0], [404, 14.2, 0], [404, 13.6, 0.58]]) c('log', d, x, { up, yaw: Math.PI / 2 });
  for (const [d, s] of [[488, 1], [502, 1], [558, -1], [574, -1], [634, 1], [648, 1], [698, -1], [712, -1], [850, 1], [862, 1], [896, -1]]) I.pads.push({ d, x: s * (runW(d) + 2.9), w: 2.2, len: 5, dv: 5, wall: true }); // boost strips up on the outer walls
  for (const [d, x, yaw] of [[456, 2.8, 0.3], [466, 2.6, 0.2], [524, -2.8, 1.0], [594, 5.4, 0.3], [614, 2.9, 0.4], [680, -5.4, 1.2], [882, 2.8, 0.1]]) c('sled', d, x, { yaw });
  for (const [d, x] of [[477, -2.8], [478.4, -3.7], [532, 2.8], [533.3, 3.7], [608, -3], [622, -3.2], [623.2, -2.4], [888, -3.1], [906, 2.6], [907.4, 3.5]]) c('snowman', d, x);
  for (const [i, s] of [[0, 1], [1, -1]]) I.movers.push({ kind: 'swing', d: SWINGS[i], x: 0, r: 0.55, trigger: SWINGS[i] - 34, path: { swing: true, s, t: 5.2, arm: 7.6, out: 1.05, hl: 1.5 } });
  for (const d of SWINGS) for (const s of [-1, 1]) post(d, s * 16, 0.34, 9); // the frames the logs hang from
  for (let d = 456; d < 914; d += 24) for (const s of [-1, 1]) if (SWINGS.every(q => Math.abs(q - d) > 6) && (d < 744 || d > 824)) I.lamps.push({ d: d + (s > 0 ? 12 : 0), x: s * (runW(d) + 8.8) });
  /* 8: the glacier by night */
  for (const [d, x, k] of [[922, -22, 2.6], [930, 21, 3], [951, -17, 2.8], [912, 24, 2.2], [958, 14, 2.5]]) { I.igloos.push({ d, x, k }); post(d, x, k * 0.94, k * 0.9); }
  const at = (i, x, w, len, h, kind) => ramp(crevLip(i, x) - len, x, w, len, h, kind);
  at(0, 0, 8.4, 7.4, 0.8, 'kicker'); at(0, -11.6, 7.6, 7, 0.8, 'kicker'); at(0, 11.6, 7.6, 7, 0.8, 'kicker'); at(2, 0, 8.4, 7.4, 0.85, 'kicker'); at(2, 15, 6, 7, 1.0, 'kicker'); at(3, 0, 8.4, 7.4, 0.9, 'kicker'); at(3, -15, 6, 7, 0.9, 'kicker');
  for (const [d, x] of [[1074, -4.4], [1077, 0.2], [1074.5, 4.8], [1078, -9.6], [1077.5, 10]]) I.jets.push({ d, x, r: 1.7, v: 9.6 }); for (const [d, x] of [[1044, 6.4], [1048, -15], [1212, -7.6]]) I.jets.push({ d, x, r: 1.7, v: 8.4 });
  for (const [d, x, yaw] of [[984, -5.4, 0.3], [985.6, -6.8, 0.9], [992, 5.8, 0.2], [1036, -4.6, 0.6], [1056, 5.2, 0.1], [1057.4, 6.6, 0.7], [1120, 5.6, 0.4], [1121.5, 4.2, 0.8], [1148, -5.8, 0.2], [1166, 5.6, 0.5], [1186, -5.2, 0.9], [1226, 6.2, 0.3], [1264, -5.6, 0.6], [1265.6, -6.8, 0.1], [1562, 5.2, 0.4], [1563.6, 6.6, 0.8]]) c('iceblock', d, x, { yaw });
  for (const [d, x, n] of [[968, 6.4, 2], [969, 7.3, 1], [1028, 5.4, 2], [1029.2, 6.2, 1], [1218, -6.2, 1], [1568, -5.6, 2]]) c('barrel', d, x, { n }); for (const [d, x, yaw] of [[976, -4.8, 0.4], [1112, -5.2, 1.1], [1272, 5.2, 0.2]]) c('sled', d, x, { yaw });
  // the bridge over the chasm: blocks of ice that drop out of it once they have been driven on; the last before a hole stands up a little
  SPANS.forEach(([a, b], k) => { const n = Math.round((b - a) / 3.4), l = (b - a) / n; for (let j = 0; j < n; j++) { const lip = k < SPANS.length - 1 && j === n - 1; I.floats.push({ d: a + (j + 0.5) * l, x: 0, hx: BRIDGE_X, hz: l / 2 - 0.05, wait: 0.3, v: 5, tilt: Math.atan(master().H(a + (j + 0.5) * l + 1) - master().H(a + (j + 0.5) * l - 1)) / 2 + (lip ? 0.13 : 0), y: master().H(a + (j + 0.5) * l) - 0.02 + (lip ? l / 2 * 0.13 : 0) }); } });
  for (const [d, x, yaw] of [[1324, -5.6, 0.4], [1325.4, -6.8, 0.8], [1340, 5.8, 0.2], [1452, -5.4, 0.5], [1453.6, -6.6, 0.1], [1468, 4.8, 0.7], [1488, -5.2, 0.3]]) c('iceblock', d, x, { yaw }); c('barrel', 1456, 5.8, { n: 2 }); c('sled', 1336, -6.2, { yaw: 0.7 }); for (const [d, x, yaw] of [[1286, 5.6, 0.3], [1287.6, 6.9, 0.8], [1306, -5.8, 0.5], [1492, 5.4, 0.2], [1493.5, 6.8, 0.6]]) c('iceblock', d, x, { yaw }); c('barrel', 1312, 6.4, { n: 2 }); c('snowman', 1318, -6.6, {}); c('snowman', 1503, -5.8, {});
  for (const [d, x, r0] of [[1152, 6.4, 0.55], [1160, -6.6, 0.6], [1172, 6.0, 0.55], [1179, -6.2, 0.6], [1192, 6.2, 0.6], [1200, -6.4, 0.55]]) I.movers.push({ kind: 'icicle', d, x, r: r0, trigger: d - 30, path: { drop: CAVE_H - 4.5, t: 0.95 } });
  for (const [d, x, s] of [[980, 23, 1.3], [1002, -20, 1.6], [1034, 21, 1.4], [1066, -22, 1.5], [1108, 20, 1.7], [1113, -19, 1.3], [1232, 19, 1.5], [1270, 21, 1.4], [1532, -20, 1.6], [1566, -18, 1.3], [1328, 20, 1.5], [1348, -17, 1.8], [1354, 16, 1.6], [1450, -18, 1.7], [1460, 17, 1.4], [1476, 9.4, 1.3], [1480, -10, 1.4], [1492, 19, 1.6]]) I.blocks.push({ d, x, s, ry: r() * 6 }); // pinnacles of ice, solid
  for (const q of I.blocks) post(q.d, q.x, q.s * 0.8, q.s * 2.6, 'cliff');
  I.crystals = [[1138, -8.4, 1.1], [1144, 8.6, 1.3], [1157, 8.8, 0.9], [1170, -8.7, 1.2], [1183, 8.5, 1.4], [1195, -8.8, 1], [1207, 8.7, 1.1]].map(([d, x, s]) => ({ d, x, s })); for (const q of I.crystals) post(q.d, q.x, q.s * 0.62, q.s * 1.7, 'cliff'); // glowing ice along the cave
  /* 9: the pass */
  hut(1587, -18, 4.4, 4.6, 0.1, 'station'); hut(1604, 17, 3, 3.6, -0.2, 'red'); hut(2247, 18, 3.4, 3.8, 0.2, 'blue');
  for (const [d0, d1, x] of TOWS) { I.tows.push({ d0, d1, x, w: 3, v: 13 }); for (const d of [d0 - 1.5, d1 + 1.5]) post(d, x + Math.sign(x) * 2.5, 0.16, 3.6); }
  for (const [d, x] of [[1642, -3.4], [1643.4, -4.8], [1658, 3.6], [1700, 3.2], [1701.6, 4.6], [1748, -3.4], [1749.4, -4.8], [1766, 3.8], [1810, -3.2], [1811.4, -4.4], [2096, -3.4], [2097.4, -4.6], [2118, 3.6], [2138, -3.4], [2172, -3.2], [2173.5, -4.5], [2220, -3.6]]) c('snowman', d, pisteAt(d) + x); // (beside the rolled track)
  for (const [d, x, n] of [[1634, 4.6, 1], [1708, 4.4, 2], [1782, 3.6, 1], [2086, 4.2, 2], [2087.2, 5, 1], [2224, 4.2, 2]]) c('barrel', d, pisteAt(d) + x, { n }); for (const [d, x, yaw] of [[1652, -3, 0.4], [1684, 2.6, 1], [1774, -4, 0.3], [1822, -2.8, 0.6], [2108, -3.8, 0.6], [2130, 3.6, 0.2], [2212, 3.4, 0.9]]) c('sled', d, pisteAt(d) + x, { yaw });
  // the ski run: gates of poles to weave through, a snowcat at work on it; the ridge
  for (let i = 0; i < 6; i++) { const d = 1850 + i * 14, x = pisteAt(d) + (i % 2 ? -1 : 1) * 1.9; I.gates.push({ d, x }); for (const s of [-1, 1]) I.signs.push({ d, x: x + s * 1.75, stick: true, flag: i % 2 }); }
  I.movers.push({ kind: 'auto', look: 'cat', d: 1902, x: 3.1, trigger: 1838, path: { dd: 30, t: 6, hl: 2.5, hw: 1.5, h: 2.3 } });
  for (const [d, x] of [[1846, 4.2], [1847.2, 5.4], [1882, -5.6], [1924, -3.4], [1925.4, -4.6], [1992, 3.7], [2016, -3.6], [2017.4, -4.8], [2042, 3.6]]) c('snowman', d, pisteAt(d) + x); c('barrel', 1936, pisteAt(1936) + 4.2, { n: 2 }); c('barrel', 1964, pisteAt(1964) + 3.9, { n: 2 }); post(2012, -8.6, 0.9, 2.2, 'cliff'); c('barrel', 2004, pisteAt(2004) - 4, { n: 1 }); c('sled', 2030, pisteAt(2030) + 3.4, { yaw: 0.5 });
  for (let d = 1624; d < 2232; d += 14) for (const s of [-1, 1]) if (inCut(d) < 0.2 && TOWS.every(([a, b, x]) => s * x < 0 || d < a - 4 || d > b + 4)) I.signs.push({ d, x: pisteAt(d) + s * 5.1, stick: true }); // poles that mark the track
  for (const d of [1726, 2060, 2196]) ramp(d, pisteAt(d + 3), 6, 6.4, 1.2, 'kicker');
  for (let d = 1586, i = 0; d < 2256; d += 58, i++) if (Math.abs(d - 2110) > 48) { I.poles.push({ d, x: 24.5 }); post(d, 24.5, 0.42, 12); } // the cable car's masts
  /* 10: the slope: blocks and boulders that leave a winding lane, the wall of ice in the neck, a clear run down to the castle */
  const A = AT[4]; ramp(A + 112, -5, 6, 6.6, 1.5, 'kicker'); ramp(A + 202, 5, 6, 6.6, 1.5, 'kicker'); ramp(A + 572, -5, 6, 6.6, 1.6, 'kicker'); ramp(A + 670, 4, 6.4, 6.8, 1.8, 'kicker');
  ramp(A + 366, -5, 6, 6.8, 1.6, 'roof'); ramp(A + 408, 5, 6, 6.8, 1.6, 'roof'); ramp(A + 446, -4.6, 6, 6.8, 1.6, 'roof'); ramp(FALL - 6.4, 5.4, 6.4, 6.6, 0.9, 'kicker');
  for (const [d, x, hx, hz, yaw, look] of [[352, 17, 3, 3.6, 0.3, 'red'], [360, -17, 3.2, 3.8, -0.2, 'yellow'], [382, 17.5, 2.8, 3.4, -0.35, 'blue'], [392, -16.5, 3, 3.6, 0.25, 'red'], [420, -15.5, 3.2, 3.6, 0.1, 'white'], [432, 17, 3, 3.6, 0.4, 'yellow'], [452, 18.5, 2.2, 2.2, 0.1, 'church']]) { I.buried.push({ d: A + d, x, hx, hz, yaw, look }); box(A + d, x, hx, 1.5, hz, 'building', yaw); }
  { const q = mulberry32(83); for (const s of [-1, 1]) for (let i = 0; i < 15; i++) { const d = FALL + 6 + i * 2.6, x = s * (16.6 + 1.6 * q() + 1.6 * Math.abs(i - 7) / 7), k = 0.8 + 0.8 * q(); I.falls.push({ d, x, r: k, h: 6 + 5 * q() }); post(d, x, k, 5, 'cliff'); } } // the frozen fall either side of the drop
  for (const [d, x] of [[25, 4.6], [26.4, 5.8], [36, -4.4], [37.2, -5.8]]) c('snowman', A + d, x); c('barrel', A + 30, -5.4, { n: 2 }); c('sled', A + 42, 8.2, { yaw: 0.4 }); for (const [d, x] of [[358, 4.8], [359.4, 6], [396, -4.6], [438, 4.6], [439.4, 5.8], [718, -4.2], [719.4, -5.4], [736, 3.8], [752, -3.4], [753.2, -4.6]]) c('snowman', A + d, x); c('barrel', A + 380, -4.8, { n: 2 }); c('sled', A + 424, 5.6, { yaw: 0.8 }); c('barrel', A + 728, 5.6, { n: 2 }); c('barrel', A + 762, 4.6);
  const clear = (d, x, m) => Math.abs(x - laneAt(d)) > 3.4 + m && I.ramps.every(q => Math.abs(x - q.x) > q.w / 2 + 1 + m || d < q.d - 16 || d > q.d + q.len + 14) && Math.abs(d - NECK) > 10 && (d < VILLAGE - 6 || d > FALL + 46) && I.rocks.every(q => Math.hypot(q.d - d, q.x - x) > q.s + m + 1.6);
  for (let t = 0, n = 0; t < 2000 && n < 86; t++) { const d = A + 42 + r() * 632, x = (r() - 0.5) * 2 * (6 + 20 * r()), s = Math.min(0.8 + r() * r() * 1.4, Math.abs(x - laneAt(d)) < 10 ? 1.3 : 9); if (clear(d, x, s)) { stone(d, x, s); n++; } }
  for (let d = A + 52; d < A + 680; d += 8) { if (Math.abs(d - NECK) < 12 || d > VILLAGE - 8 && d < FALL + 52) continue; const x = laneAt(d) + (Math.sin(d / 13) > 0 ? 1 : -1) * (1.8 + 1.8 * r()); if (r() < 0.8 && I.ramps.every(q => Math.abs(x - q.x) > q.w / 2 + 1 || d < q.d - 10 || d > q.d + q.len + 12) && I.rocks.every(q => Math.hypot(q.d - d, q.x - x) > q.s + 1.4)) c(r() < 0.7 ? 'iceblock' : 'log', d + r() * 3, x, { yaw: r() * 3 }); }
  for (let i = -6; i <= 6; i++) { c('iceblock', NECK, i * 1.9, { gate: true }); if (i < 6) c('iceblock', NECK + 0.1, (i + 0.5) * 1.9, { gate: true, up: 1.05 }); } // the one thing there is no way round
  I.movers.push(...[[92, 15, 0.7, 60, 9], [160, -15, 0.7, 60, 9], [286, 15, 0.75, 62, 10], [548, 15, 0.8, 62, 10], [606, -15, 0.8, 62, 10], [692, 15, 0.85, 64, 11]].map(([d, x, rad, lead, dd]) => ({ kind: 'snowball', d: A + d, x, r: rad, trigger: A + d - lead, path: { dd, dx: -2 * x, t: 2.7, grow: 2.4 } })));
  for (const s of [-1, 1]) for (const [d, x, rad, h] of [[3056, 15.5, 3.2, 18], [3042, 21, 2.2, 12], [3070, 22, 2.4, 14]]) post(d, s * x, rad, h, 'castle'); post(AT[5] + 78, 0, 9.6, 40, 'castle'); // the castle's towers either side of its gate, and the keep
  I.curtains = [-1, 1].flatMap(s => [{ a: [AT[5] - 14, s * 23], b: [AT[5] - 6, s * 44] }, { a: [AT[5] + 14, s * 24], b: [AT[5] + 30, s * 46] }]); for (const q of I.curtains) { const l = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]), n = Math.ceil(l / 1.3); for (let i = 0; i <= n; i++) post(q.a[0] + (q.b[0] - q.a[0]) * i / n, q.a[1] + (q.b[1] - q.a[1]) * i / n, 0.8, 8, 'castle'); } // its walls
  /* firs: thick beside the run, thin elsewhere; none on the lake, the glacier or the slope's lane */
  const thick = d => d > 395 && d < 936 ? 1 : d < 40 ? 0.35 : d > 1611 && d < 1948 ? 0.4 : d > 2156 && d < 2251 ? 0.35 : d > A + 30 && d < AT[5] - 60 && Math.abs(d - FALL - 24) > 32 ? 0.3 : 0;
  const roomy = (d, x) => I.solids.every(q => Math.hypot(q.d - d, q.x - x) > (q.hx ? Math.max(q.hx, q.hz) : q.r || 0) + 2.6) && I.ramps.every(q => Math.abs(x - q.x) > q.w / 2 + 2 || d < q.d - 14 || d > q.d + q.len + 14) && I.rocks.every(q => Math.hypot(q.d - d, q.x - x) > q.s + 1.6);
  const near = []; for (let t = 0; t < 16000 && I.trees.length < 520; t++) { const d = -45 + r() * (AT[5] + 20), k = thick(d); if (r() > k) continue; const inR = inRun(d) > 0.3, x0 = inR ? runW(d) + 9.6 : onSlope(d) > 0.3 ? 19 : 14, x = (r() < 0.5 ? -1 : 1) * (x0 + Math.pow(r(), 0.8) * (59 - x0));
    if (near.some(q => (q[0] - d) ** 2 + (q[1] - x) ** 2 < (k === 1 ? 9 : 20)) || !roomy(d, x) || (x < -18 && d > 560 && d < 664 && r() < 0.8)) continue; near.push([d, x]); I.trees.push({ d, x, sc: 0.75 + r() * 0.65, ry: r() * 6.28, k: r() }); }
  I.trees.forEach((q, i) => I.solids.push({ d: q.d, x: q.x, r: 0.26, h: 4, kind: 'tree', snap: 't' + i }));
  I.lamps.forEach((q, i) => I.solids.push({ d: q.d, x: q.x, r: 0.1, h: 3, kind: 'tree', snap: 'l' + i }));
  I.rocks.forEach((q, i) => { if (q.s <= 1.36) q.snap = 'r' + i; });
  I.deer = [{ d: 442, x: 15, n: 4 }, { d: 1652, x: -15, n: 5 }, { d: 1756, x: 17, n: 5 }, { d: 2208, x: -14, n: 4 }, { d: A + 60, x: 13, n: 4 }];
  /* coins */
  const line = (k, d0, x0, d1, x1, n) => { for (let i = 0; i < n; i++) { const u = n > 1 ? i / (n - 1) : 0; I.coins[k].push({ d: lerp(d0, d1, u), x: lerp(x0, x1, u), up: 1.0 }); } }, along = (k, d0, d1, n, f) => { for (let i = 0; i < n; i++) { const d = lerp(d0, d1, i / (n - 1)); I.coins[k].push({ d, x: f(d), up: 1.0 }); } };
  const arc = (k, d0, d1, x, h, n) => { for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; I.coins[k].push({ d: lerp(d0, d1, u), x, up: 1.4 + h * Math.sin(Math.PI * u), over: d0 - 0.5 }); } }, heap = (k, d, x) => { for (let i = 0; i < 6; i++) I.coins[k].push({ d: d + 1.5 * Math.cos(i * 1.05), x: x + 1.5 * Math.sin(i * 1.05), up: 1.0 }); };
  line(0, 26, 0, 46, 0, 4); line(0, 52, 0, 62, 0, 3); for (const s of [-1, 1]) { along(0, 70, 128, 8, d => lakeLane(d, s)); arc(0, 377, 390, s * 10.5, 1.7, 4); arc(0, 319, 332, s * 11, 1.6, 4); } along(0, 140, 306, 18, lakeLane); arc(0, 318.5, 333, 0, 1.6, 5); line(0, 340, 0, 372, 0, 5); line(0, 176, -12.4, 226, -12.4, 6); line(0, 250, 12.4, 290, 12.4, 5); heap(0, 232, -16); heap(0, 296, 14); line(0, 380, 0, 415, 0, 7); heap(0, 88, 17); heap(0, 134, 25);
  for (const k of [0, 2, 3, 4]) for (const s of [-1, 1]) line(k, AT[k] + 21, s * 5.6, AT[k] + 50, s * 13.4, 5); // out to both sides from each camp: the lines of a launch at an angle
  const wallX = s => d => s * (runW(d) + 2.9 * outerAt(d, s)); along(1, 442, 460, 4, () => 0); along(1, 476, 516, 9, wallX(1)); along(1, 546, 590, 10, wallX(-1)); along(1, 622, 662, 9, wallX(1)); along(1, 690, 722, 8, wallX(-1)); line(1, 728, 0, 752, 0, 5); for (let i = 0; i < 11; i++) { const u = 3 + i * 4.4; I.coins[1].push({ d: JUMP[0] + 8 + u, x: 0, over: JUMP[0] - 0.5, up: 0.9 + 0.02 * u - 4.9 * (u / 29) ** 2 }); } line(1, 822, 0, 838, 0, 4); along(1, 844, 872, 7, wallX(1)); along(1, 882, 908, 6, wallX(-1)); along(1, 916, 936, 4, () => 0); line(1, 522, 0, 540, 0, 4); line(1, 598, 0, 614, -1, 4);
  for (const i of [0, 2, 3]) arc(2, crevLip(i, 0) + 0.8, crevLip(i, 0) + CREVS[i][1] + 9, 0, 2, 7); arc(2, 1079, 1104, 0.2, 4.2, 9); arc(2, 1076, 1102, 4.8, 4, 5); arc(2, 1076, 1102, -4.4, 4, 5); line(2, 962, 0, 1000, 0, 6); line(2, 1028, 0, 1068, 0, 7); line(2, 1114, 0, 1142, 0, 5); line(2, 1146, -2.4, 1176, 2.4, 6); line(2, 1180, 2, 1216, 0, 6); line(2, 1332, 0, 1384, 0, 10); line(2, 1396, 0, 1412, 0, 4); line(2, 1424, 0, 1448, 0, 5); line(2, 1460, 0, 1498, 0, 7); line(2, 1562, 0, 1590, 0, 5); heap(2, 1026, 24); heap(2, 1260, -23);
  along(3, 1620, 1720, 11, pisteAt); along(3, 1736, 1836, 11, pisteAt); for (const q of I.gates) I.coins[3].push({ d: q.d, x: q.x, up: 1 }, { d: q.d + 3, x: q.x * 0.8, up: 1 }); along(3, 1988, 2052, 9, pisteAt); along(3, 2074, 2190, 11, pisteAt); along(3, 2206, 2248, 5, pisteAt); for (const [a, b, x] of TOWS) line(3, a + 6, x, b - 4, x, 6); arc(3, 1733, 1748, pisteAt(1729), 1.5, 4); arc(3, 2067, 2082, pisteAt(2063), 1.5, 4);
  for (let d = A + 34; d < AT[5] - 44; d += 11) if (Math.abs(d - NECK) > 9) I.coins[4].push({ d, x: laneAt(d), up: 1.0 }); for (const [d, x, h] of [[119, -5, 1.7], [209, 5, 1.8], [373, -5, 1.8], [415, 5, 1.8], [453, -4.6, 1.8], [579, -5, 1.8], [677, 4, 2.0]]) arc(4, A + d, A + d + 17, x, h, 5); for (const [d, x] of [[76, -12], [178, 12], [300, -13], [402, 13], [628, 12]]) heap(4, A + d, x); line(4, AT[5] - 36, 0, AT[5] - 6, 0, 6);
  return ITEMS = I;
}

/* ---- a stage as the game knows it ---- */
export const sliceRoad = (a, len) => slice(master(), heightAt, a, len), frameOf = a => frameAt(master(), heightAt, a);
const KEYS = ['tire', 'handle', 'nitro', 'engine', 'body'], PLACE = ['lake', 'bobrun', 'glacier', 'snowpass', 'avalanche'];
const WEAR = [0.85, 0.45, 0.5, 1.2, 0.6], HEAVY = [0.1, 0.07, 0.22, 0.16, 0.11]; // HEAVY: how much more the snow holds the wheels, stage by stage (what the car needs to be by then)
export function makeLand(n, k) { // k: 0 to 4, which stretch
  const I = items(), wide = [-9, -7, -5, -3, -1, 1, 3, 5, 7, 9];
  return landStage({ AT, REACH, HALF, items, heightAt, surfaceAt, master }, n, k, (a, h0, R) => { const G = AT[k + 1], mine = l => l.filter(o => (o.d ?? o.d0) > a - 20 && (o.d ?? o.d0) < G).map(o => o.d0 === undefined ? { ...o, d: o.d - a } : { ...o, d0: o.d0 - a, d1: o.d1 - a });
    return { place: PLACE[k], car: 'fourby', key: KEYS[k], wear: WEAR[k], heavy: HEAVY[k], gateAt: 8, yard: false, look: 0.9, gates: k ? null : [{ d: POND[0] + 4 - a, x: WAY - 1.5, either: true }, { d: 208 - a, xs: [-12.5, 2.4] }, { d: 272 - a, xs: [-2.4, 12.5] }, { d: 313 - a, x: 0 }, { d: GAP - a, x: 0 }], slick: k === 0, aim: k ? 0 : 3.6, lanes: k === 4 || k === 0 ? wide : k === 3 ? [-6, -4.5, -3, -1.5, 0, 1.5, 3, 4.5, 6] : [-3, 0, 3], track: k === 3 ? d => pisteAt(d + a) : null,
      ravines: k === 2 ? CREVS.map(([d, w]) => ({ d0: d - w / 2 - a, d1: d + w / 2 - a })) : [], creeks: k === 0 ? [] : null, water: waterY() - h0, pools: k === 0 ? HOLES.map(([d, x, l, w]) => ({ d: d - a, x, l, w })) : [],
      jets: mine(I.jets), floats: mine(I.floats).map(o => ({ ...o, y: o.y - h0 })), tows: mine(I.tows), pads: mine(I.pads), slide: k === 4 ? { from: -34, wait: 1.6, v0: 8, v1: 18, over: 480, keep: 46 } : null,
      fallen: (d, x, y, foot = y - 0.7) => (k === 0 && holeAt(d + a, x) > 0.35 && foot < iceY() - 0.06 - h0) // (foot: where its wheels would stand: lower than the ice)
         || (k === 2 && crevMask(d + a, x) > 0.5 && y < R.H(d) - 3) }; });
}

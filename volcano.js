// The volcano island: stages 11 to 15, ONE connected land like land.js and snow.js, and again no place plays like one there:
//   the jungle ridge (0) --rivers of lava, stepping stones that sink--> the black beach (AT[1]) --waves to ride, a broken ship, a blowhole up
//   onto the headland--> the lighthouse (AT[2]) --a ledge over the sea, zip lines across the bays--> the lava field (AT[3]) --glowing rifts,
//   small volcanoes that throw the car up a stair of terraces--> the crater's edge (AT[4]) --down into it, erupting--> the island in the lava lake (AT[5])
// Everything is in the land's own road coordinates (d along the way, x to its right; the sea is on the right). Pure data and maths, as land.js.
import { makeRoad, mulberry32 } from './places.js';
import { clamp, lerp, ss, bump, n2, span, levelOf, sliceRoad as slice, frameAt, landStage } from './landbase.js';
export { ss, n2 };
export const AT = [0, 520, 1120, 1780, 2560, 3400]; // each stage's camp, and the last stage's goal
export const REACH = 62, HALF = 3.6;
export const STEPS = 11, STAIR = 1946; // the terraces of the lava field: how many, and where the first begins (each 21 m level, then 9 m up)
export const DIP_AT = 5, DIP = 230, stepD = i => STAIR + 30 * i + (i >= DIP_AT ? DIP : 0); // before the sixth the way goes down four steps to a lake of fire: DIP m longer
let M = null;
export function master() {
  if (M) return M;
  return M = makeRoad([{ len: 78, turn: 0, grade: 0 }, { len: 34, turn: 0, grade: -0.13 }, { len: 48, turn: 0.22, grade: -0.1 }, { len: 60, turn: -0.3, grade: -0.1 },
    { len: 50, turn: 0.2, grade: -0.05 }, { len: 60, turn: -0.35, grade: -0.05 }, { len: 60, turn: 0.35, grade: -0.05 }, { len: 50, turn: -0.2, grade: -0.12 }, // 160..380: the old temple
    { len: 60, turn: 0.25, grade: -0.09 }, { len: 56, turn: -0.15, grade: -0.1 }, { len: 46, turn: -0.02, grade: -0.02 }, // ..542: the jungle
    { len: 34, turn: 0, grade: -0.06 }, { len: 90, turn: 0.12, grade: 0 }, { len: 70, turn: 0.16, grade: 0 }, { len: 80, turn: -0.32, grade: 0 }, { len: 70, turn: 0.16, grade: 0 }, { len: 100, turn: -0.2, grade: 0 }, { len: 66, turn: 0.08, grade: 0 }, { len: 56, turn: 0, grade: 0.25 }, { len: 34, turn: 0, grade: 0 }, // 542..1142: the beach (666..886: the village on stilts), and up onto the headland
    { len: 14, turn: 0, grade: -0.022 }, { len: 36, turn: 0.5, grade: -0.022 }, { len: 72, turn: -0.9, grade: -0.022 }, { len: 36, turn: 0.4, grade: -0.022 }, { len: 36, turn: 0, grade: -0.022 }, { len: 36, turn: 0.5, grade: -0.012 }, { len: 72, turn: -0.9, grade: -0.012 }, { len: 36, turn: 0.4, grade: -0.012 }, { len: 76, turn: 0, grade: -0.012 }, { len: 34, turn: 0.52, grade: -0.022 }, { len: 74, turn: -0.92, grade: -0.022 }, { len: 36, turn: 0.4, grade: -0.022 }, { len: 40, turn: 0, grade: -0.022 }, { len: 22, turn: 0, grade: -0.02 }, { len: 38, turn: 0, grade: 0 }, // 1142..1800: the cliff road round three bays
    { len: 40, turn: 0.1, grade: -0.02 }, { len: 60, turn: -0.25, grade: -0.02 }, { len: 46, turn: 0.15, grade: -0.02 }, // 1800..1946: the field
    ...Array.from({ length: STEPS }, (_, i) => [...(i === DIP_AT ? [{ len: 20, turn: 0, grade: 0 }, ...Array.from({ length: 4 }, (_, j) => [{ len: 9, turn: 0, grade: -0.36 }, { len: 21, turn: j % 2 ? 0.07 : -0.07, grade: 0 }]).flat(), { len: 90, turn: 0, grade: 0 }] : []),
      { len: 21, turn: i % 2 ? 0.07 : -0.07, grade: 0 }, { len: 9, turn: 0, grade: 0.36 }]).flat(), { len: 74, turn: 0, grade: 0 }, // 1946..2506: the stair, with the way down to the lake of fire at 2096..2326 in it; 2506..2580 the crater's edge
    { len: 60, turn: 0.3, grade: -0.16 }, { len: 70, turn: -0.5, grade: -0.17 }, { len: 70, turn: 0.5, grade: -0.16 }, { len: 80, turn: -0.45, grade: -0.17 }, { len: 80, turn: 0.4, grade: -0.17 },
    { len: 50, turn: -0.3, grade: -0.12 }, { len: 90, turn: 0.35, grade: -0.2 }, { len: 60, turn: -0.25, grade: -0.02 }, { len: 60, turn: 0.2, grade: -0.12 }, // 2940..3200: the slide of black glass and the horns
    { len: 60, turn: -0.25, grade: -0.15 }, // 2580..3260: down inside the crater
    { len: 60, turn: 0, grade: -0.06 }, { len: 80, turn: 0, grade: -0.03 }, { len: 144, turn: 0, grade: 0 }], []); // 3260..: the causeway and the island
}
const PT = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
export const worldAt = (d, x) => master().point(d, x, 0, PT); // (shared object: read it at once)
export const levelAt = levelOf(master, -3400);
const PADS = [[0, 26, 24], [520, 20, 26], [1120, 18, 26], [1780, 20, 28], [2542, 30, 30], [3400, 34, 30]]; // flat ground at the places
export const calmAt = (d, x) => { let c = 1; for (const [pd, l, w] of PADS) c = Math.min(c, ss(Math.max((Math.abs(d - pd) - l * 0.62) / (l * 0.5), (Math.abs(x) - w * 0.7) / (w * 0.45)))); return c; };

/* ---- where one is: 0..1 ---- */
export const inJungle = d => 1 - ss((d - 532) / 34), onBeach = d => span(d, 532, 34, 1080, 22), onCliff = d => span(d, 1084, 24, 1752, 24), onField = d => span(d, 1760, 24, 2540, 20), inCrater = d => ss((d - 2572) / 26), atLake = d => ss((d - 3286) / 26);

/* ---- lava right across the way: [d, width, the x of a bridge of rock or null] ---- */
export const LAVAS = [[80, 11, null], [142, 16, 21], [426, 21, null], [482, 25, -21], [1922, 25, null], [2680, 10, null], [2885, 9, null], [3250, 10, null],
  [214, 14, null], [2282, 34, 9.5], [3108, 18, 15.5]]; // (put in later: the temple's moat, the lake of fire below the stair, the channel at the foot of the slide)
export const JUNGLE_RIVERS = [0, 1, 8, 2, 3], CRATER_RIVERS = [5, 6, 7, 10];
export const lavaD = (i, x) => LAVAS[i][0] + (3.2 * (n2(x / 7, i * 3, 83) - n2(0, i * 3, 83)) + 0.1 * x * (i % 2 ? 1 : -1)) * ss((Math.abs(x) - 6) / 10);
export const lavaLip = (i, x) => lavaD(i, x) - LAVAS[i][1] / 2 - 0.7;
export const lavaMask = (d, x) => { let m = 0; for (let i = 0; i < LAVAS.length; i++) { const [rd, w, by] = LAVAS[i]; if (Math.abs(d - rd) > w / 2 + 13) continue; m = Math.max(m, ss((w / 2 + 0.7 - Math.abs(d - lavaD(i, x))) / 1.4) * (by === null ? 1 : 1 - Math.min(1, 1.35 * bump(x, by, 8)))); } return m; };
export const lavaY = i => { const R = master(), [d, w] = LAVAS[i]; return Math.min(R.H(d - w / 2), R.H(d + w / 2)) - 1.5; }; // the lava's own height in river i
const bankY = (i, d) => { const R = master(), [c, w] = LAVAS[i], a = c - w / 2 - 1, b = c + w / 2 + 1; return lerp(R.H(a), R.H(b), clamp((d - a) / (b - a), 0, 1)); }; // the ground the river was cut into
/* ---- the narrow glowing rifts of the field ---- */
export const RIFTS = [[1826, 3.2], [1850, 3.6], [1876, 4]], riftD = (i, x) => RIFTS[i][0] + 5 * (n2(x / 6, i * 7, 84) - n2(0, i * 7, 84)) + 0.22 * x * (i % 2 ? 1 : -1);
export const riftMask = (d, x) => { let m = 0; for (let i = 0; i < RIFTS.length; i++) if (Math.abs(d - RIFTS[i][0]) < 26) m = Math.max(m, ss((RIFTS[i][1] / 2 + 0.4 - Math.abs(d - riftD(i, x))) / 0.8)); return m; };

/* ---- two streams of lava that run down beside the stair, terrace by terrace, into the wide river; the small volcanoes one hops between ---- */
export const STREAM = { d0: 1931, d1: 2502, x0: 15.2, x1: 25 }; export const streamOn = d => ss((d - STREAM.d0) / 3) * (1 - ss((d - STREAM.d1) / 3));
export const streamMask = (d, x) => { const ax = Math.abs(x); return ax < STREAM.x0 || ax > STREAM.x1 + 1.4 ? 0 : streamOn(d) * ss((ax - STREAM.x0) / 1.1) * (1 - ss((ax - STREAM.x1) / 1.4)); };
export const streamY = d => master().H(d) - 0.55; // the melt's own height
export const CHAIN = [0, 3, 4.6, 2, -1.4, -4.4, -4, -0.8, 2.6, 4.4, 1.4]; // how far to the right the volcano stands on each terrace
/* ---- the beach: soft dry sand, the wet edge, the sea ---- */
const BEACH_D = 890, FALL = 1.15; // the sea lies this much lower than the way along the beach
export const seaY = () => master().H(BEACH_D) - FALL;
export const shoreX = d => 15 + 3.4 * (n2(d / 26, 3, 85) - 0.5) * 2;
const beachY = (d, x) => { const s = shoreX(d); return x < 4 ? 0 : x < s ? -FALL * ((x - 4) / (s - 4)) ** 1.15 : -FALL - 0.11 * (x - s) - 0.0012 * (x - s) ** 2; }; // over the way, as it falls to the water
/* ---- the cliff road: a wall of rock on the left, the edge on the right ---- */
const BAY_R = 8.6; export const BRIDGE_W = 4.4; // the edge this far from the middle; half a rope bridge's width
export const edgeR = d => BAY_R + 0.8 * n2(d / 11, 3, 86) + 16 * Math.max(1 - ss((d - 1168) / 36), ss((d - 1730) / 26)), wallL = d => 9.1 + 1.2 * n2(d / 26, 5, 87) + 16 * Math.max(1 - ss((d - 1168) / 36), ss((d - 1732) / 26)); // (the headland is broad: room for a launch at an angle)
// Before the rock on the outside of the bend that ends at each bridge stands a rail of logs (a fast car glances off it, where it
// would climb the rock and turn over); from its end a rope leads on to the bridge, and one along the edge on the other side.
export const RAIL_X = -8.1, railAt = a => { const M = master(); let e = a - 40; for (let d = a - 70; d < a - 30; d++) if (M.TH(d) < M.TH(e) - 0.002) e = d; return [e - 42, e]; }; // from, to
export const leadOf = (a, s) => [...[0, 0.25, 0.5, 0.75, 1].map(u => [(s < 0 ? railAt(a)[1] : a - 34) * (1 - u) + (a - 26) * u, s < 0 ? RAIL_X : 8.1 - 0.4 * u]), [a + 0.6, s * (BRIDGE_W + 0.18)]]; // (the last end stands inside the bridge's own rope)
export const BRIDGES = [[1498, 1532], [1306, 1331], [1707, 1733]]; // where the road is a rope bridge over a cleft
export const cleftAt = d => Math.max(...BRIDGES.map(([a, b]) => ss((d - a) / 1.6) * (1 - ss((d - b + 1.6) / 1.6))));
/* ---- the crater ---- */
export const SLIDE = [2988, 3084], onSlide = (d, x) => span(d, SLIDE[0], 10, SLIDE[1], 8) * (1 - ss((Math.abs(x - laneAt(d)) - 9.4) / 1.4)); // a slope of black glass
export const NECK = AT[4] + 390, laneAt = d => 4.3 * Math.sin((d - AT[4]) / 34) + 0.8 * Math.sin((d - AT[4]) / 13 + 2);
export const lakeY = () => master().H(3360) - 2.6, causeW = d => lerp(9.5, 27, ss((d - 3346) / 30)) + 1.4 * (n2(d / 7, 1, 88) - 0.5); // the lava lake, and half the width of what leads out into it

export function heightAt(d, x) {
  const R = master(), ax = Math.abs(x), p = worldAt(d, x), X = p.x, Z = p.z, calm = calmAt(d, x), H = R.H(d);
  const zj = inJungle(d), zb = onBeach(d), zc = onCliff(d), zf = onField(d), zk = inCrater(d);
  let y = H; const off = ss((ax - HALF - 1.2) / 9) * calm;
  if (off > 0) y += off * ((n2(X / 27, Z / 27, 80) - 0.45) * (2.6 * zj + 1.2 * zb + 1.6 * zf + 2.4 * zk) + (n2(X / 8, Z / 8, 81) - 0.5) * (0.5 * zj + 0.3 * zb + 0.7 * zf + 0.8 * zk));
  if (zj > 0) { const e = Math.max(0, ax - 30); y += zj * 0.014 * e * e; } // the jungle's valley
  if (zb > 0) { const g = Math.max(0, -x - 17), q = x > 4 ? beachY(d, x) * calm : 0; y += zb * (q + Math.min(16, 0.2 * g + 0.012 * g * g)); } // dunes on the left run up to the trees
  if (zf > 0) { const e = Math.max(0, ax - 26); y += zf * (0.24 * e + (n2(X / 3.1, Z / 3.1, 82) - 0.5) * (ax < 5 ? 0.13 : 0.3) * calm); } // ropy lava: rough all over, less where the way goes
  if (zk > 0) { const q = Math.max(0, ax - 19); y += zk * (1 - atLake(d)) * Math.min(0.5 * q, 13 + 0.12 * q); y += bump(d, NECK, 16) * 11 * ss((ax - 12.5) / 4.5); }
  if (zj > 0 && x < -8 && x > -30) y = lerp(y, H, (1 - ss((Math.abs(x + 19) - 5) / 4)) * ss((d - 394) / 9) * (1 - ss((d - 451) / 9))); // a level way to the fallen giant and on from it
  if (ax > 11 && ax < 31 && streamOn(d) > 0) { y = lerp(y, H, streamOn(d) * ss((ax - 11) / 2.6) * (1 - ss((ax - 27) / 4))); y -= 1.8 * streamMask(d, x); } // level banks, and the bed of the stream
  for (let i = 0; i < LAVAS.length; i++) { const [c, w] = LAVAS[i], u = Math.abs(d - lavaD(i, x)) - w / 2; if (u > 13) continue; const k = 1 - ss((u - 2.5) / 9); if (k > 0) y = lerp(y, bankY(i, d) + (ax > 40 ? 0.1 * (ax - 40) : 0), k); } // level banks
  const m = lavaMask(d, x); if (m > 0) y -= 5.5 * m;
  const f = riftMask(d, x); if (f > 0) y -= 4 * f;
  if (zc > 0) { const e = edgeR(d), w = wallL(d), top = levelAt(Z) + 15 + 4 * n2(X / 24, Z / 24, 89) + 1.5 * n2(X / 7, Z / 7, 90), sea = seaY() - 7;
    let q = H + 0.42 * ss((x - e + 2.1) / 1.5) * calm; // a low lip along the edge
    q = lerp(q, H - 24 * cleftAt(d), cleftAt(d)); q = Math.max(q, sea);
    if (x > e) q = lerp(q, sea, ss((x - e - 0.2) / 2.6)); if (-x > w) q = lerp(q, top, ss((-x - w) / 4.2));
    y = lerp(y, q, zc); }
  const zl = atLake(d); if (zl > 0) { const u = ax - causeW(d); y = lerp(y, lerp(H + 0.25 * (n2(X / 5, Z / 5, 91) - 0.5) * ss((ax - 5) / 3) * calm, lakeY() - 4, ss(u / 3)), zl); }
  return y;
}
// how much of each ground shows (they add to 1): the jungle's floor, bare earth, black sand and ash, dark rock; the same shares decide how the car rolls
export function groundMix(d, x) {
  const p = worldAt(d, x), X = p.x, Z = p.z, ax = Math.abs(x), n = n2(X / 13, Z / 13, 92), q = n2(X / 5, Z / 5, 93), way = 1 - ss((ax - HALF) / 1.6), zj = inJungle(d), zb = onBeach(d), zc = onCliff(d), zk = inCrater(d), zf = ss((d - 1760) / 24) * (1 - zk);
  let earth = zj * Math.max(way, 0.8 * ss((n - 0.62) / 0.1)), sand = 0, rock = 0;
  for (let i = 0; i < LAVAS.length; i++) { const u = Math.abs(d - lavaD(i, x)) - LAVAS[i][1] / 2; if (u < 6) rock = Math.max(rock, 1 - ss((u - 1.5) / 3.5)); } // scorched banks
  if (zb > 0) { sand = zb * (1 - ss((-x - 19 + 6 * (n - 0.5)) / 5)); }
  if (zc > 0) { const e = edgeR(d), w = wallL(d); rock = Math.max(rock, zc * Math.max(ss((x - e + 0.7) / 1), ss((-x - w + 0.4) / 1) * (1 - ss((-x - w - 5) / 3) * ss((q - 0.35) / 0.2)), ss(cleftAt(d) * 3), 0.7 * ss((n - 0.6) / 0.1))); earth = Math.max(earth, zc * (1 - ss((x - e + 0.6) / 0.8)) * (1 - ss((-x - w + 0.8) / 0.8))); }
  if (zf > 0) { rock = Math.max(rock, zf); sand = Math.max(sand, zf * 0.8 * ss((n - 0.6) / 0.1) * ss((ax - 4) / 3)); rock = Math.max(rock * (1 - sand), 0); }
  if (zk > 0) { sand = Math.max(sand, zk * (0.35 + 0.65 * (1 - ss((Math.abs(x - laneAt(d)) - 4.5) / 3)))); rock = Math.max(rock, zk * ss((n - 0.45) / 0.15) * ss((Math.abs(x - laneAt(d)) - 4) / 3), atLake(d) * ss((ax - causeW(d) + 3) / 2)); }
  rock = clamp(rock, 0, 1); sand = clamp(sand, 0, 1) * (1 - rock); earth = clamp(earth, 0, 1) * (1 - rock) * (1 - sand);
  const rest = Math.max(0, 1 - earth - sand - rock), burnt = Math.max(zk, zf); // (nothing green grows on the lava field or in the crater: ash and cinders)
  return [rest * (1 - burnt), earth, sand + 0.6 * rest * burnt, rock + 0.4 * rest * burnt];
}
export const wetAt = (d, x) => onBeach(d) * ss((x - shoreX(d) + 5.6) / 1.2); // the sand the waves have wetted
const bendy = d => onCliff(d) > 0.6 && Math.abs(master().TH(d + 6) - master().TH(d - 6)) > 0.09;
export function surfaceAt(d, x) {
  if (Math.abs(x) < BRIDGE_W + 0.6 && cleftAt(d) > 0 || I0().trunk && Math.abs(x + 19) < 2.4 && Math.abs(d - I0().trunk.d) < I0().trunk.len / 2) return 'dirt'; // (planks, the trunk)
  if (onBeach(d) > 0.5 && x > shoreX(d) + 0.6) return 'shallow'; if (wetAt(d, x) > 0.5) return 'wetsand';
  if (x > -wallL(d) + 0.6 && x < edgeR(d) - 0.4 && bendy(d)) return 'ledge';
  if (onSlide(d, x) > 0.5) return 'glass';
  const w = groundMix(d, x), i = w.indexOf(Math.max(...w)); return i === 0 ? 'leaf' : i === 1 ? 'dirt' : i === 2 ? (inCrater(d) > 0.5 ? 'ash' : 'blacksand') : d > 1772 && inCrater(d) < 0.5 ? 'crust' : 'rock'; }

/* ---- the things on the land ---- */
let ITEMS = null; const I0 = () => ITEMS || {};
const BALLS = [268, 298]; // where the stone balls cross the temple's court
export const WRECK = { d: 938, x: -1.5, gap: 4.4, len: 15 }; // the broken ship: the way goes between its two halves
export function items() {
  if (ITEMS) return ITEMS;
  const r = mulberry32(20261224), I = { ramps: [], crates: [], cones: [], rocks: [], trees: [], solids: [], coins: [[], [], [], [], []], movers: [], signs: [], pads: [], jets: [], floats: [], waves: [], zips: [], domes: [], vents: [], crabs: [], parrots: [], dolphins: [], huts: [], stacks: [], snags: [], lamps: [], boats: [], ferns: [] };
  const ramp = (d, x, w, len, h, kind) => I.ramps.push({ d, x, w, len, h, kind }), c = (kind, d, x, o = {}) => I.crates.push({ kind, d, x, n: 1, ...o });
  const box = (d, x, hx, hy, hz, kind = 'building', yaw = 0, up = hy) => I.solids.push({ d, x, yaw, hx, hy, hz, up, kind }), post = (d, x, rad, h, kind = 'building') => I.solids.push({ d, x, r: rad, h, kind }), stone = (d, x, s) => I.rocks.push({ d, x, s, k: r(), ry: r() * 6.28 });
  const hut = (d, x, hx, hz, yaw, look) => { I.huts.push({ d, x, hx, hz, yaw, look }); box(d, x, hx, 1.6, hz, 'building', yaw); };
  /* 11: the jungle. The balloon that brought the inventor, a ramp and stepping stones at every river of lava */
  I.balloon = { d: -9, x: 15.5, yaw: 0.5 }; box(-9, 15.5, 1.1, 0.8, 1.1, 'building', 0.5);
  for (const i of JUNGLE_RIVERS) { const w = LAVAS[i][1], n = Math.ceil(w / 4.7); ramp(lavaLip(i, 0) - 7.2, 0, 7.6, 7.2, i > 3 ? 0.9 : 0.7 + 0.12 * i, i > 3 ? 'slab' : 'plank');
    for (const x of [-10.5, 10.5]) for (let j = 0; j < n; j++) I.floats.push({ d: lavaD(i, x) - w / 2 + (j + 0.5) * w / n, x: x + (j % 2 ? 0.5 : -0.5), hx: 2.5, hz: w / n / 2 - 0.35, wait: 0.3, v: 1.5, river: i }); }
  // a fallen giant to drive across on: its top a little over the banks, sinking into them at both ends (short lengths, so that it follows the slope)
  { const c0 = lavaD(2, -19), n = 15, len = 31; I.trunk = { d: c0, x: -19, len, r: 2.2, top: [] }; for (let j = 0; j < n; j++) { const d = c0 - len / 2 + (j + 0.5) * len / n, u = Math.abs(j - 7) / 7, top = bankY(2, d) + 0.07 - 0.12 * u ** 3; I.trunk.top.push([d, top]); box(d, -19, 2.2, 0.5, len / n / 2 + 0.06, 'bridge', 0, top - 0.5 - heightAt(d, -19)); } }
  for (const [d, x, yaw] of [[50, 1.6, 0.4], [60, -4.6, 1.2], [104, 1.4, 0.3], [106, 3.2, 0.9], [120, -2.4, 0.5], [392, 1.2, 1.1], [406, -2.6, 0.2], [452, 2.4, 0.7], [460, -5, 1.4], [504, 1.8, 0.4]]) c('log', d, x, { yaw });
  for (const [d, x] of [[55, 3.4], [56.2, 4.8], [96, -2.4], [97.2, -3.8], [98, -2], [380, -2.2], [381.2, -3.6], [384, 4], [400, 3.4], [401, 4.8], [444, -1.6], [445, -3], [446.4, -1.8], [460, 5], [500, -3.6], [501, -5]]) c('coco', d, x);
  for (const [d, x, n] of [[34, 6.2, 2], [35, 7.2, 1], [112, -6, 1], [410, 6, 2]]) c('barrel', d, x, { n });
  for (const [d, x, s] of [[56, 13, 1.2], [68, -15, 1.4], [98, 18, 1.5], [116, -16, 1.2], [128, 14, 1.3], [386, -15, 1.4], [398, 16, 1.6], [410, -14, 1.2], [450, 15, 1.4], [460, -15, 1.3], [504, 15, 1.4], [508, -16, 1.5]]) stone(d, x, s);
  // the old temple in the jungle: a moat of lava, a court of broken columns with great stone heads to steer between and two stone balls that roll across, its gate, and a broken stair to fly off
  I.columns = []; for (let d = 180; d <= 326; d += 12.2) for (const s of [-1, 1]) { const x = s * (9.6 + 0.5 * Math.sin(d)); if (Math.abs(d - 218) < 24 || BALLS.some(q => Math.abs(d - q) < 7)) continue; I.columns.push({ d, x, h: 1.6 + 4.6 * n2(d / 5, s * 4, 94) }); } for (const q of I.columns) post(q.d, q.x, 0.62, q.h);
  I.heads = [[250, -6.7, 0.5], [283, 5.0, -0.5], [312, -6.6, 0.4]].map(([d, x, yaw]) => ({ d, x, yaw })); for (const q of I.heads) box(q.d, q.x, 1.15, 1.7, 1.15, 'building', q.yaw);
  I.movers.push(...BALLS.map((d, i) => ({ kind: 'boulder', look: 'ball', d, x: i ? -17 : 17, r: 1.25, trigger: d - 58, path: { dd: 5, dx: i ? 34 : -34, t: 3.0 } })));
  I.arch = { d: 340, w: 6.6, h: 7 }; for (const s of [-1, 1]) box(340, s * 7.6, 1.0, 3.5, 1.2); ramp(350, 0, 7, 7, 1.5, 'slab');
  for (const [d, x] of [[196, -5], [197.4, -6], [236, 4], [237.2, 5.2], [262, -2.6], [299, 5], [300.2, 6.2], [326, 4.4]]) c('coco', d, x); for (const [d, x, yaw] of [[164, -2.6, 0.9], [190, 2.4, 0.6], [244, 5.4, 1.2], [372, -3.4, 0.4]]) c('log', d, x, { yaw }); c('barrel', 332, -4.6, { n: 2 });
  I.parrots = [{ d: 252, x: 8, n: 5 }, { d: 318, x: -8, n: 6 }, { d: 58, x: 9, n: 5 }, { d: 122, x: -9, n: 6 }, { d: 404, x: 10, n: 5 }, { d: 464, x: -10, n: 7 }, { d: 550, x: -14, n: 5 }];
  /* 12: the beach. Boats at the landing, the wreck, driftwood; three waves; the blowholes at the foot of the headland */
  hut(510, -16, 2.8, 3.4, 0.2, 'boathouse'); I.boats = [{ d: 536, x: -13, yaw: 0.6 }, { d: 543, x: -17, yaw: 0.2 }, { d: 529, x: 13, yaw: 1.2 }]; for (const q of I.boats) box(q.d, q.x, 0.8, 0.45, 2, 'building', q.yaw);
  I.waves = [[572, 586, 644], [902, 918, 972], [996, 1004, 1040], [670, 684, 756], [796, 810, 872]].map(([at, d0, d1]) => ({ at, d0, d1, x0: 5.5, v: 19 }));
  { const { d, x, gap, len } = WRECK; for (const s of [-1, 1]) { // each half in two parts: the broad stern, and the bow, narrower and close to the way
      const a = s * 0.09, bow = s, part = (l, side, hx, hz) => box(d + (s > 0 ? 3 : -2) + Math.cos(a) * l - Math.sin(a) * side, x + s * (gap + 2.1) - Math.sin(a) * l + Math.cos(a) * side, hx, 2.3, hz, 'wreck', a);
      part(-bow * 0.19 * len, 0, 2.1, 0.31 * len); part(bow * 0.31 * len, -s * 0.65, 1.45, 0.19 * len); } }
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * Math.PI, q = 1.3 + 0.9 * ((i * 5) % 4) / 3; post(STREAM.d1 + 0.6 + 2.6 * Math.cos(a), s * (20 + 6.8 * Math.sin(a)), q * 0.55, q * 1.1, 'cliff'); } // 14: the rocks the streams well up from (volcanothings.js)
  ramp(911, -9.5, 4.8, 6.4, 1.5, 'plank'); ramp(640, -5, 5, 6, 1.3, 'plank'); ramp(1006, 0, 6, 6.4, 1.3, 'plank');
  for (const [d, x, yaw] of [[572, 1.2, 0.8], [592, -2, 0.3], [594, -3.8, 1.3], [616, 2, 1.0], [624, 8.2, 0.4], [656, 1.4, 0.6], [892, -2.6, 1.2], [958, 2.2, 0.5], [970, -2, 0.9], [992, 7.4, 0.3], [1024, -2.6, 1.1], [1092, 2.4, 0.2]]) c('log', d, x, { yaw });
  for (const [d, x, n] of [[604, 3.2, 1], [605, 4.4, 1], [664, -6.2, 2], [954, -3.6, 1], [955.2, -5, 2], [984, 2.2, 1], [1064, -2.2, 1], [1065.2, -3.4, 2]]) c('barrel', d, x, { n });
  for (const [d, x] of [[560, -2], [561, -3.4], [628, -8], [629, -7], [648, 5], [902, 4.4], [903, 5.4], [974, 5.2], [1028, 4.8], [1029, 5.8]]) c('coco', d, x);
  I.stacks = [[582, 30, 3.4, 9], [630, 36, 4.4, 13], [892, 29, 2.6, 6], [960, 34, 4, 11], [1014, 30, 3.2, 8], [1040, 38, 5, 14]].map(([d, x, k, h]) => ({ d, x, r: k, h })); for (const q of I.stacks) post(q.d, q.x, q.r * 0.85, q.h, 'cliff'); // rocks standing in the sea
  for (const [d, x, s] of [[586, -13, 1.2], [618, -15, 1.4], [650, -14, 1.1], [898, -16, 1.5], [980, -13, 1.3], [1000, -15, 1.5], [1032, -11, 1.3], [1044, 11, 1.2]]) stone(d, x, s);
  // the fishermen's village: huts on legs, a boardwalk over the sand with a jump at its end, and a whale the tide has left: over its back, and up on its breath
  for (const [d, x, yaw] of [[700, -16.5, 0.12], [722, -17.5, -0.1], [744, -16.5, 0.08], [768, -17, -0.12]]) hut(d, x, 2.7, 3.1, yaw, 'stilts');
  { I.pier = { d0: 698, d1: 738, x: -9, w: 5.6, up: 1.25 }; ramp(690, -9, 5.6, 8, 1.27, 'plank'); for (let d = 699; d < 738; d += 2) box(d, -9, 2.8, 0.14, 1.03, 'bridge', 0, master().H(d) + 1.25 - 0.14 - heightAt(d, -9)); for (let d = 700; d < 738; d += 6) for (const s of [-1, 1]) post(d, -9 + s * 3.0, 0.14, 2.3); }
  I.whale = { d: 826, x: 4.6 }; ramp(821, 4.6, 4.4, 8.4, 1.7, 'whale'); I.jets.push({ d: 828.2, x: 4.6, r: 1.8, v: 15, sea: true, whale: true }); ramp(784, -4.4, 5, 6, 1.3, 'plank');
  for (const [d, x, yaw] of [[676, 2.2, 0.4], [764, -2.4, 0.9], [766, 3.4, 0.2], [808, -5.8, 1.1], [852, -2.6, 0.6], [872, 2.8, 0.3]]) c('log', d, x, { yaw }); for (const [d, x, n] of [[690, 1.4, 1], [712, 0.6, 2], [713.4, 2.2, 1], [758, -5.6, 2], [796, 1.2, 1], [846, -6.2, 2], [860, 1.6, 1]]) c('barrel', d, x, { n }); for (const [d, x] of [[684, 5], [685, 6], [728, 5.4], [776, 3.8], [777, 5], [866, -4.4]]) c('coco', d, x);
  for (const [d, x, s] of [[680, -13, 1.3], [790, -14, 1.4], [814, -12.5, 1.2], [842, -15, 1.5], [868, -13, 1.2]]) stone(d, x, s);
  for (const x of [-5.4, -1.8, 1.8, 5.4, 9]) I.jets.push({ d: 1037 + Math.abs(x - 1.8) * 0.25, x, r: 1.7, v: 17.5, sea: true });
  I.crabs = [{ d: 688, x: 9.5, n: 8 }, { d: 760, x: 9.5, n: 9 }, { d: 856, x: 9, n: 7 }, { d: 576, x: 9, n: 8 }, { d: 612, x: 10, n: 9 }, { d: 644, x: 8.5, n: 7 }, { d: 922, x: 10.5, n: 9 }, { d: 966, x: 9.5, n: 8 }, { d: 1024, x: 9, n: 7 }];
  /* 13: the cliff road. A lighthouse on the headland; rails that give; rock-falls to steer round; two bays, two lines across them */
  I.lighthouse = { d: 1104, x: -17 }; post(1104, -17, 2.3, 17); hut(1136, -17, 2.8, 3.2, 0.15, 'keeper');
  I.zips = [{ d0: 1364, x0: 8.4, d1: 1460, x1: 1.6, v: 27 }, { d0: 1186, x0: 8.4, d1: 1278, x1: 1.6, v: 26 }, { d0: 1578, x0: 5.6, d1: 1674, x1: 1.6, v: 26 }];
  I.zips.forEach((z, i) => I.solids.push({ d: z.d0, x: z.x0 + 3.1, r: 0.17, h: 3.4, kind: 'building', zip: i })); // the post each line starts from (its far end hangs from the cliff)
  for (const [a, b] of BRIDGES) { for (let d = a - 0.6; d < b + 1.6; d += 1.1) box(d, 0, BRIDGE_W + 0.6, 0.14, 0.58, 'bridge', 0, master().H(d) - 0.14 - heightAt(d, 0)); for (const d of [a - 0.6, b + 0.6]) for (const s of [-1, 1]) post(d, s * (BRIDGE_W + 0.66), 0.18, 1.7);
    // the ropes hold a car that drifts against them; before the bridge they stand wide and lead it on
    // fence: boxes from point to point of the land itself (a road's bend is no straight line between them). A piece runs on past its end only where the next one turns towards the car, so that no end stands out to catch on
    const fence = (pts, s, hx) => { const M = master(), P = pts.map(([d, x]) => M.point(d, x, 0, { set(X, y, Z) { return [X, Z]; } })), T = P.slice(1).map((p, i) => Math.atan2(P[i][0] - p[0], P[i][1] - p[1]));
      T.forEach((t, i) => { const e = i + 1 < T.length && (T[i + 1] - t) * s > 0 ? 0.4 : 0, L = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) + e, X = P[i][0] - Math.sin(t) * L / 2, Z = P[i][1] - Math.cos(t) * L / 2; let d = (pts[i][0] + pts[i + 1][0]) / 2, x = 0;
        for (let k = 0; k < 6; k++) { const a = M.TH(d), ex = X - M.at(M.px, d), ez = Z - M.at(M.pz, d); d -= ex * Math.sin(a) + ez * Math.cos(a); x = ex * Math.cos(a) - ez * Math.sin(a); }
        box(d, x, hx, 0.85, L / 2, 'rope', t - M.TH(d), 0.85 + M.H(d) - heightAt(d, x)); }); };
    for (const s of [-1, 1]) { const rope = (d0, x0, d1, x1) => box((d0 + d1) / 2, (x0 + x1) / 2, 0.1, 0.85, Math.hypot(d1 - d0, x1 - x0) / 2, 'rope', Math.atan2(-(x1 - x0), d1 - d0), 0.85 + master().H((d0 + d1) / 2) - heightAt((d0 + d1) / 2, (x0 + x1) / 2)), X = s * (BRIDGE_W + 0.34); rope(a + 0.4, X, b + 0.6, X); const pts = leadOf(a, s); fence(pts, s, 0.1); if (s > 0) post(pts[0][0], pts[0][1], 0.18, 1.7); else { const [f, t] = railAt(a), q = []; for (let d = f; d <= t; d += 3) q.push([d, RAIL_X]); fence(q, s, 0.16); } } }
  for (let d = 1156; d < 1728; d += 2.9) if (BRIDGES.every(([a, b]) => d < a - 37 || d > b + 4) && I.zips.every(z => Math.abs(d - z.d0) > 7 && Math.abs(d - z.d1) > 5) && (d * 7.13) % 1 > 0.3) c('rail', d, edgeR(d) - 1.7, { yaw: Math.PI / 2 });
  for (const [d, x, s] of [[1164, -5.2, 0.8], [1202, -4.8, 1.0], [1204.4, -6.4, 1.2], [1230, -2.8, 0.8], [1252, -1.5, 0.9], [1596, -6, 1.0], [1598.4, -7.6, 1.2], [1622, -2.8, 0.8], [1648, -2.4, 1.0], [1748, -5.4, 1.0], [1752, 7.4, 1.2]]) stone(d, x, s);
  for (const [d, x, n] of [[1174, -1.2, 1], [1216, 1.6, 1], [1217, 2.8, 1], [1270, -1, 2], [1568, 1.8, 1], [1610, 1.2, 2], [1636, -1, 1], [1637.2, -2.2, 1], [1749, 3.2, 2], [1750, 4.4, 1]]) c('barrel', d, x, { n });
  for (const [d, x, yaw] of [[1240, 2.8, 0.7], [1560, -3.6, 1.1], [1658, 3, 0.5], [1744, -3.8, 0.9]]) c('log', d, x, { yaw });
  I.movers.push(...[[1388, 1.1], [1372, 0.95], [1556, 1.2]].map(([d, rad]) => ({ kind: 'boulder', d, x: -8, r: rad, trigger: d - 60, path: { dd: 7, dx: 24, t: 2.7 } }))); // stones that come down from the wall and go over the edge
  I.seaArch = { d: 1488 };
  for (const [d, x, n] of [[1354, 1.8, 1], [1412, -1.4, 1], [1413, -2.6, 1], [1452, 2, 2], [1541, 2.6, 1]]) c('barrel', d, x, { n }); c('log', 1400, 3, { yaw: 0.8 }); c('log', 1466, -3.4, { yaw: 0.5 }); for (const [d, x, s] of [[1344, -5.2, 0.9], [1418, -2.6, 1.0], [1541, -5.4, 1.0]]) stone(d, x, s);
  I.falls = [{ d: 1232 }, { d: 1626 }]; // waterfalls that leap from the top of the wall right over the road
  I.dolphins = [{ d: 1410, x: 36, at: 1350 }, { d: 1440, x: 42, at: 1382 }, { d: 1210, x: 34, at: 1156 }, { d: 1240, x: 40, at: 1182 }, { d: 1604, x: 34, at: 1556 }, { d: 1632, x: 42, at: 1580 }, { d: 650, x: 40, at: 600 }, { d: 980, x: 42, at: 940 }];
  /* 14: the lava field. Small volcanoes that throw up whoever drives over them: by the rifts, along the wide river, one on each terrace of
     the stair for hopping from one to the next, and a great one at the top that throws the car over the goal. go: at least this fast forward */
  hut(1764, -17, 2.8, 3.2, -0.2, 'post'); const cone = (d, x, v, rad, more) => I.domes.push({ d, x, r: rad, v, ...more });
  for (const [i, x, rad] of [[0, -3.6, 1.7], [0, 5.2, 1.7], [1, 2.8, 1.9], [2, -2.8, 1.9], [2, 5.8, 1.7]]) cone(riftD(i, x) - 4.7, x, 5.6, rad);
  for (const [x, v, rad] of [[-5.8, 8.6, 2.2], [0, 9, 2.6], [5.8, 8.6, 2.2]]) cone(lavaLip(4, x) - rad - 0.9, x, v, rad); for (const [d, x] of [[1914, 0], [1923, -3.6], [1923, 3.6], [1931, 0]]) I.vents.push({ d, x, r: 4.6, top: 7 });
  CHAIN.forEach((x, i) => cone(stepD(i) + 17.4, x, 9.2, 2.1)); for (const [i, x] of [[2, -5.4], [5, 4.2], [8, -6]]) cone(stepD(i) + 17.4, x, 7.4, 1.6);
  { const D = stepD(DIP_AT) - DIP; for (let j = 0; j < 4; j++) I.vents.push({ d: D + 34 + 30 * j, x: j % 2 ? 3.2 : -3.2, r: 4.6, top: 6 }); // hot air under every step down holds a flying car up
    for (const [x, v, rad] of [[-5.6, 9.4, 2.3], [0, 10, 2.6]]) cone(lavaLip(9, x) - rad - 0.9, x, v, rad); for (const [k, x] of [[-8, -2.6], [2, -1.6], [11, 0]]) I.vents.push({ d: LAVAS[9][0] + k, x, r: 4.8, top: 7 }); }
  for (const [k, x] of [[176, -4.4], [186, -4.3], [196, -3.9]]) I.vents.push({ d: STAIR + DIP + k, x, r: 4.6, top: 8 }); // hot air to be carried along by from the sixth
  cone(STAIR + DIP + 339, 0, 14, 3.8, { go: 18 });
  for (const i of [1, 3, 5, 7, 9]) I.pads.push({ d: stepD(i) + 4, x: CHAIN[i] > 0 ? -3.4 : 3.4, w: 3.2, len: 4.5, dv: 3.5, gas: true });
  for (const [d, x, yaw] of [[1810, 4.6, 0.3], [1811.6, 6, 0.8], [1838, -1.4, 0.5], [1839.4, -2.8, 0.3], [1864, 1.2, 0.2], [1865.4, -5.4, 0.9], [1892, -1.4, 0.6], [1893.6, -2.8, 0.2], [1896, 4.8, 0.4], [1944, 1.4, 0.5], [1945.5, 2.8, 0.1], [2510, -6.6, 0.5], [2511.4, -8, 0.2], [2536, 7, 0.8]]) c('cinder', d, x, { yaw });
  for (const [d, x, yaw] of [[2106, 3.4, 0.4], [2133, 4.6, 0.3], [2134.4, -4.8, 0.7], [2164, -4.4, 0.2], [2193, 4.8, 0.6], [2194.4, 6, 0.1], [2228, -5.4, 0.8], [2238, 3.6, 0.3], [2307, 4.4, 0.2], [2314, -4.6, 0.5]]) c('cinder', d, x, { yaw });
  CHAIN.forEach((x, i) => { const d = stepD(i) + 10.6, s = x > 0 ? -1 : 1; c('cinder', d, x + s * 4.6, { yaw: i * 0.7 }); c('cinder', d + 1.4, x + s * 6, { yaw: i }); });
  for (const [d, x, s] of [[1804, -14, 1.4], [1832, 13, 1.3], [1858, -13, 1.5], [1886, 14, 1.4], [1956, -12, 1.3], [1986, 12, 1.4], [2016, -13, 1.2], [2046, 13, 1.5], [2076, -12, 1.3], [2336, 12, 1.4], [2366, -13, 1.4], [2396, 12, 1.2], [2426, -13, 1.4], [2456, 12, 1.3], [2486, -12, 1.5]]) stone(d, x, s);
  const BOMB_R = [1.3, 1.5, 1.8, 1.4];
  /* 15: down into the crater. Bombs that fall on marked spots, fountains beside the way, boulders, one wall of basalt */
  const A = AT[4]; hut(2542, -17.5, 2.6, 3, 0.1, 'post'); for (const i of CRATER_RIVERS) { ramp(lavaLip(i, 0) - 6.4, 0, 8.4, 6.4, i > 7 ? 1.5 : 0.9, 'slab'); ramp(lavaLip(i, i % 2 ? 11.6 : -11.6) - 6.4, i % 2 ? 11.6 : -11.6, 6, 6.4, 0.9, 'slab'); }
  ramp(A + 70, -5, 6, 6.4, 1.4, 'slab'); ramp(A + 196, 5, 6, 6.4, 1.5, 'slab'); ramp(A + 462, laneAt(A + 462) - 4.6, 5.4, 6, 1.1, 'slab'); ramp(A + 492, laneAt(A + 492) + 4.6, 5.4, 6, 1.2, 'slab');
  I.horns = [[414, -4.6, 0.9], [590, -4.4, 1.0], [606, 4.6, 1.1], [622, -4.6, 1.0], [634, 4.4, 0.9]].map(([k, dx, rad]) => ({ d: A + k, x: laneAt(A + k) + dx, r: rad, h: 5 + 2 * rad })); for (const q of I.horns) post(q.d, q.x, q.r, q.h, 'castle'); // teeth of black glass
  for (const [d, dx] of [[52, 3], [90, -3.4], [104, 3.2], [150, 3.4], [168, -3], [186, -3.6], [218, 3.4], [238, -3.4], [286, 3.4], [300, -3.2], [346, 3.4], [364, -3.4], [412, 3.2], [426, -3.4], [574, 3.4], [598, -3.2], [616, 3.4], [642, 3], [664, -3.6], [712, 3.6]]) { const i = BOMB_R[I.movers.length % BOMB_R.length]; I.movers.push({ kind: 'bomb', d: A + d, x: laneAt(A + d) + dx * 1.25 + Math.sign(dx) * (i - 1.2), r: i, trigger: A + d - 46, path: { drop: 40, t: 1.5, dd: 24, dx: Math.sign(dx) * 13 } }); }
  for (const [d, x] of [[62, 9.5], [84, -10], [178, 10.5], [208, -10], [312, 10], [356, -10.5], [444, -12.5], [468, 12.5], [494, -12.5], [516, 12.5], [584, 10.5], [656, 10]]) I.movers.push({ kind: 'fountain', d: A + d, x: laneAt(A + d) + x, r: 0.9, trigger: A + d - 44, path: { rise: 7, t: 2.6 } });
  I.movers.push(...[[136, 17, 0.8, 62, 9], [226, -17, 0.8, 62, 9], [634, 17, 0.9, 64, 10]].map(([d, x, rad, lead, dd]) => ({ kind: 'boulder', d: A + d, x, r: rad, trigger: A + d - lead, path: { dd, dx: -2 * x, t: 2.8 } })));
  for (let i = -6; i <= 6; i++) { c('basalt', NECK, i * 1.9, { gate: true }); if (i < 6) c('basalt', NECK + 0.1, (i + 0.5) * 1.9, { gate: true, up: 1.05 }); } // the one thing there is no way round
  const dry = (d, m = 3) => LAVAS.every(([c0, w]) => Math.abs(d - c0) > w / 2 + m), hot = (d, x, m) => I.movers.every(q => q.kind === 'boulder' || Math.hypot(q.d - d, q.x - x) > q.r + m);
  const clear = (d, x, m) => dry(d, 4) && hot(d, x, m + 1) && Math.abs(x - laneAt(d)) > 3.6 + m && I.ramps.every(q => Math.abs(x - q.x) > q.w / 2 + 1 + m || d < q.d - 16 || d > q.d + q.len + 14) && Math.abs(d - NECK) > 10 && I.rocks.every(q => Math.hypot(q.d - d, q.x - x) > q.s + m + 1.6) && I.horns.every(q => Math.hypot(q.d - d, q.x - x) > q.r + m + 3) && onSlide(d, x) < 0.1;
  for (let t = 0, n = 0; t < 2200 && n < 96; t++) { const d = A + 44 + r() * 640, x = (r() - 0.5) * 2 * (6 + 20 * r()), s = Math.min(0.8 + r() * r() * 1.4, Math.abs(x - laneAt(d)) < 10 ? 1.3 : 9); if (clear(d, x, s)) { stone(d, x, s); n++; } }
  for (let d = A + 40; d < A + 696; d += 9) { if (Math.abs(d - NECK) < 12 || !dry(d, 5) || d > SLIDE[0] - 4 && d < SLIDE[1] + 4) continue; const x = laneAt(d) + (Math.sin(d / 12) > 0 ? 1 : -1) * (2.2 + 1.8 * r()); if (r() < 0.75 && hot(d, x, 1.6) && I.ramps.every(q => Math.abs(x - q.x) > q.w / 2 + 1 || d < q.d - 10 || d > q.d + q.len + 12) && I.rocks.every(q => Math.hypot(q.d - d, q.x - x) > q.s + 1.4) && I.horns.every(q => Math.hypot(q.d - d, q.x - x) > q.r + 1.4)) c('cinder', d, x, { yaw: r() * 3 }); }
  for (const [d, x] of [[738, -4.4], [739.4, -5.6], [760, 4.4], [778, -4.2], [779.4, -5.4], [800, 4.6]]) c('cinder', A + d, x); c('barrel', A + 28, 5.4, { n: 2 }); c('barrel', A + 30, -5.6);
  I.gate = { d: AT[5], x: 0, w: 11 }; for (const s of [-1, 1]) post(AT[5], s * 12.5, 1.6, 13, 'castle'); // two horns of black glass, the goal between them
  /* trees: the jungle thick, thin behind the beach and on top of the cliffs, burnt stumps at the edge of the lava */
  const thick = d => d < 26 ? 0.6 : d < 538 ? 1 : d < 1080 ? 0.4 : d < 1750 ? 0.35 : 0;
  const roomy = (d, x) => I.solids.every(q => Math.hypot(q.d - d, q.x - x) > (q.hx ? Math.max(q.hx, q.hz) : q.r || 0) + 2.4) && I.ramps.every(q => Math.abs(x - q.x) > q.w / 2 + 2 || d < q.d - 14 || d > q.d + q.len + 14) && I.rocks.every(q => Math.hypot(q.d - d, q.x - x) > q.s + 1.6) && I.floats.every(q => Math.hypot(q.d - d, q.x - x) > 7);
  const near = []; for (let t = 0; t < 26000 && I.trees.length < 640; t++) { const d = -45 + r() * 1800, k = thick(d); if (r() > k || !dry(d, 2.4)) continue; // (and never over a river that bends away)
    const left = d > 520, x0 = d < 26 ? 21 : left ? (d < 1080 ? 19 : 16) : 12.5, x = (left || r() < 0.5 ? -1 : 1) * (x0 + Math.pow(r(), 0.8) * (59 - x0));
    if (d > 392 && d < 464 && Math.abs(x + 19) < 5) continue;
    if (lavaMask(d, x) > 0 || Math.abs(calmAt(d, x)) < 0.3 || near.some(q => (q[0] - d) ** 2 + (q[1] - x) ** 2 < (k === 1 ? 11 : 24)) || !roomy(d, x)) continue; near.push([d, x]); I.trees.push({ d, x, sc: 0.75 + r() * 0.6, ry: r() * 6.28, k: r(), palm: d > 510 && d < 1080 ? r() < 0.85 : r() < 0.35 }); }
  I.trees.forEach((q, i) => I.solids.push({ d: q.d, x: q.x, r: 0.24, h: 4, kind: 'tree', snap: 't' + i }));
  for (const [d, x] of [[1796, 11], [1800, -10], [1820, -16], [1844, 16], [1870, -15], [1900, 12], [1971, 13.2], [2001, -13.2]]) I.snags.push({ d, x, h: 2.4 + r() * 2, ry: r() * 6 }); I.snags.forEach((q, i) => I.solids.push({ d: q.d, x: q.x, r: 0.2, h: q.h, kind: 'tree', snap: 's' + i }));
  for (let d = 24; d < 528; d += 26) for (const s of [-1, 1]) { const q = { d: d + (s > 0 ? 13 : 0), x: s * 6.6 }; if (dry(q.d, 2)) I.lamps.push(q); } I.lamps.forEach((q, i) => I.solids.push({ d: q.d, x: q.x, r: 0.08, h: 2, kind: 'tree', snap: 'l' + i })); // torches along the jungle's way
  I.rocks.forEach((q, i) => { if (q.s <= 1.36) q.snap = 'r' + i; });
  /* coins */
  const line = (k, d0, x0, d1, x1, n) => { for (let i = 0; i < n; i++) { const u = n > 1 ? i / (n - 1) : 0; I.coins[k].push({ d: lerp(d0, d1, u), x: lerp(x0, x1, u), up: 1.0 }); } }, along = (k, d0, d1, n, f) => { for (let i = 0; i < n; i++) { const d = lerp(d0, d1, i / (n - 1)); I.coins[k].push({ d, x: f(d), up: 1.0 }); } };
  const arc = (k, d0, d1, x, h, n, up = 1.4) => { for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; I.coins[k].push({ d: lerp(d0, d1, u), x, up: up + h * Math.sin(Math.PI * u), over: d0 - 0.5 }); } }, heap = (k, d, x) => { for (let i = 0; i < 6; i++) I.coins[k].push({ d: d + 1.5 * Math.cos(i * 1.05), x: x + 1.5 * Math.sin(i * 1.05), up: 1.0 }); };
  for (const k of [0, 1, 3]) for (const s of [-1, 1]) line(k, AT[k] + 21, s * 5.6, AT[k] + (k === 3 ? 38 : 46), s * (k === 3 ? 10.1 : 12.2), k === 3 ? 4 : 5); // the lines of a launch at an angle
  for (const i of JUNGLE_RIVERS) { const w = LAVAS[i][1]; arc(0, lavaLip(i, 0) + 0.8, lavaLip(i, 0) + w + 8, 0, 1.8, 6); for (const x of [-10.5, 10.5]) arc(0, lavaLip(i, x) + 1, lavaLip(i, x) + w, x, 0.01, 4, 1.0); } line(0, 26, 0, 58, 0, 6); line(0, 96, 1.5, 122, -1.5, 5); line(0, 380, 0, 404, 1.6, 5); line(0, 446, -1.6, 462, 0, 4); line(0, 170, 0, 200, 0, 4); line(0, 232, 1.4, 256, 2.4, 4); line(0, 270, -0.6, 292, -2.6, 4); line(0, 300, 1, 334, 0, 5); arc(0, 357, 374, 0, 2, 6); line(0, 500, 0, 516, 0, 3); line(0, 400, -19, 414, -19, 4); line(0, 445, -19, 457, -19, 4);
  along(1, 590, 886, 11, d => shoreX(d) - 3.4); along(1, 922, 990, 10, d => shoreX(d) - 3.4); line(1, 546, 0, 576, 0, 5); line(1, 600, -1, 632, -4.6, 5); line(1, 926, -1.5, 952, -1.5, 5); line(1, 964, 0, 1000, 0, 5); arc(1, 645, 660, -5, 1.7, 5); arc(1, 1012, 1028, 0, 1.7, 5); arc(1, 1040, 1086, 1.8, 11, 9, 2); arc(1, 917, 932, -9.5, 1.8, 5);
  along(1, 690, 752, 8, d => shoreX(d) - 3.4); line(1, 699, -9, 735, -9, 5); arc(1, 739, 752, -9, 0.9, 5); arc(1, 791, 806, -4.4, 1.7, 5); arc(1, 834, 860, 4.6, 8, 8, 2); along(1, 812, 822, 3, () => 4.6);
  along(2, 1346, 1366, 3, () => 1.6); along(2, 1376, 1446, 8, d => -1.6 + 3.4 * ss((d - 1376) / 60)); line(2, 1468, 0, 1490, 0, 4); line(2, 1500, 0, 1530, 0, 6); line(2, 1538, 0, 1554, 0, 3);
  along(2, 1148, 1182, 5, () => 1.6); along(2, 1194, 1262, 9, d => -1.6 + 3.4 * ss((d - 1194) / 60)); along(2, 1272, 1302, 5, () => 0); line(2, 1308, 0, 1329, 0, 5); along(2, 1586, 1662, 10, d => -1.6 + 3.4 * ss((d - 1586) / 64)); line(2, 1676, 0, 1704, 0, 4); line(2, 1710, 0, 1731, 0, 5); line(2, 1738, 0, 1766, 0, 4);
  for (const [i, x] of [[0, -3.6], [1, 2.8], [2, -2.8]]) arc(3, riftD(i, x) - 3.6, riftD(i, x) + 8, x, 1.6, 4, 1.8); arc(3, lavaLip(4, 0) - 1, lavaLip(4, 0) + 34, 0, 4, 10, 2); const hop = (d0, x0, x1, v, far, n) => { for (let i = 0; i < n; i++) { const t = (i + 0.7) / n * 2 * v / 9.81; I.coins[3].push({ d: d0 + far * (i + 0.7) / n, x: lerp(x0, x1, (i + 0.7) / n), up: 1.2 + v * t - 4.905 * t * t, over: d0 - 0.5 }); } }; // as the car flies
    line(3, STAIR + 3, 0, STAIR + 12, 0, 3); CHAIN.forEach((x, i) => hop(stepD(i) + 18.6, x, i === DIP_AT - 1 ? 0 : CHAIN[i + 1] ?? 0, 9.2, 23, 6)); hop(STAIR + DIP + 341, 0, 0, 14, 44, 9);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) { const u = (i + 0.5) / 5; I.coins[3].push({ d: stepD(DIP_AT) - DIP + 23 + 30 * j + 18 * u, x: lerp(j ? (j % 2 ? -3.2 : 3.2) : 0, j % 2 ? 3.2 : -3.2, u), up: 1.6 + 2.2 * Math.sin(Math.PI * u) }); } arc(3, lavaLip(9, 0) - 1, lavaLip(9, 0) + 42, 0, 4.4, 10, 2); line(3, 2262, 9.5, 2302, 9.5, 5);
  for (let d = A + 34; d < A + 720; d += 11) if (Math.abs(d - NECK) > 9 && dry(d, 1)) I.coins[4].push({ d, x: laneAt(d), up: 1.0 }); for (const i of CRATER_RIVERS) arc(4, lavaLip(i, 0) + 0.8, lavaLip(i, 0) + LAVAS[i][1] + 8, 0, 1.8, 5); arc(4, A + 77, A + 94, -5, 1.7, 5); arc(4, A + 203, A + 220, 5, 1.8, 5); heap(4, A + 160, -13); heap(4, A + 330, 13); arc(4, A + 469, A + 484, laneAt(A + 462) - 4.6, 1.6, 4); arc(4, A + 499, A + 514, laneAt(A + 492) + 4.6, 1.7, 4); line(4, A + 730, 0, AT[5] - 6, 0, 9);
  return ITEMS = I;
}

/* ---- a stage as the game knows it ---- */
export const sliceRoad = (a, len) => slice(master(), heightAt, a, len), frameOf = a => frameAt(master(), heightAt, a);
const KEYS = ['nitro', 'engine', 'handle', 'tire', 'body'], PLACE = ['lavariver', 'blackbeach', 'seacliff', 'lavastair', 'crater'];
const WEAR = [0.38, 0.42, 0.4, 0.42, 0.36], HEAVY = [0.02, 0.28, 0.1, 0.3, 0.06]; // HEAVY: how much more the ground holds the wheels, stage by stage (what the car needs to be by then)
export function makeLand(n, k) { // k: 0 to 4, which stretch
  const I = items(), wide = [-9, -7, -5, -3, -1, 1, 3, 5, 7, 9];
  return landStage({ AT, REACH, HALF, items, heightAt, surfaceAt, master }, n, k, (a, h0, R) => { const G = AT[k + 1], mine = l => l.filter(o => (o.d ?? o.d0) > a - 20 && (o.d ?? o.d0) < G).map(o => { const q = { ...o }; for (const f of ['d', 'd0', 'd1', 'at']) if (q[f] !== undefined) q[f] -= a; return q; });
    const lakes = LAVAS.map(([d, w], i) => ({ i, d, w, y: lavaY(i) - h0 })).filter(q => q.d > a - 30 && q.d < G + 40), sea = seaY() - h0, lake = lakeY() - h0;
    return { place: PLACE[k], car: 'rally', key: KEYS[k], wear: WEAR[k], heavy: HEAVY[k], gateAt: 8, yard: false, evenEdges: true, look: 0.9, lanes: k === 4 || k === 1 ? wide : k === 3 ? [-7, -4.6, -2.2, 0, 2.2, 4.6, 7] : [-3, 0, 3],
      ravines: lakes.filter(q => q.d < G).map(q => ({ d0: q.d - q.w / 2 - a, d1: q.d + q.w / 2 - a })), creeks: null, water: sea,
      jets: mine(I.jets), pads: mine(I.pads), floats: mine(I.floats.map(f => ({ ...f, y: bankY(f.river, f.d) - 0.06 - h0, tilt: Math.atan((bankY(f.river, f.d + 1) - bankY(f.river, f.d - 1)) / 2) }))), waves: mine(I.waves), zips: mine(I.zips), domes: mine(I.domes), vents: mine(I.vents),
      // what one has fallen into: 'lava', 'sea', or nothing (foot: where its wheels would stand)
      fallen: (d, x, y, foot = y - 0.7) => { const D = d + a; for (const q of lakes) if (Math.abs(D - lavaD(q.i, x)) < q.w / 2 && foot < q.y + 0.35 && lavaMask(D, x) > 0.5) return 'lava';
        if (streamMask(D, x) > 0.5 && foot < streamY(D) - h0 + 0.3) return 'lava';
        if (riftMask(D, x) > 0.6 && foot < R.H(d) - 1.9) return 'lava'; if (atLake(D) > 0.5 && foot < lake + 0.3) return 'lava';
        return foot < sea - 0.85 && x > 3 && (onBeach(D) > 0.3 || onCliff(D) > 0.3) || (cleftAt(D) > 0.5 && foot < sea + 0.3) ? 'sea' : null; } }; });
}

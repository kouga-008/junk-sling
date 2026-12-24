// Stage data for car3d: where things are, as plain numbers (no three.js, no physics). Runs in the page and in node.
// Everything lives in line coordinates: d = metres along the stage's centre line, x = metres to its right.
// The ground is open: groundAt(d, x) gives its height anywhere between the side walls at x = ±wall.

import { steerMaxOf } from './progress.js'; // the pass's bends are built from the steering curve
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
export function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function vnoise(x, seed = 0) { // smooth 1D value noise in 0..1
  const h = i => { let n = Math.imul((i + seed * 131) | 0, 374761393); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(h(i), h(i + 1), u);
}

/* ---- the centre line: curves and height, sampled every metre ---- */
export const D_MIN = -60;
export const ROW_D = 0.5; // the ground grid's row step along the way (m): the physics and the drawn ground share it, so ripples down to ~2.4 m are driven as drawn
export class Road {
  constructor(len) {
    this.len = len; const N = this.N = Math.ceil(len - D_MIN) + 2;
    for (const k of ['h', 'th', 'px', 'pz', 'k', 'hs', 'ks']) this[k] = new Float32Array(N);
    this.ledges = [];
  }
  f(d) { return clamp(d - D_MIN, 0, this.N - 1.0001); }
  at(a, d) { const f = this.f(d), i = f | 0, t = f - i; return a[i] + (a[i + 1] - a[i]) * t; }
  H(d) { return this.at(this.h, d); }
  HS(d) { return this.at(this.hs, d); }
  TH(d) { return this.at(this.th, d); }
  KS(d) { return this.at(this.ks, d); }
  grade(d) { const i = this.f(d) | 0; return this.h[i + 1] - this.h[i]; }
  curv(d) { return this.k[this.f(d) | 0]; }
  point(d, x, y, out) { const t = this.TH(d), c = Math.cos(t), s = Math.sin(t); return out.set(this.at(this.px, d) + x * c, y, this.at(this.pz, d) - x * s); }
}
export function smoothArr(a, r) {
  const n = a.length, out = new Float32Array(n), pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + a[i];
  for (let i = 0; i < n; i++) { const lo = Math.max(0, i - r), hi = Math.min(n, i + r + 1); out[i] = (pre[hi] - pre[lo]) / (hi - lo); }
  return out;
}
// segs: [{len, turn (radians over the segment), grade, full?}], starting at D_MIN. ledges: [{d, drop, len?}] (with len: a smooth slope over len metres)
export function makeRoad(segs, ledges) {
  let len = D_MIN; for (const s of segs) len += s.len;
  const R = new Road(len), N = R.N, gt = new Float32Array(N);
  let d0 = D_MIN;
  for (const s of segs) {
    for (let j = 0; j < s.len; j++) {
      const i = d0 + j - D_MIN; if (i >= N) break;
      const F = s.full || s.len; R.k[i] = s.turn ? s.turn / F * (1 - Math.cos(2 * Math.PI * (j + 0.5) / F)) : 0;
      gt[i] = s.grade;
    }
    d0 += s.len;
  }
  for (let i = d0 - D_MIN; i < N; i++) gt[i] = segs[segs.length - 1].grade;
  const g = smoothArr(gt, 10), drops = new Map(ledges.filter(l => !l.len).map(l => [Math.round(l.d - D_MIN), l.drop]));
  // a ledge with a len is a slope: its drop spread over len metres along a smoothstep (flat at both ends)
  const ss = u => u * u * (3 - 2 * u), slope = new Float32Array(N);
  for (const l of ledges) if (l.len) for (let j = 0; j < l.len; j++) { const i = Math.round(l.d - D_MIN) + j; if (i < N) slope[i] += l.drop * (ss((j + 1) / l.len) - ss(j / l.len)); }
  for (let i = 0; i < N - 1; i++) {
    const t = R.th[i] + R.k[i] / 2;
    R.th[i + 1] = R.th[i] + R.k[i]; R.px[i + 1] = R.px[i] - Math.sin(t); R.pz[i + 1] = R.pz[i] - Math.cos(t);
    R.h[i + 1] = R.h[i] + g[i] - (drops.get(i + 1) || 0) - slope[i];
  }
  const i0 = -D_MIN, ox = R.px[i0], oz = R.pz[i0], oh = R.h[i0];
  for (let i = 0; i < N; i++) { R.px[i] -= ox; R.pz[i] -= oz; R.h[i] -= oh; }
  R.hs = smoothArr(R.h, 14); R.ks = smoothArr(R.k, 24); R.ledges = ledges;
  let lo = 0; for (let i = 0; i < N; i++) lo = Math.min(lo, R.h[i]); R.hMin = lo;
  return R;
}

/* ---- places ---- */
// Each place makes one part the smart buy (key): the game shows it, the ground and hazards are built around it.
import { stageInfo } from './regions.js'; // which place, key and car a stage is
export const PLACES = { // wear: how hard the place is on a car, times every hit (1 unless set)
  track: { car: 'buggy', key: 'engine', wall: 8, wear: 0.6, goal: 240 }, // the look spike's stage 1: one clear road downhill, a show every few seconds
  quarry: { car: 'buggy', key: 'tire', wall: 16, wear: 0.5, goal: 220 },
  dunes: { car: 'pickup', key: 'engine', wall: 22, wear: 0.75, goal: 180, tilt: 0.22, bend: 0.08, pond: 10 }, // tilt: the most a dune crest turns across the way; bend: the most one stretch of the way turns, past 0.05 (rad); pond: the oasis's shortest length (m)
  pass: { car: 'buggy', key: 'handle', wall: 8, edge: 4.5, wear: 1.3, goal: 240, perLevel: 36, lapK: 0.78, vTop: [18, 19, 20, 21, 22] }, // edge: the road's half-width; past it on an open side the ground drops away
  canyon: { car: 'pickup', key: 'nitro', wall: 16, goal: 240, wear: 0.35, drop: 1.6, land: 2.6, grade: 0.06 }, // drop: how much lower each far bank sits; land: the landing hill's
  // fall past the bank (over 16 m); grade: downhill between chasms
  slope: { car: 'buggy', key: 'body', wall: 22, goal: 260, wear: 1.2, harsh: true }, // harsh: its jolts knock through any suspension (only the body helps)
  // the wasteland (regions.js). Until their own generators land (world Task 5) each runs its nearest old place's
  washboard: { car: 'buggy', key: 'tire', wall: 9, wear: 0.5, goal: 260 }, // a dirt road over washboard, rock steps, mud and loose gravel
  // a narrow road down a canyon wall: bends that tighten as it goes (the steering a bend asks for: level 1 + (d - 44) /
  // perLevel, sooner each lap by lapK; no bend gentler than apexMax m at its tightest), the drop on the outside of each
  hairpins: { car: 'buggy', key: 'handle', wall: 9, edge: 4.5, wear: 1.3, goal: 280, perLevel: 24, lapK: 0.8, apexMax: 60, vTop: [18, 19, 20, 21, 22] },
  riverjumps: { car: 'buggy', key: 'nitro', wall: 9, wear: 0.35, goal: 300, grade: 0.06, bed: 3.5 }, // dry river beds to jump, wider and wider (bed: how deep)
  rockfall: { car: 'buggy', key: 'body', wall: 10, wear: 1.2, goal: 320, harsh: true }, // a steep rough road down a rock slope, boulders rolling across
};
// grip multiplies a wheel's friction slip; roll adds to the rolling-resistance coefficient (and slows a bare frame sliding);
// tireHelps: better tires ride over it (progress.js surfRollOf), soft sand they cannot; hard: how much a wheel slammed into it
// is knocked (soft sand and mud give, rock does not); boost: how much of a boost's push a car on it gets (soft ground:
// the wheels dig in; missing means all of it)
export const SURF = {
  dirt: { grip: 1.1, roll: 0, tireHelps: true, hard: 0.6 }, gravel: { grip: 1.0, roll: 0.8, tireHelps: true, hard: 0.7, boost: 0.7 }, sand: { grip: 0.8, roll: 0.08, tireHelps: false, hard: 0.75, boost: 0.4 },
  mud: { grip: 0.6, roll: 0.35, tireHelps: true, hard: 0.3, boost: 0.5 }, rock: { grip: 1.0, roll: 0.02, tireHelps: true, hard: 1 }, scree: { grip: 0.75, roll: 0.12, tireHelps: false, hard: 0.85, boost: 0.5 },
  verge: { grip: 1.0, roll: 0.1, tireHelps: true, hard: 0.7, boost: 0.9 }, // the strip of small stones along a road of the land: every launch at an angle crosses it
  // the volcano island's: the jungle's floor, soft black sand (a strong engine ploughs through), the wet edge of the beach, shallow water, ropy lava, ash; ledge: the cliff road where it bends (a car that steers well goes round clean, one that does not scrubs its speed away)
  leaf: { grip: 0.85, roll: 0.09, tireHelps: true, hard: 0.4, boost: 0.8 }, blacksand: { grip: 0.8, roll: 0.085, tireHelps: false, engineHelps: true, hard: 0.35, boost: 0.6 }, wetsand: { grip: 1.0, roll: 0.01, tireHelps: true, hard: 0.6 }, shallow: { grip: 0.6, roll: 0.75, tireHelps: false, hard: 0.2, boost: 0.5 },
  glass: { grip: 0.3, roll: 0, tireHelps: true, hard: 0.9, glide: 0.15, slide: true }, // (black glass in the crater: hardly any hold sideways)
  crust: { grip: 1.0, roll: 0.6, tireHelps: true, hard: 0.6, boost: 0.45 }, ledge: { grip: 1.1, roll: 0.19, tireHelps: false, handleHelps: true, hard: 0.6 }, ash: { grip: 0.8, roll: 0.05, tireHelps: true, hard: 0.4, boost: 0.9 },
  // the city's: pavements, the bends of downtown (as the ledge), the arcade's tiles, a shop's polished floor, wet cobbles, a puddle, the avenue (the engine pulls uphill)
  paving: { grip: 1.1, roll: 0, tireHelps: true, hard: 0.9 }, street: { grip: 1.15, roll: 0.55, tireHelps: false, handleHelps: true, hard: 0.9 }, tiles: { grip: 0.95, roll: 0, tireHelps: true, hard: 0.8 }, polish: { grip: 0.45, roll: 0, tireHelps: true, hard: 0.8 },
  cobble: { grip: 0.75, roll: 0.5, tireHelps: true, ease: 0.94, hard: 1, boost: 0.7 }, puddle: { grip: 0.35, roll: 0.7, tireHelps: true, ease: 0.95, hard: 0.6, boost: 0.5 }, avenue: { grip: 1.15, roll: 0, tireHelps: true, pull: true, hard: 0.9 },
  // the sky's: planks, meadow, the islands' bends (as the ledge), the star road; the moon's: packed dust, deep dust, the climb out of the rille (the engine pulls); steel plates
  deck: { grip: 1.1, roll: 0, tireHelps: true, hard: 0.8 }, sod: { grip: 1.05, roll: 0.03, tireHelps: true, hard: 0.5 }, turf: { grip: 1.15, roll: 0.45, tireHelps: false, handleHelps: true, hard: 0.5 }, starway: { grip: 1.15, roll: 0, tireHelps: true, hard: 0.8 },
  regolith: { grip: 1.0, roll: 0.05, tireHelps: true, hard: 0.5 }, dust: { grip: 0.85, roll: 5, tireHelps: true, ease: 0.94, hard: 0.3, boost: 0.8 }, talus: { grip: 1.05, roll: 0.02, tireHelps: true, pull: true, hard: 0.7 }, plate: { grip: 1.1, roll: 0, tireHelps: true, hard: 0.9 },
  asphalt: { grip: 1.15, roll: 0, tireHelps: true, hard: 0.9 }, grass: { grip: 0.9, roll: 0.12, tireHelps: true, hard: 0.5 },
  snow: { grip: 0.5, roll: 0.25, tireHelps: true, snowy: true, hard: 0.3, boost: 0.6 }, ice: { grip: 0.04, roll: 0, icy: true, glide: 0.2, tireHelps: true, hard: 0.8, boost: 0.6 }, // (glide: a fast car's wheels roll on with so much of their usual drag; a slowed one has all of it, or it would never stop)
 
  pack: { grip: 0.62, roll: 0.015, tireHelps: true, snowy: true, hard: 0.5, boost: 0.9 }, glaze: { grip: 0.62, roll: 0.2, tireHelps: false, handleHelps: true, snowy: true, hard: 0.5, boost: 0.9 }, piste: { grip: 0.62, roll: 0.015, tireHelps: true, pull: true, snowy: true, hard: 0.5, boost: 0.5 }, powder: { grip: 0.6, roll: 0.24, tireHelps: false, engineHelps: true, pull: true, snowy: true, hard: 0.2, boost: 0.55 }, // snow rolled hard; snow lying deep, which no tire rides over
};
export const placeOf = n => stageInfo(n).place;
export const lapOf = n => stageInfo(n).lap;

const START_CLEAR = 25; // nothing on the ground before this d: the launch area is flat and empty
const bell = u => { u = Math.abs(u); return u >= 1 ? 0 : (1 - u * u) ** 2; }; // smooth hump, 1 at 0, 0 from |u| = 1
const rampIn = d => clamp((d - 12) / 14, 0, 1); // ground shapes fade in after the launch area

// A place is drawn out to GEN_LEN (or further for a far goal) whatever its goal, then cut to the goal: the random draws
// then fall the same way for any goal, so moving the goal (the table's re-measures) does not reshuffle the way before it.
// (The canyon spreads its chasms over the way to the goal and the dunes put their pond before it: those move by design.)
const GEN_LEN = 1300;
const genLen = S => Math.max(GEN_LEN, S.goal + 220);
// the road ends at `end` (the goal): the segment across it is cut there, keeping the bend it had up to there (full: the
// length its bend is drawn over), so moving the goal leaves the way before it as it was; the rest is dropped
function cutSegs(segs, end) {
  let d = D_MIN;
  for (let i = 0; i < segs.length; i++) { const s = segs[i];
    if (d >= end) { segs.length = i; return; }
    if (d + s.len > end) { const L = Math.max(1, Math.round(end - d)); segs[i] = { ...s, len: L, full: s.full || s.len }; segs.length = i + 1; return; }
    d += s.len; }
}
// nothing is built past the goal (the player: "ゴールの先にステージ作らないでいいよ"): the road stops at the goal, then a
// flat straight run-out (60 m to coast to a stop on, then the old 200 m final flat for the camera to look down)
function endRoad(segs, goal) { cutSegs(segs, goal); segs.push({ len: 260, turn: 0, grade: 0 }); }
// where a course item ends along the way, and the lists of them: each item ends 2 m before the goal at the latest
export function itemEnd(k, o) {
  return k === 'gaps' || k === 'creeks' ? o.d1 + (o.hill || 0) : k === 'ramps' || k === 'pads' || k === 'curbs' ? o.d + o.len
    : k === 'muds' || k === 'holes' || k === 'mounds' || k === 'logs' ? o.d + o.r
    : k === 'rocks' ? o.d + (o.s || 0) : k === 'movers' ? Math.max(o.d, o.d + o.path.dd) + o.r : k === 'crests' ? o.d + (o.w || 0) / 2 : o.d;
}
const TRIM = ['shows', 'mounds', 'rocks', 'crates', 'cones', 'coins', 'logs', 'curbs', 'ramps', 'pads', 'holes', 'muds', 'crests', 'cracks', 'gaps', 'movers', 'cars'];
const keepBefore = (a, end, endOf) => { const keep = a.filter(o => endOf(o) < end); a.length = 0; a.push(...keep); }; // in place: closures hold these arrays
// Something to roll over that no launch misses: a line across the whole way (the road on the pass) early on, where a
// car with a few upgrades gets to it. Small wheels and a low floor bump and scrape over it; big wheels roll over. The
// quarry (the tires' place) gets a fallen trunk about as high as a small-wheeled car's floor (0.31 m at tire 1, 0.38 at
// tire 10, 0.52 at tire 40); the dunes a fallen fence; the canyon and the slope a smaller trunk. Its own draws; whatever lay where it falls is moved off it.
const ACROSS = { quarry: { d: 42, kind: 'log', size: 0.19 }, washboard: { d: 42, kind: 'log', size: 0.19 }, // (none on the dunes: a fence across the way stops the cars a
  // bigger engine sends further, the engine's own place; measured: the engine's gain there fell from +25 m to -1 m)
  canyon: { d: 44, kind: 'log', size: 0.14 }, slope: { d: 38, kind: 'log', size: 0.12 } }; // (none on the pass: the handle's place, where the tire
  // already pays nearly as much; its potholes and stones are its things to roll over)
function acrossLine(S, diff) {
  const A = ACROSS[PLACES[S.place].gen || S.place]; if (!A) return;
  const f = mulberry32(S.n * 389 + 11), d0 = A.d + f() * 6, span = S.half - 1;
  // on even ground: on a mound's slope or crest the line is a wall a fast car noses into, so the line moves (back or on,
  // nearest first, within 32-66 m) to the first spot where the ground keeps within 0.3 m of straight from 6 m before it to 3 m after (the places'
  // washboard and ripples reach about that; mounds, drops and chasm edges bend 0.6-2.7 m), else the evenest
  const bend = c => { let w = 0; for (const x of [-4, 0, 4]) { const g0 = S.groundAt(c - 6, x), g1 = S.groundAt(c + 3, x);
    for (let u = -6; u <= 3; u += 0.25) w = Math.max(w, Math.abs(S.groundAt(c + u, x) - (g0 + (g1 - g0) * (u + 6) / 9))); } return w; };
  let dd = d0, best = Infinity;
  for (let j = 0; j <= 72; j++) { const c = d0 + (j % 2 ? -1 : 1) * Math.ceil(j / 2) * 0.5; if (c < 32 || c > 66) continue;
    const w = bend(c); if (w < best) { best = w; dd = c; } if (w <= 0.3) break; }
  for (const k of ['rocks', 'crates', 'cones', 'logs', 'curbs', 'ramps']) { // (the ground's piles stay: the line lies over them)
    const a = S[k], keep = a.filter(o => Math.abs(o.d + (o.len && k !== 'logs' ? o.len / 2 : 0) - dd) > 3); a.length = 0; a.push(...keep);
  }
  if (S.shows) S.shows.push({ kind: 'line', d: dd });
  if (A.kind === 'curb') { S.curbs.push({ d: dd - 0.6, x: 0, w: 2 * span, len: 1.2, h: A.size + 0.05 * diff, kind: 'step' }); return; }
  const n = Math.ceil(2 * span / (4.5 + f())), len = 2 * span / n; // equal pieces end to end
  for (let i = 0; i < n; i++) S.logs.push({ d: dd + (f() * 2 - 1) * 0.3, x: -span + len * (i + 0.5), r: A.size + 0.03 * diff + f() * 0.01, len: len + 0.1, kind: A.kind, line: true });
}
function trimTo(S, goal) { for (const k of TRIM) if (S[k]) keepBefore(S[k], goal - 2, o => itemEnd(k, o)); }

import * as wasteLand from './land.js';
import * as snowLand from './snow.js';
import * as volcanoLand from './volcano.js';
import * as cityLand from './city.js';
import * as spaceLand from './space.js';
export const LANDS = { land: wasteLand, snow: snowLand, volcano: volcanoLand, city: cityLand, space: spaceLand }; // the connected lands, by regions.js `land`
export function makeStage(n, goal) { const { si, region } = stageInfo(n); return LANDS[region.land].makeLand(n, si); }
// a stage of the given place and lap (n seeds its draws): the game's stages, and the tests' places by name
export function makePlace(place, n, goal, lap = 0) {
  const P = PLACES[place], r = mulberry32(4242 + n * 7919);
  const S = { n, place, car: P.car, key: P.key, lap, goal, wall: P.wall, wear: P.wear ?? 1, harsh: !!P.harsh, half: P.wall - 1, mounds: [], ramps: [], rocks: [], crates: [], cones: [], coins: [], pads: [], gaps: [], movers: [], cars: [], inters: [], logs: [], curbs: [], water: -99, lanes: null,
    open: () => false, // open(d, side): is that side (-1 left, +1 right) a drop at d? (no wall there)
    fallen: () => false, // fallen(d, x, y): has a car at height y over (d, x) gone over an edge or into a chasm?
    tumble: false }; // the car is meant to tumble: weak in-air righting, rolls back onto its wheels (phys.js)
  const diff = Math.min(1, lap / 6);
  ({ track: genTrack, quarry: genQuarry, dunes: genDunes, pass: genPass, canyon: genCanyon, slope: genSlope,
    washboard: genWashboard, hairpins: genHairpins, riverjumps: genRiverJumps, rockfall: genRockfall })[P.gen || place](S, r, diff);
  acrossLine(S, diff); trimTo(S, S.goal); placeCheckpoints(S);
  return placeWorld(S);
}
// Three checkpoints a stage (the skill tree's points: 1 each, the first time a car passes it in the stage) at about 25%,
// 50% and 75% of the goal: the nearest spot within 15 m (0.5 m steps, the near side first) with no chasm, pond, pothole,
// ramp or roll-over line within 4 m, so the arch stands on solid ground. Arches have no collider.
function placeCheckpoints(S) {
  // look spike: a point for each 100 m first reached on the stage, nothing shown on the course
  S.cps = []; for (let d = 100; d < S.goal; d += 100) S.cps.push({ d }); return;
  const hz = [...S.gaps.map(g => [g.d0, g.d1]), ...(S.holes || []).map(h => [h.d - h.r, h.d + h.r]),
    ...S.ramps.map(r => [r.d, r.d + r.len]), ...(S.logs || []).filter(k => k.line).map(k => [k.d - k.r, k.d + k.r])];
  const clear = d => hz.every(([a, b]) => d < a - 4 || d > b + 4);
  S.cps = [0.25, 0.5, 0.75].map(f => {
    const d0 = S.goal * f;
    for (let j = 0; j <= 60; j++) { const off = Math.ceil(j / 2) * 0.5, d = j % 2 ? d0 - off : d0 + off; if (clear(d)) return { d }; }
    return { d: d0 };
  });
}
// world positions (plain {x, y, z}) for things that sit on or float over the ground
function placeWorld(S) {
  const R = S.road, pt = { set(x, y, z) { return { x, y, z }; } };
  for (const k of S.coins) k.wp = R.point(k.d, k.x, k.y, pt);
  for (const k of S.cones) { k.base = S.groundAt(k.d, k.x); k.wp = R.point(k.d, k.x, k.base, pt); }
  for (const k of S.rocks) { k.base = S.groundAt(k.d, k.x); k.wp = R.point(k.d, k.x, k.base, pt); }
  return S;
}

// A straight test strip for the physics tests: flat (or at a grade) unless the options add ripples (wash), a cross-slope
// (tilt), an uphill stretch (rise), logs, rock steps (curbs), rocks or jump ramps. Nothing in the first 25 m. o: {len,
// grade, surf, surfAt, wash: {d0, d1, amp, wave}, tilt: {d0, d1, ang}, rise: {d0, len, grade}, logs, curbs, rocks, ramps:
// [{d, x, w, len, h}], car}
export function makeStrip(o = {}) {
  const len = o.len || 300, grade = o.grade || 0, rise = o.rise;
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 }];
  let d = 30;
  if (rise) { if (rise.d0 > d) { segs.push({ len: rise.d0 - d, turn: 0, grade }); d = rise.d0; } segs.push({ len: rise.len, turn: 0, grade: rise.grade }); d += rise.len; }
  if (len > d) segs.push({ len: len - d, turn: 0, grade });
  segs.push({ len: 200, turn: 0, grade: 0 });
  const R = makeRoad(segs, []);
  const S = { n: 0, place: 'strip', car: o.car || 'buggy', key: null, lap: 0, goal: 1e9, wall: 16, half: 15, road: R,
    mounds: [], ramps: o.ramps || [], rocks: o.rocks || [], movers: o.movers || [], crates: o.crates || [], cones: o.cones || [], coins: [], pads: o.pads || [], jets: o.jets || [], tows: o.tows || [], slide: o.slide || null, floats: o.floats || [], waves: o.waves || [], zips: o.zips || [], domes: o.domes || [], vents: o.vents || [], loops: o.loops || [], leaves: o.leaves || [], rings: o.rings || [], puffs: o.puffs || [], ...(o.grav !== undefined ? { grav: o.grav } : {}), ...(o.gravAt ? { gravAt: o.gravAt } : {}), ...(o.air !== undefined ? { air: o.air } : {}), gateAt: o.gateAt, solids: o.solids || [], gaps: [], cps: [], cars: [], inters: [], logs: o.logs || [], curbs: o.curbs || [],
    water: -99, lanes: [-8, -4, 0, 4, 8], open: () => false, fallen: o.fallen || (() => false), tumble: false, harsh: !!o.harsh, land: !!o.land, heavy: o.heavy || 0 };
  const ease = (dd, a, b) => clamp(Math.min(dd - a, b - dd) / 5, 0, 1), W = o.wash, T = o.tilt;
  S.wash = W ? [W] : []; // a strip's ripples are a stretch you can see (phys.js knockSeen)
  S.groundAt = (dd, x) => {
    let h = R.H(dd);
    if (W && dd > W.d0 && dd < W.d1) h += W.amp * Math.sin(2 * Math.PI * dd / W.wave);
    if (T) h += ease(dd, T.d0, T.d1) * x * Math.tan(T.ang);
    if (o.pit && dd > o.pit.d0 && dd < o.pit.d1) h -= o.pit.deep; // a hole right across
    return h;
  };
  S.surfAt = o.surfAt || (() => o.surf || 'dirt');
  return placeWorld(S);
}

// a line of coins 0.9 m over the ground
// draws kinds from a shuffled bag, refilled when empty, so every stretch gets a mix
function bagOf(r, kinds) { let bag = []; return () => { if (!bag.length) { bag = kinds.slice(); for (let i = bag.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [bag[i], bag[j]] = [bag[j], bag[i]]; } } return bag.pop(); }; }
// ---- rough ground and things to roll over (every place): drawn from their own random stream (roughRand), so each place
// keeps the layout it had; sizes grow with diff like everything else ----
const roughRand = n => mulberry32(90001 + n * 7727);
const band = (v, a, f) => clamp((a + f - Math.abs(v)) / f, 0, 1); // 1 within a of 0, fading to 0 over f more
const span = (dd, a, b, f = 3) => clamp(Math.min(dd - a, b - dd) / f, 0, 1); // 0 outside [a, b], 1 from f inside both ends
// stretches of ripples along the way, about `every` m apart, lenA-lenB long, waveA-waveB m from crest to crest; none
// touching where skip(d) says
function stretchesOf(q, from, to, every, lenA, lenB, waveA, waveB, skip = () => false) {
  const out = [];
  for (let dd = from + q() * every * 0.5; dd < to; dd += every * (0.7 + q() * 0.6)) {
    const L = lenA + q() * (lenB - lenA), wave = waveA + q() * (waveB - waveA), ph = q() * 6.283;
    if (!skip(dd) && !skip(dd + L / 2) && !skip(dd + L)) out.push({ d0: dd, d1: dd + L, wave, ph });
  }
  return out;
}
const washAt = (list, dd) => { for (const w of list) if (dd > w.d0 && dd < w.d1) return span(dd, w.d0, w.d1) * Math.sin(2 * Math.PI * dd / w.wave + w.ph); return 0; };
// nothing already placed within pad m of (d, x) (a log's or a curb's own size goes in pad)
function clearAt(S, dd, x, pad) {
  const near = (d, xx, rr) => Math.abs(dd - d) < rr && Math.abs(x - xx) < rr;
  for (const k of S.crates) if (near(k.d, k.x, pad + 1.2)) return false;
  for (const k of S.cones) if (near(k.d, k.x, pad + 0.6)) return false;
  for (const k of S.rocks) if (near(k.d, k.x, pad + k.s)) return false;
  for (const m of S.mounds) if (Math.hypot(dd - m.d, x - m.x) < m.r + pad) return false;
  for (const rp of [...S.ramps, ...S.pads]) if (dd > rp.d - pad && dd < rp.d + rp.len + pad && Math.abs(x - rp.x) < rp.w / 2 + pad) return false;
  for (const k of S.logs) if (Math.abs(dd - k.d) < k.r + pad && Math.abs(x - k.x) < k.len / 2 + pad) return false;
  for (const k of S.curbs) if (dd > k.d - pad && dd < k.d + k.len + pad && Math.abs(x - k.x) < k.w / 2 + pad) return false;
  return true;
}
function coinLine(S, d, x, count, step = 3.5) { for (let i = 0; i < count; i++) { const dd = d + i * step; S.coins.push({ d: dd, x, y: S.groundAt(dd, x) + 0.9 }); } }

// Quarry (stage 1, 3, 5...): downhill over wide gravel terraces with drops between them, gravel piles to jump,
// boulders, barrels and crates, plank ramps, mud patches, a packed dirt track down the middle.
function genQuarry(S, r, diff) {
  const W = S.wall, len = genLen(S);
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 }], ledges = [];
  let d = 30, side = r() < 0.5 ? 1 : -1;
  segs.push({ len: 40, turn: 0, grade: -0.05 }); d += 40;
  ledges.push({ d: d + 8, drop: 2.5 + diff * 1.5 }); segs.push({ len: 30, turn: 0, grade: -0.03 }); d += 30; // first drop at about d 78
  let next = d + 70 + r() * 30 - diff * 20; // terraces 70-100 m long, shorter on later laps
  while (d < len) {
    if (d >= next) {
      ledges.push({ d: d + 8, drop: 2 + r() * 3 + diff * 2 }); segs.push({ len: 30, turn: 0, grade: -0.03 }); d += 30;
      next = d + 50 + r() * 30 - diff * 20;
    } else {
      const L = Math.round(Math.min(next - d + 1, 40 + r() * 30)), turn = side * (0.04 + r() * 0.16) * L / 50; segs.push({ len: L, turn, grade: -(0.03 + r() * 0.05) }); d += L; if (r() < 0.7) side = -side;
    }
  }
  endRoad(segs, S.goal);
  // a lip rising before every drop, 10-15 m at +0.08 to +0.12 (a climb for the tires; it throws the car higher off the
  // edge), its top leaning to one side
  const q = roughRand(S.n);
  const lips = ledges.map(l => { const L = Math.round(10 + q() * 5), g = 0.08 + q() * 0.04; return { d: l.d - L, drop: -g * L, len: L, ang: (q() < 0.5 ? -1 : 1) * (0.04 + q() * 0.03 + diff * 0.02) }; });
  const R = S.road = makeRoad(segs, [...ledges, ...lips].filter(l => l.d + (l.len || 0) < S.goal - 2)); // (all the ledges stay in the draws: moving the goal leaves the way before it as it was)
  const nearLedge = (dd, m = 12) => ledges.some(l => dd > l.d - m && dd < l.d + m);
  // gravel piles: smooth cones, kept off the drops and out of each other's way
  for (let dd = 45; dd < len - 40; dd += 24 + r() * 20 - diff * 6) {
    if (nearLedge(dd, 14)) continue;
    const rad = 4 + r() * 4, x = (r() * 2 - 1) * (W - rad - 1);
    S.mounds.push({ d: dd, x, r: rad, h: Math.min(rad * 0.45, 1.2 + r() * 1.4 + diff * 0.8) });
  }
  // the pit's edge rises toward the walls (a berm), so a car sliding wide climbs a little before it meets the wall
  const berm = x => { const e = Math.abs(x) - (W - 6); return e > 0 ? 0.8 * (e / 6) ** 2 : 0; };
  S.groundAt = (dd, x) => {
    let h = R.H(dd) + rampIn(dd) * berm(x);
    for (const m of S.mounds) { if (Math.abs(dd - m.d) >= m.r) continue; h += m.h * bell(Math.hypot(dd - m.d, x - m.x) / m.r); }
    return h;
  };
  const trackX = dd => 7 * (vnoise(dd * 0.03, S.n) - 0.5); // a wandering rut of packed dirt: the rest is loose gravel, the tires' job
  // washboard on the dirt track (stretches of ripples 1.4-1.8 m apart), and the lips' lean
  const washes = stretchesOf(q, 40, len - 40, 50, 14, 22, 1.4, 1.8, dd => nearLedge(dd, 10)), washA = 0.06 + 0.06 * diff, g0 = S.groundAt;
  const leanAt = (dd, x) => { let h = 0; for (const p of lips) { const u = (dd - p.d) / p.len; if (u > 0 && u < 1) h += Math.sin(Math.PI * u) * clamp(x, -8, 8) * Math.tan(p.ang); } return h; };
  S.groundAt = (dd, x) => g0(dd, x) + rampIn(dd) * (washA * washAt(washes, dd) * band(x - trackX(dd), 2.2, 1.5) + leanAt(dd, x));
  const muds = [];
  for (let dd = 60; dd < len - 40; dd += 40 + r() * 50) if (!nearLedge(dd, 8)) muds.push({ d: dd, x: (r() * 2 - 1) * (W - 5), r: 3 + r() * 3 });
  S.muds = muds;
  S.surfAt = (dd, x) => {
    for (const m of muds) if (Math.hypot(dd - m.d, x - m.x) < m.r) return 'mud';
    return Math.abs(x - trackX(dd)) < 1.2 ? 'dirt' : 'gravel';
  };
  const onMound = (dd, x, pad = 1) => S.mounds.some(m => Math.hypot(dd - m.d, x - m.x) < m.r + pad);
  S.lanes = [-8, -4, 0, 4, 8];
  // props down the pit
  const pick = bagOf(r, ['coins', 'rock', 'barrels', 'ramp', 'coins', 'crates', 'cones', 'rock', 'coins']);
  for (let dd = 40; dd < len - 40; dd += 18 + r() * 22 - diff * 5) {
    if (nearLedge(dd)) continue;
    let x = 0, tries = 0; do x = (r() * 2 - 1) * (W - 6); while (onMound(dd, x, 2) && ++tries < 6);
    if (tries >= 6) continue;
    const k = pick();
    if (k === 'coins') coinLine(S, dd, x, 6);
    else if (k === 'rock') S.rocks.push({ d: dd, x, s: 0.7 + r() * 0.6 + diff * 0.3 });
    else if (k === 'barrels' || k === 'crates') { const kind = k === 'barrels' ? 'barrel' : 'crate'; for (let i = 0; i < 3; i++) S.crates.push({ d: dd + (i % 2) * 1.4, x: x + (i - 1) * 1.3, kind, n: kind === 'crate' && i === 1 ? 2 : 1 }); }
    else if (k === 'ramp') S.ramps.push({ d: dd, x, w: 3.2, len: 6, h: 1.3 + r() * 0.5 + diff * 0.5 });
    else for (let i = 0; i < 3; i++) S.cones.push({ d: dd + Math.abs(i - 1) * 0.9, x: x + (i - 1) * 0.95 });
  }
  // coins over every drop, along the fall of a car that left the edge at about 15 m/s
  for (const l of ledges) { const top = S.groundAt(l.d - 1.5, 0) + 1.2; for (let i = 0; i < 6; i++) { const u = 2 + i * 3; S.coins.push({ d: l.d + u, x: 0, y: Math.max(S.groundAt(l.d + u, 0) + 0.9, top - 9.8 / 2 * (u / 15) ** 2) }); } }
  // things to roll over: piles of 2-4 logs off the track, rock steps below some drops (not the first), rubble fields
  for (let dd = 55 + q() * 20; dd < len - 50; dd += 50 + q() * 30) {
    const n = 2 + (q() * 3 | 0), side = q() < 0.5 ? -1 : 1, x0 = clamp(trackX(dd) + side * (4 + q() * 6), -W + 5, W - 5);
    for (let i = 0; i < n; i++) {
      const k = { d: dd + i * (1.4 + q()), x: clamp(x0 + (q() * 2 - 1) * 0.8, -W + 4, W - 4), r: 0.13 + q() * 0.1 + diff * 0.07, len: 2.5 + q() * 1.5 };
      if (!nearLedge(k.d, 10) && Math.abs(k.x) + k.len / 2 <= W - 2 && clearAt(S, k.d, k.x, k.len / 2 + 0.3)) S.logs.push(k);
    }
  }
  ledges.forEach((l, i) => {
    const u = q(), k = { d: l.d + 6 + q() * 6, x: (q() * 2 - 1) * (W - 7), w: 3 + q() * 3, len: 1.5 + q() * 1.5, h: 0.15 + q() * 0.15 + diff * 0.1 };
    if (i > 0 && u < 0.6 && clearAt(S, k.d, k.x, k.w / 2 + 0.5)) S.curbs.push(k);
  });
  for (let dd = 60 + q() * 20; dd < len - 40; dd += 60 + q() * 30) {
    const x0 = (q() * 2 - 1) * (W - 6), m = 5 + (q() * 4 | 0);
    for (let i = 0; i < m; i++) { const k = { d: dd + (q() * 2 - 1) * 2.5, x: clamp(x0 + (q() * 2 - 1) * 3, -W + 2, W - 2), s: 0.1 + q() * 0.1 + diff * 0.05 };
      if (!nearLedge(k.d, 6) && clearAt(S, k.d, k.x, 0.5)) S.rocks.push(k); }
  }
}

// The sides of a road-style place (look B): a low wall at the rail, as tall as the drawn rail (wallH), and solid land past it
// (landW of it driven on), rising into hills, cut down into a channel at each crossing (cuts: [{ d0, d1, y }], y its bottom).
// near(d, x): the ground inside the rails. up(sd): how high that side's hills rise (1: as the track's right side)
function roadSides(S, R, near, cuts = [], up = sd => sd < 0 ? 1.6 : 0.8) {
  const W = S.wall, W1 = W + 1;
  const dipAt = dd => { let k = 0; for (const q of cuts) { const m = (q.d0 + q.d1) / 2, hw = (q.d1 - q.d0) / 2 + 3; k = Math.max(k, bell((dd - m) / (hw + 6))); } return k; };
  const cutY = dd => { let y = 0; for (const q of cuts) if (Math.abs(dd - (q.d0 + q.d1) / 2) < 40) y = q.y; return y; };
  S.landProfile = (dd, sd) => { // [[off, y], ...] from the edge of the driven ground outward (off from the centre line)
    const b = R.HS(dd), u = up(sd), n1 = 5 * vnoise(dd * 0.015, S.n + sd * 9), k = dipAt(dd), cy = cutY(dd) - 0.4;
    return [[W1, near(dd, sd * W1)], [W1 + 4, b + 1.2 * u], [W1 + 18, b + (4 + n1) * u], [W1 + 60, b + (10 + 2 * n1) * u], [W1 + 160, b + (22 + 4 * n1) * u], [W1 + 420, b + 55 * u]]
      .map(([x, y], i) => [x, i === 0 ? y : y + (cy - y) * k * (i < 3 ? 1 : i < 4 ? 0.6 : 0.2)]);
  };
  const landAt = (dd, sd, off) => { const pts = S.landProfile(dd, sd); for (let i = 1; i < pts.length; i++) if (off <= pts[i][0]) { const t = (off - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t; } return pts[pts.length - 1][1]; };
  S.groundAt = (dd, x) => Math.abs(x) <= W1 ? near(dd, x) : landAt(dd, Math.sign(x), Math.abs(x));
  S.landW = 16; S.face = W - 0.45; S.wallH = 0.85; // the low wall stands where the rail is drawn, as tall as the rail
  S.open = dd => S.gaps.some(g => dd > g.d0 - 0.6 && dd < g.d1 + 0.6);
  S.offRoad = x => Math.abs(x) > W + 0.7;
}
// The safety net under every road place's shows: wherever 36 m or more would pass with nothing to see, a row of cones down
// both edges of the road (off any ramp, bed or pad), until no such stretch is left before the goal
function fillShows(S, gapMax = 36) {
  const busy = dd => S.ramps.some(rp => dd > rp.d - 6 && dd < rp.d + rp.len + 3) || S.gaps.some(g => dd > g.d0 - 8 && dd < g.d1 + 8) || S.pads.some(p => dd > p.d - 3 && dd < p.d + p.len + 3);
  for (let guard = 0; guard < 60; guard++) {
    const ds = [30, ...S.shows.map(q => q.d).filter(d => d >= 30 && d < S.goal - 2).sort((a, b) => a - b), S.goal - 2];
    let added = false;
    for (let i = 1; i < ds.length && !added; i++) {
      const a = ds[i - 1], b = ds[i]; if (b - a <= gapMax) continue;
      let at = null; for (let o = 0; o < (b - a) / 2 - 2 && at === null; o += 1) for (const c of [(a + b) / 2 - o, (a + b) / 2 + o]) if (at === null && !busy(c) && !busy(c + 10) && c + 10 < S.goal - 2) at = c;
      if (at === null) continue;
      for (let dd = at; dd < at + 10; dd += 3.5) for (const sx of [-1, 1]) S.cones.push({ d: dd, x: sx * (S.roadHalf - 0.4) });
      S.shows.push({ kind: 'cones', d: at }); added = true;
    }
    if (!added) return;
  }
}
// a dirt road's ground inside the rails: the road, the verge rising to the rail, a little roughness
const verge = (W, x) => { const e = Math.abs(x) - (W - 2.2); return e > 0 ? 0.35 * e * e : 0; };

// Track (the look spike's stage 1): one clear road running downhill between fences, so every launch meets the same
// shows in turn: a wall of cardboard boxes to burst through, a ramp over a creek (short of it: a splash), a triangle of
// plastic barrels to bowl over, a boost strip, then the same again bigger past the flag.
function genTrack(S, r, diff) {
  const W = S.wall, len = genLen(S);
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 },
    { len: 32, turn: 0, grade: -0.08 }, { len: 18, turn: 0, grade: -0.03 }, // d 30-80: down to the creek
    { len: 30, turn: 0.12, grade: -0.06 }, { len: 40, turn: -0.18, grade: -0.04 }, { len: 40, turn: 0.1, grade: -0.07 }, { len: 60, turn: -0.08, grade: -0.03 }];
  let d = 30; for (const g of segs.slice(2)) d += g.len;
  let side = 1; while (d < len) { const L = 50 + Math.round(r() * 30); segs.push({ len: L, turn: side * (0.05 + r() * 0.12), grade: -(0.03 + r() * 0.04) }); d += L; side = -side; }
  endRoad(segs, S.goal);
  // the creeks: a ramp, then a gap with water at the bottom, the far bank a little lower
  const creeks = [{ d0: 72, d1: 77, ramp: { d: 63, len: 7, h: 1.1 } }, { d0: 168, d1: 176, ramp: { d: 157, len: 8, h: 1.5 } }, { d0: 262, d1: 272, ramp: { d: 250, len: 9, h: 1.8 } }];
  for (let c = 356; c < len; c += 95) creeks.push({ d0: c, d1: c + 10 + Math.min(3, S.lap), ramp: { d: c - 12, len: 9, h: 1.8 + 0.1 * Math.min(3, S.lap) } }); // later laps run further: more of the same
  creeks.splice(0, creeks.length, ...creeks.filter(c => c.d1 < S.goal - 2));
  for (const c of creeks) S.gaps.push({ d0: c.d0, d1: c.d1 });
  const R = S.road = makeRoad(segs, creeks.map(c => ({ d: Math.round((c.d0 + c.d1) / 2), drop: 0.8 })));
  const shoulder = x => { const e = Math.abs(x) - (W - 2.2); return e > 0 ? 0.35 * e * e : 0; }; // the verge rises to the fence
  const near = (dd, x) => R.H(dd) + rampIn(dd) * shoulder(x) + 0.03 * Math.sin(dd * 0.9 + x * 0.7);
  S.water = Math.min(...creeks.map(c => near(c.d0 - 0.5, 0))) - 2.6;
  S.creekWater = creeks.map(c => near(c.d0 - 0.5, 0) - 2.4);
  // past the guardrail the land is solid too (what is drawn is what is hit): a bank up from the verge, rolling up into hills,
  // cut down into a channel at each creek. Only a low wall stands at the rail (as tall as the rail), none over the creeks:
  // a car that clears the rail lands on the hillside and its run is over.
  roadSides(S, R, near, creeks.map((q, i) => ({ d0: q.d0, d1: q.d1, y: S.creekWater[i] })));
  S.fallen = (dd, x, y) => S.gaps.some((g, i) => dd >= g.d0 && dd <= g.d1 && y < S.creekWater[i] + 0.4);
  S.surfAt = (dd, x) => Math.abs(x) < 4.6 ? 'asphalt' : Math.abs(x) < 5.4 ? 'gravel' : 'grass';
  S.roadHalf = 4.6;
  S.lanes = [-3, -1.5, 0, 1.5, 3];
  for (const c of creeks) S.ramps.push({ d: c.ramp.d, x: 0, w: 2 * (W - 1.2), len: c.ramp.len, h: c.ramp.h, kind: 'plank' });
  // a wall of boxes right across, two high (the second wall three high)
  const boxWall = (dd, rows) => { const n = Math.floor(2 * (W - 1.5) / 1.1); for (let i = 0; i < n; i++) S.crates.push({ d: dd + (i % 2) * 0.15, x: -(n - 1) * 1.1 / 2 + i * 1.1, kind: 'box', n: rows }); }; // 1 m boxes 10 cm apart: never touching sideways
  boxWall(44, 2); boxWall(205, 3);
  // bowling: a triangle of plastic barrels, its point toward the car
  const pins = (dd, rows) => { for (let rI = 0; rI < rows; rI++) for (let j = 0; j <= rI; j++) S.crates.push({ d: dd + rI * 1.05, x: (j - rI / 2) * 1.1, kind: 'pin', n: 1 }); };
  pins(96, 4); pins(222, 5);
  S.pads.push({ d: 118, x: 0, w: 2 * (W - 1.5), len: 6 }, { d: 240, x: 0, w: 2 * (W - 1.5), len: 6 });
  // cones down both lines of the road where it bends, coins along the way and an arc over each creek
  for (let dd = 128; dd < 150; dd += 4) for (const sx of [-1, 1]) S.cones.push({ d: dd, x: sx * 4.2 });
  coinLine(S, 34, 0, 6, 2.5); coinLine(S, 104, -2, 5); coinLine(S, 186, 2, 6); coinLine(S, 280, 0, 6);
  S.shows = [...creeks.flatMap(c => [{ kind: 'ramp', d: c.ramp.d }, { kind: 'creek', d: c.d0 }]), { kind: 'boxes', d: 44 }, { kind: 'boxes', d: 205 },
    { kind: 'pins', d: 96 }, { kind: 'pins', d: 222 }, { kind: 'pad', d: 118 }, { kind: 'pad', d: 240 }, { kind: 'cones', d: 128 }];
  fillShows(S);
  for (const c of creeks) { const gl = c.d1 - c.d0, top = S.groundAt(c.d0 - 1, 0); for (let i = 0; i < 5; i++) { const u = (i + 0.5) / 5; S.coins.push({ d: c.d0 + u * gl, x: 0, y: top + 1.8 + 2.0 * Math.sin(Math.PI * u) }); } }
  S.creeks = creeks;
}

// Dunes (stage 2, 4, 6...): a gentle downhill over rolling sand, crests to jump (some at an angle), harder dirt strips,
// cacti to knock over, rock outcrops, and an oasis to fly over or sink in.
function genDunes(S, r, diff) {
  const W = S.wall, len = genLen(S);
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 }];
  let d = 30, side = r() < 0.5 ? 1 : -1;
  while (d < len) { const L = Math.round(60 + r() * 60), turn = side * (0.05 + r() * PLACES.dunes.bend); segs.push({ len: L, turn, grade: -(0.015 + r() * 0.03) }); d += L; if (r() < 0.6) side = -side; }
  endRoad(segs, S.goal);
  const R = S.road = makeRoad(segs, []);
  // the oasis comes near the end: getting there is launch speed over the sand (the engine), the pond is the last jump
  // (its far bank at least 15 m before the flag, and it starts no earlier than 40 m)
  const gr = r(), gl = Math.round(PLACES.dunes.pond + r() * 4 + diff * 3), g0 = Math.max(40, Math.min(Math.round(S.goal * (0.8 + gr * 0.08)), S.goal - 15 - gl));
  S.gaps.push({ d0: g0, d1: g0 + gl });
  const crests = []; // {d, h, ang, w}: windward side w long, lee side 0.7 w
  for (let dd = 48 + r() * 10; dd < len - 40; dd += 40 + r() * 30) {
    const h = Math.min(1.6 + r() * 1.4 + diff * 0.6, dd < 80 ? 2.2 : 9); // the first crest stays low: a bare frame meets it
    const c = { d: dd, h, ang: (r() * 2 - 1) * PLACES.dunes.tilt, w: Math.max(9 + r() * 5, h * 3.5) }; // windward face no steeper than about 24 degrees
    if (!(dd > g0 - 30 && dd < g0 + gl + 20)) crests.push(c); // (drawn, then left out by the pond: the draws do not depend on where it is)
  }
  crests.push({ d: g0 - 8, h: 2.6 + diff * 0.5, ang: 0, w: 12 }); // the kicker before the water: its lee side ends just past the bank
  crests.sort((a, b) => a.d - b.d);
  S.crests = crests;
  const berm = x => { const e = Math.abs(x) - (W - 7); return e > 0 ? 1.2 * (e / 7) ** 2 : 0; };
  S.groundAt = (dd, x) => {
    let h = 0;
    for (const c of crests) {
      const u = dd - c.d - x * Math.tan(c.ang); if (u < -c.w || u > c.w * 0.7) continue;
      h += c.h * bell(u < 0 ? u / c.w : u / (c.w * 0.7));
    }
    h += 0.18 * Math.sin(dd * 0.8 + x * 0.35) + 0.12 * Math.sin(dd * 0.31 - x * 0.6); // ripples
    return R.H(dd) + rampIn(dd) * (h + berm(x));
  };
  const strips = [{ c: -W * 0.45, s: S.n }, { c: W * 0.3, s: S.n + 7 }];
  S.surfAt = (dd, x) => strips.some(t => Math.abs(x - (t.c + 4 * (vnoise(dd * 0.015, t.s) - 0.5))) < 1.6) ? 'dirt' : 'sand';
  S.water = S.groundAt(g0 - 1, 0) - 3.2;
  // stronger ripples: a finer set over long stretches of the way
  const q = roughRand(S.n), fineA = 0.035 + 0.015 * diff, gd = S.groundAt;
  S.groundAt = (dd, x) => gd(dd, x) + rampIn(dd) * fineA * Math.sin(dd * 2.3 + x * 0.5);
  S.lanes = [-12, -6, 0, 6, 12];
  const inGap = (dd, m = 4) => dd > g0 - m && dd < g0 + gl + m;
  // cacti in small clusters, outcrops, coins over crests and the water
  const pick = bagOf(r, ['cactus', 'coins', 'cactus', 'rock', 'cactus', 'coins']);
  for (let dd = 40; dd < len - 40; dd += 16 + r() * 20 - diff * 4) {
    const k = pick(), x = (r() * 2 - 1) * (W - 6), gap = inGap(dd, 8); // (drawn, then left out by the pond)
    if (k === 'cactus') { const m = 2 + (r() * 3 | 0); for (let i = 0; i < m; i++) { const c = { d: dd + r() * 6, x: clamp(x + (r() * 2 - 1) * 3, -W + 2, W - 2), kind: 'cactus', n: 1 }; if (!gap) S.crates.push(c); } }
    else if (k === 'rock') { const o = { d: dd, x, s: 0.9 + r() * 0.8 + diff * 0.4 }; if (!gap) S.rocks.push(o); }
    else if (!gap) coinLine(S, dd, x, 6);
  }
  const rc = mulberry32(S.n * 131 + 17); // coins over crests: their own draws (the crests by the pond are left out)
  for (const c of crests) if (c.d > 60 && rc() < 0.5) { const top = S.groundAt(c.d, 0) + 1.5; for (let i = 0; i < 5; i++) { const u = 2 + i * 3; S.coins.push({ d: c.d + u, x: 0, y: Math.max(S.groundAt(c.d + u, 0) + 0.9, top + 1 - 9.8 / 2 * (u / 18) ** 2) }); } }
  for (let i = 0; i < 5; i++) { const dd = g0 + (i + 0.5) * gl / 5; S.coins.push({ d: dd, x: 0, y: S.groundAt(g0 - 1, 0) + 2.2 }); }
  S.coins = S.coins.filter(k => k.d >= START_CLEAR);
  // half-buried rocks in small clusters, and fallen fence rails (thin logs) lying across the way
  for (let dd = 50 + q() * 20; dd < len - 40; dd += 45 + q() * 25) {
    const x0 = (q() * 2 - 1) * (W - 7), m = 3 + (q() * 3 | 0);
    for (let i = 0; i < m; i++) { const k = { d: dd + (q() * 2 - 1) * 2.5, x: clamp(x0 + (q() * 2 - 1) * 3, -W + 2, W - 2), s: 0.1 + q() * 0.1 + diff * 0.05 };
      if (!inGap(k.d, 6) && clearAt(S, k.d, k.x, 0.6)) S.rocks.push(k); }
  }
  // two fallen fences across the run-up to the first dune: every launch crosses them while still fast (a bare frame shakes apart here)
  { const f = roughRand(S.n + 1000);
    for (const d0 of [30, 40]) { const dd = d0 + f() * 5, n = 5, r0 = 0.11 + f() * 0.01, L = 4 + f(), x0 = (f() * 2 - 1) * 3;
      for (let i = 0; i < n; i++) { const k = { d: dd + (f() * 2 - 1) * 0.4, x: x0 + (i - (n - 1) / 2) * (L + 0.4), r: r0, len: L, kind: 'rail' };
        if (Math.abs(k.x) + L / 2 <= W - 2 && clearAt(S, k.d, k.x, L / 2 + 0.3)) S.logs.push(k); } } }
  for (let dd = 70 + q() * 20; dd < len - 40; dd += 70 + q() * 30) {
    const x0 = (q() * 2 - 1) * (W - 10), n = 2 + (q() < 0.5 ? 1 : 0), r0 = 0.08 + q() * 0.04, L = 3 + q() * 2;
    for (let i = 0; i < n; i++) { const k = { d: dd + (q() * 2 - 1) * 0.4, x: x0 + (i - (n - 1) / 2) * (L + 0.4), r: r0, len: L, kind: 'rail' };
      if (Math.abs(k.x) + L / 2 <= W - 2 && !inGap(k.d, 8) && clearAt(S, k.d, k.x, L / 2 + 0.3)) S.logs.push(k); }
  }
}

// Mountain pass (stage 3, 8...): a narrow road along a mountainside. The valley side is open: past the road's edge the
// ground drops away, and a car that goes over is out. The other side is a rock face (a wall the car slides along).
// S-bends tighten down the way; a bend whose outer side is the valley is the dangerous one. From lap 1, ridge stretches
// have the drop on both sides.
const OPEN_FROM = 26; // the launch area keeps walls on both sides
function genPass(S, r, diff) {
  const W = S.wall, E = S.edge = PLACES.pass.edge - 0.15 * Math.min(4, S.lap), len = genLen(S), vs = r() < 0.5 ? 1 : -1; // narrower each lap: less room to cut a bend
  S.vTop = PLACES.pass.vTop[Math.min(4, S.lap)]; // above it the car is held back (phys.js): good tires and a strong engine do not make it faster into the bends
  S.face = E + 1.2; // the rock face: the closed side's wall stands here, so a car slides along it instead of riding up a slope
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 }], bends = [];
  let d = 30, head = 0, sign = -vs; // the first bend's outer side is the rock face: it teaches the turn before it punishes it
  const kMax = 1 / (W + 4); // the tightest curvature: the ground grid must not fold on the inside of a bend
  const q = roughRand(S.n);
  while (d < len) {
    // the bends tighten down the way: the apex at d is the tightest a car with steering level d / perLevel can take (its
    // wheels' full lock over a 2.8 m wheelbase), down to the tightest the ground allows. So how far a car gets is how good
    // its steering is; each lap asks for the next level sooner, up to lap 4 (the last the table was measured on: later laps
    // would outrun even a full handle). (An apex is twice the bend's mean curvature.)
    const need = Math.max(1, (d - 30) / (PLACES.pass.perLevel * Math.pow(PLACES.pass.lapK, Math.min(4, S.lap)))), L = Math.round(30 + r() * 10);
    const apex = Math.max(1 / kMax + 0.5, Math.min(40, 2.8 / Math.tan(steerMaxOf({ handle: Math.min(40, need) }))) - r() * 3);
    let turn = sign * Math.min(1.5, L / apex / 2);
    if (Math.abs(head + turn) > 1.6) turn = -turn;
    segs.push({ len: L, turn, grade: -(0.3 + r() * 0.06) }); bends.push({ d0: d, d1: d + L, turn }); d += L; head += turn;
    // steep: the car keeps rolling, and the run ends where the bends outdo its steering; about one long straight in three
    // flatter (-0.08 to -0.15): there the car has to hold its speed on its tires
    const st = Math.round(6 + r() * 12), gS = -(0.3 + r() * 0.06), flat = st >= 10 && q() < 0.35;
    segs.push({ len: st, turn: 0, grade: flat ? -(0.08 + q() * 0.07) : gS }); d += st;
    sign = -Math.sign(turn) || sign;
  }
  endRoad(segs, S.goal);
  const R = S.road = makeRoad(segs, []);
  // ridge stretches (both sides open) on straights past the middle, from lap 1
  const ridges = [], want = Math.min(2, S.lap);
  for (let i = 0; i + 1 < bends.length && ridges.length < want; i++) { // the straight between two bends (cutting a bend there would drop any car)
    const d0 = bends[i].d1, d1 = bends[i + 1].d0;
    if (d1 - d0 >= 10 && d0 > S.goal * 0.45 && d1 < S.goal - 20) ridges.push({ d0: d0 - 2, d1: d1 + 2 });
  }
  // how open a side is at d: 0 rock face .. 1 drop (blends over 10 m at the ends)
  const ramp = (d, a, b) => clamp(Math.min(d - a, b - d) / 10 + 0.5, 0, 1);
  const openK = (d, side) => side === vs ? clamp((d - OPEN_FROM) / 10, 0, 1) : ridges.reduce((m, q) => Math.max(m, ramp(d, q.d0, q.d1)), 0);
  // a side is open (no wall) only where it is at least half a drop; a car below the edge has fallen wherever the side
  // drops at all (it went over where it was open and slid along into the blend): no drop off the world goes unnoticed
  S.open = (d, side) => openK(d, side) >= 0.5;
  const face = u => Math.min(6, 0.9 * u); // the rock face rises 0.9 m per metre past the edge
  const drop = u => -30 * smooth(clamp(u / 6, 0, 1)); // the cliff: 30 m down within 6 m of the edge
  S.groundAt = (dd, x) => {
    const u = Math.abs(x) - E; let h = 0.05 * Math.sin(dd * 0.9 + x * 0.7);
    if (u > 0) { const k = openK(dd, Math.sign(x)); h += lerp(face(u), drop(u), k); }
    return R.H(dd) + rampIn(dd) * h;
  };
  // potholes on the road, short frost-heave washboards, and in the bends the road leans toward the outside (up to 0.06 rad)
  const holes = [], heaves = stretchesOf(q, 50, len - 40, 55, 6, 10, 1.4, 1.8), heaveA = 0.03 + 0.02 * diff, camber = Math.tan(0.035 + 0.025 * diff), gp = S.groundAt;
  for (let dd = 40 + q() * 10; dd < len - 40; dd += 14 + q() * 10) holes.push({ d: dd, x: (q() * 2 - 1) * (E - 1.2), r: 0.4 + q() * 0.35, h: 0.1 + q() * 0.05 + diff * 0.05 });
  S.holes = holes;
  S.groundAt = (dd, x) => {
    let h = heaveA * washAt(heaves, dd) * band(x, E - 0.5, 0.5) - clamp(R.KS(dd) / 0.02, -1, 1) * clamp(x, -E, E) * camber;
    for (const p of holes) { if (Math.abs(dd - p.d) >= p.r) continue; h -= p.h * bell(Math.hypot(dd - p.d, x - p.x) / p.r); }
    return gp(dd, x) + rampIn(dd) * h;
  };
  S.fallen = (dd, x, y) => Math.abs(x) > E + 0.5 && openK(dd, Math.sign(x)) > 0 && y < R.H(dd) - 3;
  // from lap 1, ice in about one bend in three past d 60 (10 m at the bend's middle, across the road)
  const ice = S.lap >= 1 ? bends.filter(b => (b.d0 + b.d1) / 2 > 60 && q() < 0.35).map(b => ({ d0: (b.d0 + b.d1) / 2 - 5, d1: (b.d0 + b.d1) / 2 + 5 })) : [];
  S.surfAt = (dd, x) => Math.abs(x) <= E ? (ice.some(z => dd > z.d0 && dd < z.d1) ? 'ice' : Math.abs(x) > E - 1.2 ? 'gravel' : 'dirt') : 'rock';
  S.lanes = [-(E - 2), 0, E - 2]; // the side lanes keep 2 m from the drop
  // guard posts on the outer side of open bends in the first half (they slow a car that hits them, they don't save it),
  // coins along the inside of every bend, a few rocks and crates on the road
  for (const b of bends) {
    if (b.d0 > S.goal + 20) break;
    const outer = Math.sign(b.turn), mid = (b.d0 + b.d1) / 2;
    if (outer === vs && b.d0 < S.goal * 0.5) for (let dd = mid - 8; dd <= mid + 8; dd += 3) S.cones.push({ d: dd, x: outer * (E - 0.6), kind: 'post' });
    coinLine(S, mid - 6, -outer * 2.5, 4);
  }
  const pick = bagOf(r, ['crates', 'coins', 'crates']); // no rocks on the road: the bends end runs here, not a boulder in the lane
  for (let dd = 70; dd < len - 60; dd += 45 + r() * 35 - diff * 10) {
    const k = pick(), x = (r() * 2 - 1) * (E - 2);
    if (k === 'rock') S.rocks.push({ d: dd, x, s: 0.6 + r() * 0.4 + diff * 0.3 });
    else if (k === 'crates') for (let i = 0; i < 2; i++) S.crates.push({ d: dd, x: x + (i - 0.5) * 1.5, kind: 'crate', n: 1 }); // 1.5 apart: two 1.2 m crates turned up to 0.15 rad reach 1.37, and at 1.3 they pushed apart on a reset and slid
    else coinLine(S, dd, x, 5);
  }
  S.coins = S.coins.filter(k => k.d >= START_CLEAR);
  // rockfall: small stones on the road (nothing on the open edge)
  for (let dd = 45 + q() * 10; dd < len - 50; dd += 22 + q() * 13) { const k = { d: dd, x: (q() * 2 - 1) * (E - 1.2), s: 0.08 + q() * 0.1 }; if (clearAt(S, k.d, k.x, 0.8)) S.rocks.push(k); }
}

// Canyon (stage 4, 9...): rock flats across a canyon, cut by chasms that get wider. A crest before each one kicks the
// car into the air; the later ones need a boost in the air. A car that drops in is out.
function genCanyon(S, r, diff) {
  const W = S.wall, len = genLen(S);
  // the chasms first, at least `room` apart (land, then run up the next kicker), the last one 20 m before the flag;
  // a longer course fits more of them (at most 4 on lap 1, one more a lap up to 8)
  const first = 70, wl = 20 + diff * 4, room = 46 + 4 * diff, avail = S.goal - 20 - wl - first, crests = [];
  const count = avail >= room ? Math.min(4 + Math.min(4, S.lap), Math.floor(avail / room) + 1) : 1, step = count > 1 ? avail / (count - 1) : 0;
  for (let i = 0; i < count; i++) {
    const gl = Math.round(lerp(8, wl, count > 1 ? i / (count - 1) : 0)), g0 = Math.round(first + step * i);
    S.gaps.push({ d0: g0, d1: g0 + gl });
    crests.push({ d: g0 - 7, h: 1.8 + diff * 0.4, ang: 0, w: 10 }); // the kicker, low and long (a flat throw): its lee side ends at the bank
  }
  S.crests = crests;
  // the line: gentle bends; inside each chasm the far mesa sits a step lower (a ledge in the hole), so the jump decides
  // the run, not speed lost on the flats
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 }];
  let d = 30, side = r() < 0.5 ? 1 : -1;
  // downhill about as steep as the tires' rolling drag, so a car keeps its speed from one chasm to the next
  while (d < len) { const L = Math.round(60 + r() * 50); segs.push({ len: L, turn: side * r() * 0.15, grade: -PLACES.canyon.grade * (0.9 + r() * 0.2) }); d += L; side = -side; }
  endRoad(segs, S.goal);
  for (const g of S.gaps) g.hill = 16; // the landing hill past the far bank belongs to the gap (itemEnd)
  const R = S.road = makeRoad(segs, S.gaps.filter(g => g.d1 + g.hill < S.goal - 2).flatMap(g => [{ d: Math.round((g.d0 + g.d1) / 2), drop: PLACES.canyon.drop },
    { d: g.d1, drop: PLACES.canyon.land, len: 16 }])); // and past the far bank a landing hill
  const berm = x => { const e = Math.abs(x) - (W - 6); return e > 0 ? 1.0 * (e / 6) ** 2 : 0; };
  S.groundAt = (dd, x) => {
    let h = 0.12 * Math.sin(dd * 0.5 + x * 0.4) + 0.08 * Math.sin(dd * 1.3 - x * 0.9);
    for (const c of crests) { const u = dd - c.d; if (u < -c.w || u > c.w * 0.7) continue; h += c.h * bell(u < 0 ? u / c.w : u / (c.w * 0.7)); }
    return R.H(dd) + rampIn(dd) * (h + berm(x));
  };
  let lo = Infinity; for (const g of S.gaps) lo = Math.min(lo, S.groundAt(g.d0 - 1, 0), S.groundAt(g.d1 + 1, 0));
  S.water = lo - 25; // a river far below
  const bankOf = g => S.groundAt(g.d0 - 0.5, 0);
  S.fallen = (dd, x, y) => S.gaps.some(g => dd >= g.d0 && dd <= g.d1 && y < bankOf(g) - 4);
  const patches = []; for (let dd = 40; dd < len; dd += 30 + r() * 40) patches.push({ d: dd, x: (r() * 2 - 1) * (W - 4), r: 3 + r() * 4 });
  // the landing hill past each chasm is loose sand (a soft landing); elsewhere rock with a few sand patches
  S.surfAt = (dd, x) => S.gaps.some(g => dd >= g.d1 && dd < g.d1 + 18) || patches.some(p => Math.hypot(dd - p.d, x - p.x) < p.r) ? 'sand' : 'rock';
  S.lanes = [-8, -4, 0, 4, 8];
  const inGap = (dd, m) => S.gaps.some(g => dd > g.d0 - m && dd < g.d1 + m);
  const pick = bagOf(r, ['rock', 'coins', 'crates', 'rock', 'coins']);
  for (let dd = 40; dd < len - 40; dd += 18 + r() * 20 - diff * 4) {
    if (inGap(dd, 16)) continue;
    const k = pick(), x = (r() * 2 - 1) * (W - 6);
    if (k === 'rock') S.rocks.push({ d: dd, x, s: 0.8 + r() * 0.7 + diff * 0.3 });
    else if (k === 'crates') for (let i = 0; i < 3; i++) S.crates.push({ d: dd + (i % 2) * 1.4, x: x + (i - 1) * 1.3, kind: 'crate', n: 1 });
    else coinLine(S, dd, x, 6);
  }
  for (const g of S.gaps) { const gl = g.d1 - g.d0, top = S.groundAt(g.d0 - 1, 0); for (let i = 0; i < 5; i++) { const u = (i + 0.5) / 5; S.coins.push({ d: g.d0 + u * gl, x: 0, y: top + 1.6 + 2.2 * Math.sin(Math.PI * u) }); } }
  S.coins = S.coins.filter(k => k.d >= START_CLEAR);
  // cracks across the rock (V grooves one ground row deep: the grid's rows are 0.5 m apart), 4.5-9 m apart, never in a landing
  // (sand) or the run-out after it (a car comes down fast there: 24 m past a far bank), on a kicker or at a bank; rock steps on each run-up (from 19 m past a far bank to 2 m before the next kicker)
  const q = roughRand(S.n), landing = dd => S.gaps.some(g => dd >= g.d1 - 1 && dd < g.d1 + 19), runOut = dd => S.gaps.some(g => dd >= g.d1 - 1 && dd < g.d1 + 24), onKick = dd => crests.some(c => dd > c.d - c.w - 1 && dd < c.d + c.w * 0.7 + 1);
  const cracks = [];
  for (let dd = 40 + q() * 6; dd < len - 40; dd += 4.5 + q() * 4.5) { const c = Math.round(dd / ROW_D) * ROW_D, h = 0.09 + q() * 0.05 + diff * 0.01; if (!inGap(c, 3) && !runOut(c) && !onKick(c)) cracks.push({ d: c, h }); }
  S.cracks = cracks;
  const gc = S.groundAt;
  S.groundAt = (dd, x) => { let h = 0; for (const c of cracks) if (Math.abs(dd - c.d) < 0.5) h += c.h * bell((dd - c.d) / 0.5); return gc(dd, x) - rampIn(dd) * h; };
  let from = 40;
  for (const g of S.gaps) {
    const kick = crests.find(c => c.d >= g.d0 - 15 && c.d < g.d0), to = (kick ? kick.d - kick.w : g.d0 - 15) - 2, n = to - from >= 25 ? 2 : to - from >= 8 ? 1 : 0;
    for (let i = 0; i < 2; i++) {
      const u = q(), k = { x: (q() * 2 - 1) * (W - 6), w: 3 + q() * 2, len: 1.5 + q(), h: 0.15 + q() * 0.15 + diff * 0.1 }; k.d = from + 2 + (i + u) / Math.max(1, n) * (to - from - 4 - k.len);
      if (i < n && clearAt(S, k.d, k.x, k.w / 2 + 0.5)) S.curbs.push(k);
    }
    from = g.d1 + 19;
  }
}

// Rock slope (stage 5, 10...): a steep scree slope with rock steps and boulders, flatter benches between. The car tumbles;
// one that keeps its wheels rights itself and rolls on, one that loses them scrapes to a stop on the next bench.
function genSlope(S, r, diff) {
  const W = S.wall, len = genLen(S);
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 }], ledges = [];
  let d = 30, side = r() < 0.5 ? 1 : -1;
  segs.push({ len: 20, turn: 0, grade: -0.1 }); d += 20;
  while (d < len) {
    const L = Math.round(26 + r() * 18), g = -(0.3 + r() * 0.08 + diff * 0.04); // steep enough that gravity keeps the car going: it stops when it breaks down
    segs.push({ len: L, turn: side * r() * 0.06, grade: g }); // nearly straight down the fall line
    if (r() < 0.9) ledges.push({ d: d + Math.round(L * (0.3 + r() * 0.4)), drop: 1.2 * (1.5 + r() * 1.2 + diff * 0.8) }); // 20% taller than before the tires' rework
    d += L; side = -side;
    const B = Math.round(24 + r() * 6 - diff * 2); segs.push({ len: B, turn: 0, grade: -0.14 }); d += B; // a gentler bench, still downhill: a car stops here only when it is breaking down
  }
  endRoad(segs, S.goal);
  const R = S.road = makeRoad(segs, ledges.filter(l => l.d < S.goal - 2)); // (all the ledges stay in the draws)
  const nearLedge = (dd, m) => ledges.some(l => dd > l.d - m && dd < l.d + m);
  for (let dd = 45; dd < len - 40; dd += 14 + r() * 14) { // rock humps that throw the car
    if (nearLedge(dd, 8)) continue;
    const rad = 2.5 + r() * 2.5; S.mounds.push({ d: dd, x: (r() * 2 - 1) * (W - rad - 1), r: rad, h: Math.min(rad * 0.22, 0.4 + r() * 0.6 + diff * 0.3) }); // low enough to throw the car, not stop it
  }
  const berm = x => { const e = Math.abs(x) - (W - 6); return e > 0 ? 1.0 * (e / 6) ** 2 : 0; };
  S.groundAt = (dd, x) => {
    let h = 0.1 * Math.sin(dd * 1.1 + x * 0.8) + berm(x);
    for (const m of S.mounds) { if (Math.abs(dd - m.d) >= m.r) continue; h += m.h * bell(Math.hypot(dd - m.d, x - m.x) / m.r); }
    return R.H(dd) + rampIn(dd) * h;
  };
  const strips = [{ c: (r() * 2 - 1) * 6, s: S.n + 3 }];
  S.surfAt = (dd, x) => strips.some(t => Math.abs(x - (t.c + 6 * (vnoise(dd * 0.02, t.s) - 0.5))) < 2.2) ? 'rock' : 'scree';
  // scree ripples about 3 m apart, and the slope leans across (0.05-0.12 rad) one way, then the other, stretch by stretch
  const q = roughRand(S.n), rippleA = 0.06 + 0.02 * diff, gs = S.groundAt, tilts = [];
  for (let dd = 40, sg = q() < 0.5 ? -1 : 1; dd < len; dd += 30 + q() * 20, sg = -sg) tilts.push({ d: dd, a: sg * Math.tan(0.05 + q() * 0.04 + diff * 0.03) });
  const tiltAt = dd => {
    if (dd < 40) return 0; let i = 0; while (i + 1 < tilts.length && tilts[i + 1].d <= dd) i++;
    const t = tilts[i], n1 = tilts[i + 1], into = clamp((dd - 40) / 8, 0, 1); if (!n1) return t.a * into;
    return lerp(t.a, n1.a, smooth(clamp((dd - (n1.d - 8)) / 8, 0, 1))) * into;
  };
  S.groundAt = (dd, x) => gs(dd, x) + rampIn(dd) * (rippleA * Math.sin(dd * 2.0 - x * 0.3) + clamp(x, -(W - 6), W - 6) * tiltAt(dd));
  // from lap 1, snow patches
  const snow = []; if (S.lap >= 1) for (let dd = 50 + q() * 20; dd < len - 40; dd += 40 + q() * 25) snow.push({ d: dd, x: (q() * 2 - 1) * (W - 6), r: 4 + q() * 3 });
  const ss0 = S.surfAt; S.surfAt = (dd, x) => snow.some(p => Math.hypot(dd - p.d, x - p.x) < p.r) ? 'snow' : ss0(dd, x);
  S.tumble = true;
  S.lanes = [-10, -5, 0, 5, 10];
  const onMound = (dd, x) => S.mounds.some(m => Math.hypot(dd - m.d, x - m.x) < m.r + 1);
  for (let dd = 40; dd < len - 40; dd += 9 + r() * 10 - diff * 2) {
    if (nearLedge(dd, 4)) continue;
    const x = (r() * 2 - 1) * (W - 4); if (onMound(dd, x)) continue;
    if (r() < 0.5) coinLine(S, dd, x, 4); // no big boulders: one would stop the car dead, and the slope is about lasting the knocks
  }
  for (const l of ledges) coinLine(S, l.d + 3, 0, 3);
  // rubble: low stones all across the slope, too many to miss; the wheels and the floor take the knocks (the body's place)
  // dense: no lane is clear for long, a tough body is the way through
  for (let dd = 50; dd < len - 40; dd += 1.5 + r() * 2) { if (nearLedge(dd, 3)) continue; const x = (r() * 2 - 1) * (W - 3); if (!onMound(dd, x)) S.rocks.push({ d: dd, x, s: 0.3 + r() * 0.15 + diff * 0.06 }); }
  S.coins = S.coins.filter(k => k.d >= START_CLEAR);
  // smaller stones among the rubble (to roll over rather than hit)
  for (let dd = 50 + q() * 10; dd < len - 40; dd += 25 + q() * 15) { const k = { d: dd, x: (q() * 2 - 1) * (W - 4), s: 0.15 + q() * 0.1 }; if (!nearLedge(dd, 3) && clearAt(S, k.d, k.x, 0.4)) S.rocks.push(k); }
}

/* ---- the wasteland (regions.js): road-style places in look B, a show at least every 40 m from d 30 to the goal ---- */

// Washboard road (the tires' place): a dirt road over stretches of washboard ripples, steps of rock across the way, mud
// and loose gravel, the log line early on and a boost strip. Small wheels on harsh springs buck and slow over all of it.
function genWashboard(S, r, diff) {
  const W = S.wall, len = genLen(S), q = roughRand(S.n), half = S.roadHalf = W - 3.6;
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 }, { len: 40, turn: 0, grade: -0.04 }];
  let d = 70, side = r() < 0.5 ? 1 : -1;
  while (d < len) { const L = 40 + Math.round(r() * 30); segs.push({ len: L, turn: side * (0.015 + r() * 0.03), grade: -(0.03 + r() * 0.03) }); d += L; side = -side; } // gentle bends: the handle's place is the pass
  endRoad(segs, S.goal);
  const R = S.road = makeRoad(segs, []);
  // the shows, one every 24-36 m from d 62 (the first always ripples: the log line may lie anywhere up to d 66)
  const washes = [], muds = [], gravels = [], pick = bagOf(r, ['steps', 'mud', 'wash', 'gravel', 'steps', 'wash', 'mud']); S.shows = [];
  for (let dd = 62, i = 0; dd < S.goal - 8; dd += 24 + r() * 12 - diff * 3, i++) {
    // (no boost strip here: a strip that sends whoever reaches it on to the goal makes the run all or nothing, and the
    // tires' steady gain over the ripples, gravel and mud would not show)
    const k = i === 0 ? 'wash' : pick();
    if (k === 'wash') { const L = Math.min(18, 12 + q() * 6), wave = 1.4 + q() * 0.4; washes.push({ d0: dd, d1: dd + L, wave, ph: q() * 6.283 }); }
    else if (k === 'steps') { const n = 1 + (q() < 0.5 ? 1 : 0); for (let j = 0; j < n; j++) S.curbs.push({ d: dd + j * 5, x: 0, w: 2 * (W - 1.5), len: 1.2 + q() * 0.8, h: 0.07 + q() * 0.04 + diff * 0.06, kind: 'step' }); }
    else if (k === 'mud') muds.push({ d: dd + 4, x: (q() * 2 - 1) * (half - 2), r: 3.5 + q() * 2 });
    else gravels.push({ d0: dd, d1: dd + 20 + q() * 10 });
    S.shows.push({ kind: k, d: dd });
  }
  S.wash = washes; S.muds = muds;
  const washA = 0.07 + 0.06 * diff;
  const near = (dd, x) => R.H(dd) + rampIn(dd) * (verge(W, x) + 0.03 * Math.sin(dd * 0.9 + x * 0.7) + washA * washAt(washes, dd) * band(x, W - 2.5, 1.2));
  roadSides(S, R, near);
  S.fallen = () => false;
  S.surfAt = (dd, x) => {
    if (Math.abs(x) > W - 0.2) return 'grass';
    for (const m of muds) if (Math.hypot(dd - m.d, x - m.x) < m.r) return 'mud';
    if (Math.abs(x) > half || gravels.some(g => dd > g.d0 && dd < g.d1) || washes.some(w => dd > w.d0 - 2 && dd < w.d1 + 2)) return 'gravel'; // the ripples are loose gravel
    return 'dirt';
  };
  S.lanes = [-(half - 1), -(half / 2), 0, half / 2, half - 1];
  // rubble to roll over off the line, coins between the shows
  for (let dd = 70 + q() * 10; dd < S.goal - 6; dd += 30 + q() * 20) { const k = { d: dd, x: (q() * 2 - 1) * (half - 1), s: 0.12 + q() * 0.08 + diff * 0.04 }; if (clearAt(S, k.d, k.x, 0.6)) S.rocks.push(k); }
  for (let dd = 50; dd < S.goal - 10; dd += 30 + r() * 10) coinLine(S, dd, (r() * 2 - 1) * (half - 1.5), 5);
  fillShows(S);
}

// Cliff hairpins (the handle's place): a narrow road (edge: the road's half-width) cut down a canyon wall. Each bend's
// outside is the drop, its inside the rock face; the bends tighten down the way, and posts stand at the edge of each.
// Nothing to jump: the run ends where the bends outdo the car's steering.
let SCREE_ROW = 1.4, SCREE_N = 4, SCREE_S = 0.18, SCREE_L = 15; // the rock slope's scree fields: row step (m), stones a row, smallest stone (m)
export const setScree = (row, n, sz) => { SCREE_ROW = row; SCREE_N = n; SCREE_S = sz; };
function genHairpins(S, r, diff) {
  const P = PLACES.hairpins, W = S.wall, E = S.edge = S.roadHalf = P.edge - 0.15 * Math.min(4, S.lap), len = genLen(S), q = roughRand(S.n);
  S.vTop = P.vTop[Math.min(4, S.lap)]; // as the pass: above it the car is held back, so the bends, not the engine, decide the run
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 }, { len: 14, turn: 0, grade: -0.14 }], bends = [];
  let d = 44, head = 0, sign = r() < 0.5 ? 1 : -1;
  const per = P.perLevel * Math.pow(P.lapK, Math.min(4, S.lap)), tight = W + 4.5; // (the ground grid must not fold on the inside of a bend)
  while (d < len) {
    const need = 1 + Math.max(0, d - 44) / per, L = Math.round(26 + r() * 8);
    const apex = Math.max(tight, Math.min(P.apexMax, 2.8 / Math.tan(steerMaxOf({ handle: Math.min(40, need) }))) - r() * 3);
    let turn = sign * Math.min(1.5, L / apex / 2); if (Math.abs(head + turn) > 1.6) turn = -turn;
    segs.push({ len: L, turn, grade: -(0.28 + r() * 0.06) }); bends.push({ d0: d, d1: d + L, turn }); d += L; head += turn;
    const st = Math.round(6 + r() * 8); segs.push({ len: st, turn: 0, grade: -(0.28 + r() * 0.06) }); d += st;
    sign = -Math.sign(turn) || sign;
  }
  endRoad(segs, S.goal);
  const R = S.road = makeRoad(segs, []);
  S.bends = bends.filter(b => b.d0 < S.goal); // (the draws above still run to len, so the bends before the goal never change)
  // a side is open (the drop) on the outside of each bend, from 4 m before it to 4 m after, blending over 10 m; the drop
  // closes over the 8 m before the goal, so the run-out past it is plain road with the rock face on both sides
  const ramp = (dd, a, b) => clamp(Math.min(dd - a, b - dd) / 10 + 0.5, 0, 1);
  const openK = (dd, side) => { if (dd < OPEN_FROM || dd >= S.goal) return 0; let k = 0; for (const b of S.bends) if (Math.sign(b.turn) === side && dd > b.d0 - 9 && dd < b.d1 + 9) k = Math.max(k, ramp(dd, b.d0 - 4, b.d1 + 4)); return k * clamp((S.goal - dd) / 8, 0, 1); };
  S.open = (dd, side) => openK(dd, side) >= 0.5;
  const FACE = 0.8; S.face = E + FACE; S.wallH = 3.2; S.landW = 0; // the rock face stands 0.8 m past the road's edge: the wall is its foot
  const cliff = u => u <= FACE ? 0.05 * u : Math.min(9, 0.04 + (u - FACE) * 3.5), drop = u => -30 * smooth(clamp(u / 6, 0, 1));
  const holes = [], heaves = stretchesOf(q, 50, S.goal - 4, 55, 6, 10, 1.4, 1.8), heaveA = 0.03 + 0.02 * diff, camber = Math.tan(0.035 + 0.025 * diff);
  for (let dd = 40 + q() * 10; dd < S.goal - 4; dd += 14 + q() * 10) holes.push({ d: dd, x: (q() * 2 - 1) * (E - 1.2), r: 0.4 + q() * 0.35, h: 0.1 + q() * 0.05 + diff * 0.05 });
  S.holes = holes;
  S.groundAt = (dd, x) => {
    const u = Math.abs(x) - E; let h = 0.05 * Math.sin(dd * 0.9 + x * 0.7);
    if (u > 0) h += lerp(cliff(u), drop(u), openK(dd, Math.sign(x)));
    h += heaveA * washAt(heaves, dd) * band(x, E - 0.5, 0.5) - clamp(R.KS(dd) / 0.02, -1, 1) * clamp(x, -E, E) * camber;
    for (const p of holes) { if (Math.abs(dd - p.d) >= p.r) continue; h -= p.h * bell(Math.hypot(dd - p.d, x - p.x) / p.r); }
    return R.H(dd) + rampIn(dd) * h;
  };
  const W1 = W + 1;
  S.landProfile = (dd, sd) => { // past the driven ground: the rock wall going up, or the canyon going down to its floor
    const b = R.HS(dd), k = openK(dd, sd), n1 = 4 * vnoise(dd * 0.02, S.n + sd * 5), y0 = S.groundAt(dd, sd * W1);
    const up = [[W1, y0], [W1 + 6, b + 14 + n1], [W1 + 30, b + 40 + 2 * n1], [W1 + 160, b + 90], [W1 + 420, b + 140]];
    const down = [[W1, y0], [W1 + 6, b - 34], [W1 + 30, b - 40 - n1], [W1 + 160, b - 42], [W1 + 420, b + 60]];
    return up.map(([x, y], i) => [x, lerp(y, down[i][1], k)]);
  };
  S.offRoad = x => Math.abs(x) > E + 0.7;
  S.fallen = (dd, x, y) => Math.abs(x) > E + 0.5 && openK(dd, Math.sign(x)) > 0 && y < R.H(dd) - 3;
  const ice = S.lap >= 1 ? bends.filter(b => (b.d0 + b.d1) / 2 > 60 && q() < 0.35).map(b => ({ d0: (b.d0 + b.d1) / 2 - 5, d1: (b.d0 + b.d1) / 2 + 5 })) : [];
  S.surfAt = (dd, x) => Math.abs(x) <= E ? (ice.some(z => dd > z.d0 && dd < z.d1) ? 'ice' : Math.abs(x) > E - 1.2 ? 'gravel' : 'dirt') : 'rock';
  S.lanes = [-(E - 2), 0, E - 2];
  // the shows: each bend, and the guard posts along its outer edge; coins on the inside line; stones fallen on the road
  S.shows = [];
  for (const b of bends) {
    if (b.d0 > S.goal) break;
    const outer = Math.sign(b.turn), mid = (b.d0 + b.d1) / 2;
    S.shows.push({ kind: 'bend', d: b.d0 }, { kind: 'posts', d: mid });
    for (let dd = mid - 8; dd <= mid + 8; dd += 4) S.cones.push({ d: dd, x: outer * (E - 0.6), kind: 'post' });
    coinLine(S, mid - 6, -outer * 2.2, 4);
  }
  for (let dd = 45 + q() * 10; dd < S.goal - 4; dd += 22 + q() * 13) { const k = { d: dd, x: (q() * 2 - 1) * (E - 1.2), s: 0.08 + q() * 0.1 }; if (clearAt(S, k.d, k.x, 0.8)) S.rocks.push(k); }
  S.coins = S.coins.filter(k => k.d >= START_CLEAR);
  fillShows(S);
}

// River jumps (the boost's place): a road downhill crossing dry river beds, each wider than the one before (6 m to 16 m and
// more), a plank ramp before each, the far bank a little lower; a car short of the bank drops onto the stony bed below.
function genRiverJumps(S, r, diff) {
  const P = PLACES.riverjumps, W = S.wall, len = genLen(S), half = S.roadHalf = W - 3.6;
  const first = 64, wMax = 16 + 2 * diff, last = S.goal - 2 - 16 - wMax, n = Math.max(3, Math.floor((last - first) / 44) + 1), step = (last - first) / (n - 1);
  const beds = []; for (let i = 0; i < n; i++) { const w = Math.round(2 * lerp(6, wMax, i / (n - 1))) / 2, d0 = Math.round(first + step * i); beds.push({ d0, d1: d0 + w, w }); }
  // straight 14 m before a bed and 20 m after it (the ramp and the landing), gentle bends between
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 }];
  let d = 30, side = r() < 0.5 ? 1 : -1;
  for (const b of beds) {
    const runIn = b.d0 - 14 - d; if (runIn > 0) { segs.push({ len: runIn, turn: runIn > 20 ? side * (0.03 + r() * 0.06) : 0, grade: -P.grade * (0.9 + r() * 0.2) }); side = -side; }
    segs.push({ len: b.d1 + 20 - Math.max(d, b.d0 - 14), turn: 0, grade: -P.grade }); d = b.d1 + 20;
  }
  while (d < len) { const L = 60; segs.push({ len: L, turn: 0, grade: -P.grade }); d += L; }
  endRoad(segs, S.goal);
  const R = S.road = makeRoad(segs, beds.map((b, i) => ({ d: Math.round((b.d0 + b.d1) / 2), drop: 0.6 + 0.1 * i })));
  for (const b of beds) S.gaps.push({ d0: b.d0, d1: b.d1, hill: 0 });
  const near = (dd, x) => R.H(dd) + rampIn(dd) * (verge(W, x) + 0.03 * Math.sin(dd * 0.9 + x * 0.7));
  for (const g of S.gaps) g.floor = near(g.d0 - 0.5, 0) - P.bed; // the dry bed: stones and sand, solid (phys.js lays it)
  S.water = Math.min(...S.gaps.map(g => g.floor)) - 1;
  roadSides(S, R, near, S.gaps.map(g => ({ d0: g.d0, d1: g.d1, y: g.floor })));
  S.fallen = (dd, x, y) => S.gaps.some(g => dd >= g.d0 && dd <= g.d1 && y < g.floor + 1.6);
  S.surfAt = (dd, x) => Math.abs(x) > W - 0.2 ? 'grass' : Math.abs(x) > half ? 'gravel' : 'dirt';
  S.lanes = [-(half - 1), -(half / 2), 0, half / 2, half - 1];
  // the shows: each ramp and bed, and on the way between them a row of cones down both edges or a triangle of barrels
  S.shows = [];
  const pins = dd => { for (let rI = 0; rI < 3; rI++) for (let j = 0; j <= rI; j++) S.crates.push({ d: dd + rI * 1.05, x: (j - rI / 2) * 1.1, kind: 'pin', n: 1 }); };
  beds.forEach((b, i) => {
    const rl = 7 + b.w * 0.15, h = 0.9 + b.w * 0.06;
    S.ramps.push({ d: b.d0 - 1 - rl, x: 0, w: 2 * (W - 1.2), len: rl, h, kind: 'plank' });
    S.shows.push({ kind: 'ramp', d: b.d0 - 1 - rl }, { kind: 'bed', d: b.d0 });
    const top = S.groundAt(b.d0 - 1, 0); for (let k = 0; k < 5; k++) { const u = (k + 0.5) / 5; S.coins.push({ d: b.d0 + u * b.w, x: 0, y: top + h + 1.2 + 2.0 * Math.sin(Math.PI * u) }); }
    const nx = beds[i + 1], at = b.d1 + 16;
    if (nx && nx.d0 - 14 - at > 6) { if (i % 2) pins(at); else for (let dd = at; dd < at + 12; dd += 4) for (const sx of [-1, 1]) S.cones.push({ d: dd, x: sx * (half - 0.4) }); S.shows.push({ kind: i % 2 ? 'pins' : 'cones', d: at }); }
  });
  coinLine(S, 34, 0, 6, 2.5);
  fillShows(S);
}

// Rockfall (the body's place): a steep, rough road straight down a rock slope, tilted across toward one side: rock steps,
// scree, rubble, and boulders rolling down across the road from the uphill side as the car comes (each set off 18-32 m
// ahead of it). The car tumbles; a body that lasts gets through. It ends at the wasteland's arch (game.js draws it).
function genRockfall(S, r, diff) {
  const W = S.wall, len = genLen(S), q = roughRand(S.n), half = S.roadHalf = W - 3.4, uphill = q() < 0.5 ? 1 : -1;
  const segs = [{ len: 60, turn: 0, grade: 0 }, { len: 30, turn: 0, grade: 0 }, { len: 20, turn: 0, grade: -0.1 }], ledges = [];
  let d = 50, side = r() < 0.5 ? 1 : -1;
  while (d < len) {
    const L = Math.round(26 + r() * 18), g = -(0.26 + r() * 0.06 + diff * 0.04);
    segs.push({ len: L, turn: side * r() * 0.05, grade: g });
    if (d + L < S.goal - 4 && r() < 0.8) ledges.push({ d: d + Math.round(L * (0.3 + r() * 0.4)), drop: 1.0 + r() * 0.8 + diff * 0.6 });
    d += L; side = -side;
    const B = Math.round(22 + r() * 6 - diff * 2); segs.push({ len: B, turn: 0, grade: -0.12 }); d += B;
  }
  endRoad(segs, S.goal);
  const R = S.road = makeRoad(segs, ledges);
  const nearLedge = (dd, m) => ledges.some(l => dd > l.d - m && dd < l.d + m);
  const tilt = Math.tan(0.03 + 0.02 * diff) * uphill, rough = 0.08 + 0.02 * diff;
  const near = (dd, x) => R.H(dd) + rampIn(dd) * (verge(W, x) + rough * Math.sin(dd * 1.1 + x * 0.8) + 0.05 * Math.sin(dd * 2.3 - x * 0.4) + clamp(x, -half, half) * tilt);
  roadSides(S, R, near, [], sd => sd === uphill ? 2.2 : 0.5);
  S.harsh = true; S.tumble = true;
  S.fallen = () => false;
  // the shows: scree across the road every 28-36 m, the rock steps, the boulders
  S.shows = []; const screes = [];
  for (let dd = 40 + q() * 6; dd < S.goal - 6; dd += 28 + q() * 8) { const L = SCREE_L + q() * 6; screes.push({ d0: dd, d1: dd + L }); S.shows.push({ kind: 'scree', d: dd }); }
  for (const l of ledges) S.shows.push({ kind: 'step', d: l.d });
  S.surfAt = (dd, x) => Math.abs(x) > W - 0.2 ? 'scree' : screes.some(z => dd > z.d0 && dd < z.d1) ? 'scree' : Math.abs(x) > half ? 'gravel' : 'rock';
  S.lanes = [-(half - 1), -(half / 2), 0, half / 2, half - 1];
  // the boulders: one every 50-70 m, closer on a short stage so it still holds three (the body's show; final review)
  const bFirst = 58 + q() * 6, bLast = S.goal - 16, bN = Math.max(3, Math.floor((bLast - bFirst) / 60) + 1), bStep = (bLast - bFirst) / (bN - 1);
  for (let i = 0; i < bN; i++) {
    const dd = bFirst + i * bStep + (i > 0 && i < bN - 1 ? (q() * 2 - 1) * Math.min(4, bStep * 0.1) : 0);
    const r0 = 1.0 + q() * 0.3 + diff * 0.2, x0 = uphill * (W - 2.2), m = { kind: 'boulder', d: dd, x: x0, r: r0, trigger: dd - (18 + q() * 14), path: { dd: 5 + q() * 5, dx: -2 * x0, t: 2.6 + q() * 0.8 } };
    S.movers.push(m); S.shows.push({ kind: 'boulder', d: m.trigger });
  }
  // rubble all down the road (low stones: the wheels and the floor take the knocks) and coins
  for (let dd = 50; dd < S.goal - 4; dd += 3 + r() * 4) { if (nearLedge(dd, 3)) continue; const k = { d: dd, x: (r() * 2 - 1) * (half - 0.5), s: 0.22 + r() * 0.12 + diff * 0.05 }; if (clearAt(S, k.d, k.x, 0.3)) S.rocks.push(k); }
  for (const l of ledges) coinLine(S, l.d + 3, 0, 3);
  for (let dd = 44; dd < S.goal - 6; dd += 26 + r() * 10) if (!nearLedge(dd, 4)) coinLine(S, dd, (r() * 2 - 1) * (half - 1), 4);
  // the scree fields (after the coins, around them): loose stones strewn right across the road, rows every ~1.4 m (the body's knocks you can see: a jolt
  // over rough ground knocks only on a thing you can see, phys.js knockSeen)
  const sr = mulberry32(S.n * 6007 + 29); S.scree = screes;
  for (const z of screes) for (let dd = z.d0 + 0.8; dd < Math.min(z.d1, S.goal - 4); dd += SCREE_ROW + sr() * 0.5) { if (nearLedge(dd, 2.5)) continue;
    for (let j = 0; j < SCREE_N; j++) { const k = { d: dd + sr() * 0.6, x: -half + 0.4 + (2 * half - 0.8) * (j + 0.2 + sr() * 0.6) / SCREE_N, s: SCREE_S + sr() * 0.08 + diff * 0.03 }; if (clearAt(S, k.d, k.x, 0.2) && !S.coins.some(c => Math.abs(c.d - k.d) < 1 && Math.abs(c.x - k.x) < 0.9)) S.rocks.push(k); } }
  S.landmark = { kind: 'arch', d: S.goal };
  fillShows(S);
}

import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/addons/libs/meshopt_decoder.module.js';
import { Sky } from './vendor/addons/objects/Sky.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import * as phys from './phys.js';
import { createDamage, hitAmount, effectsOf, WHEELS as WHEEL_IDS } from './damage.js';
import * as damage from './damage.js';
import { D_MIN, mulberry32, vnoise } from './places.js';
import * as cars from './cars.js';
import * as places from './places.js';
import * as regions from './regions.js';
import * as progress from './progress.js';
import * as materials from './materials.js';
import * as tree from './tree.js';
import { createTreeView, valueOf, gadgetIcon } from './treeview.js';
import { createGadgetPlay, levelsOf } from './gadgetplay.js';
import { createLand } from './landview.js';
import * as wasteData from './land.js';
import * as snowData from './snow.js';
import * as volcanoData from './volcano.js';
import * as cityData from './city.js';
import * as spaceData from './space.js';
import { createSnow } from './snowview.js';
import { createVolcano } from './volcanoview.js';
import { createCity } from './cityview.js';
import { createSpace } from './spaceview.js';
import { makeEnding } from './ending.js';

/* ================= basics ================= */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
// look spike: which look stage 1 wears, from <html data-look>: A bright toy-like, B realistic
const LOOK = String(document.documentElement.dataset.look || (/look=a/i.test(location.hash) ? 'A' : 'B')).toUpperCase() === 'A' ? 'A' : 'B';
const rand = (a, b) => a + Math.random() * (b - a);
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const easeOutBack = t => { const c = 1.7; t = clamp(t, 0, 1) - 1; return 1 + (c + 1) * t * t * t + c * t * t; };

/* ================= tuning ================= */
const G = 9.8, DT = 1 / 120, MAX_LV = 40, PULL = 4.2;
let CAR_HALF_W = 1.0, CAR_HALF_L = 2.3; // the stage's car (setCar)
let carShape = null; // the stage's car's physics shape in car space (cars.js buildCar)
const PARTS = [
  { id: 'engine', base: 24 },  // launch speed
  { id: 'tire',   base: 20 },  // rolls further, rides over loose ground (the first buy: the bare body barely slides)
  { id: 'handle', base: 24 },  // steering range and cornering grip
  { id: 'nitro',  base: 28 },  // boost button: stronger, longer, more uses
  { id: 'body',   base: 24 },  // takes less damage
];
// prices, curves, goals and the bonus live in progress.js (TUNE: the knobs the progression simulator turns)
const tune = progress.TUNE;
const cost = (p, l, n = S.n) => progress.cost(p.base, l, n, perks.discount);
const effLv = () => progress.effOf(D.lv, S.n); // the car's levels as the physics and the damage count them on this stage
function stats(lv0, n = S.n) {
  const lv = progress.effOf(lv0, n);
  return {
    vmax: phys.vmaxOf(lv),
    // no tires yet: the bare body slides on its belly and stops quickly
    wheels: lv.tire > 0,
    roll: lv.tire ? progress.rollOf(lv) : 0.5, keep: lv.tire ? Math.min(0.96, 0.8 + 0.012 * lv.tire) : 0.55,
    steer: progress.steerMaxOf(lv),
    boosts: progress.boostsOf(lv), burn: progress.burnOf(lv), thrust: progress.thrustOf(lv),
    armor: progress.armorOf(lv.body),
  };
}
const coinValue = progress.coinValue;
// each stage's finish: its place's goal, growing with the stage number (progress.js)
const goalFor = n => progress.goalFor(n, (places.PLACES[places.placeOf(n)] || {}).goal); // (a place that is only a stretch of a connected land has its goal in progress.js's table)

// three looks per place, one per lap (lap % 3). g1-g3: the land outside the course; dirt..mud: ground types; rock: steep faces
const THEMES = {
  quarry: [
    { elev: 34, azim: 140, turb: 3, ray: 1.1, exp: 0.6, sunC: 0xfff1dc, sunI: 3.0, fog: 0xcfd9e2, fogN: 220, fogF: 1900, g1: '#6f7a45', g2: '#5f6a3a', g3: '#86894f', tree: 0x2a4a2c, mount: 0x7d8b9b, rock: 0xa39887, pine: true,
      dirt: '#8f6c4c', gravel: '#a39d93', sand: '#c4ae86', mud: '#4d3b2b' },
    { elev: 8, azim: 245, turb: 6, ray: 2.0, exp: 0.56, sunC: 0xffb47a, sunI: 2.7, fog: 0xe8bf98, fogN: 200, fogF: 1700, g1: '#8a7a3c', g2: '#7a6630', g3: '#a08a48', tree: 0x3f4a26, mount: 0x9a7a6a, rock: 0xb08c72, pine: true,
      dirt: '#94603e', gravel: '#ad998a', sand: '#c9a47c', mud: '#4f3626' },
    { elev: 40, azim: 320, turb: 10, ray: 0.5, exp: 0.6, sunC: 0xe8edf2, sunI: 1.7, hemiI: 0.85, fog: 0xb9c1c9, fogN: 140, fogF: 1200, g1: '#5f6a4a', g2: '#525d40', g3: '#6d7656', tree: 0x24402f, mount: 0x8a97a6, rock: 0x8f8d88, pine: true,
      dirt: '#76614f', gravel: '#908f8b', sand: '#b0a184', mud: '#3f342a' },
  ],
  dunes: [
    { elev: 62, azim: 160, turb: 4, ray: 0.9, exp: 0.58, sunC: 0xfff4e2, sunI: 3.3, fog: 0xe8dcc4, fogN: 260, fogF: 2300, g1: '#d8b47a', g2: '#cba46a', g3: '#e3c48e', tree: 0x4f8a34, mount: 0xb98a62, rock: 0xa8744e, pine: false,
      dirt: '#b58a5c', gravel: '#b8a48a', sand: '#dcba82', mud: '#6b5038' },
    { elev: 6, azim: 260, turb: 7, ray: 2.4, exp: 0.55, sunC: 0xff9a5a, sunI: 2.7, fog: 0xeaa878, fogN: 220, fogF: 1900, g1: '#d69a62', g2: '#c48654', g3: '#e2ae76', tree: 0x5a7a30, mount: 0xa86a52, rock: 0x9a5e42, pine: false,
      dirt: '#a8724c', gravel: '#b0927a', sand: '#d9a26c', mud: '#5e4232' },
    { elev: 3, azim: 290, turb: 3, ray: 3.2, exp: 0.5, sunC: 0xa8b8ff, sunI: 1.2, hemiI: 0.9, fog: 0x2e3650, fogN: 120, fogF: 1200, g1: '#b8a47e', g2: '#a8946e', g3: '#c4b08a', tree: 0x3a5a3a, mount: 0x2a3248, rock: 0x7a6a62, pine: false,
      dirt: '#a08870', gravel: '#a49a8e', sand: '#c8b08a', mud: '#5a4a3e' },
  ],
};

// the look spike's stage 1: A bright and toy-like (flat colours, toon shading), B realistic (textures, haze, low sun)
const TRACK_TH = {
  A: { elev: 52, azim: 145, turb: 1.5, ray: 0.7, exp: 0.72, sunC: 0xffffff, sunI: 2.6, hemiI: 1.1, fog: 0xc6ecff, fogN: 260, fogF: 1500, g1: '#7fd34e', g2: '#6cc343', g3: '#93df5c', tree: 0x3fb54f, mount: 0x9fd6c0, rock: 0xd9c7a8, pine: false,
    dirt: '#d49a5a', gravel: '#f1dfa6', sand: '#f2d38a', mud: '#9a6a3a', asphalt: '#5c6478', grass: '#7fd34e' },
  B: { elev: 24, azim: 120, turb: 7, ray: 1.7, exp: 0.85, sunC: 0xfff2e2, sunI: 3.2, hemiI: 0.2, fog: 0xa3a8b4, fogN: 140, fogF: 1900, g1: '#55633a', g2: '#4a5733', g3: '#66704a', tree: 0x23361f, mount: 0x6e7f90, rock: 0x8c867d, pine: true,
    dirt: '#6f5a44', gravel: '#8a8478', sand: '#a89676', mud: '#43372b', asphalt: '#38393b', grass: '#56653a' },
};
Object.assign(THEMES, {
  // the mountain pass: alpine day, autumn sunset, snow
  pass: [
    { elev: 46, azim: 150, turb: 3, ray: 1.0, exp: 0.6, sunC: 0xfff4e4, sunI: 3.0, fog: 0xc8d8e8, fogN: 260, fogF: 2400, g1: '#5d7a3e', g2: '#4e6a34', g3: '#7a8a4a', tree: 0x2b4a2e, mount: 0x8a99ab, rock: 0x938d86, pine: true,
      dirt: '#8a7258', gravel: '#a09a90', sand: '#b8a684', mud: '#4a3c30', rocky: '#7f7a74' },
    { elev: 7, azim: 250, turb: 6, ray: 2.2, exp: 0.56, sunC: 0xffa066, sunI: 2.6, fog: 0xe6a882, fogN: 220, fogF: 1900, g1: '#9a6a2e', g2: '#8a4e22', g3: '#b8863a', tree: 0xb5561e, mount: 0x8a6a6a, rock: 0x9e8270, pine: false,
      dirt: '#8e6444', gravel: '#a8907e', sand: '#c09a70', mud: '#4e3626', rocky: '#86706a' },
    { elev: 30, azim: 330, turb: 8, ray: 0.6, exp: 0.62, sunC: 0xeef3ff, sunI: 2.0, hemiI: 0.8, fog: 0xd5dde6, fogN: 160, fogF: 1400, g1: '#e8eef4', g2: '#d4dde6', g3: '#f4f7fa', tree: 0x2a4034, mount: 0xdfe6ee, rock: 0x8f939a, pine: true,
      dirt: '#b9b6b0', gravel: '#c4c3c0', sand: '#d8d4cc', mud: '#6a5e54', rocky: '#8f939a' },
  ],
  // the canyon: noon, sunset, night
  canyon: [
    { elev: 70, azim: 170, turb: 4, ray: 0.9, exp: 0.58, sunC: 0xfff2dc, sunI: 3.3, fog: 0xe6cfb0, fogN: 260, fogF: 2300, g1: '#c47a48', g2: '#b0663c', g3: '#d6905a', tree: 0x5a7a34, mount: 0xb86a46, rock: 0xd08a5c, pine: false,
      dirt: '#b07048', gravel: '#b8927a', sand: '#d6a070', mud: '#6a4430', rocky: '#a85e3a' },
    { elev: 5, azim: 255, turb: 7, ray: 2.6, exp: 0.55, sunC: 0xff8a4a, sunI: 2.7, fog: 0xe89a6a, fogN: 220, fogF: 1900, g1: '#c26a3a', g2: '#a85430', g3: '#d4844c', tree: 0x5a6a30, mount: 0xa0503a, rock: 0xc06a44, pine: false,
      dirt: '#a8603e', gravel: '#b0866e', sand: '#d09062', mud: '#5e3a28', rocky: '#9a4e32' },
    { elev: 3, azim: 300, turb: 3, ray: 3.2, exp: 0.5, sunC: 0x9fb0ff, sunI: 1.1, hemiI: 0.9, fog: 0x262c44, fogN: 110, fogF: 1100, g1: '#8a5a44', g2: '#7a4e3a', g3: '#9a6a52', tree: 0x3a4a3a, mount: 0x2a2a40, rock: 0x8a6250, pine: false,
      dirt: '#8a5e46', gravel: '#94806e', sand: '#a8846a', mud: '#4a3428', rocky: '#7a5444' },
  ],
  // the rock slope: grey day, fog, snow
  slope: [
    { elev: 38, azim: 140, turb: 6, ray: 0.7, exp: 0.6, sunC: 0xf2f2f0, sunI: 2.4, hemiI: 0.6, fog: 0xc4c8cc, fogN: 200, fogF: 1800, g1: '#7e7d78', g2: '#6e6d68', g3: '#8e8c86', tree: 0x2e4434, mount: 0x8a8f98, rock: 0x8a8680, pine: true,
      dirt: '#7f7468', gravel: '#9a968e', sand: '#a8a090', mud: '#4a4038', rocky: '#7a7670', scree: '#8f8a82' },
    { elev: 25, azim: 200, turb: 10, ray: 0.4, exp: 0.62, sunC: 0xe4e8ec, sunI: 1.6, hemiI: 0.9, fog: 0xb8bec4, fogN: 40, fogF: 360, g1: '#74736e', g2: '#666560', g3: '#84827c', tree: 0x2a3e30, mount: 0x9aa0a8, rock: 0x82807a, pine: true,
      dirt: '#766c62', gravel: '#908c84', sand: '#9e9688', mud: '#443a34', rocky: '#726e68', scree: '#86827a' },
    { elev: 28, azim: 320, turb: 8, ray: 0.6, exp: 0.62, sunC: 0xeef3ff, sunI: 2.0, hemiI: 0.8, fog: 0xdde4ec, fogN: 150, fogF: 1300, g1: '#eef2f6', g2: '#dce3ea', g3: '#f6f8fa', tree: 0x2a4034, mount: 0xe4eaf0, rock: 0x8a8e96, pine: true,
      dirt: '#b4b2ae', gravel: '#c6c6c4', sand: '#d6d4ce', mud: '#6a6058', rocky: '#9a9ea6', scree: '#d8dde2' },
  ],
});
/* ================= stages ================= */
// places.js makes the stage (the line, the ground, the props); here it gets its look and its props' 3D positions
const stages = {};
function dressStage(S) { // the look a stage is drawn with, and its world points as vectors
  S.th = roadPlace(S) || S.land ? (LOOK === 'B' ? regionLook(S).th : TRACK_TH.A) : THEMES[places.PLACES[S.place].gen || S.place][S.lap % 3];
  for (const list of [S.coins, S.cones, S.rocks]) for (const k of list) k.wp = new THREE.Vector3(k.wp.x, k.wp.y, k.wp.z);
  return S;
}
function getStage(n) { return stages[n] || (stages[n] = dressStage(places.makeStage(n, goalFor(n)))); }
// a place by name on a lap, whatever stage it is on (tests and balance tools): n is the stage its seed comes from
// (default: where the stage map puts it on that lap), goal defaults to that stage's goal
function getPlaceStage(place, lap = 0, goal, n) {
  const P = places.PLACES[place]; if (!P) throw new Error('no place ' + place);
  if (n === undefined) n = (regions.stageOfPlace(place) || 1) + lap * regions.BUILT;
  if (goal === undefined) goal = goalFor(n, P.goal);
  const key = `${place}:${lap}:${goal}:${n}`;
  return stages[key] || (stages[key] = dressStage(places.makePlace(place, n, goal, lap)));
}
/* ================= car (a view of the physics car) ================= */
// phys.js moves the car; `car` mirrors what the camera, HUD and effects read, in road coordinates (h is the absolute height).
function newCar() { return { d: 0, x: 0, h: 0, r: 0, s: 0, air: false, state: 'idle', t: 0, nitroT: 0, boosts: st ? st.boosts : 0, got: new Set(), cleared: false, sunk: false, wheel: 0, dMax: 0 }; }
const wrapPi = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
function syncCar(c, w, S) {
  const q = w.quat, fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
  c.d = w.d; c.x = w.x; c.h = w.pos.y; c.s = w.speed; c.air = w.air; c.state = w.state; c.t = w.t; c.nitroT = w.nitroT; c.boosts = w.boosts;
  c.cleared = w.cleared; c.sunk = w.sunk; c.dMax = w.dMax;
  c.r = wrapPi(Math.atan2(-fx, -fz) - S.road.TH(c.d)); // heading relative to the road (positive: to the left)
  return c;
}
function rampTop(S, d, x) { // height of a ramp surface under (d, x), 0 if none
  for (const rp of S.ramps) if (d >= rp.d && d <= rp.d + rp.len && Math.abs(x - rp.x) < rp.w / 2 + 1) return rp.h * (d - rp.d) / rp.len;
  return 0;
}

/* ================= save ================= */
// v15: before the sky and the moon, stage 21 and on were the wasteland again (fromV15); v14: before the night city, stage 16 and on were the wasteland again (fromV14); v13: before the gadgets (fromV13); v12: before a level did less in every later region (fromV12); v11: the wasteland and the snow country, stage 11 and on were the wasteland again (fromV11); v10: the wasteland was all there was, stage 6 and on were its places again (fromV10); v9: before the connected land (fromV9). Taken over once; nothing older is read
const SAVE_KEY = 'car3d_world_v16', V15_KEY = 'car3d_world_v15', V14_KEY = 'car3d_world_v14', V13_KEY = 'car3d_world_v13', V12_KEY = 'car3d_world_v12', V11_KEY = 'car3d_world_v11', V10_KEY = 'car3d_world_v10', V9_KEY = 'car3d_world_v9';
const fresh = () => ({ coins: 0, lv: { engine: 0, tire: 0, handle: 0, nitro: 0, body: 0 }, stage: 1, best: 0, launches: 0, steerRuns: 0, muted: false, tree: {}, points: 0, cp: [], end: 0, won: null }); // end: how many times the ending has been seen; won: the levels of the car that came through the last stage
function cleanTree(t) { // only known nodes, whole levels within each node's max
  const out = {}; if (!t || typeof t !== 'object') return out;
  for (const n of tree.NODES) { const l = Math.floor(Number(t[n.id]) || 0); if (l > 0) out[n.id] = Math.min(n.max, l); }
  return out;
}
const whole = (v, min, max = 1e15) => clamp(Math.floor(Number(v)) || 0, min, max);
// a save from before the gadgets (up to v13): the tree is a new one, every point spent in the old one is given back
const newTree = s => s && typeof s === 'object' ? { ...s, points: whole(s.points, 0) + tree.refundOld(s.tree), tree: {} } : s;
const plainV13 = s => normalize(newTree(s));
// a save from past the volcano island, from when nothing came after it: the night city, with a new car
const toCity = d => { if (d.stage > 15) { d.stage = 16; d.cp = []; d.best = 0; d.lv = regions.carAt(d.lv, 15, 16, tree.perksOf(d.tree), MAX_LV); } return d; };
// a save from past the city, from when nothing came after it: the sky, with a new car
const fromV15 = s => { const d = normalize(s); if (d.stage > 20) { d.stage = 21; d.cp = []; d.best = 0; d.lv = regions.carAt(d.lv, 20, 21, tree.perksOf(d.tree), MAX_LV); } return d; };
const fromV14 = s => toCity(normalize(s)), fromV13 = s => toCity(plainV13(s));
function normalize(s) {
  const d = fresh(); if (!s || typeof s !== 'object' || !s.lv || typeof s.lv !== 'object') return d;
  const levels = q => { const lv = {}; for (const k in d.lv) lv[k] = whole(q[k], 0, MAX_LV); return lv; };
  return { ...d, ...s, lv: levels(s.lv), end: whole(s.end, 0), won: s.won && typeof s.won === 'object' ? levels(s.won) : null, stage: whole(s.stage, 1), coins: whole(s.coins, 0), tree: cleanTree(s.tree), points: whole(s.points, 0),
    cp: Array.isArray(s.cp) ? [...new Set(s.cp.filter(i => Number.isInteger(i) && i >= 0 && i < 60))] : [] }; // 100 m marks: a stage of up to 6 km
}
// a v9 save goes on where it was. Its car was a new one at every stage; the courses now expect one carried through the
// region, so each part is raised to what a carried car usually has by that place
// a v10 save past the wasteland starts the snow country: a new car, everything else kept (coins, the tree and its points)
// a car from before a level did less in every later region (progress.js effOf): its parts are raised until it is as strong as it was
function asStrong(d) { for (const k in d.lv) d.lv[k] = progress.levelFor(d.lv[k], d.stage, MAX_LV); return d; }
const fromV12 = s => { const d = plainV13(s); return d.stage > 15 ? toCity(d) : asStrong(d); };
function fromV11(s) { // past the snow country: the volcano island, in the same way
  const d = plainV13(s); if (d.stage <= 10) return asStrong(d);
  d.stage = 11; d.cp = []; d.best = 0; d.lv = regions.carAt(d.lv, 10, 11, tree.perksOf(d.tree), MAX_LV); return d;
}
function fromV10(s, strong = true) {
  const d = plainV13(s); if (d.stage <= 5) return strong ? asStrong(d) : d;
  d.stage = 6; d.cp = []; d.best = 0; d.lv = regions.carAt(d.lv, 5, 6, tree.perksOf(d.tree), MAX_LV); return d;
}
function fromV9(s) {
  const d = fromV10(s, false); if (d.stage > 5) return d; const want = progress.ARRIVE[regions.stageInfo(d.stage).si];
  for (const k in d.lv) d.lv[k] = Math.max(d.lv[k], want[k]);
  return asStrong(d);
}
function readKey(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
// this version's save, else the v9 one taken over, else fresh
function loadSave() {
  try { if (/reset/.test(location.search + location.hash)) { for (const k of [SAVE_KEY, V15_KEY, V14_KEY, V13_KEY, V12_KEY, V11_KEY, V10_KEY, V9_KEY]) localStorage.removeItem(k); return fresh(); } } catch (e) { return fresh(); }
  const now = readKey(SAVE_KEY); if (now && now.lv) return normalize(now);
  const v15 = readKey(V15_KEY); if (v15 && v15.lv) return fromV15(v15);
  const v14 = readKey(V14_KEY); if (v14 && v14.lv) return fromV14(v14);
  const v13 = readKey(V13_KEY); if (v13 && v13.lv) return fromV13(v13);
  const v12 = readKey(V12_KEY); if (v12 && v12.lv) return fromV12(v12);
  const v11 = readKey(V11_KEY); if (v11 && v11.lv) return fromV11(v11);
  const v10 = readKey(V10_KEY); if (v10 && v10.lv) return fromV10(v10);
  const v9 = readKey(V9_KEY); return v9 && v9.lv ? fromV9(v9) : fresh();
}
let D = loadSave();
let perks = tree.perksOf(D.tree); // what the skill tree gives now: recomputed on load and after every buy
let previewLock = false; // set when the page was opened with #stage=N or #lv=N: a look, never saved
function persist() { if (previewLock) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(D)); } catch (e) {} }

/* ================= sound ================= */
let AC = null, noiseBuf = null;
function audioOn() {
  if (!AC) { const A = window.AudioContext || window.webkitAudioContext; if (A) try { AC = new A(); } catch (e) {} }
  if (AC && AC.state !== 'running' && !D.muted) AC.resume().catch(() => {}); // ('interrupted': an iPhone after a call)
}
function beep(f0, f1, dur, type = 'sine', vol = 0.12, delay = 0) {
  if (D.muted || !AC) return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.15, freq = 1200, delay = 0) {
  if (D.muted || !AC) return;
  if (!noiseBuf) { noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = AC.currentTime + delay, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(AC.destination); s.start(t); s.stop(t + dur);
}
let airSnd = null;
const sfx = {
  air: k => { // the wind, louder and higher the faster
    if (!AC || D.muted || (!airSnd && k <= 0)) return; if (!airSnd) { noise(0.02, 0.0002); const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.7; g.gain.value = 0; s.connect(f).connect(g).connect(AC.destination); s.start(); airSnd = { f, g, k: -1 }; }
    if (Math.abs(k - airSnd.k) < 0.02 && (k > 0 || airSnd.k === 0)) return; airSnd.k = k; airSnd.g.gain.setTargetAtTime(0.13 * k * k, AC.currentTime, 0.12); airSnd.f.frequency.setTargetAtTime(260 + 900 * k, AC.currentTime, 0.12); },
  tick: p => beep(140 + p * 260, 140 + p * 260, 0.05, 'sawtooth', 0.03),
  launch: p => { noise(0.45, 0.1 + 0.18 * p, 700); beep(110, 60, 0.3, 'sine', 0.25); beep(300, 900 + 300 * p, 0.3, 'sawtooth', 0.04); },
  land: i => { noise(0.18, Math.min(0.3, 0.05 + i * 0.03), 200); beep(90, 45, 0.15, 'sine', Math.min(0.3, 0.06 + i * 0.03)); },
  coin: () => { beep(1320, 1320, 0.05, 'square', 0.04); beep(1760, 1760, 0.09, 'square', 0.04, 0.05); },
  cone: () => { beep(420, 180, 0.12, 'triangle', 0.15); noise(0.08, 0.1, 1500); },
  rail: k => { noise(0.35, Math.min(0.3, 0.1 + k * 0.02), 3200); beep(800, 300, 0.3, 'sawtooth', 0.04); },
  rock: () => { noise(0.4, 0.35, 300); beep(120, 40, 0.35, 'square', 0.12); },
  broke: () => { noise(1.2, 0.4, 250); beep(200, 30, 1.0, 'sawtooth', 0.1); },
  ramp: () => beep(160, 700, 0.35, 'triangle', 0.12),
  ledge: () => beep(500, 150, 0.6, 'triangle', 0.08),
  nitro: () => { noise(0.9, 0.2, 400); beep(80, 240, 0.8, 'sawtooth', 0.05); },
  up: () => [523, 659, 784].forEach((f, i) => beep(f, f, 0.12, 'triangle', 0.1, i * 0.06)),
  no: () => beep(170, 120, 0.12, 'square', 0.05),
  cash: () => [988, 1318].forEach((f, i) => beep(f, f, 0.1, 'square', 0.04, i * 0.07)),
  goal: () => [523, 659, 784, 1046, 1318].forEach((f, i) => beep(f, f, 0.22, 'triangle', 0.12, i * 0.09)),
  pad: () => { beep(260, 1300, 0.35, 'sawtooth', 0.05); noise(0.35, 0.12, 2600); },
  crate: () => { noise(0.2, 0.28, 650); beep(190, 80, 0.14, 'square', 0.07); },
  crash: () => { noise(0.55, 0.42, 480); beep(150, 45, 0.45, 'sawtooth', 0.12); noise(0.3, 0.2, 3200, 0.06); },
  splash: () => { noise(1.0, 0.38, 900); noise(0.6, 0.25, 260, 0.06); beep(400, 90, 0.5, 'sine', 0.08); },
  spring: () => { beep(150, 720, 0.3, 'triangle', 0.16); beep(300, 980, 0.22, 'sine', 0.07, 0.05); }, slam: () => { noise(0.35, 0.36, 190); beep(95, 34, 0.38, 'sine', 0.3); noise(0.5, 0.14, 900, 0.05); }, clang: () => { beep(940, 700, 0.16, 'square', 0.05); beep(1420, 1180, 0.22, 'triangle', 0.07); noise(0.1, 0.16, 2600); },
  wheel: () => { beep(240, 620, 0.12, 'triangle', 0.14); noise(0.07, 0.16, 1800, 0.08); beep(860, 860, 0.05, 'square', 0.05, 0.1); }, flap: () => { noise(0.24, 0.2, 900); noise(0.4, 0.1, 2400, 0.08); }, drop: () => beep(1500, 620, 0.6, 'sine', 0.06), burner: () => { noise(1.1, 0.24, 620); beep(70, 190, 1.0, 'sawtooth', 0.06); },
  tier: () => { [523, 659, 784].forEach((f, i) => beep(f, f, 0.55 - i * 0.08, 'triangle', 0.11, i * 0.08)); [1046, 1318, 1568].forEach((f, i) => beep(f, f, 0.45, 'sine', 0.05, 0.26 + i * 0.05)); noise(0.5, 0.05, 6000, 0.24); },
  fall: () => { beep(1500, 240, 1.1, 'sine', 0.07); noise(0.5, 0.32, 160, 1.1); beep(80, 38, 0.45, 'sine', 0.26, 1.1); },
  post: () => { beep(260, 140, 0.12, 'square', 0.1); noise(0.12, 0.14, 900); },
  star: () => [1046, 1318, 1568, 2093].forEach((f, i) => beep(f, f, 0.14, 'triangle', 0.08, i * 0.05)),
  jet: () => { noise(1.1, 0.32, 1700); beep(120, 560, 0.55, 'sine', 0.14); },
  tow: () => { beep(240, 360, 0.28, 'triangle', 0.1); noise(0.3, 0.08, 3000); },
  ice: (k = 1) => { noise(0.28, 0.26 * k, 5200); beep(2600, 900, 0.2, 'triangle', 0.07 * k); beep(3300, 1500, 0.16, 'sine', 0.06 * k, 0.04); },
  poof: k => noise(0.32 * k, 0.2, 800),
  // the volcano island's: a stone going under, a swell coming in, a wheel running on its cable, a rubbery bubble, a gust of hot air, a bomb striking, a burn
  sink: () => { noise(0.5, 0.16, 420); beep(180, 90, 0.4, 'sine', 0.1); }, wave: () => { noise(1.6, 0.26, 620); noise(1.2, 0.2, 240, 0.25); },
  zip: () => { noise(0.9, 0.14, 4200); beep(620, 1240, 0.8, 'sawtooth', 0.035); beep(1240, 1660, 0.6, 'triangle', 0.03, 0.15); }, unzip: () => { beep(900, 300, 0.2, 'triangle', 0.09); noise(0.12, 0.16, 2400); },
  boing: () => { beep(130, 420, 0.26, 'sine', 0.24); beep(420, 250, 0.2, 'sine', 0.12, 0.2); noise(0.1, 0.1, 300); }, gust: () => { noise(1.0, 0.2, 520); beep(150, 380, 0.7, 'sine', 0.07); },
  boom: k => { noise(0.7, 0.42 * k, 170); beep(110, 32, 0.6, 'sine', 0.3 * k); noise(0.35, 0.2 * k, 1400, 0.03); }, sizzle: () => { noise(0.8, 0.26, 5200); noise(0.6, 0.2, 1500, 0.08); beep(260, 80, 0.4, 'sawtooth', 0.06); },
  // the night city's: a firework crate going off, a pane of glass, a ring of light, the loop, the wind behind another car, the bridge going up
  rocket: () => { for (let i = 0; i < 5; i++) { beep(700 + 160 * i, 2300 + 200 * i, 0.4, 'sine', 0.05, i * 0.1); noise(0.35, 0.22, 900, 0.62 + i * 0.12); beep(150, 50, 0.3, 'sine', 0.12, 0.62 + i * 0.12); } },
  glass: () => { noise(0.35, 0.3, 6200); for (let i = 0; i < 6; i++) beep(2200 + 520 * (i * 7 % 5), 1500 + 300 * i, 0.16, 'triangle', 0.05, i * 0.045); },
  ring: () => { [784, 1046, 1568].forEach((f, i) => beep(f, f * 1.01, 0.3, 'triangle', 0.09, i * 0.04)); noise(0.3, 0.07, 5200); },
  loop: () => { beep(120, 760, 0.9, 'sawtooth', 0.05); beep(240, 1180, 0.8, 'triangle', 0.07, 0.05); noise(0.9, 0.14, 1800); }, unloop: () => { beep(900, 380, 0.25, 'triangle', 0.08); noise(0.2, 0.18, 700); },
  draft: () => { noise(0.7, 0.14, 1300); beep(200, 420, 0.5, 'triangle', 0.05); }, leaf: () => { beep(70, 110, 1.4, 'sawtooth', 0.06); noise(1.2, 0.12, 260); [880, 698, 880].forEach((f, i) => beep(f, f, 0.28, 'triangle', 0.05, i * 0.3)); },
  // the sky's: a cloud one bounces on, a blown-up hut, a stream of wind
  cloud: () => { noise(0.4, 0.2, 700); beep(260, 620, 0.32, 'sine', 0.2); beep(390, 930, 0.3, 'sine', 0.08, 0.04); }, hut: () => { beep(110, 330, 0.3, 'sine', 0.26); beep(330, 200, 0.22, 'sine', 0.12, 0.24); noise(0.12, 0.12, 420); }, breeze: () => { noise(1.4, 0.2, 900); [523, 659, 784, 1046].forEach((f, i) => beep(f, f * 1.02, 0.4, 'sine', 0.05, i * 0.08)); },
  thunk: () => { noise(0.2, 0.32, 320); beep(150, 60, 0.26, 'square', 0.12); },
  crack: () => { noise(0.09, 0.16, 3800); beep(1500, 420, 0.1, 'triangle', 0.05); },
  just: () => { beep(900, 2600, 0.28, 'triangle', 0.12); beep(1800, 3200, 0.18, 'sine', 0.06, 0.05); },
};

/* ================= renderer / scene ================= */
const glc = document.getElementById('gl'), hud = document.getElementById('hud'), ctx = hud.getContext('2d');
let W = 1, H = 1, DPR = 1;
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const MAX_ANISO = renderer.capabilities.getMaxAnisotropy();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 4000);
const mapScene = new THREE.Scene(), mapCam = new THREE.PerspectiveCamera(40, 1, 0.5, 400); // the journey map's own scene (below)
let camD = 9, camH = 3.3, baseFov = 55; const camUp = () => S && S.land ? camD * 0.5 + 1.1 : camH, waitUp = () => S && S.land && W > H ? camD * 0.43 : camUp(), // waiting for a launch on a wide screen it lies flatter: the way ahead, the sky (an upright phone shows both anyway)
  lookAhead = () => W > H ? 5.5 : 11; // a wide screen looks nearer: the car sits higher, clear of the buttons
function camFit() {
  const a = W / H; baseFov = a < 1 ? 68 : 50;
  const hf = 2 * Math.atan(Math.tan(baseFov * Math.PI / 360) * a);
  camD = clamp(3.9 / Math.tan(hf / 2), 7.5, 13); camH = camD * 0.3 + 0.7;
}
function resize() {
  W = Math.max(1, innerWidth); H = Math.max(1, innerHeight); DPR = Math.min(window.devicePixelRatio || 1, 2.5);
  renderer.setPixelRatio(Math.min(DPR, 1.75)); renderer.setSize(W, H, false);
  glc.style.width = hud.style.width = W + 'px'; glc.style.height = hud.style.height = H + 'px';
  hud.width = Math.round(W * DPR); hud.height = Math.round(H * DPR);
  camera.aspect = W / H; camFit(); camera.fov = baseFov; camera.updateProjectionMatrix();
  mapCam.aspect = W / H; mapCam.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const sky = new Sky(); sky.scale.setScalar(5000); scene.add(sky);
const envSky = new Sky(); envSky.scale.setScalar(1000);
const envScene = new THREE.Scene(); envScene.add(envSky);
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null;
const sunDir = new THREE.Vector3();
const sunLight = new THREE.DirectionalLight(0xffffff, 3);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
Object.assign(sunLight.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 220 });
sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.03;
scene.add(sunLight, sunLight.target);
const hemi = new THREE.HemisphereLight(0xdfefff, 0x4a5a3a, 0.35); scene.add(hemi);
scene.fog = new THREE.Fog(0xb9d3ea, 150, 1400);

/* ================= procedural textures ================= */
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function speckle(g, w, h, n, cols, smin, smax) { for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; const s = rand(smin, smax); g.fillRect(Math.random() * w, Math.random() * h, s, s * rand(1, 3)); } }
const groundTex = canvasTex(512, 512, () => {});
function paintGround(th) {
  const g = groundTex.image.getContext('2d');
  g.fillStyle = th.g1; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 40; i++) { g.fillStyle = (i % 2 ? th.g2 : th.g3) + '55'; g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, rand(30, 90), rand(20, 60), Math.random() * 3, 0, 7); g.fill(); }
  speckle(g, 512, 512, 9000, [th.g2, th.g3, th.g1], 1, 3);
  groundTex.needsUpdate = true;
}
const chevronTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#1d1d22'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffc21a';
  for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w / 2, i * 64 - 50); g.lineTo(w, i * 64); g.lineTo(w, i * 64 + 28); g.lineTo(w / 2, i * 64 - 22); g.lineTo(0, i * 64 + 28); g.closePath(); g.fill(); }
  speckle(g, w, h, 1500, ['#00000044', '#ffffff22'], 1, 2);
});
const hazardTex = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#1c1c20'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffc21a'; for (let i = -2; i < 10; i++) { g.beginPath(); g.moveTo(i * 32, h); g.lineTo(i * 32 + 16, h); g.lineTo(i * 32 + 16 + h, 0); g.lineTo(i * 32 + h, 0); g.closePath(); g.fill(); } speckle(g, w, h, 800, ['#00000055'], 1, 2); });
const rockTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#8c8781'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 4 + Math.random() * 10) { g.fillStyle = Math.random() < 0.5 ? 'rgba(40,36,32,.22)' : 'rgba(255,250,240,.12)'; g.fillRect(0, y, w, 2 + Math.random() * 6); }
  speckle(g, w, h, 6000, ['#6f6a64', '#a49e96', '#5d5853', '#b8b2aa'], 1, 3);
  g.strokeStyle = 'rgba(30,28,26,.5)'; g.lineWidth = 1.5;
  for (let i = 0; i < 26; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let j = 0; j < 5; j++) { x += rand(-14, 14); y += rand(4, 18); g.lineTo(x, y); } g.stroke(); }
});
const concreteTex = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#9c9a95'; g.fillRect(0, 0, w, h); speckle(g, w, h, 3000, ['#8a8883', '#b0aea8'], 1, 2); g.fillStyle = 'rgba(0,0,0,.15)'; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 2, h); });
const checkerTex = canvasTex(256, 64, (g, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; g.fillRect(i * 16, j * 16, 16, 16); } });
const padTex = canvasTex(128, 256, (g, w, h) => { // glowing arrows that point forward (up the texture)
  g.fillStyle = '#0b1622'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2; i++) { const y = i * 128 + 20; g.fillStyle = '#39d8ff'; g.beginPath(); g.moveTo(w / 2, y); g.lineTo(w - 10, y + 52); g.lineTo(w - 10, y + 92); g.lineTo(w / 2, y + 40); g.lineTo(10, y + 92); g.lineTo(10, y + 52); g.closePath(); g.fill(); }
  g.strokeStyle = '#39d8ff'; g.lineWidth = 8; g.strokeRect(4, -10, w - 8, h + 20);
});
const crateTex = canvasTex(128, 128, (g, w, h) => {
  for (let y = 0; y < h; y += 16) { g.fillStyle = (y / 16) % 2 ? '#b0783a' : '#bd8646'; g.fillRect(0, y, w, 16); g.fillStyle = 'rgba(70,40,12,.55)'; g.fillRect(0, y + 15, w, 1); }
  speckle(g, w, h, 900, ['rgba(80,45,15,.25)', 'rgba(255,230,190,.15)'], 1, 3);
  g.strokeStyle = '#7a4a1c'; g.lineWidth = 16; g.strokeRect(8, 8, w - 16, h - 16);
  g.lineWidth = 14; g.beginPath(); g.moveTo(14, 14); g.lineTo(w - 14, h - 14); g.stroke();
  g.fillStyle = '#3a2a1a'; for (const [x, y] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
});
const drumTex = canvasTex(128, 64, (g, w, h) => {
  g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.35)'; for (const y of [5, 21, 41, 57]) g.fillRect(0, y, w, 3);
  g.fillStyle = '#ffffff'; g.fillRect(48, 26, 32, 12); g.fillStyle = '#222'; g.fillRect(52, 29, 24, 6);
  speckle(g, w, h, 500, ['rgba(60,40,20,.25)'], 1, 3);
});
const waterTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#2b6a82'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(${200 + rand(0, 55) | 0},235,255,${rand(0.08, 0.3)})`; g.fillRect(Math.random() * w, Math.random() * h, rand(12, 50), rand(1, 3)); }
});
// canyon walls: layers of rock in light tones (the theme's rock colour tints them), banded along the wall's height
const strataTex = canvasTex(256, 64, (g, w, h) => {
  let x = 0; while (x < w) { const bw = rand(4, 22), v = rand(0.6, 1), warm = rand(-0.06, 0.06); g.fillStyle = `rgb(${255 * v | 0},${255 * clamp(v - 0.05 + warm, 0, 1) | 0},${255 * clamp(v - 0.12 - warm, 0, 1) | 0})`; g.fillRect(x, 0, bw + 1, h); x += bw; }
  speckle(g, w, h, 1800, ['rgba(60,40,30,.25)', 'rgba(255,245,230,.2)'], 1, 3);
  g.fillStyle = 'rgba(50,30,20,.35)'; for (let i = 0; i < 10; i++) g.fillRect(rand(0, w), 0, 1.5, h);
});
// a wooden guard post: weathered white with red bands
const postTex = canvasTex(32, 128, (g, w, h) => {
  g.fillStyle = '#e8e2d6'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8362c'; for (const y of [8, 40, 72]) g.fillRect(0, y, w, 16);
  speckle(g, w, h, 300, ['rgba(80,60,40,.3)', 'rgba(255,255,255,.25)'], 1, 2);
});
const detailTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, w, h); speckle(g, w, h, 7000, ['#c9c9c9', '#f6f6f6', '#b4b4b4', '#d8d8d8'], 1, 3); });
const dotTex = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });

/* ================= materials ================= */
const loadMgr = new THREE.LoadingManager();
const texLoader = new THREE.TextureLoader(loadMgr);
const MAT = {
  ground: new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, side: THREE.DoubleSide }),
  rock: new THREE.MeshStandardMaterial({ map: rockTex, roughness: 0.95, side: THREE.DoubleSide }),
  metal: new THREE.MeshStandardMaterial({ color: 0xc3c8ce, metalness: 0.85, roughness: 0.32, side: THREE.DoubleSide }),
  concrete: new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.9, side: THREE.DoubleSide }),
  hazard: new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x5a3f2a, roughness: 0.9 }),
  log: new THREE.MeshStandardMaterial({ color: 0xc2a67e, roughness: 0.85 }), // sun-bleached: a log across the way must stand out from dark ground
  foliage: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }),
  mount: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }),
  boulder: new THREE.MeshStandardMaterial({ map: rockTex, color: 0xb0aaa2, roughness: 0.95, flatShading: true }),
  bank: new THREE.MeshStandardMaterial({ map: rockTex, color: 0x9a968c, roughness: 0.95, side: THREE.DoubleSide }),
  water: new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.08, metalness: 0.25, color: 0xc8e4ee }),
  pad: new THREE.MeshStandardMaterial({ map: padTex, emissiveMap: padTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  crate: new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.8 }),
  drum: new THREE.MeshStandardMaterial({ map: drumTex, roughness: 0.45, metalness: 0.5 }),
  terrain: new THREE.MeshStandardMaterial({ map: detailTex, vertexColors: true, roughness: 1 }),
  heap: new THREE.MeshStandardMaterial({ map: rockTex, roughness: 1, flatShading: true }),
  cactus: new THREE.MeshStandardMaterial({ color: 0x4f7d3a, roughness: 0.8 }),
  frond: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }),
  strata: new THREE.MeshStandardMaterial({ map: strataTex, roughness: 0.95, side: THREE.DoubleSide }),
  post: new THREE.MeshStandardMaterial({ map: postTex, roughness: 0.75 }),
};
/* ================= world building ================= */
const world = new THREE.Group(); scene.add(world);
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
function clearWorld() { world.traverse(o => { if (o.geometry) o.geometry.dispose(); }); world.clear(); }
// A strip along the road. prof(d) returns cross-section points [[x, yAbs], ...] in increasing x.
function ribbon(R, d0, d1, step, prof, mat, uScale = 0, vScale = 10, shadow = true) {
  const ds = []; for (let d = d0; d < d1 - 0.01; d += step) ds.push(d); ds.push(d1);
  const C = prof(ds[0]).length, pos = new Float32Array(ds.length * C * 3), uv = new Float32Array(ds.length * C * 2), idx = [];
  ds.forEach((d, r) => {
    const pts = prof(d); let u = 0;
    for (let c = 0; c < C; c++) {
      if (c > 0) u += Math.hypot(pts[c][0] - pts[c - 1][0], pts[c][1] - pts[c - 1][1]);
      R.point(d, pts[c][0], pts[c][1], V); const k = r * C + c;
      pos[k * 3] = V.x; pos[k * 3 + 1] = V.y; pos[k * 3 + 2] = V.z;
      uv[k * 2] = uScale ? u / uScale : c / (C - 1); uv[k * 2 + 1] = d / vScale;
    }
  });
  for (let r = 0; r < ds.length - 1; r++) for (let c = 0; c < C - 1; c++) { const a = r * C + c, b = a + C; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = shadow; world.add(m); return m;
}
function placeInstanced(geo, mat, list, shadow = true) { // list: [{p: Vector3, ry, s: [sx,sy,sz]}]
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); m.count = list.length;
  list.forEach((o, i) => { Q.setFromAxisAngle(UP, o.ry || 0); M4.compose(o.p, Q, V2.set(...(o.s || [1, 1, 1]))); m.setMatrixAt(i, M4); if (o.col !== undefined) m.setColorAt(i, new THREE.Color(o.col)); });
  m.castShadow = shadow; m.receiveShadow = false; world.add(m); return m;
}
const pineGeo = mergeGeometries([new THREE.ConeGeometry(1.7, 3.4, 7).translate(0, 3.0, 0), new THREE.ConeGeometry(1.3, 2.8, 7).translate(0, 4.6, 0), new THREE.ConeGeometry(0.85, 2.2, 7).translate(0, 6.0, 0)]);
const leafGeo = mergeGeometries([new THREE.IcosahedronGeometry(1.7, 1).translate(0, 3.4, 0), new THREE.IcosahedronGeometry(1.25, 1).translate(0.3, 4.6, 0.2)]);
const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 2.6, 6).translate(0, 1.3, 0);
const mountGeo = new THREE.ConeGeometry(1, 1, 7);
function addTrees(list, th) {
  if (!list.length) return;
  const sh = list.map(o => ({ p: o.p, ry: o.ry, s: [o.sc, o.sc * o.sy, o.sc], col: new THREE.Color(th.tree).multiplyScalar(0.75 + o.k * 0.5).getHex() }));
  placeInstanced(trunkGeo, MAT.trunk, sh);
  placeInstanced(th.pine ? pineGeo : leafGeo, MAT.foliage, sh);
}
const mesaGeo = new THREE.CylinderGeometry(0.72, 1, 1, 9);
function addMountains(R, th, baseY, minDist, rr, geo = mountGeo, hk = 1) {
  const list = [], probes = []; for (let d = 0; d < R.len; d += 25) probes.push(R.point(d, 0, 0, new THREE.Vector3()));
  for (let tries = 0; list.length < 55 && tries < 600; tries++) {
    const d = rr() * R.len, side = rr() < 0.5 ? -1 : 1, off = minDist + rr() * 900;
    R.point(d, side * off, baseY, V);
    const w = 220 + rr() * 380;
    if (probes.some(p => Math.hypot(p.x - V.x, p.z - V.z) < w / 2 + minDist * 0.6)) continue; list.push({ p: V.clone(), ry: rr() * 6, s: [w, (180 + rr() * 380) * (th.pine ? 1.5 : 1) * hk, w] });
  }
  MAT.mount.color.set(th.mount); placeInstanced(geo, MAT.mount, list, false);
}
/* ---- the places: open ground on the same grid as the physics, and the scenery around it ---- */
const smooth01 = t => (t = clamp(t, 0, 1), t * t * (3 - 2 * t));
// the ground the car drives on: the physics grid (phys.js createStageWorld: 1 m across, a row every metre, none over the
// water), coloured by ground type, steep faces (ledges, crest edges) shaded to rock; normals from the height function
function buildGround(S) {
  const R = S.road, W1 = S.wall + 1, th = S.th, g = S.groundAt;
  const C = { dirt: new THREE.Color(th.dirt), gravel: new THREE.Color(th.gravel), sand: new THREE.Color(th.sand), mud: new THREE.Color(th.mud), rock: new THREE.Color(th.rocky ?? th.rock), scree: new THREE.Color(th.scree ?? th.gravel), snow: new THREE.Color(0xeef3f8), ice: new THREE.Color(0xa8d2ea), asphalt: new THREE.Color(th.asphalt ?? '#444'), grass: new THREE.Color(th.grass ?? th.g1) }, rock = new THREE.Color(th.rock);
  const DM = -R.f(0), D0 = Math.ceil(DM), D1 = Math.floor(R.len - 1);
  const inGap = (a, b) => S.gaps.some(q => b > q.d0 && a < q.d1);
  const ds = []; for (let i = 0; D0 + i * places.ROW_D <= D1; i++) ds.push(D0 + i * places.ROW_D);
  for (const q of S.gaps) for (const d of [q.d0, q.d1]) if (d > D0 && d < D1 && !ds.includes(d)) ds.push(d);
  ds.sort((a, b) => a - b);
  const cols = []; for (let x = -W1; x <= W1 + 1e-6; x += 1) cols.push(x);
  const nC = cols.length, n = ds.length * nC, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [];
  const e = 0.35, c = new THREE.Color();
  ds.forEach((d, r) => {
    const t = R.TH(d), ct = Math.cos(t), st = Math.sin(t);
    for (let k = 0; k < nC; k++) {
      const x = cols[k], i = r * nC + k;
      R.point(d, x, g(d, x), V); pos[i * 3] = V.x; pos[i * 3 + 1] = V.y; pos[i * 3 + 2] = V.z;
      const gx = (g(d, x + e) - g(d, x - e)) / (2 * e), gd = (g(d + e, x) - g(d - e, x)) / (2 * e);
      const nx = -gx * ct + gd * st, nz = gx * st + gd * ct, l = Math.hypot(nx, 1, nz); // up - gx * right - gd * forward
      nor[i * 3] = nx / l; nor[i * 3 + 1] = 1 / l; nor[i * 3 + 2] = nz / l;
      c.copy(C[S.surfAt(d, x)] || C.dirt).multiplyScalar(0.88 + 0.24 * vnoise(d * 0.23 + x * 0.41, S.n * 3 + 1));
      const steep = Math.hypot(gx, gd); if (steep > 0.7) c.lerp(rock, Math.min(1, (steep - 0.7) / 0.7));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; uv[i * 2] = x / 4; uv[i * 2 + 1] = d / 4;
    }
  });
  for (let r = 0; r < ds.length - 1; r++) if (!inGap(ds[r], ds[r + 1])) for (let k = 0; k < nC - 1; k++) { const a = r * nC + k, b = a + 1, e2 = a + nC, f = e2 + 1; idx.push(a, b, e2, b, f, e2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  const m = new THREE.Mesh(geo, MAT.terrain); m.receiveShadow = true; world.add(m);
  return { cols, mesh: m };
}
// height of a cross-section [[x, y], ...] (x increasing) at x
const profAt = (pts, x) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const t = (x - pts[i - 1][0]) / Math.max(1e-3, pts[i][0] - pts[i - 1][0]); return lerp(pts[i - 1][1], pts[i][1], t); } return pts[pts.length - 1][1]; };
const mirror = (pts, sd) => sd > 0 ? pts : pts.map(([x, y]) => [-x, y]).reverse();
// on the inside of a bend, scenery further out than the bend's radius would fold over itself: keep it inside
const insideOf = (R, d, sd) => { const k = R.KS(d) * -sd; return k > 0.002 ? 0.65 / k : 1e9; };
// the oasis: the water, and the cut banks where the ground stops (vertical faces across the floor, like the physics)
function buildWater(S, cols) {
  const R = S.road, W1 = S.wall + 1;
  for (const q of S.gaps) {
    for (const d of [q.d0, q.d1]) {
      const pos = [], idx = []; cols.forEach((x, k) => { R.point(d, x, S.water - 1, V); pos.push(V.x, V.y, V.z); R.point(d, x, S.groundAt(d, x), V); pos.push(V.x, V.y, V.z); if (k) { const a = (k - 1) * 2; idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const uvs = []; cols.forEach(x => uvs.push(x / 4, 0, x / 4, 1)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      const m = new THREE.Mesh(g, MAT.bank); m.receiveShadow = true; world.add(m);
    }
    ribbon(R, q.d0 - 30, q.d1 + 30, 4, () => [[-W1 - 90, S.water], [W1 + 90, S.water]], MAT.water, 14, 14, false);
  }
}
// quarry: the floor of a pit; its walls are cut in rock benches, scrubland and pines above, mountains far off
function buildQuarry(S) {
  const R = S.road, th = S.th, W1 = S.wall + 1, rr = mulberry32(99 + S.n);
  MAT.rock.color.set(th.rock);
  const wall = (d, sd) => { const g = S.groundAt(d, sd * W1), b = R.HS(d), cl = x => Math.min(x, Math.max(W1 + 1, insideOf(R, d, sd)));
    return [[W1, g - 0.02], [W1 + 1.4, g + 0.45], [W1 + 2.6, b + 6.5], [W1 + 8, b + 6.9], [W1 + 9.4, b + 13], [W1 + 17, b + 13.4], [W1 + 18.6, b + 20]].map(([x, y]) => [cl(x), y]); };
  const land = (d, sd) => { const b = R.HS(d) + 20, n1 = 6 * vnoise(d * 0.02, S.n + sd * 7), cl = x => Math.min(x, Math.max(W1 + 1, insideOf(R, d, sd)));
    return [[W1 + 18.6, b], [W1 + 40, b + 3 + n1], [W1 + 90, b + 8 + 2 * n1], [W1 + 240, b + 16]].map(([x, y]) => [cl(x), y]); };
  for (const sd of [-1, 1]) {
    ribbon(R, D_MIN, R.len - 1, 1, d => mirror(wall(d, sd), sd), MAT.rock, 6, 6);
    ribbon(R, D_MIN, R.len - 1, 3, d => mirror(land(d, sd), sd), MAT.ground, 10, 10, false);
  }
  const trees = [];
  for (let i = 0; i < 700; i++) {
    const d = rr() * (R.len + 40) - 50, sd = rr() < 0.5 ? -1 : 1, off = W1 + 21 + Math.pow(rr(), 1.4) * 160;
    if (off > insideOf(R, d, sd) * 0.9) continue;
    trees.push({ p: R.point(d, sd * off, profAt(land(d, sd), off) - 0.3, new THREE.Vector3()), ry: rr() * 6.28, sc: 0.8 + rr() * 0.9, sy: 0.85 + rr() * 0.5, k: rr() });
  }
  addTrees(trees, th);
  // loose heaps of spoil on the benches
  const heaps = [];
  for (let i = 0; i < 26; i++) { const d = rr() * R.len, sd = rr() < 0.5 ? -1 : 1, off = rr() < 0.5 ? W1 + 5 : W1 + 13, h = 1.5 + rr() * 2.5; if (off > insideOf(R, d, sd) * 0.9) continue; heaps.push({ p: R.point(d, sd * off, profAt(wall(d, sd), off) - 0.2, new THREE.Vector3()), ry: rr() * 6, s: [h * 1.6, h, h * 1.6] }); }
  placeInstanced(mountGeo, MAT.heap, heaps, false); MAT.heap.color.set(th.gravel);
  addMountains(R, th, R.hMin - 30, 600, rr);
}
// dunes: sand to the horizon, rock outcrops, the oasis with its palms, mountains far off
function buildDunes(S, cols) {
  const R = S.road, th = S.th, W1 = S.wall + 1, rr = mulberry32(55 + S.n), q = S.gaps[0];
  const near = d => q ? smooth01(1 - (Math.abs(d - (q.d0 + q.d1) / 2) - (q.d1 - q.d0) / 2) / 40) : 0; // 1 at the oasis, 0 from 40 m away
  const OFF = [0, 3, 9, 20, 38, 65, 105, 160, 240, 340], AMP = [0, 0.8, 3, 7, 12, 17, 24, 30, 34, 28];
  const dune = (d, sd) => { const b = S.groundAt(d, sd * W1), base = R.HS(d), k = near(d), wet = q && d > q.d0 - 2 && d < q.d1 + 2;
    return OFF.map((o, i) => {
      if (!i) return [W1, wet ? S.water - 1.2 : b - 0.02];
      let y = lerp(b, base, Math.min(1, o / 20)) + AMP[i] * (0.35 + 0.65 * vnoise(d * 0.018 + i * 2.7, S.n + sd * 5));
      if (q) y = lerp(y, S.water - 1.5, k * (i < 6 ? 1 : 0.5));
      return [W1 + Math.min(o, Math.max(1, insideOf(R, d, sd) - W1)), y]; }); };
  for (const sd of [-1, 1]) ribbon(R, D_MIN, R.len - 1, 2, d => mirror(dune(d, sd), sd), MAT.ground, 8, 8, false);
  buildWater(S, cols);
  // palms round the oasis, cacti and rocks over the sand
  const palms = [], cacti = [], rocks = [];
  if (q) for (let i = 0; i < 40; i++) {
    const d = q.d0 - 25 + rr() * (q.d1 - q.d0 + 50), sd = rr() < 0.5 ? -1 : 1, off = W1 + 3 + rr() * 30, y = profAt(dune(d, sd), off);
    if (y < S.water + 0.3) continue;
    const sc = 0.8 + rr() * 0.5; palms.push({ p: R.point(d, sd * off, y - 0.2, new THREE.Vector3()), ry: rr() * 6.28, s: [sc, sc, sc], k: rr() });
  }
  for (let i = 0; i < 160; i++) { const d = rr() * R.len, sd = rr() < 0.5 ? -1 : 1, off = W1 + 3 + Math.pow(rr(), 1.5) * 120, y = profAt(dune(d, sd), off); if (y < S.water + 0.5 || off > insideOf(R, d, sd) * 0.9) continue; cacti.push({ p: R.point(d, sd * off, y + 1.4, new THREE.Vector3()), ry: rr() * 6.28, s: [1, 0.7 + rr() * 0.5, 1] }); }
  for (let i = 0; i < 50; i++) { const d = rr() * R.len, sd = rr() < 0.5 ? -1 : 1, off = W1 + 12 + rr() * 200, y = profAt(dune(d, sd), off), s = 2 + rr() * 9; if (off > insideOf(R, d, sd) * 0.9) continue; rocks.push({ p: R.point(d, sd * off, y + s * 0.2, new THREE.Vector3()), ry: rr() * 6, s: [s * 1.3, s * 0.8, s] }); }
  placeInstanced(palmTrunkGeo, MAT.trunk, palms); placeInstanced(palmLeafGeo, MAT.frond, palms.map(o => ({ ...o, col: new THREE.Color(th.tree).multiplyScalar(0.8 + o.k * 0.4).getHex() })));
  placeInstanced(cactusGeo, MAT.cactus, cacti); MAT.boulder.color.set(th.rock).multiplyScalar(1.15); placeInstanced(boulderGeo, MAT.boulder, rocks);
  addMountains(R, th, R.hMin - 10, 700, rr);
}
// how open a side of the course is at d: 0 where the ground at the edge is up at the road (rock face), 1 where it has dropped
const openOf = (S, d, sd) => clamp((S.road.H(d) - S.groundAt(d, sd * (S.wall + 1))) / 25, 0, 1);
const clampIn = (R, d, sd, W1) => x => Math.min(x, Math.max(W1 + 1, insideOf(R, d, sd)));
// a profile pulled in by clampIn keeps its slope: each point takes the height the profile has where it lands, so a bend's
// inside never stacks the far heights into a sheer wall
const bound = (pts, cl) => pts.map(([x]) => { const c = cl(x); return [c, profAt(pts, c)]; });
// mountain pass: on the closed side the rock face the road is cut into, on the open side the cliff down to a valley far
// below with its forest; mountains all round. Each side blends between the two as the course opens.
function buildPass(S) {
  const R = S.road, th = S.th, W1 = S.wall + 1, rr = mulberry32(77 + S.n), valley = R.hMin - 60;
  MAT.rock.color.set(th.rock);
  const face = (d, sd) => { const g = S.groundAt(d, sd * W1), k = openOf(S, d, sd), cl = clampIn(R, d, sd, W1), n = 4 * vnoise(d * 0.05, S.n + sd * 3);
    const up = [g, g + 9 + n, g + 24 + n, g + 34 + n], dn = [g, g - 30, Math.max(valley, g - 80), valley];
    return bound([0, 2, 6, 14].map((o, i) => [W1 + o, lerp(up[i], dn[i], k)]), cl); };
  const land = (d, sd) => { const y0 = face(d, sd)[3][1], k = openOf(S, d, sd), cl = clampIn(R, d, sd, W1), n = vnoise(d * 0.02, S.n + sd * 9);
    const up = [y0, y0 + 14 + 8 * n, y0 + 40 + 20 * n, y0 + 90], dn = [y0, valley + 2, valley + 24 + 10 * n, valley + 150 + 30 * n]; // the valley floor, then the far mountainside across it
    return bound([14, 40, 110, 300].map((o, i) => [W1 + o, lerp(up[i], dn[i], k)]), cl); };
  for (const sd of [-1, 1]) {
    ribbon(R, D_MIN, R.len - 1, 1, d => mirror(face(d, sd), sd), MAT.rock, 6, 6);
    ribbon(R, D_MIN, R.len - 1, 3, d => mirror(land(d, sd), sd), MAT.ground, 10, 10, false);
  }
  const trees = [];
  for (let i = 0; i < 900; i++) {
    const d = rr() * (R.len + 40) - 50, sd = rr() < 0.5 ? -1 : 1, off = W1 + 16 + Math.pow(rr(), 1.3) * 260;
    if (off > insideOf(R, d, sd) * 0.9) continue;
    trees.push({ p: R.point(d, sd * off, profAt(land(d, sd), off) - 0.3, new THREE.Vector3()), ry: rr() * 6.28, sc: 0.9 + rr() * 1.1, sy: 0.85 + rr() * 0.5, k: rr() });
  }
  addTrees(trees, th);
  addMountains(R, th, valley - 20, 520, rr);
}
// canyon: layered red walls rise on both sides; each chasm drops to the river far below; mesas on the plateau beyond
function buildCanyon(S, cols) {
  const R = S.road, th = S.th, W1 = S.wall + 1, rr = mulberry32(31 + S.n);
  MAT.strata.color.set(th.rock); MAT.bank.color.set(th.rock);
  const wet = d => S.gaps.some(q => d > q.d0 - 1 && d < q.d1 + 1), top = (d, sd) => R.HS(d) + 44 + 8 * vnoise(d * 0.03, S.n + sd * 4);
  const wall = (d, sd) => { const g = S.groundAt(d, sd * W1), b = R.HS(d), n = vnoise(d * 0.03, S.n + sd * 4), cl = clampIn(R, d, sd, W1);
    return bound([[W1, wet(d) ? S.water - 1 : g - 0.4], [W1 + 0.05, g - 0.02], [W1 + 1.5, g + 2.5], [W1 + 3, b + 14 + 4 * n], [W1 + 6, b + 16 + 4 * n], [W1 + 8, b + 28 + 6 * n], [W1 + 14, b + 30 + 6 * n], [W1 + 17, top(d, sd)]], cl); };
  const rim = (d, sd) => { const t = top(d, sd), cl = clampIn(R, d, sd, W1); return bound([[W1 + 17, t], [W1 + 60, t + 2], [W1 + 220, t + 8]], cl); };
  for (const sd of [-1, 1]) {
    ribbon(R, D_MIN, R.len - 1, 1, d => mirror(wall(d, sd), sd), MAT.strata, 9, 8);
    ribbon(R, D_MIN, R.len - 1, 4, d => mirror(rim(d, sd), sd), MAT.ground, 10, 10, false);
  }
  buildWater(S, cols);
  // boulders fallen at the foot of the walls
  const rocks = [];
  for (let i = 0; i < 60; i++) { const d = rr() * R.len, sd = rr() < 0.5 ? -1 : 1, off = W1 + 0.6 + rr() * 2, s = 0.8 + rr() * 2.2; if (wet(d) || off > insideOf(R, d, sd) * 0.9) continue; rocks.push({ p: R.point(d, sd * off, S.groundAt(d, sd * W1) + s * 0.3, new THREE.Vector3()), ry: rr() * 6, s: [s * 1.3, s * 0.8, s] }); }
  MAT.boulder.color.set(th.rock).multiplyScalar(0.9); placeInstanced(boulderGeo, MAT.boulder, rocks);
  addMountains(R, th, R.hMin + 30, 420, rr, mesaGeo, 0.35);
}
// rock slope: the mountainside falls away with the course, rubble banks at its edges, outcrops, sparse pines, peaks far off
function buildSlope(S) {
  const R = S.road, th = S.th, W1 = S.wall + 1, rr = mulberry32(13 + S.n);
  const side = (d, sd) => { const g = S.groundAt(d, sd * W1), b = R.HS(d), n = vnoise(d * 0.025, S.n + sd * 6), cl = clampIn(R, d, sd, W1);
    return bound([[W1, g - 0.02], [W1 + 3, g + 1.2 + n], [W1 + 10, b + 4 + 3 * n], [W1 + 30, b + 10 + 6 * n], [W1 + 80, b + 22 + 10 * n], [W1 + 220, b + 50 + 20 * n]], cl); };
  for (const sd of [-1, 1]) ribbon(R, D_MIN, R.len - 1, 2, d => mirror(side(d, sd), sd), MAT.ground, 8, 8, false);
  const crops = [], trees = [];
  for (let i = 0; i < 110; i++) { const d = rr() * R.len, sd = rr() < 0.5 ? -1 : 1, off = W1 + 4 + Math.pow(rr(), 1.3) * 160, s = 1.5 + rr() * 6; if (off > insideOf(R, d, sd) * 0.9) continue;
    crops.push({ p: R.point(d, sd * off, profAt(side(d, sd), off) + s * 0.15, new THREE.Vector3()), ry: rr() * 6, s: [s * 1.4, s * 0.9, s * 1.1] }); }
  for (let i = 0; i < 160; i++) { const d = rr() * R.len, sd = rr() < 0.5 ? -1 : 1, off = W1 + 50 + rr() * 170; if (off > insideOf(R, d, sd) * 0.9) continue;
    trees.push({ p: R.point(d, sd * off, profAt(side(d, sd), off) - 0.3, new THREE.Vector3()), ry: rr() * 6.28, sc: 0.7 + rr() * 0.8, sy: 0.85 + rr() * 0.5, k: rr() }); }
  MAT.boulder.color.set(th.rock).multiplyScalar(1.15); placeInstanced(boulderGeo, MAT.boulder, crops);
  addTrees(trees, th);
  addMountains(R, th, R.hMin - 40, 600, rr);
}
// a saguaro, centred like its physics body (a cylinder 3.2 m tall): trunk, cap and two arms
const cactusGeo = (() => {
  const P = [new THREE.CylinderGeometry(0.3, 0.34, 2.9, 10).translate(0, -0.15, 0), new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.3, 0)];
  for (const [s, h, y] of [[-1, 0.9, 0.1], [1, 0.7, -0.3]]) P.push(new THREE.CylinderGeometry(0.17, 0.17, 0.6, 8).rotateZ(Math.PI / 2).translate(s * 0.55, y, 0), new THREE.CylinderGeometry(0.16, 0.18, h, 8).translate(s * 0.8, y + h / 2, 0), new THREE.SphereGeometry(0.16, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(s * 0.8, y + h, 0));
  return mergeGeometries(P);
})();
// a palm: a gently bent trunk and a crown of drooping fronds
const PALM_TOP = new THREE.Vector3(Math.sin(1.1) * 0.9, 6.6, 0);
const palmTrunkGeo = (() => { const pts = []; for (let i = 0; i <= 6; i++) pts.push(new THREE.Vector3(Math.sin(i / 6 * 1.1) * 0.9, i * 1.1, 0)); return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.2, 7); })();
const palmLeafGeo = mergeGeometries(Array.from({ length: 9 }, (_, i) => {
  const g = new THREE.PlaneGeometry(1, 1, 1, 6), p = g.attributes.position;
  for (let j = 0; j < p.count; j++) { const L = (p.getY(j) + 0.5) * 3.6, u = p.getX(j) * 0.9 * (1 - L / 4.4); p.setXYZ(j, L, -0.07 * L * L + 0.2 * L, u); }
  g.computeVertexNormals(); g.rotateY(i / 9 * Math.PI * 2 + (i % 2) * 0.2); g.translate(PALM_TOP.x, PALM_TOP.y, PALM_TOP.z); return g;
}));
/* ---- the look spike's stage 1: the same road in two looks ---- */
let toyGrad = null, toySky = null;
function toonGrad() { if (toyGrad) return toyGrad; const t = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return toyGrad = t; }
const toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: toonGrad(), ...o });
function toySkyTex() {
  if (toySky) return toySky;
  toySky = canvasTex(16, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2f8fff'); gr.addColorStop(0.42, '#7cc4ff'); gr.addColorStop(0.5, '#d4f1ff'); gr.addColorStop(1, '#bfe6ff'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  toySky.mapping = THREE.EquirectangularReflectionMapping; return toySky;
}
// a heightmap drawn on a canvas turned into a normal map (B's bumpy surfaces)
function normalFrom(src, k = 2) {
  const w = src.width, h = src.height, a = src.getContext('2d').getImageData(0, 0, w, h).data, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), out = g.createImageData(w, h), H = (x, y) => a[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (H(x + 1, y) - H(x - 1, y)) * k, dy = (H(x, y + 1) - H(x, y - 1)) * k, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    out.data[i] = (-dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255; }
  g.putImageData(out, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAX_ANISO; return t;
}
// the road's surface, across its width (u 0..1) and 24 m along (v): markings painted in
function roadTex(look) {
  const w = 256, h = 1024, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const hc = document.createElement('canvas'); hc.width = w; hc.height = h; const hg = hc.getContext('2d'); hg.fillStyle = '#808080'; hg.fillRect(0, 0, w, h);
  if (look === 'A') { g.fillStyle = '#5c6478'; g.fillRect(0, 0, w, h); g.fillStyle = '#66708a'; g.fillRect(0, 0, w, 6); }
  else {
    g.fillStyle = '#3b3c3e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) { const v = 40 + Math.random() * 70 | 0; g.fillStyle = `rgba(${v},${v},${v + 2},${0.35 + Math.random() * 0.4})`; const x = Math.random() * w, y = Math.random() * h, sz = 0.6 + Math.random() * 1.8; g.fillRect(x, y, sz, sz);
      hg.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.4})`; hg.fillRect(x, y, sz, sz); }
    for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(20,20,22,${0.08 + Math.random() * 0.12})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 40, 20 + Math.random() * 90, Math.random(), 0, 7); g.fill(); }
    for (const x of [w * 0.3, w * 0.7]) { g.fillStyle = 'rgba(15,15,16,.18)'; g.fillRect(x - 14, 0, 28, h); } // tyre-worn tracks
    g.strokeStyle = 'rgba(18,18,18,.55)'; g.lineWidth = 1.3; // cracks, sealed in tar
    for (let i = 0; i < 14; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let j = 0; j < 8; j++) { x += (Math.random() - 0.5) * 30; y += Math.random() * 26; g.lineTo(x, y); } g.stroke(); }
  }
  // edge lines and the centre line (B: a double yellow; A: white dashes)
  g.fillStyle = look === 'A' ? '#ffffff' : 'rgba(235,235,225,.92)'; g.fillRect(10, 0, 9, h); g.fillRect(w - 19, 0, 9, h);
  if (look === 'A') for (let y = 0; y < h; y += 256) g.fillRect(w / 2 - 6, y + 40, 12, 140);
  else { g.fillStyle = 'rgba(226,178,42,.92)'; g.fillRect(w / 2 - 11, 0, 7, h); g.fillRect(w / 2 + 4, 0, 7, h); }
  if (look === 'B') speckle(g, w, h, 4000, ['rgba(0,0,0,.18)', 'rgba(255,255,255,.06)'], 1, 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAX_ANISO;
  return { map: t, normal: look === 'B' ? normalFrom(hc, 3) : null };
}
function grassTex() { // B's grass: blades in many greens, with a normal map
  const w = 256, c = document.createElement('canvas'); c.width = c.height = w; const g = c.getContext('2d'), hc = document.createElement('canvas'); hc.width = hc.height = w; const hg = hc.getContext('2d');
  g.fillStyle = '#4f5d33'; g.fillRect(0, 0, w, w); hg.fillStyle = '#404040'; hg.fillRect(0, 0, w, w);
  for (let i = 0; i < 9000; i++) { const x = Math.random() * w, y = Math.random() * w, l = 3 + Math.random() * 7, a = -Math.PI / 2 + (Math.random() - 0.5) * 0.9, v = Math.random();
    g.strokeStyle = `rgb(${60 + v * 70 | 0},${80 + v * 70 | 0},${30 + v * 30 | 0})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    hg.strokeStyle = `rgba(255,255,255,${0.3 + v * 0.5})`; hg.beginPath(); hg.moveTo(x, y); hg.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); hg.stroke(); }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${90 + Math.random() * 40 | 0},${80 + Math.random() * 30 | 0},40,.18)`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * w, 8 + Math.random() * 20, 5 + Math.random() * 14, Math.random() * 3, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAX_ANISO;
  return { map: t, normal: normalFrom(hc, 2.5) };
}
const TOY_COLS = [0xff5d5d, 0xffd23f, 0x4da3ff, 0x5bd16b, 0xff9f43, 0xb06cff];
// How each region looks in look B: its theme, the ground photos of its pack, and what it scatters past the rails
const REGION_LOOK = {
  wasteland: { th: TRACK_TH.B, rock: 'dry_riverbed_rock', grass: 'aerial_grass_rock', sand: 'gravelly_sand', iron: 'rusty_corrugated_iron',
    scatter: ['quiver_tree_02', 'wild_rooibos_bush', 'dead_tree_trunk_02', 'namaqualand_boulder_02', 'namaqualand_boulder_03'],
    junk: ['old_tyre', 'rusted_wheel_rim_01', 'metal_jerrycan', 'wooden_crate_01', 'metal_toolbox', 'propane_tank'] },
};
const regionLook = S => REGION_LOOK[regions.stageInfo(S.n).region.id] || REGION_LOOK.wasteland;
const ROCKY = new Set(['hairpins', 'riverjumps', 'rockfall']); // places whose road and land are bare rock
// a ground surface as drawn: the pack's photos, or plain colours while it has not loaded
function surfMat(P, s, o = {}) {
  const base = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...o }, th = TRACK_TH.B;
  if (!P.ready) return new THREE.MeshStandardMaterial({ color: new THREE.Color(th[s] || (s === 'rock' || s === 'scree' ? '#7d766c' : s === 'ice' ? '#cfe6f2' : th.dirt)), roughness: s === 'ice' ? 0.1 : 0.95, ...base });
  switch (s) {
    case 'asphalt': return phMat(P, 'asphalt_02', { color: 0xc8c8c8, ...base });
    case 'dirt': return phMat(P, 'gravelly_sand', { color: 0x9c8b78, ...base });
    case 'gravel': return phMat(P, 'gravelly_sand', base);
    case 'scree': return phMat(P, 'gravelly_sand', { color: 0x9c968c, ...base });
    case 'sand': return phMat(P, 'gravelly_sand', { color: 0xf0dcb0, ...base });
    case 'mud': return phMat(P, 'gravelly_sand', { color: 0x4d3c2c, roughness: 0.4, ...base });
    case 'rock': return phMat(P, 'dry_riverbed_rock', base);
    case 'ice': return new THREE.MeshStandardMaterial({ color: 0xd4e8f2, roughness: 0.08, metalness: 0.05, normalMap: P.tex.gravelly_sand.nor, normalScale: new THREE.Vector2(0.1, 0.1), ...base });
    case 'snow': return new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.9, ...base });
    default: return phMat(P, 'aerial_grass_rock', base);
  }
}
// a strip over the road where alpha(d, x) (0..1) says how much of it shows: soft-edged patches of another surface
function decal(R, d0, d1, xs, y, alpha, mat) {
  const ds = []; for (let d = d0; d < d1 - 0.01; d += 1) ds.push(d); ds.push(d1);
  const C = xs.length, pos = new Float32Array(ds.length * C * 3), uv = new Float32Array(ds.length * C * 2), col = new Float32Array(ds.length * C * 4), idx = [];
  let any = false;
  ds.forEach((d, r) => xs.forEach((x, c) => { R.point(d, x, y(d, x), V); const k = r * C + c, a = alpha(d, x); if (a > 0) any = true;
    pos.set([V.x, V.y, V.z], k * 3); uv.set([x / 4, d / 4], k * 2); col.set([1, 1, 1, a], k * 4); }));
  if (!any) return null;
  for (let r = 0; r < ds.length - 1; r++) for (let c = 0; c < C - 1; c++) { const a = r * C + c, b = a + C; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; world.add(m); return m;
}
// fewer draw calls: the plain meshes added to the stage from child `from` on are joined, one mesh per material
function mergeByMaterial(from) {
  const groups = new Map();
  for (const o of world.children.slice(from)) {
    if (!o.isMesh || o.isInstancedMesh || o.userData.solo || !o.geometry.index) continue;
    o.updateMatrix(); const key = [o.material.uuid, o.castShadow, o.receiveShadow, o.renderOrder, Object.keys(o.geometry.attributes).sort().join()].join('|');
    if (!groups.has(key)) groups.set(key, []); groups.get(key).push(o);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map(o => o.geometry.clone().applyMatrix4(o.matrix)), merged = mergeGeometries(geos); for (const g of geos) g.dispose();
    if (!merged) continue;
    const m = new THREE.Mesh(merged, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; m.renderOrder = list[0].renderOrder;
    for (const o of list) { world.remove(o); o.geometry.dispose(); } world.add(m);
  }
}
// A road-style place (every wasteland stage) in look B, from its region's pack P (plain stand-ins until it has loaded):
// the road and its patches of other surfaces, the verges, the land past the rails (the stage's own shape), creek banks or
// dry beds, every stretch of side wall as drawn (a steel rail, or a rock face where the wall is tall), scenery and junk
// past the rails (no colliders), and the region's landmark
function buildRoad(S, P, groundMesh) {
  const from = world.children.length, LK = regionLook(S), rocky = ROCKY.has(S.place);
  const bell = u => { u = Math.abs(u); return u >= 1 ? 0 : (1 - u * u) ** 2; };
  const R = S.road, W = S.wall, W1 = W + 1, LW = S.landW || 0, g = S.groundAt, rr = mulberry32(5150 + S.n), th = S.th, PB = P.ready;
  const gaps = S.gaps, inGap = (d, m = 0) => gaps.some(q => d > q.d0 - m && d < q.d1 + m);
  const runs = (d0, d1, m) => { const out = []; let a = d0; for (const q of [...gaps].sort((x, y) => x.d0 - y.d0)) { if (q.d1 + m < a || q.d0 - m > d1) continue; if (q.d0 - m > a) out.push([a, q.d0 - m]); a = Math.max(a, q.d1 + m); } if (a < d1) out.push([a, d1]); return out; };
  const half = S.roadHalf, across = []; for (let x = -half; x <= half + 1e-6; x += 0.5) across.push(x);
  // the road: its main surface (the commonest down the middle), painted lines when it is asphalt
  const count = {}; for (let d = 0; d < S.goal; d += 2) { const s = S.surfAt(d, 0); count[s] = (count[s] || 0) + 1; }
  const main = Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
  const roadMat = surfMat(P, main, { polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const tile = main === 'asphalt' ? 4 : 2.5; // metres a photo tile covers: loose ground shows its grain closer up
  for (const [a, b] of runs(D_MIN, R.len - 1, 0.02)) ribbon(R, a, b, 1, d => across.map(x => [x, g(d, x) + 0.012]), roadMat, tile, tile, false);
  if (main === 'asphalt') {
    const line = col => new THREE.MeshStandardMaterial({ color: col, roughness: 0.75, normalMap: PB ? P.tex.asphalt_02.nor : null, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const white = line(0xdedcd2), yellow = line(0xd9a62a);
    for (const [x0, x1, m] of [[-half + 0.25, -half + 0.4, white], [half - 0.4, half - 0.25, white], [-0.2, -0.08, yellow], [0.08, 0.2, yellow]])
      for (const [a, b] of runs(D_MIN, R.len - 1, 0.02)) ribbon(R, a, b, 1, d => [[x0, g(d, x0) + 0.016], [x1, g(d, x1) + 0.016]], m, 1, 4, false);
  }
  // patches of every other surface on and beside the road (gravel edges, mud, scree, sand, ice), soft-edged
  const pxs = []; for (let x = -half - 1; x <= half + 1 + 1e-6; x += 0.5) pxs.push(x);
  const kinds = new Set(); for (let d = D_MIN; d < R.len - 1; d += 1) for (const x of pxs) { const s = S.surfAt(d, x); if (s !== main && s !== 'grass') kinds.add(s); }
  for (const s of kinds) { const m = surfMat(P, s, { transparent: true, vertexColors: true, depthWrite: false });
    for (const [a, b] of runs(D_MIN, R.len - 1, 0.02)) decal(R, a, b, pxs, (d, x) => g(d, x) + 0.02, (d, x) => S.surfAt(d, x) === s ? 1 : 0, m); }
  // the verges out to the rail and a metre past it: rock on rocky places, grass and stones elsewhere (a hairpin's rock face
  // and drop are in this strip too: the ground grid's own shape)
  const vm = surfMat(P, rocky ? 'rock' : 'grass', { polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  for (const sd of [-1, 1]) { const xs = []; for (let x = half + 0.5; x <= W1 + LW + 1e-6; x += 0.5) xs.push(x);
    for (const [a, b] of runs(D_MIN, R.len - 1, 0.02)) ribbon(R, a, b, 1, d => mirror(xs.map(x => [x, g(d, sd * x) + 0.01]), sd), vm, 6, 6, false); }
  // the land past it: the stage's own shape (rock on rocky places), then far ridges in the region's grassland photo
  const dipAt = d => { let k = 0; for (const q of gaps) { const m = (q.d0 + q.d1) / 2, hw = (q.d1 - q.d0) / 2 + 3; k = Math.max(k, bell((d - m) / (hw + 6))); } return k; };
  const cl = (d, sd) => x => Math.min(x, Math.max(W1 + 1, insideOf(R, d, sd)));
  const near = (d, sd) => S.landProfile(d, sd).map(([x, y]) => [cl(d, sd)(x), y]);
  const farOf = (d, sd) => { const b = R.HS(d), up = sd < 0 ? 1.6 : 0.8, c = cl(d, sd), n = near(d, sd), e = n[n.length - 1];
    return [e, [c(W1 + 700), b + (95 + 40 * vnoise(d * 0.006, S.n + sd * 5)) * up], [c(W1 + 1100), b + (170 + 90 * vnoise(d * 0.004, S.n + sd * 7)) * up], [c(W1 + 1700), b + 60 * up]]; };
  const land = (d, sd) => [...near(d, sd), ...farOf(d, sd).slice(1)];
  const nearMat = surfMat(P, rocky ? 'rock' : 'grass', { side: THREE.DoubleSide, polygonOffset: false }), farMat = surfMat(P, 'grass', { side: THREE.DoubleSide, polygonOffset: false });
  for (const sd of [-1, 1]) { ribbon(R, D_MIN, R.len - 1, 2, d => mirror(near(d, sd), sd), nearMat, 6, 6, false); ribbon(R, D_MIN, R.len - 1, 2, d => mirror(farOf(d, sd), sd), farMat, 14, 14, false); }
  // creeks and dry beds: banks where the road stops, as wide and as deep as the physics' banks; water, or a bed of sand
  // and stones (a dry bed's floor is solid in the physics, at gap.floor)
  const dry = !S.creekWater, BX = W1 + LW;
  const waterMat = PB ? new THREE.MeshStandardMaterial({ color: 0x29413c, roughness: 0.04, metalness: 0.05, normalMap: P.tex.gravelly_sand.nor, normalScale: new THREE.Vector2(0.12, 0.12), transparent: true, opacity: 0.9 })
    : new THREE.MeshStandardMaterial({ map: waterTex, color: 0x6f8f86, roughness: 0.06, metalness: 0.3 });
  const bankMat = surfMat(P, 'rock', { side: THREE.DoubleSide, polygonOffset: false }), bedMat = dry ? surfMat(P, 'sand', { polygonOffset: false }) : bankMat;
  const stones = [];
  gaps.forEach((q, i) => {
    const wy = dry ? q.floor + 1.5 : S.creekWater[i], floor = dry ? q.floor : wy - 1.5, lo = Math.min(S.water - 1, floor);
    if (!dry) ribbon(R, q.d0 - 8, q.d1 + 8, 1, () => [[-W1 - 200, wy], [W1 + 200, wy]], waterMat, 14, 14, false);
    for (const d of [q.d0, q.d1]) { const xs = []; for (let x = -BX; x <= BX + 1e-6; x += 1) xs.push(x);
      const pos = [], idx = [], uvs = []; xs.forEach((x, k) => { R.point(d, x, lo, V); pos.push(V.x, V.y, V.z); R.point(d, x, g(d, x), V); pos.push(V.x, V.y, V.z); uvs.push(x / 4, lo / 4, x / 4, g(d, x) / 4);
        if (k) { const a = (k - 1) * 2; idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); } });
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, bankMat); m.receiveShadow = true; world.add(m); }
    ribbon(R, q.d0 - 0.5, q.d1 + 0.5, 1, () => [[-BX - 4, floor], [BX + 4, floor]], bedMat, 4, 4, false);
    if (dry) for (let k = 0; k < (q.d1 - q.d0) * 4; k++) { const d = q.d0 + 0.6 + rr() * (q.d1 - q.d0 - 1.2), x = (rr() * 2 - 1) * BX, s = 0.15 + rr() * rr() * 0.6;
      stones.push({ p: R.point(d, x, floor - s * 0.15, new THREE.Vector3()), ry: rr() * 6.28, s: [s * (1 + rr() * 0.6), s, s * (1 + rr() * 0.6)] }); }
  });
  if (stones.length) PB ? placeInstanced(phGeo(P, 'namaqualand_boulder_03', [1, 1, 1], true), P.models.namaqualand_boulder_03.mat, stones) : placeInstanced(boulderGeo, MAT.boulder, stones);
  // every stretch of side wall the physics has (phys.wallRuns): a low wall is a steel W-beam on posts with its top at the
  // wall's top; a tall one (a hairpin's) a rock face standing where the wall stands
  const hw = S.wallH ?? 40, fx = S.face ?? S.wall, steel = new THREE.MeshStandardMaterial({ color: 0xb9bec3, metalness: 0.8, roughness: 0.38 }), posts = [];
  const faceMat = surfMat(P, 'rock', { side: THREE.DoubleSide, polygonOffset: false });
  for (const run of phys.wallRuns(S)) {
    const sd = run.sd, a = run.ds[0], b = run.ds[run.ds.length - 1];
    if (hw <= 1.5) {
      const top = hw - 0.05;
      for (let d = a; d <= b + 1e-6; d += 2) posts.push({ p: R.point(d, sd * (fx + 0.12), g(d, sd * fx) + top / 2, new THREE.Vector3()), ry: R.TH(d), s: [0.1, top + 0.05, 0.12] });
      ribbon(R, a, b, 1, d => { const y = g(d, sd * fx); return mirror([[fx - 0.02, y + top - 0.3], [fx - 0.06, y + top - 0.2], [fx - 0.02, y + top - 0.1], [fx - 0.06, y + top]], sd); }, steel, 1, 4);
    } else ribbon(R, a, b, 1, d => { const y = g(d, sd * fx), n = 0.08 * vnoise(d * 0.7, S.n + sd * 3);
      return mirror([[fx, y - 1], [fx - 0.05 + n, y + hw * 0.35], [fx + n, y + hw * 0.7], [fx, y + hw], [fx + 0.7, y + hw + 0.5]], sd); }, faceMat, 3, 3);
  }
  if (posts.length) placeInstanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x8d9298, metalness: 0.6, roughness: 0.5 }), posts);
  // scenery on the land: quiver trees, shrubs, fallen trunks and boulders (rocky places: mostly boulders), no colliders
  const trees = [], rocks = [];
  for (let i = 0; i < 1100; i++) {
    const d = rr() * (R.len + 60) - 60, sd = rr() < 0.5 ? -1 : 1, off = W1 + LW + 4 + Math.pow(rr(), 1.7) * 170;
    if (off > insideOf(R, d, sd) * 0.9 || dipAt(d) > 0.3) continue;
    const y = profAt(land(d, sd), off) - 0.2, p = R.point(d, sd * off, y, new THREE.Vector3());
    if (rr() < (rocky ? 0.45 : 0.08)) rocks.push({ p, ry: rr() * 6, s: [1 + rr() * 2, 0.7 + rr() * 1.4, 1 + rr() * 2] });
    else trees.push({ p, ry: rr() * 6.28, sc: 0.8 + rr() * 0.8, k: rr() });
  }
  if (PB) {
    const all = [...trees.map(o => ({ p: o.p, ry: o.ry, k: o.k, sc: o.sc })), ...rocks.map(o => ({ p: o.p, ry: o.ry, k: rr(), sc: o.s[0] * 0.8, rock: true }))];
    const sc = Object.fromEntries(LK.scatter.map(id => [id, []]));
    for (const o of all) {
      if (o.rock) sc[o.k < 0.5 ? 'namaqualand_boulder_02' : 'namaqualand_boulder_03'].push({ p: o.p, ry: o.ry, s: Array(3).fill(0.9 + o.sc) });
      else if (o.k < 0.16) sc.quiver_tree_02.push({ p: o.p, ry: o.ry, s: Array(3).fill(2.6 + o.sc * 1.3) });
      else if (o.k < 0.2) sc.dead_tree_trunk_02.push({ p: o.p, ry: o.ry, s: Array(3).fill(0.8 + o.sc * 0.4) });
      else if (o.k < 0.62) sc.wild_rooibos_bush.push({ p: o.p, ry: o.ry, s: Array(3).fill(1.1 + o.sc * 0.8) });
    }
    for (const [id, list] of Object.entries(sc)) if (list.length) placeInstanced(phGeo(P, id, null, true), P.models[id].mat, list);
    // the inventor's country: piles of junk just past the rails (tyres and rims lying flat, cans, crates, tool boxes, gas bottles)
    const lie = id => { const geo = phGeo(P, id, null, false).rotateX(Math.PI / 2); geo.computeBoundingBox(); return geo.translate(0, -geo.boundingBox.min.y, 0); };
    const junk = Object.fromEntries(LK.junk.map(id => [id, []]));
    for (let d = 14 + rr() * 10; d < S.goal; d += 16 + rr() * 22) {
      const sd = rr() < 0.5 ? -1 : 1, off = W1 + LW + 1.5 + rr() * 6;
      if (S.open(d, sd) || inGap(d, 6) || off > insideOf(R, d, sd) * 0.9) continue;
      for (let j = 0, nj = 2 + (rr() * 3 | 0); j < nj; j++) {
        const id = LK.junk[(rr() * LK.junk.length) | 0], dd = d + (rr() - 0.5) * 3, oo = off + (rr() - 0.5) * 2.4, y = profAt(land(dd, sd), oo);
        const stack = id === 'old_tyre' ? 1 + (rr() * 3 | 0) : 1;
        for (let k = 0; k < stack; k++) junk[id].push({ p: R.point(dd, sd * oo, y + k * 0.17, new THREE.Vector3()), ry: rr() * 6.28, s: [1, 1, 1] });
      }
    }
    for (const [id, list] of Object.entries(junk)) if (list.length) placeInstanced(id === 'old_tyre' || id === 'rusted_wheel_rim_01' ? lie(id) : phGeo(P, id, null, true), P.models[id].mat, list);
  } else { addTrees(trees.map(o => ({ ...o, sy: 0.9 + o.k * 0.6 })), th); placeInstanced(boulderGeo, MAT.boulder, rocks); MAT.boulder.color.set(th.rock); addMountains(R, th, R.hMin - 30, 650, rr); }
  if (!rocky) { // telegraph poles along the right, their wires sagging between; a warning sign before each creek
    const poles = [], arms = [], wood2 = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 }), tops = [];
    for (let d = -20; d < R.len - 10; d += 32) { if (inGap(d, 4)) continue; const off = W1 + LW + 3, y = profAt(land(d, 1), off), p = R.point(d, off, y + 4.5, new THREE.Vector3());
      poles.push({ p, ry: R.TH(d), s: [1, 1, 1] }); arms.push({ p: R.point(d, off, y + 8.4, new THREE.Vector3()), ry: R.TH(d), s: [1, 1, 1] }); tops.push(R.point(d, off, y + 8.5, new THREE.Vector3())); }
    placeInstanced(new THREE.CylinderGeometry(0.13, 0.17, 9, 7), wood2, poles); placeInstanced(new THREE.BoxGeometry(1.8, 0.12, 0.12), wood2, arms);
    const wirePos = []; for (let i = 0; i + 1 < tops.length; i++) for (const ox of [-0.75, 0.75]) { const a = tops[i], b = tops[i + 1]; for (let j = 0; j < 8; j++) { for (const t of [j / 8, (j + 1) / 8]) { const sag = -0.9 * Math.sin(Math.PI * t); wirePos.push(lerp(a.x, b.x, t) + ox * Math.cos(R.TH(0)), lerp(a.y, b.y, t) + sag, lerp(a.z, b.z, t) - ox * Math.sin(R.TH(0))); } } }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wirePos, 3)); world.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1a1a1a })));
  }
  const signTex = canvasTex(128, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.translate(w / 2, h / 2); c.rotate(Math.PI / 4); c.fillStyle = '#1a1a1a'; c.fillRect(-44, -44, 88, 88); c.fillStyle = '#f3c623'; c.fillRect(-40, -40, 80, 80); c.rotate(-Math.PI / 4);
    c.strokeStyle = '#1a1a1a'; c.lineWidth = 6; c.beginPath(); c.moveTo(-30, 12); for (let x = -30; x <= 30; x += 10) c.lineTo(x, 12 + ((x / 10) % 2 ? -6 : 6)); c.stroke(); c.fillStyle = '#1a1a1a'; c.fillRect(-26, -22, 8, 22); c.fillRect(18, -22, 8, 22); });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, transparent: true, roughness: 0.5, side: THREE.DoubleSide });
  for (const q of gaps) { const d = q.d0 - 30, p = R.point(d, W + 0.6, g(d, W) + 1.3, new THREE.Vector3()); const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), MAT.metal); post.position.copy(p); world.add(post);
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), signMat); sg.position.copy(p).add(new THREE.Vector3(0, 1.1, 0)); sg.rotation.y = R.TH(d); sg.castShadow = true; world.add(sg); }
  addLandmark(S, P, regions.stageInfo(S.n).si === 4);
  mergeByMaterial(from);
}
// The region's landmark (the wasteland's: a rock arch). On the region's fifth stage it stands over the road at the goal;
// on the others it is on the horizon, about 900 m past the road's end along its last heading, so the journey can be seen
let landmark = null;
function archGeo() { // a half ring on two legs (span 2, top at 1, legs down to -0.8), its rock lumpy
  const c = new THREE.CatmullRomCurve3([[-1.06, -0.8], [-1.02, -0.2], [-0.93, 0.38], [-0.62, 0.82], [0, 1.02], [0.62, 0.82], [0.93, 0.38], [1.02, -0.2], [1.06, -0.8]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const g = new THREE.TubeGeometry(c, 64, 0.24, 12, false), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.05 * Math.sin(x * 9.1 + z * 7.3) * Math.cos(y * 8.3) + 0.04 * Math.sin(y * 17 + x * 3);
    p.setXYZ(i, x + n.getX(i) * k, y + n.getY(i) * k, z + n.getZ(i) * k); uv.setXY(i, uv.getX(i) * 10, uv.getY(i) * 2); }
  g.computeVertexNormals(); return g;
}
const HORIZON_AT = [1450, 1200, 950, 700]; // the landmark's distance from the start on a region's stages 1-4 (m)
function addLandmark(S, P, atGoal) {
  const R = S.road, mat = P.ready ? phMat(P, 'dry_riverbed_rock', { color: 0xd9b08a }) : new THREE.MeshStandardMaterial({ color: 0xa8835f, roughness: 0.95 });
  const m = new THREE.Mesh(archGeo(), mat); m.userData.solo = true; m.castShadow = true; m.receiveShadow = true;
  if (atGoal) { const s = S.wall + 5; R.point(S.goal, 0, R.H(S.goal), m.position); m.rotation.y = R.TH(S.goal); m.scale.setScalar(s); }
  else { // on the horizon, nearer each stage: straight on past the road's end, at least 150 m beyond it (final review)
    const e = R.len - 1, a = R.point(e, 0, 0, new THREE.Vector3()), o = R.point(0, 0, 0, new THREE.Vector3()), f = a.clone().sub(o).setY(0), run = f.length(), s = 70;
    const far = Math.max(run + 150, HORIZON_AT[Math.min(HORIZON_AT.length - 1, regions.stageInfo(S.n).si)]);
    f.normalize(); m.position.copy(o).addScaledVector(f, far); m.position.y = R.H(e) - 10; m.rotation.y = Math.atan2(f.x, f.z); m.scale.setScalar(s); }
  world.add(m); landmark = m;
}
function applyTheme(th) {
  for (const u of [sky.material.uniforms, envSky.material.uniforms]) { u.turbidity.value = th.turb; u.rayleigh.value = th.ray; u.mieCoefficient.value = 0.005; u.mieDirectionalG.value = 0.8; }
  sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - th.elev), THREE.MathUtils.degToRad(th.azim));
  sky.material.uniforms.sunPosition.value.copy(sunDir); envSky.material.uniforms.sunPosition.value.copy(sunDir);
  renderer.toneMappingExposure = th.exp;
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene, 0.02); scene.environment = envRT.texture;
  sunLight.color.set(th.sunC); sunLight.intensity = th.sunI;
  scene.fog.color.set(th.fog); scene.fog.near = th.fogN; scene.fog.far = th.fogF;
  hemi.intensity = th.hemiI || 0.35;
  paintGround(th);
}
let Wd = null; // the stage's physics world (phys.js)
const roadPlace = S => !!S.landProfile; // a road-style place (the wasteland's): one road between rails, land past them
const TOD = [[0, 0.12], [0.75, 1], [0.03, 0.14], [0.1, 0.25], [0.82, 1.28]]; // the time of day each stage of the land begins and ends at (landview.setTime)
const LANDS = { land: { data: wasteData, make: createLand }, snow: { data: snowData, make: createSnow }, volcano: { data: volcanoData, make: createVolcano }, city: { data: cityData, make: createCity }, space: { data: spaceData, make: createSpace } }, landOf = S => LANDS[regions.stageInfo(S.n).region.land]; // each region's connected land: its data and what draws it
const todOf = S => (land.TOD || TOD)[S.stretch];
let land = null, landId = '', tod = 0; // the drawn land (landview.js), built once; the time of day it shows, 0 morning to 1 evening
function buildLandStage() {
  clearWorld(); applyTheme(S.th); scene.background = null; sky.visible = false; skyDome.visible = false; landmark = null;
  const id = regions.stageInfo(S.n).region.land; if (land && landId !== id) { if (land.dispose) land.dispose(); else land.root.visible = false; land = null; const keep = packIdsOf(S.n); for (const k in PACKS) if (!keep.includes(k)) restPack(PACKS[k]); } // one land, and its pictures, at a time in the graphics memory
  if (!land) { landId = id; land = LANDS[id].make({ P: packOf(S), PL: PACKS[id] || NO_PACK, scene, phGeo, phMat, campGeo, cars, archGeo, aniso: MAX_ANISO, pmrem, hear: k => state === 'fly' && sfx[k](), tintFx: (r, g, b) => fxSmoke.p.material.color.setRGB(r, g, b) }); fxSmoke.p.material.color.set(0xffffff); }
  land.root.visible = true; land.place(landOf(S).data.AT[S.stretch]); land.resetRun(); land.showGoal(S.stretch); tod = todOf(S)[0];
  camp = new THREE.Group(); camp.name = 'camp'; campSpin = []; buildCamp(S, packOf(S)); world.add(camp);
  setCar(S.car); updCarParts(); buildSling();
  if (Wd) Wd.free();
  Wd = phys.createStageWorld(RAPIER, S, carShape); Wd.placeCar(0, 0, 0, effLv());
  buildStageObjects();
}
function buildStage() {
  if (S.land) return buildLandStage();
  if (land) land.root.visible = false;
  clearWorld(); applyTheme(S.th);
  const { cols, mesh } = buildGround(S);
  const road = roadPlace(S);
  sky.visible = !(road && LOOK === 'A'); scene.background = road && LOOK === 'A' ? toySkyTex() : null;
  skyDome.visible = false; scene.environmentIntensity = 1; if (road && LOOK === 'B' && packOf(S).ready) phSky(S, packOf(S));
  landmark = null; if (road) buildRoad(S, packOf(S), mesh); // every road-style place (the wasteland) is drawn the look-B way
  else ({ quarry: () => buildQuarry(S), dunes: () => buildDunes(S, cols), pass: () => buildPass(S), canyon: () => buildCanyon(S, cols), slope: () => buildSlope(S) })[places.PLACES[S.place].gen || S.place](); // the stopgap wasteland places reuse the old builders until world Task 7
  camp = new THREE.Group(); camp.name = 'camp'; campSpin = []; if (road) buildCamp(S, packOf(S)); world.add(camp);
  setCar(S.car); updCarParts(); buildSling();
  if (Wd) Wd.free();
  Wd = phys.createStageWorld(RAPIER, S, carShape); Wd.placeCar(0, 0, 0, effLv());
  buildStageObjects();
}

/* ================= the journey map ================= */
// After a clear, about 2 s of the continent seen from above at an angle (any tap skips): five lands on a sea (the
// wasteland's sand, the snow country, a volcano island off the coast, the city, the cloud tower with the rocket), the
// 25 stages as dots on one road, the inventor's car driving from the cleared dot to the next. Lands not built yet are
// grey with a padlock over them; a land the car drives into lights up. Its own small scene, drawn by the main renderer.
const MAP_DUR = 2.0;
let mapT = 0, mapFrom = 0, mapTo = 0, mapLeaving = false, mapBuilt = false;
const MAP = { lands: [], dots: [], curve: null, token: null, locks: [], look: new THREE.Vector3(), hop: false };
const MAP_LANDS = [ // where each region's land lies (x east, z south), its size, colour and top height
  { col: 0xd4b07a, cx: -17.5, cz: 0.4, rx: 6.0, rz: 4.4, h: 0.5, seed: 1 },
  { col: 0xedf2f6, cx: -5.6, cz: -0.6, rx: 6.0, rz: 4.6, h: 0.54, seed: 2 },
  { col: 0x55463d, cx: 3.6, cz: 7.6, rx: 4.0, rz: 3.3, h: 0.5, seed: 3 },
  { col: 0x9ba2a8, cx: 8.6, cz: -1.8, rx: 5.6, rz: 4.4, h: 0.52, seed: 4 },
  { col: 0xdde6ef, cx: 19.2, cz: -0.4, rx: 5.0, rz: 4.2, h: 0.5, seed: 5 },
];
const mapMat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0.02 });
function mapBlob(L) {
  const sh = new THREE.Shape();
  for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, k = 1 + 0.1 * Math.sin(3 * a + L.seed) + 0.05 * Math.sin(7 * a + L.seed * 2);
    const x = Math.cos(a) * L.rx * k, z = Math.sin(a) * L.rz * k; i ? sh.lineTo(x, -z) : sh.moveTo(x, -z); }
  return new THREE.ExtrudeGeometry(sh, { depth: L.h, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.25, bevelSegments: 2, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(L.cx, 0, L.cz);
}
// where stage dot i (0..24) lies: five on each land, west to east (round the volcano on the island)
function mapDotPos(i) {
  const L = MAP_LANDS[Math.floor(i / 5)], k = i % 5, y = 0.66;
  if (Math.floor(i / 5) === 2) { const a = Math.PI * (0.95 - k * 0.42); return new THREE.Vector3(L.cx + Math.cos(a) * L.rx * 0.62, y, L.cz - Math.sin(a) * L.rz * 0.55); }
  const u = k / 4 - 0.5; return new THREE.Vector3(L.cx + u * L.rx * 1.35, y, L.cz + Math.sin(u * Math.PI * 1.6 + L.seed) * L.rz * 0.35);
}
function buildMap() {
  mapBuilt = true; mapScene.background = new THREE.Color(0x86b9dd);
  mapScene.add(new THREE.HemisphereLight(0xe6f2ff, 0x5a4a3a, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-6, 14, 9); mapScene.add(sun);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(140, 90).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2b6f99, roughness: 0.3, metalness: 0.1 }));
  sea.position.set(1, 0.1, 2); mapScene.add(sea);
  const put = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); (parent || mapScene).add(m); return m; };
  const rnd = mulberry32(77);
  MAP_LANDS.forEach((L, ri) => {
    const g = new THREE.Group(), top = L.h + 0.12; mapScene.add(g);
    const mats = [], mk = c => { const m = mapMat(c); m.userData.col = c; mats.push(m); return m; };
    put(mapBlob(L), mk(L.col), 0, 0, 0, g);
    const at = (u, v) => [L.cx + u * L.rx, top, L.cz + v * L.rz];
    if (ri === 0) { // mesas, cacti, the rock arch at the far end
      for (const [u, v, r, h] of [[-0.6, -0.55, 0.9, 0.9], [0.1, 0.6, 0.7, 0.6], [0.55, -0.6, 0.6, 1.1]]) { const p = at(u, v); put(new THREE.CylinderGeometry(r * 0.8, r, h, 7), mk(0xb5653d), p[0], top + h / 2, p[2], g); }
      for (let i = 0; i < 7; i++) { const p = at(rnd() * 1.4 - 0.7, rnd() * 1.2 - 0.6); put(new THREE.CylinderGeometry(0.06, 0.07, 0.4, 6), mk(0x4f7a3a), p[0], top + 0.2, p[2], g); }
      const d = mapDotPos(4); put(new THREE.TorusGeometry(0.62, 0.16, 6, 14, Math.PI), mk(0xb06a45), d.x + 0.6, top, d.z, g).rotation.y = Math.PI / 2;
    } else if (ri === 1) { // snowy peaks, pines, the ice castle
      for (const [u, v, r, h] of [[-0.55, -0.6, 1.2, 1.9], [0.15, -0.7, 1.0, 1.5], [0.6, 0.55, 0.9, 1.3]]) { const p = at(u, v); put(new THREE.ConeGeometry(r, h, 7), mk(0xf7fafc), p[0], top + h / 2, p[2], g); }
      for (let i = 0; i < 10; i++) { const p = at(rnd() * 1.4 - 0.7, rnd() * 1.2 - 0.6); put(new THREE.ConeGeometry(0.18, 0.55, 6), mk(0x2f5a3c), p[0], top + 0.27, p[2], g); }
      const d = mapDotPos(9); put(new THREE.BoxGeometry(0.9, 0.6, 0.7), mk(0xbfe3f2), d.x + 0.7, top + 0.3, d.z - 0.5, g); put(new THREE.ConeGeometry(0.28, 0.6, 6), mk(0x9fd0e8), d.x + 0.7, top + 0.9, d.z - 0.5, g);
    } else if (ri === 2) { // the volcano, glowing at the top
      put(new THREE.ConeGeometry(2.0, 2.4, 10), mk(0x3a302b), L.cx, top + 1.2, L.cz, g);
      const glow = new THREE.MeshStandardMaterial({ color: 0xff7a2a, emissive: 0xff4a10, emissiveIntensity: 2 }); glow.userData.col = 0xff7a2a; mats.push(glow);
      put(new THREE.CylinderGeometry(0.35, 0.3, 0.1, 10), glow, L.cx, top + 2.25, L.cz, g);
      for (let i = 0; i < 9; i++) { const p = at(rnd() * 1.5 - 0.75, (rnd() < 0.5 ? -1 : 1) * (0.5 + 0.25 * rnd())); put(new THREE.CylinderGeometry(0.03, 0.05, 0.5, 5), mk(0x7a5a3c), p[0], top + 0.25, p[2], g); put(new THREE.ConeGeometry(0.26, 0.16, 6), mk(0x3f8a3c), p[0], top + 0.54, p[2], g); }
      { const d = mapDotPos(14), m = mk(0x1c1a20); for (const s of [-1, 1]) put(new THREE.ConeGeometry(0.11, 0.8, 5).rotateX(-s * 0.35), m, d.x + 0.45, top + 0.38, d.z + s * 0.32, g); }
    } else if (ri === 3) { // blocks of the city, the radio tower
      for (let i = 0; i < 16; i++) { const p = at(rnd() * 1.3 - 0.65, rnd() * 1.1 - 0.55), h = 0.4 + rnd() * 1.3; put(new THREE.BoxGeometry(0.45, h, 0.45), mk([0x6e7c8c, 0x8a8f96, 0x55606e][i % 3]), p[0], top + h / 2, p[2], g); }
      const d = mapDotPos(19); put(new THREE.CylinderGeometry(0.06, 0.14, 2.8, 6), mk(0xc9ced4), d.x + 0.7, top + 1.4, d.z - 0.6, g);
    } else { // the sky's: clouds in a stair, two islets with a mill, the moon at the top of them with the rocket on it
      for (let i = 0; i < 26; i++) { const p = at(rnd() * 1.7 - 0.85, rnd() * 1.6 - 0.8); put(new THREE.SphereGeometry(0.35 + rnd() * 0.4, 10, 8).scale(1.3, 0.62, 1), mk(0xffffff), p[0], top - 0.05 + rnd() * 0.12, p[2], g); }
      for (const [u, v, h] of [[-0.62, -0.62, 1.5], [0.12, -0.78, 2.1]]) { const p = at(u, v); put(new THREE.ConeGeometry(0.62, 0.8, 8).rotateX(Math.PI), mk(0x8a7a68), p[0], top + h - 0.4, p[2], g); put(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 12), mk(0x6fae44), p[0], top + h + 0.04, p[2], g); put(new THREE.CylinderGeometry(0.1, 0.14, 0.42, 8), mk(0xf0e8d8), p[0], top + h + 0.28, p[2], g); put(new THREE.ConeGeometry(0.16, 0.2, 8), mk(0xb84a30), p[0], top + h + 0.58, p[2], g); }
      { const d = mapDotPos(24), c = [d.x + 1.5, top + 1.5, d.z - 1.5]; put(new THREE.SphereGeometry(1.25, 24, 18), mk(0xd8d8dc), ...c, g); for (const [a, b, r] of [[0.4, 0.5, 0.3], [-0.5, 0.35, 0.22], [0.1, -0.1, 0.2], [0.75, -0.05, 0.16]]) { const n = new THREE.Vector3(a, b, 1).normalize(), m = put(new THREE.CylinderGeometry(r, r, 0.05, 14).rotateX(Math.PI / 2), mk(0xaeb0b6), c[0] + n.x * 1.235, c[1] + n.y * 1.235, c[2] + n.z * 1.235, g); m.lookAt(c[0] + n.x * 9, c[1] + n.y * 9, c[2] + n.z * 9); }
        put(new THREE.CylinderGeometry(0.17, 0.2, 0.85, 12), mk(0xf5f5f5), c[0], c[1] + 1.65, c[2], g); put(new THREE.ConeGeometry(0.17, 0.4, 12), mk(0xd8352a), c[0], c[1] + 2.27, c[2], g); for (const a of [0, 2.1, 4.2]) put(new THREE.BoxGeometry(0.05, 0.35, 0.22), mk(0xd8352a), c[0] + 0.2 * Math.sin(a), c[1] + 1.35, c[2] + 0.2 * Math.cos(a), g).rotation.y = a; }
    }
    let lock = null;
    if (ri >= regions.REGIONS.length) { // not built yet: a padlock over the land
      lock = new THREE.Group(); lock.position.set(L.cx, top + 2.6, L.cz); mapScene.add(lock);
      const gold = new THREE.MeshStandardMaterial({ color: 0xe8b93a, metalness: 0.7, roughness: 0.35 });
      put(new THREE.BoxGeometry(0.9, 0.75, 0.3), gold, 0, 0, 0, lock); put(new THREE.TorusGeometry(0.3, 0.08, 8, 16, Math.PI), new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.8, roughness: 0.3 }), 0, 0.36, 0, lock);
      put(new THREE.CylinderGeometry(0.09, 0.09, 0.32, 10).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a2a2a }), 0, -0.05, 0, lock);
    }
    MAP.lands.push({ mats, lock, lit: ri < regions.REGIONS.length ? 1 : 0 });
  });
  // the road through every dot, and the dots
  const pts = []; for (let i = 0; i < 25; i++) pts.push(mapDotPos(i));
  MAP.curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.3);
  put(new THREE.TubeGeometry(MAP.curve, 400, 0.07, 6), new THREE.MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.8 }), 0, 0, 0);
  for (let i = 0; i < 25; i++) { const m = put(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 16), new THREE.MeshStandardMaterial({ color: 0x40454c, roughness: 0.6 }), pts[i].x, pts[i].y + 0.03, pts[i].z); MAP.dots.push(m); }
  // the car: a little orange buggy, four wheels, the inventor's head
  const tk = new THREE.Group(); MAP.token = tk; mapScene.add(tk);
  put(new THREE.BoxGeometry(0.34, 0.16, 0.56), new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.5 }), 0, 0.17, 0, tk);
  for (const [x, z] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) put(new THREE.CylinderGeometry(0.08, 0.08, 0.07, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1b1b1c }), x, 0.08, z, tk);
  put(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: 0x7a4a2a }), 0, 0.33, 0.05, tk);
}
const mapIndex = n => { const I = regions.stageInfo(n); return I.ri * 5 + I.si; };
function showMap(from, to) {
  if (!mapBuilt) buildMap();
  mapFrom = mapIndex(from); mapTo = mapIndex(to); MAP.hop = mapTo <= mapFrom; // a new lap of the built stages: the car hops back
  const lap = regions.stageInfo(to).lap;
  MAP.dots.forEach((m, i) => { const ri = Math.floor(i / 5), done = lap > 0 ? ri < regions.REGIONS.length : i < mapTo;
    m.material.color.set(ri >= regions.REGIONS.length ? 0x6d7177 : done ? 0xffd23f : i === mapTo ? 0xffffff : 0x40454c);
    m.material.emissive.set(i === mapTo ? 0x666666 : done ? 0x3a2a00 : 0x000000); });
  const toRi = Math.floor(mapTo / 5);
  MAP.lands.forEach((L, ri) => { if (ri < regions.REGIONS.length && ri !== toRi) L.lit = 1; else if (ri === toRi && Math.floor(mapFrom / 5) !== toRi) L.lit = 0; tintLand(L); });
  placeToken(0); MAP.look.copy(MAP.token.position); updMapCam(1);
}
function tintLand(L) { const grey = new THREE.Color(0x8b8f94); for (const m of L.mats) m.color.set(m.userData.col).lerp(grey, L.lock ? 0.8 : (1 - L.lit) * 0.6); }
function placeToken(u) {
  const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u), t0 = mapFrom / 24, t1 = mapTo / 24, tk = MAP.token;
  if (MAP.hop) { const a = MAP.curve.getPoint(t0), b = MAP.curve.getPoint(t1); tk.position.lerpVectors(a, b, e); tk.position.y += Math.sin(e * Math.PI) * 3; tk.lookAt(tk.position.clone().add(b.clone().sub(a).setY(0))); return; }
  const t = t0 + (t1 - t0) * e, p = MAP.curve.getPoint(t), dir = MAP.curve.getTangent(Math.min(0.999, t)).setY(0);
  tk.position.copy(p); tk.position.y += Math.abs(Math.sin(u * Math.PI * 6)) * 0.06; tk.lookAt(p.clone().add(dir));
}
// landscape: seen from the south, the journey runs left to right, two lands across; portrait: seen from the west, the
// road runs up the screen into the distance, toward the lands still to come
function updMapCam(k) {
  const a = mapCam.aspect, tall = a < 1, fov = tall ? 60 : 40;
  if (mapCam.fov !== fov) { mapCam.fov = fov; mapCam.updateProjectionMatrix(); }
  const hh = Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * a), dist = clamp((tall ? 6.5 : 13) / Math.tan(hh), 12, 40), pitch = tall ? 0.8 : 0.95;
  mapLookT.copy(MAP.token.position); mapLookT.x += tall ? 4.5 : 3; mapLookT.y = 0.6;
  MAP.look.lerp(mapLookT, k);
  const back = tall ? mapV.set(-1, 0, 0) : mapV.set(0, 0, 1);
  mapCam.position.copy(MAP.look).addScaledVector(back, dist * Math.cos(pitch)); mapCam.position.y += dist * Math.sin(pitch); mapCam.lookAt(MAP.look);
}
const mapLookT = new THREE.Vector3(), mapV = new THREE.Vector3();
function updMap(dt) {
  const u = clamp((mapT - 0.25) / 1.4, 0, 1); placeToken(u);
  const toRi = Math.floor(mapTo / 5), L = MAP.lands[toRi];
  if (L && !L.lock && L.lit < 1 && u > 0.5) { L.lit = Math.min(1, L.lit + dt * 2.5); tintLand(L); } // the new land lights up as the car crosses into it
  MAP.dots[mapTo].scale.setScalar(1 + 0.25 * Math.max(0, Math.sin(mapT * 8)));
  for (const l of MAP.lands) if (l.lock) { l.lock.position.y = MAP_LANDS[MAP.lands.indexOf(l)].h + 2.7 + Math.sin(mapT * 3) * 0.15; l.lock.rotation.y = Math.sin(mapT * 1.5) * 0.3; }
  updMapCam(damp(4, dt));
}
// after a clear: inside a region straight on, once round the place while the next camp goes up; to another region over the map
function toMap() { if (state !== 'clear') return; if (regions.endingDue(D.stage, D.end)) { startEnding(); return; } if (S.land && regions.carriesCar(S.n, D.stage)) { startTrek(); return; }
  state = 'map'; mapT = 0; mapLeaving = false; showMap(S.n, D.stage); }
function leaveMap() { if (state !== 'map' || mapLeaving) return; mapLeaving = true; nextStage(); }
// over the map, only the next stage's number at the top
function drawMapUI() {
  const b = L.base, s = String(D.stage); ctx.font = `900 ${b * 0.11}px ${FONT}`; const w = ctx.measureText(s).width + b * 0.12;
  rr(W / 2 - w / 2, L.top, w, b * 0.15, b * 0.075); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
  txt(s, W / 2, L.top + b * 0.075 + 1, b * 0.11, '#fff', 'center');
  if (mapLeaving) { // the next region's pictures are still on their way: a turning ring under the number
    const y = L.top + b * 0.24, q = b * 0.034, a = mapT * 5; ctx.lineWidth = b * 0.012; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.arc(W / 2, y, q, 0, 6.29); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(W / 2, y, q, a, a + 1.9); ctx.stroke(); }
}

/* ================= the inventor's camp ================= */
// Beside the start, past the rails on both sides (never between them, where the car could run through it; the camera
// sees ahead of the slingshot, so the camp stands from just behind it to 30 m on, the tall lamp and windmill furthest, where
// a narrow portrait view still takes them in): on the left a workshop under a
// corrugated-iron roof (a workbench with a vice, a tool box, a gas bottle and a can, a lamp on a pole leaning over the
// road), on the right the junk the car is built from (stacked tyres, rims, crates, barrels) and a windmill made of junk
// whose blades turn. Scenery only: no colliders. Pack models where the region's pack has them, plain shapes where not.
let camp = new THREE.Group(), campSpin = [];
const awningTex = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 16; const g = c.getContext('2d'); for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#f2e6cc' : '#c8402e'; g.fillRect(i * 32, 0, 32, 16); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
const CAMP_MAT = { foil: new THREE.MeshStandardMaterial({ color: 0xf0c060, metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide }),
  awning: new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: awningTex, emissiveIntensity: 0.18 }), neonA: new THREE.MeshBasicMaterial({ color: 0xffb52e }), neonB: new THREE.MeshBasicMaterial({ color: 0x40d4ff }), cone: new THREE.MeshStandardMaterial({ color: 0xf0601c, roughness: 0.6 }),
  thatch: new THREE.MeshStandardMaterial({ color: 0xb8a064, roughness: 1, side: THREE.DoubleSide }), board: new THREE.MeshStandardMaterial({ color: 0x46b8b4, roughness: 0.35 }),
  snow: new THREE.MeshStandardMaterial({ color: 0xf3f7fd, roughness: 0.92 }), flame: new THREE.MeshStandardMaterial({ color: 0xffa030, emissive: 0xff7a18, emissiveIntensity: 2.4, roughness: 0.6 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x6e4b2e, roughness: 0.88 }), steel: new THREE.MeshStandardMaterial({ color: 0x3d4248, metalness: 0.6, roughness: 0.5 }),
  bulb: new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffc46b, emissiveIntensity: 2.2, roughness: 0.4 }),
  shade: new THREE.MeshStandardMaterial({ color: 0x2f5a48, metalness: 0.4, roughness: 0.55, side: THREE.DoubleSide }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.95 }), rim: new THREE.MeshStandardMaterial({ color: 0x7d5a44, metalness: 0.5, roughness: 0.7 }),
  red: new THREE.MeshStandardMaterial({ color: 0xa8332a, metalness: 0.3, roughness: 0.6 }), white: new THREE.MeshStandardMaterial({ color: 0xd8d6cf, metalness: 0.3, roughness: 0.5 }),
  crate: new THREE.MeshStandardMaterial({ color: 0x9a7448, roughness: 0.9 }), iron: new THREE.MeshStandardMaterial({ color: 0x8a5a3c, metalness: 0.45, roughness: 0.75, side: THREE.DoubleSide }),
};
// a model's geometry scaled (keeping its shape) so its widest side across is w (or its height is h), standing on y = 0
function campGeo(P, id, { w, h, lie } = {}) {
  let geo; const shape = { old_tyre: () => new THREE.TorusGeometry(0.3, 0.11, 10, 20), rusted_wheel_rim_01: () => new THREE.CylinderGeometry(0.3, 0.3, 0.22, 16).rotateX(Math.PI / 2),
    wooden_crate_01: () => new THREE.BoxGeometry(0.8, 0.8, 0.8), Barrel_01: () => new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16), metal_jerrycan: () => new THREE.BoxGeometry(0.17, 0.47, 0.35),
    propane_tank: () => new THREE.CylinderGeometry(0.16, 0.16, 0.75, 14), metal_toolbox: () => new THREE.BoxGeometry(0.5, 0.24, 0.22) };
  const own = P.ready && P.models[id];
  geo = own ? phGeo(P, id, null, false) : shape[id]();
  if (lie) geo.rotateX(Math.PI / 2);
  geo.computeBoundingBox(); const bb = geo.boundingBox, sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  geo.translate(-c.x, -bb.min.y, -c.z);
  const k = h ? h / sz.y : w ? w / Math.max(sz.x, sz.z) : 1; geo.scale(k, k, k);
  const mat = own ? P.models[id].mat : { old_tyre: CAMP_MAT.tyre, rusted_wheel_rim_01: CAMP_MAT.rim, wooden_crate_01: CAMP_MAT.crate, Barrel_01: CAMP_MAT.red, metal_jerrycan: CAMP_MAT.red, propane_tank: CAMP_MAT.white, metal_toolbox: CAMP_MAT.red }[id];
  return { geo, mat, top: sz.y * k };
}
function buildCamp(S, P) {
  const R = S.road, f = S.face ?? S.wall, W1 = S.wall + 1, LW = S.landW || 0, V = new THREE.Vector3(), here = regions.stageInfo(S.n).region.id, snowy = here === 'snow', isle = here === 'volcano', town = here === 'city', sky = here === 'space', moony = sky && !!S.space;
  // the ground's height at (d, x): the ground grid out to its edge, the land past it
  const hAt = (d, x) => Math.abs(x) <= W1 + LW ? S.groundAt(d, x) : profAt(S.landProfile(d, Math.sign(x)), Math.abs(x));
  const put = (geo, mat, d, x, y, ry = 0, name = '') => { const m = new THREE.Mesh(geo, mat); R.point(d, x, y, m.position); m.rotation.y = R.TH(d) + ry; m.castShadow = true; m.receiveShadow = true; m.name = name; camp.add(m); return m; };
  const model = (id, d, x, o = {}) => { const g = campGeo(P, id, o); const y = (o.on ?? hAt(d, x)); put(g.geo, g.mat, d, x, y, o.ry || 0, id); return y + g.top; };
  const stick = (d0, x0, y0, d1, x1, y1, r, mat, name) => { // a round post or bar between two points in road space
    const a = R.point(d0, x0, y0, new THREE.Vector3()), b = R.point(d1, x1, y1, new THREE.Vector3()), l = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.1, l, 8), mat); m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); m.castShadow = true; m.name = name; camp.add(m); return m;
  };
  // the workshop, on the left
  const L = k => -(f + k);
  const roofY = (d, k) => Math.max(hAt(d, L(1.0)), hAt(d, L(3.8))) + (k < 2 ? 2.75 : 2.35);
  for (const d of [3, 10]) for (const k of [1.0, 3.8]) stick(d, L(k), hAt(d, L(k)) - 0.3, d, L(k), roofY(d, k), town || moony ? 0.05 : 0.07, town || moony ? CAMP_MAT.steel : CAMP_MAT.wood, 'post');
  { // the roof: a sheet of corrugated iron sloping away from the road
    const pts = [[2.6, 0.7], [10.4, 0.7], [2.6, 4.1], [10.4, 4.1]].map(([d, k]) => R.point(d, L(k), roofY(d, k) + 0.05, new THREE.Vector3()));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(p => [p.x, p.y, p.z]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 3.9, 0, 0, 1.7, 3.9, 1.7], 2)); g.setIndex([0, 2, 1, 1, 2, 3]); g.computeVertexNormals();
    const mat = snowy ? CAMP_MAT.wood : isle ? CAMP_MAT.thatch : town || sky && !moony ? CAMP_MAT.awning : moony ? CAMP_MAT.foil : P.ready && P.tex.rusty_corrugated_iron ? phMat(P, 'rusty_corrugated_iron', { side: THREE.DoubleSide, metalness: 0.3 }) : CAMP_MAT.iron;
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; m.name = 'roof'; camp.add(m);
    if (isle) { // bundles of leaves laid over it in rows, their ends hanging out
      const r = mulberry32(S.n), a = pts[1].clone().sub(pts[0]), b = pts[2].clone().sub(pts[0]), n = new THREE.Vector3().crossVectors(b, a).normalize(); if (n.y < 0) n.negate(); const gs = [], ax = a.clone().normalize(), az = b.clone().normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax, n, az.clone())), o = new THREE.Object3D();
      for (let j = 0; j < 5; j++) for (let i = 0; i < 20; i++) { const g1 = new THREE.BoxGeometry(0.5, 0.05, 1.15); o.position.copy(pts[0]).addScaledVector(a, (i + 0.5) / 20 + (r() - 0.5) * 0.02).addScaledVector(b, -0.06 + 0.27 * j).addScaledVector(n, 0.05 + 0.03 * (4 - j) + 0.03 * r()); o.quaternion.copy(q); o.rotateY((r() - 0.5) * 0.35); o.rotateX(0.1); o.updateMatrix(); g1.applyMatrix4(o.matrix); gs.push(g1); }
      const t = new THREE.Mesh(mergeGeometries(gs), CAMP_MAT.thatch); gs.forEach(g1 => g1.dispose()); t.castShadow = true; t.receiveShadow = true; t.name = 'thatch'; camp.add(t); }
    if (snowy) { const l = pts[0].distanceTo(pts[1]) + 0.3, w = pts[0].distanceTo(pts[2]) + 0.3, s = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, 1, 1, 1), CAMP_MAT.snow), ax = pts[1].clone().sub(pts[0]).normalize(), az = pts[2].clone().sub(pts[0]).normalize(), ay = new THREE.Vector3().crossVectors(az, ax); if (ay.y < 0) ay.negate(); s.matrix.makeBasis(ax.multiplyScalar(l), ay.clone().multiplyScalar(0.32), az.multiplyScalar(w)).setPosition(pts[0].clone().add(pts[3]).multiplyScalar(0.5).addScaledVector(ay, 0.17)); s.matrixAutoUpdate = false; s.castShadow = s.receiveShadow = true; s.name = 'roofSnow'; camp.add(s); }
  }
  { // the workbench: a thick top on four legs, a shelf below, a vice, a tool box on it
    const d0 = 6.6, k0 = 2.9, y0 = hAt(d0, L(k0)), top = y0 + 0.92;
    put(new THREE.BoxGeometry(0.9, 0.08, 2.6), CAMP_MAT.wood, d0, L(k0), top - 0.04, 0, 'bench');
    put(new THREE.BoxGeometry(0.8, 0.04, 2.4), CAMP_MAT.wood, d0, L(k0), y0 + 0.25, 0, 'shelf');
    for (const dd of [-1.15, 1.15]) for (const kk of [-0.35, 0.35]) put(new THREE.BoxGeometry(0.08, top - y0 + 0.2, 0.08), CAMP_MAT.wood, d0 + dd, L(k0 + kk), y0 - 0.2 + (top - y0 + 0.2) / 2, 0, 'leg');
    put(new THREE.BoxGeometry(0.18, 0.16, 0.22), CAMP_MAT.steel, d0 - 0.9, L(k0 - 0.3), top + 0.08, 0, 'vice');
    model('metal_toolbox', d0 + 0.6, L(k0 + 0.1), { w: 0.55, on: top, ry: 0.3 });
    if (!snowy && !isle && !sky) { model('propane_tank', 9.3, L(1.6), { h: 0.8 }); model('metal_jerrycan', 4.0, L(1.5), { h: 0.48, ry: 0.8 }); }
  }
  if (isle) { // torches in place of the lamp, a surfboard stuck in the ground, coconuts by the bench
    for (const [d, k] of [[16, 0.9], [1.2, 0.7]]) { const y = hAt(d, L(k)); stick(d, L(k), y - 0.4, d, L(k), y + 2.3, 0.06, CAMP_MAT.wood, 'torch'); put(new THREE.CylinderGeometry(0.15, 0.09, 0.3, 8), CAMP_MAT.crate, d, L(k), y + 2.4, 0, 'torchCup'); for (const [r, h2, dx] of [[0.14, 0.55, 0], [0.09, 0.4, 0.06]]) { const m = put(new THREE.ConeGeometry(r, h2, 8), CAMP_MAT.flame, d, L(k) + dx, y + 2.5 + h2 / 2, 0, 'flame'); m.castShadow = false; } }
    { const d = 12.3, k = 1.3, y = hAt(d, L(k)), g = new THREE.CylinderGeometry(0.36, 0.36, 0.08, 22).rotateX(Math.PI / 2).scale(1, 3.4, 1); g.translate(0, 1.15, 0); const m = put(g, CAMP_MAT.board, d, L(k), y - 0.1, 0.5, 'surfboard'); m.rotation.order = 'YXZ'; m.rotation.x = -0.16; const s = put(new THREE.BoxGeometry(0.09, 2.2, 0.1), CAMP_MAT.red, d, L(k), y + 1.05, 0.5, 'stripe'); s.rotation.order = 'YXZ'; s.rotation.x = -0.16; }
    for (let i = 0; i < 6; i++) put(new THREE.SphereGeometry(0.15, 9, 7), CAMP_MAT.crate, 8.9 + (i % 3) * 0.3, L(1.25 + 0.28 * (i > 2)), hAt(9, L(1.3)) + 0.12, i, 'coconut');
    return;
  }
  if (town) {
    const e = [[2.6, 0.7], [10.4, 0.7]].map(([d, k]) => R.point(d, L(k), roofY(d, k) + 0.02, new THREE.Vector3())), bulbs = [], tube = (pts, c, r = 0.035) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.1), 64, r, 6, true), c); m.name = 'neonSign'; camp.add(m); return m; };
    for (let i = 0; i <= 12; i++) { const p = e[0].clone().lerp(e[1], i / 12); p.y -= 0.12 + 0.14 * Math.sin(Math.PI * (i % 4) / 4); bulbs.push(new THREE.SphereGeometry(0.07, 8, 6).translate(p.x, p.y, p.z)); } { const m = new THREE.Mesh(mergeGeometries(bulbs), CAMP_MAT.bulb); m.name = 'campBulbs'; camp.add(m); }
    { const c = R.point(11.2, L(1.2), hAt(11.2, L(1.2)) + 3.5, new THREE.Vector3()), a = R.TH(11), ux = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), ring = (r0, r1, n) => Array.from({ length: n * 4 }, (_, i) => { const t = i / (n * 4) * Math.PI * 2, r = i % 4 < 2 ? r1 : r0; return c.clone().addScaledVector(ux, Math.cos(t) * r).setY(c.y + Math.sin(t) * r); }); tube(ring(0.62, 0.84, 8), CAMP_MAT.neonA); tube(ring(0.3, 0.3, 6), CAMP_MAT.neonB); stick(11.3, L(1.2), hAt(11.2, L(1.2)) - 0.2, 11.3, L(1.2), hAt(11.2, L(1.2)) + 2.7, 0.05, CAMP_MAT.steel, 'signPole'); } // (the inventor's gear)
    const own = PACKS.city && PACKS.city.ready ? PACKS.city : P; for (const [d, k, n] of [[1.4, 1.4, 3], [13.4, 1.6, 2]]) { let y = hAt(d, L(k)); for (let i = 0; i < n; i++) y = model('old_tyre', d, L(k + (i % 2) * 0.05), { w: 0.75, lie: true, on: y - 0.02, ry: i }); }
    if (own.models.metal_trash_can) { const g = phGeo(own, 'metal_trash_can', [1.85, 0.98, 0.8], true), m = put(g, own.models.metal_trash_can.mats, 14.8, L(1.7), hAt(14.8, L(1.7)), Math.PI / 2, 'bins'); m.castShadow = true; }
    for (const [d, k] of [[0.4, 0.55], [12.2, 0.55], [16.5, 0.6]]) put(new THREE.ConeGeometry(0.17, 0.62, 12), CAMP_MAT.cone, d, L(k), hAt(d, L(k)) + 0.32, 0, 'cone');
    return;
  }
  if (sky) { // two small balloons hold up the roof's corners; casks on the pier. On the moon: tanks of air, a helmet on the bench, a lamp on a tripod
    if (!moony) { for (const [i, [d, c]] of [[2.6, 0xd8432e], [10.4, 0x2f6fb8]].entries()) { const e = R.point(d, L(0.7), roofY(d, 1), new THREE.Vector3()), t = e.clone().add(new THREE.Vector3(-0.5, 3.4 + i * 0.5, 0)), l = t.distanceTo(e), rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, l, 5), CAMP_MAT.wood), b = new THREE.Mesh(new THREE.SphereGeometry(0.85, 18, 14).scale(1, 1.15, 1), new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 })); rope.position.copy(e).add(t).multiplyScalar(0.5); rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), t.clone().sub(e).normalize()); b.position.copy(t).setY(t.y + 0.9); b.castShadow = true; rope.name = b.name = 'roofBalloon'; camp.add(rope, b); }
      for (const [d, k, n] of [[1.2, 1.3, 2], [12.4, 1.4, 1], [13.3, 1.9, 1]]) for (let i = 0; i < n; i++) put(new THREE.CylinderGeometry(0.34, 0.34, 0.9, 14), CAMP_MAT.crate, d, L(k), hAt(d, L(k)) + 0.45 + 0.9 * i, i, 'cask'); }
    else { for (const [i, [d, k]] of [[1.4, 1.2], [1.4, 1.75], [2.0, 1.45]].entries()) { const y = hAt(d, L(k)); put(new THREE.CapsuleGeometry(0.2, 0.75, 4, 12), i % 2 ? CAMP_MAT.red : CAMP_MAT.white, d, L(k), y + 0.6, 0, 'airTank'); put(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8), CAMP_MAT.steel, d, L(k), y + 1.24, 0, 'valve'); }
      { const y = hAt(6.6, L(2.9)) + 0.92; put(new THREE.SphereGeometry(0.21, 16, 12), CAMP_MAT.white, 6.9, L(2.7), y + 0.2, 0, 'helmet'); const v = put(new THREE.SphereGeometry(0.16, 14, 10).scale(1, 0.8, 1), new THREE.MeshStandardMaterial({ color: 0xe8a030, metalness: 0.9, roughness: 0.12 }), 6.86, L(2.62), y + 0.21, 0, 'visor'); v.castShadow = false; }
      { const d = 13.4, k = 1.6, y = hAt(d, L(k)); for (const a of [0, 2.1, 4.2]) stick(d + 0.55 * Math.cos(a), L(k) + 0.55 * Math.sin(a), y, d, L(k), y + 1.9, 0.03, CAMP_MAT.steel, 'tripod'); put(new THREE.BoxGeometry(0.5, 0.3, 0.12), CAMP_MAT.bulb, d, L(k), y + 2.0, 0.4, 'floodlight'); } }
    return;
  }
  { // the lamp: a pole by the rail, an arm leaning over toward the road, a green shade and a warm bulb
    const d = 16, k = 0.9, y = hAt(d, L(k));
    stick(d, L(k), y - 0.4, d, L(k), y + 5.2, 0.09, CAMP_MAT.wood, 'lampPole');
    stick(d, L(k), y + 5.0, d, L(k - 1.6), y + 5.25, 0.035, CAMP_MAT.steel, 'lampArm');
    put(new THREE.ConeGeometry(0.32, 0.26, 14, 1, true), CAMP_MAT.shade, d, L(k - 1.6), y + 5.08, 0, 'lampShade');
    put(new THREE.SphereGeometry(0.12, 12, 8), CAMP_MAT.bulb, d, L(k - 1.6), y + 4.95, 0, 'lampBulb');
  }
  if (snowy) { // a fire in a ring of stones with a log to sit on, and split wood stacked by the bench
    const d = 13.2, k = 2.6, y = hAt(d, L(k)); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; put(new THREE.DodecahedronGeometry(0.17, 0), SLING_MAT.foot, d + 0.62 * Math.cos(a), L(k) + 0.62 * Math.sin(a), y + 0.06, i, 'stone'); }
    for (let i = 0; i < 4; i++) { const m = put(new THREE.CylinderGeometry(0.07, 0.08, 0.95, 7), CAMP_MAT.wood, d, L(k), y + 0.18, i * 0.8, 'fireLog'); m.rotation.order = 'YXZ'; m.rotation.x = 1.2; }
    for (const [r, h, dx, dd] of [[0.26, 0.95, 0, 0], [0.17, 0.7, 0.16, 0.08], [0.15, 0.6, -0.15, -0.1]]) { const m = put(new THREE.ConeGeometry(r, h, 8), CAMP_MAT.flame, d + dd, L(k) + dx, y + 0.2 + h / 2, 0, 'flame'); m.castShadow = false; }
    const lg = put(new THREE.CylinderGeometry(0.24, 0.25, 2.2, 10).rotateX(Math.PI / 2), CAMP_MAT.wood, d, L(k + 1.7), hAt(d, L(k + 1.7)) + 0.2, 0.1, 'seat'); lg.receiveShadow = true;
    for (let r = 0; r < 3; r++) for (let i = 0; i < 7 - r; i++) put(new THREE.CylinderGeometry(0.11, 0.11, 0.7, 6).rotateZ(Math.PI / 2), CAMP_MAT.wood, 8.5 + (i + r / 2) * 0.23, L(1.3), hAt(9, L(1.3)) + 0.1 + r * 0.19, 0, 'firewood');
    return;
  }
  if (S.stretch) return; // the place itself stands where the junk would
  // the junk, on the right
  const Rt = k => f + k;
  const stack = (d, k, n, ry) => { let y = hAt(d, Rt(k)); for (let i = 0; i < n; i++) y = model('old_tyre', d, Rt(k + (i % 2) * 0.05), { w: 0.75, lie: true, on: y - 0.02, ry: ry + i }); };
  stack(1.5, 1.3, 4, 0.2); stack(4.6, 2.7, 3, 1.1); stack(15.2, 1.4, 2, 0.6);
  model('rusted_wheel_rim_01', 3.1, Rt(3.6), { w: 0.6, lie: true, ry: 0.4 }); model('rusted_wheel_rim_01', 7.6, Rt(1.2), { w: 0.6, lie: true, ry: 1.9 });
  { const y = model('wooden_crate_01', 9.0, Rt(2.3), { w: 0.8, ry: 0.15 }); model('wooden_crate_01', 9.05, Rt(2.3), { w: 0.75, on: y, ry: -0.2 }); model('wooden_crate_01', 10.0, Rt(2.4), { w: 0.8, ry: 0.5 }); }
  model('wooden_crate_01', 17.2, Rt(3.0), { w: 0.85, ry: 0.9 });
  model('Barrel_01', 11.6, Rt(1.2), { h: 0.9 }); model('Barrel_01', 12.4, Rt(1.7), { h: 0.9, ry: 1 });
  { // the windmill: a tall pole, a hub, eight blades of corrugated iron facing down the road, a tail vane
    const d = 30, k = S.land ? 8 : 2.4, y = hAt(d, Rt(k)), hub = R.point(d, Rt(k), y + 8.6, new THREE.Vector3());
    stick(d, Rt(k), y - 0.5, d, Rt(k), y + 8.5, 0.12, CAMP_MAT.wood, 'millPole');
    for (const s of [-1, 1]) stick(d + s * 1.6, Rt(k), y - 0.3, d, Rt(k), y + 5.5, 0.06, CAMP_MAT.wood, 'millStay');
    const rotor = new THREE.Group(); rotor.position.copy(hub); rotor.rotation.y = R.TH(d); rotor.name = 'millRotor'; camp.add(rotor);
    const spin = new THREE.Group(); rotor.add(spin); spin.position.z = 0.3;
    const bladeMat = P.ready && P.tex.rusty_corrugated_iron ? phMat(P, 'rusty_corrugated_iron', { side: THREE.DoubleSide, metalness: 0.3 }) : CAMP_MAT.iron;
    const blades = []; for (let i = 0; i < 8; i++) { const g = new THREE.BoxGeometry(0.42, 1.7, 0.03).translate(0, 1.15, 0).rotateY(0.35).rotateZ(i * Math.PI / 4); blades.push(g); }
    const bm = new THREE.Mesh(mergeGeometries(blades), bladeMat); bm.castShadow = true; bm.name = 'millBlades'; spin.add(bm);
    const hm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.35, 12).rotateX(Math.PI / 2), CAMP_MAT.steel); hm.name = 'millHub'; spin.add(hm);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.9, 1.6).translate(0, 0, 1.6), bladeMat); tail.name = 'millTail'; rotor.add(tail);
    campSpin.push(spin);
  }
}

/* ================= slingshot ================= */
const wood = new THREE.MeshStandardMaterial({ color: 0x7a4a22, roughness: 0.75 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x2a1414, roughness: 0.55 });
const leather = new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.8 });
const sling = new THREE.Group(); scene.add(sling);
let REAR_Z = 2.5;
const postTops = [new THREE.Vector3(), new THREE.Vector3()];
const bands = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 8), rubber); m.castShadow = true; scene.add(m); return m; });
const pouch = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, 0.1), leather); pouch.castShadow = true; scene.add(pouch);
// the slingshot grows with the launch branch: plain wood; metal bands round the arms (Rubber 1 full); thick black rubber
// (Rubber 2 full); a big steel catapult (Catapult). The band ends stay where they are, so the pull looks the same.
const SLING_MAT = {
  cap: new THREE.MeshStandardMaterial({ color: 0x8a9096, metalness: 0.8, roughness: 0.35 }), foot: new THREE.MeshStandardMaterial({ color: 0x777b80, roughness: 0.8 }),
  ring: new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.9, roughness: 0.25 }), steel: new THREE.MeshStandardMaterial({ color: 0x5f6870, metalness: 0.75, roughness: 0.35 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xffc83d, metalness: 0.85, roughness: 0.25 }), plate: new THREE.MeshStandardMaterial({ color: 0x3a3f46, metalness: 0.5, roughness: 0.6 }),
  thick: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.4 }),
};
let bandK = 1, bandFlat = [1, 1];
const slingLook = () => { const t = D.tree || {}; return { metal: (t.rubber1 || 0) >= 3, thick: (t.rubber2 || 0) >= 1, cat: (t.rubber2 || 0) >= 3 }; };
// the slingshot each region builds from its own stuff: the wasteland's is two forked tree trunks lashed with rope, each
// sunk in an old tractor tyre full of stones, and a band cut from a tyre (flat, wide). The tree's overlays go on top.
const SLING_BASES = {};
function slingBase(key) {
  if (key === 'ice') { // two spires of ice frozen into heaps of snow, a red climbing rope for a band
    const pk = PACKS.snow && PACKS.snow.ready ? PACKS.snow : null; if (SLING_BASES.ice && SLING_BASES.ice.pk === pk) return SLING_BASES.ice;
    const posts = new THREE.MeshStandardMaterial({ color: 0xc6eeff, roughness: 0.1, emissive: 0x1a6a90, emissiveIntensity: 0.55, map: pk ? pk.tex.ice.map : null }); posts.name = 'ice';
    const band = new THREE.MeshStandardMaterial({ color: 0xd8402c, roughness: 0.8 }); band.name = 'rope';
    return (SLING_BASES.ice = { key, pk, posts, band, rope: band, flat: [1.35, 1.35], foot: 'snow' });
  }
  if (key === 'lava') { // two horns of black rock, still hot inside, in rings of stones; the band hangs on chain
    const pk = PACKS.volcano && PACKS.volcano.ready ? PACKS.volcano : null; if (SLING_BASES.lava && SLING_BASES.lava.pk === pk) return SLING_BASES.lava;
    const posts = new THREE.MeshStandardMaterial({ color: pk ? 0x8d827c : 0x3a3533, roughness: 0.9, map: pk ? pk.tex.crust.map : null, normalMap: pk ? pk.tex.crust.nor : null, emissive: 0xff5a14, emissiveIntensity: pk ? 1.1 : 0, emissiveMap: pk ? pk.tex.lava.map : null }); posts.name = 'lavaRock';
    posts.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#ifdef USE_EMISSIVEMAP\n{ float h = texture2D(emissiveMap, vEmissiveMapUv * 0.6).r; totalEmissiveRadiance *= pow(h, 3.0) * 1.6; }\n#endif'); };
    const band = new THREE.MeshStandardMaterial({ color: 0x4a4e54, metalness: 0.75, roughness: 0.42 }); band.name = 'chain';
    return (SLING_BASES.lava = { key, pk, posts, band, rope: band, flat: [1.5, 1.5], foot: 'lava', arms: 7 });
  }
  if (key === 'rail') { // two white masts of a launcher, bolted down, coils of light up their fronts; the band is a beam
    if (SLING_BASES.rail) return SLING_BASES.rail;
    const posts = new THREE.MeshStandardMaterial({ color: 0xece8de, metalness: 0.25, roughness: 0.4 }); posts.name = 'launcher';
    const band = new THREE.MeshStandardMaterial({ color: 0x3a2a08, emissive: 0xffb52e, emissiveIntensity: 0.95, roughness: 0.4 }); band.name = 'beamBand';
    return (SLING_BASES.rail = { key, pk: null, posts, band, rope: SLING_MAT.gold, flat: [1.15, 1.15], foot: 'block', arms: 6, tubes: [0xffc24a, 0x58d0ff].map(c => new THREE.MeshBasicMaterial({ color: c })), block: new THREE.MeshStandardMaterial({ color: 0x8a9098, metalness: 0.5, roughness: 0.5 }) });
  }
  if (key === 'neon') { // two steel girders off the building site, stood in concrete blocks, tubes of light up their fronts; the band glows
    if (SLING_BASES.neon) return SLING_BASES.neon; const pk = PACKS.city && PACKS.city.ready ? PACKS.city : null;
    const posts = new THREE.MeshStandardMaterial({ color: 0xe0a52a, metalness: 0.35, roughness: 0.5 }); posts.name = 'girder';
    const band = new THREE.MeshStandardMaterial({ color: 0x1a4a5c, emissive: 0x20c8ff, emissiveIntensity: 0.85, roughness: 0.5 }); band.name = 'glowBand';
    const base = { key, pk, posts, band, rope: SLING_MAT.steel, flat: [1.2, 1.2], foot: 'block', arms: 4, tubes: [0xff3d8c, 0x2fd0ff].map(c => new THREE.MeshBasicMaterial({ color: c })), block: new THREE.MeshStandardMaterial({ color: pk ? 0xc8c6c0 : 0x8f8d88, map: pk ? pk.tex.concrete.map : null, roughness: 0.9 }) }; if (pk) SLING_BASES.neon = base; return base;
  }
  if (key !== 'wood') return slingBase('wood');
  const P = PACKS[regions.REGIONS[0].pack], bark = P && P.ready && P.models.dead_tree_trunk_02 ? P.models.dead_tree_trunk_02.mat : null;
  if (SLING_BASES[key] && SLING_BASES[key].bark === bark) return SLING_BASES[key]; // made again once the pack is in
  const posts = bark || new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.92 });
  const band = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.95 }); band.name = 'tyreRubber';
  const rope = new THREE.MeshStandardMaterial({ color: 0x9a8160, roughness: 0.95 });
  return (SLING_BASES[key] = { key, bark, posts, band, rope, flat: [2.4, 0.65], foot: 'tyre' });
}
const slingKey = () => (S && regions.stageInfo(S.n).region.sling) || 'wood';
function buildSling() {
  sling.traverse(o => { if (o.geometry) o.geometry.dispose(); }); sling.clear();
  const lk = slingLook(), Y = new THREE.Vector3(0, 1, 0), base = slingBase(slingKey()), P = PACKS[regions.REGIONS[0].pack];
  const put = (geo, mat, at, q, name = '') => { const m = new THREE.Mesh(geo, mat); m.position.copy(at); if (q) m.quaternion.copy(q); m.castShadow = true; m.receiveShadow = true; m.name = name; sling.add(m); return m; };
  const sb = base;
  for (const s of [-1, 1]) {
    const base = new THREE.Vector3(s * (CAR_HALF_W + 1.4), 0, REAR_Z), top = new THREE.Vector3(s * (CAR_HALF_W + 2.1), 2.7, REAR_Z);
    const len = base.distanceTo(top), dir = top.clone().sub(base).normalize(), q = new THREE.Quaternion().setFromUnitVectors(Y, dir);
    const r0 = lk.cat ? 0.42 : 0.3, r1 = lk.cat ? 0.3 : 0.2; // arm radius at the foot and at the top
    put(new THREE.CylinderGeometry(r1, sb.arms && !lk.cat ? r0 * 1.35 : r0, len, sb.arms || 10), lk.cat ? SLING_MAT.steel : sb.posts, base.clone().add(top).multiplyScalar(0.5), q, 'post');
    if (lk.cat) put(new THREE.CylinderGeometry(r1 + 0.04, r1 + 0.04, 0.25, 12), SLING_MAT.gold, top.clone().addScaledVector(dir, -0.35), q, 'cap');
    else { // the fork: a short branch out and up from the top; rope lashed round where the band is tied
      const fa = base.clone().addScaledVector(dir, len * 0.78), fdir = new THREE.Vector3(s * 0.55, 1, 0).normalize(), fb = fa.clone().addScaledVector(fdir, 0.75);
      put(new THREE.CylinderGeometry(r1 * 0.55, r1 * 0.8, 0.75, 8), sb.posts, fa.clone().add(fb).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y, fdir), 'post');
      for (const t of [-0.5, -0.32]) put(new THREE.TorusGeometry(r1 + 0.02, 0.035, 6, 14).rotateX(Math.PI / 2), sb.rope, top.clone().addScaledVector(dir, t), q, 'rope');
    }
    if (sb.tubes) for (const [k, t0, t1] of [[-1, 0.12, 0.9], [1, 0.12, 0.9]]) { const o = new THREE.Vector3(k * r0 * 0.62, 0, r0 * 0.75), a = base.clone().addScaledVector(dir, len * t0).add(o), b = base.clone().addScaledVector(dir, len * t1).add(o.clone().multiplyScalar(r1 / r0)), n = b.clone().sub(a); const m = put(new THREE.CylinderGeometry(0.035, 0.035, n.length(), 6), sb.tubes[(k * s + 1) / 2], a.add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y, n.normalize()), 'tube'); m.castShadow = false; }
    if (lk.metal) for (const t of [0.3, 0.62]) { const r = r0 + (r1 - r0) * t + 0.04; put(new THREE.CylinderGeometry(r, r, 0.16, 14), SLING_MAT.ring, base.clone().addScaledVector(dir, len * t), q, 'metalBand'); }
    if (lk.cat) { // a heavy base plate and a brace out to the side
      put(new THREE.BoxGeometry(1.7, 0.45, 1.7), SLING_MAT.plate, base.clone().setY(0.22));
      const a = base.clone().addScaledVector(dir, len * 0.55), b = base.clone().add(new THREE.Vector3(s * 1.5, 0.1, 0.2)), bd = b.clone().sub(a);
      put(new THREE.CylinderGeometry(0.14, 0.14, bd.length(), 8), SLING_MAT.steel, a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y, bd.normalize()));
    } else if (sb.foot === 'tyre') { // a tractor tyre round the foot, stones in it
      const g = campGeo(P || NO_PACK, 'old_tyre', { w: 1.35, lie: true }); put(g.geo, g.mat, base.clone().setY(-0.04), null, 'foot');
      for (let i = 0; i < 5; i++) put(new THREE.DodecahedronGeometry(0.13 + 0.04 * (i % 3), 0), SLING_MAT.foot, base.clone().add(new THREE.Vector3(Math.cos(i * 1.3) * 0.42, 0.12, Math.sin(i * 1.3) * 0.42)), null, 'stone');
    } else if (sb.foot === 'block') { put(new THREE.BoxGeometry(1.15, 0.62, 1.15), sb.block, base.clone().setY(0.29), null, 'foot'); for (const k of [-1, 1]) put(new THREE.BoxGeometry(1.17, 0.1, 0.16), sb.posts, base.clone().add(new THREE.Vector3(0, 0.46, k * 0.42)), null, 'stripe');
    } else if (sb.foot === 'lava') { for (let i = 0; i < 8; i++) { const a = i * 0.785; put(new THREE.DodecahedronGeometry(0.24 + 0.07 * (i % 3), 0), sb.posts, base.clone().add(new THREE.Vector3(Math.cos(a) * 0.62, 0.1, Math.sin(a) * 0.62)), new THREE.Quaternion().setFromAxisAngle(Y, i), 'stone'); }
    } else if (sb.foot === 'snow') { put(new THREE.SphereGeometry(0.85, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1), CAMP_MAT.snow, base.clone().setY(-0.04), null, 'foot'); for (let i = 0; i < 5; i++) put(new THREE.OctahedronGeometry(0.2 + 0.07 * (i % 3), 0), sb.posts, base.clone().add(new THREE.Vector3(Math.cos(i * 1.3) * 0.7, 0.14, Math.sin(i * 1.3) * 0.7)), null, 'shard');
    } else put(new THREE.CylinderGeometry(0.5, 0.6, 0.3, 12), SLING_MAT.foot, base.clone().setY(0.15), null, 'foot');
    postTops[s < 0 ? 0 : 1].copy(top).addScaledVector(dir, -0.3);
  }
  bandK = lk.thick ? 2.3 : 1; bandFlat = sb.flat || [1, 1]; for (const m of bands) m.material = lk.thick ? SLING_MAT.thick : sb.band;
}
const pouchPos = new THREE.Vector3(), pouchVel = new THREE.Vector3(), tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
function placeCyl(m, a, b) { m.position.copy(a).add(b).multiplyScalar(0.5); tmpV.copy(b).sub(a); const l = tmpV.length(); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tmpV.multiplyScalar(1 / l)); }
function updSling(dt) {
  // the start area is straight and flat, so road coordinates there are plain world coordinates (z = -d)
  const holding = state === 'ready' || state === 'aim' || state === 'tree';
  if (holding) {
    pouchPos.set(car.x + Math.sin(car.r) * (CAR_HALF_L + 0.15), 0.6, -car.d + Math.cos(car.r) * (CAR_HALF_L + 0.08)); pouchVel.set(0, 0, 0);
  } else {
    const rest = tmpV2.set(0, 0.6, REAR_Z);
    if (state === 'fly' && -car.d + CAR_HALF_L > REAR_Z && car.t < 0.5) pouchPos.set(car.x + Math.sin(car.r) * CAR_HALF_L, 0.6, -car.d + Math.cos(car.r) * CAR_HALF_L);
    else { pouchVel.addScaledVector(tmpV.copy(rest).sub(pouchPos), 260 * dt).multiplyScalar(Math.exp(-4 * dt)); pouchPos.addScaledVector(pouchVel, dt); }
  }
  pouch.position.copy(pouchPos); pouch.rotation.set(0, holding ? car.r : 0, 0);
  const flying = state === 'fly' || state === 'result';
  sling.visible = camp.visible = state !== 'tree'; if (state !== 'tree') sling.visible = !(flying && (camPos.z < REAR_Z + 1.2 || car.d > 80));
  pouch.visible = bands[0].visible = bands[1].visible = state !== 'tree' && (!flying || car.t < 0.4); // the band snaps back, then gets out of the way
  const off = tmpV2.set(0.55, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), pouch.rotation.y);
  placeCyl(bands[0], postTops[0], pouchPos.clone().sub(off));
  placeCyl(bands[1], postTops[1], pouchPos.clone().add(off));
  for (const m of bands) { m.scale.x = bandK * bandFlat[0]; m.scale.z = bandK * bandFlat[1]; }
}

/* ================= car model ================= */
// The stage's car (cars.js), built from parts in car space (front -z, up +y, origin on the ground under the middle of
// the wheelbase). carGroup follows the physics body; carBody pops and turns when a part is bought; rig holds the car.
const carGroup = new THREE.Group(); scene.add(carGroup);
const carBody = new THREE.Group(); carGroup.add(carBody);
const rig = new THREE.Group(); carBody.add(rig);
let carModel = null, wheels = [], flames = [];
// Models are stored as JSON {gltf, bin(base64)} so every file is a plain web type; rebuilt into a GLB in memory.
function b64bytes(b64) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64);
  const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u;
}
function makeGLB(json, bin) {
  const js = new TextEncoder().encode(JSON.stringify(json)), jl = (js.length + 3) & ~3, bl = (bin.length + 3) & ~3;
  const out = new Uint8Array(12 + 8 + jl + 8 + bl), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); out.set(js, 20); out.fill(0x20, 20 + js.length, 20 + jl);
  const o = 20 + jl; dv.setUint32(o, bl, true); dv.setUint32(o + 4, 0x004E4942, true); out.set(bin, o + 8);
  return out.buffer;
}
async function loadModel(url, onBytes) {
  const fl = new THREE.FileLoader(loadMgr); fl.setResponseType('json');
  const pack = await fl.loadAsync(url, e => onBytes && e.total && onBytes(e.loaded / e.total));
  const loader = new GLTFLoader(loadMgr); loader.setMeshoptDecoder(MeshoptDecoder);
  return loader.parseAsync(makeGLB(pack.gltf, b64bytes(pack.bin)), 'assets/');
}
/* ================= look B: region packs of free photo-real assets (Poly Haven, CC0) ================= */
// Each region has a pack in assets/<id>/: pack.json lists its ground photos (colour, bumps, ao/roughness), its sky photo (and
// where the sun is in it) and its scanned models. A pack loads once, on first need; a pack that cannot load reads
// { ready: false } and the stage is drawn with the plain materials instead.
const PACK_STALL = 25000;
const PACKS = {}; // id -> the loaded pack (or { id, ready: false })
const packLoads = {};
const NO_PACK = { ready: false, tex: {}, models: {}, img: {}, skies: {} };
function loadPack(id) {
  if (!id || LOOK !== 'B') return Promise.resolve(NO_PACK);
  return packLoads[id] || (packLoads[id] = (async () => {
    const base = `assets/${id}/`, P = { id, tex: {}, models: {}, img: {}, skies: {}, sky: null, env: null, sun: null, ready: false };
    try {
      const res = await fetch(base + 'pack.json'); if (!res.ok) throw new Error(`pack ${id}: ${res.status}`);
      const j = await res.json(); P.sun = j.sky.sun;
      const lt = (u, srgb) => texLoader.loadAsync(base + u).then(t => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAX_ANISO; return t; });
      // every file on its own: one that fails, or that nothing is heard of for PACK_STALL ms, leaves only its own thing plain
      let failed = 0, heard = Date.now(); const all = [
        ...Object.entries(j.tex).map(async ([tid, f]) => { const [map, nor, arm] = await Promise.all([lt(f.diff, true), lt(f.nor), f.arm ? lt(f.arm) : null]); P.tex[tid] = { map, nor, arm }; }),
        ...Object.entries(j.models).map(async ([mid, f]) => { const g = await loadModel(base + f); g.scene.updateMatrixWorld(true); const parts = [];
          g.scene.traverse(o => { if (o.isMesh) parts.push({ geo: floatGeo(o), mat: o.material }); });
          if (parts.some(q => q.geo.attributes.uv)) for (const q of parts) if (!q.geo.attributes.uv) q.geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.geo.attributes.position.count * 2), 2)); // (a part with no picture of its own)
          const geo = parts.length > 1 ? mergeGeometries(parts.map(q => q.geo), true) || parts[0].geo : parts[0].geo; geo.computeBoundingBox();
          for (const m of parts.map(q => q.mat)) { if (m.map) m.map.anisotropy = MAX_ANISO; }
          P.models[mid] = { geo, mat: parts[0].mat, mats: parts.length > 1 && geo.groups.length ? parts.map(q => q.mat) : parts[0].mat }; }), // mats: one a part, for a drawing of its own
        ...[[P, j.sky], ...Object.entries(j.skies || {}).map(([k, q]) => [P.skies[k] = { sun: q.sun }, q])].flatMap(([to, q]) => [ // its sky, and further ones for other times of the day
          lt(q.file, true).then(t => { t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; to.sky = t; }),
          new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(to.env = im); im.onerror = () => no(new Error(`pack ${id}: sky light`)); im.src = base + q.env; })]),
        ...Object.entries(j.img || {}).map(async ([k, f]) => { P.img[k] = await lt(f, true); }),
      ].map(q => q.then(() => { heard = Date.now(); }, e => { failed++; heard = Date.now(); console.warn(`pack ${id}:`, e && e.message || 'a file did not load'); }));
      let done = false; await Promise.race([Promise.all(all).then(() => { done = true; }), new Promise(ok => { const t = setInterval(() => { if (done || Date.now() - heard > PACK_STALL) { clearInterval(t); ok(); } }, 500); })]);
      P.ready = done && !failed;
    } catch (e) { console.warn('region pack not loaded, plain materials instead:', e && e.message); P.ready = false; }
    return (PACKS[id] = P);
  })());
}
// takes a pack's pictures out of the graphics memory; they stay loaded, and whatever is drawn again takes its own back by itself
function restPack(P) {
  const l = new Set(), add = t => { if (t && t.isTexture) l.add(t); };
  for (const q of [...Object.values(P.tex), ...Object.values(P.skies), P]) for (const k of ['map', 'nor', 'arm', 'sky']) add(q[k]);
  Object.values(P.img).forEach(add); for (const m of Object.values(P.models)) for (const mat of [m.mat].concat(m.mats)) for (const k in mat) add(mat[k]);
  for (const t of l) t.dispose();
}
const packIdOf = n => regions.stageInfo(n).region.pack;
const packIdsOf = n => { const r = regions.stageInfo(n).region; return r.land ? [r.pack, r.land] : [r.pack]; }, loadPacks = n => Promise.all(packIdsOf(n).map(loadPack));
// the pack stage S is drawn with (the plain stand-in until it has loaded)
const packOf = S => PACKS[packIdOf(S.n)] || NO_PACK;
// from a region's fourth stage (si 3) on: fetch the next region's pack while this one is played
function preloadNextPack(n) { const I = regions.stageInfo(n); if (I.si >= 3) loadPacks(n - I.si + 5); } // (after the last region the way goes round to the first)
// a model's meshes as plain float geometry in model space (quantized attributes would clamp when transformed)
function floatGeo(o) {
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(o.geometry.attributes)) { if (!['position', 'normal', 'uv', 'tangent'].includes(k)) continue;
    const n = a.count, sz = a.itemSize, arr = new Float32Array(n * sz);
    for (let i = 0; i < n; i++) for (let c = 0; c < sz; c++) arr[i * sz + c] = a.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(arr, sz)); }
  if (o.geometry.index) g.setIndex(Array.from(o.geometry.index.array));
  return g.applyMatrix4(o.matrixWorld);
}
// a model scaled to a box (w x h x l, origin at its centre) or standing on its base (base: true), for props and scenery
function phGeo(P, id, size, base = false) {
  const m = P.models[id], bb = m.geo.boundingBox, g = m.geo.clone(), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
  g.translate(-c.x, base ? -bb.min.y : -c.y, -c.z);
  if (size) g.scale(size[0] / sz.x, size[1] / sz.y, size[2] / sz.z);
  return g;
}
// a ground photo as a material; tiles are set by the geometry's uvs (metres / tile size)
function phMat(P, id, o = {}) {
  const t = P.tex[id];
  return new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.nor, aoMap: t.arm, roughnessMap: t.arm, roughness: 1, metalness: 0, ...o });
}
// the sky photo on a dome that follows the camera, the same photo (with ground below) as the light all round, and the sun put
// where it is in the photo: turned so the sun is behind the start and to one side
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({
  uniforms: { map: { value: null }, rot: { value: 0 }, gain: { value: 1 } },
  vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
  fragmentShader: `uniform sampler2D map; uniform float rot, gain; varying vec3 vDir;
    void main() { vec3 d = normalize(vDir); float u = fract((atan(d.z, d.x) - rot) / 6.2831853 + 0.5);
      float v = clamp(asin(clamp(d.y, -1.0, 1.0)) / 1.5707963, 0.002, 1.0);
      gl_FragColor = vec4(texture2D(map, vec2(u, v)).rgb * gain, 1.0);
      #include <colorspace_fragment>
    }`,
  side: THREE.BackSide, depthWrite: false, fog: false }));
skyDome.renderOrder = -1; skyDome.frustumCulled = false; skyDome.visible = false; scene.add(skyDome);
let phEnvRT = null;
function phSky(S, P) {
  const R = S.road, f = R.point(12, 0, 0, new THREE.Vector3()).sub(R.point(0, 0, 0, new THREE.Vector3())).normalize();
  const back = Math.atan2(-f.z, -f.x), want = back + 0.7, aImg = (P.sun.u - 0.5) * Math.PI * 2, rot = want - aImg;
  skyDome.material.uniforms.map.value = P.sky; skyDome.material.uniforms.rot.value = rot; skyDome.material.uniforms.gain.value = 1.0; skyDome.visible = true; sky.visible = false;
  // the light all round: the small sky photo shifted by the same turn, a dry brown ground under it
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'), sh = (rot / (Math.PI * 2)) * 512;
  const gr = g.createLinearGradient(0, 128, 0, 256); gr.addColorStop(0, '#8a8274'); gr.addColorStop(1, '#4a4236'); g.fillStyle = gr; g.fillRect(0, 128, 512, 128);
  for (const k of [-1, 0, 1]) g.drawImage(P.env, ((sh % 512) + k * 512), 0, 512, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping;
  if (phEnvRT) phEnvRT.dispose(); phEnvRT = pmrem.fromEquirectangular(t); t.dispose(); scene.environment = phEnvRT.texture; scene.environmentIntensity = 1.35;
  const el = THREE.MathUtils.degToRad(P.sun.el), a = aImg + rot; sunDir.set(Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a));
}
/* ================= breakable parts ================= */
// Every part that can crack, dent or fly off: its objects (with where they hang and how), its box in car space, and its strength.
// A part is in play only while it is fitted (bought). Paint meshes dent; glass cracks and then shatters; the rest break off
// as loose physics boxes and are put back exactly when the car is made ready again.
const carParts = [], partById = {}, dentMeshes = [], debrisList = [];
let dmg = createDamage([]), crackMat = null;
// a car's parts (cars.js) with their boxes in car space, the damage model's view of them, and which parts hang in which
function partTableOf(C) {
  C.group.updateMatrixWorld(true);
  const inv = C.group.matrixWorld.clone().invert(), box = new THREE.Box3(), b1 = new THREE.Box3();
  const table = C.parts.map(cp => {
    box.makeEmpty(); for (const o of cp.objs) box.union(b1.setFromObject(o, true).applyMatrix4(inv));
    return { ...cp, p: box.getCenter(new THREE.Vector3()).toArray(), h: box.getSize(new THREE.Vector3()).multiplyScalar(0.5).toArray() };
  });
  const within = (o, objs) => { for (let q = o.parent; q; q = q.parent) if (objs.includes(q)) return true; return false; };
  for (const p of table) p.inside = table.filter(q => q !== p && q.objs.every(o => within(o, p.objs))).map(q => q.id);
  table.byId = Object.fromEntries(table.map(p => [p.id, p]));
  return table;
}
// the shown car's table: also where each object hangs (to put it back), glass ready to crack, paint ready to dent
function buildPartTable(C) {
  carParts.length = 0; for (const k in partById) delete partById[k]; dentMeshes.length = 0;
  for (const p of partTableOf(C)) {
    p.off = false; p.home = p.objs.map(o => ({ o, parent: o.parent, pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.clone(), vis: o.visible, mat: o.material }));
    carParts.push(p); partById[p.id] = p;
  }
  // glass gets flat texture coordinates over its two widest sides, so the crack picture spreads across each pane
  for (const p of carParts) if (p.kind === 'glass') for (const o of p.objs) o.traverse(m => {
    if (!m.isMesh) return; m.geometry = m.geometry.clone(); m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox, sz = bb.getSize(new THREE.Vector3()).toArray(), mn = bb.min.toArray();
    const ax = [0, 1, 2].sort((a, b) => sz[b] - sz[a]), pos = m.geometry.attributes.position, uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) { const v = [pos.getX(i), pos.getY(i), pos.getZ(i)]; uv[i * 2] = (v[ax[0]] - mn[ax[0]]) / (sz[ax[0]] || 1); uv[i * 2 + 1] = (v[ax[1]] - mn[ax[1]]) / (sz[ax[1]] || 1); }
    m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  });
  // paint meshes dent: own copy of each geometry with plain float positions, the originals, and every vertex in car space
  const inv = C.group.matrixWorld.clone().invert();
  for (const o of C.dentables) {
    o.geometry = o.geometry.clone();
    const a = o.geometry.attributes.position, n = a.count, pos = new Float32Array(n * 3), rp = new Float32Array(n * 3);
    const M = inv.clone().multiply(o.matrixWorld), v = new THREE.Vector3(), bb = new THREE.Box3();
    for (let i = 0; i < n; i++) { v.set(a.getX(i), a.getY(i), a.getZ(i)); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; v.applyMatrix4(M); v.toArray(rp, i * 3); bb.expandByPoint(v); }
    o.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    dentMeshes.push({ o, pos, pos0: pos.slice(), rp, rp0: rp.slice(), box: bb, toLocal: new THREE.Matrix3().setFromMatrix4(M.clone().invert()) });
  }
}
// a hit on a damage model (the game's or the simulator's): parts hanging in a part that broke off go with it
function hitParts(d, p, amount, byId = partById) {
  const res = d.hit(p, amount);
  for (const r of res) if (r.what === 'break' && byId[r.id]) for (const id of byId[r.id].inside) d.broken.add(id);
  return res;
}
function fittedParts(lv, table = carParts) { return table.filter(p => p.fit(lv)).map(p => ({ id: p.id, p: p.p, h: p.h, hp: p.hp, kind: p.kind })); }
// the simulator's cars: per type its physics shape and part table (built once, never drawn)
const ghosts = {};
function ghostOf(type) { if (!ghosts[type]) { const C = cars.buildCar(type); ghosts[type] = { shape: C.shape, table: partTableOf(C) }; } return ghosts[type]; }
// the stage's car: a new type replaces the car in the rig, its physics shape and part table, and moves the slingshot to fit
function setCar(type) {
  if (carModel && carModel.type === type) return false;
  if (carModel) { rig.remove(carModel.group); carModel.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); if (carModel.driver.dispose) carModel.driver.dispose(); }
  carModel = cars.buildCar(type); rig.add(carModel.group);
  carModel.group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  carShape = carModel.shape; CAR_HALF_W = carShape.halfW; CAR_HALF_L = carShape.halfL; REAR_Z = CAR_HALF_L + 0.25;
  wheels = carModel.wheels; flames = carModel.flames;
  buildPartTable(carModel); buildSling(); play.mount(carModel);
  return true;
}
// what is bought shows (cars.js setLevel), and only what is fitted can be hurt
function updCarParts() { if (!carModel) return; carModel.setLevel(D.lv); for (const p of carParts) for (const h of p.home) h.fit = { vis: h.o.visible, scale: h.o.scale.clone() }; dmg = createDamage(fittedParts(D.lv)); }
function onCar(o) { for (let q = o; q; q = q.parent) if (q === rig) return true; return false; }
function makeCrackMat() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = 'rgba(14,18,24,0.62)'; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(235,242,255,0.95)'; x.lineCap = 'round';
  for (const [cx, cy] of [[90, 120], [180, 80], [150, 190]]) {
    for (let r = 0; r < 14; r++) { // rays out from the hit, bending a little as they go
      let px = cx, py = cy, a = r / 14 * Math.PI * 2 + rand(-0.2, 0.2); x.lineWidth = rand(0.8, 2); x.beginPath(); x.moveTo(px, py);
      for (let k = 0; k < 7; k++) { a += rand(-0.35, 0.35); px += Math.cos(a) * rand(10, 26); py += Math.sin(a) * rand(10, 26); x.lineTo(px, py); } x.stroke();
    }
    for (const rr of [14, 30, 52]) { x.lineWidth = 1; x.beginPath(); for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI * 2, q = rr * rand(0.8, 1.2); k ? x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q) : x.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } x.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshPhysicalMaterial({ map: t, color: 0xffffff, metalness: 0, roughness: 0.25, transparent: true, envMapIntensity: 1.2, clearcoat: 1 });
}
// push the paint in around p (car space) along n, the way the car was shoved
function dentAt(p, n, amount) {
  const depth = Math.min(0.18, amount * 0.12), R = 0.9; if (depth <= 0) return;
  const pv = new THREE.Vector3(...p), dl = new THREE.Vector3();
  for (const d of dentMeshes) {
    if (d.box.distanceToPoint(pv) > R || !onCar(d.o)) continue;
    dl.set(n[0], n[1], n[2]).applyMatrix3(d.toLocal); let any = false;
    for (let i = 0; i < d.rp.length; i += 3) {
      const dist = Math.hypot(d.rp[i] - p[0], d.rp[i + 1] - p[1], d.rp[i + 2] - p[2]); if (dist >= R) continue;
      const k = depth * (1 - dist / R) ** 2; any = true;
      d.pos[i] += dl.x * k; d.pos[i + 1] += dl.y * k; d.pos[i + 2] += dl.z * k;
      d.rp[i] += n[0] * k; d.rp[i + 1] += n[1] * k; d.rp[i + 2] += n[2] * k;
    }
    if (any) { d.o.geometry.attributes.position.needsUpdate = true; d.o.geometry.computeBoundingSphere(); }
  }
}
// a part comes off: its objects move to the scene where they are and ride a loose physics box from here on
function breakOff(part) {
  part.off = true; for (const id of part.inside) partById[id].off = true;
  rig.updateMatrixWorld(true);
  const c = new THREE.Vector3(...part.p), wc = rig.localToWorld(c.clone()), q = rig.getWorldQuaternion(new THREE.Quaternion());
  const out = c.clone().sub(tmpV.set(0, 0.6, 0)); out.y = Math.max(0.2, out.y); out.normalize().applyQuaternion(q);
  const lv0 = Wd && Wd.chassis ? Wd.chassis.linvel() : { x: 0, y: 0, z: 0 }, kick = rand(2, 4.5);
  const holder = new THREE.Group(); holder.position.copy(wc); holder.quaternion.copy(q); scene.add(holder); holder.updateMatrixWorld(true);
  for (const o of part.objs) { holder.attach(o); o.userData.off = true; }
  const id = Wd.addDebris(part.h.map(x => x * 0.8), wc.toArray(), { x: q.x, y: q.y, z: q.z, w: q.w },
    [lv0.x + out.x * kick + rand(-1, 1), lv0.y + out.y * kick + rand(1.5, 3.5), lv0.z + out.z * kick + rand(-1, 1)], [rand(-6, 6), rand(-6, 6), rand(-6, 6)]);
  debrisList.push({ id, holder });
}
function partWorld(part, out) { return rig.localToWorld(out.set(...part.p)); }
// a hit at p (car space) of a given strength, pushing along n (car space, unit)
const UP_N = [0, 1, 0]; // a scrape pushes up into the underside
function applyHit(p, n, amount) {
  const res = hitParts(dmg, p, amount);
  dentAt(p, n, amount);
  for (const r of res) {
    const part = partById[r.id]; if (!part || part.off) continue;
    if (part.kind === 'glass') {
      if (r.what === 'crack') { crackMat = crackMat || makeCrackMat(); for (const o of part.objs) o.traverse(m => { if (m.isMesh) m.material = crackMat; }); noise(0.15, 0.12, 4200); }
      else { part.off = true; for (const o of part.objs) o.visible = false; partWorld(part, tmpV); for (let i = 0; i < 18; i++) emit(fxBits, tmpV.x + rand(-0.4, 0.4), tmpV.y, tmpV.z + rand(-0.4, 0.4), rand(-3, 3), rand(1, 4), rand(-3, 3), rand(0.5, 1), [0.82, 0.92, 1, 0.95], 12, 0.4); noise(0.3, 0.22, 5200); }
    } else { breakOff(part); noise(0.25, 0.2, 900); }
  }
  if (res.some(r => r.what === 'break') && Wd) Wd.applyEffects(effectsOf(dmg.broken));
  return res;
}
// a new part in the place of one that came off (a spare wheel): what flew off is gone, a new one sits on its hook
function mendPart(id) {
  const p = partById[id]; if (!p || !p.off) return; p.off = false; dmg.mend(id);
  for (const h of p.home) { h.parent.add(h.o); h.o.position.copy(h.pos); h.o.quaternion.copy(h.quat); h.o.scale.copy(h.fit.scale); h.o.visible = h.fit.vis; if (h.mat) h.o.material = h.mat; h.o.userData.off = false; }
}
function updDebris() { for (const d of debrisList) Wd.debrisPose(d.id, d.holder.position, d.holder.quaternion); }
// everything back as it was bought: parts on their hooks, glass whole, paint smooth, no loose boxes
function repairCar() {
  for (const d of debrisList) scene.remove(d.holder); debrisList.length = 0; if (Wd) Wd.clearDebris();
  for (const p of carParts) { p.off = false; for (const h of p.home) { h.parent.add(h.o); h.o.position.copy(h.pos); h.o.quaternion.copy(h.quat); h.o.scale.copy(h.scale); h.o.visible = h.vis; if (h.mat) h.o.material = h.mat; h.o.userData.off = false; } }
  for (const d of dentMeshes) { d.pos.set(d.pos0); d.rp.set(d.rp0); d.o.geometry.attributes.position.needsUpdate = true; d.o.geometry.computeBoundingSphere(); }
  updCarParts();
}
const qTmp = new THREE.Quaternion(), carWorld = new THREE.Vector3();
const qTmp2 = new THREE.Quaternion();
function updCarVisual(dt) {
  if (!Wd) return;
  const w = Wd.car;
  carGroup.position.set(w.pos.x, w.pos.y, w.pos.z); carWorld.copy(carGroup.position); if (state === 'tree') carGroup.position.add(play.offset);
  carGroup.quaternion.set(w.quat.x, w.quat.y, w.quat.z, w.quat.w);
  carGroup.updateMatrixWorld(true);
  wheels.forEach((wh, i) => { // roll (about x), steer (front, about y) and suspension travel, all from the physics wheels
    if (wh.o.userData.off) return;
    const ws = w.wheels[i], steerA = ws ? ws.steer : 0, drop = ws ? ws.susp - Wd.wheelRest : carModel.hang; // idle: hanging at rest on the level's springs
    wh.o.position.copy(wh.pos0); wh.o.position.y -= drop;
    wh.o.rotation.set(-car.wheel, steerA, 0, 'YXZ');
  });
  const on = car.nitroT > 0;
  for (const f of flames) { f.visible = on; if (on) f.scale.set(1, 1, 1.2 + Math.random() * 1.4); }
}

/* ================= particles (smoke, sparks, dust, debris) ================= */
function makeFx(n, size, additive) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  const m = new THREE.PointsMaterial({ size, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p);
  return { p, g, n, list: [] };
}
const fxSmoke = makeFx(140, 2.4, false), fxSpark = makeFx(160, 0.28, true), fxBits = makeFx(80, 0.5, false);
function emit(fx, x, y, z, vx, vy, vz, life, col, grav = 0, drag = 0) { if (fx.list.length >= fx.n) fx.list.shift(); fx.list.push({ x, y, z, vx, vy, vz, life, max: life, c: col, grav, drag }); }
function updFx(fx, dt, fadeIn) {
  const P = fx.g.attributes.position.array, C = fx.g.attributes.color.array;
  fx.list = fx.list.filter(o => (o.life -= dt) > 0);
  for (let i = 0; i < fx.n; i++) {
    const o = fx.list[i];
    if (!o) { C[i * 4 + 3] = 0; continue; }
    o.vy -= o.grav * dt; const k = Math.exp(-o.drag * dt); o.vx *= k; o.vy *= k; o.vz *= k;
    o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
    P[i * 3] = o.x; P[i * 3 + 1] = o.y; P[i * 3 + 2] = o.z;
    const t = o.life / o.max; C[i * 4] = o.c[0]; C[i * 4 + 1] = o.c[1]; C[i * 4 + 2] = o.c[2]; C[i * 4 + 3] = o.c[3] * (fx === fxSmoke && S && S.land ? 0.45 : 1) * (fadeIn ? Math.min(1, (1 - t) * 6) * t : t);
  }
  fx.g.attributes.position.needsUpdate = true; fx.g.attributes.color.needsUpdate = true;
}
// a coin picked up bursts into a ring of gold glints, thrown along with the car so they stay in sight
function coinFlash(p) { const v = car ? car.s * 0.75 : 0, y = car ? car.yaw || 0 : 0; for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * Math.PI; emit(fxSpark, p.x, p.y, p.z, Math.cos(a) * 3.4 - Math.sin(y) * v, Math.sin(a) * 3.4 + 1.2, -Math.cos(y) * v, rand(0.3, 0.5), [1, 0.82, 0.3, 1], 5, 1.5); } }
function sparks(n, p, spread = 1) { for (let i = 0; i < n; i++) emit(fxSpark, p.x, p.y, p.z, rand(-4, 4) * spread, rand(1, 5), rand(-4, 4) * spread, rand(0.25, 0.55), [1, rand(0.6, 0.9), 0.3, 1], 9, 1); }
function dust(n, p, col = [0.75, 0.7, 0.62, 0.5]) { for (let i = 0; i < n; i++) emit(fxSmoke, p.x + rand(-1, 1), p.y + 0.3, p.z + rand(-1, 1), rand(-2, 2), rand(0.5, 2), rand(-2, 2), rand(0.6, 1.1), col, 0, 1.5); }
function bits(n, p, col = [0.2, 0.2, 0.22, 1]) { for (let i = 0; i < n; i++) emit(fxBits, p.x, p.y + 0.5, p.z, rand(-5, 5), rand(3, 8), rand(-5, 5), rand(0.8, 1.4), col, 12, 0.3); }

/* ================= stage objects ================= */
const items = new THREE.Group(); scene.add(items);
let coneMesh = null, postMesh = null, coinMesh = null, coneGeo = null, coneMat = null, coneScale = 1, coneIdx = [], postIdx = [];
const postGeo = new THREE.BoxGeometry(0.22, 1.1, 0.22).translate(0, 0.55, 0); // as phys.js builds a post: 1.1 m tall, origin at its base
// the buggy modelled in 3D Builds; if its file cannot be read, the code-built one stands in
async function loadBuggy() { try { const r = await fetch('assets/buggy.json'); if (r.ok) cars.setBuggyModel(await r.json()); } catch (e) { console.warn('buggy model', e); } }
// the inventor (cars.js setDriverModel); without its file the code-built figure sits there, without its photographs plain cloth
async function loadDriver() {
  const T = {}, tex = async k => { try { const t = await texLoader.loadAsync(`assets/driver/${k}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (/diff/.test(k)) t.colorSpace = THREE.SRGBColorSpace; T[k] = t; } catch (e) { console.warn('driver cloth', k); } };
  try { const [r] = await Promise.all([fetch('assets/driver/driver.json'), ...['leather_diff', 'leather_nor', 'denim_diff', 'denim_nor'].map(tex)]); if (r.ok) cars.setDriverModel(await r.json(), T); } catch (e) { console.warn('driver model', e); }
}
async function loadCone() {
  let mesh = null;
  try { const g = await loadModel('assets/cone.json'); g.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; }); } catch (e) { console.error(e); }
  if (!mesh) mesh = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.75, 12), new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.6 })); // fallback
  coneGeo = mesh.geometry.clone(); coneGeo.computeBoundingBox();
  const bb = coneGeo.boundingBox; coneGeo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  coneScale = 0.75 / (bb.max.y - bb.min.y); coneMat = mesh.material;
}
// The inventor's money: a thick struck coin, a raised rim with beads inside it and a cogwheel standing proud of a darker face,
// its edge milled. One relief (coinH, 0..1 over the face, u and v from -1 to 1) makes the 3D coin's colours and bumps and the
// flat picture of it on the screen (coinArt), so both are the same coin.
const step01 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function coinH(u, v) {
  const r = Math.hypot(u, v), a = Math.atan2(v, u), rim = step01(0.76, 0.80, r) * (1 - 0.7 * step01(0.93, 1, r));
  const teeth = 0.47 + 0.13 * step01(-0.25, 0.35, Math.cos(a * 8)), gear = (1 - step01(teeth - 0.02, teeth + 0.025, r)) * step01(0.17, 0.21, r) * (1 - 0.45 * step01(0.24, 0.27, r) * (1 - step01(0.37, 0.40, r)));
  const n = 28, b = (a / (2 * Math.PI) * n % 1 + 1) % 1 - 0.5, bead = 1 - step01(0.018, 0.034, Math.hypot(r - 0.69, b * 2 * Math.PI / n * 0.69));
  return Math.max(rim, gear * 0.95, bead * 0.6);
}
function coinPixels(N, shade) { // shade: light it from the upper left as well (the picture on the screen)
  const c = document.createElement('canvas'), nr = document.createElement('canvas'); c.width = c.height = nr.width = nr.height = N; const g = c.getContext('2d'), gn = nr.getContext('2d'), I = g.createImageData(N, N), M = gn.createImageData(N, N), H1 = new Float32Array(N * N), at = i => (i + 0.5) / N * 2 - 1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H1[j * N + i] = coinH(at(i), at(j));
  const hh = (i, j) => H1[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)], k = N * 0.03;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = (j * N + i) * 4, u = at(i), v = at(j), r = Math.hypot(u, v), h = hh(i, j), nx = (hh(i - 1, j) - hh(i + 1, j)) * k, ny = (hh(i, j - 1) - hh(i, j + 1)) * k, l = 1 / Math.hypot(nx, ny, 1), slope = 1 - l;
    let m = (0.62 + 0.38 * h) * (1 - 0.35 * slope); if (!shade && r > 0.965) m *= Math.cos(Math.atan2(v, u) * 60) > 0 ? 1.05 : 0.6; // (the milled edge)
    if (shade) m *= 1 + 0.75 * (-nx * 0.6 - ny * 0.75) * l + 0.12 * (-u - v);
    I.data[o] = clamp(255 * Math.min(1.08, m + 0.12), 0, 255); I.data[o + 1] = clamp(205 * m * (0.86 + 0.14 * h), 0, 255); I.data[o + 2] = clamp((shade ? 62 : 48) * m * m + (m > 1 ? 90 * (m - 1) : 0), 0, 255); I.data[o + 3] = shade ? 255 * (1 - step01(0.985, 1, r)) : 255;
    M.data[o] = 127.5 + 127.5 * nx * l; M.data[o + 1] = 127.5 - 127.5 * ny * l; M.data[o + 2] = 127.5 + 127.5 * l; M.data[o + 3] = 255;
  }
  g.putImageData(I, 0, 0); gn.putImageData(M, 0, 0); return [c, nr];
}
const coinArt = coinPixels(96, true)[0];
const coinGeo = (() => { // turned on a lathe: the flat face, the rim's round shoulder and the edge; the picture laid straight on from the front
  const g = new THREE.LatheGeometry([[0, -0.085], [0.56, -0.085], [0.62, -0.05], [0.62, 0.05], [0.56, 0.085], [0, 0.085]].map(([x, y]) => new THREE.Vector2(x, y)), 30).rotateX(Math.PI / 2).toNonIndexed(), p = g.attributes.position, uv = g.attributes.uv;
  g.computeVertexNormals(); for (let i = 0; i < p.count; i++) { const f = i - i % 3, back = p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2) < 0 ? -1 : 1, e = Math.abs(p.getZ(i)) < 0.06 && p.getZ(i) < 0 ? 0.985 : 1; uv.setXY(i, 0.5 + p.getX(i) * back * e / 1.24, 0.5 + p.getY(i) * e / 1.24); }
  return g;
})();
const coinMat = (() => { const [c, n] = coinPixels(256, false), tx = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }, map = tx(c, true);
  return new THREE.MeshStandardMaterial({ map, normalMap: tx(n, false), metalness: 0.8, roughness: 0.27, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.32 }); })();
const play = createGadgetPlay({ THREE, scene, coinGeo, coinMat, sfx, face: 0.35, paid: n => { const p = toScreen(carWorld.x, carWorld.y + 1.5, carWorld.z); chestPop = { n, t: 0, x: p.behind ? W / 2 : p.x, y: p.behind ? H * 0.5 : p.y }; for (let i = 0; i < 6; i++) floaters.push({ x: chestPop.x + (i - 2.5) * 16, y: chestPop.y - (i % 2) * 14, t: -0.12 - i * 0.05 }); }, emit: (k, ...a) => emit(k === 'smoke' ? fxSmoke : k === 'spark' ? fxSpark : fxBits, ...a), ground: (x, z) => { const L = phys.locate(S.road, x, z, car ? car.d : 0); return S.groundAt(L.d, L.x); },
  wheel: on => { const p = partById[WHEEL_IDS[1]]; if (!p || !p.home[0]) return; const o = p.home[0].o; if (!on && o.visible) { treeWheel = o; o.visible = false; } else if (on && treeWheel) { treeWheel.visible = true; treeWheel = null; } if (on) sfx.wheel(); } }); // the skill tree's gadgets, at work and on show
const boulderGeo = new THREE.IcosahedronGeometry(1, 0);
const logGeo = new THREE.CylinderGeometry(1, 1, 1, 10), curbGeo = new THREE.BoxGeometry(1, 1, 1); // unit sizes, scaled per log / rock step
function rampGeo(rp) { // local frame: starts at z=0, runs to z=-len
  const w = rp.w / 2, z1 = -rp.len, h = rp.h;
  const top = new THREE.PlaneGeometry(rp.w, Math.hypot(rp.len, h)).toNonIndexed(); top.rotateX(-Math.PI / 2 + Math.atan2(h, rp.len)); top.translate(0, h / 2, z1 / 2);
  const v = [];
  for (const sx of [-w, w]) v.push(sx, 0, 0, sx, 0, z1, sx, h, z1);
  v.push(-w, 0, z1, w, 0, z1, w, h, z1, -w, 0, z1, w, h, z1, -w, h, z1);
  const side = new THREE.BufferGeometry(); side.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); side.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(v.length / 3 * 2).fill(0), 2)); side.computeVertexNormals();
  return { top, side };
}
const padGeo = new THREE.PlaneGeometry(1, 1);
const crateGeo = new THREE.BoxGeometry(1.2, 1.2, 1.2), drumGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.0, 16);
const boxGeo = new THREE.BoxGeometry(1, 1, 1), pinGeo = new THREE.CylinderGeometry(0.3, 0.36, 1.1, 18);
let boxM = null, pinM = null;
function boxMat() { if (boxM) return boxM;
  const t = canvasTex(128, 128, (g, w, h) => { if (LOOK === 'A') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(w / 2, h / 2, 22, 0, 7); g.fill(); return; }
    g.fillStyle = '#b8895a'; g.fillRect(0, 0, w, h); speckle(g, w, h, 2500, ['rgba(90,60,30,.18)', 'rgba(255,235,200,.12)'], 1, 2);
    g.fillStyle = 'rgba(80,55,30,.25)'; for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1);
    g.fillStyle = 'rgba(205,170,120,.9)'; g.fillRect(w / 2 - 12, 0, 24, h); g.fillStyle = 'rgba(40,30,20,.55)'; g.font = 'bold 22px sans-serif'; g.strokeStyle = 'rgba(40,30,20,.6)'; g.lineWidth = 3; g.strokeRect(16, 16, 34, 34); g.beginPath(); g.moveTo(24, 40); g.lineTo(33, 22); g.lineTo(42, 40); g.stroke(); });
  return boxM = LOOK === 'A' ? new THREE.MeshToonMaterial({ map: t, gradientMap: toonGrad() }) : new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }); }
function pinMat() { if (pinM) return pinM;
  const t = canvasTex(64, 128, (g, w, h) => { if (LOOK === 'A') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff3b3b'; g.fillRect(0, 22, w, 14); g.fillRect(0, 44, w, 8); return; }
    g.fillStyle = '#ff6a12'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f4f0'; g.fillRect(0, 26, w, 16); g.fillRect(0, 58, w, 16); speckle(g, w, h, 300, ['rgba(0,0,0,.15)'], 1, 2); });
  return pinM = LOOK === 'A' ? new THREE.MeshToonMaterial({ map: t, gradientMap: toonGrad() }) : new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 }); }
const DRUM_COLS = [0xd8352a, 0x2f6fd6, 0xf2b722, 0x3a9a4a];
const PROP = { crate: { half: 0.6 }, barrel: { half: 0.5 }, cactus: { half: 1.6 } }; // as phys.js builds their bodies
let propMesh = {}, crateParts = [];
const rampTopMat = new THREE.MeshStandardMaterial({ map: chevronTex, roughness: 0.55, metalness: 0.3 }), rampSideMat = new THREE.MeshStandardMaterial({ color: 0x3b3f46, metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide });
let moverObjs = []; // the drawn falling boulders, one a mover (phys.js), posed from the physics every frame
let ownGeos = [];
function buildStageObjects() {
  items.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); items.clear(); for (const g of ownGeos) g.dispose(); ownGeos = []; // (shapes made for that stage alone)
  for (const o of moverObjs) o.traverse(m => { if (m.geometry) m.geometry.dispose(); });
  const MP = packOf(S);
  moverObjs = S.movers.map(mv => { if (S.land && land.moverMesh) { const g = land.moverMesh(mv); items.add(g); return g; } const m = new THREE.Mesh(MP.ready ? phGeo(MP, 'namaqualand_boulder_02', [2 * mv.r, 2 * mv.r, 2 * mv.r]) : new THREE.IcosahedronGeometry(mv.r, 1), MP.ready ? MP.models.namaqualand_boulder_02.mat : MAT.boulder);
    m.castShadow = true; m.receiveShadow = true; items.add(m); return m; });
  const R = S.road, g = S.groundAt;
  coneIdx = []; postIdx = []; S.cones.forEach((k, i) => (k.kind === 'post' ? postIdx : coneIdx).push(i));
  coneMesh = new THREE.InstancedMesh(coneGeo, coneMat, Math.max(1, coneIdx.length)); coneMesh.count = coneIdx.length; coneMesh.castShadow = true;
  coneMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); items.add(coneMesh);
  postMesh = new THREE.InstancedMesh(postGeo, MAT.post, Math.max(1, postIdx.length)); postMesh.count = postIdx.length; postMesh.castShadow = true; postMesh.receiveShadow = true;
  postMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); postMesh.frustumCulled = false; items.add(postMesh);
  coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, Math.max(1, S.coins.length)); coinMesh.count = S.coins.length; coinMesh.castShadow = true;
  coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); items.add(coinMesh);
  if (S.rocks.length && !S.land) {
    const bm = new THREE.InstancedMesh(boulderGeo, MAT.boulder, S.rocks.length); bm.castShadow = true; bm.receiveShadow = true;
    MAT.boulder.color.set(S.th.rock).multiplyScalar(1.15);
    S.rocks.forEach((k, i) => { Q.setFromEuler(new THREE.Euler(k.d % 1.3, k.d % 6.2, k.x % 0.9)); V.copy(k.wp); V.y += k.s * 0.55; M4.compose(V, Q, V2.set(k.s * 1.15, k.s * 0.85, k.s)); bm.setMatrixAt(i, M4); });
    items.add(bm);
  }
  // logs and fence rails lying across the way, where the physics has them (middle 0.85 r up, along the road's right axis)
  for (const [rail, mat] of [[false, MAT.log], [true, MAT.post]]) { // every kind but the fence rails is a trunk
    const list = S.logs.filter(k => (k.kind === 'rail') === rail); if (!list.length) continue;
    const lm = new THREE.InstancedMesh(logGeo, mat, list.length); lm.castShadow = true; lm.receiveShadow = true;
    list.forEach((k, i) => { R.point(k.d, k.x, g(k.d, k.x) + 0.85 * k.r, V); Q.setFromEuler(new THREE.Euler(0, R.TH(k.d), Math.PI / 2, 'YXZ')); M4.compose(V, Q, V2.set(k.r, k.len, k.r)); lm.setMatrixAt(i, M4); });
    items.add(lm);
  }
  // rock steps: a block w wide and len deep, its flat top h over the ground at its front edge (as phys.js builds them)
  if (S.curbs.length) {
    const cm = new THREE.InstancedMesh(curbGeo, MAT.boulder, S.curbs.length); cm.castShadow = true; cm.receiveShadow = true;
    S.curbs.forEach((k, i) => {
      const a = k.x - k.w / 2, b = k.x + k.w / 2, top = Math.max(g(k.d, a), g(k.d, b)) + k.h, lo = Math.min(g(k.d, a), g(k.d, b), g(k.d + k.len, a), g(k.d + k.len, b)) - 0.15, dm = k.d + k.len / 2;
      R.point(dm, k.x, (top + lo) / 2, V); Q.setFromAxisAngle(UP, R.TH(dm)); M4.compose(V, Q, V2.set(k.w, top - lo, k.len)); cm.setMatrixAt(i, M4);
    });
    items.add(cm);
  }
  for (const p of S.pads) if (!p.wall) { // boost pads (a strip up on a wall is drawn with the land)
    const m = new THREE.Mesh(padGeo, MAT.pad), dm = p.d + p.len / 2; R.point(dm, p.x, g(dm, p.x) + 0.015, m.position);
    m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, R.TH(dm), 0); m.scale.set(p.w, p.len, 1); m.receiveShadow = true; items.add(m);
  }
  // crates (stacked), drums and cacti: one instanced mesh per kind, drawn where the physics has each piece
  crateParts = []; const count = { crate: 0, barrel: 0, cactus: 0, box: 0, pin: 0 };
  S.crates.forEach((k, i) => { for (let l = 0; l < k.n; l++) crateParts.push({ e: i, kind: k.kind, idx: count[k.kind] || 0 }), count[k.kind] = (count[k.kind] || 0) + 1; });
  const PK = packOf(S).models.cardboard_box_01 ? packOf(S) : NO_PACK; // (the snow country's loose things are all its land's own)
  propMesh = { crate: new THREE.InstancedMesh(crateGeo, MAT.crate, Math.max(1, count.crate)), barrel: new THREE.InstancedMesh(drumGeo, MAT.drum, Math.max(1, count.barrel)), cactus: new THREE.InstancedMesh(cactusGeo, MAT.cactus, Math.max(1, count.cactus)), box: PK.ready ? new THREE.InstancedMesh(phGeo(PK, 'cardboard_box_01', [1, 1, 1]), PK.models.cardboard_box_01.mat, Math.max(1, count.box)) : new THREE.InstancedMesh(boxGeo, boxMat(), Math.max(1, count.box)), pin: PK.ready ? new THREE.InstancedMesh(phGeo(PK, 'Barrel_01', [0.68, 1.1, 0.68]), PK.models.Barrel_01.mat, Math.max(1, count.pin)) : new THREE.InstancedMesh(pinGeo, pinMat(), Math.max(1, count.pin)) };
  if (PK.ready) ownGeos.push(propMesh.box.geometry, propMesh.pin.geometry);
  if (S.land) { propMesh.barrel.dispose(); const mine = land.propMeshes(count); Object.assign(propMesh, mine); for (const m of Object.values(mine)) ownGeos.push(m.geometry); }
  for (const [kind, m] of Object.entries(propMesh)) { m.count = count[kind] || 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; items.add(m); }
  if (S.land) for (const cp of crateParts) if (cp.kind === 'wreck') propMesh.wreck.setColorAt(cp.idx, land.wreckCol(cp.e)); else if (cp.kind === 'boat') propMesh.boat.setColorAt(cp.idx, land.boatCol(cp.e));
  for (const cp of crateParts) if (cp.kind === 'barrel') propMesh.barrel.setColorAt(cp.idx, S.land ? land.drumCol(cp.e) : new THREE.Color(DRUM_COLS[(cp.e * 7 + 3) % DRUM_COLS.length]));
  if (LOOK === 'A') for (const cp of crateParts) if (cp.kind === 'box') propMesh.box.setColorAt(cp.idx, new THREE.Color(TOY_COLS[(cp.e * 5 + cp.idx * 3) % TOY_COLS.length]));
  resetItems();
  if (S.land) return; // its ramps and its goal lines are part of the land
  for (const rp of S.ramps) { // as phys.js builds it: bottom a little under the ground, top at the higher far corner plus h
    const a = rp.x - rp.w / 2, b = rp.x + rp.w / 2, base = g(rp.d, rp.x) - 0.15, top = Math.max(g(rp.d + rp.len, a), g(rp.d + rp.len, b)) + rp.h;
    const geo = rampGeo({ ...rp, h: top - base }), grp = new THREE.Group(); R.point(rp.d, rp.x, base, grp.position); grp.rotation.y = R.TH(rp.d);
    const t = new THREE.Mesh(geo.top, rampTopMat), s = new THREE.Mesh(geo.side, rampSideMat);
    for (const m of [t, s]) { m.castShadow = true; m.receiveShadow = true; grp.add(m); }
    items.add(grp);
  }
  // goal gantry: posts just outside the walls, standing on the ground there; a chequered line draped over the ground
  const y0 = R.H(S.goal), span = S.half + 2.2, steel = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 0.7, roughness: 0.35 });
  const goal = new THREE.Group(); R.point(S.goal, 0, y0, goal.position); goal.rotation.y = R.TH(S.goal);
  const foot = [-1, 1].map(s => g(S.goal, s * span) - y0), topY = Math.max(...foot) + 6.4;
  for (const s of [-1, 1]) { const f = foot[s < 0 ? 0 : 1] - 2, h = topY + 0.8 - f, p = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, 0.5), steel); p.position.set(s * span, f + h / 2, 0); p.castShadow = true; goal.add(p); }
  const ct = checkerTex.clone(); ct.repeat.set(3, 1); ct.needsUpdate = true;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 1.1, 1.6, 0.4), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.6 })); beam.position.y = topY; beam.castShadow = true; goal.add(beam);
  items.add(goal);
  const lt = checkerTex.clone(); lt.repeat.set(1, 1); lt.needsUpdate = true;
  const across = []; for (let x = -S.half; x <= S.half + 1e-6; x += 1) across.push(x);
  ribbon(R, S.goal - 0.8, S.goal + 0.8, 1.6, d => across.map(x => [x, g(d, x) + 0.04]), new THREE.MeshStandardMaterial({ map: lt, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 6.4, 1.6, false);
}
const m4 = new THREE.Matrix4(), pv = new THREE.Vector3(), qv = new THREE.Quaternion(), sv = new THREE.Vector3(), eul = new THREE.Euler();
// crates, drums, cacti and cones are drawn where the physics world has them
const opv = new THREE.Vector3(), oqv = new THREE.Quaternion();
function resetItems() { updObstacles(); }
function updObstacles() {
  if (!Wd) return;
  coneIdx.forEach((i, j) => { Wd.conePose(i, opv, oqv); coneMesh.setMatrixAt(j, m4.compose(opv, oqv, sv.setScalar(coneScale))); });
  postIdx.forEach((i, j) => { Wd.conePose(i, opv, oqv); postMesh.setMatrixAt(j, m4.compose(opv, oqv, ONE)); });
  coneMesh.instanceMatrix.needsUpdate = true; postMesh.instanceMatrix.needsUpdate = true;
  crateParts.forEach((cp, j) => { Wd.cratePose(j, opv, oqv); propMesh[cp.kind].setMatrixAt(cp.idx, m4.compose(opv, oqv, ONE)); });
  moverObjs.forEach((m, i) => { Wd.moverPose(i, m.position, m.quaternion); if (S.movers[i].path.grow) m.scale.setScalar(Wd.moverR(i) / S.movers[i].r); });
  for (const m of Object.values(propMesh)) m.instanceMatrix.needsUpdate = true;
}
function updItems(dt) {
  updObstacles();
  padTex.offset.y = (padTex.offset.y - dt * 1.6) % 1; waterTex.offset.y = (waterTex.offset.y + dt * 0.03) % 1; waterTex.offset.x = (waterTex.offset.x + dt * 0.05) % 1;
  for (let i = 0; i < S.coins.length; i++) {
    const k = S.coins[i], got = car.got.has(i);
    const far = got ? play.pull(i) : null; if (far !== null) { pv.copy(k.wp).lerp(tmpV.set(carWorld.x, carWorld.y + 0.9, carWorld.z), far * far); pv.y += 1.2 * Math.sin(far * Math.PI); qv.setFromAxisAngle(sv.set(0, 1, 0), T * 9); sv.setScalar(1 - 0.5 * far); coinMesh.setMatrixAt(i, m4.compose(pv, qv, sv)); continue; }
    pv.set(k.wp.x, k.wp.y + Math.sin(T * 3 + i) * 0.08, k.wp.z); qv.setFromAxisAngle(sv.set(0, 1, 0), T * 3 + i * 0.4); sv.setScalar(got ? 0 : S.land && state === 'fly' ? clamp((k.d - car.d) / 1.5 + 1.6, 0, 1) : 1); // a coin the car has passed shrinks away, or it would hang between the camera and the car
    coinMesh.setMatrixAt(i, m4.compose(pv, qv, sv));
  }
  coinMesh.instanceMatrix.needsUpdate = true;
}

/* ================= runtime state ================= */
let S = getStage(D.stage), st = stats(D.lv);
let state = 'load', car = newCar(st), aim = null, steer = null, steerIn = 0;
const NO_AIR = { pitch: 0 }; let airIn = NO_AIR; // the finger in the air: the nose (down +)
let cheerT = 0, runCoins = 0, resultT = 0, earned = 0, lastDist = 0, newBest = false, clearBonus = 0, clearT = 0, clearedStage = 1;
// this run's pickups and checkpoint coins, what the last run paid, the checkpoints crossed in this run (paid once a stage)
let runPicks = 0, runCp = 0, lastPay = { dist: 0, pick: 0, n: 0, cp: 0 }, markD = 0; // markD: how far this run's marks were checked
let starFly = [], dispPoints = D.points, ptsPillPos = { x: 60, y: 30 }, ptsPop = 0, hudGeo = { coin: [0, 0, 0, 0], pts: [0, 0, 0, 0], bar: null };
// points already saved but still on their way to the counter: the clear's five (from the run's end until its stars rise)
// and every star in flight. The pill shows the saved points less these, so it climbs as each star lands, never past them.
let clearOwed = 0;
function syncPoints() { let o = clearOwed; for (const f of starFly) if (!f.done) o += f.n; dispPoints = Math.max(0, D.points - o); }
let padKick = 0, slow = 0, acc = 0, T = 0, fade = 0, idleT = 0, lastTick = -1, flash = 0, shake = 0, loadP = 0, hurtFlash = 0, boostPop = 0;
let confetti = [], floaters = [], coinRain = [], chestPop = null, kitT = 0, kitN = 0; // chestPop: what a chest just paid; kitT: the tool box putting every part up, on arriving at a stage
// the stage's key part: its icon pops at the centre and flies into its button (t 0..1), then the button glows until the next stage
let hint = null; const HINT_DUR = 1.6, HINT_POP = 0.45, KEY_COL = '#ffb800';
// crossing into a new material: a flash in its colour
let tierFlash = 0, tierCol = '#ffffff', spinN = 1;
const TIER_COLS = ['#e6cf9f', '#b07a45', '#a9a8a0', '#c0663a', '#dde4ec', '#ffc83d', '#b8ecff', '#8a4dff'];
// a fall off the pass or into a chasm: the camera holds and watches, the run ends a moment later
let falls = 0, fallen = false, fallT = 0, fallEnd = false; const camHold = new THREE.Vector3();
let dispCoins = D.coins, panelK = 1, carPop = 0, snapCam = true, grindT = 0, showT = 0, scrapeSndT = -9;
// what spinning or locked wheels throw up, by the ground under them (ice throws nothing)
const SURF_DUST = { glass: null, dirt: [0.62, 0.52, 0.4, 0.5], ledge: [0.5, 0.3, 0.2, 0.5], gravel: [0.7, 0.68, 0.64, 0.5], verge: [0.7, 0.68, 0.64, 0.5], mud: [0.36, 0.25, 0.16, 0.7], sand: [0.93, 0.85, 0.66, 0.5],
  snow: [0.96, 0.97, 1, 0.75], pack: [0.95, 0.97, 1, 0.5], piste: [0.95, 0.97, 1, 0.5], glaze: [0.95, 0.97, 1, 0.5], powder: [0.97, 0.98, 1, 0.9], rock: [0.62, 0.6, 0.58, 0.4], scree: [0.66, 0.63, 0.6, 0.45], ice: null,
  paving: [0.62, 0.62, 0.66, 0.3], street: [0.6, 0.62, 0.7, 0.3], tiles: [0.66, 0.62, 0.58, 0.3], polish: null, cobble: [0.74, 0.80, 0.88, 0.4], puddle: [0.80, 0.88, 0.96, 0.85], avenue: [0.62, 0.62, 0.68, 0.3], asphalt: [0.58, 0.58, 0.62, 0.3],
  leaf: [0.46, 0.38, 0.26, 0.4], blacksand: [0.30, 0.29, 0.30, 0.6], wetsand: [0.80, 0.88, 0.92, 0.35], shallow: [0.92, 0.97, 1, 0.85], sod: [0.50, 0.46, 0.30, 0.35], turf: [0.50, 0.46, 0.30, 0.35], deck: null, starway: [1, 0.86, 0.5, 0.35], plate: null, regolith: [0.62, 0.62, 0.62, 0.55], dust: [0.68, 0.67, 0.66, 0.8], talus: [0.58, 0.57, 0.57, 0.45], crust: [0.36, 0.32, 0.31, 0.4], ash: [0.42, 0.38, 0.37, 0.6] };
const CITY_BITS = { glass: [18, [0.8, 0.93, 1, 1]], vend: [10, [0.5, 0.85, 1, 1]], pipe: [5, [0.62, 0.6, 0.57, 1]], bin: [5, [0.5, 0.56, 0.6, 1]], rocket: [16, [1, 0.8, 0.3, 1]], shutter: [6, [0.6, 0.64, 0.7, 1]], wreck: [6, [0.75, 0.86, 0.95, 1]], table: [5, [0.45, 0.35, 0.3, 1]], cart: [6, [0.7, 0.4, 0.25, 1]], board: [4, [0.3, 0.3, 0.36, 1]] };
const FIRE_BIT = [1, 0.5, 0.12, 1], STEAM = [0.95, 0.95, 0.96, 0.75];
const backDir = new THREE.Vector3(), wobE = new THREE.Euler(), wobQ = new THREE.Quaternion(), WOB_A = 0.035, WOB_W = 2 * Math.PI * 12;
const btnPop = PARTS.map(() => 0), btnShake = PARTS.map(() => 0);
let L = null, coinPillPos = { x: 30, y: 30 };

function layout() {
  const base = Math.min(W, H), top = 10, ph = clamp(base * 0.085, 32, 46);
  const panelH = clamp(Math.min(H * 0.2, W * 0.3), 86, 140);
  const n = PARTS.length, gap = clamp(W * 0.018, 5, 12), bw = Math.min((W - gap * (n + 1)) / n, 132), bh = panelH - gap * 1.6;
  const tot = bw * n + gap * (n - 1), x0 = (W - tot) / 2, py = H - panelH + gap * 0.6 + (1 - panelK) * (panelH + 24);
  const br = clamp(base * 0.1, 34, 56);
  return { base, top, ph, panelH, treeBtn: { x: 10, y: top + ph + 10, w: ph * 1.2, h: ph * 1.2 }, btns: PARTS.map((p, i) => ({ i, p, x: x0 + i * (bw + gap), y: py, w: bw, h: bh })), snd: { x: W - 10 - ph, y: top, w: ph, h: ph }, boost: { x: W - br - 18, y: H - br - 22, r: br } };
}
const scr = new THREE.Vector3();
function toScreen(x, y, z) { scr.set(x, y, z).project(camera); return { x: (scr.x + 1) / 2 * W, y: (1 - scr.y) / 2 * H, behind: scr.z > 1 }; }

const ICE_BIT = [0.72, 0.92, 1, 1];
// the avalanche is behind the camera: what tells of it is the rumble, the shaking, the snow flying past and the white closing in
let slideNear = 0, slideSnd = 0;
function updSlide(dt) {
  const sd = state === 'fly' && Wd && Wd.slideD ? Wd.slideD() : null, to = sd === null || car.cleared ? 0 : clamp(1 - (car.d - sd) / 62, 0, 1); slideNear += (to - slideNear) * damp(4, dt);
  if (slideNear < 0.02) return;
  shake = Math.max(shake, 0.03 + 0.16 * slideNear * slideNear); if ((slideSnd -= dt) <= 0) { slideSnd = 0.22; noise(0.5, 0.05 + 0.24 * slideNear, 120 + 90 * slideNear); }
  if (Math.random() < dt * 70 * slideNear) { const s = Math.random() < 0.5 ? -1 : 1, d = car.d - rand(2, 8), x = car.x + s * rand(2.5, 9); S.road.point(d, x, S.groundAt(d, x) + rand(0.3, 2.4), tmpV); emit(fxSmoke, tmpV.x, tmpV.y, tmpV.z, -Math.sin(car.r) * 16, rand(0.5, 3), -Math.cos(car.r) * 16, rand(0.7, 1.2), SURF_DUST.powder, 0, 0.4); }
}
// what the physics world reports, turned into sound, shake, particles and coins (only while the car is running)
let rampAt = -9;
function onEvent(e) {
  if (state !== 'fly') return;
  const R = S.road; if (play.event(e, carWorld)) { if (e.type === 'spare') mendPart(WHEEL_IDS[e.i]); if (e.type === 'shock') shake = Math.max(shake, 0.22); return; }
  switch (e.type) {
    case 'coin': { car.got.add(e.i); const k = S.coins[e.i]; runCoins += pickCoin(); runPicks++; sfx.coin(); coinFlash(k.wp); const p = toScreen(k.wp.x, k.wp.y, k.wp.z); floaters.push({ x: p.x, y: p.y, t: 0 }); break; }
    case 'land': landed = true; if (e.dv > 3) { sfx.land(e.dv); shake = Math.max(shake, Math.min(0.4, e.dv * 0.04)); dust(Math.min(14, e.dv * 1.5 | 0), carWorld); } break;
    case 'air': if (car.t > 0.6 && car.t - rampAt > 0.6) sfx.ledge(); break;
    case 'ramp': rampAt = car.t; sfx.ramp(); break;
    case 'pad': sfx.pad(); padKick = 1; shake = Math.max(shake, 0.12); break;
    case 'goal': sfx.goal(); slow = 0.8; flash = 1; burst(90); break;
    case 'cone': if (S.cones[e.i] && S.cones[e.i].kind === 'post') sfx.post(); else sfx.cone(); break;
    case 'crate': {
      runCoins += pickCoin(); runPicks++; const kind = S.crates[e.i].kind; if (kind === 'rocket') sfx.rocket(); else if (kind === 'glass') sfx.glass(); else if (kind === 'vend') sfx.clang(); else if (kind !== 'snowman') sfx.crate(); shake = Math.max(shake, S.land ? 0.06 : 0.18);
      const k = S.crates[e.i]; R.point(k.d, k.x, S.groundAt(k.d, k.x) + 0.6, tmpV); if (k.kind === 'rocket') { land.event({ type: 'rocket', p: tmpV.clone() }); flash = Math.max(flash, 0.25); shake = Math.max(shake, 0.16); }
      bits(CITY_BITS[k.kind] ? CITY_BITS[k.kind][0] : k.kind === 'iceblock' ? 9 : k.kind === 'snowman' ? 0 : 4, tmpV, CITY_BITS[k.kind] ? CITY_BITS[k.kind][1] : k.kind === 'iceblock' ? ICE_BIT : k.kind === 'curl' ? [0.5, 0.52, 0.56, 1] : k.kind === 'basalt' ? [0.36, 0.35, 0.36, 1] : k.kind === 'cinder' ? FIRE_BIT : k.kind === 'barrel' ? [0.6, 0.62, 0.66, 1] : k.kind === 'cactus' ? [0.3, 0.5, 0.22, 1] : [0.62, 0.42, 0.2, 1]);
      const p = toScreen(tmpV.x, tmpV.y + 0.6, tmpV.z); floaters.push({ x: p.x, y: p.y, t: 0 }); break;
    }
    case 'scrape': { // the hull dragged over the ground: wear, sparks where it touches, the grind
      applyHit(e.p, UP_N, hitAmount(e, effLv().body, S.wear, perks));
      if (Math.random() < 0.5) { tmpV.set(e.p[0], e.p[1], e.p[2]); carGroup.localToWorld(tmpV); sparks(2, tmpV, 0.5); }
      if (T - scrapeSndT > 0.16) { scrapeSndT = T; noise(0.22, Math.min(0.12, 0.03 + car.s * 0.004), 2600); }
      break;
    }
    case 'brake': { const c = SURF_DUST[Wd.car.surf]; if (c) dust(12, carWorld, c); break; } // the quick stop locks the wheels: one puff
    case 'impact': {
      applyHit(e.p, e.n, hitAmount(e, effLv().body, S.wear, perks));
      tmpV.set(e.p[0], e.p[1], e.p[2]); carGroup.localToWorld(tmpV);
      if (e.dv > 4) { sfx.rail(Math.min(10, e.dv * 0.5)); sparks(Math.min(26, 4 + e.dv | 0), tmpV); }
      shake = Math.max(shake, S.land ? Math.min(0.22, e.dv * 0.015) : Math.min(0.5, e.dv * 0.03)); if (e.dv > 8) hurtFlash = Math.min(1, e.dv * 0.03); break;
    }
    case 'snap': land.snap(e.id, e.fx, e.fz, e.v, e.s); sfx.crate(); R.point(e.d, e.x, S.groundAt(e.d, e.x) + 0.8, tmpV); bits(7, tmpV, [0.55, 0.4, 0.24, 1]); break;
    // the snow country's own
    case 'jet': { const j = S.jets[e.i]; land.event({ type: 'jet', i: e.i, d: j.d + landOf(S).data.AT[S.stretch], x: j.x }); sfx.jet(); shake = Math.max(shake, 0.2); padKick = 1; for (let i = 0; i < 26; i++) emit(fxBits, carWorld.x + rand(-1.2, 1.2), carWorld.y, carWorld.z + rand(-1.2, 1.2), rand(-3, 3), rand(6, 13), rand(-3, 3), rand(0.7, 1.2), [0.8, 0.95, 1, 1], 14, 0.2); break; }
    case 'tow': sfx.tow(); padKick = Math.max(padKick, 0.6); break;
    case 'swung': sfx.thunk(); shake = Math.max(shake, Math.min(0.3, 0.1 + e.dv * 0.025)); bits(8, carWorld, [0.6, 0.42, 0.26, 1]); break;
    case 'shatter': sfx.ice(); shake = Math.max(shake, 0.15); tmpV.set(e.x, e.y, e.z); bits(20, tmpV, ICE_BIT); dust(6, tmpV, SURF_DUST.pack); break;
    case 'thud': { const m = S.movers[e.i]; if (Math.abs(m.d - car.d) < 70) sfx.ice(0.4); R.point(m.d, m.x, S.groundAt(m.d, m.x) + 0.2, tmpV); bits(8, tmpV, ICE_BIT); break; }
    case 'burst': if (S.movers[e.i] && S.movers[e.i].kind === 'bomb') { sfx.boom(0.8); shake = Math.max(shake, 0.22); tmpV.set(e.x, e.y, e.z); bits(20, tmpV, FIRE_BIT); dust(12, tmpV, SURF_DUST.ash); break; } sfx.poof(1.6); shake = Math.max(shake, 0.12 + 0.05 * e.r); tmpV.set(e.x, e.y, e.z); dust(26, tmpV, SURF_DUST.powder); bits(8, tmpV, [0.95, 0.97, 1, 1]); break;
    case 'poof': sfx.poof(1); tmpV.set(e.x, e.y, e.z); dust(16, tmpV, SURF_DUST.powder); bits(5, tmpV, [0.95, 0.97, 1, 1]); break;
    // the volcano island's own
    case 'float': sfx.sink(); if (Wd.floatPose) { Wd.floatPose(e.i, tmpV); bits(5, tmpV, FIRE_BIT); dust(3, tmpV, SURF_DUST.ash); } break;
    case 'wave': sfx.wave(); break;
    case 'surf': padKick = 1; sfx.splash(); for (let i = 0; i < 20; i++) emit(fxSmoke, carWorld.x + rand(-1.6, 1.6), carWorld.y - 0.2, carWorld.z + rand(-1.5, 2.5), rand(-4, 4), rand(2, 6), rand(-3, 3), rand(0.5, 1), SURF_DUST.shallow, 8, 0.5); break;
    case 'zip': if (S.zips[e.i].look === 'wind') { sfx.breeze(); padKick = 1; dust(10, carWorld, SURF_DUST.powder); break; } sfx.zip(); padKick = 0.8; sparks(8, tmpV.copy(carWorld).setY(carWorld.y + 1.4), 0.6); break;
    case 'unzip': if (S.zips[e.i].look === 'wind') sfx.gust(); else sfx.unzip(); break;
    case 'puff': land.event({ type: 'puff', i: e.i }); sfx.cloud(); padKick = Math.max(padKick, 0.7); dust(18, carWorld, SURF_DUST.powder); break;
    case 'dome': if (S.space) { land.event({ type: 'dome', i: e.i }); sfx.hut(); padKick = Math.max(padKick, 0.7); shake = Math.max(shake, 0.1); dust(8, carWorld, SURF_DUST.regolith); break; } { const big = S.domes[e.i] && S.domes[e.i].r > 3; land.event({ type: 'dome', i: e.i }); sfx.boom(big ? 1 : 0.55); sfx.gust(); padKick = Math.max(padKick, big ? 1 : 0.6); shake = Math.max(shake, big ? 0.3 : 0.12); bits(big ? 34 : 16, carWorld, FIRE_BIT); break; }
    case 'vent': sfx.gust(); padKick = Math.max(padKick, 0.5); break;
    case 'blast': { const m = S.movers[e.i], near = clamp(1 - Math.abs(m.d - car.d) / 70, 0, 1); tmpV.set(e.x, e.y, e.z); if (near > 0) { sfx.boom(0.35 + 0.65 * near); shake = Math.max(shake, 0.3 * near * near); } bits(22, tmpV, FIRE_BIT); dust(16, tmpV, SURF_DUST.ash); break; }
    case 'scald': sfx.sizzle(); hurtFlash = Math.max(hurtFlash, 0.5); shake = Math.max(shake, 0.2); bits(16, carWorld, FIRE_BIT); break;
    case 'lava': // into the melt: flames, a gout of sparks, steam
      sfx.sizzle(); sfx.boom(0.6); shake = 0.45; flash = 0.3; for (let i = 0; i < 40; i++) emit(fxBits, carWorld.x + rand(-1, 1), carWorld.y, carWorld.z + rand(-1.6, 1.6), rand(-4, 4), rand(5, 12), rand(-4, 4), rand(0.7, 1.3), FIRE_BIT, 13, 0.24);
      for (let i = 0; i < 26; i++) emit(fxSmoke, carWorld.x + rand(-1.4, 1.4), carWorld.y, carWorld.z + rand(-2, 2), rand(-1.5, 1.5), rand(2, 6), rand(-1.5, 1.5), rand(0.9, 1.7), i % 3 ? [0.22, 0.2, 0.2, 0.7] : STEAM, -1, 0.9); break;
    // the night city's own
    case 'crash': tmpV.set(e.x, e.y, e.z); sfx.crash(); shake = Math.max(shake, Math.min(0.4, 0.1 + e.v * 0.014)); bits(14, tmpV, CITY_BITS.wreck[1]); sparks(10, tmpV, 0.8); break;
    case 'ring': land.event({ type: 'ring', i: e.i }); sfx.ring(); padKick = 1; for (let i = 0; i < 18; i++) { const a = i * 0.35; emit(fxBits, carWorld.x + 2.2 * Math.cos(a), carWorld.y + 1 + 2.2 * Math.sin(a), carWorld.z, rand(-1, 1) + 3 * Math.cos(a), rand(0, 2) + 3 * Math.sin(a), rand(-3, 3), rand(0.4, 0.8), i % 2 ? [1, 0.8, 0.3, 1] : [0.3, 0.9, 1, 1], 4, 0.16); } break;
    case 'loop': land.event({ type: 'loop', i: e.i }); sfx.loop(); padKick = 1; break;
    case 'unloop': sfx.unloop(); padKick = 0.8; shake = Math.max(shake, 0.12); break;
    case 'draft': sfx.draft(); padKick = Math.max(padKick, 0.5); break;
    case 'leaf': sfx.leaf(); break;
    case 'buried': sfx.poof(2.4); flash = 1; shake = 0.6; dust(40, carWorld, SURF_DUST.powder); break;
    case 'splash': { const wy = S.water;
      sfx.splash(); shake = 0.5; flash = 0.25;
      for (let i = 0; i < 46; i++) emit(fxSmoke, carWorld.x + rand(-1.5, 1.5), wy + 0.3, carWorld.z + rand(-2, 2), rand(-3, 3), rand(3, 9), rand(-3, 3), rand(0.7, 1.4), [0.9, 0.96, 1, 0.85], 7, 0.6);
      for (let i = 0; i < 24; i++) emit(fxBits, carWorld.x, wy + 0.5, carWorld.z, rand(-5, 5), rand(5, 11), rand(-5, 5), rand(0.8, 1.3), [0.75, 0.9, 1, 1], 12, 0.2);
      break; }
    case 'fall': falls++; fallen = true; fallT = 1.2; camHold.copy(camPos); sfx.fall(); shake = 0.2; break;
    case 'stop': if (fallT > 0) fallEnd = true; else endRun(); break;
  }
}

// a coin or crate on this stage: worth more every stage (1.1x), more with the Earn branch
const pickCoin = () => Math.floor(coinValue(S.n) * progress.incomeK(S.n) * perks.pickK);
function doLaunch(yaw, pow, just = false) {
  Wd.launch(effLv(), yaw, pow, perks, just); car = syncCar(newCar(), Wd.car, S); fallen = false; fallT = 0; fallEnd = false;
  state = 'fly'; landed = false; runCoins = 0; runPicks = 0; runCp = 0; markD = car.dMax; acc = 0; slow = 0; idleT = 0; steer = null; steerIn = 0; airIn = NO_AIR;
  kitT = 0; sfx.launch(pow); shake = 0.15 * pow; if (perks.jet) sfx.burner();
}
function endRun() {
  lastDist = Math.max(0, Math.floor(car.dMax));
  const distC = Math.floor(lastDist * progress.incomeK(S.n) * perks.distK);
  earned = distC + runCoins + runCp; lastPay = { dist: distC, pick: runCoins, n: runPicks, cp: runCp };
  newBest = !car.cleared && lastDist > D.best; if (newBest) D.best = lastDist;
  D.launches++; if (D.lv.handle > 0) D.steerRuns++; clearedStage = S.n;
  clearBonus = car.cleared ? progress.clearBonusOf(S.n, S.goal) : 0;
  // on to the next stage, its 100 m marks all unpassed: with the same car inside a region, with a new one at the next region
  if (car.cleared) { D.stage = S.n + 1; if (regions.endingDue(D.stage, D.end)) D.won = { ...D.lv }; D.best = 0; D.points += 5; clearOwed = 5; D.cp = []; { const l0 = regions.carAt(D.lv, S.n, D.stage, tree.EMPTY_PERKS, MAX_LV); D.lv = regions.carAt(D.lv, S.n, D.stage, perks, MAX_LV); if (perks.kit) { kitT = 1.9; kitN = Math.max(...PARTS.map(p => D.lv[p.id] - l0[p.id])); } } st = stats(D.lv); }
  D.coins += earned + clearBonus; persist();
  state = 'result'; resultT = 0; sfx.cash(); steer = null; steerIn = 0; airIn = NO_AIR;
}
function afterResult() { if (car.cleared) { state = 'clear'; clearT = 0; burst(120); sfx.goal(); rainCoins(); clearStars(); } else toReady(); }
// the 100 m marks crossed between two checks (prevD < d <= dMax): every one is paid, however far the car went between
function checkMarks(prevD, dMax) { if (S.cps) for (let i = 0; i < S.cps.length; i++) if (prevD < S.cps[i].d && S.cps[i].d <= dMax) passCheckpoint(i); }
// a 100 m mark crossed in this run: coins with the Earn perk every run; a point and a star flying to the counter the first time this stage
function passCheckpoint(i) {
  const inChest = tree.chestCoins(S.goal, progress.incomeK(S.n), perks); runCp += inChest; if (inChest && state === 'fly' && !car.cleared) play.chest(inChest);
  if (D.cp.includes(i)) return;
  D.cp.push(i); D.points++; persist(); // saved the moment it is crossed: a reload neither pays it again nor loses it
  sfx.star();
  const c = S.cps[i], R = S.road; R.point(c.d, 0, S.groundAt(c.d, 0) + 5.2, tmpV); const p = toScreen(tmpV.x, tmpV.y, tmpV.z);
  starFly.push({ x: p.behind ? W / 2 : p.x, y: p.behind ? H * 0.3 : p.y, t: 0, fly: 0.7, n: 1 });
}
// the clear's five points: five stars rise from the flag and fly into the points counter
function clearStars() { const b = L.base; clearOwed = 0; for (let i = 0; i < 5; i++) starFly.push({ x: W / 2 + (i - 2) * b * 0.07, y: H * 0.4 - b * 0.26, t: -0.6 - i * 0.12, fly: 0.75, n: 1, big: true }); }
// the clear bonus as a shower of coins: they burst from under the bonus, then fly into the coin counter (wherever it is now)
function rainCoins() {
  const n = Math.round(clamp(8 + clearBonus / 25, 8, 40)), b = L.base, x0 = W / 2, y0 = H * 0.4 + b * 0.38; coinRain = [];
  for (let i = 0; i < n; i++) coinRain.push({ x: x0 + rand(-b * 0.05, b * 0.05), y: y0, vx: rand(-1, 1) * b * 0.9, vy: -rand(0.6, 1.3) * b * 1.6, t: -i * 0.03, fly: 0.75 + rand(0, 0.25), fx: 0, fy: 0 });
}
function toReady() { play.refresh(D.tree); play.reset(); fallen = false; fallT = 0; fallEnd = false; repairCar(); car = newCar(); Wd.reset(); Wd.placeCar(0, 0, 0, effLv()); state = 'ready'; fade = 1; snapCam = true; runCoins = 0; idleT = 0; resetItems(); if (S.land && land) { land.resetRun(); tod = todOf(S)[0]; } for (const fx of [fxSmoke, fxSpark, fxBits]) fx.list = []; }
function nextStage() {
  if (LOOK === 'B' && packIdsOf(D.stage).some(id => !PACKS[id])) { const want = D.stage; loadPacks(want).then(() => { if (D.stage === want) nextStage(); }); return; } // a new region's packs still coming
  S = getStage(D.stage); st = stats(D.lv); buildStage(); toReady(); setHint(); preloadNextPack(S.n);
}
function setHint() { const i = PARTS.findIndex(p => p.id === S.key); hint = i >= 0 ? { i, t: 0 } : null; }
// where the hint's icon is now: popping at the centre, then easing into its button as laid out this frame
function hintAt() {
  if (!hint || !L) return null;
  const b = L.btns[hint.i], bx = b.x + b.w / 2, by = b.y + b.h / 2, cx = W / 2, cy = H * 0.42, big = L.base * 0.3, small = Math.min(b.w, b.h) * 0.4;
  if (hint.t < HINT_POP) return { x: cx, y: cy, s: big * Math.max(0, easeOutBack(hint.t / HINT_POP)) };
  const u = (hint.t - HINT_POP) / (1 - HINT_POP), e = u * u * (3 - 2 * u);
  return { x: lerp(cx, bx, e), y: lerp(cy, by, e) - Math.sin(u * Math.PI) * L.base * 0.08, s: lerp(big, small, e) };
}
// #stage=N and #lv=N (for a look at later stages and tiers): set them, never saving
function previewFromHash(hash) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, '')), n = parseInt(q.get('stage'), 10), l = parseInt(q.get('lv'), 10);
  if (!(n >= 1) && !(l >= 0)) return false;
  if (n >= 1) D.stage = Math.min(n, 999);
  if (l >= 0) for (const k in D.lv) D.lv[k] = Math.min(l, MAX_LV);
  if (state !== 'load') nextStage();
  return true;
}
function tryUp(i) {
  const p = PARTS[i], l = D.lv[p.id];
  if (l >= MAX_LV) { sfx.no(); btnShake[i] = 0.35; return; }
  const c = cost(p, l); if (D.coins < c) { sfx.no(); btnShake[i] = 0.35; return; }
  D.coins -= c; D.lv[p.id]++; st = stats(D.lv); persist(); btnPop[i] = 1; updCarParts(); showT = 1;
  if (l > 0 && progress.tierOf(l + 1) > progress.tierOf(l)) { // a new material: a bigger spin, a flash in its colour, a chord, sparks
    carPop = 2; spinN = 2; tierFlash = 1; tierCol = TIER_COLS[progress.tierOf(l + 1)]; sfx.tier();
    const c3 = new THREE.Color(tierCol); for (let k = 0; k < 40; k++) emit(fxSpark, carWorld.x + rand(-1, 1), carWorld.y + rand(0.4, 1.4), carWorld.z + rand(-1.5, 1.5), rand(-4, 4), rand(2, 6), rand(-4, 4), rand(0.5, 1), [c3.r, c3.g, c3.b, 1], 6, 1);
  } else { carPop = 1; spinN = 1; sfx.up(); }
}

/* ================= input ================= */
function pt(e) { const r = hud.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
const inR = (p, b, m = 0) => p.x >= b.x - m && p.x <= b.x + b.w + m && p.y >= b.y - m && p.y <= b.y + b.h + m;
hud.addEventListener('pointerdown', e => {
  e.preventDefault(); audioOn(); idleT = 0;
  const p = pt(e); L = layout();
  if (state === 'load') return;
  // (the map, the walk to the next camp and the tree screen draw no mute button: a tap there skips them or belongs to the tree)
  if (state !== 'map' && state !== 'trek' && state !== 'tree' && inR(p, L.snd, 8)) { D.muted = !D.muted; persist(); if (AC) D.muted ? AC.suspend() : AC.resume(); if (!D.muted) sfx.up(); return; }
  if (state === 'tree') { treeTap(p); return; } // nothing on the tree screen reaches the aim
  if (state === 'ready') {
    for (const b of L.btns) if (inR(p, b)) { tryUp(b.i); return; }
    if (inR(p, L.treeBtn, 6)) { openTree(); return; }
    aim = { id: e.pointerId, sx: p.x, sy: p.y, x: p.x, y: p.y, yaw: 0, pow: 0 }; aimT0 = T;
    try { hud.setPointerCapture(e.pointerId); } catch (_) {}
    state = 'aim'; lastTick = -1;
  } else if (state === 'fly') {
    const b = L.boost;
    if (st.boosts > 0 && Math.hypot(p.x - b.x, p.y - b.y) < b.r * 1.25) { nitro(); return; }
    steer = { id: e.pointerId, sx: p.x, x: p.x, y: p.y }; readFinger();
    try { hud.setPointerCapture(e.pointerId); } catch (_) {}
  } else goOn();
});
function goOn() {
  if (state === 'result' && resultT > 0.35) afterResult();
  else if (state === 'clear' && clearT > 0.7) toMap();
  else if (state === 'map' && mapT > 0.15) leaveMap();
  else if (state === 'trek' && trekT > 0.4) endTrek();
  else if (state === 'ending') endingTap();
}
function nitro() { if (Wd.useBoost()) { sfx.nitro(); boostPop = 1; } else sfx.no(); }
// one finger: left and right it steers, in the air as on the ground; up and down it tips the nose in the air, counted from where
// the finger was at take-off (with room for a slide to the side that wanders a little)
const AIR_DEAD = 0.2, dead = v => Math.abs(v) < AIR_DEAD ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - AIR_DEAD) / (1 - AIR_DEAD));
function finger(st, air, r) {
  if (!air) st.ay = undefined; else if (st.ay === undefined) st.ay = st.y;
  return { steer: clamp((st.x - st.sx) / r, -1, 1), pitch: air ? dead((st.ay - st.y) / r) : 0 };
}
// every launch leaves the ground for half a second, just when the finger comes down again to steer: until the car has first come
// down (or is clearly flying, a second on) the finger does not tip it
let landed = false;
const inJump = () => !!car.air && (landed || car.t > 1);
function readFinger() { if (!steer) return readKeys(); const f = finger(steer, inJump(), layout().base * 0.16); steerIn = f.steer; airIn = f; }
hud.addEventListener('pointermove', e => {
  const p = pt(e);
  if (aim && e.pointerId === aim.id) { aim.x = p.x; aim.y = p.y; updAim(); }
  if (steer && e.pointerId === steer.id) { steer.x = p.x; steer.y = p.y; readFinger(); }
});
function endPointer(e, cancel) {
  if (steer && e.pointerId === steer.id) { steer = null; steerIn = 0; airIn = NO_AIR; }
  if (!aim || e.pointerId !== aim.id) return;
  const a = aim; aim = null;
  if (cancel || a.pow < 0.08) { state = 'ready'; car = newCar(); return; }
  release(a.yaw, a.pow);
}
// Just release (tree): while aiming, a ring round the finger fills and empties every JUST_CYCLE s; letting go near its
// peak launches faster. The phase runs on the game clock T from the moment the pull began.
let aimT0 = 0;
const justPhase = () => ((((T - aimT0) / tree.JUST_CYCLE) % 1) + 1) % 1;
function release(yaw, pow) {
  const just = !!perks.just && tree.justHit(justPhase(), perks.just.win);
  doLaunch(yaw, pow, just);
  if (just) { flash = Math.max(flash, 0.35); sparks(22, pouchPos, 1.3); sfx.just(); }
  return just;
}
// on a computer the keys can take over from the mouse on the road (known by where they sit, whatever the layout prints on them)
const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'go' }, held = new Set(); let keysOn = false;
function readKeys() {
  const on = k => { for (const c of held) if (KEYS[c] === k) return 1; return 0; }, any = on('l') + on('r') + on('u') + on('d') > 0;
  if (any || keysOn) { steerIn = on('r') - on('l'); airIn = any && inJump() ? { steer: steerIn, pitch: on('u') - on('d') } : NO_AIR; } keysOn = any;
}
addEventListener('keydown', e => {
  const k = KEYS[e.code]; if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault(); audioOn(); if (e.repeat) return; idleT = 0; if (k !== 'go') { held.add(e.code); return; }
  if (state === 'fly') { if (Wd.car.boosts > 0) nitro(); } else goOn();
});
addEventListener('keyup', e => { held.delete(e.code); });
addEventListener('blur', () => held.clear());
for (const t of ['pointerup', 'touchend', 'click']) document.addEventListener(t, audioOn, true); // a phone lets a page make sound when the finger is lifted, not when it is put down
hud.addEventListener('pointerup', e => endPointer(e, false));
hud.addEventListener('pointercancel', e => endPointer(e, true));
hud.addEventListener('contextmenu', e => e.preventDefault());
function updAim() {
  const dx = aim.x - aim.sx, dy = aim.y - aim.sy, base = layout().base, maxD = clamp(H - aim.sy - 12, base * 0.2, base * 0.42); // (a finger put down low has less way to go: the full pull always fits on the screen)
  const a = progress.aimOf(dx, dy, maxD); aim.pow = a.pow; aim.yaw = a.yaw; // pull right -> car moves right, flies left, like a real slingshot
  const tk = Math.floor(aim.pow * 10); if (tk !== lastTick) { lastTick = tk; if (tk > 0) sfx.tick(aim.pow); }
}

/* ================= the skill tree screen ================= */
// Opened from the ready screen; the game waits behind it. The screen itself (four cards) is treeview.js.
function canAffordSome() { for (const n of tree.NODES) if (tree.canBuy(D.tree, D.points, n.id)) return true; return false; }
function openTree() { state = 'tree'; if (hint) hint.t = 1; treeView.open(); sfx.up(); }
function closeTree() { if (state !== 'tree') return; state = 'ready'; play.leave(D.tree); if (treeWheel) { treeWheel.visible = true; treeWheel = null; } camera.clearViewOffset(); camera.aspect = W / H; camera.fov = baseFov; camera.updateProjectionMatrix(); snapCam = true; }
function treeTap(p) { if (treeView.tap(p) === 'close') closeTree(); }
function buyNode(id) { // what was bought is saved and shows on the slingshot at once
  const r = tree.buy(D.tree, D.points, id); if (!r) return false;
  D.tree = r.tree; D.points = r.points; syncPoints(); perks = tree.perksOf(D.tree); persist(); buildSling(); play.refresh(D.tree); return true;
}
// a slingshot: two arms in a Y, the band across (k: how far up the launch branch the drawing is)
function slingIcon(x, y, s, col = '#9a5a2a') {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 40, s / 40); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#26314a'; ctx.lineWidth = 13; ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(0, 6); ctx.lineTo(-18, -24); ctx.moveTo(0, 6); ctx.lineTo(18, -24); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 8; ctx.stroke();
  ctx.strokeStyle = '#2a1414'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(-18, -22); ctx.quadraticCurveTo(0, -2, 18, -22); ctx.stroke();
  ctx.restore();
}
function chevrons(x, y, s, n) { ctx.save(); ctx.strokeStyle = '#3ccf5a'; ctx.lineWidth = s * 0.12; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = 0; i < n; i++) { const yy = y - i * s * 0.28; ctx.beginPath(); ctx.moveTo(x - s * 0.18, yy + s * 0.1); ctx.lineTo(x, yy - s * 0.08); ctx.lineTo(x + s * 0.18, yy + s * 0.1); ctx.stroke(); }
  ctx.restore(); }
function arrowRight(x, y, s, col = '#3ccf5a') { ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = '#26314a'; ctx.lineWidth = s * 0.06; ctx.translate(x, y);
  poly([-s * 0.4, -s * 0.1, s * 0.05, -s * 0.1, s * 0.05, -s * 0.25, s * 0.4, 0, s * 0.05, s * 0.25, s * 0.05, s * 0.1, -s * 0.4, s * 0.1]); ctx.fill(); ctx.stroke(); ctx.restore(); }
function nodeIcon(id, x, y, s) {
  const u = s / 40;
  switch (id) {
    case 'rubber1': slingIcon(x - 4 * u, y + 2 * u, s * 0.85); chevrons(x + 22 * u, y - 4 * u, s * 0.6, 1); break;
    case 'rubber2': slingIcon(x - 4 * u, y + 2 * u, s * 0.85, '#6a6f78'); chevrons(x + 22 * u, y - 2 * u, s * 0.6, 2); break;
    case 'just': ctx.save(); ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(x, y, 22 * u, 0, Math.PI * 2); ctx.lineWidth = 7 * u; ctx.strokeStyle = 'rgba(38,49,74,.35)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 22 * u, -Math.PI / 2, Math.PI * 1.2); ctx.strokeStyle = '#26314a'; ctx.lineWidth = 6 * u; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 22 * u, Math.PI * 1.2, Math.PI * 1.5); ctx.strokeStyle = '#ffb800'; ctx.lineWidth = 9 * u; ctx.stroke(); ctx.restore();
      star(x, y, 11 * u, '#ffd23f', 0); break;
    case 'dist': coinIcon(x - 9 * u, y, 15 * u); arrowRight(x + 14 * u, y + 2 * u, s * 0.7); break;
    case 'pick': coinIcon(x, y + 3 * u, 17 * u); star(x + 17 * u, y - 16 * u, 7 * u, '#fff', 0); star(x - 19 * u, y - 10 * u, 5 * u, '#fff', 0); break;
    case 'discount': ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5); ctx.scale(u, u); ctx.fillStyle = '#ffcc22'; ctx.strokeStyle = '#26314a'; ctx.lineWidth = 3.5;
      poly([-24, -11, 12, -11, 24, 0, 12, 11, -24, 11]); ctx.fill(); ctx.stroke(); circ(12, 0, 3.5); ctx.fillStyle = '#26314a'; ctx.fill(); ctx.restore();
      ctx.save(); ctx.translate(x + 15 * u, y + 15 * u); ctx.rotate(Math.PI / 2); arrowRight(0, 0, s * 0.45, '#ff5a4a'); ctx.restore(); break;
    case 'tough1': case 'tough2': ctx.save(); ctx.translate(x, y); ctx.scale(u, u); ctx.fillStyle = '#4da3ff'; ctx.strokeStyle = '#26314a'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(20, -16); ctx.quadraticCurveTo(20, 12, 0, 25); ctx.quadraticCurveTo(-20, 12, -20, -16); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(13, -12); ctx.quadraticCurveTo(12, 6, 0, 16); ctx.closePath(); ctx.fill(); ctx.restore(); break;
    case 'xboost': partIcon('nitro', x - 6 * u, y, s * 0.8); txt('+1', x + 16 * u, y - 12 * u, Math.max(11, 16 * u), '#fff', 'center', '#26314a'); break;
    default: gadgetIcon(ctx, id, x, y, s);
  }
}
function drawTreeBtn() {
  const tb = L.treeBtn, k = canAffordSome(), sc = k ? 1 + 0.07 * Math.sin(T * 6) : 1, cx = tb.x + tb.w / 2, cy = tb.y + tb.h / 2;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(sc, sc);
  if (k) { circ(0, 0, tb.w * 0.72); ctx.fillStyle = `rgba(255,210,63,${0.25 + 0.15 * Math.sin(T * 6)})`; ctx.fill(); }
  rr(-tb.w / 2, -tb.h / 2, tb.w, tb.h, tb.w * 0.28); ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = k ? '#ffd23f' : 'rgba(255,255,255,.5)'; ctx.stroke();
  nodeIcon('wing', -tb.w * 0.04, tb.h * 0.06, tb.w * 0.66); star(tb.w * 0.27, -tb.h * 0.25, tb.w * 0.17, '#ffd23f', 0);
  ctx.restore();
}
/* ================= aim arrow (on the road) ================= */
const arrowShape = new THREE.Shape([[-0.25, 0], [0.25, 0], [0.25, -0.72], [0.55, -0.72], [0, -1], [-0.55, -0.72], [-0.25, -0.72]].map(([x, y]) => new THREE.Vector2(x, y)));
const arrowGeo = new THREE.ShapeGeometry(arrowShape).rotateX(Math.PI / 2);
const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
const arrow = new THREE.Mesh(arrowGeo, arrowMat); arrow.visible = false; scene.add(arrow);
function updArrow() {
  if (state !== 'aim' || !aim || aim.pow < 0.03) { arrow.visible = false; return; }
  arrow.visible = true;
  const f = tmpV.set(-Math.sin(aim.yaw), 0, -Math.cos(aim.yaw));
  arrow.position.set(car.x, 0.05, -car.d).addScaledVector(f, CAR_HALF_L + 0.4);
  arrow.rotation.set(0, aim.yaw, 0); arrow.scale.set(1.6 + aim.pow, 1, 3 + aim.pow * 12);
  arrowMat.color.setRGB(1, Math.max(0, lerp(0.85, 0.2, aim.pow)), lerp(0.25, 0.15, aim.pow));
}

/* ================= the air rushing past ================= */
// thin glints in the air that go by the eye at just the car's speed, over it and to both sides (never low in the middle, where the car
// and what is coming are), drawn as long as that speed smears them. None below 58 km/h
const AIR_N = 54, AIR_L = 34, airGeo = new THREE.OctahedronGeometry(1), airM = new THREE.InstancedMesh(airGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }), AIR_N); airM.frustumCulled = false; airM.visible = false; airM.name = 'air'; scene.add(airM);
const airAt = Array.from({ length: AIR_N }, (_, i) => { const a = -0.35 + (i * 0.754878 % 1) * (Math.PI + 0.7), w = 1.5 + 4 * (i * 0.569840 % 1); return [(i * 0.618034 % 1) * AIR_L, Math.cos(a) * w, Math.sin(a) * w]; });
let airK = 0, airS = 0; const airF = new THREE.Vector3(0, 0, -1), airR = new THREE.Vector3(), airO = new THREE.Object3D();
function updRush(dt) {
  const on = state === 'fly' && !!S.land && !fallen && Wd && Wd.chassis && Wd.car.loop < 0 && Wd.car.zip < 0, v = on ? car.s : 0; airK = lerp(airK, clamp((v - 16) / 26, 0, 1), damp(on ? 6 : 12, dt)); if (airK < 0.01) airK = 0;
  sfx.air(on ? rushOf(v) * (S.space ? 0.4 : 1) : 0); airM.visible = airK > 0; if (!airM.visible) return;
  if (on) { const l = Wd.chassis.linvel(); tmpV.set(l.x, l.y * 0.5, l.z); if (tmpV.lengthSq() > 9) airF.lerp(tmpV.normalize(), damp(6, dt)).normalize(); } airS = (airS + car.s * dt) % AIR_L; airR.set(-airF.z, 0, airF.x).normalize();
  airM.material.opacity = 0.5 * airK; airM.material.color.set(regions.stageInfo(S.n).region.land === 'snow' ? 0x7fa9d6 : 0xffffff); const len = Math.max(0.6, v * 0.065), px = Math.tan(camera.fov * Math.PI / 360) * 2 / H;
  airAt.forEach(([u, x, h], i) => { const z = (u - airS + AIR_L) % AIR_L, w = Math.max(0.004, px * z); // (about 2 dots thick at its middle, near or far)
    airO.position.copy(camPos).addScaledVector(airF, z).addScaledVector(airR, x); airO.position.y += h; airO.lookAt(tmpV.copy(airO.position).add(airF)); airO.scale.set(w, w, len / 2); airO.updateMatrix(); airM.setMatrixAt(i, airO.matrix); }); airM.instanceMatrix.needsUpdate = true;
}

/* ================= camera ================= */
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camT = new THREE.Vector3(), lookT = new THREE.Vector3();
// on the open land the camera hangs behind the way the car is going, not along the road
let goA = 0, goD = 0, goX = 0;
// Speed is felt: the faster the car, the wider the lens, and the camera closes in just so far that the car keeps its size while
// the land rushes by. camV: the car's speed, smoothed; the camera runs that much ahead of its own lag (it used to fall back the faster the car was)
let camV = 0; const rushOf = v => clamp((v - 8) / 34, 0, 1), lensK = () => Math.tan(baseFov * Math.PI / 360) / Math.tan(Math.max(baseFov, camera.fov) * Math.PI / 360), leadOf = () => Math.max(0, camV / 9 - 0.9);
// round a small planet: from behind out to its sunny side, where the whole way round is seen (come: 0..1, go: 1..0 as the car comes up again behind it)
const plA = new THREE.Vector3(), plB = new THREE.Vector3(); let plLast = null;
function planetCam(q, come, go, on, round = false) {
  const R = S.road, w = come * go, a = w * Math.PI / 2, top = R.H(q.d) + q.top, mid = top - q.r, D = Math.max(q.r + 15, 10 / (Math.tan(camera.fov * Math.PI / 360) * Math.min(1, W / H))), cd = round ? Math.min(car.d, q.d) : car.d, back = q.d - cd + (CAR_HALF_L + camD - 1.2) * lensK();
  R.point(q.d, q.x + 1, 0, plA).sub(R.point(q.d, q.x, 0, plB)); const s = plA.dot(sunDir) < 0 ? -1 : 1, r = lerp(back, D, w), y = round ? top + camUp() : camT.y;
  R.point(q.d, q.x, mid, plA); plB.copy(carWorld).sub(plA).multiplyScalar(0.35 * w); R.point(q.d - Math.cos(a) * r, lerp(car.x, q.x, w) + s * Math.sin(a) * r, lerp(y, mid, smooth01((w - 0.3) / 0.7)), camT).add(plB);
  if (round) R.point(cd + 6, q.x, top, lookT); lookT.lerp(plA.lerp(carWorld, 0.55 + 0.3 * (1 - w)), round ? Math.max(w, on, smooth01(w / 0.5)) : smooth01(w / 0.5));
}
function landCam(dt) {
  if (Wd.car.loop >= 0 && S.loops[Wd.car.loop].out) { const u = Wd.car.loopU || 0; planetCam(S.loops[Wd.car.loop], 0.5 + 0.5 * smooth01(u / 0.16), 0.5 + 0.5 * smooth01((1 - u) / 0.3), smooth01(u / 0.06), true); plLast = S.loops[Wd.car.loop]; goD = car.d; goX = car.x; return; }
  if (Wd.car.loop >= 0) { const q = S.loops[Wd.car.loop], s = q.x > 0 ? -1 : 1, y = S.groundAt(q.d, q.x), tall = W < H ? 1 : 0; S.road.point(q.d - q.r - 9 - 4 * tall, (q.x + q.x1) / 2 + s * 4.4, y + q.r * 0.75, camT); lookT.copy(carWorld).lerp(S.road.point(q.d, (q.x + q.x1) / 2, y + q.r, tmpV), 0.6); goD = car.d; goX = car.x; return; } // (outside the loop, watching the car go round)
  const R = S.road, vd = (car.d - goD) / Math.max(dt, 1e-3), vx = (car.x - goX) / Math.max(dt, 1e-3); goD = car.d; goX = car.x;
  if (car.t < 0.1) plLast = null;
  if (snapCam || car.t < 0.05) goA = car.r || 0; else if (Math.hypot(vd, vx) > 2.5 && vd > -1) { const w = clamp(Math.atan2(vx, Math.max(vd, 0.01)), -1.1, 1.1); goA += (w - goA) * damp(3.2, dt); }
  camV = snapCam ? car.s : lerp(camV, car.s, damp(5, dt)); const z = lensK(), lead = leadOf(), back = (CAR_HALF_L + camD - 1.2) * z - lead, dc = car.d - back * Math.cos(goA), xc = car.x - back * Math.sin(goA), g = S.groundAt, gc = Math.max(g(dc, xc), g(dc + 2, xc), g(dc - 1.5, xc)), above = Math.min(12, Math.max(0, car.h - g(car.d, car.x)));
  R.point(dc, xc, Math.max(gc + rampTop(S, dc, xc), car.h - 2) + lerp(waitUp(), camUp(), smooth01(car.t / 1.4)) * Math.pow(z, 0.8) + above * 0.35, camT); // (from the low waiting view up to where the obstacles ahead are easy to see)
  const ah = lookAhead() + lead, la = car.d + ah * Math.cos(goA), lx = car.x + ah * Math.sin(goA); R.point(la, lx, car.h + 0.5 + (R.HS(la) - R.HS(car.d)) * 0.6, lookT);
  if (S.loops) for (const q of S.loops) if (q.out && car.d > q.d - q.r - 22 && car.d < q.d && Math.abs(car.x - q.x) < q.r * 0.6) planetCam(q, 0.5 * smooth01((car.d - q.d + q.r + 22) / (q.r + 20)), 1, 0); else if (q === plLast && car.d >= q.d && car.d < q.d + 24) planetCam(q, 0.5 * smooth01(1 - (car.d - q.d) / 24), 1, 0); // (it begins to go round while the car is still on its way there)
}
// arriving is the next start: once round the place, over the land just crossed and on to the next one, while the camp goes up
const TREK_DUR = 4.2; let trekT = 0, pumpT = 0; const trekP = new THREE.Vector3(), trekL = new THREE.Vector3();
function startTrek() { // the camera's place now, kept across the change of stage (the land is the same: only its frame turns)
  const a = land.root.worldToLocal(camPos.clone()), b = land.root.worldToLocal(camLook.clone());
  nextStage(); trekP.copy(land.root.localToWorld(a)); trekL.copy(land.root.localToWorld(b)); state = 'trek'; trekT = 0; fade = 0; hint = null; camp.scale.setScalar(1e-3); camPos.copy(trekP); camLook.copy(trekL); snapCam = false; land.showGoal(S.stretch, 1);
}
function endTrek() { if (state !== 'trek') return; state = 'ready'; camp.scale.setScalar(1); land.showGoal(S.stretch); tod = todOf(S)[0]; snapCam = true; setHint(); } // (a tap can end it early: the old goal line goes too)
function trekCam(dt) {
  trekT += dt; const u = Math.min(1, trekT / TREK_DUR), e = u * u * (3 - 2 * u), a = e * Math.PI * 2, lift = Math.sin(Math.PI * Math.min(1, u)) ** 0.8 || 0;
  const r = REAR_Z + camD - 1.2 + 21 * lift, c = Math.min(1, u * 3.2), c2 = c * c * (3 - 2 * c); // a circle round the camp, wide and high in the middle
  tmpV.set(-Math.sin(a) * r, waitUp() + 11 * lift, Math.cos(a) * r); camPos.copy(trekP).lerp(tmpV, c2);
  waitLook(tmpV); const la = -tmpV.z; tmpV.set(Math.sin(a) * la, tmpV.y + 1.5 * lift, -Math.cos(a) * la); camLook.copy(trekL).lerp(tmpV, c2);
  tod = lerp((land.TOD || TOD)[S.stretch - 1][1], todOf(S)[0], clamp((u - 0.1) / 0.6, 0, 1)); const k = clamp((u - 0.5) / 0.3, 0, 1); camp.scale.setScalar(Math.max(1e-3, easeOutBack(k))); land.showGoal(S.stretch, 1 - clamp((u - 0.25) / 0.2, 0, 1));
  camera.position.copy(camPos); camera.lookAt(camLook); if (Math.abs(camera.fov - baseFov) > 0.01) { camera.fov = baseFov; camera.updateProjectionMatrix(); }
  sunLight.target.position.set(0, 0, 0); sunLight.position.copy(sunDir).multiplyScalar(90); if (u >= 1) endTrek();
}
// the journey's end (ending.js has the scene and the clock): after the last stage's clear the car leaps onto the rocket and they fly
// round a little world with all the lands on it; the last picture stays until a tap, then on over the map
// endBuild: the ending in the making, a piece a frame while the clear is shown, so that nothing stands still when it starts
let ending = null, endBuild = null, endBuilt = 0, endMaker = makeEnding;
function buildEnding(all = false) {
  if (!endBuild) { endBuild = { it: null, out: null, bad: false, warm: false }; endBuilt = 0; }
  const b = endBuild;
  try {
    if (!b.it) b.it = endMaker({ cars, env: scene.environment, winLv: D.won, gadgets: levelsOf(D.tree) });
    while (!b.out && !b.bad) { const q = b.it.next(); endBuilt++; if (q.done) { b.out = q.value; if (!b.out) b.bad = true; } if (!all) return; }
    if (b.out && !b.warm) b.warm = b.out.warm(renderer);
  } catch (e) { console.error(e); b.bad = true; }
}
function startEnding(hold = false) { // hold: it waits for a tap (when the page opens with it)
  buildEnding(true); const made = endBuild; endBuild = null; if (made.bad) { passEnding(); return; } // (an ending that cannot be made is passed over: the way on must never depend on it)
  let board = null;
  if (state === 'clear' && land && land.lift && land.finale(S.stretch)) { // on the last stage's own land
    repairCar(); if (D.won) carModel.setLevel(D.won); confetti = []; coinRain = []; const stand = land.root.localToWorld(land.finale(S.stretch).clone());
    board = { scene, stand, rocket: land.rocket, lift: land.lift, pos: carGroup.position.clone(), quat: carGroup.quaternion.clone(), cam: camPos.clone(), look: camLook.clone(), get tall() { return W < H; },
      floor: p => { const q = phys.locate(S.road, p.x, p.z, S.goal + 40); return S.groundAt(q.d, q.x); } };
    carGroup.visible = false;
  }
  hint = null; aim = null; steer = null; sfx.air(0); for (const fx of [fxSmoke, fxSpark, fxBits]) fx.list = []; updFx(fxSmoke, 0, true); updFx(fxSpark, 0, false); updFx(fxBits, 0, false);
  state = 'ending'; endT0 = T; ending = made.out; endWarm = made.warm; ending.start(board, hold); updEnding(0);
}
let endT0 = 0, endWarm = false;
const endingReady = () => !!ending && ending.shot === 'last' && ending.t > ending.T.back + (ending.skipped ? 0.8 : 1.2); // the button on is there
function endingTap() {
  if (ending.hold) { ending.go(); endT0 = T; sfx.up(); } else if (endingReady()) leaveEnding();
  else if (ending.shot === 'last' ? ending.t < ending.T.back : T - endT0 > 1) { ending.skip(); ending.skipped = true; }
}
function leaveEnding() { if (state !== 'ending') return; try { ending.dispose(); } catch (e) { console.error(e); } passEnding(); }
function passEnding() { // counted as seen, and on over the map
  D.end = regions.stageInfo(D.stage).lap; persist(); ending = null; carGroup.visible = true; confetti = [];
  state = 'map'; mapT = 0; mapLeaving = false; showMap(regions.BUILT, D.stage);
}
function updEnding(dt) {
  const e = ending; e.cam.aspect = W / H; try { e.update(dt); if (!endWarm && e.shot === 'board') endWarm = e.warm(renderer); } catch (x) { console.error(x); leaveEnding(); return; }
  for (const b of e.beats.splice(0)) endBeat(b);
  if (e.shot === 'board') { // the land goes on: its rocket, smoke and light
    camPos.copy(e.camPos); camLook.copy(e.camLook); camera.position.copy(camPos); if (e.shake) camera.position.add(tmpV.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(e.shake)); camera.lookAt(camLook); if (camera.fov !== baseFov) { camera.fov = lerp(camera.fov, baseFov, damp(3, dt)); camera.updateProjectionMatrix(); }
    land.setTime(tod, sunLight, sunDir, scene.fog, hemi); sunLight.target.position.copy(e.rover.group.position); sunLight.position.copy(sunLight.target.position).addScaledVector(sunDir, 90);
    land.update(dt, camera.position, S.goal + landOf(S).data.AT[S.stretch], false, true, 0, Wd); updFx(fxSmoke, dt, true); updFx(fxSpark, dt, false); updFx(fxBits, dt, false);
  }
  for (const c of confetti) { c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= 0.99; c.r += c.vr * dt; c.life -= dt; } confetti = confetti.filter(c => c.life > 0 && c.y < H + 40);
}
function endBeat(b) {
  const at = ending.rover.group.position, puff = (n, c, v) => { for (let i = 0; i < n; i++) emit(fxSpark, at.x + rand(-1.2, 1.2), at.y + rand(0, 1.4), at.z + rand(-1.2, 1.2), rand(-v, v), rand(1, v * 1.4), rand(-v, v), rand(0.4, 0.9), c, 7, 1); };
  switch (b.type) {
    case 'mend': sfx.wheel(); sfx.wheel(); puff(40, [1, 0.85, 0.4, 1], 4); break;
    case 'leap': sfx.spring(); sfx.burner(); dust(16, at, [0.8, 0.8, 0.85, 0.5]); break;
    case 'clamp': sfx.clang(); sfx.slam(); puff(46, [1, 0.75, 0.3, 1], 5); break;
    case 'lamp': beep(b.i < 2 ? 440 : 880, b.i < 2 ? 440 : 880, b.i < 2 ? 0.28 : 0.7, 'square', 0.07); break;
    case 'fire': sfx.burner(); break;
    case 'roar': noise(1.0, 0.42 - b.i * 0.05, 150 + b.i * 30); noise(1.0, 0.2 - b.i * 0.025, 900 + 200 * b.i, 0.2); beep(38 * 1.21 ** b.i, 38 * 1.21 ** (b.i + 1), 0.8, 'sawtooth', 0.09); break;
    case 'fit': beep(500 + 70 * b.i, 760 + 90 * b.i, 0.09, 'triangle', 0.07); break;
    case 'hop': sfx.boing(); beep(1568, 2093, 0.25, 'triangle', 0.06, 0.1); break;
    case 'note': beep(b.f, b.f, b.d, b.w, b.v, b.at || 0); break;
    case 'chord': [523, 659, 784, 1046, 1318].forEach((f, i) => beep(f, f, 1.4, 'triangle', 0.08, i * 0.05)); break;
    case 'party': sfx.goal(); burst(140); break;
  }
}
// 2D over the ending: three lamps before the start, the white of the smoke, and in the last picture a star for all 25 stages, the launches it took, the button on
function drawEnding() {
  const e = ending, b = L.base, wide = W > H;
  if (e.shot === 'board' && e.t > e.T.seat && e.t < e.T.fire + 0.9) {
    const k = easeOutBack(clamp((e.t - e.T.seat) * 3, 0, 1)) * clamp((e.T.fire + 0.9 - e.t) * 4, 0, 1), r = b * 0.055, x = wide ? W * 0.5 + H * 0.52 : W / 2, y = wide ? H * 0.3 : L.top + b * 0.12; ctx.save(); ctx.translate(x, y); ctx.scale(k, k); rr(-r * 4.1, -r * 1.5, r * 8.2, r * 3, r * 1.5); ctx.fillStyle = '#1d212b'; ctx.fill(); ctx.lineWidth = r * 0.22; ctx.strokeStyle = '#8d96a5'; ctx.stroke();
    ['#ff3b30', '#ffb52e', '#3ddc5a'].forEach((c, i) => { const on = e.lamps > i; if (on) { circ((i - 1) * r * 2.5, 0, r * 1.35); ctx.fillStyle = c + '55'; ctx.fill(); } circ((i - 1) * r * 2.5, 0, r); ctx.fillStyle = on ? c : '#3a4150'; ctx.fill(); }); ctx.restore();
  }
  if (e.veil > 0) { ctx.fillStyle = `rgba(255,255,255,${e.veil})`; ctx.fillRect(0, 0, W, H); }
  if (e.shot === 'last') {
    const t = e.t - e.T.back * 0.75, k = easeOutBack(t * 1.6), x = wide ? W * 0.21 : W / 2, y = wide ? H * 0.31 : L.top + b * 0.34, r = b * (wide ? 0.145 : 0.17);
    if (k > 0) { ctx.save(); ctx.translate(x, y); ctx.scale(k, k); // the star; round it a golden flag for every stage
      const gl = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.9); gl.addColorStop(0, 'rgba(255,214,90,.55)'); gl.addColorStop(1, 'rgba(255,214,90,0)'); ctx.fillStyle = gl; circ(0, 0, r * 1.9); ctx.fill(); star(0, 0, r * 1.12, '#ffd23f', 0); flagIcon(-r * 0.06, r * 0.1, r * 0.52);
      const n = regions.BUILT; for (let i = 0; i < n; i++) { const q = clamp(t * 14 - 4 - i, 0, 1), a = -Math.PI / 2 + i / n * Math.PI * 2, d = r * 1.52; if (q <= 0) continue; circ(Math.cos(a) * d, Math.sin(a) * d, r * 0.085 * easeOutBack(q)); ctx.fillStyle = i % 5 ? '#ffd23f' : '#fff4c4'; ctx.fill(); ctx.lineWidth = r * 0.03; ctx.strokeStyle = 'rgba(20,25,45,.6)'; ctx.stroke(); }
      ctx.restore(); }
    const k2 = easeOutBack(t * 1.6 - 2.6); // how many launches it took
    if (k2 > 0) { const fs = b * 0.1, s = fmt(D.launches), yy = y + r * (wide ? 2.05 : 2.15); ctx.save(); ctx.translate(x, yy); ctx.scale(k2, k2); ctx.font = `900 ${fs}px ${FONT}`; const tw = ctx.measureText(s).width; slingIcon(-tw / 2 - fs * 0.35, 0, fs * 1.1); txt(s, -tw / 2 + fs * 0.4, 1, fs, '#fff', 'left'); ctx.restore(); }
    if (endingReady()) goButton(x, wide ? H * 0.85 : H - Math.max(b * 0.15, H * 0.07));
  }
  if (e.hold) goButton(W / 2, wide ? H * 0.85 : H - Math.max(b * 0.24, H * 0.13), 1.3);
  drawConfetti(); drawSnd();
}
function goButton(bx, by, k = 1) {
  const R2 = L.base * 0.075 * k, p = 1 + 0.06 * Math.sin(T * 5); circ(bx, by, R2 * (1.35 + 0.12 * Math.sin(T * 5))); ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fill(); circ(bx, by, R2 * p); ctx.fillStyle = '#2fbf5a'; ctx.fill(); ctx.lineWidth = R2 * 0.12; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.fillStyle = '#fff'; const u = R2 * p * 0.46; poly([bx - u * 0.7, by - u, bx + u * 1.05, by, bx - u * 0.7, by + u]); ctx.fill();
}
// the skill tree: the car itself, seen from the front in the part of the screen the tree leaves free, from the side the gadget
// looked at is on
const RIGHT_X = new THREE.Vector3(1, 0, 0), AHEAD_Z = new THREE.Vector3(0, 0, -1), SEE = { jet: 1.45, spare: 1.9, spring: 1.2, wave: 0.95, kit: 0.4, magnet: 0.35, chest: 0.5, wing: 0.42, blade: 0.6 };
const NO_V = { x: 0, y: 0, z: 0 }; let treeA = 0.6, treeWheel = null; // treeWheel: the wheel the act of the spare wheels has off the car just now
function treeCam(dt) {
  const V = treeView.layout().view, f = 30, tan = Math.tan(f * Math.PI / 360), dist = Math.max(4.3, 7.7 * V.h / V.w) / (2 * tan), a0 = (SEE[play.act] ?? 0.7) + 0.16 * Math.sin(T * 0.6); treeA += (a0 - treeA) * damp(3.5, dt); const el = 0.27, r = dist * Math.cos(el);
  camPos.set(carWorld.x + Math.sin(treeA) * r, carWorld.y + 0.9 + dist * Math.sin(el), carWorld.z - Math.cos(treeA) * r); camPos.y = Math.max(camPos.y, S.groundAt(-camPos.z, camPos.x) + 1.2); camLook.set(carWorld.x, carWorld.y + 0.95, carWorld.z);
  camera.position.copy(camPos); camera.lookAt(camLook); camera.fov = f; camera.aspect = V.w / V.h; camera.setViewOffset(V.w, V.h, -V.x, -V.y, W, H); // (the lens belongs to that part of the screen)
  camera.updateProjectionMatrix();
  sunLight.target.position.copy(carWorld); sunLight.position.copy(carWorld).addScaledVector(sunDir, 90);
}
const waitLook = v => S.land && W > H ? v.set(0, 0.25, -6.3) : v.set(0, 0.4, -11);
function updCam(dt) {
  if (state === 'trek') { trekCam(dt); return; }
  if (state === 'tree') { treeCam(dt); return; }
  let fov = baseFov, k = damp(6, dt);
  if (state === 'ready' || state === 'aim' || state === 'load' || state === 'tree') {
    const pull = state === 'aim' && aim ? aim.pow : 0, side = pull ? car.x : 0, wide = clamp((W / H - 0.5) * 2, 0, 1); // (the view goes along with the pull and back, so that the car stays whole: further back where the screen is low)
    camT.set(side * 0.45, waitUp() + pull * 0.4 + Math.abs(side) * 0.1, REAR_Z + camD - 1.2 + pull * (1.8 + 2.6 * wide) + Math.abs(side) * (0.7 - 0.3 * wide)); waitLook(lookT); lookT.x += side * 0.35;
  } else if (S.land) { landCam(dt); fov = baseFov + 1 + 24 * rushOf(car.s) + (car.nitroT > 0 ? 6 : 0) + padKick * 6; k = damp(9, dt);
    const f = car.cleared && land && land.finale && land.finale(S.stretch); // the journey's end is watched: the view turns from the car to what goes up
    if (f) { const w = smooth01((cheerT - 0.6) / 2.4); land.root.localToWorld(tmpV.copy(f)); tmpV.y = Math.min(tmpV.y + 9, carWorld.y + 60); lookT.lerp(tmpV, (W > H ? 0.14 : 0.62) * w); camT.y += 1.5 * w; k = damp(lerp(9, 3.5, w), dt); }
  } else {
    // follow along the road from behind; look a little ahead and down the slope
    const R = S.road, back = CAR_HALF_L + camD - 1.2, dc = car.d - back, above = Math.max(0, car.h - S.groundAt(car.d, car.x));
    const gc = Math.max(R.HS(dc), S.groundAt(dc, car.x * 0.7)); // never under a crest behind the car
    R.point(dc, car.x * 0.7, Math.max(gc + rampTop(S, dc, car.x * 0.7), car.h - 2) + camH + above * 0.35, camT);
    const la = car.d + 10; R.point(la, car.x * 0.85, car.h + 0.5 + (R.HS(la) - R.HS(car.d)) * 0.6, lookT);
    fov = baseFov + Math.min(12, car.s * 0.18) + (car.nitroT > 0 ? 7 : 0) + padKick * 6;
    k = damp(9, dt);
  }
  if (fallen && (state === 'fly' || state === 'result')) { camT.copy(camHold); lookT.copy(carWorld); k = damp(4, dt); }
  if (snapCam) k = 1;
  camPos.lerp(camT, k); camLook.lerp(lookT, k);
  camera.position.copy(camPos);
  if (shake > 0) camera.position.add(tmpV.set(rand(-1, 1), rand(-1, 1), 0).multiplyScalar(shake));
  camera.lookAt(camLook);
  const nf = lerp(camera.fov, fov, damp(4, dt)); if (Math.abs(nf - camera.fov) > 0.01 || snapCam) { camera.fov = snapCam ? fov : nf; camera.updateProjectionMatrix(); }
  snapCam = false; updRush(dt);
  sunLight.target.position.set(carWorld.x, carWorld.y, carWorld.z);
  sunLight.position.copy(sunLight.target.position).addScaledVector(sunDir, 90);
}

/* ================= update ================= */
function update(dt) {
  T += dt; L = layout();
  if (state === 'ending') { updEnding(dt); return; }
  if (state === 'aim' && aim) { car.r = aim.yaw; car.x = Math.sin(aim.yaw) * aim.pow * PULL; car.d = -Math.cos(aim.yaw) * aim.pow * PULL; Wd.placeCar(car.x, car.d, car.r, effLv()); car.h = Wd.car.pos.y; }
  else if (state === 'ready' || state === 'tree' || state === 'trek') { car.x = 0; car.d = 0; car.r = 0; Wd.placeCar(0, 0, 0, effLv()); car.h = Wd.car.pos.y; }
  if (state === 'fly' || state === 'result') { // physics keeps running on the result screen: the car settles, crates land
    let ts = 1; if (slow > 0) { slow -= dt; ts = 0.3; }
    acc += dt * ts; let n = 0;
    while (acc >= phys.STEP && n < 8) { readFinger(); Wd.step(state === 'fly' ? { steer: steerIn, pitch: airIn.pitch } : { steer: 0 }); acc -= phys.STEP; n++; for (const e of Wd.events.splice(0)) onEvent(e); syncCar(car, Wd.car, S); }
    if (n >= 8) acc = 0; // a long stall: drop the backlog rather than fast-forward
    // the drawn wheels: locked while the car brakes to a stop, spinning faster than the car moves on a loose rise, and
    // turning slower the bigger they are
    const spinK = Wd.car.spin > 0.2 ? Wd.car.spin : 0;
    if (!Wd.car.braking && (Wd.car.wheels.some(w => w.contact) || car.air)) car.wheel += car.s * dt * ts * (1 + 2 * spinK) / (carShape.wheels[0].r * Wd.wheelK);
  }
  if (state === 'fly') { checkMarks(markD, car.dMax); markD = Math.max(markD, car.dMax); }
  if (fallT > 0) { fallT -= dt; if (fallT <= 0 && fallEnd) { fallEnd = false; endRun(); } }
  if (state === 'result') { resultT += dt; if (resultT > (car.cleared ? 1.1 : 1.8)) afterResult(); }
  if (hint && hint.t < 1) hint.t = Math.min(1, hint.t + dt / HINT_DUR);
  if (starFly.length) { for (const f of starFly) { f.t += dt; if (f.t >= f.fly && !f.done) { f.done = true; ptsPop = 1; } } starFly = starFly.filter(f => !f.done); }
  syncPoints(); ptsPop = Math.max(0, ptsPop - dt * 4);
  for (const c of coinRain) { c.t += dt; if (c.t > 0 && c.t < c.fly) { c.x += c.vx * dt; c.vy += L.base * 3.2 * dt; c.y += c.vy * dt; c.fx = c.x; c.fy = c.y; } }
  coinRain = coinRain.filter(c => c.t < c.fly + 0.45);
  tierFlash = Math.max(0, tierFlash - dt * 1.4);
  if ((state === 'result' || state === 'clear') && car.cleared && regions.endingDue(D.stage, D.end)) buildEnding();
  if (state === 'clear') { clearT += dt; if (clearT > 5) toMap(); }
  if (state === 'map') { mapT += dt; updMap(dt); if (mapT >= MAP_DUR) leaveMap(); }
  cheerT = car.cleared && (state === 'fly' || state === 'result' || state === 'clear') ? cheerT + dt : 0; if (carModel) { const d = carModel.driver, on = state === 'fly'; d.cheer(cheerT); if (d.tick) carModel.steer.rotation.z = -d.tick(dt, on ? car.s : 0, on ? steerIn : 0, on && car.air ? airIn : null); }
  for (const r of campSpin) r.rotation.z -= dt * 1.6;
  if (state === 'ready') idleT += dt;
  if (state === 'tree') { treeView.update(dt); play.play(dt, carWorld, RIGHT_X, AHEAD_Z); } else if (state === 'fly' || state === 'result') { const b = Wd.body || Wd.chassis; play.update(dt, Wd.car, carWorld, b ? b.linvel() : NO_V); }
  if (S.land && land) { if (state === 'fly') tod = lerp(...todOf(S), clamp(car.dMax / S.goal, 0, 1)); land.setTime(tod, sunLight, sunDir, scene.fog, hemi); }
  updCarVisual(dt); updSling(dt); updItems(dt); updArrow(); updCam(dt);
  if (S.land && land && state !== 'fly' && state !== 'trek' && state !== 'aim' && pumpT++ % 6 === 0) land.pump(); // the ground further on, a piece at a time while nothing is moving
  if (S.land && land) land.update(dt, camera.position, car.d + landOf(S).data.AT[S.stretch], state === 'fly', car.cleared, car.x, Wd);
  updSlide(dt);
  if (state === 'fly' && !st.wheels && !car.air && car.s > 2.5) {
    if (Math.random() < dt * 40) for (const sx of [-0.8, 0.8]) { carGroup.localToWorld(tmpV.set(sx, 0.1, CAR_HALF_L - 0.3 + rand(0, 0.4))); sparks(Math.min(4, 1 + car.s / 8 | 0), tmpV, 0.6); }
    if ((grindT -= dt) <= 0) { grindT = 0.16; noise(0.22, Math.min(0.12, 0.03 + car.s * 0.004), 2600); }
  }
  if (state === 'fly' && Wd.car.spin > 0.2 && !car.air) { // spinning wheels throw the ground back behind them
    const c = SURF_DUST[Wd.car.surf], sp = Wd.car.spin;
    if (c && Math.random() < dt * 40 * sp) {
      backDir.set(0, 0, 1).applyQuaternion(carGroup.quaternion);
      for (let i = 2; i < 4; i++) { const wsh = carShape.wheels[i]; if (!wheels[i] || wheels[i].o.userData.off || !wheels[i].o.visible) continue;
        carGroup.localToWorld(tmpV.set(wsh.x, 0.15, wsh.z + wsh.r * Wd.wheelK * 0.8));
        emit(fxSmoke, tmpV.x, tmpV.y, tmpV.z, backDir.x * 5 * sp + rand(-1, 1), rand(1.5, 3.5), backDir.z * 5 * sp + rand(-1, 1), rand(0.5, 0.9), c, 6, 1.2); }
    }
  }
  // a part hit to under half its strength rattles on its mounts (about 2 degrees, 12 times a second)
  if (dmg && dmg.total > 0) for (let j = 0; j < dmg.parts.length; j++) {
    const q = dmg.parts[j]; if (!(q.hp > 0 && q.hp < q.hp0 / 2) || q.id.startsWith('wheel')) continue;
    const part = partById[q.id]; if (!part || part.off) continue;
    const ph = T * WOB_W + j * 1.7; wobE.set(WOB_A * Math.sin(ph), 0, 0.6 * WOB_A * Math.cos(ph)); wobQ.setFromEuler(wobE);
    for (const h of part.home) if (!h.o.userData.off) h.o.quaternion.copy(h.quat).multiply(wobQ);
  }
  if (state === 'fly' && car.nitroT > 0 && Math.random() < dt * 30) { carGroup.localToWorld(tmpV.set(0, 0.4, CAR_HALF_L)); emit(fxSpark, tmpV.x, tmpV.y, tmpV.z, rand(-1, 1), rand(0, 1), rand(-1, 1), 0.3, [0.4, 0.8, 1, 1], 0, 2); }
  if (Wd && debrisList.length) updDebris();
  if ((state === 'fly' || state === 'result') && dmg.total > (S.land ? 0.9 : 0.15)) { // smoke from under the hood, thicker and darker the more the car is hurt
    const sm = Math.min(1, dmg.total / 3);
    if (Math.random() < dt * (6 + 40 * sm)) { carGroup.localToWorld(tmpV.set(rand(-0.3, 0.3), 0.8, -1.5)); const c = 0.72 - 0.5 * sm; emit(fxSmoke, tmpV.x, tmpV.y, tmpV.z, rand(-0.6, 0.6), rand(1, 2.2), rand(-0.6, 0.6), rand(0.8, 1.5), [c, c, c * 1.02, 0.35 + 0.35 * sm], -0.5, 0.8); }
  }
  updFx(fxSmoke, dt, true); updFx(fxSpark, dt, false); updFx(fxBits, dt, false);
  for (const c of confetti) { c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= 0.99; c.r += c.vr * dt; c.life -= dt; }
  confetti = confetti.filter(c => c.life > 0 && c.y < H + 40);
  for (const f of floaters) f.t += dt; floaters = floaters.filter(f => f.t < 0.6); if (chestPop && (chestPop.t += dt) > 1.3) chestPop = null;
  if (kitT > 0 && state === 'ready') { const was = kitT; kitT = Math.max(0, kitT - dt); PARTS.forEach((p, i) => { const at = 1.9 - 0.35 - i * 0.12; if (was > at && kitT <= at) { btnPop[i] = 1; sfx.tick(0.4 + i * 0.12); } }); }
  panelK += ((state === 'ready' || (state === 'aim' && aim && aim.pow < 0.06) ? 1 : 0) - panelK) * damp(10, dt); // buttons slide away while pulling so they never hide the car
  fade = Math.max(0, fade - dt * 3); flash = Math.max(0, flash - dt * 2.5); shake = Math.max(0, shake - dt * 1.2); hurtFlash = Math.max(0, hurtFlash - dt * 2.5); padKick = Math.max(0, padKick - dt * 1.5); boostPop = Math.max(0, boostPop - dt * 3);
  for (let i = 0; i < PARTS.length; i++) { btnPop[i] = Math.max(0, btnPop[i] - dt * 4); btnShake[i] = Math.max(0, btnShake[i] - dt); }
  carPop = Math.max(0, carPop - dt * 3);
  carBody.scale.setScalar(1 + carPop * 0.06 * Math.sin(carPop * 12));
  if (state !== 'ready') showT = 0;
  showT = Math.max(0, showT - dt * 1.25); const sk = 1 - showT; // a full turn with ease in and out
  carBody.rotation.y = showT > 0 ? Math.PI * 2 * spinN * sk * sk * (3 - 2 * sk) : 0;
  dispCoins += (D.coins - dispCoins) * damp(7, dt); if (Math.abs(D.coins - dispCoins) < 0.5) dispCoins = D.coins;
}

/* ================= HUD drawing ================= */
const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,"Hiragino Sans",sans-serif';
function rr(x, y, w, h, r) { r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function poly(a) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) ctx.lineTo(a[i], a[i + 1]); ctx.closePath(); }
function circ(x, y, r) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2); }
function txt(s, x, y, size, col = '#fff', align = 'center', stroke = 'rgba(20,25,45,.6)') {
  ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.2; ctx.strokeStyle = stroke; ctx.strokeText(s, x, y); }
  ctx.fillStyle = col; ctx.fillText(s, x, y);
}
const fmt = progress.fmtNum;
const treeView = createTreeView({ ctx, rr, circ, poly, txt, star, coinIcon, flagIcon, partIcon, slingIcon, arrowRight, nodeIcon, fmt, FONT, sfx,
  size: () => [W, H], game: () => ({ D, S }), buy: buyNode, look: id => { if (treeWheel) { treeWheel.visible = true; treeWheel = null; } play.look(id, D.tree); } }); // the skill tree's screen
function coinIcon(x, y, r) {
  circ(x, y, r * 1.1); ctx.fillStyle = '#6b3d06'; ctx.fill(); ctx.drawImage(coinArt, x - r, y - r, r * 2, r * 2);
}
function star(x, y, r, col = '#ffd23f', rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = rot - Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = r * 0.12; ctx.strokeStyle = '#b37400'; ctx.stroke();
}
function flagIcon(x, y, s) {
  ctx.fillStyle = '#3a3a44'; ctx.fillRect(x - s * 0.06, y - s * 1.6, s * 0.12, s * 1.6);
  const fw = s * 1.05, fh = s * 0.7, fx = x + s * 0.06, fy = y - s * 1.6;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { ctx.fillStyle = (i + j) % 2 ? '#1d1d24' : '#fff'; ctx.fillRect(fx + i * fw / 4, fy + j * fh / 3 + Math.sin(T * 6 + i * 0.9) * s * 0.05, fw / 4 + 0.5, fh / 3 + 0.5); }
}
function partIcon(id, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 40, s / 40); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = '#26314a'; ctx.lineWidth = 4;
  if (id === 'engine') {
    ctx.fillStyle = '#b8c1d1'; for (let i = 0; i < 3; i++) { rr(-24 + i * 17, -32, 13, 20, 3); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = '#8c96a8'; rr(-30, -16, 56, 36, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff6a3d'; rr(24, -2, 14, 12, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd23f'; poly([6, -10, -10, 6, -1, 6, -6, 18, 12, 0, 2, 0]); ctx.fill(); ctx.lineWidth = 2.5; ctx.stroke();
  } else if (id === 'tire') {
    circ(0, 0, 32); ctx.fillStyle = '#2b2b33'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#44454f'; for (let i = 0; i < 10; i++) { ctx.save(); ctx.rotate(i * Math.PI / 5); ctx.fillRect(25, -4, 9, 8); ctx.restore(); }
    circ(0, 0, 15); ctx.fillStyle = '#d5dae4'; ctx.fill(); ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#8b93a3'; for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; circ(Math.cos(a) * 8, Math.sin(a) * 8, 2.6); ctx.fill(); }
  } else if (id === 'handle') {
    circ(0, 0, 29); ctx.lineWidth = 13; ctx.strokeStyle = '#26314a'; ctx.stroke(); ctx.lineWidth = 7; ctx.strokeStyle = '#4b5873'; ctx.stroke();
    ctx.lineWidth = 9; ctx.strokeStyle = '#26314a';
    for (const a of [Math.PI / 2, Math.PI * 7 / 6, -Math.PI / 6]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 27, Math.sin(a) * 27); ctx.stroke(); }
    circ(0, 0, 10); ctx.fillStyle = '#c9d1de'; ctx.fill(); ctx.lineWidth = 3; ctx.stroke();
  } else if (id === 'nitro') {
    ctx.rotate(0.5);
    ctx.fillStyle = '#6ad3ff'; poly([-9, 28, 0, 46, 9, 28]); ctx.fill();
    ctx.fillStyle = '#9aa3b5'; rr(-7, -38, 14, 10, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2f7bff'; rr(-15, -30, 30, 58, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; rr(-15, -6, 30, 12, 0); ctx.fill();
    ctx.fillStyle = '#ffd23f'; poly([3, -4, -5, 4, 0, 4, -3, 10, 6, 0, 1, 0]); ctx.fill();
  } else if (id === 'body' || id === 'car') { // (the body's picture is the car behind a shield)
    ctx.fillStyle = '#e8483a'; poly([-36, 10, -36, -2, -26, -6, -12, -20, 12, -20, 24, -6, 36, -3, 36, 10]); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#bfe6ff'; poly([-8, -16, 9, -16, 17, -6, -18, -6]); ctx.fill(); ctx.lineWidth = 2.5; ctx.stroke();
    ctx.lineWidth = 4; for (const wx of [-21, 21]) { circ(wx, 11, 8.5); ctx.fillStyle = '#2b2b33'; ctx.fill(); ctx.stroke(); }
    if (id === 'car') { ctx.restore(); return; }
    ctx.fillStyle = '#ffffff'; poly([20, -34, 34, -29, 33, -16, 20, -8, 7, -16, 6, -29]); ctx.fill(); ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#2fbf55'; poly([20, -29, 29, -26, 28.5, -17, 20, -12, 11.5, -17, 11, -26]); ctx.fill();
  }
  ctx.restore();
}
function drawSnd() {
  const sd = L.snd; rr(sd.x, sd.y, sd.w, sd.h, sd.h / 2); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
  ctx.save(); ctx.translate(sd.x + sd.w / 2, sd.y + sd.h / 2); const u = sd.w / 40;
  ctx.fillStyle = '#fff'; poly([-12 * u, -5 * u, -6 * u, -5 * u, 2 * u, -12 * u, 2 * u, 12 * u, -6 * u, 5 * u, -12 * u, 5 * u]); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * u; ctx.lineCap = 'round';
  if (D.muted) { ctx.beginPath(); ctx.moveTo(7 * u, -6 * u); ctx.lineTo(15 * u, 6 * u); ctx.moveTo(15 * u, -6 * u); ctx.lineTo(7 * u, 6 * u); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(2 * u, 0, 7 * u, -0.8, 0.8); ctx.stroke(); ctx.beginPath(); ctx.arc(2 * u, 0, 12 * u, -0.8, 0.8); ctx.stroke(); }
  ctx.restore();
}
function drawConfetti() {
  for (const c of confetti) { ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.scale(Math.cos(c.r * 1.7), 1); ctx.fillStyle = c.col; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore(); }
}
function drawUI() {
  const ph = L.ph, t0 = L.top, b = L.base;
  if (state === 'load') {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#2c6fb8'); g.addColorStop(1, '#9cc7ec'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const bw = Math.min(W * 0.6, 360), bx = (W - bw) / 2, by = H * 0.55;
    rr(bx, by - 8, bw, 16, 8); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fill();
    rr(bx, by - 8, Math.max(16, bw * loadP), 16, 8); ctx.fillStyle = '#ffd23f'; ctx.fill();
    partIcon('tire', bx + bw * loadP, by - 34, 18); return;
  }
  if (state === 'map') { drawMapUI(); return; }
  if (state === 'trek') return;
  if (state === 'ending') { drawEnding(); return; }
  if (state === 'tree') { treeView.draw(); return; }
  if (state === 'fly' && car.s > 22) {
    const a = clamp((car.s - 22) / 30, 0, 0.6); ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) { const an = (i / 16) * Math.PI * 2 + T * 0.3, r0 = Math.max(W, H) * (0.45 + ((T * 3 + i * 0.37) % 1) * 0.3); ctx.beginPath(); ctx.moveTo(W / 2 + Math.cos(an) * r0, H / 2 + Math.sin(an) * r0); ctx.lineTo(W / 2 + Math.cos(an) * (r0 + 60), H / 2 + Math.sin(an) * (r0 + 60)); ctx.stroke(); }
  }
  if (slideNear > 0.05) { const g = ctx.createRadialGradient(W / 2, H * 0.42, Math.min(W, H) * lerp(0.62, 0.3, slideNear), W / 2, H * 0.42, Math.max(W, H) * 0.72); g.addColorStop(0, 'rgba(240,247,255,0)'); g.addColorStop(1, `rgba(240,247,255,${0.85 * slideNear})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  if (hurtFlash > 0) { const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); g.addColorStop(0, 'rgba(255,40,20,0)'); g.addColorStop(1, `rgba(255,40,20,${hurtFlash * 0.45})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  const s = fmt(Math.round(dispCoins)); ctx.font = `900 ${ph * 0.55}px ${FONT}`;
  const pw = ph + ctx.measureText(s).width + ph * 0.5;
  rr(10, t0, pw, ph, ph / 2); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
  coinPillPos = { x: 10 + ph / 2, y: t0 + ph / 2 }; coinIcon(coinPillPos.x, coinPillPos.y, ph * 0.36);
  txt(s, 10 + ph * 0.95, t0 + ph / 2 + 1, ph * 0.55, '#fff', 'left');
  // the skill-tree points, right of the coins
  // the skill-tree points: right of the coins, or on narrow screens (where that would squeeze the progress bar under
  // 150 px) on the second row, right of the tree button
  const ps = fmt(Math.round(dispPoints)), pw2 = ph + ctx.measureText(ps).width + ph * 0.5, sx1 = L.snd.x - ph * 1.1;
  const row2 = sx1 - (Math.max(10 + pw + ph * 0.25 + pw2, 10 + ph * 3) + ph * 0.75) < 150;
  const px = row2 ? L.treeBtn.x + L.treeBtn.w + ph * 0.3 : 10 + pw + ph * 0.25, py = row2 ? L.treeBtn.y + (L.treeBtn.h - ph) / 2 : t0;
  rr(px, py, pw2, ph, ph / 2); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
  ptsPillPos.x = px + ph / 2; ptsPillPos.y = py + ph / 2; star(ptsPillPos.x, ptsPillPos.y, ph * 0.38 * (1 + 0.35 * ptsPop), '#ffd23f', 0);
  txt(ps, px + ph * 0.95, py + ph / 2 + 1, ph * 0.55, '#fff', 'left');
  hudGeo.coin[0] = 10; hudGeo.coin[1] = t0; hudGeo.coin[2] = pw; hudGeo.coin[3] = ph; hudGeo.pts[0] = px; hudGeo.pts[1] = py; hudGeo.pts[2] = pw2; hudGeo.pts[3] = ph;
  const sd = L.snd; drawSnd();
  const bx0 = Math.max(row2 ? 10 + pw : px + pw2, 10 + ph * 3) + ph * 0.75, bx1 = sd.x - ph * 1.1, by = t0 + ph / 2;
  hudGeo.bar = bx1 - bx0 > 60 ? [bx0, bx1, by] : null;
  if (bx1 - bx0 > 60) {
    const bw = bx1 - bx0;
    rr(bx0, by - 6, bw, 12, 6); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
    const bf = clamp(D.best / S.goal, 0, 1);
    if (bf > 0.01 && state !== 'clear') { rr(bx0, by - 6, Math.max(12, bw * bf), 12, 6); ctx.fillStyle = '#ffd23f'; ctx.fill(); }
    if (state === 'fly' || state === 'result') { const cf = clamp(car.dMax / S.goal, 0, 1); circ(bx0 + bw * cf, by, 8); ctx.fillStyle = '#ff4d3a'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); }
    circ(bx0, by, ph * 0.42); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#26314a'; ctx.stroke();
    txt(String(S.n), bx0, by + 1, ph * 0.46, '#26314a', 'center', null);
    flagIcon(bx1 + ph * 0.2, by + ph * 0.45, ph * 0.55);
  }
  if (state === 'aim' && aim && perks.just) { // the Just release ring: full at the peak; the bright arc is the window
    const ph = justPhase(), fill = 1 - 2 * Math.abs(ph - 0.5), win = perks.just.win, hit = tree.justHit(ph, win), r = b * 0.11, a0 = -Math.PI / 2;
    ctx.save(); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(aim.x, aim.y, r, 0, Math.PI * 2); ctx.lineWidth = r * 0.24; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(aim.x, aim.y, r, a0 + Math.PI * 2 * (1 - win), a0 + Math.PI * 2); ctx.lineWidth = r * 0.3; ctx.strokeStyle = 'rgba(255,210,63,.55)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(aim.x, aim.y, r, a0, a0 + Math.PI * 2 * Math.max(0.002, fill)); ctx.lineWidth = r * 0.16; ctx.strokeStyle = hit ? '#ffd23f' : '#ffffff'; ctx.stroke();
    if (hit) { ctx.beginPath(); ctx.arc(aim.x, aim.y, r * 1.3, 0, Math.PI * 2); ctx.lineWidth = r * 0.1; ctx.strokeStyle = 'rgba(255,210,63,.6)'; ctx.stroke(); }
    ctx.restore();
  }
  if (state === 'fly') {
    const dy = row2 ? ph * 0.9 : 0; // below the points pill when it sits on the second row
    txt(fmt(Math.max(0, Math.floor(car.dMax))) + 'm', W / 2, t0 + ph + b * 0.09 + dy, b * 0.11, '#fff');
    txt(Math.round(car.s * 3.6) + 'km/h', W / 2, t0 + ph + b * 0.18 + dy, b * 0.05, '#dfe9ff');
  }
  if (chestPop) { const c = chestPop, k = easeOutBack(c.t * 4), fs = b * 0.075 * k, a = clamp((1.3 - c.t) * 3, 0, 1); ctx.save(); ctx.globalAlpha = a; txt('+' + fmt(c.n), c.x, c.y - b * (0.12 + 0.07 * c.t), fs, '#ffe14d'); ctx.restore(); }
  if (kitT > 0 && state === 'ready') { const n = '+' + kitN, k = 1.9 - kitT; L.btns.forEach((q, i) => { const u = clamp((k - 0.35 - i * 0.12) / 0.3, 0, 1); if (u > 0) { ctx.save(); ctx.globalAlpha = clamp(kitT * 2.5, 0, 1); txt(n, q.x + q.w / 2, q.y - b * 0.05 * easeOutBack(u), b * 0.075 * easeOutBack(u), '#5dff7a'); ctx.restore(); } }); ctx.save(); ctx.globalAlpha = clamp(kitT * 2.5, 0, 1); gadgetIcon(ctx, 'kit', W / 2, L.btns[0].y - b * 0.24, b * 0.2 * easeOutBack(k * 3)); ctx.restore(); }
  for (const f of floaters) { const k = clamp(f.t / 0.55, 0, 1), e = k * k; coinIcon(lerp(f.x, coinPillPos.x, e), lerp(f.y, coinPillPos.y, e) - Math.sin(k * Math.PI) * 40, ph * 0.3); }
  drawHint();
  if (state === 'fly') { drawBoost(); drawSteerHint(); }
  if (tierFlash > 0) { const c0 = toScreen(carWorld.x, carWorld.y + 0.8, carWorld.z), g = ctx.createRadialGradient(c0.x, c0.y, 0, c0.x, c0.y, Math.max(W, H) * 0.7);
    g.addColorStop(0, tierCol); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.globalAlpha = tierFlash * 0.6; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  if (panelK > 0.02) for (const bt of L.btns) drawButton(bt);
  if (hint && hint.t < 1) { const h = hintAt(); if (h && h.s > 1) {
    const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.s * 1.3); g.addColorStop(0, 'rgba(255,220,90,.75)'); g.addColorStop(1, 'rgba(255,220,90,0)');
    ctx.fillStyle = g; circ(h.x, h.y, h.s * 1.3); ctx.fill(); partIcon(PARTS[hint.i].id, h.x, h.y, h.s); } }
  if (state === 'result') {
    const k = easeOutBack(resultT * 3), cy = H * 0.3;
    ctx.save(); ctx.translate(W / 2, cy); ctx.scale(k, k);
    if (newBest) star(0, 0, b * 0.2, 'rgba(255,210,63,.9)', T * 0.8);
    txt(fmt(lastDist) + 'm', 0, 0, b * 0.15, '#fff'); ctx.restore();
    const k2 = easeOutBack(resultT * 3 - 0.4);
    if (k2 > 0) {
      ctx.save(); ctx.translate(W / 2, cy + b * 0.16); ctx.scale(k2, k2);
      const s2 = '+' + fmt(earned), fs = b * 0.085; ctx.font = `900 ${fs}px ${FONT}`; const tw = ctx.measureText(s2).width;
      coinIcon(-tw / 2 - fs * 0.2, 0, fs * 0.42); txt(s2, -tw / 2 + fs * 0.4, 1, fs, '#ffe14d', 'left'); ctx.restore();
    }
  }
  if (state === 'clear') drawClear();
  if (state === 'ready') drawTreeBtn();
  for (const f of starFly) { if (f.t <= 0) continue; const k = clamp(f.t / f.fly, 0, 1), e = k * k;
    star(lerp(f.x, ptsPillPos.x, e), lerp(f.y, ptsPillPos.y, e) - Math.sin(k * Math.PI) * b * 0.12, ph * (f.big ? 0.55 : 0.45) * (1 - 0.35 * e), '#ffd23f', T * 5); }
  for (const c of coinRain) { if (c.t <= 0) continue; const u = clamp((c.t - c.fly) / 0.45, 0, 1), e = u * u;
    coinIcon(lerp(c.fx, coinPillPos.x, e), lerp(c.fy, coinPillPos.y, e), ph * 0.34 * (1 - 0.3 * e)); }
  if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.6})`; ctx.fillRect(0, 0, W, H); }
  drawConfetti();
  if (fade > 0) { ctx.fillStyle = `rgba(255,255,255,${fade})`; ctx.fillRect(0, 0, W, H); }
}
function drawBoost() {
  if (!st.boosts) return; // no nitro bought yet: no button
  const bt = L.boost, ok = car.boosts > 0, on = car.nitroT > 0;
  const pulse = ok && !on ? 1 + 0.05 * Math.sin(T * 7) : 1, r = bt.r * pulse * (1 + boostPop * 0.15);
  if (ok && !on) { circ(bt.x, bt.y, r * (1.25 + 0.15 * Math.sin(T * 7))); ctx.fillStyle = 'rgba(106,211,255,.25)'; ctx.fill(); }
  circ(bt.x, bt.y + 4, r); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fill();
  circ(bt.x, bt.y, r); ctx.fillStyle = on ? '#bfefff' : ok ? '#ffffff' : '#c9ced8'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#26314a'; ctx.stroke();
  if (on) { ctx.beginPath(); ctx.arc(bt.x, bt.y, r - 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (car.nitroT / st.burn)); ctx.lineWidth = 6; ctx.strokeStyle = '#2f7bff'; ctx.stroke(); }
  ctx.globalAlpha = ok || on ? 1 : 0.45; partIcon('nitro', bt.x, bt.y + 2, r * 0.62); ctx.globalAlpha = 1;
  const n = car.boosts, dr = 5; for (let i = 0; i < n; i++) { circ(bt.x - (n - 1) * dr * 1.4 + i * dr * 2.8, bt.y - r - 10, dr); ctx.fillStyle = '#6ad3ff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#26314a'; ctx.stroke(); }
}
function drawSteerHint() { // first few runs: show that sliding the finger left and right steers
  if (D.lv.handle < 1 || D.steerRuns >= 3 || car.t > 4 || steer || keysOn) return;
  const al = clamp(car.t * 2, 0, 1) * clamp((4 - car.t) * 1.5, 0, 1), b = L.base, y = H * (W > H ? 0.86 : 0.74), x = W / 2 + Math.sin(T * 4) * b * 0.12;
  ctx.globalAlpha = al;
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  for (const s of [-1, 1]) { const ax = W / 2 + s * b * 0.24; poly([ax, y - 14, ax + s * 22, y, ax, y + 14]); ctx.fill(); }
  ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 3; ctx.setLineDash([6, 7]); ctx.beginPath(); ctx.moveTo(W / 2 - b * 0.2, y); ctx.lineTo(W / 2 + b * 0.2, y); ctx.stroke(); ctx.setLineDash([]);
  const fr = b * 0.045; circ(x, y, fr * 1.5); ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fill(); circ(x, y, fr); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#26314a'; ctx.stroke();
  ctx.globalAlpha = 1;
}
function drawHint() {
  if (state !== 'ready' || (D.launches >= 3 && idleT < 6)) return;
  const b = L.base, cyc = (T % 2.2) / 2.2;
  const k = cyc < 0.15 ? 0 : cyc < 0.7 ? (1 - Math.cos((cyc - 0.15) / 0.55 * Math.PI)) / 2 : 1;
  const al = cyc > 0.85 ? 1 - (cyc - 0.85) / 0.15 : cyc < 0.08 ? cyc / 0.08 : 1;
  const c0 = toScreen(0, 0.8, 0), x0 = c0.x, y0 = c0.y, hx = x0, hy = y0 + b * 0.22 * k;
  ctx.globalAlpha = al;
  ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 3; ctx.setLineDash([6, 7]); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(hx, hy); ctx.stroke(); ctx.setLineDash([]);
  if (k > 0.3) { const l = b * 0.18 * k, ay = y0 - b * 0.05; ctx.fillStyle = 'rgba(255,225,77,.9)'; poly([x0 - 6, ay, x0 + 6, ay, x0 + 6, ay - l + 16, x0 + 15, ay - l + 16, x0, ay - l, x0 - 15, ay - l + 16, x0 - 6, ay - l + 16]); ctx.fill(); }
  const fr = b * 0.045;
  circ(hx, hy, fr * (1.5 + 0.3 * Math.sin(T * 8))); ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fill();
  circ(hx, hy, fr); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#26314a'; ctx.stroke();
  ctx.globalAlpha = 1;
}
function drawButton(bt) {
  const p = bt.p, l = D.lv[p.id], mx = l >= MAX_LV, c = cost(p, l), ok = !mx && D.coins >= c;
  const pop = btnPop[bt.i], shk = btnShake[bt.i];
  ctx.save(); ctx.translate(bt.x + bt.w / 2 + Math.sin(shk * 40) * shk * 14, bt.y + bt.h / 2);
  const s = 1 + pop * 0.15 * Math.sin(pop * Math.PI) + (ok ? 0.03 * Math.sin(T * 6 + bt.i) : 0); ctx.scale(s, s); ctx.translate(-bt.w / 2, -bt.h / 2);
  const w = bt.w, h = bt.h, rad = Math.min(14, w * 0.14);
  if (hint && hint.i === bt.i && hint.t >= 1) { const a = 0.55 + 0.45 * Math.sin(T * 5); // the stage's key part
    rr(-5, -5, w + 10, h + 10, rad + 4); ctx.lineWidth = 5; ctx.strokeStyle = KEY_COL; ctx.globalAlpha = a; ctx.stroke(); ctx.globalAlpha = 1; }
  rr(0, 4, w, h, rad); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fill();
  rr(0, 0, w, h, rad); ctx.fillStyle = ok ? '#ffffff' : '#dfe3ea'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#26314a'; ctx.stroke();
  const wide = w > h * 1.35;
  const ch = wide ? h * 0.42 : h * 0.3, cx0 = wide ? h * 0.92 : 4, cw = wide ? w - cx0 - 8 : w - 8, cy0 = wide ? h * 0.56 - ch / 2 : h - ch - 4;
  rr(cx0, cy0, cw, ch, Math.min(10, ch / 2)); ctx.fillStyle = mx ? '#ffb800' : ok ? '#2fbf55' : '#a1a8b5'; ctx.fill();
  ctx.globalAlpha = ok || mx ? 1 : 0.55;
  if (wide) partIcon(p.id, h * 0.48, h * 0.52, h * 0.3); else partIcon(p.id, w / 2, (h - ch - 4) / 2 + 2, Math.min(w * 0.34, (h - ch) * 0.34));
  ctx.globalAlpha = 1;
  const br = clamp(Math.min(w, h) * 0.14, 9, 15);
  circ(w - br * 0.75, br * 0.75, br); ctx.fillStyle = '#26314a'; ctx.fill(); txt(String(l), w - br * 0.75, br * 0.75 + 1, br * 1.15, '#fff', 'center', null);
  const cy = cy0 + ch / 2, mid = cx0 + cw / 2;
  if (mx) star(mid, cy, ch * 0.36, '#fff');
  else {
    const fs = Math.min(ch * 0.6, cw * 0.3), s2 = fmt(c); ctx.font = `900 ${fs}px ${FONT}`; const tw = ctx.measureText(s2).width, tot = fs * 0.85 + 3 + tw;
    coinIcon(mid - tot / 2 + fs * 0.42, cy, fs * 0.4); txt(s2, mid - tot / 2 + fs * 0.85 + 3, cy + 1, fs, '#fff', 'left', 'rgba(0,0,0,.35)');
  }
  ctx.restore();
}
function drawClear() {
  const b = L.base, k = easeOutBack(clearT * 2.2);
  ctx.fillStyle = `rgba(15,20,45,${Math.min(0.5, clearT)})`; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(W / 2, H * 0.4); ctx.scale(k, k);
  star(0, -b * 0.02, b * 0.3, 'rgba(255,210,63,.35)', T * 0.5);
  flagIcon(-b * 0.08, b * 0.08 + Math.sin(T * 3) * 4, b * 0.17);
  for (let i = -1; i <= 1; i++) star(i * b * 0.13, -b * 0.26 + Math.abs(i) * b * 0.04, b * 0.055, '#ffd23f', 0);
  ctx.restore();
  const k2 = easeOutBack(clearT * 2.2 - 0.5);
  if (k2 > 0) {
    ctx.save(); ctx.translate(W / 2, H * 0.4 + b * 0.24); ctx.scale(k2, k2);
    const r = b * 0.055;
    const end = regions.endingDue(D.stage, D.end); // (after the last stage a star, not a number)
    for (const [dx, n] of [[-b * 0.14, clearedStage], [b * 0.14, clearedStage + 1]]) { if (end && dx > 0) { star(dx, 0, r * (1.5 + 0.12 * Math.sin(T * 6)), '#ffd23f', 0); continue; } circ(dx, 0, r); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#26314a'; ctx.stroke(); txt(String(n), dx, 2, Math.max(11, r * 1.1), '#26314a', 'center', null); }
    ctx.fillStyle = '#fff'; poly([-r * 0.9, -r * 0.3, r * 0.3, -r * 0.3, r * 0.3, -r * 0.7, r * 1.0, 0, r * 0.3, r * 0.7, r * 0.3, r * 0.3, -r * 0.9, r * 0.3]); ctx.fill();
    const fs = b * 0.075, s2 = '+' + fmt(clearBonus); ctx.font = `900 ${fs}px ${FONT}`; const tw = ctx.measureText(s2).width;
    coinIcon(-tw / 2 - fs * 0.2, b * 0.14, fs * 0.42); txt(s2, -tw / 2 + fs * 0.4, b * 0.14 + 1, fs, '#ffe14d', 'left');
    ctx.restore();
  }
  if (clearT > 0.9) { const fr = b * 0.04, y = H * 0.82; circ(W / 2, y, fr * (1.6 + 0.4 * Math.sin(T * 6))); ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fill(); circ(W / 2, y, fr); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#26314a'; ctx.stroke(); }
}
const CONF = ['#ff4d3a', '#ffd23f', '#3ccf5a', '#3fa0ff', '#ff5ec4'];
function burst(n) { for (let i = 0; i < n; i++) confetti.push({ x: W / 2 + rand(-W * 0.45, W * 0.45), y: rand(-H * 0.4, -10), vx: rand(-60, 60), vy: rand(120, 300), r: rand(0, 6), vr: rand(-9, 9), w: rand(6, 11), h: rand(9, 16), col: CONF[i % 5], life: 3.5 }); }

/* ================= main loop ================= */
function draw3D() { if (state === 'map') renderer.render(mapScene, mapCam); else if (state === 'ending' && ending.shot !== 'board') renderer.render(ending.scene, ending.cam); else renderer.render(scene, camera); }
let last = performance.now(), frames = 0, fpsT = 0, fps = 0;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
  if (!document.hidden) {
    if (state !== 'load') { update(dt); materials.tickTierMats(now / 1000); if (skyDome.visible) skyDome.position.copy(camera.position); draw3D(); } else { T += dt; L = layout(); }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H); drawUI();
    frames++; fpsT += dt; if (fpsT >= 1) { fps = frames / fpsT; frames = 0; fpsT = 0; }
  }
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); if (AC) { if (document.hidden) AC.suspend().catch(() => {}); else if (!D.muted) AC.resume().catch(() => {}); } });

let RAPIER = null;
async function boot(data) {
  if (data && data.D && data.D.lv) { if (data.key === SAVE_KEY) D = normalize(data.D); else if (data.key === V14_KEY) D = fromV14(data.D); else if (data.key === V13_KEY) D = fromV13(data.D); else if (data.key === V12_KEY) D = fromV12(data.D); else if (data.key === V11_KEY) D = fromV11(data.D); else if (data.key === V10_KEY) D = fromV10(data.D); else if (data.key === V9_KEY) D = fromV9(data.D); } // live data handed over by an open page of this or the last save version
  perks = tree.perksOf(D.tree);
  if (previewFromHash(location.hash)) previewLock = true;
  S = getStage(D.stage); st = stats(D.lv); dispCoins = D.coins; syncPoints();
  L = layout(); requestAnimationFrame(frame);
  let carP = 0;
  loadMgr.onProgress = (u, a, b) => { loadP = Math.max(loadP, 0.15 * a / b + 0.8 * carP); };
  try { [RAPIER] = await Promise.all([phys.initPhysics().then(r => { carP = 1; loadP = Math.max(loadP, 0.8); return r; }), loadCone(), loadBuggy(), loadDriver(), loadPacks(D.stage)]); } catch (e) { console.error(e); }
  buildStage(); play.refresh(D.tree); play.reset(); car = newCar(); setHint(); preloadNextPack(S.n);
  loadP = 1; state = 'ready'; snapCam = true; fade = 1;
  if (!previewLock && regions.endingDue(D.stage, D.end)) startEnding(true); // (past the last stage since before there was an ending)
}
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) try { hot.snapshot(() => ({ key: SAVE_KEY, D })); } catch (e) {}
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);

/* ================= hooks for automated checks and balance tuning ================= */
// A simple driver: steers back toward the middle and into bends, with `skill` 0..1 scaling how well.
const tmpV3 = new THREE.Vector3();
function botSteer(c, st, S, skill, w, smax) {
  const R = S.road, mid = S.track || (() => 0); // S.track: the middle of a way that winds over the ground (the pass's rolled track); the lanes lie beside it
  if (S.lanes) { // look ahead: keep out of the way of crates, barrels, cacti and rocks, take boost pads
    let best = 0, bs = -1e9;
    for (const lx of S.lanes) {
      let sc = -Math.abs(lx + mid(c.d) - c.x) * 0.25 + (S.lanes.length > 3 && lx === c.botX ? 2 : 0) - (S.track ? Math.abs(lx) * 1.1 : 0); // (with many lanes to choose from: keep to the one chosen)
      for (const k of S.crates) if (k.d > c.d && k.d < c.d + 35 && Math.abs(k.x - mid(k.d) - lx) < 1.9) sc -= 4;
      for (const k of S.rocks) if (k.d > c.d && k.d < c.d + 40 && Math.abs(k.x - mid(k.d) - lx) < 1.6 + k.s) sc -= 6;
      for (const k of S.solids || []) if (k.d > c.d && k.d < c.d + 40 && Math.abs(k.x - mid(k.d) - lx) < 3) sc -= 8;
      for (const k of S.pools || []) if (k.d > c.d - k.l && k.d < c.d + 50 && Math.abs(k.x - lx) < k.w + 1.5) sc -= 14; // open water
      for (const k of S.tows || []) if (c.s < 17 && k.d1 > c.d + 6 && k.d0 < c.d + 30 && Math.abs(k.x - mid(Math.max(c.d, k.d0)) - lx) < 1.6) sc += 9; // a slow car takes the drag lift
      for (const p of S.pads) if (p.d > c.d && p.d < c.d + 40 && Math.abs(p.x - lx) < 1) sc += 3;
      for (const j of S.domes || []) if (j.d > c.d && j.d < c.d + 34 && Math.abs(j.x - lx) < j.r) sc += 3 + j.r - Math.abs(j.x - lx); // a small volcano to be thrown on by
      for (const q of S.rings || []) if (q.d > c.d && q.d < c.d + 40 && Math.abs(q.x - lx) < q.r - 0.6) sc += 4; // a ring of light
      for (const q of S.loops || []) if (q.d > c.d && q.d < c.d + 45 && Math.abs(q.x - lx) < 1.3) sc += 6; // the foot of a loop
      if (S.puffs) for (const z of S.zips || []) if (z.d0 > c.d && z.d0 < c.d + 45 && Math.abs(z.x0 - lx) < 1.8) sc += 9; // a stream of wind to be carried on
      for (const m of S.movers) if (m.kind === 'auto' && m.path.dd && (!m.draft || c.s > m.path.dd / m.path.t + 3) && m.d + Math.max(0, m.path.dd) > c.d && m.d + Math.min(0, m.path.dd) < c.d + 45 && Math.abs(m.x - lx) < 2.4) sc -= 6; // a car or a tram that drives along the way, and a bus too slow to hang on behind
      if (S.ravines) for (const p of S.ravines) if (p.d0 > c.d - 2 && p.d0 < c.d + 55 && S.ramps.some(q => q.d + q.len > p.d0 - 8 && q.d < p.d0 + 2 && Math.abs(q.x - lx) < q.w / 2 - 1.2)) sc += 14; // the ramp over the ravine ahead
      if (sc > bs) { bs = sc; best = lx; }
    }
    c.botX = best;
  }
  const gate = S.gates && S.gates.find(g => g.d > c.d + c.s * 0.25); // open water: make for the next gap, and turn for the one after just before this one is passed
  if (gate) { const t = Math.max(0.5, (gate.d - c.d) / Math.max(5, c.s)), th = R.TH(c.d), v = w.vel || { x: 0, z: 0 }, vx = v.x * Math.cos(th) - v.z * Math.sin(th); // steer against the drift: what is missing at the gate if the car slides on as it does
    const at = c.x + vx * t, miss = gate.xs ? gate.xs.reduce((p, x) => Math.abs(x - at) < Math.abs(p - at) ? x : p) - at : !gate.either ? gate.x - at : Math.abs(at) > gate.x ? 0 : (at < 0 ? -gate.x : gate.x) - at; // (either: whichever side it is on)
     return clamp(2 * miss / (t * t) / 3, -1, 1); }
  // pure pursuit: aim the wheels at the lane a little way up the road (further at speed); w is the physics car
  const L = clamp(6 + (S.look || 0.45) * c.s, 8, S.look ? 60 : 40), // (S.look: on slippery ground a driver looks further ahead, or swings from side to side)
     P = R.point(c.d + L, (c.botX || 0) + mid(c.d + L), 0, tmpV3), q = w.quat;
  const fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)), fl = Math.hypot(fx, fz) || 1;
  const vx = P.x - w.pos.x, vz = P.z - w.pos.z, ld = Math.hypot(vx, vz) || 1;
  const a = Math.atan2((vx * -fz + vz * fx) / fl, (vx * fx + vz * fz) / fl); // positive: the target is to the right
  return clamp(Math.atan(2 * 2.8 * Math.sin(a) / ld) / smax, -1, 1);
}
// in the air it steers on as on the ground, and tips the nose level with the ground it is coming down on, once it is off by more than it notices (a less
// skilled one notices later); without a handle or the tree's Air control the physics ignores it
function botAir(S, skill, w) {
  const q = w.quat, nose = -2 * (q.y * q.z - q.w * q.x), g = S.groundAt, d = w.d + 4 + w.speed * 0.3;
  const p = Math.asin(clamp(nose, -1, 1)) - Math.atan((g(d + 3, w.x) - g(d, w.x)) / 3), see = 0.06 + (1 - skill) * 0.3;
  return { pitch: Math.abs(p) > see ? clamp(p * 3, -1, 1) : 0 };
}
// maxT: stop the run there (calibration). reuse: keep the stage's world between runs (simRun.worlds[n], built again when
// the stage or its car changes) and reset it before each launch, as the game does; simRun.freeWorlds() lets them go.
// pk: the skill tree's perks (tree.perksOf): the launch, Just release (hit with probability skill), air control (botAir), damage, and what the run pays (priced as the game pays it)
function simRun(raw, n, yawDeg, pow, skill = 0.6, seed = 1, maxT = Infinity, reuse = false, pk = tree.EMPTY_PERKS, each = null) {
  const lv = progress.effOf(raw, n), S2 = getStage(n), s2 = stats(raw, n), gh = ghostOf(S2.car), rnd = mulberry32(seed), GP = S2.ravines && S2.ravines.length ? S2.ravines : S2.gaps; let k = 0, u = 0, hold = 0, Wp;
  if (reuse) {
    const kept = simRun.worlds[n];
    if (kept && kept.S === S2 && kept.shape === gh.shape) Wp = kept.W;
    else { if (kept) kept.W.free(); Wp = phys.createStageWorld(RAPIER, S2, gh.shape); simRun.worlds[n] = { S: S2, shape: gh.shape, W: Wp }; }
    Wp.reset();
  } else Wp = phys.createStageWorld(RAPIER, S2, gh.shape);
  const just = !!pk.just && rnd() < skill;
  Wp.launch(lv, (yawDeg + (S2.aim || 0) * (seed % 2 ? 1 : -1)) * Math.PI / 180, pow, pk, just); // (S.aim: how far to the one side or the other a player who sees water dead ahead points the car)
  const w = Wp.car, c = syncCar(newCar(), w, S2), v0r = pow * phys.vmaxOf(lv) * pk.launchK * (just ? 1 + pk.just.bonus : 1), v0 = S2.vTop ? Math.min(v0r, S2.vTop + 10) : v0r, // the launch speed (w.speed is still 0 before the first step; the pass caps it, phys.js)
    log = simRun.log = [], f = v => v.toFixed(0), dm = createDamage(fittedParts(raw, gh.table)), breaks = []; let firstWheel = null;
  while (w.state === 'run' && w.t < maxT) {
    // the driver looks again every reaction time; a less skilled one also misjudges the wheel angle by a fixed amount (not
    // a share of the steering range, so a better steering part never makes the mistakes bigger)
    if ((hold -= phys.STEP) <= 0) { const sm = Math.max(0.02, phys.steerMaxOf(lv) * Wp.steerFactor); hold = 0.15 + (1 - skill) * 0.35; if (S2.gates) w.vel = Wp.chassis.linvel(); u = clamp(botSteer(c, s2, S2, 1, w, sm) + (rnd() < skill ? 0 : (rnd() - 0.5) * 0.12 / sm), -1, 1); }
    // a slow car boosts on the ground only with a boost to spare for every chasm still ahead (it saves them for the jumps)
    const ahead = GP.filter(g => g.d0 > w.d);
    if (w.air) { if (GP.some(g => w.d > g.d0 - 8 && w.d < g.d0 + 2)) Wp.useBoost(); } // over a chasm, boost in the air (what the nitro hint teaches)
    else if (w.t > 0.8 && w.boosts && S2.land) { // on the land's lake: one boost kept for the next ravine, pressed on the run-up if the car is too slow for it (not by the careless), and never kept while the car dies away
      const near = ahead.length && ahead[0].d0 - w.d < 30 && ahead[0].d0 - w.d > 7;
      if (w.speed < 11 || (near ? skill > 0.5 && w.speed < 24 : w.speed < v0 * 0.6 && w.boosts > Math.min(1, ahead.length))) Wp.useBoost();
    } else if (w.t > 0.8 && w.speed < v0 * 0.6 && w.boosts > ahead.length) Wp.useBoost();
    Wp.step({ steer: u, ...(w.air ? botAir(S2, skill, w) : NO_AIR) }); syncCar(c, w, S2); if (each) each(w); // each: a measuring script's look at every step
    if (simRun.trace && Math.abs(w.t % 1) < phys.STEP) log.push(`t${f(w.t)} d${f(w.d)} x${w.x.toFixed(0)} v${f(w.speed)}${w.air ? ' air' : ''} br${dm.broken.size}`);
    for (const e of Wp.events.splice(0)) {
      if (e.type === 'coin' || e.type === 'crate') k++;
      if (e.type === 'spare') { dm.mend(WHEEL_IDS[e.i]); continue; }
      const hit = hitAmount(e, lv.body, S2.wear, pk);
      if (hit && simRun.onHit) simRun.onHit(e, hit, w, v0); // tuning probes: where the wear comes from
      if (hit) { const res = hitParts(dm, e.p, hit, gh.table.byId);
        for (const r of res) if (r.what === 'break') { breaks.push({ id: r.id, t: w.t }); if (!firstWheel && /^wheel/.test(r.id)) firstWheel = { t: w.t, v: w.speed }; }
        if (res.some(r => r.what === 'break')) Wp.applyEffects(effectsOf(dm.broken)); }
      if (e.type === 'scrape') continue;
      else if (e.type === 'splash' || e.type === 'ramp' || e.type === 'fall' || (e.type === 'impact' && e.dv > 6)) log.push(`${e.type}@${f(w.d)} x${w.x.toFixed(1)} s${f(w.speed)}${e.dv ? ' dv' + f(e.dv) : ''}`);
    }
  }
  log.push(`END d${f(w.dMax)} x${w.x.toFixed(1)} up${w.up.toFixed(1)} t${f(w.t)} boosts${w.boosts}`);
  const inc = progress.incomeK(n), cps = []; for (let i = 0; i < S2.cps.length; i++) if (w.dMax >= S2.cps[i].d) cps.push(i);
  const pay = { coins: k * Math.floor(coinValue(n) * inc * pk.pickK), distCoins: Math.floor(Math.floor(w.dMax) * inc * pk.distK),
    cpCoins: cps.length * tree.chestCoins(S2.goal, inc, pk), cps, just };
  const res = { dist: w.dMax, ...pay, cleared: w.cleared, t: w.t, tCrawl: w.tCrawl, v0, sunk: !!w.sunk, burnt: !!w.burnt, fell: !!w.fell, knock: Wp.maxKnock, dmg: dm.total, broken: [...dm.broken], boostsLeft: w.boosts, breaks, firstWheel };
  if (!reuse) Wp.free(); return res;
}
simRun.worlds = {};
simRun.freeWorlds = () => { for (const n in simRun.worlds) { simRun.worlds[n].W.free(); delete simRun.worlds[n]; } };
window.__car3d = { THREE, damage, snowData, volcanoData, cityData, spaceData, botSteer, finger, coinGeo, coinMat, get aim() { return aim; }, carGroup, get steerIn() { return steerIn; }, setSteer: v => { steerIn = v; }, setAir: v => { airIn = v; }, get airIn() { return airIn; }, items, phys, cars, places, tree, regions, getPlaceStage, get packs() { return PACKS; }, loadPack, packOf, get landmark() { return landmark; }, get land() { return land; }, get camp() { return camp; }, mapCam, mapScene, get mapInfo() { return { t: mapT, from: mapFrom, to: mapTo }; }, sling, bands, slingBase, slingLook, moverDrawn: i => moverObjs[i] ? moverObjs[i].getWorldPosition(new THREE.Vector3()) : null, get RAPIER() { return RAPIER; }, get carShape() { return carShape; }, get state() { return state; }, get D() { return D; }, get car() { return car; }, get fps() { return fps; }, get S() { return S; }, get Wd() { return Wd; }, get dispPoints() { return dispPoints; }, get hud() { return hudGeo; }, simRun, stats, cost, PARTS, goalFor, MAX_LV, renderer, scene, getStage, THREE, world, items, saveKey: SAVE_KEY,
  get carType() { return carModel && carModel.type; }, get carModel() { return carModel; }, nextStage, stages,
  goStage(n) { D.stage = n; D.cp = []; D.lv = regions.carAt(D.lv, 0, n, perks, MAX_LV); nextStage(); }, // test hook: start stage n with a new car
  checkMarks, get perks() { return perks; }, get cpPassed() { return D.cp; }, get lastPay() { return lastPay; }, get earned() { return earned; },
  setTree(t) { D.tree = cleanTree(t); perks = tree.perksOf(D.tree); persist(); buildSling(); play.refresh(D.tree); }, play, mendPart, breakPart: id => breakOff(partById[id]), partOf: id => partById[id], get kitT() { return kitT; }, startEnding, leaveEnding, normalize, get ending() { return ending; }, get endingBuilt() { return endBuilt; }, get endingReady() { return endingReady(); }, get makeEnding() { return endMaker; }, set makeEnding(f) { endMaker = f; endBuild = null; }, draw() { draw3D(); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H); drawUI(); }, // test hook: a tree as if bought
  treeLayout: (w, h) => tree.treeLayout(w, h), treeTap, drawHUD() { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H); drawUI(); }, openTree, closeTree, get treeShown() { return treeView.shown(); }, treeValue: (id, tr) => valueOf(id, tr, D, S), launchSpeed: () => { const v = (Wd.body || Wd.chassis).linvel(); return Math.hypot(v.x, v.z); }, pickCoin,
  aimAt(phase) { aimT0 = T - phase * tree.JUST_CYCLE; }, release(yaw, pow) { return release(yaw, pow); }, get justRing() { return !!perks.just; }, // test hooks: the Just release clock
  reloadSave() { D = loadSave(); perks = tree.perksOf(D.tree); dispCoins = D.coins; syncPoints(); nextStage(); }, // test hook: what a page reload reads
  clearForTest() { car = newCar(); car.cleared = true; if (Wd) Wd.car.cleared = true; state = 'fly'; endRun(); }, // test hook: a cleared run of 0 m (the world's car too, so the result screen goes on to the clear screen)
  carParts, effectsOf, tune, progress, materials, tryUp, repairCar, clearBonusOf: progress.clearBonusOf, get dmg() { return dmg; }, get dentMeshes() { return dentMeshes.map(d => d.o); }, toReady, updCarParts,
  get hint() { return hint; }, hintAt, layout, get camera() { return camera; }, previewFromHash, get falls() { return falls; }, get lastDist() { return lastDist; },
  rushAir: () => airK, frames(n, dt) { for (let i = 0; i < n; i++) update(dt); }, launch(yaw, pow) { doLaunch(yaw, pow); },
  testHit(p, amount) { const n = new THREE.Vector3(0, 0.7, 0).sub(new THREE.Vector3(...p)).normalize().toArray(); return applyHit(p, n, amount); } };

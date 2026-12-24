// Balance for car3d: material tiers, what each part's level does, prices, goals and the clear bonus.
// Pure numbers (and the stage map): the physics, the game, the simulator and node tests all share this one copy.
import { stageInfo } from './regions.js';
// lv is always {engine, tire, handle, nitro, body}.

export const TIERS = ['paper', 'wood', 'stone', 'iron', 'steel', 'gold', 'diamond', 'dark'];
// -1: not fitted; then a new material every 5 levels (1-5 paper ... 36-40 dark matter)
export const tierOf = level => level <= 0 ? -1 : Math.min(7, Math.floor((level - 1) / 5));

// knobs the progression simulator can turn (window.__car3d.tune)
export const TUNE = {
  priceA: 0.35, priceP: 3, priceC0: 0.8, // the part-price level curve (curveOf)
  goalK: 0.12, goalCap: 1600, // each stage's goal grows from its place's goal, up to the cap
  bonusK: 2, bonusStage: 0.15, // clear bonus: bonusK goals, growing with the stage
};

// How much of a first-region level one more level is worth, region by region: every land asks more of a car than the one
// before, so the same strength takes a higher material there (iron at the end of the wasteland, steel in the snow, gold on the
// volcano, then diamond and dark matter), and each level is that much cheaper. The very first stage counts in full.
export const LEVEL_K = [0.85, 0.68, 0.43, 0.4, 0.37];
const levelK = n => { const { ri, si } = stageInfo(n); return ri + si ? LEVEL_K[ri] : 1; }, effL = (l, k) => l <= 1 ? l : 1 + (l - 1) * k;
// the levels as the curves below count them on stage n (the physics, the damage and the numbers shown take these); the
// boosts, which can be counted on the car, go by the levels bought
export function effOf(lv, n) { const k = levelK(n), out = {}; for (const p in lv) out[p] = effL(lv[p], k); out.boosts = boostsOf(lv); return out; }

// the level a part needs on stage n to be worth what level l was when every level counted in full
export const levelFor = (l, n, max = 40) => l <= 1 ? l : Math.min(max, 1 + Math.ceil((l - 1) / levelK(n) - 1e-9));

// Every curve grows over all 40 levels: level 1 is weak, and the top levels still count.
export const vmaxOf = lv => 22 + 0.65 * lv.engine; // launch speed at full pull (m/s)
export const rollOf = lv => lv.tire > 0 ? 0.12 + 0.18 * Math.pow(0.95, lv.tire - 1) : 0; // rolling-resistance coefficient
// wheel friction slip: grip in bends, on tilted ground and under braking. Mostly the tires' now (the handle keeps a share
// and the steering angle): a bend needs both, the angle to point the car and the grip to make it go there
export const slipOf = lv => 0.7 + 0.075 * lv.tire + 0.03 * lv.handle;
// Tires as running gear: u runs 0 (tire 0 or 1) to 1 (tire 40)
const tireU = lv => lv.tire <= 1 ? 0 : (Math.min(40, lv.tire) - 1) / 39;
// wheel radius factor: bigger wheels with every level, 1.35x at 40 (low logs and steps pass under a big-wheeled car)
export const wheelKOf = lv => 1 + 0.35 * Math.pow(tireU(lv), 0.8);
// suspension from the car's own (cars.js shape.susp) and the tire level: short and harsh at first (the car bucks over
// ripples, slams into the bump stop), long and soft at the top (it glides), and the rest length grows (ride height)
export function suspFor(base, lv) {
  const u = tireU(lv);
  return { rest: base.rest + 0.1 * Math.pow(u, 0.8), travel: base.travel * (0.55 + 0.9 * u), stiffness: base.stiffness * (1.5 - 0.6 * u),
    compression: base.compression * (0.45 - 0.2 * u), relaxation: base.relaxation * (0.5 + 0.8 * u), maxForce: base.maxForce * (1 + 0.5 * u) };
}
// a surface's grip after the tires: good tires bite into loose and slippery ground (sand and scree included)
// bare ice (the player: slippery, the engine hardly needed, the tires and the handle what counts): next to no hold but what the
// tires' studs and a sure hand at the wheel win back
export const iceGripOf = (lv, base) => base - 0.01 + 0.34 * (1 - Math.pow(0.97, lv.tire)) + 0.2 * (1 - Math.pow(0.955, lv.handle));
export const surfGripOf = (sf, lv) => sf.icy ? iceGripOf(lv, sf.grip) : sf.grip >= 1 ? sf.grip : sf.grip + (1 - sf.grip) * 0.75 * (1 - Math.pow(0.93, lv.tire));
// climbing a loose rise: the wheels spin and the car bleeds speed, more the steeper and looser it is. rise: tan of the
// climb along the motion. Good tires keep their bite, except in soft sand and scree (the engine's and the body's places)
export const CLIMB_K = 3;
// cornering stiffness: how much of a sideways slide the tires stop each step (the rest drifts). Weak tires creep wide in
// bends and down tilted ground even below their grip limit; 1 from tire 40
export const sideStiffOf = lv => 0.06 + 0.94 * Math.sqrt(tireU(lv));
// the feel step: how hard a tire can push sideways, as a share of the load on it (a friction coefficient): 0.55 for the
// first tire, 1.2 at tire 40; the ground's grip multiplies it (surfGripOf)
export const tireMuOf = lv => lv.tire ? 0.55 + 0.65 * Math.pow(tireU(lv), 0.7) : 0;
// the air (the player: "上下は姿勢制御、左右は地上と同じくらいの方向制御"). Up and down: how fast the finger tips the nose, 90 deg/s at
// handle 1, 240 at 40 (rad/s); the tree adds 30/60/90 (tree.js)
export const airRateOf = lv => lv.handle ? (90 + 150 * (Math.min(40, lv.handle) - 1) / 39) * Math.PI / 180 : 0;
// left and right: how fast the flight turns at speed v (rad/s, right +), as fast as the wheels would turn it on the ground: by
// their angle over the wheelbase, up to the tires' grip (measured on a flat strip: within a few deg/s of the real thing). The
// tree's Air control (extra, its rad/s) adds a share, and turns a car with no handle at all
export function airTurnOf(lv, v, steer, extra = 0) {
  const s = Math.min(1, Math.abs(steer)), bend = v * Math.tan(s * steerMaxOf(lv)) / 2.5, grip = 9.8 * Math.max(0.55, tireMuOf(lv)) / Math.max(3, v);
  return Math.sign(steer) * (Math.min(bend, grip) + 0.15 * s * extra * Math.min(1, v / 8));
}
// rough ground: how much of the jolting a wheel takes out of the car's speed (short harsh springs: all of it)
export const bumpOf = lv => 1 - 0.85 * Math.sqrt(tireU(lv));
export const climbOf = (sf, rise, lv) => rise <= 0 || sf.roll < 0.05 ? 0 : CLIMB_K * rise * sf.roll * (sf.tireHelps ? Math.pow(0.9, Math.max(0, lv.tire - 1)) : 1);
// full lock (rad): no steering wheel, no steering; level 1 about 2 degrees, level 40 about 14. A bend's apex needs
// 2.8 / tan(lock) metres (the mountain pass builds its bends from this)
export const steerMaxOf = lv => lv.handle ? 0.03 + 0.21 * Math.pow((Math.min(40, lv.handle) - 1) / 39, 1.2) : 0;
export const boostsOf = lv => lv.boosts ?? (lv.nitro ? Math.min(5, 1 + Math.floor(lv.nitro / 10)) : 0); // one more every 10 levels
export const burnOf = lv => 0.8 + 0.02 * lv.nitro; // seconds per boost
export const thrustOf = lv => 13 + 0.4 * lv.nitro; // boost push, per kg (m/s^2)
export const AIM = { yaw: 0.42, over: 0.2 }; // the widest angle (rad), and how much further than straight back the band stretches there
// the pull -> { pow, yaw }: dx, dy how far the finger went (dy down), full: how far is a full pull straight back. The whole
// length of the pull counts, and the wider the angle the more of it there is: up to 1 + AIM.over
export function aimOf(dx, dy, full) {
  const yaw = Math.max(-AIM.yaw, Math.min(AIM.yaw, dx / full * 0.55)), top = 1 + AIM.over * Math.abs(yaw) / AIM.yaw;
  return { yaw, pow: dy <= 0 ? 0 : Math.min(top, Math.min(Math.hypot(dx, dy), dy * 2.5) / full) };
}
export const ARMOR = { a: 0.025, b: 0.0036 }; // (mutable, for tuning)
export const armorOf = b => 1 / (1 + ARMOR.a * b + ARMOR.b * b * b); // multiplies the damage of every hit
// a surface's extra rolling resistance after the tires: good tires ride over gravel and mud, not over soft sand
// ...and no tire rides over deep snow either: there a strong engine ploughs through
export const surfRollOf = (sf, lv) => sf.tireHelps ? sf.roll * Math.pow(sf.ease || 0.86, lv.tire) /* (ease: ground that good tires get the better of more slowly) */ : sf.engineHelps ? sf.roll * Math.pow(0.93, lv.engine)
  : sf.handleHelps ? sf.roll * Math.pow(0.9, lv.handle) : sf.roll; // (the bob run's walls: a car that steers well carves along them, one that does not scrubs)
// on the pass's snow the engine drives the car on (sf.pull): it takes this much off the hill (rise: tan of the climb) and the
// tires' rolling, never more than the two
export const pullOf = (sf, rise, lv) => sf.pull ? Math.min(Math.max(0, rise) + rollOf(lv), 0.008 * lv.engine) : 0;

// Per stage: the goal (m) and the clear bonus. tests/calibrate.js measures them so that the stage's target
// car (its key part at the level the tier ladder wants, the other parts about half that) reaches the goal on a good run,
// and buying that car takes about the stage's target number of runs; the bonus buys about three first levels of the next
// car. Regenerate after changing the physics, the places or the part curves. Past the table, a stage repeats its place's
// row from the last lap, a little longer and dearer each lap.
// <calibrated>
export const STAGES = [
  { goal: 130, bonus: 300 }, // 1 track: engine K 5, others 2; 97 coins a run; 2.75 runs
  { goal: 300, bonus: 801 }, // 2 washboard: tire K 13, others 6; 151 coins a run; 18.82 runs
  { goal: 400, bonus: 1841 }, // 3 hairpins: handle K 10, others 4; 208 coins a run; 11.82 runs
  { goal: 520, bonus: 723 }, // 4 riverjumps: nitro K 11, others 5; 472 coins a run; 6.9 runs
  { goal: 650, bonus: 427 }, // 5 rockfall: body K 11, others 5; three boulders and the stone fields (after the review): goal 150
  { goal: 420, bonus: 400 }, // 6 lake
  { goal: 520, bonus: 300 }, // 7 bobrun
  { goal: 656, bonus: 400 }, // 8 glacier
  { goal: 660, bonus: 500 }, // 9 snowpass
  { goal: 800, bonus: 900 }, // 10 avalanche
  { goal: 520, bonus: 700 }, // 11 lavariver
  { goal: 600, bonus: 600 }, // 12 blackbeach
  { goal: 660, bonus: 700 }, // 13 seacliff
  { goal: 780, bonus: 800 }, // 14 lavastair
  { goal: 840, bonus: 3000 }, // 15 crater
  { goal: 700, bonus: 3000 }, // 16 overpass
  { goal: 700, bonus: 3000 }, // 17 downtown
  { goal: 720, bonus: 3000 }, // 18 arcade
  { goal: 760, bonus: 3000 }, // 19 oldtown
  { goal: 900, bonus: 3000 }, // 20 avenue
  { goal: 620, bonus: 2500 }, // 21 skybridge
  { goal: 780, bonus: 2500 }, // 22 skyisles
  { goal: 1400, bonus: 2500 }, // 23 craters
  { goal: 860, bonus: 2500 }, // 24 rille
  { goal: 1020, bonus: 2500 }, // 25 meteorrun
];
// </calibrated>
// the part levels a typical player's car has on arriving at each place of the region (tests/sim4.js; index 0: the region's
// first place, a new car): what a save from before the car was carried on is raised to (game.js fromV9)
export const ARRIVE = [{ engine: 0, tire: 0, handle: 0, nitro: 0, body: 0 }, { engine: 4, tire: 2, handle: 1, nitro: 1, body: 1 }, { engine: 8, tire: 12, handle: 8, nitro: 7, body: 7 },
  { engine: 9, tire: 13, handle: 12, nitro: 9, body: 9 }, { engine: 13, tire: 14, handle: 13, nitro: 14, body: 12 }];
export function stageRow(stage) {
  const L = STAGES.length; if (!L) return null;
  if (stage <= L) return STAGES[stage - 1];
  const i = (stage - 1) % L, k = Math.ceil((stage - 1 - i) / 5), r = STAGES[i];
  return { goal: r.goal, bonus: Math.round(r.bonus * Math.pow(1.1, k)) };
}
// Prices depend on the place and the part's level, never on the lap (the player: "値段上げなくていいよ"): one factor per
// place (calibration knobs, tests/calibrate.js; the quarry's pins stage 1's prices) times one level curve.
export const placeAt = n => stageInfo(n).place;
// (the old places' factors stay for the tests that build them by name; the wasteland's until world Task 10 measures them)
export const PLACE_PRICE = { quarry: 0.201, dunes: 0.316, pass: 0.419, canyon: 0.447, slope: 0.301,
  track: 0.201, washboard: 0.24, hairpins: 0.24, riverjumps: 0.24, rockfall: 0.4, lake: 2.8, bobrun: 2.8, glacier: 2.8, snowpass: 2.8, avalanche: 2.8, lavariver: 14, blackbeach: 14, seacliff: 14, lavastair: 14, crater: 14, overpass: 44, downtown: 44, arcade: 44, oldtown: 44, avenue: 44, skybridge: 130, skyisles: 130, craters: 130, rille: 130, meteorrun: 130 }; // the connected wasteland: about one price for the region, since the car is carried through it; its last place dearer
export const curveOf = l => Math.pow(1 + TUNE.priceA * l, TUNE.priceP) + TUNE.priceC0;
// discount: the tree's Garage discount (0 to 0.2)
export const cost = (base, l, stage, discount = 0) => { const k = l < 1 ? 1 : levelK(stage); return Math.round(base * PLACE_PRICE[placeAt(stage)] * curveOf(effL(l, k)) * k * (1 - discount)); }
// Money grows 1.1x a stage ("お金は1.1倍ずつステージごとに伸ばす"): every coin earned on stage n is worth this many
// stage-1 coins (metres, pickups, crates, checkpoint coins, the clear bonus)
export const incomeK = n => Math.pow(1.1, n - 1);
// big numbers short: 12.3k, 123k, 4.5M, 6.7B, 8.9T, then 2.0e+15
export function fmtNum(n) {
  if (n < 10000) return String(n);
  if (n >= 1e15) return n.toExponential(1);
  const units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'k']];
  for (const [u, s] of units) if (n >= u) { const v = n / u; return (v < 100 ? v.toFixed(1) : v.toFixed(0)) + s; }
  return String(n);
}
// placeGoal: the place's own goal, for stages the table does not cover yet (before the first calibration)
export const goalFor = (stage, placeGoal) => { const r = stageRow(stage); return r ? r.goal : Math.round(Math.min(TUNE.goalCap, placeGoal * (1 + TUNE.goalK * (stage - 1))) / 10) * 10; };
export const clearBonusOf = (stage, goal) => { const r = stageRow(stage); return r ? r.bonus : Math.round(TUNE.bonusK * goal * (1 + TUNE.bonusStage * (stage - 1))); };
export const coinValue = stage => 3 + 3 * stage;

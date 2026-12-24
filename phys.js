// Physics for car3d: one Rapier world per stage, built from the stage data (road centre line, gaps, ramps, obstacles).
// Knows nothing about rendering. Car space: front is -z, up is +y, origin on the ground under the middle of the wheelbase.

export const STEP = 1 / 60;
const AIR_SPIN_T = 0.25, AIR_HOLD_T = 0.1, AIR_CTRL_T = 0.06, // (a car that can be tipped stops where it is let go)
  LAND_LEVEL = Math.cos(10 * Math.PI / 180); // air control's time constant (s); a level landing
// seconds: a car still rolling then is braked, and the run ends 4 s later. 46, and longer on a long stage of the land (518 m: 72 s; its good runs
// take 33-61 s)
export const runLimit = S => S.land ? Math.max(46, Math.min(75, S.goal / 7.2)) : 46;
// the quick stop: a car on the ground that has slowed under CRAWL_V (m/s) brakes at STOP_A (m/s^2) with its wheels locked;
// the run ends once it is still (under STILL_V for 0.15 s) or CRAWL_MAX s after the brake came on. No long crawl to the end.
export const JET_H = 9;
export const CRAWL_V = 5, STOP_A = 7, STILL_V = 0.4, CRAWL_MAX = 2.2;
// ...but not on a way down steeper than DOWN_GRADE: there a slowed car on its wheels rolls off again by itself, so the brake gives
// it DOWN_WAIT s to. (The tires' rolling drag, which keeps runs on the flat short, would hold it on a 20% hill: on such a way down
// it fades to DOWN_ROLL of itself for a car slower than DOWN_V m/s.)
const clamp01 = v => Math.max(0, Math.min(1, v));
const DOWN_GRADE = 0.12, DOWN_WAIT = 2.5, DOWN_ROLL = 0.1, DOWN_V = 22;
// wear: the hull dragged over the ground takes SCRAPE_K per m/s per second; a car on two bare hubs or fewer wheels grinds
// to a halt at GRIND_A m/s² on top of what the hubs drag
export const SCRAPE_K = 0.02, GRIND_A = 9;
const BRAKE_WHEEL = 40, ROLL_GRACE = 0.5; // wheel brake while stopping; after a roll-back the brake waits this long (s)
import { SURF, ROW_D } from './places.js';
import { vmaxOf, rollOf, slipOf, steerMaxOf, boostsOf, burnOf, thrustOf, surfRollOf, wheelKOf, suspFor, surfGripOf, climbOf, sideStiffOf, bumpOf, tireMuOf, airRateOf, airTurnOf, pullOf, AIM } from './progress.js';
export { vmaxOf, rollOf, steerMaxOf, boostsOf }; // the curves live in progress.js
import { EMPTY_PERKS } from './tree.js'; // the player's skill tree: perks at launch (speed, just release, extra boost) and in flight
const G = 9.8;
// where the weight is less (S.grav, or S.gravAt(d) along the way) the wheels press less on the ground; a part of the lost grip is given back
// (LOW_HOLD at a third of the weight), or nobody could steer there. The rolling resistance does not follow the weight: that is the land's to say (heavy).
const LOW_HOLD = 1.7, LOW_G = 3.3, gravOf = (S, d) => S.gravAt ? S.gravAt(d) : S.grav ?? G;
// collision groups: membership << 16 | filter
const GW = 1, GCAR = 2, GOBS = 4, GDEB = 8, GWALL = 16, GLOG = 32, GHUMP = 64; // GWALL: the invisible side walls and rock faces; GLOG: logs (what the hull hits);
// GHUMP: the smooth ramp over each log that only the wheels' rays see (a ray-cast wheel meeting a log's round face would be shoved back as by a wall)
const groups = (member, filter) => (member << 16) | filter;
export const GROUP = { world: groups(GW, 0xffff), wall: groups(GWALL, 0xffff), log: groups(GLOG, GCAR | GOBS | GDEB), hump: groups(GHUMP, GCAR),
  car: groups(GCAR, GW | GOBS | GWALL | GLOG), obstacle: groups(GOBS, GW | GCAR | GOBS | GWALL | GLOG), soft: groups(GOBS, GW | GOBS | GWALL | GLOG), debris: groups(GDEB, GW | GWALL | GLOG),
  wheelRays: groups(GCAR, 0xffff & ~GWALL & ~GLOG) }; // the wheels' suspension rays skip walls (a car leaning on a wall slides along it instead of driving up it) and logs (they ride the log's ramp)

let RAPIER = null;
export async function initPhysics() {
  // loaded here, not at the top: the 4 MB library must not hold up the game code and its loading screen
  if (!RAPIER) { const R = (await import('./vendor/rapier.js')).default; await R.init(); RAPIER = R; }
  return RAPIER;
}

// where a car of the stage is at time t (road coordinates)
// road coordinates {d, x} of a world point, searching +-8 m around dGuess (the centre line is sampled every metre)
const upOf = q => ({ x: 2 * (q.x * q.y - q.w * q.z), y: 1 - 2 * (q.x * q.x + q.z * q.z), z: 2 * (q.y * q.z + q.w * q.x) }); // a body's local +y in the world

export function locate(R, px, pz, dGuess) {
  const DM = -R.f(0), c = Math.floor(R.f(dGuess)), i0 = Math.max(0, c - 8), i1 = Math.min(R.N - 2, c + 8);
  let best = i0, bd = Infinity;
  for (let i = i0; i <= i1; i++) { const dx = px - R.px[i], dz = pz - R.pz[i], q = dx * dx + dz * dz; if (q < bd) { bd = q; best = i; } }
  // slide along the tangent from the nearest sample (twice: the second pass corrects for the bend)
  let d = best + DM;
  for (let k = 0; k < 2; k++) { const t = R.TH(d), ex = px - R.at(R.px, d), ez = pz - R.at(R.pz, d); d -= ex * Math.sin(t) + ez * Math.cos(t); }
  const t = R.TH(d), ex = px - R.at(R.px, d), ez = pz - R.at(R.pz, d);
  return { d, x: ex * Math.cos(t) - ez * Math.sin(t) };
}

// The closed stretches of side wall, shared by the physics and the drawing: [{ sd, ds }], a row every metre from the
// road's first whole metre (as the ground's rows: the wall's top follows rough ground as the drawn rail does), an open
// side (places.js S.open) ending a stretch; a stretch needs two rows
export function wallRuns(S) {
  const R = S.road, D0 = Math.ceil(-R.f(0)), D1 = Math.floor(R.len - 1), out = [];
  for (const sd of [-1, 1]) {
    let cur = null;
    for (let d = D0; d <= D1; d += 1) {
      if (S.open(d, sd)) { if (cur && cur.ds.length > 1) out.push(cur); cur = null; continue; }
      (cur || (cur = { sd, ds: [] })).ds.push(d);
    }
    if (cur && cur.ds.length > 1) out.push(cur);
  }
  return out;
}
export function createStageWorld(RAP, S, shape) {
  const R = S.road, world = new RAP.World({ x: 0, y: -gravOf(S, 0), z: 0 });
  world.timestep = STEP;
  const wp = (d, x, y) => { const t = R.TH(d), c = Math.cos(t), s = Math.sin(t); return [R.at(R.px, d) + x * c, y, R.at(R.pz, d) - x * s]; };
  const kinds = new Map(); // collider handle -> what it is (W.kindOf): what the hull touches decides wear (scraping) and tests
  const addStatic = (desc, kind = 'ground') => { const c = world.createCollider(desc.setCollisionGroups(GROUP.world).setFriction(0.9)); kinds.set(c.handle, kind); return c; };
  const DM = -R.f(0), D0 = Math.ceil(DM), D1 = Math.floor(R.len - 1); // DM: d of the first road sample
  const inGap = (a, b) => S.gaps.some(g => b > g.d0 && a < g.d1);
  // ground height at (d, x): the open ground of a place (places.js)
  const ground = (d, x) => S.groundAt(d, x);
  const W1 = S.wall + 1, cols = S.cols ? S.cols.slice() : []; if (!S.cols) for (let x = -W1; x <= W1 + 1e-6; x += 1) cols.push(x);
  if (S.landW) for (let x = W1 + 2; x <= W1 + S.landW + 1e-6; x += 2) { cols.push(x); cols.unshift(-x); } // solid land past the rail // 1 m across: the ground drawn and the ground driven on stay within a centimetre

  // road surface, one trimesh: strips of quads between consecutive 1 m samples
  {
    const V = [], I = [];
    // a row every metre, plus exact rows where each river gap starts and ends (else the road stops short of the bank)
    const ds = []; for (let i = 0; D0 + i * ROW_D <= D1; i++) ds.push(D0 + i * ROW_D); // a row every ROW_D (the drawn ground has the same rows)
    for (const g of S.gaps) for (const d of [g.d0, g.d1]) if (d > D0 && d < D1 && !ds.includes(d)) ds.push(d);
    ds.sort((a, b) => a - b);
    let prev = null, dPrev = null;
    for (const d of ds) {
      const row = [];
      for (const x of cols) { row.push(V.length / 3); V.push(...wp(d, x, S.groundAt(d, x))); } // a grid over the open ground
      if (prev && prev.length === row.length && !inGap(dPrev, d)) for (let c = 0; c < row.length - 1; c++) { const a = prev[c], b = prev[c + 1], e = row[c], f = row[c + 1]; I.push(a, b, e, b, f, e); } // counter-clockwise seen from above: faces up
      prev = row; dPrev = d;
    }
    const flags = RAP.TriMeshFlags.FIX_INTERNAL_EDGES | RAP.TriMeshFlags.MERGE_DUPLICATE_VERTICES;
    addStatic(RAP.ColliderDesc.trimesh(new Float32Array(V), new Uint32Array(I), flags));
  }
  // side walls: one trimesh per closed stretch of each side (wallRuns: an open side, a pass's drop, has none); the drawing
  // puts a rail or a rock face on each of the same stretches
  { const hw = S.wallH ?? 40; // tall enough that a car riding up a wall, or flying off a crest at top speed, cannot get over it
    for (const run of wallRuns(S)) {
      const V = [], I = [], sd = run.sd;
      run.ds.forEach((d, k) => {
        const X = sd * (S.face ?? S.wall), h = S.groundAt(d, X); V.push(...wp(d, X, h - 1), ...wp(d, X, h + hw)); // a pass's rock face stands just past the road
        if (k) { const a = (k - 1) * 2, b = a + 1, c = a + 2, e = a + 3; if (sd > 0) I.push(a, b, c, b, e, c); else I.push(a, c, b, b, c, e); } // both face the road
      });
      const c = addStatic(RAP.ColliderDesc.trimesh(new Float32Array(V), new Uint32Array(I)), 'wall'); c.setFriction(WALL_FRICTION); c.setCollisionGroups(GROUP.wall); // slippery: a car that glances off keeps going
    }
  }
  // river banks: vertical faces at both ends of every gap
  // (triangle meshes are one-sided: each face points at the side the car comes from)
  for (const g of S.gaps) for (const d of [g.d0, g.d1]) {
    const xs = cols, V = [], I = [];
    for (const x of xs) V.push(...wp(d, x, S.water - 1), ...wp(d, x, S.groundAt(d, x)));
    for (let c = 0; c < xs.length - 1; c++) { const a = 2 * c, b = a + 2, e = a + 1, f = a + 3; I.push(...(d === g.d1 ? [a, b, e, b, f, e] : [a, e, b, b, e, f])); } // far bank faces back, near bank faces the water
    addStatic(RAP.ColliderDesc.trimesh(new Float32Array(V), new Uint32Array(I)), 'bank');
  }
  // a dry river bed's floor (places.js gap.floor): flat and solid between the banks, as wide as the ground grid, as drawn
  for (const g of S.gaps) if (Number.isFinite(g.floor)) {
    const V = [], I = [], xs = [cols[0], cols[cols.length - 1]];
    for (let d = g.d0 - 0.5; d <= g.d1 + 0.5 + 1e-6; d += 1) for (const x of xs) V.push(...wp(Math.min(d, g.d1 + 0.5), x, g.floor));
    for (let k = 0; (k + 1) * 2 < V.length / 3; k++) { const a = 2 * k, b = a + 1, c = a + 2, e = a + 3; I.push(a, b, c, b, e, c); } // faces up, as the ground's rows (the wheels' rays see only that side)
    addStatic(RAP.ColliderDesc.trimesh(new Float32Array(V), new Uint32Array(I)), 'ground');
  }
  // ramps: wedges, bottom following the road, top rising to h at the far end
  for (const rp of S.ramps) {
    const d0 = rp.d, d1 = rp.d + rp.len, a = rp.x - rp.w / 2, b = rp.x + rp.w / 2;
    // the bottom sits a little under the ground, so the entry edge never stands proud of uneven ground
    const lo = (d, x) => S.groundAt(d, x) - 0.15, h0 = lo(d0, a), h0b = lo(d0, b), h1 = lo(d1, a), h1b = lo(d1, b), top = Math.max(S.groundAt(d1, a), S.groundAt(d1, b)) + rp.h;
    const pts = [...wp(d0, a, h0), ...wp(d0, b, h0b), ...wp(d1, a, h1), ...wp(d1, b, h1b), ...wp(d1, a, top), ...wp(d1, b, top)];
    const c = RAP.ColliderDesc.convexHull(new Float32Array(pts)); if (c) addStatic(c, 'ramp');
  }
  const snaps = []; // what gives way when struck: { k, c, x, z, gone }
  // boulders; the smaller ones of the land roll away when struck, for a price that grows with their size
  for (const k of S.rocks) { const c = addStatic(RAP.ColliderDesc.ball(k.s * 0.85).setTranslation(k.wp.x, k.wp.y + k.s * 0.55, k.wp.z), 'rock'); if (S.land) c.setFriction(0.15); if (k.snap) snaps.push({ k: { ...k, kind: 'rock', r: k.s * 0.8 }, c, x: k.wp.x, z: k.wp.z, gone: false, cost: 0.06 + 0.15 * k.s, hurt: 0.24 + 0.22 * k.s }); }
  // the land spike's solid things (wrecks, posts, buildings, trees): boxes {hx, hy, hz, yaw} or upright posts {r, h}, as drawn
  for (const k of S.solids || []) { const p = wp(k.d, k.x, ground(k.d, k.x) + (k.r ? k.h / 2 - 0.3 : k.up)), c = k.r ? RAP.ColliderDesc.cylinder(k.h / 2 + 0.3, k.r) : k.shell ? RAP.ColliderDesc.convexHull(new Float32Array(k.shell.flat())) : RAP.ColliderDesc.cuboid(k.hx, k.hy, k.hz);
    const col = addStatic(c.setTranslation(p[0], p[1], p[2]).setRotation(yawQuat(R.TH(k.d) + (k.yaw || 0))), k.kind === 'bridge' ? 'deck' : 'rock'); col.setFriction(k.kind === 'bridge' ? 0.9 : k.kind === 'rope' ? 0 : S.land ? 0.15 : 0.4); if (k.snap) snaps.push({ k, c: col, x: p[0], z: p[2], gone: false }); }
  // logs lying across the way: the log itself (a capsule along the road's right axis, its middle 0.85 r over the ground),
  // which the hull hits; and for the wheels a ramp up to the log's top and down again (0.9 m each way)
  for (const k of S.logs || []) {
    const t = R.TH(k.d), sy = Math.sin(t / 2), cy = Math.cos(t / 2), h = Math.SQRT1_2, p = wp(k.d, k.x, ground(k.d, k.x) + 0.85 * k.r);
    addStatic(RAP.ColliderDesc.capsule(Math.max(0.01, k.len / 2 - k.r), k.r).setTranslation(p[0], p[1], p[2]).setRotation({ x: sy * h, y: sy * h, z: cy * h, w: cy * h }), 'log').setCollisionGroups(GROUP.log); // yaw(t) * 90 deg about z
    const top = 1.85 * k.r, flat = 0.6 * k.r, foot = flat + 0.9, a = k.x - k.len / 2, b = k.x + k.len / 2, pts = [];
    for (const x of [a, b]) for (const [u, y] of [[-foot, -0.1], [-foot, 0], [-flat, top], [flat, top], [foot, 0], [foot, -0.1]]) pts.push(...wp(k.d + u, x, ground(k.d + u, x) + y));
    const c = RAP.ColliderDesc.convexHull(new Float32Array(pts)); if (c) addStatic(c, 'hump').setCollisionGroups(GROUP.hump);
  }
  // rock steps: a block w wide and len deep, its flat top h over the ground at its front edge
  for (const k of S.curbs || []) {
    const d0 = k.d, d1 = k.d + k.len, a = k.x - k.w / 2, b = k.x + k.w / 2, top = Math.max(ground(d0, a), ground(d0, b)) + k.h, lo = (d, x) => ground(d, x) - 0.15;
    const pts = [...wp(d0, a, lo(d0, a)), ...wp(d0, b, lo(d0, b)), ...wp(d1, a, lo(d1, a)), ...wp(d1, b, lo(d1, b)), ...wp(d0, a, top), ...wp(d0, b, top), ...wp(d1, a, top), ...wp(d1, b, top)];
    const c = RAP.ColliderDesc.convexHull(new Float32Array(pts)); if (c) addStatic(c, 'curb');
  }
  const W = { world, S, ground, snaps, tBrake: runLimit(S) };
  W.kindOf = c => kinds.get(c.handle) ?? (c.parent() && c.parent().isDynamic() ? 'obstacle' : 'ground');
  addObstacles(RAP, W, wp, kinds);
  addFloats(RAP, W, wp, kinds);
  world.step(); // fills the scene-query structures; nothing moves yet (obstacles start asleep)

  const qFlags = RAP.QueryFilterFlags.ONLY_FIXED !== undefined ? RAP.QueryFilterFlags.ONLY_FIXED : 6;
  // A ray with a direction component of exactly 0 that runs exactly through a shared triangle edge (every whole-metre row
  // on a straight) misses both triangles in Rapier. A 1e-4 tilt avoids that: 0.5 mm of error over a 5 m cast.
  const TILT = 1e-4;
  Object.assign(W, {
    rayDown(d, x) {
      const o = wp(d, x, ground(d, x) + 5), hit = world.castRay(new RAP.Ray({ x: o[0], y: o[1], z: o[2] }, { x: TILT, y: -1, z: TILT }), 400, true, qFlags);
      return hit ? o[1] - hit.timeOfImpact : null; // dir.y is exactly -1, so toi is the drop
    },
    raySide(d, sign) {
      let y = -Infinity; for (const x of cols) y = Math.max(y, S.groundAt(d, x) + 1); // over the highest ground of the row
      const o = wp(d, 0, y), t = R.TH(d), dir = { x: Math.cos(t) * sign + TILT, y: TILT, z: -Math.sin(t) * sign + TILT };
      const hit = world.castRay(new RAP.Ray({ x: o[0], y: o[1], z: o[2] }, dir), 100, true, qFlags);
      return hit ? sign * hit.timeOfImpact : null;
    },
    free() { world.free(); },
  });
  // car parts that broke off: loose boxes that hit the road, walls and river banks only (not the car or the obstacles)
  const debris = [];
  Object.defineProperty(W, 'debrisCount', { get: () => debris.length });
  W.addDebris = (h, p, q, v, av) => {
    const b = world.createRigidBody(RAP.RigidBodyDesc.dynamic().setTranslation(p[0], p[1], p[2]).setRotation(q)
      .setLinvel(v[0], v[1], v[2]).setAngvel({ x: av[0], y: av[1], z: av[2] }).setCcdEnabled(true).setLinearDamping(0.05).setAngularDamping(0.3));
    world.createCollider(RAP.ColliderDesc.cuboid(Math.max(0.04, h[0]), Math.max(0.04, h[1]), Math.max(0.04, h[2])).setDensity(250)
      .setFriction(0.7).setRestitution(0.3).setCollisionGroups(GROUP.debris), b);
    debris.push(b); return debris.length - 1;
  };
  W.debrisPose = (id, oP, oQ) => { const b = debris[id], p = b.translation(), q = b.rotation(); oP.x = p.x; oP.y = p.y; oP.z = p.z; oQ.x = q.x; oQ.y = q.y; oQ.z = q.z; oQ.w = q.w; };
  W.clearDebris = () => { for (const b of debris) world.removeRigidBody(b); debris.length = 0; };
  if (shape) addCar(RAP, W, shape, wp);
  return W;
}

// ---- obstacles: crates, drums, cacti and cones, asleep until hit ----
const BOX = { half: 0.5, mass: 9 }, PIN = { half: 0.55, r: 0.34, mass: 10 }; // look spike: cardboard boxes, plastic barrels
const CRATE = { half: 0.6, mass: 80 }, DRUM = { half: 0.5, r: 0.45, mass: 80 }, CONE = { half: 0.375, r: 0.25, mass: 4, cost: 0.006 }, POST = { half: 0.55, r: 0.11, mass: 30 }, CACTUS = { half: 1.6, r: 0.35, mass: 150 };
const WALL_FRICTION = 0.05;
// the land spike's loose things: fence panels, round bales (axis along the way), tyres lying flat
const LOOSE = { fence: { half: 0.6, hx: 1.2, hz: 0.05, mass: 9 }, rail: { half: 0.6, hx: 1.3, hz: 0.06, mass: 9 }, bale: { half: 0.7, hl: 0.6, mass: 34 }, tyre: { half: 0.11, r: 0.37, mass: 7 }, wreck: { half: 0.62, hx: 0.95, hz: 2.2, mass: 300 },
  cart: { half: 0.55, hx: 0.6, hz: 0.9, mass: 60 }, boat: { half: 0.36, hx: 0.75, hz: 2.0, mass: 90 },
  // the snow country's: curling stones, snowmen, sleds, cut logs, blocks of ice (ends: a long thing's two ends, how far from its middle and how thick)
  curl: { half: 0.15, r: 0.27, mass: 19 }, snowman: { half: 0.65, r: 0.42, mass: 30 }, sled: { half: 0.16, hx: 0.4, hz: 0.85, mass: 14 }, log: { half: 0.26, hl: 1.6, mass: 90, ends: [1.1, 0.4] }, iceblock: { half: 0.52, hx: 0.55, hz: 0.55, mass: 110, gate: 150 },
  stone: { half: 0.5, hx: 0.55, hz: 0.55, mass: 140 },
  // the volcano island's: coconuts, lumps of cinder, columns of basalt
  coco: { half: 0.2, hx: 0.2, hz: 0.2, mass: 4 }, cinder: { half: 0.42, hx: 0.48, hz: 0.48, mass: 60 }, basalt: { half: 0.52, hx: 0.55, hz: 0.55, mass: 120, gate: 160 },
  // the night city's: concrete pipes, bins, boards, vending machines, cafe tables, crates of fireworks, panes of glass, a shop's shutter
  pipe: { half: 0.45, hl: 1.5, mass: 110, ends: [1, 0.45] }, bin: { half: 0.45, r: 0.3, mass: 9 }, board: { half: 0.45, hx: 0.35, hz: 0.2, mass: 8 }, vend: { half: 0.95, hx: 0.5, hz: 0.42, mass: 95 }, table: { half: 0.38, r: 0.5, mass: 12 }, rocket: { half: 0.4, hx: 0.42, hz: 0.42, mass: 12 }, glass: { half: 1.2, hx: 1.2, hz: 0.06, mass: 30 }, shutter: { half: 0.6, hx: 0.94, hz: 0.14, mass: 90, gate: 150 } };
// The land: a hit never stops the car dead (the player: "ヒットストップがでかい"). What stands in the way is struck off ahead of the
// car, just before they meet, and costs it a share of its speed (cost, less for a tough body); hurt: how hard a knock the car
// takes, as a share of its speed. fly: how fast it goes off, up: how high. A thin post or tree (snap) breaks off at its foot.
// poof: it bursts and is gone; glide: it keeps to the ground, turning; anything struck on ice slides on (ICE_MU)
const ICE_MU = 0.05;
const GLIDE_V = [6, 13]; // m/s: on ice (SURF glide) a car slower than the first is held as anywhere, one faster than the second glides
// (poof: the event it goes off as; push: m/s it gives the car)
const STRUCK = { pipe: { cost: 0.1, hurt: 0.3, fly: 0.9, up: 2 }, bin: { cost: 0.02, hurt: 0.05, fly: 1.15, up: 3.6 }, board: { cost: 0.015, hurt: 0.04, fly: 1.2, up: 3.8 }, vend: { cost: 0.09, hurt: 0.24, fly: 0.95, up: 2.2 }, table: { cost: 0.025, hurt: 0.06, fly: 1.1, up: 3.4 }, rocket: { cost: 0, hurt: 0, fly: 0, up: 0, poof: 'rocket', push: 4 }, glass: { cost: 0.02, hurt: 0.06, fly: 0, up: 0, poof: 'glass' }, shutter: { cost: 0.07, hurt: 0.22, fly: 0.95, up: 2.2 },
  coco: { cost: 0.008, hurt: 0.02, fly: 1.3, up: 4.2 }, cinder: { cost: 0.06, hurt: 0.2, fly: 1.0, up: 2.6 }, basalt: { cost: 0.07, hurt: 0.22, fly: 0.95, up: 2.2 }, curl: { cost: 0.02, hurt: 0.05, fly: 1.25, up: 0.2, glide: true }, snowman: { cost: 0.03, hurt: 0.05, fly: 0, up: 0, poof: 'poof' }, sled: { cost: 0.025, hurt: 0.07, fly: 1.1, up: 2.4 }, log: { cost: 0.1, hurt: 0.3, fly: 0.9, up: 2 }, iceblock: { cost: 0.07, hurt: 0.22, fly: 0.95, up: 2.2 },
  box: { cost: 0.02, hurt: 0.05, fly: 1.15, up: 3.6 }, tyre: { cost: 0.02, hurt: 0.06, fly: 1.1, up: 3.2 }, fence: { cost: 0.025, hurt: 0.08, fly: 1.05, up: 3 }, rail: { cost: 0.025, hurt: 0.08, fly: 1.05, up: 3 }, barrel: { cost: 0.045, hurt: 0.14, fly: 1.1, up: 3.4 }, bale: { cost: 0.06, hurt: 0.14, fly: 1.0, up: 2.6 }, cart: { cost: 0.09, hurt: 0.22, fly: 0.95, up: 2.6 }, boat: { cost: 0.08, hurt: 0.2, fly: 1.0, up: 2.6 }, stone: { cost: 0.1, hurt: 0.34, fly: 0.9, up: 2.2 }, wreck: { cost: 0.16, hurt: 0.4, fly: 0.95, up: 2.4 } };
const BLADE_COST = [-1, 0.03, 0.07, 1];
const HYDRANT = { cost: 0.03, lift: 5 }; // (the water throws the car up a little)
const SNAP = { cost: 0.13, hurt: 0.32, v: 5 }, struckCost = (c, body) => c * Math.max(0.5, 1 - 0.03 * body);
// a gate, the thing there is no way round: a frail car is stopped by it, a tough one goes through (how many times its own weight it holds; S.gateAt: so many body levels more on a later land)
const gateHold = body => Math.max(0.5, 6.4 - 0.6 * body);
const HUB_R = 0.13, HUB_DROP = 0.04;
const KNOCK_MAX = 7; // a knock at a wheel is at most this hard (m/s): a crack, a pothole or a hard landing shakes a wheel loose, it is no crash
const HARSH_K = 0.8, JOLT = 30, BEND_MAX = 1.2, JOLT_V2 = 230; // ... and how fast it counts the ground going by (m2/s2: about 15 m/s, faster is no worse) // ... and the most ground bend (1/m) counted as ripples (a washboard's is about 0.65) // how much of the ground's shaking harsh springs pass on; the jolt (m/s2) that knocks a wheel
const BUMP_K = 0.035; // rough ground: speed lost per m/s2 the ground's ripples would shake a wheel up and down at this speed, before the tires' share (bumpOf) // what is left when a wheel comes off, and how much lower that corner sits
// slabs of rock afloat on the lava (S.floats {d, x, hx, hz, y: its top, tilt, wait, v}): each stays up until something stands on it,
// then after `wait` s it goes down at v m/s
const NOTHING = { handle: -1 }, SLAB_H = 0.4, smooth = t => (t = Math.max(0, Math.min(1, t)), t * t * (3 - 2 * t));
function addFloats(RAP, W, wp, kinds) {
  const { world, S } = W, R = S.road, floats = (S.floats || []).map(f => {
    const top = f.y ?? R.H(f.d) - 0.02, p0 = wp(f.d, f.x, top - SLAB_H * Math.cos(f.tilt || 0)), q = pitchQuat(R.TH(f.d), f.tilt || 0), b = world.createRigidBody(RAP.RigidBodyDesc.kinematicPositionBased().setTranslation(...p0).setRotation(q));
    const c = world.createCollider(RAP.ColliderDesc.cuboid(f.hx, SLAB_H, f.hz).setFriction(0.9).setCollisionGroups(GROUP.world), b); kinds.set(c.handle, 'deck'); return { f, b, c, p0, top, t: -1, sw: -1 }; });
  const byC = new Map(floats.map((o, i) => [o.c.handle, i]));
  W.floatOf = c => byC.get(c.handle) ?? -1; W.floats = floats;
  // a slab hung from a crane (sway {dx, s, trigger}): from the trigger on it swings dx m to and fro, once in s seconds
  const swayX = o => o.sw < 0 ? 0 : o.f.sway.dx * Math.sin(2 * Math.PI * o.sw / o.f.sway.s) * Math.min(1, o.sw / 0.8), swayTo = o => { const p = wp(o.f.d, o.f.x + swayX(o), 0); return { x: p[0], y: o.p0[1], z: p[2] }; };
  W.floatsCheck = d => { for (const o of floats) if (o.f.sway && o.sw < 0 && d >= o.f.sway.trigger) o.sw = 0; };
  W.floatVel = i => { const o = floats[i]; return o.f.sway && o.sw >= 0 ? o.b.linvel() : null; };
  // the bridges that open (S.leaves {d0, d1, x, w, a, t, trigger}): a leaf hinged on the near bank; from the trigger on it rises to angle a in t seconds
  const leaves = (S.leaves || []).map(f => { const L = f.d1 - f.d0, h0 = R.H(f.d0), h1 = R.H(f.d1), base = Math.atan2(h1 - h0, L), b = world.createRigidBody(RAP.RigidBodyDesc.kinematicPositionBased()), c = world.createCollider(RAP.ColliderDesc.cuboid(f.w / 2, 0.2, L / 2).setFriction(0.9).setCollisionGroups(GROUP.world), b); kinds.set(c.handle, 'deck'); return { f, L, h0, base, b, tau: -1 }; });
  const leafAng = o => o.tau < 0 ? 0 : o.f.a * smooth(o.tau / o.f.t), leafPose = o => { const a = o.base + leafAng(o), h = o.L / 2, p = wp(o.f.d0 + h * Math.cos(a) + 0.2 * Math.sin(a), o.f.x, o.h0 + h * Math.sin(a) - 0.2 * Math.cos(a) + 0.02); return [{ x: p[0], y: p[1], z: p[2] }, pitchQuat(R.TH(o.f.d0), a)]; }, leafPut = o => { const [p, q] = leafPose(o); o.b.setTranslation(p, true); o.b.setRotation(q, true); }; leaves.forEach(leafPut);
  W.leafA = i => leafAng(leaves[i]); W.leavesCheck = d => leaves.forEach((o, i) => { if (o.tau < 0 && d >= o.f.trigger) { o.tau = 0; W.events.push({ type: 'leaf', i }); } });
  W.floatFelt = i => { const o = floats[i]; if (o.f.sway) return; if (o.t < 0) { o.t = 0; W.events.push({ type: 'float', i }); } };
  W.floatsStep = () => { for (const o of floats) if (o.sw >= 0 && W.car.state !== 'stop') { o.sw += STEP; o.b.setNextKinematicTranslation(swayTo(o)); }
    for (const o of leaves) if (o.tau >= 0 && o.tau < o.f.t + 0.1) { o.tau += STEP; const [p, q] = leafPose(o); o.b.setNextKinematicTranslation(p); o.b.setNextKinematicRotation(q); }
    for (const o of floats) if (o.t >= 0 && o.t < 6) { o.t += STEP; o.b.setNextKinematicTranslation({ x: o.p0[0], y: o.p0[1] - o.f.v * Math.max(0, o.t - o.f.wait), z: o.p0[2] }); } };
  W.floatsReset = () => { for (const o of leaves) if (o.tau >= 0) { o.tau = -1; leafPut(o); } for (const o of floats) if (o.t >= 0 || o.sw >= 0) { o.t = o.sw = -1; o.b.setTranslation({ x: o.p0[0], y: o.p0[1], z: o.p0[2] }, true); } };
  W.floatPose = (i, oP, oQ) => { const p = floats[i].b.translation(), q = floats[i].b.rotation(); oP.x = p.x; oP.y = p.y; oP.z = p.z; if (oQ) { oQ.x = q.x; oQ.y = q.y; oQ.z = q.z; oQ.w = q.w; } return oP; };
}
function addObstacles(RAP, W, wp, kinds) {
  const { world, S, ground } = W, R = S.road, ID = { x: 0, y: 0, z: 0, w: 1 };
  const body = (desc, p, q) => world.createRigidBody(desc.setTranslation(p[0], p[1], p[2]).setRotation(q));
  const attach = (b, cd, mass) => world.createCollider(cd.setMass(mass).setFriction(0.6).setRestitution(0.15).setCollisionGroups(GROUP.obstacle), b);
  const crates = [], cones = [];
  S.crates.forEach((k, e) => { for (let l = 0; l < k.n; l++) {
    const loose = LOOSE[k.kind], drum = k.kind === 'barrel', cactus = k.kind === 'cactus', box = k.kind === 'box', pin = k.kind === 'pin', half = loose ? loose.half : cactus ? CACTUS.half : drum ? DRUM.half : box ? BOX.half : pin ? PIN.half : CRATE.half;
    // a cardboard box sits flat on the slope, turned only a little, with a hair's gap under it and between the layers:
    // boxes that overlap their neighbours or stand upright on the slope push each other off when anything wakes them
    const tilt = box || loose ? Math.atan(ground(k.d + 0.5, k.x) - ground(k.d - 0.5, k.x)) : 0, gap = box || loose ? 0.012 : 0;
    const p = wp(k.d, k.x, ground(k.d, k.x) + half + gap + (k.up || 0) + l * (2 * half + gap)), yaw = R.TH(k.d) + (loose ? (k.kind === 'tyre' ? l * 1.7 + k.x : k.yaw || 0) : box ? ((k.x * 7.3 + l * 2.1) % 0.06) - 0.03 : ((k.x * 7.3 + l * 2.1) % 0.3) - 0.15);
    const q = box || (loose && k.kind !== 'bale') ? pitchQuat(yaw, tilt) : yawQuat(yaw);
    crates.push({ e, l, d: k.d, kind: k.kind, rad: k.kind === 'wreck' ? 1.3 : loose && loose.hx ? loose.hx * 0.9 : 0.5, b: null, p0: p, q0: q, make: () => loose ? (loose.hl ? RAP.ColliderDesc.cylinder(loose.hl, loose.half).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }) : loose.r ? RAP.ColliderDesc.cylinder(loose.half, loose.r) : RAP.ColliderDesc.cuboid(loose.hx, loose.half, loose.hz)) : box ? RAP.ColliderDesc.cuboid(BOX.half, BOX.half, BOX.half) : pin ? RAP.ColliderDesc.cylinder(PIN.half, PIN.r) : cactus ? RAP.ColliderDesc.cylinder(CACTUS.half, CACTUS.r) : drum ? RAP.ColliderDesc.cylinder(DRUM.half, DRUM.r) : RAP.ColliderDesc.cuboid(CRATE.half, CRATE.half, CRATE.half), gate: !!k.gate, mass: loose ? loose.mass : box ? BOX.mass : pin ? PIN.mass : cactus ? CACTUS.mass : drum ? (S.land ? 24 : DRUM.mass) : CRATE.mass });
  } });
  S.cones.forEach((k, i) => { // body at the middle of the cone (or the pass's wooden guard post, taller and heavier); conePose reports the base, where the mesh's origin is
    const C = k.kind === 'post' ? POST : CONE, base = ground(k.d, k.x), p = wp(k.d, k.x, base + C.half), q = yawQuat((k.x * 13.7 + k.d) % 6.28);
    cones.push({ b: null, p0: p, q0: q, half: C.half, make: () => RAP.ColliderDesc.cylinder(C.half, C.r), mass: C.mass });
  });
  const hitCrate = new Set(), hitCone = new Set();
  // the land: what the car is about to meet in this step flies off or breaks (STRUCK, SNAP); f, r: the car's way and its right, p, v: its place and speed
  let heat = 0; // a pile is one crash, not ten: each thing met right after another costs less
  // the blade before the nose (W.blade, tree.js): what costs a car up to BLADE_COST of its speed flies off for nothing
  W.strike = (p, v, body, halfW, halfL) => {
    heat = Math.max(0, heat - 2 * STEP); const most = BLADE_COST[W.blade || 0]; let swept = 0; const FREE = { cost: 0, hurt: 0 }, free = c => { if (c > most) return false; swept++; return true; };
    const sp = Math.hypot(v.x, v.z); if (sp < 3) return null; const fx = v.x / sp, fz = v.z / sp, reach = halfL + sp * STEP * 1.5 + 0.1; let keep = 1, hurt = 0, side = 0, push = 0, lift = 0;
    const meet = (x, y, z, rad) => { const dx = x - p.x, dz = z - p.z, a = dx * fx + dz * fz; if (a < -0.4 || a > reach + rad || Math.abs(y - p.y - 0.5) > 1.5) return null; const s = -dx * fz + dz * fx; return Math.abs(s) < halfW + rad * 0.85 ? s : null; };
    for (const o of crates) { if (o.gate || o.struck) continue; const K0 = STRUCK[o.kind]; let K = K0; if (!K || Math.abs(o.p0[0] - p.x) > 9 && o.b.isSleeping()) continue; const t = o.b.translation(); let s = meet(t.x, t.y, t.z, o.rad);
      const E = LOOSE[o.kind]?.ends || (LOOSE[o.kind]?.hz > 1.9 ? [1.5, 1.15] : null); if (E) { const q = o.b.rotation(), ax = 2 * (q.x * q.z + q.w * q.y), az = 1 - 2 * (q.x * q.x + q.y * q.y); for (const m of [-E[0], E[0]]) s = s ?? meet(t.x + ax * m, t.y, t.z + az * m, E[1]); } // long: its two ends too
      if (s === null) continue;
      if (free(K.cost)) K = { ...K0, ...FREE, fly: K0.fly * 1.2, up: K0.up + 2 };
      o.struck = true; o.b.collider(0).setCollisionGroups(GROUP.debris); // (the car does not meet it twice)
      if (K.poof) { push += K0.push || 0; if (!hitCrate.has(o.e)) { hitCrate.add(o.e); W.events.push({ type: 'crate', i: o.e }); } W.events.push({ type: K.poof, i: o.e, x: t.x, y: t.y, z: t.z, fx, fz, v: sp }); o.b.setTranslation({ x: t.x, y: t.y - 60, z: t.z }, false); o.b.setBodyType(RAP.RigidBodyType.Fixed, false); keep *= 1 - struckCost(K.cost, body) / (1 + heat); heat += 0.6; if (sp * K.hurt > hurt) { hurt = sp * K.hurt; side = s; } continue; }
      if (S.surfAt) { const L = locate(R, t.x, t.z, o.d); if (S.surfAt(L.d, L.x) === 'ice') { const cl = o.b.collider(0); cl.setFriction(ICE_MU); cl.setFrictionCombineRule(RAP.CoefficientCombineRule.Min); } }
      const out = (s >= 0 ? 1 : -1) * (1.2 + 2.2 * Math.min(1, Math.abs(s))) * (o.kind === 'wreck' || o.kind === 'boat' ? 1.6 : 1), k = 0.95 + 0.3 * ((o.e * 7 + (o.l || 0) * 3) % 10) / 10, vf = sp * K.fly * k;
      o.b.setLinvel({ x: fx * vf - fz * out, y: v.y + K.up * k * Math.min(1, sp / 14), z: fz * vf + fx * out }, true); const w = K.glide ? 0 : o.kind === 'wreck' ? 0.9 : o.kind === 'boat' ? 2 : 5 * k; o.b.setAngvel({ x: fz * w, y: K.glide ? 4 : -out * 0.5, z: -fx * w }, true);
      keep *= 1 - struckCost(K.cost, body) / (1 + heat); heat += 0.6; if (sp * K.hurt > hurt) { hurt = sp * K.hurt; side = s; } }
    // a cone flies off at the first touch and the car does not meet it again (it lay under the wheels, lifted the car and struck it over and over)
    for (const o of cones) { if (o.struck || Math.abs(o.p0[0] - p.x) > 9 && o.b.isSleeping()) continue; const t = o.b.translation(), s = meet(t.x, t.y, t.z, 0.3); if (s === null) continue;
      o.struck = true; o.b.collider(0).setCollisionGroups(GROUP.debris); const out = (s >= 0 ? 1 : -1) * (1.2 + 2.4 * Math.min(1, Math.abs(s))), vf = sp * 1.15; o.b.setLinvel({ x: fx * vf - fz * out, y: Math.max(0, v.y) + 4 * Math.min(1, sp / 14), z: fz * vf + fx * out }, true); o.b.setAngvel({ x: fz * 7, y: -out, z: -fx * 7 }, true);
      if (!free(CONE.cost)) { keep *= 1 - struckCost(CONE.cost, body) / (1 + heat); heat += 0.2; } }
    if (sp > SNAP.v) W.snaps.forEach((o, i) => { if (o.gone || Math.hypot(o.x - p.x, o.z - p.z) > reach + 1) return; const s = meet(o.x, p.y + 0.5, o.z, o.k.r); if (s === null) return;
      o.gone = true; o.c.setEnabled(false); W.events.push({ type: 'snap', id: o.k.snap, kind: o.k.kind, d: o.k.d, x: o.k.x, fx, fz, v: sp, s }); if (o.k.kind === 'hydrant') { lift = HYDRANT.lift; keep *= 1 - struckCost(HYDRANT.cost, body); return; } if (free((o.cost || SNAP.cost) / 2)) return; keep *= 1 - struckCost(o.cost || SNAP.cost, body) / (1 + heat); heat += 0.6; if (sp * (o.hurt || SNAP.hurt) > hurt) { hurt = sp * (o.hurt || SNAP.hurt); side = s; } });
    if (swept) W.events.push({ type: 'swept', n: swept });
    return keep < 1 || push || lift ? { keep: keep + push / sp, hurt, side, lift } : null;
  };
  // the shock wave of a landing at p: what lies loose within r flies outward, small trees within a part of it go down
  W.blast = (p, r) => {
    const go = (o, k) => { const t = o.b.translation(), dx = t.x - p.x, dz = t.z - p.z, l = Math.hypot(dx, dz); if (l > r || Math.abs(t.y - p.y) > 3) return false; const f = (1 - 0.6 * l / r) * k, q = l || 1; o.b.setLinvel({ x: dx / q * 9 * f, y: 6.5 * f, z: dz / q * 9 * f }, true); o.b.setAngvel({ x: dz / q * 5, y: 0, z: -dx / q * 5 }, true); return true; };
    for (const o of crates) if (!o.gate && !o.struck && STRUCK[o.kind] && !STRUCK[o.kind].poof && go(o, o.kind === 'wreck' || o.kind === 'boat' ? 0.5 : 1)) { o.struck = true; o.b.collider(0).setCollisionGroups(GROUP.debris); }
    for (const o of cones) if (!o.struck && go(o, 1)) { o.struck = true; o.b.collider(0).setCollisionGroups(GROUP.debris); }
    for (const o of W.snaps) { const dx = o.x - p.x, dz = o.z - p.z, l = Math.hypot(dx, dz); if (o.gone || l > r * 0.7) continue; o.gone = true; o.c.setEnabled(false); W.events.push({ type: 'snap', id: o.k.snap, kind: o.k.kind, d: o.k.d, x: o.k.x, fx: dx / (l || 1), fz: dz / (l || 1), v: 12, s: 0 }); }
  };
  // what the car has left well behind lies still: it would roll on for the whole run, unseen, a load on every step
  W.restBehind = (p, v) => { const rest = b => { if (!b || b.isSleeping() || !b.isDynamic()) return; const t = b.translation(), dx = t.x - p.x, dz = t.z - p.z; if (dx * dx + dz * dz > 3025 && dx * v.x + dz * v.z < 0) b.sleep(); };
    for (const o of crates) rest(o.b); if (W.eachMover) W.eachMover(rest); };
  W.partCount = crates.length;
  const out = (o, p, q, oP, oQ) => { oP.x = p.x; oP.y = p.y; oP.z = p.z; if (oQ) { oQ.x = q.x; oQ.y = q.y; oQ.z = q.z; oQ.w = q.w; } };
  W.cratePose = (j, oP, oQ) => out(oP, crates[j].b.translation(), crates[j].b.rotation(), oP, oQ);
  W.conePose = (i, oP, oQ) => { const b = cones[i].b, p = b.translation(), q = b.rotation();
    const ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x); // the cone's up axis
    const h = cones[i].half; out(oP, { x: p.x - ux * h, y: p.y - uy * h, z: p.z - uz * h }, q, oP, oQ); };
  // Putting a body back wakes it on the next step, even when told not to, and a cactus woken on sloped sand topples by
  // itself; its old ground contact also nudges where it settles. So each prop is made afresh where it started, one step
  // settles the new contacts (the car is out of the world here), then each body is stopped and put to sleep without
  // moving it again: it stays asleep until something awake touches it, and every reset leaves it in the same place.
  // Set-off movers (a boulder): a kinematic ball resting on the ground at (d, x), still until the car's d first reaches its
  // trigger; then it rolls along the ground to (d + dd, x + dx) in t seconds (smoothstep in time: it starts and ends slow),
  // turning as a ball rolls (spin: how much of a true roll), then turns dynamic, damped, and comes to rest. Time is counted
  // in steps from the trigger, so every run sees the same path at the same time after it (nothing random, no wall clock).
  const movers = (S.movers || []).map(m => {
    const sp = wp(m.d, m.x, 0), ep = wp(m.d + (m.path.dd || 0), m.x + (m.path.dx || 0), 0), hx = ep[0] - sp[0], hz = ep[2] - sp[2], len = Math.hypot(hx, hz) || 1;
    return { m, b: null, c: null, started: false, done: false, ending: false, gone: false, cool: 0, tau: 0, len, ax: hz / len, az: -hx / len, wx: hx / len, wz: hz / len, fresh: false }; // ax/az: up x the way it rolls; wx/wz: that way
  });
  // The snow country's movers never touch the car as bodies: moversMeet sees them meet it and says what comes of it, so nothing is
  // flung about. swing: a log on ropes, held at one side, then to and fro (arm: the ropes, out: how far it starts, hl: half its length,
  // along the way); icicle: hangs path.drop m up, falls in path.t s and stands; snowball: rolls as a boulder does and grows path.grow times.
  // The volcano's: bomb: falls path.drop m in path.t s onto its spot (from path.dd m further on and path.dx m to the side), a car close by is pushed off (BLAST_R), and lies there hot; fountain:
  // a gush of lava, path.rise m high, up and down every path.t s from its trigger on. Neither is there to see before its trigger.
  const SOFT = { swing: true, icicle: true, snowball: true, bomb: true, fountain: true }, SWING_LOW = 0.3, BLAST_R = 4.2, UNSEEN = { bomb: true, fountain: true };
  const CRASH = { cost: 0.2, shove: 0.32, hurt: 0.17 }; // meeting a car in the street
  const growAt = (m, s) => m.r * (1 + ((m.path.grow || 1) - 1) * s), stepOf = u => u * u * (3 - 2 * u);
  const swingAt = (m, tau) => { const th = m.path.s * m.path.out * Math.cos(2 * Math.PI * tau / m.path.t); return { th, x: m.x + m.path.arm * Math.sin(th), up: SWING_LOW + m.r + m.path.arm * (1 - Math.cos(th)) }; };
  // The city's traffic (auto {look, path {dd, dx, t, hl, hw, h, pull}, draft}): drives at an even speed, along the way or across it. A car,
  // a taxi or a van is met like the soft ones, then spins off (hit); a bus or a tram is a real thing that does not give. pull: over its
  // last part it draws in to the side by so much. draft: hanging on behind it draws the car along (below)
  const HEAVY_LOOK = { bus: true, tram: true }, evenly = (u, b) => { const a = 0.06, T = 1 - a / 2 - b / 2; return u < a ? u * u / (2 * a) / T : u < 1 - b ? (u - a / 2) / T : 1 - (1 - u) ** 2 / (2 * b) / T; };
  const autoAt = (m, tau) => { const P = m.path, u = Math.max(0, Math.min(1, tau / P.t)), s = evenly(u, P.pull ? 0.22 : 0.06); return { d: m.d + (P.dd || 0) * s, x: m.x + (P.dx || 0) * s + (P.pull || 0) * stepOf(Math.max(0, Math.min(1, (u - 0.72) / 0.24))) }; };
  W.autoAt = i => { const o = movers[i], a = autoAt(o.m, o.tau), b = autoAt(o.m, o.tau + STEP); return { d: a.d, x: a.x, v: o.started && !o.done ? (b.d - a.d) / STEP : 0 }; };
  const moverAt = (o, u) => { // where it is a fraction u of the way through its time
    const { m } = o;
    if (m.kind === 'auto') { const a = autoAt(m, o.tau), P = m.path, along = !!P.dd, back = along ? (P.dd < 0 ? Math.PI : 0) : P.dx > 0 ? -Math.PI / 2 : Math.PI / 2, g = m.float !== undefined ? R.H(a.d) + m.float : ground(a.d, a.x), l = P.hl * 0.8, tilt = along && m.float === undefined ? Math.atan((ground(a.d + l, a.x) - ground(a.d - l, a.x)) / (2 * l)) * Math.sign(P.dd) : 0, p = wp(a.d, a.x, g + P.h / 2 + 0.03); return { p: { x: p[0], y: p[1], z: p[2] }, q: pitchQuat(R.TH(a.d) + back, tilt) }; }
    if (m.kind === 'swing') { const w = swingAt(m, o.tau), p = wp(m.d, w.x, ground(m.d, m.x) + w.up), q = yawQuat(R.TH(m.d)), h = w.th / 2, c = Math.cos(h), n = Math.sin(h); return { p: { x: p[0], y: p[1], z: p[2] }, q: { x: q.y * n, y: q.y * c, z: q.w * n, w: q.w * c } }; }
    if (m.kind === 'icicle') { const p = wp(m.d, m.x, ground(m.d, m.x) + m.path.drop * (1 - u * u)); return { p: { x: p[0], y: p[1], z: p[2] }, q: ID }; }
    if (m.kind === 'bomb' || m.kind === 'fountain') { const k = (o.tau / m.path.t) % 1, up = m.kind === 'bomb' ? m.r * 0.5 + m.path.drop * (1 - u * u) : (m.path.rise + m.r) * 4 * k * (1 - k) - m.r, off = m.kind === 'bomb' ? 1 - u : 0, p = wp(m.d + (m.path.dd || 0) * off, m.x + (m.path.dx || 0) * off, ground(m.d, m.x) + up), a = m.kind === 'bomb' ? o.tau * 3 : 0; return { p: { x: p[0], y: p[1], z: p[2] }, q: { x: Math.sin(a), y: 0, z: 0, w: Math.cos(a) } }; }
    const s = stepOf(u), rad = growAt(m, s), d = m.d + m.path.dd * s, x = m.x + m.path.dx * s, p = wp(d, x, ground(d, x) + rad);
    const a = m.path.grow > 1 ? o.len / (m.r * (m.path.grow - 1)) * Math.log(rad / m.r) : o.len * s / m.r * (m.path.spin ?? 1), h = Math.sin(a / 2);
    return { p: { x: p[0], y: p[1], z: p[2] }, q: { x: o.ax * h, y: 0, z: o.az * h, w: Math.cos(a / 2) } };
  };
  W.moverWill = (i, u) => { const o = movers[i], tau = o.tau; o.tau = u * o.m.path.t; const q = moverAt(o, u); o.tau = tau; return q; }; // (where it will be: the tests ask)
  const putMover = o => {
    if (o.b) { if (o.c) kinds.delete(o.c.handle); world.removeRigidBody(o.b); }
    const { p, q } = moverAt(o, 0);
    o.b = world.createRigidBody(RAP.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setRotation(q));
    if (o.m.kind === 'auto') { const P = o.m.path; o.gone = o.fresh = o.hit = o.started = o.done = o.ending = false; o.cool = o.tau = 0; o.c = world.createCollider(RAP.ColliderDesc.cuboid(P.hw, P.h / 2, P.hl).setMass(700).setFriction(HEAVY_LOOK[o.m.look] ? 0.15 : 0.5).setRestitution(0.1).setCollisionGroups(HEAVY_LOOK[o.m.look] ? GROUP.obstacle : 0), o.b); kinds.set(o.c.handle, 'mover'); return; }
    const r = o.m.r, soft = SOFT[o.m.kind]; o.gone = o.fresh = false; o.cool = 0; o.c = world.createCollider(RAP.ColliderDesc.ball(r).setMass((soft ? 300 : 2400) * 4 / 3 * Math.PI * r * r * r).setFriction(0.8).setRestitution(0.05).setCollisionGroups(o.m.kind === 'snowball' ? GROUP.soft : soft ? 0 : GROUP.obstacle), o.b);
    kinds.set(o.c.handle, 'mover'); o.started = o.done = o.ending = false; o.tau = 0;
  };
  W.moverPose = (i, oP, oQ) => { out(oP, movers[i].b.translation(), movers[i].b.rotation(), oP, oQ); if (movers[i].gone || (!movers[i].started && UNSEEN[movers[i].m.kind])) oP.y -= 60; };
  W.moverOn = i => movers[i].started && !movers[i].gone; W.moverGone = i => movers[i].gone; W.moverU = i => Math.min(1, movers[i].tau / movers[i].m.path.t);
  W.moverHit = i => !!movers[i].hit; W.moverCount = movers.length; W.eachMover = f => { for (const o of movers) f(o.b); };
  W.moverR = i => { const o = movers[i]; return growAt(o.m, stepOf(Math.min(1, o.tau / o.m.path.t))); }; // how big it is now
  // what comes of a mover meeting the car: q: the car's turn, p: its place, v: its speed. {keep, vx, vz (a shove), hurt, side} or null
  W.moversMeet = (p, v, q, body, halfW, halfL) => {
    let res = null; const h = heading(q), sp = Math.hypot(v.x, v.z);
    movers.forEach((o, i) => { if (o.m.kind !== 'auto' || o.hit || HEAVY_LOOK[o.m.look]) return; const c = o.b.translation(), P = o.m.path, dx = c.x - p.x, dz = c.z - p.z; if (Math.hypot(dx, dz) > P.hl + halfL + 1.5 || p.y > c.y + P.h / 2 - 0.25 || p.y + 1.3 < c.y - P.h / 2) return;
      const g = heading(o.b.rotation()), apart = (ax, az) => Math.abs(dx * ax + dz * az) > halfL * Math.abs(h.x * ax + h.z * az) + halfW * Math.abs(-h.z * ax + h.x * az) + P.hl * Math.abs(g.x * ax + g.z * az) + P.hw * Math.abs(-g.z * ax + g.x * az); if (apart(h.x, h.z) || apart(-h.z, h.x) || apart(g.x, g.z) || apart(-g.z, g.x)) return; // two boxes seen from above
      const A = autoAt(o.m, o.tau), B = autoAt(o.m, o.tau + STEP), go = o.started && !o.done, w0 = wp(A.d, A.x, 0), w1 = wp(B.d, B.x, 0), ux = go ? (w1[0] - w0[0]) / STEP : 0, uz = go ? (w1[2] - w0[2]) / STEP : 0, rel = Math.hypot(v.x - ux, v.z - uz), s = -dx * h.z + dz * h.x, a = dx * h.x + dz * h.z;
      res = res || { keep: 1, vx: 0, vz: 0, hurt: 0, side: s, ahead: a }; res.keep *= 1 - struckCost(CRASH.cost, body); res.vx += ux * CRASH.shove; res.vz += uz * CRASH.shove; const hurt = 1.5 + CRASH.hurt * rel; if (hurt > res.hurt) { res.hurt = hurt; res.side = s; res.ahead = a; }
      o.hit = o.done = true; o.b.setBodyType(RAP.RigidBodyType.Dynamic, true); o.c.setCollisionGroups(GROUP.debris); o.b.setLinvel({ x: ux * 0.5 + v.x * 0.6, y: 2.4, z: uz * 0.5 + v.z * 0.6 }, true); o.b.setAngvel({ x: 0, y: (s >= 0 ? -1 : 1) * (a > 0 ? 1 : -1) * 3.4, z: 0 }, true); o.b.setLinearDamping(0.5); o.b.setAngularDamping(0.6); W.events.push({ type: 'crash', i, x: c.x, y: c.y, z: c.z, v: rel }); });
    movers.forEach((o, i) => { if (!SOFT[o.m.kind] || o.gone || !o.started) return; if (o.cool > 0) { o.cool -= STEP; return; }
      if (o.fresh) { o.fresh = false; const c = o.b.translation(), dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz) || 1, k = 1 - l / (BLAST_R + o.m.r - 0.75); if (k > 0 && p.y - c.y < 3) { res = res || { keep: 1, vx: 0, vz: 0, hurt: 0, side: 0, ahead: 0 }; res.vx += dx / l * 5 * k; res.vz += dz / l * 5 * k; const hurt = 1.5 + 4 * k; if (hurt > res.hurt) { res.hurt = hurt; res.side = dx * h.z - dz * h.x; res.ahead = -dx * h.x - dz * h.z; } } } // it has just come down next to the car
      const c = o.b.translation(), r = o.m.kind === 'icicle' ? o.m.r * 0.8 : W.moverR(i), dx = c.x - p.x, dz = c.z - p.z; if (Math.hypot(dx, dz) > halfL + r + 3 || (c.y - p.y > r + 1.7 && o.m.kind !== 'fountain') || c.y - p.y < (o.m.kind === 'fountain' ? -1.3 : -2)) return; // (a fountain is a column: it burns below its top too, but not before it is out of the ground)
      const a = dx * h.x + dz * h.z, s = -dx * h.z + dz * h.x, da = Math.max(0, Math.abs(a) - halfL - (o.m.path.hl || 0)), ds = Math.max(0, Math.abs(s) - halfW); if (da * da + ds * ds > r * r) return;
      res = res || { keep: 1, vx: 0, vz: 0, hurt: 0, side: s, ahead: a }; let hurt = 0;
      if (o.m.kind === 'swing') { const t = R.TH(o.m.d), u = (swingAt(o.m, o.tau + STEP).x - swingAt(o.m, o.tau).x) / STEP, rx = Math.cos(t), rz = -Math.sin(t), was = v.x * rx + v.z * rz, dv = Math.sign(u) * Math.max(0, Math.min(8, Math.abs(u)) - Math.sign(u) * was);
        res.vx += rx * dv; res.vz += rz * dv; res.keep *= 0.95; hurt = 0.4 * Math.abs(dv) + 0.06 * sp; o.cool = 1.6; W.events.push({ type: 'swung', i, dv }); }
      else if (o.m.kind === 'icicle') { res.keep *= 1 - struckCost(0.09, body); hurt = 1.5 + 0.2 * sp; o.gone = true; W.events.push({ type: 'shatter', i, x: c.x, y: c.y, z: c.z, r: o.m.r, v: sp }); }
      else if (o.m.kind === 'bomb') { res.keep *= 1 - struckCost(0.1, body); hurt = 1.5 + 0.2 * sp; o.gone = true; W.events.push({ type: 'burst', i, x: c.x, y: c.y, z: c.z, r, v: sp }); }
      else if (o.m.kind === 'fountain') { const l = Math.hypot(dx, dz) || 1; res.keep *= 1 - struckCost(0.12, body); res.vx -= dx / l * 4; res.vz -= dz / l * 4; hurt = 2 + 0.15 * sp; o.cool = 1.6; W.events.push({ type: 'scald', i, x: c.x, y: c.y, z: c.z }); }
      else { const big = r / 1.2; res.keep *= 1 - struckCost(0.12 * big, body); if (!o.done) { res.vx += o.wx * 3 * big; res.vz += o.wz * 3 * big; } hurt = (1 + 0.2 * sp) * big; o.gone = true; o.c.setCollisionGroups(0); W.events.push({ type: 'burst', i, x: c.x, y: c.y, z: c.z, r, v: sp }); }
      if (hurt > res.hurt) { res.hurt = hurt; res.side = s; res.ahead = a; } });
    return res;
  };
  // before the world steps: each started mover is posed for the end of this step
  W.moversPre = () => { for (const o of movers) if (o.started && !o.done) {
    o.tau += STEP; const u = Math.min(1, o.tau / o.m.path.t), { p, q } = moverAt(o, u); if (o.m.kind === 'auto') { o.b.setNextKinematicTranslation(p); o.b.setNextKinematicRotation(q); if (u >= 1) o.done = true; continue; } if (o.m.path.grow) o.c.setRadius(growAt(o.m, stepOf(u)));
    o.b.setNextKinematicTranslation(p); o.b.setNextKinematicRotation(q); if (u >= 1 && o.m.kind !== 'swing' && o.m.kind !== 'fountain') { if (o.m.kind === 'bomb') { if (!o.done) { o.fresh = true; W.events.push({ type: 'blast', i: movers.indexOf(o), x: p.x, y: p.y, z: p.z }); } o.done = true; } else if (o.m.kind === 'icicle') { if (!o.done) W.events.push({ type: 'thud', i: movers.indexOf(o) }); o.done = true; } else o.ending = true; } } };
  // after it: one that reached its end lets go (dynamic, heavily damped: it settles where it stopped)
  W.moversPost = () => { for (const o of movers) if (o.ending && !o.done) {
    o.done = true; o.b.setBodyType(RAP.RigidBodyType.Dynamic, true); o.b.setLinvel({ x: 0, y: 0, z: 0 }, true); o.b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    o.b.setLinearDamping(3); o.b.setAngularDamping(6); } };
  // the car's d this step: a mover whose trigger it has reached starts (d >= trigger: a car carried past it in one step counts)
  W.moversCheck = d => movers.forEach((o, i) => { if (!o.started && d >= o.m.trigger) { o.started = true; o.tau = 0; W.events.push({ type: 'mover', i }); } });
  W.obsReset = () => {
    const all = [...crates, ...cones];
    for (const o of all) { if (o.b) world.removeRigidBody(o.b); o.b = body(RAP.RigidBodyDesc.dynamic(), o.p0, o.q0); attach(o.b, o.make(), (o.gate ? (LOOSE[o.kind]?.gate || o.mass) * gateHold((W.gateBody || 0) - (S.gateAt || 0)) : o.mass)); if (o.gate) o.b.sleep(); } // (a gate on a slope stands still until it is struck)
    for (const o of movers) putMover(o);
    world.step();
    for (const o of all) { o.b.setLinvel({ x: 0, y: 0, z: 0 }, false); o.b.setAngvel({ x: 0, y: 0, z: 0 }, false); o.b.sleep(); }
    for (const o of all) o.struck = false; for (const o of W.snaps) if (o.gone) { o.gone = false; o.c.setEnabled(true); }
    hitCrate.clear(); hitCone.clear();
  };
  W.obsReset(); // the props are made here the first time
  // after each step: first touches and first moves become events
  W.obsPost = () => {
    for (const o of crates) if (!hitCrate.has(o.e) && !o.b.isSleeping()) { const p = o.b.translation(); if (Math.hypot(p.x - o.p0[0], p.y - o.p0[1], p.z - o.p0[2]) > 0.3) { hitCrate.add(o.e); W.events.push({ type: 'crate', i: o.e }); } }
    cones.forEach((o, i) => { if (!hitCone.has(i) && !o.b.isSleeping()) { const p = o.b.translation(); if (Math.hypot(p.x - o.p0[0], p.y - o.p0[1], p.z - o.p0[2]) > 0.3) { hitCone.add(i); W.events.push({ type: 'cone', i }); } } });
  };
}

// ---- the player's car: a dynamic convex-hull chassis on Rapier's ray-cast vehicle controller ----
// the feel step: Rapier's own side friction is off (it cancelled all sideways motion up to its limit: a car on rails); each
// wheel on the ground pushes sideways by its slip angle along a tire curve sin(C atan(B a)) that peaks near 7 deg and falls
// to ~84% of the peak when fully sideways, times the tire's grip (tireMuOf, surfGripOf) and the load on that wheel
const TIRE_B = 17, TIRE_C = 1.4, TIRE_VMIN = 3; // below 3 m/s the slip angle is taken over 3 m/s (no jitter near a stop)
const rotq = (q, x, y, z) => { // a local vector turned into the world by the body's rotation
  const ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z;
  return { x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x };
};
const AIR_K = 2.5, AIR_RATE = 3; // in-air righting: target turn rate per unit of tilt (1/s), and how fast the spin follows it (1/s)
const TUMBLE_AIR = 0.25, ROLL_W = 3.5, ROLL_TRY = 3; // a tumbling place (rock slope): weak righting in the air; a car at rest on its side or roof with 3+ wheels rolls back at ROLL_W rad/s, for up to ROLL_TRY s
const JET_T = 1.1, SPARE_T = 0.5, HOP = { v: 10, up: 5.6 }; // the tree's gadgets: how long the jet burns, when a spare wheel is on, how a hop goes
const NITRO_TOP = 70; // m/s: nitro thrust fades out over the last 12 m/s below this, so chained boosts cannot fling the car off the course
// a car slung at an angle leaves the way at once: for so long (s, at the widest angle) it skims over the ground there, which holds it back only `k` as much, then that comes back over `out` s
export const SKIM = { t: 2.4, k: 0.25, out: 0.8 };
const MASS = 1100, COM = { x: 0, y: 0.42, z: 0 }, INERTIA = { x: 2000, y: 2200, z: 520 }, PULL = 4.2;
const SUSP = { rest: 0.22, travel: 0.2, stiffness: 36, compression: 4.8, relaxation: 3.2, maxForce: 90000 };
const SAG = 2.2 / SUSP.stiffness; // measured: the suspension squats about this much under the car's weight
export const WHEEL_REST = SUSP.rest - SAG; // suspension length at rest: the wheel sits where the model has it
const yawQuat = a => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
// heading a, then nose up by t about the body's own side axis (yaw times pitch)
const pitchQuat = (a, t) => { const cy = Math.cos(a / 2), sy = Math.sin(a / 2), cp = Math.cos(t / 2), sp = Math.sin(t / 2); return { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp }; };
// horizontal unit vector of the car's front (-z in car space)
function heading(q) { const fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)), l = Math.hypot(fx, fz) || 1; return { x: fx / l, z: fz / l }; }

function addCar(RAP, W, shape, wp) {
  const { world, S, ground } = W, R = S.road;
  // the car's own mass and suspension when its shape carries them (cars.js), the old single car's otherwise
  // susp, sag: the car's own suspension (the drawn wheels hang from it); each launch sizes the real one from the tire level
  const mass = shape.mass ?? MASS, com = shape.com ?? COM, inertia = shape.inertia ?? INERTIA, susp = shape.susp ?? SUSP, sag = 2.2 / susp.stiffness;
  W.mass = mass; W.wheelRest = susp.rest - sag; W.rideLift = 0; W.wheelK = 1; W.susp = susp;
  // how much higher than the bare car's the body rides on the tire level's wheels and springs (the connection points stay)
  const rideOf = l => { if (!l || l.tire <= 0) return 0; const s = suspFor(susp, l); return (s.rest - 2.2 / s.stiffness) - (susp.rest - sag) + shape.wheels[0].r * (wheelKOf(l) - 1); };
  const surfOf = (d, x) => S.surfAt ? SURF[S.surfAt(d, x)] || SURF.dirt : null;
  const car = W.car = {};
  let lv = null, goalT = -1, slowT = 0, stillT = 0, graceT = 0, flipT = 0, rollT = 0, downT = 0, rolling = false, airT = 0, airYaw = null, vyPrev = 0, grounded = false, rampOn = -1, clock = 0; // clock: world time since launch, keeps running after the stop
  const got = new Set(), padsHit = new Set(), rampsDone = new Set(), jetsHit = new Set(), towsHit = new Set(), domesHit = new Set(), zipsHit = new Set(), ventsHit = new Set(), loopsHit = new Set(), ringsHit = new Set(), draftHit = new Set(), TOW_A = 7, DRAFT = { reach: 16, more: 3, a: 7 }; let towing = false, restN = 0, puffT = 0, gNow = gravOf(S, 0); // per run: coins taken, pads used, ramps left
  W.events = []; W.chassis = null; W.hull = null; W.vehicle = null; W.shape = shape; W.steerFactor = 1;
  Object.defineProperty(W, 'clock', { get: () => clock }); // world time since launch
  const baseLift = l => l && l.tire > 0 ? 0.02 + rideOf(l) : 0.02 - shape.bodyMinY; // origin is the ground under the wheels; no wheels: the body rests on the road

  function removeCar() {
    if (W.vehicle) { world.removeVehicleController(W.vehicle); W.vehicle = null; }
    if (W.chassis) { world.removeRigidBody(W.chassis); W.chassis = null; W.hull = null; }
  }
  function setPose(d, x, yaw, lift) {
    const p = wp(d, x, ground(d, x) + lift), q = yawQuat(R.TH(d) + yaw);
    car.pos = { x: p[0], y: p[1], z: p[2] }; car.quat = q; car.d = d; car.x = x; car.h = lift;
    return { p, q, head: R.TH(d) + yaw };
  }
  W.reset = () => {
    removeCar(); W.events.length = 0; suspPrev = null; slowT = stillT = graceT = flipT = rollT = downT = airT = vyPrev = 0; goalT = -1; flownT = -9; rolling = false; grounded = false; rampOn = -1; clock = 0; got.clear(); padsHit.clear(); rampsDone.clear(); domesHit.clear(); zipsHit.clear(); ventsHit.clear(); loopsHit.clear(); puffT = 0; ringsHit.clear(); draftHit.clear(); zip = loop = null; surfing = false; for (const o of waves) { o.f = null; o.over = o.rode = false; } W.floatsReset(); jetsHit.clear(); towsHit.clear(); towing = false; slideD = S.slide ? S.slide.from : null; slideV = 1;
    W.obsReset();
    Object.assign(car, { glide: false, jetT: 0, state: 'idle', t: 0, d: 0, x: 0, h: 0, dMax: 0, speed: 0, air: false, up: 1, wheels: [], sunk: false, fell: false, burnt: false, zip: -1, loop: -1, surfing: false, buried: false, cleared: false, boosts: 0, nitroT: 0, tCrawl: -1, braking: false, spin: 0, surf: 'dirt' });
    setPose(0, 0, 0, baseLift(lv));
  };
  // idle car while aiming: just a pose, no body
  W.placeCar = (x, d, yaw, lvNow) => { if (lvNow) lv = lvNow; setPose(d, x, yaw, baseLift(lv)); };

  // perks: the skill tree's (tree.js perksOf); just: the release hit the just-release window
  W.perks = EMPTY_PERKS;
  W.launch = (lvIn, yaw, pow, perks = EMPTY_PERKS, just = false) => {
    W.skimT = SKIM.t * Math.min(1, Math.abs(yaw) / AIM.yaw);
    lv = lvIn; W.gateBody = (lvIn.body || 0) + 2 * (perks.blade || 0); W.blade = perks.blade || 0; removeCar(); W.reset(); W.perks = perks;
    const tires = lv.tire > 0, { p, q, head } = setPose(-Math.cos(yaw) * pow * PULL, Math.sin(yaw) * pow * PULL, yaw, baseLift(lv));
    const sw = W.susp = tires ? suspFor(susp, lv) : susp, k = W.wheelK = tires ? wheelKOf(lv) : 1; W.rideLift = rideOf(lv); stopPrev.fill(-1); wheelOn.fill(-9); joltT.fill(-9);
    const body = W.chassis = world.createRigidBody(RAP.RigidBodyDesc.dynamic().setTranslation(p[0], p[1], p[2]).setRotation(q)
      .setCcdEnabled(true).setAngularDamping(0.3).setCanSleep(false));
    // big wheels lift the body, but its centre of mass stays as high over the ground as on the stock wheels (bigger tires never make a car tippier)
    W.hull = world.createCollider(RAP.ColliderDesc.convexHull(shape.hull).setMassProperties(mass, { x: com.x, y: com.y - Math.max(0, W.rideLift), z: com.z }, inertia, { x: 0, y: 0, z: 0, w: 1 })
      .setFriction(0.55).setRestitution(0.1).setCollisionGroups(GROUP.car), body);
    if (S.land) { W.hull.setFriction(0.22); W.hull.setFrictionCombineRule(RAP.CoefficientCombineRule.Min); } // a hard landing slides on instead of biting into the ground
    // on a place with a top speed (the pass) the launch leaves at no more than that + 10: a strong engine or the Launch perks
    // would otherwise throw the car over the launch area to land at the first open bend, with no time to steer
    const s0 = pow * vmaxOf(lv) * perks.launchK * (just && perks.just ? 1 + perks.just.bonus : 1), s = S.vTop ? Math.min(s0, S.vTop + 10) : s0;
    body.setLinvel({ x: -Math.sin(head) * s, y: 1 + 1.6 * pow, z: -Math.cos(head) * s }, true);
    if (tires) {
      const vc = W.vehicle = world.createVehicleController(body);
      vc.indexUpAxis = 1; vc.setIndexForwardAxis = 2;
      shape.wheels.forEach((w, i) => {
        // connection point raised by rest - sag: at rest the wheels sit where the model has them
        // the connection point stays where the car has it; the tire level sets the wheel's size and the spring
        vc.addWheel({ x: w.x, y: w.y + susp.rest - sag, z: w.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, sw.rest, w.r * k);
        vc.setWheelSuspensionStiffness(i, sw.stiffness); vc.setWheelSuspensionCompression(i, sw.compression);
        vc.setWheelSuspensionRelaxation(i, sw.relaxation); vc.setWheelMaxSuspensionTravel(i, sw.travel);
        vc.setWheelMaxSuspensionForce(i, sw.maxForce); vc.setWheelFrictionSlip(i, slipOf(lv)); vc.setWheelSideFrictionStiffness(i, 0); // sideways: the tire curve in W.step
      });
    }
    jetT = perks.jet > 0 ? JET_T : 0; hops = perks.spring || 0; spares = perks.spare || 0; spareAt.fill(0);
    W.boostsMax = boostsOf(lv) + (lv.nitro > 0 ? perks.xBoost : 0); // the tree's extra boost needs a bottle to go in
    car.state = 'run'; car.boosts = W.boostsMax; W.steerFactor = 1; lostBottles = 0; lostWheel.fill(false); lostN = 0;
  };
  // a wheel that came off: that corner settles HUB_DROP lower onto the bare hub, a small locked 'wheel' that scrapes along
  // the road. (Taking the support away does nothing: the centre of mass sits on the line between the other three wheels.)
  W.setWheelLost = i => {
    const vc = W.vehicle; if (!vc) return;
    if (!lostWheel[i]) lostN++; lostWheel[i] = true;
    vc.setWheelRadius(i, HUB_R); vc.setWheelSuspensionRestLength(i, shape.wheels[i].y + susp.rest - sag - HUB_DROP - HUB_R);
    vc.setWheelBrake(i, 1e5); vc.setWheelFrictionSlip(i, 0.7); vc.setWheelSideFrictionStiffness(i, 0.6);
  };
  // the gadgets of the skill tree (tree.js): the jet's time left, hops and spare wheels left, when each lost wheel is to come back
  let jetT = 0, hops = 0, spares = 0; const spareAt = [0, 0, 0, 0];
  function wheelBack(i) {
    const vc = W.vehicle, b = W.chassis; spareAt[i] = 0; if (!vc || !lostWheel[i]) return; lostWheel[i] = false; lostN--; stopPrev[i] = -1; suspPrev = null;
    vc.setWheelRadius(i, shape.wheels[i].r * W.wheelK); vc.setWheelSuspensionRestLength(i, W.susp.rest); vc.setWheelBrake(i, car.braking ? BRAKE_WHEEL : 0); vc.setWheelFrictionSlip(i, slipOf(lv)); vc.setWheelSideFrictionStiffness(i, 0);
    const v = b.linvel(); if (grounded) b.setLinvel({ x: v.x, y: Math.max(v.y, 2.2), z: v.z }, true); W.events.push({ type: 'spare', i });
  }
  // the spring under a car about to stop: up and on along the way, turned back toward its middle and to face the way it flies
  function hop() {
    const b = W.chassis, mid = S.track ? S.track(car.d) : 0, yaw = R.TH(car.d) + Math.max(-0.35, Math.min(0.35, (car.x - mid) / 22)), h = heading(b.rotation()), off = Math.atan2(Math.sin(yaw - Math.atan2(-h.x, -h.z)), Math.cos(yaw - Math.atan2(-h.x, -h.z)));
    hops--; unbrake(); slowT = flipT = downT = 0; graceT = 0.6; b.setLinvel({ x: -Math.sin(yaw) * HOP.v, y: HOP.up, z: -Math.cos(yaw) * HOP.v }, true); b.setAngvel({ x: 0, y: off * gNow / (2 * HOP.up), z: 0 }, true); W.events.push({ type: 'hop', left: hops });
  }
  // the shock wave of a landing: loose things around fly off, small trees go down
  function shock(r) {
    const p = W.chassis.translation(); W.events.push({ type: 'shock', r }); if (W.blast) W.blast(p, r);
  }
  // what broken parts change (damage.js effectsOf): lost wheels, weaker steering without the wing, and the boosts the lost
  // bottles carried. The boosts are shared out over the (up to three) bottles, so a lost bottle takes its own share.
  let lostBottles = 0, lostN = 0; const lostWheel = [false, false, false, false], gripW = [1, 1, 1, 1];
  W.applyEffects = e => {
    for (const i of e.lostWheels) { if (!lostWheel[i] && spares > 0) { spares--; spareAt[i] = car.t + SPARE_T; } W.setWheelLost(i); }
    W.steerFactor = e.steerFactor;
    const B = W.boostsMax, n = Math.min(3, B), share = i => i < n ? Math.floor(B / n) + (i < B % n ? 1 : 0) : 0;
    const lost = e.lostBottles.reduce((a, i) => a + share(i), 0);
    if (lost > lostBottles) { car.boosts = Math.max(0, car.boosts - (lost - lostBottles)); lostBottles = lost; }
  };
  // nitro: thrust along the car's heading for a while, on the ground or in the air
  W.useBoost = () => {
    if (car.state !== 'run' || car.boosts <= 0 || car.nitroT > 0) return false;
    car.boosts--; car.nitroT = burnOf(lv);
    // a boost tapped while the quick stop brakes lets go of the brake: the player is rescuing the run
    if (car.braking) unbrake();
    return true;
  };
  function unbrake() { car.braking = false; car.tCrawl = -1; stillT = 0; const vc = W.vehicle; if (vc) for (let i = 0; i < 4; i++) if (!lostWheel[i]) vc.setWheelBrake(i, 0); }
  // the avalanche (S.slide {from, wait, v0, v1, over}): its front's place along the way, moving from `wait` s after the launch, faster and
  // faster over the first `over` m; null where there is none. It runs on after the run ends, and dies down once the goal is reached.
  // the waves (S.waves {at, d1, x0, v}): one runs along the wet sand from beside the car when it comes by `at`, a little faster than the car
  // came (at least v), as far as d1. Whoever is on it (x past x0) is carried at its speed. waveD(i): where its front is, or null.
  const SURF_A = 12, waves = (S.waves || []).map(w => ({ w, f: null, v: 0, over: false, rode: false })); let surfing = false; W.waveD = i => waves[i].over ? null : waves[i].f;
  // the lines over the bays (S.zips {d0, x0, d1, x1, v}): a car that comes by the start hangs from it, is drawn along at v and let go at the end
  const VENT_V = 26, VENT_DRAG = 1.6; // m/s, 1/s
  // a stream of wind (rise > 0) arches up over the gap instead of hanging down, and catches from further off (r)
  const ZIP_UP = 1.5, ZIP_R = 1.9; let zip = null;
  const zipLine = (z, s) => { const a = wp(z.d0, z.x0, ground(z.d0, z.x0) + ZIP_UP), b = wp(z.d1, z.x1, ground(z.d1, z.x1) + ZIP_UP + 0.3), k = 4 * s * (1 - s) * (z.rise ? -z.rise : Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.02); return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s - k, a[2] + (b[2] - a[2]) * s]; };
  W.zipLine = (i, s) => zipLine(S.zips[i], s);
  function zipOn(i, p, v) { const z = S.zips[i], a = zipLine(z, 0), b = zipLine(z, 1), l = Math.hypot(b[0] - a[0], b[2] - a[2]); zipsHit.add(i); zip = { i, z, l, s: 0, v: Math.max(4, Math.hypot(v.x, v.z)), t: 0, off: [p.x - a[0], p.y - a[1], p.z - a[2]], yaw: Math.atan2(-(b[0] - a[0]), -(b[2] - a[2])), out: R.TH(z.d1) }; car.zip = i; if (car.braking) unbrake(); W.events.push({ type: 'zip', i }); }
  function zipStep(b) { // moved along by its speed, so that nothing pushes or jerks it
    const Z = zip; Z.t += STEP; Z.v += Math.max(-8 * STEP, Math.min(14 * STEP, Z.z.v - Z.v)); Z.s += Z.v * STEP / Z.l; b.resetForces(true); b.resetTorques(true);
    const k = Math.max(0, 1 - Z.t / 0.45), e = k * k * (3 - 2 * k), at = zipLine(Z.z, Math.min(1, Z.s)), p = b.translation(), q = b.rotation(), w = [0, 1, 2].map(i => (at[i] + Z.off[i] * e - [p.x, p.y, p.z][i]) / STEP), m = Math.hypot(...w), c = Math.min(1, (Z.v + 5) / (m || 1));
    b.setLinvel({ x: w[0] * c, y: w[1] * c + gNow * STEP, z: w[2] * c }, true);
    // over the last quarter it swings round to the way it is let go on
    const du = Math.atan2(Math.sin(Z.out - Z.yaw), Math.cos(Z.out - Z.yaw)), u = clamp01((Z.s - 0.72) / 0.28);
    const t = yawQuat(Z.yaw + du * u * u * (3 - 2 * u)), r = { x: t.w * -q.x + t.x * q.w + t.y * -q.z - t.z * -q.y, y: t.w * -q.y - t.x * -q.z + t.y * q.w + t.z * -q.x, z: t.w * -q.z + t.x * -q.y - t.y * -q.x + t.z * q.w, w: t.w * q.w + t.x * q.x + t.y * q.y + t.z * q.z }, sg = r.w < 0 ? -1 : 1, g = 2 * sg / 0.14; // the turn still to make
    b.setAngvel({ x: r.x * g, y: r.y * g, z: r.z * g }, true);
    if (Z.s >= 1) { zip = null; car.zip = -1; W.events.push({ type: 'unzip', i: Z.i }); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
      b.setLinvel({ x: -Math.sin(Z.out) * Z.v, y: 0, z: -Math.cos(Z.out) * Z.v }, true); } // (at the line's own speed, along the way: the last step's own is only what was left of the line)
  }
  // the loops (S.loops {d, x, x1, r, v}): who comes to the foot of one is carried round it standing on its road, at their own speed or v,
  // whichever is more, and comes out beside where they went in; the way out is taken too (nobody drives through the track)
  // a small planet (out: true; its top `top` over the road) is driven round on its outside: down in front, under it on one's head, and up behind to its top again
  const LOOP_W = 1.9; let loop = null;
  // how high the car's origin rides in a loop: on its springs as at rest, and up a little more, for between its axles the road curves up towards it
  const LOOP_UP = 0.05, axle = Math.max(...shape.wheels.map(w => Math.abs(w.z))), springAt = () => W.susp.rest - 2.2 / W.susp.stiffness;
  const loopLift = (q, e, l0) => { const flat = W.vehicle ? W.rideLift : 0.02 - shape.bodyMinY, r0 = q.r - LOOP_UP, up = q.r - Math.sqrt(r0 * r0 - axle * axle), end = 2 * Math.PI - e; return e < Math.PI ? l0 + (flat + up - l0) * smooth(e / 0.4) : flat + up * smooth(end / 0.4); };
  function loopOn(i, p, v) { const q = S.loops[i], a0 = q.out ? Math.asin(Math.max(-0.7, Math.min(0.7, (car.d - q.d) / q.r))) : 0, lift = q.out ? 0.75 : Math.max(0.05, p.y - ground(car.d, car.x)); loopsHit.add(i); car.loopU = 0; loop = { i, q, lift, a: q.out ? a0 : Math.asin(clamp01((car.d - q.d) / q.r)), dy: q.out ? p.y - (R.H(q.d) + q.top - q.r + (q.r + lift) * Math.cos(a0)) : 0, v: Math.max(4, Math.hypot(v.x, v.z)), t: 0, y0: q.out ? R.H(q.d) + q.top - 2 * q.r : ground(q.d, q.x), dx: car.x - q.x, s0: car.wheels.map(w => w.susp) }; car.loop = i; if (car.braking) unbrake(); W.events.push({ type: 'loop', i }); }
  function loopStep(b) {
    const L = loop, q = L.q; L.t += STEP; L.v += Math.max(0, Math.min(40 * STEP, q.v - L.v)); L.a += L.v * STEP / q.r; const e = Math.min(L.a, 2 * Math.PI), u = car.loopU = clamp01(e / (2 * Math.PI)), rr = q.out ? -(q.r + L.lift) : q.r - loopLift(q, e, L.lift), th = R.TH(q.d), in0 = 1 - smooth(L.t / 0.45);
    b.resetForces(true); b.resetTorques(true); const c0 = wp(q.d, q.x + (q.x1 - q.x) * smooth(u) + L.dx * in0, L.y0 + q.r - rr * Math.cos(e) + (L.dy || 0) * in0), al = Math.abs(rr) * Math.sin(e), to = [c0[0] - Math.sin(th) * al, c0[1], c0[2] - Math.cos(th) * al], p = b.translation(), w = [to[0] - p.x, to[1] - p.y, to[2] - p.z].map(k => k / STEP), m = Math.hypot(...w), c = Math.min(1, (L.v + 6) / (m || 1));
    b.setLinvel({ x: w[0] * c, y: w[1] * c + gNow * STEP, z: w[2] * c }, true);
    const g = b.rotation(), t = pitchQuat(th, q.out ? -e : e), r = { x: t.w * -g.x + t.x * g.w + t.y * -g.z - t.z * -g.y, y: t.w * -g.y - t.x * -g.z + t.y * g.w + t.z * -g.x, z: t.w * -g.z + t.x * -g.y - t.y * -g.x + t.z * g.w, w: t.w * g.w + t.x * g.x + t.y * g.y + t.z * g.z }, sg = r.w < 0 ? -1 : 1, k = 2 * sg / 0.05, om = (q.out ? -1 : 1) * L.v / q.r * (1 - STEP / 0.05); b.setAngvel({ x: r.x * k + om * Math.cos(th), y: r.y * k, z: r.z * k - om * Math.sin(th) }, true); // (om: the loop's own turning, or the nose lags behind the road)
    if (L.a >= 2 * Math.PI) { b.setLinvel({ x: -Math.sin(th) * L.v, y: 0, z: -Math.cos(th) * L.v }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); b.setRotation(pitchQuat(th, 0), true); loop = null; car.loop = -1; W.events.push({ type: 'unloop', i: L.i }); }
  }
  let slideD = null, slideV = 1; W.slideD = () => slideD;
  const slideStep = () => { const Q = S.slide; if (!Q || clock < Q.wait) return; if (car.cleared || slideD > car.d + 70) slideV = Math.max(0, slideV - STEP / 2.5); const gap = car.d - slideD, v = Q.v0 + (Q.v1 - Q.v0) * clamp01((slideD - Q.from) / Q.over); slideD += STEP * slideV * (Q.keep && gap > Q.keep ? Math.max(v, Math.abs(car.speed) + gap - Q.keep) : v); }; // (keep: a quick car still has it on its heels, that far behind at most)

  // test helper: the (launched) car moving at `speed` along the road heading + yaw at road point (d, x)
  W.debugPlace = (d, x, yaw, speed) => {
    stopPrev.fill(-1); stopSkip = 2; suspPrev = null; // a car set down somewhere new has no spring history (no bump stop or knock from the jump; the wheels' data is a step behind)
    const { p, q, head } = setPose(d, x, yaw, baseLift(W.vehicle ? lv : null));
    W.chassis.setTranslation({ x: p[0], y: p[1], z: p[2] }, true); W.chassis.setRotation(q, true);
    W.chassis.setLinvel({ x: -Math.sin(head) * speed, y: 0, z: -Math.cos(head) * speed }, true); W.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    car.dMax = Math.max(car.dMax, d);
  };

  const hullTouching = () => {
    let touch = false;
    world.contactPairsWith(W.hull, other => { if (!touch) world.contactPair(W.hull, other, m => { if (m.numContacts() > 0) touch = true; }); });
    return touch;
  };
  function stop() { car.state = 'stop'; W.events.push({ type: 'stop' }); }

  // half the width and half the length the car sweeps on its way: sliding sideways it is as wide as it is long
  const across = (q, v) => { const f = rotq(q, 0, 0, -1), n = Math.hypot(f.x, f.z) * Math.hypot(v.x, v.z); if (n < 1e-6) return [shape.halfW, shape.halfL]; const c = Math.abs(f.x * v.x + f.z * v.z) / n, t = Math.abs(f.x * v.z - f.z * v.x) / n; return [shape.halfW * c + shape.halfL * t + 0.06, shape.halfL * c + shape.halfW * t]; };
  W.step = (input = {}) => {
    const run = car.state === 'run', b = W.chassis, vc = W.vehicle; let vStart = run ? b.linvel() : null;
    if (run) {
      car.t += STEP;
      if (S.land) { const v = b.linvel(), [hw, hl] = across(b.rotation(), v), h = W.strike(b.translation(), v, lv.body || 0, hw, hl); if (h) { b.setLinvel({ x: v.x * h.keep, y: Math.max(v.y, h.lift || v.y), z: v.z * h.keep }, true); if (h.keep > 1) vStart = b.linvel(); if (h.hurt > 1.2) W.events.push({ type: 'impact', p: [Math.max(-shape.halfW, Math.min(shape.halfW, h.side)), 0.6, -shape.halfL], n: [0, 0, 1], dv: h.hurt, struck: true }); } }
      if (S.movers?.length) { const v = b.linvel(), h = W.moversMeet(b.translation(), v, b.rotation(), lv.body || 0, shape.halfW, shape.halfL); if (h) { b.setLinvel({ x: v.x * h.keep + h.vx, y: v.y, z: v.z * h.keep + h.vz }, true);
        const front = Math.abs(h.ahead) > shape.halfL * 0.8, sd = Math.sign(h.side) || 1; if (h.hurt > 1.2) W.events.push({ type: 'impact', p: front ? [Math.max(-shape.halfW, Math.min(shape.halfW, h.side)), 0.6, -Math.sign(h.ahead) * shape.halfL] : [sd * shape.halfW, 0.7, -Math.max(-shape.halfL, Math.min(shape.halfL, h.ahead))], n: front ? [0, 0, Math.sign(h.ahead)] : [-sd, 0, 0], dv: h.hurt, src: 'mover' }); } }
      const v = b.linvel(), sp = Math.hypot(v.x, v.y, v.z), hs = Math.hypot(v.x, v.z);
      b.resetForces(true);
      // the drag lift: a car on its track, slower than it runs, is pulled along the way (never held back) and toward its middle
      towing = false; if (S.tows) for (let i = 0; i < S.tows.length; i++) { const T = S.tows[i]; if (car.d < T.d0 || car.d > T.d1 || Math.abs(car.x - T.x) > T.w / 2 + 0.4 || !grounded) continue;
        const t = R.TH(car.d), ax = -Math.sin(t), az = -Math.cos(t), vl = v.x * ax + v.z * az; if (vl >= T.v || vl < -2) continue; towing = true; if (!towsHit.has(i)) { towsHit.add(i); W.events.push({ type: 'tow', i }); }
        const f = mass * Math.min(TOW_A, (T.v - vl) * 2.5), g = mass * Math.max(-3, Math.min(3, (T.x - car.x) * 2 - (v.x * -az + v.z * ax) * 0.8)); b.addForce({ x: ax * f - az * g, y: 0, z: az * f + ax * g }, true); if (car.braking) unbrake(); }
      // hanging on behind a bus: drawn along at its speed and, until close up, a little more
      if (S.movers?.length && grounded && !loop) S.movers.forEach((m, i) => { if (!m.draft || !W.moverOn(i)) return; const A = W.autoAt(i), gap = A.d - m.path.hl - shape.halfL - car.d; if (A.v < 3 || gap < -1 || gap > DRAFT.reach || Math.abs(A.x - car.x) > 1.9) return;
        const t = R.TH(car.d), ax = -Math.sin(t), az = -Math.cos(t), vl = v.x * ax + v.z * az, to = A.v + DRAFT.more * clamp01((gap - 2) / 4); if (vl >= to || vl < 2) return; towing = true; if (car.braking) unbrake(); if (!draftHit.has(i)) { draftHit.add(i); W.events.push({ type: 'draft', i }); }
        const f = mass * Math.min(DRAFT.a, (to - vl) * 2.5); b.addForce({ x: ax * f, y: 0, z: az * f }, true); });
      // rolling resistance against the horizontal motion, faded out near standstill: per wheel on the ground, plus what the
      // ground under it adds (sand, mud); its grip sets how hard that wheel can push sideways or brake
      // a loose rise makes weak tires spin (climbOf); jolting over rough ground costs speed through harsh springs (bumpOf)
      // riding a wave: carried along at its speed, the shallow water no drag
      surfing = false; for (let i = 0; i < waves.length; i++) { const o = waves[i]; if (o.over) continue; if (o.f === null) { if (car.d >= o.w.at && car.d < o.w.d1) { o.f = car.d - 2; o.v = Math.max(o.w.v, Math.min(34, hs + 4)); W.events.push({ type: 'wave', i }); } else continue; }
        o.f += o.v * STEP; if (o.f > o.w.d1) { o.over = true; continue; } if (car.x < o.w.x0 - 0.3 || Math.abs(car.d - o.f) > 9 || car.h > 2) continue;
        surfing = true; if (car.braking) unbrake(); if (!o.rode) { o.rode = true; W.events.push({ type: 'surf', i }); } const t = R.TH(car.d), ax = -Math.sin(t), az = -Math.cos(t), vl = v.x * ax + v.z * az; if (vl > 0 && vl < o.v) { const f = mass * Math.min(SURF_A, (o.v - vl) * 3); b.addForce({ x: ax * f, y: 0, z: az * f }, true); } }
      car.surfing = surfing;
      // warm air over a rift lifts a car that is flying, up to its top
      if (S.vents && !grounded && !zip) for (let i = 0; i < S.vents.length; i++) { const e = S.vents[i]; if (Math.hypot(car.d - e.d, car.x - e.x) > e.r) continue; const up = b.translation().y - R.H(car.d); if (up > e.top || up < -2) continue; if (!ventsHit.size) W.events.push({ type: 'vent', i }); ventsHit.add(i); const f = mass * (gNow + Math.max(-4, Math.min(12, (5.5 * Math.min(1, (e.top - up) / 2.5) - v.y) * 4))); const slow = Math.max(0, Math.hypot(v.x, v.z) - VENT_V) * VENT_DRAG * mass / Math.max(1, Math.hypot(v.x, v.z)); b.addForce({ x: -v.x * slow, y: f, z: -v.z * slow }, true); break; } // (one column at a time; the thick air slows a car faster than VENT_V)
      let roll = 0, climbSum = 0, rollSum = 0; const rise = hs > 0.5 ? v.y / hs : 0;
      const steep = clamp01(((ground(car.d, car.x) - ground(car.d + 6, car.x)) / 6 / DOWN_GRADE - 1) / 0.4), ease = 1 - steep * (1 - DOWN_ROLL) * (1 - clamp01((hs - 4) / (DOWN_V - 4)));
      if (vc) for (let i = 0; i < 4; i++) {
        // a wheel hopping off a ripple for a moment still pays what it paid on the ground (bucking saves no drag)
        if (!vc.wheelIsInContact(i)) { stopPrev[i] = -1; if (car.t - wheelOn[i] < HOP_T) roll += wheelDrag[i]; continue; }
        // the bump stop: the ray finds the ground closer than the spring can fold (a ripple or a log taken faster than short
        // springs can follow): that corner is kicked off the ground's face as hard as it closes (the spring itself never pushes past its stop)
        const hp = vc.wheelHardPoint(i), cp = vc.wheelContactPoint(i);
        if (stopSkip > 0) stopPrev[i] = -1;
        else if (hp && cp && !lostWheel[i]) {
          const tl = Math.hypot(hp.x - cp.x, hp.y - cp.y, hp.z - cp.z) - vc.wheelRadius(i), closing = stopPrev[i] >= 0 ? (stopPrev[i] - tl) / STEP : 0;
          const n = upOf(b.rotation()), gn = vc.wheelContactNormal(i), facing = gn ? gn.x * n.x + gn.y * n.y + gn.z * n.z : 0;
          // (only ground under the wheel, not a bank or wall face the ray happens to graze; at most 10 m/s)
          if (tl < W.susp.rest - W.susp.travel && closing > 0 && facing > 0.8) {
            // half the closing speed is taken out per step, through that corner's own effective mass (no wheel bounces the car harder than it came in)
            const w0 = shape.wheels[i], meff = 1 / (1 / mass + w0.z * w0.z / inertia.x + w0.x * w0.x / inertia.z), J = 0.5 * meff * Math.min(10, closing); b.applyImpulseAtPoint({ x: n.x * J, y: n.y * J, z: n.z * J }, hp, true); W.stopHits++;
            const hard = hardUnder(i), w = shape.wheels[i]; // the knock, as hard as what the wheel came down on
            if (closing * hard > KNOCK / 2 && knockSeen(i, false)) W.events.push({ type: 'impact', p: [w.x, w.y, w.z], n: [0, 1, 0], dv: Math.min(KNOCK_MAX, closing * hard), knock: true, src: 'stop' });
          }
          stopPrev[i] = tl;
        }
        let sf = null, curv = 0, bend = 0; if (cp) { const L = locate(R, cp.x, cp.z, car.d); if (S.surfAt) sf = surfOf(L.d, L.x); const g0 = ground(L.d, L.x);
          // ripples only: the bend over 0.3 m less the bend over 3 m (the long swell of a dune or a crest is no shaking); a ledge's edge is capped
          bend = (ground(L.d + 0.3, L.x) - 2 * g0 + ground(L.d - 0.3, L.x)) / 0.09 - (ground(L.d + 3, L.x) - 2 * g0 + ground(L.d - 3, L.x)) / 9;
          if (S.evenEdges && Math.max(Math.abs(ground(L.d + 3, L.x) - g0), Math.abs(ground(L.d - 3, L.x) - g0)) > 1.4) bend = 0; // (nor is the edge of a cleft or a river)
          bend = Math.max(-BEND_MAX, Math.min(BEND_MAX, bend)) * Math.min(hs * hs, JOLT_V2); curv = Math.abs(bend); }
        const deck = vc.wheelGroundObject(i), onDeck = deck && W.kindOf(deck) === 'deck'; if (onDeck) { bend = curv = 0; const j = W.floatOf(deck); if (j >= 0) W.floatFelt(j); } // (planks and slabs are even, whatever is under them)
        // rough ground shakes the car through harsh springs (bumpOf): the ground's up-and-down at this speed, passed on to that corner,
        // and a jolt past JOLT is a knock at that wheel (at most one per wheel every 0.25 s)
        if (bend && !lostWheel[i] && hp) {
          const jolt = bend * bumpOf(lv), n = upOf(b.rotation()), J = HARSH_K * jolt * mass / 4 * STEP;
          b.applyImpulseAtPoint({ x: n.x * J, y: n.y * J, z: n.z * J }, hp, true);
          const hard = sf && sf.hard !== undefined ? sf.hard : 1;
          // on harsh ground (the rock slope) the jolt knocks through any suspension: there only the body guards the car
          const jk = S.harsh ? bend : jolt;
          if (Math.abs(jk) * hard > JOLT && car.t - joltT[i] > 0.25 && knockSeen(i, true)) { joltT[i] = car.t; const w = shape.wheels[i]; W.events.push({ type: 'impact', p: [w.x, w.y, w.z], n: [0, 1, 0], dv: Math.min(KNOCK_MAX, Math.abs(jk) * hard * 0.1), knock: true, src: 'jolt' }); }
        }
        const skim = car.t < W.skimT + SKIM.out && W.skimT > 0 ? SKIM.k + (1 - SKIM.k) * Math.max(0, Math.min(1, (car.t - W.skimT) / SKIM.out)) : 1;
        const glide = sf && sf.glide ? 1 - (1 - sf.glide) * (sf.slide ? 1 : clamp01((hs - GLIDE_V[0]) / (GLIDE_V[1] - GLIDE_V[0]))) : 1; // (a fast car slides on over ice, however heavy the going is elsewhere; down a slope of glass any car does)
        const cl = sf ? climbOf(sf, rise, lv) : 0, rc = rollOf(lv) * ease * glide + (sf ? surfRollOf(sf, lv) * skim - pullOf(sf, rise, lv) + (S.heavy || 0) * glide : 0) + cl; // good tires ride over gravel and mud, not soft sand; the engine pulls it up a snowy hill
        wheelDrag[i] = rc * G * mass / 4 + (lostWheel[i] ? 0 : BUMP_K * curv * bumpOf(lv) * mass / 4); wheelOn[i] = car.t;
        roll += wheelDrag[i]; climbSum += cl; rollSum += rc;
        let hold = sf ? surfGripOf(sf, lv) : 1; if (sf && sf.snowy && shape.chains) hold += (1 - hold) * shape.chains; // (the 4x4 on snow)
        if (sf && !lostWheel[i]) vc.setWheelFrictionSlip(i, slipOf(lv) * hold);
        gripW[i] = hold * (1 + (LOW_HOLD - 1) * (G - gNow) / (G - LOW_G));
      }
      else if (grounded && S.surfAt) roll = surfOf(car.d, car.x).roll * G * mass; // a bare frame scraping over the ground: sand and mud hold it more
      car.spin = Math.min(1, climbSum / 4 / 0.15); // the mean climb drag, 0.15 and up reads as full wheel spin
      if (stopSkip > 0) stopSkip--;
      if (surfing) roll *= 0.12;
      if (roll && hs > 1e-3) { const f = roll * Math.min(1, hs / 0.5); b.addForce({ x: -v.x / hs * f, y: 0, z: -v.z / hs * f }, true); }
      if (sp > 1e-3) { const f = 0.0011 * (S.air ?? 1) * mass * sp * sp; b.addForce({ x: -v.x / sp * f, y: -v.y / sp * f, z: -v.z / sp * f }, true); } // the air
      if (car.braking && grounded && hs > 1e-3) { const f = STOP_A * mass * Math.min(1, hs / 0.2); b.addForce({ x: -v.x / hs * f, y: 0, z: -v.z / hs * f }, true); } // the quick stop, against the motion (never past it)
      if (lostN >= 2 && grounded && hs > 1e-3) { const f = GRIND_A * mass * Math.min(1, hs / 0.2); b.addForce({ x: -v.x / hs * f, y: 0, z: -v.z / hs * f }, true); } // two wheels gone: it grinds to a halt
      if (car.t > W.tBrake && hs > 1e-3) { const f = 8 * mass; b.addForce({ x: -v.x / hs * f, y: 0, z: -v.z / hs * f }, true); } // a long run is braked to its end
      if (S.vTop && hs > S.vTop) { const f = 1.5 * mass * (hs - S.vTop); b.addForce({ x: -v.x / hs * f, y: 0, z: -v.z / hs * f }, true); } // a place's top speed (the pass: tires and engine do not carry a car faster into the bends)
      for (let i = 0; i < 4; i++) if (spareAt[i] && car.t >= spareAt[i]) wheelBack(i);
      if (jetT > 0 && !loop) { const h = heading(b.rotation()), t = R.TH(car.d), fwd = Math.max(0, -h.x * Math.sin(t) - h.z * Math.cos(t)); if (!S.vTop || hs < S.vTop + 10) { const f = W.perks.jet / JET_T * mass * fwd; b.addForce({ x: h.x * f, y: 0, z: h.z * f }, true); } jetT = Math.max(0, jetT - STEP); } car.jetT = jetT; car.spares = spares;
      car.glide = car.air && W.perks.glide > 0 && !zip && car.up > 0.2 && hs > 3; if (car.glide && v.y < 0) b.addForce({ x: 0, y: W.perks.glide * gNow * mass, z: 0 }, true); // the wings carry a part of the fall
      if (car.nitroT > 0 && !loop) { // (a boost waits for the end of a loop) pushes only as much as the car points down the road (a car spun round does not rocket back up the course)
        const h = heading(b.rotation()), t = R.TH(car.d), fwd = Math.max(0, -h.x * Math.sin(t) - h.z * Math.cos(t));
        const soft = grounded && S.surfAt ? (surfOf(car.d, car.x).boost ?? 1) : 1; // on soft ground the wheels dig in and the boost pushes less
        // on a place with a top speed (the pass) the boost fades out as the car nears it: it brings a slowed car back up to
        // speed, never past it into the bends (a stronger nitro must not make a car fall)
        const top = S.vTop ? Math.min(NITRO_TOP, S.vTop + 1) : NITRO_TOP, ramp = S.vTop ? 4 : 12;
        const f = thrustOf(lv) * mass * fwd * soft * Math.min(1, Math.max(0, (top - sp) / ramp)); b.addForce({ x: h.x * f, y: 0, z: h.z * f }, true); car.nitroT = Math.max(0, car.nitroT - STEP); }
      if (rolling) { // tumbling place: on its side or roof at rest with 3+ wheels, roll back over toward the wheels
        const q = b.rotation(), ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
        let ax = -uz, az = ux; const l = Math.hypot(ax, az); // up x worldUp = (-uz, 0, ux): the axis that turns the car's up toward the sky
        if (l > 0.15) { ax /= l; az /= l; } else { const fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)), m = Math.hypot(fx, fz) || 1; ax = fx / m; az = fz / m; } // flat on the roof: either way along the car
        b.setAngvel({ x: ax * ROLL_W, y: uy < 0 ? 0.6 : 0, z: az * ROLL_W }, true);
      } else if (car.air && !zip && !loop) { // in the air nothing rights the car (the feel step). The finger up and down tips its nose (input.pitch
        // > 0: down) at the handle's rate (airRateOf) and the tree's; left and right turns its flight, and the car with it, as
        // the wheels would on the ground (airTurnOf), its speed kept. Let go, the air slows its pitch and roll spin (AIR_SPIN_T),
        // so it flies on at that angle (a ramp's lip kicks the nose down; undamped, a mid-level car landed on its roof off
        // stage 1's creek ramp); a car the finger can move does not go on swinging round either
        const w = b.angvel(), q = b.rotation(), ar = airRateOf(lv) + W.perks.airRate, ks = Math.exp(-STEP / (ar > 0 ? AIR_HOLD_T : AIR_SPIN_T)), kc = 1 - Math.exp(-STEP / AIR_CTRL_T);
        if (!(ar > 0)) b.setAngvel({ x: w.x * ks, y: w.y, z: w.z * ks }, true);
        else { const v = b.linvel(), vh = Math.hypot(v.x, v.z), turnAt = st => -airTurnOf(lv, vh, st * W.steerFactor, W.perks.airRate), to = turnAt(input.steer || 0), most = Math.abs(turnAt(1)), had = airYaw === null ? Math.max(-most, Math.min(most, w.y)) : airYaw, pi = input.pitch || 0;
          airYaw = had + (to - had) * kc; // (the turn about the vertical, left +; off the ground in a bend it goes straight on)
          const l = rotq({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, w.x, w.y - had, w.z), n = rotq(q, pi ? l.x + (-pi * ar - l.x) * kc : l.x * ks, l.y * ks, l.z * ks); // the rest of its spin, about its own axes
          b.setAngvel({ x: n.x, y: n.y + airYaw, z: n.z }, true);
          const t = airYaw * STEP, c = Math.cos(t), sn = Math.sin(t); b.setLinvel({ x: v.x * c + v.z * sn, y: v.y, z: -v.x * sn + v.z * c }, true); }
      } else if (sp < 4) { // too slow to fly off a ledge and stuck nose-down on its face: tip back level the same way
        const q = b.rotation(), fy = -2 * (q.y * q.z - q.w * q.x);
        if (fy < -0.6) { const w = b.angvel(), ux = 2 * (q.x * q.y - q.w * q.z), uz = 2 * (q.y * q.z + q.w * q.x), a = 1 - Math.exp(-AIR_RATE * STEP);
          b.setAngvel({ x: w.x + (-AIR_K * uz - w.x) * a, y: w.y, z: w.z + (AIR_K * ux - w.z) * a }, true); }
      }
      if (vc) { const a = -(input.steer || 0) * steerMaxOf(lv) * W.steerFactor; vc.setWheelSteering(0, a); vc.setWheelSteering(1, a); vc.updateVehicle(STEP, undefined, GROUP.wheelRays);
        // the springs push along the car's own up, never back along a ripple's or a log ramp's face (the vehicle pushes along the
        // ground's normal): what rough ground costs is the designed drag above (bumpOf), so the tires decide it
        const up = upOf(b.rotation());
        for (let i = 0; i < 4; i++) { if (!vc.wheelIsInContact(i)) continue; const F = vc.wheelSuspensionForce(i), n = vc.wheelContactNormal(i), cp = vc.wheelContactPoint(i); if (!F || !n || !cp) continue;
          const dn = n.x * up.x + n.y * up.y + n.z * up.z, j = -F * STEP; b.applyImpulseAtPoint({ x: j * (n.x - dn * up.x), y: j * (n.y - dn * up.y), z: j * (n.z - dn * up.z) }, cp, true); }
        // the tires' sideways push (see TIRE_B): by each wheel's slip angle, up to its grip x its load; never more than
        // that corner's share of the mass needs to stop sliding this step (no overshoot)
        const mu = tireMuOf(lv), tireB = TIRE_B * (0.25 + 0.75 * sideStiffOf(lv)), q = b.rotation(), lin = b.linvel(), av = b.angvel(), c0 = b.worldCom();
        if (mu > 0) for (let i = 0; i < 4; i++) { if (lostWheel[i] || !vc.wheelIsInContact(i)) continue;
          const n = vc.wheelContactNormal(i), cp = vc.wheelContactPoint(i), Fz = Math.max(0, vc.wheelSuspensionForce(i) || 0); if (!n || !cp || !Fz) continue;
          const a = vc.wheelSteering(i) || 0, f0 = rotq(q, -Math.sin(a), 0, -Math.cos(a)), fn = f0.x * n.x + f0.y * n.y + f0.z * n.z;
          let fx = f0.x - fn * n.x, fy = f0.y - fn * n.y, fz = f0.z - fn * n.z; const fl = Math.hypot(fx, fy, fz); if (fl < 1e-6) continue; fx /= fl; fy /= fl; fz /= fl;
          const lx = n.y * fz - n.z * fy, ly = n.z * fx - n.x * fz, lz = n.x * fy - n.y * fx; // across the wheel, in the ground's plane
          const on = W.floatOf(vc.wheelGroundObject(i) || NOTHING), fv = on >= 0 ? W.floatVel(on) : null; // (on a swinging slab: as fast as the wheel slides over it)
          const rx = cp.x - c0.x, ry = cp.y - c0.y, rz = cp.z - c0.z, vx = (fv ? -fv.x : 0) + lin.x + av.y * rz - av.z * ry, vy = lin.y + av.z * rx - av.x * rz, vz = (fv ? -fv.z : 0) + lin.z + av.x * ry - av.y * rx;
          const vl = vx * lx + vy * ly + vz * lz, vf = vx * fx + vy * fy + vz * fz, sa = Math.atan2(vl, Math.max(Math.abs(vf), TIRE_VMIN));
          const st = i > 1 ? 1 + (shape.steady || 0) : 1; let J = -mu * st * gripW[i] * Fz * Math.sin(TIRE_C * Math.atan(tireB * st * sa)) * STEP; const cap = mass / 4 * Math.abs(vl); if (Math.abs(J) > cap) J = Math.sign(J) * cap;
          b.applyImpulseAtPoint({ x: lx * J, y: ly * J, z: lz * J }, cp, true); } }
    }
    if (!run && car.state !== 'idle') for (const o of waves) if (o.f !== null && !o.over) { o.f += o.v * STEP; if (o.f > o.w.d1) o.over = true; } // (a wave rolls on when the run is over)
    if (car.state !== 'idle') { clock += STEP; slideStep(); if (b && ++restN % 20 === 0) W.restBehind(b.translation(), b.linvel()); }
    if (run && zip && b) zipStep(b); if (run && loop && b) { loopStep(b); vStart = null; }
    const vBefore = b ? b.linvel() : null;
    W.moversPre(); W.floatsStep(); gNow = gravOf(S, car.d); world.gravity.y = -gNow;
    world.step();
    // squeezed between the ground and heavy things, the solver can throw the car out many times faster than it came: no contact adds this much in one step
    if (S.land && run && vStart) { const v = b.linvel(), a = Math.hypot(v.x, v.y, v.z), m = Math.hypot(vStart.x, vStart.y, vStart.z) + 2.5; if (a > m && a > 8) { const k = m / a; b.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true); W.flung = (W.flung || 0) + 1; } }
    W.obsPost(); W.moversPost();
    if (run) { if (!loop) impact(vBefore); track(); W.moversCheck(car.d); W.floatsCheck(car.d); W.leavesCheck(car.d); if (car.state === 'run') scrape(); }
  };

  // a wheel slammed up into its arch (a stone at speed, a hard landing) takes the knock itself: the suspension closing faster
  // than KNOCK m/s, times the ground's hardness, is a hit at that wheel, as hard as that
  const KNOCK = 6; let suspPrev = null; W.maxKnock = 0;
  const stopPrev = [-1, -1, -1, -1], wheelOn = [-9, -9, -9, -9], wheelDrag = [0, 0, 0, 0], joltT = [-9, -9, -9, -9], HOP_T = 0.15; let stopSkip = 0; W.stopHits = 0; // each wheel's unclamped spring length a step ago (the bump stop's closing speed) // each wheel's suspension length a step ago (the jolting rate for bumpOf)
  // what the hull touches (pooled: no allocation per step): [{kind, p (car space), dist}], the nearest point per collider
  const HC = [], hcPool = Array.from({ length: 8 }, () => ({ kind: '', p: [0, 0, 0], dist: 0 })), hcV = { x: 0, y: 0, z: 0 };
  W.hullContacts = () => {
    HC.length = 0; if (!W.hull) return HC;
    world.contactPairsWith(W.hull, other => {
      if (HC.length >= hcPool.length) return;
      world.contactPair(W.hull, other, (m, flipped) => {
        const n = m.numContacts(); if (!n || HC.length >= hcPool.length) return;
        let bi = 0, bd = Infinity; for (let j = 0; j < n; j++) { const dd = m.contactDist(j); if (dd < bd) { bd = dd; bi = j; } }
        if (bd > 0.02) return;
        const q = flipped ? m.localContactPoint2(bi, hcV) : m.localContactPoint1(bi, hcV), o = hcPool[HC.length];
        o.kind = W.kindOf(other); o.p[0] = q.x; o.p[1] = q.y; o.p[2] = q.z; o.dist = bd; HC.push(o);
      });
    });
    return HC;
  };
  // the hull dragged along the ground, a log, a curb or a rock (never a wall, a bank, a ramp or a loose obstacle) faster than
  // 1.5 m/s wears the car there: one 'scrape' event a step, at the deepest such contact (car space)
  const SCRAPES = new Set(['ground', 'log', 'curb', 'rock']);
  function scrape() {
    const v = W.chassis.linvel(), hs = Math.hypot(v.x, v.z); if (hs <= 1.5) return;
    let best = null; for (const c of W.hullContacts()) if (SCRAPES.has(c.kind) && (!best || c.dist < best.dist)) best = c;
    if (best) W.events.push({ type: 'scrape', p: [best.p[0], best.p[1], best.p[2]], amount: SCRAPE_K * hs * STEP });
  }
  // how hard what wheel i stands on is: a rock, a log or a curb is hard whatever ground it lies on; else the ground's surface there
  const HARD_KINDS = new Set(['rock', 'log', 'hump', 'curb']); // (a log's wheel side is its hump)
  // a knock (a loud hit: sound, sparks, damage) needs a cause the player can see (the player: "なんかあたってないとこでぶつかってる"):
  // a hard thing under that wheel, or for a suspension knock anything but a ramp being driven onto; a jolt over rough
  // ground knocks only on the washboard's ripples, the rock slope's stone fields or at a rock step (the fine roughness
  // elsewhere is too small to see)
  const onRamp = d => S.ramps.some(r => d > r.d - 1.5 && d < r.d + r.len + 0.5);
  let flownT = -9; // when the car was last off the ground
  const edgeAt = (d, x) => { const g = u => ground(d + u, x), m = g(0); return Math.abs(g(1.3) - 2 * m + g(-1.3)) > 0.3 || [-3, 3].some(q => Math.abs(ground(d, x + q) - m) > 1.2) || (S.gaps || []).some(q => Math.abs(d - q.d0) < 3 || Math.abs(d - q.d1) < 3); };
  function knockSeen(i, jolt) {
    const go = W.vehicle && W.vehicle.wheelGroundObject(i);
    if (go && HARD_KINDS.has(W.kindOf(go))) return true;
    const d = car.d;
    if (onRamp(d)) return false;
    // (a wheel pressed in as the ground swells under a fast car is no hit: only coming down on it, or an edge in it)
    if (!jolt) return !S.land || car.t - flownT < 0.35 || edgeAt(d, car.x);
    return [...(S.wash || []), ...(S.scree || [])].some(w => d > w.d0 - 1 && d < w.d1 + 1) || (S.road.ledges || []).some(l => d > l.d - 2.5 && d < l.d + (l.len || 0) + 2.5);
  }
  function hardUnder(i) {
    const go = W.vehicle.wheelGroundObject(i);
    if (go && HARD_KINDS.has(W.kindOf(go))) return 1;
    return S.surfAt ? (surfOf(car.d, car.x).hard ?? 1) : 1;
  }
  function knocks() {
    if (!car.wheels.length) return;
    const now = car.wheels.map(w => w.susp);
    if (suspPrev && car.state === 'run') for (let i = 0; i < 4; i++) {
      if (lostWheel[i] || !car.wheels[i].contact) continue;
      const rate = (suspPrev[i] - now[i]) / STEP * hardUnder(i); W.maxKnock = Math.max(W.maxKnock, rate);
      if (rate > KNOCK && knockSeen(i, false)) { const w = shape.wheels[i]; W.events.push({ type: 'impact', p: [w.x, w.y, w.z], n: [0, 1, 0], dv: Math.min(KNOCK_MAX, rate), knock: true, src: 'rate' }); }
    }
    suspPrev = now;
  }
  // a sudden change of the chassis velocity (beyond gravity) is a hit: report where on the car and how hard
  const BOX = { y: 0.7, hy: 0.55 };
  function impact(v0) {
    const b = W.chassis, v = b.linvel(), dx = v.x - v0.x, dy = v.y - v0.y + gNow * STEP, dz = v.z - v0.z, dv = Math.hypot(dx, dy, dz);
    if (dv <= 2.5) return;
    const q = b.rotation(); // into car space: rotate by the inverse rotation
    const ix = -q.x, iy = -q.y, iz = -q.z, w = q.w, tx = 2 * (iy * dz - iz * dy), ty = 2 * (iz * dx - ix * dz), tz = 2 * (ix * dy - iy * dx);
    const n = [(dx + w * tx + iy * tz - iz * ty) / dv, (dy + w * ty + iz * tx - ix * tz) / dv, (dz + w * tz + ix * ty - iy * tx) / dv];
    // the hit is on the far side from the push: leave the body box from its middle along -n
    const half = [shape.halfW, BOX.hy, shape.halfL]; let t = Infinity;
    for (let k = 0; k < 3; k++) if (Math.abs(n[k]) > 1e-6) t = Math.min(t, half[k] / Math.abs(n[k]));
    W.events.push({ type: 'impact', p: [-n[0] * t, BOX.y - n[1] * t, -n[2] * t], n, dv });
  }

  function track() {
    const b = W.chassis, vc = W.vehicle, p = b.translation(), q = b.rotation(), v = b.linvel();
    car.pos = { x: p.x, y: p.y, z: p.z }; car.quat = { x: q.x, y: q.y, z: q.z, w: q.w };
    const L = locate(R, p.x, p.z, car.d); car.d = L.d; car.x = L.x;
    const hRoad = ground(car.d, car.x); car.h = p.y - hRoad;
    const overDrop = S.edge !== undefined && Math.abs(car.x) > S.edge + 0.3 && S.open(car.d, Math.sign(car.x)); // past a pass's edge, going over
    if (Math.abs(car.x) <= S.wall && !overDrop) car.dMax = Math.max(car.dMax, car.d); // no distance for flying outside the walls or off the edge
    car.speed = Math.hypot(v.x, v.y, v.z); car.up = 1 - 2 * (q.x * q.x + q.z * q.z); car.surf = S.surfAt ? S.surfAt(car.d, car.x) : 'dirt';
    let contacts = 0;
    car.wheels = vc ? [0, 1, 2, 3].map(i => { const c = vc.wheelIsInContact(i); if (c) contacts++; return { rot: vc.wheelRotation(i), steer: vc.wheelSteering(i), susp: loop && !loop.q.out ? loop.s0[i] + (springAt() - loop.s0[i]) * smooth(loop.a / 0.4) : vc.wheelSuspensionLength(i), contact: c }; }) : []; // (the loop's road is no collider: its wheels are borne by it all the same)
    knocks();
    grounded = contacts > 0 || hullTouching() || !!loop;
    const flown = airT; airT = grounded ? 0 : airT + STEP;
    const air = airT > 0.08; if (!air) airYaw = null;
    if (air && !car.air) W.events.push({ type: 'air' });
    if (!air && car.air) {
      W.events.push({ type: 'land', dv: Math.max(0, -vyPrev) });
      // the tree's shock wave: a landing on the wheels after 0.5 s+ in the air blows things away and pushes the car on
      if (W.perks.waveR > 0 && flown >= 0.5 && car.up > 0.5 && car.state === 'run') shock(W.perks.waveR);
      if (W.perks.landBoost > 0 && flown >= 0.5 && car.up >= LAND_LEVEL && car.state === 'run') {
        const lvv = b.linvel(), hv = Math.hypot(lvv.x, lvv.z), h = heading(b.rotation());
        const lb = S.vTop ? Math.min(W.perks.landBoost, Math.max(0, S.vTop - hv)) : W.perks.landBoost; // never past a place's top speed
        b.setLinvel({ x: lvv.x + h.x * lb, y: lvv.y, z: lvv.z + h.z * lb }, true);
        W.events.push({ type: 'landboost' });
      }
    }
    car.air = air; if (air) flownT = car.t; vyPrev = v.y;
    items(p, v, b);
    if (car.state !== 'run') return;
    if (loop) { slowT = stillT = flipT = 0; return; } // (on its way round a loop no car is slow, on its roof or out of time)
    // a tumbling place gives a car on its side or roof with 3+ wheels up to ROLL_TRY s to roll back onto them
    const wheelsOn = vc ? lostWheel.filter(x => !x).length : 0, down = car.up < 0.3 && car.speed < 4;
    rolling = S.tumble && wheelsOn >= 3 && down && rollT < ROLL_TRY; rollT = rolling ? rollT + STEP : car.up > 0.7 ? 0 : rollT;
    slowT = car.speed < 0.5 && car.t > 0.6 && !rolling ? slowT + STEP : 0;
    graceT = rolling ? ROLL_GRACE : Math.max(0, graceT - STEP); // a car just rolled back onto its wheels gets a moment before the brake
    const hs = Math.hypot(v.x, v.z);
    const rollOff = hs < CRAWL_V && wheelsOn >= 3 && car.up > 0.7 && ground(car.d, car.x) - ground(car.d + 6, car.x) > DOWN_GRADE * 6;
    downT = rollOff ? downT + STEP : hs < CRAWL_V ? downT : 0; // how long it has been slow on this way down
    // (not while the car is thrown up or dropping: a car riding up a bank is not crawling)
    if (!car.braking && !towing && !surfing && car.nitroT <= 0 && grounded && !car.air && !rolling && graceT <= 0 && car.t > 1 && hs < CRAWL_V && !(rollOff && downT < DOWN_WAIT) && Math.abs(W.chassis.linvel().y) < 2) {
      if (hops > 0 && !car.cleared && car.up > 0.3) { hop(); return; }
      car.braking = true; car.tCrawl = car.t; W.events.push({ type: 'brake' });
      if (vc) for (let i = 0; i < 4; i++) if (!lostWheel[i]) vc.setWheelBrake(i, BRAKE_WHEEL);
    }
    stillT = car.braking && car.speed < STILL_V ? stillT + STEP : 0;
    if (slowT > 0.5 && hops > 0 && !car.cleared && car.up > 0.3) { hop(); return; } // (held up by something: over it)
    flipT = down && !rolling ? flipT + STEP : 0; // on its roof or side and rocking: give up
    if (slowT > 0.6 || stillT > 0.15 || (car.braking && car.t - car.tCrawl > CRAWL_MAX) || flipT > 1.2 || (goalT >= 0 && car.t > goalT + 1.5) || p.y < hRoad - 20 || car.t > W.tBrake + 4 || car.d > R.len - 40 || (S.reach && Math.abs(car.x) > S.reach)) stop();
  }
  // pads, coins, ramps, goal and the river: things the car passes through rather than bumps into
  function items(p, v, b) {
    const d = car.d, x = car.x;
    if (grounded) for (let i = 0; i < S.pads.length; i++) {
      const pd = S.pads[i]; if (padsHit.has(i)) continue;
      if (d > pd.d - 0.5 && d < pd.d + pd.len + 0.5 && Math.abs(x - pd.x) < pd.w / 2 + shape.halfW * 0.5) {
        padsHit.add(i); const h = heading(b.rotation()), vf = v.x * h.x + v.z * h.z, dv = Math.min(vf + (pd.dv ?? 9), Math.max(vf, 60)) - vf;
        b.setLinvel({ x: v.x + h.x * dv, y: v.y, z: v.z + h.z * dv }, true); W.events.push({ type: 'pad', i });
      }
    }
    // a geyser goes off under the car: straight up, its way and speed over the ground kept, its spin calmed
    // a small volcano under the wheels goes off and throws the car up (go: and on, at least this fast)
    if (S.domes) for (let i = 0; i < S.domes.length; i++) { const j = S.domes[i]; if (domesHit.has(i) || Math.hypot(d - j.d, x - j.x) > j.r + 0.4 || p.y - baseLift(lv) - ground(d, x) > 1) continue;
      domesHit.add(i); const w = b.angvel(), t = R.TH(d), ax = -Math.sin(t), az = -Math.cos(t), on = j.go ? Math.max(0, j.go - (v.x * ax + v.z * az)) : 0; b.setLinvel({ x: v.x + ax * on, y: Math.max(v.y, j.v), z: v.z + az * on }, true); b.setAngvel({ x: w.x * 0.2, y: w.y * 0.4, z: w.z * 0.2 }, true); W.events.push({ type: 'dome', i }); }
    if (S.zips && !zip) for (let i = 0; i < S.zips.length; i++) { const z = S.zips[i]; if (zipsHit.has(i) || d < z.d0 || d > z.d0 + 3 || Math.abs(x - z.x0) > (z.r || ZIP_R) || p.y - ground(z.d0, z.x0) > 4) continue; const h = heading(b.rotation()); if (v.x * h.x + v.z * h.z > 2.5) zipOn(i, p, v); }
    // a cloud: who comes down on it is thrown up and on along the way, unhurt
    if (S.puffs && car.t > puffT && v.y < 0.5) for (let i = 0; i < S.puffs.length; i++) { const q = S.puffs[i], y = R.H(q.d) + q.y; if (Math.hypot(d - q.d, x - q.x) > q.r + 0.5 || p.y > y + 1 || p.y < y - 2) continue;
      const t = R.TH(d), ax = -Math.sin(t), az = -Math.cos(t), along = v.x * ax + v.z * az, more = Math.max(0, q.go - along), w = b.angvel(); puffT = car.t + 0.4; b.setLinvel({ x: v.x + ax * more, y: q.up, z: v.z + az * more }, true); b.setAngvel({ x: w.x * 0.3, y: w.y * 0.6, z: w.z * 0.3 }, true); if (car.braking) unbrake(); W.events.push({ type: 'puff', i }); break; }
    if (S.loops && !loop) for (let i = 0; i < S.loops.length; i++) { const q = S.loops[i]; if (q.out) { const u = d - q.d, t = R.TH(d), s = u / (q.r + 0.75), top = R.H(q.d) + q.top - q.r; if (loopsHit.has(i) || Math.abs(s) > 0.7 || Math.abs(x - q.x) > q.r) continue; const w = (x - q.x) / (q.r + 0.75), over = p.y - top - (q.r + 0.75) * Math.sqrt(Math.max(0.05, 1 - s * s - w * w)); if (over > (u > 0 ? 5 : 1) || over < -4) continue; if (v.x * -Math.sin(t) + v.z * -Math.cos(t) > 2) loopOn(i, p, v); continue; } if (loopsHit.has(i) || d < q.d - 0.4 || d > q.d + 2.2 || x < Math.min(q.x, q.x1) - LOOP_W || x > Math.max(q.x, q.x1) + LOOP_W || p.y - ground(q.d, q.x) > 2) continue; const t = R.TH(d); if (v.x * -Math.sin(t) + v.z * -Math.cos(t) > 2) loopOn(i, p, v); }
    // a ring of light: through it, and on faster
    if (S.rings) for (let i = 0; i < S.rings.length; i++) { const q = S.rings[i]; if (ringsHit.has(i) || Math.abs(d - q.d) > 1 || Math.hypot(x - q.x, p.y + 0.6 - q.y) > q.r) continue; ringsHit.add(i); const hv = Math.hypot(v.x, v.z), k = (Math.min(hv + q.dv, Math.max(hv, 60))) / (hv || 1); b.setLinvel({ x: v.x * k, y: v.y, z: v.z * k }, true); if (car.braking) unbrake(); W.events.push({ type: 'ring', i }); }
    // geysers: the column throws the car up, less the higher up the car flies into it (JET_H: as tall as it is drawn)
    if (S.jets) for (let i = 0; i < S.jets.length; i++) { const j = S.jets[i]; if (jetsHit.has(i) || Math.hypot(d - j.d, x - j.x) > j.r + 0.7) continue;
      const up = grounded ? 0 : p.y - baseLift(lv) - ground(d, x); if (up > JET_H) continue;
      jetsHit.add(i); const w = b.angvel(); b.setLinvel({ x: v.x, y: Math.max(v.y, j.v * (1 - 0.8 * Math.max(0, up) / JET_H)), z: v.z }, true); b.setAngvel({ x: w.x * 0.2, y: w.y * 0.4, z: w.z * 0.2 }, true); W.events.push({ type: 'jet', i }); }
    if (slideD !== null && !car.cleared && slideD > d + shape.halfL * 0.3 && p.y - ground(d, x) < 4) { car.buried = true; W.events.push({ type: 'buried' }); stop(); return; } // the avalanche has caught it
    for (let i = 0; i < S.coins.length; i++) {
      if (got.has(i)) continue; const k = S.coins[i];
      if (Math.abs(k.d - d) < shape.halfL + 0.2 && Math.abs(k.x - x) < 1.4 && Math.abs(k.y - (p.y + 0.6)) < 1.4) { got.add(i); W.events.push({ type: 'coin', i }); }
      else if (W.perks.magnet > 0 && Math.abs(k.d - d) < W.perks.magnet && Math.hypot(k.d - d, k.x - x, k.y - (p.y + 0.6)) < W.perks.magnet + 1) { got.add(i); W.events.push({ type: 'coin', i, far: true }); }
    }
    if (rampOn < 0 && grounded) rampOn = S.ramps.findIndex((rp, i) => !rampsDone.has(i) && d >= rp.d && d <= rp.d + rp.len && Math.abs(x - rp.x) < rp.w / 2 + 0.5);
    if (rampOn >= 0) { const rp = S.ramps[rampOn]; if (d > rp.d + rp.len + 0.3) { rampsDone.add(rampOn); rampOn = -1; W.events.push({ type: 'ramp' }); } else if (d < rp.d - 0.5) rampOn = -1; }
    if (!car.cleared && car.dMax >= S.goal) { car.cleared = true; goalT = car.t; W.events.push({ type: 'goal' }); } // the run ends 1.5 s later
    if (S.offRoad && S.offRoad(x) && !car.air) { car.fell = true; W.events.push({ type: 'fall' }); stop(); return; } // over the rail and onto the hillside
    if (S.creeks && S.fallen(d, x, p.y, p.y - baseLift(lv))) { car.sunk = true; W.events.push({ type: 'splash' }); stop(); return; } // the look spike's creeks: into the water
    const into = zip || loop ? null : S.fallen(d, x, p.y, p.y - baseLift(lv)); // (what it fell into, where the land says: 'lava', 'sea')
    if (into === 'lava') { car.burnt = true; W.events.push({ type: 'lava' }); stop(); return; }
    if (into === 'sea') { car.sunk = true; W.events.push({ type: 'splash' }); stop(); return; }
    if (into) { car.fell = true; W.events.push({ type: 'fall' }); stop(); return; } // over the pass's edge or into a canyon chasm
    if (S.gaps.some(g => d >= g.d0 && d < g.d1) && p.y < S.water + 0.2) { car.sunk = true; W.events.push({ type: 'splash' }); stop(); }
  }
  W.reset();
}

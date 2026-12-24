// The player's skill tree: never resets (the player: "プレイヤーの強化枠作って、そこだけ引き継ぎ続ける").
// Pure, no imports: the game, the physics, the simulator and the node tests share this one copy.
// A tree is a plain object { [nodeId]: level } (missing = 0). Points come from the 100 m marks (1 each, once per stage) and
// clears (5). The nodes hang in a spider's web round the car (the player: "三列じゃなくて、蜘蛛の巣型"): three rings of
// six, a third of the web for each of the three roads. Ordinary upgrades and gadgets (big: they are seen on the car and change
// how a run goes) take turns. Each ring is turned half a step, so a node hangs on threads from two nodes of the ring inside it.
// The inner ring is open from the start, any other node once one it hangs together with has a level.

export const BRANCHES = ['fly', 'smash', 'earn'];
export const NODES = [
  { id: 'rubber1', branch: 'fly', max: 3, cost: [1, 2, 3] },              // launch speed +4% a level
  { id: 'jet', branch: 'fly', max: 3, cost: [2, 5, 9], big: true },       // pushes on after the release
  { id: 'rubber2', branch: 'fly', max: 3, cost: [2, 3, 4] },              // launch speed +4% a level
  { id: 'wing', branch: 'fly', max: 3, cost: [4, 8, 12], big: true },     // glides
  { id: 'just', branch: 'fly', max: 3, cost: [3, 4, 5] },                 // release at the ring's peak: bonus speed
  { id: 'spring', branch: 'fly', max: 3, cost: [6, 10, 15], big: true },  // a car about to stop hops on
  { id: 'tough1', branch: 'smash', max: 3, cost: [1, 2, 3] },             // all damage -8% a level
  { id: 'blade', branch: 'smash', max: 3, cost: [2, 5, 9], big: true },   // what it meets flies off
  { id: 'tough2', branch: 'smash', max: 3, cost: [2, 3, 4] },             // all damage -8% a level
  { id: 'spare', branch: 'smash', max: 3, cost: [4, 8, 12], big: true },  // a lost wheel is back
  { id: 'xboost', branch: 'smash', max: 1, cost: [8] },                   // +1 boost use (with a nitro bottle)
  { id: 'wave', branch: 'smash', max: 3, cost: [6, 10, 15], big: true },  // a landing blows things away and pushes the car on
  { id: 'dist', branch: 'earn', max: 3, cost: [1, 2, 3] },                // metres coins +15% a level
  { id: 'magnet', branch: 'earn', max: 3, cost: [2, 5, 9], big: true },   // coins come to the car
  { id: 'pick', branch: 'earn', max: 3, cost: [2, 3, 4] },                // pickup and crate coins +25% a level
  { id: 'chest', branch: 'earn', max: 3, cost: [4, 8, 12], big: true },   // coins at every 100 m, every run
  { id: 'discount', branch: 'earn', max: 3, cost: [3, 4, 5] },            // part prices -5% a level
  { id: 'kit', branch: 'earn', max: 3, cost: [6, 10, 15], big: true },    // every new stage: all parts a level up for each level
].map(n => ({ ...n, i: 0 }));
for (const b of BRANCHES) NODES.filter(n => n.branch === b).forEach((n, i) => { n.i = i; n.ring = i >> 1; n.spoke = 2 * BRANCHES.indexOf(b) + ((i + n.ring) & 1); });
const byId = Object.fromEntries(NODES.map(n => [n.id, n]));
export const nodeOf = id => byId[id];
export const TREE_TOTAL = NODES.reduce((a, n) => a + n.cost.reduce((x, y) => x + y, 0), 0);

const lvOf = (tree, id) => (tree && tree[id]) || 0;
// (node s of the middle ring hangs between nodes s and s + 1 of the inner and of the outer ring)
const LINKS = Object.fromEntries(NODES.map(n => [n.id, NODES.filter(q => n.ring === 1 ? q.ring !== 1 && (q.spoke === n.spoke || q.spoke === (n.spoke + 1) % 6) : q.ring === 1 && (q.spoke === n.spoke || q.spoke === (n.spoke + 5) % 6)).map(q => q.id)]));
export const linksOf = id => LINKS[id] || []; // the nodes next to it on a thread
export const isOpen = (tree, id) => !!byId[id] && (byId[id].ring === 0 || lvOf(tree, id) > 0 || LINKS[id].some(q => lvOf(tree, q) > 0));
// what is still to buy to get to a node, itself last: the way along the threads that takes the fewest points
export function wayTo(tree, id) {
  const cost = {}, from = {}, left = new Set(NODES.map(n => n.id)); for (const n of NODES) if (isOpen(tree, n.id)) cost[n.id] = lvOf(tree, n.id) ? 0 : n.cost[0];
  while (left.size) { let k = null; for (const q of left) if (cost[q] !== undefined && (k === null || cost[q] < cost[k])) k = q; if (k === null || k === id) break; left.delete(k);
    for (const q of LINKS[k]) { const c = cost[k] + (lvOf(tree, q) ? 0 : byId[q].cost[0]); if (left.has(q) && (cost[q] === undefined || c < cost[q])) { cost[q] = c; from[q] = k; } } }
  const way = []; for (let q = id; q; q = from[q]) if (q === id || !lvOf(tree, q)) way.unshift(q); return way;
}
export function nextCost(tree, id) { const n = byId[id], l = lvOf(tree, id); return !n || l >= n.max ? null : n.cost[l]; }
export function canBuy(tree, points, id) { const c = nextCost(tree, id); return c !== null && isOpen(tree, id) && points >= c; }
export function buy(tree, points, id) {
  if (!canBuy(tree, points, id)) return null;
  const c = nextCost(tree, id); return { tree: { ...tree, [id]: lvOf(tree, id) + 1 }, points: points - c };
}

// what a tree does. Rates in SI (rad/s, m/s); K factors multiply.
const JUST = [null, { bonus: 0.06, win: 0.15 }, { bonus: 0.09, win: 0.2 }, { bonus: 0.12, win: 0.25 }];
const JET = [0, 4, 7, 10], GLIDE = [0, 0.28, 0.42, 0.56], AIR_DEG = [0, 30, 60, 90], WAVE_R = [0, 5, 7, 9.5], LAND = [0, 3, 5, 7], PULL_R = [0, 3.5, 6, 9], CHEST = [0, 1, 2, 3.5];
export function perksOf(tree) {
  const l = id => lvOf(tree, id), j = JUST[l('just')];
  return {
    launchK: 1 + 0.04 * (l('rubber1') + l('rubber2')),
    just: j ? { ...j } : null,
    jet: JET[l('jet')],          // m/s the jet adds after the release
    glide: GLIDE[l('wing')],     // the share of the fall the wings carry
    airRate: AIR_DEG[l('wing')] * Math.PI / 180, // rad/s more in the air
    spring: l('spring'),         // hops a run
    toughK: 1 - 0.08 * (l('tough1') + l('tough2')),
    blade: l('blade'),
    spare: l('spare'),           // wheels to put back a run
    waveR: WAVE_R[l('wave')], landBoost: LAND[l('wave')],
    xBoost: l('xboost'),
    distK: 1 + 0.15 * l('dist'),
    pickK: 1 + 0.25 * l('pick'),
    magnet: PULL_R[l('magnet')], // m
    chestK: CHEST[l('chest')],
    discount: 0.05 * l('discount'),
    kit: l('kit'),
  };
}
// what a chest holds on a stage: goal: its length, inc: the stage's income factor (progress.incomeK)
export const chestCoins = (goal, inc, perks) => Math.floor(0.1 * goal * inc * perks.distK * perks.chestK);
// the tree before the gadgets (up to save v13): what its levels cost, to give every point back
const OLD_COST = { rubber1: [1, 1, 2, 2, 3], just: [3, 4, 5], rubber2: [4, 5, 6, 7, 8], catapult: [15], dist: [1, 1, 2, 2, 3], pick: [2, 3, 4], cpcoin: [5], bonus: [4, 5, 6], double: [20], discount: [1, 2, 2, 3, 3], head: [4, 6, 8], keyhead: [6, 8], air: [2, 3, 4], tough: [1, 2, 2, 3, 3], landing: [3, 4, 5], xboost: [12] };
export function refundOld(t) { let p = 0; if (t && typeof t === 'object') for (const id in OLD_COST) { const l = Math.max(0, Math.min(OLD_COST[id].length, Math.floor(Number(t[id])) || 0)); for (let i = 0; i < l; i++) p += OLD_COST[id][i]; } return p; }
export const EMPTY_PERKS = Object.freeze(perksOf({}));

// The simulator's spenders: buy until nothing is affordable. 'cheap': the cheapest open node, ties by branch order fly,
// earn, smash, then by place in the branch. 'fly' / 'earn' / 'smash': that branch's first open node with a level left whenever
// affordable, else 'cheap'. 'gadget': saves for the gadget it does not have yet that takes the fewest points, then as 'cheap'.
const TIE = ['fly', 'earn', 'smash'];
export function spend(tree, points, order = 'cheap') {
  let t = { ...tree }, p = points;
  for (;;) {
    let pick = null;
    if (order === 'gadget') {
      let best = null;
      for (const n of NODES) if (n.big && !lvOf(t, n.id)) { const way = wayTo(t, n.id), c = way.reduce((a, q) => a + byId[q].cost[0], 0); if (!best || c < best.c) best = { c, id: way[0] }; }
      if (best) { if (!canBuy(t, p, best.id)) return { tree: t, points: p }; pick = best.id; }
    }
    if (!pick && BRANCHES.includes(order)) {
      const n = NODES.find(q => q.branch === order && canBuy(t, p, q.id));
      if (n) pick = n.id;
    }
    if (!pick) {
      let best = null;
      for (const n of NODES) {
        if (!canBuy(t, p, n.id)) continue;
        const c = nextCost(t, n.id), k = [c, TIE.indexOf(n.branch), n.i];
        if (!best || k[0] < best.k[0] || (k[0] === best.k[0] && (k[1] < best.k[1] || (k[1] === best.k[1] && k[2] < best.k[2])))) best = { id: n.id, k };
      }
      if (best) pick = best.id;
    }
    if (!pick) return { tree: t, points: p };
    ({ tree: t, points: p } = buy(t, p, pick));
  }
}
// the tree a player who spent every point as it came (about 9 a stage: the 100 m marks + 5 at the clear) holds at stage n's start
export const expectedTree = (n, order = 'gadget') => spend({}, 9 * (n - 1), order).tree;

// Just release: while pulling, a ring fills and empties every JUST_CYCLE seconds (full at phase 0.5); a release within
// win/2 of the peak is a hit.
export const JUST_CYCLE = 1.2;
export const justHit = (phase, win) => Math.abs(phase - 0.5) <= win / 2;

// The tree screen's layout (CSS px). web: its middle (x, y), how wide and high the outer ring is (rx, ry), where the three rings
// are (rings, shares of that) and the car's place in the middle (hub); nodes: on the web. What was pressed is shown below it (on a
// wide screen beside it) in one panel: view, where the car does it (the 3D scene shows through), and card, the picture of the
// upgrade now (a) and after (b), its values between them (val), and the button that buys it (buy).
export const RINGS = [0.42, 0.72, 1];
export const angleOf = n => (-120 + 60 * n.spoke + (n.ring === 1 ? 30 : 0)) * Math.PI / 180; // the fly road at the top, then clockwise
export function treeLayout(W, H) {
  const cl = (v, a, b) => Math.max(a, Math.min(b, v)), wide = W > H * 1.05, bh = cl(Math.min(W, H) * 0.1, 30, 44), back = { x: W - 8 - bh, y: 8, w: bh, h: bh }, m = 8;
  const cw = wide ? cl(W * 0.5, 250, 560) : Math.min(560, W - 2 * m), ch = wide ? cl(H * 0.42, 122, 240) : cl(H * 0.27, 122, 240), card = { x: wide ? m : (W - cw) / 2, y: H - m - ch, w: cw, h: ch };
  const BIG = 0.18, SMALL = 0.135, TALL = 1.15, SIN = Math.sin(Math.PI / 3), rim = 1 + BIG + 0.03; // (rim: the outer ring and what hangs over it)
  const box = wide ? { x: card.x + cw + m, y: 4, w: W - card.x - cw - 2 * m, h: H - 8 } : { x: 4, y: 2, w: W - 8, h: 0 };
  if (!wide) { const free = card.y - box.y, wish = 2 * (Math.min(box.w / 2 / rim, 250) * (TALL * SIN + BIG) + 13); box.h = free - Math.max(Math.min(free - wish, H * 0.3), Math.min(H * 0.17, 96), 44); }
  const rx = Math.max(20, Math.min((box.w / 2) / rim, (box.h / 2 - 13) / (SIN + BIG), 250)), ry = Math.min(rx * TALL, (box.h / 2 - 13 - rx * BIG) / SIN), x = box.x + box.w / 2, y = box.y + box.h / 2 + 3;
  const view = wide ? { x: m, y: m, w: cw, h: card.y - m } : { x: card.x, y: box.y + box.h + 4, w: cw, h: card.y - box.y - box.h - 4 };
  const pad = 8, bb = cl(ch * 0.27, 34, 54), up = ch - 3 * pad - bb, val = cl(cw * 0.2, 58, 120), pw = (cw - 2 * pad - val - 8) / 2;
  Object.assign(card, { a: { x: card.x + pad, y: card.y + pad, w: pw, h: up }, val: { x: card.x + pad + pw + 4, y: card.y + pad, w: val, h: up }, b: { x: card.x + pad + pw + val + 8, y: card.y + pad, w: pw, h: up }, buy: { x: card.x + pad, y: card.y + ch - pad - bb, w: cw - 2 * pad, h: bb } });
  const nodes = NODES.map(n => ({ id: n.id, branch: n.branch, big: !!n.big, r: rx * (n.big ? BIG : SMALL), x: x + rx * RINGS[n.ring] * Math.cos(angleOf(n)), y: y + ry * RINGS[n.ring] * Math.sin(angleOf(n)) }));
  const ph = bh * 0.8, pill = { x: wide ? 14 : 6, y: wide ? 14 : 6, w: ph * 2.6, h: ph }; // the points one has
  return { back, pill, view, card, nodes, wide, box, web: { x, y, rx, ry, rings: RINGS, hub: rx * 0.2 } };
}

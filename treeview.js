// The skill tree's screen (canvas 2D, over the game), without a word: the upgrades hang in a spider's web round the car. What is
// pressed is shown in the panel below the web (beside it on a wide screen): the player's own car shows through with the gadget at
// work on it (gadgetplay.js), under it the same little scene twice, as it is now and as it will be, with the values between them,
// and the button that buys it.
import * as tree from './tree.js';
import * as progress from './progress.js';
import { vmaxOf } from './phys.js';

const INK = '#26314a', GREY = '#8b95a7', GOLD = '#ffc83d', LOOP = 3;
export const BRANCH_COL = { fly: '#38a8ff', smash: '#ff6a3d', earn: '#f7b500' };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k, out3 = u => 1 - Math.pow(1 - clamp(u, 0, 1), 3), ease = u => (u = clamp(u, 0, 1), u * u * (3 - 2 * u));

// what node id gives with the tree at tr: a number, and what it is a number of
export function valueOf(id, tr, D, S) {
  const P = tree.perksOf(tr), lv = progress.effOf(D.lv, S.n), top = Math.min(vmaxOf(lv) * P.launchK, S.vTop ? S.vTop + 10 : 1e9), inc = progress.incomeK(S.n);
  switch (id) {
    case 'rubber1': case 'rubber2': return { v: top * 3.6, unit: 'km/h' };
    case 'just': return { v: top * 3.6 * (P.just ? P.just.bonus : 0), unit: 'km/h', plus: true };
    case 'dist': return { v: 100 * inc * P.distK, unit: 'coin', per: '100m' };
    case 'pick': return { v: Math.floor(progress.coinValue(S.n) * inc * P.pickK), unit: 'coin', plus: true };
    case 'chest': return { v: tree.chestCoins(S.goal, inc, P), unit: 'coin', plus: true };
    case 'jet': return { v: P.jet * 3.6, unit: 'km/h', plus: true };
    case 'spring': return { v: P.spring, unit: 'x' }; case 'spare': return { v: P.spare, unit: 'x' };
    case 'magnet': return { v: P.magnet, unit: 'm' };
    case 'discount': return { v: -100 * P.discount, unit: '%' };
    case 'kit': return { v: P.kit, unit: 'Lv', plus: true };
    case 'tough1': case 'tough2': return { v: P.toughK * 100, unit: '%', per: 'hurt' };
    case 'xboost': { const n = progress.boostsOf(D.lv); return n ? { v: n + P.xBoost, unit: 'x' } : { v: P.xBoost, unit: '', plus: true }; } // (no bottle, no boost to count yet)
  }
  return { v: 0, unit: '' };
}
export function valueText(o, fmt) {
  const n = Math.round(o.v), s = o.unit === 'coin' ? fmt(n) : String(Math.abs(n));
  return o.unit === 'Lv' ? (o.plus ? '+' : 'Lv') + s : o.unit === 'x' ? '\u00d7' + s : (o.plus ? '+' : o.unit === '%' && !o.per ? '\u2212' : '') + s + (o.unit === '%' ? '%' : '');
}

// a gadget's sign, in a box of s
export function gadgetIcon(ctx, id, x, y, s) {
  const I = '#26314a', path = (...a) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) ctx.lineTo(a[i], a[i + 1]); ctx.closePath(); }, fs = (f, w = 3) => { ctx.fillStyle = f; ctx.fill(); if (w) { ctx.lineWidth = w; ctx.strokeStyle = I; ctx.stroke(); } }, box = (a, b, w, h, r) => { ctx.beginPath(); ctx.moveTo(a + r, b); ctx.arcTo(a + w, b, a + w, b + h, r); ctx.arcTo(a + w, b + h, a, b + h, r); ctx.arcTo(a, b + h, a, b, r); ctx.arcTo(a, b, a + w, b, r); ctx.closePath(); }, disc = (a, b, r) => { ctx.beginPath(); ctx.arc(a, b, r, 0, 7); };
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 52, s / 52); ctx.lineJoin = ctx.lineCap = 'round';
  switch (id) {
    case 'jet': ctx.rotate(-0.5); path(-14, -6, -36, 1, -14, 8); fs('#ff8a1f', 2.5); path(-14, -3, -25, 1, -14, 5); fs('#fff2b8', 0); path(-15, -8, -7, -5, -7, 7, -15, 10); fs('#5b6472'); box(-8, -9, 30, 20, 9); fs('#d98545'); ctx.fillStyle = '#7a4320'; ctx.fillRect(-1, -8, 4, 18); ctx.fillRect(10, -8, 4, 18); break;
    case 'wing': for (const k of [-1, 1]) { ctx.save(); ctx.scale(k, 1); path(3, -8, 30, -18, 32, -4, 27, 8, 19, 3, 13, 11, 3, 8); fs('#fbeecb'); ctx.lineWidth = 2.5; ctx.strokeStyle = '#9a6232'; ctx.beginPath(); ctx.moveTo(14, -12); ctx.lineTo(13, 9); ctx.moveTo(23, -15); ctx.lineTo(20, 3); ctx.stroke(); ctx.restore(); } box(-4, -13, 8, 27, 4); fs('#9a6232'); break;
    case 'spring': ctx.lineWidth = 9; ctx.strokeStyle = I; const z = () => { ctx.beginPath(); for (let i = 0; i < 5; i++) ctx.lineTo(i % 2 ? 13 : -13, 14 - i * 7); ctx.stroke(); }; z(); ctx.lineWidth = 5; ctx.strokeStyle = '#3fc1f0'; z(); box(-20, 16, 40, 7, 3); fs('#c4ccd6'); box(-20, -23, 40, 7, 3); fs('#c4ccd6'); break;
    case 'blade': path(-24, -14, 24, -14, 21, 13, -21, 13); fs('#ffc21f'); ctx.save(); ctx.clip(); ctx.fillStyle = I; for (let i = -2; i < 3; i++) { path(i * 16 - 2, -16, i * 16 + 5, -16, i * 16 - 5, 16, i * 16 - 12, 16); ctx.fill(); } ctx.restore(); path(-24, -14, 24, -14, 21, 13, -21, 13); ctx.lineWidth = 3; ctx.stroke(); box(-23, 11, 46, 8, 3); fs('#dfe5ec'); break;
    case 'spare': disc(0, 0, 21); fs('#2b2f38'); disc(0, 0, 12); fs('#ffc23a', 2); for (let i = 0; i < 5; i++) { disc(7 * Math.cos(i * 1.257), 7 * Math.sin(i * 1.257), 2); ctx.fillStyle = I; ctx.fill(); } disc(18, -16, 10); fs('#31c653'); ctx.lineWidth = 3.5; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(18, -21); ctx.lineTo(18, -11); ctx.moveTo(13, -16); ctx.lineTo(23, -16); ctx.stroke(); break;
    case 'wave': for (const [r, a] of [[26, 0.55], [17, 1]]) { ctx.globalAlpha = a; ctx.beginPath(); ctx.ellipse(0, 14, r, r * 0.36, 0, 0, 7); ctx.lineWidth = 7; ctx.strokeStyle = I; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = '#ffe27a'; ctx.stroke(); } ctx.globalAlpha = 1; path(-7, -24, 7, -24, 7, -6, 14, -6, 0, 12, -14, -6, -7, -6); fs('#ff6a2d'); break;
    case 'magnet': ctx.rotate(0.45); for (const [w, c] of [[17, I], [11, '#e23a30']]) { ctx.lineWidth = w; ctx.lineCap = 'butt'; ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(-13, 12); ctx.lineTo(-13, -5); ctx.arc(0, -5, 13, Math.PI, 0); ctx.lineTo(13, 12); ctx.stroke(); } for (const k of [-1, 1]) { box(k * 13 - 7, 9, 14, 10, 1); fs('#f4f7fb'); } break;
    case 'chest': box(-23, -3, 46, 22, 3); fs('#a86a36'); ctx.beginPath(); ctx.moveTo(-23, -5); ctx.quadraticCurveTo(-22, -21, -9, -21); ctx.lineTo(9, -21); ctx.quadraticCurveTo(22, -21, 23, -5); ctx.closePath(); fs('#8a5228'); box(-23, -6, 46, 5, 1); fs('#ffc23a', 2); box(-5, -8, 10, 13, 2); fs('#ffc23a', 2); break;
    case 'kit': ctx.lineWidth = 5; ctx.strokeStyle = I; ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(-9, -18); ctx.lineTo(9, -18); ctx.lineTo(9, -8); ctx.stroke(); box(-24, -9, 48, 28, 4); fs('#e23a30'); ctx.fillStyle = '#fff'; ctx.fillRect(-22, 2, 44, 4); box(-5, -1, 10, 10, 2); fs('#ffd23f', 2); break;
  }
  ctx.restore();
}
const BIG = new Set(tree.NODES.filter(n => n.big).map(n => n.id));

// h: the game's drawing helpers (ctx, rr, circ, poly, txt, star, coinIcon, flagIcon, partIcon, slingIcon, arrowRight, nodeIcon,
// fmt, FONT, sfx), size() -> [W, H], game() -> { D, S }, buy(id) -> whether it was bought (the game keeps the save), look(id):
// the node looked at, for the car above (gadgetplay.js)
export function createTreeView(h) {
  const { ctx, rr, circ, poly, txt, star, coinIcon, flagIcon, partIcon, slingIcon, nodeIcon, fmt, FONT, sfx } = h;
  let sel = 'rubber1', L = null, LW = 0, LH = 0, clock = 0, t0 = 0, shake = 0, pop = 0, sparks = [];
  const layout = () => { const [W, H] = h.size(); if (!L || LW !== W || LH !== H) { LW = W; LH = H; L = tree.treeLayout(W, H); } return L; };
  const inR = (p, r, m = 0) => p.x >= r.x - m && p.x <= r.x + r.w + m && p.y >= r.y - m && p.y <= r.y + r.h + m, NO = 'rgba(0,0,0,0)';
  const lvOf = id => h.game().D.tree[id] || 0, shown = () => sel;
  function look(id) { sel = id; t0 = clock; h.look(id); }
  // what to look at first: a gadget one can have now, else anything one can have, else the next one open
  function first() { const { D } = h.game(), can = tree.NODES.filter(n => tree.canBuy(D.tree, D.points, n.id)), open = tree.NODES.filter(n => tree.isOpen(D.tree, n.id) && lvOf(n.id) < n.max); return (can.find(n => n.big && !lvOf(n.id)) || can.find(n => n.big) || can[0] || open.find(n => n.big) || open[0] || tree.NODES[0]).id; }
  function open() { clock = 0; sparks = []; shake = pop = 0; look(first()); }
  function tap(p) { // 'close', 'bought', 'no' (cannot be bought), 'show' or null
    const Lt = layout(); if (inR(p, Lt.back, 8)) return 'close';
    let best = null, bd = 1e9; for (const n of Lt.nodes) { const d = Math.hypot(p.x - n.x, p.y - n.y) - n.r; if (d < bd) { bd = d; best = n; } }
    if (best && bd <= 11 && !inR(p, Lt.card) && !inR(p, Lt.view)) { look(best.id); pop = 1; sfx.tick(0.6); return 'show'; }
    if (!inR(p, Lt.card.buy, 4)) { if (inR(p, Lt.card) || inR(p, Lt.view)) look(sel); return null; } // (once more from the start)
    if (!h.buy(sel)) { shake = 1; sfx.no(); return 'no'; }
    sfx.up(); pop = 1; look(sel); const n = Lt.nodes.find(q => q.id === sel), B = Lt.card.buy, V = Lt.view, x0 = B.x + B.w / 2, y0 = B.y + B.h / 2;
    for (let i = 0; i < 18; i++) sparks.push({ x: x0, y: y0, x1: i % 3 ? V.x + V.w / 2 : n.x, y1: i % 3 ? V.y + V.h * 0.55 : n.y, a: i * 2.4, t: -i * 0.02, r: B.h * 0.2 });
    return 'bought';
  }
  function update(dt) { clock += dt; shake = Math.max(0, shake - dt * 2.5); pop = Math.max(0, pop - dt * 3); for (const p of sparks) p.t += dt; sparks = sparks.filter(p => p.t < 0.7); }

  /* ---- the pictures ---- */
  // the car from the side, its wheels' foot at (x, y), s long. o: ghost, flame (nitro), jet, wing, spring, blade, magnet, kit, lost, noHood, bottles, spares
  function car(x, y, s, rot = 0, o = {}) {
    const g = o.ghost, line = g ? '#5d6678' : INK, c = v => g ? '#7d8799' : v; ctx.save(); ctx.globalAlpha *= g ? 0.55 : 1; ctx.translate(x, y - s * 0.17); ctx.rotate(rot); ctx.scale(s / 100, s / 100); ctx.lineJoin = ctx.lineCap = 'round';
    const fl = (px, py, k, col) => { const f = (26 + 12 * Math.sin(clock * 40)) * k; ctx.fillStyle = col; poly([px, py - 9, px - f * 1.6, py, px, py + 9]); ctx.fill(); ctx.fillStyle = '#fff'; poly([px, py - 4, px - f * 0.8, py, px, py + 4]); ctx.fill(); };
    if (o.spring) { ctx.strokeStyle = '#3fc1f0'; ctx.lineWidth = 6; ctx.beginPath(); for (let i = 0; i < 7; i++) ctx.lineTo(i % 2 ? 11 : -11, 2 + i * 7 * o.spring); ctx.stroke(); ctx.fillStyle = '#c4ccd6'; rr(-17, 2 + 42 * o.spring, 34, 7, 3); ctx.fill(); }
    if (o.flame) fl(-46, -14, 1, '#4fc3ff'); if (o.jet) fl(-42, -58, 1.25, '#ff9a2a');
    ctx.strokeStyle = line; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-46, -8); ctx.lineTo(46, -8); ctx.moveTo(-24, -10); ctx.lineTo(-14, -46); ctx.lineTo(12, -46); ctx.lineTo(28, -10); ctx.stroke(); ctx.strokeStyle = c('#aab4c4'); ctx.lineWidth = 3; ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = line; ctx.fillStyle = c('#7a4a2a'); rr(-13, -26, 16, 18, 5); ctx.fill(); ctx.stroke(); ctx.fillStyle = c('#e2a57c'); circ(-1, -32, 8); ctx.fill(); ctx.stroke(); ctx.fillStyle = c('#5b3a22'); ctx.beginPath(); ctx.arc(-1, -32, 8, Math.PI * 0.95, Math.PI * 1.9); ctx.fill();
    ctx.strokeStyle = c('#d5281f'); ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-5, -25); ctx.quadraticCurveTo(-16, -31 + 3 * Math.sin(clock * 14), -28, -26 + 4 * Math.sin(clock * 14 + 1)); ctx.stroke();
    ctx.strokeStyle = line; ctx.lineWidth = 3; ctx.fillStyle = c('#8c96a8'); rr(-47, -27, 21, 18, 3); ctx.fill(); ctx.stroke(); if (!o.noHood) { ctx.fillStyle = c('#e8483a'); poly([16, -9, 49, -9, 46, -19, 24, -25]); ctx.fill(); ctx.stroke(); }
    for (let i = 0; i < (o.bottles || 0); i++) { ctx.fillStyle = c('#2f7bff'); rr(-46 + i * 11, -50, 9, 22, 4); ctx.fill(); ctx.stroke(); }
    if (o.jet !== undefined) { ctx.fillStyle = '#5b6472'; poly([-36, -64, -42, -68, -42, -48, -36, -52]); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#d98545'; rr(-37, -66, 38, 16, 8); ctx.fill(); ctx.stroke(); }
    if (o.wing !== undefined) { const w = o.wing; ctx.fillStyle = '#fbeecb'; if (w > 0.05) { poly([14, -47, -30, -47, -44 - 8 * w, -47 - 30 * w, 2, -47 - 22 * w]); ctx.fill(); ctx.stroke(); ctx.strokeStyle = '#9a6232'; ctx.beginPath(); ctx.moveTo(-6, -47); ctx.lineTo(-18, -47 - 26 * w); ctx.stroke(); ctx.strokeStyle = line; ctx.fillStyle = '#efdcae'; poly([14, -46, -30, -46, -46, -46 + 14 * w, 0, -46 + 12 * w]); ctx.fill(); ctx.stroke(); } else { rr(-26, -82, 9, 36, 3); ctx.fill(); ctx.stroke(); } }
    if (o.magnet) { ctx.save(); ctx.translate(14, -62); ctx.rotate(-0.3); for (const [lw, q] of [[12, INK], [7, '#e23a30']]) { ctx.lineWidth = lw; ctx.lineCap = 'butt'; ctx.strokeStyle = q; ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(-9, 0); ctx.arc(0, 0, 9, Math.PI, 0, true); ctx.lineTo(9, -8); ctx.stroke(); } ctx.restore(); ctx.strokeStyle = line; ctx.lineWidth = 3; }
    if (o.blade) { ctx.fillStyle = '#ffc21f'; ctx.beginPath(); ctx.moveTo(52, -34); ctx.quadraticCurveTo(62, -10, 72, 12); ctx.lineTo(60, 12); ctx.quadraticCurveTo(50, -8, 46, -32); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    for (const wx of [-32, 32]) { if (o.lost && wx > 0) continue; circ(wx, 0, 17); ctx.fillStyle = c('#2b2b33'); ctx.fill(); ctx.stroke(); circ(wx, 0, 7); ctx.fillStyle = c('#d5dae4'); ctx.fill(); }
    ctx.restore();
  }
  const flag = (x, y, s, col) => { ctx.fillStyle = INK; ctx.fillRect(x - s * 0.04, y - s, s * 0.08, s); ctx.fillStyle = col; ctx.strokeStyle = INK; ctx.lineWidth = s * 0.05; poly([x, y - s, x + s * 0.6, y - s * 0.76, x, y - s * 0.52]); ctx.fill(); ctx.stroke(); };
  const wheel = (x, y, r) => { circ(x, y, r); ctx.fillStyle = '#2b2b33'; ctx.fill(); ctx.lineWidth = r * 0.18; ctx.strokeStyle = INK; ctx.stroke(); circ(x, y, r * 0.45); ctx.fillStyle = '#ffc23a'; ctx.fill(); };
  const crate = (x, y, z, kind, rot = 0) => { ctx.save(); ctx.translate(x, y - z / 2); ctx.rotate(rot); ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, z * 0.07);
    if (kind === 'barrel') { rr(-z * 0.36, -z * 0.5, z * 0.72, z, z * 0.12); ctx.fillStyle = '#d9412f'; ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(-z * 0.34, -z * 0.12, z * 0.68, z * 0.24); }
    else if (kind === 'wreck') { ctx.scale(1.25, 1.25); ctx.fillStyle = '#a5694a'; poly([-z * 0.62, z * 0.28, -z * 0.6, -z * 0.02, -z * 0.3, -z * 0.08, -z * 0.18, -z * 0.36, z * 0.2, -z * 0.36, z * 0.34, -z * 0.04, z * 0.62, 0, z * 0.62, z * 0.28]); ctx.fill(); ctx.stroke(); for (const k of [-0.34, 0.34]) { circ(z * k, z * 0.28, z * 0.13); ctx.fillStyle = '#3a332e'; ctx.fill(); ctx.stroke(); } }
    else { ctx.fillStyle = '#c98f4e'; ctx.fillRect(-z / 2, -z / 2, z, z); ctx.strokeRect(-z / 2, -z / 2, z, z); ctx.beginPath(); ctx.moveTo(-z / 2, -z / 2); ctx.lineTo(z / 2, z / 2); ctx.moveTo(z / 2, -z / 2); ctx.lineTo(-z / 2, z / 2); ctx.stroke(); } ctx.restore(); };
  const pops = (t, a) => { const u = clamp((t - a) / 0.3, 0, 1); return u <= 0 ? 0 : 1 + 0.45 * Math.sin(u * Math.PI) * (1 - u); };
  // one picture: how a run goes with node id at level l. hi: the higher of the two shown (what it can do then sets the scene), b: the later one
  function scene(id, R, t, l, hi, b) {
    const { S } = h.game(), X = k => R.x + R.w * k, Y = k => R.y + R.h * k, H = R.h, g = Y(0.8), s = Math.min(R.w * 0.32, H * 0.46), run = (x0, x1, a, d) => lerp(x0, x1, out3((t - a) / d));
    ctx.save(); rr(R.x, R.y, R.w, R.h, 9); ctx.clip(); const sky = ctx.createLinearGradient(0, R.y, 0, g); sky.addColorStop(0, '#6db9ec'); sky.addColorStop(1, '#e8f5fc'); ctx.fillStyle = sky; ctx.fillRect(R.x, R.y, R.w, R.h); ctx.fillStyle = '#d9ab78'; poly([X(0), g, X(0), Y(0.6), X(0.16), Y(0.5), X(0.3), Y(0.64), X(0.6), Y(0.68), X(0.7), Y(0.55), X(0.88), Y(0.58), X(1), Y(0.68), X(1), g]); ctx.fill();
    const land = (a, z) => { ctx.fillStyle = '#c98f55'; ctx.fillRect(X(a), g, R.w * (z - a), H); ctx.fillStyle = '#6d7480'; ctx.fillRect(X(a), g, R.w * (z - a), H * 0.06); }; if (id !== 'wing') land(0, 1);
    const mark = (k, col, a) => { const q = pops(t, a); if (q) flag(X(k), g, H * 0.42 * q, col); }, lines = (x, k) => { if (k <= 0) return; ctx.strokeStyle = `rgba(255,255,255,${0.9 * k})`; ctx.lineWidth = 2.5; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x - s * (0.7 + 0.1 * i), g - s * (0.15 + 0.2 * i)); ctx.lineTo(x - s * (1.2 + 0.25 * k), g - s * (0.15 + 0.2 * i)); ctx.stroke(); } };
    switch (id) {
      case 'rubber1': case 'rubber2': { const pull = t < 0.6 ? 0.1 * ease(t / 0.55) : 0, end = b ? 0.84 : 0.6, x = t < 0.6 ? 0.24 - pull : run(0.24, end, 0.6, 1.1); slingIcon(X(0.17), g - H * 0.28, H * 0.42, id === 'rubber2' ? '#7b8592' : '#9a5a2a'); if (t < 0.6) { ctx.strokeStyle = '#2a1414'; ctx.lineWidth = b ? 5 : 3; ctx.beginPath(); ctx.moveTo(X(0.17) - H * 0.17, g - H * 0.5); ctx.lineTo(X(x) - s * 0.45, g - s * 0.25); ctx.lineTo(X(0.17) + H * 0.17, g - H * 0.5); ctx.stroke(); } if (b) mark(0.6, GREY, 0.95); lines(X(x), t > 0.6 ? 1 - (t - 0.6) / (b ? 0.9 : 0.55) : 0); car(X(x), g, s); mark(end + 0.04, b ? '#37d05c' : GREY, 1.6); break; }
      case 'jet': { const E = [0.4, 0.58, 0.72, 0.86], end = E[l], burn = l ? 0.35 + 0.28 * l : 0, x = run(0.16, end, 0.25, 0.9 + 0.12 * l); if (b && l) mark(E[l - 1] + 0.04, GREY, 0.6); car(X(x), g, s, l && t > 0.3 && t < 0.3 + burn ? -0.06 : 0, l ? { jet: t > 0.3 && t < 0.3 + burn } : {}); mark(end + 0.05, b ? '#37d05c' : GREY, 1.45); break; }
      case 'wing': { const E = [0.5, 0.68, 0.79, 0.9], edge = 0.3, far = 0.62, end = E[l], u = clamp((t - 0.55) / (l ? 1.15 : 0.62), 0, 1), fly = t > 0.55, x = fly ? lerp(edge, l ? end : 0.47, u) : lerp(-0.1, edge, t / 0.55), drop = l ? 0 : 0.42 * u * u, y = g - (fly ? H * (0.26 * Math.sin(Math.min(1, u * (l ? 1 : 0.8)) * Math.PI) + (l ? 0.1 * (1 - u) : 0.1 * (1 - u))) : H * 0.1 * clamp((x - 0.12) / 0.18, 0, 1)) + H * drop;
        ctx.fillStyle = '#2f7fc4'; ctx.fillRect(X(edge), Y(0.9), R.w * (far - edge), H); ctx.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 3; i++) ctx.fillRect(X(edge + 0.04 + 0.1 * i + 0.02 * Math.sin(clock * 3)), Y(0.93), R.w * 0.05, 2); land(0, edge); land(far, 1); ctx.fillStyle = '#8a5a33'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; poly([X(0.1), g, X(edge), g - H * 0.1, X(edge), g]); ctx.fill(); ctx.stroke();
        if (!l && u >= 1) { const q = clamp((t - 1.17) / 0.5, 0, 1); ctx.fillStyle = `rgba(255,255,255,${1 - q})`; for (let i = -3; i < 4; i++) { circ(X(0.47) + i * s * 0.2 * (1 + q), Y(0.9) - H * (0.3 - 0.05 * Math.abs(i)) * Math.sin(q * Math.PI), s * 0.09); ctx.fill(); } } else car(X(x), y, s, !l ? 1.0 * u : fly && u < 1 ? -0.12 + 0.2 * u : fly ? 0 : -0.12, l ? { wing: fly && u < 0.97 ? ease(u * 5) : 0 } : {}); if (l) { if (b && l > 1) mark(E[l - 1], GREY, 0.9); mark(end + 0.05, b ? '#37d05c' : GREY, 1.75); } break; }
      case 'just': { const cx = X(0.2), cy = Y(0.3), r = H * 0.19, k = clamp(t / 0.9, 0, 1), done = t >= 0.9, end = l ? 0.56 + 0.1 * l : 0.5; if (l) { const w = 0.3 + 0.16 * l; circ(cx, cy, r); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fill(); ctx.lineWidth = r * 0.3; ctx.strokeStyle = 'rgba(38,49,74,.25)'; ctx.stroke(); ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2 - w, -Math.PI / 2 + w); ctx.strokeStyle = GOLD; ctx.lineWidth = r * 0.44; ctx.stroke(); ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI / 2, Math.PI / 2 + Math.PI * k); ctx.strokeStyle = done ? '#37d05c' : INK; ctx.lineWidth = r * 0.26; ctx.stroke(); if (done) star(cx, cy, r * 0.8 * pops(t, 0.9), '#ffd23f', t); }
        const x = done ? run(0.24, end, 0.9, 1.1) : 0.24 - 0.08 * ease(k); lines(X(x), done ? 1 - (t - 0.9) / 0.8 : 0); if (b && l) mark(l > 1 ? 0.5 + 0.1 * l : 0.54, GREY, 1.2); car(X(x), g, s, 0, { flame: l > 0 && done && t < 1.5 }); mark(end + 0.05, b ? '#37d05c' : GREY, 1.9); break; }
      case 'spring': { const w = 0.21, a = 0.75, n = l, u = clamp((t - a) / 0.5, 0, n), i = Math.min(n - 1, Math.floor(u)), f = u >= n ? 1 : u - i, x = t < a ? run(-0.05, 0.22, 0, a) : 0.22 + w * (n ? i + f : 0), y = n && u < n ? 4 * f * (1 - f) * H * 0.34 : 0; car(X(x), g - y, s, 0, n && y > 0 ? { spring: clamp(1.3 - f * 2, 0.15, 1) } : {}); if (b && n) mark(0.27 + w * (n - 1), GREY, a + 0.2); mark(0.27 + w * n, b ? '#37d05c' : GREY, a + 0.5 * n + 0.15); break; }
      case 'tough1': case 'tough2': { const hit = t - 0.6, q = clamp(hit / 0.8, 0, 1), x = hit < 0 ? lerp(-0.12, 0.42, t / 0.6) : 0.42 - 0.03 * out3(q); ctx.fillStyle = '#8a7a6c'; ctx.strokeStyle = INK; ctx.lineWidth = 2; poly([X(0.6), g, X(0.62), g - s * 0.6, X(0.72), g - s * 0.78, X(0.84), g - s * 0.5, X(0.88), g]); ctx.fill(); ctx.stroke(); car(X(x), g, s, hit > 0 && !b ? 0.13 : 0, hit > 0 && !b ? { lost: true, noHood: true } : {}); // what flies off
        if (hit > 0) { const n = b ? 1 : 4; for (let i = 0; i < n; i++) { const a = [-0.9, 0.5, -0.4, 1.0][i], jx = X(0.46) + a * s * 1.1 * q, jy = g - s * 0.3 - (0.9 + 0.25 * i) * s * Math.sin(q * Math.PI) + s * 0.25 * q; ctx.save(); ctx.translate(jx, jy); ctx.rotate(q * (5 + i)); if (i === 1) wheel(0, 0, s * 0.16); else { ctx.fillStyle = i ? '#aab4c4' : '#e8483a'; ctx.strokeStyle = INK; ctx.fillRect(-s * 0.13, -s * 0.05, s * 0.26, s * 0.1); ctx.strokeRect(-s * 0.13, -s * 0.05, s * 0.26, s * 0.1); } ctx.restore(); } if (hit < 0.4) star(X(0.57), g - s * 0.35, s * (b ? 0.3 : 0.5) * (1 - hit), b ? '#fff' : '#ff6a3d', hit * 6); if (b) { ctx.save(); ctx.globalAlpha *= clamp(1.8 - hit, 0, 1); nodeIcon('tough1', X(x), g - s * 0.95, s * 0.6 * pops(hit, 0)); ctx.restore(); } } break; }
      case 'blade': { const kind = ['box', 'barrel', 'wreck'][hi - 1], can = l >= hi, hit = t - 0.65, z = s * [0.5, 0.62, 0.7][hi - 1], x = hit < 0 ? lerp(-0.12, 0.42, t / 0.65) : can ? 0.42 + 0.44 * out3(hit / 1.1) : 0.42 - 0.05 * out3(hit / 0.5), q = clamp(hit / 1.0, 0, 1), fx = can && hit > 0 ? 0.62 + 0.3 * q : 0.62 + (hit > 0 ? 0.03 : 0); crate(X(fx), can && hit > 0 ? g - H * 0.75 * Math.sin(q * 2.2) : g, z, kind, can ? q * 5 : 0); car(X(x), g, s, hit > 0 && !can ? 0.12 : 0, { blade: l > 0, noHood: hit > 0 && !can && !l, lost: hit > 0 && !can }); if (hit > 0 && hit < 0.4) star(X(0.56), g - s * 0.3, s * 0.5 * (1 - hit), can ? '#fff' : '#ff6a3d', hit * 6); if (!can && hit > 0.25) { const c = X(x), y = g - s * 0.98; ctx.strokeStyle = '#ff3b30'; ctx.lineWidth = s * 0.1; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(c - s * 0.14, y - s * 0.14); ctx.lineTo(c + s * 0.14, y + s * 0.14); ctx.moveTo(c + s * 0.14, y - s * 0.14); ctx.lineTo(c - s * 0.14, y + s * 0.14); ctx.stroke(); } break; }
      case 'spare': { const at = [0.26, 0.46, 0.64], T1 = 0.62; let x = 0, lost = false, k = -1, back = 0; const n = Math.floor(t / T1), f = t / T1 - n; if (n <= l) { x = n ? at[n - 1] : -0.1; const to = n < 3 ? at[n] : 0.9; if (n > 0 && f < 0.4) { lost = n > l; back = f / 0.4; k = n - 1; x = at[n - 1]; } else x = lerp(x, to, n ? (f - 0.4) / 0.6 : f); } else { x = at[Math.min(l, 2)]; lost = l < 3; k = l; back = 1; if (l >= 3) x = 0.9; }
        car(X(x), g, s, lost ? 0.13 : back && back < 0.6 ? 0.1 : 0, { lost: lost || back > 0 && back < 0.7 }); if (k >= 0 && k < 3 && n - 1 >= k) { const q = clamp((t - (k + 1) * T1) / 0.5, 0, 1); if (q < 1 || lost) wheel(X(at[k]) + s * (0.35 + 0.8 * q), g - s * 0.16 - s * 0.8 * Math.sin(q * Math.PI), s * 0.16); } if (back > 0 && back < 0.8 && !lost) wheel(X(x) + s * 0.32 * back / 0.8, g - s * (1.0 - 0.84 * back / 0.8), s * 0.17); for (let i = 0; i < l; i++) { ctx.save(); if (t > (i + 1) * T1) ctx.globalAlpha *= 0.3; wheel(X(0.1) + i * s * 0.42, Y(0.16), s * 0.17); ctx.restore(); } if (lost && t > (l + 1) * T1 + 0.3) star(X(x) + s * 0.4, g - s * 0.1, s * 0.12, '#ff6a3d', 0); break; }
      case 'xboost': { const D = h.game().D, n = Math.min(4, Math.max(b ? 1 : 0, progress.boostsOf(D.lv) + (b ? 1 : 0))), each = 0.55, i = Math.min(n - 1, Math.floor(t / each)), end = b ? 0.86 : 0.62, x = n ? lerp(0.12, end, clamp((i + out3((t - i * each) / each)) / n, 0, 1)) : 0.2; if (b) mark(0.67, GREY, 0.8); car(X(x), g, s, 0, { flame: n > 0 && t < n * each && (t - i * each) / each < 0.7, bottles: Math.min(3, n) }); for (let j = 0; j < n; j++) { ctx.save(); ctx.globalAlpha *= t > j * each ? 0.35 : 1; partIcon('nitro', X(0.14) + j * H * 0.24, Y(0.17), H * 0.13); ctx.restore(); } mark(end + 0.05, b ? '#37d05c' : GREY, n * each + 0.1); break; }
      case 'wave': { const u = clamp(t / 0.7, 0, 1), y = g - H * 0.5 * (1 - u * u), hit = t - 0.7, r = [0, 0.27, 0.37, 0.48][l], q = clamp(hit / 0.9, 0, 1); for (const k of [-0.42, -0.32, -0.22, 0.22, 0.32, 0.42]) { const a = Math.abs(k), go = l && hit > 0 && a <= r; crate(X(0.5 + k + (go ? Math.sign(k) * 0.24 * q : 0)), go ? g - H * 0.55 * Math.sin(q * Math.PI) : g, s * 0.32, 'box', go ? q * 6 * Math.sign(k) : 0); } if (l && hit > 0 && hit < 0.6) for (const w of [0, 0.12]) { const v = clamp((hit - w) / 0.45, 0, 1); ctx.beginPath(); ctx.ellipse(X(0.5), g, R.w * r * v, H * 0.12 * v, 0, 0, 7); ctx.lineWidth = 4; ctx.strokeStyle = `rgba(255,226,122,${1 - v})`; ctx.stroke(); } car(X(0.5), Math.min(g, y), s, 0); if (hit > 0 && hit < 0.35) for (const k of [-1, 1]) { circ(X(0.5) + k * s * (0.5 + hit), g, H * 0.05); ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fill(); } break; }
      case 'dist': case 'pick': { const n = b ? 4 : 2, x = lerp(-0.12, 0.62, out3(t / 1.5)), post = 0.42; if (id === 'dist') { ctx.fillStyle = INK; ctx.fillRect(X(post) - 1.5, g - H * 0.4, 3, H * 0.4); const w = Math.min(R.w * 0.36, H * 0.46); rr(X(post) - w / 2, g - H * 0.56, w, H * 0.22, 3); ctx.fillStyle = '#2f9e4f'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke(); txt('100m', X(post), g - H * 0.445, H * 0.14, '#fff', 'center', NO); } else if (X(x) + s * 0.4 < X(post)) coinIcon(X(post), g - s * 0.35, H * 0.11); car(X(x), g, s); for (let i = 0; i < n; i++) { const u = clamp((t - 0.7 - i * 0.1) / 0.5, 0, 1); if (u > 0) coinIcon(lerp(X(post), X(0.88), ease(u)), lerp(g - s * 0.5, g - H * 0.07 - i * H * 0.13, ease(u)) - H * 0.3 * Math.sin(u * Math.PI), H * 0.1); } break; }
      case 'magnet': { const x = lerp(-0.1, 0.92, clamp(t / 2.1, 0, 1)), cy = g - s * 0.5; car(X(x), g, s, 0, { magnet: l > 0 }); for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) { const k = 0.2 + 0.2 * i + (r % 2 ? 0.09 : 0), y0 = r ? g - s * (0.5 + 0.42 * r) : g - s * 0.32, near = x - k + (r ? 0.12 : 0.1), u = r <= l ? clamp(near / 0.13, 0, 1) : 0; if (u >= 1) continue; coinIcon(lerp(X(k), X(x), u * u), lerp(y0, cy, u * u), H * 0.055); } break; }
      case 'chest': { const post = 0.5, x = lerp(-0.12, 0.5, out3(t / 1.1)) + (t > 1.1 ? 0.3 * ease((t - 1.1) / 1.2) : 0), k = clamp(1 - t / 1.0, 0, 1); ctx.fillStyle = INK; ctx.fillRect(X(post) - 1.5, g - H * 0.3, 3, H * 0.3); const w = Math.min(R.w * 0.34, H * 0.42); if (!l) car(X(x), g, s); rr(X(post) - w / 2, g - H * 0.44, w, H * 0.2, 3); ctx.fillStyle = '#2f9e4f'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke(); txt('100m', X(post), g - H * 0.335, H * 0.13, '#fff', 'center', NO);
        if (l) { car(X(x), g, s); if (t < 1.05) { const y = g - s * 0.75 - H * 0.55 * k; ctx.fillStyle = '#ff5a3c'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X(0.56), y - s * 0.42, s * 0.34, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(X(0.56) - s * 0.34, y - s * 0.42); ctx.lineTo(X(0.56), y - s * 0.12); ctx.lineTo(X(0.56) + s * 0.34, y - s * 0.42); ctx.stroke(); gadgetIcon(ctx, 'chest', X(0.56), y, s * 0.5); } else { const n = 3 + 3 * l; for (let i = 0; i < n; i++) { const u = (t - 1.05) / 1.1, a = -Math.PI * (0.12 + 0.76 * i / (n - 1)); if (u < 1) coinIcon(X(0.56) + Math.cos(a) * s * 1.5 * u, g - s * 0.75 + Math.sin(a) * H * 0.62 * u + H * 0.75 * u * u, H * 0.065); } } } break; }
      case 'discount': { const pc = 100 - 5 * l; partIcon(S.key, X(0.3), Y(0.42), H * 0.27); const z = Math.min(H * 0.3, R.w * 0.22) * (b ? pops(t, 0.35) || 0.01 : 1); ctx.save(); ctx.translate(X(0.68), Y(0.42)); ctx.rotate(-0.08 + 0.05 * Math.sin(clock * 4)); ctx.fillStyle = b ? '#ffd23f' : '#dfe4ec'; ctx.strokeStyle = INK; ctx.lineWidth = 2; poly([-z, 0, -z * 0.66, -z * 0.5, z, -z * 0.5, z, z * 0.5, -z * 0.66, z * 0.5]); ctx.fill(); ctx.stroke(); circ(-z * 0.72, 0, z * 0.09); ctx.fillStyle = INK; ctx.fill(); coinIcon(-z * 0.28, 0, z * 0.24); txt(String(pc), z * 0.42, 1, z * 0.6, INK, 'center', NO); ctx.restore(); break; }
      case 'kit': { const parts = ['engine', 'tire', 'handle', 'nitro', 'body'], w = R.w * 0.17; flagIcon(X(0.1), Y(0.32), H * 0.22); if (l) gadgetIcon(ctx, 'kit', X(0.5), Y(0.22) + H * 0.02 * Math.sin(t * 14) * (t < 0.6 ? 1 : 0), H * 0.4); parts.forEach((p, i) => { const x = X(0.5) + (i - 2) * w * 1.06, a = 0.55 + i * 0.12, up = l ? l * ease((t - a) / 0.3) : 0, bh = H * 0.075; for (let k = 0; k < 2 + Math.ceil(up); k++) { const y = Y(0.97) - (k + 1) * bh * 1.12, q = k < 2 ? 1 : clamp(up - (k - 2), 0, 1); rr(x - w * 0.4, y + bh * (1 - q), w * 0.8, bh * q, 2); ctx.fillStyle = k < 2 ? '#7f8a9c' : '#37d05c'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = INK; ctx.stroke(); } partIcon(p, x, Y(0.97) - (2 + up) * bh * 1.12 - H * 0.1, w * 0.4); }); break; }
    }
    ctx.restore(); rr(R.x, R.y, R.w, R.h, 9); ctx.lineWidth = b ? 3.5 : 2; ctx.strokeStyle = b ? '#37d05c' : 'rgba(255,255,255,.35)'; ctx.stroke();
  }

  /* ---- the card: now, after and the button ---- */
  const stars = (x, y, z, l, max, on = '#ffd23f') => { for (let i = 0; i < max; i++) star(x + (i - (max - 1) / 2) * z * 2.1, y, z, i < l ? on : '#4a5468', 0); };
  function num(o, cx, cy, fs, most, col) { // a value with what it counts
    const s = valueText(o, fmt), coin = o.unit === 'coin', tail = o.unit === 'km/h' || o.unit === 'm' ? o.unit : '', ks = o.unit === 'km/h' ? 0.44 : 0.6; let f = fs, m; const go = () => { ctx.font = `900 ${f}px ${FONT}`; const a = ctx.measureText(s).width; ctx.font = `800 ${Math.max(11, f * ks)}px ${FONT}`; m = { a, u: Math.max(11, f * ks), t: tail ? ctx.measureText(tail).width + 2 : 0, c: coin ? f * 0.95 : o.per === 'hurt' ? f * 0.9 : 0 }; m.w = m.a + m.t + m.c; }; go(); if (m.w > most) { f *= most / m.w; go(); }
    let x = cx - m.w / 2; if (coin) coinIcon(x + f * 0.42, cy, f * 0.4); else if (o.per === 'hurt') star(x + f * 0.4, cy, f * 0.42, '#ff6a3d', 0.3); x += m.c; txt(s, x, cy + 1, f, col, 'left', NO); if (tail) txt(tail, x + m.a + 2, cy + f * 0.14, m.u, col, 'left', NO);
  }
  const lock = (x, y, z, col) => { ctx.lineWidth = z * 0.22; ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(x, y - z * 0.2, z * 0.38, Math.PI, 0); ctx.stroke(); rr(x - z * 0.55, y - z * 0.2, z * 1.1, z * 0.82, z * 0.15); ctx.fillStyle = col; ctx.fill(); };
  function button(B) {
    const { D } = h.game(), nd = tree.nodeOf(sel), lv = lvOf(sel), can = tree.canBuy(D.tree, D.points, sel), cx = B.x + B.w / 2 + Math.sin(clock * 50) * B.w * 0.02 * shake, cy = B.y + B.h / 2;
    if (lv >= nd.max) { const z = B.h * 0.4; ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; poly([cx - z, cy + z * 0.65, cx - z * 1.1, cy - z * 0.5, cx - z * 0.45, cy, cx, cy - z * 0.85, cx + z * 0.45, cy, cx + z * 1.1, cy - z * 0.5, cx + z, cy + z * 0.65]); ctx.fill(); ctx.stroke(); return; } // a crown: nothing more to buy
    ctx.save(); ctx.translate(cx, cy); const k = can ? 1 + 0.02 * Math.sin(clock * 6) : 1; ctx.scale(k, k); rr(-B.w / 2, -B.h / 2, B.w, B.h, B.h * 0.36); if (can) { const q = ctx.createLinearGradient(0, -B.h / 2, 0, B.h / 2); q.addColorStop(0, '#4be06a'); q.addColorStop(1, '#22a63f'); ctx.fillStyle = q; } else ctx.fillStyle = '#39445c'; ctx.fill();
    const fs = B.h * 0.56; if (!tree.isOpen(D.tree, sel)) { const way = tree.wayTo(D.tree, sel).slice(0, -1), z = B.h * 0.38, st = z * 3.1, x0 = -way.length * st / 2; way.forEach((id, i) => { circ(x0 + i * st, 0, z); ctx.fillStyle = '#fff'; ctx.fill(); nodeIcon(id, x0 + i * st, 0, z * 1.25); h.arrowRight(x0 + (i + 0.5) * st, 0, z * 1.1, '#aeb8ca'); }); lock(x0 + way.length * st, 0, B.h * 0.38, '#8b95a7'); } // those first
    else { const c = nd.cost[lv], str = can ? String(c) : `${D.points}/${c}`; ctx.font = `900 ${fs}px ${FONT}`; const tw = ctx.measureText(str).width, x = -(tw + fs * 1.15) / 2; star(x + fs * 0.45, 0, fs * 0.54, '#ffd23f', 0); txt(str, x + fs * 1.15, 1, fs, can ? '#fff' : '#aeb8ca', 'left', NO); if (!can) { ctx.save(); rr(-B.w / 2, -B.h / 2, B.w, B.h, B.h * 0.36); ctx.clip(); ctx.fillStyle = 'rgba(255,210,63,.28)'; ctx.fillRect(-B.w / 2, -B.h / 2, B.w * Math.min(1, D.points / c), B.h); ctx.restore(); } }
    ctx.restore();
  }
  function cardOf(C) {
    const { D, S } = h.game(), nd = tree.nodeOf(sel), lv = lvOf(sel), max = lv >= nd.max, big = BIG.has(sel), t = (clock - t0) % LOOP, col = BRANCH_COL[nd.branch], V = l => valueOf(sel, { ...D.tree, [sel]: l }, D, S), a = V(lv), b = V(Math.min(nd.max, lv + 1)), has = a.unit !== '';
    ctx.save();
    if (max) { const w = C.a.w * 1.25, R = { x: C.x + 8, y: C.a.y, w, h: C.a.h }; scene(sel, R, t, nd.max, nd.max, true); const cx = (R.x + R.w + C.x + C.w - 8) / 2; nodeIcon(sel, cx, C.a.y + C.a.h * 0.28, C.a.h * 0.42); stars(cx, C.a.y + C.a.h * 0.6, Math.min(10, C.a.h * 0.08), nd.max, nd.max); if (has) num(a, cx, C.a.y + C.a.h * 0.85, C.a.h * 0.22, C.x + C.w - 8 - R.x - R.w - 8, '#ffd23f'); }
    else { scene(sel, C.a, t, lv, lv + 1, false); scene(sel, C.b, t, lv + 1, lv + 1, true); const v = C.val, cx = v.x + v.w / 2, most = v.w - 4, fs = Math.min(v.h * 0.25, 30);
      if (has) { num(a, cx, v.y + v.h * 0.2, fs * 0.82, most, '#9aa6ba'); h.arrowRight(cx, v.y + v.h * 0.5, Math.min(v.w * 0.5, v.h * 0.34) * (1 + 0.06 * Math.sin(clock * 6)), '#37d05c'); num(b, cx, v.y + v.h * 0.82, fs * 1.1, most, '#5dff7a'); }
      else { nodeIcon(sel, cx, v.y + v.h * 0.24, Math.min(v.w * 0.62, v.h * 0.42)); h.arrowRight(cx, v.y + v.h * 0.62, Math.min(v.w * 0.55, v.h * 0.36) * (1 + 0.06 * Math.sin(clock * 6)), '#37d05c'); }
      if (big) for (const [q, l] of [[C.a, lv], [C.b, lv + 1]]) { const z = Math.min(7, q.w * 0.05); rr(q.x + q.w - z * 7.4, q.y + 4, z * 7, z * 2.5, z * 1.2); ctx.fillStyle = 'rgba(17,26,46,.72)'; ctx.fill(); stars(q.x + q.w - z * 3.9, q.y + 4 + z * 1.25, z * 0.92, l, 3); } }
    button(C.buy); ctx.restore();
  }
  /* ---- the web ---- */
  const NIGHT = '#0f1729', LV = lv => ({ jet: lv.jet ? false : undefined, wing: lv.wing ? 0.75 : undefined, blade: lv.blade > 0, magnet: lv.magnet > 0, bottles: lv.xboost || 0 });
  // the point on ring k (a share of the outer one) at angle a
  const at = (w, k, a) => [w.x + w.rx * k * Math.cos(a), w.y + w.ry * k * Math.sin(a)], spot = (w, n) => at(w, w.rings[n.ring], tree.angleOf(n));
  const join = (w, a, b) => { const p = a ? spot(w, a) : [w.x, w.y], q = spot(w, b), k = a ? 5 * pop * Math.sin(clock * 30 + a.i) : 0; ctx.beginPath(); ctx.moveTo(...p); ctx.quadraticCurveTo((p[0] + q[0]) / 2 + k, (p[1] + q[1]) / 2 + k, ...q); ctx.stroke(); };
  function web(Lt) {
    const { D } = h.game(), w = Lt.web, B = Lt.box, has = id => lvOf(id) > 0, SOFT = 'rgba(214,226,246,.42)', NEXT = 'rgba(255,255,255,.9)'; ctx.save(); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.rect(Lt.wide ? B.x - 4 : 0, 0, Lt.wide ? B.w + 12 : h.size()[0], Lt.wide ? h.size()[1] : Lt.view.y - 4); ctx.clip();
    // behind each road's nodes a soft glow in its colour
    tree.BRANCHES.forEach((br, b) => { const [x, y] = at(w, 0.72, (-90 + 120 * b) * Math.PI / 180), R = Math.max(w.rx, w.ry) * 0.95, q = ctx.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, BRANCH_COL[br] + '4a'); q.addColorStop(1, BRANCH_COL[br] + '00'); ctx.fillStyle = q; ctx.fillRect(x - R, y - R, R * 2, R * 2); });
    // the lines between the nodes, and nothing else behind them: walked ones shine, the next ones are white
    const lines = [], push = (a, b) => { const x = !a || has(a.id), y = has(b.id); lines.push({ a, b, k: x && y ? 2 : x || y ? 1 : 0, col: BRANCH_COL[b.branch] }); };
    for (const n of tree.NODES) { if (n.ring === 0) push(null, n); else for (const q of tree.linksOf(n.id)) if (tree.nodeOf(q).ring < n.ring) push(tree.nodeOf(q), n); }
    lines.sort((p, q) => p.k - q.k); for (const l of lines) { if (l.k === 2) { ctx.strokeStyle = '#0a1120'; ctx.lineWidth = 9; join(w, l.a, l.b); } ctx.strokeStyle = l.k === 2 ? l.col : l.k ? NEXT : SOFT; ctx.lineWidth = [1.6, 2.6, 5.5][l.k]; join(w, l.a, l.b); }
    // to a closed node: the way there runs in gold
    if (!tree.isOpen(D.tree, sel)) { const way = tree.wayTo(D.tree, sel), n0 = tree.nodeOf(way[0]); let p = n0.ring === 0 ? null : tree.nodeOf(tree.linksOf(n0.id).find(has)); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4.5; ctx.setLineDash([3, 10]); ctx.lineDashOffset = -clock * 32; for (const id of way) { const n = tree.nodeOf(id); join(w, p, n); p = n; } ctx.setLineDash([]); }
    // the car in the middle, with what it carries
    circ(w.x, w.y, w.hub); ctx.fillStyle = '#e9f1fb'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.save(); circ(w.x, w.y, w.hub); ctx.clip(); ctx.fillStyle = '#c98f55'; ctx.fillRect(w.x - w.hub, w.y + w.hub * 0.52, w.hub * 2, w.hub); car(w.x, w.y + w.hub * 0.56, w.hub * 1.35, 0, LV(D.tree)); ctx.restore();
    for (const n of Lt.nodes) { const nd = tree.nodeOf(n.id), lv = lvOf(n.id), on = tree.isOpen(D.tree, n.id), max = lv >= nd.max, can = tree.canBuy(D.tree, D.points, n.id), me = n.id === sel, col = BRANCH_COL[n.branch], r = n.r * (1 + (me ? 0.08 + 0.2 * pop : 0) + (can && !me ? 0.04 * Math.sin(clock * 5) : 0));
      if (me) { circ(n.x, n.y, r + 6); ctx.fillStyle = '#fff'; ctx.fill(); } else if (can) { circ(n.x, n.y, r + 4); ctx.fillStyle = '#5dff7a'; ctx.fill(); }
      circ(n.x, n.y, r); const q = ctx.createLinearGradient(0, n.y - r, 0, n.y + r); q.addColorStop(0, !on ? '#4d586f' : lv ? '#ffffff' : '#dfe7f3'); q.addColorStop(1, !on ? '#39435a' : lv ? '#ffe9b0' : '#b9c5d8'); ctx.fillStyle = q; ctx.fill(); ctx.lineWidth = n.big ? 4 : 3; ctx.strokeStyle = on ? col : '#59657e'; ctx.stroke();
      ctx.save(); if (!on) ctx.globalAlpha *= 0.45; nodeIcon(n.id, n.x, n.y, r * (n.big ? 1.35 : 1.15)); ctx.restore(); if (!on) lock(n.x + r * 0.72, n.y - r * 0.62, r * 0.46, '#aeb8ca');
      if (n.big) stars(n.x, n.y + r, Math.min(7, r * 0.24), lv, nd.max); else for (let i = 0; i < nd.max; i++) { const w = r * 0.36; rr(n.x + (i - nd.max / 2) * (w + 2) + 1, n.y + r - w * 0.3, w, w * 0.75, 2); ctx.fillStyle = i < lv ? (max ? '#ffd23f' : '#37d05c') : '#46516a'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#0a1120'; ctx.stroke(); }
      if (on && !max) { const c = String(nd.cost[lv]), z = Math.max(11, r * 0.42); ctx.font = `900 ${z}px ${FONT}`; const w = ctx.measureText(c).width + z * 1.7, x = n.x + r * 0.45, y = n.y - r - z * 0.35; rr(x, y, w, z * 1.4, z * 0.7); ctx.fillStyle = can ? '#22a63f' : '#39445c'; ctx.fill(); star(x + z * 0.75, y + z * 0.7, z * 0.46, '#ffd23f', 0); txt(c, x + z * 1.35, y + z * 0.74, z, '#fff', 'left', NO); } }
    ctx.restore();
  }
  // the panel with the preview of what was pressed: the car above, the card under it, a beak toward the node
  function panel(Lt) {
    const V = Lt.view, C = Lt.card, [W, H] = h.size(), col = BRANCH_COL[tree.nodeOf(sel).branch], n = Lt.nodes.find(q => q.id === sel), P = { x: V.x, y: V.y, w: V.w, h: C.y + C.h - V.y }, z = 9;
    ctx.save(); ctx.fillStyle = NIGHT; ctx.beginPath(); ctx.rect(0, 0, W, H); const k = 15; ctx.moveTo(V.x + k, V.y); ctx.arcTo(V.x, V.y, V.x, V.y + k, k); ctx.lineTo(V.x, V.y + V.h); ctx.lineTo(V.x + V.w, V.y + V.h); ctx.arcTo(V.x + V.w, V.y, V.x + V.w - k, V.y, k); ctx.closePath(); ctx.fill('evenodd');
    const q = ctx.createLinearGradient(0, V.y + V.h - 22, 0, V.y + V.h); q.addColorStop(0, 'rgba(17,26,46,0)'); q.addColorStop(1, '#111a2e'); ctx.fillStyle = q; ctx.fillRect(V.x, V.y + V.h - 22, V.w, 23); ctx.restore();
    web(Lt);
    ctx.save(); rr(P.x, P.y, P.w, P.h, 16); ctx.lineWidth = 3 + 3 * pop; ctx.strokeStyle = col; ctx.stroke(); ctx.fillStyle = '#111a2e'; ctx.fillRect(C.x + 2, C.y - 0.5, C.w - 4, C.h - 16); rr(C.x + 2, C.y + 8, C.w - 4, C.h - 10, 14); ctx.fill();
    ctx.fillStyle = col; if (Lt.wide) { const y = clamp(n.y, P.y + 24, P.y + P.h - 24); poly([P.x + P.w, y - z, P.x + P.w + z, y, P.x + P.w, y + z]); } else { const x = clamp(n.x, P.x + 24, P.x + P.w - 24); poly([x - z, P.y, x, P.y - z, x + z, P.y]); } ctx.fill(); ctx.restore();
  }
  function draw() {
    const Lt = layout(), { D } = h.game(), a = Math.min(1, clock * 6); ctx.save(); ctx.globalAlpha = a;
    panel(Lt); cardOf(Lt.card);
    for (const p of sparks) if (p.t > 0) { const u = p.t / 0.7, e = u * u; star(lerp(p.x, p.x1, e) + Math.cos(p.a) * 40 * Math.sin(u * Math.PI), lerp(p.y, p.y1, e) + Math.sin(p.a) * 40 * Math.sin(u * Math.PI), p.r * (1.2 - u * 0.6), '#ffd23f', p.t * 8); }
    const b = Lt.back, z = b.w * 0.2, cx = b.x + b.w / 2, cy = b.y + b.h / 2; circ(cx, cy, b.w / 2); ctx.fillStyle = 'rgba(17,26,46,.8)'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = b.w * 0.11; ctx.beginPath(); ctx.moveTo(cx - z, cy - z); ctx.lineTo(cx + z, cy + z); ctx.moveTo(cx + z, cy - z); ctx.lineTo(cx - z, cy + z); ctx.stroke();
    const ps = fmt(D.points), ph = Lt.pill.h, px = Lt.pill.x; ctx.font = `900 ${ph * 0.6}px ${FONT}`; const pw = ph + ctx.measureText(ps).width + ph * 0.4; rr(px, px, pw, ph, ph / 2); ctx.fillStyle = 'rgba(38,49,74,.92)'; ctx.fill(); star(px + ph / 2, px + ph / 2, ph * 0.38, '#ffd23f', 0); txt(ps, px + ph * 0.95, px + ph / 2 + 1, ph * 0.6, '#fff', 'left');
    ctx.restore();
  }
  return { open, tap, update, draw, layout, shown };
}

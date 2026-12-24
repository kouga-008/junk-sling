// Gradual damage for car3d: pure logic, no imports. Parts sit at car-space points (or boxes); a hit at point p with `amount`
// takes amount * w from every unbroken part, w falling off with distance. Glass cracks at half, everything breaks at 0.
import { armorOf } from './progress.js';
const REACH = 1.6;

// distance from a hit to a part: to its box when it has half sizes h (a long panel is hit anywhere on it), else to its point
function distTo(q, p) {
  if (!q.h) return Math.hypot(q.p[0] - p[0], q.p[1] - p[1], q.p[2] - p[2]);
  let s = 0; for (let i = 0; i < 3; i++) { const e = Math.max(0, Math.abs(p[i] - q.p[i]) - q.h[i]); s += e * e; }
  return Math.sqrt(s);
}
export function createDamage(parts) {
  const P = parts.map(p => ({ ...p, hp0: p.hp, cracked: false }));
  const dmg = {
    parts: P, total: 0, broken: new Set(),
    hit(p, amount) {
      const res = []; dmg.total += amount;
      for (const q of P) {
        if (dmg.broken.has(q.id)) continue;
        const w = Math.max(0, 1 - distTo(q, p) / REACH) ** 1.5;
        if (w <= 0) continue;
        q.hp -= amount * w;
        if (q.kind === 'glass' && !q.cracked && q.hp < q.hp0 / 2) { q.cracked = true; res.push({ id: q.id, what: 'crack' }); }
        if (q.hp <= 0) { dmg.broken.add(q.id); res.push({ id: q.id, what: 'break' }); }
      }
      return res;
    },
    mend(id) { const q = P.find(o => o.id === id); if (q) { q.hp = q.hp0; q.cracked = false; } dmg.broken.delete(id); }, // a new one in its place
    reset() { for (const q of P) { q.hp = q.hp0; q.cracked = false; } dmg.broken.clear(); dmg.total = 0; },
  };
  return dmg;
}

// how much a change of velocity dv (m/s) hurts: nothing below 2.5; a bare or paper car crumples, a stronger Body takes less
// how hard hits wear the car: speed change below `floor` m/s does nothing, each m/s over it takes `k` (mutable, for tuning)
export const DMG = { floor: 1.0, k: 0.34 };
export function impactAmount(dv, bodyLv) { return Math.max(0, dv - DMG.floor) * DMG.k * armorOf(bodyLv); }
// the hull dragged over the ground, a log, a curb or a rock (phys 'scrape' events): the wear, less what the body keeps out
export function scrapeAmount(amount, bodyLv) { return amount * armorOf(bodyLv); }
// what a hit the physics reports takes from the parts, all counted: the body, how rough the stage is (wear), the skill tree's
// toughness, and the blade before the nose
const NOSE = -1.4, BLADE_K = [1, 0.75, 0.55, 0.4];
export const hitAmount = (e, bodyLv, wear, perks) => (e.type === 'impact' ? impactAmount(e.dv, bodyLv) * (e.p[2] < NOSE ? BLADE_K[perks.blade || 0] : 1) : e.type === 'scrape' ? scrapeAmount(e.amount, bodyLv) : 0) * (wear ?? 1) * perks.toughK;

export const WHEELS = ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'];
// what the broken parts change about driving
export function effectsOf(broken) {
  return {
    lostWheels: WHEELS.map((id, i) => broken.has(id) ? i : -1).filter(i => i >= 0),
    steerFactor: broken.has('wing') ? 0.5 : 1,
    maxBottles: 3 - [0, 1, 2].filter(i => broken.has('bottle' + i)).length,
    lostBottles: [0, 1, 2].filter(i => broken.has('bottle' + i)),
  };
}

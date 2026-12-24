// The gadgets at work: turns what the physics reports into what is seen and heard in a run, and plays each gadget's act on the
// standing car for the tree screen. h: { THREE, scene, coinGeo, coinMat, emit(kind, ...), sfx, ground(x, z) -> y }
import { createGadgets, createChest, createShock } from './gadgets.js';
import * as tree from './tree.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, damp = (l, dt) => 1 - Math.exp(-l * dt), rnd = (a, b) => a + Math.random() * (b - a);
export const ACT = 2.8, PULL_T = 0.32, CHEST_T = 0.75;
export const levelsOf = t => Object.fromEntries(tree.NODES.filter(n => n.big).map(n => [n.id, (t && t[n.id]) || 0]));

export function createGadgetPlay(h) {
  const { THREE } = h, st = { jet: 0, wing: 0, spring: 0, wave: 0, blade: 0, magnet: 0, kit: 0, wind: 0, spare: undefined }, offset = new THREE.Vector3(), v = new THREE.Vector3();
  let gad = null, lv = {}, clock = 0, act = null, actT = 0, actLast = 0, wasOpen = false, shockT = 1, shockR = 5, pulls = new Map(), drops = [];
  const shock = createShock(); h.scene.add(shock.group);
  const coins = Array.from({ length: 9 }, () => { const o = new THREE.Mesh(h.coinGeo, h.coinMat); o.visible = false; o.castShadow = true; h.scene.add(o); return o; });
  const stage = createChest(); stage.group.visible = false; h.scene.add(stage.group); // the tree screen's chest
  const pool = [];
  const hideAct = () => { for (const o of coins) o.visible = false; stage.group.visible = false; offset.set(0, 0, 0); shock.set(1, 0); };
  function mount(model) { if (gad) { gad.group.removeFromParent(); gad.dispose(); } gad = createGadgets(model.type, model.shape); model.group.add(gad.group); gad.show(lv); }
  function refresh(t, ghost = null) { lv = levelsOf(t); if (gad) gad.show(lv, ghost); }
  function reset() { pulls.clear(); for (const d of drops) { d.c.group.visible = false; pool.push(d.c); } drops = []; Object.assign(st, { jet: 0, wing: 0, spring: 0, wave: 0, blade: 0, magnet: 0, kit: 0, wind: 0, spare: lv.spare || 0 }); shockT = 1; shock.set(1, 0); wasOpen = false; if (gad) gad.tick(clock, st); }
  const dust = (p, n, r) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; h.emit('smoke', p.x + Math.cos(a) * r, p.y + 0.2, p.z + Math.sin(a) * r, Math.cos(a) * 5, 1.2, Math.sin(a) * 5, 0.7, [0.9, 0.84, 0.72, 0.5], 0, 2.5); } };
  const burst = (p, n) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28); h.emit('bits', p.x, p.y + 0.8, p.z, Math.cos(a) * rnd(1, 4.5), rnd(4, 9), Math.sin(a) * rnd(1, 4.5), rnd(0.6, 1.1), [1, 0.78, 0.16, 1], 14, 0.2); } };
  // e: a physics event; car: where the car is; true when it was a gadget's
  function event(e, car) {
    switch (e.type) {
      case 'hop': st.spring = 1; h.sfx.spring(); dust(car, 10, 0.8); return true;
      case 'shock': shockT = 0; shockR = e.r; st.wave = 1; h.sfx.slam(); shock.group.position.set(car.x, h.ground(car.x, car.z) + 0.12, car.z); dust(car, 16, 1.4); return true;
      case 'swept': st.blade = 1; h.sfx.clang(); return true;
      case 'spare': h.sfx.wheel(); return true;
      case 'coin': if (e.far) { pulls.set(e.i, 0); st.magnet = 1; } return false;
    } return false;
  }
  // a chest comes down where the car will be in CHEST_T s
  function chest(coins) { const c = pool.pop() || createChest(); if (!c.group.parent) h.scene.add(c.group); c.group.visible = true; c.set(0, 1); drops.push({ c, coins, t: 0, y: rnd(-0.5, 0.5) }); h.sfx.drop(); }
  const pull = i => pulls.has(i) ? pulls.get(i) / PULL_T : null; // how far a coin on its way to the car is
  function update(dt, wc, car, vel) { // in a run; wc: the physics' car
    clock += dt; if (!gad) return; const open = wc.glide || (wc.air && lv.wing > 0 && st.wing > 0.3) ? 1 : 0; if (open && !wasOpen) h.sfx.flap(); wasOpen = !!open;
    st.jet = wc.jetT > 0 && lv.jet ? 0.6 + 0.4 * Math.min(1, wc.jetT) : 0; st.wing += ((lv.wing ? open : 0) - st.wing) * damp(open ? 13 : 9, dt); st.spring *= Math.exp(-(st.spring > 0.4 ? 2.2 : 8) * dt); st.wave *= Math.exp(-7 * dt); st.blade *= Math.exp(-9 * dt); st.magnet *= Math.exp(-4 * dt); st.kit = 0; st.wind = Math.min(1, wc.speed / 25); if (wc.spares !== undefined) st.spare = wc.spares;
    if (st.jet > 0) for (let i = 0; i < 2; i++) { v.set(rnd(-0.3, 0.3), 1.8, 1.9); gad.group.localToWorld(v); h.emit('spark', v.x, v.y, v.z, -vel.x * 0.2 + rnd(-1, 1), rnd(-0.5, 1.5), -vel.z * 0.2 + rnd(-1, 1), 0.35, [1, 0.62, 0.2, 1], 0, 1); }
    for (const [i, t] of pulls) if (t + dt >= PULL_T) pulls.delete(i); else pulls.set(i, t + dt);
    for (const d of drops) { d.t += dt; const u = d.t / CHEST_T, k = Math.max(0, 1 - u); d.c.group.position.set(car.x + vel.x * CHEST_T * k, car.y + 0.6 + 13 * k * k + 1.2 * k, car.z + vel.z * CHEST_T * k); d.c.group.rotation.y = d.y + d.t; d.c.set(ease(u * 3 - 2), clamp(3.2 * k, 0, 1)); if (u >= 1) { d.done = true; d.c.group.visible = false; pool.push(d.c); burst(car, 22); h.sfx.cash(); h.paid(d.coins); } } drops = drops.filter(d => !d.done);
    if (shockT < 1) { shockT = Math.min(1, shockT + dt / 0.42); shock.set(1 + (shockR - 1) * (1 - (1 - shockT) ** 2), 1 - shockT); } gad.tick(clock, st);
  }
  /* ---- the acts on the tree screen ---- */
  function look(id, t) { act = id; actT = 0; actLast = 0; hideAct(); refresh(t, tree.nodeOf(id).big ? id : null); Object.assign(st, { jet: 0, wing: 0, spring: 0, wave: 0, blade: 0, magnet: 0, kit: 0, wind: 0.2, spare: undefined }); }
  function leave(t) { act = null; hideAct(); refresh(t); reset(); if (gad) gad.tick(clock, st); }
  const passed = k => actLast < k && actT % ACT >= k;
  function play(dt, car, right, ahead) { // car: where it stands; right, ahead: unit vectors on the ground
    clock += dt; actT += dt; const t = actT % ACT, l = Math.max(1, lv[act] || 0), hit = k => actLast < k && t >= k || t < actLast && k < 0.02; for (const k of ['jet', 'wing', 'spring', 'wave', 'blade', 'magnet', 'kit']) st[k] = 0; offset.set(0, 0, 0);
    const put = (o, a, r, y) => { o.visible = true; o.position.set(car.x + ahead.x * a + right.x * r, car.y + y, car.z + ahead.z * a + right.z * r); };
    switch (act) {
      case 'jet': if (t > 0.35 && t < 2.1) { st.jet = Math.min(1, (t - 0.35) * 6) * Math.min(1, (2.1 - t) * 4); offset.set(ahead.x * 0.12 * st.jet + rnd(-0.012, 0.012), rnd(0, 0.02), ahead.z * 0.12 * st.jet); if (Math.random() < 0.6) { v.set(rnd(-0.3, 0.3), 1.8, 2); gad.group.localToWorld(v); h.emit('spark', v.x, v.y, v.z, -ahead.x * 6, rnd(-0.5, 1), -ahead.z * 6, 0.4, [1, 0.62, 0.2, 1], 0, 1); } } break;
      case 'wing': st.wing = ease((t - 0.3) * 3.2) * (1 - ease((t - 2.2) * 2.6)); offset.y = 0.55 * ease((t - 0.5) * 1.6) * (1 - ease((t - 2.05) * 2.4)) + 0.05 * Math.sin(t * 5) * st.wing; break;
      case 'spring': { const n = l, w = 2.4 / n, u = (t - 0.2) / w, k = u >= 0 && u < n ? u % 1 : 1; offset.y = 0.95 * 4 * k * (1 - k) * (n > 1 ? 0.85 : 1); st.spring = k < 0.12 ? k / 0.12 : clamp(1 - (k - 0.12) * 1.5, 0, 1) * (u < n ? 1 : 0); break; }
      case 'wave': { const k = t < 0.9 ? ease(t / 0.8) : t < 1.05 ? 1 - ((t - 0.9) / 0.15) ** 2 : 0; offset.y = 0.9 * k; const q = clamp((t - 1.05) / 0.7, 0, 1); st.wave = t > 0.98 && t < 1.7 ? 1 - q : 0; if (t >= 1.05) { shock.group.position.set(car.x, car.y + 0.12, car.z); shock.set(1 + 3.4 * (0.6 + 0.2 * l) * (1 - (1 - q) ** 2), 1 - q); } else shock.set(1, 0); if (hit(1.05)) dust(car, 16, 1.4); break; }
      case 'blade': st.blade = t > 0.3 && t < 2.2 ? Math.abs(Math.sin((t - 0.3) * 5)) : 0; offset.set(ahead.x * 0.35 * st.blade, 0, ahead.z * 0.35 * st.blade); break;
      case 'spare': if (hit(0.5)) h.wheel(false); if (hit(1.15)) h.wheel(true); offset.y = t > 0.55 && t < 1.15 ? -0.05 : 0.1 * Math.max(0, 1 - Math.abs(t - 1.25) * 8); break;
      case 'magnet': st.magnet = 1; coins.forEach((o, i) => { if (i >= 3 + 2 * l) { o.visible = false; return; } const k = (t / ACT * 2 + i / 9) % 1, a = i * 2.4, r = (1.6 + 0.9 * l) * (1 - k * k); put(o, 0.4 + Math.cos(a) * r, Math.sin(a) * r, 0.6 + 1.3 * k * k); o.scale.setScalar(1 - 0.6 * k ** 6); o.rotation.y = clock * 4 + i; }); break;
      case 'chest': { const k = Math.max(0, 1 - t / 1.0), op = ease((t - 1.05) * 4); put(stage.group, 2.1, -1.9, 3.6 * k); stage.group.rotation.y = h.face; stage.set(op, clamp(4 * k, 0, 1)); coins.forEach((o, i) => { const u = t - 1.15 - i * 0.05; if (u < 0 || u > 1.25 || i >= 3 + 2 * l) { o.visible = false; return; } const a = i * 2.4; put(o, 2.1 + Math.cos(a) * 1.1 * u, -1.9 + Math.sin(a) * 1.1 * u, 0.7 + 4.6 * u - 4.4 * u * u); o.scale.setScalar(0.8); o.rotation.y = clock * 6 + i; }); break; }
      case 'kit': st.kit = ease((t - 0.3) * 4) * (1 - ease((t - 2.2) * 3)); if (hit(0.55)) for (let i = 0; i < 12; i++) { v.set(0.3, 1.5, -1); gad.group.localToWorld(v); h.emit('bits', v.x, v.y, v.z, rnd(-2.5, 2.5), rnd(3, 6), rnd(-2.5, 2.5), 0.8, i % 2 ? [0.3, 0.9, 0.45, 1] : [1, 0.82, 0.25, 1], 11, 0.2); } offset.y = 0.14 * Math.max(0, Math.sin((t - 0.55) * 9)) * (t > 0.55 && t < 1.25 ? 1 : 0); break;
      case 'rubber1': case 'rubber2': case 'just': { const k = t < 1.1 ? -1.1 * ease(t / 1.0) : t < 1.35 ? -1.1 + 1.6 * ease((t - 1.1) / 0.2) : 0.5 * (1 - ease((t - 1.35) / 0.5)); offset.set(ahead.x * k, 0, ahead.z * k); break; }
    }
    actLast = t; if (gad) gad.tick(clock, st);
  }
  return { mount, refresh, reset, event, chest, pull, update, look, leave, play, offset, state: st, get gadgets() { return gad; }, get act() { return act; }, get drops() { return drops.length; }, chestObj: stage };
}

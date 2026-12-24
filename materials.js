// The eight material tiers a part climbs through (paper, wood, stone, iron, steel, gold, diamond, dark matter).
// tierMat(tier, role) gives one shared material per (tier, role); tickTierMats(t) animates diamond's sparkle and dark
// matter's glow once per frame. Textures are drawn on canvases the first time they are needed, so nothing here is made
// per frame. No transmission or refraction (phones).
import * as THREE from './vendor/three.module.min.js';
import { TIERS } from './progress.js';

// a small seeded random, so every texture looks the same on every load
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const S = 256;
function canvasTex(draw, seed, color = true) {
  const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); draw(x, rng(seed));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const speckle = (x, r, n, size, rgba) => { for (let i = 0; i < n; i++) { x.fillStyle = rgba(r()); const s = size * (0.4 + r()); x.fillRect(r() * S, r() * S, s, s); } };

// cardboard: beige, the flutes of corrugation as soft stripes, a few fibres
const paperTex = () => canvasTex((x, r) => {
  x.fillStyle = '#c9a874'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i++) { const k = 0.5 + 0.5 * Math.sin(i / S * Math.PI * 2 * 16); x.fillStyle = `rgba(${k > 0.5 ? '255,240,210' : '90,60,30'},${Math.abs(k - 0.5) * 0.28})`; x.fillRect(i, 0, 1, S); }
  speckle(x, r, 900, 2, v => `rgba(${v > 0.5 ? '120,85,45' : '235,215,180'},0.35)`);
  x.strokeStyle = 'rgba(110,80,45,0.25)'; x.lineWidth = 1;
  for (let i = 0; i < 40; i++) { const px = r() * S, py = r() * S; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - 0.5) * 30, py + (r() - 0.5) * 30); x.stroke(); }
}, 11);
// planks: five boards of slightly different browns, wavy grain, dark gaps and nail heads
const woodTex = () => canvasTex((x, r) => {
  const H = S / 5;
  for (let b = 0; b < 5; b++) {
    const base = [150 + r() * 30, 98 + r() * 22, 52 + r() * 14]; x.fillStyle = `rgb(${base.map(Math.round)})`; x.fillRect(0, b * H, S, H);
    const ph = r() * 10, f = 0.02 + r() * 0.02;
    for (let l = 0; l < 14; l++) {
      const y0 = b * H + 3 + (H - 6) * l / 14; x.strokeStyle = `rgba(70,40,15,${0.12 + r() * 0.2})`; x.lineWidth = 0.6 + r() * 1.4; x.beginPath();
      for (let i = 0; i <= S; i += 8) { const y = y0 + Math.sin(i * f + ph + l * 0.7) * 2.5; i ? x.lineTo(i, y) : x.moveTo(i, y); } x.stroke();
    }
    x.fillStyle = 'rgba(35,20,8,0.85)'; x.fillRect(0, b * H, S, 2);
    for (const nx of [10, S - 12]) { x.fillStyle = 'rgba(45,40,38,0.9)'; x.beginPath(); x.arc(nx, b * H + H / 2, 2.4, 0, Math.PI * 2); x.fill(); }
  }
}, 23);
// stone: grey, blotchy, speckled, a few cracks
const stoneTex = () => canvasTex((x, r) => {
  x.fillStyle = '#8b8a85'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 160; i++) { const v = r() < 0.5 ? '60,60,58' : '180,178,170', g = x.createRadialGradient(0, 0, 0, 0, 0, 1); x.save(); x.translate(r() * S, r() * S); x.scale(6 + r() * 26, 6 + r() * 26);
    g.addColorStop(0, `rgba(${v},0.22)`); g.addColorStop(1, `rgba(${v},0)`); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, Math.PI * 2); x.fill(); x.restore(); }
  speckle(x, r, 2600, 2, v => v < 0.5 ? 'rgba(40,40,40,0.5)' : 'rgba(225,222,214,0.45)');
  x.strokeStyle = 'rgba(40,38,36,0.55)'; x.lineWidth = 1;
  for (let i = 0; i < 6; i++) { let px = r() * S, py = r() * S, a = r() * 6.3; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 6; k++) { a += (r() - 0.5) * 1.2; px += Math.cos(a) * 9; py += Math.sin(a) * 9; x.lineTo(px, py); } x.stroke(); }
}, 37);
// iron: dark plate, rivet rows, patches of rust
const ironTex = () => canvasTex((x, r) => {
  x.fillStyle = '#6c727c'; x.fillRect(0, 0, S, S);
  speckle(x, r, 1800, 2, v => v < 0.5 ? 'rgba(25,28,32,0.35)' : 'rgba(120,126,134,0.25)');
  for (let i = 0; i < 26; i++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); x.save(); x.translate(r() * S, r() * S); x.scale(10 + r() * 30, 8 + r() * 22);
    g.addColorStop(0, 'rgba(165,78,28,0.8)'); g.addColorStop(0.6, 'rgba(135,62,24,0.4)'); g.addColorStop(1, 'rgba(120,58,24,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, Math.PI * 2); x.fill(); x.restore(); }
  x.fillStyle = 'rgba(20,22,26,0.7)'; x.fillRect(0, S / 2 - 1, S, 2); x.fillRect(S / 2 - 1, 0, 2, S);
  for (let i = 0; i < 8; i++) for (const [px, py] of [[i * 32 + 16, S / 2 - 8], [i * 32 + 16, S / 2 + 8], [S / 2 - 8, i * 32 + 16], [S / 2 + 8, i * 32 + 16]]) {
    x.fillStyle = 'rgba(15,16,18,0.8)'; x.beginPath(); x.arc(px + 1, py + 1, 3.4, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#8d939c'; x.beginPath(); x.arc(px, py, 3, 0, Math.PI * 2); x.fill();
  }
}, 41);
// steel: bright, brushed in one direction
const steelTex = () => canvasTex((x, r) => {
  x.fillStyle = '#c9cfd7'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 1400; i++) { const v = r(); x.fillStyle = v < 0.5 ? `rgba(120,128,138,${0.08 + r() * 0.12})` : `rgba(255,255,255,${0.08 + r() * 0.15})`; x.fillRect(r() * S - 40, r() * S, 40 + r() * 140, 1); }
}, 53);
// diamond: points of light that drift and twinkle over the surface (emissive map)
const sparkleTex = () => canvasTex((x, r) => {
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) { const px = r() * S, py = r() * S, s = 2 + r() * 5; x.fillStyle = '#fff'; x.globalAlpha = 0.5 + r() * 0.5;
    x.fillRect(px - s, py - 0.6, s * 2, 1.2); x.fillRect(px - 0.6, py - s, 1.2, s * 2); x.beginPath(); x.arc(px, py, 1.3, 0, Math.PI * 2); x.fill(); }
  x.globalAlpha = 1;
}, 67);
// dark matter: glowing veins on black (emissive map)
const veinTex = () => canvasTex((x, r) => {
  x.fillStyle = '#2a2a2a'; x.fillRect(0, 0, S, S); x.lineCap = 'round';
  for (let i = 0; i < 30; i++) { let px = r() * S, py = r() * S, a = r() * 6.3; x.strokeStyle = `rgba(255,255,255,${0.55 + r() * 0.45})`; x.lineWidth = 2 + r() * 4; x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 14; k++) { a += (r() - 0.5) * 0.9; px += Math.cos(a) * 7; py += Math.sin(a) * 7; x.lineTo(px, py); } x.stroke(); }
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(255,255,255,${r() * 0.7})`; x.beginPath(); x.arc(r() * S, r() * S, 0.6 + r() * 1.4, 0, Math.PI * 2); x.fill(); }
}, 79);

let tex = null;
const texOf = () => tex || (tex = { paper: paperTex(), wood: woodTex(), stone: stoneTex(), iron: ironTex(), steel: steelTex(), sparkle: sparkleTex(), vein: veinTex() });

// one tier's base material
function baseMat(tier) {
  const T = texOf();
  switch (TIERS[tier]) {
    case 'paper': return new THREE.MeshStandardMaterial({ map: T.paper, roughness: 0.95, metalness: 0 });
    case 'wood': return new THREE.MeshStandardMaterial({ map: T.wood, roughness: 0.72, metalness: 0 });
    case 'stone': return new THREE.MeshStandardMaterial({ map: T.stone, roughness: 0.93, metalness: 0 });
    case 'iron': return new THREE.MeshStandardMaterial({ map: T.iron, roughness: 0.62, metalness: 0.45 });
    case 'steel': return new THREE.MeshStandardMaterial({ map: T.steel, roughness: 0.26, metalness: 0.95 });
    case 'gold': return new THREE.MeshStandardMaterial({ color: 0xffc23a, roughness: 0.2, metalness: 1 });
    case 'diamond': return new THREE.MeshPhysicalMaterial({ color: 0x9fd6ff, roughness: 0.05, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03,
      iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [200, 600], emissive: 0xe8fbff, emissiveMap: T.sparkle, emissiveIntensity: 1.2, envMapIntensity: 1.8 });
    case 'dark': return new THREE.MeshPhysicalMaterial({ color: 0x0a0812, roughness: 0.3, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.1,
      emissive: 0x7a3cff, emissiveMap: T.vein, emissiveIntensity: 1.2 });
  }
  throw new Error('no tier ' + tier);
}
// small changes per role: wheels a shade darker (reads as a tyre), bottles keep a faint blue glow below diamond
function forRole(m, tier, role) {
  if (role === 'wheel' && tier < 6) { m.color.multiplyScalar(0.72); m.roughness = Math.min(1, m.roughness + 0.08); }
  if (role === 'nitro' && tier < 6) { m.emissive.setHex(0x0a2a66); m.emissiveIntensity = 0.5; }
  if (role === 'engine' && tier < 5) m.color.multiplyScalar(0.88);
  return m;
}

const cache = new Map(), animated = { diamond: [], dark: [] };
export const ROLES = ['body', 'wheel', 'engine', 'handle', 'nitro'];
export function tierMat(tier, role) {
  const key = tier + ':' + role; let m = cache.get(key);
  if (!m) {
    if (!(tier >= 0 && tier < TIERS.length) || !ROLES.includes(role)) throw new Error(`no material for tier ${tier} role ${role}`);
    m = forRole(baseMat(tier), tier, role); m.name = `tier-${TIERS[tier]}-${role}`; cache.set(key, m);
    if (TIERS[tier] in animated) animated[TIERS[tier]].push(m);
  }
  return m;
}
const purple = new THREE.Color(0x7a3cff), blue = new THREE.Color(0x2f6bff);
// every frame: dark matter pulses between purple and blue, diamond's sparkles drift and twinkle (no new objects)
export function tickTierMats(t) {
  if (!tex) return;
  tex.vein.offset.set(t * 0.015, t * 0.009); tex.sparkle.offset.set(t * 0.05, t * 0.031);
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.6), hue = 0.5 + 0.5 * Math.sin(t * 0.9);
  for (const m of animated.dark) { m.emissiveIntensity = 0.8 + 1.0 * pulse; m.emissive.copy(purple).lerp(blue, hue); }
  for (const m of animated.diamond) m.emissiveIntensity = 1.1 + 0.6 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
}

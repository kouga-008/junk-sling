// The junk inventor's journey: which region, place, key part and car each stage is. Pure data, no imports:
// places.js, progress.js, the game and the node tests all read this one copy.
// A region is five stages, each a different place of that region, each built around a different key part.
// sling: what the region's slingshot is made of (game.js); landmark: what the fifth stage's goal drives through.
// pack: the region's picture pack; land: the extra pack of a region that is one connected land (land.js or snow.js, and landview.js or snowview.js), each
// place's goal the next place's start.
export const REGIONS = [
  { id: 'wasteland', car: 'buggy', pack: 'r1', land: 'land', sling: 'wood', landmark: 'arch',
    stages: [{ place: 'track', key: 'engine' }, { place: 'washboard', key: 'tire' }, { place: 'hairpins', key: 'handle' },
      { place: 'riverjumps', key: 'nitro' }, { place: 'rockfall', key: 'body' }] },
  { id: 'snow', car: 'fourby', pack: 'snow', land: 'snow', sling: 'ice', landmark: 'castle',
    stages: [{ place: 'lake', key: 'tire' }, { place: 'bobrun', key: 'handle' }, { place: 'glacier', key: 'nitro' },
      { place: 'snowpass', key: 'engine' }, { place: 'avalanche', key: 'body' }] },
  { id: 'volcano', car: 'rally', pack: 'volcano', land: 'volcano', sling: 'lava', landmark: 'gate',
    stages: [{ place: 'lavariver', key: 'nitro' }, { place: 'blackbeach', key: 'engine' }, { place: 'seacliff', key: 'handle' },
      { place: 'lavastair', key: 'tire' }, { place: 'crater', key: 'body' }] },
  { id: 'city', car: 'sports', pack: 'city', land: 'city', sling: 'neon', landmark: 'tower',
    stages: [{ place: 'overpass', key: 'nitro' }, { place: 'downtown', key: 'handle' }, { place: 'arcade', key: 'body' },
      { place: 'oldtown', key: 'tire' }, { place: 'avenue', key: 'engine' }] },
  { id: 'space', car: 'rover', pack: 'space', land: 'space', sling: 'rail', landmark: 'rocket',
    stages: [{ place: 'skybridge', key: 'nitro' }, { place: 'skyisles', key: 'handle' }, { place: 'craters', key: 'tire' },
      { place: 'rille', key: 'engine' }, { place: 'meteorrun', key: 'body' }] },
];
const PER = 5; // stages a region
export const BUILT = REGIONS.length * PER; // stages in the built regions
// the first stage a place is on (1..BUILT), or 0 when no built region has it
export function stageOfPlace(place) {
  for (let ri = 0; ri < REGIONS.length; ri++) { const si = REGIONS[ri].stages.findIndex(q => q.place === place); if (si >= 0) return ri * PER + si + 1; }
  return 0;
}
// stage n (from 1) -> { n, region, ri (region index), si (stage in its region, 0-4), place, key, car, lap }
// stopgap: past the regions built so far, the built stages repeat in order, with a new car each time round
// (lap > 0); goes when every region is in.
export function stageInfo(n) {
  const built = BUILT, i = (n - 1) % built, ri = Math.floor(i / PER), si = i % PER, region = REGIONS[ri], s = region.stages[si];
  return { n, region, ri, si, place: s.place, key: s.key, car: region.car, lap: Math.floor((n - 1) / built) };
}
// is the ending still to be shown to somebody at stage n who has seen it `seen` times? Once each time all the lands are behind them
export const endingDue = (n, seen) => stageInfo(n).lap > seen;
// is the car carried from stage `from` to stage `to`? Through a region, place by place; a region starts with a new car.
export function carriesCar(from, to) {
  if (!(from >= 1) || to !== from + 1) return false;
  const a = stageInfo(from), b = stageInfo(to); return a.ri === b.ri && a.lap === b.lap;
}
// the part levels stage `to` is started with, after stage `from` was cleared with lv (perks: tree.js perksOf). The tool box
// (perks.kit) puts every part up at every arrival; a new car starts at three times that.
export function carAt(lv, from, to, perks, max = 40) {
  const kept = carriesCar(from, to), kit = perks.kit || 0, out = {};
  for (const k in lv) out[k] = Math.min(max, kept ? lv[k] + kit : 3 * kit);
  return out;
}

// The rocket at the end of the journey: white and red, three fins to stand on, round windows. 22 m tall, standing on y = 0, its windows
// towards +z. One mesh for stage 25's stand (spacethings.js) and for the ending (ending.js).
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import { tint } from './landfar.js';
const RED = 0xd8432e, GOLD = 0xe8b23a, WHITE = 0xf6f3ec;
const PROF = [[0, 0.9], [1.1, 0.9], [1.35, 1.6], [1.9, 4], [2.25, 7.5], [2.3, 10], [2.1, 13.5], [1.7, 16.5], [1.05, 19.4], [0.4, 21.4], [0, 22.2]]; // radius, height
// how far its skin is from its middle at height y
export function rocketR(y) { for (let i = 2; i < PROF.length; i++) if (y <= PROF[i][1]) { const [r0, y0] = PROF[i - 1], [r1, y1] = PROF[i]; return r0 + (r1 - r0) * Math.max(0, (y - y0) / (y1 - y0)); } return 0; }
export function rocketMesh() {
  const lat = new THREE.LatheGeometry(PROF.map(q => new THREE.Vector2(...q)), 28).toNonIndexed(), p = lat.attributes.position, c = new Float32Array(p.count * 3), W = new THREE.Color(WHITE), C = new THREE.Color(RED);
  for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, q = y > 16.5 || y < 1.7 ? C : W; for (let j = 0; j < 3; j++) c.set([q.r, q.g, q.b], (i + j) * 3); } // (whole faces, so that the red ends in a clean line)
  lat.deleteAttribute('uv'); lat.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const fin = new THREE.Shape(); fin.moveTo(1.5, 6.5); fin.quadraticCurveTo(4.4, 5, 4.2, 0); fin.lineTo(3.5, 0); fin.quadraticCurveTo(3.0, 2.6, 1.2, 2.4);
  const finG = new THREE.ExtrudeGeometry(fin, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1 }).translate(0, 0, -0.15);
  const parts = [lat, ...[0, 1, 2].map(i => tint(finG.clone().rotateY(i * 2.094 + 0.5), RED)),
    ...[[11.6, 2.24], [8.6, 2.27], [14.4, 1.98]].flatMap(([y, r]) => [tint(new THREE.TorusGeometry(0.62, 0.13, 8, 20).translate(0, y, r), GOLD), tint(new THREE.CircleGeometry(0.58, 18).translate(0, y, r + 0.04), 0x6ac0e8)]),
    tint(new THREE.TorusGeometry(2.33, 0.12, 6, 32).rotateX(Math.PI / 2).translate(0, 10.1, 0), RED), tint(new THREE.CylinderGeometry(0.9, 1.3, 1.1, 16, 1, true).translate(0, 0.45, 0), 0x3a3e46), tint(new THREE.SphereGeometry(0.2, 12, 9).translate(0, 22.3, 0), GOLD)];
  const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.32, metalness: 0.12, side: THREE.DoubleSide })); m.castShadow = true; m.receiveShadow = true; m.name = 'rocketBody';
  return m;
}

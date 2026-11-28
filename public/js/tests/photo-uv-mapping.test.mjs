import assert from 'node:assert/strict';
import { fitWeightedTPSResidual } from '../photo-uv-mapping.js';

// Synthetic known mapping: UV -> photo pixels with a small smooth nonlinear residual.
// The TPS should reproduce the correspondence anchors without NaN/Inf or axis swaps.
const pairs = [
  {u:0.1,v:0.1,x:120,y:90,w:1},
  {u:0.9,v:0.1,x:920,y:100,w:1},
  {u:0.1,v:0.9,x:110,y:890,w:1},
  {u:0.9,v:0.9,x:910,y:900,w:1},
  {u:0.5,v:0.5,x:530,y:510,w:3},
  {u:0.3,v:0.5,x:330,y:505,w:2},
  {u:0.7,v:0.5,x:730,y:515,w:2}
];
const sim = {a:1000,b:0,tx:20,ty:0,scale:1000};
const warp = fitWeightedTPSResidual(pairs, sim, 0.0004);
for (const p of pairs) {
  const [dx,dy] = warp(p.u,p.v);
  const x = sim.a*p.u + sim.tx + dx;
  const y = sim.a*p.v + sim.ty + dy;
  assert.ok(Number.isFinite(x) && Number.isFinite(y), 'TPS output must be finite');
  assert.ok(Math.hypot(x-p.x,y-p.y) < 1.5, 'TPS must stay close to each landmark anchor');
}
const center = warp(0.5,0.5);
assert.ok(center.every(Number.isFinite), 'interior warp must be finite');
console.log('photo-to-UV TPS mapping tests passed');

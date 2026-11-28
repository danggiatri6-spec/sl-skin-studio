import assert from 'node:assert/strict';
import {fitFeatureSimilarity,buildFeatureTransforms,mapFeatureSample} from '../feature-transform.js';
const source=[
 {id:'eyeLO',u:0.30,v:0.20,x:100,y:100,w:1},
 {id:'eyeLI',u:0.40,v:0.20,x:180,y:100,w:1},
 {id:'eyeLT',u:0.35,v:0.18,x:140,y:80,w:1},
 {id:'eyeLB',u:0.35,v:0.22,x:140,y:120,w:1}
];
const sim=fitFeatureSimilarity(source);
const p1={u:0.30,v:0.20},p2={u:0.40,v:0.20};
const q1={x:sim.a*p1.u-sim.b*p1.v+sim.tx,y:sim.b*p1.u+sim.a*p1.v+sim.ty};
const q2={x:sim.a*p2.u-sim.b*p2.v+sim.tx,y:sim.b*p2.u+sim.a*p2.v+sim.ty};
assert.ok(Math.abs(Math.hypot(q2.x-q1.x,q2.y-q1.y)-80)<1e-6,'similarity preserves uniform scale');
const tiles=buildFeatureTransforms(source);assert.equal(tiles.length,1);
const center=mapFeatureSample(0.35,0.20,999,999,tiles);
assert.ok(center.weight>0.99,'tile core uses its independent transform');
assert.ok(Number.isFinite(center.x)&&Number.isFinite(center.y));
const far=mapFeatureSample(0.9,0.6,12,34,tiles);
assert.deepEqual({x:far.x,y:far.y,weight:far.weight},{x:12,y:34,weight:0});
const edgeA=mapFeatureSample(tiles[0].cx+tiles[0].rx*1.55-1e-7,tiles[0].cy,12,34,tiles);
const edgeB=mapFeatureSample(tiles[0].cx+tiles[0].rx*1.55+1e-7,tiles[0].cy,12,34,tiles);
assert.ok(Math.hypot(edgeA.x-edgeB.x,edgeA.y-edgeB.y)<0.01,'feather boundary is continuous');
console.log('feature-transform tests passed');

import assert from 'node:assert/strict';
import {insertControlVertices,solveHardConstrainedArap} from '../arap-hard-constraints.js';

const source=[[0,0],[2,0],[2,2],[0,2]];
const target=source.map(p=>p.slice());
const triangles=[[0,1,2],[0,2,3]];
const anchors=[
  {id:'eye-left-inner',source:[.55,.30],target:[.62,.36]},
  {id:'eye-right-inner',source:[1.45,1.70],target:[1.38,1.64]}
];
const mesh=insertControlVertices({source,target,triangles,anchors});
assert.equal(mesh.anchors.length,2);
assert.equal(mesh.source.length,6);
assert.equal(mesh.triangles.length,6,'each interior insertion splits one triangle into three');
const solved=solveHardConstrainedArap({vertices:mesh.target,triangles:mesh.triangles,anchors:mesh.anchors,iterations:20});
assert.equal(solved.maxAnchorErrorPx,0,'hard anchors must be exact, not approximate');
assert.ok(solved.residuals.every(r=>r.errorPx===0));
assert.ok(solved.flippedTriangles.length===0,'small local edit should not flip triangles');
assert.ok(solved.vertices.every(p=>p.every(Number.isFinite)));

assert.throws(()=>insertControlVertices({
  source,target,triangles,
  anchors:[{id:'on-diagonal',source:[1,1],target:[1,1]}]
}),/triangle edge/);

assert.throws(()=>solveHardConstrainedArap({
  vertices:[[0,0],[1,0],[0,1]],triangles:[[0,1,2]],
  anchors:[{index:0,target:[0,0]},{index:0,target:[1,1]}]
}),/duplicate hard anchor/);

console.log('Hard-constrained ARAP tests passed');

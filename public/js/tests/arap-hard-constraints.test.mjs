import assert from 'node:assert/strict';
import {insertControlVertices,solveHardConstrainedArap,solveArapGridPatch} from '../arap-hard-constraints.js';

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

const edgeSplit=insertControlVertices({
  source,target,triangles,
  anchors:[{id:'on-diagonal',source:[1,1],target:[1,1]}]
});
assert.equal(edgeSplit.anchors.length,1,'an anchor on a shared edge must be inserted as a conforming vertex');
assert.equal(edgeSplit.triangles.length,4,'both triangles sharing the diagonal must be split');

assert.throws(()=>solveHardConstrainedArap({
  vertices:[[0,0],[1,0],[0,1]],triangles:[[0,1,2]],
  anchors:[{index:0,target:[0,0]},{index:0,target:[1,1]}]
}),/duplicate hard anchor/);

console.log('Hard-constrained ARAP tests passed');

const gridCols=12,gridRows=10,uvMinU=0,uvMaxU=1,uvMinV=0,uvMaxV=1;
const gridX=new Float32Array((gridCols+1)*(gridRows+1));
const gridY=new Float32Array(gridX.length);
for(let r=0;r<=gridRows;r++)for(let col=0;col<=gridCols;col++){
  const i=r*(gridCols+1)+col;
  gridX[i]=col*20;gridY[i]=r*20;
}
const patch=solveArapGridPatch({
  gridX,gridY,gridCols,gridRows,uvMinU,uvMaxU,uvMinV,uvMaxV,
  paddingCells:2,iterations:8,
  anchors:[
    {id:'eye-a',u:.31,v:.34,x:75,y:69},
    {id:'eye-b',u:.69,v:.66,x:166,y:133}
  ]
});
assert.ok(patch.maxAnchorErrorPx<0.05,'Float32 grid patch must preserve landmark constraints within 0.05 photo pixels');
assert.equal(patch.anchorResults.length,2);
assert.ok(patch.foldFree,'moderate edit must remain fold-free');
assert.ok(patch.patch.width<gridCols+1&&patch.patch.height<gridRows+1,'only a local patch should be solved');
for(const anchor of [{u:.31,v:.34,x:75,y:69},{u:.69,v:.66,x:166,y:133}]){
  const du=(uvMaxU-uvMinU)/gridCols,dv=(uvMaxV-uvMinV)/gridRows;
  const fc=(anchor.u-uvMinU)/du,fr=(anchor.v-uvMinV)/dv;
  const col=Math.floor(fc),row=Math.floor(fr),tx=fc-col,ty=fr-row;
  const ids=[row*(gridCols+1)+col,row*(gridCols+1)+col+1,(row+1)*(gridCols+1)+col,(row+1)*(gridCols+1)+col+1];
  const w=[(1-tx)*(1-ty),tx*(1-ty),(1-tx)*ty,tx*ty];
  const x=ids.reduce((sum,id,k)=>sum+patch.gridX[id]*w[k],0);
  const y=ids.reduce((sum,id,k)=>sum+patch.gridY[id]*w[k],0);
  assert.ok(Math.hypot(x-anchor.x,y-anchor.y)<0.05,'the exported Float32 grid must still hit the anchor in the app sampler');
}



// Regression: UV coordinates and photo coordinates may have opposite handedness.
// Fold detection must compare the solved photo grid with its own initial photo grid,
// not with normalized UV coordinates.
const reversedX=new Float32Array((gridCols+1)*(gridRows+1));
const reversedY=new Float32Array(reversedX.length);
for(let row=0;row<=gridRows;row++)for(let col=0;col<=gridCols;col++){
  const i=row*(gridCols+1)+col;
  reversedX[i]=100+col*10;
  reversedY[i]=400-row*10;
}
const reversedPatch=solveArapGridPatch({
  gridX:reversedX,gridY:reversedY,gridCols,gridRows,
  uvMinU,uvMaxU,uvMinV,uvMaxV,paddingCells:2,iterations:4,
  anchors:[
    {id:'reversed-a',u:.31,v:.34,x:137.2,y:366},
    {id:'reversed-b',u:.69,v:.66,x:182.8,y:334}
  ]
});
assert.equal(reversedPatch.foldFree,true,'unchanged reversed photo-space orientation must not be reported as a fold');
assert.ok(reversedPatch.maxAnchorErrorPx<0.05,'reversed-orientation grid must still satisfy bilinear anchors');

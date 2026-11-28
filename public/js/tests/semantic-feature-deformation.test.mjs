import assert from 'node:assert/strict';
import {applySemanticFeatureDeformation} from '../semantic-feature-deformation.js';

const groups = [
  {key:'eyeL',prefix:'eyeL',cx:.35,cy:.22,sx:1.55,sy:.62,tx:18,ty:-7,
   coords:[[.30,.20],[.40,.20],[.35,.185],[.35,.255],[.315,.235],[.385,.235],[.32,.19],[.38,.25]]},
  {key:'browL',prefix:'browL',cx:.35,cy:.175,sx:1.18,sy:.82,tx:-9,ty:11,
   coords:[[.28,.16],[.35,.145],[.42,.16],[.31,.19],[.39,.19]]}
];
const controls=[];
for(const g of groups) for(let i=0;i<g.coords.length;i++) {
  const [u,v]=g.coords[i];
  const sourceX=u*1000,sourceY=v*1000;
  controls.push({
    id:g.prefix+String(i),u,v,sourceX,sourceY,
    x:g.sx*u*1000+g.tx,y:g.sy*v*1000+g.ty
  });
}
const extra=[.95,.88];
const uvList=[...controls.map(p=>[p.u,p.v]),extra];
const uvs=new Float32Array(uvList.flat());
const projected=new Float32Array(uvList.length*3);
for(let i=0;i<uvList.length;i++) {
  projected[i*3]=uvList[i][0]*1000;
  projected[i*3+1]=uvList[i][1]*1000;
  projected[i*3+2]=9;
}
const beforeFar=[projected[projected.length-3],projected[projected.length-2]];
const result=applySemanticFeatureDeformation({projected,uvs,controls});

assert.deepEqual(result.groups.map(g=>g.key),['browL','eyeL']);
assert.ok(result.groups.find(g=>g.key==='eyeL').scaleX>1400);
assert.ok(result.groups.find(g=>g.key==='eyeL').scaleY>550 && result.groups.find(g=>g.key==='eyeL').scaleY<700);
assert.ok(result.groups.find(g=>g.key==='browL').scaleX>1100);
assert.ok(result.groups.find(g=>g.key==='browL').scaleY>700 && result.groups.find(g=>g.key==='browL').scaleY<900);
assert.ok(result.maxAnchorErrorPx<.05, 'all semantic anchors should remain exact after overlapping regional blends');
for(let i=0;i<controls.length;i++) {
  const p=controls[i];
  assert.ok(Math.hypot(projected[i*3]-p.x,projected[i*3+1]-p.y)<.05, p.id+' should land on its target');
  assert.equal(projected[i*3+2],9,'depth must remain unchanged');
}
assert.deepEqual([projected[projected.length-3],projected[projected.length-2]],beforeFar,
  'vertices outside semantic influence should remain unchanged');
console.log('semantic anisotropic deformation tests passed');

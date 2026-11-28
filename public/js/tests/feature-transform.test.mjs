import assert from 'node:assert/strict';
import {fitFeatureAxisScale,buildFeatureTransforms,mapFeatureSample} from '../feature-transform.js';

const make=(id,u,v,w=1)=>({id,u,v,x:2*u+10,y:3*v+20,w});
const eye=[
 make('eyeLO',.30,.20),make('eyeLI',.40,.20),
 make('eyeLT',.35,.18),make('eyeLB',.35,.22)
];
const fit=fitFeatureAxisScale(eye);
assert.ok(Math.abs(fit.sx-2)<1e-10);
assert.ok(Math.abs(fit.sy-3)<1e-10);
assert.ok(Math.abs(fit.tx-10)<1e-10);
assert.ok(Math.abs(fit.ty-20)<1e-10);
assert.ok(Math.abs(fit.sx-fit.sy)>.5,'width and height may scale independently');
assert.equal(fit.b,undefined,'feature transform must not rotate');

const pairs=[
 ...eye,
 make('eyeRI',.60,.20),make('eyeRO',.70,.20),make('eyeRT',.65,.18),make('eyeRB',.65,.22),
 make('browLO',.28,.15),make('browLM',.35,.13),make('browLI',.43,.15),
 make('browRI',.57,.15),make('browRM',.65,.13),make('browRO',.72,.15),
 make('noseBridge',.50,.22),make('noseTip',.50,.32),make('noseL',.44,.32),make('noseR',.56,.32),
 make('mouthL',.42,.42),make('mouthT',.50,.39),make('mouthR',.58,.42),make('mouthB',.50,.45)
];
const tiles=buildFeatureTransforms(pairs);
assert.deepEqual(tiles.map(t=>t.key),['browL','browR','eyeL','eyeR','nose','mouth']);
for(const tile of tiles){
 for(const p of tile.points){
  const mapped=mapFeatureSample(p.u,p.v,-999,-999,[tile]);
  assert.ok(mapped.weight>.99,tile.key+' landmark should be inside tile core');
  assert.ok(Math.hypot(mapped.x-p.x,mapped.y-p.y)<1e-7,tile.key+' must follow a single axis-scale transform');
 }
}
const center=mapFeatureSample(.35,.20,999,999,[tiles.find(t=>t.key==='eyeL')]);
assert.ok(center.weight>.99);
assert.ok(Number.isFinite(center.x)&&Number.isFinite(center.y));
const far=mapFeatureSample(.9,.6,12,34,tiles);
assert.deepEqual({x:far.x,y:far.y,weight:far.weight},{x:12,y:34,weight:0});
const tile=tiles.find(t=>t.key==='eyeL');
const edgeA=mapFeatureSample(tile.cx+tile.rx*1.8-1e-7,tile.cy,12,34,[tile]);
const edgeB=mapFeatureSample(tile.cx+tile.rx*1.8+1e-7,tile.cy,12,34,[tile]);
assert.ok(Math.hypot(edgeA.x-edgeB.x,edgeA.y-edgeB.y)<.01,'feather boundary is continuous');
console.log('feature axis-scale tests passed');

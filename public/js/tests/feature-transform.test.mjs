import assert from 'node:assert/strict';
import {fitFeatureSimilarity,buildFeatureTransforms,mapFeatureSample} from '../feature-transform.js';

const eye=[
 {id:'eyeLO',u:0.30,v:0.20,x:100,y:100,w:1},
 {id:'eyeLI',u:0.40,v:0.20,x:180,y:100,w:1},
 {id:'eyeLT',u:0.35,v:0.18,x:140,y:80,w:1},
 {id:'eyeLB',u:0.35,v:0.22,x:140,y:120,w:1}
];
const sim=fitFeatureSimilarity(eye);
const origin={x:sim.tx,y:sim.ty};
const horizontal={x:sim.a*0.1+sim.tx,y:sim.b*0.1+sim.ty};
const vertical={x:-sim.b*0.1+sim.tx,y:sim.a*0.1+sim.ty};
const lenX=Math.hypot(horizontal.x-origin.x,horizontal.y-origin.y);
const lenY=Math.hypot(vertical.x-origin.x,vertical.y-origin.y);
assert.ok(Math.abs(lenX-lenY)<1e-8,'similarity must apply the same scale on both axes');

const pairs=[
 ...eye,
 {id:'eyeRI',u:0.60,v:0.20,x:400,y:100,w:1},
 {id:'eyeRO',u:0.70,v:0.20,x:480,y:100,w:1},
 {id:'eyeRT',u:0.65,v:0.18,x:440,y:80,w:1},
 {id:'eyeRB',u:0.65,v:0.22,x:440,y:120,w:1},
 {id:'browLO',u:0.28,v:0.15,x:110,y:55,w:1},
 {id:'browLM',u:0.35,v:0.13,x:150,y:45,w:1},
 {id:'browLI',u:0.43,v:0.15,x:190,y:55,w:1},
 {id:'browRI',u:0.57,v:0.15,x:390,y:55,w:1},
 {id:'browRM',u:0.65,v:0.13,x:430,y:45,w:1},
 {id:'browRO',u:0.72,v:0.15,x:470,y:55,w:1},
 {id:'noseBridge',u:0.50,v:0.22,x:290,y:120,w:1},
 {id:'noseTip',u:0.50,v:0.32,x:290,y:220,w:1},
 {id:'noseL',u:0.44,v:0.32,x:260,y:220,w:1},
 {id:'noseR',u:0.56,v:0.32,x:320,y:220,w:1},
 {id:'mouthL',u:0.42,v:0.42,x:230,y:320,w:1},
 {id:'mouthT',u:0.50,v:0.39,x:290,y:290,w:1},
 {id:'mouthR',u:0.58,v:0.42,x:350,y:320,w:1},
 {id:'mouthB',u:0.50,v:0.45,x:290,y:350,w:1}
];
const tiles=buildFeatureTransforms(pairs);
assert.deepEqual(tiles.map(t=>t.key),['browL','browR','eyeL','eyeR','nose','mouth'],'all semantic tiles must be grouped separately');
for(const tile of tiles){
 for(const p of tile.points){
  const mapped=mapFeatureSample(p.u,p.v,-999,-999,[tile]);
  assert.ok(mapped.weight>0.99, tile.key+' landmark should be inside tile core');
  assert.ok(Math.hypot(mapped.x-p.x,mapped.y-p.y)<0.02,tile.key+' must retain exact landmark positions');
 }
}
const center=mapFeatureSample(0.35,0.20,999,999,[tiles.find(t=>t.key==='eyeL')]);
assert.ok(center.weight>0.99,'tile core uses its independent transform');
assert.ok(Number.isFinite(center.x)&&Number.isFinite(center.y));
const far=mapFeatureSample(0.9,0.6,12,34,tiles);
assert.deepEqual({x:far.x,y:far.y,weight:far.weight},{x:12,y:34,weight:0});
const tile=tiles.find(t=>t.key==='eyeL');
const edgeA=mapFeatureSample(tile.cx+tile.rx*1.55-1e-7,tile.cy,12,34,[tile]);
const edgeB=mapFeatureSample(tile.cx+tile.rx*1.55+1e-7,tile.cy,12,34,[tile]);
assert.ok(Math.hypot(edgeA.x-edgeB.x,edgeA.y-edgeB.y)<0.01,'feather boundary is continuous');
console.log('feature-transform tests passed');

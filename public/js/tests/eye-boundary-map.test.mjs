import assert from 'node:assert/strict';
import { mapEyePointExact } from '../eye-topology.js';

const dst=[
  {x:0.40,y:0.20},{x:0.45,y:0.19},{x:0.50,y:0.20},
  {x:0.52,y:0.23},{x:0.46,y:0.25},{x:0.41,y:0.23}
];
const src=dst.map(p=>({x:1000*p.x+120,y:1000*p.y+80}));
const global=()=>({x:900,y:900});
const center=dst.reduce((c,p)=>({x:c.x+p.x/6,y:c.y+p.y/6}),{x:0,y:0});
assert.equal(mapEyePointExact(center,src,dst,global),null,'eye aperture interior must never sample facial skin');
const edge=mapEyePointExact(dst[0],src,dst,global);
assert.equal(edge.mode,'hard-boundary');
assert.ok(Math.abs(edge.x-src[0].x)<1e-6&&Math.abs(edge.y-src[0].y)<1e-6,'UV boundary vertex must map to matching source handle exactly');
const outside={x:center.x+(dst[0].x-center.x)*1.5,y:center.y+(dst[0].y-center.y)*1.5};
const feathered=mapEyePointExact(outside,src,dst,global);
assert.equal(feathered.mode,'feathered');
assert.ok(feathered.radialRatio>1.49&&feathered.radialRatio<1.51);
const far={x:center.x+(dst[0].x-center.x)*2.2,y:center.y+(dst[0].y-center.y)*2.2};
const restored=mapEyePointExact(far,src,dst,global);
assert.ok(Math.abs(restored.x-900)<1e-6&&Math.abs(restored.y-900)<1e-6,'outer radius must return to global warp');
console.log('Six-point eye boundary mapping tests passed');

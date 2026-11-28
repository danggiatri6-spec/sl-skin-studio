import assert from 'node:assert/strict';
import { fitOrthographicPhotoCamera } from '../camera-projection.js';
const positions=new Float32Array([
 -1,-1,0, 1,-1,0, 1,1,0, -1,1,0,
 0,0,1, 0,0,-1
]);
const normals=new Float32Array([
 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,-1
]);
const mesh={vertexCount:6,triangleCount:2,positions,normals,
 indices:new Uint32Array([0,1,2,0,2,3])};
const coords=[
 {p:[-1,-1,0],id:'a'}, {p:[1,-1,0],id:'b'},
 {p:[1,1,0],id:'c'}, {p:[-1,1,0],id:'d'},
 {p:[0,0,1],id:'e'}, {p:[0,0,-1],id:'f'}
];
const bindings={},photoPoints={};
for(let i=0;i<coords.length;i++){
 const q=coords[i];bindings[q.id]={found:true,indices:[i,i,i],weights:[1,0,0],position:q.p};
 photoPoints[q.id]={x:200+80*q.p[0],y:150-80*q.p[1]};
}
const fitted=fitOrthographicPhotoCamera(mesh,bindings,photoPoints);
console.log('camera fit diagnostics', fitted.rmsPx, fitted.scale, fitted.coefficients, fitted.residuals);\nassert.ok(fitted.rmsPx<0.01,`uniform-scale orthographic camera should fit exactly; RMS=${fitted.rmsPx}`);
assert.equal(fitted.landmarkCount,6);
assert.equal(fitted.triangleMask[0],1);
assert.ok(fitted.projected[4*3+2] < fitted.projected[5*3+2],
  'camera-facing front surface must have smaller depth than the back surface');
const cx=fitted.coefficients.x.slice(0,3),cy=fitted.coefficients.y.slice(0,3);
const sx=Math.hypot(...cx),sy=Math.hypot(...cy);
assert.ok(Math.abs(sx-sy)<1e-5,'camera X/Y axes must share one scale');
assert.ok(Math.abs(cx.reduce((sum,v,i)=>sum+v*cy[i],0))<1e-5,
  'camera X/Y axes must remain orthogonal; shear is forbidden');
console.log('Rigid orthographic camera calibration tests passed');

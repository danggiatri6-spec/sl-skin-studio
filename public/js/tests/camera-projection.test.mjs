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
 {p:[0,0,1],id:'e'}, {p:[0.3,-0.2,0],id:'f'}
];
const bindings={},photoPoints={};
for(let i=0;i<coords.length;i++){
 const q=coords[i];bindings[q.id]={found:true,indices:[i,i,i],weights:[1,0,0],position:q.p};
 photoPoints[q.id]={x:200+80*q.p[0]+12*q.p[2],y:150-70*q.p[1]+8*q.p[2]};
}
const fitted=fitOrthographicPhotoCamera(mesh,bindings,photoPoints);
assert.ok(fitted.rmsPx<0.01,'synthetic affine camera should fit exactly');
assert.equal(fitted.landmarkCount,6);
assert.equal(fitted.triangleMask[0],1);
assert.ok(fitted.projected[4*3+2] < fitted.projected[5*3+2],
  'camera-facing front surface must have smaller depth than the back surface');
console.log('Native SL orthographic camera calibration tests passed');

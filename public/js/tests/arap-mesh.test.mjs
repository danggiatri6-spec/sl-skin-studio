import assert from "node:assert/strict";
import {solveArap2D,validateMeshTriangles} from "../arap-mesh.js";
const vertices=[];
for(let y=0;y<4;y++)for(let x=0;x<4;x++)vertices.push([x,y]);
const triangles=[];
for(let y=0;y<3;y++)for(let x=0;x<3;x++){const a=y*4+x,b=a+1,c=a+4,d=c+1;triangles.push([a,b,d],[a,d,c]);}
const rigid=vertices.map(([x,y])=>[3-y,2+x]);
const constraints=[0,3,12,15].map(i=>({index:i,target:rigid[i]}));
const result=solveArap2D({vertices,triangles,constraints,iterations:20});
assert.equal(result.maxAnchorError,0);
assert.equal(result.topology.valid,true);
for(let i=0;i<vertices.length;i++)assert.ok(Math.hypot(result.vertices[i][0]-rigid[i][0],result.vertices[i][1]-rigid[i][1])<1e-4);
const stretched=solveArap2D({vertices,triangles,constraints:[
{index:0,target:[0,0]},{index:3,target:[6,0]},{index:12,target:[0,3]},{index:15,target:[6,3]}
],iterations:30});
assert.equal(stretched.maxAnchorError,0);
assert.equal(stretched.anchors.length,4);
const flipped=vertices.map(p=>p.slice());flipped[1]=[0,0];
assert.equal(validateMeshTriangles(vertices,flipped,triangles).valid,false);
assert.throws(()=>solveArap2D({vertices,triangles,constraints:[{index:0,target:[0,0]},{index:0,target:[1,1]}]}),/重复/);
console.log("ARAP mesh tests passed",JSON.stringify({rigidMaxError:Math.max(...result.vertices.map((p,i)=>Math.hypot(p[0]-rigid[i][0],p[1]-rigid[i][1]))),anchorError:result.maxAnchorError,topology:result.topology.valid,cgIterations:result.cgIterations}));

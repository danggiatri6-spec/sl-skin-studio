// Fits an orthographic affine camera to 3D SL mesh landmarks and photo points.
// This is a calibrated projection, not a 2D face warp: all UV texels sample the
// same projected 3D surface, preserving the official mesh UV layout.
function solve4(A, b) {
  const M=A.map((row,i)=>[...row,b[i]]);
  for(let c=0;c<4;c++){
    let p=c;
    for(let r=c+1;r<4;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;
    if(Math.abs(M[p][c])<1e-12)throw new Error('Camera fit is rank-deficient');
    [M[c],M[p]]=[M[p],M[c]];
    const d=M[c][c];for(let j=c;j<=4;j++)M[c][j]/=d;
    for(let r=0;r<4;r++)if(r!==c){const f=M[r][c];for(let j=c;j<=4;j++)M[r][j]-=f*M[c][j];}
  }
  return M.map(r=>r[4]);
}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function normalize(v){const n=Math.hypot(...v);return n>1e-10?v.map(x=>x/n):null;}

export function fitOrthographicPhotoCamera(mesh, bindings, photoPoints, landmarkWeights={}) {
  const samples=[];
  for(const [id,photo] of Object.entries(photoPoints||{})){
    const b=bindings?.[id];
    if(!b?.found||!Array.isArray(b.position)||!Number.isFinite(photo?.x)||!Number.isFinite(photo?.y))continue;
    const i=b.indices,w=b.weights;
    const normal=[0,0,0];
    for(let k=0;k<3;k++)for(let c=0;c<3;c++)normal[c]+=mesh.normals[i[k]*3+c]*w[k];
    samples.push({id,p:b.position,n:normal,x:photo.x,y:photo.y,baseWeight:Math.max(0.05,landmarkWeights[id]??1)});
  }
  if(samples.length<6)throw new Error(`Only ${samples.length} valid 3D/photo landmarks; at least 6 are required`);
  const fit=(target,robust)=>{
    const A=Array.from({length:4},()=>[0,0,0,0]),b=[0,0,0,0];
    for(let q=0;q<samples.length;q++){
      const s=samples[q],v=[...s.p,1],w=s.baseWeight*robust[q];
      for(let r=0;r<4;r++){b[r]+=w*v[r]*target(s);for(let c=0;c<4;c++)A[r][c]+=w*v[r]*v[c];}
    }
    const scale=Math.max(...A.map((r,i)=>Math.abs(r[i])),1);
    for(let i=0;i<4;i++)A[i][i]+=scale*1e-10;
    return solve4(A,b);
  };
  let robust=new Array(samples.length).fill(1),cx,cy;
  for(let iter=0;iter<5;iter++){
    cx=fit(s=>s.x,robust);cy=fit(s=>s.y,robust);
    const errors=samples.map(s=>Math.hypot(
      cx[0]*s.p[0]+cx[1]*s.p[1]+cx[2]*s.p[2]+cx[3]-s.x,
      cy[0]*s.p[0]+cy[1]*s.p[1]+cy[2]*s.p[2]+cy[3]-s.y));
    const sorted=[...errors].sort((a,b)=>a-b),median=sorted[Math.floor(sorted.length/2)];
    const cutoff=Math.max(2,median*2.5);
    robust=errors.map(e=>e<=cutoff?1:cutoff/e);
  }
  const residuals=samples.map(s=>({
    id:s.id,
    errorPx:Math.hypot(cx[0]*s.p[0]+cx[1]*s.p[1]+cx[2]*s.p[2]+cx[3]-s.x,
                       cy[0]*s.p[0]+cy[1]*s.p[1]+cy[2]*s.p[2]+cy[3]-s.y)
  }));
  const rms=Math.sqrt(residuals.reduce((sum,r)=>sum+r.errorPx*r.errorPx,0)/residuals.length);
  let outward=[0,0,0];
  for(const s of samples)for(let k=0;k<3;k++)outward[k]+=s.n[k];
  outward=normalize(outward);
  if(!outward)throw new Error('Could not determine the head surface normal from landmarks');

  const projected=new Float32Array(mesh.vertexCount*3);
  let maxFacing=-Infinity;
  for(let i=0;i<mesh.vertexCount;i++){
    const x=mesh.positions[i*3],y=mesh.positions[i*3+1],z=mesh.positions[i*3+2];
    const facing=dot([x,y,z],outward);
    projected[i*3]=cx[0]*x+cx[1]*y+cx[2]*z+cx[3];
    projected[i*3+1]=cy[0]*x+cy[1]*y+cy[2]*z+cy[3];
    projected[i*3+2]=facing;
    if(facing>maxFacing)maxFacing=facing;
  }
  // Outward-facing surface points toward the camera and must have the smallest depth.
  for(let i=0;i<mesh.vertexCount;i++)projected[i*3+2]=maxFacing-projected[i*3+2]+1;

  const triangleMask=new Uint8Array(mesh.triangleCount);
  for(let t=0;t<mesh.triangleCount;t++){
    let facing=0;
    for(let k=0;k<3;k++){
      const vi=mesh.indices[t*3+k];
      facing+=dot([mesh.normals[vi*3],mesh.normals[vi*3+1],mesh.normals[vi*3+2]],outward)/3;
    }
    triangleMask[t]=facing>0.12?1:0;
  }
  return {projected,triangleMask,rmsPx:rms,landmarkCount:samples.length,
    residuals, cameraNormal:outward, coefficients:{x:cx,y:cy},
    visibleTriangles:triangleMask.reduce((a,b)=>a+b,0)};
}

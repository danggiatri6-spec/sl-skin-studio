// Fits a physically constrained orthographic camera to SL mesh landmarks.
// The two image axes are orthogonal and share one scale: no independent X/Y stretch
// or shear is permitted. The official SL UV coordinates remain unchanged.
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function normalize(v){const n=Math.hypot(...v);return n>1e-10?v.map(x=>x/n):null;}

function orthographicRows(c00,c01,c02,c10,c11,c12) {
  const g00=c00*c00+c01*c01+c02*c02;
  const g01=c00*c10+c01*c11+c02*c12;
  const g11=c10*c10+c11*c11+c12*c12;
  const theta=0.5*Math.atan2(2*g01,g00-g11);
  const e0=[Math.cos(theta),Math.sin(theta)];
  const e1=[-e0[1],e0[0]];
  const l0=e0[0]*e0[0]*g00+2*e0[0]*e0[1]*g01+e0[1]*e0[1]*g11;
  const l1=e1[0]*e1[0]*g00+2*e1[0]*e1[1]*g01+e1[1]*e1[1]*g11;
  if(!Number.isFinite(l0)||!Number.isFinite(l1)||Math.min(l0,l1)<1e-10) {
    throw new Error('Orthographic camera fit is rank-deficient');
  }
  const a=e0[0]/Math.sqrt(l0),b=e0[1]/Math.sqrt(l0);
  const c=e1[0]/Math.sqrt(l1),d=e1[1]/Math.sqrt(l1);
  const rowX=[a*c00+b*c10,a*c01+b*c11,a*c02+b*c12];
  const rowY=[c*c00+d*c10,c*c01+d*c11,c*c02+d*c12];
  return {rowX,rowY,singularValues:[Math.sqrt(l0),Math.sqrt(l1)]};
}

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

  let robust=new Array(samples.length).fill(1),fit=null;
  for(let iter=0;iter<6;iter++){
    let sw=0,px=[0,0,0],qx=0,qy=0;
    for(let i=0;i<samples.length;i++){
      const s=samples[i],w=s.baseWeight*robust[i];sw+=w;
      for(let k=0;k<3;k++)px[k]+=s.p[k]*w;
      qx+=s.x*w;qy+=s.y*w;
    }
    px=px.map(v=>v/sw);qx/=sw;qy/=sw;
    let c00=0,c01=0,c02=0,c10=0,c11=0,c12=0,denom=0;
    for(let i=0;i<samples.length;i++){
      const s=samples[i],w=s.baseWeight*robust[i];
      const p=s.p.map((v,k)=>v-px[k]),x=s.x-qx,y=s.y-qy;
      c00+=w*x*p[0];c01+=w*x*p[1];c02+=w*x*p[2];
      c10+=w*y*p[0];c11+=w*y*p[1];c12+=w*y*p[2];
      denom+=w*dot(p,p);
    }
    const polar=orthographicRows(c00,c01,c02,c10,c11,c12);
    // The orthographic camera discards depth. The least-squares denominator must
    // therefore include only the two fitted camera-plane components, not full 3D
    // point distance (which incorrectly shrinks the image whenever depth varies).
    let projectedEnergy=0;
    for(let i=0;i<samples.length;i++){
      const p=samples[i].p.map((v,k)=>v-px[k]),w=samples[i].baseWeight*robust[i];
      const rx=dot(polar.rowX,p),ry=dot(polar.rowY,p);
      projectedEnergy+=w*(rx*rx+ry*ry);
    }
    const scale=(polar.singularValues[0]+polar.singularValues[1])/projectedEnergy;
    if(!Number.isFinite(scale)||scale<=0)throw new Error('Invalid orthographic camera scale');
    const tx=qx-scale*dot(polar.rowX,px),ty=qy-scale*dot(polar.rowY,px);
    fit={rowX:polar.rowX,rowY:polar.rowY,scale,tx,ty,center: px};
    const errors=samples.map(s=>{
      const x=scale*dot(polar.rowX,s.p)+tx-s.x;
      const y=scale*dot(polar.rowY,s.p)+ty-s.y;
      return Math.hypot(x,y);
    });
    const sorted=[...errors].sort((a,b)=>a-b),median=sorted[Math.floor(sorted.length/2)];
    const cutoff=Math.max(2,median*2.5);
    robust=errors.map(e=>e<=cutoff?1:cutoff/e);
  }

  const residuals=samples.map(s=>({
    id:s.id,
    errorPx:Math.hypot(
      fit.scale*dot(fit.rowX,s.p)+fit.tx-s.x,
      fit.scale*dot(fit.rowY,s.p)+fit.ty-s.y)
  }));
  const rms=Math.sqrt(residuals.reduce((sum,r)=>sum+r.errorPx*r.errorPx,0)/residuals.length);
  let outward=[0,0,0];
  for(const s of samples)for(let k=0;k<3;k++)outward[k]+=s.n[k];
  outward=normalize(outward);
  if(!outward)throw new Error('Could not determine the head surface normal from landmarks');

  const projected=new Float32Array(mesh.vertexCount*3);
  let maxFacing=-Infinity;
  for(let i=0;i<mesh.vertexCount;i++){
    const p=[mesh.positions[i*3],mesh.positions[i*3+1],mesh.positions[i*3+2]];
    const facing=dot(p,outward);
    projected[i*3]=fit.scale*dot(fit.rowX,p)+fit.tx;
    projected[i*3+1]=fit.scale*dot(fit.rowY,p)+fit.ty;
    projected[i*3+2]=facing;
    if(facing>maxFacing)maxFacing=facing;
  }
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
  return {
    projected,triangleMask,rmsPx:rms,landmarkCount:samples.length,residuals,
    cameraNormal:outward,scale:fit.scale,
    coefficients:{x:[fit.scale*fit.rowX[0],fit.scale*fit.rowX[1],fit.scale*fit.rowX[2],fit.tx],
      y:[fit.scale*fit.rowY[0],fit.scale*fit.rowY[1],fit.scale*fit.rowY[2],fit.ty]},
    visibleTriangles:triangleMask.reduce((a,b)=>a+b,0)
  };
}

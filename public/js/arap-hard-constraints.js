// Hard-constrained 2D ARAP deformation for image/UV correspondence meshes.
// Control vertices are inserted into the source triangulation, then fixed exactly
// during every global solve. No post-hoc Gaussian/TPS anchor correction is used.

const EPS = 1e-10;
const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

function barycentric(p,a,b,c){
  const den=cross(a,b,c);
  if(Math.abs(den)<EPS)return null;
  const w0=cross(p,b,c)/den,w1=cross(a,p,c)/den,w2=1-w0-w1;
  return [w0,w1,w2];
}
function mix3(a,b,c,w){return [a[0]*w[0]+b[0]*w[1]+c[0]*w[2],a[1]*w[0]+b[1]*w[1]+c[1]*w[2]];}

// Insert points in the interior of existing triangles. Anchors on mesh edges are
// rejected explicitly rather than silently producing a non-manifold mesh.
export function insertControlVertices({source,target,triangles,anchors,tolerance=1e-8}){
  if(!Array.isArray(source)||source.length<3||!Array.isArray(target)||target.length!==source.length)throw new TypeError('source/target vertex arrays are invalid');
  const s=source.map(p=>[+p[0],+p[1]]),t=target.map(p=>[+p[0],+p[1]]);
  const tris=triangles.map(q=>q.slice());
  const fixed=[];
  for(const anchor of anchors){
    if(!anchor||!Array.isArray(anchor.source)||!Array.isArray(anchor.target)||![...anchor.source,...anchor.target].every(Number.isFinite))throw new TypeError('invalid ARAP anchor');
    const existing=s.findIndex(p=>Math.hypot(p[0]-anchor.source[0],p[1]-anchor.source[1])<tolerance);
    if(existing>=0){fixed.push({index:existing,target:anchor.target.slice(),id:anchor.id});continue;}
    let found=-1,weights=null;
    for(let i=0;i<tris.length;i++){
      const tri=tris[i],w=barycentric(anchor.source,s[tri[0]],s[tri[1]],s[tri[2]]);
      if(w&&w.every(v=>v>=-tolerance&&v<=1+tolerance)){found=i;weights=w;break;}
    }
    if(found<0)throw new Error('ARAP anchor is outside the source mesh: '+(anchor.id||'unnamed'));
    const tri=tris[found],newIndex=s.length;
    const edgeZero=weights.findIndex(v=>Math.abs(v)<tolerance);
    if(edgeZero>=0){
      const ea=tri[(edgeZero+1)%3],eb=tri[(edgeZero+2)%3];
      const wa=weights[(edgeZero+1)%3],wb=weights[(edgeZero+2)%3],sum=wa+wb;
      if(Math.abs(sum)<tolerance)throw new Error('ARAP anchor is numerically coincident with a mesh vertex: '+(anchor.id||'unnamed'));
      const tEdge=wb/sum;
      const sourcePoint=[s[ea][0]*(1-tEdge)+s[eb][0]*tEdge,s[ea][1]*(1-tEdge)+s[eb][1]*tEdge];
      const targetPoint=[t[ea][0]*(1-tEdge)+t[eb][0]*tEdge,t[ea][1]*(1-tEdge)+t[eb][1]*tEdge];
      s.push(sourcePoint);t.push(targetPoint);
      const replacements=[];
      for(let ti=0;ti<tris.length;ti++){
        const q=tris[ti];
        for(let k=0;k<3;k++){
          const a=q[k],b=q[(k+1)%3],op=q[(k+2)%3];
          if((a===ea&&b===eb)||(a===eb&&b===ea)){
            replacements.push({ti,parts:[[a,newIndex,op],[newIndex,b,op]]});
            break;
          }
        }
      }
      if(!replacements.length)throw new Error('Could not split ARAP anchor edge: '+(anchor.id||'unnamed'));
      for(let ri=replacements.length-1;ri>=0;ri--){
        const item=replacements[ri];tris.splice(item.ti,1,...item.parts);
      }
    }else{
      s.push(anchor.source.slice());t.push(mix3(t[tri[0]],t[tri[1]],t[tri[2]],weights));
      tris.splice(found,1,[tri[0],tri[1],newIndex],[tri[1],tri[2],newIndex],[tri[2],tri[0],newIndex]);
    }
    fixed.push({index:newIndex,target:anchor.target.slice(),id:anchor.id});
  }
  return {source:s,target:t,triangles:tris,anchors:fixed};
}

function buildEdges(triangles){
  const map=new Map();
  for(const tri of triangles){
    if(!Array.isArray(tri)||tri.length!==3||tri.some(i=>!Number.isInteger(i)))throw new TypeError('triangles must contain vertex-index triples');
    for(let k=0;k<3;k++){const a=tri[k],b=tri[(k+1)%3],i=Math.min(a,b),j=Math.max(a,b),key=i+':'+j;if(!map.has(key))map.set(key,[i,j]);}
  }
  return [...map.values()];
}
function rotate(v,c,s){return [c*v[0]-s*v[1],s*v[0]+c*v[1]];}
function solveCg(diag,adj,rhs,fixedMask,maxIterations=1200,tolerance=1e-10){
  const n=rhs.length,x=new Float64Array(n),r=new Float64Array(n),p=new Float64Array(n),ap=new Float64Array(n);
  const apply=(v,out)=>{
    for(let i=0;i<n;i++){
      if(fixedMask[i]){out[i]=v[i];continue;}
      let z=diag[i]*v[i];
      for(const [j,w] of adj[i])if(!fixedMask[j])z-=w*v[j];
      out[i]=z;
    }
  };
  for(let i=0;i<n;i++)if(!fixedMask[i])r[i]=p[i]=rhs[i];
  let rr=0;for(let i=0;i<n;i++)rr+=r[i]*r[i];
  const initial=Math.sqrt(rr)||1;
  for(let it=0;it<maxIterations&&Math.sqrt(rr)>tolerance*initial;it++){
    apply(p,ap);let den=0;for(let i=0;i<n;i++)den+=p[i]*ap[i];
    if(!(den>1e-24))break;
    const alpha=rr/den;for(let i=0;i<n;i++){x[i]+=alpha*p[i];r[i]-=alpha*ap[i];}
    let next=0;for(let i=0;i<n;i++)next+=r[i]*r[i];
    const beta=next/rr;for(let i=0;i<n;i++)p[i]=r[i]+beta*p[i];rr=next;
  }
  return x;
}

export function solveHardConstrainedArap({vertices,triangles,anchors,iterations=12,tolerancePx=0.02}){
  if(!Array.isArray(vertices)||vertices.length<3)throw new TypeError('ARAP requires at least three vertices');
  const n=vertices.length,edges=buildEdges(triangles),q=vertices.map(p=>[+p[0],+p[1]]);
  if(q.some(p=>!p.every(Number.isFinite)))throw new TypeError('non-finite ARAP vertex');
  const fixedMask=new Uint8Array(n),fixedTargets=new Map();
  for(const a of anchors||[]){
    if(!Number.isInteger(a.index)||a.index<0||a.index>=n||!Array.isArray(a.target)||!a.target.every(Number.isFinite))throw new TypeError('invalid hard anchor index/target');
    if(fixedTargets.has(a.index))throw new Error('duplicate hard anchor vertex '+a.index);
    fixedMask[a.index]=1;fixedTargets.set(a.index,a.target.slice());q[a.index]=a.target.slice();
  }
  if(!fixedTargets.size)throw new Error('ARAP requires at least one hard anchor');
  const adj=Array.from({length:n},()=>[]),diag=new Float64Array(n);
  for(const [i,j] of edges){adj[i].push([j,1]);adj[j].push([i,1]);diag[i]++;diag[j]++;}
  if(Array.from(diag).some(d=>d===0))throw new Error('isolated ARAP vertex');
  const incident=Array.from({length:n},()=>[]);
  for(const [i,j] of edges){incident[i].push(j);incident[j].push(i);}
  const rotations=Array.from({length:n},()=>[1,0]);
  const solveAxis=(axis)=>{
    const rhs=new Float64Array(n);
    for(const [i,j] of edges){
      const [ci,si]=rotations[i],[cj,sj]=rotations[j];
      const dx=vertices[i][0]-vertices[j][0],dy=vertices[i][1]-vertices[j][1];
      const ri=rotate([dx,dy],ci,si),rj=rotate([dx,dy],cj,sj);
      const desired=(ri[axis]+rj[axis])*0.5;
      rhs[i]+=desired;rhs[j]-=desired;
      if(fixedMask[i])rhs[j]+=q[i][axis];
      if(fixedMask[j])rhs[i]+=q[j][axis];
    }
    const freeAdj=adj.map((list,i)=>fixedMask[i]?[]:list);
    const sol=solveCg(diag,freeAdj,rhs,fixedMask);
    for(const [i,p] of fixedTargets)sol[i]=p[axis];
    return sol;
  };
  for(let iter=0;iter<iterations;iter++){
    // Best-fit proper rotation for each vertex from its one-ring.
    for(let i=0;i<n;i++){
      let dot=0,cr=0;
      for(const j of incident[i]){
        const px=vertices[i][0]-vertices[j][0],py=vertices[i][1]-vertices[j][1];
        const qx=q[i][0]-q[j][0],qy=q[i][1]-q[j][1];
        dot+=px*qx+py*qy;cr+=px*qy-py*qx;
      }
      const a=Math.atan2(cr,dot);rotations[i]=[Math.cos(a),Math.sin(a)];
    }
    const x=solveAxis(0),y=solveAxis(1);
    for(let i=0;i<n;i++)if(!fixedMask[i])q[i]=[x[i],y[i]];
    for(const [i,p] of fixedTargets)q[i]=p.slice();
  }
  const residuals=[...fixedTargets].map(([index,target])=>({index,errorPx:Math.hypot(q[index][0]-target[0],q[index][1]-target[1])}));
  const maxAnchorErrorPx=Math.max(0,...residuals.map(r=>r.errorPx));
  const signedAreas=triangles.map(([a,b,c])=>cross(q[a],q[b],q[c])*0.5);
  const referenceAreas=triangles.map(([a,b,c])=>cross(referenceVertices[a],referenceVertices[b],referenceVertices[c])*0.5);
  const flippedTriangles=signedAreas.map((area,i)=>({index:i,area,referenceArea:referenceAreas[i]}))
    .filter(x=>Math.abs(x.referenceArea)<1e-12||area*x.referenceArea<=0);
  return {vertices:q,iterations,residuals,maxAnchorErrorPx,flippedTriangles,foldFree:flippedTriangles.length===0&&maxAnchorErrorPx<=tolerancePx};
}

 

function solveDenseSystem(A,b){
  const n=b.length,M=A.map((row,i)=>[...row,b[i]]);
  for(let col=0;col<n;col++){
    let pivot=col,best=Math.abs(M[col][col]);
    for(let row=col+1;row<n;row++)if(Math.abs(M[row][col])>best){best=Math.abs(M[row][col]);pivot=row;}
    if(best<1e-11)throw new Error('Bilinear ARAP constraints are dependent or ill-conditioned');
    if(pivot!==col)[M[pivot],M[col]]=[M[col],M[pivot]];
    const d=M[col][col];for(let j=col;j<=n;j++)M[col][j]/=d;
    for(let row=0;row<n;row++)if(row!==col){const f=M[row][col];for(let j=col;j<=n;j++)M[row][j]-=f*M[col][j];}
  }
  return M.map(row=>row[n]);
}

// ARAP with exact bilinear interpolation constraints. Each landmark is a sparse
// row of B (four grid vertices); after every global step we project onto Bq=t
// using the minimum weighted-norm correction. This matches the studio's existing
// bilinear UV sampler exactly, unlike adding invisible off-grid vertices.
export function solveBilinearConstrainedArap({vertices,referenceVertices=vertices,triangles,anchors,boundary=[],iterations=10}){
  const n=vertices.length;
  if(!Array.isArray(referenceVertices)||referenceVertices.length!==n)throw new TypeError('reference mesh must match vertex count');
  const q=vertices.map(p=>[+p[0],+p[1]]),edges=buildEdges(triangles);
  const fixedMask=new Uint8Array(n),fixedValues=new Map();
  for(const a of boundary){
    if(!Number.isInteger(a.index)||a.index<0||a.index>=n||!Array.isArray(a.target))throw new TypeError('invalid ARAP boundary pin');
    fixedMask[a.index]=1;fixedValues.set(a.index,a.target.slice());q[a.index]=a.target.slice();
  }
  const constraints=(anchors||[]).map(a=>{
    if(!Array.isArray(a.indices)||!Array.isArray(a.weights)||a.indices.length!==4||a.weights.length!==4||!Array.isArray(a.target))throw new TypeError('invalid bilinear ARAP constraint');
    const terms=a.indices.map((index,k)=>({index,weight:a.weights[k]}));
    if(terms.some(t=>!Number.isInteger(t.index)||t.index<0||t.index>=n||!Number.isFinite(t.weight)))throw new TypeError('invalid bilinear ARAP support');
    if(terms.some(t=>fixedMask[t.index]&&Math.abs(t.weight)>1e-12))throw new Error('ARAP landmark support touches pinned patch boundary: '+(a.id||'unnamed'));
    return {...a,terms};
  });
  if(!constraints.length)throw new Error('bilinear ARAP requires landmark constraints');
  const diag=new Float64Array(n),adj=Array.from({length:n},()=>[]),incident=Array.from({length:n},()=>[]);
  for(const [i,j] of edges){diag[i]++;diag[j]++;adj[i].push([j,1]);adj[j].push([i,1]);incident[i].push(j);incident[j].push(i);}
  const invWeight=Float64Array.from(diag,(d,i)=>fixedMask[i]||d===0?0:1/d);
  const rotations=Array.from({length:n},()=>[1,0]);
  const projectAxis=axis=>{
    const residual=constraints.map(a=>a.target[axis]-a.terms.reduce((sum,t)=>sum+t.weight*q[t.index][axis],0));
    const m=constraints.length,G=Array.from({length:m},()=>new Array(m).fill(0));
    for(let a=0;a<m;a++)for(let b=0;b<=a;b++){
      let value=0;
      for(const ta of constraints[a].terms)for(const tb of constraints[b].terms)
        if(ta.index===tb.index)value+=ta.weight*tb.weight*invWeight[ta.index];
      G[a][b]=G[b][a]=value;
    }
    const lambda=solveDenseSystem(G,residual),delta=new Float64Array(n);
    for(let k=0;k<m;k++)for(const term of constraints[k].terms)
      delta[term.index]+=term.weight*invWeight[term.index]*lambda[k];
    for(let i=0;i<n;i++)if(!fixedMask[i])q[i][axis]+=delta[i];
  };
  const solveAxis=axis=>{
    const rhs=new Float64Array(n);
    for(const [i,j] of edges){
      const [ci,si]=rotations[i],[cj,sj]=rotations[j];
      const ref=[vertices[i][0]-vertices[j][0],vertices[i][1]-vertices[j][1]];
      const ri=rotate(ref,ci,si),rj=rotate(ref,cj,sj),desired=(ri[axis]+rj[axis])*0.5;
      rhs[i]+=desired;rhs[j]-=desired;
      if(fixedMask[i])rhs[j]+=q[i][axis];
      if(fixedMask[j])rhs[i]+=q[j][axis];
    }
    const result=solveCg(diag,adj,rhs,fixedMask);
    for(const [i,p] of fixedValues)result[i]=p[axis];
    return result;
  };
  for(let iter=0;iter<iterations;iter++){
    for(let i=0;i<n;i++){
      let dot=0,cr=0;
      for(const j of incident[i]){
        const px=vertices[i][0]-vertices[j][0],py=vertices[i][1]-vertices[j][1];
        const dx=q[i][0]-q[j][0],dy=q[i][1]-q[j][1];
        dot+=px*dx+py*dy;cr+=px*dy-py*dx;
      }
      const angle=Math.atan2(cr,dot);rotations[i]=[Math.cos(angle),Math.sin(angle)];
    }
    const x=solveAxis(0),y=solveAxis(1);
    for(let i=0;i<n;i++)if(!fixedMask[i])q[i]=[x[i],y[i]];
    for(const [i,p] of fixedValues)q[i]=p.slice();
    projectAxis(0);projectAxis(1);
  }
  const residuals=constraints.map(a=>{
    const x=a.terms.reduce((s,t)=>s+t.weight*q[t.index][0],0);
    const y=a.terms.reduce((s,t)=>s+t.weight*q[t.index][1],0);
    return {id:a.id,errorPx:Math.hypot(x-a.target[0],y-a.target[1]),mapped:{x,y},target:a.target.slice()};
  });
  const signedAreas=triangles.map(([a,b,c])=>cross(q[a],q[b],q[c])*0.5);
  const referenceAreas=triangles.map(([a,b,c])=>cross(vertices[a],vertices[b],vertices[c])*0.5);
  const flippedTriangles=signedAreas.map((area,i)=>({index:i,area,referenceArea:referenceAreas[i]}))
    .filter(x=>Math.abs(x.referenceArea)<1e-12||area*x.referenceArea<=0);
  return {vertices:q,residuals,maxAnchorErrorPx:Math.max(0,...residuals.map(r=>r.errorPx)),flippedTriangles,foldFree:flippedTriangles.length===0};
}

// Convenience adapter for the studio's regular UV grid. It extracts one compact
// eye-region patch, triangulates each quad, inserts the photo/UV landmarks as
// actual vertices, pins the patch boundary, and returns the solved grid samples.
export function solveArapGridPatch({
  gridX,gridY,gridCols,gridRows,
  uvMinU,uvMaxU,uvMinV,uvMaxV,
  anchors,paddingCells=6,iterations=10
}){
  if(!(gridX instanceof Float32Array||gridX instanceof Float64Array)||
     !(gridY instanceof Float32Array||gridY instanceof Float64Array)||
     gridX.length!==gridY.length||gridX.length!==(gridCols+1)*(gridRows+1))
    throw new TypeError('invalid regular grid buffers');
  const du=(uvMaxU-uvMinU)/gridCols,dv=(uvMaxV-uvMinV)/gridRows;
  const valid=(anchors||[]).filter(a=>[a.u,a.v,a.x,a.y].every(Number.isFinite));
  if(!valid.length)throw new Error('eye ARAP patch requires anchors');
  const cVals=valid.map(a=>Math.floor((a.u-uvMinU)/du));
  const rVals=valid.map(a=>Math.floor((a.v-uvMinV)/dv));
  const c0=Math.max(0,Math.min(...cVals)-paddingCells),c1=Math.min(gridCols,Math.max(...cVals)+1+paddingCells);
  const r0=Math.max(0,Math.min(...rVals)-paddingCells),r1=Math.min(gridRows,Math.max(...rVals)+1+paddingCells);
  const width=c1-c0+1,height=r1-r0+1;
  if(width<2||height<2)throw new Error('ARAP patch is too small');
  const vertices=[],referenceVertices=[],triangles=[],globalIds=[];
  const localIndex=(col,r)=>(r-r0)*width+(col-c0);
  for(let r=r0;r<=r1;r++)for(let col=c0;col<=c1;col++){
    const gid=r*(gridCols+1)+col;
    vertices.push([gridX[gid],gridY[gid]]);
    referenceVertices.push([uvMinU+col*du,uvMinV+r*dv]);
    globalIds.push(gid);
  }
  for(let r=r0;r<r1;r++)for(let col=c0;col<c1;col++){
    const a=localIndex(col,r),b=localIndex(col+1,r),d=localIndex(col,r+1),e=localIndex(col+1,r+1);
    triangles.push([a,b,e],[a,e,d]);
  }
  const constraints=valid.map(a=>{
    const fc=Math.max(0,Math.min(gridCols-1e-8,(a.u-uvMinU)/du));
    const fr=Math.max(0,Math.min(gridRows-1e-8,(a.v-uvMinV)/dv));
    const col=Math.floor(fc),r=Math.floor(fr),tx=fc-col,ty=fr-r;
    const ids=[localIndex(col,r),localIndex(col+1,r),localIndex(col,r+1),localIndex(col+1,r+1)];
    if(ids.some(i=>i<0||i>=vertices.length))throw new Error('ARAP anchor fell outside extracted patch: '+(a.id||'unnamed'));
    return {id:a.id,indices:ids,weights:[(1-tx)*(1-ty),tx*(1-ty),(1-tx)*ty,tx*ty],target:[a.x,a.y]};
  });
  const boundary=[];
  for(let r=0;r<height;r++)for(let col=0;col<width;col++){
    if(r===0||col===0||r===height-1||col===width-1){
      const index=r*width+col;boundary.push({index,target:vertices[index]});
    }
  }
  const solved=solveBilinearConstrainedArap({vertices,referenceVertices,triangles,anchors:constraints,boundary,iterations});
  const outX=new Float32Array(gridX),outY=new Float32Array(gridY);
  for(let i=0;i<globalIds.length;i++){outX[globalIds[i]]=solved.vertices[i][0];outY[globalIds[i]]=solved.vertices[i][1];}
  return {
    gridX:outX,gridY:outY,patch:{c0,c1,r0,r1,width,height},
    anchorResults:solved.residuals,flippedTriangles:solved.flippedTriangles,
    maxAnchorErrorPx:solved.maxAnchorErrorPx,foldFree:solved.foldFree
  };
}){
  if(!(gridX instanceof Float32Array||gridX instanceof Float64Array)||
     !(gridY instanceof Float32Array||gridY instanceof Float64Array)||
     gridX.length!==gridY.length||gridX.length!==(gridCols+1)*(gridRows+1))
    throw new TypeError('invalid regular grid buffers');
  const du=(uvMaxU-uvMinU)/gridCols,dv=(uvMaxV-uvMinV)/gridRows;
  const valid=(anchors||[]).filter(a=>[a.u,a.v,a.x,a.y].every(Number.isFinite));
  if(!valid.length)throw new Error('eye ARAP patch requires anchors');
  const cVals=valid.map(a=>Math.floor((a.u-uvMinU)/du));
  const rVals=valid.map(a=>Math.floor((a.v-uvMinV)/dv));
  const c0=Math.max(0,Math.min(...cVals)-paddingCells),c1=Math.min(gridCols,Math.max(...cVals)+1+paddingCells);
  const r0=Math.max(0,Math.min(...rVals)-paddingCells),r1=Math.min(gridRows,Math.max(...rVals)+1+paddingCells);
  const width=c1-c0+1,height=r1-r0+1;
  if(width<2||height<2)throw new Error('ARAP patch is too small');
  const source=[],target=[],triangles=[],globalIds=[];
  const localIndex=(c,r)=>(r-r0)*width+(c-c0);
  for(let r=r0;r<=r1;r++)for(let col=c0;col<=c1;col++){
    const gid=r*(gridCols+1)+col;
    source.push([uvMinU+col*du,uvMinV+r*dv]);
    target.push([gridX[gid],gridY[gid]]);
    globalIds.push(gid);
  }
  for(let r=r0;r<r1;r++)for(let col=c0;col<c1;col++){
    const a=localIndex(col,r),b=localIndex(col+1,r),d=localIndex(col,r+1),e=localIndex(col+1,r+1);
    triangles.push([a,b,e],[a,e,d]);
  }
  const inserted=insertControlVertices({
    source,target,triangles,
    anchors:valid.map(a=>({id:a.id,source:[a.u,a.v],target:[a.x,a.y]}))
  });
  const boundary=[];
  for(let r=0;r<height;r++)for(let col=0;col<width;col++){
    if(r===0||col===0||r===height-1||col===width-1)boundary.push(r*width+col);
  }
  const hard=[...boundary.map(index=>({index,target:inserted.target[index]})),...inserted.anchors];
  const solved=solveHardConstrainedArap({
    vertices:inserted.target,triangles:inserted.triangles,
    anchors:hard,iterations
  });
  const outX=new Float32Array(gridX),outY=new Float32Array(gridY);
  for(let i=0;i<globalIds.length;i++){
    outX[globalIds[i]]=solved.vertices[i][0];
    outY[globalIds[i]]=solved.vertices[i][1];
  }
  const anchorResults=inserted.anchors.map(a=>{
    const q=solved.vertices[a.index];
    return {id:a.id,x:q[0],y:q[1],errorPx:Math.hypot(q[0]-a.target[0],q[1]-a.target[1])};
  });
  return {
    gridX:outX,gridY:outY,patch:{c0,c1,r0,r1,width,height},
    anchorResults,flippedTriangles:solved.flippedTriangles,
    maxAnchorErrorPx:Math.max(0,...anchorResults.map(a=>a.errorPx)),
    foldFree:solved.foldFree
  };
}

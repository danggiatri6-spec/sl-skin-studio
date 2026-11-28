/* ARAP 2D mesh deformation with exact positional constraints.
 * Uniform edge weights are intentional: robust on hand-authored SL UV meshes
 * and avoid negative cotangent weights on skinny triangles.
 */
export function buildMeshEdges(triangles) {
  const map = new Map();
  for (const tri of triangles) {
    if (!Array.isArray(tri) || tri.length !== 3) throw new Error("每个三角形必须包含3个顶点索引");
    for (const [a,b] of [[tri[0],tri[1]],[tri[1],tri[2]],[tri[2],tri[0]]]) {
      if (a === b) throw new Error("三角形包含重复顶点");
      const i=Math.min(a,b), j=Math.max(a,b), key=i+":"+j;
      if (!map.has(key)) map.set(key,[i,j]);
    }
  }
  return [...map.values()];
}
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
function solveCG(diag, adjacency, rhs, fixed, x, tolerance, maxIterations) {
  const n=diag.length, free=[];
  for(let i=0;i<n;i++) if(!fixed.has(i)) free.push(i);
  const apply=v=>{
    const out=new Float64Array(n);
    for(const i of free){
      let s=diag[i]*v[i];
      for(const [j,w] of adjacency[i]) if(!fixed.has(j)) s-=w*v[j];
      out[i]=s;
    }
    return out;
  };
  const r=new Float64Array(n), p=new Float64Array(n);
  let rr=0;
  for(const i of free){r[i]=rhs[i]-apply(x)[i];p[i]=r[i];rr+=r[i]*r[i];}
  const initial=Math.sqrt(rr);
  if(initial<tolerance) return {iterations:0,residual:initial};
  let iterations=0;
  for(;iterations<maxIterations;iterations++){
    const ap=apply(p); let pap=0;
    for(const i of free) pap+=p[i]*ap[i];
    if(!(pap>1e-20)) break;
    const alpha=rr/pap;
    for(const i of free){x[i]+=alpha*p[i];r[i]-=alpha*ap[i];}
    let next=0; for(const i of free) next+=r[i]*r[i];
    if(Math.sqrt(next)<=tolerance){rr=next;iterations++;break;}
    const beta=next/rr;
    for(const i of free)p[i]=r[i]+beta*p[i];
    rr=next;
  }
  return {iterations,residual:Math.sqrt(rr)};
}
function signedArea(a,b,c){return cross([b[0]-a[0],b[1]-a[1]],[c[0]-a[0],c[1]-a[1]])*.5;}
export function validateMeshTriangles(rest, deformed, triangles, epsilon=1e-8) {
  const failures=[];
  for(let k=0;k<triangles.length;k++){
    const [a,b,c]=triangles[k], ar=signedArea(rest[a],rest[b],rest[c]), ad=signedArea(deformed[a],deformed[b],deformed[c]);
    if(Math.abs(ar)<epsilon) failures.push({triangle:k,reason:"degenerate-rest"});
    else if(ar*ad<=epsilon) failures.push({triangle:k,reason:"flipped-or-degenerate"});
  }
  return {valid:failures.length===0,failures};
}
export function solveArap2D({vertices,triangles,constraints,iterations=12,tolerance=1e-7,maxCgIterations=500,checkFlips=true}) {
  if(!Array.isArray(vertices)||vertices.length<3) throw new Error("网格至少需要3个顶点");
  const rest=vertices.map((p,i)=>{if(!p||!Number.isFinite(p[0])||!Number.isFinite(p[1]))throw new Error("无效顶点 "+i);return [p[0],p[1]];});
  const edges=buildMeshEdges(triangles), n=rest.length;
  if(!edges.length) throw new Error("网格没有边");
  const adjacency=Array.from({length:n},()=>[]),diag=new Float64Array(n);
  for(const [i,j] of edges){adjacency[i].push([j,1]);adjacency[j].push([i,1]);diag[i]++;diag[j]++;}
  const fixed=new Map();
  for(const c of constraints||[]){
    if(!Number.isInteger(c.index)||c.index<0||c.index>=n||!c.target||!Number.isFinite(c.target[0])||!Number.isFinite(c.target[1])) throw new Error("控制点约束无效");
    if(fixed.has(c.index)) throw new Error("重复控制点约束: "+c.index);
    fixed.set(c.index,[c.target[0],c.target[1]]);
  }
  if(fixed.size<2) throw new Error("至少需要两个固定控制点");
  let p=rest.map(v=>v.slice());
  for(const [i,t] of fixed)p[i]=t.slice();
  let cgTotal=0,lastResidual=0;
  for(let iter=0;iter<iterations;iter++){
    const rotations=new Float64Array(n);
    for(let i=0;i<n;i++){
      let cs=0,sn=0;
      for(const [j] of adjacency[i]){
        const q=[rest[i][0]-rest[j][0],rest[i][1]-rest[j][1]];
        const d=[p[i][0]-p[j][0],p[i][1]-p[j][1]];
        cs+=dot(q,d);sn+=cross(q,d);
      }
      rotations[i]=Math.atan2(sn,cs);
    }
    const rhsX=new Float64Array(n),rhsY=new Float64Array(n);
    for(const [i,j] of edges){
      const theta=(rotations[i]+rotations[j])*.5, co=Math.cos(theta),si=Math.sin(theta);
      const qx=rest[i][0]-rest[j][0],qy=rest[i][1]-rest[j][1];
      const dx=co*qx-si*qy,dy=si*qx+co*qy;
      rhsX[i]+=dx;rhsX[j]-=dx;rhsY[i]+=dy;rhsY[j]-=dy;
    }
    for(const [i,t] of fixed){rhsX[i]=t[0];rhsY[i]=t[1];}
    // Eliminate fixed variables from the free-vertex right-hand side.
    for(let i=0;i<n;i++) if(!fixed.has(i)){
      for(const [j] of adjacency[i]) if(fixed.has(j)){rhsX[i]+=fixed.get(j)[0];rhsY[i]+=fixed.get(j)[1];}
    }
    const x=Float64Array.from(p,v=>v[0]),y=Float64Array.from(p,v=>v[1]);
    for(const [i,t] of fixed){x[i]=t[0];y[i]=t[1];}
    const sx=solveCG(diag,adjacency,rhsX,fixed,x,tolerance,maxCgIterations);
    const sy=solveCG(diag,adjacency,rhsY,fixed,y,tolerance,maxCgIterations);
    cgTotal+=sx.iterations+sy.iterations;lastResidual=Math.max(sx.residual,sy.residual);
    p=Array.from({length:n},(_,i)=>[x[i],y[i]]);
    for(const [i,t] of fixed)p[i]=t.slice();
  }
  const anchors=[...fixed].map(([index,target])=>({index,error:Math.hypot(p[index][0]-target[0],p[index][1]-target[1])}));
  const maxAnchorError=Math.max(0,...anchors.map(a=>a.error));
  const topology=validateMeshTriangles(rest,p,triangles);
  return {vertices:p,edges,iterations,cgIterations:cgTotal,cgResidual:lastResidual,anchors,maxAnchorError,topology,valid:!checkFlips||topology.valid};
}

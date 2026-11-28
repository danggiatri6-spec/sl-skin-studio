// Semantic, region-wise anisotropic scaling with a smooth residual field.
// Input coordinates are SL UV; outputs are source-photo pixel coordinates.
// This module is an isolated replacement candidate for the current local TPS warp.
const GROUPS = [
  { key: 'browL', match: id => id.startsWith('browL') },
  { key: 'browR', match: id => id.startsWith('browR') },
  { key: 'eyeL', match: id => id.startsWith('eyeL') },
  { key: 'eyeR', match: id => id.startsWith('eyeR') },
  { key: 'nose', match: id => id.startsWith('nose') },
  { key: 'mouth', match: id => id.startsWith('mouth') }
];

const kernel = r2 => r2 > 1e-14 ? r2 * Math.log(r2) : 0;
const smoothstep = (a,b,x) => {
  const t = Math.max(0, Math.min(1, (x-a)/(b-a)));
  return t*t*(3-2*t);
};

function solve(A,b) {
  const n=b.length, M=A.map((row,i)=>[...row,b[i]]);
  for(let col=0;col<n;col++) {
    let pivot=col, best=Math.abs(M[col][col]);
    for(let row=col+1;row<n;row++) if(Math.abs(M[row][col])>best) {
      best=Math.abs(M[row][col]); pivot=row;
    }
    if(best<1e-13) throw new Error('Semantic deformation TPS system is singular');
    if(pivot!==col) [M[pivot],M[col]]=[M[col],M[pivot]];
    const d=M[col][col];
    for(let j=col;j<=n;j++) M[col][j]/=d;
    for(let row=0;row<n;row++) if(row!==col) {
      const f=M[row][col];
      if(Math.abs(f)>1e-14) for(let j=col;j<=n;j++) M[row][j]-=f*M[col][j];
    }
  }
  return M.map(row=>row[n]);
}

function fitAxis(points) {
  let sw=0,mu=0,mv=0,mx=0,my=0;
  for(const p of points) {
    const w=Number.isFinite(p.w)&&p.w>0?p.w:1;
    sw+=w; mu+=w*p.u; mv+=w*p.v; mx+=w*p.x; my+=w*p.y;
  }
  if(!(sw>0)) throw new Error('Feature region has no positive landmark weight');
  mu/=sw; mv/=sw; mx/=sw; my/=sw;
  let vu=0,vv=0,cux=0,cvy=0;
  for(const p of points) {
    const w=Number.isFinite(p.w)&&p.w>0?p.w:1;
    vu+=w*(p.u-mu)**2; vv+=w*(p.v-mv)**2;
    cux+=w*(p.u-mu)*(p.x-mx);
    cvy+=w*(p.v-mv)*(p.y-my);
  }
  if(vu<1e-12||vv<1e-12) throw new Error('Feature landmarks do not span both UV axes');
  const sx=cux/vu, sy=cvy/vv;
  return {sx,sy,tx:mx-sx*mu,ty:my-sy*mv,cx:mu,cy:mv};
}

function fitResidualTps(points, lambda=1e-10) {
  if(points.length<3) return null;
  const us=points.map(p=>p.u), vs=points.map(p=>p.v);
  const cx=(Math.min(...us)+Math.max(...us))/2;
  const cy=(Math.min(...vs)+Math.max(...vs))/2;
  const rx=Math.max(1e-4,(Math.max(...us)-Math.min(...us))*.8);
  const ry=Math.max(1e-4,(Math.max(...vs)-Math.min(...vs))*.8);
  const q=points.map(p=>({x:(p.u-cx)/rx,y:(p.v-cy)/ry}));
  const n=points.length,N=n+3;
  const A=Array.from({length:N},()=>new Array(N).fill(0));
  const bx=new Array(N).fill(0),by=new Array(N).fill(0);
  for(let i=0;i<n;i++) {
    for(let j=0;j<n;j++) {
      const dx=q[i].x-q[j].x,dy=q[i].y-q[j].y;
      A[i][j]=kernel(dx*dx+dy*dy)+(i===j?lambda:0);
    }
    A[i][n]=1; A[i][n+1]=q[i].x; A[i][n+2]=q[i].y;
    A[n][i]=1; A[n+1][i]=q[i].x; A[n+2][i]=q[i].y;
    bx[i]=pResidual(points[i]).x; by[i]=pResidual(points[i]).y;
  }
  return {cx,cy,rx,ry,q,wx:solve(A,bx),wy:solve(A,by),count:n};
}
function pResidual(p) { return {x:p.rx,y:p.ry}; }

function evalTps(model,u,v) {
  if(!model) return [0,0];
  const x=(u-model.cx)/model.rx, y=(v-model.cy)/model.ry, n=model.count;
  let dx=model.wx[n]+model.wx[n+1]*x+model.wx[n+2]*y;
  let dy=model.wy[n]+model.wy[n+1]*x+model.wy[n+2]*y;
  for(let i=0;i<n;i++) {
    const a=x-model.q[i].x,b=y-model.q[i].y,k=kernel(a*a+b*b);
    dx+=model.wx[i]*k; dy+=model.wy[i]*k;
  }
  return [dx,dy];
}

function fitGroup(points,cfg) {
  const axis=fitAxis(points);
  const residualPoints=points.map(p=>({
    ...p,
    rx:p.x-(axis.sx*p.u+axis.tx),
    ry:p.y-(axis.sy*p.v+axis.ty)
  }));
  const residualTps=fitResidualTps(residualPoints);
  const us=points.map(p=>p.u),vs=points.map(p=>p.v);
  return {
    key:cfg.key,points,axis,residualTps,
    rx:Math.max(.025,(Math.max(...us)-Math.min(...us))*.72),
    ry:Math.max(.018,(Math.max(...vs)-Math.min(...vs))*.72)
  };
}

function evalGroup(group,u,v) {
  const a=group.axis, r=evalTps(group.residualTps,u,v);
  return [a.sx*u+a.tx+r[0],a.sy*v+a.ty+r[1]];
}
function groupWeight(group,u,v) {
  const radius=Math.hypot((u-group.axis.cx)/group.rx,(v-group.axis.cy)/group.ry);
  return 1-smoothstep(1.15,1.8,radius);
}
function blendAt(u,v,baseX,baseY,groups) {
  let dx=0,dy=0,weightSum=0;
  for(const g of groups) {
    const w=groupWeight(g,u,v);
    if(w<=1e-7) continue;
    const target=evalGroup(g,u,v);
    dx+=(target[0]-baseX)*w;
    dy+=(target[1]-baseY)*w;
    weightSum+=w;
  }
  const amount=Math.min(1,weightSum);
  return weightSum>0
    ? [baseX+dx/weightSum*amount,baseY+dy/weightSum*amount]
    : [baseX,baseY];
}

export function applySemanticFeatureDeformation({projected,uvs,controls}) {
  if(!(projected instanceof Float32Array)||!(uvs instanceof Float32Array)||
     projected.length/3!==uvs.length/2) throw new TypeError('Invalid projected/UV buffers');
  if(!Array.isArray(controls)||!controls.length) throw new Error('Semantic feature controls are required');
  const valid=controls.filter(p=>typeof p.id==='string'&&
    [p.u,p.v,p.x,p.y,p.sourceX,p.sourceY].every(Number.isFinite));
  if(valid.length<3) throw new Error('At least three valid semantic controls are required');

  const groups=[];
  for(const cfg of GROUPS) {
    const pts=valid.filter(p=>cfg.match(p.id));
    if(pts.length>=3) groups.push(fitGroup(pts,cfg));
  }
  if(!groups.length) throw new Error('No semantic region has at least three landmarks');

  // First pass: independent X/Y scale per semantic region, with a local TPS
  // residual that preserves the individual landmark positions and contours.
  const before=new Float32Array(projected);
  for(let i=0;i<uvs.length/2;i++) {
    const u=uvs[i*2],v=uvs[i*2+1],p=i*3;
    const mapped=blendAt(u,v,before[p],before[p+1],groups);
    projected[p]=mapped[0]; projected[p+1]=mapped[1];
  }

  // Second pass: compensate for overlap between semantic supports. This global
  // residual field is fitted only to the remaining anchor errors, not to raw
  // facial geometry, and therefore should be small when regional fits are good.
  const residualControls=valid.map(p=>{
    const mapped=blendAt(p.u,p.v,p.sourceX,p.sourceY,groups);
    return {...p,rx:p.x-mapped[0],ry:p.y-mapped[1]};
  });
  const globalResidual=fitResidualTps(residualControls);
  const us=valid.map(p=>p.u),vs=valid.map(p=>p.v);
  const cx=(Math.min(...us)+Math.max(...us))/2,cy=(Math.min(...vs)+Math.max(...vs))/2;
  const rx=Math.max(.04,(Math.max(...us)-Math.min(...us))*.8);
  const ry=Math.max(.03,(Math.max(...vs)-Math.min(...vs))*.8);
  for(let i=0;i<uvs.length/2;i++) {
    const u=uvs[i*2],v=uvs[i*2+1],p=i*3;
    const radius=Math.hypot((u-cx)/rx,(v-cy)/ry);
    const w=1-smoothstep(1.2,2.0,radius);
    if(w<=1e-7) continue;
    const d=evalTps(globalResidual,u,v);
    projected[p]+=d[0]*w; projected[p+1]+=d[1]*w;
  }

  const residuals=valid.map(p=>{
    const mapped=blendAt(p.u,p.v,p.sourceX,p.sourceY,groups);
    const d=evalTps(globalResidual,p.u,p.v);
    const radius=Math.hypot((p.u-cx)/rx,(p.v-cy)/ry);
    const w=1-smoothstep(1.2,2.0,radius);
    const x=mapped[0]+d[0]*w,y=mapped[1]+d[1]*w;
    return {id:p.id,errorPx:Math.hypot(x-p.x,y-p.y),mapped:{x,y},target:{x:p.x,y:p.y}};
  });
  const scales=groups.map(g=>({key:g.key,scaleX:g.axis.sx,scaleY:g.axis.sy,controlCount:g.points.length}));
  return {
    groups:scales,residuals,
    maxAnchorErrorPx:Math.max(0,...residuals.map(r=>r.errorPx))
  };
}

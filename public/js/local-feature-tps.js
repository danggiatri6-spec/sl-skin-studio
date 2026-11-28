// Local semantic TPS corrections over the rigid native-SL camera projection.
// UV topology is unchanged; each feature group only alters projected photo coordinates.
function solve(A,b){
 const n=b.length,M=A.map((r,i)=>[...r,b[i]]);
 for(let c=0;c<n;c++){
  let p=c,best=Math.abs(M[c][c]);
  for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>best){best=Math.abs(M[r][c]);p=r;}
  if(best<1e-12)throw new Error('Local TPS controls are singular');
  if(p!==c)[M[p],M[c]]=[M[c],M[p]];
  const d=M[c][c];for(let j=c;j<=n;j++)M[c][j]/=d;
  for(let r=0;r<n;r++)if(r!==c){const f=M[r][c];if(Math.abs(f)>1e-14)for(let j=c;j<=n;j++)M[r][j]-=f*M[c][j];}
 }
 return M.map(r=>r[n]);
}
const U=r2=>r2>1e-14?r2*Math.log(r2):0;
const CFG=[
 {key:'browL',m:id=>id.startsWith('browL'),rx:.045,ry:.018},
 {key:'browR',m:id=>id.startsWith('browR'),rx:.045,ry:.018},
 {key:'eyeL',m:id=>id.startsWith('eyeL'),rx:.034,ry:.012},
 {key:'eyeR',m:id=>id.startsWith('eyeR'),rx:.034,ry:.012},
 {key:'nose',m:id=>id.startsWith('nose'),rx:.055,ry:.045},
 {key:'mouth',m:id=>id.startsWith('mouth'),rx:.070,ry:.035}
];
function fit(points,cfg){
 const us=points.map(p=>p.u),vs=points.map(p=>p.v);
 const cx=(Math.min(...us)+Math.max(...us))/2,cy=(Math.min(...vs)+Math.max(...vs))/2;
 const rx=Math.max(cfg.rx,(Math.max(...us)-Math.min(...us))*.78);
 const ry=Math.max(cfg.ry,(Math.max(...vs)-Math.min(...vs))*.78);
 const q=points.map(p=>({x:(p.u-cx)/rx,y:(p.v-cy)/ry}));
 const n=points.length,N=n+3,A=Array.from({length:N},()=>new Array(N).fill(0));
 const bx=new Array(N).fill(0),by=new Array(N).fill(0);
 for(let i=0;i<n;i++){
  for(let j=0;j<n;j++){const x=q[i].x-q[j].x,y=q[i].y-q[j].y;A[i][j]=U(x*x+y*y)+(i===j?1e-8:0);}
  A[i][n]=1;A[i][n+1]=q[i].x;A[i][n+2]=q[i].y;
  A[n][i]=1;A[n+1][i]=q[i].x;A[n+2][i]=q[i].y;
  bx[i]=points[i].dx;by[i]=points[i].dy;
 }
 return {key:cfg.key,cx,cy,rx,ry,points,q,wx:solve(A,bx),wy:solve(A,by)};
}
function evalDelta(g,u,v){
 const x=(u-g.cx)/g.rx,y=(v-g.cy)/g.ry,n=g.points.length;
 let dx=g.wx[n]+g.wx[n+1]*x+g.wx[n+2]*y,dy=g.wy[n]+g.wy[n+1]*x+g.wy[n+2]*y;
 for(let i=0;i<n;i++){const a=x-g.q[i].x,b=y-g.q[i].y,k=U(a*a+b*b);dx+=g.wx[i]*k;dy+=g.wy[i]*k;}
 return [dx,dy];
}
function smooth(a,b,x){const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);}
export function applyLocalFeatureTps({projected,uvs,controls,fadeStart=1,fadeEnd=1.85}){
 if(!(projected instanceof Float32Array)||!(uvs instanceof Float32Array)||projected.length/3!==uvs.length/2)throw new TypeError('Invalid projected vertex/UV buffers');
 const groups=[];
 for(const cfg of CFG){const pts=controls.filter(p=>cfg.m(p.id)&&[p.u,p.v,p.dx,p.dy].every(Number.isFinite));if(pts.length>=3)groups.push(fit(pts,cfg));}
 for(let i=0;i<uvs.length/2;i++){
  const u=uvs[i*2],v=uvs[i*2+1];let dx=0,dy=0,ws=0;
  for(const g of groups){const r=Math.hypot((u-g.cx)/g.rx,(v-g.cy)/g.ry),w=1-smooth(fadeStart,fadeEnd,r);if(w<=1e-7)continue;const d=evalDelta(g,u,v);dx+=d[0]*w;dy+=d[1]*w;ws+=w;}
  if(ws>0){const a=Math.min(1,ws);projected[i*3]+=dx/ws*a;projected[i*3+1]+=dy/ws*a;}
 }
 const residuals=[];
 for(const g of groups)for(const p of g.points){const d=evalDelta(g,p.u,p.v);residuals.push({id:p.id,errorPx:+Math.hypot(d[0]-p.dx,d[1]-p.dy).toFixed(3)});}
 return {groups:groups.map(g=>({key:g.key,controlCount:g.points.length})),residuals};
}

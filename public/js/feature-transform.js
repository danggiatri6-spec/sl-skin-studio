// Independent semantic feature tiles for the classic SL face UV inverse map.
// Each tile permits translation + independent width/height scaling only.
// No rotation, shear, per-landmark residual, local warp, or pixel crop/paste.
const TILE_GROUPS = [
  { key: 'browL', match: id => id.startsWith('browL'), minRx: 0.050, minRy: 0.022 },
  { key: 'browR', match: id => id.startsWith('browR'), minRx: 0.050, minRy: 0.022 },
  { key: 'eyeL', match: id => id.startsWith('eyeL'), minRx: 0.040, minRy: 0.022 },
  { key: 'eyeR', match: id => id.startsWith('eyeR'), minRx: 0.040, minRy: 0.022 },
  { key: 'nose', match: id => id.startsWith('nose'), minRx: 0.070, minRy: 0.060 },
  { key: 'mouth', match: id => id.startsWith('mouth'), minRx: 0.085, minRy: 0.045 }
];

export function fitFeatureAxisScale(points) {
  if (!Array.isArray(points) || points.length < 2) throw new Error('A feature tile needs at least two landmarks');
  let sw=0,mu=0,mv=0,mx=0,my=0;
  for (const p of points) {
    const w=Number.isFinite(p.w)&&p.w>0?p.w:1;
    sw+=w;mu+=w*p.u;mv+=w*p.v;mx+=w*p.x;my+=w*p.y;
  }
  if (!(sw>0)) throw new Error('Feature tile has no positive landmark weights');
  mu/=sw;mv/=sw;mx/=sw;my/=sw;
  let varU=0,varV=0,covUX=0,covVY=0;
  for (const p of points) {
    const w=Number.isFinite(p.w)&&p.w>0?p.w:1;
    const du=p.u-mu,dv=p.v-mv;
    varU+=w*du*du;varV+=w*dv*dv;
    covUX+=w*du*(p.x-mx);covVY+=w*dv*(p.y-my);
  }
  if (!(varU>1e-12&&varV>1e-12)) throw new Error('Feature tile landmarks are degenerate');
  const sx=covUX/varU,sy=covVY/varV;
  return {sx,sy,tx:mx-sx*mu,ty:my-sy*mv,centerU:mu,centerV:mv};
}
function smoothstep(a,b,x) { const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t); }

export function buildFeatureTransforms(pairs) {
  if (!Array.isArray(pairs)) throw new Error('Feature landmark pairs are required');
  const tiles=[];
  for (const cfg of TILE_GROUPS) {
    const points=pairs.filter(p=>typeof p.id==='string'&&cfg.match(p.id));
    if(points.length<2) continue;
    const transform=fitFeatureAxisScale(points);
    const us=points.map(p=>p.u),vs=points.map(p=>p.v);
    tiles.push({key:cfg.key,points,transform,cx:transform.centerU,cy:transform.centerV,
      rx:Math.max(cfg.minRx,(Math.max(...us)-Math.min(...us))*0.72),
      ry:Math.max(cfg.minRy,(Math.max(...vs)-Math.min(...vs))*0.72)});
  }
  return tiles;
}

export function mapFeatureSample(u,v,globalX,globalY,tiles) {
  if(!tiles?.length)return{x:globalX,y:globalY,weight:0,activeTiles:0};
  let sum=0,localX=0,localY=0,activeTiles=0;
  for(const tile of tiles){
    const radius=Math.hypot((u-tile.cx)/tile.rx,(v-tile.cy)/tile.ry);
    const weight=1-smoothstep(1.15,1.8,radius);
    if(weight<=1e-6)continue;
    const t=tile.transform;
    const x=t.sx*u+t.tx,y=t.sy*v+t.ty;
    sum+=weight;localX+=x*weight;localY+=y*weight;activeTiles++;
  }
  if(sum<=1e-6)return{x:globalX,y:globalY,weight:0,activeTiles:0};
  const amount=Math.min(1,sum),x=localX/sum,y=localY/sum;
  return{x:globalX*(1-amount)+x*amount,y:globalY*(1-amount)+y*amount,weight:amount,activeTiles};
}

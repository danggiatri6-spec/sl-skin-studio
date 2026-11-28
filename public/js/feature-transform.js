// Independent semantic feature tiles for the classic SL face UV inverse map.
// Tiles are geometric transforms, never cropped image patches. All pixels are still
// sampled once from the original photo through one continuous inverse map.
const TILE_GROUPS = [
  { key: 'browL', match: id => id.startsWith('browL'), minRx: 0.050, minRy: 0.022 },
  { key: 'browR', match: id => id.startsWith('browR'), minRx: 0.050, minRy: 0.022 },
  { key: 'eyeL', match: id => id.startsWith('eyeL'), minRx: 0.040, minRy: 0.022 },
  { key: 'eyeR', match: id => id.startsWith('eyeR'), minRx: 0.040, minRy: 0.022 },
  { key: 'nose', match: id => id.startsWith('nose'), minRx: 0.070, minRy: 0.060 },
  { key: 'mouth', match: id => id.startsWith('mouth'), minRx: 0.085, minRy: 0.045 }
];
export function fitFeatureSimilarity(points) {
  if (!Array.isArray(points) || points.length < 2) throw new Error('A feature tile needs at least two landmarks');
  let sw=0,mu=0,mv=0,mx=0,my=0;
  for (const p of points) { const w=Number.isFinite(p.w)&&p.w>0?p.w:1; sw+=w;mu+=w*p.u;mv+=w*p.v;mx+=w*p.x;my+=w*p.y; }
  if (!(sw>0)) throw new Error('Feature tile has no positive landmark weights');
  mu/=sw;mv/=sw;mx/=sw;my/=sw;
  let denom=0,numA=0,numB=0;
  for (const p of points) { const w=Number.isFinite(p.w)&&p.w>0?p.w:1;const du=p.u-mu,dv=p.v-mv,dx=p.x-mx,dy=p.y-my;denom+=w*(du*du+dv*dv);numA+=w*(du*dx+dv*dy);numB+=w*(du*dy-dv*dx); }
  if (!(denom>1e-12)) throw new Error('Feature tile landmarks are coincident');
  const a=numA/denom,b=numB/denom;
  return {a,b,tx:mx-(a*mu-b*mv),ty:my-(b*mu+a*mv),scale:Math.hypot(a,b),centerU:mu,centerV:mv};
}
function smoothstep(a,b,x) { const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t); }
export function buildFeatureTransforms(pairs) {
  if (!Array.isArray(pairs)) throw new Error('Feature landmark pairs are required');
  const tiles=[];
  for (const cfg of TILE_GROUPS) {
    const points=pairs.filter(p=>cfg.match(p.id));
    if(points.length<2) continue;
    const transform=fitFeatureSimilarity(points),us=points.map(p=>p.u),vs=points.map(p=>p.v);
    tiles.push({key:cfg.key,transform,cx:transform.centerU,cy:transform.centerV,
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
    const weight=1-smoothstep(0.82,1.55,radius);
    if(weight<=1e-6)continue;
    const t=tile.transform,x=t.a*u-t.b*v+t.tx,y=t.b*u+t.a*v+t.ty;
    sum+=weight;localX+=x*weight;localY+=y*weight;activeTiles++;
  }
  if(sum<=1e-6)return{x:globalX,y:globalY,weight:0,activeTiles:0};
  const amount=Math.min(1,sum),x=localX/sum,y=localY/sum;
  return{x:globalX*(1-amount)+x*amount,y:globalY*(1-amount)+y*amount,weight:amount,activeTiles};
}

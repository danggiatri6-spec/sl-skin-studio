// Extract geometric boundary loops from the official classic avatar head mesh.
// Vertices are welded by 3D position so UV seam duplicates do not become fake holes.
export function extractGeometricBoundaryLoops(mesh, epsilon = 1e-5) {
  const { positions, uvs, indices } = mesh;
  if (!positions || !uvs || !indices) throw new TypeError('Mesh positions, UVs and indices are required');
  const vertexCount = positions.length / 3;
  if (!Number.isInteger(vertexCount) || uvs.length !== vertexCount * 2) throw new Error('Invalid mesh attribute lengths');
  const quantize = n => Math.round(n / epsilon);
  const keyFor = i => [
    quantize(positions[i * 3]),
    quantize(positions[i * 3 + 1]),
    quantize(positions[i * 3 + 2])
  ].join(',');
  const nodeByKey = new Map();
  const nodes = [];
  const nodeFor = i => {
    const key = keyFor(i);
    let id = nodeByKey.get(key);
    if (id === undefined) {
      id = nodes.length;
      nodeByKey.set(key, id);
      nodes.push({ key, x: positions[i * 3], y: positions[i * 3 + 1], z: positions[i * 3 + 2], uv: [] });
    }
    const u = uvs[i * 2], v = uvs[i * 2 + 1];
    if (!nodes[id].uv.some(p => Math.abs(p.u - u) < 1e-7 && Math.abs(p.v - v) < 1e-7)) nodes[id].uv.push({ u, v });
    return id;
  };
  const edgeCounts = new Map();
  const edgeData = new Map();
  for (let f = 0; f < indices.length; f += 3) {
    const tri = [indices[f], indices[f + 1], indices[f + 2]];
    const ids = tri.map(nodeFor);
    for (let k = 0; k < 3; k++) {
      const a = ids[k], b = ids[(k + 1) % 3];
      if (a === b) continue;
      const key = a < b ? a + ':' + b : b + ':' + a;
      edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
      if (!edgeData.has(key)) edgeData.set(key, { a, b, sourceA: tri[k], sourceB: tri[(k + 1) % 3] });
    }
  }
  const boundary = [...edgeCounts].filter(([, count]) => count === 1).map(([key]) => edgeData.get(key));
  const adjacency = new Map();
  for (const e of boundary) {
    if (!adjacency.has(e.a)) adjacency.set(e.a, []);
    if (!adjacency.has(e.b)) adjacency.set(e.b, []);
    adjacency.get(e.a).push(e.b);
    adjacency.get(e.b).push(e.a);
  }
  const unseen = new Set(adjacency.keys());
  const components = [];
  while (unseen.size) {
    const start = unseen.values().next().value;
    const stack = [start], component = [];
    unseen.delete(start);
    while (stack.length) {
      const v = stack.pop();
      component.push(v);
      for (const n of adjacency.get(v) || []) if (unseen.delete(n)) stack.push(n);
    }
    const degrees = component.map(v => (adjacency.get(v) || []).length);
    const edgeSet = new Set();
    for (const v of component) for (const n of adjacency.get(v) || []) edgeSet.add(v < n ? v + ':' + n : n + ':' + v);
    const verts = component.map(id => nodes[id]);
    const allUv = verts.flatMap(v => v.uv);
    const bounds = (arr, key) => ({ min: Math.min(...arr.map(p => p[key])), max: Math.max(...arr.map(p => p[key])) });
    const xyz = key => ({ min: Math.min(...verts.map(p => p[key])), max: Math.max(...verts.map(p => p[key])) });
    let orderedLoop = null;
    if (degrees.every(d => d === 2)) {
      const start = component.reduce((best, id) => {
        const a = nodes[id].uv[0]?.u ?? Infinity;
        const b = nodes[best].uv[0]?.u ?? Infinity;
        return a < b ? id : best;
      }, component[0]);
      orderedLoop = [];
      let previous = -1, current = start;
      for (let step = 0; step < component.length; step++) {
        orderedLoop.push(current);
        const neighbors = adjacency.get(current) || [];
        const next = neighbors.find(id => id !== previous);
        if (next === undefined || (next === start && step !== component.length - 1)) {
          orderedLoop = null;
          break;
        }
        previous = current;
        current = next;
      }
      if (orderedLoop && current !== start) orderedLoop = null;
    }
    components.push({
      vertexCount: component.length,
      edgeCount: edgeSet.size,
      closed: degrees.every(d => d === 2),
      degreeHistogram: degrees.reduce((o, d) => (o[d] = (o[d] || 0) + 1, o), {}),
      centroid: ['x', 'y', 'z'].map(k => verts.reduce((s, p) => s + p[k], 0) / verts.length),
      bounds3d: { x: xyz('x'), y: xyz('y'), z: xyz('z') },
      uvBounds: allUv.length ? { u: bounds(allUv, 'u'), v: bounds(allUv, 'v') } : null,
      uvVariantCount: allUv.length,
      vertices: verts.map(v => ({ x: v.x, y: v.y, z: v.z, uv: v.uv })),
      orderedLoop: orderedLoop?.map(id => {
        const v = nodes[id];
        return { x: v.x, y: v.y, z: v.z, uv: v.uv };
      }) ?? null
    });
  }
  components.sort((a, b) => b.edgeCount - a.edgeCount);
  return { boundaryEdgeCount: boundary.length, componentCount: components.length, components };
}


// The two small, mirrored, upper-front boundary loops in the official classic
// head mesh are the eye apertures. LLM V is bottom-origin; Canvas V is top-origin.
export function extractClassicEyeApertures(mesh) {
  const { components } = extractGeometricBoundaryLoops(mesh);
  const candidates = components.filter(c =>
    c.closed && c.orderedLoop?.length >= 8 && c.orderedLoop.length <= 16 &&
    c.bounds3d.z.min > 1.74 &&
    c.uvBounds?.v.min > 0.7 &&
    c.uvBounds?.v.max < 0.85
  );
  if (candidates.length !== 2) {
    throw new Error('Expected exactly two official eye boundary loops; found ' + candidates.length);
  }
  candidates.sort((a, b) => a.uvBounds.u.min - b.uvBounds.u.min);
  const [left, right] = candidates;
  const eps = 0.002;
  if (Math.abs(left.uvBounds.u.min + right.uvBounds.u.max - 1) > eps ||
      Math.abs(left.uvBounds.u.max + right.uvBounds.u.min - 1) > eps ||
      Math.abs(left.uvBounds.v.min - right.uvBounds.v.min) > eps ||
      Math.abs(left.uvBounds.v.max - right.uvBounds.v.max) > eps) {
    throw new Error('Official eye boundary loops are not mirrored in UV space');
  }
  const convert = c => c.orderedLoop.map(p => {
    if (p.uv.length !== 1) throw new Error('Eye boundary contains ambiguous UV seam vertices');
    return { u: p.uv[0].u, v: 1 - p.uv[0].v };
  });
  return { left: convert(left), right: convert(right), source: 'official-avatar_head.llm' };
}


// Exact six-handle eye-region inverse mapping.
// dstEye6 uses normalized Canvas UV (u, top-origin v); srcEye6 uses source-photo pixels.
// Both arrays share the same contour order. The polygon interior is the eye aperture.
function polygonCenter(points) {
  return points.reduce((c,p)=>({x:c.x+p.x/points.length,y:c.y+p.y/points.length}),{x:0,y:0});
}
function rayPolygonHit(origin,direction,polygon) {
  let best=null;
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length],sx=b.x-a.x,sy=b.y-a.y;
    const denom=direction.x*sy-direction.y*sx;
    if(Math.abs(denom)<1e-10)continue;
    const qx=a.x-origin.x,qy=a.y-origin.y;
    const t=(qx*sy-qy*sx)/denom,alpha=(qx*direction.y-qy*direction.x)/denom;
    if(t>=0&&alpha>=-1e-7&&alpha<=1+1e-7&&(!best||t<best.distance))
      best={edgeIndex:i,alpha:Math.max(0,Math.min(1,alpha)),distance:t};
  }
  return best;
}
export function mapEyePointExact(uvPt,srcEye6,dstEye6,globalWarpFn,outerRadius=2.2) {
  if(!uvPt||!Array.isArray(srcEye6)||!Array.isArray(dstEye6)||srcEye6.length!==6||
     dstEye6.length!==6||typeof globalWarpFn!=='function')return globalWarpFn?.(uvPt)??null;
  const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
  if(!valid(uvPt)||!srcEye6.every(valid)||!dstEye6.every(valid))return globalWarpFn(uvPt);
  const dc=polygonCenter(dstEye6),sc=polygonCenter(srcEye6);
  const dx=uvPt.x-dc.x,dy=uvPt.y-dc.y,dist=Math.hypot(dx,dy);
  if(dist<1e-9)return null;
  const hit=rayPolygonHit(dc,{x:dx/dist,y:dy/dist},dstEye6);
  if(!hit||hit.distance<1e-9)return globalWarpFn(uvPt);
  const ratio=dist/hit.distance;
  // Never use source eye-white/iris pixels as facial skin.
  if(ratio<1-1e-5)return null;
  const a=srcEye6[hit.edgeIndex],b=srcEye6[(hit.edgeIndex+1)%6];
  const edge={x:a.x+(b.x-a.x)*hit.alpha,y:a.y+(b.y-a.y)*hit.alpha};
  if(ratio<=1+1e-5)return {...edge,radialRatio:ratio,mode:'hard-boundary'};
  const local={x:sc.x+(edge.x-sc.x)*ratio,y:sc.y+(edge.y-sc.y)*ratio};
  const t=Math.max(0,Math.min(1,(ratio-1)/(outerRadius-1))),blend=t*t*(3-2*t);
  const global=globalWarpFn(uvPt);
  if(!valid(global))return {...local,radialRatio:ratio,mode:'local'};
  return {x:local.x*(1-blend)+global.x*blend,y:local.y*(1-blend)+global.y*blend,
          radialRatio:ratio,mode:'feathered'};
}

// Classic Second Life avatar eye apertures extracted from the official
// avatar_head.llm boundary loops. Coordinates are Canvas UV (V is flipped from LLM).
// The left contour is mirrored to guarantee exact bilateral symmetry.
export const CLASSIC_LEFT_EYE_UV = Object.freeze([
  Object.freeze({ u: 0.340000004, v: 0.225000024 }),
  Object.freeze({ u: 0.344999999, v: 0.226999998 }),
  Object.freeze({ u: 0.361999989, v: 0.227999985 }),
  Object.freeze({ u: 0.384999990, v: 0.226000011 }),
  Object.freeze({ u: 0.409000009, v: 0.222999990 }),
  Object.freeze({ u: 0.407000005, v: 0.218999982 }),
  Object.freeze({ u: 0.386000008, v: 0.221000016 }),
  Object.freeze({ u: 0.358999997, v: 0.221000016 }),
  Object.freeze({ u: 0.342999995, v: 0.222000003 })
]);

const ANCHORS = Object.freeze([
  [0, 'eyeLO'], [2, 'eyeLB'], [4, 'eyeLI'],
  [5, 'eyeLT1'], [6, 'eyeLT'], [7, 'eyeLT2']
]);

function chaikinClosed(points, iterations) {
  let out = points.map(p => ({ x: p.x, y: p.y }));
  for (let pass = 0; pass < iterations; pass++) {
    const next = [];
    for (let i = 0; i < out.length; i++) {
      const a = out[i], b = out[(i + 1) % out.length];
      next.push(
        { x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 },
        { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 }
      );
    }
    out = next;
  }
  return out;
}

function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

function interpolateAnchorDeltas(uvPts) {
  const deltas = ANCHORS.map(([index, id]) => {
    const p = uvPts?.[id];
    const base = CLASSIC_LEFT_EYE_UV[index];
    return { index, dx: p && Number.isFinite(p.u) ? p.u - base.u : 0,
      dy: p && Number.isFinite(p.v) ? p.v - base.v : 0 };
  });
  return CLASSIC_LEFT_EYE_UV.map((_, index) => {
    const exact = deltas.find(d => d.index === index);
    if (exact) return { dx: exact.dx, dy: exact.dy };
    let prev = deltas[deltas.length - 1], next = deltas[0];
    for (let i = 0; i < deltas.length; i++) {
      if (deltas[i].index < index) prev = deltas[i];
      if (deltas[i].index > index) { next = deltas[i]; break; }
    }
    const span = (next.index - prev.index + CLASSIC_LEFT_EYE_UV.length) % CLASSIC_LEFT_EYE_UV.length;
    const offset = (index - prev.index + CLASSIC_LEFT_EYE_UV.length) % CLASSIC_LEFT_EYE_UV.length;
    const t = span ? offset / span : 0;
    return { dx: prev.dx * (1 - t) + next.dx * t, dy: prev.dy * (1 - t) + next.dy * t };
  });
}

export function getClassicEyeAperturePolygons(textureSize = 1024, uvPts = null, iterations = 2) {
  if (!Number.isInteger(textureSize) || textureSize < 16) throw new RangeError('Invalid texture size');
  if (!Number.isInteger(iterations) || iterations < 0 || iterations > 4) throw new RangeError('Invalid smoothing iterations');
  const deltas = interpolateAnchorDeltas(uvPts);
  const leftRaw = CLASSIC_LEFT_EYE_UV.map((p, i) => ({
    x: (p.u + deltas[i].dx) * textureSize,
    y: (p.v + deltas[i].dy) * textureSize
  }));
  const anchors = ANCHORS.map(([i]) => leftRaw[i]);
  const bounds = {
    minX: Math.min(...anchors.map(p => p.x)), maxX: Math.max(...anchors.map(p => p.x)),
    minY: Math.min(...anchors.map(p => p.y)), maxY: Math.max(...anchors.map(p => p.y))
  };
  // Clamp contour samples to the anchor envelope: no interpolation can enlarge the eye.
  const bounded = leftRaw.map(p => ({
    x: Math.max(bounds.minX, Math.min(bounds.maxX, p.x)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, p.y))
  }));
  const left = chaikinClosed(bounded, iterations);
  const right = left.map(p => ({ x: textureSize - p.x, y: p.y })).reverse();
  return { left, right, bounds, source: 'official-avatar_head.llm', rawVertexCount: 9,
    rawArea: Math.abs(signedArea(bounded)), smoothArea: Math.abs(signedArea(left)) };
}

export function drawClassicEyeAperturePath(ctx, textureSize = 1024, uvPts = null, iterations = 2) {
  const polygons = getClassicEyeAperturePolygons(textureSize, uvPts, iterations);
  ctx.beginPath();
  for (const points of [polygons.left, polygons.right]) {
    if (!points.length) continue;
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
  }
  return polygons;
}

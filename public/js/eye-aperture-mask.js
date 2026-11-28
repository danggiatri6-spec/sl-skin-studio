// Exact eye-aperture UV contours extracted independently from the official
// Second Life avatar_head.llm mesh. Values below are Canvas UV (V is flipped).
// Do not mirror one eye onto the other: the official right contour is not an
// exact UV-space mirror of the left contour.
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

export const CLASSIC_RIGHT_EYE_UV = Object.freeze([
  Object.freeze({ u: 0.591000021, v: 0.222999990 }),
  Object.freeze({ u: 0.592000008, v: 0.218999982 }),
  Object.freeze({ u: 0.612999976, v: 0.221000016 }),
  Object.freeze({ u: 0.640999973, v: 0.221000016 }),
  Object.freeze({ u: 0.657000005, v: 0.222000003 }),
  Object.freeze({ u: 0.660000026, v: 0.225000024 }),
  Object.freeze({ u: 0.654999971, v: 0.226999998 }),
  Object.freeze({ u: 0.638000011, v: 0.227999985 }),
  Object.freeze({ u: 0.614000022, v: 0.226000011 })
]);

function catmullRomClosed(points, samplesPerSegment = 4) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < samplesPerSegment; j++) {
      const t = j / samplesPerSegment, t2 = t * t, t3 = t2 * t;
      const sample = key => 0.5 * (
        2 * p1[key] +
        (-p0[key] + p2[key]) * t +
        (2*p0[key] - 5*p1[key] + 4*p2[key] - p3[key]) * t2 +
        (-p0[key] + 3*p1[key] - 3*p2[key] + p3[key]) * t3
      );
      out.push({ u: sample('u'), v: sample('v') });
    }
  }
  return out;
}

function toPixels(points, textureSize, samplesPerSegment) {
  const raw = points.map(p => ({ x: p.u * textureSize, y: p.v * textureSize }));
  const smooth = catmullRomClosed(points, samplesPerSegment).map(p => ({
    x: p.u * textureSize, y: p.v * textureSize
  }));
  const bounds = {
    minX: Math.min(...raw.map(p => p.x)), maxX: Math.max(...raw.map(p => p.x)),
    minY: Math.min(...raw.map(p => p.y)), maxY: Math.max(...raw.map(p => p.y))
  };
  // A closed Catmull-Rom spline passes through every official mesh vertex.
  // Clamp only numerical/curvature overshoot to the official vertex envelope.
  const bounded = smooth.map(p => ({
    x: Math.max(bounds.minX, Math.min(bounds.maxX, p.x)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, p.y))
  }));
  return { raw, smooth: bounded, bounds };
}

function signedArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum * 0.5);
}

export function getClassicEyeAperturePolygons(textureSize = 1024, uvPts = null, smoothness = 2) {
  if (!Number.isInteger(textureSize) || textureSize < 16) throw new RangeError('Invalid texture size');
  if (!Number.isInteger(smoothness) || smoothness < 1 || smoothness > 6) throw new RangeError('Invalid smoothing level');
  const samplesPerSegment = smoothness * 2;
  // The six editable UV handles per eye define the aperture directly. This makes
  // the black fill follow the exact points the user placed on the base texture.
  // Trace both eyelids independently: outer corner -> upper arc -> inner corner
  // -> lower arc -> outer corner. A single lower-lid point creates a triangular aperture.
  const leftContour = uvPts ? [
    uvPts.eyeLO, uvPts.eyeLT2, uvPts.eyeLT, uvPts.eyeLT1,
    uvPts.eyeLInnerUpper, uvPts.eyeLI, uvPts.eyeLInnerLower,
    uvPts.eyeLL2, uvPts.eyeLB, uvPts.eyeLL1
  ].filter(Boolean) : CLASSIC_LEFT_EYE_UV;
  const rightContour = uvPts ? [
    uvPts.eyeRI, uvPts.eyeRInnerLower, uvPts.eyeRLI, uvPts.eyeRB,
    uvPts.eyeRLO, uvPts.eyeRO, uvPts.eyeRT2, uvPts.eyeRT,
    uvPts.eyeRT1, uvPts.eyeRInnerUpper
  ].filter(Boolean) : CLASSIC_RIGHT_EYE_UV;
  if (leftContour.length < 4 || rightContour.length < 4) {
    throw new Error('Eye aperture requires at least four UV control points per eye');
  }
  const left = toPixels(leftContour, textureSize, samplesPerSegment);
  const right = toPixels(rightContour, textureSize, samplesPerSegment);
  return {
    left: left.smooth, right: right.smooth,
    leftRaw: left.raw, rightRaw: right.raw,
    leftBounds: left.bounds, rightBounds: right.bounds,
    bounds: left.bounds,
    source: 'official-avatar_head.llm',
    rawVertexCount: left.raw.length,
    leftRawArea: signedArea(left.raw), rightRawArea: signedArea(right.raw),
    leftSmoothArea: signedArea(left.smooth), rightSmoothArea: signedArea(right.smooth)
  };
}

export function drawClassicEyeAperturePath(ctx, textureSize = 1024, uvPts = null, smoothness = 2) {
  const polygons = getClassicEyeAperturePolygons(textureSize, uvPts, smoothness);
  ctx.beginPath();
  for (const points of [polygons.left, polygons.right]) {
    if (!points.length) continue;
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
  }
  return polygons;
}

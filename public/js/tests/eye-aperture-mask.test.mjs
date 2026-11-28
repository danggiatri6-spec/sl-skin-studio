import assert from 'node:assert/strict';
import { getClassicEyeAperturePolygons, CLASSIC_LEFT_EYE_UV } from '../eye-aperture-mask.js';

const result = getClassicEyeAperturePolygons(1024);
assert.equal(CLASSIC_LEFT_EYE_UV.length, 9);
assert.equal(result.left.length, 36, 'Two Chaikin passes should produce 36 smooth contour samples');
assert.equal(result.right.length, 36);
assert.ok(result.smoothArea < result.rawArea, 'Smoothing must not enlarge the official aperture');
for (const p of result.left) {
  assert.ok(p.x >= result.bounds.minX - 1e-6 && p.x <= result.bounds.maxX + 1e-6);
  assert.ok(p.y >= result.bounds.minY - 1e-6 && p.y <= result.bounds.maxY + 1e-6);
}
for (let i = 0; i < result.left.length; i++) {
  const a = result.left[i], b = result.right[result.right.length - 1 - i];
  assert.ok(Math.abs(a.x + b.x - 1024) < 1e-6, 'Right eye must mirror left eye around U=0.5');
  assert.ok(Math.abs(a.y - b.y) < 1e-6, 'Eye heights must match exactly');
}
const dynamic = getClassicEyeAperturePolygons(1024, {
  eyeLO: { u: 0.341, v: 0.225 },
  eyeLB: { u: 0.363, v: 0.228 },
  eyeLI: { u: 0.410, v: 0.223 },
  eyeLT1: { u: 0.408, v: 0.219 },
  eyeLT: { u: 0.387, v: 0.221 },
  eyeLT2: { u: 0.360, v: 0.221 }
});
assert.ok(dynamic.left[0].x > result.left[0].x, 'UV landmark edits should deform the official aperture');
console.log(JSON.stringify({
  rawAreaPx: result.rawArea,
  smoothedAreaPx: result.smoothArea,
  areaReductionPercent: (1 - result.smoothArea / result.rawArea) * 100,
  leftBoundsPx: result.bounds,
  verticesAfterSmoothing: result.left.length,
  exactMirror: true
}, null, 2));

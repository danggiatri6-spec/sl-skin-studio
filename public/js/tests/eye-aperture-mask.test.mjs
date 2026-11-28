import assert from 'node:assert/strict';
import {
  getClassicEyeAperturePolygons,
  CLASSIC_LEFT_EYE_UV,
  CLASSIC_RIGHT_EYE_UV
} from '../eye-aperture-mask.js';

const result = getClassicEyeAperturePolygons(1024);
assert.equal(CLASSIC_LEFT_EYE_UV.length, 9);
assert.equal(CLASSIC_RIGHT_EYE_UV.length, 9);
assert.equal(result.left.length, 36, 'Two samples per Catmull-Rom segment at smoothness 2');
assert.equal(result.right.length, 36);
assert.equal(result.leftRaw.length, 9);
assert.equal(result.rightRaw.length, 9);

// Every official LLM vertex must be retained exactly as a spline sample.
for (let i = 0; i < 9; i++) {
  assert.ok(Math.abs(result.left[i * 4].x - result.leftRaw[i].x) < 1e-8);
  assert.ok(Math.abs(result.left[i * 4].y - result.leftRaw[i].y) < 1e-8);
  assert.ok(Math.abs(result.right[i * 4].x - result.rightRaw[i].x) < 1e-8);
  assert.ok(Math.abs(result.right[i * 4].y - result.rightRaw[i].y) < 1e-8);
}
for (const [curve, bounds] of [[result.left, result.leftBounds], [result.right, result.rightBounds]]) {
  for (const p of curve) {
    assert.ok(p.x >= bounds.minX - 1e-7 && p.x <= bounds.maxX + 1e-7);
    assert.ok(p.y >= bounds.minY - 1e-7 && p.y <= bounds.maxY + 1e-7);
  }
}
// Official left and right contours are independently sourced and must NOT be
// overwritten by an assumed exact mirror.
assert.ok(Math.abs(CLASSIC_RIGHT_EYE_UV[0].v - CLASSIC_LEFT_EYE_UV[0].v) > 1e-4);
assert.ok(Math.abs(CLASSIC_RIGHT_EYE_UV[1].u - (1 - CLASSIC_LEFT_EYE_UV[5].u)) > 1e-4);
assert.ok(Math.abs(result.leftRawArea - result.rightRawArea) > 1e-4,
  'Actual official eye contours should retain their measured asymmetry');
console.log(JSON.stringify({
  source: result.source,
  leftRawBounds: result.leftBounds,
  rightRawBounds: result.rightBounds,
  leftRawArea: result.leftRawArea,
  rightRawArea: result.rightRawArea,
  samplesPerEye: result.left.length,
  preservesAllOfficialVertices: true,
  independentlyExtractedEyes: true
}, null, 2));

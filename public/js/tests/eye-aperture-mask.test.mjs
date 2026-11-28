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

const editedUvPts = {
  eyeLO:{u:.340,v:.225}, eyeLT2:{u:.359,v:.221}, eyeLT:{u:.386,v:.221},
  eyeLT1:{u:.407,v:.219}, eyeLInnerUpper:{u:.408,v:.221}, eyeLI:{u:.409,v:.223},
  eyeLInnerLower:{u:.397,v:.2245}, eyeLL2:{u:.385,v:.226},
  eyeLB:{u:.362,v:.228}, eyeLL1:{u:.345,v:.227},
  eyeRI:{u:.591,v:.223}, eyeRInnerLower:{u:.6025,v:.2245}, eyeRLI:{u:.614,v:.226},
  eyeRB:{u:.638,v:.228}, eyeRLO:{u:.655,v:.227}, eyeRO:{u:.660,v:.225},
  eyeRT2:{u:.641,v:.221}, eyeRT:{u:.613,v:.221}, eyeRT1:{u:.592,v:.219},
  eyeRInnerUpper:{u:.5915,v:.221}
};
const edited = getClassicEyeAperturePolygons(1024, editedUvPts);
assert.equal(edited.leftRaw.length, 10, 'Left aperture must include upper/lower inner-canthus anchors');
assert.equal(edited.rightRaw.length, 10, 'Right aperture must include upper/lower inner-canthus anchors');
assert.equal(edited.left.length, 40);
assert.equal(edited.right.length, 40);
assert.deepEqual(edited.leftRaw.map(p => [p.x,p.y]), [
  editedUvPts.eyeLO, editedUvPts.eyeLT2, editedUvPts.eyeLT, editedUvPts.eyeLT1,
  editedUvPts.eyeLInnerUpper, editedUvPts.eyeLI, editedUvPts.eyeLInnerLower,
  editedUvPts.eyeLL2, editedUvPts.eyeLB, editedUvPts.eyeLL1
].map(p => [p.u*1024,p.v*1024]));
assert.deepEqual(edited.rightRaw.map(p => [p.x,p.y]), [
  editedUvPts.eyeRI, editedUvPts.eyeRInnerLower, editedUvPts.eyeRLI, editedUvPts.eyeRB,
  editedUvPts.eyeRLO, editedUvPts.eyeRO, editedUvPts.eyeRT2, editedUvPts.eyeRT,
  editedUvPts.eyeRT1, editedUvPts.eyeRInnerUpper
].map(p => [p.u*1024,p.v*1024]));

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

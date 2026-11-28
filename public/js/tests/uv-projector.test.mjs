import assert from 'node:assert/strict';
import { bakeProjectedView } from '../uv-projector.js';

// One UV triangle samples a 4x4 camera image into a 4x4 target without changing UVs.
const width = 4, height = 4;
const source = new Uint8ClampedArray(width * height * 4);
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
  const p = (y * width + x) * 4;
  source[p] = x * 40; source[p + 1] = y * 40; source[p + 2] = 120; source[p + 3] = 255;
}
const result = bakeProjectedView({
  sourcePixels: source, sourceWidth: width, sourceHeight: height,
  uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
  projected: new Float32Array([0, 3, 2, 3, 3, 2, 0, 0, 2]),
  indices: new Uint16Array([0, 1, 2]), outputSize: 4
});
assert.ok(result.written >= 5, 'triangle should cover UV texels');
assert.equal(result.pixels.length, 4 * 4 * 4);
assert.ok(result.coverage.some(Boolean));

// Perspective-correct interpolation must use reciprocal depth for points inside
// a triangle; linear depth interpolation would incorrectly return 2.5 here.
const perspective = bakeProjectedView({
  sourcePixels: new Uint8ClampedArray(8 * 8 * 4).fill(255),
  sourceWidth: 8, sourceHeight: 8,
  uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
  projected: new Float32Array([2, 4, 1, 6, 4, 2, 2, 0, 4]),
  indices: new Uint16Array([0, 1, 2]), outputSize: 4,
  perspectiveCorrect: true
});
const perspectiveDepth = perspective.uvDepth[2 * 4 + 1];
assert.ok(Math.abs(perspectiveDepth - (1 / (0.25 + 0.375 / 2 + 0.375 / 4))) < 1e-5,
  'perspective depth must be reciprocal-depth interpolated');

// Camera depth rejects a surface hidden behind a nearer object.
const depth = new Float32Array(16).fill(1);
const hidden = bakeProjectedView({
  sourcePixels: source, sourceWidth: 4, sourceHeight: 4,
  uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
  projected: new Float32Array([0, 3, 2, 3, 3, 2, 0, 0, 2]),
  indices: new Uint16Array([0, 1, 2]), outputSize: 4,
  cameraDepth: depth, depthTolerance: 0.001
});
assert.equal(hidden.written, 0);
assert.ok(hidden.rejectedOcclusion > 0);
assert.throws(() => bakeProjectedView({}), /dimensions/);
console.log('UV projection bake tests passed');

import { featherProjectedAlpha } from '../uv-projector.js';

// A hard projected edge becomes a soft UV-space alpha ramp; RGB is padded locally,
// while a protected eye aperture remains completely transparent.
{
  const size = 12, count = size * size;
  const pixels = new Uint8ClampedArray(count * 4);
  const coverage = new Uint8Array(count);
  const alpha = new Float32Array(count);
  for (let y = 4; y <= 7; y++) for (let x = 4; x <= 7; x++) {
    const p = y * size + x, o = p * 4;
    coverage[p] = 1; alpha[p] = 1;
    pixels[o] = 210; pixels[o + 1] = 130; pixels[o + 2] = 100; pixels[o + 3] = 255;
  }
  const blocked = new Uint8Array(count);
  blocked[5 * size + 8] = 1;
  const result = featherProjectedAlpha({pixels,coverage,alpha,outputSize:size,radius:1.2,blockedMask:blocked});
  assert.ok(result.alpha[4 * size + 3] > 0.05 && result.alpha[4 * size + 3] < 0.95,
    'outside edge must receive a gradual alpha transition');
  assert.equal(result.alpha[5 * size + 8], 0, 'protected eye aperture must remain clear');
  assert.equal(result.pixels[(4 * size + 3) * 4], 210,
    'feather band must use nearby edge color rather than black');
  assert.equal(result.coverage[4 * size + 3], 1, 'feather band must have valid padded color');
}
console.log('UV-space alpha feathering tests passed');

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

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseLindenBinaryMeshData } from '../llm-parser.js';

const files = process.argv.slice(2);
assert.equal(files.length, 3, 'Pass head, upper-body and lower-body LLM paths');

for (const path of files) {
  const bytes = await readFile(path);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const mesh = parseLindenBinaryMeshData(buffer);

  assert.ok(mesh.vertexCount > 1000, path + ': implausibly small vertex count');
  assert.ok(mesh.faceCount > 1000, path + ': implausibly small face count');
  assert.equal(mesh.indices.length, mesh.faceCount * 3, path + ': triangle index count mismatch');
  assert.equal(mesh.bytesRead, mesh.byteLength, path + ': parser did not consume the complete official file');

  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let i = 0; i < mesh.uvs.length; i += 2) {
    const u = mesh.uvs[i], v = mesh.uvs[i + 1];
    assert.ok(Number.isFinite(u) && Number.isFinite(v), path + ': non-finite UV');
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  assert.ok(minU >= -0.001 && minV >= -0.001 && maxU <= 1.001 && maxV <= 1.001,
    path + ': UV coordinates outside normalized 0..1 range');

  console.log(JSON.stringify({
    file: path,
    bytes: bytes.length,
    vertices: mesh.vertexCount,
    triangles: mesh.faceCount,
    morphTargets: mesh.morphTargets.length,
    joints: mesh.jointNames.length,
    uvBounds: { minU, maxU, minV, maxV }
  }));
}

console.log('Official Linden classic avatar LLM validation passed');

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseLindenBinaryMeshData } from '../llm-parser.js';
import { extractGeometricBoundaryLoops, extractClassicEyeApertures } from '../eye-topology.js';

const path = process.argv[2];
assert.ok(path, 'Pass official avatar_head.llm path');
const bytes = await readFile(path);
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const mesh = parseLindenBinaryMeshData(buffer);
const result = extractGeometricBoundaryLoops(mesh);
assert.ok(result.boundaryEdgeCount > 0, 'Head mesh has no geometric boundary edges');
assert.ok(result.componentCount > 0, 'Head mesh has no boundary components');
const eyes = extractClassicEyeApertures(mesh);
assert.equal(eyes.left.length, 9, 'Expected nine vertices on the official left eye boundary');
assert.equal(eyes.right.length, 9, 'Expected nine vertices on the official right eye boundary');
assert.ok(eyes.left.every(p => p.v >= 0 && p.v <= 1) && eyes.right.every(p => p.v >= 0 && p.v <= 1));
console.log(JSON.stringify({
  eyes,
  vertices: mesh.vertexCount,
  triangles: mesh.faceCount,
  boundaryEdgeCount: result.boundaryEdgeCount,
  componentCount: result.componentCount,
  components: result.components
}, null, 2));

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseLindenBinaryMeshData } from '../llm-parser.js';
import { extractGeometricBoundaryLoops } from '../eye-topology.js';

const path = process.argv[2];
assert.ok(path, 'Pass official avatar_head.llm path');
const bytes = await readFile(path);
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const mesh = parseLindenBinaryMeshData(buffer);
const result = extractGeometricBoundaryLoops(mesh);
assert.ok(result.boundaryEdgeCount > 0, 'Head mesh has no geometric boundary edges');
assert.ok(result.componentCount > 0, 'Head mesh has no boundary components');
console.log(JSON.stringify({
  vertices: mesh.vertexCount,
  triangles: mesh.faceCount,
  boundaryEdgeCount: result.boundaryEdgeCount,
  componentCount: result.componentCount,
  components: result.components
}, null, 2));

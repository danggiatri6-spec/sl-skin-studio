import assert from 'node:assert/strict';
import { parseLindenMesh, bindUvLandmarks } from '../sl-avatar-mesh.js';

// Build a minimal binary mesh fixture following LLPolyMeshSharedData::loadMesh().
function fixture() {
  const vertexCount = 3, faceCount = 1;
  const headerBytes = 128, fixedBytes = 2 + 12 + 12 + 1 + 12 + 2;
  const vertexBytes = vertexCount * (3 + 3 + 3 + 2) * 4;
  const total = headerBytes + fixedBytes + vertexBytes + 2 + faceCount * 6;
  const buffer = new ArrayBuffer(total), bytes = new Uint8Array(buffer);
  const header = new TextEncoder().encode('Linden Binary Mesh 1.0');
  bytes.set(header, 0);
  const view = new DataView(buffer); let o = 24;
  const u8 = v => view.setUint8(o++, v);
  const u16 = v => { view.setUint16(o, v, true); o += 2; };
  const f = v => { view.setFloat32(o, v, true); o += 4; };
  u8(0); u8(0); // no weights, no detail UV
  [0,0,0, 0,0,0].forEach(f); u8(0); [1,1,1].forEach(f); u16(vertexCount);
  // positions
  [0,0,0, 1,0,0, 0,1,0].forEach(f);
  // normals
  [0,0,1, 0,0,1, 0,0,1].forEach(f);
  // binormals
  [1,0,0, 1,0,0, 1,0,0].forEach(f);
  // UVs
  [0,0, 1,0, 0,1].forEach(f);
  u16(faceCount); [0,1,2].forEach(u16);
  return buffer;
}

const mesh = parseLindenMesh(fixture());
assert.equal(mesh.vertexCount, 3);
assert.equal(mesh.triangleCount, 1);
assert.deepEqual([...mesh.indices], [0,1,2]);
assert.deepEqual([...mesh.uvs], [0,0,1,0,0,1]);

const bound = bindUvLandmarks(mesh, {
  center: { u: 0.25, v: 0.25 },
  outside: { u: 0.9, v: 0.9 }
});
assert.equal(bound.center.found, true);
assert.ok(Math.abs(bound.center.position[0] - 0.25) < 1e-6);
assert.ok(Math.abs(bound.center.position[1] - 0.25) < 1e-6);
assert.equal(bound.outside.found, false);
assert.throws(() => parseLindenMesh(new ArrayBuffer(8)), /too small/);
const broken = fixture(); new Uint8Array(broken)[0] = 0;
assert.throws(() => parseLindenMesh(broken), /header/);
console.log('SL native avatar mesh parser and UV landmark binding tests passed');

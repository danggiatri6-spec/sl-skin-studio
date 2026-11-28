import assert from 'node:assert/strict';
import { parseLindenBinaryMeshData } from '../llm-parser.js';

function makeFixture({ withWeights = false, withMorph = false, withRemaps = false } = {}) {
  const chunks = [];
  const pushBytes = bytes => chunks.push(Buffer.from(bytes));
  const u8 = v => { const b = Buffer.alloc(1); b.writeUInt8(v); pushBytes(b); };
  const u16 = v => { const b = Buffer.alloc(2); b.writeUInt16LE(v); pushBytes(b); };
  const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v); pushBytes(b); };
  const i32 = v => { const b = Buffer.alloc(4); b.writeInt32LE(v); pushBytes(b); };
  const f32 = v => { const b = Buffer.alloc(4); b.writeFloatLE(v); pushBytes(b); };
  const fixed = (s, n = 64) => { const b = Buffer.alloc(n); b.write(s, 'ascii'); pushBytes(b); };
  fixed('Linden Binary Mesh 1.0', 24);
  u8(withWeights ? 1 : 0); u8(0);
  for (const v of [0,0,0, 0,0,0]) f32(v);
  u8(0);
  for (const v of [1,1,1]) f32(v);
  u16(3);
  for (const v of [0,0,0, 1,0,0, 0,1,0]) f32(v); // positions
  for (const v of [0,0,1, 0,0,1, 0,0,1]) f32(v); // normals
  for (const v of [1,0,0, 1,0,0, 1,0,0]) f32(v); // binormals
  for (const v of [0,0, 1,0, 0,1]) f32(v); // UVs
  if (withWeights) {
    for (const v of [1,1,1]) f32(v);
  }
  u16(1); u16(0); u16(1); u16(2);
  if (withWeights) { u16(1); fixed('mPelvis'); }
  if (withMorph) {
    fixed('Wide_Nose'); i32(1); u32(1);
    for (const v of [0.1,0.2,0.3, 0,0,1, 1,0,0, 0.4,0.5]) f32(v);
  }
  fixed('End Morphs');
  if (withRemaps) { i32(1); i32(0); i32(2); }
  const all = Buffer.concat(chunks);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength);
}

const base = parseLindenBinaryMeshData(makeFixture());
assert.equal(base.vertexCount, 3);
assert.equal(base.faceCount, 1);
assert.equal(base.morphTargets.length, 0);
assert.equal(base.bytesRead, base.byteLength);

const weighted = parseLindenBinaryMeshData(makeFixture({ withWeights: true, withMorph: true, withRemaps: true }));
assert.deepEqual(weighted.jointNames, ['mPelvis']);
assert.equal(weighted.morphTargets.length, 1);
assert.equal(weighted.morphTargets[0].name, 'Wide_Nose');
assert.deepEqual(weighted.remaps, [[0, 2]]);
assert.deepEqual([...weighted.morphTargets[0].vertexIndices], [1]);
assert.deepEqual([...weighted.morphTargets[0].coords].map(v => Number(v.toFixed(5))), [0.1,0.2,0.3]);
assert.equal(weighted.bytesRead, weighted.byteLength);

console.log('LLM parser fixtures passed');

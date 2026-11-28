// Linden Binary Mesh 1.0 parser.
// Mirrors the base-mesh, skin-joint and sparse morph payload layout used by
// LLPolyMeshSharedData::loadMesh and LLPolyMorphData::loadBinary.
export function parseLindenBinaryMeshData(buffer) {
  if (!(buffer instanceof ArrayBuffer)) throw new TypeError('LLM input must be an ArrayBuffer');
  const view = new DataView(buffer);
  let offset = 0;
  const ensure = (n, label = 'LLM data') => {
    if (!Number.isSafeInteger(n) || n < 0 || offset + n > view.byteLength) {
      throw new Error('LLM truncated while reading ' + label + ' at byte ' + offset);
    }
  };
  const u8 = () => { ensure(1); return view.getUint8(offset++); };
  const u16 = () => { ensure(2); const v = view.getUint16(offset, true); offset += 2; return v; };
  const u32 = () => { ensure(4); const v = view.getUint32(offset, true); offset += 4; return v; };
  const i32 = () => { ensure(4); const v = view.getInt32(offset, true); offset += 4; return v; };
  const f32 = () => { ensure(4); const v = view.getFloat32(offset, true); offset += 4; if (!Number.isFinite(v)) throw new Error('LLM contains a non-finite float'); return v; };
  const readFixedString = (length) => {
    ensure(length, 'fixed string');
    const bytes = new Uint8Array(buffer, offset, length);
    offset += length;
    let end = bytes.indexOf(0);
    if (end < 0) end = bytes.length;
    return new TextDecoder('ascii').decode(bytes.subarray(0, end)).trim();
  };
  const readFloatArray = (count, label) => {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) out[i] = f32();
    return out;
  };
  const readVec3Array = (count, label) => readFloatArray(count * 3, label);

  ensure(24, 'header');
  const header = new TextDecoder('ascii').decode(new Uint8Array(buffer, 0, 24)).replace(/\0+$/g, '');
  if (!header.startsWith('Linden Binary Mesh 1.0')) throw new Error('不是 Linden Binary Mesh 1.0 文件');
  offset = 24;

  const hasWeights = u8() > 0;
  const hasDetailTexCoords = u8() > 0;
  const position = [f32(), f32(), f32()];
  const rotation = [f32(), f32(), f32()];
  const rotationOrder = u8();
  const scale = [f32(), f32(), f32()];
  const vertexCount = u16();
  if (!vertexCount) throw new Error('LLM vertex count is zero');

  const positions = readVec3Array(vertexCount, 'base positions');
  const normals = readVec3Array(vertexCount, 'base normals');
  const binormals = readVec3Array(vertexCount, 'base binormals');
  const uvs = readFloatArray(vertexCount * 2, 'base UVs');
  if (hasDetailTexCoords) readFloatArray(vertexCount * 2, 'detail UVs');
  if (hasWeights) readFloatArray(vertexCount, 'skin weights');

  const faceCount = u16();
  if (!faceCount) throw new Error('LLM face count is zero');
  const indices = new Uint16Array(faceCount * 3);
  for (let i = 0; i < indices.length; i++) {
    indices[i] = u16();
    if (indices[i] >= vertexCount) throw new Error('LLM triangle index exceeds vertex count');
  }

  const jointNames = [];
  if (hasWeights) {
    const jointCount = u16();
    if (jointCount > 256) throw new Error('LLM skin joint count is implausible');
    for (let i = 0; i < jointCount; i++) jointNames.push(readFixedString(64));
  }

  const morphTargets = [];
  let foundEndMarker = false;
  while (offset + 64 <= view.byteLength) {
    const name = readFixedString(64);
    if (name === 'End Morphs') {
      foundEndMarker = true;
      break;
    }
    if (!name) throw new Error('LLM morph section contains an empty target name');
    const count = i32();
    if (count < 0 || count > vertexCount) throw new Error('LLM morph vertex count is invalid for ' + name);
    const vertexIndices = new Uint32Array(count);
    const coords = new Float32Array(count * 3);
    const morphNormals = new Float32Array(count * 3);
    const morphBinormals = new Float32Array(count * 3);
    const morphUvs = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const index = u32();
      if (index >= vertexCount) throw new Error('LLM morph index exceeds base mesh for ' + name);
      vertexIndices[i] = index;
      for (let k = 0; k < 3; k++) coords[i * 3 + k] = f32();
      for (let k = 0; k < 3; k++) morphNormals[i * 3 + k] = f32();
      for (let k = 0; k < 3; k++) morphBinormals[i * 3 + k] = f32();
      for (let k = 0; k < 2; k++) morphUvs[i * 2 + k] = f32();
    }
    morphTargets.push({ name, vertexIndices, coords, normals: morphNormals, binormals: morphBinormals, uvs: morphUvs });
    if (morphTargets.length > 4096) throw new Error('LLM morph target count exceeds safety limit');
  }
  if (!foundEndMarker) throw new Error('LLM morph section is missing the End Morphs marker');

  // The base-mesh format may append a signed remap count and source/destination
  // vertex-index pairs after "End Morphs". Some legacy/LOD files end at the
  // marker, so EOF is also valid.
  const remaps = [];
  if (offset < view.byteLength) {
    const remapCount = i32();
    if (remapCount < 0 || remapCount > 10000000) {
      throw new Error('LLM vertex remap count is invalid');
    }
    ensure(remapCount * 8, 'vertex remap table');
    for (let i = 0; i < remapCount; i++) {
      const source = i32();
      const destination = i32();
      if (source < 0 || source >= vertexCount || destination < 0 || destination >= vertexCount) {
        throw new Error('LLM vertex remap index exceeds vertex count');
      }
      remaps.push([source, destination]);
    }
  }

  if (offset !== view.byteLength) {
    throw new Error('LLM has ' + (view.byteLength - offset) + ' unread trailing bytes');
  }

  return {
    positions, normals, binormals, uvs, indices, vertexCount, faceCount,
    hasWeights, hasDetailTexCoords, rotationOrder, position, rotation, scale,
    jointNames, morphTargets, remaps, bytesRead: offset, byteLength: view.byteLength
  };
}

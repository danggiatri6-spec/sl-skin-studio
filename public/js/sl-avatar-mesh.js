// Reader and UV-space landmark binder for Linden Lab's classic avatar .llm mesh.
// Binary layout follows LLPolyMeshSharedData::loadMesh() in secondlife/viewer.
// Source: https://github.com/secondlife/viewer/blob/develop/indra/llappearance/llpolymesh.cpp
// The source mesh UVs are preserved exactly; this module never generates a new UV layout.

const HEADER = 'Linden Binary Mesh 1.0';

function requireBytes(view, offset, size, label) {
  if (offset < 0 || offset + size > view.byteLength) {
    throw new Error(`Truncated SL mesh while reading ${label}`);
  }
}

export function parseLindenMesh(arrayBuffer) {
  if (!(arrayBuffer instanceof ArrayBuffer)) throw new TypeError('Expected an ArrayBuffer');
  if (arrayBuffer.byteLength < 160) throw new Error('SL mesh file is too small');
  const bytes = new Uint8Array(arrayBuffer, 0, 128);
  let header = '';
  for (let i = 0; i < bytes.length && bytes[i] !== 0; i++) header += String.fromCharCode(bytes[i]);
  if (!header.startsWith(HEADER)) throw new Error(`Unsupported SL mesh header: ${header}`);

  const view = new DataView(arrayBuffer);
  let offset = 24;
  const readU8 = label => { requireBytes(view, offset, 1, label); return view.getUint8(offset++); };
  const readU16 = label => { requireBytes(view, offset, 2, label); const v = view.getUint16(offset, true); offset += 2; return v; };
  const readF32 = label => { requireBytes(view, offset, 4, label); const v = view.getFloat32(offset, true); offset += 4; if (!Number.isFinite(v)) throw new Error(`Non-finite value in ${label}`); return v; };
  const hasWeights = readU8('weight flag') !== 0;
  const hasDetailTexCoords = readU8('detail UV flag') !== 0;
  const position = [readF32('mesh position'), readF32('mesh position'), readF32('mesh position')];
  const rotation = [readF32('mesh rotation'), readF32('mesh rotation'), readF32('mesh rotation')];
  const rotationOrder = readU8('rotation order');
  const scale = [readF32('mesh scale'), readF32('mesh scale'), readF32('mesh scale')];
  const vertexCount = readU16('vertex count');
  if (vertexCount < 3) throw new Error('SL head mesh has fewer than three vertices');

  const positions = new Float32Array(vertexCount * 3);
  for (let i = 0; i < positions.length; i++) positions[i] = readF32('vertex positions');
  const normals = new Float32Array(vertexCount * 3);
  for (let i = 0; i < normals.length; i++) normals[i] = readF32('vertex normals');
  const binormals = new Float32Array(vertexCount * 3);
  for (let i = 0; i < binormals.length; i++) binormals[i] = readF32('vertex binormals');
  const uvs = new Float32Array(vertexCount * 2);
  for (let i = 0; i < uvs.length; i++) uvs[i] = readF32('vertex UVs');

  if (hasDetailTexCoords) offset += vertexCount * 2 * 4;
  if (hasWeights) offset += vertexCount * 4;
  requireBytes(view, offset, 2, 'face count');
  const faceCount = readU16('face count');
  if (faceCount < 1) throw new Error('SL head mesh contains no triangles');
  requireBytes(view, offset, faceCount * 6, 'triangle indices');
  const indices = new Uint32Array(faceCount * 3);
  for (let i = 0; i < indices.length; i++) {
    indices[i] = readU16('triangle index');
    if (indices[i] >= vertexCount) throw new Error(`Triangle index ${indices[i]} exceeds vertex count ${vertexCount}`);
  }

  return {
    format: 'Linden Binary Mesh 1.0',
    vertexCount,
    triangleCount: faceCount,
    positions,
    normals,
    binormals,
    uvs,
    indices,
    flags: { hasWeights, hasDetailTexCoords },
    transform: { position, rotation, rotationOrder, scale },
    bytesRead: offset
  };
}

function barycentric2D(px, py, ax, ay, bx, by, cx, cy) {
  const denominator = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(denominator) < 1e-12) return null;
  const a = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / denominator;
  const b = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / denominator;
  return [a, b, 1 - a - b];
}

// Bind each fixed SL UV landmark to the actual triangle surface beneath it.
// Ambiguous UV overlaps are reported rather than silently hiding the ambiguity.
export function bindUvLandmarks(mesh, landmarks, tolerance = 1e-5) {
  if (!mesh?.uvs || !mesh?.positions || !mesh?.indices) throw new TypeError('A parsed SL mesh is required');
  const result = {};
  for (const [id, point] of Object.entries(landmarks || {})) {
    if (!Number.isFinite(point?.u) || !Number.isFinite(point?.v)) {
      result[id] = { found: false, reason: 'invalid-uv' };
      continue;
    }
    const candidates = [];
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const ia = mesh.indices[t], ib = mesh.indices[t + 1], ic = mesh.indices[t + 2];
      const w = barycentric2D(point.u, point.v,
        mesh.uvs[ia * 2], mesh.uvs[ia * 2 + 1],
        mesh.uvs[ib * 2], mesh.uvs[ib * 2 + 1],
        mesh.uvs[ic * 2], mesh.uvs[ic * 2 + 1]);
      if (!w || Math.min(...w) < -tolerance || Math.max(...w) > 1 + tolerance) continue;
      candidates.push({ triangle: t / 3, indices: [ia, ib, ic], weights: w,
        interiorScore: Math.min(...w) });
    }
    if (!candidates.length) {
      result[id] = { found: false, reason: 'outside-head-mesh' };
      continue;
    }
    candidates.sort((a, b) => b.interiorScore - a.interiorScore || a.triangle - b.triangle);
    const chosen = candidates[0];
    const position = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const vi = chosen.indices[k], w = chosen.weights[k];
      position[0] += mesh.positions[vi * 3] * w;
      position[1] += mesh.positions[vi * 3 + 1] * w;
      position[2] += mesh.positions[vi * 3 + 2] * w;
    }
    result[id] = { found: true, triangle: chosen.triangle, indices: chosen.indices,
      weights: chosen.weights, position, candidateCount: candidates.length,
      ambiguous: candidates.length > 1 };
  }
  return result;
}

// Blender geometry bridge for SL Skin Studio.
// The browser never runs Blender. It exchanges a versioned geometry JSON with
// the Blender background tool and consumes Blender-enriched topology data.
export const BLENDER_SCHEMA = 'sl-skin-blender-geometry-v1';

export function validateBlenderGeometry(data) {
  if (!data || data.schema !== BLENDER_SCHEMA) throw new Error('不支持的 Blender 几何数据版本');
  const v = data.mesh || {};
  const vertices = v.vertices;
  const triangles = v.triangles;
  const cornerUVs = v.corner_uvs;
  if (!Array.isArray(vertices) || vertices.length < 3) throw new Error('缺少 vertices');
  if (!Array.isArray(triangles) || triangles.length < 1) throw new Error('缺少 triangles');
  if (!Array.isArray(cornerUVs) || cornerUVs.length !== triangles.length) throw new Error('corner_uvs 数量必须与三角面一致');
  for (const tri of triangles) {
    if (!Array.isArray(tri) || tri.length !== 3 || tri.some(i => !Number.isInteger(i) || i < 0 || i >= vertices.length)) {
      throw new Error('三角面索引无效');
    }
  }
  for (const uv of cornerUVs) {
    if (!Array.isArray(uv) || uv.length !== 3 || uv.some(p => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))) {
      throw new Error('corner_uvs 数据无效');
    }
  }
  if (data.analysis?.face_regions && data.analysis.face_regions.length !== triangles.length) {
    throw new Error('face_regions 数量与三角面不一致');
  }
  return {
    vertexCount: vertices.length,
    triangleCount: triangles.length,
    hasNormals: Array.isArray(v.normals) && v.normals.length === vertices.length,
    hasRegions: Array.isArray(data.analysis?.face_regions)
  };
}

export function buildUvCoverageCanvas(data, size = 1024) {
  validateBlenderGeometry(data);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#07111f';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(56,189,248,.52)';
  ctx.lineWidth = .65;
  for (const tri of data.mesh.corner_uvs) {
    ctx.beginPath();
    tri.forEach((p, i) => {
      const x = p[0] * size;
      const y = (1 - p[1]) * size;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }
  return canvas;
}

export function makeBlenderInput(mesh, source = 'Second Life avatar_head.llm') {
  const pos = mesh.geometry.attributes.position;
  const uv = mesh.geometry.attributes.uv;
  const index = mesh.geometry.index;
  if (!pos || !uv || !index) throw new Error('当前原生头模缺少 position / uv / triangle index');
  mesh.updateMatrix();
  const vertices = [];
  const uvs = [];
  for (let i = 0; i < pos.count; i++) {
    const v = { x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) };
    const e = mesh.matrix.elements;
    vertices.push([
      e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12],
      e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13],
      e[2] * v.x + e[6] * v.y + e[10] * v.z + e[14]
    ]);
    uvs.push([uv.getX(i), uv.getY(i)]);
  }
  const triangles = [];
  const corner_uvs = [];
  for (let i = 0; i < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    triangles.push(tri);
    corner_uvs.push(tri.map(k => uvs[k]));
  }
  return {
    schema: BLENDER_SCHEMA,
    stage: 'browser-export',
    source,
    coordinate_system: 'Second Life LLM local mesh coordinates',
    uv_origin: 'bottom-left',
    mesh: { vertices, normals: [], triangles, corner_uvs }
  };
}

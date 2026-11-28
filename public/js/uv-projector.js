// Deterministic camera-view -> existing SL UV texture baker.
// UVs are never regenerated. Input UV coordinates use the LLM bottom-left origin;
// projected camera coordinates use top-left image origin and positive camera depth.
export function bakeProjectedView({
  sourcePixels, sourceWidth, sourceHeight,
  uvs, projected, indices, outputSize = 1024,
  cameraDepth = null, depthTolerance = 0.015,
  viewMask = null, sourceAlpha = null, triangleMask = null,
  perspectiveCorrect = false
}) {
  const positiveInt = (n) => Number.isInteger(n) && n > 0;
  if (!positiveInt(sourceWidth) || !positiveInt(sourceHeight) || !positiveInt(outputSize)) {
    throw new Error('Image dimensions and outputSize must be positive integers');
  }
  if (!(sourcePixels instanceof Uint8Array || sourcePixels instanceof Uint8ClampedArray) ||
      sourcePixels.length !== sourceWidth * sourceHeight * 4) throw new Error('sourcePixels must be RGBA');
  if (!uvs || uvs.length % 2) throw new Error('uvs must contain pairs');
  const vertexCount = uvs.length / 2;
  if (!projected || projected.length !== vertexCount * 3) throw new Error('projected must contain x,y,depth per vertex');
  if (!indices || indices.length % 3) throw new Error('indices must contain triangles');
  if (cameraDepth && cameraDepth.length !== sourceWidth * sourceHeight) throw new Error('cameraDepth dimensions mismatch');
  if (viewMask && viewMask.length !== sourceWidth * sourceHeight) throw new Error('viewMask dimensions mismatch');
  if (sourceAlpha && sourceAlpha.length !== sourceWidth * sourceHeight) throw new Error('sourceAlpha dimensions mismatch');
  if (triangleMask && triangleMask.length !== indices.length / 3) throw new Error('triangleMask dimensions mismatch');

  const out = new Uint8ClampedArray(outputSize * outputSize * 4);
  const coverage = new Uint8Array(outputSize * outputSize);
  const alpha = new Float32Array(outputSize * outputSize);
  const uvDepth = new Float32Array(outputSize * outputSize);
  uvDepth.fill(Infinity);
  let written = 0, rejectedOcclusion = 0;

  const edge = (ax, ay, bx, by, px, py) => (px - ax) * (by - ay) - (py - ay) * (bx - ax);
  for (let t = 0; t < indices.length; t += 3) {
    if (triangleMask && !triangleMask[t / 3]) continue;
    const ia = indices[t], ib = indices[t + 1], ic = indices[t + 2];
    if (ia >= vertexCount || ib >= vertexCount || ic >= vertexCount) throw new Error('triangle index out of range');
    const au = uvs[ia * 2] * outputSize;
    const av = (1 - uvs[ia * 2 + 1]) * outputSize;
    const bu = uvs[ib * 2] * outputSize;
    const bv = (1 - uvs[ib * 2 + 1]) * outputSize;
    const cu = uvs[ic * 2] * outputSize;
    const cv = (1 - uvs[ic * 2 + 1]) * outputSize;
    const area = edge(au, av, bu, bv, cu, cv);
    if (!Number.isFinite(area) || Math.abs(area) < 1e-8) continue;
    const minX = Math.max(0, Math.floor(Math.min(au, bu, cu)));
    const maxX = Math.min(outputSize - 1, Math.ceil(Math.max(au, bu, cu)) - 1);
    const minY = Math.max(0, Math.floor(Math.min(av, bv, cv)));
    const maxY = Math.min(outputSize - 1, Math.ceil(Math.max(av, bv, cv)) - 1);
    const ax = projected[ia * 3], ay = projected[ia * 3 + 1], az = projected[ia * 3 + 2];
    const bx = projected[ib * 3], by = projected[ib * 3 + 1], bz = projected[ib * 3 + 2];
    const cx = projected[ic * 3], cy = projected[ic * 3 + 1], cz = projected[ic * 3 + 2];
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5, p = y * outputSize + x;
      const wa = edge(bu, bv, cu, cv, px, py) / area;
      const wb = edge(cu, cv, au, av, px, py) / area;
      const wc = 1 - wa - wb;
      if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
      let sx, sy, depth;
      if (perspectiveCorrect) {
        // UV barycentrics describe a point on the 3D triangle. Under perspective,
        // interpolate screen position with reciprocal camera depth, not linearly.
        const invDepth = wa / az + wb / bz + wc / cz;
        if (!Number.isFinite(invDepth) || invDepth <= 0) continue;
        depth = 1 / invDepth;
        const centerX = sourceWidth * 0.5, centerY = sourceHeight * 0.5;
        sx = centerX + (wa * (ax - centerX) / az + wb * (bx - centerX) / bz + wc * (cx - centerX) / cz) / invDepth;
        sy = centerY + (wa * (ay - centerY) / az + wb * (by - centerY) / bz + wc * (cy - centerY) / cz) / invDepth;
      } else {
        sx = wa * ax + wb * bx + wc * cx;
        sy = wa * ay + wb * by + wc * cy;
        depth = wa * az + wb * bz + wc * cz;
      }
      if (![sx, sy, depth].every(Number.isFinite) || depth <= 0) continue;
      const ix = Math.round(sx), iy = Math.round(sy);
      if (ix < 0 || iy < 0 || ix >= sourceWidth || iy >= sourceHeight) continue;
      const cameraIndex = iy * sourceWidth + ix;
      if (viewMask && !viewMask[cameraIndex]) continue;
      if (cameraDepth) {
        const observed = cameraDepth[cameraIndex];
        if (!Number.isFinite(observed) || observed <= 0 || Math.abs(observed - depth) > depthTolerance * Math.max(1, depth)) {
          rejectedOcclusion++;
          continue;
        }
      }
      if (depth >= uvDepth[p]) continue;
      const src = cameraIndex * 4, dst = p * 4;
      out[dst] = sourcePixels[src];
      out[dst + 1] = sourcePixels[src + 1];
      out[dst + 2] = sourcePixels[src + 2];
      out[dst + 3] = sourcePixels[src + 3];
      uvDepth[p] = depth;
      if (!coverage[p]) written++;
      coverage[p] = 1;
      alpha[p] = sourceAlpha ? Math.max(0, Math.min(1, sourceAlpha[cameraIndex])) : 1;
    }
  }
  return { pixels: out, coverage, alpha, uvDepth, written, rejectedOcclusion, outputSize };
}

/**
 * Feather a projected face boundary in UV space without warping the face image.
 * Alpha is blurred; RGB is extended only from the nearest valid edge texel into
 * the newly feathered band. This is texture padding, not geometric stretching.
 */
export function featherProjectedAlpha({
  pixels, coverage, alpha, outputSize, radius = 12, blockedMask = null, minAlpha = 0.008
}) {
  if (!Number.isInteger(outputSize) || outputSize < 2) throw new Error('Invalid outputSize');
  const count = outputSize * outputSize;
  if (!pixels || pixels.length !== count * 4 || !coverage || coverage.length !== count ||
      !alpha || alpha.length !== count) throw new Error('Projection buffers have inconsistent dimensions');
  if (blockedMask && blockedMask.length !== count) throw new Error('blockedMask dimensions mismatch');
  const sigma = Math.max(0.5, Math.min(32, Number(radius) || 0.5));
  const support = Math.max(1, Math.ceil(sigma * 2.5));
  const kernel = new Float32Array(support * 2 + 1);
  let kernelSum = 0;
  for (let i = -support; i <= support; i++) {
    const w = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + support] = w;
    kernelSum += w;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= kernelSum;

  const horizontal = new Float32Array(count);
  const feathered = new Float32Array(count);
  for (let y = 0; y < outputSize; y++) for (let x = 0; x < outputSize; x++) {
    let sum = 0;
    for (let k = -support; k <= support; k++) {
      const xx = x + k;
      if (xx >= 0 && xx < outputSize) sum += alpha[y * outputSize + xx] * kernel[k + support];
    }
    horizontal[y * outputSize + x] = sum;
  }
  for (let y = 0; y < outputSize; y++) for (let x = 0; x < outputSize; x++) {
    let sum = 0;
    for (let k = -support; k <= support; k++) {
      const yy = y + k;
      if (yy >= 0 && yy < outputSize) sum += horizontal[yy * outputSize + x] * kernel[k + support];
    }
    const p = y * outputSize + x;
    feathered[p] = blockedMask && blockedMask[p] > 0.01 ? 0 : Math.max(0, Math.min(1, sum));
  }

  // Multi-source breadth-first edge extension: fill only texels reached by the
  // feather band, carrying the nearest valid projected RGB. No source coordinate
  // is changed and no facial feature is rescaled.
  const outPixels = new Uint8ClampedArray(pixels);
  const outCoverage = new Uint8Array(coverage);
  const queue = new Int32Array(count);
  let head = 0, tail = 0;
  for (let p = 0; p < count; p++) {
    if (coverage[p] && alpha[p] > minAlpha && !(blockedMask && blockedMask[p] > 0.01)) {
      queue[tail++] = p;
    }
  }
  const dirs = [-outputSize - 1, -outputSize, -outputSize + 1, -1, 1, outputSize - 1, outputSize, outputSize + 1];
  while (head < tail) {
    const p = queue[head++];
    const x = p % outputSize, y = Math.floor(p / outputSize);
    for (const d of dirs) {
      const q = p + d;
      const qx = q % outputSize;
      if (q < 0 || q >= count || Math.abs(qx - x) > 1 || (d < 0 && q >= p) || (d > 0 && q <= p)) continue;
      if (outCoverage[q] || feathered[q] <= minAlpha || (blockedMask && blockedMask[q] > 0.01)) continue;
      const so = p * 4, to = q * 4;
      outPixels[to] = outPixels[so];
      outPixels[to + 1] = outPixels[so + 1];
      outPixels[to + 2] = outPixels[so + 2];
      outPixels[to + 3] = 255;
      outCoverage[q] = 1;
      queue[tail++] = q;
    }
  }
  return { pixels: outPixels, coverage: outCoverage, alpha: feathered, featherRadius: sigma };
}

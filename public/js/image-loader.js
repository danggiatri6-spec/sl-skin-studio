// Browser image loader for standard web images and Second Life TGA textures.
export async function loadImageFile(file) {
  if (!file) throw new Error('没有选择文件');
  const name = String(file.name || 'image').toLowerCase();
  if (name.endsWith('.tga')) return decodeTga(await file.arrayBuffer());
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch (_) { /* fall through to Image */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('浏览器无法解码该图片，请使用 PNG、JPG、WEBP 或 TGA')); };
    image.src = url;
  });
}

export function decodeTga(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 18) throw new Error('TGA 文件头不完整');
  const v = new DataView(buffer);
  const idLength = v.getUint8(0);
  const colorMapType = v.getUint8(1);
  const imageType = v.getUint8(2);
  const width = v.getUint16(12, true);
  const height = v.getUint16(14, true);
  const depth = v.getUint8(16);
  const descriptor = v.getUint8(17);
  if (colorMapType !== 0) throw new Error('暂不支持带颜色表的 TGA');
  if (![2, 3, 10, 11].includes(imageType)) throw new Error('TGA 仅支持真彩色/灰度及其 RLE 编码');
  const grayscale = imageType === 3 || imageType === 11;
  if (grayscale ? depth !== 8 : ![24, 32].includes(depth)) throw new Error('TGA 位深不支持（支持 8 位灰度、24/32 位真彩色）');
  if (!width || !height || width * height > 40000000) throw new Error('TGA 尺寸无效或过大');
  let offset = 18 + idLength;
  const bytesPerPixel = depth >> 3;
  const pixelCount = width * height;
  const rgba = new Uint8ClampedArray(pixelCount * 4);
  const topOrigin = (descriptor & 0x20) !== 0;
  const rightOrigin = (descriptor & 0x10) !== 0;
  const hasAlpha = depth === 32 && (descriptor & 0x0f) > 0;
  let written = 0;
  const putPixel = (src) => {
    const row = Math.floor(written / width), col = written % width;
    const x = rightOrigin ? width - 1 - col : col;
    const y = topOrigin ? row : height - 1 - row;
    const dst = (y * width + x) * 4;
    if (grayscale) {
      rgba[dst] = rgba[dst + 1] = rgba[dst + 2] = src[0];
      rgba[dst + 3] = 255;
    } else {
      rgba[dst] = src[2]; rgba[dst + 1] = src[1]; rgba[dst + 2] = src[0];
      rgba[dst + 3] = hasAlpha ? src[3] : 255;
    }
    written++;
  };
  const readPixel = () => {
    if (offset + bytesPerPixel > buffer.byteLength) throw new Error('TGA 像素数据被截断');
    const p = new Uint8Array(buffer, offset, bytesPerPixel);
    offset += bytesPerPixel;
    return p;
  };
  if (imageType === 2 || imageType === 3) {
    while (written < pixelCount) putPixel(readPixel());
  } else {
    while (written < pixelCount) {
      if (offset >= buffer.byteLength) throw new Error('TGA RLE 数据被截断');
      const packet = v.getUint8(offset++);
      const count = (packet & 0x7f) + 1;
      if (written + count > pixelCount) throw new Error('TGA RLE 数据包超出图像范围');
      if (packet & 0x80) {
        const p = readPixel();
        for (let i = 0; i < count; i++) putPixel(p);
      } else {
        for (let i = 0; i < count; i++) putPixel(readPixel());
      }
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建图片画布');
  const imageData = ctx.createImageData(width, height);
  imageData.data.set(rgba);
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

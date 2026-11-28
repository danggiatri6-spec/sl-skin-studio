import assert from 'node:assert/strict';
import { decodeTga } from '../image-loader.js';

function tga({type=2,width=1,height=2,depth=24,descriptor=0x20,pixels}) {
  const b=Buffer.alloc(18+pixels.length);
  b[2]=type;b.writeUInt16LE(width,12);b.writeUInt16LE(height,14);b[16]=depth;b[17]=descriptor;
  Buffer.from(pixels).copy(b,18);
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
}
function canvasFactory(){
  const canvas={width:0,height:0,imageData:null};
  const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:(im)=>{canvas.imageData=im;}};
  canvas.getContext=()=>ctx;
  return canvas;
}
globalThis.document={createElement:()=>canvasFactory()};
const bottomOrigin=decodeTga(tga({descriptor:0,pixels:[0,0,255,0,255,0]}));
assert.deepEqual([...bottomOrigin.imageData.data],[0,255,0,255,255,0,0,255]);
const topOrigin=decodeTga(tga({descriptor:0x20,pixels:[0,0,255,0,255,0]}));
assert.deepEqual([...topOrigin.imageData.data],[255,0,0,255,0,255,0,255]);
const gray=decodeTga(tga({type:3,depth:8,descriptor:0x20,pixels:[90,160]}));
assert.deepEqual([...gray.imageData.data],[90,90,90,255,160,160,160,255]);
assert.throws(()=>decodeTga(new ArrayBuffer(4)),/文件头/);
console.log('TGA image loader fixtures passed');

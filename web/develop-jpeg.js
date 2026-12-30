(() => {
  'use strict';
  const path = 'vendor/raw/jpeg.js';
  async function encode({data,width,height}) {
    // Keep ordinary JPEG exports available on older WebViews without Wasm.
    if (typeof WebAssembly === 'undefined') {
      const canvas = typeof document === 'undefined' ? new OffscreenCanvas(width,height) : document.createElement('canvas');
      canvas.width=width;
      canvas.height=height;
      try {
        canvas.getContext('2d').putImageData(new ImageData(data,width,height),0,0);
        return canvas.convertToBlob ? await canvas.convertToBlob({type:'image/jpeg',quality:.94}) :
          await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));
      } finally { canvas.width=canvas.height=1; }
    }
    if (!globalThis.createGyJpeg) {
      if (typeof document === 'undefined') importScripts(path);
      else await new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src = path;
        script.onload = resolve;
        script.onerror = () => reject(new Error('JPEG 编码器未能加载'));
        document.head.append(script);
      });
    }
    // Feed IJG bounded strips. Blobs keep compressed output outside the Wasm
    // heap, and no full-resolution output canvas or base64 string is needed.
    const chunks = [];
    const encoder = await createGyJpeg({writeChunk:bytes => chunks.push(new Blob([bytes]))});
    if (!encoder._begin_jpeg(width,height)) {
      throw new Error('尺寸超出 JPEG 编码范围，请选择较小的输出尺寸');
    }
    const stride = width*4, rows = Math.max(1,Math.floor(1048576/stride));
    const ptr = encoder._malloc(stride*rows);
    if (!ptr) throw new Error('内存不足，请关闭其他应用后重试');
    try {
      for (let y=0;y<height;y+=rows) {
        const count = Math.min(height-y,rows);
        encoder.HEAPU8.set(data.subarray(y*stride,(y+count)*stride),ptr);
        encoder._write_rows(ptr,count);
      }
      encoder._end_jpeg();
    } finally { encoder._free(ptr); }
    return new Blob(chunks,{type:'image/jpeg'});
  }
  globalThis.GYJpeg = {encode};
})();

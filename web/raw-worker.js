'use strict';
importScripts('vendor/raw/decoder.js');

self.onmessage = async ({data:{file,preview,edge}}) => {
  const memory = 'RAW 解码内存不足，请关闭其他应用后重试';
  try {
    const engine = await createGyRaw();
    const ptr = engine._malloc(file.size);
    if (!ptr) throw new Error(memory);
    for (let at=0; at<file.size; at+=1048576) {
      const chunk = await file.slice(at,at+1048576).arrayBuffer();
      engine.HEAPU8.set(new Uint8Array(chunk),ptr+at);
    }
    const status = engine._decode(ptr,file.size,preview ? 1 : 0,edge);
    if (status) {
      if (status===-100007 || status===-100013) throw new Error(memory);
      throw new Error('无法解码 RAW，请检查相机型号、压缩方式或文件完整性');
    }
    const [width,height,sourceWidth,sourceHeight,offset] =
      engine.HEAPU32.subarray(engine._result()>>>2,(engine._result()>>>2)+5);
    const data = new Uint8ClampedArray(width*height*4);
    data.set(engine.HEAPU8.subarray(offset,offset+data.length));
    self.postMessage({data,width,height,sourceWidth,sourceHeight},[data.buffer]);
  } catch (error) {
    self.postMessage({error:error.message?.includes('RAW') ? error.message :
      error instanceof RangeError ? memory : 'RAW 处理失败，请检查文件或更新系统 WebView'});
  }
};

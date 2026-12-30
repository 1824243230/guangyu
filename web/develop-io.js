(() => {
  'use strict';

  // Decode using the same EXIF-aware path as the library. Flatten transparencies onto
  // white in both the preview and output so JPEG encoding never adds a black backdrop.
  function dimensions(width, height, edge) {
    if (!edge || edge>=Math.max(width,height)) return [width,height];
    const ratio = edge / Math.max(width,height);
    return [Math.max(1, Math.floor(width * ratio)), Math.max(1, Math.floor(height * ratio))];
  }
  function draw(source, canvas, width, height) {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', {willReadFrequently:true});
    context.fillStyle = '#fff';
    context.fillRect(0,0,width,height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0,0,width,height);
  }
  class JpegSizeError extends Error {}
  function checkJpegSize(width,height) {
    // Mirror JPEG_MAX_DIMENSION in the bundled encoder before allocating an
    // entire RGBA frame or running any export filters. No total-pixel cap.
    if (Math.max(width,height)>65500) throw new JpegSizeError('尺寸超出 JPEG 编码范围，请选择较小的输出尺寸');
  }
  async function raster(photo, read, signal) {
    const image = new Image();
    const file = photo.src ? null : await library.full(photo.id);
    if (signal?.aborted) throw new DOMException('已取消','AbortError');
    const url = photo.src || URL.createObjectURL(file);
    const release = () => image.removeAttribute('src');
    try {
      // Clearing src interrupts a pending decode on a fast batch switch. The
      // original may also have finished loading from IndexedDB after we left.
      signal?.addEventListener('abort',release,{once:true});
      image.src = url;
      await image.decode();
      const {naturalWidth:width, naturalHeight:height} = image;
      if (!width || !height || signal?.aborted) throw new Error();
      return read(image,width,height);
    } catch (error) {
      if (signal?.aborted) throw new DOMException('已取消','AbortError');
      if (error instanceof JpegSizeError) throw error;
      throw new Error('原图读取失败，请检查照片格式和可用内存');
    } finally {
      signal?.removeEventListener('abort',release);
      release();
      if (!photo.src) URL.revokeObjectURL(url);
    }
  }

  async function load(photo, canvas, edge, signal) {
    if (!GYRaw.is(photo)) return raster(photo,(image,width,height)=>{
      draw(image,canvas,...dimensions(width,height,edge));
      return {width,height};
    },signal);
    const file = await library.full(photo.id);
    const image = await GYRaw.decode(file,{preview:true,signal});
    try {
      draw(image,canvas,...dimensions(image.width,image.height,edge));
      return {width:image.sourceWidth,height:image.sourceHeight};
    } finally { image.close(); }
  }

  // Read large originals in strips, including panoramas wider than one canvas.
  // Keep one transferable working buffer and release the source before filtering.
  function readPixels(source, width, height) {
    checkJpegSize(width,height);
    const canvas = document.createElement('canvas');
    const columns = canvas.width = Math.min(4096,width);
    const rows = canvas.height = Math.min(256,height);
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    const data = new Uint8ClampedArray(width*height*4);
    try {
      ctx.imageSmoothingQuality = 'high';
      for (let y=0;y<height;y+=rows) for (let x=0;x<width;x+=columns) {
        const w = Math.min(columns,width-x), h = Math.min(rows,height-y);
        ctx.fillStyle='#fff';
        ctx.fillRect(0,0,w,h);
        ctx.drawImage(source,-x,-y,width,height);
        const tile = ctx.getImageData(0,0,w,h).data;
        // Even transparent sources have an opaque white backing. A lost
        // context can return transparent black without throwing.
        if (!tile[3] || ctx.isContextLost?.()) throw new Error();
        for (let j=0;j<h;j++) {
          data.set(tile.subarray(j*w*4,(j+1)*w*4),((y+j)*width+x)*4);
        }
      }
      return {data,width,height};
    } finally { canvas.width=canvas.height=1; }
  }

  function pixels(canvas) {
    return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
  }
  // LUT and built-in recipe swatches are synchronous and have no creative pass.
  function apply(canvas, settings) {
    const image = pixels(canvas);
    GYColor.apply(image, settings);
    GYOptics.apply(image, settings);
    return image;
  }

  // One in-flight preview and one pending update. Closing terminates the worker
  // and releases its memory, even during an expensive render.
  function renderer() {
    let worker, pending, inline, closed = false;
    function terminate() {
      if (worker) worker.terminate();
      worker = null;
      pending?.(null);
    }
    function startWorker() {
      try {
        const current = worker = new Worker('develop-worker.js');
        current.onerror = event => { event.preventDefault(); if (worker===current) terminate(); };
        current.onmessageerror = () => { if (worker===current) terminate(); };
        current.onmessage = event => { if (worker===current) pending?.(event.data); };
      } catch { /* Older WebViews use the same engine inline. */ }
    }
    startWorker();
    async function run(canvas, settings, report, output) {
      if (closed) throw new Error('修图已结束');
      if (pending) throw new Error('请等待上一张处理完成');
      if (worker) {
        const image = output || pixels(canvas);
        const result = await new Promise(resolve => {
          const timer = setTimeout(()=>{
            pending?.({error:'处理超时，请尝试较小的导出尺寸'});
            terminate();
            if (!closed) startWorker();
          }, output ? 300000 : 45000);
          pending = value => {
            clearTimeout(timer);
            pending = null;
            resolve(value);
          };
          try { worker.postMessage({image,settings,encode:!!output},[image.data.buffer]); }
          catch { terminate(); }
        });
        if (result?.error) throw new Error(result.error);
        if (result) {
          if (output) return result.file;
          if (report) report.bubbleCount = result.bubbleCount;
          return result.image;
        }
      }
      if (closed) throw new Error('修图已结束');
      if (!inline) inline = GYCreative.create();
      if (output && !output.data.byteLength) throw new Error('大图处理已中断，请关闭其他应用后重试');
      const image = output || pixels(canvas);
      GYColor.apply(image, settings);
      await inline.apply(image, settings);
      GYOptics.apply(image, settings, report);
      return output ? GYJpeg.encode(image) : image;
    }
    return {run, close() { closed = true; terminate(); }};
  }

  async function jpeg(photo, edge, settings, engine, progress) {
    const raw = GYRaw.is(photo);
    progress?.(raw ? '正在解码 RAW' : '正在读取原图');
    const image = raw ? await GYRaw.pixels(await library.full(photo.id),{edge}) :
      await raster(photo,(source,w,h)=>readPixels(source,...dimensions(w,h,edge)));
    if (raw) checkJpegSize(image.width,image.height);
    progress?.('正在处理 '+image.width+' × '+image.height+' px');
    const file = await engine.run(null,settings,null,image);
    if (!file?.size || file.type !== 'image/jpeg') throw new Error('无法生成 JPEG，请检查可用内存');
    const name = photo.name.replace(/\.[a-z0-9]{1,8}$/i,'').slice(0,90);
    return new File([file],name+'-光屿.jpg',{type:file.type});
  }

  let reply;
  function nativeCall(start) {
    return new Promise((resolve,reject) => {
      reply = status => {
        reply = null;
        if (status === 'error') reject(new Error('保存失败，请检查文件位置和剩余空间'));
        else resolve(status);
      };
      try { start(); } catch (error) { reply = null; reject(error); }
    });
  }
  async function exportFile(file) {
    const native = window.GuangyuJpeg;
    if (!native) {
      const anchor = document.createElement('a');
      anchor.href = URL.createObjectURL(file);
      anchor.download = file.name;
      anchor.click();
      setTimeout(()=>URL.revokeObjectURL(anchor.href),60000);
      return '已提交 JPEG 下载，请检查下载目录';
    }
    try {
      const status = await nativeCall(()=>native.begin(file.size));
      if (status === 'cancelled') return '';
      if (status !== 'ready') throw new Error('无法打开保存位置');
      const chunk = 192*1024;
      for (let offset=0; offset<file.size; offset+=chunk) {
        const end = Math.min(offset+chunk,file.size);
        const text = await new Promise((resolve,reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(reader.error);
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(file.slice(offset,end));
        });
        const ack = await nativeCall(()=>native.write(text));
        if (ack !== (end === file.size ? 'saved' : 'next')) throw new Error('JPEG 写入中断，请重试');
      }
      return 'JPEG 已保存至所选位置';
    } catch (error) {
      native.abort();
      throw error;
    }
  }
  window.developIO = {dimensions,draw,load,apply,renderer,jpeg,exportFile,nativeResult:status=>reply?.(status)};
})();

(() => {
  'use strict';

  // Decode using the same EXIF-aware path as the library. Flatten transparencies onto
  // white in both the preview and output so JPEG encoding never adds a black backdrop.
  function dimensions(width, height, edge) {
    const ratio = Math.min(1, edge / Math.max(width, height), Math.sqrt(8000000 / (width * height)));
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
  async function load(photo, canvas, edge) {
    const image = new Image();
    const url = photo.src || URL.createObjectURL(await library.full(photo.id));
    try {
      image.src = url;
      await image.decode();
      const {naturalWidth:width, naturalHeight:height} = image;
      if (!width || !height) throw new Error();
      draw(image,canvas,...dimensions(width,height,edge));
      return {width,height};
    } catch {
      throw new Error('原图读取失败，请检查照片格式和可用内存');
    } finally {
      image.removeAttribute('src');
      if (!photo.src) URL.revokeObjectURL(url);
    }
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
    async function run(canvas, settings) {
      if (closed) throw new Error('修图已结束');
      if (pending) throw new Error('请等待上一张处理完成');
      if (worker) {
        const image = pixels(canvas);
        const result = await new Promise(resolve => {
          const timer = setTimeout(()=>{
            pending?.({error:'处理超时，请尝试较小的导出尺寸'});
            terminate();
            if (!closed) startWorker();
          }, 45000);
          pending = value => {
            clearTimeout(timer);
            pending = null;
            resolve(value);
          };
          try { worker.postMessage({image,settings},[image.data.buffer]); }
          catch { terminate(); }
        });
        if (result?.error) throw new Error(result.error);
        if (result) return result;
      }
      if (closed) throw new Error('修图已结束');
      if (!inline) inline = GYCreative.create();
      const image = pixels(canvas);
      GYColor.apply(image, settings);
      await inline.apply(image, settings);
      GYOptics.apply(image, settings);
      return image;
    }
    return {run, close() { closed = true; terminate(); }};
  }

  async function jpeg(photo, edge, settings, engine) {
    const canvas = document.createElement('canvas');
    try {
      await load(photo, canvas, edge);
      const image = await engine.run(canvas, settings);
      canvas.getContext('2d').putImageData(image,0,0);
      const file = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.94));
      if (!file || file.type !== 'image/jpeg') throw new Error('无法生成 JPEG，请选择较小尺寸重试');
      const name = photo.name.replace(/\.[a-z0-9]{1,8}$/i,'').slice(0,90);
      return new File([file],name+'-光屿.jpg',{type:file.type});
    } finally {
      canvas.width = canvas.height = 1;
    }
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
    if (file.size > 32*1024*1024) throw new Error('文件超过 32 MiB，请选用较小尺寸');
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

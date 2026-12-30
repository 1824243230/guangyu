(() => {
  'use strict';
  const cameras = {
    arw:'sony', nef:'nikon', dng:'adobe', cr2:'canon', cr3:'canon', raf:'fuji',
    rw2:'panasonic', orf:'olympus', pef:'pentax', srw:'samsung', nrw:'nikon', sr2:'sony'
  };
  const formats = Object.keys(cameras);
  const mimeOf = ext => 'image/x-' + cameras[ext] + '-' + ext;
  function extension(file) {
    const name = typeof file === 'string' ? file : typeof file?.name === 'string' ? file.name : '';
    const suffix = name?.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
    if (formats.includes(suffix)) return suffix;
    const type = typeof file?.type === 'string' ? file.type.toLowerCase() : '';
    if (type === 'image/x-fujifilm-raf') return 'raf';
    return formats.find(ext => type===mimeOf(ext) || type==='image/'+ext || type==='image/x-'+ext) || '';
  }
  function mime(file) {
    const ext = extension(file);
    return ext ? mimeOf(ext) : '';
  }

  // One fresh worker per sensor read. Terminating it frees the complete LibRaw
  // heap, including its demosaicing scratch space, before the next file starts.
  let queue = Promise.resolve();
  function pixels(file, {preview=false,signal,edge=0}={}) {
    const job = queue.then(() => new Promise((resolve,reject) => {
      if (signal?.aborted) return reject(new DOMException('已取消','AbortError'));
      if (!file?.size) return reject(new Error('RAW 文件为空'));
      let worker;
      try { worker = new Worker('raw-worker.js'); }
      catch { return reject(new Error('无法启动 RAW 解码器，请更新系统 WebView')); }
      const finish = (error,result) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort',abort);
        worker.terminate();
        if (error) reject(error);
        else resolve(result);
      };
      const abort = () => finish(new DOMException('已取消','AbortError'));
      const timer = setTimeout(()=>finish(new Error('RAW 解码超时，请关闭其他应用后重试')),240000);
      signal?.addEventListener('abort',abort,{once:true});
      worker.onmessage = ({data})=>finish(data.error && new Error(data.error),data);
      worker.onmessageerror = worker.onerror = event => {
        event.preventDefault();
        finish(new Error('RAW 解码失败，请检查格式、可用内存和系统 WebView'));
      };
      try { worker.postMessage({file,preview,edge}); }
      catch (error) { finish(error); }
    }));
    queue = job.then(()=>{},()=>{});
    return job;
  }

  async function decode(file,options) {
    const {width,height,sourceWidth,sourceHeight,data} = await pixels(file,options);
    const canvas = document.createElement('canvas');
    Object.assign(canvas,{width,height,sourceWidth,sourceHeight});
    canvas.getContext('2d').putImageData(new ImageData(data,width,height),0,0);
    canvas.close = ()=>{ canvas.width=canvas.height=1; };
    return canvas;
  }
  window.GYRaw = {accept:formats.map(ext=>'.'+ext).join(','), is:file=>!!extension(file),
    extension,mime,decode,pixels};
})();

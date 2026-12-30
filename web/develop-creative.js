(() => {
  'use strict';

  // Numeric IDs are part of the fixed API in third_party/gmic/creative.cpp.
  const filters = [
    ['cel', '漫绘描边', '压平色阶，给发丝与服装勾出深紫色轮廓。'],
    ['pencil', '铅笔素描', '暖白纸纹与铅灰线条，适合侧颜和发饰特写。'],
    ['dots', '漫画网点', '用网点重现阴影，适合光影分明的半身照。'],
    ['neon', '霓虹边缘', '用青蓝和玫红点亮轮廓，试试夜景和逆光。'],
    ['wash', '粉彩水绘', '柔化大色块，保留浅浅的纸纹和笔触。'],
    ['bloom', '樱色柔光', '用樱粉色光晕提亮画面，适合花丛和窗边人像。'],
    ['cyan', '深海蓝晒', '将明暗映成靛蓝和浅青，适合海边或冷调布景。'],
    ['sepia', '复古相纸', '柔和棕褐色与细颗粒，适合怀旧题材。'],
    ['pixel', '像素世界', '用方形色块与有限色阶营造复古游戏感。']
  ].map(([id,name,hint],i)=>Object.freeze({id,name,hint,code:i+1}));
  globalThis.gmicFilters = Object.freeze(filters);
  const worker = typeof document === 'undefined';
  const path = 'vendor/gmic/engine.js';
  let modulePromise;
  async function load() {
    if (typeof WebAssembly === 'undefined') throw new Error('请更新系统 WebView 后再使用 G’MIC');
    if (!modulePromise) modulePromise = (async () => {
      // The Emscripten bundle embeds the Wasm. Never fetch commands or photos.
      if (!globalThis.createGyGmic) {
        if (worker) importScripts(path);
        else await new Promise((resolve,reject) => {
          const script = document.createElement('script');
          script.onload = resolve;
          script.onerror = reject;
          script.src = path;
          document.head.append(script);
        });
      }
      return globalThis.createGyGmic();
    })();
    try { return await modulePromise; }
    catch {
      modulePromise = null;
      throw new Error('G’MIC 加载失败，请重新选择滤镜或切回原色');
    }
  }

  // Process at output resolution, bounding the planar float buffers independently
  // of the camera image size. Discard the halo after each pass to avoid a grid.
  async function render(image, effect, intensity) {
    const {width:w,height:h,data} = image;
    const edge = Math.max(w,h);
    if (!w || !h || data.length!==w*h*4) throw new Error('创意滤镜需要有效的照片尺寸');
    const block = effect.id==='pixel' ? Math.max(3,Math.floor((edge+60)/120)) : 1;
    // Pixelate pads the last partial cell before invoking the native filter.
    // One full cell must fit in the 768 x 768 Wasm allocation.
    if (block>768) throw new Error('照片尺寸超出像素滤镜范围，请选择较小的导出尺寸');
    const engine = await load();
    const halo = block>1 || effect.id==='sepia' ? 0 : Math.ceil(Math.min(12,Math.max(.48,edge/1080))*21);
    const step = Math.max(1,Math.floor(Math.min(640,768-2*halo)/block))*block;
    // For exports retain two tile rows. One is still needed as the source
    // halo of the next row. At no point overwrite a pixel still to be sampled.
    const rolling = edge>1180;
    const result = new Uint8ClampedArray(rolling ? w*Math.min(h,step*2)*4 : data.length);
    const offset = y => (rolling ? y%(2*step) : y)*w*4;
    function blendRow(y) {
      const end = Math.min(y+step,h)*w*4;
      for (let p=y*w*4, i=offset(y);p<end;p+=4,i+=4) {
        for (let c=0;c<3;c++) data[p+c]+=intensity*(result[i+c]-data[p+c]);
      }
    }
    const ptr = engine._malloc(768*768*4);
    if (!ptr) throw new Error('内存不足，请选择较小的导出尺寸');
    try {
      for (let y=0;y<h;y+=step) {
        for (let x=0;x<w;x+=step) {
          const left = Math.max(0,x-halo), top = Math.max(0,y-halo);
          const tw = Math.ceil((Math.min(w,x+step+halo)-left)/block)*block;
          const th = Math.ceil((Math.min(h,y+step+halo)-top)/block)*block;
          const copy = Math.min(w-left,tw);
          const heap = engine.HEAPU8;
          for (let j=0;j<th;j++) {
            const start = (Math.min(h-1,top+j)*w+left)*4;
            const dest = ptr+j*tw*4;
            heap.set(data.subarray(start,start+copy*4),dest);
            // Pixel art must have complete cells, including on the right/bottom.
            for (let k=copy;k<tw;k++) heap.copyWithin(dest+k*4,dest+(copy-1)*4,dest+copy*4);
          }
          const status = engine._creative(ptr,tw,th,effect.code,left,top,edge);
          if (status) throw new Error('滤镜处理失败，请切换效果或选择较小尺寸');
          const size = Math.min(step,w-x)*4;
          for (let j=y;j<Math.min(y+step,h);j++) {
            const pos = ptr+((j-top)*tw+x-left)*4;
            // Native allocations can grow Wasm memory and replace the heap view.
            result.set(engine.HEAPU8.subarray(pos,pos+size),offset(j)+x*4);
          }
          if (!worker) await new Promise(resolve=>setTimeout(resolve,0));
        }
        if (rolling && y>=step) blendRow(y-step);
        if (rolling && y+step>=h) blendRow(y);
      }
    } finally { engine._free(ptr); }
    return rolling ? null : result;
  }

  function same(a,b) {
    if (a.length!==b.length) return false;
    for (let i=0;i<a.length;i++) if (a[i]!==b[i]) return false;
    return true;
  }
  function create() {
    // Keep one 560px slider draft alongside the clear preview. A draft must
    // not evict the clear result needed again when the user lifts their finger.
    const previews = new Map();
    async function apply(image, settings) {
      const {creative:id='none',intensity=80} = settings;
      if (id==='none' || intensity===0) return image;
      const effect = filters.find(item=>item.id===id);
      if (!effect || !Number.isInteger(intensity) || intensity<0 || intensity>100) {
        throw new Error('滤镜参数无效，请重新选择');
      }
      const {width,height,data} = image;
      const edge = Math.max(width,height);
      const slot = edge<=560 ? 'draft' : 'clear';
      const cache = previews.get(slot);
      let filtered;
      if (cache && cache.id===id && cache.width===width && same(data,cache.original)) filtered=cache.filtered;
      else {
        if (edge>1180) previews.clear();
        else previews.delete(slot);
        filtered = await render(image,effect,intensity/100);
        if (!filtered) return image;
        if (edge<=1180) previews.set(slot,{id,width,original:data.slice(),filtered});
      }
      const amount = intensity/100;
      for (let i=0;i<data.length;i+=4) for (let c=0;c<3;c++) {
        const p = i+c;
        data[p] += amount*(filtered[p]-data[p]);
      }
      return image;
    }
    return {apply};
  }
  globalThis.GYCreative = {create};
})();

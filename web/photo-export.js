// Export original files independently of the darkroom JPEG renderer.
(() => {
  'use strict';
  const block = 192 * 1024;
  const native = window.GuangyuPhotos;
  let active, serial = 0, pending;

  // Only one block is in flight. A stale Android callback must never advance another photo.
  function request(op, args = {}) {
    return new Promise((resolve,reject) => {
      const id = ++serial;
      pending = {id, resolve, reject};
      try { native.request(id, op, JSON.stringify(args)); }
      catch { pending = null; reject(new Error('无法连接系统存储，请重新打开光屿')); }
    });
  }
  function reply(id, raw) {
    if (!pending || pending.id !== id) return;
    const {resolve, reject} = pending;
    pending = null;
    try {
      const result = JSON.parse(raw);
      if (result.error) reject(new Error(result.error));
      else resolve(result.value);
    } catch { reject(new Error('无法确认保存结果，请检查设备中的照片')); }
  }
  function encode(blob) {
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reader.onabort = () => reject(new Error('读取原图失败'));
      reader.readAsDataURL(blob);
    });
  }
  function download(name, file) {
    const link = document.createElement('a');
    const url = typeof file === 'string' ? file : URL.createObjectURL(file);
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    if (typeof file !== 'string') setTimeout(()=>URL.revokeObjectURL(url), 30000);
  }
  async function save(photo, progress) {
    const sample = /^assets\/photos\/[ps]\d+-\d+\.webp$/.test(photo.src || '');
    const name = sample ? photo.src.split('/').pop() : photo.name || 'Guangyu';
    let file;
    if (sample) {
      if (!native) return download(name, photo.src);
      const response = await fetch(photo.src);
      if (!response.ok) throw new Error('无法读取示例原图');
      file = await response.blob();
    } else {
      file = await library.full(photo.id);
    }
    if (!file?.size) throw new Error('原图不可用');
    if (!native) return download(name, file);
    const failed = '无法写入照片，请检查剩余存储空间';
    try {
      if (!await request('begin',{name, type:file.type, size:file.size})) throw new Error(failed);
      for (let offset = 0; offset < file.size; offset += block) {
        const chunk = file.slice(offset, offset + block);
        const data = await encode(chunk);
        if (!await request('append',{data})) throw new Error(failed);
        progress((offset + chunk.size) / file.size);
      }
      const result = await request('finish');
      if (result === 'cancelled') return false;
      if (result !== 'saved') throw new Error(failed);
      return true;
    } catch (error) {
      try { native.abort(); } catch {}
      throw error;
    }
  }

  function open(photos) {
    if (active || !photos.length) return;
    const total = photos.length;
    // Android saves RAW originals through the document picker so their
    // extensions survive on devices whose photo library lacks a RAW MIME map.
    const raw = native ? photos.filter(photo => GYRaw.is(photo)).length : 0;
    const gallery = !!native?.album();
    const album = gallery && raw < total;
    const mixed = album && raw > 0;
    const dialog = document.createElement('dialog');
    dialog.className = 'photo-export';
    dialog.setAttribute('aria-labelledby','pe-title');
    dialog.setAttribute('aria-describedby','pe-info');
    dialog.innerHTML = '<div class="pe-header"><span class="pe-symbol"></span><div><h2 id="pe-title"></h2><p class="pe-count"></p></div></div>' +
      '<div class="pe-photo"><img alt=""><div><b></b><span></span></div></div>' +
      '<progress aria-label="原图保存进度" hidden></progress><p id="pe-info" role="status"></p>' +
      '<div class="pe-actions"></div>';
    const $ = s => dialog.querySelector(s);
    const meter = $('progress'), info = $('#pe-info'), controls = $('.pe-actions');
    let remaining = photos.slice(), completed = 0, busy = false, stop = false;
    const button = (action, label, primary = false) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.dataset.export = action;
      el.textContent = label;
      el.className = primary ? 'primary' : 'soft';
      controls.append(el);
      return el;
    };
    function heading(symbol,title,caption) {
      $('.pe-symbol').innerHTML = icon(symbol,24);
      $('#pe-title').textContent = title;
      $('.pe-count').textContent = caption;
    }
    function preview(photo, caption) {
      $('.pe-photo img').src = photo.thumb || photo.src;
      $('.pe-photo b').textContent = photo.name;
      $('.pe-photo span').textContent = caption;
    }
    function back() {
      if (busy) {
        stop = true;
        const cancel = $('[data-export=cancel]');
        cancel.disabled = true;
        cancel.textContent = '正在完成当前照片…';
        return true;
      }
      dialog.close();
      dialog.remove();
      document.documentElement.classList.remove('pe-lock');
      active = null;
      return true;
    }
    function finish(reason) {
      busy = false;
      meter.hidden = true;
      dialog.dataset.saved = String(completed);
      controls.textContent = '';
      const summary = native ? '已保存 ' + completed + ' 张' : '已请求下载 ' + completed + ' 张';
      if (remaining.length) {
        heading('download',reason ? '有照片未能保存' : '已停止保存',summary + ' · 剩余 ' + remaining.length + ' 张');
        preview(remaining[0], '尚未保存');
        info.textContent = reason || '已完成的照片会保留，继续时只处理未保存的照片。';
        button('done','完成');
        button('retry',reason ? '重试未保存项' : '继续保存',true).focus();
      } else {
        heading('check',summary,mixed ? 'RAW 原片 · ' + raw + ' 张' : album ? '系统相册 · Guangyu' : native ? '已保存到所选位置' : '请查看浏览器下载记录');
        $('.pe-photo').hidden = true;
        info.textContent = mixed ? 'RAW 原片已保存到所选位置，其他照片在系统相册的 Guangyu 相簿。' :
          album ? '可在系统相册的 Guangyu 相簿或文件管理器的 Pictures/Guangyu 文件夹中查看。' :
          native ? '光屿内的原图已保留。' : '若浏览器拦截了多文件下载，请允许下载或逐张保存。';
        button('done','完成',true).focus();
      }
    }
    async function run() {
      if (busy) return;
      busy = true;
      stop = false;
      const queue = remaining;
      remaining = [];
      meter.max = total;
      meter.value = completed;
      meter.hidden = false;
      controls.textContent = '';
      button('cancel','完成当前照片后停止').focus();
      let failure = '';
      for (const [i,photo] of queue.entries()) {
        heading('download',native ? '正在保存原图' : '正在下载原图','第 ' + (i+1) + ' / ' + queue.length + ' 张');
        info.textContent = !native ? '正在请求浏览器下载原图。' : gallery && !GYRaw.is(photo) ?
          '正在写入 Pictures/Guangyu，请保持光屿打开。' : '请在系统窗口选择保存位置。';
        preview(photo, '原始文件 · 不重新压缩');
        let cancelled = false;
        try {
          const result = await save(photo, fraction=>{
            meter.value = completed + fraction * .98;
          });
          if (result === false) cancelled = true;
          else completed++;
        } catch (error) {
          if (!failure) failure = error.message || '无法保存照片，请检查存储空间';
          remaining.push(photo);
        }
        meter.value = completed;
        if (stop || cancelled) {
          remaining = remaining.concat(queue.slice(cancelled ? i : i+1));
          break;
        }
      }
      finish(failure);
    }
    const title = album && !mixed ? '保存到系统相册' : native ? '保存原图到本机' : '下载原图';
    heading('download',title, total + ' 张照片 · 原始画质');
    preview(photos[0], mixed ? 'RAW 逐张选择位置，其他存入系统相册' : raw ? 'RAW 原片逐张选择保存位置' :
      album ? 'Pictures/Guangyu' : native ? '逐张选择保存位置' : '浏览器下载');
    info.textContent = '保存的副本会保留原文件中的拍摄信息，可能包含位置。副本不受光屿应用锁保护。';
    button('cancel','取消');
    button('confirm',native ? '保存原图' : '下载原图',true);
    dialog.onclick = e=>{
      e.stopPropagation();
      const action = e.target.closest('button')?.dataset.export;
      if (action === 'cancel' || action === 'done') back();
      else if (action === 'confirm' || action === 'retry') run();
    };
    dialog.oncancel = e=>{ e.preventDefault(); back(); };
    active = {back};
    document.documentElement.classList.add('pe-lock');
    document.body.append(dialog);
    dialog.showModal();
  }
  window.photoExport = {open,reply,back:()=>active?.back() || false,isOpen:()=>!!active};
})();

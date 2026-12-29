(() => {
  'use strict';
  const key = 'gy:card';
  const fallback = 'assets/avatar.webp';
  const source = value => /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(value || '');
  const identity = ['name', 'gear', 'style', 'city', 'status', 'delivery', 'booking', 'homepage'];
  const details = ['channelName', 'contact', 'payload'];
  function info() {
    return saved ? Object.fromEntries(identity.map(field => [field, saved[field] || ''])) : null;
  }
  function cleanChannel(item) {
    if (!source(item.picture)) item.picture = '';
    if (item.mode !== 'custom') item.payload = '';
    if (item.mode !== 'upload') { item.picture = ''; item.decoded = ''; item.clean = false; }
    return item;
  }
  let saved = null, session = null, exporting = false;
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (value && typeof value.name === 'string') {
      // The first channel retains the original top-level fields for pre-upgrade cards.
      saved = cleanChannel(value);
      if (!source(saved.avatar)) saved.avatar = '';
      saved.channels = Array.isArray(value.channels)
        ? value.channels.filter(row => row && typeof row === 'object').slice(0, 3).map(cleanChannel) : [];
    }
  } catch { /* The editor can create a new card if storage is unavailable. */ }

  function image(src) {
    const img = new Image();
    img.src = src;
    return img.decode().then(() => img);
  }

  // Flatten photos without EXIF or other embedded metadata. A QR screenshot must not be cropped.
  async function normalize(file, avatar) {
    const url = URL.createObjectURL(file);
    try {
      const img = await image(url);
      const { naturalWidth: w, naturalHeight: h } = img;
      const a = avatar ? Math.min(w, h) : w, b = avatar ? a : h;
      const ratio = Math.min(1, (avatar ? 420 : 1280) / Math.max(a, b));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(a * ratio));
      canvas.height = Math.max(1, Math.round(b * ratio));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, (w - a) / 2, (h - b) / 2, a, b, 0, 0, canvas.width, canvas.height);
      if (!avatar) {
        const png = canvas.toDataURL('image/png');
        if (png.length < 1250000) return png;
      }
      return canvas.toDataURL('image/webp', avatar ? .92 : .97);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function code(data) {
    if (data.mode === 'upload') {
      if (!data.picture) throw new Error('请选择一张二维码图片');
      return data.clean && data.decoded ? photoQR.generate(data.decoded) : data.picture;
    }
    if (data.mode === 'custom') return photoQR.generate(data.payload);
    if (!data.contact) throw new Error('请填写联系方式，或切换到其他二维码来源');
    return photoQR.generate(data.contact);
  }

  // The preview and the PNG share the same pixels, including text wrapping and QR quiet zone.
  function paint(canvas, data, banner, avatarImage, qrImage) {
    const css = getComputedStyle(document.documentElement);
    const color = name => css.getPropertyValue('--' + name).trim();
    const paper = color('paper'), accent = color('blue'), ink = color('ink'), muted = color('muted');
    const ctx = canvas.getContext('2d');
    const text = (str, x, y, size, fill, weight = 500, align = 'left') => {
      ctx.textAlign = align;
      ctx.fillStyle = fill;
      ctx.font = `${weight} ${size}px sans-serif`;
      ctx.fillText(str, x, y);
    };
    // Measure the wrapped content before positioning stacked labels and values.
    function wrap(value, max, size, weight, lines) {
      const chars = Array.from(value);
      let rows;
      for (; size > 18; size--) {
        ctx.font = `${weight} ${size}px sans-serif`;
        rows = [''];
        for (const char of chars) {
          const i = rows.length - 1;
          if (ctx.measureText(rows[i] + char).width > max) rows.push(char);
          else rows[i] += char;
        }
        if (rows.length <= lines) break;
      }
      return { rows, size, height: size * 1.14 * rows.length };
    }
    function fitted(value, x, y, max, size, fill, weight, center = false) {
      const fit = wrap(value, max, size, weight, 2);
      fit.rows.forEach((row, i) => text(row, x, y + (i - (fit.rows.length - 1) / 2) * fit.size * 1.14,
        fit.size, fill, weight, center ? 'center' : 'left'));
    }
    function circle(x, y, r, fill) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    }
    const width = canvas.width;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, width, canvas.height);
    ctx.drawImage(banner, 0, 0, width, 360);
    ctx.textBaseline = 'middle';
    text('✦', 62, 87, 53, color('title-ink'));
    text('P H O T O G R A P H E R', 124, 90, 25, color('title-ink'), 700);
    circle(165, 365, 113, paper);
    ctx.save();
    circle(165, 365, 103);
    ctx.clip();
    ctx.drawImage(avatarImage, 62, 262, 206, 206);
    ctx.restore();
    fitted(data.name || '摄影师名称', 303, 435, 710, 59, ink, 750);
    const fields = [['设备', data.gear], ['风格', data.style]].filter(([,v]) => v);
    fields.forEach(([label, value], i) => {
      const y = 585 + (i - (fields.length - 1) / 2) * 106;
      text(label, 74, y, 37, accent, 600);
      fitted(value, 205, y, 803, 39, color('secondary'), 500);
    });
    const line = fields.length ? 595 + fields.length * 62 : 535;
    ctx.strokeStyle = color('line');
    ctx.lineWidth = 4; ctx.setLineDash([12, 11]);
    ctx.beginPath(); ctx.moveTo(64, line); ctx.lineTo(1016, line); ctx.stroke(); ctx.setLineDash([]);
    const booking = [['城市', data.city, 1], ['约拍', data.status, 1], ['预计返片', data.delivery, 2], ['约拍说明', data.booking, 3]]
      .filter(([, value]) => value)
      .map(([label, value, lines]) => ({ label, ...wrap(value, 464, 36, 550, lines) }));
    const square = Math.min(booking.length ? 442 : 532, 1228 - line - 55);
    const center = booking.length ? 795 : width / 2;
    const top = line + (1228 - line - square) / 2;
    const gap = (1218 - line - booking.reduce((sum, row) => sum + row.height + 38, 0)) / (booking.length + 1);
    let y = line + gap;
    for (const row of booking) {
      text(row.label, 74, y + 14, 29, accent, 650);
      y += 38;
      row.rows.forEach((value, i) => text(value, 74, y + (i + .5) * row.size * 1.14, row.size, ink, 550));
      y += row.height + gap;
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(center - square / 2, top, square, square);
    if (qrImage) {
      const original = data.mode === 'upload' && !data.clean;
      const scale = (square - (original ? 24 : 0)) / Math.max(qrImage.width, qrImage.height);
      const w = Math.round(qrImage.width * scale), h = Math.round(qrImage.height * scale);
      ctx.imageSmoothingEnabled = original;
      ctx.drawImage(qrImage, Math.round(center - w / 2), Math.round(top + (square - h) / 2), w, h);
      ctx.imageSmoothingEnabled = true;
    } else {
      ctx.fillStyle = color('surface');
      ctx.fillRect(center - square / 2, top, square, square);
      text('二维码预览', center, top + square / 2, 35, muted, 500, 'center');
    }
    const caption = [data.channelName, data.contact].filter(Boolean).join(' · ');
    fitted(caption || '扫码联系我', 540, 1270, 944, 43, ink, 600, true);
    ctx.fillStyle = color('accent');
    ctx.fillRect(496, 1350, 88, 7);
  }

  function markup() {
    return `<div class="card-bar">
        <button class="icon-btn" data-card="back" aria-label="返回">${icon('back')}</button>
        <h2 id="card-title">摄影师名片</h2>
        <button data-card="preview">预览</button>
        <button class="icon-btn" data-card="close" aria-label="关闭名片">${icon('close')}</button>
      </div>
      <div class="card-channel-list" aria-label="切换联系方式" hidden></div>
      <div class="card-workbench">
        <div class="card-proof">
          <button class="card-print" data-card="zoom" aria-label="放大二维码">
            <canvas width="1080" height="1400" id="card-canvas"></canvas>
          </button>
          <p class="card-tip">${icon('qr',16)}轻点名片放大二维码</p>
        </div>
        <div class="code-display">
          <button data-card="back" aria-label="收起二维码"><img alt="摄影师二维码"></button>
          <h3></h3><p></p>
        </div>
        <form id="card-form" autocomplete="off">
          <div class="card-portrait">
            <label><img alt="头像"><span>${icon('camera',16)}</span>
              <input type="file" accept="image/*" id="card-avatar" aria-label="选择头像"></label>
            <div><button type="button" data-card="avatar">更换头像</button>
              <button type="button" data-card="reset-avatar">恢复默认</button><small>头像会同步到个人页</small></div>
          </div>
          <label>摄影师名称<input name="name" maxlength="24" required placeholder="你的名字或昵称"></label>
          <label>摄影设备<input name="gear" maxlength="48" placeholder="如 Sony α7 IV · 85mm F1.8"></label>
          <label>作品风格<input name="style" maxlength="40" placeholder="如 日系人像、Cosplay、漫展"></label>
          <details class="card-booking">
            <summary>约拍信息与个人主页</summary>
            <div class="card-location">
              <label>常驻城市<input name="city" maxlength="14" placeholder="如 上海"></label>
              <label>约拍状态<select name="status">
                <option value="">不显示</option><option>接受约拍</option><option>仅互勉</option>
                <option>仅商拍</option><option>档期已满</option><option>暂停约拍</option>
              </select></label>
            </div>
            <label>预计返片<input name="delivery" maxlength="22" placeholder="如 7 个工作日"></label>
            <label>约拍说明<textarea name="booking" maxlength="48" rows="2" placeholder="如 周末可约，联系时请附角色与场地"></textarea></label>
            <label>个人主页<input name="homepage" maxlength="260" inputmode="url" placeholder="输入链接，自动生成独立二维码"></label>
          </details>
          <div class="card-channel-head"><b>联系渠道</b>
            <button type="button" data-card="add-channel">+ 添加渠道</button></div>
          <div class="card-edit-channels"></div>
          <label>渠道名称<input name="channelName" maxlength="10" placeholder="如 微信、小红书（选填）"></label>
          <label>联系方式<input name="contact" maxlength="60" placeholder="微信号、邮箱或手机号"></label>
          <fieldset><legend>二维码来源</legend>
            <div class="card-modes">
              <button type="button" data-mode-choice="auto">联系方式</button>
              <button type="button" data-mode-choice="custom">文字或链接</button>
              <button type="button" data-mode-choice="upload">上传图片</button>
            </div>
            <div data-source="auto"><small>扫码后显示上方内容。想让对方直接加微信，请上传个人二维码。</small></div>
            <div data-source="custom"><textarea name="payload" rows="2" maxlength="600" placeholder="输入要编码的文字或链接" aria-label="二维码内容"></textarea></div>
            <div data-source="upload">
              <label class="card-upload">${icon('upload',18)}<span>选择二维码图片</span>
                <input type="file" accept="image/*" id="card-picture" aria-label="上传二维码图片"></label>
              <label class="card-clean"><input type="checkbox" name="clean">提取并重绘为黑白二维码</label>
              <small class="picture-hint"></small>
            </div>
          </fieldset>
          <button type="button" data-card="remove-channel">移除此渠道</button>
          <button type="button" data-card="delete">删除名片</button>
        </form>
      </div>
      <p class="card-message" role="status"></p>
      <div class="card-footer">
        <button type="button" class="soft" data-card="edit">${icon('edit',18)}编辑名片</button>
        <button type="button" class="primary" data-card="export">${icon('download',19)}保存图片</button>
        <button type="button" class="soft" data-card="resume">继续编辑</button>
        <button type="submit" class="primary" form="card-form" data-card="save">保存名片</button>
      </div>
      <div class="card-confirm"><p>删除名片和自定义头像？已导出的图片会保留。</p>
        <button class="soft" data-card="resume">取消</button>
        <button class="primary red" data-card="confirm">确认删除</button>
      </div>`;
  }

  function open({ art, initialName = '', onUpdate, onClose, readOnly = false }) {
    if (session || (readOnly && !saved)) return false;
    const shell = document.createElement('dialog');
    shell.className = 'card-shell';
    shell.setAttribute('aria-labelledby', 'card-title');
    shell.innerHTML = markup();
    const $ = selector => shell.querySelector(selector);
    const form = $('#card-form');
    const field = key => form.elements.namedItem(key);
    const canvas = $('#card-canvas');
    const message = $('.card-message');
    const exportButton = $('[data-card=export]');
    if (readOnly) {
      shell.classList.add('card-public');
      shell.querySelectorAll('#card-form, .card-footer, .card-confirm, [data-card=preview]').forEach(el => el.remove());
    }
    const banner = image(art);
    let data, timer, revision = 0, exportRevision, busy = false, returnTo = 'show';
    const mode = () => shell.dataset.mode;
    let active = 0;
    const channel = (i = active) => i < 0
      ? { channelName: '个人主页', mode: 'custom', payload: data.homepage, contact: '扫码查看主页' }
      : i === 0 ? data : data.channels[i - 1];
    const labelOf = i => channel(i).channelName || (i ? '渠道 ' + (i + 1) : '主要联系');
    function tabs() {
      const editing = mode() === 'edit';
      const list = $('.card-channel-list');
      const ids = [0, ...data.channels.map((_, i) => i + 1)];
      if (data.homepage && !editing) ids.push(-1);
      list.hidden = editing || mode() === 'delete' || ids.length < 2;
      const target = editing ? $('.card-edit-channels') : list;
      if (editing) {
        target.hidden = ids.length < 2;
        $('[data-card=add-channel]').hidden = ids.length === 4;
        $('[data-card=remove-channel]').hidden = active < 1;
      }
      target.textContent = '';
      for (const i of ids) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.channel = String(i);
        button.setAttribute('aria-pressed', String(active === i));
        button.textContent = labelOf(i);
        target.append(button);
      }
      const chosen = target.querySelector('[aria-pressed=true]');
      if (chosen) target.scrollLeft = chosen.offsetLeft - 3;
    }

    function syncControls() {
      if (readOnly || active < 0) return;
      const source = channel();
      const upload = source.mode === 'upload';
      shell.querySelectorAll('[data-mode-choice]').forEach(button =>
        button.setAttribute('aria-pressed', String(button.dataset.modeChoice === source.mode)));
      shell.querySelectorAll('[data-source]').forEach(row => row.hidden = row.dataset.source !== source.mode);
      const img = $('.card-portrait img');
      img.src = data.avatar || fallback;
      $('[data-card=reset-avatar]').hidden = !data.avatar;
      $('[data-card=delete]').hidden = !saved;
      field('contact').required = source.mode === 'auto';
      field('payload').required = source.mode === 'custom';
      $('.card-upload span').textContent = source.picture ? '更换二维码图片' : '选择二维码图片';
      $('.card-clean').hidden = !source.decoded;
      field('clean').checked = !!source.clean;
      let hint = '仅在本机识别，建议使用清晰的方形图片。';
      if (upload && source.picture) {
        hint = source.clean ? '识别内容为「' + source.decoded + '」' :
          (source.decoded ? '' : '未能提取二维码。') + '将展示整张原图，请确认图片中的内容可以公开。';
      }
      $('.picture-hint').textContent = hint;
    }
    function loadChannel() {
      if (readOnly || active < 0) return;
      for (const key of details) field(key).value = channel()[key] || '';
      syncControls();
    }
    function loadDraft(index = 0) {
      active = index;
      data = saved ? { ...saved, channels: saved.channels.map(row => ({...row})) }
        : { name: initialName === '光影手记' ? '' : initialName, mode: 'auto', channels: [] };
      if (readOnly) return;
      for (const key of identity) field(key).value = data[key] || '';
      loadChannel();
    }
    function updateText() {
      for (const key of identity) data[key] = field(key).value.trim();
      if (active >= 0) for (const key of details) channel()[key] = field(key).value.trim();
    }
    function validate() {
      updateText();
      if (!data.name) throw new Error('请填写摄影师名称');
      for (let i = 0; i <= data.channels.length; i++) {
        try { code(channel(i)); }
        catch (error) {
          if (i !== active) {
            active = i;
            loadChannel();
            tabs();
            draw();
          }
          throw new Error((data.channels.length ? labelOf(i) + ' · ' : '') + error.message);
        }
      }
    }
    function setBusy(value) {
      busy = value;
      shell.querySelectorAll('[data-card=save],[data-card=preview],input[type=file],[data-mode-choice],[data-card=reset-avatar],[data-channel],[data-card=add-channel],[data-card=remove-channel]')
        .forEach(el => el.disabled = value);
    }
    async function draw() {
      const id = ++revision;
      clearTimeout(timer);
      const view = channel();
      let url;
      try { url = code(view); }
      catch { url = ''; }
      exportButton.disabled = true;
      $('.card-print').disabled = true;
      try {
        const [artwork, avatar, qr] = await Promise.all([banner, image(data.avatar || fallback), url ? image(url) : null]);
        if (revision !== id || !shell.open) return;
        paint(canvas, { ...data, ...view }, artwork, avatar, qr);
        const text = [...identity.map(key => data[key]), view.channelName, view.contact].filter(Boolean).join('，');
        $('.card-print').setAttribute('aria-label', text + '，放大二维码');
        if (qr) $('.code-display img').src = url;
        $('.code-display h3').textContent = data.name;
        $('.code-display p').textContent = [view.channelName, view.contact].filter(Boolean).join(' · ');
        $('.card-print').disabled = !url || mode() === 'edit';
        exportButton.disabled = !url || exporting;
      } catch {
        if (revision === id) message.textContent = '无法生成名片预览，请重新选择图片';
      }
    }
    function show(next) {
      if (next === 'edit') {
        if (active < 0) active = 0;
        loadChannel();
      }
      shell.dataset.mode = next;
      tabs();
      message.textContent = '';
      $('#card-title').textContent = ({edit: saved ? '编辑名片' : '创建摄影名片', preview:'预览名片',
        show:'摄影师名片', zoom:'出示二维码', delete:'删除名片'})[next];
      $('.card-workbench').scrollTop = 0;
      form.scrollTop = 0;
      if (next !== 'zoom' && next !== 'delete') draw();
    }
    function close() {
      clearTimeout(timer);
      revision++;
      shell.close();
      shell.remove();
      document.documentElement.classList.remove('modal');
      session = null;
      onClose?.();
    }
    function back() {
      if (mode() === 'zoom') show(returnTo);
      else if (mode() === 'preview' || mode() === 'delete') show('edit');
      else if (mode() === 'edit' && saved) { loadDraft(); show('show'); }
      else close();
    }
    function savedResult(status) {
      // A delayed Android callback can arrive after a new draft or dialog was opened.
      if (mode() !== 'show') return;
      exportButton.disabled = $('.card-print').disabled;
      if (exportRevision !== revision) return;
      message.textContent = status === 'saved' ? '名片图片已保存' :
        status === 'cancelled' ? '' : '图片保存失败，请检查可用空间后重试';
    }
    function exportImage() {
      if (exporting || mode() !== 'show' || $('.card-print').disabled) return;
      exportRevision = revision;
      const png = canvas.toDataURL('image/png');
      if (window.GuangyuCard?.savePng) {
        exporting = true;
        exportButton.disabled = true;
        message.textContent = '请选择保存位置';
        window.GuangyuCard.savePng(png);
      } else {
        const link = document.createElement('a');
        link.href = png;
        link.download = '光屿-摄影师名片.png';
        link.click();
      }
    }
    async function selectImage(input) {
      const file = input.files[0];
      if (!file || busy) return;
      // Back can discard an edit while a large screenshot is still decoding.
      const draft = data;
      setBusy(true);
      const isAvatar = input.id === 'card-avatar';
      message.textContent = isAvatar ? '正在读取头像…' : '正在本机识别二维码…';
      try {
        const result = await normalize(file, isAvatar);
        if (!shell.open || data !== draft) return;
        if (isAvatar) data.avatar = result;
        else {
          const decoded = await photoQR.scan(file);
          if (!shell.open || data !== draft) return;
          const target = channel();
          target.picture = result;
          target.decoded = decoded && new TextEncoder().encode(decoded).length <= 1024 ? decoded : '';
          target.clean = !!target.decoded;
        }
        message.textContent = '';
        syncControls();
        draw();
      } catch { if (shell.open && data === draft) message.textContent = '无法读取图片，请尝试 JPG 或 PNG 文件'; }
      finally { input.value = ''; setBusy(false); }
    }
    form.oninput = e => {
      if (e.target.type === 'file') return;
      updateText();
      if (e.target.name === 'clean') { channel().clean = e.target.checked; syncControls(); }
      if (e.target.name === 'channelName') tabs();
      message.textContent = '';
      clearTimeout(timer);
      timer = setTimeout(draw, 160);
    };
    form.onchange = e => { if (e.target.type === 'file') selectImage(e.target); };
    form.onsubmit = event => {
      event.preventDefault();
      if (busy || readOnly) return;
      try {
        validate();
        // Clear unused private sources only after the write succeeds, including hidden fields.
        const next = cleanChannel({ ...data, channels: data.channels.map(row => cleanChannel({...row})) });
        localStorage.setItem(key, JSON.stringify(next));
        saved = next;
        loadDraft(active);
        onUpdate?.();
        show('show');
      } catch (error) {
        message.textContent = error instanceof DOMException ? '无法保存，请检查本机存储空间' : error.message;
      }
    };
    shell.onclick = e => {
      e.stopPropagation();
      const button = e.target.closest('button');
      if (!button) return;
      if (button.dataset.channel !== undefined) {
        if (busy) return;
        active = Number(button.dataset.channel);
        loadChannel();
        tabs();
        // Do not display or export the last channel while decoding a new image.
        $('.code-display img').removeAttribute('src');
        $('.code-display p').textContent = '';
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
        message.textContent = '';
        draw();
        return;
      }
      if (readOnly && !['zoom','back','close'].includes(button.dataset.card)) return;
      if (button.dataset.modeChoice) {
        channel().mode = button.dataset.modeChoice;
        syncControls();
        message.textContent = '';
        draw();
        return;
      }
      try {
        switch (button.dataset.card) {
          case 'add-channel': case 'remove-channel':
            if (busy) break;
            if (button.dataset.card === 'add-channel') {
              if (data.channels.length >= 3) break;
              active = data.channels.push({ mode: 'auto', contact: '' });
            } else {
              if (active < 1) break;
              data.channels.splice(active - 1, 1);
              active = 0;
            }
            loadChannel();
            tabs();
            message.textContent = '';
            draw();
            field('channelName').focus();
            break;
          case 'avatar': $('#card-avatar').click(); break;
          case 'reset-avatar': data.avatar = ''; syncControls(); draw(); break;
          case 'preview': validate(); show('preview'); break;
          case 'edit': case 'resume': show('edit'); break;
          case 'zoom': returnTo = mode(); show('zoom'); break;
          case 'export': exportImage(); break;
          case 'delete': if (!busy) show('delete'); break;
          case 'confirm': localStorage.removeItem(key); saved = null; onUpdate?.(); close(); break;
          case 'back': back(); break;
          case 'close': close(); break;
        }
      } catch (error) {
        if (button.dataset.card === 'export') {
          exporting = false;
          savedResult('error');
          if (location.protocol === 'file:' && error.name === 'SecurityError') {
            message.textContent = '浏览器限制本地文件导出，请在光屿 APP 或本地服务器中保存图片。';
          }
        }
        else message.textContent = error.message;
      }
    };
    shell.oncancel = e => { if (e.target === shell) { e.preventDefault(); back(); } };
    session = { back, savedResult };
    document.documentElement.classList.add('modal');
    document.body.append(shell);
    loadDraft();
    show(saved ? 'show' : 'edit');
    shell.showModal();
    return true;
  }

  window.onCardSaved = status => {
    if (!exporting) return;
    exporting = false;
    session?.savedResult(status);
  };
  window.photoCard = { open, info, name: () => saved?.name, avatar: () => saved?.avatar || fallback,
    back() { if (!session) return false; session.back(); return true; } };
})();

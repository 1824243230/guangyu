(() => {
  'use strict';
  const bridge = window.GuangyuWireless;
  const pending = new Map();
  let sequence = 0, active;
  const escape = value => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const modes = [['camera','camera','相机传图'],['remote','focus','遥控拍摄'],['peer','download','接收照片'],['send','upload','发送照片']];
  const sizeLimit = 64 * 1024 * 1024;
  const format = bytes => (bytes / 1048576).toFixed(1) + ' MiB';
  const fingerprint = text => text.replace(/[\s:-]/g, '').toUpperCase();
  const validHost = host => {
    const parts = host.split('.');
    return parts.length === 4 && parts.every(p => /^(0|[1-9]\d{0,2})$/.test(p) && +p < 256) &&
      (parts[0] === '10' || parts[0] === '192' && parts[1] === '168' ||
       parts[0] === '172' && +parts[1] >= 16 && +parts[1] < 32);
  };

  function call(op, args = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, {resolve, reject});
      try { bridge.request(id, op, JSON.stringify(args)); }
      catch { pending.delete(id); reject(new Error('请在光屿 1.5 或更高版本的 Android 应用中使用')); }
    });
  }
  function reply(id, raw) {
    const task = pending.get(id);
    if (!task) return;
    pending.delete(id);
    try {
      const {error, value} = JSON.parse(raw);
      if (error) task.reject(new Error(error));
      else task.resolve(value);
    } catch { task.reject(new Error('接收状态无法读取，请重新开启')); }
  }
  function toBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(new Error('无法读取本地照片'));
      reader.readAsDataURL(blob);
    });
  }
  async function digest(blob) {
    const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
  }

  function open({albums, album, selection, date, updateAlbum, render, view, isLiked, toggleLike, remoteFirst, onEdit}) {
    if (active) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'lan';
    dialog.setAttribute('aria-labelledby','lan-name');
    dialog.innerHTML = `<header><i>${icon('camera',24)}</i><div><h2 id="lan-name">相机与无线传图</h2>
      <small>相机控制 · 局域网同步</small></div>
      <button data-lan="close" class="icon-btn" aria-label="关闭无线传图">${icon('close')}</button></header>
      <div class="lan-tabs">${modes.map(([mode,svg,label]) => `<button data-mode="${mode}">${icon(svg,17)}${label}</button>`).join('')}</div>
      <div class="lan-body"><div class="lan-screen"></div><p class="lan-note" role="status"></p></div>`;
    const $ = s => dialog.querySelector(s);
    // A thumbnail and transfer digest can outlive the original. Keep the ID
    // so we can check that file and repair the exact private record on resend.
    const known = new Map(), existing = [];
    function remember(hash, photo) {
      if (!known.has(hash)) known.set(hash, []);
      known.get(hash).push(photo);
    }
    for (const a of albums) {
      for (const p of [...a.photos].reverse()) {
        if (/^[a-f0-9]{64}$/.test(p.receivedHash)) {
          remember(p.receivedHash, {id:p.id, repairAlbum:a.publish === 'private' ? a.id : null});
        } else existing.push(p.id);
      }
    }
    let bySize, repaired = 0, conflicts = 0;
    let mode = remoteFirst ? 'remote' : album ? 'send' : 'camera';
    let remote, model = remoteFirst ? 'nikon' : 'sony';
    try { model = JSON.parse(localStorage.getItem('gy:cameraModel')) || model; } catch {}
    if (model !== 'nikon') model = 'sony';
    function selectModel(value) {
      model = value === 'nikon' ? 'nikon' : 'sony';
      try { localStorage.setItem('gy:cameraModel',JSON.stringify(model)); } catch {}
    }
    let source = album || albums[0], selected = new Set(selection || []);
    let running = false, starting = false, reading = false, sending = false, scanning = false;
    let timer, serial = 0, destination, received = [], duplicates = 0, target;
    let addr = [], items = [], skipped = 0, problem = null;
    let session = null, liveFrame, sendSummary;
    const title = '无线传图 · ' + date;
    destination = albums.find(a => a.publish === 'private' && a.title === title && a.tags.includes('无线传图'));
    const sessionMode = () => mode === 'camera';
    function message(text = '', error = false) {
      $('.lan-note').textContent = text;
      $('.lan-note').classList.toggle('lan-error',error);
      if (text && error) $('.lan-note').scrollIntoView({block:'nearest'});
    }
    function stop() {
      ++serial;
      clearTimeout(timer);
      bridge?.stop();
      session = null;
      running = false;
    }
    function back() {
      if (window.viewer?.isOpen()) return viewer.back();
      if (reading) { message('正在处理照片，完成后即可关闭'); return true; }
      if (remote?.back()) return true;
      remote?.dispose();
      stop();
      dialog.close();
      dialog.remove();
      document.documentElement.classList.remove('modal');
      document.removeEventListener('visibilitychange',visibility);
      active = null;
      if (received.length) render();
      return true;
    }
    function visibility() {
      if (remote) return remote.visibility();
      if (!document.hidden || !running && !sending && !starting) return;
      stop();
      if (sending) return message('已暂停发送。' + sendSummary() + '未确认的照片已保留选择，请核对后再同步。');
      if (!reading) showReceiver();
      message('已暂停传图，请保持光屿在前台。已收到的原图保留在本机。');
    }
    function tabs() {
      const busy = running || starting || reading || sending;
      for (const button of dialog.querySelectorAll('[data-mode]')) {
        button.setAttribute('aria-pressed',String(button.dataset.mode === mode));
        button.disabled = busy;
      }
      if (mode === 'camera' || mode === 'peer') {
        for (const field of dialog.querySelectorAll('#lan-ip,#lan-dest,#lan-private,#camera-model,[data-lan=refresh]')) {
          field.disabled = busy;
        }
        const start = $('[data-lan=start]');
        if (start) start.disabled = busy || !addr.length || sessionMode() && !$('#lan-private')?.checked;
      }
    }
    const options = (list, choice) => list.map(a =>
      `<option value="${escape(a.id)}" ${choice?.id === a.id ? 'selected' : ''}>${escape(a.title)}（${a.photos.length}）</option>`).join('');
    function instructions() {
      if (model === 'nikon') return `<details class="lan-guide"><summary>尼康相机菜单怎么设置？</summary>
        <ol><li>先结束遥控连接。在「网络 → 连接到 FTP 服务器 → 网络设定」创建配置文件，搜索并加入同一私人 Wi-Fi。</li>
        <li>选 FTP，输入光屿显示的 IP、端口 2121、用户和临时密码，目标选「主文件夹」。</li>
        <li>编辑配置文件的 FTP 设定。开启 PASV 模式，关闭匿名登录和代理。配置文件名变绿后先试传一张。</li>
        <li>在「选项」关闭「上传后删除」，将「上传 RAW+JPEG 为」设为仅 JPEG。确认收到照片后再开启「自动上传」。</li></ol>
        <p>尼康未提供第三方 FTP 支持。如连接失败，请使用尼享 SnapBridge 下载，或试用遥控拍摄中的 JPEG 回传。</p></details>`;
      return `<details class="lan-guide"><summary>相机菜单怎么设置？</summary>
        <ol><li>相机连上同一私人热点，照片格式选 JPEG 或 RAW &amp; JPEG。</li>
        <li>在 MENU → 网络 → FTP 传输 → FTP 传输功能 → 服务器设置，选一个空闲服务器。</li>
        <li>主机名称填光屿显示的 IP，端口 2121。安全协议选「关」，被动模式选「开」，指定目录留空，目录层级选「标准」。填好用户和临时密码。</li>
        <li>开启 FTP 功能。RAW+J/H 传输目标选「JPEG 和 HEIF」。可单张发送，或开启「自动 FTP 传输」，静态影像选「全部」或「仅保护」。</li></ol>
        <p>本版只收 JPEG。RAW 保留在相机卡中。拍摄结束后，请关闭相机 FTP 功能。</p></details>`;
    }
    function showReceiver() {
      const camera = sessionMode();
      const live = running && session;
      const setup = `${camera ? cameraRemote.models(model,!!live) : '<h3>在这台设备上接收</h3>'}
        ${camera && model==='nikon' ? '<p class="lan-alert">尼康 FTP 实验兼容 · 先关闭机身「上传后删除」，仅发送 JPEG。</p>' : ''}
        <p>${camera ? '边拍边传 JPEG。建议红米开私人热点，平板和相机都连接该热点，在平板上开启接收。' :
          '另一台设备打开「发送照片」，拍摄配对二维码，再输入 6 位配对码。原图通过 TLS 加密传输。'}</p>
        <label>本机地址<div class="lan-row"><select id="lan-ip" aria-label="本机地址" ${live?'disabled':''}>
          ${addr.length ? addr.map(a => `<option value="${escape(a.ip)}" ${live?.ip===a.ip?'selected':''}>${escape(a.ip)} · ${escape(a.name)}</option>`).join('') :
            '<option value="">未找到局域网地址</option>'}</select>
          ${live?'':'<button class="soft" data-lan="refresh">刷新</button>'}</div></label>
        <label>保存到<select id="lan-dest" ${live?'disabled':''}><option value="">新建「${title}」</option>
          ${options(albums.filter(a=>a.publish==='private'),destination)}</select></label>
        ${camera ? instructions() : ''}`;
      let action;
      if (!bridge) {
        action = '<p class="lan-alert">请在 Android 安装包中使用无线传图。网页预览不会开启接收服务。</p>';
      } else if (live) {
        action = camera ? `<div class="lan-credentials"><span>主机名称<b>${escape(live.ip)}</b></span><span>端口<b>${live.port}</b></span>
          <span>用户<b>${escape(live.user)}</b></span><span>临时密码<b>${escape(live.password)}</b></span></div>
          <p>${model==='nikon'?'FTP · PASV 开 · 主文件夹':'被动模式开 · 安全协议关'} · 仅限私人热点</p>` :
          `<img class="lan-qr" alt="设备配对二维码" src="${photoQR.generate('GY1|'+live.ip+'|'+live.fingerprint)}">
          <div class="lan-code"><small>临时配对码</small><strong>${live.pin.slice(0,3)} ${live.pin.slice(3)}</strong></div>
          <p>手动配对指纹 <b>${live.fingerprint.slice(0,16).match(/.{4}/g).join(' ')}</b></p>`;
        action = `<div class="lan-live"><i></i><b id="lan-time">接收中</b></div>${action}
          <p id="lan-status" role="status">等待连接</p>
          <button class="soft lan-main" data-lan="stop">停止接收</button>`;
      } else {
        action = `${camera ? `<div class="lan-alert">普通 FTP 会明文传输密码和照片。请勿在展馆公共 Wi-Fi 使用。
          <label><input type="checkbox" id="lan-private">已连接自己管理的私人热点或局域网</label></div>` :
          `<div class="lan-motif">${icon('qr',50)}<b>扫码配对</b><p>开启后在此显示临时配对信息</p></div>`}
          <button class="primary lan-main" data-lan="start" ${!addr.length||camera?'disabled':''}>
            ${icon(camera?'camera':'download',19)}${camera?'开启相机接收':'显示配对码'}</button>
          <p>保持此页在前台，30 分钟后自动关闭。仅允许写入，单张最多 64 MiB。</p>`;
      }
      $('.lan-screen').innerHTML = `<div class="lan-columns"><section>${setup}</section>
        <section class="lan-card">${action}</section></div><div id="lan-inbox"></div>`;
      tabs();
      inboxSummary();
    }
    function inboxSummary() {
      const box = $('#lan-inbox');
      if (!box) return;
      const count = skipped + duplicates;
      box.innerHTML = `<div class="lan-row"><b>本次已入库 ${received.length} 张</b>
        <small>跳过 ${count} · 待入库 ${items.length}</small></div>
        ${repaired ? `<small>其中 ${repaired} 张已补回原私密相册。</small>` : ''}
        ${conflicts ? `<small>${conflicts} 张本机原图内容不符，已保留旧文件，另存校验通过的新图。</small>` : ''}
        ${received.length ? `<div class="lan-strip">${received.slice(-5).reverse().map((p,i)=>`<button data-frame="${received.length-1-i}"><img src="${escape(p.thumb)}" alt="${escape(p.name)}"></button>`).join('')}
        <button class="soft" data-lan="view">${running?'停止并查看':'查看相册'}</button></div>
        <small>点击缩略图放大。停在最后一张会跟随新片，放大检查时暂停跟随。</small>` : ''}
        ${problem?`<p class="lan-error">${escape(problem.message)}</p>`:''}
        ${items.length && !reading && (!running || problem) ? `<div class="lan-row"><button class="soft" data-lan="resume">继续入库</button>
        <button class="danger" data-lan="discard">移除首张暂存</button></div><small>下一张 · ${escape(items[0].name)} · ${format(items[0].size)}</small>` : ''}`;
    }
    async function refresh() {
      if (!bridge) return;
      const turn = ++serial;
      const addresses = await call('addresses');
      const state = await call('state');
      if (turn !== serial || mode === 'send') return;
      addr = addresses;
      items = state.items;
      showReceiver();
      message(addr.length ? '' : '请先连接私人 Wi-Fi 或开启手机热点，再点「刷新」。');
    }
    async function start() {
      const ip = $('#lan-ip').value;
      const privateNetwork = !!$('#lan-private')?.checked;
      if (!ip || sessionMode() && !privateNetwork || !bridge) return;
      starting = true;
      const turn = ++serial;
      tabs();
      message('正在开启本机接收…');
      try {
        const hashes = [];
        if (!sessionMode() && known.size) {
          // Bound work before showing the QR code. Remaining files are checked
          // on arrival. Never tell the sender to skip based on metadata alone.
          const budget = {files:128, bytes:sizeLimit};
          for (const hash of known.keys()) {
            if (!budget.files || !budget.bytes) break;
            if ((await checkLocal(hash, undefined, budget)).duplicate) hashes.push(hash);
            if (turn !== serial) return;
          }
        }
        const data = await call('start',{ip,mode,privateNetwork,known:hashes});
        if (turn !== serial) return;
        session = data;
        running = true;
        skipped = 0;
        problem = null;
        message();
        showReceiver();
        poll(turn);
      } finally {
        starting = false;
        tabs();
      }
    }
    // Only hash manual imports of the matching size. A missing key is
    // unrelated to the new transfer, whereas a failed database read must abort.
    async function findManualMatch(item) {
      if (!bySize) {
        const index = new Map();
        for (const id of existing) {
          const file = await library.full(id,{allowMissing:true});
          if (!file) continue;
          if (!index.has(file.size)) index.set(file.size,[]);
          index.get(file.size).push(id);
        }
        bySize = index;
      }
      for (const id of bySize.get(item.size) || []) {
        const file = await library.full(id,{allowMissing:true});
        if (!file) continue;
        const hash = await digest(file);
        if (!known.has(hash)) remember(hash,{id});
      }
      bySize.delete(item.size);
    }
    async function checkLocal(hash, size, budget) {
      let missing, conflict = false;
      for (const photo of known.get(hash) || []) {
        if (budget && !budget.files) break;
        if (budget) budget.files--;
        const file = await library.full(photo.id,{allowMissing:true});
        if (!file) {
          if (photo.repairAlbum) missing = photo;
          continue;
        }
        if (budget && file.size > budget.bytes) continue;
        if (budget) budget.bytes -= file.size;
        if (file.size && file.size <= sizeLimit && (size === undefined || file.size === size)
            && await digest(file) === hash) return {duplicate:true};
        // Do not overwrite a file whose bytes disagree with its transfer record.
        conflict = true;
      }
      return {missing, conflict};
    }
    async function importPhoto(item) {
      if (!known.has(item.id)) await findManualMatch(item);
      const {duplicate, missing, conflict} = await checkLocal(item.id, item.size);
      if (duplicate) {
        duplicates++;
      } else {
        const response = await fetch('/_inbox/' + item.id, {cache:'no-store'});
        if (!response.ok || item.size > sizeLimit) throw new Error('无法读取接收箱原图');
        const blob = await response.blob();
        if (blob.size !== item.size || await digest(blob) !== item.id) {
          throw new Error('照片校验未通过，请重试入库。若仍失败，请确认发送端保留原图，再移除首张暂存并重新传输。');
        }
        const file = new File([blob],item.name,{type:item.type});
        let album, record;
        if (missing) {
          album = await library.repairOriginal(missing.repairAlbum,missing.id,item.id,file);
          record = album.photos.find(p=>p.id === missing.id);
          if (destination?.id === album.id) destination = album;
          repaired++;
        } else {
          album = await library.save(destination || {
            title, category:'日常', date, tags:['无线传图'], publish:'private'
          },[file],null,item.id);
          destination = album;
          record = album.photos[album.photos.length-1];
          remember(item.id,{id:record.id,repairAlbum:album.id});
          if (conflict) conflicts++;
        }
        updateAlbum(album);
        target = album.id;
        const photo = {...record, albumTitle:album.title};
        received.push(photo);
        liveFrame?.(photo);
      }
      // Removing a native copy is safe only after the IndexedDB transaction committed.
      await call('remove',{id:item.id,imported:true});
      return !duplicate;
    }
    async function saveRemote(id) {
      reading = true;
      try {
        const state = await call('state');
        // The native inbox shares identical bytes across protocols. A JPEG
        // already staged by a peer retains that source even after a capture.
        const item = state.items.find(item=>item.id===id && item.type==='image/jpeg');
        if (!item) throw new Error('未找到本次照片，请检查接收箱');
        return await importPhoto(item);
      } finally { reading = false; }
    }
    async function drain(turn) {
      if (reading || !items.length || problem) return;
      reading = true;
      tabs();
      inboxSummary();
      try {
        while (items.length && turn === serial) {
          const current = items[0];
          await importPhoto(current);
          // Stopping may refresh the native queue before this write returns.
          if (items[0]?.id === current.id) items.shift();
          inboxSummary();
        }
      } catch (error) {
        problem = error;
        if (running) {
          stop();
          message('入库失败，已暂停接收。原图仍在接收箱。',true);
        }
      }
      finally {
        reading = false;
        tabs();
        inboxSummary();
        if (!running) showReceiver();
      }
    }
    async function poll(turn) {
      try {
        const state = await call('state');
        if (turn !== serial) return;
        const changed = items.length !== state.items.length || skipped !== (state.skipped || 0);
        items = state.items;
        skipped = state.skipped || 0;
        if (!state.seconds) {
          stop();
          showReceiver();
          message('接收已结束。如需继续，请检查网络并重新开启。');
          return;
        }
        $('#lan-time').textContent = '接收中 · 剩余 ' + Math.ceil(state.seconds/60) + ' 分钟';
        $('#lan-status').textContent = state.message;
        if (changed) inboxSummary();
        await drain(turn);
        if (turn === serial) timer = setTimeout(()=>poll(turn),1200);
      } catch (error) {
        if (turn !== serial) return;
        stop();
        showReceiver();
        message(error.message,true);
      }
    }

    function showSender() {
      tabs();
      const capture = navigator.userAgent.includes('GuangyuCapture/1');
      $('.lan-screen').innerHTML = `<div class="lan-columns"><section>
        <h3>配对另一台光屿</h3><p>接收端点「接收照片 → 显示配对码」。请只扫描自己设备上的二维码。</p>
        <label class="lan-scan soft">${icon('qr',18)}${capture?'拍摄配对二维码':'从图片识别配对码'}
          <input type="file" ${capture ? 'accept="image/jpeg" capture="environment"' : 'accept="image/*"'} id="lan-scan" aria-label="扫描配对码"></label>
        <p id="lan-device"></p>
        <details class="lan-guide" id="lan-manual"><summary>手动输入地址和指纹</summary>
          <label>接收端 IP<input id="lan-host" inputmode="decimal" placeholder="如 192.168.1.32" maxlength="15"></label>
          <label>设备指纹 · 16 位<input id="lan-fp" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="接收页显示的四组字符" maxlength="80"></label>
        </details>
        <label>临时配对码<input id="lan-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="输入接收端的 6 位数字"></label>
      </section><section class="lan-card">
        <h3>同步所选原图</h3>${source ? `<label>本机相册<select id="lan-source">${options(albums,source)}</select></label>
        <div class="lan-row"><small id="lan-total"></small><button data-lan="all">全选</button></div>
        <div class="lan-grid"></div>` : '<p>请先导入照片或接收相机照片。示例作品不参与同步。</p>'}
        <p>原图含拍摄信息，可能包括定位。仅传 JPEG、PNG、WebP，每张最多 64 MiB。不会同步删除、名片或工作台。</p>
        ${bridge ? '<button class="primary lan-main" data-lan="send" disabled>开始同步</button><button class="soft lan-main" data-lan="cancel" hidden>取消发送</button>' :
          '<p class="lan-alert">发送功能需要 Android 安装包。</p>'}
        <progress id="lan-progress" hidden></progress>
      </section></div>`;
      drawSelection();
    }
    function drawSelection() {
      if (!source) return;
      const photos = source.photos;
      $('.lan-grid').innerHTML = photos.map((p,i) => `<button data-index="${i}" aria-label="${escape(p.name)}"
        aria-pressed="${selected.has(p.id)}"><img loading="lazy" alt="" src="${escape(p.thumb)}"><i>${icon('check',14)}</i></button>`).join('');
      selectionSummary();
    }
    function selectionSummary() {
      $('#lan-total').textContent = '已选 ' + selected.size + ' / ' + source.photos.length;
      $('[data-lan=all]').textContent = selected.size === source.photos.length ? '取消全选' : '全选';
      if (bridge) $('[data-lan=send]').disabled = !selected.size || sending;
    }
    async function scan(file) {
      if (!file || sending || scanning) return;
      scanning = true;
      const turn = ++serial;
      // A failed scan must not silently retain a previous recipient.
      $('#lan-host').value = $('#lan-fp').value = $('#lan-pin').value = '';
      $('#lan-device').textContent = '';
      message('正在本机识别…');
      try {
        const code = await photoQR.scan(file);
        if (turn !== serial) return;
        const parts = (code || '').split('|');
        if (parts.length !== 3 || parts[0] !== 'GY1' || !validHost(parts[1]) || !/^[a-f0-9]{64}$/i.test(parts[2])) {
          $('#lan-manual').open = true;
          throw new Error('未识别到光屿配对码，请拍清整个二维码或手动填写');
        }
        $('#lan-host').value = parts[1];
        $('#lan-fp').value = parts[2];
        $('#lan-pin').value = '';
        $('#lan-device').textContent = '已识别 ' + parts[1] + ' · ' + parts[2].slice(0,16);
        $('#lan-manual').open = false;
        message('请核对设备并输入配对码');
        $('#lan-pin').focus();
      } finally {
        scanning = false;
        bridge?.finishScan?.();
      }
    }
    async function send() {
      const ip = $('#lan-host').value.trim();
      const fp = fingerprint($('#lan-fp').value);
      const pin = $('#lan-pin').value;
      if (!validHost(ip) || !/^([A-F0-9]{16}|[A-F0-9]{64})$/.test(fp)) {
        $('#lan-manual').open = true;
        throw new Error('请先扫描接收端二维码，或填写私有 IP 和设备指纹');
      }
      if (!/^\d{6}$/.test(pin)) throw new Error('请输入接收端的 6 位临时配对码');
      const list = source.photos.filter(p=>selected.has(p.id));
      if (!list.length || !bridge) return;
      sending = true;
      const turn = ++serial;
      tabs();
      const toggle = enabled => {
        for (const el of dialog.querySelectorAll('.lan-screen input,.lan-screen select,.lan-grid button,[data-lan=all]')) el.disabled = !enabled;
        $('[data-lan=send]').hidden = !enabled;
        $('[data-lan=cancel]').hidden = enabled;
        $('#lan-progress').hidden = enabled;
      };
      toggle(false);
      let sent = 0, same = 0, unsupported = 0, missing = 0, changed = 0;
      sendSummary = () => `对方接收箱已确认收到 ${sent} 张，跳过重复 ${same} 张。` +
        (missing ? `本机原图缺失或为空 ${missing} 张。` : '') +
        (changed ? `本机原图校验失败 ${changed} 张。` : '') +
        (unsupported ? `格式或大小不支持 ${unsupported} 张。` : '');
      const progress = $('#lan-progress');
      progress.max = list.length;
      progress.value = 0;
      try {
        for (const [i,p] of list.entries()) {
          if (turn !== serial) return;
          message('正在同步 ' + (i+1) + ' / ' + list.length + ' · ' + p.name);
          const file = await library.full(p.id,{allowMissing:true});
          if (turn !== serial) return;
          if (!file?.size) {
            missing++;
            progress.value = i+1;
            continue;
          }
          if (file.size > sizeLimit || file.type && !/^image\/(jpe?g|png|webp)$/i.test(file.type)) {
            unsupported++;
            progress.value = i+1;
            continue;
          }
          await call('begin',{size:file.size});
          const block = 192 * 1024;
          for (let off=0; off<file.size; off+=block) {
            if (turn !== serial) return;
            const data = await toBase64(file.slice(off,off+block));
            if (turn !== serial) return;
            if (!bridge.append(data)) throw new Error('暂存原图失败，请检查本机空间');
            progress.value = i + 0.5 * Math.min(1,(off+block)/file.size);
          }
          const added = await call('send',{ip,fingerprint:fp,pin,name:p.name,receivedHash:p.receivedHash});
          if (turn !== serial) return;
          progress.value = i+1;
          if (added === 'changed') { changed++; continue; }
          if (added === true) sent++;
          else if (added === false) same++;
          else throw new Error('未收到有效的传输确认');
          selected.delete(p.id);
          $('.lan-grid').children[source.photos.indexOf(p)].setAttribute('aria-pressed','false');
          selectionSummary();
        }
        const incomplete = missing + changed + unsupported;
        message(sendSummary() + (incomplete ? '未发送的照片已保留选择，请检查本机原图。' : '请在接收端确认入库。'), !!incomplete);
      } catch (error) {
        if (turn === serial) message(error.message + '。' + sendSummary() + '未确认的照片已保留选择，请核对后再同步。',true);
      } finally {
        if (turn === serial) bridge.stop();
        sending = false;
        sendSummary = null;
        tabs();
        toggle(true);
        selectionSummary();
      }
    }

    async function switchMode(next) {
      if (running || starting || sending || reading || scanning || remote?.busy()) return;
      remote?.dispose();
      remote = null;
      ++serial;
      mode = next;
      tabs();
      message();
      $('.lan-body').scrollTop = 0;
      if (mode === 'remote') {
        remote = cameraRemote.open({dialog,bridge,call,model,message,saveRemote});
      } else if (mode === 'send') {
        // A committed import replaces the album object, including its photo list.
        source = albums.find(a=>a.id===source?.id) || albums[0];
        showSender();
      } else {
        showReceiver();
        await refresh();
      }
    }
    async function action(button) {
      const {lan,mode:next,index,frame} = button.dataset;
      if (lan === 'close') return back();
      if (frame !== undefined) return viewer.open({
        photos:received,index:Number(frame),isLiked,toggleLike,onEdit,
        onLive:fn=>{ liveFrame=fn; },onClose:()=>{ liveFrame=null; }
      });
      if (lan === 'cancel') {
        if (!sending) return;
        stop();
        return message('已取消发送。' + sendSummary() + '未确认的照片已保留选择，请核对后再同步。');
      }
      if (lan === 'stop') {
        stop();
        showReceiver();
        await refresh();
        return message('已停止接收，临时密码失效。');
      }
      if (starting || sending || reading || scanning) return;
      if (next) return switchMode(next);
      if (index !== undefined) {
        const id = source.photos[Number(index)].id;
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        button.setAttribute('aria-pressed',String(selected.has(id)));
        return selectionSummary();
      }
      switch (lan) {
        case 'all':
          selected = new Set(selected.size===source.photos.length ? [] : source.photos.map(p=>p.id));
          return drawSelection();
        case 'send': return send();
        case 'start': return start();
        case 'refresh': return refresh();
        case 'view': back(); return view(target);
        case 'resume':
          problem = null;
          if (running) clearTimeout(timer);
          await drain(serial);
          if (running) poll(serial);
          break;
        case 'discard':
          if (!items.length) break;
          if (button.dataset.confirm !== items[0].id) {
            button.dataset.confirm = items[0]?.id;
            button.textContent = '确认永久移除首张？';
            return;
          }
          ++serial;
          reading = true;
          tabs();
          inboxSummary();
          try {
            await call('remove',{id:items[0].id});
            items.shift();
            problem = null;
          } finally {
            reading = false;
            tabs();
            inboxSummary();
          }
          break;
      }
    }
    dialog.onclick = event => {
      const button = event.target.closest('button');
      if (button) action(button).catch(error=>message(error.message,true));
    };
    dialog.oninput = event => {
      if (['lan-host','lan-fp'].includes(event.target.id)) $('#lan-device').textContent = '';
    };
    dialog.onchange = event => {
      const field = event.target;
      if (field.id === 'camera-model' && !running && !starting && !reading) {
        selectModel(field.value);
        if (remote) remote.model(model);
        else showReceiver();
      }
      if (field.id === 'lan-private') tabs();
      if (field.id === 'lan-dest') destination = albums.find(a=>a.id===field.value);
      if (field.id === 'lan-source') {
        source = albums.find(a=>a.id===field.value);
        selected.clear();
        drawSelection();
      }
      if (field.id === 'lan-scan') {
        scan(field.files[0]).catch(error=>message(error.message,true));
        field.value = '';
      }
    };
    dialog.oncancel = e => { if (e.target === dialog) { e.preventDefault(); back(); } };
    document.body.append(dialog);
    document.documentElement.classList.add('modal');
    active = {back};
    document.addEventListener('visibilitychange',visibility);
    dialog.showModal();
    switchMode(mode).catch(error=>message(error.message,true));
  }
  window.wireless = { open, reply, back:()=>active?.back() || false };
})();

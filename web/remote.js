(() => {
  'use strict';

  function models(model, disabled) {
    return `<label class="camera-choice">相机型号<select id="camera-model" ${disabled?'disabled':''}>
      <option value="nikon" ${model==='nikon'?'selected':''}>尼康 Z50II</option>
      <option value="sony" ${model==='sony'?'selected':''}>索尼 α7 V · A7M5</option></select></label>`;
  }

  function open({dialog,bridge,call,model,message,saveRemote}) {
    const $ = selector => dialog.querySelector(selector);
    const screen = $('.lan-screen');
    let active = false, generation = 0, disposed = false, waiting = false;
    let loop, timeout, countdown, shotTimer, stale, currentIp = '', fresh = 0;
    let shooting = false, countdownAt = 0, confirmed = false;
    let features, sequence = 0;
    function lock(enabled) {
      active = enabled;
      for (const tab of dialog.querySelectorAll('[data-mode]')) tab.disabled = enabled;
    }
    const launch = (target,label) =>
      `<button class="soft" data-remote="launch" data-destination="${target}" ${bridge?'':'disabled'}>${label}</button>`;

    function setup() {
      const nikon = model === 'nikon';
      const name = nikon ? '尼享 SnapBridge' : 'Creators’ App';
      dialog.classList.remove('is-monitor');
      dialog.classList.add('is-remote');
      lock(false);
      screen.innerHTML = `<div class="lan-columns remote-setup">
        <section>${models(model,false)}
          <h3>蓝牙辅助连接</h3>
          <p>由${nikon?'尼康':'索尼'}官方应用完成蓝牙配对，再切换到 Wi-Fi 显示取景画面。</p>
          <ol class="remote-steps">${nikon ?
            '<li>相机切至照片模式，进入「网络 → 连接至智能设备 → 配对 (Bluetooth) → 开始配对」。</li><li>在尼享中添加照相机，核对双方验证码并确认。</li><li>选择「遥控拍摄」，按提示连接 Wi-Fi。看到画面后按快门。</li>' :
            '<li>相机 MENU → 网络 → 连接/遥控拍摄 → 智能手机连接。开启 Bluetooth 功能。</li><li>在 Creators’ App 添加相机，核对机身信息并完成配对。</li><li>打开「相机 → 遥控拍摄」，同意切换 Wi-Fi 后取景拍摄。</li>'}
          </ol>
          <button class="primary lan-main" data-remote="launch" data-destination="${model}" ${bridge?'':'disabled'}>打开${name} ${icon('arrow',18)}</button>
          <div class="remote-tools">${launch('bluetooth','蓝牙设置')}${launch(model+'-store','获取官方应用')}</div>
        </section>
        <section class="lan-card">
        ${nikon?`
          <div class="remote-title"><i>${icon('focus',24)}</i><h3>光屿直连取景</h3><small>实验性</small></div>
          <p>先断开 FTP 和尼享。在「网络 → 连接到计算机」选择「照相机控制」，创建 Wi-Fi 配置，手机连接机身显示的热点。也可使用同一私人路由器。</p>
          <p>只连接自己的相机。直连使用明文 PTP/IP，建议使用有密码的相机热点。相机请设为照片、单张拍摄，避免 B 门和连拍。</p>
          <div class="remote-tools">${launch('wifi','Wi-Fi 设置')}
            <button class="soft" data-remote="gateway" ${bridge?'':'disabled'}>填入热点网关</button></div>
          <label>相机 IP<input id="remote-ip" maxlength="15" placeholder="相机的局域网 IPv4" autocomplete="off" inputmode="decimal"></label>
          <p>相机自己开热点时可填入网关。使用路由器时请输入相机 IP。</p>
          <label class="remote-check"><input type="checkbox" id="remote-pair" ${confirmed?'':'checked'}>首次连接，请求机身配对</label>
          <button class="primary lan-main" data-remote="connect" ${bridge?'':'disabled'}>${icon('focus',19)}连接实时取景</button>
          <small>连接后需保持前台，最长 30 分钟。若机身拒绝连接，请使用左侧或上方的官方流程。</small>` :
          `<div class="remote-title"><i>${icon('camera',22)}</i><h3>索尼 α7 V</h3></div>
          <p>实时画面和快门在 Creators’ App 中操作。光屿暂未提供此机型的直连遥控。</p>
          <h3>想边拍边收图？</h3>
          <p>退出官方遥控，在光屿打开「相机传图」，配置索尼相机的自动 FTP 传输。</p>
          <button class="soft" data-remote="ftp">前往相机传图 ${icon('right',17)}</button>`}
        </section></div>
        ${bridge?'':'<p class="lan-alert">请在 Android 版光屿中连接相机。网页预览仅显示操作说明。</p>'}`;
      if (nikon) $('#remote-ip').value = currentIp;
    }
    function clearTimers() {
      clearTimeout(loop);
      clearTimeout(timeout);
      clearTimeout(shotTimer);
      clearTimeout(stale);
      clearInterval(countdown);
      countdownAt = 0;
    }
    function stop(text, error = false) {
      generation++;
      clearTimers();
      if (active) bridge?.stop();
      waiting = shooting = false;
      fresh = 0;
      dialog.classList.remove('is-monitor');
      if (disposed) return;
      setup();
      message(text,error);
    }

    function waitingPanel(text, code) {
      screen.innerHTML = `<div class="remote-wait">
        <i>${icon('focus',40)}</i><h3>${text}</h3>
        ${code?`<strong class="remote-code">${code}</strong><p>请对照相机屏幕。仅在两端数字完全一致时确认，并按机身提示完成配对。</p>
          <button class="primary" data-remote="confirm">数字一致，确认配对</button>`:'<p>请留意相机上的连接提示，保持连接机身 Wi-Fi。</p>'}
        <button class="soft" data-remote="stop">${code?'不一致，断开':'取消连接'}</button>
      </div>`;
    }

    async function connect(confirm) {
      if (active && !confirm || confirm && !waiting || !bridge) return;
      const args = {};
      if (!confirm) {
        currentIp = $('#remote-ip').value.trim();
        if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(currentIp) || currentIp.split('.').some(x=>+x>255)) {
          message('请填写相机的 IP 地址，或连接相机热点后点「填入热点网关」。', true);
          return;
        }
        args.ip = currentIp;
        args.pair = $('#remote-pair').checked;
      }
      waiting = false;
      lock(true);
      message();
      const turn = ++generation;
      clearTimeout(timeout);
      timeout = setTimeout(()=>stop('连接等待超时，请确认机身状态并重试。',true),45000);
      waitingPanel(confirm?'正在开启取景':'正在连接尼康 Z50II');
      try {
        const answer = await call(confirm?'confirm':'connect',args);
        if (turn !== generation) return;
        clearTimeout(timeout);
        if (answer.code !== undefined) {
          if (!/^\d{4}$/.test(answer.code)) throw new Error('配对码格式错误，已断开');
          waiting = true;
          waitingPanel('确认机身配对码',answer.code);
          timeout = setTimeout(()=>stop('配对已超时，请在相机重新开始配对。',true),60000);
          return;
        }
        confirmed = true;
        features = answer;
        showMonitor();
        pump(turn);
      } catch (error) {
        if (turn === generation) stop(error.message,true);
      }
    }
    function showMonitor() {
      dialog.classList.add('is-monitor');
      screen.innerHTML = `<div class="remote-monitor">
        <div class="remote-finder">
          <div class="remote-image"><div class="remote-grid" hidden></div></div>
          <div class="remote-hud"><b>Z50II</b><span id="remote-feed">正在读取画面</span></div>
          <strong id="remote-count"></strong>
        </div>
        <div class="remote-controls">
          <div class="remote-options">
            <button data-remote="grid" aria-pressed="false">${icon('grid',17)}网格</button>
            <label><select id="remote-delay" aria-label="快门延时"><option value="0">立即</option><option value="2">2 秒</option><option value="10">10 秒</option></select></label>
          </div>
          <button class="remote-shutter" aria-label="按下快门" data-remote="shoot" disabled><i></i></button>
          <label class="remote-check"><input id="remote-focus" type="checkbox" ${features.autofocus?'':'disabled'}>拍前自动对焦</label>
          <label class="remote-check"><input id="remote-copy" type="checkbox" ${features.download&&features.shutter?'':'disabled'}>拍后回传 JPEG</label>
          <span id="remote-status" role="status">${features.shutter?'原片存入相机卡。'+(features.download?'勾选回传后，JPEG 另存到光屿私密相册。':'机身未提供 JPEG 回传能力。'):'此连接仅支持取景'}</span>
          <button class="soft" data-remote="stop">结束遥控</button>
        </div>
      </div>`;
      $('.lan-body').scrollTop = 0;
    }

    // Never queue frames. Decode the next one while the last complete JPEG stays on screen.
    async function pump(turn) {
      if (generation !== turn || shooting) return;
      const start = performance.now();
      try {
        const path = await call('frame');
        if (generation !== turn || shooting) return;
        if (!/^_live\/[0-9]+\.jpg$/.test(path)) throw new Error('无效的取景画面');
        const image = new Image();
        image.alt = '尼康 Z50II 实时取景';
        image.src = '/' + path;
        await image.decode();
        if (generation !== turn || shooting) return;
        const container = $('.remote-image');
        if (container.querySelector('img')) container.querySelector('img').replaceWith(image);
        else container.prepend(image);
        container.style.aspectRatio = image.naturalWidth+' / '+image.naturalHeight;
        container.style.maxWidth = 'calc(89vh * '+(image.naturalWidth/image.naturalHeight)+')';
        fresh = performance.now();
        $('#remote-feed').textContent = '实时取景';
        $('[data-remote=shoot]').disabled = !features.shutter;
        clearTimeout(stale);
        stale = setTimeout(()=>{
          if (turn !== generation) return;
          if (countdownAt) cancelDelay();
          fresh = 0;
          $('[data-remote=shoot]').disabled = true;
          $('#remote-feed').textContent = '等待新画面';
        },2300);
        loop = setTimeout(()=>pump(turn),Math.max(0,80-(fresh-start)));
      } catch (error) {
        if (turn === generation && !shooting) stop('取景已中断，请检查相机和 Wi-Fi。'+(error.name==='EncodingError'?'无法显示画面。':error.message)+
          (sequence?'请先核对存储卡，再决定是否重拍。':''),true);
      }
    }

    function cancelDelay() {
      clearInterval(countdown);
      clearTimeout(shotTimer);
      countdownAt = 0;
      $('#remote-count').textContent = '';
      $('[data-remote=shoot]').setAttribute('aria-label','按下快门');
    }
    function shutter() {
      if (!active || shooting || !features?.shutter || !fresh) return;
      if (countdownAt) return cancelDelay();
      const delay = Number($('#remote-delay').value);
      if (!delay) return expose();
      const turn = generation;
      countdownAt = performance.now()+delay*1000;
      $('[data-remote=shoot]').setAttribute('aria-label','取消倒计时');
      const tick = ()=>{ $('#remote-count').textContent = Math.max(1,Math.ceil((countdownAt-performance.now())/1000)); };
      tick();
      countdown = setInterval(tick,100);
      shotTimer = setTimeout(()=>{
        if (turn !== generation || !countdownAt) return;
        cancelDelay();
        expose();
      },delay*1000);
    }
    async function expose() {
      if (document.hidden || !fresh || performance.now()-fresh>2300) {
        $('#remote-status').textContent = '画面已过期，请等待新画面后再拍摄';
        return;
      }
      shooting = true;
      clearTimeout(loop);
      const turn = ++generation;
      const number = ++sequence;
      fresh = 0;
      $('[data-remote=shoot]').disabled = true;
      const download = $('#remote-copy').checked;
      $('#remote-feed').textContent = '画面暂停';
      const status = $('#remote-status');
      status.textContent = download ? '拍摄并等待 JPEG 回传…' : '正在发送快门指令…';
      try {
        const result = await call('shoot',{autofocus:$('#remote-focus').checked,download});
        if (generation !== turn) return;
        if (!result.accepted) throw new Error('机身未确认快门');
        if (result.id) {
          status.textContent = '正在保存原图…';
          try {
            status.textContent = await saveRemote(result.id) ? '已保存到光屿私密相册' : '相同原图已在相册中';
          } catch { status.textContent = '照片待入库，可在「相机传图」继续入库'; }
        } else status.textContent = result.warning || ('机身已接收指令 · 第 '+number+' 次，请在卡内确认');
      } catch (error) {
        status.textContent = error.message+'。未自动重拍，请检查相机。';
      } finally {
        if (turn === generation) {
          shooting = false;
          loop = setTimeout(()=>pump(turn),400);
        }
      }
    }

    async function click(event) {
      const button = event.target.closest('[data-remote]');
      if (!button || disposed) return;
      const turn = generation;
      try {
        switch (button.dataset.remote) {
          case 'confirm': return connect(true);
          case 'connect': return connect(false);
          case 'stop': return stop(shooting?'已结束连接，请在相机上确认拍摄结果。':'已断开相机');
          case 'grid': {
            const grid = $('.remote-grid');
            grid.hidden = !grid.hidden;
            button.setAttribute('aria-pressed',String(!grid.hidden));
            break;
          }
          case 'shoot': return shutter();
          case 'gateway': {
            const ip = await call('gateway');
            if (turn !== generation || !$('#remote-ip')) return;
            $('#remote-ip').value = ip;
            message(ip?'请确认该地址为相机热点网关。':'未找到热点网关，请先连接相机 Wi-Fi 或手动输入相机 IP。',!ip);
            break;
          }
          case 'ftp': return $('[data-mode=camera]').click();
          case 'launch':
            message();
            await call('launch',{destination:button.dataset.destination});
            break;
        }
      } catch (error) { if (turn === generation) message(error.message,true); }
    }
    screen.addEventListener('click',click);
    setup();
    return {
      busy:()=>active,
      model(next) { if (!active) { generation++; model=next; message(); setup(); } },
      visibility() { if (document.hidden && active) stop('离开前台，遥控已断开。请在相机上确认拍摄结果。'); },
      back() {
        if (!active) return false;
        if (countdownAt) cancelDelay();
        else stop('已断开相机');
        return true;
      },
      dispose() {
        disposed=true;
        stop();
        lock(false);
        dialog.classList.remove('is-remote');
        screen.removeEventListener('click',click);
      }
    };
  }
  window.cameraRemote = {models,open};
})();

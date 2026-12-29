// Network pairing is scoped to an open light studio. No pairing data is persisted.
(() => {
  'use strict';
  let serial = 0;
  const requests = new Map();
  window.lumenLink = {
    reply(id, raw) {
      const reply = requests.get(id);
      if (!reply) return;
      try { reply(JSON.parse(raw)); }
      catch { reply({error:'无法读取设备状态，请重新连接'}); }
    }
  };

  const validIP = ip => {
    const parts = String(ip).split('.');
    if (parts.length !== 4 || parts.some(p=>!/^(0|[1-9]\d{0,2})$/.test(p) || Number(p)>255)) return false;
    const [a,b] = parts.map(Number);
    return a===10 || (a===192 && b===168) || (a===172 && b>=16 && b<32);
  };
  const validFP = fp => /^[A-F0-9]{16}$|^[A-F0-9]{64}$/i.test(fp);
  const fmt = fp => fp.slice(0,16).toUpperCase().match(/.{4}/g).join(' ');
  const modes = [
    ['remote','只照亮补光屏','这台设备保留调色和遥控面板。'],
    ['sync','双屏同色','开始时两台设备同时亮屏，使用同一套光色。'],
    ['independent','独立调光','补光屏保留当前光色，这台设备单独调光。']
  ];
  const actions = ['start','update','freeze','off','stop'];
  const stopped = action => action==='off' || action==='stop';
  const fresh = () => ({role:'none',connected:false,peer:'',label:'设备联动',mode:'remote',
    battery:-1,thermal:-1,charging:false});
  const bounded = (n, max) => Number.isInteger(n) && n>=0 && n<=max ? n : -1;

  function create({onState, onCommand, onDrop, onMode} = {}) {
    const bridge = window.GuangyuLight;
    const inflight = new Set();
    let state = fresh(), panel, disposed = false, generation = 0, timer, phase = '';
    let tab = Math.min(innerWidth,innerHeight)>=600 ? 'lamp' : 'controller';
    let credentials, sequence = 0, run = 0, active = false;
    const $ = s => panel?.querySelector(s);
    const snapshot = () => ({...state});

    function request(op, args = {}) {
      return new Promise((resolve,reject)=>{
        const id = ++serial;
        const timeout = setTimeout(()=>finish({error:'等待设备响应超时，请重新连接'}),op==='connect' ? 65000 : 9000);
        function finish(result) {
          clearTimeout(timeout);
          requests.delete(id);
          inflight.delete(id);
          if (result?.error) reject(new Error(result.error));
          else resolve(result?.value);
        }
        requests.set(id,finish);
        inflight.add(id);
        try { bridge.request(id,op,JSON.stringify(args)); }
        catch { finish({error:'当前版本无法连接，请更新两端的光屿安装包'}); }
      });
    }

    function stop(reason) {
      ++generation;
      clearTimeout(timer);
      for (const id of inflight) requests.get(id)?.({error:'已取消连接'});
      if (phase) {
        try { bridge.stop(); } catch {}
      }
      const wasConnected = state.connected;
      state = fresh();
      phase = '';
      credentials = null;
      active = false;
      sequence = run = 0;
      if (wasConnected) {
        // The light studio still needs the previous mode to extinguish its
        // synchronized local output before the editor returns to single mode.
        onDrop?.(reason || '设备已断开');
        onState?.(snapshot());
      }
    }

    // Native delivery coalesces frequent slider changes. Every frame carries the
    // current run number so a collapsed start is recoverable, but an older update
    // can never turn the lamp back on after its user pressed stop.
    function send(action, payload = {}) {
      if (!state.connected || !actions.includes(action)) return false;
      const end = stopped(action);
      if (!end && (state.role!=='controller' || (action!=='start' && !active))) return false;
      const next = action==='start' ? run+1 : run;
      let sent=false;
      try {
        const raw = JSON.stringify({action,run:next,payload:end ? {} : payload});
        if (new TextEncoder().encode(raw).length>32768) return false;
        sent=bridge.send(raw);
      } catch {}
      if (!sent) {
        // If stop or blackout cannot be queued, both screens must fall back
        // to the disconnect path instead of displaying a successful stop.
        if (end) reset('熄灯指令未送达，已断开联动，请检查补光屏');
        return false;
      }
      run = next;
      active = !end;
      return true;
    }
    function receive(frame) {
      if (!frame || !actions.includes(frame.action) || !Number.isSafeInteger(frame.run) || frame.run<run) return;
      const end = stopped(frame.action);
      if (state.role==='controller' && (!end || frame.run!==run)) return;
      let action = frame.action;
      if (!end) {
        if (!frame.payload || typeof frame.payload!=='object' || Array.isArray(frame.payload)) return;
        if (frame.run===run && !active) return;
        if (frame.run>run) action='start';
      }
      run=frame.run;
      active=!end;
      onCommand?.(action,end ? {} : frame.payload);
    }

    function dismiss() {
      if (!panel) return;
      panel.close();
      panel.remove();
      panel=null;
    }
    function back() {
      if (!panel) return false;
      dismiss();
      if (!state.connected) stop();
      return true;
    }
    function alert(text='') {
      const node = $('.ll-alert');
      if (!node || node.textContent===text) return;
      node.textContent = text;
      if (text) node.scrollIntoView({block:'nearest'});
    }
    function view(html) {
      $('.ll-body').innerHTML=html+'<p class="ll-alert" role="status"></p>';
      $('.ll-body').scrollTop=0;
      $('.ll-tabs').hidden=!!phase || !bridge;
    }
    function reset(reason) {
      stop(reason);
      if (panel) setup(reason);
    }
    function visibility() {
      if (document.hidden && phase) reset('已暂停设备联动，请让两台设备都保持在前台并重新配对。');
    }
    function close() {
      if (disposed) return;
      disposed=true;
      document.removeEventListener('visibilitychange',visibility);
      dismiss();
      stop();
    }
    function choose(mode) {
      if (!state.connected || state.role!=='controller' || !modes.some(m=>m[0]===mode)) return;
      if (mode!==state.mode) {
        state.mode=mode;
        onMode?.(mode);
        onState?.(snapshot());
      }
      dismiss();
    }
    function updateDevice() {
      const p=$('.ll-device');
      if (!p) return;
      const details = [state.peer];
      if (state.battery>=0) details.push('电量 '+state.battery+'%'+(state.charging?' · 充电中':''));
      if (state.thermal>=3) details.push('设备较热，请降低亮度或暂停');
      else if (state.battery>=0 && state.battery<15 && !state.charging) details.push('电量不足');
      p.textContent=details.filter(Boolean).join('　');
    }
    function showConnected() {
      view(`<div class="ll-card"><h3><i></i>${state.label}</h3><p class="ll-device"></p></div>
        ${state.role==='controller' ? `<div class="ll-modes">${modes.map(([mode,label,info])=>
          `<button data-ll-mode="${mode}" aria-pressed="${state.mode===mode}"><span><b>${label}</b>
          <small>${info}</small></span>${icon('check',20)}</button>`).join('')}</div>` :
          '<p>已允许对方切换光色和亮度、开启或停止补光。随时可以在本机停止。</p>'}
        <button data-ll="disconnect" class="ll-button ll-danger">断开连接</button>`);
      updateDevice();
    }
    function waiting() {
      const {ip,pin,fingerprint}=credentials;
      view(`<div class="ll-pair">
        <img class="ll-qr" alt="补光设备配对二维码" src="${photoQR.generate('GYL1|'+ip+'|'+fingerprint)}">
        <div><h3><i></i>等待手机连接</h3>
        <p>在另一台设备打开「设备联动」，选择「遥控其他屏幕」扫码。请在 5 分钟内输入下方配对码。</p>
        <div class="ll-pin">${pin.slice(0,3)} ${pin.slice(3)}</div>
        <small>补光屏 IP　${ip}</small><small>指纹　${fmt(fingerprint)}</small></div>
        </div><button data-ll="cancel" class="ll-button">停止配对</button>`);
    }
    function approve(peer) {
      view(`<div class="ll-card"><h3>允许这台设备控制灯光？</h3><strong class="ll-peer"></strong>
        <p>确认是自己的设备。连接后，对方可远程调节颜色和亮度、开启或停止全屏补光。</p></div>
        <div class="ll-actions"><button class="ll-button" data-ll="deny">拒绝</button>
        <button class="ll-button ll-primary" data-ll="allow">允许遥控</button></div>`);
      $('.ll-peer').textContent=peer;
    }
    function connected(result) {
      const first=!state.connected;
      const {battery,thermal,charging}=result.device || {};
      const next = {...state,connected:true,role:tab,label:tab==='lamp'?'手机遥控中':'已连补光屏',
        peer:String(result.peer||''),battery:bounded(battery,100),thermal:bounded(thermal,6),charging:charging===true};
      phase='connected';
      if (first) { credentials=null; dismiss(); }
      if (first || next.battery!==state.battery || next.thermal!==state.thermal ||
          next.charging!==state.charging || next.peer!==state.peer) {
        state=next;
        updateDevice();
        onState?.(snapshot());
      }
      if (state.connected && result.seq>sequence) {
        sequence=result.seq;
        const frame=result.config;
        if (typeof frame==='string') {
          let config;
          try { config=JSON.parse(frame); }
          catch { throw new Error('补光数据无法识别，请重新配对'); }
          receive(config);
        } else receive(frame);
      }
    }
    async function poll(token) {
      if (token!==generation) return;
      try {
        const result = await request('state',{seq:sequence});
        if (token!==generation) return;
        if (phase==='denying' && result.status!=='pending') {
          reset('已拒绝遥控请求');
          return;
        }
        if (result.status==='connected') connected(result);
        else if (result.status==='pending' && tab==='lamp' && !state.connected) {
          if (phase==='waiting') {
            phase='pending';
            approve(result.peer);
          }
        } else if (result.status==='waiting' && phase==='waiting') {
          if (result.message) alert(result.message);
        } else {
          reset(result.message || '设备联动已断开，请重新配对');
          return;
        }
        if (token===generation) timer=setTimeout(()=>poll(token),state.connected ? (tab==='lamp'?65:280) : 420);
      } catch(error) {
        if (token===generation) reset(error.message);
      }
    }
    async function pair(op,args) {
      if (phase) return;
      const token=++generation;
      phase='pairing';
      const connecting=op==='connect';
      view(`<h3><i></i>${connecting?'等待补光屏确认':'正在创建临时配对码'}</h3>
        ${connecting?'<p>请在另一台设备上确认本次遥控请求，等待期间不要切换应用。</p>':''}
        <button class="ll-button" data-ll="cancel">取消配对</button>`);
      try {
        const result=await request(op,args);
        if (token!==generation) return;
        if (!connecting) {
          if (!validIP(result.ip) || !/^[0-9a-f]{64}$/i.test(result.fingerprint) || !/^\d{6}$/.test(result.pin))
            throw new Error('无法读取补光屏配对信息，请重试');
          credentials=result;
          phase='waiting';
          waiting();
        }
        poll(token);
      } catch(error) {
        if (token!==generation) return;
        reset(error.message);
        // Keep the verified address in this open form after a mistyped PIN.
        // Closing the panel always discards it. Never refill a PIN.
        if (connecting && panel) populateAddress(args.ip,args.fingerprint);
      }
    }
    function populateAddress(ip,fp) {
      $('#ll-ip').value=ip;
      $('#ll-fp').value=fp;
      $('#ll-pin').value='';
      $('.ll-read').textContent='核对设备　'+ip+' · '+fmt(fp);
      $('.ll-manual').open=false;
    }
    async function decide(allow) {
      if (phase!=='pending') return;
      const token=generation;
      phase=allow?'approving':'denying';
      for (const button of $('.ll-actions').querySelectorAll('button')) button.disabled=true;
      if (!allow) alert('正在拒绝遥控请求…');
      try {
        // Native approval wakes the connection worker. Wait for its closed
        // status before stopping the bridge so it can send the refusal first.
        await request('approve',{allow});
      } catch(error) {
        if (token===generation) reset(error.message);
      }
    }
    async function scan(file) {
      if (!file || phase) return;
      const token=++generation;
      $('.ll-controller').disabled=true;
      $('#ll-ip').value=$('#ll-fp').value=$('#ll-pin').value='';
      $('.ll-read').textContent='';
      try {
        const raw=await photoQR.scan(file);
        if (token!==generation) return;
        const [id,ip,fp,...extra]=(raw||'').split('|');
        if (id!=='GYL1' || extra.length || !validIP(ip) || !/^[a-f0-9]{64}$/i.test(fp)) {
          $('.ll-manual').open=true;
          throw new Error('请使用补光屏上的设备联动二维码，也可手动填写 IP 和指纹。');
        }
        populateAddress(ip,fp);
        alert();
      } catch(error) {
        if (token===generation) alert(error.message);
      } finally {
        if (token===generation) $('.ll-controller').disabled=false;
        window.GuangyuWireless?.finishScan?.();
      }
    }
    function connect() {
      const ip=$('#ll-ip').value.trim();
      const fingerprint=$('#ll-fp').value.replace(/[\s:-]/g,'').toUpperCase();
      const pin=$('#ll-pin').value;
      if (!validIP(ip) || !validFP(fingerprint)) {
        $('.ll-manual').open=true;
        return alert('请扫描二维码，或输入补光屏的局域网 IP 和指纹。');
      }
      if (!/^\d{6}$/.test(pin)) return alert('请输入补光屏显示的 6 位临时配对码。');
      pair('connect',{ip,fingerprint,pin});
    }
    function controllerForm() {
      const capture=navigator.userAgent.includes('GuangyuCapture/1');
      view(`<p>在平板选择「作为补光屏」，显示配对码。两台设备需使用同一个私人 Wi-Fi 或热点。</p>
        <fieldset class="ll-controller"><div class="ll-actions">
        ${capture?`<label class="ll-button">${icon('camera',19)}拍摄二维码<input type="file" capture="environment" accept="image/jpeg"></label>`:''}
        <label class="ll-button">${icon('qr',19)}从图片识别<input type="file" accept="image/*"></label>
        </div><small class="ll-read"></small>
        <details class="ll-manual"><summary>手动输入 IP 和设备指纹</summary>
        <label>补光屏 IP<input id="ll-ip" maxlength="15" placeholder="例如 192.168.1.34" autocomplete="off" inputmode="decimal"></label>
        <label>设备指纹<input id="ll-fp" maxlength="80" placeholder="补光屏显示的 16 位字符" autocomplete="off" spellcheck="false" autocapitalize="characters"></label></details>
        <label>临时配对码<input id="ll-pin" type="password" maxlength="6" placeholder="补光屏上的 6 位数字" autocomplete="off" inputmode="numeric"></label>
        <button class="ll-button ll-primary" data-ll="connect">请求遥控</button></fieldset>`);
    }
    async function lampForm() {
      const token=generation;
      view(`<p>连接手机热点或同一私人 Wi-Fi，选择本机地址。扫码和确认后，另一台设备才可以控制这块屏幕。</p>
        <label>本机 IP<select id="ll-host" disabled><option>正在查找本地网络…</option></select></label>
        <button class="ll-button ll-primary" data-ll="listen" disabled>显示配对码</button>
        <button data-ll="refresh" class="ll-retry">刷新地址</button>`);
      try {
        const list=(await request('addresses')).filter(item=>validIP(item.ip));
        if (token!==generation) return;
        const select=$('#ll-host');
        if (!list.length) throw new Error('请先接入私人 Wi-Fi 或热点后刷新地址。');
        select.textContent='';
        list.forEach(({ip,name})=>select.add(new Option([ip,name].filter(Boolean).join(' · '),ip)));
        select.disabled=false;
        $('[data-ll="listen"]').disabled=false;
      } catch(error) {
        if (token===generation) {
          $('#ll-host').options[0].textContent='暂无可用地址';
          alert(error.message);
        }
      }
    }
    function setup(reason) {
      if (!bridge) {
        view('<div class="ll-card"><h3>局域网遥控</h3><p>需要两台安装新版光屿的 Android 设备。网页预览可以继续使用单屏补光。</p></div>');
      } else if (state.connected) showConnected();
      else {
        for (const b of panel.querySelectorAll('[data-ll-tab]')) b.setAttribute('aria-pressed',b.dataset.llTab===tab);
        if (tab==='controller') controllerForm();
        else lampForm();
      }
      if (reason) alert(reason);
    }
    function open() {
      if (disposed || panel) return;
      panel=document.createElement('dialog');
      panel.className='light-link';
      panel.setAttribute('aria-labelledby','ll-title');
      panel.innerHTML=`<header><h2 id="ll-title">${icon('wifi',22)}设备联动</h2>
        <button data-ll="back" aria-label="关闭设备联动">${icon('close',22)}</button></header>
        <div class="ll-tabs"><button data-ll-tab="controller">遥控其他屏幕</button>
        <button data-ll-tab="lamp">作为补光屏</button></div><div class="ll-body"></div>`;
      document.body.append(panel);
      panel.addEventListener('cancel',event=>{ if(event.target===panel){event.preventDefault(); back();} });
      panel.addEventListener('change',event=>{
        if (event.target.type!=='file') return;
        const file=event.target.files[0];
        event.target.value='';
        scan(file);
      });
      panel.addEventListener('input',event=>{
        if (['ll-ip','ll-fp'].includes(event.target.id)) $('.ll-read').textContent='';
      });
      panel.addEventListener('click',event=>{
        const b=event.target.closest('button');
        if (!b || b.disabled) return;
        if (b.dataset.llTab && b.dataset.llTab!==tab && !phase) {
          stop();
          tab=b.dataset.llTab;
          setup();
        } else if (b.dataset.llMode) choose(b.dataset.llMode);
        else switch(b.dataset.ll) {
          case 'back': back(); break;
          case 'listen': pair('start',{ip:$('#ll-host').value}); break;
          case 'refresh': stop(); setup(); break;
          case 'connect': connect(); break;
          case 'allow': decide(true); break;
          case 'deny': decide(false); break;
          case 'disconnect': reset('已断开，可以重新配对。'); break;
          case 'cancel': reset(); break;
        }
      });
      setup();
      panel.showModal();
    }
    document.addEventListener('visibilitychange',visibility);
    return {open,back,close,state:snapshot,send};
  }

  window.LightLink={create};
})();

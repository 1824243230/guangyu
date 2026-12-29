(() => {
  'use strict';
  const E=window.LightEngine, times=[5,10,20,30], key='gy:lights';
  const modes=[['preset','预设','stack'],['white','白光','sun'],['color','彩光','palette'],['gradient','渐变','split'],
    ['shape','图案','heart'],['effect','动态','shine'],['paint','创作','edit'],['test','测试屏','focus']];
  const fixed=['#FF5963','#FF913F','#FFD86C','#61F1AC','#26DAFF','#3E81FF','#8E58FF','#FF78CC','#FFFFFF'];
  const names=Object.fromEntries(modes.map(([id,n])=>[id,n]));
  const escape=(text='')=>String(text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const bound=(x,l,h)=>Math.max(l,Math.min(h,x));
  const isColor=value=>/^#[\da-f]{6}$/i.test(value);
  const privateModes=['paint','image'];
  const previewModes=['shape','image','text'];
  const modeTab=mode=>({split:'gradient',text:'shape',image:'shape',scan:'paint'})[mode]||mode;
  const reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const builtin=i=>({...E.defaults,mode:'gradient',angle:18,a:E.presets[i].a,b:E.presets[i].b});
  const validParams=p=>p && typeof p==='object' && Object.keys(p).length===Object.keys(E.defaults).length &&
    Object.entries(E.normalize(p)).every(([k,v])=>p[k]===v);
  const valid=rows=>Array.isArray(rows)&&rows.length<=40&&rows.every(r=>r&&/^lamp-[a-f0-9]{16}$/.test(r.id)&&
    typeof r.name==='string'&&r.name.length>0&&r.name.length<=32&&validParams(r.params)&&
    Number.isInteger(r.brightness)&&r.brightness>=0&&r.brightness<=100&&
    typeof r.frozen==='boolean'&&Number.isFinite(r.elapsed)&&r.elapsed>=0&&r.elapsed<=86400&&
    (!r.source||typeof r.source==='string'&&r.source.length<450000&&/^data:image\/(webp|png);base64,[a-zA-Z0-9+/=]+$/.test(r.source)));
  function stored(){
    try {const list=JSON.parse(localStorage.getItem(key)); if(valid(list)) return list;} catch {}
    return [];
  }
  function options(current){
    const entries=stored().map(v=>[v.id,'我的 · '+v.name]).concat(E.presets.map((v,i)=>['preset-'+i,v.name]));
    if(current&&!entries.some(([id])=>id===current)) entries.push([current,'原方案已删除']);
    return entries;
  }
  const button=(id,label,glyph='',cls='')=>`<button type="button" class="${cls}" data-l="${id}">${glyph?icon(glyph,19):''}${label}</button>`;
  const title=(s,other='')=>`<div class="lt-title"><strong>${s}</strong>${other}</div>`;
  const group=(k,items,value)=>`<div class="lt-group">${items.map(([id,n])=>`<button data-choice="${k}" data-value="${id}" aria-pressed="${value===id}">${n}</button>`).join('')}</div>`;
  function range(k,label,value,min=0,max=100,suffix='%',step=1,css=''){
    return `<label class="lt-range ${css}"><span>${label}</span><input type="range" data-range="${k}" min="${min}" max="${max}" value="${value}" step="${step}" aria-label="${label}"><output data-unit="${suffix}">${value}${suffix}</output></label>`;
  }
  function swatches(colors){
    return `<div class="lt-swatches">${colors.map(v=>`<button data-color="${v}" aria-label="${v}"></button>`).join('')}</div>`;
  }
  function createCanvas(w,h){
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;
  }
  function editor(){
    return `<div class="lt-editor">
      <header class="lt-top">
        <button data-l="back" aria-label="返回">${icon('back')}</button><h1>幻彩光室</h1>
        <span class="lt-sub">创意补光</span>
        <button data-l="link">${icon('wifi',18)}<span>设备联动</span></button>
        <button data-l="guide" aria-label="拍摄指南">${icon('help',21)}</button>
      </header>
      <div class="lt-grid">
        <section class="lt-left">
          <div class="lt-preview"><canvas aria-label="光源预览"></canvas></div>
          <div class="lt-readout"><div><b></b><small></small></div>
            <div class="lt-clock">${icon('history',16)}<select aria-label="定时熄灯" id="lt-timer">${times.map(n=>`<option value="${n}" ${n===10?'selected':''}>${n} 分钟</option>`).join('')}</select></div>
          </div>
          <p class="lt-hint"></p>
          ${range('brightness','亮度',40,0,100,'%','1','lt-bright')}
          <div class="lt-shortcuts">
            ${button('save','存预设','add')}${button('mine','我的','stack')}
            ${button('freeze','定格','focus')}${button('settings','设置','sort')}
          </div>
          <div class="lt-channel" hidden></div>
          <p class="lt-warning" hidden></p>
        </section>
        <section class="lt-right">
          <div class="lt-nav">${modes.map(([id,n,s])=>`<button data-tab="${id}">${icon(s,19)}${n}</button>`).join('')}</div>
          <div class="lt-details"></div>
        </section>
        <footer class="lt-actions">${button('dark','熄灯','sun')}${button('start','全屏补光','screen')}</footer>
      </div>
    </div>
    <div class="lt-output" hidden>
      <canvas aria-label="补光屏，轻触显示控制，双击熄灯，长按两秒解锁"></canvas>
      <div class="lt-hud" hidden><small></small><div>
        ${button('exit','退出','back')}${button('freeze','定格')}${button('lock','锁定','lock')}${button('dark','立即熄灯')}
      </div></div>
    </div>
    <div class="lt-modal" hidden><section><div class="lt-title"><strong></strong><button data-l="dismiss" aria-label="关闭">${icon('close')}</button></div><div class="lt-modal-body"></div></section></div>
    <div role="status" class="lt-toast" hidden></div>
    <input type="file" accept="image/*" hidden>`;
  }
  let active;
  function open(initial,onClose){
    if(active) return;
    const host=document.createElement('dialog');
    host.className='lt-shell';host.setAttribute('aria-label','幻彩光室');host.innerHTML=editor();
    document.body.append(host);document.documentElement.classList.add('lt-lock');host.showModal();
    const $=s=>host.querySelector(s), all=s=>[...host.querySelectorAll(s)];
    const preview=$('.lt-preview canvas'),details=$('.lt-details'),modal=$('.lt-modal');
    let preset=3,p=builtin(preset),tab='preset',brightness=40,timer=10,locked=false,orientation=true;
    let frozen=false,origin=performance.now(),offset=0,deadline=0,frame,last=0,dirty=true,disconnected=false;
    let drawing,ink='#FF92CA',brush=7,tool='pen',history=[],photo=null,scanPicture=null,extract=[],pickKind;
    let customName='',colorKey='a',rememberedHue=0,colorspace='rgb',wheelHSV=null;
    let toastTimeout,confirmTask,previousFocus,loading=0;
    let remoteLit=false,remoteDark=false,receiving=false,remoteDeadline=0,link;
    let mode='remote',status={role:'none',connected:false};
    const localSource=()=>p.mode==='paint'?drawing:p.mode==='image'?photo:p.mode==='scan'?scanPicture:null;
    const elapsed=()=>offset+(frozen?0:(performance.now()-origin)/1000);
    const resetTime=(t=0,pause=false)=>{origin=performance.now();offset=t;frozen=pause;};
    const controller=()=>status.connected&&status.role==='controller';
    const lamp=()=>status.connected&&status.role==='lamp';
    const controlsLamp=()=>controller()&&mode!=='independent';
    const canSend=()=>!privateModes.includes(p.mode)&&!(p.mode==='scan'&&scanPicture);
    const output=LightOutput.create(host,{
      get:()=>({params:p,brightness,locked,orientation,frozen,deadline}),redraw,notice,dark,
      level:value=>{brightness=value;output.setScreen();update(true);}
    });
    function notice(s){
      const el=$('.lt-toast');el.textContent=s;el.hidden=false;clearTimeout(toastTimeout);
      toastTimeout=setTimeout(()=>el.hidden=true,3100);
    }
    function closeModal(){
      modal.hidden=true;$('.lt-modal-body').textContent='';
      confirmTask=null;
      if(previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
      previousFocus=null;
    }
    function sheet(label,body){
      if(modal.hidden) previousFocus=document.activeElement;
      $('.lt-modal strong').textContent=label;$('.lt-modal-body').innerHTML=body;
      modal.hidden=false;modal.querySelector('section').scrollTop=0;
      modal.querySelector('button').focus({preventScroll:true});
    }
    function loop(now){
      frame=null;
      if(disconnected||document.hidden)return;
      const live=output.live(), running=!frozen&&E.isAnimated(p)&&!output.dark();
      const max=live?30:20;
      if(dirty||(running&&now-last>1000/max-2)){
        last=now;dirty=false;
        const t=elapsed();
        if(live) output.draw({params:p},t,localSource());
        else {
          LightOutput.fit(preview,E.isAnimated(p));
          E.draw(preview,p,t,localSource());
          preview.style.opacity=String(Math.pow(brightness/100,.26));
        }
      }
      if(running) frame=requestAnimationFrame(loop);
    }
    function redraw(){
      dirty=true;
      if(!frame&&!disconnected&&!document.hidden)frame=requestAnimationFrame(loop);
    }
    function openLink(){
      if (!link) {notice('当前设备不支持联动');return;}
      link.open();
    }
    function syncControls(s){
      status=s;mode=s.mode||'remote';
      $('[data-l=link] span').textContent=s.connected?(s.role==='lamp'?'手机遥控中':'已连接'):s.label||'设备联动';
      $('[data-l=link]').classList.toggle('lt-connected',s.connected);
      const channel=$('.lt-channel');
      channel.hidden=!s.connected;
      if(s.connected) {
        const info=[s.role==='lamp'?'补光屏 · 等待手机指令':({sync:'同步 · 两屏同色',independent:'独立 · 调整本机',remote:'遥控 · 调整补光屏'})[mode],
          s.battery>=0?'对端电量 '+s.battery+'%':'',s.thermal>=3?'对端较热':''].filter(Boolean);
        channel.textContent=info.join('　');
      }
      refreshAction();
    }
    function changeMode(next){
      const wasIndependent=mode==='independent';
      mode=next;
      if(output.live()&&controller()) stopLocal();
      // Reconcile the lamp with this editor without restarting its countdown.
      update(wasIndependent);
    }
    function drop(reason){
      if(output.live())stopLocal();
      remoteLit=remoteDark=receiving=false;remoteDeadline=0;deadline=0;
      refreshAction();
      notice(reason||'已断开灯光联动');
    }
    function command(action,msg){
      if(disconnected||!status.connected) return;
      if(action==='off'||action==='stop'){
        if(controller()){
          remoteLit=false;remoteDark=action==='off';remoteDeadline=0;
          if(mode==='sync'&&output.live()) stopLocal();
        }else if(receiving){
          if(action==='off')output.off();
          else stopLocal();
        }
        refreshAction();return;
      }
      if(!lamp()||document.hidden||!msg||!validParams(msg.params)||privateModes.includes(msg.params.mode))return;
      if(!['update','start','freeze'].includes(action)||action!=='start'&&(!receiving||!output.live()||output.dark()))return;
      if(action==='start'&&!receiving&&output.live())return;
      if(!modal.hidden)closeModal();
      if(action==='start')link?.back();
      p=E.normalize(msg.params);preset=-1;tab=modeTab(p.mode);customName='';
      if(p.mode==='scan')scanPicture=null;
      timer=times.includes(msg.timer)?msg.timer:10;
      brightness=bound(Number.isFinite(msg.brightness)?Math.round(msg.brightness):30,0,100);
      resetTime(Number.isFinite(msg.elapsed)?bound(msg.elapsed,0,86400):0,!!msg.frozen);
      if(action==='start'){
        deadline=Date.now()+timer*60000;receiving=true;
        locked=!!msg.locked;output.start();output.setLock(locked);
      }
      if(output.live()){output.setScreen();output.refresh();redraw();}
    }
    if(window.LightLink){
      link=LightLink.create({onState:syncControls,onCommand:command,onDrop:drop,onMode:changeMode});
      syncControls(link.state());
    }
    function send(action){
      if(!controller())return false;
      if(['off','stop'].includes(action))return link.send(action);
      if(!canSend())return false;
      const params=E.normalize(p);
      if(params.mode!=='text')params.text=E.defaults.text;
      return link.send(action,{params,brightness,timer,locked,frozen,elapsed:elapsed(),preset});
    }
    function refreshAction(){
      const start=$('[data-l=start]'),blk=$('.lt-actions [data-l=dark]');
      const current=controlsLamp();
      const warn=$('.lt-warning');
      warn.hidden=!(current&&!canSend());
      warn.textContent=warn.hidden?'':'图片与手绘仅在本机使用，请切换至独立调光。';
      const label=current?(mode==='sync'?'双屏补光':remoteLit?'结束遥控补光':remoteDark?'恢复补光屏':'点亮补光屏'):'全屏补光';
      if(start.textContent!==label)start.innerHTML=icon('screen',20)+label;
      blk.disabled=!controller()||!remoteLit;
      blk.hidden=!controller();
      $('#lt-timer').disabled=!!(current&&remoteLit);
      start.disabled=lamp()||current&&!canSend();
    }
    function exitLight(){
      const wasReceiving=receiving;
      stopLocal();
      if(wasReceiving)link?.send('stop');
      render();refreshAction();
    }
    function stopLocal(){
      output.exit();deadline=0;
      if(receiving) {
        receiving=false;locked=false;colorKey='a';wheelHSV=null;
        render();
      }
      refreshAction();
    }
    function start(){
      if(output.live()||lamp())return;
      if((p.mode==='scan'||p.mode==='text'&&p.scroll)&&!frozen)resetTime();
      if(['image','paint'].includes(p.mode)&&!localSource()){notice('请先选择图案或在预览区作画');return;}
      if(controlsLamp()){
        if(mode==='remote'&&remoteLit) {
          send('stop');remoteLit=false;remoteDark=false;remoteDeadline=0;refreshAction();return;
        }
        if(!send('start')){notice('未能发送灯光，请查看设备联动状态');return;}
        remoteLit=true;remoteDark=false;remoteDeadline=Date.now()+timer*60000;
        refreshAction();
        if(mode==='remote')return;
      }
      deadline=Date.now()+timer*60000;
      $('.lt-toast').hidden=true;
      output.start();
      if(locked)notice('长按两秒解锁，双击熄灯');
    }
    function dark(value){
      if(value) {
        if(output.live())output.off();
        if(receiving)link?.send('off');
        if(controller()&&remoteLit&&(!output.live()||mode==='sync')&&send('off')){
          remoteLit=false;remoteDark=true;remoteDeadline=0;
        }
      }else if(receiving){
        notice('请在手机端重新点亮，或退出补光');return;
      }else{
        if(controller()&&mode==='sync'&&remoteDark&&send('start')){
          remoteLit=true;remoteDark=false;remoteDeadline=deadline;
        }
        output.off(false);
      }
      refreshAction();
    }
    function clock(){
      if(document.hidden)return;
      if(output.live()&&Date.now()>=deadline) {
        if(mode==='sync'&&remoteLit){send('stop');remoteLit=false;remoteDeadline=0;}
        exitLight();notice('定时结束，已退出补光');
      }
      if(remoteLit&&remoteDeadline&&Date.now()>=remoteDeadline) {
        send('stop');remoteLit=false;remoteDeadline=0;refreshAction();notice('遥控补光已结束');
      }
      if(output.live())output.status();
      if(controller()&&remoteLit) {
        const n=Math.max(0,Math.ceil((remoteDeadline-Date.now())/1000));
        $('.lt-channel').dataset.left=Math.floor(n/60)+'分'+n%60+'秒';
      } else delete $('.lt-channel').dataset.left;
    }
    const ticker=setInterval(clock,1000);
    function changeVisibility(){
      if(document.hidden){
        if(output.live())exitLight();
        if(remoteLit){send('stop');remoteLit=false;remoteDeadline=0;refreshAction();}
      }else redraw();
    }
    function back(){
      if(link?.back())return true;
      if(!modal.hidden){closeModal();return true;}
      if(output.live()){exitLight();return true;}
      if(remoteLit||remoteDark)send('stop');
      disconnected=true;++loading;
      link?.close();clearInterval(ticker);clearTimeout(toastTimeout);cancelAnimationFrame(frame);
      resize.disconnect();window.removeEventListener('resize',redraw);
      document.removeEventListener('visibilitychange',changeVisibility);
      window.removeEventListener('pagehide',leave);
      host.close();host.remove();document.documentElement.classList.remove('lt-lock');active=null;onClose?.();return true;
    }
    function leave(){if(output.live())exitLight();}
    const resize=new ResizeObserver(redraw);resize.observe(preview);resize.observe($('.lt-output canvas'));
    document.addEventListener('visibilitychange',changeVisibility);
    window.addEventListener('resize',redraw);window.addEventListener('pagehide',leave);
    host.oncancel=e=>{if(e.target===host){e.preventDefault();back();}};
    active={back};
    function caption(){
      const pair=E.presets[preset];
      if(customName)return [customName,'我的预设','可继续调整，另存一份新的灯光方案。'];
      if(tab==='preset'&&pair)return [pair.name,pair.en,pair.hint];
      const label=(list,id)=>list.find(v=>v[0]===id)?.[1]||'';
      switch(p.mode){
        case 'white':return ['柔白光',p.temp+' K · '+E.kelvin(p.temp,p.tint),'平板置于脸侧前方约 45°，从较低亮度开始试拍。色温为屏幕模拟值。'];
        case 'color':return ['单色光',p.a,'用斜侧光勾勒轮廓。可从本机参考照片中提取颜色。'];
        case 'gradient':case 'split':return [p.mode==='split'?'双色分区':'渐变光',p.a+' / '+p.b,'适合反光饰品。要让脸部两侧明显分色，建议用两台设备独立补光。'];
        case 'shape':return [label(E.shapes,p.shape),'眼神光','拖动预览定位图案，靠近镜头侧上方，让眼睛映出亮形。'];
        case 'text':return ['霓虹文字',p.a,'拖动调整位置。拍摄玻璃、墨镜倒影时可以开启镜像。'];
        case 'effect':return [label(E.effects,p.effect),frozen?'已定格':'动态光','选择合适的光影后点「定格」，再全屏补光。'];
        case 'image':return ['自选图案','本机','上传透明底图案，拖动定位。图像只在本机显示。'];
        case 'paint':return ['分区画板','本机','直接在预览区绘制。屏幕方向改变时，图案会随画布铺满。'];
        case 'scan':return ['光绘灯条',scanPicture?'图片扫描':'彩虹流光','固定相机并长曝光，竖握屏幕匀速横移。全屏时从头播放。'];
        case 'test':return [label(E.tests,p.test),'条纹测试','对着屏幕拍摄并放大检查条纹。调整快门速度或屏幕亮度后对比。'];
      }
    }
    function update(broadcast=false,action='update'){
      const [label,subtitle,hint]=caption();
      $('.lt-readout b').textContent=label;$('.lt-readout small').textContent=subtitle;
      $('.lt-hint').textContent=hint;
      $('.lt-preview').dataset.mode=p.mode;
      const hold=$('.lt-shortcuts [data-l=freeze]');
      hold.disabled=!E.isAnimated(p);hold.setAttribute('aria-pressed',String(frozen));
      hold.innerHTML=icon('focus',18)+(frozen?'继续':'定格');
      all('[data-range]').forEach(v=>{
        const k=v.dataset.range;
        const val=k==='brightness'?brightness:k==='brush'?brush:p[k];
        v.value=val;
        v.style.setProperty('--lt-level',100*(val-v.min)/(v.max-v.min)+'%');
        v.nextElementSibling.textContent=val+v.nextElementSibling.dataset.unit;
      });
      if($('.lt-cycle'))$('.lt-cycle').textContent=(1200/p.speed).toFixed(1)+' 秒 / 周期';
      $('#lt-timer').value=timer;
      output.refresh();
      refreshAction();
      if(broadcast&&controlsLamp()&&(remoteLit||remoteDark)){
        if(!canSend()){
          if(send('stop')){remoteLit=remoteDark=false;remoteDeadline=0;refreshAction();}
          else notice('熄灯指令未送达，请在补光屏上手动停止');
        }else if(remoteLit&&!send(action))notice('灯光指令未送达，请检查连接');
      }
      redraw();
    }
    function colorTools(keys=['a']){
      if(!keys.includes(colorKey))colorKey=keys[0];
      return `<div class="lt-colors">${keys.map(k=>`<button data-keycolor="${k}" aria-pressed="${k===colorKey}"><i></i><span></span></button>`).join('')}
        ${button('picker','取色','album')}</div>${swatches(fixed)}
        ${extract.length?'<p class="lt-note">照片取色</p>'+swatches(extract):''}
        <div class="lt-color-edit">
          <div class="lt-wheel" role="group" aria-label="色相与饱和度"><i></i></div>
          <div class="lt-color-fields">
            <div class="lt-color-modes">${group('space',[['rgb','RGB'],['hsv','HSV']],colorspace)}</div>
            <label class="lt-hex">HEX<input data-hex maxlength="7" spellcheck="false" aria-label="HEX 色值"></label>
            <div class="lt-channels">${(colorspace==='rgb'?['R','G','B']:['H','S','V']).map((k,i)=>`<label>${k}<input type="number" inputmode="numeric" data-channel="${i}" aria-label="${k}" min="0" max="${colorspace==='rgb'?255:i===0?360:100}"></label>`).join('')}</div>
          </div></div>`;
    }
    function refreshColors(skip=null){
      const wheel=$('.lt-wheel');
      if(!wheel){
        if(p.mode==='shape'||p.mode==='text')all('[data-color]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.color===p.a));
        return;
      }
      const value=p[colorKey],rgb=[1,3,5].map(i=>parseInt(value.slice(i,i+2),16));
      const hsv=wheelHSV||E.toHSV(value);
      // An explicitly edited HSV hue is meaningful even before saturation rises.
      if(wheelHSV||hsv[1])rememberedHue=hsv[0];
      else hsv[0]=rememberedHue;
      all('[data-keycolor]').forEach(el=>{
        const hex=p[el.dataset.keycolor];
        el.firstElementChild.style.backgroundColor=hex;
        el.lastElementChild.textContent=hex;
      });
      const hex=$('[data-hex]');if(skip!==hex)hex.value=value;
      all('[data-channel]').forEach((el,i)=>{if(skip!==el)el.value=(colorspace==='rgb'?rgb:hsv)[i];});
      const dot=wheel.firstElementChild,a=hsv[0]*Math.PI/180;
      dot.style.left=(50+Math.sin(a)*hsv[1]*.5)+'%';dot.style.top=(50-Math.cos(a)*hsv[1]*.5)+'%';
      dot.style.background=value;
      all('[data-color]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.color===value));
    }
    function applyColor(hex,skip=null,hsv=null){
      if(!isColor(hex))return;
      p[colorKey]=hex.toUpperCase();wheelHSV=hsv;customName='';
      refreshColors(skip);update(true);
    }
    const size=()=>range('size','发光面积',p.size,5);
    const soft=()=>range('soft','边缘柔化',p.soft);
    const toggle=(id,label)=>`<button class="lt-toggle" aria-pressed="${p[id]}" data-bool="${id}">${label}</button>`;
    const position=()=>size()+range('angle','旋转',p.angle,-180,180,'°')+
      `<div class="lt-flex">${toggle('mirror','镜像')}${button('center','回到中心','focus')}</div>`;
    function chips(){
      return E.presets.map(({name},i)=>`<button data-preset="${i}" aria-pressed="${preset===i}"><i></i><span>${name}</span></button>`).join('');
    }
    function motionTools(){
      return '<div class="lt-flex">'+toggle('reverse','反向播放')+'<span class="lt-cycle"></span></div>'+
        range('speed','速度',p.speed,10,200);
    }
    function content(){
      switch(tab){
        case 'preset':return title('主题灯光',button('fine','微调颜色','edit'))+`<div class="lt-presets">${chips()}</div>`;
        case 'white':return title('模拟色温',button('neutral','中性白'))+
          group('temp',[[2700,'暖黄'],[4000,'暖白'],[5600,'日光'],[6500,'纯白'],[8000,'冷蓝']],p.temp)+
          range('temp','色温',p.temp,1800,10000,' K',50,'lt-temp')+range('tint','绿 / 洋红',p.tint,-100,100,'',1,'lt-tint')+size()+soft();
        case 'color':return title('彩色补光')+colorTools()+size()+soft();
        case 'gradient':return group('mode',[['gradient','平滑渐变'],['split','双色分区']],p.mode)+
          (p.mode==='gradient'?`<div class="lt-flex">${toggle('triple','增加中间色')}${button('swap','交换两端')}</div>`:'')+
          colorTools(p.mode==='gradient'&&p.triple?['a','c','b']:['a','b'])+
          range('angle','方向',p.angle,-180,180,'°')+range('balance',p.mode==='split'?'分区比例':'渐变中点',p.balance)+
          (p.mode==='split'?soft():'');
        case 'shape':return group('mode',[['shape','眼神光'],['text','霓虹字'],['image','自选图案']],p.mode)+
          (p.mode==='image'?button('image','选择图片','upload','lt-wide'):
          (p.mode==='shape'?`<div class="lt-shapes">${E.shapes.map(([id,n])=>`<button data-shape="${id}" aria-pressed="${p.shape===id}"><canvas width="90" height="66"></canvas>${n}</button>`).join('')}</div>`:
            `<label class="lt-text">发光文字<input maxlength="24" data-text value="${escape(p.text)}"></label>`)+
          `<div class="lt-flex">${toggle('fill',p.fill?'实心':'描边')}${range('stroke','线宽',p.stroke,1,30,'')}</div>`+
          (p.mode==='shape'&&['window','blinds'].includes(p.shape)?range('balance','间隔',p.balance):'')+
          swatches(fixed)+(p.mode==='text'?'<div class="lt-flex">'+toggle('scroll','滚动字幕')+'</div>'+(p.scroll?motionTools():''):''))+position();
        case 'effect':return title('动态光效',button('effectReset','恢复灯效'))+
          `<div class="lt-effects">${E.effects.map(([id,label])=>`<button data-effect="${id}" aria-pressed="${p.effect===id}"><canvas width="210" height="71"></canvas>${label}</button>`).join('')}</div>`+
          motionTools()+range('depth','变化强度',p.depth)+
          range('variance','随机变化',p.variance)+
          title('周期明暗','<span class="lt-cycle-note">相对主亮度</span>')+
          range('low','最低亮度',p.low)+range('high','最高亮度',p.high)+colorTools(['a','b']);
        case 'paint':return group('mode',[['paint','分区画板'],['scan','光绘灯条']],p.mode)+
          (p.mode==='scan'?title('长曝光光绘','<span class="lt-cycle"></span>')+
            `<div class="lt-flex">${button('scan','扫描图片','album')}${button('rainbow','彩虹')}${toggle('mirror','反向')}</div>`+
            range('speed','速度',p.speed,10,200)+
            '<p class="lt-note">相机固定后开启长曝光。把屏幕竖起来朝向镜头，按一个周期从左到右匀速移动。导入图片后，屏幕将从左到右逐列显示图像。</p>':
            title('在预览区绘制',button('undo','撤销','back'))+
            group('tool',[['pen','画笔'],['rect','矩形'],['circle','椭圆'],['erase','橡皮']],tool)+
            swatches(fixed)+range('brush','笔宽',brush,1,45)+
            `<div class="lt-flex">${button('blank','清空画板','trash')}${button('paintfill','填充画板','palette')}</div>`);
        case 'test':return title('屏幕条纹测试')+
          `<div class="lt-effects">${E.tests.map(([id,n])=>`<button data-test="${id}" aria-pressed="${id===p.test}"><canvas width="156" height="54"></canvas>${n}</button>`).join('')}</div>
          <p class="lt-note">先选中灰并全屏，固定曝光，分别试拍几档快门。放大照片检查是否有明暗条纹，再调节快门或亮度进行对比。若机身支持，可微调可变快门。这是供相机试拍的测试图，不会自动检测条纹或测量照度。</p>`;
      }
    }
    function render(reset=false,broadcast=false){
      all('[data-tab]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.tab===tab)));
      details.innerHTML=content();
      all('[data-color]').forEach(el=>el.style.setProperty('--lt-color',el.dataset.color));
      all('[data-preset]').forEach((el,i)=>{
        el.style.setProperty('--ca',E.presets[i].a);
        el.style.setProperty('--cb',E.presets[i].b);
      });
      all('[data-shape]').forEach(b=>E.draw(b.firstChild,{mode:'shape',shape:b.dataset.shape,a:'#DFE7FF',size:84}));
      all('[data-effect]').forEach(b=>E.draw(b.firstChild,{mode:'effect',effect:b.dataset.effect,...E.effectColors(b.dataset.effect)},3));
      all('[data-test]').forEach(b=>E.draw(b.firstChild,{mode:'test',test:b.dataset.test}));
      if(p.mode==='paint') all('[data-color]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.color===ink));
      refreshColors();
      if(reset){details.scrollTop=0;$('.lt-right').scrollTop=0;$('.lt-left').scrollTop=0;}
      update(broadcast);
    }
    function selectPreset(i){
      preset=i;tab='preset';customName='';p=builtin(i);wheelHSV=null;colorKey='a';resetTime();render(false,true);
    }
    function switchMode(id){
      if(id==='preset'){selectPreset(preset>=0?preset:3);return;}
      const same=(modeTab(id)===tab);
      const prev=p;
      if(!same) p={...E.defaults,a:p.a,b:p.b,c:p.c};
      tab=id==='image'?'shape':modeTab(id);
      p.mode=id;customName='';wheelHSV=null;colorKey='a';
      if(id==='shape'&&!same){p.a='#FFFFFF';p.size=80;}
      if(id==='text'){p.size=90;p.stroke=3;}
      if(id==='image'){p.size=95;}
      if(id==='effect') Object.assign(p,E.effectColors(p.effect));
      if(id==='gradient'&&prev.mode==='gradient') p={...prev};
      if(id==='paint'&&!drawing) drawing=createCanvas(960,600);
      resetTime(0,reduced.matches&&E.isAnimated(p));
      render(true,true);
    }
    function resizeSource(source,max){
      const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height;
      const ratio=Math.min(1,max/Math.max(w,h));
      const canvas=createCanvas(Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio)));
      canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
      return canvas;
    }
    function loadImage(src){
      const image=new Image();image.src=src;
      return image.decode().then(()=>image);
    }
    function choosePhoto(kind){
      if(status.connected){notice('选择本机图片会中断遥控，请先断开设备');return;}
      pickKind=kind;
      $('input[type=file]').click();
    }
    $('input[type=file]').onchange=async e=>{
      const file=e.target.files[0];if(!file)return;e.target.value='';
      if(file.size>64*1024*1024){notice('请选择 64 MiB 以内的图片');return;}
      const request=++loading,src=URL.createObjectURL(file);
      try{
        const image=await loadImage(src);
        if(disconnected||request!==loading||output.live())return;
        const canvas=resizeSource(image,1600);
        if(pickKind==='picker'){
          extract=E.palette(canvas,6);
          if(!extract.length)throw new Error();
          render();applyColor(extract[0]);notice('已提取 '+extract.length+' 种颜色，点击色块应用');
        }else{
          if(pickKind==='scan')scanPicture=canvas;else photo=canvas;
          switchMode(pickKind);
        }
      }catch{notice('无法读取这张图片，请试试 JPG、PNG 或 WebP');}
      finally{URL.revokeObjectURL(src);}
    };
    function save(){
      if(stored().length>=40){notice('最多保存 40 个方案，请先删除不用的预设');return;}
      if(privateModes.includes(p.mode)&&!localSource()){notice('请先选择一张图案');return;}
      sheet('保存灯光预设',`<form class="lt-save"><label class="lt-text">预设名<input required maxlength="32" value="${escape(customName||caption()[0])}" aria-label="预设名"></label>
        <p class="lt-note">记录光色、亮度与定格状态，可在工作台的拍摄记录中关联。${localSource()?'将同时保存缩小的图案。':''}</p>
        <button class="lt-wide" type="submit">保存到本机</button></form>`,'save');
      $('.lt-save').onsubmit=e=>{
        e.preventDefault();
        const name=$('.lt-save input').value.trim();
        if(!name){notice('请填写预设名');return;}
        const id='lamp-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>v.toString(16).padStart(2,'0')).join('');
        const entry={name,params:E.normalize(p),brightness,id,frozen,elapsed:frozen?elapsed():0};
        if(localSource())entry.source=resizeSource(localSource(),640).toDataURL('image/webp',.92);
        const entries=[entry,...stored()];
        if(!valid(entries)){notice('这张图案过大，请换用较小的图案');return;}
        try{localStorage.setItem(key,JSON.stringify(entries));}
        catch{notice('本机空间不足，预设未保存');return;}
        closeModal();notice('已保存至「我的」');
      };
      $('.lt-save input').select();
    }
    function mine(){
      const list=stored();
      sheet('我的预设',list.length?list.map((v,i)=>`<div class="lt-saved"><button data-load="${i}"><i></i><span>${escape(v.name)}<small>${names[modeTab(v.params.mode)]} · ${v.brightness}%</small></span></button>
        <button data-remove-light="${i}" aria-label="删除预设">${icon('trash',19)}</button></div>`).join(''):
        '<p class="lt-note">还没有自定义方案。调好颜色后，点「存预设」即可在这里找到。</p>','mine');
      all('[data-load] i').forEach((icon,i)=>{
        const v=list[i].params;
        icon.style.background=v.mode==='white'?E.kelvin(v.temp,v.tint):
          v.mode==='color'?v.a:'linear-gradient(120deg,'+v.a+','+v.b+')';
      });
    }
    async function load(row){
      if(!row||!valid([row])){notice('这个方案已不可用，请重新选择');return;}
      const request=++loading;
      let source;
      if(row.source) {
        try{source=await loadImage(row.source);}catch{notice('无法读取保存的图案');return;}
      }
      if(disconnected||request!==loading||output.live())return;
      closeModal();preset=-1;customName=row.name;p=E.normalize(row.params);
      tab=modeTab(p.mode);brightness=row.brightness;colorKey='a';wheelHSV=null;
      if(p.mode==='image')photo=source;
      if(p.mode==='scan')scanPicture=source;
      if(p.mode==='paint'){drawing=source?resizeSource(source,960):createCanvas(960,600);history=[];}
      resetTime(Number.isFinite(row.elapsed)?bound(row.elapsed,0,86400):0,row.frozen===true||reduced.matches&&E.isAnimated(p));
      render(true,true);
    }
    function settings(){
      const {battery,charging,thermal}=LightOutput.device();
      sheet('补光设置',`<div class="lt-options">
        <label>全屏时锁定方向<input type="checkbox" data-opt="orientation" ${orientation?'checked':''}></label>
        <label>亮屏后防误触<input type="checkbox" data-opt="locked" ${locked?'checked':''}></label>
        <p>本次补光最多持续 ${timer} 分钟。在预览下方可更改定时。退到后台会停止补光与联动。</p>
        <p>轻触屏幕显示控制条，双指上下调亮度，双击熄灯。防误触开启时长按两秒解锁，系统返回键随时退出。</p>
        <p>${battery>=0?'本机电量 '+battery+'%'+(charging?' · 充电中':''):'使用系统面板查看电量'}${thermal>=0?' · '+(thermal>=3?'设备较热':'温控正常'):''}</p>
        <p>从低亮度开始，注意人物舒适度。部分大屏系统可能忽略方向锁。高温时系统可能限制亮度。</p></div>`);
    }
    function guide(){
      sheet('现场拍摄指南',`<div class="lt-guide">
        <h3>近距离人像</h3><p>在较暗环境中，把白光屏放在离脸 40～70 cm 的侧前方，略高于眼睛。先用低亮度试拍，再按现场效果调整。屏幕色温仅供参考。</p>
        <h3>眼神光和道具</h3><p>让心形或圆环靠近镜头侧上方，在眼睛或镜面里找倒影。百叶窗适合拍倒影，清晰的投影需要另用遮光板。发光文字可以镜像。</p>
        <h3>手机遥控平板</h3><p>两端连接同一私人热点，分别进入设备联动。平板作为补光屏，手机验证二维码和临时码，平板确认。遥控时两端都需要留在前台。独立调光时先点亮平板，再切到独立并为手机配色。</p>
        <h3>全屏操作</h3><p>轻触调出控制，双指上下调亮度，双击熄灯。长按两秒解锁，按系统返回键退出。用右侧时钟设定时长。</p>
        <h3>避免画面条纹</h3><p>使用测试屏的中灰画面，按不同快门速度试拍并放大检查。屏幕光源适合近拍与暗部补光，户外强光下效果有限。</p></div>`);
    }
    function rememberPaint(){
      history.push(drawing.getContext('2d').getImageData(0,0,drawing.width,drawing.height));
      if(history.length>7)history.shift();
    }
    let drag=null;
    const at=(ev,el)=>{
      const r=el.getBoundingClientRect();
      return [bound((ev.clientX-r.left)/r.width,0,1),bound((ev.clientY-r.top)/r.height,0,1)];
    };
    function paint(x,y){
      const ctx=drawing.getContext('2d'),w=drawing.width,h=drawing.height;
      const x0=drag.x*w,y0=drag.y*h,X=x*w,Y=y*h;
      ctx.fillStyle=ctx.strokeStyle=tool==='erase'?'#000000':ink;
      if(tool==='circle'||tool==='rect'){
        ctx.putImageData(history[history.length-1],0,0);
        if(tool==='rect')ctx.fillRect(x0,y0,X-x0,Y-y0);
        else{ctx.beginPath();ctx.ellipse((x0+X)/2,(y0+Y)/2,Math.abs(X-x0)/2,Math.abs(Y-y0)/2,0,0,Math.PI*2);ctx.fill();}
      }else{
        ctx.lineWidth=brush*h/100;ctx.lineCap='round';ctx.beginPath();
        ctx.moveTo(x0,y0);ctx.lineTo(X+.01,Y);ctx.stroke();drag.x=x;drag.y=y;
      }
      redraw();
    }
    function pointer(e){
      if(!drag||drag.id!==e.pointerId)return;
      const [x,y]=at(e,drag.el);
      if(drag.el===preview){
        if(p.mode==='paint'){paint(x,y);return;}
        p.x=Math.round(x*100);p.y=Math.round(y*100);update(true);
      }else{
        const h=Math.round((Math.atan2(x-.5,.5-y)*180/Math.PI+360)%360);
        const s=Math.round(Math.min(1,2*Math.hypot(x-.5,y-.5))*100);
        const v=(wheelHSV||E.toHSV(p[colorKey]))[2]||100;
        applyColor(E.hsv(h,s,v),null,[h,s,v]);
      }
    }
    host.addEventListener('pointerdown',e=>{
      if(drag||e.button!==0)return;
      const el=e.target.closest('.lt-wheel,.lt-preview canvas');
      if(!el||el===preview&&p.mode!=='paint'&&!previewModes.includes(p.mode))return;
      const [x,y]=at(e,el);
      drag={id:e.pointerId,x,y,el};el.setPointerCapture(e.pointerId);
      if(p.mode==='paint'&&el===preview)rememberPaint();
      pointer(e);
    });
    host.addEventListener('pointermove',pointer);
    for(const type of ['pointercancel','pointerup','lostpointercapture'])host.addEventListener(type,e=>{
      if(drag?.id===e.pointerId)drag=null;
    });
    host.oninput=e=>{
      const el=e.target,k=el.dataset.range;
      if(k){
        const n=+el.value;
        if(k==='brightness')brightness=n;
        else if(k==='brush')brush=n;
        else {
          if(k==='speed')resetTime(elapsed()*p.speed/n,frozen);
          p[k]=n;customName='';
          if(k==='low')p.high=Math.max(p.high,p.low);
          if(k==='high')p.low=Math.min(p.high,p.low);
          if(!E.isAnimated(p)&&frozen)resetTime(elapsed());
          if(k==='temp')all('[data-choice=temp]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.value===n));
        }
        update(true);
      }else if(el.hasAttribute('data-hex')){
        applyColor('#'+el.value.replace(/^#/,'').trim(),el);
      }else if(el.hasAttribute('data-text')){
        p.text=el.value;update(true);
      }else if(el.hasAttribute('data-channel')&&el.value!==''&&el.validity.valid){
        const values=all('[data-channel]').map(c=>+c.value);
        if(colorspace==='hsv')applyColor(E.hsv(...values),el,values);
        else applyColor('#'+values.map(n=>n.toString(16).padStart(2,'0')).join(''),el);
      }
    };
    host.onchange=e=>{
      const el=e.target;
      if(el.id==='lt-timer')timer=+el.value;
      if(el.hasAttribute('data-hex')||el.hasAttribute('data-channel'))refreshColors();
      if(el.dataset.opt==='orientation')orientation=el.checked;
      if(el.dataset.opt==='locked')locked=el.checked;
    };
    host.onclick=e=>{
      e.stopPropagation();
      const el=e.target.closest('button');
      if(e.target===modal){closeModal();return;}
      if(!el||el.disabled)return;
      const d=el.dataset;
      if(d.tab){if(d.tab!==tab)switchMode(d.tab);return;}
      if(d.preset!=null){selectPreset(+d.preset);return;}
      if(d.choice==='mode'){if(d.value!==p.mode)switchMode(d.value);return;}
      if(d.choice==='temp'){p.temp=+d.value;render(false,true);return;}
      if(d.choice==='space'){colorspace=d.value;render();return;}
      if(d.choice==='tool'){tool=d.value;render();return;}
      if(d.keycolor){colorKey=d.keycolor;wheelHSV=null;render();return;}
      if(d.color){
        if(p.mode==='paint'){ink=d.color;render();}
        else applyColor(d.color);
        return;
      }
      if(d.bool){
        p[d.bool]=!p[d.bool];
        if(d.bool==='scroll')resetTime(0,p.scroll&&reduced.matches);
        render(false,true);return;
      }
      if(d.shape||d.effect||d.test){
        if(d.shape)p.shape=d.shape;
        if(d.effect){p.effect=d.effect;Object.assign(p,E.effectColors(p.effect));wheelHSV=null;resetTime(0,reduced.matches);}
        if(d.test)p.test=d.test;
        customName='';render(false,true);return;
      }
      if(d.load!=null){load(stored()[+d.load]);return;}
      if(d.removeLight!=null){
        const item=stored()[+d.removeLight];if(!item)return;
        sheet('删除预设',`<p>确定删除「${escape(item.name)}」？关联这套灯光的拍摄记录将无法再调用它。</p>${button('delete','确认删除','trash','lt-wide')}`);
        confirmTask=()=>{
          try{localStorage.setItem(key,JSON.stringify(stored().filter(v=>v.id!==item.id)));mine();}
          catch{notice('未能删除，请检查存储空间');}
        };return;
      }
      switch(d.l){
        case 'back':back();break;
        case 'link':openLink();break;
        case 'settings':settings();break;
        case 'guide':guide();break;
        case 'dismiss':closeModal();break;
        case 'delete':confirmTask?.();break;
        case 'start':start();break;
        case 'exit':exitLight();break;
        case 'dark':dark(!output.dark());break;
        case 'lock':output.lock();break;
        case 'freeze':
          resetTime(elapsed(),!frozen);update(true,'freeze');break;
        case 'neutral':p.temp=6500;p.tint=0;render(false,true);break;
        case 'center':p.x=50;p.y=50;p.angle=0;update(true);break;
        case 'effectReset':
          p={...E.defaults,mode:'effect',effect:p.effect,...E.effectColors(p.effect)};
          wheelHSV=null;resetTime(0,reduced.matches);render(true,true);break;
        case 'swap':[p.a,p.b]=[p.b,p.a];wheelHSV=null;render(false,true);break;
        case 'fine':switchMode('gradient');break;
        case 'mine':mine();break;
        case 'save':save();break;
        case 'image':case 'scan':case 'picker':choosePhoto(d.l);break;
        case 'rainbow':scanPicture=null;resetTime();update(true);break;
        case 'undo':if(history.length){drawing.getContext('2d').putImageData(history.pop(),0,0);redraw();}else notice('暂无可撤销笔画');break;
        case 'blank':case 'paintfill':{
          rememberPaint();const ctx=drawing.getContext('2d');ctx.fillStyle=d.l==='blank'?'#000000':ink;ctx.fillRect(0,0,drawing.width,drawing.height);redraw();break;
        }
      }
    };
    if(initial&&/^preset-\d+$/.test(initial)&&E.presets[+initial.slice(7)])selectPreset(+initial.slice(7));
    else {render();if(initial)load(stored().find(x=>x.id===initial));}
  }
  window.lightRoom={open,valid,options,back:()=>active?.back()||false};
})();

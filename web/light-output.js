// Output is independent of the editor. The exposure timer never restarts on a slider update.
(() => {
  'use strict';
  const engine = window.LightEngine;
  const native = window.GuangyuLight;
  function device() {
    try { return JSON.parse(native.device()); } catch { return {}; }
  }
  function fit(canvas, animated) {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!w || !h) return;
    const scale=Math.min(window.devicePixelRatio||1, (animated ? 1080:2560)/Math.max(w,h));
    const width=Math.max(1,Math.round(w*scale)), height=Math.max(1,Math.round(h*scale));
    if (canvas.width!==width || canvas.height!==height) {canvas.width=width;canvas.height=height;}
  }
  function create(host, controls) {
    const cover=host.querySelector('.lt-output'), canvas=cover.querySelector('canvas');
    const hud=cover.querySelector('.lt-hud'), info=hud.querySelector('small');
    const touches=new Map();
    let live=false,locked=false,dark=false,alarmed=false;
    let hudTimeout,hold,lastTap=0,base,gesture=false,awake;
    function showBar(show) {
      clearTimeout(hudTimeout);
      hud.hidden=!show;
      if (show) {
        hud.querySelector('[data-l=freeze]').hidden=!engine.isAnimated(controls.get().params);
        hud.querySelector('[data-l=dark]').textContent=dark?'恢复发光':'立即熄灯';
        hud.querySelector('[data-l=freeze]').textContent=controls.get().frozen?'继续':'定格';
        hudTimeout=setTimeout(()=>showBar(false),4400);
      }
    }
    function setScreen() {
      if (!live) return;
      const {brightness,orientation}=controls.get();
      if (native) {
        try {
          native.screen(true,dark?0:brightness,orientation);
        } catch { controls.notice('本机系统亮度不可调，请在系统面板调节'); }
      }
      canvas.style.opacity=dark||brightness===0?'0':native?'1':String(brightness/100);
    }
    function draw(s,t,source) {
      if (!live || dark) return;
      fit(canvas,engine.isAnimated(s.params));
      engine.draw(canvas,s.params,t,source);
    }
    function off(value=true) {
      if (!live) return;
      dark=value;showBar(false);setScreen();
      if (!value) controls.redraw();
    }
    function exit() {
      if (!live) return;
      live=false;dark=false;locked=false;
      clearTimeout(hold);showBar(false);touches.clear();
      cover.hidden=true;canvas.width=canvas.height=1;
      try { native?.screen(false,0,false); } catch {}
      awake?.release().catch(()=>{});awake=null;
      host.querySelector('.lt-editor').hidden=false;
      controls.redraw();
    }
    function status() {
      if (!live) return;
      const {brightness,deadline}=controls.get();
      const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));
      const {battery,thermal,charging}=device();
      const heat=thermal>=3, low=battery>=0 && battery<=15 && !charging;
      const warning=heat?'设备较热，请降低亮度或休息':low?'电量较低，请留意续航':'';
      if (warning&&!alarmed) controls.notice(warning);
      alarmed=!!warning;
      info.textContent=[dark?'已熄灯':brightness+'%',Math.floor(left/60)+' 分 '+left%60+' 秒',warning].filter(Boolean).join(' · ');
    }
    function start() {
      if (live) { off(false);return; }
      live=true;dark=false;alarmed=false;lastTap=0;
      locked=controls.get().locked;
      host.querySelector('.lt-editor').hidden=true;
      cover.hidden=false;
      showBar(false);setScreen();status();controls.redraw();
      if (!native && navigator.wakeLock) navigator.wakeLock.request('screen').then(token=>{
        if (live) awake=token; else token.release();
      }).catch(()=>{});
    }
    canvas.addEventListener('pointerdown',event=>{
      if (!live) return;
      canvas.setPointerCapture(event.pointerId);
      const p={x:event.clientX,y:event.clientY};
      touches.set(event.pointerId,p);
      clearTimeout(hold);
      if (touches.size===1) {
        gesture=false;
        if (locked) hold=setTimeout(()=>{
          locked=false;gesture=true;showBar(true);
        },2000);
      } else if (!locked && touches.size===2) {
        gesture=true;
        base={y:[...touches.values()].reduce((a,v)=>a+v.y,0)/2,value:controls.get().brightness};
      }
    });
    canvas.addEventListener('pointermove',event=>{
      const p=touches.get(event.pointerId);
      if (!live || !p) return;
      if (Math.hypot(event.clientX-p.x,event.clientY-p.y)>10) { clearTimeout(hold);gesture=true; }
      if (!locked && base && touches.size===2 && !dark) {
        p.y=event.clientY;
        const delta=base.y-[...touches.values()].reduce((a,v)=>a+v.y,0)/2;
        controls.level(Math.max(0,Math.min(100,Math.round(base.value+delta*100/canvas.clientHeight))));
        status();showBar(true);
      }
    });
    function release(event) {
      const had=touches.delete(event.pointerId);
      clearTimeout(hold);base=null;
      if (!had||gesture||event.type!=='pointerup'||touches.size) return;
      if (Date.now()-lastTap<340) {
        lastTap=0;
        controls.dark(true);
      } else {
        lastTap=Date.now();
        if (!locked||dark) showBar(hud.hidden);
      }
    }
    canvas.addEventListener('pointerup',release);
    canvas.addEventListener('pointercancel',release);
    return {
      start,off,exit,status,draw,setScreen,live:()=>live,dark:()=>dark,
      lock(){locked=true;showBar(false);controls.notice('已锁定 · 长按屏幕 2 秒解锁，双击熄灯');},
      refresh(){if (live&&!hud.hidden) showBar(true);},
      setLock(v){locked=v;if (locked) showBar(false);}
    };
  }
  window.LightOutput={create,device,fit};
})();

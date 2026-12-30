// Preview-only diagnostics. Warnings have their own layer and are never drawn
// into the edited canvas or included in a saved recipe.
(() => {
  'use strict';

  function markup() {
    return `<section class="dv-scopes" aria-label="曝光检查">
      <div class="dv-scope-row">
        <button type="button" data-scope="expand" aria-expanded="false">
          <svg width="17" height="16" viewBox="0 0 17 16" aria-hidden="true" fill="currentColor">
            <path d="M1 10h2v4H1zm3-4h2v8H4zm3-4h2v12H7zm3 6h2v6h-2zm3-3h2v9h-2z"/>
          </svg>直方图<i aria-hidden="true"></i>
        </button>
        <button type="button" data-scope="shadow" aria-pressed="false" title="标记纯黑像素">
          <i aria-hidden="true"></i>暗部<span>—</span>
        </button>
        <button type="button" data-scope="highlight" aria-pressed="false" title="标记任一通道达到 255 的像素">
          <i aria-hidden="true"></i>高光<span>—</span>
        </button>
      </div>
      <div class="dv-scope-body" hidden>
        <canvas width="512" height="136" role="img"></canvas>
        <div class="dv-scope-row">
          <small>点百分比查看标记。蓝色表示纯黑，红色表示至少一个通道达到 255。</small>
          <button type="button" data-scope="rgb" aria-pressed="true">RGB</button>
          <button type="button" data-scope="luma" aria-pressed="false">亮度</button>
        </div>
      </div>
    </section>`;
  }

  function percent(count,total) {
    if (!total) return '—';
    if (!count) return '0%';
    if (count===total) return '100%';
    const n=count*100/total;
    if (n<.1) return '<0.1%';
    if (n>99.9) return '>99.9%';
    return Number(n.toFixed(1))+'%';
  }

  function draw(canvas,bins) {
    const context=canvas.getContext('2d');
    const {width,height}=canvas;
    context.clearRect(0,0,width,height);
    // One scale for all channels. Square-root compression keeps subtle
    // distributions visible next to a large peak at either endpoint.
    const max=Math.max(...bins);
    if (!max) return;
    const colors=bins.length===256 ? ['#a5dcff'] : ['#ff424b','#3adb7c','#3476ff'];
    context.globalCompositeOperation='lighter';
    colors.forEach((color,channel)=>{
      context.beginPath();
      context.moveTo(0,height);
      for (let i=0;i<256;i++) {
        const y=height-(height-4)*Math.sqrt(bins[channel*256+i]/max);
        context.lineTo(i*2+1,y);
      }
      context.lineTo(width,height);
      context.fillStyle=color+'83';
      context.fill();
      context.lineWidth=1.6;
      context.strokeStyle=color+'d0';
      context.stroke();
    });
  }

  function create(frame) {
    let scope, preview, overlay, mask;
    let expanded=false, rgb=true, shadow=false, highlight=false;
    const button=key=>scope.querySelector('[data-scope="'+key+'"]');

    function clearOverlay() {
      overlay?.remove();
      overlay=mask=null;
    }

    function render() {
      if (!scope) return;
      const graph=scope.querySelector('canvas');
      const bins=expanded ? new Uint32Array(rgb ? 768 : 256) : null;
      if (preview && (shadow || highlight)) {
        const {width,height}=preview;
        if (!overlay) {
          overlay=document.createElement('canvas');
          overlay.className='dv-clipping';
          overlay.setAttribute('aria-hidden','true');
          frame.querySelector('.dv-edited').after(overlay);
        }
        if (!mask || mask.width!==width || mask.height!==height) {
          overlay.width=width;
          overlay.height=height;
          mask=new ImageData(width,height);
        }
      } else clearOverlay();

      const data=preview?.data, layer=mask?.data;
      let dark=0, bright=0, count=0;
      // Both controls use the very same classification as the displayed
      // percentages. Hidden RGB in fully transparent pixels never contributes.
      if (data) for (let i=0;i<data.length;i+=4) {
        if (layer) layer[i+3]=0;
        if (!data[i+3]) continue;
        const r=data[i], g=data[i+1], b=data[i+2], peak=Math.max(r,g,b);
        count++;
        if (bins) {
          if (rgb) {
            bins[r]++;
            bins[256+g]++;
            bins[512+b]++;
          } else bins[Math.round(.2126*r+.7152*g+.0722*b)]++;
        }
        if (peak===0) dark++;
        if (peak===255) bright++;
        if (layer && ((shadow && peak===0) || (highlight && peak===255))) {
          layer[i]=peak ? 255 : 40;
          layer[i+1]=peak ? 42 : 115;
          layer[i+2]=peak ? 63 : 255;
          layer[i+3]=215;
        }
      }
      if (mask) overlay.getContext('2d').putImageData(mask,0,0);
      if (expanded) {
        graph.setAttribute('aria-label',rgb ? '红绿蓝通道直方图' : '亮度直方图');
        draw(graph,bins);
      }
      button('shadow').querySelector('span').textContent=percent(dark,count);
      button('highlight').querySelector('span').textContent=percent(bright,count);
    }

    function refresh() {
      button('expand').setAttribute('aria-expanded',expanded);
      scope.querySelector('.dv-scope-body').hidden=!expanded;
      for (const [key,state] of Object.entries({rgb,luma:!rgb,shadow,highlight})) {
        button(key).setAttribute('aria-pressed',state);
      }
      render();
    }

    function hide() {
      if (scope) scope.onclick=null;
      scope=null;
      clearOverlay();
    }

    function mount(panel) {
      if (scope) scope.onclick=null;
      scope=panel.querySelector('.dv-scopes');
      if (!scope) return hide();
      scope.onclick=event=>{
        const key=event.target.closest('button')?.dataset.scope;
        if (!key) return;
        event.stopPropagation();
        if (key==='expand') expanded=!expanded;
        if (key==='shadow') shadow=!shadow;
        if (key==='highlight') highlight=!highlight;
        if (key==='rgb' || key==='luma') rgb=key==='rgb';
        refresh();
        // Small phones may have only 160 px left for the scrollable panel.
        // Reveal the expanded chart without moving the photo or page.
        if (key==='expand' && expanded) {
          const area=panel.getBoundingClientRect(), chart=scope.getBoundingClientRect();
          panel.scrollTop+=Math.max(0,Math.min(chart.top-area.top,chart.bottom-area.bottom+6));
        }
      };
      refresh();
    }

    return {
      mount, hide,
      update(image) { preview=image; render(); },
      close() { hide(); preview=null; }
    };
  }

  globalThis.GYScopes={markup,create};
})();

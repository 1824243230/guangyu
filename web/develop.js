(() => {
  'use strict';

  const fields = {
    glow:['光晕强度'], radius:['光晕范围'], threshold:['高光门槛'], shadows:['暗部保持'],
    soft:['柔化程度'], haze:['蒙雾程度'], protect:['人物细节保护'],
    stars:['星光强度'], length:['星芒长度'], angle:['旋转角度',0,180], bright:['亮点门槛'],
    prism:['棱镜强度'], x:['水平位置'], y:['垂直位置'], size:['作用范围',1],
    distance:['重影距离'], dispersion:['色散程度'], direction:['偏移方向',0,360],
    temperature:['色温',-100], tint:['色调',-100], exposure:['曝光',-20,20],
    h:['色相',-100], s:['饱和度',-100], l:['明度',-100], mix:['LUT 强度'], tone:['输出亮度'],
    intensity:['滤镜强度']
  };
  const defaults = {
    glow:0, radius:36, threshold:72, shadows:68,
    soft:0, haze:0, protect:70,
    stars:0, rays:6, length:42, angle:15, bright:86, points:[],
    prism:0, x:66, y:45, size:42, distance:35, dispersion:35, direction:20,
    temperature:0, tint:0, exposure:0, curve:[0,25,50,75,100],
    hsl:Array.from({length:8},()=>({h:0,s:0,l:0})), lut:'none', mix:75,
    creative:'none', intensity:80
  };
  const filters = [{id:'none', name:'原色', hint:'关闭创意滤镜，保留其他光效与调色。'}, ...(window.gmicFilters || [])];
  const luts = {none:'原色',sakura:'日系樱粉',cyan:'晴空青橙',film:'暖调胶片',night:'霓虹夜景'};
  const recipes = [
    ['夏日晴空',{lut:'cyan',mix:72, exposure:2, glow:33,radius:32,threshold:70,shadows:48}],
    ['樱花物语',{lut:'sakura',mix:79,temperature:7,soft:38,haze:23,protect:82}],
    ['星海幻想',{lut:'night',mix:81,temperature:-10,stars:69,rays:6,angle:20,bright:81,glow:26}],
    ['花火夜祭',{lut:'film',mix:72,temperature:10,glow:68,radius:48,threshold:63,stars:52,angle:35,rays:4}]
  ];
  const bands = ['红','橙','黄','绿','青','蓝','紫','洋红'];
  const hues = ['#ff6569','#ff9f44','#ffdc4e','#67d885','#41dadd','#5c95ff','#a67dfb','#f16cc4'];
  const tools = {
    black:['黑柔','数字黑柔',['glow','radius','threshold','shadows'],{glow:55}],
    white:['白柔','柔焦 · 白柔',['soft','haze','protect'],{soft:48,haze:26}],
    star:['星光','星光效果',['stars','length','angle','bright','rays','points'],{stars:65}],
    prism:['棱镜','局部棱镜',['prism','distance','dispersion','size','direction','x','y'],{prism:55}],
    color:['调色','色彩与影调',['temperature','tint','exposure','curve','hsl','lut','mix']],
    creative:['创意','G’MIC 创意滤镜',['creative','intensity']],
    recipe:['预设','我的预设',[]]
  };
  const symbols = {
    black:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" stroke="none"/><path d="M15 9h5m-5 3h6m-6 3h5"/>',
    white:'<circle cx="12" cy="12" r="8.8" stroke-dasharray="2 3"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none"/>',
    star:'<path d="M10.5 3Q11 12 2 13q8.5.5 8.5 9 1-8 8.5-9-7.5-.5-8.5-10Zm8-1v6M16 5h5"/>',
    prism:'<path d="M11 3 1.8 20h18.4zM6 13h6l10-4M12 13l10 1m-10-1 10 6"/>',
    color:'<circle cx="12" cy="8.3" r="5.7"/><circle cx="8.2" cy="15" r="5.7"/><circle cx="15.8" cy="15" r="5.7"/>',
    creative:'<path d="m3 18 11-11 3 3L6 21zM10 11l3 3M6 3v5M3.5 5.5h5M19 2v4M17 4h4M18 14v6M15 17h6"/>',
    recipe:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/><path d="M17.5 2v9M13 6.5h9"/>',
    undo:'<path d="M4 10h10a6 6 0 0 1 0 12H8M4 10l6-6M4 10l6 6"/>',
    redo:'<path d="M20 10H10a6 6 0 0 0 0 12h6m6-12-6-6m6 6-6 6"/>',
    compare:'<path d="M3 5h13v13H3zM7 5V2h14v13h-5M3 15l5-6 3 4 2-2 3 4"/>',
    save:'<path d="M5 3h14v18l-7-5-7 5zM9 9h6m-3-3v6"/>',
    reset:'<path d="M3 4v6h6M4 10a8.5 8.5 0 1 1 .5 6"/>'
  };
  const glyph = name => `<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`;
  const clone = object => JSON.parse(JSON.stringify(object));
  const initial = JSON.stringify(defaults);
  const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const clamp = n => Math.min(1,Math.max(0,n));
  const validNumber = (n,min=0,max=100) => Number.isInteger(n) && n>=min && n<=max;
  const validObject = row => row && typeof row === 'object' && !Array.isArray(row);
  function withCreative(values) {
    // Older presets never had either key. A partial pair is an invalid new preset.
    return 'creative' in values || 'intensity' in values ? values
      : {...values, creative:defaults.creative, intensity:defaults.intensity};
  }
  function validSettings(values) {
    if (!validObject(values)) return false;
    values = withCreative(values);
    if (Object.keys(values).length !== Object.keys(defaults).length) return false;
    return Object.keys(defaults).every(key => {
      const value = values[key];
      switch(key) {
        case 'lut': return typeof value==='string' && Object.keys(luts).includes(value);
        case 'creative': return filters.some(effect=>effect.id===value);
        case 'rays': return [4,6,8,10].includes(value);
        case 'curve': return Array.isArray(value) && value.length===5 && value.every(v=>validNumber(v));
        case 'points': return Array.isArray(value) && value.length<=12 &&
          value.every(p=>validObject(p) && Object.keys(p).length===2 && [p.x,p.y].every(n=>Number.isFinite(n) && n===clamp(n)));
        case 'hsl': return Array.isArray(value) && value.length===8 &&
          value.every(b=>validObject(b) && Object.keys(b).length===3 && [b.h,b.s,b.l].every(n=>validNumber(n,-100)));
        default: return validNumber(value,fields[key][1],fields[key][2]);
      }
    });
  }
  function validRecipes(list) {
    return Array.isArray(list) && list.length<=60 && list.every(row =>
      validObject(row) && typeof row.name==='string' && row.name.trim() && row.name.length<=24 && validSettings(row.values));
  }
  function loadRecipes() {
    try {
      const list = JSON.parse(localStorage.getItem('gy:recipes'));
      if (validRecipes(list)) return list.map(row=>({name:row.name,values:withCreative(row.values)}));
    } catch { /* No local presets available. */ }
    return [];
  }
  function range(key) {
    const [label,min=0,max=100] = fields[key];
    return `<label class="dv-slider"><span>${label}</span><input type="range" aria-label="${label}" data-field="${key}" min="${min}" max="${max}"><output></output></label>`;
  }
  const button = (action,label,content) => `<button data-do="${action}" aria-label="${label}" title="${label}">${content || label}</button>`;
  const actionIcon = (action,label) => button(action,label,glyph(action));
  const markup = `
    <div class="dv-top">
      ${button('back','退出修图',icon('back'))}
      <div class="dv-name"><b>光影暗房</b><small></small></div>
      <div class="dv-history">${actionIcon('undo','撤销')}${actionIcon('redo','重做')}${actionIcon('reset','全部重置')}</div>
      ${button('save','保存成片','保存'+icon('download',16))}
    </div>
    <div class="dv-work">
      <div class="dv-stage">
        <div class="dv-photo">
          <canvas class="dv-original" aria-label="原图"></canvas><canvas class="dv-edited" aria-label="调整后"></canvas>
          <div class="dv-divider" role="slider" aria-label="分屏位置" aria-valuemin="0" aria-valuemax="100" tabindex="0"><i>‹ ›</i></div>
          <span class="dv-before">原图</span><span class="dv-after">调整后</span>
          <div class="dv-marks"></div>
        </div>
        <div class="dv-batch" hidden>${button('prev','上一张',icon('back',16))}<b></b>${button('next','下一张',icon('arrow',16))}</div>
        <div class="dv-busy" role="status"></div>
      </div>
      <div class="dv-bar">
        ${button('hold','按住看原图',glyph('compare')+'按住原图')}
        ${button('split','分屏对比',icon('split',19)+'分屏对比')}
        ${button('recipe','保存参数',glyph('save')+'保存参数')}
      </div>
    </div>
    <div class="dv-side">
      <div class="dv-tools">${Object.entries(tools).map(([key,[label]])=>`<button data-tool="${key}">${glyph(key)}${label}</button>`).join('')}</div>
      <div class="dv-panel"></div>
    </div>
    <div class="dv-tip" role="status" hidden></div>
    <div class="dv-overlay" hidden><div class="dv-card" role="dialog" aria-modal="true" aria-labelledby="dv-title"></div></div>`;

  let current;
  function open({photos, source, date, onAlbum}) {
    if (current || !photos.length) return;
    const shell = document.createElement('dialog');
    shell.className = 'dv-shell';
    shell.setAttribute('aria-label','光影暗房');
    shell.innerHTML = markup;
    const $ = selector => shell.querySelector(selector);
    const all = selector => [...shell.querySelectorAll(selector)];
    const control = name => $('[data-do="'+name+'"]');
    const original = $('.dv-original'), edited = $('.dv-edited'), stage = $('.dv-stage');
    const frame = $('.dv-photo'), panel = $('.dv-panel'), overlay = $('.dv-overlay');
    const card = $('.dv-card'), tip = $('.dv-tip'), status = $('.dv-busy');
    const engine = developIO.renderer(), draft = document.createElement('canvas');
    const undo = [], redo = [];
    // Save history is scoped to this session. Undoing an adjustment or changing
    // output size must not lose the progress of an earlier batch.
    const exported = new Map(); // settings -> photos written to either destination
    const copied = new Map();   // size + settings -> photos committed to the album
    let values = clone(defaults), last = initial, recipesLocal = loadRecipes();
    let tool = 'black', color = 'balance', band = 0, node = 2, index = 0, size;
    let disposed = false, ready = false, painting, pending, revision = 0, loading = 0;
    let exporting = false, stopRequested = false, outputAlbum, edge = 3200;
    let split = false, divider = .5, touch, holdTimer, tipTimer, markTimer, priorFocus;
    const resize = new ResizeObserver(fit);
    function say(text) {
      clearTimeout(tipTimer);
      tip.textContent = text;
      tip.hidden = false;
      tipTimer = setTimeout(()=>tip.hidden=true,3100);
    }
    function fit() {
      if (!size) return;
      const scale = Math.min(stage.clientWidth/size.width,stage.clientHeight/size.height);
      frame.style.width = Math.floor(size.width*scale)+'px';
      frame.style.height = Math.floor(size.height*scale)+'px';
    }
    function setStatus(text) {
      status.textContent = text;
      shell.classList.toggle('dv-rendering', !!text);
    }
    async function showPhoto(i) {
      ready = false;
      index = i;
      const order = ++loading;
      revision++;
      pending = null;
      const photo = photos[index];
      shell.classList.add('dv-loading');
      $('.dv-name small').textContent = photo.name;
      $('.dv-batch').hidden = photos.length===1;
      $('.dv-batch b').textContent = `${index+1} / ${photos.length}`;
      control('prev').disabled = !index;
      control('next').disabled = index===photos.length-1;
      control('save').disabled = true;
      setStatus('正在读取原图…');
      try {
        const canvas = document.createElement('canvas');
        const info = await developIO.load(photo,canvas,1180);
        if (disposed || order!==loading) return;
        size = info;
        developIO.draw(canvas,original,canvas.width,canvas.height);
        developIO.draw(canvas,edited,canvas.width,canvas.height);
        developIO.draw(canvas,draft,...developIO.dimensions(canvas.width,canvas.height,560));
        canvas.width=1;
        fit();
        ready = true;
        shell.classList.remove('dv-loading');
        thumbnails();
        request();
      } catch(error) {
        if (disposed || order!==loading) return;
        ready = false;
        setStatus(error.message || '此照片无法编辑');
      }
    }
    // Discard stale jobs when switching photos, keep only the newest slider value.
    function request(quick = false) {
      if (!ready || disposed || exporting) return;
      control('save').disabled = true;
      pending = {quick, settings:clone(values), id:loading, revision:++revision};
      if (!painting) painting = Promise.resolve().then(paint);
    }
    async function paint() {
      while (pending && !disposed) {
        const job = pending;
        pending = null;
        const creative = job.settings.creative!=='none' && job.settings.intensity>0;
        const progress = creative && setTimeout(()=>{
          if (!disposed && job.revision===revision) setStatus('正在应用 G’MIC 滤镜…');
        },420);
        try {
          const image = await engine.run(job.quick ? draft : original, job.settings);
          if (job.id!==loading || disposed || job.settings.creative!==values.creative) continue;
          if (edited.width!==image.width || edited.height!==image.height) {
            edited.width = image.width;
            edited.height = image.height;
          }
          edited.getContext('2d').putImageData(image,0,0);
          if (job.revision===revision) {
            control('save').disabled = false;
            setStatus('');
          }
        } catch (error) {
          if (!disposed && job.revision===revision) {
            setStatus(creative ? error.message || '创意滤镜预览失败，请重新点选或切换至原色' : '预览失败，请重试或改用较小的照片');
            control('save').disabled = true;
          }
        } finally {
          if (creative) clearTimeout(progress);
        }
      }
      painting = null;
    }
    function history() {
      control('undo').disabled = !undo.length;
      control('redo').disabled = !redo.length;
      control('reset').disabled = last===initial;
      for (const item of all('[data-tool]')) {
        const [,,keys] = tools[item.dataset.tool];
        item.classList.toggle('dv-changed',keys.some(key=>!equal(values[key],defaults[key])));
      }
    }
    function commit() {
      const next = JSON.stringify(values);
      if (next!==last) {
        undo.push(last);
        if (undo.length>50) undo.shift();
        redo.length = 0;
        last = next;
      }
      history();
      request();
    }
    function restore(stack, other) {
      if (!stack.length) return;
      other.push(last);
      last = stack.pop();
      values = JSON.parse(last);
      history();
      inspector(true);
      request();
    }
    function change(patch, keep = true) {
      Object.assign(values,clone(patch));
      commit();
      inspector(keep);
    }

    function field(key, value) {
      let target = values;
      if (key==='tone') { target = values.curve; key = node; }
      else if (['h','s','l'].includes(key)) target = values.hsl[band];
      if (value!==undefined) target[key] = value;
      return target[key];
    }
    function updateSliders() {
      for (const input of all('[data-field]')) {
        const key = input.dataset.field, value = field(key);
        input.value = value;
        const number = key==='exposure' ? (value/10).toFixed(1) : value;
        const suffix = key==='angle'||key==='direction' ? '°' : key==='intensity' ? '%' : '';
        const sign = +input.min<0 && value>0 ? '+' : '';
        input.nextElementSibling.textContent = sign+number+suffix;
        input.style.setProperty('--fill',100*(value-input.min)/(input.max-input.min)+'%');
        input.style.setProperty('--zero',+input.min<0?'50%':'0%');
      }
      const graph = $('.dv-curve');
      if (graph) {
        const lut = GYColor.curve(values.curve);
        const points = Array.from(lut,(y,x)=>x+','+(255-y)).join(' ');
        graph.innerHTML = `<svg viewBox="0 0 255 255" preserveAspectRatio="none"><path d="M0 255L255 0"/>
          <polyline points="${points}"/></svg>` + values.curve.map((_,i)=>
          `<button data-node="${i}" aria-pressed="${i===node}" aria-label="曲线输入 ${i*25}"></button>`).join('');
        all('[data-node]').forEach(item=>{
          item.style.left = (+item.dataset.node)*25+'%';
          item.style.top = (100-values.curve[+item.dataset.node])+'%';
        });
        $('.dv-curve-value').textContent = `输入 ${node*25}  →  输出 ${values.curve[node]}`;
      }
    }
    function thumbnails() {
      if (!ready || !$('.dv-swatch canvas')) return;
      const canvas = document.createElement('canvas');
      const width = 136, height = 108;
      const scale = Math.max(width/original.width,height/original.height);
      canvas.width=width;
      canvas.height=height;
      canvas.getContext('2d',{willReadFrequently:true}).drawImage(original,
        (width-original.width*scale)/2,(height-original.height*scale)/2,original.width*scale,original.height*scale);
      for (const thumb of all('.dv-swatch canvas')) {
        const {lut,look} = thumb.parentNode.dataset;
        const settings = lut ? {lut,mix:100} : recipes[+look][1];
        thumb.width = width;
        thumb.height = height;
        thumb.getContext('2d').putImageData(developIO.apply(canvas,{...defaults,...settings}),0,0);
      }
    }
    function colorControls() {
      const tabs = Object.entries({balance:'白平衡',curve:'曲线',hsl:'HSL',lut:'LUT'});
      const menu = `<div class="dv-colors">${tabs.map(([key,label])=>`<button data-color="${key}" aria-pressed="${color===key}">${label}</button>`).join('')}</div>`;
      if (color==='balance') return menu + ['temperature','tint','exposure'].map(range).join('') +
        '<p>色温从冷蓝到暖黄，色调从绿色到洋红。曝光单位为 EV。</p>';
      if (color==='curve') return menu + `<div class="dv-curve"></div><div class="dv-curve-info">
        <b class="dv-curve-value"></b>${button('linear','还原直线')}</div>${range('tone')}`;
      if (color==='hsl') return menu + `<div class="dv-bands">${bands.map((name,i)=>
        `<button data-band="${i}" aria-label="${name}色" aria-pressed="${band===i}"><i></i></button>`).join('')}</div>` +
        ['h','s','l'].map(range).join('');
      return menu + `<div class="dv-samples">${Object.entries(luts).map(([key,name])=>
        `<button class="dv-swatch" data-lut="${key}" aria-pressed="${values.lut===key}"><canvas></canvas>${name}</button>`).join('')}</div>`+
        range('mix')+'<p>点选色板后调节强度。缩略图展示单独应用 LUT 的效果。</p>';
    }
    function creativeControls() {
      return range('intensity') + `<div class="dv-filters" role="group" aria-label="创意滤镜">
        ${filters.map(({id,name})=>`<button data-creative="${id}">
          <img src="assets/creative/${id}.webp" alt=""><span>${name}</span></button>`).join('')}
        </div><p class="dv-filter-note" aria-live="polite"></p>`;
    }
    function selectFilter() {
      const selected = filters.find(effect=>effect.id===values.creative);
      for (const item of all('[data-creative]')) item.setAttribute('aria-pressed',item.dataset.creative===selected.id);
      $('[data-field=intensity]').disabled = selected.id==='none';
      $('.dv-filter-note').textContent = selected.hint;
    }
    function inspector(keepScroll = false) {
      const previous = panel.scrollTop;
      for (const item of all('[data-tool]')) item.setAttribute('aria-pressed',item.dataset.tool===tool);
      const [,title,keys,recommended] = tools[tool];
      let body;
      switch(tool) {
        case 'black':
          body = keys.map(range).join('') + '<p>降低高光门槛，让更多灯光泛出柔和光晕。提高暗部保持，保留夜色层次。</p>';
          break;
        case 'white':
          body = keys.map(range).join('') + '<p>提高细节保护可保留眼睛、发丝和服装的轮廓。保护依据画面边缘，无需识别人脸。</p>';
          break;
        case 'star': {
          const count = values.points.length;
          body = `<div class="dv-choices"><span>星芒数量</span>${[4,6,8,10].map(n=>`<button data-rays="${n}" aria-pressed="${n===values.rays}">${n} 芒</button>`).join('')}</div>
            <div class="dv-hint">${split?'关闭分屏后可手选亮点':count?'已选 '+count+' 个亮点，轻点可增减':'自动选亮点，也可点图手选'}
              ${count?button('auto','恢复自动'):''}</div>` +
            ['stars','length','angle',...count?[]:['bright']].map(range).join('');
          break;
        }
        case 'prism':
          body = '<div class="dv-hint">'+(split?'关闭分屏后可拖动棱镜中心':'轻点或拖动画面，移动棱镜中心')+'</div>'+keys.map(range).join('');
          break;
        case 'color': body = colorControls(); break;
        case 'creative': body = creativeControls(); break;
        case 'recipe':
          body = `<div class="dv-samples dv-looks">${recipes.map(([name,patch],i)=>
            `<button class="dv-swatch" data-look="${i}" aria-pressed="${equal(values,{...defaults,...patch})}"><canvas></canvas>${name}</button>`).join('')}</div>
            <div class="dv-heading"><h3>我的预设</h3>${button('new','保存当前参数')}</div>
            ${recipesLocal.map((item,i)=>`<div class="dv-recipe">
              <button data-apply="${i}" aria-pressed="${equal(values,item.values)}">${glyph('save')}<span></span></button>
              <button data-remove-recipe="${i}" aria-label="删除预设">${icon('trash',17)}</button></div>`).join('')}
            ${recipesLocal.length?'':'<p>把常用的光效与调色存成一组参数，下一张照片可直接套用。</p>'}`;
          break;
      }
      panel.classList.toggle('dv-creative',tool==='creative');
      panel.innerHTML = `<div class="dv-heading"><h3>${tool==='recipe'?'主题预设':title}</h3>
        ${recommended?button('suggest','推荐参数',icon('shine',15)+'推荐'):''}
        ${tool!=='recipe'?button('section','重置本项','重置'):''}</div>${body}`;
      all('[data-apply] span').forEach((item,i)=>item.textContent=recipesLocal[i].name);
      all('[data-band] i').forEach((item,i)=>item.style.background=hues[i]);
      if (color==='lut' && tool==='color' && values.lut==='none') $('[data-field=mix]').disabled = true;
      if (tool==='creative') selectFilter();
      updateSliders();
      thumbnails();
      panel.scrollTop = keepScroll?previous:0;
      frame.classList.toggle('dv-picking',tool==='star'||tool==='prism');
      $('.dv-marks').textContent = '';
    }
    function markers() {
      clearTimeout(markTimer);
      const marks = $('.dv-marks');
      marks.textContent = '';
      const positions = tool==='star'?values.points:[{x:values.x/100,y:values.y/100}];
      for (const p of positions) {
        const marker = document.createElement('i');
        marker.style.left = p.x*100+'%';
        marker.style.top = p.y*100+'%';
        marks.append(marker);
      }
      markTimer = setTimeout(()=>{ marks.textContent = ''; },1150);
    }
    panel.oninput = e => {
      const key = e.target.dataset.field;
      if (!key) return;
      field(key,Number(e.target.value));
      updateSliders();
      if (key==='x'||key==='y') markers();
      // Keep the full-size filtered preview cached when only blending changes.
      request(key!=='intensity');
    };
    panel.onchange = e => { if (e.target.dataset.field) commit(); };
    // Horizontal position selects one of the five tonal control points.
    let dragCurve;
    function plot(e) {
      const {top,height} = dragCurve.getBoundingClientRect();
      values.curve[node] = Math.round(clamp(1-(e.clientY-top)/height)*100);
      updateSliders();
      request(true);
    }
    panel.onpointerdown = e => {
      const graph = e.target.closest('.dv-curve');
      if (!graph || !e.isPrimary || e.button!==0) return;
      dragCurve = graph;
      const {left,width} = graph.getBoundingClientRect();
      node = Math.round(4*clamp((e.clientX-left)/width));
      graph.setPointerCapture(e.pointerId);
      if (e.target.dataset.node===undefined) plot(e);
      else {
        all('[data-node]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.node===node));
        $('.dv-curve-value').textContent = `输入 ${node*25}  →  输出 ${values.curve[node]}`;
      }
    };
    panel.onpointermove = e => { if (dragCurve && e.isPrimary) plot(e); };
    panel.onpointerup = panel.onpointercancel = e => {
      if (dragCurve && e.isPrimary) {
        dragCurve = null;
        updateSliders();
        commit();
      }
    };

    function divide(x) {
      divider = clamp(x);
      frame.style.setProperty('--divider',divider*100+'%');
      $('.dv-divider').setAttribute('aria-valuenow',Math.round(divider*100));
    }
    function compare(enabled) {
      split = enabled;
      frame.classList.toggle('dv-split',split);
      control('split').setAttribute('aria-pressed',split);
      divide(.5);
      if (tool==='prism'||tool==='star') inspector(true);
    }
    function hold(enabled) {
      frame.classList.toggle('dv-hold',enabled);
      control('hold').setAttribute('aria-pressed',enabled);
    }
    function release() {
      clearTimeout(holdTimer);
      touch = null;
      hold(false);
    }
    function locationOf(e) {
      const {top,left,width,height} = frame.getBoundingClientRect();
      return {x:clamp((e.clientX-left)/width),y:clamp((e.clientY-top)/height)};
    }
    function place(e, end) {
      const p = locationOf(e);
      if (tool==='prism') {
        values.x = Math.round(p.x*100);
        values.y = Math.round(p.y*100);
        if (!values.prism) values.prism = 55;
        updateSliders();
        if (end) commit();
        else request(true);
      } else if (tool==='star' && end) {
        const near = values.points.findIndex(point=>Math.hypot((point.x-p.x)*frame.clientWidth,(point.y-p.y)*frame.clientHeight)<16);
        if (near!==-1) values.points.splice(near,1);
        else if (values.points.length<12) values.points.push(p);
        else return say('最多选 12 个亮点，轻点已选位置可移除');
        if (!values.stars) values.stars = 65;
        commit();
        inspector(true);
      }
      markers();
    }
    frame.onpointerdown = e => {
      if (!ready || !e.isPrimary || e.button!==0) return;
      frame.setPointerCapture(e.pointerId);
      touch = {x:e.clientX,y:e.clientY};
      if (split) divide(locationOf(e).x);
      else holdTimer = setTimeout(()=>{ if (touch) hold(true); },320);
    };
    frame.onpointermove = e => {
      if (!touch || !e.isPrimary) return;
      if (split) return divide(locationOf(e).x);
      if (frame.classList.contains('dv-hold')) return;
      if (Math.hypot(touch.x-e.clientX,touch.y-e.clientY)>6) {
        clearTimeout(holdTimer);
        touch.moved = true;
        if (tool==='prism') place(e,false);
      }
    };
    frame.onpointerup = e => {
      if (!e.isPrimary || !touch) return;
      if (!split && !frame.classList.contains('dv-hold') &&
          (tool==='prism'||!touch.moved && tool==='star')) place(e,true);
      release();
    };
    frame.onpointercancel = () => {
      if (touch?.moved && tool==='prism') commit();
      release();
    };
    frame.oncontextmenu = e=>e.preventDefault();
    const holdButton = control('hold');
    holdButton.onpointerdown = e=>{
      if (!e.isPrimary || e.button!==0) return;
      holdButton.setPointerCapture(e.pointerId);
      hold(true);
    };
    holdButton.onpointerup = holdButton.onlostpointercapture = holdButton.onpointercancel = release;
    holdButton.oncontextmenu = e=>e.preventDefault();
    holdButton.onkeydown = e=>{if ([' ','Enter'].includes(e.key)) hold(true);};
    holdButton.onkeyup = holdButton.onblur = release;
    $('.dv-divider').onkeydown = e => {
      if (e.key==='ArrowRight'||e.key==='ArrowLeft') {
        e.preventDefault();
        divide(divider+(e.key==='ArrowRight' ? .02 : -.02));
      }
    };

    function sheet(title, body) {
      release();
      if (overlay.hidden) priorFocus = document.activeElement;
      tip.hidden = true;
      overlay.hidden = false;
      for (const area of all('.dv-top,.dv-work,.dv-side')) area.inert = true;
      card.innerHTML = `<div><h3 id="dv-title">${title}</h3>${exporting?'':button('cancel','取消',icon('close',18))}</div>${body}`;
      (card.querySelector('input[type=text],button:not([data-do=cancel])') || card.querySelector('button'))?.focus();
    }
    function dismiss() {
      overlay.hidden = true;
      card.textContent = '';
      for (const area of all('.dv-top,.dv-work,.dv-side')) area.inert = false;
      priorFocus?.focus({preventScroll:true});
    }
    function close() {
      disposed = true;
      current = null;
      resize.disconnect();
      window.removeEventListener('blur',release);
      clearTimeout(holdTimer);
      clearTimeout(tipTimer);
      clearTimeout(markTimer);
      engine.close();
      shell.close();
      shell.remove();
      document.documentElement.classList.remove('dv-lock');
      original.width=edited.width=draft.width=1;
    }
    function back() {
      if (exporting) return true;
      if (!overlay.hidden) dismiss();
      else if (last!==initial && photos.some(photo=>!exported.get(last)?.has(photo)) &&
          !recipesLocal.some(recipe=>equal(recipe.values,values))) {
        sheet('还有未保存的调整',`<p>退出后会丢弃本次未保存的参数。原图始终保留。</p>
          ${button('resume','继续修图')}${button('recipe','保存参数')}${button('discard','放弃调整并退出')}`);
      } else close();
      return true;
    }
    function namePreset() {
      sheet('保存参数',`<p>保留创意滤镜、光效、亮点位置与调色，在「预设」里套用到其他照片。</p>
        <input id="dv-name" aria-label="预设名称" type="text" maxlength="24" placeholder="例如  海边逆光">
        <p class="dv-error" role="alert"></p>${button('store','保存预设')}`);
      $('#dv-name').onkeydown = e=>{ if (e.key==='Enter' && !e.isComposing) store(); };
    }
    function saveList(next) {
      try {
        localStorage.setItem('gy:recipes',JSON.stringify(next));
        recipesLocal = next;
      } catch {
        $('.dv-error').textContent = '保存失败，请检查剩余存储空间';
        return false;
      }
      dismiss();
      if (tool==='recipe') inspector(true);
      return true;
    }
    function store() {
      const name = $('#dv-name').value.trim();
      if (!name) return $('.dv-error').textContent='请填写预设名称';
      if (recipesLocal.some(r=>r.name===name)) return $('.dv-error').textContent='已有同名预设，请换一个名称';
      if (recipesLocal.length>=60) return $('.dv-error').textContent='已保存 60 组参数，请先删除不常用的预设';
      if (saveList([{name,values:clone(values)},...recipesLocal])) {
        say('已保存，可在「预设」中使用');
      }
    }
    function saveDialog() {
      const privateText = source?.publish==='blocked'?'禁止展示':'仅本人查看';
      const info = photos.length>1 ? `将相同参数应用于 ${photos.length} 张照片。手选亮点和棱镜位置按画面比例复用。` : '';
      sheet('保存成片',`<p>${info}成片为 JPEG，原图保持不变。</p>
        <label class="dv-size">输出尺寸<select id="dv-edge" aria-label="输出长边">
          <option value="3200">高清 · 最长 3200 px</option>
          <option value="1600">轻量 · 最长 1600 px</option></select></label>
        <p id="dv-output"></p>
        ${button('copy','保存到光屿',icon('album',18)+(photos.length>1?'批量保存 '+photos.length+' 张到光屿':'保存副本到光屿'))}
        <small>作品集 · 暗房副本 · ${privateText}</small>
        ${button('file','导出 JPEG',icon('download',18)+(photos.length>1?'仅导出当前 JPEG':'导出 JPEG 到设备'))}`);
      const select = $('#dv-edge');
      select.value = edge;
      select.onchange = () => {
        edge = Number(select.value);
        $('#dv-output').textContent = '当前照片 '+developIO.dimensions(size.width,size.height,edge).join(' × ')+' px，最多 800 万像素，不放大原图。';
      };
      select.onchange();
    }
    async function exportPhotos(local) {
      exporting = true;
      stopRequested = false;
      const batch = local ? photos : [photos[index]];
      const settings = clone(values);
      const snapshot = JSON.stringify(settings);
      const count = batch.length;
      const copyKey = edge + ':' + snapshot;
      const completed = exported.get(snapshot) || new Set();
      const copies = copied.get(copyKey) || new Set();
      let written = 0, skipped = 0, failed = 0, firstFailure, message;
      function summary() {
        const parts = ['已保存 '+written+' 张'];
        if (skipped) parts.push('已跳过 '+skipped+' 张已有副本');
        if (failed) parts.push(failed+' 张失败（'+firstFailure+'）');
        return parts.join('，');
      }
      sheet('正在生成 JPEG',`<p id="dv-progress" role="status"></p>${count>1?button('stop','完成当前照片后停止'):''}`);
      try {
        // Finish any preview before reusing the same worker for the full-size pass.
        await painting;
        for (const [i,photo] of batch.entries()) {
          if (stopRequested) break;
          if (count>1 && copies.has(photo)) {
            skipped++;
            continue;
          }
          $('#dv-progress').textContent = `正在处理第 ${i+1} 张，共 ${count} 张`;
          let jpeg;
          try {
            jpeg = await developIO.jpeg(photo,edge,settings,engine);
          } catch (error) {
            // A bad source should not block later photos. Storage errors below stop the batch.
            if (count===1) throw error;
            failed++;
            if (failed===1) firstFailure = '第 '+(i+1)+' 张'+(error.message || '处理失败');
            continue;
          }
          if (local) {
            outputAlbum = await library.save(outputAlbum || {
              title:'暗房副本 · '+(source?.title || photo.albumTitle || date).slice(0,30),
              category:source?.category || '日常', date, tags:['暗房副本'],
              publish:source?.publish==='blocked'?'blocked':'private'
            },[jpeg]);
            written++;
            if (count>1) {
              copies.add(photo);
              copied.set(copyKey, copies);
            }
          } else {
            $('#dv-progress').textContent = '请在系统中选择保存位置';
            message = await developIO.exportFile(jpeg);
          }
          // One device export only covers the current photo in a batch.
          if (local || message) {
            completed.add(photo);
            exported.set(snapshot, completed);
          }
        }
        if (local) {
          const stopped = written+skipped+failed<count;
          message = (stopped?'已停止，':'')+summary()+(!failed && !skipped?'至「作品集 → 暗房副本」':'');
        }
        dismiss();
        say(message || '已取消导出');
      } catch (error) {
        dismiss();
        say((count>1?'已停止，'+summary()+'，':'')+(error.message || '保存失败，请重试'));
      } finally {
        exporting = false;
        if (written) onAlbum(outputAlbum);
      }
    }
    function resetTool() {
      const keys = tool==='color'
        ? {balance:['temperature','tint','exposure'],curve:['curve'],hsl:['hsl'],lut:['lut','mix']}[color]
        : tools[tool][2];
      const patch = {};
      for (const key of keys) patch[key]=defaults[key];
      change(patch);
    }
    shell.onclick = event => {
      event.stopPropagation();
      if (event.target===overlay && !exporting) return dismiss();
      const item = event.target.closest('button');
      if (!item || item.disabled) return;
      const d = item.dataset;
      if (exporting) {
        if (d.do==='stop') {
          stopRequested=true;
          item.disabled=true;
          item.textContent='正在停止…';
        }
        return;
      }
      if (d.tool) { tool=d.tool; return inspector(); }
      if (d.color) { color=d.color; return inspector(); }
      if (d.lut) return change({lut:d.lut});
      if (d.creative && filters.some(effect=>effect.id===d.creative)) {
        values.creative = d.creative;
        if (d.creative==='none' || !values.intensity) values.intensity = defaults.intensity;
        commit();
        selectFilter();
        updateSliders();
        return;
      }
      if (d.node!==undefined) { node=+d.node; return updateSliders(); }
      if (d.band!==undefined) { band=+d.band; return inspector(true); }
      if (d.rays) return change({rays:+d.rays,stars:values.stars || 65});
      if (d.look!==undefined) return change({...defaults,...recipes[+d.look][1]});
      if (d.apply!==undefined) return change(recipesLocal[+d.apply].values);
      if (d.removeRecipe!==undefined) {
        const i = +d.removeRecipe;
        sheet('删除预设',`<p></p><p class="dv-error" role="alert"></p>${button('delete','确认删除')}`);
        $('.dv-card p').textContent = '删除「'+recipesLocal[i].name+'」？已保存的照片不会改变。';
        control('delete').onclick = () => saveList(recipesLocal.filter((_,j)=>j!==i));
        return;
      }
      switch(d.do) {
        case 'prev': return showPhoto(index-1);
        case 'next': return showPhoto(index+1);
        case 'back': return back();
        case 'undo': return restore(undo,redo);
        case 'redo': return restore(redo,undo);
        case 'reset': return change(defaults);
        case 'section': return resetTool();
        case 'suggest': return change(tools[tool][3]);
        case 'auto': return change({points:[]});
        case 'linear': return change({curve:defaults.curve});
        case 'split': return compare(!split);
        case 'new': case 'recipe': return namePreset();
        case 'store': return store();
        case 'resume': case 'cancel': return dismiss();
        case 'discard': return close();
        case 'save': return saveDialog();
        case 'copy': return exportPhotos(true);
        case 'file': return exportPhotos(false);
      }
    };
    shell.oncancel=e=>{ e.preventDefault(); back(); };
    window.addEventListener('blur',release);
    current = {back};
    document.documentElement.classList.add('dv-lock');
    document.body.append(shell);
    shell.showModal();
    resize.observe(stage);
    compare(false);
    history();
    inspector();
    showPhoto(0);
  }
  window.develop = {open,validRecipes,isOpen:()=>!!current,back:()=>current?.back() || false,
    nativeResult:developIO.nativeResult};
})();

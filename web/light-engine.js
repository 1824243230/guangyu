// One deterministic renderer for the control preview, local panel and remote panel.
// The caller owns the canvas resolution, the clock and the Android window brightness.
(() => {
  'use strict';
  const presets = [
    ['樱花初恋','Cherry Blossom','#FF9EBC','#FFF2DE','粉色靠发梢，暖白朝向脸颊。适合花簪与浅色假发。'],
    ['月下精灵','Moon Elf','#E7EFFF','#78BAFF','冷白放在斜上方，让蓝色映在银饰和发丝上。'],
    ['暗夜魔女','Night Witch','#6D38FF','#FF408F','平板藏在魔法书里，略朝上照亮手指与下巴。'],
    ['赛博都市','Cyber City','#26DAFF','#FF39AD','平板与手机分置两侧，分别用青蓝和品红勾勒轮廓。'],
    ['血色王座','Crimson Throne','#FF262F','#591D99','从肩后侧打红色边光，紫色映在披风或盔甲上。'],
    ['圣光降临','Halo','#FFD779','#FFFCED','暖白面靠近脸侧，让金色光带映在首饰上。'],
    ['冰雪公主','Snow Queen','#70DDFF','#EFFAFF','平板略高于眼睛向下倾，保留眼神中的冷白反光。'],
    ['夏日海岸','Summer Tide','#5BFFE3','#5DB1FF','靠近镜头一侧斜放，给太阳镜或水晶球添上海水的颜色。'],
    ['和风祭典','Summer Festival','#FF532E','#FFCF69','从灯笼或纸扇后打暖光，注意保留眼窝层次。'],
    ['日落余晖','Afterglow','#FF9F42','#E586FF','平板横放，暖橙朝向人物，粉紫映在身后的镜面。'],
    ['深海幻想','Deep Sea','#2563FD','#28E5D4','平板放在斜下方，隔着透明道具向上打光。'],
    ['森林秘境','Enchanted Forest','#50D986','#FFF0B4','优先用浅金色照脸，绿色留给发丝、叶片和道具。'],
    ['雷电觉醒','Thunderbolt','#A448FF','#2964FF','从低机位侧向打光，试着在武器边缘寻找蓝紫高光。'],
    ['黑金帝国','Black Gold','#FFD164','#8B2135','从侧后方擦亮金属肩甲。暗红只做背景点缀。'],
    ['梦境糖果','Candy Dream','#FFB9D8','#9EDCFF','在正前方偏侧放置，浅色镜面和透明饰品最容易显色。'],
    ['旧日胶片','Amber Film','#FFE7B6','#E18A3D','从人物侧前方打光，让琥珀色留在脸颊暗侧。']
  ].map(([name,en,a,b,hint]) => ({name,en,a,b,hint}));

  const shapes = [
    ['heart','爱心'],['star','五角星'],['spark','四角星'],['moon','月牙'],
    ['snow','雪花'],['sakura','樱花'],['diamond','菱形'],['rings','双圆环'],
    ['window','窗格'],['blinds','百叶窗'],['cross','十字星'],['bolt','闪电'],
    ['infinity','无限'],['sun','太阳'],['butterfly','蝴蝶'],['halo','光环'],
    ['crown','皇冠'],['cat','猫耳'],['iris','光圈'],['hex','六芒星'],
    ['orbit','行星'],['wing','羽翼'],['clover','四叶草'],['ribbon','蝴蝶结']
  ];
  const scenes = [
    ['candle','烛火','#9F371B','#FFE8A2'],['fire','篝火','#CF2615','#FFDF68'],
    ['water','水波','#1457C5','#49FFE6'],['aurora','极光','#5729C4','#4EFFD4'],
    ['neon','霓虹流动','#265EFF','#FF419D'],['dawn','日出日落','#F87957','#FFDD9A'],
    ['train','列车窗光','#37367B','#FFD988'],['petal','樱花流光','#EE789A','#FFF4E3'],
    ['magic','魔法能量','#633ED3','#7BEAFF'],['tv','电视机光','#9A85EF','#86E1FF'],
    ['moon','云层遮月','#243B86','#D0EEFF'],['crystal','水晶折射','#6B5BE7','#A3FFFA'],
    ['stars','星空','#162659','#97D5FF']
  ];
  const effects = scenes.map(([id,name]) => [id,name]);
  function effectColors(id) {
    const scene = scenes.find(row => row[0] === id) || scenes[3];
    return {a:scene[2], b:scene[3]};
  }
  const tests = [['white','白色'],['gray','中灰'],['red','红色'],['green','绿色'],
    ['blue','蓝色'],['steps','灰阶'],['bars','彩条']];
  const modes = ['white','color','split','gradient','shape','text','effect','image','paint','scan','test'];
  const defaults = Object.freeze({
    mode:'white', ...effectColors('aurora'), c:'#FF92CA', temp:5600, tint:0, size:100, soft:0,
    angle:0, balance:50, triple:false, x:50, y:50, shape:'heart', effect:'aurora',
    test:'gray', stroke:8, fill:true, mirror:false, text:'光屿', speed:100, depth:70,
    scroll:false, reverse:false, low:100, high:100, variance:0
  });
  const bounds = {
    temp:[1800,10000], tint:[-100,100], size:[5,100], soft:[0,100], angle:[-180,180],
    balance:[0,100], x:[0,100], y:[0,100], stroke:[1,30], speed:[10,200], depth:[0,100],
    low:[0,100], high:[0,100], variance:[0,100]
  };
  const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
  const valid = n => typeof n === 'number' && Number.isFinite(n);
  const isHex = s => typeof s === 'string' && /^#[\da-f]{6}$/i.test(s);
  const hex = channels => '#' + channels.map(c => clamp(Math.round(c),0,255).toString(16).padStart(2,'0')).join('').toUpperCase();
  const rgb = value => [1,3,5].map(i => parseInt(value.slice(i,i+2),16));
  const mix = (a,b,t) => a.map((v,i) => v + (b[i]-v)*t);

  // Only simple, bounded values cross the LAN. Image pixels are always local.
  function normalize(raw) {
    const s = {...defaults};
    if (!raw || typeof raw !== 'object') return s;
    if (modes.includes(raw.mode)) s.mode = raw.mode;
    for (const key in bounds) {
      if (valid(raw[key])) s[key] = clamp(raw[key],...bounds[key]);
    }
    if (s.low>s.high) [s.low,s.high]=[s.high,s.low];
    for (const key of ['fill','mirror','triple','scroll','reverse']) {
      if (typeof raw[key] === 'boolean') s[key] = raw[key];
    }
    for (const key of ['a','b','c']) if (isHex(raw[key])) s[key] = raw[key].toUpperCase();
    if (shapes.some(([id]) => id === raw.shape)) s.shape = raw.shape;
    if (effects.some(([id]) => id === raw.effect)) s.effect = raw.effect;
    if (tests.some(([id]) => id === raw.test)) s.test = raw.test;
    if (typeof raw.text === 'string') {
      s.text = Array.from(raw.text.slice(0,48).replace(/[\u0000-\u001F\u007F]/g,' ')).slice(0,24).join('');
    }
    return s;
  }
  function hsv(h,s,v) {
    h = valid(h) ? (h%360+360)%360/60 : 0;
    s = valid(s) ? clamp(s,0,100)/100 : 0;
    v = valid(v) ? clamp(v,0,100)*255/100 : 0;
    return hex([5,3,1].map(n => {
      const k = (n+h)%6;
      return v * (1-s*Math.max(0,Math.min(k,4-k,1)));
    }));
  }
  function toHSV(value) {
    const [r,g,b] = rgb(isHex(value) ? value : '#000000');
    const hi = Math.max(r,g,b), d = hi-Math.min(r,g,b);
    const h = !d ? 0 : hi === r ? (g-b)/d : hi === g ? 2+(b-r)/d : 4+(r-g)/d;
    return [Math.round(60*h+360)%360,hi ? Math.round(100*d/hi) : 0,Math.round(100*hi/255)];
  }
  // Display tints, not calibrated spectral output. Interpolate in reciprocal temperature.
  const whites = [[1800,255,119,23],[2200,255,145,54],[2700,255,168,88],[3200,255,188,127],
    [4000,255,209,164],[5000,255,228,206],[5600,255,239,227],[6500,255,255,255],
    [7500,229,239,255],[8500,213,228,255],[10000,193,215,255]];
  function kelvin(temp,tint=0) {
    const k = valid(temp) ? clamp(temp,1800,10000) : defaults.temp;
    const t = valid(tint) ? clamp(tint,-100,100)/100 : 0;
    const i = whites.findIndex(row => row[0] >= k) || 1;
    const a = whites[i-1], b = whites[i];
    const [r,g,blue] = mix(a.slice(1),b.slice(1),(1/k-1/a[0])/(1/b[0]-1/a[0]));
    return hex([r*(1+Math.min(0,t)*.48),g*(1-Math.max(0,t)*.48),blue*(1+Math.min(0,t)*.48)]);
  }
  function isAnimated(s) {
    return s.mode === 'scan' || (s.mode === 'text' && s.scroll===true) ||
      (s.mode === 'effect' && (s.depth !== 0 || (s.low ?? 100)!==(s.high ?? 100)));
  }
  function dimensions(src) {
    if (!src) return [0,0];
    return [src.naturalWidth ?? src.width, src.naturalHeight ?? src.height];
  }
  // Weighted median cuts of a small RGBA sample. Fully transparent pixels do not
  // create spurious black swatches, even for smooth-edged PNG logos.
  function palette(src,count=6) {
    const [w,h] = dimensions(src);
    if (!(w>0 && h>0)) return [];
    const limit = valid(count) ? clamp(Math.round(count),1,12) : 6;
    const temp = document.createElement('canvas');
    temp.width = temp.height = 64;
    const ctx = temp.getContext('2d');
    ctx.drawImage(src,0,0,64,64);
    const pixels = ctx.getImageData(0,0,64,64).data;
    const colors = [];
    for (let i=0;i<pixels.length;i+=4) if (pixels[i+3] > 32) {
      colors.push([pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]]);
    }
    if (!colors.length) return [];
    function group(list) {
      let weight=0;
      const sum=[0,0,0], lo=[255,255,255], hi=[0,0,0];
      for (const v of list) {
        weight+=v[3];
        for(let j=0;j<3;j++) {
          lo[j]=Math.min(lo[j],v[j]);
          hi[j]=Math.max(hi[j],v[j]);
          sum[j]+=v[j]*v[3];
        }
      }
      const spread = hi.map((v,j)=>v-lo[j]);
      const range = Math.max(...spread);
      return {list,weight,center:sum.map(v=>v/weight),channel:spread.indexOf(range),
        priority:range>12 ? range*Math.sqrt(weight) : 0};
    }
    const buckets=[group(colors)];
    while(buckets.length<limit*2) {
      buckets.sort((a,b)=>b.priority-a.priority);
      if (!buckets[0].priority) break;
      const {list,weight,channel}=buckets.shift();
      list.sort((a,b)=>a[channel]-b[channel]);
      // Keep repeated colors together, including across a dominant-color median.
      let best=Infinity, split=1, total=0;
      for(let j=1;j<list.length;j++) {
        total+=list[j-1][3];
        const diff=Math.abs(weight/2-total);
        if (list[j][channel] !== list[j-1][channel] && diff<best) { best=diff; split=j; }
      }
      buckets.push(group(list.slice(0,split)),group(list.slice(split)));
    }
    const kept=[];
    for (const {center} of buckets.sort((a,b)=>b.weight-a.weight)) {
      if (kept.every(k => k.reduce((sum,x,j)=>sum+(x-center[j])**2,0)>24**2)) kept.push(center);
      if (kept.length === limit) break;
    }
    return kept.map(hex);
  }

  const tau = Math.PI*2;
  function rect(ctx,color,x,y,w,h) {
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
  }
  function gradient(ctx,x,y,dx,dy,colors) {
    const g = ctx.createLinearGradient(x,y,dx,dy);
    colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  function ellipse(ctx,x,y,rx,ry,rotate=0) {
    ctx.beginPath();
    ctx.ellipse(x,y,rx,ry,rotate,0,tau);
  }
  function polygon(ctx,count,outer,inner=outer) {
    ctx.beginPath();
    for(let k=0;k<2*count;k++) {
      const a=k*Math.PI/count;
      const radius=k%2 ? inner : outer;
      ctx.lineTo(Math.sin(a)*radius,-Math.cos(a)*radius);
    }
    ctx.closePath();
  }
  function around(ctx,n,fn) {
    ctx.save();
    for(let k=0;k<n;k++) { fn(k); ctx.rotate(tau/n); }
    ctx.restore();
  }
  function panel(ctx,s,w,h) {
    const color = s.mode === 'white' ? kelvin(s.temp,s.tint) : s.a;
    const width=w*s.size/100,height=h*s.size/100;
    const left=(w-width)*s.x/100,top=(h-height)*s.y/100;
    rect(ctx,color,left,top,width,height);
    if (s.soft>0) {
      const q=s.soft/200;
      for(const v of [[left,top,left+width,top],[left,top,left,top+height]]) {
        const g=ctx.createLinearGradient(...v);
        for(const [x,col] of [[0,'#000'],[q,'transparent'],[1-q,'transparent'],[1,'#000']]) {
          g.addColorStop(x,col);
        }
        rect(ctx,g,left,top,width,height);
      }
    }
  }
  function split(ctx,s,w,h) {
    // Orthogonal projection of the entire canvas onto the requested color axis.
    const a=s.angle*tau/360, x=Math.cos(a), y=Math.sin(a);
    const r=(w*Math.abs(x)+h*Math.abs(y))/2;
    const g=ctx.createLinearGradient(w/2-r*x,h/2-r*y,w/2+r*x,h/2+r*y);
    const mid=s.balance/100;
    if (s.mode==='split') {
      g.addColorStop(Math.max(0,mid-s.soft/200),s.a);
      g.addColorStop(Math.min(1,mid+s.soft/200),s.b);
    } else {
      g.addColorStop(0,s.a);
      g.addColorStop(mid,s.triple ? s.c : hex(mix(rgb(s.a),rgb(s.b),.5)));
      g.addColorStop(1,s.b);
    }
    rect(ctx,g,0,0,w,h);
  }
  function bars(ctx,s,w,h) {
    const scale=s.size/100, d=Math.min(w,h)*scale;
    const thickness=d*(.04+s.stroke*.018), gap=d*(.018+s.balance*.00125);
    const panes=s.shape==='window', step=thickness+gap, radius=Math.hypot(w,h)*scale/2;
    ctx.save();
    ctx.translate(w*s.x/100,h*s.y/100);
    ctx.beginPath();
    ctx.rect(-w*scale/2,-h*scale/2,w*scale,h*scale);
    ctx.clip();
    ctx.rotate(s.angle*tau/360);
    ctx.lineWidth=thickness*.22;
    ctx.strokeStyle=s.a;
    const limit=Math.ceil(radius/step);
    for(let j=-limit;j<limit;j++) {
      for(let i=panes ? -limit : 0;i<(panes ? limit : 1);i++) {
        const x=panes ? i*step+gap/2 : -radius, y=j*step+gap/2;
        const span=panes ? thickness : radius*2;
        if(s.fill) rect(ctx,s.a,x,y,span,thickness);
        else ctx.strokeRect(x,y,span,thickness);
      }
    }
    ctx.restore();
  }

  const outlines = {
    heart:'M0 85 C-23 61 -92 22 -92 -30 C-92 -83 -32 -102 0 -57 C32 -102 92 -83 92 -30 C92 22 23 61 0 85Z',
    spark:'M0 -97 C11 -23 23 -11 94 0 C23 11 11 23 0 97 C-11 23 -23 11 -94 0 C-23 -11 -11 -23 0 -97Z',
    moon:'M34 -89 C-87 -83 -42 66 78 35 C14 148 -133 57 -63 -51 Q-30 -95 34 -89Z',
    diamond:'M0 -95 L77 0 0 95 -77 0Z',
    cross:'M-12 -94 H12 L18 -22 89 -11 V11 L18 22 12 94 H-12 L-18 22 -89 11 V-11 L-18 -22Z',
    bolt:'M-3 -90 L75 -90 18 -18 64 -18 -48 94 -21 16 -76 16Z',
    infinity:'M0 0 C-115 -148 -115 148 0 0 C115 -148 115 148 0 0Z',
    crown:'M-73 46 L-91 -56 -35 -11 0 -81 35 -11 91 -56 73 46Z M-68 68 H68 V78 H-68Z',
    cat:'M-75 -19 L-76 -83 Q-49 -73 -29 -50 Q0 -60 29 -50 Q49 -73 76 -83 L75 -19 C151 109 -151 109 -75 -19Z',
    wing:'M-89 -61 Q-19 -10 84 -90 Q85 -58 36 -24 Q48 -26 75 -40 Q61 -5 13 9 L49 4 Q22 39 -15 40 L9 49 Q-26 87 -73 71 Q-37 51 -89 -61Z'
  };
  // Shape paths use a shared 200-unit design space; strokes scale with the artwork.
  function shape(ctx,s,w,h) {
    if(s.shape==='window' || s.shape==='blinds') return bars(ctx,s,w,h);
    ctx.translate(w*s.x/100,h*s.y/100);
    ctx.rotate(s.angle*tau/360);
    const scale=Math.min(w,h)*s.size/100/(200+s.stroke);
    ctx.scale(s.mirror ? -scale : scale,scale);
    ctx.fillStyle=ctx.strokeStyle=s.a;
    ctx.lineCap=ctx.lineJoin='round';
    ctx.lineWidth=s.stroke;
    function ink(p) {
      if(s.fill) {
        if(p) ctx.fill(p,'evenodd');
        else ctx.fill('evenodd');
        ctx.lineWidth=s.stroke*.35;
      }
      if(p) ctx.stroke(p);
      else ctx.stroke();
      ctx.lineWidth=s.stroke;
    }
    const path = d => ink(new Path2D(d));
    if (s.shape==='infinity') {
      ctx.lineWidth=s.fill ? 9+s.stroke : s.stroke;
      ctx.stroke(new Path2D(outlines.infinity));
      return;
    }
    if (outlines[s.shape]) { path(outlines[s.shape]); return; }
    switch(s.shape) {
      case 'star': polygon(ctx,5,94,42);ink();break;
      case 'sakura':
        around(ctx,5,()=>path('M0 -10 C-24 -23 -41 -67 -11 -95 L0 -80 11 -95 C41 -67 24 -23 0 -10Z'));
        ellipse(ctx,0,0,7,7);ink();break;
      case 'snow':
        around(ctx,6,()=>{
          ctx.stroke(new Path2D('M0 0 V-87 M-21 -54 L0 -72 21 -54 M-20 -23 L0 -39 20 -23'));
          if(s.fill){ellipse(ctx,0,-88,8,8);ctx.fill();}
        }); break;
      case 'rings':
      case 'halo':
        for(const radius of s.shape==='halo' ? [76] : [83,45]){
          ctx.beginPath();
          ctx.arc(0,0,radius,0,tau);
          if(s.fill) ctx.arc(0,0,radius-s.stroke,0,tau,true);
          ink();
        }
        break;
      case 'sun':
        ellipse(ctx,0,0,47,47);ink();
        around(ctx,12,()=>path('M-6 -62 L0 -94 6 -62Z'));break;
      case 'butterfly':
        around(ctx,2,i=>{
          // Reflect the second half across the central axis.
          ctx.save();
          if (i) ctx.scale(1,-1);
          path('M7 -3 C34 -88 116 -128 87 -37 Q82 -14 46 4 C117 15 62 124 21 62 Q11 47 7 -3Z');
          ctx.restore();
        });
        ctx.stroke(new Path2D('M0 52 V-24 Q-6 -43 -16 -49 M0 -24 Q6 -43 16 -49'));break;
      case 'iris':
        around(ctx,6,()=>path('M-48 -73 Q-22 -96 17 -86 L43 -39 -14 -39Z'));break;
      case 'hex':
        polygon(ctx,3,93,46.5); ink();
        ctx.rotate(Math.PI);polygon(ctx,3,93,46.5);ink();break;
      case 'orbit':
        ctx.rotate(-.44);
        ellipse(ctx,0,0,57,57);ink();
        ellipse(ctx,0,0,90,24);
        ctx.strokeStyle=s.fill ? '#000' : s.a;
        ctx.stroke();
        ctx.lineWidth=Math.min(12,s.stroke);
        ellipse(ctx,0,0,94,30);
        ctx.strokeStyle=s.a;ctx.stroke();break;
      case 'clover':
        around(ctx,4,()=>path('M0 -4 C-67 -71 -17 -105 0 -76 C17 -105 67 -71 0 -4Z'));break;
      case 'ribbon':
        around(ctx,2,()=>path('M21 -13 Q53 -50 82 -52 Q105 -8 82 52 Q53 50 21 13Z'));
        ellipse(ctx,0,0,15,19);ink();break;
    }
  }
  function lettering(ctx,s,w,h,t) {
    if(!s.text) return;
    const a=s.angle*tau/360, ax=Math.abs(Math.cos(a)), ay=Math.abs(Math.sin(a));
    ctx.font='700 150px sans-serif';
    const tw=ctx.measureText(s.text).width+s.stroke+40,th=215+s.stroke;
    const fit=s.scroll ? Math.min(w,h)/th : Math.min(w/(tw*ax+th*ay),h/(tw*ay+th*ax));
    const scale=fit*s.size/100;
    ctx.translate(w*s.x/100,h*s.y/100);
    ctx.rotate(a);
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.shadowColor=ctx.fillStyle=ctx.strokeStyle=s.a;
    ctx.lineJoin='round';
    // Repeat along the baseline so a long marquee can still use tall lettering.
    // Apply the mirror to glyphs only. Travel direction is a separate setting.
    const span=w*ax+h*ay;
    const pitch=Math.max(tw*scale+Math.min(w,h)*.15,span*.45);
    const copies=s.scroll ? Math.ceil(span/pitch)+1 : 0;
    for(let i=-copies;i<=copies;i++){
      const offset=s.scroll ? (i-t)*pitch : 0;
      if(Math.abs(offset)>span+tw*scale*.5) continue;
      ctx.save();
      ctx.translate(offset,0);
      ctx.scale(s.mirror ? -scale : scale,scale);
      ctx.shadowBlur=Math.min(54,scale*24);
      ctx.lineWidth=s.stroke;
      if(s.fill) {
        ctx.fillText(s.text,0,0);
        ctx.shadowBlur=0;
        ctx.lineWidth=s.stroke*.42;
      }
      ctx.strokeText(s.text,0,0);
      ctx.restore();
    }
  }
  function picture(ctx,s,w,h,src) {
    const [sw,sh]=dimensions(src);
    if(!(sw>0 && sh>0)) return;
    if(s.mode==='paint') {
      ctx.drawImage(src,0,0,w,h);
      return;
    }
    const a=s.angle*tau/360, x=Math.abs(Math.cos(a)), y=Math.abs(Math.sin(a));
    const fit=s.size/100*Math.min(w/(sw*x+sh*y),h/(sw*y+sh*x));
    ctx.translate(w*s.x/100,h*s.y/100);
    ctx.rotate(a);
    ctx.scale(s.mirror ? -fit : fit,fit);
    ctx.drawImage(src,-sw/2,-sh/2,sw,sh);
  }
  function scan(ctx,s,w,h,src,t) {
    const [sw,sh]=dimensions(src);
    if(sw>0 && sh>0) {
      const column=Math.min(sw-1,Math.floor(sw*(s.mirror ? 1-t : t)));
      ctx.imageSmoothingEnabled=false;
      ctx.drawImage(src,column,0,1,sh,0,0,w,h);
    } else {
      const g=ctx.createLinearGradient(0,0,0,h);
      for(let i=0;i<=24;i++) g.addColorStop(i/24,hsv(((s.mirror?-t:t)+i/24)*360,95,100));
      rect(ctx,g,0,0,w,h);
    }
  }
  function testPanel(ctx,s,w,h) {
    const colors={white:'#fff',gray:'#808080',red:'#f00',green:'#0f0',blue:'#00f'};
    const bars=s.test==='bars' ? ['#fff','#ff0','#0ff','#0f0','#f0f','#f00','#00f','#000']
      : s.test==='steps' ? Array.from({length:11},(_,n)=>hsv(0,0,n*10)) : [colors[s.test]];
    bars.forEach((col,i)=>{
      const x=Math.round(i*w/bars.length);
      rect(ctx,col,x,0,Math.round((i+1)*w/bars.length)-x,h);
    });
  }
  // Fixed visual seeds keep both panels aligned without sharing frame buffers.
  function noise(seed) {
    return () => (seed=seed*16807%2147483647)/2147483647;
  }
  const offsets=scenes.map((row,i)=>{
    const sample=noise(17537*(i+1));
    return [0,...Array.from({length:7},()=>sample()-.5),0];
  });
  function drift(s,t) {
    if (!s.variance) return t;
    const knots=offsets[scenes.findIndex(row=>row[0]===s.effect)];
    const n=Math.min(7,Math.floor(t*8)),u=t*8-n;
    const offset=knots[n]+(knots[n+1]-knots[n])*u*u*(3-2*u);
    // At full variation the time derivative stays positive throughout the loop.
    return t+offset*.06*s.variance/100;
  }
  function draw(canvas,raw,seconds=0,source=null) {
    const w=canvas.width,h=canvas.height;
    if(!w || !h) return;
    const s=normalize(raw);
    const elapsed=valid(seconds) ? seconds/1200*s.speed : 0;
    const t=elapsed-Math.floor(elapsed);
    const progress=s.reverse && t>0 ? 1-t : t;
    const ctx=canvas.getContext('2d');
    ctx.save();
    try {
      ctx.setTransform(1,0,0,1,0,0);
      ctx.globalAlpha=1;
      ctx.globalCompositeOperation='source-over';
      rect(ctx,'#000',0,0,w,h);
      switch(s.mode) {
        case 'white': case 'color': panel(ctx,s,w,h); break;
        case 'split': case 'gradient': split(ctx,s,w,h); break;
        case 'shape': shape(ctx,s,w,h); break;
        case 'text': lettering(ctx,s,w,h,progress); break;
        case 'image': case 'paint': picture(ctx,s,w,h,source); break;
        case 'scan': scan(ctx,s,w,h,source,t); break;
        case 'test': testPanel(ctx,s,w,h); break;
        case 'effect': {
          effect(ctx,s,w,h,drift(s,progress));
          const level=s.high-(s.high-s.low)*(.5-.5*Math.cos(t*tau));
          if(level<100) {
            ctx.setTransform(1,0,0,1,0,0);
            ctx.globalAlpha=1-level/100;
            rect(ctx,'#000',0,0,w,h);
          }
          break;
        }
      }
    } finally { ctx.restore(); }
  }

  // Every coefficient of time in these loops is integral. The same time gives
  // the same image on both devices, including after a frame is frozen or skipped.
  function effect(ctx,s,width,height,t) {
    const short=Math.min(width,height)/1000, w=width/short,h=height/short;
    const d=s.depth/100,a=s.a,b=s.b;
    const phase=d===0 ? 0 : tau*t;
    const wave=(n,offset=0)=>Math.sin(n*phase+offset);
    const rgbA=rgb(a),rgbB=rgb(b);
    const blend=amount=>hex(mix(rgbA,rgbB,amount));
    const dim=(color,p)=>hex(color.map(v=>v*p));
    const middle=blend(.5);
    ctx.scale(short,short);
    function light(x,y,r,color,opacity) {
      const g=ctx.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,color);
      g.addColorStop(1,color+'00');
      ctx.globalAlpha=opacity;
      rect(ctx,g,x-r,y-r,r*2,r*2);
      ctx.globalAlpha=1;
    }
    function field(colors,across=false) {
      rect(ctx,gradient(ctx,0,0,across?w:0,across?0:h,colors),0,0,w,h);
    }
    // A moving, softly graded band with repeat points outside the frame.
    function bands(n,tilt,colors) {
      const period=(w+h*Math.abs(tilt))/n;
      const g=gradient(ctx,0,0,period,0,colors);
      ctx.save();
      ctx.transform(1,0,tilt,1,-Math.max(tilt*h,0),0);
      ctx.translate(period*(t-1),0);
      ctx.fillStyle=g;
      for(let i=0;i<n+1;i++) {
        ctx.fillRect(0,0,period+1,h);
        ctx.translate(period,0);
      }
      ctx.restore();
    }
    field([a,middle],true);
    if(d===0) return;
    ctx.globalAlpha=d;
    switch(s.effect) {
      case 'candle': {
        field([dim(rgbA,.75),a,blend(.74)]);
        const flame=w*(.5+.032*wave(4)+.015*wave(7));
        const pulse=.80+.09*wave(3)+.06*wave(7,.3)+.04*wave(10,.6);
        light(flame,h*(.65+.07*wave(3)),Math.max(w,h)*.84,b,d*pulse);
        ctx.save();
        ctx.translate(flame,h*.73);
        ctx.scale(.52+.055*wave(4),1+.1*wave(6));
        light(0,0,354,'#FFFFFF',d*.74);
        ctx.restore();
        break;
      }
      case 'fire': {
        field([dim(rgbA,.6),a,blend(.82)]);
        for(let layer=0;layer<3;layer++) {
          const dx=w/8, start=h*(.53+layer*.19),offset=layer*2;
          ctx.globalAlpha=d*.84;
          ctx.beginPath();ctx.moveTo(-dx,h);
          for(let k=-1;k<=9;k++) {
            const x=(k+.5)*dx, top=start-h*(.17+.14*wave(2,offset+k*1.9)+.075*wave(5,k*.7));
            const tip=x+dx*(.45*wave(3,k)+.33*wave(2,offset));
            ctx.lineTo(x-dx/2,start);
            ctx.bezierCurveTo(x-dx*.38,top+h*.1,tip+dx*.14,top+h*.14,tip,top);
            ctx.bezierCurveTo(tip+dx*.08,top+h*.08,x+dx*.39,top+.14*h,x+dx/2,start);
          }
          ctx.lineTo(w+dx,h);ctx.closePath();
          ctx.fillStyle=gradient(ctx,0,start-h*.4,0,h,[blend(.1+.24*layer),b]);ctx.fill();
        }
        light(w*.5,h*1.1,w*.66,b,d*.92);
        break;
      }
      case 'water': {
        field([b,blend(.33),a]);
        ctx.save();
        ctx.lineCap='round';
        for(let j=0;j<=12;j++) {
          ctx.beginPath();
          for(let k=-1;k<=36;k++) {
            const u=k/35;
            const y=j/12+.034*wave(1,u*10+j*.78)+.025*wave(-2,u*6-j*.57);
            ctx.lineTo(u*w,y*h);
          }
          ctx.strokeStyle=b;ctx.lineWidth=36+17*wave(1,j);
          ctx.globalAlpha=d*(.23+.14*wave(2,j));ctx.stroke();
          ctx.lineWidth=4+2*wave(1,j*.45);ctx.strokeStyle='#F7FFFF';
          ctx.globalAlpha=d*(.32+.19*wave(2,j));ctx.stroke();
        }
        ctx.restore();
        light(w*(.35+.3*wave(1)),h*.32,w*.52,b,d*.64);
        break;
      }
      case 'aurora': {
        field([dim(rgbA,.47),a,middle]);
        // Layers fade towards the top, leaving a brighter rippling lower rim.
        for(let j=0;j<4;j++) {
          const y=h*(.39+.13*j+.08*wave(1,j*.6));
          ctx.beginPath();ctx.moveTo(0,-h);
          ctx.lineTo(0,y+h*.08*wave(2,j*1.4));
          ctx.bezierCurveTo(w*.31,y-h*(.26+.15*wave(1,j*.4)),w*.61,y+h*(.33+.1*wave(2,j)),w,y-h*.24);
          ctx.lineTo(w,-h);ctx.closePath();
          ctx.fillStyle=gradient(ctx,0,y-h*.52,0,y,[b+'00',b+'4C',b]);
          ctx.globalAlpha=d*(.65-.065*j);ctx.fill();
        }
        light(w*(.55+.3*wave(1)),h*.45,h*.58,b,d*.5);
        break;
      }
      case 'neon':
        field([a,b],true);
        bands(2,-.45,[a,middle,b,b,a,dim(rgbA,.68),a]);
        ctx.globalAlpha=d*.57;
        bands(3,.33,[a+'00',a+'00',b,blend(.65),b+'00',a+'00']);
        break;
      case 'dawn': {
        const y=h*(.57+.27*wave(1));
        field([a,blend(.8),blend(.4+wave(1)*.29)]);
        light(w*.5,y,h*.75,b,d*.91);
        ctx.globalAlpha=d;
        ellipse(ctx,w*.5,y,177,177);
        ctx.fillStyle=b;ctx.fill();
        ctx.globalAlpha=d*.67;
        rect(ctx,gradient(ctx,0,h*.74,0,h,[middle,a]),0,h*.74,w,h*.26);
        break;
      }
      case 'train':
        field([a,blend(.65)]);
        bands(2,-.11,[a,a,blend(.32),b,b,b,b,b,blend(.32),a,a]);
        ctx.globalAlpha=d*.25;
        rect(ctx,a,0,h*.08,w,h*.13);
        rect(ctx,a,0,h*.85,w,h*.15);
        break;
      case 'petal':
        field([a,blend(.58)]);
        light(w*(.5+.37*wave(1)),h*.46,h*.64,b,d*.65);
        for(let k=0;k<25;k++) {
          const f=(t+k*.618)%1, x=(k*.3163)%1+.066*wave(1,k);
          ctx.save();ctx.translate(x*w,(1.35*f-.16)*h);ctx.rotate(k+phase*(k%2?1:-1));
          const scale=.6+(k%5)*.17;
          ctx.scale(scale,.73+.2*wave(2,k));
          ctx.globalAlpha=d*(.32+.12*(k%5));
          ctx.fillStyle=b;
          ctx.beginPath();ctx.moveTo(0,59);
          ctx.bezierCurveTo(-34,12,-33,-34,-9,-55);ctx.lineTo(0,-39);ctx.lineTo(9,-55);
          ctx.bezierCurveTo(33,-34,34,12,0,59);ctx.fill();ctx.restore();
        }
        break;
      case 'magic': {
        field([dim(rgbA,.7),a,dim(rgbA,.66)]);
        light(w*.5,h*.5,750+145*wave(2),b,d*.85);
        ctx.globalAlpha=d;ctx.save();
        ctx.translate(w/2,h/2);ctx.rotate(phase);
        ctx.lineWidth=6;
        ctx.fillStyle=ctx.strokeStyle=b;
        for(const r of [290,367,417]){
          ellipse(ctx,0,0,r,r);ctx.stroke();
        }
        around(ctx,32,k=>{
          ctx.fillRect(-3,-405,6,k%4?15:28);
          if(k%4===0) {
            ellipse(ctx,0,-333,13,13);
            ctx.fill();
          }
        });
        ctx.rotate(-phase*2);
        polygon(ctx,6,287,146);ctx.stroke();
        ctx.restore();
        light(w*.5,h*.5,156+73*wave(2),'#FFFFFF',d*.82);
        break;
      }
      case 'tv': {
        const k=.5+.24*wave(2,.43)+.14*wave(3,1.4)+.1*wave(6,1.42);
        field([blend(k),blend(1-k),b],true);
        light(w*(.5+.32*wave(1,.6)),h*.5,h*.9,'#FFFFFF',d*(.38+.12*wave(4)));
        ctx.globalAlpha=d*.10;
        for(let j=0;j<50;j++) rect(ctx,a,0,h*j/50,w,h/160);
        break;
      }
      case 'stars': {
        const pick=noise(38639);
        field([dim(rgbA,.46),a,blend(.21)]);
        // Long, offset clouds form a band of starlight behind the crescent.
        for(let j=0;j<9;j++) {
          const f=(j+.4)/9;
          ctx.save();
          ctx.translate(w*f,h*(.90-.52*f+.05*wave(1,2*j)));
          ctx.rotate(-.43+.17*wave(1,j));
          ctx.scale(1.8,.42+pick()*.5);
          light(0,0,240+120*pick(),j%2 ? b : '#AB84FF',d*(.20+.18*pick()));
          ctx.restore();
        }
        for(let j=0;j<205;j++) {
          const x=w*pick(),y=h*pick(),r=1+3*pick();
          const alpha=d*(.69+.28*wave(1+j%3,tau*pick()));
          ctx.globalAlpha=alpha;
          ctx.fillStyle=j%7 ? '#FFFFFF' : '#FFE2A8';
          if(j%13) {
            ellipse(ctx,x,y,r,r);ctx.fill();
          } else {
            ctx.save();
            ctx.translate(x,y);ctx.scale(.7,1);
            polygon(ctx,4,8+3*r,2+r*.5);ctx.fill();
            ctx.restore();
            light(x,y,r*8,b,alpha*.62);
          }
        }
        ctx.save();
        ctx.translate(.76*w,.24*h);
        light(0,0,274,b,.47*d);
        ctx.rotate(-.43);
        ctx.globalAlpha=d;
        ctx.fillStyle=gradient(ctx,0,-110,0,110,['#FFFFFF',b]);
        ctx.fill(new Path2D('M-10 -107 A108 108 0 1 0 56 92 A106 106 0 0 1 -10 -107Z'));
        ctx.restore();
        for(let j=0;j<3;j++) {
          const travel=((t+j/3)%1)*2.56;
          if(travel>=1) continue;
          const alpha=d*Math.sin(travel*Math.PI)**2;
          ctx.save();
          ctx.translate(w*(.69+.15*j-.61*travel),h*(.05+j*.22+.36*travel));
          ctx.rotate(-Math.atan2(.36*h,.61*w));
          const tail=120+134*travel;
          ctx.globalAlpha=alpha;
          ctx.fillStyle=gradient(ctx,0,0,tail,0,['#FFFFFF',b,b+'00']);
          ctx.beginPath();ctx.moveTo(0,-3.6);ctx.lineTo(tail,0);ctx.lineTo(0,3.6);ctx.fill();
          light(0,0,30,b,alpha);
          ctx.globalAlpha=alpha;ctx.fillStyle='#FFFFFF';
          ellipse(ctx,0,0,5,5);ctx.fill();
          ctx.restore();
        }
        break;
      }
      case 'moon':
        field([dim(rgbA,.62),a,middle]);
        light(w*.53,h*.4,530,b,d*.81);
        ctx.globalAlpha=d;ctx.fillStyle=b;
        ellipse(ctx,w*.53,h*.4,158,158);ctx.fill();
        for(let j=0;j<5;j++){
          ctx.save();ctx.translate(w*(.5+.53*wave(1,j*2)),h*(.25+j*.1));
          ctx.scale(w/500,1);light(0,0,265,a,d*.84);ctx.restore();
        }
        break;
      case 'crystal':
        field([a,b]);
        ctx.save();
        ctx.translate(w*(.5+.23*wave(1)),h*(.5+.19*wave(1,.9)));
        ctx.rotate(phase);
        around(ctx,14,j=>{
          const side=Math.hypot(w,h),q=tau/14,dx=side*Math.cos(q),dy=side*Math.sin(q);
          ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(side,0);ctx.lineTo(dx,dy);ctx.closePath();
          ctx.globalAlpha=d*(.76+.17*wave(2,j));
          ctx.fillStyle=gradient(ctx,0,0,0,dy*.52,j%2 ? [a,b,a] : [b,a,b]);ctx.fill();
        });
        light(0,0,358,b,d*.68);ctx.restore();
        break;
    }
    ctx.globalAlpha=1;
  }
  const engine = {presets,shapes,effects,effectColors,tests,defaults,normalize,draw,palette,hsv,toHSV,kelvin,isAnimated};
  globalThis.LightEngine = engine;
})();

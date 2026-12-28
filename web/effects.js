// Canvas artwork is confined to the cover. Geometry is in CSS pixels, time in seconds.
(() => {
  'use strict';
  const tau = Math.PI * 2;
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = n => Math.max(0, Math.min(1, n));
  const wrap = n => n - Math.floor(n);

  // Stable positions on rotation, without keeping mutable per-particle state.
  const points = Array.from({length: 96}, (_, i) => {
    const sample = k => wrap(Math.sin(1 + i * 193 + k * 47) * 8137);
    return [sample(1), sample(2), sample(3), sample(4), sample(5)];
  });

  function glow(ctx, x, y, r, color, alpha) {
    if (alpha < .01) return;
    const light = ctx.createRadialGradient(x, y, 0, x, y, r);
    light.addColorStop(0, color);
    light.addColorStop(1, color + '00');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = light;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function sparkle(ctx, x, y, rx, ry, alpha, color = '#fff') {
    if (alpha < .025) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - rx, y);
    ctx.quadraticCurveTo(x, y, x, y - ry);
    ctx.quadraticCurveTo(x, y, x + rx, y);
    ctx.quadraticCurveTo(x, y, x, y + ry);
    ctx.quadraticCurveTo(x, y, x - rx, y);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, Math.min(rx, ry) * .23, 0, tau);
    ctx.fill();
  }

  function summer({ctx, w, h, X, Y, fade, size}, t) {
    // Short, broad reflections on the moving water, with occasional bright points.
    const coast = X(.58);
    for (let i = 0; i < Math.min(80, 22 + w / 20); i++) {
      const [a, b, c, d, e] = points[i];
      const pulse = Math.max(0, Math.sin(t * (2.5 + c * 2) + tau * d));
      if (pulse < .1) continue;
      const x = a * coast + 3 * Math.sin(2 * t + 9 * b);
      const y = Y(.8 + b * .196) + Math.sin(2.3 * t + a * 9);
      const r = size * (2 + e * 7) * pulse;
      sparkle(ctx, x, y, r * 1.8, r * (e > .7 ? 1.1 : .25), pulse * fade(x, y));
    }

    for (let i = 0; i < Math.min(22, 8 + w / 80); i++) {
      const [a, b, c, d] = points[i];
      const x = wrap(a + t * (.014 + .029 * d)) * w;
      const y = h * (.08 + .74 * b + .044 * Math.sin(1.5 * t + 24 * c));
      const pulse = .5 + .5 * Math.cos(t * 2 + tau * c);
      const r = (2 + 6 * d) * size;
      const alpha = fade(x, y) * pulse;
      glow(ctx, x, y, r * 2, '#fffae0', .45 * alpha);
      sparkle(ctx, x, y, r, r * 1.3, alpha);
    }
  }

  function sakura({ctx, w, h, fade, size}, t) {
    for (let i = 0; i < Math.min(48, 24 + w / 60); i++) {
      const [a, b, c, d, e] = points[i];
      const fall = wrap(t / (6 + 8 * d) + b);
      const sway = 1.6 * t + tau * e;
      const x = (w + 40) * wrap(a - .56 * h / w * fall +
        (.029 * Math.sin(sway) + .048 * Math.sin(.84 * t)) * h / w) - 20;
      const y = (h + 46) * fall - 23 + 5 * Math.cos(sway);
      const r = size * (5 + c * c * 9);
      const flip = Math.cos(t * (2 + d) + 20 * c);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(.8 * Math.sin(sway) + t * (d - .5) + 5 * a);
      ctx.scale(r * (.24 + Math.abs(flip) * .76), r);
      ctx.globalAlpha = (.66 + .34 * c) * Math.sqrt(fade(x, y));
      // A notched petal narrows edge-on and shows a paler reverse as it rolls.
      const petal = ctx.createLinearGradient(-.3, -1, .6, 1);
      petal.addColorStop(0, flip > 0 ? '#ff77a6' : '#ff9ec4');
      petal.addColorStop(.7, flip > 0 ? '#ffd6e6' : '#fff2f6');
      petal.addColorStop(1, '#ffacbc');
      ctx.fillStyle = petal;
      ctx.beginPath();
      ctx.moveTo(.08, 1);
      ctx.bezierCurveTo(-.92, .31, -.67, -1.05, -.14, -1);
      ctx.lineTo(.04, -.75);
      ctx.lineTo(.27, -.98);
      ctx.bezierCurveTo(.91, -.66, .68, .4, .08, 1);
      ctx.fill();
      ctx.strokeStyle = '#ef649677';
      ctx.lineWidth = .06;
      ctx.stroke();
      ctx.restore();
    }
  }

  function galaxy({ctx, w, h, fade, size}, t) {
    for (let i = 0; i < Math.min(96, 31 + w / 18); i++) {
      const [a, b, c, d] = points[i];
      const x = w * a, y = h * b * .9;
      const pulse = .5 + .5 * Math.sin(t * (1.7 + 2 * d) + 12 * b);
      const r = size * (.8 + c ** 4 * 5.4) * (.55 + pulse);
      sparkle(ctx, x, y, r, r * 1.2, (.33 + .67 * pulse) * fade(x, y),
        i % 2 ? '#c8f5ff' : '#ffeffe');
    }

    // Fragments of long-exposure star trails rotate around a common pole.
    const cx = .68 * w, cy = .78 * h;
    for (let i = 0; i < 9; i++) {
      const [a, b, c] = points[i];
      const r = (.65 + .52 * a) * h;
      const end = Math.PI * (.97 + .45 * wrap(c + t * .04));
      const start = end - (.16 + b * .42);
      const x = cx + r * Math.cos(end), y = cy + r * Math.sin(end);
      const tail = ctx.createLinearGradient(cx + r * Math.cos(start), cy + r * Math.sin(start), x, y);
      tail.addColorStop(0, i % 2 ? '#8deaff00' : '#deb9ff00');
      tail.addColorStop(1, i % 2 ? '#8deaff' : '#deb9ff');
      const brightness = fade(x, y) * clamp((.64 * h - y) / (.25 * h));
      ctx.globalAlpha = .66 * brightness;
      ctx.strokeStyle = tail;
      ctx.lineWidth = .85 * size;
      ctx.beginPath();
      ctx.arc(cx, cy, r, start, end);
      ctx.stroke();
      sparkle(ctx, x, y, 2.8 * size, 2.8 * size, .95 * brightness);
    }

    const cycle = (t + .5) / 2.65;
    const progress = wrap(cycle) * 2;
    if (progress > 1) return;
    const x = w * (.51 + .09 * Math.sin(Math.floor(cycle) * 4)) + (.5 - progress) * h;
    const y = h * (.04 + .59 * progress);
    const intensity = Math.sin(progress * Math.PI) * fade(x, y);
    const tail = ctx.createLinearGradient(x, y, x + .38 * h, y - .225 * h);
    tail.addColorStop(0, '#fff');
    tail.addColorStop(.35, '#91dbffbb');
    tail.addColorStop(1, '#91dbff00');
    ctx.globalAlpha = intensity;
    ctx.strokeStyle = tail;
    ctx.lineWidth = 2 * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + .38 * h, y - .225 * h);
    ctx.stroke();
    glow(ctx, x, y, 12 * size, '#7edcff', intensity);
    sparkle(ctx, x, y, 5 * size, 5 * size, intensity);
  }

  function festival({ctx, w, h, X, Y, fade, size}, t) {
    // Lamps and the main bloom are registered to the 3:1 illustration's coordinates.
    for (const [u, v] of [[.984, .127], [.966, .46], [.924, .64], [.992, .846]]) {
      glow(ctx, X(u), Y(v), .14 * h, '#ffbd74', .32 + .21 * Math.sin(t * 2.9 + v * 6));
    }
    glow(ctx, X(.62), Y(.237), .29 * h, '#ffd48f', .27 + .13 * Math.sin(t * 3.2));

    const cycle = (t + 1.35) / 3.2;
    const index = Math.floor(cycle);
    const age = wrap(cycle) * 3.2 - .87;
    const rose = index % 2;
    const color = rose ? '#ff83bf' : '#ffbe54';
    const x = w < 2.45 * h ? X(.595 + .021 * Math.sin(index * 3.9))
      : w * (.48 + .061 * Math.sin(index * 4.1));
    const y = h * (.29 + .14 * Math.sin(index * 2.2));
    const r = Math.min(w * .143, h * (.163 + .05 * Math.cos(index * 8.8)));
    if (age < 0) {
      // The rocket slows on ascent. Follow with smaller and dimmer embers.
      for (let i = 0; i < 14; i++) {
        const p = (-age + .012 * i) / .87;
        const ox = x - .06 * h * p, oy = mix(y, h * .77, p * (.6 + .4 * p));
        const a = clamp((1 - p) * 4) * (1 - i / 14) * fade(ox, oy);
        if (!i) glow(ctx, ox, oy, 11 * size, color, a);
        sparkle(ctx, ox, oy, 2 * size, 3 * size, a, i ? color : '#fff');
      }
      return;
    }
    glow(ctx, x, y, r * 1.45, color, Math.exp(-age * 2));
    glow(ctx, x, y, r * .42, '#fff6df', Math.exp(-age * 3));
    // Exponential drag on each radial spark, followed by a gravitational arc.
    const distance = sec => 1 - Math.exp(-3 * sec);
    const drop = sec => sec * sec * r * .21;
    const head = distance(age);
    const tailTime = Math.max(0, age - .45), midTime = (age + tailTime) / 2;
    const tail = distance(tailTime), mid = distance(midTime);
    ctx.lineCap = 'round';
    for (let i = 0; i < 64; i++) {
      const [a, b, c] = points[i];
      const angle = i * 2.4 + index * 2.3;
      const reach = (i % 4 ? .76 + a * .32 : .37 + a * .29) * r;
      const dx = reach * Math.cos(angle), dy = reach * Math.sin(angle);
      const ox = x + dx * head, oy = y + dy * head + drop(age);
      const alpha = clamp(1.55 - age / (.77 + .56 * b)) * fade(ox, oy);
      if (alpha < .02) continue;
      ctx.strokeStyle = color;
      ctx.lineWidth = .9 * size;
      ctx.globalAlpha = alpha * .48;
      ctx.beginPath();
      ctx.moveTo(x + dx * tail, y + dy * tail + drop(tailTime));
      ctx.lineTo(x + dx * mid, y + dy * mid + drop(midTime));
      ctx.stroke();
      ctx.globalAlpha = alpha * .86;
      ctx.lineWidth = 1.55 * size;
      ctx.beginPath();
      ctx.moveTo(x + dx * mid, y + dy * mid + drop(midTime));
      ctx.lineTo(ox, oy);
      ctx.stroke();
      const flicker = .8 + .2 * Math.sin(16 * age + c * tau);
      const radius = (1.5 + 1.6 * c) * size;
      sparkle(ctx, ox, oy, radius, radius, alpha * flicker, rose ? '#ffeafb' : '#fff4b1');
    }
  }

  function snow({ctx,w,h,fade,size},t) {
    for (const [a,b,c,d] of points) {
      const x=a*w+Math.sin(t*.65+d*tau)*17, y=wrap(b+t*(.04+.1*c))*h;
      const radius=(.6+2.3*c*c)*size;
      ctx.globalAlpha=(.35+.6*d)*fade(x,y);
      ctx.fillStyle='white';
      ctx.beginPath();
      ctx.arc(x,y,radius,0,tau);
      ctx.fill();
      if (d>.88) glow(ctx,x,y,radius*4,'#e1f7ff',.57*fade(x,y));
    }
  }
  function maple({ctx,w,h,fade,size},t) {
    for (const [a,b,c,d,e] of points.slice(0,25)) {
      const x=wrap(a-t*.021)*w+Math.cos(t*1.38+d*tau)*19;
      const y=wrap(b+t*(.057+.036*c))*h;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(t*(.45+d)+c*tau);
      ctx.scale(size*(.32+e)*Math.cos(t*1.8+b*tau),size*(.32+e));
      ctx.globalAlpha=fade(x,y)*.92;
      ctx.fillStyle=d>.5?'#d64717':'#ff9a22';
      ctx.beginPath();
      ctx.moveTo(0,-9);
      for (const [x,y] of [[2,-4],[6,-6],[4,-1],[9,-1],[4,3],[5,5],[.5,4],[0,10],[-1,4],[-5,5],[-4,3],[-9,-1],[-4,-1],[-6,-6],[-2,-4]]) ctx.lineTo(x,y);
      ctx.fill();
      ctx.restore();
    }
  }
  function neon({ctx,w,h,fade,size},t) {
    for (const [a,b,c,d] of points) {
      const phase=wrap(b+t*(.55+.55*c)), y=phase*(h+40)-40, x=a*(w+h*.25)-phase*h*.25;
      ctx.globalAlpha=(.14+d*.4)*fade(x,y);
      ctx.strokeStyle=a>.78?'#f493ff':'#7bcfff';
      ctx.lineWidth=(.6+c*.5)*size;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(x-3*c,y+12*c);
      ctx.stroke();
      if (d<.18) glow(ctx,a*w,h*(.68+.32*b),6+9*c,'#de66ff',fade(a*w,h*.8)*(.25+.22*Math.sin(t*2+a*35)));
    }
  }
  function film({ctx,w,h,fade,size},t) {
    glow(ctx,w*(.53+.06*Math.sin(t*.35)),h*.2,h*.85,'#ffac4d',.21+.13*Math.sin(t*.77));
    for (const [a,b,c,d] of points) {
      const x=a*w+Math.sin(t*.7+c*tau)*12,y=wrap(b-t*(.01+d*.048))*h;
      glow(ctx,x,y,size*(1+5*c),'#fff9ce',fade(x,y)*(.53+.44*Math.sin(t*2+d*tau)));
    }
  }
  const scenes = {summer, sakura, galaxy, festival, snow, maple, neon, film};
  let current;
  function attach(canvas, scene) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let area, time = 0, next = 0, last = 0, raf = 0, inView = false, closed = false;
    const low=document.documentElement.dataset.power==='low';
    const frame = 1000 / (low ? 10 : 24);
    function resize() {
      const {width: w, height: h, left, top} = canvas.getBoundingClientRect();
      if (!w || !h) return;
      // Cap the backing store for tablets even when devicePixelRatio is very high.
      const ratio = Math.min(window.devicePixelRatio || 1, low ? 1 : 2, Math.sqrt((low?320000:960000) / (w * h)));
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      const copy = canvas.parentElement.querySelector('.hero-copy')?.getBoundingClientRect();
      const imageW = Math.max(w, h * 3);
      const anchor = innerWidth <= 420 ? .6575 : innerWidth <= 530 ? .645 : innerWidth <= 720 ? .66 : .7;
      const X = u => (w - imageW) * anchor + u * imageW;
      const Y = v => (h - imageW / 3) * .41 + v * imageW / 3;
      const faceX = X(.735), faceY = Y(.335);
      const fade = (x, y) => {
        const face = ((x - faceX) / (.085 * imageW)) ** 2 + ((y - faceY) / (.25 * h)) ** 2;
        const gap = copy ? Math.max(copy.left - left - x, x - (copy.right - left),
          copy.top - top - y, y - (copy.bottom - top)) : 100;
        return (.1 + .9 * clamp(gap / 22)) * clamp((face - .52) * 1.65);
      };
      area = {ctx, w, h, X, Y, fade, size: Math.min(1.5, Math.max(.84, h / 325))};
    }
    function tick(now) {
      if (now >= next) {
        if (last) time += Math.min(100, now - last) / 1000;
        next = next ? Math.max(now, next + frame) : now + frame;
        last = now;
        ctx.clearRect(0, 0, area.w, area.h);
        scenes[scene](area, time);
      }
      raf = requestAnimationFrame(tick);
    }
    function pause() {
      cancelAnimationFrame(raf);
      raf = last = next = 0;
    }
    function resume() {
      if (closed) return;
      if (!canvas.isConnected) return sync();
      if (!area || !inView || document.hidden || document.querySelector('dialog[open]')) pause();
      else if (!raf) raf = requestAnimationFrame(tick);
    }
    const bar = document.getElementById('topbar');
    let viewport, inset;
    const sizeObserver = new ResizeObserver(() => {
      if (closed) return;
      // A scrolled cover may still intersect the viewport entirely behind the sticky bar.
      const height = bar?.offsetHeight || 0;
      if (height !== inset) {
        inset = height;
        inView = false;
        viewport?.disconnect();
        viewport = new IntersectionObserver(entries => {
          inView = entries[entries.length - 1].intersectionRatio >= .001;
          resume();
        }, {rootMargin: '-' + height + 'px 0px 0px', threshold: .001});
        viewport.observe(canvas);
      }
      resize();
      resume();
    });
    const dialogs = new MutationObserver(resume);
    if (bar) sizeObserver.observe(bar);
    sizeObserver.observe(canvas);
    dialogs.observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['open']});
    document.addEventListener('visibilitychange', resume);
    return {canvas, scene, stop() {
      closed = true;
      pause();
      viewport?.disconnect();
      sizeObserver.disconnect();
      dialogs.disconnect();
      document.removeEventListener('visibilitychange', resume);
      canvas.width = canvas.height = 0;
    }};
  }

  function sync() {
    const {scene, motion} = document.documentElement.dataset;
    const canvas = document.querySelector('.hero canvas.theme-effects');
    if (current && canvas === current.canvas && scene === current.scene && motion === 'on') return;
    current?.stop();
    current = canvas && motion === 'on' && scenes[scene] ? attach(canvas, scene) : null;
  }
  window.themeEffects = {sync};
})();

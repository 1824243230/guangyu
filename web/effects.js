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

  // Unrelated photos get a small field of soft light, with no scenery overlaid.
  function motes({ctx, w, h, fade, size, low}, t, tint = '#fff6d7') {
    const n = low ? 11 : Math.min(34, 14 + w / 80);
    for (let i = 0; i < n; i++) {
      const [a, b, c, d, e] = points[i];
      const x = a * w + 13 * size * Math.sin(t * .46 + e * tau);
      const y = (h + 30) * wrap(b - t * (.018 + d * .034)) - 15;
      const light = (.46 + .39 * Math.cos(1.42 * t + c * tau)) * fade(x, y);
      const r = size * (2 + 5 * e * e);
      glow(ctx, x, y, r, tint, light);
      if (i % 5 === 0) sparkle(ctx, x, y, 2 * size, 2.5 * size, light * .7);
    }
  }

  // On a cropped cover the portrait fills almost the entire right half.
  // Keep distant particles in the visible sky and water, and brighten the edges.
  function weather(area, x, y) {
    const edge = clamp((Math.abs(y / area.h - .5) - .368) * 22);
    const side = clamp((.054 * area.w - x) / 12);
    return clamp(area.fade(x, y) * 1.48 + .78 * Math.max(edge, side));
  }

  // Let a handful of leaves catch a crosswind above or below the text.
  function currentY(h, t, i, phase) {
    return h * ((i % 2 ? .925 : .077) + .056 * Math.sin(t * 1.96 + phase * tau));
  }

  // Sun flecks elongate and separate towards the foreground.
  function ripples({ctx, w, h, X, Y, fade, size, low}, t, top, right, count, color) {
    const edge = X(right);
    if (Y(top) >= h) return;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    const n = Math.min(count, 12 + w / 18) * (low ? .54 : 1);
    for (let i = 0; i < n; i++) {
      const [a, b, c, d, e] = points[i];
      const phase = t * (2.4 + c) + tau * d;
      const pulse = .5 + .5 * Math.sin(phase);
      if (pulse < .1) continue;
      const x = a * edge + size * (11 * Math.cos(phase * .77) + Math.sin(t * 2 + b * 17));
      const y = Y(mix(top, .998, b)) + .9 * size * Math.sin(2.3 * t + a * 9);
      const alpha = pulse * fade(x, y) * clamp((edge - x) / (18 * size));
      if (alpha < .03 || y > h) continue;
      const r = size * (2.1 + e * 6.5) * (.48 + .72 * b);
      const dx = r * (1 + pulse), dy = (.76 + b) * size;
      ctx.globalAlpha = .92 * alpha;
      ctx.lineWidth = dy;
      ctx.beginPath();
      ctx.moveTo(x - dx, y);
      ctx.quadraticCurveTo(x, y + dy * Math.sin(phase), x + dx, y);
      ctx.moveTo(x + dx * .48, y + dy * 2.2);
      ctx.lineTo(x + dx, y + dy * 2.2);
      ctx.stroke();
      if (e > .58 && color === '#ddfaff') {
        ctx.globalAlpha = .66 * alpha;
        ctx.strokeStyle = '#44c1e6';
        ctx.beginPath();
        ctx.moveTo(x - dx * .65, y + dy * 1.58);
        ctx.lineTo(x + dx * .31, y + dy * 1.58);
        ctx.stroke();
        ctx.strokeStyle = color;
      }
      if (e > .58) sparkle(ctx, x, y, r * 1.6, r * (.66 + d), pulse * alpha);
    }
  }

  function gulls({ctx, w, h, X, fade, size, low}, t) {
    // A shallow V formation alternates short wing beats with long glides.
    const flight = wrap(t / 8.4 + .144);
    const edge = X(.656);
    const lead = edge - flight * (edge + .38 * h);
    for (let i = 0; i < (low ? 1 : 3); i++) {
      const x = lead + i * .139 * h;
      const y = h * ((w < 2.45 * h ? .083 : .154) + [0, -.045, .039][i] + .053 * Math.sin(t * 1.22 - i));
      const a = clamp(fade(x, y) * 2.2 + clamp((.134 - y / h) * 16)) * clamp((X(.635) - x) / (.1 * h));
      if (a < .05 || x < -30 || y < -10) continue;
      const r = (.069 - i * .01) * h;
      const flap = Math.sin(1.5 * t - .3 * i);
      const lift = .28 + (.08 + .64 * clamp(flap)) * Math.sin(11 * t + i * 2);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-.1 * Math.sin(t * .93 + i));
      ctx.scale(r, r);
      ctx.globalAlpha = .91 * a;
      ctx.fillStyle = '#fffefe';
      ctx.strokeStyle = '#346995bb';
      ctx.lineWidth = .91 * size / r;
      ctx.beginPath();
      ctx.moveTo(-1, -lift);
      ctx.quadraticCurveTo(-.39, -.36, .01, -.047);
      ctx.quadraticCurveTo(.33, -.39, 1, -lift * .9);
      ctx.quadraticCurveTo(.35, -.24, .095, .093);
      ctx.quadraticCurveTo(-.05, .19, -.19, .05);
      ctx.quadraticCurveTo(-.39, -.18, -1, -lift);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function summer(area, t) {
    const {ctx, w, h, fade, size, low} = area;
    ripples(area, t, .79, .58, 78, '#ddfaff');
    gulls(area, t);
    // Two rolling crests of wind pick up the light in the gap over the waves.
    if (!low) for (let i = 0; i < 2; i++) {
      const p = wrap(t / 3.45 + i * .54);
      const span = area.X(.605);
      const x = (span + h * .5) * (1 - p) - .5 * h;
      const y = h * (i ? .906 + .046 * Math.cos(8 * p) : .08 + .045 * Math.sin(8 * p));
      const light = ctx.createLinearGradient(x, y, x + h * .5, y);
      light.addColorStop(0, '#86def300');
      light.addColorStop(.29, '#60caef');
      light.addColorStop(.61, '#ffffff');
      light.addColorStop(1, '#ffffff00');
      ctx.globalAlpha = .78 * Math.sin(p * Math.PI);
      ctx.lineWidth = 1.75 * size;
      ctx.strokeStyle = light;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + h * .19, y + h * .084, x + h * .26, y - h * .055, x + h * .5, y - h * .02);
      ctx.stroke();
      sparkle(ctx, x + h * .101, y + h * .023, 6 * size, 5 * size, ctx.globalAlpha);
    }
    for (let i = 0; i < (low ? 6 : Math.min(18, 6 + w / 85)); i++) {
      const [a, b, c, d] = points[i];
      const x = wrap(a + t * (.038 + .064 * d)) * (w < 2.45 * h ? area.X(.638) : w);
      const y = h * (.08 + .82 * b + .082 * Math.sin(1.5 * t + 24 * c));
      const pulse = .5 + .5 * Math.cos(t * 2 + tau * c);
      const r = (2 + 5 * d) * size;
      const alpha = weather(area, x, y) * pulse;
      glow(ctx, x, y, r * 2, '#fffae0', .45 * alpha);
      sparkle(ctx, x, y, r, r * 1.3, alpha);
    }
  }

  function butterfly({ctx, w, h, X, fade, size}, t) {
    const narrow = w < 2.45 * h;
    const x = X((narrow ? .579 : .539) + (narrow ? .033 : .056) * Math.sin(.94 * t) + .018 * Math.sin(2.1 * t));
    const y = h * (.286 + .168 * Math.cos(1.31 * t) + .037 * Math.cos(2.8 * t));
    const alpha = fade(x, y);
    if (alpha < .04) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(.59 * Math.cos(.69 * t) + .27 * Math.sin(t * 2.8));
    const flap = .28 + .74 * (.5 + .5 * Math.sin(t * 21));
    ctx.scale(13 * size * flap, 13 * size);
    ctx.globalAlpha = alpha * .89;
    for (let wing = 0; wing < 2; wing++) {
      ctx.scale(-1, 1);
      ctx.fillStyle = '#ffdeb1';
      ctx.strokeStyle = '#b04f75';
      ctx.lineWidth = .085;
      ctx.beginPath();
      ctx.moveTo(.015, .03);
      ctx.bezierCurveTo(.16, -.57, 1.45, -1.17, .99, -.25);
      ctx.quadraticCurveTo(.89, .05, .48, .14);
      ctx.bezierCurveTo(.9, .34, .32, .92, .015, .18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      sparkle(ctx, .74, -.38, .17, .2, alpha, '#ffffff');
    }
    ctx.restore();
  }

  const petalShape = new Path2D('M.08 1 C-.92 .31 -.67 -1.05 -.14 -1 L.04 -.75 .27 -.98 C.91 -.66 .68 .4 .08 1Z');
  function sakura(area, t) {
    const {ctx, w, h, fade, size, low} = area;
    ripples(area, t, .8, .58, 19, '#fff3fb');
    if (!low) butterfly(area, t);
    const span = w < 2.45 * h ? area.X(.657) : w;
    const count = low ? 18 : Math.min(48, 29 + w / 57);
    for (let i = 0; i < count; i++) {
      const [a, b, c, d, e] = points[i];
      const depth = c * c;
      const fall = wrap(t / (7.2 + 2.6 * d - depth * 3.6) + b);
      const sway = 2.12 * t + tau * e;
      const gust = Math.sin(1.21 * t - 3 * fall);
      const drift = w < 2.45 * h && i < (low ? 3 : 6);
      const u = drift ? (i + .38) / 6 - t * (.186 + .023 * d)
        : a - (.72 + .5 * depth) * h / span * fall + (.055 * Math.sin(sway) + .121 * gust) * h / span;
      const x = wrap(u) * (span + 44) - 22;
      const y = drift ? currentY(h, t, i, a) : (h + 48) * fall - 24 + 6 * Math.cos(sway) + .024 * h * gust;
      const alpha = weather(area, x, y);
      if (alpha < .035 || y < -15 || y > h + 15) continue;
      const r = size * (5.7 + depth * 10.7);
      const flip = Math.cos(t * (2 + d) + 20 * c);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(.8 * Math.sin(sway) + t * (d - .5) + 5 * a);
      ctx.scale(r * (.19 + Math.abs(flip) * .81), r);
      ctx.globalAlpha = (.68 + .32 * c) * alpha;
      // A notched petal narrows edge-on and shows a paler reverse as it rolls.
      const petal = ctx.createLinearGradient(-.3, -1, .6, 1);
      petal.addColorStop(0, flip > 0 ? '#f64687' : '#ff78ab');
      petal.addColorStop(.7, flip > 0 ? '#ffd6e6' : '#fff2f6');
      petal.addColorStop(1, '#ffacbc');
      ctx.fillStyle = petal;
      ctx.fill(petalShape);
      ctx.strokeStyle = '#de447eaa';
      ctx.lineWidth = .06;
      ctx.stroke(petalShape);
      ctx.restore();
    }
  }

  // A few stars form a constellation as the light passes from one to the next.
  const stars = [[0, .04], [.105, .14], [.193, .102], [.293, .179], [.418, 0], [.49, .112]];
  function constellation({ctx, w, h, X, fade, size}, t) {
    const cycle = wrap(.18 * t + .24);
    const envelope = clamp(cycle * 5) * clamp((1 - cycle) * 4);
    ctx.lineWidth = 1.24 * size;
    const narrow = w < 2.45 * h;
    ctx.strokeStyle = '#bbecff';
    let prevX, prevY, prevA;
    for (let i = 0; i < stars.length; i++) {
      const [dx, dy] = stars[i];
      const x = (narrow ? w * .214 : X(.46)) + (dx + .042 * Math.sin(t * .51)) * h;
      const y = (narrow ? .033 + dy * .35 + .017 * Math.cos(t * .61) : .106 + dy + .049 * Math.cos(t * .47)) * h;
      const k = cycle * 13 - i;
      const alpha = (narrow ? .94 : clamp(fade(x, y) * 1.2)) * envelope;
      if (i && k > 0) {
        ctx.globalAlpha = .76 * Math.min(prevA, alpha);
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(mix(prevX, x, clamp(k)), mix(prevY, y, clamp(k)));
        ctx.stroke();
      }
      const pulse = Math.max(0, 1 - Math.abs(1 - k));
      const r = size * (3.3 + 3.2 * pulse);
      glow(ctx, x, y, 3.8 * r, '#65d5ff', alpha * (.57 + .42 * pulse));
      sparkle(ctx, x, y, r, r * 1.3, alpha);
      prevX = x;
      prevY = y;
      prevA = alpha;
    }
  }

  function galaxy(area, t) {
    const {ctx, w, h, X, Y, fade, size, low} = area;
    if (!low) {
      constellation(area, t);
      glow(ctx, X(.946), Y(.14), h * .124, '#c287ff', .23 + .12 * Math.cos(2 * t));
      glow(ctx, X(.942), Y(.431), h * .035, '#81ceff', .61 + .23 * Math.sin(t * 2.4));
    }
    for (let i = 0; i < (low ? 22 : Math.min(76, 21 + w / 20)); i++) {
      const [a, b, c, d] = points[i];
      const x = w * a, y = h * b * .9;
      const pulse = .5 + .5 * Math.sin(t * (1.7 + 2 * d) + 12 * b);
      const r = size * (.8 + c ** 4 * 5.4) * (.55 + pulse);
      sparkle(ctx, x, y, r, r * 1.2, (.33 + .67 * pulse) * fade(x, y),
        i % 2 ? '#c8f5ff' : '#ffeffe');
    }

    // Fragments of long-exposure star trails rotate around a common pole.
    const cx = X(.682), cy = .78 * h;
    for (let i = 0; i < (low ? 3 : 7); i++) {
      const [a, b, c] = points[i];
      const r = (.65 + .52 * a) * h;
      const phase = wrap(c + t * .069);
      const end = Math.PI * (1.04 + .395 * phase);
      const start = end - (.16 + b * .42);
      const x = cx + r * Math.cos(end), y = cy + r * Math.sin(end);
      const brightness = fade(x, y) * clamp((.57 * h - y) / (.24 * h)) * clamp((1 - phase) * 6);
      if (brightness < .03) continue;
      const tail = ctx.createLinearGradient(cx + r * Math.cos(start), cy + r * Math.sin(start), x, y);
      tail.addColorStop(0, i % 2 ? '#8deaff00' : '#deb9ff00');
      tail.addColorStop(1, i % 2 ? '#8deaff' : '#deb9ff');
      ctx.globalAlpha = .74 * brightness;
      ctx.strokeStyle = tail;
      ctx.lineWidth = 1.15 * size;
      ctx.beginPath();
      ctx.arc(cx, cy, r, start, end);
      ctx.stroke();
      sparkle(ctx, x, y, 2.8 * size, 2.8 * size, .95 * brightness);
    }

    const cycle = (t + .376) / 1.95;
    const progress = wrap(cycle) * 1.88;
    if (progress > 1) return;
    const narrow = w < 2.45 * h;
    const travel = narrow ? .64 : 1;
    const x = X((narrow ? .59 : .521) + .029 * Math.sin(Math.floor(cycle) * 4)) + (.5 - progress) * h * travel;
    const y = h * (.04 + .59 * progress);
    const intensity = Math.sin(progress * Math.PI) * weather(area, x, y);
    const tail = ctx.createLinearGradient(x, y, x + .38 * h * travel, y - .225 * h);
    tail.addColorStop(0, '#fff');
    tail.addColorStop(.35, '#91dbffbb');
    tail.addColorStop(1, '#91dbff00');
    ctx.globalAlpha = intensity;
    ctx.strokeStyle = tail;
    ctx.lineWidth = 2.9 * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + .38 * h * travel, y - .225 * h);
    ctx.stroke();
    glow(ctx, x, y, 16 * size, '#7edcff', intensity);
    sparkle(ctx, x, y, 7 * size, 7 * size, intensity);
  }

  function reflectedLight({ctx, h, X, Y, fade, size}, x, t, color, strength) {
    if (Y(.81) > h || strength < .04) return;
    const right = X(.587);
    ctx.lineWidth = 1.35 * size;
    ctx.strokeStyle = color;
    for (let i = 0; i < 12; i++) {
      const [a, b, c] = points[i];
      const y = Y(.804 + .138 * a) + size * Math.sin(3 * t + c * tau);
      const mid = x + h * .07 * (b - .5) + size * 2.8 * Math.cos(t * 2 + i);
      const half = size * (3 + 7 * c);
      ctx.globalAlpha = strength * (.36 + .24 * Math.cos(t * 3.3 + tau * b)) *
        fade(mid, y) * clamp((right - mid) / (12 * size));
      ctx.beginPath();
      ctx.moveTo(mid - half, y);
      ctx.lineTo(mid + half, y);
      ctx.stroke();
    }
  }

  const lanterns = [[.984, .127], [.985, .46], [.966, .546], [.932, .645], [.992, .846]];
  function festival(area, t) {
    const {ctx, w, h, X, Y, fade, size, low} = area;
    // Lamps and the main bloom are registered to the 3:1 illustration's coordinates.
    for (const [u, v] of lanterns) {
      const x = X(u), y = Y(v);
      if (x > w + .15 * h) continue;
      const lamp = .53 + .19 * Math.sin(t * 2.4 + v * 6) + .084 * Math.cos(t * 4 + v * 22);
      glow(ctx, x, y, .164 * h, '#ff874e', lamp * .87);
      if (!low) glow(ctx, x, y, .063 * h, '#fff7ac', lamp);
    }
    glow(ctx, X(.62), Y(.237), .223 * h, '#ffd48f', .22 + .11 * Math.sin(t * 2.7));
    if (!low) reflectedLight(area, X(.505), t, '#ffaaea', .67);

    const cycle = (t + .982) / 2.56;
    const index = Math.floor(cycle);
    const age = wrap(cycle) * 2.56 - .719;
    const rose = index % 2;
    const color = rose ? '#ff88cd' : '#ffcc60';
    const narrow = w < 2.45 * h;
    const x = narrow ? X(.596 + .018 * Math.sin(index * 3.9))
      : w * (.48 + .061 * Math.sin(index * 4.1));
    const y = h * (narrow ? .355 + .089 * Math.sin(index * 2.2) : .29 + .14 * Math.sin(index * 2.2));
    const r = Math.min(w * .143, h * (narrow ? .176 : .195 + .056 * Math.cos(index * 8.8)));
    if (!low && narrow) {
      const p = wrap(cycle + .06);
      const bloomX = w * (.247 + .13 * Math.cos(Math.floor(cycle + .06) * 3));
      const bloomY = h * .067;
      const spread = h * .112 * (1 - Math.exp(-p * 7));
      const light = clamp(p * 10) * clamp((.84 - p) * 2);
      glow(ctx, bloomX, bloomY, h * .145, color, light * .53);
      for (let i = 0; i < 18; i++) {
        const dx = Math.cos(i * 2.4) * spread, dy = Math.sin(i * 2.4) * spread;
        const px = bloomX + dx, py = bloomY + dy + p * p * h * .052;
        const a = weather(area, px, py) * light;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.18 * size;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.moveTo(px - dx * .39, py - dy * .39 - p * 5);
        ctx.lineTo(px, py);
        ctx.stroke();
        sparkle(ctx, px, py, 1.9 * size, 1.9 * size, a);
      }
    }
    if (age < 0) {
      // The rocket slows on ascent. Follow with smaller and dimmer embers.
      for (let i = 0; i < (low ? 8 : 14); i++) {
        const p = (-age + .012 * i) / .719;
        const ox = x - .06 * h * p, oy = mix(y, h * .77, p * (.6 + .4 * p));
        const a = clamp((1 - p) * 4) * (1 - i / 14) * fade(ox, oy);
        if (!i) glow(ctx, ox, oy, 11 * size, color, a);
        sparkle(ctx, ox, oy, 2.9 * size, 4.2 * size, a, i ? color : '#fff');
      }
      return;
    }
    if (!low) reflectedLight(area, x, t + 2, color, Math.exp(-age * 1.5));
    glow(ctx, x, y, r * 1.28, color, Math.exp(-age * 2) * fade(x, y));
    glow(ctx, x, y, r * .42, '#fff6df', Math.exp(-age * 3) * fade(x, y));
    // Exponential drag on each radial spark, followed by a gravitational arc.
    const distance = sec => 1 - Math.exp(-3.65 * sec);
    const drop = sec => sec * sec * r * .21;
    const head = distance(age);
    const tailTime = Math.max(0, age - .51), midTime = (age + tailTime) / 2;
    const tail = distance(tailTime), mid = distance(midTime);
    ctx.lineCap = 'round';
    for (let i = 0; i < (low ? 33 : 62); i++) {
      const [a, b, c] = points[i];
      const angle = i * 2.4 + index * 2.3;
      const reach = (i % 4 ? .76 + a * .32 : .37 + a * .29) * r;
      const dx = reach * Math.cos(angle), dy = reach * Math.sin(angle);
      const ox = x + dx * head, oy = y + dy * head + drop(age);
      const alpha = clamp(1.5 - age / (.714 + .46 * b)) * weather(area, ox, oy);
      if (alpha < .02) continue;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.27 * size;
      ctx.globalAlpha = alpha * .62;
      ctx.beginPath();
      ctx.moveTo(x + dx * tail, y + dy * tail + drop(tailTime));
      ctx.lineTo(x + dx * mid, y + dy * mid + drop(midTime));
      ctx.stroke();
      ctx.globalAlpha = alpha * .86;
      ctx.lineWidth = 2.03 * size;
      ctx.beginPath();
      ctx.moveTo(x + dx * mid, y + dy * mid + drop(midTime));
      ctx.lineTo(ox, oy);
      ctx.stroke();
      const flicker = .8 + .2 * Math.sin(16 * age + c * tau);
      const radius = (2 + 2.1 * c) * size;
      sparkle(ctx, ox, oy, radius, radius, alpha * flicker, rose ? '#ffeafb' : '#fff4b1');
    }
  }

  const crystal = new Path2D();
  for (let i = 0; i < 6; i++) {
    const x = Math.cos(i * tau / 6), y = Math.sin(i * tau / 6);
    crystal.moveTo(0, 0);
    crystal.lineTo(x, y);
    crystal.moveTo(.83 * x - .23 * y, .83 * y + .23 * x);
    crystal.lineTo(.6 * x, .6 * y);
    crystal.lineTo(.83 * x + .23 * y, .83 * y - .23 * x);
  }
  function snow(area, t) {
    const {ctx, w, h, X, Y, fade, size, low} = area;
    const span = w < 2.45 * h ? X(.676) : w;
    // Small highlights cling to the ridge and the frosty bank below it.
    const ice = X(.553), ridge = Y(.368);
    glow(ctx, ice, ridge, .186 * h, '#fffdf0', .25 + .14 * Math.cos(t * .91));
    sparkle(ctx, ice, ridge, size * 10, size * 7, fade(ice, ridge) * (.46 + .4 * Math.cos(t * .91)));
    if (!low) {
      for (let i = 0; i < 12; i++) {
        const [a, b, c] = points[i];
        const x = X(.27 + .31 * a), y = Y(.868 + .11 * b);
        const pulse = .45 + .45 * Math.sin(2.6 * t + tau * c);
        const r = size * (2.5 + 5 * c);
        glow(ctx, x, y, r * 2.4, '#bbdfff', fade(x, y) * pulse * .85);
        sparkle(ctx, x, y, r * .85, r, fade(x, y) * pulse);
      }
    }
    const count = low ? 37 : Math.min(96, 56 + w / 24);
    const breeze = Math.sin(.65 * t);
    for (let i = 0; i < count; i++) {
      const [a, b, c, d, e] = points[i];
      const near = c * c;
      const phase = wrap(b + t * (.079 + .153 * near));
      const x = a * span + (12 + near * 27) * size * (Math.sin(t * .93 + d * tau) + .6 * breeze);
      const y = phase * (h + 30) - 15;
      const alpha = (.59 + .4 * d) * weather(area, x, y);
      if (alpha < .03 || x < -10 || x > w + 10) continue;
      const radius = (1.06 + 2.75 * near) * size;
      if (!low && i % 14 === 3) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(1.15 * t + 6 * d);
        const r = size * (7.5 + 6.5 * e);
        ctx.scale(r, r);
        ctx.lineCap = 'round';
        ctx.globalAlpha = alpha;
        ctx.lineWidth = .25;
        ctx.strokeStyle = '#6ea9ff88';
        ctx.stroke(crystal);
        ctx.lineWidth = .14;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke(crystal);
        ctx.restore();
      } else if (!low && near > .79) {
        glow(ctx, x, y, radius * 3.9, '#f9fcff', alpha);
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, tau);
        ctx.fill();
      }
    }
  }

  // A red maple leaf has a narrow stem and a separate vein for each lobe.
  const leaf = new Path2D('M0 -11 L1 -7 2 -7 1.6 -3 3 -5 6.7 -7 5 -3 6 -3.7 4.2 -.3 7 -1.6 10 -1.4 7 1.5 7.6 1.6 3.4 2.8 5.5 5 .38 3.7 .08 10 -.52 3.7 -5.5 5 -3.4 2.8 -7.6 1.6 -7 1.5 -10 -1.4 -7 -1.6 -4.2 -.3 -6 -3.7 -5 -3 -6.7 -7 -3 -5 -1.6 -3 -2 -7 -1 -7Z');
  const veins = new Path2D('M0 -9 L0 4 M-5 -5 L0 3 5 -5 M-7 0 L0 3 7 0');
  const leafTones = [['#be321c', '#ed6540'], ['#ec5913', '#ff9140'], ['#fa942c', '#ffc34b']];
  function maple(area, t) {
    const {ctx, w, h, X, Y, fade, size, low} = area;
    const span = w < 2.45 * h ? X(.67) : w;
    const sun = .53 + .18 * Math.cos(t * 1.46) + .11 * Math.sin(t * 2.1);
    glow(ctx, X(.587), Y(.135), h * .176, '#ffdf81', sun);
    glow(ctx, X(.93), Y(.252), h * .1, '#ffc573', .46 + .19 * Math.sin(2.6 * t));
    if (!low) ripples(area, t, .764, .546, 18, '#ffdfa1');
    for (let i = 0; i < (low ? 14 : 29); i++) {
      const [a, b, c, d, e] = points[i];
      const fall = wrap(b + t * (.09 + .092 * e));
      const sway = t * (1.48 + .49 * d) + tau * c;
      const drift = w < 2.45 * h && i < (low ? 3 : 5);
      const u = drift ? (i + .34) / 5 - t * (.134 + .029 * d)
        : a - t * .042 + Math.cos(sway) * .104 * h / span;
      const x = (span + 48) * wrap(u) - 24;
      const y = drift ? currentY(h, t, i, b) : fall * (h + 58) - 29 + 13 * Math.sin(2 * sway);
      const alpha = weather(area, x, y);
      if (alpha < .035 || x < -22 || x > w + 22) continue;
      const r = size * (.53 + 1.12 * e);
      const roll = Math.cos(t * (1.36 + .77 * d) + b * tau);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(6 * c + t * (.43 + .88 * d) + .68 * Math.sin(sway));
      ctx.scale(r * (.19 + .81 * Math.abs(roll)), r);
      ctx.globalAlpha = (.63 + .34 * e) * alpha;
      ctx.fillStyle = leafTones[Math.floor(d * 3)][roll > 0 ? 0 : 1];
      ctx.fill(leaf);
      if (e > .44 && !low) {
        ctx.strokeStyle = '#ffe7a799';
        ctx.lineWidth = .44;
        ctx.stroke(veins);
      }
      ctx.restore();
    }
  }

  function neon(area, t) {
    const {ctx, w, h, X, Y, fade, size, low} = area;
    const span = w < 2.45 * h ? X(.673) : w;
    const tower = X(.938);
    if (tower < w + .09 * h) {
      glow(ctx, tower, Y(.445), .162 * h, '#ff8053', .26 + .12 * Math.cos(t * 1.7));
      glow(ctx, tower, Y(.31), .031 * h, '#ffe69c', .69 + .28 * Math.cos(t * 2.7));
    }
    // A glimmer travels down the sloping handrail. Drops breaking against
    // the rail spread into pairs of small airborne beads, pulled back by gravity.
    const beam = wrap(t / 3.2 + .32);
    const bx = X(.989 - .556 * beam), by = Y(.742 + .24 * beam);
    const alpha = fade(bx, by) * Math.sin(beam * Math.PI);
    glow(ctx, bx, by, size * 20, '#4fd9ff', alpha * .76);
    sparkle(ctx, bx, by, size * 9, size * 3.8, alpha);
    if (!low) {
      for (let i = 0; i < 14; i++) {
        const [a, b, c] = points[i];
        const p = wrap(t * (1.17 + .43 * c) + b) * 3.6;
        if (p >= 1) continue;
        const u = i % 2 ? .87 + .131 * a : .426 + .11 * a;
        const x = X(u), y = Y(.742 + .432 * (.99 - u));
        if (x < 0 || x > w) continue;
        const opacity = (1 - p) * fade(x, y);
        const rise = size * (7 + 8 * c) * p * (1 - p) * 4;
        sparkle(ctx, x, y, size * (2 + 4 * p), size, opacity, '#bdf4ff');
        sparkle(ctx, x + 6 * size * p, y - rise, size, size * 2, opacity, '#adcbff');
        sparkle(ctx, x - 8 * size * p, y - rise * .6, size, size * 1.6, opacity, '#ceeeff');
      }
    }
    const count = low ? 39 : Math.min(96, 49 + w / 18);
    for (let i = 0; i < count; i++) {
      const [a, b, c, d, e] = points[i];
      const phase = wrap(b + t * (.79 + .94 * c));
      const y = phase * (h + 40) - 40;
      const x = a * (span + h * .232) - phase * h * .232;
      const length = size * (8 + 21 * c * c);
      ctx.globalAlpha = (.23 + d * .45) * weather(area, x, y);
      ctx.strokeStyle = x > X(.81) || e < .16 ? '#f797ff' : '#9cdeff';
      ctx.lineWidth = (.78 + e * .84) * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - length * .232, y + length);
      ctx.stroke();
      if (d < .19) {
        const u = a > .78 ? .87 + .13 * e : .336 + .217 * e;
        const lx = X(u), ly = Y(a > .78 ? .45 + .29 * b : .73 + .142 * b);
        const pulse = .34 + .24 * Math.cos(t * (1.63 + b) + a * 33);
        glow(ctx, lx, ly, size * (5 + 9 * c), i % 2 ? '#54eaff' : '#f88fff', fade(lx, ly) * pulse);
      }
    }
  }

  function film(area, t) {
    const {ctx, h, X, Y, low, size} = area;
    const pulse = .5 + .5 * Math.sin(t * 1.39);
    const lamp = .56 + .12 * Math.sin(t * 1.72) + .09 * Math.sin(t * 3.31);
    glow(ctx, X(.583), Y(.204), .19 * h, '#ffcd70', lamp);
    glow(ctx, X(.583), Y(.204), .053 * h, '#fff5bc', lamp + .16);
    glow(ctx, X(.955), Y(.552), size * 8, '#ffb269', lamp);
    glow(ctx, X(.49), Y(.18), .29 * h, '#ffe59b', .24 + .32 * pulse);
    // Narrow shafts below the canopy diverge as they cross the platform.
    if (!low) {
      for (let i = 0; i < 4; i++) {
        const x = X((area.w < 2.45 * h ? .417 : .384) + i * .038) + Math.cos(.84 * t + i) * 9 * size;
        const y = Y(.067);
        const dx = h * (.38 - .063 * i + .098 * Math.sin(.82 * t + i * .44));
        const width = h * (i % 2 ? .078 : .137);
        const ray = ctx.createLinearGradient(x, y, x + dx, y + h * .84);
        ray.addColorStop(0, '#fff4bc00');
        ray.addColorStop(.28, '#fffcdf');
        ray.addColorStop(1, '#ffdb9000');
        ctx.fillStyle = ray;
        ctx.globalAlpha = .275 + .157 * Math.cos(1.7 * t + i);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dx, y + h * .84);
        ctx.lineTo(x + dx + width, y + h * .84);
        ctx.lineTo(x + width * .18, y);
        ctx.fill();
      }
    }
    motes(area, t, '#fff7bd');
    if (low) return;
    for (let i = 0; i < 24; i++) {
      const [a, b, c, d] = points[i];
      const phase = wrap(b + t * (.09 + .062 * c));
      const x = X(.523 + a * .105) + size * 21 * Math.sin(t * 1.27 + d * tau);
      const y = Y(.828 - .77 * phase);
      const dust = weather(area, x, y) * Math.sin(Math.PI * phase);
      glow(ctx, x, y, size * (5 + 8 * c), '#ffdf8b', dust * .86);
      sparkle(ctx, x, y, size * 2.6, size * 3.3, dust);
    }
  }
  function backdrop(draw) {
    return (area, t) => area.custom ? motes(area, t) : draw(area, t);
  }
  const scenes = {
    summer: backdrop(summer), sakura: backdrop(sakura), galaxy: backdrop(galaxy), festival: backdrop(festival),
    snow: backdrop(snow), maple: backdrop(maple), neon: backdrop(neon), film: backdrop(film)
  };
  // A few nearby particles cross the shoulder on the gust after the shutter.
  // These sit in front of the clothes and travel faster than the distant weather.
  function foreground(ctx,scene,age,art,low) {
    if (age < .4 || age > 2.15) return;
    for (let i=0;i<(low ? 4 : 11);i++) {
      const [a,b,c,d] = points[27+i];
      const p = (age-.4-.36*c)/(1.12+.26*a);
      if (p<=0 || p>=1) continue;
      const alpha = Math.sin(Math.PI*p);
      const x = 1200 + 203 + 658*p + 150*b;
      const y = 595+122*a - p*(95+220*d) + 46*Math.sin(tau*p+5*c);
      const r = 9 + 12*b;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(6*a+3.5*p);
      ctx.globalAlpha = .93*alpha;
      if (scene==='maple') {
        ctx.scale(r*.12*(.25+.75*Math.abs(Math.sin(p*6+b))),r*.12);
        ctx.fillStyle = leafTones[i%3][0];
        ctx.fill(leaf);
        ctx.strokeStyle = '#ffe4a9';
        ctx.lineWidth = .45;
        ctx.stroke(veins);
      } else if (scene==='sakura') {
        ctx.scale(r*(.36+Math.abs(Math.cos(p*6+c))),r);
        ctx.fillStyle = i%2 ? '#fff0f3' : '#ffa9c7';
        ctx.fill(petalShape);
        ctx.lineWidth = .07;
        ctx.strokeStyle = '#ff77a9';
        ctx.stroke(petalShape);
      } else if (scene==='snow') {
        ctx.scale(r,r);
        ctx.lineWidth = .16;
        ctx.strokeStyle = '#fff';
        ctx.stroke(crystal);
      } else {
        const tint = i%2 ? art.light : art.reflection;
        if (!low) glow(ctx,0,0,r*2,tint,.67*alpha);
        sparkle(ctx,0,0,r*.76,r,alpha,i%2 ? '#fff' : tint);
      }
      ctx.restore();
    }
  }
  let current;
  function attach(canvas, scene, low, custom, still) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let area, time = 0, next = 0, last = null, raf = 0, inView = false, closed = false;
    let needsPaint = false;
    const hero = canvas.parentElement;
    const copyElement = hero.querySelector('.hero-copy');
    const portrait = !custom && window.heroPortrait?.[scene];
    const stage = portrait ? window.createStage?.(scene) : null;
    // Only power saving and scenery without a character use a fixed timer.
    const interval = low ? 100 : portrait ? 0 : 1000 / 24;
    let touch, shutter = -10, take = -1;
    if (portrait && !still) {
      touch = document.createElement('button');
      touch.type = 'button';
      touch.className = 'hero-touch';
      touch.setAttribute('aria-label', '让摄影师举起相机拍照');
      touch.addEventListener('click', () => {
        if (time - shutter >= photoTiming.duration) {
          shutter = time;
          take++;
          // Start at the exact pose that was tapped, even after a delayed frame.
          last = null;
        }
      });
      hero.append(touch);
    }
    function resize() {
      const {width: w, height: h, left, top} = canvas.getBoundingClientRect();
      if (!w || !h) return;
      // Cap the backing store for tablets even when devicePixelRatio is very high.
      const ratio = Math.min(window.devicePixelRatio || 1, low ? 1 : 2, Math.sqrt((low?320000:960000) / (w * h)));
      // Reassigning either dimension clears the current frame, even if only
      // a font or toolbar resized. Keep the frame intact in that case.
      const width = Math.round(w * ratio), height = Math.round(h * ratio);
      const changed = canvas.width !== width || canvas.height !== height;
      if (changed) {
        canvas.width = width;
        canvas.height = height;
        needsPaint = true;
      }
      ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      const copy = copyElement?.getBoundingClientRect();
      // The art is the last CSS background layer, after the mobile contrast gradient.
      // Recompute its cover crop on rotation, including the three 2170×725 paintings.
      const css = getComputedStyle(hero);
      const anchor = value => parseFloat(value.split(',').pop()) / 100;
      const aspect = ['neon','film','maple'].includes(scene) ? 2170 / 725 : 3;
      const imageW = Math.max(w, h * aspect), imageH = imageW / aspect;
      const dx = (w - imageW) * anchor(css.backgroundPositionX);
      const dy = (h - imageH) * anchor(css.backgroundPositionY);
      const X = u => dx + u * imageW, Y = v => dy + v * imageH;
      const sx = imageW / 2172, sy = imageH / 724;
      // Position the character independently of the background's cover crop.
      // The arms need vertical space even on ultra-wide tablet layouts.
      const center = w * (w<531 ? .763 : .728);
      const actorFrame = stage?.frame(h/sy,-dy/sy,(center-dx)/sx-1200);
      const [cx,cy] = portrait?.face || [1596,242];
      const [k,,,,ox,oy] = actorFrame || [1,0,0,1,0,0];
      const faceX = dx + (1200+ox+(cx-1200)*k)*sx, faceY = dy + (oy+cy*k)*sy;
      const [lensX,lensY] = portrait?.lens || [185,475];
      const cameraX = dx + (1200+ox+lensX*k)*sx, cameraY = dy + (oy+lensY*k)*sy;
      if (touch) {
        const x = Math.ceil(Math.max(0, dx + 1220 * sx, copy ? copy.right - left + 4 : 0));
        const y = Math.ceil(Math.max(0, dy + 8 * sy));
        const right = Math.floor(Math.min(w, dx + 1900 * sx));
        const bottom = Math.floor(Math.min(h, dy + 658 * sy));
        touch.hidden = right <= x || bottom <= y;
        Object.assign(touch.style, {left:x+'px', top:y+'px', width:(right-x)+'px', height:(bottom-y)+'px'});
      }
      const fade = (x, y) => {
        const face = custom ? 2 : ((x - faceX) / (185 * sx)) ** 2 + ((y - faceY) / (205 * sy)) ** 2;
        const gap = copy ? Math.max(copy.left - left - x, x - (copy.right - left),
          copy.top - top - y, y - (copy.bottom - top)) : 100;
        const camera = custom ? 2 : ((x-cameraX) / (145*sx)) ** 2 + ((y-cameraY) / (106*sy)) ** 2;
        return (.1 + .9 * clamp(gap / 22)) * clamp((face - .52) * 1.65) * clamp((camera - .43) * 1.6);
      };
      area = {ctx, w, h, X, Y, fade, low, custom, dx, dy, sx, sy, actorFrame,
        size: Math.min(1.5, Math.max(.84, h / 325))};
    }
    function paint() {
      needsPaint = false;
      const age = time - shutter;
      const pose = stage && stage.prepare(time, age, area.actorFrame, take);
      ctx.clearRect(0, 0, area.w, area.h);
      if (pose) {
        ctx.save();
        ctx.translate(area.dx + 1200*area.sx, area.dy);
        ctx.scale(area.sx, area.sy);
        stage.background(ctx);
        if (still) stage.actor(ctx,pose,low);
        ctx.restore();
      }
      if (still) return;
      ctx.save();
      scenes[scene](area, time);
      ctx.restore();
      if (portrait) {
        const wind = age < photoTiming.duration ? Math.sin(Math.PI * age / photoTiming.duration) ** 2 : 0;
        ctx.save();
        ctx.translate(area.dx, area.dy);
        ctx.scale(area.sx, area.sy);
        if (pose) {
          ctx.save();
          ctx.translate(1200,0);
          stage.actor(ctx,pose,low);
          ctx.restore();
        }
        portrait.draw(ctx, time, age, low, pose);
        window.drawBreeze?.(ctx, scene, time, wind, low, pose);
        foreground(ctx,scene,age-photoTiming.click+.4,portrait,low);
        ctx.restore();
      }
    }
    function tick(now) {
      const dt = last === null ? 0 : Math.max(0, now - last);
      // Follow every display frame during the shot. At rest, skip only very
      // short intervals, giving a uniform stride of 1 at 60 Hz and 2 at 90/120.
      const due = interval ? now + .5 >= next :
        last === null || time - shutter < photoTiming.duration || dt >= 13.5;
      if (due) {
        // A stalled renderer must not jump over a pose to catch up.
        time += Math.min(interval ? interval * 1.5 : 1000 / 30, dt) / 1000;
        if (interval) next = (now - next < interval / 2 ? next : now) + interval;
        last = now;
        paint();
      }
      raf = requestAnimationFrame(tick);
    }
    function pause() {
      cancelAnimationFrame(raf);
      raf = next = 0;
      last = null;
    }
    function resume() {
      if (closed) return;
      if (!canvas.isConnected) return sync();
      if (!area || !inView || document.hidden || document.querySelector('dialog[open]')) return pause();
      if (still) {
        if (needsPaint) paint();
        return;
      }
      // Restore the same pose immediately when a resized cover comes back into view.
      if (needsPaint && time > 0) paint();
      if (!raf) raf = requestAnimationFrame(tick);
    }
    if (still) stage.whenLoaded(() => { needsPaint=true; resume(); });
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
    if (copyElement) sizeObserver.observe(copyElement);
    sizeObserver.observe(canvas);
    dialogs.observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:['open']});
    document.addEventListener('visibilitychange', resume);
    return {canvas, scene, low, custom, still, stop() {
      closed = true;
      pause();
      viewport?.disconnect();
      sizeObserver.disconnect();
      dialogs.disconnect();
      document.removeEventListener('visibilitychange', resume);
      stage?.release();
      touch?.remove();
      canvas.width = canvas.height = 0;
    }};
  }

  function sync() {
    const {scene, motion, power} = document.documentElement.dataset;
    const canvas = document.querySelector('.hero canvas.theme-effects');
    const low = power === 'low';
    const custom = !!canvas?.closest('.custom-hero');
    const still = motion !== 'on';
    if (current && canvas === current.canvas && scene === current.scene && current.still === still
      && current.low === low && current.custom === custom) return;
    current?.stop();
    const show = !still || (!custom && window.createStage && window.heroPortrait?.[scene]);
    current = canvas && show && scenes[scene] ? attach(canvas, scene, low, custom, still) : null;
  }
  window.themeEffects = {sync};
})();

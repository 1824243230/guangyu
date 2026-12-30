// Offline sRGB grading. No DOM or canvas dependency, so previews and exports use the same code.
(() => {
  'use strict';

  const clamp = x => Math.min(1, Math.max(0, x));
  const signed = value => Number.isFinite(value) ? Math.max(-1, Math.min(1, value / 100)) : 0;
  const smooth = t => t * t * (3 - 2 * t);
  const channelCurves = ['redCurve','greenCurve','blueCurve'];
  const linearCurve = points => !points || [0,25,50,75,100].every((v,i) => points[i] === v);

  // A shape-preserving cubic through the five evenly spaced tone controls. Each
  // segment stays between its endpoints, even when a user reverses the slope.
  function curve(points) {
    const y = Array.from({length:5}, (_, i) =>
      Number.isFinite(points?.[i]) ? clamp(points[i] / 100) : i / 4);
    const d = y.slice(1).map((n, i) => n - y[i]);
    const end = (a, b) => Math.sign(a) * Math.min(3 * Math.abs(a),
      Math.max(0, Math.sign(a) * (3 * a - b) / 2));
    const slope = [end(d[0], d[1])];
    for (let i = 1; i < 4; i++) {
      const a = d[i - 1], b = d[i];
      slope.push(a * b > 0 ? 2 * a * b / (a + b) : 0);
    }
    slope.push(end(d[3], d[2]));
    const table = new Uint8ClampedArray(256);
    for (let n = 0; n < 256; n++) {
      const x = n * 4 / 255, i = Math.min(3, Math.floor(x)), t = x - i;
      table[n] = 255 * (y[i] + smooth(t) * d[i] +
        t * (1 - t) * ((1 - t) * slope[i] - t * slope[i + 1]));
    }
    return table;
  }

  // White balance and EV gain belong in linear light. Normalize white balance
  // separately so the exposure control stays independent of the cast.
  function channels(settings) {
    const temp = signed(settings.temperature), tint = signed(settings.tint);
    const ev = Number.isFinite(settings.exposure) ? Math.max(-2, Math.min(2, settings.exposure / 10)) : 0;
    const red = 2 ** (.65 * temp + .29 * tint), green = 2 ** (-.38 * tint);
    const blue = 2 ** (-.82 * temp + .29 * tint);
    const gain = 2 ** ev / (.2126 * red + .7152 * green + .0722 * blue);
    const master = curve(settings.curve);
    return [red, green, blue].map((channel,index) => {
      const points = settings[channelCurves[index]];
      const component = linearCurve(points) ? null : curve(points);
      const tone = component ? master.map(v => component[v]) : master;
      const table = new Float32Array(256);
      for (let i = 0; i <= 255; i++) {
        const v = i / 255;
        const linear = channel * gain * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
        const x = 255 * clamp(linear <= .0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - .055);
        const k = Math.min(254, Math.floor(x));
        table[i] = tone[k] + (x - k) * (tone[k + 1] - tone[k]);
      }
      return table;
    });
  }

  const hues = [0, 30, 60, 120, 180, 240, 270, 300, 360];
  function hueChannel(h, l, chroma) {
    const k = (h / 30) % 12;
    return l - chroma * Math.max(-1, Math.min(1, k - 3, 9 - k));
  }

  function adjustHsl(r, g, b, bands) {
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), delta = hi - lo;
    if (!delta) return [r, g, b];
    const angle = hi === r ? (g - b) / delta : hi === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
    let h = (angle * 60 + 360) % 360, l = (hi + lo) / 2;
    let s = delta / (1 - Math.abs(2 * l - 1));

    // Cosplay fabric and skin often cross the red/orange boundary. Interpolate
    // neighbors on the hue circle, tapering lightness changes near neutral gray.
    let i = 0;
    while (h > hues[i + 1]) i++;
    const t = smooth((h - hues[i]) / (hues[i + 1] - hues[i]));
    const left = bands[i], right = bands[(i + 1) % 8];
    const saturation = left.s + (right.s - left.s) * t;
    h = (h + 360 + 30 * (left.h + (right.h - left.h) * t)) % 360;
    l += (left.l + (right.l - left.l) * t) * Math.min(l, 1 - l) * .85 * smooth(clamp(s * 3));
    s *= saturation < 0 ? 1 + saturation : 1 + saturation * (1 - s);
    const chroma = s * Math.min(l, 1 - l);
    return [hueChannel(h, l, chroma), hueChannel(h + 240, l, chroma), hueChannel(h + 120, l, chroma)];
  }

  // Apply the requested luma and chroma together. Compress chroma uniformly
  // only where a hue would cross the gamut boundary, avoiding channel clipping.
  const luma = (r,g,b) => .2126*r + .7152*g + .0722*b;
  function relight(r,g,b,level,gain = 1) {
    const y = luma(r,g,b);
    const down = y-Math.min(r,g,b), up = Math.max(r,g,b)-y;
    if (down*gain > level) gain = level/down;
    if (up*gain > 1-level) gain = (1-level)/up;
    return [clamp(level+gain*(r-y)),clamp(level+gain*(g-y)),clamp(level+gain*(b-y))];
  }

  // A monotone contrast pivot, two soft quarter-tone bells and two endpoint
  // adjustments. Composing the maps keeps their slopes positive even at ±100.
  function quarterTone(y,amount) {
    const x = Math.min(1,y/.56);
    return y + 1.92*amount*(x*(1-x))**2;
  }
  function endpoint(y,amount) {
    const weight = smooth(clamp(1-y/.36));
    return y + amount*weight*(amount>0 ? .12 : .95*y);
  }
  function levels(r,g,b,s) {
    const pivot = 2*luma(r,g,b)-1;
    let y = .5 + .5*pivot/(1-.48*s.contrast*(1-Math.abs(pivot)));
    if (s.shadowLift) y = quarterTone(y,s.shadowLift);
    if (s.highlights) y = 1-quarterTone(1-y,-s.highlights);
    if (s.blacks) y = endpoint(y,s.blacks);
    if (s.whites) y = 1-endpoint(1-y,-s.whites);
    return relight(r,g,b,clamp(y));
  }

  // Select a warm hue range across light and dark complexions,
  // fading out near neutrals, highly saturated costumes and the edges of the band.
  function complexion(r,g,b) {
    if (r<=g || r<=b) return 0;
    const low = Math.min(g,b), delta = r-low;
    const distance = Math.abs(60*(g-b)/delta-21);
    const s = delta/(1-Math.abs(r+low-1));
    return smooth(clamp((38-distance)/20))*smooth(clamp(12.5*(delta-.04)))*smooth(clamp((1-s)*5));
  }
  function skin(r,g,b,weight,s) {
    const low = Math.min(g,b), delta = r-low;
    const h = (60*(g-b)/delta + 360 + 18*weight*s.skinHue)%360;
    const l = (r+low)*.5, y = luma(r,g,b);
    const amount = weight*s.skinSaturation;
    const chroma = delta*.5*(1+amount*(amount<0 ? 1 : 1-delta/(1-Math.abs(2*l-1))));
    return relight(hueChannel(h,l,chroma),hueChannel(h+240,l,chroma),hueChannel(h+120,l,chroma),
      y+.48*weight*s.skinLight*y*(1-y));
  }

  // Casts are zero-luma vectors. Blend them with smooth, overlapping weights
  // and roll off near pure black and white to keep specular highlights clean.
  function cast(hue,amount) {
    const h = Number.isFinite(hue) ? Math.max(0,Math.min(360,hue)) : 0;
    const rgb = [h,h+240,h+120].map(angle => hueChannel(angle,.5,.5));
    const y = luma(...rgb);
    return rgb.map(v => .36*Math.max(0,signed(amount))*(v-y));
  }
  function splitTone(r,g,b,s) {
    const y = luma(r,g,b);
    const v = y + .96*s.gradeBalance*y*(1-y);
    const shade = smooth(clamp((.5-v)/.36)), light = smooth(clamp((v-.5)/.36));
    const mid = 1-shade-light, strength = smooth(clamp(Math.min(y,1-y)*7));
    const shift = i => strength*(shade*s.shade[i]+mid*s.mid[i]+light*s.light[i]);
    return relight(r+shift(0),g+shift(1),b+shift(2),y);
  }

  // Shape the four looks in display space, with split tones and restrained
  // saturation for warm colors. These profiles are baked into a 33³ RGB LUT.
  function look(r, g, b, name) {
    const y = .2126 * r + .7152 * g + .0722 * b;
    const mid = 4 * y * (1 - y), scurve = mid * (y - .5);
    const warm = smooth(clamp((r - b) * 3)) * smooth(clamp((r - g) * 6));
    const shade = (1 - y) ** 2, light = y * y;
    let level, sat, dr, dg, db;
    switch (name) {
      case 'sakura':
        level = .052 + .94 * y + .045 * mid;
        sat = .84 + .10 * warm;
        dr = .055 * mid;
        dg = -.025 * mid;
        db = .03 * shade + .025 * mid;
        break;
      case 'cyan':
        level = .008 + .98 * y + .13 * scurve;
        sat = 1.12 - .12 * warm;
        dr = -.054 * mid * (1 - warm) + .038 * light;
        dg = .052 * shade + .015 * mid;
        db = .078 * shade - .042 * light + .015 * mid;
        break;
      case 'film':
        level = .065 + .886 * y + .13 * scurve;
        sat = .90 + .06 * warm;
        dr = .066 * mid + .042 * light;
        dg = .018 * mid;
        db = .024 * shade - .066 * mid - .046 * light;
        break;
      case 'night':
        level = .006 + .98 * y + .23 * scurve;
        sat = 1.22 - .23 * warm;
        dr = .022 * shade + .065 * light + .028 * mid;
        dg = -.025 * mid;
        db = .094 * shade + .091 * mid * (1 - warm) + .13 * Math.max(0, g - r);
        break;
    }
    return [clamp(level + sat * (r - y) + dr), clamp(level + sat * (g - y) + dg),
      clamp(level + sat * (b - y) + db)];
  }

  const steps = 32, row = steps + 1;
  const dx = 3, dy = dx * row, dz = dy * row;
  let lastKey, lastCube;
  function cube(settings) {
    const mix = ['sakura', 'cyan', 'film', 'night'].includes(settings.lut)
      ? clamp(Number.isFinite(settings.mix) ? settings.mix / 100 : 1) : 0;
    const bands = hues.slice(0, 8).map((_, i) => {
      const band = settings.hsl?.[i];
      return {h:signed(band?.h), s:signed(band?.s), l:signed(band?.l)};
    });
    const adjust = bands.some(v => v.h || v.s || v.l);
    // Compile all new adjustments into the same cube. A full-resolution
    // export still costs just one interpolation per pixel, regardless of stack.
    const s = {
      contrast:signed(settings.contrast),shadowLift:signed(settings.shadowLift),
      highlights:signed(settings.highlights),blacks:signed(settings.blacks),whites:signed(settings.whites),
      saturation:signed(settings.saturation),vibrance:signed(settings.vibrance),
      skinLight:signed(settings.skinLight),skinHue:signed(settings.skinHue),
      skinSaturation:signed(settings.skinSaturation),skinProtect:Math.max(0,signed(settings.skinProtect)),
      gradeBalance:signed(settings.gradeBalance),shade:cast(settings.shadeHue,settings.shadeSat),
      mid:cast(settings.midHue,settings.midSat),light:cast(settings.lightHue,settings.lightSat)
    };
    const tone = s.contrast || s.shadowLift || s.highlights || s.blacks || s.whites;
    const portrait = s.skinLight || s.skinHue || s.skinSaturation;
    const grading = s.shade.some(Boolean) || s.mid.some(Boolean) || s.light.some(Boolean);
    const creative = mix || adjust || s.saturation || s.vibrance || grading;
    if (!tone && !portrait && !creative) return null;
    const protect = creative && s.skinProtect;
    const key = JSON.stringify([mix && settings.lut, mix, bands, s]);
    if (lastKey === key) return lastCube;

    const table = lastCube || new Float32Array(dz * row);
    let p = 0;
    for (let z = 0; z <= steps; z++) {
      for (let y = 0; y <= steps; y++) {
        for (let x = 0; x <= steps; x++) {
          let r = x / steps, g = y / steps, b = z / steps;
          if (tone) [r,g,b] = levels(r,g,b,s);
          const weight = (portrait || protect || s.vibrance) ? complexion(r,g,b) : 0;
          if (portrait && weight) [r,g,b] = skin(r,g,b,weight,s);
          const baseRed = r, baseGreen = g, baseBlue = b;
          if (adjust) [r, g, b] = adjustHsl(r, g, b, bands);
          if (mix) {
            const graded = look(r, g, b, settings.lut);
            r += mix * (graded[0] - r);
            g += mix * (graded[1] - g);
            b += mix * (graded[2] - b);
          }
          if (s.saturation || s.vibrance) {
            const hi = Math.max(r,g,b), lo = Math.min(r,g,b);
            const sat = hi===lo ? 0 : (hi-lo)/(1-Math.abs(hi+lo-1));
            const boost = s.vibrance*(1-sat)**2*(1-.85*weight);
            [r,g,b] = relight(r,g,b,luma(r,g,b),(1+s.saturation)*(1+boost));
          }
          if (grading) [r,g,b] = splitTone(r,g,b,s);
          if (protect && weight) {
            const keep = s.skinProtect*weight;
            r += keep*(baseRed-r);
            g += keep*(baseGreen-g);
            b += keep*(baseBlue-b);
          }
          table[p++] = 255 * r;
          table[p++] = 255 * g;
          table[p++] = 255 * b;
        }
      }
    }
    lastKey = key;
    lastCube = table;
    return table;
  }

  function apply(image, settings = {}) {
    const pixels = image.data;
    const lut = cube(settings);
    if (!lut && !settings.temperature && !settings.tint && !settings.exposure &&
        linearCurve(settings.curve) && channelCurves.every(key=>linearCurve(settings[key]))) return image;
    const [red, green, blue] = channels(settings);
    if (!lut) {
      for (let i = 0; i < pixels.length; i += 4) {
        pixels[i] = red[pixels[i]];
        pixels[i + 1] = green[pixels[i + 1]];
        pixels[i + 2] = blue[pixels[i + 2]];
      }
      return image;
    }

    // Tetrahedral interpolation uses four corner reads and keeps grays on the
    // neutral axis. Sort the fractional coordinates to choose the tetrahedron.
    for (let i = 0; i < pixels.length; i += 4) {
      let r = red[pixels[i]] * steps / 255, g = green[pixels[i + 1]] * steps / 255;
      let b = blue[pixels[i + 2]] * steps / 255;
      const x = Math.min(steps - 1, r | 0), y = Math.min(steps - 1, g | 0), z = Math.min(steps - 1, b | 0);
      r -= x;
      g -= y;
      b -= z;
      let first = dx, next = dy, last = dz;
      if (g > r) { const t = r; r = g; g = t; first = dy; next = dx; }
      if (b > g) { const t = g; g = b; b = t; last = next; next = dz; }
      if (g > r) { const t = r; r = g; g = t; next = first; first = dz; }
      const p = x * dx + y * dy + z * dz, q = p + first, u = q + next, v = u + last;
      for (let c = 0; c < 3; c++) {
        pixels[i + c] = (1 - r) * lut[p + c] + (r - g) * lut[q + c] +
          (g - b) * lut[u + c] + b * lut[v + c];
      }
    }
    return image;
  }

  globalThis.GYColor = {apply, curve};
})();

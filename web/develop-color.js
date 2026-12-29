// Offline sRGB grading. No DOM or canvas dependency, so previews and exports use the same code.
(() => {
  'use strict';

  const clamp = x => Math.min(1, Math.max(0, x));
  const signed = value => Number.isFinite(value) ? Math.max(-1, Math.min(1, value / 100)) : 0;
  const smooth = t => t * t * (3 - 2 * t);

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
    const tone = curve(settings.curve);
    return [red, green, blue].map(channel => {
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
    if (!mix && !adjust) return null;
    const key = JSON.stringify([mix && settings.lut, mix, bands]);
    if (lastKey === key) return lastCube;

    const table = lastCube || new Float32Array(dz * row);
    let p = 0;
    for (let z = 0; z <= steps; z++) {
      for (let y = 0; y <= steps; y++) {
        for (let x = 0; x <= steps; x++) {
          let r = x / steps, g = y / steps, b = z / steps;
          if (adjust) [r, g, b] = adjustHsl(r, g, b, bands);
          if (mix) {
            const graded = look(r, g, b, settings.lut);
            r += mix * (graded[0] - r);
            g += mix * (graded[1] - g);
            b += mix * (graded[2] - b);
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
        (!settings.curve || [0,25,50,75,100].every((v, i) => settings.curve[i] === v))) return image;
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

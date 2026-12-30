(() => {
  'use strict';

  // The editor passes unpremultiplied RGBA. Coordinates and optical sizes are relative
  // to the image, so the worker can render the same recipe at different resolutions.
  const unit = n => Math.min(1, Math.max(0, n));
  const pct = (n, fallback = 0) => unit((Number.isFinite(n) ? n : fallback) / 100);
  const smooth = x => x * x * (3 - 2 * x);
  const radians = degrees => degrees * Math.PI / 180;
  // Include saturated stage lights as well as neutral highlights.
  const light = (r, g, b) => (r * 2 + g * 5 + b + Math.max(r, g, b) * 4) / 12;

  // Running box sums, with fractional end taps to keep the radius slider continuous.
  // Transpose the result so the same pass works in both directions.
  function box(src, dest, w, h, radius) {
    const r = Math.floor(radius), part = radius - r, scale = 1 / (2 * radius + 1);
    for (let y = 0; y < h; y++) {
      for (let c = 0; c < 4; c++) {
        const row = y * w * 4 + c;
        let sum = src[row] * (r + 1);
        for (let k = 1; k <= r; k++) sum += src[row + 4 * Math.min(w - 1, k)];
        for (let x = 0; x < w; x++) {
          const head = src[row + 4 * Math.min(w - 1, x + r + 1)];
          const tail = src[row + 4 * Math.max(0, x - r - 1)];
          dest[(x * h + y) * 4 + c] = (sum + part * (head + tail)) * scale;
          sum += head - src[row + 4 * Math.max(0, x - r)];
        }
      }
    }
  }

  function diffuse({data, width, height}, s, black) {
    // Limit the diffusion buffers independently of the export size. Keep the base
    // image full resolution and only upsample the low frequencies. Alpha weighting
    // stops invisible RGB from appearing in the halo of a cut-out.
    const step = Math.ceil(Math.max(width, height) / (black ? 512 : 768));
    const w = Math.ceil(width / step), h = Math.ceil(height / step);
    const blurred = new Float32Array(w * h * 4);
    const scratch = new Float32Array(blurred.length);
    const cutoff = Math.min(254, pct(s.threshold, 72) * 255);
    const knee = 1 / Math.min(32, 255 - cutoff);
    for (let y = 0; y < height; y++) {
      const row = Math.floor(y / step) * w;
      for (let x = 0, p = y * width * 4; x < width; x++, p += 4) {
        const i = (row + Math.floor(x / step)) * 4;
        const r = data[p], g = data[p + 1], b = data[p + 2];
        let weight = data[p + 3] / 255;
        blurred[i + 3] += weight;
        if (black) weight *= smooth(unit((light(r, g, b) - cutoff) * knee));
        blurred[i] += r * weight;
        blurred[i + 1] += g * weight;
        blurred[i + 2] += b * weight;
      }
    }
    const glow = pct(s.glow), keep = pct(s.shadows, 68);
    const soft = pct(s.soft), haze = pct(s.haze), protect = pct(s.protect, 70);
    const side = Math.max(w, h);
    function blur(radius) {
      for (let i = 0; i < 2; i++) {
        box(blurred, scratch, w, h, radius);
        box(scratch, blurred, h, w, radius);
      }
    }
    if (black) {
      // A tight bloom near each light with a wider, fainter scatter around it.
      const radius = side * (.005 + .044 * pct(s.radius, 36));
      blur(Math.max(.45, radius * .32));
      const near = blurred.slice();
      blur(radius);
      for (let i = 0; i < blurred.length; i++) blurred[i] = .62 * near[i] + .38 * blurred[i];
    } else {
      blur(Math.max(.6, side * (.003 + .009 * soft)));
    }
    for (let y = 0; y < height; y++) {
      const v = Math.max(0, (y + .5) / step - .5);
      const top = Math.floor(v), fy = v - top;
      const bottom = Math.min(h - 1, top + 1);
      for (let x = 0, p = y * width * 4; x < width; x++, p += 4) {
        if (!data[p + 3]) continue;
        const u = Math.max(0, (x + .5) / step - .5);
        const left = Math.floor(u), fx = u - left;
        const tl = (top * w + left) * 4, bl = (bottom * w + left) * 4;
        const right = left + 1 < w ? 4 : 0;
        const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
        const sum = blurred[tl + 3] * a + blurred[tl + right + 3] * b
          + blurred[bl + 3] * c + blurred[bl + right + 3] * d;
        if (sum <= 0) continue;
        const red = (blurred[tl] * a + blurred[tl + right] * b + blurred[bl] * c + blurred[bl + right] * d) / sum;
        const green = (blurred[tl + 1] * a + blurred[tl + right + 1] * b
          + blurred[bl + 1] * c + blurred[bl + right + 1] * d) / sum;
        const blue = (blurred[tl + 2] * a + blurred[tl + right + 2] * b
          + blurred[bl + 2] * c + blurred[bl + right + 2] * d) / sum;
        const r = data[p], g = data[p + 1], blue0 = data[p + 2];
        if (black) {
          const dark = 1 - Math.min(1, (r + g * 2 + blue0) / 560);
          const gain = glow * (1 - keep * dark * dark);
          data[p] = r + gain * (255 - r) * red / (85 + red);
          data[p + 1] = g + gain * (255 - g) * green / (85 + green);
          data[p + 2] = blue0 + gain * (255 - blue0) * blue / (85 + blue);
        } else {
          // A high-pass mask preserves details such as eyelashes, hair and jewellery.
          const edge = Math.max(Math.abs(red - r), Math.abs(green - g), Math.abs(blue - blue0));
          // Bound the amount that crosses an edge without reversing the
          // gradient beside it, which can leave a line around a silhouette.
          const mask = protect * edge / (edge + 8);
          const amount = .86 * soft * (1 - mask);
          const veil = haze * (.13 + .23 * (red + green + blue) / 765) * (1 - .2 * mask);
          const base = (1 - veil) * (1 - amount), mix = (1 - veil) * amount;
          data[p] = r * base + red * mix + 255 * veil;
          data[p + 1] = g * base + green * mix + 255 * veil;
          data[p + 2] = blue0 * base + blue * mix + 255 * veil;
        }
      }
    }
  }

  function highlights({data, width, height}, s, bubble = false) {
    const side = Math.max(width, height);
    const sample = (x, y) => (Math.round(y) * width + Math.round(x)) * 4;
    const luma = p => light(data[p],data[p+1],data[p+2]) * data[p+3] / 255;
    function spot(x, y, power, p = sample(x, y)) {
      if (bubble) {
        const gain = data[p+3] / (255 * 255);
        return {x, y, power, red:data[p]*gain, green:data[p+1]*gain, blue:data[p+2]*gain};
      }
      const peak = Math.max(data[p], data[p + 1], data[p + 2]);
      const tint = c => peak < 16 ? 1 : .45 + .55 * data[p + c] / peak;
      return {x, y, power, red: tint(0), green: tint(1), blue: tint(2)};
    }
    if (Array.isArray(s.points) && s.points.length) {
      return s.points.slice(0, 32).filter(p => Number.isFinite(p?.x) && Number.isFinite(p?.y))
        .filter(p => !bubble || data[sample(unit(p.x) * (width - 1), unit(p.y) * (height - 1)) + 3])
        .map(p => spot(unit(p.x) * (width - 1), unit(p.y) * (height - 1), 1));
    }
    // One candidate per cell. Reject broad white areas (sky, clothing) by testing
    // the local contrast in a ring, then suppress neighbours of each stronger peak.
    const threshold = pct(s.bright, 86) * 255;
    const grid = Math.max(3, Math.ceil(side / 32));
    const candidates = [];
    for (let y = 0; y < height; y += grid) {
      for (let x = 0; x < width; x += grid) {
        let px, py, peak = -1;
        for (let j = y; j < Math.min(y + grid, height); j++) {
          for (let i = x, p = sample(x, j); i < Math.min(x + grid, width); i++, p += 4) {
            if (Math.max(data[p], data[p + 1], data[p + 2]) < threshold) continue;
            const value = luma(p);
            if (value > peak) { peak = value; px = i; py = j; }
          }
        }
        if (peak < 0) continue;
        // A stage LED can clip just one channel. Use the channel peak to
        // qualify the source, but keep scene luminance for its surroundings:
        // a red lantern still needs to stand out from its own red glow.
        const brightest = sample(px,py);
        const channel = Math.max(data[brightest],data[brightest+1],data[brightest+2]) * data[brightest+3] / 255;
        const signal = bubble ? Math.max(peak, .8 * channel) : peak;
        if (signal < threshold) continue;
        // A bubble should favour a luminous patch over a sharp glint on an
        // eyelash or jewellery. Measure its core and find its light centroid
        // before comparing with a wider annulus. Stars still use pin lights.
        let core = 0, color;
        if (bubble) {
          color = brightest;
          let weight = 0, sx = 0, sy = 0, samples = 0;
          const step = Math.max(1, grid / 7);
          for (let j = -9; j <= 9; j++) {
            for (let i = -9; i <= 9; i++) {
              if (i*i+j*j > 81) continue;
              const a = Math.round(px+i*step), b = Math.round(py+j*step);
              if (a < 0 || a >= width || b < 0 || b >= height) continue;
              const value = luma(sample(a,b));
              const w = Math.max(0, value - peak * .72);
              weight += w; sx += w*a; sy += w*b;
              if (i*i+j*j <= 16) { core += value; samples++; }
            }
          }
          if (!weight) continue;
          core /= samples * 255;
          px = Math.round(sx / weight);
          py = Math.round(sy / weight);
          // The center of two adjacent bulbs can be an unlit gap. Keep the
          // luminous peak as the color sample in that case.
          const center = sample(px,py);
          if (luma(center) >= peak * .72) color = center;
        }
        let sum = 0, count = 0, similar = 0;
        const radius = grid * (bubble ? 1.65 : .6);
        for (let k = 0; k < 12; k++) {
          const theta = k * Math.PI / 6;
          const a = Math.round(px + Math.cos(theta) * radius);
          const b = Math.round(py + Math.sin(theta) * radius);
          if (a < 0 || a >= width || b < 0 || b >= height) continue;
          const surrounding = luma(sample(a, b));
          if (surrounding >= peak - 10) similar++;
          sum += surrounding;
          count++;
        }
        if (!count || similar > .4 * count) continue;
        const contrast = peak - sum / count;
        if (contrast <= 18) continue;
        const power = (signal / 255) * (.36 + .64 * unit((signal - sum / count) / 175));
        const source = spot(px, py, power, color);
        if (bubble) {
          source.power *= .26 + .74 * core * core;
          if (source.power < .19) continue;
        }
        candidates.push(source);
      }
    }
    candidates.sort((a, b) => b.power - a.power);
    const selected = [];
    const separation = grid * (bubble ? 3.32 : 2.15);
    for (const candidate of candidates) {
      if (bubble && selected.length && candidate.power < selected[0].power * .61) break;
      if (selected.some(p => Math.hypot(p.x - candidate.x, p.y - candidate.y) < separation)) continue;
      selected.push(candidate);
      if (selected.length === 12) break;
    }
    return selected;
  }

  // Radial point spread function for over-corrected spherical aberration:
  // a weak interior, a thin bright annulus, and a smooth roll-off at its lip.
  function spread(d, rim) {
    const disc = smooth(unit((1 - d) / .12));
    const edge = smooth(unit(1 - Math.abs(d - .91) / (d < .91 ? .22 : .095)));
    return (.205 - .19 * rim + .06 * rim * d ** 4) * disc + .87 * rim * edge;
  }

  // Convolve the local scene in approximately linear light. A bounded tile
  // keeps the filter cost independent of the export resolution. Use the same
  // PSF for the background and the unresolved, much brighter point source.
  function defocusKernel(rim) {
    const radius = 12, extent = 18, stride = 2 * (extent + radius) + 1;
    const offsets = [], weights = [];
    for (let y = -radius; y <= radius; y++) {
      for (let x = -radius; x <= radius; x++) {
        const w = spread(Math.hypot(x,y) / radius, rim);
        if (!w) continue;
        offsets.push((y * stride + x) * 4);
        weights.push(w);
      }
    }
    return {radius, extent, stride, offsets, weights};
  }

  function defocusedTile({width, height, data}, spot, r, kernel) {
    const {radius, extent, stride, offsets, weights} = kernel;
    const step = r / radius;
    const source = new Float32Array(stride * stride * 4);
    const size = extent * 2 + 1;
    const tile = new Float32Array(size * size * 3);
    for (let y = 0; y < stride; y++) {
      const j = Math.round(spot.y + (y - extent - radius) * step);
      if (j < 0 || j >= height) continue;
      for (let x = 0; x < stride; x++) {
        const i = Math.round(spot.x + (x - extent - radius) * step);
        if (i < 0 || i >= width) continue;
        const p = (j * width + i) * 4, q = (y * stride + x) * 4;
        const alpha = data[p + 3] / 255;
        source[q] = data[p] ** 2 * alpha;
        source[q + 1] = data[p+1] ** 2 * alpha;
        source[q + 2] = data[p+2] ** 2 * alpha;
        source[q + 3] = alpha;
      }
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const base = ((y + radius) * stride + x + radius) * 4;
        let red = 0, green = 0, blue = 0, total = 0;
        for (let k = 0; k < offsets.length; k++) {
          const p = base + offsets[k], w = weights[k];
          red += source[p] * w;
          green += source[p+1] * w;
          blue += source[p+2] * w;
          total += source[p+3] * w;
        }
        if (!total) continue;
        const q = (y * size + x) * 3;
        tile[q] = red / total;
        tile[q+1] = green / total;
        tile[q+2] = blue / total;
      }
    }
    return {tile, size, step};
  }

  function bubbleBokeh(image, s, spots) {
    if (!spots.length) return;
    const {data, width, height} = image;
    const amount = pct(s.bubble), rim = pct(s.bubbleRim, 72);
    const radius = Math.max(2, Math.min(Math.min(width, height) * .2,
      Math.max(width, height) * (.012 + .09 * pct(s.bubbleSize, 48))));
    const kernel = defocusKernel(rim);
    // Freeze all source tiles before compositing. A stable order also avoids
    // differences due to rounding when the same lights are tapped in reverse.
    const sources = spots.slice().sort((a,b)=>a.y-b.y || a.x-b.x).map(spot => {
      const r = radius * (.72 + .28 * spot.power);
      const {x, y, red, green, blue} = spot;
      // The center of a bright lamp often clips to white. Recover some of its
      // tint from the unsaturated light around the core, in linear light.
      const patch = defocusedTile(image, spot, r, kernel);
      const center = (patch.tile.length - 3) / 2;
      const peak = Math.max(patch.tile[center],patch.tile[center+1],patch.tile[center+2]);
      const radiance = [red,green,blue].map((c,k)=>{
        const tint = 1 - .8 * (peak - patch.tile[center+k]) / (peak + 14400);
        return (255 * c) ** 2 * Math.sqrt(spot.power) * tint;
      });
      const outer = 1.38 * r;
      const left = Math.max(0, Math.ceil(x - outer)), right = Math.min(width - 1, Math.floor(x + outer));
      const top = Math.max(0, Math.ceil(y - outer)), bottom = Math.min(height - 1, Math.floor(y + outer));
      return {x,y,r,radiance,left,right,top,bottom,...patch};
    });
    // Accumulate defocus and emitted light separately, one scanline at a time.
    // Overlapping lights share a blurred background without erasing each other.
    const line = new Float32Array(width * 7);
    for (let j = 0; j < height; j++) {
      let start = width, end = -1;
      for (const source of sources) {
        if (j < source.top || j > source.bottom) continue;
        const {x,y,r,radiance,left,right,tile,size,step} = source;
        start = Math.min(start,left);
        end = Math.max(end,right);
        const dy = j - y, v = dy / step + kernel.extent;
        const row = Math.floor(v), fy = v - row;
        for (let i = left, p = (j * width + left) * 4; i <= right; i++, p += 4) {
          if (!data[p + 3]) continue;
          const d = Math.sqrt((i - x) ** 2 + dy * dy) / r;
          if (d >= 1.38) continue;
          const u = (i - x) / step + kernel.extent;
          const col = Math.floor(u), fx = u - col;
          const a = (row * size + col) * 3, b = a + size * 3;
          const blur = smooth(unit((1.38 - d) / .65));
          const energy = spread(d, rim), q = i * 7;
          line[q] += blur;
          for (let c = 0; c < 3; c++) {
            const background = (tile[a+c] * (1-fx) + tile[a+3+c] * fx) * (1-fy)
              + (tile[b+c] * (1-fx) + tile[b+3+c] * fx) * fy;
            line[q+1+c] += background * blur;
            line[q+4+c] += energy * radiance[c];
          }
        }
      }
      if (end < start) continue;
      for (let i=start, p=(j*width+start)*4; i<=end; i++, p+=4) {
        const q = i * 7, weight = line[q];
        if (!weight) continue;
        const blur = amount * Math.min(1,weight);
        for (let c=0;c<3;c++) {
          const base = data[p+c]*(1-blur) + Math.sqrt(line[q+1+c]/weight)*blur;
          data[p+c] = Math.sqrt(base*base + amount*line[q+4+c]);
        }
      }
      line.fill(0,start*7,(end+1)*7);
    }
  }

  function starburst({data, width, height}, s, spots) {
    const side = Math.max(width, height);
    const length = Math.max(2, side * (.012 + .16 * pct(s.length, 42)));
    const rays = [4, 6, 8, 10].includes(s.rays) ? s.rays : 6;
    const angle = radians(s.angle ?? 15);
    const sigma = Math.max(.55, side * .00094);
    for (const spot of spots) {
      const intensity = pct(s.stars) * spot.power;
      // Draw each opposing ray pair along its major axis, visiting only a narrow
      // strip. The smooth core and wide fringe taper towards the tip.
      for (let k = 0; k < rays / 2; k++) {
        const a = angle + k * 2 * Math.PI / rays;
        const dx = Math.cos(a), dy = Math.sin(a);
        const swap = Math.abs(dx) < Math.abs(dy);
        const u = swap ? dy : dx, v = swap ? dx : dy;
        const x0 = swap ? spot.y : spot.x, y0 = swap ? spot.x : spot.y;
        const extent = length * Math.abs(u) + sigma * 8;
        const x1 = Math.max(0, Math.ceil(x0 - extent));
        const x2 = Math.min((swap ? height : width) - 1, Math.floor(x0 + extent));
        for (let x = x1; x <= x2; x++) {
          const center = y0 + (x - x0) * v / u;
          const span = sigma * 8 / Math.abs(u);
          const y1 = Math.max(0, Math.ceil(center - span));
          const y2 = Math.min((swap ? width : height) - 1, Math.floor(center + span));
          for (let y = y1; y <= y2; y++) {
            const t = Math.abs((x - x0) * u + (y - y0) * v) / length;
            if (t >= 1) continue;
            const q = (y - center) * u / (sigma * (1.15 - .6 * t));
            const profile = .94 * Math.exp(-q * q * .5) + .15 * Math.exp(-q * q / 20);
            const gain = Math.min(1, intensity * profile * (1 - t) * (1 - t));
            const p = (swap ? x * width + y : y * width + x) * 4;
            if (!data[p + 3]) continue;
            data[p] += (255 - data[p]) * gain * spot.red;
            data[p + 1] += (255 - data[p + 1]) * gain * spot.green;
            data[p + 2] += (255 - data[p + 2]) * gain * spot.blue;
          }
        }
      }
    }
  }

  function prism({data, width, height}, s) {
    const side = Math.max(width, height);
    const cx = pct(s.x, 66) * (width - 1), cy = pct(s.y, 45) * (height - 1);
    const radius = Math.max(1, .85 * pct(s.size, 42) * Math.min(width, height));
    const strength = .85 * pct(s.prism);
    const distance = .19 * side * pct(s.distance, 35);
    const dispersion = .027 * side * pct(s.dispersion, 35);
    const angle = radians(s.direction ?? 20);
    const feather = Math.max(1, Math.min(.015 * side, radius * .25));
    // Sample each colour on its own shifted path. Walking against the displacement
    // lets the bilinear sampler read original pixels without a full-frame copy.
    for (let c = 0; c < 3; c++) {
      const shift = distance + (1 - c) * dispersion;
      if (!shift) continue;
      const dx = Math.round(-Math.cos(angle) * shift * 1e6) / 1e6;
      const dy = Math.round(-Math.sin(angle) * shift * 1e6) / 1e6;
      const sx = Math.floor(dx), sy = Math.floor(dy), fx = dx - sx, fy = dy - sy;
      const startX = Math.max(0, Math.ceil(cx - radius), -sx);
      const endX = Math.min(width - 1, Math.floor(cx + radius), width - 1 - Math.ceil(dx));
      const startY = Math.max(0, Math.ceil(cy - radius), -sy);
      const endY = Math.min(height - 1, Math.floor(cy + radius), height - 1 - Math.ceil(dy));
      const offset = (sy * width + sx) * 4, row = fy ? width * 4 : 0, col = fx ? 4 : 0;
      const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), e = (1 - fx) * fy, f = fx * fy;
      for (let j = startY; j <= endY; j++) {
        const y = dy < 0 ? endY - j + startY : j;
        const yy = ((y - cy) / radius) ** 2;
        for (let i = startX; i <= endX; i++) {
          const x = dx < 0 ? endX - i + startX : i;
          const falloff = 1 - yy - ((x - cx) / radius) ** 2;
          const p = (y * width + x) * 4;
          if (falloff <= 0 || !data[p + 3]) continue;
          const q = p + offset;
          // Blend differences weighted by sample alpha to avoid hidden RGB fringes.
          const base = data[p + c];
          const diff = (data[q + c] - base) * data[q + 3] * a
            + (data[q + col + c] - base) * data[q + col + 3] * b
            + (data[q + row + c] - base) * data[q + row + 3] * e
            + (data[q + row + col + c] - base) * data[q + row + col + 3] * f;
          // A large displacement can expose the edge of the sampled image.
          const edge = Math.min(x + dx, width - 1 - x - dx, y + dy, height - 1 - y - dy);
          data[p + c] = base + diff * strength * smooth(falloff) * smooth(unit(edge / feather)) / 255;
        }
      }
    }
  }

  function apply(image, settings = {}, report) {
    if (!image.width || !image.height) return image;
    if (settings.prism > 0) prism(image, settings);
    const bubbles = settings.bubble > 0 ? highlights(image, {points:settings.bubblePoints, bright:settings.bubbleBright ?? 72}, true) : null;
    if (report) report.bubbleCount = bubbles?.length ?? 0;
    const spots = settings.stars > 0 ? highlights(image, settings) : null;
    if (settings.glow > 0) diffuse(image, settings, true);
    if (settings.soft > 0 || settings.haze > 0) diffuse(image, settings, false);
    if (bubbles) bubbleBokeh(image, settings, bubbles);
    if (spots) starburst(image, settings, spots);
    return image;
  }

  globalThis.GYOptics = {apply};
})();

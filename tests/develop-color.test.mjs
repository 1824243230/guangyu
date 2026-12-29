import assert from 'node:assert/strict';
import test from 'node:test';
import '../web/develop-color.js';

const {apply, curve} = globalThis.GYColor;
const ramp = Array.from({length:256}, (_, i) => i);

function pixels(rgb, options) {
  const image = {width:rgb.length, height:1, data:new Uint8ClampedArray(rgb.flatMap((c, i) => [...c, i % 256]))};
  assert.equal(apply(image, options), image);
  return rgb.map((_, i) => {
    assert.equal(image.data[i * 4 + 3], i % 256);
    return Array.from(image.data.subarray(i * 4, i * 4 + 3));
  });
}

function near(actual, expected, error = 1) {
  actual.forEach((value, i) =>
    assert.ok(Math.abs(value - expected[i]) <= error, 'expected ' + expected + ', got ' + actual));
}

test('Default grade, zero LUT mix and explicitly neutral controls preserve all RGBA bytes', () => {
  const samples = ramp.map(i => [i, 255 - i, (i * 189) % 256]);
  const options = {temperature:0, tint:0, exposure:0, curve:[0,25,50,75,100],
    lut:'night', mix:0, hsl:Array(8).fill({h:0, s:0, l:0})};
  assert.deepEqual(pixels(samples), samples);
  assert.deepEqual(pixels(samples, options), samples);
  assert.deepEqual(pixels(samples, {lut:'unknown'}), samples);
  assert.deepEqual(Array.from(curve(options.curve)), ramp);
});

test('Tone curve preserves endpoints, monotone intervals and flat segments including reversed controls', () => {
  for (const points of [[8, 50, 52, 93, 98], [100, 100, 30, 83, 5], [0, 25, 25, 70, 100]]) {
    const table = curve(points);
    assert.ok(table instanceof Uint8ClampedArray);
    assert.equal(table.length, 256);
    points.forEach((percent, i) => assert.ok(Math.abs(table[Math.round(i * 255 / 4)] - 2.55 * percent) < 2));
    for (let j = 0; j < 4; j++) {
      const sign = Math.sign(points[j + 1] - points[j]);
      for (let k = Math.ceil(j * 255 / 4) + 1; k <= (j + 1) * 255 / 4; k++) {
        const diff = table[k] - table[k - 1];
        assert.ok(diff === 0 || Math.sign(diff) === sign);
      }
    }
    const grays = ramp.map(i => [i, i, i]);
    assert.deepEqual(pixels(grays, {curve:points}), grays.map((_, i) => [table[i], table[i], table[i]]));
  }
});

test('Exposure is in tenths of an EV in linear light, white balance separates warm/cool and magenta/green', () => {
  const gray = [[128,128,128]];
  near(pixels(gray, {exposure:10})[0], [176,176,176]);
  near(pixels(gray, {exposure:-10})[0], [92,92,92]);
  for (const sign of [1, -1]) {
    const [r, g, b] = pixels(gray, {temperature:sign * 100})[0];
    assert.ok(sign * (r - g) > 0 && sign * (g - b) > 0);
    const [red, green, blue] = pixels(gray, {tint:sign * 100})[0];
    assert.ok(sign * (red - green) > 0 && red === blue);
  }
});

test('The eight HSL bands are selective, smoothly cross red at 360° and leave neutral gray untouched', () => {
  const swatches = [[255,0,0], [255,128,0], [255,255,0], [0,255,0], [0,255,255],
    [0,0,255], [128,0,255], [255,0,255]];
  swatches.forEach((rgb, index) => {
    const hsl = [];
    hsl[index] = {s:-100};
    pixels(swatches, {hsl}).forEach((sample, i) => near(sample, i === index ? [128,128,128] : swatches[i]));
  });
  const grays = ramp.map(i => [i, i, i]);
  assert.deepEqual(pixels(grays, {hsl:[{h:100, s:-100, l:50}]}), grays);
  const [left, center, right] = pixels([[255,0,1], [255,0,0], [255,1,0]], {hsl:[{h:100}]});
  near(center, [255,128,0]);
  near(left, center, 2);
  near(right, center, 2);
  const [light, neutral] = pixels([[210,40,40], [40,210,210]], {hsl:[{l:100}]});
  assert.ok(light[1] > 100);
  assert.deepEqual(neutral, [40,210,210]);
});

test('Full desaturation interpolates HSL lightness across all tetrahedron orientations and edge pixels', () => {
  const samples = ramp.map(i => [i, (i * 27 + 3) % 256, (i * 131 + 47) % 256]);
  const output = pixels(samples, {hsl:Array(8).fill({s:-100})});
  samples.forEach((rgb, i) => {
    const l = (Math.max(...rgb) + Math.min(...rgb)) / 2;
    near(output[i], [l,l,l], 0.51);
  });
});

test('Four distinct 3D looks blend linearly at adjustable intensity and do not leak cached settings', () => {
  const samples = [[9,20,33], [128,128,128], [228,187,145], [55,180,255], [255,255,255]];
  const looks = ['sakura', 'cyan', 'film', 'night'];
  const colors = looks.map(lut => pixels(samples, {lut}));
  assert.equal(new Set(colors.map(c => c[1].join(','))).size, looks.length);
  looks.forEach((lut, k) => {
    const full = colors[k];
    const half = pixels(samples, {lut, mix:50});
    samples.forEach((rgb, i) => near(half[i], rgb.map((v, c) => (v + full[i][c]) / 2)));
    const [r, g, b] = full[2];
    assert.ok(r > g && g > b, 'warm portrait swatch remains warm under ' + lut);
    const combined = {lut, mix:60, hsl:[{}, {s:-80}], temperature:25, curve:[4,20,50,76,98]};
    const first = pixels(samples, combined);
    assert.notDeepEqual(first, full);
    assert.deepEqual(pixels(samples, combined), first);
    assert.deepEqual(pixels(samples, {lut}), full);
  });
});

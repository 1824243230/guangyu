import assert from 'node:assert/strict';
import test from 'node:test';
import '../web/develop-optics.js';

const {apply} = globalThis.GYOptics;
function photo(pixel, width = 201, height = width) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = pixel(x, y);
      data.set(Array.isArray(value) ? value : [value, value, value, 255], (y * width + x) * 4);
    }
  }
  return {width, height, data};
}
const render = (source, settings) => apply({...source, data: source.data.slice()}, settings);
const at = (image, x, y, channel = 0) => image.data[(image.width * y + x) * 4 + channel];

test('Zero optical strengths are a byte-exact no-op even with saved light positions', () => {
  const image = photo((x, y) => [x, y, 90, (x + y) % 256]);
  const original = image.data.slice();
  assert.equal(apply(image, {points: [{x: .5, y: .5}], size: 90, angle: 60, radius: 100}), image);
  assert.deepEqual(image.data, original);
});

test('Black mist extracts highlights, extends their colour and protects deep shadows', () => {
  const photoStrip = photo((x, y) => Math.abs(y - 100) <= 5 ? [240, 185, 130, 255] : 0);
  const beam = {glow: 100, threshold: 60, radius: 75, shadows: 0};
  const mist = render(photoStrip, beam);
  assert.ok(at(mist, 100, 106) > at(mist, 100, 106, 2), 'the halo retains the light colour');
  assert.ok(at(mist, 100, 112) > 10);
  assert.equal(at(render(photoStrip, {...beam, radius: 0}), 100, 112), 0);
  assert.equal(at(render(photoStrip, {...beam, shadows: 100}), 100, 106), 0);
  assert.ok(at(render(photoStrip, {...beam, glow: 40}), 100, 106) < at(mist, 100, 106));
  assert.deepEqual(render(photoStrip, {...beam, threshold: 95}), photoStrip);
});

test('White mist separately softens texture, protects edges and lifts flat dark tones', () => {
  const edge = photo((x, y) => y < 100 ? 210 : 40);
  const soft = render(edge, {soft: 100, protect: 0});
  const protectedEdge = render(edge, {soft: 100, protect: 100});
  assert.ok(at(soft, 100, 99) < 170);
  assert.ok(at(protectedEdge, 100, 99) > 200);
  assert.equal(at(soft, 100, 180), 40);
  assert.ok(at(render(edge, {haze: 80}), 100, 180) > 60);
  for (let y = 90; y <= 110; y++) {
    assert.ok(at(protectedEdge, 100, y) >= at(protectedEdge, 100, y + 1), 'no halo at protected edge');
  }
});

test('Automatic starbursts select isolated highlights and avoid broad, flat light', () => {
  const lights = photo((x, y) => y === 100 && (x === 60 || x === 140) ? (x === 60 ? 255 : 190) : 20);
  const auto = {stars: 100, rays: 4, angle: 0, length: 100, bright: 85};
  const result = render(lights, auto);
  assert.ok(at(result, 65, 100) > 100);
  assert.equal(at(result, 145, 100), 20);
  assert.ok(at(render(lights, {...auto, bright: 70}), 145, 100) > 50);
  const flat = photo(() => 228);
  assert.deepEqual(render(flat, auto), flat);
  const manual = render(lights, {...auto, points: [{x: .7, y: .5}]});
  assert.equal(at(manual, 65, 100), 20);
  assert.ok(at(manual, 145, 100) > 100);
});

test('Manual glints use normalized points, ray count, length and clockwise rotation', () => {
  const field = photo(() => 0, 201, 101);
  const settings = {stars: 100, angle: 0, points: [{x: .25, y: .5}, {x: .75, y: .5}], rays: 4, length: 100};
  const axes = render(field, settings);
  assert.ok(at(axes, 62, 50) > 100 && at(axes, 150, 62) > 100);
  assert.equal(at(axes, 62, 62), 0);
  const diagonal = render(field, {...settings, angle: 45});
  assert.equal(at(diagonal, 62, 50), 0);
  assert.ok(at(diagonal, 62, 62) > 60);
  const eight = render(field, {...settings, rays: 8});
  assert.ok(at(eight, 62, 62) > 60 && at(eight, 62, 50) > 100);
  assert.equal(at(render(field, {...settings, length: 10}), 62, 50), 0);
});

test('Prism shifts a single ghost in either direction and confines dispersion to the chosen area', () => {
  const line = photo(x => x === 100 ? 255 : 0);
  const prism = {prism: 100, x: 50, y: 50, size: 45, distance: 50, direction: 0, dispersion: 0};
  const right = render(line, prism);
  assert.ok(at(right, 119, 100) > 150);
  assert.equal(at(right, 119, 100), at(right, 119, 100, 2));
  assert.equal(at(right, 138, 100), 0, 'a shifted pixel is never sampled a second time');
  assert.equal(at(right, 119, 0), 0);
  assert.ok(at(render(line, {...prism, direction: 180}), 81, 100) > 150);
  const split = render(line, {...prism, dispersion: 100});
  assert.ok(at(split, 125, 100) > 80 && at(split, 114, 100, 2) > 100);
  assert.equal(at(split, 119, 100), 0);
  assert.equal(at(render(line, {...prism, x: 0}), 119, 100), 0);
  assert.deepEqual(render(line, {...prism, distance: 0}), line);
});

test('All optics preserve transparency without leaking invisible colour into nearby pixels', () => {
  const image = photo((x, y) => x === 40 ? [255, 20, 50, 0] : [0, 0, 0, 255], 80, 51);
  const result = render(image, {glow: 100, threshold: 1, soft: 100, prism: 95, stars: 100, bright: 0});
  assert.deepEqual(result, image);
  const all = render(image, {haze: 20, stars: 90, points: [{x: .5, y: .5}]});
  for (let p = 3; p < all.data.length; p += 4) assert.equal(all.data[p], image.data[p]);
});

test('Downsampled diffusion buffers keep the same relative halo extent at export size', () => {
  function sample(width) {
    const strip = photo(x => Math.abs(x / width - .5) < .03 ? 240 : 25, width, 24);
    return render(strip, {glow: 75, threshold: 72, radius: 67, soft: 32, protect: 76});
  }
  const preview = sample(400), output = sample(3200);
  for (const x of [90, 170, 180, 184, 200, 216, 220, 230, 310]) {
    assert.ok(Math.abs(at(preview, x, 12) - at(output, x * 8, 12)) <= 9, 'relative column ' + x / 400);
  }
});

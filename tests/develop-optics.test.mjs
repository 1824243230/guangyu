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

test('Bubble bokeh turns isolated lights into tinted discs with a luminous rim', () => {
  const point = photo((x,y) => x === 100 && y === 100 ? [255,208,116,255] : 12);
  const settings = {bubble:100, bubbleSize:50, bubbleRim:100, bubbleBright:65};
  const image = render(point, settings);
  const profile = Array.from({length:40}, (_,d) => at(image,100+d,100));
  const peak = profile.indexOf(Math.max(...profile.slice(1)), 1);
  assert.ok(peak >= 8 && peak < 17);
  assert.ok(profile[0] < profile[peak] * .35, 'the original pin light should become a hollow disc');
  assert.ok(Math.abs(profile[0] - profile[3]) < 12, 'no sharp bright point remains at the centre');
  assert.ok(profile[3] > 12 && profile[peak] > profile[3] + 35);
  assert.ok(profile[peak] > at(image,100+peak,100,2));
  assert.equal(profile[peak], at(image,100,100-peak));
  assert.equal(profile[30], 12);
  assert.ok(at(render(point,{...settings,bubbleRim:0}),100+peak,100) < profile[peak]);
  assert.deepEqual(render(point,{...settings,bubble:0}), point);
  assert.deepEqual(render(point,{...settings,bubbleBright:99}), point);
  const flat = photo(() => 235);
  assert.deepEqual(render(flat, settings), flat);
});

test('An unresolved pair of bulbs keeps its luminous rim even with a dark centroid', () => {
  const pair = photo((x,y)=>y===100 && (x===97 || x===103) ? 255 : 0);
  const result = render(pair,{bubble:100,bubbleSize:50,bubbleRim:100,bubbleBright:65});
  const row = Array.from({length:51},(_,i)=>at(result,75+i,100));
  assert.ok(Math.max(...row)>130, 'dark gap must not set the color of both lights');
});

test('Saturated stage lights survive automatic selection and retain their own colors', () => {
  for (const channel of [0,2]) {
    const color=[0,0,0,255];
    color[channel]=255;
    const source=photo((x,y)=>Math.hypot(x-100,y-100)<=3 ? color : 0);
    const result=render(source,{bubble:95,bubbleBright:55,bubbleSize:50,bubbleRim:90});
    const row=Array.from({length:18},(_,i)=>at(result,100+i,100,channel));
    assert.ok(Math.max(...row.slice(6))>110 && row[0]<100, 'channel '+channel);
    assert.equal(at(result,109,100,2-channel),0);
  }
});

test('A clipped white lamp center borrows its tint from the surrounding lantern', () => {
  const lantern=photo((x,y)=>Math.hypot(x-100,y-100)<2 ? 255 : [178,50,12,255]);
  const result=render(lantern,{bubble:100,bubbleRim:90,bubbleSize:50,bubblePoints:[{x:.5,y:.5}]});
  assert.ok(at(result,110,100)-at(result,110,100,2)>60);
  assert.ok(at(result,110,100,1)>at(result,110,100,2));
});

test('Overlapping bubble rims add light independently of tap order', () => {
  const source=photo((x,y)=>y!==100 ? 0 : x===95 ? [255,65,10,255] : x===105 ? [10,128,255,255] : 0);
  const left={x:.475,y:.5},right={x:.525,y:.5};
  const draw=points=>render(source,{bubble:90,bubbleSize:50,bubbleRim:95,bubblePoints:points});
  const pair=draw([left,right]),reverse=draw([right,left]);
  assert.ok(pair.data.every((n,i)=>n===reverse.data[i]),'order changed the output');
  assert.ok(at(pair,105,100)>160 && at(pair,95,100,2)>160, 'both colored rims must be visible');
});

test('Hand-placed bubble bokeh scales with resolution and respects transparent pixels', () => {
  const settings = {bubble:90, bubbleSize:55, bubblePoints:[{x:.25,y:.5}]};
  const frame = side => photo((x,y) => x%11===0 ? [50,60,80,0] : [52,62,77,255],side,side);
  const small = render(frame(201), settings);
  const big = render(frame(401), settings);
  assert.equal(at(small,55,100), 50);
  assert.equal(at(small,55,100,3), 0);
  assert.ok(at(small,54,100)>52);
  assert.equal(at(small,150,100), 52);
  const rim = (img,x) => {
    const row = Array.from({length:x},(_,d) => at(img,x+d,x*2));
    return row.indexOf(Math.max(...row));
  };
  assert.ok(Math.abs(rim(big,100)-rim(small,50)*2)<=2);
  assert.ok(rim(render(frame(201), {...settings,bubbleSize:95}),50) > rim(small,50));
  assert.deepEqual(render(frame(201), settings), small);
  const black = photo(()=>0);
  assert.deepEqual(render(black, settings), black, 'selecting black must not invent a light source');
});

test('Bubble bokeh prioritizes luminous areas over fine glints and redistributes the bright core', () => {
  const lamps = photo((x,y) => {
    if (Math.hypot(x-150,y-100) < 7) return [255,243,196,255];
    if (x<104 && x%20===10 && y%20===10) return 255;
    return 20;
  });
  const image = render(lamps,{bubble:80,bubbleSize:50,bubbleRim:85});
  assert.ok(at(image,160,100)>70);
  assert.ok(at(image,150,100) < at(image,160,100) * .7);
  assert.equal(at(image,10,10),255);
  const hidden = photo((x,y) => x===100 && y===100 ? [255,128,55,0] : 20);
  assert.deepEqual(render(hidden,{bubble:80,bubblePoints:[{x:.5,y:.5}]}),hidden);
});


test('The annular defocus kernel softens real background detail only near chosen light sources', () => {
  const image = photo((x,y) => (x===100 && y===100) ? 255 : x%2 ? 10 : 105);
  const settings = {bubble:100,bubbleSize:50,bubblePoints:[{x:.5,y:.5}]};
  const hollow = render(image,{...settings,bubbleRim:100});
  const soft = render(image,{...settings,bubbleRim:0});
  assert.ok(Math.abs(at(hollow,103,100)-at(hollow,104,100))<20);
  assert.ok(at(hollow,100,100)<at(soft,100,100));
  assert.ok(at(hollow,110,100)>at(soft,110,100));
  assert.equal(at(hollow,120,100),105);
  assert.equal(at(hollow,121,100),10);
});

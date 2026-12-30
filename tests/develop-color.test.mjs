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

const gray = v => [v,v,v];
const chroma = c => Math.max(...c)-Math.min(...c);
const luma = ([r,g,b]) => .2126*r+.7152*g+.0722*b;

test('Existing 1.9.0 grades keep their exact output with new controls absent or at neutral', () => {
  const colors = [[9,20,33],gray(128),[228,187,145],[55,180,255],gray(255),[255,30,141],gray(0),[39,253,82]];
  const grade = {temperature:25,tint:-4,exposure:2,curve:[4,21,53,77,99],hsl:[{},{s:-80}],lut:'night',mix:62};
  const expected = [[15,16,43],[155,141,156],[227,204,203],[49,200,253],[254,250,248],[252,20,148],[12,8,24],[31,254,90]];
  const linear = [0,25,50,75,100];
  const neutral = {redCurve:linear,greenCurve:linear,blueCurve:linear,contrast:0,whites:0,blacks:0,
    highlights:0,shadowLift:0,vibrance:0,saturation:0,skinLight:0,skinHue:0,skinSaturation:0,skinProtect:0,
    gradeBalance:85,shadeHue:285,shadeSat:0,midHue:20,midSat:0,lightHue:97,lightSat:0};
  assert.deepEqual(pixels(colors,grade),expected);
  assert.deepEqual(pixels(colors,{...grade,...neutral}),expected);
  assert.deepEqual(pixels(colors,{...neutral,skinProtect:100}),colors);
});

test('Individual RGB curves operate independently after the master curve', () => {
  const input = [gray(0),gray(64),gray(128),gray(255)];
  const lift = [8,44,67,89,100], master = [2,34,50,70,92];
  for (const [c,key] of ['redCurve','greenCurve','blueCurve'].entries()) {
    const graded = pixels(input,{curve:master,[key]:lift});
    input.forEach(([v],i)=>{
      const expected = gray(curve(master)[v]);
      expected[c]=curve(lift)[expected[c]];
      assert.deepEqual(graded[i],expected);
    });
  }
});

test('Luminance controls target their own ranges, preserve hue and never reverse a grayscale ramp', () => {
  const input = [0,22,64,128,191,233,255].map(gray);
  for (const sign of [1,-1]) {
    for (const [key,i] of [['blacks',1],['shadowLift',2],['highlights',4],['whites',5]]) {
      const colors = pixels(input,{[key]:80*sign});
      assert.ok(sign*(colors[i][0]-input[i][0])>8,key);
      assert.deepEqual(colors[6-i],input[6-i],key);
      assert.ok(Math.abs(colors[3][0]-128)<7);
    }
    const contrast = pixels(input,{contrast:sign*80});
    assert.ok(sign*(contrast[2][0]-64)<-8 && sign*(contrast[4][0]-191)>8);
    near(contrast[3],gray(128));
    const lit = pixels([[207,160,122]],{highlights:70*sign})[0];
    near([lit[0]-lit[1],lit[1]-lit[2]],[47,38]);
    for (const mid of [100,-100]) {
      const levels = pixels(ramp.map(gray),{contrast:mid,shadowLift:100*sign,highlights:-100*sign,blacks:mid,whites:-mid});
      levels.forEach(([r,g,b],i)=>assert.ok(r===g && g===b && (!i || r>=levels[i-1][0])));
    }
  }
});

test('Saturation uses luma, vibrance prefers muted colors and protects warm portrait tones', () => {
  const palette=[[115,157,181],[0,205,255],[181,146,115],gray(129)];
  const muted=pixels(palette,{saturation:-100});
  palette.forEach((c,i)=>near(muted[i],gray(luma(c)),.51));
  const vivid=pixels(palette,{vibrance:100});
  const gain=i=>chroma(vivid[i])-chroma(palette[i]);
  assert.ok(gain(0)>15 && gain(1)<=1 && gain(0)>gain(2)*2);
  assert.deepEqual(vivid[3],palette[3]);
  assert.ok(chroma(pixels([palette[0]],{vibrance:-90})[0])<chroma(palette[0]));
  assert.ok(chroma(pixels([palette[0]],{saturation:80})[0])>chroma(vivid[0]));
});

test('Skin edits feather across warm hues, preserve cool colors and remain available under protection', () => {
  const palette=[[224,169,136],[104,67,49],[27,156,199],gray(143),[252,232,0]];
  const edits={skinLight:50,skinSaturation:-55,skinHue:45};
  const corrected=pixels(palette,edits);
  for (let i=0;i<2;i++) {
    assert.ok(luma(corrected[i])>luma(palette[i])+7);
    assert.ok(chroma(corrected[i])<chroma(palette[i])*.7);
  }
  assert.deepEqual(corrected.slice(2),palette.slice(2));
  const [warm]=pixels(palette,{skinHue:100}),[pink]=pixels(palette,{skinHue:-100});
  assert.ok(warm[1]-warm[2]>pink[1]-pink[2]+15);
  const settings={...edits,shadowLift:14,exposure:1,temperature:5};
  const base=pixels(palette,settings);
  const creative={...settings,midHue:220,midSat:65,lut:'night',mix:88,hsl:[{h:-80},{h:-80}],saturation:45};
  const guarded=pixels(palette,{...creative,skinProtect:100});
  const plain=pixels(palette,creative);
  near(guarded[0],base[0],2);
  near(guarded[1],base[1],2);
  assert.notDeepEqual(guarded[0],plain[0]);
  assert.deepEqual(guarded.slice(2),plain.slice(2));
  const edge=pixels(ramp.map(i=>[200,i,95]),{skinLight:100});
  assert.ok(edge.every((c,i)=>!i || Math.abs(c[0]-edge[i-1][0])<=3));
});

test('Three-way grading blends by luminance, rotates hue continuously and shifts the balance', () => {
  const grays=[0,40,128,215,255].map(gray);
  const settings={shadeHue:240,shadeSat:60,midHue:120,midSat:60,lightHue:0,lightSat:60};
  const graded=pixels(grays,settings);
  assert.ok(graded[1][2]>graded[1][0]+20 && graded[2][1]>graded[2][2]+20 && graded[3][0]>graded[3][1]+20);
  for(let i=0;i<grays.length;i++) near([luma(graded[i])],[grays[i][0]]);
  assert.deepEqual(graded[0],gray(0));
  assert.deepEqual(graded[4],gray(255));
  assert.deepEqual(graded,pixels(grays,{...settings,lightHue:360}));
  const [bright]=pixels([gray(128)],{...settings,gradeBalance:100});
  const [dark]=pixels([gray(128)],{...settings,gradeBalance:-100});
  assert.ok(bright[0]>bright[2]+10 && dark[2]>dark[0]+10);
  assert.deepEqual(pixels(grays,settings),graded);
});

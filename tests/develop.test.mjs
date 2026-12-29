import assert from 'node:assert/strict';
import {globSync} from 'node:fs';
import {readFile, realpath} from 'node:fs/promises';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {extname, join, sep} from 'node:path';
import {after, before, test} from 'node:test';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const web = await realpath(new URL('../web/', import.meta.url));
const types = {
  '.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.svg':'image/svg+xml',
  '.webp':'image/webp', '.woff2':'font/woff2', '.png':'image/png', '.wasm':'application/wasm'
};
// Serve real same-origin scripts so the worker and its importScripts run in Chromium.
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const type = types[extname(path)];
    if (req.method !== 'GET' || !type || path.split('/').includes('..')) throw new Error();
    const file = await realpath(join(web, path));
    if (!file.startsWith(web + sep)) throw new Error();
    const bytes = await readFile(file);
    res.writeHead(200, {'content-type':type}).end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
let browser;
before(async () => {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  browser = await puppeteer.launch({executablePath, args:['--no-sandbox']});
});
after(async () => {
  await browser?.close();
  server.close();
});

async function openApp(t, width) {
  const context = await browser.createBrowserContext();
  const errors = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.setViewport({width, height:844, isMobile:true, hasTouch:true});
  await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
  await page.waitForSelector('.hero');
  await page.evaluate(() => {
    // Ignore fast downscaled slider drafts when comparing final preview pixels.
    window.signature = (selector = '.dv-edited') => {
      const canvas = document.querySelector(selector);
      const original = document.querySelector('.dv-original');
      if (canvas.width !== original.width || canvas.height !== original.height) return null;
      const bytes = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      let hash = 0;
      for (let i = 0; i < bytes.length; i += 113) hash = Math.imul(31, hash) + bytes[i] | 0;
      return hash;
    };
    // The sample photo fits the full preview, so compare decoded JPEG bytes at the same scale.
    window.compareJpeg = async file => {
      const image = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext('2d').drawImage(image, 0, 0);
      image.close();
      const pixels = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const decoded = pixels(canvas);
      const deviation = selector => {
        const preview = pixels(document.querySelector(selector));
        let error = 0;
        for (let i = 0; i < decoded.length; i += 37) error += Math.abs(decoded[i] - preview[i]);
        return error * 37 / decoded.length;
      };
      return {size:[canvas.width, canvas.height], originalError:deviation('.dv-original'), editedError:deviation('.dv-edited')};
    };
  });
  const click = selector => page.locator(selector).click();
  const action = name => click('.dv-shell [data-do="' + name + '"]');
  const set = (field, value) => page.$eval('[data-field="' + field + '"]', (input, val) => {
    input.value = val;
    input.dispatchEvent(new Event('input', {bubbles:true}));
    input.dispatchEvent(new Event('change', {bubbles:true}));
  }, value);
  async function changed(previous) {
    const result = await page.waitForFunction(before => {
      const pixels = signature();
      return pixels !== null && pixels !== before && {pixels};
    }, {polling:60}, previous);
    return (await result.jsonValue()).pixels;
  }
  async function edit() {
    await click('.viewer-edit');
    await page.waitForSelector('.dv-shell [data-do=save]:not(:disabled)');
    const worker = page.workers().find(w => w.url().endsWith('/develop-worker.js'));
    assert.ok(worker, 'editor retained the live renderer worker');
    assert.ok(await worker.evaluate(() => !!self.GYColor && !!self.GYOptics));
    return page.evaluate(() => signature('.dv-original'));
  }
  return {page, click, action, set, edit, changed};
}

test('Darkroom renders sample pixels, undoes and redoes, compares with the original and reuses saved settings', async t => {
  const {page, click, action, set, edit, changed} = await openApp(t, 393);
  await click('[data-album=p4]');
  await click('.open-photo');
  const original = await edit();
  assert.equal(await page.evaluate(() => signature()), original);
  await set('glow', 83);
  const edited = await changed(original);
  await action('undo');
  await page.waitForFunction(before => signature() === before, {}, original);
  await action('redo');
  await page.waitForFunction(after => signature() === after, {}, edited);

  await action('split');
  const divider = await page.waitForSelector('.dv-photo.dv-split .dv-divider', {visible:true});
  const bar = await divider.boundingBox();
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width / 2 + 65, bar.y + bar.height / 2, {steps:4});
  await page.mouse.up();
  assert.ok(await divider.evaluate(el => Number(el.getAttribute('aria-valuenow')) > 55));
  assert.match(await page.$eval('.dv-edited', el => getComputedStyle(el).clipPath), /^inset/);
  await action('split');
  const hold = await page.$('[data-do=hold]');
  const pos = await hold.boundingBox();
  await page.mouse.move(pos.x + pos.width / 2, pos.y + pos.height / 2);
  await page.mouse.down();
  await page.waitForSelector('.dv-photo.dv-hold');
  assert.equal(await page.$eval('.dv-edited', el => getComputedStyle(el).display), 'none');
  await page.mouse.up();
  await page.waitForSelector('.dv-photo:not(.dv-hold)');
  assert.notEqual(await page.$eval('.dv-edited', el => getComputedStyle(el).display), 'none');
  assert.equal(await page.evaluate(() => signature('.dv-original')), original);
  assert.equal(await page.evaluate(() => signature()), edited);

  await click('[data-tool=star]');
  const frame = await (await page.$('.dv-photo')).boundingBox();
  await page.touchscreen.tap(frame.x + frame.width * .65, frame.y + frame.height * .35);
  await page.waitForSelector('[data-do=auto]');
  const withStar = await changed(edited);
  await click('[data-tool=prism]');
  await page.touchscreen.tap(frame.x + frame.width * .3, frame.y + frame.height * .55);
  const combined = await changed(withStar);
  await action('recipe');
  await page.locator('#dv-name').fill('花灯 <试色>');
  await action('store');
  await page.waitForSelector('.dv-overlay[hidden]');
  const recipes = await page.evaluate(() => JSON.parse(localStorage.getItem('gy:recipes')));
  assert.equal(recipes.length, 1);
  assert.equal(recipes[0].name, '花灯 <试色>');
  assert.equal(recipes[0].values.glow, 83);
  const {points, x, y} = recipes[0].values;
  assert.equal(points.length, 1);
  assert.ok(Math.abs(points[0].x - .65) < .01 && Math.abs(points[0].y - .35) < .01);
  assert.ok(Math.abs(x - 30) <= 1 && Math.abs(y - 55) <= 1);
  assert.equal(await page.evaluate(() => handleAndroidBack()), true);
  await page.waitForSelector('.dv-shell', {hidden:true});
  assert.equal(await edit(), original);
  await click('[data-tool=recipe]');
  assert.match(await page.$eval('[data-apply="0"]', el => el.textContent), /花灯 <试色>/);
  await click('[data-apply="0"]');
  await page.waitForFunction(expected => signature() === expected, {}, combined);
  await click('[data-tool=black]');
  await set('glow', 31);
  assert.equal(await page.evaluate(() => handleAndroidBack()), true);
  await action('discard');
  await page.waitForSelector('.dv-shell', {hidden:true});
  assert.ok(await page.$('.viewer-shell[open]'));
  assert.deepEqual(await page.evaluate(() => library.load()), []);
});

test('G’MIC creative controls, undo, redo and saved recipes work alongside legacy darkroom presets', async t => {
  const {page, click, action, edit, set, changed} = await openApp(t, 320);
  await click('[data-album=p4]');
  await click('.open-photo');
  const original = await edit();
  const creative = '[data-tool=creative]';
  await click(creative);
  const ids = await page.evaluate(() => gmicFilters.map(filter => filter.id));
  assert.ok(ids.length > 0);
  assert.equal(new Set(['none', ...ids]).size, ids.length + 1);
  assert.deepEqual(await page.$$eval('[data-creative]', els => els.map(el => el.dataset.creative)), ['none', ...ids]);
  await page.$$eval('[data-creative]', buttons => Promise.all(buttons.map(b => b.querySelector('img').decode())));
  const selected = () => page.$eval('[data-creative][aria-pressed=true]', el => el.dataset.creative);
  const intensity = () => page.$eval('[data-field=intensity]', el => Number(el.value));
  assert.equal(await selected(), 'none');
  assert.ok(await page.$('[data-field=intensity]:disabled'));
  await click('[data-creative="' + ids[0] + '"]');
  const filtered = await changed(original);
  assert.equal(await selected(), ids[0]);
  assert.equal(await intensity(), 80);
  await set('intensity', 0);
  await page.waitForFunction(before => signature() === before, {}, original);
  await action('undo');
  await page.waitForFunction(after => signature() === after, {}, filtered);
  await action('redo');
  await page.waitForFunction(before => signature() === before, {}, original);
  await set('intensity', 59);
  const partial = await changed(original);
  assert.notEqual(partial, filtered);
  assert.equal(await page.evaluate(() => signature('.dv-original')), original);
  await action('recipe');
  await page.locator('#dv-name').fill('星夜试色');
  await action('store');
  await page.waitForSelector('.dv-overlay[hidden]');
  await action('back');
  await page.waitForSelector('.dv-shell', {hidden:true});

  // Older backups lack both creative fields. A partial pair or arbitrary command is invalid.
  const [row] = await page.evaluate(() => JSON.parse(localStorage.getItem('gy:recipes')));
  assert.equal(row.values.creative, ids[0]);
  assert.equal(row.values.intensity, 59);
  const {creative:filter, intensity:strength, ...old} = row.values;
  const valid = values => page.evaluate(values => develop.validRecipes([{name:'旧版', values}]), values);
  assert.ok(await valid(old));
  assert.equal(await valid({...old, creative:filter}), false);
  assert.equal(await valid({...old, intensity:strength}), false);
  assert.equal(await valid({...row.values, intensity:101}), false);
  assert.equal(await valid({...row.values, creative:'unknown command'}), false);
  await page.evaluate(rows => localStorage.setItem('gy:recipes', JSON.stringify(rows)),
    [row, {name:'旧版', values:old}]);
  assert.equal(await edit(), original);
  await click('[data-tool=recipe]');
  await click('[data-apply="0"]');
  await page.waitForFunction(after => signature() === after, {}, partial);
  await click(creative);
  assert.equal(await selected(), filter);
  assert.equal(await intensity(), 59);
  await click('[data-tool=recipe]');
  await click('[data-apply="1"]');
  await page.waitForFunction(before => signature() === before, {}, original);
  await click(creative);
  assert.equal(await selected(), 'none');
  assert.equal(await intensity(), 80);
});

test('G’MIC lazy loading, tile edges, alpha, exact strength blending and bounded image sizes', async t => {
  const {page} = await openApp(t, 800);
  const result = await page.evaluate(async () => {
    const fx = GYCreative.create();
    const w = 713, h = 109, bytes = new Uint8ClampedArray(w*h*4);
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const k=(y*w+x)*4;
      bytes.set([(x*7+y*3)%219, (x/3+y)%210, (x+y*2)%243, y%255],k);
    }
    const draw = async (creative,intensity) =>
      (await fx.apply(new ImageData(bytes.slice(),w,h),{creative,intensity})).data;
    const original = await draw('cel',0);
    const lazy = !window.createGyGmic;
    const images = [];
    for (const f of gmicFilters) {
      const pixels = await draw(f.id,100);
      const half = await draw(f.id,50);
      const alpha = pixels.every((v,i) => i%4!==3 || v===bytes[i]);
      const blend = half.every((v,i) => Math.abs((original[i]+pixels[i])*.5-v)<=.5);
      images.push({id:f.id,alpha,blend,different:pixels.some((v,i)=>v!==bytes[i])});
    }
    // Compare the right-hand tile to one undivided pass with the same kernel scale.
    const engine = await window.createGyGmic();
    const ptr = engine._malloc(bytes.length);
    let error = 0;
    try {
      engine.HEAPU8.set(bytes,ptr);
      const status = engine._creative(ptr,w,h,1,0,0,w);
      if (status) throw Error('Reference render failed');
      const tiled = await draw('cel',100);
      for (let y=0;y<h;y++) for (let x=635;x<645;x++) for (let c=0;c<3;c++) {
        const i=(y*w+x)*4+c;
        error+=Math.abs(tiled[i]-engine.HEAPU8[ptr+i]);
      }
    } finally { engine._free(ptr); }
    return {images,error,lazy,identity:bytes.every((v,i)=>v===original[i])};
  });
  assert.ok(result.lazy && result.identity);
  assert.equal(result.images.length,9);
  for (const f of result.images) assert.ok(f.alpha && f.blend && f.different,JSON.stringify(f));
  assert.ok(result.error/(109*10*3)<.1,'edge pixels differ by ' + result.error);
  await assert.rejects(page.evaluate(()=>GYCreative.create().apply(new ImageData(3201,2),
    {creative:'cel',intensity:90})),/尺寸/);
});

test('An unavailable Wasm engine blocks a misleading save and leaves the original and ordinary tools usable', async t => {
  const {page, click, edit, action, changed} = await openApp(t, 393);
  await click('[data-album=p4]');
  await click('.open-photo');
  const original = await edit();
  await page.workers().find(w=>w.url().endsWith('/develop-worker.js'))
    .evaluate(()=>{ self.WebAssembly=undefined; });
  await click('[data-tool=creative]');
  await click('[data-creative=cel]');
  await page.waitForFunction(()=>document.querySelector('.dv-busy').textContent.includes('WebView'));
  assert.ok(await page.$('[data-do=save]:disabled'));
  await click('[data-creative=none]');
  await page.waitForSelector('[data-do=save]:enabled');
  assert.equal(await page.evaluate(()=>signature()),original);
  await click('[data-tool=black]');
  await action('suggest');
  await changed(original);
});

test('Switching between draft and clear previews reuses G’MIC work without carrying over changes from other photos', async t => {
  const {page} = await openApp(t, 393);
  const result = await page.evaluate(async () => {
    // Count real interpreter calls. Both preview sizes here fit into one tile.
    const loaded = new Promise(resolve => {
      const script = document.createElement('script');
      script.onload = resolve;
      script.src = 'vendor/gmic/engine.js';
      document.head.append(script);
    });
    await loaded;
    const engine = await createGyGmic();
    let calls = 0;
    window.createGyGmic = async () => Object.assign(Object.create(engine), {
      _creative(...args) { calls++; return engine._creative(...args); }
    });
    const fx = GYCreative.create();
    async function render(w, value, creative='cyan') {
      const image = new ImageData(w, 90);
      image.data.fill(value);
      await fx.apply(image, {creative, intensity:70});
      return image.data[0];
    }
    const a = await render(630, 96);
    await render(560, 96);
    const b = await render(630, 96);
    await render(560, 96);
    const repetitions = calls;
    const other = await render(630, 158);
    await render(630, 158, 'sepia');
    return {a,b,other,repetitions,calls};
  });
  assert.equal(result.a, result.b);
  assert.notEqual(result.a, result.other);
  assert.equal(result.repetitions, 2);
  assert.equal(result.calls, 4);
});

test('G’MIC tablet JPEG copy matches the filtered preview and preserves the imported original', async t => {
  const {page, click, action, edit, changed} = await openApp(t, 1280);
  const file = join(web, 'assets/photos/p1-2.webp');
  await click('.import');
  await (await page.waitForSelector('#files')).uploadFile(file);
  await click('#submit');
  await click('.open-photo');
  const original = await edit();
  await click('[data-tool=creative]');
  await click('[data-creative]:not([data-creative=none])');
  await changed(original);
  await action('save');
  await action('copy');
  await page.waitForSelector('.dv-overlay[hidden]');
  const result = await page.evaluate(async () => {
    const albums = await library.load();
    const source = albums.find(a => !a.tags.includes('暗房副本'));
    const copy = albums.find(a => a.tags.includes('暗房副本'));
    const jpeg = await library.full(copy.photos[0].id);
    return {type:jpeg.type, publish:copy.publish, ...await compareJpeg(jpeg),
      bytes:Array.from(new Uint8Array(await (await library.full(source.photos[0].id)).arrayBuffer()))};
  });
  assert.equal(result.type, 'image/jpeg');
  assert.equal(result.publish, 'private');
  assert.ok(result.originalError > 5 && result.editedError < result.originalError / 2,
    'JPEG deviation from original ' + result.originalError + ', from preview ' + result.editedError);
  assert.ok(Buffer.from(result.bytes).equals(await readFile(file)));
});

test('JPEG copy is private, source bytes are preserved, native cancellation and chunked export work', async t => {
  const {page, click, action, set, edit, changed} = await openApp(t, 1280);
  await click('.import');
  await (await page.waitForSelector('#files')).uploadFile(join(web, 'assets/photos/p1-2.webp'));
  await page.evaluate(async () => {
    window.sourceBytes = new Uint8Array(await document.querySelector('#files').files[0].arrayBuffer());
  });
  await page.select('#details select[name=publish]', 'public');
  await click('#submit');
  await click('.open-photo');
  const original = await edit();
  await click('[data-tool=white]');
  await set('haze', 23);
  await changed(original);
  await page.evaluate(() => {
    window.exports = [];
    window.GuangyuJpeg = {
      begin(size) {
        exports.push({size, chunks:[], received:0});
        setTimeout(() => develop.nativeResult(exports.length === 1 ? 'cancelled' : 'ready'));
      },
      write(base64) {
        const file = exports.at(-1);
        const bytes = Uint8Array.from(atob(base64), s => s.charCodeAt(0));
        file.chunks.push(bytes);
        file.received += bytes.length;
        if (exports.length === 2) return setTimeout(() => develop.nativeResult('error'));
        setTimeout(() => develop.nativeResult(file.received >= file.size ? 'saved' : 'next'));
      },
      abort() { exports.at(-1).aborted = true; }
    };
  });
  async function save(mode) {
    await action('save');
    await action(mode);
    await page.waitForSelector('.dv-overlay[hidden]');
  }
  await save('file');
  assert.match(await page.$eval('.dv-tip', el => el.textContent), /取消/);
  assert.equal(await page.evaluate(() => exports[0].received), 0);
  assert.equal(await page.evaluate(async () => (await library.load()).length), 1);
  await save('file');
  assert.match(await page.$eval('.dv-tip', el => el.textContent), /失败/);
  assert.equal(await page.evaluate(() => exports[1].aborted), true);
  await save('file');
  assert.match(await page.$eval('.dv-tip', el => el.textContent), /已保存/);
  await save('copy');
  const result = await page.evaluate(async () => {
    const albums = await library.load();
    const source = albums.find(album => album.publish === 'public');
    const copy = albums.find(album => album.publish === 'private');
    const jpeg = await library.full(copy.photos[0].id);
    const file = exports[2];
    const bytes = new Uint8Array(await jpeg.arrayBuffer());
    const written = new Uint8Array(await new Blob(file.chunks).arrayBuffer());
    const original = new Uint8Array(await (await library.full(source.photos[0].id)).arrayBuffer());
    const photo = source.photos[0];
    return {
      counts:[albums.length, source.photos.length, copy.photos.length], upload:[photo.width,photo.height],
      ...await compareJpeg(jpeg),
      intact:sourceBytes.length === original.length && original.every((b,i) => b === sourceBytes[i]),
      jpeg:jpeg.type, chunks:file.chunks.length, aborted:!!file.aborted,
      equal:bytes.length === file.size && bytes.length === written.length && bytes.every((b, i) => b === written[i])
    };
  });
  assert.deepEqual(result.counts, [2, 1, 1]);
  assert.equal(result.intact, true);
  assert.equal(result.jpeg, 'image/jpeg');
  assert.deepEqual(result.size, result.upload);
  assert.ok(result.editedError < result.originalError / 2);
  assert.ok(result.chunks > 1);
  assert.equal(result.aborted, false);
  assert.equal(result.equal, true);
  assert.equal(await page.evaluate(() => signature('.dv-original')), original);
});

async function openBatch(t) {
  const {page, click, action} = await openApp(t, 393);
  await click('.import');
  const inputs = ['p1-1','p1-2','p2-1'].map(name => join(web, 'assets/photos/', name+'.webp'));
  await (await page.waitForSelector('#files')).uploadFile(...inputs);
  await click('#submit');
  for (const name of ['manage','batch','select-all','batch-edit']) await click('[data-action='+name+']');
  await page.waitForSelector('.dv-shell [data-do=save]:enabled');
  async function save(edge = '3200') {
    await action('save');
    await page.select('#dv-edge', edge);
    await action('copy');
    await page.waitForSelector('.dv-overlay[hidden]');
    return page.evaluate(async () => {
      const copies = (await library.load()).filter(a => a.tags.includes('暗房副本'));
      return {message:document.querySelector('.dv-tip').textContent,
        names:copies.flatMap(a => a.photos.map(p => p.name))};
    });
  }
  return {page, save};
}

test('Batch copies continue past a missing original and retry only unfinished photos at the same size', async t => {
  const {page, save} = await openBatch(t);
  await page.evaluate(async () => {
    const [album] = await library.load();
    const id = album.photos[1].id;
    const full = library.full;
    library.full = (key, opts) => key === id ? Promise.reject(new Error('原图不存在')) : full(key, opts);
    window.restoreOriginal = () => { library.full = full; };
  });
  const partial = await save();
  assert.deepEqual(partial.names, ['p1-1-光屿.jpg','p2-1-光屿.jpg']);
  assert.match(partial.message, /已保存 2 张.*第 2 张.*原图不存在/);
  await page.evaluate(() => restoreOriginal());
  const retry = await save();
  assert.deepEqual(retry.names, [...partial.names, 'p1-2-光屿.jpg']);
  assert.match(retry.message, /已保存 1 张/);
  const resized = await save('1600');
  assert.equal(resized.names.length, 6);
  const originalSize = await save('3200');
  assert.deepEqual(originalSize.names, resized.names);
  assert.match(originalSize.message, /已跳过 3 张/);
});

test('Undoing to an already exported batch preserves its saved state', async t => {
  const {page, save} = await openBatch(t);
  const click = selector => page.locator(selector).click();
  await click('[data-do=suggest]');
  await save();
  await click('[data-tool=white]');
  await click('[data-do=suggest]');
  await save();
  await click('[data-do=undo]');
  await page.waitForSelector('[data-do=save]:enabled');
  await page.evaluate(() => handleAndroidBack());
  assert.equal(await page.$('.dv-shell') === null, true, 'No unsaved settings after returning to the saved batch');
});

test('Batch copies stop at a library write failure, then resume without duplicating committed files', async t => {
  const {page, save} = await openBatch(t);
  await page.evaluate(() => {
    const write = library.save;
    let attempts = 0;
    library.save = async (...args) => {
      if (++attempts === 2) throw new Error('存储空间不足');
      return write(...args);
    };
  });
  const partial = await save();
  assert.deepEqual(partial.names, ['p1-1-光屿.jpg']);
  assert.match(partial.message, /已保存 1 张.*存储空间不足/);
  const retry = await save();
  assert.deepEqual(retry.names, ['p1-1-光屿.jpg','p1-2-光屿.jpg','p2-1-光屿.jpg']);
});

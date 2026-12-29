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
  '.webp':'image/webp', '.woff2':'font/woff2', '.png':'image/png'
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
    const image = await createImageBitmap(jpeg);
    // Compare decoded output to both preview canvases, allowing lossy JPEG error.
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    const sample = element => element.getContext('2d').getImageData(0, 0, image.width, image.height).data;
    const decoded = sample(canvas);
    const deviation = selector => {
      const pixels = sample(document.querySelector(selector));
      let error = 0;
      for (let i = 0; i < decoded.length; i += 124) error += Math.abs(decoded[i + 1] - pixels[i + 1]);
      return error * 124 / decoded.length;
    };
    const file = exports[2];
    const bytes = new Uint8Array(await jpeg.arrayBuffer());
    const written = new Uint8Array(await new Blob(file.chunks).arrayBuffer());
    const original = new Uint8Array(await (await library.full(source.photos[0].id)).arrayBuffer());
    const photo = source.photos[0];
    return {
      counts:[albums.length, source.photos.length, copy.photos.length], upload:[photo.width,photo.height],
      originalError:deviation('.dv-original'), editedError:deviation('.dv-edited'),
      intact:sourceBytes.length === original.length && original.every((b,i) => b === sourceBytes[i]),
      jpeg:jpeg.type, size:[image.width, image.height], chunks:file.chunks.length, aborted:!!file.aborted,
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

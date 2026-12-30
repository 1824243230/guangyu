import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const asset = path => readFile(new URL('../web/' + path, import.meta.url));

test('Viewer loads local images, navigates, zooms, and releases originals on close', async t => {
  const browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const viewport = {width: 390, height: 844, isMobile: true, hasTouch: true};
  await page.setViewport(viewport);
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><main style="height:3000px"></main>');
  await page.addStyleTag({content: String(await asset('viewer.css'))});
  await page.addScriptTag({content: String(await asset('viewer.js'))});
  await page.evaluate(async src => {
    const original = await (await fetch(src)).blob();
    const liked = new Set();
    window.closedCount = 0;
    window.options = {
      photos: [
        {id: 'one', name: '夏日.jpg', src, width: 864, height: 648, albumTitle: '山海日记'},
        {id: 'two', name: '<img> & 图片.png', thumb: src, width: 864, height: 648, albumTitle: '收藏'},
        {id: 'missing', name: '没有原图', thumb: src, albumTitle: '收藏'}
      ],
      isLiked: id => liked.has(id),
      toggleLike: id => { if (!liked.delete(id)) liked.add(id); return liked.has(id); },
      onClose: () => ++closedCount
    };
    window.library = { full: async id => {
      if (id === 'missing') throw new Error('原图不存在');
      return original;
    }};
    window.scrollTo(0, 630);
    viewer.open(options);
  }, 'data:image/webp;base64,' + (await asset('assets/photos/s1-1.webp')).toString('base64'));
  const text = selector => page.$eval('.viewer-' + selector, el => el.textContent);
  const isZoomed = () => page.$eval('.viewer-zoom', el => el.classList.contains('viewer-enlarged'));
  const next = () => page.click('.viewer-next');
  assert.equal(await text('count'), '1 / 3');
  assert.equal(await text('size'), '864 × 648 px');
  assert.equal(await page.$eval('.viewer-prev', el => el.disabled), true);
  await page.click('.viewer-heart');
  assert.equal(await page.evaluate(() => options.isLiked('one')), true);
  await next();
  await page.waitForFunction(() => document.querySelector('.viewer-image').currentSrc.startsWith('blob:'));
  const url = await page.$eval('.viewer-image', el => el.src);
  assert.equal(await text('name'), '<img> & 图片.png');
  assert.equal(await text('title'), '收藏');
  await page.keyboard.press('ArrowRight');
  assert.equal(await text('count'), '3 / 3');
  assert.equal(await text('note'), '原图不可用');
  assert.equal(await page.evaluate(async s => fetch(s).then(() => true, () => false), url), false);
  await page.keyboard.press('ArrowLeft');
  await page.click('.viewer-prev');

  const client = await page.createCDPSession();
  const touch = (type, ...xs) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: xs.map((x, id) => ({x, y: 422, id}))
  });
  await touch('touchStart', 290);
  await touch('touchMove', 100);
  await touch('touchEnd');
  assert.equal(await text('count'), '2 / 3');
  await touch('touchStart', 145, 245);
  await touch('touchMove', 55, 335);
  await touch('touchEnd');
  assert.equal(await isZoomed(), true);
  const transform = () => page.$eval('.viewer-image', el => el.style.transform);
  const beforePan = await transform();
  await touch('touchStart', 190);
  await touch('touchMove', 85);
  await touch('touchEnd');
  assert.notEqual(await transform(), beforePan);
  assert.equal(await text('count'), '2 / 3');
  await page.click('.viewer-zoom');
  assert.equal(await isZoomed(), false);
  await page.mouse.click(195, 422, {count: 2});
  assert.equal(await isZoomed(), true);
  await page.touchscreen.tap(195, 422);
  await page.waitForSelector('.viewer-immersive');
  await page.touchscreen.tap(195, 422);
  await page.waitForSelector('.viewer-shell:not(.viewer-immersive)');
  await page.setViewport({...viewport, width: 1280, height: 800});
  await page.waitForSelector('.viewer-zoom:not(.viewer-enlarged)');
  assert.equal(await page.$eval('.viewer-shell', el => el.clientWidth), 1280);
  assert.deepEqual(await page.evaluate(() => [viewer.back(), viewer.back(), closedCount, window.scrollY]),
    [true, false, 1, 630]);

  // A slow IndexedDB response after navigation must not replace the current photo.
  await page.evaluate(() => {
    library.full = () => new Promise(resolve => { window.resolveOriginal = resolve; });
    viewer.open({...options, index: 1});
  });
  await page.keyboard.press('ArrowLeft');
  await page.evaluate(() => resolveOriginal(new Blob(['late'])));
  assert.match(await page.$eval('.viewer-image', el => el.src.slice(0, 15)), /^data:image/);
  await page.click('.viewer-back');
  assert.deepEqual(await page.evaluate(() => [viewer.isOpen(), closedCount, document.querySelector('dialog')]),
    [false, 2, null]);

  // A damaged thumbnail must not leave an error over a valid original.
  await page.evaluate(() => {
    options.photos[1].thumb = 'data:image/webp;base64,QQ==';
    viewer.open({...options, index: 1});
  });
  await page.waitForFunction(() => document.querySelector('.viewer-note').textContent === '无法显示照片');
  await page.evaluate(async () => resolveOriginal(await (await fetch(options.photos[0].src)).blob()));
  await page.waitForFunction(() => document.querySelector('.viewer-image').naturalWidth === 864);
  assert.equal(await text('note'), '');
  await page.evaluate(() => viewer.back());

  // Closing before IndexedDB responds must not recreate the removed image or its URL.
  await page.evaluate(() => {
    viewer.open({...options, index: 1});
    viewer.back();
    resolveOriginal(new Blob(['late']));
  });
  // A large RAW job must not block the next image or leave the old preview visible.
  await page.evaluate(() => {
    window.GYRaw = {is:source=>source.name==='photo.NEF' || source.type==='image/x-nikon-nef'};
    options.photos[1].name = 'photo.NEF';
    options.photos[1].thumb = options.photos[0].src;
    library.full = async () => new Blob(['NEF'],{type:'image/x-nikon-nef'});
    library.preview = (_,signal) => new Promise((resolve,reject)=>{
      window.previewSignal = signal;
      signal.onabort = ()=>reject(new DOMException('Cancelled','AbortError'));
    });
    viewer.open({...options,index:1});
  });
  await page.waitForFunction(()=>!!window.previewSignal);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(()=>previewSignal.aborted),true);
  assert.equal(await text('name'),'夏日.jpg');
  assert.equal(await text('note'),'');
  await page.evaluate(()=>viewer.back());
  assert.equal(await page.$('.viewer-shell'), null);
  assert.deepEqual(errors, []);
});

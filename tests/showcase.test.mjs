import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const root = fileURLToPath(new URL('../web/', import.meta.url));
const origin = 'https://appassets.androidplatform.net';
const phone = {width: 390, height: 844, isMobile: true, hasTouch: true};
const tablet = {...phone, width: 1280, height: 800};
const mime = {
  '.js':'application/javascript', '.css':'text/css', '.html':'text/html',
  '.webp':'image/webp', '.woff2':'font/woff2', '.svg':'image/svg+xml', '.png':'image/png'
};
let browser;
before(async () => { browser = await puppeteer.launch({ executablePath, args:['--no-sandbox'] }); });
after(async () => browser?.close());

async function open(t, size = phone) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  page.setDefaultTimeout(6000);
  await page.setViewport(size);
  await page.evaluateOnNewDocument(() => {
    window.calls = [];
    window.GuangyuDisplay = { setShowcase(...args) { window.calls.push(args); } };
  });
  page.on('pageerror', e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', async req => {
    const url = new URL(req.url());
    if (['blob:','data:'].includes(url.protocol)) return req.continue();
    if (url.origin !== origin || req.method() !== 'GET') {
      errors.push('Unexpected external request');
      return req.abort();
    }
    const body = await readFile(join(root, url.pathname)).catch(() => null);
    if (!body) errors.push('Missing asset ' + url.pathname);
    return req.respond({status:body ? 200 : 404, body:body || '', contentType:mime[extname(url.pathname)]});
  });
  await page.goto(origin + '/index.html');
  await page.waitForSelector('.open-card');
  const call = () => page.evaluate(() => calls.at(-1));
  const back = async () => assert.equal(await page.evaluate(() => handleAndroidBack()), true);
  const click = selector => page.locator(selector).click();
  const read = selector => page.$eval(selector, el => el.textContent);
  const show = action => click('[data-show=' + action + ']');
  const fill = (name,value) => page.locator('.show-shell [name=' + name + ']').fill(value);
  const at = count => page.waitForFunction(want => document.querySelector('.show-count')?.textContent === want, {}, count);
  const start = () => click('.show-setup [type=submit]');
  return {page, click, back, read, show, fill, at, call, start};
}

// Store real original blobs in the app library. Deliberately insert a stale, now-private selection.
async function portfolio(page) {
  const input = await page.evaluateHandle(() => {
    const select = document.createElement('input');
    select.type = 'file';
    select.multiple = true;
    return select;
  });
  await input.uploadFile(...['p1-1','p2-1','s1-1'].map(name => join(root, 'assets/photos/' + name + '.webp')));
  await page.evaluate(async node => {
    const info = {title:'PRIVATE-TITLE', category:'测试', date:'2026-01-01', notes:'PRIVATE-NOTE', tags:[]};
    const {photos:[first,second]} = await library.save({...info, publish:'public'}, [...node.files].slice(0,2));
    const {photos:[other]} = await library.save(info,[node.files[2]]);
    localStorage.setItem('gy:picks', JSON.stringify([
      {id:first.id,title:'清风 <晴>',caption:'海边 · 日落'}, {id:other.id,title:'PRIVATE-PICK'}, {id:second.id}
    ]));
    localStorage.setItem('gy:profile', JSON.stringify({name:'测试摄影',intro:'简介',samples:false}));
    localStorage.setItem('gy:card', JSON.stringify({
      name:'测试名片',mode:'auto',contact:'contact@example.invalid',channelName:'邮箱',
      channels:[{mode:'auto',channelName:'另一个渠道',contact:'sample'}]
    }));
  }, input);
  await page.reload();
  await page.waitForSelector('.master-item');
}

test('Authorized photos only, explicit captions, native keep-awake, PIN exit and a read-only card', async t => {
  const {page, click, back, read, show, fill, at, call, start} = await open(t);
  await portfolio(page);
  await click('[data-action=exhibit]');
  assert.match(await read('.show-setup'), /展示 2 张/);
  await click('.show-setup [name=card]');
  await click('.show-setup [name=lock]');
  await fill('pin','2468');
  await fill('repeat','1234');
  await start();
  assert.match(await read('.show-error'), /不一致/);
  await fill('repeat','2468');
  await start();
  await at('1 / 2');
  assert.deepEqual(await call(), [true,true,true]);
  assert.equal(await read('.show-watermark'), '© 测试摄影');
  assert.equal(await read('.show-label h2'), '清风 <晴>');
  assert.equal(await read('.show-label p'), '海边 · 日落');
  assert.doesNotMatch(await read('.show-shell'), /PRIVATE|example\.invalid|p1-1\.webp/);
  assert.equal(await page.$eval('.show-stage img', img => img.src.startsWith('blob:')), true);
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('2468')), false);
  await show('pause');
  await show('next');
  await at('2 / 2');
  assert.equal(await read('.show-label'), '');
  await page.setViewport(tablet);
  await show('card');
  await page.waitForSelector('.card-public[open]');
  assert.equal(await page.$('.card-public :is(input, form, [data-card=edit], [data-card=export], [data-card=delete])'), null);
  await click('[data-card=zoom]');
  await click('.card-public [data-channel="1"]');
  await page.waitForFunction(() => document.querySelector('.code-display p').textContent.includes('sample'));
  await back();
  await page.waitForSelector('.card-public[data-mode=show]');
  await back();
  assert.equal(await page.$('.card-public'), null);
  assert.equal(await read('.show-count'), '2 / 2');
  await back();
  await fill('check','1234');
  await click('.show-unlock [type=submit]');
  assert.match(await read('.show-error'), /不正确/);
  await back();
  assert.equal(await page.$('.show-unlock'), null);
  await show('exit');
  await fill('check','2468');
  await click('.show-unlock [type=submit]');
  assert.equal(await page.evaluate(() => showcase.isOpen()), false);
  assert.deepEqual(await call(), [false,false,false]);
  await click('[data-action=exhibit]');
  assert.equal(await page.$('.show-setup :is([name=lock],[name=card]):checked'), null);
  await back();
  assert.equal(await page.$('.show-shell'), null);
});

test('Timed slides, tap controls, swipe, pause, resume and unlocked exit survive rotation', async t => {
  const {page, click, read, show, at, call, back, start} = await open(t, tablet);
  await portfolio(page);
  await click('[data-action=exhibit]');
  await click('.show-seconds label:first-child span');
  await click('.show-toggle [name=awake]');
  await click('.show-toggle [name=mark]');
  assert.ok(await page.$('.show-signature[hidden]'));
  await start();
  await at('1 / 2');
  assert.deepEqual(await call(), [true,false,false]);
  assert.equal(await read('.show-watermark'), '');
  assert.equal(await page.$('[data-show=card]'), null);
  await at('2 / 2');
  await page.waitForSelector('.show-quiet');
  await page.tap('.show-stage');
  await page.waitForSelector('.show-shell:not(.show-quiet)');
  await show('pause');
  await page.setViewport(phone);
  await page.touchscreen.touchStart(312,400);
  await page.touchscreen.touchMove(70,390);
  await page.touchscreen.touchEnd();
  await at('1 / 2');
  assert.equal(await page.$eval('[data-show=pause]', el => el.ariaLabel), '播放');
  await show('prev');
  await at('2 / 2');
  await show('pause');
  await at('1 / 2');
  await back();
  assert.equal(await page.$('.show-shell'), null);
  assert.deepEqual(await call(), [false,false,false]);
  await click('[data-action=exhibit]');
  assert.equal(await page.$eval('[name=delay]:checked', el => el.value), '3');
  assert.equal(await page.$('.show-setup input[type=checkbox]:checked'), null);
  await show('close');
});

test('Empty selection stays private, missing original falls back to the supplied preview', async t => {
  const {page, read, back, at, start} = await open(t);
  assert.ok(await page.evaluate(() => showcase.open({photos:[]})));
  assert.equal(await page.$('.show-setup button[type=submit]'), null);
  await back();
  await page.evaluate(() => showcase.open({photos:[
    {id:'missing',thumb:'assets/photos/p1-1.webp',albumTitle:'PRIVATE-TITLE'}
  ]}));
  await start();
  await at('1 / 1');
  assert.match(await read('.show-notice'), /预览图/);
  assert.doesNotMatch(await read('.show-shell'), /PRIVATE/);
  assert.equal(await page.$('.show-shell [data-show=pause]'), null);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.show-shell',{hidden:true});
  assert.equal(await page.evaluate(() => showcase.back()), false);
});

test('Custom watermark is local to one presentation and never defaults to a private card', async t => {
  const {page, click, back, read, at, start, fill} = await open(t);
  await portfolio(page);
  const signature = () => page.$eval('[name=signature]', el => el.value);
  await click('[data-action=exhibit]');
  assert.equal(await signature(),'测试摄影');
  await fill('signature','本场新署名 <测试>');
  await start();
  await at('1 / 2');
  assert.equal(await read('.show-watermark'),'© 本场新署名 <测试>');
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('本场新署名')), false);
  await back();
  await click('[data-action=exhibit]');
  assert.equal(await signature(),'测试摄影');
  await back();
  await page.evaluate(() => showcase.open({photos:[{src:'assets/photos/p1-1.webp'}]}));
  assert.equal(await signature(),'光屿');
  await back();
});

test('Pinch and double-tap suspend the timer, pan keeps the current frame and reset restores play state', async t => {
  const {page, click, back, read, show, at, start} = await open(t);
  await portfolio(page);
  await click('[data-action=exhibit]');
  await click('.show-seconds label:first-child span');
  await start();
  await at('1 / 2');
  const client = await page.createCDPSession();
  const touch = (type,...xs) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints:xs.map((x,id) => ({x, y:422, id}))
  });
  const transform = () => page.$eval('.show-stage img', image => image.style.transform);
  const label = action => page.$eval('[data-show=' + action + ']', el => el.ariaLabel);
  await touch('touchStart',145,245);
  await touch('touchMove',55,335);
  await touch('touchEnd');
  assert.equal(await label('zoom'),'适应屏幕');
  assert.equal(await label('pause'),'播放');
  const before = await transform();
  await touch('touchStart',190);
  await touch('touchMove',85);
  await touch('touchEnd');
  assert.notEqual(await transform(),before);
  await new Promise(resolve => setTimeout(resolve,3300));
  assert.equal(await read('.show-count'),'1 / 2');
  await page.mouse.click(195,422,{count:2});
  assert.equal(await label('zoom'),'放大照片');
  assert.equal(await label('pause'),'暂停');
  await at('2 / 2');
  await page.tap('.show-stage');
  await page.waitForSelector('.show-shell:not(.show-quiet)');
  await show('pause');
  await page.mouse.click(195,422,{count:2});
  assert.equal(await label('zoom'),'适应屏幕');
  await show('zoom');
  assert.equal(await label('pause'),'播放');
  assert.equal(await label('zoom'),'放大照片');
  await show('zoom');
  await show('next');
  await at('1 / 2');
  assert.equal(await label('zoom'),'放大照片');
  await show('zoom');
  await back();
  assert.equal(await page.$('.show-shell'),null);
});

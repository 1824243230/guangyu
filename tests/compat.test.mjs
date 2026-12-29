import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import test from 'node:test';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const origin = 'https://appassets.androidplatform.net';
const types = {'.html':'text/html', '.js':'application/javascript', '.css':'text/css',
  '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp', '.woff2':'font/woff2'};

test('Older WebView feature gaps still permit offline home, card, gallery, editing and slides', async t => {
  const browser = await puppeteer.launch({executablePath, args:['--no-sandbox']});
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const resize = (width, height) => page.setViewport({width,height,isMobile:true,hasTouch:true});
  await resize(360,740);
  const intro = 'A&B & <b>照片</b> "照片" \'作品\'';
  await page.evaluateOnNewDocument(text => {
    delete String.prototype.replaceAll;
    delete Element.prototype.replaceChildren;
    window.Worker = undefined;
    localStorage.setItem('gy:profile', JSON.stringify({name:'小岛',intro:text,samples:true}));
    localStorage.setItem('gy:motion','false');
  },intro);
  await page.setRequestInterception(true);
  page.on('request', async req => {
    const url = new URL(req.url());
    if (['blob:', 'data:'].includes(url.protocol)) return req.continue();
    if (url.origin !== origin || req.method() !== 'GET') {
      errors.push(req.url());
      return req.abort();
    }
    let body = await readFile(new URL('../web' + url.pathname, import.meta.url));
    // Make both the CSS declaration and its @supports query unknown to Chromium.
    if (url.pathname.endsWith('.css')) body = body.toString().replace(/aspect-ratio:/g,'unknown-ratio:');
    return req.respond({contentType:types[extname(url.pathname)],body});
  });
  await page.goto(origin+'/index.html');
  const click = selector => page.locator(selector).click();
  const back = () => page.evaluate(() => handleAndroidBack());
  const ratio = selector => page.$eval(selector, el => Math.round(100*el.offsetHeight/el.offsetWidth));
  await page.waitForSelector('.hero-copy p');
  assert.equal(await page.$eval('.hero-copy p',el => el.textContent),intro);
  assert.equal(await ratio('.cover'),75);
  assert.match(await page.$eval('.meta time',el=>el.textContent),/^\d{4}\.\d\d\.\d\d$/);
  await click('.open-card');
  await click('[data-card=add-channel]');
  assert.equal(await page.$$eval('.card-edit-channels button',list=>list.length),2);
  await back();
  await click('[data-action=explore]');
  assert.equal(await ratio('.open-photo'),75);
  await resize(1280,800);
  assert.equal(await ratio('.open-photo'),75);
  for (const layout of ['masonry','gallery']) {
    await click('[data-layout='+layout+']');
    assert.equal(await page.$eval('.open-photo',el=>getComputedStyle(el).paddingTop),'0px');
  }
  await click('.open-photo');
  await click('.viewer-edit');
  await page.waitForSelector('.dv-shell [data-do=save]:enabled');
  await click('[data-do=save]');
  await click('[data-do=cancel]');
  assert.equal(await page.$eval('.dv-card',el=>el.childElementCount),0);
  await back();
  await back();
  await page.evaluate(() => showcase.open({photos:[{src:'assets/photos/p1-1.webp'},{src:'assets/photos/p4-1.webp'}]}));
  await click('.show-setup [type=submit]');
  await page.waitForSelector('.show-stage img');
  await click('[data-show=next]');
  await page.waitForSelector('.show-stage img[src$="p4-1.webp"]');
  assert.equal(await page.$$eval('.show-stage img',list=>list.length),1);
  assert.deepEqual(errors,[]);
});

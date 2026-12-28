import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const root = fileURLToPath(new URL('../web/', import.meta.url));
const home = 'https://appassets.androidplatform.net';
const mime = {
  '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png'
};
const phone = { width: 390, height: 844, hasTouch: true, isMobile: true };
const tablet = { ...phone, width: 1280, height: 800 };
let browser;
before(async () => { browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox'] }); });
after(async () => browser?.close());

async function open(t, size = phone) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  page.setDefaultTimeout(5000);
  await page.setViewport(size);
  await page.evaluateOnNewDocument(() => {
    // Keep the real canvas and PNG encoder. Only replace the native file chooser.
    window.GuangyuCard = { savePng(png) { window.exportedCard = png; } };
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.setRequestInterception(true);
  page.on('request', async req => {
    const url = new URL(req.url());
    if (['blob:', 'data:'].includes(url.protocol)) return req.continue();
    if (url.origin !== home || req.method() !== 'GET') {
      errors.push('Unexpected request outside APK');
      return req.abort();
    }
    const body = await readFile(join(root, url.pathname)).catch(() => null);
    if (!body) errors.push('Missing asset ' + url.pathname);
    return req.respond({ status: body ? 200 : 404, body: body || '', contentType: mime[extname(url.pathname)] });
  });
  const start = async () => {
    await page.goto(home + '/index.html');
    await page.waitForSelector('.open-card');
  };
  await start();
  const click = selector => page.locator(selector).click();
  const action = name => click('[data-card=' + name + ']');
  const fill = (field, value) => page.locator('#card-form [name=' + field + ']').fill(value);
  const mode = value => value
    ? page.waitForSelector('.card-shell[open][data-mode=' + value + ']')
    : page.waitForSelector('.card-shell', { hidden: true });
  const back = async expected => {
    assert.equal(await page.evaluate(() => window.handleAndroidBack()), true);
    await mode(expected);
  };
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('gy:card')));
  const message = () => page.$eval('.card-message', node => node.textContent);
  const upload = async (selector, path) => {
    await (await page.waitForSelector(selector)).uploadFile(path);
    await page.waitForFunction(s => !document.querySelector(s).disabled
      && !document.querySelector(s).value, {}, selector);
  };
  async function exportCard(text, result = 'saved') {
    await page.evaluate(() => { window.exportedCard = null; });
    await action('export');
    await page.waitForFunction(() => window.exportedCard);
    const card = await page.evaluate(async status => {
      const png = window.exportedCard;
      const locked = document.querySelector('[data-card=export]').disabled;
      window.onCardSaved(status);
      const bytes = Uint8Array.from(atob(png.split(',')[1]), ch => ch.charCodeAt(0));
      const image = new Image();
      image.src = png;
      await image.decode();
      const contents = await photoQR.scan(new Blob([bytes], { type: 'image/png' }));
      return { image: png.startsWith('data:image/png;base64,'), locked,
        width: image.naturalWidth, height: image.naturalHeight, contents };
    }, result);
    assert.deepEqual(card, { image: true, locked: true, width: 1080, height: 1400, contents: text });
    assert.equal(await page.$eval('[data-card=export]', btn => btn.disabled), false);
  }
  return { page, start, click, action, fill, mode, back, saved, message, upload, exportCard };
}

test('Card, avatar and contact survive restart; Android back cancels edits and deletion', async t => {
  const { page, start, click, action, fill, mode, back, saved, message, upload, exportCard } = await open(t);
  const fields = { name: '光屿 <测试>', gear: 'α7 IV · 85mm', style: '日系人像、Cosplay', contact: '摄影师 📷 · hello@example.invalid' };
  await click('.open-card');
  await mode('edit');
  await action('preview');
  assert.match(await message(), /名称/);
  await fill('name', fields.name);
  await action('preview');
  assert.match(await message(), /联系方式/);
  await back();
  assert.equal(await saved(), null);

  await click('.avatar');
  await click('.settings [data-action=card]');
  await upload('#card-avatar', join(root, 'assets/photos/p1-1.webp'));
  for (const [key, value] of Object.entries(fields)) await fill(key, value);
  await action('preview');
  await mode('preview');
  await action('zoom');
  await mode('zoom');
  assert.equal(await page.$eval('.code-display h3', el => el.textContent), fields.name);
  assert.equal(await page.$eval('.code-display p', el => el.textContent), fields.contact);
  const shown = await page.waitForSelector('.code-display img', { visible: true });
  const screenshot = await shown.screenshot({ encoding: 'base64' });
  const readback = await page.evaluate(base64 => {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    return photoQR.scan(new Blob([bytes], { type: 'image/png' }));
  }, screenshot);
  assert.equal(readback, fields.contact);
  await back('preview');
  await back('edit');
  assert.equal(await saved(), null);
  await action('save');
  await mode('show');
  const card = await saved();
  for (const [key, value] of Object.entries(fields)) assert.equal(card[key], value);
  const avatar = await sharp(Buffer.from(card.avatar.split(',')[1], 'base64')).metadata();
  assert.deepEqual([avatar.width, avatar.height], [420, 420]);
  assert.equal(await page.$eval('.identity img', el => el.src), card.avatar);
  assert.equal(await page.$eval('.settings [data-action=card] small', el => el.textContent), fields.name);
  await exportCard(fields.contact);
  assert.match(await message(), /已保存/);
  await back();
  await start();
  assert.equal(await page.$eval('.avatar img', el => el.src), card.avatar);
  await click('.open-card');
  await mode('show');
  await action('zoom');
  await mode('zoom');
  await click('.code-display button');
  await mode('show');
  await action('edit');
  for (const [key, value] of Object.entries(fields)) {
    assert.equal(await page.$eval('#card-form [name=' + key + ']', el => el.value), value);
  }
  await action('reset-avatar');
  await fill('name', '未保存');
  await back('show');
  assert.deepEqual(await saved(), card);
  await action('edit');
  await action('delete');
  await mode('delete');
  await back('edit');
  assert.deepEqual(await saved(), card);
  await action('delete');
  await action('confirm');
  await mode(null);
  assert.equal(await saved(), null);
  assert.equal(await page.$eval('.avatar img', el => el.getAttribute('src')), 'assets/avatar.webp');
  await start();
  await click('.open-card');
  await mode('edit');
});

test('Custom link, QR screenshot extraction, redrawing, original image and PNG export callbacks', async t => {
  const { page, start, click, action, fill, mode, back, saved, message, upload, exportCard } = await open(t, tablet);
  const link = 'https://example.invalid/profile?id=9&view=phone';
  const code = 'https://example.invalid/gallery/portrait';
  const dir = await mkdtemp(join(tmpdir(), 'guangyu-card-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const fixture = join(dir, 'code.png');
  const png = await page.evaluate(value => photoQR.generate(value), code);
  await writeFile(fixture, Buffer.from(png.split(',')[1], 'base64'));
  await click('#topbar [data-action=theme]');
  await click('[data-scene-choice=galaxy]');
  await click('.open-card');
  await fill('name', '光屿测试');
  await click('[data-mode-choice=custom]');
  await fill('payload', link);
  await action('save');
  await mode('show');
  assert.equal((await saved()).payload, link);
  await exportCard(link, 'cancelled');
  assert.equal(await message(), '');
  await exportCard(link, 'error');
  assert.match(await message(), /保存失败/);
  await action('edit');
  await click('[data-mode-choice=upload]');
  await action('preview');
  assert.match(await message(), /请选择/);
  await upload('#card-picture', fixture);
  assert.equal(await page.$eval('[name=clean]', el => el.checked), true);
  await action('save');
  await mode('show');
  const extracted = await saved();
  assert.equal(extracted.decoded, code);
  assert.equal(extracted.payload, '');
  assert.equal(extracted.clean, true);
  await exportCard(code);
  await start();
  await click('.open-card');
  await mode('show');
  await action('edit');
  await click('[name=clean]');
  await action('save');
  await mode('show');
  assert.equal((await saved()).clean, false);
  await page.setViewport(phone);
  await exportCard(code);
  await action('zoom');
  await mode('zoom');
  assert.equal(await page.$eval('.code-display img', el => el.src), extracted.picture);
  await back('show');
  await action('edit');
  await upload('#card-picture', join(root, 'assets/avatar.webp'));
  assert.equal(await page.$eval('.card-clean', el => el.hidden), true);
  await action('close');
  await mode(null);
  assert.equal((await saved()).decoded, code);
});

test('Cancelling during image recognition never replaces the saved QR code', async t => {
  const { page, click, action, fill, mode, back, saved, upload, exportCard } = await open(t);
  const dir = await mkdtemp(join(tmpdir(), 'guangyu-draft-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = 'https://example.invalid/keep';
  const fixture = async (file, text) => {
    const png = await page.evaluate(value => photoQR.generate(value), text);
    const path = join(dir, file);
    await writeFile(path, Buffer.from(png.split(',')[1], 'base64'));
    return path;
  };
  await click('.open-card');
  await fill('name', '测试');
  await click('[data-mode-choice=upload]');
  await upload('#card-picture', await fixture('first.png', first));
  await action('save');
  await mode('show');
  await action('edit');
  await page.evaluate(() => {
    // Simulate a slow device by holding a real decode just before its result is returned.
    const scan = photoQR.scan;
    photoQR.scan = async image => {
      const text = await scan(image);
      photoQR.scan = scan;
      await new Promise(resolve => { window.finishScan = resolve; });
      return text;
    };
  });
  await (await page.$('#card-picture')).uploadFile(await fixture('draft.png', 'https://example.invalid/cancel'));
  await page.waitForFunction(() => !!window.finishScan);
  await back('show');
  await page.evaluate(() => window.finishScan());
  await page.waitForFunction(() => !document.querySelector('#card-picture').disabled);
  assert.equal((await saved()).decoded, first);
  await exportCard(first);
});

test('Saving a different QR source clears private custom text in the same session', async t => {
  const { page, click, action, fill, mode, saved } = await open(t);
  await click('.open-card');
  await fill('name', '测试');
  await fill('contact', 'public@example.invalid');
  await click('[data-mode-choice=custom]');
  await fill('payload', 'https://example.invalid/private');
  await action('save');
  await mode('show');
  await action('edit');
  await click('[data-mode-choice=auto]');
  await action('save');
  await mode('show');
  assert.equal((await saved()).payload, '');
  await action('edit');
  await click('[data-mode-choice=custom]');
  assert.equal(await page.$eval('[name=payload]', el => el.value), '');
});

test('A delayed export callback cannot unlock the previous card while a new QR is rendering', async t => {
  const { page, click, action, fill, mode, message, exportCard } = await open(t);
  await click('.open-card');
  await fill('name', '测试');
  await fill('contact', 'first@example.invalid');
  await action('save');
  await mode('show');
  await action('export');
  await action('edit');
  const next = 'second@example.invalid';
  await fill('contact', next);
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    const wait = new Promise(resolve => { window.resumeDraw = resolve; });
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this);
      if (this.src.startsWith('data:image/png')) await wait;
    };
  });
  await action('save');
  await mode('show');
  await page.evaluate(() => window.onCardSaved('saved'));
  assert.equal(await page.$eval('[data-card=export]', button => button.disabled), true);
  assert.equal(await message(), '');
  await page.evaluate(() => window.resumeDraw());
  await exportCard(next);
});

test('Out-of-space errors preserve the upload draft and the original card', async t => {
  const { page, click, action, fill, mode, message, upload, saved, exportCard } = await open(t, tablet);
  const dir = await mkdtemp(join(tmpdir(), 'guangyu-quota-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const text = 'https://example.invalid/portrait';
  const png = await page.evaluate(value => photoQR.generate(value), text);
  const file = join(dir, 'code.png');
  await writeFile(file, Buffer.from(png.split(',')[1], 'base64'));
  await click('.open-card');
  await fill('name', '测试');
  await fill('contact', 'public@example.invalid');
  await click('[data-mode-choice=upload]');
  await upload('#card-picture', file);
  await action('save');
  await mode('show');
  await action('edit');
  await click('[data-mode-choice=auto]');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'gy:card') {
        Storage.prototype.setItem = original;
        throw new DOMException('No space', 'QuotaExceededError');
      }
      return original.call(this, key, value);
    };
  });
  await action('save');
  assert.match(await message(), /存储空间/);
  assert.equal((await saved()).decoded, text);
  await click('[data-mode-choice=upload]');
  assert.equal(await page.$eval('.card-clean', el => el.hidden), false);
  await action('save');
  await mode('show');
  await exportCard(text);
});

test('Tablet and phone rotation preserve the active source; repeated changes export the latest QR', async t => {
  const { page, click, action, fill, mode, back, exportCard } = await open(t, tablet);
  await click('.open-card');
  const link = 'https://example.invalid/last';
  await fill('name', '旋转测试');
  await fill('contact', 'hello@example.invalid');
  await click('[data-mode-choice=custom]');
  await fill('payload', link);
  await page.evaluate(() => {
    for (let n = 0; n < 5; n++) {
      for (const key of ['upload', 'auto', 'custom']) {
        document.querySelector('[data-mode-choice=' + key + ']').click();
      }
    }
  });
  const turn = async (width, height, selector) => {
    await page.setViewport({ ...phone, width, height });
    await page.waitForSelector(selector, { visible: true });
    const clipped = await page.evaluate(target => {
      const shell = document.querySelector('.card-shell');
      const work = shell.querySelector('.card-workbench');
      const box = shell.querySelector(target).getBoundingClientRect();
      const bounds = work.getBoundingClientRect();
      return box.left < bounds.left - 1 || box.right > bounds.right + 1
        || box.top < bounds.top - 1 || box.bottom > bounds.bottom + 1
        || shell.scrollWidth > shell.clientWidth + 1 || work.scrollWidth > work.clientWidth + 1;
    }, selector);
    assert.equal(clipped, false, selector + ' clipped at ' + width + ' × ' + height);
  };
  await page.setViewport({ ...phone, width: 800, height: 1280 });
  assert.equal(await page.$eval('[name=payload]', el => el.value), link);
  await action('preview');
  await mode('preview');
  for (const [w, h] of [[1280, 800], [800, 1280], [844, 390], [360, 780]]) {
    await turn(w, h, '#card-canvas');
  }
  await action('zoom');
  await mode('zoom');
  for (const [w, h] of [[844, 390], [320, 640], [1280, 800], [800, 1280]]) {
    await turn(w, h, '.code-display img');
  }
  await back('preview');
  await action('save');
  await mode('show');
  await turn(844, 390, '#card-canvas');
  await exportCard(link);
});

test('Legacy card upgrades, booking profile, independent channels and homepage QR survive editing', async t => {
  const { page, start, click, action, fill, mode, back, saved, exportCard } = await open(t);
  const legacy = {name:'测试名片', contact:'photo@example.invalid', mode:'auto', gear:'测试设备', style:'测试风格'};
  const secondary = 'https://example.invalid/contact';
  const booking = {city:'杭州',status:'接受约拍',delivery:'7 个工作日',booking:'请提供角色和场地信息',homepage:'https://example.invalid/profile'};
  await page.evaluate(value => localStorage.setItem('gy:card',JSON.stringify(value)),legacy);
  await start();
  await click('.open-card');
  await mode('show');
  await exportCard(legacy.contact);
  await action('edit');
  await click('.card-booking summary');
  for (const [name,value] of Object.entries(booking)) {
    if (name === 'status') await page.select('#card-form [name=status]', value);
    else await fill(name,value);
  }
  await fill('channelName','邮箱');
  await action('add-channel');
  await fill('channelName','约拍入口');
  await fill('contact','预约请扫码');
  await click('[data-mode-choice=custom]');
  await fill('payload',secondary);
  await action('preview');
  await mode('preview');
  const choose = id => click('.card-channel-list [data-channel="' + id + '"]');
  await choose(0);
  await action('save');
  await mode('show');
  const card = await saved();
  for (const [name,value] of Object.entries({...legacy,...booking})) assert.equal(card[name],value);
  assert.equal(card.channels[0].payload,secondary);
  assert.equal(card.channels[0].contact,'预约请扫码');
  const profile = await page.evaluate(() => photoCard.info());
  assert.equal(profile.status,booking.status);
  assert.equal(profile.contact,undefined);
  assert.equal(profile.channels,undefined);
  await exportCard(legacy.contact);
  await choose(1);
  await exportCard(secondary);
  await action('edit');
  assert.equal(await page.$eval('#card-form [name=payload]', el => el.value),secondary);
  await action('remove-channel');
  await back('show');
  assert.deepEqual(await saved(),card);
  await back();
  await start();
  await click('.open-card');
  await choose(-1);
  await exportCard(booking.homepage);
  await page.setViewport({...phone,width:844,height:390});
  await choose(1);
  await action('zoom');
  await mode('zoom');
  await choose(0);
  await page.waitForFunction(() => document.querySelector('.code-display p').textContent.includes('photo@example.invalid'));
  await back('show');
  await choose(1);
  await action('edit');
  await action('remove-channel');
  await action('save');
  await mode('show');
  assert.deepEqual((await saved()).channels,[]);
  await exportCard(legacy.contact);
});

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { globSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const web = fileURLToPath(new URL('../web/', import.meta.url));
const origin = 'https://appassets.androidplatform.net';
const types = {
  '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png'
};
const jpeg = await sharp(join(web, 'assets/photos/s1-1.webp')).resize(320).jpeg().toBuffer();
const preview = await sharp(jpeg).resize(160).jpeg().toBuffer();
const item = {
  id: createHash('sha256').update(jpeg).digest('hex'),
  name: 'DSC00805.JPG', size: jpeg.length, source: 'camera', type: 'image/jpeg'
};
const ip = '192.168.125.228';
const fingerprint = '1234567890ABCDEF'.repeat(4);
let browser;
before(async () => { browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox'] }); });
after(async () => browser?.close());

// Only emulate the Android interface. Album transactions, image decoding, SHA-256,
// QR codes and requests for received originals run in the packaged web application.
function installBridge({ip, fingerprint, item}) {
  const log = window.receiver = {
    starts: [], removed: [], items: [], live: false,
    launched: [], connects: [], confirmations: 0, frames: 0, shots: [],
    features: {shutter: true, autofocus: true, download: true}
  };
  window.GuangyuWireless = {
    request(id, op, raw) {
      const args = JSON.parse(raw);
      setTimeout(async () => {
        let value;
        switch (op) {
          case 'launch':
            log.launched.push(args);
            value = true;
            break;
          case 'gateway':
            value = '192.168.1.1';
            break;
          case 'connect':
            log.connects.push(args);
            log.live = true;
            value = args.pair ? {code: '0582'} : log.features;
            break;
          case 'confirm':
            log.confirmations++;
            value = log.features;
            break;
          case 'frame':
            value = '_live/' + (++log.frames) + '.jpg';
            break;
          case 'shoot':
            log.shots.push(args);
            value = {accepted: true};
            if (args.download) {
              if (!log.items.some(entry => entry.id === item.id)) log.items.push(item);
              value.id = item.id;
            }
            break;
          case 'addresses':
            value = [{ip, name: 'wlan0'}];
            break;
          case 'start':
            log.starts.push(args);
            log.live = true;
            value = args.mode === 'camera' ? {ip, port: 2121, user: 'gy', password: '0174823915'}
              : {ip, port: 43453, pin: '017534', fingerprint};
            break;
          case 'state':
            value = {seconds: log.live ? 1700 : 0, items: log.items, skipped: 0, message: '等待连接'};
            break;
          case 'remove': {
            const records = (await library.load()).flatMap(a => a.photos);
            // Metadata may survive a missing original. Verify the file at acknowledgement time.
            const record = records.find(photo => photo.receivedHash === args.id);
            const original = record && await library.full(record.id).catch(() => null);
            log.removed.push({...args, committed: !!original?.size});
            log.items = log.items.filter(item => item.id !== args.id);
            value = true;
            break;
          }
          default: throw new Error('Unexpected bridge operation ' + op);
        }
        window.wireless.reply(id, JSON.stringify({value}));
      }, 0);
    },
    stop() { log.live = false; },
    append() { throw new Error('A receiver must not send photos'); }
  };
}

async function openApp(t, {native = true, width = 340, remote = false} = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  const endpoint = {body: jpeg, reads: 0, frames: 0};
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({width, height: 780, hasTouch: true, isMobile: true});
  if (native) await page.evaluateOnNewDocument(installBridge, {ip, fingerprint, item});
  await page.setRequestInterception(true);
  page.on('request', async req => {
    const url = new URL(req.url());
    if (['blob:', 'data:'].includes(url.protocol)) return req.continue();
    if (url.origin !== origin || req.method() !== 'GET') {
      errors.push(req.url());
      return req.abort();
    }
    if (/^\/_live\/\d+\.jpg$/.test(url.pathname)) {
      endpoint.frames++;
      if (endpoint.hold) await endpoint.hold;
      return req.respond({status: 200, contentType: 'image/jpeg', body: preview});
    }
    if (/^\/_inbox\/[a-f0-9]{64}$/.test(url.pathname)) {
      endpoint.reads++;
      return req.respond({status: 200, contentType: 'image/jpeg', body: endpoint.body});
    }
    const file = join(web, url.pathname);
    const body = await readFile(file).catch(() => null);
    if (!body) errors.push(url.pathname);
    return req.respond({status: body ? 200 : 404, contentType: types[extname(file)], body: body || ''});
  });
  const click = selector => page.locator(selector).click();
  async function restart() {
    await page.goto(origin + '/index.html');
    await click(remote ? '.quick-tools [data-action=remote]' : '.quick-tools [data-action=wireless]');
    await page.waitForSelector('dialog.lan[open]');
    if (native && !remote) await page.waitForFunction(ip => document.querySelector('#lan-ip')?.value === ip, {}, ip);
  }
  async function fits() {
    const overflow = await page.$$eval('.lan,.lan-body,.lan-screen,.lan-tabs,.lan-card,.lan-columns', elements =>
      elements.filter(el => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth + 1)
        .map(el => [el.className, el.scrollWidth, el.clientWidth]));
    assert.deepEqual(overflow, []);
  }
  await restart();
  return {page, click, restart, fits, endpoint};
}

test('Camera requires private network consent, commits exact originals, skips duplicates after restart', async t => {
  const {page, click, restart, fits, endpoint} = await openApp(t);
  assert.equal(await page.$eval('[data-lan=start]', el => el.disabled), true);
  assert.match(await page.$eval('.lan-alert', el => el.innerText), /明文/);
  await fits();
  await click('#lan-private');
  await click('[data-lan=start]');
  await page.waitForSelector('.lan-credentials');
  assert.deepEqual(await page.$$eval('.lan-credentials b', els => els.map(el => el.textContent)),
    [ip, '2121', 'gy', '0174823915']);
  assert.deepEqual(await page.evaluate(() => receiver.starts), [{ip, mode: 'camera', privateNetwork: true, known: []}]);
  await fits();
  await page.evaluate(photo => receiver.items.push(photo), item);
  await page.waitForFunction(() => document.querySelector('#lan-inbox')?.textContent.includes('已入库 1 张')
    && receiver.removed.length === 1);
  assert.deepEqual(await page.evaluate(() => receiver.removed), [{id: item.id, imported: true, committed: true}]);
  assert.equal(endpoint.reads, 1);
  await click('[data-lan=view]');
  await page.waitForSelector('.detail .open-photo');
  assert.equal(await page.evaluate(() => receiver.live), false);
  await restart();
  const actual = await page.evaluate(async () => {
    const albums = await library.load();
    const album = albums[0], photo = album.photos[0];
    const file = await library.full(photo.id);
    return {count: albums.length, publish: album.publish, tags: album.tags, name: photo.name,
      hash: photo.receivedHash, type: file.type, bytes: Array.from(new Uint8Array(await file.arrayBuffer()))};
  });
  assert.deepEqual(actual, {count: 1, publish: 'private', tags: ['无线传图'], name: item.name,
    hash: item.id, type: item.type, bytes: Array.from(jpeg)});
  await page.evaluate(photo => receiver.items.push({...photo, name: 'RENAMED.JPG'}), item);
  await click('#lan-private');
  await click('[data-lan=start]');
  await page.waitForFunction(() => receiver.removed.length === 1 && document.querySelector('#lan-inbox')
    .innerText.includes('跳过 1'));
  assert.equal(endpoint.reads, 1);
  assert.deepEqual(await page.evaluate(async () => (await library.load()).map(a => a.photos.length)), [1]);
  await click('[data-lan=stop]');
  assert.equal(await page.$eval('#lan-private', el => el.checked), false);
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('0174823915')), false);
  await click('[data-mode=peer]');
  await click('[data-lan=start]');
  await page.waitForSelector('.lan-qr');
  assert.deepEqual(await page.evaluate(() => receiver.starts[1].known), [item.id]);
});

test('A mismatched digest leaves the native original pending, and retry can import it', async t => {
  const {page, click, endpoint} = await openApp(t);
  endpoint.body = Buffer.from(jpeg);
  endpoint.body[40] ^= 1;
  await page.evaluate(photo => receiver.items.push(photo), item);
  await click('#lan-private');
  await click('[data-lan=start]');
  await page.waitForSelector('#lan-inbox .lan-error');
  assert.match(await page.$eval('#lan-inbox .lan-error', el => el.textContent), /校验/);
  assert.deepEqual(await page.evaluate(async () => [receiver.items.length, receiver.removed.length,
    (await library.load()).length]), [1, 0, 0]);
  endpoint.body = jpeg;
  await click('[data-lan=resume]');
  await page.waitForFunction(() => receiver.removed.length === 1);
  assert.equal(endpoint.reads, 2);
  assert.deepEqual(await page.evaluate(() => receiver.removed), [{id: item.id, imported: true, committed: true}]);
});

test('Older imports without stored hashes are matched by content, and exhibition albums cannot be targets', async t => {
  const {page, click, restart, endpoint} = await openApp(t);
  await page.evaluate(async data => {
    const bytes = Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
    const file = new File([bytes], 'old.jpg', {type: 'image/jpeg'});
    await library.save({title: '已获授权', category: '人像', date: '2025-04-06', tags: [], publish: 'public'}, [file]);
  }, jpeg.toString('base64'));
  await restart();
  assert.equal(await page.$$eval('#lan-dest option', options => options.length), 1);
  assert.equal(await page.$eval('#lan-dest', el => el.value), '');
  await page.evaluate(photo => receiver.items.push(photo), item);
  await click('#lan-private');
  await click('[data-lan=start]');
  await page.waitForFunction(() => receiver.removed.length === 1);
  assert.equal(endpoint.reads, 0);
  assert.deepEqual(await page.evaluate(async () => (await library.load())
    .map(a => [a.publish, a.title, a.photos.length])), [['public', '已获授权', 1]]);
});

// Damage only the original in this test's isolated IndexedDB. Keep the thumbnail,
// album metadata and (for received photos) the original content hash.
async function damageOriginal(page, id, replacement = null) {
  await page.evaluate((id, replacement) => new Promise((resolve, reject) => {
    const request = indexedDB.open('guangyu-library');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('originals', 'readwrite');
      const files = tx.objectStore('originals');
      if (replacement === null) files.delete(id);
      else files.put(new Blob([Uint8Array.from(atob(replacement), c => c.charCodeAt(0))], {type:'image/jpeg'}), id);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }), id, replacement);
}

async function senderBatch(t, damage) {
  const {page, click, restart} = await openApp(t);
  const ids = await page.evaluate(async (base64, hash) => {
    const file = name => new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], name, {type:'image/jpeg'});
    let album = await library.save({title:'同步选片',category:'人像',date:'2026-12-29',tags:[],publish:'private'},
      [file('missing.jpg'),file('empty.jpg')]);
    album = await library.save(album,[file('changed.jpg')],null,hash);
    album = await library.save(album,[file('ok.jpg')]);
    return album.photos.map(p => p.id);
  },jpeg.toString('base64'),item.id);
  if (damage) {
    await damageOriginal(page,ids[0]);
    await damageOriginal(page,ids[1],'');
    const changed = Buffer.from(jpeg);
    changed[40] ^= 1;
    await damageOriginal(page,ids[2],changed.toString('base64'));
  }
  await restart();
  await click('[data-mode=send]');
  await page.evaluate(({ip,fingerprint}) => {
    const bridge = window.GuangyuWireless;
    const request = bridge.request;
    let parts;
    window.sent = [];
    bridge.append = encoded => {
      parts.push(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)));
      return true;
    };
    bridge.request = async (id,op,raw) => {
      if (op === 'begin') {
        parts = [];
        return wireless.reply(id,JSON.stringify({value:true}));
      }
      if (op !== 'send') return request(id,op,raw);
      const data = JSON.parse(raw);
      if (data.name === window.disconnectAt) return wireless.reply(id,JSON.stringify({error:'模拟断线'}));
      if (data.name === window.holdAt) await new Promise(resolve=>{ window.releaseSend = resolve; });
      const digest = await crypto.subtle.digest('SHA-256',await new Blob(parts).arrayBuffer());
      const hash = Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
      const mismatch = data.receivedHash && data.receivedHash !== hash;
      if (!mismatch) sent.push(data.name);
      wireless.reply(id,JSON.stringify({value:mismatch ? 'changed' : true}));
    };
    document.querySelector('#lan-host').value = ip;
    document.querySelector('#lan-fp').value = fingerprint;
    document.querySelector('#lan-pin').value = '012345';
  },{ip,fingerprint});
  await click('[data-lan=all]');
  return {page,click,ids};
}

test('Batch sender retains missing, empty and changed originals, sends intact ones and retries only the rest', async t => {
  const {page,click,ids} = await senderBatch(t,true);
  await click('[data-lan=send]');
  await page.waitForSelector('.lan-note.lan-error');
  assert.deepEqual(await page.evaluate(() => sent),['ok.jpg']);
  assert.deepEqual(await page.$$eval('[data-index][aria-pressed=true]',els => els.map(el=>el.ariaLabel)),
    ['missing.jpg','empty.jpg','changed.jpg']);
  assert.match(await page.$eval('.lan-note', el=>el.textContent),/收到 1 张.*缺失.*2 张.*校验.*1 张/);
  for (const id of ids.slice(0,3)) await damageOriginal(page,id,jpeg.toString('base64'));
  await click('[data-lan=send]');
  await page.waitForFunction(() => document.querySelector('.lan-note').textContent.includes('收到 3 张'));
  assert.deepEqual(await page.evaluate(() => sent),['ok.jpg','missing.jpg','empty.jpg','changed.jpg']);
  assert.equal(await page.$$eval('[data-index][aria-pressed=true]',els => els.length),0);
});

test('Sender stops at a disconnect or cancellation, ignoring a late acknowledgement', async t => {
  const {page,click} = await senderBatch(t,false);
  await page.evaluate(()=>{ window.disconnectAt = 'empty.jpg'; });
  await click('[data-lan=send]');
  await page.waitForSelector('.lan-note.lan-error');
  assert.match(await page.$eval('.lan-note', el=>el.textContent),/模拟断线.*收到 1 张.*保留选择/);
  assert.deepEqual(await page.evaluate(()=>sent),['missing.jpg']);
  await page.evaluate(()=>{ window.holdAt = window.disconnectAt; delete window.disconnectAt; });
  await click('[data-lan=send]');
  await page.waitForFunction(()=>!!window.releaseSend);
  await click('[data-lan=cancel]');
  await page.evaluate(()=>releaseSend());
  await page.waitForSelector('[data-lan=send]:enabled:not([hidden])');
  assert.match(await page.$eval('.lan-note',el=>el.textContent),/已取消.*保留选择/);
  assert.deepEqual(await page.evaluate(()=>sent),['missing.jpg','empty.jpg']);
  assert.deepEqual(await page.$$eval('[data-index][aria-pressed=true]',els=>els.map(el=>el.ariaLabel)),
    ['empty.jpg','changed.jpg','ok.jpg']);
});

test('A missing manual original does not block an unrelated camera JPEG', async t => {
  const {page, click, restart, endpoint} = await openApp(t);
  const oldId = await page.evaluate(async data => {
    const file = new File([Uint8Array.from(atob(data), ch => ch.charCodeAt(0))], 'old.jpg', {type: 'image/jpeg'});
    const album = await library.save({title: '旧照片', category: '人像', date: '2026-05-01', tags: [], publish: 'private'}, [file]);
    return album.photos[0].id;
  }, preview.toString('base64'));
  await damageOriginal(page, oldId);
  await restart();
  await page.evaluate(photo => receiver.items.push(photo), item);
  await click('#lan-private');
  await click('[data-lan=start]');
  await page.waitForFunction(() => receiver.removed.length || document.querySelector('#lan-inbox .lan-error'));
  assert.deepEqual(await page.evaluate(() => receiver.removed), [{id: item.id, imported: true, committed: true}]);
  assert.equal(endpoint.reads, 1);
  const photos = await page.evaluate(async () => (await library.load()).flatMap(a => a.photos));
  assert.equal(photos.length, 2);
  assert.ok(photos.some(p => p.id === oldId && !p.receivedHash));
});

async function loseReceivedOriginal({page, click, restart}, replacement) {
  await page.evaluate(photo => receiver.items.push(photo), item);
  await click('#lan-private');
  await click('[data-lan=start]');
  await page.waitForFunction(() => receiver.removed.length === 1);
  await click('[data-lan=stop]');
  const [albumId, photoId] = await page.evaluate(async () => {
    const [album] = await library.load();
    return [album.id, album.photos[0].id];
  });
  await damageOriginal(page, photoId, replacement);
  await restart();
  return [albumId, photoId];
}

for (const kind of ['same-length corruption', 'empty file']) {
  test('Wireless resend preserves a conflicting local record and imports a verified private copy: ' + kind, async t => {
    const app = await openApp(t);
    const {page, click, restart, endpoint} = app;
    const damaged = kind === 'empty file' ? Buffer.alloc(0) : Buffer.from(jpeg);
    if (damaged.length) damaged[40] ^= 1;
    const [albumId, oldId] = await loseReceivedOriginal(app, damaged.toString('base64'));
    const preflight = async () => {
      await click('[data-mode=peer]');
      await click('[data-lan=start]');
      await page.waitForSelector('.lan-qr');
      return page.evaluate(() => receiver.starts[0].known);
    };
    assert.deepEqual(await preflight(), []);
    await restart();
    const send = async () => {
      await page.evaluate(photo => receiver.items.push(photo), item);
      await click('#lan-private');
      await click('[data-lan=start]');
      await page.waitForFunction(() => receiver.removed.length || document.querySelector('#lan-inbox .lan-error'));
      assert.equal(await page.evaluate(() => receiver.removed.length), 1);
    };
    await send();
    assert.match(await page.$eval('#lan-inbox', el => el.textContent), /另存/);
    await restart();
    assert.deepEqual(await preflight(), [item.id]);
    await restart();
    await send();
    assert.equal(endpoint.reads, 2);
    const records = await page.evaluate(async () => {
      const files = [];
      for (const a of await library.load()) for (const p of a.photos) {
        const bytes = await (await library.full(p.id)).arrayBuffer();
        files.push([a.id, a.publish, p.id, Array.from(new Uint8Array(bytes))]);
      }
      return files;
    });
    assert.equal(records.length, 2);
    assert.deepEqual(records[0], [albumId, 'private', oldId, Array.from(damaged)]);
    assert.equal(records[1][1], 'private');
    assert.notEqual(records[1][2], oldId);
    assert.ok(Buffer.from(records[1][3]).equals(jpeg));
  });
}

test('Peer preflight omits a missing received original, then advertises it after repair', async t => {
  const app = await openApp(t);
  const {page, click, restart} = app;
  await loseReceivedOriginal(app);
  async function startPeer() {
    await click('[data-mode=peer]');
    await click('[data-lan=start]');
    await page.waitForSelector('.lan-qr');
    return page.evaluate(() => receiver.starts[0].known);
  }
  assert.deepEqual(await startPeer(), []);
  await page.evaluate(photo => receiver.items.push({...photo, source: 'peer'}), item);
  await page.waitForFunction(() => receiver.removed.length === 1);
  assert.deepEqual(await page.evaluate(() => receiver.removed), [{id: item.id, imported: true, committed: true}]);
  await restart();
  assert.deepEqual(await startPeer(), [item.id]);
});

test('Camera resend repairs the original in place, retaining the inbox on integrity or storage failure', async t => {
  const app = await openApp(t);
  const {page, click, restart, endpoint} = app;
  const ids = await loseReceivedOriginal(app);
  endpoint.body = Buffer.from(jpeg);
  endpoint.body[40] ^= 1;
  await page.evaluate(photo => receiver.items.push({...photo, name: 'RENAMED.JPG'}), item);
  await click('#lan-private');
  await click('[data-lan=start]');
  await page.waitForFunction(() => receiver.removed.length || document.querySelector('#lan-inbox .lan-error'));
  assert.deepEqual(await page.evaluate(() => [receiver.items.length, receiver.removed.length]), [1, 0]);
  endpoint.body = jpeg;
  // Abort the first real write even though this time the incoming JPEG is valid.
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = transaction.apply(this, args);
      if (tx.mode === 'readwrite' && tx.objectStoreNames.contains('originals')) {
        IDBDatabase.prototype.transaction = transaction;
        queueMicrotask(() => { tx.abort(); window.writeAborted = true; });
      }
      return tx;
    };
  });
  await click('[data-lan=resume]');
  await page.waitForFunction(() => window.writeAborted && document.querySelector('#lan-inbox .lan-error'));
  assert.deepEqual(await page.evaluate(() => [receiver.items.length, receiver.removed.length]), [1, 0]);
  await click('[data-lan=resume]');
  await page.waitForFunction(() => receiver.removed.length === 1);
  assert.deepEqual(await page.evaluate(() => receiver.removed), [{id: item.id, imported: true, committed: true}]);
  await restart();
  const actual = await page.evaluate(async () => {
    const albums = await library.load();
    const records = albums.flatMap(a => a.photos.map(p => [a.id, p.id]));
    const file = await library.full(records[0][1]);
    return {records, bytes: Array.from(new Uint8Array(await file.arrayBuffer()))};
  });
  assert.deepEqual(actual.records, [ids]);
  assert.ok(Buffer.from(actual.bytes).equals(jpeg));
});

test('Phone and tablet pairing QR carries the LAN address and certificate fingerprint, with separate PIN', async t => {
  const {page, click, fits} = await openApp(t, {width: 320});
  await click('[data-mode=peer]');
  await click('[data-lan=start]');
  await page.waitForSelector('.lan-qr');
  assert.equal(await page.$eval('.lan-code strong', el => el.textContent), '017 534');
  const payload = await page.$eval('.lan-qr', img => {
    const bytes = Uint8Array.from(atob(img.src.split(',')[1]), ch => ch.charCodeAt(0));
    return photoQR.scan(new Blob([bytes], {type: 'image/png'}));
  });
  assert.equal(payload, 'GY1|' + ip + '|' + fingerprint);
  assert.equal(await page.evaluate(() => receiver.starts[0].mode), 'peer');
  await fits();
  await page.setViewport({width: 1280, height: 800, hasTouch: true, isMobile: true});
  await fits();
  await click('[data-lan=stop]');
  assert.equal(await page.evaluate(() => receiver.live), false);
  assert.equal(await page.$('.lan-qr'), null);
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('017534')), false);
});

test('Web preview explains the missing native receiver and remains usable offline', async t => {
  const {page, fits, endpoint} = await openApp(t, {native: false});
  assert.match(await page.$eval('.lan-alert', el => el.textContent), /Android/);
  assert.equal(await page.$('[data-lan=start]'), null);
  await fits();
  assert.equal(await page.evaluate(() => window.handleAndroidBack()), true);
  assert.equal(await page.$('dialog.lan'), null);
  assert.equal(endpoint.reads, 0);
});

test('Live review advances at the end, preserves zoom, and Back leaves the receiver running', async t => {
  const {page, click, endpoint} = await openApp(t,{width:1100});
  await click('#lan-private');
  await click('[data-lan=start]');
  await page.waitForSelector('.lan-credentials');
  async function shoot(n) {
    const width = 310+n;
    endpoint.body = await sharp(jpeg).resize(width).jpeg().toBuffer();
    await page.evaluate(photo=>receiver.items.push(photo), {
      ...item, name:'DSC00'+n+'.JPG', size:endpoint.body.length,
      id:createHash('sha256').update(endpoint.body).digest('hex')
    });
    await page.waitForFunction(n=>receiver.removed.length===n,{},n);
  }
  await shoot(1);
  await click('[data-frame="0"]');
  await shoot(2);
  await page.waitForFunction(()=>document.querySelector('.viewer-name').textContent==='DSC002.JPG');
  await click('.viewer-zoom');
  await shoot(3);
  assert.equal(await page.$eval('.viewer-count',x=>x.textContent),'2 / 3');
  assert.ok(await page.$('.viewer-enlarged'));
  await page.evaluate(()=>handleAndroidBack());
  assert.equal(await page.$('.viewer-shell'),null);
  assert.equal(await page.evaluate(()=>receiver.live),true);
  await page.evaluate(()=>handleAndroidBack());
  assert.equal(await page.evaluate(()=>receiver.live),false);
});

test('Camera picker shares Nikon FTP guidance and requests only the selected official app or settings', async t => {
  const {page, click, fits} = await openApp(t, {width: 320});
  assert.equal(await page.$eval('#camera-model', el => el.value), 'sony');
  await page.select('#camera-model', 'nikon');
  await click('.lan-guide summary');
  const guide = await page.$eval('.lan-guide', el => el.innerText);
  for (const text of ['连接到 FTP 服务器', '2121', 'PASV', '主文件夹']) assert.ok(guide.includes(text), guide);
  await fits();
  await click('[data-mode=remote]');
  assert.equal(await page.$eval('#camera-model', el => el.value), 'nikon');
  assert.match(await page.$eval('[data-destination=nikon]', el => el.innerText), /SnapBridge/);
  await fits();
  const destinations = ['nikon', 'nikon-store', 'bluetooth', 'wifi', 'sony', 'sony-store'];
  for (const destination of destinations) {
    if (destination === 'sony') {
      await page.select('#camera-model', 'sony');
      assert.equal(await page.$('[data-remote=connect]'), null);
      assert.match(await page.$eval('[data-destination=sony]', el => el.innerText), /Creators/);
    }
    await click('[data-destination=' + destination + ']');
  }
  await page.waitForFunction(() => receiver.launched.length === 6);
  assert.deepEqual(await page.evaluate(() => receiver.launched), destinations.map(destination => ({destination})));
  await click('[data-remote=ftp]');
  await page.waitForSelector('#lan-private');
  assert.equal(await page.$eval('#camera-model', el => el.value), 'sony');
  assert.match(await page.$eval('.lan-guide', el => el.textContent), /自动 FTP 传输/);
  assert.deepEqual(await page.evaluate(() => [receiver.starts.length, receiver.connects.length]), [0, 0]);
});

async function pairNikon(page, click) {
  await click('[data-remote=gateway]');
  await page.waitForFunction(() => document.querySelector('#remote-ip').value === '192.168.1.1');
  await click('[data-remote=connect]');
  await page.waitForSelector('.remote-code');
  assert.equal(await page.$eval('.remote-code', el => el.textContent), '0582');
  assert.deepEqual(await page.evaluate(() => receiver.connects.at(-1)), {ip: '192.168.1.1', pair: true});
  assert.deepEqual(await page.evaluate(() => [receiver.confirmations, receiver.frames, receiver.shots.length]), [0, 0, 0]);
  assert.equal(await page.$('[data-remote=shoot]'), null);
  assert.ok(await page.$$eval('.lan-tabs button', buttons => buttons.every(button => button.disabled)));
}

test('Nikon can claim an identical JPEG already staged by a peer without importing unrelated files', async t => {
  const {page, click, endpoint} = await openApp(t, {remote: true});
  await pairNikon(page, click);
  await click('[data-remote=confirm]');
  await page.waitForSelector('[data-remote=shoot]:enabled');
  await page.evaluate(photo => receiver.items.push(
    {...photo, id:'0'.repeat(64)}, {...photo, source:'peer', name:'PEER.JPG'}
  ), item);
  await click('#remote-copy');
  await click('[data-remote=shoot]');
  await page.waitForFunction(() => /已保存|待入库/.test(document.querySelector('#remote-status').textContent));
  assert.deepEqual(await page.evaluate(() => receiver.removed), [{id:item.id, imported:true, committed:true}]);
  assert.deepEqual(await page.evaluate(() => receiver.items.map(p => p.id)), ['0'.repeat(64)]);
  assert.equal(endpoint.reads, 1);
  assert.equal(await page.evaluate(() => receiver.shots.length), 1);
});

test('Nikon confirmation and a decoded live frame gate the shutter, one exposure imports the original privately', async t => {
  const {page, click, fits, endpoint} = await openApp(t, {remote: true});
  await pairNikon(page, click);
  let release;
  endpoint.hold = new Promise(resolve => { release = resolve; });
  try {
    await click('[data-remote=confirm]');
    await page.waitForFunction(() => receiver.frames === 1);
    assert.equal(await page.evaluate(() => receiver.confirmations), 1);
    assert.equal(await page.$eval('[data-remote=shoot]', el => el.disabled), true);
    assert.equal(await page.$('.remote-image img'), null);
  } finally { release(); }
  await page.waitForSelector('[data-remote=shoot]:enabled');
  assert.equal(await page.$eval('.remote-image img', img => img.naturalWidth), 160);
  assert.ok(endpoint.frames >= 1);
  assert.equal(await page.$eval('#remote-copy', el => el.checked), false);
  await fits();
  await click('[data-remote=grid]');
  assert.equal(await page.$eval('.remote-grid', el => el.hidden), false);
  await page.select('#remote-delay', '10');
  await click('[data-remote=shoot]');
  await page.waitForSelector('[data-remote=shoot][aria-label="取消倒计时"]');
  assert.ok(Number(await page.$eval('#remote-count', el => el.textContent)) > 0);
  await click('[data-remote=shoot]');
  assert.equal(await page.$eval('#remote-count', el => el.textContent), '');
  assert.deepEqual(await page.evaluate(() => receiver.shots), []);

  await page.select('#remote-delay', '0');
  await click('#remote-focus');
  await click('#remote-copy');
  // A second tap during the first command must have no effect.
  await page.$eval('[data-remote=shoot]', button => { button.click(); button.click(); });
  await page.waitForFunction(() => document.querySelector('#remote-status').textContent.includes('已保存'));
  assert.deepEqual(await page.evaluate(() => receiver.shots), [{autofocus: true, download: true}]);
  assert.deepEqual(await page.evaluate(() => receiver.removed), [{id: item.id, imported: true, committed: true}]);
  assert.equal(endpoint.reads, 1);
  const saved = await page.evaluate(async () => {
    const albums = await library.load(), photo = albums[0].photos[0];
    const file = await library.full(photo.id);
    return {publish: albums[0].publish, hash: photo.receivedHash, bytes: Array.from(new Uint8Array(await file.arrayBuffer()))};
  });
  assert.equal(saved.publish, 'private');
  assert.equal(saved.hash, item.id);
  assert.equal(createHash('sha256').update(Buffer.from(saved.bytes)).digest('hex'), item.id);
  await page.waitForSelector('[data-remote=shoot]:enabled');
  await click('[data-remote=stop]');
  assert.equal(await page.evaluate(() => receiver.live), false);
  assert.equal(await page.$('.remote-monitor'), null);
  assert.ok(await page.$$eval('.lan-tabs button', buttons => buttons.every(button => !button.disabled)));
  await click('[data-lan=close]');
  await page.waitForSelector('.open-album');
  assert.equal(await page.$('dialog.lan'), null);
});

test('Rejecting pairing, Android Back and leaving the foreground stop Nikon without extra shutter commands', async t => {
  const {page, click, fits, endpoint} = await openApp(t, {remote: true, width: 1180});
  await pairNikon(page, click);
  await click('[data-remote=stop]');
  assert.deepEqual(await page.evaluate(() => [receiver.live, receiver.confirmations, receiver.frames]), [false, 0, 0]);
  await pairNikon(page, click);
  await click('[data-remote=confirm]');
  await page.waitForSelector('[data-remote=shoot]:enabled');
  await fits();
  await click('[data-remote=shoot]');
  await page.waitForSelector('[data-remote=shoot]:enabled');
  assert.deepEqual(await page.evaluate(() => receiver.shots), [{autofocus: false, download: false}]);
  assert.equal(endpoint.reads, 0);
  assert.deepEqual(await page.evaluate(() => library.load()), []);
  await page.select('#remote-delay', '10');
  await click('[data-remote=shoot]');
  assert.equal(await page.evaluate(() => window.handleAndroidBack()), true);
  assert.equal(await page.$eval('#remote-count', el => el.textContent), '');
  assert.equal(await page.evaluate(() => receiver.live), true);
  await click('[data-remote=shoot]');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await page.$('.remote-monitor'), null);
  assert.match(await page.$eval('.lan-note', el => el.textContent), /断开/);
  assert.deepEqual(await page.evaluate(() => [receiver.live, receiver.connects.length, receiver.shots.length]),
    [false, 2, 1]);
});

test('Cancelling QR image selection leaves the transfer screen open', async t => {
  const {page,click}=await openApp(t);
  await click('.lan-tabs [data-mode=send]');
  const [picker]=await Promise.all([page.waitForFileChooser(),click('.lan-scan')]);
  await picker.cancel();
  assert.ok(await page.$('dialog.lan[open] #lan-scan'));
  await page.evaluate(()=>handleAndroidBack());
  assert.equal(await page.$('dialog.lan[open]'),null);
});

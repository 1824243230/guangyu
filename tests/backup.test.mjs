import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { crc32 } from 'node:zlib';
import { setTimeout as sleep } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const web = fileURLToPath(new URL('../web/', import.meta.url));
const origin = 'https://appassets.androidplatform.net';
const source = join(web,'assets/photos/p1-1.webp');
const marker = 'guangyu.restore.pending';
let browser;
before(async () => { browser = await puppeteer.launch({executablePath,args:['--no-sandbox']}); });
after(async () => browser?.close());

async function setup(t) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  await page.setViewport({width:360,height:660,hasTouch:true,isMobile:true});
  await page.setRequestInterception(true);
  page.on('request', async req => {
    const url = new URL(req.url());
    if (['blob:','data:'].includes(url.protocol)) return req.continue();
    if (url.origin !== origin) {
      errors.push(req.url());
      return req.abort();
    }
    if (url.pathname === '/') return req.respond({contentType:'text/html;charset=utf-8',body:`<!DOCTYPE html>
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <link rel="icon" href="data:,"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="backup.css">
      <script src="icons.js"></script><script src="library.js"></script><script src="backup.js"></script>
      <input type="file" id="photo">`});
    return req.respond({contentType:url.pathname.endsWith('.css') ? 'text/css' : 'application/javascript',
      body:await readFile(join(web,url.pathname))});
  });
  await page.evaluateOnNewDocument(() => {
    window.studioStore = records => new Promise((resolve,reject) => {
      const request = indexedDB.open('gy-studio',1);
      request.onupgradeneeded = () => request.result.createObjectStore('items',{keyPath:'id'});
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('items',records ? 'readwrite' : 'readonly');
        const items = tx.objectStore('items');
        if (records) {
          items.clear();
          records.forEach(r=>items.add(r));
        }
        const all = items.getAll();
        tx.oncomplete = () => { db.close(); resolve(all.result); };
        tx.onabort = () => reject(tx.error);
      };
    });
    // Mimic the asynchronous, bounded chunk acknowledgements of the Android SAF bridge.
    const reply = status => setTimeout(() => window.backup.nativeResult(status),0);
    window.GuangyuBackup = {
      begin(size) { this.remaining = size; this.chunks = []; reply(this.cancel ? 'cancelled' : 'ready'); },
      write(data) {
        if (data.length > 262144) throw Error('oversized chunk');
        this.remaining -= atob(data).length;
        this.chunks.push(data);
        reply(this.fail ? 'error' : this.remaining ? 'next' : 'saved');
      },
      abort() { this.aborted = true; }
    };
  });
  await page.goto(origin);
  assert.equal(await page.evaluate(() => window.backup.ready),true);
  await (await page.$('#photo')).uploadFile(source);
  await page.evaluate(async () => {
    const file = document.querySelector('#photo').files[0];
    const info = {title:'甲 <img src=invalid>',date:'2026-05-10',category:'漫展',tags:['展会'],
      lens:'50mm',exposure:'f/1.8',role:'测试',publish:'blocked'};
    const a = await library.save(info, [file,file]);
    const b = await library.save({...info,title:'乙'},[file]);
    const trashed = a.photos[0].id;
    await library.recycle(a.id, [trashed], [trashed]);
    const person = 'person-'+'a'.repeat(32);
    await studioStore([{type:'person',id:person,name:'阿月'}, {id:'image-'+person,blob:file},
      {type:'flags',id:'idea-state',done:[],favorites:['pick-1']}]);
    const canvas = document.createElement('canvas');
    const src = canvas.toDataURL('image/webp');
    const prefs = {profile:{name:'夏日',intro:'海边',samples:true}, scene:'snow',layout:'magazine',power:false,
      picks:[{id:b.photos[0].id,title:'合影',caption:'第二天'}],likes:[b.id],albumOrder:[b.id,a.id],
      backdrop:{src,x:30,y:70,blur:3,brightness:105},guard:{salt:'DO_NOT_EXPORT',hash:'secret'},
      card:{name:'小陈',mode:'auto',avatar:src,channels:[{mode:'upload',picture:src,clean:false}]},
      showcase:{delay:5,shuffle:true,awake:true,mark:false}};
    for (const [key,value] of Object.entries(prefs)) localStorage.setItem('gy:'+key, JSON.stringify(value));
    backup.open(id => { window.opened = id; });
  });
  await page.waitForSelector('[data-backup=export]:enabled');
  return page;
}

async function status(page, part) {
  await page.waitForFunction(text => document.querySelector('.bk-status')?.textContent.includes(text),{},part);
}
async function exportArchive(page) {
  await page.click('[data-backup=export]');
  await status(page,'备份已保存');
  const parts = await page.evaluate(() => GuangyuBackup.chunks);
  assert.ok(parts.length > 1);
  const file = Buffer.from(parts.join(''),'base64');
  assert.equal(file.toString('ascii',0,8),'GYBAK001');
  assert.ok(!file.includes('DO_NOT_EXPORT'));
  return file;
}
async function select(page, bytes) {
  await page.evaluate(base64 => {
    const input = document.querySelector('#backup-file');
    const transfer = new DataTransfer();
    const binary = Uint8Array.from(atob(base64),char => char.charCodeAt(0));
    transfer.items.add(new File([binary],'<photo>.gybk',{type:'application/octet-stream'}));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  },bytes.toString('base64'));
  await page.waitForSelector('dialog.backup-shell:not([aria-busy])');
}
function modify(file, mutate) {
  const end = 16 + file.readUInt32LE(8);
  const metadata = JSON.parse(file.toString('utf8',16,end));
  mutate(metadata);
  const bytes = Buffer.from(JSON.stringify(metadata));
  const header = Buffer.from(file.subarray(0,16));
  header.writeUInt32LE(bytes.length,8);
  header.writeUInt32LE(crc32(bytes),12);
  return Buffer.concat([header,bytes,file.subarray(end)]);
}

test('storage and exact duplicates exclude trash, escape text, and support Android back and opening albums', async t => {
  const page = await setup(t);
  const overview = await page.$eval('.bk-overview',el => el.textContent);
  assert.match(overview,/2 本相册 · 2 张照片/);
  assert.match(overview,/回收站/);
  assert.equal(await page.$eval('.bk-content',el => el.scrollWidth === el.clientWidth),true);
  await page.click('[data-backup=duplicates]');
  await page.waitForSelector('.bk-group');
  assert.equal(await page.$$eval('.bk-photo',rows=>rows.length),2);
  assert.ok(!await page.$('img[src=invalid]'));
  assert.ok(await page.evaluate(() => backup.back()));
  await page.click('[data-backup=duplicates]');
  await page.waitForSelector('button.bk-photo');
  await page.click('button.bk-photo');
  assert.match(await page.evaluate(()=>window.opened),/^album-/);
  assert.equal(await page.evaluate(()=>backup.back()),false);
});

test('Missing originals in albums and trash are identified without hiding intact data or writing a broken backup', async t => {
  const page = await setup(t);
  const intact = await exportArchive(page);
  await page.evaluate(async () => {
    backup.back();
    const albums = await library.load();
    const [t] = await library.trash();
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('guangyu-library');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('originals', 'readwrite');
        const originals = tx.objectStore('originals');
        for (const album of albums) originals.put(new Blob([]), album.photos[0].id);
        originals.delete(t.album.photos[0].id);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
    GuangyuBackup.chunks = [];
    backup.open();
  });
  await page.waitForSelector('[data-backup=export]:enabled');
  const summary = await page.$eval('.bk-overview', el => ({
    total: el.querySelector('strong').textContent,
    sizes: [...el.querySelectorAll('.bk-sizes b')].map(el=>el.textContent),
    parts: [...el.querySelectorAll('[data-portion]')].map(el=>Number(el.dataset.portion)),
    text: el.textContent
  }));
  await page.click('[data-backup=export]');
  await page.waitForSelector('dialog.backup-shell:not([aria-busy])');
  const message = await page.$eval('.bk-status', el=>el.textContent);
  assert.notEqual(summary.total,'0 B', JSON.stringify({summary,message}));
  assert.notEqual(summary.sizes[0],'0 B');
  assert.notEqual(summary.sizes[1],'0 B');
  assert.ok(Math.abs(summary.parts.reduce((sum,n)=>sum+n,0)-100)<.001);
  assert.match(summary.text,/缺失.*3 张/);
  assert.match(summary.text,/甲 <img src=invalid>/);
  assert.match(summary.text,/回收站.*p1-1.webp/);
  assert.equal(await page.$('.bk-content img[src=invalid]'),null);
  assert.match(message,/原图/);
  assert.deepEqual(await page.evaluate(()=>GuangyuBackup.chunks),[]);
  await page.click('[data-backup=duplicates]');
  await page.waitForSelector('.bk-summary');
  assert.equal(await page.$('.bk-group'), null);
  assert.match(await page.$eval('.bk-summary', el=>el.textContent), /跳过.*2 张/);
  await page.click('[data-backup=back]');
  // The user can still recover from an earlier complete archive.
  await select(page,intact);
  await page.waitForSelector('[data-backup=confirm]');
});

test('round trip restores original bytes, trash, studio and settings only after confirmation, retaining the device lock', async t => {
  const page = await setup(t);
  const file = await exportArchive(page);
  await page.evaluate(async () => {
    for (const album of await library.load()) await library.remove(album.id);
    for (const trash of await library.trash()) await library.purge(trash.id);
    await studioStore([]);
    localStorage.clear();
    localStorage.setItem('gy:guard','"destination"');
    localStorage.setItem('other','keep');
  });
  await select(page,file);
  await page.waitForSelector('[data-backup=confirm]');
  assert.equal(await page.evaluate(async () => (await library.load()).length),0);
  assert.equal(await page.evaluate(() => backup.back()),true);
  assert.equal(await page.evaluate(async () => (await library.trash()).length),0);
  await select(page,file);
  await Promise.all([page.waitForNavigation(),page.click('[data-backup=confirm]')]);
  const result = await page.evaluate(async () => {
    const albums = await library.load(), trash = await library.trash();
    const original = await library.full(albums[0].photos[0].id);
    const studio = await studioStore();
    return {
      ready:await backup.ready, albums:albums.length, lens:albums[0].lens, publish:albums[0].publish,
      trash:trash[0].positions, liked:trash[0].liked.includes(trash[0].album.photos[0].id),
      scene:JSON.parse(localStorage.getItem('gy:scene')),lock:localStorage.getItem('gy:guard'),
      card:JSON.parse(localStorage.getItem('gy:card')).channels[0].mode,
      person:studio.find(v=>v.type==='person').name, bytes:studio.find(v=>v.blob).blob.size,
      other:localStorage.getItem('other'),power:localStorage.getItem('gy:power'),
      crcData:Array.from(new Uint8Array(await original.arrayBuffer()))
    };
  });
  const bytes = await readFile(source);
  assert.deepEqual(Buffer.from(result.crcData),bytes);
  delete result.crcData;
  assert.deepEqual(result,{ready:true,albums:2,lens:'50mm',publish:'blocked',trash:[0],liked:true,scene:'snow',
    lock:'"destination"',card:'upload',person:'阿月',bytes:bytes.length,other:'keep',power:'false'});
});

test('malformed payloads and checksummed hostile manifests cannot reach the replacement step', async t => {
  const page = await setup(t);
  const archive = await exportArchive(page);
  const damaged = Buffer.from(archive);
  damaged[damaged.length - 1] ^= 1;
  for (const file of [damaged,archive.subarray(0,20),
    modify(archive, data => { data.albums[0].id = 'album-"><img src=x>'; }),
    modify(archive, data => { data.prefs['gy:guard'] = '"overwrite"'; }),
    modify(archive, data => { data.prefs['gy:card'] = '{"name":"A","mode":"auto","avatar":"https://invalid"}'; }),
    modify(archive, data => { data.trash[0].sequence = data.trash[0].deletedAt - 1; }),
    modify(archive, data => { data.trash[0].sequence = Number.MAX_SAFE_INTEGER; }),
    modify(archive, data => { data.trash[0].deletedAt = Number.MAX_SAFE_INTEGER; }),
    modify(archive, data => { data.originals.pop(); })]) {
    await select(page,file);
    assert.ok(!await page.$('[data-backup=confirm]'));
    await status(page,'未更改本机数据');
  }
  assert.equal(await page.evaluate(async () => (await library.load()).length),2);
  assert.match(await page.evaluate(()=>localStorage.getItem('gy:guard')),/DO_NOT_EXPORT/);
});

test('Backup preserves recycle order after a clock adjustment without replacing the visible date', async t => {
  const page = await setup(t);
  const archive = await exportArchive(page);
  const adjusted = modify(archive, data => {
    data.trash[0].sequence = data.trash[0].deletedAt + 86400001;
  });
  await select(page,adjusted);
  await Promise.all([page.waitForNavigation(),page.click('[data-backup=confirm]')]);
  const order = await page.evaluate(async () => {
    const [entry] = await library.trash();
    await library.recycle(entry.album.id);
    const [recent,earlier] = await library.trash();
    return [recent.whole, earlier.id===entry.id, recent.sequence-earlier.sequence, earlier.sequence-earlier.deletedAt];
  });
  assert.deepEqual(order,[true,true,1,86400001]);
});

test('simulated final database write failure rolls back all previously changed settings and studio records', async t => {
  const page = await setup(t);
  const archive = await exportArchive(page);
  await page.evaluate(async () => {
    await library.remove((await library.load())[0].id);
    localStorage.setItem('gy:scene','"maple"');
    await studioStore([{id:'person-'+'b'.repeat(32),type:'person',name:'保留'}]);
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'albums') throw new DOMException('Disk full','QuotaExceededError');
      return add.apply(this,args);
    };
  });
  await select(page,archive);
  await page.click('[data-backup=confirm]');
  await status(page,'已保留原有数据');
  const state = await page.evaluate(async key => [(await library.load()).length,(await library.trash()).length,
    localStorage.getItem('gy:scene'), (await studioStore())[0].name,localStorage.getItem(key)],marker);
  assert.deepEqual(state,[1,1,'"maple"','保留',null]);
});

test('cancel and failed native output leave controls usable and never signal success', async t => {
  const page = await setup(t);
  await page.evaluate(() => { GuangyuBackup.cancel = true; });
  await page.click('[data-backup=export]');
  await status(page,'已取消导出');
  await page.evaluate(() => { GuangyuBackup.cancel = false; GuangyuBackup.fail = true; });
  await page.click('[data-backup=export]');
  await status(page,'备份写入失败');
  assert.equal(await page.evaluate(()=>GuangyuBackup.aborted),true);
  assert.ok(await page.$('[data-backup=import]:enabled'));
});

test('the browser fallback downloads a .gybk file accepted by the real file input', async t => {
  const page = await setup(t);
  const dir = await mkdtemp(join(tmpdir(),'guangyu-backup-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const cdp = await page.createCDPSession();
  await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
  await page.evaluate(() => { delete window.GuangyuBackup; });
  await page.click('[data-backup=export]');
  await status(page,'已提交备份下载');
  let name;
  for (let i=0; i<50 && !name; i++) {
    name = (await readdir(dir)).find(n=>n.endsWith('.gybk'));
    if (!name) await sleep(50);
  }
  assert.ok(name);
  await (await page.$('#backup-file')).uploadFile(join(dir,name));
  await page.waitForSelector('[data-backup=confirm]');
  await page.setViewport({width:1024,height:600,hasTouch:true,isMobile:true});
  assert.equal(await page.$eval('.bk-content',el => el.scrollWidth === el.clientWidth),true);
  await Promise.all([page.waitForNavigation(),page.click('[data-backup=confirm]')]);
  await rm(join(dir,name));
  const expected = await readFile(source);
  assert.equal(await page.evaluate(async () => {
    const photo = (await library.load())[0].photos[0];
    return (await (await library.full(photo.id)).arrayBuffer()).byteLength;
  }),expected.length);
});

test('restart after interrupted restore rolls back the auxiliary stores before normal startup', async t => {
  const page = await setup(t);
  await page.evaluate(async key => {
    const prefs = {'gy:scene':'"film"'};
    const studio = [{type:'person',id:'person-'+'b'.repeat(32),name:'初始'}];
    localStorage.setItem(key,'1');
    await new Promise((resolve,reject) => {
      const request = indexedDB.open('guangyu-library',2);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('originals','readwrite');
        tx.objectStore('originals').add({prefs,studio},key);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
    });
  },marker);
  // A successful rollback clears the marker and requests another reload.
  // Wait for a document that *started* clean before reading the restored stores.
  await page.evaluateOnNewDocument(key => {
    window.pendingAtStart = localStorage.getItem(key) !== null;
  }, marker);
  await page.reload();
  await page.waitForFunction(key => window.pendingAtStart === false && window.backup &&
    !localStorage.getItem(key),{},marker);
  const result = await page.evaluate(async () => [await backup.ready,localStorage.getItem('gy:scene'),
    (await studioStore())[0].name,(await library.load()).length,(await library.trash()).length]);
  assert.deepEqual(result,[true,'"film"','初始',2,1]);
});

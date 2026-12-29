import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const script = await readFile(new URL('../web/library.js', import.meta.url), 'utf8');
const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();

test('Offline album persistence, thumbnails, edits, rollback and cleanup', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'guangyu-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', req => req.respond({ contentType: 'text/html', body: '<input type="file">' }));
  await page.goto('https://appassets.androidplatform.net/index.html');
  await page.addScriptTag({ content: script });
  assert.deepEqual(await page.evaluate(() => library.load()), []);

  const original = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#09f' } })
    .withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const path = join(folder, '旅行.jpg');
  await writeFile(path, original);
  await (await page.$('input')).uploadFile(path);
  const fields = { title: '旅行', category: '风景', date: '2026-06-01', tags: ['夏日'] };
  const { album, progress } = await page.evaluate(async details => {
    const progress = [];
    const files = [...document.querySelector('input').files];
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = transaction.apply(this,args);
      if (tx.mode === 'readwrite') window.writeDurability = tx.durability;
      return tx;
    };
    const album = await library.save(details, files, (n, total) => progress.push([n, total]));
    return { album, progress };
  }, fields);
  assert.equal(await page.evaluate(()=>window.writeDurability),'strict');
  assert.deepEqual(progress, [[1, 1]]);
  const [first] = album.photos;
  assert.match(album.id, /^[a-zA-Z0-9-]+$/);
  assert.match(first.id, /^[a-zA-Z0-9-]+$/);
  assert.deepEqual([first.name, first.width, first.height], ['旅行.jpg', 1200, 1600]);

  // Deleting the source verifies that the database owns an independent copy.
  await rm(path);
  const immediate = await page.evaluate(async id=>[...new Uint8Array(await (await library.full(id)).arrayBuffer())],first.id);
  assert.deepEqual(Buffer.from(immediate), original);
  await page.reload();
  await page.addScriptTag({ content: script });
  const restored = await page.evaluate(async () => {
    const [saved] = await library.load();
    const image = new Image();
    image.src = saved.photos[0].thumb;
    await image.decode();
    const blob = await library.full(saved.photos[0].id);
    return { size: [image.naturalWidth, image.naturalHeight], bytes: [...new Uint8Array(await blob.arrayBuffer())] };
  });
  assert.deepEqual(restored.size, [510, 680]);
  assert.deepEqual(Buffer.from(restored.bytes), original);

  const renamed = { ...fields, id: album.id, title: '夏日旅行' };
  const edited = await page.evaluate(details => library.save(details, []), renamed);
  assert.equal(edited.title, renamed.title);
  assert.equal(edited.photos[0].id, first.id);

  await assert.rejects(page.evaluate(async details => {
    const source = await library.full((await library.load())[0].photos[0].id);
    await library.save(details, [new File([source], 'ok.jpg'), new File(['bad'], 'bad.jpg')]);
  }, { ...renamed, title: '不应写入' }), /无法读取照片/);

  // Force an error after one original has already been queued for writing.
  await assert.rejects(page.evaluate(async details => {
    const source = await library.full((await library.load())[0].photos[0].id);
    const add = IDBObjectStore.prototype.add;
    let calls = 0;
    IDBObjectStore.prototype.add = function (...args) {
      if (++calls === 2) throw new DOMException('full', 'QuotaExceededError');
      return add.apply(this, args);
    };
    try {
      await library.save(details, [new File([source], 'a.jpg'), new File([source], 'b.jpg')]);
    } finally {
      IDBObjectStore.prototype.add = add;
    }
  }, { ...renamed, title: '不应写入' }), /空间不足/);
  assert.deepEqual(await page.evaluate(() => library.load()), [edited]);

  const photos = await page.evaluate(async details => {
    const source = await library.full((await library.load())[0].photos[0].id);
    await Promise.all(['a', 'b'].map(name => library.save(details, [new File([source], name)])));
    return (await library.load())[0].photos;
  }, renamed);
  assert.equal(new Set(photos.map(p => p.id)).size, 3);
  const chosen = photos[2].id;
  const cover = await page.evaluate((id, photo) => library.cover(id, photo), album.id, chosen);
  assert.equal(cover.photos[0].id, chosen);
  await assert.rejects(page.evaluate(id => library.cover(id, 'missing'), album.id), /照片不存在/);
  const remainder = await page.evaluate((id, photo) => library.remove(id, photo), album.id, chosen);
  assert.deepEqual(remainder.photos, photos.slice(0, 2));
  await assert.rejects(page.evaluate(id => library.full(id), chosen), /原图不存在/);
  const last = await page.evaluate(async details => {
    const photo = (await library.load())[0].photos[0];
    const source = await library.full(photo.id);
    const copy = await library.save(details, [new File([source], 'last.jpg')]);
    return library.remove(copy.id, copy.photos[0].id);
  }, fields);
  assert.equal(last, null);
  assert.equal(await page.evaluate(id => library.remove(id), album.id), null);
  assert.deepEqual(await page.evaluate(() => library.load()), []);
  const count = await page.evaluate(() => new Promise(resolve => {
    const request = indexedDB.open('guangyu-library');
    request.onsuccess = () => {
      const tx = request.result.transaction('originals');
      tx.objectStore('originals').count().onsuccess = event => resolve(event.target.result);
    };
  }));
  assert.equal(count, 0);
});

test('Consent, reordering, recycle groups, safe restoration and permanent cleanup', async t => {
  const browser = await puppeteer.launch({executablePath, args:['--no-sandbox']});
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', req => req.respond({contentType:'text/html',body:'<html></html>'}));
  await page.goto('https://appassets.androidplatform.net/index.html');
  await page.addScriptTag({content:script});
  const a = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    const blob = await new Promise(resolve=>canvas.toBlob(resolve));
    window.files = ['1','2','3'].map(n=>new File([blob],n+'.png',{type:'image/png'}));
    return library.save({ title:'夏',tags:[], date:'2026-12-14',category:'漫展',role:'晴奈',ip:'蓝天' },files);
  });
  assert.equal(a.publish,'private');
  assert.equal(a.role,'晴奈');
  const [x,y,z] = a.photos.map(p=>p.id);
  const sorted = await page.evaluate(async (a,ids)=>{
    await library.save({...a,publish:'public'});
    return library.reorder(a.id,ids);
  },a,[y,x,z]);
  assert.equal(sorted.publish,'public');
  assert.deepEqual(sorted.photos.map(p=>p.id),[y,x,z]);
  await assert.rejects(page.evaluate((a,ids)=>library.reorder(a.id,ids),a,[y,y,z]),/排序/);
  const two = await page.evaluate((a,ids)=>library.recycle(a.id,ids,ids),a,[y,z]);
  assert.equal(two.photos[0].id,x);
  const [removed] = await page.evaluate(()=>library.trash());
  assert.deepEqual(removed.liked,[y,z]);
  const restored = await page.evaluate(id=>library.restore(id),removed.id);
  assert.deepEqual(restored.photos.map(p=>p.id),[y,x,z]);
  assert.equal(restored.publish,'private');
  assert.equal(await page.evaluate((a)=>library.recycle(a.id),a),null);
  assert.equal((await page.evaluate(()=>library.load())).length,0);
  const [whole] = await page.evaluate(()=>library.trash());
  assert.ok(whole.whole);
  const again=await page.evaluate(id=>library.restore(id),whole.id);
  assert.equal(again.role,'晴奈');
  const appended=await page.evaluate(a=>library.save({...a,publish:'public'},files.slice(0,1)),again);
  assert.equal(appended.publish,'private');
  await page.evaluate(async a=>{
    await library.recycle(a.id);
    await library.purge((await library.trash())[0].id);
  },a);
  assert.deepEqual(await page.evaluate(()=>library.trash()),[]);
  await assert.rejects(page.evaluate(id=>library.full(id),x),/原图不存在/);
});

test('Restoring a received original requires its private album, original ID and matching transfer digest', async t => {
  const browser = await puppeteer.launch({executablePath,args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', req=>req.respond({contentType:'text/html', body:'<html></html>'}));
  await page.goto('https://appassets.androidplatform.net/index.html');
  await page.addScriptTag({content:script});
  const {album,photo,hash} = await page.evaluate(async () => {
    const blob = await new Promise(resolve=>document.createElement('canvas').toBlob(resolve));
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
      b=>b.toString(16).padStart(2,'0')).join('');
    window.file = new File([blob],'DSC1.png',{type:blob.type});
    const album = await library.save({title:'接收',publish:'private',tags:[]},[file],null,hash);
    const photo = album.photos[0];
    await new Promise((resolve,reject)=>{
      const req=indexedDB.open('guangyu-library');
      req.onsuccess=()=>{
        const tx=req.result.transaction('originals','readwrite');
        tx.objectStore('originals').delete(photo.id);
        tx.oncomplete=()=>{req.result.close(); resolve();};
        tx.onabort=()=>reject(tx.error);
      };
    });
    return {album,photo,hash};
  });
  const repair=(digest=hash)=>page.evaluate((a,p,h)=>library.repairOriginal(a,p,h,file),album.id,photo.id,digest);
  await assert.rejects(repair('0'.repeat(64)),/照片记录/);
  await page.evaluate(a=>library.save({...a,publish:'public'}),album);
  await assert.rejects(repair(),/私密相册/);
  await assert.rejects(page.evaluate(id=>library.full(id),photo.id),/原图不存在/);
  await page.evaluate(a=>library.save({...a,title:'新标题'}),album);
  const fixed=await repair();
  assert.equal(fixed.title,'新标题');
  assert.deepEqual(fixed.photos,[photo]);
  // Even a second writer holding an old snapshot cannot replace the original.
  await assert.rejects(repair());
  assert.equal(await page.evaluate(async id=>(await library.full(id)).size===file.size,photo.id),true);
});

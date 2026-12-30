import assert from 'node:assert/strict';
import {globSync} from 'node:fs';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {homedir,tmpdir} from 'node:os';
import {basename,extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {after,before,test} from 'node:test';
import {setTimeout as sleep} from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';
import {makeDng} from './raw-fixture.mjs';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(),'.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const web = fileURLToPath(new URL('../web/',import.meta.url));
const origin = 'https://appassets.androidplatform.net';
const types = {'.html':'text/html','.js':'application/javascript','.css':'text/css',
  '.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.jpg':'image/jpeg',
  '.DNG':'image/x-adobe-dng'};
const example = join(web,'assets/photos/p1-1.webp');
const large = join(web,'assets/photos/p1-2.webp');
let browser,dir,jpeg;
before(async () => {
  browser = await puppeteer.launch({executablePath,args:['--no-sandbox']});
  dir = await mkdtemp(join(tmpdir(),'guangyu-photos-'));
  jpeg = join(dir,'海风 02.jpg');
  await sharp(example).withExif({IFD0:{Artist:'Guangyu'}}).jpeg().toFile(jpeg);
});
after(async () => {
  await browser?.close();
  if (dir) await rm(dir,{recursive:true,force:true});
});

// Keep the real app, photo importer and IndexedDB. Capture only the outgoing Android bridge calls.
function installBridge(album) {
  localStorage.setItem('gy:motion','false');
  if (album===null) return;
  const log = window.sink = {started:[],saved:[],failAt:0,pause:false,cancel:false};
  let current;
  window.GuangyuPhotos = {
    album:()=>album,
    abort(){current=null;},
    request(id,op,raw) {
      const input=JSON.parse(raw);
      const reply = result => queueMicrotask(()=>photoExport.reply(id,JSON.stringify(result)));
      if (op==='begin') {
        if (current) throw new Error('Overlapping exports');
        current={...input,chunks:[]};
        log.started.push(input.name);
      } else if (op==='append') {
        if (log.started.length===log.failAt) return reply({error:'设备空间不足'});
        current.chunks.push(input.data);
      } else if (op==='finish') {
        const finish=()=>{
          if (!log.cancel) log.saved.push(current);
          current=null;
          reply({value:log.cancel?'cancelled':'saved'});
          log.cancel=false;
        };
        if (log.pause) {log.pause=false; log.release=finish;}
        else finish();
        return;
      } else throw new Error(op);
      reply({value:true});
    }
  };
}

async function open(t,album=true) {
  const context=await browser.createBrowserContext({downloadBehavior:{policy:'allow',downloadPath:join(dir,'downloads')}});
  const page=await context.newPage(),errors=[];
  t.after(async()=>{await context.close();assert.deepEqual(errors,[]);});
  page.setDefaultTimeout(8000);
  const resize=(width,height)=>page.setViewport({width,height,isMobile:true,hasTouch:true});
  await resize(390,844);
  page.on('pageerror',e=>errors.push(e.message));
  await page.evaluateOnNewDocument(installBridge,album);
  await page.setRequestInterception(true);
  page.on('request',async req=>{
    const url=new URL(req.url());
    if (['blob:','data:'].includes(url.protocol)) return req.continue();
    if (url.origin!==origin || req.method()!=='GET') {
      errors.push(url.href);
      return req.abort();
    }
    const body=await readFile(join(web,url.pathname)).catch(()=>null);
    if (!body) errors.push(url.pathname);
    return req.respond({status:body?200:404,contentType:types[extname(url.pathname)],body:body||''});
  });
  await page.goto(origin+'/index.html');
  const click=selector=>page.locator(selector).click();
  const action=name=>click('[data-export='+name+']');
  const back=async()=>assert.equal(await page.evaluate(()=>handleAndroidBack()),true);
  async function upload(...files) {
    await click('.import');
    await (await page.waitForSelector('#files')).uploadFile(...files);
    await click('#submit');
    await page.waitForSelector('.detail .open-photo');
    assert.equal(await page.$$eval('.open-photo',els=>els.length),files.length);
  }
  async function batch(excludeLast=false) {
    await click('[data-action=manage]');
    await click('[data-action=batch]');
    assert.equal(await page.$eval('[data-action=batch-save]',el=>el.disabled),true);
    await click('[data-action=select-all]');
    if (excludeLast) await click('.photo-card:last-child [data-select-photo]');
    await click('[data-action=batch-save]');
  }
  async function result(count) {
    await page.waitForSelector('dialog.photo-export[data-saved="'+count+'"] [data-export=done]',{visible:true});
  }
  async function originals(...files) {
    const saved=await page.evaluate(()=>sink.saved);
    assert.equal(saved.length,files.length);
    for (const [i,path] of files.entries()) {
      const original=await readFile(path);
      const {name,size,type,chunks}=saved[i];
      assert.equal(name,basename(path));
      assert.equal(type,types[extname(path)]);
      assert.equal(size,original.length);
      const copy=Buffer.concat(chunks.map(text=>Buffer.from(text,'base64')));
      assert.ok(copy.equals(original),'Original bytes preserved for '+name);
    }
  }
  return {page,resize,click,action,back,upload,batch,result,originals};
}

test('Viewer saves the current original in chunks and returns to the same photo after rotation',async t=>{
  const {page,resize,click,action,back,upload,result,originals}=await open(t);
  await upload(jpeg,large);
  await click('.open-photo');
  await click('.viewer-next');
  await click('.viewer-save');
  await back();
  assert.ok(await page.$('.viewer-shell[open]'));
  assert.deepEqual(await page.evaluate(()=>sink.started),[]);
  await click('.viewer-save');
  for (const [width,height] of [[320,640],[844,390],[1280,800]]) {
    await resize(width,height);
    const fits=await page.evaluate(()=>['dialog.photo-export','.viewer-save','[data-export=confirm]'].every(selector=>{
      const el=document.querySelector(selector), r=el.getBoundingClientRect();
      return r.width>0 && r.left>=-1 && r.right<=innerWidth+1 && el.scrollWidth<=el.clientWidth+1
        && r.height>0 && r.top>=-1 && r.bottom<=innerHeight+1;
    }));
    assert.ok(fits,'layout at '+width);
  }
  await page.keyboard.press('ArrowLeft');
  await action('confirm');
  await result(1);
  await originals(large);
  assert.ok(await page.evaluate(()=>sink.saved[0].chunks.length>1));
  await action('done');
  assert.equal(await page.$eval('.viewer-name',e=>e.textContent),basename(large));
  await back();
  assert.equal(await page.$$eval('.open-photo',els=>els.length),2);
});

test('Mixed RAW and JPEG imports show a decoded preview and export the untouched original bytes',async t=>{
  const {page,click,action,upload,batch,result,originals}=await open(t);
  page.setDefaultTimeout(15000);
  const raw = join(dir,'烟花夜.DNG');
  await writeFile(raw,makeDng(2048,1536));
  await upload(raw,jpeg);
  assert.equal(await page.$$eval('.raw-badge',badges=>badges.length),1);
  await click('.open-photo');
  await page.waitForFunction(()=>document.querySelector('.viewer-image')?.naturalWidth > 680);
  assert.match(await page.$eval('.viewer-size',node=>node.textContent),/2048 × 1536/);
  await click('.viewer-back');
  await batch();
  assert.match(await page.$eval('.pe-photo span',el=>el.textContent),/RAW/);
  await action('confirm');
  await result(2);
  await originals(raw,jpeg);
  assert.match(await page.$eval('#pe-info',el=>el.textContent),/所选位置.*系统相册/);
  await action('done');
  await assert.rejects(page.evaluate(async () => {
    const album = (await library.load())[0];
    const valid = await library.full(album.photos[1].id);
    await library.save(album,[new File([valid],'copy.jpg'),new File(['bad'],'bad.nef')]);
  }),/bad\.nef/);
  assert.equal(await page.evaluate(async ()=>(await library.load())[0].photos.length),2);
});

test('Entire bundled album exports original WebP files offline',async t=>{
  const {click,action,result,originals}=await open(t);
  await click('[data-album=p1]');
  await click('[data-action=manage]');
  await click('[data-action=save-album]');
  await action('confirm');
  await result(2);
  await originals(example,large);
});

test('A missing original never falls back to exporting a thumbnail',async t=>{
  const {page,action,upload,batch,result}=await open(t);
  await upload(jpeg);
  await batch();
  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('guangyu-library');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction('originals','readwrite');
      tx.objectStore('originals').clear();
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>reject(tx.error);
    };
  }));
  await action('confirm');
  await result(0);
  assert.deepEqual(await page.evaluate(()=>sink.started),[]);
  assert.ok(await page.$('[data-export=retry]'));
});

test('Batch retry saves only selected photos without duplicating a completed JPEG',async t=>{
  const {page,action,upload,batch,result,originals}=await open(t);
  await upload(jpeg,large,example);
  await batch(true);
  await page.evaluate(()=>{sink.failAt=2;});
  await action('confirm');
  await result(1);
  await originals(jpeg);
  await action('retry');
  await result(2);
  await originals(jpeg,large);
  await action('done');
  assert.equal(await page.$$eval('.open-photo',els=>els.length),3);
});

test('Stopping a batch lets the current file finish and leaves the rest untouched',async t=>{
  const {page,action,upload,batch,result,originals}=await open(t);
  await upload(large,jpeg);
  await batch();
  await page.evaluate(()=>{sink.pause=true;});
  await action('confirm');
  await page.waitForFunction(()=>!!sink.release);
  await action('cancel');
  await page.evaluate(()=>sink.release());
  await result(1);
  assert.deepEqual(await page.evaluate(()=>sink.started),[basename(large)]);
  await originals(large);
});

test('Cancelling an older Android file picker stops the batch without reporting success',async t=>{
  const {page,action,upload,batch,result,originals}=await open(t,false);
  await upload(jpeg,large);
  await batch();
  await page.evaluate(()=>{sink.cancel=true;});
  await action('confirm');
  await result(0);
  await originals();
  assert.deepEqual(await page.evaluate(()=>sink.started),[basename(jpeg)]);
  await action('retry');
  await result(2);
  await originals(jpeg,large);
});

test('Web preview downloads the imported JPEG with its original metadata and bytes',async t=>{
  const {page,click,action,upload}=await open(t,null);
  await upload(jpeg);
  await click('.open-photo');
  await click('.viewer-save');
  await action('confirm');
  await page.waitForSelector('[data-export=done]',{visible:true});
  const path=join(dir,'downloads',basename(jpeg));
  let copy;
  for (let i=0;i<80 && !copy;i++) {
    copy=await readFile(path).catch(()=>null);
    if (!copy) await sleep(50);
  }
  assert.ok(copy?.equals(await readFile(jpeg)));
});

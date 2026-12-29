import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {globSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {after, before, test} from 'node:test';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const web = fileURLToPath(new URL('../web/', import.meta.url));
const bytes = await sharp(join(web, 'assets/photos/s1-1.webp')).resize(80).jpeg().toBuffer();
const item = {id:createHash('sha256').update(bytes).digest('hex'), size:bytes.length,
  source:'camera', type:'image/jpeg', name:'new.jpg'};
let browser;
before(async () => { browser = await puppeteer.launch({executablePath,args:['--no-sandbox']}); });
after(async () => browser?.close());

// Real IDB and JPEG encoding. Delay native callbacks so successive taps can overlap.
async function setup(t, scripts) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  t.after(async () => { await context.close(); assert.deepEqual(errors,[]); });
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (req.url().startsWith('blob:')) return req.continue();
    if (req.url().endsWith(item.id)) return req.respond({contentType:item.type,body:bytes});
    return req.respond({contentType:'text/html', body:'<!doctype html><body></body>'});
  });
  await page.goto('https://appassets.androidplatform.net/');
  await page.evaluate(()=>{
    window.icon = ()=>'';
    window.Worker = undefined;
    window.GuangyuWireless = {
      stop(){},
      request(id,op,raw) {
        const payload = JSON.parse(raw);
        const reply = value=>wireless.reply(id,JSON.stringify({value}));
        if (op==='addresses') return reply([{ip:'192.168.1.7',name:'wlan0'}]);
        if (op==='state') return reply({items:inbox});
        if (op==='start') { window.finishStart = ()=>reply({ip:payload.ip}); return; }
        if (op!=='remove') throw new Error(op);
        removals.push(payload.id);
        setTimeout(()=>{
          window.inbox = inbox.filter(row=>row.id!==payload.id);
          reply(true);
        },30);
      }
    };
    window.removals = [];
    window.click = selector=>document.querySelector(selector).click();
  });
  for (const script of ['library', ...scripts]) await page.addScriptTag({path:join(web,script+'.js')});
  return page;
}

async function openInbox(t, items=[item]) {
  const page = await setup(t,['remote','wireless']);
  await page.evaluate(async items=>{
    window.inbox = items;
    const file = await new Promise(resolve=>document.createElement('canvas').toBlob(resolve));
    const old = await library.save({title:'试拍',category:'人像',tags:[],publish:'private'},
      [new File([file],'old.png',{type:file.type})]);
    const albums = [old];
    wireless.open({albums,updateAlbum:album=>{ albums[0]=album; },date:'2026-12-29'});
  },items);
  await page.waitForSelector('[data-lan=resume]');
  return page;
}

test('An album that just received an original offers the same photos for sending without reopening', async t=>{
  const page = await openInbox(t);
  await page.select('#lan-dest',await page.$eval('#lan-dest option:last-child',el=>el.value));
  await page.evaluate(()=>click('[data-lan=resume]'));
  await page.waitForSelector('[data-mode=send]:enabled');
  const result = await page.evaluate(()=>{
    click('[data-mode=send]');
    click('[data-lan=all]');
    return [document.querySelector('#lan-source').innerText,document.querySelector('#lan-total').innerText,
      ...Array.from(document.querySelectorAll('.lan-grid [aria-pressed=true]'),el=>el.ariaLabel)];
  });
  assert.deepEqual(result,['试拍（2）','已选 2 / 2','old.png','new.jpg']);
});

test('Repeated confirmation of a pending removal leaves the following original available', async t=>{
  const page = await openInbox(t,[{...item,id:'b'.repeat(64),name:'first.jpg'},item]);
  await page.evaluate(()=>{
    const button = document.querySelector('[data-lan=discard]');
    button.click(); button.click(); button.click();
  });
  await page.waitForFunction(()=>inbox.length===1);
  assert.deepEqual(await page.evaluate(()=>removals),['b'.repeat(64)]);
  await page.waitForSelector('[data-lan=resume]');
  assert.match(await page.$eval('#lan-inbox',el=>el.innerText),/new\.jpg/);
});

test('A failed scan cannot reuse the last recipient and PIN', async t=>{
  const page = await openInbox(t);
  await page.evaluate(()=>{
    click('[data-mode=send]');
    window.photoQR = {scan:async file=>file.name==='A'?'GY1|192.168.1.9|'+'A'.repeat(64):null};
    window.scan = name=>{
      const input = document.querySelector('#lan-scan');
      const list = new DataTransfer();
      list.items.add(new File(['test'],name));
      input.files = list.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    };
    scan('A');
  });
  await page.waitForFunction(()=>document.querySelector('#lan-host').value==='192.168.1.9');
  await page.evaluate(()=>{ document.querySelector('#lan-pin').value='123456'; scan('B'); });
  await page.waitForSelector('.lan-note.lan-error');
  assert.deepEqual(await page.$$eval('#lan-device,#lan-host,#lan-fp,#lan-pin',els=>els.map(e=>e.value??e.innerText)),
    ['','','','']);
});

test('An interrupted receiver start locks the destination and requires fresh network consent', async t=>{
  const page = await openInbox(t);
  const locked = await page.evaluate(()=>{
    click('#lan-private');
    click('[data-lan=start]');
    const locked = ['#lan-dest','#lan-ip','#lan-private'].map(key=>document.querySelector(key).disabled);
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    finishStart();
    return locked;
  });
  assert.deepEqual(locked,[true,true,true]);
  await page.waitForSelector('[data-mode=send]:enabled');
  assert.ok(await page.$('#lan-private:not(:checked):enabled'));
  assert.ok(await page.$('[data-lan=start]:disabled'));
});

async function edit(t) {
  const page = await setup(t,['develop-color','develop-optics','develop-creative','develop-io','develop']);
  await page.evaluate(id=>{
    const photos = ['one','two'].map(name=>({name,src:'/_inbox/'+id}));
    develop.open({photos,onAlbum:()=>{},date:'2026-12-29'});
    click('[data-do=suggest]');
  },item.id);
  await page.waitForSelector('[data-do=save]:enabled');
  return page;
}

test('Saving only one JPEG does not dismiss the unsaved batch, saving both does', async t=>{
  const page = await edit(t);
  await page.evaluate(()=>{ developIO.exportFile = async ()=>'已导出'; });
  for (const last of [false,true]) {
    await page.evaluate(()=>{ click('[data-do=save]'); click('[data-do=file]'); });
    await page.waitForSelector('.dv-overlay[hidden]');
    await page.evaluate(()=>develop.back());
    if (!last) {
      assert.ok(await page.$('[data-do=resume]'));
      await page.evaluate(()=>{ click('[data-do=resume]'); click('[data-do=next]'); });
      await page.waitForSelector('[data-do=save]:enabled');
    }
  }
  assert.equal(await page.$('.dv-shell'),null);
});

test('Removing the only saved copy of a recipe restores the unsaved changes prompt', async t=>{
  const page = await edit(t);
  await page.evaluate(()=>{
    click('[data-do=recipe]');
    document.querySelector('#dv-name').value='临时';
    click('[data-do=store]');
    click('[data-tool=recipe]');
    click('[data-remove-recipe]');
    click('[data-do=delete]');
    develop.back();
  });
  assert.ok(await page.$('[data-do=resume]'));
});

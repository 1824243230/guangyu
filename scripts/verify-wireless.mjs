// Exercise the packaged WebView UI with two isolated libraries and simulated native bridges.
// Socket tests are run separately by android-build.sh.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {globSync} from 'node:fs';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {extname, join} from 'node:path';
import {homedir, tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';
const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const browser = await puppeteer.launch({executablePath,args:['--no-sandbox','--disable-background-timer-throttling']});
const host = 'https://appassets.androidplatform.net';
const mime = {'.js':'application/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp',
  '.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const errors = [], files = new Map(), queue = new Map();
const tmp = await mkdtemp(join(tmpdir(),'gy-wireless-'));
const fp = '20AB12CFFEDC4567'.repeat(4);
const ip = '192.168.43.28';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const resource = path => {
  if (!files.has(path)) files.set(path,execFileSync('unzip',['-p','dist/Guangyu.apk','assets'+path],{maxBuffer:4e6}));
  return files.get(path);
};
const fixture = await sharp(resource('/assets/photos/s2-1.webp')).resize(1200,800).jpeg().toBuffer();
async function device(width,height) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  await page.setViewport({width,height,deviceScaleFactor:1,hasTouch:true,isMobile:true});
  page.on('pageerror', e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>{
    const url = new URL(r.url());
    if (['blob:','data:'].includes(url.protocol)) return r.continue();
    if (url.origin!==host) { errors.push(r.url()); return r.abort(); }
    if (url.pathname.startsWith('/_live/')) return r.respond({contentType:'image/jpeg',body:fixture});
    if (url.pathname.startsWith('/_inbox/')) {
      const file = queue.get(url.pathname.split('/').pop());
      return r.respond({contentType:file.type,body:file.bytes});
    }
    return r.respond({contentType:mime[extname(url.pathname)],body:resource(url.pathname)});
  });
  let attempt=0, frame=0;
  await page.exposeFunction('nativeMock', (op,payload,chunks)=>{
    const data=JSON.parse(payload);
    if (op==='gateway') return '192.168.1.1';
    if (op==='connect') return {code:'0327'};
    if (op==='confirm') return {shutter:true,download:true,autofocus:true};
    if (op==='frame') return '_live/'+(++frame)+'.jpg';
    if (op==='addresses') return [{ip,name:'wlan0'}];
    if (op==='start') return data.mode==='camera'?{ip,port:2121,user:'gy',password:'4823159061'}:{ip,fingerprint:fp,pin:'012345'};
    if (op==='state') return {seconds:1750,items:[...queue.values()].map(({bytes,...x})=>x),message:'等待连接'};
    if (op==='begin') return true;
    if (op==='send') {
      assert.equal(data.ip,ip);
      assert.equal(data.fingerprint,fp);
      assert.equal(data.pin,'012345');
      if (++attempt===1) throw new Error('测试断线');
      const bytes=Buffer.concat(chunks.map(s=>Buffer.from(s,'base64')));
      const id=hash(bytes);
      queue.set(id,{id,bytes,size:bytes.length,type:'image/webp',source:'peer',name:data.name});
      return true;
    }
    if (op==='remove') return queue.delete(data.id);
    throw new Error(op);
  });
  await page.evaluateOnNewDocument(()=>{
    Object.defineProperty(navigator,'userAgent',{value:navigator.userAgent+' GuangyuCapture/1'});
    let parts=[];
    window.GuangyuWireless = {
      async request(id,op,payload) {
        if (op==='begin') parts=[];
        try { wireless.reply(id,JSON.stringify({value:await nativeMock(op,payload,parts)})); }
        catch(e) { wireless.reply(id,JSON.stringify({error:e.message})); }
      },
      stop(){}, append(chunk){parts.push(chunk);return chunk.length<=262144;}
    };
    localStorage.setItem('gy:motion','false');
  });
  await page.goto(host+'/index.html');
  await page.waitForSelector('.hero');
  return page;
}
try {
  await mkdir('dist/preview',{recursive:true});
  const tablet=await device(1280,900);
  await tablet.click('[data-action=wireless]');
  await tablet.waitForSelector('#lan-ip option[value="192.168.43.28"]');
  await tablet.select('#camera-model','nikon');
  await tablet.click('summary');
  await tablet.screenshot({path:'dist/preview/tablet-nikon.png'});
  await tablet.click('[data-mode=remote]');
  await tablet.waitForFunction(()=>document.querySelector('[data-mode=remote]').getAttribute('aria-pressed')==='true');
  await new Promise(resolve=>setTimeout(resolve,230));
  await tablet.screenshot({path:'dist/preview/tablet-remote.png'});
  await tablet.click('[data-remote=gateway]');
  await tablet.waitForFunction(()=>document.querySelector('#remote-ip').value);
  await tablet.click('[data-remote=connect]');
  await tablet.waitForSelector('[data-remote=confirm]');
  await tablet.click('[data-remote=confirm]');
  await tablet.waitForSelector('.remote-image img');
  await tablet.click('[data-remote=grid]');
  await tablet.evaluate(()=>document.querySelector('.remote-hud b').textContent='Z50II · 模拟取景演示');
  await tablet.screenshot({path:'dist/preview/tablet-viewfinder.png'});
  for (const [width,height] of [[393,852],[852,393],[320,720],[1280,900]]) {
    await tablet.setViewport({width,height,hasTouch:true,isMobile:true});
    await tablet.waitForFunction(()=>document.querySelector('.remote-image img')?.clientWidth>80);
    const fits=await tablet.evaluate(()=>{
      const shutter=document.querySelector('.remote-shutter').getBoundingClientRect();
      const area=document.querySelector('.lan-body');
      return shutter.right<=innerWidth && shutter.bottom<=innerHeight && area.scrollWidth<=area.clientWidth+1;
    });
    assert.ok(fits,'Remote shutter visible at '+width+' × '+height);
    if (width===393) await tablet.screenshot({path:'dist/preview/phone-viewfinder.png'});
  }
  await tablet.click('[data-remote=stop]');
  await tablet.click('[data-mode=camera]');
  await tablet.waitForFunction(()=>!document.querySelector('.lan-guide').open);
  await tablet.select('#camera-model','sony');
  await tablet.click('#lan-private');
  await tablet.click('[data-lan=start]');
  await tablet.waitForSelector('.lan-credentials');
  await tablet.click('summary');
  await tablet.screenshot({path:'dist/preview/tablet-camera.png'});
  await tablet.click('[data-lan=stop]');
  await tablet.click('[data-mode=peer]');
  await tablet.waitForFunction(()=>!document.querySelector('[data-lan=start]').disabled);
  await tablet.click('[data-lan=start]');
  await tablet.waitForSelector('.lan-qr');
  await tablet.screenshot({path:'dist/preview/tablet-pair.png'});
  const qr=await tablet.$eval('.lan-qr',img=>img.src);
  await writeFile(join(tmp,'code.png'), Buffer.from(qr.split(',')[1],'base64'));
  const phone=await device(393,873);
  const files=['p1-1','p2-1','p3-1','s1-1'].map(name=>resource('/assets/photos/'+name+'.webp'));
  await phone.evaluate(async list=>{
    const files=list.map((src,i)=>new File([Uint8Array.from(atob(src),x=>x.charCodeAt(0))],'DSC0000'+i+'.webp',{type:'image/webp'}));
    await library.save({title:'樱花外拍',tags:[],category:'人像',date:'2026-04-01'},files);
  },files.map(f=>f.toString('base64')));
  await phone.reload();
  await phone.waitForSelector('[data-action=wireless]');
  await phone.click('[data-action=wireless]');
  await phone.click('[data-mode=send]');
  await phone.click('[data-index="0"]');
  await phone.click('[data-index="2"]');
  await (await phone.$('#lan-scan')).uploadFile(join(tmp,'code.png'));
  await phone.waitForFunction(()=>document.querySelector('#lan-device').textContent.includes('已识别'));
  await phone.type('#lan-pin','012345');
  await phone.evaluate(()=>document.activeElement.blur());
  await phone.screenshot({path:'dist/preview/phone-send.png'});
  await phone.click('[data-lan=send]');
  await phone.waitForSelector('.lan-note.lan-error');
  assert.match(await phone.$eval('.lan-note',x=>x.textContent),/测试断线/);
  assert.equal(await phone.$$eval('[data-index][aria-pressed=true]',x=>x.length),2);
  await phone.click('[data-lan=send]');
  await phone.waitForFunction(()=>document.querySelector('.lan-note').textContent.includes('收到 2 张'));
  await tablet.bringToFront();
  await tablet.waitForFunction(()=>document.querySelector('#lan-inbox').textContent.includes('已入库 2 张'));
  const received=await tablet.evaluate(async()=>{
    const [a]=await library.load();
    const photos=[];
    for (const p of a.photos) {
      const blob=await library.full(p.id);
      const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
      photos.push(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''));
    }
    return [a.publish,...photos];
  });
  assert.deepEqual(received,['private',hash(files[0]),hash(files[2])]);
  assert.equal(queue.size,0);
  await tablet.click('[data-lan=view]');
  await tablet.waitForSelector('main.detail');
  assert.deepEqual(errors,[]);
  console.log('APK UI · simulated pairing and live view in four viewports, camera settings, QR, PIN, send retry, two original photos and private album passed');
} finally {
  await browser.close();
  await rm(tmp,{recursive:true,force:true});
}

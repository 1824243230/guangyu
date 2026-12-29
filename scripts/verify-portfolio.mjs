// From the actual APK, take an offline portfolio from one origin to another.
// Both contexts are ephemeral, with original AI demo photos used as fixtures.
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';

const apk = 'dist/Guangyu.apk';
const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const host='https://appassets.androidplatform.net';
const types={'.js':'application/javascript','.css':'text/css','.html':'text/html',
  '.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png'};
const cache=new Map();
const errors=[];
const tmp=await mkdtemp(join(tmpdir(),'gy-migrate-'));
const browser=await puppeteer.launch({executablePath,args:['--no-sandbox']});
const pathOf=name=>resolve('web/assets/photos/'+name+'.webp');
await mkdir('dist/preview',{recursive:true});
async function device(width,height) {
  const context=await browser.createBrowserContext(), page=await context.newPage();
  await page.setViewport({width,height,isMobile:true,hasTouch:true});
  await page.setRequestInterception(true);
  page.setDefaultTimeout(6500);
  page.on('pageerror', e=>errors.push(e.message));
  page.on('request',r=>{
    const url=new URL(r.url());
    if (['data:','blob:'].includes(url.protocol)) return r.continue();
    const type=types[extname(url.pathname)];
    if (!type||url.origin!==host||url.pathname.includes('..')) {
      errors.push(url.href);return r.abort();
    }
    const path='assets'+url.pathname;
    if (!cache.has(path)) cache.set(path,execFileSync('unzip',['-p',apk,path],{maxBuffer:2500000}));
    return r.respond({contentType:type,body:cache.get(path)});
  });
  await page.goto(host+'/index.html');
  await page.waitForSelector('.hero');
  const click=async selector=>{
    const node=await page.waitForSelector(selector,{visible:true});
    await node.evaluate(el=>{
      const r=el.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2;
      if (!el.contains(document.elementFromPoint(x,y))) el.scrollIntoView({block:'center',inline:'nearest'});
    });
    await page.locator(selector).click();
  };
  const fill=(selector,value)=>page.locator(selector).fill(value);
  const back=()=>page.evaluate(()=>handleAndroidBack());
  const wait=selector=>page.waitForSelector(selector);
  const shot=async label=>{
    await page.evaluate(()=>document.fonts.ready);
    await new Promise(resolve=>setTimeout(resolve,240));
    const dimensions=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
    assert.equal(dimensions[0],dimensions[1],label);
    await page.screenshot({path:'dist/preview/'+(width<720?'phone':'tablet')+'-'+label+'.png'});
  };
  return {page,click,fill,back,wait,shot};
}
async function examine({page,click,back,wait,shot}) {
  await wait('.masterpieces .master-item');
  assert.equal(await page.$$eval('.masterpieces .master-item',els=>els.length),5);
  await page.waitForFunction(()=>!document.querySelector('#toast.show'));
  await shot('portfolio');
  await click('[data-action=curate]');
  await shot('curate');
  await click('[data-action=exhibit]');
  await page.locator('[name=signature]').fill('晴野');
  await shot('exhibit-setup');
  await click('.show-setup [type=submit]');
  await wait('.show-stage img');
  await shot('exhibit');
  assert.match(await page.$eval('.show-count',el=>el.textContent),/5/);
  assert.match(await page.$eval('.show-watermark',el=>el.textContent),/晴野/);
  assert.ok(!await page.$('[data-show=card]'));
  assert.ok(!await page.$eval('.show-shell',el=>el.innerText.includes('仅本人')));
  await back();
  await back();
  await click('[data-action=ideas]');
  await wait('[data-st=pose]');
  await shot('ideas');
  await click('[data-st=group][data-key=guides]');
  assert.equal(await page.$$eval('.st-study',els=>els.length),60);
  await shot('guides');
  const phone=await page.evaluate(()=>innerWidth<720);
  await click('[data-st=pose][data-key='+(phone?'pose-scmask':'pose-scheart')+']');
  await wait('.st-pose .st-guide-art');
  await shot('pose');
  await back();
  for (const action of ['favorite','done']) {
    const control='[data-st='+action+'][data-key=pose-scmask]';
    if (phone) await click(control);
    await wait(control+'[aria-pressed=true]');
  }
  await click('[data-st=tab][data-key=jobs]');
  await wait('.st-job');
  await shot('jobs');
  assert.match(await page.$eval('.st-job',el=>el.innerText),/DSC_1240/);
  await back();
  await click('.avatar');
  await click('[data-action=backup]');
  await wait('[data-backup=export]');
  await shot('backup');
}
try {
  const phone=await device(393,852);
  const {page,click,fill,back,wait}=phone;
  await click('[data-action=remote]');
  await wait('#camera-model');
  await page.select('#camera-model','nikon');
  await back();
  await click('[data-action=theme]');
  await click('[data-scene-choice=snow]');
  await click('.open-card');
  await fill('#card-form [name=name]','晴野');
  await fill('#card-form [name=gear]','α7 IV · 85mm F1.8');
  await fill('#card-form [name=contact]','hello@example.com');
  await fill('#card-form [name=style]','日系写真 · Cosplay');
  await click('[data-card=save]');
  await wait('.card-shell[data-mode=show]');
  await back();
  await click('.import');
  await (await wait('#files')).uploadFile(...['p1-2','s1-1','p3-1','p2-2','p4-1','s3-2'].map(pathOf));
  await fill('#albumTitle','四季印象');
  await page.select('[name=publish]','public');
  await click('#submit');
  await wait('[data-action=manage]');
  await click('.open-photo');
  await click('.viewer-edit');
  await click('[data-do=suggest]');
  await click('[data-do=recipe]');
  await fill('#dv-name','灯光人像');
  await click('[data-do=store]');
  const recipes=await page.evaluate(()=>localStorage['gy:recipes']);
  assert.equal(JSON.parse(recipes)[0].values.glow,55);
  await back();
  await back();
  await click('[data-action=manage]');
  await click('[data-action=batch]');
  await click('[data-action=select-all]');
  await click('.photo-card:last-child [data-select-photo]');
  await click('[data-action=batch-pick]');
  await click('.brand');
  await click('[data-action=curate]');
  await click('[data-caption]');
  await fill('[name=workTitle]','落樱来信');
  await fill('[name=caption]','四月的光，停在伞沿');
  await click('#submit');
  await back();
  await click('[data-action=light]');
  await click('[data-preset="5"]');
  await click('[data-l=save]');
  await fill('.lt-save input','现场镜面光');
  await click('.lt-save [type=submit]');
  const lights=await page.evaluate(()=>localStorage['gy:lights']);
  const lighting=JSON.parse(lights)[0];
  assert.equal(lighting.name,'现场镜面光');
  await back();
  await click('[data-action=jobs]');
  await click('[data-st=create][data-key=job]');
  await fill('.st-form [name=name]','小鹿');
  await fill('.st-form [name=role]','樱之使者');
  await fill('.st-form [name=files]','DSC_1240 – 1286');
  await fill('.st-form [name=contact]','仅本人查看');
  await page.select('.st-form [name=light]',lighting.id);
  await page.select('.st-form [name=stage]','修图中');
  await click('.st-form button[type=submit]');
  await wait('.st-job');
  await back();
  await examine(phone);
  await page.evaluate(()=>{
    window.GuangyuBackup={
      begin(n){ this.n=n;this.out=[];setTimeout(()=>backup.nativeResult('ready'),0); },
      write(str){this.out.push(str);this.n-=atob(str).length;setTimeout(()=>backup.nativeResult(this.n?'next':'saved'),0);},
      abort(){throw new Error('backup aborted');}
    };
  });
  await click('[data-backup=export]');
  await page.waitForFunction(()=>document.querySelector('.bk-status').textContent.includes('已保存'));
  const file=join(tmp,'photos.gybk');
  const chunks=await page.evaluate(()=>GuangyuBackup.out);
  await writeFile(file,Buffer.concat(chunks.map(c=>Buffer.from(c,'base64'))));
  console.log('Exported album, selections, captions, card and private workbench from phone');
  const tablet=await device(1280,800);
  await tablet.click('.avatar');
  await tablet.click('[data-action=backup]');
  await tablet.wait('[data-backup=import]');
  await (await tablet.wait('#backup-file')).uploadFile(file);
  await tablet.click('[data-backup=confirm]');
  await tablet.wait('.hero');
  await examine(tablet);
  const check=await tablet.page.evaluate(async()=>{
    const a=(await library.load())[0];
    const original=await library.full(a.photos[0].id);
    return {name:photoCard.name(),scene:document.documentElement.dataset.scene,
      caption:JSON.parse(localStorage['gy:picks'])[0].caption,original:[...new Uint8Array(await original.arrayBuffer())]};
  });
  assert.deepEqual(Buffer.from(check.original),await readFile(pathOf('p1-2')));
  assert.equal(check.caption,'四月的光，停在伞沿');
  assert.equal(check.name,'晴野');
  assert.equal(check.scene,'snow');
  assert.equal(await tablet.page.evaluate(()=>JSON.parse(localStorage['gy:cameraModel'])),'nikon');
  assert.equal(await tablet.page.evaluate(()=>localStorage['gy:recipes']),recipes);
  assert.equal(await tablet.page.evaluate(()=>localStorage['gy:lights']),lights);
  await tablet.back();
  await tablet.click('[data-page=studio]');
  await tablet.click('.st-main[data-st=edit]');
  assert.equal(await tablet.page.$eval('[name=light]',el=>el.value),lighting.id);
  await tablet.click('[data-st=light]');
  await tablet.wait('.lt-readout b');
  assert.equal(await tablet.page.$eval('.lt-readout b',el=>el.textContent),'现场镜面光');
  await tablet.back();
  assert.deepEqual(errors,[]);
  console.log('Restored across two independent browser stores, verified original bytes, presentation, studio, card, linked lighting preset, editing presets and theme.');
} finally {
  await browser.close();
  await rm(tmp,{recursive:true,force:true});
}

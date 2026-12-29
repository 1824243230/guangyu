import assert from 'node:assert/strict';
import {test,before,after} from 'node:test';
import {globSync} from 'node:fs';
import {homedir} from 'node:os';
import {interceptAssets,origin,web} from './local-assets.mjs';
import {join} from 'node:path';
import puppeteer from 'puppeteer-core';

const executablePath=process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(),'.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const photo=join(web,'assets/photos/p2-1.webp');
let browser;
before(async()=>{ browser=await puppeteer.launch({executablePath,args:['--no-sandbox']}); });
after(async()=>browser?.close());

async function open(t,width=393,height=852){
  const context=await browser.createBrowserContext();
  const page=await context.newPage(), errors=[];
  t.after(async()=>{await context.close();assert.deepEqual(errors,[]);});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
  page.setDefaultTimeout(8000);
  await page.setViewport({width,height,isMobile:true,hasTouch:true});
  await page.evaluateOnNewDocument(()=>{
    localStorage.setItem('gy:motion','false');
    const now=Date.now;
    window.elapsed=0;
    Date.now=()=>now()+window.elapsed;
    window.lightCalls=[];
    window.GuangyuLight={
      screen:(...args)=>lightCalls.push(args),
      device:()=>JSON.stringify({battery:78,thermal:0,charging:false})
    };
  });
  // Use the APK's stable origin for localStorage across reloads.
  await interceptAssets(page,errors);
  await page.goto(origin+'/index.html');
  const click=selector=>page.locator(selector).click();
  await click('.quick-tools [data-action=light]');
  const ctl=name=>click('[data-l="'+name+'"]');
  const tab=name=>click('[data-tab="'+name+'"]');
  const read=selector=>page.$eval(selector,el=>el.textContent);
  const input=(selector,value)=>page.$eval(selector,(el,v)=>{
    el.value=v;
    el.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  const native=()=>page.evaluate(()=>lightCalls.at(-1));
  const back=()=>page.evaluate(()=>window.handleAndroidBack());
  return {page,click,ctl,tab,read,input,native,back};
}
test('Light window restores brightness, supports dim, controls and timed exit',async t=>{
  const {page,ctl,tab,click,native,input,back}=await open(t);
  await tab('white');
  await ctl('neutral');
  await input('[data-range=brightness]',57);
  await page.select('#lt-timer','5');
  await ctl('settings');
  await click('[data-opt=orientation]');
  await back();
  await ctl('start');
  assert.deepEqual(await native(),[true,57,false]);
  // A new canvas is already 300 × 150. Wait for the output renderer to fit it
  // to this viewport before sampling the first frame.
  await page.waitForFunction(()=>{
    const c=document.querySelector('.lt-output canvas');
    return c.clientWidth>0 && c.width===Math.round(c.clientWidth*devicePixelRatio)
      && c.height===Math.round(c.clientHeight*devicePixelRatio);
  });
  const pixel=await page.$eval('.lt-output canvas',c=>Array.from(c.getContext('2d').getImageData(5,5,1,1).data));
  assert.deepEqual(pixel,[255,255,255,255]);
  await page.mouse.click(141,203,{count:2});
  await page.waitForFunction(()=>lightCalls.at(-1)[1]===0);
  await page.tap('.lt-output canvas');
  await click('.lt-hud [data-l=dark]');
  assert.deepEqual(await native(),[true,57,false]);
  await page.evaluate(()=>{elapsed+=300100;});
  await page.waitForSelector('.lt-output[hidden]');
  assert.deepEqual(await native(),[false,0,false]);
  await ctl('start');
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await back();
  assert.deepEqual(await native(),[false,0,false]);
  await back();
  assert.equal(await page.$('.lt-shell'),null);
});
test('Light palette, HEX / HSV, split orientation, canvas paint and manual save / delete',async t=>{
  const {page,click,ctl,tab,read,input,back}=await open(t,1260,810);
  await tab('color');
  await ctl('picker');
  await (await page.$('.lt-shell input[type=file]')).uploadFile(photo);
  await page.waitForSelector('.lt-details .lt-note + .lt-swatches');
  await input('[data-hex]','#336699');
  assert.equal(await read('.lt-readout small'),'#336699');
  await click('[data-value=hsv]');
  assert.deepEqual(await page.$$eval('[data-channel]',els=>els.map(e=>Number(e.value))),[210,67,60]);
  await tab('gradient');await click('[data-value=split]');
  await input('[data-range=angle]',90);
  await input('[data-range=balance]',60);
  await ctl('save');
  await input('.lt-save input','蓝调<纪念>');
  await click('.lt-save [type=submit]');
  const first=await page.evaluate(()=>JSON.parse(localStorage['gy:lights'])[0]);
  assert.equal(first.params.angle,90);assert.equal(first.params.a,'#336699');
  assert.equal(first.params.mode,'split');assert.equal(first.params.balance,60);
  await tab('paint');
  const box=await (await page.$('.lt-preview canvas')).boundingBox();
  await page.mouse.move(box.x+30,box.y+30);await page.mouse.down();
  await page.mouse.move(box.x+140,box.y+140,{steps:5});await page.mouse.up();
  await ctl('save');await click('.lt-save [type=submit]');
  const saved=await page.evaluate(()=>JSON.parse(localStorage['gy:lights']));
  assert.match(saved[0].source,/^data:image\/(webp|png);/);
  assert.equal(await page.evaluate(()=>lightRoom.valid(JSON.parse(localStorage['gy:lights']))),true);
  await ctl('undo');await back();
  await page.reload();
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('gy:lights'))),saved);
  await click('[data-action=light]');
  await ctl('mine');await click('[data-load="1"]');
  assert.equal(await read('.lt-readout b'),'蓝调<纪念>');
  assert.equal(await page.$eval('[data-range=balance]',e=>e.value),'60');
  await ctl('mine');await click('[data-remove-light="1"]');await ctl('delete');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage['gy:lights']).length),1);
});

test('A hue entered while the lamp is white survives blur and the next saturation edit',async t=>{
  const {page,tab,click,input,read}=await open(t);
  await tab('color');
  await input('[data-hex]','#FFFFFF');
  await click('[data-value=hsv]');
  await input('[data-channel="0"]',120);
  await page.$eval('[data-channel="0"]',el=>el.dispatchEvent(new Event('change',{bubbles:true})));
  assert.equal(await page.$eval('[data-channel="0"]',el=>el.value),'120');
  await input('[data-channel="1"]',100);
  assert.equal(await read('.lt-readout small'),'#00FF00');
});

test('Emergency double tap darkens a locked light without enabling accidental relighting',async t=>{
  const {page,ctl,click,native,back}=await open(t);
  await ctl('settings');
  await click('[data-opt=locked]');
  await back();
  await ctl('start');
  await page.mouse.click(72,144,{count:2});
  assert.deepEqual(await native(),[true,0,true]);
  await page.mouse.click(72,144);
  assert.equal(await page.$eval('.lt-hud',el=>el.hidden),true);
  await page.mouse.down();
  await page.waitForSelector('.lt-hud:not([hidden])');
  await page.mouse.up();
  await click('.lt-hud [data-l=dark]');
  assert.deepEqual(await native(),[true,40,true]);
  await back();
  assert.deepEqual(await native(),[false,0,false]);
});
test('Freeze retains the same frame, custom image is local, pattern and text work after return',async t=>{
  const {page,tab,ctl,read,click,input,back}=await open(t);
  await tab('effect');await click('[data-effect=magic]');await ctl('freeze');
  const frame=()=>page.$eval('.lt-preview canvas',c=>c.toDataURL());
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const before=await frame();
  await new Promise(r=>setTimeout(r,190));
  assert.equal(before===await frame(),true);
  await ctl('start');await back();await ctl('freeze');
  await new Promise(r=>setTimeout(r,200));
  assert.notEqual(before===await frame(),true);
  await tab('shape');await click('[data-value=text]');
  await input('[data-text]','夜色 ✦ 光屿');
  await click('[data-bool=mirror]');
  await ctl('start');await back();
  assert.equal(await page.$eval('[data-text]',e=>e.value),'夜色 ✦ 光屿');
  await click('[data-value=image]');
  await ctl('image');
  await (await page.$('.lt-shell input[type=file]')).uploadFile(photo);
  await page.waitForFunction(()=>document.querySelector('.lt-preview canvas').getContext('2d').getImageData(150,65,1,1).data[2]>0);
  await ctl('save');await click('.lt-save [type=submit]');
  await tab('white');await ctl('mine');await click('[data-load="0"]');
  await page.waitForSelector('[data-tab=shape][aria-pressed=true]');
  assert.equal(await read('.lt-readout b'),'自选图案');
  await tab('test');await click('[data-test=bars]');await ctl('start');
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.deepEqual(await page.evaluate(()=>lightCalls.at(-1)),[false,0,false]);
});

test('File picker cancel is harmless, repeated starts keep controls usable and unlock works',async t=>{
  const {page,tab,ctl,click,native,input,back}=await open(t);
  await tab('shape');
  await click('[data-value=image]');
  const [picker]=await Promise.all([page.waitForFileChooser(),ctl('image')]);
  await picker.cancel();
  await page.evaluate(()=>document.querySelector('.lt-shell input[type=file]').dispatchEvent(new Event('cancel',{bubbles:true})));
  assert.ok(await page.$('.lt-shell[open]'));
  await tab('white');
  await ctl('settings');
  await click('[data-opt=locked]');
  await back();
  await input('[data-range=brightness]',0);
  await ctl('start');
  assert.deepEqual(await native(),[true,0,true]);
  await page.tap('.lt-output canvas');
  assert.equal(await page.$eval('.lt-hud',e=>e.hidden),true);
  await page.mouse.move(60,80);await page.mouse.down();
  await page.waitForSelector('.lt-hud:not([hidden])');
  await page.mouse.up();
  await ctl('exit');
  await back();
  assert.deepEqual(await native(),[false,0,false]);
});

test('Custom dynamic limits, soft transitions, frozen text and strip playback settings are saved',async t=>{
  const {page,tab,ctl,click,input}=await open(t,1280,800);
  await tab('effect');
  await click('[data-effect=stars]');
  await input('[data-range=low]',77);
  await input('[data-range=high]',60);
  await input('[data-range=variance]',28);
  await click('[data-bool=reverse]');
  await ctl('save');await click('.lt-save [type=submit]');
  const p=await page.evaluate(()=>JSON.parse(localStorage['gy:lights'])[0].params);
  assert.deepEqual([p.effect,p.low,p.high,p.variance,p.reverse],['stars',60,60,28,true]);
  await tab('shape');
  await click('[data-value=text]');await click('[data-bool=scroll]');
  await ctl('freeze');
  await ctl('save');await click('.lt-save [type=submit]');
  const entry=await page.evaluate(()=>JSON.parse(localStorage['gy:lights'])[0]);
  assert.ok(entry.params.scroll&&entry.frozen);
  await tab('paint');await click('[data-value=scan]');
  await input('[data-range=speed]',200);
  assert.match(await page.$eval('.lt-cycle',el=>el.textContent),/^6.0/);
  await ctl('start');
  assert.ok(await page.$('.lt-output:not([hidden])'));
});

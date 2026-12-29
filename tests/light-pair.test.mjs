import {test} from 'node:test';
import assert from 'node:assert/strict';
import {globSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {extname,join} from 'node:path';
import puppeteer from 'puppeteer-core';

const chrome=process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(),'.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const origin='https://appassets.androidplatform.net';
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp',
  '.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const address='192.168.4.29',fingerprint='AC1E094872CB3E7A'.repeat(4),pin='001759';

// Simulate the native link only. Each device has its own browser context and
// uses the production light UI, controller, QR/approval logic and canvas engine.
function channel(){
  let status='idle',approve;
  const latest={phone:{seq:0},tablet:{seq:0}};
  return async (id,op,args)=>{
    const other=id==='phone'?'tablet':'phone';
    switch(op){
      case 'addresses': return [{ip:address,name:'Wi-Fi'}];
      case 'start':
        status='waiting';
        return {ip:address,pin,fingerprint,port:43454};
      case 'connect':
        assert.equal(status,'waiting');
        assert.deepEqual(args,{ip:address,pin,fingerprint:fingerprint.slice(0,16)});
        status='pending';
        return new Promise(resolve=>{approve=resolve;});
      case 'approve':
        assert.equal(status,'pending');
        status=args.allow?'connected':'closed';
        approve(args.allow);
        return true;
      case 'state':
        return {status,peer:id==='phone'?address:'192.168.4.1',...latest[id],
          device:{battery:id==='phone'?77:65,charging:false,thermal:0}};
      case 'send':
        latest[other]={seq:latest[other].seq+1,config:args};
        return true;
      case 'stop':
        status='closed';
        return true;
      default: throw Error('Unexpected operation '+op);
    }
  };
}

async function startDevice(browser,network,id,errors){
  const mobile=id==='phone';
  const context=await browser.createBrowserContext();
  const page=await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.setViewport({width:mobile?393:1100,height:mobile?852:760,hasTouch:true,isMobile:true});
  await page.exposeFunction('transport',(op,args)=>network(id,op,args));
  await page.evaluateOnNewDocument(()=>{
    localStorage.setItem('gy:motion','false');
    const device=window.sim={live:false,level:0,packets:[]};
    window.GuangyuLight={
      request(n,op,args) {
        window.transport(op,JSON.parse(args))
          .then(value=>lumenLink.reply(n,JSON.stringify({value})))
          .catch(e=>lumenLink.reply(n,JSON.stringify({error:e.message})));
      },
      send(raw){ device.packets.push(JSON.parse(raw));window.transport('send',raw);return true; },
      stop(){ window.transport('stop'); },
      screen(enabled,brightness){ device.live=enabled;device.level=brightness; },
      device(){ return '{"battery":80,"charging":false,"thermal":0}'; }
    };
  });
  await page.setRequestInterception(true);
  page.on('request', async req=>{
    const url=new URL(req.url());
    if (['data:','blob:'].includes(url.protocol)) return req.continue();
    if(url.origin!==origin || req.method()!=='GET') { errors.push(url.href);return req.abort(); }
    const body=await readFile(new URL('../web'+url.pathname,import.meta.url)).catch(()=>null);
    if(!body) errors.push(url.pathname);
    return req.respond({status:body?200:404,contentType:types[extname(url.pathname)],body:body||''});
  });
  await page.goto(origin+'/index.html');
  const click=s=>page.locator(s).click();
  await click('.quick-tools [data-action=light]');
  await page.waitForSelector('.lt-editor');
  await page.evaluate(()=>{
    const draw=LightEngine.draw;
    LightEngine.draw=(canvas,params,time,source)=>{
      if (canvas.closest('.lt-output')) sim.draw={mode:params.mode,time};
      return draw(canvas,params,time,source);
    };
  });
  const setBrightness=value=>page.$eval('[data-range=brightness]',(el,n)=>{
    el.value=n;
    el.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  const lit=()=>page.waitForFunction(()=>sim.live && !!document.querySelector('.lt-output:not([hidden])'));
  const idle=()=>page.waitForFunction(()=>!sim.live && !!document.querySelector('.lt-output[hidden]'));
  return {page,click,setBrightness,lit,idle};
}

async function openPair(t){
  const errors=[];
  const browser=await puppeteer.launch({executablePath:chrome,args:['--no-sandbox']});
  t.after(async()=>{await browser.close();assert.deepEqual(errors,[]);});
  const network=channel();
  const tablet=await startDevice(browser,network,'tablet',errors);
  const phone=await startDevice(browser,network,'phone',errors);
  await tablet.click('[data-l=link]');
  await tablet.click('[data-ll=listen]');
  await tablet.page.waitForSelector('.ll-qr');
  await phone.click('[data-l=link]');
  await phone.click('.ll-manual summary');
  await phone.page.type('#ll-ip',address);
  await phone.page.type('#ll-fp',fingerprint.slice(0,16));
  await phone.page.type('#ll-pin',pin);
  await phone.click('[data-ll=connect]');
  await tablet.click('[data-ll=allow]');
  for(const {page} of [phone,tablet]){
    await page.waitForSelector('.lt-connected');
    assert.equal(await page.$('dialog.light-link'),null);
  }
  assert.match(await phone.page.$eval('.lt-channel',el=>el.textContent),/77%/);
  assert.match(await tablet.page.$eval('.lt-channel',el=>el.textContent),/65%/);
  const mode=async id=>{
    await phone.click('[data-l=link]');
    await phone.click('[data-ll-mode='+id+']');
  };
  return {phone,tablet,mode,network};
}

test('Paired app windows handle brightness, motion, dark, stop and independent or synchronized outputs',async t=>{
  const {phone,tablet,mode,network}=await openPair(t);
  await tablet.click('[data-l=link]');
  await tablet.page.waitForSelector('.ll-device');
  await phone.click('[data-l=start]');
  await tablet.lit();
  assert.equal(await tablet.page.$('dialog.light-link'),null);
  await phone.idle();
  await phone.setBrightness(69);
  await tablet.page.waitForFunction(()=>sim.level===69);
  await phone.click('[data-tab=effect]');
  await tablet.page.waitForFunction(()=>sim.draw?.mode==='effect');
  await phone.click('.lt-shortcuts [data-l=freeze]');
  await phone.page.waitForFunction(()=>sim.packets.at(-1)?.payload.frozen);
  const fixed=await phone.page.evaluate(()=>sim.packets.at(-1).payload.elapsed);
  await tablet.page.waitForFunction(t=>Math.abs(sim.draw.time-t)<.0001,{},fixed);

  await phone.click('.lt-actions [data-l=dark]');
  await tablet.page.waitForFunction(()=>sim.live && sim.level===0);
  await phone.click('[data-l=start]');
  await tablet.page.waitForFunction(()=>sim.live && sim.level===69);
  await tablet.page.evaluate(()=>handleAndroidBack());
  await tablet.idle();
  await phone.page.waitForFunction(()=>document.querySelector('.lt-actions [data-l=dark]').disabled);
  await phone.click('[data-l=start]');
  await tablet.lit();

  await mode('independent');
  await phone.setBrightness(21);
  await phone.click('[data-l=start]');
  await phone.lit();
  assert.equal(await phone.page.evaluate(()=>sim.level),21);
  assert.equal(await tablet.page.evaluate(()=>sim.level),69);
  await phone.page.evaluate(()=>handleAndroidBack());
  await phone.idle();
  await phone.click('[data-tab=shape]');
  await phone.click('[data-choice=mode][data-value=text]');
  await phone.page.$eval('[data-text]',el=>{
    el.value='本机文字';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await phone.click('[data-choice=mode][data-value=shape]');
  await mode('remote');
  await tablet.page.waitForFunction(()=>sim.live && sim.level===21 && sim.draw?.mode==='shape');
  assert.equal(await phone.page.evaluate(()=>sim.packets.at(-1).action),'update');
  assert.equal(await phone.page.evaluate(()=>JSON.stringify(sim.packets).includes('本机文字')),false);
  await phone.click('[data-choice=mode][data-value=text]');
  await tablet.page.waitForFunction(()=>sim.draw?.mode==='text');
  assert.equal(await phone.page.evaluate(()=>sim.packets.at(-1).payload.params.text),'本机文字');
  await mode('independent');
  await phone.click('[data-tab=paint]');
  assert.equal(await tablet.page.evaluate(()=>sim.live),true);
  assert.equal(await phone.page.$eval('.lt-warning',el=>el.hidden),true);
  await mode('sync');
  await tablet.idle();
  assert.deepEqual(await phone.page.evaluate(()=>[
    sim.packets.at(-1).action, document.querySelector('[data-l=start]').disabled, document.querySelector('.lt-warning').hidden
  ]),['stop',true,false]);
  await mode('independent');
  assert.equal(await phone.page.$eval('.lt-warning',el=>el.hidden),true);
  await phone.click('[data-tab=white]');
  await mode('sync');
  await phone.click('[data-l=start]');
  await phone.lit();
  await tablet.page.waitForFunction(()=>sim.live && sim.level===21);
  await network('tablet','stop');
  await tablet.idle();
  await phone.idle();
  for(const {page} of [tablet,phone]){
    await page.waitForSelector('.lt-channel[hidden]');
    await page.evaluate(()=>handleAndroidBack());
    assert.equal(await page.$('dialog.lt-shell'),null);
  }
});

test('Backgrounding the controller ends synchronized output on both devices and never relights on return',async t=>{
  const {phone,tablet,mode}=await openPair(t);
  await mode('sync');
  await phone.click('[data-l=start]');
  await Promise.all([phone.lit(),tablet.lit()]);
  await phone.page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await Promise.all([phone.idle(),tablet.idle()]);
  await phone.page.evaluate(()=>{
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  for(const {page} of [tablet,phone]){
    await page.waitForSelector('.lt-channel[hidden]');
    assert.equal(await page.evaluate(()=>sim.live),false);
    assert.equal(await page.$eval('.lt-actions [data-l=start]',n=>n.textContent),'全屏补光');
  }
});

test('A rejected blackout command disconnects the lamp instead of reporting a successful blackout',async t=>{
  const {phone,tablet}=await openPair(t);
  await phone.click('[data-l=start]');
  await tablet.lit();
  // The native session can close between the last state poll and this tap.
  await phone.page.evaluate(()=>{GuangyuLight.send=()=>false;});
  await phone.click('.lt-actions [data-l=dark]');
  assert.equal(await phone.page.$eval('.lt-channel',n=>n.hidden),true);
  assert.equal(await phone.page.$eval('[data-l=start]',n=>n.textContent),'全屏补光');
  await tablet.idle();
  await tablet.page.waitForSelector('.lt-channel[hidden]');
});

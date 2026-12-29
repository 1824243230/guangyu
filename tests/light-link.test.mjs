import assert from 'node:assert/strict';
import {test, before, after} from 'node:test';
import {globSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';

const executablePath=process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(),'.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const web=fileURLToPath(new URL('../web/',import.meta.url));
const ip='192.168.42.87', fingerprint='ACCEBABC123FABCD'.repeat(4), pin='003721';
let browser;
before(async()=>{ browser=await puppeteer.launch({executablePath,args:['--no-sandbox']}); });
after(async()=>browser?.close());

async function setup(t,{native=true,width=360,height=800}={}) {
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{ await page.close(); assert.deepEqual(errors,[]); });
  page.setDefaultTimeout(5000);
  await page.setViewport({width,height,hasTouch:true,isMobile:true});
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1">');
  for (const path of ['style.css','light-link.css']) await page.addStyleTag({path:join(web,path)});
  for (const path of ['icons.js','vendor/qr.min.js','qr.js','light-link.js']) await page.addScriptTag({path:join(web,path)});
  await page.evaluate(({native,ip,pin,fingerprint})=>{
    Object.defineProperty(navigator,'userAgent',{value:'GuangyuCapture/1',configurable:true});
    const m=window.mock={status:'idle',seq:0,peer:ip,calls:[],states:[],commands:[],frames:[],drops:[],modes:[],
      scans:0,stops:0,device:{battery:82,thermal:0,charging:true}};
    if (native) {
      window.GuangyuWireless={finishScan(){m.scans++;}};
      window.GuangyuLight={
        request(id,op,text){
          const args=JSON.parse(text);
          const reply=value=>queueMicrotask(()=>lumenLink.reply(id,JSON.stringify({value})));
          if (op!=='state') m.calls.push({op,args});
          if (op==='addresses') reply([{ip,name:'WLAN'}]);
          if (op==='start') { m.status='waiting';reply({ip,pin,fingerprint,port:43454}); }
          if (op==='connect') {
            if (m.reject) { lumenLink.reply(id,JSON.stringify({error:'配对码错误'}));return; }
            m.status='connected';
            if (m.defer) m.finish=()=>reply(true);
            else reply(true);
          }
          if (op==='approve') {
            if (args.allow || !m.deferDenial) m.status=args.allow?'connected':'closed';
            reply(true);
          }
          if (op==='state') {
            const {status,peer,device,seq,config}=m;
            reply({status,peer,device,seq,config:args.seq===seq ? undefined : config});
          }
        },
        stop(){m.stops++;m.status='idle';m.seq=0;m.config=null;},
        send(raw){m.frames.push(JSON.parse(raw));return true;}
      };
    }
    window.link=LightLink.create({
      onCommand:(action,payload)=>m.commands.push({action,payload}),
      onState:s=>m.states.push(s),onMode:value=>m.modes.push(value),onDrop:reason=>m.drops.push(reason)
    });
    link.open();
  },{native,ip,pin,fingerprint});
  const click=async selector=>{await page.waitForSelector(selector,{visible:true});await page.click(selector);};
  async function fits(){
    assert.ok(await page.evaluate(()=>['.light-link','.ll-body'].every(s=>{
      const el=document.querySelector(s);return el.scrollWidth<=el.clientWidth+1;
    })));
  }
  return {page,click,fits};
}

test('Light lamp requires approval, receives coalesced snapshots, and local off defeats stale updates',async t=>{
  const {page,click,fits}=await setup(t,{width:1200,height:800});
  await click('[data-ll=listen]:enabled');
  await page.waitForSelector('.ll-qr');
  const code=await page.$eval('.ll-qr',async el=>photoQR.scan(await (await fetch(el.src)).blob()));
  assert.equal(code,'GYL1|'+ip+'|'+fingerprint);
  assert.equal(await page.$eval('.ll-pin',el=>el.textContent),'003 721');
  await fits();
  await page.setViewport({width:320,height:640,isMobile:true,hasTouch:true});
  await fits();
  await page.evaluate(()=>{ mock.status='pending'; });
  await page.waitForSelector('[data-ll=allow]');
  assert.equal(await page.evaluate(()=>link.state().connected),false);
  assert.equal(await page.$('.ll-qr'),null);
  await click('[data-ll=allow]');
  await page.waitForFunction(()=>link.state().connected);
  assert.equal(await page.$('.light-link'),null);
  assert.equal(await page.evaluate(()=>link.state().role),'lamp');
  const deliver=(seq,run,action)=>page.evaluate(({seq,run,action})=>{
    mock.seq=seq;
    mock.config=JSON.stringify({action,run,payload:{brightness:seq}});
  },{seq,run,action});
  await deliver(2,1,'update');
  await page.waitForFunction(()=>mock.commands.length===1);
  assert.deepEqual(await page.evaluate(()=>mock.commands[0]),{action:'start',payload:{brightness:2}});
  await deliver(3,1,'freeze');
  await page.waitForFunction(()=>mock.commands.length===2);
  assert.equal(await page.evaluate(()=>mock.commands.at(-1).action),'freeze');
  assert.deepEqual(await page.evaluate(()=>[link.send('start'),link.send('off'),mock.frames]),[false,true,[{run:1,action:'off',payload:{}}]]);
  await deliver(4,1,'update');
  await page.evaluate(()=>{mock.device.battery=79;});
  await page.waitForFunction(()=>link.state().battery===79);
  assert.equal(await page.evaluate(()=>mock.commands.length),2);
  await deliver(5,2,'start');
  await page.waitForFunction(()=>mock.commands.length===3);
  await deliver(6,2,'stop');
  await page.waitForFunction(()=>mock.commands.at(-1)?.action==='stop');
  await page.evaluate(()=>{mock.status='closed';});
  await page.waitForFunction(()=>mock.drops.length===1);
  assert.deepEqual(await page.evaluate(()=>[link.state().role,link.send('start'),mock.stops]),['none',false,1]);
});

test('Controller scans only a local lamp code, changes modes, tracks device and disconnects safely',async t=>{
  const {page,click,fits}=await setup(t,{width:320});
  await fits();
  const qr=raw=>page.evaluate(async raw=>{
    const blob=await (await fetch(photoQR.generate(raw))).blob();
    const files=new DataTransfer();
    files.items.add(new File([blob],'qr.png',{type:'image/png'}));
    const el=document.querySelector('.ll-actions input');
    el.files=files.files;
    el.dispatchEvent(new Event('change',{bubbles:true}));
  },raw);
  await qr('GY1|'+ip+'|'+fingerprint);
  await page.waitForFunction(()=>mock.scans===1);
  assert.ok(await page.$('.ll-manual[open]'));
  assert.equal(await page.$eval('#ll-ip',el=>el.value),'');
  await qr('GYL1|'+ip+'|'+fingerprint);
  await page.waitForFunction(()=>mock.scans===2);
  await click('[data-ll=connect]');
  assert.match(await page.$eval('.ll-alert',el=>el.textContent),/6 位/);
  await page.type('#ll-pin',pin);
  await click('[data-ll=connect]');
  await page.waitForFunction(()=>link.state().connected);
  assert.deepEqual(await page.evaluate(()=>mock.calls),[{op:'connect',args:{ip,fingerprint,pin}}]);
  assert.deepEqual(await page.evaluate(()=>[link.state().role,link.state().charging,link.state().battery]),['controller',true,82]);
  for (const mode of ['sync','independent','remote']){
    await page.evaluate(()=>link.open());
    await fits();
    await click('[data-ll-mode='+mode+']');
  }
  assert.deepEqual(await page.evaluate(()=>mock.modes),['sync','independent','remote']);
  assert.deepEqual(await page.evaluate(()=>[
    link.send('start',{params:{color:'#ffffff'}}),link.send('update',{params:{text:'白'.repeat(11000)}}),
    link.send('update',{brightness:70}),link.send('off'),link.send('update'),link.send('start')
  ]),[true,false,true,true,false,true]);
  assert.deepEqual(await page.evaluate(()=>mock.frames.map(f=>[f.action,f.run])),[['start',1],['update',1],['off',1],['start',2]]);
  await page.evaluate(()=>{mock.seq=1;mock.config={action:'stop',run:2};});
  await page.waitForFunction(()=>mock.commands.length===1);
  assert.equal(await page.evaluate(()=>link.send('update')),false);
  await page.evaluate(()=>link.open());
  await click('[data-ll=disconnect]');
  assert.deepEqual(await page.evaluate(()=>[link.state().connected,mock.stops,mock.drops.length]),[false,1,1]);
  assert.equal(await page.evaluate(()=>link.back()),true);
  assert.equal(await page.$('.light-link'),null);
});

test('Manual pairing rejects public addresses, aborts stale connect and drops on backgrounding',async t=>{
  const {page,click}=await setup(t);
  await click('.ll-manual summary');
  await page.type('#ll-ip','8.8.8.8');
  await page.type('#ll-fp','ACCE BABC 123F ABCD');
  await page.type('#ll-pin',pin);
  await click('[data-ll=connect]');
  assert.deepEqual(await page.evaluate(()=>mock.calls),[]);
  await page.evaluate(ip=>{mock.defer=true; document.querySelector('#ll-ip').value=ip;},ip);
  await click('[data-ll=connect]');
  await click('[data-ll=cancel]');
  await page.evaluate(()=>{mock.defer=false;mock.finish();});
  assert.equal(await page.evaluate(()=>link.state().connected),false);
  assert.deepEqual(await page.evaluate(()=>mock.calls[0].args),{ip,fingerprint:fingerprint.slice(0,16),pin});
  await page.evaluate(({ip,pin,fingerprint})=>{
    document.querySelector('#ll-ip').value=ip;
    document.querySelector('#ll-fp').value=fingerprint;
    document.querySelector('#ll-pin').value=pin;
  },{ip,pin,fingerprint});
  await click('[data-ll=connect]');
  await page.waitForFunction(()=>link.state().connected);
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    link.close();
  });
  assert.deepEqual(await page.evaluate(()=>[link.state().connected,mock.stops,mock.drops.length,link.back()]),[false,2,1,false]);
});

test('Web preview explains Android pairing and back closes just the link panel',async t=>{
  const {page,fits}=await setup(t,{native:false});
  await fits();
  assert.match(await page.$eval('.ll-body',n=>n.textContent),/Android/);
  assert.equal(await page.$('[data-ll=connect]'),null);
  assert.deepEqual(await page.evaluate(()=>[link.back(),link.back()]),[true,false]);
});

test('Incorrect PIN retry never retains the PIN and closing the panel discards the device',async t=>{
  const {page,click}=await setup(t);
  await page.evaluate(({ip,fingerprint,pin})=>{
    mock.reject=true;
    document.querySelector('#ll-ip').value=ip;
    document.querySelector('#ll-fp').value=fingerprint;
    document.querySelector('#ll-pin').value=pin;
  },{ip,fingerprint,pin});
  await click('[data-ll=connect]');
  await page.waitForFunction(()=>document.querySelector('.ll-alert').textContent.includes('配对码错误'));
  assert.equal(await page.$eval('#ll-pin',e=>e.value),'');
  assert.equal(await page.$eval('#ll-ip',e=>e.value),ip);
  await page.evaluate(()=>{link.back();link.open();});
  assert.equal(await page.$eval('#ll-ip',e=>e.value),'');
  await click('[data-ll-tab=lamp]');
  await click('[data-ll=listen]:enabled');
  await page.waitForSelector('.ll-qr');
  await page.evaluate(()=>{mock.status='pending';mock.deferDenial=true;});
  const stops=await page.evaluate(()=>mock.stops);
  await click('[data-ll=deny]');
  // Native approval is asynchronous. Let the peer read the refusal before
  // releasing the socket, even with a pairing heartbeat still in flight.
  assert.deepEqual(await page.evaluate(()=>[mock.stops,mock.status]),[stops,'pending']);
  await page.evaluate(()=>{mock.status='closed';});
  await page.waitForSelector('[data-ll=listen]:enabled');
  assert.match(await page.$eval('.ll-alert',el=>el.textContent),/已拒绝/);
  assert.deepEqual(await page.evaluate(()=>[mock.calls.find(c=>c.op==='approve').args,link.state().connected]),[{allow:false},false]);
});

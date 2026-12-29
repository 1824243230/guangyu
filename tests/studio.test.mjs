import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const app = new URL('../web/index.html', import.meta.url);
const photo = file => fileURLToPath(new URL('assets/photos/'+file+'.webp', app));
const mobile = {width: 390, height: 844, isMobile: true, hasTouch: true};
const tablet = {...mobile, width: 1120, height: 780};
const action = (name, key) => '[data-st="'+name+'"]'+(key==null?'':'[data-key="'+key+'"]');

test('Studio offline workflow on phone and tablet', async t => {
  const browser = await puppeteer.launch({executablePath, args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.setViewport(mobile);
  await page.goto(app.href);
  const wait = selector=>page.waitForSelector(selector,{visible:true});
  const click = async (name,key,scope='')=>{
    const selector=scope+' '+action(name,key);
    await wait(selector);
    await page.click(selector);
    await idle();
  };
  const idle = ()=>page.waitForFunction(()=>!document.querySelector('.studio-shell[aria-busy]'));
  const field = name=>'.st-fields [name="'+name+'"]';
  const text = selector=>page.$eval(selector,n=>n.textContent);
  const count = selector=>page.$$eval(selector,list=>list.length);
  const fill = (name,v)=>page.$eval(field(name),(el,val)=>{
    el.value=val; el.dispatchEvent(new Event('change',{bubbles:true}));
  },v);
  const upload = async (selector,file)=>{
    const fileInput = await page.$(selector);
    await fileInput.uploadFile(photo(file));
    await idle();
  };
  const close = async ()=>assert.equal(await page.evaluate(()=>studio.back()),true);
  const open = async tab=>{
    await page.evaluate(name=>studio.open(name),tab);
    await wait('.st-pane > *');
  };
  const submit = async ()=>{
    await page.click('.st-form button[type=submit]');
    await idle();
  };
  const snapshot = async name=>{
    assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.st-scroll,.st-fields,.st-dialog')].every(el=>el.scrollWidth<=el.clientWidth+1)),true,name);
    if (process.env.STUDIO_SCREENSHOTS) await page.screenshot({path:join(process.env.STUDIO_SCREENSHOTS,'studio-'+name+'.png')});
  };

  await page.evaluate(()=>{
    window.changedCount=0;
    addEventListener('studio-updated',()=>window.changedCount++);
  });
  assert.equal(await page.evaluate(()=>studio.due()),0);
  await open('jobs');
  await snapshot('empty');
  await click('kind','event');
  await click('create','event');
  await fill('name','夏日漫展');
  await fill('date','2022-07-01');
  await fill('location','东馆一层');
  await submit();
  await click('shoot');
  assert.equal(await page.$eval(field('date'),e=>e.value),'2022-07-01');
  await fill('date','2099-07-01');
  assert.equal(await page.$eval(field('stage'),e=>e.value),'待拍摄');
  await fill('date','2022-07-01');
  await fill('name','小屿');
  await fill('contact','<img src=x> & 123');
  await fill('role','晴空');
  await fill('files','A001-A020');
  await fill('grant','限定用途');
  await fill('rights','只交付个人');
  await upload('[data-file]','p1-1');
  await snapshot('editing');
  await fill('due','2022-06-30');
  await submit();
  assert.match(await text('.st-toast'),/不能早于/);
  await fill('due','2022-07-03');
  await submit();
  await wait('.st-job');
  await snapshot('job');
  assert.match(await text('.st-job'),/小屿 · 晴空/);
  assert.equal(await page.evaluate(()=>studio.due()),1);
  await click('stat','late');
  await click('inspect');
  await wait('.st-inspect');
  await close();
  await click('kind','person');
  assert.equal(await count('.st-main img'),0);
  assert.match(await text('.st-main'),/<img src=x>/);
  await click('link');
  await click('edit');
  assert.equal(await page.$eval(field('rights'),e=>e.value),'只交付个人');
  await close();
  await close();
  assert.equal(await page.evaluate(()=>window.changedCount),1);
  await open('due');
  assert.equal(await page.$eval('[data-filter=state]',el=>el.value),'due');
  await click('advance');
  assert.equal(await count('[data-st=stage]'),8);
  await click('stage','待确认');
  await wait('.st-job [data-st=advance]');
  await click('advance');
  await click('stage','已返片');
  assert.equal(await page.evaluate(()=>studio.due()),0);
  await click('stat','late');
  assert.equal(await count('.st-job'),0);
  await click('stat','已返片');
  assert.match(await text('.st-job'),/已返片/);
  await click('edit');
  await fill('stage','已归档');
  await submit();
  await wait('.st-job');
  assert.match(await text('.st-stage'),/已归档/);
  assert.equal(await page.evaluate(()=>studio.due()),0);
  await click('kind','event');
  await click('edit');
  await click('delete');
  await click('confirm');
  await click('kind','job');
  assert.equal(await count('.st-job'),1);

  await click('tab','ideas');
  assert.equal(await count('.st-idea'),76);
  assert.equal(await page.$$eval('.st-idea [data-st=pose]',els=>new Set(els.map(e=>e.dataset.key)).size),76);
  assert.equal(await page.evaluate(()=>classicPoses.filter(i=>i.cue && (i.art || i.people)).length),16);
  await snapshot('ideas');
  await click('group','guides');
  assert.equal(await count('.st-idea'),60);
  const guideInfo=await page.evaluate(async()=>{
    const cards=[...soloPoses,...scenePoses];
    const pictures=[...document.querySelectorAll('.st-study')];
    for (const img of pictures) img.loading='eager';
    await Promise.all(pictures.map(img=>img.decode()));
    return {
      groups: Object.fromEntries(['单人','坐姿','动态','道具','双人','情绪'].map(g=>[g,cards.filter(i=>i.group===g).length])),
      rendered:pictures.filter(img=>img.naturalWidth>0).length,
      distinct:['id','title','action','composition','cue'].map(k=>new Set(cards.map(i=>i[k])).size),
      bad:cards.filter(i=>!i.id.startsWith('pose-') || !i.cue || !i.action || !i.composition ||
        i.people.length!==(i.group==='双人'?2:1) || i.people.some(coords=>coords.length<20 ||
          !coords.slice(0,22).every(Number.isFinite)) || /NaN|undefined/.test(poseArt(i))).map(i=>i.id)
    };
  });
  assert.deepEqual(guideInfo,{groups:{单人:10,坐姿:10,动态:10,道具:10,双人:10,情绪:10},
    rendered:60,distinct:[60,60,60,60,60],bad:[]});
  await snapshot('guides');
  await click('pose','pose-standpeek');
  await click('previous');
  assert.match(await text('.st-pager'),/60 \/ 60/);
  await click('following');
  assert.match(await text('.st-pager'),/1 \/ 60/);
  await click('mirror');
  await click('following');
  assert.equal(await count('.st-mirrored .st-guide-art'),1);
  await close();
  await click('pose','pose-scmask');
  await snapshot('guide');
  await click('favorite',null,'.st-pose');
  await click('done',null,'.st-pose');
  const cue=await text('.st-cue p');
  await close();
  await close();
  await open('ideas');
  await click('group','like');
  assert.equal(await count('.st-idea'),1);
  await click('pose','pose-scmask');
  assert.equal(await text('.st-pose [data-st=done]'),'撤销已拍');
  await click('done',null,'.st-pose');
  await click('favorite',null,'.st-pose');
  await close();
  await click('group','guides');
  const find=value=>page.$eval('.st-search input',(e,v)=>{
    e.value=v; e.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  await find(cue);
  assert.equal(await count('.st-idea'),1);
  assert.match(await text('.st-idea'),/狐面揭晓/);
  await find('');
  await click('group','情绪');
  assert.equal(await count('.st-idea'),10);
  await click('group','');
  await click('pose','pose-jump');
  await click('mirror');
  assert.equal(await count('.st-mirrored svg'),1);
  await click('favorite',null,'.st-pose');
  await click('done',null,'.st-pose');
  await snapshot('pose');
  await close();
  await click('group','like');
  assert.equal(await count('.st-idea'),1);
  await click('checklist');
  assert.match(await text('.st-summary'),/轻盈跃起/);
  await click('reset');
  await click('confirm');
  await click('group','done');
  assert.equal(await count('.st-idea'),0);
  await click('create','idea');
  await upload('[data-file]','p2-1');
  await fill('title','我的动作');
  await fill('action','停步回头');
  await submit();
  await click('group','mine');
  assert.equal(await count('.st-idea'),1);
  await close();
  await page.setViewport(tablet);
  await open('ideas');
  await snapshot('tablet-ideas');
  await click('group','guides');
  await click('pose','pose-scheart');
  await snapshot('tablet-guide');
  await close();
  await click('group','');
  await click('group','mine');
  await click('random');
  assert.match(await text('.st-guidance'),/停步回头/);
  await snapshot('tablet-pose');
  await click('edit',null,'.st-pose');
  await click('delete');
  await click('confirm');
  assert.equal(await count('.st-idea'),0);
  await click('tab','jobs');
  await snapshot('tablet-jobs');
  await close();

  // Pick one side from a real local album and one from the device.
  await page.evaluate(()=>{
    const input=document.createElement('input');
    input.type='file'; input.id='seed-studio';
    document.body.append(input);
  });
  await upload('#seed-studio','p1-1');
  await page.evaluate(async()=>{
    const input=document.querySelector('#seed-studio');
    await library.save({title:'本机',category:'人像',date:'2022-07-01',tags:[]},input.files);
    input.remove();
  });
  await page.setViewport(mobile);
  await open('compare');
  await click('choose',0);
  await click('pick');
  await upload('[data-side="1"]','p2-1');
  const slider='.st-stage-compare';
  await wait(slider);
  await snapshot('compare');
  const client=await page.createCDPSession();
  const rect=await page.$eval(slider,n=>n.getBoundingClientRect().toJSON());
  const touch=(type,...xs)=>client.send('Input.dispatchTouchEvent',{
    type,touchPoints:xs.map((x,id)=>({id,x:rect.x+x*rect.width,y:rect.y+rect.height/2}))
  });
  await touch('touchStart',.5);
  await touch('touchMove',.2);
  await touch('touchEnd');
  assert.equal(await page.$eval(slider,n=>n.getAttribute('aria-valuenow')),'20');
  await touch('touchStart',.4,.6);
  await touch('touchMove',.25,.75);
  await touch('touchEnd');
  assert.ok(parseInt(await text(action('fit')))>180);
  await click('fit');
  await click('plus');
  assert.ok(parseInt(await text(action('fit')))>100);
  const offset=()=>page.$eval(slider,n=>n.style.getPropertyValue('--photo-transform'));
  const before=await offset();
  await touch('touchStart',.8);
  await touch('touchMove',.65);
  await touch('touchEnd');
  assert.notEqual(await offset(),before);
  await click('expand');
  await page.setViewport({...mobile,width:844,height:390});
  await snapshot('landscape');
  await page.setViewport(tablet);
  await snapshot('expanded');
  await close();
  await click('swap');
  assert.match(await text('.st-slot'),/p2-1/);
  const url=await page.$eval('.st-before img',n=>n.src);
  const canOpen=()=>page.evaluate(async src=>{
    const image = new Image();
    image.src = src;
    return image.decode().then(()=>true,()=>false);
  },url);
  assert.equal(await canOpen(),true);
  await close();
  assert.equal(await canOpen(),false);
  await open('compare');
  assert.equal(await count(slider),0);
  assert.equal(await page.evaluate(async()=>(await library.load()).length),1);
  await close();
  await page.evaluate(()=>{
    document.documentElement.dataset.scene='galaxy';
    document.documentElement.dataset.theme='dark';
    localStorage.setItem('gy:profile',JSON.stringify({samples:false}));
  });
  await page.setViewport({...mobile,width:320,height:672});
  await open('jobs');
  await snapshot('small-jobs');
  await click('tab','ideas');
  assert.equal(await count('.st-idea'),68);
  assert.equal(await count('.st-study'),68);
  await snapshot('small-ideas');
  await click('group','todo');
  await click('pose','pose-standpeek');
  await snapshot('small-guide');
  await click('done',null,'.st-pose');
  await click('following');
  assert.match(await text('.st-modal-head'),/长椅并膝/);
  await close();
  await click('group','');
  await click('pose','pose-highfive');
  await snapshot('small-pose');
  await page.keyboard.press('Escape');
  assert.equal(await count('.st-pose'),0);
  await close();
  assert.deepEqual(errors,[]);
});

test('Quick records suggest the selected Coser’s role without changing manual edits or previous records', async t => {
  const browser = await puppeteer.launch({executablePath,args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.setViewport(mobile);
  await page.goto(app.href);
  const click = selector => page.locator(selector).click();
  const field = name => '.st-fields [name="'+name+'"]';
  const fill = (name,value) => page.locator(field(name)).fill(value);
  const role = () => page.$eval(field('role'),el=>el.value);
  const save = async () => {
    await click('.st-form [type=submit]');
    await page.waitForSelector('.st-form',{hidden:true});
  };
  await click('[data-action=jobs]');
  await click(action('kind','person'));
  for (const [name,character] of [['樱','水手'],['月','剑士']]) {
    await click(action('create','person'));
    await fill('name',name);
    await fill('role',character);
    await save();
  }
  await click(action('kind','job'));
  await click(action('create','job'));
  const people = await page.$$eval('.st-fields [name=person] option',els=>Object.fromEntries(els.map(e=>[e.textContent,e.value])));
  await page.select(field('person'),people['樱']);
  assert.equal(await role(),'水手');
  await page.select(field('person'),people['月']);
  assert.equal(await role(),'剑士');
  await fill('role','魔女');
  await page.select(field('person'),people['樱']);
  assert.equal(await role(),'魔女');
  await fill('role','');
  await save();
  await click('.st-job .st-main');
  assert.equal(await role(),'');
});

test('Editing a shoot after removing its Coser keeps the nickname without recreating a contact', async t => {
  const browser = await puppeteer.launch({executablePath,args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.setViewport(mobile);
  await page.goto(app.href);
  const click = selector => page.locator(selector).click();
  const save = async () => {
    await click('.st-form [type=submit]');
    await page.waitForSelector('.st-form',{hidden:true});
  };
  await click('[data-action=jobs]');
  await click(action('create','job'));
  await page.locator('.st-form [name=name]').fill('清夏');
  await save();
  await click(action('kind','person'));
  await click('.st-index .st-main');
  await click(action('delete'));
  await click(action('confirm'));
  await page.waitForSelector('.st-form',{hidden:true});
  await click(action('kind','job'));
  await click('.st-job .st-main');
  await page.locator('.st-form [name=files]').fill('DSC0023');
  await save();
  assert.match(await page.$eval('.st-job',el=>el.textContent),/清夏.*DSC0023/s);
  await click(action('kind','person'));
  assert.equal(await page.$('.st-index .st-main'),null);
});

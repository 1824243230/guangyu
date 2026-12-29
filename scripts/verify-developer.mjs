// Test the packaged developer page at phone, tablet and split-screen sizes.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {globSync,readFileSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {homedir} from 'node:os';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const host = 'https://appassets.androidplatform.net';
const types = {'.js':'application/javascript','.css':'text/css','.html':'text/html','.png':'image/png',
  '.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml'};
const source = process.argv.includes('--source');
const errors=[], cache=new Map();
const version=JSON.parse(readFileSync('package.json')).version;
const browser=await puppeteer.launch({executablePath,args:['--no-sandbox']});
try {
  await mkdir('dist/preview',{recursive:true});
  const page=await browser.newPage();
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>{
    const url = new URL(r.url());
    if (['data:','blob:'].includes(url.protocol)) return r.continue();
    const key = url.pathname;
    if (url.origin!==host || !types[extname(key)] || r.method()!=='GET' || key.includes('..')) {
      errors.push(url.href);
      return r.abort();
    }
    if (!cache.has(key)) cache.set(key,source?readFileSync('web'+key):
      execFileSync('unzip',['-p','dist/Guangyu.apk','assets'+key],{maxBuffer:3000000}));
    return r.respond({contentType:types[extname(key)],body:cache.get(key)});
  });
  await page.evaluateOnNewDocument(()=>{
    if (location.origin!=="https://appassets.androidplatform.net") return;
    localStorage.setItem('gy:motion','false');
    localStorage.setItem('gy:scene','summer');
  });
  const viewport=async(width,height)=>{
    await page.setViewport({width,height,isMobile:true,hasTouch:true});
    await page.evaluate(()=>document.fonts.ready);
    await new Promise(r=>setTimeout(r,70));
  };
  const click = selector=>page.locator(selector).click();
  const sizes=[[393,852],[844,390],[320,568],[360,780],[412,915],[600,960],[720,1060],[721,1060],
    [800,1280],[960,600],[1280,800],[1280,720],[1024,768],[1340,840],[540,720],[360,590]];
  await viewport(...sizes[0]);
  await page.goto(host+'/index.html');
  await click('.avatar');
  await click('[data-page=developer]');
  await page.waitForSelector('#dev-wechat');
  await page.waitForNetworkIdle({idleTime:100});
  assert.equal(await page.$eval('.dev-version',el=>el.textContent),'光屿 · '+version);
  assert.equal(await page.$eval('.dev-cover h2',el=>el.textContent),'雨夜');
  const layout=async(size,scale)=>{
    const state=await page.evaluate(scale=>{
      const field=document.querySelector('#dev-wechat');
      const contact=document.querySelector('.dev-contact');
      const button=contact.querySelector('button');
      const items=[...document.querySelectorAll('.dev-body p,.dev-body h3,.dev-body small,.dev-id input,.dev-id button,.dev-version,.developer h1')];
      for (const n of items) n.style.fontSize='';
      if (scale!==1) for (const n of items) n.style.fontSize=parseFloat(getComputedStyle(n).fontSize)*scale+'px';
      const a=field.getBoundingClientRect(), b=button.getBoundingClientRect();
      return {
        overflow:[document.documentElement,contact,field,button,...document.querySelectorAll('.dev-profile,.dev-body,.dev-cover')]
          .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.tagName,el.className,el.clientWidth,el.scrollWidth]),
        overlaps:a.right>b.left+1 && a.bottom>b.top+1, value:field.value,
        clickable:b.height>=44 && b.width>=44,
        inside:b.bottom<=contact.getBoundingClientRect().bottom+1
      };
    },scale);
    assert.deepEqual(state,{overflow:[],overlaps:false,value:'hellworld001',clickable:true,inside:true},
      JSON.stringify({size,scale,state}));
  };
  for (const size of sizes) {
    await viewport(...size);
    await layout(size,1.3);
    await layout(size,1);
    if (size[0]===393 || size[0]===1280 && size[1]===800) {
      const prefix=size[0]===393?'phone':'tablet';
      await page.screenshot({path:'dist/preview/'+prefix+'-developer.png'});
    }
    if (source && size[0]===844) await page.screenshot({path:'/tmp/gy161-landscape.png'});
  }
  for (const scene of ['sakura','festival','snow','galaxy','maple','film','neon','summer']) {
    await click('.tools [data-action=theme]');
    await click('[data-scene-choice='+scene+']');
    await layout(sizes.at(-1),1);
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.scene),scene);
  }
  await click('.developer [data-action=back]');
  await page.waitForSelector('.about .dev-link');
  assert.equal(await page.evaluate(()=>handleAndroidBack()),true);
  await page.waitForSelector('.hero');
  assert.deepEqual(errors,[]);
  console.log((source?'Source':'APK')+' • developer identity and WeChat ID, '+sizes.length+' sizes at 100% / 130%, 8 themes, rotation, navigation and local resources passed');
} finally { await browser.close(); }

// Exercise the installed light studio layout across phone and tablet viewports.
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
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
  const sizes=[[393,852],[844,390],[320,568],[360,780],[412,915],[600,960],[720,1060],[721,1060],
    [800,1280],[960,600],[1280,800],[1280,720],[1024,768],[1340,840],[540,720],[360,590],[640,360],[732,412]];
  await viewport(...sizes[0]);
  await page.goto(host+'/index.html');
  await page.waitForSelector("[data-action=light]");
  await page.click('[data-action=light]');
  await page.waitForSelector('.lt-presets');
  const capture=async name=>{
    await new Promise(r=>setTimeout(r,230));
    await page.screenshot({path:'dist/preview/'+name+'.png'});
  };
  const selector='.lt-grid,.lt-top,.lt-nav,.lt-left,.lt-shapes,.lt-hint,.lt-details,.lt-right,.lt-shortcuts,.lt-presets,.lt-actions,.lt-range,.lt-effects,.lt-group,.lt-color-edit,.lt-color-fields';
  for(const [w,h] of sizes){
    await viewport(w,h);
    const problems=await page.evaluate(selector=>{
      const issues=[];
      const actions=document.querySelector('.lt-actions').getBoundingClientRect();
      if(actions.bottom>innerHeight+1)issues.push('footer');
      for(const btn of document.querySelectorAll('[data-tab]')){
        btn.click();
        for(const el of document.querySelectorAll(selector)){
          if (el.scrollWidth>el.clientWidth+2) issues.push([btn.dataset.tab,el.className,el.clientWidth,el.scrollWidth]);
        }
        const d=document.querySelector('.lt-details');
        if(d.clientHeight<72)issues.push([btn.dataset.tab,'unusable',d.clientHeight]);
      }
      document.querySelector('[data-tab=preset]').click();
      const el=document.querySelector('[data-preset]');
      if(!getComputedStyle(el).getPropertyValue('--ca'))issues.push('preset color');
      return issues;
    },selector);
    assert.deepEqual(problems,[],w+'x'+h+' '+JSON.stringify(problems));
    if(w===393||w===1280&&h===800){
      const cfg=w===393?'phone':'tablet';
      await capture(cfg+'-light');
      if(w===393) {
        await page.click('[data-tab=effect]');
        await page.click('[data-effect=magic]');
        await capture('phone-light-magic');
      }else {
        await page.click('[data-tab=shape]');await page.click('[data-shape=sakura]');
        await capture('tablet-light-shape');
        await page.click('[data-tab=color]');
        await capture('tablet-light-color');
      }
    }
    await page.evaluate(()=>document.querySelector('[data-l=start]').click());
    await page.waitForFunction(()=>{
      const c=document.querySelector('.lt-output canvas');
      return c.width>1&&c.clientWidth===innerWidth&&c.clientHeight===innerHeight;
    });
    await page.evaluate(()=>window.handleAndroidBack());
  }
  assert.deepEqual(errors,[]);
  console.log('Lighting editor: 8 sections, '+sizes.length+' viewports and full-screen output passed.');
} finally {await browser.close();}

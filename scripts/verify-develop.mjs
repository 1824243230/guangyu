// Exercise the offline editor, including its real worker, against the signed APK.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {globSync} from 'node:fs';
import {mkdtemp,mkdir,rm,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {homedir,tmpdir} from 'node:os';
import {join,extname} from 'node:path';
import puppeteer from 'puppeteer-core';
const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const files=await mkdtemp(join(tmpdir(),'gy-darkroom-'));
const mime={'.js':'application/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp',
  '.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const server=createServer(async({url},res)=>{
  const path=new URL(url,'http://localhost').pathname;
  try {
    if (!/^\/[\w./-]+$/.test(path) || !mime[extname(path)]) throw new Error();
    const payload=await readFile(join(files,'assets',path));
    res.writeHead(200,{'content-type':mime[extname(path)]}).end(payload);
  } catch { res.writeHead(404).end(); }
});
const browser=await puppeteer.launch({executablePath,args:['--no-sandbox']});
try {
  execFileSync('unzip',['-qq','dist/Guangyu.apk','assets/*','-d',files]);
  await mkdir('dist/preview',{recursive:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage(), errors=[];
  page.setDefaultTimeout(10000);
  page.on('pageerror',error=>{errors.push(error.message); console.log(error.message);});
  page.on('console',msg=>{if (msg.type()==='error') errors.push(msg.text());});
  page.on('request',r=>{if (!r.url().startsWith(origin) && !/^(blob|data):/.test(r.url())) errors.push(r.url());});
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const click=selector=>page.locator(selector).click();
  const action=key=>click('[data-do='+key+']');
  const tool=key=>click('[data-tool='+key+']');
  const adjust=async(key,value)=>page.$eval('[data-field='+key+']',(el,v)=>{
    el.value=v;
    for (const type of ['input','change']) el.dispatchEvent(new Event(type,{bubbles:true}));
  },value);
  async function resize(width,height) {
    await page.setViewport({width,height,deviceScaleFactor:1,isMobile:true,hasTouch:true});
    await wait(120);
  }
  async function checkLayout() {
    const issues=await page.evaluate(()=>[...document.querySelectorAll('.dv-shell,.dv-panel,.dv-side,.dv-stage,.dv-tools,.dv-top,.dv-bar,.dv-work')]
      .filter(n=>n.clientWidth+1<n.scrollWidth || !n.clientHeight).map(n=>n.className));
    assert.deepEqual(issues,[],JSON.stringify(page.viewport()));
    assert.ok(await page.$eval('[data-tool=bubble]',n=>n.scrollWidth<=n.clientWidth+1),
      'Bubble label overflows at '+page.viewport().width+'px');
  }
  async function shot(name) {
    await wait(300);
    await checkLayout();
    await page.screenshot({path:'dist/preview/'+name+'.png'});
  }
  await resize(1280,840);
  await page.evaluateOnNewDocument(()=>localStorage.setItem('gy:motion','false'));
  await page.goto(origin+'/index.html');
  await click('[data-album=p4]');
  await click('.open-photo');
  await click('.viewer-edit');
  await page.waitForSelector('[data-do=save]:enabled');
  await tool('creative');
  const effects = await page.evaluate(()=>gmicFilters.map(effect=>effect.id));
  assert.equal(effects.length,9);
  await page.$$eval('[data-creative] img', imgs=>Promise.all(imgs.map(img=>img.decode())));
  const signature = () => page.$eval('.dv-edited', canvas=>{
    const bytes=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let hash=0;
    for (let i=0;i<bytes.length;i+=113) hash=Math.imul(31,hash)+bytes[i]|0;
    return hash;
  });
  const originalSignature = await signature();
  const results = new Set([originalSignature]);
  for (const id of effects) {
    await click('[data-creative='+id+']');
    await page.waitForSelector('[data-do=save]:enabled');
    const hash=await signature();
    assert.ok(!results.has(hash),'Missing or unchanged G’MIC output for '+id);
    results.add(hash);
    if (id==='cel') {
      await action('split');
      await shot('tablet-creative');
      await action('split');
    }
    if (id==='neon') {
      await resize(393,852);
      await shot('phone-creative');
    }
  }
  await click('[data-creative=none]');
  await page.waitForSelector('[data-do=save]:enabled');
  assert.equal(await signature(),originalSignature);
  await resize(1280,840);
  console.log('APK • G’MIC 9 distinct effects, thumbnails, comparison and reset passed');
  await tool('bubble');
  await action('suggest');
  await adjust('bubbleSize',55);
  await adjust('bubbleRim',85);
  await page.waitForSelector('[data-do=save]:enabled');
  assert.notEqual(await signature(),originalSignature);
  await shot('tablet-bubble');
  await resize(393,852);
  await shot('phone-bubble');
  // Capture the JPEG at the file chooser boundary. Compare only the pixels
  // that the filter changed significantly, excluding the untouched portrait.
  await page.evaluate(()=>{
    const save=developIO.exportFile;
    developIO.exportFile=async file=>{
      developIO.exportFile=save;
      window.testBokehJPEG=file;
      return '已导出';
    };
  });
  await action('save');
  await action('file');
  await page.waitForFunction(()=>!!window.testBokehJPEG);
  const example=await page.evaluate(async()=>{
    const file=window.testBokehJPEG;
    const bitmap=await createImageBitmap(file);
    const out=document.createElement('canvas');
    out.width=bitmap.width;out.height=bitmap.height;
    out.getContext('2d').drawImage(bitmap,0,0);
    bitmap.close();
    const pixels=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    const before=pixels(document.querySelector('.dv-original'));
    const preview=pixels(document.querySelector('.dv-edited'));
    const result=pixels(out);
    let changed=0, sourceError=0, previewError=0;
    for(let i=0;i<result.length;i++) {
      if(Math.abs(before[i]-preview[i])<35) continue;
      changed++;
      sourceError+=Math.abs(before[i]-result[i]);
      previewError+=Math.abs(preview[i]-result[i]);
    }
    const data=await new Promise(resolve=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.readAsDataURL(file);
    });
    return {data,changed,sourceError,previewError,type:file.type,width:out.width,height:out.height};
  });
  assert.equal(example.type,'image/jpeg');
  assert.ok(example.changed>500 && example.previewError<example.sourceError*.35);
  await writeFile('dist/preview/bubble-example.jpg',Buffer.from(example.data,'base64'));
  console.log('APK • bubble JPEG matches edited light sources at '+example.width+' × '+example.height);
  await action('section');
  await page.waitForSelector('[data-do=save]:enabled');
  assert.equal(await signature(),originalSignature);
  await resize(1280,840);
  await tool('recipe');
  await click('[data-look="3"]');
  await tool('black');
  await action('split');
  await shot('tablet-darkroom');
  await action('split');
  await resize(393,852);
  await tool('star');
  await shot('phone-darkroom');
  for (const [width,height] of [[800,1280],[560,320],[844,390],[320,610]]) {
    await resize(width,height);
    await checkLayout();
  }
  await tool('prism');
  await action('suggest');
  await adjust('x',21);
  await adjust('dispersion',78);
  await tool('bubble');
  await action('suggest');
  await tool('color');
  await adjust('temperature',27);
  await click('[data-color=hsl]');
  await click('[data-band="3"]');
  await adjust('h',56);
  await adjust('s',-12);
  await adjust('l',20);
  await resize(844,390);
  await click('[data-color=curve]');
  await page.$eval('.dv-curve',el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
  const graph=await (await page.$('.dv-curve')).boundingBox();
  assert.ok(await page.evaluate(({x,y,width,height})=>
    !!document.elementFromPoint(x+width*.25,y+height*.85)?.closest('.dv-curve'),graph),'Curve touch target is visible');
  await page.touchscreen.tap(graph.x+graph.width*.25,graph.y+graph.height*.85);
  await page.waitForSelector('[data-node="1"][aria-pressed=true]');
  await adjust('tone',20);
  await resize(1280,840);
  await shot('tablet-curves');
  await click('[data-color=lut]');
  await click('[data-lut=night]');
  await adjust('mix',73);
  await resize(393,852);
  await shot('phone-lut');
  await tool('creative');
  await click('[data-creative=cel]');
  await page.waitForSelector('[data-do=save]:enabled');
  await action('recipe');
  await page.type('#dv-name','夜祭');
  await action('store');
  const entry=await page.evaluate(()=>JSON.parse(localStorage['gy:recipes'])[0]);
  assert.equal(entry.values.curve[1],20);
  assert.equal(entry.values.mix,73);
  assert.equal(entry.values.temperature,27);
  assert.deepEqual(entry.values.hsl[3],{h:56,s:-12,l:20});
  assert.equal(entry.values.lut,'night');
  assert.equal(entry.values.creative,'cel');
  assert.equal(entry.values.x,21);
  assert.equal(entry.values.bubble,80);
  assert.equal(await page.evaluate(()=>develop.validRecipes(JSON.parse(localStorage['gy:recipes']))),true);
  console.log('APK • mobile and tablet, curves, HSL, LUT, star, bubble bokeh, prism and split comparison passed');
  // Two large generated files in a restricted album. Keep the originals and their
  // display restrictions intact even after applying the preset across both.
  const id=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');
    const input=[];
    for (const [width,height] of [[3600,2400],[1000,1500]]) {
      canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#d58e55'; ctx.fillRect(0,0,width,height);
      ctx.fillStyle='#ffffff';ctx.fillRect(width*.4,height*.2,12,12);
      const file=await new Promise(r=>canvas.toBlob(r,'image/jpeg'));
      input.push(new File([file],width+'.jpg',{type:'image/jpeg'}));
    }
    return (await library.save({title:'测试',date:'2026-12-18',category:'人像',tags:[],publish:'blocked'},input)).id;
  });
  await page.reload();
  await click('[data-album="'+id+'"]');
  for (const key of ['manage','batch','select-all','batch-edit']) await click('[data-action="'+key+'"]');
  await page.waitForSelector('[data-do=save]:enabled');
  await tool('recipe');
  await click('[data-apply="0"]');
  await action('next');
  await page.waitForSelector('[data-do=save]:enabled');
  await action('save');
  await action('copy');
  await page.waitForSelector('.dv-overlay[hidden]',{timeout:60000});
  const albums=await page.evaluate(async()=>{
    const result=[];
    for (const item of await library.load()) {
      const photos=[];
      for (const photo of item.photos) {
        const file=await library.full(photo.id);
        const bitmap=await createImageBitmap(file);
        const c=document.createElement('canvas');
        c.width=c.height=1;
        const ctx=c.getContext('2d');
        ctx.drawImage(bitmap,0,0,1,1);
        photos.push([bitmap.width,bitmap.height,file.type,...ctx.getImageData(0,0,1,1).data]);
        bitmap.close();
      }
      result.push({id:item.id,publish:item.publish,photos});
    }
    return result;
  });
  const source=albums.find(x=>x.id===id), edited=albums.find(x=>x.id!==id);
  assert.equal(albums.length,2);
  assert.equal(source.publish,'blocked');
  assert.equal(edited.publish,'blocked');
  assert.deepEqual(source.photos.map(p=>p.slice(0,2)),[[3600,2400],[1000,1500]]);
  assert.deepEqual(edited.photos.map(p=>p.slice(0,3)),[[3600,2400,'image/jpeg'],[1000,1500,'image/jpeg']]);
  for (let i=0;i<2;i++) assert.notDeepEqual(source.photos[i].slice(3),edited.photos[i].slice(3));
  await action('back');
  await page.waitForSelector('.dv-shell',{hidden:true});
  await page.evaluate(()=>{ window.Worker = class { constructor() { throw new Error('Offline worker disabled'); } }; });
  await click('[data-action=batch-edit]');
  await page.waitForSelector('[data-do=save]:enabled');
  await tool('creative');
  const before = await signature();
  await click('[data-creative=cyan]');
  await page.waitForSelector('[data-do=save]:enabled');
  assert.notEqual(await signature(),before);
  await tool('white');
  await action('suggest');
  const frame=await (await page.$('.dv-photo')).boundingBox();
  await page.mouse.move(frame.x+frame.width/2,frame.y+frame.height/2);
  await page.mouse.down();
  await page.waitForSelector('.dv-photo.dv-hold');
  await page.mouse.up();
  await page.waitForSelector('.dv-photo:not(.dv-hold)');
  await action('save');
  await page.select('#dv-edge','1600');
  await action('copy');
  await action('stop');
  await page.waitForSelector('.dv-overlay[hidden]');
  assert.equal(await page.evaluate(async()=> (await library.load()).some(a=>a.photos.length===1 && a.photos[0].width===1600)),true);
  assert.deepEqual(errors,[]);
  console.log('APK • persisted recipe, batch resolution, consent, original sizes, hold to compare, inline fallback and batch cancellation passed');
} finally {
  await browser.close();
  server.close();
  await rm(files,{recursive:true,force:true});
}

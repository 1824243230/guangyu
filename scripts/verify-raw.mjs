// Test APK assets against an uncompressed test pattern and optional local camera files.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {globSync} from 'node:fs';
import {makeDng} from '../tests/raw-fixture.mjs';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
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
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage(), errors=[];
  page.setDefaultTimeout(60000);
  page.on('pageerror',error=>{errors.push(error.message); console.log(error.message);});
  page.on('console',msg=>{if (msg.type()==='error') errors.push(msg.text());});
  page.on('request',r=>{if (!r.url().startsWith(origin) && !/^(blob|data):/.test(r.url())) errors.push(r.url());});
  const fixture=join(files,'pattern.dng');
  await writeFile(fixture,makeDng(4100,2160));
  for (const path of [fixture,...process.argv.slice(2)]) {
    await page.goto(origin+'/index.html');
    await page.evaluate(()=>{
      const input = document.createElement('input');
      input.type='file';
      input.id='testRaw';
      input.hidden=true;
      document.body.append(input);
    });
    await (await page.$('#testRaw')).uploadFile(path);
    const result=await page.evaluate(async()=>{
      const file=document.querySelector('#testRaw').files[0];
      const hash=async blob=>new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())).join(',');
      const album=await library.save({title:'RAW',category:'日常',date:'2026-12-30',tags:[]},[file]);
      const photo=album.photos[0];
      const engine=developIO.renderer();
      try {
        const settings={bubble:80, bubblePoints:[{x:.3,y:.4}],exposure:5, temperature:8, glow:15};
        const jpeg=await developIO.jpeg(photo,0,settings,engine);
        const image=await createImageBitmap(jpeg);
        const canvas=document.createElement('canvas');
        canvas.width=32; canvas.height=32;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        const sample=image=>{
          ctx.drawImage(image,0,0,32,32);
          return ctx.getImageData(0,0,32,32).data;
        };
        const rendered=sample(image);
        const source=await library.full(photo.id);
        const preview=await GYRaw.decode(source,{preview:true});
        const original=sample(preview);
        preview.close();
        const originalBytes=(await hash(source))===(await hash(file));
        const size=[image.width,image.height];
        image.close();
        let delta=0;
        for (let i=0;i<rendered.length;i++) delta+=Math.abs(rendered[i]-original[i]);
        let small;
        if (file.name==='pattern.dng') {
          const share=await createImageBitmap(await developIO.jpeg(photo,1600,settings,engine));
          small=[share.width,share.height];
          share.close();
        }
        return {ext:GYRaw.extension(file),source:[photo.width,photo.height],size,originalBytes,
          changed:delta>rendered.length,type:jpeg.type,bytes:jpeg.size,small};
      } finally { engine.close(); }
    });
    assert.deepEqual(result.size,result.source);
    assert.ok(result.originalBytes && result.changed);
    assert.equal(result.type,'image/jpeg');
    if (path===fixture) {
      assert.deepEqual(result.size,[4100,2160]);
      assert.deepEqual(result.small,[1600,842]);
    }
    console.log('APK RAW',JSON.stringify(result));
  }
  // High-entropy input makes a real camera-sized JPEG above the previous file
  // size ceiling. Simulate the native callbacks and read every exported chunk.
  const large=await page.evaluate(async()=>{
    const width=5200,height=3600, data=new Uint8ClampedArray(width*height*4);
    let random=42;
    for(let i=0;i<data.length;i+=4){
      random=(Math.imul(random,1664525)+1013904223)>>>0;
      data[i]=random>>>24; data[i+1]=random>>>16&255; data[i+2]=random>>>8&255; data[i+3]=255;
    }
    const file=await GYJpeg.encode({data,width,height});
    const image=await createImageBitmap(file);
    const size=[image.width,image.height];
    image.close();
    let written=0;
    window.GuangyuJpeg={
      begin(){queueMicrotask(()=>develop.nativeResult('ready'));},
      write(text){
        written+=atob(text).length;
        queueMicrotask(()=>develop.nativeResult(written===file.size ? 'saved' : 'next'));
      },
      abort(){throw new Error('unexpected abort');}
    };
    await developIO.exportFile(file);
    return {bytes:file.size,written,size};
  });
  assert.deepEqual(large.size,[5200,3600]);
  assert.equal(large.bytes,large.written);
  assert.ok(large.bytes>32*1024*1024);
  console.log('APK JPEG bridge',JSON.stringify(large));
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  server.close();
  await rm(files,{recursive:true,force:true});
}

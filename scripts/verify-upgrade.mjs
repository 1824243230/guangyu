// Simulate keeping a WebView origin and its storage while installing a newer asset bundle.
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { homedir } from 'node:os';
import puppeteer from 'puppeteer-core';

const previous = process.argv[2] || 'dist/v1.1.1/Guangyu.apk';
const latest = 'dist/Guangyu.apk';
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '.toolchain/sdk';
const build = join(sdk, 'build-tools/36.0.0');
const env = {...process.env, JAVA_HOME:process.env.JAVA_HOME || join(process.cwd(),'.toolchain/jdk')};
env.PATH = join(env.JAVA_HOME, 'bin') + ':' + env.PATH;

function inspect(file) {
  const run = (tool, ...args) => execFileSync(join(build,tool),[...args, file], {env,encoding:'utf8'});
  const cert = run('apksigner','verify','--print-certs').match(/certificate SHA-256 digest: (\w+)/)[1];
  const [,id,version] = run('aapt2','dump','badging').match(/package: name='([^']+)' versionCode='(\d+)'/);
  assert.deepEqual([...run('aapt2','dump','permissions').matchAll(/uses-permission[^']*'([^']+)'/g)].map(m=>m[1]).sort(),
    Number(version) >= 15 && Number(version) < 25 ? ['android.permission.ACCESS_NETWORK_STATE','android.permission.INTERNET'] :
      Number(version) >= 14 ? ['android.permission.INTERNET'] : []);
  return {cert,id,version:Number(version)};
}
const a = inspect(previous), b = inspect(latest);
const assets = execFileSync('unzip',['-Z1',latest],{encoding:'utf8'}).split('\n');
assert.deepEqual(assets.filter(name=>/^assets\/(?:wireless|remote|pose-art|poses-[\w-]+)\.(?:js|css)$/.test(name)),[]);
assert.equal(b.cert,a.cert);
assert.equal(b.id,a.id);
assert.ok(b.version > a.version);
console.log('Verified package and signing identity, versionCode',a.version,'->',b.version);

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const host = 'https://appassets.androidplatform.net';
const types = {'.js':'application/javascript','.css':'text/css','.html':'text/html',
  '.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml'};
const browser = await puppeteer.launch({executablePath,args:['--no-sandbox']});
try {
  let bundle = previous;
  const page = await browser.newPage();
  await page.setViewport({width:393,height:852,isMobile:true,hasTouch:true});
  page.setDefaultTimeout(6000);
  await page.setRequestInterception(true);
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (['blob:','data:'].includes(url.protocol)) return request.continue();
    if (url.origin !== host || !types[extname(url.pathname)]) {
      errors.push(url.href);
      return request.abort();
    }
    const body = execFileSync('unzip',['-p',bundle,'assets'+url.pathname]);
    return request.respond({contentType:types[extname(url.pathname)],body,
      headers:{'Cache-Control':'no-store'}});
  });
  await page.goto(host + '/index.html');
  await page.waitForSelector('.hero');
  await page.click('[data-action=theme]');
  const supportsCards = a.version >= 2;
  if (supportsCards) {
    await page.click('[data-scene-choice=festival]');
    await page.click('.open-card');
    await page.locator('#card-form [name=name]').fill('旧名片');
    await page.locator('#card-form [name=contact]').fill('previous@example.com');
    await page.click('[data-card=save]');
    await page.waitForSelector('.card-shell[data-mode=show]');
    await page.click('[data-card=close]');
  }
  const id = await page.evaluate(async oldReceiver => {
    const file = await new Promise(resolve => {
      const canvas = document.createElement('canvas');
      canvas.width = 120;
      canvas.height = 80;
      canvas.toBlob(resolve);
    });
    const hash = oldReceiver ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),
      n=>n.toString(16).padStart(2,'0')).join('') : undefined;
    const album = await library.save({title:'跨版本测试', tags:['旧相册'],date:'2025-10-02',category:'随拍',publish:'private'},
      [new File([file],'sample.png',{type:file.type})],null,hash);
    if (oldReceiver && album.photos[0].receivedHash!==hash) throw Error('Missing old receive record');
    document.querySelector('[data-like=s1]').click();
    return album.id;
  },a.version===24);
  // Generate a real legacy preset with the old APK, then apply the migrated
  // settings to the same deterministic swatches with the newer engine.
  const legacy = a.version>=26 && await page.evaluate(portraits=>{
    const canvas=document.createElement('canvas');
    canvas.width=40;canvas.height=24;
    develop.open({photos:[{name:'参考.png',src:canvas.toDataURL()}]});
    const click=selector=>document.querySelector(selector).click();
    click('[data-tool=recipe]');
    click(portraits?'[data-look="10"]':'[data-look="1"]');
    click('[data-do=recipe]');
    document.querySelector('#dv-name').value='升级前预设';
    click('[data-do=store]');
    const stored=JSON.parse(localStorage['gy:recipes'])[0];
    const swatch=new ImageData(new Uint8ClampedArray([60,95,155,255,225,152,90,255,127,127,127,255]),3,1);
    GYColor.apply(swatch,stored.values);
    return {stored,bytes:[...swatch.data]};
  },a.version>=27);
  bundle = latest;
  await page.reload();
  await page.waitForSelector('.open-card');
  assert.deepEqual(await page.evaluate(async () => {
    const [album] = await library.load();
    const full = await library.full(album.photos[0].id);
    return [album.id,album.title,album.tags[0],full.size>0,album.publish,
      document.documentElement.dataset.scene,document.querySelector('[data-like=s1]').ariaPressed];
  }), [id,'跨版本测试','旧相册',true,'private','festival','true']);
  if (supportsCards) assert.equal(await page.evaluate(()=>photoCard.name()), '旧名片');
  if (legacy) {
    const upgraded=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');
      const click=selector=>document.querySelector(selector).click();
      develop.open({photos:[{name:'参考.png',src:canvas.toDataURL()}]});
      click('[data-tool=recipe]');
      click('[data-apply="0"]');
      click('[data-do=recipe]');
      document.querySelector('#dv-name').value='升级后预设';
      click('[data-do=store]');
      const stored=JSON.parse(localStorage['gy:recipes'])[0];
      const swatch=new ImageData(new Uint8ClampedArray([60,95,155,255,225,152,90,255,127,127,127,255]),3,1);
      GYColor.apply(swatch,stored.values);
      develop.back();
      if (develop.isOpen()) throw new Error("Legacy recipe migration did not finish");
      return {stored,bytes:[...swatch.data]};
    });
    assert.equal(upgraded.stored.values.skinProtect,a.version===26 ? 0 : 76);
    for (const [key,value] of Object.entries(legacy.stored.values)) assert.deepEqual(upgraded.stored.values[key],value);
    assert.deepEqual(upgraded.bytes,legacy.bytes);
    console.log('Verified preset migration from versionCode '+a.version+', unchanged settings and color swatches');
  }
  assert.equal(await page.evaluate(()=>!!(window.wireless || window.remoteCamera ||
    document.querySelector('[data-action=ideas],[data-action=wireless],[data-action=remote]'))),false);
  if (a.version===24) assert.ok(await page.evaluate(async()=>{
    const [album]=await library.load(), photo=album.photos[0];
    const bytes=await (await library.full(photo.id)).arrayBuffer();
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
      n=>n.toString(16).padStart(2,'0')).join('');
    return hash===photo.receivedHash;
  }));
  console.log('Verified removal of retired assets and shortcuts, and preservation of previously imported originals');
  console.log('Verified album, tags, original, favorite, theme and any existing card after asset upgrade');
  await page.locator('[data-album=s1]').click();
  await page.click('[data-action=manage]');
  await page.click('[data-action=delete]');
  await page.click('#submit');
  await page.waitForSelector('.hero');
  await page.reload();
  await page.waitForSelector('.hero');
  assert.deepEqual(await page.evaluate(async () => {
    const [album] = await library.load();
    const full = await library.full(album.photos[0].id);
    return [album.id,full.size>0,JSON.parse(localStorage['gy:likes']).includes('s1'),
      document.querySelector('[data-album=s1]'),document.documentElement.dataset.scene];
  }), [id,true,false,null,'festival']);
  if (supportsCards) assert.equal(await page.evaluate(()=>photoCard.name()), '旧名片');
  console.log('Verified example deletion persists without affecting imported photos or settings');

  await page.click('[data-action=theme]');
  await page.click('[data-scene-choice=sakura]');
  await page.click('.open-card');
  if (supportsCards) {
    await page.click('[data-card=edit]');
    assert.equal(await page.$eval('#card-form [name=contact]',el=>el.value),'previous@example.com');
  }
  for (const [key,value] of Object.entries({name:'晴野',gear:'Sony α7 IV · FE 85mm F1.8',
    style:'日系人像 · Cosplay · 漫展',contact:'hello@example.com'})) {
    await page.locator('#card-form [name='+key+']').fill(value);
  }
  await page.evaluate(()=> {window.GuangyuCard={savePng(png){window.cardResult=png;}};});
  await page.click('[data-card=save]');
  await page.locator('[data-card=export]').click();
  await page.waitForFunction(()=>window.cardResult);
  const result = await page.evaluate(async () => {
    const [,bytes] = window.cardResult.split(',');
    const blob = new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:'image/png'});
    return {bytes,code:await photoQR.scan(blob)};
  });
  assert.equal(result.code, 'hello@example.com');
  await mkdir('dist/preview',{recursive:true});
  await writeFile('dist/preview/card-example.png',Buffer.from(result.bytes,'base64'));
  assert.deepEqual(errors, []);
  console.log('Verified a scannable PNG rendered from the new APK');
} finally {
  await browser.close();
}

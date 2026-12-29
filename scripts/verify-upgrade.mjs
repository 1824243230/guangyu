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
    Number(version) >= 15 ? ['android.permission.ACCESS_NETWORK_STATE','android.permission.INTERNET'] :
      Number(version) >= 14 ? ['android.permission.INTERNET'] : []);
  return {cert,id,version:Number(version)};
}
const a = inspect(previous), b = inspect(latest);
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
  const id = await page.evaluate(async () => {
    const file = await new Promise(resolve => {
      const canvas = document.createElement('canvas');
      canvas.width = 120;
      canvas.height = 80;
      canvas.toBlob(resolve);
    });
    const album = await library.save({title:'跨版本测试', tags:['旧相册'],date:'2025-10-02',category:'随拍'},
      [new File([file],'sample.png',{type:file.type})]);
    document.querySelector('[data-like=s1]').click();
    return album.id;
  });
  const supportsPoses=await page.evaluate(()=>typeof window.studio?.open==='function');
  const oldPose='.st-idea [data-key=pose-jump]';
  if (supportsPoses) {
    await page.evaluate(()=>studio.open('ideas'));
    await page.waitForSelector(oldPose);
    for (const action of ['favorite','done']) {
      const control=oldPose+'[data-st='+action+']';
      await page.locator(control).click();
      await page.waitForSelector(control+'[aria-pressed=true]');
    }
    await page.evaluate(()=>studio.back());
  }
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
  console.log('Verified album, tags, original, favorite, theme and any existing card after asset upgrade');
  if (supportsPoses) {
    await page.evaluate(()=>studio.open('ideas'));
    await page.waitForSelector(oldPose);
    assert.equal(await page.$$eval(oldPose+'[aria-pressed=true]',els=>els.length),2);
    assert.equal(await page.$$eval('.st-idea',els=>els.length),76);
    await page.evaluate(()=>studio.back());
    console.log('Verified pose favorites and completed marks survived the upgrade');
  }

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

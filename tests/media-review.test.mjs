import assert from 'node:assert/strict';
import {globSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {after, before, test} from 'node:test';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const web = fileURLToPath(new URL('../web/', import.meta.url));
const bytes = await sharp(join(web, 'assets/photos/s1-1.webp')).resize(80).jpeg().toBuffer();
let browser;
before(async () => { browser = await puppeteer.launch({executablePath,args:['--no-sandbox']}); });
after(async () => browser?.close());

async function edit(t) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  t.after(async () => { await context.close(); assert.deepEqual(errors,[]); });
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (req.url().startsWith('blob:')) return req.continue();
    if (req.url().endsWith('/photo.jpg')) return req.respond({contentType:'image/jpeg',body:bytes});
    return req.respond({contentType:'text/html', body:'<!doctype html><body></body>'});
  });
  await page.goto('https://appassets.androidplatform.net/');
  await page.evaluate(()=>{
    window.icon = ()=>'';
    window.Worker = undefined;
    window.click = selector=>document.querySelector(selector).click();
  });
  const scripts = ['raw','library','vendor/raw/jpeg','develop-jpeg','develop-color','develop-optics','develop-creative','develop-io','develop-presets','develop-scopes','develop'];
  for (const script of scripts) await page.addScriptTag({path:join(web,script+'.js')});
  await page.evaluate(()=>{
    const photos = ['one','two'].map(name=>({name,src:'/photo.jpg'}));
    develop.open({photos,onAlbum:()=>{},date:'2026-12-29'});
    click('[data-do=suggest]');
  });
  await page.waitForSelector('[data-do=save]:enabled');
  return page;
}

test('Saving only one JPEG does not dismiss the unsaved batch, saving both does', async t=>{
  const page = await edit(t);
  await page.evaluate(()=>{ developIO.exportFile = async ()=>'已导出'; });
  for (const last of [false,true]) {
    await page.evaluate(()=>{ click('[data-do=save]'); click('[data-do=file]'); });
    await page.waitForSelector('.dv-overlay[hidden]');
    await page.evaluate(()=>develop.back());
    if (!last) {
      assert.ok(await page.$('[data-do=resume]'));
      await page.evaluate(()=>{ click('[data-do=resume]'); click('[data-do=next]'); });
      await page.waitForSelector('[data-do=save]:enabled');
    }
  }
  assert.equal(await page.$('.dv-shell'),null);
});

test('Removing the only saved copy of a recipe restores the unsaved changes prompt', async t=>{
  const page = await edit(t);
  await page.evaluate(()=>{
    click('[data-do=recipe]');
    document.querySelector('#dv-name').value='临时';
    click('[data-do=store]');
    click('[data-tool=recipe]');
    click('[data-remove-recipe]');
    click('[data-do=delete]');
    develop.back();
  });
  assert.ok(await page.$('[data-do=resume]'));
});

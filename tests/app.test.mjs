import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { interceptAssets, origin, web } from './local-assets.mjs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
let browser;
before(async () => { browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox'] }); });
after(async () => browser?.close());

async function openApp(t, mobile = false) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(4000);
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewport({ width: mobile ? 390 : 1280, height: 844, hasTouch: true, isMobile: true });

  await interceptAssets(page, errors);
  async function start() {
    await page.goto(origin + '/index.html');
    await page.waitForSelector('.hero h1');
  }
  await start();

  const click = selector => page.locator(selector).click();
  const text = selector => page.$eval(selector, el => el.textContent.trim());
  const count = selector => page.$$eval(selector, els => els.length);
  const attr = (selector, key) => page.$eval(selector, (el, name) => el.getAttribute(name), key);
  const fill = (selector, value) => page.locator(selector).fill(value);
  const upload = async (...names) => {
    const field = await page.waitForSelector('#files');
    await field.uploadFile(...names.map(name => join(web, 'assets/photos', name)));
    assert.equal(await count('#upload-preview img'), names.length);
  };
  const submit = async () => {
    await click('#submit');
    await page.waitForFunction(() => !document.querySelector('#sheet').open
      || document.querySelector('#form-error').textContent);
    assert.equal(await count('#sheet[open]'), 0, await page.$eval('#sheet', el => el.innerText));
  };
  const go = async name => {
    if (name === 'tags') {
      await go('categories');
      return click('#main [data-page=tags]');
    }
    return click((mobile ? '#bottom' : '.desktop-nav') + ' [data-page="' + name + '"]');
  };
  const back = async (consumed = true) => {
    assert.equal(await page.evaluate(() => window.handleAndroidBack()), consumed);
  };
  return { page, start, click, text, count, attr, fill, upload, submit, go, back };
}

test('Home shortcuts fit one row on narrow phones and tablets', async t => {
  const { page } = await openApp(t, true);
  for (const width of [320,390,721,1280]) {
    await page.setViewport({width,height:800,hasTouch:true,isMobile:true});
    const tools = await page.$$eval('.quick-tools button', buttons => buttons.map(button => {
      const {top,left,right,width} = button.getBoundingClientRect();
      return {action:button.dataset.action,top,fits:width>0 && left>=0 && right<=innerWidth &&
        button.scrollWidth<=button.clientWidth+1};
    }));
    assert.deepEqual(tools.map(tool=>tool.action), ['exhibit','curate','jobs','light','compare']);
    assert.ok(tools.every(tool=>tool.fits && tool.top===tools[0].top),width+'px');
  }
});

test('Gallery filters, date sort, album and viewer favorites, Android back', async t => {
  const { page, click, text, count, attr, go, back, start } = await openApp(t);
  await back(false);
  await click('[data-action="explore"]');
  assert.equal(await count('.open-photo'), 16);
  await click('[data-filter="风光"]');
  assert.equal(await count('.open-photo'), 8);
  await page.select('#sort', 'old');
  assert.match(await attr('.open-photo img', 'src'), /s3-1.webp$/);
  await click('#main [data-page="albums"]');
  assert.equal(await count('.open-album'), 8);
  await click('[data-album="s1"]');
  assert.equal(await text('h1'), '海风与电车');
  assert.equal(await count('[data-action="manage"]'), 1);
  await click('[data-like="s1"]');
  await click('[data-photo="1"]');
  assert.equal(await text('.viewer-count'), '2 / 2');
  await click('.viewer-heart');
  await back();
  assert.equal(await count('.viewer-shell'), 0);
  assert.equal(await attr('[data-like="s1-2"]', 'aria-pressed'), 'true');
  await back();
  assert.equal(await text('h1'), '全部相册');
  await start();
  await go('likes');
  assert.equal(await count('.open-album'), 1);
  assert.equal(await count('.open-photo'), 1);
  await click('.open-photo');
  await click('.viewer-heart');
  await back();
  assert.equal(await count('.open-photo'), 0);
  await click('[data-like="s1"]');
  assert.equal(await count('.empty'), 1);
  await back();
  await back(false);
});

test('Phone navigation, category, tag, search and preserved query', async t => {
  const { click, text, count, attr, fill, go, back } = await openApp(t, true);
  await go('categories');
  await click('[data-category="风光"]');
  assert.equal(await count('.open-album'), 4);
  await click('[data-action="back"]');
  assert.equal(await text('h1'), '分类');
  await go('tags');
  await click('[data-tag="夏日"]');
  assert.equal(await count('.open-album'), 3);
  await click('[data-album="s1"]');
  await click('[data-tag="镰仓"]');
  assert.equal(await count('.open-album'), 1);
  await back();
  await click('[data-action="search"]');
  await fill('#query', '没有这个结果');
  assert.equal(await count('#results .empty'), 1);
  await fill('#query', 'cOsPlAy');
  assert.equal(await count('#results .open-album'), 2);
  await fill('#query', '海风');
  assert.equal(await count('#results .open-photo'), 2);
  await click('#results .open-album');
  await back();
  assert.equal(await attr('#query', 'value'), '海风');
  await back();
  assert.equal(await text('h1'), '海风与电车');
});

test('Local imports, appending, cover, metadata, restart and confirmed deletion', async t => {
  const { page, click, text, count, attr, fill, upload, submit, go, back, start } = await openApp(t);
  await click('[data-action="import"]');
  await fill('#albumTitle', '旅行 <海> & 风');
  await click('#submit');
  assert.match(await text('#form-error'), /照片/);
  await upload('s1-1.webp', 's2-2.webp');
  await fill('[name="category"]', '街头');
  await fill('[name="tags"]', '旅行，夏 #旅行、街巷');
  await submit();
  assert.equal(await text('h1'), '旅行 <海> & 风');
  assert.equal(await count('.detail-tags button'), 3);
  assert.equal(await count('.open-photo'), 2);
  const album = await attr('.page-actions .like', 'data-like');
  await click('.page-actions .like');
  await click('[data-action="manage"]');
  await click('[data-action="append"]');
  await upload('s3-1.webp');
  await submit();
  assert.equal(await count('.open-photo'), 3);
  await click('.photo-card:last-child [data-cover]');
  await page.waitForSelector('.photo-card:first-child img[alt="s3-1.webp"]');
  await click('[data-action="edit"]');
  await fill('#albumTitle', '海与雪');
  await fill('[name="tags"]', '取景地');
  await submit();
  await back();
  assert.equal(await count('[data-action="append"]'), 0);
  await go('home');
  await click('[data-action="import"]');
  await page.select('#destination', album);
  await upload('s4-1.webp');
  await submit();
  assert.equal(await count('.open-photo'), 4);
  await start();
  assert.equal(await text('.card-title'), '海与雪');
  await click('.avatar');
  await click('[data-action="samples"]');
  await back();
  assert.equal(await count('.open-album'), 1);
  assert.equal(await attr('.open-album', 'data-album'), album);
  await click('[data-action="search"]');
  await fill('#query', 'S2-2.WEBP');
  assert.equal(await count('#results .open-photo'), 1);
  await click('#results .open-photo');
  await page.waitForFunction(() => document.querySelector('.viewer-image').naturalWidth === 864);
  await click('.viewer-heart');
  await back();
  await go('likes');
  assert.equal(await count('.open-photo'), 1);
  await click('.open-album');
  assert.equal(await attr('.open-photo img', 'alt'), 's3-1.webp');
  assert.equal(await text('[data-category]'), '街头');
  assert.equal(await text('.detail-tags button'), '# 取景地');
  await click('[data-action="manage"]');
  await click('.photo-card:nth-child(3) [data-remove]');
  await back();
  assert.equal(await count('.open-photo'), 4);
  await click('.photo-card:nth-child(3) [data-remove]');
  await submit();
  assert.equal(await count('.open-photo'), 3);
  await click('[data-action="delete"]');
  await submit();
  assert.equal(await count('.likes .empty'), 1);
  await start();
  assert.equal(await count('[data-album="' + album + '"]'), 0);
  await go('likes');
  assert.equal(await count('.empty'), 1);
});

test('Profile and theme persist, hiding and restoring examples keeps favorites', async t => {
  const { click, text, count, attr, fill, submit, go, back, start } = await openApp(t, true);
  await click('[data-like="s1"]');
  await click('.avatar');
  await click('[data-action="profile"]');
  await fill('[name="name"]', '我的光屿');
  await fill('[name="intro"]', '散步与相机');
  await submit();
  await click('.settings [data-action="theme"]');
  await click('[data-scene-choice="festival"]');
  await click('[data-action="samples"]');
  await back();
  assert.equal(await count('.open-album'), 0);
  await start();
  assert.equal(await text('h1'), '我的光屿');
  assert.equal(await text('.hero-copy p'), '散步与相机');
  assert.equal(await attr('html', 'data-theme'), 'dark');
  assert.equal(await count('.empty [data-action="import"]'), 1);
  await go('likes');
  assert.equal(await count('.empty'), 1);
  await click('.avatar');
  await click('[data-action="samples"]');
  await click('.settings [data-action="theme"]');
  await click('[data-scene-choice="summer"]');
  await start();
  assert.equal(await attr('html', 'data-theme'), 'light');
  assert.equal(await attr('[data-like="s1"]', 'aria-pressed'), 'true');
});

test('Phone rotation during import and Android back after deleting the last photo', async t => {
  const { page, click, upload, submit, attr, count, back } = await openApp(t, true);
  await click('[data-action="import"]');
  await upload('s1-1.webp');
  await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true });
  await submit();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const album = await attr('.page-actions .like', 'data-like');
  await click('.summary [data-category]');
  await click('[data-album="' + album + '"]');
  await click('[data-action="manage"]');
  await click('[data-remove]');
  await submit();
  if (!await count('.hero')) await back();
  assert.equal(await count('.hero'), 1);
  await back(false);
});

test('System-camera input accepts new items alongside selected photos when enabled', async t => {
  const { page, start, click, count, upload, submit, attr, back } = await openApp(t, true);
  await click('.import');
  assert.equal(await count('#capture'), 0);
  await back();
  await page.setUserAgent(await browser.userAgent() + ' GuangyuCapture/1');
  await start();
  await click('.import');
  assert.equal(await attr('#capture', 'capture'), 'environment');
  await upload('s1-1.webp');
  const capture = await page.$('#capture');
  await capture.uploadFile(join(web, 'assets/photos/s2-1.webp'));
  await capture.uploadFile(join(web, 'assets/photos/s3-1.webp'));
  assert.equal(await count('#upload-preview img'), 3);
  await submit();
  assert.equal(await count('.open-photo'), 3);
  assert.equal(await attr('.photo-card:last-child img', 'alt'), 's3-1.webp');
});

test('Deleting a category’s final album resets a stale filter when returning', async t => {
  const { click, go, fill, count, upload, submit } = await openApp(t, true);
  await click('.import');
  await upload('p1-1.webp');
  await fill('[name=category]', '街头');
  await submit();
  await go('albums');
  await click('[data-filter="街头"]');
  assert.equal(await count('.open-album'), 1);
  await click('.open-album');
  await click('[data-action=manage]');
  await click('[data-action=delete]');
  await submit();
  assert.equal(await count('.open-album'), 8);
  assert.equal(await count('[data-filter=""][aria-pressed=true]'), 1);
});

test('Legacy dark preference migrates, all eight themes and motion choices persist', async t => {
  const { page, click, start, attr, count, back } = await openApp(t, true);
  await page.evaluate(() => {
    localStorage.setItem('gy:dark','true');
    localStorage.setItem('gy:profile',JSON.stringify({name:'旅拍',intro:'沿途人像',samples:true}));
    localStorage.setItem('gy:likes','["s1"]');
  });
  await page.emulateMediaFeatures([{ name:'prefers-reduced-motion', value:'reduce' }]);
  await start();
  assert.equal(await attr('html','data-scene'),'festival');
  assert.equal(await attr('html','data-motion'),'off');
  const pick = () => click('#topbar [data-action=theme]');
  await pick();
  assert.equal(await count('#sheet [data-scene-choice]'),8);
  await click('#sheet [data-action=motion]');
  await back();
  assert.equal(await attr('html','data-motion'),'on');
  for (const name of ['summer','sakura','festival','snow','maple','film','neon','galaxy']) {
    await pick();
    await click('[data-scene-choice=' + name + ']');
    assert.equal(await count('dialog[open]'),0);
    await page.waitForFunction(() => document.querySelector('.theme-effects').width > 0);
    assert.equal(await attr('html','data-scene'),name);
    assert.equal(await attr('[data-like=s1]','aria-pressed'),'true');
    assert.equal(await page.$eval('.hero h1', el=>el.innerText),'旅拍');
  }
  await start();
  assert.equal(await attr('html','data-scene'),'galaxy');
  assert.equal(await attr('html','data-motion'),'on');
  await click('.avatar');
  await click('.settings [data-action=motion]');
  await start();
  assert.equal(await attr('html','data-motion'),'off');
});

test('Delete one example via a tag, cancel first, preserve imports, filters and other favorites after restart', async t => {
  const { page, click, text, attr, count, fill, upload, submit, back, start, go } = await openApp(t, true);
  await click('.import');
  await upload('s1-1.webp');
  await fill('#albumTitle', '海风与电车');
  await submit();
  const imported = await attr('.page-actions .like', 'data-like');
  await click('.page-actions .like');
  await click('.photo-card .like');
  await go('albums');
  await click('[data-like=p1]');
  await go('tags');
  await click('[data-tag=镰仓]');
  await click('[data-album=s1]');
  await click('[data-like=s1]');
  await click('[data-like=s1-1]');
  assert.equal(await count('[data-action=manage]'), 1);
  await click('[data-action=manage]');
  assert.equal(await count('[data-action=append],[data-action=edit]'), 0);
  await click('[data-action=delete]');
  assert.match(await text('#sheet'), /示例.*海风与电车.*2 张照片/s);
  await back();
  assert.equal(await count('.open-photo'), 2);
  await click('[data-action=delete]');
  await submit();
  assert.equal(await text('h1'), '标签');
  assert.equal(await count('[data-tag=镰仓]'), 0);
  await start();
  await click('.avatar');
  await click('[data-action=samples]');
  await click('[data-action=samples]');
  await go('albums');
  assert.equal(await count('.open-album'), 8);
  assert.equal(await count('[data-album=s1]'), 0);
  await click('[data-action=search]');
  await fill('#query', '海风与电车');
  assert.equal(await count('#results .open-album'), 1);
  assert.equal(await attr('#results .open-album','data-album'), imported);
  assert.equal(await count('#results .open-photo'), 0);
  await go('likes');
  assert.equal(await count('.open-album'), 2);
  assert.equal(await count('.open-photo'), 1);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage['gy:likes']).some(id => id.startsWith('s1'))), false);
  await click('.open-photo');
  await page.waitForFunction(() => document.querySelector('.viewer-image').naturalWidth === 864);
});

test('Example cover and individual removals persist, failed writes never report success, last photo removes album', async t => {
  const { page, click, count, attr, text, start, submit, back, go } = await openApp(t);
  await click('[data-album=p1]');
  await click('[data-like=p1]');
  await click('[data-like=p1-2]');
  assert.equal(await count('[data-action=manage]'), 1);
  await click('[data-action=manage]');
  await click('[data-cover=p1-2]');
  await start();
  assert.match(await attr('[data-album=p1] img','src'), /p1-2.webp$/);
  await click('[data-album=p1]');
  await click('[data-action=manage]');
  await click('[data-remove=p1-2]');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('full','QuotaExceededError'); };
  });
  await click('#submit');
  assert.match(await text('#form-error'), /空间|存储/);
  await back();
  assert.equal(await count('.open-photo'), 2);
  await start();
  await click('[data-album=p1]');
  assert.equal(await attr('[data-like=p1-2]','aria-pressed'), 'true');
  await click('[data-action=manage]');
  await click('[data-remove=p1-2]');
  await submit();
  assert.equal(await count('.open-photo'), 1);
  await start();
  assert.match(await attr('[data-album=p1] img','src'), /p1-1.webp$/);
  await go('likes');
  assert.equal(await count('.open-photo'), 0);
  await click('[data-album=p1]');
  await click('[data-action=manage]');
  await click('[data-remove=p1-1]');
  assert.match(await text('#sheet'), /最后一张/);
  await submit();
  assert.equal(await count('.likes .empty'), 1);
  await start();
  await go('categories');
  assert.equal(await count('[data-category=Cosplay]'), 0);
});

test('Bulk deletion and explicit restoration of examples never delete imported originals', async t => {
  const { click, count, text, attr, upload, submit, back, start, go } = await openApp(t, true);
  await click('[data-like=p1]');
  await click('.import');
  await upload('s3-1.webp');
  await submit();
  const imported = await attr('.page-actions .like', 'data-like');
  await click('.avatar');
  assert.equal(await count('[data-action=delete-samples]'), 1);
  await click('[data-action=delete-samples]');
  assert.match(await text('#sheet'), /8 本.*16 张/);
  await back();
  await click('[data-action=delete-samples]');
  await submit();
  await start();
  await go('albums');
  assert.equal(await count('.open-album'), 1);
  assert.equal(await attr('.open-album','data-album'), imported);
  await click('.open-album');
  assert.equal(await attr('.open-photo img','alt'), 's3-1.webp');
  await click('.avatar');
  await click('[data-action=restore-samples]');
  await submit();
  await start();
  await go('albums');
  assert.equal(await count('.open-album'), 9);
  assert.equal(await attr('[data-like=p1]','aria-pressed'), 'false');
  await click('#main [data-page=gallery]');
  assert.equal(await count('.open-photo'), 17);
});

test('Replacing selected files updates the suggested album name and preserves manual edits', async t => {
  const { click, upload, page, fill } = await openApp(t, true);
  await click('.import');
  const title = () => page.$eval('#albumTitle', el => el.value);
  await upload('s1-1.webp');
  assert.equal(await title(), 's1-1');
  await upload('p3-1.webp');
  assert.equal(await title(), 'p3-1');
  await fill('#albumTitle', '我喜欢的照片');
  await upload('p4-1.webp');
  assert.equal(await title(), '我喜欢的照片');
});

test('Profile save failure keeps the editor and its draft open for retry', async t => {
  const { page, click, fill, text, count, submit, start } = await openApp(t, true);
  await click('.avatar');
  await click('[data-action=profile]');
  await fill('[name=name]', '春日旅途');
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function(...args) {
      Storage.prototype.setItem = set;
      throw new DOMException('quota','QuotaExceededError');
    };
  });
  await click('#submit');
  assert.equal(await count('#sheet[open]'), 1);
  assert.match(await text('#form-error'), /存储空间/);
  assert.equal(await text('.identity h2'), '光影手记');
  await submit();
  await start();
  assert.equal(await text('.hero h1'), '春日旅途');
});

test('Clearing a hidden collection leaves a usable empty app and restores only on request', async t => {
  const { click, attr, count, text, submit, back, start, go } = await openApp(t, true);
  await click('.avatar');
  await click('[data-action=samples]');
  await click('[data-action=delete-samples]');
  await submit();
  await start();
  assert.equal(await count('.hero + .home .empty'), 1);
  for (const tab of ['albums','tags','categories','likes']) {
    await go(tab);
    assert.equal(await count('#main .empty'), 1, tab);
  }
  await click('.avatar');
  await click('[data-action=restore-samples]');
  await back();
  assert.equal(await count('[data-action=delete-samples]'), 0);
  await click('[data-action=restore-samples]');
  await submit();
  await start();
  assert.equal(await text('.card-title'), '樱落时分');
  await click('.avatar');
  assert.equal(await attr('[data-action=samples]', 'aria-checked'), 'true');
  assert.equal(await count('[data-action=restore-samples]'), 0);
});

test('Search, sample management, and confirmation fit narrow phones, split screens and rotating tablets', async t => {
  const { page, click, count, fill, submit, back } = await openApp(t,true);
  await click('[data-action=search]');
  await fill('#query', '星轨幻想');
  await click('#results [data-album=p2]');
  await click('[data-action=manage]');
  for (const [width,height] of [[320,640],[360,780],[844,390],[600,768],[720,960],[721,960],[921,576],[1280,800],[800,1280]]) {
    await page.setViewport({ width,height,isMobile:true,hasTouch:true });
    const fit = await page.evaluate(() => {
      const edge = el => el.getBoundingClientRect().right <= innerWidth;
      return document.documentElement.scrollWidth <= innerWidth &&
        ['.avatar','[data-action=delete]','[data-action=manage]'].every(s=>edge(document.querySelector(s)));
    });
    assert.equal(fit,true,width + 'px');
    await click('[data-action=delete]');
    assert.ok(await page.$eval('#submit', el => {
      const box = el.getBoundingClientRect();
      return box.top > 0 && box.bottom <= innerHeight && box.right <= innerWidth;
    }),width + 'px confirmation');
    await back();
  }
  await click('[data-action=delete]');
  await submit();
  assert.equal(await count('#results .empty'),1);
  assert.equal(await count('#results .open-photo'),0);
});

test('Only selected and authorized work reaches the exhibition, role filters, captions and revocation', async t=>{
  const {page,click,count,fill,attr,upload,submit,go,back,start}=await openApp(t,true);
  await click('.import');
  await upload('p1-1.webp','s2-2.webp');
  assert.equal(await count('[name=publish]'),1);
  assert.equal(await page.$eval('[name=publish]',e=>e.value),'private');
  await click('#details summary');
  await fill('[name=role]','雪兔');
  await fill('[name=ip]','森林日记');
  await fill('[name=coser]','私密备注');
  await submit();
  const id=await attr('.page-actions .like','data-like');
  await click('[data-action=manage]');
  assert.equal(await count('[data-pick]'),0);
  await click('[data-action=edit]');
  await page.select('[name=publish]','public');
  await submit();
  await click('[data-pick]');
  const pid=await attr('[data-pick]','data-pick');
  await go('categories');
  await click('[data-facet=role]');
  await click('[data-scope=雪兔]');
  assert.equal(await count('.open-album'),1);
  await click('[data-action=search]');
  await fill('#query','森林日记');
  assert.equal(await attr('#results .open-album','data-album'),id);
  await go('home');
  await click('[data-action=curate]');
  await click('[data-caption]');
  await fill('[name=workTitle]','窗边');
  await fill('[name=caption]','一缕光');
  await submit();
  await start();
  await page.evaluate(()=>{window.showcase={open(o){window.exhibited=o}};});
  await click('[data-action=exhibit]');
  const offered=await page.evaluate(()=>exhibited.photos);
  assert.deepEqual(offered.map(p=>p.id),[pid]);
  assert.ok(!JSON.stringify(offered).includes('私密备注'));
  assert.match(JSON.stringify(offered),/窗边/);
  await click('[data-album="'+id+'"]');
  await click('[data-action=manage]');
  await click('[data-action=edit]');
  await page.select('[name=publish]','blocked');
  await submit();
  await start();
  assert.equal(await count('.masterpieces [data-photo]'),0);
  await click('[data-action=curate]');
  assert.equal(await count('[data-caption]'),0);
  await back();
});

test('Batch selection recycles originals, restoration keeps originals and clears consent',async t=>{
  const {click,count,upload,submit,start,page,go}=await openApp(t);
  await click('.import');
  await upload('p2-1.webp','s1-1.webp','p3-2.webp');
  await page.select('[name=publish]','public');
  await submit();
  await click('[data-action=manage]');
  assert.equal(await count('[data-action=batch]'),1);
  await click('[data-action=batch]');
  await click('[data-select-photo]');
  await click('.photo-card:last-child [data-select-photo]');
  await click('[data-action=batch-delete]');
  await submit();
  assert.equal(await count('.open-photo'),1);
  await start();
  await click('.avatar');
  await click('[data-action=trash]');
  await page.waitForSelector('[data-restore]');
  await click('[data-restore]');
  await submit();
  await go('albums');
  await click('.open-album');
  assert.equal(await count('.open-photo'),3);
  assert.equal(await page.evaluate(async()=>(await library.load())[0].publish),'private');
  await click('[data-action=manage]');
  await click('[data-action=delete]');
  await submit();
  await click('.avatar');
  await click('[data-action=trash]');
  await page.waitForSelector('[data-purge]');
  await click('[data-purge]');
  await submit();
  assert.equal(await page.evaluate(async()=>(await library.trash()).length),0);
});

test('Purging the newest album batch immediately refreshes the remaining recovery title and preserves blocked consent',async t=>{
  const {page, click, text, submit}=await openApp(t,true);
  await page.evaluate(async()=>{
    const data=await new Promise(resolve=>document.createElement('canvas').toBlob(resolve));
    const files=['first','second'].map(name=>new File([data],name+'.png',{type:data.type}));
    const album=await library.save({title:'旧标题',category:'人像',date:'2026-12-29',tags:[],publish:'private'},files);
    const left=await library.recycle(album.id,[album.photos[0].id]);
    await library.save({...left,title:'已更名',publish:'blocked'});
    await library.recycle(album.id);
  });
  await click('.avatar');
  await click('[data-action=trash]');
  await click('[data-purge]');
  await submit();
  assert.equal(await text('.bin-list article b'),'已更名');
  await click('[data-restore]');
  assert.match(await text('#sheet'),/已更名/);
  await submit();
  const [restored]=await page.evaluate(()=>library.load());
  assert.equal(restored.title,'已更名');
  assert.equal(restored.publish,'blocked');
  assert.deepEqual(restored.photos.map(p=>p.name),['first.png']);
});

test('Layout options, custom cover and PIN survive app restart',async t=>{
  const {page,click,count,fill,submit,start,go,attr}=await openApp(t,true);
  await go('albums');
  await click('#main [data-page=gallery]');
  assert.equal(await count('[data-layout]'),4);
  for (const layout of ['magazine','grid','gallery','masonry']) {
    await click('[data-layout='+layout+']');
    assert.equal(await count('.photo-grid.layout-'+layout),1);
  }
  await click('.avatar');
  await click('[data-action=backdrop]');
  await (await page.$('#wallpaper')).uploadFile(join(web,'assets/photos/s2-1.webp'));
  await page.waitForSelector('.wall-preview img[src]');
  await submit();
  await start();
  assert.equal(await count('.hero .own-art'),1);
  await click('.avatar');
  await click('[data-action=guard]');
  await fill('[name=pin]','337799');
  await fill('[name=repeat]','337799');
  await submit();
  await page.reload();
  await page.waitForSelector('[name=unlock]');
  await fill('[name=unlock]','431211');
  await click('#submit');
  await page.waitForFunction(()=>document.querySelector('#form-error').textContent.length>0);
  assert.equal(await count('.hero'),0);
  await fill('[name=unlock]','337799');
  await submit();
  await go('albums');
  await click('#main [data-page=gallery]');
  assert.equal(await attr('[data-layout=masonry]','aria-pressed'),'true');
});

test('Home reminders, native display hand-off, ordered picks across albums and removal of permissions',async t=>{
  const {page,click,attr,count,fill,upload,submit,go,start,back}=await openApp(t,true);
  await click('[data-action=jobs]');
  await click('[data-st=create][data-key=job]');
  await fill('.st-form [name=name]','小栗');
  await fill('.st-form [name=role]','花间');
  await page.evaluate(()=>{
    const form=document.querySelector('.st-form');
    form.elements.due.value=form.elements.date.value;
  });
  await click('.st-form button[type=submit]');
  await page.waitForSelector('.st-job');
  await back();
  await page.waitForSelector('.job-reminder');
  const selected=[];
  for(const name of ['s1-1.webp','p1-1.webp']) {
    await click('.import');
    await upload(name);
    await page.select('[name=publish]','public');
    await submit();
    await click('[data-action=manage]');
    await click('[data-pick]');
    selected.push(await attr('[data-pick]','data-pick'));
    await go('home');
  }
  await click('[data-action=curate]');
  await click('[data-action=order-picks]');
  await click('.order-item:first-child [data-step="1"]');
  await submit();
  await start();
  await click('[data-action=curate]');
  assert.equal(await attr('[data-caption]','data-caption'),selected[1]);
  await page.evaluate(()=>{ window.displayCalls=[];window.GuangyuDisplay={setShowcase(...args){displayCalls.push(args)}}; });
  await click('[data-action=exhibit]');
  await click('.show-setup button[type=submit]');
  await page.waitForSelector('.show-stage img');
  assert.deepEqual(await page.evaluate(()=>displayCalls[0]),[true,true,false]);
  await back();
  assert.deepEqual(await page.evaluate(()=>displayCalls.at(-1)),[false,false,false]);
  await go('albums');
  const original=await attr('.open-album','data-album');
  await click('[data-action=arrange]');
  await click('.order-item:first-child [data-step="1"]');
  await submit();
  await start();
  assert.notEqual(await attr('.open-album','data-album'),original);
  await click('.open-album');
  await click('[data-action=manage]');
  await click('[data-action=append]');
  await upload('p1-2.webp');
  await submit();
  assert.equal(await count('[data-pick]'),0);
  await click('[data-action=reorder]');
  await click('.order-item:first-child [data-step="1"]');
  await submit();
  assert.equal(await attr('.open-photo img','alt'),'p1-2.webp');
  await start();
  await click('[data-action=curate]');
  assert.equal(await count('[data-caption]'),1);
});

test('Power saving persists, role details include exposure, and demo shows no private photographs',async t=>{
  const {page,click,attr,count,fill,upload,submit,start,go,back}=await openApp(t,true);
  await click('.avatar');
  assert.equal(await count('[data-action=power]'),1);
  await click('[data-action=power]');
  await start();
  assert.equal(await attr('html','data-power'),'low');
  await click('.import');
  await upload('s2-2.webp');
  await click('#details summary');
  await fill('[name=exposure]','1/500 s · F2.0 · ISO 200');
  await submit();
  await go('home');
  await click('[data-action=exhibit]');
  assert.equal(await count('.show-shell'),0);
  await click('[data-action=demo]');
  await click('.show-setup button[type=submit]');
  await page.waitForSelector('.show-stage img');
  assert.match(await attr('.show-stage img','src'),/assets\/photos\//);
  await back();
  await start();
  await click('.open-album');
  assert.match(await page.$eval('.shoot-info',el=>el.textContent),/ISO 200/);
});

test('Developer contact stays separate from the photographer, copies the exact ID and returns to Settings', async t => {
  const {page, click, text, count, back} = await openApp(t,true);
  const initial = await page.evaluate(()=>[photoCard.name(),localStorage.getItem('gy:card'),localStorage.getItem('gy:profile')]);
  await page.evaluate(()=>{
    window.copies = [];
    Object.defineProperty(navigator,'clipboard',{configurable:true, value:{
      writeText:async value=>{copies.push(value);}
    }});
  });
  await click('.avatar');
  await click('.avatar');
  await click('[data-page=developer]');
  assert.equal(await text('h1'),'关于开发者');
  assert.equal(await text('.dev-cover h2'),'雨夜');
  assert.deepEqual(await page.$eval('#dev-wechat',input=>[input.value,input.readOnly]),['hellworld001',true]);
  assert.deepEqual(await page.evaluate(()=>copies),[]);
  await click('[data-action=copy-wechat]');
  assert.match(await text('#dev-hint'),/已复制/);
  assert.deepEqual(await page.evaluate(()=>copies),['hellworld001']);
  await back();
  assert.equal(await text('h1'),'个人简介与设置');
  assert.ok(await page.$eval('[data-page=developer]',el=>el.getBoundingClientRect().top < innerHeight));
  await click('[data-page=developer]');
  await click('.avatar');
  await back();
  assert.equal(await count('.hero'),1);
  await back(false);
  assert.deepEqual(await page.evaluate(()=>[photoCard.name(),localStorage.getItem('gy:card'),localStorage.getItem('gy:profile')]),initial);
  await click('.open-card');
  assert.equal(await page.$eval('.card-shell',el=>el.innerText.includes('hellworld001')),false);
});

test('A denied clipboard falls back to selecting the developer ID without claiming manual copy succeeded', async t => {
  const {page, click, text, back} = await openApp(t);
  await click('.avatar');
  await click('[data-page=developer]');
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:async()=>{throw new Error('denied');}
    }});
    document.execCommand = action=>{
      const field = document.activeElement;
      window.copyAttempt = [action,field.value.slice(field.selectionStart,field.selectionEnd)];
      return true;
    };
  });
  await click('[data-action=copy-wechat]');
  await page.waitForSelector('#dev-hint.copied');
  assert.deepEqual(await page.evaluate(()=>copyAttempt),['copy','hellworld001']);
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{value:undefined});
    document.execCommand=()=>false;
  });
  await click('[data-action=copy-wechat]');
  assert.match(await text('#dev-hint'),/长按/);
  assert.doesNotMatch(await text('#dev-hint'),/已复制/);
  assert.deepEqual(await page.$eval('#dev-wechat',el=>[el.selectionStart,el.selectionEnd]),[0,'hellworld001'.length]);
  await back();
  await back();
});

for (const [name, path, input, draft] of [
  ['album import', ['.import'], '#files', '#albumTitle'],
  ['shoot record', ['.quick-tools [data-action=jobs]', '[data-st=create]'], '.st-form [data-file]', '.st-fields [name=role]'],
  ['comparison', ['.quick-tools [data-action=compare]'], '[data-side="0"]'],
  ['business card', ['.open-card'], '#card-avatar', '#card-form [name=name]'],
  ['backup', ['.avatar','[data-action=backup]'], '#backup-file']
]) {
  test('Cancelling a file chooser preserves the dialog and draft in ' + name, async t => {
    const {page,click,fill,upload,back} = await openApp(t,true);
    for (const selector of path) await click(selector);
    await page.waitForSelector(input);
    if (input === '#files') await upload('s1-1.webp');
    if (draft) await fill(draft,'夜祭试拍');
    const trigger = input === '#backup-file' ? '[data-backup=import]:enabled' :
      input === '#card-avatar' ? '[data-card=avatar]' : input === '#files' ? '#upload-preview' : '.st-upload';
    const [picker] = await Promise.all([page.waitForFileChooser(),click(trigger)]);
    await picker.cancel();
    assert.ok(await page.$('dialog[open] ' + input),name);
    if (draft) assert.equal(await page.$eval(draft,el=>el.value),'夜祭试拍');
    if (input === '#files') assert.ok(await page.$('#upload-preview img'));
    await back();
    assert.equal(await page.$('dialog[open] ' + input),null);
  });
}

test('Unexpected stored lists cannot block startup or discard valid favorites and profile fields',async t=>{
  const {page,start,text,go,attr}=await openApp(t);
  await page.evaluate(()=>{
    localStorage['gy:likes']='{"bad":true}';
    localStorage['gy:profile']=JSON.stringify({name:'夏日',intro:[],samples:true});
    localStorage['gy:albumOrder']='"old"';
    localStorage['gy:picks']='[null,{}]';
  });
  await start();
  assert.equal(await text('.hero h1'),'夏日');
  assert.ok(await text('.hero p'));
  await go('albums');
  assert.equal(await attr('.open-album','data-album'),'p1');
  await page.evaluate(()=>{
    localStorage['gy:likes']='[null,"s1",{}]';
    localStorage['gy:albumOrder']='["s1",null,"p1","p4","p2","s2","p3","s4","s3"]';
    localStorage['gy:picks']='"old"';
  });
  await start();
  assert.equal(await attr('.open-album','data-album'),'s1');
  await go('likes');
  assert.equal(await attr('.open-album','data-album'),'s1');
});

test('A missing thumbnail is rebuilt from its original, unavailable media cannot hide other albums',async t=>{
  const {page,start,click,upload,submit,go,count,attr}=await openApp(t,true);
  await click('.import');
  await upload('p1-1.webp','s1-1.webp');
  await submit();
  await click('.import');
  await upload('p2-1.webp');
  await submit();
  const [album,bad,ok,bytes]=await page.evaluate(async()=>{
    const [,a]=await library.load();
    const [bad,ok]=a.photos.map(p=>p.id);
    const original=await library.full(ok);
    await new Promise((resolve,reject)=>{
      const open=indexedDB.open('guangyu-library');
      open.onsuccess=()=>{
        const tx=open.result.transaction(['albums','originals'],'readwrite');
        const store=tx.objectStore('albums'),get=store.get(a.id);
        get.onsuccess=()=>{
          delete get.result.photos[0].thumb;
          get.result.photos[1].thumb=new Blob([]);
          store.put(get.result);
          tx.objectStore('originals').delete(bad);
        };
        tx.oncomplete=()=>{open.result.close();resolve()};
        tx.onabort=()=>reject(tx.error);
      };
    });
    return [a.id,bad,ok,original.size];
  });
  await start();
  await go('albums');
  assert.equal(await count('[data-album^="album-"]'),2);
  await click('[data-album="'+album+'"]');
  assert.equal(await count('.photo-card'),2);
  await page.$$eval('.open-photo img',images=>Promise.all(images.map(image=>image.decode())));
  assert.match(await attr('[data-photo="1"] img','src'),/^blob:/);
  assert.equal(await page.evaluate(id=>library.full(id).then(b=>b.size),ok),bytes);
  await assert.rejects(page.evaluate(id=>library.full(id),bad),/原图不存在/);
  assert.ok(await page.evaluate(id=>new Promise(resolve=>{
    const open=indexedDB.open('guangyu-library');
    open.onsuccess=()=>{
      const request=open.result.transaction('albums').objectStore('albums').get(id);
      request.onsuccess=()=>{open.result.close();resolve(request.result.photos[1].thumb?.size>0)};
    };
  }),album));
  await click('[data-action=manage]');
  await click('[data-cover="'+ok+'"]');
  await page.waitForFunction(()=>document.querySelector('[data-photo="0"] img').src.startsWith('blob:'));
});

test('An invalid album record does not prevent opening good albums, trash or backup recovery',async t=>{
  const {page,start,click,count,upload,submit,go,back,text}=await openApp(t);
  await click('.import');
  await upload('p2-1.webp');
  await submit();
  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('guangyu-library');
    open.onsuccess=()=>{
      const tx=open.result.transaction(['albums','trash'],'readwrite');
      tx.objectStore('albums').put({id:'album-broken',photos:[]});
      tx.objectStore('albums').put({id:'album-missing'});
      tx.objectStore('trash').put({id:'trash-invalid',album:null});
      tx.oncomplete=()=>{open.result.close();resolve()};
      tx.onabort=()=>reject(tx.error);
    };
  }));
  await start();
  assert.match(await text('#toast'),/相册资料/);
  await go('albums');
  assert.equal(await count('[data-album^="album-"]'),1);
  await click('[data-album^="album-"]');
  assert.equal(await count('.open-photo'),1);
  await click('[data-action=manage]');
  await click('[data-action=delete]');
  await submit();
  await click('.avatar');
  await click('[data-action=trash]');
  await page.waitForSelector('[data-restore]');
  assert.equal(await count('[data-restore]'),1);
  await click('[data-restore]');
  await submit();
  await back();
  await click('[data-action=backup]');
  await page.waitForSelector('[data-backup=import]:enabled');
  assert.equal(await count('[data-backup=export]'),0);
});

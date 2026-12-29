import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { globSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
let browser;
before(async () => { browser = await puppeteer.launch({executablePath, args:['--no-sandbox']}); });
after(async () => browser?.close());

async function open(t) {
  const context = await browser.createBrowserContext(), page = await context.newPage(), errors = [];
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto(new URL('../web/index.html', import.meta.url).href);
  await page.waitForSelector('.hero');
  await page.evaluate(async () => {
    localStorage.setItem('gy:motion','false');
    localStorage.setItem('gy:profile',JSON.stringify({name:'摄影师',intro:'作品集',samples:false}));
    const image = await new Promise(done=>document.createElement('canvas').toBlob(done));
    window.createAlbum = names => library.save({title:'旧标题',category:'人像',date:'2026-12-29',tags:[],publish:'public'},
      [...names].map(name=>new File([image],name,{type:'image/png'})));
    window.removeBatch = async (album, names) => {
      const ids = album.photos.filter(p=>names.includes(p.name)).map(p=>p.id);
      await library.recycle(album.id, ids);
      return (await library.trash()).find(t=>t.album.photos[0].id===ids[0]).id;
    };
    window.names = album => album.photos.map(p=>p.name).join('');
  });
  return page;
}

test('Restoring several trash batches in any order preserves the cover, album details and original positions', async t => {
  const page = await open(t);
  const results = await page.evaluate(async () => {
    const results = [];
    for (const order of ['012','021','102','120','201','210']) {
      const album = await createAlbum('abcdef');
      const first = await removeBatch(album, 'ad'), second = await removeBatch(album, 'ce');
      await library.save({...album,title:'新标题',publish:'blocked'});
      const batches = [first, second, await removeBatch(album, 'bf')];
      let saved;
      for (const index of order) saved = await library.restore(batches[index]);
      results.push([names(saved), saved.title, saved.publish]);
    }
    return results;
  });
  assert.deepEqual(results, Array(6).fill(['abcdef','新标题','blocked']));
});

test('Purging a later deletion keeps earlier trash positions correct and releases only purged files', async t => {
  const page = await open(t);
  const result = await page.evaluate(async () => {
    const album = await createAlbum('abcdef');
    const earlier = await removeBatch(album, 'ce'), later = await removeBatch(album, 'ad');
    await library.purge(later);
    const saved = await library.restore(earlier);
    return [names(saved), await Promise.all(album.photos.map(p => library.full(p.id).then(()=>true,()=>false)))];
  });
  assert.deepEqual(result, ['bcef',[false,true,true,false,true,true]]);
});

test('Purging the final two batches keeps the latest album details and restriction on older photos', async t => {
  const page = await open(t);
  const result = await page.evaluate(async () => {
    const album = await createAlbum('abcdef');
    const first = await removeBatch(album, 'ad'), second = await removeBatch(album, 'ce');
    await library.save({...album, title:'新标题', notes:'更新后的备注', publish:'blocked'});
    const last = await removeBatch(album, 'bf');
    const updated = await library.purge(last);
    const older = await library.purge(second);
    const restored = await library.restore(first);
    return [names(restored), restored.title, restored.notes, restored.publish,
      updated?.id === second && updated?.album.title, older?.id === first && older?.album.title,
      await Promise.all(album.photos.map(p => library.full(p.id).then(()=>true,()=>false)))];
  });
  assert.deepEqual(result, ['ad','新标题','更新后的备注','blocked','新标题','新标题',[true,false,false,true,false,false]]);
});

test('A clock correction between launches does not reverse the order of recycle batches', async t => {
  const page = await open(t);
  const first = await page.evaluate(async () => {
    const album = await createAlbum('abcdef');
    const now = Date.now;
    Date.now = () => now() + 86400000;
    try { return await removeBatch(album, 'ad'); }
    finally { Date.now = now; }
  });
  await page.reload();
  await page.waitForSelector('.hero');
  const result = await page.evaluate(async first => {
    const [album] = await library.load();
    await library.save({...album, title:'新标题', publish:'blocked'});
    await library.recycle(album.id);
    const list = await library.trash();
    await library.restore(first);
    const restored = await library.restore(list.find(item => item.id !== first).id);
    return [list.map(t=>t.whole), list[0].deletedAt < list[1].deletedAt,
      restored.photos.map(p=>p.name).join(''), restored.title, restored.publish];
  },first);
  assert.deepEqual(result, [[true,false],true,'abcdef','新标题','blocked']);
});

test('An explicitly changed cover or photo order survives restoring an older deletion', async t => {
  const page = await open(t);
  const result = await page.evaluate(async () => {
    const album = await createAlbum('abcd'), [a,b,c,d] = album.photos;
    const first = await removeBatch(album,'a');
    await library.cover(album.id,c.id);
    const covered = await library.restore(first);
    const second = await removeBatch(covered,'c');
    await library.reorder(album.id,[d.id,b.id,a.id]);
    const ordered = await library.restore(second);
    return [names(covered),names(ordered)];
  });
  assert.deepEqual(result,['cbda','dbac']);
});

test('A stale exhibition pick cannot silently reappear after consent is granted again', async t => {
  const page = await open(t);
  // Simulate interruption after IndexedDB saved the revocation, before localStorage was updated.
  const id = await page.evaluate(async () => {
    const album = await createAlbum('ab');
    localStorage.setItem('gy:picks',JSON.stringify([{id:album.photos[0].id,title:'旧标题',caption:'旧说明'}]));
    await library.save({...album,publish:'private'});
    return album.id;
  });
  await page.reload();
  await page.locator('[data-album="'+id+'"]').click();
  await page.click('[data-action=manage]');
  await page.click('[data-action=edit]');
  await page.select('[name=publish]','public');
  await page.click('#submit');
  await page.waitForSelector('[data-pick]');
  assert.equal(await page.$$eval('[data-pick][aria-pressed=true]', buttons=>buttons.length),0);
  await page.reload();
  await page.waitForSelector('.hero');
  assert.equal(await page.$('.masterpieces'),null);
});

test('After deleting the last visible album the portfolio still offers an immediate restore path', async t => {
  const page = await open(t);
  await page.evaluate(()=>createAlbum('a'));
  await page.reload();
  await page.locator('.desktop-nav [data-page=albums]').click();
  await page.click('.open-album');
  await page.click('[data-action=manage]');
  await page.click('[data-action=delete]');
  await page.click('#submit');
  await page.waitForSelector('main.albums');
  assert.ok(await page.$('[data-action=trash]'));
  await page.click('[data-action=trash]');
  await page.locator('[data-restore]').click();
  await page.click('#submit');
  await page.waitForSelector('#sheet:not([open])');
  await page.evaluate(()=>window.handleAndroidBack());
  assert.ok(await page.$('.open-album'));
});

test('Backup validates trash positions and preserves batches after a partial recovery', async t => {
  const page = await open(t);
  const pending = await page.evaluate(async () => {
    const album = await createAlbum('abcdef');
    const first = await removeBatch(album,'ad'), second = await removeBatch(album,'ce');
    await library.restore(first);
    // Keep the browser export in memory for reimport through the actual picker.
    const createURL = URL.createObjectURL;
    URL.createObjectURL = file => {
      if (file.type === 'application/octet-stream') window.exported = file.arrayBuffer().then(buf=>Array.from(new Uint8Array(buf)));
      return createURL(file);
    };
    HTMLAnchorElement.prototype.click = () => {};
    backup.open();
    return second;
  });
  await page.locator('[data-backup=export]').click();
  await page.waitForFunction(()=>!!window.exported);
  const archive = Buffer.from(await page.evaluate(()=>window.exported));
  const end = 16 + archive.readUInt32LE(8);
  const manifest = JSON.parse(archive.toString('utf8',16,end));
  assert.deepEqual(manifest.trash[0].positions,[2,4]);
  const choose = async bytes => {
    await page.evaluate(values=>{
      const input = document.querySelector('#backup-file'), transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(values)],'光屿.gybk',{type:'application/octet-stream'}));
      input.files=transfer.files;
      input.dispatchEvent(new Event('change'));
    },Array.from(bytes));
    await page.waitForSelector('.backup-shell:not([aria-busy])');
  };
  manifest.trash[0].positions.reverse();
  const damaged = Buffer.from(archive);
  damaged.write(JSON.stringify(manifest),16);
  damaged.writeUInt32LE(crc32(damaged.subarray(16,end)),12);
  await choose(damaged);
  assert.equal(await page.$('[data-backup=confirm]'),null);
  await page.evaluate(id=>library.purge(id),pending);
  await choose(archive);
  await Promise.all([page.waitForNavigation(),page.click('[data-backup=confirm]')]);
  assert.equal(await page.evaluate(async id=>(await library.restore(id)).photos.map(p=>p.name).join(''),pending),'abcdef');
});

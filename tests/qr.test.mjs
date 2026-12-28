import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const script = name => readFile(new URL('../web/' + name, import.meta.url), 'utf8');

test('Offline contact QR codes retain exact text through PNG and screenshot decoding', async t => {
  const browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const external = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setOfflineMode(true);
  page.on('request', req => { if (/^https?:/.test(req.url())) external.push(req.url()); });
  await page.addScriptTag({ content: await script('vendor/qr.min.js') });
  await page.addScriptTag({ content: await script('qr.js') });
  const scan = buffer => page.evaluate(data => {
    const image = Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
    return photoQR.scan(new File([image], '二维码.png', { type: 'image/png' }));
  }, buffer.toString('base64'));

  const url = 'https://example.invalid/guangyu?ref=photo&from=cosplay';
  const card = 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:光屿🌸\r\nEMAIL:photo@example.invalid\r\nEND:VCARD\r\n';
  for (const value of ['光屿', '摄影师小汐 • 夏日晴空 📷', card, 'x'.repeat(1024), url]) {
    const png = await page.evaluate(text => photoQR.generate(text), value);
    assert.match(png, /^data:image\/png;base64,/);
    const bytes = Buffer.from(png.split(',')[1], 'base64');
    const { width, height, format } = await sharp(bytes).metadata();
    assert.equal(format, 'png');
    assert.equal(width, height);
    assert.ok(width >= 660);
    assert.equal(await scan(bytes), value);
    if (value !== url) continue;
    const tile = await sharp(bytes).resize(450).png().toBuffer();
    const screenshot = await sharp({ create: { width: 1080, height: 2340, channels: 3, background: '#112435' } })
      .composite([{ input: tile, top: 910, left: 315 }]).png().toBuffer();
    assert.equal(await scan(screenshot), value);
  }

  assert.equal(await scan(Buffer.from('invalid image')), null);
  assert.equal(await scan(await readFile(new URL('../web/assets/avatar.webp', import.meta.url))), null);
  await assert.rejects(page.evaluate(() => photoQR.generate('  \t')), /请填写/);
  await assert.rejects(page.evaluate(() => photoQR.generate('影'.repeat(342))), /过长/);
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
});

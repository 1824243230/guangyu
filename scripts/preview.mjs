import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';
import { globSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox'] });
try {
  await mkdir('dist/preview', {recursive:true});
  const page = await browser.newPage();
  await page.setUserAgent(await browser.userAgent() + ' GuangyuCapture/1');
  page.on('pageerror', e => console.error(e.message));
  page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
  const capture = async name => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(img => img.decode().catch(() => {})));
    });
    await new Promise(resolve => setTimeout(resolve, 150));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (overflow) throw new Error(name + ' overflow ' + overflow);
    await page.screenshot({path:'dist/preview/' + name + '.png'});
  };
  for (const [name,width,height] of [['tablet',1280,800], ['phone',393,852], ['portrait',800,1200],
    ['small',320,640],['landscape',844,390],['desktop',1440,960]]) {
    await page.setViewport({ width, height, isMobile:true, hasTouch:true, deviceScaleFactor: 1 });
    await page.goto(new URL('../web/index.html', import.meta.url).href);
    await page.waitForSelector('.hero');
    await page.evaluate(async () => {
      await document.fonts.ready;
      if (!document.fonts.check('32px Brush', '光影手记')) throw new Error('Missing title typeface');
    });
    await capture(name);
    if (!['tablet','phone'].includes(name)) continue;
    const theme = async scene => {
      await page.click('[data-action=theme]');
      await page.click('[data-scene-choice='+scene+']');
    };
    await page.click('[data-action=theme]');
    await capture(name + '-themes');
    await page.evaluate(() => window.handleAndroidBack());
    for (const scene of ['sakura','galaxy','festival','snow','maple','neon','film']) {
      await theme(scene);
      await capture(name+'-'+(scene === 'festival' ? 'night' : scene));
    }
    await theme('summer');
    await page.click('.import');
    await capture(name+'-import');
    await page.evaluate(() => window.handleAndroidBack());
    await page.click('.open-album');
    await capture(name+'-album');
    await page.click('.open-photo');
    await capture(name+'-viewer');
    await page.evaluate(() => window.handleAndroidBack());
    await page.click('[data-action=manage]');
    await capture(name+'-manage');
    await page.click('[data-action=delete]');
    await capture(name+'-delete');
    await page.evaluate(() => window.handleAndroidBack());
    await page.click('.avatar');
    await capture(name+'-settings');
    await page.locator('[data-action=delete-samples]').click();
    await capture(name+'-delete-samples');
    await page.evaluate(() => window.handleAndroidBack());
    await page.click('.brand');
    await theme(name === 'phone' ? 'sakura' : 'galaxy');
    await page.click('.open-card');
    const fill = (key,value) => page.locator('#card-form [name='+key+']').fill(value);
    await fill('name','晴野');
    await fill('gear','Sony α7 IV · FE 85mm F1.8');
    await fill('style','日系人像 · Cosplay · 漫展');
    await fill('contact','hello@example.com');
    await page.waitForSelector('.code-display img[src]');
    await capture(name+'-edit');
    await page.click('[data-card=save]');
    await page.waitForSelector('.card-shell[data-mode="show"]');
    await capture(name+'-card');
    await page.click('[data-card=zoom]');
    await capture(name+'-qr');
    await page.evaluate(() => {
      handleAndroidBack();
      handleAndroidBack();
      localStorage.clear();
    });
  }
} finally {
  await browser.close();
}

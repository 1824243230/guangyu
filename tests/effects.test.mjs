import assert from 'node:assert/strict';
import {globSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const effects = await readFile(new URL('../web/effects.js', import.meta.url), 'utf8');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

test('All cover effects animate, resize, pause, resume and release their buffers', async t => {
  const browser = await puppeteer.launch({executablePath, args: ['--no-sandbox']});
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.setViewport({width: 393, height: 844, deviceScaleFactor: 3, isMobile: true});
  await page.setContent(`
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      body { margin: 0; height: 400vh }
      #topbar { position: sticky; top: 0; z-index: 1; background: white; height: 60px }
      @media (min-width: 960px) { #topbar { height: 80px } }
      .hero { height: max(242px, 31vw); position: relative }
      canvas { position: absolute; width: 100%; height: 100% }
      .hero-copy { position: absolute; inset: 22% 60% 22% 7% }
    </style>
    <header id="topbar"></header>
    <section class="hero"><canvas class="theme-effects"></canvas><div class="hero-copy"></div></section>
    <dialog></dialog>`);
  await page.evaluate(() => {
    window.canvas = document.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    window.frames = 0;
    const clear = ctx.clearRect.bind(ctx);
    ctx.clearRect = (...args) => { frames++; clear(...args); };
    window.snapshot = () => {
      const preview = document.createElement('canvas');
      preview.width = 196;
      preview.height = 121;
      preview.getContext('2d').drawImage(canvas, 0, 0, 196, 121);
      return preview.toDataURL();
    };
  });
  await page.addScriptTag({content: effects});
  const count = () => page.evaluate(() => frames);
  const paused = async () => {
    await delay(100);
    const before = await count();
    await delay(170);
    assert.equal(await count(), before);
  };
  const animating = async () => {
    await page.waitForFunction(before => frames >= before + 3, {}, await count());
  };
  for (const scene of ['summer', 'sakura', 'galaxy', 'snow', 'maple', 'neon', 'film', 'festival']) {
    await page.evaluate(scene => {
      Object.assign(document.documentElement.dataset, {scene, motion:'on'});
      themeEffects.sync();
      themeEffects.sync();
    }, scene);
    await animating();
    const first = await page.evaluate(() => snapshot());
    await animating();
    assert.notEqual(await page.evaluate(() => snapshot()), first, scene);
  }
  await page.setViewport({width:1280, height:800, deviceScaleFactor: 2, isMobile: true});
  await page.waitForFunction(() => canvas.width >= 1280 && canvas.width * canvas.height < 965000);
  await animating();

  await page.evaluate(() => document.querySelector('dialog').showModal());
  await paused();
  await page.evaluate(() => document.querySelector('dialog').close());
  await animating();
  // The whole artwork is behind the fixed navigation even though it intersects the viewport.
  await page.evaluate(() => window.scrollTo(0, canvas.offsetHeight + 6));
  await paused();
  await page.evaluate(() => window.scrollTo(0, canvas.offsetHeight - 15));
  await animating();
  await page.evaluate(() => window.scrollTo(0, 690));
  await paused();
  await page.evaluate(() => window.scrollTo(0, 0));
  await animating();
  const foreground = await browser.newPage();
  await foreground.bringToFront();
  assert.equal(await page.evaluate(() => document.hidden), true);
  await paused();
  await page.bringToFront();
  await animating();
  await foreground.close();

  await page.evaluate(() => {
    document.documentElement.dataset.motion = 'off';
    themeEffects.sync();
  });
  await paused();
  assert.equal(await page.evaluate(() => canvas.width), 0);
  await page.evaluate(() => {
    document.documentElement.dataset.motion = 'on';
    themeEffects.sync();
  });
  await animating();
  await page.evaluate(() => document.querySelector('.hero').remove());
  await paused();
  assert.equal(await page.evaluate(() => canvas.width), 0);
  assert.deepEqual(errors, []);
});

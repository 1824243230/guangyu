// Render actual app frames in Chromium and encode them with FFmpeg (libx264).
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {globSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const folder = fileURLToPath(new URL('../dist/preview/', import.meta.url));
const fps = 24, secondsPerTheme = 4, width = 1200;
await mkdir(folder, {recursive:true});
const browser = await puppeteer.launch({executablePath, args:['--no-sandbox']});
let encoder;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.setViewport({width, height:800, isMobile:true, hasTouch:true});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'no-preference'}]);
  // Manual frame intervals make the original 24 fps animation independent of PNG encoding speed.
  await page.evaluateOnNewDocument(() => {
    const queue = new Map();
    let id = 0;
    window.requestAnimationFrame = fn => { queue.set(++id, fn); return id; };
    window.cancelAnimationFrame = token => queue.delete(token);
    window.hasFrames = () => queue.size > 0;
    window.advanceFrame = now => {
      const pending = [...queue.values()];
      if (!pending.length) throw new Error('No active animation');
      queue.clear();
      pending.forEach(fn => fn(now));
    };
  });
  await page.goto(new URL('../web/index.html', import.meta.url).href);
  await page.waitForFunction(() => document.querySelector('.hero'), {polling:20, timeout:6000});
  const height = await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
    return Math.ceil(document.querySelector('.hero').getBoundingClientRect().bottom / 2) * 2;
  });
  const cdp = await page.createCDPSession();
  const output = join(folder, 'themes.mp4');
  encoder = spawn(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps),
    '-vcodec', 'png', '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-preset', 'medium', '-crf', '16', '-movflags', '+faststart', output
  ], {stdio: ['pipe','ignore','inherit']});
  await once(encoder, 'spawn');
  const closed = once(encoder, 'close');
  let total = 0;
  for (const scene of ['summer','sakura','galaxy','festival','snow','maple','neon','film']) {
    await page.evaluate(async name => {
      document.querySelector('[data-action=theme]').click();
      const choice = document.querySelector('[data-scene-choice="' + name + '"]');
      await choice.querySelector('img').decode();
      choice.click();
      await document.querySelector('.avatar img').decode();
      if (document.documentElement.dataset.scene !== name) throw new Error('Theme change failed');
    }, scene);
    await page.waitForFunction(() => window.hasFrames(), {polling:20,timeout:3000});
    for (let i = 0; i < secondsPerTheme * fps; i++) {
      await page.evaluate(ms => window.advanceFrame(ms), ++total * (1000 / fps + .001));
      const {data} = await cdp.send('Page.captureScreenshot', {
        format:'png', optimizeForSpeed:true, clip:{x:0,y:0,width,height,scale:1}
      });
      if (!encoder.stdin.write(Buffer.from(data,'base64'))) await once(encoder.stdin, 'drain');
      if (errors.length) throw new Error(errors.join('\n'));
    }
    console.log(scene, total, 'frames captured');
  }
  encoder.stdin.end();
  const [status] = await closed;
  if (status !== 0) throw new Error('FFmpeg exited with ' + status);
  console.log(output, width + '×' + height, total / fps + 's');
} finally {
  if (encoder?.exitCode === null) encoder.kill();
  await browser.close();
}

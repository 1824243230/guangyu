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
const detail = process.argv.includes('--detail');
const phone = !detail && process.argv.includes('--phone');
const fps = 60, secondsPerTheme = 5.5, width = detail ? 1536 : phone ? 393 : 1200;
const deviceScaleFactor = phone ? 2 : 1;
await mkdir(folder, {recursive:true});
const browser = await puppeteer.launch({executablePath, args:['--no-sandbox']});
let encoder;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.setViewport({width, height:800, deviceScaleFactor, isMobile:true, hasTouch:true});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'no-preference'}]);
  // Sample at display refresh rate. The app chooses its own idle and gesture cadence.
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
  const height = detail ? 620 : await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(image => image.decode()));
    return Math.ceil(document.querySelector('.hero').getBoundingClientRect().bottom / 2) * 2;
  });
  const cdp = await page.createCDPSession();
  const output = join(folder, detail ? 'themes-detail.mp4' : phone ? 'themes-phone.mp4' : 'themes.mp4');
  encoder = spawn(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps),
    '-vcodec', 'png', '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
    '-preset', 'medium', '-crf', '16', '-movflags', '+faststart', output
  ], {stdio: ['pipe','ignore','inherit']});
  await once(encoder, 'spawn');
  const closed = once(encoder, 'close');
  let total = 0;
  async function capture() {
    const {data} = await cdp.send('Page.captureScreenshot', {
      format:'png', optimizeForSpeed:true, captureBeyondViewport:false,
      clip:{x:0,y:0,width,height,scale:deviceScaleFactor}
    });
    const frame = Buffer.from(data,'base64');
    if (++total === 1) console.log('Frame size', frame.readUInt32BE(16), frame.readUInt32BE(20));
    if (!encoder.stdin.write(frame)) await once(encoder.stdin, 'drain');
    if (errors.length) throw new Error(errors.join('\n'));
  }
  if (detail) {
    await page.evaluate(setupPortraits,width,height);
    for (let i=0;i<8*fps;i++) {
      await page.evaluate(seconds=>window.renderPortraits(seconds),i/fps);
      await capture();
    }
  }
  const scenes = ['summer','sakura','galaxy','festival','snow','maple','neon','film'];
  for (const scene of detail ? [] : scenes) {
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
      // Let the first blink finish, then show the same gesture in every cover.
      if (i === 2 * fps + 3) await page.click('.hero-touch');
      await page.evaluate(ms => window.advanceFrame(ms), (total+1) * (1000 / fps + .001));
      await capture();
    }
    console.log(scene, total, 'frames captured');
  }
  encoder.stdin.end();
  const [status] = await closed;
  if (status !== 0) throw new Error('FFmpeg exited with ' + status);
  console.log(output, width*deviceScaleFactor + '×' + height*deviceScaleFactor, total / fps + 's');
} finally {
  if (encoder?.exitCode === null) encoder.kill();
  await browser.close();
}

// Use the app's actual character layers side by side to review wrist contact
// and elbow clearance for a short sleeve, a yukata and a winter coat.
async function setupPortraits(width,height) {
  const c=document.createElement('canvas');
  c.width=width;
  c.height=height;
  document.body.replaceChildren(c);
  window.themeEffects.sync();
  c.style.cssText='position:fixed;left:0;top:0';
  const ctx=c.getContext('2d',{alpha:false});
  const cast=[];
  for (const [scene,file,x] of [['summer','hero',58],['festival','night',90],['snow','snow',70]]) {
    const img=new Image();
    img.src='assets/'+file+'.webp';
    await img.decode();
    cast.push({scene,x,stage:window.createStage(scene)});
  }
  window.renderPortraits=seconds=>{
    const take=Math.floor(seconds/4), local=seconds%4;
    const t=2.38+seconds, age=local<.66 ? 10 : local-.66;
    const duration=window.photoTiming.duration;
    const wind=age<duration ? Math.sin(Math.PI*age/duration)**2 : 0;
    const panel=width/cast.length;
    for (const [i,{scene,x,stage}] of cast.entries()) {
      const pose=stage.prepare(t,age,undefined,take);
      if (!pose) throw new Error('Missing portrait '+scene);
      ctx.save();
      ctx.translate(i*panel,0);
      ctx.beginPath();
      ctx.rect(0,0,panel,height);
      ctx.clip();
      ctx.scale(height/724,height/724);
      ctx.translate(-x,0);
      stage.background(ctx);
      stage.actor(ctx,pose,false);
      ctx.translate(-1200,0);
      window.heroPortrait[scene].draw(ctx,t,age,false,pose);
      window.drawBreeze(ctx,scene,t,wind,false,pose);
      ctx.restore();
    }
    ctx.fillStyle='#fff6df';
    for (let i=1;i<cast.length;i++) ctx.fillRect(i*panel-1,0,2,height);
  };
}

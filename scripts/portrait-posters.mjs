// Capture the resting frame for the theme picker, card and wallpaper preview.
// A packaged still keeps these views from having to load eight moving figures.
import {globSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const folder = new URL('../web/assets/posters/',import.meta.url);
const browser = await puppeteer.launch({executablePath,args:['--no-sandbox']});
try {
  await mkdir(folder,{recursive:true});
  const page = await browser.newPage();
  const width=1296, height=432;
  await page.setViewport({width,height});
  await page.goto(new URL('../web/index.html',import.meta.url).href);
  await page.waitForSelector('.hero');
  const scenes=await page.evaluate(()=>{
    const c=document.createElement('canvas');
    c.width=innerWidth;
    c.height=innerHeight;
    c.style.cssText='position:fixed;top:0;left:0';
    document.body.replaceChildren(c);
    window.themeEffects.sync();
    const ctx=c.getContext('2d',{alpha:false});
    ctx.scale(innerWidth/2172,innerHeight/724);
    window.poster=async scene=>{
      const src=new Image();
      src.src='assets/'+({summer:'hero',festival:'night'}[scene]||scene)+'.webp';
      await src.decode();
      const stage=window.createStage(scene);
      const p=stage.prepare(.8,10);
      if (!p) throw new Error('Missing portrait '+scene);
      ctx.drawImage(src,0,0,2172,724);
      ctx.save();
      ctx.translate(1200,0);
      stage.background(ctx);
      stage.actor(ctx,p,false);
      ctx.restore();
      window.heroPortrait[scene].draw(ctx,p.time,10,false,p);
      window.drawBreeze(ctx,scene,p.time,0,false,p);
      stage.release();
    };
    return Object.keys(window.heroPortrait);
  });
  for (const scene of scenes) {
    await page.evaluate(name=>window.poster(name),scene);
    const data=await page.screenshot({type:'webp',quality:91});
    await writeFile(new URL(scene+'.webp',folder),data);
    console.log(scene,data.length);
  }
} finally {
  await browser.close();
}

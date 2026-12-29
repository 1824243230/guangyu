// Regenerate the contact sheet buttons with the same engine as the editor.
import {globSync} from 'node:fs';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const web = new URL('../web/', import.meta.url);
const directory = new URL('assets/creative/', web);
await mkdir(directory,{recursive:true});
const browser = await puppeteer.launch({executablePath,args:['--no-sandbox']});
try {
  const page = await browser.newPage();
  page.on('pageerror', error=>console.error(error));
  page.on('console', message=>{if (message.type()==='error') console.error(message.text().slice(0,300));});
  await page.goto(new URL('index.html', web).href);
  const source = await readFile(new URL('assets/photos/p2-1.webp',web));
  const ids = await page.evaluate(async data=>{
    const picture = new Image();
    picture.src = 'data:image/webp;base64,' + data;
    await picture.decode();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    const side = Math.min(picture.width,picture.height);
    canvas.width = canvas.height = 480;
    ctx.drawImage(picture,(picture.width-side)/2,(picture.height-side)*.34,side,side,0,0,480,480);
    const engine = GYCreative.create();
    window.drawEffect = async creative=>{
      const pixels = ctx.getImageData(0,0,480,480);
      await engine.apply(pixels,{creative,intensity:100});
      const out = document.createElement('canvas');
      out.width = out.height = 480;
      out.getContext('2d').putImageData(pixels,0,0);
      return out.toDataURL().split(',')[1];
    };
    return ['none',...gmicFilters.map(item=>item.id)];
  },source.toString('base64'));
  for (const id of ids) {
    const png = await page.evaluate(id=>drawEffect(id),id);
    const bytes = await sharp(Buffer.from(png,'base64')).resize(180).webp({quality:90}).toBuffer();
    await writeFile(new URL(id+'.webp',directory),bytes);
    console.log(id,bytes.length);
  }
} finally { await browser.close(); }

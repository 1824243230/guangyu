// Printable reference for the new cards. Use the same drawings as the offline app.
import {globSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const browser=await puppeteer.launch({executablePath,args:['--no-sandbox']});
try {
  await mkdir('dist/preview',{recursive:true});
  const page=await browser.newPage();
  await page.setViewport({width:1500,height:920});
  await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <style>
      * { box-sizing:border-box }
      body { margin:0; padding:42px; font:500 20px/1.4 "Noto Sans CJK SC",sans-serif; background:#f5f8ff; color:#172a4c }
      header,h2,footer { display:flex; align-items:baseline; margin:0; gap:22px; }
      header { border-bottom:2px solid #dbe4f6; padding-bottom:20px }
      strong { font-weight:800; font-size:51px; letter-spacing:4px }
      header span { font-size:26px; color:#4066ae }
      small,footer { color:#566a8b }
      small { margin-left:auto; font-size:21px }
      h2 { font-size:32px; margin:24px 0 12px; letter-spacing:2px }
      b { font-size:21px; color:#427cee; letter-spacing:2px }
      section { display:grid; grid-template-columns:repeat(5,1fr); gap:14px }
      article { border-radius:22px; overflow:hidden; padding:12px 14px 15px; background:linear-gradient(140deg,#ffffffa0,transparent),var(--hue) }
      svg { width:100%; height:181px; display:block; margin-bottom:4px }
      h3 { margin:0 0 6px; font-size:24px }
      p { margin:0; font-size:19px; color:#354867; text-wrap:pretty }
      footer { margin-top:28px; justify-content:space-between; font-size:21px }
    </style>
    <header><strong>光屿　动作灵感</strong><span>60 组动作和现场口令</span><small>01 — 06　 /　 POSING GUIDE</small></header>
    <main></main><footer><span>打开「动作灵感」→「新动作 60」，查看动作细节、机位和快门时机。</span><span>光屿　1.4.8</span></footer>
  </html>`);
  for (const file of ['poses-solo','poses-scene','pose-art']) {
    await page.addScriptTag({path:'web/'+file+'.js'});
  }
  await page.evaluate(()=>{
    const cards=[...soloPoses,...scenePoses];
    const colors=['#cbdffa','#c4eee5','#ffd7d5','#ffdeaf','#f8d5e9','#ded5ff'];
    document.querySelector('main').innerHTML=[...new Set(cards.map(i=>i.group))].map((group,k)=>
      `<h2><b>0${k+1}</b>${group}</h2><section style="--hue:${colors[k]}">`+
      cards.filter(i=>i.group===group).map(i=>
        `<article>${poseArt(i)}<h3>${i.title}</h3><p>${i.cue}</p></article>`).join('')+'</section>'
    ).join('');
    return document.fonts.ready;
  });
  await page.screenshot({path:'dist/preview/pose-library.jpg',type:'jpeg',quality:94,fullPage:true});
} finally {
  await browser.close();
}

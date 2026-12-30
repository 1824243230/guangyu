// Default to the signed package, or set WEB_DIR=web during development.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {globSync} from 'node:fs';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {homedir, tmpdir} from 'node:os';
import {extname, join} from 'node:path';
import puppeteer from 'puppeteer-core';

// Compose the contact sheet directly from the app's completed full-size previews.
// The four color samples use fixed positions on p4-1.webp in every frame.
async function contactSheet() {
  const mark = new Image();
  mark.src = 'assets/mark.svg';
  await mark.decode();
  await document.fonts.ready;
  const sheet = document.createElement('canvas');
  const width = 800, height = 600, gap = 32, edge = 64, top = 172, row = 728;
  sheet.width = 2*edge + 4*width + 3*gap;
  sheet.height = top + row*2;
  const ctx = sheet.getContext('2d');
  ctx.fillStyle = '#11151e';
  ctx.fillRect(0,0,sheet.width,sheet.height);
  ctx.imageSmoothingQuality = 'high';
  const title = (text, x, y, size, color, weight=500) => {
    ctx.font = weight+' '+size+'px "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(text,x,y);
  };
  ctx.drawImage(mark, edge, 55, 81, 69);
  title('光屿',edge+108,114,62,'#f3f6ff',700);
  ctx.fillStyle = '#4f6079';
  ctx.fillRect(edge+277,61,3,60);
  title('人像预设',edge+328,114,62,'#f3f6ff',700);
  ctx.textAlign = 'right';
  title('色样取自衣领、发饰、面颊与灯光',sheet.width-edge,108,37,'#bdc8db');
  ctx.textAlign = 'left';
  const source = document.querySelector('.dv-original');
  const pixels = canvas => canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  const images = [pixels(source)];
  return {
    add(id) {
      const index = id-4;
      const choice = document.querySelector('[data-look="'+id+'"]');
      const name = (choice.querySelector('span') || choice).innerText.trim();
      const photo = document.querySelector('.dv-edited');
      if (source.width!==photo.width || source.height!==photo.height) throw Error('Draft still active');
      const data = pixels(photo);
      const separation = images.map(previous => {
        let error = 0;
        for (let i=0; i<data.length; i+=4) {
          for (let c=0; c<3; c++) error += Math.abs(data[i+c]-previous[i+c]);
        }
        return error/(photo.width*photo.height*3);
      });
      images.push(data);
      const x = edge + index%4*(width+gap), y = top + Math.floor(index/4)*row;
      ctx.drawImage(photo,x,y,width,height);
      title(String(index+1).padStart(2,'0'),x,y+height+68,40,'#94dfff');
      title(name,x+88,y+height+69,46,'#f3f6ff',700);
      for (const [i,[u,v]] of [[.34,.7],[.133,.336],[.423,.451],[.78,.323]].entries()) {
        const rgb = [0,0,0];
        for (let j=-6; j<=6; j++) for (let k=-6; k<=6; k++) {
          const offset = ((Math.floor(v*photo.height)+j)*photo.width+Math.floor(u*photo.width)+k)*4;
          for (let c=0; c<3; c++) rgb[c]+=data[offset+c];
        }
        const left = x+width-232+60*i;
        ctx.fillStyle = 'rgb('+rgb.map(s=>Math.round(s/169)).join(',')+')';
        ctx.fillRect(left,y+height+35,52,36);
        ctx.strokeStyle = '#ffffff30';
        ctx.strokeRect(left+.5,y+height+35.5,51,35);
      }
      return {name,difference:Math.min(...separation),selected:choice.getAttribute('aria-pressed')};
    },
    jpg:()=>sheet.toDataURL('image/jpeg',.95).split(',')[1]
  };
}

async function verifyCopy(ungraded) {
  const [album] = await library.load();
  const file = await library.full(album.photos[0].id);
  const decoded = await createImageBitmap(file);
  const preview = document.querySelector('.dv-edited');
  if (decoded.width!==preview.width || decoded.height!==preview.height) throw Error('Unexpected export size');
  const canvas = document.createElement('canvas');
  canvas.width=decoded.width;
  canvas.height=decoded.height;
  canvas.getContext('2d').drawImage(decoded,0,0);
  decoded.close();
  const pixels = c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  const rendered=pixels(preview), jpeg=pixels(canvas);
  let changed=0, error=0, previous=0;
  for (let i=0;i<rendered.length;i++) {
    if (Math.abs(rendered[i]-ungraded[i])<8) continue;
    changed++;
    error+=Math.abs(rendered[i]-jpeg[i]);
    previous+=Math.abs(ungraded[i]-jpeg[i]);
  }
  return {type:file.type,changed,error,previous};
}

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(),'.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const files=await mkdtemp(join(tmpdir(),'gy-portraits-'));
const root=process.env.WEB_DIR || join(files,'assets');
const mime={'.js':'application/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp',
  '.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const server=createServer(async({url},res)=>{
  const path=new URL(url,'http://localhost').pathname;
  try {
    if (!/^\/[\w./-]+$/.test(path) || !mime[extname(path)]) throw new Error();
    const payload=await readFile(join(root,path));
    res.writeHead(200,{'content-type':mime[extname(path)]}).end(payload);
  } catch {res.writeHead(404).end();}
});
const out='dist/preview';
const browser=await puppeteer.launch({executablePath,args:['--no-sandbox']});
try {
  if (!process.env.WEB_DIR) execFileSync('unzip',['-qq','dist/Guangyu.apk','assets/*','-d',files]);
  await mkdir(out,{recursive:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage(), errors=[];
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if (message.type()==='error') errors.push(message.text());});
  page.on('request',request=>{
    if (!request.url().startsWith(origin+'/') && !/^(blob|data):/.test(request.url())) errors.push(request.url());
  });
  const click=selector=>page.locator(selector).click();
  const ready=()=>page.waitForSelector('.dv-shell [data-do=save]:enabled');
  const resize=(width,height)=>page.setViewport({width,height,isMobile:true,hasTouch:true,deviceScaleFactor:1});
  async function shot(name) {
    await page.$eval('.dv-panel',panel=>{panel.scrollTop=0;});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const overflow=await page.$$eval('.dv-shell,.dv-panel,.dv-side,.dv-tools,.dv-top,.dv-bar',nodes=>
      nodes.filter(node=>node.clientWidth+1<node.scrollWidth || !node.clientHeight).map(node=>node.className));
    assert.deepEqual(overflow,[]);
    await page.screenshot({path:join(out,name+'.png')});
  }
  await resize(393,852);
  await page.evaluateOnNewDocument(()=>localStorage.setItem('gy:motion','false'));
  await page.goto(origin+'/index.html');
  await click('[data-album=p4]');
  await click('.open-photo');
  await click('.viewer-edit');
  await ready();
  await click('[data-tool=recipe]');
  const sheet=await page.evaluateHandle(contactSheet);
  const names=new Set();
  for (let id=4;id<=11;id++) {
    await click('[data-look="'+id+'"]');
    await ready();
    const {name,difference,selected}=await sheet.evaluate((grid,id)=>grid.add(id),id);
    assert.equal(selected,'true');
    assert.match(name,/\p{Script=Han}/u);
    assert.ok(difference>.75,'Insufficient separation for '+name);
    names.add(name);
    if (id===9) await shot('phone-portraits');
  }
  assert.equal(names.size,8);
  await writeFile(join(out,'portrait-presets.jpg'),Buffer.from(await sheet.evaluate(grid=>grid.jpg()),'base64'));
  await sheet.dispose();
  console.log('Eight distinct full-size previews passed',...names);

  await resize(1280,840);
  await click('[data-look="9"]');
  await ready();
  const before=await page.evaluateHandle(()=>{
    const canvas=document.querySelector('.dv-edited');
    return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  });
  await click('[data-tool=color]');
  await click('[data-color=grade]');
  const adjust=(field,value)=>page.$eval('[data-field='+field+']',(input,n)=>{
    input.value=n;
    for (const type of ['input','change']) input.dispatchEvent(new Event(type,{bubbles:true}));
  },value);
  for (const [zone,hue,sat] of [['shade',217,66],['mid',322,26],['light',41,49]]) {
    await click('[data-zone='+zone+']');
    await adjust(zone+'Hue',hue);
    await adjust(zone+'Sat',sat);
  }
  await adjust('gradeBalance',-23);
  await ready();
  await click('[data-scope=expand]');
  await shot('tablet-grade');
  await click('[data-do=save]');
  await click('[data-do=copy]');
  await page.waitForSelector('.dv-overlay[hidden]',{timeout:60000});
  const result=await page.evaluate(verifyCopy,before);
  assert.equal(result.type,'image/jpeg');
  assert.ok(result.changed>500 && result.error<result.previous*.45,JSON.stringify(result));
  assert.deepEqual(errors,[]);
  console.log('Three-way graded JPEG matches preview for',result.changed,'changed channel samples');
} finally {
  await browser.close();
  server.close();
  await rm(files,{recursive:true,force:true});
}

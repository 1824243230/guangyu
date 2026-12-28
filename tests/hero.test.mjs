import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(), '.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const web = fileURLToPath(new URL('../web/',import.meta.url));
const origin = 'https://appassets.androidplatform.net';
const types = {
  '.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.svg':'image/svg+xml',
  '.webp':'image/webp', '.woff2':'font/woff2', '.png':'image/png'
};
const sizes = [[320,640], [393,844], [720,1024], [721,1024], [844,393], [1280,800]];
const viewport = ([width,height]) => ({width,height,isMobile:true,hasTouch:true,deviceScaleFactor:2});
const preference = (page,value) => page.emulateMediaFeatures([{name:'prefers-reduced-motion',value}]);
let browser;
before(async () => { browser = await puppeteer.launch({executablePath,args:['--no-sandbox']}); });
after(async () => browser?.close());

async function open(t, reduced = false) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors,[]);
  });
  page.on('pageerror',error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.setViewport(viewport(sizes[1]));
  await preference(page,reduced ? 'reduce' : 'no-preference');
  await page.setRequestInterception(true);
  page.on('request',async req => {
    const url = new URL(req.url());
    if (['blob:','data:'].includes(url.protocol)) return req.continue();
    if (url.origin !== origin || req.method() !== 'GET') {
      errors.push(req.url());
      return req.abort();
    }
    const body = await readFile(join(web,url.pathname)).catch(() => null);
    if (!body) errors.push(url.pathname);
    return req.respond({status:body ? 200 : 404,body:body || '',contentType:types[extname(url.pathname)]});
  });
  await page.goto(origin + '/index.html');
  await page.waitForSelector('.hero h1');
  // Observe the real renderer. The original frame, canvas and touch handlers all run as in the APK.
  const installed = await page.evaluate(() => {
    const draw = window.drawBreeze;
    if (typeof draw !== 'function') return false;
    window.breeze = {count:0, gusts:0, portraits:0, shots:0, reactions:[]};
    for (const art of Object.values(window.heroPortrait)) {
      const paint = art.draw;
      art.draw = function (ctx,t,age) {
        const result = paint.apply(this,arguments);
        breeze.portraits++;
        if (age < 1) breeze.shots++;
        return result;
      };
    }
    window.drawBreeze = function (ctx, scene, t, wind, low, pose) {
      const result = draw.apply(this,arguments);
      breeze.count++;
      if (wind > .4) breeze.gusts++;
      breeze.last = {scene,wind,low,width:innerWidth,rigged:!!pose};
      // Lens positions are local to the portrait, which starts at x=1200 in the source art.
      const [x,y] = heroPortrait[scene].lens;
      const lens = new DOMPoint(x,y).matrixTransform(pose ? new DOMMatrix(pose.hands) : new DOMMatrix());
      const p = ctx.getTransform().transformPoint(new DOMPoint(1200+lens.x,lens.y));
      breeze.lens = [p.x/ctx.canvas.width,p.y/ctx.canvas.height];
      if (pose) {
        const reaction = pose.blink>.8 ? 'smile' : pose.wink>.8 ? 'wink' : '';
        if (reaction && reaction !== breeze.reactions.at(-1)) breeze.reactions.push(reaction);
        breeze.cameraPose = pose.hands;
        breeze.joints = pose.arms.map(arm => [arm.shoulder,arm.elbow,arm.wrist].map(([x,y])=>{
          const pt=ctx.getTransform().transformPoint(new DOMPoint(1200+x,y));
          return [pt.x/ctx.canvas.width,pt.y/ctx.canvas.height];
        }));
      }
      return result;
    };
    breeze.cameraPoint = () => {
      const box = document.querySelector('.hero .theme-effects').getBoundingClientRect();
      return [box.left+breeze.lens[0]*box.width,box.top+breeze.lens[1]*box.height].map(Math.round);
    };
    return true;
  });
  assert.ok(installed,'The offline homepage must load the character renderer');
  return page;
}

const back = async page => assert.equal(await page.evaluate(() => window.handleAndroidBack()),true);
const click = (page,selector) => page.locator(selector).click();
async function choose(page,scene) {
  await click(page,'#topbar [data-action=theme]');
  await click(page,'#sheet [data-scene-choice='+scene+']');
  await page.waitForSelector('html[data-scene='+scene+'] #sheet:not([open])');
}

async function idle(page,low = false) {
  const count = await page.evaluate(() => breeze.count);
  // A frame can run between rotation and ResizeObserver applying the new canvas transform.
  await page.waitForFunction((before,power) => breeze.count >= before + 2 && breeze.last.wind === 0
    && breeze.last.scene === document.documentElement.dataset.scene && breeze.last.low === power
    && breeze.last.rigged && breeze.last.width === innerWidth,{},count,low);
}
async function still(page) {
  // Allow the resize, intersection and modal observers to process the navigation.
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const counts = () => page.evaluate(() => [breeze.count,breeze.portraits]);
  const before = await counts();
  await delay(260);
  assert.deepEqual(await counts(),before);
}
async function noTarget(page) {
  await page.waitForSelector('.hero-touch',{hidden:true});
  await still(page);
}

// Test physical hit positions, not just DOM presence. The transparent button must stay
// over the picture and away from the actual lines of text even when the intro wraps.
async function checkTargets(page,scene,width) {
  const problem = await page.evaluate(() => {
    const hero = document.querySelector('.hero').getBoundingClientRect();
    const button = document.querySelector('.hero-touch');
    if (!button) return 'missing camera button';
    const box = button.getBoundingClientRect();
    const overlapping = r => r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
    if (box.left < hero.left || box.right > hero.right || box.top < hero.top || box.bottom > hero.bottom
        || box.left + box.width / 2 < hero.left + hero.width / 2) return 'camera outside artwork';
    const [x,y] = breeze.cameraPoint();
    for (const joints of breeze.joints) {
      for (const [px,py] of joints) {
        if (px < .02 || px > .98 || py < .03 || py > .955) return 'cropped joint '+[px,py];
      }
    }
    if (!button.contains(document.elementFromPoint(x,y))) return 'lens '+[x,y]+' outside target '+[box.left,box.right];
    const scene = document.documentElement.dataset.scene;
    const [lx,ly] = heroPortrait[scene].lens;
    const rig = createStage(scene);
    // Exercise both the idle sway and the arc to and from the eye.
    const transform = new DOMMatrix(breeze.cameraPose);
    const point = new DOMPoint(lx,ly);
    const base = point.matrixTransform(transform);
    const aspect = ['maple','neon','film'].includes(scene) ? 2170/725 : 3;
    const sw = Math.max(hero.width, hero.height*aspect);
    const samples = Math.ceil(photoTiming.duration/.09);
    for(let i=0;i<32+samples*2;i++) {
      const age = ((i-32)%samples)*.09;
      const pose = i < 32 ? rig.pose(i*.32,10) :
        rig.pose(1+i*.09,age,undefined,Math.floor((i-32)/samples));
      const at = point.matrixTransform(new DOMMatrix(pose.hands));
      const cx = x + (at.x-base.x)*sw/2172;
      const cy = y + (at.y-base.y)*sw/aspect/724;
      if (!button.contains(document.elementFromPoint(cx,cy))) return 'moving lens '+[cx,cy]+' outside '+[box.left,box.right];
    }
    rig.release();
    const walker = document.createTreeWalker(document.querySelector('.hero-copy'),NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue;
      range.selectNodeContents(walker.currentNode);
      if ([...range.getClientRects()].some(overlapping)) return 'overlapping '+walker.currentNode.textContent;
    }
    for (const el of [button,...document.querySelectorAll('.hero-actions button')]) {
      const r = el.getBoundingClientRect();
      if (el !== button && overlapping(r)) return 'overlapping '+el.className;
      const hit = document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      if (el.disabled || !el.contains(hit)) return 'blocked '+el.className;
    }
    return null;
  });
  assert.equal(problem,null,scene+' at '+width+'px: '+problem);
}
async function tapCamera(page) {
  const [gusts,shots,point] = await page.evaluate(() => [breeze.gusts,breeze.shots,breeze.cameraPoint()]);
  await page.touchscreen.tap(...point);
  await page.waitForFunction((g,s) => breeze.gusts > g && breeze.shots > s,{},gusts,shots);
  assert.ok(await page.$('.hero .theme-effects'));
  assert.equal(await page.$('dialog[open]'),null);
}

test('all eight illustrated cameras stay tappable across rotation and both sides of the 720px breakpoint', async t => {
  const page = await open(t);
  const scenes = ['summer','sakura','galaxy','festival','snow','maple','neon','film'];
  for (const [i,scene] of scenes.entries()) {
    await choose(page,scene);
    // Rotate the order so each size gets a real touchscreen tap, as well as hit testing in all themes.
    for (let j = 0; j < sizes.length; j++) {
      const size = sizes[(j+i+1)%sizes.length];
      await page.setViewport(viewport(size));
      await idle(page);
      await checkTargets(page,scene,size[0]);
    }
    await tapCamera(page);
  }
  await idle(page);
});

test('a second completed shot changes the reaction, extra taps during the lift do not interrupt it', async t => {
  const page = await open(t);
  await idle(page);
  await tapCamera(page);
  await page.touchscreen.tap(...await page.evaluate(() => breeze.cameraPoint()));
  await idle(page);
  assert.deepEqual(await page.evaluate(() => breeze.reactions),['smile']);
  await tapCamera(page);
  await idle(page);
  assert.deepEqual(await page.evaluate(() => breeze.reactions),['smile','wink']);
});

test('the character respects system motion changes, explicit opt-out and the tablet power setting', async t => {
  const page = await open(t,true);
  await noTarget(page);
  await preference(page,'no-preference');
  await idle(page);
  await tapCamera(page);
  await preference(page,'reduce');
  await noTarget(page);
  await preference(page,'no-preference');
  await idle(page);
  const toggleMotion = async () => {
    await click(page,'#topbar [data-action=theme]');
    await click(page,'#sheet [data-action=motion]');
    await back(page);
  };
  await toggleMotion();
  await noTarget(page);
  await preference(page,'reduce');
  await preference(page,'no-preference');
  await noTarget(page);
  await toggleMotion();
  await idle(page);

  await page.setViewport(viewport(sizes[5]));
  for (const low of [true,false]) {
    await click(page,'.avatar');
    await click(page,'[data-action=power]');
    await back(page);
    await idle(page,low);
    const pixels = await page.$eval('canvas.theme-effects',el=>el.width*el.height);
    assert.ok(pixels > 0 && (low ? pixels < 325000 : pixels > 325000));
    await tapCamera(page);
  }
});

test('scrolling behind the toolbar and opening the card pause drawing without blocking either homepage action', async t => {
  const page = await open(t);
  await idle(page);
  await page.evaluate(() => scrollTo(0,document.querySelector('.hero').offsetHeight + 2));
  await page.waitForFunction(() => {
    const bottom = document.querySelector('.hero').getBoundingClientRect().bottom;
    return bottom > 0 && bottom <= document.querySelector('#topbar').getBoundingClientRect().bottom;
  });
  await still(page);
  await page.evaluate(() => scrollTo(0,0));
  await idle(page);
  await page.tap('.hero [data-action=card]');
  await page.waitForSelector('.card-shell[open]');
  await still(page);
  await back(page);
  await idle(page);
  await page.tap('.hero [data-action=explore]');
  await page.waitForSelector('#main.gallery .photo-grid');
  await still(page);
  await back(page);
  await idle(page);
  assert.equal(await page.evaluate(() => breeze.gusts),0);
  await tapCamera(page);
});

test('custom wallpaper stays free of the character across theme changes until the illustration is restored', async t => {
  const page = await open(t);
  await idle(page);
  async function wallpaper(reset) {
    await click(page,'.avatar');
    await click(page,'[data-action=backdrop]');
    if (reset) await click(page,'#reset-wall');
    else {
      await (await page.waitForSelector('#wallpaper')).uploadFile(join(web,'assets/photos/s2-1.webp'));
      await page.waitForSelector('.wall-preview img[src^="data:image/"]');
    }
    await click(page,'#submit');
    await page.waitForSelector('#sheet:not([open])');
    await back(page);
  }
  await wallpaper(false);
  await page.waitForSelector('.custom-hero .own-art');
  await noTarget(page);
  const frames = await page.evaluate(() => breeze.count);
  await choose(page,'galaxy');
  await noTarget(page);
  assert.equal(await page.evaluate(() => breeze.count),frames);
  await wallpaper(true);
  await idle(page);
  assert.equal(await page.$('.own-art'),null);
  await tapCamera(page);
});

test('every portrait closes and reopens both eyes, with a temporary glint on the lens', async t => {
  const page = await open(t, true);
  const results = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 680;
    const ctx = canvas.getContext('2d', {willReadFrequently:true});
    ctx.translate(-1200, 0);
    const area = (x,y,r) => {
      const data = ctx.getImageData(x-r,y-r,2*r,2*r).data;
      let count = 0;
      for (let i=3;i<data.length;i+=4) if (data[i]>190) count++;
      return count;
    };
    const failures = [];
    for (const [name,art] of Object.entries(window.heroPortrait)) {
      const [x,y] = art.lens;
      for (const low of [true,false]) {
        function frame(t,age = 10) {
          ctx.clearRect(1200,0,canvas.width,canvas.height);
          art.draw(ctx,t,age,low);
          return [...art.eyes.map(eye=>area(eye.x,eye.y,12)), area(x,y,47)];
        }
        const open = frame(1), closed = frame(1.48), again = frame(2);
        for (let i=0;i<2;i++) {
          if (closed[i] < 180 || Math.max(open[i],again[i]) > 85) {
            failures.push({name,low,eye:i,open,closed,again});
          }
        }
        const shot = frame(2,.35);
        if (shot[2] <= again[2] + 180 || frame(2,2.1)[2] !== again[2]) {
          failures.push({name,low,shot,again});
        }
      }
    }
    return failures;
  });
  assert.deepEqual(results,[]);
});

test('head, shoulders, ribbons and both hands follow their own joints and settle after a shot', async t => {
  const page = await open(t,true);
  const failures = await page.evaluate(()=>{
    const move = (matrix,x,y) => new DOMPoint(x,y).matrixTransform(new DOMMatrix(matrix));
    const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
    const issues = [];
    for (const [scene,art] of Object.entries(heroPortrait)) {
      const rig = createStage(scene);
      const [x,y] = art.lens;
      const a = rig.pose(1,10), b = rig.pose(3.1,10);
      const shot = rig.pose(1,.6), rest = rig.pose(1,2.5);
      const joint = headShapes[scene].pivot;
      const shoulder = p=>move(p.coat,506,455);
      const hair = p=>move(p.head,452,102);
      const camera = p=>move(p.hands,x,y);
      const check = (ok,description)=>{ if (!ok) issues.push(scene+' '+description); };
      check(distance(hair(a),hair(b))>18,'head travel');
      check(distance(shoulder(a),shoulder(b))>15,'shoulder travel');
      check(distance(camera(a),camera(b))>15,'camera travel');
      check(camera(a).y-camera(shot).y>45,'shutter lift');
      check(distance(camera(a),camera(rest))<.15,'arm returns to rest');
      check(distance(shoulder(a),shoulder(shot))<distance(camera(a),camera(shot))*.5,'independent grip');
      for (const p of [a,b,shot]) {
        check(distance(move(p.head,...joint),move(p.coat,...joint))<.01,'neck alignment');
        check(Math.abs(distance(move(p.head,350,200),move(p.head,450,200))-
          distance(move(p.head,400,150),move(p.head,400,250)))<.01,'facial proportions');
      }
      if (scene==='summer'||scene==='snow') {
        check(a.tails.length===2 && Math.abs(a.tails[0][1]-a.tails[1][1])>.01,'cloth follow-through');
      }
      rig.release();
    }
    return issues;
  });
  assert.deepEqual(failures,[]);
});

test('the finder meets the eye, holds through the squeeze and releases into a smile in every cover', async t => {
  const page = await open(t,true);
  const failures = await page.evaluate(() => {
    const at = (m,[x,y]) => new DOMPoint(x,y).matrixTransform(new DOMMatrix(m));
    const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
    const issues = [];
    for (const [scene,art] of Object.entries(heroPortrait)) {
      const rig = createStage(scene);
      const check = (ok,message) => { if (!ok) issues.push(scene+' '+message); };
      for (const start of [0,1.25,4.96,9.42]) {
        const frame = age => rig.pose(start+age,age);
        const pre = frame(.94), click = frame(1.06), after = frame(1.82);
        const lens = p => at(p.hands,art.lens);
        check(pre.press > .15 && pre.press < .55 && click.press > .98 && after.press === 0,'two-stage shutter');
        check(click.squint > .98 && click.focus > .95 && click.smile === 0,'focused eyelid');
        check(after.smile > .7 && !after.squint && !after.focus,'relaxed expression');
        for (const age of [.93,1,1.06,1.16]) {
          const p = frame(age);
          check(distance(lens(pre),lens(p)) < 1,'camera steady during exposure');
          const eye = art.eyes[0];
          check(art.finder && distance(at(p.hands,art.finder),at(p.head,[eye.x,eye.y])) < 11,'finder alignment');
        }
        for (const age of [0,photoTiming.duration]) {
          const p = frame(age), idle = rig.pose(start+age,10);
          check(distance(lens(p),lens(idle)) < .01 && distance(at(p.head,[350,180]),at(idle.head,[350,180])) < .01,'continuous idle');
          check(!p.focus && !p.smile && !p.press && !p.squint,'neutral expression');
        }
      }
      rig.release();
    }
    return [...new Set(issues)];
  });
  assert.deepEqual(failures,[]);
});

test('the eyes lead, the head meets the rising camera, then the gaze returns before lowering the grip', async t => {
  const page = await open(t,true);
  const failures = await page.evaluate(() => {
    const issues=new Set();
    const locate=(m,[x,y])=>new DOMMatrix(m).transformPoint(new DOMPoint(x,y));
    for(const [scene,art] of Object.entries(heroPortrait)) {
      const rig=createStage(scene);
      const lens=p=>locate(p.hands,art.lens);
      const eye=p=>locate(p.head,[art.eyes[0].x,art.eyes[0].y]);
      const check=(ok,why)=>{if(!ok) issues.add(scene+' '+why);};
      for(const start of [0,1.26,4.71,7.5]) for(const take of [0,1]) {
        const pose=age=>rig.pose(start+age,age,undefined,take);
        const first=pose(0), notice=pose(.12), load=pose(.22);
        const shot=pose(photoTiming.click), peek=pose(1.48), down=pose(1.82), laugh=pose(2.04);
        check(notice.lookX < -3 && !notice.ready && !notice.squint,'gaze leads the lift');
        check(lens(load).y>lens(first).y,'weight shift before lift');
        check(eye(shot).y-eye(first).y>10 && eye(first).x-eye(shot).x>10,'lean down and forward');
        check(lens(first).y-lens(shot).y>80,'camera rises from chest');
        check(pose(photoTiming.click-.02).exposure>1.6 && shot.exposure<1,'no early flash');
        check(!peek.squint && peek.lookY<0 && eye(shot).y-eye(peek).y>18,'peek above the camera');
        check(Math.abs(lens(shot).y-lens(peek).y)<10 && lens(down).y-lens(shot).y>70,'delay the drop');
        check(peek.smile<.1 && down.smile>.7 && laugh.delight>.5,'delayed smile');
        check(take ? laugh.wink>.98 && !laugh.blink : laugh.blink>.98 && !laugh.wink,'distinct reactions');
        const end=pose(photoTiming.duration);
        check(!end.wink && !end.blink && !end.delight && !end.lookX && !end.lookY && !end.hair,'settled');
      }
      rig.release();
    }
    return [...issues];
  });
  assert.deepEqual(failures,[]);
});

test('composited portraits show the wink, fingertip, shutter light and smile on the correct layers', async t => {
  const page = await open(t,true);
  const failures = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width=972; c.height=724;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    const issues=[];
    for (const [scene,art] of Object.entries(heroPortrait)) {
      const rig = createStage(scene);
      const image = new Image();
      image.src = 'assets/'+({summer:'hero',festival:'night'}[scene] || scene)+'.webp';
      await image.decode();
      const press = rig.prepare(3.16,photoTiming.click);
      const smile = rig.pose(4.06,1.96);
      const [fx,fy] = art.finder;
      const [far,near] = art.eyes;
      function compare(label,pose,overrides,part,x,y,r) {
        const p = new DOMPoint(x,y).matrixTransform(new DOMMatrix(pose[part]));
        function draw(frame) {
          ctx.clearRect(0,0,c.width,c.height);
          rig.actor(ctx,frame,false);
          ctx.save();
          ctx.translate(-1200,0);
          art.draw(ctx,frame.time,10,false,frame);
          ctx.restore();
          return ctx.getImageData(p.x-r,p.y-r,r*2,r*2).data;
        }
        const a=draw(pose), b=draw({...pose,...overrides});
        let changed=0;
        for(let i=0;i<a.length;i+=4) {
          if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>45) changed++;
        }
        if(changed<40) issues.push(scene+' '+label+' '+changed);
      }
      compare('wink',press,{squint:0},'head',near.x,near.y,25);
      compare('finger',press,{press:0},'hands',fx-120,fy-36,36);
      compare('flash',press,{exposure:10},'hands',art.lens[0],art.lens[1],30);
      compare('smile',smile,{smile:0},'head',far.x+31,far.y+68,64);
      const second = rig.pose(6.04,2.04,undefined,1);
      compare('playful wink',second,{wink:0},'head',near.x,near.y,25);
      compare('laugh',second,{delight:0},'head',far.x+31,far.y+68,64);
      rig.release();
    }
    return issues;
  });
  assert.deepEqual(failures,[]);
});

test('both elbows bend inside the cover with continuous shoulders, wrists and a visible waist', async t => {
  const page = await open(t,true);
  const results = await page.evaluate(async () => {
    const c=document.createElement('canvas');
    c.width=972; c.height=724;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    const failures=new Set();
    const distance = (a,b) => Math.hypot(...a.map((n,i)=>n-b[i]));
    for (const scene of Object.keys(heroPortrait)) {
      const rig=createStage(scene);
      const check=(ok,what)=>{ if(!ok) failures.add(scene+' '+what); };
      const neutral=rig.pose(.91,10), shot=rig.pose(3.18,photoTiming.click);
      const lengths = ({wrist,elbow,shoulder,k})=>[distance(shoulder,elbow)/k,distance(elbow,wrist)/k];
      for (const [i,arm] of shot.arms.entries()) {
        check(neutral.arms[i].elbow[1]-arm.elbow[1]>35,'elbow lift '+i);
        check(arm.elbow[1]-arm.wrist[1]>75,'forearm below wrist '+i);
      }
      const original=neutral.arms.map(lengths);
      check(distance(original[0],original[1])<.01,'asymmetric bone lengths');
      const scale=([x,y])=>Math.hypot(x,y);
      const headRatio=scale(neutral.head)/scale(neutral.coat);
      check(headRatio>.85 && headRatio<.97,'head scale relative to the torso');
      for (const start of [0,1.26,4.71,7.5]) for (const take of [0,1]) {
        let prev;
        for (let i=0;i<=Math.ceil(photoTiming.duration*60);i++) {
          const p=rig.pose(start+i/60,i/60,undefined,take);
          check(Math.abs(scale(p.head)/scale(p.coat)-headRatio)<.001,'head changes size');
          for (const [j,arm] of p.arms.entries()) {
            const [x,y]=arm.elbow;
            check(distance(lengths(arm),original[j])<.01,'changing limb length '+j);
            check(Math.hypot(x-arm.wrist[0],y-arm.wrist[1])>90,'collapsed forearm '+j);
            check(x>49 && x<c.width-49 && y>49 && y<c.height-49,'cropped elbow '+j);
            if (prev) check(distance(prev.arms[j].elbow,arm.elbow)<24,'elbow jump '+j);
          }
          prev=p;
        }
      }
      // Check the transparent actor in isolation, including occlusion.
      const image=new Image();
      image.src='assets/'+({summer:'hero',festival:'night'}[scene]||scene)+'.webp';
      await image.decode();
      for (const age of [0,.52,photoTiming.click,1.71,2.23]) {
        const p=rig.prepare(.91+age,age);
        ctx.clearRect(0,0,c.width,c.height);
        rig.actor(ctx,p,false);
        const pixels=ctx.getImageData(0,0,c.width,c.height).data;
        const covered=(x,y)=>pixels[(Math.round(y)*c.width+Math.round(x))*4+3]>150;
        for (const [j,{shoulder,elbow,wrist}] of p.arms.entries()) {
          for (const end of [shoulder,wrist]) {
            for(let i=0;i<=24;i++) {
              const u=i/24;
              check(covered(elbow[0]+(end[0]-elbow[0])*u,elbow[1]+(end[1]-elbow[1])*u),'gap in arm '+j);
            }
          }
        }
        const waist=new DOMPoint(372,955).matrixTransform(new DOMMatrix(p.coat));
        check(covered(waist.x,waist.y),'missing waist');
      }
      rig.release();
    }
    return [...failures];
  });
  assert.deepEqual(results,[]);
});

test('the fitted costumes keep a continuous torso and a stable waist through the lift', async t => {
  const page=await open(t,true);
  const failures=await page.evaluate(async()=>{
    // Rounded upper bounds measured in 1.4.8, in the coat's own coordinates.
    // Each pair is the average opaque width at the waist (930–989) and
    // across the full upper body (530–999), including the moving sleeves.
    const previous={
      summer:[342,502], sakura:[470,659], galaxy:[603,648], festival:[452,642],
      snow:[475,640], maple:[425,528], neon:[496,600], film:[580,660]
    };
    const canvas=document.createElement('canvas');
    canvas.width=972; canvas.height=470;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const issues=new Set();
    for (const scene of Object.keys(heroPortrait)) {
      const image=new Image();
      image.src='assets/'+({summer:'hero',festival:'night'}[scene]||scene)+'.webp';
      await image.decode();
      const rig=createStage(scene);
      const [oldWaist,oldBody]=previous[scene];
      const waists=[];
      for (const age of [0,.37,.55,.74,photoTiming.click,1.53,1.72,2.2,2.8]) {
        const p=rig.prepare(.8+age,age);
        // Cancel camera framing and torso lean so a smaller rendering of the
        // entire character cannot masquerade as a change to the clothing.
        ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.save();
        ctx.translate(0,-530);
        const m=new DOMMatrix(p.coat).inverse();
        ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
        rig.actor(ctx,p,false);
        ctx.restore();
        const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        let body=0, waist=0;
        for (let y=530,i=3;y<1000;y++) {
          let width=0;
          for (let x=0;x<canvas.width;x++,i+=4) {
            if (data[i]>145) width++;
            // Keep the interior opaque across the join with the lower panel.
            // Outer bows, bags and sleeves can move independently of it.
            if (y>=600 && x>=285 && x<465 && data[i]<210)
              issues.add(scene+' gap in the garment at '+age);
          }
          body+=width;
          if (y>=930 && y<990) waist+=width;
        }
        waists.push(waist/60);
        if (body/canvas.height>oldBody*.98)
          issues.add(scene+' upper body too wide at '+age);
      }
      const widest=Math.max(...waists);
      const layered=['galaxy','snow','film'].includes(scene);
      if (widest>oldWaist*(layered ? .97 : .95)) issues.add(scene+' waist too wide');
      if (widest-Math.min(...waists)>oldWaist*.04) issues.add(scene+' unstable waist');
      rig.release();
    }
    return [...issues];
  });
  assert.deepEqual(failures,[]);
});

test('chin, neck and collar remain connected throughout both shutter gestures', async t => {
  const page=await open(t,true);
  const failures=await page.evaluate(async()=>{
    // Probe the actual transparent character, including the seam under the
    // ear where a correct pivot alone cannot rule out a hole in the layers.
    const canvas=document.createElement('canvas');
    canvas.width=180; canvas.height=180;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const bands={
      summer:[423,514,326,430], sakura:[443,529,317,439],
      galaxy:[366,446,290,412], festival:[428,521,305,442],
      snow:[412,494,301,393], maple:[336,410,268,402],
      neon:[359,446,303,407], film:[394,461,291,391]
    };
    const gaps=[];
    for (const [scene,[x,right,y,bottom]] of Object.entries(bands)) {
      const img=new Image();
      img.src='assets/'+({summer:'hero',festival:'night'}[scene]||scene)+'.webp';
      await img.decode();
      const rig=createStage(scene);
      for (const take of [0,1]) {
        const throat=[], base=[];
        for (const age of [0,.32,.61,.78,photoTiming.click,1.48,1.66,1.82,2.11,2.63,2.91]) {
          const p=rig.prepare(.8+age+take*4,age,undefined,take);
          ctx.clearRect(0,0,180,180);
          ctx.save();
          ctx.translate(20-x,-y);
          const m=new DOMMatrix(p.coat).inverse();
          ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
          rig.actor(ctx,p,false);
          ctx.restore();
          if (scene==='summer' || scene==='sakura') {
            // Integrating alpha measures subpixel changes at the front edge.
            // In the old mask this contour was fixed to the coat throughout.
            const coverage=row=>{
              const strip=ctx.getImageData(0,row-y,20,1).data;
              let covered=0;
              for (let i=3;i<strip.length;i+=4) covered+=strip[i]/255;
              return covered;
            };
            throat.push(coverage(388));
            base.push(coverage(408));
          }
          const w=right-x, pixels=ctx.getImageData(20,0,w,bottom-y).data;
          for (let i=3;i<pixels.length;i+=4) {
            if (pixels[i]>=210) continue;
            const u=(i-3)/4;
            gaps.push([scene,take,age,x+u%w,y+Math.floor(u/w)]);
            break;
          }
        }
        const range=values=>Math.max(...values)-Math.min(...values);
        if (throat.length && (range(throat)<.45 || range(base)>1))
          gaps.push([scene,take,'neck motion at jaw and collar',range(throat),range(base)]);
      }
      rig.release();
    }
    return gaps;
  });
  assert.deepEqual(failures,[]);
});

test('both sleeves stay attached to the collar and the far arm remains visible behind the grip', async t => {
  const page = await open(t,true);
  const failures = await page.evaluate(async () => {
    const issues = new Set();
    const canvas = document.createElement('canvas');
    canvas.width=972;
    canvas.height=724;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const original=window.makeArms;
    let hideFar=false;
    window.makeArms=(...args)=>{
      const paint=original(...args);
      return {...paint,upper(context,arm){
        if (arm.near || !hideFar) paint.upper(context,arm);
      }};
    };
    const alpha=(x,y)=>(Math.round(y)*canvas.width+Math.round(x))*4+3;
    for (const scene of Object.keys(heroPortrait)) {
      const image=new Image();
      image.src='assets/'+({summer:'hero',festival:'night'}[scene]||scene)+'.webp';
      await image.decode();
      const rig=createStage(scene);
      for (const age of [0,.27,.45,.74,photoTiming.click,1.53,1.72,2.2,2.8]) {
        const p=rig.prepare(.8+age,age);
        const paint=hidden=>{
          hideFar=hidden;
          ctx.clearRect(0,0,canvas.width,canvas.height);
          rig.actor(ctx,p,false);
          return ctx.getImageData(0,0,canvas.width,canvas.height).data;
        };
        const full=paint(false), without=paint(true);
        // The coat can cover a missing arm. Only count cross-sections where
        // removing the far upper arm actually exposes the background.
        const {shoulder:s,elbow:e}=p.arms[0];
        const angle=Math.atan2(e[0]-s[0],e[1]-s[1]);
        let visible=0;
        for (let step=0;step<15;step++) {
          const u=.12+step*.05,x=s[0]+(e[0]-s[0])*u,y=s[1]+(e[1]-s[1])*u;
          let width=0;
          for (let i=-50;i<=50;i++) {
            const index=alpha(x+i*Math.cos(angle),y-i*Math.sin(angle));
            if (full[index]>220 && without[index]<30) width++;
          }
          if (width>=7) visible++;
        }
        if (visible<4) issues.add(scene+' hidden far upper arm at '+age);
        // A line across both shoulder joints must be fully clothed even
        // where the rear sleeve is occluded by the chest.
        const [a,b]=p.arms.map(arm=>arm.shoulder);
        for (let i=0;i<=40;i++) {
          const u=i/40;
          if (full[alpha(a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u)]<200)
            issues.add(scene+' gap across shoulders at '+age);
        }
      }
      rig.release();
    }
    return [...issues];
  });
  assert.deepEqual(failures,[]);
});

test('head, lens and elbows accelerate smoothly through both shots and back into idle', async t => {
  const page=await open(t,true);
  const failures=await page.evaluate(()=>{
    const issues=new Set();
    const at=([a,b,c,d,x,y],[u,v])=>[a*u+c*v+x,b*u+d*v+y];
    const diff=(a,b)=>a.map((x,i)=>x-b[i]);
    for(const [scene,art] of Object.entries(heroPortrait)){
      const rig=createStage(scene);
      for(const start of [0,1.26,4.71,7.5]) for(const take of [0,1]){
        let last,velocity,acceleration;
        // At 60 Hz in the 724-unit stage, limit the change in acceleration
        // between adjacent frames. Include the transition into and out of idle.
        for(let i=-3;i<=Math.ceil(photoTiming.duration*60)+3;i++){
          const p=rig.pose(start+i/60,i<0?10:i/60,undefined,take);
          const points=[...at(p.head,[410,80]),...at(p.hands,art.lens),
            ...p.arms.flatMap(arm=>arm.elbow.slice(0,2))];
          const v=last && diff(points,last), a=velocity && diff(v,velocity);
          if(acceleration){
            const change=diff(a,acceleration);
            for(let j=0;j<points.length;j+=2){
              if(Math.hypot(v[j],v[j+1])>16 || Math.hypot(change[j],change[j+1])>1)
                issues.add(scene+' at frame '+i+' landmark '+j/2);
            }
          }
          last=points;
          velocity=v;
          acceleration=a;
        }
      }
      rig.release();
    }
    return [...issues].slice(0,8);
  });
  assert.deepEqual(failures,[]);
});

test('reduced motion paints the same waist-up framing once and keeps it on rotation', async t => {
  const page = await open(t,true);
  for (const [w,h] of [[320,640],[1280,800],[844,390]]) {
    await page.setViewport(viewport([w,h]));
    await page.waitForFunction(() => {
      const canvas=document.querySelector('.hero .theme-effects');
      const bounds=canvas.getBoundingClientRect();
      const {width,height}=canvas;
      if(!width || !height || Math.abs(width/height-bounds.width/bounds.height)>.02) return false;
      const ctx=canvas.getContext('2d');
      return ctx.getImageData(width*.75,height*.91,1,1).data[3]===255;
    });
    await noTarget(page);
    const before=await page.$eval('.hero canvas',c=>c.toDataURL());
    await delay(120);
    assert.equal(await page.$eval('.hero canvas',(c,s)=>c.toDataURL()===s,before),true);
  }
});

test('the scenery fully covers the original camera when the two hands move away', async t => {
  const page = await open(t,true);
  const visible = await page.evaluate(async()=>{
    const source=document.createElement('canvas');
    source.width=2172; source.height=724;
    const input=source.getContext('2d');
    const layer=document.createElement('canvas');
    layer.width=1048; layer.height=724;
    const ctx=layer.getContext('2d',{willReadFrequently:true});
    ctx.translate(76,0);
    const errors=[];
    for(const [name,art] of Object.entries(heroPortrait)) {
      // Put a marker where the old lens and wrists would be. Flipping its
      // colour must leave the rebuilt background identical at these points.
      const points=[art.lens,...cameraWrists[name].anchors];
      async function sample(color) {
        input.fillStyle='#ddd';
        input.fillRect(0,0,2172,724);
        input.fillStyle=color;
        for(const [x,y] of points) input.fillRect(1200+x-10,y-10,20,20);
        const image=new Image();
        image.src=source.toDataURL();
        await image.decode();
        extendScenery(name,ctx,image);
        return points.map(([x,y])=>Array.from(ctx.getImageData(x+76,y,1,1).data).join(','));
      }
      const a=await sample('#fff'), b=await sample('#000');
      if(a.some((value,i)=>value!==b[i])) errors.push(name);
    }
    return errors;
  });
  assert.deepEqual(visible,[]);
});

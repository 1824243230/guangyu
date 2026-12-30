import assert from 'node:assert/strict';
import {globSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import puppeteer from 'puppeteer-core';

const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
  || globSync(join(homedir(),'.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
const web = fileURLToPath(new URL('../web/',import.meta.url));

test('Exposure scopes measure edited pixels, isolate clipping warnings from exports and respect split and hold', async t => {
  const browser = await puppeteer.launch({executablePath,args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page = await browser.newPage();
  await page.setViewport({width:320,height:568});
  await page.setContent(`<!doctype html><meta charset="utf-8">
    <div class="dv-shell"><div class="dv-photo" style="width:320px;height:100px">
    <canvas class="dv-edited" width="5" height="1"></canvas><div class="dv-divider"></div>
    </div><div class="dv-panel"></div></div>`);
  for (const name of ['style','develop','develop-scopes']) await page.addStyleTag({path:join(web,name+'.css')});
  await page.addScriptTag({path:join(web,'develop-scopes.js')});
  const result = await page.evaluate(()=>{
    const frame=document.querySelector('.dv-photo'), panel=document.querySelector('.dv-panel');
    const scope=GYScopes.create(frame), results={};
    const button=which=>panel.querySelector('[data-scope='+which+']');
    const mount=()=>{panel.innerHTML=GYScopes.markup();scope.mount(panel);};
    const overlay=()=>frame.querySelector('.dv-clipping');
    const pixels=canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    // Exactly one black pixel, two clipped highlights and one near-black.
    // The fully transparent pixel does not count towards the denominator.
    const image=new ImageData(new Uint8ClampedArray([
      0,0,0,255, 255,83,47,255, 255,255,255,255, 1,0,0,255, 0,0,0,0
    ]),5,1);
    const rendered=frame.querySelector('.dv-edited');
    rendered.getContext('2d').putImageData(image,0,0);
    scope.update(image);
    mount();
    results.collapsed=button('expand').getAttribute('aria-expanded');
    results.shadow=button('shadow').textContent;
    results.highlight=button('highlight').textContent;
    button('expand').click();
    button('rgb').click();
    const graph=panel.querySelector('canvas');
    const rgb=pixels(graph);
    button('luma').click();
    const luma=pixels(graph);
    results.graphDiff=rgb.some((v,i)=>v!==luma[i]);
    results.fits=panel.scrollWidth===panel.clientWidth;
    button('shadow').click();
    let mask=pixels(overlay());
    results.shadowMask=mask[2]>mask[0] && !!mask[3] && !mask[7] && !mask[15] && !mask[19];
    button('highlight').click();
    mask=pixels(overlay());
    results.bothMasks=mask[4]>mask[6] && !!mask[3] && !!mask[7] && !!mask[11] && !mask[15] && !mask[19];
    results.beforePixelsUnchanged=pixels(rendered).every((c,i)=>c===image.data[i]);
    results.pointerEvents=getComputedStyle(overlay()).pointerEvents;
    frame.style.setProperty('--divider','36%');
    frame.classList.add('dv-split');
    results.clip=getComputedStyle(overlay()).clipPath;
    frame.classList.add('dv-hold');
    results.hidden=getComputedStyle(overlay()).display;
    frame.classList.remove('dv-hold','dv-split');
    mount();
    results.open=button('expand').getAttribute('aria-expanded');
    results.luma=button('luma').getAttribute('aria-pressed');
    results.retained=button('shadow').getAttribute('aria-pressed');
    scope.update(new ImageData(new Uint8ClampedArray([128,128,128,255]),1,1));
    results.noStaleWarning=!overlay() || !pixels(overlay())[3];
    scope.update(null);
    results.cleared=!overlay() || overlay().hidden;
    scope.update(image);
    scope.hide();
    results.inactive=!overlay() || overlay().hidden;
    scope.close();
    results.cleaned=!overlay();
    return results;
  });
  assert.match(result.shadow,/25(?:\.0)?%/);
  assert.match(result.highlight,/50(?:\.0)?%/);
  assert.match(result.clip,/36%/);
  assert.equal(result.collapsed,'false');
  assert.equal(result.open,'true');
  assert.equal(result.luma,'true');
  assert.equal(result.retained,'true');
  assert.equal(result.hidden,'none');
  assert.equal(result.pointerEvents,'none');
  for (const [name,value] of Object.entries(result)) if (typeof value==='boolean') assert.ok(value,name);
});

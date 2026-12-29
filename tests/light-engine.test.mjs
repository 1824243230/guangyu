import assert from 'node:assert/strict';
import {globSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import puppeteer from 'puppeteer-core';
import '../web/light-engine.js';

const E=globalThis.LightEngine;
const palettes=/^#[0-9A-F]{6}$/;

test('Light presets, HSV, white points and green-magenta offsets stay within the display gamut', () => {
  assert.equal(E.presets.length,16);
  assert.equal(new Set(E.presets.map(v => v.name)).size,16);
  for (const preset of E.presets) {
    assert.ok(preset.en && preset.hint && preset.a!==preset.b);
    assert.match(preset.a,palettes);
    assert.match(preset.b,palettes);
  }
  for (const [h,hex] of ['#FF0000','#FFFF00','#00FF00','#00FFFF','#0000FF','#FF00FF'].entries()) {
    assert.equal(E.hsv(h*60,100,100),hex);
    assert.equal(E.hsv(h*60-360,100,100),hex);
    assert.deepEqual(E.toHSV(hex),[h*60,100,100]);
  }
  assert.equal(E.hsv(0,0,50),'#808080');
  assert.deepEqual(E.toHSV('#000000'),[0,0,0]);
  assert.deepEqual(E.toHSV('#ffffff'),[0,0,100]);
  assert.equal(E.kelvin(6500),'#FFFFFF');
  assert.equal(E.kelvin(6500,100),'#FF85FF');
  assert.equal(E.kelvin(6500,-100),'#85FF85');
  const channel=(hex,n)=>parseInt(hex.slice(n,n+2),16);
  for(let k=1801;k<=10000;k++){
    assert.ok(channel(E.kelvin(k),1)<=channel(E.kelvin(k-1),1));
    assert.ok(channel(E.kelvin(k),5)>=channel(E.kelvin(k-1),5));
  }
});

test('Malformed light settings cannot inject parameters, image URLs or unbounded rendering values', () => {
  assert.deepEqual(E.normalize(null),E.defaults);
  assert.deepEqual(E.normalize({
    mode:'<script>',shape:'constructor',test:{},effect:'__proto__',a:'red',b:'#00000000',
    c:'url(https://example.org)',size:Infinity,angle:'90',temp:NaN,fill:'false',mirror:1,
    image:'data:',extra:{},text:42
  }),E.defaults);
  const normalized=E.normalize({
    shape:'orbit',mode:'shape',depth:101,temp:-1,tint:-1000,size:-4,angle:720,balance:600,
    x:-2,y:400,soft:-8,speed:2000,stroke:-1,a:'#a1bd70',text:'🌟'.repeat(100)
  });
  assert.deepEqual(normalized,{...E.defaults,mode:'shape',shape:'orbit',depth:100,temp:1800,tint:-100,
    size:5,angle:180,balance:100,x:0,y:100,soft:0,speed:200,stroke:1,a:'#A1BD70',text:'🌟'.repeat(24)});
  assert.deepEqual(E.normalize(normalized),normalized);
  assert.equal(E.normalize({text:'AA\nBB'}).text,'AA BB');
  assert.deepEqual(E.normalize({low:95,high:-20,variance:125,scroll:1,reverse:'false'}),
    {...E.defaults,low:0,high:95,variance:100});
  assert.ok(E.isAnimated({mode:'text',scroll:true}));
  assert.ok(!E.isAnimated({mode:'text',reverse:true}));
  assert.ok(E.isAnimated({mode:'effect',depth:0,low:10,high:20}));
  assert.ok(!E.isAnimated({mode:'effect',depth:0,low:10,high:10}));
});

test('Canvas light panel renders directly offline with stable geometry, colors, alpha and time', async t => {
  const executablePath=process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH
    || globSync(join(homedir(),'.cache/puppeteer/chrome/*/chrome-linux64/chrome')).sort().pop();
  const browser=await puppeteer.launch({executablePath,args:['--no-sandbox']});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await page.setOfflineMode(true);
  await page.addScriptTag({path:fileURLToPath(new URL('../web/light-engine.js',import.meta.url))});
  await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=192;canvas.height=112;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    window.paint=(s,seconds=0,src=null)=>LightEngine.draw(canvas,s,seconds,src);
    window.at=(x=96,y=56)=>'#'+Array.from(ctx.getImageData(x,y,1,1).data.slice(0,3),
      v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
    window.signature=()=>{
      const bytes=ctx.getImageData(0,0,canvas.width,canvas.height).data;
      let n=0;
      for(let i=0;i<bytes.length;i+=4){
        if(bytes[i+3]!==255) throw new Error('Canvas retained a transparent pixel');
        n=(Math.imul(n,31)+(bytes[i]<<16)+(bytes[i+1]<<8)+bytes[i+2])|0;
      }
      return n;
    };
  });

  await t.test('Uniform panel, feathered border, rotated split, soft midpoint and three-stop gradient',async()=>{
    const result=await page.evaluate(()=>{
      const row=(s,coords=[[0,0],[96,56],[191,111]])=>{paint(s);return coords.map(p=>at(...p));};
      const split={mode:'split',a:'#FF0000',b:'#0000FF'};
      return [
        row({mode:'white',temp:6500}),
        row({mode:'color',a:'#AC78FE',size:20}),
        row({mode:'color',a:'#FFFFFF',soft:80},[[0,0],[96,56]]),
        row(split,[[95,56],[96,56]]),
        row({...split,angle:90,balance:25},[[110,27],[82,28]]),
        row({...split,soft:50},[[1,1],[96,56],[191,111]]),
        row({...split,mode:'gradient',triple:true,c:'#00FF00'},[[96,56]])
      ];
    });
    assert.deepEqual(result.slice(0,5),[
      ['#FFFFFF','#FFFFFF','#FFFFFF'],['#000000','#AC78FE','#000000'],
      ['#000000','#FFFFFF'],['#FF0000','#0000FF'],['#FF0000','#0000FF']
    ]);
    assert.equal(result[5][0],'#FF0000');assert.equal(result[5][2],'#0000FF');
    assert.match(result[5][1],/^#7[DEFA]008[012]$/);
    assert.match(result[6][0],/^#00F[BCDEF]0[012]$/);
  });

  await t.test('Every catchlight and test chart is distinct, including mirrored text and moved patterns',async()=>{
    const result=await page.evaluate(()=>{
      const key=s=>{paint(s);return signature();};
      const hearts={mode:'shape',shape:'heart',size:46};
      const lettering={mode:'text',text:'光屿 A26'};
      return {
        shapes:LightEngine.shapes.map(([shape])=>key({mode:'shape',shape})),
        tests:LightEngine.tests.map(([test])=>key({mode:'test',test})),
        transforms:[key(hearts),key({...hearts,x:20,y:80}),key({...hearts,angle:90}),key({...hearts,fill:false})],
        labels:[key(lettering),key({...lettering,mirror:true}),key({...lettering,fill:false})]
      };
    });
    for(const frames of Object.values(result)){
      assert.equal(new Set(frames).size,frames.length);
      assert.ok(!frames.includes(0));
    }
    assert.equal(result.shapes.length,24);
    assert.equal(result.tests.length,7);
  });

  await t.test('The thirteen scenes animate, freeze, repeat and obey the same speed scaling',async()=>{
    const scenes=await page.evaluate(()=>LightEngine.effects.map(([effect])=>{
      const s={mode:'effect',effect,...LightEngine.effectColors(effect)};
      const key=(time,overrides={})=>{paint({...s,...overrides},time);return signature();};
      return [effect,key(0),key(3),key(3),key(12),key(6,{speed:50}),key(0,{depth:0}),key(5,{depth:0})];
    }));
    assert.equal(scenes.length,13);
    assert.ok(scenes.some(([effect])=>effect==='stars'));
    for(const [effect,start,moving,frozen,cycle,half,still,end] of scenes){
      assert.notEqual(moving,start,effect);
      assert.equal(moving,frozen,effect);
      assert.equal(start,cycle,effect);
      assert.equal(half,moving,effect);
      assert.equal(still,end,effect);
    }
    assert.equal(new Set(scenes.map(row=>row[1])).size,13);
  });

  await t.test('Scrolling is independent of mirroring and time warping stays reproducible across reversed loops',async()=>{
    const values=await page.evaluate(()=>{
      const key=(s,t)=>{paint(s,t);return signature();};
      const text={mode:'text',text:'光屿 • 夏夜',size:74,scroll:true};
      const sky={mode:'effect',effect:'stars',...LightEngine.effectColors('stars')};
      const variant={...sky,variance:98};
      return [key(text,3),key(text,9),key({...text,reverse:true},3),key({...text,mirror:true},3),
        key(text,15),key(sky,3),key(variant,3),key(variant,15),key({...variant,reverse:true},9),
        key({...text,scroll:false},0),key({...text,scroll:false,reverse:true},3)];
    });
    assert.notEqual(values[0],values[1]);
    assert.equal(values[1],values[2]);
    assert.notEqual(values[0],values[3]);
    assert.equal(values[0],values[4]);
    assert.notEqual(values[5],values[6]);
    assert.equal(values[6],values[7]);
    assert.equal(values[6],values[8]);
    assert.equal(values[9],values[10]);
  });

  await t.test('Brightness envelope reaches low and high at half and full periods and leaves static modes untouched',async()=>{
    const values=await page.evaluate(()=>{
      const key=(t,overrides={})=>{
        paint({mode:'effect',a:'#FFFFFF',b:'#FFFFFF',depth:0,low:0,high:100,...overrides},t);
        return parseInt(at().slice(1,3),16);
      };
      return [key(0),key(3),key(6),key(9),key(12),key(0,{low:50,high:50}),key(6,{mode:'color'})];
    });
    assert.equal(values[0],255);
    assert.equal(values[2],0);
    assert.equal(values[4],255);
    for(const i of [1,3,5]) assert.ok(Math.abs(values[i]-127.5)<1);
    assert.equal(values[6],255);
  });

  await t.test('Local sources preserve transparency, mirrored fits, palette colors and one-column light painting',async()=>{
    const result=await page.evaluate(()=>{
      const img=document.createElement('canvas');img.width=64;img.height=64;
      const c=img.getContext('2d');
      const empty=LightEngine.palette(img);
      c.fillStyle='#f00';c.fillRect(0,0,32,64);
      c.fillStyle='#0f0';c.fillRect(48,0,16,64);
      const colors=LightEngine.palette(img);
      const row=(s,t=0)=>{paint(s,t,img);return [at(0),at(56),at(104),at(140),at(191)];};
      const scan=(t,mirror=false)=>{paint({mode:'scan',mirror},t,img);return at();};
      return [empty,colors,row({mode:'image'}),row({mode:'image',mirror:true}),row({mode:'paint'}),
        [scan(0),scan(0,true),scan(7),scan(11),scan(12)]];
    });
    const K='#000000',R='#FF0000',G='#00FF00';
    assert.deepEqual(result,[[],[R,G],[K,R,K,G,K],[K,G,R,R,K],[R,R,K,K,G],[R,G,K,G,R]]);
  });
});

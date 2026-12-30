// The built-ins only set public darkroom parameters. A saved recipe is always
// self-contained, even if the built-in styles change in a later release.
(() => {
  'use strict';

  const hsl = changes => ['red','orange','yellow','green','cyan','blue','purple','magenta'].map(name=>{
    const [h,s,l]=changes[name] || [0,0,0];
    return {h,s,l};
  });
  const themes = [
    ['夏日晴空',{lut:'cyan',mix:72, exposure:2, glow:33,radius:32,threshold:70,shadows:48}],
    ['樱花物语',{lut:'sakura',mix:79,temperature:7,soft:38,haze:23,protect:82}],
    ['星海幻想',{lut:'night',mix:81,temperature:-10,stars:69,rays:6,angle:20,bright:81,glow:26}],
    ['花火夜祭',{lut:'film',mix:72,temperature:10,glow:68,radius:48,threshold:63,stars:52,angle:35,rays:4}]
  ];
  const portraits = [
    ['清透原生',{
      exposure:1,contrast:7,highlights:-21,shadowLift:19,whites:6,blacks:-5,vibrance:14,
      skinSaturation:-6,skinLight:12,skinProtect:68,hsl:hsl({yellow:[0,-9,3],green:[-4,-8,3]})
    },'日常近景 · 提亮肤色，保留发丝和面部层次'],
    ['奶油窗光',{
      exposure:3,temperature:9,tint:3,contrast:-15,highlights:-29,shadowLift:22,blacks:12,
      saturation:-13,skinLight:13,skinSaturation:-9,skinProtect:57,soft:32,haze:14,protect:89,
      curve:[5,29,54,78,97],lightHue:40,lightSat:15
    },'室内窗边 · 柔化反差，给亮部一点奶油色'],
    ['蜜桃柔粉',{
      exposure:2,temperature:3,tint:10,lut:'sakura',mix:67,skinHue:-22,skinLight:11,skinProtect:42,
      highlights:-14,soft:23,protect:87,shadeHue:288,shadeSat:13,midHue:344,midSat:16,
      hsl:hsl({red:[-6,6,7],green:[12,-31,6],yellow:[-14,-24,3]})
    },'花丛与浅色服装 · 樱粉中间调配淡紫阴影'],
    ['晴空日系',{
      exposure:3,temperature:-13,contrast:-8,highlights:-18,whites:10,blacks:7,lut:'cyan',mix:47,
      skinProtect:75,skinLight:10,vibrance:12,shadeHue:192,shadeSat:21,
      hsl:hsl({green:[14,-20,13],cyan:[-11,12,9],blue:[-26,9,16]})
    },'海边与校园 · 蓝色偏青，柔和逆光下的阴影'],
    ['落日暖金',{
      exposure:1,temperature:22,tint:4,lut:'film',mix:64,glow:32,threshold:67,radius:48,
      highlights:-26,shadowLift:12,skinProtect:63,skinSaturation:-10,lightHue:39,lightSat:34,
      midHue:28,midSat:13,gradeBalance:14,hsl:hsl({yellow:[-18,6,6],green:[-30,-28,0]})
    },'黄昏逆光 · 叠加暖金高光与轻微黑柔'],
    ['青橙电影',{
      contrast:23,highlights:-16,shadowLift:9,blacks:-11,curve:[3,21,50,79,99],lut:'cyan',mix:49,
      saturation:-11,vibrance:14,skinProtect:67,skinLight:7,shadeHue:194,shadeSat:49,
      midHue:204,midSat:12,lightHue:32,lightSat:36,gradeBalance:-12,
      hsl:hsl({green:[20,-43,0],blue:[-19,-8,-9]})
    },'街头与建筑 · 青色暗部衬托暖色人物'],
    ['霓虹夜色',{
      temperature:-9,tint:6,contrast:17,highlights:-24,blacks:-12,lut:'night',mix:76,
      vibrance:18,skinLight:12,skinProtect:76,glow:30,threshold:76,shadows:82,
      shadeHue:238,shadeSat:42,midHue:286,midSat:16,lightHue:334,lightSat:24,
      blueCurve:[4,32,54,77,100],hsl:hsl({cyan:[11,12,5],purple:[8,12,0]})
    },'舞台与夜景 · 蓝紫阴影配玫红灯光'],
    ['银盐黑白',{
      saturation:-100,contrast:22,highlights:-12,shadowLift:12,blacks:-8,skinLight:15,
      curve:[4,18,51,82,98]
    },'侧光肖像 · 压深暗部，突出眼神与轮廓']
  ];
  const recipes = [...themes,...portraits];
  const fixed = new Set(['lut','radius','threshold','shadows','protect','shadeHue','midHue','lightHue','gradeBalance','skinProtect']);

  function settings(defaults, index, amount=100) {
    const patch = recipes[index][1];
    if (amount===100) return {...defaults,...patch};
    if (amount===0) return {...defaults};
    const result={...defaults};
    const blend = (from,to) => Math.round(from+(to-from)*amount/100);
    for (const [key,value] of Object.entries(patch)) {
      if (fixed.has(key)) result[key]=value;
      else if (key==='hsl') result.hsl=value.map(b=>({h:blend(0,b.h),s:blend(0,b.s),l:blend(0,b.l)}));
      else if (Array.isArray(value)) result[key]=value.map((v,i)=>blend(defaults[key][i],v));
      else result[key]=blend(key==='mix' ? 0 : defaults[key],value);
    }
    return result;
  }

  globalThis.GYPresets = {recipes, settings, portraitStart:themes.length};
})();

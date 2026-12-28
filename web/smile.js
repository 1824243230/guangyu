// Mouths and reflected cheek light in the same 972 × 724 local frame as the head.
(() => {
  'use strict';

  // From the left corner, a cubic runs to the right corner along the upper lip.
  // A second pair of controls opens the lower lip. Both contours meet when closed.
  const poses = {
    summer: {
      rest: [337,328, 341,332, 376,320, 382,312],
      focus:[341,327, 349,327, 370,317, 379,316],
      smile:[335,324, 344,330, 379,317, 386,308, 352,346, 380,329],
      skin: ['#f3d1c2','#f2d0c0','#f4cfc0'], ink:'#692f25',
      cheek:[387,259,38,19,-.35], near:[310,292,14,10], tint:'#ff7778'
    },
    sakura: {
      rest: [362,334, 368,338, 405,322, 408,314],
      focus:[365,333, 374,330, 395,320, 404,319],
      smile:[359,330, 370,336, 405,320, 413,308, 380,354, 405,331],
      skin: ['#fccfc3','#fed0c2','#fed0c2'], ink:'#7c322e',
      cheek:[407,261,40,19,-.35], near:[318,307,16,10], tint:'#ff667c'
    },
    galaxy: {
      rest: [286,241, 293,238, 323,247, 331,246, 289,256, 314,251],
      focus:[288,244, 296,245, 316,250, 329,247],
      smile:[286,242, 296,241, 322,248, 337,239, 294,266, 323,257],
      skin: ['#fbe1e0','#eabcc0','#e5bbbf'], ink:'#582032',
      cheek:[367,209,36,17,-.04], tint:'#ff6e95', teeth:'#eaddea', profile:true
    },
    festival: {
      rest: [347,265, 353,260, 379,274, 388,274, 351,290, 365,287],
      focus:[348,269, 357,269, 376,277, 386,274],
      smile:[347,266, 354,261, 379,274, 394,265, 348,296, 380,292],
      skin: ['#ffd1b5','#f4b3a5','#ebb0a4'], ink:'#672023',
      cheek:[440,237,41,19,.04], tint:'#ff6a77', teeth:'#fff1e9', profile:true, depth:25
    },
    snow: {
      rest: [360,321, 369,314, 397,306, 409,303, 385,344, 403,324],
      focus:[363,322, 371,322, 395,311, 406,308],
      smile:[357,318, 367,319, 402,307, 413,297, 381,350, 407,324],
      skin: ['#f1d0c6','#f2cfc6','#f2cfc6'], ink:'#763732',
      cheek:[401,251,43,18,-.3], near:[318,289,14,11], tint:'#ff7789', depth:29
    },
    maple: {
      rest: [259,234, 267,236, 293,241, 302,237],
      focus:[260,235, 268,234, 289,239, 299,238],
      smile:[258,233, 269,236, 293,241, 308,230, 270,252, 295,251],
      skin: ['#f8cda9','#fcccb1','#f9cbb2'], ink:'#80391c',
      cheek:[340,199,36,17,-.08], tint:'#ff7854', profile:true
    },
    neon: {
      rest: [257,280, 262,286, 293,276, 303,276],
      focus:[259,281, 267,282, 285,279, 300,279],
      smile:[255,278, 265,285, 295,276, 309,268, 270,299, 297,286],
      skin: ['#dfbdc6','#d9b6b8','#dbb4b6'], ink:'#592637',
      cheek:[326,224,36,17,-.1], tint:'#ff649e', teeth:'#efdeee'
    },
    film: {
      rest: [333,302, 340,305, 371,294, 375,289],
      focus:[336,302, 342,301, 364,294, 372,293],
      smile:[331,299, 341,305, 371,293, 380,285, 347,316, 372,303],
      skin: ['#f1c19e','#f0bf9d','#efbf9d'], ink:'#72321d',
      cheek:[380,245,36,17,-.26], near:[302,269,13,9], tint:'#fc7659'
    }
  };

  function light(ctx,x,y,w,h,tilt,color,alpha) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(tilt);
    ctx.scale(w,h);
    const glow = ctx.createRadialGradient(0,0,0,0,0,1);
    glow.addColorStop(0,color);
    glow.addColorStop(1,color+'00');
    ctx.fillStyle = glow;
    ctx.globalAlpha *= alpha;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }

  // Feather the replacement skin just around the printed lips. In profile the
  // bright edge follows the bridge of the nose and stops short of the silhouette.
  function clearLips(ctx,art) {
    const [x,y,,,,,u,v] = art.rest;
    const angle = Math.atan2(v-y,u-x);
    const length = Math.hypot(u-x,v-y);
    const height = art.depth || (art.rest.length === 8 ? 11 : 23);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    const skin = ctx.createLinearGradient(-4,0,length+4,0);
    skin.addColorStop(0,art.skin[0]);
    skin.addColorStop(.21,art.skin[1]);
    skin.addColorStop(1,art.skin[2]);
    ctx.fillStyle = skin;
    const opacity = ctx.globalAlpha;
    for (let i=3; i>=0; i--) {
      const a = -2-i, b = length+3+i, top = -5-i, base = height+i;
      ctx.globalAlpha = opacity * [1,.66,.36,.15][i];
      ctx.beginPath();
      ctx.moveTo(3,top);
      ctx.lineTo(b-6,top);
      ctx.quadraticCurveTo(b,top,b,0);
      ctx.quadraticCurveTo(b,base,b-14,base);
      ctx.lineTo(14,base);
      ctx.quadraticCurveTo(a+(art.profile?1:0),base,a,0);
      ctx.quadraticCurveTo(a,top,3,top);
      ctx.fill();
    }
    ctx.restore();
  }

  function cheeks(ctx,art,smile) {
    const [x,y,w,h,angle] = art.cheek;
    const raise = smile*3.7;
    light(ctx,x,y-raise,w,h,angle,art.tint,.28*smile);
    if (art.near) light(ctx,...art.near,angle,art.tint,.19*smile);
    light(ctx,x+6,y-raise-4,13,3,angle,'#fff0df',.35*smile);
    ctx.save();
    ctx.strokeStyle = art.tint;
    ctx.globalAlpha *= .31*smile;
    ctx.lineWidth = 1;
    for (let i=-2; i<=2; i++) {
      const dx = x+5*i, dy = y-raise+5+angle*5*i;
      ctx.beginPath();
      ctx.moveTo(dx,dy-3);
      ctx.lineTo(dx-2,dy+2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function lips(ctx,art,m) {
    const [x,y,a,b,c,d,u,v,p,q,r,s] = m;
    const gap = Math.max(0,(q+s-b-d)*.375);
    const angle = Math.atan2(v-y,u-x);
    const midX = (x+u+3*(p+r))/8;
    const midY = (y+v+3*(q+s))/8;
    light(ctx,midX,midY+2,19,6,angle,'#ef6363',.28);
    light(ctx,midX-5,midY+4,4,1.9,angle,'#fff9e3',.98);
    if (gap>.65) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.bezierCurveTo(a,b,c,d,u,v);
      ctx.bezierCurveTo(r,s,p,q,x,y);
      ctx.fillStyle = art.ink;
      ctx.fill();
      ctx.clip();
      const t = Math.min(1,gap/10);
      light(ctx,midX+2,midY,33,gap*1.6,angle,'#ffa3a3',.92);
      ctx.fillStyle = '#efa09a';
      ctx.globalAlpha *= .92*t;
      ctx.beginPath();
      ctx.ellipse(midX+2,midY+1,(u-x)*.39,gap*.74,angle,0,Math.PI*2);
      ctx.fill();
      // A thin crescent of tooth light lies just under the upper lip.
      ctx.globalAlpha *= .95;
      ctx.lineWidth = Math.min(4.7,gap*.78);
      ctx.strokeStyle = art.teeth || '#fff7ef';
      ctx.beginPath();
      ctx.moveTo(x+6,y+1);
      ctx.bezierCurveTo(a+4,b+1,c-4,d+1,u-5,v+1);
      ctx.stroke();
      ctx.restore();
    }
    const ink = ctx.createLinearGradient(x,y,u,v);
    ink.addColorStop(0,art.ink);
    ink.addColorStop(.32,art.ink+'60');
    ink.addColorStop(.76,art.ink+'8a');
    ink.addColorStop(1,art.ink);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.bezierCurveTo(a,b,c,d,u,v);
    ctx.stroke();
    if (gap>.65) {
      ctx.save();
      ctx.globalAlpha *= Math.min(.77,gap*.1);
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.bezierCurveTo(p,q,r,s,u,v);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = art.ink;
    ctx.beginPath();
    ctx.ellipse(u,v,1.65,1.07,angle-.35,0,Math.PI*2);
    ctx.fill();
  }

  window.drawSmile = (ctx,scene,focus,smile,delight=0) => {
    const art = poses[scene];
    if (!art || focus+smile<=0) return;
    // The corners lift before the lips part and stay lifted as they close.
    // Several covers already have an open mouth at rest. On those, preserve
    // the aperture when returning to the painting.
    const laugh = delight*smile;
    const open = art.rest.length>8;
    const m = [];
    for (let i=0; i<12; i++) {
      const j = i>=8 ? i-6 : i;
      const from = art.rest[i] ?? art.rest[j];
      const to = from+(art.focus[j]-from)*focus;
      let target = art.smile[i];
      if (!open && i>=8) {
        const lip = art.smile[j];
        target = lip+(target-lip)*(.32+.68*delight);
      }
      m[i] = to+(target-to)*smile;
    }
    m[1] -= 1.3*laugh;
    m[7] -= 2.8*laugh;
    m[9] += (open ? 4 : 8)*laugh;
    m[11] += (open ? 3 : 6)*laugh;
    ctx.save();
    ctx.globalAlpha *= Math.min(1,(focus+smile)*7);
    ctx.lineCap = 'round';
    clearLips(ctx,art);
    cheeks(ctx,art,smile+.24*laugh+.2*focus);
    lips(ctx,art,m);
    ctx.restore();
  };
})();

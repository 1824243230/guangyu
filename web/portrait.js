// The portrait is registered to the original 2172 × 724 cover. Eye and camera
// paths use a local origin 1200 units from its left edge, shared with breeze.js.
(() => {
  'use strict';
  const tau = Math.PI * 2;
  const clamp = v => Math.min(1, Math.max(0, v));
  const mix = (a,b,p) => a + (b-a)*p;
  const ease = n => n*n*(3-2*n);

  // Each lid has its own ink boundary, two cubic lash poses and an iris reflection.
  // The narrow eye in profile ends just inside the rim light on the bridge of the nose.
  function eye(mask, open, shut, x, y) {
    return {mask:new Path2D(mask),open,shut,x,y};
  }
  const paintings = {
    summer: {
      finder:[263,425,-6],
      gaze:['M278 263Q280 231 307 250L314 262Q290 286 278 263','M368 220C376 194 406 194 422 208Q422 225 387 230Q370 233 368 220Z'],
      iris:[[301,258,10,16,-.53],[402,214,16,18,-.35]],
      face:[1560,244], lens:[185,475,19,21,.06], light:'#87e4ff', reflection:'#ffefc1',
      skin:['#efbca9','#f6d1c0','#f3cbbd'], ink:'#3a2938',
      eyes:[
        eye('M268 259Q268 230 294 238Q316 243 316 266Q288 290 273 271Z',
          [271,267,271,236,303,236,313,258], [269,264,279,275,297,274,313,261], 295,252),
        eye('M354 220C356 188 396 180 416 193L435 198L434 213Q417 232 383 234Q360 236 354 220',
          [360,220,375,189,403,190,430,207], [363,220,380,229,409,227,431,207], 392,208)
      ]
    },
    sakura: {
      finder:[282,425,-6],
      gaze:['M284 272Q289 250 309 260Q318 262 328 272L310 286Q294 288 284 272Z','M376 222C388 198 405 195 430 206Q428 225 394 235Q376 237 376 222Z'],
      iris:[[314,271,11,17,-.75],[410,215,18,19,-.36]],
      face:[1575,245], lens:[202,476,19,21,.09], light:'#ffbaca', reflection:'#fff1c7',
      skin:['#ecac9f','#ffd1c5','#ffc9bf'], ink:'#4e2b39',
      eyes:[
        eye('M274 274Q277 246 305 253Q329 257 330 275Q305 305 279 284Z',
          [277,281,280,253,309,247,328,272], [277,279,289,290,311,287,328,273], 305,265),
        eye('M361 227C366 188 422 186 432 194L447 203Q442 231 393 238Q377 242 361 227',
          [370,229,379,196,416,194,444,205], [370,228,392,235,420,229,444,207], 400,212)
      ]
    },
    galaxy: {
      finder:[267,493,-4],
      gaze:['M292 192L295 174Q301 165 306 178Q303 191 292 192','M358 181C360 163 370 149 390 164L402 175Q392 185 358 182Z'],
      iris:[[301,183,5,11,.41],[373,171,10,16,.6]],
      face:[1550,207], lens:[191,543,18,20,.12], light:'#8ce9ff', reflection:'#d9adff',
      skin:['#d098a4','#e7bec3','#e6b9bd'], ink:'#241b34',
      eyes:[
        eye('M290 193L289 164Q298 152 307 170Q314 189 290 193',
          [289,176,294,164,303,164,308,175], [288,182,292,188,299,188,307,182], 300,178),
        eye('M353 172C351 134 385 136 402 160L414 178Q397 188 357 185Z',
          [355,166,370,141,392,158,409,177], [355,174,372,183,393,187,411,177], 369,164)
      ]
    },
    festival: {
      finder:[285,446,-13],
      gaze:['M360 213Q366 186 376 196Q373 210 360 213','M431 208Q438 170 462 190L475 203Q460 212 431 209Z'],
      iris:[[370,201,5,12,.47],[446,196,10,17,.62]],
      face:[1612,234], lens:[202,486,19,22,.25], light:'#ffa875', reflection:'#ffd8ff',
      skin:['#d68a7e','#efafa3','#f2ab9c'], ink:'#3a1929',
      eyes:[
        eye('M357 214L358 185Q366 174 376 187Q386 205 357 214',
          [355,197,360,183,370,180,378,193], [354,199,361,207,368,209,378,201], 369,197),
        eye('M422 191C423 155 460 157 478 184L491 206Q472 217 427 213Z',
          [425,186,442,164,466,178,488,204], [427,201,444,211,467,215,489,201], 443,188)
      ]
    },
    snow: {
      finder:[300,448,-6],
      gaze:['M290 260Q300 238 321 253L327 263Q307 286 290 260Z','M380 215Q396 184 434 198Q427 220 392 225Q380 227 380 215Z'],
      iris:[[314,259,11,16,-.63],[411,208,16,18,-.4]],
      face:[1572,243], lens:[226,494,19,21,.1], light:'#b6edff', reflection:'#eeeaff',
      skin:['#e7b6ab','#f5d1c5','#f3cfc4'], ink:'#382737',
      eyes:[
        eye('M280 258Q285 229 317 242Q331 253 328 268Q299 292 282 268Z',
          [282,267,283,239,312,235,326,259], [281,263,292,276,311,274,326,262], 307,254),
        eye('M368 220C369 187 409 178 425 183L447 193Q437 227 396 230Q378 233 368 220',
          [373,217,384,190,419,183,443,196], [374,218,392,228,422,222,444,198], 402,204)
      ]
    },
    maple: {
      finder:[242,436,-8],
      gaze:['M260 180Q263 152 277 164Q275 178 260 180','M335 175Q344 138 369 158L380 170Q368 177 335 175Z'],
      iris:[[271,168,5,12,.45],[348,164,11,16,.61]],
      face:[1514,203], lens:[162,475,18,21,.15], light:'#ffc866', reflection:'#ffe1be',
      skin:['#edac85','#ffceb0','#fbc7ac'], ink:'#4a281d',
      eyes:[
        eye('M260 182L259 152Q270 140 279 161Q282 177 260 182',
          [258,166,263,150,272,149,279,160], [257,169,264,177,270,176,279,169], 269,164),
        eye('M327 162C325 133 354 127 378 152L391 173Q369 185 332 180Z',
          [329,154,345,134,371,155,388,171], [331,168,347,177,370,181,388,170], 345,158)
      ]
    },
    neon: {
      finder:[200,472,-3],
      gaze:['M248 220L244 208Q252 190 261 202Q262 215 248 220','M321 203Q313 164 342 175L362 186Q344 205 321 203Z'],
      iris:[[255,209,6,12,.21],[333,189,11,17,.48]],
      face:[1506,231], lens:[116,517,17,21,.04], light:'#57eaff', reflection:'#ff89df',
      skin:['#ae808e','#dbb4b7','#dbb2b5'], ink:'#201d38',
      eyes:[
        eye('M246 224L240 197Q250 184 262 200Q269 214 246 224',
          [239,204,244,193,253,189,262,204], [238,210,248,216,257,216,263,207], 254,205),
        eye('M305 188C309 157 333 157 360 170L379 190Q359 207 318 209Z',
          [308,183,324,160,351,176,376,189], [312,194,330,206,357,202,376,189], 328,183)
      ]
    },
    film: {
      finder:[261,434,-4],
      gaze:['M270 248Q277 229 294 234L307 244Q281 268 270 248Z','M357 208C370 181 395 184 405 196Q401 216 372 219Q357 220 357 208Z'],
      iris:[[294,244,11,14,-.65],[386,207,16,17,-.38]],
      face:[1543,230], lens:[190,489,19,21,.07], light:'#ffdc8c', reflection:'#fff6cc',
      skin:['#db9c70','#efbd98','#f5c39f'], ink:'#38231f',
      eyes:[
        eye('M261 247Q266 218 298 229Q309 235 308 251Q279 275 264 254Z',
          [263,251,265,228,289,219,307,244], [262,248,273,260,293,257,307,246], 289,239),
        eye('M345 211C349 176 388 175 407 185L417 194Q413 218 366 223Z',
          [350,209,364,182,393,182,415,195], [352,208,371,218,398,215,415,196], 379,201)
      ]
    }
  };

  // Fast downstroke, a short hold, then a slower release. The second blink in
  // the pair is shallower. Paused time is excluded by the shared cover clock.
  function blink(t, low) {
    const phase = t % 19.4;
    const span = low ? 1.25 : 1;
    for (const start of [1.34,5.92,9.1,9.56,15.2]) {
      const dt = (phase - start) / span;
      if (dt < 0 || dt > .295) continue;
      const progress = ease(clamp(Math.min(dt/.1, (.295-dt)/.135)));
      return start === 9.56 ? progress*.87 : progress;
    }
    return 0;
  }

  function lid(ctx,art,eye,p,left,pressure,joy) {
    const {open,shut,mask} = eye;
    // A happy blink is lifted by the cheeks. The relaxed blink and the eye
    // closed against the finder follow the lower lid of the original portrait.
    const width = open[6]-open[0];
    const lift = joy*Math.min(24,width*.42);
    const [x,y,ax,ay,bx,by,u,v] = open.map((a,i) => {
      const rise = i===3 || i===5 ? lift+pressure*4.5 : 0;
      return mix(a,shut[i]-rise,p);
    });
    const depth = Math.min(5, (u-x)*.105)+pressure*.83;
    ctx.save();
    ctx.globalAlpha = clamp(p*5);
    ctx.save();
    ctx.clip(mask);
    // An opaque lid travels down over the iris. Bring the lower edge up to
    // meet it only in the last part of the blink.
    const skin = ctx.createLinearGradient(0,eye.y-19,0,eye.y+20);
    skin.addColorStop(0,art.skin[0]);
    skin.addColorStop(.44,art.skin[1]);
    skin.addColorStop(1,art.skin[2]);
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.moveTo(x-12,eye.y-50);
    ctx.lineTo(x-12,y);
    ctx.lineTo(x,y);
    ctx.bezierCurveTo(ax,ay,bx,by,u,v);
    ctx.lineTo(u+12,v);
    ctx.lineTo(u+12,eye.y-50);
    ctx.fill();
    if (!left) {
      // A thin fold follows the lid a few millimetres below the brow.
      const [x0,y0,x1,y1,x2,y2,x3,y3] = open;
      ctx.save();
      ctx.globalAlpha *= .32;
      ctx.fillStyle = art.ink;
      ctx.beginPath();
      ctx.moveTo(x0+2,y0-4+p*3);
      ctx.bezierCurveTo(x1,y1-4+p*6,x2,y2-4+p*6,x3-4,y3-3);
      ctx.bezierCurveTo(x2,y2-6+p*6,x1,y1-6+p*6,x0+2,y0-4+p*3);
      ctx.fill();
      ctx.restore();
    }
    if (p > .48) {
      const rise = (1-p)*(38+lift)-1;
      ctx.beginPath();
      ctx.moveTo(x-12,eye.y+50);
      ctx.lineTo(x-12,y+rise);
      ctx.lineTo(x,y+rise);
      ctx.bezierCurveTo(ax,ay+rise,bx,by+rise,u,v+rise);
      ctx.lineTo(u+12,v+rise);
      ctx.lineTo(u+12,eye.y+50);
      ctx.fill();
    }
    if (!left && p>.4) {
      // Diffuse colour below the fold and a fine shadow just under the lashes.
      ctx.globalAlpha *= (p-.4)*.64;
      ctx.strokeStyle = '#b65152';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(x,y+1);
      ctx.bezierCurveTo(ax,ay+2,bx,by+2,u,v);
      ctx.stroke();
    }
    ctx.restore();

    // Taper both ends of the ink stroke. Put the two fine lashes towards the temple.
    ctx.fillStyle = art.ink;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.bezierCurveTo(ax,ay-depth*.55,bx,by-depth*.55,u,v);
    ctx.bezierCurveTo(bx,by+depth*.64,ax,ay+depth*.64,x,y);
    ctx.fill();
    const dir = left ? -1 : 1;
    const controlX = left ? ax : bx, controlY = left ? ay : by;
    const tipX = left ? x : u, tipY = left ? y : v;
    for (const f of [.32,.64]) {
      const qx = mix(tipX,controlX,f), qy = mix(tipY,controlY,f);
      const reach = depth*(2-f);
      ctx.beginPath();
      ctx.moveTo(qx-2*dir,qy);
      ctx.quadraticCurveTo(qx,qy+4, qx+dir*reach,qy+4*p-1);
      ctx.quadraticCurveTo(qx+2*dir,qy+1,qx,qy-1);
      ctx.fill();
    }
    ctx.restore();
  }

  function bloom(ctx,x,y,r,color,alpha) {
    const g = ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'white');
    g.addColorStop(.24,color);
    g.addColorStop(1,color+'00');
    ctx.fillStyle = g;
    ctx.globalAlpha = alpha;
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }

  // A four-point catchlight, with tapered concave edges like the title stars.
  const glint = new Path2D('M0 -1C.065 -.17 .09 -.07 .82 0C.09 .07 .065 .17 0 1C-.065 .17 -.09 .07 -.82 0C-.09 -.07 -.065 -.17 0 -1');
  function flash(ctx,x,y,r,angle,color,alpha) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.scale(r,r);
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.fill(glint);
    ctx.restore();
  }

  function shutterLight(age) {
    return age < 1.3 ? Math.sin(Math.PI*Math.sqrt(age/1.3))**3 : 0;
  }
  function glass(ctx,art,t,age,low) {
    const [x,y,rx,ry,tilt] = art.lens;
    const cycle = (t+.6)%5.8;
    const glimmer = Math.max(0,Math.sin(cycle*2.45))**4 * (cycle<1.3 ? 1 : 0);
    const shot = shutterLight(age);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(tilt);
    ctx.save();
    ctx.scale(rx,ry);
    // Keep the moving reflection inside the glass, leaving the engraved ring clear.
    ctx.beginPath();
    ctx.arc(0,0,1,0,tau);
    ctx.clip();
    ctx.rotate(-.55);
    const sweep = age < 1 ? age : Math.min(1,cycle/1.3);
    const a = mix(-1.85,1.85,sweep);
    const filter = ctx.createLinearGradient(a-.7,0,a+.7,0);
    filter.addColorStop(0,art.light+'00');
    filter.addColorStop(.32,art.light+'8a');
    filter.addColorStop(.42,'#ffffffbd');
    filter.addColorStop(.6,art.reflection+'55');
    filter.addColorStop(1,art.light+'00');
    ctx.globalAlpha = .69+shot*.31;
    ctx.fillStyle = filter;
    ctx.fillRect(-1.5,-1.5,3,3);
    if (!low) {
      bloom(ctx,.45*Math.sin(.82*t),.54,.66,art.light,.53);
      bloom(ctx,-.37,-.37,.55,art.reflection,.52);
    }
    ctx.restore();
    const intensity = Math.max(.68*glimmer,shot);
    if (intensity > .01) {
      bloom(ctx,-7,-9,35+67*shot,art.light,.62*intensity);
      if (shot > .05 && !low) {
        ctx.save();
        ctx.translate(-7,-9);
        ctx.rotate(-tilt-.09);
        ctx.scale(1,.062);
        bloom(ctx,0,0,156*shot,art.light,.86*shot);
        ctx.restore();
        flash(ctx,-7,-9,33*shot,age*.52+.53,art.reflection,.62*shot);
      }
      flash(ctx,-7,-9,11+15*intensity+26*shot,shot ? age*.52-.25 : t*.3,'#fffcf4',intensity);
    }
    if (age < 1.6) {
      const p = age/1.6, fade = Math.sin(Math.PI*p)**.75;
      const radius = 30+122*(1-(1-p)**2);
      // Two incomplete arcs turn into scattered points rather than a screen flash.
      ctx.lineWidth = 2.7-1.7*p;
      ctx.globalAlpha = fade*(1-p);
      for (let i=0;i<2;i++) {
        const start = i*Math.PI + p*2;
        ctx.strokeStyle = i ? art.light : '#fffbec';
        ctx.beginPath();
        ctx.arc(0,0,radius,start,start+Math.PI*.82*(1-p));
        ctx.stroke();
      }
      for (let i=0; i<(low ? 6 : 12); i++) {
        const angle = i*2.4 + p*.44;
        const d = radius*(.68 + (i%4)*.18);
        const dx = Math.cos(angle)*d + 49*p, dy = Math.sin(angle)*d-68*p*p;
        const color = i%2 ? art.reflection : art.light;
        const r = (7+5*Math.cos(i+age*7))*fade;
        if (!low) bloom(ctx,dx,dy,r*2.8,color,.64*fade);
        flash(ctx,dx,dy,r*1.45,p+i,i%3 ? '#fffefa' : color,fade);
      }
    }
    ctx.restore();
  }

  // The painted iris is partly hidden by the lids. Complete the small rim
  // revealed by a glance and keep the sclera anchored to the eye socket.
  function glance(ctx,face,aperture,[x,y,w,h,angle],dx,dy,shadow) {
    ctx.save();
    ctx.clip(aperture);
    ctx.globalAlpha *= clamp(Math.hypot(dx,dy));
    const white = ctx.createLinearGradient(x,y-h,x,y+h);
    white.addColorStop(0,shadow);
    white.addColorStop(.65,angle>0 ? '#d7d6eb' : '#eee5e7');
    white.addColorStop(1,angle>0 ? '#e9e5f0' : '#f5e9e7');
    ctx.fillStyle = white;
    // Limit the fill to the previous iris so that the corners retain the
    // scene's reflected light, including the warm rim on the far eye.
    ctx.beginPath();
    ctx.ellipse(x,y,w+2.5,h+3,angle,0,tau);
    ctx.fill();
    ctx.translate(dx,dy);
    ctx.beginPath();
    ctx.ellipse(x,y,w,h+1,angle,0,tau);
    const rim = ctx.createLinearGradient(x,y-h,x,y+h);
    rim.addColorStop(0,'#252443');
    rim.addColorStop(.6,'#446997');
    rim.addColorStop(1,'#a4e4fd');
    ctx.fillStyle = rim;
    ctx.fill();
    ctx.strokeStyle = '#23345c';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.clip();
    ctx.clip(aperture);
    ctx.drawImage(face.img,face.x,face.y);
    ctx.restore();
  }

  for (const [scene,art] of Object.entries(paintings)) {
    const apertures = art.gaze.map(d=>new Path2D(d));
    // Keep the far eye open behind the finder. A blink already in progress
    // finishes naturally before the near eye narrows to compose the shot.
    art.expression = (ctx,t,low,pose,face) => {
      ctx.save();
      if (pose) ctx.transform(...pose.head);
      const {focus=0,squint=0,smile=0,attention=0,press=0,
        lookX=0,lookY=0,blink:release=0,wink=0,delight=0} = pose || {};
      if (focus || smile) window.drawSmile(ctx,scene,focus,smile,delight);
      const idle = blink(t,low)*(1-attention);
      const joy = clamp(smile+.24*delight);
      for (let i=0;i<2;i++) {
        const eye = art.eyes[i];
        const closure = Math.max(idle,release,i ? Math.max(squint,wink) : 0,
          .13*smile+.085*delight,.12*focus);
        const scale = Math.min(1,art.iris[i][2]/15);
        const dx = Math.max(-6,Math.min(6,lookX))*scale;
        const dy = Math.max(-4,Math.min(4,lookY))*scale*.8;
        if (face && (dx || dy) && closure < .99) {
          glance(ctx,face,apertures[i],art.iris[i],dx,dy,art.ink);
        }
        // Iris light travels with the gaze and disappears under the moving
        // eyelid. Fading it avoids a visible switch at the start of a blink.
        if (closure < .55) {
          ctx.save();
          const visible = 1-ease(closure/.55);
          const pulse = .5+.5*Math.sin(t*2.8+i*.57);
          const x = eye.x+dx+1.2*Math.sin(t*1.7);
          const y = eye.y+dy+scale*joy*4;
          if (!low) bloom(ctx,x,y,i ? 9 : 6,art.light,visible*(.18+.45*pulse+.23*delight));
          flash(ctx,x,y,(i ? 3.5 : 2.5)*(1+pulse+.65*delight),.34*t,'#ffffff',visible*(.56+.44*pulse));
          ctx.restore();
        }
        if (closure > 0) lid(ctx,art,eye,closure,i===0,i ? press : 0,joy);
      }
      if (pose && pose.exposure < 1.3) {
        const eye = art.eyes[1];
        bloom(ctx,eye.x-15,eye.y+35,70,art.reflection,.22*shutterLight(pose.exposure));
      }
      ctx.restore();
    };
    art.draw = (ctx,t,age,low,pose) => {
      ctx.save();
      ctx.translate(1200,0);
      if (!pose) art.expression(ctx,t,low);
      if (pose) ctx.transform(...pose.hands);
      glass(ctx,art,t,pose ? pose.exposure : age,low);
      ctx.restore();
    };
  }
  window.heroPortrait = paintings;
})();

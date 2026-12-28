// Two articulated arms. Solve for the elbows in 3D and project onto the cover.
// Stage coordinates are the same as those of the face and camera. The depth
// coordinate is positive towards the viewer, with each shoulder as its origin.
(() => {
  'use strict';
  const rad = Math.PI / 180;
  const shoulders = {
    summer:   [[303,511],[452,506]], sakura:   [[300,514],[508,520]],
    galaxy:   [[267,496],[486,509]], festival: [[310,521],[487,526]],
    snow:     [[282,495],[525,511]], maple:    [[236,475],[427,496]],
    neon:     [[254,505],[458,516]], film:     [[287,490],[478,481]]
  };
  window.armPose = (scene,coat,hands,ready,lean,point,farTuck,nearTuck,swing) => {
    const k = Math.hypot(coat[0],coat[1]);
    const roll = Math.atan2(hands[1],hands[0]);
    const turn = Math.atan2(coat[1],coat[0]);
    const size = scene==='maple'||scene==='neon' ? .95 : 1;
    const front = ['summer','sakura','snow','film'].includes(scene);
    return cameraWrists[scene].anchors.map(([x,y,r,angle],near)=>{
      const [u,v] = shoulders[scene][near];
      const tuck = near ? nearTuck : farTuck;
      const shift = (near?10:14)*lean, lift = (near?16:15)*tuck+4*ready;
      const shoulder = point(coat,u-shift,v-lift);
      const wrist = point(hands,x,y);
      // Both arms have the same bone lengths. The silhouette and the depth
      // of the joints provide the difference between the near and far side.
      const upper = 384*size;
      const lower = 322*size;
      const dx = (wrist[0]-shoulder[0])/k, dy = (wrist[1]-shoulder[1])/k;
      // As the camera comes forward, both wrists gain depth together.
      const reach = .72*ready+.28*tuck;
      const dz = near ? 240+(front?99:10)*reach+16*swing : 280+(front?144:68)*reach+28*swing;
      // The two spheres centred at the shoulder and wrist intersect in a
      // circle. Project the preferred bend direction into its plane, so the
      // elbows can tuck towards the ribs without a flip at the top of the arc.
      const d2 = dx*dx+dy*dy+dz*dz;
      const m = (upper*upper-lower*lower+d2)/(2*d2);
      const radius = Math.sqrt(Math.max(0,upper*upper-m*m*d2));
      // The grip arm opens as the camera clears the chest. The supporting
      // elbow settles later, under the lens, as the wrists level the camera.
      // Leave room for the thick winter coat under the raised forearm.
      const farBend = scene==='snow' ? -.65-.09*tuck : -.59+(front ? .27 : .29)*tuck;
      const px = near ? -.39+.22*tuck : farBend;
      const pz = near ? .09 : -.1-.25*tuck;
      const dot = (px*dx+dy+pz*dz)/d2;
      const ax=px-dot*dx, ay=1-dot*dy, az=pz-dot*dz;
      const length = radius/Math.hypot(ax,ay,az);
      const elbow = [shoulder[0]+(m*dx+length*ax)*k,shoulder[1]+(m*dy+length*ay)*k,
        (m*dz+length*az)*k];
      wrist.push(dz*k);
      shoulder.push(0);
      return {shoulder,elbow,wrist,near,k,turn,shift,lift,r:r*Math.hypot(hands[0],hands[1])/k,
        angle:angle*rad-roll,ready};
    });
  };

  // Skin in reflected light, base tone, halftone, cast shadow and contour.
  const skin = {
    summer:['#ffffed','#fff0e1','#f3cfbc','#d99986','#9d6257'],
    sakura:['#ffffe8','#ffe5d9','#ffcbbe','#dc8b86','#a44c56'],
    galaxy:['#fff5f9','#f3c6c6','#dea4ae','#a0607e','#512647'],
    festival:['#fffac2','#ffceab','#e8a08b','#ba6469','#783242'],
    snow:['#fffaf6','#ffede6','#f8d6cd','#c78a89','#84595d'],
    maple:['#fffad4','#ffe8c8','#fdc59f','#d17f56','#863e29'],
    neon:['#8fe7ff','#dfc3cb','#c497a8','#8c607f','#433356'],
    film:['#fffbcc','#ffdbb1','#ebb995','#c38060','#6e362c']
  };
  const cloth = {
    // Rim, highlight, local colour, shadow, line, half-width, exposed wrist.
    summer:['#fffef2','#fffaff','#d3dbf1','#8c99c2','#515279',86,0],
    sakura:['#fff6d7','#ffd0cb','#ee9dab','#c26980','#8d3d52',87,66],
    galaxy:['#fff3ff','#dcd5ff','#9188ec','#514bb0','#25235d',79,6],
    festival:['#ffc786','#555494','#252973','#151743','#190d38',84,68],
    snow:['#fff9ec','#fdf6f4','#d9dbe8','#a8a8c1','#6c6984',85,10],
    maple:['#fff5c4','#ffbb6b','#bf5723','#822b17','#722815',80,55],
    neon:['#8fefff','#998fe0','#494d94','#2c225a','#161635',80,9],
    film:['#fff6d5','#ffedce','#dab99e','#a4795c','#6b432f',77,34]
  };

  // Small samples from the same coat preserve the weave, embroidery and
  // rain reflections. They are cached at load time, never read back to JS.
  const fabric = {
    summer:[387,524,86,111], sakura:[475,530,146,142],
    galaxy:[451,494,112,168], festival:[367,473,142,177],
    snow:[479,490,158,169], maple:[403,468,118,200],
    neon:[420,491,141,209], film:[442,490,113,160]
  };
  function swatch(scene,source) {
    const [x,y,w,h] = fabric[scene];
    const canvas = document.createElement('canvas');
    canvas.width = 242;
    canvas.height = Math.round(242*h/w);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source,x+76,y,w,h,0,0,canvas.width,canvas.height);
    ctx.globalCompositeOperation='destination-in';
    for (const g of [ctx.createLinearGradient(0,0,0,canvas.height),ctx.createLinearGradient(0,0,canvas.width,0)]) {
      g.addColorStop(0,'#fff0');
      g.addColorStop(.12,'white');
      g.addColorStop(.88,'white');
      g.addColorStop(1,'#fff0');
      ctx.fillStyle=g;
      ctx.fillRect(0,0,canvas.width,canvas.height);
    }
    // Keep the print continuous as the elbow bends. The old length threshold
    // switched an entire patch of embroidery on and off mid-gesture.
    const strip = document.createElement('canvas');
    strip.width=canvas.width;
    strip.height=canvas.height*2;
    const material=strip.getContext('2d');
    material.drawImage(canvas,0,0);
    material.translate(0,strip.height);
    material.rotate(Math.PI);
    material.drawImage(canvas,0,0);
    canvas.width=0;
    return strip;
  }

  function fill(ctx,d,color,width=0,line='') {
    const path=typeof d==='string'?new Path2D(d):d;
    ctx.fillStyle=color;
    ctx.fill(path);
    if (width) {
      ctx.strokeStyle=line;
      ctx.lineWidth=width;
      ctx.stroke(path);
    }
  }
  function stroke(ctx,d,color,width) {
    ctx.strokeStyle=color;
    ctx.lineWidth=width;
    ctx.stroke(typeof d==='string'?new Path2D(d):d);
  }
  function tone(ctx,w,p,far) {
    const g=ctx.createLinearGradient(-w,0,w,0);
    [0,.09,.26,.63,.91,1].forEach((s,i)=>g.addColorStop(s,p[[0,1,1,2,3,far?3:2][i]]));
    return g;
  }

  // Each segment's positive y axis runs from the proximal anchor (or wrist)
  // to the elbow. Foreshortening changes its projected length, not its girth.
  function orient(ctx,from,arm) {
    const dx=arm.elbow[0]-from[0], dy=arm.elbow[1]-from[1];
    const rotation=Math.atan2(dx,dy);
    ctx.save();
    ctx.translate(from[0],from[1]);
    ctx.rotate(-rotation);
    ctx.scale(arm.k,arm.k);
    ctx.lineJoin=ctx.lineCap='round';
    return [Math.hypot(dx,dy)/arm.k,rotation];
  }
  // The shoulder seam runs under the collar or the shoulder bag strap.
  // Its peak follows the torso rather than rotating around with the elbow.
  // Front shoulder peak and rear collar attachment in the illustrated coat.
  const seams = {
    summer:   [[444,441],[446,437]], sakura:   [[514,451],[465,434]],
    galaxy:   [[490,454],[350,419]], festival: [[485,461],[452,426]],
    snow:     [[538,448],[342,426]], maple:    [[432,433],[343,397]],
    neon:     [[463,450],[363,409]], film:     [[477,421],[369,411]]
  };
  function upperEdge(scene,arm,rot,L,w,end,short) {
    const [sx,sy]=shoulders[scene][arm.near];
    const [tx,ty]=seams[scene][arm.near?0:1];
    const dx=tx-sx+arm.shift,dy=ty-sy+arm.lift;
    const angle=rot+arm.turn;
    const c=Math.cos(angle),s=Math.sin(angle);
    const local=(x,y)=>[c*x-s*y,s*x+c*y];
    const edge=new Path2D();
    // Start at the inner hem. The cap is asymmetric, spilling around
    // the deltoid on the lit side and tapering into the underarm seam.
    edge.moveTo(-end,L);
    if (arm.near) {
      edge.bezierCurveTo(-w*1.19,L*.43,...local(dx-w*.89,dy+4),...local(dx,dy));
      // Round the deltoid before following the shaft. A single curve
      // from seam to elbow pinches into a point on side-facing coats.
      const outside=w*(short ? .94 : 1.02);
      edge.bezierCurveTo(...local(dx+w*(.64-.61*s),dy-4),outside,16-w*.47,outside,16);
      edge.bezierCurveTo(outside,L*.39,end+4,L*.77,end,L);
    } else {
      // Continue behind the neck so the two pieces still overlap at full lift.
      const relaxed=scene==='summer'||scene==='sakura';
      const cap=relaxed ? -24 : -38;
      edge.bezierCurveTo(-w*1.09,L*.45,...local(-w*1.35,cap+11),...local(-18,cap));
      edge.bezierCurveTo(...local(18,cap-7),...local(dx-67,dy+38),...local(dx,dy));
      edge.bezierCurveTo(...local(dx+15,61),w*.85,L*.61,end,L);
    }
    if (short) edge.quadraticCurveTo(0,L-34,-end,L);
    else edge.arc(0,L,end,0,Math.PI);
    edge.closePath();
    return edge;
  }

  // Let the outer silhouette carry the bend. Fade the inner contour
  // to a crease instead of outlining a second round tip over the elbow.
  function bendInk(ctx,L,r,color) {
    const ink=ctx.createLinearGradient(0,L-r*1.6,0,L+r);
    ink.addColorStop(0,color);
    ink.addColorStop(.54,color+'1a');
    ink.addColorStop(.78,color+'24');
    ink.addColorStop(1,color+'ce');
    return ink;
  }
  function bare(ctx,arm,colors,L,rot,upper=false) {
    const r=upper ? (arm.near?54:49) : arm.r;
    const end=arm.near?39:36;
    const a=upper ? 0 : arm.angle-rot;
    const x=r*Math.cos(a), y=r*Math.sin(a);
    const h=upper?0:Math.min(L*.25,61);
    const s=h*Math.sin(a), c=h*Math.cos(a);
    const path=new Path2D();
    path.moveTo(-x,y);
    if (upper) {
      path.bezierCurveTo(-x-6,L*.35,-end,L*.72,-end,L);
      path.arc(0,L,end,Math.PI,0,true);
      path.bezierCurveTo(end,L*.72,x+10,L*.44,x,0);
    } else {
      // Expand gradually below the wrist, with a shorter, softer inside
      // curve at the elbow and a narrow break in the crease.
      path.bezierCurveTo(-x+s,y+c,-end-13,L*.65,-end,L);
      path.arc(0,L,end,Math.PI,0,true);
      path.bezierCurveTo(end,L*.65,x+s,c-y,x,-y);
    }
    path.quadraticCurveTo(-s*.23,-19,-x,y);
    const line=ctx.createLinearGradient(0,0,0,L);
    line.addColorStop(0,colors[4]+'00');
    line.addColorStop(.08,colors[4]+'bb');
    line.addColorStop(.75,colors[4]+'ce');
    line.addColorStop(1,colors[4]+(upper?'ae':'0c'));
    fill(ctx,path,tone(ctx,end,colors,!arm.near),1.75,line);
    ctx.save();
    ctx.clip(path);
    const glow = ctx.createRadialGradient(14,L,0,14,L,end*1.57);
    glow.addColorStop(0,colors[3]+'a3');
    glow.addColorStop(1,colors[3]+'00');
    ctx.fillStyle=glow;
    ctx.fillRect(-end-12,L-100,2*end+25,175);
    fill(ctx,`M${-x} ${y} Q${-end-12} ${L*.4} ${-end+5} ${L+18} Q${-end-3} ${L*.39} ${-x+12} ${y}Z`,colors[0]+'91');
    if (!arm.near) fill(ctx,path,colors[4]+'19');
    if (upper) {
      // Cast the short sleeve's shadow down the upper arm.
      const hem=L*.455;
      fill(ctx,`M-91 0H90V${hem+17}Q5 ${hem-24} -95 ${hem+19}Z`,colors[4]+'48');
    } else {
      ctx.save();
      ctx.translate(0,L);
      fill(ctx,'M-44 -26 Q-37 22 -8 36 Q-41 20 -44 -26',colors[0]+'a0');
      fill(ctx,'M-28 31 Q-4 41 25 22 Q7 41 -28 31',colors[3]+'71');
      stroke(ctx,`M${-end-1} -25Q${-end} ${end+15} 16 ${end-3}`,colors[4]+'77',1.7);
      ctx.restore();
    }
    ctx.restore();
  }

  function folds(ctx,L,w,t,lower) {
    ctx.save();
    ctx.translate(0,L);
    ctx.scale(w/100,Math.min(1,L/240));
    // Pinched folds fan out from the inside of the elbow.
    if (lower) {
      fill(ctx,'M99 -154 Q80 -91 -53 -27 Q67 -68 92 -98Z',t[3]+'86');
      fill(ctx,'M90 -114 Q47 -60 -30 -42 Q48 -72 90 -128Z',t[1]+'ac');
      fill(ctx,'M93 -54 Q9 -34 -22 3 Q35 -31 76 -28Z',t[3]+'80');
      fill(ctx,'M84 -73 Q-6 -21 -62 -26 Q18 -39 84 -73Z',t[4]+'42');
      fill(ctx,'M-97 -128 Q-49 -65 -73 34 Q-66 -41 -97 -72Z',t[1]+'bc');
    } else {
      fill(ctx,'M-99 -172 Q-82 -93 70 -29 Q-50 -65 -95 -124Z',t[3]+'93');
      fill(ctx,'M-104 -92 Q-53 -50 45 -39 Q-55 -43 -96 -62Z',t[4]+'75');
      fill(ctx,'M-94 -97 Q-28 -31 93 -54 Q-42 -26 -94 -97Z',t[1]+'83');
      fill(ctx,'M76 -144 Q66 -66 29 -7 Q69 -39 76 -144Z',t[1]+'91');
    }
    ctx.restore();
  }

  function sleeve(ctx,scene,arm,L,rotation,start,cuff,t,fabric,lower,silk) {
    const near=arm.near;
    const w=t[5]*(lower ? (near ? .78:.65) : (near ? .94:.81));
    // One common bend radius keeps the two halves tangent at the elbow.
    const hem=t[5]*(near ? .68:.58);
    const drop=silk&&lower ? 40 : 0;
    const edge=lower ? new Path2D() : upperEdge(scene,arm,rotation,L,w,hem,false);
    if (lower) {
      const span=L-start;
      edge.moveTo(-cuff,start);
      edge.bezierCurveTo(-cuff-6,start+15,-w-6,start+.25*span,-w,start+.44*span);
      if (silk) {
        edge.bezierCurveTo(-w+4,start+.71*span,-w-11,L+14,-w+3,L+drop);
        edge.bezierCurveTo(-w+21,L+drop+63,hem,L+hem*1.25,hem,L);
      } else {
        edge.bezierCurveTo(-w+5,start+.7*span,-hem-1,L-31,-hem,L);
        edge.arc(0,L,hem,Math.PI,0,true);
      }
      edge.bezierCurveTo(hem,L-.33*span,w+6,start+.45*span,w-3,start+.25*span);
      edge.quadraticCurveTo(w-6,start+18,cuff,start);
      edge.bezierCurveTo(cuff*.86,start-15,-cuff*.87,start-15,-cuff,start);
    }
    if (near && !lower) {
      // A narrow contact shadow follows the inside seam down the ribs.
      ctx.save();
      ctx.globalCompositeOperation='source-atop';
      ctx.translate(9,6);
      const shade=ctx.createLinearGradient(0,40,0,L);
      shade.addColorStop(0,t[4]+'00');
      shade.addColorStop(.57,t[4]+'63');
      shade.addColorStop(1,t[4]+'00');
      fill(ctx,edge,shade);
      ctx.restore();
    }
    fill(ctx,edge,tone(ctx,w,t,!near),1.8,lower ? bendInk(ctx,L,hem,t[4]) : t[4]+'cc');
    ctx.save();
    ctx.clip(edge);
    ctx.save();
    ctx.globalAlpha=silk ? .86 : .55;
    if (!near) ctx.scale(-1,1);
    if (!lower) ctx.scale(-1,1);
    ctx.drawImage(fabric,-121,start-47);
    ctx.restore();
    if (!near) fill(ctx,edge,t[4]+(lower?'42':'62'));
    if (!lower && near) {
      const seamLight=ctx.createLinearGradient(0,-44,0,95);
      seamLight.addColorStop(0,t[4]+'39');
      seamLight.addColorStop(1,t[4]+'00');
      fill(ctx,edge,seamLight);
      fill(ctx,'M-87 102Q-96 -20 -32 -62Q-83 -13 -87 102',t[0]+'96');
    }
    folds(ctx,L,w,t,lower);
    if (lower) {
      ctx.save();
      ctx.translate(0,L);
      const hemLight=ctx.createLinearGradient(0,-10,0,hem+drop);
      hemLight.addColorStop(0,t[3]+'00');
      hemLight.addColorStop(1,t[4]+'64');
      ctx.fillStyle=hemLight;
      ctx.fillRect(-w-16,-10,2*w+32,hem+drop+16);
      if (silk) {
        fill(ctx,`M${-w} -110 Q${-w-3} 10 -36 90 Q${-w+12} 55 ${-w} -110`,t[0]+'9c');
        fill(ctx,`M${w+9} -50 Q${w-7} 73 -32 94 Q${w} 101 ${w+9} -50`,t[3]+'6d');
        stroke(ctx,'M-49 46 Q-4 112 76 25',t[1]+'80',1.8);
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(0,start);
    ctx.scale(w/100,1);
    fill(ctx,'M-96 15 Q-60 113 -77 187 Q-72 120 -100 50Z',t[0]+'a8');
    fill(ctx,'M-54 -18 Q-15 67 -27 164 Q-25 78 -54 -18Z',t[3]+'75');
    fill(ctx,'M13 0 Q-12 67 9 147 Q3 67 13 0Z',t[1]+'80');
    stroke(ctx,'M70 -9 Q87 16 89 95',t[4]+'70',1.8);
    ctx.restore();
    ctx.restore();
  }

  function cuff(ctx,scene,w,start,p,far) {
    const depth = scene==='galaxy'?52:scene==='film'?41:scene==='snow'?46:24;
    ctx.save();
    ctx.translate(0,start);
    ctx.scale(w/60,depth/42);
    const rim=new Path2D('M-55 -12 Q1 -34 54 -10 L62 29 Q1 56 -61 29Z');
    fill(ctx,rim,tone(ctx,60,p,far),1.48,p[4]);
    if (scene==='galaxy'||scene==='snow') {
      for (let i=-53;i<=53;i+=10) {
        const d=14*(i/60)**2;
        stroke(ctx,`M${i} ${-18+d}l${i*.08} ${54-2*d}`,p[3]+'8f',2);
      }
    }
    stroke(ctx,'M-57 24 Q-9 49 57 25',p[1],3);
    stroke(ctx,'M-54 -8 Q0 -27 53 -6',p[0],3);
    if (scene==='film'||scene==='snow') {
      ctx.beginPath();
      ctx.arc(19,11,10,0,Math.PI*2);
      ctx.fillStyle=scene==='film'?'#bc934e':'#66708c';
      ctx.fill();
      ctx.lineWidth=2;
      ctx.strokeStyle='#fff0cc';
      ctx.stroke();
      stroke(ctx,'M13 11Q14 5 20 5','#fff',2);
    }
    if(far) fill(ctx,rim,p[4]+'30');
    ctx.restore();
  }

  function shortSleeve(ctx,arm,L,rot,t) {
    const hem=L*.455, w=t[5]*(arm.near ? .885 : .75);
    const edge=upperEdge('summer',arm,rot,hem,w,w,true);
    ctx.save();
    if (arm.near) {
      ctx.translate(9,8);
      fill(ctx,edge,'#393c7628');
      ctx.translate(-9,-8);
    }
    fill(ctx,edge,tone(ctx,w,t,!arm.near),1.8,t[4]+'be');
    ctx.clip(edge);
    ctx.scale(w/100,hem/180);
    fill(ctx,'M-103 165 Q-118 -14 -55 -53 Q-94 16 -72 85 L-86 69 Q-79 123 -67 155Z','#fefff7cc');
    fill(ctx,'M-6 161 Q43 93 61 -27 Q65 76 17 136L38 123Z','#8496ce66');
    fill(ctx,'M74 193 Q18 143 51 67 Q46 134 100 151Z','#7184bd73');
    stroke(ctx,'M-86 49Q-91 -8 -53 -35','#ffffffc9',3);
    for (const [y,width] of [[164,8],[152,3]]) {
      stroke(ctx,`M-106 ${y}Q7 ${y-34} 106 ${y}`,'#3878d6',width);
    }
    if (!arm.near) fill(ctx,'M-120 -120H300V220H-120Z','#52518332');
    ctx.restore();
  }

  window.makeArms = (scene,source) => {
    const t=cloth[scene], body=skin[scene];
    const silk=['sakura','festival','maple'].includes(scene);
    const fabric=scene==='summer' ? null : swatch(scene,source);
    // Cuffs retain their shape. Cache the fabric, seam and button once
    // per side, leaving the sleeve outline and wrist angle articulated.
    const cuffs=fabric && [true,false].map(far=>{
      const strip=document.createElement('canvas');
      strip.width=176;
      strip.height=128;
      const detail=strip.getContext('2d');
      detail.translate(88,48);
      detail.lineJoin=detail.lineCap='round';
      cuff(detail,scene,72,0,t,far);
      return strip;
    });
    return {
      upper(ctx,arm) {
        const [L,angle]=orient(ctx,arm.shoulder,arm);
        if (scene==='summer') {
          // The shoulder is covered by the short sleeve even when its cap
          // rotates away from the bone. Keep skin below the sleeve lining.
          ctx.save();
          ctx.beginPath();
          ctx.rect(-85,L*.34,170,L);
          ctx.clip();
          bare(ctx,arm,body,L,angle,true);
          ctx.restore();
          shortSleeve(ctx,arm,L,angle,t);
        } else {
          sleeve(ctx,scene,arm,L,angle,16,0,t,fabric,false,silk);
        }
        ctx.restore();
      },
      forearm(ctx,arm) {
        const [L,angle]=orient(ctx,arm.wrist,arm);
        const w=t[5]*(arm.near ? .82 : .69);
        const start = t[6]+(silk?10*(1-arm.ready):0);
        bare(ctx,arm,body,L,angle);
        if (scene!=='summer') {
          const opening = Math.max(arm.r+9,w*(silk ? .71 : .62));
          sleeve(ctx,scene,arm,L,angle,start+12,opening,t,fabric,true,silk);
          const half=88*opening/72;
          ctx.drawImage(cuffs[arm.near],-half,start-38,2*half,128);
        }
        ctx.restore();
      }
    };
  };
})();

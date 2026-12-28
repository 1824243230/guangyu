// The jaw and nape turn with the head. The two lower anchors stay under the
// garment, in torso space, even when the character looks through the finder.
(() => {
  'use strict';
  const necks = {
    summer: {
      jaw:[383,359], nape:[541,243], collar:[421,417,535,397],
      light:'#ffefdd', skin:'#f0c6b3', shade:'#9a5952', ink:'#573d4b',
      line:'M358 389 Q365 395 377 390 Q420 376 471 325'
    },
    sakura: {
      jaw:[400,353], nape:[554,235], collar:[440,414,550,393],
      light:'#fffad8', skin:'#fac1b3', shade:'#a34a4d', ink:'#793c47',
      line:'M392 385 Q402 391 411 384 Q456 359 503 282'
    },
    galaxy: {
      jaw:[299,297], nape:[492,242], collar:[361,379,463,358],
      light:'#ffe2e8', skin:'#d9aab2', shade:'#67395d', ink:'#382b52'
    },
    festival: {
      jaw:[371,332], nape:[560,268], collar:[427,427,541,414],
      light:'#ffedac', skin:'#e79d8e', shade:'#952c36', ink:'#58233a'
    },
    snow: {
      jaw:[366,334], nape:[530,244], collar:[389,367,514,322],
      light:'#ffe3ce', skin:'#eac0b7', shade:'#6f485d', ink:'#4e385a'
    },
    maple: {
      jaw:[267,284], nape:[454,229], collar:[326,368,433,365],
      light:'#fff6d7', skin:'#f7c4a6', shade:'#a34b32', ink:'#57313b'
    },
    neon: {
      jaw:[291,325], nape:[481,237], collar:[355,391,464,361],
      light:'#9ae3fe', skin:'#c899a8', shade:'#572652', ink:'#301e45'
    },
    film: {
      jaw:[356,328], nape:[487,230], collar:[387,362,479,338],
      light:'#ffe9c2', skin:'#eeb790', shade:'#904222', ink:'#57372d',
      line:'M354 350 Q365 361 379 349 Q425 319 461 269'
    }
  };
  for (const n of Object.values(necks)) {
    if (n.line) n.line=new Path2D(n.line);
  }
  window.drawNeck = (ctx,scene,pose) => {
    const n=necks[scene];
    const rel=new DOMMatrix(pose.coat).inverse().multiply(new DOMMatrix(pose.head));
    const project=([x,y])=>[rel.a*x+rel.c*y+rel.e,rel.b*x+rel.d*y+rel.f];
    const [x,y]=project(n.jaw), [u,v]=project(n.nape);
    const [a,b,c,d]=n.collar;
    ctx.save();
    ctx.transform(...pose.coat);
    // Follow the underside of the jaw before turning down into the throat.
    // The nape flares out again over the trapezius, just inside the collar.
    const neck=new Path2D();
    neck.moveTo(x,y);
    neck.bezierCurveTo(x+(a-x)*1.06,y+(b-y)*.42,a-3,b-24,a,b);
    neck.quadraticCurveTo(a+4,b+15,a-3,b+47);
    neck.lineTo(c+10,d+38);
    neck.quadraticCurveTo(c+9,d+9,c,d);
    neck.bezierCurveTo(c-17,d-19,u+3,v+(d-v)*.76,u,v);
    neck.closePath();
    ctx.strokeStyle=n.ink;
    ctx.lineWidth=2.6;
    ctx.lineJoin='round';
    ctx.stroke(neck);
    ctx.save();
    ctx.clip(neck);
    const wash=ctx.createLinearGradient(a-9,b,a+103,b-24);
    wash.addColorStop(0,n.light);
    wash.addColorStop(.17,n.skin);
    wash.addColorStop(1,n.skin);
    ctx.fillStyle=wash;
    ctx.fill(neck);
    // The shadow turns with the ear. Fade its edge before it reaches the
    // garment and leave a thin strip of reflected light along the throat.
    const [i,j]=project(headShapes[scene].pivot);
    const tx=i-x, ty=j-y-18, length=Math.hypot(tx,ty);
    const shadow=ctx.createLinearGradient(x,y+16,x-ty*59/length,y+16+tx*59/length);
    shadow.addColorStop(0,n.shade+'b6');
    shadow.addColorStop(.43,n.shade+'65');
    shadow.addColorStop(.85,n.shade+'16');
    shadow.addColorStop(1,n.shade+'00');
    ctx.fillStyle=shadow;
    ctx.fill(neck);
    const hair=ctx.createRadialGradient(u-2,v+47,7,u-2,v+47,87);
    hair.addColorStop(0,n.shade+'a8');
    hair.addColorStop(1,n.shade+'00');
    ctx.fillStyle=hair;
    ctx.fill(neck);
    ctx.strokeStyle=n.light+'86';
    ctx.lineWidth=6;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.bezierCurveTo(x+(a-x)*1.06,y+(b-y)*.42,a-3,b-24,a,b);
    ctx.quadraticCurveTo(a+4,b+15,a-3,b+47);
    ctx.stroke();
    ctx.restore();
    if (n.line) {
      ctx.transform(rel.a,rel.b,rel.c,rel.d,rel.e,rel.f);
      ctx.strokeStyle=n.ink+'ad';
      ctx.lineWidth=2.1;
      ctx.stroke(n.line);
    }
    ctx.restore();
  };
})();

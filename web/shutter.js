// The proximal knuckle stays attached to the grip. Each pose supplies its
// middle joint and fingertip in the camera's frame, independent of the arm lift.
(() => {
  'use strict';
  const fingers = {
    summer: {
      origin:[135,376], joints:[-29,16,-1,10,22,15.5], radius:10,
      release:[7,21.8,10,.07],
      cut:'M-27 -8V16L-15 27L-6 25L-4 23L19 24L26 21L35 20V-8Z',
      colors:['#fffaec','#ffdbc6','#df9c89','#985853']
    },
    sakura: {
      origin:[151,382], joints:[-29,16,0,8.6,22.5,12], radius:9.8,
      release:[6,19.5,10,.06],
      cut:'M-27 -8V16L-15 26L-5 22L19 21L27 17L34 16V-8Z',
      colors:['#fffff1','#ffe0cb','#e5a299','#ab5851']
    },
    galaxy: {
      origin:[147,443], joints:[-28,16,-2,9.4,20.5,15.4], radius:9.7,
      release:[5,21.1,10,.06],
      cut:'M-26 -8V16L-17 26L-8 22L17 24L24 21L33 19V-8Z',
      colors:['#fff7fa','#edbdc1','#ae697a','#391f51']
    },
    festival: {
      origin:[184,386], joints:[-25,14,-2,8.7,18,13.8], radius:9.1,
      release:[4,19.6,9,.18],
      cut:'M-23 -8V15L-16 22L-6 19L14 22L20 21L30 18V-8Z',
      colors:['#fffbdc','#ffbc94','#cb7465','#733044']
    },
    snow: {
      origin:[180,402], joints:[-28,16,-2,9.3,19,13.5], radius:9.5,
      release:[6,20.1,10,.065],
      cut:'M-26 -8V16L-16 25L-5 21L15 22L25 19L31 16V-8Z',
      colors:['#fffaf5','#f6d4cb','#d19592','#815868']
    },
    maple: {
      origin:[133,390], joints:[-22,14,-3,8,16.7,12.8], radius:8.5,
      release:[2,17.7,8.5,.14],
      cut:'M-20 -8V14L-16 23L-7 19L14 20L21 17L28 14V-8Z',
      colors:['#fffde0','#ffcb9e','#db8f63','#914939']
    },
    neon: {
      origin:[79,426], joints:[-25,18,0,9.2,20,12.8], radius:9.7,
      release:[10,20.2,9,.08],
      cut:'M-23 -8V18L-14 26L1 21L19 21L26 18L31 16V-8Z',
      colors:['#e3efff','#dfb8c1','#a96680','#432851']
    },
    film: {
      origin:[147,395], joints:[-23,15,-3,8,16.6,11.9], radius:8.8,
      release:[4,17.7,9,.04],
      cut:'M-21 -8V15L-15 22L-6 19L16 19L22 17L29 13V-8Z',
      colors:['#fff8dc','#fcc69a','#cb855e','#854534']
    }
  };

  // The button travels only after the pad has made contact. The fixed ring
  // and control dial beside it remain on the hand layer.
  function button(ctx, [x,y,r,angle], press, light) {
    const down = Math.max(0,(press-.65)/.35);
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.scale(r/10,1);
    ctx.fillStyle = '#252538d8';
    ctx.beginPath();
    ctx.ellipse(0,2.5,11.5,2.6,0,0,Math.PI*2);
    ctx.fill();
    ctx.fillRect(-7,-2,14,4);
    ctx.translate(0,-2.6+down*2.6);
    const silver = ctx.createLinearGradient(-10,0,10,0);
    ['#464458',light,'#a7a2ad','#676478','#393549','#858395'].forEach((c,i) => silver.addColorStop(i/5,c));
    ctx.fillStyle = silver;
    ctx.beginPath();
    ctx.moveTo(-10,0);
    ctx.lineTo(-10,2.5);
    ctx.quadraticCurveTo(0,5.5,10,2.5);
    ctx.lineTo(10,0);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0,0,10,2.2,0,0,Math.PI*2);
    ctx.fillStyle = '#a9a8ba';
    ctx.fill();
    ctx.strokeStyle = '#40394b';
    ctx.lineWidth = .8;
    ctx.stroke();
    ctx.strokeStyle = light;
    ctx.beginPath();
    ctx.moveTo(-8.7,-.3);
    ctx.quadraticCurveTo(-6,-2.3,4,-1.5);
    ctx.stroke();
    ctx.restore();
  }

  // Rotate both phalanges about their own joints instead of stretching
  // the painted hand. The nail turns with the last segment.
  function finger(ctx, shape, press) {
    const [px,py,mx,my,fx,fy] = shape.joints;
    const [light,skin,shade,ink] = shape.colors;
    const r = shape.radius;
    // At rest the fingertip hovers just above the button.
    const lift = .72*(1-press);
    const a = -.15*lift, b = -.405*lift;
    const x = px + (mx-px)*Math.cos(a) - (my-py)*Math.sin(a);
    const y = py + (mx-px)*Math.sin(a) + (my-py)*Math.cos(a);
    const tx = x + (fx-mx)*Math.cos(b) - (fy-my)*Math.sin(b);
    const ty = y + (fx-mx)*Math.sin(b) + (fy-my)*Math.cos(b);
    const pad = r*.84 - Math.max(0,press-.65)*2.1;
    const nailAngle = Math.atan2(ty-y,tx-x);
    const outline = new Path2D();
    outline.moveTo(px-5,py-r+1.8);
    outline.quadraticCurveTo(px-3,py-r+.2,px+3,py-r-.45);
    outline.lineTo(x-4,y-r+.84);
    outline.quadraticCurveTo(x,y-r-1.3,x+5,y-r+1.05);
    outline.bezierCurveTo(x+9,y-r+2.2,tx-4,ty-r*.62,tx+3,ty-r*.45);
    outline.quadraticCurveTo(tx+9.5,ty-r*.31,tx+7.2,ty+2.4);
    outline.bezierCurveTo(tx+5.3,ty+pad,tx-.5,ty+pad+.45,tx-6,ty+pad);
    outline.quadraticCurveTo(tx-12,ty+pad,x,y+r);
    outline.lineTo(px+11,py+r-.4);
    outline.quadraticCurveTo(px+7,py+r+.65,px+4,py+r-.8);
    const paint = ctx.createLinearGradient(x-2,y-r,x+2,y+r);
    paint.addColorStop(0,light);
    paint.addColorStop(.32,skin);
    paint.addColorStop(.78,skin);
    paint.addColorStop(1,shade);
    ctx.fillStyle = paint;
    ctx.fill(outline);
    ctx.strokeStyle = ink;
    ctx.lineWidth = .95;
    ctx.stroke(outline);

    ctx.save();
    ctx.clip(outline);
    ctx.fillStyle = light;
    ctx.globalAlpha *= .75;
    ctx.beginPath();
    ctx.moveTo(px-9,py-r-1);
    ctx.lineTo(x+4,y-r-3);
    ctx.quadraticCurveTo(x-1,y-r+1,x-4,y-.6);
    ctx.quadraticCurveTo(px+10,py-1,px-7,py-.25);
    ctx.fill();
    ctx.strokeStyle = shade;
    ctx.beginPath();
    ctx.moveTo(x-4,y+r-3);
    ctx.quadraticCurveTo(x-2,y+r-1,x+2,y+r);
    ctx.stroke();
    ctx.translate(tx,ty);
    ctx.rotate(nailAngle);
    ctx.scale(r/10,r/10);
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.moveTo(-5.6,-2.3);
    ctx.quadraticCurveTo(-3.5,-6.5,6.5,-4.9);
    ctx.quadraticCurveTo(9,-1.3,4,1.4);
    ctx.quadraticCurveTo(-7,1.8,-5.6,-2.3);
    ctx.fill();
    ctx.strokeStyle = shade;
    ctx.stroke();
    ctx.restore();

    // Soften the join where the moving middle phalanx meets the painted knuckle.
    const blend = ctx.createRadialGradient(px,py+1,1,px,py+1,r*.95);
    blend.addColorStop(0,skin);
    blend.addColorStop(.55,skin+'cf');
    blend.addColorStop(1,skin+'00');
    ctx.fillStyle = blend;
    ctx.fillRect(px-r,py-r+1,r*2,r*2);
  }

  window.makeShutter = (scene,glove) => {
    const shape = fingers[scene];
    const [x,y] = shape.origin;
    glove.save();
    glove.translate(x,y);
    glove.globalCompositeOperation = 'destination-out';
    glove.fillStyle = '#000';
    // Antialiased coverage on the existing grip clip also affects erasing.
    const cut = new Path2D(shape.cut);
    for (let i=0;i<6;i++) glove.fill(cut);
    glove.restore();
    return (ctx,press) => {
      ctx.save();
      ctx.translate(x,y);
      ctx.lineJoin = ctx.lineCap = 'round';
      button(ctx,shape.release,press,shape.colors[0]);
      finger(ctx,shape,press);
      ctx.restore();
    };
  };
})();

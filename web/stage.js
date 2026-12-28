// Only the current cover is rigged. The figure is drawn in the coordinates
// of the original right-hand crop and continues past its lower edge to y=1301.
(() => {
  'use strict';
  const left = -76, width = 972-left;
  const names = {summer:'hero', festival:'night'};
  const rad = Math.PI/180;
  const clamp = n => Math.min(1,Math.max(0,n));
  const mix = (a,b,p) => a+(b-a)*p;
  function step(from,to,t) {
    const x = clamp((t-from)/(to-from));
    return x*x*x*(10+x*(6*x-15));
  }

  function surface(w,h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c.getContext('2d');
  }
  function part(source, path, x, y, w, h) {
    const ctx = surface(w,h);
    ctx.translate(-x,-y);
    ctx.save();
    if (path) ctx.clip(path,'evenodd');
    ctx.drawImage(source,left,0);
    ctx.restore();
    return {img:ctx.canvas,x,y};
  }
  function erase(ctx, path, margin, softness=0) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = margin*2;
    ctx.lineJoin = 'round';
    ctx.fill(path,'evenodd');
    ctx.stroke(path);
    if (softness) {
      ctx.globalAlpha = .32;
      for (let i=1;i<=4;i++) {
        ctx.lineWidth += softness/2;
        ctx.stroke(path);
      }
    }
    ctx.restore();
  }

  // Fill only the newly visible margins behind a joint. Propagate nearby sky
  // or cloth through a pyramid of translucent samples, fine detail first.
  // This works on a local file too, without reading any pixels back to JS.
  function underpaint(ctx, color) {
    const levels = [ctx];
    let w = ctx.canvas.width, h = ctx.canvas.height;
    while (w > 4 && h > 4) {
      w = Math.ceil(w/2);
      h = Math.ceil(h/2);
      const level = surface(w,h);
      level.drawImage(levels[levels.length-1].canvas,0,0,w,h);
      // Give local samples priority over the fill at the coarsest level.
      level.drawImage(level.canvas,0,0);
      level.drawImage(level.canvas,0,0);
      levels.push(level);
    }
    for (let i=levels.length-1;i>=0;i--) {
      const layer = levels[i];
      const {width,height} = layer.canvas;
      layer.save();
      layer.resetTransform();
      layer.globalCompositeOperation = 'destination-over';
      if (i===levels.length-1) {
        layer.fillStyle = color;
        layer.fillRect(0,0,width,height);
      } else {
        const coarse = levels[i+1].canvas;
        layer.drawImage(coarse,0,0,width,height);
        coarse.width = 0;
      }
      layer.restore();
    }
  }

  // Neck continues into the head joint, with a small shadow below the jaw.
  const neck = {
    summer:'M390 318L520 252L531 354Q492 346 411 393Z',
    sakura:'M406 308L521 251L543 345Q483 354 431 392Z',
    galaxy:'M324 248L457 245L461 324L347 339Z',
    festival:'M368 298L526 260L538 352L409 371Z',
    snow:'M351 311L508 236L576 266L553 321L354 389Z',
    maple:'M283 261L401 211L430 305L314 333Z',
    neon:'M314 272L452 246L480 334L339 361Z',
    film:'M365 301L459 223L484 326L389 358Z'
  };

  // The front of the costume behind the raised wrists, sampled from the
  // uninterrupted material on the same garment.
  const fabric = {
    summer:[353,522,117,104,202,560], sakura:[476,472,148,173,193,488],
    galaxy:[443,548,104,135,165,572], festival:[369,487,108,162,228,517],
    snow:[442,522,154,127,190,543], maple:[362,466,136,170,123,484],
    neon:[370,523,117,168,126,554], film:[453,512,122,167,176,511]
  };
  function layers(scene,image) {
    const head = headShapes[scene], torso = torsoShapes[scene], grip = gripShapes[scene];
    const source = surface(width,724);
    source.drawImage(image,-(1200+left),0,2172,724);

    // Retain the upper edge of cropped hair beyond the frame.
    const face = part(source.canvas,head.edge,65,-35,870,480);
    const hand = part(source.canvas,grip.edge,left,305,752,419);
    const coat = part(source.canvas,null,left,201,902,1100);
    const tails = (torso.tails || []).map(tail=>part(source.canvas,tail.edge,540,330,432,390));
    const cap = face.img.getContext('2d');
    cap.clip(head.edge,'evenodd');
    cap.drawImage(source.canvas,0,0,width,2,left,-35,width,36);
    const glove = hand.img.getContext('2d');
    const shutter = window.makeShutter(scene,glove);
    glove.save();
    glove.globalCompositeOperation = 'destination-out';
    glove.fill(cameraWrists[scene].trim);
    for (const [x,y,r,angle] of cameraWrists[scene].anchors) {
      glove.save();
      glove.translate(x,y);
      glove.rotate(-angle*rad);
      const blend=glove.createLinearGradient(0,-4,0,10);
      blend.addColorStop(0,'#0000');
      blend.addColorStop(1,'#000');
      glove.fillStyle=blend;
      glove.fillRect(-r,-4,2*r,16);
      glove.restore();
    }
    glove.restore();
    const arms = window.makeArms(scene,source.canvas);
    const shade = surface(hand.img.width,hand.img.height);
    shade.drawImage(hand.img,0,0);
    shade.globalCompositeOperation='source-in';
    shade.fillStyle='#1e143c38';
    shade.fillRect(0,0,hand.img.width,hand.img.height);
    const shadow = {img:shade.canvas,x:hand.x,y:hand.y};

    const shirt = coat.img.getContext('2d');
    shirt.globalCompositeOperation = 'destination-in';
    shirt.fill(torso.edge,'evenodd');
    shirt.globalCompositeOperation = 'source-over';
    erase(shirt,grip.edge,3,5);
    erase(shirt,head.edge,1);
    const [sx,sy,w,h,x,y] = fabric[scene];
    shirt.globalCompositeOperation = 'destination-over';
    shirt.globalAlpha = .72;
    shirt.drawImage(source.canvas,sx-left,sy,w,h,x,y,w,h);
    shirt.globalAlpha = 1;
    shirt.globalCompositeOperation = 'source-over';
    underpaint(shirt,grip.cloth);
    window.finishCostume(scene,shirt,source.canvas);
    shirt.globalCompositeOperation = 'destination-in';
    shirt.fill(torso.edge,'evenodd');
    shirt.globalCompositeOperation = 'destination-over';
    shirt.fillStyle = scene === 'snow' ? head.hair : head.skin;
    shirt.fill(new Path2D(neck[scene]));
    shirt.globalCompositeOperation = 'source-over';
    window.finishWaist(scene,shirt,source.canvas);

    source.translate(-left,0);
    window.extendScenery(scene,source,image);
    return {background:{img:source.canvas,x:left,y:0},face,hand,shadow,coat,tails,shutter,arms};
  }

  // The torso turns about the hips. The head and forearms rotate about their
  // own joints in the torso's coordinate space. Lens, gaze and hair ornaments
  // inherit exactly the same rigid transforms as the parts they are fixed to.
  function joint(parent,pivot,angle,x=0,y=0,depth=1) {
    const [px,py] = pivot;
    const c = Math.cos(angle*rad)*depth, s = Math.sin(angle*rad)*depth;
    const dx = px+x-c*px+s*py, dy = py+y-s*px-c*py;
    const [a,b,,,u,v] = parent;
    const ca = a*c-b*s, sa = a*s+b*c;
    return [ca,sa,-sa,ca,u+a*dx-b*dy,v+b*dx+a*dy];
  }
  // Fit a waist-up portrait into the visible cover, including wide landscape crops.
  const framing = [.674,0,0,.674,143,16];
  // Each original has a different viewing angle. Fit the two rigid groups
  // around the neck and the finder. Hair, fingers and features follow them.
  const proportions = {
    // Head, grip, and resting position of the camera. Leave a gap between
    // the gripping wrist and the chest for the far upper arm to pass through.
    summer:   [.875,.915,-69,54],  sakura:   [.875,.91,-80,79],
    galaxy:   [.955,.94, -53,20],  festival: [.925,.93,-74,33],
    snow:     [.905,.92, -85,34],  maple:    [.955,.94,-57,21],
    neon:     [.935,.925,-37,22],  film:     [.90, .91,-68,29]
  };
  // Idle pace, chin angle at the finder, timing offset and energy of the
  // reaction. The profile paintings start with the chin much higher.
  const cadence = {
    summer:   [1.06, -9,-.035,1.00], sakura:  [.91, -8, .025,.76],
    galaxy:   [ .94,-16, .036, .66], festival:[1.02,-16,-.025,1.07],
    snow:     [1.10, -9, .015, .88], maple:   [.86,-17, .050,.72],
    neon:     [1.00,-15,-.055,1.09], film:    [.88, -8, .008,.84]
  };
  const click = 1.055;
  const duration = 2.92;
  window.photoTiming = {click,duration};

  // Cubic B-splines keep position, velocity and acceleration continuous.
  // One control every tenth of a second, ten per line. The first control
  // is at 0 s. Equal controls across the exposure hold the camera still.
  function track(...controls) {
    return seconds => {
      const t=seconds*10, i=Math.floor(t), f=t-i;
      if (i>=controls.length+1 || i<0) return 0;
      const a=controls[i-1] || 0, b=controls[i] || 0;
      const c=controls[i+1] || 0, d=controls[i+2] || 0;
      return b+((a-b)*(1-f)**3 + (c-b)*(1+3*f+3*f*f-3*f**3) + (d-b)*f**3)/6;
    };
  }
  // Weight shifts from the hips to the shoulders. The head meets the
  // finder a little after the grip levels and lifts away before it drops.
  const leanTrack = track(
    0,0,.06,.43,.75,.94,1.02,1.05,1,1,
    1,1,1,1,.95,.79,.61,.40,.21,.055,
    -.04,-.06,-.03);
  const dropTrack = track(
    0,0,16,27,19,6,-4,-2,4,4,
    4,4,4,4,0,-7,-4,2,9,12,
    6,0,-2);
  const chinTrack = track(
    0,0,-.21,.09,.24,.49,.79,1.10,1,1,
    1,1,1,1,.55,-.14,-.23,-.10,.07,.19,
    .23,.10,-.13,-.17,-.11,-.04);
  const liftTrack = track(
    0,0,0,.13,.43,.72,.91,.99,1,1,
    1,1,1,1,1,.995,.84,.55,.25,.06);
  const rollTrack = track(
    0,0,0,.015,.26,.67,.96,1.085,1,1,
    1,1,1,1,1,.90,.58,.21,-.06,-.13,
    -.05,.02,.025);
  const arcTrack = track(
    0,0,14,-4,-45,-44,-25,-7,0,0,
    0,0,0,0,-4,-20,-23,-3,16,20,
    8,-4,-4);
  const settleTrack = track(
    0,0,15,14,6,-1,-9,-5,2,0,
    0,0,0,0,0,1,5,1,3,12,
    17,-2,-5);
  const elbowTrack = track(
    0,0,0,-.13,-.09,.14,.50,.84,1,1,
    1,1,1,1,1,.97,.85,.64,.39,.16,
    .02,-.04,-.03);
  const sleeveTrack = track(
    0,0,.32,.78,1.17,.35,-.44,-.12,.29,.6,
    .31,.03,0,0,0,-.07,-.35,-.77,-1,-.60,
    .1,.59,.3,-.05,-.17,-.07);
  // Hair tips and cloth have different inertia after a change of direction.
  const hairTrack = track(
    0,0,.28,.96,.42,-.65,-.28,.40,.72,.18,
    -.34,-.23,0,0,-.22,-1.08,-1,-.19,.65,.48,
    -.27,-.23,.39,.52,.1,-.17,-.11);

  const hips = [400,1000];
  const atFinder = {angle:-5.5,x:16,y:4};

  function pose(scene,time,age,frame=framing,take=0) {
    const [headScale,gripScale,restX,restY] = proportions[scene];
    const [tempo,nod,delay,energy] = cadence[scene];
    const t = time*tempo;
    const phase = (start,peak,release,end) => step(start,peak,age)*(1-step(release,end,age));
    // A second tap gets a quieter or more playful reaction, without moving
    // the instant of exposure or changing the resting pose.
    const alternate = take>0 && take%2 !== 0;
    const joy = alternate ? 1.74-energy : energy;
    const offset = alternate ? -delay : delay;
    const beat = age - offset*(phase(0,.48,.56,.92)+phase(1.23,1.59,1.96,2.45));
    const attention = phase(0,.16,2.51,duration);
    const gaze = phase(0,.115,.42,.72);
    const focus = phase(.1,.56,1.26,1.56);
    const squint = phase(.48+offset,.695+offset,1.19,1.345);
    const smile = phase(1.46,1.86,2.31,duration);
    const delight = joy*phase(1.63,1.91,2.04,2.35);
    const blink = alternate ? 0 : phase(1.89,2.005,2.02+.058*joy,2.15+.074*joy);
    const wink = alternate ? phase(1.835,1.985,2.15,2.32) : 0;
    const glance = phase(1.245,1.38,2.27,2.64);
    const lookX = -5*gaze-4.6*glance, lookY = 2.2*gaze-3.5*glance;
    const press = .32*phase(.54,.84,1.12,1.40) + .68*phase(click-.092,click,1.12,1.23);
    const exposure = age < click ? 10 : .325+(age-click)*4.2;
    // Give the glance the first few frames before the hands start rising.
    const ready = liftTrack(beat-.04*(1-step(.60,.95,beat)));
    const lean = leanTrack(beat), rollIn=rollTrack(beat);
    const cloth = sleeveTrack(beat);
    const free = 1-phase(.12,.72,1.45,2.37);
    const breath = free*Math.sin(1.89*t+.25*Math.sin(t*.74));
    const turn = free*Math.sin(1.24*t+.29*Math.sin(t*1.71));
    const tilt = nod > -10
      ? 4.25*Math.sin(1.56*t+.43*Math.sin(t*1.1))+Math.sin(t*2.45)
      : 3.8*Math.sin(1.32*t-.46)+1.15*Math.sin(2.15*t+.4);
    const coat = joint(frame,hips,2.2*turn+atFinder.angle*lean,
      5*turn+atFinder.x*lean,-11*breath+dropTrack(beat));
    const neck = headShapes[scene].pivot;
    // The nod leads the laugh and settles later than the eyelids.
    const dip = alternate ? 0 : phase(1.77,1.99,2.04,2.32);
    const reaction = joy*(4.3*smile-3.6*dip)+3*wink;
    const head = joint(coat,neck,free*tilt+nod*chinTrack(beat)+reaction,0,0,headScale);
    const loose = joint(coat,[193,520],6.8+2*free*Math.sin(t*1.45),
      restX+5*breath,restY-10*free*Math.sin(t*1.86),1+.016*breath);
    const {finder,eyes} = heroPortrait[scene];
    const [fx,fy,roll] = finder;
    const [x,y] = point(loose,fx,fy);
    // Keep the grip on the exposure mark while the photographer looks back
    // up. Before contact it follows the moving head, not a fixed screen point.
    const mark = age<=click || !ready ? head :
      joint(joint(frame,hips,atFinder.angle,atFinder.x,atFinder.y),neck,nod,0,0,headScale);
    const [tx,ty] = point(mark,eyes[0].x+3,eyes[0].y+5);
    const pitch = Math.atan2(loose[1],loose[0])/rad;
    const angle = mix(pitch,roll,rollIn);
    const depth = gripScale*(mix(Math.hypot(loose[0],loose[1]),frame[0]*1.025,ready)
      +frame[0]*.023*4*ready*(1-ready));
    const hands = joint([1,0,0,1,0,0],[fx,fy],angle,
      mix(x,tx,ready)-fx+frame[0]*arcTrack(beat),
      mix(y,ty,ready)-fy+frame[0]*settleTrack(beat),depth);
    const tails = (torsoShapes[scene].tails || []).map(({pivot},i)=>
      joint(coat,pivot,7.6*Math.sin(2.63*t-i*1.18)+3.6*Math.sin(4.8*t-.52*i)
        -7*ready+9*sleeveTrack(beat-i*.09)));
    const arms = window.armPose(scene,coat,hands,ready,lean,point,
      elbowTrack(beat),elbowTrack(beat-.074),cloth);
    return {head,coat,hands,tails,ready,time,press,attention,gaze,focus,squint,smile,exposure,arms,
      lookX,lookY,blink,wink,delight,cloth,hair:hairTrack(beat)};
  }

  function stamp(ctx,sprite,small) {
    const {img,x,y}=sprite;
    if (!small) return ctx.drawImage(img,x,y);
    // A phone can show several ink strokes in one display pixel. Filter
    // the static artwork once, before the joints rotate at subpixel offsets.
    if (!sprite.half) {
      const reduced=surface(Math.ceil(img.width/2),Math.ceil(img.height/2));
      reduced.drawImage(img,0,0,reduced.canvas.width,reduced.canvas.height);
      sprite.half=reduced.canvas;
    }
    ctx.drawImage(sprite.half,x,y,img.width,img.height);
  }
  function layer(ctx, sprite, matrix, small) {
    ctx.save();
    if (matrix) ctx.transform(...matrix);
    stamp(ctx,sprite,small);
    ctx.restore();
  }
  const straps = {
    summer:[303,455,271,606,'#374a61'], sakura:[323,451,393,643,'#6f4342'],
    festival:[315,464,251,645,'#352234'], film:[295,454,457,536,'#71462c']
  };
  function point([a,b,c,d,x,y],u,v) { return [a*u+c*v+x,b*u+d*v+y]; }
  function strap(ctx,scene,pose) {
    const detail = straps[scene];
    if (!detail) return;
    const [ax,ay,bx,by,color] = detail;
    const [x,y] = point(pose.hands,ax,ay), [u,v] = point(pose.coat,bx,by);
    const slack = Math.max(0,180-Math.hypot(u-x,v-y));
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.bezierCurveTo(x+14+slack*.2-13*pose.cloth,y+53,u+15+32*pose.cloth,v+slack*.52,u,v);
    ctx.lineWidth = 11;
    ctx.strokeStyle = '#1c1934';
    ctx.stroke();
    ctx.lineWidth = 8;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#ffe8c473';
    ctx.stroke();
    ctx.restore();
  }
  function draw(ctx,scene,set,pose,low) {
    // Base the detail level on the cover scale, never on the moving grip.
    const base = ctx.getTransform();
    const small = Math.hypot(base.a,base.b)*Math.hypot(pose.coat[0],pose.coat[1]) < .53;
    for (let i=set.tails.length-1;i>=0;i--) layer(ctx,set.tails[i],pose.tails[i],small);
    set.arms.upper(ctx,pose.arms[0]);
    layer(ctx,set.coat,pose.coat,small);
    // These straps disappear under the moving sleeve on the way to the bag.
    const underSleeve=scene==='film'||scene==='sakura';
    if (underSleeve) strap(ctx,scene,pose);
    set.arms.upper(ctx,pose.arms[1]);
    layer(ctx,set.face,pose.head,small);
    heroPortrait[scene].expression(ctx,pose.time,low,pose,set.face);
    if (!low && pose.ready>.65) {
      // Contact shadow just under the camera body when it meets the cheek.
      ctx.save();
      ctx.transform(...pose.head);
      ctx.clip(headShapes[scene].edge,'evenodd');
      ctx.setTransform(base);
      ctx.globalAlpha *= step(.65,1,pose.ready);
      ctx.translate(4,5);
      layer(ctx,set.shadow,pose.hands,small);
      ctx.restore();
    }
    if (!underSleeve) strap(ctx,scene,pose);
    if (!low) {
      // Cast the shadow of the grip onto the clothes only.
      ctx.save();
      ctx.transform(...pose.coat);
      ctx.clip(torsoShapes[scene].edge,'evenodd');
      ctx.setTransform(base);
      ctx.translate(6+pose.ready*4,8+pose.ready*7);
      ctx.transform(...pose.hands);
      stamp(ctx,set.shadow,small);
      ctx.restore();
    }
    for (const arm of pose.arms) set.arms.forearm(ctx,arm);
    ctx.save();
    ctx.transform(...pose.hands);
    stamp(ctx,set.hand,small);
    set.shutter(ctx,pose.press);
    ctx.restore();
  }

  window.createStage = scene => {
    const image = new Image();
    image.src = 'assets/'+(names[scene] || scene)+'.webp';
    let set;
    return {
      whenLoaded(fn) { image.onload=fn; },
      pose(time,age,frame,take) { return pose(scene,time,age,frame,take); },
      frame(height,y,x) {
        const k=height/724;
        return [framing[0]*k,0,0,framing[0]*k,x-237*k,y+framing[5]*k];
      },
      prepare(time,age,frame,take) {
        if (!set && image.complete && image.naturalWidth) set = layers(scene,image);
        return set && pose(scene,time,age,frame,take);
      },
      background(ctx) { layer(ctx,set.background); },
      actor(ctx,pose,low) { draw(ctx,scene,set,pose,low); },
      release() {
        image.onload=null;
        if (set) for (const part of [set.background,set.coat,set.face,set.hand,set.shadow,...set.tails]) {
          part.img.width=0;
          if (part.half) part.half.width=0;
        }
        set = null;
      }
    };
  };
})();

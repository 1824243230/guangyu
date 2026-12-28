// Hand-drawn accents in the right-hand 972 × 724 crop of each cover.
// Each lock is a cubic from root to tip. Negative widths denote the backlit left edge.
(() => {
  'use strict';
  const gold = '#ffe39c';
  const covers = {
    summer: {
      pin: [446,129,502,150, 453,155,494,123],
      hair: ['#182e54','#2f4b7a','#87bce6','#fff9eb'],
      locks: [
        [506,95, 624,165, 721,24, 804,106, 8],
        [222,113, 113,185, 91,270, 171,254, -5],
        [587,179, 672,237, 761,218, 744,306, 11],
        [539,122, 672,202, 771,62, 793,172, 3],
        [584,283, 626,398, 702,334, 679,308, 5],
        [308,26, 248,33, 157,4, 161,88, -2.5]
      ],
      trim: [619,460, 701,467, 788,378, 837,461], light: '#c5f5ff'
    },
    sakura: {
      pin: [429,125,493,140, 441,151,479,114],
      hair: ['#252847','#494868','#e7afce','#fff0da'],
      locks: [
        [479,34, 588,114, 703,-7, 748,94, 7],
        [212,117, 112,178, 79,274, 145,267, -6],
        [589,152, 668,163, 776,213, 709,286, 9],
        [563,87, 666,152, 745,74, 780,162, 3.5],
        [199,236, 136,301, 168,371, 210,356, -3.5],
        [603,220, 692,297, 651,340, 627,319, 4]
      ],
      charm: [566,163,113,.54,'#ff95bf'],
      trim: [348,502, 423,428, 556,337, 643,448], light: '#ffcfbd'
    },
    galaxy: {
      pin: [461,123,510,154, 461,147,509,129],
      hair: ['#141852','#263889','#74eaff','#ecd9ff'],
      locks: [
        [544,95, 662,245, 760,90, 775,197, 10],
        [279,75, 183,146, 140,217, 204,224, -5],
        [570,231, 656,259, 661,202, 741,291, 7],
        [500,41, 573,57, 643,171, 736,94, 4],
        [254,213, 179,244, 158,311, 201,314, -4],
        [613,196, 697,200, 761,258, 711,302, 3]
      ],
      trim: [493,374, 583,363, 690,509, 722,481], light: '#75f6ff'
    },
    festival: {
      pin: [526,130,573,166, 524,157,575,138],
      hair: ['#1c163f','#372956','#ffb0bb','#ffdaa9'],
      locks: [
        [680,95, 782,221, 885,180, 879,90, 9],
        [373,101, 264,191, 252,249, 293,248, -4],
        [750,254, 831,267, 892,318, 838,373, 8],
        [691,134, 821,268, 895,148, 902,242, 4],
        [334,247, 219,301, 227,382, 259,365, -5],
        [638,329, 749,478, 792,333, 769,317, 4]
      ],
      charm: [694,248,116,.34,gold],
      trim: [385,457, 441,383, 571,398, 626,464], light: '#ffc18e'
    },
    snow: {
      pin: [442,118,502,133, 455,144,492,105],
      hair: ['#152344','#334875','#adc9fa','#fff6ee'],
      locks: [
        [471,83, 643,154, 728,4, 789,109, 7],
        [238,90, 185,142, 92,203, 159,243, -5],
        [552,154, 669,213, 769,128, 760,239, 11],
        [578,113, 703,85, 742,205, 803,139, 3],
        [601,216, 729,283, 724,217, 757,237, 4],
        [185,224, 147,299, 185,337, 212,327, -3]
      ],
      trim: [341,406, 470,359, 583,314, 689,368], light: '#e2faff'
    },
    maple: {
      pin: [427,113,475,149, 430,139,476,124],
      hair: ['#2c2131','#433a4c','#efae66','#fff4bf'],
      locks: [
        [495,46, 583,147, 674,28, 687,119, 7],
        [283,37, 159,73, 111,192, 170,204, -5],
        [610,169, 694,216, 737,269, 672,313, 9],
        [591,174, 661,178, 677,251, 717,220, 3.5],
        [218,198, 145,242, 136,305, 186,308, -4],
        [502,304, 552,410, 641,350, 612,326, 4]
      ],
      charm: [580,223,80,.3,'#ffab3d'],
      trim: [283,481, 357,396, 470,331, 532,407], light: '#ffe798'
    },
    neon: {
      pin: [411,115,476,149, 416,144,475,117],
      hair: ['#161341','#302461','#ff70db','#65f3ff'],
      locks: [
        [468,28, 541,110, 660,97, 670,202, 8],
        [243,46, 177,95, 93,191, 130,227, -3.8],
        [539,142, 621,189, 751,212, 700,298, 9],
        [566,127, 636,192, 667,142, 716,199, 3],
        [201,193, 122,298, 164,343, 202,330, -3],
        [570,233, 611,259, 659,334, 618,345, 5]
      ],
      trim: [465,379, 560,343, 663,337, 721,372], light: '#ff99ea'
    },
    film: {
      pin: [408,131,461,149, 414,155,449,123],
      hair: ['#24202a','#453e46','#cf9e74','#ffdfac'],
      locks: [
        [483,150, 554,214, 603,119, 640,204, 6],
        [225,115, 112,221, 123,278, 161,292, -4],
        [544,190, 632,227, 650,295, 593,311, 6],
        [512,269, 565,350, 627,290, 646,312, 4],
        [205,170, 116,257, 118,167, 119,155, -3],
        [533,298, 573,364, 606,316, 607,306, 3]
      ],
      trim: [170,111, 229,42, 332,76, 432,99], light: gold
    }
  };

  // Root and root tangent stay attached. A transverse wave reaches the free end last.
  function lock(ctx, path, palette, phase, wind, low) {
    const [x,y, a,b, c,d, e,f, width] = path;
    const side = Math.sign(width);
    const sway = Math.sin(phase) + .31 * Math.sin(phase * 1.74 + 1.2);
    const delay = Math.sin(phase - .9) + .28 * Math.sin(phase * 1.74 - .4);
    const u = side * (.084 * sway - wind * .135);
    const v = side * (.163 * delay - wind * .228);
    const mx = c - (d - y) * u, my = d + (c - x) * u;
    const tx = e - (f - y) * v, ty = f + (e - x) * v;

    // Approximate normals at the two handles form a shaded, tapering spindle.
    const s = width * .97 / Math.max(1, Math.hypot(a - x, b - y));
    const h = width * .47 / Math.max(1, Math.hypot(tx - a, ty - b));
    const ax = (b - y) * s, ay = (x - a) * s;
    const bx = (ty - b) * h, by = (a - tx) * h;
    const [shadow,body,rim,sun] = palette;
    const highlight = side < 0 ? sun : rim;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.bezierCurveTo(a + ax,b + ay, mx + bx,my + by, tx,ty);
    ctx.bezierCurveTo(mx - bx,my - by, a - ax,b - ay, x,y);
    if (!low && Math.abs(width) > 4) {
      const color = ctx.createLinearGradient(x,y,tx,ty);
      color.addColorStop(0,shadow + '00');
      color.addColorStop(.28,side < 0 ? sun : body);
      color.addColorStop(.74,side < 0 ? sun : shadow);
      color.addColorStop(1,highlight + 'a0');
      ctx.fillStyle = color;
    } else ctx.fillStyle = side < 0 ? sun : body;
    ctx.globalAlpha = side < 0 ? .7 : .91;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.bezierCurveTo(a + ax,b + ay,mx + bx,my + by,tx,ty);
    ctx.bezierCurveTo(mx + bx*.36,my + by*.36,a + ax*.76,b + ay*.76,x,y);
    ctx.fillStyle = highlight;
    ctx.globalAlpha = Math.min(1,.64 + .12*sway + wind*.16);
    ctx.fill();
  }

  function gleam(ctx, x, y, r, color, alpha, low) {
    if (alpha < .03) return;
    if (!low) {
      const halo = ctx.createRadialGradient(x,y,0,x,y,2.1*r);
      halo.addColorStop(0,color);
      halo.addColorStop(1,color + '00');
      ctx.globalAlpha = .62 * alpha;
      ctx.fillStyle = halo;
      ctx.fillRect(x-2.1*r,y-2.1*r,4.2*r,4.2*r);
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#fffef5';
    ctx.beginPath();
    ctx.moveTo(x-r,y);
    ctx.quadraticCurveTo(x,y,x,y-1.26*r);
    ctx.quadraticCurveTo(x,y,x+r,y);
    ctx.quadraticCurveTo(x,y,x,y+1.26*r);
    ctx.quadraticCurveTo(x,y,x-r,y);
    ctx.fill();
  }

  function glint(ctx, cover, t, wind, low) {
    // The two strokes of each enamel hairpin are measured separately.
    const sweep = ((t + .21) % 5.4) * 1.46;
    const pin = cover.pin;
    for (let i = 0; i < 8; i += 4) {
      const p = sweep - i * .063;
      if (p < 0 || p > 1) continue;
      const x = pin[i] + (pin[i+2] - pin[i]) * p;
      const y = pin[i+1] + (pin[i+3] - pin[i+1]) * p;
      const strength = Math.sin(Math.PI * p);
      gleam(ctx,x,y,(i ? 7 : 12) * strength,gold,strength,low);
    }
    if (wind > .03) gleam(ctx,pin[6],pin[7],14 * wind,gold,wind,low);
  }

  function seam(ctx, cover, t) {
    // A short travelling glint follows the stitched edge of the clothing.
    const q = ((t + 3.68) % 5.4) * .49;
    if (q > 1) return;
    const path = cover.trim;
    const at = (u,i) => {
      const v = 1-u;
      return v*v*v*path[i] + 3*v*v*u*path[i+2] + 3*v*u*u*path[i+4] + u*u*u*path[i+6];
    };
    const pulse = Math.sin(q * Math.PI);
    ctx.strokeStyle = '#fffefb';
    ctx.lineWidth = 2.8;
    for (let j=1; j<=8; j++) {
      const a = q - .013*j;
      if (a < 0) break;
      ctx.globalAlpha = pulse * (9-j) / 10;
      ctx.beginPath();
      ctx.moveTo(at(a,0),at(a,1));
      ctx.lineTo(at(a+.014,0),at(a+.014,1));
      ctx.stroke();
    }
    gleam(ctx,at(q,0),at(q,1),11,cover.light,pulse,false);
  }

  function pendant(ctx, [x,y,length,angle,color], t, wind, low) {
    // Three short lengths of chain with successively delayed motion and a leaf charm.
    for (let i=0; i<3; i++) {
      const phase = t*2.5 - i*.32;
      const a = angle + .13*Math.sin(phase) + .044*Math.sin(phase*1.61) + wind*.29;
      ctx.beginPath();
      ctx.moveTo(x,y);
      x += Math.sin(a) * length*.27;
      y += Math.cos(a) * length*.27;
      ctx.lineTo(x,y);
      ctx.globalAlpha = .91;
      ctx.strokeStyle = gold;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = i === 1 ? color : gold;
      ctx.beginPath();
      ctx.arc(x,y,i === 1 ? 4 : 2.4,0,Math.PI*2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(-angle - .2*Math.sin(2.5*t-1.1) - .36*wind);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.bezierCurveTo(-6,5,-9,15,0,22);
    ctx.bezierCurveTo(9,15,6,5,0,0);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.quadraticCurveTo(-4,8,0,19);
    ctx.strokeStyle = '#fff4e0';
    ctx.stroke();
    gleam(ctx,-2,10,9,gold,Math.max(0,Math.sin(t*2.5 - .6))**6,low);
    ctx.restore();
  }

  // Rainwater gathers on the vinyl seam before falling away from the hood.
  function droplet(ctx, t) {
    const age = (t + .9) % 3.6;
    if (age > 1.9) return;
    const roll = Math.min(1, age / 1.45) ** 2;
    const fall = Math.max(0, age - 1.45) ** 2;
    const x = 719 - 12*roll - 32*fall;
    const y = 376 + 45*roll + 1110*fall;
    ctx.globalAlpha = Math.min(1,age*3,(1.9-age)*4);
    ctx.beginPath();
    ctx.ellipse(x,y,3.3,4 + 21*fall,.17,0,Math.PI*2);
    ctx.fillStyle = '#b6eaff99';
    ctx.fill();
    ctx.strokeStyle = '#ffc9fd';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = 'white';
    ctx.beginPath();
    ctx.arc(x-1,y-1.5,1.5,0,Math.PI*2);
    ctx.fill();
  }

  window.drawBreeze = (ctx,scene,t,wind=0,low=false,pose) => {
    const cover = covers[scene];
    if (!cover) return;
    ctx.save();
    ctx.translate(1200,0);
    if (pose && pose.ready > 0) {
      // Wind-blown strands and reflections pass behind the raised camera.
      const outside = new Path2D();
      outside.rect(-1200,0,2172,724);
      outside.addPath(gripShapes[scene].edge,new DOMMatrix(pose.hands));
      ctx.clip(outside,'evenodd');
    }
    ctx.lineCap = 'round';
    ctx.save();
    if (pose) ctx.transform(...pose.head);
    const phase = 1.93*t + .45*Math.sin(t*.83);
    const trail = pose?.hair || 0;
    for (let i=0; i<(low ? 3 : cover.locks.length); i++) {
      const strand = cover.locks[i];
      const drag = Math.sign(strand[8]) * (.58+.09*(i%3)) * trail;
      lock(ctx,strand,cover.hair,phase - i*.52,wind+drag,low);
    }
    if (cover.charm) pendant(ctx,cover.charm,t,wind+.82*trail,low);
    if (scene === 'film') gleam(ctx,492,101,10,gold,Math.max(0,Math.sin(t*1.55))**6,low);
    glint(ctx,cover,t,wind,low);
    if (!low && scene === 'film') seam(ctx,cover,t);
    ctx.restore();
    ctx.save();
    if (pose) ctx.transform(...pose.coat);
    if (!low && scene !== 'film') seam(ctx,cover,t);
    ctx.restore();
    if (pose) ctx.transform(...(pose.tails[0] || pose.coat));
    if (scene === 'summer') {
      // The narrow selvedge lifts a little more than the broad sailor scarf.
      lock(ctx,[563,450,634,538,752,428,818,493,10],
        ['#173879','#2e74ce','#9adfff'],phase*.82,wind*.76,low);
    } else if (scene === 'snow') {
      const yarn = ['#47618b','#809ed1','#d6edff'];
      lock(ctx,[801,526,877,465,922,575,968,512,5],yarn,phase,wind,low);
      lock(ctx,[792,550,859,545,897,654,945,599,4],yarn,phase-.7,wind,low);
    } else if (scene === 'galaxy') {
      gleam(ctx,394,607,14,cover.light,Math.max(0,Math.cos(t*1.63))**6,low);
    } else if (scene === 'neon' && !low) {
      droplet(ctx,t);
    }
    ctx.restore();
  };
})();

// Extend the garment in the local 972 × 724 artwork coordinates. The coat
// sprite is prepared only once, with the moving arms in separate layers.
(() => {
  'use strict';
  const tau = Math.PI * 2;
  const path = d => new Path2D(d);

  // Cut the outer seams once, from the front shoulder to the back. The yoke
  // extends them around the painted collar, and the bridge closes the lower
  // panel underneath it. Both layers must meet along the very same curve.
  const form = {
    summer: {
      sides:`M324 501 C278 575 214 609 217 691 C218 748 248 778 250 821
        Q258 879 271 927 Q258 947 268 974 Q222 1065 197 1171 L176 1308 H651
        C625 1133 555 1030 534 949 Q544 925 537 906 C571 793 608 611 563 499`,
      yoke:'Q657 469 629 384 L351 335 Z',
      bridge:'Q529 431 463 427 Q372 425 324 501Z',
      join:[557,622],
      swatch:[362,523,102,92],
      colors:['#fffefd','#f4f4fc','#d2daf5','#a5b7de','#7489ba']
    },
    sakura: {
      sides:`M373 451 C288 526 237 573 234 657 Q234 718 251 777
        Q257 804 250 827 L254 849 C227 959 213 1121 225 1308H639
        C642 1101 592 984 569 853 Q578 833 572 801 Q604 638 595 528`,
      yoke:'Q610 505 656 439 L605 355 H403 Z',
      bridge:'L464 486 L373 451Z',
      join:[637,694],
      swatch:[482,490,121,123],
      colors:['#ffeddb','#ffbec3','#f099ab','#d57794','#a44971']
    },
    galaxy: {
      sides:`M255 466 C197 555 170 633 197 730 Q234 827 222 864
        L218 884L227 904 Q226 954 209 985 L202 1014Q209 1036 228 1043
        L211 1118 L180 1308H654L590 1097Q613 1070 599 1042
        L602 1001 Q566 899 592 792 Q614 690 580 558`,
      yoke:'C634 558 691 527 712 493L736 445L725 310H205L215 450Z',
      bridge:'L320 507Z',
      join:[613,710],
      swatch:[461,482,88,131],
      colors:['#fff2fe','#d5baff','#9d9df4','#6661ba','#333674']
    },
    festival: {
      sides:`M352 482 C256 554 224 628 238 726 L254 856
        Q246 876 252 900 Q228 983 236 1081 L241 1308H644
        C649 1097 580 1007 573 900 L573 859Q603 720 593 551`,
      yoke:'Q626 506 650 458 L561 369 L395 398Z',
      bridge:'L458 504Z',
      join:[661,720],
      swatch:[374,490,104,125],
      colors:['#9b75a3','#453983','#2d2d69','#1f2050','#141234']
    },
    snow: {
      sides:`M240 465 C180 555 177 659 212 759Q245 838 239 875
        Q236 928 220 971 Q191 1071 148 1308 H672L649 1157
        C639 1053 577 962 603 870 Q667 728 642 590`,
      yoke:'C647 542 681 549 702 519L717 465V275H245L220 436Z',
      bridge:'L349 511Z',
      join:[610,715],
      swatch:[460,515,145,123],
      colors:['#fffaef','#fff5f0','#e0e5f3','#b8c5dd','#8996b6']
    },
    maple: {
      sides:`M251 416 C176 520 160 574 186 686L207 793 Q199 815 205 833
        C173 953 184 1080 214 1308H585 Q585 1025 494 832 Q501 808 495 788
        Q520 605 506 482`,
      yoke:'L542 421 L530 335 H268Z',
      bridge:'L297 481 Z',
      join:[617,696],
      swatch:[391,472,114,97],
      colors:['#ffe1a0','#ed8834','#ca5521','#9e3719','#63221c']
    },
    neon: {
      sides:`M289 492 C220 592 167 641 193 742Q222 814 207 873
        L202 903 L212 922 Q203 985 180 1041 L191 1072 L153 1196 L145 1308
        H663 L635 1127 L620 1031 Q583 950 594 881 Q644 716 599 563`,
      yoke:'C647 564 686 548 704 513L735 344L448 321 L292 390Z',
      bridge:'L331 548Z',
      join:[608,714],
      swatch:[398,525,103,147],
      colors:['#8fcdff','#686eb6','#454887','#282652','#151339']
    },
    film: {
      sides:`M291 450 Q190 558 221 708 L236 834 Q251 892 245 913 L252 965
        C206 1042 194 1145 182 1308H622 Q597 1044 513 943
        Q527 917 518 892 Q556 673 549 510`,
      yoke:'Q547 440 508 363 L435 297L300 347Z',
      bridge:'L383 458Z',
      join:[587,704],
      swatch:[443,489,121,154],
      colors:['#fffbde','#fce2bc','#e5c4a4','#c29c79','#8b6146']
    }
  };

  // Reflect each small material sample at the edges so the weave can repeat
  // without rectangular seams, then use it at low opacity over the folds.
  function fabricPattern(ctx, art, [x,y,w,h]) {
    const tile=document.createElement('canvas');
    tile.width=2*w;
    tile.height=2*h;
    const t=tile.getContext('2d');
    t.drawImage(art,x+76,y,w,h,0,0,w,h);
    t.setTransform(-1,0,0,1,2*w,0);
    t.drawImage(tile,0,0,w,h,0,0,w,h);
    t.setTransform(1,0,0,-1,0,2*h);
    t.drawImage(tile,0,0,2*w,h,0,0,2*w,h);
    const pattern=ctx.createPattern(tile,'repeat');
    tile.width=0;
    return pattern;
  }

  function finishWaist(scene, ctx, source) {
    const spec=form[scene];
    if (!spec) return;
    const art=source.canvas || source;
    const body=path(spec.sides+spec.bridge);
    const texture=fabricPattern(ctx,art,spec.swatch);
    const [rim,lit,mid,dark,ink]=spec.colors;
    function ramp(x1,y1,x2,y2,...colors) {
      const g=ctx.createLinearGradient(x1,y1,x2,y2);
      colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
      return g;
    }
    function fill(d,color) {
      ctx.fillStyle=color;
      ctx.fill(typeof d==='string'?path(d):d);
    }
    function line(d,color,width=1.9,dash) {
      ctx.lineWidth=width;
      ctx.strokeStyle=color;
      if (dash) ctx.setLineDash(dash);
      ctx.stroke(typeof d==='string'?path(d):d);
      if (dash) ctx.setLineDash([]);
    }
    function panel(d,color,edge=ink,width=2.4) {
      fill(d,color);
      line(d,edge,width);
    }
    function within(d,draw) {
      ctx.save();
      ctx.clip(typeof d==='string'?path(d):d);
      draw();
      ctx.restore();
    }
    function wash(d,opacity=.17,pattern=texture) {
      ctx.save();
      ctx.globalAlpha=opacity;
      fill(d,pattern);
      ctx.restore();
    }
    function stud(x,y,r,ring,metal,light) {
      const disk=path('');
      disk.ellipse(x,y,r*.82,r,0,0,tau);
      panel(disk,ramp(x-r,y-r,x+r,y+r,ring,metal,light,ring),ring,1.7);
      line('M'+(x-r*.44)+' '+y+'q0 '+(-r*.61)+' '+(r*.5)+' '+(-r*.65),light,r*.18);
    }
    function strap(d,w,color,edge,light) {
      line(d,'#180f3555',w+6);
      line(d,edge,w+2);
      line(d,light,w);
      line(d,color,w-3);
      line(d,light,1.4,[1,6]);
    }
    function flower(x,y,r,pigment,center,turn=0,petals=5) {
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(turn);
      ctx.scale(r,r*.89);
      for (let i=0;i<petals;i++) {
        ctx.rotate(tau/petals);
        const petal='M0 0 C-.35 -.26 -.49 -.79 -.15 -1L0 -.9L.15 -1 C.48 -.83 .29 -.24 0 0Z';
        fill(petal,pigment);
        line(petal,center+'66',.018);
        line('M0 0Q-.061 -.31 .04 -.65 M.04 -.12L.164 -.37',center+'a6',.026);
        fill('M-.046 -.28a.04 .05 0 1 0 .08 0a.04 .05 0 1 0 -.08 0',center);
      }
      ctx.restore();
    }
    function blossomSpray(x,y,scale,angle,pigment,center) {
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      ctx.scale(scale,scale);
      line('M0 0 Q68 -16 93 -104 Q109 -157 166 -166 M65 -54Q80 -94 53 -125 M89 -99Q129 -95 166 -122',center+'bf',2);
      fill('M72 -68 Q26 -60 18 -96Q54 -96 72 -68 M97 -117Q74 -156 97 -183Q116 -164 97 -117 M128 -103Q179 -65 211 -100Q163 -114 128 -103',center+'96');
      flower(65,-113,32,pigment,center,.29);
      flower(110,-78,22,pigment,center,.85);
      flower(149,-137,34,pigment,center,-.34);
      flower(183,-158,14,pigment,center,1);
      flower(54,-39,15,pigment,center,.56);
      ctx.restore();
    }

    // Preserve the detailed upper part while cropping away the forearm and
    // the old resting cuffs. Replace the join before returning it to the rig.
    const upper=document.createElement('canvas');
    upper.width=ctx.canvas.width;
    upper.height=724-201;
    const shoulder=upper.getContext('2d');
    shoulder.drawImage(ctx.canvas,0,0);
    shoulder.translate(76,-201);
    shoulder.globalCompositeOperation='destination-in';
    shoulder.fill(path(spec.sides+spec.yoke));
    shoulder.globalCompositeOperation='destination-out';
    const [start,end]=spec.join;
    const fade=shoulder.createLinearGradient(0,start,0,end);
    fade.addColorStop(0,'#0000');
    fade.addColorStop(1,'#000');
    shoulder.fillStyle=fade;
    shoulder.fillRect(-76,start,upper.width,724-start);
    if (scene==='summer') {
      // The original sailor cuff and the broad flap behind it would form
      // a second set of sleeve stripes when the upper arm pivots away.
      const oldFlap=shoulder.createLinearGradient(0,439,0,499);
      oldFlap.addColorStop(0,'#0000');
      oldFlap.addColorStop(1,'#000');
      shoulder.fillStyle=oldFlap;
      shoulder.fillRect(444,439,256,282);
    } else if (scene==='maple' || scene==='sakura') {
      // The original kimono sleeve crossed over the obi. Expose the sash
      // all the way round the side, leaving the bow at the back intact.
      const maple=scene==='maple';
      const sleeve=shoulder.createLinearGradient(0,maple?511:550,0,maple?568:623);
      sleeve.addColorStop(0,'#0000');
      sleeve.addColorStop(1,'#000');
      shoulder.fillStyle=sleeve;
      shoulder.fill(maple ? path('M337 511H535L552 620L554 734H335Z')
        : path('M404 550H639L667 672L667 745H369Z'));
    }
    ctx.save();
    ctx.globalCompositeOperation='source-over';
    ctx.globalAlpha=1;
    ctx.clearRect(-76,201,ctx.canvas.width,ctx.canvas.height);
    ctx.lineJoin='round';
    ctx.lineCap='round';

    // The collar, blouse and gathered front pleats of the school uniform.
    function summer() {
      fill('M120 407H650V1320H120Z',ramp(151,717,606,810,rim,lit,mid,dark,ink));
      fill('M276 543Q337 473 413 438Q365 509 317 613L350 585Q270 638 229 745L233 604Z','#ffffffa4');
      fill('M540 461Q570 590 488 743Q519 677 498 669L558 534Z','#bbc9ee93');
      fill('M136 609L230 628Q175 770 292 899Q189 823 163 798Z','#fffdfb');
      fill('M164 704Q253 819 340 781Q250 841 190 788Z','#b1c5ed99');
      fill('M195 782Q265 838 367 812L457 703L399 839Q284 904 341 953L246 963Q303 904 320 844Z','#8298c961');
      fill('M376 747Q510 715 565 631L523 804L544 773Q506 904 417 934L477 843Q396 883 337 880Q398 847 436 768Z','#405ea456');
      fill('M195 905Q288 950 459 913L274 965L213 952Z','#ffffff89');
      line('M188 795Q241 836 282 821M219 921Q255 938 289 946M495 911Q548 891 579 837',ink+'ab');
      wash(body,.12);
      // The lens strap is secured through the original rectangular buckle.
      strap('M353 486Q308 558 295 650',19,'#30394c','#182239','#8794ac');
      const clasp='M296 594L320 600L312 629L288 623Z';
      line(clasp,'#1b243b',8);
      line(clasp,'#aab7c4',4);
      line('M295 594L318 599','#fff9eb',2.5);
      line('M288 645L305 649','#8493b3',2,[2,3]);
      // Deep blue pleats open below the tucked hem.
      panel('M167 955Q387 997 602 921L718 1338H107Z',
        ramp(172,1029,663,1039,'#56699e','#273d79','#243b76','#173069','#142048'),'#1f315d');
      for (const [x,y,fan] of [[218,967,-42],[266,972,-22],[333,973,-6],[406,963,25],[480,953,60],[550,943,76]]) {
        ctx.save();
        ctx.translate(x,y);
        ctx.transform(1,0,fan/342,1,0,0);
        fill('M-17 0Q-24 99 -32 394L14 394Q0 202 0 0Z','#080e406b');
        fill('M0 0Q7 82 28 394H66Q42 182 20 0Z','#8ebaff32');
        line('M0 0Q-3 109 11 394','#11193e9e',2);
        ctx.restore();
      }
      panel('M185 915Q339 958 587 896L575 960Q399 1029 196 969Z',
        ramp(193,943,562,935,'#faf9ff','#d6e3ff','#91abd9'),ink);
      line('M204 936Q379 979 581 917M204 954Q375 997 581 934','#315aa7',7);
      line('M207 943Q389 986 582 924','#7eb3fe',3);
    }

    // The obi wraps around the waist underneath the near arm. Match the
    // embroidered silk to the sash and the knot visible in the base painting.
    const kimono={
      sakura:{x:232,y:651,width:353,depth:157,right:695,
        silk:['#fff6dc','#fdd2b8','#d79699','#ac6978'],cord:'#c54869',shine:'#ffe5dc',
        motif:'#ffede7e6',stamen:'#ca774f',swatch:[672,587,69,88]},
      festival:{x:232,y:716,width:355,depth:157,right:713,
        silk:['#fff2c3','#ffd6a1','#cf9382','#7b516c'],cord:'#b44759',shine:'#ffc490',
        motif:'#c3b8f8e6',stamen:'#ffbf90',swatch:[544,625,83,70]},
      maple:{x:179,y:622,width:329,depth:161,right:608,
        silk:['#c65532','#992725','#771925','#50101b'],cord:'#d59453',shine:'#fff0c4',
        motif:'#ffebc7de',stamen:'#e7aa54',swatch:[548,562,69,87]}
    };
    function obiBow(o) {
      const {right,silk}=o;
      const maple=scene==='maple';
      const start=maple?629:662;
      const length=maple?141:205;
      const material=fabricPattern(ctx,art,o.swatch);
      ctx.save();
      ctx.translate(right,start);
      // The folded loops sit behind the back seam, clear of the moving elbow.
      ctx.scale(.79,length/225);
      const wing='M-225 76C-169 -36 -86 -136 -56 -121 Q1 -94 6 -49 Q12 -13 -25 39Z';
      panel(wing,ramp(-185,45,-52,-82,silk[3],silk[2],silk[1],silk[0]),silk[3]);
      wash(wing,.46,material);
      within(wing,()=>{
        fill('M-195 51Q-125 -58 11 -62Q-89 -31 -80 32Z',silk[3]+'82');
        line('M-138 -16Q-58 -72 6 -57',silk[0],4);
        line('M-137 -11Q-58 -66 6 -52',silk[1],2);
        line('M-118 -115Q-48 -66 -6 -64',silk[2],8);
        line('M-125 -117Q-49 -70 -2 -68',silk[0],4);
        flower(-66,-21,22,silk[0]+'bf',silk[2],.7);
        flower(-96,-51,13,silk[1],silk[3],.2);
      });
      const knot='M-179 4L-22 5Q11 29 -3 88Q22 140 -13 199Q-85 180 -177 192L-221 131Z';
      panel(knot,ramp(-178,88,2,120,silk[3],silk[1],silk[0],silk[2]),silk[3]);
      wash(knot,.48,material);
      within(knot,()=>{
        fill('M-169 26Q-56 63 2 16L-14 82Q-71 72 -164 50Z',silk[3]+'91');
        panel('M-132 35Q-32 38 24 113Q-78 99 -136 140Z',
          ramp(-127,56,-34,131,silk[2],silk[0],silk[1]),silk[3]);
        fill('M-160 76Q-64 118 8 117Q-57 130 -117 158Z',silk[3]+'96');
        line('M-151 96Q-72 175 -6 181M-77 37Q-23 54 -5 86',silk[0],3);
        flower(-47,132,25,silk[0]+'b8',silk[2],.7);
        flower(-22,153,14,silk[0]+'b8',silk[2],-.32);
      });
      const loop='M-174 -7Q-45 -68 -4 -45 Q15 -36 9 2Q11 33 -17 77Q-105 36 -179 78Z';
      panel(loop,ramp(-90,-45,-51,67,silk[2],silk[0],silk[1],silk[2]),silk[3]);
      wash(loop,.32,material);
      within(loop,()=>{
        fill('M-163 30Q-70 -11 5 18L10 -12Q-18 -36 -163 30Z',silk[3]+'55');
        line('M-154 20Q-59 -26 9 -9',silk[0],4);
        line('M-158 42Q-53 9 -13 61',silk[3]+'9e',2);
        flower(-36,-22,16,silk[0],silk[2],.23);
        flower(-68,-6,11,silk[0],silk[2],.91);
      });
      ctx.restore();
    }
    function robe(o) {
      const {x,y,width,depth,silk,cord,shine,motif,stamen}=o;
      const maple=scene==='maple', night=scene==='festival';
      const center=x+width*.48, base=y+depth;
      fill('M95 480H725V1325H95Z',ramp(x,840,x+width,850,rim,lit,mid,dark,ink));
      if (maple) blossomSpray(363,630,.8,.16,motif,stamen);
      if (scene==='sakura') blossomSpray(472,662,.76,.21,motif,stamen);
      fill('M155 765Q438 798 620 743L649 890Q347 934 159 813Z',ink+'98');
      ctx.save();
      ctx.translate(x,base);
      const front='M-66 -27L151 -20Q74 133 167 574H-76Z';
      panel(front,ramp(1,65,163,70,lit,rim,mid),ink);
      fill('M134 -16Q101 46 32 54Q131 64 78 184Q124 138 117 269L138 301Z',ink+'47');
      line('M153 -35Q59 62 132 500',rim+'ba',4);
      fill('M115 522Q133 102 211 -58Q131 232 172 529Z',rim+'56');
      fill('M181 -16Q287 28 402 -14L404 60Q312 29 235 173L269 68Z',ink+'55');
      fill('M389 51Q319 221 431 522L474 522Q415 306 465 130Z',ink+'61');
      // Falling sprays and embroidered hems on the two crossed skirt panels.
      for (const [u,v,s,a] of [[46,228,.81,-.4],[224,213,.88,.32],[222,397,1.23,-.28],[456,302,.84,-.97],[104,552,.94,.04]]) {
        blossomSpray(u,v,s,a,motif,stamen);
      }
      if (maple) {
        fill('M-35 200Q116 210 459 41L493 177Q155 368 -7 338Z','#ffe8bfda');
        line('M-14 320Q157 334 473 169','#fbf0c6ba',5);
        blossomSpray(164,298,1.06,.67,'#ab401cd9','#c58f51');
        flower(238,231,31,'#d35822','#783926',.84);
        flower(97,288,38,'#c44b19','#9c5527');
      } else if (night) {
        line('M50 478Q101 160 402 47Q358 113 314 204M221 527Q170 375 449 223',stamen+'ac',3);
        flower(160,111,41,'#ede2face',stamen);
        flower(91,331,32,'#a3a7ec',stamen);
      } else {
        line('M46 -32Q83 223 368 340M425 86Q258 279 311 576','#ffeed27a',4);
        flower(282,110,44,'#fff5eaad',stamen,.45);
      }
      ctx.restore();
      wash(body,night ? .16 : .11);

      ctx.save();
      ctx.translate(x,y);
      ctx.scale(width/435,depth/184);
      fill('M-30 116Q204 202 455 149V221Q232 226 -17 185Z',ink+'94');
      const band='M-30 -1Q71 -8 174 12Q340 32 472 -23L469 165Q397 186 318 190Q104 207 -25 170Z';
      panel(band,ramp(-15,115,433,84,...silk),silk[3],3);
      within(band,()=>{
        wash(band,.38,fabricPattern(ctx,art,o.swatch));
        line('M-16 27Q226 75 463 5M-14 158Q245 201 440 149',silk[3]+'ae',3);
        line('M-18 155Q245 197 445 146',silk[0],4);
        fill('M124 187Q218 142 250 78Q214 157 311 168L368 214Z',silk[3]+'51');
        for (let i=0;i<7;i++) {
          const u=37+58*i;
          flower(u,128+14*Math.sin(i*.8),14+4*Math.sin(i*2),silk[0]+'75',silk[2],.4*i);
        }
        if (night) blossomSpray(26,147,.73,.7,'#f4c9a9bd',silk[3]);
      });
      for (const v of (maple?[true]:[true,false])) {
        const cy=maple?73:(night?82:35);
        const d='M-18 '+(cy+(v?0:16))+'q235 55 487 -10';
        line(d,silk[3],maple?24:17);
        line(d,cord,maple?20:14);
        line(d,shine+'c9',maple?13:8);
        ctx.lineCap='butt';line(d,cord+'a6',maple?16:12,[2,5]);ctx.lineCap='round';
      }
      if (night) {
        flower(93,108,42,'#bc635a','#814038',.12);
        flower(93,108,26,'#fdb37c','#993e49',.72);
        stud(93,108,11,'#943224','#ffde85','#fff7da');
      }
      ctx.restore();
      if (scene==='sakura') {
        // The left and right ends of the leather harness slip behind the sleeve.
        strap('M244 669C224 777 254 857 290 857S367 795 393 649',15,'#7b4950','#4e2e3b','#d69b90');
      }
      line('M'+(center-70)+' '+(base+22)+'q65 14 162 -5',ink+'80',2.4);
    }

    function trousers(x,y,shade) {
      panel('M79 '+y+'Q386 '+(y+38)+' 739 '+(y-50)+'L767 1335H74Z',
        ramp(x,y,x+520,y,...shade),shade[2]);
      fill('M387 984Q412 1108 622 1055L526 1121Q462 1169 450 1307L354 1307Q389 1196 387 984Z','#0b0b2c52');
      line('M200 1056Q284 1191 606 1144M328 1127Q502 1222 621 1172',shade[0]+'6b',2.5);
      line('M303 1080Q288 1144 322 1313',shade[2],2.8);
    }
    function spaceBag() {
      strap('M506 456 Q614 480 654 687',37,'#35306d','#1a1b44','#847be1');
      const bag='M572 620Q635 597 664 651 Q707 738 723 785Q755 819 751 871L778 1031Q789 1094 753 1110Q647 1146 564 1117Z';
      panel(bag,ramp(606,821,759,821,'#171b4d','#484481','#252953','#141346'),'#191233',4);
      within(bag,()=>{
        panel('M685 668Q740 774 749 880L718 894Q720 792 658 708Z','#413990','#22204e');
        line('M715 772Q736 896 751 1099','#1e2558',12);
        line('M715 772Q736 896 751 1099','#a899fc',3,[2,5]);
        panel('M606 909Q697 901 776 868L788 1049Q705 1095 598 1075Z',
          ramp(634,908,777,976,'#492c87','#42479a','#2b255d'),'#12183a');
        line('M624 932Q704 918 774 887','#7cedfc',6);
        flower(714,985,23,'#998aff99','#e5dffe',.5,4);
      });
    }
    function galaxy() {
      fill('M90 520H712V1350H90Z',ramp(140,785,665,865,rim,lit,mid,dark,ink));
      fill('M110 845Q180 886 291 738L303 807Q249 864 129 934Z','#ffd3fa88');
      fill('M162 732Q199 766 319 737Q283 770 261 891Q260 764 190 799Z','#6345be81');
      fill('M320 778Q397 782 565 660Q482 761 515 794L543 789Q403 891 382 954Q412 863 323 912Z','#34257571');
      fill('M346 975Q433 931 551 867L482 944Q514 1031 686 994L658 1092L350 1089Z','#30206887');
      wash(body,.1);
      panel('M310 931Q390 932 594 811L630 959Q524 1008 329 1000Z',
        ramp(337,910,628,940,'#c6b3f4','#7268d0','#4a4295'),ink);
      line('M343 961Q512 910 608 838',ink,18);
      line('M343 957Q512 906 608 834','#8be7ff',6);
      line('M330 742Q422 772 510 697','#eda5ff97',5);
      trousers(161,1032,['#49488f','#22234d','#181332']);
      panel('M115 984Q355 1042 677 958L679 1050Q427 1125 127 1055Z',
        ramp(130,979,651,1012,'#c0a3ee','#7662ce','#463388'),ink);
      line('M134 1037Q331 1092 661 1024','#27246369',37,[2,6]);
      line('M153 1011Q360 1060 652 992','#a4ecff',8);
      line('M308 640Q243 828 287 1081','#262160',12);
      line('M308 640Q243 828 287 1081','#8feaff',6);
      line('M308 640Q243 828 287 1081','#d8f7ff',3,[2,5]);
      strap('M221 617Q211 771 173 848',18,'#2e2e78','#131d54','#766abd');
      strap('M391 639Q382 811 463 866Q544 908 636 811',23,'#242866','#1b174b','#7f73bd');
      flower(335,827,30,'#e5d9ff8a','#6363a6',.32,4);
      flower(361,787,13,'#fff0ffb4','#7564c9',.15,4);
    }

    function snow() {
      fill('M65 521H753V1350H65Z',ramp(135,809,704,847,rim,lit,mid,dark,ink));
      fill('M133 685Q145 726 211 784Q199 706 265 663L236 1194L181 1252Q239 912 133 685Z','#8693b46c');
      fill('M282 728Q405 849 626 741Q558 829 348 882L415 891Q353 923 240 1033L293 872Z','#7188b457');
      fill('M656 654Q651 878 412 1011L488 997L251 1155Q562 1096 680 1023Z','#6177a363');
      fill('M225 809Q313 815 441 711L330 813Q260 863 244 964Z','#ffffff91');
      fill('M383 1237Q673 1021 653 925L736 1311L344 1311Z','#6687a547');
      wash(body,.08);
      // Slanted pockets edged with piping and a white button placket.
      panel('M405 1112L624 959L640 1001Q571 1075 436 1144Z',
        ramp(498,1024,540,1086,'#9baaca','#e9eef5','#c9d1e6'),ink);
      line('M429 1125Q523 1077 631 982','#fff8ea',5);
      line('M254 718Q299 1014 244 1243M633 714Q577 931 673 1262',ink+'87',2.3);
      panel('M220 659Q280 879 184 1320H281Q363 909 270 635Z',
        ramp(165,794,286,784,'#babfda','#f5f3f5','#f9f7f3','#cbd2df'),ink);
      line('M237 658Q297 836 219 1312','#ffffffb6',4);
      for(const [x,y] of [[267,780],[278,885],[278,990],[269,1098],[247,1205]]) {
        stud(x,y,12,'#7a7190','#b0bdcd','#fffffb');
      }
      strap('M361 675Q277 944 149 1164',18,'#453446','#1d192b','#bfb1af');
      line('M293 827L318 841','#e9e6dd',5);
      line('M289 838L314 852','#4c4558',4);
    }

    function neon() {
      fill('M92 556H775V1350H92Z',ramp(143,651,653,899,'#864699','#4c68ac','#383675','#211e53','#150f3c'));
      fill('M141 642Q244 802 465 645Q369 812 246 813L310 845Q152 900 146 959Z','#5a65b795');
      fill('M417 621Q325 784 169 855L225 855Q336 847 344 901L358 845L608 744Z','#2824699a');
      fill('M207 895L233 1051Q390 923 592 887Q492 821 633 786Q285 844 207 895Z','#0d124e90');
      fill('M640 763Q660 874 498 947L630 963L668 1056L706 880Z','#e843bf4f');
      fill('M216 882Q260 791 334 769Q255 785 158 804L127 857Z','#91f0fe5c');
      wash(body,.12);
      panel('M333 887L574 773L611 905L364 1010Z',ramp(381,828,494,929,mid,'#20205d','#251766'),ink);
      line('M350 903L585 797','#181436',17);
      line('M358 905L585 803','#f0a4fa',5);
      line('M435 959L601 883','#e34fce',4);
      line('M235 752Q382 714 390 652M178 845Q290 826 331 741','#7294f0b4',4);
      line('M623 766Q579 831 576 935L663 939','#e35fdeb5',3);
      trousers(139,1058,['#383969','#201d4a','#0c0c2d']);
      panel('M76 994Q314 1084 678 975L704 1092Q450 1181 112 1104Z',
        ramp(182,1014,674,1042,'#44438d','#343262','#151437'),ink);
      line('M118 1098Q347 1173 687 1073','#58d5fc',5);
      line('M91 1059Q323 1142 711 1038','#e875fa60',4);
      const zip='M218 659Q251 811 233 1118';
      line(zip,'#171237',14);
      line(zip,'#65c4fb',4);
      line(zip,'#a3faff',2,[3,6]);
      strap('M255 688Q156 859 164 1026',21,'#212443','#131732','#537db0');
      // Specular flecks caught in the translucent raincoat.
      for(let i=0;i<58;i++) {
        const x=160+(i*157)%493,y=718+(i*67)%352;
        line('M'+x+' '+y+'l-2 '+(2+i%5),i%2?'#ffddfa79':'#9cedff99',1+i%3*.45);
      }
    }

    function leatherBag() {
      // Carry the shoulder strap around the back and over the rounded flap.
      strap('M463 324C570 328 598 501 630 694',32,'#80522b','#4b2a15','#d59a55');
      strap('M563 663C585 567 681 564 708 657',14,'#8b4e25','#4b2915','#f8c482');
      const bag='M548 616Q615 587 717 617Q756 626 762 665L774 837L798 1011Q807 1086 769 1102Q644 1161 513 1110L535 889Z';
      panel(bag,ramp(532,890,804,850,'#41251a','#945b29','#c18336','#784425'),'#512815',4);
      within(bag,()=>{
        wash(bag,.31,fabricPattern(ctx,art,[669,606,62,58]));
        panel('M562 688Q645 738 759 665L791 947Q667 998 580 946Z',
          ramp(619,780,782,782,'#855228','#c28a3e','#8f5925'),'#542f17');
        line('M638 766Q640 908 654 1115','#5c3118',5);
        line('M657 769L685 1112','#dc975a',3,[5,5]);
        panel('M587 601Q749 588 784 656L788 760Q720 818 613 776Z',ramp(620,706,748,792,'#d69949','#8a5126'),'#4c2a19');
        line('M586 636Q694 612 760 655','#e4ad60',4);
        line('M594 641Q692 621 758 661','#603216',2,[4,5]);
        line('M648 779Q726 788 782 754','#ffc276',2,[5,5]);
        panel('M581 743L600 723L637 716L654 1119L549 1109Z','#6d4422','#502813');
        line('M602 765Q634 877 625 1140','#593015',3);
        for (const [x,y] of [[620,696],[730,685]]) {
          const leather='M'+x+' '+y+'l18 174q-7 27 -20 0l-18 -168Z';
          panel(leather,ramp(x-15,y,x+27,y,'#603319','#9b6533','#663719'),'#4e2412');
          stud(x+6,y+133,6,'#613314','#e6af59','#ffe1af');
          const buckle='M'+(x-14)+' '+(y+82)+'l30 -4l4 25l-31 5Z';
          line(buckle,'#563117',8);
          line(buckle,'#f3bc60',4);
        }
        line('M642 1076Q724 1081 791 1038','#523018',4);
        line('M648 1083Q725 1089 794 1045','#ebb45a',2,[4,6]);
      });
    }
    function film() {
      fill('M86 506H695V1325H86Z',ramp(167,658,550,826,rim,lit,mid,dark,ink));
      fill('M268 586Q265 802 296 854L282 835Q355 896 313 970L427 953Q342 872 309 805Z','#89533641');
      fill('M391 680Q377 778 498 681L355 869L463 808Q400 931 501 945L629 897L599 666Z','#65401d42');
      fill('M260 820L352 959L281 940Z','#fff8da88');
      for(let i=0;i<5;i++) {
        const x=178+23*i;
        line('M'+x+' 652q-13 131 24 315','#70482863',2);
        line('M'+(x+5)+' 652q-13 131 24 315','#fffcde7e',5);
      }
      panel('M250 667Q257 851 284 963L325 952Q293 842 290 648Z',
        ramp(209,790,275,779,'#dfbc98','#fce4c8','#dabc9b'),'#a78569',1.5);
      for (const [x,y] of [[270,710],[277,777],[284,842],[293,905]]) {
        stud(x,y,9,'#926838','#eec17d','#fffbd2');
      }
      wash(body,.083);
      fill('M154 894Q234 925 299 912L248 904Q345 906 410 830Q375 894 548 844L559 911L484 933Q451 895 324 937L170 968Z','#8a4d2349');
      line('M185 856Q201 900 257 891M329 923Q473 888 539 857','#976443b3',2);
      panel('M131 948Q302 980 614 916L723 1312H84Z',
        ramp(137,1084,618,1060,'#987357','#82603f','#64412a','#342722'),'#482b24');
      for (const [x,fan] of [[211,-48],[266,-25],[328,-5],[413,27],[504,60],[578,89]]) {
        ctx.save();
        ctx.translate(x,942);
        ctx.transform(1,0,fan/360,1,0,0);
        fill('M0 0Q-22 69 -29 379H13Q-4 39 0 0','#28141666');
        fill('M0 0Q7 148 35 391H52Q28 188 14 0','#f4cb8854');
        line('M0 5L6 396','#2f2121ac',2);
        ctx.restore();
      }
      panel('M154 928Q329 965 576 901L587 977Q394 1036 158 985Z',
        ramp(212,940,551,944,'#7d5432','#a66a38','#694029'),'#57331e');
      line('M157 940Q313 981 579 915M171 976Q352 1024 587 965','#e3ad6e',2,[4,5]);
      const buckle='M278 950L338 952L338 995L278 993Z';
      line(buckle,'#623c20',10);
      line(buckle,'#f3c872',5);
      line('M258 972L301 973','#d69a51',4);
    }

    if (kimono[scene]) obiBow(kimono[scene]);
    // The little bags keep their buckles and straps on the same anchors.
    if (scene==='galaxy' || scene==='film') {
      const filmCase=scene==='film';
      ctx.save();
      ctx.translate(filmCase?525:554,filmCase?653:638);
      ctx.scale(.78,.78);
      ctx.translate(filmCase?-548:-572,filmCase?-643:-620);
      if (filmCase) leatherBag(); else spaceBag();
      ctx.restore();
    }
    within(body,()=>{
      if (kimono[scene]) robe(kimono[scene]);
      else ({summer,galaxy,snow,neon,film})[scene]();
      // A thin reflected edge on the lit side ties the panel to the shoulder.
      line(body,ramp(165,749,645,777,rim+'eb',lit+'36',dark+'38',ink+'e0'),11);
    });
    line(body,ink,2.2);
    ctx.drawImage(upper,-76,201);
    upper.width=0;
    if (scene==='galaxy') {
      // Replace the old upper sleeve's cyan band with the side of the jacket.
      // Preserve the light piping on the hood and on the new moving sleeve.
      ctx.globalCompositeOperation='source-atop';
      const side='M415 577 Q461 506 504 467 Q562 450 610 651 L625 725 Q535 707 452 770 L405 717Z';
      within(side,()=>{
        fill(side,ramp(407,587,605,649,'#736eb4','#a997e2','#9686dc','#605fae','#3e4082'));
        fill('M425 692Q484 656 520 548L487 626L576 540Q530 612 472 703L456 733Z','#53409865');
        fill('M409 707Q468 685 503 612L477 693Q475 719 412 737Z','#d9bdfc55');
        line('M532 472Q505 587 569 746','#56408391',2.3);
        line('M537 492Q512 575 574 748','#cab3f895',2.6);
        wash(side,.1);
      });
    }
    ctx.restore();
  }

  window.finishWaist=finishWaist;
})();

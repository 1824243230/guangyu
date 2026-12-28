// Rebuild the part of each garment hidden by the resting grip. This runs
// once per cover, in the same local coordinates as the shoulder mask.
(() => {
  'use strict';
  window.finishCostume = (scene, shirt, source) => {
    const ctx = shirt, art = source.canvas || source;
    const path = d => new Path2D(d);
    // Protect the real embroidery, weave and buckles outside the grip. The
    // edge falls off over a few pixels to hide the join to the new seams.
    const original = document.createElement('canvas');
    original.width = 625;
    original.height = 356;
    const keep = original.getContext('2d');
    const transform = ctx.getTransform();
    keep.translate(20,-368);
    keep.drawImage(ctx.canvas,-transform.e,-transform.f);
    keep.globalCompositeOperation = 'destination-out';
    keep.lineJoin = 'round';
    const wrist = window.gripShapes[scene].edge;
    keep.fill(wrist,'evenodd');
    for (const [width,alpha] of [[12,1],[21,.65],[32,.47],[48,.29]]) {
      keep.lineWidth=width;
      keep.globalAlpha=alpha;
      keep.stroke(wrist);
    }
    // The two short pieces of leather that used to be attached to the
    // camera are now drawn by the moving strap, separately from the chest.
    if (scene==='sakura' || scene==='film') {
      keep.globalAlpha=1;
      keep.lineWidth=25;
      keep.stroke(path(scene==='sakura'?'M325 458L324 542':'M299 440Q329 563 321 577'));
    }
    function grad(x1,y1,x2,y2,...colors) {
      const g = ctx.createLinearGradient(x1,y1,x2,y2);
      colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
      return g;
    }
    function fill(d,color) {
      ctx.fillStyle = color;
      ctx.fill(path(d));
    }
    function line(d,color,width=1.5) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke(path(d));
    }
    // Sample only the unobstructed material beside the shoulder. A painted
    // base shades it as it wraps around the torso or falls into a pleat.
    function panel(d,color,patch,alpha=.42) {
      fill(d,color);
      if (!patch) return;
      const [sx,sy,w,h,x,y,dw=w,dh=h] = patch;
      ctx.save();
      ctx.clip(path(d));
      ctx.globalAlpha = alpha;
      ctx.drawImage(art,sx+76,sy,w,h,x,y,dw,dh);
      ctx.restore();
    }
    function strap(d,w,edge,leather,thread) {
      line(d,'#17102e47',w+6);
      line(d,edge,w+2.2);
      line(d,leather,w);
      line(d,thread,w-3);
      line(d,leather,w-5);
      ctx.setLineDash([2,5]);
      line(d,thread,1.1);
      ctx.setLineDash([]);
    }
    function flower(x,y,r,petal,center,turn=0) {
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(turn);
      ctx.scale(r,r*.93);
      for (let i=0;i<5;i++) {
        ctx.rotate(2*Math.PI/5);
        fill('M0 0 C-.34 -.21 -.49 -.75 -.16 -.99 L0 -.85 .15 -.99 C.49 -.75 .32 -.23 0 0',petal);
        line('M0 0Q-.05 -.32 .05 -.59 M0 0L.15 -.32',center,.036);
      }
      ctx.beginPath();
      ctx.arc(0,0,.106,0,Math.PI*2);
      ctx.fillStyle=center;
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.globalCompositeOperation='source-over';
    ctx.globalAlpha=1;
    ctx.lineCap='round';
    ctx.lineJoin='round';
    switch (scene) {
      case 'summer': {
        // Sailor blouse. Continue the black webbing below the silver adjuster.
        panel('M151 744L167 645L272 561L263 623Q281 668 310 732Z',
          grad(173,661,286,718,'#fffefc','#eef0ff','#d4dcf8','#abb6d9'),
          [354,520,112,117,154,555,158,184],.35);
        fill('M166 720Q178 643 254 591Q211 642 206 686L200 678Z','#fffdf7');
        fill('M197 741Q214 664 248 649Q234 674 233 704L260 684L246 737Z','#a6afd33b');
        line('M174 692Q194 642 252 616','#fffef9',3);
        strap('M275 632Q258 686 248 740',19,'#1a2033','#343d55','#7d8997');
        line('M265 634Q279 638 285 636','#18243a',3);
        line('M266 632Q277 636 285 635','#bdbece',1.7);
        break;
      }
      case 'sakura': {
        // The overlapping lapel wraps towards the opposite hip.
        panel('M-4 730V579L157 565Q177 585 191 668L173 736Z',
          grad(18,634,181,667,'#fff4e2','#fbb7b9','#eb93a9','#b55c7a'),
          [478,469,139,150,-12,560,209,177],.37);
        fill('M27 730Q66 633 133 564Q81 644 68 730Z','#fff1deaa');
        line('M96 744Q107 652 164 604','#ac516f',2);
        fill('M110 737Q151 673 153 627Q157 690 182 731Z','#b455735e');
        panel('M180 585Q213 514 335 441L338 532L381 600L444 681Q308 630 196 643Z',
          grad(209,506,376,637,'#fff0d6','#f2a1ae','#e18ca2','#b65476'),
          [481,480,127,136,174,432,273,251],.46);
        fill('M176 614Q231 495 335 460L401 431Q282 523 207 633Z',
          grad(214,535,279,604,'#fff3d8','#fac9c4','#e68093'));
        line('M208 609Q241 524 374 450','#b24962',2.1);
        line('M217 604Q269 513 406 433','#fff1dc',5);
        fill('M192 643Q224 594 330 526L317 564Q259 590 234 653Z','#ffa9b0aa');
        line('M213 645Q234 597 348 515','#b45165',2);
        line('M223 638Q252 588 350 520','#fff4deae',3);
        flower(291,592,21,'#fff1e7e6','#db8571');
        flower(321,606,12,'#ffdbd5','#c98153',.38);
        flower(113,653,19,'#fff4edd4','#d3788a');
        panel('M338 562Q397 656 482 678L583 737H344Q367 650 338 562',
          grad(360,620,450,731,'#d16c8a','#faa5b7','#e5879b'),
          [482,480,130,145,331,546,259,197],.57);
        panel('M284 641Q338 640 387 663L365 734H286Q307 690 284 641',
          grad(288,653,360,735,'#ffe4cd','#e9adc0','#bd7589'),
          [222,643,71,26,278,638,113,103],.32);
        line('M272 640Q345 641 387 660','#8e4152',2.8);
        for (const y of [674,690]) {
          const cord='M286 '+y+'q42 0 82 14';
          line(cord,'#812747',17);
          line(cord,'#ce416d',14);
          line(cord,'#ffabb6',5);
          ctx.lineCap='butt';ctx.setLineDash([2,5]);line(cord,'#bf315d88',11);ctx.setLineDash([]);ctx.lineCap='round';
        }
        strap('M422 570Q374 660 365 742',17,'#4e2e3b','#7b4950','#d69b90');
        strap('M212 551Q174 637 182 741',13,'#5e2d45','#884853','#d09283');
        line('M415 618Q443 689 533 726','#c26779',2);
        flower(455,683,28,'#fff3eedb','#cf8168',-.53);
        break;
      }
      case 'galaxy': {
        panel('M-23 746V577L151 574Q170 649 178 733Z',
          grad(9,622,149,703,'#eac7ff','#aaa4ff','#7264c2','#3b398d'),
          [437,552,93,127,-27,568,211,176],.46);
        fill('M0 714L35 631L81 584L60 646L84 633Z','#fcd8f3b8');
        line('M51 745Q122 682 138 602','#605ec9',6);
        panel('M134 741L130 608L262 448Q293 444 318 493L323 618Q310 676 337 745Z',
          grad(176,517,320,587,'#ffc9ef','#a9a5f8','#7663c9','#382e79'),
          [448,554,91,130,124,441,214,309],.27);
        fill('M133 658L173 539L272 456Q267 508 232 571L224 553Z','#f5d3ffa6');
        fill('M151 730Q259 623 286 494Q279 565 230 636L274 614L204 728Z','#47388c80');
        line('M264 450Q311 496 320 538','#292775',3);
        line('M266 454Q305 493 316 537','#b9aaff',5);
        strap('M263 469Q199 560 175 731',21,'#161d58','#302d76','#665ebb');
        panel('M305 607L338 636L472 724V740H226Q288 680 305 607',
          grad(270,659,418,711,'#494193','#9da9f9','#403492'),
          [448,550,97,126,226,602,249,146],.4);
        fill('M324 494Q280 574 263 724H302Q300 630 324 494','#251c5dab');
        line('M384 487Q303 608 296 741','#33317d',11);
        line('M384 487Q303 608 296 741','#81dbfe',5);
        ctx.setLineDash([3,4]);line('M384 487Q303 608 296 741','#f2e6ff',3);ctx.setLineDash([]);
        strap('M396 624L388 739',21,'#191951','#262869','#6158b2');
        break;
      }
      case 'festival': {
        panel('M72 748L146 605L214 598L294 551L257 738Z',
          grad(142,663,271,696,'#654375','#29265a','#191648'),
          [369,501,105,136,70,548,228,204],.67);
        line('M250 736Q255 649 319 525','#100d3c',4);
        line('M245 730Q253 645 318 528','#f2ad92',2);
        line('M161 740Q173 675 224 654Q205 684 207 747','#ebac89',2);
        flower(197,682,21,'#ad98d6','#ffcb8d',-.36);
        flower(223,653,12,'#dbb9ea','#f3aa93');
        break;
      }

      case 'snow': {
        // Down coat beneath the knit scarf. The high collar tapers away at
        // the centre, with the wrap of the scarf casting a cool soft shadow.
        panel('M0 736L8 511L202 493Q216 574 179 746Z',
          grad(47,607,201,662,'#fff9ee','#fff3ef','#cfd5e6','#7d87a6'),
          [471,528,134,116,0,482,226,266],.34);
        fill('M26 714Q53 539 156 512Q110 538 87 597L119 571Z','#fffdf4cd');
        line('M112 746Q151 670 188 524','#72758f87',2);
        line('M128 751Q166 666 190 539','#fff4f588',5);
        panel('M164 755V497L349 478Q394 614 504 681L566 747Z',
          grad(210,570,432,721,'#8d9ec2','#f0eff3','#c4cce2','#8795b3'),
          [429,531,160,126,161,469,406,283],.47);
        fill('M197 542Q309 568 400 507Q301 577 236 700L267 590Z','#647aa284');
        fill('M227 725Q278 607 347 551Q285 619 278 723Z','#f9f2ee99');
        line('M182 540Q207 645 198 744','#7583a4',2.1);
        line('M216 547Q245 639 218 751','#8b9bb6',1.8);
        line('M221 574Q244 641 224 743','#ffffffb0',5);
        for (const y of [610,691]) {
          const stud = 'M212 '+y+'a6 9 0 1 0 1 0';
          fill(stud,'#596885');line(stud,'#faf2e7',2);
        }
        strap('M447 533Q378 613 337 754',18,'#2a2030','#463643','#a28c8d');
        line('M392 584Q408 601 416 601','#4c4456',6);
        line('M392 583Q407 598 416 600','#d4cdd2',4);
        panel('M194 548Q227 426 288 391Q321 416 383 417L500 409Q415 474 299 547Q255 575 194 548',
          grad(274,419,328,545,'#fffefa','#d7e7ff','#83a5d8','#456aa8'),
          [359,374,142,79,188,383,316,185],.36);
        panel('M209 519Q278 530 373 473Q405 455 477 441Q382 496 307 543Q251 563 208 541Z',
          grad(315,473,337,541,'#bed6fc','#7195c8','#385790'),
          [365,407,118,56,203,438,281,119],.4);
        fill('M215 499Q231 409 308 382Q261 423 255 468L291 439Z','#fff9f4a3');
        line('M198 540Q259 576 355 510','#526492',2);
        line('M220 517Q286 527 374 473','#c8e5ffa6',3);
        line('M240 483Q352 455 410 413','#7596c2b3',2.3);
        break;
      }
      case 'maple': {
        panel('M-10 745V550L128 515Q156 632 153 746Z',
          grad(26,636,155,701,'#ffc268','#c66627','#91381d','#6d231b'),
          [407,493,99,91,-16,512,171,238],.52);
        fill('M10 711Q73 600 117 578L102 591L62 677Z','#ffd79a8f');
        line('M95 740Q145 652 122 581','#7b3821',2.6);
        panel('M118 564L184 417L302 400L278 487L367 621L400 724H256L240 614Q175 614 118 564Z',
          grad(179,472,327,613,'#ffcb88','#db7124','#873015'),
          [424,472,103,104,116,399,288,331],.5);
        fill('M110 562Q205 420 305 384L322 364Q285 423 160 565Z','#ffecc5');
        line('M130 569Q215 439 280 402','#be6e35',3.1);
        fill('M145 560Q204 471 315 424Q244 484 159 579Z','#df8337');
        line('M181 609Q226 516 347 434','#742b1e',2.5);
        line('M190 612Q229 529 354 432','#ffe3a7',3.9);
        fill('M211 614Q252 533 352 473Q268 540 267 626Z','#78200855');
        line('M275 633Q281 566 395 485','#efba7b',2);
        flower(240,499,19,'#fff4d0cb','#b9571f');
        flower(280,556,22,'#ffebc5db','#c56729',.67);
        flower(301,578,12,'#ffedc1c4','#c76126');
        flower(96,644,23,'#ffdfb6ad','#f09d4e');
        panel('M221 620Q281 624 374 625L387 732H247L255 676Z',
          grad(256,620,340,715,'#ad3426','#711418','#8a2522'),
          [188,647,53,22,219,617,175,120],.37);
        line('M218 618Q277 623 375 626','#652320',3);
        line('M226 642Q292 655 360 648','#471018',3);
        line('M212 643Q296 652 373 646','#eb7e5155',6);
        for (const [color,width] of [['#642713',23],['#bd8046',20],['#e8b97f',15],['#fff2bf',5]]) {
          line('M211 687Q281 701 378 698',color,width);
        }
        ctx.lineCap='butt';ctx.setLineDash([2,6]);
        line('M211 687Q281 701 378 698','#8f491d86',15);
        ctx.setLineDash([]);ctx.lineCap='round';
        panel('M379 596Q363 634 353 724H508Q449 655 379 596Z',
          grad(360,624,438,669,'#b67d55','#fff0cc','#e4af83'),
          [393,598,104,52,340,594,176,134],.52);
        line('M379 607Q353 650 354 743','#823b24',2.5);
        flower(420,689,29,'#be481dda','#f3d080');
        break;
      }
      case 'neon': {
        panel('M-24 750L-12 579L74 556L261 557L337 748Z',
          grad(43,616,268,729,'#5787bf','#384485','#1e285f','#413b71'),
          [393,535,111,154,-30,552,381,195],.49);
        fill('M-4 701Q68 609 89 584Q86 647 33 696L35 683Z','#b6d2ff57');
        line('M20 675Q81 640 102 590','#6acce498',4);
        fill('M105 737Q173 669 203 563L204 620Q175 697 151 740Z','#1521557d');
        fill('M228 725Q232 641 295 589L263 638Q248 677 243 729Z','#1515347d');
        strap('M294 602Q208 680 182 741',20,'#181833','#202345','#65648a');
        line('M295 531Q251 636 120 731','#202345',8);
        line('M295 531Q251 636 120 731','#74c0ff',2.8);
        line('M172 717Q235 651 286 581','#cd8cfe99',2);
        line('M161 709L144 737L198 691L201 682','#9ae5ffb8',2.3);
        line('M274 747L253 706Q303 651 325 628','#edb2ff4d',3.4);
        break;
      }
      case 'film': {
        panel('M45 750V573L193 544L206 633L202 735Z',
          grad(107,601,197,686,'#ffe5b7','#ffeed9','#b29275'),
          [464,515,107,129,41,533,172,220],.39);
        line('M136 738Q157 681 150 568','#a1735075',2);
        line('M143 738Q161 668 154 572','#ffffdba3',6);
        panel('M178 744Q161 567 181 530L302 404Q327 483 363 511Q357 590 398 642L507 739Z',
          grad(201,505,374,690,'#fff1cf','#f5d9b7','#d5b18c','#c39f80'),
          [459,475,120,179,167,399,345,344],.39);
        // Pintucks converge below the ruffled collar, then fall vertically.
        for (let i=0;i<5;i++) {
          const x=174+21*i;
          const fold='M'+x+' 739Q'+(x-1)+' 584 '+(324+10*i)+' 420';
          line(fold,'#945d3b5c',2.6);
          const highlight='M'+(x+5)+' 739Q'+(x+4)+' 584 '+(330+10*i)+' 413';
          line(highlight,'#fff2c988',5.4);
        }
        fill('M203 736Q205 561 352 418L374 405Q241 564 250 739Z','#ffebcda1');
        line('M203 736Q205 561 352 418','#aa7951',1.6);
        line('M250 739Q241 564 374 405','#a67955',1.7);
        line('M329 739Q304 665 356 556','#91634a77',2.1);
        line('M348 739Q333 669 368 579','#fff8cb7d',4.6);
        for (const [x,y] of [[321,474],[285,535],[254,599],[235,657],[227,708]]) {
          const stud='M'+x+' '+(y-8)+'a6 9 22 1 1 -1 0';
          fill(stud,grad(x-4,y-6,x+6,y+6,'#996137','#ffedaf','#ae7745'));
          line(stud,'#9c6a37',1.2);
          line('M'+x+' '+(y-5)+'l-2 4','#fff8d6',1.5);
        }
        strap('M361 535Q350 559 334 581',12,'#482518','#744327','#c69a67');
        fill('M361 745Q368 664 418 613Q435 599 510 745Z','#ad816339');
        line('M391 739Q381 671 422 630','#9e72569d',2);
        break;
      }
    }
    // A subtle warp and weft keep the garments from looking like flat
    // patches on top of the original brushwork.
    const weave = document.createElement('canvas');
    weave.width=weave.height=6;
    const fiber=weave.getContext('2d');
    fiber.strokeStyle='#fffcf00e';
    fiber.beginPath();
    fiber.moveTo(0,6);fiber.lineTo(6,0);
    fiber.moveTo(0,3);fiber.lineTo(3,0);
    fiber.moveTo(3,6);fiber.lineTo(6,3);
    fiber.stroke();
    fiber.strokeStyle='#371c420b';
    fiber.beginPath();
    fiber.moveTo(0,0);fiber.lineTo(6,6);
    fiber.stroke();
    ctx.fillStyle=ctx.createPattern(weave,'repeat');
    ctx.fillRect(-20,368,625,356);
    ctx.drawImage(original,-20,368);
    original.width=weave.width=0;
    ctx.restore();
  };
})();

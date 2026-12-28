// Extend the horizon only once, while the rig is built. No pixel readback,
// network access or per-frame texture generation. All coordinates reference
// the original 2172 × 724 illustration, with the actor's local origin at x=1200.
(() => {
  'use strict';

  // These boundaries run through clean scenery, leaving landmarks outside.
  // The long tails in summer and snow also cover the original moving scarves.
  const boundaries = {
    summer: 'M146 -50Q20 129 94 297L14 396L42 778H1020V310L825 272L816 62L734 -50Z',
    sakura: 'M172 -50H700L786 62L790 213L747 298L628 381L682 468L827 517L815 781H-47L-7 641L52 556L24 387L86 339L69 151Z',
    galaxy: 'M28 -50H750L785 94L771 129L804 160L810 242L738 343L774 464L725 577L745 770H-46L-37 607L42 408L113 339L117 245L135 187Z',
    festival: 'M272 -50H760L892 70L931 238L869 401L709 480L713 553L836 625L848 770H44L64 361L168 335L223 229L233 130Z',
    snow: 'M98 -50H782L826 107L778 280L732 325L767 413L902 451L993 479L988 650L830 725L792 771H-16L-9 550L68 382L94 296Z',
    maple: 'M157 -50H648L699 69L712 278L622 372L570 458L713 544L719 781H-42L-44 670L20 551L13 377L120 320L111 199Z',
    neon: 'M38 -50H536L570 12L685 89L736 194L736 297L777 370L733 540L695 638L706 770H-55L-47 436L65 376L88 264Z',
    film: 'M151 -50H565L635 95L653 247L580 357L638 449L666 551L835 551L823 770H40L32 652L63 522L68 373L100 315L93 184L136 154L139 96Z'
  };

  function summer(add) {
    // Blue sky, sunlit cumulus and the town at the foot of the distant ridge.
    add([812,163,438,334],[26,130,651,370],[176,111,155,55],.91);
    add([183,294,537,209],[341,206,-478,217],[148,60,80,43],.45);
    add([1178,174,148,171],[-22,174,202,171],[0,22,119,22]);
    add([1988,0,63,273],[678,0,158,317],[100,0,0,83]);
    add([737,388,499,336],[-19,386,-611,338],[46,52,123,0],1,-.03);
    add([814,583,426,141],[341,570,384,162],[77,32,60,0]);
    // A row of smaller houses recedes towards the same vanishing point.
    add([1848,328,305,86],[401,437,426,127],[76,34,68,17],.98,-.22);
    add([2062,395,72,179],[450,462,154,151],[44,23,30,18]);
    add([2064,400,100,160],[539,439,-171,176],[36,32,27,21],1,-.08);
    add([1846,342,197,74],[558,416,295,92],[39,17,22,13],1,-.05);
    add([1895,548,73,38],[634,479,134,88],[15,14,25,13],1,.14);
    add([2068,395,102,147],[721,423,161,158],[32,27,19,16],1,-.05);
    add([2064,462,82,70],[666,489,99,82],[29,19,19,22]);
    add([2098,539,73,50],[769,531,198,109],[24,10,12,12],1,.25);
    add([2061,453,111,62],[480,567,-164,92],[22,21,32,24],1,-.1);
    add([1907,672,28,52],[514,620,161,120],[49,14,0,0],1,-.21);
    add([2080,435,85,96],[524,584,-135,130],[24,26,24,21]);
    add([2065,408,58,62],[600,555,93,113],[21,31,22,28]);
  }

  function sakura(add) {
    // Keep the blossom bough on the right, then bridge the gap between tree crowns.
    add([1005,57,290,380],[20,-40,423,547],[38,0,111,78]);
    add([1950,276,216,179],[398,147,-454,321],[84,66,60,26],.74);
    add([1130,143,150,243],[417,-18,-349,381],[92,0,78,78]);
    add([930,314,333,404],[-32,315,-526,421],[56,56,96,0]);
    add([763,583,462,141],[-66,546,678,184],[5,47,89,0]);
    // Complete the span using the opposite abutment, keeping its reflection.
    add([1030,402,172,201],[3,402,-188,201],[6,47,25,19]);
    add([1195,151,107,232],[-5,151,159,232],[0,31,77,33]);
    add([1949,273,196,435],[490,268,324,465],[98,90,42,0],.83);
  }

  function galaxy(add) {
    // The darkest part of the zenith continues between the Milky Way and Saturn.
    add([25,0,685,368],[115,0,-674,372],[103,0,180,96],.76);
    add([715,290,548,434],[4,272,681,470],[167,121,140,0]);
    add([1124,0,239,314],[-76,0,302,352],[0,0,149,94]);
    add([1010,0,317,279],[-23,-5,325,312],[112,0,143,111],.46,-.14);
    add([1970,404,197,162],[496,422,281,207],[92,59,33,29]);
    add([1903,570,269,154],[464,629,269,154],[35,21,24,0]);
    add([822,455,383,228],[-61,461,-331,278],[65,48,146,0]);
  }

  function festival(add) {
    add([250,0,641,501],[191,-10,754,557],[74,0,99,66]);
    add([922,315,346,409],[51,315,-405,409],[17,45,125,0]);
    // Borrow rays from the unobstructed half of the firework, around its own centre.
    add([924,0,432,366],[156,0,-420,369],[45,0,129,58]);
    add([784,506,421,218],[270,444,-469,300],[104,53,108,0]);
    add([2065,277,73,115],[749,266,142,174],[53,53,48,48],.86);
    add([1060,655,203,69],[20,649,593,164],[91,22,65,0],1,-.13);
    add([2010,532,162,192],[515,586,349,208],[61,20,17,0],1,-.089);
  }

  function snow(add) {
    add([729,0,531,238],[40,0,-731,305],[80,0,85,79],.82);
    // Carry the right-hand slope of Fuji down to the distant village.
    add([652,260,540,282],[49,258,-660,291],[13,40,105,31],1,.024);
    add([338,481,666,243],[-57,476,839,253],[63,43,74,0]);
    add([671,487,345,233],[537,449,-456,288],[96,44,66,0]);
    add([1964,310,208,116],[395,310,-331,139],[82,44,62,33],.84);
    add([627,385,378,138],[424,371,382,139],[114,68,37,43],.68);
  }

  function maple(add) {
    add([953,0,355,298],[69,0,553,363],[64,0,52,71]);
    add([1030,0,310,270],[371,-13,-354,314],[79,0,37,53],.94);
    add([1074,313,164,243],[25,258,-322,305],[62,86,71,31]);
    add([1787,355,146,78],[330,224,-387,186],[77,58,62,45]);
    add([724,505,501,213],[-55,492,-607,242],[62,41,63,0]);
    add([1057,440,186,283],[-5,409,229,325],[70,54,51,0],.8);
    add([1940,536,157,188],[465,489,318,243],[56,49,71,0]);
    add([1098,667,100,57],[-50,667,-117,73],[15,21,48,0]);
  }

  function neon(add) {
    // Leave the transparent canopy and tower untouched. The rail rises to the right.
    add([624,0,666,457],[56,0,693,476],[64,0,77,75]);
    add([940,369,227,355],[-58,349,335,416],[29,64,51,0],1,-.05);
    add([927,421,235,303],[190,373,517,451],[82,76,68,0],1,-.19);
    add([1934,275,81,449],[594,284,-145,475],[38,95,39,0],.95);
    add([1918,557,233,167],[509,591,243,171],[30,20,16,0]);
  }

  function film(add) {
    // Extend the station canopy and platform; the train and lamps stay in place.
    add([1886,0,227,113],[87,-28,579,206],[48,0,40,25]);
    add([1876,178,241,96],[97,156,545,222],[65,35,75,32]);
    add([775,13,348,420],[86,154,-379,386],[58,62,118,58],.94);
    add([1843,195,198,136],[379,218,281,203],[65,41,38,50]);
    add([1874,208,124,106],[65,275,224,210],[54,59,67,63],.72);
    add([781,452,349,272],[28,426,393,351],[34,65,94,0]);
    add([1820,446,99,116],[453,384,181,213],[49,37,28,35]);
    add([1983,580,67,144],[535,536,326,204],[45,36,30,0]);
  }

  // The first swatch list defines the vertical light falloff between patches.
  const views = {
    summer: [summer, '#3898f4','#83c5fa','#d8efff','#9bd2ed','#44afda'],
    sakura: [sakura, '#ffdddc','#ffcdcf','#f4c5d2','#e3ccd1','#b7b3b1'],
    galaxy: [galaxy, '#071340','#162461','#354baf','#5360aa','#182560'],
    festival: [festival, '#06153f','#112156','#333a7b','#22366c','#181f3a'],
    snow: [snow, '#a2c5f5','#c0dbfb','#e0eafa','#dee9ff','#cedaf4'],
    maple: [maple, '#fdc97f','#ffb066','#cc7552','#d7b091','#d29a69'],
    neon: [neon, '#0a1639','#152453','#203161','#245797','#15183e'],
    film: [film, '#483226','#70523a','#f7d99c','#a39262','#b99765']
  };

  window.extendScenery = (scene,source,image) => {
    const view = views[scene];
    if (!view) return;
    const [paint,...colors] = view;
    const backdrop = document.createElement('canvas');
    backdrop.width = 1048;
    backdrop.height = 724;
    const ctx = backdrop.getContext('2d');
    ctx.translate(76,0);
    const light = ctx.createLinearGradient(0,0,0,724);
    colors.forEach((color,i) => light.addColorStop(i/(colors.length-1),color));
    ctx.fillStyle = light;
    ctx.fillRect(-76,0,1048,724);
    const sample = document.createElement('canvas');
    const brush = sample.getContext('2d');
    const scaleX = image.naturalWidth / 2172, scaleY = image.naturalHeight / 724;
    function feather(length,first,last,horizontal) {
      if (!first && !last) return;
      const fade = brush.createLinearGradient(0,0,horizontal ? length : 0,horizontal ? 0 : length);
      fade.addColorStop(0,first ? '#fff0' : '#fff');
      fade.addColorStop(first/length,'#fff');
      fade.addColorStop(1-last/length,'#fff');
      fade.addColorStop(1,last ? '#fff0' : '#fff');
      brush.fillStyle = fade;
      brush.fillRect(0,0,sample.width,sample.height);
    }
    // Negative destination width reflects the sample within its destination.
    function add([sx,sy,sw,sh],[x,y,w,h],[l,t,r,b],opacity=1,slope=0) {
      sample.width = Math.abs(w);
      sample.height = h;
      brush.save();
      if (w<0) {
        brush.translate(-w,0);
        brush.scale(-1,1);
      }
      brush.drawImage(image,sx*scaleX,sy*scaleY,sw*scaleX,sh*scaleY,0,0,Math.abs(w),h);
      brush.restore();
      brush.globalCompositeOperation = 'destination-in';
      feather(Math.abs(w),l,r,true);
      feather(h,t,b,false);
      ctx.save();
      ctx.transform(1,slope,0,1,x,y);
      ctx.globalAlpha = opacity;
      ctx.drawImage(sample,0,0);
      ctx.restore();
    }
    paint(add);
    if (scene === 'galaxy') {
      // Scatter a few faint stars between the two exposed bands of sky.
      // Fixed coordinates avoid a different star pattern after rotation.
      for (let i=1; i<=122; i++) {
        const x = 142 + (i*233.5)%586, y = (i*93.2 + i*i*.84)%284;
        ctx.fillStyle = i%3 ? '#ffcafa77' : '#9fe7ffba';
        ctx.beginPath();
        ctx.arc(x,y,i%19 ? .66 : 1.1,0,2*Math.PI);
        ctx.fill();
      }
    }
    // Redraw the wall where the scarf crossed it. Project its horizontal
    // courses towards the bend in the rails and continue the white sea fence.
    if (scene === 'summer') {
      ctx.save();
      ctx.clip(new Path2D('M766 532L971 528V684L761 608Z'));
      ctx.fillStyle = '#ecded5a0';
      ctx.fillRect(760,528,212,156);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#64595277';
      for (let i=0; i<4; i++) {
        ctx.beginPath();
        ctx.moveTo(760,530+22*i);
        ctx.lineTo(966,527+42*i);
        ctx.stroke();
      }
      for (let i=0; i<9; i++) {
        const x = 766 + 13*i + i*i*1.56;
        ctx.beginPath();
        ctx.moveTo(x,531);
        ctx.lineTo(x-7,681);
        ctx.stroke();
      }
      ctx.restore();
      for (const [x,y,h] of [[638,635,97],[586,657,76],[517,687,46]]) {
        ctx.fillStyle = '#6a80a0';
        ctx.fillRect(x,y,18,h);
        ctx.fillStyle = '#fffcf4';
        ctx.fillRect(x+2,y,9,h);
      }
      for (const rail of ['M437 734L681 635','M555 738L664 679']) {
        const path = new Path2D(rail);
        ctx.save();
        ctx.strokeStyle = '#627998';
        ctx.lineWidth = 18;
        ctx.stroke(path);
        ctx.translate(0,-3);
        ctx.strokeStyle = '#e0e7f4';
        ctx.lineWidth = 12;
        ctx.stroke(path);
        ctx.translate(0,-4);
        ctx.strokeStyle = '#fffef5';
        ctx.lineWidth = 4;
        ctx.stroke(path);
        ctx.restore();
      }
      // Keep the original rail curve, garden and wires, feathered towards
      // the edges of the replacement terraces and the new retaining wall.
      sample.width = 460;
      sample.height = 464;
      brush.drawImage(image,-527-1200,-260,2172,724);
      brush.translate(-527,-260);
      brush.globalCompositeOperation = 'destination-out';
      brush.lineJoin = 'round';
      const terraces = new Path2D('M505 339L564 390L643 447L735 416L818 410L847 469L796 494L833 533L855 576L958 561L925 647L875 646L773 560L687 550L668 640L625 673L577 735H505Z');
      brush.fill(terraces);
      for (let i=1; i<=7; i++) {
        brush.globalAlpha = .27;
        brush.lineWidth = 6*i;
        brush.stroke(terraces);
      }
      ctx.save();
      ctx.clip(new Path2D('M557 413L576 382L642 342L819 263H980V730H569Z'));
      ctx.drawImage(sample,527,260);
      ctx.restore();
    }
    sample.width = 0;
    const edge = new Path2D(boundaries[scene]);
    ctx.globalCompositeOperation = 'destination-in';
    // The mask must be opaque even after painting translucent stars. Inheriting
    // their alpha exposes the original camera and hands beneath the new pose.
    ctx.fillStyle = '#fff';
    ctx.fill(edge);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineJoin = 'round';
    for (let i=18; i>0; i--) {
      ctx.lineWidth = i*3.8;
      ctx.globalAlpha = 1/(1+i*.78);
      ctx.stroke(edge);
    }
    source.save();
    source.drawImage(image,-1200,0,2172,724);
    source.drawImage(backdrop,-76,0);
    source.restore();
    backdrop.width = 0;
  };
})();

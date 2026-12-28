// Offline pose studies. Landmarks are in the same 180 × 150 space as the
// furniture, props and gesture lines supplied by the built-in guides.
(() => {
  'use strict';
  // Jacket, shadow, trousers, hair, reflected light, ribbon.
  const palette = {
    单人:['#547fe4','#3653b5','#35477e','#252947','#495688','#ff876c'],
    坐姿:['#299f9b','#136c79','#304c68','#45304b','#89586b','#ffbe6d'],
    动态:['#fa796d','#c14668','#354477','#34315e','#6260a0','#8cebe6'],
    道具:['#f8a44e','#db6545','#464182','#2c345c','#5969ab','#7b5ce0'],
    情绪:['#9671d5','#6952ac','#39356e','#392d54','#775b91','#f88aa9'],
    双人:['#e86491','#ad436e','#5c376a','#542e54','#a85879','#ffd563']
  };
  const ink='#282846', skin='#ffdfc9', blush='#e69480';
  const n = v => Math.round(v*100)/100;
  const point = ([x,y]) => n(x)+' '+n(y);
  const path = (d,fill,stroke='none',width=.75) =>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
  const line = (d,stroke,width) => path(d,'none',stroke,width);
  const at = (p,angle,side,art) =>
    `<g transform="translate(${point(p)}) rotate(${n(angle)}) scale(${side} 1)">${art}</g>`;

  // A local frame on a bone. x runs across the bone, t runs from joint to joint.
  function bone([x,y],[u,v]) {
    const dx=u-x,dy=v-y;
    const size=Math.hypot(dx,dy)||1;
    return {
      angle:Math.atan2(-dx,dy)*180/Math.PI,
      size,
      p:(a,t)=>[x+dx*t+a*dy/size,y+dy*t-a*dx/size]
    };
  }
  function contour(b,r,s,fullness,openStart=false) {
    const p=(a,t)=>point(b.p(a,t));
    return `M${p(-r,0)}Q${p(-r-fullness,.4)} ${p(-s,1)}A${s} ${s} 0 0 0 ${p(s,1)}Q${p(r+fullness,.4)} ${p(r,0)}`
      +(openStart?'':`A${r} ${r} 0 0 0 ${p(-r,0)}Z`);
  }

  function leg(hip,knee,foot,side,face,colors) {
    const thigh=bone(hip,knee), calf=bone(knee,foot);
    const stripe=[thigh.p(side*4.6,.14),thigh.p(side*3.5,.91),calf.p(side*2.3,.86)];
    // Matching winding lets the two tapered contours share their silhouette.
    const trousers=path(contour(thigh,6.9,4.7,.6)+contour(calf,4.7,2.9,1),colors[2],ink,1.45);
    const shoe=path('M-3-4L2.5-4L3-1Q5 0 8 1.4Q10 2 9 4Q5 5.5-3 4Q-4 1-3-4Z','#fff',ink)
      +path('M-3-1H2L1.6 1L-3 2ZM3 1.8L4.4.4L6 1.2L5 2.6Z',colors[0])
      +line('M-3 3Q3 4 8.7 3',ink,.6);
    const lift=foot[1]<131 ? .5 : 0;
    return `<g paint-order="stroke fill">${trousers}</g>`
      +line('M'+stripe.map(point).join('L'),'#b5cbff',1)
      +at(foot,calf.angle*lift,face||side,shoe);
  }

  function blouse(base,colors) {
    const [main,shade,,,,trim]=colors;
    const height=n(base.size);
    return path(`M-11 17Q-7 15 0 15T11 17Q15 21 10 35L13 ${n(base.size+2)}Q0 ${n(base.size+6)} -13 ${n(base.size+2)}L-10 35Q-15 21-11 17Z`,main,ink)
      +path(`M10 20Q11 33-5 ${n(base.size-4)}Q3 ${n(base.size-5)} 7 ${n(base.size-7)}L3 ${height}H12L10 35Z`,shade)
      +line(`M-11.8 ${n(base.size-1)}q12 2.8 23.6 0`,'#fff',1.7)
      +path('M-10 16L-4.5 15H4.5L10 16L8 21L0 27L-8 21Z','#f9fcff',shade,.65)
      +path('M-3.6 7H3.6V14L5 15L0 21L-5 15L-3.6 14Z',skin,ink,.72)
      +path('M-3.3 9H3.4V13.5L-3.3 15Z',blush)
      +path('M0 25L-5 23L-5 28L-1 26L0 34L2.4 30L1 26L5 28L5 23Z',trim,shade,.7);
  }

  function eyes(face,mood) {
    const [a,b]=face?[-2.3,6]:[-4.5,4.5];
    function eye(x,side) {
      const closed=mood==='smile'||mood==='calm'||(mood==='wink'&&side<0);
      const slope=mood==='angry'?1.2:(mood==='sad'||mood==='shy')?-1:0;
      const lower=(mood==='sad'||mood==='shy') ? .8 : 0;
      const lid=closed?(mood==='calm'?'M-2 1Q0 3 2 1':'M-1.9 1.5Q0-1 2 1.5')
        :'M-1.8.5Q0-1 2 0L2.7-.3';
      return at([x,0],0,side,
        line('M-1.9 '+n(-2+slope)+'Q0-3 2.2-2.6',ink,.65)
        +(closed?'':path(`M-1.6 ${lower}Q0-.8 1.6 ${lower}V2Q1.5 3.9 0 3.9T-1.6 2Z`,ink)
          +line('M-.5 3H.7','#8595e9',.8)+line('M-.6 .8V1','#fff',1))
        +line(lid,ink,1.05)
        +line('M1.2 4.3H3.1',mood==='shy'?'#ed747d':'#ffa18f',1.4));
    }
    const mouth=({wow:'M-1 6a1.2 1.55 0 1 0 2.4 0a1.2 1.55 0 1 0-2.4 0',smile:'M-2 5.5Q0 10 2 5.5Z',
      sad:'M-1.6 6.8Q0 5 1.6 6.8',angry:'M-1.2 6H1.2',calm:'M-1 6Q0 6.6 1 6'})[mood]||'M-1.6 5.8Q0 7.4 1.7 5.7';
    return eye(a,-1)+eye(b,1)+at([face?2.7:0,0],0,1,path(mouth,'#f99693','#a34256',.65));
  }

  function portrait(head,face,angle,mood,colors,ponytail) {
    const [,,,hair,glint,trim]=colors;
    const pony=ponytail ? path('M-8-8Q-18-14-21-5Q-24 4-30 3Q-24 8-19-2Q-19 2-22 5Q-16 4-15-3Q-14-7-9-4Z',hair,ink)
      +path('M-8-7L-15-11L-14-5L-16-1L-8-4Z',trim,ink,.6) : '';
    const back=path('M-10-6Q-14-1-12 8L-14 12Q-8 16 8 13L10 10L11 13Q15 6 10-6Z',hair,ink);
    const faceArt=path('M-10-6Q-12-15 1-13Q12-12 11-2Q12 8 2 11.3Q-6 12-10 4Z',skin,ink)
      +eyes(face,mood)
      +path('M-7-1Q-6 7-9 12Q-14 9-13-1Q-14-13-2-14Q11-15 12-4L12 1Q8 .5 6-6L6-2Q2-3 1-8Q0-3-5-2L-3-6Q-5-2-7-1Z',hair,ink)
      +path('M-11-5Q-7-13 3-12Q1-11 0-9L-.5-11Q-6-10-11-5ZM4-11Q9-9 10-5L6-8Z',glint)
      +line('M-11-3L-8 0M-8-3L-11 0','#ffda7b',1.1);
    return [at(head,angle,face||1,pony+back),at(head,angle,face||1,faceArt)];
  }

  function arm(shoulder,elbow,hand,side,colors) {
    const upper=bone(shoulder,elbow),lower=bone(elbow,hand);
    const [coat,shade]=colors;
    const sleeve=at(shoulder,upper.angle,side,
      path('M-5 1Q-5-4-.2-4Q5-4 5 1L5.8 11Q0 13-5.8 11Z',coat,ink)
      +path('M-5.4 11L-4.6.2Q-3 6 2 11Z',shade)
      +line('M-5 8.7Q0 10 5 8.7','#fff',1.6));
    const palm=path('M-2.1-3Q-4-2-4 1L-3.5 1.8L-2.3 1Q-1.2 5 1 4.6Q3.6 4 2.8.8L2-3Z',skin,ink,.6)
      +line('M.1 2.3L.5 4M1.6 2.3L2 3.8',blush,.6);
    const skinArt=path(contour(upper,3.7,3.15,.35),skin,ink);
    const shadeEdge=line(`M${point(upper.p(side*2.5,.4))}L${point(upper.p(side*2.2,.96))}`,'#f4bba8',1.35);
    // The forearm can lie across either sleeve. Keep the bend open to hide the seam.
    return [skinArt+shadeEdge+sleeve,
      path(contour(lower,3.15,2.1,.35,true),skin,ink)+at(hand,lower.angle,side,palm)];
  }

  function figure(coords,colors,ponytail) {
    const [x,y,h,k,ex,ey,px,py,fx,fy,qx,qy,lx,ly,ax,ay,rx,ry,bx,by,face=0,tilt=0,mood='']=coords;
    const head=[x,y], base=bone(head,[h,k]);
    const shoulder=side=>base.p(side*12,20/base.size);
    const [hair,features]=portrait(head,face,tilt,mood,colors,ponytail);
    const left=arm(shoulder(-1),[ex,ey],[px,py],-1,colors);
    const right=arm(shoulder(1),[fx,fy],[qx,qy],1,colors);
    const legs=[leg(base.p(-6,1),[lx,ly],[ax,ay],-1,face,colors),
                leg(base.p(6,1),[rx,ry],[bx,by],1,face,colors)];
    return hair+(face<0?legs.reverse():legs).join('')
      +at(head,base.angle,1,blouse(base,colors))
      +left[0]+right[0]+features+left[1]+right[1];
  }

  window.poseArt = ({people,group,behind='',front=''}) => {
    const figures=people.map((coords,i)=>{
      const colors=group==='双人'&&!i ? palette.单人 : palette[group]||palette.单人;
      return figure(coords,colors,group==='动态'||group==='道具'||i===1);
    });
    return `<svg class="st-sketch st-guide-art" aria-hidden="true" viewBox="-10 -4 200 158" xmlns="http://www.w3.org/2000/svg">
      <circle cx="90" cy="76" r="63" fill="#ffffff54" stroke="#ffffff8a" stroke-width="1.2"/>
      <ellipse cx="90" cy="146" rx="69" ry="3.4" fill="#27377718"/>
      ${behind}<g stroke-linecap="round" stroke-linejoin="round">${figures.join('')}</g>${front}
      </svg>`;
  };
})();

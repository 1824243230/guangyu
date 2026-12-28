// Stage coordinates are in a 180 × 150 frame. Props are drawn either side of
// the figures, so the hands can hold a handle or disappear behind a book.
window.scenePoses = [
  {
    id:'pose-scletter', title:'拆开来信', group:'道具',
    action:'把信举到锁骨下方，两肘松开一点。读到最后一行时抬眼，手还捏着信纸两角。',
    composition:'从信纸上沿稍高的位置拍半身。先让收到信的人对着光，再等视线越过纸边时对焦眼睛。',
    cue:'读完最后一句，抬眼看看寄信的人。',
    people:[[86,27, 91,80, 56,68,74,49, 120,66,102,51, 77,110,74,141, 102,111,112,140, 0,8,'shy']],
    front:`<g transform="rotate(5 88 50)" stroke="#925775" stroke-linejoin="round">
      <path d="M75 43H101V58H75Z" fill="#fff8df"/><path d="M75 43L88 52L101 43M75 58L84 50M101 58L92 50" fill="none"/>
      <circle cx="88" cy="52" r="2.6" fill="#df5c76"/></g>`
  },
  {
    id:'pose-scbouquet', title:'单膝献花', group:'道具',
    action:'在软垫上单膝跪下，前脚踩实。双手托住花束递向斜上方，先看花，再看想送花的人。',
    composition:'站在花束斜前方，蹲到人物眼睛的高度。花朵和脸分放在画面两侧，给跪地的膝盖留边。',
    cue:'花送出去，眼睛跟着抬起来。',
    people:[[86,46, 70,99, 88,81,114,77, 111,88,126,66, 57,130,26,133, 106,103,110,136, 1,-8,'smile']],
    behind:`<path d="M16 138H78" stroke="#b490bb" stroke-width="5" stroke-linecap="round"/>
      <path d="M108 83L145 48M117 79L135 43" fill="none" stroke="#427867" stroke-width="3"/>
      <path d="M125 69L122 43L152 58Z" fill="#fff4eb" stroke="#a77f89"/>
      <path d="M127 52Q112 45 117 34Q128 37 127 52M141 56Q152 39 161 46Q157 56 141 56" fill="#488e76"/>
      <g fill="#e45882" stroke="#ae4765"><circle cx="125" cy="44" r="7"/><circle cx="145" cy="49" r="8"/></g>
      <circle cx="136" cy="39" r="8" fill="#fff0b5" stroke="#cd894f"/><circle cx="136" cy="39" r="3" fill="#f29741"/>`,
    front:'<path d="M120 72L111 68L113 75Z M120 72L121 82L126 78Z" fill="#db4776" stroke="#a43c66"/>'
  },
  {
    id:'pose-scbook', title:'故事翻到一半', group:'道具',
    action:'坐在长凳边，把书摊开并偏向一侧。用指腹压着快翻过去的书页，听见有人叫你才从书上移开视线。',
    composition:'坐到人物斜前方取景，让书脊朝画面下角延伸。在翻起的纸页还透着光时拍下侧脸。',
    cue:'先别翻过去，有人叫你。',
    people:[[91,32, 79,85, 60,74,84,61, 119,78,136,57, 90,110,119,127, 114,94,111,128, 1,9]],
    behind:'<path d="M34 91H102M45 93V134M94 93V134" stroke="#917590" stroke-width="6" fill="none" stroke-linecap="round"/>',
    front:`<g transform="rotate(-6 110 59)" stroke="#405887" stroke-linejoin="round">
      <path d="M88 52L110 58L132 52V69L110 75L88 69Z" fill="#436699" stroke-width="2"/>
      <path d="M88 48Q101 44 110 53Q120 44 132 48V65Q122 63 110 70Q100 63 88 65Z" fill="#fffae8"/>
      <path d="M110 53Q119 44 121 42L119 60L110 70Z" fill="#e4cebd"/><path d="M93 53L103 55M93 57L103 59" stroke="#a58a91"/></g>`
  },
  {
    id:'pose-scmask', title:'狐面揭晓', group:'道具',
    action:'两脚前后错开，空着的手搭住腰侧。把狐面从脸前向耳边平移，露出眼睛后看向镜头。',
    composition:'用眼平机位竖拍，面具和眼睛尽量在同一焦平面。连拍面具离开眉梢的一小段。',
    cue:'慢慢移开面具，露出一只眼就停。',
    people:[[92,26, 91,80, 56,59,68,37, 126,63,102,79, 80,108,77,141, 97,110,111,139, 0,-7,'wink']],
    front:`<g transform="rotate(-17 69 25)" stroke="#973b5b" stroke-linejoin="round">
      <path d="M57 12L65 18Q69 16 73 18L81 12L80 27Q77 36 69 38Q61 36 58 27Z" fill="#fffdf0" stroke-width="1.5"/>
      <path d="M60 23L66 26L63 28Z M78 23L72 26L75 28Z M67 31H71L69 33Z" fill="#af3549"/>
      <path d="M69 19V24M59 18L63 20M79 18L75 20" stroke="#f1765a" stroke-width="2"/></g>`
  },
  {
    id:'pose-scwand', title:'星杖点亮', group:'道具',
    action:'双脚站开，把重心移到后脚。持杖手斜举，另一只手在身后展开，视线追着杖尖停在高处。',
    composition:'从腰部高度拍全身，用较暗的背景衬托星星。沿两臂连线安排对角构图，杖尖外再留一掌宽。',
    cue:'目光追上那颗星，另一只手打开。',
    people:[[80,29, 74,82, 42,62,20,49, 113,61,127,38, 58,111,37,136, 102,106,125,133, 1,-11]],
    behind:`<path d="M116 54L141 17" stroke="#83507e" stroke-width="4" stroke-linecap="round"/>
      <path d="M119 50L139 21" stroke="#ffca68" stroke-width="1.5"/>
      <path d="M141 4L145 12L154 13L148 20L149 29L141 25L133 29L134 20L128 13L137 12Z" fill="#fff294" stroke="#d1794b" stroke-width="1.8" />
      <path d="M161 21V31M156 26H166M118 8V16M114 12H122" stroke="#f9ffff" stroke-width="2.5" stroke-linecap="round"/>`
  },
  {
    id:'pose-sclantern', title:'提灯探路', group:'道具',
    action:'前脚试探着落地，后脚先别动。把小灯提到身体外侧，另一手收在腰边，探头看看灯照到的方向。',
    composition:'从提灯这一侧斜拍，镜头与灯笼齐高。让灯落在下方三分线上，等它摆回脸侧时拍眼里的光点。',
    cue:'前面有脚步声，把灯往那边送一点。',
    people:[[83,29, 71,82, 47,68,66,87, 111,66,136,52, 53,110,37,137, 95,106,99,138, 1,9]],
    behind:`<circle cx="136" cy="79" r="26" fill="#ffdf7c" opacity=".35"/>
      <path d="M128 65Q136 38 144 65M136 92V104" fill="none" stroke="#693b55" stroke-width="2"/>
      <ellipse cx="136" cy="79" rx="16" ry="15" fill="#ff8a49" stroke="#ac484d" stroke-width="2"/>
      <ellipse cx="136" cy="79" rx="8" ry="15" fill="#ffde79"/><path d="M128 64H144M128 94H144" stroke="#693b55" stroke-width="4"/>
      <path d="M133 109L136 99L139 109Z" fill="#d74367"/>`
  },
  {
    id:'pose-scplane', title:'纸飞机倒数', group:'道具',
    action:'侧身站好，纸飞机举过后肩。前手指向想飞去的地方，身体向前送一点，做出即将松手的样子。',
    composition:'从侧面横拍，给机头前方多留空白。让纸飞机落在天空或素墙前，拍手腕刚开始向前的瞬间。',
    cue:'三、二、一，手腕送出去，先别松手。',
    people:[[87,30, 77,83, 45,55,43,28, 120,53,147,46, 53,107,31,133, 97,109,103,140, 1,-4]],
    front:`<g stroke="#4779a6" stroke-width="1.4" stroke-linejoin="round">
      <path d="M23 14L72 12L42 28L40 21Z" fill="#fdffff"/>
      <path d="M40 21L72 12L47 24L42 28Z" fill="#91cfe8"/><path d="M47 24L72 12L53 30Z" fill="#f6ffff"/></g>`
  },
  {
    id:'pose-scluggage', title:'月台出发', group:'道具',
    action:'把小旅行箱垂在身侧，手腕放松。另一手勾着背包带，前脚迈出半步，听见广播时往前方看。',
    composition:'在空旷走廊拍侧前方全身，让旅行箱与小腿分开。用地砖接缝引向人物，后脚跟稍微离地就按快门。',
    cue:'抓好背带，去找你的车次。',
    people:[[83,30, 96,83, 57,69,46,95, 119,64,94,52, 72,108,54,135, 113,109,128,135, -1,-4]],
    behind:`<rect x="100" y="43" width="35" height="50" rx="10" fill="#547b88" stroke="#365469" stroke-width="2"/>
      <path d="M120 61H132V84H120Z" fill="#9ac3c4" stroke="#365469"/>
      <path d="M39 101V94H53V101" fill="none" stroke="#66435c" stroke-width="3"/>
      <rect x="25" y="101" width="42" height="26" rx="4" fill="#bd7461" stroke="#694250" stroke-width="2"/>
      <path d="M34 102V126M58 102V126" stroke="#ffce89" stroke-width="3"/><path d="M42 109H51V115H42Z" fill="#ffecc5"/>`,
    front:'<path d="M97 46L104 43M90 58L94 72" stroke="#365469" stroke-width="4" stroke-linecap="round"/>'
  },
  {
    id:'pose-scchime', title:'廊下风铃', group:'道具',
    action:'坐在长凳一端，身侧的手撑住凳面。另一手轻碰风铃纸签的下沿，听到声音就停手，眼神留在铃上。',
    composition:'从长廊外侧平拍，让风铃和侧脸隔开一段距离。等纸签飘离指尖时按快门，把上面的吊线也拍进来。',
    cue:'碰一下纸签，听它响。',
    people:[[83,34, 77,86, 51,72,34,94, 115,67,133,45, 61,115,87,134, 109,93,124,123, 1,-11,'calm']],
    behind:`<path d="M19 96H114V102H19Z" fill="#a96e65"/><path d="M27 102V134M105 102V134" stroke="#81546a" stroke-width="6"/>
      <path d="M139 3V12M139 20L135 36" fill="none" stroke="#47617e" stroke-width="1.6"/>
      <path d="M126 24Q128 9 139 9Q150 9 152 24Z" fill="#c0f6f1" stroke="#407fa2" stroke-width="1.6"/>
      <path d="M131 18Q133 14 137 13" fill="none" stroke="#fff" stroke-width="2"/><circle cx="139" cy="24" r="3" fill="#3998a7"/>
      <path d="M134 30L141 32L136 46L129 44Z" fill="#ee6682" stroke="#a3506d"/>`
  },
  {
    id:'pose-sccamera', title:'镜头对镜头', group:'道具',
    action:'错开双脚，身体微微前倾。握机的手指搭在快门上，另一只手从下方托镜头，把取景器贴到眼前。',
    composition:'贴近对方镜头的高度取景，向侧面挪半步，保留另一只眼和发饰。拍一张对焦时的专注，再拍一张放下相机时的笑。',
    cue:'对准我，拍完从相机上面看过来。',
    people:[[100,32, 84,82, 58,63,76,39, 121,74,101,49, 60,105,50,137, 108,107,124,136, 0,6,'wink']],
    front:`<g transform="translate(-5 4) rotate(6 94 36)" stroke="#2c395a">
      <path d="M80 29H89L92 26H102L105 29H108V44H80Z" fill="#465675" stroke-width="1.4"/>
      <path d="M80 32H108" stroke="#c4ddf3" stroke-width="3"/>
      <circle cx="95" cy="37" r="8.5" fill="#d7e5ed"/><circle cx="95" cy="37" r="6.5" fill="#255575"/>
      <circle cx="93" cy="34" r="2.2" fill="#9ef9ff" stroke="none"/></g>`
  },

  // Partners share the same frame. Their hands, props and eyelines meet here.
  {
    id:'pose-scheart', title:'合成一颗心', group:'双人',
    action:'并肩站好，两人各用靠外的手在头顶画半个圆，让指尖在中间相遇。靠内的手向下伸，在腰前拼出心尖。',
    composition:'从正面平拍，把上下两处指尖放在同一条竖线上。先检查额头上方的留白，再让两人一起看镜头。',
    cue:'上面碰指尖，下面收成尖角。',
    people:[
      [72,35, 59,86, 57,20,87,11, 76,79,87,100, 36,111,21,139, 65,111,68,141, 0,9,'smile'],
      [108,35, 121,86, 104,79,93,100, 123,20,93,11, 115,111,112,141, 144,111,159,139, 0,-9,'wink']
    ],
    front:'<path d="M90 70C69 55 85 47 90 57C95 47 111 55 90 70Z" fill="#f26088" stroke="#fff8f7" stroke-width="2"/>'
  },
  {
    id:'pose-scwhisper', title:'耳边的秘密', group:'双人',
    action:'一人用掌心挡住嘴，向同伴耳边靠近，留一点距离。听的人稍稍侧头，手放在嘴边，听到最后一个字才露出惊讶。',
    composition:'用平视机位拍双人半身，把两张脸放在相近的距离。让两只手错开，等听的人睁大眼再拍。',
    cue:'说个秘密，听完先别笑出来。',
    people:[
      [69,32, 46,80, 29,64,18,90, 76,77,75,42, 30,108,20,139, 68,107,71,139, 1,12],
      [109,28, 121,80, 86,66,111,42, 150,65,140,91, 112,112,103,140, 138,108,149,139, -1,-12,'wow']
    ],
    front:'<path d="M125 16L131 7M130 22L141 18" stroke="#e87d49" stroke-width="3" stroke-linecap="round"/>'
  },
  {
    id:'pose-scgift', title:'迟到的礼物', group:'双人',
    action:'送礼的人向前迈半步，双手把礼盒托到对方胸前。接的人一只手伸到盒底，另一只手贴在心口，先看礼物再抬头。',
    composition:'从两人连线的侧面拍，把礼盒留在两张脸之间偏下的位置。两人同时碰到盒子时拍一张，再拍对视。',
    cue:'托住盒底，抬头说声谢谢。',
    people:[
      [56,31, 43,82, 56,73,82,67, 78,69,102,69, 24,109,14,139, 70,106,76,137, 1,8,'shy'],
      [127,29, 135,81, 113,75,92,70, 153,72,127,56, 114,109,103,138, 141,111,147,141, -1,-7,'wow']
    ],
    front:`<path d="M78 48H106V67H78Z" fill="#ef7891" stroke="#ad4f6d"/><path d="M76 47H108V52H76Z" fill="#ffc9c4" stroke="#ad4f6d"/>
      <path d="M92 47V67M92 47C73 34 92 33 92 47C111 34 92 33 92 47" stroke="#fff3b8" stroke-width="3" fill="none"/>`
  },
  {
    id:'pose-scguard', title:'前卫与后援', group:'双人',
    action:'前排单膝落在软垫上，侧身伸掌挡在前方。后排站到斜后侧，手臂向上展开。两人都看向伸掌那一侧的同一个目标。',
    composition:'机位降到前排肩膀的高度。两张脸沿对角线排开，后排伸出的手指不要从前排头顶冒出来。',
    cue:'前排挡住，后排看同一个目标。',
    people:[
      [63,31, 54,81, 23,53,14,29, 89,36,108,17, 28,103,15,134, 77,108,89,139, 1,-9,'angry'],
      [113,54, 99,105, 73,82,90,102, 145,75,168,58, 80,133,48,135, 134,107,141,138, 1,5,'angry']
    ],
    front:'<path d="M166 39Q180 57 169 78M158 45Q169 55 162 66" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>'
  },
  {
    id:'pose-scbowtie', title:'出发前的领结', group:'双人',
    action:'先约好接触的位置。整理的人将指尖停在对方领结两侧，不用拉扯。另一人双手收在身前，先看那双手，再看同伴。',
    composition:'在整理者的外肩旁拍中近景，让领结夹在两人之间。等目光相接时按快门，别把领结裁掉。',
    cue:'扶好领结，抬头看对方。',
    people:[
      [68,27, 60,81, 76,64,101,50, 99,64,119,48, 42,108,37,139, 71,110,73,141, 1,7],
      [111,29, 119,81, 93,75,114,94, 142,73,121,94, 108,110,114,140, 137,109,143,140, -1,-10,'shy']
    ],
    front:'<path d="M102 44L111 48L119 43V54L111 50L102 55Z" fill="#a72e57" stroke="#fff0ed"/><circle cx="111" cy="49" r="2.6" fill="#ffce6d"/>'
  },
  {
    id:'pose-scmap', title:'迷路的搭档', group:'双人',
    action:'两人从地图两侧靠近，各托住一端。一人指向地图上的路口，另一人沿着指尖看过去，再伸手指向画外。',
    composition:'机位略高，向下拍出地图的折面。让两条手臂形成从地图到远处的引导线，指尖前方留白。',
    cue:'一个找路口，一个指出口。',
    people:[
      [64,34, 42,82, 35,78,62,67, 87,80,82,57, 27,111,13,137, 69,104,71,136, 1,13,'wow'],
      [111,32, 125,83, 102,76,121,62, 151,43,170,30, 106,112,96,141, 148,108,155,137, 1,-7]
    ],
    front:`<path d="M61 58L80 62L101 55L119 60V79L101 74L80 82L61 78Z" fill="#fff4c8" stroke="#927056" stroke-linejoin="round"/>
      <path d="M80 62V82M101 55V74" stroke="#c3a576" fill="none"/>
      <path d="M66 73L76 68L87 72L96 64L110 67" stroke="#389388" stroke-width="2.5" stroke-dasharray="4 2" fill="none"/>
      <circle cx="110" cy="67" r="3" fill="#d64863"/>`
  },
  {
    id:'pose-scrivals', title:'开赛前碰拳', group:'双人',
    action:'两人面对面站稳，各自把外侧手收在腰间。里侧手轻握拳，向中间平伸，拳面隔一点距离停住，目光看着对方。',
    composition:'把机位放到拳头的高度，取两人半身。让拳头之间的窄缝对准亮背景，拍下接近但还没碰到的一刻。',
    cue:'目光别躲，拳头到中间就停。',
    people:[
      [42,31, 35,83, 12,71,36,82, 69,70,84,48, 22,113,15,142, 63,107,73,139, 1,8,'angry'],
      [138,31, 145,83, 111,70,96,48, 168,71,144,82, 117,107,107,139, 158,113,165,142, -1,-8,'angry']
    ],
    front:'<path d="M90 30V38M90 58V65M82 33L85 38M98 33L95 38" stroke="#ec8652" fill="none" stroke-width="2" stroke-linecap="round"/>'
  },
  {
    id:'pose-scdoublepeek', title:'门后探头', group:'双人',
    action:'站在固定的门框旁。一人站着侧倾，另一人屈膝蹲低，双手各自搭住门框。两张脸一高一低，依次探出来看镜头。',
    composition:'从门框正面竖拍，用门边遮掉一部分身体。先确认上下两张脸都清楚，再抓第二个人探头的瞬间。',
    cue:'先露上面那颗脑袋，再露下面那颗。',
    people:[
      [107,33, 72,74, 63,65,79,43, 118,73,84,68, 55,95,35,120, 58,104,57,135, 1,13,'wink'],
      [117,96, 75,119, 63,105,80,84, 105,138,81,116, 49,108,37,138, 106,122,90,143, 1,14,'wow']
    ],
    front:`<path d="M24 5H79V146H24Z" fill="#5c7292" opacity=".75"/><path d="M73 5H80V146H73Z" fill="#e4edfb"/>
      <path d="M78 6V145" stroke="#49698a" stroke-width="2"/>`
  },
  {
    id:'pose-scstarwatch', title:'一起看流星', group:'双人',
    action:'并肩坐在长凳上，一人抬起外侧手指向远处高点。另一人两手撑住凳面，顺着指尖抬头，两人的下巴错开一点。',
    composition:'从两人斜前方拍横幅，在仰望方向留出大片天空。让手指避开脸颊轮廓，侧光勾出两人的鼻尖。',
    cue:'看到那颗星了吗？一起跟着它看。',
    people:[
      [51,38, 60,89, 28,79,15,102, 83,76,89,102, 41,116,62,139, 92,106,102,137, 1,-11],
      [111,40, 119,92, 90,85,113,98, 147,50,162,26, 102,119,117,143, 153,103,163,133, 1,-12,'smile']
    ],
    behind:`<path d="M11 101H152V108H11Z" fill="#8c6376"/><path d="M23 108V141M144 108V141" stroke="#674c64" stroke-width="5"/>
      <path d="M139 13L162 10" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M167 2L170 8L177 10L170 13L167 19L164 13L157 10L164 8Z" fill="#ffdf57" stroke="#fff" stroke-width="1.4"/>`
  },
  {
    id:'pose-scglass', title:'隔窗道别', group:'双人',
    action:'两人分站玻璃隔断两边，手掌停在玻璃前，一高一低。要离开的人先转动脚尖，留下的人仍望向对方的眼睛。',
    composition:'从隔断一端斜拍，利用窗框把两边分开。移动机位避开脸上的反光，拍下脚已转向、手还没收回的瞬间。',
    cue:'脚先走，手再多停一秒。',
    people:[
      [52,28, 52,81, 19,63,20,93, 80,68,85,41, 29,106,10,132, 65,110,68,140, 1,8,'sad'],
      [125,30, 138,81, 99,78,96,53, 155,77,138,96, 117,110,110,141, 154,110,161,139, -1,-6,'sad']
    ],
    behind:'<path d="M90 6V144" stroke="#547995" stroke-width="2.4"/><path d="M84 10V137M96 13V140" stroke="#fff" stroke-width="3" opacity=".8"/>'
  },

  {
    id:'pose-scapology', title:'迟到的鞠躬', group:'情绪',
    action:'双脚靠近，双手自然垂在膝盖前。上身从髋部向前倾，低头闭眼，停半拍再抬眼看看对方。',
    composition:'站在侧前方拍到膝盖以下，保留弯腰时的背部曲线。镜头随头部略微下降，抓住刚抬眼的一刻。',
    cue:'小声说对不起，等一拍再抬头。',
    people:[[111,53, 68,84, 80,79,70,106, 105,96,82,109, 66,112,59,141, 85,110,79,141, 1,15,'calm']]
  },
  {
    id:'pose-scpout', title:'偏不理你', group:'情绪',
    action:'把重心放在一条腿上，另一脚向旁边点出去。双手叉腰，一边手肘稍高，头转开一点，眼睛再偷偷瞥回来。',
    composition:'从偏低的胸口高度拍中景，保留两肘外侧的空隙。把人物放在画面一侧，在背向的那边多留一点空间。',
    cue:'头转过去，只用眼睛偷看我。',
    people:[[85,29, 99,81, 54,58,77,74, 128,51,109,73, 70,105,52,134, 106,111,105,141, -1,-11,'angry']],
    front:'<path d="M108 13L105 21L113 19L110 28" fill="none" stroke="#e85e68" stroke-width="3" stroke-linecap="round"/>'
  },
  {
    id:'pose-screunion', title:'好久不见', group:'情绪',
    action:'先站定，朝重逢的人迈一小步。两臂向两侧张开，肘关节留一点弯，视线迎向镜头，笑意慢慢放大。',
    composition:'退后拍全身，镜头略低于视线。双手和人脸都放进画面，在手臂打开、后脚刚离地的一刻连拍。',
    cue:'终于找到我了，张开手迎过来！',
    people:[[92,31, 83,83, 52,61,24,49, 128,55,154,40, 61,104,32,96, 94,112,98,141, 0,7,'smile']]
  },
  {
    id:'pose-scrain', title:'雨停之前', group:'情绪',
    action:'坐在干燥的地面，双膝收向胸前，前臂轻搭在膝上。下巴靠近手臂，视线落在鞋尖外的一小块地面。',
    composition:'相机放到膝盖的高度，从侧面横拍。给视线前方多留空，把玻璃上的雨痕放在前景一侧。',
    cue:'等雨停吧，呼一口气。',
    people:[[88,73, 66,121, 63,114,91,102, 115,109,101,86, 82,99,102,127, 95,101,118,127, 1,14,'sad']],
    behind:'<path d="M25 37L18 54M48 16L40 37M126 40L118 57M144 14L137 31M149 64L141 85M38 81L30 99" fill="none" stroke="#6399cc" stroke-width="2.2" stroke-linecap="round"/>'
  },
  {
    id:'pose-scquiet', title:'守住秘密', group:'情绪',
    action:'脚尖交错站稳，稍微往前探身。把一只手的食指停在唇前，另一只手斜向下摊开，眨一下眼睛。',
    composition:'从眼睛等高处拍近景，空出手指与鼻尖之间的小缝。对焦睁开的眼睛，保留一部分抬起的手肘。',
    cue:'嘘，别让他们发现。',
    people:[[98,30, 79,81, 59,61,35,77, 127,56,99,42, 81,112,100,139, 87,111,72,140, 0,9,'wink']],
    front:'<path d="M98 43L97 35" fill="none" stroke="#ffdcc5" stroke-width="3" stroke-linecap="round"/>'
  },
  {
    id:'pose-scsurprise', title:'居然是你', group:'情绪',
    action:'听见名字时后退小半步，肩膀轻轻向后让。双手从胸口抬向嘴边，手指松开一点，眉毛先扬起来。',
    composition:'把机位放在呼唤者的肩旁，拍到人物腰部。连拍双手刚抬起的过程，挑一张还能看见嘴角的。',
    cue:'认出他了？手先别把笑挡住。',
    people:[[81,30, 96,82, 51,57,74,43, 120,53,89,42, 66,105,47,132, 108,111,121,140, -1,-8,'wow']],
    front:'<path d="M55 17V28M55 33V34M42 21L47 30M49 34L50 36" fill="none" stroke="#dd6742" stroke-width="3" stroke-linecap="round"/>'
  },
  {
    id:'pose-scvictory', title:'通关庆祝', group:'情绪',
    action:'站稳一只脚，另一脚跟往后轻轻勾起。两手握松拳，一拳举过头顶，另一拳收到肩旁，笑着喊出角色的台词。',
    composition:'低机位竖拍全身，先给最高的拳头留空间。让抬起的鞋底和支撑腿分开，在欢呼声最响时抓拍。',
    cue:'过关啦！把拳头举起来！',
    people:[[88,32, 96,84, 53,64,48,36, 127,44,136,16, 61,100,36,82, 104,114,104,142, 0,-9,'smile']],
    front:'<path d="M148 15L159 10M150 23L163 24M146 30L153 38" stroke="#e9903f" stroke-width="2.7" stroke-linecap="round"/>'
  },
  {
    id:'pose-sclookout', title:'寻找同伴', group:'情绪',
    action:'双腿分开，身体朝前脚方向倾斜。手掌搭在眉骨上方挡光，另一手向身后摆开，视线从远处慢慢扫近。',
    composition:'从挡光手的反侧平拍，略微降低机位，确认手掌下还能看到眼睛。把远处的路或灯光留在视线方向。',
    cue:'人群里有熟悉的颜色，找找看。',
    people:[[105,34, 76,80, 58,58,31,46, 132,43,111,22, 49,102,32,131, 109,102,123,133, 1,-6]]
  },
  {
    id:'pose-screcover', title:'败局之后', group:'情绪',
    action:'在软垫上单膝跪稳，另一脚踩实。身体前倾，一只手撑在身旁，另一只手轻搭前膝，低头片刻后慢慢抬眼。',
    composition:'贴近地面，从撑地手的斜前方拍。让前臂成为引导线，等眼睛从刘海下露出来再按快门。',
    cue:'还没有结束，抬眼看前方。',
    people:[[105,71, 64,103, 68,103,52,130, 127,98,103,108, 54,133,23,134, 103,105,116,135, 1,16,'angry']],
    behind:'<path d="M13 139H130" stroke="#7977ac" stroke-width="4" stroke-linecap="round" opacity=".5"/>'
  },
  {
    id:'pose-scoath', title:'立下誓言', group:'情绪',
    action:'一腿向前站半步，背部慢慢挺直。一手握拳放在心口，另一手向下打开，先闭眼吸气，再坚定地看向前方。',
    composition:'从斜前方略微仰拍，用窗光勾出脸和肩的轮廓。竖构图把拳头与眼睛都放进画面，抓住睁眼的一瞬。',
    cue:'在心里说完誓言，睁眼。',
    people:[[91,26, 88,80, 57,66,84,54, 123,65,143,87, 71,109,57,137, 104,108,114,140, -1,-5,'calm']]
  }
];

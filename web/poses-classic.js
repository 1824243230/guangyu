// Preserve existing favorites by keeping the original IDs and order.
window.classicPoses = [
  {
    id:'pose-p1-1', title:'回眸特写', group:'单人',
    action:'肩膀斜对镜头，先看向身后，再让眼神慢慢追到镜头。',
    composition:'用前景花枝遮住一角，眼睛放在画面上方三分之一处。',
    cue:'保持肩膀不动，眼神慢慢转回来看我。',
    art:'p1-1'
  },
  {
    id:'pose-p1-2', title:'伞下侧颜', group:'道具',
    action:'伞柄放在离镜头较远的一侧，头略低，手指自然弯曲。',
    composition:'伞沿留出完整弧线，用侧逆光勾出发丝。',
    cue:'把伞往远肩靠一点，低头看伞外的雨。',
    art:'p1-2'
  },
  {
    id:'pose-p2-1', title:'霓虹侧身', group:'单人',
    action:'身体朝侧面，肩线一高一低，只把脸转向镜头。',
    composition:'让远处灯光落在发梢外侧，避免亮斑压住双眼。',
    cue:'近处的肩放松，只把脸转过来。',
    art:'p2-1'
  },
  {
    id:'pose-p2-2', title:'聆听信号', group:'道具',
    action:'一手轻扶耳机，手肘向下，目光投向画外。',
    composition:'机位稍低，给视线方向留白，背景用冷色灯带。',
    cue:'手轻轻扶住耳机，听远处的声音。',
    art:'p2-2'
  },
  {
    id:'pose-p3-1', title:'花田停步', group:'单人',
    action:'侧身慢走，摄影师喊停时回头，保持肩膀放松。',
    composition:'以花朵框住脸颊，避免地平线穿过头顶。',
    cue:'往前走两步，停，回头看我。',
    art:'p3-1'
  },
  {
    id:'pose-p3-2', title:'迎风抬头', group:'道具',
    action:'把帽子自然提在身侧，闭眼抬头，让风吹起头发。',
    composition:'保留地平线和夕阳，人物偏离中心，注意脸部补光。',
    cue:'帽子垂到身侧，闭眼迎一下风。',
    art:'p3-2'
  },
  {
    id:'pose-p4-1', title:'灯影回首', group:'单人',
    action:'放低靠镜头的肩膀，身体微转，笑意先从眼睛开始。',
    composition:'让灯笼形成对角线，眼部对焦，背景保持柔和。',
    cue:'放低近肩，转过来，眼睛先笑。',
    art:'p4-1'
  },
  {
    id:'pose-p4-2', title:'团扇夜游', group:'道具',
    action:'扇面稍微朝外，手腕贴近胸口，抬头望向灯笼。',
    composition:'人物放在左侧，灯笼在右侧形成纵深。',
    cue:'扇面朝外一点，抬头看那盏灯。',
    art:'p4-2'
  },
  {
    id:'pose-sit', title:'台阶休息', group:'坐姿',
    action:'坐在台阶前沿，一腿伸出，另一腿弯曲，手掌轻搭膝盖。',
    composition:'拍摄高度接近胸口，在伸腿方向留出空间。',
    cue:'一腿伸出去，手掌轻搭在弯起的膝盖上。',
    people:[[70,36, 65,87, 42,73,31,97, 101,63,87,92, 88,96,91,115, 107,109,136,135, 1,6]],
    behind:'<path d="M12 98H78V120H118V140H169V149H12Z" fill="#8193b8"/><path d="M12 98H78V120H118V140H169" stroke="#fff" stroke-width="3.4" fill="none"/>'
  },
  {
    id:'pose-chin', title:'窗边托腮', group:'坐姿',
    action:'一侧手肘搭在抬高的膝盖上，指背轻托下颌。',
    composition:'利用窗框作竖向引导线，人物面向柔和的窗光。',
    cue:'肘尖落到膝上，轻轻托腮，看窗外。',
    people:[[91,54, 68,102, 48,82,38,109, 110,88,99,68, 90,118,120,139, 110,92,125,130, 1,14,'shy']],
    behind:'<path d="M124 17H164V108H124Z" fill="#a4e2ff"/><path d="M123 17V108M144 17V108M164 17V108M123 61H164M110 108H173" stroke="#fff" stroke-width="4"/><path d="M14 112H82V143H14Z" fill="#b28374"/><path d="M14 111H82" stroke="#ffdfab" stroke-width="6"/>'
  },
  {
    id:'pose-jump', title:'轻盈跃起', group:'动态',
    action:'一手向斜上方伸展，另一手打开，双膝自然弯曲。',
    composition:'低机位连拍，给手指上方留足空间，背景尽量简洁。',
    cue:'手臂打开，轻轻跳一下，屈膝落地。',
    people:[[75,25, 83,76, 42,54,19,38, 111,32,131,10, 65,103,33,97, 112,89,127,116, 1,-9,'smile']],
    behind:'<path d="M18 106Q12 92 17 77M26 112Q21 107 21 101M141 124Q151 112 149 97" fill="none" stroke="#b583bc" stroke-linecap="round" stroke-width="2.4"/>'
  },
  {
    id:'pose-run', title:'飞奔入镜', group:'动态',
    action:'沿画面斜线小跑，前后手臂交替，身体微向前倾。',
    composition:'横构图预留前方空间，在两脚分开时按下快门。',
    cue:'朝那边小跑两步，手臂自然摆起来。',
    people:[[94,42, 69,90, 47,67,26,87, 115,76,133,54, 48,117,16,109, 104,102,100,137, 1,-3]],
    behind:'<path d="M11 61H32M21 50H56M4 97H32" stroke="#aa88bd" stroke-linecap="round" stroke-width="2.5"/>'
  },
  {
    id:'pose-sword', title:'剑锋出鞘', group:'道具',
    action:'呈弓步站立，道具剑斜向空处，另一只手在身后打开。',
    composition:'略低机位，剑身和肩膀错开，拍全剑尖。',
    cue:'前脚踩稳，剑尖朝斜上方的空处，后手打开。',
    people:[[83,39, 69,89, 44,71,16,75, 117,69,140,55, 46,114,26,138, 103,106,113,140, 1,5,'angry']],
    behind:'<path d="M133 64L146 46" stroke="#514077" stroke-linecap="round" stroke-width="5"/><path d="M142 45L170 10L174 9L174 15L150 51Z" fill="#fff" stroke="#4266a1" stroke-width="1.4"/><path d="M138 41L155 55" stroke="#f1ad3d" stroke-width="4.5" stroke-linecap="round"/>'
  },
  {
    id:'pose-pair', title:'背靠背', group:'双人',
    action:'两人背靠背，一人抱臂，另一人抬手，眼神各看一侧。',
    composition:'左右平衡构图，面部轮廓与背景亮处错开。',
    cue:'背轻轻靠在一起，一个抱臂，一个抬手，各看一边。',
    people:[
      [73,28, 80,81, 53,74,80,61, 88,74,62,64, 59,110,41,138, 82,111,81,141, -1,-5,'angry'],
      [108,28, 100,81, 93,73,114,90, 144,58,155,33, 99,111,100,141, 125,109,144,138, 1,5,'wink']
    ]
  },
  {
    id:'pose-highfive', title:'默契击掌', group:'双人',
    action:'两人互相靠近，同时抬起内侧手掌，外侧手自然伸展。',
    composition:'双手相遇处放在构图中心，连拍捕捉相视一笑。',
    cue:'看着对方，三、二、一，轻轻击掌！',
    people:[
      [49,33, 41,86, 17,71,0,91, 79,44,87,18, 24,111,8,137, 56,112,67,140, 1,6,'smile'],
      [131,33, 139,86, 101,44,93,18, 163,71,180,91, 124,112,113,140, 156,111,172,137, -1,-6,'smile']
    ],
    front:'<path d="M90 9V2M79 12L73 6M101 12L107 6" stroke="#ff9452" stroke-width="2.8" stroke-linecap="round"/>'
  },
  {
    id:'pose-walk', title:'步调一致', group:'双人',
    action:'并肩踏出同一侧的脚，内侧手相牵，外侧手自然摆动。',
    composition:'略低机位拍全身，用走道消失点引导视线。',
    cue:'牵好手，跟着节拍，同一只脚往前走。',
    people:[
      [54,28, 54,81, 24,69,14,94, 74,75,88,98, 36,109,28,140, 69,110,82,134, 1,5],
      [126,28, 126,81, 106,75,92,98, 158,67,174,89, 108,109,100,140, 141,110,154,134, 1,-5,'smile']
    ]
  }
];

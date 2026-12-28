// Private tools for shoots. The project gallery and its public presentation never read this store.
(() => {
  'use strict';
  const types = {job: '拍摄记录', event: '漫展计划', person: 'Coser 通讯录'};
  const tabs = {jobs: '工作台', ideas: '动作灵感', compare: '原片对比'};
  const stages = ['待拍摄', '待选片', '待修图', '修图中', '待确认', '待返片', '已返片', '已归档'];
  const grants = ['待确认', '仅私下返片', '可公开展示', '限定用途', '不授权'];
  const groups = ['单人', '坐姿', '动态', '道具', '双人'];
  const clean = (v = '') => String(v ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const uid = type => type + '-' + [...crypto.getRandomValues(new Uint8Array(16))]
    .map(v => v.toString(16).padStart(2,'0')).join('');
  const today = () => {
    const date = new Date();
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,10);
  };
  const iso = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
  const fmt = d => iso(d).replaceAll('-', '.');
  const stage = job => stages.includes(job.stage) ? job.stage : stages[0];
  const returned = job => ['已返片','已归档'].includes(stage(job));
  const dueBy = (job, date) => !returned(job) && iso(job.due) && job.due <= date;
  const late = job => !returned(job) && iso(job.due) && job.due < today();
  const options = (items, current) => items.map(item => {
    const [value, label] = Array.isArray(item) ? item : [item, item];
    return `<option value="${clean(value)}" ${current === value ? 'selected' : ''}>${clean(label)}</option>`;
  }).join('');
  const glyphs = {
    lock:'M6 10V8a6 6 0 0 1 12 0v2M5 10h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM12 14v3',
    shuffle:'M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2c2 0 3.5-1.4 5-3.5M14 9.5c1.6-2 3-3.5 5-3.5h2m-3-3 3 3-3 3',
    mirror:'M12 2v20M9 4 2 19h7ZM15 4l7 15h-7Z',
    swap:'M3 8h18l-5-5M21 16H3l5 5',
    fit:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
    minus:'M4 12h16',
    person:'M5 20a7 7 0 0 1 14 0M16 7a4 4 0 1 0-8 0 4 4 0 1 0 8 0Z',
    event:'M7 2v5M17 2v5M3 10h18M3 5h18v16H3zM8 15h2M14 15h2',
    stars:'M10 3Q11 11 18 12Q11 13 10 21Q9 13 2 12Q9 11 10 3ZM19 2v6m-3-3h6'
  };
  function glyph(name, n = 19) {
    if (!glyphs[name]) return icon(name, n);
    return `<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[name]}"/></svg>`;
  }
  const button = (action, label, symbol, key = '', css = 'soft') =>
    `<button type="button" data-st="${action}" data-key="${clean(key)}" class="${css}">${symbol ? glyph(symbol) : ''}${label}</button>`;
  const round = (action, label, symbol, key = '', active) =>
    `<button type="button" data-st="${action}" data-key="${clean(key)}" class="icon-btn" aria-label="${label}" title="${label}" ${active == null ? '' : `aria-pressed="${active}"`}>${glyph(symbol,21)}</button>`;
  const prompt = (label, name, value, extra = '') =>
    `<label>${label}<input name="${name}" value="${clean(value)}" ${extra}></label>`;
  const select = (label, name, data, selected) =>
    `<label>${label}<select name="${name}">${options(data, selected)}</select></label>`;
  const note = (label, name, value, placeholder = '') =>
    `<label>${label}<textarea name="${name}" rows="2" placeholder="${placeholder}" maxlength="1500">${clean(value)}</textarea></label>`;
  const empty = (text, action = '') => `<div class="st-empty">${glyph('camera',36)}<p>${text}</p>${action}</div>`;
  const search = (value, placeholder) =>
    `<label class="st-search">${glyph('search')}<input type="search" data-find aria-label="${placeholder}" placeholder="${placeholder}" value="${clean(value)}"></label>`;

  // Open only for each transaction so backup/restore can safely replace the database.
  function transact(put, remove = [], range) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('gy-studio', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('items', {keyPath:'id'});
      request.onerror = () => reject(new Error('无法打开工作台，请检查设备存储空间'));
      request.onsuccess = () => {
        const db = request.result;
        let tx;
        try {
          tx = db.transaction('items', put ? 'readwrite' : 'readonly');
          const store = tx.objectStore('items');
          const read = put ? null : store.getAll(range);
          if (put) {
            put.forEach(value => store.put(value));
            remove.forEach(id => store.delete(id));
          }
          tx.oncomplete = () => { db.close(); resolve(read?.result); };
          tx.onabort = () => { db.close(); reject(new Error('无法保存，请检查剩余空间后重试')); };
        } catch {
          tx?.abort();
          db.close();
          reject(new Error('工作台数据无法读写'));
        }
      };
    });
  }

  async function due() {
    const list = await transact(null, [], IDBKeyRange.bound('job-', 'job-\uffff'));
    const now = today();
    return list.filter(j => j.type==='job' && dueBy(j, now)).length;
  }

  async function previewBlob(file, max) {
    const source = URL.createObjectURL(file);
    const image = new Image();
    try {
      image.src = source;
      await image.decode();
      const scale = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(done => canvas.toBlob(done, 'image/webp', .9));
      if (!blob) throw new Error();
      return blob;
    } catch {
      throw new Error('无法读取图片，请换一张 JPG、PNG 或 WebP 图片');
    } finally {
      image.removeAttribute('src');
      URL.revokeObjectURL(source);
    }
  }

  // Eight poses from the built-in portrait sets plus hand-drawn movement studies.
  const builtIns = [
    ['回眸特写', '单人', '肩膀斜对镜头，先看向身后，再让眼神慢慢追到镜头。', '用前景花枝遮住一角，眼睛放在画面上方三分之一处。', 'p1-1'],
    ['伞下侧颜', '道具', '伞柄放在离镜头较远的一侧，头略低，手指自然弯曲。', '伞沿留出完整弧线，用侧逆光勾出发丝。', 'p1-2'],
    ['霓虹侧身', '单人', '身体朝侧面，肩线一高一低，只把脸转向镜头。', '让远处灯光落在发梢外侧，避免亮斑压住双眼。', 'p2-1'],
    ['聆听信号', '道具', '一手轻扶耳机，手肘向下，目光投向画外。', '机位稍低，给视线方向留白，背景用冷色灯带。', 'p2-2'],
    ['花田停步', '单人', '侧身慢走，摄影师喊停时回头，保持肩膀放松。', '以花朵框住脸颊，避免地平线穿过头顶。', 'p3-1'],
    ['迎风抬头', '道具', '把帽子自然提在身侧，闭眼抬头，让风吹起头发。', '保留地平线和夕阳，人物偏离中心，注意脸部补光。', 'p3-2'],
    ['灯影回首', '单人', '放低靠镜头的肩膀，身体微转，笑意先从眼睛开始。', '让灯笼形成对角线，眼部对焦，背景保持柔和。', 'p4-1'],
    ['团扇夜游', '道具', '扇面稍微朝外，手腕贴近胸口，抬头望向灯笼。', '人物放在左侧，灯笼在右侧形成纵深。', 'p4-2'],
    ['台阶休息', '坐姿', '坐在台阶前沿，一腿伸出，另一腿弯曲，手掌轻搭膝盖。', '拍摄高度接近胸口，在伸腿方向留出空间。', 'sit'],
    ['窗边托腮', '坐姿', '一侧手肘搭在抬高的膝盖上，指背轻托下颌。', '利用窗框作竖向引导线，人物面向柔和的窗光。', 'chin'],
    ['轻盈跃起', '动态', '一手向斜上方伸展，另一手打开，双膝自然弯曲。', '低机位连拍，给手指上方留足空间，背景尽量简洁。', 'jump'],
    ['飞奔入镜', '动态', '沿画面斜线小跑，前后手臂交替，身体微向前倾。', '横构图预留前方空间，在两脚分开时按下快门。', 'run'],
    ['剑锋出鞘', '道具', '呈弓步站立，道具剑斜向空处，另一只手在身后打开。', '略低机位，剑身和肩膀错开，拍全剑尖。', 'sword'],
    ['背靠背', '双人', '两人背靠背，一人抱臂，另一人抬手，眼神各看一侧。', '左右平衡构图，面部轮廓与背景亮处错开。', 'pair'],
    ['默契击掌', '双人', '两人互相靠近，同时抬起内侧手掌，外侧手自然伸展。', '双手相遇处放在构图中心，连拍捕捉相视一笑。', 'highfive'],
    ['步调一致', '双人', '并肩踏出同一侧的脚，内侧手相牵，外侧手自然摆动。', '略低机位拍全身，用走道消失点引导视线。', 'walk']
  ].map(([title,group,action,composition,art]) => ({id:'pose-'+art,title,group,action,composition,art}));

  // Coordinates describe head, waist, two elbows/hands and two knees/feet.
  function sketch(art) {
    const poses = {
      sit:   [67,36, 62,86, 44,73,34,97, 91,66,107,80, 97,93,89,135, 110,79,146,113],
      chin:  [87,33, 68,89, 56,78,41,99, 104,68,95,44, 92,99,122,137, 104,71,103,127],
      jump:  [75,25, 83,78, 48,55,24,42, 106,26,122,6, 69,105,30,96, 112,91,127,122],
      run:   [106,31, 82,78, 66,56,44,78, 124,64,139,39, 66,106,28,102, 118,83,106,128],
      sword: [77,30, 70,83, 48,65,22,68, 115,62,129,54, 51,110,26,140, 110,93,121,138],
      folded:[83,24, 89,78, 68,70,97,57, 106,73,75,58, 75,109,60,141, 94,109,97,141],
      wave:  [84,24, 89,78, 55,58,43,29, 109,66,104,91, 76,105,54,141, 96,112,94,141],
      high:  [84,27, 86,80, 57,63,34,80, 116,38,132,16, 65,105,44,138, 95,112,104,141],
      stride:[83,25, 86,78, 59,63,49,87, 111,63,132,85, 73,109,58,138, 98,107,113,138]
    };
    function figure(name, second = false) {
      const [x,y,h,k,ex,ey,px,py,fx,fy,qx,qy,lx,ly,ax,ay,rx,ry,bx,by] = poses[name];
      const color = second ? '#dd748f' : '#536fc7', shadow = second ? '#904e79' : '#36467b';
      const hand = `<path d="M${x-11} ${y+22}L${ex} ${ey} ${px} ${py}M${x+11} ${y+22}L${fx} ${fy} ${qx} ${qy}"/>`;
      return `<g stroke-linecap="round" stroke-linejoin="round" fill="none">
        <path stroke="${shadow}" stroke-width="12" d="M${h-6} ${k}L${lx} ${ly} ${ax} ${ay}M${h+6} ${k}L${rx} ${ry} ${bx} ${by}"/>
        <path stroke="#fdfaff" stroke-width="8" d="M${ax-3} ${ay}h12M${bx-3} ${by}h12"/>
        <path stroke="#ffd2b7" stroke-width="9" d="M${x} ${y}v20"/>
        <path fill="${color}" d="M${x-14} ${y+18}q14-6 28 0L${h+15} ${k+4}h-30Z"/>
        <g stroke="${color}" stroke-width="9">${hand}</g>
        <path stroke="#fff" stroke-opacity=".7" stroke-width="2" d="M${x-7} ${y+17}l8 9 7-9M${h-12} ${k}h24"/>
        <g fill="#ffdbbd"><circle cx="${px}" cy="${py}" r="4.5"/><circle cx="${qx}" cy="${qy}" r="4.5"/><circle cx="${x}" cy="${y}" r="12.5"/></g>
        <path fill="${shadow}" d="M${x-11} ${y+14}q-12-33 12-29q14 1 12 16q-3-2-6-8q-6 7-14 8l2 14Z"/>
        <circle fill="${shadow}" cx="${x+7}" cy="${y+1}" r="1.4"/>
        <path stroke="#ffcb49" stroke-width="2" d="M${x-8} ${y-3}l-3-4m3 0-3 4"/>
      </g>`;
    }
    const pair = {pair:['folded','wave'], highfive:['high','high'], walk:['stride','stride']}[art];
    const people = pair ?
      `<g transform="translate(-42 0)">${figure(pair[0])}</g><g transform="translate(222 0) scale(-1 1)">${figure(pair[1],true)}</g>` :
      (art === 'sit' || art === 'chin' ? '<path d="M5 99h87v50H5z" fill="#ffffffaa"/>' :
        art === 'sword' ? '<path d="M122 61L170 13M121 46l15 16" stroke="#f59755" stroke-width="4"/>' : '') + figure(art);
    return `<svg class="st-sketch" aria-hidden="true" viewBox="-12 -4 204 158">
      <circle cx="88" cy="72" r="67" fill="#ffffff66"/><ellipse cx="90" cy="145" rx="83" ry="4" fill="#4d569922"/>${people}</svg>`;
  }


  let active;
  function open(initial = 'jobs') {
    if (active) return;
    let tab = Object.hasOwnProperty.call(tabs, initial) ? initial : 'jobs';
    const shell = document.createElement('dialog');
    shell.className = 'studio-shell';
    shell.ariaLabel = '摄影工作台';
    shell.innerHTML = `<div class="st-base"><div class="st-head"><div class="st-width">
      ${round('back','返回','back')}<strong>光屿 <span>Studio</span></strong>
      <div class="st-tabs">${Object.entries(tabs).map(([key, name]) => button('tab',name,null,key,'')).join('')}</div>
      <span class="st-private">${glyph('lock',15)}本机私密</span>
    </div></div><div class="st-scroll"><div class="st-width st-pane">正在打开工作台…</div></div></div>
    <div class="st-toast" role="status"></div>`;
    const previousY = scrollY;
    document.documentElement.classList.add('st-lock');
    document.body.append(shell);
    shell.showModal();
    const $ = q => shell.querySelector(q);
    const pane = $('.st-pane'), scroll = $('.st-scroll');
    const layers = [];
    const data = new Map(), urls = new Map();
    const jobs = { kind: 'job', q:'', state:initial==='due'?'due':'', event:'', person:'' };
    const ideas = { group:'', q:'', mirror:false };
    let albums = [], ready = false, working = false, modified = false, timer;
    const compare = {photos: [null, null], split: 50, zoom: 1, x: 0, y: 0, expanded: false};
    const top = () => layers[layers.length - 1];
    const all = type => [...data.values()].filter(item => item.type === type);
    const rows = type => all(type).sort((a,b) => (b.updated || 0) - (a.updated || 0));
    const rec = id => data.get(id) || {};
    function source(id) {
      const key = 'image-' + id;
      const blob = rec(key).blob;
      if (!(blob instanceof Blob)) return '';
      if (!urls.has(key)) urls.set(key, URL.createObjectURL(blob));
      return urls.get(key);
    }
    function toast(message) {
      const box = $('.st-toast');
      clearTimeout(timer);
      box.textContent = message;
      timer = setTimeout(() => { box.textContent = ''; }, 2800);
    }
    function pop() {
      const layer = layers.pop();
      if (!layer) return;
      layer.cleanup?.();
      layer.remove();
      (top() || $('.st-base')).inert = false;
      layer.previous?.focus({preventScroll:true});
    }
    function modal(title, html, cls = '') {
      $('.st-toast').textContent = '';
      const layer = document.createElement('div');
      layer.className = 'st-layer ' + cls;
      layer.innerHTML = `<div class="st-dialog" role="dialog" aria-modal="true" aria-label="${clean(title)}">
        <div class="st-modal-head"><h2>${clean(title)}</h2>${round('back','关闭','close')}</div>${html}</div>`;
      layer.previous = document.activeElement;
      (top() || $('.st-base')).inert = true;
      layers.push(layer);
      shell.append(layer);
      layer.querySelector('button').focus({preventScroll:true});
      return layer;
    }
    function confirm(title, text, yes, action) {
      const layer = modal(title, `<p class="st-confirm">${clean(text)}</p><div class="st-foot">${button('back','取消')}${button('confirm',yes,null,'','primary st-delete')}</div>`);
      layer.confirm = action;
    }
    function back() {
      if (working) return true;
      if (top()) pop();
      else if (compare.expanded) { compare.expanded = false; render(); }
      else {
        active = null;
        clearTimeout(timer);
        window.removeEventListener('resize',onResize);
        urls.forEach(url => URL.revokeObjectURL(url));
        clearPair();
        shell.close();
        shell.remove();
        document.documentElement.classList.remove('st-lock');
        window.scrollTo(0,previousY);
        if (modified) window.dispatchEvent(new Event('studio-updated'));
      }
      return true;
    }
    active = { back };
    shell.oncancel = event => { event.preventDefault(); back(); };
    shell.onkeydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); back(); }
    };
    async function task(fn) {
      if (working) return;
      working = true;
      shell.setAttribute('aria-busy','true');
      try { await fn(); }
      catch (error) { toast(error.message || '操作未完成，请重试'); }
      finally { working = false; shell.removeAttribute('aria-busy'); }
    }
    async function commit(changes, removed = []) {
      await transact(changes, removed);
      modified = true;
      for (const id of removed.concat(changes.map(item => item.id))) {
        if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
        urls.delete(id);
        data.delete(id);
      }
      changes.forEach(item => data.set(item.id,item));
    }
    function render(reset = false) {
      const y = scroll.scrollTop;
      updateCompare = null;
      shell.classList.toggle('st-expanded',compare.expanded);
      shell.querySelectorAll('.st-tabs button').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.key === tab)));
      pane.innerHTML = tab === 'jobs' ? jobView() : tab === 'ideas' ? ideasView() : compareView();
      if (tab === 'compare' && compare.photos.every(Boolean)) wireCompare();
      scroll.scrollTop = reset ? 0 : y;
    }
    function refreshList() {
      const list = $('.st-results');
      if (list) list.innerHTML = tab === 'jobs' ? jobList() : ideaList();
    }

    // Plan, contact and shoot records refer to one another by ID.
    const personName = job => rec(job.person).name || job.nickname || '未命名';
    function deadline(job) {
      if (returned(job)) return fmt(job.sent) ? fmt(job.sent) + ' 已返片' : '已返片';
      if (!iso(job.due)) return '未约定返片日';
      const days = Math.round((Date.parse(job.due) - Date.parse(today())) / 86400000);
      return days < 0 ? `逾期 ${-days} 天` : !days ? '今天到期' : days <= 7 ? `还剩 ${days} 天` : fmt(job.due) + ' 前返片';
    }
    function progress(items) {
      const complete = items.filter(returned).length;
      return `<div class="st-progress"><progress max="${items.length || 1}" value="${complete}"></progress><small>已返 ${complete} / ${items.length}</small></div>`;
    }
    function jobView() {
      const list = all('job');
      const isJob = jobs.kind === 'job';
      const stats = [['','全部拍摄',list.length],['todo','待返片',list.filter(a=>!returned(a) && stage(a)!==stages[0]).length],
        ['late','已逾期',list.filter(late).length],['已返片','已返片',list.filter(returned).length]];
      const label = {event:'新建漫展',person:'添加 Coser',job:'快速记录'}[jobs.kind];
      return `<div class="st-banner"><div>
        <div class="st-kicker">${glyph('event',15)} ${fmt(today())}</div>
        <h1>拍摄工作台</h1>${progress(list)}
      </div></div>
      <div class="st-stats">${stats.map(([key,name,n]) =>
        `<button data-st="stat" data-key="${key}" aria-pressed="${isJob && jobs.state===key}"><b>${n}</b>${name}</button>`).join('')}</div>
      <div class="st-row"><div class="st-sections">${Object.entries(types).map(([key,name]) =>
        `<button data-st="kind" data-key="${key}" aria-pressed="${jobs.kind === key}">${name}</button>`).join('')}</div>
        ${button('create',label,'add',jobs.kind,'primary')}</div>
      <div class="st-filter">${search(jobs.q, isJob ? '搜索 Coser、角色、场次或文件名' : jobs.kind === 'person' ? '搜索姓名、联系方式或备注' : '搜索漫展或地点')}
        ${isJob ? `<select data-filter="state" aria-label="筛选进度">${options([['','全部进度'],['todo','全部待返'],['due','今天到期或逾期'],['late','已逾期'],['today','今天到期'], ...stages],jobs.state)}</select>
          <select data-filter="event" aria-label="筛选漫展">${options([['','全部漫展'], ...rows('event').map(e=>[e.id,e.name])],jobs.event)}</select>` : ''}
      </div>
      ${jobs.person ? button('unfilter',clean(rec(jobs.person).name),'close') : ''}
      <div class="st-results">${jobList()}</div>`;
    }
    function avatar(id, fallback) {
      return source(id)
        ? `<button class="st-thumb" data-st="inspect" data-key="${id}" aria-label="放大现场识别照"><img src="${source(id)}" loading="lazy" alt="现场识别照"></button>`
        : `<span class="st-thumb">${clean(Array.from(String(fallback))[0])}</span>`;
    }
    function jobList() {
      const {kind, q, event, person, state} = jobs;
      let list = rows(kind);
      if (kind === 'job') {
        list = list.filter(a => (!event || event===a.event) && (!person || person===a.person) &&
          (!state || state === stage(a) || (state==='已返片' && returned(a)) || (state==='late' && late(a)) ||
           (state==='due' && dueBy(a,today())) ||
           (state==='today' && !returned(a) && a.due===today()) ||
           (state==='todo' && !returned(a) && stage(a)!==stages[0])));
        // Put overdue deliveries first. Finished work stays at the bottom.
        list.sort((a,b) => Number(returned(a)) - Number(returned(b)) ||
          (iso(a.due) || '9999').localeCompare(iso(b.due) || '9999'));
      }
      if (kind==='event') list.sort((a,b) => Number(iso(a.date)<today())-Number(iso(b.date)<today()) || iso(a.date).localeCompare(iso(b.date)));
      if (q.trim()) list = list.filter(a =>
        [a.name,a.contact,a.role,a.title,a.notes,a.location,a.files,a.date,rec(a.event).name,personName(a),rec(a.person).contact]
        .join(' ').toLowerCase().includes(q.trim().toLowerCase()));
      if (!list.length) {
        if (all(kind).length) return empty('没有符合条件的记录', button('unfilter','清除筛选'));
        return empty({job:'还没有拍摄记录。现场拍完，记下角色和照片编号。',event:'添加漫展日期、地点与拍摄安排。',person:'记录昵称和联系方式，便于后续返片。'}[kind]);
      }
      if (kind==='job') return `<div class="st-jobs">${list.map(j=>{
        const name = personName(j), eventName = rec(j.event).name;
        const details = [fmt(j.date),j.time,eventName,j.files].filter(Boolean).join(' · ');
        return `<article class="st-job">
          ${avatar(source(j.id) ? j.id : j.person, name)}
          <button data-st="edit" data-key="${j.id}" class="st-main">
            <b>${clean(name)}${j.role ? ' · '+clean(j.role) : ''}</b>
            <span>${clean(details)}</span>
            <small class="${late(j)?'st-urgent':''}">${deadline(j)}</small>
          </button>
          <div class="st-job-actions"><button data-st="edit" data-key="${j.id}" class="st-stage ${returned(j)?'st-done':''}">${stage(j)}</button>
          ${returned(j) ? button('edit','查看记录',null,j.id,'st-next') :
             button('advance','下一步','right',j.id,'st-next')}</div></article>`;
      }).join('')}</div>`;
      const records = all('job');
      return `<div class="st-index">${list.map(item=>{
        const linked = records.filter(j=>j[kind]===item.id);
        const event = kind==='event';
        const image = source(item.id) ? item.id : linked.find(j=>source(j.id))?.id;
        const sub = event ? [fmt(item.date),item.location] : [item.contact,item.role];
        return `<article><div class="st-card-head">${event ? `<span class="st-thumb">${glyph('event',24)}</span>` : avatar(image,item.name)}
          <button data-st="edit" data-key="${item.id}" class="st-main"><b>${clean(item.name)}</b><span>${clean(sub.filter(Boolean).join(' · ') || '未填写联系方式')}</span></button>
          ${round('edit','编辑','edit',item.id)}</div>
          ${item.notes ? `<p class="st-small">${clean(item.notes)}</p>` : ''}
          ${progress(linked)}
          <div class="st-row">${button('link','拍摄记录','right',item.id,'st-link')}${button('shoot','记一组','add',item.id)}</div></article>`;
      }).join('')}</div>`;
    }

    function attachControl(item) {
      return `<div class="st-attachment"><label class="st-upload">
        <input type="file" data-file accept="image/*" aria-label="${item.type === 'idea' ? '参考图片' : '现场识别照'}">
        <span data-preview>${source(item.id) ? `<img src="${source(item.id)}" alt="">` : glyph('camera',26)}</span>
        ${item.type==='idea'?'导入参考图片':'选择现场识别照'}
      </label>${button('remove-preview','移除',null,'','st-link')}</div>`;
    }
    function jobFields(item) {
      const people = rows('person'), events = rows('event');
      const event = item.event || (!item.id && jobs.event) || '';
      const person = item.person || (!item.id && jobs.person) || '';
      const date = iso(item.date) || iso(rec(event).date) || today();
      return `<div class="st-duo">
        ${select('关联漫展','event',[['','自由约拍'], ...events.map(e=>[e.id,e.name])],event)}
        ${select('Coser','person',[['','新增 Coser'], ...people.map(p=>[p.id,p.name])],person)}
      </div><div class="st-duo" data-new-person>
        ${prompt('昵称','name',item.nickname,'maxlength="50" placeholder="Coser 昵称"')}
        ${prompt('联系方式','contact','','maxlength="120" placeholder="微信、QQ 等"')}
      </div><div class="st-person-summary"></div>
      ${prompt('角色 / 作品','role',item.role,'maxlength="100" placeholder="角色名或作品名"')}
      <div class="st-duo">
        ${prompt('拍摄日期','date',date,'type="date" required')}
        ${prompt('场次时间','time',item.time,'type="time"')}
      </div>
      ${attachControl(item)}
      ${prompt('照片编号或文件名','files',item.files,'maxlength="180" placeholder="如 DSC_0120 至 DSC_0148"')}
      <div class="st-duo">
        ${select('拍摄进度','stage',stages,item.stage || (date > today() ? '待拍摄' : '待选片'))}
        ${prompt('约定返片日','due',iso(item.due),'type="date"')}
      </div>
      ${select('关联相册','album',[['','暂不关联'],...albums.map(a=>[a.id,a.title])],item.album)}
      ${select('作品授权','grant',grants,item.grant)}
      ${note('授权备注','rights',item.rights,'可发布的平台、署名要求等')}
      <small>授权仅作记录，不会自动改变相册的公开范围。</small>
      ${note('拍摄与返片备注','notes',item.notes,'修图偏好、交付数量或返片链接等')}`;
    }
    function edit(type, item = {}) {
      const title = item.id ? '编辑' : '新增';
      const label = {job:'拍摄记录',event:'漫展计划',person:'Coser',idea:'灵感'}[type];
      const fields = type === 'job' ? jobFields({...item,type}) : type==='idea' ?
        attachControl({...item,type}) + prompt('灵感标题','title',item.title,'maxlength="50" required') +
        select('分类','group',groups,item.group) + note('动作提示','action',item.action) +
        note('构图建议','composition',item.composition) :
        type === 'person' ? attachControl({...item,type}) + prompt('Coser 昵称','name',item.name,'maxlength="50" required') +
        prompt('联系方式','contact',item.contact,'maxlength="120"') +
        prompt('常出角色','role',item.role,'maxlength="100"') +
        note('备注','notes',item.notes,'称呼、妆造偏好或沟通事项') :
        prompt('漫展名称','name',item.name,'required maxlength="70"') +
        prompt('漫展日期','date',iso(item.date)||today(),'type="date" required') +
        prompt('场馆与集合地点','location',item.location,'maxlength="160"') +
        note('拍摄安排','notes',item.notes,'入场时间、集合点、器材与场次');
      const layer = modal(title + label, `<form class="st-form">
        <div class="st-fields">${fields}</div>
        <div class="st-foot">${item.id ? button('delete','删除','trash',item.id,'st-link st-urgent') : ''}
          <button type="submit" class="primary">保存${type==='job'?'记录':''}</button></div>
      </form>`);
      const form = layer.querySelector('form');
      let fileURL = '', remove = false;
      const clear = () => { if (fileURL) URL.revokeObjectURL(fileURL); fileURL = ''; };
      layer.cleanup = clear;
      const file = form.querySelector('[data-file]');
      if (file) {
        const reset = layer.querySelector('[data-st=remove-preview]');
        reset.hidden = !source(item.id);
        reset.onclick = () => {
          clear(); remove = true; file.value = ''; reset.hidden = true;
          form.querySelector('[data-preview]').innerHTML = glyph('camera',26);
        };
        file.onchange = () => {
          if (!file.files.length) return;
          clear(); remove = false; reset.hidden = false;
          fileURL = URL.createObjectURL(file.files[0]);
          form.querySelector('[data-preview]').innerHTML = `<img src="${fileURL}" alt="">`;
          if (type==='idea' && !form.elements.title.value) {
            form.elements.title.value = file.files[0].name.replace(/\.[^.]+$/,'').slice(0,50);
          }
        };
      }
      if (type === 'job') {
        const fields = form.elements;
        let stageChosen = Boolean(item.id);
        fields.stage.onchange = () => { stageChosen = true; };
        fields.date.onchange = () => {
          if (!stageChosen) fields.stage.value = fields.date.value > today() ? '待拍摄' : '待选片';
        };
        const who = () => {
          const person = rec(fields.person.value);
          form.querySelector('[data-new-person]').hidden = !!person.id;
          fields.name.required = !person.id;
          const contact = form.querySelector('.st-person-summary');
          contact.hidden = !person.contact;
          contact.textContent = person.contact || '';
          if (!fields.role.value && person.role) fields.role.value = person.role;
        };
        fields.person.onchange = who;
        fields.event.onchange = () => {
          const e = rec(fields.event.value);
          if (!item.id && iso(e.date)) {
            fields.date.value = e.date;
            fields.date.onchange();
          }
        };
        who();
      }
      form.onsubmit = event => {
        event.preventDefault();
        task(async () => {
          const v = Object.fromEntries([...new FormData(form)].map(([k,s])=>[k,String(s).trim()]));
          const row = {...v,type,id:item.id || uid(type),updated:Date.now()};
          const changes = [row], removed = [];
          if (type === 'idea' ? !v.title : !v.name && !v.person) throw new Error('请填写名称');
          if (type === 'job') {
            if (row.due && row.due < row.date) throw new Error('返片日期不能早于拍摄日期');
            if (!row.person) {
              row.person = uid('person');
              changes.push({type:'person',id:row.person,name:v.name,contact:v.contact,updated:row.updated});
            }
            delete row.name;
            delete row.contact;
            if (returned(row)) row.sent = iso(item.sent)||today();
          }
          if (file?.files.length) {
            const blob = await previewBlob(file.files[0],type==='idea'?2000:1080);
            changes.push({id:'image-'+row.id,blob});
          } else if (remove) removed.push('image-'+row.id);
          if (type==='idea' && !file?.files.length && (remove || !source(item.id))) throw new Error('请选择参考图片');
          await commit(changes,removed);
          pop();
          if (type==='idea') {
            if (top()) pop();
            ideas.group=''; ideas.q='';
          } else {
            jobs.kind=type; jobs.q=''; jobs.state='';
            if (jobs.person !== row.person) jobs.person='';
            if (jobs.event !== row.event) jobs.event='';
          }
          render(true);
          toast('已保存' + label);
        });
      };
    }


    function erase(item) {
      const linked = all('job').filter(job=>job[item.type]===item.id);
      const subtitle = linked.length ? `将保留关联的 ${linked.length} 组拍摄记录。${item.type==='person'?'原昵称将随记录保留。':''}` : '';
      confirm('确认删除', `删除「${item.name || item.title || item.role || personName(item)}」？${subtitle}工作台中的这项删除无法撤销。`, '删除', async () => {
        const changes = linked.map(j=>({...j,[item.type]:'',nickname:personName(j)}));
        if (item.type==='idea') {
          const next = flags();
          next.favorites = next.favorites.filter(id=>id!==item.id);
          next.done = next.done.filter(id=>id!==item.id);
          changes.push(next);
        }
        await commit(changes,[item.id,'image-'+item.id]);
        while (top()) pop();
        if (jobs.event===item.id) jobs.event='';
        if (jobs.person===item.id) jobs.person='';
        render();
        toast('已删除');
      });
    }
    function advance(job) {
      const next = stages[stages.indexOf(stage(job))+1];
      if (!next) return;
      const layer = modal('更新拍摄进度',
        `<p class="st-confirm">${clean([personName(job),job.role].filter(Boolean).join(' · '))}</p>
        <div class="st-steps">${stages.map(name=>`<button data-st="stage" data-key="${name}" aria-pressed="${stage(job)===name}">
          ${name}${stage(job)===name ? glyph('check') : name===next ? '<small>下一步</small>' : ''}</button>`).join('')}</div>`);
      layer.job = job;
    }

    // Inspiration and checklist
    function flags() {
      const state = rec('idea-state');
      const ids = v => Array.isArray(v) ? v.filter(id=>typeof id === 'string') : [];
      return {id:'idea-state',type:'flags',favorites:ids(state.favorites),done:ids(state.done)};
    }
    let built = builtIns;
    try {
      const useSamples = JSON.parse(localStorage.getItem('gy:profile'))?.samples !== false;
      const order = JSON.parse(localStorage.getItem('gy:sampleOrder'));
      built = builtIns.filter(i => {
        if (!i.art.includes('-')) return true;
        const visible = order?.[i.art.slice(0,2)];
        return useSamples && (!Array.isArray(visible) || visible.includes(i.art));
      });
    } catch { /* Default to the bundled examples. */ }
    const catalog = () => [...rows('idea'), ...built];
    const byId = id => catalog().find(item=>item.id===id);
    function posePicture(item) {
      if (item.type==='idea') {
        return source(item.id) ? `<img src="${source(item.id)}" alt="${clean(item.title)}" loading="lazy">` : '图片缺失';
      }
      if (item.art.includes('-')) return `<img src="assets/photos/${item.art}.webp" alt="${item.title}" loading="lazy">`;
      return sketch(item.art);
    }
    function filteredIdeas() {
      const state = flags(), query = ideas.q.trim().toLowerCase();
      return catalog().filter(i => ([i.title,i.group,i.composition,i.action].join(' ').toLowerCase().includes(query)) &&
        (!ideas.group || ideas.group === i.group || (ideas.group==='mine' && i.type==='idea') ||
        (ideas.group==='like' && state.favorites.includes(i.id)) ||
        (ideas.group==='done' && state.done.includes(i.id)) ||
        (ideas.group==='todo' && !state.done.includes(i.id))));
    }
    function ideasView() {
      const list = catalog(), done = flags().done;
      const count = list.filter(i=>done.includes(i.id)).length;
      const tabs = [['','全部'],['mine','我的参考'],['like','收藏'],...groups.map(g=>[g,g]),['todo','未完成'],['done','已完成']];
      return `<div class="st-row st-intro"><div><div class="st-kicker">${glyph('stars',16)} POSING GUIDE</div><h1>动作灵感</h1></div>
        <div class="st-buttons">${button('random','随机','shuffle')}${button('create','导入参考','add','idea','primary')}</div></div>
        <div class="st-idea-toolbar">${search(ideas.q,'搜索动作或构图')}
          <div class="st-progress"><progress value="${count}" max="${list.length || 1}"></progress>
          ${button('checklist',`已拍 ${count} / ${list.length}`,'check','','st-link')}</div>
        </div>
        <div class="st-cats">${tabs.map(([id,label])=>`<button data-st="group" data-key="${id}" aria-pressed="${ideas.group===id}">${label}</button>`).join('')}</div>
        <div class="st-results">${ideaList()}</div>`;
    }
    function ideaList() {
      const {favorites,done} = flags();
      const list = filteredIdeas();
      if (!list.length) {
        if (ideas.group==='mine' && !ideas.q) return empty('导入自己的参考图片，添加动作和构图笔记。');
        return empty('当前没有符合条件的动作',button('all-ideas','查看全部'));
      }
      return `<div class="st-idea-grid">${list.map(i=>
        `<article class="st-idea">
          <button data-st="pose" data-key="${i.id}"><span class="st-art">${posePicture(i)}</span>
            <strong>${clean(i.title)}</strong><small>${clean(i.group)}${done.includes(i.id)?' · 已拍摄':''}</small></button>
          ${round('favorite',favorites.includes(i.id)?'取消收藏':'收藏动作','heart',i.id,favorites.includes(i.id))}
          ${round('done',done.includes(i.id)?'取消已拍':'标为已拍','check',i.id,done.includes(i.id))}
        </article>`).join('')}</div>`;
    }
    function pose(id) {
      const item = byId(id);
      if (!item) return;
      const state = flags(), liked = state.favorites.includes(id), done = state.done.includes(id);
      if (top()?.classList.contains('st-pose')) pop();
      const layer = modal(item.title, `<div class="st-pose-body">
        <div class="st-art ${ideas.mirror?'st-mirrored':''}">${posePicture(item)}</div>
        <div class="st-guidance">
          <div class="st-row"><span class="st-stage">${clean(item.group)}</span>
            <div class="st-buttons">
              ${item.type==='idea'?round('edit','编辑参考','edit',id):''}
              ${round('mirror','镜像参考','mirror',id,ideas.mirror)}
              ${round('favorite',liked?'取消收藏':'收藏动作','heart',id,liked)}
            </div>
          </div>
          ${item.action?`<h3>动作提示</h3><p>${clean(item.action)}</p>`:''}
          ${item.composition?`<h3>构图建议</h3><p>${clean(item.composition)}</p>`:''}
        </div>
        </div><div class="st-foot st-pose-foot">
          ${button('next-pose','换一个','shuffle',id)}
          ${button('done',done?'已拍摄 · 撤销':'标为已拍','check',id,done?'soft':'primary')}
        </div>`,'st-pose');
      layer.item = item;
    }
    async function toggleFlag(key,id) {
      const state = flags(), list = state[key];
      if (list.includes(id)) list.splice(list.indexOf(id),1);
      else list.push(id);
      await commit([state]);
      const scrollX = $('.st-cats').scrollLeft;
      render();
      $('.st-cats').scrollLeft = scrollX;
      if (top()) pose(id);
    }
    function randomPose(skip) {
      let list = filteredIdeas();
      if (list.length>1) list = list.filter(i=>i.id!==skip);
      if (!list.length) return toast('当前筛选没有其他动作');
      pose(list[Math.floor(Math.random()*list.length)].id);
    }
    function checklist() {
      const state = flags(), list = catalog().filter(i=>state.done.includes(i.id));
      modal('已拍清单', `<div class="st-summary">
        ${list.length?list.map(i=>`<div class="st-row">${glyph('check')}<span>${clean(i.title)}</span> <small>${clean(i.group)}</small></div>`).join(''):'在参考图上点勾，把拍过的动作加入清单。'}
        </div>${list.length ? `<div class="st-foot">${button('reset','重置清单','trash')}</div>`:''}`);
    }


    // Comparison is deliberately temporary. Neither photo is published or persisted here.
    function clearPair() {
      compare.photos.forEach(photo => { if (photo) URL.revokeObjectURL(photo.url); });
      compare.photos = [null,null];
      compare.expanded = false;
    }
    async function setPhoto(side, blob, name) {
      const url = URL.createObjectURL(blob);
      const image = new Image();
      try {
        image.src = url;
        await image.decode();
      } catch {
        URL.revokeObjectURL(url);
        throw new Error('无法打开图片，请换一张可预览的照片');
      } finally { image.removeAttribute('src'); }
      if (compare.photos[side]) URL.revokeObjectURL(compare.photos[side].url);
      compare.photos[side] = {url,name};
      Object.assign(compare,{zoom:1,x:0,y:0,split:50});
      if (top()) pop();
      render(true);
    }
    function choosePhoto(side) {
      const list = albums.map(a=>`<div class="st-album"><h3>${clean(a.title)}</h3><div>
        ${a.photos.map(p => `<button data-st="pick" data-key="${clean(p.id)}" title="${clean(p.name)}">
            <img src="${clean(p.thumb)}" alt="${clean(p.name)}" loading="lazy"></button>`).join('')}
        </div></div>`).join('');
      const layer = modal('从相册选择'+ (side?'成片':'原片'), `<div class="st-choices">${list||empty('还没有导入的照片，可直接从设备选择。')}</div>`);
      layer.side = side;
    }
    function slots() {
      return compare.photos.map((photo,i)=>{
        const label = i?'成片':'原片';
        return `<div class="st-slot">
          <label class="st-upload"><input type="file" data-side="${i}" accept="image/*" aria-label="选择${label}">
            ${photo?`<img src="${photo.url}" alt="">`:glyph('upload',24)}
            <span><b>${label}</b><small>${photo ? clean(photo.name) : '从设备选择'}</small></span>
          </label>
          ${albums.length ? button('choose','从相册选',null,i,'st-link') : ''}
        </div>`;
      }).join('');
    }
    function compareView() {
      const [a,b] = compare.photos;
      const paired = a && b;
      return `<div class="st-compare">
        <div class="st-row st-intro"><div><div class="st-kicker">${glyph('lock',14)} 仅本次查看</div><h1>原片与成片</h1></div>
          ${a||b ? button('clear','清空','trash') : ''}
        </div>
        <div class="st-slots ${paired?'':'st-start'}">${slots()}</div>
        ${paired ? `<div class="st-stage-compare" tabindex="0" role="slider" aria-label="原片与成片分界线" aria-valuemin="0" aria-valuemax="100">
          <img src="${b.url}" alt="成片">
          <div class="st-before"><img src="${a.url}" alt="原片"></div>
          <div class="st-divider"><i>${glyph('swap',20)}</i></div>
          <span>原片</span><span>成片</span>
        </div>
        <div class="st-compare-controls">
          ${round('swap','交换图片','swap')}
          ${round('minus','缩小','minus')}
          <button data-st="fit" aria-label="重置缩放"></button>
          ${round('plus','放大','add')}
          ${round('expand',compare.expanded?'退出全屏':'全屏对比','fit',null,compare.expanded)}
        </div>
        <p class="st-small">拖动分界线查看差异，双指缩放，放大后拖动图片平移。</p>` :
        `<p class="st-small">选择同一画面的两张照片，拖动分界线对比细节。关闭工作台后自动清空，不会加入作品展示。</p>`}
      </div>`;
    }

    let updateCompare;
    function wireCompare() {
      const stage = $('.st-stage-compare');
      const pointers = new Map();
      let gesture;
      const clamp = (x,l,r) => Math.max(l,Math.min(r,x));
      const dist = (p,q) => Math.hypot(p.x-q.x, p.y-q.y);
      const pan = (x,y) => {
        const image = stage.querySelector('img');
        const w = stage.clientWidth, h = stage.clientHeight;
        const ratio = (image.naturalWidth / image.naturalHeight) || w/h;
        const maxX = Math.max(0,(Math.min(w,h*ratio)*compare.zoom-w)/2);
        const maxY = Math.max(0,(Math.min(h,w/ratio)*compare.zoom-h)/2);
        compare.x = clamp(x,-maxX,maxX);
        compare.y = clamp(y,-maxY,maxY);
      };
      updateCompare = () => {
        pan(compare.x, compare.y);
        stage.style.setProperty('--cut', compare.split+'%');
        stage.style.setProperty('--photo-transform',`translate(${compare.x}px,${compare.y}px) scale(${compare.zoom})`);
        stage.setAttribute('aria-valuenow',Math.round(compare.split));
        $('.st-compare-controls [data-st=fit]').textContent = Math.round(compare.zoom*100)+'%';
        $('.st-compare-controls [data-st=minus]').disabled = compare.zoom<=1;
        $('.st-compare-controls [data-st=plus]').disabled = compare.zoom>=5;
      };
      const point = e => {
        const rect = stage.getBoundingClientRect();
        return {x:e.clientX-rect.left, y:e.clientY-rect.top};
      };
      const split = x => { compare.split=clamp(x,0,100); updateCompare(); };
      const begin = () => {
        const [a,b] = pointers.values();
        gesture = {a,b,zoom:compare.zoom,x:compare.x,y:compare.y,
          slide:compare.zoom===1 || Math.abs(a.x-stage.clientWidth*compare.split/100)<26};
      };
      stage.onpointerdown = e => {
        if (e.button || pointers.size===2) return;
        stage.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId,point(e));
        begin();
      };
      stage.onpointermove = e => {
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId,point(e));
        const [a,b] = pointers.values(), g = gesture;
        if (b) {
          compare.zoom = clamp(g.zoom*dist(a,b)/Math.max(1,dist(g.a,g.b)),1,5);
          const magnify = compare.zoom/g.zoom;
          const w = stage.clientWidth, h = stage.clientHeight;
          pan((a.x+b.x-w-(g.a.x+g.b.x-w-2*g.x)*magnify)/2,
              (a.y+b.y-h-(g.a.y+g.b.y-h-2*g.y)*magnify)/2);
        } else if (g.slide) return split(100*a.x/stage.clientWidth);
        else pan(g.x+a.x-g.a.x,g.y+a.y-g.a.y);
        updateCompare();
      };
      stage.onpointerup = stage.onpointercancel = e => {
        if (!pointers.delete(e.pointerId)) return;
        if (pointers.size) { begin(); gesture.slide=false; }
      };
      stage.onkeydown = e => {
        const x = {ArrowLeft:compare.split-3,ArrowRight:compare.split+3,Home:0,End:100}[e.key];
        if (typeof x==='number') { e.preventDefault(); split(x); }
      };
      stage.querySelector('img').onload = () => { if (stage.isConnected) updateCompare(); };
      updateCompare();
    }

    function setJobs(kind, extras={}) {
      Object.assign(jobs,{kind,q:'',state:'',person:'',event:''},extras);
      render(true);
    }
    function drawGroup(key) {
      ideas.group = key;
      const x = $('.st-cats').scrollLeft;
      render();
      $('.st-cats').scrollLeft = x;
    }
    function onResize() {
      if (tab==='compare' && compare.photos.every(Boolean) && updateCompare) updateCompare();
    }
    window.addEventListener('resize',onResize);
    shell.addEventListener('input', event => {
      if (!event.target.hasAttribute('data-find')) return;
      (tab==='jobs'?jobs:ideas).q = event.target.value;
      refreshList();
    });
    shell.addEventListener('change', event => {
      const field = event.target;
      if (field.dataset.filter) {
        jobs[field.dataset.filter] = field.value;
        render();
      } else if (field.dataset.side != null && field.files.length) {
        const file = field.files[0];
        field.value = '';
        task(()=>setPhoto(+field.dataset.side,file,file.name));
      }
    });
    shell.onclick = event => {
      event.stopPropagation();
      const control = event.target.closest('button[data-st]');
      if (!control || working || (!ready && control.dataset.st!=='back')) return;
      const {st:action,key} = control.dataset;
      const item = rec(key);
      switch(action) {
        case 'back': back(); break;
        case 'tab': $('.st-toast').textContent=''; tab=key; render(true); break;
        case 'kind': setJobs(key); break;
        case 'stat': setJobs('job',{state:key}); break;
        case 'unfilter': setJobs(jobs.kind); break;
        case 'link': setJobs('job',{[item.type]:key}); break;
        case 'shoot': edit('job',{[item.type]:key}); break;
        case 'create': edit(key); break;
        case 'edit': edit(item.type,item); break;
        case 'delete': erase(item); break;
        case 'inspect': modal('现场识别照', `<img class="st-inspect" src="${source(key)}" alt="现场识别照">`); break;
        case 'confirm': task(top().confirm); break;
        case 'advance': advance(item); break;
        case 'stage': {
          const job = top().job;
          const update = {...job,stage:key,updated:Date.now(),sent:returned({stage:key})?iso(job.sent)||today():''};
          task(async()=>{ await commit([update]); pop(); render(); toast('已更新为' + key); });
          break;
        }
        case 'group': drawGroup(key); break;
        case 'all-ideas': ideas.q=''; drawGroup(''); break;
        case 'pose': ideas.mirror=false; pose(key); break;
        case 'mirror': {
          ideas.mirror=!ideas.mirror;
          top().querySelector('.st-art').classList.toggle('st-mirrored',ideas.mirror);
          control.setAttribute('aria-pressed',String(ideas.mirror));
          break;
        }
        case 'random': randomPose(); break;
        case 'next-pose': randomPose(key); break;
        case 'favorite': case 'done': task(()=>toggleFlag(action==='done'?'done':'favorites',key)); break;
        case 'checklist': checklist(); break;
        case 'reset': confirm('重置已拍清单','清除所有动作的已拍标记？收藏与参考图片会保留。','重置',async()=>{
          await commit([{...flags(),done:[]}]);
          pop(); pop(); render(); toast('清单已重置');
        }); break;
        case 'choose': choosePhoto(+key); break;
        case 'pick': {
          const photo = albums.flatMap(a=>a.photos).find(p=>p.id===key);
          task(async()=>setPhoto(top().side,await library.full(key),photo.name));
          break;
        }
        case 'swap': compare.photos.reverse(); render(); break;
        case 'fit': Object.assign(compare,{x:0,y:0,zoom:1,split:50}); updateCompare(); break;
        case 'minus': case 'plus':
          compare.zoom = Math.min(5,Math.max(1,compare.zoom+(action==='plus' ? .5 : -.5)));
          updateCompare(); break;
        case 'expand': compare.expanded=!compare.expanded; render(); break;
        case 'clear': clearPair(); render(); break;
      }
    };

    Promise.all([transact(), window.library?.load().catch(()=>[]) || []]).then(([items,available])=>{
      if (!shell.isConnected) return;
      albums = available;
      for (const item of items) {
        if (!item || typeof item.id!=='string') continue;
        if (/^image-(person|job|idea)-[a-f0-9]{32}$/.test(item.id) && item.blob instanceof Blob) data.set(item.id,item);
        else if (item.id==='idea-state' && item.type==='flags') data.set(item.id,item);
        else if (/^(person|event|job|idea)-[a-f0-9]{32}$/.test(item.id) && item.id.startsWith(item.type+'-')) data.set(item.id,item);
      }
      ready=true; render(true);
    }).catch(error=>{
      ready=true;
      pane.textContent = error.message || '无法加载工作台';
    });
  }

  window.studio = {open,due,back:()=>active?.back() || false};
})();


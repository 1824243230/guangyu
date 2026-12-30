(() => {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const main = $('#main');
  const sheet = $('#sheet');
  const version = '1.10.1';
  const nav = [
    ['home', '首页', 'home'], ['albums', '作品集', 'album'], ['categories', '分类', 'grid'],
    ['likes', '收藏', 'heart'], ['studio', '工作台', 'studio']
  ];
  const categories = ['Cosplay', '人像', '风光', '漫展', '日常','汉服','Lolita','JK'];
  const extra = {ip:'所属 IP',role:'角色',coser:'Coser',style:'作品风格',scene:'拍摄场景',place:'拍摄地点',gear:'摄影设备',lens:'镜头',exposure:'曝光参数',notes:'拍摄备注'};
  const presets={style:['清新日系','唯美','电影感','暗黑','赛博朋克','糖水人像'],scene:['漫展场照','外景','棚拍','夜景','室内']};
  const consent = {private:'仅本人查看',public:'已获授权，可展示',blocked:'禁止展示'};
  const layouts = {grid:'网格',magazine:'杂志',masonry:'瀑布流',gallery:'画廊'};
  const examples = [
    ['p1', '樱落时分', 'Cosplay', '2025-08-24', ['樱花', '和风', '人像']],
    ['s1', '海风与电车', '风光', '2025-08-18', ['镰仓', '夏日', '海边']],
    ['p4', '夏夜祭典', '人像', '2025-08-09', ['浴衣', '夏日', '夜景']],
    ['p2', '星轨幻想', '漫展', '2025-07-26', ['Cosplay', '银发', '场照']],
    ['s2', '东京暮色', '风光', '2025-07-12', ['东京', '街景', '晚霞']],
    ['p3', '向阳而生', '人像', '2025-06-22', ['向日葵', '夏日', '日系']],
    ['s4', '花火之约', '风光', '2025-05-03', ['花火', '夜景', '河畔']],
    ['s3', '雪国来信', '风光', '2025-01-19', ['雪景', '冬日', '森林']]
  ].map(([id, title, category, date, tags]) => ({
    id, title, category, date, tags, example: true,
    photos: [1, 2].map(n => {
      const src = `assets/photos/${id}-${n}.webp`;
      return { id: id + '-' + n, thumb: src, src, name: title + ' · 0' + n };
    })
  }));

  const read = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem('gy:' + key)) ?? fallback; }
    catch { return fallback; }
  };
  function persist(key, value) {
    try { localStorage.setItem('gy:' + key, JSON.stringify(value)); }
    catch { throw new Error('无法保存更改，请检查本机存储空间后重试'); }
  }
  function write(key, value) {
    try { persist(key, value); }
    catch { toast('无法保存更改，仅在本次打开时有效'); }
  }

  // Older or interrupted saves may still be valid JSON with a different
  // shape. Keep usable entries without rewriting the user's settings on boot.
  const storedList = key => {
    const value = read(key, []);
    return Array.isArray(value) ? value : [];
  };
  const string = value => typeof value === 'string';
  const savedProfile = read('profile', {});
  const profile = {
    name: string(savedProfile.name) ? savedProfile.name : '光影手记',
    intro: string(savedProfile.intro) ? savedProfile.intro : '在光与影之间，收藏每一份心动。',
    samples: savedProfile.samples !== false
  };
  const likes = new Set(storedList('likes').filter(string));
  const userAlbums = [];
  const initialLayout = read('layout','grid');
  let layout = Object.keys(layouts).includes(initialLayout) ? initialLayout : 'grid';
  let picks = storedList('picks').filter(p => string(p?.id)).map(p => ({
    id:p.id, title:string(p.title) ? p.title : '', caption:string(p.caption) ? p.caption : ''
  }));
  let albumOrder = storedList('albumOrder').filter(string);
  let wallpaper = read('backdrop',null);
  if (wallpaper && (!string(wallpaper.src) || !['x','y','brightness','blur'].every(k=>Number.isFinite(wallpaper[k])))) {
    wallpaper = null;
  }
  let guard = read('guard',null);
  let locked = !!guard;
  let trashEntries = [];
  let dueCount=0;
  async function refreshDue() {
    if (locked || !window.studio?.due) return;
    try {
      dueCount=await studio.due();
      const host=$('#due-notice');
      if (host) host.innerHTML=dueNotice();
    } catch { /* The workbench reports any storage error on open. */ }
  }
  function dueNotice() {
    return dueCount ? `<button class="job-reminder" data-action="due">${icon('studio',17)}
      有 ${dueCount} 组作品今天到期或已逾期 ${icon('right',17)}</button>` : '';
  }
  window.addEventListener('studio-updated',refreshDue);
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) refreshDue(); });
  // Bundled photos are immutable. Only persist changed albums' photo IDs,
  // cover first. An empty list means deleted, independent of the visibility switch.
  let sampleOrder = read('sampleOrder', {});
  const themes = {
    summer: { label: '夏日晴空', effect: '海面波光', color: '#ffffff' },
    sakura: { label: '樱花物语', effect: '落樱飞舞', color: '#fffafd' },
    galaxy: { label: '星海幻想', effect: '流星划过', color: '#10132a', dark: true },
    festival: { label: '花火夜祭', effect: '烟花绽放', color: '#171527', dark: true },
    snow: { label:'雪国初恋',effect:'雪花飘落',color:'#eef7ff' },
    maple: { label:'京都秋绘',effect:'枫叶随风',color:'#fff6f1' },
    neon: { label:'霓虹都市',effect:'夜雨霓虹',color:'#101328',dark:true },
    film: { label:'旧日胶片',effect:'暖光微尘',color:'#fff9ed' }
  };
  const themeArt = id => 'assets/posters/'+id+'.webp';
  const storedScene = read('scene', null);
  let scene = Object.hasOwnProperty.call(themes, storedScene) ? storedScene :
    (read('dark', false) ? 'festival' : 'summer');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let motion = read('motion', !reducedMotion.matches);
  let power = read('power', false);
  reducedMotion.addEventListener('change', () => {
    if (read('motion', null) === null) setMotion(!reducedMotion.matches, false);
  });
  let page = { name: 'home' };
  let historyStack = [];
  let visiblePhotos = [];
  let pending = false;
  let toastTimer;
  let sheetURLs = [];

  function sampleAlbums() {
    return examples.flatMap(a => {
      const order = sampleOrder[a.id];
      if (!Array.isArray(order)) return [a];
      const photos = order.map(id => a.photos.find(p => p.id === id)).filter(Boolean);
      return photos.length ? [{ ...a, photos }] : [];
    });
  }
  function saveSampleOrder(next) {
    persist('sampleOrder', next);
    sampleOrder = next;
  }
  function albums() {
    const items = profile.samples ? userAlbums.concat(sampleAlbums()) : userAlbums.slice();
    if (!albumOrder.length) return items;
    const index = new Map(albumOrder.map((id,i)=>[id,i]));
    return items.sort((a,b)=>(index.get(a.id) ?? -1)-(index.get(b.id) ?? -1));
  }
  function photoCount(items) {
    return items.reduce((total,a)=>total+a.photos.length,0);
  }
  function photos(items, include) {
    // Search, favorites and selection usually return only a few photos.
    // Only allocate viewer records for the ones we will actually display.
    const result = [];
    for (const a of items) for (const p of a.photos) {
      if (!include || include(p)) result.push({...p, albumTitle:a.title, albumId:a.id});
    }
    return result;
  }
  function esc(str = '') {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function dateText(d) { return d.replace(/-/g, '.'); }
  function today() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function toast(message) {
    const box = $('#toast');
    box.textContent = message;
    box.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.remove('show'), 2400);
  }
  function navigate(name, options = {}, root = false) {
    if (name === 'about') {
      if (page.name === 'about') return;
      if (page.name === 'developer' && historyStack[historyStack.length-1]?.name === 'about') return back();
    }
    $('#toast').classList.remove('show');
    if (root) historyStack = name === 'home' ? [] : [{ name:'home' }];
    else historyStack.push({ ...page, y: window.scrollY });
    page = { name, ...options };
    render();
    window.scrollTo(0, 0);
    if (name === 'search') $('#query').focus();
  }
  function back() {
    if (pending) return true;
    if (locked) return false;
    if (window.photoExport?.back()) return true;
    if (window.lightRoom?.back()) return true;
    if (window.develop?.back()) return true;
    if (window.backup?.back() || window.studio?.back() || window.showcase?.back()) return true;
    if (photoCard.back()) return true;
    if (window.viewer?.back()) return true;
    if (sheet.open) { closeSheet(); return true; }
    if (page.selection) { delete page.selection; render(); return true; }
    if (page.manage) { page.manage = false; render(); return true; }
    if (!historyStack.length) return false;
    do {
      page = historyStack.pop();
    } while (historyStack.length && (page.tag || page.category || page.scope) && !filtered(albums()).length);
    render();
    window.scrollTo(0, page.y || 0);
    return true;
  }
  window.handleAndroidBack = back;
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      back();
    }
  });
  function iconButton(action, svg, label, cls = '') {
    return `<button class="icon-btn ${cls}" data-action="${action}" aria-label="${label}" title="${label}">${icon(svg)}</button>`;
  }
  function showTheme() {
    const root = document.documentElement.dataset;
    root.theme = themes[scene].dark ? 'dark' : 'light';
    root.scene = scene;
    root.motion = motion ? 'on' : 'off';
    root.power = power ? 'low' : 'normal';
    $('meta[name="theme-color"]').content = themes[scene].color;
  }
  function setMotion(enabled, persist = true) {
    motion = enabled;
    if (persist) write('motion', motion);
    showTheme();
    document.querySelectorAll('[data-action="motion"]').forEach(el => el.setAttribute('aria-checked', String(motion)));
    themeEffects.sync();
  }
  function motionSwitch() {
    return `<button data-action="motion" role="switch" aria-checked="${motion}">
      <span>首页动态特效<small>${wallpaper ? '仅在封面可见时播放' : '轻触摄影师，看她取景、拍照和微笑'}</small></span><i></i></button>`;
  }
  function chooseTheme() {
    sheet.classList.add('theme-picker');
    sheet.innerHTML = `<div class="sheet-title"><h2 id="sheet-heading">切换主题</h2>
      ${iconButton('close','close','关闭')}</div>
      <div class="scene-grid">${Object.entries(themes).map(([id,t]) =>
        `<button data-scene-choice="${id}" aria-pressed="${scene === id}">
          <img src="${themeArt(id)}" alt="">
          <span>${t.label}<small>${t.effect}</small></span>
          ${scene === id ? `<b>${icon('check',16)}</b>` : ''}
        </button>`).join('')}</div>
      <div class="settings">${motionSwitch()}</div>`;
    sheet.setAttribute('aria-labelledby', 'sheet-heading');
    document.documentElement.classList.add('modal');
    sheet.showModal();
  }
  function header() {
    showTheme();
    let current = page.name === 'detail' || page.name === 'gallery' ? 'albums' : page.name;
    if (page.category) current = 'categories';
    if (page.tag || page.scope || page.name==='tags') current = 'categories';
    const links = nav.map(([name, label, svg]) => `<button data-page="${name}" ${name === current ? 'aria-current="page"' : ''}>${icon(svg)}${label}</button>`).join('');
    $('#topbar').innerHTML = `<div class="wrap bar">
      <button data-page="home" class="brand" aria-label="光屿首页"><img src="assets/mark.svg" alt="">光屿</button>
      <nav class="desktop-nav" aria-label="主导航">${links}</nav>
      <div class="tools">
        ${iconButton('search', 'search', '搜索')}
        ${iconButton('theme', 'palette', '切换主题 · ' + themes[scene].label)}
        <button class="primary import" data-action="import">${icon('add',19)}导入<span>照片</span></button>
        <button class="avatar" data-page="about" aria-label="个人简介与设置"><img src="${photoCard.avatar()}" alt=""></button>
      </div>
    </div>`;
    $('#bottom').innerHTML = links;
  }
  function hero() {
    return `<section class="hero${wallpaper?' custom-hero':''}">
      ${wallpaper?'<img class="own-art" alt="">':''}
      <canvas class="theme-effects" aria-hidden="true"></canvas>
      <div class="wrap hero-wrap"><div class="hero-copy">
        <div class="eyebrow"><span></span>Photography Portfolio</div>
        <div class="title-art">
          <h1 class="${profile.name === '光影手记' ? 'brush' : 'personal'}">${esc(profile.name)}</h1>
          <svg class="swoosh" viewBox="0 0 339 24" fill="currentColor" preserveAspectRatio="none" aria-hidden="true">
            <path d="M1 21Q115-5 281 3L272 4Q330 7 338 12Q226 2 90 16L103 13Q57 16 5 24Z"/>
            <path d="M105 20Q194 8 306 13Q216 12 105 20"/>
          </svg>
          <svg class="glints" viewBox="0 0 56 60" aria-hidden="true">
            <path fill="#ffbd24" d="M20 0C23 15 25 19 39 22 25 25 23 29 20 44 17 29 15 25 1 22 15 19 17 15 20 0Z"/>
            <path fill="#52b8ff" d="M42 28Q44 39 54 41 44 43 42 54 40 43 30 41 40 39 42 28Z"/>
          </svg>
        </div>
        <p>${esc(profile.intro)}</p>
        <div class="hero-actions"><button class="primary explore" data-action="explore">浏览作品 ${icon('arrow',20)}</button>
          <button class="open-card" data-action="card" aria-label="我的摄影名片">${icon('qr',19)}<span>我的名片</span></button>
        </div>
      </div></div>
    </section>`;
  }
  function heading(title, link = '') {
    return `<div class="section-head"><h2><span class="slashes" aria-hidden="true"></span>${esc(title)}</h2>${link}</div>`;
  }
  function moreLink(pageName, title) {
    return `<button class="more-link" data-page="${pageName}">${title}${icon('right',16)}</button>`;
  }
  function empty(text, importing = false) {
    return `<div class="empty">${icon('album',38)}<p>${text}</p>${importing
      ? `<button class="primary" data-action="import">${icon('add',19)}导入照片</button>` : ''}</div>`;
  }
  function likeButton(id, type) {
    const active = likes.has(id);
    return `<button class="like" data-like="${id}" aria-label="${active ? '取消收藏' : '收藏'}${type}" aria-pressed="${active}">${icon('heart',20)}</button>`;
  }
  function toggleLike(id) {
    if (likes.has(id)) likes.delete(id);
    else likes.add(id);
    write('likes', [...likes]);
    const liked = likes.has(id);
    document.querySelectorAll('[data-like="' + id + '"]').forEach(el => {
      el.setAttribute('aria-pressed', String(liked));
      el.setAttribute('aria-label', (liked ? '取消收藏' : '收藏') + el.getAttribute('aria-label').slice(-2));
    });
    return liked;
  }
  function albumGrid(items) {
    return `<div class="album-grid">${items.map(a => `
      <article class="album-card">
        <button data-album="${a.id}" class="open-album">
          <span class="cover"><img loading="lazy" src="${a.photos[0].thumb}" alt="">
            <span class="count">${icon('stack',14)}${a.photos.length}</span>
          </span>
          <span class="card-title">${esc(a.title)}</span>
          <span class="meta"><time>${esc(dateText(a.date))}</time><i></i><span>${esc(a.category)}</span></span>
        </button>
        ${likeButton(a.id, '相册')}
      </article>`).join('')}</div>`;
  }
  function photoGrid(items) {
    const offset = visiblePhotos.length;
    visiblePhotos = visiblePhotos.concat(items);
    return `<div class="photo-grid ${page.name==='gallery'?'layout-'+layout:''}">${items.map((p, index) => `
      <article class="photo-card">
        <button class="open-photo" data-photo="${index + offset}" aria-label="查看 ${esc(p.name)}">
          <img src="${p.thumb}" loading="lazy" alt="${esc(p.name)}">
          ${(!page.manage || page.selection) && GYRaw.is(p) ? '<span class="raw-badge">RAW</span>' : ''}
        </button>
        ${page.selection ? `<button class="choose-photo" data-select-photo="${p.id}" aria-label="选择照片" aria-pressed="${page.selection.has(p.id)}"><b>${icon('check',18)}</b></button>` : page.manage ? `
        ${page.canPick ? pickButton(p.id) : ''}
        <div class="manage-actions">
          ${index ? `<button data-cover="${p.id}">设为封面</button>` : '<span>封面</span>'}
          <button data-remove="${p.id}" aria-label="删除照片">${icon('trash',19)}</button>
        </div>` : likeButton(p.id, '照片')}
      </article>`).join('')}</div>`;
  }
  function pills(labels, active, key) {
    return `<div class="pills">${labels.map(([value, label]) => `<button data-${key}="${esc(value)}" aria-pressed="${value === active}">${esc(label)}</button>`).join('')}</div>`;
  }
  function distinct(list) { return [...new Set(list)]; }
  function fromCategories(items) {
    return [['', '全部'], ...distinct(items.map(a => a.category)).map(c => [c, c])];
  }
  // Favorites stay private. Resolve selections against current permissions
  // each time, including after restoring a photo or a portable backup.
  function eligible(include) {
    return photos(userAlbums.filter(a=>a.publish==='public'),include);
  }
  function pickedPhotos() {
    if (!picks.length) return [];
    const chosen = new Set(picks.map(p=>p.id));
    const index = new Map(eligible(p=>chosen.has(p.id)).map(p=>[p.id,p]));
    return picks.filter(w=>index.has(w.id)).map(w=>({
      ...index.get(w.id), title:w.title||'',caption:w.caption||''
    }));
  }
  function savePicks(list) {
    persist('picks',list);
    picks=list;
  }
  function unpick(removed) {
    const ids=new Set(removed.map(p=>p.id));
    const left=picks.filter(p=>!ids.has(p.id));
    if (left.length!==picks.length) {
      picks=left;
      write('picks',picks);
    }
  }
  function chooseWorks(ids, add) {
    const allowed=new Set(eligible().map(p=>p.id));
    const present=new Set(picks.map(p=>p.id));
    const added=ids.filter(id=>allowed.has(id) && !present.has(id));
    if (add) savePicks([...picks,...added.map(id=>({id,title:'',caption:''}))]);
    else savePicks(picks.filter(p=>!ids.includes(p.id)));
    delete page.selection;
    render();
    toast(add?'已加入代表作品':'已移出代表作品');
  }
  function pickButton(id) {
    const chosen=picks.some(w=>w.id===id);
    return `<button class="pick-heart" data-pick="${id}" aria-label="${chosen?'移出':'加入'}代表作"
      aria-pressed="${chosen}">${icon('shine',21)}<span>${chosen?'已选':'选入'}</span></button>`;
  }
  function masterGrid(list) {
    const offset=visiblePhotos.length;
    visiblePhotos = visiblePhotos.concat(list);
    return `<div class="master-grid count-${list.length}">${list.map((p,i)=>
      `<button class="master-item" data-photo="${i+offset}"><img src="${p.thumb}" loading="lazy" alt="${esc(p.title||p.albumTitle)}">
      <span><b>${esc(p.title||p.albumTitle)}</b>${p.caption?`<small>${esc(p.caption)}</small>`:''}</span></button>`).join('')}</div>`;
  }
  function exhibit() {
    const list=pickedPhotos();
    if (!list.length) {
      if (page.name!=='curate') navigate('curate');
      return;
    }
    const safe=list.map(({id,thumb,width,height,title,caption})=>({id,thumb,width,height,title,caption}));
    showcase.open({photos:safe,artist:profile.name,art:themeArt(scene)});
  }
  function curationPage() {
    const selected=pickedPhotos();
    const ids=new Set(selected.map(p=>p.id));
    const candidates=eligible(p=>!ids.has(p.id));
    const controls=selected.length ? `<button class="primary exhibit" data-action="exhibit">${icon('screen',17)}展示</button>` : '';
    const rows=list=>`<div class="curated">${list.map(p=>`<article>
      <img src="${p.thumb}" alt="" loading="lazy">${pickButton(p.id)}
      <div><b>${esc(p.title||p.albumTitle)}</b>${ids.has(p.id)?`<button data-caption="${p.id}" aria-label="编辑作品文字">${icon('edit',18)}</button>`:''}</div>
      </article>`).join('')}</div>`;
    return titleBar('代表作品',selected.length,controls,true)+
      `<p class="section-note">只有入选的授权作品会进入展示模式。首页显示前五张，首张为主图。可单独编辑公开标题和说明。</p>`+
      (selected.length?heading('已选作品',selected.length>1?' <button class="more-link" data-action="order-picks">调整顺序</button>':'')+rows(selected):'')+
      (candidates.length?heading('可选作品')+rows(candidates):'')+
      `<div class="curate-tip">${!selected.length && !candidates.length?'还没有授权的作品。在自建相册中点「管理 → 编辑相册」，取得同意后选择「已获授权，可展示」。':''}
        <button data-page="albums" class="soft">前往相册 ${icon('right',16)}</button>
        ${!selected.length && profile.samples && sampleAlbums().length ? `<button data-action="demo" class="primary">${icon('screen',18)}用内置示例体验展示</button>`:''}</div>`;
  }
  function captionEditor(id) {
    const work=picks.find(p=>p.id===id);
    form('作品文字',`<p>标题和说明会在展示中公开，留空时只展示照片。</p>
      <label>作品标题<input name="workTitle" maxlength="32" value="${esc(work.title)}" placeholder="给作品起个名字"></label>
      <label>作品说明<input name="caption" maxlength="100" value="${esc(work.caption)}" placeholder="拍摄故事或创作灵感"></label>`,
      '保存',data=>{
        savePicks(picks.map(w=>w.id===id?{id,title:data.get('workTitle').trim(),caption:data.get('caption').trim()}:w));
        return render;
      });
  }
  function arrange(kind,album) {
    const list=kind==='albums'?albums().map(a=>({id:a.id,title:a.title,thumb:a.photos[0].thumb})):
      kind==='picks'?pickedPhotos():album.photos;
    const title={albums:'相册排序',picks:'代表作品排序',photos:'照片排序'}[kind];
    form(title,`<p>拖动左侧手柄或点箭头调整顺序。${kind==='photos'?'第一张会成为相册封面。':''}</p><div id="order-list"></div>`,
      '保存顺序',async ()=>{
        const ids=ordered();
        if (kind==='albums') {
          persist('albumOrder',ids);
          albumOrder=ids;
          delete page.sort;
        } else if (kind==='picks') savePicks(ids.map(id=>picks.find(p=>p.id===id)));
        else updateAlbum(await library.reorder(album.id,ids));
        return render;
      });
    const ordered=gyTools.sequence($('#order-list'),list,p=>p.title || p.albumTitle || p.name);
  }
  function trashPage() {
    return titleBar('回收站',trashEntries.length,'',true)+
      `<p class="section-note">照片保留在本机，彻底删除才会释放空间。恢复后需重新确认展示授权。</p>`+
      (trashEntries.length?`<div class="bin-list">${trashEntries.map(r=>`<article>
        <div><b>${esc(r.album.title)}</b><small>${r.whole?'相册':'照片'} · ${r.album.photos.length} 张 · ${new Date(r.deletedAt).toLocaleDateString('zh-CN')} 删除</small></div>
        <button class="soft" data-restore="${r.id}">恢复</button><button class="danger" data-purge="${r.id}">彻底删除</button>
      </article>`).join('')}</div>`:empty('回收站是空的'));
  }
  function trashDialog(id,restore) {
    const entry=trashEntries.find(r=>r.id===id);
    const verb=restore?'恢复':'彻底删除';
    form(verb+'作品',`<p>${verb}「${esc(entry.album.title)}」中的 ${entry.album.photos.length} 张照片？</p>
      <p>${restore?'照片将回到原相册，展示权限保持关闭。':'删除后无法撤销。设备原片仍会保留。'}</p>`,
      '确认'+verb,async()=>{
        if (restore) {
          const album=await library.restore(id);
          unpick(album.photos);
          updateAlbum(album);
          entry.liked.forEach(id=>likes.add(id));
          write('likes',[...likes]);
        } else {
          const updated = await library.purge(id);
          if (updated) trashEntries = trashEntries.map(e=>e.id===updated.id ? updated : e);
        }
        trashEntries=trashEntries.filter(e=>e.id!==id);
        return ()=>{render();toast('已'+verb);};
      },!restore);
  }

  function applyArt(img,art) {
    if (!/^data:image\/(webp|jpeg|png);base64,/.test(art.src)) return;
    img.src=art.src;
    img.style.objectPosition=art.x+'% '+art.y+'%';
    img.style.filter='brightness('+art.brightness+'%) blur('+art.blur+'px)';
  }
  function backdropEditor() {
    let draft=wallpaper ? {...wallpaper} : {src:'',x:50,y:50,brightness:100,blur:0};
    const sliders=[['x','水平位置',0,100],['y','垂直位置',0,100],['brightness','亮度',45,140],['blur','模糊',0,15]];
    let loading=false;
    form('首页背景',`<div class="wall-preview"><img alt=""><span>${esc(profile.name)}</span></div>
      <label class="upload"><input id="wallpaper" type="file" accept="image/*">选择本地照片</label>
      <div class="wall-sliders">${sliders.map(([key,label,min,max])=>`<label>${label}<input type="range" name="${key}" value="${draft[key]}" min="${min}" max="${max}"></label>`).join('')}</div>
      <button class="soft" type="button" id="reset-wall">恢复主题插画</button>`,
      '应用背景',()=>{
        if (loading) throw new Error('正在处理背景图片');
        const next=draft.src ? draft : null;
        persist('backdrop',next);
        wallpaper=next;
        return ()=>{render();toast('首页背景已更新');};
      });
    const img=$('.wall-preview img');
    function preview() {
      if (draft.src) applyArt(img,draft);
      else {img.removeAttribute('style');img.src=themeArt(scene);}
      $('.wall-sliders').hidden=!draft.src;
    }
    preview();
    $('#reset-wall').onclick=()=>{draft.src='';preview();};
    $('.wall-sliders').oninput=e=>{draft[e.target.name]=Number(e.target.value);preview();};
    $('#wallpaper').onchange=async e=>{
      const file=e.target.files[0];
      if (!file) return;
      loading=true;
      $('#submit').disabled=$('#reset-wall').disabled=true;
      try {
        draft.src=await gyTools.shrinkCover(file);
        if (img.isConnected) {preview();$('#form-error').textContent='';}
      } catch { if (img.isConnected) $('#form-error').textContent='无法读取图片，请重新选择'; }
      finally {
        loading=false;
        if (img.isConnected) $('#submit').disabled=$('#reset-wall').disabled=false;
      }
    };
  }
  function lockForm(afterVerification) {
    const field=(key,label)=>`<label>${label}<input name="${key}" type="password" inputmode="numeric" maxlength="6" required autocomplete="new-password" placeholder="6 位数字"></label>`;
    let errors=0,until=0;
    form(locked?'光屿已锁定':afterVerification?'访问存储与备份':guard?'关闭应用锁':'启用应用锁',
      guard?field('unlock','请验证本机 PIN'):
      `<p>每次启动时要求验证。请牢记 PIN，忘记后无法找回。应用锁不加密原图和备份文件。</p>${field('pin','设置 PIN')}${field('repeat','再次输入')}`,
      locked||afterVerification?'解锁':guard?'关闭应用锁':'启用应用锁',async data=>{
        if (guard) {
          if (Date.now()<until) throw new Error('尝试次数过多，请稍后重试');
          const result=await gyTools.credential(data.get('unlock'),guard.salt);
          if (result.hash!==guard.hash) {
            if (++errors%5===0) until=Date.now()+15000;
            throw new Error('PIN 不正确，请重新输入');
          }
          if (locked) {
            locked=false;
            return start;
          }
          if (afterVerification) return afterVerification;
          persist('guard',null);
        } else {
          if (data.get('pin')!==data.get('repeat')) throw new Error('两次输入不一致');
          persist('guard',await gyTools.credential(data.get('pin')));
        }
        return ()=>{guard=read('guard',null);render();toast(guard?'已启用应用锁':'应用锁已关闭');};
      });
    if (locked) $('#sheet [data-action=close]').hidden=true;
  }

  function home(items) {
    const featured = pickedPhotos();
    const demo = !userAlbums.length && !featured.length && items.length;
    const sampleList = demo ? photos(items.slice(0,5).map(a=>({...a,photos:a.photos.slice(-1)}))) : [];
    const list = demo ? sampleList : featured.slice(0,5);
    const info = photoCard.info?.();
    const quick = [
      ['exhibit','screen','展示模式'],['curate','shine','代表作品'],
      ['jobs','studio','拍摄记录'],
      ['light','sun','幻彩光室'],['compare','split','原片对比']
    ].map(([key,svg,label])=>`<button data-action="${key}"><i>${icon(svg,22)}</i>${label}</button>`).join('');
    return hero() + `<div class="wrap home">
      <div class="quick-tools">${quick}</div>
      <div id="due-notice">${dueNotice()}</div>
      ${info ? `<button class="bio-strip" data-action="card"><img alt="" src="${photoCard.avatar()}"><strong>${esc(info.name)}</strong>
        <span>${esc([info.city,info.status,info.style].filter(Boolean).join(' · ') || '摄影师名片')}</span>${icon('right',18)}</button>`:''}
      ${featured.length ? `<section class="masterpieces">${heading('代表作品',moreLink('curate','编排作品'))}
        ${masterGrid(list)}</section>`:''}
      <section>${heading(albumOrder.length?'我的相册':'最新相册', moreLink('albums', '全部相册'))}
        ${items.length ? albumGrid(items.slice(0, 4)) : empty('导入第一组照片，创建你的相册', true)}
      </section>
      ${demo ? `<section>${heading('示例画廊', moreLink('gallery','全部作品'))}${masterGrid(list)}</section>` : ''}
    </div>`;
  }
  function titleBar(label, count = '', controls = '', goBack = false) {
    return `<div class="page-title">
      ${goBack ? iconButton('back', 'back', '返回') : ''}
      <h1>${esc(label)}</h1>${count !== '' ? `<span class="total">${count}</span>` : ''}
      <div class="page-actions">${controls}</div></div>`;
  }
  function filtered(items) {
    if (page.scope) return items.filter(a=>a[page.facet]===page.scope);
    if (page.category) return items.filter(a => a.category === page.category);
    if (page.tag) return items.filter(a => a.tags.includes(page.tag));
    return page.filter ? items.filter(a => a.category === page.filter) : items;
  }
  function libraryPage(items) {
    const byPhoto = page.name === 'gallery';
    const subset = filtered(items);
    const scoped = page.category || page.tag || page.scope;
    if (page.sort) subset.sort((a,b) => page.sort === 'new' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date));
    const title = page.tag ? '# ' + page.tag : page.category || page.scope || (byPhoto ? '全部作品' : '全部相册');
    const switcher = scoped ? '' : `<button class="soft" data-page="${byPhoto ? 'albums' : 'gallery'}">${icon(byPhoto ? 'album' : 'grid',17)}${byPhoto ? '相册' : '作品'}</button>`;
    const sort = `<label class="sort">${icon('sort',18)}<select aria-label="排序" id="sort">
       <option value="">${albumOrder.length?'自定义顺序':'最近添加'}</option><option value="new" ${page.sort === 'new' ? 'selected' : ''}>拍摄时间从新到旧</option>
       <option value="old" ${page.sort === 'old' ? 'selected' : ''}>拍摄时间从旧到新</option></select></label>`;
    const actions = [];
    if (!scoped && byPhoto && items.length) {
      for (const [value,name] of Object.entries(layouts)) {
        actions.push(`<button data-layout="${value}" aria-pressed="${layout===value}">${name}</button>`);
      }
    } else if (!scoped && !byPhoto) {
      if (items.length) actions.push(`<button data-action="arrange">${icon('sort',17)}相册排序</button>
        <button data-action="curate">${icon('shine',17)}代表作品</button>`);
      actions.push(`<button data-action="trash">${icon('history',17)}回收站</button>`);
    }
    return titleBar(title, byPhoto ? photoCount(subset) : subset.length, switcher + sort, !!scoped) +
      (actions.length ? `<div class="arrange-bar">${actions.join('')}</div>` : '') +
      (!scoped && items.length ? pills(fromCategories(items), page.filter || '', 'filter') : '') +
      (subset.length ? (byPhoto ? photoGrid(photos(subset)) : albumGrid(subset)) : empty('还没有相册', true));
  }
  function categoriesPage(items) {
    const facet = page.facet || 'category';
    const list = distinct(items.map(a => a[facet]).filter(Boolean));
    const facets = {category:'分类',ip:'IP',role:'角色',coser:'Coser',style:'风格',scene:'场景',place:'地点',gear:'设备'};
    return titleBar('分类', list.length,`<button class="soft" data-page="tags">${icon('tag',16)}标签</button>`) +
      pills(Object.entries(facets),facet,'facet') + (list.length ? `<div class="category-grid">${list.map(cat => {
      const group = items.filter(a => a[facet] === cat);
      return `<button class="category" data-${facet==='category'?'category':'scope'}="${esc(cat)}">
        <img src="${group[0].photos[0].thumb}" alt=""><span><b>${esc(cat)}</b>${group.length} 本相册</span>
        ${icon('right',24)}</button>`;
    }).join('')}</div>` : empty('在相册资料中填写「'+facets[facet]+'」后会出现在这里', true));
  }
  function tagList(items) {
    const tags = new Map();
    for (const a of items) for (const tag of a.tags) tags.set(tag, (tags.get(tag) || 0) + 1);
    return `<div class="tag-list">${[...tags].sort((a,b) => b[1]-a[1]).map(([tag,count]) =>
      `<button data-tag="${esc(tag)}"><b>#</b> ${esc(tag)} <small>${count}</small></button>`).join('')}</div>`;
  }
  function likesPage(items) {
    const favAlbums = items.filter(a => likes.has(a.id));
    const favPhotos = photos(items,p => likes.has(p.id));
    if (!favAlbums.length && !favPhotos.length) return titleBar('我的收藏') + empty('轻点爱心，把喜欢的相册或照片留在这里');
    return titleBar('我的收藏') +
      (favAlbums.length ? `<section>${heading('相册')}${albumGrid(favAlbums)}</section>` : '') +
      (favPhotos.length ? `<section>${heading('照片')}${photoGrid(favPhotos)}</section>` : '');
  }
  function detail(a) {
    if (!a) return titleBar('找不到相册', '', '', true);
    page.canPick = !a.example && a.publish==='public';
    const edit = `<button class="soft" data-action="manage">${page.manage ? '完成' : '管理'}</button>`;
    const tools = page.selection ? `<div class="manage">
      <button data-action="batch">取消</button><button data-action="select-all">${page.selection.size===a.photos.length?'取消全选':'全选'}</button>
      <button data-action="batch-save" ${page.selection.size?'':'disabled'}>${icon('download',17)}保存所选</button>
      <button data-action="batch-edit" ${page.selection.size?'':'disabled'}>${icon('palette',17)}批量修图</button>
      ${page.canPick?'<button data-action="batch-pick">加入代表作</button>':''}
      <button data-action="batch-delete" class="danger" ${page.selection.size?'':'disabled'}>删除所选（${page.selection.size}）</button></div>` :
      page.manage ? `<div class="manage">
      ${a.example ? '' : `<button data-action="edit">${icon('edit',17)}编辑相册</button>
      <button data-action="append">${icon('add',17)}添加照片</button>
      <button data-action="batch">${icon('check',17)}多选</button>
      <button data-action="reorder">${icon('sort',17)}排序</button>`}
      <button data-action="save-album">${icon('download',17)}保存整本</button>
      <button data-action="delete" class="danger">${icon('trash',17)}删除相册</button></div>` : '';
    const tags = a.tags.map(tag => `<button data-tag="${esc(tag)}"># ${esc(tag)}</button>`).join('');
    const fields = Object.keys(extra).filter(key=>a[key]);
    return titleBar(a.title, '', edit + likeButton(a.id, '相册'), true) +
      `<div class="summary">${dateText(a.date)}<i></i>${a.photos.length} 张照片<i></i>
        <button data-category="${esc(a.category)}">${esc(a.category)}</button><i></i>${a.example?'示例相册':consent[a.publish] || consent.private}</div>
       ${fields.length ? `<div class="shoot-info">${fields.map(key=>`<span><small>${extra[key]}</small>${esc(a[key])}</span>`).join('')}</div>`:''}
       ${tags ? `<div class="detail-tags">${tags}</div>` : ''}${tools}
       ${page.manage && !page.selection && !a.example?`<p class="manage-note">${page.canPick?'点击照片左上角的星标，将作品加入展示。':'在「编辑相册」中确认展示授权后，即可挑选代表作。'}</p>`:''}
       ${photoGrid(photos([a]))}`;
  }
  function results(items) {
    const q = (page.query || '').trim().toLowerCase();
    if (!q) return items.some(a => a.tags.length) ? heading('按标签查找') + tagList(items) : '';
    const matches = str => str.toLowerCase().includes(q);
    const list = items.filter(a => [a.title,a.category,a.date,...a.tags,...Object.keys(extra).map(k=>a[k])].filter(Boolean).some(matches));
    const found = photos(items,p => matches(p.name));
    if (!list.length && !found.length) return empty('没有找到相关相册或照片，换个关键词试试');
    return (list.length ? `<section>${heading('相册')}${albumGrid(list)}</section>` : '') +
      (found.length ? `<section>${heading('照片')}${photoGrid(found)}</section>` : '');
  }
  function search(items) {
    return `<div class="search-row">${iconButton('back','back','返回')}<label>${icon('search',21)}
      <input type="search" id="query" placeholder="搜索作品、IP、角色、Coser 或标签" value="${esc(page.query)}" autocomplete="off">
      </label></div><div id="results">${results(items)}</div>`;
  }
  function developer() {
    return titleBar('关于开发者', '', `<span class="dev-version">光屿 · ${version}</span>`, true) +
      `<article class="dev-profile">
        <div class="dev-cover">
          <div><p>光屿开发者</p><h2>雨夜${icon('shine',25)}</h2></div>
        </div>
        <div class="dev-body">
          <div class="dev-letter">
            <h3>写给摄影师和 Coser</h3>
            <p>你好，我是雨夜。</p>
            <p>我想让你们拍完就能坐到一起，看大图、挑表情、试色调。即使会场没有信号，也能用光屿选出彼此都喜欢的那一张。</p>
          </div>
          <div class="dev-contact">
            <h3>${icon('chat',21)}联系开发者</h3>
            <p>有建议或遇到问题，欢迎加我微信聊聊。</p>
            <div class="dev-id">
              <label>微信号<input id="dev-wechat" readonly value="hellworld001" spellcheck="false" dir="ltr"></label>
              <button class="primary" data-action="copy-wechat" aria-label="复制微信号">${icon('copy',17)}复制</button>
            </div>
            <small id="dev-hint" role="status">复制后，在微信「添加朋友」中搜索。</small>
          </div>
        </div>
      </article>`;
  }
  async function copyWechat() {
    const field = $('#dev-wechat');
    const hint = $('#dev-hint');
    if (!field || !hint) return;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(field.value);
        copied = true;
      }
    } catch { /* Some WebViews only support copying a visible text selection. */ }
    if (!field.isConnected) return;
    if (!copied) {
      field.focus({preventScroll:true});
      field.select();
      field.setSelectionRange(0,field.value.length);
      try { copied = document.execCommand('copy'); } catch { /* Keep the text selected. */ }
      if (copied) field.blur();
    }
    hint.textContent = copied ? '微信号已复制，打开微信「添加朋友」即可搜索。' : '自动复制不可用，请长按微信号手动复制。';
    hint.classList.toggle('copied', copied);
  }
  function about(items) {
    const samples = sampleAlbums();
    const remaining = photoCount(samples);
    const removed = photoCount(examples) - remaining;
    let liked = 0;
    for (const album of items) {
      if (likes.has(album.id)) liked++;
      for (const p of album.photos) if (likes.has(p.id)) liked++;
    }
    return `<div class="profile">
      ${titleBar('个人简介与设置', '', '', true)}
      <section><div class="identity"><img src="${photoCard.avatar()}" alt="">
        <div><h2>${esc(profile.name)}</h2><p>${esc(profile.intro)}</p></div>
        ${iconButton('profile','edit','编辑首页介绍')}</div>
        <div class="stats"><div><b>${userAlbums.length}</b>本地相册</div><div><b>${photoCount(userAlbums)}</b>导入照片</div>
        <div><b>${liked}</b>收藏</div></div></section>
      <section class="settings">
        <button data-action="card"><span>摄影师名片<small>${esc(photoCard.name() || '设置头像、联系方式和二维码')}</small></span>
          ${icon('qr',23)}</button>
        <button data-action="theme"><span>主题<small>${themes[scene].label}</small></span>
          <img class="scene-sample" src="${themeArt(scene)}" alt=""></button>
        <button data-action="backdrop"><span>首页背景<small>${wallpaper?'自定义图片':'跟随主题'}</small></span>${icon('album',21)}</button>
        ${motionSwitch()}
        <button data-action="power" role="switch" aria-checked="${power}">
          <span>动效省电模式<small>降低动画帧率和渲染分辨率</small></span><i></i></button>
      </section>
      <section class="settings">
        <button data-action="light"><span>幻彩光室<small>屏幕补光 · 眼神光 · 双设备遥控</small></span>${icon('sun',22)}</button>
        <button data-action="backup"><span>备份与迁移<small>离线导出、恢复、空间占用与重复照片</small></span>${icon('download',22)}</button>
        <button data-action="trash"><span>回收站<small>找回删除的本地照片和相册</small></span>${icon('history',22)}</button>
        <button data-action="guard"><span>应用锁<small>${guard?'已开启，验证后可关闭':'设置本机启动 PIN，保护作品和拍摄记录'}</small></span>${icon('lock',21)}</button>
        ${guard?'<button data-action="lock">立即锁定</button>':''}
      </section>
      <section class="settings" aria-label="示例相册">
        ${remaining ? `<button data-action="samples" role="switch" aria-checked="${profile.samples}">
          <span>显示示例相册<small>${samples.length} 本 AI 生成的相册，隐藏后保留收藏</small></span><i></i></button>
        <button class="danger" data-action="delete-samples">
          <span>删除全部示例相册<small>仅删除示例，不影响导入的照片</small></span>${icon('trash',21)}</button>` : ''}
        ${removed ? `<button data-action="restore-samples">
          <span>恢复已删除的示例<small>共 ${removed} 张照片，恢复后显示示例相册</small></span>${icon('right',21)}</button>` : ''}
      </section>
      <button class="dev-link" data-page="developer">
        <span>关于开发者<small>雨夜 · 联系与反馈</small></span>${icon('right',22)}
      </button>
      <div class="notice"><h3>关于光屿</h3>
        <p>相册默认保存在本机。删除相册不会删除系统原件。卸载应用或清除应用数据会移除本地副本，请保留原片。</p>
        <p>光屿 · ${version}</p></div></div>`;
  }
  function render() {
    header();
    visiblePhotos = [];
    const items = albums();
    if (page.filter && !items.some(a => a.category === page.filter)) delete page.filter;
    const routes = { home, albums: libraryPage, gallery: libraryPage, categories: categoriesPage,
      tags: () => titleBar('标签') + (items.some(a => a.tags.length) ? tagList(items) : empty('在相册资料里添加标签，就能在这里快速查找')),
      likes: likesPage, search, detail: () => detail(items.find(a => a.id === page.id)), about, developer,
      curate: curationPage, trash: trashPage };
    main.className = page.name === 'home' ? '' : 'wrap subpage ' + page.name;
    main.innerHTML = routes[page.name](items);
    if (wallpaper && $('.own-art')) applyArt($('.own-art'),wallpaper);
    themeEffects.sync();
  }

  // Each editor owns its draft and preview URLs until it is saved or dismissed.
  function releasePreviews() {
    sheetURLs.forEach(url => URL.revokeObjectURL(url));
    sheetURLs = [];
  }
  function closeSheet() {
    if (pending || locked) return;
    sheet.close();
    sheet.classList.remove('theme-picker');
    sheet.innerHTML = '';
    releasePreviews();
    document.documentElement.classList.remove('modal');
  }
  // A file chooser's cancel event bubbles up to the dialog, too.
  sheet.oncancel = e => { if (e.target === sheet) { e.preventDefault(); closeSheet(); } };
  sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });

  function form(title, body, submitLabel, save, danger = false) {
    sheet.innerHTML = `<form>
      <div class="sheet-title"><h2 id="sheet-heading">${title}</h2>
        <button type="button" class="icon-btn" data-action="close" aria-label="关闭">${icon('close')}</button>
      </div>
      <div class="fields">${body}</div>
      <div class="form-footer">
        <div id="form-error" role="alert"></div>
        <button class="primary ${danger ? 'red' : ''}" id="submit" type="submit">${submitLabel}</button>
      </div></form>`;
    sheet.setAttribute('aria-labelledby', 'sheet-heading');
    document.documentElement.classList.add('modal');
    sheet.showModal();
    const submit = $('#submit');
    sheet.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      if (pending) return;
      const data = new FormData(e.target);
      pending = true;
      e.target.inert = true;
      submit.disabled = true;
      $('#form-error').textContent = '';
      try {
        const progress = (n, total) => { submit.textContent = `正在保存 ${n} / ${total}`; };
        const done = await save(data, progress);
        pending = false;
        closeSheet();
        done();
      } catch (error) {
        pending = false;
        if (!sheet.open) { toast('保存失败，请重试'); return; }
        submit.disabled = false;
        e.target.inert = false;
        submit.textContent = submitLabel;
        $('#form-error').textContent = error.message;
      }
    };
  }
  function profileEditor() {
    form('编辑首页介绍', `<label>标题<input required name="name" value="${esc(profile.name)}" maxlength="6"></label>
      <label>简介<input required name="intro" value="${esc(profile.intro)}" maxlength="30"></label>`, '保存', data => {
      const name = data.get('name').trim(), intro = data.get('intro').trim();
      if (!name || !intro) throw new Error('标题和简介不能为空');
      persist('profile', { ...profile, name, intro });
      Object.assign(profile, { name, intro });
      return () => { render(); toast('首页介绍已更新'); };
    });
  }
  function updateAlbum(album) {
    const i = userAlbums.findIndex(a => a.id === album.id);
    if (i < 0) userAlbums.unshift(album);
    else userAlbums[i] = album;
  }
  function editPhotos(first, batch = [first]) {
    const source = userAlbums.find(a => a.id === first.albumId || a.photos.some(p => p.id === first.id));
    develop.open({photos:batch, source, date:today(), onAlbum:edited => {
      updateAlbum(edited);
      render();
    }});
  }
  function albumEditor(album, mode = 'create') {
    const edit = mode === 'edit';
    const append = mode === 'append';
    const options = distinct(categories.concat(userAlbums.map(a => a.category)));
    const select = !album && userAlbums.length ? `<label>保存到<select name="destination" id="destination">
      <option value="">新建相册</option>
      ${userAlbums.map(a => `<option value="${a.id}">${esc(a.title)}</option>`).join('')}
      </select></label>` : '';
    const camera = navigator.userAgent.includes('GuangyuCapture/1') ?
      `<label class="capture"><input type="file" id="capture" accept="image/*" capture="environment">
        ${icon('camera',21)}拍一张<small>原片也会保存到系统相册</small></label>` : '';
    const upload = `<label class="upload"><input type="file" id="files" accept="${library.accept}" multiple aria-label="从设备选择照片">
      <span id="upload-preview">${icon('upload',25)}从设备选择照片</span>
      <small id="upload-note">支持多选和 RAW 原片，仅保存在本机</small></label>${camera}`;
    const fields = `<fieldset id="details">
      <label>相册名称<input id="albumTitle" name="title" placeholder="给这组照片起个名字" maxlength="48" value="${esc(album?.title)}" required></label>
      <div class="field-row">
        <label>分类<input name="category" list="categories" maxlength="16" placeholder="选择或输入" required value="${esc(album?.category || '日常')}"></label>
        <datalist id="categories">${options.map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>
        <label>拍摄日期<input type="date" name="date" value="${album?.date || today()}" min="0001-01-01" max="9999-12-31" required></label>
      </div>
      <label>标签<input name="tags" placeholder="用空格或逗号分隔" maxlength="120" value="${esc(album?.tags.join(' '))}"></label>
      <label>展示权限<select name="publish">${Object.entries(consent).map(([key,label])=>
        `<option value="${key}" ${key===album?.publish?'selected':''}>${label}</option>`).join('')}</select></label>
      <details class="album-extra"><summary>角色、拍摄资料与备注</summary>
        <div>${Object.entries(extra).map(([key,label])=>`<label>${label}<input name="${key}" maxlength="${key==='notes'?240:50}" value="${esc(album?.[key])}"
          list="suggest-${key}" placeholder="${key==='exposure'?'快门 · 光圈 · ISO':'选填'}"></label><datalist id="suggest-${key}">${distinct([...(presets[key]||[]),...userAlbums.map(a=>a[key]).filter(Boolean)]).map(v=>`<option value="${esc(v)}"></option>`).join('')}</datalist>`).join('')}</div>
      </details></fieldset>`;
    let files = [];
    let suggestedTitle = '';
    form(edit ? '编辑相册' : append ? '添加照片' : '导入照片',
      select + (edit ? '' : upload) + (append ? `<p>保存到「${esc(album.title)}」</p>` : fields) +
        (edit?'':'<p id="review-note" '+(append && album.publish==='public'?'':'hidden')+'>追加照片后将转为仅本人查看，请重新确认授权和代表作品。</p>'),
      edit ? '保存修改' : '确认导入', async (data, progress) => {
        if (!edit && !files.length) throw new Error('请先选择要导入的照片');
        const dest = userAlbums.find(a => a.id === data.get('destination'));
        const info = dest || (append ? album : {
          id: album?.id, title: data.get('title').trim(), category: data.get('category').trim(), publish:data.get('publish'),
          ...Object.fromEntries(Object.keys(extra).map(k=>[k,data.get(k).trim()])),
          tags: distinct(data.get('tags').split(/[\s,，#、]+/).filter(Boolean)), date: data.get('date')
        });
        if (!info.title || !info.category) throw new Error('相册名称和分类不能为空');
        if (files.some(file => GYRaw.is(file))) $('#submit').textContent = '正在解码 RAW…';
        const saved = await library.save(info, files, progress);
        if (saved.publish!=='public') unpick(saved.photos);
        updateAlbum(saved);
        return () => {
          if (page.id !== saved.id) navigate('detail', { id: saved.id });
          else render();
          toast(edit ? '相册已更新' : `已导入 ${files.length} 张照片`);
        };
      });
    if (select) $('#destination').onchange = e => {
      $('#details').hidden = $('#details').disabled = !!e.target.value;
      $('#review-note').hidden = userAlbums.find(a=>a.id===e.target.value)?.publish!=='public';
    };
    function selectFiles(e) {
      if (!e.target.files.length) return;
      releasePreviews();
      files = e.target.id === 'capture' ? files.concat(...e.target.files) : [...e.target.files];
      // Decode RAW sequentially on confirmation. A provider can return a large
      // batch, so even the chooser should never start concurrent RAW decodes.
      $('#upload-preview').innerHTML = files.slice(0, 5).map(file => {
        const ext = GYRaw.extension(file);
        if (ext) return `<b class="raw-file">${esc(ext.toUpperCase())}</b>`;
        const url = URL.createObjectURL(file);
        sheetURLs.push(url);
        return `<img src="${url}" alt="">`;
      }).join('');
      const raw = files.filter(file => GYRaw.is(file)).length;
      $('#upload-note').textContent = `已选 ${files.length} 张照片${raw ? '，含 ' + raw + ' 张 RAW' : ''}，轻点重新选择`;
      const title = $('#albumTitle');
      if (title && (!title.value || title.value === suggestedTitle)) {
        suggestedTitle = files[0].name.replace(/\.[^.]+$/, '').slice(0, 48);
        title.value = suggestedTitle;
      }
    }
    if (!edit) {
      $('#files').onchange = selectFiles;
      if (camera) $('#capture').onchange = selectFiles;
    }
  }
  function forgetLikes(album) {
    likes.delete(album.id);
    album.photos.forEach(p => likes.delete(p.id));
  }
  function sampleDialog(restore) {
    const current = sampleAlbums();
    const count = photoCount(current);
    const message = restore
      ? `恢复并显示已删除的 ${photoCount(examples) - count} 张示例照片？之前移除的收藏不会恢复。`
      : `删除全部 ${current.length} 本示例相册和其中的 ${count} 张照片？相关收藏也会移除。`;
    form(restore ? '恢复已删除的示例' : '删除全部示例相册',
      `<p>${message}</p><p>${restore ? '' : '可在设置中恢复。'}不影响导入的照片和原件。</p>`,
      restore ? '确认恢复' : '确认删除', () => {
        const next = {};
        if (restore) {
          // Append missing photos without replacing a surviving album's cover.
          for (const a of current) {
            const original = examples.find(item => item.id === a.id);
            next[a.id] = distinct([...a.photos, ...original.photos].map(p => p.id));
          }
          saveSampleOrder(next);
          profile.samples = true;
          write('profile', profile);
        } else {
          for (const a of examples) next[a.id] = [];
          saveSampleOrder(next);
          examples.forEach(forgetLikes);
          write('likes', [...likes]);
        }
        return () => {
          historyStack = [{ name:'home' }];
          render();
          toast(restore ? '示例已恢复' : '已删除全部示例相册');
        };
      }, !restore);
  }
  function removeDialog(album, photoId, selection) {
    const removed = selection ? album.photos.filter(p=>selection.has(p.id)) : photoId ? album.photos.filter(p=>p.id===photoId) : album.photos;
    const deletingAlbum = removed.length===album.photos.length;
    const message = selection ? `删除选中的 ${removed.length} 张照片？${deletingAlbum?'相册也会移除。':''}` : photoId
      ? (deletingAlbum ? '这是最后一张照片，删除后相册也会移除。' : '从此相册删除这张照片？')
      : `删除「${esc(album.title)}」及其中的 ${album.photos.length} 张照片？`;
    const kind = photoId || selection ? '照片' : '相册';
    const note = album.example ? '相关收藏会移除，不影响你导入的照片。可在设置中恢复示例。' : '将移入回收站，可在设置中恢复。设备原片会保留。';
    form('删除' + (album.example ? '示例' : '') + kind, `<p>${message}</p><p>${note}</p>`, '确认删除', async () => {
      if (album.example) {
        const ids = photoId ? album.photos.filter(p => p.id !== photoId).map(p => p.id) : [];
        saveSampleOrder({ ...sampleOrder, [album.id]: ids });
      } else {
        const remaining = await library.recycle(album.id, removed.map(p=>p.id), [...likes]);
        unpick(removed);
        if (remaining) updateAlbum(remaining);
        else userAlbums.splice(userAlbums.indexOf(album), 1);
      }
      if (deletingAlbum) {
        forgetLikes(album);
        historyStack = historyStack.filter(p => p.name !== 'detail' || p.id !== album.id);
      } else removed.forEach(p=>likes.delete(p.id));
      delete page.selection;
      write('likes', [...likes]);
      return () => {
        if (!deletingAlbum) render();
        else { page.manage = false; back(); }
        toast(deletingAlbum ? '相册已删除' : '照片已删除');
      };
    }, true);
  }

  document.addEventListener('input', e => {
    if (e.target.id !== 'query') return;
    page.query = e.target.value;
    visiblePhotos = [];
    $('#results').innerHTML = results(albums());
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'sort') { page.sort = e.target.value; render(); }
  });
  document.addEventListener('click', async event => {
    const target = event.target.closest('button');
    if (!target || pending) return;
    const d = target.dataset;
    if (locked) return;
    if (d.sceneChoice) {
      scene = d.sceneChoice;
      write('scene', scene);
      closeSheet();
      if (page.name === 'about') render();
      else { header(); themeEffects.sync(); }
      return;
    }
    const album = page.name === 'detail' && albums().find(a => a.id === page.id);
    try {
      if (d.page==='studio') return window.studio.open('jobs');
      if (['jobs','due','compare'].includes(d.action)) return window.studio.open(d.action);
      if (d.action==='light') return window.lightRoom.open();
      if (d.facet) { page.facet=d.facet; return render(); }
      if (d.scope) return navigate('albums',{facet:page.facet,scope:d.scope});
      if (d.layout) { layout=d.layout;write('layout',layout);return render(); }
      if (d.pick) return chooseWorks([d.pick],!picks.some(p=>p.id===d.pick));
      if (d.caption) return captionEditor(d.caption);
      if (d.selectPhoto) {
        if (page.selection.has(d.selectPhoto)) page.selection.delete(d.selectPhoto);
        else page.selection.add(d.selectPhoto);
        return render();
      }
      if (d.restore || d.purge) return trashDialog(d.restore||d.purge,!!d.restore);
      switch (d.action) {
        case 'copy-wechat': return copyWechat();
        case 'exhibit': return exhibit();
        case 'demo':
          if (profile.samples) showcase.open({photos:photos(sampleAlbums()),artist:'光屿 · 示例',art:themeArt(scene)});
          return;
        case 'power':
          power=!power;
          write('power',power);
          return render();
        case 'curate': return navigate('curate');
        case 'order-picks': return arrange('picks');
        case 'arrange': return arrange('albums');
        case 'reorder': return arrange('photos',album);
        case 'batch':
          if (page.selection) delete page.selection;
          else page.selection=new Set();
          return render();
        case 'select-all':
          page.selection=new Set(page.selection.size===album.photos.length?[]:album.photos.map(p=>p.id));
          return render();
        case 'batch-pick':
          if (!page.selection.size) return toast('请选择照片');
          return chooseWorks([...page.selection],true);
        case 'batch-delete': return removeDialog(album,null,page.selection);
        case 'save-album': return photoExport.open(album.photos);
        case 'batch-save': return photoExport.open(album.photos.filter(p=>page.selection.has(p.id)));
        case 'batch-edit': {
          const batch = photos([album],p => page.selection.has(p.id));
          if (batch.length) editPhotos(batch[0], batch);
          return;
        }
        case 'trash': {
          let damaged=0;
          pending=true;
          try {trashEntries=await library.trash(count=>{damaged=count;});} finally {pending=false;}
          navigate('trash');
          if (damaged) toast(damaged+' 条回收站记录无法读取，请检查备份');
          return;
        }
        case 'backup': {
          const open=()=>window.backup.open(id=>navigate('detail',{id}));
          return guard ? lockForm(open) : open();
        }
        case 'backdrop': return backdropEditor();
        case 'guard': return lockForm();
        case 'lock': return location.reload();
      }
    } catch (error) { toast(error.message);return; }
    if (d.page) return navigate(d.page, {}, nav.some(n => n[0] === d.page));
    if (d.album) return navigate('detail', { id: d.album });
    if (d.category) return navigate('albums', { category:d.category });
    if (d.tag) return navigate('albums', { tag:d.tag });
    if (d.filter !== undefined) {
      page.filter = d.filter;
      const list = target.parentElement;
      const oldTop = list.getBoundingClientRect().top;
      const left = list.scrollLeft;
      render();
      const next = $('.pills');
      next.scrollLeft = left;
      window.scrollBy(0, next.getBoundingClientRect().top - oldTop);
      return;
    }
    if (d.like) {
      toggleLike(d.like);
      if (page.name === 'likes') render();
      return;
    }
    if (d.photo !== undefined) {
      return viewer.open({ photos: visiblePhotos, index: Number(d.photo),
        onEdit: editPhotos,
        isLiked: id => likes.has(id), toggleLike, onClose: () => { if (page.name === 'likes') render(); } });
    }
    if (d.cover && album) {
      try {
        pending = true;
        if (album.example) {
          const ids = album.photos.map(p => p.id).filter(id => id !== d.cover);
          saveSampleOrder({ ...sampleOrder, [album.id]: [d.cover, ...ids] });
        } else updateAlbum(await library.cover(album.id, d.cover));
        render();
        toast('相册封面已更新');
      } catch (err) { toast(err.message); }
      finally { pending = false; }
      return;
    }
    if (d.remove && album) return removeDialog(album, d.remove);
    switch (d.action) {
      case 'theme': chooseTheme(); break;
      case 'motion': setMotion(!motion); break;
      case 'card':
        photoCard.open({
          art: themeArt(scene), initialName: profile.name,
          onUpdate() { if (page.name === 'about' || page.name === 'home') render(); else header(); }
        });
        break;
      case 'samples':
        profile.samples = !profile.samples;
        write('profile', profile);
        historyStack = [{ name:'home' }];
        render();
        break;
      case 'delete-samples': sampleDialog(false); break;
      case 'restore-samples': sampleDialog(true); break;
      case 'profile': profileEditor(); break;
      case 'import': albumEditor(); break;
      case 'append': albumEditor(album, 'append'); break;
      case 'edit': albumEditor(album, 'edit'); break;
      case 'manage': delete page.selection; page.manage = !page.manage; render(); break;
      case 'delete': removeDialog(album); break;
      case 'back': back(); break;
      case 'close': closeSheet(); break;
      case 'search':
        if (page.name === 'search') $('#query').focus();
        else navigate('search');
        break;
      case 'explore': navigate('gallery'); break;
    }
  });

  async function start() {
    if (await window.backup?.ready===false) {
      main.innerHTML='<div class="startup">无法完成恢复，请检查存储空间并重新打开应用。</div>';
      return;
    }
    try {
      let damaged=0;
      for (const album of await library.load(count=>{damaged=count;})) userAlbums.push(album);
      if (damaged) toast(damaged+' 本相册资料无法读取，已保留本机数据，请检查备份');
      // Permission changes and picks use different stores. After an interrupted
      // write or restore, a later grant must not silently revive old selections.
      if (picks.length) {
        const allowed = new Set(eligible().map(p=>p.id));
        const selected = picks.filter(p=>allowed.delete(p.id));
        if (selected.length !== picks.length) {
          picks = selected;
          if (!damaged) write('picks', picks);
        }
      }
    }
    catch (error) { toast(error.message); }
    render();
    refreshDue();
  }
  showTheme();
  if (locked) lockForm();
  else start();
})();

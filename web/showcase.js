(() => {
  'use strict';

  const symbols = {
    zoom: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5M7.5 10.5h6m-3-3v6"/>',
    fit: '<path d="M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5"/>',
    play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
    pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
    next: '<path d="m9 5 7 7-7 7"/>',
    prev: '<path d="m15 5-7 7 7 7"/>',
    exit: '<path d="M11 3H4v18h7m-1-9h11m-5-5 5 5-5 5"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 1 1 10 0v3m-5 4v3"/>'
  };
  const symbol = name => `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`;
  const key = 'gy:showcase';
  let session = null;
  function defaults() {
    let prefs;
    try { prefs = JSON.parse(localStorage.getItem(key)); } catch { /* use defaults */ }
    return {
      delay: [3, 5, 8, 12].includes(prefs?.delay) ? prefs.delay : 5,
      shuffle: !!prefs?.shuffle, mark: prefs?.mark !== false, awake: prefs?.awake !== false
    };
  }

  function setup(count, hasCard, prefs) {
    const toggle = (name, label, on) => `<label class="show-toggle">
      <span>${label}</span><input type="checkbox" name="${name}" ${on ? 'checked' : ''}></label>`;
    return `<form class="show-setup" autocomplete="off">
      <div class="show-head"><h2>作品展示</h2><button data-show="close" type="button" class="icon-btn" aria-label="取消">${icon('close')}</button></div>
      <p>${count ? '本次展示 ' + count + ' 张照片。轻点屏幕显示控件，左右滑动切换，双击或双指缩放。' : '还没有可展示的作品，请先选择允许展示的照片。'}</p>
      ${!count ? '' : `<fieldset><legend>轮播间隔</legend>
        <div class="show-seconds">${[3,5,8,12].map(n => `<label><input type="radio" name="delay" value="${n}" ${prefs.delay === n ? 'checked' : ''}><span>${n} 秒</span></label>`).join('')}</div>
        ${toggle('shuffle', '随机顺序', prefs.shuffle)}
        ${toggle('mark', '显示摄影师署名', prefs.mark)}
        <label class="show-signature" ${prefs.mark ? '' : 'hidden'}>
          <span>本场水印</span><input name="signature" type="text" maxlength="32" autocomplete="off" placeholder="摄影师署名">
        </label>
        ${toggle('awake', '保持屏幕常亮', prefs.awake)}
        ${hasCard ? toggle('card', '允许查看名片和所有联系方式', false) : ''}
        ${toggle('lock', '退出时需要 PIN', false)}
        <div class="show-pin-fields" hidden>
          <input inputmode="numeric" type="password" autocomplete="new-password" name="pin" maxlength="6" placeholder="4–6 位数字" aria-label="退出 PIN">
          <input inputmode="numeric" type="password" autocomplete="new-password" name="repeat" maxlength="6" placeholder="再次输入" aria-label="确认退出 PIN">
          <small>仅本场有效，用于防止误退。应用重启后失效。</small>
        </div>
      </fieldset>
      <p class="show-error" role="alert"></p>
      <button class="primary" type="submit">${symbol('play')}开始展示</button>`}</form>`;
  }

  function stage(locked, multiple, share) {
    return `<div class="show-stage" aria-label="照片"></div>
      <div class="show-watermark"></div>
      <div class="show-ui">
        <div class="show-row">
          <button data-show="exit">${symbol(locked ? 'lock' : 'exit')}退出</button>
          ${share ? `<button data-show="card">${icon('card',20)}名片</button>` : ''}
        </div>
        <div class="show-label"><h2></h2><p></p></div>
        <div class="show-controls">
          ${multiple ? `<button data-show="prev" aria-label="上一张">${symbol('prev')}</button>
            <button data-show="pause" aria-label="暂停">${symbol('pause')}</button>
            <button data-show="next" aria-label="下一张">${symbol('next')}</button>` : ''}
          <button data-show="zoom" aria-label="放大照片">${symbol('zoom')}</button>
          <span class="show-count"></span>
        </div>
      </div>
      <p role="status" class="show-notice"></p>`;
  }

  function open({ photos, artist, art }) {
    if (session || window.viewer?.isOpen() || document.querySelector('dialog[open]')) return false;
    // Copy only the selected image references. Do not expose file names, library controls or album metadata.
    const list = photos.map(({ id, thumb, src, title, caption }) => ({ id, thumb, src, title, caption }));
    const prefs = defaults();
    const shell = document.createElement('dialog');
    shell.className = 'show-shell';
    shell.setAttribute('aria-label', '作品展示');
    shell.innerHTML = setup(list.length, !!photoCard.info(), prefs);
    const $ = selector => shell.querySelector(selector);
    const form = $('form');
    const input = name => form.elements.namedItem(name);
    let pin = '', sharing = false, running = false, playing = true, ready = false;
    let index = -1, frame = 0, currentURL = null, awake = null, wakePending = false;
    let auto, ui, notice, gesture, decoding, unlocking = null;

    function feedback(text) {
      clearTimeout(notice);
      $('.show-notice').textContent = text;
      notice = setTimeout(() => { if (running) $('.show-notice').textContent = ''; }, 2600);
    }
    function controls(visible = true) {
      clearTimeout(ui);
      shell.classList.toggle('show-quiet', !visible);
      if (visible && playing && !sharing && !unlocking) ui = setTimeout(() => controls(false), 3000);
    }
    function tick() {
      clearTimeout(auto);
      if (running && playing && ready && !document.hidden && !sharing && !unlocking && !gesture.occupied() && list.length > 1) {
        auto = setTimeout(() => step(1), prefs.delay * 1000);
      }
    }
    function playback() {
      const button = $('[data-show=pause]');
      if (!button) return;
      const active = playing && !gesture.enlarged();
      button.innerHTML = symbol(active ? 'pause' : 'play');
      button.setAttribute('aria-label', active ? '暂停' : '播放');
    }
    function pause() {
      if (list.length < 2) return;
      if (gesture.enlarged()) {
        playing = true;
        gesture.reset();
      } else playing = !playing;
      playback();
      controls();
      tick();
    }
    async function step(delta) {
      const id = ++frame;
      decoding?.abort();
      decoding = null;
      index = (index + delta + list.length) % list.length;
      const photo = list[index];
      ready = false;
      gesture.reset();
      const slide = new Image();
      slide.alt = '';
      slide.draggable = false;
      let url;
      try {
        if (photo.src) slide.src = photo.src;
        else {
          const original = await library.full(photo.id);
          if (frame !== id) return;
          if (window.AbortController && GYRaw.is(original)) decoding = new AbortController();
          const blob = await library.preview(original, decoding?.signal);
          if (frame !== id) return;
          decoding = null;
          url = URL.createObjectURL(blob);
          slide.src = url;
        }
        await slide.decode();
      } catch {
        if (url) URL.revokeObjectURL(url);
        url = null;
        if (frame !== id) return;
        try {
          if (!photo.thumb) throw new Error();
          slide.src = photo.thumb;
          await slide.decode();
          if (frame === id) feedback('原图暂不可用，已显示预览图');
        } catch { slide.removeAttribute('src'); }
      }
      if (frame !== id) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      if (currentURL) URL.revokeObjectURL(currentURL);
      currentURL = url;
      const stage = $('.show-stage');
      stage.textContent = slide.naturalWidth ? '' : '暂时无法显示这张照片';
      if (slide.naturalWidth) stage.append(slide);
      $('.show-label h2').textContent = photo.title || '';
      $('.show-label p').textContent = photo.caption || '';
      $('.show-count').textContent = `${index + 1} / ${list.length}`;
      ready = true;
      $('[data-show=zoom]').disabled = !slide.naturalWidth;
      gesture.reset();
    }
    async function display() {
      const active = running && !document.hidden;
      const keep = active && prefs.awake;
      if (window.GuangyuDisplay?.setShowcase) {
        // Preserve FLAG_SECURE while a locked presentation moves to the background.
        try { window.GuangyuDisplay.setShowcase(running, keep, !!pin && running); return; }
        catch { /* Browser fallback below. */ }
      }
      if (!keep) {
        if (awake) await awake.release().catch(() => {});
        awake = null;
      } else if (!awake && !wakePending) {
        wakePending = true;
        try {
          const lock = await navigator.wakeLock.request('screen');
          if (!running || document.hidden) await lock.release();
          else {
            awake = lock;
            lock.addEventListener('release', () => { if (awake === lock) awake = null; });
          }
        } catch {
          if (running && !document.hidden) feedback('无法保持常亮，请检查系统休眠设置');
        } finally { wakePending = false; }
      }
    }
    function visibility() {
      gesture.cancel();
      tick();
      display();
    }
    function close() {
      const active = running;
      running = false;
      frame++;
      decoding?.abort();
      pin = '';
      if (active) display();
      clearTimeout(auto);
      clearTimeout(ui);
      clearTimeout(notice);
      document.removeEventListener('visibilitychange', visibility);
      if (gesture) {
        gesture.cancel();
        window.removeEventListener('resize', gesture.reset);
      }
      if (currentURL) URL.revokeObjectURL(currentURL);
      shell.close();
      shell.remove();
      document.documentElement.classList.remove('showcase-locked');
      session = null;
    }
    function resume() {
      if (unlocking) {
        unlocking.remove();
        unlocking = null;
        $('.show-ui').inert = false;
      }
      sharing = false;
      controls();
      tick();
    }
    function requestExit() {
      if (!running || !pin) return close();
      gesture.cancel();
      unlocking = document.createElement('form');
      unlocking.className = 'show-unlock';
      unlocking.autocomplete = 'off';
      unlocking.innerHTML = `<div>
        <h2>退出展示</h2>
        <input aria-label="输入退出 PIN" name="check" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="输入退出 PIN">
        <p class="show-error" role="alert"></p>
        <div><button type="button" class="soft" data-show="resume">继续展示</button>
        <button type="submit" class="primary">确认退出</button></div></div>`;
      shell.append(unlocking);
      $('.show-ui').inert = true;
      unlocking.onsubmit = e => {
        e.preventDefault();
        const check = unlocking.elements.namedItem('check');
        if (check.value !== pin) {
          unlocking.querySelector('.show-error').textContent = 'PIN 不正确，请重新输入';
          check.value = '';
          check.focus();
        } else close();
      };
      controls(false);
      tick();
      unlocking.querySelector('input').focus();
    }
    function back() {
      if (sharing) photoCard.back();
      else if (unlocking) resume();
      else requestExit();
      return true;
    }
    function start(event) {
      event.preventDefault();
      if (!list.length || running) return;
      if (input('lock').checked) {
        const field = input('pin'), confirm = input('repeat');
        const error = $('.show-error');
        if (!/^\d{4,6}$/.test(field.value)) {
          error.textContent = '请输入 4–6 位数字';
          return field.focus();
        }
        if (field.value !== confirm.value) {
          error.textContent = '两次输入的 PIN 不一致';
          return confirm.focus();
        }
        pin = field.value;
        field.value = confirm.value = '';
      }
      const share = !!input('card')?.checked;
      const signature = input('signature').value.trim() || artist || '光屿';
      Object.assign(prefs, { delay: Number(input('delay').value), mark: input('mark').checked,
        awake: input('awake').checked, shuffle: input('shuffle').checked });
      try { localStorage.setItem(key, JSON.stringify(prefs)); } catch { /* Keep session preferences. */ }
      if (prefs.shuffle) {
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [list[i], list[j]] = [list[j], list[i]];
        }
      }
      running = true;
      shell.classList.add('show-running');
      shell.innerHTML = stage(!!pin, list.length > 1, share);
      if (prefs.mark) $('.show-watermark').textContent = '© ' + signature;
      gesture = viewer.gestures($('.show-stage'), {
        onTap: () => controls(shell.classList.contains('show-quiet')),
        onChange: tick,
        atEdge: () => list.length === 1,
        onSwipe(direction) { if (list.length > 1) step(direction); },
        onZoom(enlarged) {
          const zoom = $('[data-show=zoom]');
          zoom.innerHTML = symbol(enlarged ? 'fit' : 'zoom');
          zoom.setAttribute('aria-label', enlarged ? '适应屏幕' : '放大照片');
          playback();
        }
      });
      window.addEventListener('resize', gesture.reset);
      document.addEventListener('visibilitychange', visibility);
      controls();
      display();
      step(1);
      shell.focus();
    }
    if (list.length) {
      input('signature').value = artist || '光屿';
      input('mark').onchange = () => { $('.show-signature').hidden = !input('mark').checked; };
      input('lock').onchange = () => {
        $('.show-pin-fields').hidden = !input('lock').checked;
        $('.show-error').textContent = '';
        if (input('lock').checked) input('pin').focus();
        else input('pin').value = input('repeat').value = '';
      };
    }
    form.onsubmit = start;
    shell.onclick = event => {
      event.stopPropagation();
      const action = event.target.closest('button')?.dataset.show;
      if (action === 'resume') return resume();
      if (sharing || unlocking) return;
      if (action === 'exit' || action === 'close') back();
      else if (action === 'pause') pause();
      else if (action === 'zoom') { gesture.toggleZoom(); controls(); }
      else if (action === 'prev' || action === 'next') {
        controls(); step(action === 'prev' ? -1 : 1);
      } else if (action === 'card') {
        sharing = true;
        gesture.cancel();
        controls(false);
        tick();
        if (!photoCard.open({ art, readOnly: true, onClose: resume })) resume();
      }
    };
    shell.onkeydown = event => {
      if (!running || unlocking || sharing) return;
      if (event.key === 'Tab') controls();
      if (['ArrowLeft','ArrowRight',' '].includes(event.key)) {
        event.preventDefault();
        if (event.key === ' ') pause();
        else if (list.length > 1) { controls(); step(event.key === 'ArrowLeft' ? -1 : 1); }
      }
    };
    shell.oncontextmenu = event => { if (running) event.preventDefault(); };
    shell.oncancel = e => { e.preventDefault(); back(); };
    session = { back };
    document.documentElement.classList.add('showcase-locked');
    document.body.append(shell);
    shell.showModal();
    return true;
  }
  window.showcase = { open, back() { return session ? session.back() : false; }, isOpen: () => !!session };
})();

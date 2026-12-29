(() => {
  'use strict';

  const icons = {
    back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
    heart: '<path d="M12 21C5.8 16.6 2 13 2 8.7a5.4 5.4 0 0 1 10-3 5.4 5.4 0 0 1 10 3C22 13 18.2 16.6 12 21Z"/>',
    prev: '<path d="m15 5-7 7 7 7"/>',
    next: '<path d="m9 5 7 7-7 7"/>',
    zoom: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5M7.5 10.5h6m-3-3v6"/>',
    fit: '<path d="M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5"/>'
  };
  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85">' + icons[name] + '</svg>';
  const button = (name, label) => '<button type="button" class="viewer-button viewer-' + name +
    '" aria-label="' + label + '">' + icon(name) + '</button>';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let closeCurrent = null;

  function back() {
    if (!closeCurrent) return false;
    closeCurrent();
    return true;
  }

  // Both the library viewer and the public presentation use the same pan and zoom geometry.
  // Only the host decides what is shown, when to advance and whether to display controls.
  function gestures(stage, { onTap, onSwipe, onZoom, onChange, dimensions, atEdge }) {
    const pointers = new Map();
    let tap, drag, scale = 1, x = 0, y = 0;
    function clearTap() {
      if (tap) clearTimeout(tap.timer);
      tap = null;
    }

    // Translation is in screen pixels around the center of an object-fit:contain image.
    function move(factor, dx, dy, animate = false) {
      const image = stage.querySelector('img');
      const photo = dimensions?.() || {};
      const wasEnlarged = scale > 1;
      const width = stage.clientWidth, height = stage.clientHeight;
      const ratio = (photo.width / photo.height) || (image?.naturalWidth / image?.naturalHeight) || 1;
      scale = clamp(factor, 1, 5);
      const limitX = Math.max(0, (Math.min(width, height * ratio) * scale - width) / 2);
      const limitY = Math.max(0, (Math.min(height, width / ratio) * scale - height) / 2);
      x = clamp(dx, -limitX, limitX);
      y = clamp(dy, -limitY, limitY);
      if (wasEnlarged !== (scale > 1)) onZoom?.(scale > 1);
      if (!image) return;
      image.classList.toggle('viewer-easing', animate);
      image.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale})`;
    }

    function cancel() {
      clearTap();
      pointers.clear();
      drag = null;
    }

    function reset() {
      cancel();
      move(1, 0, 0);
      onChange?.();
    }

    function toggleZoom(point = {x: 0, y: 0}) {
      clearTap();
      if (scale > 1) move(1, 0, 0, true);
      else if (stage.querySelector('img')) move(2.5, -point.x * 1.5, -point.y * 1.5, true);
      onChange?.();
    }

    const pointOf = event => ({
      x: event.clientX - stage.clientWidth / 2,
      y: event.clientY - stage.clientHeight / 2
    });
    function begin(multi) {
      const [a, b] = pointers.values();
      drag = {a, b, x, y, scale, multi, start: performance.now()};
    }

    stage.onpointerdown = event => {
      if (event.button !== 0 || pointers.size >= 2) return;
      stage.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, pointOf(event));
      if (pointers.size > 1) clearTap();
      begin(pointers.size > 1);
      onChange?.();
    };
    stage.onpointermove = event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, pointOf(event));
      const image = stage.querySelector('img');
      if (!image) return;
      const [a, b] = pointers.values();
      const dx = a.x - drag.a.x, dy = a.y - drag.a.y;
      if (b) {
        // Keep the same point of the photo under the moving midpoint of the fingers.
        const factor = clamp(drag.scale * distance(a, b) / Math.max(1, distance(drag.a, drag.b)), 1, 5);
        const ratio = factor / drag.scale;
        move(factor,
          (a.x + b.x - (drag.a.x + drag.b.x - 2 * drag.x) * ratio) / 2,
          (a.y + b.y - (drag.a.y + drag.b.y - 2 * drag.y) * ratio) / 2);
      } else if (scale > 1) {
        move(scale, drag.x + dx, drag.y + dy);
      } else if (!drag.multi) {
        const edge = atEdge?.(dx > 0 ? -1 : 1);
        image.classList.remove('viewer-easing');
        image.style.transform = 'translateX(' + dx * (edge ? 0.15 : 0.62) + 'px)';
      }
    };

    stage.onpointerup = stage.onpointercancel = event => {
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size) return begin(true);
      if (scale === 1) move(1, 0, 0, true);
      if (drag.multi || event.type === 'pointercancel') return onChange?.();
      const end = pointOf(event);
      const elapsed = performance.now() - drag.start;
      const dx = end.x - drag.a.x, dy = end.y - drag.a.y;
      if (distance(end, drag.a) < 10 && elapsed < 400) {
        if (tap && distance(tap, end) < 44) return toggleZoom(end);
        clearTap();
        tap = {...end, timer: setTimeout(() => {
          tap = null;
          onTap();
          onChange?.();
        }, 265)};
      } else if (scale === 1 && Math.abs(dx) > Math.abs(dy) * 1.2
          && Math.abs(dx) > (elapsed < 230 ? 30 : Math.min(90, stage.clientWidth * 0.15))) {
        onSwipe(dx < 0 ? 1 : -1);
      }
      onChange?.();
    };
    stage.oncontextmenu = e => e.preventDefault();
    return { reset, cancel, toggleZoom, enlarged: () => scale > 1,
      occupied: () => pointers.size > 0 || !!tap || scale > 1 };
  }

  function open({photos, index = 0, isLiked, toggleLike, onClose, onLive, onEdit}) {
    if (!photos.length) return false;
    back();
    // Liking a photo can change the underlying favorites list while it is open.
    photos = photos.slice();
    const {scrollX, scrollY} = window;
    const dialog = document.createElement('dialog');
    dialog.className = 'viewer-shell';
    dialog.autofocus = true;
    dialog.setAttribute('aria-label', '照片查看器');
    dialog.innerHTML = `
      <div class="viewer-stage"></div>
      <div class="viewer-ui">
        <div class="viewer-bar viewer-top">
          ${button('back', '返回')}
          <div class="viewer-heading" aria-live="polite">
            <div class="viewer-title"></div>
            <div class="viewer-count"></div>
          </div>
          ${window.photoExport ? '<button type="button" class="viewer-button viewer-save" aria-label="保存原图到本机">' + window.icon('download',19) + '保存</button>' : ''}
          ${button('heart', '收藏照片')}
        </div>
        ${button('prev', '上一张')}${button('next', '下一张')}
        <div class="viewer-bar viewer-bottom">
          <div class="viewer-details">
            <div class="viewer-name"></div>
            <div class="viewer-size"></div>
            <div class="viewer-note" role="status"></div>
          </div>
          ${onEdit ? '<button class="viewer-button viewer-edit">' + window.icon('palette',20) + '修图</button>' : ''}
          ${button('zoom', '放大照片')}
        </div>
      </div>`;
    const get = name => dialog.querySelector('.viewer-' + name);
    const stage = get('stage');
    const heart = get('heart');
    const zoom = get('zoom');
    let image, originalUrl;
    const { reset, cancel, toggleZoom, occupied } = gestures(stage, {
      onSwipe: step,
      onTap: () => dialog.classList.toggle('viewer-immersive'),
      dimensions: () => photos[index],
      atEdge: direction => direction < 0 ? index === 0 : index === photos.length - 1,
      onZoom(enlarged) {
        zoom.classList.toggle('viewer-enlarged', enlarged);
        zoom.setAttribute('aria-label', enlarged ? '适应屏幕' : '放大照片');
        zoom.innerHTML = icon(enlarged ? 'fit' : 'zoom');
      }
    });

    function release() {
      cancel();
      if (image) {
        image.onload = image.onerror = null;
        image.removeAttribute('src');
        image.remove();
        image = null;
      }
      if (originalUrl) URL.revokeObjectURL(originalUrl);
      originalUrl = null;
    }

    function close() {
      closeCurrent = null;
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', reset);
      release();
      dialog.close();
      dialog.remove();
      document.documentElement.classList.remove('viewer-locked');
      if (onClose) onClose();
      window.scrollTo(scrollX, scrollY);
    }

    function setLiked(liked) {
      heart.setAttribute('aria-pressed', String(liked));
      heart.setAttribute('aria-label', liked ? '取消收藏' : '收藏照片');
    }

    function render(next) {
      release();
      index = next;
      const photo = photos[index];
      get('title').textContent = photo.albumTitle || '照片';
      get('count').textContent = (index + 1) + ' / ' + photos.length;
      get('name').textContent = photo.name;
      get('size').textContent = photo.width && photo.height ? photo.width + ' × ' + photo.height + ' px' : '';
      get('note').textContent = '';
      get('prev').disabled = index === 0;
      get('next').disabled = index === photos.length - 1;
      setLiked(isLiked(photo.id));

      image = new Image();
      image.className = 'viewer-image';
      image.alt = photo.name;
      image.draggable = false;
      image.onerror = () => { get('note').textContent = '无法显示照片'; };
      image.onload = () => {
        if (image.currentSrc === originalUrl) get('note').textContent = '';
        if (!get('size').textContent) {
          get('size').textContent = image.naturalWidth + ' × ' + image.naturalHeight + ' px';
        }
      };
      stage.append(image);
      reset();
      if (photo.src || photo.thumb) image.src = photo.src || photo.thumb;
      if (!photo.src) loadOriginal(photo, image);
    }

    async function loadOriginal(photo, target) {
      try {
        const blob = await window.library.full(photo.id);
        // A new image element is created on every navigation, even for the same id.
        if (target !== image) return;
        originalUrl = URL.createObjectURL(blob);
        target.onerror = () => {
          target.onerror = null;
          if (photo.thumb) target.src = photo.thumb;
          get('note').textContent = '原图不可用';
        };
        target.src = originalUrl;
      } catch {
        if (target === image) get('note').textContent = '原图不可用';
      }
    }

    function step(direction) {
      const next = index + direction;
      if (next >= 0 && next < photos.length) render(next);
      else reset();
    }

    function handleKey(event) {
      if (window.develop?.isOpen() || window.photoExport?.isOpen()) return;
      if (event.key === 'Tab') dialog.classList.remove('viewer-immersive');
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      if (event.key === 'ArrowRight') get('next').click();
      else get('prev').click();
    }

    get('back').onclick = back;
    if (get('save')) get('save').onclick = () => photoExport.open([photos[index]]);
    if (onEdit) get('edit').onclick = () => onEdit(photos[index]);
    heart.onclick = () => setLiked(toggleLike(photos[index].id));
    get('prev').onclick = () => step(-1);
    get('next').onclick = () => step(1);
    zoom.onclick = () => toggleZoom();
    dialog.oncancel = event => {
      event.preventDefault();
      back();
    };
    document.documentElement.classList.add('viewer-locked');
    document.body.append(dialog);
    dialog.showModal();
    closeCurrent = close;
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', reset);
    render(clamp(index, 0, photos.length - 1));
    // Follow new shots only at the end of the roll. Never interrupt a zoom or a swipe.
    onLive?.(photo => {
      if (closeCurrent !== close) return;
      const follow = index === photos.length - 1 && !occupied() && !window.develop?.isOpen() && !window.photoExport?.isOpen();
      photos.push(photo);
      if (follow) render(photos.length - 1);
      else {
        get('count').textContent = (index + 1) + ' / ' + photos.length;
        get('next').disabled = false;
      }
    });
    return true;
  }

  window.viewer = {open, back, gestures, isOpen: () => !!closeCurrent};
})();

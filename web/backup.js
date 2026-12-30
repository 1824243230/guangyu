(() => {
  'use strict';

  const journal = 'guangyu.restore.pending';
  const guard = 'gy:guard';
  const chunkSize = 2 * 1024 * 1024;
  const limit = 64 * 1024 * 1024;
  const encoder = new TextEncoder();
  const magic = 'GYBAK001';
  class BackupError extends Error {}
  function check(ok, message = '备份的内容不完整或格式不正确，未更改本机数据。') {
    if (!ok) throw new BackupError(message);
  }

  // Keep the two existing databases on their original versions and key paths.
  async function transaction(studio, stores, mode, run) {
    const db = await new Promise((resolve, reject) => {
      const req = studio ? indexedDB.open('gy-studio', 1) : indexedDB.open('guangyu-library', 2);
      req.onupgradeneeded = () => {
        const names = studio ? ['items'] : ['albums', 'originals', 'trash'];
        for (const name of names) {
          if (!req.result.objectStoreNames.contains(name)) {
            req.result.createObjectStore(name, name === 'originals' ? {} : {keyPath: 'id'});
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(stores, mode, mode==='readwrite' ? {durability:'strict'} : undefined);
        let result;
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => {
          try { resolve(result()); } catch (error) { reject(error); }
        };
        try {
          result = run(name => tx.objectStore(name)) || (() => {});
        } catch (error) {
          tx.abort();
          reject(error);
        }
      });
    } finally {
      db.close();
    }
  }
  function studioItems() {
    return transaction(true, 'items', 'readonly', store => {
      const request = store('items').getAll();
      return () => request.result;
    });
  }
  function preferences() {
    const result = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key.startsWith('gy:') && key !== guard) result[key] = localStorage.getItem(key);
    }
    return result;
  }
  async function snapshot() {
    const library = await transaction(false, ['albums', 'trash', 'originals'], 'readonly', get => {
      const albums = get('albums').getAll(), trash = get('trash').getAll();
      const keys = get('originals').getAllKeys(), blobs = get('originals').getAll();
      return () => ({albums:albums.result, trash:trash.result,
        originals:keys.result.map((id,i) => ({id, blob:blobs.result[i]}))});
    });
    return {...library, studio:await studioItems(), prefs:preferences()};
  }

  function replaceSettings(next) {
    for (const key of Object.keys(preferences())) {
      if (!(key in next)) localStorage.removeItem(key);
    }
    // Shrink large existing entries before writing new data into the same quota.
    const keys = Object.keys(next).sort((a,b) =>
      next[a].length - (localStorage.getItem(a)?.length || 0) -
      (next[b].length - (localStorage.getItem(b)?.length || 0)));
    for (const key of keys) {
      if (localStorage.getItem(key) !== next[key]) localStorage.setItem(key, next[key]);
    }
  }
  function replaceStudio(items) {
    return transaction(true, 'items', 'readwrite', get => {
      const store = get('items');
      store.clear();
      items.forEach(record => store.add(record));
    });
  }
  async function rollback() {
    const undo = await transaction(false, 'originals', 'readonly', get => {
      const req = get('originals').get(journal);
      return () => req.result;
    });
    if (undo) {
      replaceSettings(undo.prefs);
      await replaceStudio(undo.studio);
      await transaction(false, 'originals', 'readwrite', get => { get('originals').delete(journal); });
    }
    localStorage.removeItem(journal);
    return !!undo;
  }
  async function restore(data) {
    // A single library transaction swaps every photo and atomically removes this undo record.
    // A crash before that commit leaves both the old originals and the auxiliary snapshot intact.
    const undo = {prefs:preferences(), studio:await studioItems()};
    localStorage.setItem(journal, '1');
    try {
      await transaction(false, 'originals', 'readwrite', get => { get('originals').add(undo, journal); });
      replaceSettings(data.prefs);
      await replaceStudio(data.studio);
      await transaction(false, ['albums','originals','trash'], 'readwrite', get => {
        for (const name of ['albums','originals','trash']) {
          const store = get(name);
          store.clear();
          for (const item of data[name]) {
            if (name === 'originals') store.add(item.blob, item.id);
            else store.add(item);
          }
        }
      });
    } catch (error) {
      try { await rollback(); }
      catch { throw new BackupError('恢复已中止，原始记录仍保留。请释放存储空间后重新打开光屿。'); }
      throw new BackupError('恢复失败，已保留原有数据。请检查剩余空间后重试。');
    }
    localStorage.removeItem(journal);
  }

  // File layout: 8-byte magic, little-endian manifest length + CRC32, UTF-8 JSON, binary blobs.
  // Checksums detect damage. The reader separately validates every untrusted value and reference.
  const table = Uint32Array.from({length:256}, (_, c) => {
    for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  function crc32(bytes, previous = 0) {
    let c = ~previous;
    for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (~c) >>> 0;
  }
  async function checksum(blob, copied) {
    let crc = 0;
    for (let offset = 0; offset < blob.size; offset += chunkSize) {
      const bytes = new Uint8Array(await blob.slice(offset, offset + chunkSize).arrayBuffer());
      crc = crc32(bytes, crc);
      if (copied) copied.push(new Blob([bytes]));
    }
    return crc;
  }
  async function pack(data, progress) {
    const files = [], media = [];
    const ref = blob => files.push(blob) - 1;
    const album = a => ({...a, photos:a.photos.map(p => ({...p, thumb:ref(p.thumb)}))});
    const metadata = {
      created:Date.now(), media, prefs:data.prefs, albums:data.albums.map(album),
      trash:data.trash.map(t => ({...t, album:album(t.album)})),
      originals:data.originals.map(p => ({id:p.id, blob:ref(p.blob)})),
      studio:data.studio.map(item => item.blob instanceof Blob ? {...item, blob:ref(item.blob)} : item)
    };
    check(files.every(blob => blob instanceof Blob && blob.size), '发现缺失的原图或缩略图，未导出备份。');
    // Check each image with the same decoder as restore. A checksum calculated
    // from an already damaged local file would still match on another device.
    const pictures = [], bindings = [];
    hydrate(metadata, files, pictures, bindings);
    const images = files.concat(pictures.filter(Boolean));
    for (const [i,image] of images.entries()) {
      try {
        await checkImage(image);
      } catch {
        const binding = bindings[i];
        let label = binding ? '工作台图片' : '设置中的图片';
        if (binding?.record.id.startsWith('photo-')) {
          const albums = [...data.albums, ...data.trash.map(entry=>entry.album)];
          for (const album of albums) {
            const photo = album.photos.find(p => p.id === binding.record.id);
            if (!photo) continue;
            label = `「${album.title.slice(0,28)}」中「${photo.name.slice(0,48)}」的${binding.property==='thumb'?'缩略图':'原图'}`;
            break;
          }
        }
        throw new BackupError(label + '损坏或无法解码，未导出备份。');
      }
      if (i < files.length) media.push({type:image.type, size:image.size, crc:await checksum(image)});
      progress(i + 1, images.length);
    }
    const bytes = encoder.encode(JSON.stringify(metadata));
    check(bytes.byteLength <= limit, '相册资料过多，请减少自定义图片后重试。');
    const header = new Uint8Array(16), view = new DataView(header.buffer);
    header.set(encoder.encode(magic));
    view.setUint32(8, bytes.byteLength, true);
    view.setUint32(12, crc32(bytes), true);
    return new Blob([header, bytes, ...files], {type:'application/octet-stream'});
  }

  const object = v => v && typeof v === 'object' && !Array.isArray(v);
  const string = v => typeof v === 'string';
  const timestamp = v => Number.isSafeInteger(v) && v >= 0 && Number.isFinite(new Date(v).getTime());
  const identifier = v => string(v) && /^[a-zA-Z0-9_-]{1,180}$/.test(v);
  const stringList = v => Array.isArray(v) && v.every(string);
  const idList = v => Array.isArray(v) && v.every(identifier);
  const imageURL = v => string(v) && /^data:image\/(webp|jpeg|png);base64,[a-zA-Z0-9+/=]+$/.test(v);
  const mediaType = v => string(v) && /^(?:image\/[\w.+-]+|application\/octet-stream)?$/.test(v);
  function validateChannel(row) {
    check(object(row) && ['auto','custom','upload'].includes(row.mode));
    for (const field of ['channelName','contact','payload','decoded']) {
      check(row[field] === undefined || string(row[field]));
    }
    check(row.clean === undefined || typeof row.clean === 'boolean');
    check(!row.picture || imageURL(row.picture));
  }
  function parseJSON(text) {
    return JSON.parse(text, (key, val) => {
      check(!['__proto__','constructor','prototype'].includes(key));
      check(typeof val !== 'number' || Number.isFinite(val));
      return val;
    });
  }
  function validatePreferences(prefs, pictures) {
    check(object(prefs));
    for (const [key, raw] of Object.entries(prefs)) {
      check(/^gy:[\w:-]+$/.test(key) && key !== guard && string(raw));
      const value = parseJSON(raw);
      switch (key) {
        case 'gy:cameraModel': check(['nikon','sony'].includes(value)); break;
        case 'gy:recipes': check(window.develop.validRecipes(value)); break;
        case 'gy:lights':
          check(window.lightRoom.valid(value));
          for (const row of value) if (row.source) pictures.push(row.source);
          break;
        case 'gy:profile':
          check(object(value) && string(value.name) && string(value.intro) && typeof value.samples === 'boolean');
          break;
        case 'gy:card':
          validateChannel(value);
          check(string(value.name) && (!value.avatar || imageURL(value.avatar)));
          for (const field of ['gear','style','city','status','delivery','booking','homepage']) {
            check(value[field] === undefined || string(value[field]));
          }
          if (value.channels !== undefined) {
            check(Array.isArray(value.channels) && value.channels.length <= 3);
            value.channels.forEach(validateChannel);
          }
          pictures.push(value.avatar, value.picture, ...(value.channels || []).map(row => row.picture));
          break;
        case 'gy:backdrop':
          check(value === null || object(value) && imageURL(value.src) &&
            ['x','y','blur','brightness'].every(f => Number.isFinite(value[f])) &&
            value.x >= 0 && value.x <= 100 && value.y >= 0 && value.y <= 100 &&
            value.blur >= 0 && value.blur <= 15 && value.brightness >= 45 && value.brightness <= 140);
          if (value) pictures.push(value.src);
          break;
        case 'gy:showcase':
          check(object(value) && [3,5,8,12].includes(value.delay) &&
            ['shuffle','mark','awake'].every(f => typeof value[f] === 'boolean'));
          break;
        case 'gy:picks':
          check(Array.isArray(value) && value.every(v => object(v) && identifier(v.id) && string(v.title) && string(v.caption)));
          break;
        case 'gy:likes': case 'gy:albumOrder': check(idList(value)); break;
        case 'gy:sampleOrder': check(object(value) && Object.values(value).every(idList)); break;
        case 'gy:scene':
          check(['summer','sakura','festival','galaxy','snow','maple','neon','film'].includes(value));
          break;
        case 'gy:layout': check(['grid','magazine','masonry','gallery'].includes(value)); break;
        case 'gy:dark': case 'gy:motion': case 'gy:power': check(typeof value === 'boolean'); break;
      }
    }
  }

  function hydrate(data, blobs, pictures = [], bindings = []) {
    validatePreferences(data.prefs, pictures);
    const used = new Set(), photoIds = new Map();
    function media(record, property) {
      const index = record[property];
      check(Number.isInteger(index) && index >= 0 && index < blobs.length && !used.has(index));
      check(mediaType(blobs[index].type));
      if (window.GYRaw) {
        // The editor chooses its decoder from photo metadata, the viewer from
        // the original blob. They must agree, including for non-RAW files.
        const photo = property === 'blob' && photoIds.get(record.id);
        check(GYRaw.mime(blobs[index]) === (photo ? GYRaw.mime(photo) : ''));
      }
      used.add(index);
      bindings[index] = {record, property};
    }
    for (const records of [data.albums,data.trash,data.originals,data.studio]) {
      check(Array.isArray(records) && records.every(item => object(item) && identifier(item.id)));
      check(new Set(records.map(item => item.id)).size === records.length);
    }
    function album(a) {
      check(object(a) && identifier(a.id) && string(a.title) && string(a.category) && stringList(a.tags));
      check(a.id.startsWith('album-') && !('example' in a));
      check(string(a.date) && /^\d{4}-\d\d-\d\d$/.test(a.date) && Array.isArray(a.photos) && a.photos.length);
      check(a.publish === undefined || ['public','private','blocked'].includes(a.publish));
      for (const key of ['ip','role','coser','place','style','gear','scene','lens','exposure','notes']) {
        check(a[key] === undefined || string(a[key]));
      }
      for (const p of a.photos) {
        check(object(p) && identifier(p.id) && !photoIds.has(p.id) && string(p.name));
        check(p.type === undefined || mediaType(p.type));
        check([p.width,p.height].every(n => Number.isSafeInteger(n) && n > 0));
        check(!('src' in p) && p.id.startsWith('photo-'));
        media(p, 'thumb');
        photoIds.set(p.id, p);
      }
    }
    data.albums.forEach(album);
    for (const t of data.trash) {
      check(t.id.startsWith('trash-'));
      check(timestamp(t.deletedAt) && typeof t.whole === 'boolean' && idList(t.liked));
      check(t.sequence === undefined || timestamp(t.sequence) && t.sequence > t.deletedAt);
      album(t.album);
      check(Array.isArray(t.positions) && t.positions.length === t.album.photos.length &&
        t.positions.every((pos,i) => Number.isSafeInteger(pos) && pos >= 0 && (!i || pos > t.positions[i - 1])));
    }
    check(data.originals.length === photoIds.size);
    for (const p of data.originals) {
      check(photoIds.has(p.id));
      media(p, 'blob');
    }
    const studioIds = new Set(data.studio.map(item => item.id));
    for (const item of data.studio) {
      if (item.id.startsWith('image-')) {
        check(!('type' in item) && studioIds.has(item.id.slice(6)) && /^image-(person|event|job|idea)-[a-f0-9]{32}$/.test(item.id));
        media(item, 'blob');
      } else if (item.id === 'idea-state') {
        check(item.type === 'flags' && idList(item.favorites) && idList(item.done));
      } else {
        check(/^(person|event|job|idea)-[a-f0-9]{32}$/.test(item.id) && item.type === item.id.split('-')[0]);
        check(!('blob' in item) && Object.values(item).every(v => v === null || typeof v !== 'object'));
      }
    }
    check(used.size === blobs.length);
    return data;
  }

  async function checkImage(image) {
    const inline = string(image);
    if (!inline && window.GYRaw?.is(image)) {
      const preview = await GYRaw.decode(image, {preview:true});
      preview.close?.();
      return;
    }
    const img = new Image(), url = inline ? image : URL.createObjectURL(image);
    try {
      img.src = url;
      await img.decode();
    } finally {
      img.removeAttribute('src');
      if (!inline) URL.revokeObjectURL(url);
    }
  }

  async function readBackup(file, progress) {
    check(file.size >= 16);
    const header = new DataView(await file.slice(0, 16).arrayBuffer());
    const decoder = new TextDecoder('utf-8', {fatal:true});
    check(decoder.decode(new Uint8Array(header.buffer, 0, 8)) === magic, '请选择光屿导出的 .gybk 备份文件。');
    const length = header.getUint32(8, true);
    check(length > 0 && length <= limit && 16 + length <= file.size);
    const bytes = new Uint8Array(await file.slice(16,16 + length).arrayBuffer());
    check(crc32(bytes) === header.getUint32(12, true));
    const data = parseJSON(decoder.decode(bytes));
    check(object(data) && timestamp(data.created) && data.created > 0 && Array.isArray(data.media));
    let pos = 16 + length;
    const blobs = data.media.map(m => {
      check(object(m) && Number.isSafeInteger(m.size) && m.size > 0 && m.size <= file.size - pos);
      check(mediaType(m.type));
      const part = file.slice(pos, pos + m.size, m.type);
      pos += m.size;
      return part;
    });
    check(pos === file.size);
    const pictures = [], bindings = [];
    const result = hydrate(data, blobs, pictures, bindings);
    const images = blobs.concat(pictures.filter(Boolean));
    for (let i = 0; i < images.length; i++) {
      let image = images[i];
      if (!string(image)) {
        // File slices may still point at the external document after an IDB commit.
        // Own the bytes before replacing any user data or releasing the picker grant.
        const chunks = [];
        check(await checksum(image, chunks) === data.media[i].crc);
        const {record,property} = bindings[i];
        image = record[property] = new Blob(chunks, {type:image.type});
      }
      try {
        await checkImage(image);
      } catch {
        throw new BackupError('备份包含损坏或不支持的图片，未更改本机数据。');
      }
      progress(i + 1, images.length);
    }
    return result;
  }

  let nativeReply = null;
  function nativeCall(start) {
    return new Promise((resolve, reject) => {
      nativeReply = status => {
        nativeReply = null;
        if (status === 'error') reject(new BackupError('备份写入失败。请检查保存位置和存储空间后重试。'));
        else resolve(status);
      };
      try { start(); } catch (e) { nativeReply = null; reject(e); }
    });
  }
  async function exportToDevice(file, progress) {
    const native = window.GuangyuBackup;
    if (!native) {
      const anchor = document.createElement('a');
      anchor.download = '光屿-' + new Date().toISOString().slice(0,10) + '.gybk';
      anchor.href = URL.createObjectURL(file);
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 60000);
      return '已提交备份下载，请确认文件已保存。';
    }
    const status = await nativeCall(() => native.begin(file.size));
    if (status === 'cancelled') return '已取消导出';
    check(status === 'ready', '无法保存备份，请重试。');
    const part = 192 * 1024;
    try {
      for (let offset = 0; offset < file.size; offset += part) {
        const end = Math.min(file.size, offset + part);
        const text = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(reader.error);
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(file.slice(offset,end));
        });
        const ack = await nativeCall(() => native.write(text));
        check(ack === (end === file.size ? 'saved' : 'next'), '备份写入中断，请重新导出。');
        progress(end, file.size);
      }
    } catch (error) {
      native.abort();
      throw error;
    }
    return '备份已保存，可以将 .gybk 文件传到另一台设备。';
  }

  // Use a fast prefilter, then compare every byte. Equal checksums alone do not imply equal photos.
  async function identical(a,b) {
    for (let i = 0; i < a.size; i += chunkSize) {
      const [left, right] = await Promise.all([a,b].map(async file =>
        new Uint8Array(await file.slice(i,i+chunkSize).arrayBuffer())));
      for (let j = 0; j < left.length; j++) if (left[j] !== right[j]) return false;
    }
    return true;
  }
  async function duplicates(data, progress) {
    const sizes = new Map();
    const files = new Map(data.originals.map(o => [o.id, o.blob]));
    for (const album of data.albums) for (const photo of album.photos) {
      const file = files.get(photo.id);
      if (!(file instanceof Blob) || !file.size) continue;
      if (!sizes.has(file.size)) sizes.set(file.size, []);
      sizes.get(file.size).push({album, photo, file});
    }
    const list = [...sizes.values()].filter(values => values.length > 1).flat();
    const index = new Map();
    for (const [i, row] of list.entries()) {
      const key = row.file.size + '-' + await checksum(row.file);
      if (!index.has(key)) index.set(key, []);
      const groups = index.get(key);
      let found = false;
      for (const group of groups) {
        if (await identical(group[0].file, row.file)) {
          group.push(row);
          found = true;
          break;
        }
      }
      if (!found) groups.push([row]);
      progress(i + 1, list.length);
    }
    return [...index.values()].flat().filter(group => group.length > 1);
  }

  function size(bytes) {
    if (!bytes) return '0 B';
    const unit = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)));
    return parseFloat((bytes / 1024 ** unit).toFixed(1)) + ' ' + ['B','KB','MB','GB','TB'][unit];
  }
  function storage(data) {
    const albums = [...data.albums,...data.trash.map(t => t.album)];
    if (albums.some(a => !Array.isArray(a?.photos) || !a.photos.length || !a.photos.every(object))) {
      // A broken local index must not hide the only route to a clean restore.
      return {invalid:true, html:'<p class="bk-warning">本机部分相册资料损坏，无法统计或导出。请先另存仍可打开的原图，再从完整备份恢复。</p>'};
    }
    const sum = values => values.reduce((x,y) => x + y, 0);
    const blobSize = blob => blob instanceof Blob ? blob.size : 0;
    const files = new Map(data.originals.map(o => [o.id, blobSize(o.blob)]));
    const missing = [], missingThumbs = [];
    function photos(albums, inTrash = false) {
      let bytes = 0;
      for (const album of albums) for (const photo of album.photos) {
        const original = files.get(photo.id) || 0;
        if (!original) missing.push({album, photo, inTrash});
        const thumb = blobSize(photo.thumb);
        if (!thumb) missingThumbs.push({album,photo,inTrash});
        bytes += original + thumb;
      }
      return bytes;
    }
    const metadata = [...data.albums,...data.trash,...data.studio,...Object.entries(data.prefs)];
    const bytes = [photos(data.albums), photos(data.trash.map(t => t.album), true),
      sum(data.studio.map(item => item.blob instanceof Blob ? item.blob.size : 0)),
      metadata.length ? encoder.encode(JSON.stringify(metadata)).length : 0];
    const total = sum(bytes);
    const labels = ['相册与原图','回收站','工作台图片','资料与设置'];
    const warning = (label,items) => items.length ? `<details class="bk-warning bk-missing">
      <summary>${label}缺失 ${items.length} 张 · 查看明细</summary>
      <p>当前仅统计仍在本机的文件。请先另存可用原图，再从原设备补回缺失文件或从完整备份恢复。</p>
      <ul>${items.map(({album,photo,inTrash}) =>
        `<li>${inTrash ? '回收站 · ' : ''}${esc(album.title)} · ${esc(photo.name)}</li>`).join('')}</ul>
    </details>` : '';
    const html = `<div class="bk-overview">
      <small>本机数据估算</small><strong>${size(total)}</strong>
      <span>${data.albums.length} 本相册 · ${sum(data.albums.map(a => a.photos.length))} 张照片</span>
      <div class="bk-meter" aria-hidden="true">${bytes.map(n => `<i data-portion="${n / (total || 1) * 100}"></i>`).join('')}</div>
      <div class="bk-sizes">${labels.map((label,i)=>`<div><i></i>${label}<b>${size(bytes[i])}</b></div>`).join('')}</div>
      ${warning('原图',missing)}${warning('缩略图',missingThumbs)}
    </div>`;
    return {html, incomplete:!!(missing.length || missingThumbs.length), missingInAlbums:missing.filter(m=>!m.inTrash).length};
  }
  const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  let session = null;
  // The marker lives outside gy:* so it is never part of a backup or imported settings.
  const recovery = (async () => {
    try {
      if (localStorage.getItem(journal) && await rollback()) location.reload();
      return true;
    } catch {
      return false;
    }
  })();

  function open(onAlbum) {
    if (session) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'backup-shell';
    dialog.setAttribute('aria-labelledby', 'bk-title');
    dialog.innerHTML = `<header>
      <button class="icon-btn" data-backup="back" aria-label="返回">${icon('back')}</button>
      <h2 id="bk-title">存储与备份</h2>
      <button class="icon-btn" data-backup="close" aria-label="关闭存储与备份">${icon('close')}</button>
    </header>
    <div class="bk-content"></div>
    <div class="bk-status" role="status" aria-live="polite"></div>
    <input id="backup-file" type="file" accept="application/octet-stream" aria-label="选择光屿备份文件" hidden>`;
    const $ = selector => dialog.querySelector(selector);
    const area = $('.bk-content'), title = $('#bk-title'), status = $('.bk-status');
    let data, overview, mode, busy = false, incoming;
    const urls = [];
    const release = () => {
      urls.splice(0).forEach(url => URL.revokeObjectURL(url));
      incoming = null;
    };
    function home() {
      release();
      mode = 'home';
      title.textContent = '存储与备份';
      status.textContent = '';
      area.innerHTML = overview.html + `<div class="bk-options">
        <button data-backup="export">${icon('download',21)}
          <span>导出离线备份<small>将相册、工作台和设置保存到一个文件</small></span>${icon('right',17)}</button>
        <button data-backup="import">${icon('upload',21)}
          <span>从备份恢复<small>选择 .gybk 文件，校验后确认替换</small></span>${icon('right',17)}</button>
        <button data-backup="duplicates">${icon('stack',21)}
          <span>检查重复照片<small>比对本机相册原图，不会自动删除</small></span>${icon('right',17)}</button>
        </div><p class="bk-note">备份含私密照片、回收站、名片和联系人，不含本机密码。文件未加密，请妥善保管。</p>`;
      area.querySelectorAll('[data-portion]').forEach(el => { el.style.width = el.dataset.portion + '%'; });
      if (overview.invalid) {
        $('[data-backup=export]').remove();
        $('[data-backup=duplicates]').remove();
      }
      area.scrollTop = 0;
    }
    function close() {
      if (busy) return;
      release();
      dialog.close();
      dialog.remove();
      document.documentElement.classList.remove('modal');
      session = null;
    }
    function back() {
      if (busy) return;
      if (mode === 'preview' || mode === 'duplicates') home();
      else close();
    }
    function showDuplicates(groups) {
      mode = 'duplicates';
      title.textContent = '重复照片';
      const extra = groups.reduce((n,g) => n + g.length - 1, 0);
      const savings = groups.reduce((n,g) => n + (g.length - 1) * g[0].file.size, 0);
      const tag = typeof onAlbum === 'function' ? 'button' : 'div';
      area.innerHTML = `<div class="bk-summary"><strong>${groups.length ? groups.length + ' 组完全相同的照片' : '未发现重复照片'}</strong>
        <p>${extra ? `重复 ${extra} 张，原图合计 ${size(savings)}。${tag === 'button' ? '轻点照片可打开所在相册。' : ''}`
            : '已比较本机相册中可用的原图，示例和回收站未参与。'}</p>
        ${overview.missingInAlbums ? `<p>已跳过原图缺失的 ${overview.missingInAlbums} 张照片。</p>` : ''}</div>` +
        groups.map((group,i) => `<div class="bk-group">
          <h3>第 ${i + 1} 组 · ${size(group[0].file.size)} / 张</h3>${group.map(({album,photo}) => {
            const url = photo.thumb instanceof Blob && photo.thumb.size ? URL.createObjectURL(photo.thumb) : '';
            if (url) urls.push(url);
            return `<${tag} class="bk-photo" data-bk-album="${esc(album.id)}">${url ? `<img src="${url}" alt="" loading="lazy">` : icon('album',21)}
              <span>${esc(album.title)}<small>${esc(album.date)} · ${esc(photo.name)}</small></span>
              ${tag === 'button' ? icon('right',16) : ''}</${tag}>`;
          }).join('')}</div>`).join('');
      area.scrollTop = 0;
      status.textContent = '';
    }
    function preview(data, file) {
      incoming = data;
      mode = 'preview';
      title.textContent = '确认恢复';
      const created = new Date(data.created).toLocaleString('zh-CN');
      const references = data.studio.filter(item => item.type === 'idea').length;
      area.innerHTML = `<div class="bk-summary"><strong>备份校验通过</strong><p>${esc(file.name)} · ${size(file.size)}</p>
        <p>${esc(created)}</p></div>
        <div class="bk-review">
          <p>相册 <b>${data.albums.length} 本</b></p>
          <p>照片 <b>${data.albums.reduce((n,a)=>n+a.photos.length,0)} 张</b></p>
          <p>回收站 <b>${data.trash.length} 项</b></p>
          <p>工作台资料 <b>${data.studio.filter(item => ['event','job','person'].includes(item.type)).length} 条</b></p>
          ${references ? `<p>旧版参考图 <b>${references} 条</b>（仅随备份保留）</p>` : ''}
        </div>
        <p class="bk-warning">恢复会替换本机的全部相册、回收站、工作台、名片和设置。本机锁定密码保持不变。建议先导出当前数据，且只恢复来源可信的文件。</p>
        <div class="bk-footer"><button class="soft" data-backup="back">取消</button>
          <button class="primary" data-backup="confirm">确认替换并恢复</button></div>`;
      status.textContent = '';
      area.scrollTop = 0;
    }
    const progress = text => (done,total) => {
      status.textContent = text + ' ' + Math.floor(done / total * 100) + '%';
    };
    async function task(label, run) {
      if (busy) return;
      busy = true;
      status.textContent = label;
      dialog.setAttribute('aria-busy','true');
      dialog.querySelectorAll('button').forEach(b => { b.disabled = true; });
      try {
        await run();
      } catch (err) {
        if (mode === 'preview') home();
        status.textContent = err instanceof BackupError ? err.message :
          '无法读取或写入数据，请检查文件完整性和可用存储空间。';
        if (!await recovery || localStorage.getItem(journal)) {
          mode = 'error';
          area.textContent = '请释放存储空间，重新打开光屿以恢复原有数据。';
        }
      } finally {
        busy = false;
        dialog.removeAttribute('aria-busy');
        dialog.querySelectorAll('button').forEach(b => { b.disabled = false; });
      }
    }
    dialog.onclick = event => {
      event.stopPropagation();
      if (busy) return;
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.bkAlbum && typeof onAlbum === 'function') {
        close();
        onAlbum(button.dataset.bkAlbum);
        return;
      }
      switch (button.dataset.backup) {
        case 'back': return back();
        case 'close': return close();
        case 'import': return $('#backup-file').click();
        case 'export': return task('正在校验原片…', async () => {
          if (overview.incomplete) {
            area.querySelectorAll('.bk-missing').forEach(el => { el.open = true; });
            $('.bk-missing').scrollIntoView({block:'nearest'});
            throw new BackupError('缺少原图或缩略图，未导出备份。请查看缺失明细。');
          }
          const file = await pack(data,progress('正在准备备份'));
          status.textContent = '请选择保存位置';
          status.textContent = await exportToDevice(file,progress('正在写入'));
        });
        case 'duplicates': return task('正在比对本机原图…', async () => {
          showDuplicates(await duplicates(data,progress('正在比对原图')));
        });
        case 'confirm': return task('正在恢复，请保持应用打开…', async () => {
          await restore(incoming);
          status.textContent = '已恢复，正在刷新…';
          location.reload();
        });
      }
    };
    $('#backup-file').onchange = event => {
      const file = event.target.files[0];
      event.target.value = '';
      if (file) task('正在读取备份…', async () => preview(await readBackup(file, progress('正在校验备份')),file));
    };
    dialog.oncancel = e => { if (e.target === dialog) { e.preventDefault(); back(); } };
    document.documentElement.classList.add('modal');
    session = {back};
    document.body.append(dialog);
    dialog.showModal();
    task('正在统计本机数据…', async () => {
      check(await recovery && !localStorage.getItem(journal), '上次恢复中断，请释放存储空间并重新打开光屿。');
      data = await snapshot();
      overview = storage(data);
      home();
    });
  }
  window.backup = {
    open, ready:recovery,
    back() { if (!session) return false; session.back(); return true; },
    nativeResult(status) { nativeReply?.(status); }
  };
})();

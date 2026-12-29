(() => {
  'use strict';

  const thumbnails = new Map();
  let connection;

  function open() {
    if (!connection) {
      connection = new Promise((resolve, reject) => {
        const request = indexedDB.open('guangyu-library', 2);
        request.onupgradeneeded = event => {
          if (!event.oldVersion) {
            request.result.createObjectStore('albums', { keyPath: 'id' });
            request.result.createObjectStore('originals');
          }
          request.result.createObjectStore('trash', { keyPath: 'id' });
        };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            connection = null;
          };
          db.onclose = () => { connection = null; };
          resolve(db);
        };
        request.onerror = () => reject(request.error);
      }).catch(() => {
        connection = null;
        throw new Error('无法打开本地相册，请检查设备存储空间');
      });
    }
    return connection;
  }

  // Read the latest album and write both stores in one transaction. Expose
  // results only after commit, including when the browser runs out of space.
  async function run(store, key, update) {
    const db = await open();
    return new Promise((resolve, reject) => {
      // A save can be followed immediately by a process exit or deletion of
      // a wireless inbox file. Request durable storage before acknowledging it.
      const tx = update
        ? db.transaction(['albums', 'originals', 'trash'], 'readwrite', {durability:'strict'})
        : db.transaction(store, 'readonly');
      const records = tx.objectStore(store);
      const request = !update && key === undefined ? records.getAll() : records.get(key);
      let result;
      let failure;
      request.onsuccess = () => {
        try {
          result = update
            ? update(request.result, records, tx.objectStore('originals'), tx)
            : request.result;
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error);
    }).catch(error => {
      if (error instanceof LibraryError) throw error;
      if (error?.name === 'QuotaExceededError') throw new Error('设备空间不足，请清理后重试');
      throw new Error('无法读写本地相册，请检查存储空间后重试');
    });
  }

  class LibraryError extends Error {}

  function uniqueId(prefix) {
    const random = crypto.getRandomValues(new Uint32Array(4));
    return [prefix, Date.now().toString(36), ...random].join('-');
  }

  function display(album) {
    if (!album.publish) album.publish = 'private';
    for (const photo of album.photos) {
      if (!thumbnails.has(photo.id)) thumbnails.set(photo.id, URL.createObjectURL(photo.thumb));
      photo.thumb = thumbnails.get(photo.id);
    }
    return album;
  }

  async function prepare(file) {
    const image = new Image();
    const url = URL.createObjectURL(file);
    try {
      // The decoded image dimensions already include the camera's EXIF rotation.
      image.src = url;
      await image.decode();
      const { naturalWidth: width, naturalHeight: height } = image;
      if (!width || !height) throw new Error();
      const scale = Math.min(1, 680 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const thumb = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.9));
      if (!thumb) throw new Error();
      return { id: uniqueId('photo'), name: file.name, thumb, width, height };
    } catch {
      throw new Error('无法读取照片「' + file.name.slice(0, 48) + '」，请检查图片格式或文件是否损坏');
    } finally {
      image.removeAttribute('src');
      URL.revokeObjectURL(url);
    }
  }

  async function load() {
    return (await run('albums')).reverse().map(display);
  }

  async function full(photoId, {allowMissing = false} = {}) {
    const blob = await run('originals', photoId);
    // Only an absent key is optional. Storage failures must keep the inbox copy pending.
    if (!blob && !allowMissing) throw new Error('原图不存在');
    return blob;
  }

  // The caller has checked the incoming bytes against the transfer digest.
  // Recheck ownership and privacy inside the write transaction. add() also
  // prevents a concurrent writer from being overwritten after our first read.
  async function repairOriginal(albumId, photoId, hash, file) {
    const album = await run('albums',albumId,(current, albums, originals) => {
      if (current?.publish !== 'private') throw new LibraryError('请检查原照片是否仍在私密相册');
      const photo = current.photos.find(p=>p.id === photoId);
      if (!photo || !/^[a-f0-9]{64}$/.test(hash) || photo.receivedHash !== hash) {
        throw new LibraryError('照片记录已更改，请重新打开无线传图');
      }
      originals.add(file.slice(0,file.size,file.type), photoId);
      return current;
    });
    return display(album);
  }

  async function save(info, selected = [], progress, receivedHash) {
    const { id, title, category, date, tags } = info;
    const files = Array.from(selected);
    if (!id && !files.length) throw new Error('请至少选择一张照片');
    // Decode sequentially before opening the transaction so a corrupt picture
    // cannot leave a half-imported album, and only one full image is decoded at once.
    const added = [];
    for (const file of files) {
      added.push(await prepare(file));
      if (progress) progress(added.length, files.length);
    }
    const key = id || uniqueId('album');
    const album = await run('albums', key, (current, albums, originals) => {
      if (id && !current) throw new LibraryError('相册不存在');
      if (receivedHash) {
        if (added.length !== 1 || !/^[a-f0-9]{64}$/.test(receivedHash) ||
            info.publish !== 'private' || (id && (current.publish || 'private') !== 'private')) {
          throw new LibraryError('接收相册已更改，请重新选择私密相册');
        }
        added[0].receivedHash = receivedHash;
      }
      const record = { id: key, title, category, date, tags, photos: [...(current?.photos || []), ...added] };
      for (const field of ['ip','role','coser','place','style','gear','lens','exposure','scene','notes']) {
        record[field] = info[field] ?? current?.[field] ?? '';
      }
      record.publish = info.publish ?? current?.publish ?? 'private';
      // Photos added after consent need a fresh review before exhibition.
      if (record.publish === 'public' && id && files.length) record.publish = 'private';
      added.forEach((photo, i) => {
        const file = files[i];
        originals.add(file.slice(0, file.size, file.type), photo.id);
      });
      if (id) albums.put(record);
      else albums.add(record);
      return record;
    });
    return display(album);
  }

  async function remove(albumId, photoId) {
    const removed = [];
    const album = await run('albums', albumId, (current, albums, originals) => {
      if (!current) throw new LibraryError('相册不存在');
      current.photos = current.photos.filter(photo => {
        if (photoId !== undefined && photo.id !== photoId) return true;
        originals.delete(photo.id);
        removed.push(photo.id);
        return false;
      });
      if (!removed.length) throw new LibraryError('照片不存在');
      if (!current.photos.length) {
        albums.delete(albumId);
        return null;
      }
      albums.put(current);
      return current;
    });
    for (const id of removed) {
      if (thumbnails.has(id)) URL.revokeObjectURL(thumbnails.get(id));
      thumbnails.delete(id);
    }
    return album && display(album);
  }

  // After a manual reorder, recovered photos go behind the newly arranged
  // ones. Keep each deleted batch in its own relative order.
  function keepOrder(album, tx) {
    const trash = tx.objectStore('trash');
    const request = trash.getAll();
    request.onsuccess = () => {
      for (const entry of request.result) {
        if (entry.album.id !== album.id) continue;
        entry.positions = entry.album.photos.map((_,i) => album.photos.length + i);
        trash.put(entry);
      }
    };
  }
  async function cover(albumId, photoId) {
    const album = await run('albums', albumId, (current, albums, _, tx) => {
      if (!current) throw new LibraryError('相册不存在');
      const index = current.photos.findIndex(photo => photo.id === photoId);
      if (index < 0) throw new LibraryError('照片不存在');
      if (index) keepOrder(current, tx);
      current.photos.unshift(...current.photos.splice(index, 1));
      albums.put(current);
      return current;
    });
    return display(album);
  }

  async function reorder(albumId, ids) {
    return display(await run('albums',albumId,(album,store,_,tx) => {
      const map = new Map(album?.photos.map(p=>[p.id,p]));
      if (!album || ids.length !== map.size || new Set(ids).size !== ids.length || ids.some(id=>!map.has(id))) {
        throw new LibraryError('照片排序已变化，请重新打开相册');
      }
      if (ids.some((id,i) => album.photos[i].id !== id)) keepOrder(album, tx);
      album.photos = ids.map(id=>map.get(id));
      store.put(album);
      return album;
    }));
  }

  // Keep original blobs in place. Moving the metadata into trash is atomic,
  // even for a batch that includes the last photo in an album.
  const orderOf = entry => entry.sequence ?? entry.deletedAt;
  let lastDeletion = 0;
  async function recycle(albumId, ids, liked = []) {
    const selected = ids && new Set(ids);
    const removed = [], positions = [];
    const left = await run('albums',albumId,(album,store,_,tx) => {
      if (!album) throw new LibraryError('找不到要删除的相册');
      const keep = album.photos.filter((p,i) => {
        if (selected && !selected.has(p.id)) return true;
        removed.push(p);
        positions.push(i);
        return false;
      });
      if (!removed.length || selected && selected.size !== removed.length) throw new LibraryError('照片列表有变，请重试');
      const keys = removed.map(p=>p.id);
      if (!keep.length) keys.push(albumId);
      const trash = tx.objectStore('trash');
      const entry = {id:uniqueId('trash'),deletedAt:Date.now(),whole:!keep.length,positions,
        album:{...album,photos:removed},liked:keys.filter(id=>liked.includes(id))};
      const add = () => {
        lastDeletion = Math.max(entry.deletedAt, lastDeletion + 1);
        if (lastDeletion !== entry.deletedAt) entry.sequence = lastDeletion;
        trash.add(entry);
      };
      // On the first deletion after launch or a backup restore, resume the
      // sequence even if the device clock moved back. Keep the real date for display.
      if (lastDeletion) add();
      else {
        const history = trash.getAll();
        history.onsuccess = () => {
          for (const prior of history.result) lastDeletion = Math.max(lastDeletion,orderOf(prior));
          add();
        };
      }
      if (!keep.length) { store.delete(albumId); return null; }
      album.photos=keep;
      store.put(album);
      return album;
    });
    for (const p of removed) {
      if (thumbnails.has(p.id)) URL.revokeObjectURL(thumbnails.get(p.id));
      thumbnails.delete(p.id);
    }
    return left && display(left);
  }
  async function trash() {
    return (await run('trash')).sort((a,b)=>orderOf(b)-orderOf(a));
  }
  // Each batch records indices in the album as it looked at deletion time.
  // Swap two consecutive deletions without changing the remaining photos.
  // An index from the second list skips the i earlier removals to its left.
  function swapDeletions(first, second) {
    let i = 0, j = 0;
    while (i < first.length || j < second.length) {
      if (j === second.length || i < first.length && first[i] <= second[j] + i) {
        first[i++] -= j;
      } else {
        second[j++] += i;
      }
    }
  }
  async function takeFromTrash(id, restore) {
    let result;
    await run('trash', id, (entry, trash, originals, tx) => {
      if (!entry) throw new LibraryError('该项目已移出回收站');
      const albums = tx.objectStore('albums');
      const current = restore ? albums.get(entry.album.id) : albums.getKey(entry.album.id);
      const request = trash.getAll();
      request.onsuccess = () => {
        const batches = request.result.filter(t => t.album.id === entry.album.id)
          .sort((a,b) => orderOf(a) - orderOf(b) || Number(a.whole) - Number(b.whole));
        const index = batches.findIndex(t => t.id === id);
        // Undo a restore as the last deletion, or treat a purge as the first.
        // Rebase other affected batches in the same transaction as the photos.
        if (restore) {
          for (const next of batches.slice(index + 1)) {
            swapDeletions(entry.positions, next.positions);
            trash.put(next);
          }
          result = current.result || {...batches[batches.length - 1].album, photos:[]};
          entry.album.photos.forEach((photo,i) => result.photos.splice(entry.positions[i],0,photo));
          result.publish = [result.publish,entry.album.publish].includes('blocked') ? 'blocked' : 'private';
          albums.put(result);
        } else {
          for (const previous of batches.slice(0,index).reverse()) {
            swapDeletions(previous.positions, entry.positions);
            // With no live album, the last batch owns the current album details.
            // Pass those on, never the photos that are being permanently removed.
            if (!current.result && index === batches.length-1 && previous === batches[index-1]) {
              const publish = [previous.album.publish,entry.album.publish].includes('blocked') ? 'blocked' : 'private';
              previous.album = {...entry.album,photos:previous.album.photos,publish};
              result = previous;
            }
            trash.put(previous);
          }
          entry.album.photos.forEach(p => originals.delete(p.id));
        }
        trash.delete(id);
      };
    });
    return restore ? display(result) : result;
  }
  const restore = id => takeFromTrash(id, true);
  const purge = id => takeFromTrash(id, false);
  window.library = { load, save, full, repairOriginal, remove, cover, reorder, recycle, trash, restore, purge };
})();

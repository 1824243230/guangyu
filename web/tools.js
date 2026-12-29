(() => {
  'use strict';
  // The same reorder control supports a mouse, a pen and touch. Only the
  // handle traps pointer movement so the rest of a long list still scrolls.
  function sequence(root, items, label) {
    let drag;
    const rows = [...items];
    function move(start,end) {
      if (start === end || end < 0 || end >= rows.length) return;
      rows.splice(end,0,...rows.splice(start,1));
      const row=root.children[start];
      if (end<start) root.children[end].before(row);
      else root.children[end].after(row);
      refresh();
    }
    function refresh() {
      Array.from(root.children).forEach((li,i)=>{
        li.querySelector('small').textContent = String(i+1).padStart(2,'0');
        li.querySelector('[data-step="-1"]').disabled=i===0;
        li.querySelector('[data-step="1"]').disabled=i===rows.length-1;
      });
    }
    for (const item of rows) {
      const row=document.createElement('div');
      row.className='order-item';
      row.innerHTML=`<i>${icon('drag')}</i><img alt=""><span><small></small><b></b></span>
        <button type="button" data-step="-1" aria-label="上移">↑</button>
        <button type="button" data-step="1" aria-label="下移">↓</button>`;
      row.querySelector('img').src=item.thumb;
      row.querySelector('b').textContent=label(item);
      root.append(row);
    }
    refresh();
    root.onclick=e=>{
      const button=e.target.closest('[data-step]');
      if (!button) return;
      const i=Array.from(root.children).indexOf(button.parentElement);
      move(i,i+Number(button.dataset.step));
      button.scrollIntoView({block:'nearest'});
    };
    root.onpointerdown=e=>{
      const handle=e.target.closest('i');
      if (!handle || !e.isPrimary) return;
      e.preventDefault();
      drag=handle.parentElement;
      drag.classList.add('dragging');
      root.setPointerCapture(e.pointerId);
    };
    root.onpointermove=e=>{
      if (!drag || !e.isPrimary) return;
      const panel=root.parentElement, bounds=panel.getBoundingClientRect();
      if (e.clientY<bounds.top+35) panel.scrollTop-=14;
      if (e.clientY>bounds.bottom-35) panel.scrollTop+=14;
      const els=Array.from(root.children);
      const dest=els.findIndex(el=>el.getBoundingClientRect().bottom>e.clientY);
      move(els.indexOf(drag),dest<0 ? els.length-1 : dest);
    };
    root.onlostpointercapture=root.onpointerup=root.onpointercancel=()=>{
      drag?.classList.remove('dragging');
      drag=null;
    };
    return ()=>rows.map(p=>p.id);
  }

  async function shrinkCover(file) {
    const url=URL.createObjectURL(file);
    try {
      const img=new Image();
      img.src=url;
      await img.decode();
      const scale=Math.min(1,2100/Math.max(img.naturalWidth,img.naturalHeight));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx=canvas.getContext('2d');
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL('image/webp',.86);
      if (!data.startsWith('data:image/')) throw new Error();
      return data;
    } finally { URL.revokeObjectURL(url); }
  }

  // Local UI gate. This does not encrypt originals or the exported backup.
  async function credential(pin,salt) {
    if (!/^\d{6}$/.test(pin)) throw new Error('请输入 6 位数字');
    if (!crypto.subtle) throw new Error('此设备的 WebView 不支持本机锁，请先更新 WebView');
    const bytes=new TextEncoder();
    const key=await crypto.subtle.importKey('raw',bytes.encode(pin),'PBKDF2',false,['deriveBits']);
    if (!salt) salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes.encode(salt),iterations:310000},key,256);
    return {salt,hash:btoa(String.fromCharCode(...new Uint8Array(bits)))};
  }
  window.gyTools={sequence,shrinkCover,credential};
})();

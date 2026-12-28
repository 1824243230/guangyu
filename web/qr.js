(() => {
  'use strict';

  const { matrix, decode } = window.GuangyuQR;
  const utf8 = new TextEncoder();
  // The encoder's default byte mapping drops the high bytes of Chinese characters.
  matrix.stringToBytes = text => utf8.encode(text);

  function generate(text) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('请填写二维码内容');
    if (utf8.encode(text).length > 1024) throw new Error('二维码内容过长，请精简后重试');

    const qr = matrix(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    const count = qr.getModuleCount();
    const border = 4;
    const modules = count + 2 * border;
    const unit = Math.floor(800 / modules);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = modules * unit;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) ctx.fillRect((col + border) * unit, (row + border) * unit, unit, unit);
      }
    }
    return canvas.toDataURL('image/png');
  }

  // Decode a selected image locally. Do not open, interpret or fetch any decoded URL.
  async function scan(file) {
    if (!(file instanceof Blob) || !file.size) return null;
    const url = URL.createObjectURL(file);
    const image = new Image();
    const canvas = document.createElement('canvas');
    try {
      image.src = url;
      await image.decode();
      const longest = Math.max(image.naturalWidth, image.naturalHeight);
      if (longest < 21) return null;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      // Bound the memory used for screenshots from high-resolution phones.
      const scale = Math.min(1, 1280 / longest);
      const w = canvas.width = Math.round(image.naturalWidth * scale);
      const h = canvas.height = Math.round(image.naturalHeight * scale);
      context.fillStyle = '#fff';
      context.fillRect(0, 0, w, h);
      context.drawImage(image, 0, 0, w, h);
      const code = decode(context.getImageData(0, 0, w, h).data, w, h);
      return code?.data?.trim() ? code.data : null;
    } catch {
      return null;
    } finally {
      image.removeAttribute('src');
      URL.revokeObjectURL(url);
      canvas.width = canvas.height = 0;
    }
  }

  window.photoQR = { generate, scan };
})();

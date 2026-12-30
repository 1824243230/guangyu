// One little-endian TIFF directory and one uncompressed RGGB strip. There is
// deliberately no JPEG or thumbnail a decoder could use in place of the CFA.
export function makeDng(width = 640, height = 480) {
  const strip = 1024;
  const bytes = width * height * 2;
  const data = Buffer.alloc(strip + bytes);
  data.write('II');
  data.writeUInt16LE(42, 2);
  data.writeUInt32LE(8, 4);

  let entry = 10, extra = 512;
  function tag(id, type, values) {
    const unit = {1:1, 2:1, 3:2, 4:4, 5:8, 10:8}[type];
    const length = values.length * unit;
    data.writeUInt16LE(id, entry);
    data.writeUInt16LE(type, entry + 2);
    data.writeUInt32LE(values.length, entry + 4);
    let at = entry + 8;
    if (length > 4) {
      data.writeUInt32LE(extra, at);
      at = extra;
      extra += length + length % 2;
    }
    for (const value of values) {
      if (unit === 8) {
        data.writeInt32LE(value, at);
        data.writeInt32LE(10000, at + 4);
      } else data.writeUIntLE(value, at, unit);
      at += unit;
    }
    entry += 12;
  }
  tag(254, 4, [0]);
  tag(256, 4, [width]);
  tag(257, 4, [height]);
  tag(258, 3, [16]);
  tag(259, 3, [1]);
  tag(262, 3, [32803]); // CFA
  tag(271, 2, Buffer.from('Guangyu\0'));
  tag(272, 2, Buffer.from('Fixture\0'));
  tag(273, 4, [strip]);
  tag(274, 3, [1]);
  tag(277, 3, [1]);
  tag(278, 4, [height]);
  tag(279, 4, [bytes]);
  tag(284, 3, [1]);
  tag(33421, 3, [2, 2]);
  tag(33422, 1, [0, 1, 1, 2]);
  tag(50706, 1, [1, 4, 0, 0]);
  tag(50707, 1, [1, 1, 0, 0]);
  tag(50708, 2, Buffer.from('Guangyu Fixture\0'));
  tag(50714, 3, [64]);
  tag(50717, 4, [16383]);
  tag(50721, 10, [32405, -15371, -4985, -9693, 18760, 415, 556, -2040, 10572]);
  tag(50728, 5, [10000, 10000, 10000]);
  tag(50778, 3, [21]); // D65
  if (entry + 4 > 512 || extra > strip) throw new Error('DNG header overlaps pixel data');
  data.writeUInt16LE((entry - 10) / 12, 8);

  // A red-to-blue horizontal ramp with green increasing down the frame.
  let offset = strip;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const level = (x ^ y) & 1 ? y / height : x & 1 ? x / width : 1 - x / width;
      data.writeUInt16LE(Math.round(128 + 15600 * level), offset);
      offset += 2;
    }
  }
  return data;
}

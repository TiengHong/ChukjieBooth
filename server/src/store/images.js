'use strict';
// 올라온 사진의 형식과 크기를 파일 내용으로 확인한다. 확장자나 브라우저가 알려준 종류는 믿지 않는다.

function inspect(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 32) return null;
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && buf.toString('latin1', 12, 16) === 'IHDR') {
    return { ext: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    const kind = buf.toString('latin1', 12, 16);
    if (kind === 'VP8 ') return { ext: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L' && buf[20] === 0x2f) {
      const [a, b, c, d] = buf.subarray(21, 25);
      return { ext: 'webp', width: 1 + (((b & 0x3f) << 8) | a), height: 1 + (((d & 0x0f) << 10) | (c << 2) | (b >> 6)) };
    }
    if (kind === 'VP8X') return { ext: 'webp', width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    return null;
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    for (let at = 2; at + 9 < buf.length; ) {
      if (buf[at] !== 0xff) return null;
      const m = buf[at + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { ext: 'jpg', width: buf.readUInt16BE(at + 7), height: buf.readUInt16BE(at + 5) };
      at += 2 + buf.readUInt16BE(at + 2);
    }
  }
  return null;
}

// base64로 온 사진을 검사한다. 통과하면 { buf, ext }, 아니면 이유를 던진다.
function accept(base64, { maxBytes, maxWidth, maxHeight }) {
  if (typeof base64 !== 'string' || base64.length > maxBytes * 1.4) throw new Error('사진이 너무 큽니다');
  const buf = Buffer.from(base64, 'base64');
  const info = inspect(buf);
  if (!info) throw new Error('PNG, JPG, WebP 사진만 쓸 수 있습니다');
  if (buf.length > maxBytes) throw new Error('사진이 너무 큽니다');
  if (info.width < 1 || info.height < 1 || info.width > maxWidth || info.height > maxHeight) throw new Error(`사진은 ${maxWidth}×${maxHeight} 이하여야 합니다`);
  return { buf, ext: info.ext };
}

module.exports = { inspect, accept };

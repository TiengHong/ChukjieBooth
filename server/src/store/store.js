'use strict';
// data 폴더: 사진, PIN, 바꾼 스펙, 경기 상태, 기록. 파일은 임시 파일에 쓴 뒤 이름을 바꿔 저장한다.
const fs = require('node:fs');
const path = require('node:path');

class Store {
  constructor(dir) {
    this.dir = dir;
    this.photoDir = path.join(dir, 'photos');
    this.logDir = path.join(dir, 'log');
    for (const d of [dir, this.photoDir, this.logDir]) fs.mkdirSync(d, { recursive: true });
  }

  read(name, fallback) {
    const file = path.join(this.dir, name);
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') fs.renameSync(file, `${file}.broken-${Date.now()}`); // 깨진 파일은 치워 두고 새로 시작한다
      return fallback;
    }
  }

  #replace(file, data) {
    const tmp = `${file}.tmp`;
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, data);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
  }

  write(name, value) {
    this.#replace(path.join(this.dir, name), JSON.stringify(value));
  }

  log(entry, day) {
    fs.appendFile(path.join(this.logDir, `${day}.jsonl`), `${JSON.stringify(entry)}\n`, () => {});
  }

  // 이름은 호출하는 쪽에서 카드 id와 확장자로만 만든다
  savePhoto(base, ext, buf) {
    this.removePhoto(base);
    this.#replace(path.join(this.photoDir, `${base}.${ext}`), buf);
  }

  removePhoto(base) {
    for (const ext of ['webp', 'png', 'jpg']) fs.rmSync(path.join(this.photoDir, `${base}.${ext}`), { force: true });
  }
}

module.exports = { Store };

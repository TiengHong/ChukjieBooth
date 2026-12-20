'use strict';
// 보드 없이 시험하기 위한 가짜 중계기. 실제 펌웨어와 같은 신호로 답한다.
const { Duplex } = require('node:stream');
const P = require('./protocol');

class FakeRelay extends Duplex {
  constructor({ protocol = P.PROTOCOL_VERSION, aliveMs = 1000, silent = false } = {}) {
    super();
    Object.assign(this, { protocol, silent, seq: 0, states: [], framesOk: 0 });
    this.parser = new P.FrameParser();
    this.startedAt = Date.now();
    this.timer = setInterval(() => {
      const p = Buffer.alloc(13);
      p[0] = 1;
      p.writeUInt32LE(Math.floor((Date.now() - this.startedAt) / 1000), 1);
      p.writeUInt32LE(this.framesOk, 5);
      p.writeUInt16LE(this.parser.crcErrors, 9);
      this.reply(P.TYPE.RELAY_ALIVE, p);
    }, aliveMs);
  }

  reply(type, payload) {
    if (!this.silent && !this.destroyed) this.push(P.encodeFrame(type, this.seq++, payload));
  }

  _read() {}

  _write(chunk, _enc, done) {
    for (const frame of this.parser.push(chunk)) {
      this.framesOk++;
      if (frame.type === P.TYPE.HELLO) this.reply(P.TYPE.RELAY_INFO, Buffer.from([this.protocol, 0, 1, 1, 2, 0, 0, 0, 0, 1]));
      if (frame.type === P.TYPE.STATE) this.states.push(frame.payload);
    }
    done();
  }

  _destroy(err, done) {
    clearInterval(this.timer);
    done(err);
  }
}

const fakeTransport = (options) => ({
  opened: [],
  list: async () => [{ path: 'FAKE', vendorId: '303a' }],
  async open() {
    const relay = new FakeRelay(options);
    this.opened.push(relay);
    return relay;
  },
});

module.exports = { FakeRelay, fakeTransport };

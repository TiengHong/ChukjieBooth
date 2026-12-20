'use strict';
// 가짜 손목 장치 14개(12 + 예비 2)가 붙은 가짜 중계기. 보드 없이 서버 전체를 시험한다.
// 실제 중계기와 같은 신호 묶음을 주고받으므로 RelayLink 와 protocol 코드를 그대로 지난다.
const P = require('./protocol');
const { FakeRelay } = require('./fake-relay');
const { WRIST, VIBE } = require('./wrist-hub');

const DEVICE_BYTES = 9; // protocol.js 의 장치 1개 길이

class FakeWristRelay extends FakeRelay {
  constructor({ count = 14, statusMs = 2000, ...options } = {}) {
    super(options);
    this.wrists = new Map();
    for (let id = 1; id <= count; id++) {
      this.wrists.set(id, { id, on: true, frozen: false, battery: 62 + ((id * 37) % 36), shown: null, seq: null, vibe: null, vibeAt: 0, presses: 0 });
    }
    this.statusTimer = setInterval(() => {
      for (const w of this.wrists.values()) {
        w.battery = Math.max(1, w.battery - 0.01);
        this.#report(w);
      }
    }, statusMs);
  }

  #send(w, type, data) {
    if (!w.on) return;
    const mac = [0x02, 0, 0, 0, 0, w.id];
    const rssi = -(48 + ((w.id * 7 + Math.floor(Date.now() / 4000)) % 20));
    this.reply(P.TYPE.WRIST, Buffer.from([...mac, rssi & 0xff, type, ...data]));
  }

  #report(w) {
    if (!w.shown) return;
    const s = w.shown;
    this.#send(w, WRIST.STATUS, [w.id, Math.round(w.battery), s.screen, s.card, s.hp & 255, s.hp >> 8, s.tile]);
  }

  #onState(p) {
    for (let i = 0; i < p[2]; i++) {
      const at = 3 + i * DEVICE_BYTES;
      const w = this.wrists.get(p[at]);
      if (!w || !w.on) continue;
      const [pattern, seq] = [p[at + 8] & 15, p[at + 8] >> 4];
      if (w.seq !== null && seq !== w.seq && pattern) {
        if (pattern === VIBE.REDRAW) w.frozen = false;
        else Object.assign(w, { vibe: pattern, vibeAt: Date.now() });
      }
      w.seq = seq;
      if (w.frozen) continue;
      const next = { card: p[at + 1], screen: p[at + 2], hp: p.readUInt16LE(at + 3), tile: p[at + 7] };
      const changed = !w.shown || w.shown.screen !== next.screen || w.shown.card !== next.card || w.shown.tile !== next.tile;
      w.shown = next;
      if (changed) this.#report(w); // 화면이 바뀌면 바로 알린다
    }
  }

  _write(chunk, enc, done) {
    super._write(chunk, enc, () => {
      for (const payload of this.states.splice(0)) this.#onState(payload);
      done();
    });
  }

  _destroy(err, done) {
    clearInterval(this.statusTimer);
    super._destroy(err, done);
  }

  // 시험용 조작: 버튼 누르기, 전원, 화면 멈춤(고장 흉내)
  control(id, action) {
    const w = this.wrists.get(id);
    if (!w) throw new Error('없는 가짜 장치입니다');
    if (action === 'press') this.#send(w, WRIST.BUTTON, [w.id, ++w.presses & 255]);
    else if (action === 'power') Object.assign(w, { on: !w.on, seq: null });
    else if (action === 'freeze') w.frozen = !w.frozen;
    else throw new Error('없는 조작입니다');
  }
}

function fakeWristTransport(options) {
  return {
    relay: null,
    list: async () => [{ path: '가짜 장치', vendorId: '303a' }],
    async open() {
      this.relay = new FakeWristRelay(options);
      return this.relay;
    },
    control(id, action) {
      if (!this.relay) throw new Error('가짜 장치가 아직 준비되지 않았습니다');
      this.relay.control(id, action);
    },
    // 장치 관리 화면에 보여줄 가짜 장치의 속사정
    peek(id) {
      const w = this.relay?.wrists.get(id);
      return w ? { fake: true, off: !w.on, frozen: w.frozen, vibe: Date.now() - w.vibeAt < 3000 ? w.vibe : 0 } : { fake: true };
    },
  };
}

module.exports = { FakeWristRelay, fakeWristTransport };

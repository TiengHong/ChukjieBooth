'use strict';
// 손목 장치(ID 1~deviceCount)를 맡는다: 경기 상태를 장치 화면과 진동으로 바꿔 0.1초마다 보내고,
// 장치가 보낸 버튼과 배터리 신호를 받는다. 중계기와의 연결은 RelayLink가 맡는다.
//
// 손목 -> 서버 신호. 펌웨어(firmware/wrist-esp32, firmware/wrist-esp8266 의 wrist.h)와 값이 같아야 한다.
//   STATUS 0x10: [장치 ID, 배터리 %(255는 모름), 화면, 카드 번호, HP 2바이트(리틀엔디언), 칸, 칩, 펌웨어 버전]
//                2초마다, 화면이 바뀌면 바로. 칩과 버전은 없어도 된다
//   BUTTON 0x11: [장치 ID, 누른 순번, 부팅 때 정한 값]  도착 버튼. 장치는 같은 누름을 여러 번 보내고, 서버는 한 번만 처리한다
// 진동 번호(서버 -> 손목, protocol.js 의 vibePattern 4비트)도 펌웨어의 VIBE_ 값과 같아야 한다.
const { SCREEN } = require('./protocol');

const WRIST = Object.freeze({ STATUS: 0x10, BUTTON: 0x11 });
const VIBE = Object.freeze({ NONE: 0, DEPLOY: 1, HIT: 2, DANGER: 3, DEAD: 4, STOP: 5, FIND: 6, REDRAW: 7 });
// 장치가 스스로 띄우는 화면. 서버는 보내지 않고, 장치가 STATUS로 알려 올 때만 본다
const LOCAL_SCREEN = Object.freeze({ SETUP: 7, UNLISTED: 8 });
const CHIP = Object.freeze({ 1: 'ESP32', 2: 'ESP8266' });
const BATTERY_UNKNOWN = 255;
const DUP_WINDOW_MS = 5000; // 이 시간 안에 같은 ID가 다른 기기에서 들리면 'ID 겹침'
const DIFF_AFTER_MS = 3000; // 장치 화면이 이만큼 계속 다르면 '화면 다름'
const LOW_BATTERY = 20;

// 칸 이름 'C2' <-> 1바이트 번호(1~24, 0은 없음)
const tileNo = (tile) => (tile ? (Number(tile[1]) - 1) * 4 + 'ABCD'.indexOf(tile[0]) + 1 : 0);
const bars = (rssi) => (rssi >= -55 ? 4 : rssi >= -65 ? 3 : rssi >= -75 ? 2 : rssi >= -85 ? 1 : 0);

class WristHub {
  constructor({ link, engine, cards, settings, mode, fake = null, now = () => performance.now(), onButton = () => {} }) {
    Object.assign(this, { link, engine, cards, settings, mode, fake, now, onButton });
    // 장치 ID -> 보내는 쪽 상태(진동 순번 등)
    this.out = new Map(Array.from({ length: settings.deviceCount }, (_, i) => [i + 1, { seq: 0, vibe: VIBE.NONE, buzzAt: -1e9, diffAt: null }]));
    this.devs = new Map(); // 장치 ID -> 마지막으로 들은 내용
    this.sent = new Map(); // 장치 ID -> 마지막으로 보낸 내용
    link.on('wrist', (m) => this.#onWrist(m));
  }

  get ids() {
    return [...this.out.keys()];
  }

  #onWrist({ mac, rssi, type, data }) {
    const dev = data[0];
    if (!dev) return;
    const d = this.devs.get(dev) ?? { button: null, dupAt: -1e9 };
    this.devs.set(dev, d);
    // 두 기기에 같은 ID를 넣으면 주소가 번갈아 들린다
    if (d.mac && d.mac !== mac && this.now() - d.seen < DUP_WINDOW_MS) d.dupAt = this.now();
    Object.assign(d, { mac, rssi, seen: this.now() });
    if (type === WRIST.STATUS && data.length >= 7) {
      Object.assign(d, { battery: data[1] === BATTERY_UNKNOWN ? null : Math.min(100, data[1]), shown: { screen: data[2], card: data[3], hp: data.readUInt16LE(4), tile: data[6] } });
      if (data.length >= 9) Object.assign(d, { chip: CHIP[data[7]] ?? null, fw: data[8] });
    } else if (type === WRIST.BUTTON && data.length >= 2) {
      const press = data.length >= 3 ? data[1] | (data[2] << 8) : data[1];
      if (d.button === press) return; // 같은 누름을 다시 보낸 것
      d.button = press;
      if (this.out.has(dev)) this.onButton(dev);
    }
  }

  connected(dev) {
    const d = this.devs.get(dev);
    return !!d && this.now() - d.seen < this.settings.deviceLostSec * 1000;
  }

  // 새 캐릭터를 맡길 수 있는 장치인가: 신호가 잡히고, ID가 겹치지 않고, ID를 고르는 중이 아니다
  usable(dev) {
    const d = this.devs.get(dev);
    return this.connected(dev) && this.now() - d.dupAt >= DUP_WINDOW_MS + 1000 && d.shown?.screen !== LOCAL_SCREEN.SETUP;
  }

  buzz(dev, pattern) {
    const s = this.out.get(dev);
    if (!s) return;
    if (pattern === VIBE.HIT || pattern === VIBE.DANGER) {
      if (this.now() - s.buzzAt < this.settings.hitBuzzGapSec * 1000) return; // 여러 명에게 맞아도 0.5초에 한 번
      s.buzzAt = this.now();
    }
    s.vibe = pattern;
    s.seq = (s.seq + 1) & 15;
  }

  // 경기 규칙이 알리는 일
  onEvent(ev) {
    if (ev.type === 'deploy') this.buzz(ev.dev, VIBE.DEPLOY);
    else if (ev.type === 'dead') this.buzz(ev.dev, VIBE.DEAD);
    else if (ev.type === 'stop') for (const dev of this.ids) this.buzz(dev, VIBE.STOP);
    else if (ev.type === 'hit') {
      const p = this.engine.state.perf[ev.dev];
      const u = this.engine.state.units.find((x) => x.uid === p.uid);
      if (u && u.hp > 0) this.buzz(ev.dev, u.hp / u.max < this.settings.dangerRatio ? VIBE.DANGER : VIBE.HIT);
    }
  }

  #entry(dev, s) {
    const st = this.engine.state;
    const p = st.perf[dev];
    const e = { id: dev, cardId: 0, screen: SCREEN.IDLE, hp: 0, hpPercent: 0, hitCount: 0, tile: 0, vibePattern: s.vibe, vibeSeq: s.seq };
    const u = (p.st === 'moving' || p.st === 'fight') && st.units.find((x) => x.uid === p.uid);
    if (u) {
      const hp = Math.max(0, Math.ceil(u.hp));
      Object.assign(e, { cardId: this.cards.get(u.card).no, tile: tileNo(u.tile) });
      if (p.st === 'moving') e.screen = SCREEN.DEPLOY;
      else Object.assign(e, { screen: hp / u.max < this.settings.dangerRatio ? SCREEN.DANGER : SCREEN.FIGHT, hp, hpPercent: Math.round((hp / u.max) * 100), hitCount: u.hits & 255 });
    } else if (p.st === 'dead') e.screen = SCREEN.DEAD;
    if (st.paused) e.screen = SCREEN.PAUSED;
    return e;
  }

  // 0.1초마다: 모든 장치의 상태를 한 묶음으로 보낸다
  tick() {
    const devices = [];
    for (const [dev, s] of this.out) {
      const e = this.#entry(dev, s);
      devices.push(e);
      this.sent.set(dev, e);
      const shown = this.devs.get(dev)?.shown;
      const same = shown && shown.screen === e.screen && shown.card === e.cardId && shown.tile === e.tile;
      s.diffAt = same || !this.connected(dev) ? null : (s.diffAt ?? this.now());
    }
    this.link.sendState({ remainSec: Math.ceil(this.engine.state.timeLeft), devices });
  }

  status(dev) {
    const s = this.out.get(dev);
    const d = this.devs.get(dev);
    if (!this.connected(dev)) return 'lost';
    if (this.now() - d.dupAt < DUP_WINDOW_MS + 1000) return 'dup';
    if (s.diffAt !== null && this.now() - s.diffAt > DIFF_AFTER_MS) return 'diff';
    return d.battery != null && d.battery < LOW_BATTERY ? 'low' : 'ok';
  }

  #heard(dev) {
    const d = this.devs.get(dev);
    if (!d) return { battery: null, bars: 0, ago: null, shown: null };
    return { battery: d.battery ?? null, bars: bars(d.rssi), ago: Math.floor((this.now() - d.seen) / 1000), shown: d.shown ?? null, mac: d.mac, chip: d.chip ?? null, fw: d.fw ?? null };
  }

  // 장치 관리 화면에 보낼 내용
  view() {
    const relay = { mode: this.mode, connected: this.link.connected, path: this.link.info?.path ?? null };
    const list = [...this.out].map(([dev, s]) => {
      const e = this.sent.get(dev) ?? this.#entry(dev, s);
      return { dev, st: this.engine.state.perf[dev].st, status: this.status(dev), sent: { screen: e.screen, card: e.cardId, hp: e.hp, pct: e.hpPercent, tile: e.tile }, ...this.#heard(dev), ...(this.fake?.peek(dev) ?? {}) };
    });
    return { relay, list };
  }

  // ───── 관리자 명령 ─────

  #known(dev) {
    if (!this.out.has(dev)) throw new Error('없는 장치입니다');
  }

  find(dev) {
    this.#known(dev);
    this.buzz(dev, VIBE.FIND);
  }

  resend(dev) {
    this.#known(dev);
    this.buzz(dev, VIBE.REDRAW);
  }
}

module.exports = { WristHub, WRIST, VIBE, LOCAL_SCREEN, BATTERY_UNKNOWN, tileNo };

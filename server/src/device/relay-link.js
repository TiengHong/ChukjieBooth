'use strict';
// 중계 ESP32를 찾아 연결하고, 빠지면 다시 찾는다. 경기 규칙은 여기서 다루지 않는다.
//
// 이벤트: connected(info) / disconnected(reason) / alive(status) / wrist(message) / log(text)

const { EventEmitter } = require('node:events');
const P = require('./protocol');

// CP210x, CH34x/CH910x, Espressif 내장 USB, FTDI. 블루투스 포트를 건드리지 않으려고 거른다.
const USB_VENDORS = new Set(['10c4', '1a86', '303a', '0403']);

class RelayLink extends EventEmitter {
  constructor({ transport, path = null, helloEveryMs = 500, helloTimeoutMs = 4000, aliveTimeoutMs = 3500, retryMs = 1500 }) {
    super();
    Object.assign(this, { transport, path, helloEveryMs, helloTimeoutMs, aliveTimeoutMs, retryMs });
    this.port = null;
    this.info = null;
    this.seq = 0;
    this.running = false;
    this.skippedStates = 0;
  }

  get connected() {
    return this.info !== null;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.loop = this.#run();
  }

  async stop() {
    this.running = false;
    this.wake?.();
    this.endSession?.('서버 종료');
    await this.loop;
  }

  // 보냈으면 true. 앞 신호가 아직 밀려 있으면 낡은 상태를 쌓지 않고 이번 것을 버린다.
  sendState(state) {
    if (!this.connected) return false;
    if (this.port.writableLength > 512) {
      this.skippedStates++;
      return false;
    }
    this.#write(P.TYPE.STATE, P.encodeState(state));
    return true;
  }

  #write(type, payload) {
    this.port.write(P.encodeFrame(type, this.seq++, payload));
  }

  async #run() {
    let lastNote = '';
    const note = (text) => {
      if (text !== lastNote) this.emit('log', (lastNote = text));
    };
    while (this.running) {
      let paths = [];
      try {
        paths = this.path ? [this.path] : (await this.transport.list()).filter((p) => USB_VENDORS.has((p.vendorId ?? '').toLowerCase())).map((p) => p.path);
      } catch (err) {
        note(`포트 목록을 읽지 못했습니다: ${err.message}`);
      }
      if (!paths.length) note('중계 ESP32를 찾는 중입니다. USB 연결을 확인하세요.');
      for (const path of paths) {
        if (!this.running) break;
        const result = await this.#session(path);
        if (result.wasConnected) lastNote = '';
        else note(`${path}: ${result.reason}`);
        if (result.wasConnected) break;
      }
      if (this.running) await new Promise((done) => {
        const timer = setTimeout(done, this.retryMs);
        this.wake = () => { clearTimeout(timer); done(); };
      });
    }
  }

  // 포트 하나를 열어 끊길 때까지 맡는다.
  async #session(path) {
    let port;
    try {
      port = await this.transport.open(path);
    } catch (err) {
      return { wasConnected: false, reason: `열 수 없습니다 (${err.message})` };
    }
    this.port = port;
    const parser = new P.FrameParser();
    return new Promise((resolve) => {
      let ended = false;
      let aliveTimer;
      const end = (reason) => {
        if (ended) return;
        ended = true;
        clearInterval(helloTimer);
        clearTimeout(aliveTimer);
        const wasConnected = this.connected;
        this.info = null;
        this.port = null;
        this.endSession = null;
        port.destroy();
        if (wasConnected) this.emit('disconnected', reason);
        resolve({ wasConnected, reason });
      };
      this.endSession = end;
      const watch = (ms, reason) => {
        clearTimeout(aliveTimer);
        aliveTimer = setTimeout(() => end(reason), ms);
      };
      // USB 칩에 따라 포트를 여는 순간 ESP32가 재부팅되므로 응답이 올 때까지 계속 묻는다.
      const hello = () => this.#write(P.TYPE.HELLO);
      const helloTimer = setInterval(hello, this.helloEveryMs);
      watch(this.helloTimeoutMs, '중계기 펌웨어의 응답이 없습니다');
      port.on('error', (err) => end(err.message));
      port.on('close', () => end('USB가 빠졌습니다'));
      port.on('data', (chunk) => {
        for (const frame of parser.push(chunk)) {
          if (ended) return;
          if (frame.type === P.TYPE.RELAY_INFO) {
            const info = P.decodeRelayInfo(frame.payload);
            if (!info) continue;
            if (info.protocol !== P.PROTOCOL_VERSION) return end(`신호 버전이 다릅니다 (중계기 ${info.protocol}, 서버 ${P.PROTOCOL_VERSION})`);
            clearInterval(helloTimer);
            watch(this.aliveTimeoutMs, '중계기가 응답을 멈췄습니다');
            if (!this.connected) {
              this.info = { ...info, path };
              this.emit('connected', this.info);
            }
          } else if (!this.connected) {
            continue;
          } else if (frame.type === P.TYPE.RELAY_ALIVE) {
            const status = P.decodeRelayAlive(frame.payload);
            if (!status) continue;
            watch(this.aliveTimeoutMs, '중계기가 응답을 멈췄습니다');
            this.emit('alive', { ...status, serverCrcErrors: parser.crcErrors });
          } else if (frame.type === P.TYPE.WRIST) {
            const message = P.decodeWrist(frame.payload);
            if (message) this.emit('wrist', message);
          }
        }
      });
      hello();
    });
  }
}

module.exports = { RelayLink };

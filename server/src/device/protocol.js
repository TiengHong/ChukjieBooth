'use strict';
// 파이 <-> 중계 ESP32 신호 형식. firmware/relay/protocol.h 와 값이 같아야 한다.
//
// [AA 55] [종류 1] [길이 1] [순번 1] [내용 0~240] [CRC16 2, 리틀엔디언]
// CRC는 종류부터 내용 끝까지 계산한다 (CRC-16/CCITT-FALSE).

const PROTOCOL_VERSION = 1;
const MAX_PAYLOAD = 240; // 틀 7바이트를 더해도 ESP-NOW 한도 250바이트 안
const DEVICE_BYTES = 9;
const MAX_DEVICES = 14;

const TYPE = Object.freeze({
  STATE: 0x01, // 서버 -> 손목: 전체 상태 (0.1초마다)
  HELLO: 0x02, // 서버 -> 중계기: 누구인지 묻기
  RELAY_INFO: 0x81, // 중계기 -> 서버: HELLO 응답, 부팅 직후
  RELAY_ALIVE: 0x82, // 중계기 -> 서버: 1초마다
  WRIST: 0x83, // 중계기 -> 서버: 손목 장치가 보낸 신호 전달
});

const SCREEN = Object.freeze({ OFF: 0, IDLE: 1, DEPLOY: 2, FIGHT: 3, DANGER: 4, DEAD: 5, PAUSED: 6 });

function crc16(buf) {
  let crc = 0xffff;
  for (const byte of buf) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

function encodeFrame(type, seq, payload = Buffer.alloc(0)) {
  if (payload.length > MAX_PAYLOAD) throw new RangeError(`내용이 너무 깁니다: ${payload.length}`);
  const out = Buffer.alloc(payload.length + 7);
  out.set([0xaa, 0x55, type, payload.length, seq & 0xff]);
  payload.copy(out, 5);
  out.writeUInt16LE(crc16(out.subarray(2, 5 + payload.length)), 5 + payload.length);
  return out;
}

// 바이트가 어떻게 잘려 들어와도 온전한 묶음만 골라낸다. ESP32 부팅 글자는 건너뛴다.
class FrameParser {
  constructor() {
    this.buf = Buffer.alloc(0);
    this.crcErrors = 0;
  }

  push(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    const frames = [];
    for (;;) {
      const start = this.buf.indexOf(0xaa);
      if (start < 0) {
        this.buf = Buffer.alloc(0);
        break;
      }
      if (start > 0) this.buf = this.buf.subarray(start);
      if (this.buf.length < 2) break;
      if (this.buf[1] !== 0x55) {
        this.buf = this.buf.subarray(1);
        continue;
      }
      if (this.buf.length < 5) break;
      const len = this.buf[3];
      if (len > MAX_PAYLOAD) {
        this.buf = this.buf.subarray(1);
        continue;
      }
      if (this.buf.length < len + 7) break;
      if (crc16(this.buf.subarray(2, 5 + len)) !== this.buf.readUInt16LE(5 + len)) {
        this.crcErrors++;
        this.buf = this.buf.subarray(1);
        continue;
      }
      frames.push({ type: this.buf[2], seq: this.buf[4], payload: Buffer.from(this.buf.subarray(5, 5 + len)) });
      this.buf = this.buf.subarray(len + 7);
    }
    return frames;
  }
}

// devices: [{ id, cardId, screen, hp, hpPercent, hitCount, tile, vibePattern, vibeSeq }]
// 진동은 윗자리 4비트가 순번, 아랫자리 4비트가 패턴. 손목은 순번이 바뀔 때만 울린다.
function encodeState({ remainSec = 0, devices = [] }) {
  if (devices.length > MAX_DEVICES) throw new RangeError(`장치가 너무 많습니다: ${devices.length}`);
  const out = Buffer.alloc(3 + devices.length * DEVICE_BYTES);
  out.writeUInt16LE(remainSec, 0);
  out[2] = devices.length;
  devices.forEach((d, i) => {
    const at = 3 + i * DEVICE_BYTES;
    out[at] = d.id;
    out[at + 1] = d.cardId ?? 0;
    out[at + 2] = d.screen ?? SCREEN.OFF;
    out.writeUInt16LE(d.hp ?? 0, at + 3);
    out[at + 5] = d.hpPercent ?? 0;
    out[at + 6] = (d.hitCount ?? 0) & 0xff;
    out[at + 7] = d.tile ?? 0;
    out[at + 8] = (((d.vibeSeq ?? 0) & 0x0f) << 4) | ((d.vibePattern ?? 0) & 0x0f);
  });
  return out;
}

const macText = (buf) => [...buf].map((b) => b.toString(16).padStart(2, '0')).join(':');

function decodeRelayInfo(p) {
  if (p.length < 10) return null;
  return { protocol: p[0], firmware: `${p[1]}.${p[2]}`, channel: p[3], mac: macText(p.subarray(4, 10)) };
}

function decodeRelayAlive(p) {
  if (p.length < 13) return null;
  return {
    channel: p[0],
    uptimeSec: p.readUInt32LE(1),
    framesOk: p.readUInt32LE(5),
    crcErrors: p.readUInt16LE(9),
    sendFails: p.readUInt16LE(11),
  };
}

function decodeWrist(p) {
  if (p.length < 8) return null;
  return { mac: macText(p.subarray(0, 6)), rssi: p.readInt8(6), type: p[7], data: p.subarray(8) };
}

module.exports = {
  PROTOCOL_VERSION, MAX_PAYLOAD, MAX_DEVICES, TYPE, SCREEN,
  crc16, encodeFrame, FrameParser, encodeState, decodeRelayInfo, decodeRelayAlive, decodeWrist,
};

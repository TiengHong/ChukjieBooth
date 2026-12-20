// 파이 <-> 중계 ESP32 신호 형식. server/src/device/protocol.js 와 값이 같아야 한다.
// [AA 55] [종류 1] [길이 1] [순번 1] [내용 0~240] [CRC16 2, 리틀엔디언]
#pragma once
#include <Arduino.h>

constexpr uint8_t PROTOCOL_VERSION = 1;
constexpr uint8_t MAX_PAYLOAD = 240;
constexpr size_t FRAME_EXTRA = 7;

constexpr uint8_t T_STATE = 0x01;
constexpr uint8_t T_HELLO = 0x02;
constexpr uint8_t T_RELAY_INFO = 0x81;
constexpr uint8_t T_RELAY_ALIVE = 0x82;
constexpr uint8_t T_WRIST = 0x83;

inline uint16_t crc16(const uint8_t *data, size_t len) {
  uint16_t crc = 0xFFFF;
  while (len--) {
    crc ^= uint16_t(*data++) << 8;
    for (int i = 0; i < 8; i++) crc = (crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return crc;
}

// out은 len + FRAME_EXTRA 바이트 이상이어야 한다. 전체 길이를 돌려준다.
inline size_t buildFrame(uint8_t *out, uint8_t type, uint8_t seq, const uint8_t *payload, uint8_t len) {
  out[0] = 0xAA;
  out[1] = 0x55;
  out[2] = type;
  out[3] = len;
  out[4] = seq;
  if (len) memcpy(out + 5, payload, len);
  const uint16_t crc = crc16(out + 2, len + 3);
  out[5 + len] = crc & 0xFF;
  out[6 + len] = crc >> 8;
  return len + FRAME_EXTRA;
}

// 길이가 정해진 한 덩어리(ESP-NOW 수신)가 올바른 묶음인지 확인한다.
inline bool validFrame(const uint8_t *f, size_t size) {
  if (size < FRAME_EXTRA || f[0] != 0xAA || f[1] != 0x55 || size != f[3] + FRAME_EXTRA) return false;
  return crc16(f + 2, f[3] + 3) == (f[size - 2] | (uint16_t(f[size - 1]) << 8));
}

// USB로 이어져 들어오는 바이트에서 묶음을 골라낸다.
class FrameReader {
 public:
  uint8_t frame[MAX_PAYLOAD + FRAME_EXTRA];
  size_t size = 0;  // 완성된 묶음 길이
  uint16_t crcErrors = 0;

  // 묶음이 완성되면 true. 다음 feed 전에 frame을 써야 한다.
  bool feed(uint8_t b) {
    frame[used++] = b;
    if (used == 1 && b != 0xAA) used = 0;
    else if (used == 2 && b != 0x55) used = (b == 0xAA) ? 1 : 0;
    else if (used == 4 && b > MAX_PAYLOAD) used = 0;
    if (used < FRAME_EXTRA || used < size_t(frame[3]) + FRAME_EXTRA) return false;
    size = used;
    used = 0;
    if (validFrame(frame, size)) return true;
    crcErrors++;
    return false;
  }

  void reset() { used = 0; }

 private:
  size_t used = 0;
};

// 손목 장치의 동작: 서버 신호 읽기, 화면 고르기, 진동, 도착 버튼, ID 정하기, 채널 찾기.
// wrist-esp32 와 wrist-esp8266 폴더의 이 파일은 내용이 같아야 한다.
// 칩마다 다른 일(무선, 핀, OLED, 저장)은 .ino 가 아래 hal 함수로 맡는다.
//
// 서버 -> 손목 (중계기가 그대로 방송한다. server/src/device/protocol.js 의 encodeState)
//   내용: [남은 시간 2] [장치 수 1] 그리고 장치마다 9바이트
//   장치 9바이트: [ID] [카드 번호] [화면] [HP 2] [HP %] [맞은 횟수] [칸] [진동: 윗 4비트 순번, 아랫 4비트 패턴]
// 손목 -> 서버 (server/src/device/wrist-hub.js 와 같아야 한다)
//   W_STATUS: [ID] [배터리 %, 255는 모름] [화면] [카드 번호] [HP 2] [칸] [칩 1=ESP32 2=ESP8266] [펌웨어 버전]
//   W_BUTTON: [ID] [누른 순번] [부팅 때 정한 값]   같은 누름은 받을 때까지 여러 번 보낸다
#pragma once
#include <Arduino.h>

#include "protocol.h"
#include "screen.h"

constexpr uint8_t FW_VERSION = 1;
constexpr uint8_t W_STATUS = 0x10;
constexpr uint8_t W_BUTTON = 0x11;
constexpr uint8_t DEVICE_BYTES = 9;
constexpr uint8_t MAX_ID = 14;  // 서버 settings.json 의 deviceCount 보다 작으면 안 된다
constexpr uint8_t LAST_CHANNEL = 13;
constexpr uint8_t WRIST_ON_ESP32 = 1;
constexpr uint8_t WRIST_ON_ESP8266 = 2;

// 진동 번호. 1~7은 서버가 보내는 값이다 (wrist-hub.js 의 VIBE).
enum : uint8_t {
  VIBE_NONE = 0,
  VIBE_DEPLOY = 1,
  VIBE_HIT = 2,
  VIBE_DANGER = 3,
  VIBE_DEAD = 4,
  VIBE_STOP = 5,
  VIBE_FIND = 6,
  VIBE_REDRAW = 7,  // 진동 없이 화면을 다시 켠다
  VIBE_TICK = 8,    // 버튼을 눌렀다는 짧은 떨림 (장치 스스로)
  VIBE_SAVED = 9,   // ID 저장됨 (장치 스스로)
};

constexpr uint32_t LINK_SHOW_MS = 2000;          // 이만큼 신호가 없으면 "신호 없음"
constexpr uint32_t LINK_HUNT_MS = 3000;          // 이만큼 없으면 다른 채널을 찾아본다
constexpr uint32_t HOP_MS = 450;                 // 찾을 때 채널 하나에 머무는 시간 (신호는 0.1초마다 온다)
constexpr uint32_t STATUS_MS = 2000;             // 배터리와 화면을 알리는 간격
constexpr uint32_t BUTTON_REPEAT_MS = 150;       // 도착 버튼 신호를 되풀이하는 간격
constexpr uint32_t BUTTON_REPEAT_FOR_MS = 3000;  // 되풀이하는 최대 시간
constexpr uint32_t DEBOUNCE_MS = 30;
constexpr uint32_t SETUP_ENTER_MS = 5000;   // 대기 화면에서 이만큼 누르면 ID 정하기
constexpr uint32_t SETUP_SAVE_MS = 1200;    // ID 정하기에서 이만큼 누르면 저장
constexpr uint32_t SETUP_CANCEL_MS = 15000; // 손대지 않으면 그만둔다

// ───── .ino 가 만들어 주는 함수 ─────
void halSend(const uint8_t *frame, size_t size);  // ESP-NOW로 한 묶음 보내기
void halChannel(uint8_t channel);                 // 무선 채널 바꾸기
void halMotor(bool on);
void halDraw(const uint8_t *bits);  // Canvas::bits 를 OLED로 보내기
void halResetDisplay();             // OLED를 처음부터 다시 켜기
void halSaveId(uint8_t id);

// ───── 서버 신호 읽기 ─────

struct RxState {
  bool mine;  // 묶음 안에 내 ID가 있었다
  uint8_t card;
  uint8_t screen;
  uint8_t hpPercent;
  uint8_t tile;
  uint8_t vibe;
  uint8_t vibeSeq;
  uint16_t hp;
  uint16_t remainSec;
};

// ESP-NOW로 받은 한 덩어리가 올바른 상태 묶음이면 true. 다른 손목 장치가 보낸 신호는 false.
inline bool readState(const uint8_t *frame, size_t size, uint8_t myId, RxState &out) {
  if (!validFrame(frame, size) || frame[2] != T_STATE || frame[3] < 3) return false;
  const uint8_t *p = frame + 5;
  const uint8_t count = p[2];
  if (3 + size_t(count) * DEVICE_BYTES > frame[3]) return false;
  out = RxState();
  out.remainSec = uint16_t(p[0] | (uint16_t(p[1]) << 8));
  if (myId == 0) return true;
  for (uint8_t i = 0; i < count; i++) {
    const uint8_t *d = p + 3 + size_t(i) * DEVICE_BYTES;
    if (d[0] != myId) continue;
    out.mine = true;
    out.card = d[1];
    out.screen = d[2];
    out.hp = uint16_t(d[3] | (uint16_t(d[4]) << 8));
    out.hpPercent = d[5];
    out.tile = d[7];
    out.vibe = d[8] & 0x0F;
    out.vibeSeq = d[8] >> 4;
    break;
  }
  return true;
}

// ───── 배터리 ─────

// 리튬폴리머 한 셀의 전압(mV)을 남은 양(%)으로 어림한다
inline uint8_t batteryPercent(uint16_t mv) {
  static const uint16_t MV[9] = {3300, 3500, 3600, 3700, 3800, 3900, 4000, 4100, 4200};
  static const uint8_t PCT[9] = {0, 5, 15, 30, 50, 65, 80, 92, 100};
  if (mv < 2500) return BATTERY_UNKNOWN;  // 측정 선을 연결하지 않았다
  if (mv <= MV[0]) return 0;
  for (uint8_t i = 1; i < 9; i++) {
    if (mv <= MV[i]) return uint8_t(PCT[i - 1] + uint16_t(mv - MV[i - 1]) * uint16_t(PCT[i] - PCT[i - 1]) / uint16_t(MV[i] - MV[i - 1]));
  }
  return 100;
}

// ───── 진동 ─────

struct Pattern {
  const uint16_t *steps;  // 켬, 끔, 켬 ... 순서의 길이(ms)
  uint8_t count;
  uint8_t priority;  // 울리는 중에는 이 값이 같거나 큰 것만 끼어든다
};

// 기획서의 진동 패턴: 출격은 길게 두 번, 맞음은 짧게 한 번, 위험은 짧게 세 번, 사망은 2초, 정지는 네 번
static const uint16_t STEPS_DEPLOY[] = {800, 300, 800};
static const uint16_t STEPS_HIT[] = {150};
static const uint16_t STEPS_DANGER[] = {150, 150, 150, 150, 150};
static const uint16_t STEPS_DEAD[] = {2000};
static const uint16_t STEPS_STOP[] = {500, 300, 500, 300, 500, 300, 500};
static const uint16_t STEPS_FIND[] = {150, 150, 150, 150, 150, 150, 150, 150, 150, 150, 150, 150, 150, 150, 150, 150, 150, 150, 150};
static const uint16_t STEPS_TICK[] = {60};
static const uint16_t STEPS_SAVED[] = {80, 80, 80};

inline const Pattern *patternOf(uint8_t vibe) {
  static const Pattern TABLE[10] = {
      {nullptr, 0, 0},   // 없음
      {STEPS_DEPLOY, 3, 3},  // 출격
      {STEPS_HIT, 1, 1},     // 맞음
      {STEPS_DANGER, 5, 2},  // HP 25% 아래에서 맞음
      {STEPS_DEAD, 1, 5},    // 사망: 다른 진동을 모두 끊는다
      {STEPS_STOP, 7, 4},    // 경기 종료, 정지
      {STEPS_FIND, 19, 3},   // 찾기
      {nullptr, 0, 0},   // 화면 다시 켜기 (진동 없음)
      {STEPS_TICK, 1, 0},
      {STEPS_SAVED, 3, 3},
  };
  if (vibe >= 10 || !TABLE[vibe].steps) return nullptr;
  return &TABLE[vibe];
}

class Buzzer {
 public:
  void play(uint8_t vibe, uint32_t now) {
    const Pattern *next = patternOf(vibe);
    if (!next || (current && next->priority < current->priority)) return;
    current = next;
    kind = vibe;
    step = 0;
    stepAt = now;
  }

  // 지금 모터가 켜져 있어야 하면 true
  bool update(uint32_t now) {
    while (current && now - stepAt >= current->steps[step]) {
      stepAt += current->steps[step];
      if (++step >= current->count) current = nullptr;
    }
    return current && (step % 2 == 0);
  }

  bool playing(uint8_t vibe) const { return current && kind == vibe; }

 private:
  const Pattern *current = nullptr;
  uint8_t kind = VIBE_NONE;
  uint8_t step = 0;
  uint32_t stepAt = 0;
};

// ───── 장치 한 대 ─────

class Wrist {
 public:
  volatile uint8_t id = 0;  // 0이면 아직 정하지 않았다. 무선 수신 쪽에서도 읽는다
  uint8_t battery = BATTERY_UNKNOWN;
  uint8_t channel = 1;

  // seed: 켤 때마다 달라지는 값. 껐다 켠 뒤의 버튼 신호를 서버가 예전 것과 구분하게 한다.
  void begin(uint8_t savedId, uint8_t chipKind, uint8_t firstChannel, uint32_t seed, uint32_t now) {
    id = (savedId >= 1 && savedId <= MAX_ID) ? savedId : 0;
    chip = chipKind;
    channel = home = scan = firstChannel;
    presses = uint8_t(seed);
    bootMark = uint8_t(seed >> 8);
    jitter = seed | 1;
    linkAt = hopAt = statusAt = setupAt = now;
    choosing = (id == 0);  // 처음 켠 장치는 ID부터 정한다
    setupId = id ? id : 1;
    redraw = true;
  }

  // 상태 묶음 하나를 받았다 (loop 에서 부른다)
  void onState(const RxState &rx, uint32_t now) {
    linkAt = now;
    heard = true;
    home = channel;
    listed = rx.mine;
    if (!rx.mine) {
      seqKnown = false;
      return;
    }
    // 진동은 순번이 바뀔 때만 울린다. 켠 뒤 처음 받은 순번은 기억만 한다.
    if (seqKnown && rx.vibeSeq != lastSeq && rx.vibe != VIBE_NONE) {
      if (rx.vibe == VIBE_REDRAW) {
        halResetDisplay();
        redraw = true;
        toldScreen = 0xFF;  // 화면 상태도 바로 다시 알린다
      } else {
        buzzer.play(rx.vibe, now);
      }
    }
    lastSeq = rx.vibeSeq;
    seqKnown = true;
    cur = rx;
  }

  // 버튼이 지금 눌려 있는지 (loop 마다 부른다)
  void setButton(bool down, uint32_t now) {
    if (down != rawDown) {
      rawDown = down;
      rawAt = now;
    }
    if (rawDown != held && now - rawAt >= DEBOUNCE_MS) {
      held = rawDown;
      if (held) {
        pressAt = now;
        longDone = false;
        onPress(now);
      } else if (!longDone) {
        onTap(now);
      }
    }
    if (held && !longDone && now - pressAt >= (choosing ? SETUP_SAVE_MS : SETUP_ENTER_MS)) {
      longDone = true;
      onLongPress(now);
    }
  }

  void update(uint32_t now) {
    // 신호가 끊기면 다른 채널을 하나씩 들어 보며 중계기를 찾는다.
    // 서버가 잠깐 멈췄을 뿐일 수도 있으니, 한 번 걸러 한 번은 마지막으로 신호를 받던 채널로 돌아온다.
    if (now - linkAt >= LINK_HUNT_MS && now - hopAt >= HOP_MS) {
      hopAt = now;
      if (channel == home) {
        do {
          scan = scan % LAST_CHANNEL + 1;
        } while (scan == home);
        channel = scan;
      } else {
        channel = home;
      }
      halChannel(channel);
    }

    if (choosing && id != 0 && now - setupAt >= SETUP_CANCEL_MS) choosing = false;

    const uint8_t screen = screenNow(now);

    // 도착 버튼은 화면이 바뀔 때(서버가 받았다는 뜻)까지 되풀이해 보낸다
    if (repeating) {
      if (screen != SCR_DEPLOY || now - repeatFrom >= BUTTON_REPEAT_FOR_MS) repeating = false;
      else if (now - buttonAt >= BUTTON_REPEAT_MS) sendButton(now);
    }

    halMotor(buzzer.update(now));

    // 배터리와 지금 화면을 2초마다, 화면이 바뀌면 바로 알린다. 방송은 사라질 수 있어 바뀐 뒤에는 두 번 더 보낸다.
    if (id != 0 && heard && now - linkAt < LINK_SHOW_MS) {
      const bool changed = screen != toldScreen || cur.card != toldCard || cur.tile != toldTile;
      if (changed && now - statusAt >= 100) {
        sendStatus(screen, now);
        extra = 2;
      } else if (now - statusAt >= (extra ? 300u : statusEvery)) {
        sendStatus(screen, now);
        if (extra) extra--;
      }
    }

    View v = {};
    v.screen = screen;
    v.id = id;
    v.card = cur.card;
    v.tile = cur.tile;
    v.hp = cur.hp;
    v.hpPercent = cur.hpPercent;
    v.battery = (screen == SCR_IDLE || screen == SCR_UNLISTED || screen == SCR_NOLINK) ? battery : BATTERY_UNKNOWN;
    v.setupId = setupId;
    v.flash = buzzer.playing(VIBE_FIND) && ((now / 250) & 1);
    if (redraw || !sameView(v, drawn)) {
      redraw = false;
      drawn = v;
      drawView(canvas, v);
      halDraw(canvas.bits);
    }
  }

 private:
  uint8_t screenNow(uint32_t now) const {
    if (choosing) return SCR_SETUP;
    if (!heard || now - linkAt >= LINK_SHOW_MS) return SCR_NOLINK;
    if (!listed) return SCR_UNLISTED;
    return cur.screen;
  }

  void onPress(uint32_t now) {
    if (choosing || screenNow(now) != SCR_DEPLOY) return;
    presses++;
    repeating = true;
    repeatFrom = now;
    sendButton(now);
    buzzer.play(VIBE_TICK, now);
  }

  // 짧게 눌렀다 뗌: ID 정하기에서 다음 번호로
  void onTap(uint32_t now) {
    if (!choosing) return;
    setupId = setupId % MAX_ID + 1;
    setupAt = now;
  }

  void onLongPress(uint32_t now) {
    if (choosing) {
      id = setupId;
      halSaveId(setupId);
      choosing = false;
      listed = false;  // 다음 신호에서 새 ID의 내용을 받는다
      seqKnown = false;
      toldScreen = 0xFF;
      buzzer.play(VIBE_SAVED, now);
      return;
    }
    const uint8_t screen = screenNow(now);
    if (screen != SCR_IDLE && screen != SCR_UNLISTED && screen != SCR_NOLINK) return;  // 경기 중에는 들어가지 않는다
    choosing = true;
    setupId = id ? id : 1;
    setupAt = now;
    buzzer.play(VIBE_TICK, now);
  }

  void send(uint8_t type, const uint8_t *payload, uint8_t len) {
    uint8_t frame[16 + FRAME_EXTRA];
    halSend(frame, buildFrame(frame, type, txSeq++, payload, len));
  }

  void sendButton(uint32_t now) {
    const uint8_t p[3] = {id, presses, bootMark};
    send(W_BUTTON, p, sizeof(p));
    buttonAt = now;
  }

  void sendStatus(uint8_t screen, uint32_t now) {
    const uint8_t p[9] = {id, battery, screen, cur.card, uint8_t(cur.hp & 0xFF), uint8_t(cur.hp >> 8), cur.tile, chip, FW_VERSION};
    send(W_STATUS, p, sizeof(p));
    toldScreen = screen;
    toldCard = cur.card;
    toldTile = cur.tile;
    statusAt = now;
    // 여러 장치가 같은 순간에 보내 겹치지 않게 간격을 조금씩 흩는다
    jitter = jitter * 1103515245u + 12345u;
    statusEvery = STATUS_MS - 200 + (jitter >> 16) % 400;
  }

  Canvas canvas;
  Buzzer buzzer;
  RxState cur = RxState();
  View drawn = View();
  uint8_t chip = 0;

  bool heard = false;   // 켠 뒤로 신호를 한 번이라도 받았다
  bool listed = false;  // 마지막 신호에 내 ID가 있었다
  bool seqKnown = false;
  uint8_t lastSeq = 0;
  uint32_t linkAt = 0;
  uint32_t hopAt = 0;
  uint8_t home = 1;  // 마지막으로 신호를 받은 채널
  uint8_t scan = 1;  // 찾는 중에 마지막으로 들어 본 채널

  bool rawDown = false, held = false, longDone = false;
  uint32_t rawAt = 0, pressAt = 0;
  bool repeating = false;
  uint8_t presses = 0, bootMark = 0, txSeq = 0;
  uint32_t repeatFrom = 0, buttonAt = 0;

  bool choosing = false;
  uint8_t setupId = 1;
  uint32_t setupAt = 0;

  uint8_t toldScreen = 0xFF, toldCard = 0, toldTile = 0, extra = 0;
  uint32_t statusAt = 0, statusEvery = STATUS_MS, jitter = 1;
  bool redraw = true;
};

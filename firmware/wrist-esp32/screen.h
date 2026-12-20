// 화면 한 장(128x64)을 메모리에 그린다. OLED 종류나 연결 방식과 상관없는 부분이다.
// wrist-esp32 와 wrist-esp8266 폴더의 이 파일은 내용이 같아야 한다.
// 배치를 바꾸면 firmware/tools/make_glyphs.py 의 미리보기도 같이 고친다.
#pragma once
#include <Arduino.h>

#include "glyphs.h"

constexpr int SCREEN_W = 128;
constexpr int SCREEN_H = 64;
constexpr int TOP_Y = 1;     // 윗줄(작은 글씨)
constexpr int BIG_Y = 27;    // 큰 글씨
constexpr int DIGIT_Y = 19;  // HP 숫자
constexpr int BAR_Y = 52;    // HP 막대

// 화면 번호. 0~6은 서버가 보내는 값이다 (server/src/device/protocol.js 의 SCREEN).
// 7부터는 장치가 스스로 띄우는 화면이다 (server/src/device/wrist-hub.js 의 LOCAL_SCREEN).
enum : uint8_t {
  SCR_OFF = 0,
  SCR_IDLE = 1,
  SCR_DEPLOY = 2,
  SCR_FIGHT = 3,
  SCR_DANGER = 4,
  SCR_DEAD = 5,
  SCR_PAUSED = 6,
  SCR_SETUP = 7,     // ID 정하는 중
  SCR_UNLISTED = 8,  // 신호는 오는데 내 ID가 명단에 없다
  SCR_NOLINK = 9,    // 신호가 없다
};

constexpr uint8_t BATTERY_UNKNOWN = 255;

// 화면에 그릴 내용. 값이 하나라도 바뀌면 다시 그린다.
struct View {
  uint8_t screen;
  uint8_t id;
  uint8_t card;
  uint8_t tile;  // 1~24. A1=1, B1=2 ... D6=24
  uint8_t hpPercent;
  uint8_t battery;
  uint8_t setupId;
  uint16_t hp;
  bool flash;  // 찾기: 화면을 뒤집어 깜빡인다
};

inline bool sameView(const View &a, const View &b) {
  return a.screen == b.screen && a.id == b.id && a.card == b.card && a.tile == b.tile && a.hpPercent == b.hpPercent &&
         a.battery == b.battery && a.setupId == b.setupId && a.hp == b.hp && a.flash == b.flash;
}

class Canvas {
 public:
  // 한 줄에 16바이트, 한 바이트 안에서는 낮은 비트가 왼쪽 (XBM과 같다)
  uint8_t bits[SCREEN_W / 8 * SCREEN_H];

  void clear() { memset(bits, 0, sizeof(bits)); }

  void invert() {
    for (size_t i = 0; i < sizeof(bits); i++) bits[i] ^= 0xFF;
  }

  void dot(int x, int y) {
    if (x < 0 || x >= SCREEN_W || y < 0 || y >= SCREEN_H) return;
    bits[y * (SCREEN_W / 8) + (x >> 3)] |= uint8_t(1 << (x & 7));
  }

  void box(int x, int y, int w, int h) {
    for (int r = 0; r < h; r++)
      for (int c = 0; c < w; c++) dot(x + c, y + r);
  }

  void frame(int x, int y, int w, int h) {
    box(x, y, w, 1);
    box(x, y + h - 1, w, 1);
    box(x, y, 1, h);
    box(x + w - 1, y, 1, h);
  }

  // 그림을 겹쳐 그리고 그 너비를 돌려준다
  int put(const Glyph &b, int x, int y) {
    if (!b.bits) return 0;
    const int stride = (b.w + 7) / 8;
    for (int r = 0; r < b.h; r++) {
      for (int c = 0; c < b.w; c++) {
        const uint8_t eight = pgm_read_byte(b.bits + r * stride + (c >> 3));
        if (eight & (1 << (c & 7))) dot(x + c, y + r);
      }
    }
    return b.w;
  }

  void center(const Glyph &b, int y) { put(b, (SCREEN_W - b.w) / 2, y); }

  static int digitCount(uint16_t value, int minDigits) {
    int n = 1;
    while (value >= 10) {
      value /= 10;
      n++;
    }
    return n < minDigits ? minDigits : n;
  }

  static int numberWidth(const Glyph *digits, uint16_t value, int minDigits, int gap) {
    const int n = digitCount(value, minDigits);
    return n * digits[0].w + (n - 1) * gap;
  }

  // 숫자를 그리고, 다음 글자가 올 x를 돌려준다
  int number(const Glyph *digits, uint16_t value, int minDigits, int x, int y, int gap) {
    const int n = digitCount(value, minDigits);
    uint16_t place = 1;
    for (int i = 1; i < n; i++) place *= 10;
    for (int i = 0; i < n; i++) {
      put(digits[(value / place) % 10], x, y);
      x += digits[0].w + gap;
      place /= 10;
    }
    return x;
  }
};

// 윗줄: "ID: 003" 과 오른쪽 끝의 배터리
inline void drawId(Canvas &c, const View &v) {
  const int x = 2 + c.put(BM_ID, 2, TOP_Y) + 4;
  c.number(SMALL_CHARS, v.id, 3, x, TOP_Y, 1);
  if (v.battery == BATTERY_UNKNOWN) return;
  const uint8_t pct = v.battery > 100 ? 100 : v.battery;
  const int w = Canvas::numberWidth(SMALL_CHARS, pct, 1, 1) + 1 + SMALL_CHARS[10].w;
  c.put(SMALL_CHARS[10], c.number(SMALL_CHARS, pct, 1, 126 - w, TOP_Y, 1), TOP_Y);
}

// 윗줄: 캐릭터 이름. 글자가 끝난 x를 돌려준다
inline int drawName(Canvas &c, uint8_t card) {
  if (card < CARD_NAME_COUNT && CARD_NAMES[card].bits) return 2 + c.put(CARD_NAMES[card], 2, TOP_Y);
  const int x = 2 + c.put(BM_CARD, 2, TOP_Y) + 4;
  return c.number(SMALL_CHARS, card, 1, x, TOP_Y, 1);
}

inline void drawView(Canvas &c, const View &v) {
  c.clear();
  bool invert = false;
  switch (v.screen) {
    case SCR_IDLE:
      drawId(c, v);
      c.center(BM_WAIT, BIG_Y);
      break;

    case SCR_DEPLOY: {  // 출격: "C2로 이동". 도착하면 버튼을 누른다
      drawName(c, v.card);
      invert = true;
      if (v.tile < 1 || v.tile > 24) {
        c.center(BM_MOVE, BIG_Y);
        break;
      }
      const Glyph &column = TILE_CHARS[(v.tile - 1) % 4];
      const Glyph &row = TILE_CHARS[4 + (v.tile - 1) / 4];
      int x = (SCREEN_W - (column.w + 2 + row.w + 2 + BM_MOVE.w)) / 2;
      x += c.put(column, x, BIG_Y) + 2;
      x += c.put(row, x, BIG_Y) + 2;
      c.put(BM_MOVE, x, BIG_Y);
      break;
    }

    case SCR_FIGHT:
    case SCR_DANGER: {  // 전투: 남은 HP와 막대. 위험하면 화면을 뒤집는다
      const int nameEnd = drawName(c, v.card);
      if (v.screen == SCR_DANGER) {
        invert = true;
        if (nameEnd + 4 + BM_DANGER_TAG.w <= 126) c.put(BM_DANGER_TAG, 126 - BM_DANGER_TAG.w, TOP_Y);
      }
      c.number(BIG_DIGITS, v.hp, 1, (SCREEN_W - Canvas::numberWidth(BIG_DIGITS, v.hp, 1, 2)) / 2, DIGIT_Y, 2);
      c.frame(2, BAR_Y, 124, 10);
      const int fill = 120 * (v.hpPercent > 100 ? 100 : v.hpPercent) / 100;
      if (fill) c.box(4, BAR_Y + 2, fill, 6);
      break;
    }

    case SCR_DEAD:
      c.put(BM_TO_BENCH, 2, TOP_Y);
      c.center(BM_DEAD, BIG_Y);
      invert = true;
      break;

    case SCR_PAUSED:
      c.put(BM_HOLD, 2, TOP_Y);
      c.center(BM_PAUSED, BIG_Y);
      break;

    case SCR_SETUP:
      c.put(BM_SETUP_TITLE, 2, TOP_Y);
      c.number(BIG_DIGITS, v.setupId, 3, (SCREEN_W - Canvas::numberWidth(BIG_DIGITS, v.setupId, 3, 2)) / 2, 17, 2);
      c.center(BM_SETUP_HINT, 48);
      break;

    case SCR_UNLISTED:
      drawId(c, v);
      c.center(BM_UNLISTED, BIG_Y);
      break;

    case SCR_NOLINK:
      drawId(c, v);
      c.center(BM_NOLINK, BIG_Y);
      break;

    default:  // SCR_OFF 와 모르는 번호: 빈 화면
      break;
  }
  if (invert != v.flash) c.invert();
}

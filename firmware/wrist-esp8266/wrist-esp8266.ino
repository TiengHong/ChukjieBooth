// 손목 장치 (ESP8266): 중계 ESP32가 ESP-NOW로 방송하는 경기 상태를 받아 화면과 진동으로 알리고,
// 도착 버튼과 배터리를 돌려보낸다. 게임 계산은 하지 않는다.
//
// 보드: NodeMCU 1.0 또는 LOLIN(WEMOS) D1 mini (esp8266 보드 패키지 3.x)   라이브러리: U8g2
// 핀과 OLED 종류는 config.h, 동작은 wrist.h, 화면은 screen.h 에 있다.
#include <EEPROM.h>
#include <ESP8266WiFi.h>
#include <SPI.h>
#include <U8g2lib.h>
#include <Wire.h>
#include <espnow.h>
#include <user_interface.h>

#include "config.h"
#include "wrist.h"

#if OLED_CHIP == 1106
typedef U8G2_SH1106_128X64_NONAME_F_HW_I2C OledI2c;
typedef U8G2_SH1106_128X64_NONAME_F_4W_HW_SPI OledSpi;
#else
typedef U8G2_SSD1306_128X64_NONAME_F_HW_I2C OledI2c;
typedef U8G2_SSD1306_128X64_NONAME_F_4W_HW_SPI OledSpi;
#endif

// 둘 다 만들어 두고 켤 때 하나를 고른다. 만드는 것만으로는 핀을 건드리지 않는다.
OledI2c oledI2c(OLED_ROTATION, U8X8_PIN_NONE, PIN_OLED_SCL, PIN_OLED_SDA);
OledSpi oledSpi(OLED_ROTATION, PIN_OLED_CS, PIN_OLED_DC, PIN_OLED_RST);
U8G2 *oled = nullptr;

constexpr uint8_t ID_MARK = 0xC7;  // 저장된 ID가 있다는 표시
uint8_t EVERYONE[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

Wrist wrist;
RxState pendingState;  // 가장 새 상태 하나
volatile bool hasPending = false;
uint32_t batteryAt = 0;
uint16_t batteryMv = 0;

// ───── wrist.h 가 부르는 함수 ─────

void halSend(const uint8_t *frame, size_t size) { esp_now_send(EVERYONE, const_cast<uint8_t *>(frame), int(size)); }

// 채널이 바로 바뀌지 않는 경우가 있어, 잠깐 '모두 듣기'를 켰다 끄는 널리 쓰는 방법으로 바꾼다
void setChannel(uint8_t channel) {
  wifi_promiscuous_enable(1);
  wifi_set_channel(channel);
  wifi_promiscuous_enable(0);
}

void halChannel(uint8_t channel) {
  setChannel(channel);
  esp_now_set_peer_channel(EVERYONE, channel);
}

void halMotor(bool on) { digitalWrite(PIN_MOTOR, on ? MOTOR_ON : !MOTOR_ON); }

void halDraw(const uint8_t *bits) {
  oled->clearBuffer();
  oled->drawXBM(0, 0, SCREEN_W, SCREEN_H, bits);
  oled->sendBuffer();
}

void halResetDisplay() { oled->begin(); }

void halSaveId(uint8_t id) {
  EEPROM.write(0, ID_MARK);
  EEPROM.write(1, id);
  EEPROM.commit();
}

// ───── 무선 ─────

// 와이파이 쪽에서 불린다. 여기서는 내 몫만 골라 담아 두고, 화면과 진동은 loop 에서 다룬다.
void onRadio(uint8_t *mac, uint8_t *data, uint8_t size) {
  (void)mac;
  RxState rx;
  if (size == 0 || !readState(data, size, wrist.id, rx)) return;
  pendingState = rx;
  hasPending = true;
}

bool startRadio() {
  WiFi.persistent(false);  // 와이파이 설정을 플래시에 쓰지 않는다
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  WiFi.setSleepMode(WIFI_NONE_SLEEP);  // 절전을 끄지 않으면 방송을 놓친다
  setChannel(FIRST_CHANNEL);
  if (esp_now_init() != 0) return false;
  esp_now_set_self_role(ESP_NOW_ROLE_COMBO);
  esp_now_add_peer(EVERYONE, ESP_NOW_ROLE_COMBO, FIRST_CHANNEL, nullptr, 0);
  return esp_now_register_recv_cb(onRadio) == 0;
}

// ───── OLED ─────

// I2C에 OLED가 있으면 그 주소를, 없으면 0을 돌려준다
uint8_t findI2cOled() {
  const uint8_t ADDRESSES[2] = {0x3C, 0x3D};
  Wire.begin(PIN_OLED_SDA, PIN_OLED_SCL);
  for (uint8_t i = 0; i < 2; i++) {
    Wire.beginTransmission(ADDRESSES[i]);
    if (Wire.endTransmission() == 0) return ADDRESSES[i];
  }
  return 0;
}

void startDisplay() {
  uint8_t address = 0;
  if (OLED_BUS != OLED_SPI) address = findI2cOled();
  if (OLED_BUS == OLED_I2C && address == 0) address = 0x3C;
  if (address) {
    oledI2c.setI2CAddress(address << 1);
    oledI2c.setBusClock(400000);
    oled = &oledI2c;
    Serial.printf("OLED: I2C 0x%02X\n", address);
  } else {
    oled = &oledSpi;  // SCK는 GPIO14, MOSI는 GPIO13으로 정해져 있다
    Serial.println("OLED: SPI");
  }
  oled->begin();
}

// ───── 배터리 ─────

void readBattery() {
#if BATTERY_ENABLED
  const uint32_t mv = uint32_t(analogRead(A0)) * BATTERY_FULL_MV / 1023;
  batteryMv = batteryMv ? uint16_t((batteryMv * 7UL + mv) / 8) : uint16_t(mv);  // 모터가 돌 때의 출렁임을 고른다
  wrist.battery = batteryPercent(batteryMv);
#endif
}

void setup() {
  Serial.begin(115200);
  Serial.println();
  pinMode(PIN_MOTOR, OUTPUT);
  halMotor(false);
  pinMode(PIN_BUTTON, INPUT_PULLUP);

  EEPROM.begin(4);
  const uint8_t savedId = EEPROM.read(0) == ID_MARK ? EEPROM.read(1) : 0;

  startDisplay();
  if (!startRadio()) {
    Serial.println("무선을 켜지 못해 다시 시작합니다");
    delay(1000);
    ESP.restart();
  }
  readBattery();
  wrist.begin(savedId, WRIST_ON_ESP8266, FIRST_CHANNEL, RANDOM_REG32 ^ micros(), millis());
  Serial.printf("손목 장치 ID: %03u\n", unsigned(wrist.id));
}

void loop() {
  const uint32_t now = millis();
  if (hasPending) {
    noInterrupts();
    const RxState rx = pendingState;
    hasPending = false;
    interrupts();
    wrist.onState(rx, now);
  }
  wrist.setButton(digitalRead(PIN_BUTTON) == BUTTON_DOWN, now);
  if (now - batteryAt >= 1000) {
    batteryAt = now;
    readBattery();
  }
  wrist.update(now);
  delay(2);
}

// 손목 장치 (ESP32): 중계 ESP32가 ESP-NOW로 방송하는 경기 상태를 받아 화면과 진동으로 알리고,
// 도착 버튼과 배터리를 돌려보낸다. 게임 계산은 하지 않는다.
//
// 보드: ESP32 Dev Module (esp32 보드 패키지 2.x, 3.x 모두)   라이브러리: U8g2
// 핀과 OLED 종류는 config.h, 동작은 wrist.h, 화면은 screen.h 에 있다.
#include <EEPROM.h>
#include <SPI.h>
#include <U8g2lib.h>
#include <WiFi.h>
#include <Wire.h>
#include <esp_now.h>
#include <esp_wifi.h>

#include "config.h"
#include "wrist.h"

#if OLED_CHIP == 1106
typedef U8G2_SH1106_128X64_NONAME_F_HW_I2C OledI2c;
typedef U8G2_SH1106_128X64_NONAME_F_4W_HW_SPI OledSpi;
#else
typedef U8G2_SSD1306_128X64_NONAME_F_HW_I2C OledI2c;
typedef U8G2_SSD1306_128X64_NONAME_F_4W_HW_SPI OledSpi;
#endif

// 보드 패키지 3.x 부터 ESP-NOW 수신 함수의 첫 인자가 바뀌었다
#if ESP_ARDUINO_VERSION_MAJOR >= 3
typedef const esp_now_recv_info_t *RadioFrom;
#else
typedef const uint8_t *RadioFrom;
#endif

// 둘 다 만들어 두고 켤 때 하나를 고른다. 만드는 것만으로는 핀을 건드리지 않는다.
OledI2c oledI2c(OLED_ROTATION, U8X8_PIN_NONE, PIN_OLED_SCL, PIN_OLED_SDA);
OledSpi oledSpi(OLED_ROTATION, PIN_OLED_CS, PIN_OLED_DC, PIN_OLED_RST);
U8G2 *oled = nullptr;

constexpr uint8_t ID_MARK = 0xC7;  // 저장된 ID가 있다는 표시
uint8_t EVERYONE[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

Wrist wrist;
QueueHandle_t rxQueue;  // 가장 새 상태 하나만 담는다
uint32_t batteryAt = 0;
uint16_t batteryMv = 0;

// ───── wrist.h 가 부르는 함수 ─────

void halSend(const uint8_t *frame, size_t size) { esp_now_send(EVERYONE, frame, size); }

void halChannel(uint8_t channel) { esp_wifi_set_channel(channel, WIFI_SECOND_CHAN_NONE); }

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

// 와이파이 작업에서 불린다. 여기서는 내 몫만 골라 줄에 넣고, 화면과 진동은 loop 에서 다룬다.
void onRadio(RadioFrom from, const uint8_t *data, int size) {
  (void)from;
  RxState rx;
  if (size > 0 && readState(data, size_t(size), wrist.id, rx)) xQueueOverwrite(rxQueue, &rx);
}

bool startRadio() {
  WiFi.mode(WIFI_STA);
  esp_wifi_set_ps(WIFI_PS_NONE);  // 절전을 끄지 않으면 방송을 놓친다
  if (esp_wifi_set_channel(FIRST_CHANNEL, WIFI_SECOND_CHAN_NONE) != ESP_OK) return false;
  if (esp_now_init() != ESP_OK) return false;
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, EVERYONE, 6);
  peer.ifidx = WIFI_IF_STA;
  peer.channel = 0;  // 0이면 지금 채널로 보낸다
  if (esp_now_add_peer(&peer) != ESP_OK) return false;
  return esp_now_register_recv_cb(onRadio) == ESP_OK;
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
    SPI.begin(PIN_OLED_SCK, -1, PIN_OLED_MOSI, -1);
    oled = &oledSpi;
    Serial.println("OLED: SPI");
  }
  oled->begin();
}

// ───── 배터리 ─────

void readBattery() {
#if BATTERY_ENABLED
  const uint32_t mv = analogReadMilliVolts(PIN_BATTERY) * uint32_t(BATTERY_RATIO_X100) / 100;
  batteryMv = batteryMv ? uint16_t((batteryMv * 7UL + mv) / 8) : uint16_t(mv);  // 모터가 돌 때의 출렁임을 고른다
  wrist.battery = batteryPercent(batteryMv);
#endif
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_MOTOR, OUTPUT);
  halMotor(false);
  pinMode(PIN_BUTTON, BUTTON_DOWN == LOW ? INPUT_PULLUP : INPUT_PULLDOWN);

  EEPROM.begin(4);
  const uint8_t savedId = EEPROM.read(0) == ID_MARK ? EEPROM.read(1) : 0;

  startDisplay();
  rxQueue = xQueueCreate(1, sizeof(RxState));
  if (!rxQueue || !startRadio()) {
    Serial.println("무선을 켜지 못해 다시 시작합니다");
    delay(1000);
    ESP.restart();
  }
  readBattery();
  // ESP32의 random()은 씨앗을 주지 않으면 하드웨어 난수를 쓴다
  wrist.begin(savedId, WRIST_ON_ESP32, FIRST_CHANNEL, uint32_t(random(0x7FFFFFFF)) ^ micros(), millis());
  Serial.printf("손목 장치 ID: %03u\n", unsigned(wrist.id));
}

void loop() {
  const uint32_t now = millis();
  RxState rx;
  if (xQueueReceive(rxQueue, &rx, 0) == pdTRUE) wrist.onState(rx, now);
  wrist.setButton(digitalRead(PIN_BUTTON) == BUTTON_DOWN, now);
  if (now - batteryAt >= 1000) {
    batteryAt = now;
    readBattery();
  }
  wrist.update(now);
  delay(2);
}

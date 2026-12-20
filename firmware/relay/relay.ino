// 중계 ESP32: 파이(USB) <-> 손목 장치(ESP-NOW). 게임 계산은 하지 않고 전달만 한다.
// 주의: 이 보드의 Serial은 신호 전용이다. Serial.print로 글자를 찍지 않는다.
#include <WiFi.h>
#include <esp_mac.h>
#include <esp_now.h>
#include <esp_wifi.h>

#include "protocol.h"

constexpr uint8_t FW_MAJOR = 0, FW_MINOR = 1;
constexpr uint8_t WIFI_CHANNEL = 1;  // 2.4GHz. 손목 장치와 같아야 한다.
constexpr uint32_t BAUD = 115200;

constexpr uint8_t WRIST_MAX = MAX_PAYLOAD - 8;  // MAC 6 + 신호 세기 1 + 종류 1을 뺀 길이

struct WristPacket {
  uint8_t mac[6];
  int8_t rssi;
  uint8_t type;
  uint8_t len;
  uint8_t data[WRIST_MAX];
};

const uint8_t BROADCAST[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
FrameReader reader;
QueueHandle_t wristQueue;
uint8_t txSeq = 0;
uint32_t framesOk = 0;
uint16_t sendFails = 0;
uint32_t lastAlive = 0;
uint32_t lastByte = 0;

void sendToServer(uint8_t type, const uint8_t *payload, uint8_t len) {
  uint8_t out[MAX_PAYLOAD + FRAME_EXTRA];
  Serial.write(out, buildFrame(out, type, txSeq++, payload, len));
}

void sendInfo() {
  uint8_t p[10] = {PROTOCOL_VERSION, FW_MAJOR, FW_MINOR, WIFI_CHANNEL};
  esp_read_mac(p + 4, ESP_MAC_WIFI_STA);
  sendToServer(T_RELAY_INFO, p, sizeof(p));
}

void sendAlive() {
  uint8_t p[13];
  const uint32_t uptime = millis() / 1000;
  p[0] = WIFI_CHANNEL;
  memcpy(p + 1, &uptime, 4);  // ESP32도 리틀엔디언이다
  memcpy(p + 5, &framesOk, 4);
  memcpy(p + 9, &reader.crcErrors, 2);
  memcpy(p + 11, &sendFails, 2);
  sendToServer(T_RELAY_ALIVE, p, sizeof(p));
}

// 와이파이 작업에서 불리므로 여기서는 USB로 보내지 않고 줄만 세운다.
void onWrist(const esp_now_recv_info_t *info, const uint8_t *data, int size) {
  if (size <= 0 || !validFrame(data, size) || data[3] > WRIST_MAX) return;
  WristPacket w;
  memcpy(w.mac, info->src_addr, 6);
  w.rssi = info->rx_ctrl->rssi;
  w.type = data[2];
  w.len = data[3];
  memcpy(w.data, data + 5, w.len);
  xQueueSend(wristQueue, &w, 0);
}

bool startRadio() {
  WiFi.mode(WIFI_STA);
  esp_wifi_set_ps(WIFI_PS_NONE);
  if (esp_wifi_set_channel(WIFI_CHANNEL, WIFI_SECOND_CHAN_NONE) != ESP_OK) return false;
  if (esp_now_init() != ESP_OK) return false;
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, BROADCAST, 6);
  peer.ifidx = WIFI_IF_STA;
  if (esp_now_add_peer(&peer) != ESP_OK) return false;
  return esp_now_register_recv_cb(onWrist) == ESP_OK;
}

void setup() {
  Serial.setRxBufferSize(1024);
  Serial.begin(BAUD);
#if ARDUINO_USB_CDC_ON_BOOT
  Serial.setTxTimeoutMs(5);  // 내장 USB 보드: 서버가 꺼져 있어도 멈추지 않게
#endif
  wristQueue = xQueueCreate(16, sizeof(WristPacket));
  if (!wristQueue || !startRadio()) {
    delay(1000);
    ESP.restart();
  }
  sendInfo();
}

void loop() {
  while (Serial.available()) {
    lastByte = millis();
    if (!reader.feed(Serial.read())) continue;
    framesOk++;
    if (reader.frame[2] == T_HELLO) {
      sendInfo();
    } else if (reader.frame[2] == T_STATE) {
      // 받은 묶음을 그대로 방송한다. 손목도 같은 CRC로 확인한다.
      if (esp_now_send(BROADCAST, reader.frame, reader.size) != ESP_OK) sendFails++;
    }
  }
  if (millis() - lastByte > 50) reader.reset();  // 보내다 끊긴 조각은 버린다

  WristPacket w;
  while (xQueueReceive(wristQueue, &w, 0) == pdTRUE) {
    uint8_t p[MAX_PAYLOAD];
    memcpy(p, w.mac, 6);
    p[6] = uint8_t(w.rssi);
    p[7] = w.type;
    memcpy(p + 8, w.data, w.len);
    sendToServer(T_WRIST, p, w.len + 8);
  }

  if (millis() - lastAlive >= 1000) {
    lastAlive = millis();
    sendAlive();
  }
  delay(1);
}

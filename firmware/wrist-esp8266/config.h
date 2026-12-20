// 손목 장치 설정 (ESP8266: NodeMCU, Wemos D1 mini 등). 배선이 다르면 이 파일의 숫자만 바꾼다.
// 장치 ID는 여기서 정하지 않는다. 처음 켜면 화면에 "ID 설정"이 뜨고 버튼으로 정한다.
// 숫자는 GPIO 번호이고, 괄호 안은 보드에 적힌 이름이다.
#pragma once

// ───── 핀 ─────
#define PIN_BUTTON 0     // (D3) 도착 버튼. 한쪽은 이 핀, 다른 쪽은 GND. 누른 채로 전원을 켜면 켜지지 않는다
#define BUTTON_DOWN LOW  // 눌렀을 때의 값 (내부 풀업을 쓴다)
#define PIN_MOTOR 15     // (D8) 진동 모터를 켜는 트랜지스터. 모터를 핀에 바로 연결하지 않는다
#define MOTOR_ON HIGH    // 모터가 켜지는 값

// OLED를 I2C로 연결할 때
#define PIN_OLED_SDA 4  // (D2)
#define PIN_OLED_SCL 5  // (D1)

// OLED를 SPI로 연결할 때. SCK와 MOSI는 칩에서 정해져 있어 바꿀 수 없다.
//   OLED의 D0/SCK -> GPIO14 (D5),  OLED의 D1/SDA/MOSI -> GPIO13 (D7)
//   SPI를 쓰는 동안 GPIO12 (D6)는 다른 데 쓸 수 없다.
#define PIN_OLED_DC 4    // (D2) I2C의 SDA와 같은 핀이다. 둘을 동시에 쓰지 않으므로 괜찮다
#define PIN_OLED_RST 5   // (D1) RES가 없는 OLED면 U8X8_PIN_NONE
#define PIN_OLED_CS 16   // (D0) CS가 없는 OLED면 U8X8_PIN_NONE

// ───── OLED ─────
#define OLED_AUTO 0  // 켤 때 I2C에서 OLED를 찾고, 없으면 SPI로 쓴다
#define OLED_I2C 1
#define OLED_SPI 2
#define OLED_BUS OLED_AUTO

#define OLED_CHIP 1306             // 0.96인치는 보통 1306(SSD1306), 1.3인치는 보통 1106(SH1106)
#define OLED_ROTATION U8G2_R0      // 화면이 거꾸로 달렸으면 U8G2_R2

// ───── 배터리 ─────
// ESP8266은 A0 하나로만 잰다. NodeMCU와 D1 mini는 A0에 3.3V까지 넣을 수 있으므로
// 배터리 + 와 A0 사이에 100k 저항을 하나 달면 4.2V까지 잴 수 있다.
// 측정 선을 달지 않으면 BATTERY_ENABLED 를 0으로 둔다 (관리 화면에 배터리가 '-'로 나온다).
#define BATTERY_ENABLED 1
#define BATTERY_FULL_MV 4200  // A0 값이 1023일 때의 배터리 전압(mV)

// ───── 무선 ─────
#define FIRST_CHANNEL 1  // 중계기(firmware/relay/relay.ino)의 WIFI_CHANNEL. 달라도 스스로 찾는다

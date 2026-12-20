// 손목 장치 설정 (ESP32). 배선이 다르면 이 파일의 숫자만 바꾼다.
// 장치 ID는 여기서 정하지 않는다. 처음 켜면 화면에 "ID 설정"이 뜨고 버튼으로 정한다.
#pragma once

// ───── 핀 ─────
#define PIN_BUTTON 27    // 도착 버튼. 한쪽은 이 핀, 다른 쪽은 GND
#define BUTTON_DOWN LOW  // 눌렀을 때의 값 (내부 풀업을 쓴다)
#define PIN_MOTOR 26     // 진동 모터를 켜는 트랜지스터. 모터를 핀에 바로 연결하지 않는다
#define MOTOR_ON HIGH    // 모터가 켜지는 값

// OLED를 I2C로 연결할 때
#define PIN_OLED_SDA 21
#define PIN_OLED_SCL 22

// OLED를 SPI로 연결할 때 (OLED의 D0/SCK -> SCK, D1/SDA/MOSI -> MOSI)
#define PIN_OLED_SCK 18
#define PIN_OLED_MOSI 23
#define PIN_OLED_CS 5    // CS가 없는 OLED면 U8X8_PIN_NONE
#define PIN_OLED_DC 17
#define PIN_OLED_RST 16  // RES가 없는 OLED면 U8X8_PIN_NONE

// ───── OLED ─────
#define OLED_AUTO 0  // 켤 때 I2C에서 OLED를 찾고, 없으면 SPI로 쓴다
#define OLED_I2C 1
#define OLED_SPI 2
#define OLED_BUS OLED_AUTO

#define OLED_CHIP 1306             // 0.96인치는 보통 1306(SSD1306), 1.3인치는 보통 1106(SH1106)
#define OLED_ROTATION U8G2_R0      // 화면이 거꾸로 달렸으면 U8G2_R2

// ───── 배터리 ─────
// 배터리 + 를 저항 둘로 나눠 이 핀에 넣는다. 예: 배터리+ -- 100k -- 핀 -- 100k -- GND 이면 200.
// 측정 선을 달지 않으면 BATTERY_ENABLED 를 0으로 둔다 (관리 화면에 배터리가 '-'로 나온다).
#define BATTERY_ENABLED 1
#define PIN_BATTERY 34            // ADC1 핀(32~39)만 된다. 와이파이를 쓰는 동안 ADC2 핀은 못 쓴다
#define BATTERY_RATIO_X100 200    // 실제 전압 / 핀 전압 x 100

// ───── 무선 ─────
#define FIRST_CHANNEL 1  // 중계기(firmware/relay/relay.ino)의 WIFI_CHANNEL. 달라도 스스로 찾는다

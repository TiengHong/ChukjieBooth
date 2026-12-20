# 실사판 클래시로얄 부스 (Chukjie)

축제 부스용 사이트. Node.js 서버 하나가 경기 계산, 저장, 화면 제공을 모두 한다.
태블릿 4대(블루, 레드, 관리자 2명)와 TV가 브라우저로 접속한다.
PC에서 개발하고, 나중에 인터넷이 없는 라즈베리파이 5에서 돌린다.

## 반드시 지킬 것

- **git은 사용자가 관리한다.** `git add`, `commit`, `push`, `init`을 하지 않는다.
- **수정 금지**: `server/src/device/`의 기존 파일(`protocol.js`, `relay-link.js`, `fake-relay.js`, `serial-transport.js`), `firmware/relay/`, `mockup-original/`. 꼭 필요하면 먼저 묻는다.
- **만들지 않는 것**: 라즈베리파이 설치, 노트북 대기 서버.
- **펌웨어 컴파일과 업로드는 하지 않는다.** 사용자가 Arduino IDE에서 한다.
- **오프라인**: CDN, 외부 글꼴, 외부 주소를 쓰지 않는다.
- **빌드 없음**: React, JSX, TypeScript, 번들러를 쓰지 않는다. Preact + htm을 네이티브 ES 모듈로 쓴다.
- 답변은 한국어로 한다.
- 이 문서와 `index.html`(기획서)이 다르면 이 문서와 사용자의 최신 지시를 따른다.

## 실행

```
cd server
npm start        # http://localhost:3000
npm test         # 자동 시험 44개
```

- `start-server.bat`을 더블클릭해도 켜진다. `server` 폴더 밖에서 `npm start`를 하면 `Missing script: "start"` 오류가 난다.
- 처음 켜면 `/admin`에서 관리자 PIN 4자리를 정한다. PIN을 바꾸려면 `server/data/auth.json`을 지우고 다시 켠다.
- Node 22 이상이 필요하다.

| 환경변수 | 기본값 | 뜻 |
|---|---|---|
| `PORT` | 3000 | 포트 |
| `DEVICE` | `fake` | `serial`이면 실제 ESP32 중계기 |
| `RELAY_PORT` | 자동 | 중계기 포트 (예: `COM5`) |
| `DATA_DIR` | `server/data` | 저장 폴더 |

## 주소

| 주소 | 화면 |
|---|---|
| `/` | 처음 화면 |
| `/blue`, `/red` | 플레이어 (800x1280). 단계에 따라 로딩, 드래프트, 전투, 결과로 자동 이동 |
| `/blue/cards`, `/red/cards` | 내 카드 |
| `/tv` | TV (1280x720). HP 숫자가 보인다 |
| `/admin` | PIN 입력, 관리자 메뉴 |
| `/admin/blue`, `/admin/red` | 팀 관리자 |
| `/admin/cards` | 카드 사진, 스펙 (대기 단계에서만 수정) |
| `/admin/arena` | 경기장 사진 |
| `/devices` | 손목 장치 12대 + 예비 2대 |

## 폴더

```
client/              화면 (서버가 이 폴더만 브라우저에 준다)
  index.html         뼈대
  app.js             주소 처리, 화면 크기 맞춤, 단계별 자동 이동
  net.js             웹소켓, 상태 저장소 S, 명령 보내기 cmd()
  ui.js              Preact/htm을 불러오는 유일한 곳, 공용 부품
  art.js             카드 그림, 전장 배경 SVG, 칸 좌표
  style.css
  screens/           home, player, battle, tv, admin, arena-admin, cards-admin, devices
  vendor/            preact 10.29.8, htm 3.1.1 (버전은 VERSIONS.txt)
mockup-original/     처음 시안 백업 (수정 금지)
server/
  src/main.js        시작점. start({port, dataDir, device, ...})
  src/game/          cards.js, engine.js (경기 규칙, 순수 계산)
  src/realtime/      hub.js (웹소켓, 권한, 명령), auth.js (PIN, 로그인)
  src/store/         store.js (저장, 복구), images.js (사진 검사)
  src/web/static.js  파일 제공 (허용 목록 방식)
  src/device/        중계기 통신(기존) + wrist-hub.js, fake-wrists.js
  defaults/          cards.json (카드 23장), settings.json (기본 설정)
  data/              실행 중 저장 (.gitignore). settings.json을 두면 기본 설정을 덮어쓴다
  test/              engine, server, relay 시험
firmware/
  relay/             ESP32 중계기 (수정 금지)
  wrist-esp32/       손목 장치 ESP32용. wrist-esp32.ino, config.h(핀) + 공통 파일
  wrist-esp8266/     손목 장치 ESP8266용. wrist-esp8266.ino, config.h(핀) + 공통 파일
  tools/make_glyphs.py  OLED에 띄울 한글 그림(glyphs.h) 만들기
  README.md          배선, 올리는 법, ID 정하기
index.html           기획서
jeontooRef.png       전투 화면 참고 그림
```

## 동작 방식

- **단계**: 대기 → 로딩 → 드래프트 → 전투 준비 → 전투 → 결과 → 대기.
- **상태 전송**: 처음에 전체(`{"t":"full"}`), 그 뒤 0.1초마다 바뀐 부분(`{"t":"d"}`)만 보낸다. 역할마다 보이는 내용이 다르다.
- **명령**: `cmd(이름, 인자)`로 보내고 서버가 `ack`로 답한다. 같은 id는 한 번만 처리한다. 거절 이유는 화면에 뜬다.
- **저장**: 1초마다 임시 파일에 쓰고 이름을 바꾼다. 전투 중 서버가 죽으면 다시 켰을 때 일시정지 상태로 이어진다.
- **로그인**: PIN은 해시로만 저장한다. 5번 틀리면 1분 잠긴다. 로그인은 탭마다 따로 유지된다.
- **화면 갱신**: 0.1초마다 상태가 와도 고른 카드, 열린 창, 입력 중인 값이 유지돼야 한다. 전투 배경은 한 번만 그린다(`Backdrop`).
- **파일 제공**: `Cache-Control: no-cache`. `data`, 서버 코드, `mockup-original`은 주소로 열리지 않는다.

## 손목 장치

- ESP32와 ESP8266을 섞어 쓴다. 칩마다 `.ino`와 `config.h`만 다르고, 동작(`wrist.h`), 화면(`screen.h`), 글자 그림(`glyphs.h`), 통신 규칙(`protocol.h`)은 두 폴더에 같은 파일로 있다. `npm test`가 같은지 검사한다.
- 장치 이름은 "n번 장치"가 아니라 **`ID: 001`** 형식이다. 장치 화면과 `/devices` 화면이 같은 글자를 쓴다.
- ID는 코드에 적지 않고 장치에서 버튼으로 정해 저장한다. 모든 장치에 같은 파일을 올린다.
- OLED는 I2C와 SPI를 켤 때 스스로 구분한다 (U8g2 라이브러리).
- 한글은 라이브러리 글꼴을 쓰지 않고, 필요한 낱말만 그림으로 만들어 넣는다. 카드 이름을 바꾸면 `make_glyphs.py`를 다시 돌린다.
- 손목 → 서버 신호 형식은 `wrist.h`와 `server/src/device/wrist-hub.js` 맨 위에 적혀 있고 서로 같아야 한다.

## 정한 규칙

- 카드 "등장 문구"는 어디에도 없다.
- 아처는 지상과 공중을 모두 공격한다.
- 여러 명인 카드는 한 사람으로 합쳤다. 아처 HP 608 / 피해 224, 고블린 HP 606 / 피해 375. 공격 시간은 그대로다. 바바리안은 1명이다.
- 전장에는 팀당 캐릭터가 최대 3명이다.
- 관리자 화면에 "엘릭서 −1"은 없다.
- 전투 화면은 블루와 레드가 서로 뒤집힌 모습이지만 글자는 뒤집지 않는다. 플레이어는 HP 막대만 본다.

## 임시로 정한 값 (사용자가 정해야 함)

- **타워**: 공주 HP 3052, 왕 HP 4824, 피해 109, 공격 시간 0.8초. `server/defaults/settings.json`에만 있다.
- **손목 장치 핀**: `firmware/wrist-*/config.h`의 핀 번호는 흔한 배선으로 임시로 정했다. 실제 배선에 맞춰 바꾼다.
- **신호 길이**: 기획서는 장치당 8바이트지만 검증된 `protocol.js`가 9바이트라 코드를 따랐다.
- **뇌전탑**: 피해 200, 공격 시간 1.0초.
- **주문 대상**: 통나무, 바바리안 통, 지진은 지상만 맞는다.
- **고블린 우리**: 캐릭터 1명으로 센다. 3명이 차 있으면 바바리안 통도 못 낸다.
- **전투 시작**: 두 팀 관리자가 모두 배치 허용을 켜면 시작한다.
- **되돌리기**: 자기 팀 것만 최근 10개.
- **결과 화면**: 두 플레이어가 확인하거나 관리자가 누르면 대기로 간다.
- 경기 시간, 시작 엘릭서, 동시 인원, 드래프트 시간은 설정 파일로만 바꾼다. 화면은 없다.
- 마지막 1분 엘릭서 2배는 넣지 않았다.

## 시험한 것

- `npm test` 44개 통과 (규칙 23, 서버 7, 중계기 8, 펌웨어 맞춤 6).
- 손목 장치의 공통 코드(`wrist.h`, `screen.h`)를 PC에서 가짜 Arduino로 돌려 서버의 실제 코드와 맞물려 시험: 화면 369가지, 진동 패턴, 도착 버튼, ID 정하기, 채널 찾기.
- `DEVICE=serial`로 켜면 PC에 꽂힌 실제 중계 ESP32(COM12)를 찾아 연결된다.
- 헤드리스 크롬 창 5개(블루, 레드, 관리자 2, TV)로 한 판을 끝까지 진행.
- 전투 중 강제 종료 후 일시정지로 복구.
- 카드 사진과 스펙, 경기장 사진, 장치 화면, PIN 잠금.
- 모든 화면에서 콘솔 오류와 외부 요청 없음.

## 확인하지 못한 것

- 손목 장치 펌웨어의 Arduino 컴파일과 실제 보드 동작. 칩 전용 부분(`.ino`: 무선, OLED, 핀, 저장)은 한 번도 돌려 보지 못했다.
- 실제 태블릿 터치, TV, 라즈베리파이 5.
- 다른 기기에서 PC 주소로 접속하는 것.
- 한글 글꼴. 기기에 깔린 글꼴로 보이므로 라즈베리파이에 한글 글꼴이 필요하다.
- 3분을 다 채운 경기 (브라우저 시험은 50초로 줄여서 돌렸다).

'use strict';
// 손목 장치 펌웨어(firmware/wrist-esp32, firmware/wrist-esp8266)와 서버가 서로 맞는지 본다.
// 펌웨어를 컴파일하지는 않는다. 파일에 적힌 숫자와 서버의 숫자를 견주고, 펌웨어가 보내는 모양의 신호를 서버에 넣어 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const P = require('../src/device/protocol');
const { WristHub, WRIST, VIBE, LOCAL_SCREEN, BATTERY_UNKNOWN } = require('../src/device/wrist-hub');

const ROOT = path.join(__dirname, '..', '..');
const FW = path.join(ROOT, 'firmware');
const read = (...parts) => fs.readFileSync(path.join(FW, ...parts), 'utf8');
const settings = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'defaults', 'settings.json'), 'utf8'));
const cardList = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'defaults', 'cards.json'), 'utf8')).cards;

// 헤더에서 `이름 = 숫자` 를 찾는다
const numberIn = (text, name) => {
  const m = text.match(new RegExp(`\\b${name}\\s*=\\s*(0x[0-9a-fA-F]+|\\d+)`));
  assert.ok(m, `${name} 을(를) 찾지 못했습니다`);
  return Number(m[1]);
};

test('두 칩의 펌웨어는 같은 공통 파일을 쓰고, 통신 규칙은 중계기와 같다', () => {
  for (const file of ['wrist.h', 'screen.h', 'glyphs.h', 'protocol.h']) {
    assert.equal(read('wrist-esp32', file), read('wrist-esp8266', file), `${file} 이 두 폴더에서 다릅니다. 한쪽을 고쳤으면 다른 쪽에 복사하세요`);
  }
  assert.equal(read('wrist-esp32', 'protocol.h'), read('relay', 'protocol.h'), 'protocol.h 가 중계기와 다릅니다');
});

test('펌웨어의 신호 번호가 서버와 같다', () => {
  const wrist = read('wrist-esp32', 'wrist.h');
  const screen = read('wrist-esp32', 'screen.h');
  assert.equal(numberIn(wrist, 'W_STATUS'), WRIST.STATUS);
  assert.equal(numberIn(wrist, 'W_BUTTON'), WRIST.BUTTON);
  assert.equal(numberIn(wrist, 'DEVICE_BYTES'), 9);
  assert.equal(P.encodeState({ devices: [{ id: 1 }, { id: 2 }] }).length, 3 + 2 * numberIn(wrist, 'DEVICE_BYTES'));
  assert.equal(numberIn(wrist, 'MAX_ID'), P.MAX_DEVICES);
  assert.equal(numberIn(read('wrist-esp32', 'protocol.h'), 'T_STATE'), P.TYPE.STATE);
  for (const [name, value] of Object.entries(P.SCREEN)) assert.equal(numberIn(screen, `SCR_${name}`), value, `화면 ${name}`);
  for (const [name, value] of Object.entries(LOCAL_SCREEN)) assert.equal(numberIn(screen, `SCR_${name}`), value, `화면 ${name}`);
  for (const [name, value] of Object.entries(VIBE)) assert.equal(numberIn(wrist, `VIBE_${name}`), value, `진동 ${name}`);
  assert.equal(numberIn(screen, 'BATTERY_UNKNOWN'), BATTERY_UNKNOWN);
  // 서버가 정한 장치 수가 펌웨어가 고를 수 있는 ID 범위 안에 있다
  assert.ok(settings.deviceCount >= 1 && settings.deviceCount <= numberIn(wrist, 'MAX_ID'));
});

test('장치 화면의 캐릭터 이름이 카드 설정과 같다', () => {
  const glyphs = read('wrist-esp32', 'glyphs.h');
  const note = new Map([...glyphs.matchAll(/^static const uint8_t (G\d+)\[\] PROGMEM = \{[^}]*\};\s*\/\/ (.*)$/gm)].map((m) => [m[1], m[2].trim()]));
  const table = glyphs.match(/CARD_NAMES\[(\d+)\] = \{(.*)\};/);
  assert.ok(table, 'CARD_NAMES 를 찾지 못했습니다');
  const names = [...table[2].matchAll(/\{(G\d+|nullptr), \d+, \d+\}/g)].map((m) => (m[1] === 'nullptr' ? null : note.get(m[1])));
  assert.equal(names.length, Number(table[1]));
  for (const c of cardList) {
    const want = c.kind === 'unit' || c.kind === 'summon' ? (c.unitName ?? c.name) : null;
    assert.equal(names[c.no] ?? null, want, `카드 ${c.no}번(${c.name})의 이름 그림이 다릅니다. firmware/tools/make_glyphs.py 를 다시 돌리세요`);
  }
});

// 진짜 WristHub 에 가짜 중계기 연결과 가짜 경기 상태를 붙인다
function world() {
  const clock = { t: 0 };
  const link = Object.assign(new EventEmitter(), { connected: true, info: { path: 'test' }, sent: null, sendState(s) { this.sent = s; return true; } });
  const perf = Object.fromEntries(Array.from({ length: settings.deviceCount }, (_, i) => [i + 1, { st: 'idle', uid: null }]));
  const engine = { state: { perf, units: [], paused: false, timeLeft: 180 } };
  const presses = [];
  const hub = new WristHub({
    link, engine, settings, mode: 'serial', now: () => clock.t, onButton: (dev) => presses.push(dev),
    cards: new Map(cardList.map((c) => [c.id, c])),
  });
  // 펌웨어가 보내는 모양 그대로 (wrist.h 의 sendStatus, sendButton)
  const status = (id, { battery = 80, screen = P.SCREEN.IDLE, card = 0, hp = 0, tile = 0, chip = 1, fw = 1, mac = `24:6f:28:00:00:${id.toString(16).padStart(2, '0')}` } = {}) =>
    link.emit('wrist', { mac, rssi: -50, type: WRIST.STATUS, data: Buffer.from([id, battery, screen, card, hp & 255, hp >> 8, tile, chip, fw]) });
  const button = (id, press, boot, mac = `24:6f:28:00:00:${id.toString(16).padStart(2, '0')}`) =>
    link.emit('wrist', { mac, rssi: -50, type: WRIST.BUTTON, data: Buffer.from([id, press, boot]) });
  const row = (dev) => hub.view().list.find((x) => x.dev === dev);
  return { clock, link, hub, engine, perf, presses, status, button, row };
}

test('펌웨어가 보낸 상태를 읽는다: 배터리 모름, 칩 종류, 스스로 띄운 화면', () => {
  const w = world();
  w.hub.tick();
  w.status(1, { battery: BATTERY_UNKNOWN, chip: 2, fw: 1 });
  w.status(2, { battery: 12 });
  w.status(3, { battery: 100, screen: LOCAL_SCREEN.SETUP });
  w.hub.tick();
  assert.deepEqual([w.row(1).status, w.row(1).battery, w.row(1).chip, w.row(1).fw], ['ok', null, 'ESP8266', 1], '배터리를 재지 않는 장치는 부족으로 치지 않는다');
  assert.deepEqual([w.row(2).status, w.row(2).battery, w.row(2).chip], ['low', 12, 'ESP32']);
  assert.equal(w.row(4).status, 'lost');
  // ID를 고르는 중인 장치는 3초 뒤 '화면 다름'으로 보인다
  for (let i = 0; i < 35; i++) {
    w.clock.t += 100;
    if (i % 10 === 0) { w.status(1, { battery: BATTERY_UNKNOWN, chip: 2 }); w.status(3, { screen: LOCAL_SCREEN.SETUP }); }
    w.hub.tick();
  }
  assert.equal(w.row(3).status, 'diff');
  assert.equal(w.row(1).status, 'ok');
});

test('도착 버튼: 되풀이해 온 같은 누름은 한 번만, 껐다 켠 뒤의 누름은 새 것으로 처리한다', () => {
  const w = world();
  w.status(5);
  for (let i = 0; i < 6; i++) w.button(5, 41, 7); // 장치는 받을 때까지 0.15초마다 다시 보낸다
  assert.deepEqual(w.presses, [5]);
  w.button(5, 42, 7);
  w.button(5, 42, 7);
  assert.deepEqual(w.presses, [5, 5]);
  w.button(5, 42, 200); // 껐다 켜서 순번이 우연히 같아도 부팅 값이 다르다
  assert.deepEqual(w.presses, [5, 5, 5]);
  w.button(settings.deviceCount + 1, 1, 1); // 명단에 없는 ID의 버튼은 아무 일도 하지 않는다
  assert.deepEqual(w.presses, [5, 5, 5]);
  // 새 캐릭터를 맡길 수 있는 장치: 신호가 잡히고 ID를 고르는 중이 아니어야 한다
  w.status(6, { screen: LOCAL_SCREEN.SETUP });
  assert.deepEqual([w.hub.usable(5), w.hub.usable(6), w.hub.usable(7)], [true, false, false]);
});

test('같은 ID를 가진 장치가 두 대면 ID 겹침으로 알린다', () => {
  const w = world();
  for (let i = 0; i < 6; i++) {
    w.status(7, { mac: '24:6f:28:aa:aa:aa' });
    w.clock.t += 1000;
    w.status(7, { mac: '8c:aa:b5:bb:bb:bb', chip: 2 });
    w.clock.t += 1000;
  }
  assert.equal(w.row(7).status, 'dup');
  // 한 대를 끄면 풀린다
  for (let i = 0; i < 5; i++) { w.clock.t += 2000; w.status(7, { mac: '24:6f:28:aa:aa:aa' }); }
  assert.equal(w.row(7).status, 'ok');
  // 고장 난 장치를 같은 ID의 다른 기기로 바꿔 차는 것은 겹침이 아니다
  w.clock.t += 20000;
  w.status(8, { mac: '24:6f:28:01:01:01' });
  w.clock.t += 9000;
  w.status(8, { mac: '24:6f:28:02:02:02' });
  assert.equal(w.row(8).status, 'ok');
});

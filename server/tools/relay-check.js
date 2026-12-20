'use strict';
// 중계 ESP32 연결 확인: 예시 상태를 0.1초마다 보내고 응답을 보여준다. Ctrl+C로 끝낸다.
// node tools/relay-check.js [포트] [--fake]
const { RelayLink } = require('../src/device/relay-link');
const { SCREEN } = require('../src/device/protocol');

const args = process.argv.slice(2);
const fake = args.includes('--fake');
const path = args.find((a) => !a.startsWith('--')) ?? process.env.RELAY_PORT ?? null;
const transport = fake ? require('../src/device/fake-relay').fakeTransport() : require('../src/device/serial-transport');

const link = new RelayLink({ transport, path: fake ? null : path });
const say = (text) => console.log(`${new Date().toLocaleTimeString('ko-KR', { hour12: false })}  ${text}`);

link.on('log', say);
link.on('connected', (i) => say(`연결됨  ${i.path}  펌웨어 ${i.firmware}  채널 ${i.channel}  MAC ${i.mac}`));
link.on('disconnected', (reason) => say(`끊김  ${reason}`));
link.on('alive', (s) => say(`정상  켜진 시간 ${s.uptimeSec}초  받은 신호 ${s.framesOk}  오류 ${s.crcErrors + s.serverCrcErrors}  무선 실패 ${s.sendFails}`));
link.on('wrist', (m) => say(`손목 장치  ${m.mac}  신호 ${m.rssi}dBm  종류 ${m.type}  ${m.data.toString('hex')}`));

const devices = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, screen: SCREEN.IDLE }));
setInterval(() => link.sendState({ remainSec: 0, devices }), 100);
process.on('SIGINT', async () => {
  await link.stop();
  process.exit(0);
});
link.start();

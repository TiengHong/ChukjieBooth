'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const P = require('../src/device/protocol');
const { RelayLink } = require('../src/device/relay-link');
const { fakeTransport } = require('../src/device/fake-relay');

const fast = { helloEveryMs: 20, helloTimeoutMs: 150, aliveTimeoutMs: 150, retryMs: 20 };
const twelve = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, cardId: 1, screen: P.SCREEN.FIGHT, hp: 756, hpPercent: 43, hitCount: 5, tile: 3, vibePattern: 2, vibeSeq: 9 }));

test('CRC가 표준 값과 같다', () => assert.equal(P.crc16(Buffer.from('123456789')), 0x29b1));

test('12명 상태는 118바이트이고 값이 제자리에 들어간다', () => {
  const frame = P.encodeFrame(P.TYPE.STATE, 7, P.encodeState({ remainSec: 108, devices: twelve }));
  assert.equal(frame.length, 118);
  const [{ payload, seq }] = new P.FrameParser().push(frame);
  assert.equal(seq, 7);
  assert.equal(payload.readUInt16LE(0), 108);
  assert.deepEqual([...payload.subarray(3, 12)], [1, 1, 3, 756 & 255, 756 >> 8, 43, 5, 3, 0x92]);
});

test('한 바이트씩 오거나 부팅 글자가 섞여도 읽는다', () => {
  const parser = new P.FrameParser();
  const bytes = Buffer.concat([Buffer.from('ets Jul 29\r\n\xaa', 'latin1'), P.encodeFrame(2, 1), Buffer.from('rst:0x1'), P.encodeFrame(3, 2, Buffer.from([0xaa, 0x55]))]);
  const got = [];
  for (const b of bytes) got.push(...parser.push(Buffer.from([b])));
  assert.deepEqual(got.map((f) => f.type), [2, 3]);
});

test('깨진 묶음은 버리고 다음 묶음부터 읽는다', () => {
  const bad = P.encodeFrame(1, 1, Buffer.from([1, 2, 3]));
  bad[6] ^= 0xff;
  const parser = new P.FrameParser();
  assert.deepEqual(parser.push(Buffer.concat([bad, P.encodeFrame(2, 2)])).map((f) => f.type), [2]);
  assert.equal(parser.crcErrors, 1);
});

test('연결되면 상태가 전달된다', async () => {
  const transport = fakeTransport({ aliveMs: 30 });
  const link = new RelayLink({ transport, ...fast });
  assert.equal(link.sendState({ devices: twelve }), false);
  link.start();
  const [info] = await once(link, 'connected');
  assert.equal(info.path, 'FAKE');
  assert.equal(link.sendState({ devices: twelve }), true);
  await once(link, 'alive');
  assert.equal(transport.opened[0].states.length, 1);
  await link.stop();
});

test('USB가 빠지면 알리고 스스로 다시 붙는다', async () => {
  const transport = fakeTransport({ aliveMs: 30 });
  const link = new RelayLink({ transport, ...fast });
  link.start();
  await once(link, 'connected');
  const gone = once(link, 'disconnected');
  transport.opened[0].destroy();
  assert.match((await gone)[0], /USB/);
  assert.equal(link.connected, false);
  await once(link, 'connected');
  assert.equal(transport.opened.length, 2);
  await link.stop();
});

test('중계기가 멈추면 끊김으로 본다', async () => {
  const transport = fakeTransport({ aliveMs: 30 });
  const link = new RelayLink({ transport, ...fast });
  link.start();
  await once(link, 'connected');
  transport.opened[0].silent = true;
  assert.match((await once(link, 'disconnected'))[0], /멈췄/);
  await link.stop();
});

test('신호 버전이 다르면 연결하지 않는다', async () => {
  const link = new RelayLink({ transport: fakeTransport({ protocol: 99 }), ...fast });
  link.start();
  assert.match((await once(link, 'log'))[0], /버전/);
  assert.equal(link.connected, false);
  await link.stop();
});

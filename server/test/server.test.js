'use strict';
// 서버를 실제로 켜고 웹소켓으로 화면 5개(블루, 레드, 관리자 2, TV)를 흉내 낸다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const WebSocket = require('ws');
const { start } = require('../src/main');
const settings = require('../defaults/settings.json');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'chukjie-'));
const boot = (dataDir = tmp()) => start({ port: 0, dataDir, quiet: true, saveMs: 50 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function screen(port, hello) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const s = { state: {}, fulls: 0, messages: 0, ws };
  const waiting = new Map();
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    s.messages++;
    if (m.t === 'full') { s.state = m.d; s.fulls++; }
    else if (m.t === 'd') Object.assign(s.state, m.d);
    else if (m.t === 'ack') waiting.get(m.id)?.shift()?.(m);
  });
  await new Promise((done) => ws.once('open', done));
  s.hello = (h) => ws.send(JSON.stringify({ t: 'hello', ...h }));
  s.raw = (c, a, id) => new Promise((done) => { waiting.set(id, [...(waiting.get(id) ?? []), done]); ws.send(JSON.stringify({ t: 'cmd', id, c, a })); });
  s.cmd = (c, a = {}) => s.raw(c, a, crypto.randomUUID());
  s.ok = async (c, a) => { const r = await s.cmd(c, a); assert.equal(r.ok, true, `${c}: ${r.reason}`); return r.data; };
  s.until = async (fn, what = '') => { for (let i = 0; i < 100; i++) { if (fn(s.state)) return; await sleep(30); } assert.fail(`기다리다 끝남: ${what}`); };
  s.hello(hello);
  await s.until((st) => st.phase, 'full');
  return s;
}

async function table(app) {
  const guest = await screen(app.port, { role: 'guest' });
  const { token } = await guest.ok('pin.set', { pin: '2580' });
  const blue = await screen(app.port, { role: 'player', team: 'blue' });
  const red = await screen(app.port, { role: 'player', team: 'red' });
  const adminBlue = await screen(app.port, { role: 'admin', team: 'blue', token });
  const adminRed = await screen(app.port, { role: 'admin', team: 'red', token });
  const tv = await screen(app.port, { role: 'tv' });
  return { guest, token, blue, red, adminBlue, adminRed, tv, all: [guest, blue, red, adminBlue, adminRed, tv] };
}
const done = async (app, t) => { for (const s of t.all) s.ws.close(); await app.close(); };

// 준비부터 전투 시작까지
async function toBattle(app, t) {
  await t.blue.ok('ready');
  await t.red.ok('ready');
  await t.blue.until((s) => s.phase === 'draft', '드래프트');
  for (let r = 1; r <= settings.draftRounds; r++) {
    await t.blue.until((s) => s.my.draft?.round === r && s.my.draft.options, `블루 ${r}번째`);
    await t.red.until((s) => s.my.draft?.round === r && s.my.draft.options, `레드 ${r}번째`);
    assert.equal(JSON.stringify(t.red.state).includes('"choice"'), false);
    await t.blue.ok('pick', { card: t.blue.state.my.draft.options[0] });
    await t.red.ok('pick', { card: t.red.state.my.draft.options[1] });
  }
  await t.tv.until((s) => s.phase === 'ready', '전투 준비');
  await t.adminBlue.ok('deploy', { on: true });
  await t.adminRed.ok('deploy', { on: true });
  await t.tv.until((s) => s.phase === 'battle', '전투');
}
// 시험하기 쉽게 손패를 정해 준다
const deal = (app, team, hand) => Object.assign(app.engine.state.teams[team], { hand: [...hand], elixir: 10 });

test('화면에 필요한 파일만 열린다', async () => {
  const app = await boot();
  const get = (url) => fetch(`http://127.0.0.1:${app.port}${url}`);
  for (const url of ['/', '/blue', '/red/battle', '/admin/cards', '/tv', '/devices']) {
    const r = await get(url);
    assert.deepEqual([r.status, r.headers.get('content-type'), r.headers.get('cache-control')], [200, 'text/html; charset=utf-8', 'no-cache'], url);
  }
  for (const url of ['/app.js', '/net.js', '/vendor/preact.module.js', '/screens/battle.js']) {
    const r = await get(url);
    assert.deepEqual([r.status, r.headers.get('content-type'), r.headers.get('cache-control')], [200, 'text/javascript; charset=utf-8', 'no-cache'], url);
  }
  assert.equal((await get('/clas10RoyaleLogo.png')).headers.get('content-type'), 'image/png');
  const guest = await screen(app.port, { role: 'guest' });
  assert.match(guest.state.build, /^[0-9a-f]{12}$/); // 화면 파일이 바뀌면 달라지는 값. 열려 있던 화면이 이것을 보고 새로 고친다
  assert.match(await (await get('/manifest.json')).text(), /"display": "standalone"/);
  await guest.ok('pin.set', { pin: '1234' });
  for (const url of ['/server.js', '/auth.json', '/data/auth.json', '/photos/../auth.json', '/photos/%2e%2e/auth.json', '/..%2fserver/src/main.js', '/../server/data/auth.json', '/src/main.js', '/state.json', '/blue/nope', '/vendor/../../server/package.json']) {
    assert.equal((await get(url)).status, 404, url);
  }
  guest.ws.close();
  await app.close();
});

test('PIN: 처음에 정하고, 해시로 저장하고, 5번 틀리면 잠긴다', async () => {
  const dir = tmp();
  const app = await boot(dir);
  const g = await screen(app.port, { role: 'admin', token: 'guess' });
  assert.deepEqual([g.state.auth.admin, g.state.auth.pinSet], [false, false]);
  assert.match((await g.cmd('pause', { on: true })).reason, /로그인/);
  assert.match((await g.cmd('pin.set', { pin: '12' })).reason, /4자리/);
  const { token } = await g.ok('pin.set', { pin: '4821' });
  assert.match((await g.cmd('pin.set', { pin: '0000' })).reason, /이미/);
  const saved = fs.readFileSync(path.join(dir, 'auth.json'), 'utf8');
  assert.ok(!saved.includes('4821') && !saved.includes(token));
  for (let i = 1; i <= 4; i++) assert.match((await g.cmd('pin.login', { pin: '0000' })).reason, new RegExp(`${i}/5`));
  assert.match((await g.cmd('pin.login', { pin: '0000' })).reason, /1분/);
  assert.match((await g.cmd('pin.login', { pin: '4821' })).reason, /초 뒤/); // 잠긴 동안은 맞아도 안 된다
  await g.until((s) => s.auth.lock > 0, '잠금 표시');
  g.hello({ role: 'admin', team: 'blue', token });
  await g.until((s) => s.auth.admin && s.adm, '관리자');
  assert.equal(fs.readdirSync(path.join(dir, 'log')).some((f) => fs.readFileSync(path.join(dir, 'log', f), 'utf8').includes('4821')), false);
  g.ws.close();
  await app.close();
});

test('한 판: 준비 → 드래프트 → 전투 → 결과 → 대기', async () => {
  const app = await boot();
  const t = await table(app);
  await t.blue.until((s) => s.devices.ok === settings.deviceCount, '가짜 장치 모두 연결');
  assert.equal(t.blue.state.online.red, true);
  await toBattle(app, t);
  assert.equal(t.blue.state.my.deck.length, 8);
  assert.equal(t.tv.state.my, undefined); // TV에는 손패가 가지 않는다
  assert.equal(JSON.stringify(t.red.state).includes(JSON.stringify(t.blue.state.my.hand)), false);

  deal(app, 'blue', ['archer', 'knight', 'log', 'fireball']);
  deal(app, 'red', ['babydragon', 'pekka', 'arrows', 'tesla']);
  await t.blue.ok('play', { card: 'archer', tile: 'B3' });
  await t.red.ok('play', { card: 'babydragon', tile: 'B4' });
  app.engine.state.teams.red.elixir = 10;
  assert.match((await t.red.cmd('play', { card: 'pekka', tile: 'A2' })).reason, /자기 진영/);
  await t.tv.until((s) => s.units.length === 2 && s.units.every((u) => u.st === 'moving'), '이동 중');
  // 아처는 손목 버튼으로(먼저 나와 1번 장치가 맡았다), 베이비드래곤은 관리자가 대신 도착 처리
  await t.adminBlue.ok('dev.fake', { dev: 1, action: 'press' });
  const dragon = t.tv.state.units.find((u) => u.card === 'babydragon');
  await t.adminRed.ok('arrive', { ref: dragon.ref });
  await t.tv.until((s) => s.units.every((u) => u.st === 'fight'), '도착');
  const archer = t.tv.state.units.find((u) => u.card === 'archer');

  // 권한: 플레이어는 공격을 켤 수 없고, 관리자는 자기 담당 팀이 받는 공격만 다룬다
  assert.match((await t.blue.cmd('attack', { a: archer.ref, t: dragon.ref, on: true })).reason, /관리자/);
  assert.match((await t.adminBlue.cmd('attack', { a: archer.ref, t: dragon.ref, on: true })).reason, /공격받을 수 없는/);
  assert.match((await t.tv.cmd('play', { card: 'knight', tile: 'A1' })).reason, /플레이어/);
  await t.adminRed.ok('attack', { a: archer.ref, t: dragon.ref, on: true }); // 아처가 베이비드래곤을 공격
  await t.tv.until((s) => s.units.find((u) => u.card === 'babydragon').hp === 1152 - 224, '아처의 첫 타격');
  const row = t.adminRed.state.adm.rows.find((r) => r.ref === dragon.ref);
  assert.deepEqual(row.atk.map((a) => [a.name, a.on]), [['아처', true], ['타워', false]]);

  // 같은 id의 명령은 한 번만 처리한다
  app.engine.state.teams.red.hand[2] = 'arrows';
  await t.red.ok('play', { card: 'arrows', tile: 'B3' });
  await t.adminBlue.until((s) => s.adm.rows.find((r) => r.ref === archer.ref).spell.length === 1, '마법 버튼');
  const { sid } = t.adminBlue.state.adm.rows.find((r) => r.ref === archer.ref).spell[0];
  const [a, b] = await Promise.all([t.adminBlue.raw('spell', { sid, t: 't:blue:king' }, 'same-id'), t.adminBlue.raw('spell', { sid, t: 't:blue:king' }, 'same-id')]);
  assert.deepEqual([a.ok, b.ok], [true, true]);
  await sleep(1200);
  assert.equal(t.tv.state.towers.blue.king.hp, settings.towers.kingHp - 25 * 3);

  // 충전 시간, 일시정지, 되돌리기
  await t.adminRed.ok('charge', { sec: 2.5 });
  await t.adminBlue.until((s) => s.adm.chargeSec === 2.5, '충전 시간이 다른 관리자에게도');
  await t.adminBlue.ok('pause', { on: true });
  await t.blue.until((s) => s.paused, '일시정지');
  const frozen = t.tv.state.time;
  await sleep(1300);
  assert.equal(t.tv.state.time, frozen);
  await t.adminRed.ok('pause', { on: false });
  assert.match((await t.adminRed.ok('undo')).label, /아처 → 베이비드래곤/);

  // 왕 타워가 무너지면 결과로
  app.engine.state.towers.red.king.hp = 100;
  await t.adminRed.ok('attack', { a: archer.ref, t: 't:red:king', on: true });
  await t.blue.until((s) => s.phase === 'result', '결과');
  assert.deepEqual([t.red.state.result.winner, t.red.state.result.crowns.blue, t.tv.state.tally.blue], ['blue', 3, 1]);
  await t.blue.ok('confirm');
  await t.red.ok('confirm');
  await t.tv.until((s) => s.phase === 'lobby', '대기');
  assert.equal(t.blue.fulls, 1); // 전체 상태는 접속 직후 한 번, 그 뒤는 바뀐 값만
  await done(app, t);
});

test('전투 중 서버가 꺼졌다 켜지면 일시정지 상태로 이어간다', async () => {
  const dir = tmp();
  const app = await boot(dir);
  const t = await table(app);
  await toBattle(app, t);
  deal(app, 'blue', ['knight', 'archer', 'log', 'fireball']);
  await t.blue.ok('play', { card: 'knight', tile: 'C2' });
  await sleep(1300);
  // 강제 종료 흉내: 마무리 저장 없이 그때까지 디스크에 있던 파일만 가져간다
  const copy = tmp();
  fs.cpSync(dir, copy, { recursive: true });
  const before = JSON.parse(fs.readFileSync(path.join(copy, 'state.json'), 'utf8'));
  assert.equal(before.phase, 'battle');
  await done(app, t);

  const again = await boot(copy);
  const tv = await screen(again.port, { role: 'tv' });
  assert.deepEqual([tv.state.phase, tv.state.paused, tv.state.units[0].card, tv.state.units[0].tile], ['battle', true, 'knight', 'C2']);
  assert.match(tv.state.pauseReason, /다시 켜졌습니다/);
  assert.ok(Math.abs(tv.state.time - Math.ceil(before.timeLeft)) <= 1);
  const admin = await screen(again.port, { role: 'admin', team: 'blue', token: t.token }); // 로그인도 이어진다
  await admin.ok('pause', { on: false });
  const at = tv.state.time;
  await tv.until((s) => s.time < at, '시간이 다시 흐름');
  tv.ws.close(); admin.ws.close();
  await again.close();
});

test('사진과 스펙: 서버가 형식을 검사하고, 대기 중에만 바꾼다', async () => {
  const dir = tmp();
  const app = await boot(dir);
  const t = await table(app);
  const admin = await screen(app.port, { role: 'admin', token: t.token, page: 'cards' });
  const png = (w, h) => { const b = Buffer.alloc(64); Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(b); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b.toString('base64'); };
  assert.match((await t.blue.cmd('spec', { card: 'knight', values: { hp: 1 } })).reason, /로그인/);
  assert.match((await admin.cmd('spec', { card: 'knight', photo: Buffer.from('<script>alert(1)</script>'.repeat(4)).toString('base64') })).reason, /PNG, JPG, WebP/);
  assert.match((await admin.cmd('spec', { card: 'knight', photo: png(4000, 3000) })).reason, /이하/);
  assert.match((await admin.cmd('spec', { card: 'knight', values: { hp: 99999 }, photo: png(300, 400) })).reason, /HP/);
  await admin.ok('spec', { card: 'knight', values: { hp: 1800 }, photo: png(300, 400) });
  await t.tv.until((s) => s.cards.find((c) => c.id === 'knight').photo === '/photos/knight.png?v=1', '사진이 모든 화면에');
  assert.equal(t.tv.state.cards.find((c) => c.id === 'knight').fields.find((f) => f.key === 'hp').value, 1800);
  const got = await fetch(`http://127.0.0.1:${app.port}/photos/knight.png`);
  assert.deepEqual([got.status, got.headers.get('content-type')], [200, 'image/png']);
  await admin.ok('arena', { data: png(900, 700), k: 120 });
  await t.blue.until((s) => s.arena.src === '/photos/arena.png?v=1' && s.arena.k === 120, '경기장 사진');
  await t.blue.ok('ready');
  await t.red.ok('ready');
  assert.match((await admin.cmd('spec', { card: 'knight', values: { hp: 1700 } })).reason, /대기 중에만/);
  await admin.ok('end');
  await admin.ok('spec', { card: 'knight', photo: null });
  // JSON 파일로 캐릭터 추가: 관리자만, 틀리면 이유를 알려 주고, 지우면 사진도 지운다
  const file = JSON.stringify({ cards: [{ name: '마법사', elixir: 5, hp: 754, damage: 281, attackSec: 1.4, targets: 'all' }] });
  assert.match((await t.blue.cmd('cards.add', { text: file })).reason, /로그인/);
  assert.match((await admin.cmd('cards.add', { text: file.replace('754', '0') })).reason, /마법사.*hp/);
  assert.deepEqual((await admin.ok('cards.add', { text: file })), { added: 1, replaced: 0 });
  assert.match((await admin.ok('cards.example')).text, /"cards"/);
  await t.tv.until((s) => s.cards.some((c) => c.id === 'x1' && c.name === '마법사' && c.added && !('slot' in c)), '추가한 캐릭터가 모든 화면에');
  await admin.ok('cards.add', { text: file.replace('마법사', '지울 사람') });
  await admin.ok('spec', { card: 'x2', photo: png(300, 400) });
  await admin.ok('cards.remove', { card: 'x2' });
  assert.equal((await fetch(`http://127.0.0.1:${app.port}/photos/x2.png`)).status, 404);
  assert.match((await admin.cmd('cards.remove', { card: 'knight' })).reason, /추가한 캐릭터만/);
  assert.equal((await fetch(`http://127.0.0.1:${app.port}/photos/knight.png`)).status, 404);
  admin.ws.close();
  await done(app, t);
  const again = await boot(dir); // 바꾼 스펙과 경기장 사진은 다시 켜도 남는다
  const tv = await screen(again.port, { role: 'tv' });
  assert.equal(tv.state.cards.find((c) => c.id === 'knight').fields.find((f) => f.key === 'hp').value, 1800);
  assert.equal(tv.state.arena.k, 120);
  assert.deepEqual(tv.state.cards.filter((c) => c.added).map((c) => [c.id, c.name]), [['x1', '마법사']]);
  tv.ws.close();
  await again.close();
});

test('손목 장치 관리: 끊김, 찾기, 자동 배정, 다른 장치로 옮기기', async () => {
  const app = await boot();
  const t = await table(app);
  const dev = await screen(app.port, { role: 'admin', token: t.token, page: 'devices' });
  await dev.until((s) => s.devs.list.length === settings.deviceCount && s.devs.list.every((d) => d.status === 'ok' && d.fake && d.name === null), '모두 연결');
  assert.deepEqual([dev.state.devs.relay.mode, dev.state.devices], ['fake', { ok: settings.deviceCount, total: settings.deviceCount }]);
  await dev.ok('dev.find', { dev: 3 });
  await dev.until((s) => s.devs.list[2].vibe === 6, '찾기 진동');
  // 꺼진 장치는 건너뛰고, 쉬고 있는 다음 장치가 캐릭터를 맡는다
  await dev.ok('dev.fake', { dev: 1, action: 'power' });
  app.wrists.devs.get(1).seen = -1e9;
  await dev.until((s) => s.devs.list[0].status === 'lost' && s.adm.dev[0] === 'lost', '끊김');
  await toBattle(app, t);
  deal(app, 'blue', ['knight', 'goblinbarrel', 'log', 'arrows']);
  await t.blue.ok('play', { card: 'knight', tile: 'A1' });
  await dev.until((s) => s.devs.list[1].name === '기사' && s.devs.list[1].team === 'blue' && s.devs.list[1].st === 'moving' && s.devs.list[1].sent.screen === 2, '2번 장치가 기사를 맡음');
  await t.adminBlue.until((s) => s.adm.rows.some((r) => r.card === 'knight' && r.dev === 2), '관리자 화면에 장치 ID');
  assert.match((await dev.cmd('dev.move', { dev: 5 })).reason, /맡고 있는 장치가 아닙니다/);
  assert.deepEqual(await dev.ok('dev.move', { dev: 2 }), { dev: 3 });
  await dev.until((s) => s.devs.list[2].name === '기사' && s.devs.list[1].name === null && s.devs.list[2].shown?.screen === 2, '3번 장치로 옮김');
  await dev.ok('dev.fake', { dev: 3, action: 'press' });
  await dev.until((s) => s.devs.list[2].st === 'fight', '도착 버튼');
  // 고블린통은 상대 진영에 놓을 수 있다
  assert.equal(t.blue.state.cards.find((c) => c.id === 'goblinbarrel').anywhere, true);
  await t.blue.ok('play', { card: 'goblinbarrel', tile: 'C5' });
  await t.tv.until((s) => s.units.some((u) => u.card === 'goblinbarrel' && u.tile === 'C5'), '상대 진영의 고블린통');
  dev.ws.close();
  await done(app, t);
});

test('전투 중 담당 관리자 화면이 끊기면 스스로 멈춘다', async () => {
  const app = await boot();
  const t = await table(app);
  await toBattle(app, t);
  app.hub.settings = { ...app.hub.settings, adminLostSec: 0.3 };
  t.adminRed.ws.close();
  await t.tv.until((s) => s.paused && /레드팀 담당 관리자/.test(s.pauseReason), '자동 일시정지');
  await done(app, t);
});

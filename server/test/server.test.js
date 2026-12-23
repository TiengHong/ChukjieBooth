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
const { Engine } = require('../src/game/engine');
const { CardBook } = require('../src/game/cards');
const settings = require('../defaults/settings.json');
const defaults = require('../defaults/cards.json');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'chukjie-'));
// 시험에서는 이동 시간을 10초에서 2초로 줄인다. data 폴더에 settings.json을 두면 기본 설정을 덮어쓴다.
// custom 이 null 이면 기본 설정 그대로 켠다.
const MOVE = 2;
function boot(dataDir = tmp(), custom = { moveSec: MOVE }) {
  const file = path.join(dataDir, 'settings.json');
  if (custom && !fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(custom));
  return start({ port: 0, dataDir, quiet: true, saveMs: 50 });
}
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
  s.until = async (fn, what = '', tries = 100) => { for (let i = 0; i < tries; i++) { if (fn(s.state)) return; await sleep(30); } assert.fail(`기다리다 끝남: ${what}`); };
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
  for (const url of ['/', '/blue', '/red/battle', '/admin/cards', '/tv']) {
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
  for (const url of ['/server.js', '/auth.json', '/data/auth.json', '/photos/../auth.json', '/photos/%2e%2e/auth.json', '/..%2fserver/src/main.js', '/../server/data/auth.json', '/src/main.js', '/state.json', '/blue/nope', '/vendor/../../server/package.json', '/devices', '/screens/devices.js']) {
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
  assert.equal(t.blue.state.online.red, true);
  assert.equal('devices' in t.blue.state, false); // 손목 장치 상태는 더 보내지 않는다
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
  // 캐릭터는 이동 중으로 나오고, 남은 초가 모든 화면에 간다. 이동 중에는 공격할 수 없다
  await t.tv.until((s) => s.units.length === 2 && s.units.every((u) => u.st === 'moving' && u.left >= 1 && u.left <= MOVE), '이동 중');
  const dragon = t.tv.state.units.find((u) => u.card === 'babydragon');
  const archer = t.tv.state.units.find((u) => u.card === 'archer');
  assert.deepEqual(Object.keys(dragon).sort(), ['card', 'hp', 'left', 'max', 'ref', 'st', 'team', 'tile']);
  assert.match((await t.adminRed.cmd('attack', { a: archer.ref, t: dragon.ref, on: true })).reason, /공격받을 수 없는/);
  // 도착 버튼도, 관리자의 도착 처리도 없다. 이동 시간이 지나면 스스로 도착한다
  for (const c of ['arrive', 'recall', 'dev.find', 'dev.resend', 'dev.move', 'dev.arrive', 'dev.fake']) assert.match((await t.adminRed.cmd(c, { ref: dragon.ref, dev: 1 })).reason, /없는 명령/, c);
  await t.tv.until((s) => s.units.every((u) => u.st === 'fight' && u.left === 0), '도착', 300);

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
  const app = await boot(dir, { moveSec: 5 });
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
  const knight = tv.state.units[0];
  assert.deepEqual([tv.state.phase, tv.state.paused, knight.card, knight.tile, knight.st], ['battle', true, 'knight', 'C2', 'moving']);
  assert.ok(knight.left >= 3 && knight.left <= 4, `남은 이동 시간 ${knight.left}`); // 5초 가운데 1.3초쯤 지났다
  assert.match(tv.state.pauseReason, /다시 켜졌습니다/);
  assert.ok(Math.abs(tv.state.time - Math.ceil(before.timeLeft)) <= 1);
  await sleep(400);
  assert.equal(tv.state.units[0].left, knight.left); // 멈춰 있는 동안에는 이동 시간도 흐르지 않는다
  const admin = await screen(again.port, { role: 'admin', team: 'blue', token: t.token }); // 로그인도 이어진다
  await admin.ok('pause', { on: false });
  const at = tv.state.time;
  await tv.until((s) => s.time < at, '시간이 다시 흐름');
  await tv.until((s) => s.units[0].left < knight.left, '이동 시간이 다시 흐름');
  tv.ws.close(); admin.ws.close();
  await again.close();
});

test('사진과 스펙: 서버가 형식을 검사하고, 대기 중에만 바꾼다', async () => {
  const dir = tmp();
  const app = await boot(dir);
  const t = await table(app);
  const admin = await screen(app.port, { role: 'admin', token: t.token });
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
  await t.tv.until((s) => s.cards.some((c) => c.id === 'x1' && c.name === '마법사' && c.added && !('slot' in c) && !('no' in c)), '추가한 캐릭터가 모든 화면에');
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

test('출격 취소는 그 팀 담당 관리자만, 이동 중일 때만. 고블린통은 상대 진영에 놓는다', async () => {
  const app = await boot();
  const t = await table(app);
  await toBattle(app, t);
  deal(app, 'blue', ['knight', 'goblinbarrel', 'log', 'arrows']);
  await t.blue.ok('play', { card: 'knight', tile: 'A1' });
  await t.adminBlue.until((s) => s.adm.rows.some((r) => r.card === 'knight' && r.st === 'moving' && r.left >= 1 && r.left <= MOVE), '관리자 화면에 이동 중과 남은 초');
  const knight = t.adminBlue.state.adm.rows.find((r) => r.card === 'knight');
  assert.deepEqual(['dev' in knight, 'late' in knight, 'back' in t.adminBlue.state.adm, 'dev' in t.adminBlue.state.adm], [false, false, false, false]);
  assert.match((await t.blue.cmd('cancel', { ref: knight.ref })).reason, /로그인/);
  assert.match((await t.adminRed.cmd('cancel', { ref: knight.ref })).reason, /우리 팀/);
  await t.adminBlue.ok('cancel', { ref: knight.ref });
  await t.tv.until((s) => s.units.length === 0, '출격 취소');
  // 고블린통은 상대 진영에 놓을 수 있다. 도착한 뒤에는 출격을 취소할 수 없다
  assert.equal(t.blue.state.cards.find((c) => c.id === 'goblinbarrel').anywhere, true);
  app.engine.state.teams.blue.elixir = 10;
  await t.blue.ok('play', { card: 'goblinbarrel', tile: 'C5' });
  await t.tv.until((s) => s.units.some((u) => u.card === 'goblinbarrel' && u.tile === 'C5' && u.st === 'fight'), '상대 진영의 고블린통이 도착', 300);
  assert.match((await t.adminBlue.cmd('cancel', { ref: t.tv.state.units[0].ref })).reason, /이동 중인 캐릭터만/);
  await done(app, t);
});

test('엘릭서: 화면에 보이는 값으로 낼 수 있는 카드는 잠기지 않고 실제로도 나간다', async () => {
  const app = await boot();
  const t = await table(app);
  await toBattle(app, t);
  app.engine.state.chargeSec = 1e300; // 엘릭서가 더 차지 않게 세워 둔다
  deal(app, 'blue', ['knight', 'pekka', 'log', 'fireball']);
  app.engine.state.teams.blue.elixir = 2.9999999999999933; // 0.1초씩 더해 3이 됐을 때 실제로 나오는 값
  await t.blue.until((s) => s.my.elixir === 3 && s.my.hand[0]?.id === 'knight', '엘릭서 3.0');
  const why = '엘릭서가 부족합니다';
  assert.deepEqual(t.blue.state.my.hand.map((h) => [h.id, h.lock]), [['knight', null], ['pekka', why], ['log', null], ['fireball', why]]);
  assert.equal((await t.blue.cmd('play', { card: 'pekka', tile: 'B1' })).reason, why);
  await t.blue.ok('play', { card: 'knight', tile: 'A1' });
  await t.blue.until((s) => s.my.elixir === 0 && s.my.hand.every((h) => h.lock === why), '엘릭서 0');
  assert.equal(app.engine.state.teams.blue.elixir, 0);
  await done(app, t);
});

test('손목 장치를 쓰던 예전 저장본: 대기 중이면 전적만 남기고, 경기 중이면 처음부터 시작한다', async () => {
  const tally = { date: '2026-12-21', blue: 2, red: 1, games: 3 };
  const old = (change) => {
    const dir = tmp();
    const state = new Engine({ cards: new CardBook(defaults), settings }).state;
    Object.assign(state, { v: 2, rested: 9, tally, perf: { 1: { st: 'fight', uid: 5, team: 'blue', card: 'knight', at: 3 }, 2: { st: 'idle', at: 0 } } });
    state.units = [{ uid: 5, team: 'blue', card: 'knight', tile: 'A1', st: 'fight', dev: 1, hp: 100, max: 1766, swings: 0, hits: 0 }];
    change(state);
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state));
    return dir;
  };
  const dir = old((s) => delete s.v); // 맨 처음 형식에는 v 가 없었다
  const lobby = await boot(dir, null);
  let s = lobby.engine.state;
  assert.deepEqual([s.v, s.phase, s.tally, s.units, 'perf' in s, 'rested' in s], [3, 'lobby', tally, [], false, false]);
  assert.equal(lobby.engine.settings.moveSec, 10); // 설정 파일을 따로 두지 않으면 이동 시간은 10초다
  await lobby.close();
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.deepEqual([saved.v, 'perf' in saved, saved.tally], [3, false, tally]); // 저장 파일도 새 형식이 된다

  const battle = await boot(old((st) => Object.assign(st, { phase: 'battle' })), null);
  s = battle.engine.state;
  assert.deepEqual([s.v, s.phase, s.tally.games, s.units, 'perf' in s], [3, 'lobby', 0, [], false]);
  // 기본 설정(이동 10초)으로 한 판을 열어 카드를 내면 남은 초가 10부터 줄어든다
  const t = await table(battle);
  await toBattle(battle, t);
  deal(battle, 'blue', ['knight', 'archer', 'log', 'arrows']);
  await t.blue.ok('play', { card: 'knight', tile: 'A1' });
  await t.tv.until((st) => st.units[0]?.st === 'moving' && st.units[0].left === 10, 'TV에 남은 10초');
  await t.tv.until((st) => st.units[0].left === 9, '9초', 80);
  assert.equal(t.tv.state.units[0].st, 'moving');
  await done(battle, t);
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

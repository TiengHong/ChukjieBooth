'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Engine, Reject } = require('../src/game/engine');
const { CardBook } = require('../src/game/cards');
const settings = require('../defaults/settings.json');
const defaults = require('../defaults/cards.json');

const T = settings.towers;
const MOVE = settings.moveSec;
const book = () => new CardBook(defaults);
const make = (extra = {}) => new Engine({ cards: book(), settings, today: () => '2026-12-20', ...extra });

// 드래프트까지 마치고, 시험하기 쉽게 덱을 정해 준 뒤 전투를 시작한다
function battle(blue, red, extra) {
  const e = make(extra);
  e.ready('blue');
  e.ready('red');
  e.tick(settings.loadingSec + 0.01);
  while (e.state.phase === 'draft') {
    e.pick('blue', e.draftOptions('blue')[0]);
    e.pick('red', e.draftOptions('red')[0]);
  }
  const fill = (deck) => [...deck, 'log', 'arrows', 'fireball', 'earthquake', 'tesla', 'knight', 'archer', 'musketeer'].filter((c, i, a) => a.indexOf(c) === i).slice(0, 8);
  for (const [t, deck] of [['blue', fill(blue)], ['red', fill(red)]]) Object.assign(e.state.teams[t], { deck, hand: deck.slice(0, 4), queue: deck.slice(4), elixir: 10 });
  e.deploy('blue', true);
  e.deploy('red', true);
  return e;
}
// 카드를 내고, 이동 시간을 기다리지 않고 바로 도착시킨 뒤 그 캐릭터를 가리키는 이름을 돌려준다
function put(e, team, card, tile) {
  e.state.teams[team].elixir = 10;
  e.play(team, card, tile);
  const u = e.state.units.at(-1);
  Object.assign(u, { st: 'fight', left: 0 });
  return `u${u.uid}`;
}
const unit = (e, ref) => e.state.units.find((u) => `u${u.uid}` === ref);
const rejects = (fn, re) => assert.throws(fn, (err) => err instanceof Reject && re.test(err.message));
const run = (e, sec) => { for (let i = 0; i < Math.round(sec * 10); i++) e.tick(0.1); };

test('아처와 고블린은 합친 값이고 공격 시간은 그대로다', () => {
  const c = book();
  assert.deepEqual([c.get('archer').hp, c.get('archer').damage, c.get('archer').attackSec, c.get('archer').targets], [608, 224, 0.9, 'all']);
  assert.deepEqual([c.get('goblinbarrel').hp, c.get('goblinbarrel').damage, c.get('goblinbarrel').attackSec], [606, 375, 1.1]);
  const e = battle(['archer', 'goblinbarrel'], []);
  const a = put(e, 'blue', 'archer', 'A1');
  const g = put(e, 'blue', 'goblinbarrel', 'B1');
  assert.deepEqual([unit(e, a).hp, unit(e, g).hp], [608, 606]);
});

test('카드에 등장 문구가 없다', () => {
  for (const c of defaults.cards) assert.deepEqual(Object.keys(c).filter((k) => /line|quote|문구/.test(k)), []);
});

test('드래프트: 1인 2역은 함께 나오지 않고 각자 8장이 된다', () => {
  for (let i = 0; i < 30; i++) {
    const e = make();
    e.ready('blue');
    e.ready('red', true);
    assert.equal(e.state.phase, 'loading');
    e.tick(settings.loadingSec + 0.01);
    const pool = e.state.draft.pool;
    assert.equal(new Set(pool).size, 16);
    for (const [a, b] of settings.pairs) assert.ok(!(pool.includes(a) && pool.includes(b)));
    for (let r = 0; r < 4; r++) {
      const [mine, passed] = e.draftOptions('blue');
      e.pick('blue', mine);
      rejects(() => e.pick('blue', passed), /이미/);
      if (r < 3) e.pick('red', e.draftOptions('red')[1]);
      else e.tick(settings.draftSec + 0.01); // 레드는 시간 초과: 서버가 고른다
    }
    assert.equal(e.state.phase, 'ready');
    const { blue, red } = e.state.teams;
    assert.equal(blue.deck.length, 8);
    assert.equal(new Set([...blue.deck, ...red.deck]).size, 16);
    assert.deepEqual([blue.hand.length, blue.queue.length, blue.elixir], [4, 4, settings.startElixir]);
  }
});

test('전투는 양 팀 배치가 허용돼야 시작한다', () => {
  const e = make();
  e.ready('blue'); e.ready('red'); e.tick(9);
  for (let r = 0; r < 4; r++) e.tick(settings.draftSec + 0.01);
  assert.equal(e.state.phase, 'ready');
  e.deploy('blue', true);
  assert.equal(e.state.phase, 'ready');
  e.tick(5);
  assert.equal(e.state.timeLeft, settings.matchSec);
  e.deploy('red', true);
  assert.equal(e.state.phase, 'battle');
});

test('엘릭서: 4초에 1, 최대 10, 충전 시간은 양 팀에 똑같이', () => {
  const e = battle([], []);
  for (const t of ['blue', 'red']) e.state.teams[t].elixir = settings.startElixir;
  run(e, 8);
  assert.ok(Math.abs(e.state.teams.blue.elixir - 7) < 1e-6);
  e.setCharge(2);
  run(e, 2);
  assert.ok(Math.abs(e.state.teams.blue.elixir - 8) < 1e-6 && Math.abs(e.state.teams.red.elixir - 8) < 1e-6);
  run(e, 20);
  assert.equal(e.state.teams.red.elixir, settings.maxElixir);
  rejects(() => e.setCharge(0.5), /충전 시간/);
  rejects(() => e.setCharge(10.1), /충전 시간/);
});

test('엘릭서가 화면에 보이는 만큼 있으면 카드를 낼 수 있다 (더해 가며 생긴 끝자리 차이는 봐준다)', () => {
  const e = battle(['knight', 'archer'], []);
  const me = e.state.teams.blue;
  me.elixir = 0;
  run(e, 3 * settings.chargeSec); // 딱 3이어야 하지만 0.1초씩 더해 가면 2.9999999999999933처럼 끝자리가 모자란다
  assert.ok(Math.abs(me.elixir - 3) < 1e-9);
  assert.equal(e.blockReason('blue', 'knight'), null);
  me.elixir = 2.9999999999999933; // 실제로 나오는 값. 화면에는 3.0으로 보인다
  assert.equal(e.blockReason('blue', 'knight'), null);
  e.play('blue', 'knight', 'A1');
  assert.equal(me.elixir, 0); // 모자란 끝자리 때문에 0 아래로 내려가지 않는다
  me.elixir = 2.99; // 화면에 2.9로 보이면 정말 모자란 것이다
  assert.match(e.blockReason('blue', 'archer'), /엘릭서가 부족합니다/);
  rejects(() => e.play('blue', 'archer', 'B1'), /엘릭서가 부족합니다/);
  me.elixir = 3;
  assert.equal(e.blockReason('blue', 'archer'), null);
});

test('카드 내기: 손패 순환, 엘릭서 차감, 진영 검사', () => {
  const e = battle(['knight', 'archer', 'fireball', 'valkyrie', 'monk', 'prince'], []);
  const me = e.state.teams.blue;
  rejects(() => e.play('blue', 'monk', 'A1'), /손패/);
  rejects(() => e.play('blue', 'knight', 'A4'), /자기 진영/);
  rejects(() => e.play('blue', 'knight', 'E1'), /없는 칸/);
  e.play('blue', 'knight', 'C2');
  assert.equal(me.elixir, 7);
  assert.deepEqual(me.hand, ['monk', 'archer', 'fireball', 'valkyrie']);
  assert.equal(me.queue.at(-1), 'knight');
  e.play('blue', 'fireball', 'D6'); // 마법은 상대 진영에도
  assert.equal(me.elixir, 3);
  rejects(() => e.play('blue', 'monk', 'A1'), /엘릭서/);
  e.deploy('blue', false);
  assert.match(e.blockReason('blue', 'archer'), /배치/);
});

test('팀당 3명: 이동 중인 캐릭터도 센다', () => {
  const e = battle(['knight', 'archer', 'valkyrie', 'monk', 'prince'], []);
  for (const [c, tile] of [['knight', 'A1'], ['archer', 'B1'], ['valkyrie', 'C1']]) { e.state.teams.blue.elixir = 10; e.play('blue', c, tile); }
  assert.ok(e.state.units.every((u) => u.st === 'moving'));
  e.state.teams.blue.elixir = 10;
  assert.match(e.blockReason('blue', e.state.teams.blue.hand.find((c) => c === 'monk' || c === 'prince')), /3명/);
  assert.equal(e.blockReason('blue', 'log'), null); // 마법은 낼 수 있다
});

test('같은 캐릭터는 전장에 하나만 (두 팀 합쳐서). 죽으면 바로 다시 나올 수 있다', () => {
  const e = battle(['knight'], ['prince', 'knight']);
  const k = put(e, 'blue', 'knight', 'A1');
  e.state.teams.blue.hand[0] = 'knight';
  e.state.teams.blue.elixir = 10;
  assert.match(e.blockReason('blue', 'knight'), /아직 전장/);
  assert.match(e.blockReason('red', 'knight'), /아직 전장/); // 상대 팀도 못 낸다
  assert.equal(e.blockReason('blue', 'log'), null); // 마법은 낼 수 있다
  const prince = put(e, 'red', 'prince', 'A4');
  while (unit(e, k)) e.special('blue', prince, 'charge', k);
  assert.equal(e.blockReason('blue', 'knight'), null);
  e.play('blue', 'knight', 'B1');
  assert.deepEqual(e.state.units.map((u) => [u.card, u.tile, u.st]), [['prince', 'A4', 'fight'], ['knight', 'B1', 'moving']]);
});

test('이동 시간: 어떤 캐릭터든 10초 동안 이동하고, 그 시간이 지나면 스스로 도착한다', () => {
  assert.equal(MOVE, 10);
  // 카드마다 다르지 않다
  const units = book().list().filter((c) => c.kind === 'unit');
  assert.ok(units.length >= 14);
  for (const c of units) {
    const e = battle([c.id], []);
    e.play('blue', c.id, 'A1');
    assert.deepEqual([e.state.units[0].card, e.state.units[0].st, e.state.units[0].left], [c.id, 'moving', 10], c.name);
    run(e, 9.9);
    assert.equal(e.state.units[0].st, 'moving', c.name);
    run(e, 0.1);
    assert.deepEqual([e.state.units[0].st, e.state.units[0].left], ['fight', 0], c.name);
  }
  // 캐릭터마다 낸 때부터 따로 센다. 팀이 달라도 같다. 관리자 화면에는 남은 초가 올림으로 보인다
  const e = battle(['knight', 'archer'], ['valkyrie']);
  const seen = (team) => e.rowsFor(team).filter((r) => r.kind === 'unit').map((r) => [r.name, r.st, r.left]);
  e.play('blue', 'knight', 'A1');
  run(e, 4);
  e.play('blue', 'archer', 'B1');
  e.play('red', 'valkyrie', 'C4');
  assert.deepEqual(seen('blue'), [['기사', 'moving', 6], ['아처', 'moving', 10]]);
  assert.deepEqual(seen('red'), [['발키리', 'moving', 10]]);
  run(e, 5.5);
  assert.deepEqual(seen('blue'), [['기사', 'moving', 1], ['아처', 'moving', 5]]);
  run(e, 0.5);
  assert.deepEqual(seen('blue'), [['기사', 'fight', 0], ['아처', 'moving', 4]]);
  run(e, 4);
  assert.deepEqual([...seen('blue'), ...seen('red')], [['기사', 'fight', 0], ['아처', 'fight', 0], ['발키리', 'fight', 0]]);
});

test('이동 시간은 일시정지 중에는 흐르지 않고, 저장했다 되살려도, 서버가 느려져도 그대로 이어진다', () => {
  const e = battle(['knight'], []);
  e.play('blue', 'knight', 'A1');
  run(e, 3);
  e.pause(true, '시험');
  run(e, 30);
  assert.ok(Math.abs(e.state.units[0].left - 7) < 1e-6);
  const again = make({ state: JSON.parse(JSON.stringify(e.state)) });
  again.pause(false);
  again.tick(3.5); // 0.1초씩이 아니라 한꺼번에 지나가도 같다
  assert.equal(again.state.units[0].st, 'moving');
  assert.ok(Math.abs(again.state.units[0].left - 3.5) < 1e-6);
  again.tick(3.5);
  assert.deepEqual([again.state.units[0].st, again.state.units[0].left], ['fight', 0]);
});

test('출격 취소: 이동 중인 우리 팀 캐릭터만 전장에서 뺀다', () => {
  const e = battle(['knight', 'archer'], ['prince']);
  e.play('blue', 'knight', 'A1');
  const k = `u${e.state.units[0].uid}`;
  const p = put(e, 'red', 'prince', 'A4');
  rejects(() => e.cancel('red', k), /우리 팀 캐릭터가 아닙니다/);
  rejects(() => e.cancel('blue', 'u999'), /우리 팀 캐릭터가 아닙니다/);
  rejects(() => e.cancel('blue', 't:blue:king'), /우리 팀 캐릭터가 아닙니다/);
  rejects(() => e.cancel('red', p), /이동 중인 캐릭터만/); // 도착한 뒤에는 뺄 수 없다
  e.cancel('blue', k);
  assert.deepEqual(e.state.units.map((u) => u.card), ['prince']);
  // 뺀 캐릭터는 손패에 돌아오면 다시 낼 수 있다
  e.state.teams.blue.hand[0] = 'knight';
  e.state.teams.blue.elixir = 10;
  assert.equal(e.blockReason('blue', 'knight'), null);
});

test('손목 장치와 관련된 것은 남아 있지 않다', () => {
  for (const key of ['deviceCount', 'deviceLostSec', 'arriveWarnSec', 'dangerRatio', 'hitBuzzGapSec']) assert.equal(key in settings, false, key);
  for (const c of defaults.cards) assert.deepEqual(Object.keys(c).filter((k) => k === 'no' || k === 'slot'), [], c.name);
  const e = battle(['knight'], []);
  e.play('blue', 'knight', 'A1');
  assert.deepEqual([e.state.v, 'perf' in e.state, 'rested' in e.state, 'dev' in e.state.units[0]], [3, false, false, false]);
  for (const name of ['button', 'arrive', 'recall', 'moveDevice']) assert.equal(typeof e[name], 'undefined', name);
});

test('고블린통은 상대 진영에도 놓을 수 있고, 다른 캐릭터는 자기 진영에만 놓는다', () => {
  const e = battle(['goblinbarrel', 'knight'], []);
  e.play('blue', 'goblinbarrel', 'B5');
  assert.deepEqual([e.state.units[0].card, e.state.units[0].tile, e.state.units[0].st], ['goblinbarrel', 'B5', 'moving']);
  e.state.teams.blue.elixir = 10;
  rejects(() => e.play('blue', 'knight', 'B5'), /자기 진영/);
  const r = battle([], ['goblinbarrel']);
  r.play('red', 'goblinbarrel', 'C1');
  assert.equal(r.state.units[0].tile, 'C1');
  rejects(() => r.play('red', 'log', 'Z9'), /없는 칸/);
});

test('이동 중에는 공격하지도 공격받지도 않는다. 도착하면 된다', () => {
  const e = battle(['knight'], ['pekka', 'arrows']);
  e.play('blue', 'knight', 'A3');
  const k = `u${e.state.units[0].uid}`;
  const p = put(e, 'red', 'pekka', 'A4');
  rejects(() => e.attack('blue', p, k, true), /공격받을 수 없는/);
  rejects(() => e.attack('red', k, p, true), /공격할 수 없는/);
  e.state.teams.red.elixir = 10;
  e.play('red', 'arrows', 'A3');
  rejects(() => e.spellHit('blue', e.state.spells[0].sid, k), /맞을 수 없는/); // 마법도 맞지 않는다
  const row = e.rowsFor('blue').find((r) => r.ref === k);
  assert.deepEqual([row.st, row.atk, row.sp, row.spell], ['moving', [], [], []]); // 관리자 화면에 공격 버튼이 없다
  run(e, MOVE);
  e.attack('blue', p, k, true);
  e.attack('red', k, p, true);
  assert.equal(e.state.links.length, 2);
});

test('공격 대상 규칙: 아처는 베이비드래곤을 공격할 수 있다', () => {
  const e = battle(['archer', 'knight', 'hog', 'tesla'], ['babydragon', 'giant']);
  const archer = put(e, 'blue', 'archer', 'A3');
  const knight = put(e, 'blue', 'knight', 'B3');
  const hog = put(e, 'blue', 'hog', 'C3');
  const dragon = put(e, 'red', 'babydragon', 'A4');
  e.attack('red', archer, dragon, true);
  run(e, 0.9);
  assert.equal(unit(e, dragon).hp, 1152 - 224);
  rejects(() => e.attack('red', knight, dragon, true), /공격할 수 없습니다/);
  rejects(() => e.attack('red', hog, dragon, true), /공격할 수 없습니다/);
  e.attack('red', hog, 't:red:a', true);
  e.attack('red', knight, 't:red:king', true);
  rejects(() => e.attack('blue', 'T:red', 't:blue:a', true), /공격할 수 없습니다/);
  e.attack('blue', 'T:red', knight, true); // 타워는 캐릭터를 공격한다
  rejects(() => e.attack('blue', archer, knight, true), /지금 공격할 수 없는/); // 같은 팀
  const rows = e.rowsFor('red');
  assert.deepEqual(rows.find((r) => r.ref === dragon).atk.map((a) => a.name), ['아처', '타워']);
  assert.deepEqual(rows.find((r) => r.tower === 'king').atk.map((a) => a.name), ['아처', '기사', '호그라이더']);
});

test('한 대씩: 첫 타격은 공격 시간이 지난 뒤, 한 명만 때리는 캐릭터는 대상이 바뀐다', () => {
  const e = battle(['knight', 'valkyrie'], ['minipekka', 'pekka', 'prince']);
  const k = put(e, 'blue', 'knight', 'A3');
  const v = put(e, 'blue', 'valkyrie', 'B3');
  const m = put(e, 'red', 'minipekka', 'A4');
  const p = put(e, 'red', 'prince', 'B4');
  e.attack('blue', m, k, true);
  run(e, 1.5);
  assert.equal(unit(e, k).hp, 1766);
  run(e, 0.1);
  assert.equal(unit(e, k).hp, 1766 - 755);
  e.attack('blue', m, v, true); // 미니페카는 한 명만: 기사 공격이 꺼진다
  assert.deepEqual(e.state.links.map((l) => l.t), [v]);
  e.attack('red', v, m, true); // 발키리는 광역: 둘 다 켜진다
  e.attack('red', v, p, true);
  assert.equal(e.state.links.filter((l) => l.a === v).length, 2);
  run(e, 1.5);
  assert.deepEqual([unit(e, m).hp, unit(e, p).hp], [1390 - 266, 1920 - 266]);
});

test('수도승의 세 번째 타격은 자동으로 422', () => {
  const e = battle(['monk'], ['giant']);
  const monk = put(e, 'blue', 'monk', 'A3');
  const g = put(e, 'red', 'giant', 'A4');
  e.attack('red', monk, g, true);
  run(e, 2.4);
  assert.equal(unit(e, g).hp, 3968 - 140 - 140 - 422);
});

test('같은 순간의 피해는 한꺼번에: 서로 동시에 쓰러진다', () => {
  const e = battle(['knight'], ['prince']);
  const k = put(e, 'blue', 'knight', 'A3');
  const p = put(e, 'red', 'prince', 'A4');
  unit(e, k).hp = 100;
  unit(e, p).hp = 100;
  e.attack('blue', p, k, true);
  e.attack('red', k, p, true);
  e.state.links.forEach((l) => (l.cd = 0.1));
  e.tick(0.1);
  assert.equal(e.state.units.length, 0);
  assert.equal(e.state.links.length, 0);
});

test('특수 공격과 마법은 관리자가 누른 대상에 들어간다', () => {
  const e = battle(['knight', 'archer'], ['megaknight', 'arrows', 'earthquake', 'log']);
  const k = put(e, 'blue', 'knight', 'A3');
  const mk = put(e, 'red', 'megaknight', 'A4');
  e.special('blue', mk, 'jump', k);
  assert.equal(unit(e, k).hp, 1766 - 537);
  e.play('red', 'arrows', 'A3');
  const sid = e.state.spells[0].sid;
  assert.deepEqual(e.rowsFor('blue').find((r) => r.ref === k).spell.map((s) => s.label), ['화살']);
  e.spellHit('blue', sid, k);
  assert.equal(unit(e, k).hp, 1766 - 537 - 122); // 첫 번째
  rejects(() => e.spellHit('blue', sid, k), /이미/);
  run(e, 1);
  assert.equal(unit(e, k).hp, 1766 - 537 - 122 * 3); // 세 번에 나눠
  e.spellHit('blue', sid, 't:blue:king');
  run(e, 1);
  assert.equal(e.state.towers.blue.king.hp, T.kingHp - 25 * 3);
  run(e, settings.spellWindowSec);
  rejects(() => e.spellHit('blue', sid, 't:blue:a'), /끝난/);
});

test('지진은 공중에 안 들어가고 건물에는 283씩, 바바리안 통은 타워와 공중에 피해가 없고 지상 캐릭터에 215를 준다', () => {
  const e = battle(['babydragon', 'tesla', 'knight'], ['earthquake', 'barbbarrel']);
  const d = put(e, 'blue', 'babydragon', 'A3');
  e.state.teams.blue.elixir = 10;
  e.play('blue', 'tesla', 'B2');
  const tesla = `b${e.state.buildings[0].uid}`;
  e.play('red', 'earthquake', 'B2');
  const sid = e.state.spells[0].sid;
  rejects(() => e.spellHit('blue', sid, d), /피해를 주지/);
  const before = e.state.buildings[0].hp;
  e.spellHit('blue', sid, tesla);
  assert.equal(e.state.buildings[0].hp, before - 283);
  const k = put(e, 'blue', 'knight', 'C3');
  e.play('red', 'barbbarrel', 'C3');
  const barrel = e.state.spells.at(-1).sid;
  rejects(() => e.spellHit('blue', barrel, 't:blue:a'), /피해를 주지/);
  rejects(() => e.spellHit('blue', barrel, d), /피해를 주지/);
  e.spellHit('blue', barrel, k);
  assert.equal(unit(e, k).hp, 1766 - 215);
  assert.deepEqual(e.state.units.map((u) => u.card), ['babydragon', 'knight']); // 통에서 아무도 나오지 않는다
});

test('바바리안은 없다. 바바리안 통은 피해만 주는 주문이라 캐릭터 3명이 차 있어도 낼 수 있다', () => {
  const c = book();
  assert.equal(c.get('barbarian'), undefined);
  assert.equal(c.list().length, 21);
  assert.deepEqual(c.list().filter((x) => x.kind === 'summon' || x.summon !== undefined).map((x) => x.id), []); // 소환되는 캐릭터가 없다
  const b = c.get('barbbarrel');
  assert.deepEqual([b.kind, b.elixir, b.damage, b.towerDamage, b.waves, b.hits], ['spell', 2, 215, 0, 1, 'ground']);
  const e = battle(['knight', 'archer', 'valkyrie', 'barbbarrel', 'musketeer'], []);
  for (const [id, tile] of [['knight', 'A1'], ['archer', 'B1'], ['valkyrie', 'C1']]) put(e, 'blue', id, tile);
  e.state.teams.blue.elixir = 10;
  assert.match(e.blockReason('blue', 'musketeer'), /3명/); // 캐릭터는 못 낸다
  assert.equal(e.blockReason('blue', 'barbbarrel'), null); // 통은 낼 수 있다
  e.play('blue', 'barbbarrel', 'B5');
  assert.deepEqual([e.state.units.length, e.state.spells.at(-1).card, e.state.teams.blue.elixir], [3, 'barbbarrel', 8]);
  assert.ok(!e.state.teams.blue.hand.includes('barbbarrel'));
});

test('고블린 우리: 공격하지 않는 건물이다. 수명에 맞춰 줄고, 없어져도 아무도 나오지 않는다', () => {
  const c = book().get('goblincage');
  assert.deepEqual([c.name, c.kind, c.elixir, c.hp, c.lifetimeSec, c.damage, c.summon], ['고블린 우리', 'building', 4, 780, 20, undefined, undefined]);
  assert.ok(settings.pairs.some((p) => p.includes('goblinbarrel') && p.includes('goblincage'))); // 고블린통과 한 판에 함께 나오지 않는다
  const e = battle(['goblincage', 'knight', 'archer', 'valkyrie'], ['giant']);
  for (const [id, tile] of [['knight', 'A1'], ['archer', 'B1'], ['valkyrie', 'C1']]) put(e, 'blue', id, tile);
  e.state.teams.blue.elixir = 10;
  assert.equal(e.blockReason('blue', 'goblincage'), null); // 건물은 3명에 세지 않는다
  e.play('blue', 'goblincage', 'B2');
  const cage = e.state.buildings[0];
  assert.deepEqual([cage.card, cage.team, cage.tile, cage.hp, e.state.teams.blue.elixir], ['goblincage', 'blue', 'B2', 780, 6]);
  const ref = `b${cage.uid}`;
  assert.deepEqual(e.rowsFor('blue').find((r) => r.ref === ref).name, '고블린 우리');
  const g = put(e, 'red', 'giant', 'B4');
  assert.ok(e.rowsFor('red').every((r) => r.atk.every((a) => a.a !== ref))); // 공격자 목록에 나오지 않는다
  rejects(() => e.attack('red', ref, g, true), /공격할 수 없는/);
  run(e, 10);
  assert.ok(Math.abs(e.state.buildings[0].hp - 390) < 0.01); // 20초 수명의 절반
  run(e, 10.1);
  assert.equal(e.state.buildings.length, 0);
  assert.deepEqual(e.state.units.map((u) => u.card), ['knight', 'archer', 'valkyrie', 'giant']); // 싸움꾼은 나오지 않는다
});

test('기본 카드와 설정이 서로 맞는다: 없는 카드를 가리키지 않고 드래프트에 쓸 카드가 모자라지 않는다', () => {
  const ids = new Set(defaults.cards.map((c) => c.id));
  assert.equal(ids.size, defaults.cards.length);
  for (const c of defaults.cards) if (c.summon !== undefined) assert.ok(ids.has(c.summon), `${c.name}의 summon(${c.summon})`);
  for (const id of settings.pairs.flat()) assert.ok(ids.has(id), `pairs의 ${id}`);
  const playable = defaults.cards.filter((c) => c.kind !== 'summon').length;
  assert.ok(playable - settings.pairs.length >= settings.draftRounds * 4);
  assert.deepEqual(book().notes, []);
});

test('소환할 카드가 목록에 없으면 소환 없이 쓴다 (cards.json에서 소환되는 카드만 지웠을 때)', () => {
  const barb = { id: 'barbarian', name: '바바리안', kind: 'summon', rarity: 'E', hp: 716, damage: 306, attackSec: 1.4, targets: 'ground' };
  const dangling = { cards: defaults.cards.map((c) => (c.id === 'barbbarrel' ? { ...c, summon: 'barbarian' } : c)) };
  const cards = new CardBook(dangling);
  assert.equal(cards.get('barbbarrel').summon, undefined);
  assert.equal(cards.notes.length, 1);
  assert.match(cards.notes[0], /바바리안 통.*barbarian/);
  assert.equal(dangling.cards.find((c) => c.id === 'barbbarrel').summon, 'barbarian'); // 받은 목록은 고치지 않는다
  const e = battle(['barbbarrel'], [], { cards });
  e.play('blue', 'barbbarrel', 'B2');
  assert.deepEqual([e.state.units.length, e.state.spells.length, e.state.teams.blue.elixir], [0, 1, 8]);
  // 소환되는 카드가 목록에 있으면 그대로 나온다: 이동 10초, 캐릭터 3명에 센다
  const whole = new CardBook({ cards: [...dangling.cards, barb] });
  assert.deepEqual([whole.get('barbbarrel').summon, whole.notes], ['barbarian', []]);
  const e2 = battle(['barbbarrel', 'knight', 'archer', 'valkyrie'], [], { cards: whole });
  e2.play('blue', 'barbbarrel', 'B2');
  assert.deepEqual(e2.state.units.map((u) => [u.card, u.team, u.st, u.left, u.tile, u.hp]), [['barbarian', 'blue', 'moving', MOVE, 'B2', 716]]);
  for (const [id, tile] of [['knight', 'A1'], ['archer', 'B1']]) put(e2, 'blue', id, tile);
  e2.state.teams.blue.elixir = 10;
  assert.match(e2.blockReason('blue', 'valkyrie'), /3명/);
});

test('건물: 수명에 맞춰 줄고, 뇌전탑은 공격한다', () => {
  const e = battle(['tesla', 'knight', 'archer', 'valkyrie'], ['giant']);
  e.play('blue', 'tesla', 'A2');
  const d = put(e, 'red', 'giant', 'A4');
  e.attack('red', `b${e.state.buildings[0].uid}`, d, true);
  run(e, 10);
  assert.equal(unit(e, d).hp, 3968 - 200 * 10);
  assert.ok(Math.abs(e.state.buildings[0].hp - 1182 * 15 / 25) < 0.01);
  for (const c of ['knight', 'archer']) put(e, 'blue', c, 'C1');
  e.state.teams.blue.elixir = 10;
  assert.equal(e.blockReason('blue', 'valkyrie'), null); // 건물은 3명에 세지 않는다
  run(e, 15.1);
  assert.equal(e.state.buildings.length, 0);
});

test('JSON으로 추가한 캐릭터: 검사하고, 같은 이름은 바꾸고, 다시 켜도 남고, 전장에 나온다', () => {
  const c = book();
  const wizard = { name: '마법사', elixir: 5, hp: 754, damage: 281, attackSec: 1.4, targets: 'all', area: true };
  const bad = (cards, re) => assert.throws(() => c.addMany(JSON.stringify({ cards })), re);
  assert.throws(() => c.addMany('{ "cards": ['), /읽을 수 없습니다/);
  bad([], /한 명 이상/);
  bad([{ ...wizard, name: '기사' }], /이미 있는/);
  bad([{ ...wizard, name: '고블린' }], /이미 있는/); // 전장 이름과도 겹치면 안 된다
  bad([{ ...wizard, hp: '754' }], /hp/);
  bad([{ ...wizard, attackSec: 0 }], /attackSec/);
  bad([{ ...wizard, targets: 'sky' }], /targets/);
  bad([{ ...wizard, hpp: 1 }], /모르는 항목.*hpp/);
  bad([wizard, { ...wizard, hp: 1 }], /두 번/);
  bad([wizard, { ...wizard, name: '미니언', elixir: 11 }], /2번째 캐릭터\(미니언\).*elixir/);
  assert.equal(c.list().length, defaults.cards.length); // 하나라도 틀리면 아무것도 안 들어간다

  assert.deepEqual(c.addMany(JSON.stringify({ cards: [wizard, { name: '미니언', slot: 11, elixir: 3, hp: 252, damage: 107, attackSec: 1, targets: '모두', flying: true }] })), { added: 2, replaced: 0, changed: [] });
  const w = c.list().find((x) => x.name === '마법사');
  assert.equal('slot' in c.get('x2'), false); // 예전 양식의 slot(손목 장치 번호)은 받아 주되 버린다
  assert.deepEqual([w.id, w.kind, w.rarity, c.get('x2').targets, c.get('x2').flying], ['x1', 'unit', 'C', 'all', true]);
  c.edit('x1', { hp: 800 });
  assert.equal(c.get('x1').hp, 800);
  assert.deepEqual(c.addMany([{ ...wizard, hp: 700 }]), { added: 0, replaced: 1, changed: ['x1'] });
  assert.deepEqual([c.get('x1').hp, c.get('x1').id, c.added.length], [700, 'x1', 2]);

  // 다시 켜도 남는다. 예전 저장본에 남은 장치용 번호(no, slot)는 버린다. 전장에도 다른 캐릭터처럼 나온다.
  const saved = JSON.parse(JSON.stringify(c.added)).map((x, i) => ({ ...x, no: 23 + i, slot: 11 + i }));
  const again = new CardBook(defaults, c.edits, saved);
  assert.deepEqual(again.added.map((x) => [x.id, x.name, 'no' in x, 'slot' in x]), [['x1', '마법사', false, false], ['x2', '미니언', false, false]]);
  const e = new Engine({ cards: again, settings, today: () => '2026-12-20' });
  e.ready('blue');
  e.ready('red');
  e.tick(settings.loadingSec + 0.01);
  assert.ok(e.state.draft.pool.every((id) => again.get(id)));
  while (e.state.phase === 'draft') {
    e.pick('blue', e.draftOptions('blue')[0]);
    e.pick('red', e.draftOptions('red')[0]);
  }
  Object.assign(e.state.teams.blue, { hand: ['x1', 'musketeer', 'knight', 'log'], queue: ['archer', 'arrows', 'tesla', 'fireball'], elixir: 10 });
  e.deploy('blue', true);
  e.deploy('red', true);
  e.play('blue', 'x1', 'B2');
  const u = e.state.units.at(-1);
  assert.deepEqual([u.card, u.st, u.left, u.hp, e.unitName('x1')], ['x1', 'moving', MOVE, 700, '마법사']);
  assert.equal(e.blockReason('blue', 'musketeer'), null);

  again.remove('x2');
  assert.equal(again.get('x2'), undefined);
  assert.throws(() => again.remove('knight'), /추가한 캐릭터만/);
});

test('왕 타워가 무너지면 즉시 끝난다', () => {
  const results = [];
  const e = battle(['pekka'], [], { onResult: (r) => results.push(r) });
  const p = put(e, 'blue', 'pekka', 'A3');
  e.state.towers.red.king.hp = 800;
  e.attack('red', p, 't:red:king', true);
  run(e, 1.8);
  assert.equal(e.state.phase, 'result');
  assert.deepEqual([e.state.result.winner, e.state.result.how, e.state.result.crowns.blue], ['blue', 'king', 3]);
  assert.deepEqual([e.state.tally.blue, e.state.tally.games], [1, 1]);
  assert.deepEqual(results.map((r) => [r.winner, r.how]), [['blue', 'king']]); // 결과가 나오면 한 번 알린다 (기록용)
  assert.equal(e.state.units.length, 0);
  e.confirmResult('blue');
  assert.equal(e.state.phase, 'result');
  e.confirmResult('red');
  assert.equal(e.state.phase, 'lobby');
});

test('시간이 끝나면 부순 타워 수, 같으면 남은 타워 HP 합, 그래도 같으면 무승부', () => {
  const end = (change) => {
    const e = battle([], []);
    change(e.state.towers);
    e.state.timeLeft = 0.2;
    run(e, 0.3);
    return e.state.result;
  };
  assert.deepEqual([end((t) => (t.red.a.hp = 0)).winner, end((t) => (t.red.a.hp = 0)).how], ['blue', 'towers']);
  const r = end((t) => { t.red.a.hp = 0; t.blue.d.hp = 0; t.blue.king.hp -= 1; });
  assert.deepEqual([r.winner, r.how, r.crowns], ['red', 'hp', { blue: 1, red: 1 }]);
  assert.equal(end(() => {}).winner, 'draw');
  assert.equal(settings.matchSec, 180);
});

test('되돌리기: 공격 켜기·끄기, 피해, 최근 10개', () => {
  const e = battle(['knight', 'valkyrie'], ['minipekka', 'prince']);
  const k = put(e, 'blue', 'knight', 'A3');
  const v = put(e, 'blue', 'valkyrie', 'B3');
  const m = put(e, 'red', 'minipekka', 'A4');
  const p = put(e, 'red', 'prince', 'B4');
  e.attack('blue', m, k, true);
  e.attack('blue', m, v, true);
  assert.match(e.undo('blue'), /미니 P\.E\.K\.K\.A → 발키리/);
  assert.deepEqual(e.state.links.map((l) => l.t), [k]); // 꺼졌던 기사 공격이 돌아온다
  e.attack('blue', m, k, false);
  e.undo('blue');
  assert.equal(e.state.links.length, 1);
  rejects(() => e.undo('red'), /없습니다/); // 레드 담당은 넣은 입력이 없다
  unit(e, k).hp = 500;
  e.special('blue', p, 'charge', k);
  assert.equal(unit(e, k), undefined);
  e.undo('blue');
  assert.deepEqual([unit(e, k).hp, unit(e, k).st], [500, 'fight']); // 이 입력으로 죽은 캐릭터가 살아난다
  Object.assign(e.state.towers.blue.king, { hp: 99999, max: 99999 });
  for (let i = 0; i < 12; i++) e.special('blue', p, 'charge', 't:blue:king');
  assert.equal(e.state.undo.length, settings.undoKeep);
  e.undo('blue');
  assert.equal(e.state.towers.blue.king.hp, 99999 - 783 * 11);
});

test('되돌리기로 되살릴 때: 그 사이 같은 캐릭터가 다시 나왔거나 우리 팀 자리가 찼으면 되살리지 않는다', () => {
  const dead = () => {
    const e = battle(['knight', 'archer', 'valkyrie', 'musketeer'], ['prince']);
    const k = put(e, 'blue', 'knight', 'A3');
    const p = put(e, 'red', 'prince', 'A4');
    unit(e, k).hp = 500;
    e.special('blue', p, 'charge', k);
    assert.equal(unit(e, k), undefined);
    return [e, k];
  };
  // 죽은 뒤 같은 캐릭터를 다시 냈으면 둘이 되지 않는다
  let [e, k] = dead();
  e.state.teams.blue.hand[0] = 'knight';
  e.state.teams.blue.elixir = 10;
  e.play('blue', 'knight', 'B1');
  assert.match(e.undo('blue'), /프린스 돌진 → 기사/);
  assert.deepEqual(e.state.units.filter((u) => u.card === 'knight').map((u) => [u.tile, u.st]), [['B1', 'moving']]);
  // 죽은 뒤 우리 팀 자리가 다 찼으면 네 번째로 들어오지 않는다
  [e, k] = dead();
  for (const [c, tile] of [['archer', 'A1'], ['valkyrie', 'B1'], ['musketeer', 'C1']]) put(e, 'blue', c, tile);
  e.undo('blue');
  assert.equal(unit(e, k), undefined);
  assert.equal(e.state.units.filter((u) => u.team === 'blue').length, settings.maxUnits);
});

test('일시정지하면 모두 멈추고, 저장했다 되살려도 이어진다', () => {
  const e = battle(['knight'], ['pekka']);
  const k = put(e, 'blue', 'knight', 'A3');
  const p = put(e, 'red', 'pekka', 'A4');
  e.attack('blue', p, k, true);
  run(e, 1);
  e.pause(true, '시험');
  const frozen = JSON.stringify(e.state);
  run(e, 30);
  assert.equal(JSON.stringify(e.state), frozen);
  const again = make({ state: JSON.parse(frozen) });
  again.pause(false);
  run(again, 0.8);
  assert.equal(again.state.units.find((u) => u.card === 'knight').hp, 1766 - 842);
  assert.ok(Math.abs(again.state.timeLeft - (settings.matchSec - 1.8)) < 1e-6);
});

test('서버가 느려져 한 번에 긴 시간이 지나도 결과가 같다', () => {
  const play = (ticks) => {
    const e = battle(['knight'], ['pekka']);
    const k = put(e, 'blue', 'knight', 'A3');
    e.attack('blue', put(e, 'red', 'pekka', 'A4'), k, true);
    for (const dt of ticks) e.tick(dt);
    return [unit(e, k).hp, Math.round(e.state.teams.blue.elixir * 1000), Math.round(e.state.timeLeft * 1000)];
  };
  assert.deepEqual(play([3.7]), play(Array(37).fill(0.1)));
});

test('게임 종료: 전투 중이면 결과로, 그 전이면 대기로', () => {
  const e = battle([], []);
  e.end();
  assert.deepEqual([e.state.phase, e.state.result.stopped], ['result', true]);
  e.toLobby();
  e.ready('blue'); e.ready('red');
  e.end();
  assert.equal(e.state.phase, 'lobby');
  rejects(() => e.end(), /없습니다/);
});

test('스펙 수정은 범위를 검사한다', () => {
  const c = book();
  c.edit('knight', { hp: 2000, attackSec: 1.25 });
  assert.deepEqual([c.get('knight').hp, c.get('knight').attackSec], [2000, 1.3]);
  c.edit('prince', { 's:charge': 800 });
  assert.equal(c.get('prince').specials[0].damage, 800);
  assert.throws(() => c.edit('knight', { hp: 0 }), /HP/);
  assert.throws(() => c.edit('knight', { lifetimeSec: 9 }), /없는 항목/);
  assert.equal(new CardBook(defaults, c.edits).get('knight').hp, 2000);
});

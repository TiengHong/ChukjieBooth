'use strict';
// 경기 규칙. 통신, 저장, 시계를 모른다. 명령과 지난 시간(초)을 받아 상태를 바꾼다.
// 상태(state)는 그대로 JSON으로 저장하고 되살릴 수 있다. 시간은 모두 '남은 초'로 적는다.

const TEAMS = ['blue', 'red'];
const TOWER_SIDES = ['a', 'king', 'd']; // a = A열 쪽, d = D열 쪽
const TEAM_NAME = { blue: '블루팀', red: '레드팀' };
const STEP = 0.1;
const STATE_VERSION = 2; // 저장 모양이 바뀌면 올린다. 2 = 손목 장치 자동 배정
const other = (team) => (team === 'blue' ? 'red' : 'blue');

class Reject extends Error {}
const no = (reason) => {
  throw new Reject(reason);
};

// 공격자가 노리는 범위(targets)로 이 대상(지상 ground, 공중 air, 건물·타워 building)을 칠 수 있는가
const canHit = (targets, cls) => targets === 'all' || (targets === 'ground' ? cls !== 'air' : cls === 'building');

class Engine {
  constructor({ cards, settings, state = null, random = Math.random, today = () => '', deviceOk = () => true, onEvent = () => {} }) {
    Object.assign(this, { cards, settings, random, today, deviceOk, onEvent });
    // 손목 장치 ID는 1부터 deviceCount까지다. 캐릭터가 나올 때마다 쉬고 있는 장치 하나가 그 캐릭터를 맡는다.
    this.devs = Array.from({ length: settings.deviceCount }, (_, i) => i + 1);
    this.state = state ?? this.#fresh();
    this.state.perf ??= {};
    for (const d of this.devs) this.state.perf[d] ??= { st: 'idle', at: 0 };
  }

  #fresh() {
    const team = () => ({ elixir: 0, deck: [], hand: [], queue: [], deploy: false });
    return {
      v: STATE_VERSION,
      phase: 'lobby',
      paused: false,
      pauseReason: '',
      ready: { blue: false, red: false },
      confirm: { blue: false, red: false },
      left: 0, // 로딩, 드래프트의 남은 초
      timeLeft: this.settings.matchSec,
      chargeSec: this.settings.chargeSec,
      draft: null,
      teams: { blue: team(), red: team() },
      towers: this.#newTowers(),
      units: [],
      buildings: [],
      perf: {}, // 손목 장치 ID -> { st 상태, uid 맡은 캐릭터, team, card, at 쉬기 시작한 순서 }
      rested: 0,
      links: [],
      spells: [],
      pending: [],
      undo: [],
      result: null,
      tally: { date: '', blue: 0, red: 0, games: 0 },
      seq: 0,
    };
  }

  #newTowers() {
    const { princessHp, kingHp } = this.settings.towers;
    const side = () => ({ a: { hp: princessHp, max: princessHp }, king: { hp: kingHp, max: kingHp }, d: { hp: princessHp, max: princessHp } });
    return { blue: side(), red: side() };
  }

  #shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  #clearField() {
    const s = this.state;
    Object.assign(s, { units: [], buildings: [], links: [], spells: [], pending: [], undo: [] });
    for (const p of Object.values(s.perf)) Object.assign(p, { st: 'idle', uid: undefined, team: undefined, card: undefined });
  }

  #toLobby() {
    const s = this.state;
    this.#clearField();
    Object.assign(s, { phase: 'lobby', paused: false, pauseReason: '', draft: null, result: null, left: 0 });
    s.ready = { blue: false, red: false };
    s.confirm = { blue: false, red: false };
    for (const t of TEAMS) s.teams[t].deploy = false;
    this.onEvent({ type: 'phase' });
  }

  // ───── 이름과 대상 ─────

  unitName(cardId) {
    const c = this.cards.get(cardId);
    return c.unitName ?? c.name;
  }

  towerName(team, side) {
    if (side === 'king') return '왕 타워';
    return (side === 'a') === (team === 'blue') ? '왼쪽 타워' : '오른쪽 타워';
  }

  // 'u3' 유닛, 'b4' 건물, 't:blue:king' 타워, 'T:blue' 블루의 타워들(공격자로만)
  find(ref) {
    const s = this.state;
    if (typeof ref !== 'string') return null;
    if (ref[0] === 'u') {
      const obj = s.units.find((u) => `u${u.uid}` === ref);
      return obj && { type: 'unit', ref, obj, team: obj.team, card: this.cards.get(obj.card), name: this.unitName(obj.card) };
    }
    if (ref[0] === 'b') {
      const obj = s.buildings.find((b) => `b${b.uid}` === ref);
      return obj && { type: 'building', ref, obj, team: obj.team, card: this.cards.get(obj.card), name: this.cards.get(obj.card).name };
    }
    const [kind, team, side] = ref.split(':');
    if (!TEAMS.includes(team)) return null;
    if (kind === 't' && TOWER_SIDES.includes(side)) {
      const obj = s.towers[team][side];
      return obj.hp > 0 ? { type: 'tower', ref, obj, team, name: this.towerName(team, side) } : null;
    }
    if (kind === 'T' && side === undefined) return { type: 'towers', ref, team, name: '타워' };
    return null;
  }

  // 맞을 수 있는 상태인 대상만 돌려준다
  #target(ref, team) {
    const t = this.find(ref);
    if (!t || t.type === 'towers' || t.team !== team) return null;
    if (t.type === 'unit' && t.obj.st !== 'fight') return null;
    t.cls = t.type === 'unit' ? (t.card.flying ? 'air' : 'ground') : 'building';
    return t;
  }

  // 지금 공격할 수 있는 공격자만 돌려준다
  #attacker(ref, team) {
    const a = this.find(ref);
    if (!a || a.team !== team) return null;
    if (a.type === 'unit') return a.obj.st === 'fight' ? { ...a, ...this.#pick(a.card), multi: !!a.card.area } : null;
    if (a.type === 'building') return a.card.damage ? { ...a, ...this.#pick(a.card), multi: false, unitsOnly: true } : null;
    if (a.type === 'towers') return { ...a, ...this.#pick(this.settings.towers), multi: true, unitsOnly: true };
    return null;
  }

  #pick({ damage, attackSec, targets }) {
    return { damage, attackSec, targets };
  }

  #mayHit(a, t) {
    return canHit(a.targets, t.cls) && !(a.unitsOnly && t.cls === 'building');
  }

  // ───── 대기, 로딩, 드래프트 ─────

  ready(team, on = true) {
    const s = this.state;
    if (s.phase !== 'lobby') no('지금은 준비할 수 없습니다');
    s.ready[team] = !!on;
    if (s.ready.blue && s.ready.red) {
      Object.assign(s, { phase: 'loading', left: this.settings.loadingSec });
      this.onEvent({ type: 'phase' });
    }
  }

  #startDraft() {
    const s = this.state;
    const { pairs, draftRounds, draftSec } = this.settings;
    const out = new Set(pairs.map((p) => p[Math.floor(this.random() * 2)]));
    const pool = this.#shuffle(this.cards.list().filter((c) => c.kind !== 'summon' && !out.has(c.id)).map((c) => c.id)).slice(0, draftRounds * 4);
    s.draft = { round: 0, pool, picks: { blue: [], red: [] }, passed: { blue: [], red: [] }, choice: { blue: null, red: null } };
    Object.assign(s, { phase: 'draft', left: draftSec });
    this.onEvent({ type: 'phase' });
  }

  draftOptions(team) {
    const d = this.state.draft;
    const at = d.round * 4 + (team === 'blue' ? 0 : 2);
    return d.pool.slice(at, at + 2);
  }

  pick(team, cardId) {
    const s = this.state;
    if (s.phase !== 'draft') no('드래프트 중이 아닙니다');
    if (s.paused) no('일시정지 중입니다');
    if (s.draft.choice[team]) no('이미 골랐습니다');
    if (!this.draftOptions(team).includes(cardId)) no('고를 수 없는 카드입니다');
    s.draft.choice[team] = cardId;
    if (s.draft.choice.blue && s.draft.choice.red) this.#nextRound();
  }

  #nextRound() {
    const s = this.state;
    const d = s.draft;
    for (const t of TEAMS) {
      const options = this.draftOptions(t);
      const mine = d.choice[t] ?? options[Math.floor(this.random() * 2)]; // 시간 초과는 서버가 고른다
      d.picks[t].push(mine);
      d.passed[t].push(options.find((c) => c !== mine));
    }
    d.choice = { blue: null, red: null };
    d.round++;
    s.left = this.settings.draftSec;
    if (d.round < this.settings.draftRounds) return;
    for (const t of TEAMS) {
      const deck = this.#shuffle([...d.picks[t], ...d.passed[other(t)]]);
      const n = this.settings.handSize;
      s.teams[t] = { elixir: this.settings.startElixir, deck, hand: deck.slice(0, n), queue: deck.slice(n), deploy: false };
    }
    this.#clearField();
    Object.assign(s, { phase: 'ready', draft: null, left: 0, timeLeft: this.settings.matchSec, towers: this.#newTowers() });
    this.onEvent({ type: 'phase' });
  }

  // ───── 전투 준비, 전투 ─────

  // 배치 허용. 전투 준비 단계에서 양 팀이 모두 허용되면 전투가 시작된다.
  deploy(team, on) {
    const s = this.state;
    if (s.phase !== 'ready' && s.phase !== 'battle') no('전투 준비나 전투 중에만 바꿀 수 있습니다');
    s.teams[team].deploy = !!on;
    if (s.phase === 'ready' && s.teams.blue.deploy && s.teams.red.deploy) {
      s.phase = 'battle';
      this.onEvent({ type: 'phase' });
    }
  }

  #people(team) {
    return this.state.units.filter((u) => u.team === team).length;
  }

  // 쉬고 있고 신호가 잡히는 손목 장치 가운데 가장 오래 쉰 것. 없으면 null.
  #freeDevice() {
    const perf = this.state.perf;
    let best = null;
    for (const d of this.devs) {
      if (perf[d].st === 'idle' && this.deviceOk(d) && (best === null || (perf[d].at ?? 0) < (perf[best].at ?? 0))) best = d;
    }
    return best;
  }

  // 장치가 쉬기 시작한다. 방금 쉬기 시작한 장치는 차례가 맨 뒤다.
  #rest(dev) {
    const s = this.state;
    s.rested = (s.rested ?? 0) + 1;
    Object.assign(s.perf[dev], { st: 'idle', uid: undefined, team: undefined, card: undefined, at: s.rested });
  }

  // 이 카드를 지금 낼 수 없는 이유. 낼 수 있으면 null.
  blockReason(team, cardId) {
    const s = this.state;
    const me = s.teams[team];
    const card = this.cards.get(cardId);
    if (s.phase !== 'battle') return '전투가 시작되지 않았습니다';
    if (s.paused) return '일시정지 중입니다';
    if (!me.deploy) return '배치가 잠겨 있습니다';
    if (!card || !me.hand.includes(cardId)) return '손패에 없는 카드입니다';
    if (me.elixir < card.elixir) return '엘릭서가 부족합니다';
    const who = card.kind === 'unit' ? card.id : card.summon;
    if (who) {
      if (this.#people(team) >= this.settings.maxUnits) return `전장에 이미 ${this.settings.maxUnits}명이 있습니다`;
      if (s.units.some((u) => u.card === who)) return '이 캐릭터가 아직 전장에 있습니다';
      if (this.#freeDevice() === null) return '쉬고 있는 손목 장치가 없습니다';
    }
    return null;
  }

  play(team, cardId, tile) {
    const s = this.state;
    const me = s.teams[team];
    const why = this.blockReason(team, cardId);
    if (why) no(why);
    const card = this.cards.get(cardId);
    if (typeof tile !== 'string' || !/^[A-D][1-6]$/.test(tile)) no('없는 칸입니다');
    const mine = team === 'blue' ? tile[1] <= '3' : tile[1] >= '4';
    if (card.kind !== 'spell' && !card.anywhere && !mine) no('자기 진영 칸에만 놓을 수 있습니다');

    me.elixir -= card.elixir;
    me.hand[me.hand.indexOf(cardId)] = me.queue.shift(); // 손패의 같은 자리에 다음 카드가 들어온다
    me.queue.push(cardId);
    if (card.kind === 'unit') {
      this.#spawn(team, card.id, tile);
    } else if (card.kind === 'building') {
      s.buildings.push({ uid: ++s.seq, team, card: card.id, tile, hp: card.hp, max: card.hp, life: card.lifetimeSec });
    } else {
      s.spells.push({ sid: ++s.seq, team, card: card.id, tile, left: this.settings.spellWindowSec, applied: [] });
      if (card.summon) this.#spawn(team, card.summon, tile);
    }
  }

  #spawn(team, cardId, tile) {
    const s = this.state;
    const card = this.cards.get(cardId);
    const dev = this.#freeDevice(); // 낼 수 있는지 확인할 때 이미 있는 것을 봤다
    const unit = { uid: ++s.seq, team, card: cardId, dev, tile, st: 'moving', hp: card.hp, max: card.hp, swings: 0, hits: 0, wait: 0 };
    s.units.push(unit);
    Object.assign(s.perf[dev], { st: 'moving', uid: unit.uid, team, card: cardId });
    this.onEvent({ type: 'deploy', dev });
  }

  // 손목 장치의 버튼: 이동 중이면 도착, 사망 뒤면 대기석 복귀
  button(dev) {
    const p = this.state.perf[dev];
    if (!p) return false;
    if (p.st === 'moving') {
      this.state.units.find((u) => u.uid === p.uid).st = 'fight';
      p.st = 'fight';
    } else if (p.st === 'dead') this.#rest(dev);
    else return false;
    return true;
  }

  // 관리자가 대신 누르는 도착
  arrive(team, ref) {
    const u = this.find(ref);
    if (!u || u.type !== 'unit' || u.team !== team) no('우리 팀 캐릭터가 아닙니다');
    if (u.obj.st !== 'moving') no('이미 도착했습니다');
    u.obj.st = 'fight';
    this.state.perf[u.obj.dev].st = 'fight';
  }

  // 관리자의 복귀: 사망한 캐릭터는 대기로, 이동 중인 캐릭터는 출격을 취소한다
  recall(team, dev) {
    const s = this.state;
    const p = s.perf[dev];
    if (!p || p.team !== team) no('우리 팀 캐릭터가 아닙니다');
    if (p.st === 'dead') this.#rest(dev);
    else if (p.st === 'moving') this.#kill(s.units.find((u) => u.uid === p.uid));
    else no('사망했거나 이동 중인 캐릭터만 복귀시킬 수 있습니다');
  }

  // 장치가 꺼지거나 고장 났을 때: 그 장치가 맡은 캐릭터를 쉬고 있는 다른 장치로 옮긴다
  moveDevice(dev) {
    const s = this.state;
    const p = s.perf[dev];
    if (!p) no('없는 장치입니다');
    if (p.st !== 'moving' && p.st !== 'fight') no('캐릭터를 맡고 있는 장치가 아닙니다');
    const next = this.#freeDevice();
    if (next === null) no('쉬고 있는 손목 장치가 없습니다');
    s.units.find((u) => u.uid === p.uid).dev = next;
    Object.assign(s.perf[next], { st: p.st, uid: p.uid, team: p.team, card: p.card });
    this.#rest(dev);
    this.onEvent({ type: 'deploy', dev: next });
    return next;
  }

  // ───── 공격 ─────

  #battleOnly() {
    if (this.state.phase !== 'battle') no('전투 중이 아닙니다');
  }

  #remember(entry) {
    const u = this.state.undo;
    u.push(entry);
    while (u.length > this.settings.undoKeep) u.shift();
  }

  // side = 맞는 팀. 관리자는 자기 담당 팀이 받는 공격만 켜고 끈다.
  attack(side, attackerRef, targetRef, on) {
    this.#battleOnly();
    const s = this.state;
    const t = this.#target(targetRef, side);
    const a = this.#attacker(attackerRef, other(side));
    if (!t) no('공격받을 수 없는 대상입니다');
    if (!a) no('지금 공격할 수 없는 캐릭터입니다');
    if (!this.#mayHit(a, t)) no(`${a.name}은(는) ${t.name}을(를) 공격할 수 없습니다`);
    const at = s.links.findIndex((l) => l.a === a.ref && l.t === t.ref);
    if (on === at >= 0) return;
    const label = `${a.name} → ${t.name} 공격 ${on ? '켜기' : '끄기'}`;
    if (on) {
      const dropped = a.multi ? [] : s.links.filter((l) => l.a === a.ref); // 한 명만 때리는 캐릭터는 앞 공격이 꺼진다
      s.links = s.links.filter((l) => !dropped.includes(l));
      s.links.push({ a: a.ref, t: t.ref, cd: a.attackSec }); // 첫 타격은 공격 시간이 한 번 지난 뒤
      this.#remember({ side, label, kind: 'on', a: a.ref, t: t.ref, dropped });
    } else {
      const [link] = s.links.splice(at, 1);
      this.#remember({ side, label, kind: 'off', link });
    }
  }

  special(side, attackerRef, specialId, targetRef) {
    this.#battleOnly();
    const t = this.#target(targetRef, side);
    const a = this.#attacker(attackerRef, other(side));
    const sp = a?.type === 'unit' && a.card.specials?.find((x) => x.id === specialId);
    if (!t) no('공격받을 수 없는 대상입니다');
    if (!sp) no('지금 쓸 수 없는 특수 공격입니다');
    if (!this.#mayHit(a, t)) no(`${a.name}은(는) ${t.name}을(를) 공격할 수 없습니다`);
    const op = { side, label: `${a.name} ${sp.name} → ${t.name}`, kind: 'hit', op: ++this.state.seq, applied: [], dead: [] };
    this.#remember(op);
    this.#apply([{ t: t.ref, dmg: sp.damage, op: op.op }]);
  }

  // 이 마법이 이 대상에게 한 번에 주는 피해. 줄 수 없으면 0.
  #spellDamage(card, t) {
    if (t.cls === 'air' && card.hits !== 'all') return 0;
    if (t.type === 'tower') return card.towerDamage;
    if (t.type === 'building') return card.buildingDamage ?? card.damage;
    return card.damage;
  }

  spellHit(side, sid, targetRef) {
    this.#battleOnly();
    const s = this.state;
    const spell = s.spells.find((x) => x.sid === sid && x.team === other(side));
    const t = this.#target(targetRef, side);
    if (!spell) no('이미 끝난 마법입니다');
    if (!t) no('맞을 수 없는 대상입니다');
    if (spell.applied.includes(t.ref)) no('이미 적용했습니다');
    const card = this.cards.get(spell.card);
    const dmg = this.#spellDamage(card, t);
    if (!dmg) no(`${card.name}은(는) ${t.name}에게 피해를 주지 않습니다`);
    spell.applied.push(t.ref);
    const op = { side, label: `${card.name} → ${t.name}`, kind: 'hit', op: ++s.seq, sid, t: t.ref, applied: [], dead: [] };
    this.#remember(op);
    for (let i = 1; i < card.waves; i++) s.pending.push({ in: i * this.settings.spellWaveGapSec, t: t.ref, dmg, op: op.op });
    this.#apply([{ t: t.ref, dmg, op: op.op }]);
  }

  // 같은 순간의 피해를 모아 한꺼번에 넣고, 그 뒤에 사망을 처리한다.
  #apply(hits) {
    const s = this.state;
    const touched = new Map();
    for (const h of hits) {
      const t = this.find(h.t);
      if (!t || t.type === 'towers' || (t.type === 'unit' && t.obj.st !== 'fight')) continue;
      t.obj.hp -= h.dmg;
      touched.set(h.t, t);
      if (t.type === 'unit') t.obj.hits++;
      const op = h.op && s.undo.find((u) => u.op === h.op);
      if (op) op.applied.push({ t: h.t, dealt: h.dmg });
    }
    for (const t of touched.values()) {
      if (t.type === 'unit') this.onEvent({ type: 'hit', dev: t.obj.dev });
      if (t.obj.hp > 0) continue;
      if (t.type === 'unit') {
        for (const u of s.undo) if (u.kind === 'hit' && u.applied.some((x) => x.t === t.ref)) u.dead.push(t.obj);
        this.#kill(t.obj);
      } else if (t.type === 'building') this.#collapse(t.obj);
      else s.links = s.links.filter((l) => l.t !== t.ref);
    }
    for (const team of TEAMS) if (s.towers[team].king.hp <= 0 && s.phase === 'battle') return this.#finish('king');
  }

  #kill(unit) {
    const s = this.state;
    const ref = `u${unit.uid}`;
    s.units = s.units.filter((u) => u !== unit);
    s.links = s.links.filter((l) => l.a !== ref && l.t !== ref);
    s.perf[unit.dev].st = 'dead';
    this.onEvent({ type: 'dead', dev: unit.dev });
  }

  // 건물이 부서지거나 수명이 끝남
  #collapse(b) {
    const s = this.state;
    const ref = `b${b.uid}`;
    s.buildings = s.buildings.filter((x) => x !== b);
    s.links = s.links.filter((l) => l.a !== ref && l.t !== ref);
  }

  // 그 팀 담당 관리자가 넣은 가장 최근 입력을 되돌린다
  undo(side) {
    this.#battleOnly();
    const s = this.state;
    const at = s.undo.findLastIndex((u) => u.side === side);
    if (at < 0) no('되돌릴 입력이 없습니다');
    const [u] = s.undo.splice(at, 1);
    if (u.kind === 'on') {
      s.links = s.links.filter((l) => !(l.a === u.a && l.t === u.t));
      for (const l of u.dropped) if (this.#attacker(l.a, other(side)) && this.#target(l.t, side)) s.links.push(l);
    } else if (u.kind === 'off') {
      const l = u.link;
      if (this.#attacker(l.a, other(side)) && this.#target(l.t, side) && !s.links.some((x) => x.a === l.a && x.t === l.t)) s.links.push(l);
    } else {
      s.pending = s.pending.filter((p) => p.op !== u.op);
      const spell = s.spells.find((x) => x.sid === u.sid);
      if (spell) spell.applied = spell.applied.filter((r) => r !== u.t);
      for (const { t, dealt } of u.applied) {
        const alive = this.find(t);
        const dead = u.dead.find((d) => `u${d.uid}` === t);
        if (alive) alive.obj.hp = Math.min(alive.obj.max, alive.obj.hp + dealt);
        else if (dead) dead.hp += dealt;
        else if (t[0] === 't') {
          const [, team, tside] = t.split(':');
          s.towers[team][tside].hp += dealt; // 이 입력으로 무너진 타워를 되살린다
        }
      }
      // 이 입력 때문에 죽었고 아직 대기석으로 돌아가지 않은 캐릭터를 되살린다
      for (const d of u.dead) {
        const p = s.perf[d.dev];
        if (d.hp > 0 && p.st === 'dead' && p.uid === d.uid) {
          s.units.push(d);
          p.st = 'fight';
        }
      }
    }
    return u.label;
  }

  // ───── 관리자 공통 ─────

  setCharge(sec) {
    const { chargeSecMin: min, chargeSecMax: max } = this.settings;
    const v = Math.round(Number(sec) * 10) / 10;
    if (!Number.isFinite(v) || v < min || v > max) no(`충전 시간은 ${min.toFixed(1)}~${max.toFixed(1)}초입니다`);
    this.state.chargeSec = v;
  }

  pause(on, reason = '') {
    const s = this.state;
    if (s.phase === 'lobby' || s.phase === 'result') no('경기 중에만 멈출 수 있습니다');
    if (s.paused === !!on) return;
    Object.assign(s, { paused: !!on, pauseReason: on ? reason : '' });
    this.onEvent({ type: on ? 'stop' : 'phase' });
  }

  // 게임 종료: 전투 중이면 지금 점수로 결과를 내고, 그 전 단계면 대기로 돌아간다
  end() {
    const s = this.state;
    if (s.phase === 'lobby' || s.phase === 'result') no('진행 중인 경기가 없습니다');
    if (s.phase === 'battle') this.#finish('stopped');
    else this.#toLobby();
    this.onEvent({ type: 'stop' });
  }

  confirmResult(team) {
    const s = this.state;
    if (s.phase !== 'result') no('결과 화면이 아닙니다');
    s.confirm[team] = true;
    if (s.confirm.blue && s.confirm.red) this.#toLobby();
  }

  toLobby() {
    if (this.state.phase !== 'result') no('결과 화면에서만 쓸 수 있습니다');
    this.#toLobby();
  }

  crowns(team) {
    const foe = this.state.towers[other(team)];
    return foe.king.hp <= 0 ? 3 : TOWER_SIDES.filter((k) => foe[k].hp <= 0).length;
  }

  #finish(reason) {
    const s = this.state;
    const crowns = { blue: this.crowns('blue'), red: this.crowns('red') };
    const hp = Object.fromEntries(TEAMS.map((t) => [t, TOWER_SIDES.reduce((sum, k) => sum + Math.max(0, Math.ceil(s.towers[t][k].hp)), 0)]));
    const kingDown = (t) => s.towers[t].king.hp <= 0;
    let winner = 'draw';
    let how = 'draw';
    if (kingDown('blue') !== kingDown('red')) [winner, how] = [kingDown('blue') ? 'red' : 'blue', 'king'];
    else if (crowns.blue !== crowns.red) [winner, how] = [crowns.blue > crowns.red ? 'blue' : 'red', 'towers'];
    else if (hp.blue !== hp.red) [winner, how] = [hp.blue > hp.red ? 'blue' : 'red', 'hp'];
    const date = this.today();
    if (s.tally.date !== date) s.tally = { date, blue: 0, red: 0, games: 0 };
    s.tally.games++;
    if (winner !== 'draw') s.tally[winner]++;
    this.#clearField();
    Object.assign(s, { phase: 'result', paused: false, pauseReason: '', result: { winner, how, stopped: reason === 'stopped', crowns, hp } });
    s.confirm = { blue: false, red: false };
    for (const t of TEAMS) s.teams[t].deploy = false;
    this.onEvent({ type: 'stop' });
    this.onEvent({ type: 'result', result: s.result });
  }

  // ───── 시간 ─────

  // dt = 실제로 지난 초. 서버가 잠깐 느려져도 0.1초씩 나눠 빠짐없이 계산한다.
  tick(dt) {
    const s = this.state;
    if (s.paused || !(dt > 0)) return;
    if (s.phase === 'loading' || s.phase === 'draft') {
      s.left -= dt;
      if (s.left > 0) return;
      if (s.phase === 'loading') this.#startDraft();
      else this.#nextRound();
      return;
    }
    for (let rest = Math.min(dt, 5); rest > 1e-9 && s.phase === 'battle'; rest -= STEP) this.#step(Math.min(STEP, rest));
  }

  #step(dt) {
    const s = this.state;
    for (const t of TEAMS) s.teams[t].elixir = Math.min(this.settings.maxElixir, s.teams[t].elixir + dt / s.chargeSec);
    for (const u of s.units) if (u.st === 'moving') u.wait += dt;
    for (const sp of s.spells) sp.left -= dt;
    s.spells = s.spells.filter((sp) => sp.left > 0);

    const hits = [];
    for (const l of s.links) {
      l.cd -= dt;
      const a = this.find(l.a);
      const spec = a.type === 'unit' ? a.card : a.type === 'building' ? a.card : this.settings.towers;
      while (l.cd <= 1e-9) {
        l.cd += spec.attackSec;
        const combo = a.type === 'unit' && spec.combo && ++a.obj.swings % spec.combo.every === 0;
        hits.push({ t: l.t, dmg: combo ? spec.combo.damage : spec.damage });
      }
    }
    for (const p of s.pending) {
      p.in -= dt;
      if (p.in <= 1e-9) hits.push(p);
    }
    s.pending = s.pending.filter((p) => p.in > 1e-9);
    for (const b of s.buildings) b.hp -= (b.max / b.life) * dt; // 건물은 수명에 맞춰 HP가 줄어든다
    this.#apply(hits);
    for (const b of [...s.buildings]) if (b.hp <= 0 && s.buildings.includes(b)) this.#collapse(b);
    if (s.phase !== 'battle') return;
    s.timeLeft -= dt;
    if (s.timeLeft <= 1e-9) {
      s.timeLeft = 0;
      this.#finish('time');
    }
  }

  // ───── 관리자 화면에 보일 줄: 우리 팀이 받는 공격 ─────

  rowsFor(side) {
    const s = this.state;
    const foe = other(side);
    const attackers = [...s.units.filter((u) => u.team === foe).map((u) => `u${u.uid}`), ...s.buildings.filter((b) => b.team === foe).map((b) => `b${b.uid}`), `T:${foe}`]
      .map((ref) => this.#attacker(ref, foe))
      .filter(Boolean);
    const rows = [];
    const add = (ref, extra) => {
      const t = this.#target(ref, side);
      const row = { ref, ...extra, atk: [], sp: [], spell: [] };
      rows.push(row);
      if (!t) return;
      for (const a of attackers) {
        if (!this.#mayHit(a, t)) continue;
        row.atk.push({ a: a.ref, name: a.name, on: s.links.some((l) => l.a === a.ref && l.t === ref) });
        for (const x of (a.type === 'unit' && a.card.specials) || []) row.sp.push({ a: a.ref, id: x.id, label: `${a.name} ${x.name} ${x.damage}` });
      }
      for (const sp of s.spells) {
        const card = this.cards.get(sp.card);
        if (sp.team === foe && !sp.applied.includes(ref) && this.#spellDamage(card, t)) row.spell.push({ sid: sp.sid, label: card.name, left: Math.ceil(sp.left) });
      }
    };
    const hp = (o) => ({ hp: Math.max(0, Math.ceil(o.hp)), max: o.max });
    for (const u of s.units) if (u.team === side) add(`u${u.uid}`, { kind: 'unit', card: u.card, name: this.unitName(u.card), ...hp(u), st: u.st, dev: u.dev, late: u.st === 'moving' && u.wait >= this.settings.arriveWarnSec, tile: u.tile });
    for (const b of s.buildings) if (b.team === side) add(`b${b.uid}`, { kind: 'building', card: b.card, name: this.cards.get(b.card).name, ...hp(b), tile: b.tile });
    for (const k of TOWER_SIDES) add(`t:${side}:${k}`, { kind: 'tower', tower: k, name: this.towerName(side, k), ...hp(s.towers[side][k]) });
    return rows;
  }
}

module.exports = { Engine, Reject, TEAMS, TOWER_SIDES, TEAM_NAME, STATE_VERSION, other };

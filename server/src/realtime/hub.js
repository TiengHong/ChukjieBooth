'use strict';
// 화면(태블릿, TV)과의 실시간 통신. 접속 직후 전체 상태를, 그 뒤로는 바뀐 값만 보낸다.
// 화면은 명령만 보내고, 누가 무엇을 할 수 있는지는 여기서 검사한다.
const { WebSocketServer } = require('ws');
const { Reject, TEAMS, TOWER_SIDES, TEAM_NAME } = require('../game/engine');
const { fields, EXAMPLE } = require('../game/cards');
const images = require('../store/images');

const PHOTO_LIMIT = { maxBytes: 300_000, maxWidth: 600, maxHeight: 800 };
const ARENA_LIMIT = { maxBytes: 1_500_000, maxWidth: 1200, maxHeight: 1200 };
const KEEP_IDS = 500;
const floor1 = (v) => Math.floor(v * 10 + 1e-6) / 10;
const hp = (o) => ({ hp: Math.max(0, Math.ceil(o.hp)), max: o.max });

// 명령 표: [필요한 권한, 처리]. 권한: any 누구나, player 플레이어 화면, admin 관리자, team 팀 담당 관리자 화면
const COMMANDS = {
  ready: ['player', (h, c, a) => h.engine.ready(c.team, a.on !== false)],
  pick: ['player', (h, c, a) => h.engine.pick(c.team, a.card)],
  play: ['player', (h, c, a) => h.engine.play(c.team, a.card, a.tile)],
  confirm: ['player', (h, c) => h.engine.confirmResult(c.team)],

  'pin.set': ['any', (h, c, a) => ({ token: h.auth.setPin(a.pin) })],
  'pin.login': ['any', (h, c, a) => ({ token: h.auth.login(c.ip, a.pin) })],
  'pin.logout': ['any', (h, c) => h.auth.logout(c.token)],

  attack: ['team', (h, c, a) => h.engine.attack(c.team, a.a, a.t, !!a.on)],
  special: ['team', (h, c, a) => h.engine.special(c.team, a.a, a.id, a.t)],
  spell: ['team', (h, c, a) => h.engine.spellHit(c.team, Number(a.sid), a.t)],
  deploy: ['team', (h, c, a) => h.engine.deploy(c.team, !!a.on)],
  arrive: ['team', (h, c, a) => h.engine.arrive(c.team, a.ref)],
  recall: ['team', (h, c, a) => h.engine.recall(c.team, Number(a.slot))],
  undo: ['team', (h, c) => ({ label: h.engine.undo(c.team) })],

  charge: ['admin', (h, c, a) => h.engine.setCharge(a.sec)],
  pause: ['admin', (h, c, a) => h.engine.pause(!!a.on, a.on ? '관리자가 멈췄습니다' : '')],
  end: ['admin', (h) => h.engine.end()],
  lobby: ['admin', (h) => h.engine.toLobby()],

  spec: ['admin', (h, c, a) => h.saveCard(a)],
  'cards.add': ['admin', (h, c, a) => h.addCards(a)],
  'cards.example': ['admin', () => ({ text: JSON.stringify(EXAMPLE, null, 2) })],
  'cards.remove': ['admin', (h, c, a) => h.removeCard(a)],
  arena: ['admin', (h, c, a) => h.saveArena(a)],

  'dev.find': ['admin', (h, c, a) => h.wrists.find(Number(a.slot))],
  'dev.resend': ['admin', (h, c, a) => h.wrists.resend(Number(a.slot))],
  'dev.swap': ['admin', (h, c, a) => ({ dev: h.wrists.swap(Number(a.slot)) })],
  'dev.arrive': ['admin', (h, c, a) => h.engine.button(Number(a.slot)) || no('이동 중이거나 복귀 중인 캐릭터가 아닙니다')],
  'dev.fake': ['admin', (h, c, a) => (h.wrists.fake ? h.wrists.fake.control(Number(a.dev), a.action) : no('가짜 장치를 쓰는 중이 아닙니다'))],
};
const no = (reason) => {
  throw new Reject(reason);
};

class Hub {
  constructor({ server, engine, cards, store, auth, wrists, settings, today, photos = {}, now = () => performance.now() }) {
    Object.assign(this, { engine, cards, store, auth, wrists, settings, today, photos, now });
    this.arena = { ext: null, v: 0, k: 100, ...store.read('arena.json', {}) };
    this.clients = new Set();
    this.done = new Map(); // 처리한 명령 id -> 보냈던 답
    this.adminGone = { blue: null, red: null };
    this.adminSeen = { blue: false, red: false };
    this.cardsView = null;
    this.wss = new WebSocketServer({ server, path: '/ws', maxPayload: 3 * 1024 * 1024 });
    this.wss.on('connection', (ws, req) => this.#join(ws, req));
    // 2초마다 살아 있는지 묻고, 그동안 답이 없던 화면은 끊는다
    this.beat = setInterval(() => {
      for (const c of this.clients) {
        if (!c.alive) c.ws.terminate();
        c.alive = false;
        c.ws.ping();
      }
    }, 2500);
  }

  close() {
    clearInterval(this.beat);
    for (const c of this.clients) c.ws.terminate();
    this.wss.close();
  }

  #join(ws, req) {
    const c = { ws, ip: req.socket.remoteAddress ?? '', role: null, team: null, page: '', token: null, last: null, alive: true, sentAt: 0 };
    this.clients.add(c);
    ws.on('pong', () => (c.alive = true));
    ws.on('error', () => {});
    ws.on('close', () => {
      this.clients.delete(c);
      this.broadcast();
    });
    ws.on('message', (raw) => {
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (m?.t === 'hello') this.#hello(c, m);
      else if (m?.t === 'cmd' && c.role) this.#cmd(c, m);
    });
  }

  // 화면이 자기 역할을 알린다. 관리자 역할은 로그인 표가 맞을 때만 준다.
  #hello(c, m) {
    c.token = typeof m.token === 'string' ? m.token : null;
    c.team = TEAMS.includes(m.team) ? m.team : null;
    c.page = typeof m.page === 'string' ? m.page.slice(0, 20) : '';
    if (m.role === 'admin') c.role = this.auth.check(c.token) ? 'admin' : 'guest';
    else c.role = m.role === 'player' && c.team ? 'player' : m.role === 'tv' ? 'tv' : 'guest';
    if (c.role !== 'player' && c.role !== 'admin') c.team = null;
    c.last = null;
    this.broadcast();
  }

  #allowed(c, who) {
    if (who === 'player') return c.role === 'player' || no('플레이어 화면에서만 쓸 수 있습니다');
    if (who === 'any') return true;
    if (c.role !== 'admin' || !this.auth.check(c.token)) no('관리자 로그인이 필요합니다');
    if (who === 'team' && !c.team) no('팀 담당 관리자 화면에서만 쓸 수 있습니다');
    return true;
  }

  #cmd(c, m) {
    const id = typeof m.id === 'string' && m.id.length <= 64 ? m.id : null;
    if (!id) return;
    if (this.done.has(id)) return c.ws.send(this.done.get(id)); // 같은 id는 한 번만 처리한다
    const a = m.a && typeof m.a === 'object' ? m.a : {};
    let ack;
    try {
      const def = Object.hasOwn(COMMANDS, m.c) ? COMMANDS[m.c] : no('없는 명령입니다');
      this.#allowed(c, def[0]);
      const data = def[1](this, c, a);
      ack = { t: 'ack', id, ok: true, data: data && typeof data === 'object' ? data : null };
    } catch (err) {
      const expected = err instanceof Reject || err.constructor === Error;
      if (!expected) console.error(err);
      ack = { t: 'ack', id, ok: false, reason: expected ? err.message : '서버 오류가 났습니다' };
    }
    if (typeof m.c === 'string' && !m.c.startsWith('pin.')) {
      const { photo, data, ...slim } = a; // 사진은 기록하지 않는다. PIN 명령은 아예 적지 않는다
      this.store.log({ at: new Date().toISOString(), role: c.role, team: c.team, c: m.c, a: slim, ok: ack.ok, reason: ack.reason }, this.today());
    }
    const json = JSON.stringify(ack);
    this.done.set(id, json);
    if (this.done.size > KEEP_IDS) this.done.delete(this.done.keys().next().value);
    c.ws.send(json);
    this.broadcast();
  }

  // ───── 사진과 스펙 ─────

  #saveMeta() {
    this.store.write('cards.json', { edits: this.cards.edits, photos: this.photos, added: this.cards.added });
    this.cardsView = null;
  }

  saveCard({ card, values, photo }) {
    if (this.engine.state.phase !== 'lobby') no('카드는 대기 중에만 바꿀 수 있습니다');
    const spec = this.cards.get(card);
    if (!spec) no('없는 카드입니다');
    const img = typeof photo === 'string' ? images.accept(photo, PHOTO_LIMIT) : null; // 스펙을 바꾸기 전에 먼저 검사한다
    if (values && Object.keys(values).length) this.cards.edit(card, values);
    if (img) {
      this.store.savePhoto(card, img.ext, img.buf);
      this.photos[card] = { ext: img.ext, v: (this.photos[card]?.v ?? 0) + 1 };
    } else if (photo === null) {
      this.store.removePhoto(card);
      delete this.photos[card];
    }
    this.#saveMeta();
  }

  // JSON 파일로 캐릭터를 한꺼번에 추가한다
  addCards({ text }) {
    if (this.engine.state.phase !== 'lobby') no('카드는 대기 중에만 바꿀 수 있습니다');
    if (typeof text !== 'string' || text.length > 200000) no('파일이 너무 큽니다');
    let done;
    try {
      done = this.cards.addMany(text, this.settings.roles.map((r) => r.slot));
    } catch (err) {
      no(err.message);
    }
    this.#saveMeta();
    return { added: done.added, replaced: done.replaced };
  }

  removeCard({ card }) {
    if (this.engine.state.phase !== 'lobby') no('카드는 대기 중에만 바꿀 수 있습니다');
    if (!this.cards.isAdded(card)) no('JSON으로 추가한 캐릭터만 지울 수 있습니다');
    this.cards.remove(card);
    if (this.photos[card]) {
      this.store.removePhoto(card);
      delete this.photos[card];
    }
    for (const t of ['blue', 'red']) Object.assign(this.engine.state.teams[t], { deck: [], hand: [], queue: [] }); // 지난 경기 덱에 남아 있을 수 있다
    this.#saveMeta();
  }

  saveArena({ data, k, clear }) {
    const scale = Math.round(Number(k));
    if (!(scale >= 50 && scale <= 150)) no('크기는 50~150% 사이입니다');
    if (clear) {
      this.store.removePhoto('arena');
      this.arena = { ext: null, v: this.arena.v + 1, k: 100 };
    } else if (typeof data === 'string') {
      const img = images.accept(data, ARENA_LIMIT);
      this.store.savePhoto('arena', img.ext, img.buf);
      this.arena = { ext: img.ext, v: this.arena.v + 1, k: scale };
    } else if (this.arena.ext) this.arena.k = scale;
    else no('먼저 사진을 고르세요');
    this.store.write('arena.json', this.arena);
  }

  // ───── 보내는 내용 ─────

  #cards() {
    this.cardsView ??= this.cards.list().map((c) => {
      const p = this.photos[c.id];
      return { id: c.id, no: c.no, name: c.name, unit: c.unitName ?? c.name, kind: c.kind, rarity: c.rarity, elixir: c.elixir ?? null, slot: c.slot ?? null, added: this.cards.isAdded(c.id), photo: p ? `/photos/${c.id}.${p.ext}?v=${p.v}` : null, fields: fields(c) };
    });
    return this.cardsView;
  }

  #count(role, team) {
    let n = 0;
    for (const c of this.clients) if (c.role === role && c.team === team) n++;
    return n;
  }

  // 모든 화면이 함께 받는 내용
  #public() {
    const e = this.engine;
    const s = e.state;
    const tally = s.tally.date === this.today() ? s.tally : { blue: 0, red: 0, games: 0 };
    return {
      phase: s.phase,
      paused: s.paused,
      pauseReason: s.pauseReason,
      time: Math.max(0, Math.ceil(s.timeLeft - 1e-6)),
      left: Math.max(0, Math.ceil(s.left)),
      towers: Object.fromEntries(TEAMS.map((t) => [t, Object.fromEntries(TOWER_SIDES.map((k) => [k, hp(s.towers[t][k])]))])),
      units: s.units.map((u) => ({ ref: `u${u.uid}`, team: u.team, card: u.card, tile: u.tile, st: u.st, ...hp(u) })),
      buildings: s.buildings.map((b) => ({ ref: `b${b.uid}`, team: b.team, card: b.card, tile: b.tile, ...hp(b) })),
      spells: s.spells.map((x) => ({ sid: x.sid, team: x.team, card: x.card, tile: x.tile })),
      crowns: { blue: e.crowns('blue'), red: e.crowns('red') },
      result: s.result,
      tally: { blue: tally.blue, red: tally.red, games: tally.games },
      online: { blue: this.#count('player', 'blue') > 0, red: this.#count('player', 'red') > 0 },
      ready: s.ready,
      devices: { ok: this.settings.roles.filter((r) => this.wrists.connected(r.slot)).length, total: this.settings.roles.length },
      arena: this.arena.ext ? { src: `/photos/arena.${this.arena.ext}?v=${this.arena.v}`, k: this.arena.k } : { src: null, k: 100 },
      cards: this.#cards(),
    };
  }

  // 그 화면만 받는 내용. 상대의 손패, 엘릭서, 드래프트 선택은 보내지 않는다.
  #private(c) {
    const e = this.engine;
    const s = e.state;
    const out = { auth: { admin: c.role === 'admin', pinSet: this.auth.pinSet, lock: this.auth.lockLeft(c.ip) } };
    if (c.role === 'player') {
      const t = c.team;
      const me = s.teams[t];
      const inGame = s.phase === 'ready' || s.phase === 'battle';
      const d = s.draft;
      out.my = {
        team: t,
        elixir: floor1(me.elixir),
        max: this.settings.maxElixir,
        hand: inGame ? me.hand.map((id) => ({ id, lock: e.blockReason(t, id) })) : [],
        next: inGame ? (me.queue[0] ?? null) : null,
        deck: s.phase === 'loading' || s.phase === 'draft' ? [] : me.deck,
        deploy: me.deploy,
        confirmed: s.confirm[t],
        draft: d && { round: d.round + 1, rounds: this.settings.draftRounds, options: d.choice[t] ? null : e.draftOptions(t), chosen: d.choice[t], picks: d.picks[t], passed: d.passed[t] },
      };
    } else if (c.role === 'admin') {
      const t = c.team;
      const inGame = s.phase === 'ready' || s.phase === 'battle';
      out.adm = {
        team: t,
        chargeSec: s.chargeSec,
        deploy: { blue: s.teams.blue.deploy, red: s.teams.red.deploy },
        elixir: t ? floor1(s.teams[t].elixir) : null,
        rows: t && inGame ? e.rowsFor(t) : [],
        back: t ? Object.entries(s.perf).filter(([, p]) => p.st === 'dead' && p.team === t).map(([slot, p]) => ({ slot: Number(slot), name: e.unitName(p.card) })) : [],
        undo: t ? (s.undo.findLast((u) => u.side === t)?.label ?? null) : null,
        dev: this.settings.roles.map((r) => this.wrists.status(r.slot)),
        admins: { blue: this.#count('admin', 'blue'), red: this.#count('admin', 'red') },
      };
      if (c.page === 'devices') {
        const v = this.wrists.view();
        const names = new Map(this.settings.roles.map((r) => [r.slot, [...r.units.map((u) => e.unitName(u)), ...this.cards.added.filter((c) => c.slot === r.slot).map((c) => c.name)]]));
        out.devs = { ...v, list: v.list.map((d) => ({ ...d, names: names.get(d.slot) })) };
      }
    }
    return out;
  }

  // 0.1초마다, 그리고 명령을 처리한 직후에 부른다. 화면마다 지난번과 달라진 값만 보낸다.
  broadcast() {
    let pub = null;
    for (const c of this.clients) {
      if (!c.role || c.ws.readyState !== 1 || c.ws.bufferedAmount > 1_000_000) continue;
      pub ??= Object.entries(this.#public()).map(([k, v]) => [k, JSON.stringify(v)]);
      const full = c.last === null;
      if (full) c.last = {};
      const parts = [];
      const mine = Object.entries(this.#private(c)).map(([k, v]) => [k, JSON.stringify(v)]);
      for (const [key, json] of [...pub, ...mine]) {
        if (c.last[key] === json) continue;
        c.last[key] = json;
        parts.push(`${JSON.stringify(key)}:${json}`);
      }
      const t = this.now();
      if (parts.length) c.ws.send(`{"t":"${full ? 'full' : 'd'}","d":{${parts.join(',')}}}`);
      else if (t - c.sentAt > 1000) c.ws.send('{"t":"p"}'); // 바뀐 게 없어도 1초마다 살아 있음을 알린다
      else continue;
      c.sentAt = t;
    }
  }

  // 전투 중 담당 관리자 화면이 끊긴 채 일정 시간이 지나면 스스로 멈춘다
  tick() {
    const s = this.engine.state;
    for (const t of TEAMS) {
      const here = this.#count('admin', t) > 0;
      if (s.phase !== 'battle') this.adminSeen[t] = here;
      else if (here) this.adminSeen[t] = true;
      if (here || !this.adminSeen[t] || s.phase !== 'battle' || s.paused) this.adminGone[t] = null;
      else if ((this.adminGone[t] ??= this.now()) + this.settings.adminLostSec * 1000 < this.now()) {
        this.engine.pause(true, `${TEAM_NAME[t]} 담당 관리자 화면의 연결이 끊겼습니다`);
        this.adminGone[t] = null;
      }
    }
  }
}

module.exports = { Hub };

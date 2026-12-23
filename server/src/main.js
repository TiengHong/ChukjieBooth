'use strict';
// 실사판 클래시로얄 부스 서버. 경기 계산, 저장, 화면 제공을 이 프로그램 하나가 맡는다.
//   PORT    웹 포트 (기본 3000)
//   DEVICE  fake = 가짜 손목 장치(기본), serial = USB에 꽂은 중계 ESP32
//   RELAY_PORT  중계 ESP32의 포트 이름을 직접 정할 때
//   DATA_DIR    저장 폴더 (기본 server/data)
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { Engine, STATE_VERSION } = require('./game/engine');
const { CardBook } = require('./game/cards');
const { Store } = require('./store/store');
const { Auth } = require('./realtime/auth');
const { Hub } = require('./realtime/hub');
const { createHandler } = require('./web/static');
const { RelayLink } = require('./device/relay-link');
const { WristHub } = require('./device/wrist-hub');
const { fakeWristTransport } = require('./device/fake-wrists');

const ROOT = path.join(__dirname, '..');
const today = () => new Date().toLocaleDateString('sv'); // 2026-12-20

// 화면 파일 내용을 모두 합쳐 만든 짧은 값. 서버를 다시 켠 뒤 이 값이 달라졌으면 열려 있던 화면이 스스로 새로 고친다.
function buildOf(dir) {
  const hash = crypto.createHash('sha1');
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (/\.(js|css|html|json)$/.test(f.name)) hash.update(`${path.relative(dir, p)}\n`).update(fs.readFileSync(p));
    }
  };
  walk(dir);
  return hash.digest('hex').slice(0, 12);
}

function loadSettings(store) {
  const base = require(path.join(ROOT, 'defaults', 'settings.json'));
  const changed = store.read('settings.json', {});
  return { ...base, ...changed, towers: { ...base.towers, ...changed.towers } };
}

function openLink(device, relayPort, say) {
  if (device !== 'serial') {
    const fake = fakeWristTransport();
    return { link: new RelayLink({ transport: fake }), fake };
  }
  try {
    return { link: new RelayLink({ transport: require('./device/serial-transport'), path: relayPort }), fake: null };
  } catch (err) {
    say(`USB 통신을 쓸 수 없어 손목 장치 없이 켭니다: ${err.message}`);
    return { link: new RelayLink({ transport: { list: async () => [], open: async () => Promise.reject(new Error('없음')) } }), fake: null };
  }
}

async function start({ port = Number(process.env.PORT) || 3000, dataDir = process.env.DATA_DIR || path.join(ROOT, 'data'), device = process.env.DEVICE || 'fake', relayPort = process.env.RELAY_PORT || null, tickMs = 100, saveMs = 1000, quiet = false } = {}) {
  const say = quiet ? () => {} : (text) => console.log(`${new Date().toLocaleTimeString('ko-KR', { hour12: false })}  ${text}`);
  const store = new Store(dataDir);
  const settings = loadSettings(store);
  const savedCards = store.read('cards.json', {});
  const cards = new CardBook(require(path.join(ROOT, 'defaults', 'cards.json')), savedCards.edits, savedCards.added);
  const auth = new Auth(store);

  // 저장해 둔 경기가 있으면 이어간다. 전투 중이었다면 일시정지 상태로 연다.
  let state = store.read('state.json', null);
  if (!state || typeof state.phase !== 'string' || !state.teams) state = null;
  // 저장 모양이 다른 예전 경기는 이어갈 수 없다. 대기 중이었으면 전적만 남기고 장치 표를 새로 만든다
  if (state && state.v !== STATE_VERSION) {
    if (state.phase === 'lobby') Object.assign(state, { v: STATE_VERSION, perf: undefined, units: [], undo: [] });
    else {
      state = null;
      say('저장된 경기가 예전 형식이라 처음부터 시작합니다.');
    }
  }
  // 카드 목록에서 빠진 카드가 저장된 경기에 남아 있으면 버린다 (대기 중이면 지난 덱만 비운다)
  if (state) {
    const teams = Object.values(state.teams);
    const used = [...teams.flatMap((t) => [...(t.deck ?? []), ...(t.hand ?? []), ...(t.queue ?? [])]), ...(state.draft?.pool ?? []), ...[...(state.units ?? []), ...(state.buildings ?? []), ...(state.spells ?? [])].map((x) => x.card)];
    if (used.some((id) => !cards.get(id))) {
      if (state.phase === 'lobby') for (const t of teams) Object.assign(t, { deck: [], hand: [], queue: [] });
      else state = null;
      say('없어진 카드가 저장된 경기에 있어 ' + (state ? '지난 덱을 비웠습니다.' : '경기를 처음부터 시작합니다.'));
    }
  }
  const engine = new Engine({ cards, settings, state, today });
  if (state?.phase === 'battle') {
    Object.assign(engine.state, { paused: true, pauseReason: '서버가 다시 켜졌습니다. 확인한 뒤 재개하세요' });
    say('전투 중에 꺼졌던 경기를 일시정지 상태로 이어갑니다.');
  }

  const { link, fake } = openLink(device, relayPort, say);
  const wrists = new WristHub({ link, engine, cards, settings, mode: fake ? 'fake' : 'serial', fake, onButton: (dev) => engine.button(dev) });
  engine.deviceOk = (dev) => wrists.usable(dev);

  const publicDir = path.join(ROOT, '..', 'client');
  const server = http.createServer(createHandler({ publicDir, photoDir: store.photoDir }));
  const hub = new Hub({ server, engine, cards, store, auth, wrists, settings, today, photos: savedCards.photos ?? {}, build: buildOf(publicDir) });
  engine.onEvent = (ev) => {
    wrists.onEvent(ev);
    if (ev.type === 'result') store.log({ at: new Date().toISOString(), c: 'result', result: ev.result }, today());
  };
  link.on('log', say);
  link.on('connected', (i) => say(`중계기 연결됨  ${i.path}`));
  link.on('disconnected', (reason) => {
    say(`중계기 끊김  ${reason}`);
    if (!fake && engine.state.phase === 'battle') engine.pause(true, '중계 ESP32의 연결이 끊겼습니다');
  });
  link.start();

  // 0.1초마다: 실제로 지난 시간을 재서 계산하고, 손목 장치와 화면에 보낸다
  let last = performance.now();
  let lastSaved = '';
  const save = () => {
    const json = JSON.stringify(engine.state);
    if (json === lastSaved) return;
    try {
      store.write('state.json', engine.state);
      lastSaved = json;
    } catch (err) {
      say(`경기 상태를 저장하지 못했습니다: ${err.message}`);
    }
  };
  const loop = setInterval(() => {
    const now = performance.now();
    engine.tick((now - last) / 1000);
    last = now;
    hub.tick();
    wrists.tick();
    hub.broadcast();
  }, tickMs);
  const saver = setInterval(save, saveMs);

  await new Promise((done, fail) => server.once('error', fail).listen(port, done));
  const actual = server.address().port;
  say(`http://localhost:${actual}  (손목 장치: ${fake ? '가짜 장치' : 'USB 중계기'})`);
  if (!auth.pinSet) say(`관리자 PIN이 아직 없습니다. http://localhost:${actual}/admin 에서 정하세요.`);

  return {
    port: actual, engine, hub, wrists, fake, auth,
    async close() {
      clearInterval(loop);
      clearInterval(saver);
      save();
      hub.close();
      await link.stop();
      await new Promise((done) => server.close(done));
    },
  };
}

if (require.main === module) {
  start().then((app) => {
    const stop = () => app.close().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  }, (err) => {
    console.error(err.code === 'EADDRINUSE' ? '포트가 이미 쓰이고 있습니다. PORT 환경 변수로 다른 포트를 정하세요.' : err);
    process.exit(1);
  });
}

module.exports = { start };

// 서버와의 웹소켓 연결. 끊기면 화면에 알리고 스스로 다시 붙는다.
// 화면은 명령(cmd)만 보내고, 서버가 보낸 상태(S)를 그리기만 한다.

export const S = {}; // 서버가 보낸 상태. 접속 직후 전체를 받고, 그 뒤로는 바뀐 값만 덮어쓴다
export const net = { online: false, loaded: false, toast: '' };
const subs = new Set();
const waiting = new Map(); // 명령 id -> 답을 기다리는 명령
const KEY = 'clas10-admin';
let ws = null, role = null, heardAt = 0, toastTimer = 0;
let build = null; // 이 화면을 받았을 때의 서버 화면 파일 값

// 관리자 로그인 표: 이 탭을 닫으면 사라진다
export const token = { get: () => sessionStorage.getItem(KEY), set: (v) => (v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY)) };
export const subscribe = (fn) => (subs.add(fn), () => subs.delete(fn));
const changed = () => subs.forEach((fn) => fn());

export function toast(text) {
  net.toast = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ((net.toast = ''), changed()), 2600);
  changed();
}

const send = (msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg));
const sayHello = () => role && send({ t: 'hello', ...role, token: token.get() });

// 이 화면의 역할을 서버에 알린다: { role: 'player' | 'admin' | 'tv' | 'guest', team, page }
export function hello(next) {
  role = next;
  net.loaded = false;
  sayHello();
  changed();
}

// 로그인 표가 바뀌었을 때 같은 역할로 다시 알린다
export const rehello = () => hello(role);

function connect() {
  const mine = (ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`));
  mine.onopen = () => {
    heardAt = Date.now();
    net.online = true;
    sayHello();
    for (const w of waiting.values()) send(w.msg); // 끊긴 사이에 못 보낸 명령. id가 같아 두 번 처리되지 않는다
    changed();
  };
  mine.onmessage = (ev) => {
    if (mine !== ws) return;
    heardAt = Date.now();
    const m = JSON.parse(ev.data);
    if (m.t === 'ack') return waiting.get(m.id)?.done(m);
    if (m.t === 'full') {
      // 서버를 고쳐서 다시 켰으면 화면 파일도 새로 받는다. 홈 화면에 설치한 앱에는 새로 고침 버튼이 없다.
      if (build && m.d.build && m.d.build !== build) return location.reload();
      build ??= m.d.build ?? null;
      for (const k of Object.keys(S)) delete S[k];
      net.loaded = true;
    } else if (m.t !== 'd') return;
    Object.assign(S, m.d);
    changed();
  };
  mine.onclose = () => mine === ws && drop();
}

function drop() {
  const old = ws;
  ws = null;
  net.online = false;
  old?.close();
  changed();
  setTimeout(connect, 1000);
}

// 서버는 바뀐 게 없어도 1초마다 신호를 보낸다. 4초 동안 조용하면 끊긴 것으로 본다.
setInterval(() => ws?.readyState === 1 && Date.now() - heardAt > 4000 && drop(), 1000);
connect();

const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');

// 명령을 보내고 서버의 답 { ok, reason, data }을 기다린다. 거절되면 이유를 화면에 띄운다.
export function cmd(c, a = {}, { quiet = false } = {}) {
  return new Promise((resolve) => {
    const id = newId();
    const done = (ack) => {
      waiting.delete(id);
      clearTimeout(timer);
      if (!ack.ok && !quiet) toast(ack.reason);
      resolve(ack);
    };
    const timer = setTimeout(() => done({ ok: false, reason: '서버가 응답하지 않습니다' }), 4000);
    waiting.set(id, { msg: { t: 'cmd', id, c, a }, done });
    send(waiting.get(id).msg);
  });
}

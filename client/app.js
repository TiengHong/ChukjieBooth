// 주소에 맞는 화면을 고르고, 서버가 단계를 바꾸면 플레이어 화면을 함께 옮긴다.
import { html, render, useState, useEffect, useStore, go, TN } from './ui.js';
import { S, net, hello } from './net.js';
import { Home } from './screens/home.js';
import { PlayerMain, MyCards, Loading, Draft, Result } from './screens/player.js';
import { Battle } from './screens/battle.js';
import { Tv } from './screens/tv.js';
import { Pin, Menu, TeamAdmin } from './screens/admin.js';
import { CardsAdmin } from './screens/cards-admin.js';
import { ArenaAdmin } from './screens/arena-admin.js';
import { Devices } from './screens/devices.js';

const ADMIN = { '/admin/menu': [Menu, '관리자 메뉴', 'menu'], '/admin/cards': [CardsAdmin, '카드 관리', 'cards'], '/admin/arena': [ArenaAdmin, '경기장 사진 관리', 'arena'], '/devices': [Devices, '손목 장치 관리', 'devices'] };
const PLAYER = { main: [PlayerMain, '메인'], deck: [PlayerMain, '내 덱'], cards: [MyCards, '내 카드'], loading: [Loading, '로딩'], draft: [Draft, '드래프트'], battle: [Battle, '전투'], status: [Battle, 'HP 목록'], result: [Result, '결과'] };
// 서버의 단계마다 플레이어가 있을 수 있는 화면. 첫 번째가 기본.
const STAY = { lobby: ['main', 'cards', 'deck'], loading: ['loading'], draft: ['draft'], ready: ['battle', 'status'], battle: ['battle', 'status'], result: ['result'] };

function route(path) {
  const p = path.replace(/\/+$/, '') || '/';
  const m = /^\/(blue|red)(?:\/(\w+))?$/.exec(p);
  if (m && PLAYER[m[2] ?? 'main']) {
    const name = m[2] ?? 'main';
    return { path: p, name, team: m[1], View: PLAYER[name][0], title: `${TN[m[1]]} ${PLAYER[name][1]}`, hello: { role: 'player', team: m[1] } };
  }
  if (p === '/admin') return { path: p, name: 'pin', View: Pin, title: '관리자 로그인', admin: true, hello: { role: 'admin', page: 'login' } };
  if (p === '/admin/blue' || p === '/admin/red') return { path: p, name: 'team', team: p.slice(7), View: TeamAdmin, title: `${TN[p.slice(7)]} 담당 관리자`, admin: true, hello: { role: 'admin', team: p.slice(7), page: 'team' } };
  if (ADMIN[p]) return { path: p, name: ADMIN[p][2], View: ADMIN[p][0], title: ADMIN[p][1], admin: true, hello: { role: 'admin', page: ADMIN[p][2] } };
  if (p === '/tv') return { path: p, name: 'tv', View: Tv, title: 'TV', wide: true, hello: { role: 'tv' } };
  return { path: '/', name: 'home', View: Home, title: '역할 고르기', hello: { role: 'guest' } };
}

// 화면 크기에 맞춰 통째로 늘리거나 줄인다. TV는 높이 720에 맞추고, 16:9보다 넓은 화면이면 가로를 늘려 양옆 칸이 채운다.
function fit(wide) {
  const h = wide ? 720 : 1280, w = wide ? Math.max(1280, Math.round((720 * innerWidth) / innerHeight)) : 800;
  const k = Math.min(innerWidth / w, innerHeight / h);
  Object.assign(document.getElementById('st').style, { width: `${w}px`, height: `${h}px`, transform: `translate(${(innerWidth - w * k) / 2}px,${(innerHeight - h * k) / 2}px) scale(${k})` });
}

function App() {
  const [path, setPath] = useState(location.pathname);
  useStore();
  const r = route(path);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    addEventListener('popstate', on);
    addEventListener('route', on);
    return () => (removeEventListener('popstate', on), removeEventListener('route', on));
  }, []);
  useEffect(() => {
    const on = () => fit(r.wide);
    on();
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, [r.wide]);
  useEffect(() => {
    document.title = `${r.title} | CLAS10 ROYALE`;
  }, [r.title]);
  // 역할이 바뀔 때만 서버에 다시 알린다. 같은 팀의 플레이어 화면끼리 오갈 때는 그대로 둔다.
  const who = JSON.stringify(r.hello);
  useEffect(() => hello(JSON.parse(who)), [who]);

  // 화면 자리 옮기기: 플레이어는 서버의 단계를 따라가고, 관리자 화면은 로그인해야 열린다
  const isPlayer = r.hello.role === 'player';
  let move = null;
  if (net.loaded && isPlayer && S.my?.team === r.team && !STAY[S.phase].includes(r.name)) {
    const to = STAY[S.phase][0];
    move = `/${r.team}${to === 'main' ? '' : `/${to}`}`;
  } else if (net.loaded && r.admin && r.name !== 'pin' && !S.auth.admin) {
    sessionStorage.setItem('clas10-next', r.path);
    move = '/admin';
  } else if (net.loaded && r.name === 'pin' && S.auth.admin) {
    move = sessionStorage.getItem('clas10-next') || '/admin/menu';
  }
  useEffect(() => {
    if (!move) return;
    if (r.name === 'pin') sessionStorage.removeItem('clas10-next');
    go(move, true);
  }, [move]);

  // 역할을 방금 바꿨다면 새 역할의 상태가 올 때까지 기다린다
  const ready = net.loaded && !move && (!isPlayer || S.my?.team === r.team) && (!r.admin || r.name === 'pin' || (S.adm && (S.adm.team ?? undefined) === r.team));
  return html`
    ${ready ? html`<${r.View} key=${r.View.name + (r.team ?? '')} team=${r.team} name=${r.name} />` : html`<div class="bg ctr o" style="font-size:30px">${net.online ? '' : '서버에 연결하는 중…'}</div>`}
    ${!net.online && net.loaded && html`<div class="lost" role="alert">서버와 연결이 끊겼습니다. 다시 연결하는 중…</div>`}
    ${net.toast && html`<div class="toast" role="status">${net.toast}</div>`}
  `;
}

// 앱처럼 쓰기: 두 손가락 확대(iOS), 두 번 터치 확대, 길게 눌렀을 때 뜨는 메뉴를 막는다. 입력 칸은 그대로 둔다.
const stop = (e) => e.preventDefault();
addEventListener('gesturestart', stop);
addEventListener('dblclick', stop);
addEventListener('contextmenu', (e) => e.target.closest?.('input,textarea') || e.preventDefault());
addEventListener('touchstart', () => {}, { passive: true }); // iOS에서 누른 모양(:active)이 보이게

render(html`<${App} />`, document.getElementById('st'));

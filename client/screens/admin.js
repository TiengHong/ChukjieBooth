// 관리자: PIN 로그인, 메뉴, 팀 담당 화면(자기 팀이 받는 공격을 켜고 끈다).
import { html, at, sv, link, go, press as now, useState, useEffect, Card, TN, mmss } from '../ui.js';
import { S, cmd, toast, token, rehello } from '../net.js';
import { TC, towerArt } from '../art.js';

const PIN_LEN = 4;

// 처음 켰을 때는 PIN을 정하고(두 번 입력), 그 뒤로는 로그인한다
export function Pin() {
  const [pin, setPin] = useState('');
  const [first, setFirst] = useState(null); // PIN을 정할 때 처음 입력한 값
  const [msg, setMsg] = useState('');
  const { pinSet, lock } = S.auth;
  const enter = async () => {
    if (pin.length < PIN_LEN) return setMsg(`숫자 ${PIN_LEN}자리를 입력하세요`);
    setPin('');
    if (!pinSet && first === null) return setFirst(pin), setMsg('');
    if (!pinSet && first !== pin) return setFirst(null), setMsg('두 번 입력한 PIN이 다릅니다. 처음부터 다시 입력하세요');
    const ack = await cmd(pinSet ? 'pin.login' : 'pin.set', { pin }, { quiet: true });
    setFirst(null);
    if (!ack.ok) return setMsg(ack.reason);
    token.set(ack.data.token);
    rehello();
  };
  const press = (n) => {
    setMsg('');
    if (n === '지움') setPin((p) => p.slice(0, -1));
    else if (n === '확인') enter();
    else setPin((p) => (p.length < PIN_LEN ? p + n : p)); // 빠르게 이어 눌러도 빠지지 않게 앞의 값에 붙인다
  };
  const guide = lock ? `여러 번 틀렸습니다. ${lock}초 뒤에 다시 시도하세요` : !pinSet ? (first === null ? `처음 켰습니다. 관리자 PIN ${PIN_LEN}자리를 정하세요` : '같은 PIN을 한 번 더 입력하세요') : `PIN ${PIN_LEN}자리를 입력하세요`;
  return html`<div class="bg"></div>
    ${at(0, 150, 800, 130, html`<span style="font-size:46px">${pinSet ? '관리자 로그인' : '관리자 PIN 정하기'}</span><span style="font-size:22px">${guide}</span>`, '', 'o ctr')}
    ${at(260, 310, 280, 50, Array.from({ length: PIN_LEN }, (_, i) => html`<i style=${`width:38px;height:38px;border-radius:50%;border:4px solid #fff;background:${i < pin.length ? '#fff' : 'none'}`}></i>`), 'display:flex;justify-content:space-between')}
    ${at(60, 366, 680, 36, msg, 'font-size:21px;color:#ffb3b8', 'ctr')}
    ${at(190, 410, 420, 560, [1, 2, 3, 4, 5, 6, 7, 8, 9, '지움', 0, '확인'].map((n) => html`<a class=${`btn o tap ${n === '확인' ? 'gre' : n === '지움' ? 'gry' : 'blu'} ${lock ? 'dis' : ''}`} style=${`font-size:${typeof n === 'number' ? 42 : 28}px`} ...${now(() => press(n))}>${n}</a>`), 'display:grid;grid-template-columns:repeat(3,1fr);gap:16px')}
    <a class="ab o ctr tap" style="left:0;right:0;top:1030px;font-size:24px;padding:14px" ...${link('/')}>돌아가기</a>`;
}

const MENU = [['/admin/blue', '블루 담당', 'blu'], ['/admin/red', '레드 담당', 'red'], ['/admin/cards', '카드 사진·스펙 관리', 'y'], ['/admin/arena', '경기장 사진 관리', 'y'], ['/devices', '손목 장치 관리', 'gre'], ['/', '처음 화면', 'gry']];

export function Menu() {
  const logout = async () => {
    await cmd('pin.logout');
    token.set(null);
    go('/');
  };
  return html`<div class="bg"></div>${at(0, 150, 800, 80, '관리자 화면으로 이동', 'font-size:46px', 'o ctr')}
    ${MENU.map(([url, name, color], i) => html`<a class=${`ab btn ${color} o tap`} ...${link(url)} style=${`left:140px;top:${270 + i * 140}px;width:520px;height:118px;font-size:34px`}>${name}</a>`)}
    <a class="ab o ctr tap" style="left:0;right:0;top:1130px;font-size:24px;padding:14px" onClick=${logout}>로그아웃</a>`;
}

const PHASE = { lobby: '대기', loading: '로딩', draft: '드래프트', ready: '전투 준비', battle: '전투 중', result: '결과' };
const DEV_WORD = { lost: '연결 끊김', diff: '화면 다름', low: '배터리 부족', dup: 'ID 겹침' };
const idText = (dev) => `ID ${String(dev).padStart(3, '0')}`;

// 관리자 화면 공통 머리띠
export const Head = ({ title, color = '#2a3350', right }) => html`<div class="hd" style=${`background:${color}`}><span>${title}</span>${right ?? html`<a ...${link('/admin/menu')} style="font-size:20px">관리자 메뉴</a>`}</div>`;

// 두 번 눌러야 하는 버튼: 처음 누르면 3초 동안 확인을 기다린다
function Twice({ label, onDone }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);
  return html`<a class=${`b ${armed ? 'arm' : 'warn'}`} style="margin-left:auto" onClick=${() => (armed ? (setArmed(false), onDone()) : setArmed(true))}>${armed ? '한 번 더 누르면 끝납니다' : label}</a>`;
}

function Row({ r, t }) {
  const moving = r.st === 'moving';
  return html`<div class="row" style=${r.late ? 'box-shadow:0 0 0 4px #e08a00' : ''}>
    <span>${r.kind === 'tower' ? sv('-60 -70 120 130', 78, towerArt(t, r.tower === 'king')) : html`<${Card} id=${r.card} cls="sm" cost=${false} />`}</span>
    <div><div style="display:flex;justify-content:space-between;font-size:22px"><b>${r.name}${r.tile ? html` <span style="font-size:17px;color:#5a6684">${r.tile}${r.dev ? ` · ${idText(r.dev)}` : ''}</span>` : ''}</b><span>${r.hp} / ${r.max}</span></div>
      <div class="hp"><i style=${`width:${(r.hp / r.max) * 100}%;background:${TC[t]}`}></i></div>
      <div class="bs">
        ${moving && html`<span style=${`font-size:17px;color:${r.late ? '#c77700' : '#5a6684'}`}>${r.late ? '도착이 늦습니다' : '이동 중'}</span>
          <a class="b p" onClick=${() => cmd('arrive', { ref: r.ref })}>도착 처리</a><a class="b" onClick=${() => cmd('recall', { dev: r.dev })}>출격 취소</a>`}
        ${r.atk.map((x) => html`<a key=${x.a} class=${`b ${x.on ? 'on' : ''}`} aria-pressed=${x.on} onClick=${() => cmd('attack', { a: x.a, t: r.ref, on: !x.on })}>${x.name}</a>`)}
        ${r.sp.map((x) => html`<a key=${x.a + x.id} class="b sp" onClick=${() => cmd('special', { a: x.a, id: x.id, t: r.ref })}>${x.label}</a>`)}
        ${r.spell.map((x) => html`<a key=${`s${x.sid}`} class="b sp" onClick=${() => cmd('spell', { sid: x.sid, t: r.ref })}>${x.label} ${x.left}초</a>`)}
        ${!moving && !r.atk.length && !r.sp.length && !r.spell.length && html`<span style="font-size:17px;color:#8a94ad">공격할 수 있는 상대가 없습니다</span>`}
      </div></div></div>`;
}

export function TeamAdmin({ team: t }) {
  const a = S.adm, bad = a.dev.map((st, i) => [i + 1, st]).filter(([, st]) => st !== 'ok');
  const inGame = S.phase === 'ready' || S.phase === 'battle';
  const charge = (d) => cmd('charge', { sec: Math.round((a.chargeSec + d) * 10) / 10 });
  const undo = async () => {
    const ack = await cmd('undo');
    if (ack.ok) toast(`되돌렸습니다: ${ack.data.label}`);
  };
  return html`<div class="adm"><${Head} title=${`${TN[t]} 담당 관리자`} color=${TC[t]} right=${html`<span>${S.paused ? '일시정지 ' : ''}${PHASE[S.phase]}${inGame ? ` ${mmss(S.time)}` : ''} <a ...${link('/admin/menu')} style="font-size:18px;text-decoration:underline;margin-left:10px">메뉴</a></span>`} />
    <div style="padding:14px 22px 2px"><div style="display:flex;justify-content:space-between;margin-bottom:8px"><span>손목 장치</span>
      <a ...${link('/devices')} style=${`color:${bad.length ? '#c0202c' : '#2f6fe0'};text-decoration:underline`}>${bad.length ? `${idText(bad[0][0])} ${DEV_WORD[bad[0][1]]}${bad.length > 1 ? ` 외 ${bad.length - 1}대` : ''}, ` : ''}장치 관리</a></div>
      <div style="display:flex;justify-content:space-between">${a.dev.map((st, i) => html`<span class=${`dt ${st === 'lost' ? 'x' : ''}`} style=${st === 'diff' || st === 'low' ? 'background:#e08a00' : st === 'dup' ? 'background:#e03c45' : ''}>${i + 1}</span>`)}</div></div>
    <div class="scroll">
      ${S.paused && html`<div class="row" style="display:block;background:#fff3c4">일시정지: ${S.pauseReason}</div>`}
      ${!inGame && html`<div class="row" style="display:block;line-height:1.7">
        ${S.phase === 'lobby' && html`<b style="font-size:24px">플레이어를 기다리는 중</b><br />블루팀: ${!S.online.blue ? '접속 안 함' : S.ready.blue ? '준비 완료' : '접속함'}<br />레드팀: ${!S.online.red ? '접속 안 함' : S.ready.red ? '준비 완료' : '접속함'}<br /><span style="color:#5a6684;font-size:17px">두 플레이어가 전투를 누르면 시작합니다.</span>`}
        ${(S.phase === 'loading' || S.phase === 'draft') && html`<b style="font-size:24px">${PHASE[S.phase]} 진행 중</b><br /><span style="color:#5a6684;font-size:17px">드래프트가 끝나면 이 화면에 타워와 캐릭터가 나옵니다.</span>`}
        ${S.phase === 'result' && S.result && html`<b style="font-size:24px">경기 끝: ${S.result.winner === 'draw' ? '무승부' : `${TN[S.result.winner]} 승리`}</b><br />부순 타워 블루 ${S.result.crowns.blue} : 레드 ${S.result.crowns.red}<br /><span style="color:#5a6684;font-size:17px">두 플레이어가 확인을 누르면 대기로 돌아갑니다.</span>
          <div class="bs" style="margin-top:10px"><a class="b p" onClick=${() => cmd('lobby')}>지금 대기 화면으로</a></div>`}
      </div>`}
      ${S.phase === 'ready' && html`<div class="row" style="display:block">두 팀 관리자가 모두 <b>배치 허용</b>을 켜면 전투가 시작됩니다. (블루 ${a.deploy.blue ? '켜짐' : '꺼짐'}, 레드 ${a.deploy.red ? '켜짐' : '꺼짐'})</div>`}
      ${a.rows.map((r) => html`<${Row} key=${r.ref} r=${r} t=${t} />`)}
      ${a.back.length > 0 && html`<div class="row" style="display:block"><b>대기석으로 돌아가는 중</b><div class="bs" style="margin-top:8px">${a.back.map((x) => html`<a key=${x.dev} class="b" onClick=${() => cmd('recall', { dev: x.dev })}>${idText(x.dev)} ${x.name} 복귀 처리</a>`)}</div></div>`}
    </div>
    <div style="background:#fff;padding:16px 22px;border-top:3px solid #cdd6e8">
      <div class="bs"><b style="font-size:24px;color:#b01ca6">엘릭서 ${inGame ? Math.floor(a.elixir) : '-'}</b><span style="margin-left:auto">충전 시간</span>
        <a class="b" aria-label="충전 시간 줄이기" onClick=${() => charge(-0.5)}>−</a><b style="font-size:24px;width:74px;text-align:center">${a.chargeSec.toFixed(1)}초</b><a class="b" aria-label="충전 시간 늘리기" onClick=${() => charge(0.5)}>+</a></div>
      <div class="bs" style="margin-top:6px;font-size:16px;color:#5a6684">충전 시간은 양 팀에 똑같이 적용됩니다 (1.0~10.0초)${a.undo ? html`<span style="margin-left:auto">되돌릴 것: ${a.undo}</span>` : ''}</div>
      <div class="bs" style="margin-top:12px">
        <a class=${`b ${a.deploy[t] ? 'p' : ''} ${inGame ? '' : 'dis'}`} aria-pressed=${a.deploy[t]} onClick=${() => cmd('deploy', { on: !a.deploy[t] })}>배치 허용 ${a.deploy[t] ? '켜짐' : '꺼짐'}</a>
        <a class=${`b ${S.paused ? 'on2' : ''} ${S.phase === 'lobby' || S.phase === 'result' ? 'dis' : ''}`} onClick=${() => cmd('pause', { on: !S.paused })}>${S.paused ? '재개' : '일시정지'}</a>
        <a class=${`b ${a.undo ? '' : 'dis'}`} onClick=${undo}>되돌리기</a>
        ${S.phase !== 'lobby' && S.phase !== 'result' && html`<${Twice} label="게임 종료 (2번)" onDone=${() => cmd('end')} />`}
      </div></div></div>`;
}

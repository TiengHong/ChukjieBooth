// 플레이어 태블릿: 메인(준비), 내 카드, 내 덱, 로딩, 드래프트, 결과. 전투는 battle.js.
import { html, at, raw, sv, link, Night, Card, NamedCard, Unknown, TN, OP } from '../ui.js';
import { S, cmd } from '../net.js';
import { cardArt, cup, crown, blade, gearI, board, fan, swords, TC } from '../art.js';

const DECK_ICON = '<g stroke="#f0b43c" stroke-width="4"><rect x="-8" y="-30" width="34" height="50" rx="5" transform="rotate(22)" fill="#4a2a9c"/><rect x="-22" y="-30" width="36" height="52" rx="5" transform="rotate(-6)" fill="#7c3fd0"/></g><path d="M-18 4l-3 -18 8 7 5 -10 6 9 7 -8 1 18z" fill="#ffd34d"/>';
const CHEST = '<path d="M-32 -8h64v38h-64z" fill="#4f86d8" stroke="#10131f" stroke-width="4"/><path d="M-32 -8q0 -24 32 -24t32 24z" fill="#8fb7f0" stroke="#10131f" stroke-width="4"/><path d="M-8 -14h16v18H-8z" fill="#f0b43c" stroke="#10131f" stroke-width="3"/>';
const PROFILE = '<path d="M0 -34L32 -18V18L0 34L-32 18V-18z" fill="#3f83e0" stroke="#f0b43c" stroke-width="5"/><circle cy="-8" r="9" fill="#fff"/><path d="M-16 18q0 -18 16 -18t16 18z" fill="#fff"/>';
const banner = (t) => `<defs><pattern id="dm" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M13 0L26 13L13 26L0 13z" fill="#fff" opacity=".13"/></pattern></defs><path d="M0 6H452L410 76L452 148H0z" fill="${t === 'red' ? '#8f1d2a' : '#12479f'}"/><path d="M0 18H432L396 76L432 136H0z" fill="${TC[t]}"/><path d="M0 18H432L396 76L432 136H0z" fill="url(#dm)"/><g transform="translate(230 78) rotate(62)">${blade}</g><g transform="translate(290 80) rotate(-118) scale(.95)">${blade}</g>`;
const PLATE = '<g fill="#4f9a2f" stroke="#2c5c18" stroke-width="3"><path d="M58 60L6 20L34 84L0 78L34 122L10 138L60 140zM578 60L630 20L602 84L636 78L602 122L626 138L576 140z"/></g><path d="M66 40Q100 -8 190 8T420 4T570 40z" fill="#f2f8ff"/><rect x="28" y="12" width="580" height="174" rx="87" fill="#f0b43c"/><rect x="34" y="18" width="568" height="162" rx="81" fill="#c4161f"/><path d="M34 99a81 81 0 0 1 81 -81H521a81 81 0 0 1 81 81z" fill="#e5323a"/>';
const playable = () => S.cards.filter((c) => c.kind !== 'summon');

// 왼쪽 위의 카드 수 막대
const Count = () => [
  at(34, 17, 238, 38, html`<i class="ab" style="inset:3px auto 3px 3px;width:200px;background:linear-gradient(#5fe9ff 50%,#1cc3f2 50%);border-radius:5px"></i><span class="o ab" style="left:0;right:0;text-align:center;font-size:24px;top:1px">카드 ${playable().length}</span>`, 'background:#0a1238;border:2px solid #2a4b94;border-radius:8px'),
  at(0, 2, 66, 66, sv('-35 -40 70 80', 62, DECK_ICON)),
];

// 경기장 그림: 관리자가 올린 사진이 없으면 기본 그림
export const Stadium = ({ arena }) => (arena.src ? html`<img src=${arena.src} alt="경기장" draggable=${false} style=${`display:block;width:100%;height:100%;object-fit:contain;transform:scale(${arena.k / 100})`} />` : html`<div style="width:100%;height:100%" ...${raw(board)} />`);

// 아래 메뉴: on = 'battle' | 'cards'
function Nav({ t, on }) {
  const cards = on === 'cards';
  const arrow = (right) => html`<svg class="ab" style=${`${right ? 'right' : 'left'}:12px;top:44px`} viewBox="0 0 20 28" width="20"><path d=${right ? 'M3 2L18 14L3 26z' : 'M17 2L2 14L17 26z'} fill="#a8e4ff" stroke="#10131f" stroke-width="3" /></svg>`;
  return html`<div class="nav" style=${`grid-template-columns:40px 120px ${cards ? '234px 123px' : '123px 234px'} 121px 122px 40px`}>
    <i></i><span>${sv('-40 -40 80 80', 84, CHEST)}</span>
    ${cards
      ? html`<span class="on" style="position:relative">${arrow(0)}${arrow(1)}<span style="margin-top:-34px">${sv('-40 -40 80 80', 112, fan)}</span><span class="o" style="font-size:22px;margin-top:-26px">카드</span></span>
          <a class="tap" aria-label="전투" ...${link(`/${t}`)}>${sv('-60 -98 120 176', 70, swords)}</a>`
      : html`<a class="tap" aria-label="내 카드" ...${link(`/${t}/cards`)}>${sv('-40 -40 80 80', 88, fan)}</a>
          <span class="on"><span style="margin-top:-52px">${sv('-60 -98 120 176', 92, swords)}</span><span class="o" style="font-size:22px;margin-top:-28px">전투</span></span>`}
    <span>${sv('-50 -42 100 86', 72, cup)}</span><span>${sv('-40 -40 80 80', 84, PROFILE)}</span><i></i>
  </div>`;
}

// 메인: 전투 버튼으로 준비한다. name 이 'deck' 이면 내 덱 창을 함께 띄운다.
export function PlayerMain({ team: t, name }) {
  const opp = OP[t], ready = S.ready[t], { games } = S.tally, wins = S.tally[t];
  const talk = !S.online[opp] ? '아직 접속하지 않았습니다' : ready ? '상대가 전투를 누르면 시작합니다' : S.ready[opp] ? '상대가 준비했습니다. 전투를 누르세요' : '접속 완료, 전투를 누르세요';
  return html`<${Night} /><${Count} />
    ${at(0, 92, 456, 152, sv('0 0 456 152', 456, banner(t)))}
    ${at(0, 244, 452, 74, html`<div class="ab" style="left:60px;top:5px"><div class="o" style="font-size:27px">${TN[t]}</div><div style="font-size:17px;color:#a9c6ff;margin-top:-3px">${ready ? '준비 완료' : '플레이어 대기 중'}</div></div>
      <div class="ab o" aria-label="오늘 이긴 판" style="left:286px;top:13px;width:146px;height:46px;background:#0006;border-radius:8px;text-align:right;padding:5px 16px;font-size:27px;color:#ffd34d">${wins}</div>`, 'background:#101b56d9;border-radius:0 0 20px 0')}
    ${at(282, 248, 58, 66, sv('-50 -42 100 86', 58, cup))}
    <a class="ib tap" style="left:698px" aria-label="관리자 로그인" ...${link('/admin')}>${sv('-35 -35 70 70', 66, gearI)}</a>
    ${at(170, 322, 460, 362, html`<${Stadium} arena=${S.arena} />`, '', 'bob')}
    ${at(232, 688, 336, 40, html`<span class="ab" style="left:22px;top:-4px">${sv('-50 -42 100 86', 40, cup)}</span>
      <i class="ab" aria-label="오늘 승률" style="left:76px;top:6px;width:228px;height:20px;background:#0b1024;border-radius:5px;overflow:hidden"><i style=${`display:block;width:${games ? (wins / games) * 100 : 0}%;height:100%;background:linear-gradient(#6fc0ff 50%,#3a93f0 50%)`}></i></i>`)}
    ${at(250, 778, 304, 108, html`<div class="o" style="font-size:24px;color:#ffe28a">상대: ${TN[opp]}</div><div style="font-size:19px;padding:0 10px">${talk}</div>`, 'background:#232a55e8;border:3px solid #f0b43c;border-radius:18px', 'ctr')}
    ${at(382, 884, 40, 20, sv('0 0 40 20', 40, '<path d="M0 0H40L20 18z" fill="#f0b43c"/>'))}
    ${at(84, 900, 636, 190, sv('0 0 636 190', 636, PLATE))}
    <a class="ab ctr tap" ...${link(`/${t}/deck`)} style="left:124px;top:926px;width:146px;height:146px;border-radius:50%;background:radial-gradient(circle at 35% 25%,#eaf8ff,#7db9ea 60%,#4f8fd0);border:4px solid #d6efff">${sv('-40 -40 80 80', 92, fan)}<span class="o" style="font-size:25px;margin-top:-12px">내 덱</span></a>
    <a class=${`ab btn tap ${ready ? 'gry' : 'y'}`} onClick=${() => cmd('ready', { on: !ready })} style="left:290px;top:926px;width:347px;height:146px"><span class="o" style=${`font-size:${ready ? 46 : 64}px`}>${ready ? '준비 취소' : '전투'}</span></a>
    <${Nav} t=${t} on="battle" />
    ${name === 'deck' && html`<${Deck} t=${t} />`}`;
}

// 내 덱: 드래프트로 모은 8장
function Deck({ t }) {
  const deck = S.my.deck;
  const avg = deck.length ? deck.reduce((sum, id) => sum + S.cards.find((c) => c.id === id).elixir, 0) / deck.length : 0;
  return html`<a class="pop" aria-label="닫기" ...${link(`/${t}`)}></a>
    ${at(40, 290, 720, 620, html`<div class="o" style="font-size:40px;text-align:center;margin-bottom:34px">내 덱</div>
      ${deck.length
        ? html`<div class="cl" style="gap:34px 24px">${deck.map((id) => html`<${NamedCard} key=${id} id=${id} />`)}</div><div class="o" style="font-size:25px;text-align:center;margin-top:34px;color:#ff9df7">평균 엘릭서 ${avg.toFixed(1)}</div>`
        : html`<div class="ctr" style="height:400px;font-size:26px;color:#b9ccff">아직 덱이 없습니다.<br />전투를 시작하면 드래프트에서<br />카드 8장을 모읍니다.</div>`}`, `background:#1c2c66;border:5px solid #10131f;border-top:14px solid ${TC[t]};border-radius:26px;padding:24px 34px`)}
    <a class="ab btn red o tap" aria-label="닫기" ...${link(`/${t}`)} style="left:682px;top:312px;width:60px;height:60px;font-size:30px">✕</a>`;
}

// 내 카드: 소환되는 캐릭터를 뺀 카드 전부
export function MyCards({ team: t }) {
  return html`${at(0, 0, 800, 1156, html`<div class="cl">${playable().map((c) => html`<${NamedCard} key=${c.id} id=${c.id} />`)}</div>`, 'background:#3a4a5e;padding:98px 28px 40px', 'sc')}
    ${at(0, 0, 800, 76, '', 'background:linear-gradient(#1b2533,#1b2533e0 70%,#1b253300)')}<${Count} /><${Nav} t=${t} on="cards" />`;
}

export function Loading({ team: t }) {
  const { ok, total } = S.devices;
  return html`<${Night} />${at(0, 0, 800, 1280, '', 'background:#0a1150a8')}${at(100, 250, 600, 90, '경기장 준비 중', 'font-size:60px', 'o ctr')}
    ${['blue', 'red'].map((c, i) => at(i ? 430 : 90, 430, 280, 330, html`<svg viewBox="-60 -90 120 150" width="190" ...${raw(cardArt(i ? 'P.E.K.K.A' : '기사'))} /><div class="o" style="font-size:34px">${TN[c]}${c === t ? ' (나)' : ''}</div>`, `background:${TC[c]};border:6px solid #10131f;border-radius:26px;box-shadow:inset 0 6px 0 #fff5`, 'ctr'))}
    ${at(350, 545, 100, 90, 'VS', 'font-size:56px;color:#ffd34d', 'o ctr')}
    ${at(130, 850, 540, 40, html`<i class="ld" style="display:block;height:100%;width:100%;background:linear-gradient(#ff9df7 50%,#d42bc8 50%)"></i>`, 'background:#0b1024;border:4px solid #10131f;border-radius:12px;overflow:hidden')}
    ${at(100, 905, 600, 60, `손목 장치 ${ok}/${total}개 연결 확인`, `font-size:24px${ok < total ? ';color:#ffb3b8' : ''}`, 'o ctr')}`;
}

// 드래프트: 두 장 중 하나를 고르면 남은 카드는 상대에게 간다. 상대가 고른 카드는 서버가 보내지 않는다.
export function Draft({ team: t }) {
  const d = S.my.draft;
  if (!d) return html`<div class="bg"></div>`;
  const row = (ids) => [...ids.map((id) => html`<${Card} key=${id} id=${id} />`), ...Array.from({ length: Math.max(0, d.rounds - ids.length) }, () => html`<${Unknown} />`)];
  const grid = 'display:grid;grid-template-columns:repeat(4,134px);gap:24px;justify-content:center';
  const two = d.options ?? [d.chosen];
  return html`<div class="bg"></div>
    ${at(0, 0, 800, 84, html`<span class="o" style="font-size:32px">드래프트 ${Math.min(d.round, d.rounds)}/${d.rounds}</span><span class="o" style="font-size:32px;color:#ffd34d">${S.paused ? '일시정지' : `${S.left}초`}</span>`, `background:${TC[t]};display:flex;justify-content:space-between;align-items:center;padding:0 30px;border-bottom:4px solid #10131f`)}
    ${at(60, 112, 680, 40, `상대 덱 (${TN[OP[t]]})`, 'font-size:26px', 'o')}${at(60, 172, 680, 200, row(d.passed), grid)}
    ${at(0, 402, 800, 60, d.options ? '한 장을 고르세요' : '상대를 기다리는 중', 'font-size:42px', 'o ctr')}
    ${two.map((id, i) => html`<a key=${id} class="ab tap pick" onClick=${() => d.options && cmd('pick', { card: id })} style=${`left:${d.options ? 130 + i * 300 : 280}px;top:500px;width:240px;text-align:center`}>
      <${Card} id=${id} cls=${d.options ? '' : 'sel'} /><span class="o" style="font-size:30px;display:block;margin-top:14px">${S.cards.find((c) => c.id === id).name}</span></a>`)}
    ${at(0, 890, 800, 36, '고르지 않은 카드는 상대에게 갑니다', 'font-size:21px;color:#b9ccff', 'ctr')}
    ${at(60, 952, 680, 40, '내 덱', 'font-size:26px', 'o')}${at(60, 1012, 680, 200, row(d.picks), grid)}`;
}

const HOW = { king: '왕 타워가 무너졌습니다', towers: '부순 타워 수로 정했습니다', hp: '남은 타워 HP로 정했습니다', draw: '타워 수와 남은 HP가 모두 같습니다' };

export function Result({ team: t }) {
  const r = S.result;
  if (!r) return html`<${Night} />`;
  const title = r.winner === 'draw' ? '무승부' : r.winner === t ? '승리!' : '패배';
  return html`<${Night} />${at(0, 0, 800, 1280, '', 'background:#0a1150b0')}
    ${at(60, 270, 680, 110, title, `font-size:104px;color:${r.winner === t ? '#ffd34d' : '#c9d3ee'}`, 'o ctr')}
    ${at(80, 460, 640, 330, ['blue', 'red'].map((c) => html`<div class="ctr"><span class="o" style="font-size:32px">${TN[c]}</span>
      <span style="display:flex;margin:18px 0">${[0, 1, 2].map((j) => sv('-42 -32 84 64', 78, j < r.crowns[c] ? crown('#ffd34d', '#f2a51d') : crown('#3a4670', '#2a3458')))}</span>
      <span style="font-size:21px">부순 타워 ${Math.min(3, r.crowns[c])}개</span></div>`), 'background:#1c2c66;border:6px solid #10131f;border-radius:30px;display:grid;grid-template-columns:1fr 1fr')}
    ${at(80, 806, 640, 40, `${r.stopped ? '관리자가 경기를 끝냈습니다. ' : ''}${HOW[r.how]}`, 'font-size:22px;color:#b9ccff', 'ctr')}
    ${S.my.confirmed
      ? at(160, 880, 480, 90, '상대의 확인을 기다리는 중', 'font-size:28px', 'o ctr')
      : html`<a class="ab btn y o tap" onClick=${() => cmd('confirm')} style="left:260px;top:870px;width:280px;height:110px;font-size:42px">확인</a>`}`;
}

// TV(가로 1280×720부터): 전장이 가운데 위아래로 꽉 차고, 양옆에 팀별 왕관과 HP 숫자가 있다. 블루가 아래쪽이다.
// 화면이 16:9보다 넓으면 양옆 칸이 늘어난다(app.js 의 fit). 화면을 누르면 전체 화면이 된다.
import { html, sv, useState, useEffect, Card, TN, mmss } from '../ui.js';
import { S } from '../net.js';
import { crown, towerArt, rubbleArt } from '../art.js';
import { Field, hpList } from './battle.js';

const COLOR = { blue: '#8dc0ff', red: '#ff9aa0' }, FILL = { blue: '#2f82ee', red: '#e03c45' };
// 왕관: 딴 것은 팀 색, 아직 못 딴 것은 어두운 빈 자리
const CROWN = { blue: ['#5aa9ff', '#2f6fe0'], red: ['#ff6a70', '#c0202c'] }, EMPTY = ['#26325e', '#1b2447'];
const PHASE = { lobby: '대기 중', loading: '경기장 준비 중', draft: '드래프트 진행 중', ready: '곧 시작합니다' };

// 한 팀의 칸: 이름, 왕관 3개(상대 타워를 부술 때마다 하나씩, 왕 타워면 3개), 캐릭터와 타워 HP
function Side({ team }) {
  const won = Math.min(3, S.crowns[team]);
  return html`<div class="tvp">
    <div class="o tvn" style=${`color:${COLOR[team]}`}>${TN[team]}</div>
    <div class="tvc" role="img" aria-label=${`${TN[team]} 왕관 ${won}개`}>${[0, 1, 2].map((i) => html`<span key=${i} class=${i < won ? 'got' : ''}>${sv('-42 -32 84 64', 80, crown(...(i < won ? CROWN[team] : EMPTY)))}</span>`)}</div>
    ${hpList(team).map((x) => html`<div key=${x.key} class=${`tvr ${x.hp > 0 ? '' : 'out'}`}>
      <span>${x.card ? html`<${Card} id=${x.card} cls="sm" cost=${false} />` : sv('-60 -70 120 130', 38, x.hp > 0 ? towerArt(team, x.king) : rubbleArt)}</span>
      <div><div class="nm"><span>${x.name}</span><b class="o">${x.hp > 0 ? x.hp : '파괴'}</b></div>
        <div class="tvb"><span><i class="fill" style=${`transform:scaleX(${x.hp / x.max});background:${FILL[team]}`}></i></span></div></div></div>`)}
  </div>`;
}

const isFull = () => !!document.fullscreenElement || innerHeight >= screen.height - 1 || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;

export function Tv() {
  const [full, setFull] = useState(isFull());
  useEffect(() => {
    const on = () => setFull(isFull());
    document.addEventListener('fullscreenchange', on);
    addEventListener('resize', on);
    return () => (document.removeEventListener('fullscreenchange', on), removeEventListener('resize', on));
  }, []);
  const toggle = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {});
  const r = S.result;
  const cover = S.phase === 'result' && r ? [r.winner === 'draw' ? '무승부' : `${TN[r.winner]} 승리!`, r.winner === 'draw' ? '#fff' : COLOR[r.winner]] : S.paused ? ['일시정지', '#ffd34d'] : PHASE[S.phase] ? [PHASE[S.phase], '#fff'] : null;
  const hurry = S.phase === 'battle' && S.time <= 30;
  return html`<div class="bg"></div>
    <div class=${`tv ${full ? 'full' : ''}`} onClick=${toggle}>
      <${Side} team="blue" />
      <div class="tvf"><${Field} bottom="blue" numbers=${true} />
        <div class="tvt ctr"><span style="font-size:14px">남은 시간</span><span class="o" style=${`font-size:30px;line-height:1.1;color:${hurry ? '#ff8a90' : '#fff'}`}>${mmss(S.time)}</span></div>
        ${cover && html`<div class="ab ctr" style="left:0;right:0;top:295px;height:130px;background:#060a1cd9"><span class="o" style=${`font-size:58px;color:${cover[1]}`}>${cover[0]}</span>${S.paused && html`<span style="font-size:19px">${S.pauseReason}</span>`}</div>`}
      </div>
      <${Side} team="red" />
      ${!full && document.fullscreenEnabled && html`<div class="tvh">화면을 누르면 전체 화면이 됩니다</div>`}
    </div>`;
}

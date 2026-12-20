// TV(1280×720): 전장, 남은 시간, 부순 타워 수, HP 숫자. 블루가 아래쪽이다.
import { html, at, TN, mmss } from '../ui.js';
import { S } from '../net.js';
import { Field, hpList } from './battle.js';

const COLOR = { blue: '#8dc0ff', red: '#ff9aa0' }, FILL = { blue: '#2f82ee', red: '#e03c45' };
const PHASE = { lobby: '대기 중', loading: '경기장 준비 중', draft: '드래프트 진행 중', ready: '곧 시작합니다' };

export function Tv() {
  const r = S.result;
  const cover = S.phase === 'result' && r ? [r.winner === 'draw' ? '무승부' : `${TN[r.winner]} 승리!`, r.winner === 'draw' ? '#fff' : COLOR[r.winner]] : S.paused ? ['일시정지', '#ffd34d'] : PHASE[S.phase] ? [PHASE[S.phase], '#fff'] : null;
  return html`<div class="bg"></div>
    ${at(364, 64, 552, 656, html`<${Field} bottom="blue" numbers=${true} />`)}
    ${at(364, 0, 552, 64, html`<span style=${`color:${COLOR.blue}`}>블루 ${S.crowns.blue}</span><span style="font-size:40px">${mmss(S.time)}</span><span style=${`color:${COLOR.red}`}>레드 ${S.crowns.red}</span>`, 'display:flex;justify-content:space-between;align-items:center;font-size:30px;padding:0 14px', 'o')}
    ${['blue', 'red'].map((team, i) => at(i ? 932 : 16, 70, 332, 636, html`<div class="o" style=${`font-size:36px;color:${COLOR[team]}`}>${TN[team]}</div>
      ${hpList(team).map((x) => html`<div key=${x.key} style="margin-top:12px"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${x.name}</span><b class="o" style="font-size:24px">${x.hp}</b></div>
        <div style="height:20px;background:#0b1024;border-radius:6px;padding:3px"><i style=${`display:block;height:100%;width:${(x.hp / x.max) * 100}%;background:${FILL[team]};border-radius:4px`}></i></div></div>`)}`, 'background:#0b102499;border-radius:20px;padding:16px 18px;font-size:20px;overflow:hidden'))}
    ${cover && at(364, 300, 552, 130, html`<span class="o" style=${`font-size:58px;color:${cover[1]}`}>${cover[0]}</span>${S.paused && html`<span style="font-size:19px">${S.pauseReason}</span>`}`, 'background:#060a1cd9', 'ctr')}`;
}

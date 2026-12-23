// 손목 장치 관리: 연결, 배터리, 신호, 지금 맡은 캐릭터, 서버가 보낸 화면과 장치에 떠 있는 화면 비교, 찾기, 옮기기.
// 캐릭터는 나올 때마다 쉬고 있는 장치가 자동으로 맡는다(가장 오래 쉰 장치부터).
import { html, useState, TN } from '../ui.js';
import { S, cmd, toast } from '../net.js';
import { Head } from './admin.js';
import { TC } from '../art.js';

const STATUS = { ok: ['연결됨', '#2f9a43'], lost: ['끊김', '#e03c45'], diff: ['화면 다름', '#e08a00'], low: ['배터리 부족', '#e08a00'], dup: ['ID 겹침', '#e03c45'] };
const STATE = { idle: '쉬는 중', moving: '이동 중', fight: '전투 중', dead: '사망, 복귀 중' };
const VIBE = ['', '배치', '피격', '위험', '사망', '정지', '찾기', '다시 그리기'];
const tileName = (n) => (n ? 'ABCD'[(n - 1) % 4] + (Math.floor((n - 1) / 4) + 1) : '');
const cardName = (no) => S.cards.find((c) => c.no === no)?.unit ?? `카드 ${no}`;
// 장치 이름은 장치 화면과 똑같이 'ID: 003'처럼 적는다
const idText = (dev) => `ID: ${String(dev).padStart(3, '0')}`;

// 장치 화면에 뜨는 내용: [윗줄, 큰 글씨, 반전 여부, HP 막대 %]. 펌웨어의 screen.h 와 같은 글자다
function lines(dev, v) {
  if (!v || v.screen === 0) return ['', '꺼짐', false, null];
  if (v.screen === 1) return [idText(dev), '대기 중', false, null];
  if (v.screen === 2) return [cardName(v.card), `${tileName(v.tile)}로 이동`, true, null];
  if (v.screen === 5) return ['대기석으로', '사망', true, null];
  if (v.screen === 6) return ['기다리세요', '일시정지', false, null];
  if (v.screen === 7) return ['ID 설정', '번호 고르는 중', false, null]; // 장치에서 버튼으로 ID를 정하는 중
  if (v.screen === 8) return [idText(dev), '미등록', false, null]; // 서버 명단에 없는 ID
  return [cardName(v.card) + (v.screen === 4 ? ' 위험' : ''), String(v.hp), false, v.pct ?? null];
}
const Oled = ({ dev, v, w, dim }) => {
  const [a, b, inv, pct] = lines(dev, v);
  return html`<span style=${`display:flex;flex-direction:column;justify-content:space-between;aspect-ratio:2;width:${w}px;padding:4% 6%;border-radius:5px;background:${inv ? '#aee9ff' : '#000'};color:${inv ? '#000' : '#aee9ff'};${dim ? 'opacity:.35;' : ''}overflow:hidden`}>
    <span style="font-size:.72em;line-height:1.25;white-space:nowrap">${a}</span><b style="line-height:1.15;white-space:nowrap">${b}</b>
    <i style=${`display:block;height:10%;${pct !== null ? 'border:1px solid' : ''}`}>${pct !== null && html`<i style=${`display:block;height:100%;width:${pct}%;background:currentColor`}></i>`}</i></span>`;
};
const Bars = ({ n }) => html`<svg viewBox="0 0 26 20" width="26" aria-label=${`신호 ${n}/4`}>${[0, 1, 2, 3].map((i) => html`<rect x=${i * 7} y=${14 - i * 4.5} width="5" height=${6 + i * 4.5} fill=${i < n ? '#16203c' : '#c3cbdc'} />`)}</svg>`;
const Batt = ({ v }) => html`<svg viewBox="0 0 34 18" width="34" aria-hidden="true"><rect x="1" y="1" width="28" height="16" rx="3" fill="none" stroke="#16203c" stroke-width="2" /><rect x="30" y="6" width="4" height="6" fill="#16203c" /><rect x="4" y="4" width=${(22 * (v ?? 0)) / 100} height="10" fill=${v < 20 ? '#e03c45' : '#37a84b'} /></svg>`;
const Tag = ({ text, color }) => html`<span class="tag" style=${`background:${color}`}>${text}</span>`;
const ago = (sec) => (sec === null ? '신호 없음' : sec < 1 ? '방금 신호' : `${sec}초 전 신호`);
// 장치가 알려준 화면에는 HP 막대 값이 없어서, 같은 카드면 서버가 보낸 값을 쓴다
const shownOf = (d) => d.shown && { ...d.shown, pct: d.shown.card === d.sent.card ? d.sent.pct : null };

export function Devices() {
  const [pick, setPick] = useState(1); // 고른 장치 ID. 상태가 계속 와도 그대로 남는다
  const v = S.devs;
  if (!v) return html`<div class="adm"><${Head} title="손목 장치 관리" /></div>`;
  const d = v.list.find((x) => x.dev === pick) ?? v.list[0], [word, color] = STATUS[d.status], lost = d.status === 'lost';
  const count = (st) => v.list.filter((x) => x.status === st).length, alive = v.list.length - count('lost');
  const busy = v.list.filter((x) => x.name).length, fake = v.relay.mode === 'fake';
  const move = async () => {
    const ack = await cmd('dev.move', { dev: d.dev });
    if (ack.ok) toast(`${d.name}을(를) ${idText(ack.data.dev)} 장치로 옮겼습니다`);
  };
  const who = (x) => (x.name ? html`<b style=${`color:${TC[x.team]}`}>${TN[x.team]} ${x.name}</b> ${STATE[x.st]}` : STATE[x.st]);
  const top = [['중계 ESP32', fake ? '가짜 장치' : v.relay.connected ? 'USB 연결됨' : '연결 안 됨', fake ? '#c77700' : v.relay.connected ? '#2f9a43' : '#e03c45'], ['연결된 장치', `${alive} / ${v.list.length}`, alive < v.list.length ? '#e03c45' : '#2f9a43'], ['캐릭터 맡는 중', `${busy}대`, '#16203c'], ['화면 다름', `${count('diff')}대`, '#c77700'], ['배터리 부족', `${count('low')}대`, '#c77700']];
  return html`<div class="adm" style="font-size:17px"><${Head} title="손목 장치 관리" />
    <div style="display:grid;grid-template-columns:1.4fr repeat(4,1fr);background:#fff;border-bottom:3px solid #cdd6e8;padding:8px 22px;gap:12px">
      ${top.map(([a, b, c]) => html`<span><span style="color:#5a6684;font-size:15px;white-space:nowrap">${a}</span><b style=${`display:block;font-size:22px;color:${c};line-height:1.2;white-space:nowrap`}>${b}</b></span>`)}</div>
    <div style="background:#eef2fb;padding:5px 22px;font-size:15px;color:#5a6684">캐릭터는 나올 때 쉬고 있는 장치가 자동으로 맡습니다 (가장 오래 쉰 장치부터).${fake ? html` <b style="color:#c77700">지금은 서버 안의 가짜 장치 ${v.list.length}대를 쓰는 중입니다.</b>` : ''}</div>
    <div class="scroll" style="display:grid;grid-template-columns:repeat(4,1fr);align-content:start;gap:8px;padding:9px 12px">
      ${v.list.map((x) => {
        const [w, c] = STATUS[x.status];
        return html`<a key=${x.dev} aria-current=${x.dev === d.dev} onClick=${() => setPick(x.dev)} style=${`background:#fff;border-radius:12px;padding:6px 9px;min-width:0;box-shadow:0 0 0 ${x.dev === d.dev ? '4px #2f6fe0' : '2px #cdd6e8'}`}>
          <span style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;white-space:nowrap"><b style="font-size:17px">${idText(x.dev)}</b><${Tag} text=${w} color=${c} /></span>
          <span style="display:grid;grid-template-columns:118px 1fr;gap:7px;font-size:18px"><${Oled} dev=${x.dev} v=${shownOf(x) ?? x.sent} w=${118} dim=${x.status === 'lost'} />
            <span style="font-size:14px;display:flex;flex-direction:column;justify-content:space-between"><span><${Batt} v=${x.battery} /><br />${x.battery ?? '-'}%</span><${Bars} n=${x.status === 'lost' ? 0 : x.bars} /></span></span>
          <span style="display:block;font-size:14px;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${who(x)}</span>
          <span style=${`font-size:13px;color:${x.status === 'lost' ? '#c0202c' : '#5a6684'}`}>${ago(x.ago)}</span></a>`;
      })}</div>
    <div style="background:#fff;border-top:3px solid #cdd6e8;padding:12px 22px">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;white-space:nowrap"><b style="font-size:23px;overflow:hidden;text-overflow:ellipsis">${idText(d.dev)} ${d.name ? `${TN[d.team]} ${d.name}` : '맡은 캐릭터 없음'}</b><${Tag} text=${word} color=${color} />
        ${d.fake && html`<${Tag} text="가짜 장치" color="#7d89a8" />`}${d.vibe > 0 && html`<${Tag} text=${`진동: ${VIBE[d.vibe]}`} color="#b01ca6" />`}</div>
      <div style="display:grid;grid-template-columns:200px 200px 1fr;gap:16px;font-size:27px">
        <span><span style="font-size:15px;color:#5a6684;display:block;margin-bottom:4px">서버가 보낸 화면</span><${Oled} dev=${d.dev} v=${d.sent} w=${200} /></span>
        <span><span style=${`font-size:15px;color:${lost || d.status === 'diff' ? '#c0202c' : '#5a6684'};display:block;margin-bottom:4px`}>${lost ? '마지막으로 확인된 화면' : '장치에 떠 있는 화면'}</span><${Oled} dev=${d.dev} v=${shownOf(d)} w=${200} dim=${lost} /></span>
        <span style="font-size:16px;line-height:1.6;padding-top:16px">상태: ${STATE[d.st]}<br />배터리: ${d.battery ?? '-'}%<br />신호: ${lost ? '없음' : `${d.bars} / 4`}${d.chip ? ` · ${d.chip}` : ''}<br />${ago(d.ago)}</span></div>
      <div class="bs" style="margin-top:10px"><a class="b p" onClick=${() => cmd('dev.find', { dev: d.dev })}>진동으로 찾기</a><a class="b" onClick=${() => cmd('dev.resend', { dev: d.dev })}>화면 다시 보내기</a>
        <a class=${`b ${d.st === 'moving' || d.st === 'dead' ? '' : 'dis'}`} onClick=${() => cmd('dev.arrive', { dev: d.dev })}>${d.st === 'dead' ? '대신 복귀 처리' : '대신 도착 처리'}</a>
        <a class=${`b ${d.st === 'moving' || d.st === 'fight' ? '' : 'dis'}`} onClick=${move}>다른 장치로 옮기기</a></div>
      ${d.fake && html`<div class="bs" style="margin-top:8px;font-size:15px"><span style="color:#5a6684">가짜 장치 조작</span><a class="b" onClick=${() => cmd('dev.fake', { dev: d.dev, action: 'press' })}>버튼 누르기</a>
        <a class=${`b ${d.off ? 'on' : ''}`} onClick=${() => cmd('dev.fake', { dev: d.dev, action: 'power' })}>${d.off ? '전원 켜기' : '전원 끄기'}</a>
        <a class=${`b ${d.frozen ? 'on' : ''}`} onClick=${() => cmd('dev.fake', { dev: d.dev, action: 'freeze' })}>${d.frozen ? '화면 멈춤 풀기' : '화면 멈추기'}</a></div>`}
    </div></div>`;
}

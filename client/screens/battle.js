// 전투 화면(/blue/battle, /red/battle)과 전장. 전장(Field)은 TV도 함께 쓴다.
import { html, at, raw, link, press, Component, useState, useEffect, useRef, Card, cardOf, TN, mmss } from '../ui.js';
import { S, cmd } from '../net.js';
import { F, TC, cardArt, fieldArt, towerArt, rubbleArt, tileAt, tilePos, towerPos } from '../art.js';

const TEAMS = ['blue', 'red'];
const DARK = { blue: '#123a86', red: '#7c1520' }, LIGHT = { blue: '#6aa8ff', red: '#ff8a90' };
const towerCache = {};
const tower = (team, king) => (towerCache[team + king] ??= towerArt(team, king));
// 그 팀이 보는 방향으로: 왼쪽, 왕, 오른쪽
export const towerOrder = (team) => (team === 'blue' ? ['a', 'king', 'd'] : ['d', 'king', 'a']);
export const TOWER_NAME = ['왼쪽 타워', '왕 타워', '오른쪽 타워'];

// 움직이지 않는 배경. 처음 한 번만 그리고, 상태가 와도 다시 그리지 않는다.
class Backdrop extends Component {
  shouldComponentUpdate(next) {
    return next.bottom !== this.props.bottom;
  }
  render({ bottom }) {
    return html`<svg class="ab" style="inset:0" viewBox="0 0 800 952" width="100%" height="100%" ...${raw(fieldArt(bottom))} />`;
  }
}

const text = (y, label, size = 18) => html`<text y=${y} text-anchor="middle" font-size=${size} font-weight="900" fill="#fff" stroke="#10131f" stroke-width="5" paint-order="stroke">${label}</text>`;
// HP 막대. num 을 주면 막대를 키우고 그 안에 숫자를 적는다(TV). up = 위쪽으로 키운다.
const bar = (y, w, ratio, color, num, up, big = true) => {
  const h = num == null ? 13 : big ? 22 : 17, top = up ? y + 13 - h : y;
  return html`<rect x=${-w / 2} y=${top} width=${w} height=${h} rx="4" fill="#10131f" /><rect x=${-w / 2 + 2} y=${top + 2} width=${Math.max(0, (w - 4) * ratio)} height=${h - 4} rx="3" fill=${color} />${num != null && text(top + (big ? 17 : 13.5), num, big ? 17 : 14)}`;
};

// bottom = 아래에 오는 팀. pick = 고른 카드(놓을 수 있는 칸을 밝힌다). numbers = HP 숫자 표시.
// 전장에 보이는 값(타워, 캐릭터, 건물, 마법, 카드)이 바뀔 때만 다시 그린다. 시간과 엘릭서만 바뀐 상태는 건너뛴다.
const fieldState = () => [S.towers, S.units, S.buildings, S.spells, S.cards];
export class Field extends Component {
  shouldComponentUpdate(n) {
    const p = this.props;
    return n.bottom !== p.bottom || n.pick !== p.pick || n.numbers !== p.numbers || fieldState().some((v, i) => v !== this.seen[i]);
  }
  render({ bottom, pick = null, numbers = false }) {
  this.seen = fieldState();
  const flip = bottom === 'red';
  const towers = TEAMS.flatMap((team) => ['a', 'king', 'd'].map((key) => {
    const t = S.towers[team][key], p = towerPos(team, key, bottom), king = key === 'king', w = king ? 96 : 80;
    const y = p.own ? (king ? 62 : 50) : king ? -72 : -62;
    return html`<g key=${team + key} transform=${`translate(${p.x} ${p.y})`}><g ...${raw(t.hp > 0 ? tower(team, king) : rubbleArt)} />${t.hp > 0 && bar(y, w, t.hp / t.max, TC[team], numbers ? t.hp : null, !p.own)}</g>`;
  }));
  // 캐릭터와 건물은 칸 하나(135×90) 안에 들어가게 그린다. 같은 칸에 여럿이면 줄이고 엇갈려 놓는다.
  const things = [...S.buildings, ...S.units];
  const tokens = things.map((u) => {
    const same = things.filter((x) => x.tile === u.tile), i = same.indexOf(u), n = same.length, p = tilePos(u.tile, flip);
    return { u, k: n === 1 ? 1 : n === 2 ? 0.88 : 0.74, x: p.x + (i - (n - 1) / 2) * (n === 2 ? 62 : 44), y: p.y + (n > 1 ? (i % 2 ? 9 : -9) : 0) };
  }).sort((a, b) => a.y - b.y);
  const tiles = [];
  if (pick) for (let c = 0; c < 4; c++) for (let r = 0; r < 7; r++) {
    const tile = tileAt(c, r, flip);
    if (tile && (pick.kind === 'spell' || pick.anywhere || r > 3)) tiles.push(html`<rect key=${tile} class="tile" aria-label=${tile} x=${F.GX + c * F.TW + 4} y=${F.GY + r * F.TH + 4} width=${F.TW - 8} height=${F.TH - 8} rx="10" onClick=${() => this.props.onTile(tile)} />`);
  }
  return html`<${Backdrop} bottom=${bottom} />
    <svg class="ab" style="inset:0" viewBox="0 0 800 952" width="100%" height="100%">
      <defs><clipPath id="ph"><rect x="-22" y="-33" width="44" height="58" rx="8" /></clipPath></defs>
      ${towers}
      ${S.spells.map((sp) => {
        const p = tilePos(sp.tile, flip);
        return html`<g key=${`s${sp.sid}`} class="fx pulse" transform=${`translate(${p.x} ${p.y})`}><circle r="36" fill=${TC[sp.team]} fill-opacity=".35" stroke="#fff" stroke-width="4" stroke-dasharray="6 6" /><g transform="translate(0 6) scale(.42)" ...${raw(cardArt(cardOf(sp.card).name))} /></g>`;
      })}
      ${tokens.map(({ u, k, x, y }) => {
        const c = cardOf(u.card), color = TC[u.team], moving = u.st === 'moving';
        return html`<g key=${u.ref} class="fx" transform=${`translate(${x} ${y}) scale(${k})`} opacity=${moving ? 0.6 : 1}>
          <ellipse cy="23" rx="36" ry="11" fill=${color} stroke="#fff" stroke-width="3" stroke-dasharray=${moving ? '7 6' : null} />
          ${c.photo
            ? html`<image href=${c.photo} x="-22" y="-33" width="44" height="58" preserveAspectRatio="xMidYMid slice" clip-path="url(#ph)" /><rect x="-22" y="-33" width="44" height="58" rx="8" fill="none" stroke=${color} stroke-width="4" />`
            : html`<g transform="translate(0 6) scale(.47)" ...${raw(cardArt(c.name))} />`}
          ${moving ? text(-35, `이동 ${u.left}초`, 14) : bar(-46, 68, u.hp / u.max, color, numbers ? u.hp : null, true, false)}
          ${text(42, c.unit, 15)}
        </g>`;
      })}
      ${tiles}
    </svg>`;
  }
}

// HP 목록에 쓸 줄: 그 팀의 캐릭터, 건물, 타워
export const hpList = (team) => [
  ...[...S.units, ...S.buildings].filter((u) => u.team === team).map((u) => ({ key: u.ref, card: u.card, name: cardOf(u.card).unit + (u.st === 'moving' ? ' (이동 중)' : ''), hp: u.hp, max: u.max })),
  ...towerOrder(team).map((k, i) => ({ key: k, king: k === 'king', name: TOWER_NAME[i], ...S.towers[team][k] })),
];

// HP 목록 창: 플레이어에게는 숫자 없이 막대만 보여준다
function Status({ t }) {
  const rows = (team) => hpList(team).map((r) => html`<div key=${r.key} style="display:grid;grid-template-columns:190px 1fr;gap:10px;align-items:center;margin-top:9px"><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${r.name}</span>
    <span style="height:22px;background:#0b1024;border-radius:6px;padding:3px"><i style=${`display:block;height:100%;width:${(r.hp / r.max) * 100}%;background:${TC[team]};border-radius:4px`}></i></span></div>`);
  return html`<a class="pop" aria-label="닫기" ...${link(`/${t}/battle`)}></a>
    ${at(80, 120, 640, 800, html`<div class="o" style="font-size:32px;text-align:center">캐릭터 상태</div>
      <div class="o" style="color:#8dc0ff;margin-top:8px;font-size:24px">블루</div>${rows('blue')}
      <div class="o" style="color:#ff9aa0;margin-top:20px;font-size:24px">레드</div>${rows('red')}`, 'background:#1c2c66;border:5px solid #10131f;border-radius:24px;padding:20px 32px;pointer-events:none;overflow:hidden')}`;
}

export function Battle({ team: t, name }) {
  const [sel, setSel] = useState(null); // 고른 카드. 서버 상태가 계속 와도 그대로 남는다
  // 잠깐(2.6초) 띄울 알림. id = 어느 카드 이야기인지, text = 서버가 카드 내기를 거절한 이유(잠긴 카드를 눌렀을 때는 없다)
  const [warn, setWarn] = useState(null);
  const sawLock = useRef(false); // 이 알림이 뜬 뒤로 그 카드가 잠겨 있는 것을 본 적이 있는가
  const my = S.my;
  const notify = (w) => {
    sawLock.current = false;
    setWarn(w);
  };
  useEffect(() => {
    if (!warn) return;
    const timer = setTimeout(() => setWarn(null), 2600);
    return () => clearTimeout(timer);
  }, [warn]);
  // 카드가 잠긴 이유는 눌렀을 때의 글자를 붙들어 두지 않고 지금 상태에서 읽는다.
  // 그래서 누른 뒤 엘릭서가 차서 낼 수 있게 되면 "엘릭서가 부족합니다"가 바로 사라진다. 낸 뒤까지 남아 있지 않는다.
  const lock = warn && my.hand.find((h) => h.id === warn.id)?.lock;
  if (lock) sawLock.current = true;
  const note = warn && (lock ? `${cardOf(warn.id).name}: ${lock}` : sawLock.current ? null : warn.text);
  const picked = sel && my.hand.some((h) => h.id === sel && !h.lock) ? cardOf(sel) : null;
  const tap = (h) => (h.lock ? notify({ id: h.id }) : (setWarn(null), setSel(sel === h.id ? null : h.id)));
  const place = async (tile) => {
    const id = picked.id;
    setSel(null);
    setWarn(null);
    const ack = await cmd('play', { card: id, tile }, { quiet: true });
    if (!ack.ok) notify({ id, text: ack.reason }); // 거절된 이유를 알린다. 그 카드가 잠겨서라면 잠겨 있는 동안만 보인다
  };
  const vars = `--c:${TC[t]};--d:${DARK[t]};--l:${LIGHT[t]}`;
  return html`${at(0, 0, 800, 952, html`<${Field} bottom=${t} pick=${picked} onTile=${place} />`)}
    ${at(690, 12, 104, 78, html`<span style="font-size:15px">남은 시간</span><span class="o" style="font-size:31px;line-height:1.1">${mmss(S.time)}</span>`, 'background:#0b1024e6;border:2px solid #ffffff40;border-radius:12px', 'ctr')}
    <a class="ab ctr tap" ...${link(`/${t}/${name === 'status' ? 'battle' : 'status'}`)} style="left:690px;top:98px;width:104px;height:56px;background:#0b1024e6;border:2px solid #ffffff40;border-radius:12px;font-size:18px">HP 목록</a>
    ${picked && at(256, 453, 288, 46, `${picked.name}: 놓을 칸을 누르세요`, 'background:#10131fe6;border:2px solid #ff8bf5;border-radius:12px;font-size:18px;pointer-events:none', 'ctr')}
    ${S.phase === 'ready' && html`<div class="note" style="top:440px"><div class="o" style="font-size:30px;color:#ffd34d">곧 시작합니다</div>관리자가 배치를 허용하면 카드를 낼 수 있습니다</div>`}
    ${S.phase === 'battle' && !my.deploy && !S.paused && html`<div class="note" style="top:446px">배치가 잠시 잠겼습니다</div>`}
    ${at(0, 952, 800, 328, '', 'background:linear-gradient(#3d7a2e,#234a1e);border-top:6px solid #10131f')}
    <div class="board next" style=${`left:12px;top:972px;width:118px;height:200px;${vars}`}><div class="o" style="text-align:center;font-size:21px;margin:10px 0 12px">다음</div>
      <div style="width:80px;margin:0 auto">${my.next && html`<${Card} id=${my.next} cls="sm" />`}</div></div>
    <div class="board" style=${`left:140px;top:972px;width:648px;height:292px;${vars}`}></div>
    ${at(156, 988, 616, 190, my.hand.map((h, i) => html`<a key=${i} class="tap" aria-label=${cardOf(h.id).name} ...${press(() => tap(h))}><${Card} id=${h.id} cls=${h.lock ? 'off' : h.id === sel ? 'sel' : ''} /></a>`), '', 'hand')}
    ${at(176, 1214, 596, 38, Array.from({ length: my.max }, (_, i) => html`<i style="background:#0b1024;border-radius:3px;overflow:hidden"><i class="fill" style=${`transform:scaleX(${Math.max(0, Math.min(1, my.elixir - i))});background:linear-gradient(#ff9df7 45%,#d42bc8 45%)`}></i></i>`), 'background:#10131f;border-radius:10px;padding:5px;display:grid;grid-template-columns:repeat(10,1fr);gap:4px')}
    ${at(118, 1190, 66, 74, Math.floor(my.elixir), 'background:radial-gradient(circle at 35% 30%,#ff8bf5,#c01fc9 60%,#8f0f9c);border:4px solid #10131f;border-radius:50% 50% 50% 50%/62% 62% 38% 38%;font-size:36px', 'o ctr')}
    ${S.paused && html`<div class="pop ctr"><div class="o" style="font-size:80px;color:#ffd34d">일시정지</div><div style="font-size:24px;margin-top:10px;padding:0 60px">${S.pauseReason}</div></div>`}
    ${name === 'status' && html`<${Status} t=${t} />`}
    ${note && html`<div class="toast" role="status">${note}</div>`}`;
}

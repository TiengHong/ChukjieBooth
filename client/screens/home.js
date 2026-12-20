// 첫 화면: 이 기기가 맡을 역할을 고른다.
import { html, at, raw, link, Night } from '../ui.js';
import { cardArt } from '../art.js';

const CHOICES = [
  ['/blue', '블루팀', 'blu', 60, 290, 330, 300, '기사'],
  ['/red', '레드팀', 'red', 410, 290, 330, 300, '페카'],
  ['/admin/blue', '블루 담당 관리자', 'gry', 60, 620, 330, 140],
  ['/admin/red', '레드 담당 관리자', 'gry', 410, 620, 330, 140],
  ['/admin/cards', '카드 관리', 'y', 60, 790, 330, 140],
  ['/tv', 'TV 화면', 'gre', 410, 790, 330, 140],
  ['/devices', '손목 장치 관리', 'gry', 60, 960, 680, 100],
];

export function Home() {
  return html`<${Night} />${at(0, 0, 800, 1280, '', 'background:#0a115099')}
    ${at(110, 20, 580, 257, html`<img src="/clas10RoyaleLogo.png" alt="CLAS10 ROYALE" width="580" draggable=${false} />`)}
    ${CHOICES.map(([url, name, color, x, y, w, h, art]) => html`<a class=${`ab btn ${color} o tap`} ...${link(url)} style=${`left:${x}px;top:${y}px;width:${w}px;height:${h}px;flex-direction:column;font-size:28px`}>
      ${art && html`<svg viewBox="-60 -85 120 135" width="170" ...${raw(cardArt(art))} />`}${name}<span style="font-size:17px">${url}</span>
    </a>`)}`;
}

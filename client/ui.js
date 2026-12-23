// 화면들이 함께 쓰는 것: Preact + htm, 주소 이동, 카드 그리기.
import { h, render, Component, options } from './vendor/preact.module.js';
import { useState, useEffect, useRef, useMemo, useReducer } from './vendor/hooks.module.js';
import htm from './vendor/htm.module.js';
import { S, subscribe } from './net.js';
import { cardArt, CARD_BG, FRAME, BAND, night } from './art.js';

export const html = htm.bind(h);

// 다시 그리기를 화면 주사에 맞춘다. 상태가 한꺼번에 여러 개 와도 한 번만 그린다.
// 가려진 탭에서는 requestAnimationFrame 이 멈추므로 60ms 뒤에는 그냥 그린다.
options.debounceRendering = (run) => {
  let done = false;
  const once = () => done || ((done = true), run());
  requestAnimationFrame(once);
  setTimeout(once, 60);
};

// 누르는 순간 반응하는 버튼(PIN 숫자, 손패). 손을 뗄 때 따라오는 click 은 버려서, 그 사이 바뀐 화면의 다른 버튼이 눌리지 않게 한다.
const eatClick = (e) => (e.stopPropagation(), e.preventDefault());
let eatTimer = 0;
export const press = (fn) => ({
  onPointerDown: (e) => {
    if (e.button) return;
    clearTimeout(eatTimer);
    addEventListener('click', eatClick, { capture: true, once: true });
    eatTimer = setTimeout(() => removeEventListener('click', eatClick, true), 700);
    fn(e);
  },
});
export { render, Component, useState, useEffect, useRef, useMemo };

export const TN = { blue: '블루팀', red: '레드팀' };
export const OP = { blue: 'red', red: 'blue' };
export const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// 주소 이동. 페이지를 새로 받지 않고 화면만 바꾼다.
export function go(url, replace) {
  if (url === location.pathname) return;
  history[replace ? 'replaceState' : 'pushState'](0, '', url);
  dispatchEvent(new Event('route'));
}
export const link = (url) => ({ href: url, onClick: (e) => (e.preventDefault(), go(url)) });

// 서버 상태가 바뀔 때마다 다시 그린다
export function useStore() {
  const [, bump] = useReducer((n) => n + 1, 0);
  useEffect(() => subscribe(bump), []);
}

// 정해진 자리에 놓는 상자
export const at = (x, y, w, h, kids, style = '', cls = '') => html`<div class=${`ab ${cls}`} style=${`left:${x}px;top:${y}px;width:${w}px;height:${h}px;${style}`}>${kids}</div>`;
export const raw = (art) => ({ dangerouslySetInnerHTML: { __html: art } });
export const sv = (box, w, art, extra = {}) => html`<svg viewBox=${box} width=${w} ...${extra} ...${raw(art)} />`;
export const Night = () => html`<div class="ab" style="inset:0" ...${raw(night)} />`;

export const cardOf = (id) => S.cards.find((c) => c.id === id);

// 카드 한 장. 사진이 있으면 사진, 없으면 기본 그림. photo 를 주면 저장된 사진 대신 그것을 보여준다(null = 기본 그림).
// 0.1초마다 상태가 와도 카드 목록과 받은 값이 그대로면 다시 그리지 않는다.
const artCache = {};
export class Card extends Component {
  shouldComponentUpdate(n) {
    const p = this.props;
    return S.cards !== this.cards || n.id !== p.id || n.cls !== p.cls || n.style !== p.style || n.cost !== p.cost || n.photo !== p.photo;
  }
  render({ id, cls = '', style = '', cost = true, photo }) {
    this.cards = S.cards;
    const c = cardOf(id), src = photo === undefined ? c.photo : photo;
    return html`<span class=${`k ${cls}`} style=${`--k:${FRAME[c.rarity]};${style}`} role="img" aria-label=${c.name}>
      ${src ? html`<img src=${src} alt="" draggable=${false} />` : html`<svg viewBox="-45 -80 90 120" preserveAspectRatio="xMidYMid slice" ...${raw((artCache[c.name] ??= CARD_BG + cardArt(c.name)))} />`}
      ${cost && c.elixir !== null && html`<em>${c.elixir}</em>`}
    </span>`;
  }
}
export const Unknown = () => html`<span class="k q">?</span>`;

// 이름 띠가 붙은 카드 (내 카드, 내 덱)
export function NamedCard({ id }) {
  const c = cardOf(id);
  const [glow, band, color] = BAND[c.rarity];
  return html`<span class="cd" style=${`--g:${glow};--n:${band}`}><${Card} id=${id} /><b class="o" style=${`color:${color}`}>${c.name}</b></span>`;
}

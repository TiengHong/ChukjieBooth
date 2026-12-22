// 카드 관리: 카드 사진(고르기, 위치·크기 맞추기, 기본 그림으로)과 스펙. 대기 중에만 바꿀 수 있다.
import { html, at, useState, useRef, Card, cardOf } from '../ui.js';
import { S, cmd } from '../net.js';
import { Head } from './admin.js';
import { base64 } from './arena-admin.js';

const OUT_W = 300, OUT_H = 400; // 저장하는 카드 사진 크기(3:4)
const BOX_W = 420, BOX_H = 560; // 맞추는 창에서 보이는 크기
const KIND = { unit: '캐릭터', spell: '주문', building: '건물', summon: '소환되는 캐릭터' };

const loadImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => resolve(img); // 맞추는 동안 계속 쓰므로 주소를 지우지 않는다
  img.onerror = () => (URL.revokeObjectURL(url), reject(new Error('이 파일은 열 수 없습니다')));
  img.src = url;
});

// 사진의 어느 부분을 카드에 넣을지: 가운데 점(cx, cy)과 확대(zoom, 1 = 꽉 채움)
const clampView = (img, v) => {
  const zoom = Math.max(1, Math.min(4, v.zoom)), s = Math.max(BOX_W / img.width, BOX_H / img.height) * zoom;
  const hw = BOX_W / 2 / s, hh = BOX_H / 2 / s;
  return { zoom, s, hw, hh, cx: Math.max(hw, Math.min(img.width - hw, v.cx)), cy: Math.max(hh, Math.min(img.height - hh, v.cy)) };
};
function cut(img, view) {
  const v = clampView(img, view), c = document.createElement('canvas');
  c.width = OUT_W;
  c.height = OUT_H;
  c.getContext('2d').drawImage(img, v.cx - v.hw, v.cy - v.hh, v.hw * 2, v.hh * 2, 0, 0, OUT_W, OUT_H);
  const webp = c.toDataURL('image/webp', 0.86);
  return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/jpeg', 0.86);
}

// 위치·크기 맞추기 창: 끌어서 옮기고, 버튼으로 키우거나 줄인다
function Crop({ img, start, onDone, onCancel }) {
  const [view, setView] = useState(start);
  const drag = useRef(null);
  const v = clampView(img, view);
  const down = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, k: e.currentTarget.getBoundingClientRect().width / BOX_W };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / d.k, dy = (e.clientY - d.y) / d.k;
    Object.assign(d, { x: e.clientX, y: e.clientY });
    setView((old) => {
      const o = clampView(img, old);
      return { zoom: o.zoom, cx: o.cx - dx / o.s, cy: o.cy - dy / o.s };
    });
  };
  const zoom = (d) => setView({ zoom: Math.round((v.zoom + d) * 10) / 10, cx: v.cx, cy: v.cy });
  return html`<div class="pop"></div>
    ${at(110, 150, 580, 900, html`<b style="font-size:28px">위치·크기 맞추기</b><div style="font-size:17px;color:#5a6684;margin:4px 0 14px">사진을 끌어서 옮기세요</div>
      <div onPointerDown=${down} onPointerMove=${move} onPointerUp=${() => (drag.current = null)} onPointerCancel=${() => (drag.current = null)}
        style=${`position:relative;width:${BOX_W}px;height:${BOX_H}px;margin:0 auto;overflow:hidden;border:4px solid #10131f;border-radius:16px;background:#c3cbdc;touch-action:none;cursor:grab`}>
        <img src=${img.src} alt="" draggable=${false} style=${`position:absolute;max-width:none;width:${img.width * v.s}px;height:${img.height * v.s}px;left:${BOX_W / 2 - v.cx * v.s}px;top:${BOX_H / 2 - v.cy * v.s}px;pointer-events:none`} /></div>
      <div class="bs" style="justify-content:center;margin-top:18px"><span>크기</span><a class="b" aria-label="작게" onClick=${() => zoom(-0.1)}>−</a><b style="width:84px;text-align:center;font-size:24px">${Math.round(v.zoom * 100)}%</b><a class="b" aria-label="크게" onClick=${() => zoom(0.1)}>+</a></div>
      <div class="bs" style="justify-content:center;margin-top:22px"><a class="b" onClick=${onCancel}>취소</a><a class="b p" style="padding:10px 34px" onClick=${() => onDone({ zoom: v.zoom, cx: v.cx, cy: v.cy })}>이대로 쓰기</a></div>`, 'background:#fff;color:#16203c;border-radius:22px;padding:24px;text-align:center;font-size:20px')}`;
}

export function CardsAdmin() {
  const [id, setId] = useState(S.cards[0].id);
  const [values, setValues] = useState({}); // 고친 스펙: { 항목: 입력한 글자 }
  const [photo, setPhoto] = useState(undefined); // undefined 그대로, null 기본 그림으로, 글자 = 새 사진(dataURL)
  const [src, setSrc] = useState(null); // 방금 고른 원본 사진: { img, view }
  const [crop, setCrop] = useState(false);
  const [msg, setMsg] = useState('');
  const [ask, setAsk] = useState(false); // 지우기 전에 한 번 더 묻는 중
  const c = cardOf(id) ?? S.cards[0], locked = S.phase !== 'lobby'; // 고른 카드가 지워졌으면 첫 카드
  const dirty = photo !== undefined || Object.keys(values).length > 0;
  const choose = (next) => {
    if (src) URL.revokeObjectURL(src.img.src);
    setId(next), setValues({}), setPhoto(undefined), setSrc(null), setMsg(''), setAsk(false);
  };
  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const img = await loadImage(file);
      if (src) URL.revokeObjectURL(src.img.src);
      setSrc({ img, view: { zoom: 1, cx: img.width / 2, cy: img.height / 2 } });
      setCrop(true), setMsg('');
    } catch (err) {
      setMsg(err.message);
    }
  };
  const cropped = (view) => {
    setSrc({ img: src.img, view });
    setPhoto(cut(src.img, view));
    setCrop(false);
  };
  const type = (key, text, f) => {
    const next = { ...values };
    if (text === '' || Number(text) === f.value) delete next[key];
    else next[key] = text;
    setValues(next), setMsg('');
  };
  const save = async () => {
    const ack = await cmd('spec', { card: c.id, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v)])), ...(photo === undefined ? {} : { photo: photo && base64(photo) }) }, { quiet: true });
    if (ack.ok) setValues({}), setPhoto(undefined);
    setMsg(ack.ok ? '저장했습니다. 모든 화면에 적용됩니다' : ack.reason);
  };
  // JSON 파일로 캐릭터를 한꺼번에 추가한다
  const addFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 200000) return setMsg('파일이 너무 큽니다');
    const ack = await cmd('cards.add', { text: await file.text() }, { quiet: true });
    setMsg(ack.ok ? `캐릭터 ${ack.data.added}명을 추가했습니다${ack.data.replaced ? `, ${ack.data.replaced}명은 새 값으로 바꿨습니다` : ''}` : ack.reason);
  };
  const example = async () => {
    const ack = await cmd('cards.example', {}, { quiet: true });
    if (!ack.ok) return setMsg(ack.reason);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ack.data.text], { type: 'application/json' }));
    a.download = '캐릭터-추가-예시.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const remove = async () => {
    const ack = await cmd('cards.remove', { card: c.id }, { quiet: true });
    setAsk(false);
    if (ack.ok) choose(S.cards[0].id);
    setMsg(ack.ok ? `${c.name}을(를) 지웠습니다` : ack.reason);
  };
  return html`<div class="adm"><${Head} title="카드 관리" />
    <div class="bs" style="padding:14px 26px 0;font-size:17px"><label class=${`b ${locked ? 'dis' : ''}`}>JSON 파일로 캐릭터 추가<input type="file" accept=".json,application/json" disabled=${locked} onChange=${addFile} style="position:absolute;width:1px;height:1px;opacity:0" /></label>
      <a class="b" onClick=${example}>예시 파일 받기</a></div>
    <div class="scroll" style="padding:20px 26px;display:grid;grid-template-columns:repeat(6,1fr);align-content:start;gap:14px 18px;text-align:center;font-size:14px">
      ${S.cards.map((x) => html`<a key=${x.id} aria-label=${x.name} aria-current=${x.id === id} onClick=${() => choose(x.id)}><${Card} id=${x.id} cls="sm" style=${x.id === id ? 'outline:5px solid #2f6fe0;outline-offset:2px' : ''} />
        <span style="display:block;margin-top:6px;white-space:nowrap">${x.name}</span></a>`)}</div>
    <div style="background:#fff;border-top:3px solid #cdd6e8;padding:22px 26px;display:grid;grid-template-columns:190px 1fr;gap:26px">
      <span><${Card} id=${c.id} photo=${photo} /></span>
      <div><b style="font-size:30px">${c.name}</b> <span style="font-size:16px;color:#5a6684">${KIND[c.kind]}${c.unit !== c.name ? ` · 전장 이름: ${c.unit}` : ''}${c.added ? ` · 추가한 캐릭터 · 맡는 장치 ID: ${String(c.slot).padStart(3, '0')}` : ''}</span>
        ${locked && html`<div style="color:#c0202c;margin-top:6px">경기 중에는 바꿀 수 없습니다. 대기 화면에서 고치세요.</div>`}
        <div class="bs" style="margin:10px 0"><label class=${`b p ${locked ? 'dis' : ''}`}>사진 선택<input type="file" accept="image/*" disabled=${locked} onChange=${pick} style="position:absolute;width:1px;height:1px;opacity:0" /></label>
          <a class=${`b ${src && !locked ? '' : 'dis'}`} onClick=${() => setCrop(true)}>위치·크기 맞추기</a>
          <a class=${`b ${!locked && (photo || (photo === undefined && c.photo)) ? '' : 'dis'}`} onClick=${() => (setPhoto(c.photo ? null : undefined), setMsg(''))}>기본 그림</a></div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px 10px;font-size:15px;color:#5a6684">
          ${c.fields.map((f) => html`<label key=${id + f.key}>${f.label}<input type="number" inputmode="decimal" min=${f.min} max=${f.max} step=${f.step} disabled=${locked} value=${values[f.key] ?? f.value} onInput=${(e) => type(f.key, e.target.value, f)} style=${`margin-top:3px;${f.key in values ? 'border-color:#b01ca6;background:#fbeaff' : ''}`} /></label>`)}</div>
        <div class="bs" style="margin-top:14px"><a class=${`b ${dirty && !locked ? '' : 'dis'}`} onClick=${save} style=${`background:${dirty ? '#b01ca6' : '#c3cbdc'};border-color:${dirty ? '#b01ca6' : '#c3cbdc'};color:#fff`}>저장하고 모든 화면에 적용</a>
          ${c.added && !locked && (ask
            ? html`<a class="b" style="background:#c0202c;border-color:#c0202c;color:#fff" onClick=${remove}>정말 지우기</a><a class="b" onClick=${() => setAsk(false)}>취소</a>`
            : html`<a class="b" onClick=${() => setAsk(true)}>이 캐릭터 지우기</a>`)}
          <span role="status" style="font-size:17px">${msg || (dirty ? '아직 저장하지 않았습니다' : '')}</span></div>
      </div></div>
    ${crop && src && html`<${Crop} img=${src.img} start=${src.view} onDone=${cropped} onCancel=${() => setCrop(false)} />`}</div>`;
}

// 경기장 사진 관리: 메인 화면의 경기장 그림을 바꾼다. 저장하면 서버에 올라가 모든 기기에 적용된다.
import { html, at, useState, Night } from '../ui.js';
import { S, cmd } from '../net.js';
import { Head } from './admin.js';
import { Stadium } from './player.js';

const MAX_SIDE = 1000;

// 고른 파일을 줄여서 dataURL로 만든다. 투명한 배경을 살리려고 WebP(안 되면 PNG)로 만든다.
export function shrink(file, maxSide) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxSide / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/webp', 0.9));
    };
    img.onerror = () => (URL.revokeObjectURL(url), reject(new Error('이 파일은 열 수 없습니다')));
    img.src = url;
  });
}
export const base64 = (dataUrl) => dataUrl.slice(dataUrl.indexOf(',') + 1);

export function ArenaAdmin() {
  const [draft, setDraft] = useState(null); // 아직 저장하지 않은 변경: { src, k, data?, clear? }
  const [msg, setMsg] = useState('');
  const a = draft ?? S.arena, same = !draft || (!draft.data && !draft.clear && draft.k === S.arena.k);
  const edit = (next) => (setDraft({ ...a, ...next }), setMsg(''));
  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const url = await shrink(file, MAX_SIDE);
      edit({ src: url, data: base64(url), clear: false, k: 100 });
    } catch (err) {
      setMsg(err.message);
    }
  };
  const save = async () => {
    const ack = await cmd('arena', { data: draft.data, k: draft.k, clear: !!draft.clear }, { quiet: true });
    if (ack.ok) setDraft(null);
    setMsg(ack.ok ? '저장했습니다. 모든 기기에 적용됩니다' : ack.reason);
  };
  return html`<div class="adm"><${Head} title="경기장 사진 관리" />
    <div style="padding:22px 26px 12px;font-size:21px">메인 화면에서 보이는 모습</div>
    <div style="position:relative;margin:0 26px;height:620px;border-radius:18px;overflow:hidden"><${Night} />${at(144, 120, 460, 362, html`<${Stadium} arena=${a} />`)}</div>
    <div style="margin-top:auto;background:#fff;border-top:3px solid #cdd6e8;padding:26px">
      <div class="bs"><label class="b p">사진 선택<input type="file" accept="image/png,image/webp,image/jpeg" onChange=${pick} style="position:absolute;width:1px;height:1px;opacity:0" /></label>
        <a class=${`b ${a.src ? '' : 'dis'}`} onClick=${() => edit({ src: null, data: null, clear: true, k: 100 })}>기본 그림으로</a>
        ${a.src && html`<span style="margin-left:auto">크기</span><a class="b" aria-label="작게" onClick=${() => edit({ k: Math.max(50, a.k - 10) })}>−</a><b style="font-size:24px;width:72px;text-align:center">${a.k}%</b><a class="b" aria-label="크게" onClick=${() => edit({ k: Math.min(150, a.k + 10) })}>+</a>`}</div>
      <div style="margin:18px 0;font-size:18px;color:#5a6684">배경이 투명한 PNG를 넣어야 경기장만 깔끔하게 보입니다. 사진은 서버에 저장됩니다.</div>
      <div class="bs"><a class=${`b ${same ? 'dis' : ''}`} onClick=${save} style=${`background:${same ? '#c3cbdc' : '#b01ca6'};border-color:${same ? '#c3cbdc' : '#b01ca6'};color:#fff;font-size:21px;padding:14px 24px`}>저장하고 모든 기기에 적용</a>
        <span role="status">${msg || (same ? '' : '아직 저장하지 않았습니다')}</span></div>
    </div></div>`;
}

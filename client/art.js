// 그림: 카드 기본 그림(사진이 없을 때 쓴다), 아이콘, 배경, 전장과 타워. 모두 SVG 글자로 만든다.

/* ───── 카드 기본 그림: 카드 이름으로 찾는다 ───── */
const eye='<circle cx="-7" cy="-48" r="2.6" fill="#1a1a24"/><circle cx="7" cy="-48" r="2.6" fill="#1a1a24"/>',horn=(e)=>`<path d="M-21 -54a21 21 0 0 1 42 0v20h-42z" fill="#4b5478"/><path d="M-19 -62l-16 -18 22 6zM19 -62l16 -18 -22 6z" fill="#e8e0c8"/><path d="M-12 -52h24v7h-24z" fill="${e}"/>`,sword='<path d="M34 10L28 -62l6 -9 7 9 1 72z" fill="#e3e8f2"/><path d="M24 4h24v6h-24z" fill="#6b4a2b"/>',ears='<path d="M-15 -56L-40 -64L-17 -42zM15 -56L40 -64L17 -42z" fill="#7fc241"/>',barrel='<path d="M-32 -14h64q6 28 -4 60h-56q-10 -32 -4 -60z" fill="#b98249"/><path d="M-34 0h68v7h-68zM-34 26h68v7h-68z" fill="#5f6b80"/>';
const pp=(c,g,skin='#f3c9a0',f=eye)=>`<path d="M-25 -28q25 -12 50 0l5 74h-60z" fill="${c}"/><path d="M6 -33q10 1 19 5l5 74H12z" opacity=".16"/><path d="M-24 -20L-36 14M24 -20L37 10" stroke="${c}" stroke-width="14" stroke-linecap="round"/><circle cx="-36" cy="18" r="7" fill="${skin}"/><circle cx="37" cy="12" r="7" fill="${skin}"/><circle cy="-48" r="19" fill="${skin}"/>${f}${g}`;
const arw=(x,y)=>`<g transform="translate(${x} ${y}) rotate(28)"><path d="M-2.500 -34h5v62h-5z" fill="#8a5a30"/><path d="M0 46l-9 -20h18z" fill="#e3e8f2"/><path d="M-2 -34l-8 -10v14l8 10zM2 -34l8 -10v14l-8 10z" fill="#ff5d6a"/></g>`;
const K={기사:pp('#4d74b8','<path d="M-20 -54a20 20 0 0 1 40 0v4h-40z" fill="#aab3c5"/><path d="M-12 -39q12 -8 24 0q-12 5 -24 0z" fill="#d88a2e"/>'+sword),아처:pp('#3f8f5a','<path d="M-22 -34q-6 -36 22 -36t22 36l-6 4v-22q-16 2 -22 -8q-4 8 -10 8v22z" fill="#e65a9c"/><path d="M34 -50q26 44 0 88" stroke="#7a5228" stroke-width="5" fill="none"/><path d="M34 -50V38" stroke="#fff" stroke-width="2"/>'),고블린통:ears+`<circle cy="-46" r="20" fill="#7fc241"/>${eye}<path d="M-9 -38q9 8 18 0" stroke="#24401a" stroke-width="3" fill="none"/>`+barrel,미니페카:pp('#6f86b5',horn('#4fe3ff')+sword),발키리:pp('#8a5a30','<path d="M-23 -22q-8 -48 23 -48t23 48l-7 4v-32h-32v32z" fill="#e8742a"/><path d="M36 44V-56" stroke="#5a3d20" stroke-width="5"/><path d="M36 -58q20 12 0 34q-22 -12 0 -34z" fill="#dfe4ee"/>'),베이비드래곤:'<path d="M-18 -8L-44 -46L-40 24zM18 -8L44 -46L40 24z" fill="#3b7f3a"/><ellipse cy="18" rx="27" ry="34" fill="#6fbf4a"/><ellipse cy="24" rx="16" ry="25" fill="#e8e2a0"/><circle cy="-36" r="25" fill="#6fbf4a"/><ellipse cy="-25" rx="18" ry="11" fill="#8fd566"/><circle cx="-10" cy="-42" r="6" fill="#fff"/><circle cx="10" cy="-42" r="6" fill="#fff"/><circle cx="-9" cy="-41" r="3"/><circle cx="9" cy="-41" r="3"/>',머스킷병:pp('#3567c9','<path d="M-22 -32q-4 -38 22 -38t22 38l-6 2v-22h-32v22z" fill="#8a4fc0"/><path d="M-23 -56q23 -22 46 0z" fill="#c9cfdd"/><path d="M-36 24L36 -22l5 7L-31 32z" fill="#5a4030"/>'),호그라이더:pp('#8a5a30','<path d="M-6 -62h12v-16h-12z" fill="#1d1a1a"/><path d="M-16 -42q16 10 32 0q-2 20 -16 20t-16 -20z" fill="#1d1a1a"/><path d="M36 40V-40" stroke="#6b4a2b" stroke-width="6"/><path d="M22 -60h28v24h-28z" fill="#9aa3b5"/>','#a06a3e'),수도승:pp('#e87a22','<path d="M-14 -38q14 -8 28 0l3 14q-8 -6 -17 -8q-9 2 -17 8z" fill="#fff"/><path d="M-18 -20q18 22 36 0" stroke="#5a2d12" stroke-width="5" stroke-dasharray="1 7" stroke-linecap="round" fill="none"/><path d="M-19 -56h38v5h-38z" fill="#c92b38"/>'),프린스:pp('#3567c9','<path d="M-21 -54a21 21 0 0 1 42 0v20h-8v-14h-26v14h-8z" fill="#e0b321"/><path d="M0 -72q14 -12 20 2q-8 0 -20 6z" fill="#d42f3c"/><path d="M28 46L36 -76l9 122z" fill="#dfe4ee"/>'),볼러:pp('#54407a','<path d="M-14 -58q14 -10 28 0" stroke="#352352" stroke-width="5" fill="none"/><circle cy="18" r="25" fill="#8d94a3"/><path d="M-12 8l10 8 -4 12M8 2l6 12" stroke="#596072" stroke-width="3" fill="none"/>','#8f6fd0'),자이언트:`<g transform="translate(0 6) scale(1.2)">${pp('#a5713f','<path d="M-20 -50q0 -20 20 -20t20 20q-20 -10 -40 0z" fill="#8a4a1c"/><path d="M-14 -38q14 8 28 0q0 16 -14 16t-14 -16z" fill="#8a4a1c"/>')}</g>`,페카:`<g transform="scale(1.1)">${pp('#4b5478',horn('#ff6fe0')+sword)}</g>`,메가나이트:pp('#2f3547','<path d="M-23 -52a23 23 0 0 1 46 0v22h-46z" fill="#3c4358"/><path d="M-14 -50h28v7h-28z" fill="#ffd34d"/><g fill="#12151f"><circle cx="-34" cy="18" r="13"/><circle cx="34" cy="18" r="13"/><path d="M-34 -4l5 14h-10zM34 -4l5 14h-10zM-54 18l12 -5v10zM54 18l-12 -5v10z"/></g>'),'바바리안 통':`<g transform="translate(0 -20) rotate(-18)">${barrel}</g>`,통나무:'<g transform="rotate(-24)"><g fill="#c9cfdd"><path d="M-28 -32l6 -16 6 16zM-6 -32l6 -16 6 16zM16 -32l6 -16 6 16zM-28 8l6 16 6 -16zM-6 8l6 16 6 -16zM16 8l6 16 6 -16z"/></g><path d="M-38 -32h76v40h-76z" fill="#9a6535"/><path d="M-30 -18h44M-16 -6h42" stroke="#6f4621" stroke-width="3"/><ellipse cx="38" cy="-12" rx="9" ry="20" fill="#dcb27c"/></g>',화살:arw(-20,-28)+arw(16,-24)+arw(-2,8),지진:'<path d="M-45 -10h90v60h-90z" fill="#8a5a30"/><path d="M-6 -10l8 16 -14 14 12 26h10l-6 -24 14 -14 -8 -18z" fill="#2c1a0c"/><path d="M-12 8l-24 10M14 18l24 8" stroke="#2c1a0c" stroke-width="5"/><path d="M-34 -12l10 -26 14 26zM8 -12l14 -36 16 36z" fill="#a9794b"/>',파이어볼:'<path d="M-24 -2Q-6 -70 38 -74Q22 -52 34 -38Q38 10 4 24z" fill="#ff8a1f"/><path d="M-18 -4Q0 -44 24 -50Q14 -30 22 -18z" fill="#ffd34d"/><circle cx="-4" cy="6" r="27" fill="#e8451f"/><circle cx="-10" cy="0" r="14" fill="#ffc23d"/>',뇌전탑:'<path d="M-26 46l10 -66h32l10 66z" fill="#9a6535"/><path d="M-22 18h44M-18 -4h36" stroke="#5a3d20" stroke-width="5"/><circle cy="-38" r="19" fill="#b9c3d8"/><path d="M5 -70L-12 -36H0L-6 -8L14 -44H2z" fill="#ffe34d"/>','고블린 우리':`<g transform="translate(0 22) scale(.85)">${ears}<circle cy="-48" r="20" fill="#7fc241"/>${eye}<path d="M-18 -28h36v50h-36z" fill="#6b4a2b"/></g><path d="M-36 -44V42M-18 -44V42M0 -44V42M18 -44V42M36 -44V42" stroke="#5f6b80" stroke-width="5"/><path d="M-42 -54h84v12h-84zM-42 38h84v10h-84z" fill="#7a5228"/>`};

K['바바리안']=pp('#8a5a30','<path d="M-21 -46q-4 -26 21 -26t21 26l-6 -8h-30z" fill="#f0c030"/><path d="M-13 -39q13 -9 26 0l4 12l-9 -7h-16l-9 7z" fill="#f0c030"/>'+sword);
K['고블린 싸움꾼']=`<g transform="translate(0 4) scale(1.1)">${pp('#6b4a2b',ears+'<path d="M-9 -38q9 7 18 0" stroke="#24401a" stroke-width="3" fill="none"/>','#7fc241')}</g>`;
export const cardArt = (name) => K[name] ?? '';
// 카드 틀 안의 배경(햇살)
export const CARD_BG = '<rect x="-60" y="-90" width="120" height="150" fill="#6f9ee6"/><path d="M0 -30L-60 -110H-20zM0 -30L20 -110H60zM0 -30L80 -50V0zM0 -30L-80 -50V0zM0 -30L-40 60H0zM0 -30L60 60H90z" fill="#fff" opacity=".2"/>';

/* ───── 아이콘과 메인 화면 그림 ───── */
export const cup='<path d="M-30 -34H30Q30 8 8 14V28H20V38H-20V28H-8V14Q-30 8 -30 -34z" fill="#f2a51d" stroke="#5e2f05" stroke-width="4"/><path d="M-30 -26H-46Q-46 2 -22 4M30 -26H46Q46 2 22 4" fill="none" stroke="#5e2f05" stroke-width="11"/><path d="M-30 -26H-46Q-46 2 -22 4M30 -26H46Q46 2 22 4" fill="none" stroke="#ffc93a" stroke-width="5"/><path d="M-20 -28h10q0 26 8 34q-18 -6 -18 -34z" fill="#ffe28a"/>';
export const crown=(c,d)=>`<path d="M-30 18L-36 -16L-16 0L0 -26L16 0L36 -16L30 18z" fill="${c}" stroke="#10131f" stroke-width="5" stroke-linejoin="round"/><path d="M-30 18h60v9h-60z" fill="${d}" stroke="#10131f" stroke-width="4"/>`;
export const blade='<path d="M-9 -70L0 -92L9 -70V22H-9z" fill="#e8eef8" stroke="#39445e" stroke-width="3"/><path d="M0 -92L9 -70V22H0z" fill="#a9b6cc"/><path d="M-27 20h54v11h-54z" fill="#d79a2b" stroke="#5e3a0a" stroke-width="3"/><path d="M-6 31h12v32H-6z" fill="#7a4a28"/><circle cy="68" r="9" fill="#d79a2b" stroke="#5e3a0a" stroke-width="3"/>';
export const gearI='<path d="M-6 -32h12l2 9 8 4 8 -6 9 9 -6 8 4 8 9 2v12l-9 2 -4 8 6 8 -9 9 -8 -6 -8 4 -2 9h-12l-2 -9 -8 -4 -8 6 -9 -9 6 -8 -4 -8 -9 -2v-12l9 -2 4 -8 -6 -8 9 -9 8 6 8 -4z" transform="translate(0 -5) scale(.8)" fill="#fff"/><circle r="9" fill="#2a4790"/>';
export const night=`<svg class="ab" viewBox="0 0 800 1280" width="800" height="1280"><defs><pattern id="tl" width="134" height="134" patternUnits="userSpaceOnUse" patternTransform="translate(-1 60)"><path d="M67 0L134 67L67 134L0 67z" fill="#fff" opacity=".055"/><path d="M0 67L67 0L134 67L67 134z" fill="none" stroke="#06305f" stroke-width="3" opacity=".5"/><path d="M3 69L67 133M67 5L131 69M-64 69L3 2M70 136L137 69" fill="none" stroke="#8fd6ff" stroke-width="1.500" opacity=".28"/></pattern><radialGradient id="lg" gradientUnits="userSpaceOnUse" cx="400" cy="690" r="760"><stop stop-color="#2b8abb"/><stop offset=".45" stop-color="#2173ab"/><stop offset="1" stop-color="#0f3f80"/></radialGradient><linearGradient id="td" x2="0" y2="1"><stop stop-color="#06224f" stop-opacity=".75"/><stop offset=".3" stop-color="#06224f" stop-opacity="0"/></linearGradient></defs><rect width="800" height="1280" fill="url(#lg)"/><rect width="800" height="1280" fill="url(#tl)"/><rect width="800" height="1280" fill="url(#td)"/></svg>`;
const log=(x,y,h=52)=>`<g transform="translate(${x} ${y})"><path d="M-14 0V${-h+10}L0 ${-h-6}L14 ${-h+10}V0Q0 8 -14 0z" fill="#8a5a3c" stroke="#40261a" stroke-width="3"/><path d="M-14 ${-h+10}L0 ${-h-6}L14 ${-h+10}L2 ${-h+16}z" fill="#d9a983"/><path d="M5 ${-h+18}V2" stroke="#6b4029" stroke-width="5"/></g>`;
export const board=`<svg viewBox="0 0 340 320" width="100%" height="100%"><rect x="4" y="66" width="332" height="244" rx="28" fill="#1a2138" stroke="#0c1122" stroke-width="5"/><path d="M30 112Q30 96 46 96H294Q310 96 310 112V246Q310 262 294 262H46Q30 262 30 246z" fill="#2b9fb5"/><path d="M34 238q34 -14 60 2t64 0 64 2 84 -6v10q0 16 -14 16H46q-12 0 -12 -14z" fill="#47c8d6"/>
<path d="M56 118H284L296 214Q240 236 170 226Q96 238 44 214z" fill="#8cc63f"/><path d="M56 118H284l3 24H53z" fill="#a9dc57"/><path d="M98 138h144v62H98z" fill="none" stroke="#c98d4d" stroke-width="13"/><path d="M158 104h24l6 136h-36z" fill="#39b9d6"/><g fill="#c48a52" stroke="#5f3b1e" stroke-width="3"><path d="M146 130h48v24h-48zM142 186h56v26h-56z"/></g><path d="M146 142h48M142 199h56" stroke="#5f3b1e" stroke-width="2"/>
<g transform="translate(168 62) rotate(-12)"><ellipse rx="26" ry="52" fill="#3b4a6b" stroke="#1d2740" stroke-width="4"/>${[-42,-25,-8,9,26].map(y=>`<path d="M-22 ${y}h54v13h-54z" fill="#a8734a" stroke="#40261a" stroke-width="3"/>`).join('')}</g>
${[[62,118],[92,108],[120,104],[222,104],[250,108]].map(a=>log(...a,48)).join('')}${[[48,158],[44,196]].map(a=>log(...a,44)).join('')}${[[64,240],[96,246],[126,242],[216,242],[248,246],[280,238]].map(a=>log(...a,54)).join('')}
<path d="M264 150V48M318 140V40" stroke="#6b4029" stroke-width="7"/><path d="M262 56Q290 70 320 46V98Q290 116 262 106z" fill="#e0524d"/><path d="M262 112Q290 122 322 104V136Q294 152 266 140z" fill="#3f7fe0"/><g fill="#5aa532"><path d="M24 150L8 96L30 132L26 80L42 148zM300 246L336 206L314 240L340 232L304 258z"/></g></svg>`;
export const FRAME={C:'#7d93b8',R:'#e88a1c',E:'#9a45d6',L:'#23b5c4',X:'#e0b321'};
export const BAND={C:['#0000','#2b3f63d9','#a9d4ff'],R:['#ff7a1a','#e8741ce6','#fff0c2'],E:['#b92cf5','#9a45d6e6','#ffd9ff'],L:['#2fe0ee','#158c9ce6','#e0ffff'],X:['#ffd02e','#b98a08e6','#fff7cf']};
export const fan = '<g stroke="#10131f" stroke-width="4"><rect x="2" y="-26" width="30" height="50" rx="5" transform="rotate(12)" fill="#b45fe0"/><rect x="-10" y="-28" width="32" height="52" rx="5" transform="rotate(4)" fill="#f0b43c"/><rect x="-28" y="-28" width="34" height="54" rx="5" transform="rotate(-8)" fill="#6fa8d8"/></g>';
export const swords = `<g transform="rotate(38)">${blade}</g><g transform="rotate(-38) scale(.9)">${blade}</g>`;

/* ───── 전장: 4칸(A~D) × 팀당 3줄, 가운데 강. 전투 화면과 TV가 함께 쓴다 ─────
   화면 좌표는 800×952. 아래쪽이 '내 팀'이다. 레드 화면은 그림을 돌리지 않고
   칸 이름과 팀 색만 바꿔 그리므로 글자와 캐릭터가 뒤집히지 않는다. */
export const F = { W: 800, H: 952, GX: 130, GY: 161, TW: 135, TH: 90 };
export const TC = { blue: '#2f82ee', red: '#e03c45' };
const TD = { blue: '#1b56b8', red: '#a3202c' }, TL = { blue: '#7fb8ff', red: '#ff8d94' };
const foe = (t) => (t === 'blue' ? 'red' : 'blue');

// 화면의 c번째 칸, r번째 줄(위에서 0~6, 3은 강)이 어느 칸인지
export const tileAt = (c, r, flip) => (r === 3 ? null : 'ABCD'[flip ? 3 - c : c] + (flip ? (r < 3 ? r + 1 : r) : r < 3 ? 6 - r : 7 - r));
// 칸 이름 'C2'의 화면 위치
export const tilePos = (tile, flip) => {
  const col = 'ABCD'.indexOf(tile[0]), row = +tile[1];
  const c = flip ? 3 - col : col, r = flip ? (row <= 3 ? row - 1 : row) : row >= 4 ? 6 - row : 7 - row;
  return { c, r, x: F.GX + (c + 0.5) * F.TW, y: F.GY + (r + 0.5) * F.TH };
};
// 타워(a = A열 쪽, king, d = D열 쪽)의 화면 위치
export const towerPos = (team, key, bottom) => {
  const own = team === bottom, left = (key === 'a') !== (bottom === 'red');
  return { own, x: key === 'king' ? 400 : F.GX + (left ? 0.5 : 3.5) * F.TW, y: own ? (key === 'king' ? 868 : 862) : key === 'king' ? 96 : 100 };
};

export const towerArt = (team, king) => {
  const body = `<ellipse cx="5" cy="40" rx="50" ry="13" opacity=".28"/><path d="M-36 -8H36V34Q0 44 -36 34z" fill="#cfd4de"/><path d="M8 -8H36V34Q22 39 8 40z" fill="#a7afbf"/><path d="M-36 6H-8M-24 20H2M10 12H30M14 26H36" stroke="#8f98aa" stroke-width="3"/><path d="M-10 40V20a10 10 0 0 1 20 0v20z" fill="#3a4258"/>
<path d="M-44 -40H44V-6H-44z" fill="#e6e9f0" stroke="#7d8698" stroke-width="3"/><path d="M-44 -40h18v10h-18zM26 -40h18v10h-18zM-44 -16h18v10h-18zM26 -16h18v10h-18z" fill="#f7f8fb" stroke="#7d8698" stroke-width="2"/>
<path d="M-30 -36H30V-10H-30z" fill="${TC[team]}" stroke="${TD[team]}" stroke-width="3"/><path d="M-30 -36H30L18 -27H-18z" fill="${TL[team]}" opacity=".7"/>`;
  return king
    ? `<g transform="scale(1.32)">${body}<g transform="translate(0 -23) scale(.3)">${crown('#ffd34d', '#f2a51d')}</g></g>`
    : `${body}<circle cy="-23" r="8" fill="#2b3140"/><circle cx="-2" cy="-25" r="3" fill="#69738c"/>`;
};
export const rubbleArt = '<ellipse cx="4" cy="30" rx="46" ry="12" opacity=".25"/><path d="M-36 30L-28 8L-10 14L-2 -4L14 10L30 2L38 30z" fill="#9aa2b3"/><path d="M-2 -4L14 10L8 30H-8z" fill="#7d8698"/><path d="M-30 30l6 -10 12 2 4 8zM12 30l6 -12 14 4 2 8z" fill="#c3c9d6"/>';

const bush = (x, y) => `<g transform="translate(${x} ${y})"><ellipse cy="14" rx="26" ry="8" opacity=".2"/><circle cx="-10" cy="2" r="15" fill="#3f9a3c"/><circle cx="10" cy="4" r="14" fill="#3f9a3c"/><circle cy="-8" r="16" fill="#58b84a"/><circle cx="-5" cy="-12" r="7" fill="#7ed35f"/></g>`;
const pine = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})"><ellipse cy="22" rx="24" ry="8" opacity=".25"/><path d="M0 -44L26 -6H12L30 20H-30L-12 -6H-26z" fill="#2f7d3a"/><path d="M0 -44L10 -28H-10zM-12 -6h24l6 8h-36z" fill="#4fa554" opacity=".8"/></g>`;
const rock = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-18 10L-12 -8L4 -12L18 -2L16 10z" fill="#9aa2b3"/><path d="M4 -12L18 -2L16 10H2z" fill="#7d8698"/></g>`;
const tub = (x, y) => `<g transform="translate(${x} ${y})"><ellipse cy="10" rx="50" ry="44" opacity=".25"/><circle r="46" fill="#7a4a28"/><circle r="38" fill="#b98652"/><path d="M-38 0H38M-27 -27L27 27M-27 27L27 -27" stroke="#8a5a30" stroke-width="3"/><circle r="38" fill="none" stroke="#5e3a1f" stroke-width="5"/><circle r="46" fill="none" stroke="#5f6b80" stroke-width="4"/></g>`;
const tent = (x, y, w, h, t) => {
  let p = `<path d="M${x} ${y}h${w}v${h}l${-w / 4} -10l${-w / 4} 10l${-w / 4} -10l${-w / 4} 10z" fill="${TC[t]}"/>`;
  for (const [px, py, pw, ph, light] of [[0.1, 0.08, 0.3, 0.12, 1], [0.55, 0.2, 0.32, 0.1, 0], [0.2, 0.36, 0.26, 0.12, 0], [0.5, 0.5, 0.36, 0.1, 1], [0.08, 0.66, 0.3, 0.1, 1], [0.56, 0.78, 0.3, 0.1, 0]]) {
    p += `<rect x="${x + px * w}" y="${y + py * h}" width="${pw * w}" height="${ph * h}" fill="${light ? TL[t] : TD[t]}" opacity=".45"/>`;
  }
  return `${p}<path d="M${x} ${y}h${w}v12h${-w}z" fill="${TD[t]}"/>`;
};
const bridge = (x) => `<rect x="${x - 52}" y="424" width="104" height="112" rx="5" opacity=".2"/><rect x="${x - 50}" y="417" width="100" height="112" rx="5" fill="#dcae68" stroke="#7a4f28" stroke-width="4"/>${[1, 2, 3, 4, 5, 6].map((i) => `<path d="M${x - 48} ${417 + i * 16}h96" stroke="#b98345" stroke-width="3"/>`).join('')}<rect x="${x - 50}" y="417" width="10" height="112" fill="#a8733f"/><rect x="${x + 40}" y="417" width="10" height="112" fill="#a8733f"/>`;

// 움직이지 않는 배경. bottom = 아래쪽에 오는 팀
export const fieldArt = (bottom) => {
  const { GX, GY, TW, TH } = F, flip = bottom === 'red', lane = [GX + TW / 2, GX + 3.5 * TW], riverY = GY + 3 * TH;
  let s = `<defs><pattern id="straw" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(24)"><rect width="14" height="14" fill="#dcb65c"/><path d="M0 3H14M0 10H14" stroke="#b8903c" stroke-width="2.500"/></pattern>
<pattern id="plank" width="26" height="60" patternUnits="userSpaceOnUse"><rect width="26" height="60" fill="#8b5a34"/><path d="M0 0V60" stroke="#5e3a1f" stroke-width="3"/><path d="M13 14v20" stroke="#a06d42" stroke-width="2"/><path d="M0 58H26" stroke="#6f4626" stroke-width="2"/></pattern>
<linearGradient id="riv" x2="0" y2="1"><stop stop-color="#27b9b3"/><stop offset=".25" stop-color="#3fdcd0"/><stop offset=".8" stop-color="#35cfc4"/><stop offset="1" stop-color="#1f9d98"/></linearGradient></defs>
<rect width="800" height="952" fill="#3d7a2e"/><rect width="108" height="952" fill="url(#plank)"/><rect x="692" width="108" height="952" fill="url(#plank)"/>`;
  // 양옆: 위쪽은 상대 팀 색 천막, 아래쪽은 우리 팀 색 천막, 강가에는 말뚝과 바위
  s += tent(0, 44, 92, 340, foe(bottom)) + tent(708, 44, 92, 340, foe(bottom)) + tent(0, 566, 92, 280, bottom) + tent(708, 566, 92, 280, bottom);
  for (const x of [14, 32, 50, 68, 86]) s += log(x, 462, 58) + log(800 - x, 462, 58) + log(x + 4, 548, 56) + log(796 - x, 548, 56);
  s += rock(26, 500) + rock(60, 506, 0.7) + rock(776, 498) + rock(742, 506, 0.7) + pine(30, 30) + pine(72, 12, 0.8) + pine(26, 408, 0.7) + pine(774, 404, 0.7);
  // 경기장: 나무 울타리, 짚 테두리, 잔디
  s += `<rect x="96" y="0" width="608" height="952" opacity=".22"/><rect x="100" y="4" width="600" height="944" rx="10" fill="#6b4324"/><rect x="104" y="8" width="592" height="936" rx="8" fill="url(#straw)"/><rect x="118" y="22" width="564" height="908" fill="#98d250"/>`;
  for (let c = 0; c < 4; c++) for (let r = -1; r < 8; r++) {
    if ((c + r + 2) % 2) continue;
    const y = r < 0 ? 22 : GY + Math.min(r, 7) * TH, h = r < 0 ? GY - 22 : r > 6 ? 930 - y : TH;
    s += `<rect x="${GX + c * TW}" y="${y}" width="${TW}" height="${h}" fill="#a9df60" opacity="${r < 0 || r > 6 ? 0.55 : 1}"/>`;
  }
  // 타워에서 다리로 이어지는 흙길
  s += `<path d="M${lane[0] - 25} 82H${lane[1] + 25}V874H${lane[0] - 25}zM${lane[0] + 25} 128V828H${lane[1] - 25}V128z" fill="#d6b36c" fill-rule="evenodd" opacity=".5"/>`;
  // 청록색 강, 나무 판자 다리, 수풀
  s += `<rect x="104" y="${riverY - 5}" width="592" height="${TH + 10}" fill="#6d8f35"/><rect x="96" y="${riverY}" width="608" height="${TH}" fill="url(#riv)"/><path d="M150 ${riverY + 30}h46M300 ${riverY + 22}h70M388 ${riverY + 64}h60M474 ${riverY + 36}h40M262 ${riverY + 68}h36M640 ${riverY + 40}h36" stroke="#c4fff7" stroke-width="5" stroke-linecap="round" opacity=".55"/>`;
  for (const [x, y, r] of [[338, 44, 11], [452, 60, 9], [424, 26, 8]]) s += `<path d="M${x} ${riverY + y}l${r} ${-r * 0.4}a${r} ${r} 0 1 0 ${r * 0.2} ${r * 0.8}z" fill="#4fd17a"/>`;
  s += bridge(lane[0]) + bridge(lane[1]) + bush(110, riverY - 8) + bush(110, riverY + TH + 4) + bush(690, riverY - 8) + bush(690, riverY + TH + 4);
  for (let y = 30; y < 940; y += 46) s += `<circle cx="104" cy="${y}" r="7" fill="#a8734a" stroke="#40261a" stroke-width="3"/><circle cx="696" cy="${y}" r="7" fill="#a8734a" stroke="#40261a" stroke-width="3"/>`;
  for (let x = 150; x < 680; x += 50) s += `<circle cx="${x}" cy="8" r="7" fill="#a8734a" stroke="#40261a" stroke-width="3"/><circle cx="${x}" cy="944" r="7" fill="#a8734a" stroke="#40261a" stroke-width="3"/>`;
  s += tub(50, 898) + tub(750, 898) + pine(20, 944, 0.8) + pine(782, 946, 0.8);
  // 칸 이름: 눌리는 칸과 같은 계산으로 적는다
  for (let c = 0; c < 4; c++) for (let r = 0; r < 7; r++) {
    const t = tileAt(c, r, flip);
    if (t) s += `<text x="${GX + c * TW + 8}" y="${GY + r * TH + 29}" font-size="16" font-weight="900" fill="#2c5f16" opacity=".5">${t}</text>`;
  }
  return s;
};

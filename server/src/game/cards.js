'use strict';
// 카드 스펙: 기본값(defaults/cards.json)에 관리자가 바꾼 값을 덮어쓴다.

// 관리자가 고칠 수 있는 칸: [이름, 최소, 최대, 단위]
const RANGE = {
  elixir: ['엘릭서', 1, 10, 1],
  hp: ['HP', 1, 9999, 1],
  damage: ['피해량', 0, 9999, 1],
  attackSec: ['공격 시간(초)', 0.3, 10, 0.1],
  towerDamage: ['타워 피해', 0, 9999, 1],
  buildingDamage: ['건물 피해', 0, 9999, 1],
  waves: ['횟수', 1, 5, 1],
  lifetimeSec: ['수명(초)', 5, 120, 1],
};

function fields(card) {
  const out = [];
  for (const [key, [label, min, max, step]] of Object.entries(RANGE)) {
    if (typeof card[key] === 'number') out.push({ key, label, value: card[key], min, max, step });
  }
  if (card.combo) out.push({ key: 'combo', label: `${card.combo.every}타째 피해`, value: card.combo.damage, min: 0, max: 9999, step: 1 });
  for (const s of card.specials ?? []) out.push({ key: `s:${s.id}`, label: `${s.name} 피해`, value: s.damage, min: 0, max: 9999, step: 1 });
  return out;
}

// 바꾼 값을 검사해서 새 카드를 돌려준다. 틀리면 이유를 던진다.
function withValues(card, values) {
  const next = structuredClone(card);
  const allowed = new Map(fields(card).map((f) => [f.key, f]));
  for (const [key, raw] of Object.entries(values ?? {})) {
    const f = allowed.get(key);
    if (!f) throw new Error(`${card.name}에는 없는 항목입니다: ${key}`);
    const v = Math.round(Number(raw) / f.step) * f.step;
    if (!Number.isFinite(v) || v < f.min || v > f.max) throw new Error(`${f.label}은(는) ${f.min}~${f.max} 사이여야 합니다`);
    const value = Number(v.toFixed(1));
    if (key === 'combo') next.combo.damage = value;
    else if (key.startsWith('s:')) next.specials.find((s) => s.id === key.slice(2)).damage = value;
    else next[key] = value;
  }
  return next;
}

class CardBook {
  // edits: { 카드 id: { 항목: 값 } }
  constructor(defaults, edits = {}) {
    this.base = new Map(defaults.cards.map((c) => [c.id, c]));
    this.edits = {};
    this.map = new Map(this.base);
    for (const [id, values] of Object.entries(edits)) {
      try {
        if (this.base.has(id)) this.edit(id, values);
      } catch {
        // 범위를 벗어난 저장값은 버리고 기본값을 쓴다
      }
    }
  }

  get(id) {
    return this.map.get(id);
  }

  list() {
    return [...this.map.values()];
  }

  edit(id, values) {
    const base = this.base.get(id);
    if (!base) throw new Error('없는 카드입니다');
    const merged = { ...this.edits[id], ...values };
    this.map.set(id, withValues(base, merged));
    this.edits[id] = merged;
  }
}

module.exports = { CardBook, fields };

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

// ───── JSON 파일로 추가하는 캐릭터 ─────
// 파일 모양: { "cards": [ { "name": "마법사", "slot": 4, "elixir": 5, "hp": 754, "damage": 281, "attackSec": 1.4, "targets": "all", "area": true } ] }
const MAX_ADDED = 30;
const MAX_NAME = 12;
const TARGETS = { ground: 'ground', all: 'all', building: 'building', 지상: 'ground', 모두: 'all', 건물: 'building' };
const RARITY = ['C', 'R', 'E', 'L', 'X'];
const NEW_KEYS = ['name', 'slot', 'elixir', 'hp', 'damage', 'attackSec', 'targets', 'area', 'flying', 'rarity'];
const EXAMPLE = {
  설명: [
    'cards 안에 캐릭터를 원하는 만큼 적는다. 같은 이름을 다시 올리면 그 캐릭터가 새 값으로 바뀐다.',
    'name 이름(12자까지), slot 이 캐릭터를 맡을 사람의 손목 장치 ID(1~12), elixir 1~10, hp 1~9999, damage 0~9999, attackSec 공격 시간 0.3~10초',
    'targets 공격 대상: ground 지상만, all 지상과 공중, building 건물과 타워만 (안 적으면 ground)',
    'area 범위 공격이면 true, flying 공중 캐릭터면 true, rarity 카드 테두리 C R E L X (안 적으면 C)',
  ],
  cards: [
    { name: '마법사', slot: 4, elixir: 5, hp: 754, damage: 281, attackSec: 1.4, targets: 'all', area: true, rarity: 'R' },
    { name: '미니언', slot: 11, elixir: 3, hp: 252, damage: 107, attackSec: 1.0, targets: 'all', flying: true },
  ],
};

// 올린 글자를 검사해서 [{ name, slot, ... }] 로 돌려준다. 틀리면 몇 번째 무엇이 틀렸는지 던진다.
function readNewCards(text, slots) {
  let doc;
  try {
    doc = typeof text === 'string' ? JSON.parse(text.replace(/^\uFEFF/, '')) : text;
  } catch {
    throw new Error('JSON 파일을 읽을 수 없습니다. 쉼표와 따옴표를 확인하세요');
  }
  const list = Array.isArray(doc) ? doc : doc?.cards;
  if (!Array.isArray(list) || !list.length) throw new Error('"cards": [ ... ] 안에 캐릭터를 한 명 이상 적어야 합니다');
  if (list.length > MAX_ADDED) throw new Error(`한 번에 ${MAX_ADDED}명까지 넣을 수 있습니다`);
  const seen = new Set();
  return list.map((raw, i) => {
    const at = `${i + 1}번째 캐릭터`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${at}: { } 로 적어야 합니다`);
    const name = typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ') : '';
    if (!name) throw new Error(`${at}: name(이름)이 없습니다`);
    const who = `${at}(${name})`;
    if ([...name].length > MAX_NAME) throw new Error(`${who}: 이름은 ${MAX_NAME}자까지입니다`);
    if (seen.has(name)) throw new Error(`${who}: 파일 안에 같은 이름이 두 번 있습니다`);
    seen.add(name);
    const extra = Object.keys(raw).find((k) => !NEW_KEYS.includes(k));
    if (extra) throw new Error(`${who}: 모르는 항목입니다: ${extra}`);
    const card = { name, kind: 'unit' };
    if (!Number.isInteger(raw.slot) || !slots.includes(raw.slot)) throw new Error(`${who}: slot(맡을 장치 ID)은 ${Math.min(...slots)}~${Math.max(...slots)} 사이 숫자여야 합니다`);
    card.slot = raw.slot;
    for (const key of ['elixir', 'hp', 'damage', 'attackSec']) {
      const [label, min, max, step] = RANGE[key];
      const v = typeof raw[key] === 'number' ? Number((Math.round(raw[key] / step) * step).toFixed(1)) : NaN;
      if (!(v >= min && v <= max)) throw new Error(`${who}: ${key}(${label})은 ${min}~${max} 사이 숫자여야 합니다`);
      card[key] = v;
    }
    card.targets = TARGETS[raw.targets ?? 'ground'];
    if (!card.targets) throw new Error(`${who}: targets는 ground, all, building 중 하나입니다`);
    for (const key of ['area', 'flying']) {
      if (raw[key] !== undefined && typeof raw[key] !== 'boolean') throw new Error(`${who}: ${key}는 true 또는 false입니다`);
      if (raw[key]) card[key] = true;
    }
    card.rarity = raw.rarity ?? 'C';
    if (!RARITY.includes(card.rarity)) throw new Error(`${who}: rarity는 ${RARITY.join(', ')} 중 하나입니다`);
    return card;
  });
}

class CardBook {
  // edits: { 카드 id: { 항목: 값 } }, added: JSON 파일로 추가한 캐릭터 [{ id, no, name, slot, ... }]
  constructor(defaults, edits = {}, added = []) {
    this.base = new Map(defaults.cards.map((c) => [c.id, c]));
    this.added = [];
    for (const c of Array.isArray(added) ? added : []) {
      if (c && typeof c.id === 'string' && /^x\d+$/.test(c.id) && Number.isInteger(c.no) && !this.base.has(c.id)) {
        this.added.push(c);
        this.base.set(c.id, c);
      }
    }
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

  isAdded(id) {
    return this.added.some((c) => c.id === id);
  }

  // JSON 파일의 캐릭터를 넣는다. 추가했던 이름이면 새 값으로 바꾼다. 하나라도 틀리면 아무것도 넣지 않는다.
  addMany(text, slots) {
    const list = readNewCards(text, slots);
    const next = [...this.added];
    const changed = [];
    let fresh = 0;
    for (const card of list) {
      const same = [...this.base.values()].find((c) => c.name === card.name || c.unitName === card.name);
      const old = next.findIndex((c) => c.name === card.name);
      if (same && old < 0) throw new Error(`${card.name}: 이미 있는 카드 이름입니다`);
      if (old >= 0) {
        next[old] = { id: next[old].id, no: next[old].no, ...card };
        changed.push(next[old].id);
      } else {
        // 손목 장치로 보내는 카드 번호는 1바이트다. 기본 카드 번호 뒤의 빈 번호를 쓴다.
        const used = new Set([...this.base.values(), ...next].map((c) => c.no));
        const ids = new Set([...this.base.keys(), ...next.map((c) => c.id)]);
        let no = Math.max(...[...this.base.values()].filter((c) => !this.isAdded(c.id)).map((c) => c.no)) + 1;
        while (used.has(no)) no++;
        let n = 1;
        while (ids.has(`x${n}`)) n++;
        if (no > 255 || next.length >= MAX_ADDED) throw new Error(`추가한 캐릭터는 ${MAX_ADDED}명까지입니다`);
        next.push({ id: `x${n}`, no, ...card });
        fresh++;
      }
    }
    for (const id of changed) delete this.edits[id]; // 새 값이 기준이 된다
    this.added = next;
    for (const c of next) {
      this.base.set(c.id, c);
      this.map.set(c.id, this.edits[c.id] ? withValues(c, this.edits[c.id]) : c);
    }
    return { added: fresh, replaced: changed.length, changed };
  }

  remove(id) {
    if (!this.isAdded(id)) throw new Error('JSON으로 추가한 캐릭터만 지울 수 있습니다');
    this.added = this.added.filter((c) => c.id !== id);
    this.base.delete(id);
    this.map.delete(id);
    delete this.edits[id];
  }
}

module.exports = { CardBook, fields, EXAMPLE };

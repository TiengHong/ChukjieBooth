'use strict';
// 관리자 PIN. PIN과 로그인 표는 해시로만 저장한다. 5번 틀리면 그 기기를 1분 잠근다.
const crypto = require('node:crypto');

const MAX_FAILS = 5;
const LOCK_MS = 60_000;
const SESSION_MS = 7 * 24 * 3600_000;
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const scrypt = (pin, salt) => crypto.scryptSync(pin, Buffer.from(salt, 'hex'), 32);

class Auth {
  constructor(store, now = Date.now) {
    this.store = store;
    this.now = now;
    this.data = { pin: null, sessions: {}, ...store.read('auth.json', {}) };
    this.fails = new Map(); // 기기 주소 -> { count, until }
  }

  get pinSet() {
    return this.data.pin !== null;
  }

  #save() {
    for (const [key, until] of Object.entries(this.data.sessions)) if (until < this.now()) delete this.data.sessions[key];
    this.store.write('auth.json', this.data);
  }

  #open() {
    const token = crypto.randomBytes(24).toString('base64url');
    this.data.sessions[sha(token)] = this.now() + SESSION_MS;
    this.#save();
    return token;
  }

  #valid(pin) {
    if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) throw new Error('PIN은 숫자 4자리입니다');
  }

  // 처음 실행했을 때 한 번만
  setPin(pin) {
    if (this.pinSet) throw new Error('PIN이 이미 정해져 있습니다');
    this.#valid(pin);
    const salt = crypto.randomBytes(16).toString('hex');
    this.data.pin = { salt, hash: scrypt(pin, salt).toString('hex') };
    return this.#open();
  }

  lockLeft(ip) {
    return Math.max(0, Math.ceil(((this.fails.get(ip)?.until ?? 0) - this.now()) / 1000));
  }

  login(ip, pin) {
    if (!this.pinSet) throw new Error('먼저 PIN을 정하세요');
    const left = this.lockLeft(ip);
    if (left) throw new Error(`${left}초 뒤에 다시 시도하세요`);
    this.#valid(pin);
    const f = this.fails.get(ip) ?? { count: 0, until: 0 };
    if (crypto.timingSafeEqual(scrypt(pin, this.data.pin.salt), Buffer.from(this.data.pin.hash, 'hex'))) {
      this.fails.delete(ip);
      return this.#open();
    }
    f.count++;
    if (f.count >= MAX_FAILS) Object.assign(f, { count: 0, until: this.now() + LOCK_MS });
    this.fails.set(ip, f);
    throw new Error(f.until > this.now() ? `${MAX_FAILS}번 틀렸습니다. 1분 뒤에 다시 시도하세요` : `PIN이 틀렸습니다 (${f.count}/${MAX_FAILS})`);
  }

  check(token) {
    return typeof token === 'string' && (this.data.sessions[sha(token)] ?? 0) > this.now();
  }

  logout(token) {
    if (typeof token === 'string' && delete this.data.sessions[sha(token)]) this.#save();
  }
}

module.exports = { Auth };

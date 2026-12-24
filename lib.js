// Общ код за страницата и за service worker-а: данни, търсене, известия.
'use strict';

const DATA_URL = 'https://raw.githubusercontent.com/737mpp-ops/bag-scan/data/listings.json';
const DATA_CACHE = 'obyavi';
const IMG = 'https://cdn.shopify.com/s/files/1/';

// ---------- запазени неща на телефона ----------
const store = {
  open() {
    return this.db ??= new Promise((ok, no) => {
      const r = indexedDB.open('bag-scan', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
  },
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((ok, no) => {
      const tx = db.transaction('kv', mode);
      const r = fn(tx.objectStore('kv'));
      tx.oncomplete = () => ok(r.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  },
  async get(key, fallback) { return (await this.run('readonly', s => s.get(key))) ?? fallback; },
  set(key, value) { return this.run('readwrite', s => s.put(value, key)); },
};

// ---------- обяви ----------
async function loadCached() {
  const hit = await (await caches.open(DATA_CACHE)).match(DATA_URL);
  return hit ? hit.json() : null;
}

async function loadFresh() {
  const res = await fetch(DATA_URL, { cache: 'no-cache' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const copy = res.clone();
  const data = await res.json();
  if (!Array.isArray(data.items)) throw new Error('непознат формат');
  await (await caches.open(DATA_CACHE)).put(DATA_URL, copy);
  return data;
}

// Добавя към всяка обява цена в евро, текст за търсене и връзка към магазина.
function prepare(data) {
  const shops = Object.fromEntries(data.stores.map(s => [s.id, s]));
  data.shops = shops;
  for (const it of data.items) {
    const s = shops[it.s];
    const rate = data.rates[s.currency] || 1;
    it.eur = it.p / rate;
    if (it.w) it.wasEur = it.w / rate;
    it.cur = s.currency;
    it.shop = s.name;
    it.country = s.country;
    it.url = `${s.url}/products/${it.h}`;
    it.key = `${it.s}-${it.id}`;
    it.text = ' ' + fold(`${it.b} ${it.t} ${it.shop}`) + ' ';
  }
  return data;
}

// ---------- Hermès ----------
async function loadHermes() {
  const res = await fetch('data/hermes.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  data.list = Object.values(data.items);
  for (const e of data.events) e.item = data.items[e.code];
  // „Онлайн“: била е в списъка при последната проверка на този магазин.
  for (const it of data.list) {
    it.online = Object.keys(data.stores).filter(s => it.last[s] && it.last[s] === data.stores[s].checked);
    it.text = ' ' + fold(it.name) + ' ';
  }
  return data;
}

const EVENT = { model: 'Нов модел', version: 'Нова версия', color: 'Нов цвят', store: 'Вече и в' };
const HERMES_DEFAULT = { model: true, version: true, color: false };

function hermesNews(data, prefs, follow, since) {
  return data.events.filter(e => e.t > since && (prefs[e.kind] || (e.kind !== 'store' && follow.includes(e.item.family))));
}

// ---------- търсене ----------
const fold = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '');

// Марки, модели и цветове, написани на кирилица.
const CYR = {
  'ермес': 'hermes', 'хермес': 'hermes', 'шанел': 'chanel', 'луи': 'louis', 'вюитон': 'vuitton', 'витон': 'vuitton',
  'диор': 'dior', 'гучи': 'gucci', 'прада': 'prada', 'селин': 'celine', 'фенди': 'fendi', 'ботега': 'bottega',
  'венета': 'veneta', 'лоеве': 'loewe', 'гояр': 'goyard', 'баленсиага': 'balenciaga', 'живанши': 'givenchy',
  'валентино': 'valentino', 'бърбъри': 'burberry', 'клое': 'chloe', 'сен': 'saint', 'лоран': 'laurent', 'миу': 'miu',
  'биркин': 'birkin', 'кели': 'kelly', 'констанс': 'constance', 'евелин': 'evelyne', 'пикотин': 'picotin',
  'невърфул': 'neverfull', 'спиди': 'speedy', 'алма': 'alma', 'лейди': 'lady', 'седъл': 'saddle', 'багет': 'baguette',
  'кийпол': 'keepall', 'мармонт': 'marmont', 'дионисус': 'dionysus', 'джаки': 'jackie', 'бой': 'boy', 'флап': 'flap',
  'черна': 'black', 'черно': 'black', 'бяла': 'white', 'бежова': 'beige', 'кафява': 'brown', 'червена': 'red',
  'розова': 'pink', 'синя': 'blue', 'зелена': 'green', 'сива': 'gray', 'златна': 'gold', 'сребърна': 'silver',
  'мини': 'mini', 'малка': 'small', 'средна': 'medium', 'голяма': 'large', 'кожа': 'leather', 'раница': 'backpack',
  'клъч': 'clutch', 'тоут': 'tote',
};
const SAME = { black: ['black', 'noir'], noir: ['noir', 'black'], gray: ['gray', 'grey'], grey: ['grey', 'gray'], lv: ['louis vuitton'], ysl: ['saint laurent'] };

function queryWords(q) {
  return fold(q || '').split(/[\s,]+/).filter(Boolean).map(w => {
    const en = CYR[w] || w;
    return SAME[en] || [en];
  });
}

// Числата съвпадат само цели („25“ не е „2025“), думите по началото си.
function hasWord(text, w) {
  if (/^\d+$/.test(w)) return new RegExp(`(?<!\\d)${w}(?!\\d)`).test(text);
  let i = -1;
  while ((i = text.indexOf(w, i + 1)) >= 0) if (!/[a-zа-я0-9]/.test(text[i - 1])) return true;
  return false;
}

// f: { q, brands[], stores[], min, max (евро), cond, drop }
function makeFilter(f) {
  const words = queryWords(f.q);
  return it =>
    (!f.brands?.length || f.brands.includes(it.b)) &&
    (!f.stores?.length || f.stores.includes(it.s)) &&
    (!f.min || it.eur >= f.min) &&
    (!f.max || it.eur <= f.max) &&
    (!f.cond || (it.c && it.c <= f.cond)) &&
    (!f.drop || it.w) &&
    words.every(alts => alts.some(w => hasWord(it.text, w)));
}

// ---------- известия ----------
const alertName = a => [...(a.brands || []), a.q].filter(Boolean).join(' ') || 'Всички чанти';

function matchesSince(items, alert, since) {
  const ok = makeFilter(alert);
  return items.filter(it => it.f > since && ok(it));
}

const canNotify = () => typeof Notification !== 'undefined' && Notification.permission === 'granted';

async function notifyHermes(data, registration) {
  const told = await store.get('toldHermes', data.since);
  const prefs = await store.get('hermes', HERMES_DEFAULT);
  const fresh = hermesNews(data, prefs, await store.get('follow', []), told);
  await store.set('toldHermes', data.updated);
  if (!fresh.length || !canNotify()) return;
  const names = [...new Set(fresh.map(e => e.item.name))];
  await registration.showNotification(`Hermès: ${EVENT[fresh[0].kind].toLowerCase()}`, {
    body: names.slice(0, 4).join(', ') + (names.length > 4 ? ` и още ${names.length - 4}` : ''),
    icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: 'hermes', data: { url: '#/' },
  });
}

// Показва известие за чантите втора употреба, за които още не е казано.
async function notifyNew(data, registration) {
  const alerts = await store.get('alerts', []);
  const told = await store.get('told', {});
  const found = [];
  for (const a of alerts) {
    const m = matchesSince(data.items, a, Math.max(told[a.id] || 0, a.seen));
    if (m.length) found.push([a, m]);
    told[a.id] = data.updated;
  }
  await store.set('told', told);
  if (!canNotify()) return;
  for (const [a, m] of found) {
    const best = m[0];
    await registration.showNotification(
      m.length === 1 ? `Нова чанта: ${alertName(a)}` : `${m.length} нови чанти: ${alertName(a)}`, {
        body: `${best.b} ${best.t}, ${Math.round(best.eur)} €` + (m.length > 1 ? ' и други' : ''),
        icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', image: IMG + best.i + '?width=600',
        tag: 'alert-' + a.id, data: { url: m.length === 1 ? `#/b/${best.key}` : `#/alert/${a.id}` },
      });
  }
}

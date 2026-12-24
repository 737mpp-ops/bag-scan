'use strict';

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ico = id => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
const link = (url, cls, text) => `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${text}</a>`;

const HERMES = 'https://www.hermes.com/';
const CUR = { EUR: '€', USD: '$', GBP: '£', AUD: 'A$', CAD: 'C$' };
const CONDITION = ['', 'Нова', 'Отлично', 'Много добро', 'Добро', 'Със следи от носене'];
const COUNTRY = { US: 'САЩ', GB: 'Великобритания', AU: 'Австралия', CA: 'Канада' };
const COLOR = { beige: 'Бежов / естествен', black: 'Черен', red: 'Червен', brown: 'Кафяв', grey: 'Сив', white: 'Бял', blue: 'Син',
  green: 'Зелен', yellow: 'Жълт', orange: 'Оранжев', pink: 'Розов', purple: 'Лилав', multi: 'Многоцветен' };
const SORTS = { new: 'Най-нови', cheap: 'Най-евтини', dear: 'Най-скъпи' };
const NO_FILTER = { q: '', brands: [], stores: [], min: 0, max: 0, cond: 0, drop: false, sort: 'new' };
const PAGE = 40;

const S = {
  hermes: null, soon: null, data: null, error: false, offline: false,
  filter: { ...NO_FILTER }, shown: PAGE, scroll: {}, hq: '', hstore: '',
  favs: {}, follow: [], alerts: [], prefs: { ...HERMES_DEFAULT }, currency: 'EUR', seenHermes: 0, lastVisit: 0, installDismissed: false,
};
let installEvent = null;

// ---------- форматиране ----------
const sum = (n, cur) => `${Math.round(n).toLocaleString('bg-BG', { useGrouping: 'always' })} ${CUR[cur]}`;
const money = eur => sum(eur * (S.data?.rates[S.currency] || 1), S.currency);
const plural = (n, one, many) => `${n.toLocaleString('bg-BG')} ${n === 1 ? one : many}`;
const day = t => new Date(t * 1000).toLocaleDateString('bg-BG', { day: 'numeric', month: 'long' });

function ago(t) {
  const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60));
  if (m < 60) return `преди ${Math.max(1, m)} мин`;
  if (m < 60 * 24) return `преди ${Math.round(m / 60)} ч`;
  const d = Math.round(m / 1440);
  return d === 1 ? 'вчера' : d < 31 ? `преди ${d} дни` : day(t);
}

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), 3200);
}

// ---------- общи части ----------
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const head = (title, right = '') => `<header class="head"><button class="icon" data-act="back" aria-label="Назад">${ico('back')}</button><h1>${title}</h1>${right}</header>`;
const plainHead = title => `<header class="plain-head"><h1>${title}</h1></header>`;
const gear = () => `<a class="icon" href="#/settings" aria-label="Настройки">${ico('gear')}</a>`;

function installSteps() {
  if (isApple) return `<ol><li>Натисни бутона за споделяне (квадратче със стрелка нагоре).</li><li>Избери „Към началния екран“ (Add to Home Screen).</li><li>Натисни „Добави“.</li></ol>`;
  return `<ol><li>Отвори менюто на Chrome (трите точки горе вдясно).</li><li>Избери „Добавяне към началния екран“ или „Инсталиране“.</li><li>Потвърди с „Инсталиране“.</li></ol>`;
}

function installCard() {
  if (standalone() || S.installDismissed) return '';
  return `<section class="note install"><strong>Сложи Bag Scan на телефона си</strong>
    ${installEvent ? '<p>Отваря се като всяко друго приложение, без магазин.</p>' : installSteps()}
    <div class="btns">${installEvent ? '<button class="btn main" data-act="install">Инсталирай</button>' : ''}<button class="btn" data-act="install-no">Скрий</button></div></section>`;
}

function empty(title, text, action = '') {
  return `<div class="empty"><strong>${title}</strong><p class="soft">${text}</p>${action}</div>`;
}

function shopWaiting() {
  if (!S.error) return `<div class="empty"><p class="soft">Зареждам обявите…</p></div>`;
  return empty('Обявите не се заредиха', navigator.onLine ? 'Списъкът още не е наличен. Опитай пак след малко.' : 'Няма интернет. Провери връзката и опитай пак.',
    '<button class="btn main" data-act="reload">Опитай пак</button>');
}

// ---------- екран Hermès ----------
function hermesPrices(items) {
  const by = {};
  for (const it of items) for (const s of it.online.length ? it.online : Object.keys(it.price)) {
    const cur = S.hermes.stores[s].currency;
    (by[cur] ??= []).push(it.price[s]);
  }
  return ['EUR', 'GBP'].filter(c => by[c]).map(c => {
    const a = Math.min(...by[c]), b = Math.max(...by[c]);
    return a === b ? sum(a, c) : `${Math.round(a).toLocaleString('bg-BG', { useGrouping: 'always' })}–${sum(b, c)}`;
  });
}

function hermesGroups() {
  const words = queryWords(S.hq);
  const groups = {};
  for (const it of S.hermes.list) {
    if (S.hstore ? !it.online.includes(S.hstore) : !it.online.length) continue;
    if (!words.every(alts => alts.some(w => hasWord(it.text, w)))) continue;
    (groups[it.name] ??= []).push(it);
  }
  return Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
}

const dots = items => `<span class="dots">${[...new Set(items.map(i => i.color))].map(c => `<span class="dot c-${esc(c)}" title="${COLOR[c] || ''}"></span>`).join('')}</span>`;

function hermesList() {
  const groups = hermesGroups();
  if (!groups.length) return empty('Няма такъв модел онлайн', 'Опитай с по-кратко име или с друг магазин.');
  return `<ul class="list">${groups.map(([name, items]) => `<li><a class="model" href="#/h/${encodeURIComponent(name)}">
    <span class="line"><strong>${esc(name)}</strong><span class="num">${hermesPrices(items)[0]}</span></span>${dots(items)}
    <span class="soft small">${plural(items.length, 'вариант', 'варианта')} · ${[...new Set(items.flatMap(i => i.online))].map(s => S.hermes.stores[s].name).join(', ')}</span></a></li>`).join('')}</ul>`;
}

function eventRow(e) {
  const where = S.hermes.stores[e.store].name;
  return `<li><a class="event" href="#/h/${encodeURIComponent(e.item.name)}"><span class="grow"><strong>${esc(e.item.name)}</strong>
    <span class="soft small">${COLOR[e.item.color] || ''} · ${where} · ${ago(e.t)}</span></span><span class="tag">${e.kind === 'store' ? 'Вече и тук' : EVENT[e.kind]}</span></a></li>`;
}

function homeScreen() {
  const h = S.hermes;
  if (!h) return `<header class="top"><div class="row"><h1 class="wordmark">Bag Scan</h1>${gear()}</div></header>
    ${S.hermesError ? empty('Списъкът на Hermès не се зареди', 'Провери интернета и опитай пак.', '<button class="btn main" data-act="reload">Опитай пак</button>') : '<div class="empty"><p class="soft">Зареждам…</p></div>'}`;
  const events = h.events.slice(0, 12);
  const news = (S.data?.news || []).slice(0, 5);
  return `<header class="top"><div class="row"><h1 class="wordmark">Bag Scan</h1>${gear()}</div>
      <span class="small">Hermès в Европа, проверено ${ago(h.updated)}</span></header>
    ${installCard()}
    <h2>Ново в магазините</h2>
    ${events.length ? `<ul class="list">${events.map(eventRow).join('')}</ul>`
      : `<div class="note"><strong>Още няма нов модел</strong><br><span class="soft">Следя от ${day(h.since)}. Щом в онлайн магазините се появи модел, който го няма в списъка долу, ще излезе тук.</span></div>`}
    ${S.soon ? `<h2>Очаква се</h2><p class="section-note">Показани на ревютата, още не са видени в онлайн магазините.</p>
      <div class="soon">${S.soon.models.filter(m => !h.list.some(i => fold(i.name).startsWith(fold(m.name)))).map(m => link(S.soon.sources[m.src].url, '', `<strong>${esc(m.name)}</strong><span class="soft">${esc(m.text)}</span>`)).join('')}</div>
      <p class="section-note">Източник: PurseBop. Докосни модел за статията със снимки.</p>` : ''}
    ${news.length ? `<h2>Новини за Hermès</h2><ul class="list">${news.map(n => `<li>${link(n.url, '', `<strong lang="en">${esc(n.title)}</strong><span class="soft small">${esc(n.source)} · ${ago(n.t)}</span>`)}</li>`).join('')}</ul>` : ''}
    <h2>Сега онлайн</h2>
    <input class="filterfield" id="hq" type="search" value="${esc(S.hq)}" placeholder="Модел, например Evelyne или Плюм" aria-label="Търси модел на Hermès" autocomplete="off">
    <div class="chips" role="group" aria-label="Магазин">
      <button class="chip" data-act="hstore" data-v="" aria-pressed="${!S.hstore}">Всички</button>
      ${Object.entries(h.stores).map(([id, s]) => `<button class="chip" data-act="hstore" data-v="${id}" aria-pressed="${S.hstore === id}">${s.name}</button>`).join('')}</div>
    <div id="hlist">${hermesList()}</div>`;
}

function modelScreen(name) {
  const h = S.hermes;
  if (!h) return head('Hermès') + '<div class="empty"><p class="soft">Зареждам…</p></div>';
  const items = h.list.filter(i => i.name === name).sort((a, b) => b.online.length - a.online.length);
  if (!items.length) return head('Hermès') + empty('Няма такъв модел', 'Може да е преименуван.', '<a class="btn main" href="#/">Към всички модели</a>');
  const fam = items[0].family;
  const on = S.follow.includes(fam);
  // Втора употреба: думите от името без размера.
  const q = name.replace(/Hermès|\bI+\b|\b(mini|slim|PM|GM|MM)\b|[-–]|\b\d{1,2}\b/g, ' ').replace(/\s+/g, ' ').trim();
  const used = S.data && q ? S.data.items.filter(makeFilter({ q, brands: ['Hermès'] })).sort((a, b) => a.eur - b.eur) : [];
  return `<div class="page">${head(esc(name))}
    <p class="soft">${hermesPrices(items).join(' · ')}</p>
    <button class="btn ${on ? '' : 'main'} wide" data-act="follow" data-v="${esc(fam)}" aria-pressed="${on}">${ico('bell')}${on ? 'Следиш този модел' : 'Кажи ми при нов цвят или размер'}</button>
    <h2>Варианти</h2>
    <ul class="list">${items.map(it => {
      const stores = it.online.length ? it.online : Object.keys(it.price);
      return `<li><span class="dot c-${esc(it.color)}"></span><span class="grow"><strong>${COLOR[it.color] || 'Цвят без име'}</strong><span class="soft small">${esc(it.code)}${it.online.length ? '' : ' · сега не е онлайн'}</span></span>
        <span class="small">${stores.map(s => link(HERMES + it.url[s], 'num', `${h.stores[s].name} ${sum(it.price[s], h.stores[s].currency)}`)).join('<br>')}</span></li>`;
    }).join('')}</ul>
    <p class="section-note"><br>Цвят и цена според списъка на магазина. Снимките са на страницата на Hermès: докосни цената.</p>
    ${used.length ? `<h2>Втора употреба</h2><p class="soft">${plural(used.length, 'обява', 'обяви')} от ${money(used[0].eur)} до ${money(used.at(-1).eur)}</p>
      <button class="btn wide" data-act="used" data-v="${esc(q)}">Виж обявите</button>` : ''}</div>`;
}

// ---------- втора употреба ----------
function results() {
  const f = S.filter;
  const list = S.data.items.filter(makeFilter(f));
  if (f.sort === 'cheap') list.sort((a, b) => a.eur - b.eur);
  if (f.sort === 'dear') list.sort((a, b) => b.eur - a.eur);
  return list;
}

function priceHtml(it) {
  if (!it.wasEur) return `<span class="price">${money(it.eur)}</span>`;
  return `<span class="price cut">${money(it.eur)} <s>${money(it.wasEur)}</s></span>`;
}

function card(it) {
  const fav = !!S.favs[it.key];
  const isNew = S.lastVisit && it.f > S.lastVisit;
  return `<article class="item"><a href="#/b/${esc(it.key)}">
    <img class="pic" src="${esc(IMG + it.i)}?width=400" alt="" loading="lazy" decoding="async">
    ${isNew ? '<span class="new">Нова</span>' : ''}
    <span class="brand">${esc(it.b)}</span><span class="title" lang="en">${esc(it.t)}</span>${priceHtml(it)}
    <span class="meta">${esc(it.shop)}</span></a>
    <button class="heart" data-act="fav" data-v="${esc(it.key)}" aria-pressed="${fav}" aria-label="${fav ? 'Махни от любими' : 'Добави в любими'}">${ico('heart')}</button></article>`;
}

const grid = list => `<div class="grid">${list.map(card).join('')}</div>`;
const activeFilters = f => (f.stores.length > 0) + (f.min > 0 || f.max > 0) + (f.cond > 0) + !!f.drop;

function topBrands(n) {
  const c = {};
  for (const it of S.data.items) c[it.b] = (c[it.b] || 0) + 1;
  return Object.keys(c).sort((a, b) => (b === 'Hermès') - (a === 'Hermès') || c[b] - c[a]).slice(0, n);
}

function resultsHtml() {
  const list = results();
  const f = S.filter;
  const canWatch = f.q || f.brands.length || f.min || f.max || f.stores.length;
  return `<div class="bar"><span class="soft small">${plural(list.length, 'чанта', 'чанти')}</span>
      <select id="sort" aria-label="Подреждане">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${f.sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    ${canWatch ? `<p><button class="btn wide" data-act="watch">${ico('bell')}Извести ме за нова такава</button></p>` : ''}
    ${list.length ? grid(list.slice(0, S.shown)) + (list.length > S.shown ? '<div id="more" class="empty"><p class="soft">Зареждам още…</p></div>' : '')
      : empty('Няма такава чанта в момента', 'Махни част от филтрите или си направи известие, за да разбереш, щом се появи.', '<button class="btn" data-act="clear">Изчисти филтрите</button>')}`;
}

function shopScreen() {
  const d = S.data, f = S.filter;
  if (!d) return plainHead('Втора употреба') + shopWaiting();
  const brands = [...new Set([...f.brands, ...topBrands(12)])];
  const n = activeFilters(f);
  return `<header class="top"><div class="row"><h1>Втора употреба</h1><span class="small">${S.offline ? 'без интернет, ' : ''}обновено ${ago(d.updated)}</span></div>
      <div class="search"><label>${ico('search')}<input id="q" type="search" value="${esc(f.q)}" placeholder="Модел, марка, цвят" aria-label="Търсене" autocomplete="off" enterkeyhint="search"></label>
      <a class="btn" href="#/filter">Филтри${n ? ` ${n}` : ''}</a></div></header>
    <div class="sticky"><div class="chips" role="group" aria-label="Марки">${brands.map(b => `<button class="chip" data-act="brand" data-v="${esc(b)}" aria-pressed="${f.brands.includes(b)}">${esc(b)}</button>`).join('')}</div></div>
    <div id="results">${resultsHtml()}</div>`;
}

function filterScreen() {
  const f = S.filter;
  if (!S.data) return head('Филтри') + shopWaiting();
  const chips = (act, rows, isOn) => `<div class="chips wrap">${rows.map(([v, t]) => `<button type="button" class="chip" data-act="${act}" data-v="${esc(v)}" aria-pressed="${isOn(v)}">${esc(t)}</button>`).join('')}</div>`;
  return `<div class="page">${head('Филтри', '<button class="btn" data-act="clear">Изчисти</button>')}
    <fieldset><legend>Цена в евро</legend><div class="two">
      <label class="field"><span class="soft small">От</span><input id="min" inputmode="numeric" value="${f.min || ''}" placeholder="0"></label>
      <label class="field"><span class="soft small">До</span><input id="max" inputmode="numeric" value="${f.max || ''}" placeholder="без граница"></label></div></fieldset>
    <fieldset><legend>Състояние</legend>${chips('cond', [[0, 'Всяко'], [1, 'Само нови'], [2, 'Поне отлично'], [3, 'Поне много добро']], v => f.cond === v)}</fieldset>
    <fieldset><legend>Цена надолу</legend>${chips('drop', [['1', 'Само поевтинели']], () => f.drop)}</fieldset>
    <fieldset><legend>Магазин</legend>${chips('shop', S.data.stores.map(s => [s.id, s.name]), v => f.stores.includes(v))}</fieldset>
    <fieldset><legend>Марка</legend>${chips('brand', topBrands(99).sort((a, b) => a.localeCompare(b)).map(b => [b, b]), v => f.brands.includes(v))}</fieldset>
    <div class="foot"><button class="btn main" data-act="back" id="show">Покажи ${plural(results().length, 'чанта', 'чанти')}</button></div></div>`;
}

// Модели, по които се сравняват цените.
const MODELS = ['birkin 25', 'birkin 30', 'birkin 35', 'kelly 25', 'kelly 28', 'kelly 32', 'constance 18', 'constance 24', 'picotin 18', 'picotin 22',
  'evelyne', 'garden party', 'herbag', 'lindy', 'bolide', 'halzan', 'jypsiere', 'roulis', 'neverfull', 'speedy', 'alma', 'keepall', 'onthego',
  'pochette metis', 'capucines', 'twist', 'noe', 'multi pochette', 'dauphine', 'coussin', 'loop', 'artsy', 'favorite', 'classic flap', 'double flap',
  'wallet on chain', 'reissue', 'gabrielle', 'boy', 'deauville', 'vanity', 'lady dior', 'saddle', 'book tote', 'bobby', 'montaigne', 'diorama', 'caro',
  'marmont', 'dionysus', 'jackie', 'horsebit 1955', 'ophidia', 'soho', 'bamboo', 'galleria', 're edition', 'cleo', 'loulou', 'kate', 'niki', 'sunset',
  'lou camera', 'le 5', 'icare', 'sac de jour', 'triomphe', 'luggage', 'belt', 'box', 'phantom', 'baguette', 'peekaboo', 'first', 'by the way', 'jodie',
  'cassette', 'pouch', 'andiamo', 'arco', 'puzzle', 'hammock', 'flamenco', 'gate', 'saint louis', 'anjou', 'artois', 'city', 'hourglass', 'antigona', 'rockstud'];

function similar(it) {
  const model = MODELS.find(m => makeFilter({ q: m })(it));
  if (!model) return null;
  const ok = makeFilter({ q: model, brands: [it.b] });
  const list = S.data.items.filter(x => ok(x) && x.key !== it.key).sort((a, b) => a.eur - b.eur);
  return { model, list };
}

function priceRange(it, sim) {
  if (!sim || sim.list.length < 6) return '';
  const p = sim.list.map(x => x.eur);
  const at = q => p[Math.round((p.length - 1) * q)];
  const lo = Math.min(at(0), it.eur), hi = Math.max(at(.95), it.eur);
  if (hi <= lo) return '';
  const x = v => 8 + 284 * (Math.min(v, hi) - lo) / (hi - lo);
  const word = it.eur < at(.25) ? 'по-евтина от повечето' : it.eur > at(.75) ? 'по-скъпа от повечето' : 'около обичайната цена';
  return `<section class="range"><strong>Тази е ${word}</strong><br><span class="soft small">Сравнена с ${plural(p.length, 'друга', 'други')} ${esc(it.b)} „${esc(sim.model)}“ от всички магазини. Половината струват от ${money(at(.25))} до ${money(at(.75))}.</span>
    <svg viewBox="0 0 300 26" aria-hidden="true"><rect class="track" x="0" y="10" width="300" height="6" rx="3"/><rect class="mid" x="${x(at(.25))}" y="10" width="${Math.max(3, x(at(.75)) - x(at(.25)))}" height="6" rx="3"/><circle class="dot" cx="${x(it.eur)}" cy="13" r="8"/></svg>
    <div class="ends"><span>${money(lo)}</span><span>${money(hi)}</span></div></section>`;
}

function bagScreen(key) {
  if (!S.data) return head('') + shopWaiting();
  const live = S.data.items.find(i => i.key === key);
  const it = live || S.favs[key];
  if (!it) return head('') + empty('Тази чанта вече я няма', 'Най-вероятно е продадена.', '<a class="btn main" href="#/shop">Към всички чанти</a>');
  const sim = live && similar(it);
  const fav = !!S.favs[key];
  return `${head('', `<button class="icon" data-act="share" data-v="${esc(key)}" aria-label="Сподели">${ico('share')}</button>`)}
    <div class="detail"><img class="pic" src="${esc(IMG + it.i)}?width=1000" alt="${esc(it.b + ' ' + it.t)}">
    <div><h1><span>${esc(it.b)}</span> <span lang="en">${esc(it.t)}</span></h1>
      <p>${priceHtml(it)}${it.cur !== S.currency ? `<span class="soft small">В магазина: ${sum(it.p, it.cur)}</span>` : ''}</p>
      ${live ? '' : '<div class="note"><strong>Вече я няма в списъка.</strong> Може да е продадена. Провери в магазина.</div>'}
      <div class="btns">${link(it.url, 'btn main', `Виж в ${esc(it.shop)}`)}
        <button class="btn" data-act="fav" data-v="${esc(key)}" aria-pressed="${fav}">${ico('heart')}${fav ? 'В любими' : 'Запази'}</button></div>
      ${priceRange(it, sim)}
      <dl>${it.c ? `<div><dt>Състояние</dt><dd>${CONDITION[it.c]}</dd></div>` : ''}
        <div><dt>Магазин</dt><dd>${esc(it.shop)}, ${COUNTRY[it.country]}</dd></div>
        <div><dt>Обявена</dt><dd>${ago(it.f)}</dd></div></dl>
      <p class="soft small">Магазинът е извън ЕС. Към цената може да се добавят доставка, мито и ДДС.</p></div></div>
    ${sim?.list.length ? `<h2>Подобни, от най-евтината</h2>${grid(sim.list.slice(0, 8))}` : ''}`;
}

// ---------- известия ----------
const freshFor = a => S.data ? matchesSince(S.data.items, a, a.seen) : [];
const freshHermes = () => S.hermes ? hermesNews(S.hermes, S.prefs, S.follow, S.seenHermes) : [];

function alertText(a) {
  const range = a.min && a.max ? `${a.min}–${a.max} €` : a.max ? `до ${a.max} €` : a.min ? `над ${a.min} €` : 'всяка цена';
  return range + (a.stores?.length ? `, ${plural(a.stores.length, 'магазин', 'магазина')}` : '');
}

function pushNote() {
  if (typeof Notification !== 'undefined' && Notification.permission === 'default' && (!isApple || standalone()))
    return `<div class="note"><strong>Разреши известията на телефона</strong><p class="soft">Иначе новото ще се вижда само в приложението.</p><button class="btn main" data-act="permit">Разреши</button></div>`;
  return '';
}

function alertsScreen() {
  const sw = (k, t, sub) => `<li><label class="switch"><span class="grow"><strong>${t}</strong><span class="soft small">${sub}</span></span><input type="checkbox" role="switch" data-pref="${k}" ${S.prefs[k] ? 'checked' : ''}></label></li>`;
  const names = f => S.hermes?.list.find(i => i.family === f)?.name || f;
  return `<div class="page">${plainHead('Известия')}${pushNote()}
    <h2>Hermès</h2><ul class="list">${sw('model', 'Нови модели', 'Модел, който досега го е нямало онлайн')}${sw('version', 'Нови размери и версии', 'Познат модел в нова изработка')}${sw('color', 'Нови цветове', 'На всички модели; идват често')}</ul>
    <p class="section-note"><br>Проверяваме три пъти на ден. Чантите, които свършват за минути, се хващат по-добре с ${link('https://baguseek.com/hermes/online-store-bag-restock-alerts', '', 'безплатните имейли на BagUSeek')}.</p>
    ${S.follow.length ? `<h2>Следени модели</h2><ul class="list">${S.follow.map(f => `<li><span class="grow"><strong>${esc(names(f))}</strong></span><button class="btn" data-act="follow" data-v="${esc(f)}">Махни</button></li>`).join('')}</ul>` : ''}
    <h2>Втора употреба</h2>
    ${S.alerts.length ? `<ul class="list">${S.alerts.map(a => { const n = freshFor(a).length; return `<li><a href="#/alert/${a.id}"><strong>${esc(alertName(a))}</strong><span class="soft small">${alertText(a)}</span></a>${n ? `<span class="count">${plural(n, 'нова', 'нови')}</span>` : ''}</li>`; }).join('')}</ul>`
      : '<p class="soft">Избери марка, модел и цена. Щом магазин пусне такава чанта, ще я видиш тук.</p>'}
    <div class="btns"><a class="btn main" href="#/alert/new">Ново известие</a></div></div>`;
}

function alertForm(a) {
  return `<div class="page">${head(a.id ? 'Промени известието' : 'Ново известие')}
    <form id="alert-form" data-id="${a.id || ''}">
      <label class="field"><span>Марка</span><select name="brand"><option value="">Всички марки</option>${S.data ? topBrands(99).sort((x, y) => x.localeCompare(y)).map(b => `<option ${a.brands?.[0] === b ? 'selected' : ''}>${esc(b)}</option>`).join('') : ''}</select></label>
      <label class="field"><span>Модел, размер или цвят</span><input name="q" value="${esc(a.q)}" placeholder="Например Kelly 28 или Биркин 25" autocomplete="off"></label>
      <div class="two"><label class="field"><span>Цена от, €</span><input name="min" inputmode="numeric" value="${a.min || ''}"></label>
        <label class="field"><span>Цена до, €</span><input name="max" inputmode="numeric" value="${a.max || ''}"></label></div>
      <p class="soft" id="alert-count"></p>
      <button class="btn main wide">Запази</button>
      ${a.id ? `<p><br><button type="button" class="btn wide" data-act="alert-del" data-v="${a.id}">Изтрий известието</button></p>` : ''}</form></div>`;
}

function alertScreen(id) {
  if (id === 'new') return alertForm(S.draft || {});
  const a = S.alerts.find(x => x.id === id);
  if (!a) return head('Известие') + empty('Това известие е изтрито', '', '<a class="btn main" href="#/alerts">Към известията</a>');
  if (!S.data) return head(esc(alertName(a))) + shopWaiting();
  const fresh = freshFor(a), ok = makeFilter(a);
  const rest = S.data.items.filter(it => it.f <= a.seen && ok(it));
  S.viewing = a;
  return `${head(esc(alertName(a)), `<a class="btn" href="#/alert-edit/${a.id}">Промени</a>`)}
    <p class="soft">${alertText(a)}</p>
    ${fresh.length ? `<h2>Нови</h2>${grid(fresh.slice(0, 60))}` : '<p>Няма нови от последния път.</p>'}
    ${rest.length ? `<h2>По-стари, които отговарят</h2>${grid(rest.slice(0, 60))}` : ''}`;
}

function favScreen() {
  const list = Object.values(S.favs).sort((a, b) => b.added - a.added);
  return `${plainHead('Любими')}${list.length ? grid(list.map(f => S.data?.items.find(i => i.key === f.key) || f))
    : empty('Още нямаш любими', 'Докосни сърцето на чанта и тя ще остане тук, дори магазинът да я махне.', '<a class="btn main" href="#/shop">Разгледай чантите</a>')}`;
}

function settingsScreen() {
  const d = S.data;
  return `<div class="page">${head('Настройки')}
    <label class="field"><span>Валута за чантите втора употреба</span><select id="currency">${['EUR', 'USD', 'GBP'].map(c => `<option value="${c}" ${S.currency === c ? 'selected' : ''}>${{ EUR: 'Евро (€)', USD: 'Щатски долар ($)', GBP: 'Британска лира (£)' }[c]}</option>`).join('')}</select></label>
    ${standalone() ? '' : `<h2>Инсталиране</h2><div class="note">${installEvent ? '<p>Приложението може да се сложи на този телефон.</p><button class="btn main" data-act="install">Инсталирай</button>' : installSteps()}</div>`}
    <h2>Как идват известията</h2><div class="note">
      <p><strong>В приложението:</strong> при всяко отваряне виждаш новото от последния път.</p>
      <p><strong>Android:</strong> инсталираното приложение проверява и само, но Chrome решава кога, обикновено до веднъж на ден.</p>
      <p><strong>iPhone:</strong> iOS не позволява такава проверка на заден план.</p>
      <p><strong>Имейл и телефон чрез GitHub:</strong> при нов модел на Hermès собственикът на приложението получава съобщение от GitHub. С приложението GitHub на телефона то идва като известие, и на iPhone.</p></div>
    <h2>Откъде са данните</h2><div class="note"><p><strong>Hermès:</strong> списъкът с дамски чанти на онлайн магазините в ${S.hermes ? Object.values(S.hermes.stores).map(s => s.name).join(', ') : 'Европа'}, проверяван три пъти на ден, около часовете, в които обикновено пускат нови чанти. Белгия, Италия и Полша предлагат почти същото като Нидерландия. „Нов“ значи, че не сме го виждали при предишните проверки.</p>
      <p>Birkin, Kelly и Constance почти никога не се пускат онлайн. Те се продават в бутиците.</p>
      <p>${link(HERMES + 'nl/en/category/women/bags-and-small-leather-goods/bags-and-clutches/', '', 'Отвори чантите в сайта на Hermès')}</p></div>
    ${d ? `<ul class="list">${d.stores.map(s => `<li>${link(s.url, 'grow', `<strong>${esc(s.name)}</strong><span class="soft small">${COUNTRY[s.country]}${s.error ? (s.checked ? `, не отговаря от ${ago(s.checked).replace('преди ', '')}` : ', не отговаря') : ''}</span>`)}<span class="soft num">${s.count}</span></li>`).join('')}</ul>
      <p class="section-note"><br>Обновяват се на около два часа. Показват се най-новите до 900 чанти от всеки магазин.</p>` : ''}
    <p class="section-note">Bag Scan не продава чанти и не е свързано с Hermès или с магазините. Купуваш направо от магазина. Любимите и известията ти се пазят само на този телефон.</p></div>`;
}

// ---------- навигация ----------
const SCREENS = {
  '': [homeScreen, 'home'], h: [modelScreen, 'home'], shop: [shopScreen, 'shop'], filter: [filterScreen, 'shop'], b: [bagScreen, 'shop'],
  alerts: [alertsScreen, 'alerts'], alert: [alertScreen, 'alerts'], 'alert-edit': [id => alertForm(S.alerts.find(a => a.id === id) || {}), 'alerts'],
  fav: [favScreen, 'fav'], settings: [settingsScreen, 'home'],
};
let route = null;
const readRoute = () => { const [, name = '', arg = ''] = (location.hash || '#/').split('/'); return { name: SCREENS[name] ? name : '', arg: decodeURIComponent(arg), hash: location.hash || '#/' }; };

function render(keepScroll) {
  const r = readRoute();
  const moved = !route || route.hash !== r.hash;
  if (moved && route) S.scroll[route.hash] = lastY;
  if (moved && S.viewing) { markSeen(S.viewing); S.viewing = null; }
  const y = moved ? S.scroll[r.hash] || 0 : keepScroll ? scrollY : 0;
  route = r;
  const [screen, tab] = SCREENS[r.name];
  view.innerHTML = screen(r.arg);
  for (const a of document.querySelectorAll('#tabs a')) a.toggleAttribute('aria-current', a.dataset.tab === tab);
  watchMore();
  if (r.name.startsWith('alert')) countAlert();
  scrollTo(0, y);
  lastY = y;
  if (r.name === '' && S.hermes) seeHermes();
  badge();
}

let lastY = 0;
addEventListener('scroll', () => { lastY = scrollY; }, { passive: true });
addEventListener('hashchange', () => { render(); if (!S.scroll[route.hash]) view.focus({ preventScroll: true }); });

let observer;
function watchMore() {
  observer?.disconnect();
  const el = $('#more');
  if (!el) return;
  observer = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    const list = results();
    $('#results .grid').insertAdjacentHTML('beforeend', list.slice(S.shown, S.shown + PAGE).map(card).join(''));
    S.shown += PAGE;
    if (S.shown >= list.length) el.remove(); else watchMore();
  }, { rootMargin: '800px' });
  observer.observe(el);
}

function refreshResults() {
  S.shown = PAGE;
  store.set('filter', S.filter);
  const el = $('#results');
  if (el) { el.innerHTML = resultsHtml(); watchMore(); }
  const show = $('#show');
  if (show) show.textContent = `Покажи ${plural(results().length, 'чанта', 'чанти')}`;
}

function badge() {
  const n = freshHermes().length + S.alerts.reduce((s, a) => s + freshFor(a).length, 0);
  const b = $('#alerts-badge');
  b.hidden = !n;
  b.textContent = n > 99 ? '99+' : n;
  if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

function seeHermes() {
  if (S.seenHermes >= S.hermes.updated) return;
  S.seenHermes = S.hermes.updated;
  store.set('seenHermes', S.seenHermes);
}

function markSeen(a) {
  if (!S.data || !S.alerts.includes(a)) return;
  a.seen = S.data.updated;
  store.set('alerts', S.alerts);
}

// ---------- действия ----------
const toggle = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];
const number = s => Math.max(0, parseInt(String(s).replace(/\D/g, ''), 10) || 0);
const press = (btn, on) => btn.setAttribute('aria-pressed', on);

async function askPermission() {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission === 'default') await Notification.requestPermission();
  await registerBackground();
}

async function registerBackground() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if (reg.periodicSync && Notification.permission === 'granted') await reg.periodicSync.register('novi-chanti', { minInterval: 6 * 3600 * 1000 });
  } catch { /* Chrome го позволява само на инсталирано приложение */ }
}

const ACTIONS = {
  back() { if (history.length > 1) history.back(); else location.hash = '#/'; },
  reload() { S.error = S.hermesError = false; render(true); load(); },
  hstore(v) { S.hstore = v; render(true); },
  used(v) { S.filter = { ...NO_FILTER, q: v, brands: ['Hermès'] }; S.shown = PAGE; store.set('filter', S.filter); S.scroll['#/shop'] = 0; location.hash = '#/shop'; },
  async follow(v) {
    S.follow = toggle(S.follow, v);
    await store.set('follow', S.follow);
    render(true);
    toast(S.follow.includes(v) ? 'Моделът се следи' : 'Моделът вече не се следи');
    if (S.follow.includes(v)) askPermission();
  },
  brand(v, btn) { S.filter.brands = toggle(S.filter.brands, v); press(btn, S.filter.brands.includes(v)); refreshResults(); },
  shop(v, btn) { S.filter.stores = toggle(S.filter.stores, v); press(btn, S.filter.stores.includes(v)); refreshResults(); },
  cond(v, btn) { S.filter.cond = +v; for (const b of btn.parentNode.children) press(b, b === btn); refreshResults(); },
  drop(v, btn) { S.filter.drop = !S.filter.drop; press(btn, S.filter.drop); refreshResults(); },
  clear() { S.filter = { ...NO_FILTER, sort: S.filter.sort }; refreshResults(); render(); },
  async fav(v, btn) {
    if (S.favs[v]) delete S.favs[v];
    else { const it = S.data?.items.find(i => i.key === v); if (!it) return; S.favs[v] = { ...it, added: Date.now() }; }
    await store.set('favs', S.favs);
    const on = !!S.favs[v];
    toast(on ? 'Запазена в любими' : 'Махната от любими');
    if (route.name === 'fav') return render(true);
    press(btn, on);
    if (btn.classList.contains('heart')) btn.setAttribute('aria-label', on ? 'Махни от любими' : 'Добави в любими');
    else btn.lastChild.textContent = on ? 'В любими' : 'Запази';
  },
  async share(v) {
    const it = S.data?.items.find(i => i.key === v) || S.favs[v];
    if (!it) return;
    try {
      if (navigator.share) await navigator.share({ title: `${it.b} ${it.t}`, url: it.url });
      else { await navigator.clipboard.writeText(it.url); toast('Връзката е копирана'); }
    } catch (e) { if (e.name !== 'AbortError') toast('Споделянето не се получи'); }
  },
  watch() { const { q, brands, stores, min, max } = S.filter; S.draft = { q, brands: [...brands], stores: [...stores], min, max }; location.hash = '#/alert/new'; },
  async 'alert-del'(v) { S.alerts = S.alerts.filter(a => a.id !== v); await store.set('alerts', S.alerts); toast('Известието е изтрито'); location.hash = '#/alerts'; },
  async permit() { await askPermission(); render(true); if (Notification.permission === 'denied') toast('Известията са забранени от настройките на телефона'); },
  async install() { if (!installEvent) return; installEvent.prompt(); await installEvent.userChoice; installEvent = null; render(true); },
  'install-no'() { S.installDismissed = true; store.set('installDismissed', true); render(true); },
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b) ACTIONS[b.dataset.act](b.dataset.v, b);
});

function readAlertForm() {
  const f = new FormData($('#alert-form'));
  const old = S.alerts.find(a => a.id === $('#alert-form').dataset.id) || S.draft || {};
  const brand = f.get('brand');
  // Полето показва една марка; ако известието е за няколко и тя не е сменена, остават всичките.
  const brands = brand && old.brands?.[0] === brand ? old.brands : brand ? [brand] : [];
  return { q: f.get('q').trim(), brands, stores: old.stores || [], min: number(f.get('min')), max: number(f.get('max')) };
}

function countAlert() {
  const el = $('#alert-count');
  if (el && S.data) el.textContent = `В момента има ${plural(S.data.items.filter(makeFilter(readAlertForm())).length, 'такава чанта', 'такива чанти')}.`;
}

let typing;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.form?.id === 'alert-form') return countAlert();
  if (t.id === 'hq') { S.hq = t.value; $('#hlist').innerHTML = hermesList(); return; }
  if (!['q', 'min', 'max'].includes(t.id)) return;
  clearTimeout(typing);
  typing = setTimeout(() => { S.filter[t.id] = t.id === 'q' ? t.value : number(t.value); refreshResults(); }, 200);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'sort') { S.filter.sort = t.value; refreshResults(); }
  if (t.id === 'currency') { S.currency = t.value; store.set('currency', t.value); toast('Готово'); }
  if (t.dataset.pref) { S.prefs[t.dataset.pref] = t.checked; store.set('hermes', S.prefs); badge(); if (t.checked) askPermission(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.type === 'search') e.target.blur(); });
document.addEventListener('submit', async e => {
  if (e.target.id !== 'alert-form') return;
  e.preventDefault();
  const a = readAlertForm();
  if (a.min && a.max && a.min > a.max) [a.min, a.max] = [a.max, a.min];
  const old = S.alerts.find(x => x.id === e.target.dataset.id);
  if (old) Object.assign(old, a);
  else S.alerts.unshift({ id: Date.now().toString(36), seen: S.data?.updated || Math.floor(Date.now() / 1000), ...a });
  S.draft = null;
  await store.set('alerts', S.alerts);
  toast('Известието е запазено');
  location.hash = '#/alerts';
  askPermission();
});
// Снимка, която магазинът вече е махнал.
document.addEventListener('error', e => { if (e.target.matches?.('img.pic') && !e.target.src.startsWith('data:')) e.target.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M30 45h40l5 30H25zM38 45v-5a12 12 0 0 1 24 0v5" fill="none" stroke="#b3a5ba" stroke-width="2"/></svg>'); }, true);

addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; if (route && ['', 'settings'].includes(route.name)) render(true); });
addEventListener('appinstalled', () => { installEvent = null; toast('Bag Scan е на началния екран'); registerBackground(); });
navigator.serviceWorker?.addEventListener('message', e => { if (e.data.go) location.hash = e.data.go; });
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.loadedAt && Date.now() - S.loadedAt > 10 * 60 * 1000) load(); });

// ---------- зареждане ----------
// Не прерисува, докато човек пише.
const redraw = () => { if (!document.activeElement?.matches('input, select')) render(true); };

async function load() {
  S.loadedAt = Date.now();
  const hermes = (async () => {
    try {
      S.hermes = await loadHermes();
      S.hermesError = false;
      if (!S.seenHermes) { S.seenHermes = S.hermes.updated; store.set('seenHermes', S.seenHermes); }
      S.soon ??= await (await fetch('data/upcoming.json')).json();
      // Отвореното приложение вече е показало новото, няма нужда и от известие.
      store.set('toldHermes', S.hermes.updated);
    } catch { S.hermesError = !S.hermes; }
    redraw();
  })();
  const shops = (async () => {
    try {
      if (!S.data) { const c = await loadCached(); if (c) { S.data = prepare(c); redraw(); } }
      S.data = prepare(await loadFresh());
      S.offline = S.error = false;
      store.set('told', Object.fromEntries(S.alerts.map(a => [a.id, S.data.updated])));
      store.set('lastVisit', S.data.updated);
    } catch { S.offline = !!S.data; S.error = !S.data; }
    redraw();
  })();
  await Promise.all([hermes, shops]);
}

(async () => {
  try {
    const keys = ['favs', 'follow', 'alerts', 'currency', 'seenHermes', 'lastVisit', 'installDismissed'];
    const vals = await Promise.all(keys.map(k => store.get(k, S[k])));
    keys.forEach((k, i) => { S[k] = vals[i]; });
    S.prefs = { ...HERMES_DEFAULT, ...await store.get('hermes', {}) };
    S.filter = { ...NO_FILTER, ...await store.get('filter', {}) };
  } catch { toast('Паметта на браузъра е изключена: любимите няма да се запазят'); }
  render();
  navigator.serviceWorker?.register('sw.js').then(registerBackground).catch(() => {});
  navigator.storage?.persist?.();
  load();
})();

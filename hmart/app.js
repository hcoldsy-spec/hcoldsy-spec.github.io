import { T } from './strings.js';
import { modal, openViewer } from './viewer.js';

const $ = id => document.getElementById(id);
const KEY = 'jangbogi'; // 예전 버전에서 저장한 카드와 목록을 이어 쓰려고 이름을 그대로 둔다
const BC = { fb: 'https://www.facebook.com/hmart.hanahreum', ig: 'https://www.instagram.com/hmart_vancouver/' };
const AB = { fb: 'https://www.facebook.com/HmartAlberta/', ig: 'https://www.instagram.com/hmart_edm/' };
// points: 포인트를 볼 수 있는 H Mart 공식 앱 [이름, 구글플레이, 앱스토어]
const REGIONS = {
  bc: { name: 'Metro Vancouver', host: 'hmart.ca', ...BC, points: ['H-Mart BC', 'com.hanas.membership', 'id6467169271'] },
  vic: { name: 'Victoria', host: 'victoria.hmart.ca', ...AB },
  edm: { name: 'Edmonton', host: 'ab.hmart.ca', ...AB },
  cal: { name: 'Calgary', host: 'calgary.hmart.ca', ...AB },
  tor: { name: 'Toronto', ig: 'https://www.instagram.com/hmarttoronto/', kakao: 'https://pf.kakao.com/_YaCxfd', points: ['Hmart Toronto', 'com.hmart.membership'] }, // 별도 사이트
};
const TORONTO = { flyer: '1-2-3-4', rewards: 'copy-of-flyer1', gift: 'h-plus-gift-card', catering: 'catering-menu', bbq: 'bbq', policy: 'store-policy-1', contact: 'contact-us' };
const CODES = { ko: 'ko_KR', en: 'en_US', zh: 'zh_CN' };
const BOARDS = ['bbs1', 'bbs2', 'bbs3', 'bbs4'];
const FORMATS = ['CODE128', 'EAN13', 'UPC', 'CODE39'];
const DAY = 864e5;
const INSTALLED = matchMedia('(display-mode: standalone)').matches || !!navigator.standalone; // 설치한 앱으로 열렸는지
const IOS = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// 저장값과 백업 파일을 같은 규칙으로 정리한다.
function clean(d) {
  d = d && typeof d === 'object' ? d : {};
  const amt = v => Math.max(0, Number(v) || 0), str = (v, n) => String(v ?? '').slice(0, n);
  const items = (Array.isArray(d.items) ? d.items : []).filter(i => i && typeof i.name === 'string')
    .map(i => ({ name: i.name.slice(0, 80), price: amt(i.price), qty: Math.min(99, Math.max(1, Math.trunc(amt(i.qty)))), done: !!i.done }));
  const c = d.card;
  const card = c && typeof c.num === 'string' && c.num
    ? { num: c.num.slice(0, 40), name: str(c.name, 40), phone: str(c.phone, 20), fmt: FORMATS.includes(c.fmt) ? c.fmt : 'CODE128', pts: str(c.pts, 12) } : null;
  const sys = navigator.language.slice(0, 2);
  return {
    items, card, budget: amt(d.budget), region: Object.hasOwn(REGIONS, d.region) ? d.region : null,
    lang: Object.hasOwn(T, d.lang) ? d.lang : Object.hasOwn(T, sys) ? sys : 'en', seen: { ...d.seen }, hidden: { ...d.hidden },
  };
}
let db;
try { db = clean(JSON.parse(localStorage.getItem(KEY))); } catch { db = clean(); }
let t = T[db.lang];
function save(quiet) { // quiet: 잃어도 되는 값(지역, 언어, 본 전단)이라 저장에 실패해도 알리지 않는다
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { if (!quiet) alert(t.saveBad); }
}

/* ---------- 화면 만들기 도구 ---------- */
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k.includes('-') || k === 'role') e.setAttribute(k, v); else e[k] = v;
  e.append(...kids.filter(k => k != null && k !== false));
  return e;
}
const pic = (src, alt = '', more = {}) => el('img', { alt, loading: 'lazy', ...more, src });
const icon = id => { const s = document.querySelector('#tabs svg').cloneNode(true); s.firstElementChild.setAttribute('href', '#i-' + id); return s; };
const ext = (href, className, ...kids) => el('a', { href, className, target: '_blank', rel: 'noopener' }, ...kids);
const mapUrl = s => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('H Mart ' + s.address);
const official = type => `https://${REGIONS[db.region].host}/m/main.php?lang=${CODES[db.lang]}&type=${type}`;
const money = n => '$' + n.toFixed(2);

// 본문 속 이메일·주소·전화번호를 누를 수 있게 한다.
const LINK = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+|https?:\/\/[^\s)]+|\b\d{3}-\d{3}-\d{4}\b)/;
const linked = s => s.split(LINK).map((x, i) => i % 2 === 0 ? x : el('a', { href: x.includes('@') ? 'mailto:' + x : x.startsWith('http') ? x : 'tel:+1' + x.replace(/\D/g, '') }, x));
function blocks(list, label) {
  const imgs = list.filter(b => b[0] === 'img').map(b => ({ src: b[1], thumb: b[1] }));
  let n = 0;
  return list.map(([kind, v]) => {
    if (kind === 't') return t['t' + v] ? el('h2', {}, t['t' + v]) : null;
    if (kind === 'h') return el('h3', {}, v);
    if (kind !== 'img') return el('p', { className: kind }, ...linked(v));
    const i = n++;
    return el('button', { className: 'zoom', 'aria-label': `${label} ${t.zoomIn}`, onclick: () => openViewer(imgs, i, label) }, pic(v));
  });
}

/* ---------- 공식 사이트 내용 불러오기 ---------- */
let D = null, raw = '', state = 'loading', loadedAt = 0, turn = 0, retry = 0;
async function load(quiet) {
  if (!db.region) return;
  clearTimeout(retry);
  const mine = ++turn, name = db.region === 'tor' ? 'tor' : `${db.region}-${db.lang}`;
  if (!quiet) { D = null; raw = ''; state = 'loading'; }
  let text = '', next = null;
  try {
    const r = await fetch(`data/${name}.json`);
    if (r.ok) { text = await r.text(); next = JSON.parse(text); }
  } catch { /* 오프라인 */ }
  if (mine !== turn) return;
  if (next) loadedAt = Date.now();
  else if (!D && navigator.onLine) retry = setTimeout(load, 5000, true); // 연결이 막 돌아왔을 때는 실패할 수 있어 다시 시도
  if (next ? text === raw : quiet) return;
  raw = text; D = next; state = D ? 'ok' : 'fail';
  badge(); route(true);
}
const flyerId = () => D?.flyer?.pages[0]?.src;
function badge() { $('newDot').hidden = !flyerId() || db.seen[db.region] === flyerId(); }

/* ---------- 페이지 ---------- */
const boardLinks = () => D && D.bbs1 ? BOARDS.map(b => [D[b].name, `#/board/${b}`]) : [];
let slideTimer = 0;
function slider() {
  const track = el('div', { className: 'slides', tabIndex: 0 }, ...D.main.slides.map((s, i) => {
    const img = pic(s.src, s.href === '#/flyer' ? t.flyer : 'H MART', { loading: i ? 'lazy' : 'eager' });
    return !s.href ? img : s.href.startsWith('#') ? el('a', { href: s.href }, img) : ext(s.href, '', img);
  }));
  const n = D.main.slides.length;
  if (n < 2) return track;
  const step = () => track.children[1].offsetLeft - track.children[0].offsetLeft;
  const go = i => track.scrollTo({ left: i * step(), behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  const now = () => track.scrollLeft + track.clientWidth > track.scrollWidth - 2 ? n - 1 : Math.round(track.scrollLeft / step());
  const stop = () => clearInterval(slideTimer);
  const dots = D.main.slides.map((_, i) => el('button', { 'aria-label': `${i + 1}${t.slide}`, onclick: () => { stop(); go(i); } }));
  const mark = () => dots.forEach((d, i) => d.setAttribute('aria-current', i === now()));
  track.onscroll = mark; track.onpointerdown = track.onfocus = stop;
  dots[0].setAttribute('aria-current', 'true');
  if (!matchMedia('(prefers-reduced-motion:reduce)').matches) slideTimer = setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) go((now() + 1) % n); }, 5000);
  return el('div', { className: 'slider' }, track, el('div', { className: 'dots' }, ...dots));
}
function boardTabs() {
  const lists = BOARDS.map((b, i) => el('div', { id: 'tp' + i, role: 'tabpanel', 'aria-labelledby': 'tt' + i, hidden: i > 0 },
    D[b].posts.length ? el('ul', {}, ...D[b].posts.slice(0, 5).map(p => el('li', {}, el('a', { href: `#/post/${b}/${p.id}` }, p.title)))) : el('p', { className: 'mut' }, t.empty),
    el('a', { className: 'more', href: `#/board/${b}` }, `${t.more} ›`)));
  const tabs = BOARDS.map((b, i) => el('button', { id: 'tt' + i, role: 'tab', 'aria-controls': 'tp' + i, onclick: () => pick(i) }, D[b].name));
  const pick = (i, focus) => tabs.forEach((x, k) => { x.setAttribute('aria-selected', k === i); x.tabIndex = k === i ? 0 : -1; lists[k].hidden = k !== i; if (focus && k === i) x.focus(); });
  pick(0);
  const bar = el('div', { role: 'tablist', onkeydown: e => { const d = { ArrowRight: 1, ArrowLeft: 3 }[e.key]; if (d) pick((tabs.indexOf(document.activeElement) + d) % 4, true); } }, ...tabs);
  return el('div', { className: 'boards' }, bar, ...lists);
}
const social = () => { const r = REGIONS[db.region]; return el('p', { className: 'social' }, r.fb && ext(r.fb, '', 'Facebook'), ext(r.ig, '', 'Instagram'), r.kakao && ext(r.kakao, '', 'KakaoTalk')); };
// 동그란 바로가기. 게시판 구성은 밴쿠버만 다르다.
const rounds = () => {
  const [one, three] = db.region === 'bc' ? ['pot', 'leaf'] : ['news', 'cup'];
  return el('div', { className: 'rounds' }, ...[
    ['gift', D.bbs2.name, '#/board/bbs2'], [one, D.bbs1.name, '#/board/bbs1'], D.bakery.length && ['cake', t.bakery, '#/promo/bakery'], D.catering.length && ['tray', t.catering, '#/promo/catering'],
    [three, D.bbs3.name, '#/board/bbs3'], ['help', t.service, '#/service'], ['job', D.bbs4.name, '#/board/bbs4'],
  ].filter(Boolean).map(([i, name, href]) => el('a', { href }, icon(i), name)));
};
// 전단 앞쪽 몇 장. 그림이 커서 화면에 들어올 때만 받는다.
function weekly() {
  const f = D.flyer; if (!f.pages.length) return null;
  const see = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { see.unobserve(e.target); e.target.src = e.target.dataset.src; } }), { rootMargin: '200px 0px' });
  const row = f.pages.slice(0, 8).map((p, i) => {
    const img = el('img', { alt: '', 'data-src': p.thumb }); see.observe(img);
    return el('button', { className: 'zoom', 'aria-label': `${t.flyer} ${i + 1}${t.page} ${t.zoomIn}`, onclick: () => openViewer(f.pages, i, t.flyer, true) }, img);
  });
  return el('section', { className: 'weekly' }, el('h2', {}, t.flyer), el('a', { href: '#/flyer' }, `${t.more} ›`), /\d/.test(f.title) && el('p', { className: 'mut' }, f.title), el('div', {}, ...row));
}
// 제목으로 거르는 목록. 검색어는 뒤로 돌아왔을 때도 남는다.
function finder(key, rows, all) {
  const ul = el('ul', { className: 'posts' }), none = el('p', { className: 'mut' }, rows.length ? t.noResult : t.empty);
  const draw = q => {
    const hit = all || q ? rows.filter(r => r[0].toLowerCase().includes(q)) : [];
    ul.replaceChildren(...hit.map(([title, href, kind]) => el('li', {}, el('a', { href }, title, kind && el('small', {}, kind))))); none.hidden = hit.length > 0 || !(all || q);
  };
  const box = (!all || rows.length > 10) && el('input', { type: 'search', placeholder: t.search, 'aria-label': t.search, value: sessionStorage.getItem(key) || '', oninput: e => { sessionStorage.setItem(key, e.target.value); draw(e.target.value.trim().toLowerCase()); } });
  draw(box ? box.value.trim().toLowerCase() : '');
  return [box, ul, none];
}
const everything = () => [...BOARDS.flatMap(b => D[b].posts.map(p => [p.title, `#/post/${b}/${p.id}`, D[b].name])), ...D.stores.map(s => [s.name, '#/stores', t.stores])];
const cardStrip = () => el('a', { className: 'cardstrip', href: '#/card' }, el('strong', {}, db.card ? t.cardTitle : t.cardAsk), el('span', {}, db.card ? `${t.cardShow} ›` : '›'));

const pages = {
  home() {
    if (db.region === 'tor') return [el('h1', {}, 'H MART Toronto'), cardStrip(), el('p', {}, t.torInfo), el('div', { className: 'links' }, ...Object.entries(TORONTO).map(([k, p]) => ext('https://www.hmartca.com/' + p, 'btn sub', t.tor[k]))), el('h2', {}, t.stores), ...storeList(), social()];
    const b = D.main.banners, promo = k => D[k].length ? el('a', { href: `#/promo/${k}` }, pic(b[k], t.promo)) : pic(b[k], t.promo);
    return [el('h1', { className: 'sr' }, 'H MART ' + REGIONS[db.region].name), everything().length > 10 && el('a', { className: 'find', href: '#/search' }, t.find(D.bbs1.name), icon('find')), slider(), rounds(), cardStrip(), weekly(),
      el('div', { className: 'banners' }, el('a', { href: '#/flyer' }, pic(b.flyer, t.flyer)), promo('bakery'), promo('catering')), boardTabs(), social()];
  },
  flyer() {
    if (db.region === 'tor') return [el('h1', {}, t.flyer), el('p', {}, t.torInfo), ext('https://www.hmartca.com/' + TORONTO.flyer, 'btn', t.flyer)];
    const f = D.flyer, first = el('p', { className: 'mut' }, t.tapZoom);
    db.seen[db.region] = flyerId(); save(true); badge();
    const intro = f.intro.filter(b => b[1] !== f.title);
    return [el('h1', { className: 'center' }, f.title || t.flyer), el('div', { className: 'center' }, ...blocks(intro, t.flyer), f.pages.length ? first : el('p', { className: 'mut' }, t.empty), f.pdf && ext(f.pdf, 'btn sub', t.pdf)),
      el('div', { className: 'flyer' }, ...f.pages.map((p, i) => el('button', { className: 'zoom', 'aria-label': `${t.flyer} ${i + 1}${t.page} ${t.zoomIn}`, onclick: () => openViewer(f.pages, i, t.flyer, true) },
        pic(p.thumb, '', { width: p.w || 3, height: p.h || 4, loading: i < 2 ? 'eager' : 'lazy' }))))];
  },
  stores: () => [el('h1', {}, t.stores), ext('https://www.google.com/maps/search/?api=1&query=H+Mart', 'btn near', t.nearest + ' ↗'), ...storeList()],
  about: () => [el('h1', {}, t.about), ...blocks(D.company.filter(b => b[0] !== 't'), t.about)],
  service: () => [el('h1', {}, t.service), ...blocks(D.customer, t.service), ext(official('customer-opinion'), 'btn', t.opinion + ' ↗')],
  promo: k => D[k]?.length && ['bakery', 'catering'].includes(k) && [el('h1', {}, t.promo), ...blocks(D[k], t.promo)],
  board(b) {
    if (!BOARDS.includes(b)) return null;
    return [el('h1', {}, D[b].name), ...finder('q-' + b, D[b].posts.map(p => [p.title, `#/post/${b}/${p.id}`]), true)];
  },
  search: () => [el('h1', {}, t.searchTitle), ...finder('q', everything())],
  post(b, id) {
    const p = BOARDS.includes(b) && D[b].posts.find(x => x.id === +id);
    return p && [backTo(`#/board/${b}`), el('h1', {}, p.title), ...blocks(p.blocks, p.title)];
  },
  popup(id) {
    const p = D.popups?.find(x => x.id === +id);
    return p && [backTo('#/'), el('h1', { className: 'sr' }, t.notice), ...blocks(p.blocks, t.notice)];
  },
};
function storeList() {
  return [...D.stores.map((s, i) => el('details', { open: i === 0, className: 'store', name: 'store' }, el('summary', {}, el('strong', {}, s.name), el('span', {}, s.hours)),
    s.map && pic(s.map, `${s.name} ${t.map}`),
    el('dl', {}, el('dt', {}, t.address), el('dd', {}, s.address), el('dt', {}, t.phone), el('dd', {}, ...s.phones.map(([k, n]) => el('div', {}, k && k + ' ', el('a', { href: 'tel:+1' + n.replace(/\D/g, '') }, n)))), el('dt', {}, t.hours), el('dd', {}, s.hours)),
    el('div', { className: 'row' }, ext(mapUrl(s), 'btn', t.map), el('a', { className: 'btn sub', href: 'tel:+1' + s.phones[0][1].replace(/\D/g, '') }, t.call)))),
  el('p', { className: 'mut' }, t.holiday)];
}
// 목록에서 들어왔으면 보던 위치로 돌아간다.
let cameFrom = '';
const backTo = hash => { const from = cameFrom; return el('a', { className: 'back', href: hash, onclick: e => { if (from === hash) { e.preventDefault(); history.back(); } } }, `‹ ${hash === '#/' ? t.home : t.back}`); };

/* ---------- 이동 ---------- */
const FIXED = ['card', 'list', 'settings'];
const ALIAS = { '': 'home', shop: 'stores', more: 'settings' }; // 예전 버전의 바로가기 주소
let here = null, stale = false;
function route(again) {
  if (stale && !again) return location.reload();
  const parts = location.hash.replace(/^#\/?/, '').split('/'), name = ALIAS[parts[0]] ?? parts[0];
  clearInterval(slideTimer);
  if (!again) { cameFrom = here; here = location.hash || '#/'; }
  FIXED.forEach(id => { $(id).hidden = id !== name; });
  const box = $('page'); box.hidden = FIXED.includes(name);
  if (!box.hidden) {
    const make = Object.hasOwn(pages, name) && (db.region !== 'tor' || ['home', 'flyer', 'stores'].includes(name)) ? pages[name] : null;
    const out = D && make ? make(...parts.slice(1)) : null;
    if (D && !out) return location.replace('#/');
    box.replaceChildren(...(out || (state === 'fail' ? [el('p', {}, t.noData), el('button', { onclick: () => { load(); route(true); } }, t.retry)] : [el('p', { className: 'mut' }, t.loading)])).filter(Boolean));
  }
  box.className = 'p-' + name;
  document.querySelectorAll('#tabs a,#cart').forEach(a => a.hash.replace('#/', '') === (name === 'home' ? '' : name) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (name !== 'card') stopScan();
  if (!again) { if (cameFrom !== null) (name === 'search' && box.querySelector('input') || $('main')).focus({ preventScroll: true }); scrollTo(0, history.state?.y || 0); }
  if (name === 'home' && D) popup();
  wake();
}
history.scrollRestoration = 'manual';
addEventListener('hashchange', () => route());
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  history.replaceState({ y: scrollY }, '');
  if ($('menu').open) $('menu').close();
  if (a.hash === (location.hash || '#/')) scrollTo(0, 0);
}, true);

/* ---------- 메뉴, 지역, 언어, 팝업 ---------- */
function openMenu() {
  const host = REGIONS[db.region]?.host, go = (label, href) => el('li', {}, el('a', { href }, label)), out = (label, href) => el('li', {}, ext(href, '', label + ' ↗'));
  $('menu').replaceChildren(
    el('button', { className: 'x', 'aria-label': t.close, onclick: () => $('menu').close() }, '✕'),
    document.querySelector('header .logo').cloneNode(true), el('ul', {},
      go(t.home, '#/'), go(t.flyer, '#/flyer'), go(t.card, '#/card'), go(t.listTitle, '#/list'), go(t.stores, '#/stores'),
      ...(host ? [go(t.service, '#/service'), ...boardLinks().map(([n, h]) => go(n, h)), go(t.about, '#/about'), out(t.opinion, official('customer-opinion')), out(t.login, `https://${host}/bbs/login.php`)] : [out('hmartca.com', 'https://www.hmartca.com/')]),
      go(INSTALLED ? t.backup : t.settings, '#/settings')),
    el('div', { className: 'regions' }, ...regionButtons()));
  modal($('menu'));
}
const regionButtons = () => Object.entries(REGIONS).map(([k, r]) => el('button', { className: k === 'tor' ? 'yellow' : k === 'bc' ? 'blue' : 'green', 'aria-pressed': k === db.region, onclick: () => setRegion(k) }, r.name));
function setRegion(k) {
  const changed = k !== db.region;
  db.region = k; save(true);
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  if (!changed) return;
  load(); labels();
  if (['', '#/', '#/flyer', '#/stores'].includes(location.hash)) route(true); else location.hash = '#/';
}
function openRegion() {
  const logo = document.querySelector('header .logo').cloneNode(true);
  $('region').replaceChildren(...(db.region ? [el('button', { className: 'x', 'aria-label': t.close, onclick: () => $('region').close() }, '✕')] : []), logo, el('p', {}, t.pickRegion), el('div', { className: 'regions' }, ...regionButtons()), el('div', { className: 'langs' }, ...[...document.querySelectorAll('.strip [data-lang]')].map(b => { const c = b.cloneNode(true); c.onclick = () => { setLang(c.dataset.lang); openRegion(); }; return c; })));
  modal($('region'));
}
$('region').addEventListener('cancel', e => { if (!db.region) e.preventDefault(); });
$('region').addEventListener('close', () => { if (!db.region) openRegion(); });
function setLang(l) {
  if (l === db.lang) return;
  db.lang = l; t = T[l]; save(true); labels(); load();
  const [, page, board] = location.hash.split('/'); // 글 번호는 언어마다 달라 목록으로 보낸다
  if (page === 'post' || page === 'popup') location.replace(page === 'post' ? `#/board/${board}` : '#/'); else route(true);
}
// 바뀌지 않는 부분의 글자를 지금 언어로 채운다.
function labels() {
  document.documentElement.lang = db.lang === 'zh' ? 'zh-Hant' : db.lang;
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t[e.dataset.t]; });
  document.querySelectorAll('[data-a]').forEach(e => e.setAttribute('aria-label', t[e.dataset.a]));
  document.querySelectorAll('[data-p]').forEach(e => { e.placeholder = t[e.dataset.p]; });
  document.querySelectorAll('[data-lang]').forEach(e => e.setAttribute('aria-pressed', e.dataset.lang === db.lang));
  $('regionBtn').textContent = (db.region ? REGIONS[db.region].name : t.region) + ' ▾';
  $('installHow').replaceChildren(...t.installHow.map(x => el('li', {}, x)));
  $('quick').replaceChildren(...t.quick.map(q => el('button', { onclick: () => add(q) }, q)));
  renderList(); renderCard();
}
document.querySelectorAll('.strip [data-lang]').forEach(b => { b.onclick = () => setLang(b.dataset.lang); });
document.querySelectorAll('.menuBtn').forEach(b => { b.onclick = openMenu; });
$('regionBtn').onclick = openRegion;
// 메뉴 바깥을 누르면 닫는다.
$('menu').addEventListener('click', e => { if (e.target === $('menu')) $('menu').close(); });

const shown = new Set();
function popup() {
  const p = D.popups?.find(x => !shown.has(x.id) && !(Date.now() - db.hidden[x.id] < DAY));
  if (!p || document.querySelector('dialog[open]')) return;
  shown.add(p.id);
  const shut = hide => { if (hide) { db.hidden[p.id] = Date.now(); save(true); } $('popup').close(); popup(); }; // 광고가 더 있으면 이어서
  $('popup').replaceChildren(el('a', { href: `#/popup/${p.id}`, 'aria-label': t.detail, onclick: () => $('popup').close() }, pic(p.img, t.notice, { loading: 'eager' })),
    el('div', {}, el('button', { onclick: () => shut(true) }, t.hide24), el('button', { onclick: () => shut(false) }, t.close)));
  modal($('popup'));
}

/* ---------- 장보기 목록 ---------- */
function renderList() {
  const parts = () => [...$('items').querySelectorAll('input,button')], at = parts().indexOf(document.activeElement);
  $('items').replaceChildren(...db.items.map((it, i) => {
    const btn = (s, l, fn) => el('button', { 'aria-label': `${it.name} ${l}`, onclick: () => { fn(); update(); } }, s);
    return el('li', { className: it.done ? 'done' : '' },
      el('label', {}, el('input', { type: 'checkbox', checked: it.done, onchange: e => { it.done = e.target.checked; update(); } }), it.name + (it.qty > 1 ? ` × ${it.qty}` : '') + (it.price ? ` · ${money(it.price * it.qty)}` : '')),
      btn('−', t.less, () => it.qty > 1 ? it.qty-- : db.items.splice(i, 1)), btn('+', t.plus, () => { it.qty = Math.min(99, it.qty + 1); }));
  }));
  parts()[at]?.focus(); // 새로 그려도 누르던 단추에 머문다
  $('listEmpty').hidden = db.items.length > 0;
  const left = db.items.filter(i => !i.done).length;
  $('cartN').hidden = !left; $('cartN').textContent = left; $('cart').setAttribute('aria-label', t.listTitle + (left ? ` ${left}` : ''));
  const sum = db.items.reduce((s, i) => s + i.price * i.qty, 0), rest = db.budget - sum;
  $('sum').textContent = money(sum);
  $('budgetMsg').textContent = !db.budget ? '' : rest >= 0 ? t.left(money(rest)) : t.over(money(-rest));
  $('budgetMsg').className = db.budget && rest < 0 ? 'err' : 'mut';
}
function update() { save(); renderList(); }
function add(name, price = 0) {
  const same = db.items.find(i => i.name === name && !i.done);
  if (same) { same.qty = Math.min(99, same.qty + 1); if (price) same.price = price; }
  else db.items.push({ name, price, qty: 1, done: false });
  update();
}
$('addForm').onsubmit = e => {
  e.preventDefault();
  const n = $('name').value.trim(); if (!n) return;
  add(n, Math.max(0, Number($('price').value) || 0)); e.target.reset(); $('name').focus();
};
$('vAdd').onsubmit = e => {
  e.preventDefault();
  const box = e.target.querySelector('input'), n = box.value.trim(); if (!n) return;
  add(n); box.value = ''; $('vMsg').textContent = t.added(n);
};
$('budget').oninput = e => { db.budget = Math.max(0, Number(e.target.value) || 0); update(); };
$('clearDone').onclick = () => { db.items = db.items.filter(i => !i.done); update(); };
$('share').onclick = async () => {
  const text = db.items.filter(i => !i.done).map(i => `- ${i.name} × ${i.qty}`).join('\n');
  if (!text) return alert(t.nothing);
  try {
    if (navigator.share) await navigator.share({ title: t.listTitle, text });
    else { await navigator.clipboard.writeText(text); alert(t.copied); }
  } catch (e) { if (e.name !== 'AbortError') alert(t.shareBad); }
};

/* ---------- 세이빙 카드 ---------- */
function draw(card) {
  let ok = false;
  try { JsBarcode($('bars'), card.num, { format: card.fmt, displayValue: false, margin: 10, valid: v => { ok = v; } }); } catch { ok = false; }
  return ok;
}
function renderCard(editing = false) {
  const c = db.card, show = !!c && !editing, club = db.region !== 'tor'; // 적립 규칙은 hmart.ca 지역 기준
  $('cardView').hidden = !show; $('cardForm').hidden = show; $('delCard').hidden = !c; $('cardErr').textContent = '';
  if (show) {
    draw(c); $('holder').textContent = c.name; $('num').textContent = c.num;
    $('phoneBox').hidden = !c.phone; $('phoneView').textContent = c.phone;
    const p = Number(c.pts) || 0;
    $('ptsBox').hidden = !p; $('ptsCan').hidden = !p || !club; $('realCard').hidden = !club;
    $('ptsView').textContent = p.toLocaleString(); $('ptsGoal').textContent = club && p < 2500 ? ' / 2,500' : '';
    $('ptsWorth').textContent = money(p < 2500 ? 0 : p / 500);
    $('ptsHint').textContent = club && p ? `${p < 2500 ? t.ptsNeed((2500 - p).toLocaleString()) : t.ptsReady} (${t.ptsRule})` : '';
  }
  const [app, play, apple] = REGIONS[db.region]?.points || [], link = !IOS ? play && `https://play.google.com/store/apps/details?id=${play}` : apple && `https://apps.apple.com/ca/app/${apple}`;
  $('ptsApp').hidden = !link; if (link) { $('ptsApp').href = link; $('ptsApp').textContent = t.ptsApp(app); }
  for (const [id, k] of [['cNum', 'num'], ['cName', 'name'], ['cPhone', 'phone'], ['cPts', 'pts']]) $(id).value = c?.[k] || '';
  $('cFmt').value = c?.fmt || 'CODE128';
  wake();
}
$('cardForm').onsubmit = e => {
  e.preventDefault();
  const c = { num: $('cNum').value.trim(), name: $('cName').value.trim(), phone: $('cPhone').value.trim(), fmt: $('cFmt').value, pts: $('cPts').value };
  if (!c.num || !draw(c)) { $('cardErr').textContent = t.cardBad; return; }
  stopScan(); db.card = c; save(); renderCard();
  navigator.storage?.persist?.().catch(() => {}); // 저장 공간이 부족해도 지워지지 않게 요청
};
$('editCard').onclick = () => renderCard(true);
$('delCard').onclick = () => { if (confirm(t.delAsk)) { db.card = null; save(); renderCard(); } };

let lock = null;
async function wake() {
  const want = () => !$('card').hidden && !$('cardView').hidden && !document.hidden;
  try {
    if (want() && !lock && navigator.wakeLock) {
      const l = await navigator.wakeLock.request('screen');
      if (!want() || lock) return void l.release();
      lock = l; l.onrelease = () => { if (lock === l) lock = null; };
    } else if (!want() && lock) await lock.release();
  } catch { /* 지원하지 않거나 절전 모드 */ }
}

let stream = null, scanId = 0;
function stopScan() { scanId++; stream?.getTracks().forEach(x => x.stop()); stream = null; $('scanBox').hidden = true; }
$('stopScan').onclick = stopScan;
if ('BarcodeDetector' in window && navigator.mediaDevices) $('scan').hidden = false;
$('scan').onclick = async () => {
  stopScan(); const id = scanId; $('cardErr').textContent = '';
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (id !== scanId) return s.getTracks().forEach(x => x.stop());
    stream = s; $('scanBox').hidden = false; $('video').srcObject = s; await $('video').play();
    const map = { code_128: 'CODE128', ean_13: 'EAN13', upc_a: 'UPC', code_39: 'CODE39' };
    const det = new BarcodeDetector({ formats: Object.keys(map) });
    while (id === scanId) {
      const [hit] = await det.detect($('video'));
      if (id !== scanId) return;
      if (hit) { $('cNum').value = hit.rawValue; $('cFmt').value = map[hit.format]; return stopScan(); }
      await new Promise(r => setTimeout(r, 200));
    }
  } catch { if (id === scanId) { stopScan(); $('cardErr').textContent = t.camBad; } }
};

/* ---------- 설정 ---------- */
$('exp').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' }));
  el('a', { href: url, download: 'hmart-backup.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('impBtn').onclick = () => $('imp').click();
$('imp').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data || !Array.isArray(data.items)) throw new Error('format');
    if (!confirm(t.backupAsk)) return;
    db = { ...clean(data), region: db.region, lang: db.lang }; save(); $('budget').value = db.budget || ''; labels(); $('impMsg').textContent = t.backupOk;
  } catch { $('impMsg').textContent = t.backupBad; }
};
let ask = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; $('install').hidden = false; });
$('install').onclick = () => { ask?.prompt(); ask = null; $('install').hidden = true; };

/* ---------- 시작 ---------- */
$('installBox').hidden = $('backupTitle').hidden = INSTALLED;
if (INSTALLED) document.querySelector('#settings h1').dataset.t = 'backup'; // 설치한 앱에서는 백업만 남는다
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopScan(); else if (Date.now() - loadedAt > 36e5) load(true); // 켜 둔 앱도 새 전단을 받는다
  wake();
});
// 깨진 그림은 글로 알리고, 저장본을 지워 다음에 새로 받게 한다.
addEventListener('error', e => {
  if (e.target.tagName !== 'IMG') return;
  e.target.alt ||= t.picBad;
  if ('caches' in window) caches.open('hmart-pics').then(c => c.delete(e.target.src)).catch(() => {});
}, true);
addEventListener('online', () => { if (state === 'fail') load(); });
$('budget').value = db.budget || '';
labels(); route(); load();
if (!db.region) openRegion();
if ('serviceWorker' in navigator) {
  const had = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) stale = true; }); // 다음 이동 때 새 버전으로
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

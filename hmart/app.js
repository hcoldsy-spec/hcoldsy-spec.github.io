'use strict';
const $ = id => document.getElementById(id);
const KEY = 'jangbogi';
// 공식 지역 사이트에서 2026-12-24 확인. 매장: [이름, 주소, 전화, 영업시간]
const site = h => [['이번 주 전단', `https://${h}/index.php?pn=flyer`], ['행사', `https://${h}/bbs/board.php?bo_table=bbs2_en_US`], ['회원 로그인', `https://${h}/bbs/login.php`], ['지역 홈페이지', `https://${h}/index.php?pn=main`]];
const REGIONS = {
  bc: { name: '밴쿠버 (BC)', links: site('hmart.ca'), stores: [
    ['Coquitlam', '#100-329 North Rd, Coquitlam, BC V3K 3V8', '604-939-0159', '8:30 AM–10 PM'],
    ['Coquitlam Centre', '2755 Lougheed Hwy #12, Port Coquitlam, BC V3B 5Y9', '604-474-0508', '8:30 AM–9 PM'],
    ['Port Coquitlam', '#101-985 Nicola Ave, Port Coquitlam, BC V3B 8B2', '604-245-1416', '9 AM–10 PM'],
    ['Downtown', '#200-590 Robson St, Vancouver, BC V6B 2B7', '604-609-4567', '9 AM–10 PM'],
    ['Dunbar', '5557 Dunbar St, Vancouver, BC V6N 1W5', '604-264-5950', '9 AM–10 PM'],
    ['UBC Express', '#106-5728 University Blvd, Vancouver, BC V6T 1K6', '604-224-3878', '9 AM–10 PM'],
    ['Richmond', '#1780-4151 Hazelbridge Way, Richmond, BC V6X 4J7', '604-233-0496', '9 AM–9 PM']] },
  vic: { name: '빅토리아 (BC)', links: site('victoria.hmart.ca'), stores: [
    ['Victoria', '3147 Douglas St #315, Victoria, BC V8Z 6E3', '778-430-3886', '9 AM–9 PM']] },
  edm: { name: '에드먼턴 (AB)', links: site('ab.hmart.ca'), stores: [
    ['Edmonton South', '#570-3803 Calgary Trail NW, Edmonton, AB T6J 5M8', '780-758-5577', '9 AM–9:30 PM'],
    ['Edmonton UA', '8225 112 St NW, Edmonton, AB T6G 2L9', '780-756-6777', '9 AM–9:30 PM']] },
  cal: { name: '캘거리 (AB)', links: site('calgary.hmart.ca'), stores: [
    ['Downtown', '1308 1 St SE, Calgary, AB T2G 0G8', '587-349-2887', '9 AM–10 PM'],
    ['Beacon Hill', '11810 Sarcee Trail NW, Calgary, AB T3R 0A1', '825-540-1292', '9 AM–9 PM']] },
  tor: { name: '토론토 (ON)', links: [['이번 주 전단', 'https://www.hmartca.com/1-2-3-4'], ['H MART Rewards 안내', 'https://www.hmartca.com/copy-of-flyer1'], ['지역 홈페이지', 'https://www.hmartca.com/']], stores: [
    ['Richmond Hill', '9737 Yonge St, Richmond Hill, ON L4C 8S7', '905-883-6200', '8:30 AM–11 PM'],
    ['Steeles', '370 Steeles Ave W, Thornhill, ON L4J 6X1', '289-597-6500', '8:30 AM–10 PM'],
    ['Finch', '5545 Yonge St, North York, ON M2N 5S3', '416-227-0300', '9 AM–12 AM'],
    ['North York', '5323 Yonge St, North York, ON M2N 5R4', '416-792-1131', '9 AM–12 AM'],
    ['Sheppard', '4885 Yonge St, North York, ON M2N 5N4', '416-224-0001', '9 AM–12 AM'],
    ['Cummer', '5803 Yonge St, North York, ON M2M 3V5', '647-368-7500', '7 AM–11 PM'],
    ['Bloor', '703 Yonge St, Toronto, ON M4Y 2B2', '647-340-3500', '9 AM–11 PM'],
    ['Dundas', '338 Yonge St, Toronto, ON M5B 1R8', '647-350-3100', '9 AM–11 PM']] },
};
const QUICK = ['쌀', '김치', '두부', '계란', '대파', '라면', '콩나물', '삼겹살', '만두', '김'];
const FORMATS = ['CODE128', 'EAN13', 'UPC', 'CODE39'];

// 저장값과 백업 파일을 같은 규칙으로 정리한다.
function clean(d) {
  d = d && typeof d === 'object' ? d : {};
  const amt = v => Math.max(0, Number(v) || 0);
  const items = (Array.isArray(d.items) ? d.items : []).filter(i => i && typeof i.name === 'string')
    .map(i => ({ name: i.name.slice(0, 80), price: amt(i.price), qty: Math.min(99, Math.max(1, Math.trunc(amt(i.qty)))), done: !!i.done }));
  const c = d.card;
  const card = c && typeof c.num === 'string' && c.num
    ? { num: c.num.slice(0, 40), name: String(c.name || '').slice(0, 40), fmt: FORMATS.includes(c.fmt) ? c.fmt : 'CODE128', pts: String(c.pts ?? '').slice(0, 12) } : null;
  return { items, card, budget: amt(d.budget), region: Object.hasOwn(REGIONS, d.region) ? d.region : 'bc' };
}
let db;
try { db = clean(JSON.parse(localStorage.getItem(KEY))); } catch { db = clean(); }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { alert('저장하지 못했습니다. 브라우저 저장 공간이나 비공개 모드를 확인하세요.'); }
}
const money = n => '$' + n.toFixed(2);
const mapUrl = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
function el(tag, text, props) { return Object.assign(document.createElement(tag), { textContent: text ?? '' }, props); }

function renderList() {
  $('items').replaceChildren(...db.items.map((it, i) => {
    const li = el('li'); li.classList.toggle('done', it.done);
    const lab = el('label'), box = el('input', '', { type: 'checkbox', checked: it.done });
    box.onchange = () => { it.done = box.checked; update(); };
    lab.append(box, el('span', it.name + (it.qty > 1 ? ` × ${it.qty}` : '') + (it.price ? ` · ${money(it.price * it.qty)}` : '')));
    const btn = (t, l, fn) => { const b = el('button', t, { onclick: () => { fn(); update(); } }); b.setAttribute('aria-label', `${it.name} ${l}`); return b; };
    li.append(lab, btn('−', '하나 줄이기', () => it.qty > 1 ? it.qty-- : db.items.splice(i, 1)), btn('+', '하나 늘리기', () => { it.qty = Math.min(99, it.qty + 1); }));
    return li;
  }));
  $('empty').hidden = db.items.length > 0;
  const sum = db.items.reduce((s, i) => s + i.price * i.qty, 0);
  $('sum').textContent = money(sum);
  const left = db.budget - sum;
  $('budgetMsg').textContent = !db.budget ? '' : left >= 0 ? `예산에서 ${money(left)} 남음` : `예산을 ${money(-left)} 초과`;
  $('budgetMsg').className = db.budget && left < 0 ? 'err' : 'mut';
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
$('quick').append(...QUICK.map(q => el('button', q, { onclick: () => add(q) })));
$('budget').oninput = e => { db.budget = Math.max(0, Number(e.target.value) || 0); update(); };
$('clearDone').onclick = () => { db.items = db.items.filter(i => !i.done); update(); };
$('share').onclick = async () => {
  const text = db.items.filter(i => !i.done).map(i => `- ${i.name} × ${i.qty}`).join('\n');
  if (!text) return alert('공유할 물건이 없습니다.');
  try {
    if (navigator.share) await navigator.share({ title: '장보기 목록', text });
    else { await navigator.clipboard.writeText(text); alert('목록을 복사했습니다.'); }
  } catch (e) { if (e.name !== 'AbortError') alert('공유하지 못했습니다.'); }
};

function draw(card) {
  let ok = false;
  try { JsBarcode($('bars'), card.num, { format: card.fmt, displayValue: false, margin: 10, valid: v => { ok = v; } }); } catch { ok = false; }
  return ok;
}
function renderCard(edit = false) {
  const c = db.card, show = !!c && !edit;
  $('cardView').hidden = !show; $('cardForm').hidden = show; $('delCard').hidden = !c; $('cardErr').textContent = '';
  if (show) { draw(c); $('holder').textContent = c.name; $('num').textContent = c.num; $('ptsView').textContent = c.pts || '없음'; }
  $('cNum').value = c?.num || ''; $('cName').value = c?.name || ''; $('cFmt').value = c?.fmt || 'CODE128'; $('cPts').value = c?.pts || '';
  wake();
}
$('cardForm').onsubmit = e => {
  e.preventDefault();
  const c = { num: $('cNum').value.trim(), name: $('cName').value.trim(), fmt: $('cFmt').value, pts: $('cPts').value };
  if (!c.num || !draw(c)) { $('cardErr').textContent = '이 번호는 선택한 바코드 종류로 만들 수 없습니다. 번호나 종류를 확인하세요.'; return; }
  stopScan(); db.card = c; save(); renderCard();
};
$('editCard').onclick = () => renderCard(true);
$('delCard').onclick = () => { if (confirm('저장한 카드를 삭제할까요?')) { db.card = null; save(); renderCard(); } };

let lock = null;
async function wake() {
  const want = () => location.hash === '#card' && !$('cardView').hidden && !document.hidden;
  try {
    if (want() && !lock && navigator.wakeLock) {
      const l = await navigator.wakeLock.request('screen');
      if (!want() || lock) return void l.release();
      lock = l; l.onrelease = () => { if (lock === l) lock = null; };
    } else if (!want() && lock) await lock.release();
  } catch { /* 지원하지 않거나 절전 모드 */ }
}

let stream = null, scanId = 0;
function stopScan() { scanId++; stream?.getTracks().forEach(t => t.stop()); stream = null; $('scanBox').hidden = true; }
$('stopScan').onclick = stopScan;
if ('BarcodeDetector' in window && navigator.mediaDevices) $('scan').hidden = false;
$('scan').onclick = async () => {
  stopScan(); const id = scanId; $('cardErr').textContent = '';
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (id !== scanId) return s.getTracks().forEach(t => t.stop());
    stream = s; $('scanBox').hidden = false; $('video').srcObject = s; await $('video').play();
    const map = { code_128: 'CODE128', ean_13: 'EAN13', upc_a: 'UPC', code_39: 'CODE39' };
    const det = new BarcodeDetector({ formats: Object.keys(map) });
    while (id === scanId) {
      const [hit] = await det.detect($('video'));
      if (id !== scanId) return;
      if (hit) { $('cNum').value = hit.rawValue; $('cFmt').value = map[hit.format]; return stopScan(); }
      await new Promise(r => setTimeout(r, 200));
    }
  } catch { if (id === scanId) { stopScan(); $('cardErr').textContent = '카메라로 스캔하지 못했습니다. 번호를 직접 입력하세요.'; } }
};

const ext = (text, href, cls = '') => el('a', text, { href, className: cls, target: '_blank', rel: 'noopener' });
$('region').append(...Object.entries(REGIONS).map(([value, r]) => el('option', r.name, { value })));
$('region').onchange = e => { db.region = e.target.value; save(); renderShop(); };
function renderShop() {
  const r = REGIONS[db.region];
  $('region').value = db.region;
  $('links').replaceChildren(...r.links.map(([t, href], i) => ext(t, href, i ? 'btn sub' : 'btn')));
  $('stores').replaceChildren(...r.stores.map(([n, addr, tel, hours]) => {
    const li = el('li', '', { className: 'store' }), acts = el('div', '', { className: 'row' });
    acts.append(ext('지도', mapUrl('H Mart ' + addr), 'btn sub'), el('a', tel, { href: 'tel:+1' + tel.replace(/\D/g, ''), className: 'btn sub' }));
    li.append(el('strong', n), el('span', addr), el('span', hours, { className: 'mut' }), acts);
    return li;
  }));
}
$('near').onclick = () => window.open(mapUrl('H Mart near me'), '_blank', 'noopener');

$('exp').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' }));
  el('a', '', { href: url, download: 'jangbogi-backup.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('imp').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const raw = JSON.parse(await f.text());
    if (!raw || !Array.isArray(raw.items)) throw new Error('format');
    if (!confirm('지금 목록과 카드를 백업 내용으로 바꿀까요?')) return;
    db = clean(raw); save(); renderAll(); $('impMsg').textContent = '백업을 불러왔습니다.';
  } catch { $('impMsg').textContent = '이 앱의 백업 파일이 아닙니다.'; }
};

function route() {
  const ids = ['list', 'card', 'shop', 'more'], cur = ids.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'list';
  ids.forEach(i => { $(i).hidden = i !== cur; });
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + cur ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (cur !== 'card') stopScan();
  scrollTo(0, 0); wake();
}
function renderAll() { $('budget').value = db.budget || ''; renderList(); renderCard(); renderShop(); }
addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopScan(); wake(); });

let prompt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; $('install').hidden = false; });
$('install').onclick = () => { prompt?.prompt(); prompt = null; $('install').hidden = true; };
renderAll(); route();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

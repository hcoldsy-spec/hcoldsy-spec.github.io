// 전단과 표를 크게 보는 화면: 확대, 두 손가락 확대, 회전, 앞뒤 넘기기.
const $ = id => document.getElementById(id);
const MAX = 5;
let pages = [], at = 0, zoom = 1, turn = 0, ratio = 1, ticket = 0, timer = 0, sharp = true;

function layout() {
  const base = Math.min($('vStage').clientWidth, 900), side = turn % 2 === 1;
  const w = base * zoom, h = side ? w * ratio : w / ratio; // 화면에 보이는 크기
  Object.assign($('vBox').style, { width: w + 'px', height: h + 'px' });
  Object.assign($('vImg').style, { width: (side ? h : w) + 'px', transform: `translate(-50%,-50%) rotate(${turn * 90}deg)` });
  if (!sharp && w > 500) original();
}
// 원본은 한 장에 4MB가 넘기도 해서, 크게 볼 때만 받는다. ?full은 오프라인 저장에서 빼는 표시
function original() {
  sharp = true;
  const mine = ticket, big = new Image();
  big.onload = () => { if (mine === ticket) $('vImg').src = big.src; };
  big.src = pages[at].src + '?full';
}
// (x, y)에 있던 지점이 그대로 있도록 확대한다.
function zoomTo(z, x = $('vStage').clientWidth / 2, y = $('vStage').clientHeight / 2) {
  const s = $('vStage'), b = $('vBox');
  const fx = (s.scrollLeft + x - b.offsetLeft) / b.offsetWidth, fy = (s.scrollTop + y - b.offsetTop) / b.offsetHeight;
  zoom = Math.min(MAX, Math.max(1, z));
  layout();
  s.scrollTo(b.offsetLeft + fx * b.offsetWidth - x, b.offsetTop + fy * b.offsetHeight - y);
}
function show(i) {
  at = (i + pages.length) % pages.length;
  const p = pages[at], img = $('vImg'), mine = ++ticket;
  zoom = 1; turn = 0; ratio = p.w ? p.w / p.h : 0.75; sharp = p.src === p.thumb;
  img.onload = () => { if (mine === ticket) { ratio = img.naturalWidth / img.naturalHeight; layout(); } };
  img.src = p.thumb;
  $('vCount').textContent = `${at + 1} / ${pages.length}`;
  document.querySelectorAll('.v-nav, [data-v=play]').forEach(b => { b.hidden = pages.length < 2; });
  layout(); $('vStage').scrollTo(0, 0);
}
const acts = {
  in: () => zoomTo(zoom * 1.5), out: () => zoomTo(zoom / 1.5), prev: () => show(at - 1), next: () => show(at + 1), close: () => $('viewer').close(),
  rot: () => { turn = (turn + 1) % 4; layout(); $('vStage').scrollTo(0, 0); }, play: () => play(!timer),
};
function play(on) {
  clearInterval(timer);
  timer = on ? setInterval(() => show(at + 1), 4000) : 0;
  const b = document.querySelector('[data-v=play]');
  b.setAttribute('aria-pressed', on); b.textContent = on ? '❚❚' : '▶';
}
// 첫 단추에 초점 테두리가 생기지 않게 창 자체에 초점을 둔다.
export function modal(d) { if (!d.open) d.showModal(); d.focus({ preventScroll: true }); }
export function openViewer(list, i, label, canAdd) {
  pages = list; $('vImg').alt = label; $('vAdd').hidden = !canAdd; $('vMsg').textContent = '';
  modal($('viewer')); show(i);
}

$('viewer').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) acts[b.dataset.v](); });
$('viewer').addEventListener('close', () => { play(false); ticket++; $('vImg').removeAttribute('src'); });
$('viewer').addEventListener('keydown', e => {
  if (e.target.matches('input')) return;
  const k = { ArrowLeft: 'prev', ArrowRight: 'next', '+': 'in', '=': 'in', '-': 'out' }[e.key];
  if (k) { e.preventDefault(); acts[k](); }
});
addEventListener('resize', () => { if ($('viewer').open) layout(); });

const stage = $('vStage');
const spot = (a, b = a) => { const r = stage.getBoundingClientRect(); return [(a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top]; };
const gap = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
let pinch = null, swipe = null;
stage.addEventListener('dblclick', e => zoomTo(zoom > 1 ? 1 : 2.5, ...spot(e)));
stage.addEventListener('touchstart', e => {
  const t = e.touches;
  pinch = t.length === 2 ? { d: gap(t), z: zoom } : null;
  swipe = t.length === 1 && zoom === 1 ? { x: t[0].clientX, y: t[0].clientY } : null;
}, { passive: true });
stage.addEventListener('touchmove', e => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  zoomTo(pinch.z * gap(e.touches) / pinch.d, ...spot(...e.touches));
}, { passive: false });
stage.addEventListener('touchend', e => {
  const t = e.changedTouches[0], dx = swipe && t.clientX - swipe.x, dy = swipe && t.clientY - swipe.y;
  if (swipe && !e.touches.length && pages.length > 1 && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) show(at + (dx < 0 ? 1 : -1));
  if (e.touches.length < 2) pinch = null;
  if (!e.touches.length) swipe = null;
});

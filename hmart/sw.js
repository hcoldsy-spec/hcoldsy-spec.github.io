// 앱 파일을 바꾸면 버전을 올린다.
const SHELL = 'hmart-v3', DATA = 'hmart-data', PICS = 'hmart-pics';
const FILES = ['./', 'style.css', 'app.js', 'strings.js', 'viewer.js', 'barcode.js', 'montserrat.woff2', 'intro.webp', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png', 'data/tor.json'];
const MAX_PICS = 120;

self.addEventListener('install', e => e.waitUntil(
  caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => /^(jangbogi|hmart)-/.test(k) && ![SHELL, DATA, PICS].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// 전단·소식: 새 것을 먼저 받고, 4초 안에 안 되면 저장해 둔 것을 보여준다.
async function data(e) {
  const c = await caches.open(DATA);
  const net = fetch(e.request, { cache: 'no-cache' }).then(async r => { if (r.ok) await c.put(e.request, r.clone()); return r; });
  e.waitUntil(net.catch(() => {}));
  const old = await c.match(e.request);
  if (!old) return net;
  return Promise.race([net.then(r => r.ok ? r : old, () => old), new Promise(ok => setTimeout(ok, 4000, old))]);
}
// 홈페이지 그림: 본 것은 저장해 매장에서 인터넷이 약해도 다시 보인다. 올릴 때마다 파일 이름이 바뀌므로 다시 확인하지 않는다.
async function picture(e) {
  const c = await caches.open(PICS), old = await c.match(e.request);
  if (old) return old;
  const r = await fetch(e.request);
  if (r.ok || r.type === 'opaque') e.waitUntil(keep(c, e.request, r.clone()).catch(() => {})); // 저장 공간이 없어도 그림은 보인다
  return r;
}
async function keep(c, req, r) {
  await c.put(req, r);
  const keys = await c.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_PICS)).map(k => c.delete(k)));
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/(^|\.)hmart\.ca$/.test(u.hostname)) {
    if (e.request.destination === 'image' && u.pathname.startsWith('/data/') && !u.search) e.respondWith(picture(e));
    return;
  }
  if (!e.request.url.startsWith(self.registration.scope)) return;
  if (u.pathname.includes('/data/') && !u.pathname.endsWith('/tor.json')) return e.respondWith(data(e));
  e.respondWith(caches.open(SHELL).then(async c =>
    await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('./')) || fetch(e.request)));
});

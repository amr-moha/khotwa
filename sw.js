// النت الأول عشان التحديثات توصل فوراً، والنسخة المحفوظة لما النت يقطع.
const CACHE = 'khotwa-12';
const FILES = ['./', 'app.css', 'app.js', 'logic.js', 'look.js', 'store.js', 'notify.js', 'config.js', 'manifest.webmanifest', 'icon-192.png'];
const FONT = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap';
// الخط بيتحفظ من أول زيارة. لو فشل، التطبيق يكمل بخط الجهاز.
async function saveFont(c) {
  const r = await fetch(FONT), css = await r.clone().text();
  await c.put(FONT, r);
  await Promise.all([...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map(m => c.add(m[1])));
}
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  await saveFont(c).catch(() => {});
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('khotwa-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !font)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    if (font) { const hit = await c.match(e.request.url, { ignoreVary: true }); if (hit) return hit; }
    // no-cache: يسأل السيرفر عن الجديد بدل نسخة المتصفح، عشان الملفات متتخلطش بعد أي تحديث
    const get = () => font ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' });
    try {
      // لو النت بطيء جداً نفتح النسخة المحفوظة بعد 4 ثواني بدل ما المستخدم يستنى
      const old = await c.match(e.request, { ignoreSearch: true });
      const r = await (old ? Promise.race([get(), new Promise((_, no) => setTimeout(no, 4000, new Error('slow')))]) : get());
      if (r.ok || r.type === 'opaque') c.put(e.request, r.clone());
      return r;
    } catch (err) {
      const hit = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('./'));
      if (hit) return hit;
      throw err;
    }
  })());
});

// التذكير بيوصل من السيرفر حتى لو التطبيق مقفول
self.addEventListener('push', e => {
  const d = e.data?.json() || {};
  e.waitUntil(self.registration.showNotification(d.title || 'خطوة', { body: d.body || '', tag: d.task, icon: 'icon-192.png', badge: 'icon-192.png', lang: 'ar', dir: 'rtl' }));
});
self.addEventListener('notificationclick', e => {
  const to = e.notification.tag === 'brief' ? 'home' : e.notification.tag?.startsWith('n_') ? 'notes/' + e.notification.tag : 'plan';
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async cs => {
    if (!cs[0]) return self.clients.openWindow('./#' + to);
    await cs[0].focus(); cs[0].postMessage(to);
  }));
});

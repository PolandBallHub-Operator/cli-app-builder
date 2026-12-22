// 仮想HTTPサーバー: app.js が Cache に入れた仮想ファイルを配信する
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (!u.pathname.includes('/__preview__/')) return;
  u.search = ''; if (u.pathname.endsWith('/')) u.pathname += 'index.html';
  e.respondWith(caches.open('preview').then(c => c.match(u.href)).then(r => r || new Response('Not found', { status: 404 })));
});

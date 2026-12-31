// Service worker PWA Paradise Falls.
// Strategi: navigasi network-first (shell selalu segar, fallback cache saat
// offline); aset game same-origin (js/css/glb/png/svg/font lokal) cache-first
// dengan penyegaran latar. PENTING: request lintas origin (API GAS, Firebase)
// TIDAK pernah dicegat/di-cache — data tabungan selalu segar dari server.
const CACHE_NAME = 'paradise-falls-deploy6';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png.b64.txt',
  './icons/icon-512.png.b64.txt',
  './icons/icon-maskable-512.png.b64.txt',
  './icons/apple-touch-icon.png.b64.txt',
];


// Biner (GLB/PNG) disimpan sebagai .b64.txt agar bisa lewat snapshot GitHub
// yang hanya menerima teks UTF-8; di-decode di sini dan di shim index.html.
function b64Response(text, type) {
  const bin = atob(text.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { 'Content-Type': type } });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Lintas origin = API GAS/Firebase/font CDN: biarkan langsung ke jaringan.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/') || url.search.includes('action=')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', clone));
          return response;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  if (/\.(glb|png)$/.test(url.pathname)) {
    const type = url.pathname.endsWith('.glb') ? 'model/gltf-binary' : 'image/png';
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request.url + '.b64.txt')
          .then((r) => r.text())
          .then((t) => {
            const resp = b64Response(t, type);
            const clone = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            return resp;
          });
      }),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached || Response.error());
      return cached || fetchPromise;
    }),
  );
});

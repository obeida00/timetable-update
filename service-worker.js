const CACHE_NAME = 'madrasati-cache-v40';
const urlsToCache = [
  '/',
  '/index.html',
  '/manifest.json',
  '/privacy.html',
  '/logo.png',
  '/icon.png'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return Promise.all(
        urlsToCache.map(u => cache.add(u).catch(err => {
          console.warn('Cache add warning:', u, err);
        }))
      );
    })
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys.map(k => {
          if (k !== CACHE_NAME) return caches.delete(k);
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Only handle same-origin requests; never cache APIs/auth
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
    return;
  }

  // Network First with 3s Timeout & Fallback to Cache for Navigation/Documents
  if (event.request.mode === 'navigate' || event.request.destination === 'document' || url.pathname === '/app' || url.pathname === '/' || url.pathname === '/index.html') {
    const netWithTimeout = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), 3000);
      fetch(event.request).then(resp => {
        clearTimeout(t);
        resolve(resp);
      }, err => {
        clearTimeout(t);
        reject(err);
      });
    });
    event.respondWith(
      netWithTimeout
        .then(networkResponse => {
          if (networkResponse && networkResponse.status === 200) {
            const respClone = networkResponse.clone();
            caches.open(CACHE_NAME).then(cache => {
              cache.put('/', respClone.clone());
              cache.put('/index.html', respClone.clone());
              cache.put('/app', respClone);
              try { cache.put(event.request, networkResponse.clone()); } catch(e){}
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(event.request, { ignoreSearch: true });
          if (cached) return cached;
          const idxCached = await caches.match('/index.html');
          if (idxCached) return idxCached;
          const rootCached = await caches.match('/');
          if (rootCached) return rootCached;
          const appCached = await caches.match('/app');
          if (appCached) return appCached;
          return new Response('<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="UTF-8"><body style="font-family:sans-serif;text-align:center;padding:40px"><h3>لا يوجد اتصال بالإنترنت</h3><p>افتح الصفحة مرة واحدة مع الإنترنت لحفظها للعمل أوفلاين.</p></body></html>', {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          });
        })
    );
    return;
  }

  // Cache First with Network Fallback for same-origin assets
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(cachedResponse => {
      if (cachedResponse) {
        fetch(event.request).then(networkResponse => {
          if (networkResponse && networkResponse.status === 200) {
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, networkResponse));
          }
        }).catch(() => {});
        return cachedResponse;
      }
      return fetch(event.request)
        .then(networkResponse => {
          if (networkResponse && networkResponse.status === 200) {
            const respClone = networkResponse.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, respClone));
          }
          return networkResponse;
        })
        .catch(() => new Response('', { status: 504 }));
    })
  );
});

self.addEventListener('push', event => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = { title: 'بوابة مدرستي', body: event.data.text() };
    }
  }

  const options = {
    body: data.body || 'لديك إشعار جديد من بوابة مدرستي',
    icon: '/icon.png',
    badge: '/icon.png',
    vibrate: [200, 100, 200, 100, 200], // نمط اهتزاز للتنبيه
    priority: 'high', // أولوية عالية
    requireInteraction: true, // إبقاء الإشعار حتى يتفاعل معه المستخدم
    data: {
      url: data.url || '/app'
    }
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'بوابة مدرستي', options)
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    clients.openWindow(event.notification.data.url)
  );
});
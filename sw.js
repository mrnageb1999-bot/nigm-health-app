/* نجم الصحة — Service Worker: تشغيل أوفلاين بعد أول فتح */
const CACHE = "nigm-health-v16";
const ASSETS = [
  ".",
  "index.html",
  "styles.css",
  "app.js",
  "data.js",
  "manifest.json",
  "assets/nigm-logo.jpg",
  "assets/ministry-logo.jpg",
  "assets/who-logo.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/icon-maskable-512.png",
  "assets/apple-touch-icon.png",
  "assets/voice/greeting.mp3",
  "assets/voice/waiting.mp3"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // طلبات خارجية (مزامنة الإجابات، نموذج الأسئلة، روابط المصادر) تعدي للشبكة مباشرة
  if (url.origin !== self.location.origin || e.request.method !== "GET") return;
  // ملفات التطبيق: الشبكة أولًا عشان التحديثات توصل، والكاش بديل أوفلاين
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

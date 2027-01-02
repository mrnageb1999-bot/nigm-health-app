/* المثقف الصحي — Service Worker: تشغيل أوفلاين بعد أول فتح */
const CACHE = "nigm-health-v63";
/* صوت إجابات نجم (شاكر): بيتحمل عند الطلب من Cloudflare Pages وبيتخزن هنا بعد أول سماع */
const AUDIO_CACHE = "nigm-answer-audio-v1";
const AUDIO_PREFIX = "https://nigm-audio.pages.dev/"; /* إجابات نجم audio/ والمقالات articles/ والموضوعات topics/ */
const ASSETS = [
  ".",
  "index.html",
  "styles.css",
  "app.js",
  "data.js",
  "manifest.json",
  "assets/nigm-logo.jpg",
  "assets/nigm-star.jpg",
  "assets/ministry-logo.jpg",
  "assets/who-logo.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/icon-maskable-512.png",
  "assets/apple-touch-icon.png",
  "assets/voice/greeting.mp3",
  "assets/voice/waiting.mp3",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== AUDIO_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // صوت الإجابات: الكاش أولًا، والشبكة عند أول سماع بس
  if (e.request.method === "GET" && e.request.url.startsWith(AUDIO_PREFIX)) {
    e.respondWith(
      caches.open(AUDIO_CACHE).then((c) =>
        c.match(e.request).then((hit) =>
          hit ||
          fetch(e.request).then((res) => {
            if (res.ok) c.put(e.request, res.clone());
            return res;
          })
        )
      )
    );
    return;
  }
  // طلبات خارجية (مزامنة الإجابات، نموذج الأسئلة، روابط المصادر) تعدي للشبكة مباشرة
  if (url.origin !== self.location.origin || e.request.method !== "GET") return;
  // ملفات التطبيق: الكاش أولًا عشان الفتح يبقى فوري حتى على نت ضعيف،
  // والتحديث بيتنزل في الخلفية للفتحة الجاية (وكل نشر بيرفع رقم الكاش)
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => {
      const refresh = fetch(e.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || refresh;
    })
  );
});

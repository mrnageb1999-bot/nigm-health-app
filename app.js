/* المثقف الصحي — نسخة مستقلة (ويب + APK) — بتشتغل أوفلاين من file:// من غير أي خادم */
(function () {
"use strict";
var D = (typeof NIGM_DATA !== "undefined") ? NIGM_DATA : null;
if (!D) return;
var UI = D.uiTexts, TPL = D.templates, M = D.matching;

/* وسيط الذكاء الاصطناعي (الحل الهجين): لو المطابقة المحلية ما لقتش
   إجابة واثقة والسؤال صحي وفي نت، التطبيق بيبعت السؤال + أقرب
   إجابات موثقة للوسيط، والوسيط بيرد منها بس بمفتاح مخفي عنده.
   حط عنوان الـWorker المنشور هنا مكان الـplaceholder عشان يشتغل؛
   طول ما هو placeholder، نجم بيشتغل محليًا زي ما هو بالظبط. */
/* إصدار التطبيق الحالي — لازم يطابق versionName في الـAPK، وبيتقارن
   بأحدث إصدار على GitHub Releases عشان التطبيق ينبّه لو في تحديث */
var APP_VERSION = "50.0";
var UPDATE_CHECK = {
  apiUrl: "https://api.github.com/repos/mrnageb1999-bot/nigm-health-app/releases/latest",
  dismissedKey: "nigm_update_dismissed",
  timeoutMs: 8000
};
function parseVersionParts(v) {
  return String(v || "").replace(/^v/i, "").split(".").map(function (x) {
    var n = parseInt(x, 10); return isNaN(n) ? 0 : n;
  });
}
function isNewerVersion(latest, current) {
  var a = parseVersionParts(latest), b = parseVersionParts(current);
  for (var i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}
var updateCheckDone = false;
var updateInfo = null;          /* {version, url} للإصدار المتاح */
var updateDownloading = false;
var updateDownloaded = false;
var lastUpdateCheckStatus = ""; /* newer | uptodate | error */

/* نافذة التحديث: الإصدار المثبت والمتاح + تنزيل/فحص/رجوع */
function closeUpdateModal() {
  var old = document.getElementById("update-modal");
  if (old) old.remove();
}
function dismissUpdate() {
  if (updateInfo) {
    try { localStorage.setItem(UPDATE_CHECK.dismissedKey, updateInfo.version); } catch (e) {}
  }
  closeUpdateModal();
}
function showUpdateModal(version, url) {
  if (typeof document === "undefined" || !document.body) return;
  updateInfo = { version: version, url: url };
  closeUpdateModal();
  var oldBar = document.getElementById("update-banner");
  if (oldBar) oldBar.remove();
  var wrap = document.createElement("div");
  wrap.id = "update-modal";
  wrap.innerHTML =
    '<div class="update-card" role="dialog" aria-modal="true" aria-label="تحديثات المثقف الصحي">' +
      '<div class="update-head"><span class="update-refresh" aria-hidden="true">↻</span>' +
      '<h2>تحديثات المثقف الصحي</h2></div>' +
      '<p class="update-lead">في إصدار جديد جاهز للتنزيل.</p>' +
      '<div class="update-versions">' +
        '<div class="update-vrow"><span>الإصدار المثبّت</span><b dir="ltr">' + esc(APP_VERSION) + '</b></div>' +
        '<div class="update-vrow"><span>الإصدار المتاح</span><b dir="ltr">' + esc(version) + '</b></div>' +
      '</div>' +
      '<p class="update-status" aria-live="polite"></p>' +
      '<button type="button" class="update-download">تنزيل التحديث</button>' +
      '<div class="update-actions">' +
        '<button type="button" class="update-recheck">فحص مرة تانية</button>' +
        '<button type="button" class="update-back">رجوع</button>' +
      '</div>' +
    '</div>';
  wrap.querySelector(".update-download").addEventListener("click", startUpdateDownload);
  wrap.querySelector(".update-back").addEventListener("click", dismissUpdate);
  wrap.querySelector(".update-recheck").addEventListener("click", function () {
    var status = wrap.querySelector(".update-status");
    status.textContent = "بنفحص دلوقتي…";
    checkForUpdate(null, { force: true, ignoreDismissed: true }).then(function (res) {
      if (!document.getElementById("update-modal")) return;
      if (res && res.version) {
        status.textContent = res.version === version
          ? "ده أحدث إصدار متاح، نزّله من الزرار اللي فوق."
          : "في إصدار أحدث كمان: " + res.version;
      } else if (lastUpdateCheckStatus === "uptodate") {
        status.textContent = "انت على أحدث إصدار.";
      } else {
        status.textContent = "مش قادرين نفحص دلوقتي، اتأكد من النت وحاول تاني.";
      }
    });
  });
  wrap.addEventListener("click", function (ev) { if (ev.target === wrap) dismissUpdate(); });
  document.body.appendChild(wrap);
}

/* شريط تقدم التنزيل فوق الشاشة */
function updateProgressBar() {
  var bar = document.getElementById("update-progress");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "update-progress";
    document.body.appendChild(bar);
  }
  return bar;
}
function showUpdateProgress(pct) {
  var bar = updateProgressBar();
  pct = Math.max(0, Math.min(100, Math.round(pct || 0)));
  bar.innerHTML =
    '<div class="update-progress-text">المثقف الصحي · تنزيل التحديث: <b dir="ltr">' + pct + '%</b></div>' +
    '<div class="update-progress-track"><div class="update-progress-fill" style="width:' + pct + '%"></div></div>';
}
function showUpdateDone() {
  updateDownloading = false;
  updateDownloaded = true;
  var bar = updateProgressBar();
  bar.innerHTML =
    '<div class="update-progress-text">اكتمل تنزيل التحديث، جاهز للتثبيت.</div>' +
    '<div class="update-progress-actions">' +
      '<button type="button" class="update-install">تثبيت التحديث</button>' +
      '<button type="button" class="update-progress-back">رجوع</button>' +
    '</div>';
  bar.querySelector(".update-install").addEventListener("click", installUpdate);
  bar.querySelector(".update-progress-back").addEventListener("click", function () { bar.remove(); });
}
function showUpdateError() {
  updateDownloading = false;
  var bar = updateProgressBar();
  bar.innerHTML =
    '<div class="update-progress-text">فشل تنزيل التحديث، اتأكد من النت وحاول تاني.</div>' +
    '<div class="update-progress-actions">' +
      '<button type="button" class="update-retry">محاولة تانية</button>' +
      '<button type="button" class="update-progress-back">رجوع</button>' +
    '</div>';
  bar.querySelector(".update-retry").addEventListener("click", startUpdateDownload);
  bar.querySelector(".update-progress-back").addEventListener("click", function () { bar.remove(); });
}
function installUpdate() {
  /* في الأندرويد الجسر الأصلي بيفتح مثبّت النظام على الملف المحمّل.
     من غير جسر (ويب/نسخة قديمة) بنفتح لينك التحميل في المتصفح كبديل. */
  if (typeof window !== "undefined" && window.AndroidUpdate && window.AndroidUpdate.install) {
    window.AndroidUpdate.install();
    return;
  }
  if (updateInfo && updateInfo.url) window.open(updateInfo.url, "_blank");
}
function startUpdateDownload() {
  if (!updateInfo || updateDownloading) return;
  updateDownloading = true;
  updateDownloaded = false;
  closeUpdateModal();
  showUpdateProgress(0);
  /* الأندرويد: تنزيل أصلي بـDownloadManager مع تقدم حقيقي وتثبيت من الملف */
  if (typeof window !== "undefined" && window.AndroidUpdate && window.AndroidUpdate.download) {
    try { window.AndroidUpdate.download(updateInfo.url); return; }
    catch (e) { /* نكمل بالبديل تحت */ }
  }
  /* بديل: تنزيل بالـfetch مع نسبة حقيقية من حجم الملف */
  if (typeof fetch === "undefined") { showUpdateError(); return; }
  fetch(updateInfo.url).then(function (res) {
    if (!res || !res.ok) throw new Error("download failed");
    var total = parseInt(res.headers.get("content-length") || "0", 10);
    if (!res.body || !res.body.getReader) return res.blob();
    var reader = res.body.getReader(), chunks = [], loaded = 0;
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) return new Blob(chunks);
        chunks.push(r.value);
        loaded += r.value.length;
        if (total > 0) showUpdateProgress(loaded * 100 / total);
        return pump();
      });
    }
    return pump();
  }).then(function () {
    showUpdateProgress(100);
    showUpdateDone();
  }).catch(function () { showUpdateError(); });
}
/* نداءات الجسر الأصلي في الأندرويد */
if (typeof window !== "undefined") {
  window.__nigmUpdateProgress = function (pct) { if (updateDownloading) showUpdateProgress(pct); };
  window.__nigmUpdateDone = function () { showUpdateProgress(100); showUpdateDone(); };
  window.__nigmUpdateError = function () { showUpdateError(); };
}
/* فحص تحديث عند الفتح — نسخة الأندرويد بس (file://)؛ نسخة الويب
   بتتحدث لوحدها. أي فشل (مفيش نت/الخدمة واقعة) بيعدي في صمت. */
function checkForUpdate(fetchFn, opts) {
  opts = opts || {};
  if (updateCheckDone && !opts.force) return Promise.resolve(null);
  if (typeof location === "undefined" || location.protocol !== "file:") return Promise.resolve(null);
  var f = fetchFn || (typeof fetch !== "undefined" ? fetch : null);
  if (!f) return Promise.resolve(null);
  updateCheckDone = true;
  var reqOpts = { headers: { "Accept": "application/vnd.github+json" } };
  var timer = null;
  if (typeof AbortController !== "undefined") {
    var ctl = new AbortController();
    reqOpts.signal = ctl.signal;
    timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, UPDATE_CHECK.timeoutMs);
  }
  return f(UPDATE_CHECK.apiUrl, reqOpts).then(function (res) {
    if (timer) clearTimeout(timer);
    if (!res || !res.ok) { lastUpdateCheckStatus = "error"; return null; }
    return res.json();
  }).then(function (rel) {
    if (!rel || !rel.tag_name) { if (!lastUpdateCheckStatus) lastUpdateCheckStatus = "error"; return null; }
    var latest = String(rel.tag_name).replace(/^v/i, "");
    if (!isNewerVersion(latest, APP_VERSION)) { lastUpdateCheckStatus = "uptodate"; return null; }
    var dismissed = null;
    try { dismissed = localStorage.getItem(UPDATE_CHECK.dismissedKey); } catch (e) {}
    if (dismissed === latest && !opts.ignoreDismissed) { lastUpdateCheckStatus = "newer"; return null; }
    var apk = (rel.assets || []).filter(function (a) {
      return a && /\.apk$/i.test(a.name || "") && a.browser_download_url;
    })[0];
    var url = apk ? apk.browser_download_url : rel.html_url;
    if (!url) { lastUpdateCheckStatus = "error"; return null; }
    lastUpdateCheckStatus = "newer";
    showUpdateModal(latest, url);
    return { version: latest, url: url };
  }).catch(function () {
    if (timer) clearTimeout(timer);
    lastUpdateCheckStatus = "error";
    return null;
  });
}

var NIGM_AI = {
  proxyUrl: "https://nigm-ai.mrnageb1999.workers.dev/ask",
  timeoutMs: 20000
};

/* ================= أدوات عامة ================= */
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function nl2br(s) { return esc(s).replace(/\n/g, "<br>"); }
function sourceDetails(name, url) {
  if (!name && !url) return "";
  var body = url
    ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(name || url) + "</a>"
    : esc(name);
  return '<details class="source msg-source"><summary>المصدر</summary><div class="source-body">' + body + "</div></details>";
}

/* ================= التطبيع والمطابقة (من nigmMatching) ================= */
var TYPO = M.typoFixes || {};
/* عبارات عامية مصرية معناها موضوع صحي محدد، بتتحول لصيغته الموثقة قبل
   المطابقة عشان «دور تمشية/بطني ماشية» تتفهم إسهال و«دماغي واجعاني»
   تتفهم صداع، في كل الموضوعات مش البرد بس. الصيغ هنا بعد التطبيع
   (ة→ه، ى→ي، إ→ا). */
var COLLOQUIAL_PHRASES = [
  [/مناخير[يهك]? سايبه/g, "رشح برد"], [/مناخير[يهك]? مسدوده/g, "احتقان انف برد"],
  [/مناخير[يهك]? بتنزف/g, "نزيف الانف"], [/بطن[يهك]? (سايبه|ماشيه)/g, "اسهال اعمل ايه"],
  [/دور تمشيه/g, "اسهال اعمل ايه"], [/دور اسهال/g, "اسهال اعمل ايه"], [/دور زكام/g, "برد زكام"],
  [/دور رشح/g, "برد رشح"], [/نزله برد/g, "برد"], [/بطن[يهك]? مقفوله/g, "امساك"],
  [/مش (بعرف|عارف|قادر|قادره) ادخل الحمام/g, "امساك"], [/صعوبه في الاخراج/g, "امساك"],
  [/دماغ[يهك]? واجعاني/g, "صداع"], [/راس[يهك]? واجعاني/g, "صداع"],
  [/(دماغي|راسي) هتنفجر/g, "صداع نصفي"], [/معدتي قلبه/g, "غثيان قيء"],
  [/نفسي غامه/g, "غثيان"], [/عايز ارجع/g, "غثيان قيء"], [/عايزه ارجع/g, "غثيان قيء"],
  [/حامل وبترجع/g, "حامل غثيان قيء الحمل"], [/حامل وترجيع/g, "حامل غثيان قيء الحمل"],
  [/حامل في اول شهر/g, "حامل تغذيه الحامل"], [/لوز[يهك]? وارمه/g, "زور لوز التهاب"],
  [/حلقي واجعني/g, "زور"], [/حبوب في وشي/g, "حبوب الشباب"], [/حبوب وشي/g, "حبوب الشباب"],
  [/شعري بيقع/g, "تساقط شعر"], [/شعرها بيقع/g, "تساقط شعر"],
  [/مضغوط من الشغل/g, "احتراق نفسي شغل"], [/محترق من الشغل/g, "احتراق نفسي"],
  [/مش بيحصل حمل/g, "تاخر الحمل"], [/اكشف علي صدري بدري/g, "فحص الثدي"],
  [/كلكعه في صدري/g, "كتله ثدي"], [/جسمي مكسر/g, "تعب برد"], [/جسمي مهدود/g, "تعب"],
  [/مفيش طاقه/g, "تعب ارهاق"], [/بيبل السرير/g, "يبل سريره تبول"],
  [/بيعمل حمام وهو نايم/g, "تبول لاارادي"], [/ضغط[يهك]? واطي/g, "ضغط"],
  [/فقر دم/g, "انيميا نقص حديد"], [/حرقان وانا بعمل حمام/g, "حرقان البول"],
  [/مش بعرف انام/g, "نوم ارق"], [/نومي وحش/g, "نوم"], [/لبني قليل/g, "رضاعه لبن قليل"],
  [/حركه البيبي قلت/g, "حركه الجنين"],
  [/سكر الحمل/g, "سكر الحمل جلوكوز"], [/جسم[يهك]? بيخس/g, "خسسان نزول وزن"], [/وزن[يهك]? بينزل/g, "خسسان نزول وزن"],
  [/(بيخس|بخس|خسيت) من غير/g, "خسسان نزول وزن"], [/نزول (في )?الوزن/g, "خسسان نزول وزن"],
  [/رفيع اوي/g, "نحافه خسسان"], [/نحيف اوي/g, "نحافه خسسان"],
  [/عايز اخس/g, "اخس تخسيس"], [/عايزه اخس/g, "اخس تخسيس"], [/هقع/g, "دايخ هيقع"],
  [/هيغمي عليا/g, "دايخ هيقع اغماء"], [/دور كحه/g, "كحه"], [/دور مغص/g, "مغص"],
  [/دور ترجيع/g, "ترجيع غثيان"], [/دور دوخه/g, "دوخه"],
  [/رجل[يهك]? (ورمه|وارمه|منفوخه)/g, "تورم رجلين"], [/كاحل[يهك]? وارم/g, "تورم رجلين"],
  [/تورم (في )?(الرجل|القدم)/g, "تورم رجلين"], [/رجليها وارمه/g, "تورم رجلين"]
];
function normalize(s) {
  var out = String(s || "").toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[\u0625\u0623\u0622\u0627]/g, "\u0627")
    .replace(/\u0629/g, "\u0647").replace(/\u0649/g, "\u064A")
    .replace(/\u0624/g, "\u0648").replace(/\u0626/g, "\u064A")
    .replace(/[\u061F\u060C\u061B\u00AB\u00BB\u201C\u201D\u2018\u2019]/g, " ")
    .replace(/[^a-z0-9\u0621-\u064A\s]/g, " ")
    .replace(/\s+/g, " ").trim();
  if (!out) return "";
  COLLOQUIAL_PHRASES.forEach(function (pair) { out = out.replace(pair[0], pair[1]); });
  return out.split(" ").map(function (w) { return TYPO[w] || w; }).join(" ");
}
var TOKENS_CACHE = {};
function tokensOf(s) {
  if (TOKENS_CACHE[s]) return TOKENS_CACHE[s].slice();
  var n = normalize(s), out = n ? n.split(" ") : [];
  TOKENS_CACHE[s] = out;
  return out.slice();
}
function stemWord(w) {
  var s = w || "";
  if (s.length > 5 && /^(وال|بال|كال|فال)/.test(s)) s = s.slice(3);
  else if (s.length > 4 && s.indexOf("لل") === 0) s = s.slice(2);
  else if (s.length > 4 && s.indexOf("ال") === 0) s = s.slice(2);
  if (s.length >= 5 && /(ها|هم|نا)$/.test(s)) s = s.slice(0, -2);
  /* ضمير ملكية: ضغطه/ضغطك/قلبك/بنتك، وتاء مربوطة مكتوبة ه: تغذيه/ركبه.
     «ية» بتقف عند الياء: علاجيه→علاجي مش علاج، وراثيه→وراثي */
  var hadYaHe = /يه$/.test(s);
  if (s.length >= 4 && /[هك]$/.test(s) && !/(ها|هم|نا)$/.test(s)) s = s.slice(0, -1);
  /* ضمير المتكلم في آخر الفعل العامي: بتوجعني/تطعيمي/حرارتي */
  if (s.length >= 6 && /ني$/.test(s)) s = s.slice(0, -2);
  if (!hadYaHe && s.length >= 4 && /ي$/.test(s)) s = s.slice(0, -1);
  return s;
}
var GENERIC_STEMS = {};
(M.genericTokens || []).forEach(function (w) { GENERIC_STEMS[stemWord(normalize(w))] = 1; });
/* كلمات حشو الحكاية العامية: أشخاص وأزمنة وأفعال كلام وصفات عامة،
   وجودها في السؤال ما يغيّرش الموضوع، فما تخففش المطابقة ولا تعاقبها.
   «نظام/غذائي» كلمات شكل عامة: الموضوع في الكلمة المميزة اللي بعدها
   (الطيبات/كيتو/تسمم)، والسؤال العام عن نظام غذائي ما يروحش لإجابة خاصة. */
["كنت", "كان", "كانت", "يكون", "بتكون", "صاحبي", "صاحبتي", "جارتي", "جارتنا", "جارنا",
 "نصحني", "نصحتني", "قالي", "قالتلي", "قالولي", "بيقول", "بتقول", "عندها", "عنده", "عندهم",
 "سنين", "سنه", "سنوات", "شهرين", "شهور", "اسبوعين", "نص", "رايك", "بفكر", "فكرت",
 "امي", "ابويا", "اخويا", "اختي", "مراتي", "جوزي", "حماتي", "اوي", "جدا", "خالص", "كتير",
 "شويه", "بسرعه", "طول", "دايما", "احسن", "افضل", "لازم", "ينفع", "امشي", "بمشي", "همشي",
 "يمشي", "اخدت", "بياخد", "بتاخد", "باخد", "تاخد", "ياخد", "اخدش", "عملت", "يعمل", "تعمل",
 "بتتعمل", "هنعمل", "نعمل", "ناخد", "معانا", "رحت", "اروح", "يروح", "نروح", "هنروح", "لسه",
 "قرب", "قريب", "زمان", "فعلا", "بجد", "اوقات", "ساعات", "مره", "مرات", "يومين", "امبارح",
 "النهارده", "بكره", "نظام", "غذائي", "غذاء", "وجبه", "وجبات", "التالت", "الثاني", "الاول",
 "الرابع", "الخامس", "السادس", "عشان", "علشان", "كمان", "بس", "طب", "طيب", "ماشي", "خلاص",
 "واحد", "واحده", "ناس", "فتره", "فاتت", "اللي", "بيشتكي", "بتشتكي", "تعبان", "تعبانه",
 "خايف", "خايفين", "عايزين", "عايزه", "عاوزين", "بيه", "بيها", "اعمله", "اعملها",
 "عمله", "عملها", "دكتور", "الدكتور", "بيفرق", "يفرق", "يتعمل", "تتعمل", "الكلام",
 "خصوصا", "فجاه", "لحد", "بقاله", "بقالها", "جدي", "جدتي", "الجاي",
 "هياخد", "هيتعب", "بعده", "حولني", "وقت", "قد", "نعرف", "بتاعه", "بتاع", "خطيبتي",
 "خطيبي", "بعيد", "يطلع", "تطلع", "بيخرج", "زي", "نساعده", "نساعد", "لمين", "بيجيلي",
 "بيجي", "بحس", "اني", "هموت", "وقتها", "بيشرب", "الفضيحه", "حالات", "انه", "الشارع",
 "بسيط", "بسيطه", "بيقولي", "بتقولي", "يجيني", "بدري", "نفسي", "احميه", "يحمي",
 "بالظبط", "متلازمه", "فرح", "محتاجه", "محتاج", "قادرين", "تكلفتها",
 "تكلفه", "دلوقتي", "عارفين", "الاخبار", "ظهر", "بلد", "الليل", "ليل", "النهار",
 "حاسس", "حاسه", "جامد", "جامده", "شديد", "شديده", "ناشف", "ناشفه", "خفيف", "خفيفه",
 "اقوم", "يقوم", "قليل", "قليله", "وارم", "وارمه", "ملتهب", "ملتهبه", "اجوع", "جوعان"].forEach(function (w) {
  GENERIC_STEMS[stemWord(normalize(w))] = 1;
});
/* حشو بصيغته الحرفية بس، عشان جذعه كلمة موضوع: سمعنا/سمع، بالليل/ليل */
var EXACT_GENERIC = { "سمعنا": 1, "وسمعنا": 1, "بالليل": 1, "برده": 1, "وبرده": 1 };
function isGenericToken(w) {
  if (EXACT_GENERIC[w]) return true;
  if (GENERIC_STEMS[stemWord(w)]) return true;
  if (w.length > 2 && (w.charAt(0) === "و" || w.charAt(0) === "ف"))
    return !!GENERIC_STEMS[stemWord(w.slice(1))];
  return false;
}
function contentTokens(q) {
  var seen = {}, distinctive = [], generic = [];
  tokensOf(q).forEach(function (t) {
    var s = stemWord(t);
    if (!s || seen[s]) return;
    seen[s] = 1;
    /* أرقام صغيرة (سن/حرارة/جرعة) حشو، والأرقام الطويلة (خط ساخن/حملة) مميزة */
    if (isGenericToken(t) || t.length <= 1 || /^[0-9]{1,2}$/.test(t)) generic.push(t);
    else distinctive.push(t);
  });
  return { distinctive: distinctive, generic: generic };
}
/* مسافة تحرير مع تبديل حرفين متجاورين كغلطة واحدة */
function editDist(a, b) {
  var la = a.length, lb = b.length, i, j;
  if (Math.abs(la - lb) > 2) return 99;
  var d = [];
  for (i = 0; i <= la; i++) { d[i] = [i]; }
  for (j = 0; j <= lb; j++) d[0][j] = j;
  for (i = 1; i <= la; i++) for (j = 1; j <= lb; j++) {
    var cost = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
      d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[la][lb];
}
function verbForms(w) {
  var out = [w], cur = [w];
  for (var k = 0; k < 2; k++) {
    var next = [];
    cur.forEach(function (x) {
      if (x.length >= 4 && /^[بيتنا]/.test(x)) { next.push(x.slice(1)); out.push(x.slice(1)); }
    });
    cur = next;
  }
  return out;
}
function wordMatch(a, b) {
  var sa = stemWord(a), sb = stemWord(b);
  if (!sa || !sb) return false;
  if (sa === sb) return true;
  var fa = verbForms(sa), fb = verbForms(sb), i, j;
  for (i = 0; i < fa.length; i++) for (j = 0; j < fb.length; j++)
    if (fa[i] === fb[j] && fa[i].length >= 3) return true;
  var short = sa.length <= sb.length ? sa : sb, long = sa.length <= sb.length ? sb : sa;
  if (long.indexOf(short) === 0) {
    if (short.length >= 5) return true;
    if (short.length === 4 && /^(ات|ين|ون|ه|ي)$/.test(long.slice(4))) return true;
  }
  var minLen = Math.min(sa.length, sb.length);
  if (minLen >= 7 && sa.slice(0, 2) === sb.slice(0, 2)) return editDist(sa, sb) <= 2;
  if (minLen >= 5) return editDist(sa, sb) <= 1;
  return false;
}
var SYN_BY_STEM = {};
(M.synonymGroups || []).forEach(function (g) {
  var stems = g.map(function (w) { return stemWord(normalize(w)); });
  g.forEach(function (w) {
    var key = stemWord(normalize(w));
    SYN_BY_STEM[key] = (SYN_BY_STEM[key] || []).concat(stems);
  });
});
function synonymTerms(qtok) { return SYN_BY_STEM[stemWord(qtok)] || []; }
/* مرادفات عامية دقيقة المعنى: بتتحسب مطابقة حقيقية (مستوى 2) مش مجرد
   قرابة، وأهمها التمييز بنت/إناث عن ابن/ذكور عشان ختان الإناث ما يتلخبطش
   بختان الذكور لما السؤال يتحكي بصيغة «بنتي... ختان». */
var STRONG_SYN_BY_STEM = {};
[["بنتي", "بنت", "بنات", "اناث", "انثي"],
 ["ابني", "ولد", "اولاد", "ذكور", "ذكر"],
 ["ختان", "طهاره", "طهور", "اطهر"],
 ["قرايب", "اقارب", "قرابه"],
 ["ترجيع", "غثيان", "قيء", "استفراغ"],
 ["سخن", "سخونيه", "حراره", "حمي"],
 ["بيكح", "كحه", "سعال", "يكح", "بتكح"],
 ["وجع", "الم", "بيوجع", "يوجع", "وجعني", "بتوجع", "بيوجعني", "بتوجعني"],
 ["اخس", "خس", "تخسيس", "خسر"],
 ["بيخس", "بخس", "خسسان", "نحافه", "نحيف", "رفيع"],
 ["مكتئب", "اكتئاب"],
 ["عض", "عضه"],
 ["اتعدي", "عدوي", "معديه"],
 ["بيعلا", "عالي", "ارتفاع"],
 ["بيصدع", "صداع"],
 ["يدوخ", "دوخه", "دوار"],
 ["رجله", "رجلين", "قدم", "رجل"],
 ["يبطل", "ابطل", "اقلاع"],
 ["سري", "سريه"],
 ["نوبات", "نوبه"],
 ["اوقف", "ايقاف", "وقف"],
 ["زايد", "زياده", "تخين", "سمنه"],
 ["اكل", "تاكل", "ياكل", "بياكل"],
 ["حامل", "حمل", "حوامل"],
 ["تطعيم", "لقاح", "تحصين"],
 ["سكر", "سكري"],
 ["مخدرات", "ادمان", "مدمن"],
 ["سجاير", "تدخين", "شيشه", "فيب", "دخان"],
 ["برد", "زكام", "رشح", "رشحان", "نزله", "عطس", "بيعطس", "عطسان"],
 ["مناخير", "انف", "جيوب", "احتقان"],
 ["اسهال", "تمشيه"], ["امساك"], ["صداع", "دماغي", "راسي", "شقيقه"],
 ["كحه", "سعال", "بكح", "بيكح", "بتكح", "يكح", "كحيت", "كحان"],
 ["سخونيه", "سخونه", "حراره", "حمي", "سخن", "سخنت", "مولع"],
 ["ترجيع", "غثيان", "قيء", "استفراغ", "بيرجع", "رجعت"],
 ["دوخه", "دوار", "بدوخ", "بيدوخ", "دايخ", "دوخان", "هبوط"],
 ["تعب", "ارهاق", "مهدود", "خمول", "كسلان"],
 ["حساسيه", "هرش", "بيهرش", "حكه", "هرشان"],
 ["ضغط", "واطي", "منخفض"], ["انيميا", "هيموجلوبين", "شحوب"],
 ["اسنان", "سنان", "ضرس", "ضروس", "لثه", "تسوس"],
 ["عين", "عيني", "نظر", "بصر", "زغلله"],
 ["جلد", "بشره", "طفح", "اكزيما", "صدفيه"],
 ["شعر", "تساقط"], ["نفسيه", "اكتئاب", "قلق", "توتر", "مضغوط", "احتراق", "هلع", "مخنوق"],
 ["حمل", "حامل", "حوامل", "جنين", "احمل"], ["رضاعه", "برضع", "بترضع", "ثدي"],
 ["تنظيم", "وسيله", "لولب"], ["جواز", "زواج", "متجوز", "عريس", "عروسه"],
 ["اخس", "تخسيس", "رجيم", "سمنه", "كرش", "تخين", "وزن"],
 ["نوم", "ارق", "سهر", "شخير", "انام", "نعسان"],
 ["ركبه", "خشونه", "مفاصل", "عظام"], ["ضهر", "ظهر"],
 ["كلي", "كلى", "حصوه", "حصوات", "مسالك"],
 ["حرق", "اتحرق", "حروق", "لسعه"], ["عض", "عضه", "قرصه", "لدغه", "لسع"],
 ["شرق", "اختنق", "اختناق", "بيشرق"], ["نزيف", "بينزف", "نزفت"],
 ["كسر", "مكسور", "اتكسر", "جبس"], ["موبايل", "شاشات", "انترنت", "سوشيال"],
 ["اكل", "تغذيه", "غذاء", "فطار", "وجبه"], ["ميه", "مياه", "ماء", "عطش"],
 ["قلب", "جلطه", "خفقان", "نغزه"], ["سكر", "سكري", "انسولين"],
 ["غده", "درقيه", "هرمون"], ["فيتامين", "مكمل", "كالسيوم"],
 ["مناعه", "عدوي", "فيروس", "بكتيريا"], ["سرطان", "ورم", "اورام", "كتله", "كلكعه"],
 ["دوره", "شهريه", "طمث", "بريود"], ["مبايض", "تكيس", "رحم", "افرازات"],
 ["طفل", "اطفال", "رضيع", "مولود", "عيال", "بيبي"],
 ["مدرسه", "طالب", "طلاب", "تلميذ"], ["عمليه", "جراحه", "قيصريه", "ولاده"],
 ["تحليل", "فحص", "كشف", "اشعه", "سونار"], ["دواء", "دوا", "علاج", "مسكن"],
 ["اسعاف", "اسعافات", "طوارئ"], ["قمل", "حشرات", "ناموس", "بعوض"],
 ["ديدان", "طفيليات", "اميبا"], ["كبد", "كبدي"],
 ["رئه", "تنفس", "ربو"], ["ودن", "اذن", "سمع", "طنين"],
 ["زور", "حلق", "لوز", "بلع"], ["بطن", "معده", "قولون", "امعاء", "مغص", "انتفاخ", "غازات"],
 ["حموضه", "ارتجاع", "حرقان"], ["عظام", "هشاشه", "كسور"],
 ["ذاكره", "نسيان", "زهايمر", "خرف"], ["خصوبه", "انجاب", "عقم"],
 ["بروستاتا", "خصيه", "دوالي"], ["بلوغ", "مراهقه", "احتلام"],
 ["عنف", "ضرب", "تهديد", "ابتزاز", "تحرش"],
 ["ادمان", "مخدرات", "مدمن", "تعاطي", "حشيش", "ترامادول"],
 ["ندوه", "توعيه", "محاضره", "مشوره"], ["مبادره", "حمله", "قافله", "قوافل"],
 ["تبرع", "بلازما"], ["وزن", "طول", "تقزم", "نمو", "قصر"],
 ["اكل", "فطام"], ["سمنه", "بدانه"]].forEach(function (g) {
  var stems = g.map(function (w) { return stemWord(normalize(w)); });
  g.forEach(function (w) {
    var key = stemWord(normalize(w));
    STRONG_SYN_BY_STEM[key] = (STRONG_SYN_BY_STEM[key] || []).concat(stems);
  });
});
function matchLevel(qtok, words) {
  /* واو/فاء العطف ملزوقة في الكلمة: وحرارته، والطيبات، فالختان */
  var variants = [qtok];
  if (qtok.length >= 4 && (qtok.charAt(0) === "و" || qtok.charAt(0) === "ف"))
    variants.push(qtok.slice(1));
  var best = 0;
  variants.forEach(function (v) {
    var qs = stemWord(v), i, k;
    for (i = 0; i < words.length; i++) if (stemWord(words[i]) === qs) { best = 3; return; }
    if (best < 2) {
      for (i = 0; i < words.length; i++) if (wordMatch(v, words[i])) { best = 2; break; }
    }
    if (best < 2) {
      var strong = STRONG_SYN_BY_STEM[qs] || [];
      for (i = 0; i < strong.length && best < 2; i++)
        for (k = 0; k < words.length; k++)
          if (stemWord(words[k]) === strong[i]) { best = 2; break; }
    }
    if (best < 1) {
      var terms = synonymTerms(v);
      for (i = 0; i < terms.length && best < 1; i++)
        for (k = 0; k < words.length; k++)
          if (stemWord(words[k]) === terms[i]) { best = 1; break; }
    }
  });
  return best;
}
function expandTokens(q) {
  var toks = tokensOf(q), seen = {}, out = [];
  toks.forEach(function (t) {
    if (!seen[t]) { seen[t] = 1; out.push(t); }
    synonymTerms(t).forEach(function (s) { if (!seen[s]) { seen[s] = 1; out.push(s); } });
  });
  return out;
}
function phraseMatches(phrase, qtoks) {
  var pw = tokensOf(phrase);
  if (!pw.length) return false;
  return pw.every(function (w) {
    return qtoks.some(function (t) { return wordMatch(t, w) || stemWord(t) === stemWord(w); });
  });
}
var IGNORE = {};
(M.ignoreTokens || []).forEach(function (w) { IGNORE[normalize(w)] = 1; });
/* كلمات الصحة موسعة جدًا: أعضاء الجسم بصيغها العامية، أعراض، أدوية
   شائعة، أكل وتغذية، رياضة، نوم، نفسية، أطفال وحمل، أمراض شائعة.
   الهدف: السؤال الصحي بصيغة غريبة ما يترفضش غلط وما يتحرمش من
   مسار الذكاء الاصطناعي والتسجيل للمراجعة. */
var EXTRA_HEALTH_WORDS = ["متلازمة", "غثيان", "ترجيع", "انسولين", "هبوط", "دوالي", "تشوه", "شلل", "رباط", "صليبي",
 "مناخير", "عطس", "بكح", "تمشية", "دماغي", "ضرسي", "حبوب", "شعري", "مضغوط", "محترق", "لوزي",
 "هيموجلوبين", "كرش", "ارهاق", "هرش", "نغزة", "خفقان", "انتفاخ", "غازات", "طنين", "زغللة",
 "تساقط", "بريود", "سونار", "جبس", "قمل", "مهدود", "مولع", "دايخ", "مخنوق", "كلكعة",
 "بيخس", "بخس", "خسسان", "نحافة", "نحيف", "رفيع",
 /* أعضاء الجسم */
 "راس", "دماغ", "رقبة", "كتف", "كوع", "معصم", "صباع", "اصابع", "ايد", "ذراع", "صدر", "ضلع",
 "رئة", "كبد", "كلية", "طحال", "بنكرياس", "مرارة", "مثانة", "بروستاتا", "رحم", "مبيض", "مهبل",
 "خصية", "بطن", "معدة", "امعاء", "قولون", "مستقيم", "شرج", "ضهر", "حوض", "فخذ", "ركبة", "ساق",
 "كاحل", "قدم", "كعب", "مفصل", "مفاصل", "عضلة", "عضلات", "عصب", "اعصاب", "وتر", "غضروف",
 "جلد", "شعر", "ضفر", "اظافر", "عين", "جفن", "رمش", "حاجب", "ودن", "انف", "خد", "شفايف",
 "فم", "لسان", "سنان", "ضرس", "لثة", "زور", "حلق", "لوز", "غدة", "دم", "وريد", "شريان",
 "مخ", "نخاع", "قلب", "عظام", "عمود فقري", "سمانة", "ركبتي", "ضهري", "صباعي", "ايدي",
 "رجلي", "كتفي", "رقبتي", "عيني", "ودني", "سناني", "بطني", "صدري", "قلبي", "ضفري", "جلدي",
 "وشي", "مناخيري", "زوري", "حلقي", "معدتي", "مفاصلي", "عضلاتي", "اعصابي", "مزاجي", "ذاكرتي",
 "نظري", "سمعي", "لساني", "كوعي", "كعبي", "راسي", "رجليه", "ايديه",
 /* أعراض عامية */
 "تنميل", "منمل", "وخز", "حرقان", "هرش", "حكة", "طفح", "بقع", "ورم", "تورم", "انتفاخ",
 "مغص", "دوخة", "دوار", "رعشة", "بيترعش", "تشنج", "شد عضلي", "طقطقة", "بيطقطق", "قافش",
 "تيبس", "ضعف", "خمول", "تعب", "صداع", "زغللة", "طنين", "نهجان", "ضيق نفس", "نفسي قصير",
 "احتقان", "بلغم", "كحة", "سخونية", "حرارة", "عرق", "قشعريرة", "اسهال", "امساك", "حموضة",
 "ارتجاع", "نزيف", "كدمة", "جرح", "حرق", "لسعة", "قرصة", "عضة", "لدغة", "الم", "وجع",
 "التهاب", "عدوى", "فطريات", "قرحة", "بواسير", "شرخ", "ناسور", "فتق", "جلطة", "سكتة",
 "اغماء", "فقدان وعي", "بترف", "مسدودة", "وارمة", "منفوخة", "بيقع", "بنسى", "بتلخبط",
 "عياط", "عطشان", "جفاف", "شحوب", "اصفرار", "احمرار", "حساسية", "ربو", "صفير",
 /* أدوية وخدمات */
 "دوا", "دواء", "علاج", "مسكن", "مضاد حيوي", "خافض حرارة", "باراسيتامول", "بنادول", "اسبرين",
 "حقنة", "حقن", "محاليل", "فيتامين", "مكمل", "مرهم", "كريم", "قطرة", "بخاخ", "شراب",
 "كبسولة", "اقراص", "جرعة", "صيدلية", "روشتة", "تحليل", "اشعة", "رنين", "مقطعية", "منظار",
 "عملية", "جراحة", "تخدير", "بنج", "غرز", "علاج طبيعي", "تأهيل", "مستشفى", "وحدة صحية",
 "مكتب صحة", "دكتور", "طبيب", "ممرضة", "اسعاف", "طوارئ", "خط ساخن", "فحص", "كشف",
 /* أكل وتغذية ورياضة ونوم */
 "اكل", "تغذية", "دايت", "رجيم", "سعرات", "بروتين", "كربوهيدرات", "دهون", "خضار", "فاكهة",
 "لحمة", "فراخ", "سمك", "بيض", "لبن", "زبادي", "جبنة", "عيش", "رز", "مكرونة", "زيوت",
 "حلويات", "مشروبات غازية", "كافيين", "قهوة", "شاي", "عصير", "فطار", "وجبة", "صيام",
 "تخسيس", "زيادة وزن", "نحافة", "سمنة", "رياضة", "تمرين", "تمارين", "جيم", "جري", "سباحة",
 "لياقة", "نشاط بدني", "يوغا", "نوم", "ارق", "سهر", "شخير", "كوابيس", "نعسان",
 /* نفسية */
 "نفسية", "اكتئاب", "قلق", "توتر", "هلع", "وسواس", "خوف", "حزن", "مزاج", "عصبية", "غضب",
 "تركيز", "ذاكرة", "نسيان", "ادمان", "مخدرات", "تدخين", "سجاير", "شيشة",
 /* أطفال وحمل */
 "حمل", "حامل", "جنين", "ولادة", "قيصرية", "رضاعة", "فطام", "مولود", "رضيع", "طفل", "اطفال",
 "تطعيم", "لقاح", "تسنين", "تبول لاارادي", "فرط حركة", "توحد", "تاخر كلام", "نمو", "تقزم",
 "ابني", "بنتي", "بيبي", "حضانة",
 /* أمراض شائعة */
 "سكر", "سكري", "ضغط", "سرطان", "انيميا", "غدة درقية", "فيروس", "حصوات", "نقرس", "خشونة",
 "روماتيزم", "ذئبة", "صدفية", "اكزيما", "بهاق", "جذام", "سل", "درن", "ملاريا", "كوليرا",
 "تيفويد", "حمى", "ضنك", "جدري", "حصبة", "نكاف", "شلل اطفال", "كزاز", "سعار", "ايدز",
 "التهاب كبدي", "قرحة معدة", "قولون عصبي", "زهايمر", "باركنسون", "صرع", "تصلب متعدد",
 "هشاشة عظام", "جلوكوما", "ميه بيضا", "ثلاسيميا", "هيموفيليا", "بلهارسيا", "ديدان", "اميبا",
 "تكيس مبايض", "دوالي خصية", "ختان", "زواج مبكر", "عنف اسري", "تحرش", "مبادرة", "قافلة"];
/* كلمات صحية ضعيفة: وجودها لوحده ما يلغييش سؤال برّه الصحة واضح
   (برج الحمل، اكسب فلوس من الانترنت، اشتري موبايل) */
var WEAK_HEALTH_STEMS = {};
["انترنت", "موبايل", "هواتف", "العاب", "مدرسة", "تعليم", "طاقة", "بيئة", "سلامة", "حر", "شمس",
 "اكل", "مياه", "ميه", "ملح", "حركة", "مشي", "جلوس", "شاشة", "بلاستيك", "تلوث", "هواء",
 "غبار", "مناخ", "نظافة", "غسل", "ايدين", "حمام", "بيت", "شارع", "شغل", "وقت", "يوم",
 "حمل", "سكر", "ضغط", "وزن", "طول", "عين", "يد", "قدم", "وجه", "فم", "دم", "قلب", "جلد",
 "شعر", "بطن", "صدر", "ظهر", "رقبة", "ركبة", "عظام", "مفاصل", "عضلات", "حرارة", "طاقة"]
 .forEach(function (w) { WEAK_HEALTH_STEMS[stemWord(normalize(w))] = 1; });
/* صيغ الملكية العامية لعضو الجسم: ركبتي/ضهري/صباعي إشارة صحية قوية */
var BODY_POSSESSIVE = {};
["ركبتي", "ضهري", "صباعي", "ايدي", "رجلي", "كتفي", "رقبتي", "دماغي", "راسي", "عيني", "ودني",
 "سناني", "ضرسي", "بطني", "صدري", "قلبي", "شعري", "ضفري", "جلدي", "وشي", "مناخيري", "زوري",
 "حلقي", "معدتي", "كبدي", "كليتي", "مفاصلي", "عضلاتي", "اعصابي", "مزاجي", "ذاكرتي", "نظري",
 "سمعي", "لساني", "لسانه", "لسانها", "كوعي", "معصمي", "فخدي", "سمانتي", "كعبي", "نفسي", "جسمي", "لوزي"]
 .forEach(function (w) { BODY_POSSESSIVE[normalize(w)] = 1; });
function healthTokens(q) {
  var toks = expandTokens(q).filter(function (t) { return !IGNORE[t]; });
  var seen = {}, out = [];
  toks.forEach(function (t) {
    var forms = [t];
    if (t.length >= 4 && (t.charAt(0) === "و" || t.charAt(0) === "ف")) forms.push(t.slice(1));
    /* ضمير الملكية: ركبتي→ركبة، ضهري→ضهر، بطنه→بطن */
    forms.slice().forEach(function (f) {
      if (f.length >= 5 && /تي$/.test(f)) forms.push(f.slice(0, -2) + "ه");
      if (f.length >= 4 && /[يهك]$/.test(f)) forms.push(f.slice(0, -1));
      if (f.length >= 5 && /(ها|هم|نا)$/.test(f)) forms.push(f.slice(0, -2));
    });
    forms.forEach(function (f) { if (f && !seen[f]) { seen[f] = 1; out.push(f); } });
  });
  return out;
}
/* مستوى الإشارة الصحية: 2 قوية، 1 ضعيفة، 0 مفيش */
function healthSignalLevel(q) {
  var toks = healthTokens(q);
  var words = (M.healthWords || []).concat(EXTRA_HEALTH_WORDS);
  var level = 0;
  for (var i = 0; i < words.length; i++) {
    if (!phraseMatches(words[i], toks)) continue;
    var pw = tokensOf(words[i]);
    var weak = pw.length === 1 && WEAK_HEALTH_STEMS[stemWord(pw[0])];
    if (!weak) return 2;
    level = 1;
  }
  return level;
}
function isHealthRelated(q) { return healthSignalLevel(q) >= 1; }
/* إشارة صحية قوية تلغي تصنيف برّه الصحة: عرض، عضو بضمير ملكية،
   دوا/علاج/دكتور، أو مرض مع سياق (عندي/مريض/اعراض) */
function hasStrongHealthSignal(q) {
  var nq = normalize(q), toks = tokensOf(q);
  /* طوارئ مجرى الهوا إشارة صحية قوية دايمًا، حتى لو السؤال فيه
     كورة/لعب/ماتش: «صاحبي بلع لسانه» إسعافات أولية مش رياضة */
  if (/(بلع لسانه|بلع لسانها|بلع اللسان|لسانه اتبلع|انسداد مجري الهوا|مجري الهوا|اختناق|اختنق|بيختنق|بيشرق|شرقان|فقد الوعي|فاقد الوعي|اغمي عليه|مغمى عليه|مش بيتنفس|توقف التنفس|وضع الافاقه|انعاش قلبي)/.test(nq))
    return true;
  for (var i = 0; i < toks.length; i++)
    if (BODY_POSSESSIVE[toks[i]] || BODY_POSSESSIVE[toks[i].replace(/^[وف]/, "")]) return true;
  if (/(بيوجع|بتوجع|وجعني|وجعها|وجعه|بيالم|تعبان|تعبانه|تنميل|منمل|بيترعش|بترعش|رعشه|بيطقطق|طقطقه|قافش|وارم|وارمه|منتفخ|منفوخ|بيهرش|هرش|حكه|نزيف|بينزف|ضيق نفس|نفسي قصير|نهجان|خفقان|بيدق بسرعه|بنسى|نسيان|بتلخبط|مزاجي وحش|مخنوق|قلقان|مش بنام|مش عارف انام|مش قادره انام|بصحى تعبان|مش بياكل|مش راضي يرضع|مش راضيه ترضع|دوخه|دايخ|غثيان|ترجيع|سخونيه|كحه|اسهال|امساك|حرقان|حساسيه|طفح|تشنج|اغماء|هيغمي|بيخس|بخس|خسسان)/.test(nq))
    return true;
  if (/(^|\s)(وجع|الم|تعب|صداع|مغص|حراره)(\s|$)/.test(nq)) return true;
  if (/(دوا|دواء|علاج|مسكن|مضاد حيوي|باراسيتامول|انسولين|حقنه|صيدليه|روشته|تحليل|اشعه|سونار|عمليه|جراحه|تطعيم|لقاح|دكتور|طبيب|مستشفى|وحده صحيه|مكتب صحه|اسعاف|طوارئ)/.test(nq))
    return true;
  if (/(حامل|رضاعه|مولود|رضيع|جنين)/.test(nq) &&
      /(وجع|الم|تعب|دوخه|ترجيع|غثيان|اكل|دوا|نزيف|حركه|مش|خايف|قلق|اعمل|ينفع)/.test(nq))
    return true;
  if (/(اصابه|التواء|تمزق|شد عضلي|اكل صحي|نظام غذائي|تغذيه سليمه|قبل التمرين|بعد التمرين|لياقه بدنيه)/.test(nq))
    return true;
  if (/(سرطان|ربو|انيميا|اكتئاب|صرع|زهايمر|حصبه|ملاريا|كوليرا|سل|درن|سعار|جذام|صدفيه|اكزيما|بهاق|نقرس|خشونه|روماتيزم|غده درقيه|تكيس|بواسير|فتق|دوالي|جلطه|شلل|توحد|ثلاسيميا|هيموفيليا|بلهارسيا|(ال)?رباط (ال)?صليبي)/.test(nq))
    return true;
  if (/(سكر|ضغط)/.test(nq) && /(عندي|عنده|عندها|مريض|دوا|علاج|اعراض|عالي|واطي|منخفض|مرتفع|قياس|تحليل|اكل|ينفع|اخد)/.test(nq))
    return true;
  return false;
}
/* شك صحي: صيغة «عندي/بحس/مش قادر» مع كلمة مميزة، أو فعل إحساس
   بجسمه. الشك يتعامل كسؤال صحي (إجابة أو ذكاء اصطناعي وتسجيل)،
   مش رفض، طول ما السؤال مش برّه الصحة بوضوح. */
function hasHealthDoubt(q) {
  var nq = normalize(q);
  if (hasStrongHealthSignal(q)) return true;
  if (/(^|\s)(عندي|عنده|عندها|عندهم|بحس|حاسس|حاسه|بيجيلي|بيحصللي|مش قادر|مش قادره|مش عارف|مش عارفه)(\s|$)/.test(nq) &&
      contentTokens(q).distinctive.length) return true;
  if (/(بيوجع|بتوجع|بيحرق|بياكلني|بينمل|بيشد|بيقع|بيسيل|بينزف|بيورم|بيحمر|بيصفر|بيترعش|بيطقطق|بترف|مسدود|مقفول|قافش|مهدود|مكسر|مش طايق|مش قادر اتحرك)/.test(nq))
    return true;
  return false;
}
/* برّه الصحة بوضوح بس: شراء، كورة، سياسة، دراسة، فلوس، ترفيه،
   سفر وحجز، أجهزة وعربيات، أبراج، وصفات أكل. أي حاجة تانية فيها
   إشارة أو شك صحي ما تترفضش. */
function isClearlyOffTopic(q) {
  var nq = normalize(q);
  if (/(ماتش|كوره|الدوري|اهلي|زمالك|منتخب|تشكيل الفريق|مدرب الفريق|مين كسب|نتيجه المباراه|مباراه)/.test(nq)) return true;
  if (/(برج|حظك|حظي|الابراج|طالعك)/.test(nq)) return true;
  if (/(انتخابات|سياسه|رئيس امريكا|رئيس الوزراء|الحكومه|وزير الخارجيه|مجلس الشعب|برلمان)/.test(nq)) return true;
  if (/(اذاكر|مذاكره|امتحان|واجب|مساله رياضيات|رياضيات|اتعلم انجليزي|ترجم|معنى كلمه|درس خصوصي|مدرسه خاصه|جامعه خاصه)/.test(nq)) return true;
  if (/(قرض|بنك|بورصه|استثمار|اكسب فلوس|كسب فلوس|فلوس من الانترنت|سعر الدولار|سعر الدهب|مرتبي|وظيفه|شغلانه|سي في)/.test(nq)) return true;
  if (/(فيلم|مسلسل|اغنيه|قصيده|نكته|روايه|اتفرج على|اسمع اغنيه)/.test(nq)) return true;
  if (/(احجز|حجز).*(طياره|فندق|تذكره|رحله)/.test(nq)) return true;
  if (/(اشتري|شراء|سعر|بكام|احسن نوع|تقسيط|اصلح|عطلان).*(موبايل|عربيه|شقه|لاب|كمبيوتر|تلفزيون|تلاجه|غساله|حنفيه|دهب|دولار)/.test(nq)) return true;
  if (/(اصلح|تصليح).*(حنفيه|عربيه|موبايل|تلاجه|غساله|كمبيوتر)/.test(nq)) return true;
  if (/(وصفه|طريقه عمل).*(كيكه|اكله|طبخه|حلويات|محشي|بسبوسه)/.test(nq)) return true;
  if (/(سعر|بكام).*(سكر|رز|زيت|لحمه|فراخ|بنزين|عيش)/.test(nq)) return true;
  if (/(برمجه|اكتب كود|كود برمجي|اصمم موقع|اعمل تطبيق)/.test(nq)) return true;
  if (/(الجو بكره|طقس بكره|درجه الحراره بكره|هتمطر|(الجو|الطقس) (عامل|اخباره|هيكون))/.test(nq)) return true;
  return false;
}
/* قراءة السؤال كله قبل أي رفض: بنقسمه لأجزاء (على الواو والفواصل)
   ونبص على كل جزء لوحده. لو أي جزء فيه إشارة صحية — قوية أو كلمة
   صحية واضحة في جزء مش برّه الصحة أصلًا — يبقى السؤال صحي وكلمات
   زي كورة/امتحان/شراء في باقي السؤال ما تلغيهوش. الرفض بس لما
   السؤال كله برّه الصحة ومفيش فيه أي إشارة صحية */
function hasAnyHealthSignal(q) {
  if (hasStrongHealthSignal(q)) return true;
  var parts = String(q || "").split(/[؟?،,؛;.]+|\s+و(?=[\u0600-\u06FF]{2,})/);
  for (var i = 0; i < parts.length; i++) {
    var part = parts[i].trim();
    if (part && !isClearlyOffTopic(part) && healthSignalLevel(part) >= 2) return true;
  }
  return false;
}
function isOffTopicIntent(q, early) {
  return isClearlyOffTopic(q) && !hasAnyHealthSignal(q);
}
/* عبارة مفتاحية متغطية لو كل كلماتها المميزة متطابقة مستوى ≥2 */
function keywordPhrasesCovered(phrases, distinctive) {
  var covered = [];
  (phrases || []).forEach(function (p) {
    var pw = tokensOf(p).filter(function (w) { return !isGenericToken(w) && w.length > 1; });
    if (!pw.length) return;
    var ok = pw.every(function (w) {
      return distinctive.some(function (t) { return matchLevel(t, [w]) >= 2; });
    });
    if (ok) covered.push({ phrase: p, words: pw });
  });
  return covered;
}
function phraseWords(phrases) {
  var out = [];
  (phrases || []).forEach(function (p) { out = out.concat(tokensOf(p)); });
  return out;
}
function genericBonus(generic, words) {
  var n = 0;
  generic.forEach(function (t) { if (matchLevel(t, words) >= 2) n++; });
  return Math.min(n, 2);
}
function seqIn(needle, hay) {
  if (needle.length < 2) return false;
  var h = " " + hay.join(" ") + " ";
  return h.indexOf(" " + needle.join(" ") + " ") !== -1;
}

/* ================= نقاط الموضوعات والشائعات والأيام =================
   عقوبة الكلمة غير المتطابقة صغيرة (-2.5): السؤال الحكائي الطويل فيه
   كلمات قصة كتير، والعقوبة الكبيرة كانت بتوقع الموضوع الصح تحت العتبة
   رغم وجود كلمته المميزة. الحماية من الرد الغلط بتيجي من عتبة النقاط
   ومنطق الغموض، مش من معاقبة طول الجملة. */
var MAIN_SHORT = M.mainShortTitles || {};
function topicScoreDetail(t, q) {
  var ct = contentTokens(q);
  var titleWords = tokensOf(t.title), subWords = tokensOf(t.sub);
  var catWords = tokensOf(MAIN_SHORT[t.cat] || t.cat), shortWords = tokensOf(t.short);
  var kwPhrases = (t.keywords || []).concat((M.topicExtraKeywords || {})[t.title] || []);
  var kwWords = phraseWords(kwPhrases);
  var covered = keywordPhrasesCovered(kwPhrases, ct.distinctive);
  var coveredStems = {};
  covered.forEach(function (c) { c.words.forEach(function (w) { coveredStems[stemWord(w)] = 1; }); });
  var score = 0, matched = 0;
  ct.distinctive.forEach(function (tok) {
    var best = 0;
    var lt = matchLevel(tok, titleWords); if (lt) best = Math.max(best, [0, 8, 8, 10][lt]);
    var ls = matchLevel(tok, subWords); if (ls) best = Math.max(best, [0, 7, 7, 9][ls]);
    var lk = matchLevel(tok, kwWords); if (lk) best = Math.max(best, [0, 6, 7, 8][lk]);
    var lc = matchLevel(tok, catWords); if (lc) best = Math.max(best, [0, 3, 3, 4][lc]);
    var lh = matchLevel(tok, shortWords); if (lh) best = Math.max(best, [0, 2, 2, 3][lh]);
    if (best > 0) { score += best; matched++; } else score -= 2.5;
  });
  if (ct.distinctive.length && matchLevel(ct.distinctive[0], titleWords) >= 2) score += 3;
  score += genericBonus(ct.generic, titleWords.concat(subWords));
  var bonus = 0;
  covered.forEach(function (c) { if (c.words.length >= 2) bonus += 4; });
  score += Math.min(bonus, 8);
  var titleDistinctive = titleWords.filter(function (w) { return !isGenericToken(w); });
  var subDistinctive = subWords.filter(function (w) { return !isGenericToken(w); });
  var outside = ct.distinctive.filter(function (tok) {
    return matchLevel(tok, titleWords.concat(subWords, kwWords)) === 0;
  }).length;
  if (titleDistinctive.length && outside === 0 &&
      titleDistinctive.every(function (w) { return ct.distinctive.some(function (t) { return matchLevel(t, [w]) >= 2; }); }))
    score += 30;
  else if (subDistinctive.length && outside === 0 &&
      subDistinctive.every(function (w) { return ct.distinctive.some(function (t) { return matchLevel(t, [w]) >= 2; }); }))
    score += 18;
  else if (seqIn(ct.distinctive, titleWords)) score += 8;
  return { item: t, score: score, matched: matched };
}
function rumorScoreDetail(r, q) {
  var ct = contentTokens(q);
  var kwPhrases = r.keywords || [], kwWords = phraseWords(kwPhrases);
  var rumorWords = tokensOf(r.rumor), catWords = tokensOf(r.cat);
  var covered = keywordPhrasesCovered(kwPhrases, ct.distinctive);
  var score = 0, matched = 0;
  ct.distinctive.forEach(function (tok) {
    var best = 0;
    var lk = matchLevel(tok, kwWords); if (lk) best = Math.max(best, [0, 6, 7, 8][lk]);
    var lr = matchLevel(tok, rumorWords); if (lr) best = Math.max(best, [0, 4, 5, 6][lr]);
    var lc = matchLevel(tok, catWords); if (lc) best = Math.max(best, 3);
    if (best > 0) { score += best; matched++; } else score -= 2.5;
  });
  score += genericBonus(ct.generic, rumorWords.concat(catWords));
  var bonus = 0;
  covered.forEach(function (c) { if (c.words.length >= 2) bonus += 4; });
  if (seqIn(ct.distinctive, rumorWords)) bonus += 8;
  score += Math.min(bonus, 10);
  return { item: r, score: score, matched: matched };
}
function worldDayScoreDetail(w, q) {
  var ct = contentTokens(q);
  var nameWords = tokensOf(w.name);
  var score = 0, matched = 0;
  ct.distinctive.forEach(function (tok) {
    var l = matchLevel(tok, nameWords);
    if (l) { score += [0, 8, 8, 10][l]; matched++; } else score -= 2.5;
  });
  score += genericBonus(ct.generic, nameWords);
  return { item: w, score: score, matched: matched };
}
function ranked(list, scorer, q, minScore) {
  return list.map(function (x) { return scorer(x, q); })
    .filter(function (r) { return r.score >= minScore && r.matched >= 1; })
    .sort(function (a, b) { return b.score - a.score; });
}
/* إجابات نجم المعتمدة — مطابقة موزونة بندرة الكلمة (IDF):
   الكلمة النادرة في كل محتوى التطبيق (الطيبات، ختان، كيتو، لولب...)
   وزنها عالي وتكفي تقريبًا لوحدها، والكلمة الشائعة (سكر، طفل، فحص)
   وزنها أقل، وكلمات الحكاية حوالين الموضوع ما بتخففش النتيجة.
   القبول: تطابق حرفي، أو نسبة قديمة ≥0.6 للسؤال المباشر، أو دليل
   حكائي: نقاط عالية + كلمة نادرة متطابقة + فارق واضح عن أقرب إجابة
   تانية، عشان ما نردش بأقرب إجابة غلط. */
var IDF_CACHE = null, IDF_KEY = "", LAST_APPROVED_CANDS = [];
function ensureIdf() {
  var key = D.approvedAnswers.length + "/" + D.topics.length + "/" + D.rumors.length;
  if (IDF_CACHE && IDF_KEY === key) return IDF_CACHE;
  var df = {}, docs = [];
  D.approvedAnswers.forEach(function (a) { docs.push(a.question + " " + (a.keywords || "")); });
  D.topics.forEach(function (t) {
    docs.push(t.title + " " + t.sub + " " + t.cat + " " + (t.short || "") + " " + (t.keywords || []).join(" "));
  });
  D.rumors.forEach(function (r) { docs.push(r.rumor + " " + r.cat + " " + (r.keywords || []).join(" ")); });
  D.worldDays.forEach(function (w) { docs.push(w.name); });
  docs.forEach(function (d) {
    var seen = {};
    contentTokens(d).distinctive.forEach(function (t) {
      var s = stemWord(t);
      if (!seen[s]) { seen[s] = 1; df[s] = (df[s] || 0) + 1; }
    });
  });
  IDF_CACHE = { df: df, n: docs.length };
  IDF_KEY = key;
  return IDF_CACHE;
}
var WEIGHT_CACHE = {};
function tokenWeight(tok) {
  var s = stemWord(tok), x = ensureIdf();
  /* واو عطف ملزوقة بس لو الجذع من غيرها موجود فعلًا (ويلسون مش واو عطف) */
  if (!x.df[s] && s.length >= 6 && (s.charAt(0) === "و" || s.charAt(0) === "ف") &&
      x.df[stemWord(s.slice(1))]) s = stemWord(s.slice(1));
  if (WEIGHT_CACHE[s]) return WEIGHT_CACHE[s];
  var df = x.df[s] || 0;
  if (!df) {
    /* صيغة عامية قريبة من كلمة في المحتوى (ركبتي/ركبة): خد ندرتها هي */
    for (var k in x.df) {
      if (k.charAt(0) === s.charAt(0) && Math.abs(k.length - s.length) <= 1 && editDist(k, s) <= 1)
        df = Math.max(df, x.df[k]);
    }
  }
  var idf = Math.log((x.n + 1) / (df + 1));
  /* كلمة مش موجودة في المحتوى واتطابقت تقريبيًا: وزنها ما يعلاش عن كده */
  var out = { df: df, w: df === 0 ? Math.min(idf, 3.5) : idf };
  WEIGHT_CACHE[s] = out;
  return out;
}
function approvedMatch(q) {
  var ct = contentTokens(q);
  if (!ct.distinctive.length) return null;
  var nq = normalize(q), cands = [];
  D.approvedAnswers.forEach(function (a) {
    var qWordsAll = tokensOf(a.question), kwWords = tokensOf(a.keywords || "");
    var matched = 0, score = 0, rareExact = false;
    ct.distinctive.forEach(function (tok) {
      var lq = matchLevel(tok, qWordsAll), lk = matchLevel(tok, kwWords);
      var level = Math.max(lq, lk);
      if (!level) return;
      matched++;
      var tw = tokenWeight(tok);
      var levelFactor = level === 3 ? 1 : level === 2 ? 0.85 : 0.45;
      /* التطابق في صيغة السؤال نفسه أقوى من التطابق في الكلمات المفتاحية،
         إلا لو الكلمة المفتاحية هي الصيغة العامية الحرفية والسؤال فيه
         صيغة قريبة منها (سخونية/سخونة): دي مش مرادف أضعف، دي نفس الكلمة */
      var placeFactor = (lq >= lk || (lk === 3 && lq === 2)) ? 1.15 : 0.8;
      score += tw.w * levelFactor * placeFactor;
      if (level >= 2 && tw.df >= 1 && tw.df <= 5) rareExact = true;
    });
    if (!matched) return;
    /* كلمات نية عامة (علاج/دور/ياخد) لو موجودة في صيغة السؤال المعتمد
       نفسه بتفرّق بين إجابات نفس الموضوع: علاج دور البرد غير الفرق
       بين البرد والإنفلونزا غير المضاد الحيوي للبرد */
    var gb = genericBonus(ct.generic, qWordsAll);
    score += gb * 0.6;
    /* إجابة خاصة بالأطفال ما تكسبش سؤالًا عامًا ما ذكرش طفل:
       «عندي سخونية» إجابتها السخونة العامة، مش سخونية الأطفال */
    if (/(اطفال|طفل|رضيع|مولود|ابني|بنتي|ابن|بنت)/.test(normalize(a.question)) &&
        !/(طفل|اطفال|ابن|بنت|بنات|ولد|اولاد|رضيع|مولود|عمره|عمرها)/.test(normalize(q)))
      score -= 2.5;
    /* إجابة لفئة معينة (ستات/حوامل/كبار سن) ما تكسبش سؤالًا عامًا ما ذكرهاش:
       «عندي كحة» مش إجابتها تسرب البول عند الستات */
    var DEMO = [[/(ستات|المراه|المرأة)/, /(ست|مراتي|زوجتي|بنتي|امي|حامل|بول|مهبل|دوره|ثدي)/],
                [/(حامل|حوامل|الحمل)/, /(حامل|حمل|مراتي|زوجتي|جنين|ولاده|رضاعه)/],
                [/(كبار السن|مسنين)/, /(كبير|مسن|جدي|جدتي|والدي|والدتي|امي|ابويا)/]];
    DEMO.forEach(function (pair) {
      if (pair[0].test(normalize(a.question)) && !pair[1].test(normalize(q))) score -= (pair[2] || 2.5);
    });
    /* عبارة متصلة من سؤال المستخدم موجودة بنفس الترتيب في السؤال
       المعتمد (دور البرد/علاج دور البرد) دليل قوي على القصد */
    var qStemsSeq = tokensOf(q).map(stemWord), aStemsSeq = qWordsAll.map(stemWord), phraseRun = 0;
    for (var pi = 0; pi < qStemsSeq.length; pi++)
      for (var pj = 0; pj < aStemsSeq.length; pj++) {
        var run = 0;
        while (pi + run < qStemsSeq.length && pj + run < aStemsSeq.length &&
               qStemsSeq[pi + run] === aStemsSeq[pj + run]) run++;
        /* العبارة لازم فيها كلمة مميزة، مش حشو بس زي «اعمل ايه» */
        var hasDistinctive = false;
        for (var pk = 0; pk < run; pk++)
          if (ct.distinctive.some(function (t) { return stemWord(t) === qStemsSeq[pi + pk]; })) hasDistinctive = true;
        if (run > phraseRun && hasDistinctive) phraseRun = run;
      }
    if (phraseRun >= 2) score += phraseRun * 1.2;
    var qWords = contentTokens(a.question).distinctive;
    var coverage = qWords.length
      ? qWords.filter(function (w) { return ct.distinctive.some(function (t) { return matchLevel(t, [w]) >= 2; }); }).length / qWords.length
      : 0;
    var qStems = {};
    qWords.forEach(function (w) { qStems[stemWord(w)] = 1; });
    cands.push({ item: a, matched: matched, ratio: matched / ct.distinctive.length,
                 exact: normalize(a.question) === nq, coverage: coverage,
                 score: score, rareExact: rareExact, strong: false, qStems: qStems, gb: gb, phraseRun: phraseRun });
  });
  if (!cands.length) { LAST_APPROVED_CANDS = []; return null; }
  cands.sort(function (x, y) {
    if (x.exact !== y.exact) return x.exact ? -1 : 1;
    if (y.score !== x.score) return y.score - x.score;
    if (y.ratio !== x.ratio) return y.ratio - x.ratio;
    return y.coverage - x.coverage;
  });
  var best = cands[0];
  /* الفارق بيتحسب عن أقرب إجابة لموضوع مختلف: إجابتين لنفس الموضوع
     (ختان الإناث: أضراره/تجريمه) تعادلهم ما يمنعش القبول */
  var second = null;
  for (var ci = 1; ci < cands.length; ci++) {
    var inter = 0, bestKeys = Object.keys(best.qStems), candKeys = Object.keys(cands[ci].qStems);
    candKeys.forEach(function (k) { if (best.qStems[k]) inter++; });
    var overlap = inter / Math.max(1, Math.min(bestKeys.length, candKeys.length));
    if (overlap < 0.5) { second = cands[ci]; break; }
  }
  var marginOk = !second || best.score - second.score >= 1.5 || best.score >= second.score * 1.2 ||
    (best.score >= 9 && best.score - second.score >= 0.9);
  var narrative = best.score >= 6 && best.rareExact && marginOk;
  var qualifies = best.exact || best.ratio >= 0.6 || narrative ||
    (best.matched >= 2 && best.score >= 7 && marginOk);
  LAST_APPROVED_CANDS = cands.slice(0, 5);
  if (!qualifies) return null;
  best.strong = best.exact || (best.matched >= 2 && best.ratio >= 0.75) || narrative ||
    (best.matched >= 2 && best.ratio >= 0.6 && best.score >= 5.5) ||
    (best.matched === 1 && best.ratio === 1 && best.rareExact && best.score >= 5 && marginOk) ||
    (best.ratio === 1 && best.score >= 5.2 && (best.gb >= 1 || best.phraseRun >= 2));
  return best;
}

/* ================= ثقة المطابقة واختيارات «قصدك كذا ولا كذا؟» =================
   فكرة محمود: لو نجم مش متأكد ما يجاوبش على طول. مطابقة قوية
   وواضحة = رد مباشر. مطابقة متوسطة وفيه إجابة أو اتنين قريبين =
   يعرضهم اختيارات مع «مش دي»، و«مش دي» تروح للذكاء الاصطناعي
   المقيد بالموثق. مفيش قريب خالص = ذكاء اصطناعي مباشرة. */
/* أقرب مرشح لموضوع مختلف عن الأفضل (تداخل جذوع السؤال أقل من النص):
   إجابتين لنفس الموضوع تعادلهم ما يمنعش الرد المباشر */
function differentTopicCand(cands, best) {
  for (var i = 0; i < cands.length; i++) {
    var c = cands[i];
    if (c === best) continue;
    var inter = 0, bestKeys = Object.keys(best.qStems), candKeys = Object.keys(c.qStems);
    candKeys.forEach(function (k) { if (best.qStems[k]) inter++; });
    /* تشابه جاكارد: نفس الموضوع لو أغلب جذوع السؤالين واحدة.
       كلمة مشتركة واحدة مش نفس الموضوع (ملاريا: حماية/علاج/وجودها) */
    var jaccard = inter / Math.max(1, bestKeys.length + candKeys.length - inter);
    if (jaccard < 0.5) return c;
  }
  return null;
}
/* عتبات الثقة العالية (رد مباشر من غير اختيارات):
   - صيغة السؤال المعتمد حرفيًا، أو
   - كلمتين مميزتين على الأقل متطابقين بنسبة 60%+ وفارق 0.9+ عن
     أقرب موضوع مختلف، أو كل الكلمات متطابقة ودرجة 10.8+ (اسم موضوع
     عام زي جدري القرود، الأقرب ليه من نفس الموضوع)، أو
   - كل الكلمات المميزة متطابقة ودرجة 5+ وفارق 1.2+ (سخونية/صداع)، أو
   - مطابقة قوية أصلًا بدرجة 9+ وفارق 1.5+ (أسئلة الحكاية الطويلة) */
function approvedConfident(best, cands) {
  if (!best) return false;
  if (best.exact) return true;
  var second = differentTopicCand(cands || [], best);
  var margin = second ? best.score - second.score : 99;
  if (best.matched >= 2 && best.ratio >= 0.6 && margin >= 0.9) return true;
  if (best.matched >= 2 && best.ratio === 1 && best.score >= 10.8) return true;
  if (best.ratio === 1 && best.score >= 5 && margin >= 1.2) return true;
  if (best.strong && best.score >= 9 && margin >= 1.5) return true;
  return false;
}
/* مرشحين الاختيارات: درجة 3.2+، ولازم يطابقوا أندر كلمة مميزة في
   السؤال (اللي بتحدد الموضوع فعلًا) عشان «وجع في بطني» ما يعرضش
   وجع الصدر لمجرد كلمة وجع، و«صباعي منمل» ما يعرضش النقرس.
   الاختيار التاني بيظهر بس لو قريب من الأول (55%+ من درجته أو
   فارق 3.5 أو أقل)، وإلا اختيار واحد + «مش دي» */
function approvedChoiceCandidates(q, cands) {
  var ct = contentTokens(q);
  if (!ct.distinctive.length || !cands || !cands.length) return [];
  /* أندر كلمة مميزة متطابقة فعلًا مع مرشح واحد على الأقل: كلمة
     عامية مش في المحتوى (قافش/واجعاني) وزنها التقريبي عالي لكنها
     مش هتطابق حد، فما تخليهاش تحجب المرشحين الحقيقيين */
  var rarest = null, rarestW = -1;
  ct.distinctive.forEach(function (t) {
    var tw = tokenWeight(t);
    if (tw.w <= rarestW) return;
    var matchedSome = cands.some(function (c) {
      return matchLevel(t, tokensOf(c.item.question + " " + (c.item.keywords || ""))) >= 1;
    });
    if (matchedSome) { rarestW = tw.w; rarest = t; }
  });
  if (!rarest) return [];
  var pool = cands.filter(function (c) {
    if (c.score < 3.2 || c.matched < 1 || c.ratio < 0.34) return false;
    var words = tokensOf(c.item.question + " " + (c.item.keywords || ""));
    return matchLevel(rarest, words) >= 1;
  });
  var picks = [];
  pool.forEach(function (c) {
    if (picks.length >= 2) return;
    if (picks.length === 1 &&
        !(c.score >= picks[0].score * 0.55 || picks[0].score - c.score <= 3.5)) return;
    var sameTopic = picks.some(function (p) {
      var inter = 0, pKeys = Object.keys(p.qStems), cKeys = Object.keys(c.qStems);
      cKeys.forEach(function (k) { if (p.qStems[k]) inter++; });
      return inter / Math.max(1, pKeys.length + cKeys.length - inter) >= 0.5;
    });
    if (!sameTopic) picks.push(c);
  });
  return picks;
}
function choiceReply(q, choices) {
  var labels = choices.map(function (c) { return "«" + esc(c.label) + "»"; });
  return { kind: "choice", question: q, choices: choices,
    html: "<p>قصدك " + labels.join(" ولا ") + "؟</p>" +
      "<p>اختار الأقرب لسؤالك، ولو ولا واحد فيهم دوس «مش دي» وأدوّر لك على الإجابة الموثقة.</p>" };
}
function approvedChoiceReply(q, picks) {
  return choiceReply(q, picks.map(function (c) {
    return { label: String(c.item.question).replace(/[؟?]+\s*$/, ""),
             html: approvedReplyHtml(c.item), voiceQuestion: c.item.question };
  }));
}

/* ================= حملة 365 ================= */
var CAMP = D.campaign;
var CAMP_MESSAGES = [];
CAMP.groups.forEach(function (g) { g.messages.forEach(function (m) { CAMP_MESSAGES.push(m); }); });
var RULES = M.rules || {};
function campMsgHtml(m) {
  var prefix = (m.axis || "").trim() ? "<b>" + esc(m.axis) + "</b> — " : "";
  return "<p>" + prefix + esc(m.whenLabel || "") + " — الأسبوع " + esc(m.week) +
    "، اليوم " + esc(m.day) + " (" + esc(m.dateLabel || "") + ")</p><p>«" + esc(m.message) + "»</p>";
}
function campSourceHtml() { return (TPL.campaign && TPL.campaign.sourceHtml) || ""; }
function campaignReply(q) {
  var nq = normalize(q), ct = contentTokens(q);
  var has365 = /(^|\s)365(\s|$)/.test(nq) || nq.indexOf("365") !== -1;
  var campWord = /(حمله|رسائل|رسايل|رساله|محور|محاور)/.test(nq);
  var context = has365 || (campWord && /(سلامه|365)/.test(nq)) || /(رسائل|رسايل|رساله) الحمله/.test(nq);
  var months = CAMP.months || [];
  var monthName = null, monthIdx = -1;
  months.forEach(function (mn, i) { if (nq.indexOf(normalize(mn)) !== -1) { monthName = mn; monthIdx = i; } });
  var quarterNum = null;
  [["الاول", 1], ["الثاني", 2], ["الثالث", 3], ["الرابع", 4]].forEach(function (p) {
    if (new RegExp("الربع " + p[0]).test(nq)) quarterNum = p[1];
  });
  /* تاريخ محدد: يوم + شهر */
  var dayNum = null;
  var dm = nq.match(/(?:^|\s)([0-9]{1,2})(?:\s|$)/);
  if (dm && +dm[1] >= 1 && +dm[1] <= 31 && +dm[1] !== 365) dayNum = +dm[1];
  if (context && dayNum && monthName) {
    var found = CAMP_MESSAGES.filter(function (m) {
      if (!m.isoDate) return false;
      var p = m.isoDate.split("-");
      return +p[2] === dayNum && +p[1] === monthIdx + 1;
    });
    if (found.length)
      return { kind: "campaign", html: TPL.campaign.byDateIntroHtml + campMsgHtml(found[0]) + campSourceHtml() };
    if (monthIdx >= 3 && monthIdx <= 8)
      return { kind: "campaign", html: TPL.campaign.undatedQuarterHtml
        .replace("{monthName}", esc(monthName)).replace("{dayNum}", dayNum) + campSourceHtml() };
    return { kind: "campaign", html: TPL.campaign.noMessageOnDateHtml
      .replace("{dayNum}", dayNum).replace("{monthName}", esc(monthName)) + campSourceHtml() };
  }
  /* أسبوع برقمه الترتيبي أو الرقمي */
  var weekNum = null;
  (M.campaignOrdinals || []).forEach(function (p) {
    if (new RegExp("الاسبوع " + normalize(p[0]) + "(\\s|$)").test(nq)) weekNum = p[1];
  });
  var wm = nq.match(/الاسبوع ([0-9]{1,2})(\s|$)/);
  if (wm) weekNum = +wm[1];
  if (context && weekNum) {
    var weekNames = RULES.campaignWeekNames || [];
    var wname = weekNames[weekNum - 1];
    var groups = CAMP.groups.filter(function (g) { return g.week === wname; });
    if (quarterNum) groups = groups.filter(function (g) {
      return g.quarter && normalize(g.quarter).indexOf(["الاول", "الثاني", "الثالث", "الرابع"][quarterNum - 1]) !== -1;
    });
    if (monthName) groups = groups.filter(function (g) { return g.month && g.month.indexOf(monthName) !== -1; });
    if (groups.length) {
      var html = groups.slice(0, 4).map(function (g) {
        return "<p><b>" + esc(g.title) + "</b> — " + esc(g.whenLabel) + "، الأسبوع " + esc(g.week) +
          (g.rangeLabel ? " (" + esc(g.rangeLabel) + ")" : "") + "، ودي رسائله الستة:</p>" +
          g.messages.map(function (m) {
            return "<p><b>اليوم " + esc(m.day) + " — " + esc(m.dateLabel || "") + ":</b> " + esc(m.message) + "</p>";
          }).join("");
      }).join("");
      return { kind: "campaign", html: html + campSourceHtml() };
    }
  }
  /* محور */
  var axes = {}, axisList = [];
  CAMP.groups.forEach(function (g) {
    if (g.axis && !axes[g.axis]) { axes[g.axis] = 1; axisList.push(g.axis); }
  });
  var autoAxes = (RULES.campaignAutoAxes || []).map(normalize);
  var bestAxis = null;
  axisList.forEach(function (axis) {
    var aw = tokensOf(axis).filter(function (w) {
      /* «غذاء/نظام» حشو في أسئلة نجم لكنها كلمات موضوع في أسماء المحاور */
      var formWord = stemWord(w) === stemWord("غذاء") || stemWord(w) === stemWord("نظام");
      return (!isGenericToken(w) || formWord) && stemWord(w) !== stemWord("سلامه") && w !== "المحور" && !/^(الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)$/.test(w);
    });
    if (!aw.length) return;
    var matched = aw.filter(function (w) {
      return ct.distinctive.some(function (t) { return matchLevel(t, [w]) >= 2; });
    }).length;
    var missing = aw.length - matched;
    var strict = missing === 0 && matched >= 1;
    var flexible = context && matched >= 2 && missing <= 1;
    var isAuto = autoAxes.indexOf(normalize(axis).replace(/^المحور [^:]+:\s*/, "")) !== -1 ||
      autoAxes.some(function (a) { return normalize(axis).indexOf(a) !== -1; });
    var actionWord = /(مكافحه|نكافح|وقايه|منع|حمايه|سلامه)/.test(nq);
    var ctxWord = (RULES.campaignContextWords || []).some(function (w) { return nq.indexOf(normalize(w)) !== -1; });
    var genericHit = ct.generic.some(function (t) { return matchLevel(t, tokensOf(axis)) >= 2; });
    var auto = isAuto && strict && aw.length >= 2 && (genericHit || actionWord || ctxWord || ct.distinctive.length <= aw.length + 1);
    if (!(strict && (context || auto)) && !flexible) return;
    var score = matched * 10 - missing * 3 + (genericHit ? 2 : 0);
    if (!bestAxis || score > bestAxis.score) bestAxis = { axis: axis, score: score };
  });
  if (bestAxis) {
    var agroups = CAMP.groups.filter(function (g) { return g.axis === bestAxis.axis; });
    if (quarterNum) agroups = agroups.filter(function (g) {
      return g.quarter && normalize(g.quarter).indexOf(["الاول", "الثاني", "الثالث", "الرابع"][quarterNum - 1]) !== -1;
    }) || agroups;
    var ahtml = "";
    if (normalize(bestAxis.axis).indexOf("مكافحه العدوي") !== -1)
      ahtml += TPL.campaign.infectionControlIntroHtml;
    ahtml += agroups.slice(0, 4).map(function (g) {
      return "<p><b>" + esc(g.title) + "</b> — " + esc(g.whenLabel) + "، الأسبوع " + esc(g.week) +
        (g.rangeLabel ? " (" + esc(g.rangeLabel) + ")" : "") + "، ودي رسائله الستة:</p>" +
        g.messages.map(function (m) {
          return "<p><b>اليوم " + esc(m.day) + " — " + esc(m.dateLabel || "") + ":</b> " + esc(m.message) + "</p>";
        }).join("");
    }).join("");
    return { kind: "campaign", html: ahtml + campSourceHtml() };
  }
  if (!context) return null;
  /* بحث بمضمون الرسالة */
  var stop = {};
  (RULES.campaignSearchStopWords || []).forEach(function (w) { stop[normalize(w)] = 1; });
  var qtoks = expandTokens(q).filter(function (t) { return t.length > 2 && !stop[t] && !isGenericToken(t); });
  var scored = CAMP_MESSAGES.map(function (m) {
    var mw = tokensOf(m.message + " " + (m.axis || "")).filter(function (w) { return w.length > 3; });
    var seen = {}, pts = 0;
    mw.forEach(function (w) {
      var s = stemWord(w);
      if (seen[s]) return; seen[s] = 1;
      if (qtoks.some(function (t) { return wordMatch(t, w); })) pts++;
    });
    return { m: m, pts: pts };
  }).filter(function (x) { return x.pts >= 3; })
    .sort(function (a, b) { return b.pts - a.pts; }).slice(0, 3);
  if (scored.length && ct.distinctive.length > 2)
    return { kind: "campaign", html: TPL.campaign.closestMessagesIntroHtml +
      scored.map(function (x) { return campMsgHtml(x.m); }).join("") + campSourceHtml() };
  /* نظرة عامة على الحملة */
  var quarters = {};
  CAMP.groups.forEach(function (g) {
    quarters[g.quarter] = quarters[g.quarter] || { msgs: 0, weeks: 0 };
    quarters[g.quarter].msgs += g.messages.length; quarters[g.quarter].weeks++;
  });
  var qlines = Object.keys(quarters).map(function (qn) {
    return "<p>• <b>" + esc(qn) + "</b>: " + quarters[qn].msgs + " رسالة في " + quarters[qn].weeks + " أسبوع</p>";
  }).join("");
  return { kind: "campaign", html: TPL.campaign.overviewHtml
    .replace("{groupCount}", CAMP.groups.length)
    .replace(/\{quarterLines:[^}]*\}/, qlines) + campSourceHtml() };
}

/* ================= ردود نجم ================= */
function chipsHtml(titles) {
  return "<p>" + titles.map(function (t) {
    return '<button type="button" class="chip" data-suggest-q="' + esc(t) + '">' + esc(t) + "</button>";
  }).join(" ") + "</p>";
}
function topicReplyHtml(t) {
  var signsLabel = "العلامات والأعراض";
  if (t.cat === "مبادرات رئاسية وحملات توعوية") signsLabel = "مين يستفيد";
  if (t.cat === "إزاي تعمل ندوة؟") signsLabel = "نقاط أساسية";
  if (/تطعيمات الأطفال|البطاقة الصحية/.test(t.sub + " " + t.title)) signsLabel = "الجدول من الولادة";
  return "<p><b>" + esc(t.title) + "</b></p><p>(" + esc(MAIN_SHORT[t.cat] || t.cat) + " ← " + esc(t.sub) + ")</p>" +
    "<p>" + esc(t.what) + "</p>" +
    (t.signs ? "<p><b>" + signsLabel + ":</b> " + esc(t.signs) + "</p>" : "") +
    (t.prevent ? "<p><b>" + (t.cat === "مبادرات رئاسية وحملات توعوية" ? "ازاي تستفيد؟" : t.cat === "إزاي تعمل ندوة؟" ? "اعمل إيه عمليًا؟" : "الوقاية والعادات الصحية") + ":</b> " + esc(t.prevent) + "</p>" : "") +
    (t.care ? "<p><b>" + (t.cat === "إزاي تعمل ندوة؟" ? "خلي بالك:" : "راجع طبيب أو وحدة صحية لو:") + "</b> " + esc(t.care) + "</p>" : "") +
    sourceDetails(t.sourceName, t.sourceUrl);
}
function rumorReplyHtml(r) {
  return '<p class="verdict-line">' + esc(r.verdictLabel) + "</p>" +
    "<p>عن: «" + esc(r.rumor) + "»</p>" +
    "<p><b>الحقيقة:</b> " + esc(r.truth) + "</p>" +
    "<p><b>اعمل إيه؟</b> " + esc(r.action) + "</p>" +
    sourceDetails(r.sourceName, r.sourceUrl);
}
function approvedReplyHtml(a) {
  return "<p>" + nl2br(a.answer) + "</p>" + sourceDetails(a.sourceName, a.sourceUrl);
}
function mainTopicReply(q) {
  var ct = contentTokens(q);
  if (ct.distinctive.length < 1 || ct.distinctive.length > 3) return null;
  var best = null;
  D.sections.filter(function (s) { return s.kind === "main"; }).forEach(function (s) {
    var nameWords = tokensOf(s.shortTitle);
    var nameDistinctive = nameWords.filter(function (w) { return !isGenericToken(w); });
    var matched = ct.distinctive.filter(function (t) { return matchLevel(t, nameWords) >= 2; }).length;
    if (matched !== ct.distinctive.length) return;
    var extra = nameDistinctive.filter(function (w) {
      return !ct.distinctive.some(function (t) { return matchLevel(t, [w]) >= 2; });
    }).length;
    var score = matched * 10 - extra * 2;
    if (score >= 8 && (!best || score > best.score)) best = { s: s, score: score };
  });
  if (!best) return null;
  return { kind: "main-topic", html:
    "<p><b>" + esc(best.s.shortTitle) + "</b> ده قسم رئيسي في الموضوعات الصحية، ومتفرع منه " +
    best.s.subtopics.length + " موضوع فرعي. دوس على أي واحد وأشرحه لك:</p>" +
    chipsHtml(best.s.subtopics) +
    "<p>وهتلاقيهم مرتبين في قسم <b>الموضوعات الصحية ← " + esc(best.s.shortTitle) + "</b>.</p>" };
}
/* ================= مزامنة إجابات نجم أونلاين (اختيارية) =================
   نجم بيشتغل أوفلاين بالإجابات المضمّنة. لو النت موجود، التطبيق بيجيب
   answers.json من المستودع العام، يدمج الجديد/المعدّل، ويحفظه محليًا.
   أي فشل في الجلب بيعدّي بصمت والتطبيق يكمل بالإجابات المحلية. */
var NIGM_SYNC = {
  answersUrl: "https://raw.githubusercontent.com/mrnageb1999-bot/nigm-health-data/main/answers.json",
  /* قناة إرسال الأسئلة المجهولة: نموذج Google Forms عام في حساب محمود،
     بيستقبل نص السؤال بس (من غير أي بيانات شخصية) والردود بتتجمع في
     جدول مرتبط للمراجعة. مفيش أي سر أو توكن في التطبيق. */
  unknownEndpoint: "https://docs.google.com/forms/d/e/1FAIpQLSe__eNhBV-ojizvWj3n5KKOorU1JxbOnjg6DSpBcgD_ZZSVrw/formResponse",
  unknownField: "entry.476339695",
  cacheKey: "nigm_answers_cache",
  unknownKey: "nigm_unknown_questions"
};
function validAnswer(a) {
  return a && typeof a.question === "string" && a.question.trim() &&
    typeof a.answer === "string" && a.answer.trim();
}
function mergeAnswers(list) {
  var added = 0, updated = 0;
  /* فهرس مرة واحدة: قبل كده كل إجابة كانت بتعيد تطبيع كل الأسئلة
     الموجودة (670×670) فدمج الكاش عند الفتح كان بياخد ثواني ويجمّد التطبيق */
  var index = {};
  D.approvedAnswers.forEach(function (x, i) { index[normalize(x.question)] = i; });
  (list || []).forEach(function (a) {
    if (!validAnswer(a)) return;
    var nq = normalize(a.question);
    var idx = Object.prototype.hasOwnProperty.call(index, nq) ? index[nq] : -1;
    var clean = { question: a.question, answer: a.answer, keywords: a.keywords || "",
                  sourceName: a.sourceName || "", sourceUrl: a.sourceUrl || "" };
    if (idx >= 0) { D.approvedAnswers[idx] = clean; updated++; }
    else { index[nq] = D.approvedAnswers.length; D.approvedAnswers.push(clean); added++; }
  });
  return { added: added, updated: updated, total: D.approvedAnswers.length };
}
function loadCachedAnswers() {
  try {
    if (typeof localStorage === "undefined") return null;
    var raw = localStorage.getItem(NIGM_SYNC.cacheKey);
    if (!raw) return null;
    var doc = JSON.parse(raw);
    if (doc && Array.isArray(doc.answers)) { mergeAnswers(doc.answers); return doc; }
  } catch (e) { /* كاش تالف: نكمل بالمضمّن */ }
  return null;
}
var cachedAnswersDoc = loadCachedAnswers();
function syncAnswersOnline(fetchFn) {
  var f = fetchFn || (typeof fetch !== "undefined" ? fetch : null);
  if (!f || !NIGM_SYNC.answersUrl) return Promise.resolve({ ok: false, reason: "no-fetch" });
  var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;
  /* كسر كاش HTTP: raw.githubusercontent بيبعت Cache-Control: max-age=300،
     وبعض نسخ WebView بتتجاهل cache:"no-cache" — باراميتر متغير يضمن أحدث نسخة */
  var url = NIGM_SYNC.answersUrl + (NIGM_SYNC.answersUrl.indexOf("?") === -1 ? "?" : "&") +
    "t=" + Date.now();
  return f(url, ctrl ? { signal: ctrl.signal, cache: "no-store" } : { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
    .then(function (doc) {
      if (timer) clearTimeout(timer);
      if (!doc || !Array.isArray(doc.answers)) return { ok: false, reason: "bad-doc" };
      var res = mergeAnswers(doc.answers);
      try {
        if (typeof localStorage !== "undefined")
          localStorage.setItem(NIGM_SYNC.cacheKey, JSON.stringify(doc));
      } catch (e) { /* الحفظ المحلي اختياري */ }
      return { ok: true, version: doc.version || null, added: res.added,
               updated: res.updated, total: res.total };
    })
    .catch(function (e) {
      if (timer) clearTimeout(timer);
      return { ok: false, reason: String(e && e.message || e) };
    });
}
function readUnknownQueue() {
  try {
    if (typeof localStorage === "undefined") return [];
    return JSON.parse(localStorage.getItem(NIGM_SYNC.unknownKey) || "[]");
  } catch (e) { return []; }
}
function writeUnknownQueue(arr) {
  try {
    if (typeof localStorage !== "undefined")
      localStorage.setItem(NIGM_SYNC.unknownKey, JSON.stringify(arr));
  } catch (e) { /* اختياري */ }
}
function flushUnknownQuestions(fetchFn) {
  var queue = readUnknownQueue().filter(function (x) { return !x.sent; });
  if (!NIGM_SYNC.unknownEndpoint)
    return Promise.resolve({ ok: false, reason: "no-endpoint", queued: queue.length });
  var f = fetchFn || (typeof fetch !== "undefined" ? fetch : null);
  if (!f) return Promise.resolve({ ok: false, reason: "no-fetch", queued: queue.length });
  if (!queue.length) return Promise.resolve({ ok: true, sent: 0, queued: 0 });
  /* كل سؤال بيتبعت لوحده لنموذج Google Forms (نص السؤال بس).
     no-cors لأن النموذج ما بيرجعش CORS: النجاح = مفيش خطأ شبكة.
     اللي يفشل يفضل في الطابور ويتعاد إرساله المرة الجاية،
     واللي نجح بيتعلّم sent فما بيتبعتش مرتين. */
  var sentCount = 0, failed = 0;
  var chain = Promise.resolve();
  queue.forEach(function (item) {
    chain = chain.then(function () {
      var body = NIGM_SYNC.unknownField + "=" + encodeURIComponent(item.question || "");
      return f(NIGM_SYNC.unknownEndpoint, {
          method: "POST", mode: "no-cors",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body
        })
        .then(function () {
          var all = readUnknownQueue();
          all.forEach(function (x) {
            if (x.normalized === item.normalized && !x.sent) {
              x.sent = true; x.sentAt = new Date().toISOString();
            }
          });
          writeUnknownQueue(all);
          sentCount++;
        })
        .catch(function () { failed++; });
    });
  });
  return chain.then(function () {
    return { ok: failed === 0, sent: sentCount, queued: failed };
  });
}
var lastSyncAt = 0, syncInFlight = null;
function syncOnline(force) {
  /* منع التكرار: مزامنة واحدة شغالة، ومش أكتر من مرة كل دقيقة إلا لو force */
  if (syncInFlight) return syncInFlight;
  if (!force && Date.now() - lastSyncAt < 60000)
    return Promise.resolve({ answers: { ok: false, reason: "throttled" }, unknown: null });
  lastSyncAt = Date.now();
  syncInFlight = syncAnswersOnline().then(function (r) {
    return flushUnknownQuestions().then(function (u) { return { answers: r, unknown: u }; });
  }).then(function (res) { syncInFlight = null; return res; },
          function (e) { syncInFlight = null; throw e; });
  return syncInFlight;
}
function saveUnknownQuestion(q) {
  try {
    if (typeof localStorage === "undefined") return;
    var key = "nigm_unknown_questions";
    var arr = JSON.parse(localStorage.getItem(key) || "[]");
    var nq = normalize(q), found = null;
    arr.forEach(function (x) { if (x.normalized === nq) found = x; });
    if (found) { found.count = (found.count || 1) + 1; found.lastAt = new Date().toISOString(); }
    else arr.push({ question: q, normalized: nq, count: 1, at: new Date().toISOString(), sent: false });
    localStorage.setItem(key, JSON.stringify(arr));
  } catch (e) { /* الحفظ المحلي اختياري */ }
  flushUnknownQuestions();
}
/* رد «صحي مجهول»: تسجيل السؤال للمراجعة + الخطوط الساخنة.
   بيتبني وقت الحاجة بس (مش وقت عرض الاختيارات) عشان سؤال اتجاوب
   من اختيار ما يتسجلش كمجهول */
function unknownHealthReply(q, suggHtml) {
  saveUnknownQuestion(q);
  var note = NIGM_SYNC.unknownEndpoint
    ? "سؤالك اتسجل وهيتبعت للمراجعة عشان نضيف إجابته الموثقة، من غير أي بيانات شخصية."
    : "سؤالك اتحفظ على جهازك بس، من غير ما يتبعت لأي مكان.";
  return { kind: "unknown-health",
    html: TPL.unknownHealthHtml.replace("{suggestionsHtml}", suggHtml || "") +
      '<p class="recorded-note">' + note + "</p>" };
}
/* ================= الرد الهجين عبر وسيط الذكاء الاصطناعي =================
   بيشتغل بس لما الرد المحلي «صحي مجهول»: السؤال بيتبعت مع أقرب
   إجابات موثقة، والوسيط بيصيغ الرد منها بس. أي فشل (أوفلاين،
   حصة خلصت، عنوان لسه placeholder) بيرجع null والتطبيق بيقع على
   السلوك الحالي: تسجيل السؤال للمراجعة + الخطوط الساخنة.
   خارج الصحة بيترفض محليًا وما بيتبعتش أبدًا. */
function aiProxyConfigured() {
  return !!NIGM_AI.proxyUrl && NIGM_AI.proxyUrl.indexOf("REPLACE-ME") === -1;
}
function nearestApprovedAnswers(q) {
  approvedMatch(q); /* بيحدّث LAST_APPROVED_CANDS بأقرب مرشحين */
  return LAST_APPROVED_CANDS
    .filter(function (c) { return c.matched >= 1 && c.score >= 1.2; })
    .slice(0, 3)
    .map(function (c) {
      return { question: c.item.question, answer: c.item.answer,
               sourceName: c.item.sourceName || "", sourceUrl: c.item.sourceUrl || "" };
    });
}
function aiAsk(q, fetchFn) {
  if (!aiProxyConfigured()) return Promise.resolve(null);
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    return Promise.resolve(null);
  var answers = nearestApprovedAnswers(q);
  if (!answers.length) return Promise.resolve(null);
  var f = fetchFn || (typeof fetch !== "undefined" ? fetch : null);
  if (!f) return Promise.resolve(null);
  var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, NIGM_AI.timeoutMs) : null;
  var opts = { method: "POST", headers: { "Content-Type": "application/json" },
               body: JSON.stringify({ question: q, answers: answers }) };
  if (ctrl) opts.signal = ctrl.signal;
  return f(NIGM_AI.proxyUrl, opts)
    .then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) return null; /* حصة/معدل/خطأ وسيط: نقع على المحلي */
      return r.json();
    })
    .then(function (doc) {
      if (!doc || typeof doc.answer !== "string" || !doc.answer.trim()) return null;
      var text = doc.answer.trim();
      /* الوسيط نفسه قال ما عندوش رد موثق: خلي الرد المحلي المجهول */
      if (text.indexOf("ما عنديش رد موثق") !== -1) return null;
      var seen = {}, sources = "";
      answers.forEach(function (a) {
        var key = (a.sourceName || "") + "|" + (a.sourceUrl || "");
        if (!seen[key] && (a.sourceName || a.sourceUrl)) {
          seen[key] = 1;
          sources += sourceDetails(a.sourceName, a.sourceUrl);
        }
      });
      var note = NIGM_SYNC.unknownEndpoint
        ? "سؤالك اتسجل كمان للمراجعة عشان نضيف إجابته الموثقة، من غير أي بيانات شخصية."
        : "سؤالك اتحفظ على جهازك بس، من غير ما يتبعت لأي مكان.";
      return { kind: "ai", html: "<p>" + nl2br(text) + "</p>" + sources +
        '<p class="recorded-note">' + note + "</p>" };
    })
    .catch(function () {
      if (timer) clearTimeout(timer);
      return null;
    });
}
/* اسم مرض/متلازمة مش موجود في المحتوى (مارفان، بهجت): مجهول فعلًا،
   ما نردش بأقرب إجابة عن كلمة تانية في الجملة */
function unknownDiseaseName(q) {
  var toks = tokensOf(q);
  for (var i = 0; i + 1 < toks.length; i++) {
    if (toks[i] === "متلازمه" || toks[i] === "مرض") {
      var name = toks[i + 1];
      if (name.length >= 4 && !isGenericToken(name) && tokenWeight(name).df === 0) return true;
    }
  }
  return false;
}
/* تطعيمات الأطفال حسب العمر: سؤال فيه تطعيم + عمر/معاد يروح لمعاد
   التطعيم المناسب لعمر الطفل، مش لإجابة أعراض ما بعد التطعيم.
   الأعراض تطلع بس لو السؤال عن حرارة/وجع/احمرار بعد التطعيم. */
var VAX_MILESTONES = [
  { months: 0,  q: "تطعيمات المولود عند الولادة ايه" },
  { months: 2,  q: "ابني عنده شهرين يطعم ايه" },
  { months: 4,  q: "تطعيم 4 شهور ايه" },
  { months: 6,  q: "تطعيم 6 شهور ايه" },
  { months: 9,  q: "تطعيم 9 شهور ايه" },
  { months: 12, q: "تطعيم 12 شهر سنة ايه" },
  { months: 18, q: "تطعيم 18 شهر سنة ونص ايه" }
];
function vaxAgeMonths(q) {
  var s = String(q || "").replace(/[٠-٩]/g, function (c) { return "٠١٢٣٤٥٦٧٨٩".indexOf(c); });
  var nq = normalize(s);
  if (/(سنه ونص|سنة ونص|عام ونص)/.test(s) || /سنه ونص/.test(nq)) return 18;
  if (/(سنتين|عامين)/.test(nq)) return 24;
  var m = nq.match(/(\d+)\s*(شهر|شهور|اشهر)/);
  if (m) return parseInt(m[1], 10);
  var words = { "شهرين": 2, "تلات شهور": 3, "ثلاث شهور": 3, "اربع شهور": 4, "اربعه شهور": 4,
    "خمس شهور": 5, "خمسه شهور": 5, "ست شهور": 6, "سته شهور": 6, "سبع شهور": 7, "سبعه شهور": 7,
    "تمن شهور": 8, "تمانيه شهور": 8, "تسع شهور": 9, "تسعه شهور": 9, "عشر شهور": 10, "عشره شهور": 10,
    "حداشر شهر": 11, "اتناشر شهر": 12 };
  for (var w in words) if (nq.indexOf(w) !== -1) return words[w];
  if (/(^|\s)(سنه|عام)(\s|$)/.test(nq) && /(عنده|عمره|عمرها|تم|كمل|بقي|بقى)/.test(nq)) return 12;
  if (/(مولود|حديث الولاده|لسه مولود|عمره يوم|عنده يوم|ايام)/.test(nq)) return 0;
  return null;
}
function vaccineAgeReply(q) {
  var nq = normalize(q);
  if (!/(تطعيم|يطعم|لقاح|جرعه)/.test(nq)) return null;
  /* أعراض بعد التطعيم: دي إجابتها المعتمدة، ما نخطفهاش */
  if (/بعد.*(تطعيم|لقاح|جرعه)/.test(nq) ||
      /(سخن|سخونيه|حراره|وجع|احمرار|ورم|تورم|عياط).*(تطعيم|لقاح)/.test(nq)) return null;
  /* تطعيمات مش بتاعة جدول الأطفال */
  if (/(انفلونزا|سعار|كلب|قطه|حامل|تيتانوس الحامل|كورونا|مسافر|سفر)/.test(nq)) return null;
  var age = vaxAgeMonths(q);
  var scheduleIntent = /(جدول|مواعيد|معاد|الجاي|امتي|فات|فاته|اتاخر|تاخير)/.test(nq);
  if (age === null && !scheduleIntent) return null;
  if (age === null) return null; /* جدول عام: إجابته المعتمدة موجودة */
  var target = null;
  for (var i = 0; i < VAX_MILESTONES.length; i++)
    if (age <= VAX_MILESTONES[i].months) { target = VAX_MILESTONES[i]; break; }
  if (!target) {
    /* أكبر من سنة ونص: الجدول الإجباري خلص، ولو فاتت جرعة يتعوض */
    var done = null;
    D.approvedAnswers.forEach(function (a) {
      if (a.question === "جدول التطعيمات الاجبارية للاطفال ومواعيدها") done = a;
    });
    if (!done) return null;
    return { kind: "approved", html:
      "<p>جدول التطعيمات الإجبارية بيخلص عند 18 شهر (سنة ونص) بالجرعات المنشطة، فمفيش معاد إجباري جديد بعد كده في الجدول. لو فاتته أي جرعة وهو صغير، روح مكتب الصحة أو الوحدة الصحية بالبطاقة الصحية وهيحددوا التعويض المستحق.</p>" +
      sourceDetails(done.sourceName, done.sourceUrl) };
  }
  var ans = null;
  D.approvedAnswers.forEach(function (a) { if (a.question === target.q) ans = a; });
  if (!ans) return null;
  var intro = age < target.months
    ? "<p>المعاد الجاي لابنك هو تطعيم " + (target.months === 0 ? "الولادة" : target.months + " شهور") + ":</p>"
    : "";
  return { kind: "approved", html: intro + approvedReplyHtml(ans),
    voiceQuestion: intro ? null : ans.question };
}
/* ندوة عن موضوع صحي محدد: «عايز اعمل ندوه عن الدرن» قصدها مادة
   الندوة عن الدرن نفسه، مش طريقة عمل الندوة. كلمة «ندوه» كانت بتسحب
   المطابقة لكروت قسم «إزاي تعمل ندوة؟» وإجابات مهارات الندوة، فنجم
   يرد بالمشورة الصحية وما يتكلمش عن الموضوع خالص. هنا بنستخرج
   الموضوع اللي بعد «عن» ونطابقه لوحده مع الإجابات المعتمدة وكروت
   الموضوعات (من غير كروت القسم صفر)، ونقدمه كمادة جاهزة للندوة.
   سؤال الطريقة من غير موضوع محدد («ازاي اعمل ندوة»/«ندوة ناجحة»/
   «ندوة للأمهات») بيرجع null ويكمل في المسار العادي لقسم صفر. */
var SEMINAR_FILLER = {};
["ساعدني", "ساعدوني", "لو", "سمحت", "ممكن", "عايز", "عاوز", "اعمل", "اعملها",
 "احضر", "حضر", "جهز", "اكتب", "قولي", "قول", "اقول", "اتكلم", "اشرح", "ايه",
 "ازاي", "معلومات", "كلام", "موضوع", "عنوان", "النهارده", "بكره", "امبارح",
 "دلوقتي", "للأمهات", "للامهات", "للطلاب", "للطالبات", "للرجال", "للستات",
 "للنساء", "للشباب", "للأطفال", "للاطفال", "لكبار", "للمسنين", "للعمال",
 "للموظفين", "في", "من", "على", "عن", "حول", "بخصوص", "شوية", "شويه"
].forEach(function (w) { SEMINAR_FILLER[normalize(w)] = 1; });
var SEMINAR_METHOD_ONLY = {};
["ناجحة", "ناجح", "تثقيفية", "صحية", "جديدة", "كبيرة", "صغيرة", "مهمة",
 "عامة", "شاملة", "قصيرة", "طويلة", "مفيدة", "شيقة", "ممتعة", "أولى", "تانية"
].forEach(function (w) { SEMINAR_METHOD_ONLY[normalize(w)] = 1; });
var SEMINAR_AUDIENCE_ONLY = {};
["أمهات", "امهات", "طلاب", "طالبات", "رجال", "ستات", "نساء", "شباب",
 "أطفال", "اطفال", "مسنين", "عمال", "موظفين", "ناس", "جمهور"
].forEach(function (w) { SEMINAR_AUDIENCE_ONLY[normalize(w)] = 1; });
function seminarTopicPhrase(q) {
  var nq = normalize(q);
  if (!/(^|\s)(ندوه|محاضره)(\s|$)/.test(nq)) return null;
  var rest = null, m;
  m = nq.match(/(?:ندوه|محاضره)\s+(?:تثقيفيه\s+|صحيه\s+)?(?:عن|حول|بخصوص)\s+(.+)$/);
  if (m) rest = m[1];
  if (!rest) {
    m = nq.match(/(?:عن|حول|بخصوص)\s+(.+?)\s+(?:في|خلال|اثناء)\s+(?:ندوه|محاضره)/);
    if (m) rest = m[1];
  }
  if (!rest) {
    var toks = nq.split(" "), idx = -1;
    for (var i = 0; i < toks.length; i++)
      if (toks[i] === "ندوه" || toks[i] === "محاضره") { idx = i; break; }
    if (idx === -1 || idx === toks.length - 1) return null;
    rest = toks.slice(idx + 1).join(" ");
  }
  var kept = rest.split(" ").filter(function (t) {
    return t && !SEMINAR_FILLER[t] && !SEMINAR_METHOD_ONLY[t];
  });
  if (!kept.length) return null;
  if (kept.every(function (t) { return SEMINAR_AUDIENCE_ONLY[t]; })) return null;
  return kept.join(" ");
}
function seminarTopicReply(q) {
  var phrase = seminarTopicPhrase(q);
  if (!phrase) return null;
  var ct = contentTokens(phrase);
  if (!ct.distinctive.length) return null;
  var cards = D.topics.filter(function (t) { return t.cat !== "إزاي تعمل ندوة؟"; });
  var cardRanked = ranked(cards, topicScoreDetail, phrase, 7);
  var topCard = cardRanked[0] || null;
  var cardTitleWords = topCard
    ? tokensOf(topCard.item.title).concat(tokensOf(topCard.item.sub),
        phraseWords((topCard.item.keywords || []).concat((M.topicExtraKeywords || {})[topCard.item.title] || [])))
    : [];
  var cardCoversAll = !!topCard && ct.distinctive.every(function (tok) {
    return matchLevel(tok, cardTitleWords) >= 2;
  });
  /* موضوع مش صحي («ندوة عن الكورة»): ما نخطفش السؤال، يكمل عادي.
     «السل» لوحده مش في كلمات الصحة بصيغته دي، فمطابقة عنوان كارت
     الموضوع لكل كلمات العبارة بتكفي كدليل إنه موضوع صحي محدد */
  if (!isHealthRelated(phrase) && !cardCoversAll) return null;
  var approved = approvedMatch(phrase);
  var cands = LAST_APPROVED_CANDS.slice();
  var intro = "<p>دي مادة جاهزة لندوتك عن <b>" + esc(phrase) +
    "</b>، تقدر تقولها للناس زي ما هي:</p>";
  /* إجابة معتمدة مكتوبة أصلًا كمادة ندوة عن الموضوع ده (ندوة الدرن) */
  for (var i = 0; i < cands.length; i++) {
    var cand = cands[i];
    if (!/(ندوه|محاضره)/.test(normalize(cand.item.question))) continue;
    var qWords = tokensOf(cand.item.question).concat(tokensOf(cand.item.keywords || ""));
    if (ct.distinctive.some(function (tok) { return matchLevel(tok, qWords) >= 2; }))
      return { kind: "approved", html: intro + approvedReplyHtml(cand.item), voiceQuestion: null };
  }
  if (topCard && topCard.score >= 10 && cardCoversAll)
    return { kind: "topic", html: intro + topicReplyHtml(topCard.item) };
  if (approved && approvedConfident(approved, cands))
    return { kind: "approved", html: intro + approvedReplyHtml(approved.item), voiceQuestion: null };
  if (topCard && topCard.score >= 10)
    return { kind: "topic", html: intro + topicReplyHtml(topCard.item) };
  if (approved)
    return { kind: "approved", html: intro + approvedReplyHtml(approved.item), voiceQuestion: null };
  if (topCard)
    return { kind: "topic", html: intro + topicReplyHtml(topCard.item) };
  return null;
}
function nigmReply(q) {
  var nq = normalize(q), ct = contentTokens(q);
  /* 1) طوارئ */
  for (var i = 0; i < (M.emergencyWords || []).length; i++)
    if (nq.indexOf(normalize(M.emergencyWords[i])) !== -1)
      return { kind: "emergency", html: TPL.emergencyHtml };
  if (/(بلع|شرب).*(دوا|حبوب|حبه|سم|كلور|مبيد|بطاريه)/.test(nq))
    return { kind: "emergency", html: TPL.emergencyHtml };
  /* 2) تحية قصيرة */
  if (tokensOf(q).length <= 4 && /^(سلام|اهلا|هاي|مرحبا|صباح|مساء|ازيك|عامل ايه|اخبارك)/.test(nq))
    return { kind: "greeting", html: TPL.greetingHtml };
  /* 2ب) خارج الصحة صراحة */
  if (isOffTopicIntent(q, true)) return { kind: "refused", html: TPL.refusedHtml };
  /* 2ج) ندوة عن موضوع صحي محدد: مادة الموضوع نفسه، مش طريقة الندوة */
  var seminar = seminarTopicReply(q);
  if (seminar) return seminar;
  if (unknownDiseaseName(q)) return unknownHealthReply(q, "");
  var vax = vaccineAgeReply(q);
  if (vax) return vax;
  var approved = approvedMatch(q);
  var approvedCands = LAST_APPROVED_CANDS.slice();
  /* 3) يوم عالمي بعلامة صريحة */
  var worldExplicit = /(يوم عالمي|اليوم العالمي|اسبوع عالمي|الاسبوع العالمي|يوم دولي|اليوم الدولي|شهر التوعيه|امتي اليوم|امتي الاسبوع|تاريخ اليوم|معاد اليوم|يوم ايه|اسبوع ايه)/.test(nq) ||
    /(^|\s)(يوم|اسبوع|شهر)\s+(التوعيه|\S+\s+(العالمي|الدولي))/.test(nq);
  /* اسم اليوم نفسه مذكور حرفيًا في السؤال (زي زرار «اسأل نجم عن
     اليوم ده» في الكارت): ده أوضح قصد، يرد بشرح اليوم على طول */
  var worldExact = null;
  D.worldDays.forEach(function (w) {
    var bare = w.name.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
    if (nq.indexOf(normalize(w.name)) !== -1 || nq.indexOf(normalize(bare)) !== -1)
      if (!worldExact || w.name.length > worldExact.name.length) worldExact = w;
  });
  var worldRanked = ranked(D.worldDays, worldDayScoreDetail, q, 0);
  function worldHtml(w) {
    return "<p><b>" + esc(w.name) + "</b></p><p><b>معاده:</b> " + esc(w.date) + " (شهر " + esc(w.month) + ")</p>" +
      "<p>" + esc(w.detail || w.about) + "</p>" +
      "<p>هتلاقيه في قسم <b>الموضوعات الصحية ← الأيام العالمية</b> مع باقي أيام وأسابيع التوعية بتواريخها، ولو عايز شرح الموضوع نفسه اسألني عنه.</p>" +
      sourceDetails(w.sourceName || "منظمة الصحة العالمية — حملات وأيام الصحة العالمية، ووزارة الصحة والسكان المصرية", w.sourceUrl || null);
  }
  if (worldExact)
    return { kind: "world-day", html: worldHtml(worldExact) };
  if (worldExplicit && worldRanked.length && worldRanked[0].score >= 8)
    return { kind: "world-day", html: worldHtml(worldRanked[0].item) };
  /* 4) حملة 365 */
  var camp = campaignReply(q);
  if (camp) return camp;
  /* إجابة معتمدة واثقة (عتبات approvedConfident) تتقدم على اليوم
     العالمي غير الصريح والثابت وتتجاوب على طول. المتوسطة ما
     تتجاوبش على طول: بتتعرض اختيارات تحت */
  if (approved && approvedConfident(approved, approvedCands))
    return { kind: "approved", html: approvedReplyHtml(approved.item),
      voiceQuestion: approved.item.question };
  /* 5) يوم عالمي من غير علامة */
  if (worldRanked.length && worldRanked[0].score >= 21)
    return { kind: "world-day", html: worldHtml(worldRanked[0].item) };
  /* 6) قسم رئيسي */
  var main = mainTopicReply(q);
  if (main) return main;
  /* 6ب) مطابقة متوسطة: إجابة معتمدة مش واثقة، أو مرشح قريب بدرجة
     4.2+ من غير ما يعدّي عتبة القبول أصلًا (ضهري قافش/عيني واجعاني).
     ما نجاوبش على طول: نعرض اختيار أو اتنين + «مش دي» اللي تروح
     للذكاء الاصطناعي. مفيش مرشح قريب = مجهول تمامًا تحت */
  var choicePicks = approvedChoiceCandidates(q, approvedCands);
  if (choicePicks.length && (approved || choicePicks[0].score >= 4.2 ||
      (choicePicks.length >= 2 && choicePicks[0].score >= 4.0)))
    return approvedChoiceReply(q, choicePicks);
  /* 7) موضوع أو شائعة حسب صيغة السؤال */
  var topicsRanked = ranked(D.topics, topicScoreDetail, q, 7);
  /* سؤال سخونة/حرارة عام ما يروحش لموضوع حصبة/طفح إلا لو السؤال
     نفسه فيه طفح أو حصبة فعلًا: «عندي دور سخونة» إجابتها السخونة
     العامة، مش الحمى والطفح الجلدي */
  if (!/(حصبه|طفح|بقع حمرا|حبوب جلد)/.test(nq))
    topicsRanked = topicsRanked.filter(function (r) {
      return !/(حصبه|طفح)/.test(normalize(r.item.title));
    });
  var rumorsRanked = ranked(D.rumors, rumorScoreDetail, q, 7);
  var infoIntent = /(اهميه|فايده|اعراض|علامات|ازاي|امتي|ايه|وقايه|اقي|احمي|جدول|مواعيد)/.test(nq);
  var claimIntent = /(بيسبب|يسبب|بيعالج|يعالج|تتعالج|سمعت|بيقولوا|صح ولا|بينتقل|بيتنقل|اخف من|يغني|اوقف|مجرد ورقه)/.test(nq);
  var topTopic = topicsRanked[0] || null, topRumor = rumorsRanked[0] || null;
  if (claimIntent && topRumor && topRumor.score >= 8 && (!topTopic || topTopic.score < topRumor.score + 10))
    return { kind: "rumor", html: rumorReplyHtml(topRumor.item) };
  if (topTopic && (infoIntent || !topRumor || topTopic.score >= topRumor.score)) {
    var second = topicsRanked[1];
    /* موضوعين قريبين من بعض (فارق درجتين أو أقل) ومفيش واحد واثق
       بدرجة عالية: اختيارات + «مش دي» بدل ما نجاوب عن موضوع غلط */
    if (second && topTopic.score - second.score <= 2 && topTopic.score < 18) {
      var near = [], seenTitles = {};
      topicsRanked.forEach(function (r) {
        if (near.length >= 2 || topTopic.score - r.score > 2) return;
        if (seenTitles[r.item.title]) return;
        seenTitles[r.item.title] = 1; near.push(r);
      });
      if (near.length > 1)
        return choiceReply(q, near.map(function (r) {
          return { label: r.item.title, html: topicReplyHtml(r.item), voiceQuestion: null };
        }));
    }
    return { kind: "topic", html: topicReplyHtml(topTopic.item) };
  }
  if (topRumor) return { kind: "rumor", html: rumorReplyHtml(topRumor.item) };
  if (topTopic) return { kind: "topic", html: topicReplyHtml(topTopic.item) };
  /* إجابة معتمدة متوسطة من غير اختيارات صالحة ما تتجاوبش على طول:
     بتقع على مسار الصحي المجهول (ذكاء اصطناعي مقيد بالموثق) تحت */
  /* 10) بلا كلمات مميزة، إلا لو إشارة صحية قوية (تعبان أوي) */
  if (!ct.distinctive.length && !hasStrongHealthSignal(q))
    return { kind: "unclear", html: TPL.unclearHtml };
  /* 11) صحي مجهول: من غير تخمين، حفظ محلي، توجيه للخطوط.
     الشك الصحي يتعامل كسؤال صحي ويروح لمسار الذكاء الاصطناعي
     والتسجيل للمراجعة، والرفض بس لبرّه الصحة بوضوح. */
  if (!isOffTopicIntent(q) && (approved || isHealthRelated(q) || hasHealthDoubt(q))) {
    var nearTopics = ranked(D.topics, topicScoreDetail, q, 1).slice(0, 3);
    var sugg = "";
    if (nearTopics.length) {
      var tt = [];
      nearTopics.forEach(function (r) { if (tt.indexOf(r.item.title) === -1) tt.push(r.item.title); });
      sugg = "<p>أقرب موضوعات موثقة عندي لسؤالك، دوس على أي واحد وأشرحه لك:</p>" + chipsHtml(tt);
    }
    return unknownHealthReply(q, sugg);
  }
  /* 12) برّه الصحة */
  return { kind: "refused", html: TPL.refusedHtml };
}

/* ================= الواجهة ================= */
var state = {
  view: "home",
  topics: { level: "sections", section: null, card: null, query: "", month: "الكل",
            campQuery: "", openSubs: {}, openWeeks: {} },
  rumors: { query: "", cat: "الكل", openId: null },
  news: { query: "", articleId: null, feed: null, feedState: "idle" }
};
function $(id) { return document.getElementById(id); }
/* ---------- حركات الواجهة (خفيفة، transform/opacity بس) ---------- */
var REDUCED_MOTION = typeof window !== "undefined" && window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function animateCount(el, target) {
  if (!el || isNaN(target)) return;
  if (REDUCED_MOTION || !window.requestAnimationFrame) { el.textContent = target; return; }
  var dur = 750, t0 = null;
  function step(ts) {
    if (!t0) t0 = ts;
    var p = Math.min((ts - t0) / dur, 1);
    var eased = 1 - Math.pow(1 - p, 3); /* easeOutCubic */
    el.textContent = Math.round(target * eased);
    if (p < 1) window.requestAnimationFrame(step);
  }
  window.requestAnimationFrame(step);
}
function runCounters() {
  var view = $("view"); if (!view) return;
  var nums = view.querySelectorAll(".hot-num[data-count],.count-num[data-count]");
  for (var i = 0; i < nums.length; i++)
    animateCount(nums[i], parseInt(nums[i].getAttribute("data-count"), 10));
}
var viewEnterTimer = null;
function animateView() {
  var view = $("view"); if (!view) return;
  view.classList.remove("view-enter");
  void view.offsetWidth; /* إعادة تشغيل الحركة */
  view.classList.add("view-enter");
  runCounters();
  /* نشيل الكلاس بعد ما الحركة تخلص عشان إعادة الرسم (بحث/فلترة) ما تعيدهاش */
  clearTimeout(viewEnterTimer);
  viewEnterTimer = setTimeout(function () { view.classList.remove("view-enter"); }, 1100);
}
var toastTimer = null;
function toast(msg) {
  var t = $("toast"); if (!t) return;
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2400);
}
function copyText(text, btn, doneLabel) {
  function done() {
    toast(doneLabel || "اتنسخ، جاهز للنشر");
    if (btn) {
      var old = btn.textContent;
      btn.textContent = doneLabel || "اتنسخ، جاهز للنشر";
      btn.classList.add("done");
      setTimeout(function () { btn.textContent = old; btn.classList.remove("done"); }, 2200);
    }
  }
  function fallback() {
    var ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.focus(); ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta); done();
  }
  if (navigator.clipboard && navigator.clipboard.writeText)
    navigator.clipboard.writeText(text).then(done, fallback);
  else fallback();
}
var PHONE_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.08 4.18 2 2 0 0 1 4.06 2h3a2 2 0 0 1 2 1.72c.13.96.37 1.9.72 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.35 1.85.59 2.81.72A2 2 0 0 1 22 16.92z"/></svg>';
function backHomeBtn() {
  return '<button type="button" class="back-home" data-nav="home" aria-label="رجوع للصفحة الرئيسية">→ رجوع للصفحة الرئيسية</button>';
}

/* ================= المفضلة وحجم الخط والوضع الليلي =================
   كلها بتتحفظ على الجهاز بس في localStorage، من غير تسجيل. */
var FAVORITES_KEY = "mithaqaf_favorites_v1";
var FONT_KEY = "mithaqaf_font_scale_v1";
var THEME_KEY = "mithaqaf_theme_v1";
var FONT_LEVELS = [0.95, 1, 1.12, 1.25];
function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function lsSet(key, val) { try { localStorage.setItem(key, val); return true; } catch (e) { return false; } }
function readFavorites() {
  try {
    var arr = JSON.parse(lsGet(FAVORITES_KEY) || "[]");
    return Array.isArray(arr) ? arr.filter(function (f) {
      return f && f.kind && f.id && f.title;
    }) : [];
  } catch (e) { return []; }
}
function isFavorite(kind, id) {
  return readFavorites().some(function (f) { return f.kind === kind && f.id === id; });
}
function toggleFavorite(kind, id, title, sub) {
  var arr = readFavorites();
  var i = -1;
  arr.forEach(function (f, idx) { if (f.kind === kind && f.id === id) i = idx; });
  if (i >= 0) arr.splice(i, 1);
  else arr.unshift({ kind: kind, id: id, title: title, sub: sub || "" });
  lsSet(FAVORITES_KEY, JSON.stringify(arr));
  return i < 0;
}
function favBtnHtml(kind, id, title, sub) {
  var on = isFavorite(kind, id);
  return '<button type="button" class="fav-btn' + (on ? " on" : "") + '" data-fav="' + esc(kind) +
    '" data-fav-id="' + esc(id) + '" data-fav-title="' + esc(title) + '" data-fav-sub="' + esc(sub || "") +
    '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' +
    (on ? "شيل من المفضلة" : "احفظ في المفضلة") + '" title="' +
    (on ? "في المفضلة" : "احفظ في المفضلة") + '">' + (on ? "★" : "☆") + "</button>";
}
function fontLevelIndex() {
  var v = parseFloat(lsGet(FONT_KEY));
  var i = FONT_LEVELS.indexOf(v);
  return i >= 0 ? i : 1;
}
function currentTheme() { return lsGet(THEME_KEY) === "dark" ? "dark" : "light"; }
function applyPrefs() {
  if (typeof document === "undefined" || !document.documentElement) return;
  document.documentElement.setAttribute("data-theme", currentTheme());
  document.documentElement.style.setProperty("--font-scale", String(FONT_LEVELS[fontLevelIndex()]));
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", currentTheme() === "dark" ? "#0b1226" : "#0a1e5e");
}
function setFontLevel(idx) {
  idx = Math.max(0, Math.min(FONT_LEVELS.length - 1, idx));
  lsSet(FONT_KEY, String(FONT_LEVELS[idx]));
  applyPrefs();
  return FONT_LEVELS[idx];
}
function toggleTheme() {
  var next = currentTheme() === "dark" ? "light" : "dark";
  lsSet(THEME_KEY, next);
  applyPrefs();
  return next;
}
/* زر واحد في الواجهة، وكل التحكمات جوه صفحة الإعدادات */
function homeToolsHtml() {
  return '<div class="home-tools">' +
    '<button type="button" class="tool-chip settings-chip" data-nav="settings">⚙️ الإعدادات</button></div>';
}
/* الإشعارات اختيارية تمامًا: الافتراضي للمستخدم الجديد شغالة،
   ويقدر يقفلها في أي وقت من الإعدادات واختياره يتحفظ.
   لو مقفولة: مفيش إشعارات بره ولا تنبيهات جوه ولا رسائل تفعيل،
   والجدولة بتتمسح من الأندرويد. */
var NOTIFY_ENABLED_KEY = "mithaqaf_notify_enabled_v1";
function notificationsEnabled() { return lsGet(NOTIFY_ENABLED_KEY) !== "0"; }
function setNotificationsEnabled(on) {
  lsSet(NOTIFY_ENABLED_KEY, on ? "1" : "0");
  syncNativeNotifications();
  return !!on;
}
function notifyToggleHtml() {
  var on = notificationsEnabled();
  return '<button type="button" class="notify-switch' + (on ? " on" : "") +
    '" data-notify-toggle role="switch" aria-checked="' + (on ? "true" : "false") +
    '" aria-label="تشغيل أو إيقاف التنبيهات"><span class="notify-switch-track">' +
    '<span class="notify-switch-knob"></span></span><span>' +
    (on ? "التنبيهات شغالة" : "التنبيهات مقفولة") + "</span></button>";
}
function notifySettingsHtml() {
  if (!notificationsEnabled())
    return '<p class="muted">مش هيجيلك أي إشعارات ولا تنبيهات جوه التطبيق. تقدر تشغّلها في أي وقت من هنا.</p>' +
      notifyToggleHtml();
  var bridge = androidNotify();
  if (bridge) {
    if (bridge.permissionState() === "granted")
      return '<p class="muted">التنبيهات مفعّلة، وهتوصلك إشعارات حتى والتطبيق مقفول.</p>' +
        '<button type="button" class="tool-chip notify-chip" data-notify-test>ابعت إشعار تجريبي 🔔</button>' + notifyToggleHtml();
    return '<p class="muted">فعّل التنبيهات عشان توصلك إشعارات حتى والتطبيق مقفول.</p>' +
      '<button type="button" class="tool-chip notify-chip" data-notify>🔔 فعّل التنبيهات</button>' + notifyToggleHtml();
  }
  if (typeof window !== "undefined" && "Notification" in window && window.Notification) {
    if (window.Notification.permission === "granted")
      return '<p class="muted">التنبيهات مفعّلة في المتصفح.</p>' +
        '<button type="button" class="tool-chip notify-chip" data-notify-test>ابعت إشعار تجريبي 🔔</button>' + notifyToggleHtml();
    return '<p class="muted">فعّل التنبيهات عشان توصلك تنبيهات المتصفح.</p>' +
      '<button type="button" class="tool-chip notify-chip" data-notify>🔔 فعّل التنبيهات</button>' + notifyToggleHtml();
  }
  return '<p class="muted">التنبيهات هتظهر جوه التطبيق لما تفتحه.</p>' + notifyToggleHtml();
}
function renderSettings() {
  var idx = fontLevelIndex(), dark = currentTheme() === "dark";
  $("view").innerHTML = backHomeBtn() + '<h2 class="page-title">⚙️ الإعدادات</h2>' +
    '<div class="card settings-row"><h3>★ المفضلة</h3>' +
    '<p class="muted">الموضوعات والمقالات والشائعات اللي حفظتها.</p>' +
    '<button type="button" class="tool-chip" data-nav="favorites">افتح المفضلة</button></div>' +
    '<div class="card settings-row"><h3>حجم الخط</h3>' +
    '<p class="muted">كبّر أو صغّر خط التطبيق زي ما يريح عينك.</p>' +
    '<span class="font-tools" role="group" aria-label="حجم الخط">' +
    '<button type="button" class="tool-chip" data-font="-1" aria-label="صغّر الخط"' +
    (idx === 0 ? " disabled" : "") + '>A−</button>' +
    '<button type="button" class="tool-chip" data-font="1" aria-label="كبّر الخط"' +
    (idx === FONT_LEVELS.length - 1 ? " disabled" : "") + '>A+</button></span></div>' +
    '<div class="card settings-row"><h3>' + (dark ? "☀️ الوضع النهاري" : "🌙 الوضع الليلي") + '</h3>' +
    '<p class="muted">' + (dark ? "ارجع للألوان الفاتحة." : "ألوان داكنة مريحة للعين بالليل.") + '</p>' +
    '<button type="button" class="tool-chip" data-theme-toggle aria-pressed="' + (dark ? "true" : "false") + '">' +
    (dark ? "☀️ نهاري" : "🌙 ليلي") + "</button></div>" +
    '<div class="card settings-row"><h3>🔔 التنبيهات</h3>' + notifySettingsHtml() + "</div>";
}
function renderFavorites() {
  var favs = readFavorites();
  var html = backHomeBtn() + '<h2 class="page-title">★ المفضلة</h2>';
  if (!favs.length) {
    html += '<div class="empty-note">لسه مفيش حاجة محفوظة. دوس على النجمة ☆ على أي موضوع أو مقال أو شائعة وهتلاقيها هنا.</div>';
  } else {
    html += favs.map(function (f) {
      var kindLabel = f.kind === "topic" ? "موضوع صحي" : f.kind === "article" ? "مقال" : "شائعة";
      return '<div class="card fav-card">' + favBtnHtml(f.kind, f.id, f.title, f.sub) +
        '<button type="button" class="fav-open" data-fav-open="' + esc(f.kind) +
        '" data-fav-open-id="' + esc(f.id) + '"><span class="badge">' + kindLabel + "</span>" +
        "<h3>" + esc(f.title) + "</h3>" +
        (f.sub ? '<p class="muted">' + esc(f.sub) + "</p>" : "") +
        '<span class="open-link">افتح ←</span></button></div>';
    }).join("");
  }
  $("view").innerHTML = html;
}

/* ================= خدمات إضافية: تطعيمات، رسالة يومية، حاسبات ================= */
var AR_MONTHS = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
var AR_WEEKDAYS = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
function parseISODate(s) {
  var m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  var d = new Date(+m[1], +m[2] - 1, +m[3]);
  return (d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3]) ? d : null;
}
function isoDate(d) {
  function p(n) { return (n < 10 ? "0" : "") + n; }
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}
function dateOnly(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function addDays(d, n) { var x = dateOnly(d); x.setDate(x.getDate() + n); return x; }
function addMonthsClamped(d, months) {
  var day = d.getDate();
  var x = new Date(d.getFullYear(), d.getMonth() + months, 1);
  var last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(day, last));
  return x;
}
function diffDays(a, b) { return Math.round((dateOnly(a) - dateOnly(b)) / 86400000); }
function formatArabicDate(d) {
  return AR_WEEKDAYS[d.getDay()] + " " + d.getDate() + " " + AR_MONTHS[d.getMonth()] + " " + d.getFullYear();
}
var VACCINE_SCHEDULE = [
  { months: 0, label: "عند الولادة", details: "التهاب الكبدي ب خلال أول 24 ساعة + الدرن (BCG) + جرعة صفرية شلل أطفال بالفم" },
  { months: 2, label: "شهرين", details: "الخماسي + شلل أطفال بالفم + شلل أطفال بالحقن (سولك)" },
  { months: 4, label: "4 شهور", details: "الخماسي + شلل أطفال بالفم + شلل أطفال بالحقن (سولك)" },
  { months: 6, label: "6 شهور", details: "الخماسي + شلل أطفال بالفم + شلل أطفال بالحقن (سولك)" },
  { months: 9, label: "9 شهور", details: "نقط شلل أطفال بالفم بس، من غير حقن" },
  { months: 12, label: "12 شهر (سنة)", details: "شلل أطفال بالفم + الحصبة والحصبة الألمانية والنكاف (MMR)" },
  { months: 18, label: "18 شهر (سنة ونص)", details: "جرعات منشطة: شلل أطفال + MMR + الثلاثي البكتيري (DPT)" }
];
function vaccinationSchedule(birthISO, todayInput) {
  var birth = parseISODate(birthISO);
  if (!birth) return null;
  var today = todayInput ? dateOnly(todayInput) : dateOnly(new Date());
  return VACCINE_SCHEDULE.map(function (v) {
    var date = addMonthsClamped(birth, v.months);
    var days = diffDays(date, today);
    return { months: v.months, label: v.label, details: v.details,
      date: date, dateISO: isoDate(date), daysFromToday: days,
      status: days < 0 ? "overdue" : (days <= 7 ? "soon" : "upcoming") };
  });
}
function nextVaccination(birthISO, todayInput) {
  var list = vaccinationSchedule(birthISO, todayInput);
  if (!list) return null;
  for (var i = 0; i < list.length; i++)
    if (list[i].daysFromToday >= 0) return list[i];
  return null;
}
function latestOverdueVaccination(birthISO, todayInput) {
  var list = vaccinationSchedule(birthISO, todayInput), found = null;
  if (!list) return null;
  list.forEach(function (v) { if (v.daysFromToday < 0) found = v; });
  return found;
}
var CHILDREN_KEY = "mithaqaf_children_v1";
function readChildren() {
  try {
    var arr = JSON.parse(localStorage.getItem(CHILDREN_KEY) || "[]");
    return Array.isArray(arr) ? arr.filter(function (c) { return c && parseISODate(c.birth); }) : [];
  } catch (e) { return []; }
}
function saveChildren(arr) {
  try { localStorage.setItem(CHILDREN_KEY, JSON.stringify(arr)); return true; }
  catch (e) { return false; }
}
function childAgeLabel(birthISO, todayInput) {
  var birth = parseISODate(birthISO), today = todayInput ? dateOnly(todayInput) : dateOnly(new Date());
  if (!birth || birth > today) return "";
  var months = (today.getFullYear() - birth.getFullYear()) * 12 + today.getMonth() - birth.getMonth();
  if (today.getDate() < birth.getDate()) months--;
  if (months < 1) {
    var days = diffDays(today, birth);
    return days === 0 ? "مولود النهاردة" : "عمره " + days + (days === 1 ? " يوم" : " أيام");
  }
  if (months < 12) if (months === 1) return "عمره شهر";
  return "عمره " + months + (months === 2 ? " شهرين" : " شهور");
  var years = Math.floor(months / 12), rest = months % 12;
  return "عمره " + years + (years === 1 ? " سنة" : years === 2 ? " سنتين" : " سنين") +
    (rest ? " و" + rest + (rest === 2 ? " شهرين" : " شهور") : "");
}
function vaccinationAlert(child, todayInput) {
  var next = nextVaccination(child.birth, todayInput);
  var overdue = latestOverdueVaccination(child.birth, todayInput);
  var name = child.name ? "«" + child.name + "»" : "طفلك";
  if (next && next.daysFromToday <= 7) {
    return { kind: "soon", text: "تطعيم " + name + " (" + next.label + ") " +
      (next.daysFromToday === 0 ? "معاده النهاردة" : next.daysFromToday === 1 ? "معاده بكرة" :
       "بعد " + next.daysFromToday + " أيام") + " — " + formatArabicDate(next.date) + "." };
  }
  if (overdue && overdue.daysFromToday >= -30) {
    return { kind: "overdue", text: "معاد تطعيم " + name + " (" + overdue.label + ") فات من " +
      Math.abs(overdue.daysFromToday) + (Math.abs(overdue.daysFromToday) === 1 ? " يوم" : " أيام") +
      " — لو لسه ما أخدهوش، روح الوحدة الصحية بالبطاقة الصحية." };
  }
  return null;
}
/* رسالة اليوم: لو الحملة عندها رسالة بتاريخ النهاردة بالظبط ناخدها،
   ولو لا (جمعة أو ربع من غير تواريخ يومية) نلف على الـ306 رسالة
   برقم اليوم، مع تجنب تكرار رسالة امبارح أو بكرة المؤرخة. */
function dailyCampaignMessage(dateInput) {
  if (!CAMP_MESSAGES.length) return null;
  var today = dateInput ? dateOnly(dateInput) : dateOnly(new Date());
  var todayISO = isoDate(today);
  var exact = null;
  CAMP_MESSAGES.forEach(function (m) { if (m.isoDate === todayISO) exact = m; });
  if (exact) return exact;
  var epochDay = Math.floor(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86400000);
  var idx = ((epochDay % CAMP_MESSAGES.length) + CAMP_MESSAGES.length) % CAMP_MESSAGES.length;
  var neighbours = [isoDate(addDays(today, -1)), isoDate(addDays(today, 1))];
  var guard = 0;
  while (guard++ < CAMP_MESSAGES.length &&
         neighbours.indexOf(CAMP_MESSAGES[idx].isoDate || "") !== -1)
    idx = (idx + 1) % CAMP_MESSAGES.length;
  return CAMP_MESSAGES[idx];
}
function dailyMessageHtml() {
  var m = dailyCampaignMessage(new Date());
  if (!m) return "";
  return '<section class="daily-card" aria-label="رسالة صحية اليوم">' +
    '<div class="daily-head"><span class="daily-badge">رسالة صحية اليوم</span>' +
    '<span class="daily-campaign">حملة 365 يوم سلامة</span></div>' +
    (m.axis ? '<div class="daily-axis">' + esc(m.axis) + "</div>" : "") +
    "<p>" + nl2br(m.message) + "</p>" +
    '<div class="daily-actions">' +
    '<button type="button" class="copy-btn daily-share">شارك الرسالة</button>' +
    '<button type="button" class="copy-btn daily-copy">انسخ الرسالة</button>' +
    "</div></section>";
}
function bindDailyMessage() {
  var m = dailyCampaignMessage(new Date());
  if (!m) return;
  var text = m.copyText || ("رسالة صحية اليوم — حملة 365 يوم سلامة\n\n" + m.message);
  var copyBtn = document.querySelector(".daily-copy");
  if (copyBtn) copyBtn.addEventListener("click", function () { copyText(text, copyBtn, "اتنسخت الرسالة"); });
  var shareBtn = document.querySelector(".daily-share");
  if (shareBtn) shareBtn.addEventListener("click", function () {
    if (navigator.share) {
      navigator.share({ title: "رسالة صحية اليوم — المثقف الصحي", text: text })
        .catch(function () {});
    } else copyText(text, shareBtn, "اتنسخت الرسالة، الصقها في أي مكان");
  });
}

/* ================= التنبيهات =================
   جوه التطبيق عند الفتح + إشعارات أندرويد محلية حقيقية في الـAPK
   (منبهات نظام تشتغل والتطبيق مقفول، من غير Google Play):
   تطعيم قبلها بـ48 ساعة + يوم صحي عالمي قبلها بيومين + كتلة جسم
   عالية/واطية كل أسبوع + أيام تبويض/خصوبة. نسخة الويب إذنها
   اختياري من زرار «فعّل التنبيهات». */
var LAST_BMI_KEY = "mithaqaf_last_bmi_v1";
var LAST_OVULATION_KEY = "mithaqaf_last_ovulation_v1";
var ALERT_SHOWN_KEY = "mithaqaf_alert_shown_v1";
function readJsonKey(key) {
  try { return JSON.parse(lsGet(key) || "null"); } catch (e) { return null; }
}
function readAlertShown() {
  var o = readJsonKey(ALERT_SHOWN_KEY);
  return (o && typeof o === "object") ? o : {};
}
function markAlertShown(key, value) {
  var o = readAlertShown(); o[key] = value;
  lsSet(ALERT_SHOWN_KEY, JSON.stringify(o));
}
/* تاريخ اليوم الصحي العالمي في سنة معينة من نص التاريخ العربي */
var AR_WEEKDAY_NUM = { "الأحد": 0, "أحد": 0, "الاثنين": 1, "اثنين": 1,
  "الثلاثاء": 2, "ثلاثاء": 2, "الأربعاء": 3, "أربعاء": 3,
  "الخميس": 4, "خميس": 4, "الجمعة": 5, "جمعة": 5, "السبت": 6, "سبت": 6 };
function nthWeekdayOfMonth(year, month, weekday, n) {
  var d = new Date(year, month, 1);
  var delta = (weekday - d.getDay() + 7) % 7;
  return new Date(year, month, 1 + delta + (n - 1) * 7);
}
function lastWeekdayOfMonth(year, month, weekday) {
  var d = new Date(year, month + 1, 0);
  var delta = (d.getDay() - weekday + 7) % 7;
  return new Date(year, month, d.getDate() - delta);
}
function worldDayDateInYear(w, year) {
  var text = String((w && w.date) || "").trim();
  var month = AR_MONTHS.indexOf(w && w.month);
  if (month < 0) {
    for (var i = 0; i < AR_MONTHS.length; i++)
      if (text.indexOf(AR_MONTHS[i]) !== -1) { month = i; break; }
  }
  if (month < 0) return null;
  var num = text.match(/^(\d{1,2})/);
  if (num) return new Date(year, month, +num[1]);
  var ord = { "أول": 1, "ثاني": 2, "ثالث": 3, "رابع": 4 };
  var parts = text.split(/\s+/);
  if (parts[0] === "آخر" && parts[1] === "يوم")
    return new Date(year, month + 1, 0);
  if (parts[0] === "آخر" && AR_WEEKDAY_NUM[parts[1]] !== undefined)
    return lastWeekdayOfMonth(year, month, AR_WEEKDAY_NUM[parts[1]]);
  if (ord[parts[0]] && AR_WEEKDAY_NUM[parts[1]] !== undefined)
    return nthWeekdayOfMonth(year, month, AR_WEEKDAY_NUM[parts[1]], ord[parts[0]]);
  if (text.indexOf("منتصف") !== -1 && AR_WEEKDAY_NUM[parts[0]] !== undefined) {
    var mid = new Date(year, month, 15), best = null;
    for (var d = 1; d <= 28; d++) {
      var cand = new Date(year, month, d);
      if (cand.getDay() === AR_WEEKDAY_NUM[parts[0]] &&
          (!best || Math.abs(cand - mid) < Math.abs(best - mid))) best = cand;
    }
    return best;
  }
  if (text.indexOf("الأسبوع الأخير") !== -1) {
    var last = new Date(year, month + 1, 0);
    return addDays(last, -6);
  }
  /* أسبوع/شهر/خلال الشهر: التنبيه قبل بداية الشهر */
  return new Date(year, month, 1);
}
function upcomingWorldDayAlerts(todayInput) {
  var today = todayInput ? dateOnly(todayInput) : dateOnly(new Date());
  var out = [];
  D.worldDays.forEach(function (w) {
    [today.getFullYear(), today.getFullYear() + 1].forEach(function (year) {
      var date = worldDayDateInYear(w, year);
      if (!date) return;
      var days = diffDays(date, today);
      if (days >= 0 && days <= 2)
        out.push({ name: w.name, date: date, days: days,
          text: w.name + " " + (days === 0 ? "النهاردة" : days === 1 ? "بكرة" : "بعد يومين") +
            " — " + formatArabicDate(date) + "." });
    });
  });
  return out;
}
function bmiAlert(saved, todayInput, lastShownISO) {
  if (!saved || !(saved.bmi > 0)) return null;
  if (saved.bmi >= 18.5 && saved.bmi < 25) return null;
  var today = todayInput ? dateOnly(todayInput) : dateOnly(new Date());
  var shown = parseISODate(lastShownISO);
  if (shown && diffDays(today, shown) < 7) return null;
  var high = saved.bmi >= 25;
  return { kind: "bmi", text: "آخر مؤشر كتلة جسم حسبته كان " + saved.bmi +
    " (" + (saved.label || (high ? "أعلى من الطبيعي" : "أقل من الطبيعي")) + "). " +
    (high ? "تقليل السكريات والمشروبات الغازية وزيادة المشي بيفرقوا كتير، ولو الرقم عالي أو بيزيد راجع دكتور."
          : "لو النزول مش مقصود أو مستمر، الأفضل تراجع دكتور.") };
}
function ovulationAlert(saved, todayInput) {
  if (!saved || !parseISODate(saved.lmp)) return null;
  var cycle = Number(saved.cycle) || 28;
  var today = todayInput ? dateOnly(todayInput) : dateOnly(new Date());
  var lmp = parseISODate(saved.lmp);
  /* نمشي بالدورات لقدام لحد ما نوصل للدورة الحالية */
  var guard = 0;
  while (guard++ < 60) {
    var win = ovulationWindow(isoDate(lmp), cycle);
    if (!win) return null;
    if (today <= win.fertileEnd) {
      if (today >= win.fertileStart)
        return { kind: "ovulation", ovulationISO: win.ovulationISO,
          text: "أيام التبويض والخصوبة ممتازة الفترة دي: يوم التبويض المتوقع " +
            formatArabicDate(win.ovulation) + "، وأيام الخصوبة الأعلى من " +
            formatArabicDate(win.fertileStart) + " لحد " + formatArabicDate(win.fertileEnd) + "." };
      return null;
    }
    lmp = addDays(lmp, cycle);
  }
  return null;
}
function collectHomeAlerts(todayInput) {
  var today = todayInput ? dateOnly(todayInput) : dateOnly(new Date());
  var alerts = [];
  readChildren().forEach(function (c) {
    var next = nextVaccination(c.birth, today);
    var name = c.name ? "«" + c.name + "»" : "طفلك";
    if (next && next.daysFromToday <= 2) {
      alerts.push({ kind: "vaccine", nav: "calculators",
        text: "تطعيم " + name + " (" + next.label + ") " +
          (next.daysFromToday === 0 ? "معاده النهاردة" :
           next.daysFromToday === 1 ? "معاده بكرة (بعد 24 ساعة)" : "بعد يومين (48 ساعة)") +
          " — " + formatArabicDate(next.date) + ". جهّز البطاقة الصحية." });
    } else {
      var overdue = latestOverdueVaccination(c.birth, today);
      if (overdue && overdue.daysFromToday >= -30)
        alerts.push({ kind: "vaccine-overdue", nav: "calculators",
          text: "معاد تطعيم " + name + " (" + overdue.label + ") فات من " +
            Math.abs(overdue.daysFromToday) + " يوم — لو لسه ما أخدهوش، روح الوحدة الصحية بالبطاقة الصحية." });
    }
  });
  upcomingWorldDayAlerts(today).forEach(function (w) {
    alerts.push({ kind: "world-day", nav: "topics", text: w.text });
  });
  var shown = readAlertShown();
  var bmi = bmiAlert(readJsonKey(LAST_BMI_KEY), today, shown.bmi);
  if (bmi) alerts.push({ kind: "bmi", nav: "calculators", text: bmi.text });
  var ov = ovulationAlert(readJsonKey(LAST_OVULATION_KEY), today);
  if (ov && shown.ovulation !== ov.ovulationISO)
    alerts.push({ kind: "ovulation", nav: "calculators", text: ov.text, ovulationISO: ov.ovulationISO });
  return alerts;
}
function maybeNotify(alerts) {
  if (!notificationsEnabled()) return;
  try {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (!window.Notification || window.Notification.permission !== "granted") return;
    var todayISO = isoDate(new Date());
    var shown = readAlertShown();
    alerts.forEach(function (a) {
      var key = "notif:" + a.kind + ":" + a.text;
      if (shown[key] === todayISO) return;
      new window.Notification("المثقف الصحي", { body: a.text });
      markAlertShown(key, todayISO);
    });
  } catch (e) {}
}
function homeAlertsHtml() {
  if (!notificationsEnabled()) return "";
  var alerts = collectHomeAlerts(new Date());
  if (!alerts.length) return "";
  var labels = { "vaccine": "تنبيه تطعيمات:", "vaccine-overdue": "تنبيه تطعيمات:",
    "world-day": "يوم صحي عالمي قرب:", "bmi": "تنبيه كتلة الجسم:", "ovulation": "تنبيه التبويض:" };
  var html = alerts.map(function (a) {
    return '<button type="button" class="vax-alert app-alert ' + a.kind + '" data-nav="' + a.nav + '">' +
      "<strong>" + (labels[a.kind] || "تنبيه:") + "</strong> " + esc(a.text) + "</button>";
  }).join("");
  /* تحذير كتلة الجسم كل أسبوع، وتنبيه التبويض مرة في الدورة */
  if (alerts.some(function (a) { return a.kind === "bmi"; }))
    markAlertShown("bmi", isoDate(new Date()));
  alerts.forEach(function (a) {
    if (a.kind === "ovulation" && a.ovulationISO) markAlertShown("ovulation", a.ovulationISO);
  });
  maybeNotify(alerts);
  return html;
}
function homeVaccinationAlertsHtml() { return homeAlertsHtml(); }
/* ---------- جدولة إشعارات الأندرويد المحلية (APK بس) ---------- */
var NOTIFY_ASKED_KEY = "mithaqaf_notify_asked_v1";
function androidNotify() {
  return (typeof window !== "undefined" && window.AndroidNotify &&
    window.AndroidNotify.schedule) ? window.AndroidNotify : null;
}
function notifyAt(date, hour) {
  var d = dateOnly(date); d.setHours(hour || 9, 0, 0, 0); return d.getTime();
}
function buildScheduledNotifications(nowInput) {
  var now = nowInput ? new Date(nowInput) : new Date();
  var today = dateOnly(now), out = [];
  function push(id, title, body, at) {
    if (at > now.getTime() - 60000) out.push({ id: id, title: title, body: body, at: at });
  }
  /* التطعيمات: تنبيه قبل كل جرعة جاية بـ48 ساعة الساعة 9 صباحًا،
     ولو الجرعة النهاردة/بكرة والتنبيه فات معاده يتبعت بعد دقيقة مرة واحدة */
  readChildren().forEach(function (c, ci) {
    var name = c.name ? "«" + c.name + "»" : "طفلك";
    (vaccinationSchedule(c.birth, today) || []).forEach(function (v) {
      if (v.daysFromToday < 0) return;
      var at = notifyAt(addDays(v.date, -2), 9);
      if (at <= now.getTime()) at = now.getTime() + 60000;
      push("vax-" + ci + "-" + v.months + "-" + v.dateISO, "تنبيه تطعيمات",
        "تطعيم " + name + " (" + v.label + ") " +
        (v.daysFromToday === 0 ? "معاده النهاردة" : v.daysFromToday === 1 ? "معاده بكرة" : "بعد يومين (48 ساعة)") +
        " — " + formatArabicDate(v.date) + ". جهّز البطاقة الصحية.", at);
    });
  });
  /* الأيام الصحية العالمية الـ86: تنبيه قبلها بيومين الساعة 9 صباحًا */
  D.worldDays.forEach(function (w, wi) {
    for (var y = today.getFullYear(); y <= today.getFullYear() + 1; y++) {
      var date = worldDayDateInYear(w, y);
      if (!date || diffDays(date, today) < 0) continue;
      var at = notifyAt(addDays(date, -2), 9);
      if (at <= now.getTime()) at = now.getTime() + 60000;
      push("world-" + wi + "-" + isoDate(date), "يوم صحي عالمي قرب",
        w.name + " بعد يومين — " + formatArabicDate(date) + ".", at);
      break;
    }
  });
  /* كتلة الجسم العالية/الواطية: تذكير أسبوعي (8 مرات لقدام، وبيتجدد مع كل فتحة) */
  var bmiSaved = readJsonKey(LAST_BMI_KEY);
  var bmi = bmiSaved ? bmiAlert(bmiSaved, today, null) : null;
  if (bmi) {
    var base = parseISODate(readAlertShown().bmi) || parseISODate(bmiSaved.date) || today;
    var first = addDays(base, 7);
    while (notifyAt(first, 9) <= now.getTime()) first = addDays(first, 7);
    for (var i = 0; i < 8; i++)
      push("bmi-" + isoDate(addDays(first, i * 7)), "تنبيه كتلة الجسم", bmi.text,
        notifyAt(addDays(first, i * 7), 9));
  }
  /* التبويض: تنبيه أول يوم خصوبة في الدورة الحالية واللي بعدها */
  var ovSaved = readJsonKey(LAST_OVULATION_KEY);
  if (ovSaved && parseISODate(ovSaved.lmp)) {
    var cycle = Number(ovSaved.cycle) || 28, lmp = parseISODate(ovSaved.lmp), guard = 0, made = 0;
    while (guard++ < 60 && made < 3) {
      var win = ovulationWindow(isoDate(lmp), cycle);
      if (!win) break;
      if (win.fertileEnd >= today) {
        var at2 = notifyAt(win.fertileStart, 9);
        if (at2 <= now.getTime()) at2 = now.getTime() + 60000;
        push("ov-" + win.ovulationISO, "تنبيه التبويض",
          "أيام التبويض والخصوبة ممتازة الفترة دي: يوم التبويض المتوقع " +
          formatArabicDate(win.ovulation) + "، وأيام الخصوبة الأعلى من " +
          formatArabicDate(win.fertileStart) + " لحد " + formatArabicDate(win.fertileEnd) + ".", at2);
        made++;
      }
      lmp = addDays(lmp, cycle);
    }
  }
  out.sort(function (a, b) { return a.at - b.at; });
  return out.slice(0, 140);
}
function syncNativeNotifications() {
  var bridge = androidNotify();
  if (!bridge) return 0;
  try {
    /* مقفولة من الإعدادات: جدول فاضي يمسح كل المنبهات المجدولة */
    var list = notificationsEnabled() ? buildScheduledNotifications(new Date()) : [];
    bridge.schedule(JSON.stringify(list));
    return list.length;
  } catch (e) { return 0; }
}
/* أول فتحة في الـAPK: رسالة عربي واضحة قبل طلب إذن النظام،
   والرفض ما يوقفش حاجة — التنبيهات بتفضل تظهر جوه التطبيق */
function maybeAskNotifyPermission() {
  var bridge = androidNotify();
  if (!bridge || typeof document === "undefined" || !document.body) return;
  /* الإشعارات اختيارية: الرسالة تظهر مرة واحدة بس أول مرة،
     و«مش عايز إشعارات» يقفلها نهائيًا (ويقدر يرجع يشغّلها
     من الإعدادات). لو مقفولة أصلًا ما تظهرش خالص. */
  if (!notificationsEnabled() || lsGet(NOTIFY_ASKED_KEY)) return;
  var permState = bridge.permissionState();
  if (document.getElementById("notify-modal")) return;
  var wrap = document.createElement("div");
  wrap.id = "notify-modal";
  wrap.innerHTML =
    '<div class="update-card" role="dialog" aria-modal="true" aria-label="تفعيل التنبيهات">' +
    '<div class="update-head"><span class="update-refresh" aria-hidden="true">🔔</span>' +
    "<h2>تنبيهات المثقف الصحي</h2></div>" +
    '<p class="update-lead">' + (permState === "granted"
      ? "التنبيهات مفعّلة على موبايلك أصلًا، وهنبعتلك إشعارات حتى والتطبيق مقفول:"
      : "هنبعتلك إشعارات على موبايلك حتى والتطبيق مقفول:") + '</p>' +
    '<div class="update-versions">' +
    '<div class="update-vrow"><span>💉 تطعيم طفلك</span><b>قبلها بـ48 ساعة</b></div>' +
    '<div class="update-vrow"><span>🌍 اليوم الصحي العالمي</span><b>قبلها بيومين</b></div>' +
    '<div class="update-vrow"><span>⚖️ كتلة الجسم والتبويض</span><b>تذكير دوري</b></div></div>' +
    '<p class="update-status">' + (permState === "granted"
      ? "موبايلك مش محتاج طلب إذن، دوس تحت وهنبعتلك إشعار تجريبي تتأكد بيه."
      : "لو وافقت، هيظهرلك طلب إذن الإشعارات من الموبايل. ولو مش عايز إشعارات خالص دوس «مش عايز إشعارات» ومش هنسألك تاني، وتقدر تغيّر رأيك في أي وقت من الإعدادات.") + '</p>' +
    '<button type="button" class="update-download" id="notify-yes">' +
    (permState === "granted" ? "ابعت إشعار تجريبي 🔔" : "فعّل التنبيهات 🔔") + '</button>' +
    '<div class="update-actions"><button type="button" id="notify-no">مش عايز إشعارات</button></div></div>';
  document.body.appendChild(wrap);
  function close() { lsSet(NOTIFY_ASKED_KEY, "1"); if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }
  document.getElementById("notify-no").addEventListener("click", function () {
    close();
    setNotificationsEnabled(false);
    toast("تمام، مش هيجيلك إشعارات. تقدر تشغّلها من الإعدادات في أي وقت");
    if (state.view === "home" || state.view === "settings") render();
  });
  document.getElementById("notify-yes").addEventListener("click", function () {
    close();
    try {
      if (permState === "granted" && bridge.sendTest) bridge.sendTest();
      else bridge.requestPermission();
    } catch (e) {}
  });
}
if (typeof window !== "undefined") {
  window.__nigmNotifyPermission = function (granted) {
    toast(granted ? "اتفعّلت التنبيهات 🔔" : "تمام، تقدر تقفل التنبيهات خالص من الإعدادات");
    syncNativeNotifications();
    if (state.view === "home" || state.view === "settings") render();
  };
}


function calculateBMI(weightKg, heightCm) {
  weightKg = Number(weightKg); heightCm = Number(heightCm);
  if (!(weightKg >= 20 && weightKg <= 400) || !(heightCm >= 80 && heightCm <= 250)) return null;
  var bmi = weightKg / Math.pow(heightCm / 100, 2);
  var label, advice;
  if (bmi < 18.5) { label = "نحافة"; advice = "وزنك أقل من الطبيعي، ولو النزول مش مقصود أو مستمر الأفضل تراجع دكتور."; }
  else if (bmi < 25) { label = "وزن طبيعي"; advice = "حافظ على أكلك المتوازن وحركتك اليومية."; }
  else if (bmi < 30) { label = "زيادة وزن"; advice = "تقليل السكريات والمشروبات الغازية وزيادة المشي بيفرقوا كتير."; }
  else if (bmi < 35) { label = "سمنة درجة أولى"; advice = "الأفضل خطة نزول وزن تدريجية مع دكتور أو أخصائي تغذية."; }
  else if (bmi < 40) { label = "سمنة درجة تانية"; advice = "راجع دكتور عشان خطة آمنة ومتابعة للضغط والسكر."; }
  else { label = "سمنة مفرطة"; advice = "راجع دكتور في أقرب وقت عشان تقييم وخطة علاج مناسبة."; }
  return { bmi: Math.round(bmi * 10) / 10, label: label, advice: advice };
}
function dueDateFromLMP(lmpISO, todayInput) {
  var lmp = parseISODate(lmpISO);
  if (!lmp) return null;
  var today = todayInput ? dateOnly(todayInput) : dateOnly(new Date());
  var due = addDays(lmp, 280);
  var elapsed = diffDays(today, lmp);
  return { due: due, dueISO: isoDate(due), daysLeft: diffDays(due, today),
    gestationalDays: elapsed,
    gestationalWeeks: elapsed >= 0 ? Math.floor(elapsed / 7) : null,
    gestationalExtraDays: elapsed >= 0 ? elapsed % 7 : null };
}
function ovulationWindow(lmpISO, cycleLength) {
  var lmp = parseISODate(lmpISO);
  cycleLength = Number(cycleLength);
  if (!lmp || !(cycleLength >= 21 && cycleLength <= 35)) return null;
  var ovulation = addDays(lmp, cycleLength - 14);
  return { ovulation: ovulation, ovulationISO: isoDate(ovulation),
    fertileStart: addDays(ovulation, -5), fertileEnd: addDays(ovulation, 1),
    nextPeriod: addDays(lmp, cycleLength) };
}
/* تذكير التطعيمات: أداة جوه قسم الحاسبات الصحية، مش كارت مستقل في الواجهة */
function vaccinesToolHtml() {
  var children = readChildren();
  var todayISO = isoDate(new Date());
  var html =
    '<form id="child-form" class="card tool-card"><h3>تذكير تطعيمات الأطفال</h3>' +
    '<p class="muted">دخّل تاريخ ميلاد طفلك وهنحسب لك مواعيد جرعات الجدول المصري الإجباري والجرعة الجاية. البيانات بتتحفظ على جهازك بس، من غير تسجيل.</p>' +
    '<label class="field-label" for="child-name">اسم الطفل (اختياري)</label>' +
    '<input id="child-name" type="text" maxlength="40" autocomplete="off" placeholder="مثال: يوسف">' +
    '<label class="field-label" for="child-birth">تاريخ الميلاد</label>' +
    '<input id="child-birth" type="date" required max="' + todayISO + '">' +
    '<button type="submit" class="copy-btn tool-submit">احفظ واحسب المواعيد</button>' +
    '<div id="child-form-note" class="tool-note" role="status"></div></form>';
  if (!children.length) {
    html += '<div class="empty-note">لسه مفيش طفل متسجل. أول ما تدخل تاريخ الميلاد هتظهر هنا المواعيد والتنبيهات.</div>';
  }
  children.forEach(function (child, idx) {
    var list = vaccinationSchedule(child.birth, new Date()) || [];
    var next = nextVaccination(child.birth, new Date());
    var alert = vaccinationAlert(child, new Date());
    html += '<section class="card child-card"><div class="child-head"><div>' +
      "<h3>" + esc(child.name || "طفلي") + "</h3>" +
      '<div class="muted">اتولد ' + esc(formatArabicDate(parseISODate(child.birth))) +
      " · " + esc(childAgeLabel(child.birth, new Date())) + "</div></div>" +
      '<button type="button" class="delete-child" data-delete-child="' + idx + '">احذف</button></div>';
    if (alert) html += '<div class="vax-alert in-card ' + alert.kind + '">' + esc(alert.text) + "</div>";
    if (next) {
      html += '<div class="next-vax"><strong>الجرعة الجاية: تطعيم ' + esc(next.label) + "</strong><br>" +
        esc(formatArabicDate(next.date)) +
        (next.daysFromToday === 0 ? " — النهاردة" : next.daysFromToday === 1 ? " — بكرة" :
         " — بعد " + next.daysFromToday + " يوم") +
        "<br><span class=\"muted\">" + esc(next.details) + "</span></div>";
    } else {
      html += '<div class="next-vax"><strong>جدول التطعيمات الإجبارية خلص</strong> عند 18 شهر. ' +
        "لو فاتت أي جرعة، روح الوحدة الصحية بالبطاقة الصحية وهيحددوا التعويض.</div>";
    }
    html += '<ol class="vax-list">' + list.map(function (v) {
      var status = v.status === "overdue" ? "فات معادها" :
        v.status === "soon" ? (v.daysFromToday === 0 ? "النهاردة" : "قربت") : "جاية";
      return '<li class="vax-item ' + v.status + '"><div><strong>' + esc(v.label) + "</strong> — " +
        esc(formatArabicDate(v.date)) + '<br><span class="muted">' + esc(v.details) + "</span></div>" +
        '<span class="badge">' + status + "</span></li>";
    }).join("") + "</ol></section>";
  });
  html += '<p class="tool-disclaimer">المواعيد دي حسب الجدول الإجباري العام، ولو جرعة فاتت أو الطفل تعبان يوم التطعيم اسأل الوحدة الصحية عن أنسب معاد للتعويض.</p>';
  return html;
}
function bindVaccinesTool() {
  var form = $("child-form");
  if (form) form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var name = $("child-name").value.trim();
    var birth = $("child-birth").value;
    var note = $("child-form-note");
    if (!parseISODate(birth) || parseISODate(birth) > dateOnly(new Date())) {
      note.textContent = "دخّل تاريخ ميلاد صحيح مش في المستقبل.";
      return;
    }
    var arr = readChildren();
    arr.push({ name: name, birth: birth });
    if (!saveChildren(arr)) { note.textContent = "مش قادر أحفظ على الجهاز دلوقتي."; return; }
    syncNativeNotifications();
    toast("اتحفظ، ودي مواعيد التطعيمات");
    renderCalculators(); animateView();
  });
  var deletes = document.querySelectorAll("[data-delete-child]");
  for (var i = 0; i < deletes.length; i++) {
    deletes[i].addEventListener("click", function () {
      var arr = readChildren();
      arr.splice(+this.getAttribute("data-delete-child"), 1);
      saveChildren(arr);
      syncNativeNotifications();
      renderCalculators(); animateView();
    });
  }
}
/* أي حالة قديمة لعرض التطعيمات تفتح الحاسبات اللي فيها الأداة */
function renderVaccines() { renderCalculators(); }
function renderCalculators() {
  var todayISO = isoDate(new Date());
  $("view").innerHTML = backHomeBtn() +
    '<h2 class="page-title">حسابات صحية</h2>' +
    '<p class="page-sub">تذكير بمواعيد تطعيمات الأطفال وحسابات سريعة وتقديرية تساعدك تتابع، ومش بديل عن الدكتور.</p>' +
    vaccinesToolHtml() +
    '<form id="bmi-form" class="card tool-card"><h3>كتلة الجسم</h3>' +
    '<label class="field-label" for="bmi-weight">الوزن بالكيلو</label>' +
    '<input id="bmi-weight" type="number" inputmode="decimal" min="20" max="400" step="0.1" required placeholder="مثال: 70">' +
    '<label class="field-label" for="bmi-height">الطول بالسنتيمتر</label>' +
    '<input id="bmi-height" type="number" inputmode="decimal" min="80" max="250" step="0.5" required placeholder="مثال: 170">' +
    '<button type="submit" class="copy-btn tool-submit">احسب كتلة الجسم</button>' +
    '<div id="bmi-result" class="tool-result" aria-live="polite"></div></form>' +
    '<form id="due-form" class="card tool-card"><h3>معاد الولادة المتوقع</h3>' +
    '<label class="field-label" for="due-lmp">أول يوم في آخر دورة شهرية</label>' +
    '<input id="due-lmp" type="date" required max="' + todayISO + '">' +
    '<button type="submit" class="copy-btn tool-submit">احسب معاد الولادة</button>' +
    '<div id="due-result" class="tool-result" aria-live="polite"></div></form>' +
    '<form id="ovulation-form" class="card tool-card"><h3>أيام التبويض والخصوبة</h3>' +
    '<label class="field-label" for="ovulation-lmp">أول يوم في آخر دورة شهرية</label>' +
    '<input id="ovulation-lmp" type="date" required max="' + todayISO + '">' +
    '<label class="field-label" for="ovulation-cycle">طول الدورة بالأيام</label>' +
    '<input id="ovulation-cycle" type="number" inputmode="numeric" min="21" max="35" step="1" value="28" required>' +
    '<button type="submit" class="copy-btn tool-submit">احسب أيام التبويض</button>' +
    '<div id="ovulation-result" class="tool-result" aria-live="polite"></div></form>' +
    '<p class="tool-disclaimer">النتائج تقديرية: كتلة الجسم مش بتميز العضلات من الدهون، ومعاد الولادة والتبويض بيختلفوا حسب انتظام الدورة وحالة كل واحدة. المتابعة مع الدكتور هي الأساس.</p>';
  var savedBmi = readJsonKey(LAST_BMI_KEY);
  if (savedBmi && savedBmi.weight) $("bmi-weight").value = savedBmi.weight;
  if (savedBmi && savedBmi.height) $("bmi-height").value = savedBmi.height;
  var savedOv = readJsonKey(LAST_OVULATION_KEY);
  if (savedOv && savedOv.lmp) $("ovulation-lmp").value = savedOv.lmp;
  if (savedOv && savedOv.cycle) $("ovulation-cycle").value = savedOv.cycle;
  $("bmi-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var r = calculateBMI($("bmi-weight").value, $("bmi-height").value);
    if (r) { lsSet(LAST_BMI_KEY, JSON.stringify({ bmi: r.bmi, label: r.label,
      weight: $("bmi-weight").value, height: $("bmi-height").value, date: isoDate(new Date()) }));
      syncNativeNotifications(); }
    $("bmi-result").innerHTML = r
      ? "<strong>كتلة جسمك " + r.bmi + " — " + esc(r.label) + "</strong><br>" + esc(r.advice)
      : "دخّل وزن وطول صحيحين.";
  });
  $("due-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var r = dueDateFromLMP($("due-lmp").value, new Date());
    if (!r || r.gestationalDays < 0) { $("due-result").textContent = "دخّل تاريخ صحيح."; return; }
    $("due-result").innerHTML = "<strong>معاد الولادة المتوقع: " + esc(formatArabicDate(r.due)) + "</strong><br>" +
      "عمر الحمل النهاردة حوالي " + r.gestationalWeeks + " أسبوع" +
      (r.gestationalExtraDays ? " و" + r.gestationalExtraDays + " أيام" : "") +
      (r.daysLeft >= 0 ? "، وفاضل حوالي " + r.daysLeft + " يوم على المعاد المتوقع." :
       "، والمعاد المتوقع عدى من " + Math.abs(r.daysLeft) + " يوم — تابعي مع الدكتور.");
  });
  $("ovulation-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var r = ovulationWindow($("ovulation-lmp").value, $("ovulation-cycle").value);
    if (r) { lsSet(LAST_OVULATION_KEY, JSON.stringify({ lmp: $("ovulation-lmp").value,
      cycle: Number($("ovulation-cycle").value), date: isoDate(new Date()) }));
      syncNativeNotifications(); }
    $("ovulation-result").innerHTML = r
      ? "<strong>يوم التبويض المتوقع: " + esc(formatArabicDate(r.ovulation)) + "</strong><br>" +
        "أيام الخصوبة الأعلى من " + esc(formatArabicDate(r.fertileStart)) +
        " لحد " + esc(formatArabicDate(r.fertileEnd)) +
        ".<br>الدورة الجاية المتوقعة: " + esc(formatArabicDate(r.nextPeriod)) + "."
      : "دخّل تاريخ صحيح وطول دورة بين 21 و35 يوم.";
  });
  bindVaccinesTool();
}

function renderHome() {
  var h = UI.hero;
  $("view").innerHTML =
    '<div class="brand"><img src="assets/nigm-logo.jpg" alt="لوجو المثقف الصحي">' +
    '<div class="brand-name">المثقف الصحي</div></div>' +
    homeAlertsHtml() +
    '<div class="tiles" role="group" aria-label="' + esc(h.tilesGroupLabel) + '">' +
    '<button type="button" class="tile topics" data-nav="topics"><span class="tile-num">١</span>' +
    "<h3>" + esc(h.topicsTile.title) + "</h3><p>" + esc(h.topicsTile.description) + "</p>" +
    '<span class="tile-open">افتح الموضوعات الصحية ←</span></button>' +
    '<button type="button" class="tile rumors" data-nav="rumors"><span class="tile-num">٢</span>' +
    "<h3>" + esc(h.rumorsTile.title) + "</h3><p>" + esc(h.rumorsTile.description) + "</p>" +
    '<span class="tile-open">افتح الرد على الشائعات ←</span></button>' +
    '<button type="button" class="tile news" data-nav="news"><span class="tile-num">٣</span>' +
    "<h3>أخبار ومقالات صحية</h3><p>أخبار الصحة في مصر من مصادر رسمية، ومقالات توعية تقراها هنا</p>" +
    '<span class="tile-open">افتح الأخبار والمقالات ←</span></button>' +
    '<button type="button" class="tile calculators" data-nav="calculators"><span class="tile-num">٤</span>' +
    "<h3>حسابات صحية</h3><p>تذكير تطعيمات الأطفال، كتلة الجسم، معاد الولادة المتوقع، وأيام التبويض</p>" +
    '<span class="tile-open">افتح الحسابات ←</span></button></div>' +
    '<div class="hotlines" role="group" aria-label="' + esc(h.hotlinesGroupLabel) + '">' +
    h.hotlines.map(function (x) {
      return '<a class="hotline" href="' + esc(x.href) + '" aria-label="' + esc(x.ariaLabel) + '">' +
        '<span class="phone-ico">' + PHONE_SVG + '</span><span><span class="hot-num" data-count="' + esc(x.number) + '">' + esc(x.number) +
        '</span><br><span class="hot-label">' + esc(x.label) + "</span></span></a>";
    }).join("") + "</div>" +
    '<div class="sources-line"><div class="sources-label">' + esc(h.sourcesLabel) + '</div><div class="sources-row">' +
    '<span class="source-item"><img src="assets/ministry-logo.jpg" alt="شعار وزارة الصحة والسكان المصرية">وزارة الصحة والسكان المصرية</span>' +
    '<span class="source-item"><img src="assets/who-logo.svg" alt="شعار منظمة الصحة العالمية">منظمة الصحة العالمية</span>' +
    "</div>" +
    '<div class="contact-line">للشكاوى والاقتراحات: ' +
    '<a class="contact-mail" href="mailto:mrnageb1999@gmail.com?subject=%D8%B4%D9%83%D9%88%D9%89%20%D8%A3%D9%88%20%D8%A7%D9%82%D8%AA%D8%B1%D8%A7%D8%AD%20%E2%80%94%20%D8%A7%D9%84%D9%85%D8%AB%D9%82%D9%81%20%D8%A7%D9%84%D8%B5%D8%AD%D9%8A" aria-label="ابعت بريد إلكتروني للشكاوى والاقتراحات">mrnageb1999@gmail.com</a></div></div>' +
    homeToolsHtml();
}
/* ---------- الموضوعات ---------- */
function sectionCards(s) { return D.topics.filter(function (t) { return t.cat === s.title; }); }
function topicCardBtn(t, idx) {
  return '<div class="card topic-card-wrap">' +
    favBtnHtml("topic", t.title, t.title, t.short) +
    '<button type="button" class="topic-card-btn" data-topic="' + idx + '">' +
    "<h3>" + esc(t.title) + "</h3><p class=\"muted\">" + esc(t.short) + "</p>" +
    '<span class="open-link">اقرأ الموضوع والمصدر ←</span></button></div>';
}

/* ---------- أيقونة بحث القسم (كتابة وصوت) ---------- */
var SEARCH_ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 3a7.5 7.5 0 1 0 4.6 13.5l4.7 4.7 1.7-1.7-4.7-4.7A7.5 7.5 0 0 0 10.5 3Zm0 2a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11Z"/></svg>';
var MIC_ICON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"/></svg>';
function sectionSearchHead(titleHtml, key, open) {
  return '<div class="section-head-row">' + titleHtml +
    '<button type="button" class="search-toggle-btn" data-search-toggle="' + key + '" aria-label="ابحث في القسم" aria-expanded="' + (open ? "true" : "false") + '">' +
    SEARCH_ICON_SVG + '<span>بحث</span></button></div>';
}
function sectionSearchBox(key, inputHtml, open) {
  return '<div class="search-box section-search-box" id="' + key + '-search-wrap"' + (open ? "" : " hidden") + '>' + inputHtml +
    '<button type="button" class="search-mic-btn" data-search-mic="' + key + '" aria-label="ابحث بصوتك">' + MIC_ICON_SVG + '</button>' +
    '<p class="search-voice-status" id="' + key + '-search-status" role="status"></p></div>';
}
var sectionVoiceRecognition = null;
function bindSectionSearch(key, st, inputId, rerender) {
  var toggle = document.querySelector('[data-search-toggle="' + key + '"]');
  var wrap = $(key + "-search-wrap");
  var input = $(inputId);
  if (toggle && wrap && input) toggle.addEventListener("click", function () {
    st.searchOpen = true;
    wrap.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    input.focus();
    try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
    wrap.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
  var mic = document.querySelector('[data-search-mic="' + key + '"]');
  if (!mic || !input) return;
  mic.addEventListener("click", function () {
    var status = $(key + "-search-status");
    function say(msg, listening) {
      if (status) { status.textContent = msg; status.classList.toggle("listening", !!listening); }
    }
    if (sectionVoiceRecognition) { try { sectionVoiceRecognition.stop(); } catch (e) {} return; }
    var Ctor = (typeof recognitionConstructor === "function") ? recognitionConstructor() : null;
    if (!Ctor) {
      var m = "البحث بالصوت مش متاح هنا. افتح نسخة الويب في كروم على الموبايل، أو اكتب كلمة البحث.";
      say(m, false); if (typeof toast === "function") toast(m); return;
    }
    var rec = new Ctor();
    sectionVoiceRecognition = rec;
    rec.lang = "ar-EG"; rec.continuous = false; rec.interimResults = true; rec.maxAlternatives = 1;
    var finalText = "", interimText = "", hadError = false;
    rec.onstart = function () { mic.classList.add("listening"); say("بسمعك… قول كلمة البحث بالعامية.", true); };
    rec.onresult = function (event) {
      var interim = "";
      for (var i = event.resultIndex; i < event.results.length; i++) {
        var t = event.results[i][0] && event.results[i][0].transcript || "";
        if (event.results[i].isFinal) finalText += t; else interim += t;
      }
      interimText = interim;
      var shown = (finalText + interim).trim();
      if (shown) { input.value = shown; say("سمعتك: «" + shown + "»", true); }
    };
    rec.onerror = function (event) {
      hadError = true;
      var msg = (typeof recognitionErrorMessage === "function")
        ? recognitionErrorMessage(event && event.error).replace(/سؤالك/g, "كلمة البحث").replace(/ونجم هيرد/g, "")
        : "حصلت مشكلة في الريكورد. جرّب تاني أو اكتب كلمة البحث.";
      say(msg, false); if (typeof toast === "function") toast(msg);
    };
    rec.onend = function () {
      sectionVoiceRecognition = null;
      mic.classList.remove("listening");
      if (hadError) return;
      var transcript = (finalText || interimText || input.value || "").trim();
      if (transcript) {
        st.query = transcript; st.searchOpen = true;
        rerender();
        var ni = $(inputId); if (ni) ni.focus();
      } else say("ما سمعتش كلمة واضحة. دوس الميكروفون واتكلم تاني، أو اكتب كلمة البحث.", false);
    };
    try { rec.start(); } catch (e) {
      sectionVoiceRecognition = null; mic.classList.remove("listening");
      say("حصلت مشكلة في الريكورد. جرّب تاني أو اكتب كلمة البحث.", false);
    }
  });
}
function renderTopics() {
  var tp = UI.topicsPanel, st = state.topics, html = backHomeBtn();
  if (st.level === "card" && st.card) {
    var t = st.card;
    var d = tp.topicDetail;
    var signsLabel = t.cat === "إزاي تعمل ندوة؟" ? (d.signsLabelSeminar || "نقاط أساسية")
      : t.cat === "مبادرات رئاسية وحملات توعوية" ? d.signsLabelInitiatives
      : (/تطعيمات الأطفال|البطاقة الصحية/.test(t.sub + " " + t.title) ? d.signsLabelChildVaccines : d.signsLabelDefault);
    var preventLabel = t.cat === "إزاي تعمل ندوة؟" ? (d.preventLabelSeminar || "اعمل إيه عمليًا؟")
      : t.cat === "مبادرات رئاسية وحملات توعوية" ? d.preventLabelInitiatives : d.preventLabelDefault;
    var careLabel = t.cat === "إزاي تعمل ندوة؟" ? (d.careLabelSeminar || "خلي بالك")
      : t.cat === "مبادرات رئاسية وحملات توعوية" ? d.careLabelInitiatives : d.careLabelDefault;
    html += '<br><button type="button" class="back-level" data-topics-back>→ رجوع</button>' +
      '<article class="card detail-card">' + favBtnHtml("topic", t.title, t.title, t.short) +
      '<span class="badge">' + esc(MAIN_SHORT[t.cat] || t.cat) + " ← " + esc(t.sub) + "</span>" +
      '<h2 class="page-title">' + esc(t.title) + '</h2><p class="muted">' + esc(t.short) + "</p>" +
      (topicAudioId(t)
        ? '<div class="msg-actions article-actions">' +
          '<button type="button" class="action-btn speak-btn" data-topic-speak data-speak-label="اسمع الموضوع" aria-pressed="false" aria-label="اسمع الموضوع بالصوت">' +
          ACTION_ICONS.speak + "<span>اسمع الموضوع</span></button>" +
          '<button type="button" class="action-btn speed-btn" data-topic-speed aria-label="سرعة تشغيل الموضوع ' +
          speechRateLabel() + '، دوس لتغييرها" title="سرعة الموضوع: ' + speechRateLabel() + '">' +
          ACTION_ICONS.speed + "<span>" + speechRateLabel() + "</span></button></div>"
        : "") +
      '<div class="detail-block"><p>' + esc(t.what) + "</p></div>" +
      (t.signs ? '<div class="detail-block"><div class="detail-label">' + esc(signsLabel) + "</div><p>" + esc(t.signs) + "</p></div>" : "") +
      (t.prevent ? '<div class="detail-block"><div class="detail-label">' + esc(preventLabel) + "</div><p>" + esc(t.prevent) + "</p></div>" : "") +
      (t.care ? '<div class="detail-block"><div class="detail-label">' + esc(careLabel) + "</div><p>" + esc(t.care) + "</p></div>" : "") +
      sourceDetails(t.sourceName, t.sourceUrl) +
      '<button type="button" class="copy-btn" data-copy-topic="' + D.topics.indexOf(t) + '">' + esc(d.copyButton) + "</button></article>";
  } else if (st.level === "world") {
    html += '<br><button type="button" class="back-level" data-topics-back>' + esc(tp.backToMain) + "</button>" +
      '<h2 class="page-title">' + esc(tp.worldTitle) + '</h2><p class="page-sub">' + esc(tp.worldNote) + "</p>" +
      '<span class="badge">' + D.worldDays.length + ' يوم وأسبوع</span>' +
      '<div class="chips" role="group" aria-label="' + esc(tp.worldFilterGroupLabel) + '">' +
      D.worldDayMonths.map(function (mn) {
        return '<button type="button" class="chip' + (st.month === mn ? " active" : "") + '" data-month="' + esc(mn) + '">' + esc(mn) + "</button>";
      }).join("") + "</div>" +
      D.worldDays.filter(function (w) { return st.month === "الكل" || w.month === st.month; })
        .map(function (w) {
          return '<article class="card world-card"><h3>' + esc(w.name) + '</h3>' +
            '<p class="world-date">' + esc(w.date) + " · شهر " + esc(w.month) + "</p><p>" + esc(w.detail || w.about) + "</p>" +
            sourceDetails(w.sourceName, w.sourceUrl) +
            '<button type="button" class="chip" data-ask-nigm="' + esc(tp.worldAskTemplate.replace("{name}", w.name)) + '">' + esc(tp.worldCardOpen) + "</button></article>";
        }).join("");
  } else if (st.level === "campaign") {
    html += renderCampaign(tp);
  } else if (st.level === "section" && st.section) {
    var s = st.section;
    html += '<br><button type="button" class="back-level" data-topics-back>' + esc(tp.backToMain) + "</button>" +
      '<h2 class="page-title">' + esc(s.number) + " · " + esc(s.shortTitle) + "</h2>";
    if (s.kind === "emerging") {
      var emergingCards = sectionCards(s);
      html += '<p class="page-sub">' + esc(tp.emergingNote) + "</p>" +
        (emergingCards.length
          ? emergingCards.map(function (t) { return topicCardBtn(t, D.topics.indexOf(t)); }).join("")
          : '<div class="empty-note">' + esc(tp.emergingEmpty) + "</div>");
    } else {
      var cards = sectionCards(s);
      html += '<p class="page-sub">' + esc(tp.mainStructureNoteTemplate
        .replace("{subCount}", s.subtopics.length).replace("{cardCount}", cards.length)) + "</p>";
      if (s.title === "مبادرات رئاسية وحملات توعوية")
        html += '<article class="card"><span class="badge">مكتملة: <span class="count-num" data-count="306">306</span> من <span class="count-num" data-count="306">306</span> رسالة</span>' +
          "<h3>حملة 365 يوم سلامة</h3><p class=\"muted\">رسائل سلامة المريض اليومية، يومية ما عدا الجمعة (51 أسبوع × 6)، متقسمة مجموعات أسبوعية وكل رسالة ليها زر نسخ.</p>" +
          '<button type="button" class="copy-btn" data-open-campaign>' + esc(tp.campaignCardOpen) + "</button></article>";
      s.subtopics.forEach(function (sub) {
        var subCards = cards.filter(function (t) { return t.sub === sub; });
        var open = !!st.openSubs[sub];
        html += '<div class="subtopic"><button type="button" data-sub="' + esc(sub) + '" aria-expanded="' + open + '">' +
          "<span>" + esc(sub) + '</span><span class="badge">' + subCards.length + " بطاقة " + (open ? "↑" : "↓") + "</span></button>";
        if (open)
          html += '<div class="sub-cards">' + subCards.map(function (t) { return topicCardBtn(t, D.topics.indexOf(t)); }).join("") + "</div>";
        html += "</div>";
      });
    }
  } else {
    var topicsSearchOpen = !!(st.searchOpen || st.query.trim());
    html += sectionSearchHead('<h2 class="page-title">' + esc(tp.heading) + "</h2>", "topics", topicsSearchOpen) +
      sectionSearchBox("topics", '<input id="topics-search" type="search" aria-label="' + esc(tp.searchAriaLabel) +
      '" placeholder="' + esc(tp.searchPlaceholder) + '" value="' + esc(st.query) + '">', topicsSearchOpen);
    if (!st.query.trim()) html += dailyMessageHtml();
    if (st.query.trim()) {
      var res = ranked(D.topics, topicScoreDetail, st.query, 3);
      /* بحث نصي بسيط كمان عشان الكلمات الجزئية */
      var nq = normalize(st.query);
      D.topics.forEach(function (t) {
        if (res.some(function (r) { return r.item === t; })) return;
        if (normalize(t.title + " " + t.sub + " " + t.short).indexOf(nq) !== -1)
          res.push({ item: t, score: 3, matched: 1 });
      });
      html += '<h3 class="page-title" style="font-size:22px">' + esc(tp.searchResultsTitleTemplate.replace("{query}", st.query)) + "</h3>" +
        (res.length
          ? '<p class="count-line">' + esc(tp.searchResultsCountTemplate.replace("{count}", res.length)) + "</p>" +
            res.map(function (r) { return topicCardBtn(r.item, D.topics.indexOf(r.item)); }).join("")
          : '<div class="empty-note">' + esc(tp.searchNoResults) + "</div>");
    } else {
      html += '<div role="group" aria-label="' + esc(tp.mainTilesGroupLabel) + '">' +
        D.sections.map(function (s, i) {
          var meta, openLabel;
          if (s.kind === "world-days") {
            meta = tp.worldTile.metaTemplate.replace("{count}", D.worldDays.length);
            openLabel = tp.worldCardOpen.replace("اسأل نجم عن اليوم ده", "افتح الأيام العالمية");
          } else if (s.kind === "emerging") {
            var emergingCount = sectionCards(s).length;
            meta = emergingCount ? tp.emergingTile.metaTemplate.replace("{count}", emergingCount) : tp.emergingTile.metaEmpty;
            openLabel = tp.emergingTile.open;
          } else {
            meta = tp.mainTileMetaTemplate.replace("{subCount}", s.subtopics.length)
              .replace("{cardCount}", sectionCards(s).length);
            openLabel = tp.mainTileOpen;
          }
          return '<button type="button" class="card section-tile" data-section="' + i + '">' +
            '<span class="sec-head"><span class="sec-num">' + esc(s.number) + "</span><span>" +
            "<h3>" + esc(s.shortTitle) + '</h3><span class="muted">' + esc(meta) + "</span><br>" +
            '<span class="open-link">' + esc(openLabel) + "</span></span></span></button>";
        }).join("") + "</div>";
    }
  }
  $("view").innerHTML = html;
  var topicSpeakBtn = document.querySelector("[data-topic-speak]");
  if (topicSpeakBtn && st.card)
    topicSpeakBtn.addEventListener("click", function () { playTopicAudio(st.card, topicSpeakBtn); });
  var topicSpeedBtn = document.querySelector("[data-topic-speed]");
  if (topicSpeedBtn) topicSpeedBtn.addEventListener("click", cycleSpeechRate);
  var si = $("topics-search");
  if (si) si.addEventListener("input", function () {
    state.topics.query = si.value;
    var pos = si.selectionStart;
    renderTopics();
    var ni = $("topics-search");
    if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (e) {} }
  });
  bindSectionSearch("topics", state.topics, "topics-search", renderTopics);
  bindDailyMessage();
}
function renderCampaign(tp) {
  var c = tp.campaign, st = state.topics;
  var q = st.campQuery.trim();
  var groups = CAMP.groups;
  var matchCount = CAMP_MESSAGES.length;
  if (q) {
    var nq = normalize(q);
    groups = CAMP.groups.map(function (g) {
      var msgs = g.messages.filter(function (m) {
        return normalize([m.message, m.axis, m.quarter, m.month, m.week, m.day, m.dateLabel, m.whenLabel].join(" ")).indexOf(nq) !== -1 ||
          tokensOf(q).every(function (tok) {
            return matchLevel(tok, tokensOf(m.message + " " + m.axis + " " + m.quarter + " " + m.month)) >= 2;
          });
      });
      return { g: g, msgs: msgs };
    }).filter(function (x) { return x.msgs.length; });
    matchCount = groups.reduce(function (a, x) { return a + x.msgs.length; }, 0);
  }
  var html = '<br><button type="button" class="back-level" data-topics-back>' + esc(c.backToInitiatives) + "</button>" +
    '<h2 class="page-title">' + esc(c.title) + '</h2><p class="page-sub">' + esc(c.note) + "</p>" +
    '<div class="progress-note"><span class="badge">مكتملة: <span class="count-num" data-count="306">306</span> من <span class="count-num" data-count="306">306</span> رسالة</span><p>' +
    esc(c.progressTemplate.replace(/\{count\}/g, "306")) + "</p></div>" +
    '<div class="search-box"><input id="camp-search" type="search" aria-label="' + esc(c.searchAriaLabel) +
    '" placeholder="' + esc(c.searchPlaceholder) + '" value="' + esc(st.campQuery) + '"></div>' +
    '<p class="count-line">' + (q
      ? (matchCount ? esc(c.countSearchTemplate.replace("{count}", matchCount).replace("{groupCount}", groups.length))
                    : esc(c.countNoResultsTemplate.replace("{count}", "306")))
      : esc(c.countAllTemplate.replace(/\{count\}/g, "306").replace("{groupCount}", CAMP.groups.length))) + "</p>";
  var list = q ? groups : CAMP.groups.map(function (g) { return { g: g, msgs: g.messages }; });
  html += list.map(function (x, gi) {
    var g = x.g, key = g.quarter + "|" + g.month + "|" + g.week + "|" + g.axis;
    var open = q ? true : !!st.openWeeks[key];
    return '<div class="week-group"><button type="button" data-week="' + esc(key) + '" aria-expanded="' + open + '">' +
      '<span><span class="wg-title">' + esc(g.title) + '</span><br><span class="wg-meta">' +
      esc(g.whenLabel) + " · الأسبوع " + esc(g.week) + (g.rangeLabel ? " · " + esc(g.rangeLabel) : "") +
      '</span></span><span class="badge">' + x.msgs.length + " رسالة " + (open ? "↑" : "↓") + "</span></button>" +
      (open ? '<div class="wg-body">' + x.msgs.map(function (m) {
        return '<article class="msg-card"><div class="msg-meta">اليوم ' + esc(m.day) + " — " + esc(m.dateLabel || "") +
          "</div><p>" + esc(m.message) + '</p><button type="button" class="copy-btn" data-copy-camp="' +
          CAMP_MESSAGES.indexOf(m) + '">' + esc(c.copyButton) + "</button></article>";
      }).join("") + "</div>" : "") + "</div>";
  }).join("");
  if (q && !matchCount) html += '<div class="empty-note">' + esc(c.emptySearchTemplate.replace(/\{count\}/g, "306")) + "</div>";
  return html;
}
/* ---------- الشائعات ---------- */
function renderRumors() {
  var rp = UI.rumorsPanel, st = state.rumors;
  var cats = ["الكل"];
  D.rumors.forEach(function (r) { if (cats.indexOf(r.cat) === -1) cats.push(r.cat); });
  var list = D.rumors.filter(function (r) { return st.cat === "الكل" || r.cat === st.cat; });
  if (st.query.trim()) {
    var scored = ranked(list, rumorScoreDetail, st.query, 3);
    var nq = normalize(st.query);
    list.forEach(function (r) {
      if (scored.some(function (x) { return x.item === r; })) return;
      if (normalize(r.rumor + " " + r.cat + " " + r.short).indexOf(nq) !== -1)
        scored.push({ item: r, score: 3, matched: 1 });
    });
    list = scored.map(function (x) { return x.item; });
  }
  var rumorsSearchOpen = !!(st.searchOpen || st.query.trim());
  var html = backHomeBtn() +
    sectionSearchHead('<h2 class="page-title">الرد على الشائعات</h2>', "rumors", rumorsSearchOpen) +
    '<p class="page-sub">الشائعة اللي وصلتك، هنرد عليها: صح ولا غلط، وليه، ونعمل إيه. ' + esc(rp.listDescription) + "</p>" +
    sectionSearchBox("rumors", '<input id="rumors-search" type="search" aria-label="' + esc(rp.searchAriaLabel) +
    '" placeholder="' + esc(rp.searchPlaceholder) + '" value="' + esc(st.query) + '">', rumorsSearchOpen) +
    '<div class="chips" role="group" aria-label="' + esc(rp.filtersGroupLabel) + '">' +
    cats.map(function (cat) {
      return '<button type="button" class="chip' + (st.cat === cat ? " active" : "") + '" data-cat="' + esc(cat) + '">' + esc(cat) + "</button>";
    }).join("") + "</div>" +
    '<p class="count-line">' + list.length + " شائعة وردّها</p>";
  if (!list.length) html += '<div class="empty-note">' + esc(rp.emptySearch) + "</div>";
  html += list.map(function (r) {
    var v = D.verdicts[r.verdict] || {};
    var open = st.openId === r.id;
    return '<article class="card rumor-card">' + favBtnHtml("rumor", r.id, r.rumor, r.short) +
      '<span class="badge">' + esc(r.cat) + '</span> ' +
      '<span class="verdict ' + esc(r.verdict) + '">' + (v.icon || "") + esc(r.verdictLabel) + "</span>" +
      '<p class="rumor-text">«' + esc(r.rumor) + "»</p><p class=\"muted\">" + esc(r.short) + "</p>" +
      (open
        ? '<div class="detail-block"><div class="detail-label">' + esc(rp.truthLabel) + "</div><p>" + esc(r.truth) + "</p></div>" +
          '<div class="detail-block"><div class="detail-label">' + esc(rp.doLabel) + "</div><p>" + esc(r.action) + "</p></div>" +
          sourceDetails(r.sourceName, r.sourceUrl) +
          '<button type="button" class="copy-btn" data-copy-rumor="' + esc(r.id) + '">' + esc(rp.copyButton) + "</button> " +
          '<button type="button" class="chip" data-rumor-toggle="' + esc(r.id) + '">اقفل ↑</button>'
        : '<button type="button" class="chip" data-rumor-toggle="' + esc(r.id) + '">' + esc(rp.cardOpen) + "</button>") +
      "</article>";
  }).join("");
  html += '<h3 class="page-title" style="font-size:23px;margin-top:26px">' + esc(rp.howHeading) + '</h3><div class="how-steps">' +
    rp.howSteps.map(function (s) {
      return '<div class="how-step"><span class="step-num">' + esc(s.number) + "</span><div><b>" +
        esc(s.title) + "</b><br>" + esc(s.text) + "</div></div>";
    }).join("") + "</div>";
  $("view").innerHTML = html;
  var si = $("rumors-search");
  if (si) si.addEventListener("input", function () {
    state.rumors.query = si.value;
    var pos = si.selectionStart;
    renderRumors();
    var ni = $("rumors-search");
    if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (e) {} }
  });
  bindSectionSearch("rumors", state.rumors, "rumors-search", renderRumors);
}

/* ---------- الأخبار والمقالات ---------- */
/* روابط رسمية ثابتة تظهر دايمًا (حتى أوفلاين)، وبتفتح في المتصفح.
   اتأكد من شغلها 2027-01-01. مفيش أخبار أو تواريخ مخترعة هنا:
   العناوين دي أسماء الصفحات الرسمية نفسها. */
var NEWS_LINKS = [
  { title: "أخبار وزارة الصحة والسكان المصرية",
    desc: "المركز الإعلامي وأهم الأخبار والبيانات الرسمية للوزارة",
    source: "وزارة الصحة والسكان المصرية", url: "https://www.mohp.gov.eg/" },
  { title: "أخبار مبادرات 100 مليون صحة",
    desc: "الموقع الرسمي للمبادرات الرئاسية: أخبارها وخدماتها ومواعيدها",
    source: "100 مليون صحة — وزارة الصحة والسكان", url: "https://www.100millionseha.eg/" },
  { title: "منظمة الصحة العالمية — مصر",
    desc: "صفحة المنظمة عن مصر: برامجها وبياناتها الصحية عن البلد",
    source: "منظمة الصحة العالمية — مصر", url: "https://www.who.int/countries/egy" }
];
var WHO_NEWS_RSS = "https://www.who.int/rss-feeds/news-arabic.xml";
/* الأخبار الحية مرتبطة بمصر بس (طلب محمود 2027-01-01): بنصفّي خلاصة
   منظمة الصحة العالمية العربية بكلمات مفتاحية مصرية على العنوان والوصف،
   والأخبار العالمية العامة ما بتتعرضش. «شرق المتوسط» لوحدها مش كفاية،
   لازم الخبر يمس مصر فعلًا. الجذوع دي بصيغتها بعد normalize (ة=ه، ى=ي). */
var EGYPT_NEWS_STEMS = [
  "مصر", "قاهره", "جيزه", "اسكندريه", "دقهليه", "منصوره", "بلقاس",
  "دمياط", "بورسعيد", "اسماعيليه", "سويس", "اسيوط", "سوهاج", "منيا",
  "بني سويف", "فيوم", "قليوبيه", "محافظه البحيره", "كفر الشيخ", "اقصر",
  "اسوان", "مطروح", "عريش", "سيناء", "غردقه", "شرم الشيخ", "منوفيه",
  "وزاره الصحه والسكان", "100 مليون صحه", "حياه كريمه", "egypt", "cairo"
];
function isEgyptNews(n) {
  var text = normalize((n && n.title || "") + " " + (n && n.desc || ""));
  if (!text) return false;
  for (var i = 0; i < EGYPT_NEWS_STEMS.length; i++)
    if (text.indexOf(EGYPT_NEWS_STEMS[i]) !== -1) return true;
  return false;
}
/* مقالات توعية أصلية مكتوبة للتطبيق، من مواضيعه الموثقة،
   والمصدر ورا زرار «المصدر» زي باقي التطبيق */
var ARTICLES = [
  { id: "antibiotic", cat: "استخدام الدواء",
    title: "المضاد الحيوي مش مسكّن: إمتى ينفع وإمتى يضر؟",
    summary: "ليه المضاد الحيوي ما بيعالجش البرد، وازاي استخدامه الغلط بيخلي البكتيريا أقوى من الدواء.",
    body: [
      "كتير مننا أول ما يجيله برد أو وجع في الزور يروح الصيدلية يطلب مضاد حيوي، على أساس إنه هيخليه يخف بسرعة. الحقيقة إن أغلب نزلات البرد والإنفلونزا سببها فيروسات، والمضاد الحيوي بيشتغل على البكتيريا بس، فمش هيقصر مدة البرد ولا هيعالجه، لكنه ممكن يسبب أعراض جانبية زي اضطراب المعدة والحساسية.",
      "المشكلة الأكبر اسمها مقاومة المضادات الحيوية: كل مرة بناخد مضاد من غير ما نحتاجه، أو بنوقف العلاج قبل ما نكمله، البكتيريا اللي نجت بتتعلم تقاوم الدواء، وبتورث المقاومة دي لغيرها. ومع الوقت ممكن عدوى بسيطة كانت بتتعالج بسهولة تبقى صعبة أو مستحيلة العلاج، وده خطر على المريض وعلى اللي حواليه.",
      "القاعدة بسيطة: المضاد الحيوي يتاخد بوصفة طبيب بس، وبالجرعة والمدة اللي حددها، حتى لو حسيت إنك بقيت كويس قبل ما تخلص الشريط. وما تشاركش دواك مع حد، وما تستخدمش بواقي علاج قديم، لأن كل حالة ليها تشخيصها ودواها المناسب.",
      "ولو الأعراض طولت أو الحرارة عليت أو ظهر ضيق نفس، الحل مش مضاد من نفسك، الحل كشف طبي يحدد السبب والعلاج الصح. استخدمه صح، عشان يفضل ينفعك وقت ما تحتاجه فعلًا."
    ],
    sourceName: "منظمة الصحة العالمية — مقاومة مضادات الميكروبات",
    sourceUrl: "https://www.who.int/ar/news-room/fact-sheets/detail/antimicrobial-resistance" },
  { id: "premarital", cat: "صحة الأسرة",
    title: "فحص المقبلين على الزواج: خطوة صغيرة تحمي أسرة كاملة",
    summary: "إيه اللي بيكشفه الفحص، وليه يتعمل بدري قبل الفرح، وازاي بيحمي الزوجين والأطفال اللي جايين.",
    body: [
      "قبل الفرح بأسابيع، في خطوة ناس كتير بتأجلها لآخر لحظة: فحص المقبلين على الزواج. الفحص ده مش ورقة بتتختم وخلاص، هو اطمئنان حقيقي على صحة الشريكين، واكتشاف مبكر لأي مشكلة ممكن تتعالج أو تتدبر قبل ما تأثر على الأسرة الجديدة.",
      "الفحص بيشمل تحاليل لأمراض معدية زي الالتهاب الكبدي بي وسي وفيروس نقص المناعة، وفحوصات لأمراض وراثية في الدم زي الثلاسيميا وأنيميا الخلايا المنجلية، وكمان فصيلة الدم وعامل ريزوس، وقياسات زي السكر وضغط الدم، مع مشورة سرية بتشرح النتيجة بهدوء ووضوح.",
      "أهمية الاكتشاف المبكر إن أغلب الحالات ليها حلول: عدوى تتعالج، أو تطعيم يحمي الطرف التاني، أو خطة متابعة للحمل من أول يوم. وحتى في الأمراض الوراثية، معرفة إن الشريكين حاملين لنفس الصفة بتفتح باب الاستشارة الوراثية والتخطيط، بدل المفاجأة بعد ولادة طفل مريض.",
      "نصيحة عملية: اعملوا الفحص بدري، قبل الفرح بوقت كافي، في الوحدات الصحية المشاركة في المبادرة، وخدوا الشهادة الموثقة اللي صلاحيتها ست شهور. خطوة صغيرة النهاردة، بتحمي أسرة كاملة بكرة."
    ],
    sourceName: "وزارة الصحة والسكان — مبادرة فحص المقبلين على الزواج (100 مليون صحة)",
    sourceUrl: "https://www.100millionseha.eg/" },
  { id: "breastfeeding", cat: "صحة الأم والطفل",
    title: "الرضاعة الطبيعية: أول هدية لطفلك",
    summary: "ليه لبن الأم هو الغذاء الأمثل في أول شهور، وازاي تبدأي صح وتتغلبي على الصعوبات الأولى.",
    body: [
      "من أول ساعة بعد الولادة، جسم الأم بيقدم لطفلها غذاء مصمم خصيصًا ليه: لبن الأم. فيه كل العناصر اللي الطفل محتاجها في أول شهور، وفيه أجسام مضادة بتحميه من العدوى، وبيتغير تركيبه مع نمو الطفل واحتياجاته، وده شيء مفيش بديل صناعي بيقدر يقلده بالكامل.",
      "التوصية العالمية واضحة: رضاعة طبيعية مطلقة في أول ست شهور، يعني لبن الأم بس من غير مية ولا أعشاب ولا أكل، وبعدها يبدأ الأكل التكميلي المناسب مع استمرار الرضاعة لسنتين أو أكتر. الرضاعة بتحمي الطفل من الإسهال والتهابات الصدر، وبتفيد الأم كمان: بتساعد الرحم يرجع لوضعه، وبتقلل مخاطر صحية على المدى الطويل.",
      "البداية ممكن تبقى صعبة: وجع، أو إحساس إن اللبن قليل، أو طفل مش عارف يمسك صح. أغلب الصعوبات دي بتتحل بالوضعية الصحيحة للرضاعة، والإرضاع المتكرر حسب طلب الطفل، والدعم من الأسرة والفريق الصحي. وكل ما الطفل رضع أكتر، اللبن زاد أكتر.",
      "لو واجهتك مشكلة، ما تستسلميش بسرعة وما تلجأيش للبن الصناعي من نفسك. اسألي في الوحدة الصحية أو عيادة متابعة الأم والطفل، فالدعم بدري بيفرق جدًا في استمرار الرضاعة ونجاحها."
    ],
    sourceName: "منظمة الصحة العالمية — تغذية الرضع وصغار الأطفال",
    sourceUrl: "https://www.who.int/ar/news-room/fact-sheets/detail/infant-and-young-child-feeding" },
  { id: "sugar-pressure", cat: "الأمراض المزمنة",
    title: "السكر والضغط: عدوين صامتين ممكن نكشفهم بدري",
    summary: "أمراض ممكن تعيش معاك سنين من غير أعراض، والكشف المبكر بيفرق بين علاج بسيط ومضاعفات خطيرة.",
    body: [
      "ارتفاع ضغط الدم ومرض السكر بيتسموا العدو الصامت، لأنهم ممكن يفضلوا سنين من غير أي أعراض واضحة، بينما بيأثروا بهدوء على القلب والمخ والكلى والعين. ناس كتير بتكتشف إصابتها بالصدفة، أو لا قدر الله بعد مضاعفة كان ممكن نتجنبها.",
      "الخبر الحلو إن الكشف عنهم بسيط ومتاح: قياس ضغط، وتحليل سكر، وفحوصات دورية في الوحدات الصحية ضمن مبادرات الكشف المبكر عن الأمراض المزمنة. وكل ما الاكتشاف كان بدري، كان التحكم أسهل، والمضاعفات أبعد.",
      "الوقاية والتحكم بيبدأوا من نمط الحياة: تقليل الملح والسكر، أكل متوازن فيه خضار وحبوب كاملة، حركة يومية ولو مشي نص ساعة، وقف التدخين، والحفاظ على وزن صحي. دي خطوات بسيطة في كلامها، لكن أثرها كبير ومثبت.",
      "ولو اتشخصت فعلًا، العلاج مش معناه إن الحياة وقفت، معناه إنك تحمي نفسك: التزم بدواك وما توقفوش من نفسك حتى لو قياساتك اتظبطت، وتابع بانتظام. القياس الدوري عادة صغيرة، بتحميك من مشاكل كبيرة."
    ],
    sourceName: "منظمة الصحة العالمية — السكري وارتفاع ضغط الدم",
    sourceUrl: "https://www.who.int/ar/news-room/fact-sheets/detail/diabetes" },
  { id: "vaccines", cat: "صحة الأم والطفل",
    title: "تطعيمات طفلك: مواعيد صغيرة وحماية كبيرة",
    summary: "ليه الالتزام بجدول التطعيمات الإجبارية مهم، وإيه تعمل لو فات معاد جرعة.",
    body: [
      "التطعيم من أنجح وسائل الوقاية في تاريخ الطب: بيعلّم جسم الطفل يدافع عن نفسه ضد أمراض خطيرة زي الحصبة وشلل الأطفال والسعال الديكي، قبل ما يقابلها في الحقيقة. وبفضل التطعيمات، أمراض كانت بتقتل أو تعيق أطفال كتير بقت نادرة أو اختفت من بلاد كاملة.",
      "في مصر، التطعيمات الإجبارية مجانية في مكاتب ووحدات الصحة، ومواعيدها معروفة: عند الولادة، وشهرين، وأربع شهور، وست شهور، وتسع شهور، وسنة، وسنة ونص. البطاقة الصحية لطفلك هي مرجعك، وفيها كل جرعة وميعاد اللي بعدها، فحافظ عليها وخدها معاك كل مرة.",
      "بعد التطعيم طبيعي يحصل حرارة بسيطة أو وجع واحمرار مكان الحقن ليوم أو اتنين، وده علامة إن الجسم بيبني مناعته. السوائل والرضاعة والخافض حسب إرشاد الطبيب أو الصيدلي بيكفوا غالبًا، ولو الحرارة عليت جدًا أو الطفل خامل أو بيرفض الرضاعة، راجع الطبيب فورًا.",
      "ولو فات ميعاد جرعة لأي سبب، ما تبدأش الجدول من الأول وما تأجلش أكتر: روح الوحدة الصحية وهيكملوا من حيث وقفت. كل جرعة في ميعادها حماية لطفلك، وحماية كمان للأطفال اللي حواليه."
    ],
    sourceName: "منظمة الصحة العالمية — التغطية بالتطعيم، ووزارة الصحة والسكان",
    sourceUrl: "https://www.who.int/ar/news-room/fact-sheets/detail/immunization-coverage" },
  { id: "energy-drinks", cat: "نمط الحياة",
    title: "مشروبات الطاقة: نشاط مؤقت ولا خطر حقيقي؟",
    summary: "إيه اللي جوه العلبة فعلًا، وليه الإحساس بالطاقة بيقلب تعب، ومين لازم يبعد عنها تمامًا.",
    body: [
      "علبة مشروب الطاقة بتعدك بنشاط وتركيز فوري، بس اللي جواها في الحقيقة كمية كبيرة من الكافيين، تعادل أكتر من فنجان قهوة، وسكر كتير ممكن يوصل لعشر معالق أو أكتر، ومواد منبهة تانية. الإحساس بالطاقة مش طاقة حقيقية، هو تنبيه مؤقت بيخفي التعب بدل ما يعالجه.",
      "بعد ما المفعول يروح، بييجي الهبوط: خمول وصداع وعصبية، فيشرب الواحد علبة تانية، ويدخل في دايرة اعتماد على الكافيين. ومع التكرار ممكن تظهر خفقان وارتفاع ضغط وأرق وقلق وحموضة، غير زيادة الوزن وتسوس الأسنان من السكر.",
      "في فئات لازم تبعد عنها تمامًا: الأطفال والمراهقين، والحوامل والمرضعات، ومرضى القلب والضغط والسكر، واللي عندهم قلق أو أرق. والخطر بيزيد مع المجهود العنيف والحر، لأن الجسم بيبقى محتاج مية وراحة، مش منبهات.",
      "البديل الحقيقي للنشاط أبسط مما تتخيل: نوم كافي من سبع لتمن ساعات، مية على مدار اليوم، أكل متوازن، وحركة يومية. ولو محتاج منبه، فنجان قهوة أو شاي باعتدال وبعيد عن ميعاد النوم أأمن بكتير من علبة طاقة."
    ],
    sourceName: "منظمة الصحة العالمية — صحائف الوقائع الصحية",
    sourceUrl: "https://www.who.int/ar/news-room/fact-sheets" }
];
function newsMatches(text, q) {
  return normalize(text).indexOf(normalize(q)) !== -1;
}
function renderNews() {
  var st = state.news, q = st.query.trim();
  var html = backHomeBtn();
  if (st.articleId) {
    var a = ARTICLES.filter(function (x) { return x.id === st.articleId; })[0];
    if (a) {
      html += '<br><button type="button" class="back-level" data-news-back>→ رجوع للأخبار والمقالات</button>' +
        '<article class="card article-card detail-card">' + favBtnHtml("article", a.id, a.title, a.summary) +
        '<span class="badge">' + esc(a.cat) + "</span>" +
        '<h2 class="page-title">' + esc(a.title) + '</h2><p class="muted">' + esc(a.summary) + "</p>" +
        '<div class="msg-actions article-actions">' +
        '<button type="button" class="action-btn speak-btn" data-article-speak data-speak-label="اسمع المقال" aria-pressed="false" aria-label="اسمع المقال بالصوت">' +
        ACTION_ICONS.speak + "<span>اسمع المقال</span></button>" +
        '<button type="button" class="action-btn speed-btn" data-article-speed aria-label="سرعة تشغيل المقال ' +
        speechRateLabel() + '، دوس لتغييرها" title="سرعة المقال: ' + speechRateLabel() + '">' +
        ACTION_ICONS.speed + "<span>" + speechRateLabel() + "</span></button></div>" +
        a.body.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") +
        sourceDetails(a.sourceName, a.sourceUrl) + "</article>";
      $("view").innerHTML = html;
      var speakBtn = document.querySelector("[data-article-speak]");
      if (speakBtn) speakBtn.addEventListener("click", function () { playArticleAudio(a, speakBtn); });
      var speedBtn = document.querySelector("[data-article-speed]");
      if (speedBtn) speedBtn.addEventListener("click", cycleSpeechRate);
      return;
    }
    st.articleId = null;
  }
  var newsSearchOpen = !!(st.searchOpen || st.query.trim());
  html += sectionSearchHead('<h2 class="page-title">أخبار ومقالات صحية</h2>', "news", newsSearchOpen) +
    '<p class="page-sub">أخبار الصحة المرتبطة بمصر من مصادرها الرسمية، ومقالات توعية أصلية تقراها هنا في التطبيق.</p>' +
    sectionSearchBox("news", '<input id="news-search" type="search" aria-label="ابحث في الأخبار والمقالات" ' +
    'placeholder="ابحث عن خبر أو مقال…" value="' + esc(st.query) + '">', newsSearchOpen);
  /* أخبار حية من خلاصة منظمة الصحة العالمية (أونلاين)،
     والروابط الثابتة تحتها بتظهر دايمًا حتى أوفلاين */
  var feed = (st.feed || []).filter(isEgyptNews)
    .filter(function (n) { return !q || newsMatches(n.title, q); });
  html += '<h3 class="page-title news-head">أخبار الصحة المرتبطة بمصر</h3>';
  if (st.feedState === "loading" || st.feedState === "idle")
    html += '<div class="empty-note">بنحمّل أحدث الأخبار…</div>';
  else if (feed.length)
    html += feed.map(function (n) {
      return '<article class="card news-card"><span class="badge">منظمة الصحة العالمية</span>' +
        (n.date ? ' <span class="muted news-date">' + esc(n.date) + "</span>" : "") +
        "<h3>" + esc(n.title) + '</h3><a class="open-link" href="' + esc(n.url) +
        '" target="_blank" rel="noopener">اقرأ الخبر في المتصفح ←</a></article>';
    }).join("");
  else if (st.feedState === "error")
    html += '<div class="empty-note">الأخبار الحية محتاجة إنترنت. الروابط الرسمية المصرية والمقالات تحت شغالة معاك دلوقتي.</div>';
  else if (q)
    html += '<div class="empty-note">مفيش خبر مرتبط بمصر مطابق لبحثك.</div>';
  else
    html += '<div class="empty-note">مفيش أخبار جديدة مرتبطة بمصر دلوقتي. تابع أخبار مصر من الروابط الرسمية اللي تحت.</div>';
  var links = NEWS_LINKS.filter(function (n) {
    return !q || newsMatches(n.title + " " + n.desc + " " + n.source, q);
  });
  html += '<h3 class="page-title news-head">صفحات الأخبار الرسمية المصرية</h3>';
  html += links.length ? links.map(function (n) {
    return '<article class="card news-card"><span class="badge">' + esc(n.source) + "</span>" +
      "<h3>" + esc(n.title) + '</h3><p class="muted">' + esc(n.desc) + "</p>" +
      '<a class="open-link" href="' + esc(n.url) + '" target="_blank" rel="noopener">افتح في المتصفح ←</a></article>';
  }).join("") : '<div class="empty-note">مفيش صفحة أخبار مطابقة لبحثك.</div>';
  var arts = ARTICLES.filter(function (a) {
    return !q || newsMatches(a.title + " " + a.summary + " " + a.cat, q);
  });
  html += '<h3 class="page-title news-head">مقالات توعية من المثقف الصحي</h3>';
  html += arts.length ? arts.map(function (a) {
    return '<div class="card topic-card-wrap">' + favBtnHtml("article", a.id, a.title, a.summary) +
      '<button type="button" class="topic-card-btn article-btn" data-article="' + esc(a.id) + '">' +
      '<span class="badge">' + esc(a.cat) + "</span><h3>" + esc(a.title) + "</h3>" +
      '<p class="muted">' + esc(a.summary) + '</p><span class="open-link">اقرأ المقال ←</span></button></div>';
  }).join("") : '<div class="empty-note">مفيش مقال مطابق لبحثك.</div>';
  $("view").innerHTML = html;
  var si = $("news-search");
  if (si) si.addEventListener("input", function () {
    state.news.query = si.value;
    var pos = si.selectionStart;
    renderNews();
    var ni = $("news-search");
    if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (e) {} }
  });
  bindSectionSearch("news", state.news, "news-search", renderNews);
  loadWhoNews();
}
function loadWhoNews() {
  var st = state.news;
  if (st.feedState === "loading" || st.feedState === "done") return;
  /* آخر أخبار محفوظة تظهر فورًا، والتحديث بيحصل في الخلفية */
  try {
    var cached = JSON.parse(localStorage.getItem("nigm_who_news") || "null");
    if (cached && cached.length && !st.feed) st.feed = cached.filter(isEgyptNews);
  } catch (e) {}
  if (typeof fetch === "undefined" || typeof DOMParser === "undefined") {
    st.feedState = st.feed ? "done" : "error"; return;
  }
  st.feedState = "loading";
  fetch(WHO_NEWS_RSS).then(function (r) {
    if (!r.ok) throw new Error("rss " + r.status);
    return r.text();
  }).then(function (xml) {
    var doc = new DOMParser().parseFromString(xml, "text/xml");
    var items = doc.getElementsByTagName("item"), out = [];
    for (var i = 0; i < items.length && out.length < 10; i++) {
      var t = items[i].getElementsByTagName("title")[0];
      var l = items[i].getElementsByTagName("link")[0];
      var d = items[i].getElementsByTagName("pubDate")[0];
      var ds = items[i].getElementsByTagName("description")[0];
      var title = t ? t.textContent.trim() : "", url = l ? l.textContent.trim() : "";
      var desc = ds ? ds.textContent.trim() : "";
      if (!title || !/^https:\/\//.test(url)) continue;
      if (!isEgyptNews({ title: title, desc: desc })) continue;
      var date = "";
      if (d) {
        var dt = new Date(d.textContent);
        if (!isNaN(dt)) date = dt.toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" });
      }
      out.push({ title: title, url: url, date: date });
    }
    /* مفيش أخبار مصرية في الخلاصة حاليًا دي نتيجة صحيحة، مش خطأ:
       بتتعرض ملحوظة واضحة والروابط الرسمية المصرية هي الأساس */
    st.feed = out; st.feedState = "done";
    try { localStorage.setItem("nigm_who_news", JSON.stringify(out)); } catch (e) {}
    if (state.view === "news" && !state.news.articleId) renderNews();
  }).catch(function () {
    st.feedState = st.feed ? "done" : "error";
    if (state.view === "news" && !state.news.articleId) renderNews();
  });
}
function render() {
  stopSpeaking();
  if (state.view === "topics") renderTopics();
  else if (state.view === "rumors") renderRumors();
  else if (state.view === "news") renderNews();
  else if (state.view === "vaccines") renderVaccines();
  else if (state.view === "calculators") renderCalculators();
  else if (state.view === "favorites") renderFavorites();
  else if (state.view === "settings") renderSettings();
  else renderHome();
  animateView();
  window.scrollTo(0, 0);
}
function go(view) { state.view = view; render(); }


/* ================= السؤال والرد بالصوت =================
   التعرف على الكلام بيشتغل في المتصفحات الداعمة (خصوصًا كروم أندرويد)
   وغالبًا مش متاح جوه WebView الـAPK؛ في الحالة دي الكتابة بتفضل شغالة
   والزرار بيشرح البديل بدل ما يكسر الشات. */
var speechRecognition = null;
var recognitionListening = false;
var recognitionFinalText = "";
var recognitionInterimText = "";
var recognitionHadError = false;
var currentSpeechButton = null;
var currentSpeechToken = 0;
/* عبارتا الترحيب والانتظار الثابتتان بصوت شاب مصري طبيعي (شاكر) */
var NIGM_VOICE = { greeting: "assets/voice/greeting.mp3", waiting: "assets/voice/waiting.mp3" };
var currentVoiceClip = null;
/* سرعة تشغيل الرد الصوتي: 1x ثم 1.5x ثم 2x، وبتفضل ثابتة للردود اللي بعدها */
var SPEECH_RATES = [1, 1.5, 2];
var speechRateIndex = 0;
try {
  var savedSpeechRate = parseFloat(localStorage.getItem("nigm_speech_rate"));
  var savedSpeechRateIndex = SPEECH_RATES.indexOf(savedSpeechRate);
  if (savedSpeechRateIndex >= 0) speechRateIndex = savedSpeechRateIndex;
} catch (e) {}
var currentSpokenText = "";
function speechRate() { return SPEECH_RATES[speechRateIndex]; }
function speechRateLabel() { return speechRate() + "x"; }
function updateSpeedButtons() {
  if (typeof document === "undefined" || !document.querySelectorAll) return;
  var buttons = document.querySelectorAll(".speed-btn");
  for (var i = 0; i < buttons.length; i++) {
    var label = buttons[i].querySelector("span");
    if (label) label.textContent = speechRateLabel();
    buttons[i].setAttribute("aria-label", "سرعة تشغيل الرد " + speechRateLabel() + "، دوس لتغييرها");
    buttons[i].setAttribute("title", "سرعة الرد: " + speechRateLabel());
  }
}
function cycleSpeechRate() {
  speechRateIndex = (speechRateIndex + 1) % SPEECH_RATES.length;
  try { localStorage.setItem("nigm_speech_rate", String(speechRate())); } catch (e) {}
  updateSpeedButtons();
  if (currentVoiceClip) {
    try {
      currentVoiceClip.playbackRate = speechRate();
      if ("preservesPitch" in currentVoiceClip) currentVoiceClip.preservesPitch = true;
    } catch (e) {}
  } else if (currentSpeechButton && currentSpokenText && speechOutputSupported() &&
      window.speechSynthesis.speaking) {
    /* صوت الجهاز ما بيغيرش سرعته وهو شغال، فنعيد نفس الرد بالسرعة الجديدة */
    speakText(currentSpokenText, currentSpeechButton, true);
  }
  return speechRate();
}

function recognitionConstructor() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}
function voiceInputSupported() {
  if (!recognitionConstructor()) return false;
  if (typeof location !== "undefined" && location.protocol === "file:") return false;
  return true;
}
function speechOutputSupported() {
  return typeof window !== "undefined" && !!window.speechSynthesis &&
    typeof window.SpeechSynthesisUtterance !== "undefined";
}
function setVoiceStatus(message, listening) {
  var status = typeof document !== "undefined" ? $("chat-voice-status") : null;
  if (!status) return;
  status.textContent = message || "";
  status.hidden = !message;
  status.classList.toggle("listening", !!listening);
}
function updateMicButton() {
  var mic = typeof document !== "undefined" ? $("chat-mic") : null;
  if (!mic) return;
  var supported = voiceInputSupported();
  mic.classList.toggle("listening", recognitionListening);
  mic.classList.toggle("unsupported", !supported);
  mic.setAttribute("aria-pressed", recognitionListening ? "true" : "false");
  mic.setAttribute("aria-label", recognitionListening ? "إيقاف الريكورد وبعت السؤال" :
    supported ? "اسأل نجم بريكورد صوتي" : "السؤال بالريكورد غير متاح هنا");
}
var SPEECH_HOTLINES = ["105", "106", "122", "123", "137", "15115", "15300", "15335",
  "16000", "16023", "16328", "16474", "16602"];
var SPEECH_DIGITS = ["صفر", "واحد", "اتنين", "تلاتة", "أربعة", "خمسة", "ستة", "سبعة", "تمانية", "تسعة"];
function cleanSpeechText(text, keepPauses) {
  var pause = keepPauses ? "\n" : " ";
  var out = String(text || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/www\.\S+/gi, " ")
    .replace(/\S+@\S+\.\S+/g, " ")
    /* أرقام عربية مشرقية لأرقام عادية عشان محرك النطق يفهمها */
    .replace(/[٠-٩]/g, function (d) { return String("٠١٢٣٤٥٦٧٨٩".indexOf(d)); })
    .replace(/[۰-۹]/g, function (d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); })
    /* الخطوط الساخنة تتقري رقم رقم بدل رقم طويل ملخبط */
    .replace(/(?<!\d)\d{3,5}(?!\d)/g, function (n) {
      if (SPEECH_HOTLINES.indexOf(n) < 0) return n;
      return n.split("").map(function (d) { return SPEECH_DIGITS[+d]; }).join(" ");
    })
    /* كسور ومدى ونسب ووحدات شائعة بصياغة تتسمع */
    .replace(/(\d+)[.,](\d+)/g, "$1 فاصلة $2")
    .replace(/(\d+)\s*[-–—]\s*(\d+)/g, "$1 إلى $2")
    .replace(/(\d+)\s*%/g, "$1 في المية")
    .replace(/%/g, " في المية ")
    .replace(/°\s*C/gi, " درجة ")
    .replace(/°/g, " درجة ")
    .replace(/\bmg\b/gi, " ملليجرام ")
    .replace(/\bmcg\b/gi, " ميكروجرام ")
    .replace(/\bkg\b/gi, " كيلو ")
    .replace(/\bcm\b/gi, " سنتيمتر ")
    .replace(/\bmm\b/gi, " مللي ")
    .replace(/\bml\b/gi, " مللي ")
    .replace(/\bPCR\b/gi, " بي سي آر ")
    .replace(/\bMMR\b/gi, " إم إم آر ")
    .replace(/\bWHO\b/gi, " منظمة الصحة العالمية ")
    .replace(/\bHIV\b/gi, " فيروس نقص المناعة ")
    /* ترقيم القوائم في أول السطر أو بعد وقفة مش بيتقري */
    .replace(/(^|\n)\s*(?:\d{1,2}|[أ-ي])\s*[.)\-–—:]\s+/g, "$1")
    /* علامات الترقيم تبقى وقفات بس، من غير ما تتقري بأسمائها */
    .replace(/[.!؟?…]+/g, pause)
    .replace(/[،؛:؛,;]+/g, pause)
    /* رموز وأقواس وعلامات تنصيص وأسهم ونجوم وشرطات: الكلام بس */
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, " ")
    .replace(/[←→↑↓↔↕⇐⇒•·●○■□★☆✓✔✗✘⚠]/g, " ")
    .replace(/[()\[\]{}<>«»"“”‘’'`*_#>|~^=+\\/@$&]/g, " ")
    .replace(/[-–—−]/g, " ")
    .replace(/ـ+/g, "")
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return out;
}
function speechTextFromHtml(html) {
  var text = "";
  if (typeof document !== "undefined" && document.createElement) {
    var box = document.createElement("div");
    box.innerHTML = String(html || "");
    var remove = box.querySelectorAll(".msg-name, details.msg-source, button, script, style");
    for (var i = 0; i < remove.length; i++) {
      if (remove[i].parentNode) remove[i].parentNode.removeChild(remove[i]);
    }
    var links = box.querySelectorAll("a");
    for (var j = 0; j < links.length; j++) {
      if (/^(https?:\/\/|www\.)/i.test((links[j].textContent || "").trim())) links[j].textContent = "";
    }
    /* حدود الفقرات وعناصر القوائم تبقى وقفات طبيعية */
    var blocks = box.querySelectorAll("p, li, h1, h2, h3, h4, br, div");
    for (var k = 0; k < blocks.length; k++) {
      blocks[k].appendChild(document.createTextNode("\n"));
    }
    text = box.textContent || "";
  } else {
    text = String(html || "").replace(/<details[\s\S]*?<\/details>/gi, " ")
      .replace(/<button[\s\S]*?<\/button>/gi, " ")
      .replace(/<\/(p|li|h1|h2|h3|h4|div)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ");
  }
  return cleanSpeechText(text, true);
}
function splitSpeechText(text) {
  var clauses = cleanSpeechText(text, true).split("\n")
    .map(function (c) { return c.trim(); })
    .filter(function (c) { return !!c; });
  var parts = [];
  clauses.forEach(function (clause) {
    var rest = clause;
    while (rest.length > 190) {
      var cut = rest.lastIndexOf(" ", 190);
      if (cut < 70) cut = 190;
      parts.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) parts.push(rest);
  });
  return parts;
}
var MALE_VOICE_NAMES = /shakir|hamed|hamdan|majed|moaz|fahed|rami|taim|laith|bassel|omar|jamal|ismael|hedi|saleh|abdullah|khalid|tariq|yusuf|ahmed|amr|hassan|karim|male|man\b|رجل|ذكر/i;
var FEMALE_VOICE_NAMES = /salma|hoda|amina|amany|layla|laila|maryam|fatima|zariyah|amal|noura|sana|rana|iman|mouna|reem|aysha|lulwa|female|woman|امرأة|أنثى/i;
function arabicVoiceScore(voice) {
  var lang = String(voice.lang || ""), name = String(voice.name || "");
  var score = 0;
  if (/^ar[-_]EG/i.test(lang)) score += 100;
  else if (/^ar([_-]|$)/i.test(lang)) score += 60;
  else if (/arabic|العربية|مصري/i.test(name)) score += 40;
  else return -1;
  if (MALE_VOICE_NAMES.test(name)) score += 50;
  if (FEMALE_VOICE_NAMES.test(name)) score -= 20;
  if (/natural|neural|online/i.test(name)) score += 5;
  if (voice.default) score += 2;
  return score;
}
function pickArabicVoice() {
  if (!speechOutputSupported() || !window.speechSynthesis.getVoices) return null;
  var voices = window.speechSynthesis.getVoices() || [];
  var best = null, bestScore = -1;
  voices.forEach(function (voice) {
    var score = arabicVoiceScore(voice);
    if (score > bestScore) { bestScore = score; best = voice; }
  });
  return best;
}
function setSpeechButtonState(button, speaking) {
  if (!button) return;
  button.classList.toggle("speaking", !!speaking);
  button.setAttribute("aria-pressed", speaking ? "true" : "false");
  var speakLabel = button.getAttribute("data-speak-label") || "اسمع الرد";
  button.setAttribute("aria-label", speaking ? "إيقاف الصوت" : speakLabel + " بالصوت");
  var label = button.querySelector("span");
  if (label) label.textContent = speaking ? "إيقاف الصوت" : speakLabel;
}
function stopSpeaking() {
  currentSpeechToken++;
  if (currentVoiceClip) {
    try { currentVoiceClip.pause(); currentVoiceClip.currentTime = 0; } catch (e) {}
    currentVoiceClip = null;
  }
  if (currentSpeechButton) setSpeechButtonState(currentSpeechButton, false);
  currentSpeechButton = null;
  currentSpokenText = "";
  if (speechOutputSupported()) {
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }
}
function speakText(text, button, forceRestart) {
  var parts = splitSpeechText(text);
  if (!parts.length) return false;
  if (!speechOutputSupported()) {
    toast("الرد بالصوت مش متاح على الجهاز ده، لكن الرد مكتوب قدامك.");
    return false;
  }
  if (!forceRestart && button && currentSpeechButton === button) { stopSpeaking(); return false; }
  stopSpeaking();
  var token = ++currentSpeechToken;
  currentSpeechButton = button || null;
  currentSpokenText = text;
  setSpeechButtonState(currentSpeechButton, true);
  parts.forEach(function (part, index) {
    var utterance = new window.SpeechSynthesisUtterance(part);
    var voice = pickArabicVoice();
    utterance.lang = voice && voice.lang ? voice.lang : "ar-EG";
    utterance.rate = 0.92 * speechRate();
    utterance.pitch = 0.95;
    if (voice) utterance.voice = voice;
    utterance.onend = function () {
      if (token !== currentSpeechToken || index !== parts.length - 1) return;
      setSpeechButtonState(currentSpeechButton, false);
      currentSpeechButton = null;
      currentSpokenText = "";
    };
    utterance.onerror = function () {
      if (token !== currentSpeechToken) return;
      setSpeechButtonState(currentSpeechButton, false);
      currentSpeechButton = null;
      currentSpokenText = "";
    };
    window.speechSynthesis.speak(utterance);
  });
  return true;
}
function playVoiceClip(src, button, fallbackText) {
  if (typeof Audio === "undefined") {
    return fallbackText ? speakText(fallbackText, button) : false;
  }
  if (button && currentSpeechButton === button && currentVoiceClip) { stopSpeaking(); return false; }
  stopSpeaking();
  var token = ++currentSpeechToken;
  var audio;
  try { audio = new Audio(src); } catch (e) {
    return fallbackText ? speakText(fallbackText, button) : false;
  }
  try {
    audio.playbackRate = speechRate();
    if ("preservesPitch" in audio) audio.preservesPitch = true;
  } catch (e) {}
  currentVoiceClip = audio;
  currentSpeechButton = button || null;
  setSpeechButtonState(currentSpeechButton, true);
  function done() {
    if (token !== currentSpeechToken) return;
    setSpeechButtonState(currentSpeechButton, false);
    currentSpeechButton = null;
    if (currentVoiceClip === audio) currentVoiceClip = null;
  }
  function fail() {
    if (token !== currentSpeechToken) return;
    setSpeechButtonState(currentSpeechButton, false);
    currentSpeechButton = null;
    if (currentVoiceClip === audio) currentVoiceClip = null;
    if (fallbackText) speakText(fallbackText, button);
  }
  audio.addEventListener("ended", done);
  audio.addEventListener("error", fail);
  var played = audio.play();
  if (played && played.catch) played.catch(fail);
  return true;
}
/* مقالات التوعية بصوت محمود نفسه (تسجيلاته الشخصية):
   ملف mp3 لكل مقال على Cloudflare Pages (nigm-audio/articles/)، بيتحمل
   أونلاين أول مرة وبيتخزن على الجهاز بعد كده، عشان حجم التطبيق يفضل
   صغير. لو النت مقفول والملف مش متخزن، المقال بيتقال بصوت الجهاز. */
var ARTICLE_AUDIO_BASE = "https://nigm-audio.pages.dev/articles/";
function articleAudioUrl(article) {
  return article && article.id ? ARTICLE_AUDIO_BASE + article.id + ".mp3" : null;
}
function playArticleAudio(article, button) {
  if (!article) return false;
  var spokenText = article.title + ". " + (article.body || []).join(" ");
  var url = articleAudioUrl(article);
  if (!url) return speakText(spokenText, button);
  return playCachedAudio(url, spokenText, button);
}
/* كروت الموضوعات بصوت محمود نفسه (تسجيلاته الشخصية، بيسجلها دفعات):
   ملف mp3 لكل كارت على Cloudflare Pages (nigm-audio/topics/) برقم
   الموضوع في فولدر التسجيل، بيتحمل أونلاين أول مرة وبيتخزن على
   الجهاز بعد كده. الزرار بيظهر بس للكروت اللي في القايمة دي،
   وكل ما محمود يسجل دفعة جديدة بنزود عناوينها هنا ونرفع ملفاتها.
   الربط بالعنوان مش بترتيب الكارت عشان الترتيب ممكن يتغير. */
var TOPIC_AUDIO_BASE = "https://nigm-audio.pages.dev/topics/";
var TOPIC_AUDIO = {
  "النظافة الشخصية وغسل الإيدين": "010",
  "الرياضة والنشاط البدني": "011",
  "التغذية السليمة": "012",
  "الإقلاع عن التدخين والفيب": "013",
  "سوء نمط الحياة وعواقبه": "014",
  "العمود الفقري وضعف الإبصار": "015",
  "صحة الفم والأسنان": "016",
  "تغذية الحمل وبعد الولادة": "017",
  "إدمان الإنترنت والهواتف الذكية والألعاب": "018",
  "سوء استخدام المضادات الحيوية والعقاقير": "019",
  "العنف الإلكتروني والابتزاز: احمي نفسك على الإنترنت": "020",
  "فطار وأكل المدرسة الصحي للطالب": "021"
};
function topicAudioId(topic) {
  return topic && TOPIC_AUDIO[topic.title] ? TOPIC_AUDIO[topic.title] : null;
}
function topicAudioUrl(topic) {
  var id = topicAudioId(topic);
  return id ? TOPIC_AUDIO_BASE + id + ".mp3" : null;
}
function playTopicAudio(topic, button) {
  if (!topic) return false;
  var spokenText = [topic.title, topic.short, topic.what, topic.signs, topic.prevent, topic.care]
    .filter(Boolean).join(". ");
  var url = topicAudioUrl(topic);
  if (!url) return speakText(spokenText, button);
  return playCachedAudio(url, spokenText, button);
}
/* إجابات نجم بصوت شاكر (ar-EG-ShakirNeural): ملف mp3 لكل إجابة معتمدة،
   بيتحمل أونلاين عند الطلب من Cloudflare Pages وبيتخزن في كاش المتصفح
   بعد أول سماع، بدل ما يتضمّن كله في التطبيق. لو الملف مش موجود أو
   مفيش نت ومش متخزن، الرد بيتقال بصوت الجهاز زي قبل كده.
   والترحيب والانتظار بصوت شاب مصري طبيعي (شاكر) من ملفات محلية. */
var ANSWER_AUDIO = {
  baseUrl: "https://nigm-audio.pages.dev/audio/",
  cacheName: "nigm-answer-audio-v1"
};
/* SHA-256 مختصر: اسم ملف الإجابة هو أول 16 حرف من هاش نص سؤالها،
   نفس التسمية اللي اتولدت بيها الملفات */
function sha256Hex(text) {
  var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  var bytes = unescape(encodeURIComponent(String(text || "")));
  var bitLen = bytes.length * 8;
  bytes += "\x80";
  while (bytes.length % 64 !== 56) bytes += "\x00";
  for (var i = 7; i >= 0; i--) bytes += String.fromCharCode(Math.floor(bitLen / Math.pow(2, i * 8)) % 256);
  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
  for (var b = 0; b < bytes.length; b += 64) {
    var w = [];
    for (var t = 0; t < 64; t++) {
      if (t < 16) {
        w[t] = (bytes.charCodeAt(b + t * 4) << 24) | (bytes.charCodeAt(b + t * 4 + 1) << 16) |
          (bytes.charCodeAt(b + t * 4 + 2) << 8) | bytes.charCodeAt(b + t * 4 + 3);
      } else {
        var s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
    }
    var a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (var j = 0; j < 64; j++) {
      var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      var ch = (e & f) ^ (~e & g);
      var t1 = (h + S1 + ch + K[j] + w[j]) | 0;
      var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      var maj = (a & bb) ^ (a & c) ^ (bb & c);
      var t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    H = [(H[0] + a) | 0, (H[1] + bb) | 0, (H[2] + c) | 0, (H[3] + d) | 0,
         (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0];
  }
  return H.map(function (x) { return ("0000000" + (x >>> 0).toString(16)).slice(-8); }).join("");
}
function answerAudioUrl(question) {
  if (!question) return null;
  return ANSWER_AUDIO.baseUrl + sha256Hex(question).slice(0, 16) + ".mp3";
}
function playAnswerAudio(question, spokenText, button) {
  return playCachedAudio(answerAudioUrl(question), spokenText, button);
}
function playCachedAudio(url, spokenText, button) {
  if (!url || typeof Audio === "undefined") return speakText(spokenText, button);
  if (button && currentSpeechButton === button) { stopSpeaking(); return false; }
  stopSpeaking();
  var token = ++currentSpeechToken;
  currentSpeechButton = button || null;
  setSpeechButtonState(currentSpeechButton, true);
  function fallback() {
    if (token !== currentSpeechToken) return;
    setSpeechButtonState(currentSpeechButton, false);
    currentSpeechButton = null;
    currentVoiceClip = null;
    speakText(spokenText, button);
  }
  function playSrc(src, isObjectUrl) {
    if (token !== currentSpeechToken) return;
    var audio;
    try { audio = new Audio(src); } catch (e) { fallback(); return; }
    try {
      audio.playbackRate = speechRate();
      if ("preservesPitch" in audio) audio.preservesPitch = true;
    } catch (e) {}
    currentVoiceClip = audio;
    audio.addEventListener("ended", function () {
      if (isObjectUrl && typeof URL !== "undefined" && URL.revokeObjectURL) URL.revokeObjectURL(src);
      if (token !== currentSpeechToken) return;
      setSpeechButtonState(currentSpeechButton, false);
      currentSpeechButton = null;
      if (currentVoiceClip === audio) currentVoiceClip = null;
    });
    audio.addEventListener("error", fallback);
    var played = audio.play();
    if (played && played.catch) played.catch(fallback);
  }
  function fetchAndPlay(cache) {
    if (typeof fetch === "undefined") { playSrc(url, false); return; }
    fetch(url).then(function (res) {
      if (!res || !res.ok) throw new Error("audio " + (res && res.status));
      if (cache) { try { cache.put(url, res.clone()); } catch (e) {} }
      return res.blob();
    }).then(function (blob) {
      playSrc(URL.createObjectURL(blob), true);
    }).catch(fallback);
  }
  if (typeof window !== "undefined" && window.caches && window.caches.open) {
    window.caches.open(ANSWER_AUDIO.cacheName).then(function (cache) {
      return cache.match(url).then(function (hit) {
        if (hit) return hit.blob().then(function (blob) {
          playSrc(URL.createObjectURL(blob), true);
        });
        fetchAndPlay(cache);
      });
    }).catch(function () { fetchAndPlay(null); });
  } else {
    fetchAndPlay(null);
  }
  return true;
}
var ACTION_ICONS = {
  speak: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9v6h4l5 4V5L8 9H4Zm13.5 3a3.5 3.5 0 0 0-2-3.15v6.3a3.5 3.5 0 0 0 2-3.15Zm-2-7.6v2.1a6 6 0 0 1 0 11v2.1a8 8 0 0 0 0-15.2Z"/></svg>',
  source: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 3h11l5 5v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm10 1.5V9h4.5L15 4.5ZM8 13h8v2H8v-2Zm0 4h5v2H8v-2Z"/></svg>',
  copy: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 8h12v13H8zM4 4h12v2H6v11H4z"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3l4.5 4.5-1.4 1.4L13 6.8V16h-2V6.8L8.9 8.9 7.5 7.5 12 3ZM5 12h3v7h8v-7h3v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8Z"/></svg>',
  speed: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4a9 9 0 1 0 9 9h-2a7 7 0 1 1-7-7V4Zm1 3.2 5.6 5.6-1.4 1.4-5.6-5.6L13 7.2ZM11 19a2 2 0 1 1 2-2 2 2 0 0 1-2 2Z"/></svg>'
};
function actionButton(icon, label, ariaLabel) {
  var button = document.createElement("button");
  button.type = "button";
  button.className = "action-btn";
  button.setAttribute("aria-label", ariaLabel || label);
  button.innerHTML = ACTION_ICONS[icon] + "<span>" + label + "</span>";
  return button;
}
function copyReplyText(text, button) {
  var label = button.querySelector("span");
  function done(ok) {
    if (label) label.textContent = ok ? "اتنسخ" : "انسخ";
    if (ok) setTimeout(function () { if (label) label.textContent = "انسخ"; }, 1600);
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    return;
  }
  try {
    var area = document.createElement("textarea");
    area.value = text; area.style.position = "fixed"; area.style.opacity = "0";
    document.body.appendChild(area); area.select();
    done(document.execCommand("copy"));
    document.body.removeChild(area);
  } catch (e) { done(false); }
}

/* مشاركة إجابة نجم كصورة: canvas فيه الشعار والاسم والسؤال والإجابة،
   ولو الإجابة طويلة الخط بيصغر والنص بيتقص بحد معقول مع إشارة للباقي */
function plainTextFromHtml(html) {
  if (typeof document !== "undefined" && document.createElement) {
    var box = document.createElement("div");
    box.innerHTML = String(html || "");
    var remove = box.querySelectorAll(".msg-name, details.msg-source, button, script, style");
    for (var i = 0; i < remove.length; i++)
      if (remove[i].parentNode) remove[i].parentNode.removeChild(remove[i]);
    var blocks = box.querySelectorAll("p, li, h1, h2, h3, h4, br, div");
    for (var k = 0; k < blocks.length; k++) blocks[k].appendChild(document.createTextNode("\n"));
    return (box.textContent || "").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n")
      .replace(/\n{2,}/g, "\n").trim();
  }
  return String(html || "").replace(/<details[\s\S]*?<\/details>/gi, " ")
    .replace(/<\/(p|li|h1|h2|h3|h4|div)>/gi, "\n").replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ").trim();
}
function wrapCanvasLines(ctx, text, maxWidth) {
  var lines = [];
  String(text || "").split("\n").forEach(function (para) {
    var words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    var line = words[0];
    for (var i = 1; i < words.length; i++) {
      var trial = line + " " + words[i];
      if (ctx.measureText(trial).width <= maxWidth) line = trial;
      else { lines.push(line); line = words[i]; }
    }
    lines.push(line);
  });
  return lines;
}
function loadLogoImage() {
  return new Promise(function (resolve) {
    var img = new Image();
    img.onload = function () { resolve(img); };
    img.onerror = function () { resolve(null); };
    img.src = "assets/nigm-logo.jpg";
  });
}
function buildAnswerImage(question, answerText) {
  return loadLogoImage().then(function (logo) {
    var W = 1080, pad = 72, maxW = W - pad * 2;
    var q = String(question || "").trim();
    var answer = String(answerText || "").trim();
    var truncated = false;
    if (answer.length > 1100) { answer = answer.slice(0, 1100).trim(); truncated = true; }
    if (q.length > 220) q = q.slice(0, 220).trim() + "…";
    var measure = document.createElement("canvas").getContext("2d");
    var fontFamily = 'system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif';
    var qFont = "700 40px " + fontFamily;
    measure.font = qFont;
    var qLines = wrapCanvasLines(measure, q, maxW - 48);
    var aSize = answer.length > 750 ? 34 : answer.length > 450 ? 38 : 42;
    var aFont = "400 " + aSize + "px " + fontFamily;
    measure.font = aFont;
    var aLines = wrapCanvasLines(measure, answer, maxW);
    if (aLines.length > 26) { aLines = aLines.slice(0, 26); truncated = true; }
    var headerH = 190, qBoxH = qLines.length * 56 + 44;
    var aH = aLines.length * (aSize + 22);
    var H = headerH + 44 + qBoxH + 36 + aH + (truncated ? 54 : 0) + 110;
    var canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff8ec"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#0a1e5e"; ctx.fillRect(0, 0, W, headerH);
    ctx.fillStyle = "#e3b505"; ctx.fillRect(0, headerH, W, 8);
    /* الشعار دائري على اليمين (بداية السطر في العربي) */
    var cx = W - pad - 62, cy = headerH / 2, r = 62;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
    if (logo) ctx.drawImage(logo, cx - r, cy - r, r * 2, r * 2);
    else { ctx.fillStyle = "#0b63b8"; ctx.fillRect(cx - r, cy - r, r * 2, r * 2); }
    ctx.restore();
    ctx.strokeStyle = "#e3b505"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.direction = "rtl"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff"; ctx.font = "800 58px " + fontFamily;
    ctx.fillText("المثقف الصحي", cx - r - 34, cy - 34);
    ctx.fillStyle = "#f3d27a"; ctx.font = "700 34px " + fontFamily;
    ctx.fillText("نجم للرد على تساؤلاتكم", cx - r - 34, cy + 38);
    var y = headerH + 44;
    /* صندوق السؤال */
    ctx.fillStyle = "#eef4fc";
    ctx.strokeStyle = "#c9dcf5"; ctx.lineWidth = 3;
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(pad, y, maxW, qBoxH, 28); ctx.fill(); ctx.stroke(); }
    else { ctx.fillRect(pad, y, maxW, qBoxH); ctx.strokeRect(pad, y, maxW, qBoxH); }
    ctx.fillStyle = "#0a1e5e"; ctx.font = qFont;
    qLines.forEach(function (line, i) {
      ctx.fillText(line, W - pad - 24, y + 22 + 28 + i * 56);
    });
    y += qBoxH + 36;
    ctx.fillStyle = "#17233b"; ctx.font = aFont;
    aLines.forEach(function (line, i) {
      ctx.fillText(line, W - pad, y + (aSize + 22) / 2 + i * (aSize + 22));
    });
    y += aH;
    if (truncated) {
      ctx.fillStyle = "#5b6a84"; ctx.font = "700 32px " + fontFamily;
      ctx.fillText("… وباقي الإجابة في التطبيق", W - pad, y + 30);
      y += 54;
    }
    ctx.fillStyle = "#b8860b"; ctx.font = "800 32px " + fontFamily;
    ctx.fillText("المثقف الصحي — توعية صحية بالعامية المصرية", W - pad, H - 56);
    return new Promise(function (resolve) {
      if (canvas.toBlob) canvas.toBlob(resolve, "image/png");
      else resolve(null);
    });
  });
}
function shareAnswerImage(question, answerText, button) {
  var label = button && button.querySelector("span");
  var old = label ? label.textContent : "";
  if (label) label.textContent = "بيجهز…";
  function restore() { if (label) label.textContent = old; }
  buildAnswerImage(question, answerText).then(function (blob) {
    restore();
    if (!blob) { toast("مش قادر أجهز الصورة دلوقتي"); return; }
    var file = null;
    try { file = new File([blob], "المثقف-الصحي-إجابة-نجم.png", { type: "image/png" }); } catch (e) {}
    if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: "إجابة نجم — المثقف الصحي",
        text: String(question || "") }).catch(function () {});
      return;
    }
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = "المثقف-الصحي-إجابة-نجم.png";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast("نزلت الصورة، شاركها من عندك");
  }).catch(function () { restore(); toast("مش قادر أجهز الصورة دلوقتي"); });
}

function decorateBotMessage(div, html, autoSpeak, voiceClip, voiceQuestion, question) {
  div.innerHTML = '<div class="msg-name">★ نجم</div>' + html;
  var spokenText = speechTextFromHtml(html);
  /* شريط أيقونات صغير في صف واحد تحت الرسالة زي واتساب وماسنجر */
  var bar = document.createElement("div");
  bar.className = "msg-actions";
  var speakButton = null;
  if (voiceClip || voiceQuestion || (speechOutputSupported() && spokenText)) {
    speakButton = actionButton("speak", "اسمع الرد", "اسمع الرد بالصوت");
    speakButton.classList.add("speak-btn");
    speakButton.setAttribute("aria-pressed", "false");
    speakButton.addEventListener("click", function () {
      if (voiceClip) playVoiceClip(voiceClip, speakButton);
      else if (voiceQuestion) playAnswerAudio(voiceQuestion, spokenText, speakButton);
      else speakText(spokenText, speakButton);
    });
    bar.appendChild(speakButton);
    var speedButton = actionButton("speed", speechRateLabel(),
      "سرعة تشغيل الرد " + speechRateLabel() + "، دوس لتغييرها");
    speedButton.classList.add("speed-btn");
    speedButton.setAttribute("title", "سرعة الرد: " + speechRateLabel());
    speedButton.addEventListener("click", cycleSpeechRate);
    bar.appendChild(speedButton);
  }
  var sourceDetails = div.querySelector("details.msg-source");
  var sourceBody = null;
  if (sourceDetails) {
    var bodyEl = sourceDetails.querySelector(".source-body");
    sourceBody = document.createElement("div");
    sourceBody.className = "msg-source-body";
    sourceBody.hidden = true;
    sourceBody.innerHTML = bodyEl ? bodyEl.innerHTML : "";
    sourceDetails.parentNode.removeChild(sourceDetails);
    var sourceButton = actionButton("source", "المصدر", "شوف مصدر الإجابة");
    sourceButton.setAttribute("aria-expanded", "false");
    sourceButton.addEventListener("click", function () {
      sourceBody.hidden = !sourceBody.hidden;
      sourceButton.classList.toggle("open", !sourceBody.hidden);
      sourceButton.setAttribute("aria-expanded", sourceBody.hidden ? "false" : "true");
    });
    bar.appendChild(sourceButton);
  }
  if (spokenText) {
    var copyButton = actionButton("copy", "انسخ", "انسخ نص الرد");
    copyButton.addEventListener("click", function () {
      copyReplyText(cleanSpeechText(spokenText), copyButton);
    });
    bar.appendChild(copyButton);
    if (question) {
      var shareButton = actionButton("share", "شارك صورة", "شارك الإجابة كصورة");
      shareButton.classList.add("share-btn");
      shareButton.addEventListener("click", function () {
        shareAnswerImage(question, plainTextFromHtml(html), shareButton);
      });
      bar.appendChild(shareButton);
    }
  }
  if (bar.children.length) div.appendChild(bar);
  if (sourceBody) div.appendChild(sourceBody);
  if (autoSpeak && speakButton) {
    if (voiceQuestion) playAnswerAudio(voiceQuestion, spokenText, speakButton);
    else speakText(spokenText, speakButton);
  }
  return div;
}
function recognitionErrorMessage(error) {
  if (error === "not-allowed" || error === "service-not-allowed")
    return "إذن المايك مش متاح. اسمح بالمايك من إعدادات المتصفح، أو اكتب سؤالك ونجم هيرد.";
  if (error === "audio-capture")
    return "مش قادر أوصل للمايك. اتأكد إنه شغال، أو اكتب سؤالك ونجم هيرد.";
  if (error === "network")
    return "التعرف على الصوت محتاج نت. جرّب تاني أو اكتب سؤالك.";
  if (error === "no-speech")
    return "ما سمعتش سؤال واضح. دوس الميكروفون واتكلم تاني، أو اكتب سؤالك.";
  return "حصلت مشكلة في الريكورد. جرّب تاني أو اكتب سؤالك ونجم هيرد.";
}
function stopVoiceInput(sendTranscript) {
  if (!speechRecognition || !recognitionListening) return;
  recognitionShouldSend = !!sendTranscript;
  try { speechRecognition.stop(); } catch (e) {}
}
var recognitionShouldSend = true;
function toggleVoiceInput() {
  if (recognitionListening) { stopVoiceInput(true); return; }
  if (!voiceInputSupported()) {
    var message = "السؤال بالريكورد مش متاح هنا. افتح نسخة الويب في كروم على الموبايل، أو اكتب سؤالك ونجم هيرد.";
    setVoiceStatus(message, false);
    toast(message);
    updateMicButton();
    return;
  }
  stopSpeaking();
  var Ctor = recognitionConstructor();
  speechRecognition = new Ctor();
  speechRecognition.lang = "ar-EG";
  speechRecognition.continuous = false;
  speechRecognition.interimResults = true;
  speechRecognition.maxAlternatives = 1;
  recognitionFinalText = "";
  recognitionInterimText = "";
  recognitionHadError = false;
  recognitionShouldSend = true;
  var input = $("chat-input");
  if (input) input.value = "";
  speechRecognition.onstart = function () {
    recognitionListening = true;
    updateMicButton();
    setVoiceStatus("بسمعك… اتكلم بالعامية، ودوس «إيقاف» لما تخلص.", true);
  };
  speechRecognition.onresult = function (event) {
    var interim = "";
    for (var i = event.resultIndex; i < event.results.length; i++) {
      var transcript = event.results[i][0] && event.results[i][0].transcript || "";
      if (event.results[i].isFinal) recognitionFinalText += transcript;
      else interim += transcript;
    }
    recognitionInterimText = interim;
    var shown = (recognitionFinalText + interim).trim();
    if (input && shown) input.value = shown;
    if (shown) setVoiceStatus("سمعتك: «" + shown + "»", true);
  };
  speechRecognition.onerror = function (event) {
    recognitionHadError = true;
    recognitionListening = false;
    updateMicButton();
    var message = recognitionErrorMessage(event && event.error);
    setVoiceStatus(message, false);
    toast(message);
  };
  speechRecognition.onend = function () {
    var wasListening = recognitionListening;
    recognitionListening = false;
    updateMicButton();
    if (recognitionHadError) return;
    var transcript = (recognitionFinalText || recognitionInterimText || (input && input.value) || "").trim();
    if (transcript && recognitionShouldSend) {
      if (input) input.value = "";
      setVoiceStatus("وصل سؤالك، نجم بيرد عليك.", false);
      askNigm(transcript, { fromVoice: true });
    } else if (wasListening || transcript) {
      setVoiceStatus("ما سمعتش سؤال واضح. دوس الميكروفون واتكلم تاني، أو اكتب سؤالك.", false);
    }
  };
  try {
    speechRecognition.start();
  } catch (e) {
    recognitionListening = false;
    updateMicButton();
    var failMessage = recognitionErrorMessage("");
    setVoiceStatus(failMessage, false);
    toast(failMessage);
  }
}
function setupVoiceInput() {
  var mic = $("chat-mic");
  if (!mic) return;
  updateMicButton();
  mic.addEventListener("click", toggleVoiceInput);
  if (speechOutputSupported() && window.speechSynthesis.addEventListener) {
    window.speechSynthesis.addEventListener("voiceschanged", pickArabicVoice);
  }
}

/* ================= محادثة نجم ================= */
var chatStarted = false;
function addMsg(html, who, opts) {
  var box = $("chat-messages");
  var div = document.createElement("div");
  div.className = "msg " + who;
  if (who === "bot" && !(opts && opts.typing)) decorateBotMessage(div, html, !!(opts && opts.autoSpeak), opts && opts.voiceClip,
      opts && opts.voiceQuestion, opts && opts.question);
  else div.innerHTML = (who === "bot" ? '<div class="msg-name">★ نجم</div>' : "") + html;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
  return div;
}
var WAITING_TEXT = "استنى عليّا ثانية واحدة، بدوّرلك على الإجابة الموثقة";
function typingHtml() {
  return '<p class="typing" aria-label="نجم بيكتب"><span class="dot"></span><span class="dot"></span><span class="dot"></span></p>';
}
/* مؤشر «نجم بيفكر…»: لحظة قصيرة بعد السؤال عشان يبان إنه قرأ
   السؤال كله وفكر قبل ما يجاوب، من غير ما يعطل التجربة */
var THINKING_TEXT = "نجم بيفكر";
var THINKING_MS = 700;
function thinkingHtml() {
  return '<p class="typing thinking" aria-label="نجم بيفكر"><span class="thinking-text">' +
    THINKING_TEXT + '…</span><span class="dot"></span><span class="dot"></span><span class="dot"></span></p>';
}
function showReplyIn(div, r, opts) {
  if (opts && opts.fromVoice) stopSpeaking(); /* اقطع عبارة الانتظار */
  decorateBotMessage(div, r.html, !!(opts && opts.fromVoice), null, r.voiceQuestion, (opts && opts.question) || r.question);
  var box = $("chat-messages");
  if (box) box.scrollTop = box.scrollHeight;
}
/* مسار الذكاء الاصطناعي: رسالة انتظار مكتوبة (وصوت الشاب لو السؤال
   صوتي)، مزامنة فورية الأول يمكن الإجابة وصلت أونلاين، ولو لسه
   مجهول أو اختيارات اترفضت بـ«مش دي» نسأل الوسيط بأقرب إجابات
   موثقة، وأي فشل (أوفلاين/حصة/مفيش رد موثق) يقع على رد المجهول
   المحلي: تسجيل للمراجعة + الخطوط الساخنة */
function goAiPath(q, fallback, opts, typing) {
  typing.innerHTML = '<div class="msg-name">★ نجم</div>' +
    '<p class="waiting-note">' + WAITING_TEXT + "…</p>" + typingHtml();
  var box = $("chat-messages");
  if (box) box.scrollTop = box.scrollHeight;
  if (opts && opts.fromVoice) playVoiceClip(NIGM_VOICE.waiting, null);
  function show(r) { showReplyIn(typing, r, opts); }
  syncOnline(true).then(function () {
    var retry;
    try { retry = nigmReply(q); } catch (e) { retry = fallback; }
    if (retry.kind !== "unknown-health" && retry.kind !== "choice") { show(retry); return null; }
    return aiAsk(q).then(function (ai) { show(ai || fallback); });
  }).catch(function () {
    aiAsk(q).then(function (ai) { show(ai || fallback); },
                  function () { show(fallback); });
  });
}
/* عرض الاختيارات: زرار لكل موضوع + «مش دي». بعد الاختيار الأزرار
   كلها بتتعطل والمختار بيتميز، والإجابة بتظهر في رسالة جديدة.
   «مش دي» بتسجل السؤال للمراجعة وتروح لمسار الذكاء الاصطناعي */
function renderChoice(div, reply, opts) {
  div.innerHTML = '<div class="msg-name">★ نجم</div>' + reply.html;
  var wrap = document.createElement("div");
  wrap.className = "choice-actions";
  var buttons = [];
  function lock(chosen) {
    buttons.forEach(function (b) { b.disabled = true; });
    if (chosen) chosen.classList.add("selected");
  }
  reply.choices.forEach(function (choice) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "choice-btn";
    btn.textContent = choice.label;
    btn.addEventListener("click", function () {
      if (btn.disabled) return;
      lock(btn);
      stopSpeaking();
      addMsg(choice.html, "bot",
        { autoSpeak: !!(opts && opts.fromVoice), voiceQuestion: choice.voiceQuestion,
          question: reply.question });
    });
    buttons.push(btn);
    wrap.appendChild(btn);
  });
  var notThis = document.createElement("button");
  notThis.type = "button";
  notThis.className = "choice-btn not-this";
  notThis.textContent = "مش دي";
  notThis.addEventListener("click", function () {
    if (notThis.disabled) return;
    lock(notThis);
    stopSpeaking();
    var fallback = unknownHealthReply(reply.question, "");
    var typing = addMsg(typingHtml(), "bot", { typing: true });
    goAiPath(reply.question, fallback, opts, typing);
  });
  buttons.push(notThis);
  wrap.appendChild(notThis);
  div.appendChild(wrap);
  var box = $("chat-messages");
  if (box) box.scrollTop = box.scrollHeight;
  if (opts && opts.fromVoice) speakText(speechTextFromHtml(reply.html), null);
}
function askNigm(q, opts) {
  q = String(q || "").trim();
  if (!q) return;
  opts = opts || {};
  if (!opts.question) opts.question = q;
  stopSpeaking();
  addMsg((opts && opts.fromVoice ? '<div class="voice-question-label">سؤال صوتي</div>' : "") +
    "<p>" + esc(q) + "</p>", "user");
  var typing = addMsg(thinkingHtml(), "bot", { typing: true });
  setTimeout(function () {
    var reply;
    try { reply = nigmReply(q); }
    catch (e) { reply = { kind: "error", html: "<p>" + esc(UI.failureNotice) + "</p>" }; }
    if (reply.kind === "choice") { renderChoice(typing, reply, opts); return; }
    if (reply.kind !== "unknown-health") { showReplyIn(typing, reply, opts); return; }
    goAiPath(q, reply, opts, typing);
  }, THINKING_MS);
}
/* ترحيب نجم التفاعلي: النجمة تطلع من مكان الزرار العائم لوسط الشاشة
   مع فقاعة كلام، وبعدين ترجع مكانها ويظهر الشات. الحركة قصيرة
   وبتتخطى بالضغط، وبتتلغي خالص مع تقليل الحركة. */
var NIGM_INTRO_TEXT = "أهلاً، أنا نجم، مساعدك الشخصي للرد على أي سؤال يخص الصحة… الوقاية خير من العلاج";
var NIGM_INTRO_MS = 2600;
var nigmIntroActive = false;
function showChat(prefillQuestion) {
  var chat = $("chat");
  chat.hidden = false;
  chat.classList.remove("chat-closing");
  chat.classList.remove("chat-open");
  void chat.offsetWidth;
  chat.classList.add("chat-open");
  $("nigm-fab").style.display = "none";
  document.body.style.overflow = "hidden";
  if (!chatStarted) {
    chatStarted = true;
    addMsg("<p>" + esc(UI.nigm.welcome) + "</p>", "bot", { voiceClip: NIGM_VOICE.greeting });
  }
  syncOnline(); /* تحديث الإجابات وإرسال الطابور عند كل فتح للشات */
  if (prefillQuestion) askNigm(prefillQuestion);
  else setTimeout(function () { $("chat-input").focus(); }, 60);
}
function playNigmIntro(prefillQuestion) {
  nigmIntroActive = true;
  syncOnline(); /* المزامنة تبدأ أثناء الترحيب، مش بعده */
  var fab = $("nigm-fab");
  var overlay = document.createElement("div");
  overlay.id = "nigm-intro";
  overlay.setAttribute("role", "button");
  overlay.setAttribute("tabindex", "0");
  overlay.setAttribute("aria-label", NIGM_INTRO_TEXT + ". دوس في أي مكان للتخطي وفتح المحادثة");
  overlay.innerHTML =
    '<div class="nigm-intro-stage" aria-hidden="true">' +
      '<img class="nigm-intro-star" src="assets/nigm-star.jpg" alt="">' +
      '<div class="nigm-intro-bubble">' +
        "<p>أهلاً، أنا نجم، مساعدك الشخصي للرد على أي سؤال يخص الصحة…</p>" +
        "<strong>الوقاية خير من العلاج</strong>" +
      "</div>" +
      '<div class="nigm-intro-skip">دوس في أي مكان للتخطي</div>' +
    "</div>";
  document.body.appendChild(overlay);
  playVoiceClip(NIGM_VOICE.greeting, null);
  if (fab) fab.style.visibility = "hidden";
  document.body.style.overflow = "hidden";
  /* الترحيب حركة وفقاعة كلام وصوت الشاب الطبيعي؛ بيكمل بعد فتح الشات
     لحد ما يخلص، والتخطي أو سؤال جديد أو قفل الشات بيوقفه */
  var finished = false, timer = null;
  function finish(skipped) {
    if (finished) return;
    finished = true;
    if (timer) clearTimeout(timer);
    if (skipped) stopSpeaking();
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    if (fab) fab.style.visibility = "";
    nigmIntroActive = false;
    showChat(prefillQuestion);
  }
  overlay.addEventListener("click", function () { finish(true); });
  overlay.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter" || ev.key === " " || ev.key === "Escape") {
      ev.preventDefault();
      finish(true);
    }
  });
  timer = setTimeout(function () { finish(false); }, NIGM_INTRO_MS);
  try { overlay.focus({ preventScroll: true }); } catch (e) {}
}
function openChat(prefillQuestion) {
  if (nigmIntroActive) return;
  stopSpeaking();
  var chat = $("chat");
  if (chat && !chat.hidden) {
    /* الشات مفتوح أصلًا: ما نعيدش الترحيب ولا حركة الفتح */
    if (prefillQuestion) askNigm(prefillQuestion);
    return;
  }
  /* الترحيب لما المستخدم يفتح نجم بنفسه من الزرار العائم؛
     الفتح بسؤال جاهز من موضوع بيروح للشات على طول،
     وتقليل الحركة بيفتح الشات مباشرة من غير طبقة ولا صوت تلقائي */
  if (prefillQuestion || REDUCED_MOTION || typeof document === "undefined" || !document.body) {
    showChat(prefillQuestion);
    return;
  }
  playNigmIntro(prefillQuestion);
}
function closeChat() {
  stopSpeaking();
  if (recognitionListening) stopVoiceInput(false);
  var chat = $("chat");
  function finish() {
    chat.hidden = true;
    chat.classList.remove("chat-closing");
    $("nigm-fab").style.display = "";
    document.body.style.overflow = "";
  }
  if (REDUCED_MOTION || chat.hidden) { finish(); return; }
  chat.classList.add("chat-closing");
  setTimeout(finish, 220);
}

/* ================= الأحداث والتهيئة ================= */
function init() {
  applyPrefs();
  renderHome();
  /* المزامنة وفحص التحديث بعد أول عرض وفي وقت فراغ المتصفح،
     عشان ما ينافسوش فتح التطبيق على المعالج والشبكة */
  var defer = (typeof window !== "undefined" && window.requestIdleCallback)
    ? function (fn, ms) { window.requestIdleCallback(fn, { timeout: ms }); }
    : function (fn, ms) { setTimeout(fn, ms); };
  defer(function () { syncNativeNotifications(); }, 1200);
  setTimeout(maybeAskNotifyPermission, 1400);
  defer(function () { syncOnline(true); }, 2000);
  defer(function () { checkForUpdate(); }, 3500);
  /* تجهيز فهرس مطابقة نجم في الخلفية عشان أول سؤال ما يستناش بناءه */
  defer(function () { try { ensureIdf(); } catch (e) {} }, 5000);
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("online", function () { syncOnline(true); checkForUpdate(); });
    /* الرجوع للتطبيق من الخلفية: حدّث لو عدى وقت على آخر مزامنة */
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) {
        syncOnline(); syncNativeNotifications();
        if (state.view === "home") renderHome();
      }
    });
  }
  /* شاشة الدخلة */
  var splash = $("splash"), splashDone = false;
  function hideSplash() {
    if (splashDone) return; splashDone = true;
    splash.classList.add("hide");
    animateView();
    $("nigm-fab").classList.add("fab-in");
    setTimeout(function () { splash.style.display = "none"; }, 320);
  }
  /* دخلة قصيرة: الشكل زي ما هو بس ما تحجبش الشاشة الرئيسية ثانيتين */
  setTimeout(hideSplash, 900);
  splash.addEventListener("click", hideSplash);
  splash.addEventListener("keydown", hideSplash);

  document.addEventListener("click", function (ev) {
    var el = ev.target.closest ? ev.target.closest("[data-fav],[data-fav-open],[data-font],[data-theme-toggle],[data-notify],[data-notify-test],[data-notify-toggle],[data-nav],[data-section],[data-sub],[data-topic],[data-month],[data-cat],[data-rumor-toggle],[data-topics-back],[data-open-campaign],[data-week],[data-copy-topic],[data-copy-rumor],[data-copy-camp],[data-ask-nigm],[data-suggest-q],[data-article],[data-news-back]") : null;
    if (!el) return;
    var st = state.topics;
    if (el.hasAttribute("data-fav")) {
      var added = toggleFavorite(el.getAttribute("data-fav"), el.getAttribute("data-fav-id"),
        el.getAttribute("data-fav-title"), el.getAttribute("data-fav-sub"));
      toast(added ? "اتحفظ في المفضلة ★" : "اتشال من المفضلة");
      render(); return;
    }
    if (el.hasAttribute("data-fav-open")) {
      var fkind = el.getAttribute("data-fav-open"), fid = el.getAttribute("data-fav-open-id");
      if (fkind === "topic") {
        var ft = D.topics.filter(function (t) { return t.title === fid; })[0];
        if (ft) { state.view = "topics"; st.card = ft; st.prevLevel = "sections"; st.level = "card"; render(); }
      } else if (fkind === "article") {
        state.view = "news"; state.news.articleId = fid; render();
      } else if (fkind === "rumor") {
        state.view = "rumors"; state.rumors.cat = "الكل"; state.rumors.query = "";
        state.rumors.openId = fid; render();
      }
      return;
    }
    if (el.hasAttribute("data-font")) {
      setFontLevel(fontLevelIndex() + (+el.getAttribute("data-font")));
      render(); return;
    }
    if (el.hasAttribute("data-theme-toggle")) { toggleTheme(); render(); return; }
    if (el.hasAttribute("data-notify-toggle")) {
      var turningOn = !notificationsEnabled();
      setNotificationsEnabled(turningOn);
      if (turningOn) {
        var tbridge = androidNotify();
        try {
          if (tbridge && tbridge.permissionState() !== "granted") tbridge.requestPermission();
          else if (!tbridge && window.Notification && window.Notification.permission === "default")
            window.Notification.requestPermission().then(function () { render(); });
        } catch (e) {}
        toast("التنبيهات شغالة 🔔");
      } else toast("التنبيهات اتقفلت، مش هيجيلك أي إشعارات");
      render(); return;
    }
    if (el.hasAttribute("data-notify-test")) {
      var nbridge = androidNotify();
      try {
        if (nbridge && nbridge.sendTest) nbridge.sendTest();
        else if (window.Notification && window.Notification.permission === "granted")
          new window.Notification("المثقف الصحي", { body: "ده إشعار تجريبي، التنبيهات شغالة 🔔" });
      } catch (e) {}
      return;
    }
    if (el.hasAttribute("data-notify")) {
      var bridge = androidNotify();
      if (bridge) { try { bridge.requestPermission(); } catch (e) {} return; }
      if (window.Notification && window.Notification.permission === "denied") {
        toast("الإشعارات مقفولة من إعدادات المتصفح، فعّلها من هناك");
        return;
      }
      try {
        window.Notification.requestPermission().then(function (perm) {
          toast(perm === "granted" ? "اتفعّلت التنبيهات 🔔" : "تمام، تقدر تقفل التنبيهات خالص من الإعدادات");
          render();
        });
      } catch (e) { toast("تمام، تقدر تقفل التنبيهات خالص من الإعدادات"); }
      return;
    }
    if (el.hasAttribute("data-nav")) { go(el.getAttribute("data-nav")); return; }
    if (el.hasAttribute("data-article")) {
      state.news.articleId = el.getAttribute("data-article");
      renderNews(); animateView(); window.scrollTo(0, 0); return;
    }
    if (el.hasAttribute("data-news-back")) {
      stopSpeaking();
      state.news.articleId = null;
      renderNews(); animateView(); window.scrollTo(0, 0); return;
    }
    if (el.hasAttribute("data-ask-nigm")) { openChat(el.getAttribute("data-ask-nigm")); return; }
    if (el.hasAttribute("data-suggest-q")) { askNigm(el.getAttribute("data-suggest-q")); return; }
    if (el.hasAttribute("data-section")) {
      var s = D.sections[+el.getAttribute("data-section")];
      st.section = s; st.openSubs = {};
      st.level = s.kind === "world-days" ? "world" : "section";
      renderTopics(); animateView(); window.scrollTo(0, 0); return;
    }
    if (el.hasAttribute("data-sub")) {
      var sub = el.getAttribute("data-sub");
      st.openSubs[sub] = !st.openSubs[sub]; renderTopics(); return;
    }
    if (el.hasAttribute("data-topic")) {
      stopSpeaking();
      st.card = D.topics[+el.getAttribute("data-topic")];
      st.prevLevel = st.level; st.level = "card";
      renderTopics(); animateView(); window.scrollTo(0, 0); return;
    }
    if (el.hasAttribute("data-month")) { st.month = el.getAttribute("data-month"); renderTopics(); return; }
    if (el.hasAttribute("data-open-campaign")) { st.level = "campaign"; renderTopics(); animateView(); window.scrollTo(0, 0); bindCampSearch(); return; }
    if (el.hasAttribute("data-week")) {
      var key = el.getAttribute("data-week");
      st.openWeeks[key] = !st.openWeeks[key]; renderTopics(); bindCampSearch(); return;
    }
    if (el.hasAttribute("data-topics-back")) {
      stopSpeaking();
      if (st.level === "card") st.level = st.prevLevel && st.prevLevel !== "card" ? st.prevLevel : (st.section ? "section" : "sections");
      else if (st.level === "campaign") {
        st.section = D.sections.filter(function (x) { return x.title === "مبادرات رئاسية وحملات توعوية"; })[0];
        st.level = "section";
      } else st.level = "sections";
      renderTopics(); animateView(); window.scrollTo(0, 0); return;
    }
    if (el.hasAttribute("data-cat")) { state.rumors.cat = el.getAttribute("data-cat"); renderRumors(); return; }
    if (el.hasAttribute("data-rumor-toggle")) {
      var id = el.getAttribute("data-rumor-toggle");
      state.rumors.openId = state.rumors.openId === id ? null : id;
      renderRumors(); return;
    }
    if (el.hasAttribute("data-copy-topic")) {
      var t = D.topics[+el.getAttribute("data-copy-topic")], d = UI.topicsPanel.topicDetail;
      var signsLabel = t.cat === "إزاي تعمل ندوة؟" ? (d.signsLabelSeminar || "نقاط أساسية") : t.cat === "مبادرات رئاسية وحملات توعوية" ? d.signsLabelInitiatives : d.signsLabelDefault;
      var text = d.copyTemplate
        .replace("{title}", t.title).replace("{cat}", MAIN_SHORT[t.cat] || t.cat).replace("{sub}", t.sub)
        .replace("{what}", t.what).replace("{signsLabel}", signsLabel).replace("{signs}", t.signs || "")
        .replace("{preventLabel}", t.cat === "إزاي تعمل ندوة؟" ? (d.preventLabelSeminar || "اعمل إيه عمليًا؟") : t.cat === "مبادرات رئاسية وحملات توعوية" ? d.preventLabelInitiatives : d.preventLabelDefault)
        .replace("{prevent}", t.prevent || "")
        .replace("{careLabel}", t.cat === "إزاي تعمل ندوة؟" ? (d.careLabelSeminar || "خلي بالك") : t.cat === "مبادرات رئاسية وحملات توعوية" ? d.careLabelInitiatives : d.careLabelDefault)
        .replace("{care}", t.care || "").replace("{sourceName}", t.sourceName || "")
        .replace("{sourceUrl}", t.sourceUrl || "");
      copyText(text, el, d.copyDoneButton); return;
    }
    if (el.hasAttribute("data-copy-rumor")) {
      var r = D.rumors.filter(function (x) { return x.id === el.getAttribute("data-copy-rumor"); })[0];
      if (r) copyText(UI.rumorsPanel.copyTemplate
        .replace("{rumor}", r.rumor).replace("{verdictLabel}", r.verdictLabel)
        .replace("{truth}", r.truth).replace("{action}", r.action), el, UI.rumorsPanel.copyDoneButton);
      return;
    }
    if (el.hasAttribute("data-copy-camp")) {
      var m = CAMP_MESSAGES[+el.getAttribute("data-copy-camp")];
      if (m) copyText(m.copyText || m.message, el, UI.topicsPanel.campaign.copyDoneButton);
      return;
    }
  });
  function bindCampSearch() {
    var si = $("camp-search");
    if (si && !si._bound) {
      si._bound = true;
      si.addEventListener("input", function () {
        state.topics.campQuery = si.value;
        var pos = si.selectionStart;
        renderTopics(); bindCampSearch();
        var ni = $("camp-search");
        if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch (e) {} }
      });
    }
  }
  /* ربط بحث الحملة بعد أي رسم لقسم الموضوعات */
  var origRenderTopics = renderTopics;
  renderTopics = function () { origRenderTopics(); bindCampSearch(); };

  /* موجة لمس خفيفة على الكروت والأزرار */
  if (!REDUCED_MOTION) document.addEventListener("pointerdown", function (ev) {
    var el = ev.target.closest ? ev.target.closest(".tile,.hotline,.section-tile,.topic-card-btn,.chip,.copy-btn,.back-home,.back-level,#chat-send") : null;
    if (!el) return;
    var r = el.getBoundingClientRect(), size = Math.max(r.width, r.height) * 2;
    var rip = document.createElement("span");
    rip.className = "ripple";
    rip.style.width = rip.style.height = size + "px";
    rip.style.left = (ev.clientX - r.left) + "px";
    rip.style.top = (ev.clientY - r.top) + "px";
    el.appendChild(rip);
    setTimeout(function () { if (rip.parentNode) rip.parentNode.removeChild(rip); }, 600);
  });
  setupVoiceInput();
  $("nigm-fab").addEventListener("click", function () { openChat(); });
  $("chat-back").addEventListener("click", closeChat);
  $("chat-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var input = $("chat-input"), q = input.value;
    if (recognitionListening) stopVoiceInput(false);
    input.value = "";
    askNigm(q);
    input.focus();
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && !$("chat").hidden) closeChat();
  });
  /* زر رجوع الموبايل في نسخة الـAPK */
  window.__nigmBack = function () {
    if (!$("chat").hidden) { closeChat(); return true; }
    if (state.view === "news" && state.news.articleId) {
      stopSpeaking();
      state.news.articleId = null; renderNews(); window.scrollTo(0, 0); return true;
    }
    if (state.view !== "home") { go("home"); return true; }
    return false;
  };
}
if (typeof document !== "undefined" && document.getElementById("view")) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
/* للاختبار المحلي بـnode */
if (typeof module !== "undefined" && module.exports) {
  module.exports = { normalize: normalize, nigmReply: nigmReply, contentTokens: contentTokens,
    topicScoreDetail: topicScoreDetail, rumorScoreDetail: rumorScoreDetail,
    approvedMatch: approvedMatch, approvedConfident: approvedConfident,
    approvedChoiceCandidates: approvedChoiceCandidates, unknownHealthReply: unknownHealthReply,
    isHealthRelated: isHealthRelated, healthSignalLevel: healthSignalLevel, hasStrongHealthSignal: hasStrongHealthSignal, hasAnyHealthSignal: hasAnyHealthSignal, hasHealthDoubt: hasHealthDoubt, isClearlyOffTopic: isClearlyOffTopic, isOffTopicIntent: isOffTopicIntent, thinkingHtml: thinkingHtml, THINKING_MS: THINKING_MS, data: D,
    lastApprovedCands: function () { return LAST_APPROVED_CANDS; },
    syncAnswersOnline: syncAnswersOnline, flushUnknownQuestions: flushUnknownQuestions,
    syncOnline: syncOnline,
    mergeAnswers: mergeAnswers, saveUnknownQuestion: saveUnknownQuestion, NIGM_SYNC: NIGM_SYNC,
    aiAsk: aiAsk, nearestApprovedAnswers: nearestApprovedAnswers, NIGM_AI: NIGM_AI,
    campaignMessages: CAMP_MESSAGES, articles: ARTICLES, newsLinks: NEWS_LINKS, isEgyptNews: isEgyptNews,
    renderNews: renderNews, renderHome: renderHome, renderTopics: renderTopics, state: state,
    cleanSpeechText: cleanSpeechText, speechTextFromHtml: speechTextFromHtml,
    splitSpeechText: splitSpeechText, voiceInputSupported: voiceInputSupported,
    speechOutputSupported: speechOutputSupported, pickArabicVoice: pickArabicVoice, NIGM_VOICE: NIGM_VOICE, playVoiceClip: playVoiceClip,
    sha256Hex: sha256Hex, answerAudioUrl: answerAudioUrl, playAnswerAudio: playAnswerAudio, ANSWER_AUDIO: ANSWER_AUDIO,
    articleAudioUrl: articleAudioUrl, playArticleAudio: playArticleAudio,
    topicAudioId: topicAudioId, topicAudioUrl: topicAudioUrl, playTopicAudio: playTopicAudio, TOPIC_AUDIO: TOPIC_AUDIO,
    speechRate: speechRate, cycleSpeechRate: cycleSpeechRate, speakText: speakText, stopSpeaking: stopSpeaking,
    askNigm: askNigm, renderChoice: renderChoice, goAiPath: goAiPath, waitingText: WAITING_TEXT,
    openChat: openChat, nigmIntroText: NIGM_INTRO_TEXT, nigmIntroMs: NIGM_INTRO_MS,
    vaccinationSchedule: vaccinationSchedule, nextVaccination: nextVaccination,
    latestOverdueVaccination: latestOverdueVaccination, vaccinationAlert: vaccinationAlert,
    childAgeLabel: childAgeLabel, readChildren: readChildren, saveChildren: saveChildren,
    dailyCampaignMessage: dailyCampaignMessage, calculateBMI: calculateBMI,
    dueDateFromLMP: dueDateFromLMP, ovulationWindow: ovulationWindow,
    renderVaccines: renderVaccines, renderCalculators: renderCalculators,
    plainTextFromHtml: plainTextFromHtml, wrapCanvasLines: wrapCanvasLines,
    buildAnswerImage: buildAnswerImage, shareAnswerImage: shareAnswerImage,
    formatArabicDate: formatArabicDate, addMonthsClamped: addMonthsClamped,
    seminarTopicReply: seminarTopicReply, seminarTopicPhrase: seminarTopicPhrase,
    readFavorites: readFavorites, toggleFavorite: toggleFavorite, isFavorite: isFavorite,
    favBtnHtml: favBtnHtml, renderFavorites: renderFavorites, homeToolsHtml: homeToolsHtml,
    renderSettings: renderSettings, notifySettingsHtml: notifySettingsHtml,
    FONT_LEVELS: FONT_LEVELS, fontLevelIndex: fontLevelIndex, setFontLevel: setFontLevel,
    currentTheme: currentTheme, toggleTheme: toggleTheme, applyPrefs: applyPrefs,
    worldDayDateInYear: worldDayDateInYear, upcomingWorldDayAlerts: upcomingWorldDayAlerts,
    bmiAlert: bmiAlert, ovulationAlert: ovulationAlert, collectHomeAlerts: collectHomeAlerts,
    homeAlertsHtml: homeAlertsHtml, buildScheduledNotifications: buildScheduledNotifications,
    syncNativeNotifications: syncNativeNotifications, maybeAskNotifyPermission: maybeAskNotifyPermission,
    notificationsEnabled: notificationsEnabled, setNotificationsEnabled: setNotificationsEnabled, notifyToggleHtml: notifyToggleHtml,
    APP_VERSION: APP_VERSION, isNewerVersion: isNewerVersion, checkForUpdate: checkForUpdate,
    showUpdateModal: showUpdateModal, startUpdateDownload: startUpdateDownload };
}
})();

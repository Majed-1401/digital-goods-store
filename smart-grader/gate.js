// شاشة التفعيل: تُفتح الأداة بعد قبول رقم الطلب، ثم تعمل دون إنترنت ويُعاد التحقق يوميًا عند توفره.
self.SEG_GATE = (() => {
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } }, set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch { return false; } };
  let dev = get('seg_dev'); if (!dev) { dev = crypto.randomUUID(); set('seg_dev', dev); }
  let lic = null; try { lic = JSON.parse(get('seg_lic')); } catch { }
  const MSG = { not_found: 'رقم الطلب غير صحيح أو لم يُفعّل بعد. تأكد منه كما وصلك.', disabled: 'هذا الطلب موقوف. راسلنا لمعرفة السبب.', full: 'استُخدم هذا الرقم على الحد الأقصى من الأجهزة. راسلنا لنقله إلى جهازك.', slow: 'محاولات كثيرة. انتظر ربع ساعة ثم حاول.', device: 'أُزيل هذا الجهاز من الطلب. أدخل رقم الطلب من جديد.' };
  const DAY = 864e5; let done; const ready = new Promise(r => done = r);
  if (lic?.order && Date.now() - lic.at < 30 * DAY) { if (Date.now() - lic.at > DAY) SEG_RPC('seg_activate', { p_order: lic.order, p_device: dev, p_new: false }).then(r => { if (r.ok) set('seg_lic', JSON.stringify({ order: lic.order, at: Date.now() })); else if (r.reason !== 'slow') { set('seg_lic', null); set('seg_msg', r.reason); location.reload(); } }).catch(() => { }); done(); return ready; }
  const old = get('seg_msg'); set('seg_msg', null);
  document.body.classList.add('locked'); const g = document.createElement('section'); g.id = 'gate';
  g.innerHTML = `<form class="stk"><img src="logo.png" width="84" height="84" alt="شعار المصمم الرقمي"><div><h1>المصحح الذكي</h1><p>تصحيح الاختبارات الورقية بكاميرا الهاتف</p></div><label class="f"><span>رقم الطلب</span><input id="gno" autocomplete="off" autocapitalize="characters" dir="ltr" required></label><p id="gerr" role="alert"></p><button class="btn p w">تفعيل الأداة</button><p class="sm">ليس لديك رقم طلب؟ الأداة بسعر ${SEG_STORE.price} للمستخدم.</p><a class="btn w" href="${SEG_STORE.buy}" target="_blank" rel="noopener">اطلبها عبر واتساب</a></form>`;
  document.body.append(g); const f = g.querySelector('form'), er = g.querySelector('#gerr'), no = g.querySelector('#gno'), b = g.querySelector('button'); if (lic?.order) no.value = lic.order; if (old) er.textContent = MSG[old] || ''; else if (lic) er.textContent = 'مضى شهر دون اتصال. اتصل بالإنترنت وأكّد رقم طلبك.';
  f.onsubmit = async e => {
    e.preventDefault(); b.disabled = true; b.textContent = 'جارٍ التحقق'; er.textContent = '';
    try { const r = await SEG_RPC('seg_activate', { p_order: no.value, p_device: dev }); if (r.ok) { if (!set('seg_lic', JSON.stringify({ order: r.order, at: Date.now() }))) er.textContent = 'المتصفح يمنع الحفظ. أوقف التصفح الخاص ثم حاول.'; else { navigator.storage?.persist?.().catch(() => { }); g.remove(); document.body.classList.remove('locked'); done(); return; } } else er.textContent = MSG[r.reason] || 'تعذر التفعيل.'; }
    catch { er.textContent = 'تعذر الاتصال بخدمة التفعيل. تحقق من الإنترنت وحاول بعد قليل.'; }
    b.disabled = false; b.textContent = 'تفعيل الأداة';
  };
  return ready;
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });

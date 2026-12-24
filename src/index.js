// متجر المصمم الرقمي على Cloudflare: Worker + D1 + R2
const J = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
class Bad extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, enc = new TextEncoder();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const all = async (e, q, ...a) => (await e.DB.prepare(q).bind(...a).all()).results;
const one = (e, q, ...a) => e.DB.prepare(q).bind(...a).first();
const run = (e, q, ...a) => e.DB.prepare(q).bind(...a).run();
const canMail = (e) => !!(e.RESEND_API_KEY && e.MAIL_FROM);
const base = (e, req) => (e.SITE_URL || new URL(req.url).origin).replace(/\/$/, "");
const today = () => new Date(Date.now() + 108e5).toISOString().slice(0, 10); // توقيت الرياض

// مفتاح توقيع عشوائي يُنشأ مرة واحدة ويُحفظ في قاعدة البيانات
async function key(e) {
  await run(e, "insert or ignore into private values('sign',?)", hex(crypto.getRandomValues(new Uint8Array(32))));
  const { value } = await one(e, "select value from private where key='sign'");
  return crypto.subtle.importKey("raw", enc.encode(value), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
const sign = async (e, m) => hex(await crypto.subtle.sign("HMAC", await key(e), enc.encode(m)));
async function verify(e, m, s) { return /^[0-9a-f]{64}$/.test(s ?? "") && crypto.subtle.verify("HMAC", await key(e), Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16)), enc.encode(m)); }
async function same(e, a, b) { const k = await key(e); return crypto.subtle.verify("HMAC", k, await crypto.subtle.sign("HMAC", k, enc.encode(b)), enc.encode(a)); }

async function moyasar(e, path, body) {
  const r = await fetch((e.MOYASAR_API || "https://api.moyasar.com/v1") + path, { method: body ? "POST" : "GET", headers: { Authorization: "Basic " + btoa(e.MOYASAR_SECRET_KEY + ":"), "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`moyasar ${r.status} ${JSON.stringify(d)}`);
  return d;
}
async function mail(e, to, subject, html) {
  const r = await fetch(e.RESEND_API || "https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: e.MAIL_FROM, to: [to], subject, html: `<div dir="rtl" style="font:16px/1.8 Tahoma,sans-serif">${html}</div>` }) });
  if (!r.ok) throw new Error(`mail ${r.status} ${await r.text()}`);
}
const coupon = (e, code) => one(e, "select percent from coupons c where code=? and active=1 and (expires_on is null or expires_on>=?) and (max_uses is null or max_uses>(select count(*) from orders o where o.coupon=c.code and o.status='paid'))", String(code).trim().toUpperCase(), today());

// يقرأ الطلب، وإن كان معلقًا يتحقق من الفاتورة لدى ميسر مباشرة
async function settle(e, token, site) {
  const get = () => one(e, "select * from orders where token=?", token);
  let o = await get();
  if (!o) return null;
  if (o.status === "pending" && o.invoice_id) {
    const v = await moyasar(e, `/invoices/${encodeURIComponent(o.invoice_id)}`);
    if (v.status === "paid" && v.amount === o.total_h && v.currency === "SAR") { await run(e, "update orders set status='paid',paid_at=? where id=? and status='pending'", Date.now(), o.id); o = await get(); }
  }
  if (o.status === "paid" && !o.mailed_at && canMail(e) && await one(e, "update orders set mailed_at=? where id=? and mailed_at is null returning id", Date.now(), o.id)) {
    try { await mail(e, o.email, `ملفاتك جاهزة، طلب رقم ${o.id}`, `<p>أهلًا ${esc(o.name)}،</p><p>تم استلام دفعتك، وملفاتك جاهزة للتحميل.</p><p><a href="${site}/?order=${token}">افتح صفحة التحميل</a></p><p>الرابط خاص بك، فلا تشاركه.</p>`); o = await get(); }
    catch (x) { console.error(String(x)); await run(e, "update orders set mailed_at=null where id=?", o.id); }
  }
  return o;
}

async function shop(e, req, url, action) {
  const site = base(e, req);
  if (action === "catalog") {
    const [p, s] = [await all(e, "select p.*,exists(select 1 from product_files f where f.product_id=p.id) ready from products p where active=1 order by sort,id"), await all(e, "select * from settings")];
    return J({ mail: canMail(e), settings: Object.fromEntries(s.map((x) => [x.key, x.value])), products: p.map((x) => ({ id: x.id, t: x.title, cat: x.category, price: x.price_h / 100, old: (x.old_h || 0) / 100, fmt: JSON.parse(x.formats), inc: JSON.parse(x.includes), img: x.image, preview: x.preview_url, best: !!x.best, fresh: !!x.fresh, ready: !!x.ready })) });
  }
  if (action === "paid") { const t = url.searchParams.get("order") ?? ""; if (UUID.test(t)) await settle(e, t, site); return J({ ok: true }); }
  if (action === "file") {
    const id = url.searchParams.get("id") ?? "", exp = url.searchParams.get("e") ?? "";
    if (!(+exp > Date.now()) || !await verify(e, `file:${id}:${exp}`, url.searchParams.get("s"))) throw new Bad("انتهت صلاحية الرابط، عد إلى صفحة الطلب", 403);
    const f = await one(e, "select name from product_files where id=?", id), obj = f && await e.FILES.get("files/" + id);
    if (!obj) throw new Bad("الملف غير موجود", 404);
    return new Response(obj.body, { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(obj.size), "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16))}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }
  if (req.method !== "POST") throw new Bad("غير موجود", 404);
  const b = await req.json().catch(() => ({}));
  if (action === "coupon") return J({ percent: (await coupon(e, b.code ?? ""))?.percent ?? null });
  if (action === "checkout") {
    const ids = [...new Set((Array.isArray(b.items) ? b.items : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))], name = String(b.name ?? "").trim(), email = String(b.email ?? "").trim().toLowerCase();
    if (!ids.length || ids.length > 50) throw new Bad("السلة فارغة");
    if (name.length < 2 || name.length > 100) throw new Bad("اكتب الاسم");
    if (email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Bad("البريد غير صحيح");
    if ((await one(e, "select count(*) n from orders where email=? and status='pending' and created_at>?", email, Date.now() - 36e5)).n >= 10) throw new Bad("محاولات كثيرة، حاول بعد ساعة", 429);
    const ps = await all(e, `select id,title,price_h from products p where active=1 and id in(${ids.map(() => "?")}) and exists(select 1 from product_files f where f.product_id=p.id)`, ...ids);
    if (ps.length !== ids.length) throw new Bad("أحد المنتجات لم يعد متاحًا، حدّث السلة");
    const code = String(b.coupon ?? "").trim().toUpperCase() || null, c = code && await coupon(e, code);
    if (code && !c) throw new Bad("كود الخصم غير صحيح أو منتهٍ");
    const sub = ps.reduce((a, p) => a + p.price_h, 0), disc = c ? Math.round(sub * c.percent / 100) : 0, total = Math.max(100, sub - disc), token = crypto.randomUUID();
    await e.DB.batch([e.DB.prepare("insert into orders(token,name,email,total_h,discount_h,coupon,created_at) values(?,?,?,?,?,?,?)").bind(token, name, email, total, disc, code, Date.now()),
      ...ps.map((p) => e.DB.prepare("insert into order_items(order_id,product_id,title,price_h) select id,?,?,? from orders where token=?").bind(p.id, p.title, p.price_h, token))]);
    const { id } = await one(e, "select id from orders where token=?", token);
    const v = await moyasar(e, "/invoices", { amount: total, currency: "SAR", description: `طلب رقم ${id} من المصمم الرقمي`, callback_url: `${site}/api/paid?order=${token}`, success_url: `${site}/?order=${token}`, back_url: `${site}/#cart`, metadata: { order_id: String(id) } });
    if (!/^https?:\/\//.test(v.url ?? "")) throw new Error("invoice without url");
    const pay = v.url.replace(/^http:\/\/(checkout\.moyasar\.com)/, "https://$1");
    await run(e, "update orders set invoice_id=?,pay_url=? where id=?", v.id, pay, id);
    return J({ url: pay, id, token });
  }
  if (action === "recover") {
    if (!canMail(e)) throw new Bad("الإرسال بالبريد غير مفعّل، تواصل معنا");
    const em = String(b.email ?? "").trim().toLowerCase();
    if (!await one(e, "select 1 x from orders where email=? and mailed_at>?", em, Date.now() - 3e5)) {
      const l = await all(e, "update orders set mailed_at=? where email=? and status='paid' returning id,token", Date.now(), em);
      if (l.length) await mail(e, em, "روابط طلباتك في المصمم الرقمي", l.map((o) => `<p><a href="${site}/?order=${o.token}">طلب رقم ${o.id}</a></p>`).join(""));
    }
    return J({ ok: true });
  }
  if (!UUID.test(b.token ?? "")) throw new Bad("رابط الطلب غير صحيح", 404);
  if (action === "order") {
    const o = await settle(e, b.token, site);
    if (!o) throw new Bad("الطلب غير موجود", 404);
    const it = await all(e, 'select product_id id,title t,max(0,10-downloads) "left" from order_items where order_id=?', o.id);
    const fs = o.status === "paid" ? await all(e, "select f.id,f.name,f.product_id p from product_files f join order_items i on i.product_id=f.product_id where i.order_id=? order by f.created_at", o.id) : [];
    return J({ id: o.id, status: o.status, total_h: o.total_h, pay_url: o.pay_url, mailed: !!o.mailed_at, items: it.map((i) => ({ ...i, files: fs.filter((f) => f.p === i.id).map(({ id, name }) => ({ id, name })) })) });
  }
  if (action === "download") {
    const f = await one(e, "select f.id,i.order_id o,i.product_id p from product_files f join order_items i on i.product_id=f.product_id join orders o on o.id=i.order_id where f.id=? and o.token=? and o.status='paid'", String(b.file ?? ""), b.token);
    if (!f) throw new Bad("الملف غير متاح لهذا الطلب", 403);
    if (!await one(e, "update order_items set downloads=downloads+1 where order_id=? and product_id=? and downloads<10 returning downloads", f.o, f.p)) throw new Bad("بلغت حد التحميل، تواصل معنا", 403);
    const exp = Date.now() + 3e5;
    return J({ url: `/api/file?id=${f.id}&e=${exp}&s=${await sign(e, `file:${f.id}:${exp}`)}` });
  }
  throw new Bad("غير موجود", 404);
}

async function admin(e, req, url, action) {
  if (req.method !== "POST") throw new Bad("غير موجود", 404);
  if (action === "login") {
    if (!e.ADMIN_PASSWORD || e.ADMIN_PASSWORD.length < 12) throw new Bad("عيّن ADMIN_PASSWORD من 12 حرفًا على الأقل في إعدادات Cloudflare", 503);
    const ip = req.headers.get("CF-Connecting-IP") ?? "local", b = await req.json().catch(() => ({}));
    await run(e, "delete from login_tries where at<?", Date.now() - 9e5);
    if ((await one(e, "select count(*) n from login_tries where ip=?", ip)).n >= 8) throw new Bad("محاولات كثيرة، حاول بعد 15 دقيقة", 429);
    if (!await same(e, String(b.password ?? ""), e.ADMIN_PASSWORD)) { await run(e, "insert into login_tries values(?,?)", ip, Date.now()); throw new Bad("كلمة المرور غير صحيحة", 401); }
    const exp = Date.now() + 432e5;
    return J({ token: `${exp}.${await sign(e, `admin:${exp}:${e.ADMIN_PASSWORD}`)}` });
  }
  const [exp, sig] = (req.headers.get("Authorization") ?? "").replace("Bearer ", "").split(".");
  if (!(+exp > Date.now()) || !await verify(e, `admin:${exp}:${e.ADMIN_PASSWORD}`, sig)) throw new Bad("سجّل الدخول من جديد", 401);
  if (action === "upload") {
    const kind = url.searchParams.get("kind"), id = crypto.randomUUID(), size = +(req.headers.get("Content-Length") ?? 0);
    if (!req.body || !size) throw new Bad("الملف فارغ");
    if (kind === "image") {
      const type = req.headers.get("Content-Type") ?? "";
      if (!/^image\/(png|jpeg|webp)$/.test(type)) throw new Bad("الصورة يجب أن تكون PNG أو JPG أو WebP");
      await e.FILES.put("images/" + id, req.body, { httpMetadata: { contentType: type } });
      return J({ url: "/media/" + id });
    }
    const pid = +url.searchParams.get("product"), name = (url.searchParams.get("name") ?? "").slice(0, 200);
    if (!name || !await one(e, "select id from products where id=?", pid)) throw new Bad("المنتج غير موجود");
    await e.FILES.put("files/" + id, req.body);
    await run(e, "insert into product_files values(?,?,?,?,?)", id, pid, name, size, Date.now());
    return J({ ok: true });
  }
  // ينقل ملفًا مشاركًا من Google Drive إلى R2. المعرّف ثابت لكل ملف ومنتج، فلا يتكرر عند إعادة المحاولة
  if (action === "import") {
    const b = await req.json().catch(() => ({})), src = String(b.drive ?? ""), pid = +b.product;
    if (!/^[\w-]{20,60}$/.test(src)) throw new Bad("معرّف ملف Drive غير صحيح");
    const p = await one(e, "select title from products where id=?", pid);
    if (!p) throw new Bad("المنتج غير موجود");
    const h = hex(await crypto.subtle.digest("SHA-256", enc.encode(`${pid}:${src}`))), id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
    if (await one(e, "select id from product_files where id=?", id)) return J({ ok: true, skipped: true });
    const d = await fetch(`${e.DRIVE || "https://drive.usercontent.google.com"}/download?id=${src}&export=download&confirm=t`);
    const cd = d.headers.get("Content-Disposition") ?? "", ext = (decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/i) ?? cd.match(/filename="([^"]+)"/i))?.[1].replace(/%(?![0-9a-f]{2})/gi, "%25") ?? "").match(/\.(pdf|docx?|pptx?|xlsx?|zip)$/i) ?? [])[1]?.toLowerCase();
    if (!d.ok || !ext) { await d.body?.cancel(); throw new Bad("تعذر تنزيل الملف من Drive، تأكد أنه مشارك لمن لديه الرابط", 502); }
    const len = +(d.headers.get("Content-Length") ?? 0), body = len ? d.body : await d.arrayBuffer(), size = len || body.byteLength;
    if (!size) throw new Bad("الملف فارغ", 502);
    await e.FILES.put("files/" + id, body);
    const name = `${p.title}${b.label ? " - " + String(b.label) : ""}`.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 180) + "." + ext;
    await run(e, "insert or ignore into product_files values(?,?,?,?,?)", id, pid, name, size, Date.now());
    return J({ ok: true, name });
  }
  if (action === "data") {
    const r = new Date(Date.now() + 108e5), month = Date.UTC(r.getUTCFullYear(), r.getUTCMonth(), 1) - 108e5;
    const fs = await all(e, "select * from product_files order by created_at"), sold = await all(e, "select product_id p,count(*) n from order_items i join orders o on o.id=i.order_id where o.status='paid' group by 1");
    return J({
      products: (await all(e, "select * from products order by sort,id")).map((p) => ({ ...p, price: p.price_h / 100, old_price: p.old_h ? p.old_h / 100 : null, formats: JSON.parse(p.formats), includes: JSON.parse(p.includes), files: fs.filter((f) => f.product_id === p.id), sold: sold.find((s) => s.p === p.id)?.n ?? 0 })),
      orders: await all(e, "select id,status,name,email,total_h,coupon,created_at,(select group_concat(title,'، ') from order_items i where i.order_id=o.id) items from orders o order by id desc limit 300"),
      stats: await one(e, "select coalesce(sum(total_h),0) all_h,count(*) n,coalesce(sum(case when paid_at>=? then total_h end),0) month_h from orders where status='paid'", month),
      coupons: await all(e, "select * from coupons order by code"), settings: Object.fromEntries((await all(e, "select * from settings")).map((s) => [s.key, s.value])) });
  }
  if (action !== "save") throw new Bad("غير موجود", 404);
  const { kind, data: d = {} } = await req.json().catch(() => ({}));
  if (kind === "product") {
    const h = Math.round(+d.price * 100), o = d.old_price ? Math.round(+d.old_price * 100) : null, u = d.preview_url || null;
    if (!d.title?.trim() || !(h >= 100) || (u && !/^https:\/\//.test(u))) throw new Bad("تحقق من الاسم والسعر ورابط المعاينة");
    const v = [d.title.trim(), String(d.category), h, o, JSON.stringify(d.formats ?? []), JSON.stringify(d.includes ?? []), String(d.image ?? ""), u, +!!d.best, +!!d.fresh, +!!d.active];
    return J(d.id ? await one(e, "update products set title=?,category=?,price_h=?,old_h=?,formats=?,includes=?,image=?,preview_url=?,best=?,fresh=?,active=? where id=? returning id", ...v, d.id)
      : await one(e, "insert into products(title,category,price_h,old_h,formats,includes,image,preview_url,best,fresh,active) values(?,?,?,?,?,?,?,?,?,?,?) returning id", ...v));
  }
  if (kind === "file_delete") { await run(e, "delete from product_files where id=?", d.id); await e.FILES.delete("files/" + d.id); }
  else if (kind === "coupon") {
    if (!/^[A-Z0-9]{3,20}$/.test(d.code ?? "") || !(d.percent >= 1 && d.percent <= 90)) throw new Bad("تحقق من الكود والنسبة");
    await run(e, "insert into coupons values(?,?,?,?,?) on conflict(code) do update set percent=excluded.percent,active=excluded.active,expires_on=excluded.expires_on,max_uses=excluded.max_uses", d.code, Math.round(d.percent), +!!d.active, d.expires_on || null, d.max_uses || null);
  } else if (kind === "refunded") await run(e, "update orders set status='refunded' where id=? and status='paid'", d.id);
  else if (kind === "settings") await e.DB.batch(Object.entries(d).map(([k, v]) => e.DB.prepare("insert into settings values(?,?) on conflict(key) do update set value=excluded.value").bind(k, String(v))));
  else throw new Bad("غير موجود", 404);
  return J({ ok: true });
}

export default {
  async fetch(req, e) {
    const url = new URL(req.url), p = url.pathname.split("/").filter(Boolean);
    try {
      if (p[0] === "media" && UUID.test(p[1] ?? "")) {
        const o = await e.FILES.get("images/" + p[1]);
        return o ? new Response(o.body, { headers: { "Content-Type": o.httpMetadata.contentType, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } }) : new Response(null, { status: 404 });
      }
      if (p[0] !== "api") return e.ASSETS.fetch(req);
      return p[1] === "admin" ? await admin(e, req, url, p[2]) : await shop(e, req, url, p[1]);
    } catch (x) {
      if (x instanceof Bad) return J({ error: x.message }, x.status);
      console.error(String(x?.stack ?? x)); return J({ error: "تعذر إكمال العملية، حاول بعد قليل" }, 500);
    }
  },
};

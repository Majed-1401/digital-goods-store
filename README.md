# متجر المصمم الرقمي على Cloudflare

Worker للخادم، وD1 لقاعدة البيانات، وR2 للملفات. لوحة التحكم: `/admin.html`

## النشر من الكمبيوتر (يتطلب Node.js)
1. `npm install` ثم `npx wrangler login`
2. فعّل R2 من لوحة Cloudflare، ثم أنشئ المخزن: `npx wrangler r2 bucket create digital-designer-files`
3. أنشئ قاعدة البيانات: `npx wrangler d1 create digital-designer-store` وأضف `database_id` الناتج إلى `wrangler.jsonc`
4. `npm run deploy`
5. أضف الأسرار:
   - `npx wrangler secret put ADMIN_PASSWORD` كلمة مرور قوية، 12 حرفًا على الأقل
   - `npx wrangler secret put MOYASAR_SECRET_KEY` ابدأ بالمفتاح التجريبي
   - اختياري للبريد: `RESEND_API_KEY` و`MAIL_FROM`
   - عند ربط نطاقك: `SITE_URL` مثل https://example.com
6. ارفع ملفات البيع من لوحة التحكم، ثم جرّب شراءً كاملًا قبل وضع المفتاح الحقيقي.

لا تكتب أي مفتاح سري داخل الملفات أو المحادثات. حد حجم رفع الملف الواحد في خطة Cloudflare المجانية نحو 100 ميجابايت.

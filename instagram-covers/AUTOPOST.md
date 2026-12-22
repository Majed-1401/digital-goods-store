# Daily autopost recipe (المصمم الرقمي — Instagram digitaldesigner.1)
- Instagram account id (Windsor): 17841480378621265, connector `instagram`.
- Only REELS (create_video_post, share_to_feed=true) succeed; image/carousel posts are rejected ("Application request limit reached"). Never retry a rejected post; report it.
- Public file URLs: https://raw.githubusercontent.com/Majed-1401/digital-goods-store/instagram-covers/instagram-covers/<path>
- Source: Google Drive folder 1b_ASzdnrOihapV_8ZhScU6GRkttyCBTC ("ملفات المعاينة", watermarked preview PDFs, safe to publish). Skip titles already in posted.json.
- Reel recipe: pdftoppm -r 140 -png -f 1 -l 5 preview.pdf p ; fill tools/reel-frame.html ({{TITLE}}, {{PAGE_IMAGE_PATH}}) -> screenshot 1080x1920 with tools/shot.js (Playwright) ; ffmpeg zoompan+xfade, 5 frames x 3s, silent AAC track, libx264 yuv420p 1080x1920 ~14s -> reels/reel-N.mp4 ; commit, push branch instagram-covers ; post.
- Caption format: "معاينة: <اسم المنتج> | المصمم الرقمي ✨ / وصف سطر / ملف Word قابل للتعديل، يصلك فور الدفع ⚡ / 🔗 رابط الطلب في البايو / hashtags (#المصمم_الرقمي #ملفات_مدرسية #معلمين #ريلز + 1-2 خاصة بالمنتج)". No prices.
- After posting append the product to posted.json and push.
- Font: reel frames use Tajawal ExtraBold (tools/Tajawal-ExtraBold.ttf, loaded by reel-frame.html via @font-face). Copy the font next to the html before running shot.js. For landscape PDF pages (e.g. 1867x1050) use width:980px;height:auto;top:50%;transform:translate(-50%,-45%) on .p instead of height:1180px.

## TikTok (added 2026-12-22)
- After the Instagram post succeeds, post the SAME reel to TikTok: connector `tiktok_organic`, account `_000USrH9OI9rpMfrfiqjrUL7hgMPU6qmUeX` (ملتقى التعليم), action `tiktok_organic_create_video_post`, same raw.githubusercontent.com video_url, caption = the Instagram caption (Arabic, no prices).
- TikTok only downloads from domains verified for Windsor's app and the account needs the "TikTok Organic v2" publishing sign-in. If TikTok refuses the URL or the post, do NOT retry and do NOT use another host; just report it. A TikTok failure never blocks the Instagram post or the posted.json update.

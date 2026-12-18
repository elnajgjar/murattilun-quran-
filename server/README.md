# سيرفر مرتلون قرآن (على Cloudflare)

بيشغّل: مكتبة الستايلات، الرسالة الترحيبية، وترجمات/تلاوات Quran.com.
محتاج: Node.js وحساب Cloudflare (مجاني يكفي).

## النشر (مرة واحدة)
افتح Terminal جوه فولدر `server` وشغّل بالترتيب:

1. `npm install`
2. `npx wrangler login`
3. `npx wrangler d1 create murattilun-db`
   انسخ الـ `database_id` اللي بيطلع وحطه في `wrangler.jsonc` مكان `PUT-YOUR-D1-ID-HERE`.
4. `npx wrangler r2 bucket create murattilun-files`
5. `npx wrangler d1 execute murattilun-db --remote --file=schema.sql`
6. `npx wrangler secret put ADMIN_TOKEN`  (اكتب كلمة سر طويلة من عندك، دي لتغيير الرسالة الترحيبية بس)
7. `npx wrangler deploy`

هيطلعلك عنوان شبه `https://murattilun-server.اسمك.workers.dev`.

## توصيله بالبرنامج
حط العنوان ده في ملف `custom/server_url.txt` (سطر واحد، من غير / في الآخر) وارفعه على GitHub، والبناء الجاي هيستخدمه.

## تغيير الرسالة الترحيبية
```
curl -X PUT https://عنوانك/homepage-message -H "authorization: Bearer كلمة_السر" -H "content-type: application/json" -d '{"enabled":true,"title":"العنوان","description":"النص"}'
```

## قفل النشر في المكتبة
غيّر `PUBLISHING_ENABLED` لـ `"false"` في `wrangler.jsonc` وأعد `npx wrangler deploy`.

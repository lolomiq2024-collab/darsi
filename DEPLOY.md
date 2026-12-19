# النشر — دَرْسي

## 1) الخادم على Render
1. أنشئ حسابًا على render.com واربطه بحساب GitHub.
2. New → Blueprint → اختر هذا المستودع. يقرأ Render الملف `render.yaml` تلقائيًا.
3. أدخل القيم السرية عندما يطلبها: `AI_API_KEY` (و`YOUTUBE_API_KEY` اختياري).
4. بعد النشر انسخ العنوان (مثل `https://darsi-api.onrender.com`) وجرّب `/api/health`.

ملاحظة: الخطة المجانية تُوقف الخادم عند الخمول (أول طلب يتأخر نحو 30 ثانية)، وذاكرتها 512MB قد لا تكفي لملفات PDF الكبيرة جدًا.

## 2) ملف APK
1. عدّل `EXPO_PUBLIC_API_BASE_URL` في `eas.json` إلى عنوان Render الفعلي.
2. نفّذ:
   ```
   npm install -g eas-cli
   eas login
   eas init
   eas build -p android --profile apk
   ```
3. عند الانتهاء يعطيك EAS رابط تحميل APK لتوزيعه.

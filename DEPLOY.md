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

## بناء APK عبر GitHub Actions (من الهاتف، بدون حساب Expo)
1. في المستودع: Actions ← Build Android APK ← Run workflow ← Run workflow.
2. انتظر 15–30 دقيقة حتى يظهر علامة ✓ خضراء.
3. افتح Releases في صفحة المستودع الرئيسية، ونزّل `darsi.apk` من أحدث إصدار.
ملاحظة: الـAPK مُوقَّع بمفتاح تجريبي (مناسب للتوزيع المباشر، وغير مناسب لمتجر Play).

## بديل مجاني بذاكرة أكبر: Hugging Face Spaces
1. أنشئ حسابًا على huggingface.co ثم Space جديدًا: SDK = Docker (Blank)، الحجم CPU basic (مجاني).
2. في Settings ← Variables and secrets أضف: `AI_API_KEY` (Secret) و`AI_API_URL` و`AI_MODEL` (Variables).
3. أنشئ Access Token بصلاحية Write (Settings ← Access Tokens).
4. في GitHub: Settings ← Secrets and variables ← Actions، أضف `HF_TOKEN` (الرمز) و`HF_SPACE` (بالشكل `username/space-name`).
5. شغّل Actions ← Sync to Hugging Face Space. عنوان الخادم: `https://username-space-name.hf.space`.

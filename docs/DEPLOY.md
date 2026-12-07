# نشر المشروع (بورتفوليو)

## المتطلبات

- PHP 8.2+ مع امتدادات `sqlite3`, `mbstring`, `openssl`
- Node 20+
- Composer

## API (Laravel)

1. انسخ `apps/api/.env.example` إلى `.env` واضبط `APP_KEY` (`php artisan key:generate`).
2. استخدم SQLite (افتراضي) أو غيّر `DB_*` لـ PostgreSQL عند توفر `pdo_pgsql`.
3. بعد النشر:

```bash
cd apps/api
composer install --no-dev --optimize-autoloader
php artisan migrate --force
php artisan db:seed --force
php artisan config:cache
php artisan route:cache
```

4. اجعل `public/` جذر الويب، أو شغّل `php artisan serve` للتجربة.
5. ضبط `APP_URL` على عنوان الـ API العام (مثلاً `https://api.example.com`).

## الواجهة (Next.js)

```bash
cd appoint
npm ci
npm run build --workspace=web
```

متغيرات البيئة عند البناء/التشغيل (`apps/web`):

```env
NEXT_PUBLIC_USE_CLINIC_API=1
API_URL=https://api.example.com
```

على **Vercel**: أضف `API_URL` و `NEXT_PUBLIC_USE_CLINIC_API=1`، وفعّل إعادة كتابة `/api/*` عبر `next.config.ts` (موجودة — تتطلب `API_URL`).

## تحديث بيانات العرض

```bash
cd apps/web && npx tsx scripts/export-clinic-state.ts
cd ../api && php artisan clinic:import-demo --force
```

## اختبارات قبل النشر

```bash
cd apps/api && php artisan test --filter=ClinicApiTest
```

## قائمة عرض فيديو البورتفوليو (اقتراح)

1. الصفحة الرئيسية AR/EN والخدمات العامة.
2. دخول موظف استقبال → تقويم → حجز موعد.
3. تأكيد موعد pending → checked_in.
4. إدارة مريض + مطالبة/ولي أمر.
5. لوحة المدير: مستخدمون أو إعدادات (اختياري).

## خارج نطاق هذا المستودع (لاحقاً)

- PostgreSQL + مخطط Wave 1 الكامل (41 جدول).
- Laravel Sanctum + Queue للبريد الحقيقي.
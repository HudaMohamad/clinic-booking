# تسليم العمل — Dental Clinic (Wave 1)

**آخر تحديث:** 6 ديسمبر 2026  
**الحالة:** **جاهز للبورتفوليو** (مسار API snapshot مكتمل)  
**OpenAPI:** **0.6.0** — **~70 مسار API**  
**الوثيقة الكاملة (130 endpoint + PostgreSQL):** مؤجّلة — انظر [ما لم يُنفَّذ](#ما-لم-يُنفَّذ-post-portfolio)

---

## الهدف

نظام عيادة أسنان Wave 1 — واجهة ثنائية اللغة + باك اند Laravel يخزّن حالة العيادة ويقدّم REST مطابقاً لمنطق `db.ts`.

---

## أين المشروع الآن؟

| الجزء | المسار | الحالة |
|--------|--------|--------|
| الواجهة | `apps/web` | Wave 1 ~95% — **كل mutators الرئيسية مربوطة بالـ API** |
| باك اند | `apps/api` | **~70 route** — domain + mutation + extended |
| بيانات العرض | `storage/app/demo/clinic-state.json` | seed + `clinic:import-demo` |
| قاعدة البيانات | SQLite | snapshot + `api_sessions` |
| تشغيل | `README.md` | محلي |
| نشر | `docs/DEPLOY.md` | **جديد** — خطوات API + Vercel |

---

## المرحلة 7 — إغلاق المتبقي (هذه الجلسة)

1. **`ClinicExtendedService`** — مستخدمون، أدوار، كتالوج، قوالب، تكملة الجداول:
   - `GET/POST /users`, invite, patch, status, reset-password, manager
   - `GET/POST /roles/matrix`
   - `POST /catalog/services|categories|packages|discounts`
   - `GET/POST /templates`
   - `GET /schedules/overview`, flag appointments, assistants, dentist services
   - `POST /staff/specializations`

2. **Controllers:** `UserController`, `RoleController`, `TemplateController` + توسيع Catalog/Schedule/Staff.

3. **الواجهة:** ربط `users`, `catalog`, `settings.templates`, `roles`, بقية `schedules` و `staff.addSpecialization`.

4. **لا حاجة لـ `NEXT_PUBLIC_CLINIC_STATE_PUSH`** للشاشات الإدارية بعد هذه المرحلة (يبقى للطوارئ فقط).

5. **اختبارات:** `test_users_catalog_and_roles` — **5 tests / 52+ assertions — ناجحة**.

---

## مسارات API (مجموعات — ~70)

| المجال | أمثلة |
|--------|--------|
| صحة / عام | `health`, `public/*`, `openapi.json` |
| هوية | `auth/*` |
| حالة | `clinic-state`, `dashboard`, `audit-logs` |
| مرضى / بحث | `patients/*`, `reset-no-show` |
| مواعيد | `appointments/*`, `slots`, `holds` |
| إشعارات | `notifications/*` |
| موظفون | `staff/*`, `specializations` |
| جداول | `schedules/*` (overview, dentists, exceptions, flag, assistants, services) |
| طوابير | `waiting-list`, `claims`, `guardians/*` |
| كتالوج | `catalog`, `catalog/services`, … |
| إعدادات | `settings`, `templates` |
| إدارة | `users/*`, `roles/matrix` |

التفاصيل في `routes/api.php`.

---

## تشغيل محلي

```bash
cd appoint/apps/api
php artisan migrate --force && php artisan db:seed --force
php artisan serve --host=127.0.0.1 --port=3001

cd appoint && npm run dev --workspace=web
```

`apps/web/.env.local`:

```env
NEXT_PUBLIC_USE_CLINIC_API=1
API_URL=http://127.0.0.1:3001
```

**حسابات الدخول التجريبية:** انظر [`ai/demo-users.md`](demo-users.md) (إيميل + كلمة المرور لكل مستخدم).

```bash
cd appoint/apps/api && php artisan test --filter=ClinicApiTest
```

---

## ما لم يُنفَّذ (post-portfolio)

- PostgreSQL + 41 جدول + migrations Wave 1 الكاملة
- Laravel Sanctum رسمي بدل جلسات demo
- Queue workers + SMTP حقيقي (الـ deliveries حالياً `queued` في الـ snapshot)
- تغطية 100% من الـ 130 endpoint في الوثيقة (الباقي تفاصيل إنتاج)

---

## قرارات

- **مصدر الحقيقة:** الخادم + `reloadClinicStateFromServer` بعد كل كتابة.
- **`PUT clinic-state`:** للاستيراد/تصحيح فقط؛ ليس مسار التشغيل اليومي.
- **البورتفوليو:** راجع `docs/DEPLOY.md` + سجل فيديو قصير (قائمة في نفس الملف).

---

## تاريخ المراحل (مرجع)

| # | تقريباً | محتوى |
|---|---------|--------|
| 1 | 10% | P0 health, SQLite |
| 2 | +18% | clinic-state, auth |
| 3 | +10% | public, dashboard |
| 4 | +20% | domain read |
| 5 | +20% | book, patients write |
| 6 | +20% | staff, schedules, guardians |
| 7 | إغلاق | users, catalog, roles, templates, deploy doc |
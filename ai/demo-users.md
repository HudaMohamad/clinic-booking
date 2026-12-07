# حسابات تجريبية — تسجيل الدخول

**رابط الدخول:** http://localhost:3000/ar/login (أو `/en/login`)

**كلمة المرور الافتراضية** لجميع الحسابات النشطة أدناه: **`ClinicStaff1`**

المصدر: `apps/web/src/lib/api/seed.ts`

---

## مسموح لهم بالدخول

| # | الدور | الاسم | البريد الإلكتروني | كلمة المرور | التوجيه بعد الدخول |
|---|--------|--------|-------------------|-------------|---------------------|
| 1 | مدير | مدير العيادة | `admin@clinic.local` | `ClinicStaff1` | `/dashboard` |
| 2 | استقبال | موظفة الاستقبال | `reception@clinic.local` | `ClinicStaff1` | `/reception/calendar` |
| 3 | طبيبة أسنان | مايا حداد | `maya@clinic.local` | `ClinicStaff1` | `/dashboard` |
| 4 | طبيب أسنان | ليث ناصر | `laith@clinic.local` | `ClinicStaff1` | `/dashboard` |
| 5 | طبيبة أسنان | رنا صالح | `rana@clinic.local` | `ClinicStaff1` | `/dashboard` |
| 6 | محاسب | محاسب العيادة | `accountant@clinic.local` | `ClinicStaff1` | `/dashboard` |
| 7 | مساعدة | مساعدة الطبيبة | `assistant@clinic.local` | `ClinicStaff1` | `/reception/calendar` |
| 8 | مريض | منى خليل | `mona@clinic.local` | `ClinicStaff1` | `/portal` |
| 9 | مريض | سارة كرم | `sara@clinic.local` | `ClinicStaff1` | `/portal` |
| 10 | مريض | سامر نصور | `samer@clinic.local` | `ClinicStaff1` | `/portal` |
| 11 | مريض | مستخدم جديد (بريد غير مُفعَّل) | `unverified@clinic.local` | `ClinicStaff1` | `/portal` (قد تُقيَّد بعض خدمات البوابة) |

---

## غير مسموح بالدخول (في البيانات التجريبية)

| الاسم | البريد | كلمة المرور | السبب |
|--------|--------|-------------|--------|
| موظف مدعو | `invited@clinic.local` | *(فارغة)* | حالة `pending_verification` |

---

## موظف بدون حساب مستخدم

| الاسم | ملاحظة |
|--------|--------|
| هادي عمر (`st-hadi`) | طبيب في سجل الموظفين فقط — لا يوجد بريد/كلمة مرور للدخول |

---

## إعادة مزامنة البيانات مع الـ API

```bash
cd appoint/apps/web
npx tsx scripts/export-clinic-state.ts
cd ../api
php artisan clinic:import-demo --force
```

> للعرض في البورتفوليو فقط — لا تستخدم هذه كلمات المرور في إنتاج حقيقي.
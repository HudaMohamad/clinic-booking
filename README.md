# Dental Clinic — Wave 1 (Appointments)

Monorepo for a bilingual (AR/EN) dental clinic management UI and a Laravel API demo backend.

## Stack

- **Frontend:** Next.js 15, TypeScript, Tailwind, next-intl — `apps/web`
- **Backend:** Laravel 13 (portfolio snapshot API) — `apps/api`
- **Plans:** `../Project Plans/`

## Quick start

### API (port 3001)

```bash
cd apps/api
php artisan migrate --force
php artisan db:seed --force
php artisan serve --host=127.0.0.1 --port=3001
```

### Web (port 3000)

```bash
cd ..
npm install
npm run dev --workspace=web
```

Set `apps/web/.env.local`:

```env
NEXT_PUBLIC_USE_CLINIC_API=1
API_URL=http://127.0.0.1:3001
```

### Demo login

نفس كلمة المرور لكل الحسابات: **`ClinicStaff1`**

| Role | Email |
|------|-------|
| Admin | `admin@clinic.local` |
| Reception | `reception@clinic.local` |
| Dentist | `maya@clinic.local` / `laith@clinic.local` / `rana@clinic.local` |
| Assistant | `assistant@clinic.local` |
| Accountant | `accountant@clinic.local` |
| Patient | `mona@clinic.local` / `sara@clinic.local` |

Open: http://localhost:3000/ar/login

*(طبيب الموظف `st-hadi` في البيانات بدون حساب مستخدم — لا يمكن تسجيل الدخول به.)*

## Refresh demo data

```bash
cd apps/web
npx tsx scripts/export-clinic-state.ts
cd ../api
php artisan clinic:import-demo --force
```

## Tests (API)

```bash
cd apps/api
php artisan test --filter=ClinicApiTest
```

## Portfolio note

The UI covers Wave 1 screens; the API uses a **clinic state snapshot** plus **~70 REST routes** covering daily and admin flows. Portfolio deploy steps: `docs/DEPLOY.md`. Status: `ai/handoff.md`.
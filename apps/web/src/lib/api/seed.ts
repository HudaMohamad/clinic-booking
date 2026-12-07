import { SEEDED_GRANTS } from "@/lib/auth/permissions";
import { addDays, todayIn, zonedDateTime } from "@/lib/time";
import type { Database } from "./types";

const TZ = "Asia/Damascus";
const PASSWORD = "ClinicStaff1";

function at(date: string, time: string) {
  return zonedDateTime(date, time, TZ).toISOString();
}

function workWeek(dentistId: string, start = "09:00", end = "17:00") {
  return [6, 0, 1, 2, 3, 4].flatMap((weekday) => [
    { id: `${dentistId}-w-${weekday}`, dentistId, weekday, startTime: start, endTime: end, kind: "work" as const },
    { id: `${dentistId}-b-${weekday}`, dentistId, weekday, startTime: "13:00", endTime: "14:00", kind: "break" as const },
  ]);
}

export function createSeed(): Database {
  const today = todayIn(TZ);
  const tomorrow = addDays(today, 1, TZ);
  const yesterday = addDays(today, -1, TZ);
  const soon = addDays(today, 20, TZ);
  const [sy, sm, sd] = soon.split("-");
  const nourDob = `${Number(sy) - 18}-${sm}-${sd}`;
  const hourLater = new Date(Date.now() + 3600_000).toISOString();

  return {
    settings: {
      version: 1,
      clinicNameAr: "عيادة الأسنان",
      clinicNameEn: "Dental Clinic",
      legalName: "عيادة الأسنان",
      address: "دمشق",
      phone: "+963 11 000 0000",
      email: "clinic@clinic.local",
      language: "ar",
      timeZone: TZ,
      welcomeAr: "أهلاً بكم في العيادة",
      welcomeEn: "Welcome to the clinic",
      currencyCode: "SYP",
      currencySymbolAr: "ل.س",
      currencySymbolEn: "SYP",
      decimals: 0,
      minNoticeHours: 2,
      horizonDays: 60,
      holdMinutes: 5,
      cancellationCutoffHours: 24,
      noShowLimit: 3,
      noShowGraceMinutes: 15,
      reminderFirstHours: 24,
      reminderFirstOn: true,
      reminderSecondHours: 2,
      reminderSecondOn: true,
      waitlistWindowMinutes: 120,
      idleMinutes: 30,
      absoluteHours: 12,
      minorAge: 18,
      expiryWarningDays: 30,
      documents: [
        { id: "doc-id", nameAr: "هوية ولي الأمر", nameEn: "Guardian identification" },
        { id: "doc-birth", nameAr: "بيان ولادة الطفل", nameEn: "Child birth record" },
      ],
    },
    roleGrants: structuredClone(SEEDED_GRANTS),
    specializations: [
      { id: "sp-ortho", nameAr: "تقويم الأسنان", nameEn: "Orthodontics" },
      { id: "sp-endo", nameAr: "معالجة لب الأسنان", nameEn: "Endodontics" },
      { id: "sp-gen", nameAr: "طب الأسنان العام", nameEn: "General dentistry" },
    ],
    users: [
      user("u-admin", "admin@clinic.local", "مدير العيادة", "Clinic Manager", "admin", { extraPermissions: ["manager:approve", "manager:override"], phone: "+963944000001" }),
      user("u-reception", "reception@clinic.local", "موظفة الاستقبال", "Reception", "receptionist", { phone: "+963944000002" }),
      user("u-maya", "maya@clinic.local", "مايا حداد", "Maya Haddad", "dentist", { staffId: "st-maya", phone: "+963944000003" }),
      user("u-laith", "laith@clinic.local", "ليث ناصر", "Laith Nasser", "dentist", { staffId: "st-laith", phone: "+963944000004" }),
      user("u-rana", "rana@clinic.local", "رنا صالح", "Rana Saleh", "dentist", { staffId: "st-rana", phone: "+963944000005" }),
      user("u-accountant", "accountant@clinic.local", "محاسب العيادة", "Accountant", "accountant", { phone: "+963944000006" }),
      user("u-assistant", "assistant@clinic.local", "مساعدة الطبيبة", "Assistant", "assistant", { staffId: "st-assistant", phone: "+963944000007" }),
      user("u-mona", "mona@clinic.local", "منى خليل", "Mona Khalil", "patient", { patientId: "p-mona", phone: "+963944100100", extraPermissions: ["portal:guardian"] }),
      user("u-sara", "sara@clinic.local", "سارة كرم", "Sara Karam", "patient", { patientId: "p-sara", phone: "+963944100200" }),
      user("u-unverified", "unverified@clinic.local", "مستخدم جديد", "New User", "patient", { patientId: "p-new", phone: "+963944100300", verified: false }),
      user("u-claim", "samer@clinic.local", "سامر نصور", "Samer Nassour", "patient", { phone: "+963944100400" }),
      user("u-invited", "invited@clinic.local", "موظف مدعو", "Invited Staff", "receptionist", { phone: "+963944000008", verified: false, status: "pending_verification", password: "" }),
    ],
    patients: [
      patient("p-ahmad", "DC-000123", "أحمد خليل", "Ahmad Khalil", "+963944111222", "2018-03-14", "male", { noShowCount: 3, onlineBookingRestricted: true, registrationSource: "reception" }),
      patient("p-mona", "DC-000100", "منى خليل", "Mona Khalil", "+963944100100", "1990-05-02", "female", { userId: "u-mona", email: "mona@clinic.local", registrationSource: "self" }),
      patient("p-sara", "DC-000110", "سارة كرم", "Sara Karam", "+963944100200", "1995-08-19", "female", { userId: "u-sara", email: "sara@clinic.local", registrationSource: "self" }),
      patient("p-omar", "DC-000111", "عمر حداد", "Omar Haddad", "+963944100500", "1988-01-11", "male", { registrationSource: "reception" }),
      patient("p-ali", "DC-000112", "علي حسن", "Ali Hassan", "+963944100600", "2000-07-07", "male", { registrationSource: "reception" }),
      patient("p-layla", "DC-000124", "ليلى خليل", "Layla Khalil", "+963944111333", "2020-02-02", "female", { registrationSource: "guardian" }),
      patient("p-nour", "DC-000125", "نور خليل", "Nour Khalil", "+963944111444", nourDob, "female", { registrationSource: "guardian" }),
      patient("p-huda", "DC-000130", "هدى نصار", "Huda Nassar", "+963944100700", "1992-11-03", "female", { registrationSource: "reception" }),
      patient("p-new", "DC-000140", "مستخدم جديد", "New User", "+963944100300", "1999-04-04", "male", { userId: "u-unverified", email: "unverified@clinic.local", registrationSource: "self" }),
    ],
    staff: [
      staff("st-maya", "u-maya", "مايا حداد", "Maya Haddad", "طبيبة أسنان", true, { licenseNumber: "DL-1001", specializationIds: ["sp-ortho"], acceptsOnline: true, photoUrl: "/dentists/st-maya.jpg" }),
      staff("st-laith", "u-laith", "ليث ناصر", "Laith Nasser", "طبيب أسنان", true, { licenseNumber: "DL-1002", specializationIds: ["sp-endo"], acceptsOnline: true, photoUrl: "/dentists/st-laith.jpg" }),
      staff("st-rana", "u-rana", "رنا صالح", "Rana Saleh", "طبيبة أسنان", true, { licenseNumber: "DL-1003", specializationIds: ["sp-gen"], acceptsOnline: true, photoUrl: "/dentists/st-rana.jpg" }),
      staff("st-hadi", undefined, "هادي عمر", "Hadi Omar", "طبيب أسنان", true, { licenseNumber: "DL-1004", specializationIds: ["sp-gen"], acceptsOnline: false, photoUrl: "/dentists/st-hadi.jpg" }),
      staff("st-assistant", "u-assistant", "مساعدة الطبيبة", "Assistant", "مساعدة", false),
      staff("st-reception", "u-reception", "موظفة الاستقبال", "Reception", "استقبال", false),
    ],
    schedules: [...workWeek("st-maya"), ...workWeek("st-laith", "10:00", "18:00"), ...workWeek("st-rana")],
    scheduleVersion: { "st-maya": 1, "st-laith": 1, "st-rana": 1, "st-hadi": 1 },
    exceptions: [
      { id: "ex-1", dentistId: "st-laith", kind: "vacation", startsAt: at(addDays(today, 10, TZ), "00:00"), endsAt: at(addDays(today, 12, TZ), "23:59"), allDay: true, reason: "إجازة" },
    ],
    assistants: [{ id: "as-1", assistantStaffId: "st-assistant", dentistId: "st-maya", validFrom: "2026-01-01" }],
    categories: [
      { id: "cat-diag", nameAr: "تشخيص", nameEn: "Diagnosis", sort: 1, active: true },
      { id: "cat-prev", nameAr: "وقاية", nameEn: "Prevention", sort: 2, active: true },
      { id: "cat-rest", nameAr: "ترميم", nameEn: "Restorative", sort: 3, active: true },
      { id: "cat-endo", nameAr: "معالجة لبية", nameEn: "Endodontics", sort: 4, active: true },
    ],
    services: [
      service("sv-exam", "EXAM", "cat-diag", "فحص أسنان", "Dental exam", 50000, 30, true, false),
      service("sv-clean", "CLEAN", "cat-prev", "تنظيف", "Cleaning", 80000, 30, true, false),
      service("sv-fill", "FILL", "cat-rest", "حشوة", "Filling", 150000, 45, true, false),
      service("sv-root", "ROOT", "cat-endo", "معالجة عصب", "Root canal", 400000, 90, true, true),
    ],
    dentistServices: [
      link("st-maya", "sv-exam"),
      link("st-maya", "sv-clean"),
      link("st-maya", "sv-fill"),
      link("st-laith", "sv-exam"),
      link("st-laith", "sv-fill"),
      link("st-laith", "sv-root"),
      link("st-rana", "sv-exam"),
      link("st-rana", "sv-clean"),
      link("st-hadi", "sv-exam"),
    ],
    packages: [
      {
        id: "pkg-1",
        nameAr: "فحص وتنظيف",
        nameEn: "Exam and cleaning",
        priceMinor: 100000,
        validFrom: "2026-01-01",
        validTo: "2026-12-31",
        items: [
          { serviceId: "sv-exam", quantity: 1 },
          { serviceId: "sv-clean", quantity: 1 },
        ],
        active: true,
      },
    ],
    discounts: [{ id: "dc-1", nameAr: "خصم موسمي", nameEn: "Seasonal discount", kind: "percent", value: 10, validFrom: "2026-01-01", validTo: "2026-12-31", active: true }],
    appointments: [
      appt("ap-1", "p-ali", "st-maya", today, "09:00", 45, "confirmed", "reception", "u-reception", [{ serviceId: "sv-fill", durationMin: 45, priceMinor: 150000 }]),
      appt("ap-2", "p-sara", "st-rana", today, "09:30", 30, "confirmed", "online", "u-sara", [{ serviceId: "sv-clean", durationMin: 30, priceMinor: 80000 }]),
      appt("ap-3", "p-omar", "st-laith", today, "10:00", 90, "checked_in", "reception", "u-reception", [{ serviceId: "sv-root", durationMin: 90, priceMinor: 400000 }]),
      appt("ap-4", "p-ahmad", "st-maya", today, "11:00", 30, "confirmed", "guardian", "u-mona", [{ serviceId: "sv-exam", durationMin: 30, priceMinor: 50000 }]),
      appt("ap-5", "p-huda", "st-laith", tomorrow, "10:00", 90, "pending", "online", "u-claim", [{ serviceId: "sv-root", durationMin: 90, priceMinor: 400000 }]),
      appt("ap-6", "p-sara", "st-maya", yesterday, "15:00", 30, "completed", "reception", "u-reception", [{ serviceId: "sv-clean", durationMin: 30, priceMinor: 80000 }]),
      appt("ap-7", "p-omar", "st-rana", addDays(today, 2, TZ), "16:00", 30, "confirmed", "reception", "u-reception", [{ serviceId: "sv-exam", durationMin: 30, priceMinor: 50000 }], { needsReschedule: true }),
    ],
    history: [],
    guardians: [
      { id: "g-ahmad", patientId: "p-ahmad", guardianUserId: "u-mona", relationship: "mother", status: "verified", requestedAt: hourLater, verifiedBy: "u-reception", expiresOn: "2036-03-14", documentsSeen: ["doc-id", "doc-birth"] },
      { id: "g-layla", patientId: "p-layla", guardianUserId: "u-mona", relationship: "mother", status: "pending", requestedAt: hourLater, documentsSeen: [] },
      { id: "g-nour", patientId: "p-nour", guardianUserId: "u-mona", relationship: "mother", status: "verified", requestedAt: hourLater, verifiedBy: "u-admin", expiresOn: soon, documentsSeen: ["doc-id", "doc-birth"] },
      { id: "g-restricted", patientId: "p-ahmad", guardianUserId: "u-sara", relationship: "legal_guardian", status: "restricted", requestedAt: hourLater, documentsSeen: ["doc-id"], notes: "نزاع حضانة" },
    ],
    claims: [
      { id: "cl-1", userId: "u-claim", patientId: "p-huda", fileNumber: "DC-000130", fullName: "هدى نصار", dateOfBirth: "1992-11-03", status: "pending", requestedAt: new Date().toISOString() },
    ],
    holds: [],
    waiting: [
      { id: "w-1", patientId: "p-ali", serviceId: "sv-clean", dentistId: "st-rana", dateFrom: today, dateTo: addDays(today, 14, TZ), timeFrom: "09:00", timeTo: "12:00", status: "waiting", joinedAt: new Date().toISOString() },
    ],
    notifications: [
      { id: "n-1", userId: "u-reception", kind: "system", titleKey: "claimWaiting", bodyKey: "claimWaitingBody", params: { name: "سامر نصور" }, link: "/patients/claims", isRead: false, createdAt: new Date().toISOString() },
      { id: "n-2", userId: "u-mona", kind: "appointment_confirmed", titleKey: "appointmentConfirmed", bodyKey: "appointmentConfirmedBody", params: { name: "أحمد", date: today, time: "11:00" }, link: "/portal/appointments", isRead: false, createdAt: new Date().toISOString(), childName: "أحمد" },
    ],
    deliveries: [
      { id: "d-1", recipient: "sara@clinic.local", kind: "appointment_confirmed", status: "sent", attempts: 1, at: new Date().toISOString() },
      { id: "d-2", recipient: "omar@clinic.local", kind: "appointment_reminder", status: "failed", attempts: 2, at: new Date().toISOString(), error: "Mailbox unavailable" },
    ],
    audit: [
      { id: "au-1", at: new Date().toISOString(), actorId: "u-admin", action: "login", entityType: "session", result: "success", ip: "127.0.0.1", browser: "local" },
    ],
    templates: [
      { code: "appointment_confirmed", language: "ar", subject: "تأكيد الموعد", body: "موعد {name} يوم {date} الساعة {time} مع {dentist} لخدمة {service}." },
      { code: "appointment_confirmed", language: "en", subject: "Appointment confirmed", body: "Appointment for {name} on {date} at {time} with {dentist} for {service}." },
      { code: "appointment_reminder", language: "ar", subject: "تذكير بالموعد", body: "تذكير بموعد {name} يوم {date} الساعة {time}." },
      { code: "appointment_reminder", language: "en", subject: "Appointment reminder", body: "Reminder for {name} on {date} at {time}." },
      { code: "appointment_changed", language: "ar", subject: "تغيير الموعد", body: "تغيّر موعد {name} إلى {date} الساعة {time}." },
      { code: "appointment_changed", language: "en", subject: "Appointment changed", body: "{name}'s appointment moved to {date} at {time}." },
      { code: "appointment_cancelled", language: "ar", subject: "إلغاء الموعد", body: "أُلغي موعد {name} يوم {date}." },
      { code: "appointment_cancelled", language: "en", subject: "Appointment cancelled", body: "{name}'s appointment on {date} was cancelled." },
      { code: "waiting_list_slot", language: "ar", subject: "موعد متاح", body: "يوجد وقت متاح لخدمة {service}. المهلة حتى {time}." },
      { code: "waiting_list_slot", language: "en", subject: "A time is open", body: "A time is open for {service}. Reply by {time}." },
      { code: "guardian_link", language: "ar", subject: "ربط ولي الأمر", body: "تحديث ربط ولي الأمر للطفل {child}." },
      { code: "guardian_link", language: "en", subject: "Guardian link", body: "Guardian link update for {child}." },
      { code: "system", language: "ar", subject: "رسالة من العيادة", body: "{name}" },
      { code: "system", language: "en", subject: "Message from the clinic", body: "{name}" },
    ],
    tokens: [
      { id: "tk-verify", userId: "u-unverified", kind: "email_verify", token: "verify-demo", expiresAt: addDays(today, 2, TZ) + "T00:00:00.000Z" },
      { id: "tk-reset", userId: "u-sara", kind: "password_reset", token: "reset-demo", expiresAt: addDays(today, 1, TZ) + "T00:00:00.000Z" },
      { id: "tk-invite", userId: "u-invited", kind: "invite", token: "invite-demo", expiresAt: addDays(today, 7, TZ) + "T00:00:00.000Z" },
    ],
    consents: [
      { id: "cs-1", userId: "u-mona", kind: "terms", version: "1.0", at: "2026-01-01T00:00:00.000Z" },
      { id: "cs-2", userId: "u-mona", kind: "privacy", version: "1.0", at: "2026-01-01T00:00:00.000Z" },
    ],
    sessions: [],
    idempotency: {},
    fileSeq: 141,
  };
}

function user(
  id: string,
  email: string,
  fullName: string,
  _alt: string,
  role: Database["users"][number]["role"],
  extra: Partial<Database["users"][number]> & { verified?: boolean; extraPermissions?: string[] } = {},
): Database["users"][number] {
  const { verified = true, extraPermissions = [], ...rest } = extra;
  return {
    id,
    email,
    password: PASSWORD,
    fullName,
    phone: "",
    role,
    status: "active",
    language: "ar",
    emailVerifiedAt: verified ? "2026-01-01T00:00:00.000Z" : undefined,
    failedLoginCount: 0,
    extraPermissions,
    version: 1,
    ...rest,
  };
}

function patient(
  id: string,
  fileNumber: string,
  fullName: string,
  altName: string,
  phone: string,
  dateOfBirth: string,
  gender: Database["patients"][number]["gender"],
  extra: Partial<Database["patients"][number]> = {},
): Database["patients"][number] {
  return {
    id,
    fileNumber,
    fullName,
    altName,
    phone,
    dateOfBirth,
    gender,
    noShowCount: 0,
    onlineBookingRestricted: false,
    registrationSource: "reception",
    version: 1,
    createdAt: "2026-01-15T08:00:00.000Z",
    ...extra,
  };
}

function staff(
  id: string,
  userId: string | undefined,
  fullName: string,
  altName: string,
  jobTitle: string,
  isDentist: boolean,
  extra: Partial<Database["staff"][number]> = {},
): Database["staff"][number] {
  return {
    id,
    userId,
    fullName,
    altName,
    jobTitle,
    phone: "+963944000000",
    hireDate: "2024-01-01",
    status: "active",
    isDentist,
    specializationIds: [],
    acceptsOnline: false,
    version: 1,
    ...extra,
  };
}

function service(
  id: string,
  code: string,
  categoryId: string,
  nameAr: string,
  nameEn: string,
  priceMinor: number,
  durationMin: number,
  online: boolean,
  requiresApproval: boolean,
): Database["services"][number] {
  return { id, code, categoryId, nameAr, nameEn, priceMinor, durationMin, online, requiresApproval, active: true };
}

function link(dentistId: string, serviceId: string) {
  return { dentistId, serviceId };
}

function appt(
  id: string,
  patientId: string,
  dentistId: string,
  date: string,
  time: string,
  durationMin: number,
  status: Database["appointments"][number]["status"],
  channel: Database["appointments"][number]["channel"],
  bookedBy: string,
  services: Database["appointments"][number]["services"],
  extra: Partial<Database["appointments"][number]> = {},
): Database["appointments"][number] {
  const startsAt = at(date, time);
  const endsAt = new Date(new Date(startsAt).getTime() + durationMin * 60000).toISOString();
  return {
    id,
    patientId,
    dentistId,
    startsAt,
    endsAt,
    status,
    channel,
    bookedBy,
    services,
    notes: "",
    needsReschedule: false,
    version: 1,
    createdAt: startsAt,
    ...extra,
  };
}

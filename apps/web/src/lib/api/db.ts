import { isManager } from "@/lib/auth/permissions";
import type { RoleCode } from "@/lib/auth/permissions";
import { normalizeSearch, isMinor, eighteenthBirthday } from "@/lib/format";
import { addDays, minutesOf, timeFromMinutes, todayIn, zonedDateTime, zonedParts } from "@/lib/time";
import { apiFetch, clearAuthToken, clinicApiEnabled, getAuthToken, setAuthToken } from "./transport";
import { createSeed } from "./seed";
import { ApiError, type Appointment, type AppointmentStatus, type Database, type PublicUser, type User } from "./types";

export { ApiError };

const DB_KEY = "dcms.db.v1";
const SESSION_KEY = "dcms.session.v1";

type ClientSession = { sessionId: string; userId: string; csrfToken: string };

let memory: Database | null = null;
const listeners = new Set<() => void>();
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let syncingFromServer = false;

export async function reloadClinicStateFromServer() {
  if (!clinicApiEnabled() || !getAuthToken()) return;
  const loaded = await apiFetch<{ data: Database }>("/api/v1/clinic-state", { auth: true });
  syncingFromServer = true;
  memory = loaded.data;
  syncingFromServer = false;
  listeners.forEach((listener) => listener());
}

async function runServerMutation<T>(call: () => Promise<T>): Promise<T> {
  const result = await call();
  await reloadClinicStateFromServer();
  return result;
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function state() {
  if (!memory) memory = createSeed();
  return memory;
}

async function applyPublicBootstrap() {
  const boot = await apiFetch<{
    clinic: {
      nameAr: string;
      nameEn: string;
      phone: string;
      email: string;
      address: string;
      logoDataUrl?: string;
      welcomeAr: string;
      welcomeEn: string;
      timeZone: string;
      decimals: number;
    };
  }>("/api/v1/public/bootstrap");
  const db = state();
  db.settings = {
    ...db.settings,
    clinicNameAr: boot.clinic.nameAr,
    clinicNameEn: boot.clinic.nameEn,
    phone: boot.clinic.phone,
    email: boot.clinic.email,
    address: boot.clinic.address,
    logoDataUrl: boot.clinic.logoDataUrl,
    welcomeAr: boot.clinic.welcomeAr,
    welcomeEn: boot.clinic.welcomeEn,
    timeZone: boot.clinic.timeZone,
    decimals: boot.clinic.decimals,
  };
}

function schedulePush() {
  if (!clinicApiEnabled() || typeof window === "undefined") return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    if (!memory) return;
    void apiFetch("/api/v1/clinic-state", { method: "PUT", auth: true, body: { data: memory } }).catch(() => undefined);
  }, 350);
}

export async function bootClient() {
  if (typeof window === "undefined") return;
  if (clinicApiEnabled()) {
    memory = createSeed();
    try {
      await applyPublicBootstrap();
      if (getAuthToken() && readSession()) {
        const loaded = await apiFetch<{ data: Database }>("/api/v1/clinic-state", { auth: true });
        memory = loaded.data;
        await apiFetch("/api/v1/auth/session", { auth: true });
      }
    } catch {
      clearAuthToken();
      writeSession(null);
      memory = createSeed();
      try {
        await applyPublicBootstrap();
      } catch {
        // API offline — keep local seed for read-only UI shell
      }
    }
    return;
  }
  const raw = localStorage.getItem(DB_KEY);
  if (raw) {
    try {
      memory = JSON.parse(raw) as Database;
    } catch {
      memory = createSeed();
    }
  } else if (memory) localStorage.setItem(DB_KEY, JSON.stringify(memory));
}

function shouldPushFullState() {
  return clinicApiEnabled() && typeof process !== "undefined" && process.env.NEXT_PUBLIC_CLINIC_STATE_PUSH === "1";
}

function commit() {
  if (!clinicApiEnabled() && typeof window !== "undefined" && memory) {
    localStorage.setItem(DB_KEY, JSON.stringify(memory));
  }
  if (shouldPushFullState() && !syncingFromServer) schedulePush();
  listeners.forEach((listener) => listener());
}

function uid(prefix: string) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function meta() {
  return { ip: "127.0.0.1", browser: typeof navigator === "undefined" ? "local" : navigator.userAgent.slice(0, 180) };
}

function readSession(): ClientSession | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(SESSION_KEY);
  return raw ? (JSON.parse(raw) as ClientSession) : null;
}

function writeSession(value: ClientSession | null) {
  if (typeof window === "undefined") return;
  if (!value) localStorage.removeItem(SESSION_KEY);
  else localStorage.setItem(SESSION_KEY, JSON.stringify(value));
}

function permissionsOf(user: User) {
  return [...new Set([...(state().roleGrants[user.role] ?? []), ...user.extraPermissions])];
}

function toPublic(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    language: user.language,
    emailVerifiedAt: user.emailVerifiedAt,
    patientId: user.patientId,
    staffId: user.staffId,
    permissions: permissionsOf(user),
    status: user.status,
    address: user.address,
    emergencyName: user.emergencyName,
    emergencyPhone: user.emergencyPhone,
    emergencyRelationship: user.emergencyRelationship,
    version: user.version,
    lastLoginAt: user.lastLoginAt,
  };
}

function actor() {
  const session = readSession();
  if (!session) throw new ApiError(401, "UNAUTHENTICATED");
  if (clinicApiEnabled()) {
    if (!getAuthToken()) throw new ApiError(401, "UNAUTHENTICATED");
    const user = state().users.find((item) => item.id === session.userId && item.status === "active");
    if (!user) throw new ApiError(401, "UNAUTHENTICATED");
    const row = {
      id: session.sessionId,
      userId: session.userId,
      csrfToken: session.csrfToken,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      browser: meta().browser,
      ip: meta().ip,
    };
    return { user, session: row, permissions: permissionsOf(user) };
  }
  const row = state().sessions.find((item) => item.id === session.sessionId && !item.revokedAt);
  if (!row || new Date(row.expiresAt).getTime() < Date.now()) throw new ApiError(401, "SESSION_EXPIRED");
  const user = state().users.find((item) => item.id === session.userId && item.status === "active");
  if (!user) throw new ApiError(401, "UNAUTHENTICATED");
  return { user, session: row, permissions: permissionsOf(user) };
}

function requirePermission(code: string) {
  const current = actor();
  if (!current.permissions.includes(code)) throw new ApiError(403, "FORBIDDEN");
  return current;
}

function audit(userId: string, action: string, entityType: string, result: "success" | "denied" | "error", extra: Partial<Database["audit"][number]> = {}) {
  state().audit.unshift({ id: uid("au"), at: new Date().toISOString(), actorId: userId, action, entityType, result, ...meta(), ...extra });
}

function notify(userId: string, kind: Database["notifications"][number]["kind"], titleKey: string, params: Record<string, string>, link?: string, childName?: string) {
  const db = state();
  const id = uid("n");
  db.notifications.unshift({ id, userId, kind, titleKey, bodyKey: `${titleKey}Body`, params, link, isRead: false, createdAt: new Date().toISOString(), childName });
  const user = db.users.find((item) => item.id === userId);
  if (user?.email) {
    db.deliveries.unshift({ id: uid("d"), notificationId: id, recipient: user.email, kind, status: "queued", attempts: 0, at: new Date().toISOString() });
  }
}

function assistantDentists(user: User) {
  const today = todayIn(state().settings.timeZone);
  return state()
    .assistants.filter((item) => item.assistantStaffId === user.staffId && (!item.validTo || item.validTo >= today))
    .map((item) => item.dentistId);
}

function canSeePatient(user: User, patientId: string) {
  if (user.role === "dentist") return false;
  if (user.role === "patient") return user.patientId === patientId;
  if (user.role === "assistant") {
    const dentists = assistantDentists(user);
    return state().appointments.some((item) => item.patientId === patientId && dentists.includes(item.dentistId));
  }
  return ["admin", "receptionist", "accountant"].includes(user.role);
}

function fileNumber() {
  const db = state();
  const value = `DC-${String(db.fileSeq).padStart(6, "0")}`;
  db.fileSeq += 1;
  return value;
}

function subtract(blocks: { start: number; end: number }[], start: number, end: number) {
  const next: { start: number; end: number }[] = [];
  for (const block of blocks) {
    if (end <= block.start || start >= block.end) next.push(block);
    else {
      if (start > block.start) next.push({ start: block.start, end: start });
      if (end < block.end) next.push({ start: end, end: block.end });
    }
  }
  return next;
}

export function workingBlocks(dentistId: string, date: string) {
  const db = state();
  const tz = db.settings.timeZone;
  const weekday = zonedParts(zonedDateTime(date, "12:00", tz), tz).weekday;
  let blocks = db.schedules
    .filter((row) => row.dentistId === dentistId && row.weekday === weekday && row.kind === "work")
    .map((row) => ({ start: minutesOf(row.startTime), end: minutesOf(row.endTime) }));
  for (const row of db.schedules.filter((item) => item.dentistId === dentistId && item.weekday === weekday && item.kind === "break")) {
    blocks = subtract(blocks, minutesOf(row.startTime), minutesOf(row.endTime));
  }
  const dayStart = zonedDateTime(date, "00:00", tz).getTime();
  const dayEnd = zonedDateTime(addDays(date, 1, tz), "00:00", tz).getTime();
  for (const item of db.exceptions.filter((row) => row.dentistId === dentistId)) {
    const starts = new Date(item.startsAt).getTime();
    const ends = new Date(item.endsAt).getTime();
    if (ends <= dayStart || starts >= dayEnd) continue;
    if (item.kind === "day_off" || item.kind === "vacation") return [];
    if (item.kind === "partial_absence" || item.kind === "extra_hours") {
      const startParts = zonedParts(new Date(Math.max(starts, dayStart)), tz);
      const endParts = zonedParts(new Date(Math.min(ends, dayEnd - 60000)), tz);
      const from = minutesOf(startParts.time);
      const to = minutesOf(endParts.time);
      blocks = item.kind === "extra_hours" ? [...blocks, { start: from, end: to }] : subtract(blocks, from, to);
    }
  }
  return blocks.filter((block) => block.end > block.start).sort((a, b) => a.start - b.start);
}

function overlaps(startA: string, endA: string, startB: string, endB: string) {
  return new Date(startA) < new Date(endB) && new Date(startB) < new Date(endA);
}

function slotTaken(dentistId: string, startsAt: string, endsAt: string, ignoreId?: string, ignoreHoldUser?: string) {
  const db = state();
  const appointment = db.appointments.some(
    (item) => item.id !== ignoreId && item.dentistId === dentistId && !["cancelled", "no_show"].includes(item.status) && overlaps(startsAt, endsAt, item.startsAt, item.endsAt),
  );
  const hold = db.holds.some(
    (item) => item.userId !== ignoreHoldUser && item.dentistId === dentistId && new Date(item.expiresAt) > new Date() && overlaps(startsAt, endsAt, item.startsAt, item.endsAt),
  );
  return appointment || hold;
}

function patientOverlap(patientId: string, startsAt: string, endsAt: string, ignoreId?: string) {
  return state().appointments.some(
    (item) => item.id !== ignoreId && item.patientId === patientId && !["cancelled", "no_show"].includes(item.status) && overlaps(startsAt, endsAt, item.startsAt, item.endsAt),
  );
}

function issueFor(startsAt: string, endsAt: string, dentistId: string) {
  const db = state();
  const tz = db.settings.timeZone;
  const parts = zonedParts(new Date(startsAt), tz);
  const startMin = minutesOf(parts.time);
  const endMin = startMin + (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60000;
  if (!workingBlocks(dentistId, parts.date).some((block) => startMin >= block.start && endMin <= block.end)) return "OUTSIDE_WORKING_HOURS";
  const notice = Date.now() + db.settings.minNoticeHours * 3600_000;
  if (new Date(startsAt).getTime() < notice) return "MIN_NOTICE";
  const horizon = Date.now() + db.settings.horizonDays * 86400_000;
  if (new Date(startsAt).getTime() > horizon) return "BOOKING_HORIZON";
  return null;
}

function covered(issue: string | null, override?: { rule: string; reason: string }, manager = false) {
  if (!issue) return null;
  if (!manager || !override || override.reason.trim().length < 10) return issue;
  const map: Record<string, string> = { OUTSIDE_WORKING_HOURS: "other", MIN_NOTICE: "min_notice", BOOKING_HORIZON: "booking_horizon" };
  return map[issue] === override.rule ? null : issue;
}

export const api = {
  publicClinic() {
    const settings = state().settings;
    return {
      nameAr: settings.clinicNameAr,
      nameEn: settings.clinicNameEn,
      phone: settings.phone,
      email: settings.email,
      address: settings.address,
      logoDataUrl: settings.logoDataUrl,
      welcomeAr: settings.welcomeAr,
      welcomeEn: settings.welcomeEn,
      timeZone: settings.timeZone,
      decimals: settings.decimals,
    };
  },
  publicServices() {
    const db = state();
    return db.services.filter((item) => item.active && item.online).map((item) => ({ ...item, category: db.categories.find((category) => category.id === item.categoryId) }));
  },
  publicDentists() {
    const db = state();
    return db.staff
      .filter((item) => item.isDentist && item.status === "active" && item.acceptsOnline)
      .map((item) => ({ id: item.id, fullName: item.fullName, altName: item.altName, photoUrl: `/dentists/${item.id}.jpg`, specializations: item.specializationIds.map((id) => db.specializations.find((row) => row.id === id)).filter(Boolean) }));
  },
  auth: {
    session(): (PublicUser & { csrfToken: string; sessionId: string; expiresAt: string }) | null {
      if (clinicApiEnabled()) {
        const token = getAuthToken();
        const client = readSession();
        if (!token || !client) return null;
        const user = state().users.find((item) => item.id === client.userId && item.status === "active");
        if (!user) return null;
        return {
          ...toPublic(user),
          csrfToken: client.csrfToken,
          sessionId: client.sessionId,
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        };
      }
      try {
        const current = actor();
        return { ...toPublic(current.user), csrfToken: current.session.csrfToken, sessionId: current.session.id, expiresAt: current.session.expiresAt };
      } catch {
        return null;
      }
    },
    async login(email: string, password: string) {
      if (clinicApiEnabled()) {
        const payload = await apiFetch<{
          user: PublicUser;
          token: string;
          csrfToken: string;
          sessionId: string;
          expiresAt: string;
        }>("/api/v1/auth/login", { method: "POST", body: { email, password } });
        setAuthToken(payload.token);
        writeSession({ sessionId: payload.sessionId, userId: payload.user.id, csrfToken: payload.csrfToken });
        const loaded = await apiFetch<{ data: Database }>("/api/v1/clinic-state", { auth: true });
        memory = loaded.data;
        listeners.forEach((listener) => listener());
        return {
          ...payload.user,
          csrfToken: payload.csrfToken,
          sessionId: payload.sessionId,
          expiresAt: payload.expiresAt,
        };
      }
      const db = state();
      const user = db.users.find((item) => item.email.toLowerCase() === email.trim().toLowerCase());
      const generic = (): never => {
        throw new ApiError(401, "INVALID_CREDENTIALS");
      };
      if (!user || user.status === "deactivated" || user.status === "pending_verification") {
        audit(user?.id ?? "unknown", "login", "session", "denied");
        commit();
        generic();
      }
      if (user!.lockedUntil && new Date(user!.lockedUntil) > new Date()) throw new ApiError(429, "THROTTLED");
      if (user!.password !== password) {
        user!.failedLoginCount += 1;
        if (user!.failedLoginCount >= 5) user!.lockedUntil = new Date(Date.now() + 10 * 60_000).toISOString();
        audit(user!.id, "login", "session", "denied");
        commit();
        if (user!.lockedUntil) throw new ApiError(429, "THROTTLED");
        generic();
      }
      user!.failedLoginCount = 0;
      user!.lockedUntil = undefined;
      user!.lastLoginAt = new Date().toISOString();
      const row = {
        id: uid("se"),
        userId: user!.id,
        csrfToken: uid("csrf"),
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + db.settings.absoluteHours * 3600_000).toISOString(),
        browser: meta().browser,
        ip: meta().ip,
      };
      db.sessions.push(row);
      writeSession({ sessionId: row.id, userId: user!.id, csrfToken: row.csrfToken });
      audit(user!.id, "login", "session", "success");
      commit();
      return { ...toPublic(user!), csrfToken: row.csrfToken, sessionId: row.id, expiresAt: row.expiresAt };
    },
    async logout() {
      if (clinicApiEnabled()) {
        try {
          await apiFetch("/api/v1/auth/logout", { method: "POST", auth: true });
        } catch {
          // ignore
        }
        clearAuthToken();
        writeSession(null);
        memory = createSeed();
        try {
          await applyPublicBootstrap();
        } catch {
          // ignore
        }
        listeners.forEach((listener) => listener());
        return;
      }
      const current = readSession();
      if (current) {
        const row = state().sessions.find((item) => item.id === current.sessionId);
        if (row) row.revokedAt = new Date().toISOString();
        audit(current.userId, "logout", "session", "success");
        commit();
      }
      writeSession(null);
    },
    async register(input: { fullName: string; email: string; phone: string; dateOfBirth: string; gender: Database["patients"][number]["gender"]; password: string; language: "ar" | "en"; terms: boolean; privacy: boolean }) {
      if (clinicApiEnabled()) {
        await apiFetch('/api/v1/auth/register', { method: 'POST', body: input });
        if (getAuthToken()) {
          const loaded = await apiFetch<{ data: Database }>('/api/v1/clinic-state', { auth: true });
          memory = loaded.data;
        }
        listeners.forEach((listener) => listener());
        return;
      }
      const db = state();
      if (isMinor(input.dateOfBirth, db.settings.timeZone, db.settings.minorAge)) throw new ApiError(422, "UNDER_AGE");
      if (!input.terms || !input.privacy) throw new ApiError(422, "CONSENT_REQUIRED");
      if (input.password.trim().length < 8) throw new ApiError(422, "WEAK_PASSWORD");
      if (db.users.some((item) => item.email.toLowerCase() === input.email.trim().toLowerCase())) throw new ApiError(409, "EMAIL_EXISTS");
      const userId = uid("u");
      const patientId = uid("p");
      db.users.push({
        id: userId,
        email: input.email.trim(),
        password: input.password,
        fullName: input.fullName.trim(),
        phone: input.phone.trim(),
        role: "patient",
        status: "active",
        language: input.language,
        failedLoginCount: 0,
        extraPermissions: [],
        patientId,
        version: 1,
      });
      db.patients.push({
        id: patientId,
        fileNumber: fileNumber(),
        userId,
        fullName: input.fullName.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        dateOfBirth: input.dateOfBirth,
        gender: input.gender,
        noShowCount: 0,
        onlineBookingRestricted: false,
        registrationSource: "self",
        version: 1,
        createdAt: new Date().toISOString(),
      });
      const now = new Date().toISOString();
      db.consents.push({ id: uid("cs"), userId, kind: "terms", version: "1.0", at: now }, { id: uid("cs"), userId, kind: "privacy", version: "1.0", at: now });
      db.tokens.push({ id: uid("tk"), userId, kind: "email_verify", token: uid("verify"), expiresAt: new Date(Date.now() + 48 * 3600_000).toISOString() });
      db.deliveries.unshift({ id: uid("d"), recipient: input.email.trim(), kind: "system", status: "queued", attempts: 0, at: now });
      commit();
    },
    resend(email: string) {
      const user = state().users.find((item) => item.email.toLowerCase() === email.trim().toLowerCase());
      if (user && !user.emailVerifiedAt) {
        state().tokens.push({ id: uid("tk"), userId: user.id, kind: "email_verify", token: uid("verify"), expiresAt: new Date(Date.now() + 48 * 3600_000).toISOString() });
        state().deliveries.unshift({ id: uid("d"), recipient: user.email, kind: "system", status: "queued", attempts: 0, at: new Date().toISOString() });
        commit();
      }
    },
    verify(token: string) {
      const row = state().tokens.find((item) => item.token === token && item.kind === "email_verify" && !item.usedAt);
      if (!row || new Date(row.expiresAt) < new Date()) throw new ApiError(422, "TOKEN_EXPIRED");
      const user = state().users.find((item) => item.id === row.userId);
      if (!user) throw new ApiError(422, "TOKEN_EXPIRED");
      row.usedAt = new Date().toISOString();
      user.emailVerifiedAt = row.usedAt;
      commit();
    },
    forgot(email: string) {
      const user = state().users.find((item) => item.email.toLowerCase() === email.trim().toLowerCase());
      if (user) {
        state().tokens.push({ id: uid("tk"), userId: user.id, kind: "password_reset", token: uid("reset"), expiresAt: new Date(Date.now() + 2 * 3600_000).toISOString() });
        state().deliveries.unshift({ id: uid("d"), recipient: user.email, kind: "system", status: "queued", attempts: 0, at: new Date().toISOString() });
        commit();
      }
    },
    reset(token: string, password: string, invite = false) {
      if (password.trim().length < 8) throw new ApiError(422, "WEAK_PASSWORD");
      const kind = invite ? "invite" : "password_reset";
      const row = state().tokens.find((item) => item.token === token && item.kind === kind && !item.usedAt);
      if (!row || new Date(row.expiresAt) < new Date()) throw new ApiError(422, "TOKEN_EXPIRED");
      const user = state().users.find((item) => item.id === row.userId);
      if (!user) throw new ApiError(422, "TOKEN_EXPIRED");
      user.password = password;
      user.status = "active";
      user.emailVerifiedAt = user.emailVerifiedAt ?? new Date().toISOString();
      row.usedAt = new Date().toISOString();
      state().sessions.forEach((item) => {
        if (item.userId === user.id) item.revokedAt = new Date().toISOString();
      });
      commit();
    },
    changePassword(currentPassword: string, password: string) {
      const current = actor();
      if (current.user.password !== currentPassword || password.trim().length < 8) throw new ApiError(422, "WEAK_PASSWORD");
      current.user.password = password;
      audit(current.user.id, "change_password", "user", "success", { entityId: current.user.id });
      commit();
    },
    sessions() {
      const current = actor();
      return state()
        .sessions.filter((item) => item.userId === current.user.id && !item.revokedAt)
        .map((item) => ({ id: item.id, createdAt: item.createdAt, browser: item.browser, current: item.id === current.session.id }));
    },
    revokeSession(id: string) {
      const current = actor();
      const row = state().sessions.find((item) => item.id === id && item.userId === current.user.id);
      if (!row) throw new ApiError(404, "NOT_FOUND");
      row.revokedAt = new Date().toISOString();
      if (row.id === current.session.id) writeSession(null);
      commit();
    },
    updateMe(patch: Partial<Pick<User, "fullName" | "phone" | "language" | "address" | "emergencyName" | "emergencyPhone" | "emergencyRelationship">> & { email?: string }) {
      const current = actor();
      if (current.user.role === "patient") {
        const patient = state().patients.find((item) => item.id === current.user.patientId);
        if (!patient) throw new ApiError(404, "NOT_FOUND");
        if (patch.phone) patient.phone = patch.phone;
        if (patch.email) patient.email = patch.email;
        if (patch.address !== undefined) patient.address = patch.address;
        if (patch.emergencyName !== undefined) patient.emergencyName = patch.emergencyName;
        if (patch.emergencyPhone !== undefined) patient.emergencyPhone = patch.emergencyPhone;
        if (patch.emergencyRelationship !== undefined) patient.emergencyRelationship = patch.emergencyRelationship;
        current.user.phone = patient.phone;
        current.user.email = patch.email ?? current.user.email;
      } else {
        if (patch.fullName) current.user.fullName = patch.fullName;
        if (patch.phone) current.user.phone = patch.phone;
      }
      if (patch.language) current.user.language = patch.language;
      current.user.version += 1;
      commit();
      return toPublic(current.user);
    },
  },
  searchPatients(query: string) {
    const current = requirePermission("patients:search");
    const needle = normalizeSearch(query);
    if (!needle) return [];
    return state()
      .patients.filter((item) => canSeePatient(current.user, item.id) && !item.archivedAt)
      .filter((item) => [item.fullName, item.altName, item.phone, item.fileNumber, item.email].some((value) => value && normalizeSearch(value).includes(needle)))
      .slice(0, 8)
      .map((item) => ({ id: item.id, fullName: item.fullName, altName: item.altName, fileNumber: item.fileNumber, phone: item.phone }));
  },
  patients: {
    list(filters: { q?: string; status?: "active" | "archived"; minors?: boolean }) {
      const current = requirePermission("patients:read");
      const db = state();
      const needle = normalizeSearch(filters.q ?? "");
      return db.patients
        .filter((item) => canSeePatient(current.user, item.id))
        .filter((item) => (filters.status === "archived" ? Boolean(item.archivedAt) : !item.archivedAt))
        .filter((item) => !filters.minors || isMinor(item.dateOfBirth, db.settings.timeZone, db.settings.minorAge))
        .filter((item) => !needle || [item.fullName, item.altName, item.phone, item.fileNumber, item.email].some((value) => value && normalizeSearch(value).includes(needle)))
        .map((item) => ({ ...item, next: nextAppointment(item.id) }));
    },
    label(id: string) {
      const current = actor();
      const patient = state().patients.find((item) => item.id === id);
      if (!patient) throw new ApiError(404, "NOT_FOUND");
      const guardian = current.user.role === "patient" && state().guardians.some((item) => item.guardianUserId === current.user.id && item.patientId === id && item.status === "verified");
      const visible = current.user.role === "dentist" ? state().appointments.some((item) => item.patientId === id && item.dentistId === current.user.staffId) : guardian || canSeePatient(current.user, id);
      if (!visible) throw new ApiError(404, "NOT_FOUND");
      return { id: patient.id, fullName: patient.fullName, altName: patient.altName, fileNumber: patient.fileNumber, phone: current.user.role === "dentist" ? "" : patient.phone, dateOfBirth: patient.dateOfBirth, noShowCount: patient.noShowCount, onlineBookingRestricted: patient.onlineBookingRestricted, gender: patient.gender };
    },
    get(id: string) {
      const current = actor();
      const own = current.user.role === "patient" && current.user.patientId === id;
      if (!own && (!current.permissions.includes("patients:read") || !canSeePatient(current.user, id))) throw new ApiError(404, "NOT_FOUND");
      const patient = state().patients.find((item) => item.id === id);
      if (!patient) throw new ApiError(404, "NOT_FOUND");
      const db = state();
      return {
        ...patient,
        guardians: db.guardians.filter((item) => item.patientId === id),
        appointments: db.appointments.filter((item) => item.patientId === id).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      };
    },
    duplicates(input: { fullName: string; phone: string; dateOfBirth: string; ignoreId?: string }) {
      requirePermission("patients:write");
      const name = normalizeSearch(input.fullName);
      return state().patients.filter((item) => item.id !== input.ignoreId && (normalizeSearch(item.phone) === normalizeSearch(input.phone) || (normalizeSearch(item.fullName) === name && item.dateOfBirth === input.dateOfBirth)));
    },
    save(input: Partial<Database["patients"][number]> & { fullName: string; phone: string; dateOfBirth: string; gender: Database["patients"][number]["gender"]; expectedVersion?: number; guardian?: { userId?: string; fullName?: string; phone?: string; email?: string; relationship: Database["guardians"][number]["relationship"] } }) {
      if (clinicApiEnabled() && getAuthToken()) {
        if (input.id) {
          return runServerMutation(() =>
            apiFetch<{ data: Database["patients"][number] }>(`/api/v1/patients/${encodeURIComponent(input.id!)}`, {
              method: "PATCH",
              auth: true,
              body: input,
            }).then((res) => res.data),
          );
        }
        return runServerMutation(() =>
          apiFetch<{ data: Database["patients"][number] }>("/api/v1/patients", { method: "POST", auth: true, body: input }).then((res) => res.data),
        );
      }
      const current = requirePermission("patients:write");
      const db = state();
      if (input.id) {
        const patient = db.patients.find((item) => item.id === input.id);
        if (!patient) throw new ApiError(404, "NOT_FOUND");
        if (input.expectedVersion !== undefined && input.expectedVersion !== patient.version) throw new ApiError(409, "VERSION_CONFLICT");
        const before = { ...patient };
        Object.assign(patient, { ...input, version: patient.version + 1 });
        audit(current.user.id, "update_patient", "patient", "success", { entityId: patient.id, patientId: patient.id, before, after: { ...patient } });
        commit();
        return patient;
      }
      const patient = {
        id: uid("p"),
        fileNumber: fileNumber(),
        fullName: input.fullName.trim(),
        altName: input.altName,
        phone: input.phone.trim(),
        email: input.email,
        dateOfBirth: input.dateOfBirth,
        gender: input.gender,
        address: input.address,
        emergencyName: input.emergencyName,
        emergencyPhone: input.emergencyPhone,
        emergencyRelationship: input.emergencyRelationship,
        noShowCount: 0,
        onlineBookingRestricted: false,
        registrationSource: "reception" as const,
        version: 1,
        createdAt: new Date().toISOString(),
      };
      db.patients.push(patient);
      if (isMinor(patient.dateOfBirth, db.settings.timeZone, db.settings.minorAge) && input.guardian) {
        let guardianUserId = input.guardian.userId;
        if (!guardianUserId && input.guardian.email) {
          const existing = db.users.find((item) => item.email.toLowerCase() === input.guardian!.email!.toLowerCase());
          guardianUserId = existing?.id;
        }
        if (guardianUserId) {
          db.guardians.push({ id: uid("g"), patientId: patient.id, guardianUserId, relationship: input.guardian.relationship, status: "pending", requestedAt: new Date().toISOString(), documentsSeen: [] });
        }
      }
      audit(current.user.id, "create_patient", "patient", "success", { entityId: patient.id, patientId: patient.id, after: { ...patient } });
      commit();
      return patient;
    },
    archive(id: string, reason: string, restore = false) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() =>
          apiFetch(`/api/v1/patients/${encodeURIComponent(id)}/archive`, { method: "POST", auth: true, body: { reason, restore } }),
        );
        return;
      }
      const current = requirePermission("patients:archive");
      const patient = state().patients.find((item) => item.id === id);
      if (!patient || !reason.trim()) throw new ApiError(422, "REASON_REQUIRED");
      patient.archivedAt = restore ? undefined : new Date().toISOString();
      patient.archiveReason = restore ? undefined : reason.trim();
      patient.version += 1;
      audit(current.user.id, restore ? "unarchive_patient" : "archive_patient", "patient", "success", { entityId: id, patientId: id, after: { reason } });
      commit();
    },
    resetNoShow(id: string, reason: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() =>
          apiFetch(`/api/v1/patients/${encodeURIComponent(id)}/reset-no-show`, { method: "POST", auth: true, body: { reason } }),
        );
        return;
      }
      const current = actor();
      if (!isManager(current.permissions)) throw new ApiError(403, "FORBIDDEN");
      const patient = state().patients.find((item) => item.id === id);
      if (!patient || reason.trim().length < 3) throw new ApiError(422, "REASON_REQUIRED");
      patient.noShowCount = 0;
      patient.onlineBookingRestricted = false;
      patient.version += 1;
      audit(current.user.id, "reset_no_show", "patient", "success", { entityId: id, patientId: id, after: { reason } });
      commit();
    },
  },
  claims: {
    list() {
      requirePermission("patients:read");
      return state().claims.map((item) => ({ ...item, user: state().users.find((user) => user.id === item.userId) }));
    },
    decide(id: string, approve: boolean, note: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() =>
          apiFetch(`/api/v1/claims/${encodeURIComponent(id)}/decision`, { method: "POST", auth: true, body: { approve, note } }),
        );
        return;
      }
      const current = requirePermission("patients:write");
      const claim = state().claims.find((item) => item.id === id);
      if (!claim || claim.status !== "pending") throw new ApiError(404, "NOT_FOUND");
      if (!approve && note.trim().length < 3) throw new ApiError(422, "REASON_REQUIRED");
      claim.status = approve ? "approved" : "rejected";
      claim.note = note;
      claim.reason = approve ? undefined : note;
      if (approve) {
        const patient = state().patients.find((item) => item.id === claim.patientId);
        const user = state().users.find((item) => item.id === claim.userId);
        if (patient && user) {
          patient.userId = user.id;
          user.patientId = patient.id;
        }
        notify(claim.userId, "system", "claimApproved", { name: claim.fullName }, "/portal/profile");
      } else notify(claim.userId, "system", "claimRejected", { name: claim.fullName }, "/portal/profile");
      audit(current.user.id, approve ? "approve_claim" : "reject_claim", "claim", "success", { entityId: id, patientId: claim.patientId, after: { note } });
      commit();
    },
  },
  guardians: {
    list() {
      requirePermission("guardians:manage");
      const db = state();
      return db.guardians.map((item) => ({
        ...item,
        child: db.patients.find((patient) => patient.id === item.patientId),
        guardian: db.users.find((user) => user.id === item.guardianUserId),
      }));
    },
    verify(id: string, documentsSeen: string[], notes: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ expiresOn: string }>(`/api/v1/guardians/${encodeURIComponent(id)}/verify`, {
            method: "POST",
            auth: true,
            body: { documentsSeen, notes },
          }).then((res) => res.expiresOn),
        );
      }
      const current = requirePermission("guardians:verify");
      const link = state().guardians.find((item) => item.id === id);
      const child = link && state().patients.find((item) => item.id === link.patientId);
      if (!link || !child) throw new ApiError(404, "NOT_FOUND");
      if (documentsSeen.length < state().settings.documents.length) throw new ApiError(422, "DOCUMENTS_REQUIRED");
      link.status = "verified";
      link.documentsSeen = documentsSeen;
      link.notes = notes;
      link.verifiedBy = current.user.id;
      link.expiresOn = eighteenthBirthday(child.dateOfBirth);
      const guardian = state().users.find((item) => item.id === link.guardianUserId);
      if (guardian && !guardian.extraPermissions.includes("portal:guardian")) guardian.extraPermissions.push("portal:guardian");
      notify(link.guardianUserId, "guardian_link", "guardianVerified", { child: child.fullName }, "/portal/children", child.fullName);
      audit(current.user.id, "verify_guardian", "guardian_link", "success", { entityId: id, patientId: child.id });
      commit();
      return link.expiresOn;
    },
    act(id: string, action: "reject" | "restrict" | "unrestrict" | "revoke", reason: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() =>
          apiFetch(`/api/v1/guardians/${encodeURIComponent(id)}/action`, { method: "POST", auth: true, body: { action, reason } }),
        );
        return;
      }
      const current = requirePermission("guardians:manage");
      const link = state().guardians.find((item) => item.id === id);
      if (!link) throw new ApiError(404, "NOT_FOUND");
      if (action !== "unrestrict" && reason.trim().length < 3) throw new ApiError(422, "REASON_REQUIRED");
      link.status = action === "reject" ? "revoked" : action === "restrict" ? "restricted" : action === "unrestrict" ? "verified" : "revoked";
      link.notes = reason;
      const child = state().patients.find((item) => item.id === link.patientId);
      notify(link.guardianUserId, "guardian_link", "guardianUpdated", { child: child?.fullName ?? "" }, "/portal/children", child?.fullName);
      audit(current.user.id, action + "_guardian", "guardian_link", "success", { entityId: id, patientId: link.patientId, after: { reason } });
      commit();
    },
    add(input: { patientId: string; userId?: string; fullName?: string; phone?: string; email?: string; relationship: Database["guardians"][number]["relationship"]; documentsSeen: string[]; verified: boolean }) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ data: Database["guardians"][number] }>("/api/v1/guardians", { method: "POST", auth: true, body: input }).then((res) => res.data),
        );
      }
      const current = requirePermission("guardians:manage");
      let userId = input.userId;
      if (!userId && input.email) userId = state().users.find((item) => item.email.toLowerCase() === input.email!.toLowerCase())?.id;
      if (!userId && input.fullName && input.email) {
        userId = uid("u");
        state().users.push({
          id: userId,
          email: input.email,
          password: uid("tmp"),
          fullName: input.fullName,
          phone: input.phone ?? "",
          role: "patient",
          status: "pending_verification",
          language: "ar",
          failedLoginCount: 0,
          extraPermissions: [],
          version: 1,
        });
        state().tokens.push({ id: uid("tk"), userId, kind: "invite", token: uid("invite"), expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString() });
      }
      if (!userId) throw new ApiError(422, "GUARDIAN_REQUIRED");
      const child = state().patients.find((item) => item.id === input.patientId);
      if (!child) throw new ApiError(404, "NOT_FOUND");
      const canVerify = current.permissions.includes("guardians:verify") && input.verified && input.documentsSeen.length >= state().settings.documents.length;
      const link = {
        id: uid("g"),
        patientId: input.patientId,
        guardianUserId: userId,
        relationship: input.relationship,
        status: canVerify ? ("verified" as const) : ("pending" as const),
        requestedAt: new Date().toISOString(),
        documentsSeen: input.documentsSeen,
        verifiedBy: canVerify ? current.user.id : undefined,
        expiresOn: canVerify ? eighteenthBirthday(child.dateOfBirth) : undefined,
      };
      state().guardians.push(link);
      audit(current.user.id, "add_guardian", "guardian_link", "success", { entityId: link.id, patientId: input.patientId });
      commit();
      return link;
    },
  },
  slots(input: { date: string; dentistId?: string; durationMin: number; ignoreId?: string }) {
    const db = state();
    const dentists = (input.dentistId ? [input.dentistId] : db.staff.filter((item) => item.isDentist && item.status === "active").map((item) => item.id)).filter((id) => {
      const serviceIds = input.dentistId ? null : null;
      return serviceIds === null || true;
    });
    const slots: { dentistId: string; start: string; end: string }[] = [];
    for (const dentistId of dentists) {
      for (const block of workingBlocks(dentistId, input.date)) {
        for (let minute = block.start; minute + input.durationMin <= block.end; minute += 15) {
          const start = zonedDateTime(input.date, timeFromMinutes(minute), db.settings.timeZone).toISOString();
          const end = new Date(new Date(start).getTime() + input.durationMin * 60000).toISOString();
          if (slotTaken(dentistId, start, end, input.ignoreId)) continue;
          if (issueFor(start, end, dentistId)) continue;
          slots.push({ dentistId, start, end });
        }
      }
    }
    return slots;
  },
  async hold(input: { dentistId: string; startsAt: string; endsAt: string }) {
    if (clinicApiEnabled() && getAuthToken()) {
      return runServerMutation(() => apiFetch<{ data: Database["holds"][number] }>("/api/v1/holds", { method: "POST", auth: true, body: input }).then((res) => res.data));
    }
    const current = actor();
    const db = state();
    db.holds = db.holds.filter((item) => item.userId !== current.user.id && new Date(item.expiresAt) > new Date());
    if (slotTaken(input.dentistId, input.startsAt, input.endsAt, undefined, current.user.id)) throw new ApiError(409, "SLOT_TAKEN");
    const hold = { id: uid("h"), userId: current.user.id, dentistId: input.dentistId, startsAt: input.startsAt, endsAt: input.endsAt, expiresAt: new Date(Date.now() + db.settings.holdMinutes * 60000).toISOString() };
    db.holds.push(hold);
    commit();
    return hold;
  },
  appointments: {
    list(filters: { from?: string; to?: string; dentistIds?: string[]; statuses?: AppointmentStatus[]; serviceId?: string; includeCancelled?: boolean }) {
      const current = requirePermission("appointments:read");
      let dentistIds = filters.dentistIds;
      if (current.user.role === "dentist" && current.user.staffId) dentistIds = [current.user.staffId];
      if (current.user.role === "assistant") dentistIds = assistantDentists(current.user);
      return state()
        .appointments.filter((item) => !dentistIds?.length || dentistIds.includes(item.dentistId))
        .filter((item) => filters.includeCancelled || item.status !== "cancelled")
        .filter((item) => !filters.statuses?.length || filters.statuses.includes(item.status))
        .filter((item) => !filters.serviceId || item.services.some((service) => service.serviceId === filters.serviceId))
        .filter((item) => !filters.from || item.startsAt >= filters.from)
        .filter((item) => !filters.to || item.startsAt < filters.to)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    },
    get(id: string) {
      requirePermission("appointments:read");
      const item = state().appointments.find((row) => row.id === id);
      if (!item) throw new ApiError(404, "NOT_FOUND");
      return { ...item, history: state().history.filter((row) => row.appointmentId === id) };
    },
    async book(input: {
      idempotencyKey: string;
      patientId: string;
      dentistId: string;
      startsAt: string;
      endsAt: string;
      serviceIds: string[];
      notes: string;
      channel: Appointment["channel"];
      override?: { rule: string; reason: string };
      occurrences?: { startsAt: string; endsAt: string; dentistId: string; skip?: boolean }[];
    }, portal = false) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ created: Appointment[]; skipped: string[] }>("/api/v1/appointments", {
            method: "POST",
            auth: true,
            body: { ...input, portal },
          }),
        );
      }
      const current = portal ? actor() : requirePermission("appointments:book");
      const db = state();
      if (db.idempotency[input.idempotencyKey]) {
        const found = db.appointments.find((item) => item.id === db.idempotency[input.idempotencyKey]);
        return { created: found ? [found] : [], skipped: [] as string[] };
      }
      const patient = db.patients.find((item) => item.id === input.patientId);
      if (!patient || patient.archivedAt) throw new ApiError(404, "NOT_FOUND");
      const services = input.serviceIds.map((id) => db.services.find((item) => item.id === id)).filter((item) => item && item.active);
      if (!services.length) throw new ApiError(422, "SERVICE_REQUIRED");
      const manager = isManager(current.permissions);
      const occurrences = input.occurrences?.length ? input.occurrences : [{ startsAt: input.startsAt, endsAt: input.endsAt, dentistId: input.dentistId }];
      const created: Appointment[] = [];
      const skipped: string[] = [];
      const seriesId = occurrences.length > 1 ? uid("series") : undefined;
      for (const occurrence of occurrences) {
        if (occurrence.skip) {
          skipped.push(occurrence.startsAt);
          continue;
        }
        if (patientOverlap(patient.id, occurrence.startsAt, occurrence.endsAt)) throw new ApiError(409, "PATIENT_OVERLAP");
        if (slotTaken(occurrence.dentistId, occurrence.startsAt, occurrence.endsAt, undefined, current.user.id)) throw new ApiError(409, "SLOT_TAKEN");
        const issue = covered(issueFor(occurrence.startsAt, occurrence.endsAt, occurrence.dentistId), input.override, manager);
        if (issue) throw new ApiError(422, issue);
        const needsApproval = services.some((item) => item!.requiresApproval) || (input.channel !== "reception" && patient.onlineBookingRestricted);
        const appointment: Appointment = {
          id: uid("ap"),
          patientId: patient.id,
          dentistId: occurrence.dentistId,
          startsAt: occurrence.startsAt,
          endsAt: occurrence.endsAt,
          status: needsApproval ? "pending" : "confirmed",
          channel: input.channel,
          bookedBy: current.user.id,
          services: services.map((item) => ({ serviceId: item!.id, durationMin: item!.durationMin, priceMinor: item!.priceMinor })),
          notes: input.notes,
          needsReschedule: false,
          seriesId,
          version: 1,
          createdAt: new Date().toISOString(),
        };
        db.appointments.push(appointment);
        db.history.push({ id: uid("hs"), appointmentId: appointment.id, to: appointment.status, at: appointment.createdAt, by: current.user.id });
        created.push(appointment);
        if (input.override && manager) {
          audit(current.user.id, "booking_override", "appointment", "success", { entityId: appointment.id, patientId: patient.id, after: { rule: input.override.rule === "outside_working_hours" ? "other" : input.override.rule, reason: input.override.reason } });
        }
      }
      db.idempotency[input.idempotencyKey] = created[0]?.id ?? "";
      db.holds = db.holds.filter((item) => item.userId !== current.user.id);
      const recipient = patient.userId ?? db.guardians.find((item) => item.patientId === patient.id && item.status === "verified")?.guardianUserId;
      if (recipient && created[0]) notify(recipient, created[0].status === "pending" ? "system" : "appointment_confirmed", created[0].status === "pending" ? "bookingPending" : "appointmentConfirmed", { name: patient.fullName }, current.user.role === "patient" ? "/portal/appointments" : undefined, patient.fullName);
      audit(current.user.id, "book_appointment", "appointment", "success", { entityId: created[0]?.id, patientId: patient.id });
      commit();
      return { created, skipped };
    },
    async reschedule(id: string, input: { dentistId: string; startsAt: string; endsAt: string; serviceIds: string[]; override?: { rule: string; reason: string } }) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ data: Appointment }>(`/api/v1/appointments/${encodeURIComponent(id)}/reschedule`, { method: "POST", auth: true, body: input }).then(
            (res) => res.data,
          ),
        );
      }
      const current = requirePermission("appointments:manage");
      const db = state();
      const appointment = db.appointments.find((item) => item.id === id);
      if (!appointment || ["cancelled", "completed", "no_show"].includes(appointment.status)) throw new ApiError(409, "INVALID_STATUS_TRANSITION");
      if (patientOverlap(appointment.patientId, input.startsAt, input.endsAt, id)) throw new ApiError(409, "PATIENT_OVERLAP");
      if (slotTaken(input.dentistId, input.startsAt, input.endsAt, id, current.user.id)) throw new ApiError(409, "SLOT_TAKEN");
      const issue = covered(issueFor(input.startsAt, input.endsAt, input.dentistId), input.override, isManager(current.permissions));
      if (issue) throw new ApiError(422, issue);
      const cutoff = new Date(appointment.startsAt).getTime() - db.settings.cancellationCutoffHours * 3600_000;
      if (Date.now() > cutoff && !isManager(current.permissions)) throw new ApiError(422, "CANCELLATION_WINDOW");
      const services = input.serviceIds.map((serviceId) => db.services.find((item) => item.id === serviceId)).filter(Boolean);
      appointment.dentistId = input.dentistId;
      appointment.startsAt = input.startsAt;
      appointment.endsAt = input.endsAt;
      appointment.services = services.map((item) => ({ serviceId: item!.id, durationMin: item!.durationMin, priceMinor: item!.priceMinor }));
      appointment.needsReschedule = false;
      appointment.version += 1;
      db.history.push({ id: uid("hs"), appointmentId: id, from: appointment.status, to: appointment.status, at: new Date().toISOString(), by: current.user.id, reason: "reschedule" });
      audit(current.user.id, "reschedule", "appointment", "success", { entityId: id, patientId: appointment.patientId });
      commit();
      return appointment;
    },
    transition(id: string, to: AppointmentStatus, reason?: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() =>
          apiFetch(`/api/v1/appointments/${encodeURIComponent(id)}/status`, {
            method: "PATCH",
            auth: true,
            body: { status: to, reason },
          }),
        );
        return;
      }
      const current = actor();
      const appointment = state().appointments.find((item) => item.id === id);
      if (!appointment) throw new ApiError(404, "NOT_FOUND");
      const manager = isManager(current.permissions);
      const manage = current.permissions.includes("appointments:manage");
      const dentist = current.user.staffId === appointment.dentistId && current.user.role === "dentist";
      const assistant = current.user.role === "assistant" && assistantDentists(current.user).includes(appointment.dentistId);
      const grace = new Date(appointment.startsAt).getTime() + state().settings.noShowGraceMinutes * 60000;
      const allowed =
        (manager && reason && reason.trim().length >= 3) ||
        (manage && appointment.status === "pending" && (to === "confirmed" || (to === "cancelled" && reason))) ||
        (manage && appointment.status === "confirmed" && (to === "checked_in" || (to === "cancelled" && reason))) ||
        ((dentist || assistant || manage) && appointment.status === "checked_in" && to === "in_progress") ||
        (manage && appointment.status === "checked_in" && to === "cancelled" && reason) ||
        (dentist && appointment.status === "in_progress" && to === "completed") ||
        ((manage || dentist || assistant) && to === "no_show" && Date.now() >= grace && ["confirmed", "checked_in"].includes(appointment.status));
      if (!allowed) throw new ApiError(403, "FORBIDDEN");
      if ((to === "cancelled" || to === "no_show") && !reason?.trim()) throw new ApiError(422, "REASON_REQUIRED");
      const from = appointment.status;
      appointment.status = to;
      appointment.version += 1;
      if (to === "no_show") {
        const patient = state().patients.find((item) => item.id === appointment.patientId);
        if (patient) {
          patient.noShowCount += 1;
          if (patient.noShowCount >= state().settings.noShowLimit) patient.onlineBookingRestricted = true;
        }
      }
      state().history.push({ id: uid("hs"), appointmentId: id, from, to, at: new Date().toISOString(), by: current.user.id, reason });
      audit(current.user.id, "appointment_status", "appointment", "success", { entityId: id, patientId: appointment.patientId, before: { status: from }, after: { status: to, reason } });
      commit();
    },
    notes(id: string, notes: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() =>
          apiFetch(`/api/v1/appointments/${encodeURIComponent(id)}/notes`, { method: "PATCH", auth: true, body: { notes } }),
        );
        return;
      }
      const current = actor();
      if (current.user.role === "accountant" || current.user.role === "patient") throw new ApiError(403, "FORBIDDEN");
      const appointment = state().appointments.find((item) => item.id === id);
      if (!appointment) throw new ApiError(404, "NOT_FOUND");
      appointment.notes = notes;
      commit();
    },
    conflicts() {
      requirePermission("appointments:manage");
      return state().appointments.filter((item) => item.needsReschedule && !["cancelled", "completed", "no_show"].includes(item.status));
    },
  },
  waiting: {
    list() {
      requirePermission("waitlist:manage");
      return state().waiting.sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
    },
    add(input: { patientId: string; serviceId: string; dentistId?: string; dateFrom: string; dateTo: string; timeFrom: string; timeTo: string }) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch("/api/v1/waiting-list", { method: "POST", auth: true, body: input }));
        return;
      }
      const current = requirePermission("waitlist:manage");
      const row = { id: uid("w"), ...input, status: "waiting" as const, joinedAt: new Date().toISOString() };
      state().waiting.push(row);
      audit(current.user.id, "waiting_add", "waiting_list", "success", { entityId: row.id, patientId: input.patientId });
      commit();
    },
    remove(id: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch(`/api/v1/waiting-list/${encodeURIComponent(id)}/cancel`, { method: "POST", auth: true }));
        return;
      }
      const current = requirePermission("waitlist:manage");
      const row = state().waiting.find((item) => item.id === id);
      if (!row) throw new ApiError(404, "NOT_FOUND");
      row.status = "cancelled";
      audit(current.user.id, "waiting_remove", "waiting_list", "success", { entityId: id, patientId: row.patientId });
      commit();
    },
  },
  staff: {
    list() {
      requirePermission("staff:read");
      return state().staff.map((item) => ({ ...item, user: state().users.find((user) => user.id === item.userId) }));
    },
    save(input: Partial<Database["staff"][number]> & { fullName: string; expectedVersion?: number }) {
      if (clinicApiEnabled() && getAuthToken()) {
        if (input.id) {
          return runServerMutation(() =>
            apiFetch<{ data: Database["staff"][number] }>(`/api/v1/staff/${encodeURIComponent(input.id!)}`, { method: "PATCH", auth: true, body: input }).then(
              (res) => res.data,
            ),
          );
        }
        return runServerMutation(() => apiFetch<{ data: Database["staff"][number] }>("/api/v1/staff", { method: "POST", auth: true, body: input }).then((res) => res.data));
      }
      const current = requirePermission("staff:manage");
      const db = state();
      if (input.id) {
        const row = db.staff.find((item) => item.id === input.id);
        if (!row) throw new ApiError(404, "NOT_FOUND");
        if (input.expectedVersion !== undefined && row.version !== input.expectedVersion) throw new ApiError(409, "VERSION_CONFLICT");
        Object.assign(row, input, { version: row.version + 1 });
        audit(current.user.id, "update_staff", "staff", "success", { entityId: row.id });
        commit();
        return row;
      }
      const row = { id: uid("st"), fullName: input.fullName, jobTitle: input.jobTitle ?? "", phone: input.phone ?? "", hireDate: input.hireDate ?? todayIn(db.settings.timeZone), status: "active" as const, isDentist: Boolean(input.isDentist), userId: input.userId, licenseNumber: input.licenseNumber, specializationIds: input.specializationIds ?? [], acceptsOnline: Boolean(input.acceptsOnline), version: 1, altName: input.altName };
      db.staff.push(row);
      db.scheduleVersion[row.id] = 1;
      audit(current.user.id, "create_staff", "staff", "success", { entityId: row.id });
      commit();
      return row;
    },
    deactivate(id: string, reason: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ data: Appointment[] }>(`/api/v1/staff/${encodeURIComponent(id)}/status`, { method: "POST", auth: true, body: { reason } }).then(
            (res) => res.data,
          ),
        );
      }
      const current = requirePermission("staff:manage");
      const row = state().staff.find((item) => item.id === id);
      if (!row || reason.trim().length < 3) throw new ApiError(422, "REASON_REQUIRED");
      row.status = row.status === "active" ? "inactive" : "active";
      audit(current.user.id, "deactivate_staff", "staff", "success", { entityId: id, after: { reason, status: row.status } });
      commit();
      return state().appointments.filter((item) => item.dentistId === id && new Date(item.startsAt) > new Date() && !["cancelled", "completed", "no_show"].includes(item.status));
    },
    addSpecialization(nameAr: string, nameEn: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ data: Database["specializations"][number] }>("/api/v1/staff/specializations", {
            method: "POST",
            auth: true,
            body: { nameAr, nameEn },
          }).then((res) => res.data),
        );
      }
      requirePermission("staff:manage");
      const row = { id: uid("sp"), nameAr, nameEn };
      state().specializations.push(row);
      commit();
      return row;
    },
  },
  schedules: {
    overview() {
      requirePermission("schedules:read");
      const db = state();
      return db.staff.filter((item) => item.isDentist).map((dentist) => {
        const rows = db.schedules.filter((item) => item.dentistId === dentist.id && item.kind === "work");
        const nextOff = db.exceptions.filter((item) => item.dentistId === dentist.id && new Date(item.endsAt) >= new Date()).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
        return { dentist, hasHours: rows.length > 0, nextOff };
      });
    },
    get(dentistId: string) {
      requirePermission("schedules:read");
      const dentist = state().staff.find((item) => item.id === dentistId && item.isDentist);
      if (!dentist) throw new ApiError(404, "NOT_FOUND");
      const db = state();
      return {
        dentist,
        rows: db.schedules.filter((item) => item.dentistId === dentistId),
        exceptions: db.exceptions.filter((item) => item.dentistId === dentistId),
        assistants: db.assistants.filter((item) => item.dentistId === dentistId),
        services: db.dentistServices.filter((item) => item.dentistId === dentistId).map((item) => item.serviceId),
        version: db.scheduleVersion[dentistId] ?? 1,
      };
    },
    save(dentistId: string, rows: Database["schedules"], expectedVersion: number, fromDate: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ data: { affected: Appointment[]; version: number } }>(`/api/v1/schedules/dentists/${encodeURIComponent(dentistId)}`, {
            method: "PUT",
            auth: true,
            body: { rows, expectedVersion, fromDate },
          }).then((res) => res.data),
        );
      }
      const current = requirePermission("schedules:manage");
      const db = state();
      if ((db.scheduleVersion[dentistId] ?? 1) !== expectedVersion) throw new ApiError(409, "VERSION_CONFLICT");
      for (const row of rows) {
        if (minutesOf(row.endTime) <= minutesOf(row.startTime)) throw new ApiError(422, "OVERLAPPING_RANGES");
      }
      const grouped = new Map<string, Database["schedules"]>();
      rows.forEach((row) => {
        const key = `${row.weekday}:${row.kind}`;
        grouped.set(key, [...(grouped.get(key) ?? []), row]);
      });
      for (const group of grouped.values()) {
        const ordered = [...group].sort((a, b) => minutesOf(a.startTime) - minutesOf(b.startTime));
        for (let index = 1; index < ordered.length; index += 1) {
          if (minutesOf(ordered[index].startTime) < minutesOf(ordered[index - 1].endTime)) throw new ApiError(422, "OVERLAPPING_RANGES");
        }
      }
      db.schedules = db.schedules.filter((item) => item.dentistId !== dentistId).concat(rows.map((row) => ({ ...row, dentistId })));
      db.scheduleVersion[dentistId] = expectedVersion + 1;
      const affected = futureOutside(dentistId, fromDate);
      audit(current.user.id, "save_schedule", "schedule", "success", { entityId: dentistId });
      commit();
      return { affected, version: db.scheduleVersion[dentistId] };
    },
    flag(ids: string[]) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch("/api/v1/schedules/appointments/flag", { method: "POST", auth: true, body: { ids } }));
        return;
      }
      requirePermission("schedules:manage");
      state().appointments.forEach((item) => {
        if (ids.includes(item.id)) item.needsReschedule = true;
      });
      commit();
    },
    addException(input: { dentistId: string; kind: Database["exceptions"][number]["kind"]; startsAt: string; endsAt: string; allDay: boolean; reason: string }) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ data: { row: Database["exceptions"][number]; affected: Appointment[] } }>("/api/v1/schedules/exceptions", {
            method: "POST",
            auth: true,
            body: input,
          }).then((res) => res.data),
        );
      }
      const current = requirePermission("schedules:manage");
      const row = { id: uid("ex"), ...input };
      state().exceptions.push(row);
      const affected = state().appointments.filter((item) => item.dentistId === input.dentistId && overlaps(item.startsAt, item.endsAt, input.startsAt, input.endsAt) && !["cancelled", "completed", "no_show"].includes(item.status));
      audit(current.user.id, "add_time_off", "schedule_exception", "success", { entityId: row.id });
      commit();
      return { row, affected };
    },
    deleteException(id: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch(`/api/v1/schedules/exceptions/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }));
        return;
      }
      requirePermission("schedules:manage");
      state().exceptions = state().exceptions.filter((item) => item.id !== id);
      commit();
    },
    addAssistant(input: { dentistId: string; assistantStaffId: string; validFrom: string; validTo?: string }) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch("/api/v1/schedules/assistants", { method: "POST", auth: true, body: input }));
        return;
      }
      requirePermission("staff:manage");
      state().assistants.push({ id: uid("as"), ...input });
      commit();
    },
    saveServices(dentistId: string, serviceIds: string[]) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() =>
          apiFetch(`/api/v1/schedules/dentists/${encodeURIComponent(dentistId)}/services`, { method: "PUT", auth: true, body: { serviceIds } }),
        );
        return;
      }
      requirePermission("schedules:manage");
      const db = state();
      db.dentistServices = db.dentistServices.filter((item) => item.dentistId !== dentistId).concat(serviceIds.map((serviceId) => ({ dentistId, serviceId })));
      commit();
    },
  },
  catalog: {
    all() {
      const db = state();
      return { services: db.services, categories: db.categories, packages: db.packages, discounts: db.discounts, dentistServices: db.dentistServices };
    },
    saveService(input: Partial<Database["services"][number]> & { code: string; nameAr: string; nameEn: string }) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ data: Database["services"][number] }>("/api/v1/catalog/services", { method: "POST", auth: true, body: input }).then((res) => res.data),
        );
      }
      const current = requirePermission("catalog:manage");
      const db = state();
      if (db.services.some((item) => item.code.toLowerCase() === input.code.toLowerCase() && item.id !== input.id)) throw new ApiError(422, "DUPLICATE_CODE");
      if (input.id) {
        const row = db.services.find((item) => item.id === input.id);
        if (!row) throw new ApiError(404, "NOT_FOUND");
        Object.assign(row, input);
        audit(current.user.id, "update_service", "service", "success", { entityId: row.id });
        commit();
        return row;
      }
      const row = { id: uid("sv"), categoryId: input.categoryId ?? db.categories[0].id, descriptionAr: input.descriptionAr, descriptionEn: input.descriptionEn, priceMinor: input.priceMinor ?? 0, durationMin: input.durationMin ?? 30, online: Boolean(input.online), requiresApproval: Boolean(input.requiresApproval), active: input.active !== false, code: input.code, nameAr: input.nameAr, nameEn: input.nameEn };
      db.services.push(row);
      audit(current.user.id, "create_service", "service", "success", { entityId: row.id });
      commit();
      return row;
    },
    saveCategory(input: Partial<Database["categories"][number]> & { nameAr: string; nameEn: string }) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ data: Database["categories"][number] }>("/api/v1/catalog/categories", { method: "POST", auth: true, body: input }).then((res) => res.data),
        );
      }
      requirePermission("catalog:manage");
      if (input.id) {
        const row = state().categories.find((item) => item.id === input.id);
        if (!row) throw new ApiError(404, "NOT_FOUND");
        Object.assign(row, input);
        commit();
        return row;
      }
      const row = { id: uid("cat"), sort: input.sort ?? state().categories.length + 1, active: input.active !== false, nameAr: input.nameAr, nameEn: input.nameEn };
      state().categories.push(row);
      commit();
      return row;
    },
    savePackage(input: Database["packages"][number]) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch("/api/v1/catalog/packages", { method: "POST", auth: true, body: { package: input } }));
        return;
      }
      requirePermission("catalog:manage");
      const index = state().packages.findIndex((item) => item.id === input.id);
      if (index >= 0) state().packages[index] = input;
      else state().packages.push({ ...input, id: input.id || uid("pkg") });
      commit();
    },
    saveDiscount(input: Database["discounts"][number]) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch("/api/v1/catalog/discounts", { method: "POST", auth: true, body: { discount: input } }));
        return;
      }
      requirePermission("catalog:manage");
      const index = state().discounts.findIndex((item) => item.id === input.id);
      if (index >= 0) state().discounts[index] = input;
      else state().discounts.push({ ...input, id: input.id || uid("dc") });
      commit();
    },
  },
  settings: {
    get() {
      requirePermission("settings:read");
      return state().settings;
    },
    save(patch: Partial<Database["settings"]>, expectedVersion: number) {
      if (clinicApiEnabled() && getAuthToken()) {
        return runServerMutation(() =>
          apiFetch<{ data: Database["settings"] }>("/api/v1/settings", { method: "PATCH", auth: true, body: { patch, expectedVersion } }).then(
            (res) => res.data,
          ),
        );
      }
      const current = requirePermission("settings:manage");
      const settings = state().settings;
      if (settings.version !== expectedVersion) throw new ApiError(409, "VERSION_CONFLICT");
      Object.assign(settings, patch, { version: settings.version + 1 });
      audit(current.user.id, "update_settings", "settings", "success", { after: patch as Record<string, unknown> });
      commit();
      return settings;
    },
    templates() {
      requirePermission("templates:manage");
      return state().templates;
    },
    saveTemplate(template: Database["templates"][number]) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch("/api/v1/templates", { method: "POST", auth: true, body: template }));
        return;
      }
      const current = requirePermission("templates:manage");
      const row = state().templates.find((item) => item.code === template.code && item.language === template.language);
      if (row) Object.assign(row, template);
      else state().templates.push(template);
      audit(current.user.id, "update_template", "template", "success", { entityId: template.code });
      commit();
    },
  },
  users: {
    list() {
      requirePermission("users:manage");
      return state().users.filter((item) => item.role !== "patient").map((item) => toPublic(item));
    },
    invite(input: { email: string; fullName: string; role: RoleCode; phone: string; language: "ar" | "en" }) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch("/api/v1/users/invite", { method: "POST", auth: true, body: input }));
        return;
      }
      const current = requirePermission("users:manage");
      if (state().users.some((item) => item.email.toLowerCase() === input.email.toLowerCase())) throw new ApiError(409, "EMAIL_EXISTS");
      const user: User = { id: uid("u"), email: input.email.trim(), password: "", fullName: input.fullName.trim(), phone: input.phone, role: input.role, status: "pending_verification", language: input.language, failedLoginCount: 0, extraPermissions: [], version: 1 };
      state().users.push(user);
      state().tokens.push({ id: uid("tk"), userId: user.id, kind: "invite", token: uid("invite"), expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString() });
      state().deliveries.unshift({ id: uid("d"), recipient: user.email, kind: "system", status: "queued", attempts: 0, at: new Date().toISOString() });
      audit(current.user.id, "invite_user", "user", "success", { entityId: user.id });
      commit();
    },
    update(id: string, patch: { role?: RoleCode; phone?: string; language?: "ar" | "en"; expectedVersion: number }) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch(`/api/v1/users/${encodeURIComponent(id)}`, { method: "PATCH", auth: true, body: patch }));
        return;
      }
      const current = requirePermission("users:manage");
      const user = state().users.find((item) => item.id === id);
      if (!user) throw new ApiError(404, "NOT_FOUND");
      if (user.version !== patch.expectedVersion) throw new ApiError(409, "VERSION_CONFLICT");
      if (patch.role) user.role = patch.role;
      if (patch.phone) user.phone = patch.phone;
      if (patch.language) user.language = patch.language;
      user.version += 1;
      audit(current.user.id, "update_user", "user", "success", { entityId: id, after: patch as Record<string, unknown> });
      commit();
    },
    setStatus(id: string, active: boolean, reason: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() =>
          apiFetch(`/api/v1/users/${encodeURIComponent(id)}/status`, { method: "POST", auth: true, body: { active, reason } }),
        );
        return;
      }
      const current = requirePermission("users:manage");
      const user = state().users.find((item) => item.id === id);
      if (!user || reason.trim().length < 3) throw new ApiError(422, "REASON_REQUIRED");
      const admins = state().users.filter((item) => item.role === "admin" && item.status === "active" && item.id !== user.id);
      if (!active && user.role === "admin" && admins.length === 0) throw new ApiError(422, "LAST_ADMIN");
      user.status = active ? "active" : "deactivated";
      if (!active) state().sessions.forEach((item) => {
        if (item.userId === id) item.revokedAt = new Date().toISOString();
      });
      audit(current.user.id, active ? "reactivate_user" : "deactivate_user", "user", "success", { entityId: id, after: { reason } });
      commit();
    },
    sendReset(id: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch(`/api/v1/users/${encodeURIComponent(id)}/reset-password`, { method: "POST", auth: true }));
        return;
      }
      requirePermission("users:manage");
      const user = state().users.find((item) => item.id === id);
      if (!user) throw new ApiError(404, "NOT_FOUND");
      state().tokens.push({ id: uid("tk"), userId: id, kind: "password_reset", token: uid("reset"), expiresAt: new Date(Date.now() + 2 * 3600_000).toISOString() });
      state().deliveries.unshift({ id: uid("d"), recipient: user.email, kind: "system", status: "queued", attempts: 0, at: new Date().toISOString() });
      commit();
    },
    matrix() {
      requirePermission("roles:manage");
      return state().roleGrants;
    },
    setGroup(role: RoleCode, codes: string[], enabled: boolean) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() =>
          apiFetch("/api/v1/roles/matrix", { method: "POST", auth: true, body: { role, codes, enabled } }),
        );
        return;
      }
      const current = requirePermission("roles:manage");
      const grants = new Set(state().roleGrants[role]);
      if (!enabled && role === "admin" && codes.includes("users:manage")) throw new ApiError(422, "LAST_ADMIN");
      codes.forEach((code) => (enabled ? grants.add(code) : grants.delete(code)));
      state().roleGrants[role] = [...grants];
      audit(current.user.id, "update_role", "role", "success", { entityId: role, after: { codes, enabled } });
      commit();
    },
    managers() {
      requirePermission("users:manage");
      return state().users.filter((item) => item.extraPermissions.includes("manager:approve") && item.status === "active").map((item) => toPublic(item));
    },
    setManager(id: string, enabled: boolean) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() =>
          apiFetch(`/api/v1/users/${encodeURIComponent(id)}/manager`, { method: "POST", auth: true, body: { enabled } }),
        );
        return;
      }
      const current = requirePermission("users:manage");
      const holders = state().users.filter((item) => item.extraPermissions.includes("manager:approve") && item.status === "active");
      const user = state().users.find((item) => item.id === id);
      if (!user) throw new ApiError(404, "NOT_FOUND");
      if (!enabled && holders.length <= 1 && holders.some((item) => item.id === id)) throw new ApiError(422, "LAST_MANAGER");
      user.extraPermissions = user.extraPermissions.filter((item) => item !== "manager:approve" && item !== "manager:override");
      if (enabled) user.extraPermissions.push("manager:approve", "manager:override");
      audit(current.user.id, enabled ? "grant_manager" : "revoke_manager", "user", "success", { entityId: id });
      commit();
    },
  },
  notifications: {
    list() {
      const current = actor();
      return state().notifications.filter((item) => item.userId === current.user.id);
    },
    count() {
      const current = actor();
      return state().notifications.filter((item) => item.userId === current.user.id && !item.isRead).length;
    },
    read(id: string) {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch(`/api/v1/notifications/${encodeURIComponent(id)}/read`, { method: "POST", auth: true }));
        return;
      }
      const current = actor();
      const row = state().notifications.find((item) => item.id === id && item.userId === current.user.id);
      if (row) row.isRead = true;
      commit();
    },
    readAll() {
      if (clinicApiEnabled() && getAuthToken()) {
        void runServerMutation(() => apiFetch("/api/v1/notifications/read-all", { method: "POST", auth: true }));
        return;
      }
      const current = actor();
      state().notifications.forEach((item) => {
        if (item.userId === current.user.id) item.isRead = true;
      });
      commit();
    },
    deliveries() {
      const current = actor();
      if (!current.permissions.includes("appointments:manage") && !current.permissions.includes("settings:manage")) throw new ApiError(403, "FORBIDDEN");
      return state().deliveries;
    },
    retry(id: string) {
      const current = actor();
      if (!current.permissions.includes("appointments:manage") && !current.permissions.includes("settings:manage")) throw new ApiError(403, "FORBIDDEN");
      const row = state().deliveries.find((item) => item.id === id);
      if (!row) throw new ApiError(404, "NOT_FOUND");
      row.attempts += 1;
      row.status = "queued";
      row.error = undefined;
      commit();
    },
  },
  audit: {
    list() {
      requirePermission("audit:read");
      return state().audit;
    },
  },
  dashboard() {
    const current = requirePermission("dashboard:read");
    const db = state();
    const tz = db.settings.timeZone;
    const today = todayIn(tz);
    const from = zonedDateTime(today, "00:00", tz).toISOString();
    const to = zonedDateTime(addDays(today, 1, tz), "00:00", tz).toISOString();
    const week = zonedDateTime(addDays(today, 7, tz), "00:00", tz).toISOString();
    const mine = (item: Appointment) => {
      if (current.user.role === "dentist") return item.dentistId === current.user.staffId;
      if (current.user.role === "assistant") return assistantDentists(current.user).includes(item.dentistId);
      return true;
    };
    const todayItems = db.appointments.filter((item) => mine(item) && item.startsAt >= from && item.startsAt < to && item.status !== "cancelled");
    return {
      today: todayItems,
      upcoming: db.appointments.filter((item) => mine(item) && item.startsAt >= to && item.startsAt < week && !["cancelled", "no_show"].includes(item.status)).length,
      pending: db.appointments.filter((item) => item.status === "pending").length,
      patients: db.patients.filter((item) => !item.archivedAt).length,
      conflicts: db.appointments.filter((item) => item.needsReschedule && !["cancelled", "completed"].includes(item.status)).length,
      claims: db.claims.filter((item) => item.status === "pending").length,
      guardians: db.guardians.filter((item) => item.status === "pending").length,
      expiring: db.guardians.filter((item) => item.status === "verified" && item.expiresOn && item.expiresOn <= addDays(today, db.settings.expiryWarningDays, tz)).length,
      failedMail: db.deliveries.filter((item) => item.status === "failed").length,
      waiting: db.waiting.filter((item) => item.status === "waiting" || item.status === "notified").length,
    };
  },
  async portalBook(input: { idempotencyKey: string; patientId: string; dentistId: string; startsAt: string; endsAt: string; serviceIds: string[] }) {
    const current = actor();
    if (!current.user.emailVerifiedAt) throw new ApiError(422, "UNVERIFIED");
    if (current.user.role !== "patient") throw new ApiError(403, "FORBIDDEN");
    const own = current.user.patientId === input.patientId;
    const link = state().guardians.find((item) => item.guardianUserId === current.user.id && item.patientId === input.patientId && item.status === "verified" && (!item.expiresOn || item.expiresOn >= todayIn(state().settings.timeZone)));
    if (!own && !link) throw new ApiError(404, "NOT_FOUND");
    return api.appointments.book({ ...input, notes: "", channel: link ? "guardian" : "online" }, true);
  },
  myLinks() {
    const current = actor();
    const db = state();
    return db.guardians.filter((item) => item.guardianUserId === current.user.id).map((item) => ({ ...item, child: db.patients.find((patient) => patient.id === item.patientId) }));
  },
  portalAppointments() {
    const current = actor();
    const ids = new Set<string>();
    if (current.user.patientId) ids.add(current.user.patientId);
    state().guardians.filter((item) => item.guardianUserId === current.user.id && item.status === "verified").forEach((item) => ids.add(item.patientId));
    return state().appointments.filter((item) => ids.has(item.patientId)).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  },
  requiredDocuments() {
    return state().settings.documents;
  },
  portalAddChild(input: { fullName?: string; dateOfBirth?: string; fileNumber?: string; relationship: "mother" | "father" | "legal_guardian" }) {
    const current = actor();
    if (current.user.role !== "patient") throw new ApiError(403, "FORBIDDEN");
    const db = state();
    let patient = input.fileNumber ? db.patients.find((item) => item.fileNumber.toLowerCase() === input.fileNumber!.trim().toLowerCase()) : undefined;
    if (input.fileNumber && !patient) throw new ApiError(404, "NOT_FOUND");
    if (!patient) {
      if (!input.fullName?.trim() || !input.dateOfBirth) throw new ApiError(422, "VALIDATION");
      if (!isMinor(input.dateOfBirth, db.settings.timeZone, 18)) throw new ApiError(422, "NOT_MINOR");
      patient = {
        id: uid("p"),
        fileNumber: fileNumber(),
        fullName: input.fullName.trim(),
        phone: "",
        dateOfBirth: input.dateOfBirth,
        gender: "other",
        noShowCount: 0,
        onlineBookingRestricted: false,
        registrationSource: "guardian",
        version: 1,
        createdAt: new Date().toISOString(),
      };
      db.patients.push(patient);
    }
    if (db.guardians.some((item) => item.patientId === patient!.id && item.guardianUserId === current.user.id && item.status !== "revoked")) throw new ApiError(409, "LINK_EXISTS");
    const link = { id: uid("g"), patientId: patient.id, guardianUserId: current.user.id, relationship: input.relationship, status: "pending" as const, requestedAt: new Date().toISOString(), documentsSeen: [] as string[] };
    db.guardians.push(link);
    commit();
    return link;
  },
  reassign(id: string, dentistId: string, startsAt?: string, endsAt?: string) {
    const current = requirePermission("appointments:manage");
    const appointment = state().appointments.find((item) => item.id === id);
    if (!appointment) throw new ApiError(404, "NOT_FOUND");
    const start = startsAt ?? appointment.startsAt;
    const end = endsAt ?? appointment.endsAt;
    const servicesOk = appointment.services.every((service) => state().dentistServices.some((item) => item.dentistId === dentistId && item.serviceId === service.serviceId));
    if (!servicesOk || slotTaken(dentistId, start, end, id)) throw new ApiError(409, "SLOT_TAKEN");
    appointment.dentistId = dentistId;
    appointment.startsAt = start;
    appointment.endsAt = end;
    appointment.needsReschedule = false;
    audit(current.user.id, "reassign", "appointment", "success", { entityId: id, patientId: appointment.patientId });
    commit();
  },
};

function nextAppointment(patientId: string) {
  return state()
    .appointments.filter((item) => item.patientId === patientId && new Date(item.startsAt) >= new Date() && !["cancelled", "no_show"].includes(item.status))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
}

function futureOutside(dentistId: string, fromDate: string) {
  const db = state();
  const from = zonedDateTime(fromDate, "00:00", db.settings.timeZone).toISOString();
  return db.appointments.filter((item) => {
    if (item.dentistId !== dentistId || item.startsAt < from || ["cancelled", "completed", "no_show"].includes(item.status)) return false;
    return issueFor(item.startsAt, item.endsAt, dentistId) === "OUTSIDE_WORKING_HOURS";
  });
}

export function landingPath(role: RoleCode) {
  if (role === "patient") return "/portal";
  if (role === "receptionist" || role === "assistant") return "/reception/calendar";
  return "/dashboard";
}

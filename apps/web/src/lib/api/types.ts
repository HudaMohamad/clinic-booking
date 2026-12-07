import type { Locale } from "@/i18n/routing";
import type { RoleCode } from "@/lib/auth/permissions";

export type Gender = "male" | "female" | "other";
export type UserStatus = "pending_verification" | "active" | "locked" | "deactivated";
export type AppointmentStatus = "pending" | "confirmed" | "checked_in" | "in_progress" | "completed" | "cancelled" | "no_show";
export type Channel = "reception" | "online" | "guardian";
export type GuardianStatus = "pending" | "verified" | "restricted" | "revoked" | "expired";
export type Relationship = "mother" | "father" | "legal_guardian";
export type ClaimStatus = "pending" | "approved" | "rejected";
export type WaitStatus = "waiting" | "notified" | "booked" | "expired" | "cancelled";
export type DeliveryStatus = "queued" | "sent" | "failed" | "abandoned";
export type ExceptionKind = "day_off" | "vacation" | "partial_absence" | "extra_hours";
export type NotificationKind =
  | "appointment_confirmed"
  | "appointment_reminder"
  | "appointment_changed"
  | "appointment_cancelled"
  | "waiting_list_slot"
  | "guardian_link"
  | "system";

export type User = {
  id: string;
  email: string;
  password: string;
  fullName: string;
  phone: string;
  role: RoleCode;
  status: UserStatus;
  language: Locale;
  emailVerifiedAt?: string;
  lastLoginAt?: string;
  failedLoginCount: number;
  lockedUntil?: string;
  patientId?: string;
  staffId?: string;
  extraPermissions: string[];
  address?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  emergencyRelationship?: string;
  version: number;
};

export type Patient = {
  id: string;
  fileNumber: string;
  userId?: string;
  fullName: string;
  altName?: string;
  phone: string;
  email?: string;
  dateOfBirth: string;
  gender: Gender;
  address?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  emergencyRelationship?: string;
  noShowCount: number;
  onlineBookingRestricted: boolean;
  archivedAt?: string;
  archiveReason?: string;
  registrationSource: "self" | "reception" | "guardian";
  version: number;
  createdAt: string;
};

export type Staff = {
  id: string;
  userId?: string;
  fullName: string;
  altName?: string;
  jobTitle: string;
  phone: string;
  hireDate: string;
  status: "active" | "inactive";
  isDentist: boolean;
  licenseNumber?: string;
  specializationIds: string[];
  acceptsOnline: boolean;
  photoUrl?: string;
  version: number;
};

export type ScheduleRow = {
  id: string;
  dentistId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  kind: "work" | "break";
};

export type Exception = {
  id: string;
  dentistId: string;
  kind: ExceptionKind;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  reason: string;
};

export type AssistantLink = {
  id: string;
  assistantStaffId: string;
  dentistId: string;
  validFrom: string;
  validTo?: string;
};

export type Service = {
  id: string;
  code: string;
  categoryId: string;
  nameAr: string;
  nameEn: string;
  descriptionAr?: string;
  descriptionEn?: string;
  priceMinor: number;
  durationMin: number;
  online: boolean;
  requiresApproval: boolean;
  active: boolean;
};

export type Category = { id: string; nameAr: string; nameEn: string; sort: number; active: boolean };
export type PackageItem = { serviceId: string; quantity: number };
export type ServicePackage = {
  id: string;
  nameAr: string;
  nameEn: string;
  priceMinor: number;
  validFrom: string;
  validTo: string;
  items: PackageItem[];
  active: boolean;
};
export type Discount = {
  id: string;
  nameAr: string;
  nameEn: string;
  kind: "percent" | "fixed";
  value: number;
  validFrom: string;
  validTo: string;
  active: boolean;
};

export type AppointmentService = { serviceId: string; durationMin: number; priceMinor: number };
export type Appointment = {
  id: string;
  patientId: string;
  dentistId: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  channel: Channel;
  bookedBy: string;
  services: AppointmentService[];
  notes: string;
  needsReschedule: boolean;
  seriesId?: string;
  version: number;
  createdAt: string;
};

export type StatusEvent = {
  id: string;
  appointmentId: string;
  from?: AppointmentStatus;
  to: AppointmentStatus;
  at: string;
  by: string;
  reason?: string;
};

export type GuardianLink = {
  id: string;
  patientId: string;
  guardianUserId: string;
  relationship: Relationship;
  status: GuardianStatus;
  requestedAt: string;
  verifiedBy?: string;
  expiresOn?: string;
  notes?: string;
  documentsSeen: string[];
};

export type Claim = {
  id: string;
  userId: string;
  patientId: string;
  fileNumber: string;
  fullName: string;
  dateOfBirth: string;
  status: ClaimStatus;
  requestedAt: string;
  note?: string;
  reason?: string;
};

export type Hold = { id: string; userId: string; dentistId: string; startsAt: string; endsAt: string; expiresAt: string };
export type Waiting = {
  id: string;
  patientId: string;
  serviceId: string;
  dentistId?: string;
  dateFrom: string;
  dateTo: string;
  timeFrom: string;
  timeTo: string;
  status: WaitStatus;
  joinedAt: string;
  notifyExpiresAt?: string;
};

export type AppNotification = {
  id: string;
  userId: string;
  kind: NotificationKind;
  titleKey: string;
  bodyKey: string;
  params: Record<string, string>;
  link?: string;
  isRead: boolean;
  createdAt: string;
  childName?: string;
};

export type Delivery = {
  id: string;
  notificationId?: string;
  recipient: string;
  kind: NotificationKind;
  status: DeliveryStatus;
  attempts: number;
  at: string;
  error?: string;
};

export type Audit = {
  id: string;
  at: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string;
  patientId?: string;
  result: "success" | "denied" | "error";
  ip: string;
  browser: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
};

export type Template = { code: string; language: Locale; subject: string; body: string };
export type Token = { id: string; userId: string; kind: "email_verify" | "password_reset" | "invite"; token: string; expiresAt: string; usedAt?: string };
export type Consent = { id: string; userId: string; kind: "terms" | "privacy"; version: string; at: string };
export type AuthSession = { id: string; userId: string; csrfToken: string; createdAt: string; expiresAt: string; revokedAt?: string; browser: string; ip: string };

export type Settings = {
  version: number;
  clinicNameAr: string;
  clinicNameEn: string;
  legalName: string;
  address: string;
  phone: string;
  email: string;
  logoDataUrl?: string;
  language: Locale;
  timeZone: string;
  welcomeAr: string;
  welcomeEn: string;
  currencyCode: string;
  currencySymbolAr: string;
  currencySymbolEn: string;
  decimals: number;
  minNoticeHours: number;
  horizonDays: number;
  holdMinutes: number;
  cancellationCutoffHours: number;
  noShowLimit: number;
  noShowGraceMinutes: number;
  reminderFirstHours: number;
  reminderFirstOn: boolean;
  reminderSecondHours: number;
  reminderSecondOn: boolean;
  waitlistWindowMinutes: number;
  idleMinutes: number;
  absoluteHours: number;
  minorAge: number;
  documents: { id: string; nameAr: string; nameEn: string }[];
  expiryWarningDays: number;
};

export type Database = {
  settings: Settings;
  roleGrants: Record<RoleCode, string[]>;
  users: User[];
  patients: Patient[];
  staff: Staff[];
  schedules: ScheduleRow[];
  scheduleVersion: Record<string, number>;
  exceptions: Exception[];
  assistants: AssistantLink[];
  categories: Category[];
  services: Service[];
  dentistServices: { dentistId: string; serviceId: string }[];
  packages: ServicePackage[];
  discounts: Discount[];
  appointments: Appointment[];
  history: StatusEvent[];
  guardians: GuardianLink[];
  claims: Claim[];
  holds: Hold[];
  waiting: Waiting[];
  notifications: AppNotification[];
  deliveries: Delivery[];
  audit: Audit[];
  templates: Template[];
  tokens: Token[];
  consents: Consent[];
  sessions: AuthSession[];
  idempotency: Record<string, string>;
  fileSeq: number;
  specializations: { id: string; nameAr: string; nameEn: string }[];
};

export type PublicUser = {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: RoleCode;
  language: Locale;
  emailVerifiedAt?: string;
  patientId?: string;
  staffId?: string;
  permissions: string[];
  status: UserStatus;
  address?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  emergencyRelationship?: string;
  version: number;
  lastLoginAt?: string;
};

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

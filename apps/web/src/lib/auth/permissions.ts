export const ROLES = ["admin", "receptionist", "dentist", "accountant", "assistant", "patient"] as const;
export type RoleCode = (typeof ROLES)[number];

export const GROUPS = [
  {
    id: "users_settings",
    codes: ["users:manage", "roles:manage", "settings:read", "settings:manage", "templates:manage"],
  },
  {
    id: "patients",
    codes: ["patients:read", "patients:write", "patients:archive", "patients:search"],
  },
  {
    id: "guardians",
    codes: ["guardians:manage", "guardians:verify"],
  },
  {
    id: "workforce",
    codes: ["staff:read", "staff:manage", "schedules:read", "schedules:manage"],
  },
  {
    id: "services",
    codes: ["catalog:read", "catalog:manage"],
  },
  {
    id: "appointments",
    codes: ["appointments:read", "appointments:book", "appointments:manage", "appointments:status", "waitlist:manage"],
  },
] as const;

export const SEEDED_GRANTS: Record<RoleCode, string[]> = {
  admin: [
    ...GROUPS.flatMap((group) => [...group.codes]),
    "dashboard:read",
    "audit:read",
    "portal:self",
  ],
  receptionist: [
    "settings:read",
    "patients:read",
    "patients:write",
    "patients:archive",
    "patients:search",
    "guardians:manage",
    "guardians:verify",
    "staff:read",
    "schedules:read",
    "catalog:read",
    "appointments:read",
    "appointments:book",
    "appointments:manage",
    "appointments:status",
    "waitlist:manage",
    "dashboard:read",
  ],
  dentist: ["settings:read", "patients:read", "staff:read", "schedules:read", "catalog:read", "appointments:read", "appointments:status", "dashboard:read"],
  accountant: ["settings:read", "patients:read", "patients:search", "staff:read", "schedules:read", "catalog:read", "appointments:read", "dashboard:read"],
  assistant: ["settings:read", "patients:read", "patients:search", "staff:read", "schedules:read", "catalog:read", "appointments:read", "appointments:status", "dashboard:read"],
  patient: ["catalog:read", "dashboard:read", "portal:self"],
};

export function hasPermission(permissions: string[], code: string) {
  return permissions.includes(code);
}

export function canSearchPatients(role: RoleCode, permissions: string[]) {
  return role !== "dentist" && permissions.includes("patients:search");
}

export function canBook(permissions: string[]) {
  return permissions.includes("appointments:book");
}

export function canManageAppointments(permissions: string[]) {
  return permissions.includes("appointments:manage");
}

export function isManager(permissions: string[]) {
  return permissions.includes("manager:approve");
}

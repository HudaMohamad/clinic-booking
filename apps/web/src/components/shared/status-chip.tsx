"use client";

import { cn } from "@/lib/cn";
import { Activity, Archive, Bell, CalendarCheck, Check, CheckCheck, Clock, Hourglass, Lock, Minus, ShieldAlert, ShieldCheck, ShieldOff, User, UserCheck, UserX, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

const ICONS = {
  clock: Clock,
  calendarCheck: CalendarCheck,
  userCheck: UserCheck,
  activity: Activity,
  checkCheck: CheckCheck,
  xCircle: XCircle,
  userX: UserX,
  hourglass: Hourglass,
  shieldCheck: ShieldCheck,
  shieldAlert: ShieldAlert,
  shieldOff: ShieldOff,
  archive: Archive,
  user: User,
  lock: Lock,
  bell: Bell,
  check: Check,
  minus: Minus,
};

export function StatusChip({ status }: { status: string }) {
  const t = useTranslations("status");
  const map: Record<string, { icon: keyof typeof ICONS; className: string }> = {
    pending: { icon: "clock", className: "border border-dashed border-muted bg-surface text-text" },
    confirmed: { icon: "calendarCheck", className: "bg-mint text-brand" },
    checked_in: { icon: "userCheck", className: "border-[1.5px] border-brand bg-surface text-brand" },
    in_progress: { icon: "activity", className: "bg-brand text-white" },
    completed: { icon: "checkCheck", className: "border border-border bg-surface text-brand" },
    cancelled: { icon: "xCircle", className: "bg-bg text-text" },
    no_show: { icon: "userX", className: "bg-danger-tint text-danger" },
    guardian_pending: { icon: "hourglass", className: "border border-dashed border-muted bg-surface text-text" },
    verified: { icon: "shieldCheck", className: "bg-mint text-brand" },
    restricted: { icon: "shieldAlert", className: "bg-warning-tint text-warning-text" },
    revoked: { icon: "shieldOff", className: "bg-bg text-text" },
    expired: { icon: "shieldOff", className: "bg-bg text-text" },
    archived: { icon: "archive", className: "bg-bg text-text" },
    minor: { icon: "user", className: "bg-mint text-brand" },
    restricted_booking: { icon: "lock", className: "bg-warning-tint text-warning-text" },
    waiting: { icon: "hourglass", className: "border border-dashed border-muted bg-surface text-text" },
    notified: { icon: "bell", className: "border-[1.5px] border-brand bg-surface text-brand" },
    booked: { icon: "check", className: "bg-mint text-brand" },
    queued: { icon: "clock", className: "border border-dashed border-muted bg-surface text-text" },
    sent: { icon: "check", className: "bg-mint text-brand" },
    failed: { icon: "xCircle", className: "bg-danger-tint text-danger" },
    abandoned: { icon: "minus", className: "bg-bg text-text" },
    active: { icon: "check", className: "bg-mint text-brand" },
    inactive: { icon: "minus", className: "bg-bg text-text" },
    success: { icon: "check", className: "bg-mint text-brand" },
    denied: { icon: "xCircle", className: "bg-danger-tint text-danger" },
    error: { icon: "shieldAlert", className: "bg-warning-tint text-warning-text" },
    approved: { icon: "check", className: "bg-mint text-brand" },
    rejected: { icon: "xCircle", className: "bg-danger-tint text-danger" },
    claim_pending: { icon: "hourglass", className: "border border-dashed border-muted bg-surface text-text" },
  };
  const item = map[status] ?? map.pending;
  const Icon = ICONS[item.icon];
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2 text-caption font-medium", item.className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {t(status as "pending")}
    </span>
  );
}

export function IconLabel({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      {icon}
      {children}
    </span>
  );
}

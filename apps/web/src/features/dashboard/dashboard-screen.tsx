"use client";

import { useFmt, useSession } from "@/components/providers";
import { Pagination } from "@/components/shared/pagination";
import { StatusChip } from "@/components/shared/status-chip";
import { Button, EmptyState, Skeleton } from "@/components/ui/ui";
import { Link, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api/db";
import { canBook } from "@/lib/auth/permissions";
import { addDays, todayIn, zonedDateTime, zonedParts } from "@/lib/time";
import { cn } from "@/lib/cn";
import { Calendar, CalendarCheck, CheckCheck, ClipboardList, Clock, Eye, LayoutDashboard, Plus, RefreshCw, Search, Stethoscope, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type ReactNode } from "react";

const PAGE_SIZE = 5;

export function DashboardScreen() {
  const { user, ready } = useSession();
  const t = useTranslations();
  const fmt = useFmt();
  const router = useRouter();
  const [tick, setTick] = useState(0);
  const [updated, setUpdated] = useState<Date | null>(null);
  useEffect(() => {
    setUpdated(new Date());
    const timer = window.setInterval(() => { setTick((value) => value + 1); setUpdated(new Date()); }, 60000);
    return () => window.clearInterval(timer);
  }, []);
  if (!ready || !user) return <Skeleton className="h-64" />;
  const data = api.dashboard();
  void tick;
  const dentists = api.staff.list();
  const dentistCount = dentists.filter((item) => item.isDentist && item.status === "active").length;
  const patients = user.role === "dentist" ? [] : api.patients.list({});
  const nameOf = (id: string) => patients.find((item) => item.id === id)?.fullName ?? api.patients.label(id).fullName;
  const phoneOf = (id: string) => patients.find((item) => item.id === id)?.phone ?? api.patients.label(id).phone;
  const dentistName = (id: string) => dentists.find((item) => item.id === id)?.fullName ?? "";
  const book = canBook(user.permissions) ? <Button onClick={() => router.push("/reception/calendar/new")}><Plus className="h-4 w-4" />{t("dashboard.newAppointment")}</Button> : null;

  if (user.role === "accountant") {
    return (
      <DashboardFrame title={t("dashboard.title")} action={null}>
        <KpiCard href="/dashboard" icon={Calendar} tone="mint" label={t("dashboard.kpiToday")} value={String(data.today.length)} />
        <p className="sm:col-span-2 md:col-span-3 rounded-card border border-border bg-surface p-5 text-muted shadow-1">{t("dashboard.financeNote")}</p>
      </DashboardFrame>
    );
  }

  if (user.role === "dentist" || user.role === "assistant") {
    const next = [...data.today].sort((a, b) => a.startsAt.localeCompare(b.startsAt)).find((item) => new Date(item.endsAt) > new Date());
    return (
      <DashboardFrame title={user.role === "dentist" ? t("nav.myDay") : t("dashboard.title")} action={book}>
        <KpiCard href="/reception/calendar" icon={Calendar} tone="mint" label={t("dashboard.kpiToday")} value={String(data.today.length)} />
        <KpiCard href="/reception/calendar" icon={CalendarCheck} tone="primary" label={t("dashboard.kpiUpcoming")} value={String(data.upcoming)} hint={t("dashboard.kpiUpcomingHint")} />
        <KpiCard href="/reception/calendar" icon={Clock} tone="warning" label={t("dashboard.weekCount")} value={String(data.upcoming)} />
        <div className="sm:col-span-2 md:col-span-3">
          {next ? (
            <section className="mb-4 rounded-card border border-border bg-surface p-5 shadow-1">
              <h2 className="mb-2 text-card font-semibold">{t("dashboard.nextCard")}</h2>
              <AppointmentLine item={next} name={nameOf(next.patientId)} dentist={dentistName(next.dentistId)} fmt={fmt} />
            </section>
          ) : <EmptyState icon={<Calendar className="h-12 w-12" />} text={t("calendar.empty")} />}
          <AppointmentsTable
            items={data.today}
            nameOf={nameOf}
            phoneOf={phoneOf}
            dentistName={dentistName}
            fmt={fmt}
            title={user.role === "assistant" ? t("dashboard.assignedToday") : t("dashboard.todaySchedule")}
          />
        </div>
      </DashboardFrame>
    );
  }

  if (user.role === "receptionist") {
    const cards = [
      { href: "/reception/calendar", icon: Calendar, tone: "mint" as const, label: t("dashboard.checkIn"), value: String(data.today.length) },
      { href: "/pending-bookings", icon: ClipboardList, tone: "warning" as const, label: t("dashboard.kpiPending"), value: String(data.pending) },
      { href: "/waiting-list", icon: Clock, tone: "primary" as const, label: t("dashboard.waitMatches"), value: String(data.waiting) },
      { href: "/reception/calendar", icon: RefreshCw, tone: "danger" as const, label: t("dashboard.rescheduleNeeded"), value: String(data.conflicts) },
      { href: "/patients/claims", icon: Users, tone: "mint" as const, label: t("dashboard.claimsWaiting"), value: String(data.claims) },
      { href: "/patients/guardian-links", icon: Users, tone: "primary" as const, label: t("dashboard.guardianWaiting"), value: String(data.guardians) },
    ];
    return (
      <DashboardFrame title={t("dashboard.title")} action={book}>
        {cards.map((item) => <KpiCard key={item.label} {...item} />)}
        <div className="sm:col-span-2 md:col-span-3">
          <AppointmentsTable items={data.today} nameOf={nameOf} phoneOf={phoneOf} dentistName={dentistName} fmt={fmt} title={t("dashboard.todaySchedule")} />
        </div>
      </DashboardFrame>
    );
  }

  const recent = api.appointments.list({ includeCancelled: true }).slice().sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return (
    <DashboardFrame title={t("dashboard.title")} action={book} updated={updated ? t("common.updated", { time: fmt.time(updated.toISOString()) }) : undefined}>
      <KpiCard href="/patients" icon={Users} tone="mint" label={t("dashboard.kpiPatients")} value={String(data.patients)} />
      <KpiCard href="/reception/calendar" icon={CalendarCheck} tone="primary" label={t("dashboard.kpiUpcoming")} value={String(data.upcoming)} hint={t("dashboard.kpiUpcomingHint")} />
      <KpiCard href="/admin/staff" icon={Stethoscope} tone="action" label={t("dashboard.kpiDentists")} value={String(dentistCount)} />
      <KpiCard href="/reception/calendar" icon={Calendar} tone="warning" label={t("dashboard.kpiToday")} value={String(data.today.length)} hint={t("dashboard.completedOf", { done: data.today.filter((item) => item.status === "completed").length, total: data.today.length })} />
      <KpiCard href="/reception/calendar" icon={CheckCheck} tone="mint" label={t("dashboard.statCompleted")} value={String(countStatus("completed", "month", fmt.tz))} hint={t("dashboard.thisMonth")} />
      <KpiCard href="/pending-bookings" icon={ClipboardList} tone="danger" label={t("dashboard.kpiPending")} value={String(data.pending)} />
      <div className="sm:col-span-2 md:col-span-3">
        <AppointmentsTable items={recent} nameOf={nameOf} phoneOf={phoneOf} dentistName={dentistName} fmt={fmt} title={t("dashboard.recentAppointments")} />
      </div>
    </DashboardFrame>
  );
}

function DashboardFrame({ title, action, updated, children }: { title: string; action: ReactNode; updated?: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-page-title font-semibold text-brand">
          <LayoutDashboard className="h-6 w-6 shrink-0" />
          {title}
        </h1>
        {action}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">{children}</div>
      {updated ? <p className="mt-4 flex items-center gap-2 text-caption text-muted"><RefreshCw className="h-4 w-4" />{updated}</p> : null}
    </div>
  );
}

function KpiCard({ href, icon: Icon, tone, label, value, hint }: { href: string; icon: typeof Users; tone: "mint" | "primary" | "action" | "warning" | "danger"; label: string; value: string; hint?: string }) {
  const tones = {
    mint: "bg-mint text-brand",
    primary: "bg-mint text-primary",
    action: "bg-mint text-action",
    warning: "bg-warning-tint text-warning-text",
    danger: "bg-danger-tint text-danger",
  } as const;
  return (
    <Link href={href} className="flex items-center gap-4 rounded-card border border-border bg-surface p-4 shadow-1 transition-shadow hover:shadow-2">
      <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-full", tones[tone])}>
        <Icon className="h-6 w-6" />
      </span>
      <span className="min-w-0">
        <span className="block text-kpi font-bold tabular leading-9">{value}</span>
        <span className="block truncate text-table text-muted">{label}</span>
        {hint ? <span className="block text-caption text-muted">{hint}</span> : null}
      </span>
    </Link>
  );
}

function AppointmentsTable({
  items,
  nameOf,
  phoneOf,
  dentistName,
  fmt,
  title,
}: {
  items: { id: string; startsAt: string; patientId: string; dentistId: string; status: string }[];
  nameOf: (id: string) => string;
  phoneOf: (id: string) => string;
  dentistName: (id: string) => string;
  fmt: ReturnType<typeof useFmt>;
  title: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => [nameOf(item.patientId), phoneOf(item.patientId), dentistName(item.dentistId)].some((value) => value.toLowerCase().includes(q)));
  }, [items, query, nameOf, phoneOf, dentistName]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const rows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  useEffect(() => { setPage(0); }, [query]);
  return (
    <section className="rounded-card border border-border bg-surface p-4 shadow-1 sm:p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="flex items-center gap-2 text-card font-semibold">
          <Calendar className="h-5 w-5 text-brand" />
          {title}
        </h2>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative block min-w-0 sm:w-56">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input className="h-10 w-full rounded-full border border-muted bg-bg ps-9 pe-3 text-table outline-none placeholder:text-muted focus:border-primary" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("dashboard.searchAppointments")} aria-label={t("dashboard.searchAppointments")} />
          </label>
          <Link className="text-center text-caption font-semibold text-action" href="/reception/calendar">{t("common.viewAll")}</Link>
        </div>
      </div>
      {rows.length === 0 ? <EmptyState text={t("calendar.empty")} /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-start text-table">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="py-2 pe-3 font-medium">{t("common.patient")}</th>
                <th className="py-2 pe-3 font-medium">{t("common.phone")}</th>
                <th className="py-2 pe-3 font-medium">{t("common.dentist")}</th>
                <th className="py-2 pe-3 font-medium">{t("common.date")}</th>
                <th className="py-2 pe-3 font-medium">{t("common.status")}</th>
                <th className="py-2 font-medium">{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id} className="border-b border-border last:border-0">
                  <td className="py-3 pe-3 font-medium">{nameOf(item.patientId)}</td>
                  <td className="py-3 pe-3"><bdi className="bdi-ltr">{phoneOf(item.patientId) || "—"}</bdi></td>
                  <td className="py-3 pe-3">{dentistName(item.dentistId)}</td>
                  <td className="py-3 pe-3 tabular">{fmt.date(item.startsAt)}</td>
                  <td className="py-3 pe-3"><StatusChip status={item.status} /></td>
                  <td className="py-3">
                    <button type="button" className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-caption text-action hover:bg-mint" onClick={() => router.push(`/reception/calendar?appointment=${item.id}`)}>
                      <Eye className="h-3.5 w-3.5" />
                      {t("calendar.view")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {filtered.length > PAGE_SIZE ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-caption text-muted">
          <p>{t("common.showing", { from: current * PAGE_SIZE + 1, to: current * PAGE_SIZE + rows.length, total: filtered.length })}</p>
          <Pagination page={current} pages={pages} onPage={setPage} previous={t("common.previous")} next={t("common.next")} />
        </div>
      ) : null}
    </section>
  );
}

function AppointmentLine({ item, name, dentist, fmt }: { item: { startsAt: string; status: string }; name: string; dentist: string; fmt: ReturnType<typeof useFmt> }) {
  return <p>{fmt.time(item.startsAt)} · {name} · {dentist} <StatusChip status={item.status} /></p>;
}

function range(period: "month" | "last" | "three" | "custom", tz: string) {
  const today = todayIn(tz);
  const parts = zonedParts(zonedDateTime(today, "12:00", tz), tz);
  const startThis = `${parts.year}-${String(parts.month).padStart(2, "0")}-01`;
  if (period === "last") {
    const prev = addDays(startThis, -1, tz);
    const prevParts = zonedParts(zonedDateTime(prev, "12:00", tz), tz);
    return { from: `${prevParts.year}-${String(prevParts.month).padStart(2, "0")}-01`, to: startThis };
  }
  if (period === "three") return { from: addDays(today, -90, tz), to: addDays(today, 1, tz) };
  return { from: startThis, to: addDays(today, 1, tz) };
}

function inPeriod(iso: string, period: "month" | "last" | "three" | "custom", tz: string) {
  const { from, to } = range(period, tz);
  const date = zonedParts(new Date(iso), tz).date;
  return date >= from && date < to;
}

function countStatus(status: string, period: "month" | "last" | "three" | "custom", tz: string) {
  return api.appointments.list({ includeCancelled: true }).filter((item) => item.status === status && inPeriod(item.startsAt, period, tz)).length;
}

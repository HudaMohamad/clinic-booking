"use client";

import { useFmt, useSession } from "@/components/providers";
import { useUi } from "@/components/ui/ui";
import { StatusChip } from "@/components/shared/status-chip";
import { Button, Dialog, Select, TextArea } from "@/components/ui/ui";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError, api } from "@/lib/api/db";
import type { AppointmentStatus } from "@/lib/api/types";
import { canBook, canManageAppointments, isManager } from "@/lib/auth/permissions";
import { ageParts } from "@/lib/format";
import { addDays, todayIn, weekStartsOn, zonedDateTime, zonedParts } from "@/lib/time";
import { cn } from "@/lib/cn";
import type { EventDropArg } from "@fullcalendar/core";
import arLocale from "@fullcalendar/core/locales/ar";
import interactionPlugin from "@fullcalendar/interaction";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import dayGridPlugin from "@fullcalendar/daygrid";
import { CalendarDays, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

export function CalendarScreen() {
  const { user } = useSession();
  const t = useTranslations();
  const fmt = useFmt();
  const locale = useLocale();
  const router = useRouter();
  const ui = useUi();
  const params = useSearchParams();
  const staff = api.staff.list().filter((item) => item.isDentist && item.status === "active");
  const own = user?.role === "dentist" ? staff.filter((item) => item.id === user.staffId) : user?.role === "assistant" ? staff.filter((item) => api.schedules.get(item.id).assistants.some((link) => link.assistantStaffId === user.staffId)) : staff;
  const [dentistId, setDentistId] = useState(own[0]?.id ?? "");
  const [view, setView] = useState<"timeGridDay" | "timeGridWeek" | "dayGridMonth" | "list">("timeGridDay");
  const [showCancelled, setShowCancelled] = useState(false);
  const [status, setStatus] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [showConflicts, setShowConflicts] = useState(params.get("conflicts") === "1");
  const [openId, setOpenId] = useState(params.get("appointment"));
  const [flash, setFlash] = useState(false);
  const [canDrag, setCanDrag] = useState(false);
  const services = api.catalog.all().services;
  const date = todayIn(fmt.tz);
  const from = zonedDateTime(addDays(date, -40, fmt.tz), "00:00", fmt.tz).toISOString();
  const to = zonedDateTime(addDays(date, 60, fmt.tz), "00:00", fmt.tz).toISOString();
  const listed = api.appointments.list({ from, to, dentistIds: view === "timeGridDay" ? [dentistId] : own.map((item) => item.id), includeCancelled: showCancelled, statuses: status ? [status as AppointmentStatus] : undefined, serviceId: serviceId || undefined });
  const conflicts = user && canManageAppointments(user.permissions) ? api.appointments.conflicts() : [];
  const conflictIds = new Set(conflicts.map((item) => item.id));
  const rows = showConflicts ? listed.filter((item) => conflictIds.has(item.id)) : listed;
  const events = rows.map((item) => {
    const label = api.patients.label(item.patientId);
    return { id: item.id, title: label.fullName, start: item.startsAt, end: item.endsAt, classNames: [`appt-${item.status}`], extendedProps: item };
  });
  const book = user && canBook(user.permissions);
  useEffect(() => {
    setCanDrag(window.matchMedia("(min-width: 1024px)").matches);
    const timer = window.setInterval(() => setFlash(true), 60000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => { if (flash) { const timer = window.setTimeout(() => setFlash(false), 3000); return () => window.clearTimeout(timer); } }, [flash]);
  const summaryCount = rows.filter((item) => zonedParts(new Date(item.startsAt), fmt.tz).date === date).length;
  const summaryPending = rows.filter((item) => item.status === "pending" && zonedParts(new Date(item.startsAt), fmt.tz).date === date).length;
  const views = [
    { id: "timeGridDay" as const, label: t("calendar.day") },
    { id: "timeGridWeek" as const, label: t("calendar.week") },
    { id: "dayGridMonth" as const, label: t("calendar.month") },
    { id: "list" as const, label: t("calendar.list") },
  ];
  const statusOptions = [
    { value: "", label: t("common.status") },
    ...["pending", "confirmed", "checked_in", "in_progress", "completed", "no_show"].map((item) => ({ value: item, label: t(`status.${item}` as "status.pending") })),
  ];
  const serviceOptions = [{ value: "", label: t("common.service") }, ...services.map((item) => ({ value: item.id, label: locale === "ar" ? item.nameAr : item.nameEn }))];
  const resetFilters = () => {
    setStatus("");
    setServiceId("");
    setShowCancelled(false);
    setShowConflicts(false);
  };
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-page-title font-semibold text-brand">
          <CalendarDays className="h-6 w-6 shrink-0" />
          {t("calendar.title")}
        </h1>
        {book ? <Button className="hidden sm:inline-flex" onClick={() => router.push("/reception/calendar/new")}><Plus className="h-4 w-4" />{t("calendar.new")}</Button> : null}
      </div>
      <div className="relative z-20 mb-4 flex flex-nowrap items-center gap-2 overflow-visible rounded-card border border-border bg-surface p-3 shadow-1">
        <div className="flex h-10 shrink-0 items-center rounded-control bg-bg p-1">
          {views.map((item) => (
            <button key={item.id} type="button" className={cn("h-8 rounded-control px-2 text-table font-medium text-text transition-colors hover:bg-mint hover:text-brand", view === item.id && "bg-mint font-semibold text-brand")} onClick={() => setView(item.id)}>{item.label}</button>
          ))}
        </div>
        <Select className="w-[110px] shrink-0" value={status} onChange={setStatus} options={statusOptions} />
        <Select className="w-[110px] shrink-0" value={serviceId} onChange={setServiceId} options={serviceOptions} />
        <label className="flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-control border border-muted bg-surface px-2 text-table text-text">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={showCancelled} onChange={(event) => setShowCancelled(event.target.checked)} />
          {t("calendar.showCancelled")}
        </label>
        <Button variant="secondary" className="shrink-0 px-3 min-w-0" onClick={resetFilters}>{t("calendar.resetFilters")}</Button>
        {conflicts.length ? (
          <Button
            variant="secondary"
            className={cn("shrink-0 min-w-0 border-warning bg-warning-tint px-3 text-warning-text hover:bg-warning-tint", showConflicts && "ring-1 ring-warning")}
            onClick={() => { setShowConflicts(true); setView("list"); }}
          >
            {t("calendar.conflictBtn", { count: conflicts.length })}
          </Button>
        ) : null}
        <div className="ms-auto flex shrink-0 items-center gap-2">
          <span className="flex h-10 items-center whitespace-nowrap text-table text-muted">{t("calendar.summary", { count: summaryCount, pending: summaryPending })}</span>
          {flash ? <span className="flex h-10 items-center whitespace-nowrap rounded-control bg-mint px-3 text-caption text-brand">{t("calendar.updated")}</span> : null}
        </div>
      </div>
      {view === "timeGridDay" ? (
        <div className="mb-4 flex gap-2 overflow-auto">
          {own.map((item) => (
            <button key={item.id} type="button" className={cn("rounded-full border border-border px-3 py-2 text-table text-text transition-colors hover:bg-mint hover:text-brand", dentistId === item.id && "border-transparent bg-mint font-semibold text-brand")} onClick={() => setDentistId(item.id)}>{item.fullName}</button>
          ))}
          {user?.role === "admin" && dentistId ? <Link className="self-center text-action underline" href={`/admin/dentists/${dentistId}/schedule`}>{t("calendar.editSchedule")}</Link> : null}
        </div>
      ) : null}
      {view === "list" ? (
        <ul className="space-y-2">
          {rows.map((item) => {
            const label = api.patients.label(item.patientId);
            return <li key={item.id}><button type="button" className="flex w-full items-center gap-3 rounded-card border border-border bg-surface p-3 text-start text-text shadow-1 transition-colors hover:bg-mint" onClick={() => setOpenId(item.id)}><span className="tabular">{fmt.time(item.startsAt)}</span><span className="flex-1">{label.fullName}</span><span>{services.find((service) => service.id === item.services[0]?.serviceId)?.[locale === "ar" ? "nameAr" : "nameEn"]}</span><StatusChip status={item.status} /></button></li>;
          })}
          {rows.length === 0 ? <li className="text-muted">{t("calendar.empty")}</li> : null}
        </ul>
      ) : (
        <div className="rounded-card border border-border bg-surface p-3 shadow-1 sm:p-4">
          <FullCalendar
            key={`${view}-${locale}`}
            plugins={[timeGridPlugin, dayGridPlugin, interactionPlugin]}
            initialView={view}
            locale={locale === "ar" ? arLocale : "en"}
            direction={locale === "ar" ? "rtl" : "ltr"}
            firstDay={weekStartsOn(locale === "ar" ? "ar" : "en")}
            headerToolbar={{ start: "today prev title next", center: "", end: "" }}
            allDaySlot={false}
            slotDuration="00:15:00"
            slotMinTime="08:00:00"
            slotMaxTime="20:00:00"
            nowIndicator
            editable={Boolean(book) && canDrag}
            events={events}
            eventClick={(info) => setOpenId(info.event.id)}
            dateClick={(info) => { if (book) router.push(`/reception/calendar/new?dentist=${dentistId}&at=${encodeURIComponent(info.date.toISOString())}`); }}
            eventDrop={(info) => onDrop(info, ui, t("calendar.moveTitle"), t("calendar.moveBody", { from: fmt.time(info.oldEvent.start!.toISOString()), to: fmt.time(info.event.start!.toISOString()) }))}
            height="auto"
          />
        </div>
      )}
      {book ? <Button className="fixed bottom-4 end-4 z-20 h-14 w-14 rounded-full sm:hidden" size="icon" aria-label={t("calendar.new")} onClick={() => router.push("/reception/calendar/new")}><Plus /></Button> : null}
      <AppointmentDrawer id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

async function onDrop(info: EventDropArg, ui: ReturnType<typeof useUi>, title: string, body: string) {
  const reason = await ui.confirm({ title, body, confirm: title });
  if (reason === null || !info.event.start || !info.event.end) {
    info.revert();
    return;
  }
  try {
    await api.appointments.reschedule(info.event.id, { dentistId: String(info.event.extendedProps.dentistId), startsAt: info.event.start.toISOString(), endsAt: info.event.end.toISOString(), serviceIds: info.event.extendedProps.services.map((item: { serviceId: string }) => item.serviceId) });
  } catch {
    info.revert();
    ui.toast("error", "SLOT_TAKEN");
  }
}

function AppointmentDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { user } = useSession();
  const t = useTranslations();
  const fmt = useFmt();
  const locale = useLocale();
  const ui = useUi();
  const router = useRouter();
  const item = id ? api.appointments.get(id) : null;
  const patient = item ? api.patients.label(item.patientId) : null;
  const services = api.catalog.all().services;
  const dentist = item ? api.staff.list().find((row) => row.id === item.dentistId) : null;
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [history, setHistory] = useState(false);
  useEffect(() => setNotes(item?.notes ?? ""), [item?.notes]);
  if (!user || !item || !patient) return null;
  const manage = canManageAppointments(user.permissions);
  const manager = isManager(user.permissions);
  const dentistUser = user.role === "dentist" && user.staffId === item.dentistId;
  const assistant = user.role === "assistant";
  const price = item.services.reduce((sum, service) => sum + service.priceMinor, 0);
  const age = ageParts(patient.dateOfBirth, fmt.tz);
  const act = async (to: AppointmentStatus) => {
    const needsReason = to === "cancelled" || to === "no_show";
    const reason = needsReason ? await ui.confirm({ title: t("calendar.cancelTitle"), body: t("calendar.cancelBody"), confirm: t("common.confirm"), destructive: true, reason: true }) : "";
    if (reason === null) return;
    try { api.appointments.transition(item.id, to, reason || undefined); } catch (caught) { ui.toast("error", t(`errors.${caught instanceof ApiError ? caught.code : "NETWORK"}` as "errors.NETWORK")); }
  };
  return (
    <Dialog open title={patient.fullName} half onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {user.role === "dentist" ? <span className="text-section font-semibold">{patient.fullName}</span> : <Link className="text-section font-semibold text-action underline" href={`/patients/${patient.id}?from=calendar&appointment=${item.id}`}>{patient.fullName}</Link>}
          <bdi className="bdi-ltr text-caption">{patient.fileNumber}</bdi>
          <StatusChip status={item.status} />
        </div>
        <p>{age.years < 5 ? t("calendar.ageDetail", age) : t("calendar.age", { years: age.years })}</p>
        {(user.role === "admin" || user.role === "receptionist") && (patient.onlineBookingRestricted || patient.noShowCount) ? (
          <div className="flex gap-2"><StatusChip status="restricted_booking" /><span>{t("calendar.noShowCount", { count: patient.noShowCount })}</span></div>
        ) : null}
        <p>{item.services.map((service) => services.find((row) => row.id === service.serviceId)?.[locale === "ar" ? "nameAr" : "nameEn"]).join(", ")}</p>
        <p>{dentist?.fullName}</p>
        <p className="tabular">{fmt.date(item.startsAt)} {fmt.time(item.startsAt)}</p>
        <p>{t("calendar.listedPrice")}: <bdi className="bdi-ltr">{fmt.money(price)}</bdi></p>
        <p>{t("calendar.channel")}: {t(`channels.${item.channel}`)}</p>
        <label className="block">{t("calendar.internalNotes")}<TextArea className="mt-2" value={notes} onChange={(event) => setNotes(event.target.value)} onBlur={() => api.appointments.notes(item.id, notes)} /></label>
        <button type="button" className="text-action underline" onClick={() => setHistory((value) => !value)}>{t("calendar.history")}</button>
        {history ? <ul className="text-caption">{item.history.map((row) => <li key={row.id}>{fmt.date(row.at)} {row.from} → {row.to} {row.reason}</li>)}</ul> : null}
        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto">
          {manage && item.status === "pending" ? <Button size="sm" className="min-w-0 shrink-0 px-2.5" onClick={() => act("confirmed")}>{t("common.confirm")}</Button> : null}
          {manage && item.status === "confirmed" ? <Button size="sm" className="min-w-0 shrink-0 px-2.5" onClick={() => act("checked_in")}>{t("calendar.checkIn")}</Button> : null}
          {(dentistUser || assistant || manage) && item.status === "checked_in" ? <Button size="sm" className="min-w-0 shrink-0 px-2.5" onClick={() => act("in_progress")}>{t("calendar.start")}</Button> : null}
          {dentistUser && item.status === "in_progress" ? <Button size="sm" className="min-w-0 shrink-0 px-2.5" onClick={() => act("completed")}>{t("calendar.complete")}</Button> : null}
          {user.role !== "dentist" ? <Link href={`/patients/${patient.id}?from=calendar&appointment=${item.id}`} className="shrink-0"><Button size="sm" variant="secondary" className="min-w-0 px-2.5">{t("calendar.openFile")}</Button></Link> : null}
          {manage && ["confirmed", "checked_in"].includes(item.status) ? <Button size="sm" variant="secondary" className="min-w-0 shrink-0 px-2.5" onClick={() => router.push(`/reception/calendar/new?reschedule=${item.id}`)}>{t("calendar.reschedule")}</Button> : null}
          {manager ? <Button size="sm" variant="secondary" className="min-w-0 shrink-0 px-2.5" onClick={async () => { const reason = await ui.confirm({ title: t("calendar.correct"), body: t("common.reason"), confirm: t("common.confirm"), reason: true }); if (reason) api.appointments.transition(item.id, "confirmed", reason); }}>{t("calendar.correct")}</Button> : null}
          {(manage || dentistUser || assistant) ? <Button size="sm" variant="secondary" className="min-w-0 shrink-0 px-2.5" onClick={() => act("no_show")}>{t("calendar.noShow")}</Button> : null}
          {manage && item.status === "pending" ? <Button size="sm" variant="destructive" className="min-w-0 shrink-0 px-2.5" onClick={() => act("cancelled")}>{t("calendar.decline")}</Button> : null}
          {manage && ["confirmed", "checked_in"].includes(item.status) ? <Button size="sm" variant="destructive" className="min-w-0 shrink-0 px-2.5" onClick={() => act("cancelled")}>{t("common.cancel")}</Button> : null}
        </div>
      </div>
    </Dialog>
  );
}

"use client";

import { useFmt, useSession } from "@/components/providers";
import { useUi } from "@/components/ui/ui";
import { Alert, Button, Card, Select, Switch, TextArea, TextInput } from "@/components/ui/ui";
import { useRouter } from "@/i18n/navigation";
import { ApiError, api } from "@/lib/api/db";
import { isManager } from "@/lib/auth/permissions";
import { addDays, todayIn, zonedParts } from "@/lib/time";
import { cn } from "@/lib/cn";
import { ChevronLeft } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

export function AppointmentForm({ preset }: { preset?: { patientId?: string; dentistId?: string; at?: string; rescheduleId?: string } }) {
  const { user } = useSession();
  const t = useTranslations();
  const fmt = useFmt();
  const locale = useLocale();
  const router = useRouter();
  const ui = useUi();
  const existing = preset?.rescheduleId ? api.appointments.get(preset.rescheduleId) : null;
  const catalog = api.catalog.all();
  const settings = api.settings.get();
  const [patientQuery, setPatientQuery] = useState("");
  const [patientId, setPatientId] = useState(preset?.patientId ?? existing?.patientId ?? "");
  const [serviceIds, setServiceIds] = useState<string[]>(existing?.services.map((item) => item.serviceId) ?? []);
  const [dentistId, setDentistId] = useState(preset?.dentistId ?? existing?.dentistId ?? "any");
  const [date, setDate] = useState(preset?.at ? zonedParts(new Date(preset.at), fmt.tz).date : existing ? zonedParts(new Date(existing.startsAt), fmt.tz).date : todayIn(fmt.tz));
  const [slot, setSlot] = useState<{ dentistId: string; start: string; end: string } | null>(null);
  const [holdUntil, setHoldUntil] = useState<string | null>(null);
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [repeat, setRepeat] = useState(false);
  const [every, setEvery] = useState<"weekly" | "biweekly" | "monthly">("weekly");
  const [count, setCount] = useState(2);
  const [override, setOverride] = useState(false);
  const [rule, setRule] = useState("other");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(Date.now());
  const duration = serviceIds.reduce((sum, id) => sum + (catalog.services.find((item) => item.id === id)?.durationMin ?? 0), 0);
  const patient = patientId ? api.patients.label(patientId) : null;
  const capable = catalog.services.length
    ? api.staff.list().filter((item) => item.isDentist && item.status === "active" && serviceIds.every((serviceId) => catalog.dentistServices.some((link) => link.dentistId === item.id && link.serviceId === serviceId)))
    : [];
  const slots = duration ? api.slots({ date, dentistId: dentistId === "any" ? undefined : dentistId, durationMin: duration, ignoreId: existing?.id }).filter((item) => dentistId === "any" || item.dentistId === dentistId).filter((item) => capable.some((dentist) => dentist.id === item.dentistId) || !serviceIds.length) : [];
  const grouped = { morning: slots.filter((item) => zonedParts(new Date(item.start), fmt.tz).hour < 12), afternoon: slots.filter((item) => { const hour = zonedParts(new Date(item.start), fmt.tz).hour; return hour >= 12 && hour < 17; }), evening: slots.filter((item) => zonedParts(new Date(item.start), fmt.tz).hour >= 17) };
  const results = patientQuery.trim() ? api.searchPatients(patientQuery) : [];
  const price = serviceIds.reduce((sum, id) => sum + (catalog.services.find((item) => item.id === id)?.priceMinor ?? 0), 0);
  const needsApproval = serviceIds.some((id) => catalog.services.find((item) => item.id === id)?.requiresApproval);
  const idempotencyKey = useMemo(() => crypto.randomUUID(), []);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const left = holdUntil ? Math.max(0, Math.floor((new Date(holdUntil).getTime() - now) / 1000)) : 0;
  const backToCalendar = () => {
    if (existing) router.push(`/reception/calendar?appointment=${existing.id}`);
    else router.push("/reception/calendar");
  };
  const choose = (next: { dentistId: string; start: string; end: string }) => {
    void (async () => {
      try {
        const hold = await api.hold({ dentistId: next.dentistId, startsAt: next.start, endsAt: next.end });
        setSlot(next);
        setHoldUntil(hold.expiresAt);
        setError("");
      } catch (caught) {
        setError(caught instanceof ApiError ? caught.code : "SLOT_TAKEN");
      }
    })();
  };
  const occurrences = slot && repeat ? Array.from({ length: count }, (_, index) => {
    const startDate = new Date(slot.start);
    if (every === "weekly") startDate.setDate(startDate.getDate() + index * 7);
    if (every === "biweekly") startDate.setDate(startDate.getDate() + index * 14);
    if (every === "monthly") startDate.setMonth(startDate.getMonth() + index);
    const endDate = new Date(startDate.getTime() + duration * 60000);
    return { startsAt: startDate.toISOString(), endsAt: endDate.toISOString(), dentistId: slot.dentistId };
  }) : undefined;
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_280px]">
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <button type="button" className="tap flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand hover:bg-mint" aria-label={t("common.back")} onClick={backToCalendar}>
            <ChevronLeft className="h-5 w-5 rtl:-scale-x-100" />
          </button>
          <h1 className="text-page-title font-semibold">{existing ? t("appointment.rescheduleTitle") : t("appointment.title")}</h1>
        </div>
        {error ? <Alert tone="danger">{t(`errors.${error}` as "errors.SLOT_TAKEN")}</Alert> : null}
        <Card title={t("appointment.patient")}>
          {existing ? <p>{patient?.fullName}</p> : (
            <>
              <TextInput value={patientQuery} onChange={(event) => setPatientQuery(event.target.value)} placeholder={t("appointment.search")} />
              <ul>{results.map((item) => <li key={item.id}><button type="button" className="w-full py-2 text-start" onClick={() => { setPatientId(item.id); setPatientQuery(""); }}>{item.fullName} <bdi className="bdi-ltr">{item.fileNumber}</bdi></button></li>)}</ul>
              {patient ? <p className="mt-2 font-semibold">{patient.fullName} <bdi className="bdi-ltr">{patient.fileNumber}</bdi> {fmt.age(patient.dateOfBirth)}</p> : null}
              {patient?.onlineBookingRestricted ? <Alert tone="warning">{t("calendar.restricted")}</Alert> : null}
            </>
          )}
        </Card>
        <Card title={t("appointment.services")}>
          <div className="flex flex-wrap gap-2">
            {catalog.services.filter((item) => item.active).map((item) => {
              const selected = serviceIds.includes(item.id);
              return <button key={item.id} type="button" className={cn("rounded-full border px-3 py-2", selected ? "border-primary bg-mint/40" : "border-border")} onClick={() => setServiceIds(selected ? serviceIds.filter((id) => id !== item.id) : [...serviceIds, item.id])}>{locale === "ar" ? item.nameAr : item.nameEn} · {t("common.minutes", { count: item.durationMin })} · <bdi className="bdi-ltr">{fmt.money(item.priceMinor)}</bdi></button>;
            })}
          </div>
          <p className="mt-3">{t("appointment.totalDuration", { count: duration })}</p>
        </Card>
        <Card title={t("appointment.dentist")}>
          <div className="grid gap-2">
            <label className="flex items-center gap-2"><input type="radio" checked={dentistId === "any"} onChange={() => setDentistId("any")} />{t("appointment.any")}</label>
            {capable.map((item) => <label key={item.id} className="flex items-center gap-2"><input type="radio" checked={dentistId === item.id} onChange={() => setDentistId(item.id)} />{item.fullName}</label>)}
            {serviceIds.length > 0 && capable.length === 0 ? <p>{t("appointment.noneCan")}</p> : null}
          </div>
        </Card>
        <Card title={t("appointment.dateTime")}>
          <TextInput type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          {holdUntil && left > 0 ? <Alert tone="info">{t("appointment.held", { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` })}</Alert> : null}
          {holdUntil && left === 0 ? <Alert tone="warning">{t("appointment.holdExpired")}</Alert> : null}
          {(["morning", "afternoon", "evening"] as const).map((part) => (
            <div key={part} className="mt-3">
              <p className="mb-2 font-medium">{t(`appointment.${part}`)}</p>
              <div className="flex flex-wrap gap-2">
                {grouped[part].map((item) => <button key={item.start + item.dentistId} type="button" className={cn("h-11 min-w-16 rounded-control border px-2", slot?.start === item.start && "border-2 border-primary bg-mint/40")} onClick={() => choose(item)}>{fmt.time(item.start)}{dentistId === "any" ? ` ${api.staff.list().find((row) => row.id === item.dentistId)?.fullName.slice(0, 2)}` : ""}</button>)}
              </div>
            </div>
          ))}
          {slots.length === 0 ? <p className="mt-3">{t("appointment.noSlots")}</p> : null}
        </Card>
        <Card title={t("appointment.options")}>
          <div className="flex items-center gap-3"><Switch checked={repeat} onChange={setRepeat} label={t("appointment.repeat")} /><span>{t("appointment.repeat")}</span></div>
          {repeat ? <div className="mt-3 flex gap-2"><Select className="w-44 shrink-0" value={every} onChange={(value) => setEvery(value as "weekly")} options={[{ value: "weekly", label: t("appointment.weekly") }, { value: "biweekly", label: t("appointment.biweekly") }, { value: "monthly", label: t("appointment.monthly") }]} /><TextInput type="number" min={2} max={52} value={count} onChange={(event) => setCount(Number(event.target.value))} aria-label={t("appointment.occurrences")} /></div> : null}
          <TextArea className="mt-3" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={t("common.notes")} />
        </Card>
        {user && isManager(user.permissions) ? (
          <Card title={t("appointment.override")}>
            <Switch checked={override} onChange={setOverride} label={t("appointment.override")} />
            {override ? <div className="mt-3 space-y-3"><Select value={rule} onChange={setRule} options={[{ value: "min_notice", label: t("appointment.minNotice") }, { value: "booking_horizon", label: t("appointment.horizon") }, { value: "other", label: t("appointment.workingHours") }, { value: "cancellation_cutoff", label: t("appointment.cutoff") }, { value: "no_show_restriction", label: t("appointment.noShowRule") }]} /><TextArea value={reason} onChange={(event) => setReason(event.target.value)} /><p className="text-caption">{t("appointment.overrideNotice")}</p></div> : null}
          </Card>
        ) : null}
      </div>
      <Card className="h-fit md:sticky md:top-20" title={t("appointment.summary")}>
        <ul className="space-y-2 text-table">
          <li>{patient?.fullName}</li>
          <li>{t("common.minutes", { count: duration })}</li>
          <li>{slot ? `${fmt.date(slot.start)} ${fmt.time(slot.start)}` : null}</li>
          <li>{t("appointment.fromList")}: <bdi className="bdi-ltr">{fmt.money(price)}</bdi></li>
          <li>{t("appointment.freeCancel", { hours: settings.cancellationCutoffHours })}</li>
          <li>{needsApproval ? t("appointment.willPending") : t("appointment.willConfirm")}</li>
          {needsApproval ? <li>{t("appointment.becauseApproval")}</li> : null}
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={backToCalendar}>{t("common.cancel")}</Button>
          <Button loading={loading} disabled={!patientId || !slot || !serviceIds.length || (holdUntil !== null && left === 0)} onClick={() => {
            void (async () => {
              if (!slot) return;
              setLoading(true);
              try {
                if (existing) await api.appointments.reschedule(existing.id, { dentistId: slot.dentistId, startsAt: slot.start, endsAt: slot.end, serviceIds, override: override ? { rule, reason } : undefined });
                else await api.appointments.book({ idempotencyKey, patientId, dentistId: slot.dentistId, startsAt: slot.start, endsAt: slot.end, serviceIds, notes, channel: "reception", override: override ? { rule, reason } : undefined, occurrences });
                ui.toast("success", t("appointment.booked"));
                router.push(`/reception/calendar?date=${zonedParts(new Date(slot.start), fmt.tz).date}`);
              } catch (caught) {
                setError(caught instanceof ApiError ? caught.code : "NETWORK");
              } finally {
                setLoading(false);
              }
            })();
          }}>{existing ? t("appointment.reschedule") : t("appointment.confirm")}</Button>
        </div>
      </Card>
    </div>
  );
}

void addDays;

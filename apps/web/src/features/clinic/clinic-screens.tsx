"use client";

import { useFmt, useSession } from "@/components/providers";
import { DataTable } from "@/components/shared/data-table";
import { StatusChip } from "@/components/shared/status-chip";
import { Alert, Button, Card, Checkbox, Dialog, EmptyState, PageHeader, Select, Sheet, Tabs, TextArea, TextInput, useUi } from "@/components/ui/ui";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { ApiError, api } from "@/lib/api/db";
import { isManager } from "@/lib/auth/permissions";
import { GROUPS, ROLES } from "@/lib/auth/permissions";
import { isMinor, eighteenthBirthday, initials } from "@/lib/format";
import { orderedWeekdays, todayIn } from "@/lib/time";
import { ChevronLeft, Clock, Stethoscope } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

export function PatientsScreen() {
  const t = useTranslations();
  const fmt = useFmt();
  const router = useRouter();
  const { user } = useSession();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"active" | "archived">("active");
  const [minors, setMinors] = useState(false);
  const [open, setOpen] = useState(false);
  const rows = api.patients.list({ q, status, minors });
  const write = user?.permissions.includes("patients:write");
  return (
    <div>
      <PageHeader title={t("patients.title")} action={write ? <Button onClick={() => setOpen(true)}>{t("patients.new")}</Button> : null} />
      <div className="mb-4 flex flex-wrap gap-2">
        <TextInput className="max-w-md" value={q} onChange={(event) => setQ(event.target.value)} placeholder={t("patients.search")} />
        <Select value={status} onChange={(value) => setStatus(value as "active")} options={[{ value: "active", label: t("patients.active") }, { value: "archived", label: t("patients.archived") }]} />
        <Checkbox checked={minors} onChange={setMinors} label={t("patients.minors")} />
      </div>
      <DataTable rows={rows} onRow={(row) => router.push(`/patients/${row.id}`)} empty={<EmptyState text={t("patients.empty")} action={write ? <Button onClick={() => setOpen(true)}>{t("patients.new")}</Button> : null} />} columns={[
        { key: "file", header: t("patients.file"), render: (row) => <bdi className="bdi-ltr tabular">{row.fileNumber}</bdi> },
        { key: "name", header: t("common.name"), primary: true, render: (row) => row.fullName },
        { key: "phone", header: t("common.phone"), render: (row) => <bdi className="bdi-ltr">{row.phone}</bdi> },
        { key: "age", header: t("patients.age"), render: (row) => fmt.age(row.dateOfBirth) },
        { key: "next", header: t("patients.next"), render: (row) => row.next ? fmt.date(row.next.startsAt, true) : "" },
        { key: "status", header: t("common.status"), render: (row) => <StatusChip status={row.archivedAt ? "archived" : "active"} /> },
      ]} />
      <PatientEditor open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

export function PatientEditor({ open, onClose, patientId }: { open: boolean; onClose: () => void; patientId?: string }) {
  const t = useTranslations();
  const existing = patientId ? api.patients.get(patientId) : null;
  const [form, setForm] = useState({ fullName: existing?.fullName ?? "", altName: existing?.altName ?? "", phone: existing?.phone ?? "", email: existing?.email ?? "", dateOfBirth: existing?.dateOfBirth ?? "", gender: existing?.gender ?? "female", address: existing?.address ?? "" });
  const [error, setError] = useState("");
  const ui = useUi();
  return (
    <Sheet open={open} title={patientId ? t("patients.edit") : t("patients.new")} onClose={onClose}>
      {error ? <Alert tone="danger">{t(`errors.${error}` as "errors.VERSION_CONFLICT")}</Alert> : null}
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const duplicates = api.patients.duplicates({ ...form, ignoreId: patientId });
        const save = async () => {
          try {
            await api.patients.save({ ...form, gender: form.gender as "female", id: patientId, expectedVersion: existing?.version });
            onClose();
          } catch (caught) {
            setError(caught instanceof ApiError ? caught.code : "NETWORK");
          }
        };
        if (duplicates.length && !patientId) {
          ui.confirm({ title: t("appointment.duplicatesTitle"), body: duplicates.map((item) => item.fullName).join(", "), confirm: t("appointment.createAnyway") }).then((answer) => { if (answer !== null) save(); });
          return;
        }
        save();
      }}>
        <TextInput required value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} placeholder={t("auth.fullName")} />
        <TextInput value={form.altName} onChange={(event) => setForm({ ...form, altName: event.target.value })} placeholder={t("patients.secondName")} />
        <TextInput required type="date" value={form.dateOfBirth} onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })} aria-label={t("auth.dob")} />
        <Select value={form.gender} onChange={(gender) => setForm({ ...form, gender: gender as "female" })} options={[{ value: "male", label: t("auth.male") }, { value: "female", label: t("auth.female") }, { value: "other", label: t("auth.other") }]} />
        <TextInput required dir="ltr" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder={t("common.phone")} />
        <TextInput dir="ltr" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder={t("common.email")} />
        <TextInput value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} placeholder={t("patients.address")} />
        <div className="flex justify-end gap-2"><Button variant="secondary" type="button" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit">{t("common.save")}</Button></div>
      </form>
    </Sheet>
  );
}

export function PatientProfile({ id }: { id: string }) {
  const t = useTranslations();
  const fmt = useFmt();
  const { user } = useSession();
  const ui = useUi();
  const router = useRouter();
  const params = useSearchParams();
  const appointmentId = params.get("appointment");
  const fromCalendar = params.get("from") === "calendar";
  const [tab, setTab] = useState("overview");
  const [edit, setEdit] = useState(false);
  let patient: ReturnType<typeof api.patients.get>;
  try { patient = api.patients.get(id); } catch { return <p>{t("common.unavailableTitle")}</p>; }
  const write = Boolean(user?.permissions.includes("patients:write")) && !patient.archivedAt;
  const minor = isMinor(patient.dateOfBirth, fmt.tz, 18);
  return (
    <div>
      <p className="mb-2 text-caption text-muted"><Link href="/patients">{t("patients.title")}</Link> / {patient.fullName}</p>
      {patient.archivedAt ? <Alert tone="info" title={t("patients.archivedNote")}><Button onClick={() => ui.confirm({ title: t("patients.unarchive"), body: t("common.reason"), confirm: t("patients.unarchive"), reason: true }).then((reason) => reason && api.patients.archive(id, reason, true))}>{t("patients.unarchive")}</Button></Alert> : null}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <button type="button" className="tap flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand hover:bg-mint" aria-label={t("common.back")} onClick={() => fromCalendar && appointmentId ? router.push(`/reception/calendar?appointment=${appointmentId}`) : router.push("/patients")}>
                <ChevronLeft className="h-5 w-5 rtl:-scale-x-100" />
              </button>
              <h1 className="text-page-title font-semibold">{patient.fullName}</h1>
            </div>
            {patient.altName ? <p className="text-muted">{patient.altName}</p> : null}
            <p className="mt-2 flex flex-wrap gap-3 text-table"><bdi className="bdi-ltr">{patient.fileNumber}</bdi><span>{fmt.age(patient.dateOfBirth)}</span><span>{t(`auth.${patient.gender}` as "auth.male")}</span><bdi className="bdi-ltr">{patient.phone}</bdi></p>
            <div className="mt-2 flex gap-2">{minor ? <StatusChip status="minor" /> : null}{patient.archivedAt ? <StatusChip status="archived" /> : null}{patient.onlineBookingRestricted ? <StatusChip status="restricted_booking" /> : null}</div>
          </div>
          {write ? <div className="flex gap-2"><Button onClick={() => router.push(`/reception/calendar/new?patient=${id}`)}>{t("patients.book")}</Button><Button variant="secondary" onClick={() => setEdit(true)}>{t("patients.edit")}</Button><Button variant="secondary" onClick={() => ui.confirm({ title: t("patients.archiveTitle"), body: t("patients.archiveBody"), confirm: t("patients.archive"), destructive: true, reason: true }).then((reason) => reason && api.patients.archive(id, reason))}>{t("patients.archive")}</Button></div> : null}
        </div>
      </Card>
      <div className="mt-4"><Tabs value={tab} onChange={setTab} tabs={[{ id: "overview", label: t("patients.overview") }, { id: "appointments", label: t("patients.appointments") }, ...(minor || patient.guardians.length ? [{ id: "guardians", label: t("patients.guardians") }] : [])]} /></div>
      <div className="mt-4 grid gap-4 md:grid-cols-12">
        <div className="md:col-span-8">
          {tab === "overview" ? <Card><p><bdi className="bdi-ltr">{patient.phone}</bdi></p><p><bdi className="bdi-ltr">{patient.email}</bdi></p><p>{patient.address}</p></Card> : null}
          {tab === "appointments" ? <ul>{patient.appointments.map((item) => <li key={item.id} className="flex items-center justify-between border-b border-border py-2"><span>{fmt.date(item.startsAt)} {fmt.time(item.startsAt)}</span><StatusChip status={item.status} /></li>)}</ul> : null}
          {tab === "guardians" ? <ul>{patient.guardians.map((item) => <li key={item.id} className="py-2">{item.relationship} <StatusChip status={item.status} /></li>)}</ul> : null}
        </div>
        <div className="space-y-4 md:col-span-4">
          <Card title={t("patients.quickFacts")}><p>{t("auth.dob")}: {fmt.date(patient.dateOfBirth)}</p><p>{t("patients.opened")}: {fmt.date(patient.createdAt)}</p><p>{t("patients.source")}: {t(`patients.${patient.registrationSource}` as "patients.self")}</p></Card>
          <Card title={t("patients.bookingStatus")}>
            <p>{t("patients.noShows")}: {patient.noShowCount}</p>
            <p>{patient.onlineBookingRestricted ? t("patients.restricted") : t("patients.notRestricted")}</p>
            {user && isManager(user.permissions) ? <Button className="mt-3" variant="secondary" onClick={() => ui.confirm({ title: t("patients.resetTitle"), body: t("common.reason"), confirm: t("patients.reset"), reason: true }).then((reason) => reason && api.patients.resetNoShow(id, reason))}>{t("patients.reset")}</Button> : null}
          </Card>
        </div>
      </div>
      <PatientEditor open={edit} onClose={() => setEdit(false)} patientId={id} />
    </div>
  );
}

export function ClaimsScreen() {
  const t = useTranslations();
  const fmt = useFmt();
  const ui = useUi();
  const rows = api.claims.list().map((item) => ({ ...item, id: item.id }));
  return (
    <div>
      <PageHeader title={t("patients.claimsTitle")} />
      <DataTable rows={rows} empty={<EmptyState text={t("patients.emptyTab")} />} columns={[
        { key: "who", header: t("patients.claimant"), primary: true, render: (row) => `${row.user?.fullName ?? ""} · ${row.user?.email ?? ""}` },
        { key: "file", header: t("patients.file"), render: (row) => <bdi className="bdi-ltr">{row.fileNumber}</bdi> },
        { key: "when", header: t("patients.requested"), render: (row) => fmt.date(row.requestedAt) },
        { key: "status", header: t("common.status"), render: (row) => <StatusChip status={row.status} /> },
        { key: "actions", header: t("common.actions"), render: (row) => row.status === "pending" ? <span className="flex gap-2"><Button size="sm" onClick={(event) => { event.stopPropagation(); api.claims.decide(row.id, true, ""); }}>{t("patients.approve")}</Button><Button size="sm" variant="secondary" onClick={(event) => { event.stopPropagation(); ui.confirm({ title: t("patients.rejectTitle"), body: t("common.reason"), confirm: t("patients.reject"), destructive: true, reason: true }).then((reason) => reason && api.claims.decide(row.id, false, reason)); }}>{t("patients.reject")}</Button></span> : null },
      ]} />
    </div>
  );
}

export function GuardiansScreen() {
  const t = useTranslations();
  const fmt = useFmt();
  const ui = useUi();
  const [tab, setTab] = useState("pending");
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = api.guardians.list();
  const today = todayIn(fmt.tz);
  const filtered = rows.filter((item) => {
    if (tab === "pending") return item.status === "pending";
    if (tab === "verified") return item.status === "verified";
    if (tab === "restricted") return item.status === "restricted";
    if (tab === "expiring") return item.status === "verified" && item.expiresOn && item.expiresOn <= new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    return item.status === "revoked" || item.status === "expired";
  });
  const current = rows.find((item) => item.id === openId);
  const docs = api.settings.get().documents;
  const [seen, setSeen] = useState<string[]>([]);
  return (
    <div>
      <PageHeader title={t("guardians.title")} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "pending", label: t("guardians.pending"), count: rows.filter((item) => item.status === "pending").length }, { id: "verified", label: t("guardians.verified") }, { id: "restricted", label: t("guardians.restricted") }, { id: "revoked", label: t("guardians.revoked") }, { id: "expiring", label: t("guardians.expiring") }]} />
      <div className="mt-4">
        <DataTable rows={filtered.map((item) => ({ ...item }))} onRow={(row) => { setOpenId(row.id); setSeen(row.documentsSeen); }} empty={<EmptyState text={t("patients.emptyTab")} />} columns={[
          { key: "g", header: t("guardians.guardian"), primary: true, render: (row) => row.guardian?.fullName ?? "" },
          { key: "c", header: t("guardians.child"), render: (row) => `${row.child?.fullName ?? ""} ${row.child?.fileNumber ?? ""}` },
          { key: "r", header: t("guardians.relationship"), render: (row) => t(`guardians.${row.relationship === "legal_guardian" ? "legal" : row.relationship}` as "guardians.mother") },
          { key: "d", header: t("guardians.requested"), render: (row) => fmt.date(row.requestedAt) },
          { key: "s", header: t("common.status"), render: (row) => <StatusChip status={row.status} /> },
        ]} />
      </div>
      <Sheet open={Boolean(current)} title={t("guardians.verify")} onClose={() => setOpenId(null)}>
        {current ? <div className="space-y-4">
          <Card title={t("guardians.guardian")}>{current.guardian?.fullName}<p><bdi className="bdi-ltr">{current.guardian?.phone}</bdi></p></Card>
          <Card title={t("guardians.child")}>{current.child?.fullName}<p>{current.child ? fmt.age(current.child.dateOfBirth) : ""}</p></Card>
          {docs.map((doc) => <Checkbox key={doc.id} checked={seen.includes(doc.id)} onChange={(value) => setSeen(value ? [...seen, doc.id] : seen.filter((id) => id !== doc.id))} label={doc.nameAr} />)}
          {current.status === "pending" ? <div className="flex gap-2"><Button disabled={seen.length < docs.length} onClick={() => { const ends = api.guardians.verify(current.id, seen, ""); ui.toast("success", t("guardians.ends", { date: fmt.date(ends) })); }}>{t("guardians.verify")}</Button><Button variant="secondary" onClick={() => ui.confirm({ title: t("guardians.revokeTitle"), body: t("common.reason"), confirm: t("guardians.reject"), destructive: true, reason: true }).then((reason) => reason && api.guardians.act(current.id, "reject", reason))}>{t("guardians.reject")}</Button></div> : null}
          {current.status === "verified" ? <div className="flex gap-2"><Button variant="secondary" onClick={() => ui.confirm({ title: t("guardians.restrictTitle"), body: t("common.reason"), confirm: t("guardians.restrict"), reason: true }).then((reason) => reason && api.guardians.act(current.id, "restrict", reason))}>{t("guardians.restrict")}</Button><Button variant="destructive" onClick={() => ui.confirm({ title: t("guardians.revokeTitle"), body: t("common.reason"), confirm: t("guardians.revoke"), destructive: true, reason: true }).then((reason) => reason && api.guardians.act(current.id, "revoke", reason))}>{t("guardians.revoke")}</Button></div> : null}
          {current.expiresOn ? <p>{t("guardians.ends", { date: fmt.date(current.expiresOn) })}</p> : null}
        </div> : null}
      </Sheet>
      <span className="hidden">{today}{eighteenthBirthday("2000-01-01")}</span>
    </div>
  );
}

export function PendingScreen() {
  const t = useTranslations();
  const fmt = useFmt();
  const ui = useUi();
  const locale = useLocale();
  const services = api.catalog.all().services;
  const rows = api.appointments.list({ statuses: ["pending"], includeCancelled: false }).map((item) => ({ ...item }));
  return (
    <div>
      <PageHeader title={t("queues.pendingTitle")} />
      <DataTable rows={rows} empty={<EmptyState text={t("queues.pendingEmpty")} />} columns={[
        { key: "p", header: t("common.patient"), primary: true, render: (row) => api.patients.label(row.patientId).fullName },
        { key: "s", header: t("common.service"), render: (row) => row.services.map((item) => services.find((service) => service.id === item.serviceId)?.[locale === "ar" ? "nameAr" : "nameEn"]).join(", ") },
        { key: "d", header: t("common.dentist"), render: (row) => api.staff.list().find((item) => item.id === row.dentistId)?.fullName },
        { key: "t", header: t("common.time"), render: (row) => `${fmt.date(row.startsAt)} ${fmt.time(row.startsAt)}` },
        { key: "r", header: t("common.reason"), render: (row) => row.services.some((item) => services.find((service) => service.id === item.serviceId)?.requiresApproval) ? t("queues.reasonService") : t("queues.reasonNoShow") },
        { key: "a", header: t("common.actions"), render: (row) => <span className="flex gap-2"><Button size="sm" onClick={(event) => { event.stopPropagation(); api.appointments.transition(row.id, "confirmed"); }}>{t("common.confirm")}</Button><Button size="sm" variant="secondary" onClick={(event) => { event.stopPropagation(); ui.confirm({ title: t("queues.declineTitle"), body: t("queues.declineBody"), confirm: t("calendar.decline"), destructive: true, reason: true }).then((reason) => reason && api.appointments.transition(row.id, "cancelled", reason)); }}>{t("calendar.decline")}</Button></span> },
      ]} />
    </div>
  );
}

export function WaitingScreen() {
  const t = useTranslations();
  const fmt = useFmt();
  const ui = useUi();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const rows = api.waiting.list().filter((item) => item.status !== "cancelled").map((item) => ({ ...item }));
  return (
    <div>
      <PageHeader title={t("queues.waitingTitle")} action={<Button variant="secondary" onClick={() => setOpen(true)}>{t("queues.add")}</Button>} />
      <DataTable rows={rows} empty={<EmptyState text={t("queues.waitingEmpty")} />} columns={[
        { key: "p", header: t("common.patient"), primary: true, render: (row) => api.patients.label(row.patientId).fullName },
        { key: "s", header: t("common.service"), render: (row) => row.serviceId },
        { key: "d", header: t("common.dentist"), render: (row) => row.dentistId ? api.staff.list().find((item) => item.id === row.dentistId)?.fullName : t("queues.any") },
        { key: "range", header: t("queues.dateRange"), render: (row) => `${fmt.date(row.dateFrom)} - ${fmt.date(row.dateTo)}` },
        { key: "st", header: t("common.status"), render: (row) => <StatusChip status={row.status} /> },
        { key: "a", header: t("common.actions"), render: (row) => <span className="flex gap-2"><Button size="sm" onClick={(event) => { event.stopPropagation(); router.push(`/reception/calendar/new?patient=${row.patientId}`); }}>{t("queues.bookNow")}</Button><Button size="sm" variant="secondary" onClick={(event) => { event.stopPropagation(); ui.confirm({ title: t("queues.removeTitle"), body: t("queues.remove"), confirm: t("queues.remove") }).then((answer) => answer !== null && api.waiting.remove(row.id)); }}>{t("queues.remove")}</Button></span> },
      ]} />
      <WaitingEditor open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function WaitingEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations();
  const [patientQuery, setPatientQuery] = useState("");
  const [patientId, setPatientId] = useState("");
  const [serviceId, setServiceId] = useState(api.catalog.all().services[0]?.id ?? "");
  const [dateFrom, setDateFrom] = useState(todayIn("Asia/Damascus"));
  const [dateTo, setDateTo] = useState(todayIn("Asia/Damascus"));
  const results = patientQuery ? api.searchPatients(patientQuery) : [];
  return (
    <Sheet open={open} title={t("queues.add")} onClose={onClose}>
      <TextInput value={patientQuery} onChange={(event) => setPatientQuery(event.target.value)} placeholder={t("appointment.search")} />
      <ul>{results.map((item) => <li key={item.id}><button type="button" onClick={() => setPatientId(item.id)}>{item.fullName}</button></li>)}</ul>
      <Select value={serviceId} onChange={setServiceId} options={api.catalog.all().services.map((item) => ({ value: item.id, label: item.nameAr }))} />
      <TextInput type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
      <TextInput type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
      <Button className="mt-4" onClick={() => { api.waiting.add({ patientId, serviceId, dateFrom, dateTo, timeFrom: "09:00", timeTo: "17:00" }); onClose(); }}>{t("common.save")}</Button>
    </Sheet>
  );
}

export function NotificationsScreen() {
  const t = useTranslations();
  const fmt = useFmt();
  const { user } = useSession();
  const [tab, setTab] = useState("unread");
  const rows = api.notifications.list().filter((item) => tab !== "unread" || !item.isRead);
  const deliveries = user?.permissions.includes("appointments:manage") || user?.permissions.includes("settings:manage") ? api.notifications.deliveries() : [];
  return (
    <div>
      <PageHeader title={t("queues.notifications")} action={<Button variant="ghost" onClick={() => api.notifications.readAll()}>{t("common.markRead")}</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "unread", label: t("queues.unread") }, { id: "all", label: t("queues.all") }, ...(deliveries.length || user?.role === "admin" || user?.role === "receptionist" ? [{ id: "delivery", label: t("queues.delivery") }] : [])]} />
      {tab === "delivery" ? <ul className="mt-4 space-y-2">{deliveries.map((item) => <li key={item.id} className="flex items-center justify-between rounded-card border border-border p-3"><span><bdi className="bdi-ltr">{item.recipient}</bdi> <StatusChip status={item.status} /> {item.attempts}</span>{item.status === "failed" ? <Button size="sm" onClick={() => api.notifications.retry(item.id)}>{t("queues.retry")}</Button> : null}{user?.role === "admin" && item.error ? <span className="text-caption">{item.error}</span> : null}</li>)}</ul> : <ul className="mt-4 space-y-2">{rows.map((item) => <li key={item.id}><Link href={item.link || "/notifications"} className="block rounded-card border border-border p-3" onClick={() => api.notifications.read(item.id)}><span className={item.isRead ? "" : "font-semibold"}>{t(`notify.${item.titleKey}` as "notify.claimWaiting", item.params)}</span><span className="mt-1 block text-caption text-muted">{fmt.date(item.createdAt, true)} {item.childName}</span></Link></li>)}</ul>}
    </div>
  );
}

export function AuditScreen() {
  const t = useTranslations();
  const fmt = useFmt();
  const [actor, setActor] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const users = api.users.list();
  const rows = api.audit.list().filter((item) => !actor || item.actorId === actor).map((item) => ({ ...item }));
  const current = rows.find((item) => item.id === open);
  return (
    <div>
      <PageHeader title={t("queues.auditTitle")} />
      <Select value={actor} onChange={setActor} placeholder={t("queues.actor")} options={[{ value: "", label: t("queues.actor") }, ...users.map((item) => ({ value: item.id, label: item.fullName }))]} />
      <div className="mt-4"><DataTable rows={rows} onRow={(row) => setOpen(row.id)} empty={<EmptyState text={t("patients.emptyTab")} />} columns={[
        { key: "t", header: t("common.time"), render: (row) => `${fmt.date(row.at)} ${fmt.time(row.at)}` },
        { key: "a", header: t("queues.actor"), primary: true, render: (row) => users.find((item) => item.id === row.actorId)?.fullName ?? row.actorId },
        { key: "action", header: t("queues.action"), render: (row) => row.action },
        { key: "record", header: t("queues.record"), render: (row) => row.entityType },
        { key: "result", header: t("queues.result"), render: (row) => <StatusChip status={row.result} /> },
        { key: "ip", header: t("queues.ip"), render: (row) => <bdi className="bdi-ltr">{row.ip}</bdi> },
      ]} /></div>
      <Sheet open={Boolean(current)} title={t("queues.auditTitle")} onClose={() => setOpen(null)}>
        {current ? <div className="grid gap-4 md:grid-cols-2"><Card title={t("queues.before")}><pre className="whitespace-pre-wrap text-caption">{JSON.stringify(current.before ?? {}, null, 2)}</pre></Card><Card title={t("queues.after")}><pre className="whitespace-pre-wrap text-caption">{JSON.stringify(current.after ?? {}, null, 2)}</pre></Card><p>{t("queues.browser")}: {current.browser}</p></div> : null}
      </Sheet>
    </div>
  );
}

export function ServicesScreen() {
  const t = useTranslations();
  const fmt = useFmt();
  const locale = useLocale();
  const { user } = useSession();
  const [tab, setTab] = useState("services");
  const [open, setOpen] = useState(false);
  const data = api.catalog.all();
  const write = user?.permissions.includes("catalog:manage");
  return (
    <div>
      <PageHeader title={t("services.title")} action={write && tab === "services" ? <Button onClick={() => setOpen(true)}>{t("services.add")}</Button> : null} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "services", label: t("services.tabServices") }, { id: "categories", label: t("services.categories") }, { id: "packages", label: t("services.packages") }, { id: "discounts", label: t("services.discounts") }]} />
      {tab === "packages" || tab === "discounts" ? <div className="my-4"><Alert tone="info">{t("services.banner")}</Alert></div> : null}
      {tab === "services" ? <DataTable rows={data.services.map((item) => ({ ...item }))} empty={<EmptyState text={t("services.empty")} />} columns={[
        { key: "n", header: t("common.name"), primary: true, render: (row) => <span>{locale === "ar" ? row.nameAr : row.nameEn}<span className="block text-caption text-muted">{locale === "ar" ? row.nameEn : row.nameAr}</span></span> },
        { key: "c", header: t("services.category"), render: (row) => data.categories.find((item) => item.id === row.categoryId)?.[locale === "ar" ? "nameAr" : "nameEn"] },
        { key: "d", header: t("common.duration"), render: (row) => t("common.minutes", { count: row.durationMin }) },
        { key: "p", header: t("common.price"), align: "end", render: (row) => <bdi className="bdi-ltr">{fmt.money(row.priceMinor)}</bdi> },
        { key: "o", header: t("services.online"), render: (row) => row.online ? t("services.on") : "" },
        { key: "a", header: t("services.approval"), render: (row) => row.requiresApproval ? t("services.yes") : "" },
        { key: "s", header: t("common.status"), render: (row) => <StatusChip status={row.active ? "active" : "inactive"} /> },
      ]} /> : null}
      {tab === "categories" ? <ul className="mt-4">{data.categories.map((item) => <li key={item.id} className="border-b border-border py-2">{item.nameAr} / {item.nameEn}</li>)}</ul> : null}
      {tab === "packages" ? <ul className="mt-4">{data.packages.map((item) => <li key={item.id} className="border-b border-border py-2">{locale === "ar" ? item.nameAr : item.nameEn} · <bdi className="bdi-ltr">{fmt.money(item.priceMinor)}</bdi></li>)}</ul> : null}
      {tab === "discounts" ? <ul className="mt-4">{data.discounts.map((item) => <li key={item.id} className="border-b border-border py-2">{locale === "ar" ? item.nameAr : item.nameEn} · {item.kind === "percent" ? `${item.value}%` : item.value}</li>)}</ul> : null}
      <ServiceEditor open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function ServiceEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations();
  const data = api.catalog.all();
  const [form, setForm] = useState({ code: "", nameAr: "", nameEn: "", categoryId: data.categories[0]?.id ?? "", priceMinor: 0, durationMin: 30, online: true, requiresApproval: false, active: true });
  const [error, setError] = useState("");
  return (
    <Sheet open={open} title={t("services.add")} onClose={onClose}>
      {error ? <Alert tone="danger">{t("services.duplicate")}</Alert> : null}
      <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); try { api.catalog.saveService(form); onClose(); } catch { setError("duplicate"); } }}>
        <TextInput required placeholder={t("services.code")} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} />
        <TextInput required placeholder={t("services.nameAr")} value={form.nameAr} onChange={(event) => setForm({ ...form, nameAr: event.target.value })} />
        <TextInput required placeholder={t("services.nameEn")} value={form.nameEn} onChange={(event) => setForm({ ...form, nameEn: event.target.value })} />
        <TextInput type="number" value={form.priceMinor} onChange={(event) => setForm({ ...form, priceMinor: Number(event.target.value) })} aria-label={t("common.price")} />
        <p className="md:col-span-2 text-caption">{t("services.priceNote")}</p>
        <TextInput type="number" min={5} max={480} value={form.durationMin} onChange={(event) => setForm({ ...form, durationMin: Number(event.target.value) })} aria-label={t("common.duration")} />
        <Checkbox checked={form.online} onChange={(online) => setForm({ ...form, online })} label={t("services.online")} />
        <Checkbox checked={form.requiresApproval} onChange={(requiresApproval) => setForm({ ...form, requiresApproval })} label={t("services.approval")} />
        <Checkbox checked={form.active} onChange={(active) => setForm({ ...form, active })} label={t("status.active")} />
        <Button type="submit">{t("common.save")}</Button>
      </form>
    </Sheet>
  );
}

export function StaffScreen() {
  const t = useTranslations();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const rows = api.staff.list().filter((item) => item.fullName.includes(q) || (item.altName ?? "").toLowerCase().includes(q.toLowerCase())).map((item) => ({ ...item }));
  return (
    <div>
      <PageHeader title={t("staff.title")} action={<Button onClick={() => setOpen(true)}>{t("staff.add")}</Button>} />
      <TextInput className="mb-4 max-w-md" value={q} onChange={(event) => setQ(event.target.value)} placeholder={t("common.search")} />
      <DataTable rows={rows} onRow={(row) => { if (row.isDentist) router.push(`/admin/dentists/${row.id}/schedule`); }} empty={<EmptyState text={t("patients.emptyTab")} />} columns={[
        { key: "n", header: t("common.name"), primary: true, render: (row) => row.fullName },
        { key: "j", header: t("staff.job"), render: (row) => row.jobTitle },
        { key: "l", header: t("staff.login"), render: (row) => row.user?.email ?? t("staff.noLogin") },
        { key: "d", header: t("staff.dentist"), render: (row) => row.isDentist ? <StatusChip status="active" /> : null },
        { key: "s", header: t("common.status"), render: (row) => <StatusChip status={row.status === "active" ? "active" : "inactive"} /> },
      ]} />
      <StaffEditor open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function StaffEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations();
  const [form, setForm] = useState({ fullName: "", altName: "", jobTitle: "", phone: "", isDentist: false, licenseNumber: "", acceptsOnline: false });
  return (
    <Sheet open={open} title={t("staff.add")} onClose={onClose}>
      <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); api.staff.save(form); onClose(); }}>
        <TextInput required placeholder={t("auth.fullName")} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} />
        <TextInput placeholder={t("patients.secondName")} value={form.altName} onChange={(event) => setForm({ ...form, altName: event.target.value })} />
        <TextInput placeholder={t("staff.job")} value={form.jobTitle} onChange={(event) => setForm({ ...form, jobTitle: event.target.value })} />
        <TextInput dir="ltr" placeholder={t("common.phone")} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
        <Checkbox checked={form.isDentist} onChange={(isDentist) => setForm({ ...form, isDentist })} label={t("staff.isDentist")} />
        {form.isDentist ? <TextInput placeholder={t("staff.license")} value={form.licenseNumber} onChange={(event) => setForm({ ...form, licenseNumber: event.target.value })} /> : null}
        <Button type="submit">{t("common.save")}</Button>
      </form>
    </Sheet>
  );
}

export function SchedulesScreen() {
  const t = useTranslations();
  const fmt = useFmt();
  const router = useRouter();
  const rows = api.schedules.overview().map((item) => ({ id: item.dentist.id, ...item }));
  return (
    <div>
      <PageHeader title={t("staff.schedules")} />
      <DataTable rows={rows} onRow={(row) => router.push(`/admin/dentists/${row.dentist.id}/schedule`)} empty={<EmptyState text={t("patients.emptyTab")} />} columns={[
        { key: "n", header: t("common.name"), primary: true, render: (row) => row.dentist.fullName },
        { key: "h", header: t("staff.weeklySummary"), render: (row) => row.hasHours ? t("staff.working") : <StatusChip status="restricted_booking" /> },
        { key: "o", header: t("staff.nextOff"), render: (row) => row.nextOff ? fmt.date(row.nextOff.startsAt) : "" },
        { key: "on", header: t("staff.online"), render: (row) => row.dentist.acceptsOnline ? t("services.on") : "" },
        { key: "w", header: t("staff.noHours"), render: (row) => row.hasHours ? null : t("staff.noHours") },
      ]} />
    </div>
  );
}

export function ScheduleEditor({ id }: { id: string }) {
  const t = useTranslations();
  const locale = useLocale() as "ar" | "en";
  const { user } = useSession();
  const data = api.schedules.get(id);
  const readOnly = user?.role !== "admin";
  const [tab, setTab] = useState("weekly");
  const [rows, setRows] = useState(data.rows);
  const [error, setError] = useState("");
  const days = orderedWeekdays(locale);
  if (user?.role === "dentist" && user.staffId !== id) return <p>{t("common.unavailableTitle")}</p>;
  return (
    <div>
      <p className="mb-2 text-caption"><Link href="/admin/schedules">{t("staff.schedules")}</Link> / {data.dentist.fullName}</p>
      <h1 className="text-page-title font-semibold">{data.dentist.fullName}</h1>
      {readOnly ? <Alert tone="info">{t("staff.readOnly")}</Alert> : null}
      {!data.rows.some((row) => row.kind === "work") ? <Alert tone="warning">{t("staff.noHoursYet")}</Alert> : null}
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "weekly", label: t("staff.weekly") }, { id: "off", label: t("staff.timeOff") }, { id: "assistants", label: t("staff.assistants") }, { id: "services", label: t("staff.services") }]} />
      {tab === "weekly" ? <div className="mt-4 space-y-3">{days.map((weekday) => {
        const work = rows.filter((row) => row.weekday === weekday && row.kind === "work");
        return <Card key={weekday} title={t(`weekdays.${weekday}` as "weekdays.0")}><div className="flex flex-wrap gap-2">{work.map((row) => <span key={row.id}><bdi className="bdi-ltr">{row.startTime} - {row.endTime}</bdi></span>)}{work.length === 0 ? <span>{t("staff.dayOff")}</span> : null}{readOnly ? null : <Button size="sm" variant="secondary" onClick={() => setRows([...rows, { id: crypto.randomUUID(), dentistId: id, weekday, startTime: "09:00", endTime: "17:00", kind: "work" }])}>{t("staff.addRange")}</Button>}</div></Card>;
      })}{error ? <Alert tone="danger">{t("staff.overlap")}</Alert> : null}{readOnly ? null : <div className="sticky bottom-0 flex justify-end gap-2 bg-bg py-3"><Button onClick={() => { try { const result = api.schedules.save(id, rows, data.version, todayIn("Asia/Damascus")); if (result.affected.length) api.schedules.flag(result.affected.map((item) => item.id)); } catch (caught) { setError(caught instanceof ApiError ? caught.code : "overlap"); } }}>{t("staff.save")}</Button></div>}</div> : null}
      {tab === "off" ? <ul className="mt-4">{data.exceptions.map((item) => <li key={item.id} className="flex justify-between border-b border-border py-2"><span>{t(`staff.${item.kind === "day_off" ? "dayOff" : item.kind === "partial_absence" ? "partial" : item.kind === "extra_hours" ? "extra" : "vacation"}` as "staff.vacation")}</span>{readOnly ? null : <Button variant="ghost" onClick={() => api.schedules.deleteException(item.id)}>{t("common.cancel")}</Button>}</li>)}</ul> : null}
      {tab === "services" ? <ServiceChecks dentistId={id} selected={data.services} readOnly={readOnly} /> : null}
    </div>
  );
}

function ServiceChecks({ dentistId, selected, readOnly }: { dentistId: string; selected: string[]; readOnly: boolean }) {
  const locale = useLocale();
  const t = useTranslations("common");
  const [ids, setIds] = useState(selected);
  const services = api.catalog.all().services;
  return <div className="mt-4 space-y-2">{services.map((item) => <Checkbox key={item.id} checked={ids.includes(item.id)} onChange={(value) => setIds(value ? [...ids, item.id] : ids.filter((id) => id !== item.id))} label={locale === "ar" ? item.nameAr : item.nameEn} />)}{readOnly ? null : <Button onClick={() => api.schedules.saveServices(dentistId, ids)}>{t("save")}</Button>}</div>;
}

export function SettingsScreen({ section }: { section: string }) {
  const t = useTranslations();
  const { user } = useSession();
  const settings = api.settings.get();
  const [draft, setDraft] = useState(settings);
  const [dirty, setDirty] = useState(false);
  const [confirmWord, setConfirmWord] = useState("");
  const sections = ["clinic", "booking", "reminders", "currency", "users", "security", "guardians"] as const;
  const patch = (partial: Partial<typeof settings>) => { setDraft({ ...draft, ...partial }); setDirty(true); };
  return (
    <div className="grid gap-4 md:grid-cols-[260px_1fr]">
      <Card>
        <ul>{sections.map((item) => <li key={item}><Link className={`block rounded-control px-3 py-2 ${section === item ? "bg-mint text-brand" : ""}`} href={`/admin/settings/${item}`}>{t(`settings.${item}` as "settings.clinic")}</Link></li>)}</ul>
      </Card>
      <div>
        <h1 className="mb-4 text-page-title font-semibold">{t("settings.title")}</h1>
        {section === "clinic" ? <Card title={t("settings.clinicDetails")}><div className="grid gap-3"><TextInput value={draft.clinicNameAr} onChange={(event) => patch({ clinicNameAr: event.target.value })} aria-label={t("services.nameAr")} /><TextInput value={draft.clinicNameEn} onChange={(event) => patch({ clinicNameEn: event.target.value })} aria-label={t("services.nameEn")} /><TextInput value={draft.phone} onChange={(event) => patch({ phone: event.target.value })} dir="ltr" aria-label={t("common.phone")} /><TextInput value={draft.address} onChange={(event) => patch({ address: event.target.value })} aria-label={t("settings.address")} /><TextInput value={draft.timeZone} onChange={(event) => patch({ timeZone: event.target.value })} aria-label={t("settings.timeZone")} /><label className="block">{t("settings.logo")}<input className="mt-2 block" type="file" accept="image/png,image/jpeg" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => patch({ logoDataUrl: String(reader.result) }); reader.readAsDataURL(file); }} /></label></div></Card> : null}
        {section === "booking" ? <Card title={t("settings.booking")}><div className="grid gap-3"><NumberField label={t("settings.minNotice")} value={draft.minNoticeHours} onChange={(minNoticeHours) => patch({ minNoticeHours })} /><NumberField label={t("settings.horizon")} value={draft.horizonDays} onChange={(horizonDays) => patch({ horizonDays })} /><NumberField label={t("settings.hold")} hint={t("settings.holdHint")} value={draft.holdMinutes} onChange={(holdMinutes) => patch({ holdMinutes })} /><NumberField label={t("settings.cutoff")} value={draft.cancellationCutoffHours} onChange={(cancellationCutoffHours) => patch({ cancellationCutoffHours })} /><NumberField label={t("settings.noShowLimit")} value={draft.noShowLimit} onChange={(noShowLimit) => patch({ noShowLimit })} /><Link className="text-action underline" href="/admin/services">{t("settings.approvalLink")}</Link></div></Card> : null}
        {section === "reminders" ? <Card title={t("settings.reminders")}><NumberField label={t("settings.first")} value={draft.reminderFirstHours} onChange={(reminderFirstHours) => patch({ reminderFirstHours })} /><NumberField label={t("settings.second")} value={draft.reminderSecondHours} onChange={(reminderSecondHours) => patch({ reminderSecondHours })} /><Link className="text-action underline" href="/notifications">{t("settings.deliveryLog")}</Link><TemplateEditor /></Card> : null}
        {section === "currency" ? <Card title={t("settings.currency")}><p>{t("settings.currencyConfirm")}</p><TextInput className="mt-3" value={confirmWord} onChange={(event) => setConfirmWord(event.target.value)} placeholder={t("settings.typeConfirm")} /><p className="mt-2">{draft.currencyCode} · {draft.decimals}</p></Card> : null}
        {section === "users" && user ? <UsersSettings /> : null}
        {section === "security" ? <Card title={t("settings.security")}><NumberField label={t("settings.idle")} value={draft.idleMinutes} onChange={(idleMinutes) => patch({ idleMinutes })} /><NumberField label={t("settings.absolute")} value={draft.absoluteHours} onChange={(absoluteHours) => patch({ absoluteHours })} /><p className="mt-3 text-caption">{t("settings.passwordRules")}</p></Card> : null}
        {section === "guardians" ? <Card title={t("settings.guardians")}><NumberField label={t("settings.age")} value={draft.minorAge} onChange={(minorAge) => patch({ minorAge })} /><p className="mt-3">{t("settings.expiryText")}</p>{draft.documents.map((doc, index) => <div key={doc.id} className="mt-2 grid gap-2 md:grid-cols-2"><TextInput value={doc.nameAr} onChange={(event) => { const documents = [...draft.documents]; documents[index] = { ...doc, nameAr: event.target.value }; patch({ documents }); }} /><TextInput value={doc.nameEn} onChange={(event) => { const documents = [...draft.documents]; documents[index] = { ...doc, nameEn: event.target.value }; patch({ documents }); }} /></div>)}</Card> : null}
        {dirty ? <div className="sticky bottom-0 mt-4 flex justify-end gap-2 bg-bg py-3"><Button variant="secondary" onClick={() => { setDraft(settings); setDirty(false); }}>{t("common.discard")}</Button><Button disabled={section === "currency" && confirmWord !== "CONFIRM"} onClick={() => { api.settings.save(draft, settings.version); setDirty(false); }}>{t("common.saveChanges")}</Button></div> : null}
      </div>
    </div>
  );
}

function NumberField({ label, value, onChange, hint }: { label: string; value: number; onChange: (value: number) => void; hint?: string }) {
  return <label className="block text-[14px] font-medium">{label}<TextInput className="mt-1" type="number" value={value} onChange={(event) => onChange(Number(event.target.value))} />{hint ? <span className="text-caption text-muted">{hint}</span> : null}</label>;
}

function TemplateEditor() {
  const t = useTranslations();
  const templates = api.settings.templates();
  const [code, setCode] = useState(templates[0]?.code ?? "");
  const [language, setLanguage] = useState<"ar" | "en">("ar");
  const current = templates.find((item) => item.code === code && item.language === language);
  const [body, setBody] = useState(current?.body ?? "");
  const [subject, setSubject] = useState(current?.subject ?? "");
  return <div className="mt-4 space-y-2"><Select value={`${code}:${language}`} onChange={(value) => { const [nextCode, nextLanguage] = value.split(":"); const row = templates.find((item) => item.code === nextCode && item.language === nextLanguage); setCode(nextCode); setLanguage(nextLanguage as "ar"); setBody(row?.body ?? ""); setSubject(row?.subject ?? ""); }} options={templates.map((item) => ({ value: `${item.code}:${item.language}`, label: `${item.code} · ${item.language}` }))} /><TextInput value={subject} onChange={(event) => setSubject(event.target.value)} aria-label={t("settings.subject")} /><TextArea value={body} onChange={(event) => setBody(event.target.value)} /><p className="text-caption">{t("settings.preview")}: {body}</p><Button onClick={() => api.settings.saveTemplate({ code, language, subject, body })}>{t("common.save")}</Button></div>;
}

function UsersSettings() {
  const t = useTranslations();
  const ui = useUi();
  const users = api.users.list();
  const grants = api.users.matrix();
  const managers = api.users.managers();
  return (
    <div className="space-y-4">
      <Card title={t("settings.users")}><DataTable rows={users.map((item) => ({ ...item }))} empty={<EmptyState text={t("patients.emptyTab")} />} columns={[
        { key: "n", header: t("common.name"), primary: true, render: (row) => row.fullName },
        { key: "r", header: t("settings.role"), render: (row) => t(`roles.${row.role}`) },
        { key: "s", header: t("common.status"), render: (row) => <StatusChip status={row.status === "active" ? "active" : "inactive"} /> },
        { key: "a", header: t("common.actions"), render: (row) => <Button size="sm" variant="secondary" onClick={(event) => { event.stopPropagation(); ui.confirm({ title: t("settings.deactivate"), body: t("common.reason"), confirm: t("settings.deactivate"), destructive: true, reason: true }).then((reason) => reason && api.users.setStatus(row.id, row.status !== "active", reason)); }}>{row.status === "active" ? t("settings.deactivate") : t("settings.reactivate")}</Button> },
      ]} /></Card>
      <Card title={t("settings.matrix")}>
        <div className="overflow-auto">
          <table className="w-full text-table">
            <thead><tr><th className="sticky start-0 bg-surface p-2 text-start" /><th className="p-2 text-caption">{t("groups.notifications")}</th>{ROLES.map((role) => <th key={role} className="p-2 text-start">{t(`roles.${role}`)} <span title={t("settings.systemRole")}>🔒</span></th>)}</tr></thead>
            <tbody>
              {GROUPS.map((group) => <tr key={group.id} className="border-t border-border"><th className="sticky start-0 bg-surface p-2 text-start">{t(`groups.${group.id}`)}</th><td />{ROLES.map((role) => { const hasAll = group.codes.every((code) => grants[role].includes(code)); const hasSome = group.codes.some((code) => grants[role].includes(code)); return <td key={role} className="p-2"><input type="checkbox" checked={hasAll} ref={(element) => { if (element) element.indeterminate = hasSome && !hasAll; }} onChange={() => api.users.setGroup(role, [...group.codes], !hasAll)} /></td>; })}</tr>)}
              <tr><th className="p-2 text-start">{t("groups.notifications")}</th><td colSpan={ROLES.length} className="p-2 text-caption">{t("settings.notificationsGroup")}</td></tr>
            </tbody>
          </table>
        </div>
      </Card>
      <Card title={t("settings.manager")}><p className="mb-3 text-table">{t("settings.managerHelp")}</p>{managers.length === 1 ? <Alert tone="warning">{t("settings.lastManager")}</Alert> : null}<ul>{managers.map((item) => <li key={item.id} className="flex justify-between py-2">{item.fullName}<Button variant="secondary" size="sm" onClick={() => api.users.setManager(item.id, false)}>{t("settings.revoke")}</Button></li>)}</ul>{users.filter((item) => !item.permissions.includes("manager:approve")).map((item) => <Button key={item.id} className="me-2 mt-2" variant="secondary" size="sm" onClick={() => api.users.setManager(item.id, true)}>{t("settings.assign")} {item.fullName}</Button>)}</Card>
    </div>
  );
}

export function PublicHome() {
  const { clinic } = useSession();
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [catalog, setCatalog] = useState<"services" | "dentists" | null>(null);
  const name = locale === "ar" ? clinic?.nameAr : clinic?.nameEn;
  const welcome = locale === "ar" ? clinic?.welcomeAr : clinic?.welcomeEn;
  return (
    <div className="grid min-h-screen md:grid-cols-[40%_1fr]">
      <aside className="flex min-h-[160px] flex-col justify-between bg-brand p-8 text-white md:min-h-screen">
        <div>
          {clinic?.logoDataUrl ? <img src={clinic.logoDataUrl} alt="" className="mb-4 h-12 w-12 rounded-full bg-white object-cover" /> : null}
          <p className="text-kpi font-semibold">{name}</p>
          <p className="mt-3 max-w-sm text-body text-white/90">{welcome}</p>
        </div>
        <p className="mt-6 text-caption text-white/80"><bdi className="bdi-ltr">{clinic?.phone}</bdi></p>
      </aside>
      <div className="relative flex items-center justify-center bg-bg p-4 pt-16 md:pt-4">
        <div className="absolute end-4 top-4 flex rounded-control bg-surface p-1 shadow-1">
          {(["ar", "en"] as const).map((item) => (
            <button key={item} type="button" className={`rounded-control px-3 py-1 ${locale === item ? "bg-mint font-semibold text-brand" : "text-muted"}`} onClick={() => router.replace(pathname, { locale: item })}>{item.toUpperCase()}</button>
          ))}
        </div>
        <Card className="w-full max-w-auth border-0 p-8 shadow-[0_1px_4px_rgba(41,37,36,0.08),0_0_0_1px_rgba(231,229,228,0.9)]">
          <h1 className="lh-title text-page-title font-semibold">{name}</h1>
          <p className="mt-2 text-body text-muted">{welcome}</p>
          <div className="mt-6 space-y-3">
            <Button size="lg" className="w-full" onClick={() => router.push("/login")}>{t("public.login")}</Button>
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" size="lg" className="w-full" onClick={() => setCatalog("services")}>{t("public.services")}</Button>
              <Button variant="secondary" size="lg" className="w-full" onClick={() => setCatalog("dentists")}>{t("public.dentists")}</Button>
            </div>
          </div>
        </Card>
      </div>
      <Dialog open={catalog === "services"} title={t("public.services")} wide onClose={() => setCatalog(null)}>
        <PublicServiceList />
      </Dialog>
      <Dialog open={catalog === "dentists"} title={t("public.dentists")} wide onClose={() => setCatalog(null)}>
        <PublicDentistList />
      </Dialog>
    </div>
  );
}

function PublicServiceList() {
  const t = useTranslations();
  const fmt = useFmt();
  const locale = useLocale();
  const rows = api.publicServices();
  if (!rows.length) return <EmptyState text={t("public.services")} />;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rows.map((item) => (
        <article key={item.id} className="rounded-card bg-surface p-4 shadow-[0_1px_4px_rgba(41,37,36,0.08),0_0_0_1px_rgba(231,229,228,0.9)]">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-control bg-mint text-brand">
            <Stethoscope className="h-5 w-5" />
          </div>
          <h3 className="lh-card text-card font-semibold">{locale === "ar" ? item.nameAr : item.nameEn}</h3>
          <p className="mt-2 flex items-center gap-2 text-caption text-muted"><Clock className="h-4 w-4" />{t("common.minutes", { count: item.durationMin })}</p>
          <p className="mt-2 font-semibold text-brand"><bdi className="bdi-ltr">{fmt.money(item.priceMinor)}</bdi></p>
        </article>
      ))}
    </div>
  );
}

function PublicDentistList() {
  const locale = useLocale();
  const rows = api.publicDentists();
  const t = useTranslations("public");
  if (!rows.length) return <EmptyState text={t("dentists")} />;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rows.map((item) => (
        <article key={item.id} className="flex items-center gap-4 rounded-card bg-surface p-4 shadow-[0_1px_4px_rgba(41,37,36,0.08),0_0_0_1px_rgba(231,229,228,0.9)]">
          {item.photoUrl ? (
            <img src={item.photoUrl} alt="" className="h-[72px] w-[72px] rounded-full object-cover shadow-[0_1px_3px_rgba(41,37,36,0.12)]" />
          ) : (
            <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-mint text-brand">
              <span className="text-table font-semibold">{initials(item.fullName)}</span>
            </div>
          )}
          <div className="min-w-0">
            <h3 className="lh-card text-card font-semibold">{item.fullName}</h3>
            {item.altName ? <p className="text-caption text-muted">{item.altName}</p> : null}
            <p className="mt-1 text-caption text-muted">{item.specializations.map((spec) => spec && (locale === "ar" ? spec.nameAr : spec.nameEn)).filter(Boolean).join(locale === "ar" ? "، " : ", ")}</p>
          </div>
        </article>
      ))}
    </div>
  );
}

export function PublicServices() {
  const t = useTranslations("public");
  return <main className="mx-auto max-w-content p-6"><h1 className="mb-4 text-page-title font-semibold">{t("services")}</h1><PublicServiceList /></main>;
}

export function PublicDentists() {
  const t = useTranslations("public");
  return <main className="mx-auto max-w-content p-6"><h1 className="mb-4 text-page-title font-semibold">{t("dentists")}</h1><PublicDentistList /></main>;
}

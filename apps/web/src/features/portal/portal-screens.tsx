"use client";

import { useFmt, useSession } from "@/components/providers";
import { StatusChip } from "@/components/shared/status-chip";
import { Alert, Button, Card, Select, Sheet, Tabs, TextInput } from "@/components/ui/ui";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api/db";
import { cn } from "@/lib/cn";
import { Bell, Calendar, Home, Plus, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { createContext, useContext, useState, type ReactNode } from "react";

const PortalPatientContext = createContext<string | null>(null);

function usePortalPatientId() {
  const { user } = useSession();
  return useContext(PortalPatientContext) ?? user?.patientId ?? null;
}

export function PortalShell({ children }: { children: ReactNode }) {
  const { user, clinic } = useSession();
  const t = useTranslations();
  const pathname = usePathname();
  const locale = useLocale();
  const links = user ? api.myLinks() : [];
  const verified = links.filter((item) => item.status === "verified");
  const [childId, setChildId] = useState<string>("self");
  const child = links.find((item) => item.patientId === childId)?.child;
  const name = locale === "ar" ? clinic?.nameAr : clinic?.nameEn;
  if (!user) return null;
  const items = [
    { href: "/portal", label: t("nav.dashboard"), icon: Home },
    { href: "/portal/book", label: t("nav.book"), icon: Plus },
    { href: "/portal/appointments", label: t("nav.appointments"), icon: Calendar },
    { href: "/portal/notifications", label: t("nav.notifications"), icon: Bell },
    { href: "/portal/profile", label: t("common.more"), icon: UserRound },
  ];
  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-sidebar flex-col bg-brand p-4 text-white md:flex">
        <p className="mb-6 text-[20px] font-semibold">{name}</p>
        {["/portal", "/portal/book", "/portal/appointments", "/portal/services", "/portal/children", "/portal/notifications", "/portal/profile"].map((href) => (
          <Link key={href} href={href} className={cn("mb-1 flex h-11 items-center rounded-control px-3 text-white/90", pathname === href && "bg-mint font-semibold text-brand")}>{labelFor(href, t)}</Link>
        ))}
      </aside>
      <div className="min-w-0 flex-1 pb-20 md:pb-0">
        {!user.emailVerifiedAt ? <Alert tone="warning">{t("portal.verifyBanner")} <button type="button" className="underline" onClick={() => api.auth.resend(user.email)}>{t("auth.resend")}</button></Alert> : null}
        {links.length ? <div className="border-b border-border bg-surface px-4 py-3"><label className="flex flex-wrap items-center gap-2 text-caption">{t("portal.viewing", { name: childId === "self" ? t("portal.myself") : child?.fullName ?? "" })}<Select className="w-56" value={childId} onChange={setChildId} options={[{ value: "self", label: t("portal.myself") }, ...links.map((item) => ({ value: item.patientId, label: `${item.child?.fullName ?? ""} ${item.status !== "verified" ? t("portal.pendingLink") : ""}`.trim(), disabled: item.status !== "verified" }))]} /></label></div> : null}
        {childId !== "self" && child ? <div className="bg-mint px-4 py-2 text-brand">{child.fullName}</div> : null}
        <PortalPatientContext.Provider value={childId === "self" ? user.patientId ?? null : childId}>
          <div className="mx-auto max-w-form p-4">{children}</div>
        </PortalPatientContext.Provider>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-border bg-surface md:hidden">
        {items.map((item) => <Link key={item.href} href={item.href} className={cn("flex h-14 flex-col items-center justify-center text-caption", pathname === item.href && "text-brand")}><item.icon className="h-5 w-5" />{item.label}</Link>)}
      </nav>
      <span className="hidden">{verified.length}</span>
    </div>
  );
}

function labelFor(href: string, t: ReturnType<typeof useTranslations>) {
  if (href.endsWith("/book")) return t("nav.book");
  if (href.endsWith("/appointments")) return t("nav.appointments");
  if (href.endsWith("/services")) return t("nav.catalog");
  if (href.endsWith("/children")) return t("nav.children");
  if (href.endsWith("/notifications")) return t("nav.notifications");
  if (href.endsWith("/profile")) return t("nav.portalProfile");
  return t("nav.dashboard");
}

export function PortalHome() {
  const { user } = useSession();
  const t = useTranslations();
  const fmt = useFmt();
  const patientId = usePortalPatientId();
  const upcoming = api.portalAppointments().filter((item) => (!patientId || item.patientId === patientId) && new Date(item.startsAt) >= new Date() && item.status !== "cancelled");
  const next = upcoming[0];
  const notes = api.notifications.list().slice(0, 3);
  return (
    <div className="space-y-4">
      <h1 className="text-page-title font-semibold">{t("portal.greeting", { name: user?.fullName.split(" ")[0] ?? "" })}</h1>
      <Card title={t("portal.next")}>{next ? <div><p>{fmt.date(next.startsAt)} {fmt.time(next.startsAt)}</p><StatusChip status={next.status} /><div className="mt-3 flex gap-2"><Link href={`/portal/book?reschedule=${next.id}`}><Button>{t("calendar.reschedule")}</Button></Link></div></div> : <div><p>{t("portal.noUpcoming")}</p><Link href="/portal/book"><Button className="mt-3" size="lg">{t("portal.book")}</Button></Link></div>}</Card>
      <Link href="/portal/book"><Button size="lg" className="w-full">{t("portal.book")}</Button></Link>
      <Card title={t("portal.recent")}>{notes.map((item) => <p key={item.id}>{t(`notify.${item.titleKey}` as "notify.appointmentConfirmed", item.params)}</p>)}<Link className="text-action underline" href="/portal/notifications">{t("common.viewAll")}</Link></Card>
    </div>
  );
}

export function PortalBook() {
  const { user } = useSession();
  const t = useTranslations();
  const fmt = useFmt();
  const locale = useLocale();
  const patientId = usePortalPatientId();
  const [step, setStep] = useState(1);
  const [serviceId, setServiceId] = useState("");
  const [dentistId, setDentistId] = useState("any");
  const [date, setDate] = useState(todaySafe());
  const [slot, setSlot] = useState<{ dentistId: string; start: string; end: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const services = api.publicServices();
  const service = services.find((item) => item.id === serviceId);
  const dentists = api.publicDentists().filter((item) => !serviceId || api.catalog.all().dentistServices.some((link) => link.dentistId === item.id && link.serviceId === serviceId));
  const slots = service ? api.slots({ date, durationMin: service.durationMin, dentistId: dentistId === "any" ? undefined : dentistId }) : [];
  if (!user?.emailVerifiedAt) return <Alert tone="warning">{t("portal.verifyBanner")}</Alert>;
  if (done) return <Card title={t("portal.done")}><Link href="/portal/appointments"><Button>{t("portal.viewMine")}</Button></Link></Card>;
  return (
    <div className="space-y-4">
      <p className="text-caption">{step} / 4</p>
      {step === 1 ? <div className="grid gap-3">{services.map((item) => <button key={item.id} type="button" className={cn("rounded-card border p-4 text-start", serviceId === item.id ? "border-2 border-primary bg-mint/40" : "border-border bg-surface")} onClick={() => { setServiceId(item.id); setStep(2); }}><span className="font-semibold">{locale === "ar" ? item.nameAr : item.nameEn}</span><span className="mt-1 block">{t("common.minutes", { count: item.durationMin })} · <bdi className="bdi-ltr">{fmt.money(item.priceMinor)}</bdi></span></button>)}</div> : null}
      {step === 2 ? <div className="grid gap-3"><button type="button" className="rounded-card border border-border p-4 text-start" onClick={() => { setDentistId("any"); setStep(3); }}>{t("appointment.any")}</button>{dentists.map((item) => <button key={item.id} type="button" className="rounded-card border border-border bg-surface p-4 text-start" onClick={() => { setDentistId(item.id); setStep(3); }}>{item.fullName}</button>)}</div> : null}
      {step === 3 ? <div><TextInput type="date" value={date} onChange={(event) => setDate(event.target.value)} /><div className="mt-3 flex flex-wrap gap-2">{slots.map((item) => <button key={item.start + item.dentistId} type="button" className="h-11 rounded-control border border-border px-3" onClick={() => { void api.hold({ dentistId: item.dentistId, startsAt: item.start, endsAt: item.end }).then(() => { setSlot(item); setStep(4); }); }}>{fmt.time(item.start)}</button>)}</div>{slots.length === 0 ? <p className="mt-3">{t("appointment.noSlots")}</p> : null}</div> : null}
      {step === 4 && slot && service && patientId ? <Card title={t("portal.review")}><p>{locale === "ar" ? service.nameAr : service.nameEn}</p><p>{fmt.date(slot.start)} {fmt.time(slot.start)}</p><p><bdi className="bdi-ltr">{fmt.money(service.priceMinor)}</bdi></p><p>{service.requiresApproval ? t("portal.waitingApproval") : t("portal.confirmed")}</p>{api.patients.label(patientId).onlineBookingRestricted ? <Alert tone="info">{t("portal.noShowNote")}</Alert> : null}<Button className="mt-4 w-full" size="lg" onClick={() => { void api.portalBook({ idempotencyKey: crypto.randomUUID(), patientId, dentistId: slot.dentistId, startsAt: slot.start, endsAt: slot.end, serviceIds: [service.id] }).then((result) => setDone(result.created[0]?.id ?? "ok")); }}>{t("appointment.confirm")}</Button></Card> : null}
    </div>
  );
}

function todaySafe() {
  return new Date().toISOString().slice(0, 10);
}

export function PortalAppointments() {
  const t = useTranslations();
  const fmt = useFmt();
  const patientId = usePortalPatientId();
  const [tab, setTab] = useState("upcoming");
  const rows = api.portalAppointments().filter((item) => !patientId || item.patientId === patientId);
  const visible = rows.filter((item) => tab === "upcoming" ? new Date(item.startsAt) >= new Date() && item.status !== "cancelled" : new Date(item.startsAt) < new Date() || item.status === "cancelled");
  const phone = api.publicClinic().phone;
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "upcoming", label: t("portal.upcoming") }, { id: "past", label: t("portal.past") }]} />
      <ul className="mt-4 space-y-3">{visible.map((item) => {
        const soon = new Date(item.startsAt).getTime() - Date.now() < 24 * 3600_000;
        return <li key={item.id}><Card><p>{fmt.date(item.startsAt)} {fmt.time(item.startsAt)}</p><StatusChip status={item.status} />{soon ? <p className="mt-2">{t("portal.contactClinic")} <bdi className="bdi-ltr">{phone}</bdi></p> : null}</Card></li>;
      })}</ul>
    </div>
  );
}

export function PortalServices() {
  const t = useTranslations();
  const fmt = useFmt();
  const locale = useLocale();
  const router = useRouter();
  const [tab, setTab] = useState("services");
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "services", label: t("services.tabServices") }, { id: "dentists", label: t("public.dentists") }]} />
      <div className="mt-4 grid gap-3">{tab === "services" ? api.publicServices().map((item) => <Card key={item.id} title={locale === "ar" ? item.nameAr : item.nameEn} action={<Button onClick={() => router.push("/portal/book")}>{t("nav.book")}</Button>}><p>{t("common.minutes", { count: item.durationMin })} · <bdi className="bdi-ltr">{fmt.money(item.priceMinor)}</bdi></p></Card>) : api.publicDentists().map((item) => <Card key={item.id} title={item.fullName}><p>{item.specializations.map((spec) => spec && (locale === "ar" ? spec.nameAr : spec.nameEn)).join("، ")}</p></Card>)}</div>
    </div>
  );
}

export function PortalChildren() {
  const { user } = useSession();
  const t = useTranslations();
  const fmt = useFmt();
  const [open, setOpen] = useState(false);
  const links = user ? api.myLinks() : [];
  const docs = api.requiredDocuments().map((item) => item.nameAr).join("، ");
  return (
    <div>
      <div className="mb-4 flex justify-between"><h1 className="text-section font-semibold">{t("portal.children")}</h1><Button onClick={() => setOpen(true)}>{t("portal.addChild")}</Button></div>
      <div className="space-y-3">{links.map((item) => <Card key={item.id} title={item.child?.fullName ?? ""}><StatusChip status={item.status} />{item.status === "pending" ? <p className="mt-2">{t("portal.pendingCard", { documents: docs })}</p> : null}{item.status === "restricted" || item.status === "revoked" ? <p>{t("portal.restrictedCard")}</p> : null}{item.expiresOn ? <p className="mt-2">{t("portal.expiryCard", { date: fmt.date(item.expiresOn) })}</p> : null}{item.status === "verified" ? <div className="mt-3 flex gap-2"><Link href="/portal/book"><Button>{t("portal.bookChild")}</Button></Link><Link href="/portal/appointments"><Button variant="secondary">{t("portal.viewChild")}</Button></Link></div> : null}</Card>)}</div>
      <AddChild open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function AddChild({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations();
  const [mode, setMode] = useState<"file" | "new">("new");
  const [form, setForm] = useState({ fullName: "", dateOfBirth: "", fileNumber: "", relationship: "mother" as "mother" });
  return (
    <Sheet open={open} title={t("portal.addChild")} onClose={onClose}>
      <div className="mb-3 flex gap-2"><Button variant={mode === "file" ? "primary" : "secondary"} onClick={() => setMode("file")}>{t("portal.hasFile")}</Button><Button variant={mode === "new" ? "primary" : "secondary"} onClick={() => setMode("new")}>{t("portal.newChild")}</Button></div>
      {mode === "file" ? <TextInput dir="ltr" placeholder={t("patients.file")} value={form.fileNumber} onChange={(event) => setForm({ ...form, fileNumber: event.target.value })} /> : <><TextInput placeholder={t("auth.fullName")} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} /><TextInput className="mt-2" type="date" value={form.dateOfBirth} onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })} /></>}
      <p className="mt-3 text-caption">{t("portal.pendingLink")}</p>
      <Button className="mt-4" onClick={() => { api.portalAddChild(mode === "file" ? { fileNumber: form.fileNumber, relationship: form.relationship } : { fullName: form.fullName, dateOfBirth: form.dateOfBirth, relationship: form.relationship }); onClose(); }}>{t("common.save")}</Button>
    </Sheet>
  );
}

export function PortalProfile() {
  const { user, refresh } = useSession();
  const t = useTranslations();
  const fmt = useFmt();
  const patient = user?.patientId ? api.patients.get(user.patientId) : null;
  const [phone, setPhone] = useState(patient?.phone ?? "");
  const [email, setEmail] = useState(patient?.email ?? user?.email ?? "");
  const [address, setAddress] = useState(patient?.address ?? "");
  const [fileNumber, setFileNumber] = useState("");
  const [claimName, setClaimName] = useState("");
  const [dob, setDob] = useState("");
  const consents = user ? [] : [];
  return (
    <div className="space-y-4">
      <Card title={t("portal.personal")}>
        <p className="mb-2 font-semibold">{patient?.fullName}</p>
        <p className="mb-3 text-caption text-muted">{t("portal.lockedName")}</p>
        <div className="space-y-2"><TextInput dir="ltr" value={phone} onChange={(event) => setPhone(event.target.value)} aria-label={t("common.phone")} /><TextInput dir="ltr" value={email} onChange={(event) => setEmail(event.target.value)} aria-label={t("common.email")} /><TextInput value={address} onChange={(event) => setAddress(event.target.value)} aria-label={t("patients.address")} /><Button onClick={() => { api.auth.updateMe({ phone, email, address }); refresh(); }}>{t("common.save")}</Button></div>
      </Card>
      {!patient?.userId || patient.registrationSource === "reception" ? <Card title={t("portal.linkFile")}><TextInput dir="ltr" placeholder={t("patients.file")} value={fileNumber} onChange={(event) => setFileNumber(event.target.value)} /><TextInput className="mt-2" placeholder={t("auth.fullName")} value={claimName} onChange={(event) => setClaimName(event.target.value)} /><TextInput className="mt-2" type="date" value={dob} onChange={(event) => setDob(event.target.value)} /></Card> : null}
      <Card title={t("common.language")}><p>{user?.language === "ar" ? t("common.arabic") : t("common.english")}</p></Card>
      <Card title={t("portal.security")}><Link href="/forgot-password" className="text-action underline">{t("common.changePassword")}</Link></Card>
      <Card title={t("portal.consents")}>{consents.map((item) => <p key={item}>{fmt.date(item)}</p>)}<p>{t("auth.terms")} · {t("auth.privacy")}</p></Card>
    </div>
  );
}

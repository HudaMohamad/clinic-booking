"use client";

import { useFmt, useSession } from "@/components/providers";
import { RequireAuth, roleAllowed, Unavailable } from "@/components/shared/guards";
import { Avatar, Button, Dialog, Sheet, TextInput } from "@/components/ui/ui";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api/db";
import { canSearchPatients } from "@/lib/auth/permissions";
import { cn } from "@/lib/cn";
import { Bell, Calendar, ChevronLeft, ClipboardList, LayoutDashboard, LogOut, Menu, ScrollText, Search, Settings, Stethoscope, Users, Clock, KeyRound } from "lucide-react";

const CLINIC_LOGO = "/Glossy Emerald DentalClinic Logo.png";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type ReactNode } from "react";

const ICONS = { dashboard: LayoutDashboard, calendar: Calendar, patients: Users, waiting: Clock, pending: ClipboardList, staff: Stethoscope, schedules: Calendar, services: ClipboardList, audit: ScrollText, settings: Settings, notifications: Bell };

export function StaffShell({ children }: { children: ReactNode }) {
  return (
    <RequireAuth area="staff">
      <ShellFrame>{children}</ShellFrame>
    </RequireAuth>
  );
}

function ShellFrame({ children }: { children: ReactNode }) {
  const { user, clinic, refresh } = useSession();
  const t = useTranslations();
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const fmt = useFmt();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [notesOpen, setNotesOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [offline, setOffline] = useState(false);
  const [warn, setWarn] = useState(false);

  useEffect(() => {
    if (!user) return;
    setCollapsed(localStorage.getItem("dcms.sidebar") === "collapsed");
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (canSearchPatients(user.role, user.permissions)) setSearchOpen(true);
      }
    };
    const online = () => setOffline(!navigator.onLine);
    online();
    window.addEventListener("keydown", onKey);
    window.addEventListener("online", online);
    window.addEventListener("offline", online);
    const timer = window.setInterval(() => {
      const idle = api.settings.get().idleMinutes * 60000;
      const last = Number(sessionStorage.getItem("dcms.active") || Date.now());
      const left = idle - (Date.now() - last);
      if (user.expiresAt && Date.now() > new Date(user.expiresAt).getTime()) {
        api.auth.logout();
        router.replace("/login?notice=session");
      } else if (left <= 0) {
        api.auth.logout();
        router.replace("/login?notice=session");
      } else setWarn(left <= 120000);
    }, 15000);
    const bump = () => sessionStorage.setItem("dcms.active", String(Date.now()));
    bump();
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", online);
      window.removeEventListener("pointerdown", bump);
      window.clearInterval(timer);
    };
  }, [router, user]);

  const nav = useMemo(() => (user ? buildNav(user.role) : []), [user]);
  if (!user) return null;
  const allowed = roleAllowed(user.role, pathname);
  const pending = user.role === "admin" || user.role === "receptionist" ? api.dashboard().pending : 0;
  const unread = api.notifications.count();
  const notifications = api.notifications.list().slice(0, 8);
  const results = query.trim() && canSearchPatients(user.role, user.permissions) ? api.searchPatients(query) : [];
  const title = titleFor(pathname, t);
  const clinicName = locale === "ar" ? clinic?.nameAr : clinic?.nameEn;

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem("dcms.sidebar", next ? "collapsed" : "open");
  };
  const sidebarLogo = clinic?.logoDataUrl || encodeURI(CLINIC_LOGO);
  const onDashboard = pathname === "/dashboard";

  return (
    <div className="flex min-h-screen bg-bg">
      <aside className={cn("no-print relative sticky top-0 z-40 hidden h-screen shrink-0 flex-col overflow-hidden bg-brand text-white transition-[width] duration-700 ease-in-out md:flex", collapsed ? "w-sidebar-collapsed" : "w-sidebar")}>
        <SidebarBody collapsed={collapsed} clinicName={clinicName} logo={sidebarLogo} locale={locale} nav={nav} pathname={pathname} pending={pending} user={user} t={t} onNavigate={() => undefined} onToggle={toggleCollapsed} />
      </aside>
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 bg-text/40 md:hidden" onClick={() => setMobileOpen(false)}>
          <aside className="h-full w-[min(100%,300px)] bg-brand text-white" onClick={(event) => event.stopPropagation()}>
            <SidebarBody collapsed={false} clinicName={clinicName} logo={sidebarLogo} locale={locale} nav={nav} pathname={pathname} pending={pending} user={user} t={t} onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      ) : null}
      <div className="relative z-0 min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex min-h-header flex-wrap items-center gap-2 border-b border-border bg-surface/95 px-3 py-2 backdrop-blur sm:gap-3 sm:px-4 md:px-6">
          <button type="button" className="tap rounded-full p-2 md:hidden" aria-label={t("shell.menu")} onClick={() => setMobileOpen(true)}>
            <Menu className="h-5 w-5" />
          </button>
          {/* Header collapse icon removed — sidebar chevron is enough
          <button type="button" className="tap hidden rounded-full p-2 md:inline-flex" aria-label={collapsed ? t("shell.expand") : t("shell.collapse")} onClick={toggleCollapsed}>
            <PanelLeft className="h-5 w-5 rtl:-scale-x-100" />
          </button>
          */}
          {onDashboard ? null : <h1 className="min-w-0 truncate text-[18px] font-semibold sm:text-[20px]">{title}</h1>}
          <div className="ms-auto flex min-w-0 flex-1 items-center justify-end gap-2 sm:flex-none">
            {canSearchPatients(user.role, user.permissions) ? (
              <button type="button" className="tap flex h-10 max-w-full items-center gap-2 rounded-full border border-muted bg-bg px-3 text-start text-muted sm:w-[min(100%,360px)]" onClick={() => setSearchOpen(true)}>
                <Search className="h-4 w-4 shrink-0" />
                <span className="hidden truncate sm:inline">{t("shell.searchPatients")}</span>
                <span className="ms-auto hidden text-caption md:inline">Ctrl K</span>
              </button>
            ) : null}
            <div className="hidden rounded-full bg-bg p-1 text-caption sm:flex">
              {(["ar", "en"] as const).map((item) => (
                <button key={item} type="button" className={cn("rounded-full px-2 py-1", locale === item && "bg-surface font-semibold text-brand shadow-1")} onClick={() => { api.auth.updateMe({ language: item }); refresh(); router.replace(pathname, { locale: item }); }}>
                  {item === "ar" ? "AR" : "EN"}
                </button>
              ))}
            </div>
            <button type="button" className="tap relative rounded-full p-2" aria-label={t("nav.notifications")} onClick={() => setNotesOpen(true)}>
              <Bell className="h-5 w-5" />
              {unread ? <span className="absolute end-0.5 top-0.5 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] font-semibold leading-4 text-white">{unread}</span> : null}
            </button>
            <div className="relative">
              <button type="button" className="tap flex items-center gap-2 rounded-full border border-border bg-surface p-1 pe-2 sm:pe-3" onClick={() => setMenuOpen((value) => !value)}>
                <Avatar name={user.fullName} size={32} />
                <span className="hidden text-start lg:block">
                  <span className="block max-w-[140px] truncate text-table font-semibold leading-5">{user.fullName}</span>
                  <span className="block text-caption text-muted">{t(`roles.${user.role}` as "roles.admin")}</span>
                </span>
              </button>
              {menuOpen ? (
                <div className="absolute end-0 z-40 mt-2 w-56 rounded-card bg-surface py-1 shadow-2">
                  <div className="flex gap-1 px-3 py-2 lg:hidden">
                    {(["ar", "en"] as const).map((item) => (
                      <button key={item} type="button" className={cn("rounded-full px-2 py-1 text-caption", locale === item && "bg-mint font-semibold text-brand")} onClick={() => { api.auth.updateMe({ language: item }); refresh(); router.replace(pathname, { locale: item }); }}>{item.toUpperCase()}</button>
                    ))}
                  </div>
                  <MenuButton onClick={() => { setMenuOpen(false); setProfileOpen(true); }}>{t("common.profile")}</MenuButton>
                  <MenuButton onClick={() => { setMenuOpen(false); setSessionsOpen(true); }}>{t("common.sessions")}</MenuButton>
                  <MenuButton onClick={() => { setMenuOpen(false); setPasswordOpen(true); }}>{t("common.changePassword")}</MenuButton>
                  <MenuButton onClick={() => { api.auth.logout(); router.replace("/login"); }}>{t("common.logout")}</MenuButton>
                </div>
              ) : null}
            </div>
          </div>
        </header>
        {offline ? <div className="bg-warning-tint px-4 py-2 text-warning-text">{t("common.offline")}</div> : null}
        <main className="mx-auto w-full max-w-content p-3 sm:p-4 md:p-6">{allowed ? children : <Unavailable />}</main>
      </div>
      <Dialog open={searchOpen} title={t("shell.searchPatients")} onClose={() => setSearchOpen(false)}>
        <TextInput autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("shell.searchPatients")} />
        <ul className="mt-3">
          {results.map((item) => (
            <li key={item.id}>
              <Link className="block rounded-control px-2 py-2 hover:bg-bg" href={`/patients/${item.id}`} onClick={() => setSearchOpen(false)}>
                <span className="font-semibold">{item.fullName}</span>
                <span className="ms-2 text-caption text-muted"><bdi className="bdi-ltr">{item.fileNumber}</bdi> · <bdi className="bdi-ltr">{item.phone}</bdi></span>
              </Link>
            </li>
          ))}
          {query && results.length === 0 ? <li className="px-2 py-3 text-muted">{t("shell.noResults")}</li> : null}
        </ul>
      </Dialog>
      <Sheet open={notesOpen} title={t("nav.notifications")} width="md" onClose={() => setNotesOpen(false)}>
        <div className="mb-3 flex justify-end">
          <Button variant="ghost" onClick={() => api.notifications.readAll()}>{t("common.markRead")}</Button>
        </div>
        <ul className="space-y-2">
          {notifications.map((item) => (
            <li key={item.id}>
              <Link href={item.link || "/notifications"} className="block rounded-card border border-border p-3" onClick={() => { api.notifications.read(item.id); setNotesOpen(false); }}>
                <span className={cn("font-semibold", !item.isRead && "before:me-2 before:inline-block before:h-2 before:w-2 before:rounded-full before:bg-mint")}>{t(`notify.${item.titleKey}` as "notify.claimWaiting", item.params)}</span>
                <span className="mt-1 block text-caption text-muted">{fmt.date(item.createdAt, true)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link className="mt-4 inline-block text-action underline" href="/notifications" onClick={() => setNotesOpen(false)}>{t("common.viewAll")}</Link>
      </Sheet>
      <Sheet open={profileOpen} title={t("common.profile")} width="md" onClose={() => setProfileOpen(false)}>
        <ProfileForm />
      </Sheet>
      <Dialog open={sessionsOpen} title={t("common.sessions")} onClose={() => setSessionsOpen(false)}>
        <SessionList />
      </Dialog>
      <Dialog open={passwordOpen} title={t("common.changePassword")} onClose={() => setPasswordOpen(false)}>
        <PasswordForm onDone={() => setPasswordOpen(false)} />
      </Dialog>
      <Dialog open={warn} title={t("common.sessionSoon")} onClose={() => setWarn(false)}>
        <div className="flex justify-end">
          <Button onClick={() => { sessionStorage.setItem("dcms.active", String(Date.now())); setWarn(false); }}>{t("common.stay")}</Button>
        </div>
      </Dialog>
    </div>
  );
}

function SidebarBody({ collapsed, clinicName, logo, locale, nav, pathname, pending, user, t, onNavigate, onToggle }: { collapsed: boolean; clinicName?: string; logo?: string; locale: string; nav: ReturnType<typeof buildNav>; pathname: string; pending: number; user: { fullName: string; role: string }; t: ReturnType<typeof useTranslations>; onNavigate: () => void; onToggle?: () => void }) {
  const scrollDir = locale === "ar" ? "ltr" : "rtl";
  const textDir = locale === "ar" ? "rtl" : "ltr";
  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <div className={cn("flex items-center gap-2 px-3 py-5 transition-[padding] duration-700 ease-in-out", collapsed && "flex-col justify-center px-2")}>
        {logo ? <img src={logo} alt="" className="h-10 w-10 shrink-0 rounded-full bg-white object-contain p-0.5" /> : null}
        <div className={cn("min-w-0 overflow-hidden transition-[opacity,max-width] duration-700 ease-in-out", collapsed ? "max-w-0 opacity-0" : "max-w-[200px] flex-1 opacity-100")}>
          <p className="whitespace-nowrap text-[18px] font-semibold leading-6">{clinicName}</p>
          <p className="whitespace-nowrap text-caption text-white/70">Dental Clinic</p>
        </div>
        {onToggle ? (
          <button
            type="button"
            className="tap flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white hover:bg-white/20"
            aria-label={collapsed ? t("shell.expand") : t("shell.collapse")}
            onClick={onToggle}
          >
            <ChevronLeft className={cn("h-4 w-4 transition-transform duration-700 ease-in-out rtl:-scale-x-100", collapsed && "rotate-180")} />
          </button>
        ) : null}
      </div>
      <nav dir={scrollDir} className={cn("sidebar-scroll relative z-10 flex-1 overflow-y-auto overflow-x-hidden px-3 transition-[padding] duration-700 ease-in-out", collapsed && "px-2")} aria-label="Main">
        <div dir={textDir} className="space-y-4">
        {nav.map((group) => (
          <div key={group.label ?? group.items[0]?.href ?? "nav"}>
            {group.label ? <p className={cn("mb-2 overflow-hidden px-3 text-caption text-white/75 transition-[opacity,max-height] duration-700 ease-in-out", collapsed ? "max-h-0 opacity-0" : "max-h-8 opacity-100")}>{t(group.label)}</p> : null}
            {group.items.map((item) => {
              const Icon = ICONS[item.icon];
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link key={item.href} href={item.href} title={collapsed ? t(item.label) : undefined} onClick={onNavigate} className={cn("mb-1 flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-nav font-medium leading-5 text-white/90 transition-[padding] duration-700 ease-in-out hover:bg-white/10", collapsed && "justify-center px-0", active && "bg-mint font-semibold text-brand shadow-1")}>
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className={cn("min-w-0 flex-1 overflow-hidden whitespace-nowrap transition-[opacity,max-width] duration-700 ease-in-out", collapsed ? "max-w-0 opacity-0" : "max-w-[220px] opacity-100")}>{t(item.label)}</span>
                  {item.badge ? <span className={cn("ms-auto shrink-0 overflow-hidden rounded-full bg-white/20 px-2 text-caption transition-[opacity,max-width] duration-700 ease-in-out", collapsed ? "max-w-0 opacity-0" : "max-w-[3rem] opacity-100")}>{pending}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
        </div>
      </nav>
      <div className={cn("relative z-10 flex items-center gap-3 border-t border-white/10 px-4 py-4 transition-[padding] duration-700 ease-in-out", collapsed && "justify-center px-2")}>
        <Avatar name={user.fullName} size={32} />
        <div className={cn("min-w-0 overflow-hidden transition-[opacity,max-width] duration-700 ease-in-out", collapsed ? "max-w-0 opacity-0" : "max-w-[180px] opacity-100")}>
          <p className="truncate text-table font-medium">{user.fullName}</p>
          <p className="truncate text-caption text-white/75">{t(`roles.${user.role}` as "roles.admin")}</p>
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-[radial-gradient(ellipse_at_bottom,_rgba(209,250,229,0.22),_transparent_70%)]" />
    </div>
  );
}

function MenuButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="block w-full px-3 py-2 text-start hover:bg-bg" onClick={onClick}>{children}</button>;
}

function ProfileForm() {
  const { user, refresh } = useSession();
  const t = useTranslations();
  const [name, setName] = useState(user?.fullName ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  if (!user) return null;
  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); api.auth.updateMe({ fullName: name, phone }); refresh(); }}>
      <label className="block text-[14px] font-medium">{t("common.name")}<TextInput className="mt-2" value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label className="block text-[14px] font-medium">{t("common.phone")}<TextInput className="mt-2" value={phone} onChange={(event) => setPhone(event.target.value)} dir="ltr" /></label>
      <p className="text-caption text-muted"><bdi className="bdi-ltr">{user.email}</bdi></p>
      <Button type="submit">{t("common.save")}</Button>
    </form>
  );
}

function SessionList() {
  const t = useTranslations("common");
  const rows = api.auth.sessions();
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li key={row.id} className="flex items-center justify-between gap-3 rounded-card border border-border p-3">
          <span className="text-table">{row.current ? t("current") : row.browser}</span>
          <Button variant="ghost" size="sm" onClick={() => api.auth.revokeSession(row.id)}><LogOut className="h-4 w-4 rtl:-scale-x-100" />{t("logout")}</Button>
        </li>
      ))}
    </ul>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); try { api.auth.changePassword(current, next); onDone(); } catch { setError(t("errors.WEAK_PASSWORD")); } }}>
      {error ? <p className="text-danger">{error}</p> : null}
      <TextInput type="password" autoComplete="current-password" placeholder={t("auth.currentPassword")} value={current} onChange={(event) => setCurrent(event.target.value)} />
      <TextInput type="password" autoComplete="new-password" placeholder={t("auth.newPassword")} value={next} onChange={(event) => setNext(event.target.value)} />
      <p className="text-caption text-muted">{t("auth.strength")}</p>
      <div className="flex justify-end"><Button type="submit"><KeyRound className="h-4 w-4" />{t("common.save")}</Button></div>
    </form>
  );
}

type NavItem = { href: string; label: string; icon: keyof typeof ICONS; badge?: boolean };

function buildNav(role: string): { label?: string; items: NavItem[] }[] {
  const main: NavItem[] = [{ href: "/dashboard", label: role === "dentist" ? "nav.myDay" : "nav.dashboard", icon: "dashboard" }, { href: "/reception/calendar", label: "nav.calendar", icon: "calendar" }];
  if (role === "dentist") return [{ items: main }];
  const patients: NavItem[] = role === "admin" || role === "receptionist"
    ? [{ href: "/patients", label: "nav.patientList", icon: "patients" }, { href: "/patients/claims", label: "nav.claims", icon: "patients" }, { href: "/patients/guardian-links", label: "nav.guardians", icon: "patients" }]
    : [{ href: "/patients", label: "nav.patients", icon: "patients" }];
  const groups: { label?: string; items: NavItem[] }[] = [{ items: main }, { label: "nav.patients", items: patients }];
  if (role === "admin" || role === "receptionist") {
    groups.push({ items: [{ href: "/waiting-list", label: "nav.waiting", icon: "waiting" }, { href: "/pending-bookings", label: "nav.pending", icon: "pending", badge: true }] });
  }
  if (role === "admin") {
    groups.push({ label: "nav.administration", items: [
      { href: "/admin/staff", label: "nav.staff", icon: "staff" },
      { href: "/admin/schedules", label: "nav.schedules", icon: "schedules" },
      { href: "/admin/services", label: "nav.services", icon: "services" },
      { href: "/admin/audit-log", label: "nav.audit", icon: "audit" },
      { href: "/admin/settings/clinic", label: "nav.settings", icon: "settings" },
    ] });
  }
  return groups;
}

function titleFor(pathname: string, t: ReturnType<typeof useTranslations>) {
  if (pathname.startsWith("/reception/calendar")) return t("calendar.title");
  if (pathname.startsWith("/patients/claims")) return t("patients.claimsTitle");
  if (pathname.startsWith("/patients/guardian")) return t("guardians.title");
  if (pathname.startsWith("/patients")) return t("patients.title");
  if (pathname.startsWith("/waiting")) return t("queues.waitingTitle");
  if (pathname.startsWith("/pending")) return t("queues.pendingTitle");
  if (pathname.startsWith("/admin/staff")) return t("staff.title");
  if (pathname.startsWith("/admin/schedules") || pathname.includes("/schedule")) return t("staff.schedules");
  if (pathname.startsWith("/admin/services")) return t("services.title");
  if (pathname.startsWith("/admin/audit")) return t("queues.auditTitle");
  if (pathname.startsWith("/admin/settings")) return t("settings.title");
  if (pathname.startsWith("/notifications")) return t("queues.notifications");
  return t("dashboard.title");
}

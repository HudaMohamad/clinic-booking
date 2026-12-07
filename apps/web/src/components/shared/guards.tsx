"use client";

import { useSession } from "@/components/providers";
import { Link } from "@/i18n/navigation";
import { landingPath } from "@/lib/api/db";
import type { RoleCode } from "@/lib/auth/permissions";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useEffect, type ReactNode } from "react";
import { Skeleton } from "../ui/ui";

export function Unavailable() {
  const t = useTranslations("common");
  const { user } = useSession();
  const href = user ? landingPath(user.role) : "/login";
  return (
    <div className="mx-auto flex min-h-[50vh] max-w-form flex-col items-start justify-center gap-4 p-6">
      <h1 className="text-page-title font-semibold">{t("unavailableTitle")}</h1>
      <p className="text-body text-muted">{t("unavailableBody")}</p>
      <Link className="text-action underline" href={href}>{t("home")}</Link>
    </div>
  );
}

export function RequireAuth({ area, children }: { area: "staff" | "portal"; children: ReactNode }) {
  const { ready, user } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace(`/login?returnTo=${encodeURIComponent(pathname)}`);
  }, [ready, user, router, pathname]);
  if (!ready || !user) return <div className="p-6"><Skeleton className="h-40 w-full" /></div>;
  const staff = user.role !== "patient";
  if (area === "staff" && !staff) return <Unavailable />;
  if (area === "portal" && staff) return <Unavailable />;
  return children;
}

export function roleAllowed(role: RoleCode, path: string) {
  if (path.startsWith("/admin/settings") || path.startsWith("/admin/audit") || path.startsWith("/admin/staff") || path.startsWith("/admin/services")) return role === "admin";
  if (path.startsWith("/admin/schedules") || path.startsWith("/admin/dentists")) return role === "admin" || role === "receptionist" || role === "dentist";
  if (path.startsWith("/patients/claims") || path.startsWith("/patients/guardian-links") || path.startsWith("/pending-bookings") || path.startsWith("/waiting-list")) return role === "admin" || role === "receptionist";
  if (path.startsWith("/patients")) return role !== "dentist";
  if (path.startsWith("/reception/calendar/new")) return role === "admin" || role === "receptionist";
  return true;
}

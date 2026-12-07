"use client";
import { RequireAuth } from "@/components/shared/guards";
import { PortalShell } from "@/features/portal/portal-screens";
export default function Layout({ children }: { children: React.ReactNode }) {
  return <RequireAuth area="portal"><PortalShell>{children}</PortalShell></RequireAuth>;
}

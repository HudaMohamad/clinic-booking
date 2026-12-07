"use client";

import { api, bootClient, subscribe } from "@/lib/api/db";
import type { Locale } from "@/i18n/routing";
import { ageParts, formatDate, formatMoney, formatTime } from "@/lib/format";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { UiProvider } from "./ui/ui";

export type SessionUser = NonNullable<ReturnType<typeof api.auth.session>>;
type Clinic = ReturnType<typeof api.publicClinic>;

const SessionContext = createContext<{ ready: boolean; user: SessionUser | null; clinic: Clinic | null; refresh: () => void }>({
  ready: false,
  user: null,
  clinic: null,
  refresh: () => undefined,
});

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

export function Providers({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const refresh = () => {
    setUser(api.auth.session());
    setClinic(api.publicClinic());
  };
  useEffect(() => {
    let active = true;
    void bootClient().finally(() => {
      if (!active) return;
      refresh();
      setReady(true);
    });
    const unsubscribe = subscribe(() => {
      refresh();
      queryClient.invalidateQueries();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  const value = useMemo(() => ({ ready, user, clinic, refresh }), [ready, user, clinic]);
  return (
    <QueryClientProvider client={queryClient}>
      <SessionContext.Provider value={value}>
        <UiProvider>{children}</UiProvider>
      </SessionContext.Provider>
    </QueryClientProvider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}

export function useFmt() {
  const locale = useLocale() as Locale;
  const { clinic } = useSession();
  const t = useTranslations("common");
  const calendar = useTranslations("calendar");
  const tz = clinic?.timeZone ?? "Asia/Damascus";
  return {
    locale,
    tz,
    money: (minor: number) => formatMoney(minor, locale, clinic?.decimals ?? 0),
    date: (value: string, relative = false) => formatDate(value, locale, tz, relative ? { today: t("today"), tomorrow: t("tomorrow") } : undefined),
    time: (value: string) => formatTime(value, locale, tz),
    age: (dob: string) => {
      const parts = ageParts(dob, tz);
      return parts.years < 5 ? calendar("ageDetail", parts) : calendar("age", { years: parts.years });
    },
  };
}

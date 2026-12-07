"use client";

import { useSession } from "@/components/providers";
import { Alert, Button, Checkbox, Select, TextInput } from "@/components/ui/ui";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { ApiError, api, landingPath } from "@/lib/api/db";
import { Eye, EyeOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const CLINIC_LOGO = "/Glossy Emerald DentalClinic Logo.png";
const AUTH_HERO_KEY = "dcms.login-hero";
const AUTH_HEROES = [
  "/dental_images_download_pack/01_dentist_patient_greeting.jpg",
  "/dental_images_download_pack/02_dental_team_with_patient.jpg",
  "/dental_images_download_pack/03_dentist_explaining_xray.jpg",
  "/dental_images_download_pack/04_dentist_examination.jpg",
  "/dental_images_download_pack/05_smiling_patient.jpg",
  "/dental_images_download_pack/06_doctor_patient_conversation.jpg",
  "/dental_images_download_pack/07_smiling_dental_team.jpg",
  "/dental_images_download_pack/08_female_dentist_patient.jpg",
  "/dental_images_download_pack/09_dentist_greeting_patients.jpg",
  "/dental_images_download_pack/10_dentist_treating_patient.jpg",
];

function pickAuthHero() {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const saved = sessionStorage.getItem(AUTH_HERO_KEY);
  if (nav?.type !== "reload" && saved && AUTH_HEROES.includes(saved)) return saved;
  const next = AUTH_HEROES[Math.floor(Math.random() * AUTH_HEROES.length)];
  sessionStorage.setItem(AUTH_HERO_KEY, next);
  return next;
}

function useAuthHero() {
  const [src, setSrc] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const next = pickAuthHero();
    let cancelled = false;
    const reveal = () => {
      if (cancelled) return;
      setSrc(next);
      setReady(true);
    };
    const image = new Image();
    image.onload = reveal;
    image.onerror = reveal;
    image.src = next;
    if (image.complete) reveal();
    return () => {
      cancelled = true;
    };
  }, []);
  return { src, ready };
}

export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  const { clinic } = useSession();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { src: hero, ready: heroReady } = useAuthHero();
  const name = locale === "ar" ? clinic?.nameAr : clinic?.nameEn;
  const logo = `${encodeURI(CLINIC_LOGO)}?v=3`;
  return (
    <div dir="ltr" className="flex h-dvh items-center justify-center overflow-hidden bg-[#EEEDEC] p-4">
      <div className="grid max-h-[calc(100dvh-2rem)] w-full max-w-[960px] overflow-hidden rounded-[24px] bg-white shadow-[0_16px_48px_rgba(41,37,36,0.16)] md:grid-cols-2">
        <div className="relative hidden min-h-[280px] overflow-hidden bg-mint md:block">
          {heroReady ? null : (
            <div className="auth-hero-skeleton absolute inset-0 z-10 flex items-center justify-center" role="status" aria-label="Loading">
              <span className="auth-hero-spinner" aria-hidden />
            </div>
          )}
          {hero ? (
            <img
              src={hero}
              alt=""
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${heroReady ? "opacity-100" : "opacity-0"}`}
            />
          ) : null}
        </div>
        <div className="relative min-h-0 overflow-y-auto">
          <div className="px-6 pb-5 pt-6 sm:px-12 sm:pb-6 sm:pt-7">
            <div className="absolute right-4 top-4 flex rounded-full bg-bg p-1">
              {(["ar", "en"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`rounded-full px-3 py-1 text-caption ${locale === item ? "bg-white font-semibold text-brand shadow-1" : "text-muted"}`}
                  onClick={() => router.replace(pathname, { locale: item })}
                >
                  {item.toUpperCase()}
                </button>
              ))}
            </div>
            <div dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-[360px] pt-6">
              <img
                src={logo}
                alt={name ?? ""}
                className="mx-auto mb-5 block h-28 w-auto max-w-[240px] bg-transparent object-contain"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
              <h1 className="lh-title text-page-title font-semibold text-text">{title}</h1>
              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LoginScreen() {
  const t = useTranslations();
  const router = useRouter();
  const params = useSearchParams();
  const { refresh, clinic } = useSession();
  const locale = useLocale();
  const name = locale === "ar" ? clinic?.nameAr : clinic?.nameEn;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState(params.get("notice") === "session" ? "session" : "");
  const [loading, setLoading] = useState(false);
  return (
    <AuthFrame title={t("auth.welcomeBack", { name: name ?? "" })}>
      <p className="mb-6 mt-2 text-body text-muted">{t("auth.loginHelp")}</p>
      {error === "session" ? <Alert tone="info">{t("common.sessionExpired")}</Alert> : null}
      {error === "invalid" ? <Alert tone="danger" title={t("auth.invalid")} /> : null}
      {error === "throttled" ? <Alert tone="warning">{t("auth.throttled")}</Alert> : null}
      {error === "unverified" ? <Alert tone="warning"><button type="button" className="underline" onClick={() => api.auth.resend(email)}>{t("auth.resend")}</button></Alert> : null}
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        setLoading(true);
        void (async () => {
          try {
            const session = await api.auth.login(email, password);
            refresh();
            if (!session.emailVerifiedAt) setError("unverified");
            const requested = params.get("returnTo");
            const next = requested && requested.startsWith("/") && !requested.startsWith("//") ? requested : landingPath(session.role);
            router.replace(next);
          } catch (caught) {
            setError(caught instanceof ApiError && caught.code === "THROTTLED" ? "throttled" : "invalid");
          } finally {
            setLoading(false);
          }
        })();
      }}>
        <TextInput type="email" autoFocus autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} aria-label={t("common.email")} placeholder={t("common.email")} />
        <div className="relative">
          <TextInput className="pe-10" type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} aria-label={t("common.password")} placeholder={t("common.password")} />
          <button
            type="button"
            className="absolute end-2 top-1/2 -translate-y-1/2 rounded-control p-1 text-muted hover:text-action"
            onClick={() => setShow((value) => !value)}
            aria-label={show ? t("auth.hidePassword") : t("auth.showPassword")}
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={loading} disabled={error === "throttled"}>{t("auth.login")}</Button>
        <div className="text-center"><Link className="text-action underline" href="/forgot-password">{t("auth.forgot")}</Link></div>
      </form>
      <p className="mt-5 text-center text-caption text-muted">
        {t("auth.noAccount")}{" "}
        <Link className="font-semibold text-action" href="/register">{t("auth.createAccount")}</Link>
      </p>
      <p className="mt-2 flex justify-center gap-4 text-caption">
        <Link className="text-muted" href="/privacy">{t("auth.privacy")}</Link>
        <Link className="text-muted" href="/terms">{t("auth.terms")}</Link>
      </p>
    </AuthFrame>
  );
}

export function RegisterScreen() {
  const t = useTranslations();
  const router = useRouter();
  const locale = useLocale() as "ar" | "en";
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", dateOfBirth: "", gender: "female", password: "", confirm: "", terms: false, privacy: false });
  const [error, setError] = useState("");
  const minor = form.dateOfBirth && new Date().getFullYear() - Number(form.dateOfBirth.slice(0, 4)) < 18;
  const strength = form.password.length >= 12 ? "strong" : form.password.length >= 8 ? "fair" : "weak";
  return (
    <AuthFrame title={t("auth.register")}>
      {error ? <Alert tone="danger">{t(`errors.${error}` as "errors.EMAIL_EXISTS")}</Alert> : null}
      {minor ? <Alert tone="warning">{t("auth.underAge")}</Alert> : null}
      <form className="mt-4 space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (form.password !== form.confirm) return setError("WEAK_PASSWORD");
        void (async () => {
          try {
            await api.auth.register({ ...form, gender: form.gender as "female", language: locale });
            router.push("/check-email");
          } catch (caught) {
            setError(caught instanceof ApiError ? caught.code : "NETWORK");
          }
        })();
      }}>
        <TextInput required aria-label={t("auth.fullName")} placeholder={t("auth.fullName")} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} />
        <TextInput required type="email" aria-label={t("common.email")} placeholder={t("common.email")} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
        <TextInput required dir="ltr" aria-label={t("common.phone")} placeholder={t("common.phone")} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
        <TextInput required type="date" aria-label={t("auth.dob")} value={form.dateOfBirth} onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })} />
        <Select aria-label={t("auth.gender")} value={form.gender} onChange={(gender) => setForm({ ...form, gender })} options={[{ value: "male", label: t("auth.male") }, { value: "female", label: t("auth.female") }, { value: "other", label: t("auth.other") }]} />
        <TextInput required type="password" aria-label={t("common.password")} placeholder={t("common.password")} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
        <p className="text-caption text-muted">{t("auth.strength")} · {t(`auth.${strength}` as "auth.weak")}</p>
        <TextInput required type="password" aria-label={t("auth.confirmPassword")} placeholder={t("auth.confirmPassword")} value={form.confirm} onChange={(event) => setForm({ ...form, confirm: event.target.value })} />
        <Checkbox checked={form.terms} onChange={(terms) => setForm({ ...form, terms })} label={<Link href="/terms" className="text-action underline">{t("auth.acceptTerms")}</Link>} />
        <Checkbox checked={form.privacy} onChange={(privacy) => setForm({ ...form, privacy })} label={<Link href="/privacy" className="text-action underline">{t("auth.acceptPrivacy")}</Link>} />
        <Button type="submit" size="lg" className="w-full" disabled={Boolean(minor) || !form.terms || !form.privacy}>{t("auth.createAccount")}</Button>
      </form>
    </AuthFrame>
  );
}

export function CheckEmailScreen() {
  const t = useTranslations();
  const [sent, setSent] = useState(false);
  return (
    <AuthFrame title={t("auth.checkEmail")}>
      <p className="mt-3 text-body text-muted">{t("auth.checkEmailBody")}</p>
      <Button className="mt-6" variant="secondary" onClick={() => { api.auth.resend(""); setSent(true); }}>{t("auth.resend")}</Button>
      {sent ? <p className="mt-3 text-caption">{t("auth.sentNeutral")}</p> : null}
    </AuthFrame>
  );
}

export function VerifyEmailScreen() {
  const t = useTranslations();
  const token = useSearchParams().get("token") ?? "";
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (!token) {
      setOk(false);
      return;
    }
    try {
      api.auth.verify(token);
      setOk(true);
    } catch {
      setOk(false);
    }
  }, [token]);
  return (
    <AuthFrame title={t("auth.checkEmail")}>
      {ok ? <Alert tone="success">{t("auth.verifySuccess")}</Alert> : <Alert tone="warning">{t("auth.verifyExpired")}</Alert>}
      <Link href="/login" className="mt-4 inline-block"><Button>{ok ? t("auth.continueLogin") : t("auth.resend")}</Button></Link>
    </AuthFrame>
  );
}

export function ForgotScreen() {
  const t = useTranslations();
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  return (
    <AuthFrame title={t("auth.forgotTitle")}>
      {done ? <Alert tone="info">{t("auth.sentNeutral")}</Alert> : (
        <form className="mt-4 space-y-4" onSubmit={(event) => { event.preventDefault(); api.auth.forgot(email); setDone(true); }}>
          <TextInput required type="email" value={email} onChange={(event) => setEmail(event.target.value)} aria-label={t("common.email")} />
          <Button type="submit" className="w-full">{t("common.confirm")}</Button>
        </form>
      )}
    </AuthFrame>
  );
}

export function ResetScreen({ invite = false }: { invite?: boolean }) {
  const t = useTranslations();
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const strength = password.length >= 12 ? "strong" : password.length >= 8 ? "fair" : "weak";
  return (
    <AuthFrame title={invite ? t("auth.setTitle") : t("auth.resetTitle")}>
      {invite ? <p className="mt-2 text-muted">{t("auth.setWelcome")}</p> : null}
      {error ? <Alert tone="danger">{t(`errors.${error}` as "errors.TOKEN_EXPIRED")}</Alert> : null}
      <form className="mt-4 space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (password !== confirm) return setError("WEAK_PASSWORD");
        try { api.auth.reset(token, password, invite); router.replace("/login"); } catch (caught) { setError(caught instanceof ApiError ? caught.code : "TOKEN_EXPIRED"); }
      }}>
        <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} aria-label={t("auth.newPassword")} />
        <p className="text-caption text-muted">{t("auth.strength")} · {t(`auth.${strength}` as "auth.weak")}</p>
        <TextInput type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} aria-label={t("auth.confirmPassword")} />
        <Button type="submit" className="w-full">{t("common.save")}</Button>
      </form>
    </AuthFrame>
  );
}

export function LegalScreen({ kind }: { kind: "privacy" | "terms" }) {
  const t = useTranslations("auth");
  return (
    <AuthFrame title={kind === "privacy" ? t("privacy") : t("terms")}>
      <p className="mt-4 text-body">{kind === "privacy" ? t("privacyBody") : t("termsBody")}</p>
    </AuthFrame>
  );
}

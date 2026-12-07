import type { Locale } from "@/i18n/routing";

export function timeZoneOffset(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(pick("year"), pick("month") - 1, pick("day"), pick("hour") % 24, pick("minute"), pick("second"));
  return asUtc - date.getTime();
}

export function zonedDateTime(date: string, time: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  return new Date(guess.getTime() - timeZoneOffset(guess, timeZone));
}

export function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(pick("year")),
    month: Number(pick("month")),
    day: Number(pick("day")),
    hour: Number(pick("hour")) % 24,
    minute: Number(pick("minute")),
    weekday: weekdayMap[pick("weekday")] ?? 0,
    date: `${pick("year")}-${pick("month")}-${pick("day")}`,
    time: `${String(Number(pick("hour")) % 24).padStart(2, "0")}:${pick("minute")}`,
  };
}

export function addDays(date: string, days: number, timeZone: string) {
  const start = zonedDateTime(date, "12:00", timeZone);
  start.setUTCDate(start.getUTCDate() + days);
  return zonedParts(start, timeZone).date;
}

export function todayIn(timeZone: string) {
  return zonedParts(new Date(), timeZone).date;
}

/** First day of the week follows the browser locale for the chosen language (U5 fallback). */
export function weekStartsOn(locale: Locale) {
  const tag =
    locale === "ar"
      ? "ar-SY"
      : typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("en")
        ? navigator.language
        : "en-US";
  try {
    const info = (new Intl.Locale(tag) as Intl.Locale & { getWeekInfo?: () => { firstDay: number } }).getWeekInfo?.();
    if (info) return info.firstDay % 7;
  } catch {
    /* Locale week info is unavailable. */
  }
  return locale === "ar" ? 6 : 0;
}

export function orderedWeekdays(locale: Locale) {
  const start = weekStartsOn(locale);
  return Array.from({ length: 7 }, (_, index) => (start + index) % 7);
}

export function minutesOf(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

export function timeFromMinutes(value: number) {
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

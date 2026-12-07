import type { Locale } from "@/i18n/routing";
import { todayIn, zonedParts, addDays } from "./time";

const MONTHS_AR = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

export function formatMoney(minor: number, locale: Locale, decimals = 0) {
  const amount = decimals === 0 ? minor : minor / 10 ** decimals;
  const number = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
  return locale === "ar" ? `${number} ل.س` : `${number} SYP`;
}

export function formatDate(value: string | Date, locale: Locale, timeZone: string, labels?: { today: string; tomorrow: string }) {
  const date = typeof value === "string" && value.length === 10 ? value : zonedParts(new Date(value), timeZone).date;
  const today = todayIn(timeZone);
  if (labels && date === today) return labels.today;
  if (labels && date === addDays(today, 1, timeZone)) return labels.tomorrow;
  const [year, month, day] = date.split("-").map(Number);
  const monthName = locale === "ar" ? MONTHS_AR[month - 1] : MONTHS_EN[month - 1];
  return `${day} ${monthName} ${year}`;
}

export function formatTime(value: string | Date, locale: Locale, timeZone: string) {
  const parts = typeof value === "string" && value.length === 5 ? { hour: Number(value.slice(0, 2)), minute: Number(value.slice(3, 5)) } : zonedParts(new Date(value), timeZone);
  const hour24 = parts.hour;
  const hour = hour24 % 12 || 12;
  const minute = String(parts.minute).padStart(2, "0");
  const suffix = hour24 < 12 ? (locale === "ar" ? "ص" : "AM") : locale === "ar" ? "م" : "PM";
  return `${hour}:${minute} ${suffix}`;
}

export function formatDateTime(value: string, locale: Locale, timeZone: string) {
  return `${formatDate(value, locale, timeZone)} ${formatTime(value, locale, timeZone)}`;
}

export function ageParts(dateOfBirth: string, timeZone: string) {
  const today = todayIn(timeZone);
  const [year, month, day] = dateOfBirth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let years = ty - year;
  let months = tm - month;
  if (td < day) months -= 1;
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years: Math.max(0, years), months: Math.max(0, months) };
}

export function isMinor(dateOfBirth: string, timeZone: string, threshold = 18) {
  return ageParts(dateOfBirth, timeZone).years < threshold;
}

export function eighteenthBirthday(dateOfBirth: string) {
  const [year, month, day] = dateOfBirth.split("-");
  return `${Number(year) + 18}-${month}-${day}`;
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0].slice(0, 2);
  return `${words[0][0]}${words[1][0]}`;
}

export function normalizeSearch(value: string) {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatPhone(phone: string) {
  const digits = phone.replace(/[^\d+]/g, "");
  if (digits.startsWith("+963") && digits.length >= 12) {
    const rest = digits.slice(4);
    return `+963 ${rest.slice(0, 2)} ${rest.slice(2, 5)} ${rest.slice(5)}`.trim();
  }
  return phone;
}

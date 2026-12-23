/**
 * Workspace brand, locale, currency and runtime configuration.
 */

import brand from "../../brand/identity.json";

const version = "?v=" + encodeURIComponent(brand.name);
export const BRAND_CONFIG = {
  companyName: brand.name,
  portalTitle: brand.name + " | Project workspace",
  descriptor: brand.description,
  logoPath: "/app/symbol.svg" + version,
  profileLogoPath: "/app/mark-192.png" + version,
  faviconPath: "/favicon.png" + version,
  touchIcon: "/mark-180.png" + version,
  currency: {
    code: "INR",
    symbol: "₹",
    locale: "en-IN",
    minorUnit: "paise",
    minorUnitRatio: 100,
  },
  timezone: "Asia/Kolkata",
  canvas: brand.canvas,
  primary: brand.primary,
} as const;

/**
 * Format integer minor units (paise) to display Indian Rupees (₹).
 * Never use formatted string for arithmetic; integer minor units remain the authority.
 */
export function formatRupees(minorUnits: number | bigint): string {
  const units = Number(minorUnits) / BRAND_CONFIG.currency.minorUnitRatio;
  return new Intl.NumberFormat(BRAND_CONFIG.currency.locale, {
    style: "currency",
    currency: BRAND_CONFIG.currency.code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(units);
}

/**
 * Format date in business timezone (Asia/Kolkata) with consistent human readability.
 */
export function formatBusinessDate(date: Date | string | number): string {
  const d =
    typeof date === "string" || typeof date === "number"
      ? new Date(date)
      : date;
  return new Intl.DateTimeFormat(BRAND_CONFIG.currency.locale, {
    timeZone: BRAND_CONFIG.timezone,
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(d);
}

/**
 * Format timestamp in business timezone (Asia/Kolkata) with hours and minutes.
 */
export function formatBusinessTimestamp(date: Date | string | number): string {
  const d =
    typeof date === "string" || typeof date === "number"
      ? new Date(date)
      : date;
  return new Intl.DateTimeFormat(BRAND_CONFIG.currency.locale, {
    timeZone: BRAND_CONFIG.timezone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

/** Calendar key for due dates; UTC midnight must not change the practice's day. */
export function businessDateISO(date:Date=new Date()):string {
 const parts=new Intl.DateTimeFormat('en',{timeZone:BRAND_CONFIG.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const value=(type:string)=>parts.find(p=>p.type===type)?.value;
 return `${value('year')}-${value('month')}-${value('day')}`;
}

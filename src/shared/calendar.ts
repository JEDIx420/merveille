/** Calendar keys are local dates, never instants. Use UTC only for calendar arithmetic. */
export type CalendarKind = "date" | "time" | "month" | "datetime-local";
export const formatHint = {
  date: "YYYY-MM-DD",
  month: "YYYY-MM",
  time: "HH:mm",
  "datetime-local": "YYYY-MM-DDTHH:mm",
};

function validDay(day: string) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day) || day.startsWith("0000")) return false;
  const parsed = new Date(day + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

export function calendarError(kind: CalendarKind, value: string, min?: string, max?: string) {
  if (!value) return "";
  const time = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
  const valid =
    kind === "month"
      ? validDay(value + "-01")
      : kind === "time"
        ? time.test(value)
        : kind === "date"
          ? validDay(value)
          : validDay(value.slice(0, 10)) && value[10] === "T" && time.test(value.slice(11));
  if (!valid) return "Use " + formatHint[kind] + ".";
  if (min && value < min) return "Choose " + min + " or later.";
  if (max && value > max) return "Choose " + max + " or earlier.";
  return "";
}

export function dateOffset(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Preserve the day where possible, including month ends and leap years. */
export function monthOffset(day: string, months: number) {
  const date = new Date(day.slice(0, 7) + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
  date.setUTCDate(Math.min(date.getUTCDate(), Number(day.slice(8))));
  return date.toISOString().slice(0, 10);
}

export function mondayOffset(day: string) {
  return (new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7;
}
export function calendarDays(day: string) {
  const first = day.slice(0, 7) + "-01";
  return Array.from({ length: 42 }, (_, index) => dateOffset(first, index - mondayOffset(first)));
}

export function calendarKey(day: string, key: string, year: boolean, months: boolean) {
  if (key === "PageUp" || key === "PageDown")
    return monthOffset(day, (key === "PageUp" ? -1 : 1) * (year || months ? 12 : 1));
  if (key === "Home") return months ? day.slice(0, 4) + "-01-01" : dateOffset(day, -mondayOffset(day));
  if (key === "End") return months ? day.slice(0, 4) + "-12-01" : dateOffset(day, 6 - mondayOffset(day));
  const delta =
    key === "ArrowLeft"
      ? -1
      : key === "ArrowRight"
        ? 1
        : key === "ArrowUp"
          ? months
            ? -3
            : -7
          : key === "ArrowDown"
            ? months
              ? 3
              : 7
            : 0;
  return !delta ? null : months ? monthOffset(day, delta) : dateOffset(day, delta);
}

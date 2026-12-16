"use client";
import {
  useId,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useImperativeHandle,
  type ComponentPropsWithRef,
  type KeyboardEvent,
} from "react";
import * as Popover from "@radix-ui/react-popover";
import { CalendarDays, ChevronLeft, ChevronRight, ChevronDown, Clock3, X } from "lucide-react";
import { businessDateISO, BRAND_CONFIG, formatBusinessDate } from "@/shared/config";
import {
  calendarDays,
  calendarError,
  calendarKey,
  dateOffset,
  formatHint,
  monthOffset,
  type CalendarKind,
} from "@/shared/calendar";
import s from "./studio-date.module.css";

const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const fullDay = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const week = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const two = (n: number) => String(n).padStart(2, "0");
function now() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: BRAND_CONFIG.timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}
function prettyTime(value: string) {
  const hour = Number(value.slice(0, 2));
  return (hour % 12 || 12) + value.slice(2) + (hour >= 12 ? " pm" : " am");
}
function pretty(kind: CalendarKind, value: string) {
  if (kind === "time") return prettyTime(value);
  if (kind === "month") return monthName.format(new Date(value + "-01"));
  return (
    formatBusinessDate(value.slice(0, 10)) +
    (kind === "datetime-local" ? " · " + prettyTime(value.slice(11)) : "")
  );
}
type DateProps = Omit<
  ComponentPropsWithRef<"input">,
  "type" | "value" | "defaultValue" | "min" | "max" | "onChange"
> & {
  type: CalendarKind;
  value?: string;
  min?: string;
  max?: string;
  onValueChange?: (value: string) => void;
};
type PickerProps = {
  type: CalendarKind;
  value: string;
  min?: string;
  max?: string;
  choose: (v: string) => void;
  close: () => void;
};

function TimeMenu({ type, value, min, max, choose, close }: PickerProps) {
  const [draft, setDraft] = useState(value && !calendarError("time", value) ? value : "09:00");
  const [hour, minute] = draft.split(":");
  function wheel(label: string, current: string, n: number, set: (v: string) => void) {
    function key(e: KeyboardEvent<HTMLButtonElement>) {
      const i = Number(current);
      const delta =
        e.key === "ArrowUp"
          ? -1
          : e.key === "ArrowDown"
            ? 1
            : e.key === "Home"
              ? -i
              : e.key === "End"
                ? n - 1 - i
                : null;
      if (delta === null) return;
      e.preventDefault();
      const next = Math.min(n - 1, Math.max(0, i + delta));
      set(two(next));
      e.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
    }
    return (
      <div>
        <strong>{label}</strong>
        <div role="group" aria-label={label} className={s.wheel}>
          {Array.from({ length: n }, (_, i) => two(i)).map((option) => (
            <button
              type="button"
              key={option}
              aria-label={label + " " + option}
              aria-pressed={option === current}
              tabIndex={option === current ? 0 : -1}
              onKeyDown={key}
              onClick={() => set(option)}
            >
              {option}
            </button>
          ))}
        </div>
      </div>
    );
  }
  useEffect(() => {
    menu.current?.querySelectorAll<HTMLElement>("[aria-pressed=true]").forEach((el) => {
      if (el.parentElement)
        el.parentElement.scrollTop =
          el.offsetTop - (el.parentElement.clientHeight - el.offsetHeight) / 2;
    });
  }, [draft]);
  const menu = useRef<HTMLDivElement>(null);
  return (
    <>
      <header>
        <Clock3 size={16} aria-hidden />
        <strong aria-live="polite">{prettyTime(draft)}</strong>
        <button type="button" aria-label="Close time picker" onClick={close}>
          <X size={15} />
        </button>
      </header>
      <div className={s.wheels} ref={menu}>
        {wheel("Hour", hour, 24, (v) => setDraft(v + ":" + minute))}
        {wheel("Minute", minute, 60, (v) => setDraft(hour + ":" + v))}
      </div>
      <footer>
        <button type="button" onClick={() => choose("")} disabled={!value}>
          Clear
        </button>
        <button type="button" onClick={() => setDraft(now())}>
          Now
        </button>
        <button
          type="button"
          className={s.apply}
          onClick={() => choose(draft)}
          disabled={!!calendarError(type, draft, min, max)}
        >
          Set time
        </button>
      </footer>
    </>
  );
}

function Calendar({ type, value, min, max, choose, close }: PickerProps) {
  const today = businessDateISO();
  const initial = calendarError(type, value)
    ? ""
    : type === "month"
      ? value && value + "-01"
      : value.slice(0, 10);
  const lower = type === "month" ? min && min + "-01" : min?.slice(0, 10);
  const upper = type === "month" ? max && max + "-31" : max?.slice(0, 10);
  const clamp = (day: string) =>
    lower && day < lower
      ? lower
      : upper && day > upper
        ? type === "month"
          ? upper.slice(0, 7) + "-01"
          : upper
        : day;
  const [cursor, setCursor] = useState(() => clamp(initial || today));
  const [monthMode, setMonthMode] = useState(type === "month");
  const [time, setTime] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const focusGrid = useRef(false);
  useLayoutEffect(() => {
    if (!focusGrid.current) return;
    focusGrid.current = false;
    grid.current
      ?.querySelector<HTMLButtonElement>('button[tabindex="0"]')
      ?.focus({ preventScroll: true });
  });
  const month = cursor.slice(0, 7);
  const prev = monthOffset(cursor, monthMode ? -12 : -1);
  const next = monthOffset(cursor, monthMode ? 12 : 1);
  const length = monthMode ? 4 : 7;
  const allowed = (day: string, len = 10) =>
    (!lower || day.slice(0, len) >= lower.slice(0, len)) &&
    (!upper || day.slice(0, len) <= upper.slice(0, len));
  function move(day: string, toMonths = monthMode) {
    if (calendarError("date", day)) return;
    focusGrid.current = true;
    setCursor(clamp(day));
    setMonthMode(toMonths);
  }
  function keys(e: KeyboardEvent) {
    const target = calendarKey(cursor, e.key, e.shiftKey, monthMode);
    if (!target) return;
    e.preventDefault();
    move(target);
  }
  function pick(day: string) {
    if (type === "month") return choose(day.slice(0, 7));
    if (monthMode) return move(day, false);
    if (type === "datetime-local") {
      setCursor(day);
      setTime(true);
      return;
    }
    choose(day);
  }
  if (time)
    return (
      <TimeMenu
        type="time"
        value={value.slice(11)}
        min={min?.startsWith(cursor) ? min.slice(11) : undefined}
        max={max?.startsWith(cursor) ? max.slice(11) : undefined}
        close={close}
        choose={(v) => choose(v ? cursor + "T" + v : "")}
      />
    );
  return (
    <>
      <header>
        <button
          type="button"
          aria-label={monthMode ? "Previous year" : "Previous month"}
          disabled={!allowed(prev, length)}
          onClick={() => setCursor(clamp(prev))}
        >
          <ChevronLeft size={17} />
        </button>
        {monthMode ? (
          <strong aria-live="polite">{cursor.slice(0, 4)}</strong>
        ) : (
          <button type="button" className={s.title} onClick={() => move(cursor, true)}>
            <span aria-live="polite">{monthName.format(new Date(cursor))}</span>
            <ChevronDown size={14} />
          </button>
        )}
        <button
          type="button"
          aria-label={monthMode ? "Next year" : "Next month"}
          disabled={!allowed(next, length)}
          onClick={() => setCursor(clamp(next))}
        >
          <ChevronRight size={17} />
        </button>
      </header>
      <div
        ref={grid}
        className={monthMode ? s.months : s.days}
        onKeyDown={keys}
        role="group"
        aria-label={monthMode ? "Months" : "Days"}
      >
        {monthMode ? (
          months.map((m, i) => {
            const key = cursor.slice(0, 4) + "-" + two(i + 1);
            return (
              <button
                type="button"
                key={key}
                tabIndex={month === key ? 0 : -1}
                disabled={!allowed(key, 7)}
                aria-label={monthName.format(new Date(key + "-01"))}
                aria-pressed={initial.slice(0, 7) === key}
                onClick={() => pick(key + "-01")}
              >
                {m}
              </button>
            );
          })
        ) : (
          <>
            {week.map((d) => (
              <span key={d} aria-hidden>
                {d}
              </span>
            ))}
            {calendarDays(cursor).map((day) => (
              <button
                type="button"
                key={day}
                tabIndex={cursor === day ? 0 : -1}
                disabled={!allowed(day)}
                aria-label={fullDay.format(new Date(day))}
                aria-pressed={initial === day}
                data-neighbour={!day.startsWith(month)}
                aria-current={day === today ? "date" : undefined}
                onClick={() => pick(day)}
              >
                {Number(day.slice(-2))}
              </button>
            ))}
          </>
        )}
      </div>
      <footer>
        <button
          type="button"
          disabled={!allowed(today, type === "month" ? 7 : 10)}
          onClick={() => (monthMode && type !== "month" ? move(today, false) : pick(today))}
        >
          {type === "month" ? "This month" : "Today"}
        </button>
        {monthMode ? (
          type !== "month" && (
            <button type="button" onClick={() => move(cursor, false)}>
              Back to dates
            </button>
          )
        ) : (
          <button
            type="button"
            disabled={!allowed(dateOffset(today, 7))}
            onClick={() => pick(dateOffset(today, 7))}
          >
            In a week
          </button>
        )}
        <button type="button" disabled={!value} onClick={() => choose("")}>
          Clear
        </button>
      </footer>
    </>
  );
}

export function StudioDate({
  type,
  ref,
  value: external,
  onValueChange,
  min,
  max,
  className,
  required,
  disabled,
  ...props
}: DateProps) {
  const input = useRef<HTMLInputElement>(null);
  const [local, setLocal] = useState("");
  const value = external ?? local;
  const [touched, setTouched] = useState(false);
  const [open, setOpen] = useState(false);
  const id = useId();
  const error = calendarError(type, value, min, max);
  const message =
    error ||
    (required && !value
      ? "Choose a " + (type === "month" ? "month" : type === "time" ? "time" : "date") + "."
      : "");
  const showError = touched && !!message && !disabled && !open && !props["aria-invalid"];
  const display = value && !error ? pretty(type, value) : "";
  const pickerTitle =
    type === "month" ? "Choose month" : type === "time" ? "Choose time" : "Choose date";
  useImperativeHandle(ref, () => input.current!);
  useEffect(() => {
    input.current?.setCustomValidity(error);
  }, [error]);
  useEffect(() => {
    const form = input.current?.form;
    const reset = () => {
      setLocal("");
      setTouched(false);
      setOpen(false);
    };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);
  function change(next: string) {
    if (external === undefined) setLocal(next);
    onValueChange?.(next);
  }
  function close() {
    setOpen(false);
    input.current?.focus({ preventScroll: true });
  }
  function choose(v: string) {
    change(v);
    setTouched(false);
    close();
  }
  const Icon = type === "time" ? Clock3 : CalendarDays;
  const Picker = type === "time" ? TimeMenu : Calendar;
  return (
    <span className={s.wrapper} data-studio-date="">
      <Popover.Root open={open && !disabled} onOpenChange={setOpen}>
        <Popover.Anchor asChild>
          <span className={s.anchor}>
            <input
              {...props}
              ref={input}
              className={[className, s.input].filter(Boolean).join(" ")}
              type="text"
              inputMode="none"
              autoComplete="off"
              spellCheck="false"
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-controls={open ? id : undefined}
              aria-invalid={showError || props["aria-invalid"]}
              aria-describedby={showError ? id + "-error" : props["aria-describedby"]}
              required={required}
              disabled={disabled}
              value={value}
              data-date-kind={type}
              data-formatted={!!display}
              placeholder={formatHint[type]}
              onClick={() => setOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === " ") {
                  e.preventDefault();
                  setOpen(true);
                }
              }}
              onChange={(e) => {
                setTouched(false);
                change(e.currentTarget.value);
              }}
              onInvalid={(e) => {
                e.preventDefault();
                setTouched(true);
                input.current?.focus();
              }}
              onBlur={() => setTouched(true)}
            />
            {display && (
              <span className={s.display} aria-hidden>
                {display}
              </span>
            )}
            <Icon className={s.icon} size={15} aria-hidden />
          </span>
        </Popover.Anchor>
        <Popover.Portal container={input.current?.closest("dialog") || undefined}>
          <Popover.Content
            id={id}
            aria-label={pickerTitle}
            data-calendar-menu=""
            sideOffset={6}
            collisionPadding={12}
            align="start"
            className={s.menu}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              const pane = e.target as HTMLElement;
              pane
                .querySelector<HTMLButtonElement>('button[tabindex="0"]')
                ?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={(e) => e.preventDefault()}
            onInteractOutside={(e) => {
              if (e.target === input.current) e.preventDefault();
            }}
            onEscapeKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              close();
            }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <Picker type={type} min={min} max={max} value={value} choose={choose} close={close} />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {showError && (
        <small id={id + "-error"} role="alert">
          {message}
        </small>
      )}
    </span>
  );
}

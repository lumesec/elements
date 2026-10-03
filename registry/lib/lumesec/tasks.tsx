"use client";

/**
 * LumeSec Elements: shared building blocks of the Tasks & Notes collection.
 *
 * - Types and label colours shared by every component (priorities, tags, people).
 * - Calendar-day date maths in local time. Days are counted on the calendar, never as 24-hour blocks, so
 *   daylight-saving changes keep wall-clock times.
 * - Formatting of due dates, ages, days, clocks and durations (English built in, other locales via `Intl`).
 * - Recurrence rules (an RRULE subset): expansion, sentences and RFC 5545 text.
 * - Natural-language quick add: English phrases such as "Pay rent every month on the 1st #home p2".
 * - Text line geometry for strikes, highlights and character offsets in the DOM.
 * - Effect primitives: dot lattices with an uneven reveal front, Bayer dither, strike and check drawing,
 *   pointer velocity, edge auto-scroll and a height spring.
 * - Hooks: a ticking `now`, a spring FLIP for reordered lists, and the drawn check glyph.
 *
 * Pure helpers are SSR-safe. Hooks and DOM helpers touch the DOM only in effects and event handlers.
 */
import * as React from "react";

import { type ColorToken } from "@/lib/lumesec/color";
import { clamp, hash, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep } from "@/lib/lumesec/motion";
import { cn } from "@/lib/utils";

/* Types and colours ---------------------------------------------------------------------------------- */

/**
 * A date as a `Date`, an ISO string or epoch milliseconds. Read it with `parseDate`: a date-only string
 * (`"2026-10-09"`) is that local calendar day, not UTC midnight.
 */
export type DateInput = Date | string | number;

/** Task priority: 0 none, 1 low, 2 medium, 3 high, 4 urgent. */
export type Priority = 0 | 1 | 2 | 3 | 4;

/** The five priorities, from none to urgent. */
export const PRIORITIES: readonly Priority[] = [0, 1, 2, 3, 4];

/** English names of the priorities, indexed by `Priority`: "None", "Low", "Medium", "High", "Urgent". */
export const PRIORITY_LABELS: readonly [string, string, string, string, string] = ["None", "Low", "Medium", "High", "Urgent"];

/** A priority from any value: numbers are rounded and clamped to 0-4, anything else is 0. */
export function toPriority(value: unknown): Priority {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(clamp(value, 0, 4)) : 0;
  return PRIORITIES[n] ?? 0;
}

/** The seven label colours. Each is a theme token, so light and dark come from the theme. */
export type LabelColor = "accent" | "soft" | "success" | "warning" | "info" | "destructive" | "muted";

/** The label colours in picker order. */
export const LABEL_COLORS: readonly LabelColor[] = ["accent", "soft", "success", "warning", "info", "destructive", "muted"];

/** Accessible colour names for pickers and labels. */
export const LABEL_COLOR_NAME: Record<LabelColor, string> = {
  accent: "Violet",
  soft: "Lavender",
  success: "Green",
  warning: "Amber",
  info: "Blue",
  destructive: "Red",
  muted: "Grey",
};

/** Tailwind classes of one label colour. */
export interface LabelColorClasses {
  /** Solid fill, for dots and stripes. */
  dot: string;
  /** Text colour. */
  text: string;
  /** A light background tint. */
  tint: string;
  /** Tinted background, text colour and an inset 1px ring, for chips. */
  chip: string;
}

/**
 * Full literal class strings per label colour, so Tailwind finds them. Lavender text mixes the token with
 * the foreground, because the bare token is too light to read on a light card.
 */
export const LABEL_COLOR_CLASS: Record<LabelColor, LabelColorClasses> = {
  accent: {
    dot: "bg-lumesec",
    text: "text-lumesec",
    tint: "bg-lumesec/12",
    chip: "bg-lumesec/12 text-lumesec ring-1 ring-inset ring-lumesec/30",
  },
  soft: {
    dot: "bg-lumesec-soft",
    text: "text-[color-mix(in_srgb,var(--lumesec-soft)_62%,var(--foreground))]",
    tint: "bg-lumesec-soft/16",
    chip: "bg-lumesec-soft/16 text-[color-mix(in_srgb,var(--lumesec-soft)_62%,var(--foreground))] ring-1 ring-inset ring-lumesec-soft/40",
  },
  success: {
    dot: "bg-lumesec-success",
    text: "text-lumesec-success",
    tint: "bg-lumesec-success/12",
    chip: "bg-lumesec-success/12 text-lumesec-success ring-1 ring-inset ring-lumesec-success/30",
  },
  warning: {
    dot: "bg-lumesec-warning",
    text: "text-lumesec-warning",
    tint: "bg-lumesec-warning/12",
    chip: "bg-lumesec-warning/12 text-lumesec-warning ring-1 ring-inset ring-lumesec-warning/30",
  },
  info: {
    dot: "bg-lumesec-info",
    text: "text-lumesec-info",
    tint: "bg-lumesec-info/12",
    chip: "bg-lumesec-info/12 text-lumesec-info ring-1 ring-inset ring-lumesec-info/30",
  },
  destructive: {
    dot: "bg-destructive",
    text: "text-destructive",
    tint: "bg-destructive/12",
    chip: "bg-destructive/12 text-destructive ring-1 ring-inset ring-destructive/30",
  },
  muted: {
    dot: "bg-muted-foreground",
    text: "text-muted-foreground",
    tint: "bg-muted",
    chip: "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
  },
};

/** CSS variable and light-theme fallback per label colour, for `usePalette(ref, LABEL_COLOR_TOKEN)`. */
export const LABEL_COLOR_TOKEN: Record<LabelColor, ColorToken> = {
  accent: ["--lumesec", "#6219f3"],
  soft: ["--lumesec-soft", "#a685ff"],
  success: ["--lumesec-success", "#00a14b"],
  warning: ["--lumesec-warning", "#d97706"],
  info: ["--lumesec-info", "#1e40af"],
  destructive: ["--destructive", "#e5484d"],
  muted: ["--muted-foreground", "#71717b"],
};

/** `var(--token)` per label colour, for inline styles such as `color-mix(in srgb, ${LABEL_COLOR_VAR.info} 16%, var(--card))`. */
export const LABEL_COLOR_VAR: Record<LabelColor, string> = {
  accent: "var(--lumesec)",
  soft: "var(--lumesec-soft)",
  success: "var(--lumesec-success)",
  warning: "var(--lumesec-warning)",
  info: "var(--lumesec-info)",
  destructive: "var(--destructive)",
  muted: "var(--muted-foreground)",
};

/** The one priority-to-colour mapping of the collection: none and low muted, medium accent, high warning, urgent red. */
export const PRIORITY_COLOR: Record<Priority, LabelColor> = { 0: "muted", 1: "muted", 2: "accent", 3: "warning", 4: "destructive" };

/** A tag with an optional colour. */
export interface TaskTag {
  id: string;
  name: string;
  color?: LabelColor;
}

/** A person for @mentions and assignees. */
export interface Person {
  id: string;
  name: string;
}

/* Calendar days -------------------------------------------------------------------------------------- */

const DAY_MS = 86_400_000;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * A new `Date` for a date input, or null when it is missing or does not parse. A `YYYY-MM-DD` string is
 * local midnight of that day (the `Date` constructor would read it as UTC midnight); other strings and
 * numbers go through the `Date` constructor.
 */
export function parseDate(input: DateInput | null | undefined): Date | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "string") {
    const key = input.trim();
    if (ISO_DAY.test(key)) return parseIsoDay(key);
  }
  const date = input instanceof Date ? new Date(input.getTime()) : new Date(input);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** A fresh Date for a required input; invalid input gives an invalid Date, which every helper passes through. */
function dateOf(input: DateInput): Date {
  return parseDate(input) ?? new Date(Number.NaN);
}

/** Local midnight of the date (01:00 on the rare days where midnight does not exist). */
export function startOfDay(date: DateInput): Date {
  const d = dateOf(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Adds whole calendar days with `setDate`, so a daylight-saving change keeps the wall-clock time. */
export function addDays(date: DateInput, days: number): Date {
  const d = dateOf(date);
  d.setDate(d.getDate() + Math.trunc(days));
  return d;
}

/**
 * The date's local calendar day as a day number (days since 1970-01-01). Consecutive days differ by exactly
 * one, whatever the daylight-saving rules, so it suits keys, streaks and loops. NaN for an invalid date.
 */
export function dayIndex(date: DateInput): number {
  const d = date instanceof Date ? date : dateOf(date);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS;
}

/** Whole calendar days from `earlier` to `later` (negative when `later` is before), ignoring the time of day. */
export function diffCalendarDays(later: DateInput, earlier: DateInput): number {
  return dayIndex(later) - dayIndex(earlier);
}

/** Whether two dates fall on the same local calendar day. */
export function isSameDay(a: DateInput, b: DateInput): boolean {
  return dayIndex(a) === dayIndex(b);
}

/** Local midnight of the first day of the date's week. `weekStartsOn` 1 (default) is Monday, 0 Sunday. */
export function startOfWeek(date: DateInput, weekStartsOn: 0 | 1 = 1): Date {
  const d = startOfDay(date);
  d.setDate(d.getDate() - ((d.getDay() - weekStartsOn + 7) % 7));
  return d;
}

/** The seven days (local midnights) of the date's week, starting on `weekStartsOn`. */
export function weekDates(date: DateInput, weekStartsOn: 0 | 1 = 1): Date[] {
  const first = startOfWeek(date, weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

/**
 * The next given weekday (0 Sunday to 6 Saturday) at local midnight. `"this"` (default) is the first such day
 * after `from`, 1 to 7 days ahead (on a Friday, "fri" is a week later). `"next"` is that weekday in the
 * following week, counted from `weekStartsOn` (on Monday 5 October with weeks from Monday, next Friday is 16 October).
 */
export function nextWeekday(from: DateInput, weekday: number, mode: "this" | "next" = "this", weekStartsOn: 0 | 1 = 1): Date {
  const target = ((Math.trunc(weekday) % 7) + 7) % 7;
  if (mode === "next") {
    const day = startOfWeek(from, weekStartsOn);
    day.setDate(day.getDate() + 7 + ((target - weekStartsOn + 7) % 7));
    return day;
  }
  const day = startOfDay(from);
  day.setDate(day.getDate() + ((target - day.getDay() + 7) % 7 || 7));
  return day;
}

/** Days in a month. `month` is 0-based like `Date`; values outside 0-11 roll into the neighbouring years. */
export function daysInMonth(year: number, month: number): number {
  const y = year + Math.floor(month / 12);
  const m = ((month % 12) + 12) % 12;
  if (m !== 1) return MONTH_LENGTHS[m];
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** The local `YYYY-MM-DD` key of the date, for maps and `dateTime` attributes. Empty for an invalid date. */
export function isoDay(date: DateInput): string {
  const d = date instanceof Date ? date : dateOf(date);
  if (!Number.isFinite(d.getTime())) return "";
  return `${String(d.getFullYear()).padStart(4, "0")}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Local midnight of a `YYYY-MM-DD` key, or null when the key is malformed or not a real day (2026-02-30). */
export function parseIsoDay(key: string): Date | null {
  const match = ISO_DAY.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > daysInMonth(year, month)) return null;
  const date = new Date(year, month, day);
  if (year < 100) date.setFullYear(year);
  return date;
}

/** Minutes since local midnight: hours * 60 + minutes. */
export function minutesOfDay(date: DateInput): number {
  const d = date instanceof Date ? date : dateOf(date);
  return d.getHours() * 60 + d.getMinutes();
}

/**
 * The date's calendar day at a local time given in minutes after midnight (fractions become seconds).
 * Uses `setHours`, so the wall-clock time holds across daylight-saving changes.
 */
export function atMinutes(date: DateInput, minutes: number): Date {
  const d = startOfDay(date);
  const whole = Math.floor(minutes);
  const hours = Math.floor(whole / 60);
  d.setHours(hours, whole - hours * 60, Math.round((minutes - whole) * 60), 0);
  return d;
}

/* Names and formatting -------------------------------------------------------------------------------- */

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** English is built in (and the default); any other locale goes through `Intl`. */
const isEnglish = (locale: string | undefined) => !locale || /^en(?:[-_]|$)/i.test(locale);

const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options);
    if (dateFormats.size > 64) dateFormats.clear();
    dateFormats.set(key, format);
  }
  return format;
}

const relativeFormats = new Map<string, Intl.RelativeTimeFormat>();
function relativeFormat(locale: string, numeric: "auto" | "always", style: "long" | "short"): Intl.RelativeTimeFormat {
  const key = `${locale}|${numeric}|${style}`;
  let format = relativeFormats.get(key);
  if (!format) {
    format = new Intl.RelativeTimeFormat(locale, { numeric, style });
    relativeFormats.set(key, format);
  }
  return format;
}

const capitalize = (text: string, locale: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/** Name of a weekday (0 Sunday): `"long"` Monday, `"short"` (default) Mon, `"narrow"` M. */
export function weekdayLabel(weekday: number, options: { locale?: string; style?: "long" | "short" | "narrow" } = {}): string {
  const { locale, style = "short" } = options;
  const index = ((Math.trunc(weekday) % 7) + 7) % 7;
  if (isEnglish(locale)) return style === "long" ? WEEKDAY_NAMES[index] : style === "short" ? WEEKDAY_SHORT[index] : WEEKDAY_NAMES[index][0];
  // 1 January 2023 was a Sunday
  return dateFormat(locale ?? "en", { weekday: style }).format(new Date(2023, 0, 1 + index));
}

/** Name of a month (0 January): `"long"` (default) October, `"short"` Oct, `"narrow"` O. */
export function monthLabel(month: number, options: { locale?: string; style?: "long" | "short" | "narrow" } = {}): string {
  const { locale, style = "long" } = options;
  const index = ((Math.trunc(month) % 12) + 12) % 12;
  if (isEnglish(locale)) return style === "long" ? MONTH_NAMES[index] : style === "short" ? MONTH_SHORT[index] : MONTH_NAMES[index][0];
  return dateFormat(locale ?? "en", { month: style }).format(new Date(2023, index, 1));
}

/** English ordinal of a day or position: "1st", "2nd", "3rd", "11th", "22nd"; -1 gives "last". */
export function formatOrdinal(n: number): string {
  if (n === -1) return "last";
  const value = Math.trunc(n);
  const tens = Math.abs(value) % 100;
  const units = Math.abs(value) % 10;
  const suffix = tens >= 11 && tens <= 13 ? "th" : units === 1 ? "st" : units === 2 ? "nd" : units === 3 ? "rd" : "th";
  return `${value}${suffix}`;
}

/**
 * A day with its month name, for aria-labels and tooltips: "Wednesday 7 October", with `year` "Wednesday
 * 7 October 2026", with `weekday: "short"` "Wed 7 October", with `weekday: false` "7 October".
 */
export function formatDayLabel(
  date: DateInput,
  options: { locale?: string; weekday?: "long" | "short" | false; year?: boolean } = {},
): string {
  const { locale, weekday = "long", year = false } = options;
  const d = date instanceof Date ? date : dateOf(date);
  if (!Number.isFinite(d.getTime())) return "";
  if (!isEnglish(locale)) {
    return dateFormat(locale ?? "en", {
      weekday: weekday || undefined,
      day: "numeric",
      month: "long",
      year: year ? "numeric" : undefined,
    }).format(d);
  }
  const day = `${d.getDate()} ${MONTH_NAMES[d.getMonth()]}${year ? ` ${d.getFullYear()}` : ""}`;
  if (!weekday) return day;
  return `${weekday === "long" ? WEEKDAY_NAMES[d.getDay()] : WEEKDAY_SHORT[d.getDay()]} ${day}`;
}

/** A compact date: "9 Oct", with `weekday` "Fri 9 Oct", with `year` "9 Oct 2026". */
export function formatShortDate(date: DateInput, options: { locale?: string; weekday?: boolean; year?: boolean } = {}): string {
  const { locale, weekday = false, year = false } = options;
  const d = date instanceof Date ? date : dateOf(date);
  if (!Number.isFinite(d.getTime())) return "";
  if (!isEnglish(locale)) {
    return dateFormat(locale ?? "en", {
      weekday: weekday ? "short" : undefined,
      day: "numeric",
      month: "short",
      year: year ? "numeric" : undefined,
    }).format(d);
  }
  return `${weekday ? `${WEEKDAY_SHORT[d.getDay()]} ` : ""}${d.getDate()} ${MONTH_SHORT[d.getMonth()]}${year ? ` ${d.getFullYear()}` : ""}`;
}

/**
 * Time of day. 24-hour "09:00" / "16:00" by default (the collection's labels); `hourCycle: "h12"` gives
 * "4:00 PM". Other locales keep their own separators and day-period words.
 */
export function formatClock(date: DateInput, options: { locale?: string; hourCycle?: "h12" | "h23" } = {}): string {
  const { locale, hourCycle = "h23" } = options;
  const d = date instanceof Date ? date : dateOf(date);
  if (!Number.isFinite(d.getTime())) return "";
  if (isEnglish(locale)) {
    const hours = d.getHours();
    if (hourCycle === "h23") return `${pad2(hours)}:${pad2(d.getMinutes())}`;
    return `${hours % 12 || 12}:${pad2(d.getMinutes())} ${hours < 12 ? "AM" : "PM"}`;
  }
  return dateFormat(locale ?? "en", {
    hour: hourCycle === "h23" ? "2-digit" : "numeric",
    minute: "2-digit",
    hourCycle,
  }).format(d);
}

/** A duration in whole minutes: "45 min", "2 h", "1 h 30 min". Negative values read as 0. */
export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(Number.isFinite(minutes) ? minutes : 0));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** How urgent a due date reads: past, today, within 3 days, later, or no date. */
export type DueTone = "overdue" | "today" | "soon" | "later" | "none";

/** The due-chip colours per tone (text and background, plus a dashed border for "none"). */
export const DUE_TONE_CLASS: Record<DueTone, string> = {
  overdue: "text-destructive bg-destructive/10",
  today: "text-lumesec bg-lumesec/10",
  soon: "text-lumesec-warning bg-lumesec-warning/12",
  later: "text-muted-foreground bg-muted",
  none: "text-muted-foreground border border-dashed border-border",
};

/** A formatted due date. */
export interface DueLabel {
  /** Relative label: "Today 16:00", "Tomorrow", "Fri", "in 9 days", "2 days overdue", "3 Mar 2027". Empty without a date. */
  label: string;
  tone: DueTone;
  /** Absolute label with the month name: "Friday 9 October 2026" (with `withTime` ", 16:00"). Empty without a date. */
  absolute: string;
  /** Calendar days from `now` to the due day (negative when overdue); NaN without a date. */
  days: number;
}

/**
 * Formats a due date relative to `now`. Labels: -1 "Yesterday", earlier "N days overdue", 0 "Today", 1
 * "Tomorrow", 2-6 the short weekday, 7-30 "in N days", later the short date. With `withTime`, today, tomorrow,
 * yesterday and weekday labels carry the time ("Fri 16:00") and a time earlier today is overdue. Tones:
 * overdue before today, today, soon within 1-3 days, later beyond. Other locales use `Intl.RelativeTimeFormat`.
 */
export function formatDue(
  due: DateInput | null | undefined,
  now: DateInput,
  options: { locale?: string; withTime?: boolean; hourCycle?: "h12" | "h23" } = {},
): DueLabel {
  const { locale, withTime = false, hourCycle } = options;
  const date = parseDate(due);
  if (!date) return { label: "", tone: "none", absolute: "", days: Number.NaN };
  const reference = parseDate(now);
  const time = withTime ? formatClock(date, { locale, hourCycle }) : "";
  const absolute = `${formatDayLabel(date, { locale, year: true })}${withTime ? `, ${time}` : ""}`;
  if (!reference) return { label: formatShortDate(date, { locale }), tone: "later", absolute, days: Number.NaN };

  const days = diffCalendarDays(date, reference);
  const tone: DueTone =
    days < 0 || (days === 0 && withTime && date.getTime() < reference.getTime())
      ? "overdue"
      : days === 0
        ? "today"
        : days <= 3
          ? "soon"
          : "later";
  const withClock = (text: string) => (withTime ? `${text} ${time}` : text);
  const english = isEnglish(locale);
  const lang = locale ?? "en";
  let label: string;
  if (days >= -1 && days <= 1) {
    const word = english
      ? ["Yesterday", "Today", "Tomorrow"][days + 1]
      : capitalize(relativeFormat(lang, "auto", "long").format(days, "day"), lang);
    label = withClock(word);
  } else if (days < -1) {
    label = english ? `${-days} days overdue` : capitalize(relativeFormat(lang, "always", "long").format(days, "day"), lang);
  } else if (days <= 6) {
    label = withClock(weekdayLabel(date.getDay(), { locale }));
  } else if (days <= 30) {
    label = english ? `in ${days} days` : relativeFormat(lang, "always", "long").format(days, "day");
  } else {
    label = formatShortDate(date, { locale, year: date.getFullYear() !== reference.getFullYear() });
  }
  return { label, tone, absolute, days };
}

/**
 * How long ago something happened: "now" under a minute (and for future dates), "12 min ago", "3 h ago" the
 * same day, "Yesterday", the short weekday within 6 days, else "3 Oct" ("3 Oct 2025" in another year).
 */
export function formatAgo(date: DateInput, now: DateInput, options: { locale?: string } = {}): string {
  const { locale } = options;
  const then = parseDate(date);
  const reference = parseDate(now);
  if (!then || !reference) return "";
  const english = isEnglish(locale);
  const lang = locale ?? "en";
  const elapsed = reference.getTime() - then.getTime();
  if (elapsed < 60_000) return english ? "now" : relativeFormat(lang, "auto", "short").format(0, "second");
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) return english ? `${minutes} min ago` : relativeFormat(lang, "always", "short").format(-minutes, "minute");
  const days = diffCalendarDays(reference, then);
  if (days <= 0) {
    const hours = Math.floor(minutes / 60);
    return english ? `${hours} h ago` : relativeFormat(lang, "always", "short").format(-hours, "hour");
  }
  if (days === 1) return english ? "Yesterday" : capitalize(relativeFormat(lang, "auto", "long").format(-1, "day"), lang);
  if (days < 7) return weekdayLabel(then.getDay(), { locale });
  return formatShortDate(then, { locale, year: then.getFullYear() !== reference.getFullYear() });
}

/* Recurrence ------------------------------------------------------------------------------------------ */

/** How often a rule repeats. */
export type RecurrenceFrequency = "daily" | "weekly" | "monthly" | "yearly";

/** The four frequencies in picker order. */
export const RECURRENCE_FREQUENCIES: readonly RecurrenceFrequency[] = ["daily", "weekly", "monthly", "yearly"];

/** When a rule stops: never, after `count` occurrences, or on the `until` day (a `YYYY-MM-DD` key, inclusive). */
export type RecurrenceEnd = { kind: "never" } | { kind: "count"; count: number } | { kind: "until"; until: string };

/**
 * A repeat rule, an RRULE subset. The pattern is anchored on a start date passed alongside it: weekly
 * without `weekdays` repeats on the start's weekday, monthly without `monthDay`/`monthWeek` on the start's
 * day of the month, yearly on the start's month and day.
 */
export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  /** Every n days, weeks, months or years (1 or more). */
  interval: number;
  /** Weekly: the weekdays it repeats on (0 Sunday to 6 Saturday). */
  weekdays?: number[];
  /** Monthly: the day of the month (1-31). Months without that day are skipped, like RRULE. */
  monthDay?: number;
  /** Monthly: the nth weekday of the month (-1 is the last one), for "the 2nd Tuesday". */
  monthWeek?: { ordinal: 1 | 2 | 3 | 4 | -1; weekday: number };
  end?: RecurrenceEnd;
}

/** The ordinal weekday of a day in its month: the 2nd Tuesday, or -1 (last) when the day is in the month's last 7 days. */
export function monthWeekOf(date: DateInput): { ordinal: 1 | 2 | 3 | 4 | -1; weekday: number } {
  const d = date instanceof Date ? date : dateOf(date);
  const day = d.getDate();
  const ordinal = day + 7 > daysInMonth(d.getFullYear(), d.getMonth()) ? -1 : (Math.ceil(day / 7) as 1 | 2 | 3 | 4);
  return { ordinal, weekday: d.getDay() };
}

const WORKDAYS = [1, 2, 3, 4, 5];

function ruleInterval(rule: RecurrenceRule) {
  return Number.isFinite(rule.interval) ? Math.max(1, Math.floor(rule.interval)) : 1;
}

/** Valid, unique weekdays in week order from `weekStartsOn`. */
function ruleWeekdays(rule: RecurrenceRule, weekStartsOn: 0 | 1): number[] {
  const set = new Set((rule.weekdays ?? []).map((day) => Math.trunc(day)).filter((day) => day >= 0 && day <= 6));
  return [...set].sort((a, b) => ((a - weekStartsOn + 7) % 7) - ((b - weekStartsOn + 7) % 7));
}

const dayKey = (d: Date) => d.getFullYear() * 10_000 + (d.getMonth() + 1) * 100 + d.getDate();

/**
 * The next `count` occurrences of a rule from `start`, as Dates at `start`'s time of day. Iterates calendar
 * days from `start` (at most `maxDays`, capped at 3660), honouring interval, weekdays, monthDay (31 skips
 * short months), monthWeek and the end condition (`count` counts from `start`). Only days that match the
 * pattern count, `start` included when it matches. `after` returns only occurrences on later calendar days
 * (the count end still counts from `start`). Weekly intervals count weeks from `weekStartsOn` (default Monday, RRULE's WKST).
 */
export function nextOccurrences(
  rule: RecurrenceRule,
  start: DateInput,
  count: number,
  options: { after?: DateInput; maxDays?: number; weekStartsOn?: 0 | 1 } = {},
): Date[] {
  const origin = parseDate(start);
  const results: Date[] = [];
  if (!origin || !(count > 0)) return results;
  const { after, maxDays = 3660, weekStartsOn = 1 } = options;
  const limit = Math.min(3660, Math.max(0, Math.floor(maxDays)));
  const interval = ruleInterval(rule);
  const afterDay = after === undefined ? Number.NEGATIVE_INFINITY : dayIndex(after);
  const end = rule.end;
  const untilDate = end?.kind === "until" ? parseIsoDay(end.until) : null;
  const untilKey = untilDate ? dayKey(untilDate) : Number.POSITIVE_INFINITY;
  const maxCount = end?.kind === "count" ? Math.max(0, Math.floor(end.count)) : Number.POSITIVE_INFINITY;
  if (maxCount === 0) return results;

  const cursor = startOfDay(origin);
  const startYear = cursor.getFullYear();
  const startMonth = cursor.getMonth();
  const startDate = cursor.getDate();
  const startWeekday = cursor.getDay();
  const weekOffset = (startWeekday - weekStartsOn + 7) % 7;
  const weekdays = ruleWeekdays(rule, weekStartsOn);
  let weekdayMask = 0;
  for (const day of weekdays.length ? weekdays : [startWeekday]) weekdayMask |= 1 << day;
  const monthDay = rule.monthDay === undefined ? 0 : Math.trunc(rule.monthDay);
  const monthWeek = rule.monthWeek;
  let produced = 0;

  for (let i = 0; i < limit; i++) {
    if (i > 0) cursor.setDate(cursor.getDate() + 1);
    if (dayKey(cursor) > untilKey) break;
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const date = cursor.getDate();
    let match: boolean;
    switch (rule.frequency) {
      case "daily":
        match = i % interval === 0;
        break;
      case "weekly":
        match = (weekdayMask & (1 << cursor.getDay())) !== 0 && Math.floor((i + weekOffset) / 7) % interval === 0;
        break;
      case "monthly": {
        match = ((year - startYear) * 12 + month - startMonth) % interval === 0;
        if (!match) break;
        if (monthDay) match = date === monthDay;
        else if (monthWeek) {
          match =
            cursor.getDay() === monthWeek.weekday &&
            (monthWeek.ordinal === -1 ? date + 7 > daysInMonth(year, month) : Math.ceil(date / 7) === monthWeek.ordinal);
        } else match = date === startDate;
        break;
      }
      case "yearly":
        match = (year - startYear) % interval === 0 && month === startMonth && date === startDate;
        break;
      default:
        match = false;
    }
    if (!match) continue;
    produced++;
    if (dayIndex(cursor) > afterDay) {
      const occurrence = new Date(cursor.getTime());
      occurrence.setHours(origin.getHours(), origin.getMinutes(), origin.getSeconds(), origin.getMilliseconds());
      results.push(occurrence);
      if (results.length >= count) break;
    }
    if (produced >= maxCount) break;
  }
  return results;
}

/**
 * The rule as a sentence split into words, so a component can roll only the words that change:
 * `["Every", "2", "weeks", "on", "Mon,", "Thu"]`, `["Every", "weekday"]`, `["Every", "month", "on", "the", "2nd",
 * "Tuesday"]`, `["Every", "day", "for", "5", "times"]`. With `start`, a rule anchored on it names the day
 * ("Every month on the 14th", "Every year on 14 October"). The sentence is English; `locale` changes the
 * weekday and month names only.
 */
export function describeRule(rule: RecurrenceRule, options: { locale?: string; start?: DateInput; weekStartsOn?: 0 | 1 } = {}): string[] {
  const { locale, weekStartsOn = 1 } = options;
  const start = parseDate(options.start);
  const interval = ruleInterval(rule);
  const words = ["Every"];
  const unit = { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[rule.frequency] ?? "day";
  const weekdays = rule.frequency === "weekly" ? ruleWeekdays(rule, weekStartsOn) : [];
  const workdays = weekdays.length === 5 && WORKDAYS.every((day) => weekdays.includes(day));

  if (interval === 1 && workdays) words.push("weekday");
  else if (interval === 1 && weekdays.length === 7) words.push("day");
  else if (interval > 1) words.push(String(interval), `${unit}s`);
  else words.push(unit);

  if (rule.frequency === "weekly" && !(interval === 1 && (workdays || weekdays.length === 7))) {
    const days = weekdays.length ? weekdays : start ? [start.getDay()] : [];
    if (days.length) {
      words.push("on");
      days.forEach((day, i) => words.push(`${weekdayLabel(day, { locale })}${i < days.length - 1 ? "," : ""}`));
    }
  } else if (rule.frequency === "monthly") {
    if (rule.monthDay) words.push("on", "the", formatOrdinal(rule.monthDay));
    else if (rule.monthWeek) words.push("on", "the", formatOrdinal(rule.monthWeek.ordinal), weekdayLabel(rule.monthWeek.weekday, { locale, style: "long" }));
    else if (start) words.push("on", "the", formatOrdinal(start.getDate()));
  } else if (rule.frequency === "yearly" && start) {
    words.push("on", String(start.getDate()), monthLabel(start.getMonth(), { locale }));
  }

  const end = rule.end;
  if (end?.kind === "count") {
    const times = Math.max(0, Math.floor(end.count));
    words.push("for", String(times), times === 1 ? "time" : "times");
  } else if (end?.kind === "until") {
    const until = parseIsoDay(end.until);
    if (until) words.push("until", ...formatDayLabel(until, { locale, weekday: false, year: true }).split(" "));
  }
  return words;
}

const RRULE_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/**
 * The rule as an RFC 5545 content line: `RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;COUNT=5`. INTERVAL is
 * left out when it is 1; monthWeek becomes `BYDAY=TU;BYSETPOS=2`; UNTIL is a date (`UNTIL=20261231`).
 */
export function toRRule(rule: RecurrenceRule): string {
  const parts = [`FREQ=${rule.frequency.toUpperCase()}`];
  const interval = ruleInterval(rule);
  if (interval > 1) parts.push(`INTERVAL=${interval}`);
  if (rule.frequency === "weekly") {
    const weekdays = ruleWeekdays(rule, 1);
    if (weekdays.length) parts.push(`BYDAY=${weekdays.map((day) => RRULE_DAYS[day]).join(",")}`);
  } else if (rule.frequency === "monthly") {
    if (rule.monthDay) parts.push(`BYMONTHDAY=${Math.trunc(rule.monthDay)}`);
    else if (rule.monthWeek) parts.push(`BYDAY=${RRULE_DAYS[((rule.monthWeek.weekday % 7) + 7) % 7]}`, `BYSETPOS=${rule.monthWeek.ordinal}`);
  }
  const end = rule.end;
  if (end?.kind === "count") parts.push(`COUNT=${Math.max(1, Math.floor(end.count))}`);
  else if (end?.kind === "until" && ISO_DAY.test(end.until)) parts.push(`UNTIL=${end.until.replace(/-/g, "")}`);
  return `RRULE:${parts.join(";")}`;
}

/* Quick add ------------------------------------------------------------------------------------------- */

/** Kinds the quick-add parser recognises. */
export type TokenKind = "date" | "time" | "recurrence" | "tag" | "person" | "priority" | "estimate";

/** Every token kind, the parser's default. */
export const TOKEN_KINDS: readonly TokenKind[] = ["date", "time", "recurrence", "tag", "person", "priority", "estimate"];

/**
 * A recognised span of the source text. `value` by kind: date a `Date` (local midnight, or with the time
 * when a time was written next to it), time minutes after midnight, recurrence a `RecurrenceRule`, tag and
 * person the name without `#`/`@` as written, priority a `Priority`, estimate minutes.
 */
export interface ParsedToken {
  /** Offset of the first character in the source text. */
  start: number;
  /** Offset after the last character. */
  end: number;
  kind: TokenKind;
  /** The source text of the span, as typed. */
  text: string;
  /** Chip label: "Fri 16:00", "Every week", "#work", "@sam", "Urgent", "30 min". */
  label: string;
  value: Date | number | string | RecurrenceRule;
}

/** The parsed task. */
export interface QuickAddResult {
  /** The text without its tokens, whitespace collapsed. */
  title: string;
  /** Recognised tokens in text order. */
  tokens: ParsedToken[];
  /** Due date: the date token (at the time token's time), else the first occurrence of the recurrence, else today or tomorrow at a lone time. */
  due: Date | null;
  /** Whether `due` carries a time of day. */
  hasTime: boolean;
  /** 0 when no priority was written. */
  priority: Priority;
  /** Tag names without `#`, unique, in text order. */
  tags: string[];
  /** Mentioned names without `@`, unresolved, unique, in text order. */
  people: string[];
  recurrence: RecurrenceRule | null;
  estimateMinutes: number | null;
}

const BEFORE_WORD = "(?<![\\p{L}\\p{N}_])";
const AFTER_WORD = "(?![\\p{L}\\p{N}_])";
/** #tags, @names, priorities and estimates start the text or follow whitespace or an opening bracket. */
const BEFORE_SIGIL = "(?<![^\\s(\\[{])";
const DATE_PREFIX = "(?:(?:due|by|on)\\s+)?";
const WEEKDAY_WORD = "mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?";
const MONTH_WORD = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DAY_NUMBER = "3[01]|[12]\\d|0?[1-9]";

const RELATIVE_DAY_RE = new RegExp(`${BEFORE_WORD}${DATE_PREFIX}(today|tonight|tomorrow|tmrw?)${AFTER_WORD}`, "gu");
const WEEKDAY_RE = new RegExp(`${BEFORE_WORD}${DATE_PREFIX}(?:(this|next)\\s+)?(${WEEKDAY_WORD})${AFTER_WORD}`, "gu");
const PERIOD_RE = new RegExp(`${BEFORE_WORD}${DATE_PREFIX}(next\\s+week|next\\s+month|this\\s+weekend|next\\s+weekend)${AFTER_WORD}`, "gu");
const IN_RE = new RegExp(
  `${BEFORE_WORD}${DATE_PREFIX}in\\s+(\\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten)\\s+(days?|weeks?|months?)${AFTER_WORD}`,
  "gu",
);
const MONTH_DAY_RE = new RegExp(
  `${BEFORE_WORD}${DATE_PREFIX}(?<month>${MONTH_WORD})\\.?\\s+(?<day>${DAY_NUMBER})(?:st|nd|rd|th)?(?:,?\\s+(?<year>\\d{4}))?${AFTER_WORD}`,
  "gu",
);
const DAY_MONTH_RE = new RegExp(
  `${BEFORE_WORD}${DATE_PREFIX}(?:the\\s+)?(?<day>${DAY_NUMBER})(?:st|nd|rd|th)?(?:\\s+of)?\\s+(?<month>${MONTH_WORD})(?:\\.|${AFTER_WORD})(?:,?\\s+(?<year>\\d{4})${AFTER_WORD})?`,
  "gu",
);
const ISO_DATE_RE = new RegExp(`${BEFORE_WORD}${DATE_PREFIX}(\\d{4}-\\d{2}-\\d{2})${AFTER_WORD}`, "gu");
const TIME_12_RE = new RegExp(`${BEFORE_WORD}(?:at\\s+)?(1[0-2]|0?[1-9])(?::([0-5]\\d))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)(?![\\p{L}\\p{N}_])`, "gu");
const TIME_24_RE = new RegExp(`${BEFORE_WORD}(?:at\\s+)?([01]?\\d|2[0-3]):([0-5]\\d)${AFTER_WORD}`, "gu");
const TIME_AT_RE = new RegExp(`${BEFORE_WORD}at\\s+([01]?\\d|2[0-3])${AFTER_WORD}(?!\\s*(?::\\d|am|pm|a\\.m|p\\.m))`, "gu");
const TIME_WORD_RE = new RegExp(`${BEFORE_WORD}(?:at\\s+)?(noon|midday|midnight)${AFTER_WORD}`, "gu");
const RECUR_RE = new RegExp(`${BEFORE_WORD}(every|daily|weekly|monthly|yearly|annually)${AFTER_WORD}`, "gu");
const TAG_RE = new RegExp(`${BEFORE_SIGIL}#((?=[\\p{N}_-]*\\p{L})[\\p{L}\\p{N}_-]+)`, "gu");
const PERSON_RE = new RegExp(`${BEFORE_SIGIL}@([\\p{L}\\p{N}_](?:[\\p{L}\\p{N}_.-]*[\\p{L}\\p{N}_])?)`, "gu");
const PRIORITY_RE = new RegExp(`(?:${BEFORE_WORD}p|${BEFORE_SIGIL}!)([1-4])${AFTER_WORD}`, "gu");
const MINUTE_UNIT = "(?:m|mins?|minutes?)";
const HOURS_ESTIMATE = `(?<hours>\\d{1,2}(?:\\.\\d+)?)\\s?(?:h|hrs?|hours?)(?:\\s?(?<rest>\\d{1,2})\\s?${MINUTE_UNIT}?)?`;
const ESTIMATE_RE = new RegExp(`${BEFORE_SIGIL}~\\s?(?:${HOURS_ESTIMATE}|(?<minutes>\\d{1,4})\\s?${MINUTE_UNIT})${AFTER_WORD}`, "gu");

// sticky pieces of the recurrence grammar
const SPACE_Y = /\s+/y;
const OTHER_Y = /other\s+/y;
const NUMBER_Y = /(\d{1,2})\s+/y;
const UNIT_Y = new RegExp(`(days?|weeks?|months?|years?|weekdays?|workdays?|weekends?)${AFTER_WORD}`, "uy");
const WEEKDAY_Y = new RegExp(`(${WEEKDAY_WORD})${AFTER_WORD}`, "uy");
const LIST_SEPARATOR_Y = /\s*(?:,\s*(?:and\s+)?|&\s*|and\s+)/y;
const ON_Y = /\s+on\s+(?:the\s+)?/y;
const MONTH_WEEK_Y = new RegExp(`(1st|2nd|3rd|4th|first|second|third|fourth|last)\\s+(${WEEKDAY_WORD})${AFTER_WORD}`, "uy");
const MONTH_DAY_Y = new RegExp(`(${DAY_NUMBER})(?:st|nd|rd|th)?${AFTER_WORD}`, "uy");
const TIMES_Y = new RegExp(`\\s+(?:for\\s+)?(\\d{1,3})\\s+times${AFTER_WORD}`, "uy");

const WEEKDAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const MONTH_INDEX: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const NUMBER_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const ORDINAL_WORDS: Record<string, 1 | 2 | 3 | 4 | -1> = { "1st": 1, first: 1, "2nd": 2, second: 2, "3rd": 3, third: 3, "4th": 4, fourth: 4, last: -1 };

const weekdayOf = (word: string) => WEEKDAY_INDEX[word.slice(0, 3)] ?? 0;
const monthOf = (word: string) => MONTH_INDEX[word.slice(0, 3)] ?? 0;

interface Candidate {
  start: number;
  end: number;
  kind: TokenKind;
  value: Date | number | string | RecurrenceRule;
  /** Dates: `"own"` when a time was written with it (merged), `"default"` for tonight's 19:00, which a separate time overrides. */
  time?: "own" | "default";
}

/** Runs a sticky regex at `position`; returns the match or null (and leaves `position` to the caller). */
function stickyAt(regex: RegExp, text: string, position: number): RegExpExecArray | null {
  regex.lastIndex = position;
  return regex.exec(text);
}

/** A weekday list ("mon", "mon, thu", "tue and fri") at `position`. */
function weekdayListAt(text: string, position: number): { days: number[]; end: number } | null {
  const first = stickyAt(WEEKDAY_Y, text, position);
  if (!first) return null;
  const days = [weekdayOf(first[1])];
  let end = WEEKDAY_Y.lastIndex;
  for (;;) {
    const separator = stickyAt(LIST_SEPARATOR_Y, text, end);
    if (!separator) break;
    const next = stickyAt(WEEKDAY_Y, text, LIST_SEPARATOR_Y.lastIndex);
    if (!next) break;
    days.push(weekdayOf(next[1]));
    end = WEEKDAY_Y.lastIndex;
  }
  return { days: [...new Set(days)], end };
}

/** The recurrence phrase starting with `word` ("every", "daily", ...) whose word ends at `position`. */
function recurrenceAt(text: string, word: string, position: number): { rule: RecurrenceRule; end: number } | null {
  let rule: RecurrenceRule;
  let end = position;
  let unit = "";
  if (word !== "every") {
    rule = { frequency: word === "daily" ? "daily" : word === "weekly" ? "weekly" : word === "monthly" ? "monthly" : "yearly", interval: 1 };
    unit = rule.frequency;
  } else {
    if (!stickyAt(SPACE_Y, text, end)) return null;
    end = SPACE_Y.lastIndex;
    let interval = 1;
    if (stickyAt(OTHER_Y, text, end)) {
      interval = 2;
      end = OTHER_Y.lastIndex;
    } else {
      const number = stickyAt(NUMBER_Y, text, end);
      if (number) {
        interval = Math.max(1, Number(number[1]));
        end = NUMBER_Y.lastIndex;
      }
    }
    const unitMatch = stickyAt(UNIT_Y, text, end);
    if (unitMatch) {
      end = UNIT_Y.lastIndex;
      const name = unitMatch[1];
      if (name.startsWith("weekday") || name.startsWith("workday")) rule = { frequency: "weekly", interval, weekdays: [...WORKDAYS] };
      else if (name.startsWith("weekend")) rule = { frequency: "weekly", interval, weekdays: [6, 0] };
      else if (name.startsWith("day")) rule = { frequency: "daily", interval };
      else if (name.startsWith("week")) rule = { frequency: "weekly", interval };
      else if (name.startsWith("month")) rule = { frequency: "monthly", interval };
      else rule = { frequency: "yearly", interval };
      unit = rule.weekdays ? "" : rule.frequency;
    } else {
      const list = weekdayListAt(text, end);
      if (!list) return null;
      rule = { frequency: "weekly", interval, weekdays: list.days };
      end = list.end;
    }
  }

  // "every week on mon, thu" / "every month on the 1st" / "every month on the last friday"
  if ((unit === "weekly" || unit === "monthly") && stickyAt(ON_Y, text, end)) {
    const after = ON_Y.lastIndex;
    if (unit === "weekly") {
      const list = weekdayListAt(text, after);
      if (list) {
        rule.weekdays = list.days;
        end = list.end;
      }
    } else {
      const week = stickyAt(MONTH_WEEK_Y, text, after);
      if (week) {
        rule.monthWeek = { ordinal: ORDINAL_WORDS[week[1]] ?? 1, weekday: weekdayOf(week[2]) };
        end = MONTH_WEEK_Y.lastIndex;
      } else {
        const day = stickyAt(MONTH_DAY_Y, text, after);
        if (day) {
          rule.monthDay = Number(day[1]);
          end = MONTH_DAY_Y.lastIndex;
        }
      }
    }
  }
  const times = stickyAt(TIMES_Y, text, end);
  if (times && Number(times[1]) > 0) {
    rule.end = { kind: "count", count: Number(times[1]) };
    end = TIMES_Y.lastIndex;
  }
  return { rule, end };
}

/** A month and day, rolled to next year when it has passed and no year was written; null for impossible days. */
function monthDayDate(month: number, day: number, year: string | undefined, today: Date): Date | null {
  const explicit = year ? Number(year) : null;
  let y = explicit ?? today.getFullYear();
  if (explicit === null && dayKey(new Date(y, month, Math.min(day, daysInMonth(y, month)))) < dayKey(today)) y += 1;
  if (day > daysInMonth(y, month)) return null;
  return new Date(y, month, day);
}

function collectCandidates(lower: string, today: Date, weekStartsOn: 0 | 1): Candidate[] {
  const list: Candidate[] = [];
  const add = (match: RegExpMatchArray, kind: TokenKind, value: Candidate["value"] | null, time?: Candidate["time"]) => {
    if (value === null || match.index === undefined) return;
    list.push({ start: match.index, end: match.index + match[0].length, kind, value, time });
  };

  for (const match of lower.matchAll(RELATIVE_DAY_RE)) {
    const word = match[1];
    if (word === "tonight") add(match, "date", atMinutes(today, 19 * 60), "default");
    else add(match, "date", word === "today" ? new Date(today.getTime()) : addDays(today, 1));
  }
  for (const match of lower.matchAll(WEEKDAY_RE)) {
    add(match, "date", nextWeekday(today, weekdayOf(match[2]), match[1] === "next" ? "next" : "this", weekStartsOn));
  }
  for (const match of lower.matchAll(PERIOD_RE)) {
    const phrase = match[1].replace(/\s+/g, " ");
    let date: Date;
    if (phrase === "next week") date = addDays(startOfWeek(today, weekStartsOn), 7);
    else if (phrase === "next month") date = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    else {
      // this weekend: today on Saturday or Sunday, else the coming Saturday
      const weekday = today.getDay();
      date = weekday === 6 || weekday === 0 ? new Date(today.getTime()) : addDays(today, 6 - weekday);
      if (phrase === "next weekend") date = addDays(weekday === 0 ? addDays(today, -1) : date, 7);
    }
    add(match, "date", date);
  }
  for (const match of lower.matchAll(IN_RE)) {
    const amount = NUMBER_WORDS[match[1]] ?? Number(match[1]);
    const unit = match[2];
    if (unit.startsWith("day")) add(match, "date", addDays(today, amount));
    else if (unit.startsWith("week")) add(match, "date", addDays(today, amount * 7));
    else {
      const month = today.getMonth() + amount;
      add(match, "date", new Date(today.getFullYear(), month, Math.min(today.getDate(), daysInMonth(today.getFullYear(), month))));
    }
  }
  for (const regex of [MONTH_DAY_RE, DAY_MONTH_RE]) {
    for (const match of lower.matchAll(regex)) {
      const groups = match.groups ?? {};
      add(match, "date", monthDayDate(monthOf(groups.month ?? ""), Number(groups.day), groups.year, today));
    }
  }
  for (const match of lower.matchAll(ISO_DATE_RE)) add(match, "date", parseIsoDay(match[1]));

  for (const match of lower.matchAll(TIME_12_RE)) {
    const hour = Number(match[1]) % 12;
    const pm = match[3].startsWith("p");
    add(match, "time", (hour + (pm ? 12 : 0)) * 60 + Number(match[2] ?? 0));
  }
  for (const match of lower.matchAll(TIME_24_RE)) add(match, "time", Number(match[1]) * 60 + Number(match[2]));
  for (const match of lower.matchAll(TIME_AT_RE)) add(match, "time", Number(match[1]) * 60);
  for (const match of lower.matchAll(TIME_WORD_RE)) add(match, "time", match[1] === "midnight" ? 0 : 12 * 60);

  for (const match of lower.matchAll(RECUR_RE)) {
    if (match.index === undefined) continue;
    const found = recurrenceAt(lower, match[1], match.index + match[0].length);
    if (found) list.push({ start: match.index, end: found.end, kind: "recurrence", value: found.rule });
  }
  for (const match of lower.matchAll(PRIORITY_RE)) add(match, "priority", 5 - Number(match[1]));
  for (const match of lower.matchAll(ESTIMATE_RE)) {
    const groups = match.groups ?? {};
    const minutes = groups.minutes ? Number(groups.minutes) : Math.round(Number(groups.hours) * 60) + Number(groups.rest ?? 0);
    add(match, "estimate", minutes > 0 ? minutes : null);
  }
  // tags and people keep their case: the caller reads their names from the source text
  for (const match of lower.matchAll(TAG_RE)) add(match, "tag", "");
  for (const match of lower.matchAll(PERSON_RE)) add(match, "person", "");
  return list;
}

/** A date chip label: "Today", "Tomorrow", "Fri", "Wed 14 Oct" (with the year when it differs), plus "16:00" when timed. */
function dateChipLabel(date: Date, today: Date, timed: boolean): string {
  const days = diffCalendarDays(date, today);
  const day =
    days === 0
      ? "Today"
      : days === 1
        ? "Tomorrow"
        : days === -1
          ? "Yesterday"
          : days > 1 && days < 7
            ? WEEKDAY_SHORT[date.getDay()]
            : formatShortDate(date, { weekday: true, year: date.getFullYear() !== today.getFullYear() });
  return timed ? `${day} ${formatClock(date)}` : day;
}

const SINGLE_KINDS: readonly TokenKind[] = ["date", "time", "recurrence", "priority", "estimate"];

/**
 * Parses a quick-add line such as "Call Sam tomorrow at 4pm #work p1 ~30m". English only. The patterns run
 * over the lowercased text at word boundaries; overlapping matches resolve longest first; a date and a time
 * written next to each other merge into one date token ("fri 4pm" is "Fri 16:00"). One date, time,
 * recurrence, priority and estimate count, the longest phrase of each (the first on a tie), so in "Weekly
 * report weekly on fri" the second phrase is the rule; the others stay text. Tags and people may repeat.
 *
 * Recognised: today, tonight (19:00), tomorrow/tmr/tmrw; [this|next] mon..sunday (3-letter forms too; plain
 * is the next one 1-7 days ahead, `next` the one in the following week); next week, next month, this/next
 * weekend; in N days|weeks|months; "Mar 3", "3 Mar", "March 3rd", "the 3rd of March" (past dates roll to
 * next year; a year may follow); 2026-10-12. Dates may start with "on", "by" or "due". Times: 4pm, 4:30 pm,
 * 16:00, at 9 (09:00), noon, midnight; a lone time already past today means tomorrow. Recurrence: every
 * day|weekday|weekend|week|month|year, every other week, every 2 weeks, every mon[, thu], every week on
 * mon and fri, every month on the 1st, every month on the last friday, daily/weekly/monthly/yearly, and "for
 * 5 times". #tag (letters, digits, - and _, with at least one letter, so "#123" stays text), @name
 * (unresolved), p1-p4 or !1-!4 where 1 is the most urgent (p1 is priority 4), estimates ~30m, ~1h, ~1h30, ~1.5h.
 *
 * `ignore` lists token start offsets to keep as plain text (a removed chip): an ignored token still claims
 * its span, so its words do not turn into a smaller token. `kinds` limits what is recognised the same way.
 */
export function parseQuickAdd(
  text: string,
  options: { now: DateInput; weekStartsOn?: 0 | 1; ignore?: readonly number[]; kinds?: readonly TokenKind[] },
): QuickAddResult {
  const { weekStartsOn = 1, ignore = [], kinds = TOKEN_KINDS } = options;
  const now = parseDate(options.now) ?? new Date(0);
  const today = startOfDay(now);
  // ASCII-only lowercasing keeps every offset identical to the source text
  const lower = text.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());

  // longest first, then leftmost; a candidate overlapping a chosen one is dropped
  const candidates = collectCandidates(lower, today, weekStartsOn).sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  const chosen: Candidate[] = [];
  for (const candidate of candidates) {
    if (!chosen.some((other) => candidate.start < other.end && other.start < candidate.end)) chosen.push(candidate);
  }
  chosen.sort((a, b) => a.start - b.start);

  // a date and a time written together become one timed date
  const merged: Candidate[] = [];
  const timesEnabled = kinds.includes("time") && kinds.includes("date");
  for (const candidate of chosen) {
    const previous = merged[merged.length - 1];
    if (
      timesEnabled &&
      previous &&
      ((previous.kind === "date" && candidate.kind === "time") || (previous.kind === "time" && candidate.kind === "date")) &&
      /^[\s,]*$/.test(lower.slice(previous.end, candidate.start))
    ) {
      const date = (previous.kind === "date" ? previous.value : candidate.value) as Date;
      const minutes = (previous.kind === "time" ? previous.value : candidate.value) as number;
      merged[merged.length - 1] = { start: previous.start, end: candidate.end, kind: "date", value: atMinutes(date, minutes), time: "own" };
    } else merged.push(candidate);
  }

  const ignored = new Set(ignore);
  const active = merged.filter((candidate) => !ignored.has(candidate.start) && kinds.includes(candidate.kind));
  // one of each single-valued kind: the longest phrase, the first on a tie
  const winners = new Map<TokenKind, Candidate>();
  for (const candidate of active) {
    if (!SINGLE_KINDS.includes(candidate.kind)) continue;
    const best = winners.get(candidate.kind);
    if (!best || candidate.end - candidate.start > best.end - best.start) winners.set(candidate.kind, candidate);
  }
  const dateToken = winners.get("date");
  if (dateToken?.time === "own") winners.delete("time");
  const timeToken = winners.get("time");
  const date = dateToken ? (dateToken.value as Date) : null;
  const time = timeToken ? (timeToken.value as number) : null;
  const recurrence = (winners.get("recurrence")?.value as RecurrenceRule | undefined) ?? null;
  const priority = toPriority(winners.get("priority")?.value);
  const estimate = winners.get("estimate");
  const estimateMinutes = estimate ? (estimate.value as number) : null;
  // the date chip shows its own time, and tonight's 19:00 unless a separate time replaces it
  const dateShowsTime = dateToken?.time === "own" || (dateToken?.time === "default" && time === null);

  const tokens: ParsedToken[] = [];
  const tags: string[] = [];
  const people: string[] = [];
  for (const candidate of active) {
    const { kind, start, end } = candidate;
    if (SINGLE_KINDS.includes(kind) && winners.get(kind) !== candidate) continue;
    const source = text.slice(start, end);
    let value = candidate.value;
    let label = source;
    if (kind === "date") label = dateChipLabel(value as Date, today, dateShowsTime);
    else if (kind === "time") label = formatClock(atMinutes(today, value as number));
    else if (kind === "recurrence") label = describeRule(value as RecurrenceRule, { weekStartsOn }).join(" ");
    else if (kind === "priority") label = PRIORITY_LABELS[priority];
    else if (kind === "estimate") label = formatMinutes(value as number);
    else {
      value = source.slice(1);
      const names = kind === "tag" ? tags : people;
      if (!names.includes(value)) names.push(value);
    }
    tokens.push({ start, end, kind, text: source, label, value });
  }

  let due: Date | null = null;
  let hasTime = false;
  if (date) {
    due = time === null ? date : atMinutes(date, time);
    hasTime = time !== null || dateToken?.time !== undefined;
  } else if (recurrence) {
    // the first occurrence from today; with a time already past today, the one after
    const upcoming = nextOccurrences(recurrence, today, 2, { weekStartsOn });
    const pick = (day: Date) => (time === null ? day : atMinutes(day, time));
    due = upcoming.map(pick).find((day) => time === null || day.getTime() >= now.getTime()) ?? null;
    hasTime = time !== null;
  } else if (time !== null) {
    due = atMinutes(today, time);
    if (due.getTime() < now.getTime()) due = addDays(due, 1);
    hasTime = true;
  }

  return { title: titleWithout(text, tokens), tokens, due, hasTime, priority, tags, people, recurrence, estimateMinutes };
}

/** The text without the token spans: emptied brackets removed, whitespace collapsed, stray separators trimmed. */
function titleWithout(text: string, tokens: readonly ParsedToken[]): string {
  let title = "";
  let position = 0;
  for (const token of tokens) {
    title += `${text.slice(position, token.start)} `;
    position = token.end;
  }
  title += text.slice(position);
  return title
    .replace(/\(\s*\)|\[\s*\]|\{\s*\}/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/^[\s,;:]+|[\s,;:]+$/g, "");
}

/* Text geometry --------------------------------------------------------------------------------------- */

/** A line box in CSS pixels relative to a root element's border box. */
export interface LineRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const isText = (node: Node): node is Text => node.nodeType === 3;
const isRange = (value: Node | Range): value is Range => "commonAncestorContainer" in value;

/**
 * Visual pixels per CSS pixel of an element: below 1 inside a CSS `zoom` or a `scale()` ancestor (the gallery
 * cards zoom their demos). Divide pointer deltas and client-rect distances by it before using them as CSS
 * lengths inside the element. Rotated elements give their bounding box ratio; measure a container that is not rotated.
 */
export function visualScale(element: Element): number {
  const width = element instanceof HTMLElement ? element.offsetWidth : element.clientWidth;
  if (!width) return 1;
  return element.getBoundingClientRect().width / width || 1;
}

/**
 * The text of a Range (or of a node's contents) as one rect per visual line, relative to `root`, in CSS pixels
 * of `root` (zoom and scale ancestors divided out). Only Text nodes count, so block children do not inflate
 * lines; fragments whose vertical centres lie within half a line height merge. Sorted top to bottom. Read it
 * in effects and handlers (it forces layout), and again after resizes.
 */
export function lineRects(root: Element, target: Node | Range): LineRect[] {
  const doc = root.ownerDocument;
  let scope: Range;
  if (isRange(target)) scope = target;
  else {
    scope = doc.createRange();
    scope.selectNodeContents(target);
  }
  const rootRect = root.getBoundingClientRect();
  const scale = visualScale(root);
  const lines: LineRect[] = [];
  const probe = doc.createRange();

  const visit = (node: Text) => {
    const start = node === scope.startContainer ? scope.startOffset : 0;
    const end = node === scope.endContainer ? scope.endOffset : node.length;
    if (end <= start || !/\S/.test(node.data.slice(start, end))) return;
    probe.setStart(node, start);
    probe.setEnd(node, end);
    const rects = probe.getClientRects();
    for (let i = 0; i < rects.length; i++) {
      const rect = rects[i];
      if (rect.width < 0.5 || rect.height < 0.5) continue;
      const x = (rect.left - rootRect.left) / scale;
      const y = (rect.top - rootRect.top) / scale;
      const width = rect.width / scale;
      const height = rect.height / scale;
      const centre = y + height / 2;
      const line = lines.find((other) => Math.abs(other.y + other.height / 2 - centre) < Math.min(other.height, height) / 2);
      if (!line) {
        lines.push({ x, y, width, height });
        continue;
      }
      const right = Math.max(line.x + line.width, x + width);
      const bottom = Math.max(line.y + line.height, y + height);
      line.x = Math.min(line.x, x);
      line.y = Math.min(line.y, y);
      line.width = right - line.x;
      line.height = bottom - line.y;
    }
  };

  const ancestor = scope.commonAncestorContainer;
  if (isText(ancestor)) visit(ancestor);
  else {
    const walker = doc.createTreeWalker(ancestor, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (isText(node) && scope.intersectsNode(node)) visit(node);
    }
  }
  return lines.sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * A Range over character offsets of the container's text, counted across its Text nodes in document order
 * (the same characters as `textContent`; `<br>` counts as nothing). A start on a node boundary begins in the
 * following node. Null when the offsets are out of range or reversed.
 */
export function rangeFromOffsets(container: Node, start: number, end: number): Range | null {
  const doc = container.ownerDocument;
  if (!doc || start < 0 || end < start) return null;
  const walker = doc.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let position = 0;
  let last: Text | null = null;
  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!isText(node)) continue;
    const length = node.length;
    if (!startNode && start < position + length) {
      startNode = node;
      startOffset = start - position;
    }
    if (!endNode && end <= position + length && end > start) {
      endNode = node;
      endOffset = end - position;
    }
    position += length;
    last = node;
  }
  if (start > position || end > position) return null;
  const range = doc.createRange();
  if (!last) {
    range.setStart(container, 0);
    return range;
  }
  if (!startNode) {
    startNode = last;
    startOffset = last.length;
  }
  range.setStart(startNode, startOffset);
  if (end === start) range.collapse(true);
  else range.setEnd(endNode ?? last, endNode ? endOffset : last.length);
  return range;
}

/** Characters of the container's text before a boundary point, or null when the point is outside it. */
function textOffset(container: Node, node: Node, offset: number): number | null {
  const doc = container.ownerDocument;
  if (!doc || !container.contains(node)) return null;
  const range = doc.createRange();
  try {
    range.setStart(container, 0);
    range.setEnd(node, offset);
  } catch {
    return null;
  }
  return range.toString().length;
}

/** The inverse of `rangeFromOffsets`: the range's start and end as text offsets, or null when it leaves the container. */
export function offsetsFromRange(container: Node, range: Range): { start: number; end: number } | null {
  const start = textOffset(container, range.startContainer, range.startOffset);
  const end = textOffset(container, range.endContainer, range.endOffset);
  return start === null || end === null ? null : { start, end };
}

/**
 * The text offset in `container` under a viewport point (`caretPositionFromPoint`, falling back to
 * `caretRangeFromPoint`), or null when the point is not over the container's text.
 */
export function offsetAtPoint(container: Node, clientX: number, clientY: number): number | null {
  const doc = container.ownerDocument;
  if (!doc) return null;
  if (typeof doc.caretPositionFromPoint === "function") {
    const position = doc.caretPositionFromPoint(clientX, clientY);
    return position ? textOffset(container, position.offsetNode, position.offset) : null;
  }
  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(clientX, clientY);
    return range ? textOffset(container, range.startContainer, range.startOffset) : null;
  }
  return null;
}

/* Effect primitives ------------------------------------------------------------------------------------ */

/** A lattice dot with stable, hash-seeded variation. */
export interface LatticeDot {
  /** Centre in CSS pixels. */
  x: number;
  y: number;
  /** Grid position from the top-left, for per-column or per-row effects. */
  column: number;
  row: number;
  /** Threshold 0-1: draw the dot where the effect's density exceeds it. */
  density: number;
  /** 0-1, offsets the reveal so the front is uneven (pass it to `revealAt`). */
  jitter: number;
  /** Twinkle phase in radians. */
  phase: number;
  /** Twinkle speed, 2-7 rad/s: alpha * (0.66 + 0.34 * sin(t * speed + phase)). */
  speed: number;
}

/**
 * A centred square lattice like the effort slider's: as many columns and rows at `pitch` as fit with every
 * centre at least `inset` (default 2) from the edges, column by column. `seed` (a small number) varies the
 * hash so neighbouring lattices differ. Build it on resize, never per frame.
 */
export function latticeDots(width: number, height: number, pitch: number, options: { inset?: number; seed?: number } = {}): LatticeDot[] {
  const { inset = 2, seed = 0 } = options;
  const dots: LatticeDot[] = [];
  if (!(pitch > 0) || !(width > inset * 2) || !(height > inset * 2)) return dots;
  const columns = Math.floor((width - inset * 2) / pitch) + 1;
  const rows = Math.floor((height - inset * 2) / pitch) + 1;
  const left = (width - (columns - 1) * pitch) / 2;
  const top = (height - (rows - 1) * pitch) / 2;
  const salt = (Math.abs(Math.trunc(seed)) % 10_007) * 113.17;
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const base = column * 31 + row * 7.31 + salt + 1;
      dots.push({
        x: left + column * pitch,
        y: top + row * pitch,
        column,
        row,
        density: hash(base),
        jitter: hash(base + 1.13),
        phase: hash(base + 0.37) * TAU,
        speed: 2 + hash(base + 0.71) * 5,
      });
    }
  }
  return dots;
}

/**
 * The collection's uneven growth front: how far a dot at `position` (0 at the origin, 1 at the far end) is
 * revealed (0-1) at `progress` (0-1). The threshold is position * 0.82 + jitter * 0.18, so jitter makes the
 * front ragged, and `band` (default 0.07) is the width of its soft edge. Scaled so progress 0 shows nothing
 * and progress 1 shows every dot.
 */
export function revealAt(progress: number, position: number, jitter: number, band = 0.07): number {
  const threshold = (position * 0.82 + jitter * 0.18) * (1 - band);
  return clamp((progress - threshold) / band, 0, 1);
}

const BAYER_4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Ordered-dither threshold in (0, 1) from the 4x4 Bayer matrix for integer cell coordinates: draw a cell where threshold < level. */
export function bayer4(x: number, y: number): number {
  return (BAYER_4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

/** Total length of a strike across lines (the sum of their widths). */
export function strikeLength(lines: readonly LineRect[]): number {
  let total = 0;
  for (const line of lines) total += Math.max(0, line.width);
  return total;
}

/** Options of `drawStrike`. */
export interface StrikeOptions {
  color: RGB;
  /** Default 1. */
  alpha?: number;
  /** Stroke height in px, default 1.5. */
  thickness?: number;
  /** Added to every line position: the canvas's offset from the lines' root (32 for a `-inset-x-8` overhang canvas). */
  offsetX?: number;
  offsetY?: number;
  /** Lay the strike out from the end of the last line backwards (grows right to left, last line first). */
  reverse?: boolean;
  /** Written with the head position and returned, so a frame loop allocates nothing. */
  head?: { x: number; y: number };
}

/**
 * Draws a strike `distance` px along the lines in reading order, each segment centred 1px below the line's
 * middle and snapped to half pixels. Returns the leading end (canvas coordinates, for a glint or sparks), or
 * null when nothing is drawn. Shrinking `distance` retracts it toward the start.
 */
export function drawStrike(
  context: CanvasRenderingContext2D,
  lines: readonly LineRect[],
  distance: number,
  options: StrikeOptions,
): { x: number; y: number } | null {
  if (!(distance > 0) || lines.length === 0) return null;
  const { color, alpha = 1, thickness = 1.5, offsetX = 0, offsetY = 0, reverse = false } = options;
  context.fillStyle = `rgba(${color[0] | 0},${color[1] | 0},${color[2] | 0},${alpha})`;
  let remaining = distance;
  let headX = 0;
  let headY = 0;
  let drawn = false;
  for (let k = 0; k < lines.length && remaining > 0; k++) {
    const line = lines[reverse ? lines.length - 1 - k : k];
    if (line.width <= 0) continue;
    const length = Math.min(remaining, line.width);
    remaining -= length;
    const centre = line.y + line.height / 2 + 1 + offsetY;
    const top = Math.round((centre - thickness / 2) * 2) / 2;
    const left = reverse ? line.x + line.width - length + offsetX : line.x + offsetX;
    context.fillRect(left, top, length, thickness);
    headX = reverse ? left : left + length;
    headY = top + thickness / 2;
    drawn = true;
  }
  if (!drawn) return null;
  const head = options.head ?? { x: 0, y: 0 };
  head.x = headX;
  head.y = headY;
  return head;
}

/** The check mark of `CheckGlyph` in a unit box: three points (x, y), the short stroke then the long one. */
const CHECK_POINTS = [0.27, 0.52, 0.44, 0.68, 0.74, 0.35] as const;

/** The SVG path data of the collection's check mark in a `size` x `size` box. */
export function checkPath(size: number): string {
  const p = CHECK_POINTS.map((v) => Math.round(v * size * 100) / 100);
  return `M${p[0]} ${p[1]}L${p[2]} ${p[3]}L${p[4]} ${p[5]}`;
}

/**
 * Draws the collection's check mark on a canvas in the box at (x, y) of `size`, `progress` 0-1 along its
 * path (round caps and joins). The same shape as `CheckGlyph`, for checks inside canvas effects.
 */
export function drawCheck(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  progress: number,
  options: { color: RGB; alpha?: number; lineWidth?: number },
): void {
  const amount = clamp(progress, 0, 1);
  if (amount <= 0) return;
  const { color, alpha = 1, lineWidth = clamp(size / 10, 1.4, 2.2) } = options;
  const x0 = x + CHECK_POINTS[0] * size;
  const y0 = y + CHECK_POINTS[1] * size;
  const x1 = x + CHECK_POINTS[2] * size;
  const y1 = y + CHECK_POINTS[3] * size;
  const x2 = x + CHECK_POINTS[4] * size;
  const y2 = y + CHECK_POINTS[5] * size;
  const first = Math.hypot(x1 - x0, y1 - y0);
  const second = Math.hypot(x2 - x1, y2 - y1);
  let along = amount * (first + second);
  context.beginPath();
  context.moveTo(x0, y0);
  if (along <= first) {
    const t = along / first;
    context.lineTo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
  } else {
    along -= first;
    const t = along / second;
    context.lineTo(x1, y1);
    context.lineTo(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
  }
  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = lineWidth;
  context.strokeStyle = `rgba(${color[0] | 0},${color[1] | 0},${color[2] | 0},${alpha})`;
  context.stroke();
}

/* Pointer and scrolling --------------------------------------------------------------------------------- */

const VELOCITY_CAPACITY = 24;

/**
 * Pointer velocity in px/s from a least-squares fit over the last 80 ms of samples. Zero when the newest
 * sample is more than 100 ms old (the pointer stopped before release). Preallocated, so `add` and `get`
 * allocate nothing when `get` is given an out object.
 *
 * @example
 * const velocity = new PointerVelocity();
 * // pointerdown: velocity.reset(); velocity.add(event.clientX, event.clientY, event.timeStamp)
 * // pointermove: velocity.add(event.clientX, event.clientY, event.timeStamp)
 * // pointerup:   const { x, y } = velocity.get();
 */
export class PointerVelocity {
  private readonly xs = new Float64Array(VELOCITY_CAPACITY);
  private readonly ys = new Float64Array(VELOCITY_CAPACITY);
  private readonly times = new Float64Array(VELOCITY_CAPACITY);
  private count = 0;
  private next = 0;

  /** Forget every sample (call on pointerdown). */
  reset(): void {
    this.count = 0;
    this.next = 0;
  }

  /** Add a sample: position in px, `time` in ms on the `performance.now()` clock (`event.timeStamp` is). */
  add(x: number, y: number, time: number): void {
    this.xs[this.next] = x;
    this.ys[this.next] = y;
    this.times[this.next] = time;
    this.next = (this.next + 1) % VELOCITY_CAPACITY;
    this.count = Math.min(VELOCITY_CAPACITY, this.count + 1);
  }

  /** Velocity in px/s at `now` (default `performance.now()`), written into `out` when given. */
  get(now?: number, out: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number } {
    out.x = 0;
    out.y = 0;
    if (this.count < 2) return out;
    const newest = (this.next - 1 + VELOCITY_CAPACITY) % VELOCITY_CAPACITY;
    const latest = this.times[newest];
    if ((now ?? performance.now()) - latest > 100) return out;
    let n = 0;
    let sumT = 0;
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < this.count; i++) {
      const index = (newest - i + VELOCITY_CAPACITY) % VELOCITY_CAPACITY;
      const t = this.times[index] - latest;
      if (t < -80) break;
      n++;
      sumT += t;
      sumX += this.xs[index];
      sumY += this.ys[index];
    }
    if (n < 2) return out;
    const meanT = sumT / n;
    const meanX = sumX / n;
    const meanY = sumY / n;
    let tt = 0;
    let tx = 0;
    let ty = 0;
    for (let i = 0; i < n; i++) {
      const index = (newest - i + VELOCITY_CAPACITY) % VELOCITY_CAPACITY;
      const dt = this.times[index] - latest - meanT;
      tt += dt * dt;
      tx += dt * (this.xs[index] - meanX);
      ty += dt * (this.ys[index] - meanY);
    }
    if (tt < 1e-6) return out;
    out.x = (tx / tt) * 1000;
    out.y = (ty / tt) * 1000;
    return out;
  }
}

/**
 * Signed auto-scroll speed in px/s while dragging: negative within `edge` (default 32) px of `start`, positive
 * within `edge` of `end`, growing linearly with depth to `maxSpeed` (default 600) at and beyond the edge, else 0.
 * Multiply by the frame delta and add to `scrollTop` (or `scrollLeft`).
 */
export function edgeScrollSpeed(pointer: number, start: number, end: number, edge = 32, maxSpeed = 600): number {
  if (!(edge > 0) || end - start <= 0) return 0;
  const zone = Math.min(edge, (end - start) / 2);
  if (pointer < start + zone) return -maxSpeed * clamp((start + zone - pointer) / zone, 0, 1);
  if (pointer > end - zone) return maxSpeed * clamp((pointer - (end - zone)) / zone, 0, 1);
  return 0;
}

/**
 * The nearest ancestor that scrolls on `axis` (overflow auto, scroll or overlay, with content to scroll), or
 * null when the page itself scrolls (then use 0 and `innerHeight` as edges and `window.scrollBy`).
 */
export function scrollParent(element: Element, axis: "x" | "y" = "y"): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (node === node.ownerDocument.body || node === node.ownerDocument.documentElement) return null;
    const style = getComputedStyle(node);
    const overflow = axis === "y" ? style.overflowY : style.overflowX;
    if (!/auto|scroll|overlay/.test(overflow)) continue;
    if (axis === "y" ? node.scrollHeight > node.clientHeight : node.scrollWidth > node.clientWidth) return node;
  }
  return null;
}

/* Height spring ------------------------------------------------------------------------------------------ */

interface HeightAnimation {
  frame: number;
  spring: { position: number; velocity: number };
}

const heightAnimations = new WeakMap<HTMLElement, HeightAnimation>();
/**
 * The element's own inline overflow while `animateHeight` owns it: during a spring and while collapsed at 0,
 * so expanding a collapsed element restores the overflow it had before the collapse, not our `hidden`.
 */
const ownOverflow = new WeakMap<HTMLElement, string>();

/**
 * Springs an element's height from `from` to `to` px (or to its natural height with `"auto"`) in its own
 * animation frame loop: critically damped by default (k 300, d 1); pass damping below 1 for an overshoot.
 * Overflow is hidden only while it runs. When done, `"auto"` clears the inline height, 0 stays collapsed
 * (height 0, overflow hidden until the next `animateHeight` opens it), another number stays at that height;
 * then `onDone` runs. Either way the element gets back its own inline overflow when it is not collapsed, so
 * nothing stays clipped. A second call on the same element takes over from the running spring, keeping its
 * position and velocity (`from` is then ignored). With reduced motion it jumps to the end at once (and calls
 * `onDone` before returning). Returns cancel, which stops the spring where it is and restores overflow.
 * Call it from effects and handlers.
 *
 * @example
 * animateHeight(row, row.offsetHeight, 0, { onDone: () => onCollapse?.() });
 * // later: animateHeight(row, 0, "auto");
 */
export function animateHeight(
  element: HTMLElement,
  from: number,
  to: number | "auto",
  options: { stiffness?: number; damping?: number; onDone?: () => void } = {},
): () => void {
  const { stiffness = 300, damping = 1, onDone } = options;
  const style = element.style;
  const running = heightAnimations.get(element);
  if (running) cancelAnimationFrame(running.frame);
  const overflow = ownOverflow.get(element) ?? style.overflow;
  ownOverflow.set(element, overflow);
  style.overflow = "hidden";

  let target: number;
  if (to === "auto") {
    const inline = style.height;
    style.height = "auto";
    target = element.offsetHeight;
    style.height = inline;
  } else target = Math.max(0, to);

  const animation: HeightAnimation = {
    frame: 0,
    spring: running ? running.spring : { position: Math.max(0, from), velocity: 0 },
  };
  heightAnimations.set(element, animation);

  const release = () => {
    style.overflow = overflow;
    ownOverflow.delete(element);
  };
  const finish = () => {
    heightAnimations.delete(element);
    if (to === "auto") style.height = "";
    else style.height = `${target}px`;
    if (target > 0 || to === "auto") release();
    onDone?.();
  };

  if (prefersReducedMotion()) {
    finish();
    return () => {};
  }

  style.height = `${animation.spring.position}px`;
  let last = 0;
  const step = (time: number) => {
    const delta = last ? Math.min(0.05, Math.max(0, (time - last) / 1000)) : 1 / 60;
    last = time;
    springStep(animation.spring, target, delta, stiffness, damping);
    if (Math.abs(animation.spring.position - target) < 0.5 && Math.abs(animation.spring.velocity) < 8) {
      finish();
      return;
    }
    style.height = `${Math.max(0, animation.spring.position)}px`;
    animation.frame = requestAnimationFrame(step);
  };
  animation.frame = requestAnimationFrame(step);

  return () => {
    if (heightAnimations.get(element) !== animation) return;
    cancelAnimationFrame(animation.frame);
    heightAnimations.delete(element);
    release();
  };
}

/* Now -------------------------------------------------------------------------------------------------- */

type Granularity = "minute" | "day";

interface Clock {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => Date;
}

/** A shared clock per granularity: one timer for every subscribed component, aligned to the next boundary. */
function createClock(granularity: Granularity): Clock {
  let current: Date | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const bucket = (date: Date) => (granularity === "minute" ? Math.floor(date.getTime() / 60_000) : dayIndex(date));
  /** Replaces the snapshot when the minute or day has changed; returns whether it did. */
  const refresh = () => {
    const now = new Date();
    if (current && bucket(current) === bucket(now)) return false;
    current = now;
    return true;
  };
  const notify = () => listeners.forEach((listener) => listener());
  const schedule = () => {
    clearTimeout(timer);
    if (document.visibilityState === "hidden") return;
    const now = new Date();
    const next =
      granularity === "minute"
        ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes() + 1)
        : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = setTimeout(tick, Math.max(50, next.getTime() - now.getTime() + 30));
  };
  const tick = () => {
    if (refresh()) notify();
    schedule();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible" && refresh()) notify();
    schedule();
  };
  return {
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        document.addEventListener("visibilitychange", onVisibilityChange);
        refresh();
        schedule();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", onVisibilityChange);
      };
    },
    getSnapshot() {
      // while nobody listens the timer is off, so check the bucket on read
      if (!current || !listeners.size) refresh();
      return current ?? new Date();
    },
  };
}

const CLOCKS: Record<Granularity, Clock> = { minute: createClock("minute"), day: createClock("day") };
const noSubscription = () => () => {};
const noSnapshot = () => null;

/**
 * The current time for date labels. With a `now` prop it returns that date (stable while its value is the
 * same; on the server too, so markup can depend on it). Without one it returns null on the server and while
 * hydrating, then the current time, refreshed at the next minute (or local midnight with `"day"`) by one
 * shared timer that pauses while the tab is hidden. Treat the Date as read-only.
 *
 * @example
 * const current = useNow(now, withTime ? "minute" : "day");
 * const due = current ? formatDue(date, current, { withTime }) : null;
 */
export function useNow(now: DateInput | undefined, granularity: Granularity = "minute"): Date | null {
  const fixedTime = now === undefined ? null : (parseDate(now)?.getTime() ?? null);
  const fixed = React.useMemo(() => (fixedTime === null ? null : new Date(fixedTime)), [fixedTime]);
  const clock = CLOCKS[granularity];
  const live = React.useSyncExternalStore(fixed ? noSubscription : clock.subscribe, fixed ? noSnapshot : clock.getSnapshot, noSnapshot);
  return fixed ?? live;
}

/* Spring FLIP -------------------------------------------------------------------------------------------- */

interface FlipItem {
  element: HTMLElement;
  x: { position: number; velocity: number };
  y: { position: number; velocity: number };
}

interface FlipState {
  signature: string | null;
  /** Visual centres recorded by `capture()`, consumed by the next commit. */
  captured: Map<string, { x: number; y: number }> | null;
  /** Layout centres (without our offsets) after the last commit. */
  baseline: Map<string, { x: number; y: number }>;
  items: Map<string, FlipItem>;
  frame: number;
  last: number;
  stiffness: number;
  damping: number;
}

const flipElements = (root: HTMLElement) => root.querySelectorAll<HTMLElement>("[data-flip-key]");

/** Centre of an element relative to the container's content box origin, in the container's CSS pixels. */
function flipCentre(element: HTMLElement, origin: { left: number; top: number; scale: number }) {
  const rect = element.getBoundingClientRect();
  return { x: (rect.left + rect.width / 2 - origin.left) / origin.scale, y: (rect.top + rect.height / 2 - origin.top) / origin.scale };
}

function flipOrigin(root: HTMLElement) {
  const rect = root.getBoundingClientRect();
  const scale = visualScale(root);
  return { left: rect.left - root.scrollLeft * scale, top: rect.top - root.scrollTop * scale, scale };
}

function clearFlip(state: FlipState) {
  cancelAnimationFrame(state.frame);
  state.frame = 0;
  state.items.forEach((item) => {
    item.element.style.translate = "";
  });
  state.items.clear();
}

/**
 * Spring FLIP for the descendants of `container` that carry `data-flip-key`. When `keys` change (added,
 * removed or reordered), or after `capture()`, each keyed element that already existed starts at its old
 * visual position and springs to its new place (k 380, d 0.86 by default). Old positions come from `capture()`
 * (call it in the handler right before the state change, for exact positions) or else from the layout after
 * the previous commit. Moving elements are offset with the CSS `translate` property, so their own `transform`
 * and `scale` stay free; a move that interrupts another keeps its velocity. New keys appear in place,
 * offsets are cleared when settled and on unmount, and it does nothing with reduced motion or `disabled`.
 *
 * @example
 * const flip = useSpringFlip(listRef, items.map((item) => item.id));
 * // pin: flip.capture(); setPinned(next);
 * // render: <li data-flip-key={item.id}>...</li>
 */
export function useSpringFlip(
  container: React.RefObject<HTMLElement | null>,
  keys: readonly string[],
  options: { stiffness?: number; damping?: number; disabled?: boolean } = {},
): { capture(): void } {
  const { stiffness = 380, damping = 0.86, disabled = false } = options;
  const signature = keys.join("\u001f");
  const stateRef = React.useRef<FlipState | null>(null);

  const getState = React.useCallback(() => {
    stateRef.current ??= {
      signature: null,
      captured: null,
      baseline: new Map(),
      items: new Map(),
      frame: 0,
      last: 0,
      stiffness: 380,
      damping: 0.86,
    };
    return stateRef.current;
  }, []);

  /** Layout centres (visual minus our offsets) of every keyed element. */
  const record = React.useCallback((root: HTMLElement, state: FlipState) => {
    const origin = flipOrigin(root);
    state.baseline.clear();
    flipElements(root).forEach((element) => {
      const key = element.dataset.flipKey;
      if (!key) return;
      const centre = flipCentre(element, origin);
      const item = state.items.get(key);
      state.baseline.set(key, { x: centre.x - (item?.x.position ?? 0), y: centre.y - (item?.y.position ?? 0) });
    });
  }, []);

  const capture = React.useCallback(() => {
    const root = container.current;
    if (!root) return;
    const state = getState();
    const origin = flipOrigin(root);
    const captured = new Map<string, { x: number; y: number }>();
    flipElements(root).forEach((element) => {
      const key = element.dataset.flipKey;
      if (key) captured.set(key, flipCentre(element, origin));
    });
    state.captured = captured;
  }, [container, getState]);

  // Runs after every commit: animates when the keys changed or positions were captured, then records the layout.
  React.useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const state = getState();
    state.stiffness = stiffness;
    state.damping = damping;
    const changed = state.signature !== null && state.signature !== signature;
    state.signature = signature;
    const captured = state.captured;
    state.captured = null;
    if (disabled || prefersReducedMotion()) {
      if (state.items.size) clearFlip(state);
      record(root, state);
      return;
    }
    if (!changed && !captured) {
      record(root, state);
      return;
    }

    const origin = flipOrigin(root);
    const present = new Set<string>();
    flipElements(root).forEach((element) => {
      const key = element.dataset.flipKey;
      if (!key) return;
      present.add(key);
      const item = state.items.get(key);
      const visual = flipCentre(element, origin);
      const layout = { x: visual.x - (item?.x.position ?? 0), y: visual.y - (item?.y.position ?? 0) };
      let first = captured?.get(key);
      if (!first) {
        const base = state.baseline.get(key);
        if (base) first = { x: base.x + (item?.x.position ?? 0), y: base.y + (item?.y.position ?? 0) };
      }
      if (!first) return;
      const dx = first.x - layout.x;
      const dy = first.y - layout.y;
      if (!item && Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      const next = item ?? { element, x: { position: 0, velocity: 0 }, y: { position: 0, velocity: 0 } };
      next.element = element;
      next.x.position = dx;
      next.y.position = dy;
      element.style.translate = `${dx}px ${dy}px`;
      state.items.set(key, next);
    });
    state.items.forEach((item, key) => {
      if (present.has(key)) return;
      item.element.style.translate = "";
      state.items.delete(key);
    });
    record(root, state);
    if (!state.items.size || state.frame) return;

    state.last = 0;
    const step = (time: number) => {
      const delta = state.last ? Math.min(0.05, Math.max(0, (time - state.last) / 1000)) : 1 / 60;
      state.last = time;
      state.items.forEach((item, key) => {
        springStep(item.x, 0, delta, state.stiffness, state.damping);
        springStep(item.y, 0, delta, state.stiffness, state.damping);
        const settled =
          Math.abs(item.x.position) < 0.1 && Math.abs(item.y.position) < 0.1 && Math.abs(item.x.velocity) < 1 && Math.abs(item.y.velocity) < 1;
        if (settled) {
          item.element.style.translate = "";
          state.items.delete(key);
        } else item.element.style.translate = `${item.x.position.toFixed(2)}px ${item.y.position.toFixed(2)}px`;
      });
      state.frame = state.items.size ? requestAnimationFrame(step) : 0;
    };
    state.frame = requestAnimationFrame(step);
  });

  // Layout that changes without a commit (container resizes, fonts) refreshes the recorded positions.
  React.useEffect(() => {
    const root = container.current;
    if (!root) return;
    const state = getState();
    const observer = new ResizeObserver(() => {
      if (!state.frame) record(root, state);
    });
    observer.observe(root);
    return () => {
      observer.disconnect();
      clearFlip(state);
    };
  }, [container, getState, record]);

  return React.useMemo(() => ({ capture }), [capture]);
}

/* Check glyph -------------------------------------------------------------------------------------------- */

/** Props of `CheckGlyph`. */
export interface CheckGlyphProps extends Omit<React.ComponentProps<"svg">, "children"> {
  /** Whether the check is drawn. Changes animate after mount. */
  checked: boolean;
  /** `"circle"` (default) for tasks, `"square"` for checklists and selection. */
  shape?: "circle" | "square";
  /** Box size in CSS pixels. Default 18. */
  size?: number;
  /** Tint of the unchecked ring (for example `PRIORITY_COLOR[priority]`). Default a muted grey. */
  ring?: LabelColor;
  /** Set to false to switch states without animating. */
  animate?: boolean;
}

/**
 * The collection's check: an SVG ring (1.5px, tinted by `ring`), an accent disc that scales from 0 to 1 on a
 * spring (k 520, d 0.72) and a check in `lumesec-foreground` (round caps) that draws itself 60 ms later.
 * Unchecking retracts the check and shrinks the disc. Decorative (`aria-hidden`): put it inside a button
 * with `role="checkbox"` and `aria-checked`. Static with reduced motion or `animate={false}`.
 *
 * @example
 * <button type="button" role="checkbox" aria-checked={done} onClick={() => setDone(!done)}>
 *   <CheckGlyph checked={done} ring={PRIORITY_COLOR[priority]} />
 * </button>
 */
export function CheckGlyph({ checked, shape = "circle", size = 18, ring, animate = true, className, ...props }: CheckGlyphProps): React.JSX.Element {
  // The markup shows the first state; later changes are applied to the nodes by the spring below.
  const [initial] = React.useState(checked);
  const discRef = React.useRef<SVGRectElement>(null);
  const checkRef = React.useRef<SVGPathElement>(null);
  const motion = React.useRef({
    scale: { position: initial ? 1 : 0, velocity: 0 },
    dash: { position: initial ? 0 : 1, velocity: 0 },
    frame: 0,
  });

  React.useLayoutEffect(() => {
    const disc = discRef.current;
    const check = checkRef.current;
    if (!disc || !check) return;
    const state = motion.current;
    const centre = size / 2;
    const scaleTarget = checked ? 1 : 0;
    const dashTarget = checked ? 0 : 1;
    const apply = () => {
      const s = Math.max(0, state.scale.position);
      disc.setAttribute("transform", discTransform(s, centre));
      check.style.strokeDashoffset = String(clamp(state.dash.position, 0, 1));
    };
    const snap = () => {
      state.scale = { position: scaleTarget, velocity: 0 };
      state.dash = { position: dashTarget, velocity: 0 };
      apply();
    };
    cancelAnimationFrame(state.frame);
    state.frame = 0;
    if (!animate || prefersReducedMotion()) {
      snap();
      return;
    }
    if (state.scale.position === scaleTarget && state.dash.position === dashTarget && !state.scale.velocity && !state.dash.velocity) {
      apply();
      return;
    }
    let begin = 0;
    let last = 0;
    const step = (time: number) => {
      begin ||= time;
      const delta = last ? Math.min(0.05, Math.max(0, (time - last) / 1000)) : 1 / 60;
      last = time;
      springStep(state.scale, scaleTarget, delta, 520, 0.72);
      // the check draws once the disc has started to grow; it retracts at once
      if (!checked || time - begin >= 60) springStep(state.dash, dashTarget, delta, 380, 0.9);
      const done =
        Math.abs(state.scale.position - scaleTarget) < 0.002 &&
        Math.abs(state.scale.velocity) < 0.02 &&
        Math.abs(state.dash.position - dashTarget) < 0.002 &&
        Math.abs(state.dash.velocity) < 0.02;
      if (done) {
        snap();
        state.frame = 0;
        return;
      }
      apply();
      state.frame = requestAnimationFrame(step);
    };
    state.frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(state.frame);
      state.frame = 0;
    };
  }, [checked, animate, size]);

  const stroke = 1.5;
  const radius = shape === "circle" ? size / 2 : Math.max(2, size * 0.25);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-slot="check-glyph"
      data-state={checked ? "checked" : "unchecked"}
      className={cn("shrink-0 overflow-visible", className)}
      {...props}
    >
      <rect
        x={stroke / 2}
        y={stroke / 2}
        width={size - stroke}
        height={size - stroke}
        rx={radius - stroke / 2}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        className={ring ? LABEL_COLOR_CLASS[ring].text : "text-muted-foreground/70"}
      />
      <rect ref={discRef} width={size} height={size} rx={radius} className="fill-lumesec" transform={discTransform(initial ? 1 : 0, size / 2)} />
      <path
        ref={checkRef}
        d={checkPath(size)}
        pathLength={1}
        fill="none"
        strokeWidth={clamp(size / 10, 1.4, 2.2)}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="1 1"
        className="stroke-lumesec-foreground"
        style={{ strokeDashoffset: initial ? 0 : 1 }}
      />
    </svg>
  );
}

/** Scale about the centre as an SVG matrix. */
const discTransform = (scale: number, centre: number) => {
  const offset = (centre - centre * scale).toFixed(3);
  return `matrix(${scale.toFixed(4)} 0 0 ${scale.toFixed(4)} ${offset} ${offset})`;
};

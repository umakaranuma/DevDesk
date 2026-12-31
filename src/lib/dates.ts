/**
 * Calendar rules. A "date" here is always a local calendar date string (YYYY-MM-DD) in the
 * user's time zone; event timestamps are stored in UTC and converted only at the edges.
 */
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { isRestHoliday } from "./holidays";

export const DEFAULT_TZ = "Asia/Colombo";

export function todayIn(tz: string, now: Date = new Date()): string {
  return formatInTimeZone(now, tz, "yyyy-MM-dd");
}

/** Noon UTC keeps calendar arithmetic clear of daylight-saving edges. */
function parse(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = parse(date);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(date: string): number {
  return parse(date).getUTCDay();
}

export function nextWorkingDay(date: string, workingDays: number[]): string {
  if (workingDays.length === 0) return addDays(date, 1);
  let next = addDays(date, 1);
  for (let i = 0; i < 14 && (!workingDays.includes(weekday(next)) || isRestHoliday(next)); i++) next = addDays(next, 1);
  return next;
}

export function weekRange(date: string, weekStart: number): { start: string; end: string } {
  const back = (weekday(date) - weekStart + 7) % 7;
  const start = addDays(date, -back);
  return { start, end: addDays(start, 6) };
}

export function monthRange(date: string): { start: string; end: string } {
  const d = parse(date);
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 12));
  const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12));
  return { start: iso(start), end: iso(end) };
}

export function addMonths(date: string, months: number): string {
  const d = parse(date);
  return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, 12)));
}

/** UTC instants bounding the local dates start..end inclusive. `to` is exclusive. */
export function utcRange(start: string, end: string, tz: string): { from: string; to: string } {
  return {
    from: fromZonedTime(`${start}T00:00:00`, tz).toISOString(),
    to: fromZonedTime(`${addDays(end, 1)}T00:00:00`, tz).toISOString(),
  };
}

export function localDateOf(timestamp: string, tz: string): string {
  return formatInTimeZone(new Date(timestamp), tz, "yyyy-MM-dd");
}

export function localTime(timestamp: string, tz: string): string {
  return formatInTimeZone(new Date(timestamp), tz, "HH:mm");
}

export function toLocalInput(timestamp: string | Date, tz: string): string {
  return formatInTimeZone(new Date(timestamp), tz, "yyyy-MM-dd'T'HH:mm");
}

export function fromLocalInput(value: string, tz: string): string {
  return fromZonedTime(value, tz).toISOString();
}

/** When to file finished work: today means now; an earlier day means the end of that working day. */
export function completionInstant(date: string, tz: string, now: Date = new Date()): string {
  return date >= todayIn(tz, now) ? now.toISOString() : fromLocalInput(`${date}T17:00`, tz);
}

/** The time shown in histories. Work recorded after the fact has no real clock time. */
export function eventTime(event: { occurred_at: string; after_data: Record<string, unknown> | null }, tz: string): string {
  return event.after_data?.backdated ? "—" : localTime(event.occurred_at, tz);
}

const WEEKDAYS =["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December",
];

export interface DateParts {
  weekday?: "short" | "long";
  day?: "numeric";
  month?: "short" | "long";
  year?: "numeric";
}

/**
 * Built by hand, not with Intl: the server and each browser ship different locale data
 * ("Wed 30 Dec" or "Wed, 30 Dec"), and that difference breaks hydration.
 */
export function formatDate(date: string, parts: DateParts = { day: "numeric", month: "short" }): string {
  const d = parse(date);
  const name = (full: string, style: "short" | "long") => (style === "short" ? full.slice(0, 3) : full);
  return [
    parts.weekday && name(WEEKDAYS[d.getUTCDay()], parts.weekday),
    parts.day && d.getUTCDate(),
    parts.month && name(MONTHS[d.getUTCMonth()], parts.month),
    parts.year && d.getUTCFullYear(),
  ].filter(Boolean).join(" ");
}

export function formatLongDate(date: string): string {
  return formatDate(date, { weekday: "long", day: "numeric", month: "long" });
}

export function relativeDate(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, 1)) return "Tomorrow";
  if (date === addDays(today, -1)) return "Yesterday";
  return formatDate(date, date.slice(0, 4) === today.slice(0, 4) ? undefined : { day: "numeric", month: "short", year: "numeric" });
}

export function formatMinutes(min: number | null | undefined): string {
  if (!min) return "0m";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(" ");
}

export function isOverdue(due: string | null, status: string, today: string): boolean {
  return !!due && due < today && status !== "completed" && status !== "cancelled";
}

type Dated = { status: string; schedule_date: string | null; completed_at: string | null; created_at: string };

/** The calendar files a task under the date chosen for it; one with no date, under the day it was finished. */
export function calendarDay(task: Pick<Dated, "schedule_date" | "completed_at">, tz: string): string | null {
  return task.schedule_date ?? (task.completed_at ? localDateOf(task.completed_at, tz) : null);
}

/** The chosen date of a task that was typed in after that day had passed, else null. */
export function lateEntryDay(task: Pick<Dated, "schedule_date" | "created_at">, tz: string): string | null {
  return task.schedule_date && localDateOf(task.created_at, tz) > task.schedule_date ? task.schedule_date : null;
}

/** Typed in late and stamped as finished when it was typed or ticked, not on its own day. */
export function doneOnWrongDay(task: Dated, tz: string): boolean {
  if (task.status !== "completed" || !task.completed_at || !lateEntryDay(task, tz)) return false;
  return localDateOf(task.completed_at, tz) >= localDateOf(task.created_at, tz);
}

"use client";
/** Month calendar that shows leave days. Every date stays selectable. */
import { ChevronLeft, ChevronRight, Coffee, Flag, MoonStar, TreePalm, type LucideIcon } from "lucide-react";
import { Popover } from "radix-ui";
import { useState, type ReactNode } from "react";
import { addDays, addMonths, formatDate, monthRange, nextWorkingDay, weekRange } from "@/lib/dates";
import { dayInfo, hasHolidaysFor, HOLIDAYS, type DayKind } from "@/lib/holidays";
import { useSession } from "./session";
import { Button, cx } from "./ui/kit";

export const DAY_ICON: Record<DayKind, LucideIcon> = { mercantile: TreePalm, poya: MoonStar, weekend: Coffee, public: Flag };
const DAY_TYPE: Record<DayKind, string> = { mercantile: "Mercantile holiday", poya: "Poya day", weekend: "Day off", public: "Public holiday" };

/** A small "Christmas · rest day" label for the date being viewed. */
export function LeaveBadge({ date }: { date: string }) {
  const { workspace } = useSession();
  const info = dayInfo(date, workspace.working_days);
  if (!info) return null;
  const Icon = DAY_ICON[info.kind];
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", info.leave ? "bg-rest-soft text-rest" : "bg-info-soft text-info")}>
      <Icon className="size-3.5" aria-hidden />
      {info.label} · {info.leave ? "rest day" : "public holiday"}
    </span>
  );
}

const REST_IDEAS = [
  "Step away from the screen for a while and stretch.",
  "Make a cup of tea and drink it without opening a new tab.",
  "Take a slow walk and look at something far away.",
  "Sleep a little longer. The code will still be here.",
  "Call someone you have been meaning to talk to.",
  "Read, cook or do nothing at all. It counts.",
];

/** A gentle note on My Day when today or a coming day is a rest day. */
export function RestDayCard({ date }: { date: string }) {
  const { today, workspace } = useSession();
  const info = dayInfo(date, workspace.working_days);
  if (!info?.leave || date < today) return null;
  const Icon = DAY_ICON[info.kind];
  const back = nextWorkingDay(date, workspace.working_days);
  return (
    <section aria-label="Rest day" className="mb-5 flex items-start gap-4 rounded-2xl bg-rest-soft px-5 py-4">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-surface text-rest">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-rest">{date === today ? "Today is a rest day" : "A rest day"} · {info.label}</h2>
        <p className="mt-0.5 text-sm">{REST_IDEAS[Number(date.slice(8)) % REST_IDEAS.length]}</p>
        <p className="mt-1 text-xs text-muted">Back to work on {formatDate(back, { weekday: "long", day: "numeric", month: "short" })}. You can still add work here if you need to.</p>
      </div>
    </section>
  );
}

/** The holidays of the month containing `date`, or a note that the year is not loaded. */
export function MonthHolidays({ date }: { date: string }) {
  const { workspace } = useSession();
  const month = date.slice(0, 7);
  const list = Object.keys(HOLIDAYS).filter((d) => d.startsWith(month));
  if (!hasHolidaysFor(date)) return <p className="text-xs text-subtle">Holiday dates for {date.slice(0, 4)} are not in DevDesk yet.</p>;
  if (!list.length) return <p className="text-xs text-subtle">No public holidays this month.</p>;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
      {list.map((d) => {
        const info = dayInfo(d, workspace.working_days)!;
        // A holiday on a Sunday is listed by what the holiday is, not as a day off.
        const Icon = DAY_ICON[info.kind];
        return (
          <li key={d} className="flex items-center gap-1.5 text-muted" title={DAY_TYPE[info.kind]}>
            <Icon className={cx("size-3.5 shrink-0", info.leave ? "text-rest" : "text-info")} aria-hidden />
            <b className={cx("font-semibold", info.leave ? "text-rest" : "text-info")}>{formatDate(d)}</b> {HOLIDAYS[d]}
            {!info.leave && <span className="text-subtle">(working day)</span>}
          </li>
        );
      })}
    </ul>
  );
}

export function DayPicker({ value, onChange, children }: { value: string; onChange: (date: string) => void; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} collisionPadding={8} className="z-[60] w-80 animate-rise rounded-2xl border border-line bg-surface p-3 shadow-pop">
          <Month value={value} onPick={(date) => { onChange(date); setOpen(false); }} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Month({ value, onPick }: { value: string; onPick: (date: string) => void }) {
  const { today, workspace } = useSession();
  const [anchor, setAnchor] = useState(value);
  const month = monthRange(anchor);
  const first = weekRange(month.start, workspace.week_start).start;
  const last = weekRange(month.end, workspace.week_start).end;
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);

  return (
    <>
      <div className="mb-2 flex items-center gap-1">
        <p className="mr-auto pl-1 text-sm font-semibold">{formatDate(month.start, { month: "long", year: "numeric" })}</p>
        <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => setAnchor(addMonths(anchor, -1))}><ChevronLeft className="size-4" /></Button>
        <Button size="sm" variant="ghost" onClick={() => onPick(today)}>Today</Button>
        <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => setAnchor(addMonths(anchor, 1))}><ChevronRight className="size-4" /></Button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {days.slice(0, 7).map((d) => (
          <span key={d} className="py-1 text-[11px] font-semibold text-subtle">{formatDate(d, { weekday: "short" }).slice(0, 2)}</span>
        ))}
        {days.map((day) => {
          const info = dayInfo(day, workspace.working_days);
          const selected = day === value;
          return (
            <button
              key={day}
              type="button"
              onClick={() => onPick(day)}
              title={info ? `${info.label} · ${info.leave ? "rest day" : "public holiday, working day"}` : undefined}
              aria-label={`${formatDate(day, { weekday: "long", day: "numeric", month: "long" })}${info ? `, ${info.label}, ${info.leave ? "rest day" : "public holiday"}` : ""}`}
              aria-current={selected ? "date" : undefined}
              className={cx(
                "h-9 rounded-lg text-sm tabular-nums transition",
                selected ? "bg-primary font-semibold text-on-primary"
                  : info?.kind === "mercantile" || info?.kind === "poya" ? "bg-rest-soft font-semibold text-rest hover:brightness-95"
                  : info?.leave ? "text-rest hover:bg-rest-soft"
                  : info ? "font-semibold text-info hover:bg-info-soft"
                  : "hover:bg-surface-2",
                !selected && day === today && "ring-1 ring-primary",
                (day < month.start || day > month.end) && "opacity-40",
              )}
            >
              {Number(day.slice(8))}
            </button>
          );
        })}
      </div>
      <div className="mt-3 border-t border-line pt-2">
        <MonthHolidays date={month.start} />
      </div>
    </>
  );
}

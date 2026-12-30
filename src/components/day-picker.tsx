"use client";
/** Month calendar that shows leave days. Every date stays selectable. */
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Popover } from "radix-ui";
import { useState, type ReactNode } from "react";
import { addDays, addMonths, formatDate, monthRange, weekRange } from "@/lib/dates";
import { dayOff, hasHolidaysFor, HOLIDAYS } from "@/lib/holidays";
import { useSession } from "./session";
import { Button, cx } from "./ui/kit";

/** A small "Poya · leave day" label for the date being viewed. */
export function LeaveBadge({ date }: { date: string }) {
  const { workspace } = useSession();
  const off = dayOff(date, workspace.working_days);
  if (!off) return null;
  return (
    <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", off.holiday ? "bg-danger-soft text-danger" : "bg-surface-2 text-muted")}>
      {off.label} · leave day
    </span>
  );
}

/** The holidays of the month containing `date`, or a note that the year is not loaded. */
export function MonthHolidays({ date }: { date: string }) {
  const month = date.slice(0, 7);
  const list = Object.entries(HOLIDAYS).filter(([d]) => d.startsWith(month));
  if (!hasHolidaysFor(date)) return <p className="text-xs text-subtle">Holiday dates for {date.slice(0, 4)} are not in DevDesk yet.</p>;
  if (!list.length) return <p className="text-xs text-subtle">No public holidays this month.</p>;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {list.map(([d, name]) => (
        <li key={d} className="text-muted"><b className="font-semibold text-danger">{formatDate(d)}</b> {name}</li>
      ))}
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
          const off = dayOff(day, workspace.working_days);
          const selected = day === value;
          return (
            <button
              key={day}
              type="button"
              onClick={() => onPick(day)}
              title={off ? `${off.label} · leave day` : undefined}
              aria-label={`${formatDate(day, { weekday: "long", day: "numeric", month: "long" })}${off ? `, ${off.label}, leave day` : ""}`}
              aria-current={selected ? "date" : undefined}
              className={cx(
                "h-9 rounded-lg text-sm tabular-nums transition",
                selected ? "bg-primary font-semibold text-on-primary"
                  : off?.holiday ? "bg-danger-soft font-semibold text-danger hover:brightness-95"
                  : off ? "text-danger hover:bg-surface-2"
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

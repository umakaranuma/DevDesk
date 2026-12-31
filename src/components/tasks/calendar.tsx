"use client";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { addDays, addMonths, calendarDay, completionInstant, doneOnWrongDay, formatDate, localDateOf, monthRange, weekRange } from "@/lib/dates";
import { useDbUpdateNeeded, useWrite } from "@/lib/data";
import { dayInfo } from "@/lib/holidays";
import { supabase } from "@/lib/supabase/client";
import type { TaskRow } from "@/lib/types";
import { DAY_ICON, MonthHolidays } from "../day-picker";
import { useSession } from "../session";
import { Button, Card, cx } from "../ui/kit";
import { useUI } from "../workspace-ui";

const KEPT_KEY = "devdesk-kept-done-dates";

/** Offers to correct finished work that was added for an earlier date but stamped as done later. */
function WrongDayNotice({ tasks }: { tasks: TaskRow[] }) {
  const { tz, userId } = useSession();
  const write = useWrite();
  const updateNeeded = useDbUpdateNeeded();
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState<string[]>(() => (typeof window === "undefined" ? [] : JSON.parse(localStorage.getItem(KEPT_KEY) ?? "[]")));
  const wrong = tasks
    .filter((t) => (t.assignee_id ?? t.owner_user_id) === userId && !kept.includes(t.id) && doneOnWrongDay(t, tz))
    .sort((a, b) => a.schedule_date!.localeCompare(b.schedule_date!));
  if (updateNeeded || !wrong.length) return null;

  const fix = async () => {
    setBusy(true);
    let saved = 0;
    for (const date of new Set(wrong.map((t) => t.schedule_date!))) {
      const ids = wrong.filter((t) => t.schedule_date === date).map((t) => t.id);
      const result = await write(supabase().from("tasks").update({ completed_at: completionInstant(date, tz) }).in("id", ids));
      if (!result.ok) break;
      saved += ids.length;
    }
    setBusy(false);
    if (saved) toast.success(`${saved} ${saved === 1 ? "task" : "tasks"} filed under the chosen date`);
  };
  const keep = () => {
    const next = [...kept, ...wrong.map((t) => t.id)];
    localStorage.setItem(KEPT_KEY, JSON.stringify(next));
    setKept(next);
  };

  return (
    <Card className="mb-4 p-4">
      <p className="text-sm font-semibold">
        {wrong.length === 1 ? "1 task you added for an earlier date is" : `${wrong.length} tasks you added for earlier dates are`} recorded as done later
      </p>
      <p className="mt-1 text-sm text-muted">Use each task’s own date as its done date, so My Day and reports match this calendar.</p>
      <ul className="scrollbar-thin mt-2 max-h-32 overflow-y-auto text-sm">
        {wrong.map((t) => (
          <li key={t.id} className="truncate">
            <b className="font-semibold">{formatDate(t.schedule_date!)}</b> {t.title}
            <span className="text-subtle"> · now done {formatDate(localDateOf(t.completed_at!, tz))}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="primary" busy={busy} onClick={fix}>Use their own dates</Button>
        <Button size="sm" variant="ghost" onClick={keep}>Keep as they are</Button>
      </div>
    </Card>
  );
}

/** Month view of the date chosen for each task, with deadlines marked separately. */
export function TaskCalendar({ tasks }: { tasks: TaskRow[] }) {
  const { today, tz, workspace } = useSession();
  const { openTask, openQuickAdd } = useUI();
  const [anchor, setAnchor] = useState(today);
  const [expanded, setExpanded] = useState<string | null>(null);
  const month = monthRange(anchor);
  const first = weekRange(month.start, workspace.week_start).start;
  const last = weekRange(month.end, workspace.week_start).end;
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);

  return (
    <>
    <WrongDayNotice tasks={tasks} />
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3">
        <h2 className="text-base font-semibold">{formatDate(month.start, { month: "long", year: "numeric" })}</h2>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => setAnchor(addMonths(anchor, -1))}><ChevronLeft className="size-4" /></Button>
          <Button size="sm" onClick={() => setAnchor(today)}>Today</Button>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => setAnchor(addMonths(anchor, 1))}><ChevronRight className="size-4" /></Button>
        </div>
      </div>
      <div className="scrollbar-thin overflow-x-auto">
        <div className="grid min-w-[640px] grid-cols-7 border-t border-line">
          {days.slice(0, 7).map((d) => (
            <div key={d} className="border-b border-line px-2 py-1.5 text-xs font-semibold uppercase text-subtle">{formatDate(d, { weekday: "short" })}</div>
          ))}
          {days.map((day) => {
            const scheduled = tasks.filter((t) => calendarDay(t, tz) === day);
            const due = tasks.filter((t) => t.due_date === day && t.schedule_date !== day && t.status !== "completed");
            const outside = day < month.start || day > month.end;
            const info = dayInfo(day, workspace.working_days);
            const Icon = info && DAY_ICON[info.kind];
            const holiday = info?.kind === "mercantile" || info?.kind === "poya";
            return (
              <div key={day} className={cx("group flex min-h-28 flex-col border-b border-r border-line p-1.5", holiday ? "bg-rest-soft" : info?.leave ? "bg-rest-soft/45" : outside && "bg-canvas", outside && "opacity-50")}>
                <div className="flex items-center justify-between">
                  <span className={cx("grid size-6 place-items-center rounded-full text-xs font-semibold", day === today ? "bg-primary text-on-primary" : info?.leave ? "text-rest" : "text-muted")}>
                    {Number(day.slice(8))}
                  </span>
                  <button
                    type="button"
                    aria-label={`Add a task on ${formatDate(day)}`}
                    onClick={() => openQuickAdd({ scheduleDate: day })}
                    className="rounded p-0.5 text-subtle opacity-0 hover:bg-surface-2 focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
                {info && Icon && (
                  <p className={cx("flex items-center gap-1 px-1 text-[11px] font-semibold", info.leave ? "text-rest" : "text-info")} title={info.leave ? `${info.label} · rest day` : `${info.label} · public holiday, working day`}>
                    <Icon className="size-3 shrink-0" aria-hidden />
                    <span className="truncate">{info.label}</span>
                  </p>
                )}
                <div className="mt-1 space-y-1">
                  {(expanded === day ? scheduled : scheduled.slice(0, 4)).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => openTask(t.id)}
                      title={t.completed_at ? `${t.title} · done ${formatDate(localDateOf(t.completed_at, tz))}` : t.title}
                      className={cx("block w-full truncate rounded-md bg-primary-soft px-1.5 py-0.5 text-left text-xs font-semibold text-primary", t.status === "completed" && "line-through opacity-60")}
                    >
                      {t.title}
                    </button>
                  ))}
                  {due.slice(0, 2).map((t) => (
                    <button key={t.id} type="button" onClick={() => openTask(t.id)} className="block w-full truncate rounded-md bg-warning-soft px-1.5 py-0.5 text-left text-xs font-semibold text-warning">
                      Due: {t.title}
                    </button>
                  ))}
                  {scheduled.length > 4 && (
                    <button type="button" onClick={() => setExpanded(expanded === day ? null : day)} className="rounded px-1 text-xs font-medium text-subtle hover:text-primary">
                      {expanded === day ? "Show less" : `+${scheduled.length - 4} more`}
                    </button>
                  )}
                </div>
                {holiday && !outside && !scheduled.length && !due.length && Icon && (
                  <div className="flex flex-1 flex-col items-center justify-center pb-2 text-rest">
                    <Icon className="size-6 opacity-70" aria-hidden />
                    <span className="mt-1 text-[11px] font-medium">Take a rest</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="px-4 py-3">
        <MonthHolidays date={month.start} />
      </div>
    </Card>
    </>
  );
}

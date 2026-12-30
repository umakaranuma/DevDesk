"use client";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { addDays, addMonths, formatDate, monthRange, weekRange } from "@/lib/dates";
import type { TaskRow } from "@/lib/types";
import { useSession } from "../session";
import { Button, Card, cx } from "../ui/kit";
import { useUI } from "../workspace-ui";

/** Month view of scheduled dates, with deadlines marked separately. */
export function TaskCalendar({ tasks }: { tasks: TaskRow[] }) {
  const { today, workspace } = useSession();
  const { openTask, openQuickAdd } = useUI();
  const [anchor, setAnchor] = useState(today);
  const month = monthRange(anchor);
  const first = weekRange(month.start, workspace.week_start).start;
  const last = weekRange(month.end, workspace.week_start).end;
  const days: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);

  return (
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
        <div className="grid min-w-[720px] grid-cols-7 border-t border-line">
          {days.slice(0, 7).map((d) => (
            <div key={d} className="border-b border-line px-2 py-1.5 text-xs font-semibold uppercase text-subtle">{formatDate(d, { weekday: "short" })}</div>
          ))}
          {days.map((day) => {
            const scheduled = tasks.filter((t) => t.schedule_date === day);
            const due = tasks.filter((t) => t.due_date === day && t.schedule_date !== day && t.status !== "completed");
            const outside = day < month.start || day > month.end;
            const working = workspace.working_days.includes(new Date(`${day}T12:00:00Z`).getUTCDay());
            return (
              <div key={day} className={cx("group min-h-28 border-b border-r border-line p-1.5", (outside || !working) && "bg-canvas", outside && "opacity-50")}>
                <div className="flex items-center justify-between">
                  <span className={cx("grid size-6 place-items-center rounded-full text-xs font-semibold", day === today ? "bg-primary text-on-primary" : "text-muted")}>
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
                <div className="mt-1 space-y-1">
                  {scheduled.slice(0, 4).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => openTask(t.id)}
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
                  {scheduled.length > 4 && <p className="px-1 text-xs text-subtle">+{scheduled.length - 4} more</p>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

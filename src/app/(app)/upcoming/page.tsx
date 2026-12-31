"use client";
import { CalendarDays, CalendarPlus, List, Plus } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { TaskCalendar } from "@/components/tasks/calendar";
import { sortByPriority, TaskRowItem } from "@/components/tasks/task-bits";
import { Button, Card, CardHeader, EmptyState, Input, Loadable, PageHeader, Segmented } from "@/components/ui/kit";
import { useUI } from "@/components/workspace-ui";
import { isOpen } from "@/lib/constants";
import { addDays, formatDate, nextWorkingDay, weekRange } from "@/lib/dates";
import { useTasks } from "@/lib/data";
import { dayInfo } from "@/lib/holidays";
import type { TaskRow } from "@/lib/types";

export default function UpcomingPage() {
  const { today, userId, workspace } = useSession();
  const { openQuickAdd, reschedule } = useUI();
  const tasks = useTasks();
  const [view, setView] = useState<"list" | "calendar">("list");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState("");

  const open = (tasks.data ?? []).filter((t) => (t.assignee_id ?? t.owner_user_id) === userId && isOpen(t.status) && t.status !== "inbox");
  const tomorrow = addDays(today, 1);
  const next = nextWorkingDay(today, workspace.working_days);
  const weekEnd = weekRange(today, workspace.week_start).end;
  const off = (date: string) => {
    const info = dayInfo(date, workspace.working_days);
    return info ? ` · ${info.label}${info.leave ? " (rest day)" : ""}` : "";
  };
  const dated = (test: (d: string) => boolean) =>
    sortByPriority(open.filter((t) => t.schedule_date && test(t.schedule_date))).sort((a, b) => a.schedule_date!.localeCompare(b.schedule_date!));

  const groups: { title: string; items: TaskRow[]; warn?: boolean }[] = [
    { title: "Overdue or carried over", items: sortByPriority(open.filter((t) => (t.schedule_date && t.schedule_date < today) || (t.due_date && t.due_date < today && !(t.schedule_date && t.schedule_date >= today)))), warn: true },
    { title: `Tomorrow · ${formatDate(tomorrow)}${off(tomorrow)}`, items: dated((d) => d === tomorrow) },
    ...(next !== tomorrow ? [{ title: `Next working day · ${formatDate(next)}`, items: dated((d) => d === next) }] : []),
    { title: "Later this week", items: dated((d) => d > tomorrow && d <= weekEnd && d !== next) },
    { title: "Later", items: dated((d) => d > weekEnd && d !== next && d !== tomorrow) },
    { title: "Unscheduled backlog", items: sortByPriority(open.filter((t) => !t.schedule_date && !(t.due_date && t.due_date < today))) },
  ].filter((g) => g.items.length);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const move = async (date: string | null) => {
    await reschedule([...selected], date);
    setSelected(new Set());
  };

  return (
    <>
      <PageHeader
        title="Upcoming work"
        subtitle="Schedule work without changing original deadlines."
        actions={<>
          <Segmented label="View" value={view} onChange={setView} options={[{ value: "list", label: "Groups", icon: List }, { value: "calendar", label: "Calendar", icon: CalendarDays }]} />
          <Button variant="primary" onClick={() => openQuickAdd({ scheduleDate: tomorrow })}><Plus className="size-4" /> New task</Button>
        </>}
      />

      {selected.size > 0 && (
        <div className="sticky top-[68px] z-20 mb-4 flex animate-rise flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary-soft px-4 py-2.5">
          <span className="text-sm font-semibold text-primary">{selected.size} selected</span>
          <Button size="sm" onClick={() => move(today)}>Today</Button>
          <Button size="sm" onClick={() => move(tomorrow)}>Tomorrow</Button>
          {next !== tomorrow && <Button size="sm" onClick={() => move(next)}>Next working day</Button>}
          <Input type="date" value={target} onChange={(e) => setTarget(e.target.value)} className="!h-9 w-40" aria-label="Move to date" />
          <Button size="sm" variant="primary" disabled={!target} onClick={() => move(target)}>Move</Button>
          <Button size="sm" variant="ghost" onClick={() => move(null)}>Unschedule</Button>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>Clear</Button>
        </div>
      )}

      <Loadable queries={[tasks]}>
        {view === "calendar" ? (
          <TaskCalendar tasks={tasks.data ?? []} />
        ) : groups.length ? (
          <div className="space-y-4">
            {groups.map((group) => (
              <Card key={group.title} className={group.warn ? "border-warning/40" : undefined}>
                <CardHeader title={group.title} count={group.items.length} />
                <ul className="p-2">
                  {group.items.map((task) => (
                    <TaskRowItem
                      key={task.id}
                      task={task}
                      showSchedule
                      leading={
                        <input type="checkbox" checked={selected.has(task.id)} onChange={() => toggle(task.id)} aria-label={`Select ${task.ref}`} className="size-4 shrink-0 accent-[var(--primary)]" />
                      }
                      actions={
                        <label className="relative grid size-8 cursor-pointer place-items-center rounded-md text-subtle hover:bg-primary-soft hover:text-primary" title="Reschedule">
                          <CalendarPlus className="size-4" />
                          <input
                            type="date"
                            aria-label={`Reschedule ${task.ref}`}
                            value={task.schedule_date ?? ""}
                            onClick={(e) => e.currentTarget.showPicker?.()}
                            onChange={(e) => reschedule([task.id], e.target.value || null)}
                            className="absolute inset-0 cursor-pointer opacity-0"
                          />
                        </label>
                      }
                    />
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState icon={CalendarDays} title="No upcoming work" description="Plan ahead so tomorrow starts clean." action={<Button variant="primary" onClick={() => openQuickAdd({ scheduleDate: tomorrow })}>Schedule a task</Button>} />
          </Card>
        )}
      </Loadable>
    </>
  );
}

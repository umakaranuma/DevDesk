"use client";
import {
  ArrowRight, BarChart3, CalendarCheck, CheckCircle2, ChevronLeft, ChevronRight, CircleDot, ClipboardCheck,
  History, ListTodo, NotebookPen, OctagonAlert, Plus, Star, Sunrise, Zap,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/session";
import { PriorityBadge, sortByPriority, TaskRowItem } from "@/components/tasks/task-bits";
import { Button, Card, CardHeader, cx, EmptyState, Input, Loadable, ProgressRing, StatCard, Textarea } from "@/components/ui/kit";
import { Modal } from "@/components/ui/overlay";
import { useUI } from "@/components/workspace-ui";
import { isOpen } from "@/lib/constants";
import { addDays, formatDate, formatLongDate, formatMinutes, localDateOf, localTime, nextWorkingDay, relativeDate, utcRange } from "@/lib/dates";
import { useActivities, useDayPlan, useRefresh, useTasks, useWrite, friendlyError } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { TaskRow } from "@/lib/types";

export default function TodayPage() {
  const session = useSession();
  const { today, tz, userId, workspace, profile, capacity } = session;
  const [date, setDate] = useState(today);
  const [reviewing, setReviewing] = useState(false);
  const { openQuickAdd, openActivity, reschedule } = useUI();
  const write = useWrite();
  const tasks = useTasks();
  const plan = useDayPlan(date);
  const nextDay = nextWorkingDay(date, workspace.working_days);
  const nextPlan = useDayPlan(nextDay);
  const range = utcRange(date, date, tz);
  const activity = useActivities(range.from, range.to);

  const mine = (tasks.data ?? []).filter((t) => (t.assignee_id ?? t.owner_user_id) === userId);
  const byId = new Map((tasks.data ?? []).map((t) => [t.id, t]));
  const entries = (plan.data?.entries ?? []).filter((e) => !e.removed_at).sort((a, b) => a.position - b.position);
  const focus = entries.filter((e) => e.is_focus).map((e) => byId.get(e.task_id)).filter((t): t is TaskRow => !!t);
  const planned = new Set(entries.map((e) => e.task_id));

  const dayTasks = mine.filter(
    (t) => t.schedule_date === date || planned.has(t.id) || (t.completed_at && localDateOf(t.completed_at, tz) === date),
  );
  const rest = sortByPriority(dayTasks.filter((t) => !focus.some((f) => f.id === t.id)));
  const groups = [
    { label: "Active", items: rest.filter((t) => t.status === "in_progress" || t.status === "testing") },
    { label: "Scheduled", items: rest.filter((t) => ["inbox", "backlog", "planned", "on_hold"].includes(t.status)) },
    { label: "Blocked", items: rest.filter((t) => t.status === "blocked") },
    { label: "Completed", items: rest.filter((t) => t.status === "completed" || t.status === "cancelled") },
  ].filter((g) => g.items.length);

  const completed = dayTasks.filter((t) => t.status === "completed");
  const active = dayTasks.filter((t) => t.status === "in_progress" || t.status === "testing");
  const blockers = mine.filter((t) => t.status === "blocked").sort((a, b) => (a.followup_date ?? "9999").localeCompare(b.followup_date ?? "9999"));
  const carried = date === today ? sortByPriority(mine.filter((t) => t.schedule_date && t.schedule_date < today && isOpen(t.status) && !planned.has(t.id))) : [];
  const tomorrow = sortByPriority(mine.filter((t) => t.schedule_date === nextDay && isOpen(t.status)));
  const countable = dayTasks.filter((t) => t.status !== "cancelled");
  const progress = countable.length ? completed.length / countable.length : 0;
  const estimated = countable.filter(isOpenTask).reduce((s, t) => s + (t.estimate_min ?? 0), 0);
  const unestimated = countable.filter((t) => isOpen(t.status) && !t.estimate_min).length;

  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => setHour(Number(localTime(new Date().toISOString(), tz).slice(0, 2))), [tz]);
  const greeting = hour === null ? "Hello" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  useEffect(() => {
    document.title = "My Day · DevDesk";
  }, []);

  const toggleFocus = (task: TaskRow) =>
    write(supabase().rpc("set_task_focus", { p_task: task.id, p_date: date, p_focus: !focus.some((f) => f.id === task.id) }));

  const moveFocus = async (index: number, by: -1 | 1) => {
    const ids = focus.map((t) => t.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await write(supabase().rpc("reorder_focus", { p_date: date, p_task_ids: ids }));
  };

  const row = (task: TaskRow) => (
    <TaskRowItem key={task.id} task={task} isFocus={focus.some((f) => f.id === task.id)} onToggleFocus={() => toggleFocus(task)} />
  );

  return (
    <>
      <div className="relative mb-5 overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 p-5 text-white shadow-xl shadow-indigo-500/20 sm:p-6">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 right-40 size-64 rounded-full bg-fuchsia-400/20 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <ProgressRing value={progress} size={84}>
            <span className="text-lg font-extrabold tabular-nums">{Math.round(progress * 100)}%</span>
          </ProgressRing>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-indigo-100">{greeting}, {profile.display_name.split(" ")[0]}</p>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">My Day</h1>
            <div className="mt-1 flex items-center gap-1">
              <button type="button" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))} className="rounded-md p-1 hover:bg-white/15"><ChevronLeft className="size-4" /></button>
              <label className="relative cursor-pointer whitespace-nowrap rounded-md px-1.5 text-sm font-semibold hover:bg-white/15">
                <span className="sm:hidden">{formatDate(date, { weekday: "short", day: "numeric", month: "short" })}</span>
                <span className="hidden sm:inline">{formatLongDate(date)}</span>
                <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Choose date" />
              </label>
              <button type="button" aria-label="Next day" onClick={() => setDate(addDays(date, 1))} className="rounded-md p-1 hover:bg-white/15"><ChevronRight className="size-4" /></button>
              {date !== today && <button type="button" onClick={() => setDate(today)} className="ml-2 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold hover:bg-white/25">Back to today</button>}
              {plan.data?.review_status === "reviewed" && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-400/25 px-2.5 py-0.5 text-xs font-bold"><CheckCircle2 className="size-3" /> Reviewed</span>}
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button onClick={() => setReviewing(true)} className="!border-transparent !bg-white !text-indigo-700 hover:!bg-indigo-50"><ClipboardCheck className="size-4" /> Review day</Button>
            <Link href={`/reports?type=daily&date=${date}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/30 px-4 text-sm font-medium hover:bg-white/15">
              <BarChart3 className="size-4" /> Generate summary
            </Link>
          </div>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Scheduled" value={countable.length} icon={ListTodo} hint={estimated ? `${formatMinutes(estimated)} left of ${formatMinutes(capacity)} capacity${unestimated ? ` · ${unestimated} unestimated` : ""}` : "For this day"} />
        <StatCard label="Completed" value={completed.length} icon={CheckCircle2} tone="success" hint={`${Math.round(progress * 100)}% complete`} />
        <StatCard label="In progress" value={active.length} icon={CircleDot} tone="info" hint="Active work" />
        <StatCard label="Blocked" value={blockers.length} icon={OctagonAlert} tone="warning" hint={blockers.length ? "Needs follow-up" : "Nothing blocked"} />
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Loadable queries={[tasks, plan]}>
            <Card>
              <CardHeader title="Focus tasks" icon={Star} count={focus.length} action={<span className="text-xs text-subtle">Up to 3</span>} />
              <div className="p-2">
                {focus.length ? (
                  <ol>
                    {focus.map((task, i) => (
                      <TaskRowItem
                        key={task.id}
                        task={task}
                        isFocus
                        onToggleFocus={() => toggleFocus(task)}
                        actions={focus.length > 1 && (
                          <span className="flex flex-col opacity-0 focus-within:opacity-100 group-hover:opacity-100">
                            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => moveFocus(i, -1)} className="px-1 text-[10px] text-subtle disabled:opacity-20">▲</button>
                            <button type="button" aria-label="Move down" disabled={i === focus.length - 1} onClick={() => moveFocus(i, 1)} className="px-1 text-[10px] text-subtle disabled:opacity-20">▼</button>
                          </span>
                        )}
                      />
                    ))}
                  </ol>
                ) : (
                  <p className="px-3 py-4 text-sm text-subtle">Pick up to three tasks that matter most: use the <Star className="inline size-3.5" /> on any task below.</p>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader
                title={date === today ? "Today’s tasks" : "Tasks for this day"}
                icon={CalendarCheck}
                count={rest.length}
                action={<Button size="sm" variant="soft" onClick={() => openQuickAdd({ scheduleDate: date })}><Plus className="size-4" /> Add task</Button>}
              />
              <div className="p-2">
                {groups.map((group) => (
                  <div key={group.label}>
                    <p className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-subtle">{group.label}</p>
                    <ul>{group.items.map(row)}</ul>
                  </div>
                ))}
                {!dayTasks.length && (
                  <EmptyState
                    icon={Sunrise}
                    title="Plan your day"
                    description="Nothing is scheduled yet. Add a task, or pull work in from your backlog."
                    action={<>
                      <Button variant="primary" onClick={() => openQuickAdd({ scheduleDate: date })}><Plus className="size-4" /> Add a task</Button>
                      <Link href="/upcoming" className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm font-medium">Open Upcoming</Link>
                    </>}
                  />
                )}
              </div>
            </Card>

            {carried.length > 0 && (
              <Card className="border-warning/30">
                <CardHeader
                  title="Unfinished from earlier"
                  icon={History}
                  count={carried.length}
                  action={<Button size="sm" onClick={() => reschedule(carried.map((t) => t.id), today)}>Move all to today</Button>}
                />
                <ul className="p-2">
                  {carried.map((task) => (
                    <TaskRowItem key={task.id} task={task} showSchedule actions={<Button size="sm" variant="ghost" onClick={() => reschedule([task.id], today)}>Today</Button>} />
                  ))}
                </ul>
              </Card>
            )}
          </Loadable>
        </div>

        <aside className="space-y-5">
          <QuickCapture date={date} />

          <Card>
            <CardHeader title="Blockers & follow-ups" icon={OctagonAlert} count={blockers.length} />
            <ul className="space-y-2 p-3">
              {blockers.map((t) => <BlockerItem key={t.id} task={t} today={today} />)}
              {!blockers.length && <li className="px-1 pb-1 text-sm text-subtle">No blockers. Keep going.</li>}
            </ul>
          </Card>

          <Card>
            <CardHeader title={nextDay === addDays(date, 1) ? "Tomorrow’s plan" : `Plan for ${formatDate(nextDay, { weekday: "long" })}`} icon={Sunrise} count={tomorrow.length} />
            <ul className="px-4 pb-2">
              {tomorrow.slice(0, 6).map((t) => <NextItem key={t.id} task={t} />)}
              {!tomorrow.length && <li className="py-2 text-sm text-subtle">Nothing planned yet.</li>}
            </ul>
            <div className="flex items-center justify-between border-t border-line px-4 py-2.5">
              <button type="button" onClick={() => openQuickAdd({ scheduleDate: nextDay })} className="text-sm font-semibold text-primary">+ Plan a task</button>
              <Link href="/upcoming" className="flex items-center gap-1 text-sm font-semibold text-primary">Upcoming <ArrowRight className="size-4" /></Link>
            </div>
            {nextPlan.error && <p className="px-4 pb-2 text-xs text-danger">Could not load the plan.</p>}
          </Card>

          <Card>
            <CardHeader title="Activity" icon={NotebookPen} action={<Button size="sm" variant="ghost" onClick={() => openActivity()}><Plus className="size-4" /> Log</Button>} />
            <ol className="space-y-3 px-4 pb-4">
              {activity.data?.slice(0, 6).map((a) => (
                <li key={a.id} className="flex gap-3 text-sm">
                  <span className="w-11 shrink-0 text-xs font-semibold tabular-nums text-subtle">{localTime(a.occurred_at, tz)}</span>
                  <span className="min-w-0 flex-1 leading-snug">{a.title}</span>
                </li>
              ))}
              {activity.data?.length === 0 && <li className="text-sm text-subtle">Nothing recorded yet.</li>}
            </ol>
            <Link href="/journal" className="flex items-center gap-1 border-t border-line px-4 py-2.5 text-sm font-semibold text-primary">Open journal <ArrowRight className="size-4" /></Link>
          </Card>
        </aside>
      </div>

      {reviewing && (
        <ReviewDay
          date={date}
          nextDay={nextDay}
          completed={completed}
          remaining={dayTasks.filter((t) => isOpen(t.status))}
          blockers={blockers}
          journalCount={activity.data?.length ?? 0}
          existingNotes={plan.data?.notes ?? ""}
          onClose={() => setReviewing(false)}
        />
      )}
      <span className="sr-only">{relativeDate(date, today)}</span>
    </>
  );
}

const isOpenTask = (t: TaskRow) => isOpen(t.status);

function BlockerItem({ task, today }: { task: TaskRow; today: string }) {
  const { openTask } = useUI();
  const late = task.followup_date && task.followup_date <= today;
  return (
    <li>
      <button type="button" onClick={() => openTask(task.id)} className="w-full rounded-lg bg-warning-soft/60 px-3 py-2 text-left hover:bg-warning-soft">
        <span className="block truncate text-sm font-semibold">{task.title}</span>
        <span className="block truncate text-xs text-muted">{task.blocked_reason}</span>
        {task.followup_date && (
          <span className={cx("mt-0.5 block text-xs font-bold", late ? "text-danger" : "text-warning")}>
            Follow up {relativeDate(task.followup_date, today).toLowerCase()}
          </span>
        )}
      </button>
    </li>
  );
}

function NextItem({ task }: { task: TaskRow }) {
  const { openTask } = useUI();
  return (
    <li className="border-b border-line last:border-0">
      <button type="button" onClick={() => openTask(task.id)} className="flex w-full items-center gap-2 py-2 text-left">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{task.title}</span>
        <PriorityBadge priority={task.priority} />
      </button>
    </li>
  );
}

function QuickCapture({ date }: { date: string }) {
  const { workspace } = useSession();
  const { openQuickAdd, openActivity, openTask } = useUI();
  const refresh = useRefresh();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return openQuickAdd({ scheduleDate: date });
    setBusy(true);
    const id = crypto.randomUUID();
    const { error } = await supabase().from("tasks").insert({ id, workspace_id: workspace.id, title: title.trim(), schedule_date: date, status: "planned" });
    setBusy(false);
    if (error) return toast.error(`Not saved. ${friendlyError(error)}`);
    setTitle("");
    toast.success("Added to your day", { action: { label: "Open", onClick: () => openTask(id) } });
    await refresh();
  };

  return (
    <Card>
      <CardHeader title="Quick capture" icon={Zap} />
      <form onSubmit={add} className="space-y-2.5 p-4 pt-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What are you working on?" maxLength={300} aria-label="Quick capture" />
        <div className="grid grid-cols-2 gap-2">
          <Button type="submit" variant="primary" busy={busy}>Add task</Button>
          <Button onClick={() => { openActivity({ title }); setTitle(""); }}>Log activity</Button>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 text-xs font-semibold text-primary">
          <button type="button" onClick={() => openQuickAdd({ title, type: "bug", scheduleDate: date })}>+ Issue</button>
          <button type="button" onClick={() => openQuickAdd({ title, status: "inbox" })}>+ Unexpected request</button>
          <Link href="/requirements?new=1">+ Management request</Link>
          <Link href="/documents?new=1">+ Note</Link>
        </div>
      </form>
    </Card>
  );
}

function ReviewDay({ date, nextDay, completed, remaining, blockers, journalCount, existingNotes, onClose }: {
  date: string;
  nextDay: string;
  completed: TaskRow[];
  remaining: TaskRow[];
  blockers: TaskRow[];
  journalCount: number;
  existingNotes: string;
  onClose: () => void;
}) {
  const { workspace } = useSession();
  const write = useWrite();
  const [move, setMove] = useState(() => new Set(remaining.filter((t) => t.status !== "blocked").map((t) => t.id)));
  const [notes, setNotes] = useState(existingNotes);
  const [busy, setBusy] = useState(false);

  const close = async () => {
    setBusy(true);
    if (move.size) {
      const moved = await write(supabase().from("tasks").update({ schedule_date: nextDay }).in("id", [...move]));
      if (!moved.ok) return setBusy(false);
    }
    const result = await write(supabase().rpc("close_day", { p_workspace: workspace.id, p_date: date, p_notes: notes }), "Day reviewed");
    setBusy(false);
    if (result.ok) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Review your day"
      description={formatLongDate(date)}
      footer={<>
        <Link href={`/reports?type=daily&date=${date}`} className="mr-auto self-center text-sm font-semibold text-primary">Open daily report →</Link>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" busy={busy} onClick={close}>Close day</Button>
      </>}
    >
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[["Completed", completed.length], ["Remaining", remaining.length], ["Journal entries", journalCount]].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-surface-2 py-3">
              <p className="text-2xl font-extrabold">{value}</p>
              <p className="text-xs text-subtle">{label}</p>
            </div>
          ))}
        </div>
        {remaining.length > 0 && (
          <fieldset>
            <legend className="mb-1 font-bold">Move to {formatLongDate(nextDay)}</legend>
            {remaining.map((t) => (
              <label key={t.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-2">
                <input
                  type="checkbox"
                  checked={move.has(t.id)}
                  onChange={() => setMove((s) => { const n = new Set(s); if (!n.delete(t.id)) n.add(t.id); return n; })}
                  className="size-4 accent-[var(--primary)]"
                />
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                {t.status === "blocked" && <span className="text-xs font-semibold text-warning">Blocked</span>}
              </label>
            ))}
          </fieldset>
        )}
        {blockers.length > 0 && (
          <p className="rounded-lg bg-warning-soft px-3 py-2 font-medium text-warning">
            {blockers.length} blocker{blockers.length > 1 ? "s" : ""} still open: {blockers.map((b) => b.ref).join(", ")}
          </p>
        )}
        <label className="block">
          <span className="mb-1 block font-bold">Notes for the day</span>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything worth remembering tomorrow?" />
        </label>
      </div>
    </Modal>
  );
}

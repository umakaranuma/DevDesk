"use client";
import {
  ArrowRight, BarChart3, Bug, CalendarCheck, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, History, NotebookPen, OctagonAlert, Plus, SlidersHorizontal, Star, StickyNote, Sunrise,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DayPicker, LeaveBadge, RestDayCard } from "@/components/day-picker";
import { NoteComposer, NoteItem, sortNotes } from "@/components/notes";
import { useSession } from "@/components/session";
import { PriorityBadge, sortByPriority, TaskRowItem } from "@/components/tasks/task-bits";
import { Button, Card, CardHeader, cx, EmptyState, Input, Loadable, ProgressBar, Segmented, Select, Textarea } from "@/components/ui/kit";
import { Modal } from "@/components/ui/overlay";
import { useUI } from "@/components/workspace-ui";
import { isOpen, projectColor } from "@/lib/constants";
import { addDays, completionInstant, eventTime, formatDate, formatLongDate, formatMinutes, localDateOf, localTime, nextWorkingDay, relativeDate, utcRange } from "@/lib/dates";
import { friendlyError, useActivities, useDayNotes, useDayPlan, useDbUpdateNeeded, useMyProjects, useRefresh, useTasks, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { TaskRow } from "@/lib/types";

const GROUP_KEY = "devdesk-day-group";
type Grouping = "status" | "project";

export default function TodayPage() {
  const session = useSession();
  const { today, tz, userId, workspace, profile, capacity } = session;
  const [date, setDate] = useState(today);
  const [grouping, setGrouping] = useState<Grouping>("status");
  const [reviewing, setReviewing] = useState(false);
  const [fixing, setFixing] = useState(false);
  const { openQuickAdd, openActivity, reschedule } = useUI();
  const write = useWrite();
  const tasks = useTasks();
  const plan = useDayPlan(date);
  const notes = useDayNotes();
  const updateNeeded = useDbUpdateNeeded();
  const { visible } = useMyProjects();
  const nextDay = nextWorkingDay(date, workspace.working_days);
  const nextPlan = useDayPlan(nextDay);
  const range = utcRange(date, date, tz);
  const activity = useActivities(range.from, range.to);
  const past = date < today;

  const mine = (tasks.data ?? []).filter((t) => (t.assignee_id ?? t.owner_user_id) === userId);
  const byId = new Map((tasks.data ?? []).map((t) => [t.id, t]));
  const entries = (plan.data?.entries ?? []).filter((e) => !e.removed_at).sort((a, b) => a.position - b.position);
  const planned = new Set(entries.map((e) => e.task_id));

  // Finished work belongs to the day it was finished; unfinished work to the day it is planned for.
  const dayTasks = mine.filter((t) =>
    t.status === "completed" && t.completed_at
      ? localDateOf(t.completed_at, tz) === date
      : t.schedule_date === date || planned.has(t.id),
  );
  const focus = entries
    .filter((e) => e.is_focus)
    .map((e) => byId.get(e.task_id))
    .filter((t): t is TaskRow => !!t && dayTasks.some((d) => d.id === t.id));
  const rest = sortByPriority(dayTasks.filter((t) => !focus.some((f) => f.id === t.id)));
  const byStatus = [
    { key: "active", label: "In progress", color: undefined as string | undefined, items: rest.filter((t) => t.status === "in_progress" || t.status === "testing") },
    { key: "todo", label: "To do", color: undefined, items: rest.filter((t) => ["inbox", "backlog", "planned", "on_hold"].includes(t.status)) },
    { key: "blocked", label: "Blocked", color: undefined, items: rest.filter((t) => t.status === "blocked") },
    { key: "done", label: "Done", color: undefined, items: rest.filter((t) => t.status === "completed" || t.status === "cancelled") },
  ];
  const openFirst = [...rest].sort((a, b) => Number(!isOpen(a.status)) - Number(!isOpen(b.status)));
  const byProject = [
    ...visible.map((p) => ({ key: p.id, label: p.name, color: projectColor(p.color) as string | undefined, items: openFirst.filter((t) => t.project_id === p.id) })),
    { key: "none", label: "No project", color: undefined, items: openFirst.filter((t) => !visible.some((p) => p.id === t.project_id)) },
  ];
  const groups = (grouping === "project" ? byProject : byStatus).filter((g) => g.items.length);

  const completed = dayTasks.filter((t) => t.status === "completed");
  const active = dayTasks.filter((t) => t.status === "in_progress" || t.status === "testing");
  const blockers = mine.filter((t) => t.status === "blocked").sort((a, b) => (a.followup_date ?? "9999").localeCompare(b.followup_date ?? "9999"));
  const carried = date === today ? sortByPriority(mine.filter((t) => t.schedule_date && t.schedule_date < today && isOpen(t.status) && !planned.has(t.id))) : [];
  const tomorrow = sortByPriority(mine.filter((t) => t.schedule_date === nextDay && isOpen(t.status)));
  const countable = dayTasks.filter((t) => t.status !== "cancelled");
  const progress = countable.length ? completed.length / countable.length : 0;
  const estimated = countable.filter((t) => isOpen(t.status)).reduce((s, t) => s + (t.estimate_min ?? 0), 0);
  const dayNotes = sortNotes((notes.data ?? []).filter((n) => n.note_date === date));

  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => setHour(Number(localTime(new Date().toISOString(), tz).slice(0, 2))), [tz]);
  const greeting = hour === null ? "Hello" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  useEffect(() => {
    document.title = "My Day · DevDesk";
    setGrouping(localStorage.getItem(GROUP_KEY) === "project" ? "project" : "status");
  }, []);

  const regroup = (value: Grouping) => {
    setGrouping(value);
    localStorage.setItem(GROUP_KEY, value);
  };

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
    <TaskRowItem
      key={task.id}
      task={task}
      completeOn={past ? date : undefined}
      isFocus={focus.some((f) => f.id === task.id)}
      onToggleFocus={() => toggleFocus(task)}
    />
  );

  return (
    <>
      <div className="mb-5 rounded-2xl border border-line bg-gradient-to-br from-primary-soft via-surface to-surface p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted">{greeting}, {profile.display_name.split(" ")[0]}</p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{date === today ? "My Day" : relativeDate(date, today)}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-1 text-muted">
              <button type="button" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))} className="rounded-md p-1 hover:bg-surface-2 hover:text-ink"><ChevronLeft className="size-4" /></button>
              <DayPicker value={date} onChange={setDate}>
                <button type="button" aria-label="Choose date" className="whitespace-nowrap rounded-md px-1.5 text-sm font-medium hover:bg-surface-2 hover:text-ink">
                  <span className="sm:hidden">{formatDate(date, { weekday: "short", day: "numeric", month: "short" })}</span>
                  <span className="hidden sm:inline">{formatLongDate(date)}</span>
                </button>
              </DayPicker>
              <button type="button" aria-label="Next day" onClick={() => setDate(addDays(date, 1))} className="rounded-md p-1 hover:bg-surface-2 hover:text-ink"><ChevronRight className="size-4" /></button>
              <span className="ml-1"><LeaveBadge date={date} /></span>
              {date !== today && <button type="button" onClick={() => setDate(today)} className="ml-2 rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">Back to today</button>}
              {plan.data?.review_status === "reviewed" && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success"><CheckCircle2 className="size-3" /> Reviewed</span>}
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button variant="primary" onClick={() => setReviewing(true)}><ClipboardCheck className="size-4" /> Review day</Button>
            <Link href={`/reports?type=daily&date=${date}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2">
              <BarChart3 className="size-4" /> Summary
            </Link>
          </div>
        </div>
        <div className="mt-4">
          <ProgressBar value={progress} />
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            <span><b className="font-semibold text-ink">{completed.length}</b> of {countable.length} done</span>
            {active.length > 0 && <span><b className="font-semibold text-ink">{active.length}</b> in progress</span>}
            {blockers.length > 0 && <span className="text-warning"><b className="font-semibold">{blockers.length}</b> blocked</span>}
            {estimated > 0 && <span>{formatMinutes(estimated)} planned of {formatMinutes(capacity)}</span>}
          </p>
        </div>
      </div>

      <RestDayCard date={date} />

      {past && (
        <p className="mb-4 rounded-xl bg-info-soft px-4 py-2.5 text-sm text-info">
          This day has passed. Anything you add or tick off here is recorded as finished on {formatLongDate(date)}.
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Loadable queries={[tasks, plan]}>
            {focus.length > 0 && (
              <Card>
                <CardHeader title="Focus" icon={Star} count={focus.length} action={<span className="text-xs text-subtle">Up to 3</span>} />
                <ol className="p-2">
                  {focus.map((task, i) => (
                    <TaskRowItem
                      key={task.id}
                      task={task}
                      completeOn={past ? date : undefined}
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
              </Card>
            )}

            <Card>
              <CardHeader
                title={date === today ? "Tasks" : past ? "What happened this day" : "Planned for this day"}
                icon={CalendarCheck}
                count={dayTasks.length}
                action={<Segmented label="Group tasks by" value={grouping} onChange={regroup} options={[{ value: "status", label: "Status" }, { value: "project", label: "Project" }]} />}
              />
              <AddRow key={date} date={date} past={past} />
              <div className="p-2">
                {groups.map((group) => (
                  <div key={group.key}>
                    <p className="flex items-center gap-2 px-3 pt-3 pb-1 text-xs font-semibold text-subtle">
                      {group.color && <span className="size-2 rounded-[3px]" style={{ background: group.color }} />}
                      {group.label} <span className="font-normal">{group.items.length}</span>
                    </p>
                    <ul>{group.items.map(row)}</ul>
                  </div>
                ))}
                {!dayTasks.length && (
                  <EmptyState
                    icon={Sunrise}
                    title={past ? "Nothing recorded for this day" : "A clear day"}
                    description={past ? "If you worked on something, add it above." : "Add one small thing to start with, or pull work in from your backlog."}
                    action={!past && <Link href="/upcoming" className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm font-medium">Open Upcoming</Link>}
                  />
                )}
              </div>
              {completed.length > 0 && !updateNeeded && (
                <div className="border-t border-line px-5 py-2.5">
                  <button type="button" onClick={() => setFixing(true)} className="text-xs font-medium text-subtle hover:text-primary">
                    Finished some of these on another day? Change their date
                  </button>
                </div>
              )}
            </Card>

            {carried.length > 0 && (
              <Card>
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
          {!updateNeeded && (
            <Card>
              <CardHeader
                title={date === today ? "Today’s notes" : "Notes for this day"}
                icon={StickyNote}
                count={dayNotes.length || undefined}
                action={<Link href={`/notes?date=${date}`} className="text-xs font-semibold text-primary">All notes</Link>}
              />
              <div className="space-y-2 p-3">
                {dayNotes.length > 0 && <ul className="space-y-2">{dayNotes.map((n) => <NoteItem key={n.id} note={n} />)}</ul>}
                <NoteComposer key={date} date={date} rows={2} placeholder="Something important to remember…" />
              </div>
            </Card>
          )}

          {!past && blockers.length > 0 && (
            <Card>
              <CardHeader title="Blockers & follow-ups" icon={OctagonAlert} count={blockers.length} />
              <ul className="space-y-2 p-3">
                {blockers.map((t) => <BlockerItem key={t.id} task={t} today={today} />)}
              </ul>
            </Card>
          )}

          {!past && <Card>
            <CardHeader title={nextDay === addDays(date, 1) ? "Next day" : `Plan for ${formatDate(nextDay, { weekday: "long" })}`} icon={Sunrise} count={tomorrow.length} />
            <ul className="px-4 pb-2">
              {tomorrow.slice(0, 6).map((t) => <NextItem key={t.id} task={t} />)}
              {!tomorrow.length && <li className="py-2 text-sm text-subtle">Nothing planned yet.</li>}
            </ul>
            <div className="flex items-center justify-between border-t border-line px-4 py-2.5">
              <button type="button" onClick={() => openQuickAdd({ scheduleDate: nextDay })} className="text-sm font-semibold text-primary">+ Plan a task</button>
              <Link href="/upcoming" className="flex items-center gap-1 text-sm font-semibold text-primary">Upcoming <ArrowRight className="size-4" /></Link>
            </div>
            {nextPlan.error && <p className="px-4 pb-2 text-xs text-danger">Could not load the plan.</p>}
          </Card>}

          <Card>
            <CardHeader title="Activity" icon={NotebookPen} action={<Button size="sm" variant="ghost" onClick={() => openActivity()}><Plus className="size-4" /> Log</Button>} />
            <ol className="space-y-3 px-4 pb-4">
              {activity.data?.slice(0, 5).map((a) => (
                <li key={a.id} className="flex gap-3 text-sm">
                  <span className="w-11 shrink-0 text-xs font-medium tabular-nums text-subtle">{eventTime(a, tz)}</span>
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
      {fixing && <FixDates date={date} tasks={completed} onClose={() => setFixing(false)} />}
    </>
  );
}

function BlockerItem({ task, today }: { task: TaskRow; today: string }) {
  const { openTask } = useUI();
  const late = task.followup_date && task.followup_date <= today;
  return (
    <li>
      <button type="button" onClick={() => openTask(task.id)} className="w-full rounded-lg bg-warning-soft/60 px-3 py-2 text-left hover:bg-warning-soft">
        <span className="block truncate text-sm font-semibold">{task.title}</span>
        <span className="block truncate text-xs text-muted">{task.blocked_reason}</span>
        {task.followup_date && (
          <span className={cx("mt-0.5 block text-xs font-semibold", late ? "text-danger" : "text-warning")}>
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

function AddRow({ date, past }: { date: string; past: boolean }) {
  const { workspace, tz } = useSession();
  const { openQuickAdd, openActivity, openTask } = useUI();
  const { visible } = useMyProjects();
  const refresh = useRefresh();
  const updateNeeded = useDbUpdateNeeded();
  const [title, setTitle] = useState("");
  const [project, setProject] = useState("");
  const [busy, setBusy] = useState(false);
  const defaults = { title, projectId: project || undefined, scheduleDate: date };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return openQuickAdd(defaults);
    if (past && updateNeeded) return toast.error("Run the database update first, so finished work is filed on the right day.");
    setBusy(true);
    const id = crypto.randomUUID();
    const { error } = await supabase().from("tasks").insert({
      id,
      workspace_id: workspace.id,
      title: title.trim(),
      project_id: project || null,
      schedule_date: date,
      ...(past ? { status: "completed", completed_at: completionInstant(date, tz) } : { status: "planned" }),
    });
    setBusy(false);
    if (error) return toast.error(`Not saved. ${friendlyError(error)}`);
    setTitle("");
    toast.success(past ? `Recorded on ${formatDate(date)}` : "Added", { action: { label: "Open", onClick: () => openTask(id) } });
    await refresh();
  };

  return (
    <form onSubmit={add} className="px-4 pt-2 sm:px-5">
      <div className="flex flex-wrap gap-2">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={past ? "What did you finish this day?" : "Add a task…"}
          maxLength={300}
          aria-label="New task title"
          className="min-w-48 flex-1"
        />
        {visible.length > 0 && (
          <Select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project for the new task" className="!w-auto max-w-44">
            <option value="">No project</option>
            {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        )}
        <Button type="submit" variant="primary" busy={busy}><Plus className="size-4" /> {past ? "Record" : "Add"}</Button>
      </div>
      <div className="-ml-3 mt-1 flex flex-wrap gap-1">
        <Button size="sm" variant="ghost" onClick={() => openQuickAdd(defaults)}><SlidersHorizontal className="size-4" /> More options</Button>
        <Button size="sm" variant="ghost" onClick={() => openQuickAdd({ ...defaults, type: "bug" })}><Bug className="size-4" /> Report an issue</Button>
        <Button size="sm" variant="ghost" onClick={() => openActivity({ title })}><NotebookPen className="size-4" /> Log activity</Button>
      </div>
    </form>
  );
}

/** Corrects tasks that were ticked off later than they were really finished. */
function FixDates({ date, tasks, onClose }: { date: string; tasks: TaskRow[]; onClose: () => void }) {
  const { today } = useSession();
  const { setCompletionDate } = useUI();
  const [selected, setSelected] = useState(() => new Set<string>());
  const [day, setDay] = useState(addDays(date, -1));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const ok = await setCompletionDate(tasks.filter((t) => selected.has(t.id)), day);
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Change completion date"
      description="Pick the tasks that were really finished on another day."
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" busy={busy} disabled={!selected.size || !day || day > today} onClick={save}>
          Move {selected.size || ""} task{selected.size === 1 ? "" : "s"}
        </Button>
      </>}
    >
      <label className="mb-3 flex flex-wrap items-center gap-2 text-sm font-medium">
        Finished on
        <Input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} className="!h-9 !w-44" />
      </label>
      <button
        type="button"
        onClick={() => setSelected(selected.size === tasks.length ? new Set() : new Set(tasks.map((t) => t.id)))}
        className="mb-1 text-xs font-semibold text-primary"
      >
        {selected.size === tasks.length ? "Clear selection" : "Select all"}
      </button>
      <ul>
        {tasks.map((t) => (
          <li key={t.id}>
            <label className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
              <input
                type="checkbox"
                checked={selected.has(t.id)}
                onChange={() => setSelected((s) => { const n = new Set(s); if (!n.delete(t.id)) n.add(t.id); return n; })}
                className="size-4 accent-[var(--primary)]"
              />
              <span className="min-w-0 flex-1 truncate">{t.title}</span>
              <span className="font-mono text-xs text-subtle">{t.ref}</span>
            </label>
          </li>
        ))}
      </ul>
    </Modal>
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
              <p className="text-2xl font-bold">{value}</p>
              <p className="text-xs text-subtle">{label}</p>
            </div>
          ))}
        </div>
        {remaining.length > 0 && (
          <fieldset>
            <legend className="mb-1 font-semibold">Move to {formatLongDate(nextDay)}</legend>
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
          <span className="mb-1 block font-semibold">Notes for the day</span>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything worth remembering tomorrow?" />
        </label>
      </div>
    </Modal>
  );
}

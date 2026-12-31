"use client";
import {
  Archive, BookOpen, CheckCircle2, FileText, FolderKanban, NotebookPen, OctagonAlert, Pencil, Plus, RefreshCw, Rocket, Search, Users, CalendarCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { ActivityForm } from "@/components/activity-modal";
import { useSession } from "@/components/session";
import { Badge, Button, Card, cx, EmptyState, Input, Loadable, PageHeader, Select } from "@/components/ui/kit";
import { useUI } from "@/components/workspace-ui";
import { MANUAL_ACTIVITY_TYPES } from "@/lib/constants";
import { addDays, eventTime, formatLongDate, formatMinutes, localDateOf, relativeDate, utcRange } from "@/lib/dates";
import { useActivities, useMyProjects, useTasks, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { Activity } from "@/lib/types";

const KINDS = [
  { value: "", label: "All activity" },
  { value: "task", label: "Tasks" },
  { value: "manual", label: "Manual entries" },
  { value: "document", label: "Documents" },
  { value: "requirement", label: "Requirements" },
  { value: "deployment", label: "Deployments" },
];

function look(a: Activity) {
  if (a.event_type === "task.completed") return { icon: CheckCircle2, tone: "bg-success-soft text-success" };
  if (a.event_type === "task.blocked") return { icon: OctagonAlert, tone: "bg-warning-soft text-warning" };
  if (a.event_type.startsWith("document")) return { icon: FileText, tone: "bg-info-soft text-info" };
  if (a.event_type.startsWith("deployment") || a.event_type === "manual.deployment") return { icon: Rocket, tone: "bg-success-soft text-success" };
  if (a.event_type.startsWith("requirement")) return { icon: FolderKanban, tone: "bg-info-soft text-info" };
  if (a.event_type === "manual.meeting" || a.event_type === "manual.management") return { icon: Users, tone: "bg-primary-soft text-primary" };
  if (a.event_type === "day.reviewed") return { icon: CalendarCheck, tone: "bg-success-soft text-success" };
  if (a.source === "manual") return { icon: NotebookPen, tone: "bg-primary-soft text-primary" };
  return { icon: RefreshCw, tone: "bg-surface-2 text-muted" };
}

export default function JournalPage() {
  const { today, tz } = useSession();
  const { openActivity, openTask } = useUI();
  const write = useWrite();
  const { visible } = useMyProjects();
  const tasks = useTasks();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [kind, setKind] = useState("");
  const [project, setProject] = useState("");
  const [taskId, setTaskId] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Activity | null>(null);
  const range = utcRange(from, to < from ? from : to, tz);
  const activity = useActivities(range.from, range.to);

  useEffect(() => setTo((t) => (t < from ? from : t)), [from]);

  const q = query.trim().toLowerCase();
  const items = (activity.data ?? []).filter(
    (a) =>
      (!kind || (kind === "manual" ? a.source === "manual" : a.event_type.startsWith(`${kind}.`) || (kind === "task" && /^(subtask|note)\./.test(a.event_type)))) &&
      (!project || a.project_id === project) &&
      (!taskId || a.task_id === taskId) &&
      (!q || `${a.title} ${a.body ?? ""}`.toLowerCase().includes(q)),
  );
  // Newest day first; chronological within a day.
  const days = [...new Set(items.map((a) => localDateOf(a.occurred_at, tz)))].sort().reverse();
  const total = items.reduce((s, a) => s + (a.duration_min ?? 0), 0);

  const preset = (days: number) => { setFrom(addDays(today, -days)); setTo(today); };

  return (
    <>
      <PageHeader
        title="Activity journal"
        subtitle={`${items.length} entr${items.length === 1 ? "y" : "ies"}${total ? ` · ${formatMinutes(total)} recorded on manual entries` : ""}`}
        actions={<Button variant="primary" onClick={() => openActivity()}><Plus className="size-4" /> Log activity</Button>}
      />
      <Card className="mb-5 space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
        <Input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label="From date" className="!h-9 !w-40" />
        <span className="text-sm text-subtle">to</span>
        <Input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} aria-label="To date" className="!h-9 !w-40" />
        <Button size="sm" variant="ghost" onClick={() => preset(0)}>Today</Button>
        <Button size="sm" variant="ghost" onClick={() => preset(6)}>7 days</Button>
        <Button size="sm" variant="ghost" onClick={() => preset(29)}>30 days</Button>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-2">
        <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Activity type" className="!h-9 !text-[13px]">
          {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </Select>
        <Select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project" className="!h-9 !text-[13px]">
          <option value="">All projects</option>
          {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select value={taskId} onChange={(e) => setTaskId(e.target.value)} aria-label="Task" className="!h-9 !text-[13px]">
          <option value="">All tasks</option>
          {tasks.data?.map((t) => <option key={t.id} value={t.id}>{t.ref} · {t.title}</option>)}
        </Select>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search text" aria-label="Search text" className="!h-9 pl-9" />
        </div>
        </div>
      </Card>

      <Loadable queries={[activity]}>
        {days.length ? (
          <div className="space-y-5">
            {days.map((day) => (
              <Card key={day} className="p-4 sm:p-5">
                <h2 className="mb-4 flex items-baseline gap-2 font-semibold">
                  {relativeDate(day, today)} <span className="text-sm font-medium text-subtle">{formatLongDate(day)}</span>
                </h2>
                <ol>
                  {items
                    .filter((a) => localDateOf(a.occurred_at, tz) === day)
                    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
                    .map((a, i, all) => {
                      const { icon: Icon, tone } = look(a);
                      return (
                        <li key={a.id} className="group flex gap-3 sm:gap-4">
                          <span className="w-11 shrink-0 pt-1.5 text-xs font-semibold tabular-nums text-subtle">{eventTime(a, tz)}</span>
                          <span className="flex flex-col items-center">
                            <span className={cx("grid size-8 shrink-0 place-items-center rounded-full", tone)}><Icon className="size-4" /></span>
                            {i < all.length - 1 && <span className="w-px flex-1 bg-line" />}
                          </span>
                          <div className="min-w-0 flex-1 pb-5 pt-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {a.task_id ? (
                                <button type="button" onClick={() => openTask(a.task_id!)} className="text-left text-sm font-semibold hover:text-primary">{a.title}</button>
                              ) : (
                                <p className="text-sm font-semibold">{a.title}</p>
                              )}
                              {a.source === "manual" && <Badge tone="primary">{MANUAL_ACTIVITY_TYPES[a.event_type] ?? "Entry"}</Badge>}
                              {a.visibility === "project" && <Badge icon={Users}>Shared</Badge>}
                              {a.duration_min ? <Badge>{formatMinutes(a.duration_min)}</Badge> : null}
                              {a.source === "manual" && (
                                <span className="ml-auto flex gap-1 opacity-0 focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
                                  <button type="button" aria-label="Correct entry" onClick={() => setEditing(a)} className="rounded p-1 text-subtle hover:text-primary"><Pencil className="size-3.5" /></button>
                                  <button
                                    type="button"
                                    aria-label="Archive entry"
                                    onClick={() => write(supabase().from("activity_logs").update({ archived_at: new Date().toISOString() }).eq("id", a.id), "Entry archived")}
                                    className="rounded p-1 text-subtle hover:text-danger"
                                  >
                                    <Archive className="size-3.5" />
                                  </button>
                                </span>
                              )}
                            </div>
                            {a.body && <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{a.body}</p>}
                          </div>
                        </li>
                      );
                    })}
                </ol>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState icon={BookOpen} title="Nothing recorded in this range" description="Task changes appear automatically. Log meetings, research and decisions yourself." action={<Button variant="primary" onClick={() => openActivity()}>Log activity</Button>} />
          </Card>
        )}
      </Loadable>
      {editing && <ActivityForm existing={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

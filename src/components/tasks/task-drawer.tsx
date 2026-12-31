"use client";
import { Archive, ArchiveRestore, FileText, History, ListChecks, MessageSquare, Paperclip, Pause, Play, Plus, Timer, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PRIORITIES, PRIORITY_META, SEVERITY_META, TYPE_LABEL, TYPES } from "@/lib/constants";
import { eventTime, formatMinutes, localDateOf, localTime, relativeDate } from "@/lib/dates";
import {
  useDocuments, useGrants, useMembers, useModules, useMyProjects, useNotes, useRunningTimer, useSubtasks,
  useTask, useTaskActivity, useTaskDocuments, useTaskTime, useWrite, useRefresh,
} from "@/lib/data";
import { dayInfo } from "@/lib/holidays";
import { supabase } from "@/lib/supabase/client";
import type { TaskRow } from "@/lib/types";
import { useSession } from "../session";
import { Button, cx, Field, Input, ListSkeleton, Select, Textarea } from "../ui/kit";
import { Drawer } from "../ui/overlay";
import { useUI } from "../workspace-ui";
import { PriorityBadge, StatusBadge, StatusMenu } from "./task-bits";

type Form = Record<
  | "title" | "description" | "acceptance_criteria" | "type" | "priority" | "project_id" | "module_id" | "visibility"
  | "assignee_id" | "schedule_date" | "due_date" | "estimate_min" | "severity" | "steps" | "expected" | "actual"
  | "environment" | "followup_date" | "resolution_note",
  string
>;

/** Unsaved edits survive closing the drawer. */
const drafts = new Map<string, { form: Form; revision: number }>();

const toForm = (t: TaskRow): Form => ({
  title: t.title,
  description: t.description,
  acceptance_criteria: t.acceptance_criteria,
  type: t.type,
  priority: t.priority,
  project_id: t.project_id ?? "",
  module_id: t.module_id ?? "",
  visibility: t.visibility,
  assignee_id: t.assignee_id ?? "",
  schedule_date: t.schedule_date ?? "",
  due_date: t.due_date ?? "",
  estimate_min: t.estimate_min?.toString() ?? "",
  severity: t.severity ?? "",
  steps: t.bug_details?.steps ?? "",
  expected: t.bug_details?.expected ?? "",
  actual: t.bug_details?.actual ?? "",
  environment: t.bug_details?.environment ?? "",
  followup_date: t.followup_date ?? "",
  resolution_note: t.resolution_note ?? "",
});

export function TaskDrawer() {
  const taskId = useSearchParams().get("task");
  const { closeTask } = useUI();
  const task = useTask(taskId);

  return (
    <Drawer
      open={!!taskId}
      onClose={closeTask}
      title={task.data?.title ?? "Task"}
      header={
        task.data && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-subtle">{task.data.ref}</span>
            <StatusMenu task={task.data} />
            <PriorityBadge priority={task.data.priority} />
          </div>
        )
      }
    >
      {task.isPending && taskId ? (
        <ListSkeleton rows={6} />
      ) : task.data ? (
        <TaskDetail key={task.data.id} task={task.data} />
      ) : (
        <p className="p-6 text-sm text-subtle">This task does not exist or you no longer have access to it.</p>
      )}
    </Drawer>
  );
}

function Section({ icon: Icon, title, aside, children }: { icon: typeof Timer; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-t border-line px-5 py-4">
      <div className="mb-2.5 flex items-center gap-2">
        <Icon className="size-4 text-primary" aria-hidden />
        <h3 className="text-sm font-semibold">{title}</h3>
        <div className="ml-auto text-xs font-semibold text-subtle">{aside}</div>
      </div>
      {children}
    </section>
  );
}

function TaskDetail({ task }: { task: TaskRow }) {
  const { userId, workspace } = useSession();
  const { setArchived } = useUI();
  const write = useWrite();
  const refresh = useRefresh();
  const { visible, editable } = useMyProjects();
  const modules = useModules();
  const grants = useGrants();
  const members = useMembers();
  const [form, setForm] = useState<Form>(() => drafts.get(task.id)?.form ?? toForm(task));
  const [baseRevision, setBaseRevision] = useState(() => drafts.get(task.id)?.revision ?? task.revision);
  const [saving, setSaving] = useState(false);

  const canEdit =
    task.visibility === "private" ? task.owner_user_id === userId : editable.some((p) => p.id === task.project_id);
  const isOwner = task.owner_user_id === userId;
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(task));

  // Follow outside changes while there is nothing unsaved to lose.
  useEffect(() => {
    if (!drafts.has(task.id)) {
      setForm(toForm(task));
      setBaseRevision(task.revision);
    }
  }, [task]);

  const set = (key: keyof Form) => (event: { target: { value: string } }) => {
    const next = { ...form, [key]: event.target.value };
    if (key === "project_id") {
      next.module_id = "";
      next.assignee_id = "";
      if (!event.target.value) next.visibility = "private";
    }
    if (key === "visibility" && event.target.value === "private") next.assignee_id = "";
    drafts.set(task.id, { form: next, revision: baseRevision });
    setForm(next);
  };

  const discard = () => {
    drafts.delete(task.id);
    setForm(toForm(task));
    setBaseRevision(task.revision);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const result = await write<unknown[]>(
      supabase()
        .from("tasks")
        .update({
          title: form.title.trim(),
          description: form.description,
          acceptance_criteria: form.acceptance_criteria,
          type: form.type,
          priority: form.priority,
          project_id: form.project_id || null,
          module_id: form.module_id || null,
          visibility: form.visibility,
          assignee_id: form.assignee_id || null,
          schedule_date: form.schedule_date || null,
          due_date: form.due_date || null,
          estimate_min: form.estimate_min ? Number(form.estimate_min) : null,
          severity: form.type === "bug" ? form.severity || null : null,
          bug_details: form.type === "bug"
            ? { steps: form.steps, expected: form.expected, actual: form.actual, environment: form.environment }
            : {},
          followup_date: form.followup_date || null,
          resolution_note: form.resolution_note || null,
        })
        .eq("id", task.id)
        .eq("revision", baseRevision)
        .select("id"),
    );
    setSaving(false);
    if (!result.ok) return;
    if (!result.data.length) {
      toast.error("This task changed somewhere else. Review the latest version, then save again.", {
        action: { label: "Load latest", onClick: discard },
      });
      setBaseRevision(task.revision);
      await refresh();
      return;
    }
    drafts.delete(task.id);
    setBaseRevision(baseRevision + 1);
    toast.success("Saved");
  };

  const assignable = (members.data ?? []).filter(
    (m) => m.status === "active" && grants.data?.some((g) => g.project_id === form.project_id && g.user_id === m.user_id),
  );
  const projectModules = (modules.data ?? []).filter((m) => m.project_id === form.project_id);
  const special = form.schedule_date ? dayInfo(form.schedule_date, workspace.working_days) : null;

  return (
    <>
      <form onSubmit={save}>
        <fieldset disabled={!canEdit} className="space-y-4 px-5 py-4">
          {!canEdit && <p className="rounded-lg bg-info-soft px-3 py-2 text-xs font-medium text-info">You have read-only access to this shared task.</p>}
          {task.status === "completed" && task.completed_at && <CompletedOn task={task} />}
          {task.status === "blocked" && (
            <div className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
              <p className="font-semibold">Blocked{task.blocked_by ? ` · waiting on ${task.blocked_by}` : ""}</p>
              <p className="mt-0.5">{task.blocked_reason}</p>
            </div>
          )}
          <Textarea
            aria-label="Title"
            value={form.title}
            onChange={set("title")}
            required
            rows={2}
            maxLength={300}
            className="resize-none !border-transparent !bg-transparent !px-0 !text-xl !font-semibold !leading-snug !shadow-none focus:!border-line focus:!px-3"
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Scheduled" hint={special ? `${special.label} · ${special.leave ? "rest day" : "public holiday"}` : undefined}><Input type="date" value={form.schedule_date} onChange={set("schedule_date")} /></Field>
            <Field label="Due date"><Input type="date" value={form.due_date} onChange={set("due_date")} /></Field>
            <Field label="Priority">
              <Select value={form.priority} onChange={set("priority")}>
                {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}
              </Select>
            </Field>
            <Field label="Type">
              <Select value={form.type} onChange={set("type")}>
                {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </Select>
            </Field>
            <Field label="Project">
              <Select value={form.project_id} onChange={set("project_id")} disabled={!isOwner}>
                <option value="">No project</option>
                {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
            <Field label="Module">
              <Select value={form.module_id} onChange={set("module_id")} disabled={!projectModules.length}>
                <option value="">{form.project_id && !projectModules.length ? "No modules yet" : "None"}</option>
                {projectModules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </Field>
            <Field label="Who can see it">
              <Select value={form.visibility} onChange={set("visibility")} disabled={!isOwner}>
                <option value="private">Only me</option>
                <option value="project" disabled={!editable.some((p) => p.id === form.project_id)}>Project members</option>
              </Select>
            </Field>
            {form.visibility === "project" ? (
              <Field label="Assignee">
                <Select value={form.assignee_id} onChange={set("assignee_id")}>
                  <option value="">Unassigned</option>
                  {assignable.map((m) => <option key={m.user_id} value={m.user_id}>{m.profile.display_name}</option>)}
                </Select>
              </Field>
            ) : (
              <Field label="Estimate (minutes)"><Input type="number" min={0} step={15} value={form.estimate_min} onChange={set("estimate_min")} /></Field>
            )}
            {form.visibility === "project" && (
              <Field label="Estimate (minutes)"><Input type="number" min={0} step={15} value={form.estimate_min} onChange={set("estimate_min")} /></Field>
            )}
          </div>
          <Field label="Description"><Textarea value={form.description} onChange={set("description")} rows={4} placeholder="Context, links, notes…" /></Field>
          <Field label="Acceptance criteria"><Textarea value={form.acceptance_criteria} onChange={set("acceptance_criteria")} placeholder="Done when…" /></Field>
          {form.type === "bug" && (
            <div className="space-y-3 rounded-xl border border-line p-3">
              <p className="text-sm font-semibold">Bug details</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Severity">
                  <Select value={form.severity} onChange={set("severity")}>
                    <option value="">Not set</option>
                    {Object.entries(SEVERITY_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </Select>
                </Field>
                <Field label="Environment"><Input value={form.environment} onChange={set("environment")} placeholder="e.g. production" /></Field>
              </div>
              <Field label="Steps to reproduce"><Textarea value={form.steps} onChange={set("steps")} /></Field>
              <Field label="Expected result"><Textarea rows={2} value={form.expected} onChange={set("expected")} /></Field>
              <Field label="Actual result"><Textarea rows={2} value={form.actual} onChange={set("actual")} /></Field>
            </div>
          )}
          {(task.status === "blocked" || form.followup_date) && (
            <Field label="Follow up on"><Input type="date" value={form.followup_date} onChange={set("followup_date")} /></Field>
          )}
          {(task.type === "bug" || form.resolution_note) && (
            <Field label="Resolution notes"><Textarea rows={2} value={form.resolution_note} onChange={set("resolution_note")} /></Field>
          )}
        </fieldset>
        {dirty && canEdit && (
          <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2 border-t border-line bg-surface/95 px-5 py-3 backdrop-blur">
            <span className="mr-auto text-xs font-semibold text-warning">Unsaved changes</span>
            <Button size="sm" variant="ghost" onClick={discard}>Discard</Button>
            <Button size="sm" variant="primary" type="submit" busy={saving}>Save changes</Button>
          </div>
        )}
      </form>

      <Subtasks task={task} canEdit={canEdit} />
      <Notes task={task} canEdit={canEdit} />
      <LinkedDocuments task={task} canEdit={canEdit} />
      <TimeTracking task={task} />
      <HistoryList taskId={task.id} />

      {canEdit && (
        <div className="border-t border-line px-5 py-4">
          <Button size="sm" variant="ghost" onClick={() => setArchived(task, !task.archived_at)}>
            {task.archived_at ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
            {task.archived_at ? "Restore task" : "Archive task"}
          </Button>
        </div>
      )}
    </>
  );
}

/** Saved as soon as it is picked: it corrects which day the work counts for. */
function CompletedOn({ task }: { task: TaskRow }) {
  const { today, tz } = useSession();
  const { setCompletionDate } = useUI();
  const current = localDateOf(task.completed_at!, tz);
  return (
    <label className="flex flex-wrap items-center gap-2 rounded-xl bg-success-soft px-3 py-2 text-sm font-medium text-success">
      Completed on
      <Input
        key={current}
        type="date"
        defaultValue={current}
        max={today}
        onChange={(e) => {
          const value = e.target.value;
          if (value >= "2000-01-01" && value <= today && value !== current) setCompletionDate([task], value);
        }}
        className="!h-9 !w-40"
      />
      <span className="text-xs font-normal">Change it if the work was done on another day.</span>
    </label>
  );
}

function Subtasks({ task, canEdit }: { task: TaskRow; canEdit: boolean }) {
  const subtasks = useSubtasks(task.id);
  const write = useWrite();
  const { changeStatus } = useUI();
  const [title, setTitle] = useState("");
  const items = subtasks.data ?? [];
  const done = items.filter((s) => s.is_done).length;
  const table = () => supabase().from("task_subtasks");

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    const position = Math.max(0, ...items.map((s) => s.position)) + 1;
    const result = await write(table().insert({ task_id: task.id, workspace_id: task.workspace_id, title: title.trim(), position }));
    if (result.ok) setTitle("");
  };

  const move = async (index: number, by: -1 | 1) => {
    const other = items[index + by];
    if (!other) return;
    const current = items[index];
    await write(table().update({ position: other.position }).eq("id", current.id));
    await write(table().update({ position: current.position }).eq("id", other.id));
  };

  return (
    <Section icon={ListChecks} title="Subtasks" aside={items.length ? `${done}/${items.length}` : undefined}>
      <ul className="space-y-1">
        {items.map((s, index) => (
          <li key={s.id} className="group flex items-center gap-2">
            <input
              type="checkbox"
              checked={s.is_done}
              disabled={!canEdit}
              onChange={() => write(table().update({ is_done: !s.is_done }).eq("id", s.id))}
              aria-label={s.title}
              className="size-4 accent-[var(--primary)]"
            />
            <input
              defaultValue={s.title}
              key={s.title}
              readOnly={!canEdit}
              onBlur={(e) => {
                const value = e.target.value.trim();
                if (value && value !== s.title) write(table().update({ title: value }).eq("id", s.id));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.altKey && e.key === "ArrowUp") move(index, -1);
                if (e.altKey && e.key === "ArrowDown") move(index, 1);
              }}
              aria-label="Subtask title (Alt with arrow keys reorders)"
              className={cx("min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-sm hover:bg-surface-2 focus:bg-surface-2", s.is_done && "text-subtle line-through")}
            />
            {canEdit && (
              <button
                type="button"
                onClick={() => write(table().delete().eq("id", s.id))}
                className="rounded-md p-1 text-subtle opacity-0 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                aria-label={`Delete subtask ${s.title}`}
              >
                <Trash2 className="size-3.5" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form onSubmit={add} className="mt-2 flex gap-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a subtask" maxLength={300} />
          <Button type="submit" size="icon" aria-label="Add subtask"><Plus className="size-4" /></Button>
        </form>
      )}
      {canEdit && items.length > 0 && done === items.length && task.status !== "completed" && (
        <div className="mt-2 flex items-center justify-between rounded-lg bg-success-soft px-3 py-2 text-xs font-semibold text-success">
          All subtasks are done.
          <Button size="sm" variant="ghost" onClick={() => changeStatus(task, "completed")}>Complete task</Button>
        </div>
      )}
    </Section>
  );
}

function Notes({ task, canEdit }: { task: TaskRow; canEdit: boolean }) {
  const notes = useNotes(task.id);
  const members = useMembers();
  const { tz, today } = useSession();
  const write = useWrite();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    const result = await write(
      supabase().from("task_notes").insert({ task_id: task.id, workspace_id: task.workspace_id, body: body.trim() }),
      "Note saved",
    );
    setBusy(false);
    if (result.ok) setBody("");
  };

  return (
    <Section icon={MessageSquare} title="Progress notes" aside={notes.data?.length || undefined}>
      {canEdit && (
        <form onSubmit={add} className="space-y-2">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} placeholder="What changed? What is left?" />
          {body.trim() && <div className="flex justify-end"><Button type="submit" size="sm" variant="primary" busy={busy}>Save note</Button></div>}
        </form>
      )}
      <ul className="mt-3 space-y-2">
        {notes.data?.map((note) => (
          <li key={note.id} className="rounded-lg bg-surface-2 px-3 py-2">
            <p className="whitespace-pre-wrap text-sm">{note.body}</p>
            <p className="mt-1 text-xs text-subtle">
              {members.data?.find((m) => m.user_id === note.author_id)?.profile.display_name ?? "Member"} ·{" "}
              {relativeDate(localDateOf(note.created_at, tz), today)} {localTime(note.created_at, tz)}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function LinkedDocuments({ task, canEdit }: { task: TaskRow; canEdit: boolean }) {
  const linked = useTaskDocuments(task.id);
  const all = useDocuments();
  const write = useWrite();
  const ids = new Set(linked.data?.map((l) => l.document?.id));
  const options = (all.data ?? []).filter((d) => !ids.has(d.id));

  return (
    <Section icon={Paperclip} title="Linked documents">
      <ul className="space-y-1.5">
        {linked.data?.filter((l) => l.document).map(({ document }) => (
          <li key={document.id} className="flex items-center gap-2 rounded-lg bg-primary-soft px-3 py-2">
            <FileText className="size-4 text-primary" />
            <Link href={`/documents/${document.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold text-primary">{document.title}</Link>
            {canEdit && (
              <button
                type="button"
                aria-label={`Unlink ${document.title}`}
                onClick={() => write(supabase().from("document_task_links").delete().eq("task_id", task.id).eq("document_id", document.id), "Unlinked. The document is kept.")}
                className="text-subtle hover:text-danger"
              >
                <X className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && options.length > 0 && (
        <Select
          className="mt-2"
          value=""
          aria-label="Link a document"
          onChange={(e) => e.target.value && write(supabase().from("document_task_links").insert({ task_id: task.id, document_id: e.target.value }), "Document linked")}
        >
          <option value="">Link a document…</option>
          {options.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
        </Select>
      )}
      {!linked.data?.length && !options.length && <p className="text-sm text-subtle">No documents yet. Create one under Documents.</p>}
    </Section>
  );
}

function TimeTracking({ task }: { task: TaskRow }) {
  const entries = useTaskTime(task.id);
  const running = useRunningTimer();
  const write = useWrite();
  const [minutes, setMinutes] = useState("");
  const isRunning = running.data?.task_id === task.id;
  const total = (entries.data ?? []).reduce((sum, e) => sum + e.duration_min, 0);
  const base = { task_id: task.id, project_id: task.project_id, workspace_id: task.workspace_id };

  const toggle = async () => {
    if (running.data) {
      const stopped = await write(supabase().from("time_entries").update({ end_at: new Date().toISOString() }).eq("id", running.data.id));
      if (!stopped.ok || isRunning) return;
    }
    await write(supabase().from("time_entries").insert({ ...base, source: "timer" }), "Timer started");
  };

  const addManual = async (event: FormEvent) => {
    event.preventDefault();
    const value = Math.round(Number(minutes));
    if (!(value > 0)) return;
    const end = new Date();
    const result = await write(
      supabase().from("time_entries").insert({
        ...base, source: "manual", duration_min: value,
        start_at: new Date(end.getTime() - value * 60_000).toISOString(), end_at: end.toISOString(),
      }),
      "Time added",
    );
    if (result.ok) setMinutes("");
  };

  return (
    <Section icon={Timer} title="Time (optional)" aside={`${formatMinutes(total)} tracked${task.estimate_min ? ` / ${formatMinutes(task.estimate_min)} estimated` : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={isRunning ? "danger" : "soft"} onClick={toggle}>
          {isRunning ? <Pause className="size-4" /> : <Play className="size-4" />}
          {isRunning ? "Stop timer" : "Start timer"}
        </Button>
        <form onSubmit={addManual} className="flex items-center gap-2">
          <Input type="number" min={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="Minutes" className="!h-9 w-28" aria-label="Minutes worked" />
          <Button size="sm" type="submit" disabled={!minutes}>Add</Button>
        </form>
      </div>
    </Section>
  );
}

function HistoryList({ taskId }: { taskId: string }) {
  const activity = useTaskActivity(taskId);
  const { tz, today } = useSession();
  return (
    <Section icon={History} title="History">
      <ol className="space-y-2.5">
        {activity.data?.map((a) => (
          <li key={a.id} className="flex gap-3 text-sm">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
            <div>
              <p>{a.title}</p>
              <p className="text-xs text-subtle">
                {relativeDate(localDateOf(a.occurred_at, tz), today)} {eventTime(a, tz)}
                {a.after_data?.status ? <> · <StatusText status={a.after_data.status as TaskRow["status"]} /></> : null}
              </p>
            </div>
          </li>
        ))}
        {activity.data?.length === 0 && <li className="text-sm text-subtle">No history yet.</li>}
      </ol>
    </Section>
  );
}

function StatusText({ status }: { status: TaskRow["status"] }) {
  return <span className="inline-block align-middle"><StatusBadge status={status} /></span>;
}

"use client";
import { Archive, ArrowRight, CalendarCheck, Inbox, PartyPopper, Plus } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Button, Card, EmptyState, Input, Loadable, PageHeader, Select } from "@/components/ui/kit";
import { useUI } from "@/components/workspace-ui";
import { PRIORITIES, PRIORITY_META, TYPE_LABEL, TYPES } from "@/lib/constants";
import { localDateOf, relativeDate } from "@/lib/dates";
import { useMyProjects, useTasks, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { TaskRow } from "@/lib/types";

export default function InboxPage() {
  const { userId } = useSession();
  const { openQuickAdd } = useUI();
  const tasks = useTasks();
  const items = (tasks.data ?? [])
    .filter((t) => t.status === "inbox" && (t.assignee_id ?? t.owner_user_id) === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <>
      <PageHeader
        title="Inbox"
        subtitle="Capture first, clarify later."
        actions={<Button variant="primary" onClick={() => openQuickAdd({ status: "inbox" })}><Plus className="size-4" /> Capture request</Button>}
      />
      <Loadable queries={[tasks]}>
        {items.length ? (
          <ul className="space-y-3">{items.map((t) => <Triage key={t.id} task={t} />)}</ul>
        ) : (
          <Card>
            <EmptyState icon={PartyPopper} title="Inbox cleared" description="Every captured request has been triaged." />
          </Card>
        )}
      </Loadable>
    </>
  );
}

function Triage({ task }: { task: TaskRow }) {
  const { tz, today, userId } = useSession();
  const { openTask, setArchived } = useUI();
  const { visible } = useMyProjects();
  const write = useWrite();
  const [form, setForm] = useState({ project_id: task.project_id ?? "", type: task.type, priority: task.priority, date: "" });
  const [busy, setBusy] = useState(false);
  const owner = task.owner_user_id === userId;

  const apply = async (status: "planned" | "backlog") => {
    setBusy(true);
    await write(
      supabase()
        .from("tasks")
        .update({
          ...(owner ? { project_id: form.project_id || null } : {}),
          type: form.type,
          priority: form.priority,
          status,
          schedule_date: status === "planned" ? form.date || today : null,
        })
        .eq("id", task.id),
      status === "planned" ? `${task.ref} planned` : `${task.ref} moved to backlog`,
    );
    setBusy(false);
  };

  return (
    <li>
      <Card className="p-4 transition hover:border-primary/30">
        <button type="button" onClick={() => openTask(task.id)} className="flex w-full items-start gap-3 text-left">
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"><Inbox className="size-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{task.title}</span>
            <span className="text-xs text-subtle">
              {task.ref} · {task.source || "No source"} · received {relativeDate(localDateOf(task.created_at, tz), today).toLowerCase()}
            </span>
          </span>
          <ArrowRight className="size-4 text-subtle" />
        </button>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Select value={form.project_id} disabled={!owner} onChange={(e) => setForm({ ...form, project_id: e.target.value })} aria-label="Project" className="!h-9 !w-auto min-w-36">
            <option value="">No project</option>
            {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as TaskRow["type"] })} aria-label="Type" className="!h-9 !w-auto">
            {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </Select>
          <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TaskRow["priority"] })} aria-label="Priority" className="!h-9 !w-auto">
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}
          </Select>
          <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} aria-label="Schedule date" className="!h-9 !w-40" />
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setArchived(task, true)}><Archive className="size-4" /> Archive</Button>
            <Button size="sm" disabled={busy} onClick={() => apply("backlog")}>Backlog</Button>
            <Button size="sm" variant="primary" disabled={busy} onClick={() => apply("planned")}><CalendarCheck className="size-4" /> {form.date ? "Plan" : "Plan today"}</Button>
          </div>
        </div>
      </Card>
    </li>
  );
}

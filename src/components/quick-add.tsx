"use client";
import { ChevronDown } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PRIORITIES, PRIORITY_META, TYPE_LABEL, TYPES } from "@/lib/constants";
import { addDays, nextWorkingDay } from "@/lib/dates";
import { friendlyError, useModules, useMyProjects, useRefresh } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import { useSession } from "./session";
import { Button, cx, Field, Input, Select, Textarea } from "./ui/kit";
import { Modal } from "./ui/overlay";
import { useUI, type QuickAddDefaults } from "./workspace-ui";

export function QuickAdd() {
  const { quickAdd, closeQuickAdd } = useUI();
  if (!quickAdd) return null;
  return <QuickAddForm defaults={quickAdd} onClose={closeQuickAdd} />;
}

function QuickAddForm({ defaults, onClose }: { defaults: QuickAddDefaults; onClose: () => void }) {
  const { today, workspace } = useSession();
  const { openTask } = useUI();
  const { visible, editable } = useMyProjects();
  const modules = useModules();
  const refresh = useRefresh();
  const blank = {
    title: defaults.title ?? "",
    description: "",
    type: defaults.type ?? "feature",
    priority: defaults.priority ?? "medium",
    project_id: defaults.projectId ?? "",
    module_id: "",
    visibility: defaults.visibility ?? "private",
    schedule_date: defaults.scheduleDate ?? "",
    due_date: "",
    estimate_min: "",
    source: "",
  };
  const [form, setForm] = useState(blank);
  // One id per intended task, so a retried request cannot create it twice.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [more, setMore] = useState(!!defaults.projectId || defaults.type === "bug");
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof blank) => (e: { target: { value: string } }) =>
    setForm((f) => ({
      ...f,
      [key]: e.target.value,
      ...(key === "project_id" ? { module_id: "", ...(e.target.value ? {} : { visibility: "private" }) } : {}),
    }));

  const submit = async (event: FormEvent | React.KeyboardEvent, another = false) => {
    event.preventDefault();
    const title = form.title.trim();
    if (!title) return;
    setBusy(true);
    const status = defaults.status ?? (form.schedule_date ? "planned" : "inbox");
    const { error } = await supabase().from("tasks").insert({
      id,
      workspace_id: workspace.id,
      title,
      description: form.description,
      type: form.type,
      priority: form.priority,
      project_id: form.project_id || null,
      module_id: form.module_id || null,
      visibility: form.visibility,
      schedule_date: form.schedule_date || null,
      due_date: form.due_date || null,
      estimate_min: form.estimate_min ? Number(form.estimate_min) : null,
      source: form.source.trim(),
      status,
    });
    setBusy(false);
    if (error && !(error.code === "23505" && error.message.includes("tasks_pkey"))) {
      toast.error(`Not saved. ${friendlyError(error)}`);
      return;
    }
    await refresh();
    const createdId = id;
    toast.success(status === "inbox" ? "Captured to Inbox" : "Task added", { action: { label: "Open", onClick: () => openTask(createdId) } });
    if (another) {
      setForm({ ...blank, title: "", project_id: form.project_id, visibility: form.visibility, schedule_date: form.schedule_date });
      setId(crypto.randomUUID());
    } else {
      onClose();
    }
  };

  const quickDates = [
    { label: "Inbox", value: "" },
    { label: "Today", value: today },
    { label: "Tomorrow", value: addDays(today, 1) },
    { label: "Next working day", value: nextWorkingDay(today, workspace.working_days) },
  ].filter((d, i, all) => all.findIndex((x) => x.value === d.value) === i);
  const projectModules = (modules.data ?? []).filter((m) => m.project_id === form.project_id);

  return (
    <Modal open onClose={onClose} title={form.type === "bug" ? "Report an issue" : "New task"}>
      <form onSubmit={submit} className="space-y-3">
        <Input
          autoFocus
          required
          maxLength={300}
          value={form.title}
          onChange={set("title")}
          onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && submit(e, true)}
          placeholder="What needs to be done?"
          aria-label="Task title"
          className="!h-12 !text-base"
        />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Schedule">
          {quickDates.map((d) => (
            <button
              key={d.label}
              type="button"
              aria-pressed={form.schedule_date === d.value}
              onClick={() => setForm((f) => ({ ...f, schedule_date: d.value }))}
              className={cx(
                "rounded-full border px-3 py-1 text-xs font-semibold transition",
                form.schedule_date === d.value ? "border-primary bg-primary-soft text-primary" : "border-line text-muted hover:bg-surface-2",
              )}
            >
              {d.label}
            </button>
          ))}
        </div>

        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex items-center gap-1 text-sm font-semibold text-primary">
          <ChevronDown className={cx("size-4 transition", more && "rotate-180")} /> {more ? "Fewer details" : "More details"}
        </button>

        {more && (
          <div className="grid animate-fade-in grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={form.type} onChange={set("type")}>{TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</Select>
            </Field>
            <Field label="Priority">
              <Select value={form.priority} onChange={set("priority")}>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}</Select>
            </Field>
            <Field label="Project">
              <Select value={form.project_id} onChange={set("project_id")}>
                <option value="">No project</option>
                {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
            <Field label="Module">
              <Select value={form.module_id} onChange={set("module_id")} disabled={!projectModules.length}>
                <option value="">None</option>
                {projectModules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </Field>
            <Field label="Scheduled"><Input type="date" value={form.schedule_date} onChange={set("schedule_date")} /></Field>
            <Field label="Due date"><Input type="date" value={form.due_date} onChange={set("due_date")} /></Field>
            <Field label="Estimate (minutes)"><Input type="number" min={0} step={15} value={form.estimate_min} onChange={set("estimate_min")} /></Field>
            <Field label="Who can see it">
              <Select value={form.visibility} onChange={set("visibility")}>
                <option value="private">Only me</option>
                <option value="project" disabled={!editable.some((p) => p.id === form.project_id)}>Project members</option>
              </Select>
            </Field>
            <Field label="Requested by / source" className="col-span-2"><Input value={form.source} onChange={set("source")} placeholder="Customer, management, engineering…" /></Field>
            <Field label="Description" className="col-span-2"><Textarea value={form.description} onChange={set("description")} /></Field>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <span className="mr-auto hidden text-xs text-subtle sm:block">Ctrl + Enter saves and starts another</span>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>Add task</Button>
        </div>
      </form>
    </Modal>
  );
}

"use client";
import { CheckCircle2, ChevronDown, ListTodo } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PRIORITIES, PRIORITY_META, TYPE_LABEL, TYPES } from "@/lib/constants";
import { addDays, completionInstant, nextWorkingDay, relativeDate } from "@/lib/dates";
import { friendlyError, useDbUpdateNeeded, useModules, useMyProjects, useRefresh } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import { LeaveBadge } from "./day-picker";
import { useSession } from "./session";
import { Button, cx, Field, Input, Segmented, Select, Textarea } from "./ui/kit";
import { Modal } from "./ui/overlay";
import { useUI, type QuickAddDefaults } from "./workspace-ui";

export function QuickAdd() {
  const { quickAdd, closeQuickAdd } = useUI();
  if (!quickAdd) return null;
  return <QuickAddForm defaults={quickAdd} onClose={closeQuickAdd} />;
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        "inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-medium transition",
        active ? "border-primary bg-primary-soft text-primary" : "border-line text-muted hover:bg-surface-2",
      )}
    >
      {children}
    </button>
  );
}

function QuickAddForm({ defaults, onClose }: { defaults: QuickAddDefaults; onClose: () => void }) {
  const { today, tz, workspace } = useSession();
  const { openTask } = useUI();
  const { visible, editable } = useMyProjects();
  const modules = useModules();
  const refresh = useRefresh();
  const updateNeeded = useDbUpdateNeeded();
  // Adding to a day that has passed means recording work, unless the caller says otherwise.
  const pastDay = defaults.scheduleDate && defaults.scheduleDate < today ? defaults.scheduleDate : null;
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
  const [done, setDone] = useState(!!pastDay || !!defaults.completedOn);
  const [doneOn, setDoneOn] = useState(defaults.completedOn ?? pastDay ?? today);
  // One id per intended task, so a retried request cannot create it twice.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [more, setMore] = useState(defaults.type === "bug");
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
    if (done && (!doneOn || doneOn > today)) return toast.error("Pick the day it was finished (today or earlier).");
    if (done && updateNeeded) return toast.error("Run the database update first, so finished work is filed on the right day.");
    setBusy(true);
    const status = done ? "completed" : (defaults.status ?? (form.schedule_date ? "planned" : "inbox"));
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
      schedule_date: done ? doneOn : form.schedule_date || null,
      due_date: form.due_date || null,
      estimate_min: form.estimate_min ? Number(form.estimate_min) : null,
      source: form.source.trim(),
      status,
      ...(done ? { completed_at: completionInstant(doneOn, tz) } : {}),
    });
    setBusy(false);
    if (error && !(error.code === "23505" && error.message.includes("tasks_pkey"))) {
      toast.error(`Not saved. ${friendlyError(error)}`);
      return;
    }
    await refresh();
    const createdId = id;
    const message = done ? `Recorded as done · ${relativeDate(doneOn, today)}` : status === "inbox" ? "Captured to Inbox" : "Task added";
    toast.success(message, { action: { label: "Open", onClick: () => openTask(createdId) } });
    if (another) {
      setForm({ ...blank, title: "", project_id: form.project_id, visibility: form.visibility, schedule_date: form.schedule_date });
      setId(crypto.randomUUID());
    } else {
      onClose();
    }
  };

  const scheduleChips = [
    { label: "No date", value: "" },
    { label: "Today", value: today },
    { label: "Tomorrow", value: addDays(today, 1) },
    { label: "Next working day", value: nextWorkingDay(today, workspace.working_days) },
  ].filter((d, i, all) => all.findIndex((x) => x.value === d.value) === i);
  const projectModules = (modules.data ?? []).filter((m) => m.project_id === form.project_id);

  return (
    <Modal open onClose={onClose} title={form.type === "bug" ? "Report an issue" : done ? "Record finished work" : "New task"}>
      <form onSubmit={submit} className="space-y-4">
        <Segmented
          label="Kind of entry"
          value={done ? "done" : "todo"}
          onChange={(v) => setDone(v === "done")}
          options={[{ value: "todo", label: "To do", icon: ListTodo }, { value: "done", label: "Already done", icon: CheckCircle2 }]}
        />
        <Input
          autoFocus
          required
          maxLength={300}
          value={form.title}
          onChange={set("title")}
          onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && submit(e, true)}
          placeholder={done ? "What did you finish?" : "What needs to be done?"}
          aria-label="Task title"
          className="!h-12 !text-base"
        />

        {done ? (
          <div role="group" aria-label="Completed on">
            <p className="mb-1.5 text-[13px] font-medium">Completed on</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip active={doneOn === today} onClick={() => setDoneOn(today)}>Today</Chip>
              <Chip active={doneOn === addDays(today, -1)} onClick={() => setDoneOn(addDays(today, -1))}>Yesterday</Chip>
              <Input type="date" value={doneOn} max={today} onChange={(e) => setDoneOn(e.target.value)} aria-label="Completion date" className="!h-9 !w-40" />
              {doneOn && <LeaveBadge date={doneOn} />}
            </div>
          </div>
        ) : (
          <div role="group" aria-label="Schedule">
            <p className="mb-1.5 text-[13px] font-medium">When</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {scheduleChips.map((d) => (
                <Chip key={d.label} active={form.schedule_date === d.value} onClick={() => setForm((f) => ({ ...f, schedule_date: d.value }))}>
                  {d.label}
                </Chip>
              ))}
              <Input type="date" value={form.schedule_date} onChange={set("schedule_date")} aria-label="Scheduled date" className="!h-9 !w-40" />
              {form.schedule_date && <LeaveBadge date={form.schedule_date} />}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Project">
            <Select value={form.project_id} onChange={set("project_id")}>
              <option value="">No project</option>
              {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={form.priority} onChange={set("priority")}>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}</Select>
          </Field>
        </div>

        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex items-center gap-1 text-sm font-medium text-primary">
          <ChevronDown className={cx("size-4 transition", more && "rotate-180")} /> {more ? "Fewer details" : "More details"}
        </button>

        {more && (
          <div className="grid animate-fade-in grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={form.type} onChange={set("type")}>{TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</Select>
            </Field>
            <Field label="Module">
              <Select value={form.module_id} onChange={set("module_id")} disabled={!projectModules.length}>
                <option value="">None</option>
                {projectModules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </Field>
            <Field label="Due date"><Input type="date" value={form.due_date} onChange={set("due_date")} /></Field>
            <Field label="Estimate (minutes)"><Input type="number" min={0} step={15} value={form.estimate_min} onChange={set("estimate_min")} /></Field>
            <Field label="Who can see it">
              <Select value={form.visibility} onChange={set("visibility")}>
                <option value="private">Only me</option>
                <option value="project" disabled={!editable.some((p) => p.id === form.project_id)}>Project members</option>
              </Select>
            </Field>
            <Field label="Requested by / source"><Input value={form.source} onChange={set("source")} placeholder="Customer, management…" /></Field>
            <Field label="Description" className="col-span-2"><Textarea value={form.description} onChange={set("description")} /></Field>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <span className="mr-auto hidden text-xs text-subtle sm:block">Ctrl + Enter saves and starts another</span>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>{done ? "Record" : "Add task"}</Button>
        </div>
      </form>
    </Modal>
  );
}

"use client";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { MANUAL_ACTIVITY_TYPES, SEVERITY_META } from "@/lib/constants";
import { fromLocalInput, toLocalInput } from "@/lib/dates";
import { friendlyError, useMyProjects, useRefresh, useTasks } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { Activity } from "@/lib/types";
import { useSession } from "./session";
import { Button, Field, Input, Select, Textarea } from "./ui/kit";
import { Modal } from "./ui/overlay";
import { useUI, type ActivityDefaults } from "./workspace-ui";

export function ActivityModal() {
  const { activity, closeActivity } = useUI();
  if (!activity) return null;
  return <ActivityForm defaults={activity} onClose={closeActivity} />;
}

export function ActivityForm({ defaults, existing, onClose }: { defaults?: ActivityDefaults; existing?: Activity; onClose: () => void }) {
  const { tz, workspace } = useSession();
  const { visible } = useMyProjects();
  const tasks = useTasks();
  const refresh = useRefresh();
  const [form, setForm] = useState({
    event_type: existing?.event_type ?? "manual.note",
    title: existing?.title ?? defaults?.title ?? "",
    body: existing?.body ?? "",
    when: toLocalInput(existing?.occurred_at ?? new Date(), tz),
    duration_min: existing?.duration_min?.toString() ?? "",
    severity: existing?.severity ?? "",
    project_id: existing?.project_id ?? defaults?.projectId ?? "",
    task_id: existing?.task_id ?? defaults?.taskId ?? "",
  });
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const values = {
      event_type: form.event_type,
      title: form.title.trim(),
      body: form.body.trim() || null,
      occurred_at: fromLocalInput(form.when, tz),
      duration_min: form.duration_min ? Number(form.duration_min) : null,
      severity: form.event_type === "manual.support" && form.severity ? form.severity : null,
      project_id: form.project_id || null,
      task_id: form.task_id || null,
    };
    const { error } = existing
      ? await supabase().from("activity_logs").update(values).eq("id", existing.id)
      : await supabase().from("activity_logs").insert({ ...values, workspace_id: workspace.id, idempotency_key: key });
    setBusy(false);
    // A duplicate key means the earlier attempt did reach the server.
    if (error && !(error.code === "23505" && !existing)) {
      toast.error(`Not saved. ${friendlyError(error)}`);
      return;
    }
    await refresh();
    toast.success(existing ? "Entry corrected" : "Added to your journal");
    onClose();
  };

  return (
    <Modal open onClose={onClose} title={existing ? "Correct entry" : "Log activity"} description="Journal entries are private to you.">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            <Select value={form.event_type} onChange={set("event_type")}>
              {Object.entries(MANUAL_ACTIVITY_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="When"><Input type="datetime-local" required value={form.when} onChange={set("when")} /></Field>
        </div>
        <Field label="Title"><Input autoFocus required maxLength={400} value={form.title} onChange={set("title")} placeholder="What happened?" /></Field>
        <Field label="Details"><Textarea value={form.body} onChange={set("body")} rows={4} placeholder="Context, outcome, decisions, follow-up…" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Duration (minutes)"><Input type="number" min={0} value={form.duration_min} onChange={set("duration_min")} /></Field>
          {form.event_type === "manual.support" && (
            <Field label="Severity">
              <Select value={form.severity} onChange={set("severity")}>
                <option value="">Not set</option>
                {Object.entries(SEVERITY_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Project">
            <Select value={form.project_id} onChange={set("project_id")}>
              <option value="">None</option>
              {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label="Related task">
            <Select value={form.task_id} onChange={set("task_id")}>
              <option value="">None</option>
              {tasks.data?.map((t) => <option key={t.id} value={t.id}>{t.ref} · {t.title}</option>)}
            </Select>
          </Field>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>{existing ? "Save correction" : "Save entry"}</Button>
        </div>
      </form>
    </Modal>
  );
}

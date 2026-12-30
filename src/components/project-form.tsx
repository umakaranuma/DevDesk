"use client";
import { useState, type FormEvent } from "react";
import { PROJECT_COLORS, projectColor } from "@/lib/constants";
import { useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { Project } from "@/lib/types";
import { useSession } from "./session";
import { Button, cx, Field, Input, Select, Textarea } from "./ui/kit";
import { Modal } from "./ui/overlay";

export function ProjectForm({ project, onClose }: { project?: Project; onClose: () => void }) {
  const { workspace } = useSession();
  const write = useWrite();
  const [form, setForm] = useState({
    name: project?.name ?? "",
    code: project?.code ?? "",
    description: project?.description ?? "",
    color: project ? projectColor(project.color) : PROJECT_COLORS[0],
    status: project?.status ?? "active",
    start_date: project?.start_date ?? "",
    target_date: project?.target_date ?? "",
  });
  const [codeTouched, setCodeTouched] = useState(!!project);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = project
      ? await write(
          supabase().from("projects").update({
            name: form.name.trim(), description: form.description, color: form.color, status: form.status,
            start_date: form.start_date || null, target_date: form.target_date || null,
          }).eq("id", project.id),
          "Project updated",
        )
      : await write(
          supabase().rpc("create_project", {
            p_workspace: workspace.id, p_name: form.name, p_code: form.code, p_description: form.description,
            p_color: form.color, p_target_date: form.target_date || null,
          }),
          "Project created",
        );
    setBusy(false);
    if (result.ok) onClose();
  };

  return (
    <Modal open onClose={onClose} title={project ? "Edit project" : "New project"}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <Field label="Name">
            <Input
              autoFocus required maxLength={120} value={form.name} placeholder="Main Product"
              onChange={(e) => setForm((f) => ({
                ...f, name: e.target.value,
                code: codeTouched ? f.code : e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5),
              }))}
            />
          </Field>
          <Field label="Code">
            <Input required disabled={!!project} value={form.code} pattern="[A-Za-z0-9_\-]{2,12}" title="2–12 letters or numbers" onChange={(e) => { setCodeTouched(true); set("code")(e); }} />
          </Field>
        </div>
        <Field label="Description"><Textarea value={form.description} onChange={set("description")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          {project && (
            <>
              <Field label="Status">
                <Select value={form.status} onChange={set("status")}>
                  <option value="active">Active</option><option value="on_hold">On hold</option>
                  <option value="completed">Completed</option><option value="archived">Archived</option>
                </Select>
              </Field>
              <Field label="Start date"><Input type="date" value={form.start_date} onChange={set("start_date")} /></Field>
            </>
          )}
          <Field label="Target date"><Input type="date" value={form.target_date} onChange={set("target_date")} /></Field>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-semibold">Colour</legend>
          <div className="flex flex-wrap gap-2">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={form.color === c}
                onClick={() => setForm((f) => ({ ...f, color: c }))}
                className={cx("size-8 rounded-full transition", form.color === c && "ring-2 ring-primary ring-offset-2 ring-offset-surface")}
                style={{ background: c }}
              />
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>{project ? "Save" : "Create project"}</Button>
        </div>
      </form>
    </Modal>
  );
}

"use client";
/** Day notes: the same composer and list are used by My Day, the Notes page and projects. */
import { Archive, Pencil, Star } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { projectColor } from "@/lib/constants";
import { localTime, relativeDate } from "@/lib/dates";
import { useMyProjects, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { DayNote } from "@/lib/types";
import { useSession } from "./session";
import { Button, cx, Select, Textarea } from "./ui/kit";

/** Important notes first, then in the order they were written. */
export const sortNotes = (notes: DayNote[]) =>
  [...notes].sort((a, b) => Number(b.important) - Number(a.important) || a.created_at.localeCompare(b.created_at));

export function NoteComposer({ date, projectId, rows = 3, placeholder }: {
  date: string;
  /** Fixes the project; without it the writer may choose one. */
  projectId?: string;
  rows?: number;
  placeholder?: string;
}) {
  const { workspace } = useSession();
  const { visible } = useMyProjects();
  const write = useWrite();
  const [body, setBody] = useState("");
  const [important, setImportant] = useState(false);
  const [project, setProject] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (event: FormEvent | KeyboardEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    const result = await write(
      supabase().from("day_notes").insert({
        workspace_id: workspace.id,
        note_date: date,
        body: body.trim(),
        important,
        project_id: projectId ?? (project || null),
      }),
      "Note saved",
    );
    setBusy(false);
    if (result.ok) {
      setBody("");
      setImportant(false);
    }
  };

  return (
    <form onSubmit={save} className="@container space-y-2">
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && save(e)}
        rows={rows}
        maxLength={20000}
        placeholder={placeholder ?? "Write a note, a decision, something not to forget…"}
        aria-label="New note"
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          title="Mark as important"
          aria-label="Important"
          aria-pressed={important}
          onClick={() => setImportant(!important)}
          className={cx(
            "inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border text-[13px] font-medium transition @sm:px-3",
            important ? "border-warning/40 bg-warning-soft text-warning" : "border-line text-muted hover:bg-surface-2",
          )}
        >
          <Star className={cx("size-4", important && "fill-current")} /> <span className="hidden @sm:inline">Important</span>
        </button>
        {!projectId && visible.length > 0 && (
          <Select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project for this note" className="!h-9 min-w-0 flex-1 !text-[13px] @sm:max-w-48">
            <option value="">No project</option>
            {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        )}
        <Button type="submit" size="sm" variant="primary" busy={busy} disabled={!body.trim()} className="ml-auto shrink-0">Save note</Button>
      </div>
    </form>
  );
}

export function NoteItem({ note, showDate }: { note: DayNote; showDate?: boolean }) {
  const { today, tz } = useSession();
  const { visible } = useMyProjects();
  const write = useWrite();
  const [draft, setDraft] = useState<string | null>(null);
  const project = visible.find((p) => p.id === note.project_id);
  const update = (patch: Partial<DayNote>, message?: string) => write(supabase().from("day_notes").update(patch).eq("id", note.id), message);

  const archive = async () => {
    const result = await update({ archived_at: new Date().toISOString() });
    if (result.ok) toast.success("Note removed", { action: { label: "Undo", onClick: () => update({ archived_at: null }) } });
  };

  const saveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft?.trim()) return;
    const result = await update({ body: draft.trim() }, "Note updated");
    if (result.ok) setDraft(null);
  };

  return (
    <li className={cx("group rounded-xl px-3 py-2.5", note.important ? "bg-warning-soft/60" : "bg-surface-2/60")}>
      {draft === null ? (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{note.body}</p>
      ) : (
        <form onSubmit={saveEdit} className="space-y-2">
          <Textarea autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} maxLength={20000} aria-label="Edit note" />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
            <Button size="sm" variant="primary" type="submit">Save</Button>
          </div>
        </form>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-subtle">
        {showDate && <Link href={`/notes?date=${note.note_date}`} className="font-medium text-primary">{relativeDate(note.note_date, today)}</Link>}
        <span className="tabular-nums">{localTime(note.created_at, tz)}</span>
        {project && (
          <Link href={`/projects/${project.id}`} className="inline-flex items-center gap-1.5 hover:text-ink">
            <span className="size-2 rounded-full" style={{ background: projectColor(project.color) }} />
            {project.name}
          </Link>
        )}
        <span className="ml-auto flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => update({ important: !note.important })}
            aria-pressed={note.important}
            aria-label={note.important ? "Unmark as important" : "Mark as important"}
            title={note.important ? "Unmark as important" : "Mark as important"}
            className={cx("rounded-md p-1 hover:bg-surface", note.important ? "text-warning" : "opacity-0 focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100")}
          >
            <Star className={cx("size-3.5", note.important && "fill-current")} />
          </button>
          <button type="button" onClick={() => setDraft(note.body)} aria-label="Edit note" title="Edit" className="rounded-md p-1 opacity-0 hover:bg-surface hover:text-primary focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
            <Pencil className="size-3.5" />
          </button>
          <button type="button" onClick={archive} aria-label="Remove note" title="Remove" className="rounded-md p-1 opacity-0 hover:bg-surface hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
            <Archive className="size-3.5" />
          </button>
        </span>
      </div>
    </li>
  );
}

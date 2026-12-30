"use client";
import { File, FileText, FolderOpen, Lock, NotebookPen, Search, Upload, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type DragEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/session";
import { Badge, Button, Card, CardHeader, cx, EmptyState, Field, Input, ListSkeleton, Loadable, PageHeader, ProgressBar, Select } from "@/components/ui/kit";
import { Modal } from "@/components/ui/overlay";
import { CATEGORY_LABEL } from "@/lib/constants";
import { localDateOf, relativeDate } from "@/lib/dates";
import { useDocumentSearch, useDocuments, useMyProjects, useRefresh, useWrite } from "@/lib/data";
import { checkFile, formatBytes } from "@/lib/files";
import { supabase } from "@/lib/supabase/client";
import type { DocumentCategory } from "@/lib/types";
import { uploadFile } from "@/lib/upload";

export default function DocumentsPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Documents />
    </Suspense>
  );
}

const CATEGORIES = Object.keys(CATEGORY_LABEL) as DocumentCategory[];

function Documents() {
  const { today, tz } = useSession();
  const params = useSearchParams();
  const documents = useDocuments();
  const { visible } = useMyProjects();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [project, setProject] = useState("");
  const [creating, setCreating] = useState<"note" | "file" | null>(params.get("new") === "1" ? "note" : null);
  const search = useDocumentSearch(query);
  const searching = query.trim().length > 1;
  const base = searching ? (search.data ?? []) : (documents.data ?? []);
  const list = base.filter((d) => (!category || d.category === category) && (!project || d.project_id === project));
  const counts = CATEGORIES.map((c) => ({ c, n: (documents.data ?? []).filter((d) => d.category === c).length })).filter((x) => x.n);

  return (
    <>
      <PageHeader
        title="Documents"
        subtitle="Technical knowledge and attached files."
        actions={<>
          <Button onClick={() => setCreating("file")}><Upload className="size-4" /> Upload file</Button>
          <Button variant="primary" onClick={() => setCreating("note")}><NotebookPen className="size-4" /> New note</Button>
        </>}
      />
      {counts.length > 0 && (
        <ul className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
          {counts.map(({ c, n }) => (
            <li key={c}>
              <button type="button" aria-pressed={category === c} onClick={() => setCategory(category === c ? "" : c)} className="w-full text-left">
                <Card className={cx("flex items-center gap-3 p-3 transition hover:-translate-y-0.5", category === c && "!border-primary bg-primary-soft")}>
                  <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary"><FolderOpen className="size-5" /></span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold">{CATEGORY_LABEL[c]}</span>
                    <span className="text-xs text-subtle">{n} document{n > 1 ? "s" : ""}</span>
                  </span>
                </Card>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Card className="mb-4 flex flex-wrap gap-2 p-3">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search titles, tags and note text" className="!h-9 pl-9" aria-label="Search documents" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" className="!h-9 !w-auto">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
        </Select>
        <Select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project" className="!h-9 !w-auto">
          <option value="">All projects</option>
          {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Card>

      <Loadable queries={searching ? [documents, search] : [documents]}>
        {list.length ? (
          <Card>
            <CardHeader title={searching ? "Search results" : "Recent documents"} icon={FileText} count={list.length} />
            <ul className="p-2">
              {list.map((d) => (
                <li key={d.id}>
                  <Link href={`/documents/${d.id}`} className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition hover:bg-surface-2">
                    <span className={cx("grid size-10 shrink-0 place-items-center rounded-xl", d.kind === "file" ? "bg-info-soft text-info" : "bg-primary-soft text-primary")}>
                      {d.kind === "file" ? <File className="size-5" /> : <FileText className="size-5" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{d.title}</span>
                      <span className="block truncate text-xs text-subtle">
                        {CATEGORY_LABEL[d.category]} · updated {relativeDate(localDateOf(d.updated_at, tz), today).replace(/^(Today|Yesterday|Tomorrow)$/, (word) => word.toLowerCase())}
                        {d.tags.length > 0 && ` · ${d.tags.map((t) => `#${t}`).join(" ")}`}
                      </span>
                    </span>
                    {d.visibility === "private" ? <Badge icon={Lock}>Private</Badge> : <Badge tone="primary" icon={Users}>Project</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <Card>
            <EmptyState icon={FileText} title={searching || category || project ? "No matching documents" : "No documents yet"} action={<Button variant="primary" onClick={() => setCreating("note")}>Write a note</Button>} />
          </Card>
        )}
      </Loadable>
      {creating && <NewDocument kind={creating} onClose={() => setCreating(null)} />}
    </>
  );
}

function NewDocument({ kind, onClose }: { kind: "note" | "file"; onClose: () => void }) {
  const { workspace, storageReady } = useSession();
  const { visible, editable } = useMyProjects();
  const write = useWrite();
  const refresh = useRefresh();
  const router = useRouter();
  const [form, setForm] = useState({ title: "", category: "other", project: "", visibility: "private", tags: "" });
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value, ...(k === "project" && !e.target.value ? { visibility: "private" } : {}) }));

  const choose = (next: File | undefined) => {
    if (!next) return;
    const check = checkFile(next.name, next.size, next.type);
    setError(check.ok ? "" : check.error);
    setFile(check.ok ? next : null);
    if (check.ok) setForm((f) => ({ ...f, title: f.title || next.name }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (kind === "file" && !file) return setError("Choose a file first.");
    setBusy(true);
    setError("");
    let fileId: string | null = null;
    try {
      if (file) {
        setProgress(0);
        fileId = await uploadFile(file, setProgress);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
      setProgress(null);
      setBusy(false);
      return;
    }
    const result = await write<string>(
      supabase().rpc("create_document", {
        p_workspace: workspace.id, p_title: form.title, p_category: form.category,
        p_project: form.project || null, p_visibility: form.visibility,
        p_tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
        p_body: kind === "note" ? "" : null, p_file: fileId,
      }),
    );
    setBusy(false);
    if (!result.ok) return;
    await refresh();
    toast.success(kind === "note" ? "Note created" : "File uploaded");
    onClose();
    if (kind === "note") router.push(`/documents/${result.data}?edit=1`);
  };

  return (
    <Modal open onClose={onClose} title={kind === "note" ? "New note" : "Upload file"}>
      {kind === "file" && !storageReady ? (
        <p className="rounded-xl bg-warning-soft p-4 text-sm font-medium text-warning">
          File storage is not configured yet. Add the Cloudflare R2 settings and the Supabase secret key to <code>.env.local</code>, then restart. Notes work without it.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          {kind === "file" && (
            <label
              onDragOver={(e: DragEvent) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e: DragEvent) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); }}
              className={cx("flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed p-6 text-center transition", over ? "border-primary bg-primary-soft" : "border-line")}
            >
              <Upload className="size-6 text-primary" />
              <span className="mt-2 text-sm font-semibold">{file ? `${file.name} · ${formatBytes(file.size)}` : "Drop a file or click to choose"}</span>
              <span className="mt-1 text-xs text-subtle">PDF, Office, images, text and source files up to 25 MB. Never upload credentials or customer data exports.</span>
              <input type="file" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
            </label>
          )}
          <Field label="Title"><Input autoFocus={kind === "note"} required maxLength={300} value={form.title} onChange={set("title")} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category"><Select value={form.category} onChange={set("category")}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select></Field>
            <Field label="Project"><Select value={form.project} onChange={set("project")}><option value="">None</option>{visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Field label="Who can see it">
              <Select value={form.visibility} onChange={set("visibility")}>
                <option value="private">Only me</option>
                <option value="project" disabled={!editable.some((p) => p.id === form.project)}>Project members</option>
              </Select>
            </Field>
            <Field label="Tags"><Input value={form.tags} onChange={set("tags")} placeholder="api, auth" /></Field>
          </div>
          {progress !== null && <ProgressBar value={progress} />}
          {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy}>{kind === "note" ? "Create and write" : "Upload"}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

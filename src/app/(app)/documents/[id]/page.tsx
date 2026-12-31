"use client";
import { Archive, ArrowLeft, Download, ExternalLink, Eye, History, Pencil, Upload } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useSession } from "@/components/session";
import { Badge, Button, buttonClass, Card, CardHeader, cx, EmptyState, Input, Loadable, PageHeader, Segmented, Select, Textarea } from "@/components/ui/kit";
import { useUI } from "@/components/workspace-ui";
import { CATEGORY_LABEL } from "@/lib/constants";
import { localDateOf, localTime, relativeDate } from "@/lib/dates";
import { must, useDocument, useMyProjects, useTasks, useWrite } from "@/lib/data";
import { formatBytes } from "@/lib/files";
import { supabase } from "@/lib/supabase/client";
import { uploadFile } from "@/lib/upload";
import { useQuery } from "@tanstack/react-query";

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { userId, today, tz, storageReady } = useSession();
  const { editable, visible } = useMyProjects();
  const { openTask } = useUI();
  const document_ = useDocument(id);
  const tasks = useTasks();
  const write = useWrite();
  const [mode, setMode] = useState<"preview" | "edit">("preview");
  const [body, setBody] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [viewing, setViewing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const links = useQuery({
    queryKey: ["document-task-links", id],
    queryFn: () => must<{ task_id: string }[]>(supabase().from("document_task_links").select("task_id").eq("document_id", id)),
  });

  const doc = document_.data;
  const versions = [...(doc?.versions ?? [])].sort((a, b) => b.version_no - a.version_no);
  const current = versions.find((v) => v.id === doc?.current_version_id) ?? versions[0];
  const shown = viewing ? versions.find((v) => v.version_no === viewing) : current;
  const canEdit = !!doc && (doc.visibility === "private" ? doc.owner_user_id === userId : editable.some((p) => p.id === doc.project_id));
  const dirty = body !== null && body !== (current?.body_markdown ?? "");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("edit") === "1") setMode("edit");
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = async () => {
    setBusy(true);
    const result = await write(supabase().rpc("save_document_version", { p_document: id, p_body: body, p_note: note }), "Saved as a new revision");
    setBusy(false);
    if (result.ok) { setBody(null); setNote(""); setMode("preview"); }
  };

  const replace = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const fileId = await uploadFile(file, () => {});
      await write(supabase().rpc("save_document_version", { p_document: id, p_file: fileId, p_note: `Replaced with ${file.name}` }), "New version uploaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    }
    setBusy(false);
  };

  return (
    <Loadable queries={[document_]}>
      {!doc ? (
        <Card><EmptyState icon={Eye} title="Document not available" description="It does not exist, or you have no access to it." action={<Link href="/documents" className="font-semibold text-primary">Back to documents</Link>} /></Card>
      ) : (
        <>
          <Link href="/documents" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-subtle hover:text-primary"><ArrowLeft className="size-4" /> Documents</Link>
          <PageHeader
            title={doc.title}
            subtitle={<span className="flex flex-wrap items-center gap-2">
              <Badge tone="primary">{CATEGORY_LABEL[doc.category]}</Badge>
              <Badge>{doc.visibility === "private" ? "Only me" : (visible.find((p) => p.id === doc.project_id)?.name ?? "Project")}</Badge>
              {doc.tags.map((t) => <Badge key={t}>#{t}</Badge>)}
            </span>}
            actions={canEdit && <Button onClick={async () => {
              const result = await write(supabase().from("documents").update({ archived_at: new Date().toISOString() }).eq("id", id), "Document archived. Links are kept.");
              if (result.ok) router.push("/documents");
            }}><Archive className="size-4" /> Archive</Button>}
          />

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
            <Card className="min-h-96">
              {doc.kind === "note" ? (
                <div className="p-4 sm:p-6">
                  {canEdit && !viewing && (
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                      <Segmented label="Mode" value={mode} onChange={setMode} options={[{ value: "preview", label: "Preview", icon: Eye }, { value: "edit", label: "Write", icon: Pencil }]} />
                      {dirty && (
                        <div className="ml-auto flex flex-wrap items-center gap-2">
                          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Change note (optional)" className="!h-9 w-48" />
                          <Button size="sm" variant="ghost" onClick={() => setBody(null)}>Discard</Button>
                          <Button size="sm" variant="primary" busy={busy} onClick={save}>Save revision</Button>
                        </div>
                      )}
                    </div>
                  )}
                  {viewing && (
                    <p className="mb-4 flex items-center justify-between rounded-lg bg-info-soft px-3 py-2 text-sm font-medium text-info">
                      Viewing revision {viewing}
                      <Button size="sm" variant="ghost" onClick={() => setViewing(null)}>Back to current</Button>
                    </p>
                  )}
                  {mode === "edit" && canEdit && !viewing ? (
                    <Textarea
                      autoFocus
                      value={body ?? current?.body_markdown ?? ""}
                      onChange={(e) => setBody(e.target.value)}
                      onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "s" && (e.preventDefault(), dirty && save())}
                      placeholder="Write in Markdown…"
                      aria-label="Note text"
                      className="min-h-[55vh] font-mono !text-[13px]"
                    />
                  ) : (
                    // react-markdown does not render raw HTML, so note content cannot inject markup.
                    <div className="prose-devdesk">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{(viewing ? shown?.body_markdown : body ?? current?.body_markdown) || "_This note is empty._"}</ReactMarkdown>
                    </div>
                  )}
                </div>
              ) : (
                <FilePreview file={shown?.file ?? null} />
              )}
            </Card>

            <aside className="space-y-5">
              <Card>
                <CardHeader title="Versions" icon={History} count={versions.length} />
                <ul className="px-3 pb-3">
                  {versions.map((v) => (
                    <li key={v.id}>
                      <button type="button" onClick={() => setViewing(v.id === current?.id ? null : v.version_no)} className={cx("w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-surface-2", shown?.id === v.id && "bg-primary-soft")}>
                        <span className="font-semibold">v{v.version_no}</span>
                        <span className="ml-2 text-xs text-subtle">{relativeDate(localDateOf(v.created_at, tz), today)} {localTime(v.created_at, tz)}</span>
                        {(v.change_note || v.file) && <span className="block truncate text-xs text-muted">{v.change_note || v.file?.original_name}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
                {doc.kind === "file" && canEdit && storageReady && (
                  <label className={cx(buttonClass("secondary", "sm"), "mx-4 mb-4 cursor-pointer")}>
                    <Upload className="size-4" /> {busy ? "Uploading…" : "Upload new version"}
                    <input type="file" className="sr-only" disabled={busy} onChange={(e) => replace(e.target.files?.[0])} />
                  </label>
                )}
              </Card>
              <Card>
                <CardHeader title="Linked tasks" />
                <ul className="space-y-1 px-4 pb-3">
                  {links.data?.map((l) => {
                    const task = tasks.data?.find((t) => t.id === l.task_id);
                    return task && <li key={l.task_id}><button type="button" onClick={() => openTask(task.id)} className="block w-full truncate text-left text-sm font-semibold hover:text-primary"><span className="font-mono text-xs text-subtle">{task.ref}</span> {task.title}</button></li>;
                  })}
                </ul>
                <div className="px-4 pb-4">
                  <Select value="" aria-label="Link to a task" onChange={(e) => e.target.value && write(supabase().from("document_task_links").insert({ document_id: id, task_id: e.target.value }), "Linked")}>
                    <option value="">Link to a task…</option>
                    {tasks.data?.filter((t) => !links.data?.some((l) => l.task_id === t.id)).map((t) => <option key={t.id} value={t.id}>{t.ref} · {t.title}</option>)}
                  </Select>
                </div>
              </Card>
            </aside>
          </div>
        </>
      )}
    </Loadable>
  );
}

function FilePreview({ file }: { file: { id: string; original_name: string; mime_type: string; bytes: number } | null }) {
  const { storageReady } = useSession();
  if (!file) return <EmptyState icon={Eye} title="File details are not available" />;
  const inline = file.mime_type === "application/pdf" || file.mime_type.startsWith("image/");
  const url = `/api/files/${file.id}/download`;
  return (
    <div className="p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{file.original_name}</p>
          <p className="text-xs text-subtle">{file.mime_type} · {formatBytes(file.bytes)}</p>
        </div>
        {storageReady && inline && <a href={`${url}?inline=1`} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}><ExternalLink className="size-4" /> Open preview</a>}
        {storageReady && <a href={url} className={buttonClass("primary", "sm")}><Download className="size-4" /> Download</a>}
      </div>
      {!storageReady && <p className="mt-4 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">File storage is not configured, so this file cannot be opened.</p>}
      {storageReady && file.mime_type.startsWith("image/") && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${url}?inline=1`} alt={file.original_name} className="mt-4 max-h-[65vh] rounded-lg border border-line" />
      )}
    </div>
  );
}

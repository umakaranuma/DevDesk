"use client";
import { ClipboardList, FileText, GitCommitVertical, Link2, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { useSession } from "@/components/session";
import { PriorityBadge, StatusBadge } from "@/components/tasks/task-bits";
import { Badge, Button, Card, CardHeader, cx, EmptyState, Field, Input, ListSkeleton, Loadable, PageHeader, Segmented, Select, Textarea } from "@/components/ui/kit";
import { Drawer, Modal, useAsk } from "@/components/ui/overlay";
import { useUI } from "@/components/workspace-ui";
import { PRIORITIES, PRIORITY_META, STAGE_META } from "@/lib/constants";
import { formatDate, formatLongDate, formatMinutes, localDateOf } from "@/lib/dates";
import { useDocuments, useMyProjects, useRequirements, useTasks, useWrite, must } from "@/lib/data";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase/client";
import type { RequirementStage } from "@/lib/types";

type Row = NonNullable<ReturnType<typeof useRequirements>["data"]>[number];

const latest = (r: Row) => [...r.versions].sort((a, b) => b.version_no - a.version_no)[0];

export default function RequirementsPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Requirements />
    </Suspense>
  );
}

function Requirements() {
  const params = useSearchParams();
  const router = useRouter();
  const requirements = useRequirements();
  const [creating, setCreating] = useState(params.get("new") === "1");
  const [tab, setTab] = useState<"open" | "delivered" | "all">("open");
  const selected = requirements.data?.find((r) => r.id === params.get("id"));
  const open = (id: string | null) => router.replace(id ? `/requirements?id=${id}` : "/requirements", { scroll: false });

  const list = (requirements.data ?? []).filter((r) =>
    tab === "all" ? true : tab === "delivered" ? r.stage === "delivered" || r.stage === "rejected" : r.stage !== "delivered" && r.stage !== "rejected",
  );

  return (
    <>
      <PageHeader
        title="Requirements"
        subtitle="Track business requests, scope changes and decisions."
        actions={<Button variant="primary" onClick={() => setCreating(true)}><Plus className="size-4" /> New requirement</Button>}
      />
      <div className="mb-4">
        <Segmented label="Show" value={tab} onChange={setTab} options={[{ value: "open", label: "Open" }, { value: "delivered", label: "Closed" }, { value: "all", label: "All" }]} />
      </div>
      <Loadable queries={[requirements]}>
        {list.length ? (
          <Card>
            <CardHeader title="Requests" icon={ClipboardList} count={list.length} />
            <div className="scrollbar-thin overflow-x-auto p-2">
              <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="text-left text-xs font-semibold uppercase tracking-wide text-subtle">
                    <th className="px-3 py-2">Request</th><th className="px-3 py-2">Priority</th><th className="px-3 py-2">Stage</th>
                    <th className="px-3 py-2">Revision</th><th className="px-3 py-2">Target</th><th className="px-3 py-2">Tasks</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id} className="cursor-pointer border-t border-line hover:bg-surface-2/60" onClick={() => open(r.id)}>
                      <td className="max-w-sm px-3 py-3">
                        <button type="button" className="block w-full text-left">
                          <span className="block truncate font-semibold">{r.title}</span>
                          <span className="text-xs text-subtle"><span className="font-mono">{r.ref}</span>{r.requested_by && ` · ${r.requested_by}`}</span>
                        </button>
                      </td>
                      <td className="px-3 py-3"><PriorityBadge priority={r.priority} /></td>
                      <td className="px-3 py-3"><Badge tone={STAGE_META[r.stage].tone}>{STAGE_META[r.stage].label}</Badge></td>
                      <td className="px-3 py-3 font-semibold">v{r.current_revision}</td>
                      <td className="px-3 py-3 text-subtle">{latest(r)?.target_date ? formatDate(latest(r).target_date!) : "—"}</td>
                      <td className="px-3 py-3 text-subtle">{r.requirement_tasks.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ) : (
          <Card>
            <EmptyState icon={ClipboardList} title="No requests here" description="Record what was asked, by whom, and how the scope changes." action={<Button variant="primary" onClick={() => setCreating(true)}>New requirement</Button>} />
          </Card>
        )}
      </Loadable>

      <Drawer
        open={!!selected}
        onClose={() => open(null)}
        title={selected?.title ?? "Requirement"}
        header={selected && <span className="flex items-center gap-2"><span className="font-mono text-xs font-semibold text-subtle">{selected.ref}</span><Badge tone={STAGE_META[selected.stage].tone}>{STAGE_META[selected.stage].label}</Badge></span>}
      >
        {selected && <Detail key={selected.id} requirement={selected} />}
      </Drawer>
      {creating && <NewRequirement onClose={() => { setCreating(false); if (params.has("new")) open(null); }} onCreated={open} />}
    </>
  );
}

function NewRequirement({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { workspace } = useSession();
  const { visible, editable } = useMyProjects();
  const write = useWrite();
  const [form, setForm] = useState({ title: "", requested_by: "", source: "", priority: "medium", project: "", visibility: "private", description: "", acceptance: "", estimate: "", target: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value, ...(k === "project" && !e.target.value ? { visibility: "private" } : {}) }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await write<string>(
      supabase().rpc("create_requirement", {
        p_workspace: workspace.id, p_title: form.title, p_requested_by: form.requested_by, p_source: form.source,
        p_priority: form.priority, p_project: form.project || null, p_visibility: form.visibility,
        p_description: form.description, p_acceptance: form.acceptance,
        p_estimate_min: form.estimate ? Math.round(Number(form.estimate) * 60) : null, p_target_date: form.target || null,
      }),
      "Request recorded",
    );
    setBusy(false);
    if (result.ok) { onClose(); onCreated(result.data); }
  };

  return (
    <Modal open onClose={onClose} title="New requirement" wide>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2"><Input autoFocus required maxLength={300} value={form.title} onChange={set("title")} placeholder="Add payment support" /></Field>
        <Field label="Requested by"><Input value={form.requested_by} onChange={set("requested_by")} placeholder="Person or department" /></Field>
        <Field label="Source / context"><Input value={form.source} onChange={set("source")} placeholder="Meeting, email, ticket…" /></Field>
        <Field label="Priority"><Select value={form.priority} onChange={set("priority")}>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}</Select></Field>
        <Field label="Project"><Select value={form.project} onChange={set("project")}><option value="">None</option>{visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Who can see it">
          <Select value={form.visibility} onChange={set("visibility")}>
            <option value="private">Only me</option>
            <option value="project" disabled={!editable.some((p) => p.id === form.project)}>Project members</option>
          </Select>
        </Field>
        <Field label="Target date"><Input type="date" value={form.target} onChange={set("target")} /></Field>
        <Field label="Estimate (hours)"><Input type="number" min={0} step={0.5} value={form.estimate} onChange={set("estimate")} /></Field>
        <Field label="Description" className="sm:col-span-2"><Textarea value={form.description} onChange={set("description")} rows={4} /></Field>
        <Field label="Acceptance criteria" className="sm:col-span-2"><Textarea value={form.acceptance} onChange={set("acceptance")} /></Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>Record request</Button>
        </div>
      </form>
    </Modal>
  );
}

function Detail({ requirement: r }: { requirement: Row }) {
  const { userId, tz, workspace } = useSession();
  const { editable, visible } = useMyProjects();
  const { openTask } = useUI();
  const tasks = useTasks();
  const documents = useDocuments();
  const write = useWrite();
  const ask = useAsk();
  const [revising, setRevising] = useState(false);
  const canEdit = r.visibility === "private" ? r.owner_user_id === userId : editable.some((p) => p.id === r.project_id);
  const versions = [...r.versions].sort((a, b) => b.version_no - a.version_no);
  const current = versions[0];
  const linked = r.requirement_tasks.map((l) => tasks.data?.find((t) => t.id === l.task_id)).filter((t) => !!t);
  const links = useQuery({
    queryKey: ["requirement-documents", r.id],
    queryFn: () => must<{ document_id: string }[]>(supabase().from("document_requirement_links").select("document_id").eq("requirement_id", r.id)),
  });
  const docIds = new Set(links.data?.map((l) => l.document_id));

  const setStage = async (stage: RequirementStage) => {
    const patch: Record<string, unknown> = { stage };
    if (stage === "delivered") {
      const answer = await ask({
        title: "Record delivery",
        description: "A finished task is not proof of delivery. What shows this was delivered?",
        confirmLabel: "Mark delivered",
        fields: [{ name: "evidence", label: "Evidence (deployment, reviewed document…)", type: "textarea", required: true }],
      });
      if (!answer) return;
      patch.delivery_evidence = answer.evidence;
    }
    await write(supabase().from("requirements").update(patch).eq("id", r.id), "Stage updated");
  };

  const createTask = async () => {
    const id = crypto.randomUUID();
    const created = await write(
      supabase().from("tasks").insert({
        id, workspace_id: workspace.id, title: r.title, priority: r.priority, project_id: r.project_id,
        visibility: r.visibility, status: "backlog", source: r.ref,
        description: current?.description ?? "", acceptance_criteria: current?.acceptance_criteria ?? "",
      }),
      "Task created in the backlog",
    );
    if (!created.ok) return;
    await write(supabase().from("requirement_tasks").insert({ requirement_id: r.id, task_id: id, workspace_id: workspace.id }));
    openTask(id);
  };

  return (
    <div className="space-y-5 p-5">
      <div>
        <h2 className="text-xl font-semibold">{r.title}</h2>
        <p className="mt-1 text-sm text-subtle">
          {r.requested_by || "Requester not recorded"}{r.source && ` · ${r.source}`} · received {formatDate(r.received_date)}
          {r.project_id && ` · ${visible.find((p) => p.id === r.project_id)?.name ?? "Project"}`}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Stage">
          <Select value={r.stage} disabled={!canEdit} onChange={(e) => setStage(e.target.value as RequirementStage)}>
            {Object.entries(STAGE_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </Field>
        <Field label="Priority">
          <Select value={r.priority} disabled={!canEdit} onChange={(e) => write(supabase().from("requirements").update({ priority: e.target.value }).eq("id", r.id))}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}
          </Select>
        </Field>
      </div>
      {r.stage === "delivered" && <p className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success"><b>Delivered {r.delivered_at && formatDate(localDateOf(r.delivered_at, tz))}.</b> {r.delivery_evidence}</p>}

      {current && (
        <section className="rounded-xl border border-line p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Current scope · v{current.version_no}</h3>
            {canEdit && <Button size="sm" variant="soft" onClick={() => setRevising(true)}>Record a change</Button>}
          </div>
          <p className="whitespace-pre-wrap text-sm">{current.description || <span className="text-subtle">No description.</span>}</p>
          {current.acceptance_criteria && <p className="mt-3 whitespace-pre-wrap text-sm"><b>Acceptance:</b> {current.acceptance_criteria}</p>}
          <p className="mt-3 text-xs text-subtle">
            {current.estimate_min ? `Estimate ${formatMinutes(current.estimate_min)}` : "Not estimated"}
            {current.target_date && ` · target ${formatLongDate(current.target_date)}`}
          </p>
        </section>
      )}

      <section>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Link2 className="size-4 text-primary" /> Linked tasks</h3>
        <ul className="space-y-1.5">
          {linked.map((t) => (
            <li key={t.id} className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2">
              <button type="button" onClick={() => openTask(t.id)} className="min-w-0 flex-1 truncate text-left text-sm font-semibold"><span className="font-mono text-xs text-subtle">{t.ref}</span> {t.title}</button>
              <StatusBadge status={t.status} />
              {canEdit && <button type="button" aria-label="Unlink task" onClick={() => write(supabase().from("requirement_tasks").delete().eq("requirement_id", r.id).eq("task_id", t.id))} className="text-subtle hover:text-danger"><X className="size-4" /></button>}
            </li>
          ))}
        </ul>
        {canEdit && (
          <div className="mt-2 flex gap-2">
            <Select value="" aria-label="Link an existing task" onChange={(e) => e.target.value && write(supabase().from("requirement_tasks").insert({ requirement_id: r.id, task_id: e.target.value, workspace_id: r.workspace_id }), "Task linked")}>
              <option value="">Link a task…</option>
              {tasks.data?.filter((t) => !r.requirement_tasks.some((l) => l.task_id === t.id)).map((t) => <option key={t.id} value={t.id}>{t.ref} · {t.title}</option>)}
            </Select>
            <Button onClick={createTask}><Plus className="size-4" /> New task</Button>
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><FileText className="size-4 text-primary" /> Documents</h3>
        <ul className="space-y-1">
          {documents.data?.filter((d) => docIds.has(d.id)).map((d) => <li key={d.id}><Link href={`/documents/${d.id}`} className="text-sm font-semibold text-primary">{d.title}</Link></li>)}
        </ul>
        {canEdit && (
          <Select className="mt-2" value="" aria-label="Link a document" onChange={(e) => e.target.value && write(supabase().from("document_requirement_links").insert({ requirement_id: r.id, document_id: e.target.value }), "Document linked")}>
            <option value="">Link a document…</option>
            {documents.data?.filter((d) => !docIds.has(d.id)).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </Select>
        )}
      </section>

      <section>
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><GitCommitVertical className="size-4 text-primary" /> Change history</h3>
        <ol className="space-y-3">
          {versions.map((v) => (
            <li key={v.version_no} className={cx("rounded-xl border p-3", v.version_no === r.current_revision ? "border-primary/40" : "border-line")}>
              <p className="flex items-center justify-between text-sm font-semibold">
                <span>{v.change_reason || "Original scope"}</span>
                <Badge tone={v.version_no === r.current_revision ? "primary" : "neutral"}>v{v.version_no}</Badge>
              </p>
              <p className="mt-0.5 text-xs text-subtle">
                {formatDate(localDateOf(v.created_at, tz))}{v.estimate_min ? ` · estimate ${formatMinutes(v.estimate_min)}` : ""}{v.approval_context && ` · ${v.approval_context}`}
              </p>
              {v.impact && <p className="mt-1 text-sm text-muted">Impact: {v.impact}</p>}
              {v.version_no !== r.current_revision && v.description && <details className="mt-1 text-sm text-muted"><summary className="cursor-pointer text-xs font-semibold text-primary">Show scope</summary><p className="mt-1 whitespace-pre-wrap">{v.description}</p></details>}
            </li>
          ))}
        </ol>
      </section>
      {canEdit && <Button size="sm" variant="ghost" onClick={() => write(supabase().from("requirements").update({ archived_at: new Date().toISOString() }).eq("id", r.id), "Request archived")}>Archive request</Button>}
      {revising && current && <Revise requirement={r} current={current} onClose={() => setRevising(false)} />}
    </div>
  );
}

function Revise({ requirement, current, onClose }: { requirement: Row; current: Row["versions"][number]; onClose: () => void }) {
  const write = useWrite();
  const [form, setForm] = useState({
    description: current.description, acceptance: current.acceptance_criteria,
    estimate: current.estimate_min ? String(current.estimate_min / 60) : "", target: current.target_date ?? "",
    reason: "", approval: "", impact: "",
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await write(
      supabase().rpc("add_requirement_version", {
        p_requirement: requirement.id, p_description: form.description, p_acceptance: form.acceptance,
        p_estimate_min: form.estimate ? Math.round(Number(form.estimate) * 60) : null, p_target_date: form.target || null,
        p_change_reason: form.reason, p_approval_context: form.approval, p_impact: form.impact,
      }),
      "New revision saved",
    );
    setBusy(false);
    if (result.ok) onClose();
  };

  return (
    <Modal open onClose={onClose} title={`Record a scope change · v${requirement.current_revision + 1}`} description="Earlier revisions are kept unchanged." wide>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="What changed and why" className="sm:col-span-2"><Input autoFocus required value={form.reason} onChange={set("reason")} placeholder="Refund support added" /></Field>
        <Field label="Scope" className="sm:col-span-2"><Textarea rows={4} value={form.description} onChange={set("description")} /></Field>
        <Field label="Acceptance criteria" className="sm:col-span-2"><Textarea value={form.acceptance} onChange={set("acceptance")} /></Field>
        <Field label="Revised estimate (hours)"><Input type="number" min={0} step={0.5} value={form.estimate} onChange={set("estimate")} /></Field>
        <Field label="Revised target date"><Input type="date" value={form.target} onChange={set("target")} /></Field>
        <Field label="Impact on current work"><Input value={form.impact} onChange={set("impact")} placeholder="+1 working day" /></Field>
        <Field label="Approved by / context"><Input value={form.approval} onChange={set("approval")} /></Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>Save revision</Button>
        </div>
      </form>
    </Modal>
  );
}

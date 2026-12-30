"use client";
import { CheckCircle2, CircleX, Plus, Rocket, RotateCcw, Sparkles, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useSession } from "@/components/session";
import { StatusBadge } from "@/components/tasks/task-bits";
import { Badge, Button, Card, cx, EmptyState, Field, Input, Loadable, PageHeader, ProgressBar, Select, Textarea } from "@/components/ui/kit";
import { Modal, useAsk } from "@/components/ui/overlay";
import { useUI } from "@/components/workspace-ui";
import { TYPE_LABEL } from "@/lib/constants";
import { formatDate, fromLocalInput, localDateOf, localTime, toLocalInput } from "@/lib/dates";
import { useMembers, useMyProjects, useReleases, useTasks, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { Release, TaskRow } from "@/lib/types";

const STATUS_TONE = { draft: "primary", ready: "warning", released: "success", cancelled: "neutral" } as const;
const RESULT = {
  success: { tone: "success", icon: CheckCircle2, label: "Success" },
  failed: { tone: "danger", icon: CircleX, label: "Failed" },
  rolled_back: { tone: "warning", icon: RotateCcw, label: "Rolled back" },
} as const;

export default function ReleasesPage() {
  const releases = useReleases();
  const { visible, editable } = useMyProjects();
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const list = releases.data ?? [];
  const current = list.find((r) => r.id === selected) ?? list.find((r) => r.status === "draft" || r.status === "ready") ?? list[0];

  return (
    <>
      <PageHeader
        title="Releases"
        subtitle="Plan versions and record deployment outcomes."
        actions={editable.length > 0 && <Button variant="primary" onClick={() => setCreating(true)}><Plus className="size-4" /> New release</Button>}
      />
      <Loadable queries={[releases]}>
        {current ? (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
            <ul className="scrollbar-thin flex gap-2 overflow-x-auto lg:flex-col">
              {list.map((r) => (
                <li key={r.id} className="shrink-0 lg:shrink">
                  <button type="button" onClick={() => setSelected(r.id)} aria-current={r.id === current.id} className="w-56 text-left lg:w-full">
                    <Card className={cx("p-3 transition hover:border-primary/40", r.id === current.id && "!border-primary ring-2 ring-primary/15")}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold">{r.version}</span>
                        <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
                      </div>
                      <p className="mt-1 truncate text-sm">{r.title}</p>
                      <p className="text-xs text-subtle">{visible.find((p) => p.id === r.project_id)?.name}</p>
                    </Card>
                  </button>
                </li>
              ))}
            </ul>
            <ReleaseDetail key={current.id} release={current} />
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={Rocket}
              title="No releases yet"
              description={editable.length ? "Plan a version, link finished work, and record each deployment attempt." : "Releases belong to a project. Create a project first."}
              action={editable.length ? <Button variant="primary" onClick={() => setCreating(true)}>Plan a release</Button> : undefined}
            />
          </Card>
        )}
      </Loadable>
      {creating && <NewRelease onClose={() => setCreating(false)} onCreated={setSelected} />}
    </>
  );
}

function NewRelease({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { editable } = useMyProjects();
  const write = useWrite();
  const [form, setForm] = useState({ project_id: "", version: "", title: "", target_date: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const project = editable.find((p) => p.id === (form.project_id || editable[0]?.id));
    if (!project) return;
    setBusy(true);
    const result = await write<{ id: string }>(
      supabase().from("releases").insert({
        project_id: project.id, workspace_id: project.workspace_id, version: form.version.trim(), title: form.title.trim(), target_date: form.target_date || null,
      }).select("id").single(),
      "Release planned",
    );
    setBusy(false);
    if (result.ok) { onCreated(result.data.id); onClose(); }
  };

  return (
    <Modal open onClose={onClose} title="New release">
      <form onSubmit={submit} className="space-y-3">
        <Field label="Project"><Select value={form.project_id || editable[0]?.id} onChange={set("project_id")}>{editable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <div className="grid grid-cols-[120px_1fr] gap-3">
          <Field label="Version"><Input autoFocus required value={form.version} onChange={set("version")} placeholder="v1.4.0" maxLength={60} /></Field>
          <Field label="Title"><Input required value={form.title} onChange={set("title")} placeholder="Payment update" maxLength={200} /></Field>
        </div>
        <Field label="Planned date"><Input type="date" value={form.target_date} onChange={set("target_date")} /></Field>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>Create</Button>
        </div>
      </form>
    </Modal>
  );
}

function ReleaseDetail({ release }: { release: Release }) {
  const { tz } = useSession();
  const { editable, visible } = useMyProjects();
  const { openTask } = useUI();
  const tasks = useTasks();
  const members = useMembers();
  const write = useWrite();
  const ask = useAsk();
  const [notes, setNotes] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const canEdit = editable.some((p) => p.id === release.project_id);
  const checks = [...release.release_checks].sort((a, b) => a.position - b.position);
  const applicable = checks.filter((c) => c.required);
  const checked = applicable.filter((c) => c.checked_at).length;
  const linked = release.release_tasks.map((l) => tasks.data?.find((t) => t.id === l.task_id)).filter((t): t is TaskRow => !!t);
  const candidates = (tasks.data ?? []).filter((t) => t.project_id === release.project_id && !release.release_tasks.some((l) => l.task_id === t.id));
  const deployments = [...release.deployments].sort((a, b) => b.attempted_at.localeCompare(a.attempted_at));
  const live = deployments.find((d) => d.environment === "production");

  const setStatus = async (status: string) => {
    if (status === "released" && !(live?.result === "success")) {
      const answer = await ask({
        title: "No successful production deployment recorded",
        description: "A release counts as delivered only when a production deployment succeeded. Record one first, or confirm it happened elsewhere.",
        confirmLabel: "Mark released anyway",
        danger: true,
      });
      if (!answer) return;
    }
    await write(supabase().from("releases").update({ status }).eq("id", release.id), "Release updated");
  };

  const draftNotes = () => {
    const group = (label: string, items: TaskRow[]) => (items.length ? `${label}\n${items.map((t) => `- ${t.title} (${t.ref})`).join("\n")}` : "");
    const done = linked.filter((t) => t.status === "completed");
    setNotes([
      group("Features and improvements", done.filter((t) => t.type !== "bug")),
      group("Fixes", done.filter((t) => t.type === "bug")),
    ].filter(Boolean).join("\n\n") || "No completed work is linked yet.");
  };

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold"><span className="font-mono">{release.version}</span> · {release.title}</h2>
            <p className="text-sm text-subtle">
              {visible.find((p) => p.id === release.project_id)?.name}
              {release.target_date && ` · planned ${formatDate(release.target_date, { day: "numeric", month: "long" })}`}
            </p>
          </div>
          <Select value={release.status} disabled={!canEdit} onChange={(e) => setStatus(e.target.value)} aria-label="Release status" className="!w-36">
            <option value="draft">Draft</option><option value="ready">Ready</option><option value="released">Released</option><option value="cancelled">Cancelled</option>
          </Select>
        </div>
        <p className={cx("mt-3 rounded-lg px-3 py-2 text-sm font-medium", live?.result === "success" ? "bg-success-soft text-success" : "bg-surface-2 text-muted")}>
          {live ? `Latest production deployment: ${RESULT[live.result].label.toLowerCase()} on ${formatDate(localDateOf(live.attempted_at, tz))}.` : "No production deployment recorded for this version."}
        </p>
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <Card className="p-5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-semibold">Release checklist</h3>
            <span className="text-xs font-semibold text-subtle">{checked}/{applicable.length}</span>
          </div>
          <ProgressBar value={applicable.length ? checked / applicable.length : 0} />
          <ul className="mt-3 space-y-1">
            {checks.map((c) => (
              <li key={c.id} className="group flex items-center gap-2">
                <label className={cx("flex flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2", !c.required && "text-subtle line-through")}>
                  <input
                    type="checkbox" checked={!!c.checked_at} disabled={!canEdit || !c.required}
                    onChange={() => write(supabase().from("release_checks").update({ checked_at: c.checked_at ? null : new Date().toISOString() }).eq("id", c.id))}
                    className="size-4 accent-[var(--primary)]"
                  />
                  {c.title}
                </label>
                {canEdit && (
                  <button type="button" onClick={() => write(supabase().from("release_checks").update({ required: !c.required, checked_at: null }).eq("id", c.id))} className="text-xs font-semibold text-subtle opacity-0 hover:text-primary focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
                    {c.required ? "Not applicable" : "Applies"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5">
          <h3 className="mb-2 font-semibold">Features and fixes</h3>
          <ul className="space-y-1.5">
            {linked.map((t) => (
              <li key={t.id} className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2">
                <button type="button" onClick={() => openTask(t.id)} className="min-w-0 flex-1 truncate text-left text-sm font-semibold">{t.title}</button>
                <Badge>{TYPE_LABEL[t.type]}</Badge>
                <StatusBadge status={t.status} />
                {canEdit && <button type="button" aria-label="Remove from release" onClick={() => write(supabase().from("release_tasks").delete().eq("release_id", release.id).eq("task_id", t.id))} className="text-subtle hover:text-danger"><X className="size-4" /></button>}
              </li>
            ))}
            {!linked.length && <li className="text-sm text-subtle">No tasks linked.</li>}
          </ul>
          {canEdit && (
            <Select className="mt-3" value="" aria-label="Add a task" onChange={(e) => e.target.value && write(supabase().from("release_tasks").insert({ release_id: release.id, task_id: e.target.value }))}>
              <option value="">Link a project task…</option>
              {candidates.map((t) => <option key={t.id} value={t.id}>{t.ref} · {t.title}{t.status === "completed" ? " (done)" : ""}</option>)}
            </Select>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="mr-auto font-semibold">Release notes</h3>
          {canEdit && <Button size="sm" variant="ghost" onClick={draftNotes}><Sparkles className="size-4" /> Draft from tasks</Button>}
          {notes !== null && notes !== release.notes && (
            <Button size="sm" variant="primary" onClick={async () => { if ((await write(supabase().from("releases").update({ notes }).eq("id", release.id), "Notes saved")).ok) setNotes(null); }}>Save notes</Button>
          )}
        </div>
        <Textarea rows={6} disabled={!canEdit} value={notes ?? release.notes} onChange={(e) => setNotes(e.target.value)} placeholder="What changes for users in this version?" aria-label="Release notes" />
      </Card>

      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Deployment history</h3>
          {canEdit && <Button size="sm" variant="soft" onClick={() => setRecording(true)}><Rocket className="size-4" /> Record deployment</Button>}
        </div>
        <ul className="space-y-2">
          {deployments.map((d) => {
            const r = RESULT[d.result];
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line px-3 py-2.5">
                <Badge tone={r.tone} icon={r.icon}>{r.label}</Badge>
                <span className="text-sm font-semibold capitalize">{d.environment}</span>
                <span className="text-xs text-subtle">{formatDate(localDateOf(d.attempted_at, tz))} {localTime(d.attempted_at, tz)} · {members.data?.find((m) => m.user_id === d.actor_id)?.profile.display_name ?? "Member"}</span>
                {d.reference && <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{d.reference}</code>}
                {d.notes && <p className="w-full text-sm text-muted">{d.notes}</p>}
              </li>
            );
          })}
          {!deployments.length && <li className="text-sm text-subtle">Nothing recorded. Failed and rolled-back attempts are kept too.</li>}
        </ul>
      </Card>
      {recording && <RecordDeployment release={release} onClose={() => setRecording(false)} />}
    </div>
  );
}

function RecordDeployment({ release, onClose }: { release: Release; onClose: () => void }) {
  const { tz } = useSession();
  const write = useWrite();
  const [form, setForm] = useState({ environment: "staging", result: "success", when: toLocalInput(new Date(), tz), reference: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await write(
      supabase().from("deployments").insert({
        release_id: release.id, workspace_id: release.workspace_id, environment: form.environment, result: form.result,
        attempted_at: fromLocalInput(form.when, tz), reference: form.reference.trim(), notes: form.notes.trim(),
      }),
      "Deployment recorded",
    );
    setBusy(false);
    if (result.ok) onClose();
  };

  return (
    <Modal open onClose={onClose} title="Record deployment" description={`${release.version} · attempts cannot be edited afterwards`}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Environment"><Select value={form.environment} onChange={set("environment")}><option value="dev">Development</option><option value="staging">Staging</option><option value="production">Production</option></Select></Field>
          <Field label="Outcome"><Select value={form.result} onChange={set("result")}><option value="success">Success</option><option value="failed">Failed</option><option value="rolled_back">Rolled back</option></Select></Field>
        </div>
        <Field label="When"><Input type="datetime-local" required value={form.when} onChange={set("when")} /></Field>
        <Field label="Build or commit reference"><Input value={form.reference} onChange={set("reference")} placeholder="a1b2c3d" /></Field>
        <Field label="Notes"><Textarea value={form.notes} onChange={set("notes")} /></Field>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>Record</Button>
        </div>
      </form>
    </Modal>
  );
}

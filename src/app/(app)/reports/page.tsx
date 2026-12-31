"use client";
import { useQuery } from "@tanstack/react-query";
import { Archive, Briefcase, Copy, Eye, FileBarChart, Pencil, Printer, RefreshCw, Save, Send, Share2, Users } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import { toast } from "sonner";
import { ReportDocument } from "@/components/report-view";
import { useSession } from "@/components/session";
import { Badge, Button, Card, CardHeader, cx, EmptyState, Field, Input, ListSkeleton, Loadable, PageHeader, Segmented, Select, Textarea } from "@/components/ui/kit";
import { Modal, useAsk } from "@/components/ui/overlay";
import { addDays, formatDate, formatMinutes, localDateOf, monthRange, nextWorkingDay, utcRange, weekRange } from "@/lib/dates";
import { fetchAll, useDayPlan, useMembers, useMyProjects, usePublications, useReleases, useReports, useTasks, useWrite } from "@/lib/data";
import { buildReport, plainReport, renderReport, reportTitle, STATUS_EVENTS, type ReportInput } from "@/lib/reports";
import { supabase } from "@/lib/supabase/client";
import type { Activity, Publication, Report, ReportType } from "@/lib/types";

type Tab = ReportType | "saved" | "published";
type Variant = "detailed" | "management";

export default function ReportsPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Reports />
    </Suspense>
  );
}

function Reports() {
  const { role, today } = useSession();
  const params = useSearchParams();
  const requested = params.get("type");
  const [tab, setTab] = useState<Tab>(
    requested === "daily" || requested === "weekly" || requested === "monthly" ? requested : role === "manager" ? "published" : "daily",
  );
  const dateParam = params.get("date") ?? "";
  const [date, setDate] = useState(/^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today);
  const [project, setProject] = useState("");
  const { visible } = useMyProjects();
  const building = tab === "daily" || tab === "weekly" || tab === "monthly";

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Reports" subtitle="Summaries built only from recorded work. Review before you share." />
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <Segmented
          label="Report view"
          value={tab}
          onChange={setTab}
          options={[
            { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" },
            { value: "saved", label: "Saved" }, { value: "published", label: "Published" },
          ]}
        />
        {building && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Report date" className="!h-9 !w-auto" />
            <Select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project" className="!h-9 !w-auto">
              <option value="">All my work</option>
              {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </div>
        )}
      </div>
      {building && <Builder key={`${tab}|${date}|${project}`} type={tab} date={date} project={project || null} />}
      {tab === "saved" && <Saved />}
      {tab === "published" && <Published />}
    </div>
  );
}

/** Everything a report for this period is built from. */
function useReportInput(type: ReportType, date: string, projectId: string | null) {
  const { userId, tz, workspace } = useSession();
  const { start, end } =
    type === "daily" ? { start: date, end: date } : type === "weekly" ? weekRange(date, workspace.week_start) : monthRange(date);
  const { from, to } = utcRange(start, end, tz);
  const nextDay = nextWorkingDay(end, workspace.working_days);

  const active = useTasks();
  const archived = useTasks({ archived: true });
  const releases = useReleases();
  const plan = useDayPlan(nextDay);
  const events = useQuery({
    queryKey: ["report-events", from, to],
    queryFn: async () => {
      const base = () => supabase().from("activity_logs").select("*").eq("workspace_id", workspace.id).is("archived_at", null);
      // Status history reaches back before the period, so the state at the cutoff can be rebuilt.
      const [history, period] = await Promise.all([
        fetchAll<Activity>((a, b) => base().in("event_type", [...STATUS_EVENTS]).order("occurred_at").order("id").range(a, b), 50000),
        fetchAll<Activity>((a, b) => base().gte("occurred_at", from).lt("occurred_at", to).order("occurred_at").order("id").range(a, b)),
      ]);
      return [...new Map([...history, ...period].map((e) => [e.id, e])).values()];
    },
  });
  const time = useQuery({
    queryKey: ["report-time", from, to],
    queryFn: () =>
      fetchAll<{ task_id: string | null; start_at: string; duration_min: number }>((a, b) =>
        supabase().from("time_entries").select("task_id, start_at, duration_min").eq("user_id", userId)
          .gte("start_at", from).lt("start_at", to).order("start_at").order("id").range(a, b)),
  });

  const queries = [active, archived, releases, plan, events, time];
  const ready = queries.every((q) => q.data !== undefined);
  const input: ReportInput | null = ready
    ? {
        type, start, end, tz, userId, projectId,
        tasks: [...active.data!, ...archived.data!],
        events: events.data!,
        timeEntries: time.data!,
        plan: { date: nextDay, taskIds: (plan.data?.entries ?? []).filter((e) => !e.removed_at).sort((a, b) => a.position - b.position).map((e) => e.task_id) },
        releases: releases.data!.filter((r) => !projectId || r.project_id === projectId),
      }
    : null;
  return { input, queries, start, end };
}

function Builder({ type, date, project }: { type: ReportType; date: string; project: string | null }) {
  const { workspace, today } = useSession();
  const { input, queries, start, end } = useReportInput(type, date, project);
  const reports = useReports();
  const write = useWrite();
  const ask = useAsk();
  const [variant, setVariant] = useState<Variant>("detailed");
  const [drafts, setDrafts] = useState<Partial<Record<Variant, string>>>({});
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [editing, setEditing] = useState(false);

  const snapshot = useMemo(() => (input ? buildReport(input) : null), [input]);
  const saved = (reports.data ?? [])
    .filter((r) => r.report_type === type && r.period_start === start && r.project_id === project)
    .sort((a, b) => b.revision_no - a.revision_no)[0];
  const title = reportTitle(type, start, end);
  const generated = snapshot ? renderReport(snapshot, { management: variant === "management" }) : "";
  const stored = variant === "detailed" ? saved?.edited_body : undefined;
  const text = drafts[variant] ?? stored ?? generated;
  const unsaved = !saved || text !== saved.edited_body;

  const regenerate = async () => {
    if (text !== generated) {
      const answer = await ask({ title: "Replace this draft?", description: "Your edits will be replaced by a new draft from recorded activity. Saved revisions are kept.", confirmLabel: "Regenerate", danger: true });
      if (!answer) return;
    }
    setDrafts((d) => ({ ...d, [variant]: generated }));
  };

  const save = async () => {
    setBusy(true);
    const result = await write<string>(
      supabase().rpc("save_report", {
        p_workspace: workspace.id, p_type: type, p_start: start, p_end: end, p_title: title,
        p_snapshot: snapshot, p_body: text, p_project: project,
      }),
      "Draft saved as a new revision",
    );
    setBusy(false);
    return result.ok ? result.data : null;
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${title}\n\n${plainReport(text)}`);
      toast.success("Copied to the clipboard");
    } catch {
      toast.error("Your browser blocked copying. Select the text and copy it instead.");
    }
  };

  return (
    <Loadable queries={[...queries, reports]}>
      {snapshot && (
        <>
          <Card className="no-print overflow-hidden">
            <header className="border-b border-line bg-primary-soft/40 px-4 py-4 sm:px-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[13px] font-semibold text-primary">{title.split(" · ")[0]}</p>
                  <h2 className="mt-0.5 text-xl font-semibold tracking-tight">{title.split(" · ")[1]}</h2>
                </div>
                {saved ? <Badge tone={unsaved ? "warning" : "success"}>{unsaved ? "Unsaved changes" : `Revision ${saved.revision_no} saved`}</Badge> : <Badge>Not saved yet</Badge>}
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
                <Figure label="Completed" value={snapshot.completed.length} hint={snapshot.reopened.length ? `${snapshot.reopened.length} reopened` : undefined} />
                <Figure label="In progress" value={snapshot.inProgress.length} hint={snapshot.trackedMinutes ? `${formatMinutes(snapshot.trackedMinutes)} tracked` : undefined} />
                <Figure label="Blockers" value={snapshot.blocked.length} warn={snapshot.blocked.length > 0} />
              </dl>
            </header>

            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
              <Segmented label="Audience" value={variant} onChange={setVariant} options={[{ value: "detailed", label: "For team", icon: Users }, { value: "management", label: "For management", icon: Briefcase }]} />
              <div className="ml-auto flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={regenerate}><RefreshCw className="size-4" /> Regenerate</Button>
                <Button size="sm" aria-pressed={editing} onClick={() => setEditing(!editing)}>
                  {editing ? <><Eye className="size-4" /> Preview</> : <><Pencil className="size-4" /> Edit text</>}
                </Button>
              </div>
            </div>

            {editing ? (
              <div className="p-4 sm:p-5">
                <Textarea
                  value={text}
                  onChange={(e) => setDrafts((d) => ({ ...d, [variant]: e.target.value }))}
                  aria-label="Report draft"
                  className="min-h-[46vh] !text-sm !leading-7"
                />
                <p className="mt-2 text-xs text-subtle">Start a line with ## for a section title, or with - for a point.</p>
              </div>
            ) : (
              <ReportDocument markdown={text} />
            )}

            <footer className="border-t border-line bg-surface-2/40 px-4 py-3 sm:px-5">
              <p className="mb-3 text-xs text-subtle">
                {end >= today ? "This period is still running." : `Status as of the end of ${formatDate(end)}.`} Private items appear here because only you can see this draft.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button onClick={copy}><Copy className="size-4" /> Copy</Button>
                <Button onClick={() => window.print()}><Printer className="size-4" /> Print / PDF</Button>
                <Button onClick={() => setPublishing(true)}><Share2 className="size-4" /> Publish summary</Button>
                <Button variant="primary" busy={busy} disabled={!unsaved || !text.trim()} onClick={save}><Save className="size-4" /> Save draft</Button>
              </div>
            </footer>
          </Card>
          <PrintCopy title={title} body={text} />
          {publishing && input && (
            <Publish input={input} title={title} draft={text} savedId={saved && !unsaved ? saved.id : null} project={project} onSave={save} onClose={() => setPublishing(false)} />
          )}
        </>
      )}
    </Loadable>
  );
}

function Figure({ label, value, hint, warn }: { label: string; value: number; hint?: string; warn?: boolean }) {
  return (
    <div className={cx("rounded-xl px-3 py-2.5", warn ? "bg-warning-soft text-warning" : "bg-surface")}>
      <dd className="text-2xl font-semibold leading-tight tabular-nums">{value}</dd>
      <dt className={cx("text-xs font-medium", !warn && "text-subtle")}>{label}{hint && ` · ${hint}`}</dt>
    </div>
  );
}

/** The shareable version starts from project-visible records only, never from private ones. */
function sharedText(input: ReportInput, projectId: string) {
  const tasks = input.tasks.filter((t) => t.visibility === "project" && t.project_id === projectId);
  return renderReport(
    buildReport({
      ...input,
      projectId,
      tasks,
      events: input.events.filter((e) => e.visibility === "project" && e.project_id === projectId),
      timeEntries: [],
      releases: input.releases?.filter((r) => r.project_id === projectId),
    }),
    { management: true },
  );
}

function Publish({ input, title, draft, savedId, project, onSave, onClose }: {
  input: ReportInput; title: string; draft: string; savedId: string | null; project: string | null;
  onSave: () => Promise<string | null>; onClose: () => void;
}) {
  const { editable } = useMyProjects();
  const write = useWrite();
  const [target, setTarget] = useState(editable.find((p) => p.id === project)?.id ?? editable[0]?.id ?? "");
  const [body, setBody] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const text = body ?? (target ? sharedText(input, target) : "");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const reportId = savedId ?? (await onSave());
    if (reportId) {
      const result = await write(supabase().rpc("publish_report", { p_report: reportId, p_project: target, p_body: text }), "Summary published");
      if (result.ok) onClose();
    }
    setBusy(false);
  };

  return (
    <Modal open onClose={onClose} title="Publish a summary" description={`${title} · project members and managers with access will see exactly this text.`} wide>
      {!editable.length ? (
        <p className="rounded-xl bg-warning-soft p-4 text-sm text-warning">You need editor access to a project before you can publish to it.</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Field label="Project">
            <Select value={target} onChange={(e) => { setTarget(e.target.value); setBody(null); setReviewed(false); }}>
              {editable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold">Published text</p>
              <Button size="sm" variant="ghost" aria-pressed={editing} onClick={() => setEditing(!editing)}>
                {editing ? <><Eye className="size-4" /> Preview</> : <><Pencil className="size-4" /> Edit text</>}
              </Button>
            </div>
            {editing ? (
              <Textarea value={text} onChange={(e) => { setBody(e.target.value); setReviewed(false); }} aria-label="Published text" className="min-h-[34vh] !text-sm !leading-7" />
            ) : (
              <div className="rounded-xl border border-line"><ReportDocument markdown={text} /></div>
            )}
            <p className="mt-1 text-xs text-subtle">Built from this project&apos;s shared records only. Private tasks and notes are left out.</p>
          </div>
          {draft !== text && (
            <button type="button" className="text-xs font-semibold text-primary" onClick={() => { setBody(draft); setReviewed(false); }}>
              Start from my draft instead (it may include private items)
            </button>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" required checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
            I reviewed this text and it contains nothing private or sensitive.
          </label>
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" busy={busy} disabled={!reviewed || !text.trim()}><Send className="size-4" /> Publish</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function Reader({ title, body, onClose }: { title: string; body: string; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={title} wide>
      <div className="rounded-xl border border-line">
        <ReportDocument markdown={body} />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={() => navigator.clipboard.writeText(`${title}\n\n${plainReport(body)}`).then(() => toast.success("Copied"))}><Copy className="size-4" /> Copy</Button>
        <Button onClick={() => window.print()}><Printer className="size-4" /> Print / PDF</Button>
      </div>
      <PrintCopy title={title} body={body} />
    </Modal>
  );
}

function PrintCopy({ title, body }: { title: string; body: string }) {
  return createPortal(
    <article className="print-area prose-devdesk">
      <h1>{title}</h1>
      <ReactMarkdown>{body}</ReactMarkdown>
    </article>,
    document.body,
  );
}

function Saved() {
  const reports = useReports();
  const write = useWrite();
  const [reading, setReading] = useState<Report | null>(null);
  return (
    <Loadable queries={[reports]}>
      {reports.data?.length ? (
        <Card>
          <CardHeader title="Saved revisions" icon={FileBarChart} count={reports.data.length} />
          <ul className="p-2">
            {reports.data.map((r) => (
              <li key={r.id} className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-surface-2">
                <button type="button" onClick={() => setReading(r)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-semibold">{r.title}</span>
                  <span className="text-xs text-subtle">Revision {r.revision_no} · saved {formatDate(r.created_at.slice(0, 10))}</span>
                </button>
                <Badge tone="primary">{r.report_type}</Badge>
                <Button size="icon" variant="ghost" aria-label="Archive this revision" onClick={() => write(supabase().from("reports").update({ archived_at: new Date().toISOString() }).eq("id", r.id), "Revision archived")}>
                  <Archive className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card><EmptyState icon={FileBarChart} title="No saved reports yet" description="Open a daily, weekly or monthly draft and save it." /></Card>
      )}
      {reading && <Reader title={reading.title} body={reading.edited_body} onClose={() => setReading(null)} />}
    </Loadable>
  );
}

function Published() {
  const { userId, tz } = useSession();
  const publications = usePublications();
  const members = useMembers();
  const { visible } = useMyProjects();
  const write = useWrite();
  const ask = useAsk();
  const [reading, setReading] = useState<Publication | null>(null);
  const [filter, setFilter] = useState("");
  const [since] = useState(() => addDays(new Date().toISOString().slice(0, 10), -365));
  const list = (publications.data ?? []).filter((p) => (!filter || p.project_id === filter) && p.period_end >= since);

  const withdraw = async (publication: Publication) => {
    const answer = await ask({ title: "Withdraw this summary?", description: "Project members will no longer see it. Copies already taken cannot be recalled.", confirmLabel: "Withdraw", danger: true });
    if (answer) await write(supabase().rpc("revoke_publication", { p_publication: publication.id }), "Summary withdrawn");
  };

  return (
    <Loadable queries={[publications, members]}>
      <Select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Project" className="mb-4 !h-9 !w-auto">
        <option value="">All projects</option>
        {visible.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>
      {list.length ? (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {list.map((p) => (
            <li key={p.id}>
              <Card className={cx("flex h-full flex-col p-4", p.revoked_at && "opacity-60")}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge tone="primary">{p.report_type}</Badge>
                  <Badge>{visible.find((x) => x.id === p.project_id)?.name ?? "Project"}</Badge>
                  {p.revoked_at && <Badge tone="danger">Withdrawn</Badge>}
                </div>
                <h2 className="font-semibold">{p.title}</h2>
                <p className="text-xs text-subtle">
                  {members.data?.find((m) => m.user_id === p.published_by)?.profile.display_name ?? "Member"} · published {formatDate(localDateOf(p.published_at, tz))}
                </p>
                <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-muted">{plainReport(p.redacted_body)}</p>
                <div className="mt-auto flex justify-end gap-2 pt-3">
                  {p.published_by === userId && !p.revoked_at && <Button size="sm" variant="ghost" onClick={() => withdraw(p)}>Withdraw</Button>}
                  <Button size="sm" variant="soft" onClick={() => setReading(p)}>Read</Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <Card><EmptyState icon={Share2} title="No published reports" description="Summaries shared with your projects appear here." /></Card>
      )}
      {reading && <Reader title={reading.title} body={reading.redacted_body} onClose={() => setReading(null)} />}
    </Loadable>
  );
}

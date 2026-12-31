/**
 * Report generation from saved events. Pure functions: nothing is inferred that was not recorded.
 */
import { STATUS_META } from "./constants";
import { formatDate, formatMinutes, localDateOf, utcRange } from "./dates";
import type { Activity, ReportType, Task, TaskStatus } from "./types";

export interface ReportInput {
  type: ReportType;
  start: string;
  end: string;
  tz: string;
  userId: string;
  projectId: string | null;
  /** Tasks the user can see. */
  tasks: Task[];
  /** Task status events up to the cutoff, plus every other event inside the period. */
  events: Activity[];
  timeEntries: { task_id: string | null; start_at: string; duration_min: number }[];
  plan: { date: string; taskIds: string[] } | null;
  releases?: { version: string; title: string; target_date: string | null; status: string; project_id?: string }[];
}

export interface ReportItem {
  id: string;
  ref: string;
  title: string;
  type: string;
  status: TaskStatus;
  reason?: string | null;
}

export interface ReportSnapshot {
  type: ReportType;
  start: string;
  end: string;
  cutoff: string;
  completed: ReportItem[];
  reopened: ReportItem[];
  inProgress: ReportItem[];
  blocked: ReportItem[];
  unplanned: { title: string; kind: string }[];
  deployments: { title: string; result: string; environment: string }[];
  scopeChanges: string[];
  next: ReportItem[];
  upcomingReleases: string[];
  trackedMinutes: number;
  estimatedMinutes: number;
  [key: string]: unknown;
}

export const STATUS_EVENTS = new Set([
  "task.created", "task.completed", "task.reopened", "task.blocked", "task.unblocked", "task.status_changed",
]);

/** The task's status at the cutoff, rebuilt from its history. Null if it did not exist yet. */
export function statusAt(task: Task, events: Activity[], cutoff: string): TaskStatus | null {
  // Finished before the cutoff and still finished, even if it was only recorded afterwards.
  if (task.completed_at && Date.parse(task.completed_at) < Date.parse(cutoff)) return "completed";
  if (task.created_at >= cutoff) return null;
  const history = events
    .filter((e) => e.task_id === task.id && STATUS_EVENTS.has(e.event_type))
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  let status: TaskStatus | null = null;
  for (const event of history) {
    if (event.occurred_at >= cutoff) {
      // Nothing recorded before the cutoff: the first later change still tells us where it started.
      if (status === null) status = (event.before_data?.status as TaskStatus | undefined) ?? null;
      break;
    }
    const after = event.after_data?.status as TaskStatus | undefined;
    if (after) status = after;
  }
  return status ?? (history.length === 0 ? task.status : null);
}

export function buildReport(input: ReportInput): ReportSnapshot {
  const { from, to } = utcRange(input.start, input.end, input.tz);
  const inProject = (projectId: string | null) => !input.projectId || projectId === input.projectId;
  const tasks = input.tasks.filter((t) => inProject(t.project_id));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const inPeriod = input.events
    .filter((e) => !e.archived_at && e.occurred_at >= from && e.occurred_at < to && inProject(e.project_id))
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  const mine = inPeriod.filter((e) => e.actor_id === input.userId);

  const item = (task: Task, status: TaskStatus, reason?: string | null): ReportItem => ({
    id: task.id, ref: task.ref, title: task.title, type: task.type, status, reason,
  });
  const distinct = (type: string) => [...new Set(mine.filter((e) => e.event_type === type).map((e) => e.task_id!))];

  const reopenedIds = distinct("task.reopened");
  // A task completed and then reopened in the same period is reported as reopened, not as delivered.
  const completed = distinct("task.completed")
    .map((id) => byId.get(id))
    .filter((t): t is Task => !!t && statusAt(t, input.events, to) === "completed")
    .map((t) => item(t, "completed"));
  const reopened = reopenedIds
    .map((id) => byId.get(id))
    .filter((t): t is Task => !!t)
    .map((t) => item(t, statusAt(t, input.events, to) ?? t.status));

  const atCutoff = tasks
    .filter((t) => !t.archived_at && (t.assignee_id ?? t.owner_user_id) === input.userId)
    .map((t) => ({ task: t, status: statusAt(t, input.events, to) }));
  const inProgress = atCutoff
    .filter((x) => x.status === "in_progress" || x.status === "testing")
    .map((x) => item(x.task, x.status!));
  const blocked = atCutoff
    .filter((x) => x.status === "blocked")
    .map((x) => item(x.task, "blocked", x.task.blocked_reason));

  const unplanned = mine
    .filter((e) => e.source === "manual" || e.event_type === "requirement.created")
    .map((e) => ({ title: e.title, kind: e.event_type }));
  const deployments = inPeriod
    .filter((e) => e.event_type === "deployment.recorded")
    .map((e) => ({
      title: e.title,
      result: String(e.after_data?.result ?? ""),
      environment: String(e.after_data?.environment ?? ""),
    }));
  const scopeChanges = mine.filter((e) => e.event_type === "requirement.revised").map((e) => e.title);
  const next = (input.plan?.taskIds ?? [])
    .map((id) => byId.get(id))
    .filter((t): t is Task => !!t && t.status !== "completed" && t.status !== "cancelled")
    .map((t) => item(t, t.status));

  const trackedMinutes = input.timeEntries
    .filter((e) => e.start_at >= from && e.start_at < to && (!input.projectId || (e.task_id && byId.has(e.task_id))))
    .reduce((sum, e) => sum + e.duration_min, 0);
  const estimatedMinutes = completed.reduce((sum, c) => sum + (byId.get(c.id)?.estimate_min ?? 0), 0);

  return {
    type: input.type,
    start: input.start,
    end: input.end,
    cutoff: to,
    completed,
    reopened,
    inProgress,
    blocked,
    unplanned,
    deployments,
    scopeChanges,
    next,
    upcomingReleases: (input.releases ?? [])
      .filter((r) => r.status === "draft" || r.status === "ready")
      .map((r) => `${r.version} ${r.title}${r.target_date ? ` (target ${formatDate(r.target_date)})` : ""}`),
    trackedMinutes,
    estimatedMinutes,
  };
}

export function reportTitle(type: ReportType, start: string, end: string): string {
  if (type === "daily") return `Daily engineering summary · ${formatDate(start, { day: "numeric", month: "long", year: "numeric" })}`;
  if (type === "weekly") return `Weekly engineering summary · ${formatDate(start)} – ${formatDate(end, { day: "numeric", month: "short", year: "numeric" })}`;
  return `Monthly engineering summary · ${formatDate(start, { month: "long", year: "numeric" })}`;
}

export interface RenderOptions {
  /** Management version: outcomes only, without references or technical activity detail. */
  management?: boolean;
}

export function renderReport(snapshot: ReportSnapshot, options: RenderOptions = {}): string {
  const management = !!options.management;
  const daily = snapshot.type === "daily";
  const line = (i: ReportItem) => `- ${management ? "" : `${i.ref} `}${i.title}${i.reason ? ` (${i.reason})` : ""}`;
  const section = (heading: string, lines: string[], empty?: string) =>
    lines.length ? `## ${heading}\n${lines.join("\n")}` : empty ? `## ${heading}\n${empty}` : "";

  const bugs = snapshot.completed.filter((i) => i.type === "bug");
  const delivered = snapshot.completed.filter((i) => i.type !== "bug");
  const completed =
    snapshot.type === "monthly"
      ? [
          section("Delivered features", delivered.map(line), "No completed work recorded."),
          section("Resolved bugs", bugs.map(line)),
        ]
      : [section(daily ? "Completed today" : "Completed", snapshot.completed.map(line), "No completed work recorded.")];

  const activity = management
    ? snapshot.unplanned.filter((u) => u.kind === "manual.management" || u.kind === "requirement.created")
    : snapshot.unplanned;

  return [
    ...completed,
    section("Reopened", snapshot.reopened.map((i) => `${line(i)} — now ${STATUS_META[i.status].label.toLowerCase()}`)),
    section("In progress", snapshot.inProgress.map(line)),
    section("Blockers and dependencies", snapshot.blocked.map(line), "None recorded."),
    section("Unplanned work", activity.map((u) => `- ${u.title}`)),
    section("Scope changes", snapshot.scopeChanges.map((s) => `- ${s}`)),
    section("Deployments", snapshot.deployments.map((d) => `- ${d.title}`), "No deployments recorded."),
    section("Upcoming releases", snapshot.upcomingReleases.map((r) => `- ${r}`)),
    section(daily ? "Next working day" : "Next steps", snapshot.next.map(line)),
    management || !snapshot.trackedMinutes
      ? ""
      : `## Time\n- Tracked: ${formatMinutes(snapshot.trackedMinutes)}` +
        (snapshot.estimatedMinutes ? `\n- Estimate of completed work: ${formatMinutes(snapshot.estimatedMinutes)}` : ""),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export interface ReportSection {
  heading: string | null;
  /** Set when every line of the section is a bullet. */
  items: { ref: string | null; text: string }[] | null;
  text: string;
}

/** Splits report text into its "##" sections, for showing it as a document. */
export function parseReport(markdown: string): ReportSection[] {
  const parts: { heading: string | null; lines: string[] }[] = [{ heading: null, lines: [] }];
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) parts.push({ heading: heading[1].trim(), lines: [] });
    else parts[parts.length - 1].lines.push(line);
  }
  return parts
    .map(({ heading, lines }) => {
      const text = lines.join("\n").trim();
      const filled = lines.filter((l) => l.trim());
      const items = filled.length && filled.every((l) => /^[-*]\s+/.test(l))
        ? filled.map((l) => {
            const [, ref, rest] = /^[-*]\s+(?:([A-Z]{2,5}-\d+)\s+)?(.*)$/.exec(l)!;
            return { ref: ref ?? null, text: rest };
          })
        : null;
      return { heading, items, text };
    })
    .filter((s) => s.heading || s.text);
}

/** The report as tidy text for pasting into chat or email. */
export function plainReport(markdown: string): string {
  return markdown.replace(/^#{1,6}\s+/gm, "").replace(/^[-*]\s+/gm, "• ");
}

export { localDateOf };

"use client";
import { Bug, CheckCircle2, OctagonAlert, Plus, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { PriorityBadge, StatusMenu, TaskMeta } from "@/components/tasks/task-bits";
import { Badge, Button, Card, CardHeader, cx, EmptyState, Loadable, PageHeader, Segmented, StatCard } from "@/components/ui/kit";
import { useUI } from "@/components/workspace-ui";
import { isOpen, SEVERITY_META } from "@/lib/constants";
import { relativeDate } from "@/lib/dates";
import { useTasks } from "@/lib/data";
import type { TaskRow } from "@/lib/types";

const SEVERITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 };

export default function IssuesPage() {
  const { today } = useSession();
  const { openQuickAdd, openTask, changeStatus } = useUI();
  const tasks = useTasks();
  const [tab, setTab] = useState<"active" | "blockers" | "resolved">("active");

  const issues = (tasks.data ?? []).filter((t) => t.type === "bug" || t.status === "blocked");
  const active = issues.filter((t) => isOpen(t.status));
  const blocked = (tasks.data ?? []).filter((t) => t.status === "blocked").sort((a, b) => (a.followup_date ?? "9999").localeCompare(b.followup_date ?? "9999"));
  const resolved = issues.filter((t) => !isOpen(t.status));
  const list = (tab === "active" ? active : tab === "blockers" ? blocked : resolved)
    .slice()
    .sort((a, b) => (a.severity ? SEVERITY_RANK[a.severity] : 4) - (b.severity ? SEVERITY_RANK[b.severity] : 4));
  const dueFollowups = blocked.filter((t) => t.followup_date && t.followup_date <= today).length;

  return (
    <>
      <PageHeader
        title="Issues and blockers"
        subtitle="Track bug reports, severity and follow-ups."
        actions={<Button variant="primary" onClick={() => openQuickAdd({ type: "bug" })}><Plus className="size-4" /> Report issue</Button>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Open bugs" value={active.filter((t) => t.type === "bug").length} icon={Bug} tone="danger" />
        <StatCard label="Critical or high" value={active.filter((t) => t.severity === "critical" || t.severity === "high").length} icon={ShieldAlert} tone="warning" />
        <StatCard label="Blocked" value={blocked.length} icon={OctagonAlert} tone="warning" hint={dueFollowups ? `${dueFollowups} follow-up${dueFollowups > 1 ? "s" : ""} due` : "No follow-ups due"} />
        <StatCard label="Resolved" value={resolved.length} icon={CheckCircle2} tone="success" />
      </div>
      <div className="mb-4">
        <Segmented label="Show" value={tab} onChange={setTab} options={[{ value: "active", label: "Active" }, { value: "blockers", label: "Blockers" }, { value: "resolved", label: "Resolved" }]} />
      </div>
      <Loadable queries={[tasks]}>
        {!list.length ? (
          <Card><EmptyState icon={CheckCircle2} title={tab === "blockers" ? "Nothing is blocked" : tab === "resolved" ? "No resolved issues yet" : "No open issues"} /></Card>
        ) : tab === "blockers" ? (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {list.map((t) => (
              <li key={t.id}>
                <Card className={cx("flex h-full flex-col p-4", t.followup_date && t.followup_date <= today && "border-danger/40")}>
                  <button type="button" onClick={() => openTask(t.id)} className="text-left">
                    <p className="font-semibold">{t.title}</p>
                    <TaskMeta task={{ ...t, blocked_reason: null }} />
                  </button>
                  <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">{t.blocked_reason}</p>
                  <p className="mt-2 text-sm text-subtle">
                    Waiting on: <b className="text-ink">{t.blocked_by || "not recorded"}</b> · Follow up:{" "}
                    <b className={cx(t.followup_date && t.followup_date <= today ? "text-danger" : "text-ink")}>{t.followup_date ? relativeDate(t.followup_date, today) : "not set"}</b>
                  </p>
                  <Button size="sm" className="mt-3 self-start" onClick={() => changeStatus(t, t.prior_status && t.prior_status !== "blocked" ? t.prior_status : "in_progress")}>Record resolution</Button>
                </Card>
              </li>
            ))}
          </ul>
        ) : (
          <IssueTable issues={list} />
        )}
      </Loadable>
    </>
  );
}

function IssueTable({ issues }: { issues: TaskRow[] }) {
  const { today } = useSession();
  const { openTask } = useUI();
  return (
    <Card>
      <CardHeader title="Issues" count={issues.length} />
      <div className="scrollbar-thin overflow-x-auto p-2">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs font-semibold uppercase tracking-wide text-subtle">
              <th className="px-3 py-2">Issue</th><th className="px-3 py-2">Severity</th><th className="px-3 py-2">Priority</th>
              <th className="px-3 py-2">Status</th><th className="px-3 py-2">Follow-up</th>
            </tr>
          </thead>
          <tbody>
            {issues.map((t) => (
              <tr key={t.id} className="border-t border-line hover:bg-surface-2/60">
                <td className="max-w-md px-3 py-2.5">
                  <button type="button" onClick={() => openTask(t.id)} className="block w-full text-left">
                    <span className="block truncate font-semibold">{t.title}</span>
                    <span className="font-mono text-xs text-subtle">{t.ref}</span>
                  </button>
                </td>
                <td className="px-3 py-2.5">{t.severity ? <Badge tone={SEVERITY_META[t.severity].tone}>{SEVERITY_META[t.severity].label}</Badge> : <span className="text-subtle">—</span>}</td>
                <td className="px-3 py-2.5"><PriorityBadge priority={t.priority} /></td>
                <td className="px-3 py-2.5"><StatusMenu task={t} /></td>
                <td className="px-3 py-2.5 text-subtle">{t.followup_date ? relativeDate(t.followup_date, today) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

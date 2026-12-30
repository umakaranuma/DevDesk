"use client";
import { ArrowRight, CircleDot, Flag, FolderKanban, History, OctagonAlert, Rocket } from "lucide-react";
import Link from "next/link";
import { useSession } from "@/components/session";
import { TaskRowItem } from "@/components/tasks/task-bits";
import { Badge, buttonClass, Card, CardHeader, cx, EmptyState, Loadable, PageHeader, ProgressBar, StatCard } from "@/components/ui/kit";
import { useUI } from "@/components/workspace-ui";
import { isOpen, projectColor } from "@/lib/constants";
import { formatDate, localDateOf, localTime, relativeDate } from "@/lib/dates";
import { useMilestones, useMyProjects, useRecentActivity, useReleases, useTasks } from "@/lib/data";

export default function OverviewPage() {
  const { today, tz, workspace } = useSession();
  const { openTask } = useUI();
  const { visible, projects } = useMyProjects();
  const tasks = useTasks();
  const milestones = useMilestones();
  const releases = useReleases();
  const activity = useRecentActivity(10);

  const all = tasks.data ?? [];
  const activeProjects = visible.filter((p) => p.status === "active");
  const active = all.filter((t) => t.status === "in_progress" || t.status === "testing");
  const blocked = all.filter((t) => t.status === "blocked").sort((a, b) => (a.followup_date ?? "9999").localeCompare(b.followup_date ?? "9999"));
  const upcoming = (milestones.data ?? []).filter((m) => m.status === "planned" || m.status === "active");
  const overdueMilestones = upcoming.filter((m) => m.target_date && m.target_date < today).length;
  const nextReleases = (releases.data ?? []).filter((r) => r.status === "draft" || r.status === "ready").sort((a, b) => (a.target_date ?? "9999").localeCompare(b.target_date ?? "9999"));
  const production = (releases.data ?? [])
    .flatMap((r) => r.deployments.map((d) => ({ ...d, version: r.version, project_id: r.project_id })))
    .filter((d) => d.environment === "production")
    .sort((a, b) => b.attempted_at.localeCompare(a.attempted_at));
  const delivered = all.filter((t) => t.status === "completed" && t.completed_at && Date.now() - Date.parse(t.completed_at) < 7 * 86_400_000);

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={`${workspace.name} · product health`}
        actions={<Link href="/today" className={buttonClass("primary")}>View My Day <ArrowRight className="size-4" /></Link>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Active projects" value={activeProjects.length} icon={FolderKanban} hint={`${delivered.length} task${delivered.length === 1 ? "" : "s"} delivered in 7 days`} />
        <StatCard label="Active tasks" value={active.length} icon={CircleDot} tone="info" hint={`${blocked.length} blocked`} />
        <StatCard label="Milestones" value={upcoming.length} icon={Flag} tone={overdueMilestones ? "danger" : "success"} hint={overdueMilestones ? `${overdueMilestones} overdue` : "On track by date"} />
        <StatCard label="Releases in progress" value={nextReleases.length} icon={Rocket} tone="warning" hint={nextReleases[0]?.target_date ? `Next target ${formatDate(nextReleases[0].target_date)}` : "No target date"} />
      </div>

      <Loadable queries={[projects, tasks, milestones, releases]}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Delivery status" icon={FolderKanban} />
            <ul className="space-y-4 p-4">
              {activeProjects.map((p) => {
                const items = all.filter((t) => t.project_id === p.id && t.status !== "cancelled");
                const done = items.filter((t) => t.status === "completed").length;
                const last = production.find((d) => d.project_id === p.id);
                return (
                  <li key={p.id}>
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className="size-2.5 rounded-full" style={{ background: projectColor(p.color) }} />
                      <Link href={`/projects/${p.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold hover:text-primary">{p.name}</Link>
                      <span className="text-xs font-semibold text-subtle">{done} of {items.length} tasks</span>
                    </div>
                    <ProgressBar value={items.length ? done / items.length : 0} color={projectColor(p.color)} />
                    <p className="mt-1.5 text-xs text-subtle">
                      Last production deployment:{" "}
                      {last ? (
                        <Badge tone={last.result === "success" ? "success" : "danger"}>{last.version} · {last.result.replace("_", " ")}</Badge>
                      ) : "none recorded"}
                    </p>
                  </li>
                );
              })}
              {!activeProjects.length && <li className="text-sm text-subtle">No active projects. <Link href="/projects" className="font-semibold text-primary">Create one</Link>.</li>}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Upcoming milestones" icon={Flag} count={upcoming.length} />
            <ul className="px-4 pb-3">
              {upcoming.slice(0, 6).map((m) => {
                const project = visible.find((p) => p.id === m.project_id);
                const late = m.target_date && m.target_date < today;
                return (
                  <li key={m.id} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
                    <div className="min-w-0 flex-1">
                      <Link href={`/projects/${m.project_id}`} className="block truncate text-sm font-semibold">{m.title}</Link>
                      <p className={cx("text-xs", late ? "font-semibold text-danger" : "text-subtle")}>
                        {project?.name} {m.target_date ? `· ${relativeDate(m.target_date, today)}` : "· no date"}
                      </p>
                    </div>
                    <Badge tone={late ? "danger" : m.status === "active" ? "primary" : "neutral"}>{late ? "Overdue" : m.status === "active" ? "Active" : "Planned"}</Badge>
                  </li>
                );
              })}
              {!upcoming.length && <li className="py-3 text-sm text-subtle">No milestones. Add them on a project page.</li>}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Current blockers" icon={OctagonAlert} count={blocked.length} />
            <ul className="p-2">
              {blocked.map((t) => <TaskRowItem key={t.id} task={t} />)}
              {!blocked.length && <li className="px-3 py-3 text-sm text-subtle">Nothing is blocked.</li>}
            </ul>
          </Card>

          <Card>
            <CardHeader title="Recent activity" icon={History} />
            {activity.data?.length ? (
              <ol className="space-y-3 px-5 pb-4">
                {activity.data.map((a) => (
                  <li key={a.id} className="flex gap-3 text-sm">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                    <button type="button" disabled={!a.task_id} onClick={() => a.task_id && openTask(a.task_id)} className="min-w-0 flex-1 text-left disabled:cursor-default">
                      <span className="block leading-snug">{a.title}</span>
                      <span className="text-xs text-subtle">{relativeDate(localDateOf(a.occurred_at, tz), today)} · {localTime(a.occurred_at, tz)}</span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState icon={History} title="No activity yet" />
            )}
          </Card>
        </div>
        <p className="mt-4 text-xs text-subtle">Counts include only work you are allowed to see. {all.filter((t) => isOpen(t.status)).length} open tasks.</p>
      </Loadable>
    </>
  );
}

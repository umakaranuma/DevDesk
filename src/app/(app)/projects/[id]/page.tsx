"use client";
import { ArrowLeft, FileText, Flag, Layers, Link2, ListTodo, Pencil, Plus, Trash2, Users, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ProjectForm } from "@/components/project-form";
import { useSession } from "@/components/session";
import { TaskRowItem } from "@/components/tasks/task-bits";
import { Avatar, Badge, Button, Card, CardHeader, cx, EmptyState, Input, Loadable, PageHeader, ProgressBar, Select } from "@/components/ui/kit";
import { Modal, useAsk } from "@/components/ui/overlay";
import { useUI } from "@/components/workspace-ui";
import { isOpen } from "@/lib/constants";
import { relativeDate } from "@/lib/dates";
import { useDocuments, useMembers, useMilestones, useModules, useMyProjects, useTasks, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { Milestone, TaskRow } from "@/lib/types";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const { today, userId } = useSession();
  const { openQuickAdd } = useUI();
  const { visible, editable, projects, grants } = useMyProjects();
  const tasks = useTasks();
  const modules = useModules();
  const milestones = useMilestones();
  const members = useMembers();
  const documents = useDocuments();
  const write = useWrite();
  const ask = useAsk();
  const [editing, setEditing] = useState(false);
  const [module, setModule] = useState("");
  const [moduleName, setModuleName] = useState("");
  const [linking, setLinking] = useState<Milestone | null>(null);

  const project = visible.find((p) => p.id === id);
  const canEdit = editable.some((p) => p.id === id);
  const items = (tasks.data ?? []).filter((t) => t.project_id === id);
  const projectModules = (modules.data ?? []).filter((m) => m.project_id === id);
  const projectMilestones = (milestones.data ?? []).filter((m) => m.project_id === id);
  const shown = items.filter((t) => isOpen(t.status) && (!module || t.module_id === module));
  const done = items.filter((t) => t.status === "completed").length;
  const team = (grants.data ?? []).filter((g) => g.project_id === id);
  const docs = (documents.data ?? []).filter((d) => d.project_id === id);

  const addModule = async (event: FormEvent) => {
    event.preventDefault();
    if (!moduleName.trim() || !project) return;
    const result = await write(
      supabase().from("project_modules").insert({ project_id: id, workspace_id: project.workspace_id, name: moduleName.trim(), position: projectModules.length }),
    );
    if (result.ok) setModuleName("");
  };

  const addMilestone = async () => {
    if (!project) return;
    const answer = await ask({
      title: "New milestone",
      confirmLabel: "Add milestone",
      fields: [{ name: "title", label: "Outcome", required: true }, { name: "date", label: "Target date", type: "date" }],
    });
    if (answer) {
      await write(
        supabase().from("milestones").insert({ project_id: id, workspace_id: project.workspace_id, title: answer.title, target_date: answer.date || null }),
        "Milestone added",
      );
    }
  };

  return (
    <Loadable queries={[projects, grants, tasks, modules, milestones]}>
      {!project ? (
        <Card>
          <EmptyState icon={Layers} title="Project not available" description="It does not exist, or you have no access to it." action={<Link href="/projects" className="font-semibold text-primary">Back to projects</Link>} />
        </Card>
      ) : (
        <>
          <Link href="/projects" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-subtle hover:text-primary"><ArrowLeft className="size-4" /> Projects</Link>
          <PageHeader
            title={project.name}
            subtitle={project.description || project.code}
            actions={<>
              {canEdit && <Button onClick={() => setEditing(true)}><Pencil className="size-4" /> Edit</Button>}
              {canEdit && <Button variant="primary" onClick={() => openQuickAdd({ projectId: id, visibility: "project" })}><Plus className="size-4" /> Shared task</Button>}
            </>}
          />
          <Card className="mb-5 p-4">
            <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-sm font-semibold">
              <span>{done} of {items.length} tasks complete</span>
              <span className="flex gap-3 text-subtle">
                <Link href={`/tasks?project=${id}`} className="text-primary">Open in Tasks</Link>
                <Link href="/releases" className="text-primary">Releases</Link>
              </span>
            </div>
            <ProgressBar value={items.length ? done / items.length : 0} color={project.color} />
          </Card>

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-5">
              <Card>
                <CardHeader
                  title="Open work"
                  icon={ListTodo}
                  count={shown.length}
                  action={projectModules.length > 0 && (
                    <Select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Module" className="!h-8 !w-auto">
                      <option value="">All modules</option>
                      {projectModules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </Select>
                  )}
                />
                <ul className="p-2">
                  {shown.map((t: TaskRow) => <TaskRowItem key={t.id} task={t} showSchedule />)}
                  {!shown.length && <li className="px-3 py-4 text-sm text-subtle">No open tasks here.</li>}
                </ul>
              </Card>

              <Card>
                <CardHeader title="Milestones" icon={Flag} count={projectMilestones.length} action={canEdit && <Button size="sm" variant="soft" onClick={addMilestone}><Plus className="size-4" /> Add</Button>} />
                <ul className="space-y-3 p-4 pt-2">
                  {projectMilestones.map((m) => {
                    const linked = m.milestone_tasks.map((l) => tasks.data?.find((t) => t.id === l.task_id)).filter((t): t is TaskRow => !!t);
                    const complete = linked.filter((t) => t.status === "completed").length;
                    const late = m.target_date && m.target_date < today && (m.status === "planned" || m.status === "active");
                    return (
                      <li key={m.id} className="rounded-xl border border-line p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="min-w-0 flex-1 text-sm font-bold">{m.title}</p>
                          <span className={cx("text-xs font-semibold", late ? "text-danger" : "text-subtle")}>{m.target_date ? relativeDate(m.target_date, today) : "No date"}</span>
                          <Select
                            value={m.status}
                            disabled={!canEdit}
                            aria-label={`Status of ${m.title}`}
                            onChange={(e) => write(supabase().from("milestones").update({ status: e.target.value }).eq("id", m.id))}
                            className="!h-8 !w-auto"
                          >
                            <option value="planned">Planned</option><option value="active">Active</option>
                            <option value="done">Done</option><option value="cancelled">Cancelled</option>
                          </Select>
                        </div>
                        <div className="mt-2 flex items-center gap-3">
                          <div className="flex-1"><ProgressBar value={linked.length ? complete / linked.length : 0} color={project.color} /></div>
                          <span className="text-xs font-semibold text-subtle">{complete}/{linked.length} tasks</span>
                          {canEdit && <Button size="sm" variant="ghost" onClick={() => setLinking(m)}><Link2 className="size-4" /> Tasks</Button>}
                        </div>
                      </li>
                    );
                  })}
                  {!projectMilestones.length && <li className="text-sm text-subtle">No milestones yet.</li>}
                </ul>
              </Card>
            </div>

            <aside className="space-y-5">
              <Card>
                <CardHeader title="Modules" icon={Layers} />
                <ul className="px-4 pb-2">
                  {projectModules.map((m) => (
                    <li key={m.id} className="flex items-center gap-2 border-b border-line py-2 text-sm last:border-0">
                      <span className="flex-1 font-medium">{m.name}</span>
                      <Badge>{items.filter((t) => t.module_id === m.id && isOpen(t.status)).length} open</Badge>
                      {canEdit && (
                        <button type="button" aria-label={`Delete module ${m.name}`} onClick={() => write(supabase().from("project_modules").delete().eq("id", m.id), "Module removed")} className="text-subtle hover:text-danger">
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                  {!projectModules.length && <li className="py-2 text-sm text-subtle">e.g. Frontend, Backend, Database.</li>}
                </ul>
                {canEdit && (
                  <form onSubmit={addModule} className="flex gap-2 p-4 pt-1">
                    <Input value={moduleName} onChange={(e) => setModuleName(e.target.value)} placeholder="New module" maxLength={80} />
                    <Button type="submit" size="icon" aria-label="Add module"><Plus className="size-4" /></Button>
                  </form>
                )}
              </Card>
              <Card>
                <CardHeader title="Documents" icon={FileText} count={docs.length} />
                <ul className="px-4 pb-4 text-sm">
                  {docs.slice(0, 8).map((d) => <li key={d.id}><Link href={`/documents/${d.id}`} className="block truncate py-1 font-medium hover:text-primary">{d.title}</Link></li>)}
                  {!docs.length && <li className="text-subtle">None yet.</li>}
                </ul>
              </Card>
              <Card>
                <CardHeader title="People with access" icon={Users} count={team.length} />
                <ul className="space-y-2 px-4 pb-4">
                  {team.map((g) => {
                    const m = members.data?.find((x) => x.user_id === g.user_id);
                    return (
                      <li key={g.user_id} className="flex items-center gap-2 text-sm">
                        <Avatar name={m?.profile.display_name ?? "?"} size={28} />
                        <span className="flex-1 truncate font-medium">{m?.profile.display_name ?? "Member"}{g.user_id === userId && " (you)"}</span>
                        <Badge tone={g.permission === "editor" ? "primary" : "neutral"}>{g.permission}</Badge>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </aside>
          </div>
          {editing && <ProjectForm project={project} onClose={() => setEditing(false)} />}
          {linking && <MilestoneTasks milestone={milestones.data!.find((m) => m.id === linking.id)!} tasks={items} onClose={() => setLinking(null)} />}
        </>
      )}
    </Loadable>
  );
}

function MilestoneTasks({ milestone, tasks, onClose }: { milestone: Milestone; tasks: TaskRow[]; onClose: () => void }) {
  const write = useWrite();
  const linked = new Set(milestone.milestone_tasks.map((l) => l.task_id));
  return (
    <Modal open onClose={onClose} title="Milestone tasks" description={milestone.title}>
      <ul>
        {tasks.map((t) => (
          <li key={t.id}>
            <label className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-surface-2">
              <input
                type="checkbox"
                checked={linked.has(t.id)}
                onChange={() =>
                  write(linked.has(t.id)
                    ? supabase().from("milestone_tasks").delete().eq("milestone_id", milestone.id).eq("task_id", t.id)
                    : supabase().from("milestone_tasks").insert({ milestone_id: milestone.id, task_id: t.id }))
                }
                className="size-4 accent-[var(--primary)]"
              />
              <span className="font-mono text-xs text-subtle">{t.ref}</span>
              <span className="min-w-0 flex-1 truncate">{t.title}</span>
            </label>
          </li>
        ))}
        {!tasks.length && <li className="text-sm text-subtle">Add tasks to this project first.</li>}
      </ul>
      <div className="mt-3 flex justify-end"><Button onClick={onClose}><X className="size-4" /> Close</Button></div>
    </Modal>
  );
}

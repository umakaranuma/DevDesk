"use client";
import { ArrowLeft, FileText, Flag, Layers, Link2, ListTodo, Pencil, Plus, Trash2, Users, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { NoteComposer, NoteItem } from "@/components/notes";
import { ProjectForm } from "@/components/project-form";
import { useSession } from "@/components/session";
import { TaskBoard } from "@/components/tasks/board";
import { sortByPriority, TaskRowItem } from "@/components/tasks/task-bits";
import { Avatar, Badge, Button, Card, CardHeader, cx, EmptyState, Input, Loadable, PageHeader, ProgressBar, Segmented, Select } from "@/components/ui/kit";
import { Modal, useAsk } from "@/components/ui/overlay";
import { useUI } from "@/components/workspace-ui";
import { isOpen, projectColor } from "@/lib/constants";
import { addDays, relativeDate } from "@/lib/dates";
import { friendlyError, useDayNotes, useDbUpdateNeeded, useDocuments, useMembers, useMilestones, useModules, useMyProjects, useRefresh, useTasks, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { Milestone, ProjectModule, TaskRow } from "@/lib/types";

type Tab = "tasks" | "notes" | "milestones" | "details";
type Show = "open" | "done" | "all";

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
  const notes = useDayNotes();
  const updateNeeded = useDbUpdateNeeded();
  const write = useWrite();
  const ask = useAsk();
  const [tab, setTab] = useState<Tab>("tasks");
  const [show, setShow] = useState<Show>("open");
  const [layout, setLayout] = useState<"list" | "board">("list");
  const [editing, setEditing] = useState(false);
  const [module, setModule] = useState("");
  const [moduleName, setModuleName] = useState("");
  const [linking, setLinking] = useState<Milestone | null>(null);

  // Switching project from the sidebar starts from a clean view.
  useEffect(() => {
    setTab("tasks");
    setModule("");
  }, [id]);

  const project = visible.find((p) => p.id === id);
  const canEdit = editable.some((p) => p.id === id);
  const items = (tasks.data ?? []).filter((t) => t.project_id === id);
  const projectModules = (modules.data ?? []).filter((m) => m.project_id === id);
  const projectMilestones = (milestones.data ?? []).filter((m) => m.project_id === id);
  const projectNotes = (notes.data ?? []).filter((n) => n.project_id === id);
  const counted = items.filter((t) => t.status !== "cancelled");
  const done = counted.filter((t) => t.status === "completed").length;
  const open = counted.filter((t) => isOpen(t.status)).length;
  const blocked = counted.filter((t) => t.status === "blocked").length;
  const team = (grants.data ?? []).filter((g) => g.project_id === id);
  const docs = (documents.data ?? []).filter((d) => d.project_id === id);

  const inModule = items.filter((t) => !module || t.module_id === module);
  const shown = inModule.filter((t) => (show === "all" ? true : show === "open" ? isOpen(t.status) : !isOpen(t.status)));
  // Finished work reads best newest first; open work by priority.
  const ordered =
    show === "done"
      ? [...shown].sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""))
      : sortByPriority(shown).sort((a, b) => Number(!isOpen(a.status)) - Number(!isOpen(b.status)));
  const groups = projectModules.length
    ? [...projectModules.map((m) => ({ key: m.id, label: m.name, items: ordered.filter((t) => t.module_id === m.id) })),
       { key: "none", label: "No module", items: ordered.filter((t) => !projectModules.some((m) => m.id === t.module_id)) }]
    : [{ key: "all", label: "", items: ordered }];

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
          <Link href="/projects" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-subtle hover:text-primary"><ArrowLeft className="size-4" /> Projects</Link>
          <PageHeader
            title={project.name}
            subtitle={project.description || project.code}
            actions={<>
              {canEdit && <Button onClick={() => setEditing(true)}><Pencil className="size-4" /> Edit</Button>}
              <Button variant="primary" onClick={() => openQuickAdd({ projectId: id })}><Plus className="size-4" /> New task</Button>
            </>}
          />

          <div className="mb-5">
            <ProgressBar value={counted.length ? done / counted.length : 0} color={projectColor(project.color)} />
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <span><b className="font-semibold text-ink">{done}</b> of {counted.length} done</span>
              <span><b className="font-semibold text-ink">{open}</b> open</span>
              {blocked > 0 && <span className="text-warning"><b className="font-semibold">{blocked}</b> blocked</span>}
              <Link href="/releases" className="ml-auto font-medium text-primary">Releases</Link>
            </p>
          </div>

          <div className="mb-4">
            <Segmented
              label="Project sections"
              value={tab}
              onChange={setTab}
              options={[
                { value: "tasks", label: "Tasks", icon: ListTodo },
                { value: "notes", label: "Notes", icon: FileText },
                { value: "milestones", label: "Milestones", icon: Flag },
                { value: "details", label: "Details", icon: Layers },
              ]}
            />
          </div>

          {tab === "tasks" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Segmented label="Which tasks" value={show} onChange={setShow} options={[{ value: "open", label: "Open" }, { value: "done", label: "Done" }, { value: "all", label: "All" }]} />
                {projectModules.length > 0 && (
                  <Select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Module" className="!h-9 !w-auto">
                    <option value="">All modules</option>
                    {projectModules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </Select>
                )}
                <div className="ml-auto">
                  <Segmented label="Layout" value={layout} onChange={setLayout} options={[{ value: "list", label: "List" }, { value: "board", label: "Board" }]} />
                </div>
              </div>

              <Card className="p-3">
                <AddProjectTask key={id} projectId={id} modules={projectModules} canShare={canEdit && team.length > 1} />
              </Card>

              {layout === "board" ? (
                <TaskBoard tasks={inModule} projectId={id} />
              ) : shown.length ? (
                <Card className="p-2">
                  {groups.filter((g) => g.items.length).map((group) => (
                    <div key={group.key}>
                      {group.label && <p className="px-3 pt-3 pb-1 text-xs font-semibold text-subtle">{group.label} <span className="font-normal">{group.items.length}</span></p>}
                      <ul>{group.items.map((t: TaskRow) => <TaskRowItem key={t.id} task={t} showSchedule />)}</ul>
                    </div>
                  ))}
                </Card>
              ) : (
                <Card>
                  <EmptyState icon={ListTodo} title={show === "done" ? "Nothing finished yet" : "No tasks here"} description="Add one above." />
                </Card>
              )}
            </div>
          )}

          {tab === "notes" && (
            updateNeeded ? (
              <p className="text-sm text-subtle">Project notes appear after the database update.</p>
            ) : (
              <div className="max-w-3xl space-y-3">
                <Card className="p-4">
                  <NoteComposer date={today} projectId={id} placeholder={`A note or decision about ${project.name}…`} />
                </Card>
                <ul className="space-y-2">{projectNotes.map((n) => <NoteItem key={n.id} note={n} showDate />)}</ul>
                {!projectNotes.length && <p className="text-sm text-subtle">No notes for this project yet. They are filed under today’s date and visible only to you.</p>}
              </div>
            )
          )}

          {tab === "milestones" && (
            <Card className="max-w-3xl">
              <CardHeader title="Milestones" icon={Flag} count={projectMilestones.length} action={canEdit && <Button size="sm" variant="soft" onClick={addMilestone}><Plus className="size-4" /> Add</Button>} />
              <ul className="space-y-3 p-4 pt-2">
                {projectMilestones.map((m) => {
                  const linked = m.milestone_tasks.map((l) => tasks.data?.find((t) => t.id === l.task_id)).filter((t): t is TaskRow => !!t);
                  const complete = linked.filter((t) => t.status === "completed").length;
                  const late = m.target_date && m.target_date < today && (m.status === "planned" || m.status === "active");
                  return (
                    <li key={m.id} className="rounded-xl border border-line p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 flex-1 text-sm font-semibold">{m.title}</p>
                        <span className={cx("text-xs font-medium", late ? "text-danger" : "text-subtle")}>{m.target_date ? relativeDate(m.target_date, today) : "No date"}</span>
                        <Select
                          value={m.status}
                          disabled={!canEdit}
                          aria-label={`Status of ${m.title}`}
                          onChange={(e) => write(supabase().from("milestones").update({ status: e.target.value }).eq("id", m.id))}
                          className="!h-9 !w-auto"
                        >
                          <option value="planned">Planned</option><option value="active">Active</option>
                          <option value="done">Done</option><option value="cancelled">Cancelled</option>
                        </Select>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="flex-1"><ProgressBar value={linked.length ? complete / linked.length : 0} color={projectColor(project.color)} /></div>
                        <span className="text-xs font-medium text-subtle">{complete}/{linked.length} tasks</span>
                        {canEdit && <Button size="sm" variant="ghost" onClick={() => setLinking(m)}><Link2 className="size-4" /> Tasks</Button>}
                      </div>
                    </li>
                  );
                })}
                {!projectMilestones.length && <li className="text-sm text-subtle">No milestones yet.</li>}
              </ul>
            </Card>
          )}

          {tab === "details" && (
            <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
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
            </div>
          )}

          {editing && <ProjectForm project={project} onClose={() => setEditing(false)} />}
          {linking && <MilestoneTasks milestone={milestones.data!.find((m) => m.id === linking.id)!} tasks={items} onClose={() => setLinking(null)} />}
        </>
      )}
    </Loadable>
  );
}

/** Adds a task straight into the project being viewed. */
function AddProjectTask({ projectId, modules, canShare }: { projectId: string; modules: ProjectModule[]; canShare: boolean }) {
  const { workspace, today } = useSession();
  const { openTask } = useUI();
  const refresh = useRefresh();
  const [title, setTitle] = useState("");
  const [module, setModule] = useState("");
  const [when, setWhen] = useState<"later" | "today" | "tomorrow">("later");
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const id = crypto.randomUUID();
    const date = when === "today" ? today : when === "tomorrow" ? addDays(today, 1) : null;
    const { error } = await supabase().from("tasks").insert({
      id,
      workspace_id: workspace.id,
      title: title.trim(),
      project_id: projectId,
      module_id: module || null,
      schedule_date: date,
      status: date ? "planned" : "backlog",
      visibility: share ? "project" : "private",
    });
    setBusy(false);
    if (error) return toast.error(`Not saved. ${friendlyError(error)}`);
    setTitle("");
    toast.success("Task added", { action: { label: "Open", onClick: () => openTask(id) } });
    await refresh();
  };

  return (
    <form onSubmit={add} className="flex flex-wrap items-center gap-2">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task to this project…" maxLength={300} aria-label="New task title" className="min-w-52 flex-1" />
      {modules.length > 0 && (
        <Select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Module for the new task" className="!w-auto">
          <option value="">No module</option>
          {modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
      )}
      <Select value={when} onChange={(e) => setWhen(e.target.value as typeof when)} aria-label="When" className="!w-auto">
        <option value="later">Later</option>
        <option value="today">Today</option>
        <option value="tomorrow">Tomorrow</option>
      </Select>
      {canShare && (
        <label className="flex items-center gap-1.5 text-sm text-muted">
          <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="size-4 accent-[var(--primary)]" /> Share with team
        </label>
      )}
      <Button type="submit" variant="primary" busy={busy} disabled={!title.trim()}><Plus className="size-4" /> Add</Button>
    </form>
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

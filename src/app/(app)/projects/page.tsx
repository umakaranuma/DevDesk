"use client";
import { ArrowUpRight, FolderKanban, Lock, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ProjectForm } from "@/components/project-form";
import { useSession } from "@/components/session";
import { Badge, Button, Card, EmptyState, Loadable, PageHeader, ProgressBar } from "@/components/ui/kit";
import { isOpen, projectColor } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import { useModules, useMyProjects, useTasks } from "@/lib/data";

export default function ProjectsPage() {
  const { role, isAdmin } = useSession();
  const { visible, projects, grants } = useMyProjects();
  const tasks = useTasks();
  const modules = useModules();
  const [creating, setCreating] = useState(false);
  const canCreate = role !== "manager";
  // Admins can see names of projects they have no grant for, to manage access.
  const locked = isAdmin ? (projects.data ?? []).filter((p) => !visible.some((v) => v.id === p.id)) : [];

  return (
    <>
      <PageHeader
        title="Projects"
        subtitle="Product modules and milestones."
        actions={canCreate && <Button variant="primary" onClick={() => setCreating(true)}><Plus className="size-4" /> New project</Button>}
      />
      <Loadable queries={[projects, grants, tasks, modules]}>
        {visible.length ? (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((p) => {
              const items = (tasks.data ?? []).filter((t) => t.project_id === p.id && t.status !== "cancelled");
              const done = items.filter((t) => t.status === "completed").length;
              const blocked = items.filter((t) => t.status === "blocked").length;
              return (
                <li key={p.id}>
                  <Link href={`/projects/${p.id}`} className="group block h-full">
                    <Card className="flex h-full flex-col overflow-hidden transition hover:border-primary/40">
                      <span className="h-1.5" style={{ background: projectColor(p.color) }} />
                      <div className="flex flex-1 flex-col p-5">
                        <div className="flex items-start gap-3">
                          <span className="grid size-11 shrink-0 place-items-center rounded-xl text-sm font-bold text-white" style={{ background: projectColor(p.color) }}>
                            {p.code.slice(0, 2)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <h2 className="truncate font-semibold">{p.name}</h2>
                            <p className="text-xs text-subtle">{p.code}{p.target_date ? ` · target ${formatDate(p.target_date)}` : ""}</p>
                          </div>
                          <ArrowUpRight className="size-4 text-subtle transition group-hover:text-primary" />
                        </div>
                        <p className="mt-3 line-clamp-2 min-h-10 text-sm text-muted">{p.description || "No description."}</p>
                        <div className="mt-3">
                          <div className="mb-1 flex justify-between text-xs font-semibold text-subtle">
                            <span>Task completion</span><span>{done}/{items.length}</span>
                          </div>
                          <ProgressBar value={items.length ? done / items.length : 0} color={projectColor(p.color)} />
                        </div>
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          <Badge tone={p.status === "active" ? "success" : "neutral"}>{p.status.replace("_", " ")}</Badge>
                          <Badge>{items.filter((t) => isOpen(t.status)).length} open</Badge>
                          {blocked > 0 && <Badge tone="warning">{blocked} blocked</Badge>}
                          {modules.data?.filter((m) => m.project_id === p.id).slice(0, 3).map((m) => <Badge key={m.id} tone="primary">{m.name}</Badge>)}
                        </div>
                      </div>
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <Card>
            <EmptyState
              icon={FolderKanban}
              title="No projects yet"
              description={canCreate ? "One project for your main product is enough to start." : "Ask an administrator to grant you access to a project."}
              action={canCreate ? <Button variant="primary" onClick={() => setCreating(true)}>Create a project</Button> : undefined}
            />
          </Card>
        )}
        {locked.length > 0 && (
          <div className="mt-6">
            <h2 className="mb-2 text-sm font-semibold text-subtle">Projects you manage access for but cannot read</h2>
            <ul className="flex flex-wrap gap-2">
              {locked.map((p) => (
                <li key={p.id}><Link href="/admin/access"><Badge icon={Lock}>{p.name}</Badge></Link></li>
              ))}
            </ul>
          </div>
        )}
      </Loadable>
      {creating && <ProjectForm onClose={() => setCreating(false)} />}
    </>
  );
}

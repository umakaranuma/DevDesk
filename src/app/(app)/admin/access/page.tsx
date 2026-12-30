"use client";
import { FolderKanban, Info, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { useSession } from "@/components/session";
import { Avatar, Badge, Card, CardHeader, cx, EmptyState, Loadable, PageHeader, Select } from "@/components/ui/kit";
import { useAsk } from "@/components/ui/overlay";
import { projectColor } from "@/lib/constants";
import { useGrants, useMembers, useProjects, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { Member, Project } from "@/lib/types";

export default function AdminAccessPage() {
  const { isAdmin } = useSession();
  if (!isAdmin) {
    return <Card><EmptyState icon={ShieldAlert} title="Administrators only" description="Ask the workspace owner if you need to manage project access." /></Card>;
  }
  return <Access />;
}

function Access() {
  const projects = useProjects();
  const members = useMembers();
  const grants = useGrants();
  const write = useWrite();
  const ask = useAsk();
  const [selected, setSelected] = useState("");
  const project = projects.data?.find((p) => p.id === selected) ?? projects.data?.[0];
  const permissionOf = (userId: string, projectId: string) => grants.data?.find((g) => g.user_id === userId && g.project_id === projectId)?.permission ?? "";

  const change = async (target: Project, member: Member, next: string) => {
    const name = member.profile.display_name;
    const answer = await ask({
      title: next ? `Give ${name} ${next} access?` : `Remove ${name} from ${target.name}?`,
      description: next
        ? `${name} will ${next === "editor" ? "see and change" : "see"} the shared records of ${target.name}.`
        : "They lose access to its shared records immediately.",
      confirmLabel: next ? "Grant access" : "Remove access",
      danger: !next,
    });
    if (!answer) return;
    await write(supabase().rpc("admin_set_project_grant", { p_project: target.id, p_user: member.user_id, p_permission: next || null }), "Access updated");
  };

  return (
    <>
      <PageHeader title="Project access" subtitle="Decide who can view or edit each project." />
      <p className="mb-4 flex items-start gap-2 rounded-xl bg-info-soft px-4 py-3 text-sm font-medium text-info">
        <Info className="mt-0.5 size-4 shrink-0" />
        Access covers records shared with the project. It never includes anyone’s private tasks, notes, documents or journal.
      </p>
      <Loadable queries={[projects, members, grants]}>
        {project ? (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
            <ul className="scrollbar-thin flex gap-2 overflow-x-auto lg:flex-col">
              {(projects.data ?? []).map((p) => (
                <li key={p.id} className="shrink-0">
                  <button
                    type="button"
                    aria-current={p.id === project.id}
                    onClick={() => setSelected(p.id)}
                    className={cx("flex w-56 items-center gap-2.5 rounded-xl border bg-surface p-3 text-left lg:w-full", p.id === project.id ? "border-primary ring-2 ring-primary/15" : "border-line hover:bg-surface-2")}
                  >
                    <span className="size-3 rounded-full" style={{ background: projectColor(p.color) }} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p.name}</span>
                    <span className="text-xs text-subtle">{(grants.data ?? []).filter((g) => g.project_id === p.id).length}</span>
                  </button>
                </li>
              ))}
            </ul>
            <Card>
              <CardHeader title={project.name} icon={FolderKanban} action={<Badge>{project.code}</Badge>} />
              <ul className="p-2">
                {(members.data ?? []).filter((m) => m.status === "active" || permissionOf(m.user_id, project.id)).map((m) => (
                  <li key={m.user_id} className="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-surface-2">
                    <Avatar name={m.profile.display_name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{m.profile.display_name}</span>
                      <span className="block truncate text-xs capitalize text-subtle">{m.role}{m.status !== "active" && ` · ${m.status}`}</span>
                    </span>
                    <Select
                      aria-label={`Access for ${m.profile.display_name}`}
                      className="!h-9 !w-36"
                      value={permissionOf(m.user_id, project.id)}
                      onChange={(e) => change(project, m, e.target.value)}
                    >
                      <option value="">No access</option>
                      <option value="viewer" disabled={m.status !== "active"}>Viewer</option>
                      <option value="editor" disabled={m.status !== "active"}>Editor</option>
                    </Select>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        ) : (
          <Card><EmptyState icon={FolderKanban} title="No projects yet" description="Create a project, then give people access to it here." /></Card>
        )}
      </Loadable>
    </>
  );
}

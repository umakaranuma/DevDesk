"use client";
import { useQuery } from "@tanstack/react-query";
import { Copy, Crown, History, MailPlus, MoreHorizontal, Search, ShieldAlert, UserCheck, UserPlus, Users, UserX } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useSession } from "@/components/session";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Loadable, PageHeader, Select, StatCard } from "@/components/ui/kit";
import { Menu, MenuItem, MenuLabel, MenuSeparator, Modal, useAsk } from "@/components/ui/overlay";
import { formatDate, localDateOf, localTime, relativeDate } from "@/lib/dates";
import { must, useInvitations, useMembers, useProjects, useRefresh, useWrite } from "@/lib/data";
import { supabase } from "@/lib/supabase/client";
import type { Member, Permission, Role } from "@/lib/types";

const STATUS_TONE = { active: "success", invited: "info", suspended: "warning", deactivated: "neutral" } as const;

/** Calls a server route and returns its JSON, or null after showing the error. */
async function api<T>(url: string, method: string, body?: unknown): Promise<T | null> {
  try {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data as T;
  } catch (error) {
    toast.error(error instanceof Error && error.message ? error.message : "The request failed.");
    return null;
  }
}

export default function AdminUsersPage() {
  const { isAdmin } = useSession();
  if (!isAdmin) {
    return <Card><EmptyState icon={ShieldAlert} title="Administrators only" description="Ask the workspace owner if you need to manage accounts." /></Card>;
  }
  return <UsersAdmin />;
}

function UsersAdmin() {
  const { userId, role, workspace, today, tz, adminReady } = useSession();
  const members = useMembers();
  const invitations = useInvitations(true);
  const write = useWrite();
  const refresh = useRefresh();
  const ask = useAsk();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState("");

  const all = members.data ?? [];
  const list = all.filter(
    (m) =>
      (!filter || m.status === filter) &&
      `${m.profile.display_name} ${m.profile.email} ${m.profile.username_normalized}`.toLowerCase().includes(search.toLowerCase()),
  );
  const count = (status: string) => all.filter((m) => m.status === status).length;
  const pending = invitations.data ?? [];

  /** An admin manages developers and managers; only the owner manages admins. */
  const manageable = (m: Member) => m.user_id !== userId && m.role !== "owner" && (role === "owner" || m.role !== "admin");

  const change = async (member: Member, patch: { role?: Role; status?: string; reason?: string }, done: string) => {
    const result = await api<{ sessionsBlocked: boolean }>(`/api/admin/members/${member.user_id}`, "PATCH", patch);
    if (!result) return;
    toast.success(done);
    await refresh();
  };

  const setStatus = async (member: Member, status: "suspended" | "deactivated") => {
    const verb = status === "suspended" ? "Suspend" : "Deactivate";
    const answer = await ask({
      title: `${verb} ${member.profile.display_name}?`,
      description: "Access stops immediately. Their records and history are kept.",
      confirmLabel: verb,
      danger: true,
      fields: [{ name: "reason", label: "Reason", type: "textarea", required: true }],
    });
    if (answer) await change(member, { status, reason: answer.reason }, `Account ${status}`);
  };

  const transfer = async (member: Member) => {
    const answer = await ask({
      title: `Make ${member.profile.display_name} the owner?`,
      description: "You become an admin. Only the new owner can reverse this.",
      confirmLabel: "Transfer ownership",
      danger: true,
      fields: [{ name: "reason", label: "Reason", required: true }],
    });
    if (!answer) return;
    const result = await write(supabase().rpc("transfer_ownership", { p_workspace: workspace.id, p_new_owner: member.user_id, p_reason: answer.reason }), "Ownership transferred");
    if (result.ok) window.location.reload();
  };

  const resend = async (id: string) => {
    const result = await api<{ link: string }>(`/api/admin/invitations/${id}/resend`, "POST");
    if (result) {
      setLink(result.link);
      await refresh();
    }
  };

  const revoke = async (id: string, email: string) => {
    const answer = await ask({ title: "Revoke this invitation?", description: `The link sent to ${email} stops working.`, confirmLabel: "Revoke", danger: true });
    if (answer) await write(supabase().rpc("admin_revoke_invitation", { p_invitation: id }), "Invitation revoked");
  };

  return (
    <>
      <PageHeader
        title="Employees"
        subtitle="Invite people and manage their accounts. There is no public sign-up."
        actions={<Button variant="primary" disabled={!adminReady} onClick={() => setInviting(true)}><UserPlus className="size-4" /> Invite employee</Button>}
      />
      {!adminReady && (
        <p className="mb-4 rounded-xl bg-warning-soft px-4 py-3 text-sm font-medium text-warning">
          Invitations need the server secret key. Set <code>SUPABASE_SECRET_KEY</code> in <code>.env.local</code> and restart the app.
        </p>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Members" value={all.length} icon={Users} />
        <StatCard label="Active" value={count("active")} icon={UserCheck} tone="success" />
        <StatCard label="Invited" value={count("invited")} icon={MailPlus} tone="info" />
        <StatCard label="Suspended" value={count("suspended")} icon={UserX} tone="warning" />
      </div>

      <Loadable queries={[members, invitations]}>
        <Card>
          <div className="flex flex-wrap gap-2 p-3">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email or username" aria-label="Search members" className="!h-9 pl-9" />
            </div>
            <Select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Status" className="!h-9 !w-auto">
              <option value="">All statuses</option>
              {Object.keys(STATUS_TONE).map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </div>
          <div className="scrollbar-thin overflow-x-auto px-2 pb-2">
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-subtle">
                  <th className="px-3 py-2">Member</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Last active</th><th className="px-3 py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {list.map((m) => (
                  <tr key={m.user_id} className="border-t border-line">
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-3">
                        <Avatar name={m.profile.display_name} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{m.profile.display_name}{m.user_id === userId && " (you)"}</span>
                          <span className="block truncate text-xs text-subtle">{m.profile.email}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-3 capitalize">{m.role}</td>
                    <td className="px-3 py-3"><Badge tone={STATUS_TONE[m.status]}>{m.status}</Badge></td>
                    <td className="px-3 py-3 text-subtle">
                      {m.profile.last_active_at ? `${relativeDate(localDateOf(m.profile.last_active_at, tz), today)} ${localTime(m.profile.last_active_at, tz)}` : "Never"}
                    </td>
                    <td className="px-3 py-3 text-right">
                      {manageable(m) && (
                        <Menu trigger={<Button size="icon" variant="ghost" aria-label={`Actions for ${m.profile.display_name}`}><MoreHorizontal className="size-4" /></Button>}>
                          <MenuLabel>Change role</MenuLabel>
                          {(["developer", "manager", ...(role === "owner" ? ["admin"] : [])] as Role[]).map((r) => (
                            <MenuItem key={r} onSelect={() => r !== m.role && change(m, { role: r }, "Role updated")}>
                              <span className="capitalize">{r}</span>
                              {r === m.role && <span className="ml-auto size-2 rounded-full bg-primary" />}
                            </MenuItem>
                          ))}
                          <MenuSeparator />
                          {m.status === "active" && <MenuItem onSelect={() => setStatus(m, "suspended")}>Suspend…</MenuItem>}
                          {(m.status === "suspended" || m.status === "deactivated") && m.activated_at && (
                            <MenuItem onSelect={() => change(m, { status: "active" }, "Account reactivated")}>Reactivate</MenuItem>
                          )}
                          {role === "owner" && m.status === "active" && <MenuItem onSelect={() => transfer(m)}><Crown className="size-4" /> Transfer ownership…</MenuItem>}
                          {m.status !== "deactivated" && <MenuItem danger onSelect={() => setStatus(m, "deactivated")}>Deactivate…</MenuItem>}
                        </Menu>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {pending.length > 0 && (
          <Card className="mt-5">
            <CardHeader title="Pending invitations" icon={MailPlus} count={pending.length} />
            <ul className="p-2">
              {pending.map((i) => {
                const expired = new Date(i.expires_at) <= new Date();
                const allowed = role === "owner" || i.invited_role !== "admin";
                return (
                  <li key={i.id} className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-2.5 hover:bg-surface-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{i.display_name}</span>
                      <span className="block truncate text-xs text-subtle">{i.invited_email} · {i.invited_role}</span>
                    </span>
                    <Badge tone={expired ? "danger" : "info"}>{expired ? "Expired" : `Expires ${formatDate(localDateOf(i.expires_at, tz))}`}</Badge>
                    {allowed && <>
                      <Button size="sm" disabled={!adminReady} onClick={() => resend(i.id)}>New link</Button>
                      <Button size="sm" variant="ghost" onClick={() => revoke(i.id, i.invited_email)}>Revoke</Button>
                    </>}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </Loadable>
      <Audit members={all} />

      {inviting && <Invite onClose={() => setInviting(false)} onLink={setLink} />}
      <Modal open={!!link} onClose={() => setLink("")} title="Invitation link" description="Send it privately to the person invited. It works once, expires in 7 days, and is not shown again.">
        <div className="flex gap-2">
          <Input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Invitation link" />
          <Button variant="primary" onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Link copied"), () => toast.error("Select the link and copy it."))}>
            <Copy className="size-4" /> Copy
          </Button>
        </div>
      </Modal>
    </>
  );
}

function Invite({ onClose, onLink }: { onClose: () => void; onLink: (link: string) => void }) {
  const { role } = useSession();
  const projects = useProjects();
  const refresh = useRefresh();
  const [form, setForm] = useState({ displayName: "", email: "", username: "", role: "developer" });
  const [grants, setGrants] = useState<Record<string, Permission>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await api<{ link: string }>("/api/admin/invitations", "POST", {
      ...form,
      grants: Object.entries(grants).map(([project_id, permission]) => ({ project_id, permission })),
    });
    setBusy(false);
    if (!result) return;
    await refresh();
    onClose();
    onLink(result.link);
  };

  return (
    <Modal open onClose={onClose} title="Invite employee" description="They set their own password from the link.">
      <form onSubmit={submit} className="space-y-3">
        <Field label="Name"><Input autoFocus required maxLength={120} value={form.displayName} onChange={set("displayName")} /></Field>
        <Field label="Work email"><Input type="email" required value={form.email} onChange={set("email")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Username"><Input required pattern="[a-zA-Z0-9._\-]{3,32}" value={form.username} onChange={set("username")} placeholder="nimal.p" /></Field>
          <Field label="Role">
            <Select value={form.role} onChange={set("role")}>
              <option value="developer">Developer</option><option value="manager">Manager</option>
              {role === "owner" && <option value="admin">Admin</option>}
            </Select>
          </Field>
        </div>
        {!!projects.data?.length && (
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-semibold">Project access</legend>
            <ul className="space-y-1.5">
              {projects.data.map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
                  <Select
                    aria-label={`Access to ${p.name}`}
                    className="!h-8 !w-32"
                    value={grants[p.id] ?? ""}
                    onChange={(e) => setGrants((g) => {
                      const next = { ...g };
                      if (e.target.value) next[p.id] = e.target.value as Permission;
                      else delete next[p.id];
                      return next;
                    })}
                  >
                    <option value="">No access</option><option value="viewer">Viewer</option><option value="editor">Editor</option>
                  </Select>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>Create invitation link</Button>
        </div>
      </form>
    </Modal>
  );
}

function Audit({ members }: { members: Member[] }) {
  const { workspace, tz } = useSession();
  const audit = useQuery({
    queryKey: ["audit"],
    queryFn: () =>
      must<{ id: string; actor_id: string | null; action: string; target_user_id: string | null; reason: string | null; occurred_at: string }[]>(
        supabase().from("admin_audit_logs").select("id, actor_id, action, target_user_id, reason, occurred_at")
          .eq("workspace_id", workspace.id).order("occurred_at", { ascending: false }).limit(25),
      ),
  });
  const name = (id: string | null) => members.find((m) => m.user_id === id)?.profile.display_name ?? "Someone";
  return (
    <Card className="mt-5">
      <CardHeader title="Recent administration" icon={History} />
      <Loadable queries={[audit]} rows={3}>
        <ul className="px-4 pb-4 sm:px-5">
          {audit.data?.map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline gap-x-2 border-t border-line py-2 text-sm first:border-0">
              <b>{name(a.actor_id)}</b>
              <span className="text-muted">{a.action.replace(/[._]/g, " ")}{a.target_user_id && a.target_user_id !== a.actor_id && ` · ${name(a.target_user_id)}`}</span>
              {a.reason && <span className="text-subtle">“{a.reason}”</span>}
              <span className="ml-auto text-xs text-subtle">{formatDate(localDateOf(a.occurred_at, tz))} {localTime(a.occurred_at, tz)}</span>
            </li>
          ))}
          {!audit.data?.length && <li className="text-sm text-subtle">Nothing recorded yet.</li>}
        </ul>
      </Loadable>
    </Card>
  );
}

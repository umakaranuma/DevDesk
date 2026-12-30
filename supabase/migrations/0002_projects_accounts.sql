-- DevDesk 0002: projects, grants, invitations and administrator operations.

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9_-]{2,12}$'),
  name text not null check (length(btrim(name)) between 1 and 120),
  description text not null default '',
  status text not null default 'active' check (status in ('active', 'on_hold', 'completed', 'archived')),
  start_date date,
  target_date date,
  color text not null default '#4F46E5' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, code),
  unique (id, workspace_id)
);

create table public.project_modules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 80),
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (project_id, name),
  unique (id, project_id),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id) on delete cascade
);

create table public.project_members (
  workspace_id uuid not null,
  project_id uuid not null,
  user_id uuid not null,
  permission text not null check (permission in ('viewer', 'editor')),
  granted_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (project_id, user_id),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id) on delete cascade,
  foreign key (workspace_id, user_id) references public.workspace_members (workspace_id, user_id) on delete cascade
);
create index project_members_user_idx on public.project_members (user_id) where revoked_at is null;

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  invited_email text not null,
  username_normalized text not null,
  display_name text not null,
  invited_role text not null check (invited_role in ('admin', 'developer', 'manager')),
  invited_by uuid not null references public.profiles (id),
  auth_user_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  created_at timestamptz not null default now()
);
create index invitations_ws_idx on public.invitations (workspace_id, status, expires_at);

create table public.invitation_project_grants (
  invitation_id uuid not null references public.invitations (id) on delete cascade,
  workspace_id uuid not null,
  project_id uuid not null,
  permission text not null check (permission in ('viewer', 'editor')),
  primary key (invitation_id, project_id),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id) on delete cascade
);

create trigger projects_touch before update on public.projects
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Project access helpers
-- ---------------------------------------------------------------------------
create function app.project_permission(p_project uuid) returns text
language sql stable security definer set search_path = '' as $$
  select pm.permission
  from public.project_members pm
  join public.workspace_members wm on wm.workspace_id = pm.workspace_id and wm.user_id = pm.user_id
  where pm.project_id = p_project and pm.user_id = (select auth.uid())
    and pm.revoked_at is null and wm.status = 'active'
$$;

create function app.can_view_project(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.project_permission(p_project) is not null
$$;

create function app.can_edit_project(p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.project_permission(p_project) = 'editor', false)
$$;

-- Private records belong to their owner. Project records need an active grant.
create function app.can_view(p_workspace uuid, p_owner uuid, p_visibility text, p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_member(p_workspace) and case
    when p_visibility = 'private' then p_owner = (select auth.uid())
    else app.can_view_project(p_project)
  end
$$;

create function app.can_edit(p_workspace uuid, p_owner uuid, p_visibility text, p_project uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_member(p_workspace) and case
    when p_visibility = 'private' then p_owner = (select auth.uid())
    else app.can_edit_project(p_project)
  end
$$;

-- ---------------------------------------------------------------------------
-- Project creation: owner, admin or developer. The creator becomes an editor.
-- ---------------------------------------------------------------------------
create function public.create_project(
  p_workspace uuid,
  p_name text,
  p_code text,
  p_description text default '',
  p_color text default '#4F46E5',
  p_target_date date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if coalesce(app.member_role(p_workspace) not in ('owner', 'admin', 'developer'), true) then
    raise exception 'Your role cannot create projects.' using errcode = 'insufficient_privilege';
  end if;
  insert into public.projects (workspace_id, name, code, description, color, target_date, created_by)
  values (p_workspace, btrim(p_name), upper(btrim(p_code)), coalesce(p_description, ''), p_color, p_target_date, auth.uid())
  returning id into v_id;
  insert into public.project_members (workspace_id, project_id, user_id, permission, granted_by)
  values (p_workspace, v_id, auth.uid(), 'editor', auth.uid());
  insert into public.admin_audit_logs (workspace_id, actor_id, action, project_id)
  values (p_workspace, auth.uid(), 'project.created', v_id);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Administrator operations
-- ---------------------------------------------------------------------------
create function public.admin_set_project_grant(p_project uuid, p_user uuid, p_permission text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_workspace uuid;
begin
  select workspace_id into v_workspace from public.projects where id = p_project;
  if v_workspace is null or not app.is_admin(v_workspace) then
    raise exception 'Only an owner or admin can manage project access.' using errcode = 'insufficient_privilege';
  end if;
  if p_permission is null then
    update public.project_members set revoked_at = now()
      where project_id = p_project and user_id = p_user and revoked_at is null;
  else
    if not exists (
      select 1 from public.workspace_members
      where workspace_id = v_workspace and user_id = p_user and status = 'active'
    ) then
      raise exception 'Access can only be granted to an active member.' using errcode = 'check_violation';
    end if;
    insert into public.project_members (workspace_id, project_id, user_id, permission, granted_by)
    values (v_workspace, p_project, p_user, p_permission, auth.uid())
    on conflict (project_id, user_id)
    do update set permission = excluded.permission, granted_by = excluded.granted_by, revoked_at = null;
  end if;
  insert into public.admin_audit_logs (workspace_id, actor_id, action, target_user_id, project_id, metadata)
  values (v_workspace, auth.uid(), case when p_permission is null then 'grant.revoked' else 'grant.set' end,
          p_user, p_project, jsonb_build_object('permission', p_permission));
end $$;

create function public.admin_set_member(
  p_workspace uuid,
  p_user uuid,
  p_role text default null,
  p_status text default null,
  p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor_role text := app.member_role(p_workspace);
  v_target public.workspace_members%rowtype;
  v_role text;
  v_status text;
begin
  if coalesce(v_actor_role not in ('owner', 'admin'), true) then
    raise exception 'Only an owner or admin can manage accounts.' using errcode = 'insufficient_privilege';
  end if;
  if p_user = auth.uid() then
    raise exception 'You cannot change your own role or status.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_target from public.workspace_members
    where workspace_id = p_workspace and user_id = p_user for update;
  if not found then
    raise exception 'Member not found.';
  end if;
  v_role := coalesce(p_role, v_target.role);
  v_status := coalesce(p_status, v_target.status);
  if v_target.role = 'owner' or v_role = 'owner' then
    raise exception 'Ownership changes only through an explicit transfer.' using errcode = 'insufficient_privilege';
  end if;
  if v_actor_role = 'admin' and (v_target.role = 'admin' or v_role = 'admin') then
    raise exception 'Only the owner can appoint or manage admins.' using errcode = 'insufficient_privilege';
  end if;
  if v_status is distinct from v_target.status then
    if v_status = 'active' and v_target.activated_at is null then
      raise exception 'This account has not been activated yet.' using errcode = 'check_violation';
    end if;
    if v_status = 'invited' then
      raise exception 'Use a new invitation instead.' using errcode = 'check_violation';
    end if;
    if v_status in ('suspended', 'deactivated') and coalesce(btrim(p_reason), '') = '' then
      raise exception 'A reason is required.' using errcode = 'check_violation';
    end if;
  end if;
  update public.workspace_members set
    role = v_role,
    status = v_status,
    suspended_at = case when v_status = 'suspended' then coalesce(suspended_at, now()) else null end
  where workspace_id = p_workspace and user_id = p_user;
  if v_status = 'deactivated' then
    update public.invitations set status = 'revoked', revoked_at = now()
      where workspace_id = p_workspace and auth_user_id = p_user and status = 'pending';
  end if;
  insert into public.admin_audit_logs (workspace_id, actor_id, action, target_user_id, reason, metadata)
  values (p_workspace, auth.uid(), 'member.updated', p_user, p_reason,
          jsonb_build_object('from', jsonb_build_object('role', v_target.role, 'status', v_target.status),
                             'to', jsonb_build_object('role', v_role, 'status', v_status)));
end $$;

create function public.transfer_ownership(p_workspace uuid, p_new_owner uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if app.member_role(p_workspace) is distinct from 'owner' then
    raise exception 'Only the owner can transfer ownership.' using errcode = 'insufficient_privilege';
  end if;
  if p_new_owner = auth.uid() or not exists (
    select 1 from public.workspace_members
    where workspace_id = p_workspace and user_id = p_new_owner and status = 'active'
  ) then
    raise exception 'Choose another active member.' using errcode = 'check_violation';
  end if;
  update public.workspace_members set role = 'owner' where workspace_id = p_workspace and user_id = p_new_owner;
  update public.workspace_members set role = 'admin' where workspace_id = p_workspace and user_id = auth.uid();
  update public.workspaces set owner_id = p_new_owner where id = p_workspace;
  insert into public.admin_audit_logs (workspace_id, actor_id, action, target_user_id, reason)
  values (p_workspace, auth.uid(), 'ownership.transferred', p_new_owner, p_reason);
end $$;

create function public.admin_revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.invitations%rowtype;
begin
  select * into v_inv from public.invitations where id = p_invitation for update;
  if not found or not app.is_admin(v_inv.workspace_id) then
    raise exception 'Invitation not found.' using errcode = 'insufficient_privilege';
  end if;
  if v_inv.invited_role = 'admin' and app.member_role(v_inv.workspace_id) <> 'owner' then
    raise exception 'Only the owner can manage admin invitations.' using errcode = 'insufficient_privilege';
  end if;
  if v_inv.status <> 'pending' then
    return;
  end if;
  update public.invitations set status = 'revoked', revoked_at = now() where id = p_invitation;
  update public.workspace_members set status = 'deactivated'
    where workspace_id = v_inv.workspace_id and user_id = v_inv.auth_user_id and status = 'invited';
  insert into public.admin_audit_logs (workspace_id, actor_id, action, target_user_id)
  values (v_inv.workspace_id, auth.uid(), 'invitation.revoked', v_inv.auth_user_id);
end $$;

-- The three svc_ functions run only with the server secret key, after the server has
-- authenticated the caller (create) or received the one-time link token (lookup, accept).
create function public.svc_create_invitation(
  p_actor uuid,
  p_workspace uuid,
  p_auth_user uuid,
  p_email text,
  p_username text,
  p_display_name text,
  p_role text,
  p_token_hash text,
  p_expires_at timestamptz,
  p_grants jsonb default '[]'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor_role text;
  v_existing public.workspace_members%rowtype;
  v_id uuid;
  v_username text := lower(btrim(p_username));
begin
  select role into v_actor_role from public.workspace_members
    where workspace_id = p_workspace and user_id = p_actor and status = 'active';
  if coalesce(v_actor_role not in ('owner', 'admin'), true) then
    raise exception 'Only an owner or admin can invite.' using errcode = 'insufficient_privilege';
  end if;
  if p_role not in ('admin', 'developer', 'manager') or (p_role = 'admin' and v_actor_role <> 'owner') then
    raise exception 'You cannot invite that role.' using errcode = 'insufficient_privilege';
  end if;
  -- Never attach an invitation to an account that someone has already used.
  if not exists (
    select 1 from auth.users u
    where u.id = p_auth_user and lower(u.email) = lower(p_email)
      and u.email_confirmed_at is null and u.last_sign_in_at is null
  ) then
    raise exception 'An account with this email already exists. Manage it from the employee list.' using errcode = 'unique_violation';
  end if;
  select * into v_existing from public.workspace_members where workspace_id = p_workspace and user_id = p_auth_user;
  if found and v_existing.activated_at is not null then
    raise exception 'This person is already a member.' using errcode = 'unique_violation';
  end if;
  if exists (select 1 from public.profiles where username_normalized = v_username and id <> p_auth_user) then
    raise exception 'That username is taken.' using errcode = 'unique_violation';
  end if;
  update public.profiles set username_normalized = v_username, display_name = btrim(p_display_name)
    where id = p_auth_user;
  update public.invitations set status = 'revoked', revoked_at = now()
    where workspace_id = p_workspace and auth_user_id = p_auth_user and status = 'pending';
  insert into public.workspace_members (workspace_id, user_id, role, status)
  values (p_workspace, p_auth_user, p_role, 'invited')
  on conflict (workspace_id, user_id) do update set role = excluded.role, status = 'invited';
  insert into public.invitations (workspace_id, invited_email, username_normalized, display_name, invited_role,
                                  invited_by, auth_user_id, token_hash, expires_at)
  values (p_workspace, lower(p_email), v_username, btrim(p_display_name), p_role, p_actor, p_auth_user,
          p_token_hash, p_expires_at)
  returning id into v_id;
  insert into public.invitation_project_grants (invitation_id, workspace_id, project_id, permission)
  select v_id, p_workspace, (g ->> 'project_id')::uuid, g ->> 'permission'
  from jsonb_array_elements(coalesce(p_grants, '[]'::jsonb)) g;
  insert into public.admin_audit_logs (workspace_id, actor_id, action, target_user_id, metadata)
  values (p_workspace, p_actor, 'invitation.created', p_auth_user, jsonb_build_object('role', p_role));
  return v_id;
end $$;

create function public.svc_invitation_by_token(p_token_hash text)
returns table (id uuid, email text, display_name text, role text, workspace_name text, auth_user_id uuid, state text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.invited_email, i.display_name, i.invited_role, w.name, i.auth_user_id,
         case
           when i.status = 'accepted' then 'used'
           when i.status = 'revoked' then 'revoked'
           when i.expires_at <= now() then 'expired'
           else 'valid'
         end
  from public.invitations i
  join public.workspaces w on w.id = i.workspace_id
  where i.token_hash = p_token_hash
$$;

create function public.svc_accept_invitation(p_token_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.invitations%rowtype;
begin
  select * into v_inv from public.invitations where token_hash = p_token_hash for update;
  if not found or v_inv.status <> 'pending' or v_inv.expires_at <= now() then
    raise exception 'This invitation is no longer valid.' using errcode = 'check_violation';
  end if;
  update public.workspace_members set status = 'active', activated_at = now()
    where workspace_id = v_inv.workspace_id and user_id = v_inv.auth_user_id and status = 'invited';
  if not found then
    raise exception 'This invitation is no longer valid.' using errcode = 'check_violation';
  end if;
  insert into public.project_members (workspace_id, project_id, user_id, permission, granted_by)
  select g.workspace_id, g.project_id, v_inv.auth_user_id, g.permission, v_inv.invited_by
  from public.invitation_project_grants g where g.invitation_id = v_inv.id
  on conflict (project_id, user_id)
  do update set permission = excluded.permission, revoked_at = null;
  insert into public.user_preferences (user_id) values (v_inv.auth_user_id) on conflict do nothing;
  update public.invitations set status = 'accepted', accepted_at = now() where id = v_inv.id;
  insert into public.admin_audit_logs (workspace_id, actor_id, action, target_user_id)
  values (v_inv.workspace_id, v_inv.auth_user_id, 'invitation.accepted', v_inv.auth_user_id);
end $$;

revoke all on function public.create_project(uuid, text, text, text, text, date) from public, anon;
revoke all on function public.admin_set_project_grant(uuid, uuid, text) from public, anon;
revoke all on function public.admin_set_member(uuid, uuid, text, text, text) from public, anon;
revoke all on function public.transfer_ownership(uuid, uuid, text) from public, anon;
revoke all on function public.admin_revoke_invitation(uuid) from public, anon;
grant execute on function public.create_project(uuid, text, text, text, text, date) to authenticated;
grant execute on function public.admin_set_project_grant(uuid, uuid, text) to authenticated;
grant execute on function public.admin_set_member(uuid, uuid, text, text, text) to authenticated;
grant execute on function public.transfer_ownership(uuid, uuid, text) to authenticated;
grant execute on function public.admin_revoke_invitation(uuid) to authenticated;

revoke all on function public.svc_create_invitation(uuid, uuid, uuid, text, text, text, text, text, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.svc_invitation_by_token(text) from public, anon, authenticated;
revoke all on function public.svc_accept_invitation(text) from public, anon, authenticated;
grant execute on function public.svc_create_invitation(uuid, uuid, uuid, text, text, text, text, text, timestamptz, jsonb) to service_role;
grant execute on function public.svc_invitation_by_token(text) to service_role;
grant execute on function public.svc_accept_invitation(text) to service_role;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------
alter table public.projects enable row level security;
alter table public.project_modules enable row level security;
alter table public.project_members enable row level security;
alter table public.invitations enable row level security;
alter table public.invitation_project_grants enable row level security;

-- Admins see project names so they can manage grants; content still needs a grant.
create policy projects_read on public.projects for select to authenticated
  using (app.can_view_project(id) or app.is_admin(workspace_id));
create policy projects_update on public.projects for update to authenticated
  using (app.can_edit_project(id)) with check (app.can_edit_project(id));

create policy modules_read on public.project_modules for select to authenticated
  using (app.can_view_project(project_id));
create policy modules_insert on public.project_modules for insert to authenticated
  with check (app.can_edit_project(project_id));
create policy modules_update on public.project_modules for update to authenticated
  using (app.can_edit_project(project_id)) with check (app.can_edit_project(project_id));
create policy modules_delete on public.project_modules for delete to authenticated
  using (app.can_edit_project(project_id));

create policy project_members_read on public.project_members for select to authenticated
  using (user_id = (select auth.uid()) or app.is_admin(workspace_id) or app.can_view_project(project_id));

create policy invitations_read on public.invitations for select to authenticated
  using (app.is_admin(workspace_id));
create policy invitation_grants_read on public.invitation_project_grants for select to authenticated
  using (app.is_admin(workspace_id));

revoke all on public.projects, public.project_modules, public.project_members, public.invitations, public.invitation_project_grants
  from anon, authenticated;
grant select on public.projects, public.project_modules, public.project_members, public.invitation_project_grants to authenticated;
grant select (id, workspace_id, invited_email, username_normalized, display_name, invited_role, invited_by,
              auth_user_id, expires_at, accepted_at, revoked_at, status, created_at)
  on public.invitations to authenticated;
grant update (name, description, status, start_date, target_date, color) on public.projects to authenticated;
grant insert, update, delete on public.project_modules to authenticated;
grant all on public.projects, public.project_modules, public.project_members, public.invitations, public.invitation_project_grants
  to service_role;

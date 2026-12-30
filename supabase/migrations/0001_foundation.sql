-- DevDesk 0001: identity, workspace, membership and access helpers.
-- Every table is default-deny: RLS is on and grants are explicit.

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  username_normalized text not null unique check (username_normalized ~ '^[a-z0-9._-]{3,32}$'),
  timezone text not null default 'Asia/Colombo',
  avatar_url text,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  owner_id uuid not null references public.profiles (id),
  timezone text not null default 'Asia/Colombo',
  week_start int not null default 1 check (week_start between 0 and 6),
  working_days int[] not null default '{1,2,3,4,5}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'developer', 'manager')),
  status text not null check (status in ('invited', 'active', 'suspended', 'deactivated')),
  activated_at timestamptz,
  suspended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id, status);

create table public.user_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  day_capacity_min int not null default 480 check (day_capacity_min between 0 and 1440),
  report_template text,
  notifications_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  action text not null,
  target_user_id uuid,
  project_id uuid,
  reason text,
  metadata jsonb not null default '{}',
  occurred_at timestamptz not null default now()
);
create index admin_audit_logs_ws_idx on public.admin_audit_logs (workspace_id, occurred_at desc);

-- ---------------------------------------------------------------------------
-- Access helpers (security definer so policies do not recurse)
-- ---------------------------------------------------------------------------
create function app.member_role(p_workspace uuid) returns text
language sql stable security definer set search_path = '' as $$
  select role from public.workspace_members
  where workspace_id = p_workspace and user_id = (select auth.uid()) and status = 'active'
$$;

create function app.is_member(p_workspace uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.member_role(p_workspace) is not null
$$;

create function app.is_admin(p_workspace uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.member_role(p_workspace) in ('owner', 'admin'), false)
$$;

-- Can the caller see this person's profile? Only co-members of a workspace the caller is active in.
create function app.shares_workspace(p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.workspace_members mine
    join public.workspace_members theirs on theirs.workspace_id = mine.workspace_id
    where mine.user_id = (select auth.uid()) and mine.status = 'active' and theirs.user_id = p_other
  )
$$;

create function app.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function app.touch_updated_at();
create trigger workspaces_touch before update on public.workspaces
  for each row execute function app.touch_updated_at();
create trigger workspace_members_touch before update on public.workspace_members
  for each row execute function app.touch_updated_at();
create trigger user_preferences_touch before update on public.user_preferences
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Profile creation for every Auth user
-- ---------------------------------------------------------------------------
create function app.ensure_profile(p_id uuid, p_email text, p_meta jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  base text;
  candidate text;
  n int := 0;
begin
  if exists (select 1 from public.profiles where id = p_id) then
    return;
  end if;
  base := left(regexp_replace(lower(coalesce(nullif(p_meta ->> 'username', ''), split_part(p_email, '@', 1))), '[^a-z0-9._-]', '', 'g'), 28);
  if length(base) < 3 then
    base := base || 'user';
  end if;
  candidate := base;
  while exists (select 1 from public.profiles where username_normalized = candidate) loop
    n := n + 1;
    candidate := base || n::text;
  end loop;
  insert into public.profiles (id, email, display_name, username_normalized)
  values (
    p_id,
    coalesce(p_email, ''),
    left(coalesce(nullif(btrim(p_meta ->> 'display_name'), ''), split_part(p_email, '@', 1), 'User'), 120),
    candidate
  );
end $$;

create function app.on_auth_user_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform app.ensure_profile(new.id, new.email, coalesce(new.raw_user_meta_data, '{}'::jsonb));
  elsif new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end $$;

create trigger devdesk_auth_user_created after insert on auth.users
  for each row execute function app.on_auth_user_changed();
create trigger devdesk_auth_user_email after update of email on auth.users
  for each row execute function app.on_auth_user_changed();

-- Users created before this migration.
select app.ensure_profile(u.id, u.email, coalesce(u.raw_user_meta_data, '{}'::jsonb)) from auth.users u;

-- ---------------------------------------------------------------------------
-- Members may change their own sign-in username. The format is checked by the table.
-- ---------------------------------------------------------------------------
create function public.set_username(p_username text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in first.' using errcode = 'insufficient_privilege';
  end if;
  update public.profiles set username_normalized = lower(btrim(p_username)) where id = (select auth.uid());
exception
  when unique_violation then
    raise exception 'That username is taken.' using errcode = 'unique_violation';
  when check_violation then
    raise exception 'Usernames use 3–32 letters, numbers, dot, dash or underscore.' using errcode = 'check_violation';
end $$;
revoke all on function public.set_username(text) from public, anon;
grant execute on function public.set_username(text) to authenticated;

-- ---------------------------------------------------------------------------
-- One-time owner bootstrap. Run from the SQL editor only; never exposed to the API.
-- ---------------------------------------------------------------------------
create function app.bootstrap_owner(
  p_email text,
  p_display_name text,
  p_username text,
  p_workspace_name text default 'Company workspace'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_workspace uuid;
begin
  if exists (select 1 from public.workspaces) then
    raise exception 'Bootstrap already completed: a workspace exists.';
  end if;
  select id into v_user from auth.users where lower(email) = lower(btrim(p_email));
  if v_user is null then
    raise exception 'No Auth user with email %. Create it first under Authentication > Users.', p_email;
  end if;
  perform app.ensure_profile(v_user, p_email, '{}'::jsonb);
  update public.profiles
    set display_name = btrim(p_display_name), username_normalized = lower(btrim(p_username))
    where id = v_user;
  insert into public.workspaces (name, owner_id) values (btrim(p_workspace_name), v_user)
    returning id into v_workspace;
  insert into public.workspace_members (workspace_id, user_id, role, status, activated_at)
    values (v_workspace, v_user, 'owner', 'active', now());
  insert into public.user_preferences (user_id) values (v_user) on conflict do nothing;
  insert into public.admin_audit_logs (workspace_id, actor_id, action, target_user_id)
    values (v_workspace, v_user, 'workspace.bootstrapped', v_user);
  return v_workspace;
end $$;
revoke all on function app.bootstrap_owner(text, text, text, text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Ownership invariant: a workspace always keeps one active owner.
-- ---------------------------------------------------------------------------
create function app.require_active_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.workspaces w where w.id = old.workspace_id)
     and not exists (
       select 1 from public.workspace_members m
       where m.workspace_id = old.workspace_id and m.role = 'owner' and m.status = 'active'
     ) then
    raise exception 'The last active owner cannot be demoted or disabled.' using errcode = 'check_violation';
  end if;
  return null;
end $$;

create constraint trigger workspace_members_owner_guard
  after update or delete on public.workspace_members
  deferrable initially deferred
  for each row execute function app.require_active_owner();

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.user_preferences enable row level security;
alter table public.admin_audit_logs enable row level security;

create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or app.shares_workspace(id));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy workspaces_read on public.workspaces for select to authenticated
  using (app.is_member(id));
create policy workspaces_update on public.workspaces for update to authenticated
  using (app.is_admin(id)) with check (app.is_admin(id));

-- A user always sees their own membership row, so the app can explain a suspended or pending account.
create policy members_read on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()) or app.is_member(workspace_id));

create policy preferences_self on public.user_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy audit_read on public.admin_audit_logs for select to authenticated
  using (app.is_admin(workspace_id));

-- Admins may change working calendar settings; only the owner may rename.
create function app.guard_workspace_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.name is distinct from old.name and app.member_role(old.id) is distinct from 'owner' then
    raise exception 'Only the owner can rename the workspace.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger workspaces_guard before update on public.workspaces
  for each row execute function app.guard_workspace_update();

revoke all on public.profiles, public.workspaces, public.workspace_members, public.user_preferences, public.admin_audit_logs
  from anon, authenticated;
grant select on public.profiles, public.workspaces, public.workspace_members, public.user_preferences, public.admin_audit_logs
  to authenticated;
grant update (display_name, timezone, avatar_url, last_active_at) on public.profiles to authenticated;
grant update (name, timezone, week_start, working_days) on public.workspaces to authenticated;
grant insert, update on public.user_preferences to authenticated;
grant all on public.profiles, public.workspaces, public.workspace_members, public.user_preferences, public.admin_audit_logs
  to service_role;

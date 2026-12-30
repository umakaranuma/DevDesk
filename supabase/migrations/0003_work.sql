-- DevDesk 0003: tasks, daily plans, journal and time entries.
-- History is written by triggers, so every change records exactly one event.

create table app.ref_counters (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  prefix text not null,
  last_no int not null default 0,
  primary key (workspace_id, prefix)
);

create function app.next_ref(p_workspace uuid, p_prefix text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_no int;
begin
  insert into app.ref_counters as c (workspace_id, prefix, last_no) values (p_workspace, p_prefix, 1)
  on conflict (workspace_id, prefix) do update set last_no = c.last_no + 1
  returning last_no into v_no;
  return p_prefix || '-' || lpad(v_no::text, greatest(3, length(v_no::text)), '0');
end $$;

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  ref text not null default '',
  owner_user_id uuid not null default auth.uid() references public.profiles (id),
  created_by uuid not null default auth.uid() references public.profiles (id),
  visibility text not null default 'private' check (visibility in ('private', 'project')),
  assignee_id uuid references public.profiles (id),
  project_id uuid,
  module_id uuid,
  title text not null check (length(btrim(title)) between 1 and 300),
  description text not null default '',
  acceptance_criteria text not null default '',
  type text not null default 'feature' check (type in
    ('feature', 'bug', 'improvement', 'research', 'testing', 'deployment', 'documentation', 'maintenance', 'meeting', 'other')),
  status text not null default 'inbox' check (status in
    ('inbox', 'backlog', 'planned', 'in_progress', 'testing', 'blocked', 'on_hold', 'completed', 'cancelled')),
  priority text not null default 'medium' check (priority in ('urgent', 'high', 'medium', 'low')),
  source text not null default '',
  schedule_date date,
  due_date date,
  estimate_min int check (estimate_min between 0 and 100000),
  completed_at timestamptz,
  blocked_reason text,
  blocked_by text,
  prior_status text,
  followup_date date,
  resolution_note text,
  cancel_reason text,
  severity text check (severity in ('critical', 'high', 'medium', 'low')),
  bug_details jsonb not null default '{}',
  archived_at timestamptz,
  sort_order double precision not null default 0,
  revision int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, ref),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id),
  foreign key (module_id, project_id) references public.project_modules (id, project_id),
  check (visibility = 'private' or project_id is not null),
  check (module_id is null or project_id is not null)
);
create index tasks_status_idx on public.tasks (workspace_id, status, schedule_date);
create index tasks_due_idx on public.tasks (workspace_id, due_date);
create index tasks_owner_idx on public.tasks (owner_user_id, visibility);
create index tasks_project_idx on public.tasks (project_id);

create table public.task_subtasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  task_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 300),
  is_done boolean not null default false,
  position int not null default 0,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (task_id, workspace_id) references public.tasks (id, workspace_id) on delete cascade
);
create index task_subtasks_task_idx on public.task_subtasks (task_id, position);

create table public.task_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  task_id uuid not null,
  author_id uuid not null default auth.uid() references public.profiles (id),
  body text not null check (length(btrim(body)) between 1 and 20000),
  edited_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (task_id, workspace_id) references public.tasks (id, workspace_id) on delete cascade
);
create index task_notes_task_idx on public.task_notes (task_id, created_at);

create table public.daily_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  plan_date date not null,
  review_status text not null default 'open' check (review_status in ('open', 'reviewed')),
  closed_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id, plan_date),
  unique (id, workspace_id)
);

create table public.daily_plan_tasks (
  daily_plan_id uuid not null,
  task_id uuid not null,
  workspace_id uuid not null,
  is_focus boolean not null default false,
  position int not null default 0,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (daily_plan_id, task_id),
  foreign key (daily_plan_id, workspace_id) references public.daily_plans (id, workspace_id) on delete cascade,
  foreign key (task_id, workspace_id) references public.tasks (id, workspace_id) on delete cascade
);

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  actor_id uuid not null default auth.uid() references public.profiles (id),
  visibility text not null default 'private' check (visibility in ('private', 'project')),
  entity_type text not null default 'manual',
  entity_id uuid,
  task_id uuid,
  project_id uuid,
  event_type text not null,
  occurred_at timestamptz not null default now(),
  before_data jsonb,
  after_data jsonb,
  title text not null check (length(btrim(title)) between 1 and 400),
  body text,
  severity text check (severity in ('critical', 'high', 'medium', 'low')),
  duration_min int check (duration_min between 0 and 100000),
  source text not null default 'manual' check (source in ('system', 'manual')),
  idempotency_key text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, actor_id, idempotency_key),
  check (visibility = 'private' or project_id is not null)
);
create index activity_logs_time_idx on public.activity_logs (workspace_id, actor_id, occurred_at desc);
create index activity_logs_task_idx on public.activity_logs (task_id, occurred_at);
create index activity_logs_project_idx on public.activity_logs (project_id, occurred_at desc);

create table public.activity_revisions (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activity_logs (id) on delete cascade,
  previous jsonb not null,
  changed_at timestamptz not null default now()
);

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete set null,
  project_id uuid,
  start_at timestamptz not null default now(),
  end_at timestamptz,
  duration_min int not null default 0 check (duration_min >= 0),
  source text not null default 'timer' check (source in ('timer', 'manual')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  check (end_at is null or end_at >= start_at)
);
create unique index time_entries_one_running on public.time_entries (user_id) where end_at is null;

create function app.time_entry_duration() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.source = 'timer' and new.end_at is not null then
    new.duration_min := greatest(0, round(extract(epoch from (new.end_at - new.start_at)) / 60)::int);
  end if;
  return new;
end $$;
create trigger time_entries_duration before insert or update on public.time_entries
  for each row execute function app.time_entry_duration();

-- ---------------------------------------------------------------------------
-- Event writer (only triggers and functions call this)
-- ---------------------------------------------------------------------------
create function app.log_task_event(
  p_task public.tasks, p_event text, p_title text,
  p_before jsonb default null, p_after jsonb default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activity_logs (workspace_id, actor_id, visibility, entity_type, entity_id, task_id, project_id,
                                    event_type, title, before_data, after_data, source)
  values (p_task.workspace_id, coalesce(auth.uid(), p_task.owner_user_id), p_task.visibility, 'task', p_task.id,
          p_task.id, p_task.project_id, p_event, left(p_title, 400), p_before, p_after, 'system');
end $$;

-- ---------------------------------------------------------------------------
-- Task rules
-- ---------------------------------------------------------------------------
create function app.tasks_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.ref := app.next_ref(new.workspace_id, case when new.type = 'bug' then 'BUG' else 'DEV' end);
    new.revision := 1;
    new.created_at := now();
    if new.schedule_date is not null and new.status in ('inbox', 'backlog') then
      new.status := 'planned';
    end if;
  else
    new.ref := old.ref;
    new.workspace_id := old.workspace_id;
    new.owner_user_id := old.owner_user_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if auth.uid() is not null and auth.uid() <> old.owner_user_id then
      if new.visibility is distinct from old.visibility or new.project_id is distinct from old.project_id then
        raise exception 'Only the owner can change how this task is shared.' using errcode = 'insufficient_privilege';
      end if;
    end if;
    if new.status is distinct from old.status and new.status in ('inbox', 'backlog') then
      new.schedule_date := null;
    elsif new.schedule_date is not null and new.status in ('inbox', 'backlog') then
      new.status := 'planned';
    end if;
    new.revision := old.revision + 1;
  end if;
  new.updated_at := now();

  if new.status = 'blocked' then
    if coalesce(btrim(new.blocked_reason), '') = '' then
      raise exception 'A blocked task needs a reason.' using errcode = 'check_violation';
    end if;
    if tg_op = 'UPDATE' and old.status <> 'blocked' then
      new.prior_status := old.status;
      new.resolution_note := null;
    end if;
  end if;
  if new.status = 'cancelled' and coalesce(btrim(new.cancel_reason), '') = '' then
    raise exception 'Cancelling a task needs a reason.' using errcode = 'check_violation';
  end if;
  if new.status = 'completed' then
    if tg_op = 'UPDATE' and old.status = 'completed' then
      new.completed_at := old.completed_at;
    else
      new.completed_at := now();
    end if;
  else
    new.completed_at := null;
  end if;

  if new.assignee_id is not null then
    if new.visibility = 'private' then
      if new.assignee_id <> new.owner_user_id then
        raise exception 'Share the task with a project before assigning someone else.' using errcode = 'check_violation';
      end if;
    elsif (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) and not exists (
      select 1 from public.project_members pm
      join public.workspace_members wm on wm.workspace_id = pm.workspace_id and wm.user_id = pm.user_id
      where pm.project_id = new.project_id and pm.user_id = new.assignee_id and pm.revoked_at is null and wm.status = 'active'
    ) then
      raise exception 'The assignee must be an active project member.' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

-- Keeps the active daily-plan entry aligned with the task's scheduled date; old entries are kept as history.
create function app.sync_task_plan(p_task public.tasks) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := coalesce(p_task.assignee_id, p_task.owner_user_id);
  v_plan uuid;
begin
  update public.daily_plan_tasks dpt set removed_at = now()
  from public.daily_plans dp
  where dpt.daily_plan_id = dp.id and dpt.task_id = p_task.id and dpt.removed_at is null
    and (p_task.schedule_date is null or dp.plan_date <> p_task.schedule_date);

  if p_task.schedule_date is null then
    return;
  end if;
  insert into public.daily_plans (workspace_id, user_id, plan_date)
  values (p_task.workspace_id, v_user, p_task.schedule_date)
  on conflict (workspace_id, user_id, plan_date) do nothing;
  select id into v_plan from public.daily_plans
    where workspace_id = p_task.workspace_id and user_id = v_user and plan_date = p_task.schedule_date;
  insert into public.daily_plan_tasks (daily_plan_id, task_id, workspace_id, position)
  values (v_plan, p_task.id, p_task.workspace_id,
          (select coalesce(max(position), 0) + 1 from public.daily_plan_tasks where daily_plan_id = v_plan))
  on conflict (daily_plan_id, task_id) do update set
    is_focus = case when public.daily_plan_tasks.removed_at is null then public.daily_plan_tasks.is_focus else false end,
    removed_at = null;
end $$;

create function app.tasks_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_event text;
  v_reason text;
begin
  if tg_op = 'INSERT' then
    perform app.log_task_event(new, 'task.created', 'Created ' || new.ref || ': ' || new.title, null,
      jsonb_build_object('status', new.status, 'priority', new.priority, 'schedule_date', new.schedule_date,
                         'due_date', new.due_date, 'type', new.type));
    if new.schedule_date is not null then
      perform app.sync_task_plan(new);
    end if;
    return null;
  end if;

  if new.status is distinct from old.status then
    v_event := case
      when new.status = 'completed' then 'task.completed'
      when old.status = 'completed' then 'task.reopened'
      when new.status = 'blocked' then 'task.blocked'
      when old.status = 'blocked' then 'task.unblocked'
      else 'task.status_changed'
    end;
    v_reason := case
      when new.status = 'blocked' then new.blocked_reason
      when new.status = 'cancelled' then new.cancel_reason
      when old.status = 'blocked' then new.resolution_note
    end;
    perform app.log_task_event(new, v_event,
      case v_event
        when 'task.completed' then 'Completed '
        when 'task.reopened' then 'Reopened '
        when 'task.blocked' then 'Blocked '
        when 'task.unblocked' then 'Unblocked '
        else case when new.status = 'in_progress' then 'Started ' else 'Moved ' end
      end || new.ref || ': ' || new.title,
      jsonb_build_object('status', old.status),
      jsonb_build_object('status', new.status, 'reason', v_reason));
  end if;

  if new.schedule_date is distinct from old.schedule_date then
    perform app.log_task_event(new,
      case when old.schedule_date is null then 'task.scheduled'
           when new.schedule_date is null then 'task.unscheduled'
           else 'task.rescheduled' end,
      case when new.schedule_date is null then 'Unscheduled '
           when old.schedule_date is null then 'Scheduled '
           else 'Rescheduled ' end || new.ref || ': ' || new.title,
      jsonb_build_object('schedule_date', old.schedule_date),
      jsonb_build_object('schedule_date', new.schedule_date));
  end if;
  if new.schedule_date is distinct from old.schedule_date or new.assignee_id is distinct from old.assignee_id then
    perform app.sync_task_plan(new);
  end if;

  if new.due_date is distinct from old.due_date then
    perform app.log_task_event(new, 'task.due_changed', 'Changed the due date of ' || new.ref || ': ' || new.title,
      jsonb_build_object('due_date', old.due_date), jsonb_build_object('due_date', new.due_date));
  end if;

  if (new.archived_at is null) <> (old.archived_at is null) then
    perform app.log_task_event(new, case when new.archived_at is null then 'task.restored' else 'task.archived' end,
      case when new.archived_at is null then 'Restored ' else 'Archived ' end || new.ref || ': ' || new.title);
  end if;

  -- Making a task private again also hides its earlier shared history.
  if old.visibility = 'project' and new.visibility = 'private' then
    update public.activity_logs set visibility = 'private' where task_id = new.id;
  end if;
  return null;
end $$;

create trigger tasks_before before insert or update on public.tasks
  for each row execute function app.tasks_before_write();
create trigger tasks_after after insert or update on public.tasks
  for each row execute function app.tasks_after_write();

create function app.can_view_task(p_task uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tasks t where t.id = p_task
                 and app.can_view(t.workspace_id, t.owner_user_id, t.visibility, t.project_id))
$$;

create function app.can_edit_task(p_task uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tasks t where t.id = p_task
                 and app.can_edit(t.workspace_id, t.owner_user_id, t.visibility, t.project_id))
$$;

create function app.subtask_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks;
  v_row public.task_subtasks;
  v_event text;
  v_verb text;
begin
  v_row := case when tg_op = 'DELETE' then old else new end;
  select * into v_task from public.tasks where id = v_row.task_id;
  if not found then
    return null;
  end if;
  if tg_op = 'INSERT' then
    v_event := 'subtask.added'; v_verb := 'Added subtask';
  elsif tg_op = 'DELETE' then
    v_event := 'subtask.removed'; v_verb := 'Removed subtask';
  elsif new.is_done is distinct from old.is_done then
    v_event := case when new.is_done then 'subtask.done' else 'subtask.undone' end;
    v_verb := case when new.is_done then 'Checked off' else 'Unchecked' end;
  elsif new.title is distinct from old.title then
    v_event := 'subtask.renamed'; v_verb := 'Renamed subtask';
  else
    return null;
  end if;
  perform app.log_task_event(v_task, v_event, v_verb || ' "' || v_row.title || '" on ' || v_task.ref);
  return null;
end $$;

create function app.subtask_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not new.is_done then
    new.completed_at := null;
  elsif tg_op = 'INSERT' or not old.is_done then
    new.completed_at := now();
  end if;
  return new;
end $$;
create trigger task_subtasks_before before insert or update on public.task_subtasks
  for each row execute function app.subtask_before_write();
create trigger task_subtasks_events after insert or update or delete on public.task_subtasks
  for each row execute function app.subtask_events();

create function app.note_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks;
begin
  select * into v_task from public.tasks where id = new.task_id;
  perform app.log_task_event(v_task, 'note.added', 'Added a progress note to ' || v_task.ref || ': ' || v_task.title);
  return null;
end $$;
create trigger task_notes_events after insert on public.task_notes
  for each row execute function app.note_events();

-- Manual journal corrections keep the previous version.
create function app.activity_correction() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.source = 'manual' then
    insert into public.activity_revisions (activity_id, previous) values (old.id, to_jsonb(old));
  end if;
  return new;
end $$;
create trigger activity_logs_correction before update on public.activity_logs
  for each row when (old.title is distinct from new.title or old.body is distinct from new.body
                     or old.occurred_at is distinct from new.occurred_at or old.event_type is distinct from new.event_type
                     or old.duration_min is distinct from new.duration_min or old.archived_at is distinct from new.archived_at)
  execute function app.activity_correction();

-- ---------------------------------------------------------------------------
-- Planning operations
-- ---------------------------------------------------------------------------
create function public.set_task_focus(p_task uuid, p_date date, p_focus boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_workspace uuid;
  v_plan uuid;
  v_count int;
begin
  select workspace_id into v_workspace from public.tasks where id = p_task;
  if v_workspace is null or not app.can_view_task(p_task) then
    raise exception 'Task not found.' using errcode = 'insufficient_privilege';
  end if;
  insert into public.daily_plans (workspace_id, user_id, plan_date) values (v_workspace, auth.uid(), p_date)
  on conflict (workspace_id, user_id, plan_date) do nothing;
  select id into v_plan from public.daily_plans
    where workspace_id = v_workspace and user_id = auth.uid() and plan_date = p_date for update;
  if p_focus then
    select count(*) into v_count from public.daily_plan_tasks dpt
      join public.tasks t on t.id = dpt.task_id
      where dpt.daily_plan_id = v_plan and dpt.is_focus and dpt.removed_at is null
        and dpt.task_id <> p_task and t.archived_at is null;
    if v_count >= 3 then
      raise exception 'You already have three focus tasks. Remove one first.' using errcode = 'check_violation';
    end if;
  end if;
  insert into public.daily_plan_tasks (daily_plan_id, task_id, workspace_id, is_focus, position)
  values (v_plan, p_task, v_workspace, p_focus,
          (select coalesce(max(position), 0) + 1 from public.daily_plan_tasks where daily_plan_id = v_plan))
  on conflict (daily_plan_id, task_id) do update set is_focus = p_focus, removed_at = null;
end $$;

create function public.reorder_focus(p_date date, p_task_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.daily_plan_tasks dpt set position = array_position(p_task_ids, dpt.task_id)
  from public.daily_plans dp
  where dp.id = dpt.daily_plan_id and dp.user_id = auth.uid() and dp.plan_date = p_date
    and dpt.task_id = any (p_task_ids) and app.is_member(dp.workspace_id)
$$;

create function public.close_day(p_workspace uuid, p_date date, p_notes text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_first boolean;
begin
  if not app.is_member(p_workspace) then
    raise exception 'Not a member.' using errcode = 'insufficient_privilege';
  end if;
  insert into public.daily_plans (workspace_id, user_id, plan_date) values (p_workspace, auth.uid(), p_date)
  on conflict (workspace_id, user_id, plan_date) do nothing;
  select review_status <> 'reviewed' into v_first from public.daily_plans
    where workspace_id = p_workspace and user_id = auth.uid() and plan_date = p_date for update;
  update public.daily_plans set review_status = 'reviewed', closed_at = now(), notes = coalesce(p_notes, '')
    where workspace_id = p_workspace and user_id = auth.uid() and plan_date = p_date;
  if v_first then
    insert into public.activity_logs (workspace_id, actor_id, entity_type, event_type, title, body, source)
    values (p_workspace, auth.uid(), 'plan', 'day.reviewed', 'Reviewed the day ' || p_date::text,
            nullif(btrim(p_notes), ''), 'system');
  end if;
end $$;

revoke all on function public.set_task_focus(uuid, date, boolean) from public, anon;
revoke all on function public.reorder_focus(date, uuid[]) from public, anon;
revoke all on function public.close_day(uuid, date, text) from public, anon;
grant execute on function public.set_task_focus(uuid, date, boolean) to authenticated;
grant execute on function public.reorder_focus(date, uuid[]) to authenticated;
grant execute on function public.close_day(uuid, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------
alter table public.tasks enable row level security;
alter table public.task_subtasks enable row level security;
alter table public.task_notes enable row level security;
alter table public.daily_plans enable row level security;
alter table public.daily_plan_tasks enable row level security;
alter table public.activity_logs enable row level security;
alter table public.activity_revisions enable row level security;
alter table public.time_entries enable row level security;

create policy tasks_read on public.tasks for select to authenticated
  using (app.can_view(workspace_id, owner_user_id, visibility, project_id));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (
    owner_user_id = (select auth.uid()) and created_by = (select auth.uid())
    and app.can_edit(workspace_id, owner_user_id, visibility, project_id)
    and (project_id is null or app.can_view_project(project_id))
  );
create policy tasks_update on public.tasks for update to authenticated
  using (app.can_edit(workspace_id, owner_user_id, visibility, project_id))
  with check (
    app.can_edit(workspace_id, owner_user_id, visibility, project_id)
    and (project_id is null or app.can_view_project(project_id))
  );

create policy subtasks_read on public.task_subtasks for select to authenticated
  using (app.can_view_task(task_id));
create policy subtasks_insert on public.task_subtasks for insert to authenticated
  with check (app.can_edit_task(task_id));
create policy subtasks_update on public.task_subtasks for update to authenticated
  using (app.can_edit_task(task_id)) with check (app.can_edit_task(task_id));
create policy subtasks_delete on public.task_subtasks for delete to authenticated
  using (app.can_edit_task(task_id));

create policy notes_read on public.task_notes for select to authenticated
  using (app.can_view_task(task_id));
create policy notes_insert on public.task_notes for insert to authenticated
  with check (author_id = (select auth.uid()) and app.can_edit_task(task_id));
create policy notes_update on public.task_notes for update to authenticated
  using (author_id = (select auth.uid()) and app.can_edit_task(task_id))
  with check (author_id = (select auth.uid()) and app.can_edit_task(task_id));

create policy plans_own on public.daily_plans for select to authenticated
  using (user_id = (select auth.uid()) and app.is_member(workspace_id));
create policy plan_tasks_own on public.daily_plan_tasks for select to authenticated
  using (exists (select 1 from public.daily_plans p
                 where p.id = daily_plan_id and p.user_id = (select auth.uid()) and app.is_member(p.workspace_id)));

-- Private events belong to their actor. Shared-task history follows the project grant.
create policy activity_read on public.activity_logs for select to authenticated
  using (
    (visibility = 'private' and actor_id = (select auth.uid()) and app.is_member(workspace_id))
    or (visibility = 'project' and app.can_view_project(project_id))
  );
create policy activity_insert on public.activity_logs for insert to authenticated
  with check (
    actor_id = (select auth.uid()) and source = 'manual' and visibility = 'private'
    and event_type like 'manual.%' and app.is_member(workspace_id)
    and (task_id is null or app.can_view_task(task_id))
    and (project_id is null or app.can_view_project(project_id))
  );
create policy activity_update on public.activity_logs for update to authenticated
  using (actor_id = (select auth.uid()) and source = 'manual' and app.is_member(workspace_id))
  with check (
    actor_id = (select auth.uid()) and source = 'manual' and visibility = 'private' and event_type like 'manual.%'
    and (task_id is null or app.can_view_task(task_id))
    and (project_id is null or app.can_view_project(project_id))
  );

create policy activity_revisions_read on public.activity_revisions for select to authenticated
  using (exists (select 1 from public.activity_logs a where a.id = activity_id and a.actor_id = (select auth.uid())));

create policy time_entries_own on public.time_entries for all to authenticated
  using (user_id = (select auth.uid()) and app.is_member(workspace_id))
  with check (user_id = (select auth.uid()) and app.is_member(workspace_id)
              and (task_id is null or app.can_view_task(task_id)));

revoke all on public.tasks, public.task_subtasks, public.task_notes, public.daily_plans, public.daily_plan_tasks,
  public.activity_logs, public.activity_revisions, public.time_entries from anon, authenticated;
grant select, insert, update on public.tasks, public.task_notes to authenticated;
grant select, insert, update, delete on public.task_subtasks, public.time_entries to authenticated;
grant select on public.daily_plans, public.daily_plan_tasks, public.activity_revisions to authenticated;
grant select, insert on public.activity_logs to authenticated;
grant update (title, body, occurred_at, event_type, duration_min, severity, project_id, task_id, archived_at)
  on public.activity_logs to authenticated;
grant all on public.tasks, public.task_subtasks, public.task_notes, public.daily_plans, public.daily_plan_tasks,
  public.activity_logs, public.activity_revisions, public.time_entries to service_role;

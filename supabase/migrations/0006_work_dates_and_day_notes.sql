-- DevDesk 0006: record work on the day it was really done, and keep day-wise notes.
-- Safe to run once on a database that already has 0001 to 0005. No existing data is changed.

-- ---------------------------------------------------------------------------
-- Completion dates
-- ---------------------------------------------------------------------------
create function app.user_tz(p_workspace uuid, p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select nullif(timezone, '') from public.profiles where id = p_user),
    (select nullif(timezone, '') from public.workspaces where id = p_workspace),
    'Asia/Colombo')
$$;

-- Same as app.log_task_event, for something that happened earlier than it was recorded.
create function app.log_task_event_at(
  p_task public.tasks, p_event text, p_title text, p_before jsonb, p_after jsonb, p_at timestamptz
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activity_logs (workspace_id, actor_id, visibility, entity_type, entity_id, task_id, project_id,
                                    event_type, title, before_data, after_data, source, occurred_at)
  values (p_task.workspace_id, coalesce(auth.uid(), p_task.owner_user_id), p_task.visibility, 'task', p_task.id,
          p_task.id, p_task.project_id, p_event, left(p_title, 400), p_before, p_after, 'system', p_at);
end $$;

revoke all on function app.user_tz(uuid, uuid) from public, anon, authenticated;
revoke all on function app.log_task_event_at(public.tasks, text, text, jsonb, jsonb, timestamptz) from public, anon, authenticated;

create or replace function app.tasks_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_done date;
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
    -- The caller may say when the work was finished; otherwise it is now (or unchanged).
    if tg_op = 'UPDATE' and old.status = 'completed' then
      new.completed_at := coalesce(new.completed_at, old.completed_at);
    else
      new.completed_at := coalesce(new.completed_at, now());
    end if;
    if new.completed_at > now() + interval '5 minutes' then
      raise exception 'The completion date cannot be in the future.' using errcode = 'check_violation';
    end if;
    -- Work finished before its scheduled day belongs to the day it was finished.
    v_done := (new.completed_at at time zone app.user_tz(new.workspace_id, coalesce(new.assignee_id, new.owner_user_id)))::date;
    if new.schedule_date > v_done then
      if tg_op = 'INSERT' then
        new.schedule_date := v_done;
      elsif new.completed_at is distinct from old.completed_at then
        new.schedule_date := v_done;
      end if;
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

create or replace function app.tasks_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_event text;
  v_reason text;
  v_title text;
  v_tz text;
  v_at timestamptz := now();
  v_past boolean := false;
  v_note jsonb := '{}';
  v_completion_changed boolean := false;
  v_pulled_back boolean := false;
begin
  if new.status = 'completed' then
    v_completion_changed := tg_op = 'INSERT';
    if tg_op = 'UPDATE' then
      v_completion_changed := new.completed_at is distinct from old.completed_at;
    end if;
    v_tz := app.user_tz(new.workspace_id, coalesce(new.assignee_id, new.owner_user_id));
    v_at := least(new.completed_at, now());
    v_past := (v_at at time zone v_tz)::date < (now() at time zone v_tz)::date;
    if v_past then
      v_note := jsonb_build_object('backdated', true, 'recorded_at', now());
    end if;
  end if;

  if tg_op = 'INSERT' then
    -- A task recorded after the fact existed when it was finished, so both entries carry that day.
    perform app.log_task_event_at(new, 'task.created', 'Created ' || new.ref || ': ' || new.title, null,
      jsonb_build_object('status', new.status, 'priority', new.priority, 'schedule_date', new.schedule_date,
                         'due_date', new.due_date, 'type', new.type) || v_note,
      case when new.status = 'completed' then v_at - interval '1 second' else now() end);
    if new.status = 'completed' then
      perform app.log_task_event_at(new, 'task.completed', 'Completed ' || new.ref || ': ' || new.title, null,
        jsonb_build_object('status', new.status) || v_note, v_at);
    end if;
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
    v_title := case v_event
        when 'task.completed' then 'Completed '
        when 'task.reopened' then 'Reopened '
        when 'task.blocked' then 'Blocked '
        when 'task.unblocked' then 'Unblocked '
        else case when new.status = 'in_progress' then 'Started ' else 'Moved ' end
      end || new.ref || ': ' || new.title;
    perform app.log_task_event_at(new, v_event, v_title,
      jsonb_build_object('status', old.status),
      jsonb_build_object('status', new.status, 'reason', v_reason) || case when v_event = 'task.completed' then v_note else '{}'::jsonb end,
      case when v_event = 'task.completed' then v_at else now() end);
  elsif v_completion_changed then
    -- A corrected completion date moves the completion entry instead of adding a second one.
    update public.activity_logs a
      set occurred_at = v_at,
          after_data = (coalesce(a.after_data, '{}') - 'backdated')
            || case when v_past
                 then jsonb_build_object('backdated', true, 'recorded_at', coalesce(a.after_data -> 'recorded_at', to_jsonb(a.occurred_at)))
                 else '{}'::jsonb end
      where a.id = (select l.id from public.activity_logs l
                    where l.task_id = new.id and l.event_type = 'task.completed'
                    order by l.occurred_at desc, l.created_at desc limit 1);
    if not found then
      perform app.log_task_event_at(new, 'task.completed', 'Completed ' || new.ref || ': ' || new.title, null,
        jsonb_build_object('status', new.status) || v_note, v_at);
    end if;
  end if;

  if v_completion_changed and v_past then
    -- The creation entry cannot be later than the completion.
    update public.activity_logs a
      set occurred_at = v_at - interval '1 second',
          after_data = coalesce(a.after_data, '{}')
            || jsonb_build_object('backdated', true, 'recorded_at', coalesce(a.after_data -> 'recorded_at', to_jsonb(a.occurred_at)))
      where a.task_id = new.id and a.event_type = 'task.created' and a.occurred_at > v_at;
  end if;

  if new.schedule_date is distinct from old.schedule_date then
    -- Moving the schedule because the work was done earlier is part of the completion, not a reschedule.
    if new.status = 'completed' and v_completion_changed and new.schedule_date < old.schedule_date then
      v_pulled_back := new.schedule_date = (v_at at time zone v_tz)::date;
    end if;
    if not v_pulled_back then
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

-- ---------------------------------------------------------------------------
-- Day notes: personal notes and important things, filed by date.
-- ---------------------------------------------------------------------------
create table public.day_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  note_date date not null,
  body text not null check (length(btrim(body)) between 1 and 20000),
  important boolean not null default false,
  project_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id)
);
create index day_notes_day_idx on public.day_notes (user_id, note_date desc);

create function app.day_note_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.user_id := old.user_id;
  new.workspace_id := old.workspace_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;
create trigger day_notes_before_update before update on public.day_notes
  for each row execute function app.day_note_before_update();

alter table public.day_notes enable row level security;

create policy day_notes_read on public.day_notes for select to authenticated
  using (user_id = (select auth.uid()) and app.is_member(workspace_id));
create policy day_notes_insert on public.day_notes for insert to authenticated
  with check (user_id = (select auth.uid()) and app.is_member(workspace_id)
              and (project_id is null or app.can_view_project(project_id)));
create policy day_notes_update on public.day_notes for update to authenticated
  using (user_id = (select auth.uid()) and app.is_member(workspace_id))
  with check (user_id = (select auth.uid()) and app.is_member(workspace_id)
              and (project_id is null or app.can_view_project(project_id)));

revoke all on public.day_notes from anon, authenticated;
grant select, insert, update on public.day_notes to authenticated;
grant all on public.day_notes to service_role;

-- Make the new table visible to the API immediately.
notify pgrst, 'reload schema';

-- DevDesk 0005: milestones, releases, deployments, reports and publications.

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  outcome text not null default '',
  target_date date,
  status text not null default 'planned' check (status in ('planned', 'active', 'done', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id) on delete cascade
);
create table public.milestone_tasks (
  milestone_id uuid not null references public.milestones (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  primary key (milestone_id, task_id)
);

create table public.releases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  project_id uuid not null,
  version text not null check (length(btrim(version)) between 1 and 60),
  title text not null check (length(btrim(title)) between 1 and 200),
  target_date date,
  status text not null default 'draft' check (status in ('draft', 'ready', 'released', 'cancelled')),
  notes text not null default '',
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, version),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id) on delete cascade
);
create table public.release_tasks (
  release_id uuid not null references public.releases (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  primary key (release_id, task_id)
);
create table public.release_checks (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references public.releases (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  required boolean not null default true,
  position int not null default 0,
  checked_at timestamptz,
  checked_by uuid references public.profiles (id)
);
create table public.deployments (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null,
  workspace_id uuid not null,
  environment text not null check (environment in ('dev', 'staging', 'production')),
  attempted_at timestamptz not null default now(),
  result text not null check (result in ('success', 'failed', 'rolled_back')),
  reference text not null default '',
  notes text not null default '',
  actor_id uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  foreign key (release_id, workspace_id) references public.releases (id, workspace_id) on delete cascade
);
create index deployments_release_idx on public.deployments (release_id, attempted_at desc);
create table public.document_release_links (
  document_id uuid not null references public.documents (id) on delete cascade,
  release_id uuid not null references public.releases (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (document_id, release_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  project_id uuid,
  report_type text not null check (report_type in ('daily', 'weekly', 'monthly')),
  period_start date not null,
  period_end date not null,
  revision_no int not null,
  title text not null,
  snapshot jsonb not null,
  edited_body text not null,
  finalized_at timestamptz not null default now(),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  check (period_end >= period_start)
);
create unique index reports_revision_idx on public.reports
  (workspace_id, user_id, report_type, period_start, coalesce(project_id, '00000000-0000-0000-0000-000000000000'), revision_no);

create table public.report_publications (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null,
  workspace_id uuid not null,
  project_id uuid not null,
  published_by uuid not null references public.profiles (id),
  published_at timestamptz not null default now(),
  report_type text not null,
  period_start date not null,
  period_end date not null,
  title text not null,
  redacted_body text not null,
  selected_snapshot jsonb not null default '{}',
  revoked_at timestamptz,
  foreign key (report_id, workspace_id) references public.reports (id, workspace_id) on delete cascade,
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id) on delete cascade
);
create index report_publications_idx on public.report_publications (project_id, published_at desc);

create trigger milestones_touch before update on public.milestones for each row execute function app.touch_updated_at();
create trigger releases_touch before update on public.releases for each row execute function app.touch_updated_at();

create function app.release_default_checks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.release_checks (release_id, title, position) values
    (new.id, 'Migrations reviewed', 1),
    (new.id, 'Tests passed', 2),
    (new.id, 'Backup verified (if applicable)', 3),
    (new.id, 'Rollback plan confirmed', 4),
    (new.id, 'Smoke tests completed', 5);
  return null;
end $$;
create trigger releases_checks after insert on public.releases
  for each row execute function app.release_default_checks();

create function app.release_check_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.checked_at is null then
    new.checked_by := null;
  elsif old.checked_at is null then
    new.checked_at := now();
    new.checked_by := auth.uid();
  else
    new.checked_at := old.checked_at;
    new.checked_by := old.checked_by;
  end if;
  return new;
end $$;
create trigger release_checks_stamp before update on public.release_checks
  for each row execute function app.release_check_stamp();

create function app.deployment_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_release public.releases%rowtype;
begin
  select * into v_release from public.releases where id = new.release_id;
  insert into public.activity_logs (workspace_id, actor_id, visibility, entity_type, entity_id, project_id,
                                    event_type, title, after_data, occurred_at, source)
  values (new.workspace_id, coalesce(auth.uid(), new.actor_id), 'project', 'deployment', new.id, v_release.project_id,
          'deployment.recorded',
          left('Deployment of ' || v_release.version || ' to ' || new.environment || ': ' || replace(new.result, '_', ' '), 400),
          jsonb_build_object('environment', new.environment, 'result', new.result, 'version', v_release.version),
          new.attempted_at, 'system');
  return null;
end $$;
create trigger deployments_events after insert on public.deployments
  for each row execute function app.deployment_events();

create function app.can_view_release(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.releases r where r.id = p_id and app.can_view_project(r.project_id))
$$;
create function app.can_edit_release(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.releases r where r.id = p_id and app.can_edit_project(r.project_id))
$$;
create function app.can_view_milestone(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.milestones m where m.id = p_id and app.can_view_project(m.project_id))
$$;
create function app.can_edit_milestone(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.milestones m where m.id = p_id and app.can_edit_project(m.project_id))
$$;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
create function public.save_report(
  p_workspace uuid,
  p_type text,
  p_start date,
  p_end date,
  p_title text,
  p_snapshot jsonb,
  p_body text,
  p_project uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_no int;
  v_id uuid;
begin
  if not app.is_member(p_workspace) or (p_project is not null and not app.can_view_project(p_project)) then
    raise exception 'Not allowed.' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text || p_type || p_start::text));
  select coalesce(max(revision_no), 0) + 1 into v_no from public.reports
    where workspace_id = p_workspace and user_id = auth.uid() and report_type = p_type and period_start = p_start
      and project_id is not distinct from p_project;
  insert into public.reports (workspace_id, user_id, project_id, report_type, period_start, period_end, revision_no,
                              title, snapshot, edited_body)
  values (p_workspace, auth.uid(), p_project, p_type, p_start, p_end, v_no, p_title, p_snapshot, p_body)
  returning id into v_id;
  return v_id;
end $$;

create function public.publish_report(p_report uuid, p_project uuid, p_body text, p_snapshot jsonb default '{}')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_report public.reports%rowtype;
  v_id uuid;
begin
  select * into v_report from public.reports where id = p_report and user_id = auth.uid();
  if not found or not app.is_member(v_report.workspace_id) then
    raise exception 'Report not found.' using errcode = 'insufficient_privilege';
  end if;
  if not app.can_edit_project(p_project) then
    raise exception 'You need editor access to publish to this project.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_body), '') = '' then
    raise exception 'Nothing to publish.' using errcode = 'check_violation';
  end if;
  insert into public.report_publications (report_id, workspace_id, project_id, published_by, report_type,
    period_start, period_end, title, redacted_body, selected_snapshot)
  values (v_report.id, v_report.workspace_id, p_project, auth.uid(), v_report.report_type,
    v_report.period_start, v_report.period_end, v_report.title, p_body, coalesce(p_snapshot, '{}'))
  returning id into v_id;
  insert into public.admin_audit_logs (workspace_id, actor_id, action, project_id)
  values (v_report.workspace_id, auth.uid(), 'report.published', p_project);
  return v_id;
end $$;

create function public.revoke_publication(p_publication uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_pub public.report_publications%rowtype;
begin
  select * into v_pub from public.report_publications where id = p_publication for update;
  if not found or not app.is_member(v_pub.workspace_id) or v_pub.published_by <> auth.uid() then
    raise exception 'Only the publisher can withdraw this report.' using errcode = 'insufficient_privilege';
  end if;
  update public.report_publications set revoked_at = coalesce(revoked_at, now()) where id = p_publication;
  insert into public.admin_audit_logs (workspace_id, actor_id, action, project_id)
  values (v_pub.workspace_id, auth.uid(), 'report.revoked', v_pub.project_id);
end $$;

revoke all on function public.save_report(uuid, text, date, date, text, jsonb, text, uuid) from public, anon;
revoke all on function public.publish_report(uuid, uuid, text, jsonb) from public, anon;
revoke all on function public.revoke_publication(uuid) from public, anon;
grant execute on function public.save_report(uuid, text, date, date, text, jsonb, text, uuid) to authenticated;
grant execute on function public.publish_report(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.revoke_publication(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------
alter table public.milestones enable row level security;
alter table public.milestone_tasks enable row level security;
alter table public.releases enable row level security;
alter table public.release_tasks enable row level security;
alter table public.release_checks enable row level security;
alter table public.deployments enable row level security;
alter table public.document_release_links enable row level security;
alter table public.reports enable row level security;
alter table public.report_publications enable row level security;

create policy milestones_read on public.milestones for select to authenticated using (app.can_view_project(project_id));
create policy milestones_insert on public.milestones for insert to authenticated with check (app.can_edit_project(project_id));
create policy milestones_update on public.milestones for update to authenticated
  using (app.can_edit_project(project_id)) with check (app.can_edit_project(project_id));

create policy milestone_tasks_read on public.milestone_tasks for select to authenticated
  using (app.can_view_milestone(milestone_id) and app.can_view_task(task_id));
create policy milestone_tasks_insert on public.milestone_tasks for insert to authenticated
  with check (app.can_edit_milestone(milestone_id) and app.can_view_task(task_id));
create policy milestone_tasks_delete on public.milestone_tasks for delete to authenticated
  using (app.can_edit_milestone(milestone_id));

create policy releases_read on public.releases for select to authenticated using (app.can_view_project(project_id));
create policy releases_insert on public.releases for insert to authenticated
  with check (created_by = (select auth.uid()) and app.can_edit_project(project_id));
create policy releases_update on public.releases for update to authenticated
  using (app.can_edit_project(project_id)) with check (app.can_edit_project(project_id));

create policy release_tasks_read on public.release_tasks for select to authenticated
  using (app.can_view_release(release_id) and app.can_view_task(task_id));
create policy release_tasks_insert on public.release_tasks for insert to authenticated
  with check (app.can_edit_release(release_id) and app.can_view_task(task_id));
create policy release_tasks_delete on public.release_tasks for delete to authenticated
  using (app.can_edit_release(release_id));

create policy release_checks_read on public.release_checks for select to authenticated using (app.can_view_release(release_id));
create policy release_checks_insert on public.release_checks for insert to authenticated with check (app.can_edit_release(release_id));
create policy release_checks_update on public.release_checks for update to authenticated
  using (app.can_edit_release(release_id)) with check (app.can_edit_release(release_id));

-- Deployment attempts are append-only, so failures and rollbacks are retained.
create policy deployments_read on public.deployments for select to authenticated using (app.can_view_release(release_id));
create policy deployments_insert on public.deployments for insert to authenticated
  with check (actor_id = (select auth.uid()) and app.can_edit_release(release_id));

create policy release_links_read on public.document_release_links for select to authenticated
  using (app.can_view_document(document_id) and app.can_view_release(release_id));
create policy release_links_insert on public.document_release_links for insert to authenticated
  with check (app.can_view_document(document_id) and app.can_edit_release(release_id));
create policy release_links_delete on public.document_release_links for delete to authenticated
  using (app.can_view_document(document_id) and app.can_edit_release(release_id));

create policy reports_own on public.reports for select to authenticated
  using (user_id = (select auth.uid()) and app.is_member(workspace_id));
create policy reports_archive on public.reports for update to authenticated
  using (user_id = (select auth.uid()) and app.is_member(workspace_id))
  with check (user_id = (select auth.uid()));

create policy publications_read on public.report_publications for select to authenticated
  using (
    (published_by = (select auth.uid()) and app.is_member(workspace_id))
    or (revoked_at is null and app.can_view_project(project_id))
  );

revoke all on public.milestones, public.milestone_tasks, public.releases, public.release_tasks, public.release_checks,
  public.deployments, public.document_release_links, public.reports, public.report_publications from anon, authenticated;
grant select, insert, update on public.milestones, public.releases, public.release_checks to authenticated;
grant select, insert, delete on public.milestone_tasks, public.release_tasks, public.document_release_links to authenticated;
grant select, insert on public.deployments to authenticated;
grant select on public.reports, public.report_publications to authenticated;
grant update (archived_at) on public.reports to authenticated;
grant all on public.milestones, public.milestone_tasks, public.releases, public.release_tasks, public.release_checks,
  public.deployments, public.document_release_links, public.reports, public.report_publications to service_role;

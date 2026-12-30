-- DevDesk 0004: requirements with immutable revisions, documents, files and links.

create table public.requirements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  ref text not null default '',
  owner_user_id uuid not null default auth.uid() references public.profiles (id),
  visibility text not null default 'private' check (visibility in ('private', 'project')),
  project_id uuid,
  title text not null check (length(btrim(title)) between 1 and 300),
  requested_by text not null default '',
  contact text not null default '',
  source text not null default '',
  received_date date not null default current_date,
  priority text not null default 'medium' check (priority in ('urgent', 'high', 'medium', 'low')),
  stage text not null default 'new' check (stage in
    ('new', 'clarifying', 'ready', 'in_development', 'delivered', 'rejected', 'on_hold')),
  current_revision int not null default 0,
  delivered_at timestamptz,
  delivery_evidence text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, ref),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id),
  check (visibility = 'private' or project_id is not null)
);

create table public.requirement_versions (
  requirement_id uuid not null,
  workspace_id uuid not null,
  version_no int not null,
  description text not null default '',
  acceptance_criteria text not null default '',
  estimate_min int check (estimate_min between 0 and 1000000),
  target_date date,
  change_reason text not null default '',
  approval_context text not null default '',
  impact text not null default '',
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  primary key (requirement_id, version_no),
  foreign key (requirement_id, workspace_id) references public.requirements (id, workspace_id) on delete cascade
);

create table public.requirement_tasks (
  requirement_id uuid not null,
  task_id uuid not null,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (requirement_id, task_id),
  foreign key (requirement_id, workspace_id) references public.requirements (id, workspace_id) on delete cascade,
  foreign key (task_id, workspace_id) references public.tasks (id, workspace_id) on delete cascade
);

create table public.files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  object_key text not null unique,
  owner_user_id uuid not null references public.profiles (id),
  uploaded_by uuid not null references public.profiles (id),
  original_name text not null,
  mime_type text not null,
  bytes bigint not null check (bytes >= 0),
  checksum text,
  status text not null default 'pending' check (status in ('pending', 'ready', 'failed', 'quarantined')),
  expires_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, workspace_id)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  owner_user_id uuid not null default auth.uid() references public.profiles (id),
  visibility text not null default 'private' check (visibility in ('private', 'project')),
  project_id uuid,
  title text not null check (length(btrim(title)) between 1 and 300),
  category text not null default 'other' check (category in
    ('requirements', 'api', 'database', 'ui_ux', 'meeting_notes', 'testing', 'deployment', 'decisions', 'other')),
  tags text[] not null default '{}',
  kind text not null default 'note' check (kind in ('note', 'file')),
  current_version_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (project_id, workspace_id) references public.projects (id, workspace_id),
  check (visibility = 'private' or project_id is not null)
);
create index documents_title_idx on public.documents (workspace_id, lower(title));
create index documents_owner_idx on public.documents (owner_user_id, visibility);

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null,
  workspace_id uuid not null,
  version_no int not null,
  body_markdown text,
  file_id uuid,
  author_id uuid not null default auth.uid() references public.profiles (id),
  change_note text not null default '',
  created_at timestamptz not null default now(),
  unique (document_id, version_no),
  foreign key (document_id, workspace_id) references public.documents (id, workspace_id) on delete cascade,
  foreign key (file_id, workspace_id) references public.files (id, workspace_id),
  check ((body_markdown is null) <> (file_id is null))
);
alter table public.documents
  add foreign key (current_version_id) references public.document_versions (id) deferrable initially deferred;

create table public.document_task_links (
  document_id uuid not null references public.documents (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (document_id, task_id)
);
create table public.document_requirement_links (
  document_id uuid not null references public.documents (id) on delete cascade,
  requirement_id uuid not null references public.requirements (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (document_id, requirement_id)
);
create table public.document_project_links (
  document_id uuid not null references public.documents (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (document_id, project_id)
);

-- ---------------------------------------------------------------------------
-- Rules and events
-- ---------------------------------------------------------------------------
create function app.requirements_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.ref := app.next_ref(new.workspace_id, 'REQ');
  else
    new.ref := old.ref;
    new.workspace_id := old.workspace_id;
    new.owner_user_id := old.owner_user_id;
    if auth.uid() is not null and auth.uid() <> old.owner_user_id
       and (new.visibility is distinct from old.visibility or new.project_id is distinct from old.project_id) then
      raise exception 'Only the owner can change how this request is shared.' using errcode = 'insufficient_privilege';
    end if;
  end if;
  if new.stage = 'delivered' then
    if coalesce(btrim(new.delivery_evidence), '') = '' then
      raise exception 'Record delivery evidence before marking a request delivered.' using errcode = 'check_violation';
    end if;
    if tg_op = 'INSERT' or old.stage <> 'delivered' then
      new.delivered_at := now();
    end if;
  else
    new.delivered_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger requirements_before before insert or update on public.requirements
  for each row execute function app.requirements_before_write();

create function app.requirements_after_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_event text;
  v_title text;
begin
  if tg_op = 'INSERT' then
    v_event := 'requirement.created';
    v_title := 'Recorded ' || new.ref || ': ' || new.title;
  elsif new.stage is distinct from old.stage then
    v_event := 'requirement.stage_changed';
    v_title := 'Moved ' || new.ref || ' to ' || replace(new.stage, '_', ' ');
  elsif new.current_revision is distinct from old.current_revision and new.current_revision > 1 then
    v_event := 'requirement.revised';
    v_title := 'Revised ' || new.ref || ' (revision ' || new.current_revision || ')';
  else
    return null;
  end if;
  insert into public.activity_logs (workspace_id, actor_id, visibility, entity_type, entity_id, project_id,
                                    event_type, title, source)
  values (new.workspace_id, coalesce(auth.uid(), new.owner_user_id), new.visibility, 'requirement', new.id,
          new.project_id, v_event, left(v_title, 400), 'system');
  return null;
end $$;
create trigger requirements_after after insert or update on public.requirements
  for each row execute function app.requirements_after_write();

create function app.documents_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.workspace_id := old.workspace_id;
    new.owner_user_id := old.owner_user_id;
    new.kind := old.kind;
    if auth.uid() is not null and auth.uid() <> old.owner_user_id
       and (new.visibility is distinct from old.visibility or new.project_id is distinct from old.project_id) then
      raise exception 'Only the owner can change how this document is shared.' using errcode = 'insufficient_privilege';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger documents_before before insert or update on public.documents
  for each row execute function app.documents_before_write();

create function app.document_version_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_doc public.documents%rowtype;
begin
  select * into v_doc from public.documents where id = new.document_id;
  insert into public.activity_logs (workspace_id, actor_id, visibility, entity_type, entity_id, project_id,
                                    event_type, title, source)
  values (v_doc.workspace_id, coalesce(auth.uid(), v_doc.owner_user_id), v_doc.visibility, 'document', v_doc.id,
          v_doc.project_id,
          case when new.version_no = 1 then 'document.created' else 'document.updated' end,
          left(case
                 when new.file_id is not null and new.version_no = 1 then 'Uploaded '
                 when new.file_id is not null then 'Added a new version of '
                 when new.version_no = 1 then 'Created note '
                 else 'Updated '
               end || v_doc.title, 400),
          'system');
  return null;
end $$;
create trigger document_versions_events after insert on public.document_versions
  for each row execute function app.document_version_events();

-- ---------------------------------------------------------------------------
-- Operations (security invoker: row level security applies to the caller)
-- ---------------------------------------------------------------------------
create function public.add_requirement_version(
  p_requirement uuid,
  p_description text default '',
  p_acceptance text default '',
  p_estimate_min int default null,
  p_target_date date default null,
  p_change_reason text default '',
  p_approval_context text default '',
  p_impact text default ''
) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  v_workspace uuid;
  v_no int;
begin
  select workspace_id, current_revision + 1 into v_workspace, v_no
    from public.requirements where id = p_requirement for update;
  if v_workspace is null then
    raise exception 'Request not found.' using errcode = 'insufficient_privilege';
  end if;
  if v_no > 1 and coalesce(btrim(p_change_reason), '') = '' then
    raise exception 'Explain what changed.' using errcode = 'check_violation';
  end if;
  insert into public.requirement_versions (requirement_id, workspace_id, version_no, description, acceptance_criteria,
    estimate_min, target_date, change_reason, approval_context, impact)
  values (p_requirement, v_workspace, v_no, coalesce(p_description, ''), coalesce(p_acceptance, ''), p_estimate_min,
    p_target_date, coalesce(p_change_reason, ''), coalesce(p_approval_context, ''), coalesce(p_impact, ''));
  update public.requirements set current_revision = v_no where id = p_requirement;
  return v_no;
end $$;

create function public.create_requirement(
  p_workspace uuid,
  p_title text,
  p_requested_by text default '',
  p_source text default '',
  p_priority text default 'medium',
  p_project uuid default null,
  p_visibility text default 'private',
  p_description text default '',
  p_acceptance text default '',
  p_estimate_min int default null,
  p_target_date date default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into public.requirements (id, workspace_id, title, requested_by, source, priority, project_id, visibility)
  values (v_id, p_workspace, btrim(p_title), coalesce(p_requested_by, ''), coalesce(p_source, ''), p_priority,
          p_project, p_visibility);
  perform public.add_requirement_version(v_id, p_description, p_acceptance, p_estimate_min, p_target_date);
  return v_id;
end $$;

create function public.save_document_version(
  p_document uuid,
  p_body text default null,
  p_file uuid default null,
  p_note text default ''
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_workspace uuid;
  v_id uuid := gen_random_uuid();
  v_no int;
begin
  select workspace_id into v_workspace from public.documents where id = p_document for update;
  if v_workspace is null then
    raise exception 'Document not found.' using errcode = 'insufficient_privilege';
  end if;
  select coalesce(max(version_no), 0) + 1 into v_no from public.document_versions where document_id = p_document;
  insert into public.document_versions (id, document_id, workspace_id, version_no, body_markdown, file_id, change_note)
  values (v_id, p_document, v_workspace, v_no, p_body, p_file, coalesce(p_note, ''));
  update public.documents set current_version_id = v_id where id = p_document;
  return v_id;
end $$;

create function public.create_document(
  p_workspace uuid,
  p_title text,
  p_category text default 'other',
  p_project uuid default null,
  p_visibility text default 'private',
  p_tags text[] default '{}',
  p_body text default null,
  p_file uuid default null
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into public.documents (id, workspace_id, title, category, project_id, visibility, tags, kind)
  values (v_id, p_workspace, btrim(p_title), p_category, p_project, p_visibility, coalesce(p_tags, '{}'),
          case when p_file is null then 'note' else 'file' end);
  perform public.save_document_version(v_id, case when p_file is null then coalesce(p_body, '') end, p_file, '');
  return v_id;
end $$;

-- Title, category, tags and current note text.
create function public.search_documents(p_workspace uuid, p_query text) returns setof public.documents
language sql stable security invoker set search_path = '' as $$
  select d.* from public.documents d
  left join public.document_versions v on v.id = d.current_version_id
  where d.workspace_id = p_workspace and d.archived_at is null and (
    strpos(lower(d.title), lower(p_query)) > 0
    or strpos(lower(d.category), lower(p_query)) > 0
    or exists (select 1 from unnest(d.tags) t where strpos(lower(t), lower(p_query)) > 0)
    or strpos(lower(coalesce(v.body_markdown, '')), lower(p_query)) > 0
  )
  order by d.updated_at desc
  limit 100
$$;

revoke all on function public.add_requirement_version(uuid, text, text, int, date, text, text, text) from public, anon;
revoke all on function public.create_requirement(uuid, text, text, text, text, uuid, text, text, text, int, date) from public, anon;
revoke all on function public.save_document_version(uuid, text, uuid, text) from public, anon;
revoke all on function public.create_document(uuid, text, text, uuid, text, text[], text, uuid) from public, anon;
revoke all on function public.search_documents(uuid, text) from public, anon;
grant execute on function public.add_requirement_version(uuid, text, text, int, date, text, text, text) to authenticated;
grant execute on function public.create_requirement(uuid, text, text, text, text, uuid, text, text, text, int, date) to authenticated;
grant execute on function public.save_document_version(uuid, text, uuid, text) to authenticated;
grant execute on function public.create_document(uuid, text, text, uuid, text, text[], text, uuid) to authenticated;
grant execute on function public.search_documents(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------
alter table public.requirements enable row level security;
alter table public.requirement_versions enable row level security;
alter table public.requirement_tasks enable row level security;
alter table public.files enable row level security;
alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.document_task_links enable row level security;
alter table public.document_requirement_links enable row level security;
alter table public.document_project_links enable row level security;

create function app.can_view_requirement(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.requirements r where r.id = p_id
                 and app.can_view(r.workspace_id, r.owner_user_id, r.visibility, r.project_id))
$$;
create function app.can_edit_requirement(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.requirements r where r.id = p_id
                 and app.can_edit(r.workspace_id, r.owner_user_id, r.visibility, r.project_id))
$$;
create function app.can_view_document(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.documents d where d.id = p_id
                 and app.can_view(d.workspace_id, d.owner_user_id, d.visibility, d.project_id))
$$;
create function app.can_edit_document(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.documents d where d.id = p_id
                 and app.can_edit(d.workspace_id, d.owner_user_id, d.visibility, d.project_id))
$$;

create policy requirements_read on public.requirements for select to authenticated
  using (app.can_view(workspace_id, owner_user_id, visibility, project_id));
create policy requirements_insert on public.requirements for insert to authenticated
  with check (owner_user_id = (select auth.uid())
              and app.can_edit(workspace_id, owner_user_id, visibility, project_id)
              and (project_id is null or app.can_view_project(project_id)));
create policy requirements_update on public.requirements for update to authenticated
  using (app.can_edit(workspace_id, owner_user_id, visibility, project_id))
  with check (app.can_edit(workspace_id, owner_user_id, visibility, project_id)
              and (project_id is null or app.can_view_project(project_id)));

create policy requirement_versions_read on public.requirement_versions for select to authenticated
  using (app.can_view_requirement(requirement_id));
create policy requirement_versions_insert on public.requirement_versions for insert to authenticated
  with check (created_by = (select auth.uid()) and app.can_edit_requirement(requirement_id));

create policy requirement_tasks_read on public.requirement_tasks for select to authenticated
  using (app.can_view_requirement(requirement_id) and app.can_view_task(task_id));
create policy requirement_tasks_insert on public.requirement_tasks for insert to authenticated
  with check (app.can_edit_requirement(requirement_id) and app.can_view_task(task_id));
create policy requirement_tasks_delete on public.requirement_tasks for delete to authenticated
  using (app.can_edit_requirement(requirement_id));

create policy documents_read on public.documents for select to authenticated
  using (app.can_view(workspace_id, owner_user_id, visibility, project_id));
create policy documents_insert on public.documents for insert to authenticated
  with check (owner_user_id = (select auth.uid())
              and app.can_edit(workspace_id, owner_user_id, visibility, project_id)
              and (project_id is null or app.can_view_project(project_id)));
create policy documents_update on public.documents for update to authenticated
  using (app.can_edit(workspace_id, owner_user_id, visibility, project_id))
  with check (app.can_edit(workspace_id, owner_user_id, visibility, project_id)
              and (project_id is null or app.can_view_project(project_id)));

create policy document_versions_read on public.document_versions for select to authenticated
  using (app.can_view_document(document_id));
create policy document_versions_insert on public.document_versions for insert to authenticated
  with check (
    author_id = (select auth.uid()) and app.can_edit_document(document_id)
    and (file_id is null or exists (select 1 from public.files f
                                    where f.id = file_id and f.owner_user_id = (select auth.uid()) and f.status = 'ready'))
  );

-- A file is readable by its owner, or through a document the caller can read.
create policy files_read on public.files for select to authenticated
  using (
    app.is_member(workspace_id) and (
      owner_user_id = (select auth.uid())
      or exists (select 1 from public.document_versions v where v.file_id = files.id)
    )
  );
-- Only the server (secret key) may create or finalise file records.

create policy task_links_read on public.document_task_links for select to authenticated
  using (app.can_view_document(document_id) and app.can_view_task(task_id));
create policy task_links_insert on public.document_task_links for insert to authenticated
  with check (app.can_view_document(document_id) and app.can_edit_task(task_id));
create policy task_links_delete on public.document_task_links for delete to authenticated
  using (app.can_view_document(document_id) and app.can_edit_task(task_id));

create policy requirement_links_read on public.document_requirement_links for select to authenticated
  using (app.can_view_document(document_id) and app.can_view_requirement(requirement_id));
create policy requirement_links_insert on public.document_requirement_links for insert to authenticated
  with check (app.can_view_document(document_id) and app.can_edit_requirement(requirement_id));
create policy requirement_links_delete on public.document_requirement_links for delete to authenticated
  using (app.can_view_document(document_id) and app.can_edit_requirement(requirement_id));

create policy project_links_read on public.document_project_links for select to authenticated
  using (app.can_view_document(document_id) and app.can_view_project(project_id));
create policy project_links_insert on public.document_project_links for insert to authenticated
  with check (app.can_view_document(document_id) and app.can_edit_project(project_id));
create policy project_links_delete on public.document_project_links for delete to authenticated
  using (app.can_view_document(document_id) and app.can_edit_project(project_id));

revoke all on public.requirements, public.requirement_versions, public.requirement_tasks, public.files, public.documents,
  public.document_versions, public.document_task_links, public.document_requirement_links, public.document_project_links
  from anon, authenticated;
grant select, insert, update on public.requirements, public.documents to authenticated;
grant select, insert on public.requirement_versions, public.document_versions to authenticated;
grant select, insert, delete on public.requirement_tasks, public.document_task_links,
  public.document_requirement_links, public.document_project_links to authenticated;
grant select on public.files to authenticated;
grant all on public.requirements, public.requirement_versions, public.requirement_tasks, public.files, public.documents,
  public.document_versions, public.document_task_links, public.document_requirement_links, public.document_project_links
  to service_role;

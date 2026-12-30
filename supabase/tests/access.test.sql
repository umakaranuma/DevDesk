-- Access, scheduling and history rules. Any failed assertion aborts with a message.
\set ON_ERROR_STOP on

create schema t;
grant usage on schema t to anon, authenticated, service_role;

create function t.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is not true then
    raise exception 'FAILED: %', p_label;
  end if;
  raise notice 'ok - %', p_label;
end $$;

-- The statement must raise.
create function t.denied(p_sql text, p_label text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'ok - % (%)', p_label, sqlerrm;
    return;
  end;
  raise exception 'FAILED (was allowed): %', p_label;
end $$;

create function t.affected(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

-- People -----------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@test.local', now()),
  ('00000000-0000-0000-0000-00000000000b', 'dev@test.local', null),
  ('00000000-0000-0000-0000-00000000000c', 'manager@test.local', null),
  ('00000000-0000-0000-0000-00000000000d', 'admin@test.local', null),
  ('00000000-0000-0000-0000-00000000000e', 'outsider@test.local', now());

select t.ok((select count(*) = 5 from public.profiles), 'every auth user gets a profile');
select app.bootstrap_owner('owner@test.local', 'Owner', 'owner', 'Test workspace');
select t.denied($$select app.bootstrap_owner('dev@test.local','x','xxx')$$, 'bootstrap runs only once');

-- A second, unrelated workspace for cross-tenant checks.
insert into public.workspaces (id, name, owner_id)
  values ('99999999-0000-0000-0000-000000000000', 'Other co', '00000000-0000-0000-0000-00000000000e');
insert into public.workspace_members (workspace_id, user_id, role, status, activated_at)
  values ('99999999-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000e', 'owner', 'active', now());

select id as ws from public.workspaces where name = 'Test workspace' \gset
select set_config('t.ws', :'ws', false);

-- Invitations (server side) ----------------------------------------------
select public.svc_create_invitation('00000000-0000-0000-0000-00000000000a', :'ws',
  '00000000-0000-0000-0000-00000000000b', 'dev@test.local', 'dev', 'Dev', 'developer', 'hash-dev', now() + interval '1 day');
select public.svc_create_invitation('00000000-0000-0000-0000-00000000000a', :'ws',
  '00000000-0000-0000-0000-00000000000d', 'admin@test.local', 'adminx', 'Admin', 'admin', 'hash-admin', now() + interval '1 day');
select public.svc_create_invitation('00000000-0000-0000-0000-00000000000a', :'ws',
  '00000000-0000-0000-0000-00000000000c', 'manager@test.local', 'manager', 'Manager', 'manager', 'hash-old', now() - interval '1 minute');
select t.denied($$select public.svc_accept_invitation('hash-old')$$, 'expired invitation cannot activate');
select t.denied(format($$select public.svc_create_invitation('00000000-0000-0000-0000-00000000000a', %L,
  '00000000-0000-0000-0000-00000000000e', 'outsider@test.local', 'intruder', 'X', 'developer', 'h', now() + interval '1 day')$$, :'ws'),
  'an already used account cannot be captured by an invitation');
select public.svc_create_invitation('00000000-0000-0000-0000-00000000000a', :'ws',
  '00000000-0000-0000-0000-00000000000c', 'manager@test.local', 'manager', 'Manager', 'manager', 'hash-mgr', now() + interval '1 day');
select t.ok((select state = 'revoked' from public.svc_invitation_by_token('hash-old')), 'resend revokes the older invitation');

-- Pending members see nothing.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t.ok((select count(*) = 0 from public.workspaces), 'pending member cannot read the workspace');
select t.denied($$select public.svc_accept_invitation('hash-dev')$$, 'clients cannot call server-only functions');
select t.denied($$select token_hash from public.invitations$$, 'token hashes are not readable');
select public.set_username('Dev.Renamed');
select t.ok((select username_normalized = 'dev.renamed' from public.profiles where id = auth.uid()), 'a user can change their own username');
select t.denied($$select public.set_username('owner')$$, 'a taken username is refused');
select t.denied($$select public.set_username('a b')$$, 'an invalid username is refused');
reset role;

select public.svc_accept_invitation('hash-dev');
select public.svc_accept_invitation('hash-mgr');
select public.svc_accept_invitation('hash-admin');
select t.denied($$select public.svc_accept_invitation('hash-dev')$$, 'an invitation is single use');

-- Projects and private work ----------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.create_project(:'ws', 'Main Product', 'MAIN') as project \gset
select set_config('t.project', :'project', false);

insert into public.tasks (id, workspace_id, title) values ('10000000-0000-0000-0000-000000000001', :'ws', 'Private idea');
insert into public.tasks (id, workspace_id, title, visibility, project_id, type, status, schedule_date, due_date)
  values ('10000000-0000-0000-0000-000000000002', :'ws', 'Shared bug', 'project', :'project', 'bug', 'planned', '2026-12-30', '2027-01-04');

select t.ok((select ref = 'DEV-001' from public.tasks where id = '10000000-0000-0000-0000-000000000001'), 'tasks get DEV references');
select t.ok((select ref = 'BUG-001' from public.tasks where id = '10000000-0000-0000-0000-000000000002'), 'bugs get BUG references');
select t.ok((select status = 'inbox' from public.tasks where id = '10000000-0000-0000-0000-000000000001'), 'unscheduled capture goes to the inbox');
select t.ok((select count(*) = 1 from public.daily_plan_tasks where task_id = '10000000-0000-0000-0000-000000000002' and removed_at is null),
  'scheduling creates one plan entry');

-- Reschedule keeps history, the deadline, and no duplicates.
update public.tasks set schedule_date = '2026-12-31' where id = '10000000-0000-0000-0000-000000000002';
update public.tasks set schedule_date = '2026-12-31' where id = '10000000-0000-0000-0000-000000000002';
select t.ok((select count(*) = 2 from public.daily_plan_tasks where task_id = '10000000-0000-0000-0000-000000000002'), 'old plan entry is retained');
select t.ok((select count(*) = 1 from public.daily_plan_tasks where task_id = '10000000-0000-0000-0000-000000000002' and removed_at is null), 'only one active plan entry');
select t.ok((select due_date = '2027-01-04' from public.tasks where id = '10000000-0000-0000-0000-000000000002'), 'rescheduling keeps the due date');
select t.ok((select count(*) = 1 from public.activity_logs where task_id = '10000000-0000-0000-0000-000000000002' and event_type = 'task.rescheduled'), 'one reschedule event, retry adds none');

-- Status rules
select t.denied($$update public.tasks set status = 'blocked' where id = '10000000-0000-0000-0000-000000000002'$$, 'blocked needs a reason');
update public.tasks set status = 'in_progress' where id = '10000000-0000-0000-0000-000000000002';
update public.tasks set status = 'blocked', blocked_reason = 'Waiting for access' where id = '10000000-0000-0000-0000-000000000002';
select t.ok((select prior_status = 'in_progress' from public.tasks where id = '10000000-0000-0000-0000-000000000002'), 'prior status kept while blocked');
update public.tasks set status = 'completed' where id = '10000000-0000-0000-0000-000000000002';
update public.tasks set status = 'completed' where id = '10000000-0000-0000-0000-000000000002';
select t.ok((select completed_at is not null from public.tasks where id = '10000000-0000-0000-0000-000000000002'), 'completion time recorded');
select t.ok((select count(*) = 1 from public.activity_logs where task_id = '10000000-0000-0000-0000-000000000002' and event_type = 'task.completed'), 'completion is counted once');
update public.tasks set status = 'planned' where id = '10000000-0000-0000-0000-000000000002';
select t.ok((select completed_at is null from public.tasks where id = '10000000-0000-0000-0000-000000000002'), 'reopening clears completion time');
select t.ok((select count(*) = 1 from public.activity_logs where task_id = '10000000-0000-0000-0000-000000000002' and event_type = 'task.reopened'), 'reopen event recorded');
select t.ok(t.affected($$update public.tasks set title = 'stale' where id = '10000000-0000-0000-0000-000000000002' and revision = 1$$) = 0,
  'a stale revision updates nothing');

-- Focus limit
insert into public.tasks (id, workspace_id, title, schedule_date) values
  ('10000000-0000-0000-0000-000000000003', :'ws', 'A', '2026-12-31'),
  ('10000000-0000-0000-0000-000000000004', :'ws', 'B', '2026-12-31'),
  ('10000000-0000-0000-0000-000000000005', :'ws', 'C', '2026-12-31');
select public.set_task_focus('10000000-0000-0000-0000-000000000002', '2026-12-31', true);
select public.set_task_focus('10000000-0000-0000-0000-000000000003', '2026-12-31', true);
select public.set_task_focus('10000000-0000-0000-0000-000000000004', '2026-12-31', true);
select t.denied($$select public.set_task_focus('10000000-0000-0000-0000-000000000005', '2026-12-31', true)$$, 'at most three focus tasks');

insert into public.task_notes (workspace_id, task_id, body) values (:'ws', '10000000-0000-0000-0000-000000000001', 'secret note');
insert into public.activity_logs (workspace_id, event_type, title, idempotency_key)
  values (:'ws', 'manual.meeting', 'Private meeting', 'k1');
select t.denied(format($$insert into public.activity_logs (workspace_id, event_type, title, idempotency_key)
  values (%L, 'manual.meeting', 'Private meeting', 'k1')$$, :'ws'), 'a retried journal entry is not counted twice');
select t.denied(format($$insert into public.activity_logs (workspace_id, event_type, title, source)
  values (%L, 'task.completed', 'forged', 'system')$$, :'ws'), 'system events cannot be forged');

select public.create_document(:'ws', 'Owner private note', 'other', null, 'private', '{}', 'top secret body') as doc \gset
select public.create_requirement(:'ws', 'Payment support', p_project => :'project', p_visibility => 'project',
  p_description => 'v1', p_estimate_min => 1440) as req \gset
select public.add_requirement_version(:'req', 'v2 with refunds', '', 1920, null, 'Refunds added');
select t.ok((select count(*) = 2 from public.requirement_versions where requirement_id = :'req'), 'both requirement revisions retained');
select t.denied(format($$update public.requirement_versions set description = 'x' where requirement_id = %L$$, :'req'), 'revisions are immutable');
select t.denied(format($$update public.requirements set stage = 'delivered' where id = %L$$, :'req'), 'delivery needs evidence');

-- Developer without a grant ----------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t.ok((select count(*) = 0 from public.tasks), 'no grant: no tasks visible');
select t.ok((select count(*) = 0 from public.projects), 'no grant: project hidden');
select t.ok((select count(*) = 0 from public.documents), 'private documents hidden');
select t.ok((select count(*) = 0 from public.search_documents(:'ws', 'secret')), 'search does not leak private text');
select t.ok((select count(*) = 0 from public.activity_logs), 'no access to another journal');
select t.denied(format($$insert into public.tasks (workspace_id, title, visibility, project_id) values (%L, 'x', 'project', %L)$$, :'ws', :'project'),
  'cannot add to a project without a grant');
select t.denied(format($$select public.admin_set_project_grant(%L, '00000000-0000-0000-0000-00000000000b', 'editor')$$, :'project'),
  'developers cannot grant access');

-- Viewer grant: read only -------------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.admin_set_project_grant(:'project', '00000000-0000-0000-0000-00000000000c', 'viewer');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select t.ok((select count(*) = 1 from public.tasks), 'viewer sees only the shared task');
select t.ok((select count(*) = 0 from public.task_notes), 'viewer does not see notes on private tasks');
select t.ok(t.affected($$update public.tasks set title = 'hijack' where id = '10000000-0000-0000-0000-000000000002'$$) = 0, 'viewer cannot edit');
select t.ok((select count(*) = 0 from public.activity_logs where title = 'Private meeting'), 'viewer does not see the private journal');
select t.ok((select count(*) > 0 from public.activity_logs where task_id = '10000000-0000-0000-0000-000000000002'), 'viewer sees shared task history');
select t.denied($$insert into public.task_subtasks (workspace_id, task_id, title)
  values (current_setting('t.ws')::uuid, '10000000-0000-0000-0000-000000000002', 'x')$$, 'viewer cannot add subtasks');

-- Reports and publications -------------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.save_report(:'ws', 'daily', '2026-12-30', '2026-12-30', 'Daily', '{}', 'draft one') as report1 \gset
select public.save_report(:'ws', 'daily', '2026-12-30', '2026-12-30', 'Daily', '{}', 'draft two') as report2 \gset
select t.ok((select array_agg(revision_no order by revision_no) = '{1,2}' from public.reports), 'each save is a new revision');
select t.denied($$update public.reports set edited_body = 'rewritten'$$, 'saved revisions are immutable');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select t.ok((select count(*) = 0 from public.reports), 'drafts stay private');
select t.denied(format($$select public.publish_report(%L, %L, 'x')$$, :'report1', :'project'), 'cannot publish someone else''s report');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.publish_report(:'report2', :'project', 'Reviewed summary') as publication \gset
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select t.ok((select count(*) = 1 from public.report_publications), 'manager reads the published report');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select public.revoke_publication(:'publication');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select t.ok((select count(*) = 0 from public.report_publications), 'withdrawn report disappears');

-- Administrators and safeguards -------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
select t.ok((select count(*) = 0 from public.tasks), 'admin reads no project content without a grant');
select t.ok((select count(*) = 1 from public.projects), 'admin can see the project to manage grants');
select t.denied(format($$select public.admin_set_member(%L, '00000000-0000-0000-0000-00000000000a', 'developer')$$, :'ws'), 'admin cannot demote the owner');
select t.denied(format($$select public.admin_set_member(%L, '00000000-0000-0000-0000-00000000000b', 'admin')$$, :'ws'), 'admin cannot appoint admins');
select t.denied(format($$select public.admin_set_member(%L, '00000000-0000-0000-0000-00000000000d', 'owner')$$, :'ws'), 'no self promotion');
select t.denied(format($$select public.admin_set_member(%L, '00000000-0000-0000-0000-00000000000c', null, 'suspended')$$, :'ws'), 'suspension needs a reason');
select public.admin_set_member(:'ws', '00000000-0000-0000-0000-00000000000c', null, 'suspended', 'Left the team');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select t.ok((select count(*) = 0 from public.tasks), 'suspended member loses access immediately');
select t.ok((select status = 'suspended' from public.workspace_members where user_id = '00000000-0000-0000-0000-00000000000c'),
  'suspended member can still read own status');

-- Other workspace ------------------------------------------------------------
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select t.ok((select count(*) = 0 from public.tasks), 'other workspace sees no tasks');
select t.ok((select count(*) = 1 from public.workspaces), 'other workspace sees only itself');
select t.ok((select count(*) = 0 from public.profiles where email = 'owner@test.local'), 'no cross-workspace profile access');
select t.denied(format($$insert into public.tasks (workspace_id, title) values (%L, 'x')$$, :'ws'), 'cannot write into another workspace');
reset role;

-- Work recorded after the day it was done --------------------------------------
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select ((now() at time zone 'Asia/Colombo')::date) as today \gset
select ((now() at time zone 'Asia/Colombo')::date - 3) as past \gset
select (((now() at time zone 'Asia/Colombo')::date - 3 + time '17:00') at time zone 'Asia/Colombo') as past_at \gset
select set_config('t.today', :'today', false), set_config('t.past', :'past', false), set_config('t.past_at', :'past_at', false);

-- Added as already done
insert into public.tasks (id, workspace_id, title, status, schedule_date, completed_at)
  values ('20000000-0000-0000-0000-000000000001', :'ws', 'Done three days ago', 'completed', :'past', :'past_at');
select t.ok((select completed_at = current_setting('t.past_at')::timestamptz from public.tasks
  where id = '20000000-0000-0000-0000-000000000001'), 'a past completion date is kept');
select t.ok((select count(*) = 2 from public.activity_logs where task_id = '20000000-0000-0000-0000-000000000001'
  and event_type in ('task.created', 'task.completed')
  and (occurred_at at time zone 'Asia/Colombo')::date = current_setting('t.past')::date
  and (after_data ->> 'backdated')::boolean), 'past work is filed in the journal on the day it was done');

-- Scheduled for today, then marked as done on an earlier day
insert into public.tasks (id, workspace_id, title, schedule_date)
  values ('20000000-0000-0000-0000-000000000002', :'ws', 'Planned today, done earlier', :'today');
update public.tasks set status = 'completed', completed_at = :'past_at' where id = '20000000-0000-0000-0000-000000000002';
select t.ok((select schedule_date = current_setting('t.past')::date from public.tasks
  where id = '20000000-0000-0000-0000-000000000002'), 'the task leaves today when it was done earlier');
select t.ok((select count(*) = 1 from public.daily_plan_tasks dpt join public.daily_plans dp on dp.id = dpt.daily_plan_id
  where dpt.task_id = '20000000-0000-0000-0000-000000000002' and dpt.removed_at is null
  and dp.plan_date = current_setting('t.past')::date), 'its plan entry moves to that day');
select t.ok((select count(*) = 0 from public.activity_logs where task_id = '20000000-0000-0000-0000-000000000002'
  and event_type = 'task.rescheduled'), 'that move is not reported as a reschedule');
select t.ok((select count(*) = 0 from public.activity_logs where task_id = '20000000-0000-0000-0000-000000000002'
  and (occurred_at at time zone 'Asia/Colombo')::date = current_setting('t.today')::date), 'nothing is left in today''s journal');

-- Completed normally today, then corrected
insert into public.tasks (id, workspace_id, title, schedule_date)
  values ('20000000-0000-0000-0000-000000000003', :'ws', 'Ticked off too late', :'today');
update public.tasks set status = 'completed' where id = '20000000-0000-0000-0000-000000000003';
select t.ok((select completed_at > now() - interval '1 minute' from public.tasks
  where id = '20000000-0000-0000-0000-000000000003'), 'completing without a date means now');
update public.tasks set completed_at = :'past_at' where id = '20000000-0000-0000-0000-000000000003';
select t.ok((select count(*) = 1 from public.activity_logs where task_id = '20000000-0000-0000-0000-000000000003'
  and event_type = 'task.completed' and occurred_at = current_setting('t.past_at')::timestamptz), 'correcting the date moves the single completion entry');
select t.ok((select schedule_date = current_setting('t.past')::date from public.tasks
  where id = '20000000-0000-0000-0000-000000000003'), 'correcting the date also moves the day');
update public.tasks set title = 'Ticked off too late (renamed)' where id = '20000000-0000-0000-0000-000000000003';
select t.ok((select completed_at = current_setting('t.past_at')::timestamptz from public.tasks
  where id = '20000000-0000-0000-0000-000000000003'), 'other edits keep the completion date');
select t.denied($$update public.tasks set completed_at = now() + interval '2 days' where id = '20000000-0000-0000-0000-000000000003'$$,
  'work cannot be completed in the future');
update public.tasks set status = 'planned' where id = '20000000-0000-0000-0000-000000000003';
select t.ok((select completed_at is null from public.tasks where id = '20000000-0000-0000-0000-000000000003'), 'reopening clears the date');

-- Day notes are personal ------------------------------------------------------
insert into public.day_notes (id, workspace_id, note_date, body, important, project_id)
  values ('30000000-0000-0000-0000-000000000001', :'ws', :'today', 'Rotate the API key on Friday', true, :'project');
select t.ok((select count(*) = 1 from public.day_notes), 'a member can keep a note for a day');
select t.denied(format($$insert into public.day_notes (workspace_id, user_id, note_date, body)
  values (%L, '00000000-0000-0000-0000-00000000000b', current_date, 'x')$$, :'ws'), 'cannot write a note as someone else');
select t.denied($$delete from public.day_notes$$, 'notes are archived, not deleted');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select t.ok((select count(*) = 0 from public.day_notes), 'other members cannot read my notes');
select t.ok((select t.affected($$update public.day_notes set body = 'changed'$$) = 0), 'other members cannot edit my notes');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000e';
select t.ok((select count(*) = 0 from public.day_notes), 'another workspace sees no notes');
reset role;

-- Anonymous --------------------------------------------------------------
set role anon;
select t.denied($$select * from public.tasks$$, 'anonymous has no table access');
select t.denied($$select * from public.profiles$$, 'anonymous cannot list users');
reset role;

-- Ownership invariant
select t.denied($$update public.workspace_members set role = 'admin'
  where user_id = '00000000-0000-0000-0000-00000000000a'; set constraints all immediate$$, 'last owner cannot be demoted');

-- Default grants of a hosted project must not leave anything open.
select t.ok((select count(*) = 0 from pg_proc p where p.pronamespace = 'public'::regnamespace
  and has_function_privilege('anon', p.oid, 'execute')), 'anonymous cannot execute any database function');
select t.ok((select count(*) = 0 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  and has_table_privilege('anon', c.oid, 'select,insert,update,delete')), 'anonymous has no privilege on any table');
select t.ok((select count(*) = 0 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  and not c.relrowsecurity), 'row level security is on for every table');
select t.ok((select count(*) = 0 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'svc\_%'
  and has_function_privilege('authenticated', p.oid, 'execute')), 'signed-in users cannot run server-only functions');

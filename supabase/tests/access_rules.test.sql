-- Access rules for the core tables. Runs in one transaction and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
-- pgTAP lives in the extensions schema, so look there for plan(), is() and the rest.
set local search_path = public, extensions;
-- The test runner signs in with an account that cannot use the extensions
-- schema. Act as postgres, the migration owner, as on the local stack.
set local role postgres;

select plan(46);

-- Fixed ids --------------------------------------------------------------
-- leader  a1, member  b2, pending invitee  p3, outsider  c4
-- project 1 = '11111111-...'
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test', '{"full_name":"Ana Leader"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@example.test', '{"name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000f3', 'pia@example.test', '{}'),
  ('00000000-0000-0000-0000-0000000000c4', 'cal@example.test', '{}');

-- Profile trigger ------------------------------------------------------------
select is((select name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
  'Ana Leader', 'profile trigger uses full_name from metadata');
select is((select name from public.profiles where id = '00000000-0000-0000-0000-0000000000b2'),
  'Ben', 'profile trigger falls back to name');
select is((select name || ' ' || email from public.profiles where id = '00000000-0000-0000-0000-0000000000c4'),
  'cal cal@example.test', 'profile trigger falls back to the email');
select is((select age_confirmed_at from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
  null, 'age is not confirmed yet');

-- Fixture data (as the migration owner) ---------------------------------
insert into public.projects (id, name, final_deadline, prof_email, approval_mode, created_by) values
  ('11111111-1111-1111-1111-111111111111', 'Science fair', now() + interval '30 days',
   'prof@example.test', 'majority', '00000000-0000-0000-0000-0000000000a1');

insert into public.members (project_id, user_id, role, accepted_at) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000a1', 'leader', now()),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000b2', 'member', now()),
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000f3', 'member', null);

insert into public.tasks (id, project_id, title, first_owner, current_owner, size, difficulty,
                          estimated_hours, agreed_hours, deadline, status) values
  ('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'Poster',
   '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2',
   'M', 'medium', 4, 4, now() + interval '10 days', 'assigned');

insert into public.plan_confirmations (project_id, user_id) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000a1');

insert into public.votes (task_id, voter_id, choice) values
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-0000000000a1', 'approve');

insert into public.activity_log (project_id, actor_id, action) values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-0000000000a1', 'project_created');

-- Checks on the data itself -------------------------------------------------
select throws_ok($$
  insert into public.tasks (project_id, title, size, difficulty, estimated_hours, agreed_hours, deadline)
  values ('11111111-1111-1111-1111-111111111111', 'Too big', 'L', 'hard', 12, 9, now())
$$, '23514', null, 'agreed_hours over 8 is rejected');

select throws_ok($$
  insert into public.tasks (project_id, title, current_owner, size, difficulty, estimated_hours, agreed_hours, deadline)
  values ('11111111-1111-1111-1111-111111111111', 'Outsider task', '00000000-0000-0000-0000-0000000000c4',
          'S', 'easy', 1, 1, now())
$$, '23503', null, 'a task owner must be a member of the project');

select throws_ok($$
  insert into public.votes (task_id, voter_id, choice)
  values ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-0000000000b2', 'changes')
$$, '23514', null, 'a changes vote needs a reason');

select throws_ok($$
  insert into public.projects (name, final_deadline, prof_email, approval_mode, created_by)
  values ('x', now(), 'p@example.test', 'count', '00000000-0000-0000-0000-0000000000a1')
$$, '23514', null, 'count mode needs approval_count');

select ok((select length(invite_token) = 48 from public.projects
           where id = '11111111-1111-1111-1111-111111111111'), 'invite token is 48 hex chars');

-- Activity log is append-only for the owner (postgres) ----------------------
select throws_ok($$ update public.activity_log set action = 'edited' $$,
  'P0001', null, 'postgres cannot update activity_log');
select throws_ok($$ delete from public.activity_log $$,
  'P0001', null, 'postgres cannot delete from activity_log');
select throws_ok($$ truncate public.activity_log $$,
  'P0001', null, 'postgres cannot truncate activity_log');

-- ...and for the service role -------------------------------------------------
-- Locally service_role has table grants, so the trigger stops it. On the cloud
-- project new tables get no automatic grants, so permissions stop it first.
-- Either refusal is correct.
set local role service_role;
select throws_matching($$ update public.activity_log set action = 'edited' $$,
  'append-only|permission denied', 'service_role cannot update activity_log');
select throws_matching($$ delete from public.activity_log $$,
  'append-only|permission denied', 'service_role cannot delete from activity_log');
set local role postgres;

-- Storage bucket ----------------------------------------------------------------
select is((select public from storage.buckets where id = 'proof'), false, 'proof bucket is private');
select is((select file_size_limit from storage.buckets where id = 'proof'), 10485760::bigint,
  'proof bucket allows 10 MB per file');

-- anon reads nothing --------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select * from public.projects $$, '42501', null, 'anon cannot read projects');
select throws_ok($$ select * from public.tasks $$, '42501', null, 'anon cannot read tasks');
select throws_ok($$ select * from public.activity_log $$, '42501', null, 'anon cannot read activity_log');
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon cannot read profiles');
select throws_ok($$ select * from public.votes $$, '42501', null, 'anon cannot read votes');
set local role postgres;

-- Outsider (signed in, not a member) -------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c4","role":"authenticated"}', true);
select is((select count(*) from public.projects)::int, 0, 'outsider sees no projects');
select is((select count(*) from public.tasks)::int, 0, 'outsider sees no tasks');
select is((select count(*) from public.activity_log)::int, 0, 'outsider sees no activity_log');
select is((select count(*) from public.members)::int, 0, 'outsider sees no members');
select is((select count(*) from public.profiles)::int, 1, 'outsider sees only their own profile');
select throws_ok($$
  insert into storage.objects (bucket_id, name)
  values ('proof', '11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222/x.pdf')
$$, '42501', null, 'outsider cannot upload to the project''s proof folder');

-- Pending invitee ---------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000f3","role":"authenticated"}', true);
select is((select count(*) from public.projects)::int, 0, 'pending invitee sees no project data');
select is((select count(*) from public.members)::int, 1, 'pending invitee sees only their own members row');

-- Member (not leader) ---------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select is((select count(*) from public.projects)::int, 1, 'member sees their project');
select is((select count(*) from public.tasks)::int, 1, 'member sees the project''s tasks');
select is((select count(*) from public.activity_log)::int, 1, 'member sees the project''s activity_log');
select throws_ok($$ select * from public.votes $$, '42501', null, 'member cannot read votes');
select throws_ok($$ update public.activity_log set action = 'edited' $$,
  '42501', null, 'member cannot update activity_log');
select throws_ok($$ delete from public.activity_log $$,
  '42501', null, 'member cannot delete from activity_log');
select throws_ok($$
  insert into public.activity_log (project_id, action) values ('11111111-1111-1111-1111-111111111111', 'fake')
$$, '42501', null, 'member cannot insert into activity_log directly');
select throws_ok($$ update public.projects set invite_token = 'x' $$,
  '42501', null, 'nobody can change the invite token directly');

select throws_ok($$ update public.members set job_title = 'Boss' $$,
  '42501', null, 'member cannot update job titles directly');
select throws_ok($$
  insert into public.proof (task_id, kind, url)
  values ('22222222-2222-2222-2222-222222222222', 'link', 'https://example.test/video')
$$, '42501', null, 'task owner cannot add proof directly, only through submit_work');
select lives_ok($$
  insert into storage.objects (bucket_id, name)
  values ('proof', '11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222/x.pdf')
$$, 'task owner can upload to the task''s proof folder');

-- Leader ------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok($$
  insert into public.proof (task_id, kind, url)
  values ('22222222-2222-2222-2222-222222222222', 'link', 'https://example.test/other')
$$, '42501', null, 'someone who does not own the task cannot add proof');
select throws_ok($$
  insert into storage.objects (bucket_id, name)
  values ('proof', '11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222/y.pdf')
$$, '42501', null, 'someone who does not own the task cannot upload to its folder');
select throws_ok($$ update public.members set job_title = 'Designer' $$,
  '42501', null, 'leader cannot update job titles directly, only through set_job_title');
select is((select count(*) from public.profiles)::int, 3,
  'leader sees profiles of their project''s people, pending included, not the outsider');
update public.profiles set name = 'Hacked' where id = '00000000-0000-0000-0000-0000000000b2';
update public.profiles set name = 'Ana L.' where id = '00000000-0000-0000-0000-0000000000a1';
set local role postgres;
select is((select name from public.profiles where id = '00000000-0000-0000-0000-0000000000b2'),
  'Ben', 'users cannot rename someone else');
select is((select name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
  'Ana L.', 'users can rename themselves');

select * from finish();
rollback;

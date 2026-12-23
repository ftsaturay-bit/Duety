-- Create, join, leave and job titles. Runs in one transaction and rolls back.
begin;
create extension if not exists pgtap with schema extensions;
-- See access_rules.test.sql for why the search path and role are set.
set local search_path = public, extensions;
set local role postgres;

select plan(61);

-- leader a1, joiner b2, outsider c4, age not confirmed d5
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test', '{"full_name":"Ana Leader"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'ben@example.test', '{"name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c4', 'cal@example.test', '{}'),
  ('00000000-0000-0000-0000-0000000000d5', 'dee@example.test', '{}');
update public.profiles set age_confirmed_at = now()
where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2',
             '00000000-0000-0000-0000-0000000000c4');

-- Who may call ----------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select public.create_project('X', now() + interval '1 day', 'p@example.test', 'leader') $$,
  '42501', null, 'anon cannot call create_project');
select throws_ok($$ select * from public.open_invite('x') $$, '42501', null, 'anon cannot call open_invite');
select throws_ok($$ select public.accept_invite('x') $$, '42501', null, 'anon cannot call accept_invite');
select throws_ok($$ select public.leave_project(gen_random_uuid()) $$,
  '42501', null, 'anon cannot call leave_project');
select throws_ok($$ select public.set_job_title(gen_random_uuid(), 'x') $$,
  '42501', null, 'anon cannot call set_job_title');
set local role postgres;

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok($$ select public.create_project('X', now() + interval '1 day', 'p@example.test', 'leader') $$,
  'P0001', 'not_signed_in', 'a caller with no user id is refused');

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000d5","role":"authenticated"}', true);
select throws_ok($$ select public.create_project('X', now() + interval '1 day', 'p@example.test', 'leader') $$,
  'P0001', 'age_not_confirmed', 'create_project needs a confirmed age');
select throws_ok($$ select * from public.open_invite('x') $$,
  'P0001', 'age_not_confirmed', 'open_invite needs a confirmed age');
select throws_ok($$ select public.accept_invite('x') $$,
  'P0001', 'age_not_confirmed', 'accept_invite needs a confirmed age');
select throws_ok($$ select public.leave_project(gen_random_uuid()) $$,
  'P0001', 'age_not_confirmed', 'leave_project needs a confirmed age');
select throws_ok($$ select public.set_job_title(gen_random_uuid(), 'x') $$,
  'P0001', 'age_not_confirmed', 'set_job_title needs a confirmed age');
select throws_ok($$ select public.require_confirmed_user() $$,
  '42501', null, 'the internal helper cannot be called directly');

-- create_project ----------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok($$ select public.create_project('  ', now() + interval '1 day', 'p@example.test', 'leader') $$,
  'P0001', 'name_invalid', 'blank name is refused');
select throws_ok($$ select public.create_project(repeat('x', 121), now() + interval '1 day', 'p@example.test', 'leader') $$,
  'P0001', 'name_invalid', 'long name is refused');
select throws_ok($$ select public.create_project('X', now(), 'p@example.test', 'leader') $$,
  'P0001', 'deadline_invalid', 'a deadline that is not in the future is refused');
select throws_ok($$ select public.create_project('X', null, 'p@example.test', 'leader') $$,
  'P0001', 'deadline_invalid', 'missing deadline is refused');
select throws_ok($$ select public.create_project('X', now() + interval '1 day', 'not an email', 'leader') $$,
  'P0001', 'prof_email_invalid', 'bad email is refused');
select throws_ok($$ select public.create_project('X', now() + interval '1 day', null, 'leader') $$,
  'P0001', 'prof_email_invalid', 'missing email is refused');
select throws_ok($$ select public.create_project('X', now() + interval '1 day', 'p@example.test', null) $$,
  'P0001', 'approval_invalid', 'missing approval mode is refused');
select throws_ok($$ select public.create_project('X', now() + interval '1 day', 'p@example.test', 'count') $$,
  'P0001', 'approval_invalid', 'count mode without a number is refused');
select throws_ok($$ select public.create_project('X', now() + interval '1 day', 'p@example.test', 'leader', 2) $$,
  'P0001', 'approval_invalid', 'a number without count mode is refused');

select set_config('t.project', public.create_project(
  '  Science fair ', now() + interval '30 days', ' prof@example.test ', 'count', 2)::text, true);
select is((select name || '|' || prof_email || '|' || approval_mode || '|' || approval_count
           from public.projects where id = current_setting('t.project')::uuid),
  'Science fair|prof@example.test|count|2', 'the leader sees the new project, trimmed');
select is((select count(*) from public.projects)::int, 1, 'refused calls created nothing');
select ok((select role = 'leader' and accepted_at is not null from public.members
           where project_id = current_setting('t.project')::uuid), 'the creator is the accepted leader');
select is((select count(*) from public.activity_log where action = 'project_created')::int, 1,
  'creating is logged once');
select set_config('t.token', (select invite_token from public.projects), true);
select throws_ok($$ select public.leave_project(current_setting('t.project')::uuid) $$,
  'P0001', 'leader_cannot_leave', 'the leader cannot leave');
select is((select state from public.open_invite(current_setting('t.token'))), 'accepted',
  'the leader opening the link is already accepted');

-- Outsider ------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c4","role":"authenticated"}', true);
select throws_ok($$ select * from public.open_invite('wrong') $$,
  'P0001', 'invite_not_found', 'unknown token is not found when opening');
select throws_ok($$ select * from public.open_invite(null) $$,
  'P0001', 'invite_not_found', 'missing token is not found');
select throws_ok($$ select public.accept_invite('wrong') $$,
  'P0001', 'invite_not_found', 'unknown token is not found when accepting');
select throws_ok($$ select public.leave_project(current_setting('t.project')::uuid) $$,
  'P0001', 'not_a_member', 'an outsider cannot leave');
select is((select count(*) from public.members)::int, 0, 'the outsider got no members row');

-- Pending -------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select is(
  (select row(i.project_id, i.project_name, i.leader_name, i.prof_email, i.approval_mode, i.approval_count, i.state)::text
   from public.open_invite(current_setting('t.token')) i),
  row(current_setting('t.project')::uuid, 'Science fair'::text, 'Ana Leader'::text,
      'prof@example.test'::text, 'count'::text, 2, 'pending'::text)::text,
  'opening the invite shows the rules and a pending state');
select is((select state from public.open_invite(current_setting('t.token'))), 'pending',
  'opening twice still works');
select is((select count(*) from public.members)::int, 1, 'opening twice leaves one members row');
select is((select count(*) from public.projects)::int, 0, 'a pending person cannot read the project itself');
select throws_ok($$ select public.leave_project(current_setting('t.project')::uuid) $$,
  'P0001', 'not_a_member', 'a pending person cannot leave');
select set_config('t.member', (select id from public.members)::text, true);
select throws_ok($$ select public.set_job_title(current_setting('t.member')::uuid, 'Boss') $$,
  'P0001', 'not_leader', 'a pending person cannot set job titles');

-- The leader sees who hasn't accepted yet
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*) from public.members where accepted_at is null)::int, 1,
  'the leader sees the pending person');

-- Member --------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select is(public.accept_invite(current_setting('t.token')), current_setting('t.project')::uuid,
  'accepting returns the project id');
select is(public.accept_invite(current_setting('t.token')), current_setting('t.project')::uuid,
  'accepting twice still works');
select is((select state from public.open_invite(current_setting('t.token'))), 'accepted',
  'the invite now shows accepted');
select is((select count(*) from public.projects)::int, 1, 'a member can read the project');
select is((select count(*) from public.activity_log where action = 'invite_opened')::int, 1,
  'opening is logged once');
select is((select count(*) from public.activity_log where action = 'invite_accepted')::int, 1,
  'accepting is logged once');
select throws_ok($$ select public.set_job_title(current_setting('t.member')::uuid, 'Boss') $$,
  'P0001', 'not_leader', 'a member cannot set job titles');

-- Job titles ------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok($$ select public.set_job_title(gen_random_uuid(), 'x') $$,
  'P0001', 'not_leader', 'an unknown member gives the same error');
select throws_ok($$ select public.set_job_title(current_setting('t.member')::uuid, repeat('x', 81)) $$,
  'P0001', 'job_title_invalid', 'a long job title is refused');
select public.set_job_title(current_setting('t.member')::uuid, ' Designer ');
select public.set_job_title(current_setting('t.member')::uuid, 'Designer');
select is((select job_title from public.members where id = current_setting('t.member')::uuid),
  'Designer', 'the leader sets a trimmed job title');
select is((select count(*) from public.activity_log where action = 'job_title_changed')::int, 1,
  'an unchanged job title is not logged again');
select public.set_job_title(current_setting('t.member')::uuid, '  ');
select is((select job_title from public.members where id = current_setting('t.member')::uuid),
  null, 'a blank job title clears it');
select is((select count(*) from public.activity_log
           where action = 'job_title_changed' and details ->> 'from' = 'Designer' and details ->> 'to' is null)::int,
  1, 'clearing is logged with the old title');

-- Leave and rejoin ------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
select lives_ok($$ select public.leave_project(current_setting('t.project')::uuid) $$, 'a member can leave');
select is((select count(*) from public.projects)::int, 0, 'someone who left cannot read the project');
select throws_ok($$ select public.leave_project(current_setting('t.project')::uuid) $$,
  'P0001', 'not_a_member', 'leaving twice is refused');
select is((select state from public.open_invite(current_setting('t.token'))), 'pending',
  'someone who left must accept again');
select is((select count(*) from public.projects)::int, 0, 'opening the invite alone does not let them back in');
select is(public.accept_invite(current_setting('t.token')), current_setting('t.project')::uuid,
  'someone who left can rejoin');
select is((select count(*) from public.members where user_id = '00000000-0000-0000-0000-0000000000b2'
             and accepted_at is not null and left_at is null)::int,
  1, 'rejoining reuses the same members row');
select is((select string_agg(action || ' ' || n, ', ' order by action) from (
    select action, count(*) as n from public.activity_log group by action) t),
  'invite_accepted 1, invite_opened 1, job_title_changed 2, member_left 1, member_rejoined 1, project_created 1',
  'each action is in the log exactly once per change');
select is((select count(*) from public.activity_log
           where details::text like '%' || current_setting('t.token') || '%')::int,
  0, 'the invite token is never in the log');

select * from finish();
rollback;
